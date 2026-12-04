const assert = require('node:assert/strict');
const path = require('node:path');

const realityCloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));
const V2 = realityCloud.RealityCloudV2 || realityCloud;

function current(cloud, text = 'Güneşli / Az Bulutlu', rainy = false) {
  return {
    cloudCover: cloud,
    forecastCloudCover: cloud,
    condition: { icon: rainy ? 'bi-cloud-rain' : 'bi-cloud-sun', text, rainy }
  };
}

function delayedClearMask(overrides = {}) {
  return {
    kind: 'cloud-mask',
    usableForCloud: true,
    fresh: true,
    observedCloud: 0,
    localCloudPct: 0,
    cloudPct: 1,
    centerCloud: false,
    transition: false,
    observationPeriod: 'day',
    satelliteWeight: 0.50,
    directSun: true,
    bestMatchCloud: 39,
    modelFallbackCloud: 30,
    ageMinutes: 21,
    satelliteName: 'Meteosat-0° (FES)',
    spatialRadiusKm: 3,
    viewQuality: 1,
    ...overrides
  };
}

// Frozen 25.08.2026 08:06 Bandirma Ornekli case, refined in v10.7.60:
// valid-time 07:45 mask 0%, Core 14%, Best Match 39%; the missing 08:00 frame
// later arrived as 97%. The delayed clear frame must not force 7% / "Acik";
// direct sun plus the wider clear scene also means the model must not take over
// without bounds while the transition direction is unknowable.
{
  const out = V2.applyObservationToCurrent(current(14), delayedClearMask(), true);
  assert.equal(out.cloudCover, 26);
  assert.equal(out.condition.text, 'Güneşli / Parçalı Bulutlu');
  assert.equal(out.currentCloudObservation.conflictArbitrated, true);
  assert.equal(out.currentCloudObservation.conflictQuarantined, false);
  assert.equal(out.currentCloudObservation.conflictFallbackApplied, false);
  assert.equal(out.currentCloudObservation.conflictReason, 'delayed-clear-transition-uncertainty');
  assert.equal(out.currentCloudObservation.detectedConflictReason, 'delayed-clear-mask-vs-cloudier-model-context');
  assert.equal(out.currentCloudObservation.satelliteWeight, 0);
  assert.equal(out.currentCloudObservation.requestedSatelliteWeight, 0.50);
}

// The same valid-time replay for Marmarakoy (mask 1%, Core 13%, Best 35%).
{
  const out = V2.applyObservationToCurrent(
    current(13),
    delayedClearMask({ observedCloud: 1, localCloudPct: 1, bestMatchCloud: 35, modelFallbackCloud: 28 }),
    true
  );
  assert.equal(out.cloudCover, 26);
  assert.notEqual(out.condition.text, 'Açık');
  assert.equal(out.currentCloudObservation.conflictArbitrated, true);
}

// A genuinely recent clear frame is still allowed to calibrate the current sky.
{
  const out = V2.applyObservationToCurrent(current(14), delayedClearMask({ ageMinutes: 8 }), true);
  assert.equal(out.currentCloudObservation.conflictQuarantined, undefined);
  assert.equal(out.cloudCover, 7);
  assert.equal(out.condition.text, 'Açık');
}

// When the 08:00 cloud frame becomes available, the normal 50/50 observation
// fusion must apply immediately; the new guard must not suppress real clouds.
{
  const out = V2.applyObservationToCurrent(
    current(14),
    delayedClearMask({ observedCloud: 97, localCloudPct: 97, cloudPct: 85, centerCloud: true, directSun: false }),
    true
  );
  assert.notEqual(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.cloudCover, 56);
  assert.equal(out.condition.text, 'Çok Bulutlu');
}

// Night-time limb conflict: a delayed clear categorical mask cannot erase a
// much cloudier adaptive model context (live Reykjavik risk found in the audit).
{
  const out = V2.applyObservationToCurrent(
    current(54, 'Çok Bulutlu'),
    delayedClearMask({
      observationPeriod: 'night', satelliteWeight: 1, directSun: null,
      bestMatchCloud: 99, modelFallbackCloud: 83, ageMinutes: 20, viewQuality: 0.37
    }),
    false
  );
  assert.equal(out.cloudCover, 83);
  assert.equal(out.condition.text, 'Çok Bulutlu');
  assert.equal(out.currentCloudObservation.conflictQuarantined, true);
}

// View quality is a gradual confidence multiplier at the geostationary limb.
{
  const out = V2.applyObservationToCurrent(
    current(41, 'Parçalı Bulutlu'),
    delayedClearMask({
      observedCloud: 100, localCloudPct: 100, centerCloud: true,
      observationPeriod: 'night', satelliteWeight: 1, directSun: null,
      bestMatchCloud: 45, modelFallbackCloud: 45, ageMinutes: 8, viewQuality: 0.35
    }),
    false
  );
  assert.equal(out.currentCloudObservation.satelliteWeight, 0.35);
  assert.equal(out.cloudCover, 62);
}

// Cloud correction must never erase the higher-priority current rain state.
{
  const out = V2.applyObservationToCurrent(
    current(14, 'Yağmurlu', true),
    delayedClearMask(),
    true
  );
  assert.equal(out.cloudCover, 26);
  assert.equal(out.condition.text, 'Yağmurlu');
  assert.equal(out.condition.rainy, true);
  assert.equal(out.currentCloudObservation.weatherPriorityPreserved, true);
}

// Diagnostics are explicit and localized; raw satellite/model values remain visible.
{
  const out = V2.applyObservationToCurrent(current(14), delayedClearMask(), true);
  const meta = out.currentCloudObservation;
  const tr = V2.formatCloudCalibrationReason(meta, 'tr');
  const en = V2.formatCloudCalibrationReason(meta, 'en');
  const de = V2.formatCloudCalibrationReason(meta, 'de');
  assert.match(tr, /gecikmiş/i);
  assert.match(tr, /%0/);
  assert.match(tr, /%26/);
  assert.match(tr, /geniş uydu sahnesi/i);
  assert.match(en, /delayed/i);
  assert.match(en, /wider satellite scene/i);
  assert.match(de, /verzögert/i);
  assert.match(de, /breitere Satellitenszene/i);
  assert.doesNotMatch(en, /gecikmiş|karantinaya|bulut/i);
  assert.doesNotMatch(de, /gecikmiş|karantinaya|bulut/i);
}

console.log('v10.7.58 delayed-clear ingress guard + v10.7.60 bounded daytime refinement: PASS');
