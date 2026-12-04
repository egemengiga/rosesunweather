/* v10.8.17 — EVRENSEL VE SAAT BAĞIMSIZ BULUT FÜZYON MOTORU TEST SUITE
 *
 * SAHA VAKALARI VE DİYURNAL FAZLAR (Gece, Gündüz, Şafak, Akşamüstü, Öğle):
 * 1) Bandırma 00:22 Gece: Maske %97 iken modeller %10 -> Parçalı Bulutlu %36 (aşırı bulutlu önlendi).
 * 2) Bandırma 04:03 Gece: Maske %0 iken modeller %50 (METAR SCT100) -> Parçalı Bulutlu %50 (kör açık susturuldu).
 * 3) Alacakaranlık / Akşamüstü: Güneş ufukta (directSun: false), maske %2, modeller %55 -> modeller korundu.
 * 4) Şafak / Gün Doğumu: directSun: false, maske %92, modeller %10 -> dengeli füzyon (aşırı kapalı önlendi).
 * 5) Gündüz Doğrudan Güneş: directSun: true, maske %97, modeller %3 -> karantinayla %3 Açık (v10.7.50).
 * 6) Delhi Gece Fırtınası: METAR BKN090+CB+TSRA, modeller %9, maske %100 -> fırtına korundu (bulut >= 26).
 * 7) Nairobi Tek Model: Modeller tek başına uyduyu geçersiz kılamaz -> uydu otoritesi korundu.
 * 8) Gerçekten Açık Gece: Maske %0, modeller %5 -> Açık %0-5 (yoktan bulut uydurulmaz).
 * 9) Gerçekten Bulutlu Gece: Maske %95, modeller %85 -> Kapalı >= %88.
 * 10) Sürüm ve sözleşme dışa aktarımları.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const R = require(path.resolve(__dirname, '..', 'reality-cloud.js'));

let n = 0;
const ok = (kosul, mesaj) => { assert.ok(kosul, mesaj); n++; };
const esit = (a, b, mesaj) => { assert.deepEqual(a, b, mesaj); n++; };

function uygula(gozlem, cipa, gunduz) {
  const s = R.applyObservationToCurrent(
    { cloudCover: cipa, condition: { text: '?', icon: 'bi-sun', rainy: false } },
    gozlem, gunduz);
  return { bulut: s.condition.cloudReality, meta: s.currentCloudObservation || {} };
}

console.log('--- 1) Bandırma 00:22 Gece Yanlış Kapalı (False Overcast) ---');
const BANDIRMA_GECE_0022 = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 97, bestMatchCloud: 30, bestMatchLowCloud: 10,
  bestMatchMidCloud: 15, bestMatchHighCloud: 12, modelFallbackCloud: 30,
  ageMinutes: 22, directSun: false,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};
const bg1 = uygula(BANDIRMA_GECE_0022, 10, false);
esit(bg1.meta.satelliteWeight, 0.30, 'gece uydu ağırlığı 0.30 ile kısıtlanmalı');
ok(bg1.bulut >= 26 && bg1.bulut <= 50, `sonuç parçalı bulutlu olmalı, gelen: ${bg1.bulut}`);
ok(bg1.bulut < 88, 'gökyüzü kapalı sınıfına zorlanmamalı');

console.log('--- 2) Bandırma 04:03 Gece Yanlış Açık (False Clear - METAR SCT100) ---');
const BANDIRMA_GECE_0403 = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 0, bestMatchCloud: 50, bestMatchMidCloud: 50,
  bestMatchLowCloud: 20, modelFallbackCloud: 45,
  ageMinutes: 10, directSun: false,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};
const bg2 = uygula(BANDIRMA_GECE_0403, 40, false);
esit(bg2.meta.satelliteWeight, 0, 'gece kör açık maske susturulmalı (ağırlık 0)');
esit(bg2.meta.thermalIrLowCloudBlindness, true, 'termal IR körlüğü işaretlenmeli');
ok(bg2.bulut >= 40, `modellerin mutabakatı korunmalı, gelen: ${bg2.bulut}`);
ok(!/Açık|Clear/.test(bg2.meta.effectiveBand), '04:03 vakasında gökyüzü açık olamaz');

console.log('--- 3) Alacakaranlık / Akşamüstü Yanlış Açık (Dusk False Clear) ---');
const ALACAKARANLIK_ACIK = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 2, bestMatchCloud: 55, bestMatchLowCloud: 20,
  modelFallbackCloud: 50, ageMinutes: 8, directSun: false,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};
const dsk = uygula(ALACAKARANLIK_ACIK, 45, true);
esit(dsk.meta.satelliteWeight, 0, 'alacakaranlıkta güneş yokken kör açık maske susturulmalı');
ok(dsk.bulut >= 45, `alacakaranlıkta model bulutu korunmalı, gelen: ${dsk.bulut}`);

console.log('--- 4) Alacakaranlık / Şafak Dengeli Füzyon (Dawn Balanced Fusion) ---');
const SAFAK_MASKE = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 92, bestMatchCloud: 15, bestMatchLowCloud: 5,
  modelFallbackCloud: 15, ageMinutes: 15, directSun: false,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
  satelliteWeight: 0.50
};
const dwn = uygula(SAFAK_MASKE, 10, true);
esit(dwn.meta.satelliteWeight, 0.50, 'gündüz başlangıç ağırlığı 0.50 korunmalı');
ok(dwn.bulut < 88, `şafak vakti 92 maske tek başına kapalı yapamaz, gelen: ${dwn.bulut}`);

console.log('--- 5) Gündüz Doğrudan Güneş Karantinası (Marmarakoy v10.7.50) ---');
const GUNDUZ_KARANTINA = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 97, bestMatchCloud: 19, bestMatchLowCloud: 0,
  bestMatchMidCloud: 19, bestMatchHighCloud: 0, modelFallbackCloud: 19,
  ageMinutes: 5, directSun: true,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};
const gk = uygula(GUNDUZ_KARANTINA, 3, true);
esit(gk.meta.conflictQuarantined, true, 'gündüz doğrudan güneş varken karantina devrede olmalı');
esit(gk.meta.satelliteWeight, 0, 'karantinada uydu ağırlığı 0 olmalı');
esit(gk.bulut, 3, 'gökyüzü modeli izlemeli (%3 Açık)');

console.log('--- 6) Delhi Gece Fırtınası (METAR BKN090 CB TSRA) ---');
const DELHI = {
  ...BANDIRMA_GECE_0022,
  observedCloud: 100, bestMatchCloud: 9, bestMatchLowCloud: 4,
  bestMatchMidCloud: 1, bestMatchHighCloud: 3, modelFallbackCloud: 9, ageMinutes: 12
};
const dlh = uygula(DELHI, 9, false);
ok(dlh.bulut >= 26, `gerçek fırtına bulutu silinmemeli, gelen: ${dlh.bulut}`);
ok(dlh.bulut > 20, 'uydu ağırlığı fırtınayı taşımalı');

console.log('--- 7) Nairobi Tek Model (Modeller Uydudan Üstün Değil) ---');
const NAIROBI = {
  kind: 'cloud-mask', usableForCloud: true, observedCloud: 94,
  ageMinutes: 12, directSun: null, satelliteName: 'Meteosat-0° (FES)', viewQuality: 1
};
const nrb = uygula(NAIROBI, 10, false);
esit(nrb.meta.satelliteWeight, 1, 'tek model kanalı varken uydu tam yetkili kalmalı');
ok(nrb.bulut >= 88, `uydu bulutu yukarı çekmeli, gelen: ${nrb.bulut}`);

console.log('--- 8) Gerçekten Açık Gece (Yoktan Bulut Uydurulmaz) ---');
const GERCEK_ACIK_GECE = {
  kind: 'cloud-mask', usableForCloud: true, observedCloud: 0,
  bestMatchCloud: 5, bestMatchLowCloud: 0, modelFallbackCloud: 5,
  ageMinutes: 10, directSun: false, satelliteName: 'Meteosat-0° (FES)', viewQuality: 1
};
const gag = uygula(GERCEK_ACIK_GECE, 5, false);
ok(gag.bulut <= 12, `gerçekten açık gece korunmalı, gelen: ${gag.bulut}`);
esit(gag.meta.thermalIrLowCloudBlindness, undefined, 'modeller de açıkken koruma tetiklenmemeli');

console.log('--- 9) Gerçekten Bulutlu Gece (Modeller de Bulutlu) ---');
const GERCEK_BULUTLU_GECE = {
  ...BANDIRMA_GECE_0022,
  observedCloud: 95, bestMatchCloud: 85, bestMatchLowCloud: 80,
  bestMatchMidCloud: 70, bestMatchHighCloud: 60, modelFallbackCloud: 88
};
const gbg = uygula(GERCEK_BULUTLU_GECE, 82, false);
ok(gbg.bulut >= 88, `gerçek bulutlu gece kapalı kalmalı, gelen: ${gbg.bulut}`);

console.log('--- 10) Sürüm ve Sabit Sözleşmeleri ---');
esit(R.UNIVERSAL_CLOUD_CONSENSUS_VERSION, 'v10.8.17', 'v10.8.17 motor sürümü');
esit(R.NIGHT_MASK_CONFLICT_OBSERVED_MIN, 90, 'gece gözlem eşiği');
esit(R.NIGHT_MASK_CONFLICT_GULF_MIN, 55, 'gece uçurum eşiği');
esit(R.NIGHT_MASK_CONFLICT_MIN_SOURCES, 2, 'en az bağımsız kaynak sayısı');
esit(R.NIGHT_MASK_CONFLICT_CEILING_MAX, 40, 'model tavan üst sınırı');
esit(R.NIGHT_MASK_GULF_MAX_WEIGHT, 0.30, 'kısıtlanan uydu ağırlığı');

console.log(`\n========================================================`);
console.log(`v10.8.17 universal cloud fusion test suite: PASS (${n} assertion)`);
