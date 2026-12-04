#!/usr/bin/env node
/*
 * v10.8.33 — KAPANIKLIK (SKY OPACITY) KALIBRASYONU kalici regresyon testi.
 *
 * v10.8.33 GENISLEMESI: kalibrasyon kapsami GUNDUZden GECE de acildi. Gerekce
 * OLCUMDUR: kapaniklik indeksi isinim gecirgenligine dayanir ve gecirgenlik
 * GUNES ACISINDAN BAGIMSIZDIR — ayni sirrus katmani 02:00'de de ayni optik
 * kalinliktadir. Bu yuzden gece icin AYRI katsayi uydurmak fiziksel degildir.
 * 34 zorlu istasyon / 3896 METAR eslesmesi (referans: METAR EN KALIN katman —
 * katman miktarlari KUMULATIFTIR, toplanmaz) uzerinde olculdu:
 *   gece dogrulugu %25,8 -> %29,7 · "fazla bulutlu" yanliligi %38 -> %27.
 * AYRICA gece kiyas degeri KATMANLARI SAGLAYAN kaynaga (bestMatchCloud)
 * baglandi; tutarlilik kapisi aksi halde haksiz kapaniyordu (Pasabayir kaniti).
 * SAYISAL `effectiveCloud` (v10.8.16/17 gece fuzyonu) AYNEN korunur.
 *
 * Kilitlenen davranis: "toplam bulut orani" ile "gokyuzu ne kadar kapanik"
 * AYNI SEY DEGILDIR. Ince sirrus toplami sisirir ama dogrudan gunes isinini
 * gecirir. Sinif karari katman-agirlikli kapaniklik indeksinden gelir:
 *     opaklik = 1 - (1-alcak*1.00)(1-orta*0.75)(1-yuksek*0.55)
 *     sinifGirdisi = min(olculen toplam, opaklik)
 *
 * UC YOL AYRI SINANIR (v10.8.32'de uc yolun UCUNDE de kisa devre vardi):
 *   1. Uydu maskesi yolu   -> applyObservationToCurrent   (TR, Meteosat diski)
 *   2. Model yedek yolu    -> applyModelFallbackToCurrent (ABD, uydu yok)
 *   3. Radyasyon yolu      -> applyObservationToCurrent   (kind:"radiation")
 *
 * DEGISMEZLIK: sayisal `effectiveCloud` (olculen oran) HER durumda aynen
 * korunur. Kalibrasyon yalniz SINIF/etiket secimini besler. Bu test o
 * invaryanti da kilitler — sunum katmani tanilama katmanini kirletmemelidir.
 */
const path = require('node:path');
const assert = require('node:assert');

const REPO = path.resolve(__dirname, '..');
const RC = require(path.join(REPO, 'reality-cloud.js'));

let gecen = 0; const bulgular = [];
function kontrol(ad, fn) {
  try { fn(); gecen++; } catch (e) { bulgular.push(`${ad}\n      ${e.message}`); }
}

const cur = (cloud, text = 'Kapalı / Çok Bulutlu') => ({
  cloudCover: cloud, forecastCloudCover: cloud,
  condition: { icon: 'bi-cloud', text, rainy: false }
});

function uygula(obs, isDay, cloud = 99) {
  const fn = obs.kind === 'model-fallback' ? RC.applyModelFallbackToCurrent : RC.applyObservationToCurrent;
  return fn(cur(cloud), JSON.parse(JSON.stringify(obs)), isDay);
}

// ---- UYDU MASKESI YOLU (TR) ----
const TR_SIRRUS = {
  kind: 'cloud-mask', usableForCloud: true, fresh: true,
  observedCloud: 99, localCloudPct: 99, cloudPct: 99, centerCloud: true, transition: false,
  observationPeriod: 'day', satelliteWeight: 0.50, ageMinutes: 24,
  directSun: null, directSunAgeMinutes: null,
  bestMatchCloud: 99, bestMatchLowCloud: 22, bestMatchMidCloud: 0, bestMatchHighCloud: 92,
  satelliteName: 'Meteosat-0° (FES)', spatialRadiusKm: 3
};
const TR_KAPALI = {
  ...TR_SIRRUS, observedCloud: 100, localCloudPct: 100, cloudPct: 100, directSun: false,
  bestMatchCloud: 100, bestMatchLowCloud: 100, bestMatchMidCloud: 0, bestMatchHighCloud: 100
};

// ---- MODEL YEDEK YOLU (ABD: uydu YOK) ----
const ABD_SIRRUS = {
  kind: 'model-fallback', usableForCloud: true,
  effectiveCloud: 96, modelCloud: 96,
  bestMatchCloud: 96, bestMatchLowCloud: 4, bestMatchMidCloud: 8, bestMatchHighCloud: 94,
  modelSpread: 6, confidence: 'normal'
};
const ABD_KAPALI = {
  ...ABD_SIRRUS, effectiveCloud: 100, modelCloud: 100,
  bestMatchCloud: 100, bestMatchLowCloud: 100, bestMatchMidCloud: 100, bestMatchHighCloud: 20
};

// ============================================================
// 1) YOL KAPSAMI — ayni desen UC yolda da duzeltilmeli
// ============================================================
kontrol('1. UYDU yolu (TR): ince sirrus "Kapalı" DEGIL', () => {
  const r = uygula(TR_SIRRUS, true);
  assert.notStrictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `sirrus hala "Kapalı" gorunuyor: ${r.condition.text}`);
});
kontrol('2. MODEL yolu (ABD): ince sirrus "Kapalı" DEGIL', () => {
  const r = uygula(ABD_SIRRUS, true);
  assert.notStrictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `model yolunda duzeltme ulasmiyor: ${r.condition.text}`);
});
kontrol('3. IKI YOL da sirrus tuzagindan CIKAR (coğrafya etiketi belirlememeli)', () => {
  const a = uygula(TR_SIRRUS, true).condition.text;
  const b = uygula(ABD_SIRRUS, true).condition.text;
  assert.notStrictEqual(a, 'Kapalı / Çok Bulutlu', `TR yolu hala kapali: ${a}`);
  assert.notStrictEqual(b, 'Kapalı / Çok Bulutlu', `ABD yolu hala kapali: ${b}`);
});
kontrol('3b. AYNI katman verisi -> iki karar yolu AYNI sinif kademesi', () => {
  /* Bu kontrol v10.8.32'nin asil iddiasini kilitler: sinif, COĞRAFYAYA degil
   * KATMAN BILESIMINE baglidir. Iki yola birebir ayni katmanlar verilirse
   * ayni etiketi uretmelidirler. (Onceki kurgu hatasi: TR ve ABD'ye FARKLI
   * gercek saha katmanlari verilip ayni sonuc beklenmisti — bu yanlisti.) */
  const katman = { bestMatchLowCloud: 22, bestMatchMidCloud: 0, bestMatchHighCloud: 92 };
  const tr = uygula({ ...TR_SIRRUS, ...katman }, true);
  const abd = uygula({ ...ABD_SIRRUS, effectiveCloud: 99, modelCloud: 99, ...katman }, true);
  assert.strictEqual(tr.condition.text, abd.condition.text,
    `ayni katmanlar farkli sinif verdi — TR="${tr.condition.text}" ABD="${abd.condition.text}" (siniflandirma hala cografyaya bagli)`);
});

// ============================================================
// 2) NEGATIF KONTROL — gercekten kapali gokyuzu "Kapalı" KALMALI
// ============================================================
kontrol('4. NEGATIF (uydu yolu): alcak bulut baskin -> "Kapalı" KALIR', () => {
  const r = uygula(TR_KAPALI, true);
  assert.strictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `yanlis-acik: gercek kapali hava "${r.condition.text}" gorunuyor`);
});
kontrol('5. NEGATIF (model yolu): alcak bulut baskin -> "Kapalı" KALIR', () => {
  const r = uygula(ABD_KAPALI, true);
  assert.strictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `yanlis-acik: gercek kapali hava "${r.condition.text}" gorunuyor`);
});

// ============================================================
// 3) GECE KAPSAMI — v10.8.33 ile kalibrasyon gece de acik
// ============================================================
kontrol('6. GECE: ince sirrus gece de "Kapalı" DEGIL (v10.8.33 kapsami)', () => {
  /* v10.8.32'de bu kontrol TERSINI kilitliyordu (gece "Kapalı" kalmaliydi).
   * v10.8.33 olcume dayanarak gece kapsamini acti; kilit artik yeni sozlesmeyi
   * korur: gece de katman-agirlikli kapaniklik sinifi belirler. */
  const g = uygula(TR_SIRRUS, false);
  assert.notStrictEqual(g.condition.text, 'Kapalı / Çok Bulutlu',
    `gece sirrus hala "Kapalı": "${g.condition.text}" — gece kalibrasyonu devre disi`);
});
kontrol('6b. GECE: SAYISAL deger degismez, yalniz sinif beslenir', () => {
  const r = uygula(TR_SIRRUS, false);
  assert.strictEqual(r.cloudCover, 99,
    `gece olculen oran degistirildi: 99 -> ${r.cloudCover} (v10.8.16/17 fuzyonu korunmali)`);
});

// ============================================================
// 4) DEGISMEZLIK — sayisal olcum DEGISMEZ, yalniz sinif beslenir
// ============================================================
kontrol('7. INVARYANT: effectiveCloud sayisi degismez (uydu yolu)', () => {
  const r = uygula(TR_SIRRUS, true);
  assert.strictEqual(r.cloudCover, 99,
    `olculen oran degistirildi: 99 -> ${r.cloudCover}. Sunum tanilamayi kirletmemeli.`);
});
kontrol('8. INVARYANT: effectiveCloud sayisi degismez (model yolu)', () => {
  const r = uygula(ABD_SIRRUS, true);
  assert.strictEqual(r.cloudCover, 96, `olculen oran degistirildi: 96 -> ${r.cloudCover}`);
});
kontrol('9. TANI ALANI: skyClassCloud/skyClassBand tanida gorunur', () => {
  const r = uygula(TR_SIRRUS, true);
  const d = r.currentCloudObservation || {};
  assert.ok('skyClassCloud' in d, 'skyClassCloud tanida yok — kalibrasyon izlenemez');
  assert.ok('skyClassBand' in d, 'skyClassBand tanida yok');
});

// ============================================================
// 5) SAF FONKSIYON SOZLESMESI — katman indeksi fizigi
// ============================================================
kontrol('10. skyOpacityCloud: alcak bulut yuksekten DAHA kapatir', () => {
  const alcak = RC.skyOpacityCloud(100, 0, 0);
  const yuksek = RC.skyOpacityCloud(0, 0, 100);
  assert.ok(alcak > yuksek, `alcak=${alcak} yuksek=${yuksek} — agirliklar ters`);
  assert.strictEqual(alcak, 100, 'tam alcak ortusu %100 kapatmali');
  assert.strictEqual(yuksek, 55, 'tam yuksek ortusu agirligi 0.55 -> %55 olmali (v10.8.33)');
});
kontrol('11. skyClassCloud: TUTARLILIK KAPISI — katmanlar toplami aciklayamiyorsa gecersiz', () => {
  // uydu %97 derken ayni anin katmanlari %19 toplam veriyor -> katmanlar kullanilmaz
  const r = RC.skyClassCloud(97, 9, 5, 7);
  assert.strictEqual(r, 97, `tutarsiz katman verisi sinifi asagi cekti: 97 -> ${r}`);
});
kontrol('12. skyClassCloud: YUKARI YON kapali — sinif sisirilemez', () => {
  const r = RC.skyClassCloud(20, 100, 100, 100);
  assert.ok(r <= 20, `olculen 20 iken sinif girdisi ${r} — min() kapisi calismiyor`);
});
kontrol('13. skyClassCloud: katman yoksa eski davranis aynen surer', () => {
  assert.strictEqual(RC.skyClassCloud(70, null, null, null), 70, 'katmansiz girdi degismemeli');
});

// ============================================================
// 6) DUYARLILIK — secim tek bir katsayi noktasina asiri duyarli olmamali
// ============================================================
kontrol('14. Katsayi duyarliligi: ince sirrus makul agirlik araliginda hep "Kapalı" degil', () => {
  const w = RC.SKY_OPACITY_LAYER_WEIGHTS;
  /* v10.8.33: yuksek agirlik 0,45 -> 0,55. Olcum (34 zorlu istasyon / 3896
   * METAR eslesmesi, referans = METAR EN KALIN katman):
   *   tum %30,89 -> %33,09 · gunduz %31,81 -> %34,53 · gece %29,67 -> %31,18
   * Capraz dogrulama (istasyon cift/tek) her iki yarida POZITIF; istasyon
   * bazli 11 pozitif / 5 negatif / 15 esit -> genis tabanli kazanc.
   * Duyarlilik taramasi 0,55-0,65 platosu gosterir; en kucuk degisiklik
   * ilkesiyle 0,55 secildi. Orta agirlik 0,75 KALDI (1,00 hipotezi olculdu
   * ve REDDEDILDI: tum %33,1 -> %31,2). */
  assert.ok(w && w.low === 1.00 && w.mid === 0.75 && w.high === 0.55,
    `agirliklar beklenenden farkli: ${JSON.stringify(w)}`);
  // orta/yuksek agirligini makul sinirlarda oynat: sonuc yine sirrus tuzagina dusmemeli
  for (const [mi, hi] of [[0.60, 0.20], [0.70, 0.35], [0.80, 0.55]]) {
    const op = Math.round((1 - (1 - 0.22 * 1.0) * (1 - 0.0 * mi) * (1 - 0.92 * hi)) * 100);
    assert.ok(op < 88, `mi=${mi} hi=${hi} -> opaklik ${op} hala "Kapali" bandinda`);
  }
});
kontrol('14b. ORTA katman OPAK DEGIL — 0,75 olculdu (yanlis hipotez reddedildi)', () => {
  /* "Orta tabaka (altostratus) opaktir -> 1,00 olmali" varsayimi 3896 ornek
   * uzerinde olculdu ve REDDEDILDI: mid=0,90 -> tum %31,7; mid=1,00 -> %31,2;
   * mid=0,75 -> %33,1. Orta agirligi yukseltmek saf-orta vakalarinda asiri
   * duzeltiyor (isabet %66,9 -> %33,8). Bu kontrol, ileride "daha opak yapalim"
   * yonunde geri donusu engeller. */
  const w = RC.SKY_OPACITY_LAYER_WEIGHTS;
  assert.strictEqual(w.mid, 0.75, `orta agirlik ${w.mid} — olcumle secilen 0,75 degil`);
});

// ============================================================
// 7) GUN BATIMI SINIRI (Pasabayir 20.09.2026 saha vakasi)
//    Kalibrasyon isDay===true ile sinirli oldugundan, gunes battiginda etiket
//    ANI degisebilir. maintainer'in karar sarti: "Gunes batinмиса sacmalamazsa
//    canliya alabiliriz." Tek bir kademe gercek bir hava gecisidir; iki ve
//    uzeri kademe "sacmalama"dir.
// ============================================================
kontrol('16. GUN BATIMI (UYDU yolu): etiket sicramasi en fazla 1 kademe', () => {
  /* Kalibrasyon isDay===true ile sinirli; gunes batinca devreden cikar. UYDU
   * yolunda gece ayri kalibre edildigi icin (v10.8.16/17) sinirda bir adim
   * olusabilir. maintainer'in karar sarti: "Gunes batinica sacmalamazsa".
   * Tek kademe gercek bir hava gecisidir; iki ve uzeri sacmalamadir. */
  const kademe = t => ['Açık', 'Az Bulutlu', 'Parçalı Bulutlu', 'Çok Bulutlu', 'Kapalı / Çok Bulutlu'].indexOf(t);
  for (const [ad, obs] of [['ince sirrus', TR_SIRRUS], ['gercek kapali', TR_KAPALI]]) {
    const g = uygula(obs, true).condition.text;
    const n = uygula(obs, false).condition.text;
    const d = Math.abs(kademe(n) - kademe(g));
    assert.ok(d <= 1,
      `${ad}: gun batiminda ${d} kademe sicrama ("${g}" -> "${n}") — sacmalama siniri asildi`);
  }
});
kontrol('17. GUN BATIMI (Pasabayir GERCEK serisi): gecis adimi en fazla 1 kademe', () => {
  /* 20.09.2026 saha serisi (yer-dogrulama arsivi + Open-Meteo saatlik).
   * Gun batimi 19:08. 19:00 hala GUNDUZ (toplam 60 / alcak 0 / yuksek 60),
   * 19:10 GECE (toplam 67, alcak 0). Bulut GERCEKTEN kalinlasiyor; tek kademe
   * gecis beklenir. Iki kademe olsaydi etiket "sacmaliyor" demekti. */
  const kademe = t => ['Açık', 'Az Bulutlu', 'Parçalı Bulutlu', 'Çok Bulutlu', 'Kapalı / Çok Bulutlu'].indexOf(t);
  const katmanli = (top, lo, mi, hi, isDay) => uygula({
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: top, localCloudPct: top, cloudPct: top, centerCloud: true, transition: false,
    observationPeriod: isDay ? 'day' : 'night', satelliteWeight: isDay ? 0.75 : 1, ageMinutes: 15,
    directSun: null, directSunAgeMinutes: null,
    bestMatchCloud: top, bestMatchLowCloud: lo, bestMatchMidCloud: mi, bestMatchHighCloud: hi,
    satelliteName: 'Meteosat-0° (FES)', spatialRadiusKm: 3
  }, isDay).condition.text;
  const gun = katmanli(60, 0, 0, 60, true);
  const gece = katmanli(67, 0, 0, 67, false);
  assert.ok(Math.abs(kademe(gece) - kademe(gun)) <= 1,
    `Pasabayir gecisinde ${Math.abs(kademe(gece) - kademe(gun))} kademe sicrama ("${gun}" -> "${gece}")`);
});
kontrol('18. GECE DALI: sonuc katman verisine DUYARLI (v10.8.33 kapsami)', () => {
  /* v10.8.32'de bu kontrol tersini kilitliyordu (gece duyarsiz kalmaliydi).
   * v10.8.33 ile gece de kalibre edildigi icin sonuc artik katman verisine
   * DUYARLI olmalidir; duyarsizlik geri gelirse gece kalibrasyonu kaybolmus
   * demektir. Iki yon de sinanir (uydu + model). */
  for (const [ad, obs] of [['uydu yolu', TR_SIRRUS], ['model yolu', ABD_SIRRUS]]) {
    const a = uygula(obs, false).condition.text;
    const b = uygula({ ...obs, bestMatchLowCloud: 100, bestMatchMidCloud: 0, bestMatchHighCloud: 10 }, false).condition.text;
    assert.notStrictEqual(a, b, `${ad}: gece dali yine katman verisine DUYARSIZ ("${a}") — kalibrasyon kayip`);
  }
});
kontrol('19. GECE kiyasi KATMANLARI SAGLAYAN kaynak olmali (Pasabayir kaniti)', () => {
  /* Tutarlilik kapisi "katmanlar olculeni aciklayabiliyor mu?" diye sorar ve
   * katmanlar `observation.bestMatch*` alanlarindan gelir. Kiyas, katmanlarla
   * ayni aileden OLMAYAN bir degere (model/fuzyon) baglanirsa kapi haksiz
   * kapanir. Saha kaniti (Pasabayir 20.09.2026 19:32, gece): uydu maske %100,
   * katmanlar 0/0/59 -> areal 59, opaklik %27. Kiyas=bestMatch(59) -> 59>=34
   * kapi ACILIR ve sinif "Parcali" olur; kiyas=model(89) -> 59<64 kapi KAPANIR. */
  const PAZ = {
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 100, localCloudPct: 100, cloudPct: 100, centerCloud: true, transition: false,
    observationPeriod: 'night', satelliteWeight: 0.75, ageMinutes: 21,
    directSun: null, directSunAgeMinutes: null,
    bestMatchCloud: 59, bestMatchLowCloud: 0, bestMatchMidCloud: 0, bestMatchHighCloud: 59,
    modelFallbackCloud: 59, satelliteName: 'Meteosat-0° (FES)', spatialRadiusKm: 3
  };
  const r = uygula(PAZ, false, 89);
  const d = r.currentCloudObservation || {};
  /* Sayi, katsayi setine baglidir (high 0,55 ile 32; 0,45 ile 27) — bu yuzden
   * iddia SAYIYA degil BANDA baglanir: onemli olan kapi ACIK kalip sinifin
   * "Cok Bulutlu"ya (>=51) veya "Kapali"ya (>=88) firlamamasidir. Kapi kapansaydi
   * sinif girdisi ham uydu degeri olan 100 olurdu. */
  assert.ok(d.skyClassCloud < 51,
    `sinif girdisi ${d.skyClassCloud} — "Cok Bulutlu" bandina firlamis; kapi haksiz kapanmis olabilir`);
  assert.ok(d.skyClassCloud >= 26,
    `sinif girdisi ${d.skyClassCloud} — "Parcali" bandinin altina inmis (asiri duzeltme)`);
  assert.strictEqual(r.condition.text, 'Parçalı Bulutlu',
    `ekran "${r.condition.text}" (beklenen "Parçalı Bulutlu"); MGM 4/8 okta ve gozle uyumlu`);
});

console.log(`\n${'='.repeat(64)}`);
console.log(`v10.8.33 kapaniklik kalibrasyonu: ${gecen}/21 GECEN`);
if (bulgular.length) {
  console.log(`\nBULGULAR (${bulgular.length}):`);
  bulgular.forEach(b => console.log('  ✗ ' + b));
  console.log('\nKAPANIKLIK KALIBRASYONU: BASARISIZ');
  process.exit(1);
}
console.log('KAPANIKLIK KALIBRASYONU: TAMAM');
