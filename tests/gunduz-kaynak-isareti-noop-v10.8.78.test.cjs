'use strict';
// An invalid observation cannot erase the provenance of the last valid decision.
const assert = require('node:assert/strict');
const R = require('../reality-cloud.js');
const current = { cloudCover: 60, forecastCloudCover: 60, cloudLow: 0, cloudMid: 0, cloudHigh: 59,
  condition: { text: 'Çok Bulutlu', icon: 'bi-clouds', rainy: false } };
const observation = { kind: 'cloud-mask', usableForCloud: true, fresh: true, observationPeriod: 'day',
  observedCloud: 95, localCloudPct: 95, cloudPct: 95, ageMinutes: 20, viewQuality: 1,
  satelliteWeight: .5, directSun: null, bestMatchCloud: 59,
  bestMatchLowCloud: 0, bestMatchMidCloud: 0, bestMatchHighCloud: 59, coreModelClouds: [] };
const tagged = R.applyObservationToCurrent(current, observation, true);
assert.equal(tagged.condition.skyClassSource, R.DAY_MASK_CLASS_SOURCE);
assert.equal(tagged.currentCloudObservation.skyClassCloud, 48);
const baseline = JSON.stringify(tagged);
let checks = 2;
for (const value of [NaN, Infinity, -Infinity, undefined, 'not-a-number']) {
  const next = R.applyObservationToCurrent(tagged, { ...observation, observedCloud: value }, true);
  assert.equal(next, tagged, 'invalid observedCloud must be a no-op: ' + String(value)); checks++;
  assert.equal(JSON.stringify(next), baseline, 'last valid metadata/provenance unchanged'); checks++;
}
for (const nextObservation of [null, { ...observation, usableForCloud: false }]) {
  assert.equal(R.applyObservationToCurrent(tagged, nextObservation, true), tagged); checks++;
}
const valid = R.applyObservationToCurrent(tagged, { ...observation, kind: 'radiation' }, true);
assert.notEqual(valid, tagged); checks++;
assert.equal(valid.condition.skyClassSource, undefined); checks++;
assert.equal(valid.currentCloudObservation.skyClassSource, undefined); checks++;
assert.equal(JSON.stringify(tagged), baseline); checks++;
console.log('v10.8.78 invalid-observation provenance: PASS (' + checks + ' checks)');
