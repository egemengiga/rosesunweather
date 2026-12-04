/*
 * reality-lightning.js — Yıldırım Gerçeklik Katmanı (v10.8.23)
 *
 * NEDEN VAR
 *
 * Uygulamada `thunderKanitiniCoz()` zinciri 28.08.2026'dan (Amasra kuralı) beri
 * `lightningObserved === true` girdisini bekliyordu ama bu alanı DOLDURAN hiçbir
 * kod yoktu: `lightningObservation` tüm kod tabanında tek bir yerde, yalnız
 * okunduğu satırda geçiyordu. Yani tüketici hazırdı, üretici yoktu.
 *
 * 18.09.2026'da maintainer canlıda üç ayrı vakada LightningMaps'te fırtına varken
 * uygulamanın "Hafif Yağmur" dediğini bildirdi (Moregnano/Fermo, Montoro/Avellino,
 * Salt Lake City). Ölçüldü: dört modelin dördü de `weather_code` olarak fırtına
 * vermiyor ve yağışı 0 mm gösteriyordu. Karar motoru kusurlu değildi; GİRDİSİ
 * KÖRDÜ. Bu modül o kör noktayı kapatır.
 *
 * TASARIM İLKELERİ
 *
 * 1) GÖZLEM İLE POTANSİYEL ASLA KARIŞTIRILMAZ.
 *    Bu modülün iki ayrı çıkışı vardır ve birbirinin yerine geçemezler:
 *      · `yildirimGozlemiGetir()` -> UYDU GÖZLEMİ. Yer gerçeğidir, hero
 *        iddiasına girebilir, `thunderKanitiniCoz` içinde DIRECT_LIGHTNING olur.
 *      · `riskiCoz()` -> CAPE tabanlı POTANSİYEL. Gözlem DEĞİLDİR, `gozlem: false`
 *        döndürür ve yalnız risk cümlesine girer. Amasra kuralı korunur.
 *    Yüksek CAPE + tetikleyici yoksa fırtına olmaz; CAPE'i gözlem gibi sunmak
 *    v10.8.18'de geri alınan "modelden fiziksel kanıt imal etme" hatasının aynısı
 *    olurdu.
 *
 * 2) KAPSAMA, DOKÜMANDAN DEĞİL YANITTAN ANLAŞILIR.
 *    MTG-I 0 derece diskindedir; WMS `EX_GeographicBoundingBox` -70..70 der.
 *    Coğrafi ön filtre YALNIZ gereksiz isteği önlemek içindir. Asıl karar
 *    yanıtın kendisinden çıkar: PNG gelmezse, çözülemezse veya kare bayatsa
 *    `gecerli: false` döner ve karar motoru gözlemsiz dala düşer.
 *    Salt Lake City bu diskin DIŞINDADIR — orada gözlem yoktur, olmadığını da
 *    dürüstçe söyleriz; "yıldırım yok" demeyiz.
 *
 * 3) "KAYNAK YOK" İLE "KAYNAK YILDIRIM YOK DİYOR" AYNI ŞEY DEĞİLDİR.
 *    reality-precip.js'in 1 numaralı ilkesinin aynısı. `gecerli: false` (kaynak
 *    konuşamadı) ile `gecerli: true, sinif: "YOK"` (kaynak baktı, temiz) ayrı
 *    alanlardır ve çağıran taraf ikisini ayırmak zorundadır.
 *
 * ÖLÇÜLEN EŞİKLER (18.09.2026, canlı kare 2026-09-18T15:25:00Z)
 *
 *   Stil `mtg_li_afa` bir YlOrRd renk rampasıdır: saydam = akı yok, en soluk
 *   sarı (254,249,189) = en düşük kova, koyu kırmızı (177,1,38) = en yüksek.
 *   Yoğunluk ölçüsü olarak (255 - G) kullanılır: soluk sarı 6, koyu kırmızı 254.
 *
 *   | nokta                  | <=10km / 10-25km / 25-60km | maks yoğunluk |
 *   |---|---|---|
 *   | Moregnano/Fermo (fırtına) | 35 / 154 / 263 | 254 |
 *   | Montoro/Avellino (fırtına)| 37 /  96 / 216 |  26 |
 *   | Ordu/Perşembe (fırtına)   | 34 / 108 / 479 |  69 |
 *   | Sivas (fırtına)           | 37 / 130 /  92 | 108 |
 *   | Trabzon (fırtına)         | 34 / 128 / 272 |  95 |
 *   | Ankara (temiz)            |  0 /  19 /   9 |   6 |
 *   | Bandırma·İstanbul·Lizbon·Kahire·Helsinki·Berlin·Paris·Madrid·Atina·Antalya·Nairobi·Dubai·Reykjavik | 0 / 0 / 0 | 0 |
 *
 *   13 temiz noktanın 13'ü tam sıfır; tek istisna Ankara ve o da YALNIZ en soluk
 *   kovada (yoğunluk 6). Gerçek fırtınaların hepsi >= 19. Bu yüzden piksel başına
 *   `YOGUNLUK_ESIGI = 12` uygulanır: en soluk kova tek başına iddia sayılmaz.
 *
 *   İç disk doygunluğu: 120 km'lik pencere 41 piksele bölündüğünde piksel ~2,93 km
 *   ve <=10 km halkası toplam ~37 piksel tutar. Gerçek "tepemde" vakalarında bu
 *   halka 34-37 ile DOLU ölçüldü, temiz vakalarda 0. Ara değer gözlenmedi;
 *   yine de kenar taşmasına karşı halka başına asgari piksel şartı vardır.
 *
 * TAZELİK VE ARŞİV
 *   Zaman boyutu PT5M adımlıdır ve arşiv YALNIZ son ~2 saati tutar: 15:25Z anında
 *   13:25Z çalıştı, 12:25Z `InvalidDimensionValue: No nearest match found` verdi.
 *   Bu yüzden kare zamanı her zaman GetCapabilities `default` değerinden okunur,
 *   elle üretilmez. Kare yaşı `TAZELIK_DK`yı aşarsa gözlem geçersizdir.
 *
 * BİRİKİM PENCERESİ (ölçüldü)
 *   AFA "biriken akı alanı"dır, tek tek vuruş değil. Ordu/Perşembe zaman serisi
 *   13:55->15:25 arası <=10 km halkasında 33, 23, 34, 21, 0, 0, 0 okudu: kare
 *   gerçekten yenileniyor, geçmiş donmuyor. Yani "son dakikalarda bu alanı bir
 *   şimşek aydınlattı" ifadesi dürüsttür.
 *
 * SES VE GÖRÜŞ MESAFESİ
 *   Gök gürültüsü pratikte ~25 km'ye kadar duyulur (arazi ve rüzgâra göre 10-40).
 *   Şimşeğin kendisi gece 60-100 km'den görülebilir. Halkalar buna göre seçildi:
 *   <=10 km "tepemde", 10-25 km "sesini duyabilirsin", 25-60 km "ufukta görülür".
 */

(function (global) {
  "use strict";

  var WMS_ADRES = "https://view.eumetsat.int/geoserver/wms";
  var KATMAN = "mtg_fd:li_afa";
  var STIL = "mtg_li_afa";

  /* MTG-I 0 derece diski. WMS EX_GeographicBoundingBox ile birebir. */
  var KAPSAM = { guney: -70, kuzey: 70, bati: -70, dogu: 70 };

  /* NOAA GOES GLM (Geostationary Lightning Mapper) — SSEC RealEarth */
  var REALEARTH_API = "https://realearth.ssec.wisc.edu/api";
  var GLM_URUN = "glmgroupdensity";
  /* GLM Full Disk kapsama alani (Kuzey ve Guney Amerika). */
  var GLM_KAPSAM = { guney: -60, kuzey: 70, bati: -170, dogu: -25 };

  var PENCERE_KM = 60;
  var PIKSEL_KENAR = 41;
  var YOGUNLUK_ESIGI = 12;
  var ALFA_ESIGI = 128;
  var KIRMIZI_ESIGI = 150;
  var TAZELIK_DK = 30;
  var ISTEK_ZAMAN_ASIMI_MS = 8000;
  var ONBELLEK_MS = 4 * 60 * 1000;
  var ZAMAN_ONBELLEK_MS = 4 * 60 * 1000;

  var HALKA_KM = { yerinde: 10, duyulur: 25, gorulur: 60 };
  var ASGARI_PIKSEL = { yerinde: 3, duyulur: 3, gorulur: 5 };

  /* CAPE eşikleri — 18.09.2026 ölçümü: fırtınalı noktalar 780/1210/1380/1430,
   * sakin noktaların en yükseği 370 (Ankara), Denver 160. 500 tabanı bu
   * dağılımın iki kümesi arasındaki boşluğa oturur. */
  var CAPE_ESIK = { zayif: 500, orta: 1000, yuksek: 2500 };

  var gozlemOnbellek = { anahtar: "", deger: null, zaman: 0 };
  var zamanOnbellek = { deger: null, zaman: 0 };
  var glmZamanOnbellek = { deger: null, zaman: 0 };

  function sayi(deger) {
    if (deger === null || deger === undefined || deger === "") return null;
    if (typeof deger === "boolean") return null;
    if (Array.isArray(deger)) return null;
    var n = Number(deger);
    return Number.isFinite(n) ? n : null;
  }

  function kapsamdaMi(lat, lon) {
    var y = sayi(lat), x = sayi(lon);
    if (y === null || x === null) return false;
    return y >= KAPSAM.guney && y <= KAPSAM.kuzey && x >= KAPSAM.bati && x <= KAPSAM.dogu;
  }

  function glmKapsamindaMi(lat, lon) {
    var y = sayi(lat), x = sayi(lon);
    if (y === null || x === null) return false;
    return y >= GLM_KAPSAM.guney && y <= GLM_KAPSAM.kuzey && x >= GLM_KAPSAM.bati && x <= GLM_KAPSAM.dogu;
  }

  function genelKapsamdaMi(lat, lon) {
    return kapsamdaMi(lat, lon) || glmKapsamindaMi(lat, lon);
  }

  function saglayiciSec(lat, lon) {
    var y = sayi(lat), x = sayi(lon);
    if (y === null || x === null) return null;
    if (glmKapsamindaMi(y, x) && (x < -30 || !kapsamdaMi(y, x))) return "glm";
    if (kapsamdaMi(y, x)) return "mtg";
    if (glmKapsamindaMi(y, x)) return "glm";
    return null;
  }

  function parseZamanDamgasi(zamanDamgasi) {
    if (!zamanDamgasi) return null;
    var s = String(zamanDamgasi).trim();
    var compact = /^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})$/.exec(s);
    var re = compact || /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
    if (re) {
      var second = +(re[6] || 0);
      var ms = Date.UTC(+re[1], +re[2] - 1, +re[3], +re[4], +re[5], second);
      var d = new Date(ms);
      if (d.getUTCFullYear() !== +re[1] || d.getUTCMonth() !== +re[2] - 1 ||
          d.getUTCDate() !== +re[3] || d.getUTCHours() !== +re[4] ||
          d.getUTCMinutes() !== +re[5] || d.getUTCSeconds() !== second) return null;
      if (compact) return ms;
    }
    var t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }

  function isoZamanYap(zaman) {
    if (!zaman) return null;
    var s = String(zaman).trim();
    var re = /^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})$/.exec(s);
    if (re) {
      return re[1] + "-" + re[2] + "-" + re[3] + "T" + re[4] + ":" + re[5] + ":" + re[6] + "Z";
    }
    return s;
  }

  function yasDakika(zamanDamgasi, simdi) {
    var t = parseZamanDamgasi(zamanDamgasi);
    if (!Number.isFinite(t)) return null;
    var n = simdi instanceof Date ? simdi.getTime() : (sayi(simdi) === null ? Date.now() : Number(simdi));
    return Math.round((n - t) / 60000);
  }

  function pencereKutusu(lat, lon, yariCapKm) {
    var y = sayi(lat), x = sayi(lon);
    if (y === null || x === null) return null;
    var r = sayi(yariCapKm) === null ? PENCERE_KM : Number(yariCapKm);
    var dLat = r / 111.32;
    var dLon = r / Math.max(35, 111.32 * Math.cos(y * Math.PI / 180));
    return { bati: x - dLon, dogu: x + dLon, guney: y - dLat, kuzey: y + dLat };
  }

  function haritaAdresi(lat, lon, kareZamani, secenekler) {
    var s = secenekler || {};
    var kutu = pencereKutusu(lat, lon, s.yariCapKm);
    if (!kutu || !kareZamani) return null;
    var kenar = sayi(s.pikselKenar) === null ? PIKSEL_KENAR : Number(s.pikselKenar);
    var p = new URLSearchParams({
      SERVICE: "WMS",
      VERSION: "1.1.1",
      REQUEST: "GetMap",
      LAYERS: KATMAN,
      STYLES: STIL,
      SRS: "EPSG:4326",
      BBOX: kutu.bati + "," + kutu.guney + "," + kutu.dogu + "," + kutu.kuzey,
      WIDTH: String(kenar),
      HEIGHT: String(kenar),
      FORMAT: "image/png",
      TRANSPARENT: "true",
      TIME: String(kareZamani)
    });
    return WMS_ADRES + "?" + p.toString();
  }

  function resMetre(lat, z) {
    return 156543.033928 * Math.cos(Number(lat) * Math.PI / 180) / Math.pow(2, z);
  }

  function glmHaritaAdresi(lat, lon, kareZamani, secenekler) {
    var s = secenekler || {};
    var y = sayi(lat), x = sayi(lon);
    if (y === null || x === null || !kareZamani) return null;
    var r = sayi(s.yariCapKm) === null ? PENCERE_KM : Number(s.yariCapKm);
    var zoom = 6;
    var kmPx = resMetre(y, zoom) / 1000;
    var kenar = Math.max(21, Math.min(151, Math.round((2 * r) / kmPx) | 1));
    var p = new URLSearchParams({
      products: GLM_URUN,
      time: String(kareZamani),
      center: y.toFixed(4) + "," + x.toFixed(4),
      zoom: String(zoom),
      width: String(kenar),
      height: String(kenar)
    });
    return {
      adres: REALEARTH_API + "/image?" + p.toString(),
      kenar: kenar,
      kmPx: kmPx,
      gercekYariCapKm: (kenar * kmPx) / 2
    };
  }

  async function sonGlmKareZamaniniGetir(secenekler) {
    var s = secenekler || {};
    var simdi = Date.now();
    if (s.onbellekYok !== true && glmZamanOnbellek.deger && (simdi - glmZamanOnbellek.zaman) < ZAMAN_ONBELLEK_MS) {
      return glmZamanOnbellek.deger;
    }
    var kontrolcu = new AbortController();
    var sayac = setTimeout(function () { kontrolcu.abort(); }, ISTEK_ZAMAN_ASIMI_MS);
    try {
      var yanit = await fetch(REALEARTH_API + "/times?products=" + GLM_URUN, { signal: kontrolcu.signal, cache: "no-store" });
      if (!yanit.ok) return null;
      var veri = await yanit.json();
      var zamanlar = (veri && (veri[GLM_URUN] || (Array.isArray(veri) ? veri : null))) || [];
      if (!Array.isArray(zamanlar) || !zamanlar.length) return null;
      var son = zamanlar[zamanlar.length - 1];
      if (!son) return null;
      glmZamanOnbellek = { deger: String(son), zaman: simdi };
      return String(son);
    } catch (hata) {
      return null;
    } finally {
      clearTimeout(sayac);
    }
  }

  /*
   * Piksel özeti. `goruntu` yalnız { width, height, data } ister; tarayıcıda
   * ImageData, testte düz nesne verilebilir. Yarı çap, pencereyi üreten değerle
   * AYNI olmak zorundadır; yoksa mesafe halkaları kayar.
   */
  function pikselleriOzetle(goruntu, yariCapKm) {
    var bos = {
      gecerli: false, yerindePiksel: 0, duyulurPiksel: 0, gorulurPiksel: 0,
      isaretliPiksel: 0, enYuksekYogunluk: 0, enYakinKm: null, toplamPiksel: 0
    };
    if (!goruntu || !goruntu.data) return bos;
    var en = sayi(goruntu.width), boy = sayi(goruntu.height);
    if (en === null || boy === null || en < 3 || boy < 3) return bos;
    var veri = goruntu.data;
    if (veri.length < en * boy * 4) return bos;

    var r = sayi(yariCapKm) === null ? PENCERE_KM : Number(yariCapKm);
    var merkezX = (en - 1) / 2;
    var merkezY = (boy - 1) / 2;
    var kmPikselX = (2 * r) / en;
    var kmPikselY = (2 * r) / boy;

    var ozet = {
      gecerli: true, yerindePiksel: 0, duyulurPiksel: 0, gorulurPiksel: 0,
      isaretliPiksel: 0, enYuksekYogunluk: 0, enYakinKm: null, toplamPiksel: en * boy
    };

    for (var y = 0; y < boy; y++) {
      for (var x = 0; x < en; x++) {
        var i = (y * en + x) * 4;
        /* Üç kapı, üçü de ölçümle konuldu (18.09.2026):
         *  · ALFA: WMS yeniden örneklemesi kenarlarda yarı saydam piksel üretir.
         *    Ankara karesinde alfası 12-181 arası onlarca kenar pikseli ölçüldü;
         *    bunlar akı değil, çizim artefaktıdır.
         *  · KIRMIZI: YlOrRd rampasının R kanalı 177 (koyu kırmızı) ile 255 (soluk
         *    sarı) arasındadır. Saydam olmayan SİYAH (0,0,0,a) bir piksel yeşil
         *    kanalı 0 olduğu için yoğunluk 255 — yani YANLIŞ MAKSİMUM — okurdu.
         *    Ankara'da tam olarak bu yaşandı: sınıf YOK çıkarken yoğunluk 255
         *    raporlanıyordu. R kapısı bunu keser.
         *  · YOGUNLUK: en soluk kova tek başına iddia sayılmaz (yukarıdaki tablo). */
        if (veri[i + 3] < ALFA_ESIGI) continue;
        if (veri[i] < KIRMIZI_ESIGI) continue;
        /* YlOrRd rampasında yeşil kanalı azalırken akı alanı artar. */
        var yogunluk = 255 - veri[i + 1];
        if (yogunluk < YOGUNLUK_ESIGI) continue;
        ozet.isaretliPiksel++;
        if (yogunluk > ozet.enYuksekYogunluk) ozet.enYuksekYogunluk = yogunluk;
        var dx = (x - merkezX) * kmPikselX;
        var dy = (y - merkezY) * kmPikselY;
        var uzaklik = Math.sqrt(dx * dx + dy * dy);
        if (ozet.enYakinKm === null || uzaklik < ozet.enYakinKm) ozet.enYakinKm = uzaklik;
        if (uzaklik <= HALKA_KM.yerinde) ozet.yerindePiksel++;
        else if (uzaklik <= HALKA_KM.duyulur) ozet.duyulurPiksel++;
        else if (uzaklik <= HALKA_KM.gorulur) ozet.gorulurPiksel++;
      }
    }
    if (ozet.enYakinKm !== null) ozet.enYakinKm = Math.round(ozet.enYakinKm * 10) / 10;
    return ozet;
  }

  /*
   * Özeti ürün diline çevirir. DÖNÜŞ SÖZLEŞMESİ:
   *   gecerli:false -> kaynak konuşamadı. "Yıldırım yok" DEĞİLDİR.
   *   gecerli:true + sinif:"YOK" -> kaynak baktı, temiz.
   */
  function gozlemiCoz(ozet, ustVeri) {
    var m = ustVeri || {};
    var temel = {
      gecerli: false,
      gozlem: true,
      sinif: "BILINMIYOR",
      tepemde: false,
      duyulabilir: false,
      gorulebilir: false,
      enYakinKm: null,
      yogunluk: 0,
      kareZamani: m.kareZamani || null,
      yasDk: m.yasDk === undefined ? null : m.yasDk,
      kaynak: m.kaynak || "eumetsat-mtg-li-afa",
      neden: m.neden || null
    };
    if (!ozet || ozet.gecerli !== true) {
      temel.neden = temel.neden || "goruntu cozulemedi";
      return temel;
    }
    var yas = sayi(temel.yasDk);
    // v10.8.92: bilinmeyen yas gozlem teyidi uretmez; iki dakika saat toleransi.
    if (yas === null || yas < -2 || yas > TAZELIK_DK) {
      temel.neden = "kare bayat (" + yas + " dk)";
      return temel;
    }

    temel.gecerli = true;
    temel.enYakinKm = ozet.enYakinKm;
    temel.yogunluk = ozet.enYuksekYogunluk;
    temel.tepemde = ozet.yerindePiksel >= ASGARI_PIKSEL.yerinde;
    temel.duyulabilir = temel.tepemde || (ozet.yerindePiksel + ozet.duyulurPiksel) >= ASGARI_PIKSEL.duyulur;
    temel.gorulebilir = temel.duyulabilir ||
      (ozet.yerindePiksel + ozet.duyulurPiksel + ozet.gorulurPiksel) >= ASGARI_PIKSEL.gorulur;

    if (temel.tepemde) temel.sinif = "TEPEMDE";
    else if (temel.duyulabilir) temel.sinif = "DUYULABILIR";
    else if (temel.gorulebilir) temel.sinif = "GORULEBILIR";
    else temel.sinif = "YOK";
    temel.neden = null;
    return temel;
  }

  /*
   * CAPE tabanlı POTANSİYEL. Gözlem değildir ve asla gözlem gibi sunulamaz.
   * `tetik` şartı kasıtlıdır: CAPE tek başına "kararsız hava" demektir, fırtına
   * demek değildir. Tetikleyici (bulut örtüsü, yağış olasılığı, model fırtına
   * kodu ya da ölçülen yağış) yoksa seviye ZAYIF ile sınırlanır.
   */
  function riskiCoz(baglam) {
    var b = baglam || {};
    var cape = sayi(b.cape);
    var sonuc = {
      gozlem: false,
      seviye: "BILINMIYOR",
      cape: cape,
      tetikVar: false,
      gucluTetikVar: false,
      neden: null,
      kaynak: "open-meteo-cape"
    };
    if (cape === null) {
      sonuc.neden = "cape yok";
      return sonuc;
    }

    var bulut = sayi(b.bulut);
    var yagisOlasilik = sayi(b.yagisOlasilik);
    var yagisMm = sayi(b.yagisMm);
    /* İki kademeli tetik. Bulut örtüsü TEK BAŞINA zayıf bir tetiktir: kapalı
     * bir yaz öğleden sonrasında CAPE zaten 1000'i aşar ve yalnız buluta
     * bakılırsa uygulama her gün "fırtına riski" der — uyarı değerini yitirir.
     * Güçlü tetik yağışın kendisidir (olasılık, miktar ya da model fırtına
     * kodu). Sunum katmanı hangi kademeyi göstereceğine kendi karar verir. */
    var zayifTetik = (bulut !== null && bulut >= 70);
    sonuc.gucluTetikVar = (yagisOlasilik !== null && yagisOlasilik >= 40) ||
      (yagisMm !== null && yagisMm > 0) ||
      b.modelThunder === true;
    sonuc.tetikVar = zayifTetik || sonuc.gucluTetikVar;

    if (cape < CAPE_ESIK.zayif) {
      sonuc.seviye = "YOK";
      sonuc.neden = "cape " + Math.round(cape) + " J/kg — konvektif taban altinda";
      return sonuc;
    }
    if (!sonuc.tetikVar) {
      sonuc.seviye = "ZAYIF";
      sonuc.neden = "cape " + Math.round(cape) + " J/kg ama tetikleyici yok";
      return sonuc;
    }
    if (cape >= CAPE_ESIK.yuksek) sonuc.seviye = "YUKSEK";
    else if (cape >= CAPE_ESIK.orta) sonuc.seviye = "ORTA";
    else sonuc.seviye = "ZAYIF";
    sonuc.neden = "cape " + Math.round(cape) + " J/kg + tetikleyici";
    return sonuc;
  }

  /*
   * Saatlik/haftalık dizilerde fırtına penceresi bulur. Model `weather_code`
   * 95/96/99 fırtınadır; CAPE yalnız DESTEKLEYİCİ olarak taşınır, tek başına
   * pencere açmaz — Amasra kuralının tahmin tarafındaki karşılığı.
   */
  function firtinaPencereleriniBul(saatlik, secenekler) {
    var s = secenekler || {};
    var zamanlar = Array.isArray(saatlik && saatlik.zaman) ? saatlik.zaman : [];
    var kodlar = Array.isArray(saatlik && saatlik.kod) ? saatlik.kod : [];
    var capeler = Array.isArray(saatlik && saatlik.cape) ? saatlik.cape : [];
    var sonuc = [];
    var enFazla = sayi(s.enFazla) === null ? 3 : Number(s.enFazla);
    var acik = null;
    for (var i = 0; i < zamanlar.length; i++) {
      var kod = sayi(kodlar[i]);
      var firtina = kod === 95 || kod === 96 || kod === 99;
      var cape = sayi(capeler[i]);
      if (firtina) {
        if (!acik) acik = { baslangic: zamanlar[i], bitis: zamanlar[i], enYuksekKod: kod, enYuksekCape: cape };
        else {
          acik.bitis = zamanlar[i];
          if (kod > acik.enYuksekKod) acik.enYuksekKod = kod;
          if (cape !== null && (acik.enYuksekCape === null || cape > acik.enYuksekCape)) acik.enYuksekCape = cape;
        }
      } else if (acik) {
        sonuc.push(acik);
        acik = null;
      }
    }
    if (acik) sonuc.push(acik);
    return sonuc.slice(0, enFazla);
  }

  function onbellekAnahtari(lat, lon, kareZamani) {
    return Number(lat).toFixed(3) + "," + Number(lon).toFixed(3) + "," + String(kareZamani);
  }

  async function sonKareZamaniniGetir(secenekler) {
    var s = secenekler || {};
    var simdi = Date.now();
    if (s.onbellekYok !== true && zamanOnbellek.deger && (simdi - zamanOnbellek.zaman) < ZAMAN_ONBELLEK_MS) {
      return zamanOnbellek.deger;
    }
    var p = new URLSearchParams({ service: "WMS", version: "1.3.0", request: "GetCapabilities" });
    var kontrolcu = new AbortController();
    var sayac = setTimeout(function () { kontrolcu.abort(); }, ISTEK_ZAMAN_ASIMI_MS);
    try {
      var yanit = await fetch(WMS_ADRES + "?" + p.toString(), { signal: kontrolcu.signal, cache: "no-store" });
      if (!yanit.ok) return null;
      var metin = await yanit.text();
      var kareZamani = kareZamaniniAyikla(metin, KATMAN);
      if (!kareZamani) return null;
      zamanOnbellek = { deger: kareZamani, zaman: simdi };
      return kareZamani;
    } catch (hata) {
      return null;
    } finally {
      clearTimeout(sayac);
    }
  }

  /*
   * GetCapabilities metninden katmanın `default` zaman değerini çıkarır.
   * DOMParser yerine sınırlı metin taraması kullanılır: belge 280 KB ve tam
   * XML ağacı kurmak mobilde ölçülebilir bir maliyettir. Arama, katmanın kendi
   * <Name> etiketinden başlayıp pencere içinde kalır; başka katmanın zamanını
   * yanlışlıkla okumamak için pencere 3000 karakterle sınırlıdır.
   */
  function kareZamaniniAyikla(metin, katmanAdi) {
    var kaynak = String(metin || "");
    if (!kaynak) return null;
    var isaret = "<Name>" + String(katmanAdi) + "</Name>";
    var bas = kaynak.indexOf(isaret);
    if (bas < 0) return null;
    var pencere = kaynak.slice(bas, bas + 3000);
    var etiket = /<Dimension\s+name="time"[^>]*>/i.exec(pencere);
    if (etiket) {
      var varsayilan = /default="([^"]+)"/i.exec(etiket[0]);
      if (varsayilan && Number.isFinite(Date.parse(varsayilan[1]))) return varsayilan[1];
    }
    var aralik = /<Dimension\s+name="time"[^>]*>([^<]*)</i.exec(pencere);
    if (aralik) {
      var parcalar = String(aralik[1]).trim().split("/");
      if (parcalar.length >= 2 && Number.isFinite(Date.parse(parcalar[1]))) return parcalar[1];
    }
    return null;
  }

  async function goruntuyuCoz(blob) {
    if (typeof createImageBitmap !== "function") return null;
    var bitmap = null;
    try {
      bitmap = await createImageBitmap(blob);
      var tuval;
      if (typeof OffscreenCanvas !== "undefined") {
        tuval = new OffscreenCanvas(bitmap.width, bitmap.height);
      } else if (typeof document !== "undefined") {
        tuval = document.createElement("canvas");
        tuval.width = bitmap.width;
        tuval.height = bitmap.height;
      } else {
        return null;
      }
      var baglam = tuval.getContext("2d", { willReadFrequently: true });
      if (!baglam) return null;
      baglam.imageSmoothingEnabled = false;
      baglam.drawImage(bitmap, 0, 0);
      return baglam.getImageData(0, 0, bitmap.width, bitmap.height);
    } catch (hata) {
      return null;
    } finally {
      if (bitmap && typeof bitmap.close === "function") bitmap.close();
    }
  }

  /*
   * Tam zincir. Ana akışı ASLA bekletmez: çağıran taraf `void` ile ateşler.
   * Her kapı fail-closed: kapsam dışı, zaman yok, HTTP hatası, PNG değil,
   * çözülemedi veya bayat -> `gecerli: false`.
   */
  async function yildirimGozlemiGetirMtg(lat, lon, secenekler) {
    var s = secenekler || {};
    var kareZamani = await sonKareZamaniniGetir(s);
    if (!kareZamani) return gozlemiCoz(null, { kaynak: "eumetsat-mtg-li-afa", neden: "kare zamani okunamadi" });

    var anahtar = onbellekAnahtari(lat, lon, kareZamani);
    var simdi = Date.now();
    if (s.onbellekYok !== true && gozlemOnbellek.anahtar === anahtar && (simdi - gozlemOnbellek.zaman) < ONBELLEK_MS) {
      return gozlemOnbellek.deger;
    }

    var adres = haritaAdresi(lat, lon, kareZamani, s);
    if (!adres) return gozlemiCoz(null, { kaynak: "eumetsat-mtg-li-afa", kareZamani: kareZamani, neden: "adres kurulamadi" });

    var kontrolcu = new AbortController();
    var sayac = setTimeout(function () { kontrolcu.abort(); }, ISTEK_ZAMAN_ASIMI_MS);
    try {
      var yanit = await fetch(adres, { signal: kontrolcu.signal, cache: "no-store" });
      if (!yanit.ok) return gozlemiCoz(null, { kaynak: "eumetsat-mtg-li-afa", kareZamani: kareZamani, neden: "http " + yanit.status });
      var tur = String(yanit.headers.get("content-type") || "");
      /* GeoServer hata durumunda 200 + application/vnd.ogc.se_xml döner.
       * Zaman arşivi yalnız son ~2 saati tuttuğu için bu yol gerçekten yaşanır. */
      if (tur.indexOf("image/png") < 0) {
        return gozlemiCoz(null, { kaynak: "eumetsat-mtg-li-afa", kareZamani: kareZamani, neden: "png degil (" + tur + ")" });
      }
      var goruntu = await goruntuyuCoz(await yanit.blob());
      if (!goruntu) return gozlemiCoz(null, { kaynak: "eumetsat-mtg-li-afa", kareZamani: kareZamani, neden: "goruntu cozulemedi" });
      var ozet = pikselleriOzetle(goruntu, s.yariCapKm === undefined ? PENCERE_KM : s.yariCapKm);
      var sonuc = gozlemiCoz(ozet, {
        kareZamani: kareZamani,
        yasDk: yasDakika(kareZamani),
        kaynak: "eumetsat-mtg-li-afa"
      });
      gozlemOnbellek = { anahtar: anahtar, deger: sonuc, zaman: simdi };
      return sonuc;
    } catch (hata) {
      return gozlemiCoz(null, {
        kaynak: "eumetsat-mtg-li-afa",
        kareZamani: kareZamani,
        neden: (hata && hata.name === "AbortError") ? "zaman asimi" : "istek hatasi"
      });
    } finally {
      clearTimeout(sayac);
    }
  }

  async function yildirimGozlemiGetirGlm(lat, lon, secenekler) {
    var s = secenekler || {};
    var kareZamani = await sonGlmKareZamaniniGetir(s);
    if (!kareZamani) return gozlemiCoz(null, { kaynak: "noaa-goes-glm", neden: "glm kare zamani okunamadi" });

    var anahtar = onbellekAnahtari(lat, lon, kareZamani);
    var simdi = Date.now();
    if (s.onbellekYok !== true && gozlemOnbellek.anahtar === anahtar && (simdi - gozlemOnbellek.zaman) < ONBELLEK_MS) {
      return gozlemOnbellek.deger;
    }

    var adresBilgi = glmHaritaAdresi(lat, lon, kareZamani, s);
    if (!adresBilgi) return gozlemiCoz(null, { kaynak: "noaa-goes-glm", kareZamani: kareZamani, neden: "glm adres kurulamadi" });

    var kontrolcu = new AbortController();
    var sayac = setTimeout(function () { kontrolcu.abort(); }, ISTEK_ZAMAN_ASIMI_MS);
    try {
      var yanit = await fetch(adresBilgi.adres, { signal: kontrolcu.signal, cache: "no-store" });
      if (!yanit.ok) return gozlemiCoz(null, { kaynak: "noaa-goes-glm", kareZamani: kareZamani, neden: "glm http " + yanit.status });
      var tur = String(yanit.headers.get("content-type") || "");
      if (tur.indexOf("image/png") < 0) {
        return gozlemiCoz(null, { kaynak: "noaa-goes-glm", kareZamani: kareZamani, neden: "glm png degil (" + tur + ")" });
      }
      var goruntu = await goruntuyuCoz(await yanit.blob());
      if (!goruntu) return gozlemiCoz(null, { kaynak: "noaa-goes-glm", kareZamani: kareZamani, neden: "glm goruntu cozulemedi" });
      var ozet = pikselleriOzetle(goruntu, adresBilgi.gercekYariCapKm);
      var sonuc = gozlemiCoz(ozet, {
        kareZamani: isoZamanYap(kareZamani),
        yasDk: yasDakika(kareZamani),
        kaynak: "noaa-goes-glm"
      });
      gozlemOnbellek = { anahtar: anahtar, deger: sonuc, zaman: simdi };
      return sonuc;
    } catch (hata) {
      return gozlemiCoz(null, {
        kaynak: "noaa-goes-glm",
        kareZamani: isoZamanYap(kareZamani),
        neden: (hata && hata.name === "AbortError") ? "zaman asimi" : "istek hatasi"
      });
    } finally {
      clearTimeout(sayac);
    }
  }

  /*
   * Uydu gözlem kaynakları. v10.8.28: dış kaynak yedeği tamamen kaldırıldı.
   * Şimşek gözlemi yalnız uydudan (EUMETSAT MTG-LI / NOAA GLM) gelir;
   * ikinci bir yer yedeği yoktur.
   */
  var UYDU_KAYNAKLARI = ["eumetsat-mtg-li-afa", "noaa-goes-glm"];

  function uyduGozlemiMi(gozlem) {
    return !!gozlem && UYDU_KAYNAKLARI.indexOf(gozlem.kaynak) >= 0;
  }

  async function yildirimGozlemiGetir(lat, lon, secenekler) {
    var s = secenekler || {};
    var saglayici = saglayiciSec(lat, lon);
    var sonuc = null;
    if (saglayici === "glm") {
      sonuc = await yildirimGozlemiGetirGlm(lat, lon, s);
    } else if (saglayici === "mtg") {
      sonuc = await yildirimGozlemiGetirMtg(lat, lon, s);
    }
    if (sonuc && sonuc.gecerli === true) {
      return sonuc;
    }
    if (sonuc) return sonuc;
    return gozlemiCoz(null, { neden: "uydu gozlem kapsami disinda" });
  }

  var API = {
    kapsamdaMi: kapsamdaMi,
    glmKapsamindaMi: glmKapsamindaMi,
    genelKapsamdaMi: genelKapsamdaMi,
    saglayiciSec: saglayiciSec,
    pencereKutusu: pencereKutusu,
    haritaAdresi: haritaAdresi,
    glmHaritaAdresi: glmHaritaAdresi,
    pikselleriOzetle: pikselleriOzetle,
    gozlemiCoz: gozlemiCoz,
    riskiCoz: riskiCoz,
    firtinaPencereleriniBul: firtinaPencereleriniBul,
    kareZamaniniAyikla: kareZamaniniAyikla,
    sonGlmKareZamaniniGetir: sonGlmKareZamaniniGetir,
    yasDakika: yasDakika,
    isoZamanYap: isoZamanYap,
    uyduGozlemiMi: uyduGozlemiMi,
    yildirimGozlemiGetir: yildirimGozlemiGetir,
    _onbellegiTemizle: function () {
      gozlemOnbellek = { anahtar: "", deger: null, zaman: 0 };
      zamanOnbellek = { deger: null, zaman: 0 };
      glmZamanOnbellek = { deger: null, zaman: 0 };
    },
    WMS_ADRES: WMS_ADRES,
    KATMAN: KATMAN,
    STIL: STIL,
    KAPSAM: KAPSAM,
    REALEARTH_API: REALEARTH_API,
    GLM_URUN: GLM_URUN,
    GLM_KAPSAM: GLM_KAPSAM,
    PENCERE_KM: PENCERE_KM,
    PIKSEL_KENAR: PIKSEL_KENAR,
    YOGUNLUK_ESIGI: YOGUNLUK_ESIGI,
    ALFA_ESIGI: ALFA_ESIGI,
    KIRMIZI_ESIGI: KIRMIZI_ESIGI,
    HALKA_KM: HALKA_KM,
    ASGARI_PIKSEL: ASGARI_PIKSEL,
    TAZELIK_DK: TAZELIK_DK,
    CAPE_ESIK: CAPE_ESIK
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else global.RealityLightning = API;

})(typeof globalThis !== "undefined" ? globalThis : this);
