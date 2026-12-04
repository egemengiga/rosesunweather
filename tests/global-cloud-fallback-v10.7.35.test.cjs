const assert = require("node:assert/strict");
const reality = require("../reality-cloud.js");

function clearCurrent(core = 9) {
  return {
    cloudCover: core,
    forecastCloudCover: core,
    condition: { icon: "bi-sun", text: "Açık", rainy: false }
  };
}

// v10.7.35 regression contract preserved in newer versions:
// satellite dead-band must not invent a cosmetic intermediate value.
const maskAgree = {
  kind: "cloud-mask",
  source: "EUMETSAT MSG Cloud Mask / msg_fes:clm",
  usableForCloud: true,
  fresh: true,
  observedCloud: 0,
  localCloudPct: 0,
  cloudPct: 0,
  centerCloud: false,
  spatialRadiusKm: 3,
  ageMinutes: 23,
  satelliteWeight: 0.50,
  directSun: null
};
const maskAgreeCurrent = reality.applyObservationToCurrent(clearCurrent(9), maskAgree, true);
assert.equal(maskAgreeCurrent.cloudCover, 9);
assert.equal(maskAgreeCurrent.condition.text, "Açık");
assert.equal(maskAgreeCurrent.currentCloudObservation.confirmOnly, true);
assert.equal(maskAgreeCurrent.currentCloudObservation.adjustmentApplied, false);

// Real class disagreement must still correct Now conservatively.
const maskChange = { ...maskAgree, observedCloud: 60, localCloudPct: 60, centerCloud: true };
const maskChangedCurrent = reality.applyObservationToCurrent(clearCurrent(0), maskChange, true);
assert.equal(maskChangedCurrent.cloudCover, 30);
assert.equal(maskChangedCurrent.currentCloudObservation.classificationChanged, true);
assert.equal(maskChangedCurrent.condition.skyOverride, true);
assert.equal(maskChangedCurrent.condition.text, "Parçalı Bulutlu");

// Dynamic satellite copy remains localized after later model-fallback changes.
const turkishLeak = /[ıİşŞğĞçÇ]|\b(?:uydu|bulut|yağış|konum|veri|gözlem|modeller|açık|şu\s+an|gündüz|gece|düzeltme)\b/iu;
for (const meta of [maskAgreeCurrent.currentCloudObservation, maskChangedCurrent.currentCloudObservation]) {
  const en = reality.formatCloudCalibrationReason(meta, "en");
  const de = reality.formatCloudCalibrationReason(meta, "de");
  assert.ok(en.length > 40);
  assert.ok(de.length > 40);
  assert.equal(turkishLeak.test(en), false, `Turkish leak in EN: ${en}`);
  assert.equal(turkishLeak.test(de), false, `Turkish leak in DE: ${de}`);
}

console.log("v10.7.35 satellite dead-band/i18n regression contract preserved.");
