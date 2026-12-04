const assert = require('node:assert/strict');
const path = require('node:path');

const cloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));

let assertions = 0;
function same(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  assertions += 1;
}
function ok(value, message) {
  assert.ok(value, message);
  assertions += 1;
}

// Ham CLM kodlari: 0 clear-water, 1 clear-land, 2 cloud, 3 no-data.
// 5x5 sahnede 10 bulut, 10 acik kara, 2 acik su, 2 no-data, 1 bilinmeyen.
// No-data/bilinmeyen paydaya girmedigi icin sahne bulut kesri 10/22 = %45.
const raw = [
  0, 0, 1, 1, 2,
  0, 1, 1, 2, 2,
  1, 1, 2, 2, 2,
  1, 1, 2, 2, 3,
  1, 1, 2, 3, 9
];
const decoded = cloud.classifyCategoricalCloudMaskValues(raw, 5, 5, {
  footprintWidthKm: 15,
  footprintHeightKm: 15
});
same(decoded.ok, true, 'ham kategorik grid decode edilmeli');
same(decoded.decoderMode, 'raw-categorical-values');
same(decoded.categoricalSemanticsVerified, true);
same(decoded.shadowOnly, true, 'yeni decoder kalibrasyon bitene kadar shadow olmali');
same(decoded.clearWaterPixels, 3);
same(decoded.clearLandPixels, 10);
same(decoded.cloudPixels, 9);
same(decoded.noDataPixels, 2);
same(decoded.unknownPixels, 1);
same(decoded.validPixels, 22);
same(decoded.cloudPct, 41, 'payda yalniz clear-water + clear-land + cloud olmali');
same(decoded.localValidPixels, 5);
same(decoded.localCloudPixels, 3);
same(decoded.localCloudPct, 60);
same(decoded.observedCloud, 41, 'karar icin tum gerekcelendirilmis ayak izi kullanilmali');
same(decoded.footprintWidthKm, 15);
same(decoded.footprintHeightKm, 15);
same(decoded.centerCategory, cloud.CLM_CATEGORY.CLOUD);
same(decoded.centerCloud, true);

const observation = cloud.buildCloudMaskObservation(
  { ...decoded, spatialRadiusKm: 7.5 },
  Date.now() - 5 * 60 * 1000,
  Date.now(),
  'EUMETSAT CLM raw categorical shadow'
);
same(observation.categoricalSemanticsVerified, true);
same(observation.categoricalShadowOnly, true);
same(observation.usableForCloud, false, 'shadow decoder karar motoruna girmemeli');
same(observation.cloudPixels, 9);
same(observation.clearLandPixels, 10);
same(observation.noDataPixels, 2);
same(observation.spatialRadiusKm, 7.5);
same(observation.footprintWidthKm, 15);
same(observation.footprintHeightKm, 15);

const base = {
  cloudCover: 30,
  forecastCloudCover: 30,
  condition: { icon: 'bi-cloud-sun', text: 'Parcali Bulutlu', rainy: false }
};
same(
  cloud.applyObservationToCurrent(base, observation, true),
  base,
  'shadow kategorik sonuc mevcut hava kararini degistirmemeli'
);

// WMS PNG yolu ayni eski sayiyi raporlayabilir ve bilimsel kategori degeri
// olmadigi acikca isaretlenir. v10.7.66 restorasyonu (03.09.2026): bu isaretleme
// gozlemi karar disi BIRAKMAZ; rendered RGB yeniden sahada olgunlasmis guarded
// blend yoluna girer. Semantik metadata teshis icin korunur, ama tek basina
// karantina gerekcesi degildir.
const rgba = new Uint8ClampedArray(5 * 5 * 4);
for (let index = 0; index < rgba.length; index += 4) {
  rgba[index] = 255;
  rgba[index + 1] = 255;
  rgba[index + 2] = 255;
  rgba[index + 3] = 255;
}
const rendered = cloud.classifyCloudMaskImageData(rgba, 5, 5);
same(rendered.ok, true);
same(rendered.decoderMode, 'legacy-rendered-rgb');
same(rendered.sourceSemantics, 'rendered-wms-rgb-visualization');
same(rendered.categoricalSemanticsVerified, false);
same(rendered.categoricalShadow.status, 'raw-categorical-values-unavailable');

const renderedObservation = cloud.buildCloudMaskObservation(
  { ...rendered, spatialRadiusKm: 3 },
  Date.now() - 5 * 60 * 1000,
  Date.now()
);
const blended = cloud.applyObservationToCurrent(base, {
  ...renderedObservation,
  bestMatchCloud: 35,
  modelFallbackCloud: 35,
  observationPeriod: 'day'
}, true);
// round(100 * 0.50 + 30 * 0.50) = 65 — v10.7.66 guarded blend davranisi.
same(blended.cloudCover, 65, 'rendered RGB yeniden legacy %50 blend agirligi almali');
same(blended.currentCloudObservation.satelliteWeight, 0.5);
same(blended.currentCloudObservation.effectiveCloud, 65);
// Semantik teshis metadata'si karar yoluna girse bile durustce korunur.
same(blended.currentCloudObservation.decoderMode, 'legacy-rendered-rgb');
same(blended.currentCloudObservation.sourceSemantics, 'rendered-wms-rgb-visualization');
same(blended.currentCloudObservation.categoricalSemanticsVerified, false);
ok(!/Açık|Clear/.test(blended.condition.text), 'rendered RGB sahte clear hero uretmemeli');

// Marmarakoy fail-safe ayrica korunur: kaynak semantigi gelmeyen tarihsel fixture
// dahi 0% clear mask ile bulutlu model konsensusunu CLEAR'a dusuremez.
const marmarakoy = cloud.applyObservationToCurrent(base, {
  kind: 'cloud-mask',
  usableForCloud: true,
  observedCloud: 0,
  bestMatchCloud: 32,
  bestMatchLowCloud: 32,
  modelFallbackCloud: 31,
  satelliteWeight: 0.5,
  ageMinutes: 5
}, true);
same(marmarakoy.currentCloudObservation.conflictReason, 'weak-clear-mask-vs-cloudy-model-consensus');
same(marmarakoy.currentCloudObservation.satelliteWeight, 0);
ok(marmarakoy.cloudCover >= 20, 'Marmarakoy LOW_CONFIDENCE guard korunmali');

// Gecersiz/eksik gridler fail-closed kalir.
same(cloud.classifyCategoricalCloudMaskValues([2, 2], 1, 2).ok, false);
same(cloud.classifyCategoricalCloudMaskValues(new Array(25).fill(3), 5, 5).status, 'insufficient-categorical-data');

console.log(`CLM categorical shadow: PASS (${assertions} assertions)`);
