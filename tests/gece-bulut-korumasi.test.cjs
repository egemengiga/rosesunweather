/*
 * GECE ALÇAK BULUT KÖRLÜĞÜ KORUMASI — davranış kilidi
 *
 * NEDEN VAR (10.09.2026, maintainer'in bulutlanma doğrulaması):
 * Gece 15 + gündüz 5 konumda canlı EUMETSAT `msg_fes:clm` maskesi METAR
 * (havaalanı istasyon gözlemi) ile karşılaştırıldı. Ölçülen:
 *
 *   GECE   ortalama |uydu − METAR| = 11,1 puan (14 konum)
 *   GÜNDÜZ ortalama |uydu − METAR| = 43,8 puan (4 konum, hepsi tropik)
 *   Türkiye'de 6 konumda BİREBİR (uydu %0 = METAR CAVOK %0)
 *
 * Tek anlamlı ayrışma İstanbul'du: METAR `SCT020` (3–4/8, 600 m alçak bulut),
 * uydu %1. Bu bir yazılım hatası DEĞİL, fiziktir — gece görünür bant yoktur ve
 * IR maskesi alçak bulutu zemin sıcaklığından ayıramaz.
 *
 * `reality-cloud.js` bunu biliyor ve bir koruma tanımlıyor: maske "açık" derken
 * modelde ANLAMLI ALÇAK BULUT varsa uydunun aşağı yönlü etkisi kaldırılır
 * (`weakClearAgainstCloudyModels`). Bu dosya o korumanın ÇALIŞTIĞINI ve
 * eşiğinin yerinde durduğunu kilitler.
 *
 * TASARIM GEREKÇESİ (kaldırılmamalı): koruma yalnız ALÇAK bulut kanıtıyla
 * tetiklenir, toplam bulutlulukla değil. Çünkü gece IR maskesi orta/yüksek
 * bulutu GÜVENİLİR BİÇİMDE GÖRÜR — bulut tepesi yüzeyden belirgin soğuktur.
 * Model "%80 toplam / %19 alçak" derken uydu "%1" diyorsa, aradaki %61 orta/
 * yüksek buluttur ve uydu onu görmeliydi; görmüyorsa MODEL yanılıyordur.
 * Bu yüzden o durumda uydunun kazanması DOĞRUDUR.
 *
 * Bu test tarayıcı gerektirmez ve sağlayıcı kotasından bağımsızdır.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const KOK = path.resolve(__dirname, '..');
const glob = { window: undefined };
glob.window = glob;
new Function('window', 'globalThis', 'self',
  fs.readFileSync(path.join(KOK, 'reality-cloud.js'), 'utf8'))(glob, glob, glob);
const RC = glob.RealityCloudV2;

let gecen = 0, kalan = 0;
const bak = (ad, fn) => {
  try { fn(); gecen++; console.log(`  ✅ ${ad}`); }
  catch (e) { kalan++; console.log(`  ❌ ${ad}\n     ${e.message}`); }
};

/* Üretimin `buildCloudMaskObservation` çıktısıyla birebir şema.
 * DİKKAT: `observedCloud` alanı ZORUNLUDUR. Doğrulama sırasında bu alan
 * unutulduğunda `applyObservationToCurrent` sessizce erken çıkıp hiçbir şey
 * yapmıyordu ve bu, üç adet SAHTE bulgu üretmişti. */
function maske(bulutYuzde, ek = {}) {
  const bulutPiksel = Math.round(441 * bulutYuzde / 100);
  return {
    kind: 'cloud-mask', source: 'EUMETSAT MSG Cloud Mask / msg_fes:clm',
    sampleTimeMs: Date.now() - 24 * 60000, ageMinutes: 24, fresh: true,
    usableForCloud: true,
    observedCloud: bulutYuzde, cloudPct: bulutYuzde, localCloudPct: bulutYuzde,
    centerCloud: bulutYuzde >= 50, transition: false,
    validPixels: 441, localValidPixels: 110,
    clearWaterPixels: 0, clearLandPixels: 441 - bulutPiksel,
    cloudPixels: bulutPiksel, noDataPixels: 0, unknownPixels: 0,
    localClearWaterPixels: 0, localClearLandPixels: 110,
    localCloudPixels: 0, localNoDataPixels: 0, localUnknownPixels: 0,
    footprintWidthKm: 18, footprintHeightKm: 18, spatialRadiusKm: 9,
    decoderMode: 'rgb', sourceSemantics: 'eumetsat-clm-categories-0-1-2-3',
    categoricalSemanticsVerified: true, categoricalShadowOnly: false,
    categoricalShadow: null, viewQuality: 1, directSun: null,
    coreModelClouds: [], ...ek
  };
}
const durum = (toplam, alcak = null) => ({
  cloudCover: toplam, forecastCloudCover: toplam, cloudLow: alcak,
  condition: { text: 'Model', icon: 'bi-clouds', rainy: false },
  precipitation: 0, temp: 20
});
const uygula = (toplam, alcak, uydu, gunduz) =>
  (RC.applyObservationToCurrent(durum(toplam, alcak), maske(uydu), gunduz) || {}).cloudCover ?? null;

console.log('=== GECE ALÇAK BULUT KÖRLÜĞÜ KORUMASI ===\n');

console.log('1) KORUMA DEVREDE — model anlamlı alçak bulut görüyorken uydu "açık" diyemez');
bak('gece · model %80 toplam / %20 alçak + uydu %1 → model korunur', () => {
  assert.strictEqual(uygula(80, 20, 1, false), 80);
});
bak('gece · model %44 toplam / %44 alçak + uydu %1 → model korunur (İstanbul SCT020 vakası)', () => {
  assert.strictEqual(uygula(44, 44, 1, false), 44);
});
bak('gece · model %30 toplam / %25 alçak + uydu %1 → model korunur', () => {
  assert.strictEqual(uygula(30, 25, 1, false), 30);
});

console.log('\n2) EŞİK YERİNDE — MEANINGFUL_MODEL_CLOUD_MIN = %20');
bak('alçak %19 (eşik altı) korumayı TETİKLEMEZ', () => {
  assert.strictEqual(uygula(44, 19, 1, false), 1);
});
bak('alçak %20 (eşik) korumayı TETİKLER', () => {
  assert.strictEqual(uygula(44, 20, 1, false), 44);
});
bak('sabit değeri %20 olarak duruyor', () => {
  const kaynak = fs.readFileSync(path.join(KOK, 'reality-cloud.js'), 'utf8');
  const m = kaynak.match(/const MEANINGFUL_MODEL_CLOUD_MIN = (\d+)/);
  assert.ok(m, 'sabit bulunamadı');
  assert.strictEqual(Number(m[1]), 20, `eşik değişmiş: ${m[1]}`);
});
bak('zayıf-açık sınırı WEAK_CLEAR_MASK_MAX = %12 duruyor', () => {
  const kaynak = fs.readFileSync(path.join(KOK, 'reality-cloud.js'), 'utf8');
  const m = kaynak.match(/const WEAK_CLEAR_MASK_MAX = (\d+)/);
  assert.ok(m && Number(m[1]) === 12, `sınır değişmiş: ${m ? m[1] : 'yok'}`);
});
bak('uydu %13 (zayıf-açık sınırının üstü) korumayı tetiklemez', () => {
  // %12'nin üstü artık "açık iddiası" sayılmaz; harmanlama normal işler.
  const sonuc = uygula(80, 40, 13, false);
  assert.notStrictEqual(sonuc, 80, 'koruma yanlışlıkla devreye girdi');
});

console.log('\n3) ALÇAK BULUT KANITI YOKKEN UYDU KAZANIR — bu DOĞRU davranıştır');
bak('gece · model %80 toplam / alçak bilinmiyor + uydu %1 → uydu kazanır', () => {
  // %80 toplam ama alçak kanıtı yok: bulut orta/yüksek demektir ve gece IR
  // maskesi onu GÖRÜR. Uydu görmüyorsa model yanılıyordur.
  assert.strictEqual(uygula(80, null, 1, false), 1);
});
bak('gece · model %80 toplam / %0 alçak + uydu %1 → uydu kazanır', () => {
  assert.strictEqual(uygula(80, 0, 1, false), 1);
});

console.log('\n4) POZİTİF KANIT HER ZAMAN GEÇER — uydu bulut görüyorsa yukarı çeker');
bak('gece · model %10 + uydu %94 → yükselir (Nairobi BKN021 vakası)', () => {
  const s = uygula(10, null, 94, false);
  assert.ok(s !== null && s > 10 + 5, `yükselmedi: %10 → %${s}`);
});
bak('gece · model %40 + uydu %94 → yükselir', () => {
  const s = uygula(40, null, 94, false);
  assert.ok(s !== null && s > 40 + 5, `yükselmedi: %40 → %${s}`);
});

console.log('\n5) GÜNDÜZ/GECE AĞIRLIK ASİMETRİSİ korunur');
bak('gündüz maske ağırlığı 0,50 — gece 1,0 (harmanlama farkı ölçülebilir)', () => {
  const gunduz = uygula(80, null, 5, true);
  const gece = uygula(80, null, 5, false);
  assert.ok(gunduz > gece, `gündüz %${gunduz} gece %${gece} — gündüz daha yüksek olmalı (yarı ağırlık)`);
  assert.ok(gunduz > 5 && gunduz < 80, `gündüz harmanlanmalı, bulunan %${gunduz}`);
  assert.strictEqual(gece, 5, `gece tam ağırlık beklenir, bulunan %${gece}`);
});
bak('DAY_CLOUD_MASK_WEIGHT = 0,50 duruyor', () => {
  const kaynak = fs.readFileSync(path.join(KOK, 'reality-cloud.js'), 'utf8');
  const m = kaynak.match(/const DAY_CLOUD_MASK_WEIGHT = ([\d.]+)/);
  assert.ok(m && Number(m[1]) === 0.50, `ağırlık değişmiş: ${m ? m[1] : 'yok'}`);
});

console.log('\n6) TAZELİK KAPISI — bayat maske karara giremez');
bak('45 dk üstü maske usableForCloud=false ile gelirse yok sayılır', () => {
  const bayat = maske(95, { usableForCloud: false, fresh: false, ageMinutes: 90 });
  const s = (RC.applyObservationToCurrent(durum(20, null), bayat, false) || {}).cloudCover;
  assert.strictEqual(s, 20, 'bayat maske modeli değiştirdi');
});
bak('MAX_CLOUD_MASK_AGE_MINUTES = 45 duruyor', () => {
  const kaynak = fs.readFileSync(path.join(KOK, 'reality-cloud.js'), 'utf8');
  const m = kaynak.match(/const MAX_CLOUD_MASK_AGE_MINUTES = (\d+)/);
  assert.ok(m && Number(m[1]) === 45, `tazelik sınırı değişmiş: ${m ? m[1] : 'yok'}`);
});

console.log(`\n${'='.repeat(66)}`);
if (kalan) { console.log(`GECE BULUT KORUMASI: ${kalan} BULGU (${gecen} geçti)`); process.exitCode = 1; }
else console.log(`GECE BULUT KORUMASI: PASS — ${gecen} kontrol, 0 bulgu`);
