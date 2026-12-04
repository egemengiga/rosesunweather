/* v10.7.66 guarded satellite blending — kalici restorasyon kilidi (03.09.2026).
 *
 * NEDEN VAR: 61a22f0 ile gelen `renderedMaskWithoutVerifiedCategories` guard'i,
 * rendered EUMETView WMS RGB gozlemini karar disi birakip erken model-fallback
 * donusu yapiyordu. Bu, iki ay saha deneyimi olan v10.7.66 bulut davranisini
 * sessizce degistirdi (ornek: model 77 + RGB 100 -> 89 yerine 77).
 *
 * Bu dosya restore edilen davranisi sayisal olarak kilitler. Ayni sinif bir
 * "semantik karantina" tekrar eklenirse bu testler kirmizi verir.
 *
 * ONEMLI: Marmarakoy/Bandirma guard'i (weakClearAgainstCloudyModels) restorasyonun
 * PARCASI DEGIL, KORUNAN bir emniyet kemeridir; asagida ayrica sinanir.
 */
const assert = require('node:assert/strict');
const cloud = require('../reality-cloud.js');

let assertions = 0;
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); assertions += 1; };

const current = (modelCloud, text = 'Çok Bulutlu') => ({
  cloudCover: modelCloud,
  forecastCloudCover: modelCloud,
  condition: { icon: 'bi-clouds', text, rainy: false }
});

// Rendered RGB gozlemi: semantik metadata dahil (karantinaya yol acan alanlar).
const renderedMask = extra => ({
  kind: 'cloud-mask',
  usableForCloud: true,
  fresh: true,
  ageMinutes: 5,
  decoderMode: 'legacy-rendered-rgb',
  sourceSemantics: 'rendered-wms-rgb-visualization',
  categoricalSemanticsVerified: false,
  ...extra
});

// A) Normal legacy blend: round(100 * 0.50 + 77 * 0.50) = 89.
//    Karantina doneminde bu 77 (saf model) donuyordu.
const A = cloud.applyObservationToCurrent(current(77), renderedMask({
  observedCloud: 100, cloudPct: 100, localCloudPct: 100,
  bestMatchCloud: 61, modelFallbackCloud: 63
}), true);
eq(A.cloudCover, 89, 'rendered RGB legacy %50 agirlikla modele blend olmali');
eq(A.currentCloudObservation.satelliteWeight, 0.5, 'rendered RGB karar agirligi 0 olmamali');
eq(A.currentCloudObservation.conflictQuarantined, undefined, 'semantik karantina geri gelmemeli');
eq(A.currentCloudObservation.conflictReason, undefined, 'rendered-rgb karantina gerekcesi uretilmemeli');

// B) Marmarakoy/Bandirma emniyet kemeri KORUNUR: acik raster, bulutlu model
//    konsensusu. Guard tetiklenir, uydu agirligi 0, sonuc modelde kalir.
const B = cloud.applyObservationToCurrent(current(77), renderedMask({
  observedCloud: 5, cloudPct: 5, localCloudPct: 5,
  bestMatchCloud: 61, modelFallbackCloud: 63
}), true);
eq(B.cloudCover, 77, 'zayif clear raster bulutlu model konsensusunu ezmemeli');
eq(B.currentCloudObservation.satelliteWeight, 0, 'Marmarakoy guard uydu agirligini sifirlamali');
eq(B.currentCloudObservation.conflictReason, 'weak-clear-mask-vs-cloudy-model-consensus');
eq(B.currentCloudObservation.observationState, 'LOW_CONFIDENCE');

/* C) Tek kaynak + alcak bulut kaniti YOKKEN legacy blend korunur:
 *    round(0 * 0.5 + 20 * 0.5) = 10.
 *
 * v10.7.73 korumasi burada BILEREK tetiklenmez:
 *  - alcak bulut kaniti yok (cloudLow ve bestMatchLowCloud yok), yani
 *    maskenin kor oldugunu gosteren fiziksel gerekce yok;
 *  - gunduz iki kaynak mutabakati da yok (Best Match metadata yok).
 * Tek bir modelin toplam bulutu taze bir gozlemi guclsuz birakamaz. */
const C = cloud.applyObservationToCurrent(current(20, 'Az Bulutlu'), renderedMask({
  observedCloud: 0, cloudPct: 0, localCloudPct: 0
}), true);
eq(C.cloudCover, 10, 'alcak bulut kaniti ve iki kaynak mutabakati yokken legacy blend uygulanir');
eq(C.currentCloudObservation.satelliteWeight, 0.5);
eq(C.currentCloudObservation.thermalIrLowCloudBlindness, undefined);

/* D) Ayni fixture + anlamli Best Match alcak bulut: guard tetiklenir.
 *
 * v10.7.73 KANIT SIMETRISI GUNCELLEMESI: sonuc artik 20 degil 30.
 * Guard'i tetikleyen kanit `bestMatchLowCloud = 30` oldugu icin, uydunun
 * yerine konulan capa da en az o kanit kadar olmalidir. Onceki surumde
 * susturma 30'a dayaniyor ama ekranda 20 gosteriliyordu; bu ic tutarsizlik
 * sahada "hala Acik" olarak goruldu ve duzeltildi. */
const D = cloud.applyObservationToCurrent(current(20, 'Az Bulutlu'), renderedMask({
  observedCloud: 0, cloudPct: 0, localCloudPct: 0,
  bestMatchCloud: 15, bestMatchLowCloud: 30, modelFallbackCloud: 25
}), true);
eq(D.cloudCover, 30, 'susturmayi tetikleyen kanit sonuca da yansimali (kanit simetrisi)');
eq(D.currentCloudObservation.modelCloud, 30);
eq(D.currentCloudObservation.satelliteWeight, 0);
eq(D.currentCloudObservation.conflictReason, 'weak-clear-mask-vs-cloudy-model-consensus');

// E) Edirne numeric band P1 fix'i restorasyondan ETKILENMEZ: 63, asla 50.
const edirne = cloud.buildModelFallbackObservation(61, 76, {
  coreModelClouds: [
    { key: 'ecmwf', label: 'ECMWF', cloud: 82, displayBand: 'mostly-cloudy', weight: 40 },
    { key: 'gfs', label: 'GFS', cloud: 76, displayBand: 'mostly-cloudy', weight: 30 },
    { key: 'icon', label: 'ICON', cloud: 64, displayBand: 'mostly-cloudy', weight: 20 }
  ]
});
eq(edirne.unboundedEffectiveCloud, 63);
eq(edirne.coreDisplayMajorityBand, 'mostly-cloudy');
eq(edirne.categoricalConstraintApplied, false, 'sahte partly-cloudy tavani geri gelmemeli');
eq(edirne.effectiveCloud, 63, 'Edirne P1 sonucu 63 kalmali (50 DEGIL)');

// F) Ham kategorik shadow decoder karar motoruna hala GIRMEZ (KORUNAN sozlesme).
const rawShadow = cloud.classifyCategoricalCloudMaskValues([
  0, 0, 1, 1, 2,
  0, 1, 1, 2, 2,
  1, 1, 2, 2, 2,
  1, 1, 2, 2, 3,
  1, 1, 2, 3, 9
], 5, 5);
eq(rawShadow.shadowOnly, true, 'ham CLM decoder shadow kalmali');
const shadowObservation = cloud.buildCloudMaskObservation(rawShadow, Date.now() - 5 * 60 * 1000, Date.now());
eq(shadowObservation.usableForCloud, false, 'ham CLM shadow yeni authority olmamali');
const untouched = current(30, 'Parçalı Bulutlu');
assert.deepEqual(cloud.applyObservationToCurrent(untouched, shadowObservation, true), untouched,
  'shadow decoder mevcut hava kararini degistirmemeli');
assertions += 1;

console.log(`cloud legacy blend restore (v10.7.66 parity): PASS (${assertions} assertions)`);
