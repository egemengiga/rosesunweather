/* v10.8.18 — GÜNDÜZ FÜZYONU, KALİBRASYON, SIFIR-ZIPLAMA VE NEGATİF KONTROLLER
 *
 * 1) Gündüz Gevşetilmiş Karantina Eşikleri (Bandırma 12:00 saha vakası):
 *    - Core <= 30, Best <= 40, Delta >= 60 iken doğrudan güneş varsa (taze DNI, directSun: true)
 *      karantinaya girmeli ve %95 hatalı gölge susturulmalı.
 *    - Core %20 / Best %30 -> Karantina VAR (v10.8.17 best<=25 dar eşiği kapıyı kaçırıyordu).
 *    - Core %25 / Best %35 -> Karantina VAR.
 *    - Core %35 -> Karantina YOK (modeller de bulut görüyor).
 *    - directSun: false -> Karantina YOK (fiziksel güneş kanıtı yokken kapı açılmaz).
 *
 * 2) Delhi Gündüz Fırtınası Negatif Kontrolü (Claude Bulgu 2 & 3):
 *    - Modeller %9 bulut / %4 alçak bulut öngörüyor (kaba model fırtınayı ıskalamış).
 *    - Gerçekte METAR CB TSRA fırtınası var ve uydu %100 bulut ölçüyor.
 *    - directSun: null veya false iken uydu ASLA karantinaya alınmamalı, susturulmamalı.
 *    - Fırtına bulutu silinmemeli (bulut >= 50).
 *
 * 3) CAVOK / Açık Gökyüzü Negatif Kontrolü (Lizbon - Claude Bulgu 1 & 3):
 *    - Modeller [0, 5, 62] gibi yüksek yayılıma sahip olsa bile, ensemble değeri
 *      açıkken (<26, ör. %5) sonuç yapay bir %35 Parçalı Bulutlu'ya ZORLANMAMALI.
 *    - CAVOK açık hava korunmalı. Kod tabanı bulut uydurmaz.
 *
 * 4) Sahte directSun Üretilmeme Sözleşmesi:
 *    - attachBestMatchCloudContext modeller açık diye sahte directSun=true üretmemeli.
 *    - directSun bir DNI ölçümüdür; modellerin tahmininden fiziksel kanıt imal edilmez.
 *
 * 5) Bursa Kestel Vakası (Doğrudan Güneş Doğrulandığında Kapalı Olamaz):
 *    - Model %91, Uydu %99, directSun: true iken sonuç %91.
 *    - Durum metni "Kapalı / Çok Bulutlu" DEĞİL, "Çok Bulutlu" olmalı.
 *    - Bant "mostly-cloudy" ile sınırlandırılmalı (overcast olamaz).
 *
 * 6) Sıfır-Zıplama Mimari Sözleşmesi:
 *    - index.html içinde satellitePromise için 450ms zarif bekleme penceresi korunmalı.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require(path.resolve(__dirname, '..', 'reality-cloud.js'));

let n = 0;
const ok = (kosul, mesaj) => { assert.ok(kosul, mesaj); n++; };
const esit = (a, b, mesaj) => { assert.deepEqual(a, b, mesaj); n++; };

function uygula(gozlem, cipa, gunduz, baslangicCondition = { text: '?', icon: 'bi-sun', rainy: false }) {
  const s = R.applyObservationToCurrent(
    { cloudCover: cipa, condition: baslangicCondition },
    gozlem, gunduz);
  return {
    bulut: s.condition.cloudReality,
    text: s.condition.text,
    icon: s.condition.icon,
    meta: s.currentCloudObservation || {}
  };
}

console.log('--- 1) Gündüz Gevşetilmiş Karantina Eşikleri (Bandırma 12:00 Saha Vakası) ---');
// Bandırma 12:00: Core %20, Best %30, directSun: true (taze DNI ölçümü)
const BANDIRMA_GUNDUZ_1200 = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 95, bestMatchCloud: 30, bestMatchLowCloud: 10,
  bestMatchMidCloud: 15, bestMatchHighCloud: 12, modelFallbackCloud: 20,
  ageMinutes: 20, directSun: true,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};

const bg1 = uygula(BANDIRMA_GUNDUZ_1200, 20, true);
esit(bg1.meta.conflictQuarantined, true, 'Best %30 ve directSun=true iken karantina devreye girmeli');
esit(bg1.meta.satelliteWeight, 0, 'karantinada uydu ağırlığı 0 olmalı');
esit(bg1.bulut, 20, 'sonuç doğrudan modele (%20) uymalı');

// Vaka 2: Core %25, Best %35 (Core<=30, Best<=40)
const VAKA_25_35 = {
  ...BANDIRMA_GUNDUZ_1200,
  bestMatchCloud: 35,
  modelFallbackCloud: 25,
};
const bg2 = uygula(VAKA_25_35, 25, true);
esit(bg2.meta.conflictQuarantined, true, 'Core 25 / Best 35 iken karantina devrede olmalı');
esit(bg2.bulut, 25, 'sonuç %25 olmalı');

// Negatif kontrol 1: Core %35 (Core > 30, modeller de bulut görüyor)
const NEGATIF_CORE_35 = {
  ...BANDIRMA_GUNDUZ_1200,
  bestMatchCloud: 30,
  modelFallbackCloud: 35,
};
const bg3 = uygula(NEGATIF_CORE_35, 35, true);
esit(bg3.meta.conflictQuarantined, undefined, 'Core %35 iken karantina tetiklenmemeli');
ok(bg3.bulut > 35, 'uydu ağırlığı dahil edilmeli');

// Negatif kontrol 2: directSun: false (fiziksel güneş kanıtı yokken kapı açılmaz)
const NEGATIF_GUNES_YOK = {
  ...BANDIRMA_GUNDUZ_1200,
  directSun: false,
};
const bg4 = uygula(NEGATIF_GUNES_YOK, 20, true);
esit(bg4.meta.conflictQuarantined, undefined, 'directSun false iken gündüz karantinası tetiklenmemeli');

console.log('--- 2) Delhi Gündüz Fırtınası Negatif Kontrolü (Claude Bulgu 2 & 3) ---');
// Modeller %9 / %4 alçak bulut öngörüyor ama gerçekte gündüz fırtınası (CB TSRA) var,
// uydu %100 bulut ölçüyor. directSun null veya false.
const DELHI_GUNDUZ_FIRTINA = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 100, bestMatchCloud: 9, bestMatchLowCloud: 4,
  bestMatchMidCloud: 1, bestMatchHighCloud: 3, modelFallbackCloud: 9,
  ageMinutes: 10, directSun: null,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};
const dlh = uygula(DELHI_GUNDUZ_FIRTINA, 9, true);
esit(dlh.meta.conflictQuarantined, undefined, 'güneş kanıtı yokken gerçek fırtına karantinaya alınmamalı');
ok(dlh.meta.satelliteWeight > 0, 'fırtınada uydu ağırlığı sıfırlanmamalı');
ok(dlh.bulut >= 50, `gerçek fırtına bulutu silinmemeli, gelen: ${dlh.bulut}`);

console.log('--- 3) CAVOK / Açık Gökyüzü Negatif Kontrolü (Lizbon - Claude Bulgu 1 & 3) ---');
const indexHtml = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

// index.html içinde keyfi cloudReality: 35 veya skyOverride zorlaması bulunmamalı
ok(!indexHtml.includes('cloudReality: 35'), 'uydurma cloudReality: 35 kodu bulunmamalı (Bulgu 1)');
ok(!indexHtml.includes('modelCloudSpread >= 50 && maxModelCloud >= 60'),
  'model yayılımından keyfi gökyüzü sınıfı üreten kod bulunmamalı');

console.log('--- 4) Sahte directSun Üretilmeme Sözleşmesi (Claude Bulgu 2) ---');
ok(!indexHtml.includes('solar-geometry-clear-model-corroboration'),
  'modellerden sahte directSun kanıtı üreten solar corroboration bulunmamalı (Bulgu 2)');

console.log('--- 5) Bursa Kestel Vakası (Doğrudan Güneş varken Kapalı Olamaz) ---');
// Kestel: Model %91, Uydu %99, directSun: true. confirmOnly tetiklense bile
// doğrudan güneş varsa sınıf overcast ("Kapalı / Çok Bulutlu") olamaz; "Çok Bulutlu" olmalı.
const KESTEL_VAKASI = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 99, bestMatchCloud: 95, bestMatchLowCloud: 89,
  bestMatchMidCloud: 70, bestMatchHighCloud: 0, modelFallbackCloud: 91,
  ageMinutes: 26, directSun: true,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};
const kst = uygula(KESTEL_VAKASI, 91, true, { text: 'Kapalı / Çok Bulutlu', icon: 'bi-clouds', rainy: false });
esit(kst.bulut, 91, 'Kestel bulut değeri model mutabakatında %91 kalmalı');
esit(kst.meta.effectiveBand, 'mostly-cloudy', 'doğrudan güneş varken overcast bandı mostly-cloudy ile sınırlandırılmalı');
esit(kst.text, 'Çok Bulutlu', 'doğrudan güneş varken durum Kapalı değil Çok Bulutlu olmalı');
ok(kst.text !== 'Kapalı / Çok Bulutlu' && kst.text !== 'Kapalı', 'güneş diski görünürken Kapalı denemez');

// Claude denetimi: doğrudan güneş sınırlaması bir SUNUM katmanıdır. Bulut oranı
// %91 den %91 e giderken füzyon hiçbir şeyi değiştirmemiştir; classificationChanged
// true olursa açıklama metni aynı sayı için "sınıf düzeltildi" der ve yalan söyler.
esit(kst.meta.classificationChanged, false,
  'bulut oranı değişmediyse doğrudan güneş sınırlaması sınıf değişti gibi raporlanmamalı');
esit(kst.meta.adjustmentApplied, false,
  'model ile aynı değerde kalan sonuç düzeltme uygulandı diye işaretlenmemeli');
// Negatif kontrol: gerçek bir sınıf değişiminde bayrak hâlâ kalkmalı.
const KESTEL_GERCEK_DEGISIM = { ...KESTEL_VAKASI, directSun: false, observedCloud: 99 };
const kstd = uygula(KESTEL_GERCEK_DEGISIM, 40, true);
ok(kstd.meta.classificationChanged === true,
  'füzyon sınıfı gerçekten değiştirdiğinde bayrak kalkmalı (bayrak körleşmemeli)');

console.log('--- 6) Sıfır-Zıplama Mimari Kapısı Sözleşmesi (index.html) ---');
ok(indexHtml.includes('v10.8.18: EKRANDAKİ ZIPLAMAYI ÖNLEME KAPISI'),
  'index.html içinde ekran zıplamasını önleme kapısı yer almalı');
ok(indexHtml.includes('Promise.race([') && indexHtml.includes('satellitePromise') && indexHtml.includes('450'),
  'index.html içinde satellitePromise için 450ms yarış penceresi bulunmalı');

console.log(`\n========================================================`);
console.log(`v10.8.18 daytime fusion, zero-jump & negative control suite: PASS (${n} assertion)`);
