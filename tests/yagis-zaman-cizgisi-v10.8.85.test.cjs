'use strict';
// Fixed clock + real production functions. Hourly rain is a preceding-hour sum.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');
const { extractFunction } = require('./lib/source-functions.cjs');

function fixture(now, values) {
  const hour = Math.floor(Date.parse(now) / 3600000) * 3600000;
  const rows = Array.from({length: 14}, (_, i) => values[i] || [0, 0, 0]);
  return { hourly: {
    time: rows.map((_, i) => new Date(hour + i * 3600000).toISOString()),
    precipitation: rows.map(r => r[0]), precipitation_probability: rows.map(r => r[1]),
    ensemble_rain_vote_pct: rows.map(r => r[2]), weather_code: rows.map(r => r[0] > 0 ? 61 : 0),
    relative_humidity_2m: rows.map(() => 85), temperature_2m: rows.map(() => 18),
    dew_point_2m: rows.map(() => 16)
  }};
}

function runCases(html) {
  const results = [];
  const check = (name, pass, evidence) => results.push({name, pass: !!pass, evidence});
  for (const tz of ['Europe/Istanbul', 'Europe/Berlin', 'America/New_York', 'Asia/Kolkata', 'Pacific/Auckland']) {
    const now = '2026-10-13T09:10:00Z';
    const api = loadWeather(html, {now, tz});
    let data = fixture(now, {1:[0.6,35,50],3:[2,65,70]});
    let r = api.analyzeRainStart(data);
    check(tz + ': earlier possible rain precedes later strong rain', r.first?.index === 1 && r.etaMinutes === 0 && r.rainIntervalActive, {first:r.first?.index,eta:r.etaMinutes,active:r.rainIntervalActive});
    check(tz + ': strong rain and peak are still retained', r.firstStrong?.index === 3 && r.peak?.index === 3 && r.decision === 'take', {strong:r.firstStrong?.index,peak:r.peak?.index,decision:r.decision});
    data = fixture(now, {2:[2,65,70]}); r = api.analyzeRainStart(data);
    check(tz + ': future interval ETA uses start', r.etaMinutes === 50 && !r.rainIntervalActive, r.etaMinutes);
    const label = typeof api.rainWindowTimeLabel === 'function' ? api.rainWindowTimeLabel(r) : api.safeTimeLabel(r.first.time);
    const expected = api.safeTimeLabel(r.rainIntervalStart) + '–' + api.safeTimeLabel(r.rainIntervalEnd);
    check(tz + ': displayed window agrees with ETA, with no minute-level onset claim', label === expected, {label,expected});
    let nc = api.analyzeNowcast(data);
    check(tz + ': atmospheric trend uses the same interval start ETA', nc.metrics.rainEtaMinutes === 50 && nc.metrics.rainIntervalStart === r.rainIntervalStart, nc.metrics);
    data = fixture(now,{1:[2,65,70]}); nc = api.analyzeNowcast(data);
    check(tz + ': active atmospheric trend does not forecast onset later', nc.metrics.rainEtaMinutes === 0 && nc.metrics.rainIntervalActive === true, nc.details[0]);
    data.hourly.relative_humidity_2m.fill(null);nc=api.analyzeNowcast(data);
    check(tz + ': missing humidity does not act as a measured zero-humidity veto', nc.metrics.firstMeaningfulRainTime === data.hourly.time[1], nc.metrics.firstMeaningfulRainTime);
    data = fixture(now,{1:[2,65,70]});data.hourly.precipitation_probability.fill(null);nc=api.analyzeNowcast(data);
    check(tz + ': strong amount survives unknown probability', nc.metrics.firstMeaningfulRainTime === data.hourly.time[1] && nc.metrics.maxProb === null, nc.metrics.firstMeaningfulRainTime);
    data = fixture(now,{1:[2,65,70]});data.hourly.relative_humidity_2m.fill(20);nc=api.analyzeNowcast(data);
    check(tz + ': measured low humidity veto remains', nc.metrics.firstMeaningfulRainTime === null, nc.metrics.firstMeaningfulRainTime);
    const exact = loadWeather(html, {now:'2026-10-13T10:00:00Z',tz});
    data = fixture('2026-10-13T10:00:00Z', {0:[2,65,70]}); r = exact.analyzeRainStart(data);
    check(tz + ': completed interval cannot cause a new umbrella alert', !r.first && r.decision === 'none' && r.maxPrecip === 0, {first:r.first?.index,decision:r.decision,max:r.maxPrecip});
    nc = exact.analyzeNowcast(data);
    check(tz + ': completed atmospheric rain cannot raise future precipitation risk', nc.metrics.firstMeaningfulRainTime === null && nc.metrics.maxPrecip === 0, nc.metrics);
    data = fixture('2026-10-13T10:00:00Z', {0:[2,65,70],1:[2,65,70]}); r = exact.analyzeRainStart(data);
    check(tz + ': continuing rain starts in the new interval', r.first?.index === 1 && r.rainIntervalActive, {first:r.first?.index,active:r.rainIntervalActive});
    const stale = fixture('2026-10-12T09:10:00Z', {13:[2,65,70]}); r = api.analyzeRainStart(stale);
    check(tz + ': expired forecast never becomes active rain', !r.first && !r.rainIntervalActive && r.etaMinutes === null, {first:r.first?.index,eta:r.etaMinutes});
    data = fixture(now, {1:[0.2,35,0]}); r = api.analyzeRainStart(data);
    check(tz + ': trace rain remains below umbrella threshold', !r.first && r.decision === 'none', r.decision);
    data = fixture(now,{13:[2,65,70]});r=api.analyzeRainStart(data);
    check(tz + ': interval overlapping final minutes of 12-hour horizon is retained', r.first?.index===13 && r.etaMinutes===710, {first:r.first?.index,eta:r.etaMinutes});
    data=fixture(now,{13:[2,65,70]});r=api.analyzeRainStart(data,11);
    check(tz + ': interval entirely beyond horizon is excluded', !r.first && r.maxPrecip===0, {first:r.first?.index,max:r.maxPrecip});
  }
  const api = loadWeather(html);
  api.activeDistanceUnit = 'km';
  vm.runInContext(html.slice(html.indexOf('const UI_EXACT ='), html.indexOf('function translateUiText(')), api);
  vm.runInContext(extractFunction(html, 'translateUiText'), api);
  for (const lang of ['tr','en','de']) {
    check(lang + ': rounded zero ETA is not an observation of active rain', !/aktif|active|aktiv/.test(api.formatEta(0,lang,false)), api.formatEta(0,lang,false));
    check(lang + ': explicit active interval remains active', /aktif|active|aktiv/.test(api.formatEta(0,lang,true)), api.formatEta(0,lang,true));
    const text = api.formatUmbrellaActionAfterEta(0,lang,true);
    check(lang + ': active advice is a natural immediate action', !/şu an aktif dışarı|currently active|derzeit aktiv/.test(text), text);
    const sentence = api.translateUiText('Model yağış penceresi (12:00–13:00) şu an aktif. Aktif model yağış penceresi nedeniyle açık plan riskli.', lang);
    check(lang + ': active model window is fully translated', lang === 'tr' || !/[çğışİŞĞÇ]|\b(?:itibarıyla|bulunuyor|nedeniyle|pencere)\b/.test(sentence), sentence);
  }
  const now = '2026-10-13T09:10:00Z';
  const near = loadWeather(html, {now});
  const r = near.analyzeRainStart(fixture(now, {1:[0.6,35,50],11:[0.5,40,0]}));
  check('8-hour strong-rain gate uses strong ETA, not earlier weak ETA', r.first?.index === 1 && r.firstStrong?.index === 11 && r.decision === 'optional', {first:r.first?.index,strong:r.firstStrong?.index,decision:r.decision});
  const seconds = loadWeather(html, {now:'2026-10-13T09:59:40Z'});
  const close = seconds.analyzeRainStart(fixture('2026-10-13T09:59:40Z',{2:[2,65,70]}));
  check('sub-minute future interval is very near, not already active', close.etaMinutes === 0 && !close.rainIntervalActive && !/aktif|active|aktiv/.test(seconds.formatEta(close.etaMinutes,'tr',close.rainIntervalActive)), {eta:close.etaMinutes,active:close.rainIntervalActive});
  return results;
}

if (require.main === module) {
  const html = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.resolve(__dirname,'../index.html'),'utf8');
  const results = runCases(html);
  for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + ': ' + JSON.stringify(r.evidence));
  console.log(`v10.8.85 rain timeline: ${results.filter(r=>r.pass).length}/${results.length} PASS`);
  if (results.some(r=>!r.pass)) process.exitCode=1;
}
module.exports={runCases,fixture};
