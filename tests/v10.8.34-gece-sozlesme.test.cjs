#!/usr/bin/env node
/*
 * v10.8.34 — GECE SOZLESMESI kalici regresyon testi.
 *
 * NEDEN VAR (olculmus kusur):
 * v10.8.33, kapaniklik kalibrasyonunu geceye acarken `confirmOnly` kisa devresini
 * de kapatti. `confirmOnly` TEK bir boolean olarak IKI ayri karari birlikte
 * tutuyordu: (a) SAYI degismesin, (b) ETIKET degismesin. Kalibrasyonun hedefi
 * yalniz ETIKET oldugu halde, bayragi acmak SAYIYI da kaydiriyordu.
 *
 * SAHA/VAKA OLCUMU (20.09.2026 20:15, Bandirma; uydu %100, model %89,
 * katmanlar alcak 0 / orta 0 / yuksek 100 -> opaklik %55, agirlik 0,75,
 * is_day=false; bagimsiz referans MGM 5/8 okta ~%63 "Cok Bulutlu"):
 *     v10.8.31 CANLI -> sayi 89, "Kapali / Cok Bulutlu"
 *     v10.8.32       -> sayi 89, "Kapali / Cok Bulutlu"
 *     v10.8.33       -> sayi 97, "Cok Bulutlu"   <-- SAYI SOZLESMESI IHLALI
 *     v10.8.34       -> sayi 89, "Cok Bulutlu"   <-- ikisi birden DOGRU
 * v33'un kendi kaynak kodu "SAYISAL `effectiveCloud` (gece fuzyonu v10.8.16/17)
 * AYNEN korunur" diyordu; 89 -> 97 bu sozlesmeyi cigniyordu.
 *
 * KILITLENEN SOZLESME:
 *   1. Gece sayisal `effectiveCloud` v10.8.32 davranisindan SAPMAZ (89 kalir).
 *   2. Gece ETIKETI kapaniklik kalibrasyonundan gelir (sirrus -> "Cok Bulutlu",
 *      "Kapali" DEGIL).
 *   3. GUNDUZ davranisi v10.8.33 ile BIREBIR AYNI kalir (regresyon yok).
 *   4. Gercekten kapali gece gokyuzu "Kapali" KALIR (yanlis-acik yok).
 *   5. Gece kiyasi KATMANLARI SAGLAYAN kaynak olmali (Pasabayir kaniti, v33).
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

/* `cur()` icindeki sayi, gozlemin `modelCloud`unu TEMSIL EDER (gercek
 * uygulamada `current.cloudCover` modelin anlik degeridir ve `confirmOnly`
 * dalinda `effectiveCloud = modelCloud` olur). Canli Bandirma vaka olcumu
 * model %89 idi; bu yuzden varsayilan 89'dur. Test ile gozlem AYNI model
 * degerini paylasmali, aksi halde harness kendi kendini yaniltir. */
function uygula(obs, isDay, cloud = 89) {
  const fn = obs.kind === 'model-fallback' ? RC.applyModelFallbackToCurrent : RC.applyObservationToCurrent;
  return fn(cur(cloud), JSON.parse(JSON.stringify(obs)), isDay);
}

// ---- CANLI BANDIRMA GECE VAKASI (tasfiye edilmis saha girdisi) ----
const BANDIRMA_GECE = {
  kind: 'cloud-mask', usableForCloud: true, fresh: true,
  observedCloud: 100, localCloudPct: 100, cloudPct: 100, centerCloud: true, transition: false,
  observationPeriod: 'night', satelliteWeight: 0.75, ageMinutes: 30,
  directSun: null, directSunAgeMinutes: null,
  bestMatchCloud: 100, bestMatchLowCloud: 0, bestMatchMidCloud: 0, bestMatchHighCloud: 100,
  modelFallbackCloud: 89, satelliteName: 'Meteosat-0° (FES)', spatialRadiusKm: 3
};
// ---- PASABAYIR GECE SIRRUS (v33 kapi kaniti) ----
const PASABAYIR_GECE = {
  ...BANDIRMA_GECE, bestMatchCloud: 59, bestMatchLowCloud: 0, bestMatchMidCloud: 0,
  bestMatchHighCloud: 59, modelFallbackCloud: 59, ageMinutes: 21
};
// ---- GUNDUZ KONTROL VAKALARI ----
const TR_SIRRUS_GUNDUZ = {
  ...BANDIRMA_GECE, observationPeriod: 'day', satelliteWeight: 0.50, ageMinutes: 24,
  observedCloud: 99, localCloudPct: 99, cloudPct: 99,
  bestMatchCloud: 99, bestMatchLowCloud: 22, bestMatchMidCloud: 0, bestMatchHighCloud: 92
};
const TR_KAPALI_GUNDUZ = {
  ...TR_SIRRUS_GUNDUZ, observedCloud: 100, localCloudPct: 100, cloudPct: 100, directSun: false,
  bestMatchCloud: 100, bestMatchLowCloud: 100, bestMatchMidCloud: 0, bestMatchHighCloud: 100
};
const GECE_KAPALI = {
  ...BANDIRMA_GECE, bestMatchLowCloud: 100, bestMatchMidCloud: 100, bestMatchHighCloud: 100
};

// ============================================================
// 1) SAYI SOZLESMESI — gece sayisi v10.8.32 davranisindan sapmamali
// ============================================================
kontrol('1. GECE: sayisal deger 89 KORUNUR (v33 ihlali 97 idi)', () => {
  const r = uygula(BANDIRMA_GECE, false);
  assert.strictEqual(r.cloudCover, 89,
    `gece sayisi ${r.cloudCover} — v33 sozlesmesi geregi 89 olmali (v10.8.16/17 fuzyonu korunur)`);
});
kontrol('2. GECE: sayi, kod yorumundaki sozlesmeyle uyumlu (fuzyon 0,75/0,25)', () => {
  /* 100*0,75 + 89*0,25 = 97 (fuzyon) | confirmOnly dalinda modelCloud = 89.
   * v10.8.34 confirmOnly dalini KORUR; bu yuzden beklenen 89'dur, 97 degil. */
  const r = uygula(BANDIRMA_GECE, false);
  assert.notStrictEqual(r.cloudCover, 97,
    `gece sayisi fuzyona kaymis (97) — confirmOnly kisa devresi kaybolmus`);
});
kontrol('3. GECE KAPALI: sayi 89, etiket "Kapalı" (yanlis-acik yok)', () => {
  const r = uygula(GECE_KAPALI, false);
  assert.strictEqual(r.cloudCover, 89, `sayi ${r.cloudCover}`);
  assert.strictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `gercek kapali gece "${r.condition.text}" gorunuyor`);
});

// ============================================================
// 2) ETIKET SOZLESMESI — kalibrasyon gece etiketine ULASMALI
// ============================================================
kontrol('4. GECE: sirrus "Kapalı" DEGIL (kalibrasyon etikete ulasiyor)', () => {
  const r = uygula(BANDIRMA_GECE, false);
  assert.notStrictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `gece sirrus hala "Kapalı" — kalibrasyon etikete ulasmiyor`);
});
kontrol('5. GECE: sirrus etiketi "Cok Bulutlu" (opaklik %55 bandi)', () => {
  const r = uygula(BANDIRMA_GECE, false);
  assert.strictEqual(r.condition.text, 'Çok Bulutlu',
    `beklenen "Çok Bulutlu", gelen "${r.condition.text}"`);
});
kontrol('6. GECE: sayi DEGISMEDEN etiket duzeliyor (ayni cagride)', () => {
  /* v10.8.33'un hatasi tam buydu: etiketi duzeltmek sayiyi bozuyordu.
   * Bu kontrol ikisini TEK cagride birlikte ister. */
  const r = uygula(BANDIRMA_GECE, false);
  assert.strictEqual(r.cloudCover, 89, `sayi bozuldu: ${r.cloudCover}`);
  assert.strictEqual(r.condition.text, 'Çok Bulutlu', `etiket: ${r.condition.text}`);
});

// ============================================================
// 3) GUNDUZ DEGISMEZLIGI — yama gunduz davranisina DOKUNMAZ
// ============================================================
kontrol('7. GUNDUZ: sirrus sayisi ve etiketi sabit (94 -> "Cok Bulutlu")', () => {
  /* 99*0,50 + 89*0,50 = 94 (fuzyon, agirlik 0,50). Yamadan ONCE ve SONRA ayni. */
  const r = uygula(TR_SIRRUS_GUNDUZ, true);
  assert.strictEqual(r.cloudCover, 94, `gunduz sayi ${r.cloudCover} (beklenen 94)`);
  assert.strictEqual(r.condition.text, 'Çok Bulutlu', `gunduz etiket "${r.condition.text}"`);
});
kontrol('8. GUNDUZ: gercek kapali gokyuzu "Kapalı" KALIR', () => {
  const r = uygula(TR_KAPALI_GUNDUZ, true);
  assert.strictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `gunduz yanlis-acik: "${r.condition.text}"`);
});
kontrol('9. GUNDUZ: gece yamasi kapali kalir (skyClassCorrects daima false)', () => {
  /* Gunduz `confirmOnly` true iken `band(skyClassForConfirm) === modelBand` ve
   * son `skyClassCloud` da ayni girdiden (modelCloud) turedigi icin
   * `skyClassBand !== modelBand` DAIMA false olur. Bu kontrol o invaryanti
   * kilitler: gunduz ozet etiketi kalibrasyondan gelse de SAYI sabit kalmali. */
  const r = uygula(TR_SIRRUS_GUNDUZ, true);
  assert.strictEqual(r.cloudCover, 94, `gunduz sayi kaydi: ${r.cloudCover}`);
});

// ============================================================
// 4) KAPI SOZLESMESI — v33'ten devralinan Pasabayir kaniti
// ============================================================
kontrol('10. GECE: kiyas KATMANLARI SAGLAYAN kaynak (Pasabayir kaniti)', () => {
  const r = uygula(PASABAYIR_GECE, false);
  const d = r.currentCloudObservation || {};
  assert.ok(d.skyClassCloud < 51,
    `sinif girdisi ${d.skyClassCloud} — "Cok Bulutlu" bandina firlamis; kapi haksiz kapanmis olabilir`);
  assert.ok(d.skyClassCloud >= 26,
    `sinif girdisi ${d.skyClassCloud} — "Parcali" bandinin altina inmis`);
});
kontrol('11. GECE: Pasabayir etiketi "Parcali Bulutlu" (MGM 4/8 okta ile uyumlu)', () => {
  const r = uygula(PASABAYIR_GECE, false);
  assert.strictEqual(r.condition.text, 'Parçalı Bulutlu',
    `ekran "${r.condition.text}"; MGM 4/8 okta ve gozle uyumlu olan "Parçalı Bulutlu"`);
});

// ============================================================
// 5) IKI YOL — uydu ve model yolu gece sozlesmesine uymali
// ============================================================
const ABD_SIRRUS_GECE = {
  kind: 'model-fallback', usableForCloud: true,
  effectiveCloud: 96, modelCloud: 96,
  bestMatchCloud: 96, bestMatchLowCloud: 4, bestMatchMidCloud: 8, bestMatchHighCloud: 94,
  modelSpread: 6, confidence: 'normal'
};
kontrol('12. MODEL yolu (gece): sirrus "Kapalı" DEGIL', () => {
  const r = uygula(ABD_SIRRUS_GECE, false);
  assert.notStrictEqual(r.condition.text, 'Kapalı / Çok Bulutlu',
    `model yolunda gece duzeltmesi ulasmiyor: ${r.condition.text}`);
});
kontrol('13. MODEL yolu (gece): sayi korunur (96)', () => {
  const r = uygula(ABD_SIRRUS_GECE, false);
  assert.strictEqual(r.cloudCover, 96, `model yolu gece sayisi ${r.cloudCover} (beklenen 96)`);
});

console.log(`\n${'='.repeat(64)}`);
console.log(`v10.8.34 gece sozlesmesi: ${gecen}/${gecen + bulgular.length} GECEN`);
if (bulgular.length) {
  console.log(`\nBULGULAR (${bulgular.length}):`);
  bulgular.forEach(b => console.log('  ✗ ' + b));
  console.log('\nGECE SOZLESMESI: BASARISIZ');
  process.exit(1);
}
console.log('GECE SOZLESMESI: TAMAM');
