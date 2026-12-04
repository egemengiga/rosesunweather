const assert = require('node:assert/strict');
const path = require('node:path');
const realityCloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));
const V2 = realityCloud.RealityCloudV2 || realityCloud;

// 10 Türkiye + 10 dünya: v10.7.50 dar konflikt kapisinin normal hava
// senaryolarini bozmamasini denetleyen deterministik karar-katmani matrisi.
// Bu test CANLI API testi degildir; provider gozlemi geldikten sonraki production
// applyObservationToCurrent() fonksiyonunu farkli bulut/gunes/yagis kombinasyonlariyla kosar.
const cases = [
  { name:'Marmarakoy/Bandırma', zone:'TR', core:3,  sat:97, best:19, day:true,  sun:true,  text:'Açık', rainy:false, expectedCloud:3,  expectedText:'Açık', quarantine:true },
  { name:'İstanbul',          zone:'TR', core:42, sat:48, best:44, day:true,  sun:true,  text:'Parçalı Bulutlu', rainy:false, expectedCloud:42, expectedText:'Parçalı Bulutlu' },
  { name:'Ankara',            zone:'TR', core:8,  sat:12, best:10, day:true,  sun:false, text:'Açık', rainy:false, expectedCloud:8,  expectedText:'Açık' },
  { name:'İzmir',             zone:'TR', core:18, sat:32, best:21, day:true,  sun:true,  text:'Az Bulutlu', rainy:false, expectedCloud:25, expectedText:'Güneşli / Az Bulutlu' },
  { name:'Antalya',           zone:'TR', core:66, sat:88, best:72, day:true,  sun:false, text:'Çok Bulutlu', rainy:false, expectedCloud:77, expectedText:'Çok Bulutlu' },
  { name:'Trabzon',           zone:'TR', core:85, sat:92, best:80, day:true,  sun:false, text:'Yağmurlu', rainy:true, expectedCloud:89, expectedText:'Yağmurlu' },
  { name:'Erzurum',           zone:'TR', core:15, sat:25, best:18, day:false, sun:null,  text:'Az Bulutlu', rainy:false, expectedCloud:15, expectedText:'Az Bulutlu' },
  { name:'Diyarbakır',        zone:'TR', core:5,  sat:0,  best:9,  day:true,  sun:true,  text:'Açık', rainy:false, expectedCloud:5,  expectedText:'Açık' },
  { name:'Konya',             zone:'TR', core:31, sat:58, best:36, day:true,  sun:true,  text:'Parçalı Bulutlu', rainy:false, expectedCloud:45, expectedText:'Güneşli / Parçalı Bulutlu' },
  { name:'Kastamonu',         zone:'TR', core:78, sat:96, best:74, day:true,  sun:false, text:'Sağanak Yağış', rainy:true, expectedCloud:87, expectedText:'Sağanak Yağış' },

  { name:'London',            zone:'WORLD', core:72, sat:84, best:69, day:true,  sun:false, text:'Çok Bulutlu', rainy:false, expectedCloud:72, expectedText:'Çok Bulutlu' },
  { name:'Paris',             zone:'WORLD', core:24, sat:30, best:22, day:true,  sun:true,  text:'Az Bulutlu', rainy:false, expectedCloud:27, expectedText:'Güneşli / Parçalı Bulutlu' },
  { name:'Bremen',            zone:'WORLD', core:12, sat:20, best:15, day:true,  sun:true,  text:'Açık', rainy:false, expectedCloud:16, expectedText:'Güneşli / Az Bulutlu' },
  { name:'Rome',              zone:'WORLD', core:9,  sat:15, best:11, day:true,  sun:true,  text:'Açık', rainy:false, expectedCloud:12, expectedText:'Açık' },
  { name:'New York',          zone:'WORLD', core:46, sat:52, best:48, day:true,  sun:false, text:'Parçalı Bulutlu', rainy:false, expectedCloud:49, expectedText:'Parçalı Bulutlu' },
  { name:'Tokyo',             zone:'WORLD', core:61, sat:70, best:64, day:true,  sun:false, text:'Çok Bulutlu', rainy:false, expectedCloud:61, expectedText:'Çok Bulutlu' },
  { name:'Sydney',            zone:'WORLD', core:28, sat:36, best:30, day:true,  sun:true,  text:'Parçalı Bulutlu', rainy:false, expectedCloud:28, expectedText:'Parçalı Bulutlu' },
  { name:'Cape Town',         zone:'WORLD', core:82, sat:95, best:79, day:true,  sun:false, text:'Çok Bulutlu', rainy:false, expectedCloud:89, expectedText:'Kapalı / Çok Bulutlu' },
  { name:'Singapore',         zone:'WORLD', core:91, sat:98, best:88, day:true,  sun:false, text:'Yağmurlu', rainy:true, expectedCloud:91, expectedText:'Yağmurlu' },
  { name:'Reykjavik',         zone:'WORLD', core:68, sat:75, best:70, day:false, sun:null,  text:'Çok Bulutlu', rainy:false, expectedCloud:68, expectedText:'Çok Bulutlu' }
];

let quarantined = 0;
for (const c of cases) {
  const current = {
    cloudCover:c.core, forecastCloudCover:c.core,
    condition:{ icon:'bi-cloud', text:c.text, rainy:c.rainy }
  };
  const obs = {
    kind:'cloud-mask', usableForCloud:true, fresh:true,
    observedCloud:c.sat, localCloudPct:c.sat, cloudPct:c.sat,
    satelliteWeight:c.day ? 0.50 : 1,
    directSun:c.sun, bestMatchCloud:c.best,
    observationPeriod:c.day ? 'day' : 'night', ageMinutes:10,
    centerCloud:c.sat >= 50
  };
  const out = V2.applyObservationToCurrent(current, obs, c.day);
  assert.equal(out.cloudCover, c.expectedCloud, `${c.name}: cloud amount`);
  assert.equal(out.condition.text, c.expectedText, `${c.name}: condition`);
  const q = out.currentCloudObservation?.conflictQuarantined === true;
  if (q) quarantined += 1;
  assert.equal(q, c.quarantine === true, `${c.name}: quarantine state`);
}
assert.equal(cases.filter(x=>x.zone==='TR').length, 10);
assert.equal(cases.filter(x=>x.zone==='WORLD').length, 10);
assert.equal(quarantined, 1, 'dar kapı yalnız Marmarakoy/Bandırma extreme conflict senaryosunda tetiklenmeli');
console.log('v10.7.50 10 TR + 10 world deterministic cloud-mask scenario matrix: PASS (20/20)');
