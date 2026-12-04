/*
 * reality-precip.js — Yağış Gerçeklik Katmanı
 *
 * RainViewer'ın yerini alacak gözlem katmanı. RainViewer destek ekibi
 * 27.08.2026'da, 2025 API geçişinden sonra şartların yalnız kişisel/eğitim
 * kullanımını kapsadığını, dağıtılan uygulamalara uzanmadığını yazılı olarak
 * bildirdi. Bu modül onun yerine geçer.
 *
 * TASARIM İLKELERİ
 *
 * 1) "Kaynak yok" ile "kaynak kuru diyor" ASLA aynı şey değildir.
 *    v10.7.66'da radar erişilemediğinde calculateRadarRealityScore() 0
 *    döndürüyordu ama ağırlık %60 yerinde kalıyordu; Core 3 %100 yağış dese
 *    bile sonuç %30'a eziliyordu. Bu modül bunun tekrarlanmaması için durum
 *    döndürür, çıplak sayı değil.
 *
 * 2) Kapsama, dokümandan değil ÇALIŞMA ANINDA anlaşılır.
 *    WMS katman sınırı tek başına kullanılabilir piksel garantisi değildir.
 *    28.08.2026 çalışma zamanı ölçümü bunu doğruladı: Tokyo,
 *    Sidney, Auckland ve Mexico City boş `features` döndürüyor. Coğrafi ön
 *    filtre yalnız gereksiz isteği önlemek içindir; asıl kapsam kararı yanıtın
 *    kendisinden çıkar.
 *
 * 3) H40B ve ECCC sayısal mm/h verir; renk çözümlemesi YAPILMAZ.
 *    H63/H60B ise WMS üzerinden yalnız RGB döndürdüğü için sadece
 *    "yağış var / yok" seviyesinde, düşük güvenle kullanılır.
 *
 * 4) Bu kaynaklar RADAR DEĞİLDİR (ECCC hariç). Arayüzde "radar" veya "dBZ"
 *    diye adlandırılamaz; uydu yağış tahminidir.
 *
 * 28.08.2026 canlı ölçümleri (bu modülün dayandığı kanıt):
 *   Bremen  H40B rain_rate=4.7 quality=46  ← saha gözlemi "Light rain shower" ile
 *                                            doğrulandı; Open-Meteo 0 diyordu
 *   Kars    H40B rain_rate=0   quality=47
 *   Bandırma/Van/Antalya/Roma/London  rain_rate=0 quality=100
 *   Toronto/Chicago/New York/Vancouver  ECCC value=0 class=Undetected
 *   Mexico City / Tokyo / Sidney / Auckland  hiçbir kaynak yok
 */

(function (global) {
  "use strict";

  // --- Kaynak tanımları -----------------------------------------------------

  var EUM_TABAN = "https://view.eumetsat.int/geoserver";
  var ECCC_TABAN = "https://geo.weather.gc.ca/geomet";
  var JMA_TABAN = "https://www.jma.go.jp/bosai/amedas";

  /* =======================================================================
   * v10.7.69 — GÖZLEM DURUM SÖZLEŞMESİ
   * =======================================================================
   * "Kaynak yok" ile "kaynak kuru diyor" farkı v10.7.68'de zaten vardı. Saha
   * ölçümü (29–30.08.2026) üçüncü bir ayrımın da şart olduğunu gösterdi:
   * merkez piksel kuru fakat çevresi ıslak olabilir. Londra'da 5×5 taramada
   * 25 noktanın 14'ü ıslakken tam kullanıcı koordinatı boştu ve tek pikselden
   * üretilen "kuru" oyu kararı 10 puan aşağı çekti.
   *
   * Bu yüzden durum artık ikili değil, ENUM'dur.
   */
  var DURUM = {
    WET: "WET",                        // konumda yağış gözlendi
    DRY: "DRY",                        // konumda VE çevresinde yağış yok
    NEARBY_WET: "NEARBY_WET",          // merkez kuru, çevre ıslak (hücre kenarı)
    UNKNOWN: "UNKNOWN",                // kaynak var ama hüküm veremiyor
    OUT_OF_COVERAGE: "OUT_OF_COVERAGE",// kaynak bu koordinatı kapsamıyor
    STALE: "STALE",                    // veri geldi ama çok eski
    SOURCE_ERROR: "SOURCE_ERROR"       // ağ/parse/timeout
  };

  /* KANIT SEVİYESİ — kaynakların semantik yetkisi eşit DEĞİLDİR.
   *   A: doğrudan yer gerçeği (yer istasyonu ölçümü, yer radar mozaiği)
   *   B: uzaktan yağış gözlemi (uydu ürünü) — radar DEĞİLDİR
   *   C: dış tanık — bu sürümde üretilmez (kaynak kaldırıldı)
   *   D: tahmin (Core 3 / Best Match) — gözlem değildir
   * Yalnız A seviyesi tek başına hero'yu yağış yönüne çevirebilir.
   */
  var SEVIYE = { A: "A", B: "B", C: "C", D: "D" };

  /* Seçilen kaynağın WET/DRY durumundan ayrı doğrudan-teyit sözleşmesi.
   * Türkiye gibi yalnız B-seviye uydu ürününün bulunduğu bölgelerde "uydu
   * pikseli kuru" ile "yer radarı/istasyon kuru teyidi" aynı şey değildir.
   */
  var DOGRUDAN_TEYIT = {
    WET: "DIRECT_WET",
    DRY: "DIRECT_DRY",
    NEARBY_WET: "DIRECT_NEARBY_WET",
    NO_COVERAGE: "NO_DIRECT_COVERAGE",
    UNAVAILABLE: "DIRECT_UNAVAILABLE"
  };

  /* SAĞLAYICI YETENEK MATRİSİ
   * Her satır ölçülmüş gerçeklerdir (29–30.08.2026 canlı ölçüm), varsayım değil.
   * cors=true olanlar tarayıcıdan doğrudan okunabilir.
   */
  var SAGLAYICILAR = {
    eccc: {
      seviye: SEVIYE.A, tur: "radar", etiket: "ECCC GeoMet",
      bolge: "Kuzey Amerika", mmSaat: true, kalite: false, cors: true,
      azamiYasDk: 20, kapsama: { latMin: 24, latMax: 75, lonMin: -170, lonMax: -50 }
    },
    /* NOAA nowCOAST MRMS — ABD/CONUS çok radarlı mozaik.
     * 30.08.2026 ölçümü: GetFeatureInfo çalışıyor (`Band1` = base reflectivity
     * dBZ), CORS `*`, Capabilities TIME'ı dakikalar içinde tazeleniyor.
     * ECCC Kanada odaklıdır ve ABD içlerinde her zaman veri vermez; MRMS bu
     * boşluğu doldurur. GERÇEK RADARDIR, dBZ meşrudur.
     */
    mrms: {
      seviye: SEVIYE.A, tur: "radar", etiket: "NOAA MRMS",
      bolge: "CONUS + güney Kanada", mmSaat: true, kalite: false, cors: true,
      // Sifir eko kapsama teyidi sayilmaz: bu kaynak yalniz POZITIF kanit verir.
      yalnizPozitif: true,
      azamiYasDk: 20, kapsama: { latMin: 20, latMax: 55, lonMin: -130, lonMax: -60 }
    },
    amedas: {
      seviye: SEVIYE.A, tur: "ground", etiket: "JMA AMeDAS",
      bolge: "Japonya", mmSaat: true, kalite: false, cors: true,
      azamiYasDk: 30, kapsama: { latMin: 24, latMax: 46, lonMin: 122, lonMax: 154 }
    },
    /* DWD RADOLAN-RY — Almanya ulusal radar kompoziti.
     *
     * NEDEN EKLENDİ (31.08.2026 ölçümü): RainViewer lisans nedeniyle karar
     * motorundan çıkarıldığında **Avrupa ve Türkiye'de A seviyesi (radar/yer)
     * kanıt tamamen kayboldu**. Dortmund, Ardahan, Artvin gibi noktalarda
     * router yalnız `h40b -> h63` (ikisi de B seviyesi) döndürüyordu. Bu,
     * Dortmund/Doğruyol saha şikâyetinin kök nedenidir.
     *
     * ÜRÜN: "Qualitätsgeprüfte Radardaten (RY)" — gölgeleme düzeltmesi ve
     * ayrıntılı Z-R ilişkileri uygulanmış, yağış yüksekliğine çevrilmiş
     * 5 dakikalık kompozit. `RW` ise istasyon kalibrasyonlu ama SAATLİK
     * birikimdir; AMeDAS'ta düzelttiğimiz zaman semantiği tuzağına düşmemek
     * için "şu an" sorusunda RY kullanılır.
     *
     * ÖLÇÜLEN DAVRANIŞ: kapsama dışında (Paris, Viyana, Varşova, İstanbul,
     * Londra) `features` BOŞ döner — MRMS'in aksine sıfır ile kapsama dışını
     * karıştırmaz. Bu yüzden MRMS'teki "yalnız pozitif" asimetrisine gerek
     * YOKTUR; sıfır burada gerçek kuru hükmüdür.
     *
     * BİRİM SÖZLEŞMESİ — KANITLANDI (31.08.2026, bağımsız ölçüm).
     * Önce yalnız "GRAY_INDEX mm/5dk'dır" diye yazılmıştı; bu DOĞRULANMAMIŞ bir
     * varsayımdı. GeoServer'ın ham RADOLAN ölçekli tamsayısını (1/100 mm) da
     * döndürüyor olması mümkündü. Üç bağımsız kanıtla doğrulandı:
     *
     *   1) GetCapabilities Abstract: "...nach Anwendung der verfeinerten
     *      Z-R-Beziehungen in NIEDERSCHLAGSHÖHEN umgerechnet" — yani ürün zaten
     *      yağış yüksekliğine (mm) çevrilmiş; Dimension time adımı PT5M.
     *   2) Değer kuantumu: dönen değerler 0.01 adımlı ondalıklar (0.01, 0.05,
     *      0.13, 0.45, 1.07, 1.19). Ham ölçekli tamsayı olsaydı 1, 5, 13, 45,
     *      107, 119 görürdük. 0.01 kuantumu RADOLAN'ın 1/100 mm çözünürlüğünün
     *      GeoServer tarafından zaten bölünmüş halidir.
     *   3) KESİN TEST — saatlik birikim eşleşmesi: aynı pikselde ardışık 12 RY
     *      adımının toplamı, o saatin RW (saatlik) değeriyle karşılaştırıldı:
     *        53.1N/13.2D -> ΣRY = 1.53 mm, RW = 1.50 mm  (oran 1.02)
     *      Ham tamsayı olsaydı oran ~100 çıkardı. (RW istasyon kalibrasyonlu
     *      olduğu için birebir eşitlik beklenmez; büyüklük mertebesi kesindir.)
     *
     * Dolayısıyla GRAY_INDEX fiziksel mm/5dk'dır ve ×12 ile ANLIK mm/sa hızına
     * çevrilir. Bu bir birikim DEĞİL, hız çevrimidir — AMeDAS'ta düzelttiğimiz
     * "birikimi anlık sanma" tuzağına düşmez.
     */
    dwd: {
      seviye: SEVIYE.A, tur: "radar", etiket: "DWD RADOLAN",
      bolge: "Almanya", mmSaat: true, kalite: false, cors: true,
      azamiYasDk: 20, kapsama: { latMin: 47, latMax: 55.2, lonMin: 5.5, lonMax: 15.5 }
    },
    h40b: {
      seviye: SEVIYE.B, tur: "satellite", etiket: "EUMETSAT H-SAF H40B",
      bolge: "Meteosat 0°", mmSaat: true, kalite: true, cors: true,
      azamiYasDk: 30, kapsama: { latMin: -70, latMax: 70, lonMin: -75, lonMax: 70 }
    },
    h63: {
      seviye: SEVIYE.B, tur: "satellite", etiket: "EUMETSAT H-SAF H63",
      bolge: "Meteosat IODC", mmSaat: false, kalite: false, cors: true,
      azamiYasDk: 40, kapsama: { latMin: -70, latMax: 70, lonMin: -30, lonMax: 125 }
    }
  };

  // Geriye dönük uyum: eski ON_FILTRE adı korunur, kaynağı artık matristir.
  var ON_FILTRE = {
    h40b: SAGLAYICILAR.h40b.kapsama,
    h63: SAGLAYICILAR.h63.kapsama,
    eccc: SAGLAYICILAR.eccc.kapsama,
    mrms: SAGLAYICILAR.mrms.kapsama,
    dwd: SAGLAYICILAR.dwd.kapsama,
    amedas: SAGLAYICILAR.amedas.kapsama
  };

  var ZAMAN_ASIMI_MS = 6000;
  var ONBELLEK_MS = 5 * 60 * 1000;

  /* KALİTE KAPISI — v10.7.69'da ÇARPAN OLMAKTAN ÇIKARILDI.
   *
   * v10.7.68'de ağırlık `Q/100` ile doğrusal çarpılıyordu. 20 lokasyonluk ölçüm
   * bunun yapısal bir bias ürettiğini gösterdi: H40B yağış YOKKEN kendine yüksek
   * kalite verir (kuru kareler Q100), yağış VARKEN düşük (ıslak kareler Q41–47).
   * Doğrusal çarpan bu yüzden kuru sinyale ıslağın ~1,7 katı ağırlık veriyordu
   * (ölçülen ortalamalar: kuru 0.280 / ıslak 0.161).
   *
   * Q bir olasılık değildir; kaynağın kendi retrieval kalite göstergesidir.
   * Artık kademeli bir KAPI'dır ve yalnız ağırlık TAVANINI sınırlar.
   * Eşikler saha dağılımından türetildi: Çilehane Q34 (şiddet iddiası
   * yasaklanmalı), Artvin/Londra/Paris Q41–47 (normal kullanım), kuru Q100.
   */
  var KALITE_BANDI = { GECERSIZ: "INVALID", DUSUK: "LOW", ORTA: "MEDIUM", YUKSEK: "HIGH" };
  var KALITE_ESIK_GECERSIZ = 20;   // altında ölçüm karara alınmaz
  var KALITE_ESIK_DUSUK = 40;      // altında şiddet yükseltme yetkisi yok
  var KALITE_ESIK_YUKSEK = 70;     // üstünde tam yetki

  // Geriye dönük uyum (eski testler ve çağrılar bu iki sabiti okuyor).
  var KALITE_TAM = KALITE_ESIK_YUKSEK;
  var KALITE_ZAYIF = 35;

  /* UZAMSAL ÖRNEKLEME — ~25 km yarıçapta 3×3.
   * Gerekçe ölçümle sabittir (Londra 29.08, Paris 29.08): dağınık/hareketli
   * sağanakta tek piksel kumar. H40B ve H63 karo ölçeği birkaç km olduğu için
   * 0.22° enlem adımı yaklaşık 25 km'ye karşılık gelir; boylam adımı enleme
   * göre düzeltilir.
   */
  var UZAMSAL_KM = 25;
  var onbellek = new Map();

  function sayiMi(v) {
    return typeof v === "number" ? isFinite(v) : (v !== null && v !== "" && isFinite(Number(v)));
  }

  function kutu(lat, lon) {
    return (lat - 0.1).toFixed(4) + "," + (lon - 0.1).toFixed(4) + "," +
           (lat + 0.1).toFixed(4) + "," + (lon + 0.1).toFixed(4);
  }

  function onFiltreGecer(ad, lat, lon) {
    var f = ON_FILTRE[ad];
    if (!f) return false;
    return lat >= f.latMin && lat <= f.latMax && lon >= f.lonMin && lon <= f.lonMax;
  }

  // --- Kalite kapısı --------------------------------------------------------

  /* Q -> bant. Kaynak kalite bildirmiyorsa (ECCC, AMeDAS, H63) bant `null`dur;
   * bu "yüksek güven" DEMEK DEĞİLDİR. Bilinmeyen kalite, seviye tavanı ve
   * tazelikle sınırlandırılır — sahte bir tam puan verilmez.
   */
  function kaliteBandi(kalite) {
    if (!sayiMi(kalite)) return null;
    var q = Number(kalite);
    if (q < KALITE_ESIK_GECERSIZ) return KALITE_BANDI.GECERSIZ;
    if (q < KALITE_ESIK_DUSUK) return KALITE_BANDI.DUSUK;
    if (q < KALITE_ESIK_YUKSEK) return KALITE_BANDI.ORTA;
    return KALITE_BANDI.YUKSEK;
  }

  /* Kalite bandının ağırlığa etkisi: ÇARPAN DEĞİL, TAVAN SINIRI.
   * LOW bandında ölçüm silinmez (Posof dersi: veri var, güven düşük) ama
   * şiddet yükseltme yetkisi alınır ve katkı tavanı yarıya iner.
   */
  function kaliteTavani(bant, seviye) {
    if (bant === KALITE_BANDI.GECERSIZ) return 0;
    if (bant === KALITE_BANDI.DUSUK) return 0.5;
    if (bant === KALITE_BANDI.ORTA) return 0.8;
    if (bant === KALITE_BANDI.YUKSEK) return 1;
    /* Kalite bildirilmiyor. Bunun anlamı SEVİYEYE göre değişir:
     *  · A (yer radarı / yer istasyonu): kaynak zaten DOĞRUDAN ÖLÇÜMDÜR.
     *    ECCC ve AMeDAS retrieval kalite indeksi yayımlamaz çünkü kestirim
     *    yapmıyorlar — ölçüyorlar. Ceza uygulamak fiziksel olarak yanlış olur.
     *  · B (uydu): hem kestirim hem kalite bilinmiyor (H63). "Bilinmeyen kalite
     *    yüksek güven değildir" kuralı tam olarak burada geçerlidir.
     */
    if (seviye === SEVIYE.A) return 1;
    return 0.7;
  }

  // --- Uzamsal örnekleme ----------------------------------------------------

  /* Merkez + 8 komşu. Boylam adımı enlem kosinüsüyle düzeltilir ki yüksek
   * enlemlerde 3×3 penceresi doğuya-batıya aşırı genişlemesin.
   */
  function uzamsalNoktalar(lat, lon) {
    var dLat = UZAMSAL_KM / 111;
    var kos = Math.cos(lat * Math.PI / 180);
    var dLon = UZAMSAL_KM / (111 * (Math.abs(kos) < 0.15 ? 0.15 : kos));
    var liste = [];
    for (var i = -1; i <= 1; i++) {
      for (var j = -1; j <= 1; j++) {
        liste.push({
          lat: Math.max(-90, Math.min(90, lat + i * dLat)),
          lon: lon + j * dLon,
          merkez: i === 0 && j === 0
        });
      }
    }
    return liste;
  }

  function medyan(dizi) {
    if (!dizi.length) return null;
    var s = dizi.slice().sort(function (a, b) { return a - b; });
    var o = Math.floor(s.length / 2);
    return s.length % 2 ? s[o] : (s[o - 1] + s[o]) / 2;
  }

  /* Dokuz noktanın ham okumasından uzamsal özet üretir.
   * Bu özet debug metadata olarak UI'ya kadar taşınır: hangi kararın hangi
   * uzamsal kanıta dayandığı sonradan denetlenebilir olmalıdır.
   */
  function uzamsalOzet(okumalar) {
    var gecerli = okumalar.filter(function (o) { return o && o.gecerli; });
    var merkez = okumalar.find(function (o) { return o && o.merkez; }) || null;
    var merkezGecerli = merkez && merkez.gecerli ? merkez : null;
    var oranlar = gecerli
      .filter(function (o) { return sayiMi(o.mmSaat); })
      .map(function (o) { return Number(o.mmSaat); });
    var islakSayisi = gecerli.filter(function (o) { return o.islak === true; }).length;
    return {
      ornekSayisi: gecerli.length,
      merkezGecerli: !!merkezGecerli,
      merkezIslak: merkezGecerli ? merkezGecerli.islak === true : null,
      merkezMmSaat: merkezGecerli && sayiMi(merkezGecerli.mmSaat) ? Number(merkezGecerli.mmSaat) : null,
      medyanMmSaat: medyan(oranlar),
      azamiMmSaat: oranlar.length ? Math.max.apply(null, oranlar) : null,
      islakNoktaSayisi: islakSayisi,
      cevreIslakOrani: gecerli.length ? Math.round((islakSayisi / gecerli.length) * 100) / 100 : null,
      komsulukKm: UZAMSAL_KM
    };
  }

  /* Uzamsal özetten DURUM türetir — bu modülün kalbi.
   *
   * Kritik kural: merkez kuru ama komşuluk ıslaksa DRY DÖNMEZ. "Kuru teyit
   * edildi" demek, hücre kenarındaki bir kullanıcıya yanlış güven vermektir.
   */
  function durumTuret(ozet) {
    if (!ozet.ornekSayisi) return DURUM.UNKNOWN;
    if (ozet.merkezIslak === true) return DURUM.WET;
    if (!ozet.merkezGecerli) {
      // Merkez okunamadı ama çevre okundu: çevre ıslaksa bunu saklamayız.
      return ozet.islakNoktaSayisi > 0 ? DURUM.NEARBY_WET : DURUM.UNKNOWN;
    }
    if (ozet.islakNoktaSayisi > 0) return DURUM.NEARBY_WET;
    return DURUM.DRY;
  }

  function yasDakika(damga) {
    var ms = Date.parse(String(damga || ""));
    if (!isFinite(ms)) return null;
    return Math.max(0, Math.round((Date.now() - ms) / 60000));
  }

  function tazelikUygula(sonuc, azamiYasDakika) {
    var yas = yasDakika(sonuc && sonuc.damga);
    // v10.8.92: ilk ag yaniti da onbellek gibi kesin zamanla sinanir.
    var damgaMs = Date.parse(String(sonuc && sonuc.damga || ""));
    var farkMs = Date.now() - damgaMs;
    var zamanGecerli = isFinite(damgaMs) && farkMs >= 0;
    sonuc.yasDakika = yas;
    sonuc.kapsam = "in_coverage";
    sonuc.taze = zamanGecerli && farkMs <= azamiYasDakika * 60000;
    if (!sonuc.veriDurumu) sonuc.veriDurumu = sonuc.durum;
    // Bayat ölçüm silinmez; ölçüm korunur, durumu STALE olur ve karara katılmaz.
    if (!sonuc.taze) sonuc.durum = DURUM.STALE;
    /* v10.8.01 / B02: GEÇERLİLİK ZAMANI BİLİNMİYORSA TAZE SAYILMAZ.
     * Eskiden damgasız bir yanıt `taze=null` ile geçip WET/DRY hükmünü koruyordu;
     * bu, yaşı ölçülemeyen bir kareyle A seviyesi karar üretmek demekti.
     * Fail-closed: ölçüm korunur ama durumu STALE olur, karara katılmaz.
     */
    if (yas === null) {
      sonuc.durum = DURUM.STALE;
      sonuc.zamanBilinmiyor = true;
    }
    return sonuc;
  }

  /* v10.8.46: Yağış gözlemi tazelik ve geçerlilik doğrulama fonksiyonu.
   * Hem bellek (RAM) hem kalıcı önbellek (localStorage) aynı kurallarla denetlenir:
   * 1) Model yedeği olmamalıdır.
   * 2) Zaman damgası (damga) mutlaka geçerli ve çözülebilir olmalıdır (fail-closed).
   * 3) Durumu WET, DRY veya NEARBY_WET olmalıdır (STALE, OUT_OF_COVERAGE vb. reddedilir).
   * 4) Sağlayıcının azami yaş sınırını (azamiYasDk) aşmamış olmalıdır.
   * 5) Yaş simdiMs anına göre yeniden hesaplanır ve güncel yasDakika ve taze değerleriyle döner.
   */
  function tazelikDogrula(gozlem, simdiMs, reused) {
    if (!gozlem || gozlem.modelYedegi === true) return null;
    if (gozlem.zamanBilinmiyor === true) return null;
    var durum = String(gozlem.durum || "").toUpperCase();
    if (durum !== DURUM.WET && durum !== DURUM.DRY && durum !== DURUM.NEARBY_WET) return null;
    var damgaStr = String(gozlem.damga || "").trim();
    if (!damgaStr) return null;
    var damgaMs = Date.parse(damgaStr);
    if (!isFinite(damgaMs)) return null;
    var now = (typeof simdiMs === "number" && isFinite(simdiMs)) ? simdiMs : Date.now();
    // Gelecek zaman koruması (saat farkı toleransı 2 dk)
    if (damgaMs > now + 120000) return null;
    var tanim = SAGLAYICILAR[gozlem.kaynak];
    var azamiYasDk = (tanim && tanim.azamiYasDk) || 15;
    var farkMs = now - damgaMs;
    // Milisaniye düzeyinde kesin sınır denetimi: yuvarlama taşması engellenir (30 dk 20 sn reddedilir)
    if (farkMs < 0 || farkMs > azamiYasDk * 60000) return null;
    var tazeSinirDk = (tanim && tanim.tazeYasDk) || azamiYasDk;
    var kopya = Object.assign({}, gozlem);
    kopya.yasDakika = Math.max(0, Math.round(farkMs / 60000));
    kopya.taze = farkMs <= tazeSinirDk * 60000;
    if (reused) kopya.reusedFromPreviousFetch = true;
    return kopya;
  }

  function wmsUrl(taban, katman, sorguKatmani, lat, lon, zaman) {
    var url = taban +
      "?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo" +
      "&LAYERS=" + encodeURIComponent(katman) +
      "&QUERY_LAYERS=" + encodeURIComponent(sorguKatmani) +
      "&CRS=EPSG%3A4326&BBOX=" + kutu(lat, lon) +
      "&WIDTH=100&HEIGHT=100&I=50&J=50&INFO_FORMAT=application%2Fjson";
    if (zaman) {
      url += "&TIME=" + encodeURIComponent(zaman);
    }
    return url;
  }

  // --- EUMETSAT Zaman Boyutu ve Geçerlilik Önbelleği ------------------------
  //
  // GeoServer WMS GetFeatureInfo yanıtındaki top-level `timeStamp`, GeoServer'ın
  // sorguyu işlediği sunucu saatidir; UYDU ÜRÜNÜNÜN GEÇERLİLİK ZAMANI DEĞİLDİR.
  // Gerçek geçerlilik zamanı GetCapabilities içindeki hedef yaprağın Dimension
  // default özniteliğidir. Bu değer Capabilities'den tek istekle okunur, 5 dk
  // önbelleklenir ve 3×3'lük tüm noktalara explicit TIME parametresi olarak iletilir.
  var eumZamanOnbellek = new Map();

  /* v10.8.42 — BASARISIZLIK BASARIYLA AYNI SURE ONBELLEKTE TUTULAMAZ.
   *
   * OLCULDU (23.09.2026, yayimli TEST, Marmarakoy, tarayici ici cagri izleme):
   *   #0 sn=4   14733 ms -> h63/STALE   (secenek onbellekYok:false)
   *   #1 sn=7   12875 ms -> h63/STALE
   *   #2 sn=46   2045 ms -> h63/STALE   (secenek onbellekYok:TRUE)
   * Ayni anda ayni koordinatta modul DOGRUDAN cagrildiginda h40b/DRY 1544 ms.
   *
   * Sayfanin ilk acilisinda EUMETSAT'a ayni anda bulut maskesi, yagis, yildirim
   * ve harita karosu istekleri gidiyor; h40b Capabilities cagrisi 6 sn zaman
   * asimina takiliyor. Sorun burada bitmiyordu: basarisizlik `deger: null`
   * olarak BASARIYLA AYNI 5 DAKIKALIK sureyle onbellege yaziliyor ve bu kayit
   * `onbellekYok: true` ile bile atlanmiyordu. Yani gecici bir tikaniklik,
   * kaynagi bes dakika boyunca ERISILEMEZ yapiyor; bu surede yagis karari
   * h63'un bayat karesine ya da model yedegine dusuyor.
   *
   * Basarili zaman bilgisi 5 dk gecerlidir (kare zaten 5 dakikada bir yenilenir).
   * Basarisizlik ise gecicidir ve kisa tutulur; boylece v10.8.42'nin 25 sn'lik
   * gozlem yeniden denemesi gercekten yeni bir Capabilities cagrisi yapabilir.
   * Deger 25 sn'nin ALTINDA secilmistir — aksi halde yeniden deneme yine
   * onbellekten okuyup ayni sonucu alirdi. */
  var EUM_ZAMAN_ONBELLEK_MS = 5 * 60 * 1000;
  var EUM_ZAMAN_BASARISIZ_ONBELLEK_MS = 20 * 1000;

  function eumKatmanZamanVarsayilani(xmlMetni, katmanAdi) {
    var text = String(xmlMetni || "");
    var escaped = Array.from(String(katmanAdi || ""))
      .map(function (ch) { return "\\^$.*+?()[]{}|".indexOf(ch) >= 0 ? "\\" + ch : ch; })
      .join("");
    if (!escaped) return null;
    var nameMatch = new RegExp("<Name>\\s*(?:[A-Za-z0-9_.-]+:)?" + escaped + "\\s*<\\/Name>", "i").exec(text);
    if (!nameMatch) return null;

    var layerStart = text.lastIndexOf("<Layer", nameMatch.index);
    var layerEnd = text.indexOf("</Layer>", nameMatch.index + nameMatch[0].length);
    if (layerStart < 0 || layerEnd < 0) return null;

    var tail = text.slice(nameMatch.index + nameMatch[0].length, layerEnd);
    var tags = tail.match(new RegExp("<Dimension\\b[^>]*>", "gi")) || [];
    var timeTag = tags.find(function (tag) {
      return new RegExp("\\bname\\s*=\\s*[\\\"']time[\\\"']", "i").test(tag);
    });
    var frame = (new RegExp("\\bdefault\\s*=\\s*[\\\"']([^\\\"']+)[\\\"']", "i").exec(timeTag || "") || [])[1] || null;
    return frame && Number.isFinite(Date.parse(frame)) ? frame : null;
  }

  function eumGecerlilikZamani(tabanUrl, katmanAdi) {
    var anahtar = tabanUrl + "|" + katmanAdi;
    var simdi = Date.now();
    var onbellek = eumZamanOnbellek.get(anahtar);
    if (!onbellek && typeof sessionStorage !== "undefined") {
      try {
        var s = JSON.parse(sessionStorage.getItem("gh_eum_zaman_" + anahtar) || "null");
        if (s && s.deger && (simdi - s.zaman < EUM_ZAMAN_ONBELLEK_MS)) {
          onbellek = s;
          eumZamanOnbellek.set(anahtar, s);
        }
      } catch (e) {}
    }
    if (onbellek && onbellek.promise) return onbellek.promise;
    // Basarisiz kayit (deger yok) kisa tutulur; bkz. EUM_ZAMAN_* tanimlari.
    var omur = (onbellek && onbellek.deger)
      ? EUM_ZAMAN_ONBELLEK_MS
      : EUM_ZAMAN_BASARISIZ_ONBELLEK_MS;
    if (onbellek && (simdi - onbellek.zaman < omur)) {
      return Promise.resolve(onbellek.deger || null);
    }

    var slot = Math.floor(simdi / (5 * 60 * 1000));
    var url = tabanUrl + "?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities&_gh=" + slot;
    /* v10.8.01 / B11 (ikinci tur): Bu çağrı SINIRSIZ `fetch` kullanıyordu —
     * ne AbortSignal ne zaman aşımı vardı. Ölçüm: gövdesini tamamlamayan bir
     * sağlayıcıda 11 istekten yalnız 10'u sinyalliydi ve `h40b` yolu 6,6 sn
     * sonunda hâlâ `pending` kalıyordu; bitmeyen promise de önbelleğe konuyordu.
     * Artık gövde+parse'ı kapsayan ortak `sorgulaMetin` kullanılır. Bu, B02'de
     * MRMS'in de bu yola bağlanmasıyla daha kritik hâle geldi. */
    var p = sorgulaMetin(url)
      .then(function (xml) {
        var zaman = eumKatmanZamanVarsayilani(xml, katmanAdi);
        var kayit = { deger: zaman, zaman: Date.now(), promise: null };
        eumZamanOnbellek.set(anahtar, kayit);
        if (zaman && typeof sessionStorage !== "undefined") {
          try { sessionStorage.setItem("gh_eum_zaman_" + anahtar, JSON.stringify(kayit)); } catch (e) {}
        }
        return zaman;
      })
      .catch(function () {
        eumZamanOnbellek.set(anahtar, { deger: null, zaman: Date.now(), promise: null });
        return null;
      });

    eumZamanOnbellek.set(anahtar, { deger: onbellek ? onbellek.deger : null, zaman: onbellek ? onbellek.zaman : 0, promise: p });
    return p;
  }

  // --- Ham sorgu ------------------------------------------------------------

  /* Zaman aşımlı düz getirmeler (AMeDAS gibi WMS olmayan kaynaklar için).
   * Sessiz fallback YOK: hata yukarı fırlar ve SOURCE_ERROR üretir.
   */
  /* v10.8.01 / B11: Zaman aşımı BAŞLIK + GÖVDE + PARSE'ı kapsar.
   * Eski kod zamanlayıcıyı başlık gelir gelmez temizliyordu; gövdesini hiç
   * tamamlamayan bir sağlayıcıda `.json()`/`.text()` sonsuza kadar bekliyordu.
   * Ölçüm: 6603 ms sonunda DWD/H40B/AMeDAS yolları `pending`, abort edilen 0.
   * Zamanlayıcı artık gövde tüketimi bitene kadar açık kalır ve `finally`
   * içinde temizlenir; abort gövde okumasını da iptal eder.
   */
  function zamanAsimiIle(url, tuketici) {
    var kontrol = typeof AbortController !== "undefined" ? new AbortController() : null;
    var zamanlayici = kontrol ? setTimeout(function () { kontrol.abort(); }, ZAMAN_ASIMI_MS) : null;
    var secenek = { cache: "no-store" };
    if (kontrol) secenek.signal = kontrol.signal;
    var temizle = function () { if (zamanlayici) { clearTimeout(zamanlayici); zamanlayici = null; } };
    return fetch(url, secenek)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        // Gövde burada tüketilir; zamanlayıcı HÂLÂ açıktır.
        return tuketici ? tuketici(r) : r;
      })
      .then(function (sonuc) { temizle(); return sonuc; },
            function (e) {
              temizle();
              throw new Error(e && e.name === "AbortError" ? "zaman aşımı" : ((e && e.message) || "ağ hatası"));
            });
  }

  function getir(url) { return zamanAsimiIle(url, null); }
  function sorgulaJson(url) { return zamanAsimiIle(url, function (r) { return r.json(); }); }
  function sorgulaMetin(url) { return zamanAsimiIle(url, function (r) { return r.text(); }); }

  function sorgula(url, acikDamga) {
    // v10.8.01 / B11: zamanlayıcı gövde okumasını da kapsar (bkz. zamanAsimiIle).
    var kontrol = typeof AbortController !== "undefined" ? new AbortController() : null;
    var zamanlayici = kontrol ? setTimeout(function () { kontrol.abort(); }, ZAMAN_ASIMI_MS) : null;
    var secenek = { cache: "no-store" };
    if (kontrol) secenek.signal = kontrol.signal;
    var temizle = function () { if (zamanlayici) { clearTimeout(zamanlayici); zamanlayici = null; } };

    return fetch(url, secenek)
      .then(function (r) {
        if (!r.ok) { temizle(); return { durum: "unavailable", neden: "HTTP " + r.status }; }
        return r.json().then(function (j) {
          temizle();
          var ozellikler = (j && j.features && j.features[0] && j.features[0].properties) || null;
          /* v10.8.01 / B02: ÜRÜN GEÇERLİLİK ZAMANI ile SORGU YANIT SAATİ ayrıldı.
           * Eski kod `j.timeStamp` (sunucunun yanıtı ürettiği an) değerini ürün
           * saatine yedek yapıyordu. Ölçüm: NOAA'dan bilerek istenen 8sa51dk'lık
           * tarihsel kare "0 dakika, taze" kabul edildi ve A seviyesi WET karar
           * üretti. Yanıt saati ölçüm saati DEĞİLDİR; artık ayrı alanda taşınır
           * ve geçerlilik bilinmiyorsa damga null kalır (taze sayılmaz).
           */
          var urunDamgasi = acikDamga || (ozellikler && (ozellikler.time || ozellikler.TIME)) || null;
          var yanitDamgasi = (j && j.timeStamp) || null;
          var sonuc = {
            damga: urunDamgasi,          // yalnız gerçek ürün geçerlilik zamanı
            yanitZamani: yanitDamgasi,   // teşhis amaçlı; tazelik hesabına girmez
            damgaKaynagi: acikDamga ? "explicit" : (urunDamgasi ? "feature" : "unknown")
          };
          if (!ozellikler) { sonuc.durum = "out_of_coverage"; return sonuc; }
          sonuc.durum = "ok"; sonuc.ozellikler = ozellikler;
          return sonuc;
        }, function () {
          temizle();
          return { durum: "unavailable", neden: "JSON çözülemedi" };
        });
      })
      .catch(function (e) {
        temizle();
        var abort = e && (e.name === "AbortError");
        return { durum: "unavailable", neden: abort ? "zaman aşımı" : (e && e.message) || "ağ hatası" };
      });
  }

  // --- Kaynak okuyucular ----------------------------------------------------
  //
  // Her kaynak iki katmanlıdır:
  //   nokta*()  : TEK koordinatı okur, ham birim döndürür
  //   oku*()    : 3×3 uzamsal tarama yapar, DURUM enum'una çevirir
  // Bu ayrım sayesinde uzamsal mantık tek yerde tanımlıdır ve her sağlayıcıda
  // aynı davranır.

  // H40B: EUMETSAT H-SAF, MTG 0°. Sayısal mm/h + kalite indeksi. PT10M.
  function noktaH40b(lat, lon, merkez, zaman) {
    var url = wmsUrl(EUM_TABAN + "/mtg_fd/wms", "mtg_fd:h40b", "mtg_fd:h40b", lat, lon, zaman);
    return sorgula(url, zaman).then(function (s) {
      if (s.durum !== "ok") return { merkez: merkez, gecerli: false, neden: s.neden || s.durum, damga: zaman || s.damga };
      var hiz = s.ozellikler.Instantaneous_rain_rate;
      var kalite = s.ozellikler.Quality_index;
      if (!sayiMi(hiz)) return { merkez: merkez, gecerli: false, neden: "rain_rate sayı değil" };
      // Negative precipitation/quality is a product fill value, never DRY.
      if (Number(hiz) < 0 || (sayiMi(kalite) && Number(kalite) < 0)) return { merkez: merkez, gecerli: false, neden: "nodata" };
      return {
        merkez: merkez, gecerli: true, islak: Number(hiz) > 0,
        mmSaat: Number(hiz), kalite: sayiMi(kalite) ? Number(kalite) : null,
        damga: zaman || s.damga
      };
    });
  }

  // ECCC GeoMet: Kanada + ABD radar mozaiği, 1 km. Gerçek YER RADARIDIR.
  function noktaEccc(lat, lon, merkez) {
    var url = wmsUrl(ECCC_TABAN, "RADAR_1KM_RRAI", "RADAR_1KM_RRAI", lat, lon);
    return sorgula(url).then(function (s) {
      if (s.durum !== "ok") return { merkez: merkez, gecerli: false, neden: s.neden || s.durum };
      var deger = s.ozellikler.value;
      if (!sayiMi(deger)) return { merkez: merkez, gecerli: false, neden: "value sayı değil" };
      if (Number(deger) < 0) return { merkez: merkez, gecerli: false, neden: "nodata" };
      return {
        merkez: merkez, gecerli: true, islak: Number(deger) > 0,
        mmSaat: Number(deger), kalite: null,
        sinif: s.ozellikler["class"] || null,
        damga: s.ozellikler.time || s.damga
      };
    });
  }

  /* H63: MSG IODC. WMS yalnız RGB döndürür; SAYISAL DEĞER YOKTUR.
   *
   * ÖLÇÜLEN PALET DAVRANIŞI (30.08.2026, IODC kapsamında 48 noktalık ızgara):
   * 44 nokta tam siyah `rgb(0,0,0)`, 4 nokta doygun renkli (kanal farkı 51–88,
   * parlaklık 199–255). **Ara ton gözlenmedi.** Yani palet pratikte ikili
   * davranıyor ve eski `(r+g+b) > 12` eşiği ile aşağıdaki ölçüt bu örneklemde
   * AYNI sonucu veriyor (ikisi de 4/48).
   *
   * Yeni ölçüt yine de tercih edildi çünkü daha savunulabilir: yağış alanının
   * işareti "siyah olmamak" değil, RENKLİ olmaktır. Yeniden örnekleme veya
   * sıkıştırma ara ton üretirse bu ölçüt korur, diğeri korumaz. Fakat
   * "eski eşik hatalıydı" iddiası ÖLÇÜMLE DESTEKLENMİYOR — palet o kadar
   * ayrık ki fark üretmiyor.
   *
   * AÇIK KALAN: paletin sayısal karşılığı (hangi renk hangi mm/sa) resmî ürün
   * dokümantasyonundan doğrulanmadı. Bu yüzden şiddet HÂLÂ çıkarılmaz; kaynak
   * yalnız oluşum bildirir ve occurrenceOnly işaretlenir.
   */
  function noktaH63(lat, lon, merkez, zaman) {
    var url = wmsUrl(EUM_TABAN + "/msg_iodc/wms", "msg_iodc:h63", "msg_iodc:h63", lat, lon, zaman);
    return sorgula(url, zaman).then(function (s) {
      if (s.durum !== "ok") return { merkez: merkez, gecerli: false, neden: s.neden || s.durum, damga: zaman || s.damga };
      var p = s.ozellikler;
      var r = Number(p.RED_BAND), g = Number(p.GREEN_BAND), b = Number(p.BLUE_BAND);
      if (![r, g, b].every(function (x) { return isFinite(x); })) {
        return { merkez: merkez, gecerli: false, neden: "RGB okunamadı" };
      }
      var enBuyuk = Math.max(r, g, b), enKucuk = Math.min(r, g, b);
      var renkli = (enBuyuk - enKucuk) >= 25 || enBuyuk >= 60;
      return {
        merkez: merkez, gecerli: true, islak: renkli,
        mmSaat: null, kalite: null, yalnizOlusum: true,
        damga: zaman || s.damga,
        rgb: [r, g, b]
      };
    });
  }

  /* JMA AMeDAS — Japonya resmi YER GÖZLEM ağı (~1286 istasyon, 10 dakikalık).
   *
   * Bu bir uydu ürünü değildir; gerçek yağış ölçeridir ve Japonya içinde
   * A seviyesi kanıt sayılır. 30.08.2026 ölçümü: Miyako'ya 0,9 km mesafede
   * istasyon son 1 saatte 1 mm ölçtü; Tokyo çevresinde beş istasyon 0 mm.
   *
   * Uzamsal örnekleme burada yapay değildir: istasyon ağının kendisi uzamsaldır.
   * Merkez = en yakın istasyon, komşuluk = yarıçap içindeki diğer istasyonlar.
   */
  var amedasTabloOnbellek = null;
  var AMEDAS_MERKEZ_KM = 25;      // bunun ötesi "yerinde ölçüm" sayılmaz
  var AMEDAS_KOMSU_KM = 60;       // uzamsal bağlam yarıçapı

  function amedasTablo() {
    if (amedasTabloOnbellek) return amedasTabloOnbellek;
    amedasTabloOnbellek = sorgulaJson(JMA_TABAN + "/const/amedastable.json")
      .catch(function () { amedasTabloOnbellek = null; return null; });
    return amedasTabloOnbellek;
  }

  function amedasMesafe(aLat, aLon, bLat, bLon) {
    var R = 6371, d = function (x) { return x * Math.PI / 180; };
    var dLat = d(bLat - aLat), dLon = d(bLon - aLon);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(d(aLat)) * Math.cos(d(bLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function amedasDamga(zamanMetni) {
    // "2026-08-30T21:50:00+09:00" -> "20260830215000"
    var m = String(zamanMetni || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
    return m ? m[1] + m[2] + m[3] + m[4] + m[5] + m[6] : null;
  }

  function okuAmedas(lat, lon) {
    return sorgulaMetin(JMA_TABAN + "/data/latest_time.txt").then(function (zamanMetni) {
      var damga = amedasDamga(zamanMetni);
      if (!damga) return { kaynak: "amedas", durum: DURUM.SOURCE_ERROR, neden: "zaman damgası çözülemedi" };
      return Promise.all([amedasTablo(), sorgulaJson(JMA_TABAN + "/data/map/" + damga + ".json")])
        .then(function (ikili) {
          var tablo = ikili[0], veri = ikili[1];
          if (!tablo || !veri) return { kaynak: "amedas", durum: DURUM.SOURCE_ERROR, neden: "AMeDAS verisi alınamadı" };

          /* ZAMAN SEMANTİĞİ — v10.7.69 düzeltmesi (Web GPT denetimi, 30.08.2026).
           *
           * İlk sürüm `precipitation1h` okuyordu. Bu YANLIŞ vekildir: H40B ve
           * ECCC *anlık hız* (mm/sa) verirken `precipitation1h` son bir saatte
           * BİRİKEN miktardır, yani geçmişi anlatır.
           *
           * Ölçüm (30.08.2026 23:40 JST, 1284 istasyon): 1 saatte yağış bildiren
           * 50 istasyonun 39'unda son 10 dakikada yağış YOKTU — **%78 ayrışma**.
           * Yani 1h tabanlı "şu an yağıyor" hükmü dört vakanın üçünde yanılırdı.
           * AMeDAS A seviyesi (en yüksek tavan) olduğu için bu, en çok güvenilen
           * kaynağın en yanıltıcı semantiği kullanması demekti.
           *
           * Artık birincil ölçüt `precipitation10m`'dir ve mm/sa'ya çevrilir
           * (10 dk birikimi × 6). `precipitation1h` yalnız BAĞLAM olarak taşınır:
           * "yakın geçmişte yağdı" bilgisi kuru oyunu zayıflatır ama ıslak oyu
           * ÜRETMEZ — şemsiye kararında yalancı-kuru, yalancı-ıslaktan pahalıdır.
           */
          var yakinlar = [];
          Object.keys(tablo).forEach(function (kod) {
            var s = tablo[kod];
            if (!s || !Array.isArray(s.lat) || !Array.isArray(s.lon)) return;
            var sLat = s.lat[0] + s.lat[1] / 60, sLon = s.lon[0] + s.lon[1] / 60;
            var km = amedasMesafe(lat, lon, sLat, sLon);
            if (km > AMEDAS_KOMSU_KM) return;
            var v = veri[kod];
            if (!v) return;
            // [değer, kalite bayrağı]. Bayrak 0 = normal ölçüm.
            var okuAlan = function (alan) {
              var d = Array.isArray(v[alan]) ? v[alan] : null;
              if (!d || !sayiMi(d[0])) return null;
              if (sayiMi(d[1]) && Number(d[1]) !== 0) return null;   // şüpheli ölçüm
              return Number(d[0]);
            };
            var mm10 = okuAlan("precipitation10m");
            var mm1sa = okuAlan("precipitation1h");
            if (mm10 === null && mm1sa === null) return;
            yakinlar.push({
              kod: kod, ad: s.enName || s.kjName || kod, km: km,
              mm10: mm10, mm1sa: mm1sa,
              // Anlık hız vekili: 10 dk birikimi saatlik hıza ölçeklenir.
              anlikMmSaat: mm10 === null ? null : mm10 * 6,
              yakinGecmisIslak: mm10 === 0 && mm1sa !== null && mm1sa > 0
            });
          });

          if (!yakinlar.length) return { kaynak: "amedas", durum: DURUM.OUT_OF_COVERAGE, neden: "yakında geçerli istasyon yok" };
          yakinlar.sort(function (a, b) { return a.km - b.km; });
          // "Şu an" hükmü YALNIZ 10 dakikalık ölçümü olan istasyonlardan kurulur.
          var anlikOlanlar = yakinlar.filter(function (i) { return i.mm10 !== null; });
          var temel = anlikOlanlar.length ? anlikOlanlar : yakinlar;
          var enYakin = temel[0];
          var merkezVar = enYakin.km <= AMEDAS_MERKEZ_KM;
          var anlikVar = enYakin.mm10 !== null;
          var islakSayisi = temel.filter(function (i) { return i.mm10 !== null ? i.mm10 > 0 : false; }).length;
          var yakinGecmisIslakSayisi = temel.filter(function (i) { return i.yakinGecmisIslak; }).length;

          var ozet = {
            ornekSayisi: temel.length,
            merkezGecerli: merkezVar && anlikVar,
            merkezIslak: (merkezVar && anlikVar) ? enYakin.mm10 > 0 : null,
            merkezMmSaat: (merkezVar && anlikVar) ? enYakin.anlikMmSaat : null,
            medyanMmSaat: medyan(anlikOlanlar.map(function (i) { return i.anlikMmSaat; })),
            azamiMmSaat: anlikOlanlar.length ? Math.max.apply(null, anlikOlanlar.map(function (i) { return i.anlikMmSaat; })) : null,
            islakNoktaSayisi: islakSayisi,
            cevreIslakOrani: temel.length ? Math.round((islakSayisi / temel.length) * 100) / 100 : null,
            komsulukKm: AMEDAS_KOMSU_KM,
            istasyon: enYakin.ad,
            istasyonKm: Math.round(enYakin.km * 10) / 10,
            istasyonKodu: enYakin.kod,
            // Denetim izi: hangi zaman ölçeğinden hüküm verildiği görünür olmalı.
            olcumPenceresi: anlikVar ? "10dk" : "1sa",
            sonSaatMm: enYakin.mm1sa,
            yakinGecmisIslakNokta: yakinGecmisIslakSayisi
          };

          /* 10 dakikalık ölçüm yoksa "şu an yağıyor" hükmü VERİLMEZ.
           * 1 saatlik birikim ıslaksa bu yalnız bağlamdır; UNKNOWN döneriz ki
           * geçmiş yağış bugünkü kararı ıslak göstermesin.
           */
          if (!anlikVar) {
            if (enYakin.mm1sa !== null && enYakin.mm1sa > 0) {
              return tazelikUygula({
                kaynak: "amedas", tur: "ground", durum: DURUM.UNKNOWN,
                neden: "yalnız 1 saatlik birikim var; anlık hüküm verilemez",
                mmSaat: null, kalite: null, uzamsal: ozet, damga: zamanMetni
              }, SAGLAYICILAR.amedas.azamiYasDk);
            }
          }

          var durum = durumTuret(ozet);
          return tazelikUygula({
            kaynak: "amedas",
            tur: "ground",
            durum: durum,
            mmSaat: ozet.merkezMmSaat,
            kalite: null,
            // Yakın geçmişte yağış varken kuru oyu ZAYIFLATILIR: ölçüm
            // çözünürlüğü (0.5 mm adım) hafif çiselemeyi 10 dk'da 0 gösterebilir.
            // Şemsiye kararında yalancı-kuru, yalancı-ıslaktan pahalıdır.
            kuruOyuZayif: durum === DURUM.DRY && yakinGecmisIslakSayisi > 0,
            uzamsal: ozet,
            damga: zamanMetni
          }, SAGLAYICILAR.amedas.azamiYasDk);
        });
    }).catch(function (e) {
      return { kaynak: "amedas", durum: DURUM.SOURCE_ERROR, neden: (e && e.message) || "AMeDAS hatası" };
    });
  }

  /* Genel uzamsal tarayıcı: bir nokta okuyucusunu 3×3 ızgarada koşturur. */
  function uzamsalTara(ad, noktaOkuyucu, lat, lon, varsayilanDamga) {
    var noktalar = uzamsalNoktalar(lat, lon);
    return Promise.all(noktalar.map(function (n) {
      return noktaOkuyucu(n.lat, n.lon, n.merkez)
        .catch(function (e) { return { merkez: n.merkez, gecerli: false, neden: (e && e.message) || "hata" }; });
    })).then(function (okumalar) {
      var gecerli = okumalar.filter(function (o) { return o && o.gecerli; });
      if (!gecerli.length) {
        var ilkNeden = (okumalar.find(function (o) { return o && o.neden; }) || {}).neden;
        var tumSifir = okumalar.length > 0 && okumalar.every(function (o) {
          return o && o.neden === "zero_reflectivity";
        });
        var tumNodata = okumalar.length > 0 && okumalar.every(function (o) { return o && (o.neden === "nodata" || o.neden === "zero_reflectivity"); });
        var kapsamDisi = ilkNeden === "out_of_coverage";
        return {
          kaynak: ad,
          // Gerçek sıfır eko güvenli biçimde UNKNOWN kalır; kuru kanıt değildir.
          durum: kapsamDisi ? DURUM.OUT_OF_COVERAGE : ((tumSifir || tumNodata) ? DURUM.UNKNOWN : DURUM.SOURCE_ERROR),
          neden: ilkNeden || "hiçbir örnek okunamadı",
          damga: varsayilanDamga || null
        };
      }
      var ozet = uzamsalOzet(okumalar);
      var durum = durumTuret(ozet);
      var kaliteler = gecerli.filter(function (o) { return sayiMi(o.kalite); }).map(function (o) { return Number(o.kalite); });
      var merkez = okumalar.find(function (o) { return o && o.merkez && o.gecerli; });
      var damga = (merkez && merkez.damga) || (gecerli[0] && gecerli[0].damga) || varsayilanDamga || null;
      var q = merkez && sayiMi(merkez.kalite) ? Number(merkez.kalite) : (kaliteler.length ? medyan(kaliteler) : null);
      var seviye = SAGLAYICILAR[ad] ? SAGLAYICILAR[ad].seviye : null;
      var bant = kaliteBandi(q);
      return tazelikUygula({
        kaynak: ad,
        tur: SAGLAYICILAR[ad] ? SAGLAYICILAR[ad].tur : null,
        durum: durum,
        mmSaat: ozet.merkezMmSaat,
        kalite: q,
        kaliteBandi: bant,
        // Geriye dönük uyum + okunabilirlik: kalite tavanı, eski adıyla "güven
        // çarpanı"dır. v10.7.69'da doğrusal çarpan DEĞİL kademeli tavandır.
        guvenCarpani: kaliteTavani(bant, seviye),
        dusukKalite: bant === KALITE_BANDI.DUSUK || bant === KALITE_BANDI.GECERSIZ,
        yalnizOlusum: gecerli.some(function (o) { return o.yalnizOlusum === true; }),
        uzamsal: ozet,
        damga: damga
      }, SAGLAYICILAR[ad] ? SAGLAYICILAR[ad].azamiYasDk : 30);
    });
  }

  /* NOAA MRMS — base reflectivity (dBZ) -> yağış oranı.
   *
   * KALİBRASYON VARSAYIMI, açıkça işaretlenmiştir: dBZ doğrudan mm/sa değildir.
   * Standart Marshall–Palmer Z–R ilişkisi kullanılır (Z = 200·R^1.6):
   *     R = (10^(dBZ/10) / 200)^(1/1.6)
   * Bu meteorolojide yaygın bir dönüşümdür ama yağış tipine göre sapar (kar,
   * dolu, çok hafif çiseleme). Ham dBZ de taşınır ki denetim yapılabilsin.
   *
   * `Band1 = 0` "eko yok" demektir; MRMS'te bu tipik kuru değerdir.
   */
  var MRMS_ESIK_DBZ = 5;   // altı gürültü/temiz hava eko sayılır

  function dbzToMmSaat(dbz) {
    if (!sayiMi(dbz)) return null;
    var d = Number(dbz);
    if (d < MRMS_ESIK_DBZ) return 0;
    var z = Math.pow(10, d / 10);
    return Math.round(Math.pow(z / 200, 1 / 1.6) * 100) / 100;
  }

  /* MRMS YALNIZ POZİTİF KANIT SAĞLAYICISIDIR — bilinçli asimetri.
   *
   * Ölçüm (30.08.2026): MRMS Toronto, Vancouver, Montreal ve Winnipeg'de
   * `Band1 = 0` döndürüyor. Fakat bu bir CONUS (ABD anakarası) mozaiğidir ve
   * Kanada içlerini kapsamaz — yani oradaki `0`, "yağış yok" değil "kapsamıyorum"
   * anlamına gelebilir. Enlem/boylam kutusuyla ABD–Kanada ayrımı yapmak da
   * mümkün değildir (Great Lakes bölgesinde sınır iç içedir).
   *
   * Projenin temel ilkesi gereği ("kaynak yok ASLA kuru demek değildir") MRMS'in
   * sıfır değeri hüküm sayılmaz: yalnız `dBZ > eşik` olduğunda geçerli örnek
   * üretir. Böylece MRMS ECCC'nin KAÇIRDIĞINI yakalar (ölçülen vaka: 42°N/90°B'de
   * MRMS `24 dBZ` görürken ECCC `Undetected` diyordu), fakat hiçbir yerde yanlış
   * kuru hüküm veremez. Kuru kararı Kanada'nın kendi ağı ECCC'den gelir.
   */
  /* v10.8.01 / B02: MRMS yanıtı `properties` içinde yalnız `Band1` taşır; ürün
   * geçerlilik zamanı yoktur. Eskiden top-level `timeStamp` (GeoServer'ın yanıtı
   * ürettiği an) ürün saati yerine kullanılıyordu ve 8sa51dk'lık tarihsel kare
   * "0 dakika, taze" görünüyordu. Artık katmanın ilan edilen varsayılan kare
   * zamanı GetCapabilities'ten keşfedilir, TÜM noktalara aynı açık TIME verilir
   * ve aynı değer `validTime` olarak taşınır. Keşif başarısızsa damga null kalır;
   * `tazelikUygula` bunu "taze değil" sayar (bkz. bilinmeyen geçerlilik kuralı).
   */
  function noktaMrms(lat, lon, merkez, acikZaman) {
    var url = wmsUrl("https://nowcoast.noaa.gov/geoserver/weather_radar/wms",
      "conus_base_reflectivity_mosaic", "conus_base_reflectivity_mosaic", lat, lon, acikZaman || null);
    return sorgula(url, acikZaman || null).then(function (s) {
      if (s.durum !== "ok") return { merkez: merkez, gecerli: false, neden: s.neden || s.durum };
      var dbz = s.ozellikler.Band1;
      if (!sayiMi(dbz)) return { merkez: merkez, gecerli: false, neden: "Band1 sayı değil" };
      var mm = dbzToMmSaat(dbz);
      if (!(mm > 0)) {
        // Sıfır eko: kapsama teyidi olmadığı için KURU HÜKMÜ VERİLMEZ.
        return { merkez: merkez, gecerli: false, neden: "zero_reflectivity" };
      }
      return {
        merkez: merkez, gecerli: true, islak: true,
        mmSaat: mm, kalite: null, dbz: Number(dbz),
        damga: acikZaman || s.damga || null
      };
    });
  }

  function okuH40b(lat, lon) {
    return eumGecerlilikZamani(EUM_TABAN + "/mtg_fd/wms", "h40b").then(function (zaman) {
      return uzamsalTara("h40b", function (pLat, pLon, pMerkez) {
        return noktaH40b(pLat, pLon, pMerkez, zaman);
      }, lat, lon, zaman);
    });
  }
  /* v10.8.01 / B02: Önce katmanın ilan edilen kare zamanı keşfedilir, sonra tüm
   * uzamsal örnekler AYNI açık TIME ile sorgulanır. Böylece hem noktalar arasında
   * zaman tutarlılığı sağlanır hem de tazelik gerçek ürün saatinden hesaplanır.
   */
  var MRMS_TABAN = "https://nowcoast.noaa.gov/geoserver/weather_radar/wms";
  var MRMS_KATMAN = "conus_base_reflectivity_mosaic";

  function okuMrms(lat, lon) {
    return eumGecerlilikZamani(MRMS_TABAN, MRMS_KATMAN).then(function (zaman) {
      return uzamsalTara("mrms", function (pLat, pLon, pMerkez) {
        return noktaMrms(pLat, pLon, pMerkez, zaman);
      }, lat, lon, zaman || null);
    });
  }

  /* DWD RADOLAN-RY — Almanya ulusal radar kompoziti (A seviyesi).
   * GRAY_INDEX mm/5dk taşır; saatlik hıza çevrilir. Kapsama dışında sağlayıcı
   * BOŞ `features` döndürdüğü için sıfır ile kapsama dışı karışmaz.
   */
  var DWD_5DK_TO_SAAT = 12;

  function noktaDwd(lat, lon, merkez) {
    var url = wmsUrl("https://maps.dwd.de/geoserver/dwd/wms", "dwd:RADOLAN-RY", "dwd:RADOLAN-RY", lat, lon);
    return sorgula(url).then(function (s) {
      if (s.durum !== "ok") return { merkez: merkez, gecerli: false, neden: s.neden || s.durum };
      var g = s.ozellikler.GRAY_INDEX;
      if (!sayiMi(g)) return { merkez: merkez, gecerli: false, neden: "GRAY_INDEX sayı değil" };
      if (Number(g) < 0) return { merkez: merkez, gecerli: false, neden: "nodata" };
      var mm = Math.round(Number(g) * DWD_5DK_TO_SAAT * 100) / 100;
      return {
        merkez: merkez, gecerli: true, islak: mm > 0,
        mmSaat: mm, kalite: null,
        damga: s.ozellikler.TIME || s.damga
      };
    });
  }

  function okuDwd(lat, lon) { return uzamsalTara("dwd", noktaDwd, lat, lon); }

  /* ── v10.8.42 — UZAK RADARIN SIFIRI KURU HÜKMÜ DEĞİLDİR (Monterrey) ──────
   *
   * ÖLÇÜLDÜ (23.09.2026 ~12:06Z): ECCC `RADAR_1KM_RRAI` Monterrey (25,67 K /
   * 100,31 B) için `value=0, class=Undetected` döndürdü; resmi
   * `RADAR_COVERAGE_RRAI` katmanı da noktayı "kapsanıyor" sayıyor. Oysa en
   * yakın radar KBRO (Brownsville) 291 km uzakta. Torreón (517 km) ve açık
   * Pasifik ise boş yanıt verdi — kompozitin kendi maskesi bu iki mesafe
   * arasında bitiyor.
   *
   * FİZİK (4/3 Dünya modeli, 0,5 derece en alçak tarama, ~1 derece hüzme):
   *     menzil   ışın merkezi   ışının alt kenarı
   *     100 km      1,5 km          0,6 km
   *     150 km      2,6 km          1,4 km
   *     200 km      4,1 km          2,4 km
   *     291 km      7,5 km          5,1 km   <- Monterrey
   * 5 km'nin altındaki bulutlardan düşen yağış Monterrey'de radar ışınının
   * ALTINDAN geçer. Orada sıfır "yağış yok" değil, "görmedim"dir — v10.8.42
   * KURAL C'de uydu için kapatılan fiziksel açığın aynısı (bulut tepesini
   * görmek yerdeki yağışı görmek değildir).
   *
   * KURAL: konum en yakın radara RADAR_KURU_MENZIL_KM'den uzaksa ECCC'nin
   * KURU hükmü UNKNOWN'a çevrilir. ISLAK ve YAKIN-ISLAK hükümler korunur:
   * radarın gördüğü yağış gerçektir. Eşik 150 km: ışının alt kenarı ~1,4 km,
   * katmanlı yağışın büyük bölümü içinde kalır.
   *
   * LİSTE: NCEI `nexrad-stations.txt` (ECCC ön filtre kutusundaki 153 NEXRAD)
   * + ECCC S-band ağı (33 radar). NWS radar API'siyle ortak 35 istasyonun en
   * büyük sapması 0,19 km. Liste eksik kalırsa sonuç GÜVENLİ yöndedir:
   * listede olmayan bir radarın yakınında kuru hüküm verilmez ve karar model
   * yedeğine düşer; yalancı kuru üretilmez.
   */
  var RADAR_KURU_MENZIL_KM = 150;
  var KOMPOZIT_RADARLARI = [
    ["KABR", 45.455833, -98.413333], ["KABX", 35.149722, -106.82388], ["KAKQ", 36.98405, -77.007361],
    ["KAMA", 35.233333, -101.70927], ["KAMX", 25.611083, -80.412667], ["KAPX", 44.90635, -84.719533],
    ["KARX", 43.822778, -91.191111], ["KATX", 48.194611, -122.49569], ["KBBX", 39.495639, -121.63161],
    ["KBGM", 42.199694, -75.984722], ["KBHX", 40.498583, -124.29216], ["KBIS", 46.770833, -100.76055],
    ["KBLX", 45.853778, -108.6068], ["KBMX", 33.172417, -86.770167], ["KBOX", 41.955778, -71.136861],
    ["KBRO", 25.916, -97.418967], ["KBUF", 42.948789, -78.736781], ["KBYX", 24.5975, -81.703167],
    ["KCAE", 33.948722, -81.118278], ["KCBW", 46.03925, -67.806431], ["KCBX", 43.490217, -116.23603],
    ["KCCX", 40.923167, -78.003722], ["KCLE", 41.413217, -81.859867], ["KCLX", 32.655528, -81.042194],
    ["KCRI", 35.238333, -97.46], ["KCRP", 27.784017, -97.51125], ["KCXX", 44.511, -73.166431],
    ["KCYS", 41.151919, -104.80603], ["KDAX", 38.501111, -121.67783], ["KDDC", 37.760833, -99.968889],
    ["KDFX", 29.273139, -100.28033], ["KDGX", 32.279944, -89.984444], ["KDIX", 39.947089, -74.410731],
    ["KDLH", 46.836944, -92.209722], ["KDMX", 41.7312, -93.722869], ["KDOX", 38.825767, -75.440117],
    ["KDTX", 42.7, -83.471667], ["KDVN", 41.611667, -90.580833], ["KDYX", 32.5385, -99.254333],
    ["KEAX", 38.81025, -94.264472], ["KEMX", 31.89365, -110.63025], ["KENX", 42.586556, -74.064083],
    ["KEOX", 31.460556, -85.459389], ["KEPZ", 31.873056, -106.698], ["KESX", 35.70135, -114.89165],
    ["KEVX", 30.565033, -85.921667], ["KEWX", 29.704056, -98.028611], ["KEYX", 35.09785, -117.56075],
    ["KFCX", 37.0244, -80.273969], ["KFDR", 34.362194, -98.976667], ["KFDX", 34.634167, -103.61888],
    ["KFFC", 33.36355, -84.56595], ["KFSD", 43.587778, -96.729444], ["KFSX", 34.574333, -111.19844],
    ["KFTG", 39.786639, -104.5458], ["KFWS", 32.573, -97.30315], ["KGGW", 48.206361, -106.62469],
    ["KGJX", 39.062169, -108.21376], ["KGLD", 39.366944, -101.70027], ["KGRB", 44.498633, -88.111111],
    ["KGRK", 30.721833, -97.382944], ["KGRR", 42.893889, -85.544889], ["KGSP", 34.883306, -82.219833],
    ["KGWX", 33.896917, -88.329194], ["KGYX", 43.891306, -70.256361], ["KHDC", 30.5193, -90.4074],
    ["KHDX", 33.077, -106.12003], ["KHGX", 29.4719, -95.078733], ["KHNX", 36.314181, -119.63213],
    ["KHPX", 36.736972, -87.285583], ["KHTX", 34.930556, -86.083611], ["KICT", 37.654444, -97.443056],
    ["KICX", 37.59105, -112.86218], ["KILN", 39.420483, -83.82145], ["KILX", 40.1505, -89.336792],
    ["KIND", 39.7075, -86.280278], ["KINX", 36.175131, -95.564161], ["KIWA", 33.289233, -111.66991],
    ["KIWX", 41.358611, -85.7], ["KJAX", 30.484633, -81.7019], ["KJGX", 32.675683, -83.350833],
    ["KJKL", 37.590833, -83.313056], ["KLBB", 33.654139, -101.81416], ["KLCH", 30.125306, -93.215889],
    ["KLGX", 47.116944, -124.10666], ["KLIX", 30.336667, -89.825417], ["KLNX", 41.957944, -100.57622],
    ["KLOT", 41.604444, -88.084444], ["KLRX", 40.73955, -116.8027], ["KLSX", 38.698611, -90.682778],
    ["KLTX", 33.98915, -78.429108], ["KLVX", 37.975278, -85.943889], ["KLWX", 38.976111, -77.4875],
    ["KLZK", 34.8365, -92.262194], ["KMAF", 31.943461, -102.18925], ["KMAX", 42.081169, -122.71736],
    ["KMBX", 48.393056, -100.86444], ["KMHX", 34.775908, -76.876189], ["KMKX", 42.9679, -88.550667],
    ["KMLB", 28.113194, -80.654083], ["KMOB", 30.679444, -88.24], ["KMPX", 44.848889, -93.565528],
    ["KMQT", 46.531111, -87.548333], ["KMRX", 36.168611, -83.401944], ["KMSX", 47.041, -113.98622],
    ["KMTX", 41.262778, -112.44777], ["KMUX", 37.155222, -121.89844], ["KMVX", 47.527778, -97.325556],
    ["KMXX", 32.53665, -85.78975], ["KNKX", 32.919017, -117.0418], ["KNQA", 35.344722, -89.873333],
    ["KOAX", 41.320369, -96.366819], ["KOHX", 36.247222, -86.5625], ["KOKX", 40.865528, -72.863917],
    ["KOTX", 47.680417, -117.62677], ["KOUN", 35.236058, -97.46235], ["KPAH", 37.068333, -88.771944],
    ["KPBZ", 40.531717, -80.217967], ["KPDT", 45.69065, -118.85293], ["KPOE", 31.155278, -92.976111],
    ["KPUX", 38.45955, -104.18135], ["KRAX", 35.665519, -78.48975], ["KRGX", 39.754056, -119.46202],
    ["KRIW", 43.066089, -108.4773], ["KRLX", 38.311111, -81.722778], ["KRTX", 45.715039, -122.965],
    ["KSFX", 43.1056, -112.68613], ["KSGF", 37.235239, -93.400419], ["KSHV", 32.450833, -93.84125],
    ["KSJT", 31.371278, -100.4925], ["KSOX", 33.817733, -117.636], ["KSRX", 35.290417, -94.361889],
    ["KTBW", 27.7055, -82.401778], ["KTFX", 47.459583, -111.38533], ["KTLH", 30.397583, -84.328944],
    ["KTLX", 35.333361, -97.277761], ["KTWX", 38.99695, -96.23255], ["KTYX", 43.755694, -75.679861],
    ["KUDX", 44.124722, -102.83], ["KUEX", 40.320833, -98.441944], ["KVAX", 30.890278, -83.001806],
    ["KVBX", 34.83855, -120.39791], ["KVNX", 36.740617, -98.127717], ["KVTX", 34.412017, -119.17875],
    ["KVWX", 38.26025, -87.724528], ["KYUX", 32.495281, -114.65671], ["PABC", 60.791944, -161.87638],
    ["PACG", 56.852778, -135.52916], ["PAEC", 64.511389, -165.295], ["PAHG", 60.725914, -151.35146],
    ["PAIH", 59.460767, -146.30344], ["PAKC", 58.679444, -156.62944], ["PAPD", 65.035114, -147.50143],
    ["CASAG", 49.01662, -122.48698], ["CASBE", 50.57118, -105.1829], ["CASBV", 45.70634, -73.85852],
    ["CASBI", 45.79317, -80.53385], ["CASCV", 53.56056, -114.14495], ["CASCM", 46.22232, -65.69924],
    ["CASCL", 54.3785, -110.061378], ["CASDR", 49.85823, -92.79698], ["CASTS", 44.2305662, -79.78033],
    ["CASET", 43.37243, -81.3807], ["CASFM", 56.375642, -111.215177], ["CASFW", 50.54887, -101.0857],
    ["CASFT", 45.04101, -76.11617], ["CASGO", 45.0985, -63.70433], ["CASHP", 49.527017, -123.853583],
    ["CASHR", 47.32644, -53.12658], ["CASKR", 43.96393, -79.57388], ["CASLA", 48.55136, -77.80809],
    ["CASMM", 48.93028, -57.83417], ["CASMB", 45.94972, -60.20521], ["CASMA", 47.977908, -71.430833],
    ["CASMR", 47.24773, -84.59652], ["CASSS", 50.3695, -119.06436], ["CASPG", 53.61308, -122.95441],
    ["CASRA", 52.52048, -107.44269], ["CASSF", 46.449556, -71.913831], ["CASSU", 50.3125, -110.19556],
    ["CASRF", 49.28146, -81.79406], ["CASSR", 55.69494, -119.23043], ["CASSM", 51.20613, -113.39937],
    ["CASSN", 48.595876, -89.100129], ["CASVD", 48.48028, -67.60111], ["CASWL", 50.15389, -97.77833]
  ];

  function enYakinKompozitRadar(lat, lon) {
    var enlem = Number(lat), boylam = Number(lon);
    if (!isFinite(enlem) || !isFinite(boylam)) return null;
    var r = Math.PI / 180;
    var enIyi = null;
    for (var i = 0; i < KOMPOZIT_RADARLARI.length; i += 1) {
      var s = KOMPOZIT_RADARLARI[i];
      var dLat = (s[1] - enlem) * r, dLon = (s[2] - boylam) * r;
      var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(enlem * r) * Math.cos(s[1] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
      var km = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
      if (!enIyi || km < enIyi.km) enIyi = { id: s[0], km: km };
    }
    return enIyi ? { id: enIyi.id, km: Math.round(enIyi.km) } : null;
  }

  function uzakRadarKuruKapisi(sonuc, lat, lon) {
    if (!sonuc || sonuc.durum !== DURUM.DRY) return sonuc;
    var yakin = enYakinKompozitRadar(lat, lon);
    if (yakin && yakin.km <= RADAR_KURU_MENZIL_KM) {
      return Object.assign({}, sonuc, { enYakinRadar: yakin });
    }
    return Object.assign({}, sonuc, {
      durum: DURUM.UNKNOWN,
      uzakRadar: true,
      enYakinRadar: yakin,
      neden: "uzak radar: en yakın radar " + (yakin ? yakin.id + " " + yakin.km + " km" : "bilinmiyor") +
        "; sıfır eko kuru hükmü sayılmaz"
    });
  }

  function okuEccc(lat, lon) {
    return uzamsalTara("eccc", noktaEccc, lat, lon).then(function (s) {
      return uzakRadarKuruKapisi(s, lat, lon);
    });
  }
  function okuH63(lat, lon) {
    return eumGecerlilikZamani(EUM_TABAN + "/msg_iodc/wms", "h63").then(function (zaman) {
      return uzamsalTara("h63", function (pLat, pLon, pMerkez) {
        return noktaH63(pLat, pLon, pMerkez, zaman);
      }, lat, lon, zaman);
    });
  }

  /* Eski API uyumu: v10.7.68'de kalite doğrusal ağırlık çarpanıydı. Artık
   * kademeli tavandır; bu fonksiyon yalnız geriye dönük çağrılar için kalır.
   */
  function kaliteCarpani(kalite) {
    return kaliteTavani(kaliteBandi(sayiMi(kalite) ? Number(kalite) : null));
  }

  // --- Yönlendirici ---------------------------------------------------------

  /*
   * KANIT SEVİYESİNE GÖRE sıralar: önce A (yer gerçeği), sonra B (uydu).
   * "out_of_coverage" bir hata değildir; sıradaki kaynağa geçme sinyalidir.
   * Hiçbiri kapsamıyorsa durum "no_source" olur — bu, karar motoruna
   * "gözlem yok, ağırlığı yeniden dağıt" demektir; "yağış yok" DEMEZ.
   *
   * v10.7.69: Japonya'da AMeDAS (yer ölçümü) H63'ün önüne geçer. Daha önce
   * APAC'te yalnız model yedeği vardı; artık Japonya'da A seviyesi kanıt var.
   */
  var OKUYUCULAR = { eccc: okuEccc, mrms: okuMrms, dwd: okuDwd, amedas: okuAmedas, h40b: okuH40b, h63: okuH63 };

  function siraAdlari(lat, lon) {
    var adaylar = Object.keys(SAGLAYICILAR).filter(function (ad) {
      return onFiltreGecer(ad, lat, lon);
    });
    adaylar.sort(function (a, b) {
      var sa = SAGLAYICILAR[a].seviye, sb = SAGLAYICILAR[b].seviye;
      if (sa !== sb) return sa < sb ? -1 : 1;              // A once
      // Ayni seviyede: sayisal mm/sa veren kaynak once (sifir sayisal > kategorik)
      var ma = SAGLAYICILAR[a].mmSaat ? 0 : 1, mb = SAGLAYICILAR[b].mmSaat ? 0 : 1;
      if (ma !== mb) return ma - mb;
      /* Son ölçüt: DAHA DAR kapsamalı kaynak önce gelir.
       *
       * Gerekçe ölçümle sabittir (30.08.2026): ECCC ABD içinde gerçekten
       * ölçüyor, fakat MRMS'in `24 dBZ` gördüğü bir noktada `Undetected`
       * döndürdü. Router ECCC'ye önce sorup "kuru" cevabıyla yetinseydi o
       * yağış kaçardı. Dar kapsamalı ulusal ağ (MRMS/CONUS, AMeDAS/Japonya)
       * kıtasal mozaikten daha yüksek çözünürlüklü ve yetkilidir.
       */
      var alan = function (ad) {
        var k = SAGLAYICILAR[ad].kapsama;
        return (k.latMax - k.latMin) * (k.lonMax - k.lonMin);
      };
      return alan(a) - alan(b);
    });
    return adaylar;
  }

  function sira(lat, lon) {
    return siraAdlari(lat, lon).map(function (ad) { return OKUYUCULAR[ad]; });
  }

  function dogrudanTeyitEkle(sonuc, adayAdlari, denenen) {
    var dogrudanAdaylar = (adayAdlari || []).filter(function (ad) {
      return SAGLAYICILAR[ad] && SAGLAYICILAR[ad].seviye === SEVIYE.A;
    });
    var secilen = sonuc && sonuc.kaynak && SAGLAYICILAR[sonuc.kaynak]
      ? SAGLAYICILAR[sonuc.kaynak] : null;
    var durum = DOGRUDAN_TEYIT.UNAVAILABLE;
    if (!dogrudanAdaylar.length) durum = DOGRUDAN_TEYIT.NO_COVERAGE;
    else if (secilen && secilen.seviye === SEVIYE.A) {
      if (sonuc.durum === DURUM.WET) durum = DOGRUDAN_TEYIT.WET;
      else if (sonuc.durum === DURUM.DRY) durum = DOGRUDAN_TEYIT.DRY;
      else if (sonuc.durum === DURUM.NEARBY_WET) durum = DOGRUDAN_TEYIT.NEARBY_WET;
    }
    return Object.assign({}, sonuc || {}, {
      dogrudanTeyit: {
        durum: durum,
        kaynaklar: dogrudanAdaylar,
        denenen: (denenen || []).filter(function (d) {
          return d && dogrudanAdaylar.indexOf(d.kaynak) >= 0;
        })
      }
    });
  }

  /* Birden fazla kanıt aynı fixture/gelecek sağlayıcı yolunda birleştiğinde
   * kaynakları skor torbasına atmaz; en yüksek A>B>C>D seviyesindeki geçerli
   * kanıtı seçer. Aynı seviyedeki WET/DRY çatışması kesin hüküm üretmez.
   */
  function kanitHiyerarsisiCoz(kanitlar) {
    var seviyeSirasi = [SEVIYE.A, SEVIYE.B, SEVIYE.C, SEVIYE.D];
    var uyarlanmis = (kanitlar || []).map(function (k) {
      if (!k) return null;
      return Object.prototype.hasOwnProperty.call(k, "evidenceLevel") ? k : adaptor(k);
    }).filter(Boolean);
    var kullanilabilir = uyarlanmis.filter(function (k) {
      return k.status === "available" && typeof k.wet === "boolean";
    });
    if (!kullanilabilir.length) {
      return { state: DURUM.UNKNOWN, wet: null, evidenceLevel: null, selected: null, conflict: false };
    }
    var seviye = seviyeSirasi.find(function (s) {
      return kullanilabilir.some(function (k) { return k.evidenceLevel === s; });
    }) || null;
    var enYetkili = kullanilabilir.filter(function (k) { return k.evidenceLevel === seviye; });
    var islakVar = enYetkili.some(function (k) { return k.wet === true; });
    var kuruVar = enYetkili.some(function (k) { return k.wet === false; });
    if (islakVar && kuruVar) {
      return { state: DURUM.UNKNOWN, wet: null, evidenceLevel: seviye, selected: null,
               conflict: true, candidates: enYetkili };
    }
    var secilen = enYetkili[0];
    return { state: secilen.wet ? DURUM.WET : DURUM.DRY, wet: secilen.wet,
             evidenceLevel: seviye, selected: secilen, conflict: false,
             ignoredLowerEvidence: kullanilabilir.filter(function (k) { return k.evidenceLevel !== seviye; }) };
  }

  /* NEARBY_WET hiçbir zaman "konumda yağıyor" veya solid evidence değildir.
   * Yalnız model izi/dış tanıkla birleşince yakın-çevre geçişi olarak hero'da
   * görünür olabilir. Şehir adına özel hiçbir koşul yoktur.
   */
  function heroKanitiniCoz(a, baglam) {
    baglam = baglam || {};
    if (!a) return null;
    var oran = a.spatial && sayiMi(a.spatial.cevreIslakOrani)
      ? Number(a.spatial.cevreIslakOrani) : null;
    var uzamsalDestek = oran !== null && oran >= 0.6;
    var disDestek = baglam.externalOccurrence === true;
    var modelMm = sayiMi(baglam.modelPrecipMm) ? Number(baglam.modelPrecipMm) : 0;
    var modelIz = modelMm >= 0.1;
    /* v10.8.51 — İZ SEVİYESİ UYDU KESTİRİMİ TEK BAŞINA HERO OLMAZ.
     * Saha (Marmarakoy/Bandırma 26.09.2026 ~10:05, maintainer fotoğrafları): güneş
     * doğrudan görünürken hero "Lokal Hafif Yağış / Mikro Geçiş" dedi; tek
     * dayanak H-SAF H40B ~0.2 mm/sa (siddetSinifi "trace": < 0.25). Model izi
     * (>= 0.1 mm) bağımsız bir gözlem değildir; komşu pikseller aynı ürünün
     * kendisidir. İz sınıfındaki B kanıtı hero'ya ancak BAĞIMSIZ dış tanıkla ya
     * da modelin ÖLÇÜLEBİLİR yağışıyla (>= 0.5 mm; index.html WEAK_RAIN_MIN_MM
     * ile AYNI) girer; aksi halde yalnız gözlem notunda kalır. İz üstü şiddet
     * (>= 0.25 mm/sa) ve A seviyesi DEĞİŞMEZ; gerçek güçlü yağış zayıflatılmaz. */
    var modelOlculebilir = modelMm >= 0.5;
    var izSeviyesi = a.intensityClass === "trace";

    if (a.status === "available" && a.wet === true) {
      if (a.evidenceLevel === SEVIYE.A) {
        return { kind: "direct_wet", solid: true, nearbyOnly: false,
                 seviye: SEVIYE.A, siddet: a.intensityClass, mm: a.rainRateMmH,
                 tur: a.sourceType, etiket: a.providerLabel, uzamsalDestek: uzamsalDestek,
                 dusukKalite: false, taze: a.fresh === true };
      }
      // B-seviye merkez WET, eşzamanlı model iziyle de occurrence desteği
      // kazanabilir. Bu yalnız hafif/mikro-geçiş hero yetkisidir; uydu
      // kalitesi veya komşuluk zayıfken şiddet yükseltme yetkisi vermez.
      var bDestegi = izSeviyesi ? (disDestek || modelOlculebilir) : (uzamsalDestek || disDestek || modelIz);
      if (a.evidenceLevel === SEVIYE.B && bDestegi) {
        return { kind: "satellite_wet", solid: true, nearbyOnly: false,
                 seviye: SEVIYE.B, siddet: a.intensityClass, mm: a.rainRateMmH,
                 tur: a.sourceType, etiket: a.providerLabel, uzamsalDestek: uzamsalDestek,
                 dusukKalite: a.qualityBand === KALITE_BANDI.DUSUK,
                 taze: a.fresh === true };
      }
      return null;
    }

    if (a.status === "nearby_wet" && a.nearbyWet === true &&
        a.qualityBand !== KALITE_BANDI.GECERSIZ &&
        (modelIz || disDestek || baglam.externalNearby === true)) {
      return { kind: "nearby_transition", solid: false, nearbyOnly: true,
               seviye: a.evidenceLevel || SEVIYE.B, siddet: null, mm: a.rainRateMmH,
               tur: a.sourceType, etiket: a.providerLabel, uzamsalDestek: false,
               dusukKalite: a.qualityBand === KALITE_BANDI.DUSUK,
               taze: a.fresh === true };
    }
    return null;
  }

  function yakinCevreNitelemesiVar(metin) {
    var deger = String(metin || "").toLocaleLowerCase("tr-TR");
    return /\b(nearby|vicinity|surrounding|yakınlarda|yakın|çevrede|çevre|naehe|nähe|umgebung)\b/i.test(deger)
      && !/\b(overhead|at the (station|location)|konumda|istasyonda|üzerinde|ueber dem standort|über dem standort)\b/i.test(deger);
  }

  /* Dış tanığın uzamsal ve olay semantiğini üç ayrı eksende çözer.
   * Dış açıklama kullanıcı diline çevrilirken "Patchy rain nearby" gibi
   * bir ifadenin `nearby` sözcüğü kaybolabilir. Bu yüzden ham ve çevrilmiş
   * açıklama birlikte değerlendirilir; sağlık kapısından geçmeyen metin hiçbir
   * karar bayrağı üretemez.
   *
   * Önemli ayrım: nearby precipitation, thunder kanıtı değildir. Aynı şekilde
   * nearby thunder da konumda thunder kanıtına dönüşmez.
   */
  function disKanitSemantiginiCoz(baglam) {
    baglam = baglam || {};
    var izinli = baglam.decisionAllowed !== false;
    var metin = [baglam.rawDescription, baglam.description]
      .filter(function (v) { return v !== null && v !== undefined && String(v).trim(); })
      .join(" ")
      .toLocaleLowerCase("tr-TR");
    var nearby = yakinCevreNitelemesiVar(metin);
    var precip = /yağmur|sağanak|çiseleme|yağış|rain|shower|drizzle|precipitation|regen|schauer|niederschlag/i.test(metin);
    // Mevcut thunder sözlüğü korunur; bu P2 yalnız kablolama ayrımıdır.
    var thunder = /gök|fırtına|şimşek|thunder|storm|yıldırım|lightning|gewitter|blitz/i.test(metin);

    return {
      precipNearby: izinli && precip && nearby,
      precipAtLocation: izinli && precip && !nearby,
      thunderNearby: izinli && thunder && nearby,
      thunderAtLocation: izinli && thunder && !nearby,
      nearbyQualifier: nearby,
      decisionAllowed: izinli
    };
  }

  function disYagisYetkisiniCoz(baglam) {
    baglam = baglam || {};
    var semantik = disKanitSemantiginiCoz(baglam);
    var izinli = semantik.decisionAllowed !== false;
    var precipMm = Number(baglam.precipMm ?? baglam.precip ?? 0);
    if (!isFinite(precipMm) || precipMm < 0) precipMm = 0;
    var hasPrecipNumeric = precipMm > 0;

    if (!izinli) {
      return {
        kind: "NONE",
        precipAtLocation: false,
        precipNearby: false,
        occurrenceAtLocation: false,
        occurrenceNearby: false,
        numericTrace: false,
        thunderAtLocation: false,
        thunderNearby: false,
        precipMm: precipMm,
        decisionAllowed: false
      };
    }

    if (semantik.precipAtLocation) {
      return {
        kind: "AT_LOCATION",
        precipAtLocation: true,
        precipNearby: false,
        occurrenceAtLocation: true,
        occurrenceNearby: false,
        numericTrace: false,
        thunderAtLocation: semantik.thunderAtLocation === true,
        thunderNearby: semantik.thunderNearby === true,
        precipMm: precipMm,
        decisionAllowed: true
      };
    }

    if (semantik.precipNearby) {
      return {
        kind: "NEARBY",
        precipAtLocation: false,
        precipNearby: true,
        occurrenceAtLocation: false,
        occurrenceNearby: true,
        numericTrace: false,
        thunderAtLocation: semantik.thunderAtLocation === true,
        thunderNearby: semantik.thunderNearby === true,
        precipMm: precipMm,
        decisionAllowed: true
      };
    }

    if (hasPrecipNumeric) {
      return {
        kind: "NUMERIC_TRACE",
        precipAtLocation: false,
        precipNearby: false,
        occurrenceAtLocation: false,
        occurrenceNearby: false,
        numericTrace: true,
        thunderAtLocation: semantik.thunderAtLocation === true,
        thunderNearby: semantik.thunderNearby === true,
        precipMm: precipMm,
        decisionAllowed: true
      };
    }

    return {
      kind: "NONE",
      precipAtLocation: false,
      precipNearby: false,
      occurrenceAtLocation: false,
      occurrenceNearby: false,
      numericTrace: false,
      thunderAtLocation: semantik.thunderAtLocation === true,
      thunderNearby: semantik.thunderNearby === true,
      precipMm: precipMm,
      decisionAllowed: true
    };
  }

  function thunderKanitiniCoz(baglam) {
    baglam = baglam || {};
    if (baglam.lightningObserved === true) return { kind: "DIRECT_LIGHTNING", atLocation: true };
    if (baglam.lightningNearby === true) return { kind: "EXTERNAL_NEARBY", atLocation: false };
    if (baglam.externalThunder === true && baglam.externalNearby !== true) {
      return { kind: "EXTERNAL_AT_LOCATION", atLocation: true };
    }
    // Mevcut model saati gerçekten thunder kodu taşıyorsa, dış kaynağın
    // "nearby" nitelemesi bu ayrı model riskini yok etmez. Yine de model
    // kanıtı doğrudan yıldırım değildir ve atLocation=false kalır.
    if (baglam.modelThunder === true) return { kind: "MODEL_RISK", atLocation: false };
    if (baglam.externalThunder === true && baglam.externalNearby === true) {
      return { kind: "EXTERNAL_NEARBY", atLocation: false };
    }
    return { kind: "NONE", atLocation: false };
  }

  function anahtar(lat, lon) {
    return lat.toFixed(2) + "," + lon.toFixed(2);
  }

  function yagisGercekligiGetir(lat, lon, secenekler) {
    secenekler = secenekler || {};
    var enlem = Number(lat), boylam = Number(lon);

    if (!isFinite(enlem) || !isFinite(boylam) ||
        enlem < -90 || enlem > 90 || boylam < -180 || boylam > 180) {
      return Promise.resolve({ durum: "no_source", neden: "geçersiz koordinat", denenen: [] });
    }

    var ad = anahtar(enlem, boylam);
    var simdi = Date.now();
    if (!secenekler.onbellekYok) {
      var kayit = onbellek.get(ad);
      if (kayit && (simdi - kayit.zaman) < ONBELLEK_MS) {
        return Promise.resolve(Object.assign({}, kayit.sonuc, { onbellekten: true }));
      }
    }

    var adayAdlari = siraAdlari(enlem, boylam);
    var adaylar = adayAdlari.map(function (kaynakAdi) { return OKUYUCULAR[kaynakAdi]; });
    if (!adaylar.length) {
      var bos = dogrudanTeyitEkle(
        { durum: "no_source", neden: "coğrafi ön filtre hiçbir kaynağı seçmedi", denenen: [] },
        adayAdlari,
        []
      );
      onbellek.set(ad, { zaman: simdi, sonuc: bos });
      return Promise.resolve(bos);
    }

    var denenen = [];
    var sonKararDisi = null;

    function dene(i) {
      if (i >= adaylar.length) {
        return sonKararDisi || { durum: "no_source", neden: "kapsam içi kaynak bulunamadı", denenen: denenen };
      }
      return adaylar[i](enlem, boylam).then(function (s) {
        denenen.push({ kaynak: s.kaynak, durum: s.durum, neden: s.neden || null });
        // NEARBY_WET de HÜKÜMDÜR: "merkez kuru ama hücre kenarındayız" bilgisi
        // sıradaki kaynağa geçilerek çöpe atılmaz. Kaynak konuştu; dinliyoruz.
        var tanim = SAGLAYICILAR[s.kaynak];
        /* "Yalniz pozitif" kaynaklarda (MRMS) NEARBY_WET zayif bir sinyaldir ve
         * yerel agin (ECCC) merkez hakkindaki hukmunu ENGELLEMEMELIDIR. Sonraki
         * kaynak da hukum veremezse bu sinyal yine de kullanilir. */
        var zayifYanSinyal = tanim && tanim.yalnizPozitif && s.durum === DURUM.NEARBY_WET;
        if ((s.durum === DURUM.WET || s.durum === DURUM.DRY || s.durum === DURUM.NEARBY_WET) && !zayifYanSinyal) {
          s.denenen = denenen;
          return s;
        }
        if (zayifYanSinyal && !sonKararDisi) {
          sonKararDisi = Object.assign({}, s, { denenen: denenen });
        }
        // Bayat veya belirsiz sonuç karar dışıdır ama tamamen kaybolmaz: daha
        // iyi bir kaynak bulunamazsa en azından "neden bilmiyoruz" anlatılır.
        if (s.durum === DURUM.STALE || s.durum === DURUM.UNKNOWN) {
          sonKararDisi = Object.assign({}, s, { denenen: denenen });
        }
        return dene(i + 1);
      });
    }

    return Promise.resolve(dene(0)).then(function (sonuc) {
      var acikSonuc = dogrudanTeyitEkle(sonuc, adayAdlari, denenen);
      onbellek.set(ad, { zaman: simdi, sonuc: acikSonuc });
      return acikSonuc;
    });
  }

  // --- Karar motoruna verilecek özet ---------------------------------------

  /*
   * Karar motoru bu özeti okur. Kritik nokta: gozlemVar=false olduğunda
   * kaynağın ağırlığı sıfırlanıp KALAN kaynaklar yeniden normalize edilmelidir.
   * Skoru 0 yazıp ağırlığı yerinde bırakmak, v10.7.66'daki hatayı tekrarlar.
   */
  function ozetle(sonuc) {
    var hukumlu = sonuc && (sonuc.durum === DURUM.WET || sonuc.durum === DURUM.DRY);
    if (!hukumlu) {
      return {
        gozlemVar: false,
        yagisVar: null,
        // NEARBY_WET "gözlem yok" değildir; yağış kararı için hüküm vermez ama
        // hücre kenarı bilgisi olarak taşınır ve UI'da gösterilir.
        yakinIslak: !!(sonuc && sonuc.durum === DURUM.NEARBY_WET),
        neden: (sonuc && sonuc.neden) || "gözlem kaynağı yok",
        kaynak: (sonuc && sonuc.kaynak) || null,
        durum: (sonuc && sonuc.durum) || "no_source",
        dogrudanTeyit: (sonuc && sonuc.dogrudanTeyit) || null,
        uzamsal: (sonuc && sonuc.uzamsal) || null,
        yasDakika: sonuc && sonuc.yasDakika,
        kapsam: sonuc && sonuc.kapsam,
        taze: sonuc && sonuc.taze,
        agirlikPayi: 0
      };
    }
    var islak = sonuc.durum === DURUM.WET;
    return {
      gozlemVar: true,
      yagisVar: islak,
      yakinIslak: false,
      mmSaat: sonuc.mmSaat,
      kaynak: sonuc.kaynak,
      tur: sonuc.tur,
      yalnizOlusum: !!sonuc.yalnizOlusum,
      kalite: sonuc.kalite,
      dogrudanTeyit: sonuc.dogrudanTeyit || null,
      dusukKalite: kaliteBandi(sonuc.kalite) === KALITE_BANDI.DUSUK ||
                   kaliteBandi(sonuc.kalite) === KALITE_BANDI.GECERSIZ,
      uzamsal: sonuc.uzamsal || null,
      yasDakika: sonuc.yasDakika,
      kapsam: sonuc.kapsam,
      taze: sonuc.taze,
      agirlikPayi: kaliteTavani(kaliteBandi(sonuc.kalite), SAGLAYICILAR[sonuc.kaynak] ? SAGLAYICILAR[sonuc.kaynak].seviye : null),
      damga: sonuc.damga || null
    };
  }

  /* ---------------------------------------------------------------------
   * KAYNAKTAN BAĞIMSIZ YAĞIŞ GÖZLEM ADAPTÖRÜ  (v10.7.68, 28.08.2026)
   * ---------------------------------------------------------------------
   * Amaç: RainViewer'ın karar motorunda doldurduğu ROLÜ doldurmak — onu
   * taklit etmek değil. Karar motoru "hangi kaynak" olduğunu bilmek zorunda
   * kalmadan tek bir sözleşme okur.
   *
   * ŞEMADA OLMAYAN ALANLAR — BİLEREK:
   *   radarDbz · radarNearDbz · radarTrend · echoTop
   * H40B bir RADAR DEĞİLDİR; uydu tabanlı yağış kestirimidir. Bu alanlar
   * null olarak bile bulunmaz, çünkü null bir alan yıllar sonra "demek ki
   * bir yerden dBZ çıkarıyorduk" diye okunur. Yoklukları kasıtlıdır.
   *
   * KALİTE İNDEKSİ GÜVEN YÜZDESİ DEĞİLDİR. Q43, "%43 ihtimalle doğru"
   * anlamına gelmez; kaynağın kendi retrieval kalite göstergesidir. Arayüzde
   * "Kalite 43/100" diye gösterilir, "%43 güven" diye DEĞİL.
   */

  var YAS_TAZE_DK = 15;    // tam tazelik
  var YAS_KABUL_DK = 60;   // bunun ötesi karar dışı

  function siddetSinifi(mmSaat) {
    if (!sayiMi(mmSaat)) return null;
    var v = Number(mmSaat);
    if (v <= 0) return "none";
    if (v < 0.25) return "trace";
    if (v < 2.5) return "light";
    if (v < 7.6) return "moderate";
    return "heavy";
  }

  var KAYNAK_TURU = { h40b: "satellite", h63: "satellite", eccc: "radar", mrms: "radar", dwd: "radar", amedas: "ground", model: "model" };

  /*
   * Ham okuma sonucunu karar motorunun sözleşmesine çevirir.
   * DİKKAT: unavailable / stale / out_of_coverage / no_source durumlarında
   * wet ASLA false dönmez, null döner. "Kaynak bilmiyor" ile "kaynak kuru
   * diyor" karıştırılırsa gözlem katmanı sessiz bir KURU OYU verir.
   */
  /* Durum normalizasyonu — geriye dönük uyum.
   * v10.7.68 ve öncesi küçük harf ("wet"/"dry") kullanıyordu; v10.7.69 enum'a
   * geçti. Dışarıdan (eski önbellek, eski test fixture'ı, eski çağrı) gelen
   * değerler sessizce "bilinmiyor"a düşmesin diye burada tek noktada eşlenir.
   */
  function durumNormalize(d) {
    var s = String(d == null ? "" : d).trim();
    if (!s) return null;
    var buyuk = s.toUpperCase();
    if (DURUM[buyuk]) return DURUM[buyuk];
    if (buyuk === "NO_SOURCE") return "no_source";
    if (buyuk === "UNAVAILABLE") return DURUM.UNKNOWN;
    if (buyuk === "LOW_QUALITY") return DURUM.UNKNOWN;
    return s;
  }

  function adaptor(sonuc) {
    var bos = {
      source: null, sourceType: null, status: "no_source",
      wet: null, rainRateMmH: null, intensityClass: null,
      qualityIndex: null, ageMinutes: null, coverage: false,
      occurrenceOnly: false, reason: null, directConfirmation: null,
      fresh: false
    };
    if (!sonuc) return bos;

    var kaynak = sonuc.kaynak || null;
    var tanim = kaynak && SAGLAYICILAR[kaynak] ? SAGLAYICILAR[kaynak] : null;
    var q = sayiMi(sonuc.kalite) ? Number(sonuc.kalite) : null;
    var durum = durumNormalize(sonuc.durum);
    var temel = {
      source: kaynak,
      sourceType: (kaynak && KAYNAK_TURU[kaynak]) || null,
      // v10.7.69: kanıt seviyesi. Karar katmanı "bu kaynak neye yetkili"
      // sorusunu artık kaynak ADINA bakarak değil, bu alana bakarak yanıtlar.
      evidenceLevel: tanim ? tanim.seviye : (kaynak === "model" ? SEVIYE.D : null),
      providerLabel: tanim ? tanim.etiket : null,
      directConfirmation: sonuc.dogrudanTeyit ? sonuc.dogrudanTeyit.durum : null,
      state: durum || null,
      status: "unavailable",
      wet: null, rainRateMmH: null, intensityClass: null,
      qualityIndex: q,
      qualityBand: kaliteBandi(q),
      spatial: sonuc.uzamsal || null,
      nearbyWet: false,
      // Yakın geçmişte yağış ölçülmüşken üretilen kuru hüküm zayıftır.
      weakDry: sonuc.kuruOyuZayif === true,
      ageMinutes: sayiMi(sonuc.yasDakika) ? Number(sonuc.yasDakika) : null,
      // Yaş alanının varlığı tek başına tazelik kanıtı değildir. Yalnız
      // upstream'in açıkça taze ilan ettiği gözlem karar oyuna aday olabilir.
      fresh: sonuc.taze === true,
      coverage: sonuc.kapsam !== false,
      occurrenceOnly: !!sonuc.yalnizOlusum,
      reason: sonuc.neden || null
    };

    if (durum !== DURUM.WET && durum !== DURUM.DRY) {
      temel.status = durum === DURUM.OUT_OF_COVERAGE ? "out_of_coverage"
                   : durum === DURUM.STALE ? "stale"
                   : durum === DURUM.NEARBY_WET ? "nearby_wet"
                   : durum === "no_source" ? "no_source" : "unavailable";
      if (temel.status === "out_of_coverage") temel.coverage = false;
      // NEARBY_WET'te ölçüm görünür kalır (UI "yakın çevrede yağış" diyebilsin)
      // ama `wet` NULL'dur: bu bir kuru teyidi DEĞİLDİR ve karara oy vermez.
      if (temel.status === "nearby_wet") {
        temel.rainRateMmH = sayiMi(sonuc.mmSaat) ? Number(sonuc.mmSaat) : null;
        temel.nearbyWet = true;
      }
      return temel;
    }

    // Bayatlık ölçüm katmanında değil, KARAR katmanında belirlenir: kaynak
    // veriyi verdi ama çok eski olabilir. O zaman ölçüm korunur, statü stale.
    if (temel.ageMinutes !== null && temel.ageMinutes > YAS_KABUL_DK) {
      temel.status = "stale";
      temel.rainRateMmH = sayiMi(sonuc.mmSaat) ? Number(sonuc.mmSaat) : null;
      return temel;   // wet null kalır — bayat ölçüm oy KULLANMAZ
    }

    // Kalite bandı GEÇERSİZ ise ölçüm karara alınmaz. Silinmez: kullanıcı
    // "kaynak var ama güvenilmez" bilgisini görmeye devam eder.
    if (temel.qualityBand === KALITE_BANDI.GECERSIZ) {
      temel.status = "low_quality";
      temel.rainRateMmH = sayiMi(sonuc.mmSaat) ? Number(sonuc.mmSaat) : null;
      return temel;
    }

    temel.status = "available";
    temel.wet = durum === DURUM.WET;
    temel.rainRateMmH = sayiMi(sonuc.mmSaat) ? Number(sonuc.mmSaat) : null;
    temel.intensityClass = temel.occurrenceOnly
      ? (temel.wet ? "unknown" : "none")
      : siddetSinifi(temel.rainRateMmH);
    return temel;
  }

  /*
   * Gözlemin karara KATKISINI hesaplar. Deneysel koldan başka yerden
   * çağrılmaz.
   *
   * RainViewer'ın eski %60 ağırlığı DEVRALINMAZ. Radar ile uydu aynı fiziksel
   * kaynak değildir; H40B mikrodalga/IR kestirimidir ve yerel sağanağı radar
   * kadar keskin görmez. Tavan bilinçli olarak %35'tir ve saha verisi
   * biriktikçe ayarlanacaktır — "doğru meteorolojik ağırlık budur" iddiası
   * YOKTUR.
   */
  var DENEYSEL_TAVAN = 0.45;

  /* SEVİYE TAVANLARI — kaynağın semantik yetkisi ağırlığa yansır.
   * A (yer radarı / yer istasyonu): doğrudan ölçüm, en yüksek pay.
   * B (uydu kestirimi): radar değildir; yerel sağanağı radar kadar keskin
   *   görmez, bu yüzden tavanı düşüktür.
   * Bu değerler kalibrasyon parametresidir; "doğru meteorolojik ağırlık budur"
   * iddiası YOKTUR ve saha vakalarıyla ayarlanacaktır.
   */
  var SEVIYE_TAVANI = {};
  SEVIYE_TAVANI[SEVIYE.A] = 0.45;
  SEVIYE_TAVANI[SEVIYE.B] = 0.30;
  SEVIYE_TAVANI[SEVIYE.C] = 0.20;
  SEVIYE_TAVANI[SEVIYE.D] = 0;

  function tazelikCarpani(yasDk) {
    if (yasDk === null || !sayiMi(yasDk)) return 0.6;   // yaş bilinmiyor: ihtiyatlı
    var v = Number(yasDk);
    if (v <= YAS_TAZE_DK) return 1;
    if (v <= 30) return 0.7;
    if (v <= YAS_KABUL_DK) return 0.4;
    return 0;
  }

  function deneyselKatki(a, ufukSaat) {
    var bos = { weight: 0, score: 0, qualityFactor: 0, freshnessFactor: 0,
                usable: false, reason: null, evidenceLevel: a ? a.evidenceLevel : null };
    if (!a || a.status !== "available" || a.wet === null) {
      bos.reason = a ? a.status : "no_source";
      return bos;   // KURU OYU YOK — NEARBY_WET, STALE, UNKNOWN hepsi buradan çıkar
    }
    // Gözlem yalnız yakın vadede anlamlıdır; ileri saatler için ölçüm değil
    // tahmin gerekir.
    var ufuk = sayiMi(ufukSaat) ? Number(ufukSaat) : 0;
    if (ufuk > 1.5) { bos.reason = "horizon"; return bos; }

    /* v10.7.69 — `Q/100` DOĞRUSAL ÇARPANI KALDIRILDI.
     *
     * Ölçüm (29.08.2026, 20 lokasyon): H40B yağış yokken Q100, yağış varken
     * Q41–47 döndürüyor. Q'yu doğrusal çarpan yapmak bu yüzden kuru sinyale
     * ıslağın ~1,7 katı ağırlık veriyordu — fiziksel değil, yapısal bir bias.
     * Q artık yalnız TAVAN sınırlar (kademeli kapı).
     */
    var seviyeTavani = SEVIYE_TAVANI[a.evidenceLevel];
    if (!sayiMi(seviyeTavani)) seviyeTavani = SEVIYE_TAVANI[SEVIYE.B];
    var kaliteCap = kaliteTavani(a.qualityBand, a.evidenceLevel);
    if (kaliteCap === 0) { bos.reason = "low_quality"; return bos; }

    var tf = tazelikCarpani(a.ageMinutes);
    if (tf === 0) { bos.reason = "stale"; return bos; }

    /* Şiddet -> skor. Eşikler meteorolojik yağış şiddeti sınıflarıdır
     * (trace < 0.25, light < 2.5, moderate < 7.6, heavy >=7.6 mm/sa) ve
     * `siddetSinifi()` ile TEK KAYNAKTAN gelir; burada ikinci bir tablo yoktur.
     */
    var skor;
    if (!a.wet) skor = 0;
    else if (a.occurrenceOnly || a.rainRateMmH === null) skor = 60;
    else {
      var sinif = siddetSinifi(a.rainRateMmH);
      skor = sinif === "heavy" ? 95 : sinif === "moderate" ? 85 : sinif === "light" ? 65 : 40;
    }

    /* ŞİDDET YETKİSİ SINIRI: düşük kaliteli UYDU ölçümü tek başına "kuvvetli
     * yağmur kesin" dedirtemez. Çilehane (H40B ~10 mm/sa, Q34) tam bu vakadır.
     * Yer gerçeği (A seviyesi) bu sınıra tabi değildir.
     */
    var siddetKisitlandi = false;
    if (a.wet && a.evidenceLevel === SEVIYE.B && a.qualityBand === KALITE_BANDI.DUSUK && skor > 65) {
      skor = 65;
      siddetKisitlandi = true;
    }

    var ufukCarpani = ufuk <= 0.75 ? 1 : 0.5;
    var agirlik = seviyeTavani * kaliteCap * tf * ufukCarpani;

    /* ZAYIF KURU: yakın geçmişte yağış ölçülmüşken "şu an kuru" hükmü tam
     * güvenle kullanılmaz. AMeDAS 10 dk çözünürlüğü hafif çiselemeyi 0
     * gösterebilir; şemsiyede yalancı-kuru pahalıdır.
     */
    var zayifKuru = a.weakDry === true && a.wet === false;
    if (zayifKuru) agirlik *= 0.5;

    return {
      weight: Math.round(agirlik * 1000) / 1000,
      score: skor,
      weakDry: zayifKuru,
      qualityFactor: Math.round(kaliteCap * 100) / 100,
      freshnessFactor: tf,
      levelCap: seviyeTavani,
      intensityCapped: siddetKisitlandi,
      usable: agirlik > 0,
      reason: null,
      evidenceLevel: a.evidenceLevel
    };
  }

  /* =======================================================================
   * MONOTONLUK KISITI — v10.7.69'un en önemli tek satırı
   * =======================================================================
   * Göteborg (30.08.2026): H40B `0.1 mm/sa` ile ISLAK dedi, ama şiddet skoru
   * 40 olduğu için baseline `%78` ağırlıklı ortalamada `%73`e DÜŞTÜ. Yani
   * "yağış var" diyen bir gözlem, yağış olasılığını azalttı.
   *
   * Kök neden: skor tablosu mutlak (40/65/85/95), baseline ise görelidir;
   * ikisi aynı ölçekte değildir. Ağırlıklı ortalama bu yüzden yön garantisi
   * vermez. Kısıt yönü kilitler:
   *
   *   ıslak gözlem  -> sonuç baseline'ın ALTINA inemez
   *   kuru gözlem   -> sonuç baseline'ın ÜSTÜNE çıkamaz
   *   hüküm yok     -> baseline'a dokunulmaz
   *
   * Aynı hata sınıfı v10.7.67'de şemsiye kararında görülmüş ve orada da
   * sıralama karşılaştırmasıyla çözülmüştü.
   */
  function birlestir(baselinePct, katki, adapter) {
    var taban = Math.max(0, Math.min(100, Math.round(Number(baselinePct) || 0)));
    var w = katki && sayiMi(katki.weight) ? Number(katki.weight) : 0;
    if (!adapter || adapter.wet === null || w <= 0) {
      return { value: taban, clamped: false, direction: "none" };
    }
    var ham = taban * (1 - w) + Number(katki.score) * w;
    var yuvarlanmis = Math.max(0, Math.min(100, Math.round(ham)));
    if (adapter.wet === true && yuvarlanmis < taban) {
      return { value: taban, clamped: true, direction: "wet-floor" };
    }
    if (adapter.wet === false && yuvarlanmis > taban) {
      return { value: taban, clamped: true, direction: "dry-ceiling" };
    }
    return { value: yuvarlanmis, clamped: false, direction: adapter.wet ? "up" : "down" };
  }

  /*
   * KURAL B (İkinci Yarı — Kuru Teyidi): A-seviyesi doğrudan yer gerçeği
   * (yer radarı / istasyonu) konumda doğrudan ve güvenilir bir KURU teyidi
   * veriyorsa, zayıf dış referanslarla oluşan epistemik çelişkiyi çözmek için
   * kullanılır. B-seviyesi uydu ürünleri veya zayıf kuru teyitleri buna giremez.
   */
  function yerGercegiKuruTeyidi(a) {
    if (!a) return false;
    var seviye = a.evidenceLevel;
    if (seviye !== SEVIYE.A) return false;
    return a.status === "available" && a.wet === false && a.weakDry !== true;
  }

  var API = {
    yagisGercekligiGetir: yagisGercekligiGetir,
    ozetle: ozetle,
    adaptor: adaptor,
    yerGercegiKuruTeyidi: yerGercegiKuruTeyidi,
    deneyselKatki: deneyselKatki,
    birlestir: birlestir,
    DENEYSEL_TAVAN: DENEYSEL_TAVAN,
    DURUM: DURUM,
    SEVIYE: SEVIYE,
    DOGRUDAN_TEYIT: DOGRUDAN_TEYIT,
    SEVIYE_TAVANI: SEVIYE_TAVANI,
    SAGLAYICILAR: SAGLAYICILAR,
    KALITE_BANDI: KALITE_BANDI,
    _okuH40b: okuH40b,
    _okuEccc: okuEccc,
    _enYakinKompozitRadar: enYakinKompozitRadar,
    _uzakRadarKuruKapisi: uzakRadarKuruKapisi,
    RADAR_KURU_MENZIL_KM: RADAR_KURU_MENZIL_KM,
    _okuMrms: okuMrms,
    _okuDwd: okuDwd,
    _dbzToMmSaat: dbzToMmSaat,
    _okuH63: okuH63,
    _okuAmedas: okuAmedas,
    _kaliteCarpani: kaliteCarpani,
    _kaliteBandi: kaliteBandi,
    _kaliteTavani: kaliteTavani,
    _uzamsalNoktalar: uzamsalNoktalar,
    _uzamsalOzet: uzamsalOzet,
    _durumTuret: durumTuret,
    _siddetSinifi: siddetSinifi,
    _onFiltreGecer: onFiltreGecer,
    _sira: sira,
    _siraAdlari: siraAdlari,
    _dogrudanTeyitEkle: dogrudanTeyitEkle,
    kanitHiyerarsisiCoz: kanitHiyerarsisiCoz,
    heroKanitiniCoz: heroKanitiniCoz,
    thunderKanitiniCoz: thunderKanitiniCoz,
    yakinCevreNitelemesiVar: yakinCevreNitelemesiVar,
    disKanitSemantiginiCoz: disKanitSemantiginiCoz,
    disYagisYetkisiniCoz: disYagisYetkisiniCoz,
    _eumGecerlilikZamani: eumGecerlilikZamani,
    _eumKatmanZamanVarsayilani: eumKatmanZamanVarsayilani,
    _tazelikUygula: tazelikUygula,
    _yasDakika: yasDakika,
    tazelikDogrula: tazelikDogrula,
    _onbellegiTemizle: function () { onbellek.clear(); amedasTabloOnbellek = null; eumZamanOnbellek.clear(); },
    ON_FILTRE: ON_FILTRE,
    KALITE_TAM: KALITE_TAM,
    KALITE_ZAYIF: KALITE_ZAYIF,
    UZAMSAL_KM: UZAMSAL_KM
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else global.RealityPrecip = API;

})(typeof globalThis !== "undefined" ? globalThis : this);
