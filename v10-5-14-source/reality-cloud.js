(function attachRealityCloudV2(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.RealityCloud = api;
    root.RealityCloudV2 = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function buildRealityCloudV2() {
  "use strict";

  const MIN_CLEAR_SKY_WM2 = 75;
  const MAX_FRESH_AGE_MINUTES = 35;
  const DIRECT_SUN_DNI_WM2 = 120;
  const MAX_CLOUD_MASK_AGE_MINUTES = 45;
  const DAY_CLOUD_MASK_WEIGHT = 0.50;
  const DELAYED_CLEAR_MASK_MAX = 12;
  /* EUMETSAT METEOSAT FES YAYIN GECİKMESİ VE GECİKMİŞ AÇIK MASKE KORUMASI
   *
   * Meteosat-0° (FES) her 15 dakikada bir tarama yapar. Yer segmentinde WMS
   * CLM (Cloud Mask) rasterinin üretilip Capabilities'e yansıması en az 8–10 dk
   * sürer; bu nedenle sunucuya ilk ulaşan en taze FES karesinin yaşı tipik
   * olarak ~20–25 dakikadır (sahada ölçülen kanonik aralık: FES ~21.8–24.5 dk,
   * IODC ~17–17.5 dk).
   *
   * Eski v10.7.58 eşiği (12 dk) FES yayın gecikmesinden küçük olduğu için,
   * EUMETSAT'tan gelen HER taze açık kare haksız yere "gecikmiş açık"
   * (delayedFalseClearMask) damgası yiyor ve gece/şafak vakti uydunun susturulmasına
   * yol açıyordu (19.09.2026 Bandırma vakası). Bu nedenle taban eşik fiziksel
   * FES yayın gecikmesine (20 dk) bağlandı.
   */
  const FES_PUBLICATION_LAG_MINUTES = 20;
  const DELAYED_CLEAR_MASK_MIN_AGE_MINUTES = FES_PUBLICATION_LAG_MINUTES;
  /* v10.8.26: Gecikmiş açık maske ağırlık sınırı. Karar model çıpasına %100
   * teslim edilemez (uydu ağırlığı 0 yapılamaz). NIGHT_MASK_GULF_MAX_WEIGHT
   * (0.30) gibi, gecikmiş açık çelişkisinde de uydu ağırlığı en fazla 0.30 ile
   * sınırlandırılır; uydu açık dediğinde modeli aşağı çeker. */
  const DELAYED_CLEAR_MASK_MAX_WEIGHT = 0.30;
  /* TERMAL IR ALÇAK BULUT KÖRLÜĞÜ — EVRENSEL UYDU FİZİĞİ SINIRI
   *
   * Jeosenkron uyduların (Meteosat, GOES, Himawari) termal kızılötesi bulut
   * maskeleri, güneş sinyali yokken (gece ve şafak) alçak tabaka bulutlarını
   * — stratus, deniz sisi, sığ tabaka — yüzeyden AYIRAMAZ: bulut tepesi
   * sıcaklığı deniz/kara yüzey sıcaklığına yakın olduğu için piksel
   * "açık" (clear land / clear water) kodlanır.
   *
   * Bu bir konum özelliği DEĞİL, ürünün fiziksel sınırıdır; Tokyo'da,
   * Londra'da ve Bandırma'da birebir aynı şekilde geçerlidir. Bu yüzden
   * aşağıdaki eşikler koordinattan, şehir adından ve bölgeden bağımsızdır.
   */
  const WEAK_CLEAR_MASK_MAX = 12;
  /* v10.8.36/v10.8.37 — Işınım tanısının model-açık çelişkisi için ağırlık sınırı.
   * Gerekçe ölçümdür: Kasten & Czeplak ters dönüşümü ışınımdaki KÜÇÜK bir
   * açığı (ör. %8) küp-kök benzeri yükseltmeyle ~%50 buluta çevirir. Gerçek
   * %50 bulut da kc=0.929 verir; yani orta bantta ürünün kendi sistematik
   * sapması ile gerçek bulut AYIRT EDİLEMEZ. Bu yüzden modeller açık derken
   * orta bantta bulut iddia eden ışınım tanısı tek başına sınıfı çeviremez. */
  const RADIATION_MIDDLE_BAND_MAX_WEIGHT = 0.15;
  const MEANINGFUL_MODEL_CLOUD_MIN = 20;
  /* v10.7.80: doyuma yakınlık eşiği. Koordinattan bağımsızdır; 2899 METAR
   * üzerinde ölçüldü (bağıl nem Magnus ile T/Td'den türetildi):
   *   nem >= %80 -> alçak bulut VAR %68 (n=933) · nem < %80 -> %35 (n=1966)
   * Sınanan eşikler (%75/78/80/82/85) içinde ayırma gücü en yüksek olan. */
  const NEAR_SATURATION_HUMIDITY_MIN = 80;
  /* v10.7.83: Core 3'un EN YUKSEK COZUNURLUKLU uyesi (ICON) tek basina bulut
   * derken teyitli sayilma esigi. 2899 METAR uzerinde olculdu:
   *   ICON tek basina >=20 -> %44 · >=35 -> %50 (n=485) · >=50 -> %60 (n=255)
   * Kiyas: ECMWF tek basina %21, GFS tek basina %22, hicbiri %7.
   *
   * ESIK NEDEN 35: karar sinirini ISABETIN %50'yi gectigi yere koyuyoruz —
   * yani "bulut goster" demek "acik goster" demekten DAHA OLASI dogru oldugu
   * nokta. Bu bir egri uydurmasi degil, en buyuk sonsal olasilik kuralidir.
   * Urunun belgelenmis durusu da esitligi bulut yonune kirar: yalanci-kuru,
   * yalanci-islaktan pahalidir. Koordinattan ve bolgeden bagimsizdir. */
  const HIGH_RES_SOLO_LOW_CLOUD_MIN = 35;
  const DELAYED_CLEAR_CONTEXT_MIN = 26;
  const DELAYED_CLEAR_CONTEXT_DELTA_MIN = 18;
  const CLOUD_DISPLAY_BAND_BOUNDS = Object.freeze({
    clear: Object.freeze([0, 12]),
    "few-clouds": Object.freeze([13, 25]),
    "partly-cloudy": Object.freeze([26, 50]),
    "mostly-cloudy": Object.freeze([51, 87]),
    overcast: Object.freeze([88, 100])
  });

  /* v10.8.32 — GOKYUZU KAPANIKLIGI (SKY OPACITY) KALIBRASYONU
   *
   * SORUN (20.09.2026, Marmarakoy/Bandirma saha vakasi): TOPLAM bulut orani ile
   * "gokyuzu ne kadar KAPANIK" ayni sey degildir. Ince sirrus (yuksek katman,
   * 6+ km buz bulutu) toplami sisirir ama dogrudan gunes isinini buyuk olcude
   * GECIRIR. Yalniz toplama bakinca "toplam %99 -> Kapali / Cok Bulutlu"
   * cikiyordu; oysa alcak bulut %24 idi ve gokyuzu maviydi.
   *
   * OLCUM (28 konum, canli, /tmp/kalibrasyon-olcum.json): gunes kanitli 24
   * gunduz noktasinin 7'sinde toplam>=%88 iken DNI>=120 W/m2 (gunes gorunuyor)
   * idi: Bandirma, Istanbul, Ankara, Izmir, Sao Paulo, Mexico City,
   * Johannesburg. Bu TURKIYE'YE OZGU DEGILDIR: ayni sinif ABD'de (uydu maskesi
   * olmadan model yoluyla), Avrupa'da ve Guney Amerika'da da olusuyor.
   *
   * COZUM: SINIF karari icin katman-agirlikli gecirgenlik indeksi kullanilir;
   * SAYISAL bulut orani (olcum) DEGISMEZ. Katmanlar bagimsiz kabul edilir ve
   * her katman dogrudan isini kendi opaklik agirligi kadar azaltir.
   *
   * AGIRLIKLAR FIZIKSELDIR, egri uydurma degildir:
   *   alcak  (%1.00) stratus/kumulus: dogrudan isini pratikte tamamen keser
   *   orta   (%0.75) altokumulus/altostratus: isini guclu zayiflatir
   *   yuksek (%0.55) sirrus: isinin buyuk kismini gecirir AMA gokyuzunu yine de
   *                  beyazlatir; bu yuzden tamamen yok sayilmaz
   *
   * v10.8.33 — YUKSEK AGIRLIK 0.45 -> 0.55 (olcumle). Gerekce: 34 zorlu
   * istasyon / 3896 METAR eslesmesi (referans: METAR EN KALIN katman — katman
   * miktarlari KUMULATIFTIR, toplanmaz) uzerinde 0.45 -> 0.55:
   *   tum %30,89 -> %33,09 · gunduz %31,81 -> %34,53 · gece %29,67 -> %31,18
   * Capraz dogrulama (istasyon cift/tek) her iki yarida da POZITIF
   * (+1,4/+1,6 ve +4,1/+1,4). Istasyon bazli: 11 pozitif, 5 negatif, 15 esit —
   * yani kazanc genis tabanlidir, tek istasyona bagli degildir. Duyarlilik
   * taramasi 0,55-0,65 platosu gosterir; en kucuk degisiklik ilkesiyle 0,55
   * secildi. Sahada BULUNAN HATAYI hedefler: orta katmani kalin ama yuksek
   * sirrusu de olan OVC vakalari (Reykjavik/Sao Paulo) 0,45 ile "Cok Bulutlu"
   * cikiyordu; "orta>=70" odaginda isabet %62,1 -> %66,9, "fazla-acik"
   * %26,2 -> %17,2. Kilit: "fazla bulutlu" sayisi ARTMIYOR (3'te sabit).
   *
   * NOT — ORTA AGIRLIK 0,75 KALDI (denenen hipotez YANLIS cikti): "orta tabaka
   * opaktir, 1,00 olmali" varsayimi olculdu ve REDDEDILDI (mid 0,90 -> tum
   * %31,7; mid 1,00 -> %31,2; mid 0,75 -> %33,1). Orta agirligi yukseltmek
   * saf-orta vakalarinda asiri duzeltiyor (isabet %66,9 -> %33,8).
   *
   * SINIR: bu indeks YALNIZ sinif secimini besler; `effectiveCloud` (olculen
   * oran) ekranda ve tanida aynen kalir. Sunum katmani tanilama katmanini
   * kirletmez (v10.8.18 dersi). */
  const SKY_OPACITY_LAYER_WEIGHTS = Object.freeze({ low: 1.00, mid: 0.75, high: 0.55 });

  function skyOpacityCloud(low, mid, high) {
    const l = hasRealNumber(low) ? clamp(Number(low), 0, 100) / 100 : null;
    const m = hasRealNumber(mid) ? clamp(Number(mid), 0, 100) / 100 : null;
    const h = hasRealNumber(high) ? clamp(Number(high), 0, 100) / 100 : null;
    if (l === null && m === null && h === null) return null;
    const w = SKY_OPACITY_LAYER_WEIGHTS;
    const transmittance = (1 - (l ?? 0) * w.low)
      * (1 - (m ?? 0) * w.mid)
      * (1 - (h ?? 0) * w.high);
    return Math.round(clamp(1 - transmittance, 0, 1) * 100);
  }

  /* Sinif girdisi, katman indeksi olculen orandan DAHA BULUTLU gosteremez.
   * Katman verisi tutarsizsa (or. alcak > toplam) sinif sisirilmez.
   *
   * TUTARLILIK KAPISI (zorunlu): katmanlar, olculen toplami ACIKLAYABILMELIDIR.
   * Katmanlarin bilesik ortusu olculen toplamin belirgin altinda kaliyorsa, o
   * katman verisi baska bir kaynaktan/zamandan geliyordur (ornek: uydu %97
   * derken ayni Best Match katmanlari %19 toplam veriyor). O halde katmanlar
   * sinif kararina sokulamaz; aksi halde bilesik bir deger, kendisiyle
   * celisen bir kaynagin katmanlariyla asagi cekilir. Bu, v10.8.18'in
   * "bir kapinin girdisi, o kapinin susturacagi kaynakla ayni aileden olamaz"
   * kuralinin katman ayagidir. */
  const LAYER_CONSISTENCY_TOLERANCE = 25;
  /* v10.8.33 — `referenceCloud`: tutarlilik kapisinin KIYAS aldigi deger.
   * Kapi "katmanlar olculeni aciklayabiliyor mu?" diye sorar; kiyas, katmanlari
   * SAGLAYAN kaynagin degeri olmalidir (ornek: bestMatchCloud). Kiyas yanlis
   * kaynaktan gelirse kapi haksiz kapanir (Pasabayir kaniti). KVKK yok: bu
   * parametre SINIF GIRDISINI degistirmez; yalniz kapinin esigini belirler.
   * Verilmezse eski davranis AYNEN surer (kiyas = olculen deger). */
  function skyClassCloud(measuredCloud, low, mid, high, referenceCloud) {
    const opacity = skyOpacityCloud(low, mid, high);
    if (opacity === null) return measuredCloud;
    if (!hasRealNumber(measuredCloud)) return opacity;
    const measured = clamp(Number(measuredCloud), 0, 100);
    const ref = hasRealNumber(referenceCloud) ? clamp(Number(referenceCloud), 0, 100) : measured;
    const l = hasRealNumber(low) ? clamp(Number(low), 0, 100) / 100 : 0;
    const m = hasRealNumber(mid) ? clamp(Number(mid), 0, 100) / 100 : 0;
    const h = hasRealNumber(high) ? clamp(Number(high), 0, 100) / 100 : 0;
    const layerTotal = Math.round(clamp(1 - (1 - l) * (1 - m) * (1 - h), 0, 1) * 100);
    if (layerTotal < ref - LAYER_CONSISTENCY_TOLERANCE) return measured;
    return Math.min(measured, opacity);
  }

  /* v10.8.33 — `referenceCloud`: tutarlilik kapisinin KIYAS alacagi deger.
   * Gece yolunda sinif girdisi, ham uydu maskesini de iceren FUSYON degeridir;
   * maske ise KATEGORIK bir tespit oranidir (clear/cloudy), opaklik degil.
   * Kapiyi maskeyle sismis bir degere karsi calistirmak, katmanlari kendi
   * ailesinden olmayan bir olcumle yargilar ve kalibrasyonu haksiz yere
   * kapatir. Gece icin kiyas, katmanlarla AYNI kaynaktan gelen model toplamina
   * baglanir; gunduz davranisi DEGISMEZ (referans verilmezse eski yol). */
  function skyClassCloudForObservation(observation, measuredCloud, referenceCloud) {
    if (!observation) return measuredCloud;
    return skyClassCloud(
      measuredCloud,
      observation.bestMatchLowCloud,
      observation.bestMatchMidCloud,
      observation.bestMatchHighCloud,
      referenceCloud
    );
  }

  /* v10.8.78 — GÜNDÜZ SINIFI: BİLEŞİM BEST MATCH'TEN, MİKTAR FÜZYONDAN (uydu maskesi gözleminde).
   *
   * SAHA (maintainer, 12.10.2026 ~09:20, Bandırma): sayfa yenilenmeden etiket "Parçalı Bulutlu"dan
   * "Kapalı / Çok Bulutlu"ya atladı. Arşiv kareleriyle birebir yeniden üretildi: uydu yerel %78 → %95,
   * 9 km sahne %77 → %89 iken 27 km alan yalnız %74 → %76 değişti. İki ikili anahtar aynı anda döndü:
   * (1) v10.8.57 geniş kapalı bant koruması birleşik değeri ~%58'den %88'e çıkardı; (2) gündüz sınıf
   * girdisi `skyClassCloud`ın tutarlılık kapısı (BM katman birleşimi < ölçülen − 25) açılıp sınıf
   * BM opaklığı (%32) yerine ölçülen değer (%88) oldu → 3 sınıf atlama.
   *
   * ÖLÇÜM (17 gün; Türkiye 9 havalimanı + Bandırma + Örnekli 6.205 kare, Avrupa 12 havalimanı 6.772 kare;
   * gerçek EUMETSAT kareleri + uydu ışınımı arşivi + Open-Meteo, üretim fonksiyonlarıyla; METAR ile):
   * gündüz ≥ 2 sınıf sıçrama TR 146 → 111, AB 228 → 197; METAR aynı bant TR %48,9 → %49,8, AB %33,1 → %33,6;
   * gerçek kapalı (METAR OVC, AB 208) "Kapalı" 129 → 141, "Parçalı ve altı" 2 → 2.
   * Kanıt: inceleme/2026-10-12-v78-gunduz-esik/ (varyant-tablosu.log).
   *
   * KURAL: kapanıklık indeksi bir BİLEŞİM özelliğidir (alçak/orta/yüksek ağırlıkları v10.8.33 — DEĞİŞMEDİ);
   * örtü miktarı ise füzyonun ölçümüdür. Füzyon BM katman birleşimini aşıyorsa katmanlar aynı oranla
   * ölçeklenir (bileşim korunur, her katman en çok %100) ve opaklık o miktarda alınır; aşmıyorsa ESKİ YOL
   * aynen (min(etkin, opaklık)). Böylece sınıf, füzyon miktarının SÜREKLİ bir fonksiyonu olur; ikili kapı
   * anahtarı ortadan kalkar. BM toplamı 0 ise bileşim bilinmez → eski yol. Katman null ise eski yol
   * (yokluk sıfır sayılmaz). BİLİNEN SINIR (Codex P2-2): BM birleşimi 0 ↔ > 0 sınırında sınıf ayrık
   * değişebilir (0/0/0 → eski yol, 0/0/1 → bileşim); min(1, T/13) yumuşatması eski kapı sıçramasını T < 13'te
   * geri karıştırdığı için ölçülüp ALINMADI (TR ≥ 2 sıçrama 135, AB 219).
   * KAPSAM: yalnız GÜNDÜZ + uydu maskesi füzyonu. Gece (v10.8.77), model yedeği, gecikmiş-açık dalları,
   * sayısal `effectiveCloud`, v10.8.57 koruması ve doğrudan güneş kuralları DEĞİŞMEZ.
   * NOT: aynı bileşim × miktar formülü GECE için ölçüldü ve REDDEDİLDİ (v10.8.77 RAPOR §11-4: gece girdisi
   * zaten alansaldı, sınıf kare kare oynadı). Gündüz rejimi farklıdır: burada ayrık kapı anahtarı vardı.
   * İNCELİK İKİ KEZ SAYILMAZ (gündüz ayağı): yalnız-yüksek bileşimde indeks ≤ 0,55·miktar olduğundan
   * sirrus örtüsü (METAR CAVOK, uydu %88–100) "Parçalı"ya düşüyordu; bu etiket DAY_MASK_CLASS_SOURCE
   * işaretini taşır ve renderCurrent'ta yalnız düz "Parçalı Bulutlu" + miktar ≥ 51 iken ince-bulut
   * koşullarından geçer ("Güneşli / Parçalı Bulutlu" değişmez — v10.8.77'de de öyleydi).
   * Kilit: tests/gunduz-sinif-surekliligi-v10.8.78.test.cjs */
  const DAY_MASK_CLASS_SOURCE = "day-mask-composition";
  /* v10.8.78: kaynak işareti yalnız YENİ bir karar üretilirken temizlenir (uygulanmayan gözlem no-op kalır);
   * hem condition'dan hem gözlem/meta nesnesinden; eski bir karar yeni karara işaret taşıyamaz (Codex tur 2 P2). */
  function withoutDayClassSource(nesne) {
    if (!nesne || typeof nesne !== "object" || !Object.prototype.hasOwnProperty.call(nesne, "skyClassSource")) return nesne;
    const { skyClassSource: _onceki, ...temiz } = nesne;
    return temiz;
  }
  function currentWithoutDayClassSource(current) {
    const kosul = withoutDayClassSource(current?.condition);
    return kosul === current?.condition ? current : { ...current, condition: kosul };
  }
  function dayMaskCompositionClassCloud(observation, effectiveCloud) {
    const eski = skyClassCloudForObservation(observation, effectiveCloud, null);
    if (!observation || !hasRealNumber(effectiveCloud)) return eski;
    const katmanlar = [observation.bestMatchLowCloud, observation.bestMatchMidCloud, observation.bestMatchHighCloud];
    // Yalnız gerçek sayı ve 0–100 aralığı (boş metin, boolean, dizi, aralık dışı → eski yol).
    if (!katmanlar.every(v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100)) return eski;
    /* GÜNEŞ REDDİ KORUMASI (Codex incelemesi P1-1): bileşim yalnız-yüksekse (BM alçak ve orta < %35 —
     * ince-bulut sunumu ve v10.8.76 ile AYNI tanım) yüksek katmanın 0,55 indirimi "ince sirrus ışığı geçirir"
     * varsayımıdır. Uydu ışınımı doğrudan güneşi ÖLÇÜMLE reddediyorsa bu varsayım çürür → eski yol
     * (v10.8.76 gecikmiş-açık dalı ve inceYuksekBulutKosulu da aynı ölçümle veto eder). Kapının girdisi
     * (DNI) susturduğu kaynakla (BM bileşimi) aynı aileden değildir (v10.8.18 dersi).
     * ÖLÇÜLDÜ, ALINMADI: Core güçlü alçak/orta kanıtıyla koruma (v10.8.76 tanımı) karelerin %53'ünde
     * tetiklendi; METAR uyumunu iyileştirmedi (TR %49,9 → %49,1; AB ≥ 2 sıçrama 171 → 215). */
    if (observation.directSun === false && katmanlar[0] < STRONG_LOW_MID_CLOUD_MIN && katmanlar[1] < STRONG_LOW_MID_CLOUD_MIN) return eski;
    const k = katmanlar.map(v => clamp(Number(v), 0, 100) / 100);
    const toplam = 1 - (1 - k[0]) * (1 - k[1]) * (1 - k[2]);
    const etkin = clamp(Number(effectiveCloud), 0, 100) / 100;
    if (!(etkin > toplam) || toplam <= 0) return eski;
    const oran = etkin / toplam;
    const [l, m, h] = k.map(v => Math.min(1, v * oran) * 100);
    return Math.round(Math.min(etkin * 100, skyOpacityCloud(l, m, h)));
  }

  /* v10.8.76 — GECIKMIS-ACIK DALLARINDA KATMAN DUYARLI SINIF (Ovaakca/Bursa
   * 11.10.2026 16:15 saha vakasi).
   *
   * OLCULEN VAKA: yerel uydu %0 (32 dk yasli), Core 3 %40, Best Match %52
   * (alcak 0 / orta 0 / yuksek 52), model fallback %51, dogrudan gunes olcumu
   * YOK (uydu DNI urunu o saatte 4 saat gecikmeliydi). Uc Core modelinin de
   * alcak bulutu 0, orta bulutu <= 9. MGM Bursa/Osmangazi (8,4 km) 16:34
   * gozlemi 0/8 okta. Ekran Cok Bulutlu dedi.
   *
   * KOK NEDEN: normal fuzyon ve model fallback yollari sinifi kapaniklik
   * indeksiyle (skyClassCloud, v10.8.32/33) verir; gecikmis-acik dallari ise
   * `currentSkyCondition` cagrisini sinif girdisi OLMADAN yapiyordu. Ayni sayi
   * ve ayni katmanlar dala gore farkli etiket uretiyordu (%51 + 0/0/52:
   * model fallback yolunda %29 Parcali Bulutlu, karantina dalinda Cok Bulutlu).
   *
   * KURAL (yalniz GUNDUZ dallari cagirir; gece dallari BIREBIR korunur —
   * Bandirma gece kalibrasyonu v10.8.16/17/35 o dallardan gecer):
   *  - SAYI degismez; yalniz sinif girdisi kalibre edilir (v10.8.18 dersi).
   *  - Gunduz normal fuzyonla ayni kapaniklik indeksi ve ayni tutarlilik kapisi:
   *    kiyas, siniflanan degerin kendisidir; katmanlar o degeri aciklayamiyorsa
   *    kapi kapanir ve eski sinif kalir.
   *  - Best Match katmanlarindan biri bile bilinmiyorsa kalibrasyon YOK:
   *    yokluk sifir sayilmaz (v10.8.14/15 dersi).
   *  - Guclu alcak/orta kanit HERHANGI bir kaynakta varsa kalibrasyon HIC
   *    uygulanmaz ve eski sinif aynen kalir (muhafazakar; alcak/orta bulut asla
   *    katman indeksiyle hafifletilmez): Best Match alcak veya orta >= %35,
   *    teyitli Core alcak bulutu (lowCloudCorroborated; v10.7.75/80/83
   *    olcumleri) ya da herhangi bir Core modelinin orta >= %35 gormesi.
   *    Esik %35, index.html cekirdekKatmanEngeli / yalnizYuksekKatmanMi ile
   *    AYNI anlamdir (v10.8.51 METAR olcumu); yeni bir esik degildir.
   *  - Uydu DNI dogrudan gunesi REDDETMISSE (directSun === false) kalibrasyon
   *    yok: model katmani uydu olcumunu susturamaz (v10.8.51 kurali).
   *  - Yuksek ince bulut sunumu (index.html inceYuksekBulutKosulu) bu gokyuzunu
   *    zaten "Yuksek Ince Bulut" diye adlandiracaksa kalibrasyon yok; o dogru
   *    sunum korunur (Balkan/Nilufer 11.10.2026 16:41 pozitif vakasi). Kosul
   *    sunumla ayni: katmanlar (ensemble, yoksa Best Match) yuksek >= %45 ve
   *    alcak/orta < %35, Best Match yuksek >= %45.
   *  - Yalniz YOGUN etiketi hafifletir ve sinif gecikmis-acik gecis tabaninin
   *    (DELAYED_CLEAR_CONTEXT_MIN, %26 = Parcali Bulutlu alt siniri, v10.7.60)
   *    altina inemez: bayat acik kare bulut gelisini de gosterebilir; sinif
   *    Az Bulutlu / Acik yonune itilmez (yanlis acilma korumasi).
   *  - Katman agirliklari ve tutarlilik toleransi v10.8.33 ile aynidir.
   * Ilk taslak (a) guclu kaniti katmana katiyordu, (b) tabansizdi ve (c) yuksek
   * ince bulut sunumunu hesaba katmiyordu; 38 konumluk global regresyon ve
   * izgara testi uc sorunu da yakaladi (Kapali -> Cok Bulutlu orta %70 ile;
   * Parcali -> Acik; Yuksek Ince Bulut -> Parcali Bulutlu) ve hepsi kapatildi.
   * Kilit: tests/gecikmis-acik-katman-sinifi-v10.8.76.test.cjs */
  const STRONG_LOW_MID_CLOUD_MIN = 35;
  const THIN_HIGH_PRESENTATION_HIGH_MIN = 45;

  function strongCoreMidCloud(observation) {
    const values = (Array.isArray(observation?.coreModelClouds) ? observation.coreModelClouds : [])
      .map(item => (item && hasRealNumber(item.midCloud) ? clamp(Number(item.midCloud), 0, 100) : null))
      .filter(value => value !== null && value >= STRONG_LOW_MID_CLOUD_MIN);
    return values.length ? Math.max(...values) : null;
  }

  function thinHighPresentationApplies(current, observation) {
    const layer = (ensembleValue, bestMatchValue) => (hasRealNumber(ensembleValue) ? Number(ensembleValue)
      : (hasRealNumber(bestMatchValue) ? Number(bestMatchValue) : null));
    const low = layer(current?.cloudLow, observation?.bestMatchLowCloud);
    const mid = layer(current?.cloudMid, observation?.bestMatchMidCloud);
    const high = layer(current?.cloudHigh, observation?.bestMatchHighCloud);
    if (low === null || mid === null || high === null) return false;
    return high >= THIN_HIGH_PRESENTATION_HIGH_MIN
      && Math.max(low, mid) < STRONG_LOW_MID_CLOUD_MIN
      && hasRealNumber(observation?.bestMatchHighCloud)
      && Number(observation.bestMatchHighCloud) >= THIN_HIGH_PRESENTATION_HIGH_MIN;
  }

  function delayedClearDaySkyClassCloud(observation, current, effectiveCloud, corroboratedLowCloud) {
    if (!observation || !hasRealNumber(effectiveCloud)) return effectiveCloud;
    const low = observation.bestMatchLowCloud;
    const mid = observation.bestMatchMidCloud;
    const high = observation.bestMatchHighCloud;
    if (!hasRealNumber(low) || !hasRealNumber(mid) || !hasRealNumber(high)) return effectiveCloud;
    if (observation.directSun === false) return effectiveCloud;
    const strongLowMid = Number(low) >= STRONG_LOW_MID_CLOUD_MIN
      || Number(mid) >= STRONG_LOW_MID_CLOUD_MIN
      || corroboratedLowCloud === true
      || strongCoreMidCloud(observation) !== null;
    if (strongLowMid) return effectiveCloud;
    if (thinHighPresentationApplies(current, observation)) return effectiveCloud;
    const effective = Number(effectiveCloud);
    const classCloud = skyClassCloud(effective, Number(low), Number(mid), Number(high));
    return Math.max(Math.min(DELAYED_CLEAR_CONTEXT_MIN, effective), classCloud);
  }

  // v10.7.50: Cloud Mask is a categorical Level-2 scene classification exposed
  // through a visual WMS raster. The local raster-share estimate is useful, but
  // it must not overrule several mutually consistent clear-sky signals when the
  // WMS rendering produces an extreme contradiction. Keep this gate deliberately
  // narrow so genuine local cloud cells are not suppressed.
  const MASK_CONFLICT_OBSERVED_MIN = 90;
  /* v10.8.18 — GUNDUZ ESIKLERI GEVSETILDI (Bandirma 17.09.2026 12:00 saha vakasi).
   *
   * OLCULEN VAKA: Bandirma ornek saha (40.3517, 27.9743), gunduz.
   * Uygulamanin kendi gozlemi: observedCloud %95, AMA AYNI ANDA directSun=true
   * (taze DNI olcumu, directSunAgeMinutes <= MAX_FRESH_AGE_MINUTES). Dogrudan
   * gunes isini yuzeye ulasiyorsa o noktada %95 bulut FIZIKSEL OLARAK OLAMAZ.
   * Bagimsiz teyit: maintainer yerden "parcali bulutlu" bildirdi ve SAT24 MTG uydu
   * goruntusu (11:40 TSI) Bandirma'yi bulut bandinin DISINDA gosterdi. Cevredeki
   * METAR istasyonlari (Corlu/Istanbul, 100+ km) BKN diyordu ama onlar bandin
   * ICINDE, yani farkli hava kutlesinde — Bandirma'yi temsil etmiyorlar.
   *
   * KOK NEDEN — TEK PUANLIK UCURUM: kapi `directSun` gibi guclu bir fiziksel
   * kanit varken bile UC model sartina birden baglanmisti ve en dari
   * `best <= 25` idi. Olculdu (maske %95, directSun true):
   *     core 20 / best 25 -> karantina VAR -> sonuc %20 "Az Bulutlu"
   *     core 20 / best 30 -> karantina YOK -> sonuc %58 "Cok Bulutlu"
   * Yani Best Match'te bes puanlik fark sonucu IKI SINIF atlatiyordu. Ayni dar
   * esik 16.09 gece vakasinda da kapiyi kacirmisti.
   *
   * COZUM: `directSun` zaten fiziksel kanittir ve tazelik denetimlidir; model
   * esikleri bu celiskiyi DOGRULAMAK icindir, dar tutulmalari gereksiz katilik
   * yaratiyordu. Esikler gevsetildi: core 20->30, best 25->40, delta 70->60.
   * Dogrudan gunes kaniti YOKKEN kapi hic acilmaz; yani bu gevsetme yalniz
   * fiziksel celiskinin kanitlandigi durumda etkilidir. Modeller de maskeyi
   * destekliyorsa (ornegin core 35) kapi yine acilmaz. */
  const MASK_CONFLICT_CORE_MAX = 30;
  const MASK_CONFLICT_BEST_MAX = 40;
  const MASK_CONFLICT_DELTA_MIN = 60;

  /* v10.8.16 — GECE MASKE-MODEL UCURUMU (Bandirma/Marmarakoy 17.09.2026 saha vakasi)
   *
   * BULUNAN ACIK: yukaridaki `falseCloudyMask` korumasi `isDay === true &&
   * directSun` ile basliyor, yani "maske yanlislikla bulutlu diyor" korumasi
   * YALNIZ GUNDUZ calisiyordu. Gece hicbir cakisma korumasi yoktu ve ustune
   * gece maske agirligi 1 (yuzde 100) idi (bkz. satir ~816: isDay ?
   * DAY_CLOUD_MASK_WEIGHT : 1). Sonuc: tek bir gece IR pikseli butun model
   * kanallarini gecersiz kilabiliyordu.
   *
   * OLCULEN VAKA (17.09.2026 00:22 TSI, Marmarakoy/Bandirma, surum v10.8.15):
   *   uydu rasteri %97 (Meteosat-0 FES, gece)  ->  sonuc %97, agirlik %100
   *   Core 3 %10 · Best Match %30 · ECMWF %40 · GFS %30 · ICON %20
   *   Open-Meteo hava kodu 1 (cogunlukla acik) · kullanicinin yer gozlemi: acik
   * Mevcut karantina tetiklenmedi cunku Best Match %30 > MASK_CONFLICT_BEST_MAX
   * (%25) idi; yani kapi bes puanla kacti ve zaten gunduze kilitliydi.
   *
   * NEDEN MASKE GECE YANILABILIR (fiziksel gerekce, bolgeye ozel degil):
   *   1) Gece yalniz termal kanal vardir. Bulut/yuzey ayrimi sicaklik farkina
   *      dayanir; radyatif sogumayla olusan gece sinir tabakasi inversiyonunda
   *      yuzey hizla soguyup bulut tepesi esigine yaklasabilir.
   *   2) Yuksek uydu zenit acisinda (Meteosat-0 icin Turkiye ~55-60 derece)
   *      piksel uzar, paralaks kaymasi olusur ve limb etkisi parlaklik
   *      sicakligini dusurur; sicak yuzey soguk yani bulutlu gorunebilir.
   *   3) Kiyi karisik pikseli: kara-deniz sicaklik kontrasti gece en buyuktur.
   *
   * ESIK NEDEN 55 PUAN: bulut ortusu sinif genisligi okta olceginde ~12.5
   * puandir. 55 puanlik fark, dort oktadan fazla bir SINIF ATLAMASIDIR ve
   * olcum belirsizligiyle aciklanamaz; kaynaklardan biri sistematik yaniliyor
   * demektir. Gercek bulutlu bir gecede modeller de yukselir (maske %95,
   * modeller %80 -> ucurum 15) ve bu kapi TETIKLENMEZ. Yani gercek bulutu
   * bastirmaz; yalniz hicbir modelin yaklasamadigi asiri celiskiyi yakalar.
   *
   * Kapi SIMETRIK DEGILDIR ve olmamalidir: yalniz maskenin AŞIRI BULUTLU
   * iddiasini tek hakem olmaktan cikarir. Bulut UYDURMAZ; sonuc model
   * cipasinda kalir ve ham raster tanilamada gorunur olmaya devam eder. */
  const NIGHT_MASK_CONFLICT_OBSERVED_MIN = 90;
  const NIGHT_MASK_CONFLICT_GULF_MIN = 55;
  /* KAPIYI DARALTAN IKI EK SART — ikisi de saha vakasiyla kalibre edildi:
   *
   * (a) EN AZ IKI BAGIMSIZ MODEL KANALI. Tek bir NWP ciktisi uydu gozlemini
   *     gecersiz kilamaz; modeller bulutu — ozellikle sinir tabakasi
   *     stratusunu — sik kacirir. Nitekim gercek bir saha vakasinda
   *     (Nairobi, METAR BKN021 ile dogrulanmis) gece modeli %10 derken uydu
   *     %94 diyordu ve UYDU HAKLIYDI; orada elde tek model degeri vardi,
   *     dogrulayan baska kanal yoktu. Bandirma vakasinda ise Best Match,
   *     model yedegi ve ucu ayri bulut katmani birbirini dogrulayarak dusuk
   *     gosteriyordu. Kapi yalniz bu ikinci duruma acilir.
   *
   * (b) MODEL TAVANI ANLAMLI BULUT ESIGININ ALTINDA OLMALI. Hicbir kanal
   *     gercek bulut isareti vermiyorsa kapi acilir; bir kanal bile %40 ustu
   *     bulut gosteriyorsa uydu ile arasindaki fark olcum belirsizligi
   *     sayilir ve uydu soz sahibi kalir. %40, gosterim bandinda
   *     "parcali bulutlu" araliginin ([26,50]) alt yarisidir. */
  const NIGHT_MASK_CONFLICT_MIN_SOURCES = 2;
  const NIGHT_MASK_CONFLICT_CEILING_MAX = 40;
  /* Gece ucurumunda uydu SUSTURULMAZ, yalniz tek hakem olmaktan cikarilir.
   * Karantina (agirlik 0) sahada fazla sert bulundu: Delhi VIDP'de METAR
   * BKN090 + FEW040CB + TEMPO TSRA varken bulut %9'a dusuyordu, yani gercek
   * bir firtina bulutu siliniyordu. Modeller ayni fizigi paylastigi icin
   * BIRLIKTE yanilabilir; coklu model mutabakati uyduyu gecersiz kilmaya
   * yetmez. 0.30 ile uydu hala yukari cekebilir ama tek basina sinif
   * degistiremez: Bandirma vakasinda 97*0.30 + 10*0.70 = 36 (Parcali Bulutlu),
   * Delhi vakasinda 100*0.30 + 9*0.70 = 36 — ikisi de tek tarafli sonuctan iyi. */
  const NIGHT_MASK_GULF_MAX_WEIGHT = 0.30;
  /* v10.8.17 duzeltmesi — COKLU MODEL MUTABAKATI ESIGI (Lizbon LPPT saha vakasi).
   *
   * Bu kural once MEANINGFUL_MODEL_CLOUD_MIN (20) esigine baglanmisti ve
   * kural saatten bagimsiz hale getirilince GUNDUZ/SAFAK tarafinda zarar verdi:
   * Lizbon'da uydu %0, modeller %22 derken uydu susturuluyor ve sonuc %22
   * oluyordu. Yer gercegi: METAR LPPT 170600Z CAVOK — yani gokyuzu TAMAMEN
   * ACIKTI ve UYDU HAKLIYDI. 40 konum kiyasinda bu tek IHLAL olarak yakalandi.
   *
   * ESIK NEDEN 35: gosterim bandlarinda [13,25] "az bulutlu", [26,50] "parcali
   * bulutlu"dur. Modeller yalniz "az bulutlu" derken (%22 gibi) uydunun tam
   * acik iddiasiyla aradaki fark olcum belirsizligi sayilir ve uydu susturulmaz.
   * Modeller "parcali bulutlu" bandinin ortasina (%35) ciktiginda ise iddia
   * artik belirgindir ve kor maske onu silemez. Bandirma 04:03 (%39, METAR SCT)
   * ve KJFK (%83, METAR OVC) vakalari bu esigin ustunde kalir; korunurlar. */
  const CONSENSUS_CLOUD_MIN = 35;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function hasRealNumber(value) {
    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  }

  function toTimeMs(value) {
    if (hasRealNumber(value)) {
      const numeric = Number(value);
      return numeric > 1e12 ? numeric : numeric * 1000;
    }
    const parsed = Date.parse(String(value || ""));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function getSunCalcInstance() {
    if (typeof window !== "undefined" && window.SunCalc) return window.SunCalc;
    if (typeof globalThis !== "undefined" && globalThis.SunCalc) return globalThis.SunCalc;
    if (typeof require === "function") {
      try {
        return require("./suncalc.js");
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  // Haurwitz (1945/1948) kalibre berrak gökyüzü modeli (zenit açısına duyarlı GHI hesabı).
  // Himawari / IODC uydularında Open-Meteo'nun boş döndüğü clear_sky değerini yerel olarak üretir.
  function calculateHaurwitzClearSky(date, lat, lon) {
    const sc = getSunCalcInstance();
    if (!sc || !hasRealNumber(lat) || !hasRealNumber(lon)) return null;
    try {
      const targetDate = date instanceof Date ? date : new Date(toTimeMs(date));
      const sunPos = sc.getPosition(targetDate, Number(lat), Number(lon));
      const altDeg = Number(sunPos && sunPos.altitude);
      if (!Number.isFinite(altDeg) || altDeg <= 3.0) return 0;
      const altRad = altDeg * Math.PI / 180;
      const mu = Math.sin(altRad);
      if (mu <= 0.05) return 0;
      const ghi = 1098 * mu * Math.exp(-0.057 / mu);
      return Math.round(ghi);
    } catch (_) {
      return null;
    }
  }

  // Kasten & Czeplak (1980), Solar Energy 24(2), 177-189.
  // kc = GHI / GHI(clear) = 1 - 0.75 * cloudFraction^3.4
  // Bu ters dönüşüm anlık radyasyondan tanısal bulut miktarı üretir;
  // gerçek bir uydu cloud-mask ürünü değildir.
  function cloudPercentFromRadiation(ghi, clearSkyGhi) {
    if (!hasRealNumber(ghi) || !hasRealNumber(clearSkyGhi)) return null;
    const clear = Number(clearSkyGhi);
    if (clear < MIN_CLEAR_SKY_WM2) return null;

    const clearSkyIndex = clamp(Number(ghi) / clear, 0, 1.2);
    const normalizedAttenuation = clamp((1 - Math.min(clearSkyIndex, 1)) / 0.75, 0, 1);
    return Math.round(100 * Math.pow(normalizedAttenuation, 1 / 3.4));
  }

  function buildSatelliteObservation(payload, nowMs = Date.now(), queryLat = null, queryLon = null) {
    const hourly = payload && payload.hourly ? payload.hourly : {};
    const times = Array.isArray(hourly.time) ? hourly.time : [];
    const dni = Array.isArray(hourly.direct_normal_irradiance_instant)
      ? hourly.direct_normal_irradiance_instant
      : [];
    const ghi = Array.isArray(hourly.shortwave_radiation_instant)
      ? hourly.shortwave_radiation_instant
      : [];
    const clearSky = Array.isArray(hourly.shortwave_radiation_clear_sky_instant)
      ? hourly.shortwave_radiation_clear_sky_instant
      : [];
    const samples = [];

    const locLat = hasRealNumber(queryLat) ? Number(queryLat) : (hasRealNumber(payload && payload.latitude) ? Number(payload.latitude) : null);
    const locLon = hasRealNumber(queryLon) ? Number(queryLon) : (hasRealNumber(payload && payload.longitude) ? Number(payload.longitude) : null);

    for (let index = 0; index < times.length; index += 1) {
      const sampleTimeMs = toTimeMs(times[index]);
      if (!hasRealNumber(sampleTimeMs) || sampleTimeMs > nowMs + 2 * 60 * 1000) continue;

      const hasDni = hasRealNumber(dni[index]);
      const hasGhi = hasRealNumber(ghi[index]);
      const hasClearSky = hasRealNumber(clearSky[index]);
      if (!hasDni && !hasGhi && !hasClearSky) continue;

      let clearSkyVal = hasClearSky ? Number(clearSky[index]) : null;
      let isSyntheticClearSky = false;

      // v10.7.33: Asya-Pasifik / Himawari radyasyonunda API clear_sky null dönerse Haurwitz ile yerel hesapla
      if (!hasRealNumber(clearSkyVal) && hasGhi && hasRealNumber(locLat) && hasRealNumber(locLon)) {
        const calcGhi = calculateHaurwitzClearSky(sampleTimeMs, locLat, locLon);
        if (calcGhi !== null && calcGhi >= 120) {
          clearSkyVal = calcGhi;
          isSyntheticClearSky = true;
        }
      }

      const sample = {
        sampleTimeMs,
        dni: hasDni ? Number(dni[index]) : null,
        ghi: hasGhi ? Number(ghi[index]) : null,
        clearSkyGhi: clearSkyVal,
        isSyntheticClearSky
      };
      sample.clearSkyIndex = hasGhi && hasRealNumber(sample.clearSkyGhi) && sample.clearSkyGhi > 0
        ? clamp(sample.ghi / sample.clearSkyGhi, 0, 1.2)
        : null;
      sample.observedCloud = cloudPercentFromRadiation(sample.ghi, sample.clearSkyGhi);
      samples.push(sample);
    }

    if (!samples.length) return null;
    samples.sort((a, b) => b.sampleTimeMs - a.sampleTimeMs);
    const latestCloud = samples.find(sample => hasRealNumber(sample.observedCloud)) || null;
    const latestDni = samples.find(sample => hasRealNumber(sample.dni)) || null;
    const latest = latestCloud || latestDni || samples[0];
    const ageMinutes = Math.max(0, (nowMs - latest.sampleTimeMs) / 60000);
    const fresh = ageMinutes <= MAX_FRESH_AGE_MINUTES;
    const recentCloudSamples = samples
      .filter(sample => latest.sampleTimeMs - sample.sampleTimeMs <= 30 * 60 * 1000)
      .filter(sample => hasRealNumber(sample.observedCloud))
      .slice(0, 3)
      .map(sample => Number(sample.observedCloud));
    const temporalSpread = recentCloudSamples.length >= 2
      ? Math.max(...recentCloudSamples) - Math.min(...recentCloudSamples)
      : null;

    const directSunAgeMinutes = latestDni
      ? Math.max(0, (nowMs - latestDni.sampleTimeMs) / 60000)
      : null;

    const isSynthetic = latest.isSyntheticClearSky === true;
    const satelliteWeight = isSynthetic ? 0.70 : (temporalSpread !== null && temporalSpread >= 25 ? 0.75 : 0.90);

    return {
      ...latest,
      kind: "radiation",
      dni: latestDni ? latestDni.dni : null,
      ageMinutes,
      fresh,
      usableForCloud: fresh && hasRealNumber(latest.observedCloud),
      isSyntheticClearSky: isSynthetic,
      satelliteWeight,
      directSun: directSunAgeMinutes !== null && directSunAgeMinutes <= MAX_FRESH_AGE_MINUTES
        ? latestDni.dni >= DIRECT_SUN_DNI_WM2
        : null,
      directSunAgeMinutes,
      temporalSpread: temporalSpread === null ? null : Math.round(temporalSpread),
      transition: temporalSpread !== null && temporalSpread >= 25,
      recentSampleCount: recentCloudSamples.length,
      gridLatitude: hasRealNumber(payload && payload.latitude) ? Number(payload.latitude) : null,
      gridLongitude: hasRealNumber(payload && payload.longitude) ? Number(payload.longitude) : null,
      source: "Open-Meteo Satellite Radiation / satellite_radiation_seamless"
    };
  }

  const CLM_CATEGORY = Object.freeze({
    CLEAR_WATER: 0,
    CLEAR_LAND: 1,
    CLOUD: 2,
    NO_DATA: 3
  });

  /* EUMETSAT CLM'nin HAM kategorik değer decoder'ı.
   *
   * Bu fonksiyon yalnız 0/1/2/3 sınıf kodlarını kabul eder. Render edilmiş WMS
   * PNG RGB değerleri buraya VERİLMEZ. Yerel yüzde yalnız cloud / validPixels
   * olarak hesaplanır; NO_DATA ve bilinmeyen değerler paydaya girmez.
   */
  function classifyCategoricalCloudMaskValues(values, width, height, options = {}) {
    const pixels = values && typeof values.length === "number" ? values : null;
    const w = Number(width || 0);
    const h = Number(height || 0);
    if (!pixels || !Number.isInteger(w) || !Number.isInteger(h) || w < 3 || h < 3 || pixels.length < w * h) {
      return { ok: false, status: "invalid-categorical-grid" };
    }

    const centerX = Math.floor(w / 2);
    const centerY = Math.floor(h / 2);
    const localRadius = Math.max(1, Math.floor(Math.min(w, h) * 0.18));
    let clearWaterPixels = 0;
    let clearLandPixels = 0;
    let cloudPixels = 0;
    let noDataPixels = 0;
    let unknownPixels = 0;
    let localClearWaterPixels = 0;
    let localClearLandPixels = 0;
    let localCloudPixels = 0;
    let localNoDataPixels = 0;
    let localUnknownPixels = 0;
    let centerCategory = null;

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const raw = Number(pixels[y * w + x]);
        const code = Number.isInteger(raw) ? raw : null;
        const dx = x - centerX;
        const dy = y - centerY;
        const local = (dx * dx) + (dy * dy) <= localRadius * localRadius;
        if (x === centerX && y === centerY) centerCategory = code;

        if (code === CLM_CATEGORY.CLEAR_WATER) {
          clearWaterPixels += 1;
          if (local) localClearWaterPixels += 1;
        } else if (code === CLM_CATEGORY.CLEAR_LAND) {
          clearLandPixels += 1;
          if (local) localClearLandPixels += 1;
        } else if (code === CLM_CATEGORY.CLOUD) {
          cloudPixels += 1;
          if (local) localCloudPixels += 1;
        } else if (code === CLM_CATEGORY.NO_DATA) {
          noDataPixels += 1;
          if (local) localNoDataPixels += 1;
        } else {
          unknownPixels += 1;
          if (local) localUnknownPixels += 1;
        }
      }
    }

    const validPixels = clearWaterPixels + clearLandPixels + cloudPixels;
    const localValidPixels = localClearWaterPixels + localClearLandPixels + localCloudPixels;
    const minimumLocalPixels = Math.max(3, Math.round(Math.PI * localRadius * localRadius * 0.45));
    if (validPixels < 5 || localValidPixels < minimumLocalPixels) {
      return {
        ok: false,
        status: "insufficient-categorical-data",
        validPixels,
        localValidPixels,
        noDataPixels,
        unknownPixels
      };
    }

    const cloudPct = Math.round(cloudPixels * 100 / validPixels);
    const localCloudPct = Math.round(localCloudPixels * 100 / localValidPixels);
    return {
      ok: true,
      status: "ok",
      decoderMode: "raw-categorical-values",
      sourceSemantics: "eumetsat-clm-categories-0-1-2-3",
      categoricalSemanticsVerified: true,
      shadowOnly: true,
      width: w,
      height: h,
      footprintWidthKm: hasRealNumber(options.footprintWidthKm) ? Number(options.footprintWidthKm) : null,
      footprintHeightKm: hasRealNumber(options.footprintHeightKm) ? Number(options.footprintHeightKm) : null,
      validPixels,
      localValidPixels,
      clearWaterPixels,
      clearLandPixels,
      cloudPixels,
      noDataPixels,
      unknownPixels,
      localClearWaterPixels,
      localClearLandPixels,
      localCloudPixels,
      localNoDataPixels,
      localUnknownPixels,
      cloudPct,
      localCloudPct,
      // Bilimsel karar girdisi, cagiranin çözünürlük ve urun geometrisine gore
      // tanimladigi tum ayak izindeki kategorik alan oranidir. Merkez cevre
      // orani ayrica tanida tutulur; keyfi tek-piksel ground truth yapilmaz.
      observedCloud: cloudPct,
      centerCategory,
      centerCloud: centerCategory === CLM_CATEGORY.CLOUD
        ? true
        : (centerCategory === CLM_CATEGORY.CLEAR_WATER || centerCategory === CLM_CATEGORY.CLEAR_LAND ? false : null),
      transition: localCloudPct > 10 && localCloudPct < 90
    };
  }

  // LEGACY / DIAGNOSTIC ONLY: WMS'nin render edilmis RGB goruntusundeki renk
  // karisimini sayisal bir goruntu gostergesine cevirir. Bu deger EUMETSAT CLM'nin
  // ham 0/1/2/3 kategorisi veya bilimsel bulut kesri DEGILDIR; style, palette ve
  // resampling islemlerinden etkilenebilir. Karar motoru bu sonucu ancak
  // categoricalSemanticsVerified=true olan ham sinif verisiyle kullanabilir.
  function cloudMaskCloudFraction(red, green, blue) {
    const r = Number(red);
    const g = Number(green);
    const b = Number(blue);
    if (![r, g, b].every(Number.isFinite)) return null;

    const max = Math.max(r, g, b);
    if (max <= 25) return null; // siyah: islenmemis / veri yok

    const min = Math.min(r, g, b);
    // Acik piksel her zaman bir renk kanalinda baskindir; baskinlik yoksa ve
    // piksel parlak degilse sinif belirsizdir (nötr gri).
    if (max - min < 12 && max < 200) return null;

    return clamp(min / 255, 0, 1);
  }

  // Geriye donuk ayrik sinif adi; tek dogruluk kaynagi cloudMaskCloudFraction.
  function cloudMaskClassFromRgb(red, green, blue) {
    const r = Number(red);
    const g = Number(green);
    const b = Number(blue);
    if (![r, g, b].every(Number.isFinite)) return null;
    if (Math.max(r, g, b) <= 25) return "no-data";
    const fraction = cloudMaskCloudFraction(r, g, b);
    if (fraction === null) return null;
    if (fraction >= 0.5) return "cloud";
    return b > g ? "clear-water" : "clear-land";
  }

  function classifyCloudMaskImageData(imageData, width, height) {
    const bytes = imageData && imageData.data ? imageData.data : imageData;
    const w = Number(width || (imageData && imageData.width) || 0);
    const h = Number(height || (imageData && imageData.height) || 0);
    if (!bytes || !Number.isInteger(w) || !Number.isInteger(h) || w < 3 || h < 3 || bytes.length < w * h * 4) {
      return { ok: false, status: "invalid-image" };
    }

    const centerX = Math.floor(w / 2);
    const centerY = Math.floor(h / 2);
    const localRadius = Math.max(1, Math.floor(Math.min(w, h) * 0.18));
    let validPixels = 0;
    let cloudPixels = 0;
    let localValidPixels = 0;
    let localCloudPixels = 0;
    let noDataPixels = 0;
    let unknownPixels = 0;
    let centerFraction = null;

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const index = (y * w + x) * 4;
        const alpha = Number(bytes[index + 3]);
        // Seffaf piksel ya da siyah (islenmemis) piksel = veri yok.
        const noData = alpha < 16
          || Math.max(Number(bytes[index]), Number(bytes[index + 1]), Number(bytes[index + 2])) <= 25;
        // v10.7.30: piksel basina 0..1 bulut payi; ara tonlar artik atilmiyor.
        const fraction = noData
          ? null
          : cloudMaskCloudFraction(bytes[index], bytes[index + 1], bytes[index + 2]);
        if (x === centerX && y === centerY) centerFraction = fraction;
        if (noData) {
          noDataPixels += 1;
          continue;
        }
        if (fraction === null) {
          unknownPixels += 1;
          continue;
        }

        validPixels += 1;
        cloudPixels += fraction;

        const dx = x - centerX;
        const dy = y - centerY;
        if ((dx * dx) + (dy * dy) <= localRadius * localRadius) {
          localValidPixels += 1;
          localCloudPixels += fraction;
        }
      }
    }

    const minimumLocalPixels = Math.max(3, Math.round(Math.PI * localRadius * localRadius * 0.45));
    if (validPixels < 5 || localValidPixels < minimumLocalPixels) {
      return {
        ok: false,
        status: "insufficient-data",
        validPixels,
        localValidPixels,
        noDataPixels,
        unknownPixels
      };
    }

    const cloudPct = Math.round(cloudPixels * 100 / validPixels);
    const localCloudPct = Math.round(localCloudPixels * 100 / localValidPixels);
    return {
      ok: true,
      status: "ok",
      decoderMode: "legacy-rendered-rgb",
      sourceSemantics: "rendered-wms-rgb-visualization",
      categoricalSemanticsVerified: false,
      categoricalShadow: {
        ok: false,
        status: "raw-categorical-values-unavailable",
        reason: "WMS GetFeatureInfo exposes RGB bands; authoritative 0/1/2/3 class values are not browser-readable"
      },
      width: w,
      height: h,
      validPixels,
      localValidPixels,
      noDataPixels,
      unknownPixels,
      cloudPct,
      localCloudPct,
      observedCloud: localCloudPct,
      centerCloud: centerFraction === null ? null : centerFraction >= 0.5,
      transition: localCloudPct > 10 && localCloudPct < 90
    };
  }

  function buildCloudMaskObservation(maskSummary, sampleTime, nowMs = Date.now(), sourceLabel = null) {
    if (!maskSummary || maskSummary.ok !== true || !hasRealNumber(maskSummary.observedCloud)) return null;
    const sampleTimeMs = toTimeMs(sampleTime);
    if (!hasRealNumber(sampleTimeMs)) return null;
    // v10.8.92: radyasyon yolu ile ayni iki dakikalik saat toleransi.
    if (!hasRealNumber(nowMs) || sampleTimeMs > Number(nowMs) + 2 * 60 * 1000) return null;
    const ageMinutes = Math.max(0, (Number(nowMs) - Number(sampleTimeMs)) / 60000);
    const fresh = ageMinutes <= MAX_CLOUD_MASK_AGE_MINUTES;
    const categoricalShadowOnly = maskSummary.shadowOnly === true;
    return {
      kind: "cloud-mask",
      source: sourceLabel || "EUMETSAT MSG Cloud Mask / msg_fes:clm",
      sampleTimeMs,
      ageMinutes,
      fresh,
      usableForCloud: fresh && !categoricalShadowOnly,
      observedCloud: Number(maskSummary.observedCloud),
      cloudPct: Number(maskSummary.cloudPct),
      localCloudPct: Number(maskSummary.localCloudPct),
      centerCloud: maskSummary.centerCloud,
      transition: maskSummary.transition === true,
      validPixels: Number(maskSummary.validPixels || 0),
      localValidPixels: Number(maskSummary.localValidPixels || 0),
      clearWaterPixels: Number(maskSummary.clearWaterPixels || 0),
      clearLandPixels: Number(maskSummary.clearLandPixels || 0),
      cloudPixels: Number(maskSummary.cloudPixels || 0),
      noDataPixels: Number(maskSummary.noDataPixels || 0),
      unknownPixels: Number(maskSummary.unknownPixels || 0),
      localClearWaterPixels: Number(maskSummary.localClearWaterPixels || 0),
      localClearLandPixels: Number(maskSummary.localClearLandPixels || 0),
      localCloudPixels: Number(maskSummary.localCloudPixels || 0),
      localNoDataPixels: Number(maskSummary.localNoDataPixels || 0),
      localUnknownPixels: Number(maskSummary.localUnknownPixels || 0),
      footprintWidthKm: hasRealNumber(maskSummary.footprintWidthKm) ? Number(maskSummary.footprintWidthKm) : null,
      footprintHeightKm: hasRealNumber(maskSummary.footprintHeightKm) ? Number(maskSummary.footprintHeightKm) : null,
      spatialRadiusKm: Number(maskSummary.spatialRadiusKm || 0) || null,
      decoderMode: maskSummary.decoderMode || null,
      sourceSemantics: maskSummary.sourceSemantics || null,
      categoricalSemanticsVerified: maskSummary.categoricalSemanticsVerified === true,
      categoricalShadowOnly,
      categoricalShadow: maskSummary.categoricalShadow || null
    };
  }

  /* v10.8.77 — GECE MASKESİNİN UZAMSAL DESTEĞİ (Bandırma/Marmarakoy + Bursa/Balkan,
   * 11.10.2026 gecesi: Açık ↔ Parçalı ↔ Çok Bulutlu ↔ Yüksek İnce Bulut zıplaması).
   *
   * ÖLÇÜLEN KUSUR: karar girdisi `observedCloud`, 21x21 rasterin merkez dairesidir
   * (yarıçap 3 px ≈ 2,6 km, alan ≈ 21 km²). Meteosat-0° bu enlemde ~55° uydu zenit
   * açısıyla bakar; SEVIRI pikseli ≈ 3,2 x 5,5 km (≈ 18 km²). Yani "yerel bulut
   * payı" fiilen ~1,2 SEVIRI pikselidir: ikili (bulut/açık) bir örnektir ve sirrus
   * bantları geçerken 15 dakikalık karelerde %0 ↔ %100 sıçrar (9 gece x 4 konum,
   * 1665 gece karesi; aynı karelerde 30 km çevre ortalaması sakin kalır).
   *
   * FİZİK (konumdan bağımsız, eşik uydurması değil):
   *  1) Paralaks: h yüksekliğindeki bulut tepesi görüntüde h·tan(VZA) kadar kayar;
   *     10 km sirrus için ~14 km. 2,6 km'lik daire tepedeki bulutu değil, ~14 km
   *     ötedekini örnekler.
   *  2) WMO bulut miktarı gök kubbesinin kapanan payıdır. h = 9 km'deki sirrus için
   *     bu yarıçap içindeki bulutun kubbedeki katı açı payı: r = 2,6 km → %4 · r = 15 km → %49 · r = 30 km → %71.
   *     Yerel daire kubbeyi temsil etmez.
   *  3) Gece termal maskenin ince sirrusu algılaması eşik yakınındadır (yalnız IR
   *     testleri); tek piksel kararının kare-kare titremesi bu yüzden geceye özgüdür.
   *
   * KURAL: GECE gözleminde karar girdisi, uygulamanın zaten hesapladığı sahne
   * payıdır (`cloudPct`: tüm kutudaki kategorik alan oranı — kategorik çözücünün
   * "tüm ayak izi" anlambilimiyle aynı). Kutu yarıçapını çağıran belirler (gece
   * 27 km, index.html). Yerel değer tanıda kalır (`localObservedCloud`).
   * GÜNDÜZ HİÇ DEĞİŞMEZ (bu yardımcı yalnız gece dalından çağrılır).
   * Kilit: tests/gece-alan-gozlemi-v10.8.77.test.cjs */
  const NIGHT_AREA_FOOTPRINT = "night-area";
  function nightAreaCloudObservation(observation, areaRadiusKm) {
    if (!observation || observation.kind !== "cloud-mask" || !hasRealNumber(observation.cloudPct)) return observation;
    return {
      ...observation,
      observedCloud: Number(observation.cloudPct),
      localObservedCloud: hasRealNumber(observation.observedCloud) ? Number(observation.observedCloud) : null,
      observationFootprint: NIGHT_AREA_FOOTPRINT,
      spatialRadiusKm: hasRealNumber(areaRadiusKm) && Number(areaRadiusKm) > 0
        ? Number(areaRadiusKm)
        : observation.spatialRadiusKm
    };
  }

  function cloudBandKey(value) {
    const cover = clamp(Number(value), 0, 100);
    if (cover >= 88) return "overcast";
    if (cover >= 51) return "mostly-cloudy";
    if (cover >= 26) return "partly-cloudy";
    if (cover >= 13) return "few-clouds";
    return "clear";
  }

  function normalizedCloudDisplayBand(value) {
    const key = String(value || "");
    return Object.prototype.hasOwnProperty.call(CLOUD_DISPLAY_BAND_BOUNDS, key) ? key : null;
  }

  // v10.7.63: Sayisal toplam/alçak/orta/yuksek ortalamalari ayri ayri
  // alindiginda, katman-duyarli 2/3 Core kategori mutabakati yok olabiliyor.
  // Yalniz ayni gorunen sinifta gercek cogunluk (3 modelde 2, 2 modelde 2)
  // varsa model fallback'i o bandin disina tasirmayan simetrik bir alt/ust sinir
  // uret. Taze uydu olcumu bu model sinirindan bagimsiz kalir.
  function coreDisplayMajority(coreModels) {
    const valid = (Array.isArray(coreModels) ? coreModels : [])
      .map(item => normalizedCloudDisplayBand(item?.displayBand))
      .filter(Boolean);
    if (valid.length < 2) return null;
    const counts = valid.reduce((all, band) => {
      all[band] = (all[band] || 0) + 1;
      return all;
    }, {});
    const majorityNeeded = Math.floor(valid.length / 2) + 1;
    const winner = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .find(([, count]) => count >= majorityNeeded);
    if (!winner) return null;
    const [band, count] = winner;
    const [minCloud, maxCloud] = CLOUD_DISPLAY_BAND_BOUNDS[band];
    return { band, count, modelCount: valid.length, minCloud, maxCloud, counts };
  }

  function currentSkyCondition(effectiveCloud, isDay, directSun, classCloud) {
    const cover = clamp(Number(effectiveCloud), 0, 100);
    /* v10.8.32: sinif esikleri KAPANIKLIK indeksiyle olculur; `cover` yalniz
     * sayisal arka planda kalir. Indeks verilmezse eski davranis AYNEN surer
     * (geriye donuk uyumluluk). */
    const band = hasRealNumber(classCloud) ? clamp(Number(classCloud), 0, 100) : cover;
    if (!isDay) {
      if (band >= 88) return { icon: "bi-clouds", text: "Kapalı / Çok Bulutlu", rainy: false };
      if (band >= 51) return { icon: "bi-clouds", text: "Çok Bulutlu", rainy: false };
      if (band >= 26) return { icon: "bi-cloud-moon", text: "Parçalı Bulutlu", rainy: false };
      if (band >= 13) return { icon: "bi-cloud-moon", text: "Az Bulutlu", rainy: false };
      return { icon: "bi-moon-stars", text: "Açık", rainy: false };
    }

    if (band >= 88) {
      return directSun === true
        ? { icon: "bi-clouds", text: "Çok Bulutlu", rainy: false }
        : { icon: "bi-clouds", text: "Kapalı / Çok Bulutlu", rainy: false };
    }
    if (band >= 51) {
      return directSun === true && band < 75
        ? { icon: "bi-cloud-sun", text: "Güneşli / Parçalı Bulutlu", rainy: false }
        : { icon: "bi-clouds", text: "Çok Bulutlu", rainy: false };
    }
    if (band >= 26) {
      return directSun === true
        ? { icon: "bi-cloud-sun", text: "Güneşli / Parçalı Bulutlu", rainy: false }
        : { icon: "bi-cloud-sun", text: "Parçalı Bulutlu", rainy: false };
    }
    if (band >= 13) {
      return directSun === true
        ? { icon: "bi-cloud-sun", text: "Güneşli / Az Bulutlu", rainy: false }
        : { icon: "bi-cloud-sun", text: "Az Bulutlu", rainy: false };
    }
    return { icon: "bi-sun", text: "Açık", rainy: false };
  }

  function cloudMaskConflictDiagnostics(observation, modelCloud, isDay) {
    if (!observation || observation.kind !== "cloud-mask") {
      return { severe: false, reason: null };
    }

    const hasObserved = hasRealNumber(observation.observedCloud);
    const hasCore = hasRealNumber(modelCloud);
    const hasBest = hasRealNumber(observation.bestMatchCloud);
    const observed = hasObserved ? Number(observation.observedCloud) : null;
    const core = hasCore ? Number(modelCloud) : null;
    const best = hasBest ? Number(observation.bestMatchCloud) : null;
    const hasFallback = hasRealNumber(observation.modelFallbackCloud);
    const fallback = hasFallback ? Number(observation.modelFallbackCloud) : null;
    const ageMinutes = hasRealNumber(observation.ageMinutes) ? Number(observation.ageMinutes) : null;
    const directSun = observation.directSun === true;
    const delta = hasObserved && hasCore ? Math.abs(observed - core) : null;

    // Marmarakoy/Bandirma 19.08.2026 golden case:
    // local WMS raster ~97%, Core 3 ~3%, Best Match ~19%, fresh direct sun=true.
    // One visual-raster estimate must not force a clear sky into partly-cloudy
    // when both independent model views indicate low cloud cover and fresh DNI confirms direct sun.
    const falseCloudyMask = isDay === true && directSun
      && hasObserved && observed >= MASK_CONFLICT_OBSERVED_MIN
      && hasCore && core <= MASK_CONFLICT_CORE_MAX
      && hasBest && best <= MASK_CONFLICT_BEST_MAX
      && delta !== null && delta >= MASK_CONFLICT_DELTA_MIN;

    // v10.7.58: 25.08.2026 08:06 Bandirma/Marmarakoy/Ornekli frozen case.
    // MSG valid-time 07:45 still showed 0-1% cloud while the not-yet-published
    // 08:00 frame later showed 96-97%. A delayed clear raster must not erase a
    // cloudier, time-aligned adaptive Best Match/Core context. This is
    // deliberately asymmetric: a late clear correction is held until a newer
    // frame or independent model agreement arrives, while the raw raster stays
    // visible in diagnostics. It also protects night-time limb cases where one
    // clear categorical mask would otherwise receive 100% weight.
    // v10.8.26: Yaş şartı FES yayın gecikmesine (20 dk) bağlandı ve donmuş/bayat
    // kare tespitleri (frozenFrame, staleFrame, isFrozen) açıkça eklendi.
    const isFrozenOrStale = observation.frozenFrame === true
      || observation.staleFrame === true
      || observation.isFrozen === true;
    const isPastLagThreshold = ageMinutes !== null && ageMinutes >= DELAYED_CLEAR_MASK_MIN_AGE_MINUTES;
    const delayedFalseClearMask = hasObserved
      && observed <= DELAYED_CLEAR_MASK_MAX
      && hasFallback && fallback >= DELAYED_CLEAR_CONTEXT_MIN
      && (isPastLagThreshold || isFrozenOrStale)
      && (fallback - observed) >= DELAYED_CLEAR_CONTEXT_DELTA_MIN;

    /* v10.8.16 — GECE MASKE-MODEL UCURUMU. Gerekcesi icin
     * NIGHT_MASK_CONFLICT_* sabitlerinin ustundeki nota bakiniz.
     * Model tavani, o an elde olan BUTUN bagimsiz model kanallarinin en
     * yuksegidir: hicbiri maskeye yaklasamiyorsa maske tek hakem olamaz.
     * Tek bir kanalin dusuk olmasi yetmez; en YUKSEK kanal bile uzaksa tetiklenir. */
    /* Core cipasi DISINDAKI bagimsiz kanallar. Cipa tek basina "bagimsiz
     * dogrulama" sayilmaz; sayilan sey onu dogrulayan ayri kaynaklardir. */
    const corroboratingChannels = [
      best, fallback,
      observation.bestMatchLowCloud,
      observation.bestMatchMidCloud,
      observation.bestMatchHighCloud,
      ...(Array.isArray(observation.coreModelClouds) ? observation.coreModelClouds : [])
    ].filter(value => hasRealNumber(value)).map(Number);
    const modelCeilingCandidates = hasCore ? [core, ...corroboratingChannels] : corroboratingChannels;
    const modelCeiling = modelCeilingCandidates.length ? Math.max(...modelCeilingCandidates) : null;
    const nightCloudyMaskGulf = isDay !== true
      && hasObserved && observed >= NIGHT_MASK_CONFLICT_OBSERVED_MIN
      && corroboratingChannels.length >= NIGHT_MASK_CONFLICT_MIN_SOURCES
      && modelCeiling !== null
      && modelCeiling <= NIGHT_MASK_CONFLICT_CEILING_MAX
      && (observed - modelCeiling) >= NIGHT_MASK_CONFLICT_GULF_MIN;

    /* v10.8.16: gece ucurumu KARANTINA DEGILDIR — severe bayragina karismaz.
     * Karantina uyduyu tamamen susturur ve sahada bunun gece fazla sert oldugu
     * olculdu. Gece ucurumu ayri bir bayrakla tasinir ve yalniz agirligi kisar. */
    const severe = falseCloudyMask || delayedFalseClearMask;
    const reason = falseCloudyMask
      ? "day-direct-sun-core-best-low-cloud-vs-mask-overcast"
      : delayedFalseClearMask
        ? "delayed-clear-mask-vs-cloudier-model-context"
        : null;

    return {
      severe,
      reason,
      nightMaskGulfDetected: nightCloudyMaskGulf,
      observedCloud: hasObserved ? Math.round(observed) : null,
      modelCloud: hasCore ? Math.round(core) : null,
      bestMatchCloud: hasBest ? Math.round(best) : null,
      modelFallbackCloud: hasFallback ? Math.round(fallback) : null,
      modelCeilingCloud: modelCeiling === null ? null : Math.round(modelCeiling),
      maskModelGulf: modelCeiling === null || !hasObserved ? null : Math.round(observed - modelCeiling),
      ageMinutes: ageMinutes === null ? null : Math.round(ageMinutes),
      deltaCloud: delta === null ? null : Math.round(delta),
      directSun
    };
  }

  function isImportantWeather(condition) {
    if (!condition) return false;
    if (condition.rainy === true) return true;
    return /yağmur|sağanak|çiseleme|yağış|kar|fırtına|gök|sis|rain|shower|drizzle|snow|storm|thunder|fog/i
      .test(String(condition.text || ""));
  }

  function applyObservationToCurrent(current, observation, isDay) {
    if (!current || !observation || observation.usableForCloud !== true) return current;
    const isCloudMask = observation.kind === "cloud-mask";
    // Radiation is a daytime-only diagnostic. A real cloud mask may be used day/night.
    if (!isCloudMask && !isDay) return current;
    const rawModelCloud = hasRealNumber(current.forecastCloudCover)
      ? Number(current.forecastCloudCover)
      : (hasRealNumber(current.cloudCover) ? Number(current.cloudCover) : 50);
    /* KATMAN DUYARLI MODEL TABANI (evrensel)
     * Alçak bulut, tanım gereği toplam bulutun ALT KÜMESİDİR; dolayısıyla
     * `low > total` bir veri tutarsızlığıdır. Ensemble'da kaba bir model
     * (ör. GFS) sınır tabakasını çözemeyip toplamı sıfıra çekerken yüksek
     * çözünürlüklü bir model (ör. ICON) alçak tabakayı doğru yakalayınca bu
     * durum oluşur. Böyle bir tutarsızlıkta toplam EKSİK raporlanmıştır ve
     * yüzeyi gerçekten kaplayan alçak bulut yok sayılamaz.
     *
     * Tutarlı veride (low <= total) bu satır NO-OP'tur; yani etki alanı
     * yalnız tutarsız örneklerdir. */
    const ensembleLowCloud = hasRealNumber(current.cloudLow)
      ? clamp(Number(current.cloudLow), 0, 100)
      : null;
    const observedCloud = Number(observation.observedCloud);
    if (!Number.isFinite(observedCloud)) return current;
    // v10.8.78: yalnız geçerli gözlem yeni karar üretir; geçersiz örnek no-op kalır.
    current = currentWithoutDayClassSource(current);
    observation = withoutDayClassSource(observation);

    /* TEYİTLİ MAKSİMUM ALÇAK BULUT ÇIPASI (v10.7.75)
     *
     * SORUN (Bandırma 04.09.2026, sahada görüldü): ECMWF %7 / GFS %0 alçak
     * bulut derken ICON %44 görüyordu; yer gözlemi 4/8 okta ile ICON'u
     * doğruluyordu. Ensemble ortalaması bunu %10'a düşürüp gökyüzünü "Açık"
     * gösteriyordu — HİÇBİR MODELİN İNANMADIĞI bir sayı.
     *
     * FİZİK: alçak tabaka bulutu kaba küresel modellerin sınır tabakası
     * çözünürlüğünün altında kalır. Böyle bir modelin "%0"ı "bulut yok"
     * değil, "göremedim" demektir. Kanıtın yokluğu, yokluğun kanıtı değildir;
     * bu yüzden ortalama almak DOĞRU BİLGİYİ SİLER.
     *
     * FAKAT tek bir modelin alçak bulut gürültüsü de gökyüzünü tek başına
     * bulutlandıramaz. Bu yüzden maksimuma geçiş TEYİT ŞARTINA bağlıdır:
     *   · bağımsız uydu gözlemi kendisi >= %20 bulut görüyorsa, VEYA
     *   · en az İKİ Core modeli belirgin alçak bulut bildiriyorsa.
     * Teyit yoksa eski ensemble ortalaması aynen kullanılır (davranış değişmez).
     *
     * Kural konumdan bağımsızdır ve yalnız YUKARI yönlüdür; hiçbir koşulda
     * mevcut bulutu azaltmaz.
     */
    const coreLowClouds = (Array.isArray(observation.coreModelClouds) ? observation.coreModelClouds : [])
      .map(item => (item && hasRealNumber(item.lowCloud) ? clamp(Number(item.lowCloud), 0, 100) : null))
      .filter(value => value !== null);
    const maxCoreLowCloud = coreLowClouds.length ? Math.max(...coreLowClouds) : null;
    const lowCloudVoters = coreLowClouds.filter(value => value >= MEANINGFUL_MODEL_CLOUD_MIN).length;
    const satelliteSupportsCloud = observedCloud >= MEANINGFUL_MODEL_CLOUD_MIN;
    /* ÜÇÜNCÜ TEYİT YOLU: DOYUMA YAKINLIK (v10.7.80)
     *
     * SAHA VAKASI (Bandırma, 05.09.2026 06:19 TSİ): gökyüzü belirgin parçalı
     * bulutluyken uygulama "Açık %0" gösterdi. ICON alçak bulutu %40 dedi,
     * ECMWF %6, GFS %0, uydu maskesi %1. v10.7.78 teyit kuralı doğru çalıştı
     * ama kanıt bulamadı: uydu teyidi yok, ikinci model yok.
     *
     * ANCAK O GÜN UYDUNUN "AÇIK"I BİLGİSİZDİ — ölçüldü: aynı saatte maske
     * LTFM'de %0 derken METAR `SCT015`, LTFJ'de %0 derken `PRFG` (SİS)
     * bildiriyordu. Bu rejimde maske "açık" derken %37 yanılıyor (küresel
     * METAR turu, 04.09.2026 raporu §5.1c). Yani teyit yükünün tamamı
     * "iki model anlaşsın" şartına biniyor ve tek yüksek çözünürlüklü model
     * haklıyken susturuluyor.
     *
     * FİZİK: tek modelin alçak bulutu, atmosfer doyuma yakınken artık
     * "teyitsiz gürültü" değildir — termodinamik durum onu DESTEKLER.
     * Radyatif soğumayla çiy noktası açıklığı daraldığında denizel stratus
     * fiziksel olarak beklenen sonuçtur.
     *
     * ÖLÇÜLDÜ (2899 METAR, 24 istasyon, 4 kıta — bağıl nem Magnus ile
     * T/Td'den türetildi):
     *   nem >= %80 : alçak bulut VAR oranı %68  (n=933)
     *   nem <  %80 : alçak bulut VAR oranı %35  (n=1966)
     *   ayırma gücü 33 puan — sınanan eşikler içinde en temiz ayrım.
     * İki zıt saha vakası da bu eşikle ayrışıyor:
     *   04.09 22:00 gökyüzü AÇIK  -> nem %73, ICON %32  (teyit YOK, doğru)
     *   05.09 06:00 gökyüzü BULUT -> nem %82, ICON %38  (teyit VAR, doğru)
     *
     * SAATTEN BAĞIMSIZDIR — v10.7.80'in ilk hali bunu geceye kapatmıştı ve
     * SAHADA DÜŞTÜ: güneş doğar doğmaz (05.09 ~06:40 TSİ) koruma kapandı,
     * kullanıcı gündüz bakarken gökyüzü hâlâ parçalı bulutluyken uygulama
     * yine "Açık" gösterdi. Gece kapısının dayanağı koddaki "gündüz uydu
     * görünür kanalla alçak tabakayı görür" varsayımıydı; ölçüm bunu
     * çürütüyor — maske "açık" derken GÜNDÜZ %48, gece %28 yanılıyor,
     * yani gündüz DAHA kötü (rapor §5.1c).
     *
     * Eşik gündüz de doğrulandı (aynı 2899 METAR, güneş yüksekliğine göre):
     *   gündüz  nem>=%80 -> alçak bulut %84 (n=243)  · nem<%80 -> %44
     *   gece    nem>=%80 -> alçak bulut %62 (n=690)  · nem<%80 -> %23
     * Ayırma gücü gündüz 40 puan, gece 39 puan — gündüz en az gece kadar
     * güvenilir. Bu yüzden `isDay` şartı KALDIRILDI.
     *
     * Gündüzün kendi `daytimeTwoSourceCloud` yolu AYNEN durur; bu yol ona
     * alternatif bir teyit kaynağıdır, onun yerine geçmez.
     * Yeni bulut UYDURULMAZ: yükseltilen değer yine bir MODEL çıktısıdır ve
     * nem tek başına yetmez — bir modelin belirgin alçak bulut demesi şarttır. */
    /* MEDYAN — maksimum DEĞİL. İlk hali maksimum alıyordu ve kapı fiilen
     * hep açık kalıyordu: en nemli tek model tüm kararı taşıyordu, düşük
     * nemli "açık gökyüzü" vakası bile teyitli sayılıyordu (kendi testinde
     * yakalandı). Bulut alanının aksine BAĞIL NEM modellerin üzerinde büyük
     * ölçüde anlaştığı bir alandır; doğru özet istatistik ortadaki değerdir,
     * uç değer değil. METAR doğrulaması da tek bir istasyon değeriyle
     * yapıldı — onun karşılığı medyandır, maksimum değil. */
    const coreHumidities = (Array.isArray(observation.coreModelClouds) ? observation.coreModelClouds : [])
      .map(item => (item && hasRealNumber(item.humidity) ? clamp(Number(item.humidity), 0, 100) : null))
      .filter(value => value !== null)
      .sort((a, b) => a - b);
    const medianCoreHumidity = coreHumidities.length
      ? (coreHumidities.length % 2
        ? coreHumidities[(coreHumidities.length - 1) / 2]
        : (coreHumidities[coreHumidities.length / 2 - 1] + coreHumidities[coreHumidities.length / 2]) / 2)
      : null;
    const nearSaturationSupport = medianCoreHumidity !== null
      && medianCoreHumidity >= NEAR_SATURATION_HUMIDITY_MIN;

    /* YÜKSEK ÇÖZÜNÜRLÜKLÜ MODELİN TEK BAŞINA TEYİDİ (v10.7.83)
     *
     * v10.7.82'de nem yolu sahaya çıktı ve ölçüldü: TAM tetiklendiği durumda
     * (tek model >=%20, voters<2) nemin katkısı çok zayıf —
     *   taban oran %39 · nem>=%80 ile %46 · sadece 7 puan.
     * Önceki %68'lik ölçüm TÜM vakaları kapsıyordu ve birden çok modelin
     * anlaştığı kolay vakalar oranı şişirmişti.
     *
     * Aynı veride çok daha güçlü bir ayrım var — MODEL KİMLİĞİ (n=2899):
     *   hiçbiri bulut demiyor        n=877   gerçekten bulut  %7
     *   ECMWF tek başına             n= 47                    %21
     *   GFS   tek başına             n=101                    %22
     *   ICON  tek başına             n=633                    %44
     *   en az iki model              n=1241                   %76
     * ICON tek başına, diğer ikisinin tek başınasının İKİ KATI bilgi taşır;
     * ve değeri yükseldikçe güçlenir:
     *   ICON>=20 %44 · ICON>=35 %50 · **ICON>=50 %60 (n=255)**
     *
     * Bu bir "ICON kayırma" değil, ölçülmüş çözünürlük farkının sonucudur:
     * ICON Core 3 içinde her yerde en yüksek çözünürlüklü üyedir
     * (ICON-D2 2.2 km / ICON-EU 6.5 km / ICON global ~11 km; IFS 0.25° ~25 km,
     * GFS ~13-25 km) ve sınır tabakası bulutunu çözebilen tek üyedir.
     * Eşik %50, ölçülen isabet eğrisinin (%44 -> %50 -> %60) kırılma
     * noktasıdır; koordinattan ve bölgeden bağımsızdır. */
    const highResLowCloud = (Array.isArray(observation.coreModelClouds) ? observation.coreModelClouds : [])
      .filter(item => item && String(item.key).toLowerCase() === "icon")
      .map(item => (hasRealNumber(item.lowCloud) ? clamp(Number(item.lowCloud), 0, 100) : null))
      .find(value => value !== null);
    const highResSoloSupport = hasRealNumber(highResLowCloud)
      && Number(highResLowCloud) >= HIGH_RES_SOLO_LOW_CLOUD_MIN;

    const lowCloudCorroborated = maxCoreLowCloud !== null
      && maxCoreLowCloud >= MEANINGFUL_MODEL_CLOUD_MIN
      && (satelliteSupportsCloud || lowCloudVoters >= 2
        || highResSoloSupport || nearSaturationSupport);
    const modelLowCloud = lowCloudCorroborated
      ? Math.max(maxCoreLowCloud, ensembleLowCloud === null ? 0 : ensembleLowCloud)
      : ensembleLowCloud;
    const layerAwareBaseCloud = modelLowCloud === null
      ? rawModelCloud
      : Math.max(rawModelCloud, modelLowCloud);

    const requestedWeight = hasRealNumber(observation.satelliteWeight)
      ? Number(observation.satelliteWeight)
      : null;
    const viewQuality = hasRealNumber(observation.viewQuality)
      ? clamp(Number(observation.viewQuality), 0.25, 1)
      : 1;
    const satelliteWeight = isCloudMask
      ? clamp((requestedWeight === null ? (isDay ? DAY_CLOUD_MASK_WEIGHT : 1) : requestedWeight) * viewQuality, 0, 1)
      : clamp(requestedWeight === null ? (observation.transition ? 0.75 : 0.90) : requestedWeight, 0, 1);

    /* v10.8.36/v10.8.37 — IŞINIM TANISININ MODEL-AÇIK ÇELİŞKİSİ.
     *
     * Işınım yolu, berrak gökyüzü indeksindeki KÜÇÜK bir açığı Kasten & Czeplak
     * ters dönüşümüyle şişirir: küçük bir eksik, küp-kök benzeri yükseltmeyle
     * orta banda taşınır. Ölçüldü ki gerçek orta-bant bulut ile ürünün kendi
     * sistematik sapması aynı indeks aralığında buluşur; yani modeller açık
     * derken orta bantta bulut iddia eden tanı, KENDİ sapmasından ayırt
     * edilemez. Bu yüzden böyle bir iddia tek başına sınıfı çeviremez.
     *
     * Ayırt edici ölçüm (tahmin değil): aynı indeks platosu, modellerin de
     * aynı bandı desteklediği saatlerde de görüldü ve orada sonuç doğruydu —
     * yani kusur "tanı yanlış" değil, "tanının modellerle ÇELİŞTİĞİ orta
     * bantta tek hakem olması".
     *
     * Susdurma DEĞİL kısıtlamadır; tanı yönünü korur, ağırlığı kısılır.
     * KAPSAM: yalnız ışınım yolu (maske değil), overcast altındaki iki tanı bandı.
     *
     * v10.8.37: 8 istasyon / 4 mevsim / 4465 eşleşmede gerçek v36 koşulu
     * (model çıpası <=13) ayrıca ölçüldü. 61-87 aralığındaki 19 örneğin tamamı
     * METAR açık/FEW idi (5 istasyon, 9 istasyon-gün; 12 örnekte DNI>=120),
     * BKN/OVC sıfırdı. Eski 60 sınırı hiçbir kanonik bandın sınırı değildi ve
     * 60->61'de %12->%55 karar uçurumu üretiyordu. Üst sınır bu nedenle
     * mostly-cloudy bandının kanonik üst sınırı 87'ye bağlandı. 88+ için bu
     * koşulda örnek yoktur; overcast bandı ölçümsüz biçimde susturulmaz. */
    const radiationMiddleBandAgainstClear =
      !isCloudMask
      && hasRealNumber(observedCloud)
      && Number(observedCloud) >= 26
      && Number(observedCloud) <= CLOUD_DISPLAY_BAND_BOUNDS["mostly-cloudy"][1]
      && hasRealNumber(layerAwareBaseCloud)
      && Number(layerAwareBaseCloud) <= 13;

    /* UYDUDAN NEGATİF KANIT ÜRETME SINIRI (evrensel kural)
     *
     * Bir bulut maskesinin "açık" sonucu, ancak DOĞRUDAN GÜNEŞ ÖLÇÜMÜ ile
     * teyit edildiğinde güvenilir bir NEGATİF gökyüzü kanıtıdır. Güneş
     * kanıtı yokken (gece, şafak, ya da DNI ölçülemeyen gündüz) maske alçak
     * tabakaya kördür (bkz. WEAK_CLEAR_MASK_MAX yorumu) ve bu körlük
     * model tarafındaki belirgin bulutu AŞAĞI EZEMEZ.
     *
     * Kural konumdan bağımsızdır: şehir adı, koordinat aralığı veya bölge
     * istisnası YOKTUR. Yalnız üç fiziksel girdi vardır — maskenin açıklık
     * iddiası, doğrudan güneş kanıtının varlığı ve modelin bulut sinyali.
     *
     * Bu kural yalnız uydunun AŞAĞI yönlü etkisini kaldırır; asla bulut
     * UYDURMAZ — kullanılan her değer bir MODEL çıktısıdır.
     */
    /* KAPSAM: körlük YALNIZ ALÇAK BULUTA özgüdür.
     *
     * Gece IR maskesi orta/yüksek bulutu güvenilir biçimde GÖRÜR — bulut tepesi
     * yüzeyden belirgin şekilde soğuktur. Kör kaldığı tek sınıf, tepe sıcaklığı
     * yüzeye yakın olan alçak tabakadır. Bu yüzden koruma yalnız ALÇAK BULUT
     * kanıtıyla tetiklenir; toplam bulutlulukla tetiklenmez.
     *
     * Aksi halde taze bir gece maskesi, tek bir modelin toplam bulut değeriyle
     * susturulurdu — v10.7.63'ün "taze doğrudan gözlem güçsüz bırakılamaz"
     * sözleşmesi tam olarak bunu yasaklar ve o sözleşme fiziksel olarak da
     * haklıdır.
     *
     * v10.7.78 — GECE TEYİTSİZ ALÇAK BULUT KORUMASI:
     * Gündüz güneş varken (directSun: true) uydu görünür ışık kanalıyla alçak
     * bulutu da görür; bu yüzden uydunun "açık" iddiasını bastırmak için çift
     * kaynak mutabakatı (daytimeTwoSourceCloud) aranır.
     * Gece ise uydu alçak tabakaya kördür; ANCAK modeller de gece sınır
     * tabakası nemini abartıp tek başına hayalet stratus/sis üretebilir.
     * Çoklu Core modeli varken tek modelin teyitsiz alçak bulut tahmini
     * (!lowCloudCorroborated) ne uydunun açıklığını ezebilir ne de diğer modelleri
     * susturabilir. Teyit yoksa çıpa ensemble seviyesinde kalır; en az 2 model
     * (lowCloudVoters >= 2) veya uydu teyidi varsa alçak bulut korunur. */
    const coreHasMultipleLowCloudSources = coreLowClouds.length >= 2;
    const lowCloudEvidence = (coreHasMultipleLowCloudSources && !lowCloudCorroborated)
      ? [modelLowCloud].filter(value => hasRealNumber(value)).map(Number)
      : [modelLowCloud, observation.bestMatchLowCloud].filter(value => hasRealNumber(value)).map(Number);
    const meaningfulLowCloud = lowCloudEvidence.some(value => value >= MEANINGFUL_MODEL_CLOUD_MIN);
    const positiveSunEvidence = observation.directSun === true;

    /* İKİ BAĞIMSIZ TETİKLEYİCİ — ikisi de "maske açık diyor ama güvenilemez"
     * durumunu tarif eder, fakat farklı fiziksel gerekçelerle:
     *
     * (1) ALÇAK BULUT KÖRLÜĞÜ (yeni, gece/şafak dahil her saat):
     *     Alçak tabaka kanıtı varken maske ona zaten kördür. Tek kanıt yeter,
     *     çünkü körlük maskenin kendi sınırıdır — modelin gücüyle ilgili değil.
     *
     * (2) GÜNDÜZ İKİ KAYNAK MUTABAKATI (mevcut koruma, korunuyor):
     *     Gündüz maske alçak tabakayı görebilir; bu yüzden onu susturmak için
     *     İKİ BAĞIMSIZ model kaynağının (ensemble toplamı VE Best Match)
     *     birlikte bulut demesi aranır. Tek bir modelin toplam bulutu taze bir
     *     gözlemi güçsüz bırakamaz (v10.7.63 sözleşmesi). */
    const bestMatchMeaningfulCloud = [
      observation.bestMatchCloud,
      observation.bestMatchLowCloud
    ].some(value => hasRealNumber(value) && Number(value) >= MEANINGFUL_MODEL_CLOUD_MIN);
    /* v10.8.17 — ÇOKLU MODEL MUTABAKATI (evrensel / her saat):
     * Gündüz olduğu gibi gece ve alacakaranlıkta da, doğrudan güneş kanıtı
     * yokken (!positiveSunEvidence), en az iki bağımsız model kaynağı
     * (ensemble toplamı ve Best Match) belirgin bulut bildiriyorsa uydunun
     * kör "açık" maskesi bu mutabakatı silemez. Saha vakasında
     * (maske %0 derken METAR SCT100) bu körlükten kaynaklanıyordu. */
    /* v10.8.17 duzeltmesi: esik MEANINGFUL_MODEL_CLOUD_MIN (20) yerine CONSENSUS_CLOUD_MIN
     * (35). Gerekce ve Lizbon CAVOK saha vakasi icin sabitin ustundeki nota
     * bakiniz. GUNDUZ yolu ayrica korunur: gunduz uydu gorunur kanala da
     * sahiptir, bu yuzden orada eski iki-kaynak sarti aynen surer. */
    const consensusCloudEvidence = layerAwareBaseCloud >= CONSENSUS_CLOUD_MIN
      && bestMatchMeaningfulCloud;
    const multiSourceCloudConsensus = isDay === true
      ? (layerAwareBaseCloud >= MEANINGFUL_MODEL_CLOUD_MIN && bestMatchMeaningfulCloud)
      : consensusCloudEvidence;
    const daytimeTwoSourceCloud = multiSourceCloudConsensus;

    /* v10.8.26: GÜNDÜZ VE GECE MODEL KONSENSÜSÜ AYRIMI
     *
     * (1) weakClearAgainstCloudyModels:
     *     - Gündüz güneş doğrulanmamışken (!positiveSunEvidence) modeller mutabakatla
     *       bulutlu diyorsa (gündüz emniyet kemeri), veya
     *     - Gece/gündüz modellerde gerçek alçak bulut kanıtı varsa (meaningfulLowCloud),
     *     uydunun zayıf açık iddiası tamamen susturulur (ağırlık 0).
     *
     * (2) consensusClearSuppression:
     *     Gece vakti (isDay !== true), alçak bulut kanıtı olmaksızın modeller sadece
     *     toplam bulutta yüksek konsensüs gösteriyorsa (gece vakası),
     *     modeller gece birlikte yanılmış olabilir. Uydu tamamen susturulamaz (ağırlık 0
     *     yapılamaz); DELAYED_CLEAR_MASK_MAX_WEIGHT (0.30) ile ağırlığı kısıtlanır,
     *     böylece uydunun açık tespiti modelin yüksek bulutunu frenler.
     */
    const weakClearAgainstCloudyModels = isCloudMask
      && observedCloud <= WEAK_CLEAR_MASK_MAX
      && !positiveSunEvidence
      && (meaningfulLowCloud || daytimeTwoSourceCloud);

    const widerSceneClear = hasRealNumber(observation.cloudPct)
      ? Number(observation.cloudPct) <= DELAYED_CLEAR_MASK_MAX
      : true;

    const consensusClearSuppression = isDay !== true
      && isCloudMask
      && observedCloud <= WEAK_CLEAR_MASK_MAX
      && !meaningfulLowCloud
      && !widerSceneClear
      && consensusCloudEvidence;

    /* v10.8.16 — GECE MASKE-MODEL UCURUMU: agirlik kisitlamasi.
     * `weakClearAgainstCloudyModels` maskenin ACIK iddiasini susturur (mevcut,
     * degismedi). Bu satir ise simetrigini kurar: maskenin AŞIRI BULUTLU
     * iddiasi da, gece ve hicbir model kanali yaklasamiyorken, tek hakem
     * olamaz. Susturma degil kisitlamadir; uydu hala yukari cekebilir. */
    const nightGulfLimited = isCloudMask
      && cloudMaskConflictDiagnostics(observation, layerAwareBaseCloud, isDay).nightMaskGulfDetected === true;
    const effectiveSatelliteWeight = weakClearAgainstCloudyModels
      ? 0
      : (consensusClearSuppression
          ? Math.min(satelliteWeight, DELAYED_CLEAR_MASK_MAX_WEIGHT)
          : (nightGulfLimited
              ? Math.min(satelliteWeight, NIGHT_MASK_GULF_MAX_WEIGHT)
              : (radiationMiddleBandAgainstClear
                  ? Math.min(satelliteWeight, RADIATION_MIDDLE_BAND_MAX_WEIGHT)
                  : satelliteWeight)));

    /* KANIT SİMETRİSİ: uyduyu SUSTURAN kanıt, yerine KONULAN değere de
     * yansımalıdır.
     *
     * Aksi halde şu tutarsızlık oluşur (sahada ölçüldü): maske
     * `bestMatchLowCloud = %28` yüzünden susturulur, ama sonuç kaba modellerin
     * düşürdüğü `%11` çıpasında kalır ve ekranda hâlâ "Açık" yazar. Yani
     * susturma gerekçesi ile gösterilen sayı birbirini tutmaz.
     *
     * Bu yüzden koruma devredeyken çıpa, korumayı tetikleyen kanıt kümesinin
     * EN GÜÇLÜ üyesine yükseltilir. Koruma devrede değilse hiçbir şey değişmez.
     * Yükseltme `modelBand`/`delta`/`confirmOnly` hesaplanmadan ÖNCE yapılmak
     * zorundadır; aksi halde `confirmOnly` kısa devresi çıpayı geri çeker. */
    const modelCloud = weakClearAgainstCloudyModels && lowCloudEvidence.length
      ? Math.max(layerAwareBaseCloud, ...lowCloudEvidence)
      : layerAwareBaseCloud;
    const layerAwareModelAnchorApplied = modelCloud !== rawModelCloud;

    const modelBand = cloudBandKey(modelCloud);
    const observedBand = cloudBandKey(observedCloud);
    const delta = Math.abs(observedCloud - modelCloud);
    const conflict = cloudMaskConflictDiagnostics(observation, modelCloud, isDay);

    /* v10.7.50: Severe daytime contradiction quarantine. This does NOT declare
     * the satellite product wrong globally; it only refuses to let one extreme
     * WMS-raster estimate change the Now sky class when fresh direct sunlight,
     * Core 3 and Best Match independently support low cloud cover.
     *
     * v10.8.16 NOTU: gece asiri celiskisi BU DALA GIRMEZ. Karantina uyduyu
     * tamamen susturur; sahada olculdu ki gece bu fazla serttir (Delhi VIDP,
     * METAR BKN090 + CB + TSRA iken bulut %9'a dusuyordu). Gece celiskisi
     * bunun yerine yalniz AGIRLIGI kisar; bkz. nightMaskGulfDetected. */
    if (conflict.severe && conflict.reason === "day-direct-sun-core-best-low-cloud-vs-mask-overcast") {
      const effectiveCloud = Math.round(modelCloud);
      const weatherPriorityPreserved = isImportantWeather(current.condition);
      const cloudObservation = {
        ...observation,
        modelCloud: effectiveCloud,
        effectiveCloud,
        requestedSatelliteWeight: satelliteWeight,
        satelliteWeight: 0,
        modelBand,
        observedBand,
        effectiveBand: modelBand,
        deltaCloud: Math.round(delta),
        confirmOnly: false,
        adjustmentApplied: false,
        classificationChanged: false,
        weatherPriorityPreserved,
        conflictQuarantined: true,
        conflictReason: conflict.reason,
        confidence: "low"
      };
      return {
        ...current,
        currentCloudObservation: cloudObservation,
        condition: {
          ...current.condition,
          cloudReality: effectiveCloud,
          currentCloudObservation: cloudObservation
        }
      };
    }

    if (conflict.severe && conflict.reason === "delayed-clear-mask-vs-cloudier-model-context"
        && isDay === true && observation.directSun === true
        && hasRealNumber(observation.cloudPct)) {
      // v10.7.60: A delayed clear local mask is directionally ambiguous. The
      // same pixels can mean either "clouds have just arrived" (Bandirma
      // 25.08) or "a local clear window remains" (Trabzon 26.08). Direct sun
      // proves that a full model takeover can also be wrong. In this daytime
      // state, keep the existing partly-cloudy safety floor, use the wider
      // ~9 km satellite scene as spatial context, and never let that context
      // exceed the cloudier time-aligned model fallback. This is a bounded
      // uncertainty decision, not a claim that the transition direction is
      // observable before the next satellite frame arrives.
      const spatialContextCloud = Math.round(clamp(Number(observation.cloudPct), 0, 100));
      const modelContextCeilingCloud = Math.round(clamp(Number(conflict.modelFallbackCloud), 0, 100));
      const effectiveCloud = Math.round(clamp(
        Math.max(DELAYED_CLEAR_CONTEXT_MIN, Math.min(spatialContextCloud, modelContextCeilingCloud)),
        0,
        100
      ));
      const effectiveBand = cloudBandKey(effectiveCloud);
      const weatherPriorityPreserved = isImportantWeather(current.condition);
      /* v10.8.76: sinif katman duyarli; gecis tabani sinifta da korunur (yardimcida). */
      const skyClassCloud = delayedClearDaySkyClassCloud(observation, current, effectiveCloud, lowCloudCorroborated);
      const sky = currentSkyCondition(effectiveCloud, true, true, skyClassCloud);
      const cloudObservation = {
        ...observation,
        modelCloud: Math.round(modelCloud),
        effectiveCloud,
        requestedSatelliteWeight: satelliteWeight,
        satelliteWeight: 0,
        modelBand,
        observedBand,
        effectiveBand,
        skyClassCloud,
        skyClassBand: cloudBandKey(skyClassCloud),
        deltaCloud: Math.round(delta),
        confirmOnly: false,
        adjustmentApplied: effectiveCloud !== Math.round(modelCloud),
        classificationChanged: effectiveBand !== modelBand,
        weatherPriorityPreserved,
        conflictArbitrated: true,
        conflictArbitrationMode: "day-spatial-context-bounded",
        conflictQuarantined: false,
        conflictFallbackApplied: false,
        conflictReason: "delayed-clear-transition-uncertainty",
        detectedConflictReason: conflict.reason,
        spatialContextCloud,
        transitionFloorCloud: DELAYED_CLEAR_CONTEXT_MIN,
        modelContextCeilingCloud,
        confidence: "low"
      };
      return {
        ...current,
        cloudCover: effectiveCloud,
        currentCloudObservation: cloudObservation,
        condition: weatherPriorityPreserved
          ? {
              ...current.condition,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
          : {
              ...current.condition,
              ...sky,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
      };
    }

    /* v10.9.20 — ISINIM YOLUNDA ACIK IDDIASI: maskeyle AYNI sinirli karar.
     *
     * Saha (Ornekli/Bandirma 11.11.2026): ayni dakikada maske yolu gecikmis acik
     * kuralina girip %26 Gunesli / Parcali Bulutlu (guven dusuk) verirken,
     * EUMETSAT 5 sn icinde gelmeyince devreye giren isinim yolu ayni gokyuzunu
     * %0 tanisi x 0,90 agirlikla %7 Acik (guven yuksek) gosterdi. Isinimin 10:50
     * ornegi acikti; kendi 11:10 ornegi %50 bulut gordu ve fotograf altokumulus
     * gosteriyordu. Yani bulut gelmisti; gecikmis acik ornek tek hakem olmustu.
     *
     * Isinim tanisi (GHI / acik gokyuzu GHI) gunes dogrultusunun gecirgenligidir,
     * kaplama olcmez: gunes bir bosluktan ya da ince buluttan parlarken orani 1e
     * ulasir. Bu yuzden isinimin ACIK iddiasi maskenin gecikmis acik iddiasindan
     * daha zayif bir negatif kanittir; yasindan bagimsiz olarak ayni yon
     * belirsizligini tasir. Yeni esik YOK: kosullar maskenin gecikmis acik
     * kuraliyla ayni sabitlerdir (DELAYED_CLEAR_MASK_MAX, DELAYED_CLEAR_CONTEXT_MIN,
     * DELAYED_CLEAR_CONTEXT_DELTA_MIN) ve karar ayni sinirli karardir. Isinimin
     * genis uydu sahnesi olmadigindan uzamsal baglam yerine kendi degeri girer.
     *
     * Model baglami: maske kuralinin model yedegi YA DA iki bagimsiz model
     * gorusunun (Core 3 katman duyarli capasi ve Best Match) KUCUGU; hangisi
     * buyukse. Yedek, Best Match bir Core ailesini yankilarsa ya da iki Core
     * modeli ayni az bulutlu bantta toplanirsa %26 altina inebilir; iki gorusun
     * birlikte en az gecis tabaninda olmasi ise yedekten bagimsiz bir kanittir
     * (12:06 sahasi: Core 3 %54, Best Match %31, isinim %0, sonuc %5 Acik).
     * Sonuc hicbir zaman bu baglami asmaz; bulut uydurulmaz (v10.8.18 dersi).
     * Dogrudan gunes varsa maskenin sinirli dali gibi gecis tabani; yoksa
     * maskenin gunessiz dali gibi model baglami. Isinimin bulut gordugu
     * durumlar (acik bant ustu) bu daldan gecmez. */
    const radiationFallbackContext = hasRealNumber(observation.modelFallbackCloud)
      ? clamp(Number(observation.modelFallbackCloud), 0, 100)
      : null;
    const radiationTwoViewContext = hasRealNumber(observation.bestMatchCloud)
      ? Math.min(clamp(Number(layerAwareBaseCloud), 0, 100), clamp(Number(observation.bestMatchCloud), 0, 100))
      : null;
    const radiationModelContext = [radiationFallbackContext, radiationTwoViewContext]
      .filter(value => value !== null)
      .reduce((max, value) => Math.max(max, value), -1);
    const radiationClearAgainstCloudierModels = !isCloudMask && isDay === true
      && observedCloud <= DELAYED_CLEAR_MASK_MAX
      && radiationModelContext >= DELAYED_CLEAR_CONTEXT_MIN
      && (radiationModelContext - observedCloud) >= DELAYED_CLEAR_CONTEXT_DELTA_MIN;
    if (radiationClearAgainstCloudierModels) {
      const radiationDirectSun = observation.directSun === true;
      const modelContextCeilingCloud = Math.round(radiationModelContext);
      const effectiveCloud = Math.round(clamp(
        radiationDirectSun
          ? Math.max(DELAYED_CLEAR_CONTEXT_MIN, Math.min(observedCloud, modelContextCeilingCloud))
          : modelContextCeilingCloud,
        0,
        100
      ));
      const effectiveBand = cloudBandKey(effectiveCloud);
      const weatherPriorityPreserved = isImportantWeather(current.condition);
      const skyClassCloud = delayedClearDaySkyClassCloud(observation, current, effectiveCloud, lowCloudCorroborated);
      const sky = currentSkyCondition(effectiveCloud, true, radiationDirectSun, skyClassCloud);
      const cloudObservation = {
        ...observation,
        modelCloud: Math.round(modelCloud),
        effectiveCloud,
        requestedSatelliteWeight: satelliteWeight,
        satelliteWeight: 0,
        modelBand,
        observedBand,
        effectiveBand,
        skyClassCloud,
        skyClassBand: cloudBandKey(skyClassCloud),
        deltaCloud: Math.round(delta),
        confirmOnly: false,
        adjustmentApplied: effectiveCloud !== Math.round(modelCloud),
        classificationChanged: effectiveBand !== modelBand,
        weatherPriorityPreserved,
        conflictArbitrated: true,
        conflictQuarantined: false,
        conflictFallbackApplied: false,
        conflictReason: "delayed-clear-transition-uncertainty",
        transitionFloorCloud: radiationDirectSun ? DELAYED_CLEAR_CONTEXT_MIN : null,
        modelContextCeilingCloud,
        confidence: "low"
      };
      return {
        ...current,
        cloudCover: effectiveCloud,
        currentCloudObservation: cloudObservation,
        condition: weatherPriorityPreserved
          ? {
              ...current.condition,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
          : {
              ...current.condition,
              ...sky,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
      };
    }

    if (conflict.severe && conflict.reason === "delayed-clear-mask-vs-cloudier-model-context") {
      const viewQuality = hasRealNumber(observation.viewQuality) ? Number(observation.viewQuality) : 1;
      const isLimbOrLowQuality = viewQuality < 0.50;

      // Gece veya doğrudan güneş yokken limb / düşük görüş kalitesi vakalarında
      // (örn. Reykjavik viewQuality=0.37) model fallback karantinası korunur.
      if (isLimbOrLowQuality || (isDay === true && (observation.directSun !== true || !hasRealNumber(observation.cloudPct)))) {
        const effectiveCloud = Math.round(clamp(Number(conflict.modelFallbackCloud), 0, 100));
        const effectiveBand = cloudBandKey(effectiveCloud);
        const weatherPriorityPreserved = isImportantWeather(current.condition);
        /* v10.8.76: yalniz GUNDUZ katman duyarli sinif (Ovaakca). Gece bu dal
         * (limb / dusuk gorus kalitesi) eski cagriyla BIREBIR kalir. */
        const daySkyClassCloud = isDay === true
          ? delayedClearDaySkyClassCloud(observation, current, effectiveCloud, lowCloudCorroborated)
          : null;
        const sky = isDay === true
          ? currentSkyCondition(effectiveCloud, isDay, observation.directSun, daySkyClassCloud)
          : currentSkyCondition(effectiveCloud, isDay, isDay ? observation.directSun : null);
        const cloudObservation = {
          ...observation,
          modelCloud: Math.round(modelCloud),
          effectiveCloud,
          requestedSatelliteWeight: satelliteWeight,
          satelliteWeight: 0,
          modelBand,
          observedBand,
          effectiveBand,
          ...(isDay === true ? { skyClassCloud: daySkyClassCloud, skyClassBand: cloudBandKey(daySkyClassCloud) } : {}),
          deltaCloud: Math.round(delta),
          confirmOnly: false,
          adjustmentApplied: effectiveCloud !== Math.round(modelCloud),
          classificationChanged: effectiveBand !== modelBand,
          weatherPriorityPreserved,
          conflictQuarantined: true,
          conflictFallbackApplied: true,
          conflictReason: conflict.reason,
          confidence: "low"
        };
        return {
          ...current,
          cloudCover: effectiveCloud,
          currentCloudObservation: cloudObservation,
          condition: weatherPriorityPreserved
            ? {
                ...current.condition,
                cloudReality: effectiveCloud,
                currentCloudObservation: cloudObservation
              }
            : {
                ...current.condition,
                ...sky,
                cloudReality: effectiveCloud,
                currentCloudObservation: cloudObservation
              }
        };
      }

      // v10.8.26: viewQuality >= 0.50 durumunda (Bandırma, Akdeniz vb.) uydu tamamen
      // karantinaya alınamaz (satelliteWeight=0 yapılamaz). Karar model çıpasına %100
      // teslim edilmez; DELAYED_CLEAR_MASK_MAX_WEIGHT (0.30) kısıtlı ağırlığı ve
      // uzamsal bağlam ile dengeli arbitraj yapılır.
      const modelFallbackCloud = Math.round(clamp(Number(conflict.modelFallbackCloud), 0, 100));
      const spatialContextCloud = hasRealNumber(observation.cloudPct)
        ? Math.round(clamp(Number(observation.cloudPct), 0, 100))
        : null;
      const effectiveSatWeight = Math.min(satelliteWeight, DELAYED_CLEAR_MASK_MAX_WEIGHT);
      const widerSceneClear = spatialContextCloud === null || spatialContextCloud <= DELAYED_CLEAR_MASK_MAX;
      const isConfirmedWideClear = observedCloud <= DELAYED_CLEAR_MASK_MAX
        && widerSceneClear
        && (!meaningfulLowCloud);
      const refObserved = spatialContextCloud !== null
        ? Math.min(observedCloud, spatialContextCloud)
        : observedCloud;
      const blendedCloud = Math.round(clamp(
        refObserved * effectiveSatWeight + modelFallbackCloud * (1 - effectiveSatWeight),
        0,
        100
      ));
      /* v10.8.35 — KÖRLÜK GEREKÇESİYLE YERİNE KONAN DEĞER AYNI BÜYÜKLÜK OLMALI.
       *
       * SAHA VAKASI (Bandırma, 20.09.2026 21:09 UTC; CANLI v10.8.31 = TEST v10.8.34,
       * yani bu v34'un getirdiği değil ORTAK bir kusur): maintainer "Bandırma parçalı
       * bulutlu" dedi. Bağımsız referanslar: Samsung/weather.com "Parçalı Bulutlu",
       * EUMETSAT maske %1 (açık), MGM merkez "AB", MGM Havalimanı CB 5/8.
       * Uygulama %67 "Çok Bulutlu" dedi.
       * Ham kanıt: uydu 1 · sahne 1 · model 85 · fallback 96 · ağırlık 0,30 ·
       * mod=delayed-clear-limited-weight · KATMANLAR (dört modelin DÖRDÜ de aynı):
       * alçak 24 · orta 0 · yüksek 100.
       *
       * KUSUR: bayrak `!meaningfulLowCloud` yüzünden düşüyor — GEREKÇE alçak bulut
       * (%24). Ama yerine konan değer `modelFallbackCloud` = tüm kanalların en yükseği
       * (%96) ve o değerin %100'ü YÜKSEK sirrus. Yani gerekçe alçak bulut iken ceza
       * sirrusla ödeniyordu: gerekçe ile yerine konan değer AYNI BÜYÜKLÜK DEĞİL.
       * Gece maskesi alçak buluta kör olduğu için "açık" iddiası elbette tam yetkili
       * sayılamaz — ama bu, sirrusun %100'ünü opak bulut gibi yazmayı GEREKTİRMEZ.
       *
       * ÖLÇÜLDÜ, bu yüzden eşiğe DOKUNULMADI: `isConfirmedWideClear` eşiğini
       * MEANINGFUL_MODEL_CLOUD_MIN (20) yerine CONSENSUS_CLOUD_MIN (35) yapmak —
       * yani kodun kendi Lizbon dersini bu yola da uygulamak — bu vakada sonucu
       * %1 "Açık" yapıyor; hedefin (parçalı) ALTINA düşüyor, yani hatayı
       * +1 kademeden −2 kademeye çeviriyor. Naif yama DAHA KÖTÜ olduğu için
       * eşik sabit kaldı; yerine konan değer körlük gerekçesine bağlandı.
       *
       * KURAL (yalnız gece, yalnız maskenin "açık" dediği ve sahnenin de açık
       * olduğu hâlde ALÇAK bulut kanıtı yüzünden onaylanmadığı durum):
       *   · yerine konan bulut körlük kanıtını (alçak bulut) AŞAMAZ, ve
       *   · gecikmiş-açık geçişindeki belirsizlik tabanından aşağı düşemez
       *     (gündüz dalının kullandığı DELAYED_CLEAR_CONTEXT_MIN ile AYNI politika).
       * GÜNDÜZ dalı ve diğer bütün gece durumları BİREBİR korunur (bayrak kapalıysa
       * yukarıdaki eski ifade aynen çalışır).
       * Kilit: tests/v10.8.35-gece-korluk-orani.test.cjs */
      const lowCloudGroundCloud = lowCloudEvidence.length ? Math.max(...lowCloudEvidence) : null;
      const clearVetoedByLowCloudOnly = observedCloud <= DELAYED_CLEAR_MASK_MAX
        && widerSceneClear
        && meaningfulLowCloud === true;
      const blindSpotCeilingCloud = isDay !== true
        && clearVetoedByLowCloudOnly
        && lowCloudGroundCloud !== null
        ? Math.min(modelFallbackCloud, Math.max(lowCloudGroundCloud, refObserved))
        : modelFallbackCloud;
      const arbitratedCloud = Math.min(
        blindSpotCeilingCloud,
        Math.max(refObserved, blendedCloud)
      );
      const effectiveCloud = isConfirmedWideClear
        ? observedCloud
        : (isDay !== true && clearVetoedByLowCloudOnly
            ? Math.max(DELAYED_CLEAR_CONTEXT_MIN, arbitratedCloud)
            : Math.min(modelFallbackCloud, Math.max(refObserved, blendedCloud)));
      const effectiveBand = cloudBandKey(effectiveCloud);
      const weatherPriorityPreserved = isImportantWeather(current.condition);
      const sky = currentSkyCondition(effectiveCloud, isDay, isDay ? observation.directSun : null);
      const cloudObservation = {
        ...observation,
        modelCloud: Math.round(modelCloud),
        effectiveCloud,
        requestedSatelliteWeight: satelliteWeight,
        satelliteWeight: effectiveSatWeight,
        modelBand,
        observedBand,
        effectiveBand,
        deltaCloud: Math.round(delta),
        confirmOnly: false,
        adjustmentApplied: effectiveCloud !== Math.round(modelCloud),
        classificationChanged: effectiveBand !== modelBand,
        weatherPriorityPreserved,
        conflictArbitrated: true,
        conflictArbitrationMode: "delayed-clear-limited-weight",
        conflictQuarantined: false,
        conflictFallbackApplied: false,
        conflictReason: "delayed-clear-transition-uncertainty",
        detectedConflictReason: conflict.reason,
        spatialContextCloud,
        modelContextCeilingCloud: modelFallbackCloud,
        confidence: "low-medium"
      };
      return {
        ...current,
        cloudCover: effectiveCloud,
        currentCloudObservation: cloudObservation,
        condition: weatherPriorityPreserved
          ? {
              ...current.condition,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
          : {
              ...current.condition,
              ...sky,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
      };
    }

    // v10.7.35: Small disagreements that remain in the same display band are
    // treated as confirmation, not as a cosmetic numeric correction. This keeps
    // already-correct locations stable (e.g. 0% mask vs 9% Core 3 => both clear).
    /* confirmOnly = "gözlem modeli DOĞRULUYOR, kozmetik düzeltme yapma" demek
     * ve ekrandaki mevcut sınıfı OLDUĞU GİBİ bırakır. Bu yalnız çıpa ekranda
     * gösterilen değerle aynıyken güvenlidir.
     *
     * v10.7.75: katman duyarlı çıpa devreye girip değeri YÜKSELTTİYSE,
     * `current.condition` hâlâ eski (düşük) modelden üretilmiştir; o hâlde
     * "doğrulandı" deyip geçmek ekranı bayat bırakır. Ölçüldü: Bandırma
     * merkezde çıpa 13→44 çıkarken uydu %32 ile aynı banda düşüyor,
     * confirmOnly tetikleniyor ve hero "Açık" olarak KALIYORDU. */
    /* v10.8.32: SINIF karari kapaniklik indeksinden gelir. Karar `modelCloud`
     * uzerinden verilir cunku confirmOnly dalinda `effectiveCloud = modelCloud`
     * olur; yani kisa devre karari ile sonuc ayni girdiye bakar. */
    /* v10.8.33 — bu kapi da GECE icin acildi. Gunduz `effectiveCloud = modelCloud`
     * oldugu icin kiyas `modelCloud`a bagliydi; gecede de ayni mantik gecerli.
     * Kiyas degeri yine KATMANLARI SAGLAYAN kaynak (`bestMatchCloud`) olmalidir;
     * aksi halde tutarlilik kapisi haksiz kapanir (Pasabayir saha kaniti:
     * katmanlar 0/0/59 -> areal 59, kiyas=model(89) ile 59 < 64 -> kapali). */
    /* v10.8.34 — GECE SIZINTISI KAPATILDI (olcumle bulunan sozlesme ihlali).
     * v10.8.33 bu kapiyi geceye de acmisti; olcum gosterdi ki gece sinif
     * BEKLENTISI buraya girince `confirmOnly` false'a dusuyor ve `effectiveCloud`
     * `modelCloud` yerine `blendedCloud`e kayiyor. Saha/vaka olcumu (Bandirma
     * sirrus, 20.09.2026 20:15, /tmp/v33-canli-gece.cjs):
     *   uydu %100, model %89, katmanlar 0/0/100 (opaklik %55)
     *   v10.8.31 -> sayi 89 | v10.8.32 -> sayi 89 | v10.8.33 -> sayi 97 (IHAL)
     * Oysa gece kalibrasyonunun hedefi SINIF'tir, SAYI degil: kaynak kodun
     * kendi sozlesmesi "SAYISAL `effectiveCloud` (gece fuzyonu v10.8.16/17)
     * AYNEN korunur" der. Gece sinif duzeltmesi son cagrida (`skyClassCloud`)
     * zaten veriliyor; bu kapi GUNDUZ kalir (v10.8.32 davranisi). Boylece hem
     * sayi korunur (89) hem sinif duzelir ("Cok Bulutlu").
     * Kilit: tests/v10.8.34-gece-sozlesme.test.cjs */
    const skyClassForConfirm = isDay === true
      ? skyClassCloudForObservation(observation, modelCloud)
      : null;
    /* v10.8.32 — v10.7.75 dersinin kapaniklik ayagi. `confirmOnly`
     * "gozlem modeli DOGRULUYOR, kozmetik duzeltme yapma" demektir ve
     * ekrandaki sinifi OLDUGU GIBI birakir. Ama kapaniklik indeksi modelin
     * gosterdigi siniftan DAHA ACIK bir gokyuzu soyluyorsa bu kozmetik
     * degil GERCEK bir duzeltmedir (olculdu: Marmarakoy'ta model %99 "overcast"
     * derken katmanlar %56 "mostly-cloudy" veriyordu ve duzeltme kisa devreye
     * takilip ekrana HIC ulasmiyordu). Indeks `min(olculen, opaklik)` oldugu
     * icin bu kapi yalniz ASAGI yonlu duzeltmeyi acar; yukari yon etkilenmez. */
    const confirmOnly = modelBand === observedBand && delta <= 12
      && !layerAwareModelAnchorApplied
      && (skyClassForConfirm === null || cloudBandKey(skyClassForConfirm) === modelBand);
    const isNightWideClearConfirmed = isDay !== true
      && isCloudMask
      && observedCloud <= WEAK_CLEAR_MASK_MAX
      && widerSceneClear
      && !meaningfulLowCloud;
    // v10.8.57: Preserve a broad observed overcast band without copying
    // its exact percentage. Existing conflict and clearing guards run first.
    // Stronger weighting requires measured geometry quality, not the legacy
    // missing-quality default. The weight uses the existing band boundary.
    const broadCloudBandPreserved = isDay === true && isCloudMask
      && observation.usableForCloud === true
      && hasRealNumber(observation.viewQuality) && Number(observation.viewQuality) === 1
      && hasRealNumber(observation.ageMinutes) && Number(observation.ageMinutes) >= 0
      && Number(observation.ageMinutes) <= MAX_CLOUD_MASK_AGE_MINUTES
      && observation.frozenFrame !== true && observation.staleFrame !== true && observation.isFrozen !== true
      && observedCloud >= CLOUD_DISPLAY_BAND_BOUNDS.overcast[0]
      && hasRealNumber(observation.cloudPct) && Number(observation.cloudPct) >= CLOUD_DISPLAY_BAND_BOUNDS.overcast[0]
      && modelCloud >= CLOUD_DISPLAY_BAND_BOUNDS["partly-cloudy"][0]
      && hasRealNumber(observation.bestMatchCloud) && Number(observation.bestMatchCloud) >= CLOUD_DISPLAY_BAND_BOUNDS["partly-cloudy"][0];
    const minimumBroadWeight = broadCloudBandPreserved && observedCloud > modelCloud
      ? clamp((CLOUD_DISPLAY_BAND_BOUNDS.overcast[0] - modelCloud) / (observedCloud - modelCloud), 0, 1)
      : 0;
    const broadWeight = Math.max(effectiveSatelliteWeight, minimumBroadWeight);
    const blendedCloud = Math.round(clamp(
      observedCloud * broadWeight + modelCloud * (1 - broadWeight),
      0,
      100
    ));
    const effectiveCloud = confirmOnly
      ? Math.round(modelCloud)
      : (isNightWideClearConfirmed ? observedCloud : blendedCloud);
    const rawEffectiveBand = cloudBandKey(effectiveCloud);
    const effectiveBand = (isDay === true && observation.directSun === true && rawEffectiveBand === "overcast")
      ? "mostly-cloudy"
      : rawEffectiveBand;
    /* v10.8.32: SINIF karari kapaniklik indeksinden gelir; sayisal
     * `effectiveCloud` bir OLCUM olarak DEGISMEZ. Katman verisi yoksa
     * `skyClassCloud` esittir `effectiveCloud` ve eski davranis aynen surer.
     * KAPSAM: yalniz GUNDUZ. Gece siniflandirmasi v10.8.16/17'de ayri
     * kalibre edildi ve olculmeden degistirilmez.
     *
     * v10.8.33 — KAPSAM GECE DE ACILDI. Gerekce olcumdur: kapaniklik indeksi
     * isinim gecirgenligine dayanir ve gecirgenlik GUNES ACISINDAN BAGIMSIZDIR
     * (ayni sirrus katmani 02:00'de de ayni optik kalinliktadir); bu yuzden
     * gece icin ayri katsayi uydurmak fiziksel degil, referansa uymak olurdu.
     * 34 zorlu istasyon / 3896 METAR eslesmesi uzerinde olculdu (referans:
     * METAR en kalin katman — katman miktarlari KUMULATIF oldugu icin toplam
     * gokyuzu ortusu en yuksek katmandir): gece dogrulugu %25,8 -> %29,7,
     * "fazla bulutlu" yanliligi %38 -> %27. SAYISAL `effectiveCloud` (gece
     * fuzyonu v10.8.16/17) AYNEN korunur; degisen yalnizca SINIF girdisidir.
   * Gece kiyasi `bestMatchCloud`a baglanir: tutarlilik kapisi "katmanlar olculeni
   * aciklayabiliyor mu?" diye sorar ve katmanlar `observation.bestMatch*` alanlarindan
   * gelir. Kapiyi katmanlarla ayni aileden OLMAYAN bir degere (fusyona girmis
     * modelCloud/effectiveCloud) karsi isletmek kalibrasyonu haksiz yere kapatir.
     * Saha kaniti (Pasabayir 19:32): katmanlar 0/0/59 -> areal 59, opaklik %27;
     * kiyas=model(89) ile 59 < 64 -> kapi KAPANIR, duzeltme ekrana ulasmaz;
     * kiyas=bestMatch(59) ile 59 >= 34 -> kapi ACILIR, sinif %27 Parcali olur. */
    const skyClassCloud = isDay === true && isCloudMask
      ? dayMaskCompositionClassCloud(observation, effectiveCloud)
      : skyClassCloudForObservation(
        observation,
        effectiveCloud,
        isDay === true ? null : observation.bestMatchCloud
      );
    const skyClassBand = cloudBandKey(skyClassCloud);
    /* v10.8.78: etiket gündüz bileşim sınıfından geldiyse bunu ETİKETLE BİRLİKTE taşır
     * (renderCurrent ince-bulut miktar kuralı yalnız bu etikete uygulanır). Uydu yenilemesi
     * her seferinde taze model tabanına uygulanır; işaret eski bir karardan sızamaz. */
    const sky = isDay === true && isCloudMask
      ? { ...currentSkyCondition(effectiveCloud, isDay, observation.directSun, skyClassCloud), skyClassSource: DAY_MASK_CLASS_SOURCE }
      : currentSkyCondition(effectiveCloud, isDay, isDay ? observation.directSun : null, skyClassCloud);
    const weatherPriorityPreserved = isImportantWeather(current.condition);
    const adjustmentApplied = effectiveCloud !== Math.round(modelCloud);
    // classificationChanged FUZYONUN sinifi degistirip degistirmedigini sorar.
    // Dogrudan gunes sinirlamasi bir SUNUM katmanidir, fuzyonun yaptigi bir
    // degisiklik degildir; ham banda bakilmazsa bulut %91 den %91 e giderken
    // bile sinif degisti sanilir ve aciklama metni ayni sayi icin duzeltildi der.
    const classificationChanged = rawEffectiveBand !== modelBand;
    const cloudObservation = {
      ...observation,
      modelCloud: Math.round(modelCloud),
      rawModelCloud: Math.round(rawModelCloud),
      modelLowCloud: modelLowCloud === null ? null : Math.round(modelLowCloud),
      ensembleLowCloud: ensembleLowCloud === null ? null : Math.round(ensembleLowCloud),
      maxCoreLowCloud: maxCoreLowCloud === null ? null : Math.round(maxCoreLowCloud),
      lowCloudCorroborated,
      nearSaturationSupport,
      highResSoloSupport,
      medianCoreHumidity,
      layerAwareModelAnchorApplied,
      effectiveCloud,
      satelliteWeight: broadWeight,
      requestedSatelliteWeight: satelliteWeight,
      broadCloudBandPreserved,
      broadCloudBandMinimum: broadCloudBandPreserved ? CLOUD_DISPLAY_BAND_BOUNDS.overcast[0] : null,
      nightMaskGulfDetected: conflict.nightMaskGulfDetected,
      dayMaskGulfDetected: conflict.dayMaskGulfDetected,
      cloudyMaskGulfDetected: conflict.cloudyMaskGulfDetected,
      modelBand,
      observedBand,
      effectiveBand,
      skyClassCloud,
      skyClassBand,
      ...(isDay === true && isCloudMask ? { skyClassSource: DAY_MASK_CLASS_SOURCE } : {}),
      deltaCloud: Math.round(delta),
      confirmOnly,
      adjustmentApplied,
      classificationChanged,
      weatherPriorityPreserved,
      confidence: confirmOnly ? "high" : ((isCloudMask && isDay) || observation.transition ? "medium" : "high")
    };
    if (weakClearAgainstCloudyModels) {
      cloudObservation.confidence = "low";
      cloudObservation.observationState = "LOW_CONFIDENCE";
      cloudObservation.diagnosticOnly = true;
      cloudObservation.conflictReason = "weak-clear-mask-vs-cloudy-model-consensus";
      // Güneş kanıtı yokken maskenin alçak tabakaya körlüğü nedeniyle
      // aşağı yönlü etkisi kaldırıldı; bu bir ürün hatası değil, bilinen
      // ve evrensel bir uydu fiziği sınırıdır.
      cloudObservation.thermalIrLowCloudBlindness = true;
    }

    if (weatherPriorityPreserved) {
      return {
        ...current,
        cloudCover: effectiveCloud,
        currentCloudObservation: cloudObservation,
        condition: {
          ...current.condition,
          cloudReality: effectiveCloud,
          currentCloudObservation: cloudObservation
        }
      };
    }

    if (confirmOnly) {
      const directSunContradictsOvercast = isDay === true && observation.directSun === true
        && ["Kapalı / Çok Bulutlu", "Kapalı"].includes(current.condition?.text);
      /* v10.8.34 — KALIBRASYON ETIKETI KISA DEVREYE TAKILMAZ (olcumle bulundu).
       * `confirmOnly` tek bir boolean olarak IKI ayri karari birlikte tutuyordu:
       * (a) SAYI degismesin, (b) ETIKET degismesin. Oysa kapaniklik
       * kalibrasyonunun hedefi yalniz ETIKET'tir; gece fuzyonunun sayisal
       * degeri (v10.8.16/17) ayri kalibre edildi ve korunmalidir. Ikisi ayni
       * bayraga baglaninca, etiketi duzeltmek icin bayragi acmak SAYIYI da
       * kaydiriyordu (v10.8.33'te olculdu: 89 -> 97).
       * Cozum: bayrak kapali kalir (sayi KORUNUR), ama kalibrasyonun bandi
       * mevcut siniftan FARKLI ise yalniz ETIKET kalibrasyondan gelir.
       * GUNDUZ ETKISI YOK: gunduz `confirmOnly` true iken
       * `band(skyClassForConfirm) === modelBand` ve son `skyClassCloud` da ayni
       * girdiden (modelCloud) turedigi icin `skyClassCorrects` DAIMA false olur.
       * Kilit: tests/v10.8.34-gece-sozlesme.test.cjs */
      const skyClassCorrects = skyClassBand !== modelBand;
      return {
        ...current,
        currentCloudObservation: cloudObservation,
        condition: (directSunContradictsOvercast || skyClassCorrects)
          ? {
              ...current.condition,
              ...sky,
              skyOverride: true,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
          : {
              ...current.condition,
              cloudReality: effectiveCloud,
              currentCloudObservation: cloudObservation
            }
      };
    }

    return {
      ...current,
      cloudCover: effectiveCloud,
      currentCloudObservation: cloudObservation,
      condition: {
        ...current.condition,
        ...sky,
        skyOverride: true,
        cloudReality: effectiveCloud,
        currentCloudObservation: cloudObservation
      }
    };
  }

  function buildModelFallbackObservation(bestMatchCloud, modelCloud, options = {}) {
    if (!hasRealNumber(bestMatchCloud) || !hasRealNumber(modelCloud)) return null;
    const best = clamp(Number(bestMatchCloud), 0, 100);
    const core = clamp(Number(modelCloud), 0, 100);
    const delta = Math.abs(best - core);
    const sameBand = cloudBandKey(best) === cloudBandKey(core);

    // v10.7.37: Best Match remains the preferred model-based Now guide, but it
    // may echo one of the Core model families. A temporal fingerprint supplied
    // by index.html marks only a UNIQUE 6-hour source echo; correlated members
    // are then removed from "independent support" and from the fallback anchor.
    const rawCoreModels = Array.isArray(options.coreModelClouds) ? options.coreModelClouds : [];
    const echo = options.bestMatchSourceEcho && typeof options.bestMatchSourceEcho === "object"
      ? options.bestMatchSourceEcho
      : null;
    const echoKey = echo?.key ? String(echo.key) : null;
    const coreModels = rawCoreModels
      .map(item => {
        if (hasRealNumber(item)) return { key: "core", label: "Core", cloud: clamp(Number(item), 0, 100), displayBand: null, weight: 1 };
        if (!item || !hasRealNumber(item.cloud)) return null;
        const key = String(item.key || item.label || "core");
        return {
          key,
          label: String(item.label || item.key || "Core"),
          cloud: clamp(Number(item.cloud), 0, 100),
          // Modelin kendi alçak bulut değeri; ensemble ortalamasına
          // karıştırılmadan taşınır (bkz. v10.7.75 teyitli maksimum çıpası).
          lowCloud: hasRealNumber(item.lowCloud) ? clamp(Number(item.lowCloud), 0, 100) : null,
          /* v10.8.76: Modelin kendi orta bulutu; gecikmis-acik gunduz sinifinda
           * guclu orta kanit olarak okunur (delayedClearDaySkyClassCloud). */
          midCloud: hasRealNumber(item.midCloud) ? clamp(Number(item.midCloud), 0, 100) : null,
          /* v10.7.82: Modelin kendi bağıl nemi de TAŞINMAK ZORUNDA.
           * v10.7.80/81'de nem index.html'de eklenmiş ama bu normalizasyon
           * onu sessizce eliyordu: alan burada listelenmediği için gözleme
           * hiç ulaşmıyor, `nearSaturationSupport` hiç açılmıyor ve düzeltme
           * SAHADA HİÇ ÇALIŞMIYORDU. Birim testi geçiyordu çünkü kurgu
           * nesnesi bu normalizasyondan geçmiyordu.
           * Yeni bir alan eklerken bu liste de güncellenmelidir. */
          humidity: hasRealNumber(item.humidity) ? clamp(Number(item.humidity), 0, 100) : null,
          displayBand: normalizedCloudDisplayBand(item.displayBand),
          weight: hasRealNumber(item.weight) && Number(item.weight) > 0 ? Number(item.weight) : 1,
          correlatedWithBest: echoKey !== null && key === echoKey
        };
      })
      .filter(Boolean);

    const coreValues = coreModels.map(item => item.cloud).sort((a, b) => a - b);
    const coreModelCount = coreValues.length;
    const coreMedian = coreValues.length
      ? (coreValues.length % 2
          ? coreValues[Math.floor(coreValues.length / 2)]
          : (coreValues[coreValues.length / 2 - 1] + coreValues[coreValues.length / 2]) / 2)
      : core;
    const coreSpread = coreValues.length >= 2 ? Math.max(...coreValues) - Math.min(...coreValues) : null;
    const supportTolerance = hasRealNumber(options.bestSupportTolerance)
      ? clamp(Number(options.bestSupportTolerance), 5, 30)
      : 15;
    const rawBestSupportCount = coreModels.filter(item => Math.abs(item.cloud - best) <= supportTolerance).length;
    const independentModels = coreModels.filter(item => !item.correlatedWithBest);
    const independentValues = independentModels.map(item => item.cloud).sort((a, b) => a - b);
    const independentCoreCount = independentModels.length;
    const independentCoreSpread = independentValues.length >= 2 ? Math.max(...independentValues) - Math.min(...independentValues) : null;
    const bestSupportCount = independentModels.filter(item => Math.abs(item.cloud - best) <= supportTolerance).length;
    const independentWeightSum = independentModels.reduce((sum, item) => sum + item.weight, 0);
    const decorrelatedCoreAnchor = independentWeightSum > 0
      ? independentModels.reduce((sum, item) => sum + item.cloud * item.weight, 0) / independentWeightSum
      : core;
    const anchor = echoKey ? decorrelatedCoreAnchor : core;
    const bestVsMedianDelta = Math.abs(best - coreMedian);
    const bestVsAnchorDelta = Math.abs(best - anchor);

    let mode = "adaptive-best-led";
    let bestMatchWeight = 0.65;
    let confidence = "medium";

    if (sameBand && delta <= 12) {
      mode = echoKey ? "best-near-consensus-correlated" : "best-near-consensus";
      bestMatchWeight = 1.00;
      confidence = coreModelCount >= 2 ? "medium-high" : "medium";
    } else if (bestSupportCount >= 2) {
      mode = "best-supported";
      bestMatchWeight = 0.90;
      confidence = "medium-high";
    } else if (echoKey) {
      // A duplicated Best/Core family is not a second vote. The remaining Core
      // models decide how aggressively Best may lead.
      if (bestSupportCount >= 1) {
        mode = "best-source-echo-supported";
        bestMatchWeight = 0.80;
        confidence = "medium";
      } else if (independentCoreCount >= 2 && independentCoreSpread !== null && independentCoreSpread <= 12 && bestVsAnchorDelta > 30) {
        mode = "best-source-echo-conflict";
        bestMatchWeight = 0.50;
        confidence = "low";
      } else if (independentCoreSpread !== null && independentCoreSpread > 40) {
        mode = "best-source-echo-split-core";
        bestMatchWeight = 0.75;
        confidence = "low-medium";
      } else {
        mode = "best-source-echo-capped";
        bestMatchWeight = 0.68;
        confidence = "low-medium";
      }
    } else if (coreSpread !== null && coreSpread > 40) {
      mode = "core-split-best-led";
      bestMatchWeight = 0.85;
      confidence = "medium";
    } else if (coreSpread !== null && coreSpread <= 12 && delta > 30) {
      mode = "core-consensus-conflict";
      bestMatchWeight = 0.50;
      confidence = "low";
    } else if (coreModelCount < 2) {
      mode = "degraded-core-best-led";
      bestMatchWeight = 0.85;
      confidence = "low-medium";
    } else if (coreSpread !== null && coreSpread <= 25) {
      mode = "adaptive-best-led";
      bestMatchWeight = 0.65;
      confidence = "medium";
    } else if (coreSpread !== null && coreSpread <= 40) {
      mode = "adaptive-best-led";
      bestMatchWeight = 0.75;
      confidence = "medium";
    } else {
      bestMatchWeight = 0.70;
      confidence = "low-medium";
    }

    const unboundedEffectiveCloud = Math.round(clamp(
      best * bestMatchWeight + anchor * (1 - bestMatchWeight),
      0,
      100
    ));
    const displayMajority = coreDisplayMajority(coreModels);
    const effectiveCloud = displayMajority
      ? Math.round(clamp(unboundedEffectiveCloud, displayMajority.minCloud, displayMajority.maxCloud))
      : unboundedEffectiveCloud;
    const categoricalConstraintApplied = effectiveCloud !== unboundedEffectiveCloud;

    return {
      kind: "model-fallback",
      source: options.source || "Open-Meteo Best Match",
      sampleTimeMs: hasRealNumber(options.sampleTimeMs) ? Number(options.sampleTimeMs) : null,
      sampleTime: options.sampleTime || null,
      ageMinutes: hasRealNumber(options.ageMinutes) ? Number(options.ageMinutes) : null,
      fresh: true,
      usableForCloud: true,
      observedCloud: Math.round(best),
      bestMatchCloud: Math.round(best),
      bestMatchLowCloud: hasRealNumber(options.bestMatchLowCloud) ? Math.round(Number(options.bestMatchLowCloud)) : null,
      bestMatchMidCloud: hasRealNumber(options.bestMatchMidCloud) ? Math.round(Number(options.bestMatchMidCloud)) : null,
      bestMatchHighCloud: hasRealNumber(options.bestMatchHighCloud) ? Math.round(Number(options.bestMatchHighCloud)) : null,
      modelCloud: Math.round(core),
      fallbackCoreAnchor: Math.round(anchor),
      decorrelatedCoreAnchor: Math.round(decorrelatedCoreAnchor),
      unboundedEffectiveCloud,
      effectiveCloud,
      bestMatchWeight,
      deltaCloud: Math.round(delta),
      decisionMode: mode,
      modelBand: cloudBandKey(core),
      observedBand: cloudBandKey(best),
      effectiveBand: cloudBandKey(effectiveCloud),
      confidence,
      isObservation: false,
      coreModelClouds: coreModels.map(item => ({
        key: item.key,
        label: item.label,
        cloud: Math.round(item.cloud),
        lowCloud: hasRealNumber(item.lowCloud) ? Math.round(Number(item.lowCloud)) : null,
        midCloud: hasRealNumber(item.midCloud) ? Math.round(Number(item.midCloud)) : null,
        /* v10.7.82: nem burada da taşınmalı — İKİNCİ eleme noktası.
         * Alan iki ayrı yerde listeleniyor (1128 normalizasyon, burada dışa
         * verme); yalnız birini güncellemek yetmez ve v10.7.80/81 tam bu
         * yüzden sahada hiç çalışmadı. */
        humidity: hasRealNumber(item.humidity) ? Math.round(Number(item.humidity)) : null,
        displayBand: normalizedCloudDisplayBand(item.displayBand),
        weight: item.weight,
        correlatedWithBest: item.correlatedWithBest === true
      })),
      coreDisplayMajorityBand: displayMajority?.band || null,
      coreDisplayMajorityCount: displayMajority?.count || null,
      coreDisplayModelCount: displayMajority?.modelCount || null,
      coreDisplayBandCounts: displayMajority?.counts || null,
      categoricalConstraintApplied,
      categoricalDecisionMode: categoricalConstraintApplied ? "core-display-majority-band" : null,
      coreModelCount,
      coreMedian: Math.round(coreMedian),
      coreSpread: coreSpread === null ? null : Math.round(coreSpread),
      independentCoreCount,
      independentCoreSpread: independentCoreSpread === null ? null : Math.round(independentCoreSpread),
      rawBestSupportCount,
      bestSupportCount,
      bestSupportTolerance: Math.round(supportTolerance),
      bestVsMedianDelta: Math.round(bestVsMedianDelta),
      bestVsAnchorDelta: Math.round(bestVsAnchorDelta),
      bestMatchSourceEcho: echoKey ? {
        key: echoKey,
        label: echo?.label || echoKey,
        sampleCount: hasRealNumber(echo?.sampleCount) ? Number(echo.sampleCount) : null,
        mae: hasRealNumber(echo?.mae) ? Number(echo.mae) : null,
        within2Ratio: hasRealNumber(echo?.within2Ratio) ? Number(echo.within2Ratio) : null,
        uniqueGap: hasRealNumber(echo?.uniqueGap) ? Number(echo.uniqueGap) : null
      } : null,
      note: options.note || null
    };
  }

  function applyModelFallbackToCurrent(current, observation, isDay) {
    if (!current || !observation || observation.kind !== "model-fallback" || observation.usableForCloud !== true) return current;
    if (!hasRealNumber(observation.effectiveCloud)) return current;
    current = currentWithoutDayClassSource(current);
    observation = withoutDayClassSource(observation);
    const effectiveCloud = Math.round(clamp(Number(observation.effectiveCloud), 0, 100));
    const modelCloud = hasRealNumber(observation.modelCloud)
      ? Math.round(Number(observation.modelCloud))
      : Math.round(Number(current.forecastCloudCover ?? current.cloudCover ?? effectiveCloud));
    const weatherPriorityPreserved = isImportantWeather(current.condition);
    const effectiveBand = cloudBandKey(effectiveCloud);
    const modelBand = cloudBandKey(modelCloud);
    const classificationChanged = effectiveBand !== modelBand;
    const meta = {
      ...observation,
      effectiveCloud,
      modelCloud,
      modelBand,
      effectiveBand,
      confirmOnly: !classificationChanged && effectiveCloud === modelCloud,
      adjustmentApplied: effectiveCloud !== modelCloud,
      classificationChanged,
      weatherPriorityPreserved
    };

    // Precipitation/fog/thunder/snow keeps semantic priority. Cloud reality may
    // still be updated in the metadata/card without replacing that condition.
    if (weatherPriorityPreserved) {
      return {
        ...current,
        cloudCover: effectiveCloud,
        currentCloudObservation: meta,
        condition: {
          ...current.condition,
          cloudReality: effectiveCloud,
          currentCloudObservation: meta
        }
      };
    }

    // If only the numeric amount changed inside the same display class, keep
    // the already-working icon/text and update only the Now cloud percentage.
    /* v10.8.32: ayni kapaniklik kalibrasyonu MODEL yolu icin de gecerli.
     * ABD gibi yer-sabit uydu maskesi kapsami disinda kalan bolgelerde sinif
     * yalniz Best Match katmanlarindan kurulur; ince sirrus ayni sekilde
     * toplami sisirip gokyuzunu oldugundan kapali gosterebiliyordu.
     * KAPSAM: v10.8.33 ile GECE de dahil (uydu yolundaki ayni gerekce:
     * gecirgenlik gunes acisindan bagimsizdir). Model yolunda `effectiveCloud`
     * zaten modelin KENDI toplamidir, bu yuzden kiyas degeri ayrica verilmez.
     * SAYISAL deger degismez; yalnizca SINIF girdisi kalibre edilir. */
    const skyClassCloud = skyClassCloudForObservation(observation, effectiveCloud);
    const skyClassBand = cloudBandKey(skyClassCloud);
    /* v10.8.32 — UYDU yolundaki `confirmOnly` tuzaginin MODEL yolu ikizi.
     * Buradaki "sinif degismedi, yalniz sayi guncellensin" kisa devresi
     * kapaniklik kalibrasyonunu YUTUYORDU: model %100 "overcast" derken
     * katmanlar %54 "mostly-cloudy" gosterdiginde sinif duzeltmesi ekrana
     * hic ulasmiyordu (olculdu: ABD model yolu 0/3 vaka degisiyordu, uydu
     * yolu 1/2 degisiyordu — yani duzeltme sakat kaliyordu). Indeks
     * `min(olculen, opaklik)` oldugu icin bu kapi YALNIZ asagi yonlu
     * duzeltmeyi acar; yukari yon etkilenmez. */
    const skyClassAdjusts = hasRealNumber(skyClassCloud) && skyClassBand !== effectiveBand;
    const metaWithSky = { ...meta, skyClassCloud, skyClassBand, skyClassAdjusts };

    if (!classificationChanged && !skyClassAdjusts) {
      return {
        ...current,
        cloudCover: effectiveCloud,
        currentCloudObservation: metaWithSky,
        condition: {
          ...current.condition,
          cloudReality: effectiveCloud,
          currentCloudObservation: metaWithSky
        }
      };
    }

    const sky = currentSkyCondition(effectiveCloud, isDay, null, skyClassCloud);
    return {
      ...current,
      cloudCover: effectiveCloud,
      currentCloudObservation: metaWithSky,
      condition: {
        ...current.condition,
        ...sky,
        skyOverride: true,
        cloudReality: effectiveCloud,
        currentCloudObservation: metaWithSky
      }
    };
  }

  function cloudBandLabel(valueOrKey, language = "tr") {
    const key = String(valueOrKey || "").includes("cloud") || valueOrKey === "clear" || valueOrKey === "overcast"
      ? String(valueOrKey)
      : cloudBandKey(valueOrKey);
    const labels = {
      tr: {
        clear: "Açık",
        "few-clouds": "Az Bulutlu",
        "partly-cloudy": "Parçalı Bulutlu",
        "mostly-cloudy": "Çok Bulutlu",
        overcast: "Kapalı / Çok Bulutlu"
      },
      en: {
        clear: "Clear",
        "few-clouds": "Few clouds",
        "partly-cloudy": "Partly cloudy",
        "mostly-cloudy": "Mostly cloudy",
        overcast: "Overcast / very cloudy"
      },
      de: {
        clear: "Klar",
        "few-clouds": "Leicht bewölkt",
        "partly-cloudy": "Teilweise bewölkt",
        "mostly-cloudy": "Stark bewölkt",
        overcast: "Bedeckt / stark bewölkt"
      },
      ru: {
        clear: "Ясно",
        "few-clouds": "Малооблачно",
        "partly-cloudy": "Переменная облачность",
        "mostly-cloudy": "Преимущественно облачно",
        overcast: "Пасмурно / сплошная облачность"
      }
    };
    return (labels[language] || labels.tr)[key] || key;
  }

  function formatCloudCalibrationReason(meta, language = "tr") {
    if (!meta) return "";
    const lang = ["tr", "en", "de", "ru"].includes(language) ? language : "tr";
    const pct = value => hasRealNumber(value) ? Math.round(Number(value)) : null;
    const p = value => {
      const n = pct(value);
      if (n === null) return "--";
      return lang === "tr" ? `%${n}` : `${n}%`;
    };
    const model = pct(meta.modelCloud);
    const effective = pct(meta.effectiveCloud);
    /* v10.8.77: gece alan gözleminde karar girdisi sahne payıdır; kart onu gösterir. */
    const nightArea = meta.observationFootprint === NIGHT_AREA_FOOTPRINT;
    const observed = pct(nightArea ? meta.observedCloud : (meta.localCloudPct ?? meta.observedCloud ?? meta.bestMatchCloud));
    const delta = pct(meta.deltaCloud);
    const best = pct(meta.bestMatchCloud);
    const bestLow = pct(meta.bestMatchLowCloud);
    const bestMid = pct(meta.bestMatchMidCloud);
    const bestHigh = pct(meta.bestMatchHighCloud);
    const bestLayerSummary = () => {
      if ([bestLow, bestMid, bestHigh].every(value => value === null)) return "";
      if (lang === "en") return ` Best Match layers: low ${p(bestLow)}, mid ${p(bestMid)}, high ${p(bestHigh)}.`;
      if (lang === "de") return ` Best-Match-Schichten: tief ${p(bestLow)}, mittel ${p(bestMid)}, hoch ${p(bestHigh)}.`;
      if (lang === "ru") return ` Ярусы Best Match: нижний ${p(bestLow)}, средний ${p(bestMid)}, верхний ${p(bestHigh)}.`;
      return ` Best Match katmanları: alçak ${p(bestLow)}, orta ${p(bestMid)}, yüksek ${p(bestHigh)}.`;
    };
    const modelBand = cloudBandLabel(meta.modelBand || model, lang);
    const effectiveBand = cloudBandLabel(meta.effectiveBand || effective, lang);
    const observedBand = cloudBandLabel(meta.observedBand || observed, lang);
    const weatherPriority = meta.weatherPriorityPreserved === true;

    if (meta.kind === "model-fallback") {
      const weight = pct(Number(meta.bestMatchWeight || 0) * 100);
      const coreSpread = pct(meta.coreSpread);
      const coreMedian = pct(meta.coreMedian);
      const supportCount = Number.isFinite(Number(meta.bestSupportCount)) ? Number(meta.bestSupportCount) : null;
      const coreCount = Number.isFinite(Number(meta.coreModelCount)) ? Number(meta.coreModelCount) : null;
      const independentCoreCount = Number.isFinite(Number(meta.independentCoreCount)) ? Number(meta.independentCoreCount) : coreCount;
      const supportTolerance = pct(meta.bestSupportTolerance) ?? 15;
      const coreModels = Array.isArray(meta.coreModelClouds) ? meta.coreModelClouds : [];
      const sourceEcho = meta.bestMatchSourceEcho || null;
      const fallbackAnchor = pct(meta.fallbackCoreAnchor);
      const coreModelSummary = () => {
        if (!coreModels.length) return "";
        const parts = coreModels
          .filter(item => item && hasRealNumber(item.cloud))
          .map(item => {
            const label = String(item.label || item.key || "Core");
            const echoMark = item.correlatedWithBest === true
              ? (lang === "en" ? " [Best-source echo]" : lang === "de" ? " [Best-Quellen-Echo]" : lang === "ru" ? " [эхо источника Best]" : " [Best kaynak yankısı]")
              : "";
            const displayBand = normalizedCloudDisplayBand(item.displayBand);
            const displayLabel = displayBand ? ` [${cloudBandLabel(displayBand, lang)}]` : "";
            return `${label} ${p(item.cloud)}${displayLabel}${echoMark}`;
          });
        if (!parts.length) return "";
        if (lang === "en") return ` Core members: ${parts.join(", ")}.`;
        if (lang === "de") return ` Core-Mitglieder: ${parts.join(", ")}.`;
        if (lang === "ru") return ` Модели Core: ${parts.join(", ")}.`;
        return ` Core üyeleri: ${parts.join(", ")}.`;
      };
      const diagnostics = () => {
        const chunks = [];
        if (coreMedian !== null) {
          if (lang === "en") chunks.push(`Core median ${p(coreMedian)}`);
          else if (lang === "de") chunks.push(`Core-Median ${p(coreMedian)}`);
          else if (lang === "ru") chunks.push(`медиана Core ${p(coreMedian)}`);
          else chunks.push(`Core medyanı ${p(coreMedian)}`);
        }
        if (coreSpread !== null) {
          if (lang === "en") chunks.push(`spread ${coreSpread} pp`);
          else if (lang === "de") chunks.push(`Spannweite ${coreSpread} Pp.`);
          else if (lang === "ru") chunks.push(`разброс ${coreSpread} п. п.`);
          else chunks.push(`yayılım ${coreSpread} puan`);
        }
        if (supportCount !== null && independentCoreCount !== null) {
          if (lang === "en") chunks.push(`${supportCount}/${independentCoreCount} independent Core members within ±${supportTolerance} pp of Best Match`);
          else if (lang === "de") chunks.push(`${supportCount}/${independentCoreCount} unabhängige Core-Mitglieder innerhalb ±${supportTolerance} Pp. von Best Match`);
          else if (lang === "ru") chunks.push(`${supportCount}/${independentCoreCount} независимых моделей Core в пределах ±${supportTolerance} п. п. от Best Match`);
          else chunks.push(`${independentCoreCount} bağımsız Core modelinden ${supportCount} tanesi Best Match'e ±${supportTolerance} puan yakın`);
        }
        if (fallbackAnchor !== null && sourceEcho) {
          if (lang === "en") chunks.push(`decorrelated Core anchor ${p(fallbackAnchor)}`);
          else if (lang === "de") chunks.push(`dekorrelierter Core-Anker ${p(fallbackAnchor)}`);
          else if (lang === "ru") chunks.push(`декоррелированная опора Core ${p(fallbackAnchor)}`);
          else chunks.push(`korelasyondan arındırılmış Core çıpası ${p(fallbackAnchor)}`);
        }
        if (meta.categoricalConstraintApplied === true && normalizedCloudDisplayBand(meta.coreDisplayMajorityBand)) {
          const band = cloudBandLabel(meta.coreDisplayMajorityBand, lang);
          const count = Number(meta.coreDisplayMajorityCount || 0);
          const total = Number(meta.coreDisplayModelCount || 0);
          const raw = p(meta.unboundedEffectiveCloud);
          if (lang === "en") chunks.push(`layer-aware Core class majority ${count}/${total} ${band}; unconstrained ${raw} bounded to ${p(meta.effectiveCloud)}`);
          else if (lang === "de") chunks.push(`schichtbewusste Core-Klassenmehrheit ${count}/${total} ${band}; unbegrenzte ${raw} auf ${p(meta.effectiveCloud)} begrenzt`);
          else if (lang === "ru") chunks.push(`большинство классов Core с учётом ярусов ${count}/${total} «${band}»; неограниченные ${raw} ограничены до ${p(meta.effectiveCloud)}`);
          else chunks.push(`katman-duyarlı Core sınıf çoğunluğu ${count}/${total} ${band}; sınırsız ${raw}, ${p(meta.effectiveCloud)} ile sınırlandı`);
        }
        return chunks.length ? ` ${chunks.join(lang === "tr" ? "; " : "; ")}.` : "";
      };

      const echoSummary = () => {
        if (!sourceEcho) return "";
        const label = String(sourceEcho.label || sourceEcho.key || "Core");
        const mae = hasRealNumber(sourceEcho.mae) ? Number(sourceEcho.mae).toFixed(1) : "--";
        const samples = hasRealNumber(sourceEcho.sampleCount) ? Math.round(Number(sourceEcho.sampleCount)) : "--";
        if (lang === "en") return ` Best Match closely echoes ${label} across the next ${samples} hourly samples (MAE ${mae} pp), so that member was not counted as independent support.`;
        if (lang === "de") return ` Best Match folgt ${label} über die nächsten ${samples} Stundenwerte sehr eng (MAE ${mae} Pp.); dieses Modell wurde deshalb nicht als unabhängige Unterstützung gezählt.`;
        if (lang === "ru") return ` Best Match очень близко повторяет ${label} в следующих ${samples} почасовых значениях (MAE ${mae} п. п.), поэтому эта модель не засчитана как независимая поддержка.`;
        return ` Best Match sonraki ${samples} saatlik örnekte ${label} ile çok yakın ilerliyor (MAE ${mae} puan); bu model bağımsız destek olarak ikinci kez sayılmadı.`;
      };

      if (lang === "en") {
        let lead;
        if (meta.decisionMode === "best-near-consensus") {
          lead = `No usable direct satellite cloud observation was available. Open-Meteo Best Match ${p(best)} and Core 3 ${p(model)} are close and support the same ${effectiveBand.toLowerCase()} sky class. Best Match is preferred for Now, so the cloud amount is ${p(effective)} without changing the class.`;
        } else if (meta.decisionMode === "best-supported") {
          lead = `No usable direct satellite cloud observation was available. Best Match ${p(best)} is supported by at least two raw Core models, so the adaptive model fallback gives Best Match ${weight}% decision weight and produces ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-source-echo-supported") {
          lead = `No usable direct satellite cloud observation was available. Best Match ${p(best)} appears to echo one Core source, so that duplicate was removed from independent support; at least one remaining Core member still supports Best Match. The capped adaptive result is ${p(effective)} (${effectiveBand}) with ${weight}% Best Match weight.`;
        } else if (meta.decisionMode === "best-source-echo-conflict") {
          lead = `No usable direct satellite cloud observation was available. Best Match ${p(best)} appears to echo one Core source while the remaining independent Core members agree tightly against it. The duplicate is removed and a deliberate 50/50 low-confidence conflict blend gives ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-source-echo-split-core" || meta.decisionMode === "best-source-echo-capped") {
          lead = `No usable direct satellite cloud observation was available. Best Match ${p(best)} appears to echo one Core source, so that duplicated model family is not counted twice. Best Match remains the preferred Now guide but its influence is capped at ${weight}%, producing ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-near-consensus-correlated") {
          lead = `No usable direct satellite cloud observation was available. Best Match ${p(best)} is close to Core 3 ${p(model)} and the sky class agrees; one Core source appears to be duplicated underneath Best Match, so the agreement is treated as correlated confirmation rather than an independent vote. The Now cloud amount is ${p(effective)}.`;
        } else if (meta.decisionMode === "core-split-best-led") {
          lead = `No usable direct satellite cloud observation was available. The raw Core cloud forecasts are widely dispersed, so Core 3 has weak cloud consensus. Best Match ${p(best)} becomes the primary model guide (${weight}% decision weight), producing ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "core-consensus-conflict") {
          lead = `No usable direct satellite cloud observation was available. The raw Core models agree tightly while Best Match ${p(best)} is far from Core 3 ${p(model)}. Neither side is treated as ground truth; a deliberate 50/50 conflict blend gives ${p(effective)} (${effectiveBand}) with low confidence.`;
        } else if (meta.decisionMode === "degraded-core-best-led") {
          lead = `No usable direct satellite cloud observation was available and fewer than two usable raw Core cloud forecasts were available. Best Match ${p(best)} is therefore the primary model guide (${weight}% decision weight), producing ${p(effective)} (${effectiveBand}) with reduced confidence.`;
        } else {
          lead = `No usable direct satellite cloud observation was available. Best Match ${p(best)} is preferred, while the raw Core-model spread controls how strongly Core 3 ${p(model)} can pull the result. The adaptive blend (${weight}% Best Match / ${100 - weight}% Core 3) gives ${p(effective)} (${effectiveBand}).`;
        }
        if (weatherPriority) lead += ` A higher-priority precipitation/fog condition is active, so its main icon and text were preserved.`;
        return `${lead}${coreModelSummary()}${diagnostics()}${echoSummary()}${bestLayerSummary()} Best Match is model-based current guidance, not a satellite or ground observation; its inputs may overlap with some Core-model families, so these are decision weights rather than independent probabilities. Hourly/daily forecasts, time, location and radar were not rewritten by this fallback.`;
      }
      if (lang === "de") {
        let lead;
        if (meta.decisionMode === "best-near-consensus") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung der Bewölkung vor. Open-Meteo Best Match ${p(best)} und Core 3 ${p(model)} liegen nahe beieinander und stützen dieselbe Himmelsklasse „${effectiveBand}“. Für „Jetzt“ wird Best Match bevorzugt; der Wolkenanteil beträgt daher ${p(effective)}, ohne die Klasse zu ändern.`;
        } else if (meta.decisionMode === "best-supported") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Best Match ${p(best)} wird von mindestens zwei Rohmodellen des Core gestützt; daher erhält Best Match im adaptiven Modell-Fallback ${weight}% Entscheidungsgewicht und das Ergebnis beträgt ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-source-echo-supported") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Best Match ${p(best)} scheint eine Core-Quelle zu spiegeln; dieses Duplikat wurde aus der unabhängigen Unterstützung entfernt. Mindestens ein verbleibendes Core-Modell stützt Best Match weiterhin. Das begrenzte adaptive Ergebnis beträgt ${p(effective)} (${effectiveBand}) bei ${weight}% Best-Match-Gewicht.`;
        } else if (meta.decisionMode === "best-source-echo-conflict") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Best Match ${p(best)} scheint eine Core-Quelle zu spiegeln, während die verbleibenden unabhängigen Core-Modelle eng dagegen übereinstimmen. Nach Entfernen des Duplikats ergibt ein bewusstes 50/50-Konfliktmittel ${p(effective)} (${effectiveBand}) bei niedriger Sicherheit.`;
        } else if (meta.decisionMode === "best-source-echo-split-core" || meta.decisionMode === "best-source-echo-capped") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Best Match ${p(best)} scheint eine Core-Quelle zu spiegeln; diese Modellfamilie wird deshalb nicht doppelt gezählt. Best Match bleibt der bevorzugte Hinweis für „Jetzt“, sein Einfluss ist jedoch auf ${weight}% begrenzt. Ergebnis: ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-near-consensus-correlated") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Best Match ${p(best)} liegt nahe bei Core 3 ${p(model)} und die Himmelsklasse stimmt überein; eine Core-Quelle scheint unter Best Match dupliziert zu sein. Die Übereinstimmung gilt daher als korrelierte Bestätigung und nicht als unabhängige Stimme. Der aktuelle Wolkenanteil beträgt ${p(effective)}.`;
        } else if (meta.decisionMode === "core-split-best-led") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Die Rohprognosen der Core-Modelle zur Bewölkung streuen stark, daher ist der Core-3-Konsens schwach. Best Match ${p(best)} wird zum primären Modellhinweis (${weight}% Entscheidungsgewicht) und ergibt ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "core-consensus-conflict") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Die Rohmodelle des Core stimmen eng überein, während Best Match ${p(best)} deutlich von Core 3 ${p(model)} abweicht. Keine Seite gilt als Messwahrheit; ein bewusstes 50/50-Konfliktmittel ergibt ${p(effective)} (${effectiveBand}) bei niedriger Sicherheit.`;
        } else if (meta.decisionMode === "degraded-core-best-led") {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor und weniger als zwei brauchbare Rohprognosen der Core-Modelle zur Bewölkung waren verfügbar. Best Match ${p(best)} dient deshalb als primärer Modellhinweis (${weight}% Entscheidungsgewicht) und ergibt ${p(effective)} (${effectiveBand}) bei verringerter Sicherheit.`;
        } else {
          lead = `Es lag keine nutzbare direkte Satellitenbeobachtung vor. Best Match ${p(best)} wird bevorzugt; die Streuung der Rohmodelle bestimmt, wie stark Core 3 ${p(model)} das Ergebnis beeinflussen darf. Die adaptive Mischung (${weight}% Best Match / ${100 - weight}% Core 3) ergibt ${p(effective)} (${effectiveBand}).`;
        }
        if (weatherPriority) lead += ` Eine höher priorisierte Niederschlags-/Nebelbedingung ist aktiv; deshalb wurden Hauptsymbol und Haupttext beibehalten.`;
        return `${lead}${coreModelSummary()}${diagnostics()}${echoSummary()}${bestLayerSummary()} Best Match ist eine modellbasierte aktuelle Führung und keine Satelliten- oder Bodenbeobachtung; seine Eingangsdaten können sich mit einigen Core-Modellfamilien überschneiden, daher sind diese Werte Entscheidungsgewichte und keine unabhängigen Wahrscheinlichkeiten. Stunden-/Tagesprognosen, Zeit, Ort und Radar werden durch diesen Fallback nicht umgeschrieben.`;
      }
      if (lang === "ru") {
        // v10.8.94: Rusça açıklama (EN dalıyla aynı karar modları).
        const yok = "Пригодного прямого спутникового наблюдения облачности не было.";
        let lead;
        if (meta.decisionMode === "best-near-consensus") {
          lead = `${yok} Open-Meteo Best Match ${p(best)} и Core 3 ${p(model)} близки и поддерживают один класс неба — «${effectiveBand}». Для «Сейчас» предпочтён Best Match, поэтому облачность составляет ${p(effective)} без изменения класса.`;
        } else if (meta.decisionMode === "best-supported") {
          lead = `${yok} Best Match ${p(best)} поддержан как минимум двумя исходными моделями Core, поэтому адаптивная резервная модель даёт Best Match вес решения ${weight}% и результат ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-source-echo-supported") {
          lead = `${yok} Best Match ${p(best)}, похоже, повторяет один источник Core, поэтому этот дубликат исключён из независимой поддержки; хотя бы одна оставшаяся модель Core всё же поддерживает Best Match. Ограниченный адаптивный результат — ${p(effective)} (${effectiveBand}) при весе Best Match ${weight}%.`;
        } else if (meta.decisionMode === "best-source-echo-conflict") {
          lead = `${yok} Best Match ${p(best)}, похоже, повторяет один источник Core, а оставшиеся независимые модели Core плотно сходятся против него. Дубликат исключён, и осознанное смешение конфликта 50/50 с низкой уверенностью даёт ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-source-echo-split-core" || meta.decisionMode === "best-source-echo-capped") {
          lead = `${yok} Best Match ${p(best)}, похоже, повторяет один источник Core, поэтому это семейство моделей не учитывается дважды. Best Match остаётся предпочтительным ориентиром для «Сейчас», но его влияние ограничено ${weight}%; результат — ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "best-near-consensus-correlated") {
          lead = `${yok} Best Match ${p(best)} близок к Core 3 ${p(model)}, и класс неба совпадает; однако под Best Match, похоже, дублируется один источник Core, поэтому согласие считается коррелированным подтверждением, а не независимым голосом. Облачность «Сейчас» — ${p(effective)}.`;
        } else if (meta.decisionMode === "core-split-best-led") {
          lead = `${yok} Исходные прогнозы облачности Core сильно расходятся, поэтому консенсус Core 3 по облачности слабый. Best Match ${p(best)} становится основным модельным ориентиром (вес решения ${weight}%), результат — ${p(effective)} (${effectiveBand}).`;
        } else if (meta.decisionMode === "core-consensus-conflict") {
          lead = `${yok} Исходные модели Core плотно сходятся, тогда как Best Match ${p(best)} далёк от Core 3 ${p(model)}. Ни одна сторона не считается истиной; осознанное смешение конфликта 50/50 даёт ${p(effective)} (${effectiveBand}) с низкой уверенностью.`;
        } else if (meta.decisionMode === "degraded-core-best-led") {
          lead = `${yok} Пригодных исходных прогнозов облачности Core меньше двух. Поэтому Best Match ${p(best)} — основной модельный ориентир (вес решения ${weight}%), результат — ${p(effective)} (${effectiveBand}) с пониженной уверенностью.`;
        } else {
          lead = `${yok} Предпочтён Best Match ${p(best)}, а разброс исходных моделей Core определяет, насколько сильно Core 3 ${p(model)} может сместить результат. Адаптивное смешение (${weight}% Best Match / ${100 - weight}% Core 3) даёт ${p(effective)} (${effectiveBand}).`;
        }
        if (weatherPriority) lead += ` Активно более приоритетное явление (осадки/туман), поэтому основной значок и текст сохранены.`;
        return `${lead}${coreModelSummary()}${diagnostics()}${echoSummary()}${bestLayerSummary()} Best Match — модельный ориентир на текущий момент, а не спутниковое или наземное наблюдение; его входные данные могут пересекаться с некоторыми семействами моделей Core, поэтому это веса решения, а не независимые вероятности. Почасовой/суточный прогноз, время, место и радар этим резервным механизмом не переписываются.`;
      }

      let lead;
      if (meta.decisionMode === "best-near-consensus") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Open-Meteo Best Match ${p(best)} ile Core 3 ${p(model)} birbirine yakın ve aynı “${effectiveBand}” gökyüzü sınıfını destekliyor. Şu An için Best Match tercih edildi; sınıf değiştirilmeden bulutluluk ${p(effective)} olarak kullanıldı.`;
      } else if (meta.decisionMode === "best-supported") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Best Match ${p(best)} en az iki ham Core model tarafından destekleniyor; bu nedenle uyarlanabilir model fallback'i Best Match'e %${weight} karar ağırlığı verdi ve Şu An ${p(effective)} (${effectiveBand}) oldu.`;
      } else if (meta.decisionMode === "best-source-echo-supported") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Best Match ${p(best)} bir Core kaynağını yankılıyor görünüyor; bu tekrar bağımsız destek sayımından çıkarıldı. Kalan Core modellerinden en az biri Best Match'i yine destekliyor. Sınırlandırılmış uyarlanabilir sonuç %${weight} Best Match ağırlığıyla ${p(effective)} (${effectiveBand}) oldu.`;
      } else if (meta.decisionMode === "best-source-echo-conflict") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Best Match ${p(best)} bir Core kaynağını yankılıyor, kalan bağımsız Core modeller ise ona karşı sıkı biçimde birleşiyor. Tekrar çıkarıldı ve düşük güvenli bilinçli %50/%50 çatışma harmanı ${p(effective)} (${effectiveBand}) sonucunu verdi.`;
      } else if (meta.decisionMode === "best-source-echo-split-core" || meta.decisionMode === "best-source-echo-capped") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Best Match ${p(best)} bir Core kaynağını yankılıyor göründüğünden aynı model ailesi iki kez sayılmadı. Best Match Şu An için öncelikli rehber olmaya devam ediyor ancak etkisi %${weight} ile sınırlandı; sonuç ${p(effective)} (${effectiveBand}) oldu.`;
      } else if (meta.decisionMode === "best-near-consensus-correlated") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Best Match ${p(best)} ile Core 3 ${p(model)} yakın ve aynı gökyüzü sınıfında; ancak Best Match altında bir Core kaynağı tekrar ediyor görünüyor. Bu uyum bağımsız oy değil korelasyonlu doğrulama olarak değerlendirildi. Şu An bulutluluğu ${p(effective)}.`;
      } else if (meta.decisionMode === "core-split-best-led") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Ham Core bulut tahminleri birbirinden çok uzak; Core 3 bulut konsensüsü zayıf. Best Match ${p(best)} birincil model rehberi yapıldı (%${weight} karar ağırlığı) ve Şu An ${p(effective)} (${effectiveBand}) oldu.`;
      } else if (meta.decisionMode === "core-consensus-conflict") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Ham Core modeller kendi aralarında güçlü biçimde birleşirken Best Match ${p(best)}, Core 3 ${p(model)} değerinden çok uzak. İki taraf da ölçüm gerçeği sayılmadı; bilinçli %50/%50 çatışma harmanı ${p(effective)} (${effectiveBand}) sonucunu verdi. Güven düşüktür.`;
      } else if (meta.decisionMode === "degraded-core-best-led") {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok ve kullanılabilir ham Core bulut modeli sayısı ikiden az. Bu nedenle Best Match ${p(best)} birincil model rehberi yapıldı (%${weight} karar ağırlığı); Şu An ${p(effective)} (${effectiveBand}) oldu, güven azaltıldı.`;
      } else {
        lead = `Kullanılabilir doğrudan uydu bulut gözlemi yok. Best Match ${p(best)} öncelikli; ham Core modellerin yayılımı Core 3 ${p(model)} değerinin sonucu ne kadar çekebileceğini belirliyor. Uyarlanabilir harman (%${weight} Best Match / %${100 - weight} Core 3) ${p(effective)} (${effectiveBand}) sonucunu verdi.`;
      }
      if (weatherPriority) lead += ` Daha yüksek öncelikli yağış/sis durumu aktif olduğundan ana ikon ve metin korundu.`;
      return `${lead}${coreModelSummary()}${diagnostics()}${echoSummary()}${bestLayerSummary()} Best Match model tabanlı anlık yönlendirmedir; uydu veya yer gözlemi değildir. Altında bazı Core model aileleriyle örtüşen girdiler bulunabileceğinden bu yüzdeler bağımsız olasılıklar değil, karar ağırlıklarıdır. Bu fallback saatlik/günlük tahmini, saati, konumu ve radarı yeniden yazmaz.`;
    }

    if (meta.kind === "cloud-mask") {
      // v10.7.51: gunes aciklamasi lead icinde verildiyse asagidaki 'sun' ekini
      // tekrarlama. Yalniz metin tekrari onlenir; deger/karar degismez.
      let gunesLeadIcinde = false;
      /* v10.8.78: gündüz bileşim sınıfı miktar bandından ayrıldıysa kart bunu AYRICA söyler; sayısal füzyon
       * tanısı (effectiveBand, classificationChanged) değişmez (v10.8.18 dersi). Codex incelemesi P1-2. */
      const dayClassNote = meta.skyClassSource === DAY_MASK_CLASS_SOURCE && meta.observationPeriod === "day"
        && !weatherPriority && !meta.conflictQuarantined
        && hasRealNumber(meta.skyClassCloud) && meta.skyClassBand && meta.skyClassBand !== meta.effectiveBand;
      const classBandLabel = dayClassNote ? cloudBandLabel(meta.skyClassBand, lang) : "";
      const amountChanged = model !== null && effective !== null && model !== effective;
      const age = pct(meta.ageMinutes);
      const radius = pct(meta.spatialRadiusKm);
      const weight = pct(Number(meta.satelliteWeight || 0) * 100);
      const spatialContext = pct(meta.spatialContextCloud ?? meta.cloudPct);
      const transitionFloor = pct(meta.transitionFloorCloud);
      const modelContextCeiling = pct(meta.modelContextCeilingCloud);
      const satName = meta.satelliteName || "EUMETSAT Cloud Mask";
      const isDay = meta.observationPeriod === "day";
      const centerState = meta.centerCloud === true ? "cloud" : (meta.centerCloud === false ? "clear" : "unknown");
      const center = lang === "en"
        ? ({ cloud: "centre pixel cloudy", clear: "centre pixel clear", unknown: "centre pixel uncertain" })[centerState]
        : lang === "de"
          ? ({ cloud: "Zentrumspixel bewölkt", clear: "Zentrumspixel klar", unknown: "Zentrumspixel unklar" })[centerState]
          : lang === "ru"
            ? ({ cloud: "центральный пиксель облачный", clear: "центральный пиксель ясный", unknown: "центральный пиксель неопределён" })[centerState]
            : ({ cloud: "merkez piksel bulutlu", clear: "merkez piksel açık", unknown: "merkez piksel belirsiz" })[centerState];

      const echoSummary = () => {
        if (!sourceEcho) return "";
        const label = String(sourceEcho.label || sourceEcho.key || "Core");
        const mae = hasRealNumber(sourceEcho.mae) ? Number(sourceEcho.mae).toFixed(1) : "--";
        const samples = hasRealNumber(sourceEcho.sampleCount) ? Math.round(Number(sourceEcho.sampleCount)) : "--";
        if (lang === "en") return ` Best Match closely echoes ${label} across the next ${samples} hourly samples (MAE ${mae} pp), so that member was not counted as independent support.`;
        if (lang === "de") return ` Best Match folgt ${label} über die nächsten ${samples} Stundenwerte sehr eng (MAE ${mae} Pp.); dieses Modell wurde deshalb nicht als unabhängige Unterstützung gezählt.`;
        if (lang === "ru") return ` Best Match очень близко повторяет ${label} в следующих ${samples} почасовых значениях (MAE ${mae} п. п.), поэтому эта модель не засчитана как независимая поддержка.`;
        return ` Best Match sonraki ${samples} saatlik örnekte ${label} ile çok yakın ilerliyor (MAE ${mae} puan); bu model bağımsız destek olarak ikinci kez sayılmadı.`;
      };

      if (lang === "en") {
        let lead;
        if (meta.conflictArbitrationMode === "day-spatial-context-bounded") {
          lead = `The delayed clear local raster cannot reveal whether clouds are arriving or clearing. Direct sunlight is confirmed, so a full model takeover was avoided: the result was bounded by the existing ${p(transitionFloor)} transition floor, the wider satellite scene ${p(spatialContext)}, and the model-context ceiling ${p(modelContextCeiling)}.`;
        } else if (meta.conflictArbitrationMode === "delayed-clear-limited-weight") {
          lead = `The delayed clear local raster cannot reveal whether clouds are arriving or clearing. Rather than completely yielding to an overcast model anchor, the clear satellite detection was blended with a capped ${weight}% weight and spatial context.`;
        } else if (meta.conflictReason === "delayed-clear-mask-vs-cloudier-model-context") {
          lead = `The clear satellite raster was delayed and strongly conflicted with the time-aligned adaptive Best Match/Core context. The clear correction was quarantined; the model fallback ${p(effective)} was used instead of forcing the Now sky to clear.`;
        } else if (meta.conflictQuarantined) {
          lead = `The local satellite raster strongly conflicted with fresh direct sunlight plus low-cloud Core 3 and Best Match evidence, so the raster was quarantined for the Now sky classification. Core 3 was preserved at ${p(model)} instead of forcing a cloudier class.`;
        } else if (weatherPriority) {
          lead = `The satellite cloud calculation was updated to ${p(effective)}, but a higher-priority precipitation/fog condition is active, so the main Now icon and text were not replaced by a cloud-only state.`;
        } else if (meta.confirmOnly) {
          lead = `Satellite and Core 3 agree on the same ${modelBand.toLowerCase()} sky class (${p(observed)} vs ${p(model)}; ${delta ?? "--"} percentage-point difference). No meaningful correction was needed; the existing Now sky result was confirmed.`;
        } else if (meta.classificationChanged) {
          lead = `The local satellite raster and Core 3 indicate different sky classes. The conservative fusion moved the Now sky from ${modelBand} to ${effectiveBand} (${p(model)} → ${p(effective)}).`;
        } else {
          lead = `Satellite and Core 3 still support the same ${effectiveBand.toLowerCase()} class; the satellite only fine-tuned the current cloud amount from ${p(model)} to ${p(effective)}.${meta.directSun === true ? ` Direct sunlight was also confirmed, so the Now headline may stay in a sunnier class than this cloud share alone suggests: the raster measures how much area is covered, not how blocked the sky looks from the ground.` : ""}`;
          if (meta.directSun === true) gunesLeadIcinde = true;
        }
        if (dayClassNote) {
          gunesLeadIcinde = false;
          lead = (amountChanged
            ? `The satellite fusion updated the cloud amount from ${p(model)} to ${p(effective)} (amount band “${effectiveBand}”).`
            : `Satellite and Core 3 agree on the cloud amount (${p(observed)} vs ${p(model)}); amount ${p(effective)}.`)
            + ` The Now label is calibrated by the cloud-layer composition: sky class “${classBandLabel}” (opacity index ${p(meta.skyClassCloud)}); the class calibration does not change the cloud amount.`;
        }
        const sun = gunesLeadIcinde ? "" : (meta.directSun === true ? ` Direct sunlight is also confirmed.` : meta.directSun === false ? ` Direct sunlight is not confirmed at the current sample.` : "");
        const bestNote = best === null ? "" : ` Open-Meteo Best Match current cloud: ${p(best)}.${bestLayerSummary()}`;
        return `${lead} Evidence: ${satName} (${isDay ? "day" : "night"}), ${center}; ${nightArea ? `satellite-raster cloud share over the surrounding area${radius === null ? "" : ` (~${radius} km)`}` : `local satellite-raster cloud share${radius === null ? "" : ` (~${radius} km radius)`}`} ${p(observed)}, Core 3 ${p(model)}, result ${p(effective)}${weight === null ? "" : ` (mask weight ${weight}%)`}${meta.conflictQuarantined && hasRealNumber(meta.requestedSatelliteWeight) ? `; requested pilot weight ${pct(Number(meta.requestedSatelliteWeight) * 100)}% was not applied` : ""}, data age ${age === null ? "--" : `${age} min`}.${sun}${bestNote} The raster share is ${nightArea ? "an area" : "a local spatial"} satellite measure, not the same quantity as ground-observed sky cover. Hourly/daily forecasts, time, location and radar were unchanged.`;
      }
      if (lang === "de") {
        let lead;
        if (meta.conflictArbitrationMode === "day-spatial-context-bounded") {
          lead = `Aus dem verzögerten lokal klaren Raster lässt sich nicht erkennen, ob Wolken aufziehen oder abziehen. Direkte Sonne ist bestätigt; deshalb wurde keine vollständige Modellübernahme durchgeführt. Das Ergebnis wurde durch die bestehende Übergangsuntergrenze ${p(transitionFloor)}, die breitere Satellitenszene ${p(spatialContext)} und die Modellkontext-Obergrenze ${p(modelContextCeiling)} begrenzt.`;
        } else if (meta.conflictArbitrationMode === "delayed-clear-limited-weight") {
          lead = `Aus dem verzögerten lokal klaren Raster lässt sich nicht erkennen, ob Wolken aufziehen oder abziehen. Statt sich vollständig einem bewölkten Modellanker zu beugen, wurde die klare Satellitenerkennung mit gedeckeltem ${weight}%-Gewicht und räumlichem Kontext ausbalanciert.`;
        } else if (meta.conflictReason === "delayed-clear-mask-vs-cloudier-model-context") {
          lead = `Das klare Satellitenraster war verzögert und widersprach deutlich dem zeitlich passenden adaptiven Best-Match-/Core-Kontext. Die Aufklarungskorrektur wurde quarantänisiert; statt „Jetzt“ fälschlich auf klar zu setzen, wurde das Modell-Fallback ${p(effective)} verwendet.`;
        } else if (meta.conflictQuarantined) {
          lead = `Das lokale Satellitenraster widersprach deutlich der frischen direkten Sonneneinstrahlung sowie den Signalen geringer Bewölkung von Core 3 und Best Match. Deshalb wurde das Raster für die Himmelsklassifikation unter „Jetzt“ quarantänisiert; Core 3 blieb bei ${p(model)}, statt eine wolkigere Klasse zu erzwingen.`;
        } else if (weatherPriority) {
          lead = `Die satellitengestützte Wolkenberechnung wurde auf ${p(effective)} aktualisiert; wegen einer höher priorisierten Niederschlags-/Nebelbedingung wurden Hauptsymbol und Haupttext unter „Jetzt“ jedoch nicht durch einen reinen Wolkenzustand ersetzt.`;
        } else if (meta.confirmOnly) {
          lead = `Satellit und Core 3 stützen dieselbe Himmelsklasse „${modelBand}“ (${p(observed)} gegenüber ${p(model)}; Differenz ${delta ?? "--"} Prozentpunkte). Eine relevante Korrektur war nicht nötig; das bestehende Ergebnis „Jetzt“ wurde bestätigt.`;
        } else if (meta.classificationChanged) {
          lead = `Lokales Satellitenraster und Core 3 zeigen unterschiedliche Himmelsklassen. Die konservative Fusion verschob „Jetzt“ von ${modelBand} auf ${effectiveBand} (${p(model)} → ${p(effective)}).`;
        } else {
          lead = `Satellit und Core 3 stützen weiterhin dieselbe Klasse „${effectiveBand}“; der Satellit hat nur die aktuelle Wolkenmenge von ${p(model)} auf ${p(effective)} feinjustiert.${meta.directSun === true ? ` Da zusätzlich direkte Sonne bestätigt wurde, kann die Überschrift unter „Jetzt“ in einer sonnigeren Klasse bleiben, als dieser Wolkenanteil allein nahelegt: Das Raster misst die überdeckte Fläche, nicht wie verdeckt der Himmel vom Boden aus wirkt.` : ""}`;
          if (meta.directSun === true) gunesLeadIcinde = true;
        }
        if (dayClassNote) {
          gunesLeadIcinde = false;
          lead = (amountChanged
            ? `Die Satellitenfusion hat die Wolkenmenge von ${p(model)} auf ${p(effective)} aktualisiert (Mengenband „${effectiveBand}“).`
            : `Satellit und Core 3 stimmen bei der Wolkenmenge überein (${p(observed)} gegenüber ${p(model)}); Menge ${p(effective)}.`)
            + ` Das „Jetzt“-Etikett ist nach der Wolkenschichtung kalibriert: Himmelsklasse „${classBandLabel}“ (Bedeckungsindex ${p(meta.skyClassCloud)}); die Klassenkalibrierung ändert die Wolkenmenge nicht.`;
        }
        const sun = gunesLeadIcinde ? "" : (meta.directSun === true ? ` Direkte Sonne ist ebenfalls bestätigt.` : meta.directSun === false ? ` Direkte Sonne ist in der aktuellen Stichprobe nicht bestätigt.` : "");
        const bestNote = best === null ? "" : ` Aktuelle Bewölkung von Open-Meteo Best Match: ${p(best)}.${bestLayerSummary()}`;
        return `${lead} Grundlage: ${satName} (${isDay ? "Tag" : "Nacht"}), ${center}; ${nightArea ? `Wolkenanteil im Satellitenraster über die Umgebung${radius === null ? "" : ` (~${radius} km)`}` : `lokaler Wolkenanteil im Satellitenraster${radius === null ? "" : ` (~${radius} km Radius)`}`} ${p(observed)}, Core 3 ${p(model)}, Ergebnis ${p(effective)}${weight === null ? "" : ` (Maskengewicht ${weight}%)`}${meta.conflictQuarantined && hasRealNumber(meta.requestedSatelliteWeight) ? `; das vorgesehene Pilotgewicht von ${pct(Number(meta.requestedSatelliteWeight) * 100)}% wurde nicht angewendet` : ""}, Datenalter ${age === null ? "--" : `${age} Min.`}.${sun}${bestNote} Der Rasteranteil ist eine ${nightArea ? "flächige" : "lokale räumliche"} Satellitenmessgröße und nicht identisch mit der vom Boden beobachteten Himmelsbedeckung. Stunden-/Tagesprognosen, Zeit, Ort und Radar blieben unverändert.`;
      }

      if (lang === "ru") {
        // v10.8.94: Rusça açıklama (EN dalıyla aynı dallar).
        let lead;
        if (meta.conflictArbitrationMode === "day-spatial-context-bounded") {
          lead = `Запоздалый ясный локальный растр не показывает, приходят облака или уходят. Прямое солнце подтверждено, поэтому полного перехода на модель не было: результат ограничен текущей нижней границей перехода ${p(transitionFloor)}, более широкой спутниковой картиной ${p(spatialContext)} и потолком модельного контекста ${p(modelContextCeiling)}.`;
        } else if (meta.conflictArbitrationMode === "delayed-clear-limited-weight") {
          lead = `Запоздалый ясный локальный растр не показывает, приходят облака или уходят. Вместо полной уступки пасмурной модельной опоре спутниковое обнаружение ясности смешано с ограниченным весом ${weight}% и пространственным контекстом.`;
        } else if (meta.conflictReason === "delayed-clear-mask-vs-cloudier-model-context") {
          lead = `Ясный спутниковый растр запоздал и сильно противоречил синхронному адаптивному контексту Best Match/Core. Поправка в сторону ясности помещена на карантин; вместо принудительного прояснения для «Сейчас» использована резервная модель ${p(effective)}.`;
        } else if (meta.conflictQuarantined) {
          lead = `Локальный спутниковый растр сильно противоречил свежему прямому солнцу и признакам низкой облачности Core 3 и Best Match, поэтому растр помещён на карантин при классификации неба «Сейчас». Core 3 сохранён на уровне ${p(model)} вместо принудительного более облачного класса.`;
        } else if (weatherPriority) {
          lead = `Спутниковый расчёт облачности обновлён до ${p(effective)}, но активно более приоритетное явление (осадки/туман), поэтому основной значок и текст «Сейчас» не заменены только облачным состоянием.`;
        } else if (meta.confirmOnly) {
          lead = `Спутник и Core 3 сходятся в одном классе неба — «${modelBand}» (${p(observed)} и ${p(model)}; разница ${delta ?? "--"} п. п.). Существенная поправка не потребовалась; текущий результат «Сейчас» подтверждён.`;
        } else if (meta.classificationChanged) {
          lead = `Локальный спутниковый растр и Core 3 указывают на разные классы неба. Консервативное слияние изменило «Сейчас» с «${modelBand}» на «${effectiveBand}» (${p(model)} → ${p(effective)}).`;
        } else {
          lead = `Спутник и Core 3 по-прежнему поддерживают один класс — «${effectiveBand}»; спутник лишь уточнил текущую облачность с ${p(model)} до ${p(effective)}.${meta.directSun === true ? ` Прямое солнце тоже подтверждено, поэтому заголовок «Сейчас» может оставаться в более солнечном классе, чем подсказывает одна лишь доля облачности: растр измеряет закрытую площадь, а не то, насколько закрытым небо выглядит с земли.` : ""}`;
          if (meta.directSun === true) gunesLeadIcinde = true;
        }
        if (dayClassNote) {
          gunesLeadIcinde = false;
          lead = (amountChanged
            ? `Спутниковое слияние обновило облачность с ${p(model)} до ${p(effective)} (диапазон количества «${effectiveBand}»).`
            : `Спутник и Core 3 сходятся по облачности (${p(observed)} и ${p(model)}); количество ${p(effective)}.`)
            + ` Метка «Сейчас» откалибрована по составу ярусов: класс неба «${classBandLabel}» (индекс непрозрачности ${p(meta.skyClassCloud)}); калибровка класса не меняет количество облаков.`;
        }
        const sun = gunesLeadIcinde ? "" : (meta.directSun === true ? ` Прямое солнце тоже подтверждено.` : meta.directSun === false ? ` В текущем образце прямое солнце не подтверждено.` : "");
        const bestNote = best === null ? "" : ` Текущая облачность Open-Meteo Best Match: ${p(best)}.${bestLayerSummary()}`;
        return `${lead} Основание: ${satName} (${isDay ? "день" : "ночь"}), ${center}; ${nightArea ? `доля облачности спутникового растра по окрестности${radius === null ? "" : ` (~${radius} км)`}` : `локальная доля облачности спутникового растра${radius === null ? "" : ` (радиус ~${radius} км)`}`} ${p(observed)}, Core 3 ${p(model)}, результат ${p(effective)}${weight === null ? "" : ` (вес маски ${weight}%)`}${meta.conflictQuarantined && hasRealNumber(meta.requestedSatelliteWeight) ? `; запрошенный пилотный вес ${pct(Number(meta.requestedSatelliteWeight) * 100)}% не применён` : ""}, возраст данных ${age === null ? "--" : `${age} мин`}.${sun}${bestNote} Доля в растре — ${nightArea ? "площадная" : "локальная пространственная"} спутниковая мера, а не то же самое, что облачность, наблюдаемая с земли. Почасовой/суточный прогноз, время, место и радар не изменены.`;
      }

      let lead;
      if (meta.conflictArbitrationMode === "day-spatial-context-bounded") {
        lead = `Gecikmiş yerel açık raster, bulutun gelip gelmediğini ya da çekilip çekilmediğini tek başına gösteremez. Doğrudan güneş doğrulandığı için tam model devri yapılmadı; sonuç mevcut ${p(transitionFloor)} geçiş tabanı, geniş uydu sahnesi ${p(spatialContext)} ve model bağlamı üst sınırı ${p(modelContextCeiling)} ile sınırlandı.`;
      } else if (meta.conflictArbitrationMode === "delayed-clear-limited-weight") {
        lead = `Gecikmiş yerel açık raster, bulutun gelip gelmediğini ya da çekilip çekilmediğini tek başına gösteremez. Modelin aşırı bulutlu çıpasına teslim olunmadı; uydu açık tespiti %${weight} kısıtlı ağırlık ve uzamsal bağlamla harmanlanarak karar dengelendi.`;
      } else if (meta.conflictReason === "delayed-clear-mask-vs-cloudier-model-context") {
        lead = `Açık gösteren uydu rasteri gecikmişti ve aynı zamana daha yakın uyarlanabilir Best Match/Core bağlamıyla güçlü biçimde çelişiyordu. Açık yönündeki düzeltme karantinaya alındı; Şu An durumunu yanlış biçimde açmak yerine ${p(effective)} model fallback'i kullanıldı.`;
      } else if (meta.conflictQuarantined) {
        lead = `Yerel uydu rasteri; taze doğrudan güneş, Core 3 ve Best Match'in düşük-bulutluluk sinyalleriyle güçlü biçimde çelişti. Bu nedenle raster Şu An gökyüzü sınıflamasında karantinaya alındı; daha bulutlu bir sınıf zorlamak yerine Core 3 ${p(model)} olarak korundu.`;
      } else if (weatherPriority) {
        lead = `Uydu bulut hesabı ${p(effective)} olarak güncellendi; ancak daha yüksek öncelikli yağış/sis durumu aktif olduğu için Şu An ana ikon ve metni yalnız bulut durumuyla değiştirilmedi.`;
      } else if (meta.confirmOnly) {
        lead = `Uydu ile Core 3 aynı “${modelBand}” gökyüzü sınıfını destekliyor (${p(observed)} / ${p(model)}; fark ${delta ?? "--"} puan). Anlamlı bir düzeltme gerekmedi; mevcut Şu An gökyüzü sonucu doğrulandı.`;
      } else if (meta.classificationChanged) {
        lead = `Yerel uydu rasteri ile Core 3 farklı gökyüzü sınıfları gösterdi. Muhafazakâr füzyon Şu An görünümünü ${modelBand} → ${effectiveBand} olarak düzeltti (${p(model)} → ${p(effective)}).`;
      } else {
        lead = `Uydu ile Core 3 aynı “${effectiveBand}” sınıfını desteklemeye devam ediyor; uydu yalnız anlık bulut oranını ${p(model)} → ${p(effective)} olarak ince ayarladı.${meta.directSun === true ? ` Ayrıca doğrudan güneş doğrulandığı için Şu An başlığı, bu bulut payının tek başına düşündürdüğünden daha güneşli bir sınıfta kalabilir: raster kaplanan alanı ölçer, gökyüzünün yerden ne kadar kapalı göründüğünü değil.` : ""}`;
        if (meta.directSun === true) gunesLeadIcinde = true;
      }
      if (dayClassNote) {
        gunesLeadIcinde = false;
        lead = (amountChanged
          ? `Uydu füzyonu bulut miktarını ${p(model)} → ${p(effective)} olarak güncelledi (miktar bandı “${effectiveBand}”).`
          : `Uydu ile Core 3 bulut miktarında uyumlu (${p(observed)} / ${p(model)}); miktar ${p(effective)}.`)
          + ` Şu An etiketi katman bileşimiyle kalibre edildi: gökyüzü sınıfı “${classBandLabel}” (kapanıklık indeksi ${p(meta.skyClassCloud)}); sınıf kalibrasyonu bulut miktarını değiştirmez.`;
      }
      const sun = gunesLeadIcinde ? "" : (meta.directSun === true ? ` Doğrudan güneş de doğrulandı.` : meta.directSun === false ? ` Mevcut örnekte doğrudan güneş doğrulanmadı.` : "");
      const bestNote = best === null ? "" : ` Open-Meteo Best Match anlık bulutu: ${p(best)}.${bestLayerSummary()}`;
      return `${lead} Dayanak: ${satName} (${isDay ? "gündüz" : "gece"}), ${center}; ${nightArea ? `uydu rasterinin çevre alanında${radius === null ? "" : ` (~${radius} km)`}` : `yerel uydu rasterinde${radius === null ? "" : ` (~${radius} km yarıçap)`}`} bulut payı ${p(observed)}, Core 3 ${p(model)}, sonuç ${p(effective)}${weight === null ? "" : ` (maske ağırlığı %${weight})`}${meta.conflictQuarantined && hasRealNumber(meta.requestedSatelliteWeight) ? `; öngörülen pilot ağırlık %${pct(Number(meta.requestedSatelliteWeight) * 100)} uygulanmadı` : ""}, veri yaşı ${age === null ? "--" : `${age} dk`}.${sun}${bestNote} Raster payı ${nightArea ? "alansal" : "yerel uzamsal"} uydu ölçümüdür; yerden gözlenen gökyüzü kaplamasıyla aynı büyüklük değildir. Saatlik/günlük tahmin, saat, konum ve radar değiştirilmedi.`;
    }

    // Radiation is a diagnostic cloud signal, not a Level-2 cloud mask.
    const ratio = hasRealNumber(meta.clearSkyIndex) ? Math.round(Number(meta.clearSkyIndex) * 100) : null;
    const age = pct(meta.ageMinutes);
    const isSynthetic = meta.isSyntheticClearSky === true;
    const satName = isSynthetic ? "Himawari / IODC" : "EUMETSAT MTG/MSG";
    const weight = pct(Number(hasRealNumber(meta.satelliteWeight) ? meta.satelliteWeight : (isSynthetic ? 0.70 : (meta.transition ? 0.75 : 0.90))) * 100);
    /* v10.9.20: isinim acik derken modeller bulutlu ise karar sinirlidir; metin bunu soyler. */
    const radiationBounded = meta.conflictArbitrated === true;
    const contextCeiling = pct(meta.modelContextCeilingCloud);
    const floorCloud = pct(meta.transitionFloorCloud);
    if (lang === "en" && radiationBounded) {
      const lead = meta.directSun === true
        ? `The radiation diagnostic shows a clear path to the sun, but that measures the sun line, not how much of the sky is covered; the sun can shine through a gap or thin cloud, and the sample is published with a delay. The models indicate more cloud (${p(contextCeiling)}), so the clear reading did not decide alone: as with a delayed clear satellite mask, the result was held at the ${p(floorCloud)} transition floor.`
        : `The radiation diagnostic reads clear without confirmed direct sunlight, while the models indicate more cloud (${p(contextCeiling)}). The clear reading did not decide alone: as with a delayed clear satellite mask without direct sunlight, the model context ${p(effective)} was used.`;
      return `${lead} ${satName} radiation: clear-sky index ${ratio === null ? "--" : `${ratio}%`}, diagnostic cloud effect ${p(observed)}, weight ${weight}%, data age ${age === null ? "--" : `${age} min`}. This is a radiation-derived diagnostic, not a direct Level-2 cloud mask.`;
    }
    if (lang === "ru" && radiationBounded) {
      const lead = meta.directSun === true
        ? `Радиационная диагностика показывает открытый путь к солнцу, но это мера линии солнца, а не доли закрытого неба: солнце может светить в просвет или сквозь тонкое облако, а образец приходит с задержкой. Модели указывают на большую облачность (${p(contextCeiling)}), поэтому ясное показание не решало в одиночку: как и для запоздалой ясной спутниковой маски, результат удержан на нижней границе перехода ${p(floorCloud)}.`
        : `Радиационная диагностика показывает ясность без подтверждённого прямого солнца, а модели указывают на большую облачность (${p(contextCeiling)}). Ясное показание не решало в одиночку: как и для запоздалой ясной маски без прямого солнца, использован модельный контекст ${p(effective)}.`;
      return `${lead} Радиация ${satName}: индекс ясного неба ${ratio === null ? "--" : `${ratio}%`}, диагностический эффект облачности ${p(observed)}, вес ${weight}%, возраст данных ${age === null ? "--" : `${age} мин`}. Это диагностика по радиации, а не прямая облачная маска Level-2.`;
    }
    if (lang === "de" && radiationBounded) {
      const lead = meta.directSun === true
        ? `Die Strahlungsdiagnose zeigt einen freien Weg zur Sonne; das misst jedoch die Sonnenlinie, nicht wie viel Himmel bedeckt ist: Die Sonne kann durch eine Lücke oder dünne Wolken scheinen, und die Probe kommt verzögert. Die Modelle zeigen mehr Wolken (${p(contextCeiling)}), daher entschied der klare Wert nicht allein: Wie bei einer verzögerten klaren Satellitenmaske wurde das Ergebnis an der Übergangsuntergrenze ${p(floorCloud)} gehalten.`
        : `Die Strahlungsdiagnose zeigt klaren Himmel ohne bestätigte direkte Sonne, während die Modelle mehr Wolken zeigen (${p(contextCeiling)}). Der klare Wert entschied nicht allein: Wie bei einer verzögerten klaren Maske ohne direkte Sonne wurde der Modellkontext ${p(effective)} verwendet.`;
      return `${lead} ${satName}-Strahlung: Klarhimmelindex ${ratio === null ? "--" : `${ratio}%`}, diagnostischer Wolkeneffekt ${p(observed)}, Gewicht ${weight}%, Datenalter ${age === null ? "--" : `${age} Min.`}. Dies ist eine aus Strahlung abgeleitete Diagnose und keine direkte Level-2-Wolkenmaske.`;
    }
    if (radiationBounded && lang !== "en" && lang !== "ru" && lang !== "de") {
      const lead = meta.directSun === true
        ? `Işınım tanısı güneşin önünü açık gösteriyor; ancak bu ölçüm gökyüzünün ne kadarının kapalı olduğunu değil güneş doğrultusunu ölçer: güneş bir boşluktan ya da ince buluttan parlayabilir ve örnek gecikmeyle gelir. Modeller daha fazla bulut gösteriyor (${p(contextCeiling)}); bu yüzden açık değer tek başına karar vermedi: gecikmiş açık uydu maskesinde olduğu gibi sonuç ${p(floorCloud)} geçiş tabanında tutuldu.`
        : `Işınım tanısı doğrudan güneş doğrulanmadan açık gösteriyor, modeller ise daha fazla bulut gösteriyor (${p(contextCeiling)}). Açık değer tek başına karar vermedi: doğrudan güneş olmayan gecikmiş açık maskede olduğu gibi ${p(effective)} model bağlamı kullanıldı.`;
      return `${lead} ${satName} ışınımı: açık-gökyüzü oranı ${ratio === null ? "--" : `%${ratio}`}, tanısal bulut etkisi ${p(observed)}, ağırlık %${weight}, veri yaşı ${age === null ? "--" : `${age} dk`}. Bu, ışınımdan türetilen tanıdır; doğrudan Level-2 bulut maskesi değildir.`;
    }
    if (lang === "en") {
      const lead = weatherPriority
        ? `The radiation-based cloud diagnostic was updated to ${p(effective)}, but a higher-priority precipitation/fog condition is active, so the main Now icon and text were preserved.`
        : meta.confirmOnly
          ? `The radiation diagnostic and Core 3 support the same ${modelBand.toLowerCase()} class; no meaningful Now correction was required.`
          : `The radiation diagnostic adjusted the Now cloud estimate from ${p(model)} to ${p(effective)} (${effectiveBand}).`;
      const sun = meta.directSun === true
        ? " Direct sunlight is also confirmed."
        : meta.directSun === false
          ? " Direct sunlight is not confirmed at the current sample."
          : "";
      return `${lead} ${satName} radiation: clear-sky index ${ratio === null ? "--" : `${ratio}%`}, diagnostic cloud effect ${p(observed)}, weight ${weight}%, data age ${age === null ? "--" : `${age} min`}.${sun} This is a radiation-derived diagnostic, not a direct Level-2 cloud mask.`;
    }
    if (lang === "ru") {
      const lead = weatherPriority
        ? `Радиационная диагностика облачности обновлена до ${p(effective)}, но активно более приоритетное явление (осадки/туман), поэтому основной значок и текст «Сейчас» сохранены.`
        : meta.confirmOnly
          ? `Радиационная диагностика и Core 3 поддерживают один класс — «${modelBand}»; существенная поправка «Сейчас» не потребовалась.`
          : `Радиационная диагностика скорректировала оценку облачности «Сейчас» с ${p(model)} до ${p(effective)} (${effectiveBand}).`;
      const sun = meta.directSun === true
        ? " Прямое солнце тоже подтверждено."
        : meta.directSun === false
          ? " В текущем образце прямое солнце не подтверждено."
          : "";
      return `${lead} Радиация ${satName}: индекс ясного неба ${ratio === null ? "--" : `${ratio}%`}, диагностический эффект облачности ${p(observed)}, вес ${weight}%, возраст данных ${age === null ? "--" : `${age} мин`}.${sun} Это диагностика по радиации, а не прямая облачная маска Level-2.`;
    }
    if (lang === "de") {
      const lead = weatherPriority
        ? `Die strahlungsbasierte Wolkendiagnose wurde auf ${p(effective)} aktualisiert; wegen einer höher priorisierten Niederschlags-/Nebelbedingung blieben Hauptsymbol und Haupttext unter „Jetzt“ erhalten.`
        : meta.confirmOnly
          ? `Strahlungsdiagnose und Core 3 stützen dieselbe Klasse „${modelBand}“; eine relevante Korrektur unter „Jetzt“ war nicht nötig.`
          : `Die Strahlungsdiagnose passte die aktuelle Wolkenschätzung von ${p(model)} auf ${p(effective)} (${effectiveBand}) an.`;
      const sun = meta.directSun === true
        ? " Direkte Sonne ist ebenfalls bestätigt."
        : meta.directSun === false
          ? " Direkte Sonne ist in der aktuellen Stichprobe nicht bestätigt."
          : "";
      return `${lead} ${satName}-Strahlung: Klarhimmelindex ${ratio === null ? "--" : `${ratio}%`}, diagnostischer Wolkeneffekt ${p(observed)}, Gewicht ${weight}%, Datenalter ${age === null ? "--" : `${age} Min.`}.${sun} Dies ist eine aus Strahlung abgeleitete Diagnose und keine direkte Level-2-Wolkenmaske.`;
    }
    const lead = weatherPriority
      ? `Işınım tabanlı bulut tanısı ${p(effective)} olarak güncellendi; ancak daha yüksek öncelikli yağış/sis durumu aktif olduğundan Şu An ana ikon ve metni korundu.`
      : meta.confirmOnly
        ? `Işınım tanısı ile Core 3 aynı “${modelBand}” sınıfını destekliyor; anlamlı bir Şu An düzeltmesi gerekmedi.`
        : `Işınım tanısı Şu An bulut tahminini ${p(model)} → ${p(effective)} (${effectiveBand}) olarak ayarladı.`;
    const sun = meta.directSun === true
      ? " Doğrudan güneş de doğrulandı."
      : meta.directSun === false
        ? " Mevcut örnekte doğrudan güneş doğrulanmadı."
        : "";
    return `${lead} ${satName} ışınımı: açık-gökyüzü oranı ${ratio === null ? "--" : `%${ratio}`}, tanısal bulut etkisi ${p(observed)}, ağırlık %${weight}, veri yaşı ${age === null ? "--" : `${age} dk`}.${sun} Bu, ışınımdan türetilen tanıdır; doğrudan Level-2 bulut maskesi değildir.`;
  }

  return {
    MIN_CLEAR_SKY_WM2,
    MAX_FRESH_AGE_MINUTES,
    DIRECT_SUN_DNI_WM2,
    MASK_CONFLICT_OBSERVED_MIN,
    MASK_CONFLICT_CORE_MAX,
    MASK_CONFLICT_BEST_MAX,
    MASK_CONFLICT_DELTA_MIN,
    NIGHT_MASK_CONFLICT_OBSERVED_MIN,
    NIGHT_MASK_CONFLICT_GULF_MIN,
    NIGHT_MASK_CONFLICT_MIN_SOURCES,
    NIGHT_MASK_CONFLICT_CEILING_MAX,
    NIGHT_MASK_GULF_MAX_WEIGHT,
    CONSENSUS_CLOUD_MIN,
    DELAYED_CLEAR_MASK_MAX,
    FES_PUBLICATION_LAG_MINUTES,
    DELAYED_CLEAR_MASK_MIN_AGE_MINUTES,
    DELAYED_CLEAR_MASK_MAX_WEIGHT,
    DELAYED_CLEAR_CONTEXT_MIN,
    DELAYED_CLEAR_CONTEXT_DELTA_MIN,
    CLOUD_DISPLAY_BAND_BOUNDS,
    coreDisplayMajority,
    cloudMaskConflictDiagnostics,
    DAY_CLOUD_MASK_WEIGHT,
    MAX_CLOUD_MASK_AGE_MINUTES,
    hasRealNumber,
    calculateHaurwitzClearSky,
    cloudPercentFromRadiation,
    buildSatelliteObservation,
    cloudMaskCloudFraction,
    cloudMaskClassFromRgb,
    CLM_CATEGORY,
    classifyCategoricalCloudMaskValues,
    classifyCloudMaskImageData,
    buildCloudMaskObservation,
    cloudBandKey,
    skyOpacityCloud,
    skyClassCloud,
    skyClassCloudForObservation,
    delayedClearDaySkyClassCloud,
    nightAreaCloudObservation,
    NIGHT_AREA_FOOTPRINT,
    dayMaskCompositionClassCloud,
    DAY_MASK_CLASS_SOURCE,
    strongCoreMidCloud,
    STRONG_LOW_MID_CLOUD_MIN,
    THIN_HIGH_PRESENTATION_HIGH_MIN,
    thinHighPresentationApplies,
    SKY_OPACITY_LAYER_WEIGHTS,
    LAYER_CONSISTENCY_TOLERANCE,
    cloudBandLabel,
    formatCloudCalibrationReason,
    currentSkyCondition,
    isImportantWeather,
    applyObservationToCurrent,
    buildModelFallbackObservation,
    applyModelFallbackToCurrent,
    // v10.8.44: index.html son uydu gozlemini yeniden kullanirken AYNI tazelik
    // sinirlarini uygular (kopya sabit tutulmaz).
    MAX_CLOUD_MASK_AGE_MINUTES,
    MAX_FRESH_AGE_MINUTES,
    UNIVERSAL_CLOUD_CONSENSUS_VERSION: "v10.8.17"
  };
});
