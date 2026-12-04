const assert = require("node:assert/strict");
const reality = require("../reality-cloud.js");

function current(core, text = "Az Bulutlu", icon = "bi-cloud-sun", rainy = false) {
  return {
    cloudCover: core,
    forecastCloudCover: core,
    condition: { icon, text, rainy }
  };
}

const cores = (...values) => values.map(([key, cloud]) => ({ key, label: key.toUpperCase(), cloud }));

// 1) Near agreement: Best Match is the preferred Now guide, but the sky class/icon stays stable.
const near = reality.buildModelFallbackObservation(5, 9, {
  coreModelClouds: cores(["ecmwf", 8], ["gfs", 11], ["icon", 7]),
  bestMatchLowCloud: 2,
  bestMatchMidCloud: 1,
  bestMatchHighCloud: 5
});
assert.equal(near.decisionMode, "best-near-consensus");
assert.equal(near.bestMatchWeight, 1);
assert.equal(near.effectiveCloud, 5);
assert.equal(near.coreSpread, 4);
assert.equal(near.coreMedian, 8);
const nearApplied = reality.applyModelFallbackToCurrent(current(9, "Açık", "bi-sun"), near, true);
assert.equal(nearApplied.cloudCover, 5);
assert.equal(nearApplied.condition.text, "Açık");
assert.equal(nearApplied.condition.icon, "bi-sun");
assert.equal(nearApplied.condition.skyOverride, undefined);
assert.equal(nearApplied.currentCloudObservation.classificationChanged, false);

// 2) Two raw Core models support Best Match while one is an outlier: Best Match must dominate.
const supported = reality.buildModelFallbackObservation(72, 37, {
  coreModelClouds: cores(["ecmwf", 5], ["gfs", 70], ["icon", 75])
});
assert.equal(supported.decisionMode, "best-supported");
assert.equal(supported.bestSupportCount, 2);
assert.equal(supported.coreMedian, 70);
assert.equal(supported.coreSpread, 70);
assert.equal(supported.bestMatchWeight, 0.90);
assert.equal(supported.effectiveCloud, 69);

// 3) Core3 is widely split and no two members support Best: Best Match still leads at 85%.
const split = reality.buildModelFallbackObservation(70, 45, {
  coreModelClouds: cores(["ecmwf", 5], ["gfs", 45], ["icon", 95])
});
assert.equal(split.bestSupportCount, 0);
assert.equal(split.decisionMode, "core-split-best-led");
assert.equal(split.bestMatchWeight, 0.85);
assert.equal(split.effectiveCloud, 66);

// 4) Tight Core consensus but Best is far away: deliberately average 50/50, confidence low.
const conflict = reality.buildModelFallbackObservation(75, 7, {
  coreModelClouds: cores(["ecmwf", 5], ["gfs", 8], ["icon", 10])
});
assert.equal(conflict.decisionMode, "core-consensus-conflict");
assert.equal(conflict.coreSpread, 5);
assert.equal(conflict.bestSupportCount, 0);
assert.equal(conflict.bestMatchWeight, 0.50);
assert.equal(conflict.effectiveCloud, 41);
assert.equal(conflict.confidence, "low");

// 5) Moderate Core spread: Best remains preferred but is not absolute.
const moderate = reality.buildModelFallbackObservation(50, 22, {
  coreModelClouds: cores(["ecmwf", 10], ["gfs", 25], ["icon", 30])
});
assert.equal(moderate.decisionMode, "adaptive-best-led");
assert.equal(moderate.coreSpread, 20);
assert.equal(moderate.bestMatchWeight, 0.65);
assert.equal(moderate.effectiveCloud, 40);

// 6) Too few Core members: no fake consensus; Best leads with reduced confidence.
const degraded = reality.buildModelFallbackObservation(80, 30, {
  coreModelClouds: cores(["ecmwf", 30])
});
assert.equal(degraded.decisionMode, "degraded-core-best-led");
assert.equal(degraded.bestMatchWeight, 0.85);
assert.equal(degraded.confidence, "low-medium");
assert.equal(degraded.effectiveCloud, 73);

// 7) Rain/fog/etc. keep semantic priority even when cloud percentage changes.
const rainyCurrent = current(7, "Kuvvetli Yağmur", "bi-cloud-rain-heavy", true);
const rainyApplied = reality.applyModelFallbackToCurrent(rainyCurrent, conflict, true);
assert.equal(rainyApplied.cloudCover, 41);
assert.equal(rainyApplied.condition.text, "Kuvvetli Yağmur");
assert.equal(rainyApplied.condition.icon, "bi-cloud-rain-heavy");
assert.equal(rainyApplied.currentCloudObservation.weatherPriorityPreserved, true);

// 8) Dynamic copy is complete in all three languages and never leaks Turkish into EN/DE.
const turkishLeak = /[ıİşŞğĞçÇ]|\b(?:uydu|bulut|yağış|konum|veri|gözlem|modeller|açık|şu\s+an|gündüz|gece|düzeltme|yayılım|medyanı|üyeleri)\b/iu;
for (const [name, meta] of [
  ["near", nearApplied.currentCloudObservation],
  ["supported", supported],
  ["split", split],
  ["conflict", rainyApplied.currentCloudObservation],
  ["moderate", moderate],
  ["degraded", degraded]
]) {
  const tr = reality.formatCloudCalibrationReason(meta, "tr");
  const en = reality.formatCloudCalibrationReason(meta, "en");
  const de = reality.formatCloudCalibrationReason(meta, "de");
  assert.ok(tr.length > 80, `${name}: TR reason missing`);
  assert.ok(en.length > 80, `${name}: EN reason missing`);
  assert.ok(de.length > 80, `${name}: DE reason missing`);
  assert.equal(turkishLeak.test(en), false, `${name}: Turkish leak in EN: ${en}`);
  assert.equal(turkishLeak.test(de), false, `${name}: Turkish leak in DE: ${de}`);
}

const supportedEn = reality.formatCloudCalibrationReason(supported, "en");
assert.match(supportedEn, /ECMWF 5%/);
assert.match(supportedEn, /GFS 70%/);
assert.match(supportedEn, /ICON 75%/);
assert.match(supportedEn, /2\/3 (?:independent Core members )?within ±15 pp of Best Match/);
const conflictDe = reality.formatCloudCalibrationReason(conflict, "de");
assert.match(conflictDe, /50\/50-Konfliktmittel/i);
const splitTr = reality.formatCloudCalibrationReason(split, "tr");
assert.match(splitTr, /Core 3 bulut konsensüsü zayıf/i);

console.log("v10.7.36 adaptive Best Match confidence engine passed.");
