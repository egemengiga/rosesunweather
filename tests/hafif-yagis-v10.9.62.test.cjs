'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');
const source = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

// Marmarakoy, 00:12 TSİ. The archived Core 3 signal overlapped a dry field
// observation and previously produced an active umbrella decision.
const archived = require('./fixtures/marmarakoy-0012-core3.json');
const dryPassage = loadWeather(source,{now:'2026-11-30T21:12:00Z'});
vm.runInContext('let ghSaatKaynagiIzleniyor = false;',dryPassage);
const products = Object.entries({ecmwf:'ecmwf_ifs',icon:'icon_seamless',gfs:'gfs_seamless'}).map(([key,param])=>{
  const hourly = {time:archived.hourly.time.map(t=>new Date(Date.parse(t+'Z')+10800000).toISOString().slice(0,16)+'+03:00')};
  for (const [field, values] of Object.entries(archived.hourly)) {
    if (field.endsWith('_'+param)) hourly[field.slice(0,-param.length-1)] = values;
  }
  return {source:{key,modelParam:param},data:{hourly,latitude:archived.latitude,longitude:archived.longitude,timezone:'Europe/Istanbul'}};
});
dryPassage.lastWeatherPos = {lat:archived.latitude,lon:archived.longitude};
const dryData = dryPassage.buildWeightedEnsemble(products).data;
const decision = dryPassage.analyzeRainStart(dryData);
const activeHour = decision.rows.find(row=>row.time.startsWith('2026-12-01T01:00'));
assert.ok(activeHour);
assert.equal(activeHour.possible,false,'current dry hour must retain the base decision');
assert.equal(activeHour.precip,0.16,'the forecast accumulation remains available');
assert.equal(dryData.hourly.ensemble_light_liquid_rain,undefined,'the withdrawn rule does not feed any forecast card');
assert.equal(decision.rainIntervalActive,false,'weak model accumulation cannot open a currently active window');
console.log('Marmarakoy 00:12 PASS: archived dry passage leaves no active rain or umbrella window');
