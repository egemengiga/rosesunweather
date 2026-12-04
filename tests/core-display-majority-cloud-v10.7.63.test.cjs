const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const reality = require('../reality-cloud.js');
const V2 = reality.RealityCloudV2 || reality;

function current(cloud = 12, text = 'Açık', rainy = false) {
  return {
    cloudCover: cloud,
    forecastCloudCover: cloud,
    condition: { icon: rainy ? 'bi-cloud-rain' : 'bi-moon-stars', text, rainy }
  };
}

function core(key, cloud, displayBand, weight) {
  return { key, label: key.toUpperCase(), cloud, displayBand, weight };
}

function staleClearMask(modelFallbackCloud, overrides = {}) {
  return {
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 1, localCloudPct: 1, cloudPct: 1, centerCloud: false,
    observationPeriod: 'night', satelliteWeight: 1, directSun: null,
    bestMatchCloud: 37, modelFallbackCloud, ageMinutes: 26,
    satelliteName: 'Meteosat-0° (FES)', spatialRadiusKm: 3, viewQuality: 0.37,
    ...overrides
  };
}

const marmarakoyCore = [
  core('ecmwf', 4, 'clear', 40),
  core('gfs', 7, 'partly-cloudy', 30),
  core('icon', 37, 'partly-cloudy', 20)
];

// 27.08.2026 01:00 Marmarakoy frozen case. Best Match echoes ICON; the numeric
// decorrelated result is 21%, but GFS and ICON independently render as partly
// cloudy because their layer-aware sky states retain cloud that total-cover
// averaging loses.
const marmarakoyFallback = V2.buildModelFallbackObservation(37, 12, {
  coreModelClouds: marmarakoyCore,
  bestMatchSourceEcho: {
    key: 'icon', label: 'ICON', sampleCount: 6, mae: 0, within2Ratio: 1, uniqueGap: 20.5
  }
});
assert.equal(marmarakoyFallback.decisionMode, 'best-source-echo-conflict');
assert.equal(marmarakoyFallback.unboundedEffectiveCloud, 21);
assert.equal(marmarakoyFallback.effectiveCloud, 26);
assert.equal(marmarakoyFallback.coreDisplayMajorityBand, 'partly-cloudy');
assert.equal(marmarakoyFallback.coreDisplayMajorityCount, 2);
assert.equal(marmarakoyFallback.coreDisplayModelCount, 3);
assert.equal(marmarakoyFallback.categoricalConstraintApplied, true);
assert.equal(marmarakoyFallback.categoricalDecisionMode, 'core-display-majority-band');

const fallbackApplied = V2.applyModelFallbackToCurrent(current(), marmarakoyFallback, false);
assert.equal(fallbackApplied.cloudCover, 26);
assert.equal(fallbackApplied.condition.text, 'Parçalı Bulutlu');
const fallbackAppliedDay = V2.applyModelFallbackToCurrent(current(), marmarakoyFallback, true);
assert.equal(fallbackAppliedDay.cloudCover, 26);
assert.equal(fallbackAppliedDay.condition.text, 'Parçalı Bulutlu');

// The 26-minute-old 1% mask must no longer erase the layer-aware 2/3 model
// category majority during a possible cloud-ingress transition.
const staleApplied = V2.applyObservationToCurrent(
  current(),
  staleClearMask(marmarakoyFallback.effectiveCloud),
  false
);
assert.equal(staleApplied.cloudCover, 26);
assert.equal(staleApplied.condition.text, 'Parçalı Bulutlu');
assert.equal(staleApplied.currentCloudObservation.conflictQuarantined, true);
assert.equal(staleApplied.currentCloudObservation.conflictReason, 'delayed-clear-mask-vs-cloudier-model-context');
const staleAppliedDay = V2.applyObservationToCurrent(
  current(),
  staleClearMask(marmarakoyFallback.effectiveCloud, { observationPeriod: 'day', satelliteWeight: 0.5 }),
  true
);
assert.equal(staleAppliedDay.condition.text, 'Parçalı Bulutlu');
assert.equal(staleAppliedDay.currentCloudObservation.conflictQuarantined, true);

// A genuinely recent direct mask still wins. The category bound belongs to the
// model fallback and must not make a fresh satellite observation powerless.
const freshApplied = V2.applyObservationToCurrent(
  current(),
  staleClearMask(marmarakoyFallback.effectiveCloud, { ageMinutes: 8 }),
  false
);
assert.equal(freshApplied.condition.text, 'Açık');
assert.notEqual(freshApplied.currentCloudObservation.conflictQuarantined, true);

// Symmetric clearing protection: two clear Core categories constrain a single
// cloudy outlier / correlated Best Match instead of allowing false cloudiness.
const clearingFallback = V2.buildModelFallbackObservation(90, 12, {
  coreModelClouds: [
    core('ecmwf', 4, 'clear', 40),
    core('gfs', 7, 'clear', 30),
    core('icon', 90, 'overcast', 20)
  ],
  bestMatchSourceEcho: {
    key: 'icon', label: 'ICON', sampleCount: 6, mae: 0, within2Ratio: 1, uniqueGap: 60
  }
});
assert.ok(clearingFallback.unboundedEffectiveCloud > 12);
assert.equal(clearingFallback.effectiveCloud, 12);
assert.equal(clearingFallback.coreDisplayMajorityBand, 'clear');
assert.equal(clearingFallback.categoricalConstraintApplied, true);
assert.equal(V2.applyModelFallbackToCurrent(current(), clearingFallback, false).condition.text, 'Açık');
assert.equal(V2.applyModelFallbackToCurrent(current(), clearingFallback, true).condition.text, 'Açık');

// No exact category majority means no invented clamp.
const splitFallback = V2.buildModelFallbackObservation(40, 30, {
  coreModelClouds: [
    core('ecmwf', 10, 'clear', 40),
    core('gfs', 20, 'few-clouds', 30),
    core('icon', 40, 'partly-cloudy', 20)
  ]
});
assert.equal(splitFallback.coreDisplayMajorityBand, null);
assert.equal(splitFallback.categoricalConstraintApplied, false);
assert.equal(splitFallback.effectiveCloud, splitFallback.unboundedEffectiveCloud);

// Precipitation remains semantically higher priority than cloud-only changes.
const rainyApplied = V2.applyModelFallbackToCurrent(current(12, 'Yağmurlu', true), marmarakoyFallback, false);
assert.equal(rainyApplied.condition.text, 'Yağmurlu');
assert.equal(rainyApplied.condition.rainy, true);
assert.equal(rainyApplied.currentCloudObservation.weatherPriorityPreserved, true);

for (const language of ['tr', 'en', 'de']) {
  const reason = V2.formatCloudCalibrationReason(marmarakoyFallback, language);
  assert.match(reason, language === 'tr' ? /2\/3 Parçalı Bulutlu/ : language === 'en' ? /2\/3 Partly cloudy/ : /2\/3 Teilweise bewölkt/);
  assert.match(reason, language === 'tr' ? /%21.*%26/ : /21%.*26%/);
}

// Browser wiring: model card decisions, not translated DOM text, feed the new
// fallback metadata; cloud-mask context forwards the same evidence.
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
assert.match(html, /displayBand:\s*cloudDisplayBandFromCondition\(result\.condition,\s*result\.cloudCover,\s*result\.weatherCode\)/);
assert.match(html, /coreDisplayMajorityBand:\s*modelFallbackObservation\?\.coreDisplayMajorityBand/);
assert.doesNotMatch(html, /cloudDisplayBandFromCondition\([^)]*\.text\b/);

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  assert.fail(`${name} end missing`);
}

const context = {};
vm.runInNewContext(`${functionBlock('cloudDisplayBandFromCondition')}\nthis.fn=cloudDisplayBandFromCondition;`, context);
assert.equal(context.fn({ text: 'Açık' }, 5), 'clear');
assert.equal(context.fn({ text: 'Güneşli / Az Bulutlu' }, 20), 'few-clouds');
assert.equal(context.fn({ text: 'Güneşli / Parçalı Bulutlu' }, 40), 'partly-cloudy');
assert.equal(context.fn({ text: 'Çok Bulutlu' }, 76), 'mostly-cloudy');
assert.equal(context.fn({ text: 'Kapalı / Çok Bulutlu' }, 92), 'overcast');
assert.equal(context.fn({ text: 'Yağmurlu', rainy: true }, 40, 63), null);
assert.equal(context.fn({ text: 'Güneşli / Parçalı Bulutlu' }), null);

console.log('v10.7.63 layer-aware Core display-majority cloud guard: PASS');
