const assert = require('node:assert/strict');
const reality = require('../reality-cloud.js');

const echoObs = reality.buildModelFallbackObservation(74, 31, {
  coreModelClouds:[
    {key:'ecmwf',label:'ECMWF',cloud:14,weight:40},
    {key:'gfs',label:'GFS',cloud:0,weight:30},
    {key:'icon',label:'ICON',cloud:74,weight:20}
  ],
  bestMatchSourceEcho:{key:'icon',label:'ICON',sampleCount:6,mae:0,within2Ratio:1,uniqueGap:20},
  bestSupportTolerance:15
});
assert.equal(echoObs.rawBestSupportCount, 1);
assert.equal(echoObs.bestSupportCount, 0, 'echoed ICON must not count as independent Best support');
assert.equal(echoObs.independentCoreCount, 2);
assert.equal(echoObs.decisionMode, 'best-source-echo-capped');
assert.equal(echoObs.bestMatchWeight, 0.68);
assert.ok(echoObs.effectiveCloud < 60, 'duplicate ICON must not silently restore a dominant ICON weight');
assert.equal(echoObs.bestMatchSourceEcho.key, 'icon');

const realConsensus = reality.buildModelFallbackObservation(100, 87, {
  coreModelClouds:[
    {key:'ecmwf',cloud:71,weight:40},
    {key:'gfs',cloud:100,weight:30},
    {key:'icon',cloud:100,weight:20}
  ], bestMatchSourceEcho:null
});
assert.equal(realConsensus.decisionMode, 'best-supported');
assert.equal(realConsensus.bestSupportCount, 2);

const turkishLeak = /[ıİşŞğĞçÇ]|\b(?:uydu|bulut|yağış|konum|gözlem|yankı|kaynağı|modeller)\b/iu;
for (const lang of ['en','de']) {
  const text = reality.formatCloudCalibrationReason(echoObs, lang);
  assert.equal(turkishLeak.test(text), false, `${lang} Turkish leak: ${text}`);
  assert.match(text, /ICON/);
}
console.log('v10.7.37 Best Match source-echo de-duplication passed.');
