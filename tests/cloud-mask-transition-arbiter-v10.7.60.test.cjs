const assert = require('node:assert/strict');
const path = require('node:path');

const realityCloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));
const V2 = realityCloud.RealityCloudV2 || realityCloud;

function current(cloud, text = 'Güneşli / Parçalı Bulutlu', rainy = false) {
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

// Live Trabzon 26.08.2026 replay: the 3 km local opening (8%) sits inside a
// 9 km scene with 40% cloud and direct sun. A full 83% model takeover was the
// observed false-overcast failure; the bounded arbiter must retain the scene.
{
  const out = V2.applyObservationToCurrent(
    current(62, 'Çok Bulutlu'),
    delayedClearMask({
      observedCloud: 8,
      localCloudPct: 8,
      cloudPct: 40,
      bestMatchCloud: 90,
      modelFallbackCloud: 83,
      ageMinutes: 32
    }),
    true
  );
  assert.equal(out.cloudCover, 40);
  assert.equal(out.condition.text, 'Güneşli / Parçalı Bulutlu');
  assert.equal(out.currentCloudObservation.conflictArbitrated, true);
  assert.equal(out.currentCloudObservation.conflictArbitrationMode, 'day-spatial-context-bounded');
  assert.equal(out.currentCloudObservation.spatialContextCloud, 40);
  assert.equal(out.currentCloudObservation.transitionFloorCloud, 26);
  assert.equal(out.currentCloudObservation.modelContextCeilingCloud, 83);
  assert.equal(out.currentCloudObservation.conflictQuarantined, false);
  assert.equal(out.currentCloudObservation.confidence, 'low');
}

// Historical false-clear counterexamples remain outside the "Açık" band, but
// no longer inherit an unsupported 28-56% model value when the wider satellite
// scene and direct sun are clear.
for (const sample of [
  { name: 'Bandirma/Ornekli 04:45Z', local: 0, scene: 1, core: 14, fallback: 30 },
  { name: 'Yozgat 08:15Z', local: 2, scene: 12, core: 17, fallback: 56 },
  { name: 'Erzurum 08:15Z', local: 1, scene: 19, core: 18, fallback: 52 },
  { name: 'Istanbul/Ornekli 08:15Z', local: 0, scene: 0, core: 15, fallback: 29 },
  { name: 'Sile 08:15Z', local: 2, scene: 1, core: 14, fallback: 28 }
]) {
  const out = V2.applyObservationToCurrent(
    current(sample.core, 'Güneşli / Az Bulutlu'),
    delayedClearMask({
      observedCloud: sample.local,
      localCloudPct: sample.local,
      cloudPct: sample.scene,
      modelFallbackCloud: sample.fallback
    }),
    true
  );
  assert.equal(out.cloudCover, 26, `${sample.name}: safety floor`);
  assert.notEqual(out.condition.text, 'Açık', `${sample.name}: no false clear`);
  assert.equal(out.currentCloudObservation.conflictArbitrated, true, `${sample.name}: bounded arbitration`);
}

// The wider scene may shape the result but cannot exceed the model-context
// ceiling during this explicitly uncertain state.
{
  const out = V2.applyObservationToCurrent(
    current(14),
    delayedClearMask({ cloudPct: 80, modelFallbackCloud: 30 }),
    true
  );
  assert.equal(out.cloudCover, 30);
  assert.equal(out.currentCloudObservation.spatialContextCloud, 80);
  assert.equal(out.currentCloudObservation.modelContextCeilingCloud, 30);
}

// Without direct-sun proof, the bounded daytime exception is unavailable and
// the fail-closed v10.7.58 quarantine remains active.
{
  const out = V2.applyObservationToCurrent(
    current(62, 'Çok Bulutlu'),
    delayedClearMask({ cloudPct: 40, modelFallbackCloud: 83, directSun: false }),
    true
  );
  assert.equal(out.cloudCover, 83);
  assert.equal(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.currentCloudObservation.conflictArbitrated, undefined);
}

// Missing wider-scene data also keeps the conservative fallback path.
{
  const out = V2.applyObservationToCurrent(
    current(62, 'Çok Bulutlu'),
    delayedClearMask({ cloudPct: null, modelFallbackCloud: 83 }),
    true
  );
  assert.equal(out.cloudCover, 83);
  assert.equal(out.currentCloudObservation.conflictQuarantined, true);
}

// Higher-priority weather remains untouched while diagnostics expose the
// bounded cloud estimate.
{
  const out = V2.applyObservationToCurrent(
    current(62, 'Yağmurlu', true),
    delayedClearMask({ observedCloud: 8, localCloudPct: 8, cloudPct: 40, modelFallbackCloud: 83 }),
    true
  );
  assert.equal(out.cloudCover, 40);
  assert.equal(out.condition.text, 'Yağmurlu');
  assert.equal(out.condition.rainy, true);
  assert.equal(out.currentCloudObservation.weatherPriorityPreserved, true);
}

console.log('v10.7.60 delayed-clear transition uncertainty arbiter: PASS');
