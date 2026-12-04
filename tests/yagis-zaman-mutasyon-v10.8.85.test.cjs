'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {runCases}=require('./yagis-zaman-cizgisi-v10.8.85.test.cjs');
const html=fs.readFileSync('index.html','utf8');
const mutations=[
  ['strong rain hides earlier onset','const first = rows.find(r => r.possible || r.strong) || null;','const first = firstStrong || firstPossible || null;'],
  ['completed interval reused','ms !== null && ms > now.getTime();','ms !== null && ms >= now.getTime();'],
  ['rounded zero is active','if (isActive) {','if (isActive || minutes === 0) {'],
  ['end label replaces interval','return `${safeTimeLabel(result.rainIntervalStart)}–${safeTimeLabel(result.rainIntervalEnd)}`;','return safeTimeLabel(result.rainIntervalEnd);'],
  ['weak ETA leaks into strong-rain gate','strongEtaMinutes !== null && strongEtaMinutes <= 8 * 60','etaMinutes !== null && etaMinutes <= 8 * 60'],
  ['atmospheric ETA uses end instead of start','(intervalStartMs - now.getTime()) / 60000','(intervalEndMs - now.getTime()) / 60000'],
  ['missing atmospheric humidity becomes zero','const h = isValidNumber(humidity[i]) ? Number(humidity[i]) : null;','const h = Number(humidity[i]);'],
  ['overlapping horizon interval is lost','if (dt.getTime() - 3600000 >= endTime) break;','if (dt.getTime() > endTime) break;']
];
for(const [name,from,to] of mutations){
  assert.ok(html.includes(from),'mutation target exists: '+name);
  const failed=runCases(html.replace(from,to)).filter(r=>!r.pass);
  assert.ok(failed.length>0,'regression must be caught: '+name);
  console.log(`DETECTED ${name}: ${failed.length} failed checks`);
}
console.log(`v10.8.85 rain timeline mutation gate: ${mutations.length}/${mutations.length} DETECTED`);
