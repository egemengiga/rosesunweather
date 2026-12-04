const assert = require('node:assert/strict');
const path = require('node:path');

const realityCloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));
const V2 = realityCloud.RealityCloudV2 || realityCloud;

function current(cloud, text = 'Açık', rainy = false) {
  return {
    cloudCover: cloud,
    forecastCloudCover: cloud,
    condition: { icon: 'bi-sun', text, rainy }
  };
}

function mask(overrides = {}) {
  return {
    kind: 'cloud-mask',
    usableForCloud: true,
    fresh: true,
    observedCloud: 97,
    localCloudPct: 97,
    cloudPct: 92,
    centerCloud: true,
    transition: false,
    observationPeriod: 'day',
    satelliteWeight: 0.50,
    directSun: true,
    directSunAgeMinutes: 8,
    bestMatchCloud: 19,
    bestMatchLowCloud: 0,
    bestMatchMidCloud: 19,
    bestMatchHighCloud: 0,
    ageMinutes: 26,
    satelliteName: 'Meteosat-0° (FES)',
    spatialRadiusKm: 3,
    ...overrides
  };
}

// 1) Marmarakoy/Bandirma golden case: v10.7.49 blended 97% mask + 3% Core to 50%
//    and produced "Güneşli / Parçalı Bulutlu". v10.7.50 must quarantine it.
{
  const beforeMath = Math.round(97 * 0.50 + 3 * 0.50);
  assert.equal(beforeMath, 50, 'v49 regression premise must stay explicit');
  assert.equal(V2.currentSkyCondition(beforeMath, true, true).text, 'Güneşli / Parçalı Bulutlu');

  const out = V2.applyObservationToCurrent(current(3), mask(), true);
  assert.equal(out.cloudCover, 3, 'quarantine must preserve Core 3 cloud amount');
  assert.equal(out.condition.text, 'Açık', 'clear sky must not be forced to partly cloudy');
  assert.equal(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.currentCloudObservation.satelliteWeight, 0, 'effective mask weight must be zero while quarantined');
  assert.equal(out.currentCloudObservation.requestedSatelliteWeight, 0.50);
  assert.equal(out.currentCloudObservation.effectiveCloud, 3);
  assert.equal(out.currentCloudObservation.classificationChanged, false);
  assert.equal(out.currentCloudObservation.adjustmentApplied, false);
}

// 2) Guard is intentionally narrow: without fresh direct sun, old conservative fusion survives.
{
  const out = V2.applyObservationToCurrent(current(3), mask({ directSun: false }), true);
  assert.notEqual(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.cloudCover, 50);
  assert.equal(out.condition.text, 'Parçalı Bulutlu');
}

// 3) Best Match must independently support clear sky; if Best Match is cloudy, do not quarantine satellite.
{
  const out = V2.applyObservationToCurrent(current(3), mask({ bestMatchCloud: 68 }), true);
  assert.notEqual(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.cloudCover, 50);
}

// 4) Core itself must be clear. Real cloudy-model situations must keep satellite influence.
{
  const out = V2.applyObservationToCurrent(current(35, 'Parçalı Bulutlu'), mask(), true);
  assert.notEqual(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.cloudCover, 66);
}

// 5) Moderate/transition satellite cloud is not an extreme contradiction and must still calibrate Now.
{
  const out = V2.applyObservationToCurrent(current(3), mask({ observedCloud: 65, localCloudPct: 65, transition: true }), true);
  assert.notEqual(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.cloudCover, 34);
}

/* 6) Night-time cloud mask remains untouched by this daytime-only gate.
 *    v10.8.16 notu: gece asiri celiskisi KARANTINA DEGILDIR — uydu susturulmaz,
 *    yalniz agirligi kisilir (bkz. tests/gece-bulut-maskesi-celiski-v10.8.16).
 *    Bu yuzden buradaki "gece karantina olmamali" sozlesmesi GECERLIDIR. */
{
  const out = V2.applyObservationToCurrent(current(3), mask({ observationPeriod: 'night', directSun: null }), false);
  assert.notEqual(out.currentCloudObservation.conflictQuarantined, true);
}

// 7) Existing same-band confirmation remains unchanged.
{
  const out = V2.applyObservationToCurrent(current(9), mask({ observedCloud: 0, localCloudPct: 0, centerCloud: false, directSun: true, bestMatchCloud: 8 }), true);
  assert.equal(out.currentCloudObservation.confirmOnly, true);
  assert.equal(out.cloudCover, 9);
  assert.equal(out.condition.text, 'Açık');
}

// 8) Precipitation/fog priority stays protected even if the cloud mask is quarantined.
{
  const out = V2.applyObservationToCurrent(current(3, 'Yağmurlu', true), mask(), true);
  assert.equal(out.condition.text, 'Yağmurlu');
  assert.equal(out.condition.rainy, true);
  assert.equal(out.currentCloudObservation.conflictQuarantined, true);
}

// 9) Diagnostics thresholds must report the exact reason and refuse partial evidence.
{
  const d = V2.cloudMaskConflictDiagnostics(mask(), 3, true);
  assert.equal(d.severe, true);
  assert.equal(d.reason, 'day-direct-sun-core-best-low-cloud-vs-mask-overcast');
  assert.equal(V2.cloudMaskConflictDiagnostics(mask({ bestMatchCloud: null }), 3, true).severe, false,
    'missing Best Match must not be silently treated as clear support');
}

// 10) Reality Check copy must explain quarantine in all three UI languages without hiding raw values.
{
  const out = V2.applyObservationToCurrent(current(3), mask(), true);
  const meta = out.currentCloudObservation;
  const tr = V2.formatCloudCalibrationReason(meta, 'tr');
  const en = V2.formatCloudCalibrationReason(meta, 'en');
  const de = V2.formatCloudCalibrationReason(meta, 'de');
  assert.match(tr, /karantinaya alındı/i);
  assert.match(tr, /%97/);
  assert.match(tr, /%3/);
  assert.match(tr, /%19/);
  assert.match(en, /quarantined/i);
  assert.match(de, /quarant/i);
  assert.doesNotMatch(en, /karantinaya|doğrudan güneş|bulut payı/i);
  assert.doesNotMatch(de, /karantinaya|doğrudan güneş|bulut payı/i);
}

console.log('v10.7.50 severe cloud-mask conflict quarantine regression: PASS');
