const assert = require('node:assert/strict');
const cloud = require('../reality-cloud.js');

const base = {
  cloudCover: 30,
  forecastCloudCover: 30,
  condition: { text: 'Partly cloudy', rainy: false },
};

const result = cloud.applyObservationToCurrent(base, {
  kind: 'cloud-mask',
  usableForCloud: true,
  fresh: true,
  observedCloud: 1,
  cloudPct: 1,
  localCloudPct: 1,
  bestMatchCloud: 34,
  modelFallbackCloud: 30,
  ageMinutes: 5,
  directSun: false,
}, true);

assert.ok(result.currentCloudObservation, 'observation diagnostics must remain visible');
assert.equal(result.currentCloudObservation.observationState, 'LOW_CONFIDENCE');
assert.equal(result.currentCloudObservation.diagnosticOnly, true);
assert.ok(result.cloudCover >= 20, 'weak clear mask must not collapse cloudy model consensus');
assert.notEqual(result.condition.text, 'Clear');
assert.notEqual(result.condition.text, 'Açık');

const lowLayerOnly = cloud.applyObservationToCurrent(base, {
  kind: 'cloud-mask',
  usableForCloud: true,
  fresh: true,
  observedCloud: 0,
  bestMatchCloud: 15,
  bestMatchLowCloud: 30,
  modelFallbackCloud: 25,
  ageMinutes: 3,
}, true);
assert.equal(lowLayerOnly.currentCloudObservation.observationState, 'LOW_CONFIDENCE');
assert.ok(lowLayerOnly.cloudCover >= 20, 'meaningful Best Match low cloud must forbid CLEAR');
console.log('Marmarakoy cloud-mask P1: PASS — weak clear mask cannot force CLEAR');
