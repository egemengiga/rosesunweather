const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

assert.match(html, /const SATELLITE_REFRESH_INTERVAL_MS = 3 \* 60 \* 1000;/,
  'satellite refresh must be independent from the 10-minute weather refresh');
assert.match(html, /fetchLatestEumetsatCloudMaskTime\(layerName = "msg_fes:clm", options = \{\}\)/);
assert.match(html, /options\.force !== true && cached\?\.sampleTime/,
  'forced satellite polls must bypass the five-minute capabilities cache');
assert.match(html, /function setupSatelliteFreshnessController\(\)/);
assert.match(html, /setupSatelliteFreshnessController\(\);/);
assert.match(html, /modelFallbackObservation = buildBestMatchCloudFallback\(best, baseActiveCurrent, successful\)/,
  'direct satellite observations must retain adaptive Best Match/Core conflict context');
assert.match(html, /viewQuality: eumetsatViewQuality\(distFes, 67\.0\)/);
assert.match(html, /viewQuality: eumetsatViewQuality\(distIodc, 66\.0\)/);

// RainViewer has its own old-data discipline and must remain independent from
// this cloud-only change: >20 min half weight, >30 min zero/stale.
assert.match(html, /if \(ageMin > 30\) return 0;/);
assert.match(html, /if \(ageMin > 20\) ageWeight = 0\.5;/);
assert.match(html, /isStale: radarAgeMin > 30/);
assert.match(html, /setupRadarFreshnessController\(\);/);
assert.match(html, /escapeHtml\(localizedWeatherConditionText\(displayConditionText\)\)/,
  'dynamic rain status must localize the condition before sentence composition');

console.log('v10.7.58 independent cloud refresh + existing RainViewer stale-data guards: PASS');
