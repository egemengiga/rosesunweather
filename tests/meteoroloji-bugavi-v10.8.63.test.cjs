'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');
const { senaryoKur } = require('./lib/uzun-vade-ortak.cjs');
const NOW = '2026-10-02T14:30:00Z';
const clone = x => JSON.parse(JSON.stringify(x));
const duzMetin = s => String(s).replace(/<[^>]+>/g, '');
const keys = { best_match: 'best', ecmwf_ifs: 'ecmwf', gfs_seamless: 'gfs', icon_seamless: 'icon' };
const fx = senaryoKur({ tz: 'Europe/Istanbul', lat: 40.3517, lon: 27.9743, istekMs: Date.parse(NOW) });
const originals = Object.entries(keys).map(([modelParam, key]) => ({ source: { key, modelParam }, data: fx.yanitlar[modelParam + '|7'].yerel }));
for (const r of originals) for (const group of ['hourly', 'daily']) for (const name of Object.keys(r.data[group])) {
  r.data[group][name] = r.data[group][name].slice(0, group === 'hourly' ? 48 : 2);
}
const noHazards = { hazardContext: { localDays: [], externalAlerts: [] } };

function runCases(html) {
  const c = loadWeather(html, { now: NOW });
  const results = [];
  const test = (name, run) => { try { run(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: e.message }); } };
  test('B01 invalid numeric provider values stay unknown', () => {
    for (const value of [false, true, [], [0], {}, Infinity, -Infinity, ' ', 'Infinity']) assert.equal(c.isValidNumber(value), false, String(value));
    for (const value of [0, -5, 0.2, '0', ' 2.5 ']) assert.equal(c.isValidNumber(value), true, String(value));
  });
  test('B02 missing hour does not duplicate accumulated rain', () => {
    const r = { source: { modelParam: 'ecmwf_ifs' }, data: { hourly: { time: ['2026-10-02T17:00', '2026-10-02T19:00'], precipitation: [2, 0] } } };
    assert.equal(c.hourlyValueForResult(r, 'precipitation', '2026-10-02T18:00'), null);
    assert.equal(c.hourlyValueForResult(r, 'precipitation', '2026-10-02T17:00'), 2);
    assert.equal(c.hourlyValueForResult(r, 'precipitation', '2026-10-02T19:00'), 0);
    assert.equal(c.hourlyValueForResult(r, 'precipitation', '2026-10-02T16:00'), null);
    assert.equal(c.hourlyValueForResult(r, 'precipitation', '2026-10-02T14:00Z'), 2);
    assert.equal(c.hourlyValueForResult(r, 'precipitation', 'bad'), null);
  });
  test('B03 raw probability excludes inferred risk score', () => {
    const models = clone(originals).filter(r => r.source.key !== 'best');
    for (const r of models) { r.data.hourly.precipitation.fill(0.2); r.data.hourly.precipitation_probability.fill(r.source.key === 'ecmwf' ? 90 : null); }
    const r = c.ensembleRainStatsAt(models, '2026-10-02T18:00', 'short');
    assert.equal(r.modelProbability, 90);
    assert.equal(r.probability, 30, 'private trace-risk ceiling preserved');
    for (const m of models) m.data.hourly.precipitation_probability.fill(null);
    assert.equal(c.ensembleRainStatsAt(models, '2026-10-02T18:00', 'short').modelProbability, null);
  });
  test('B04 daily missing precipitation is not a dry day', () => {
    const models = clone(originals);
    for (const r of models) { r.data.hourly.precipitation.fill(null); r.data.hourly.precipitation_probability.fill(null); r.data.hourly.weather_code.fill(null); r.data.daily.precipitation_sum.fill(null); r.data.daily.precipitation_probability_max.fill(null); }
    const e = c.buildWeightedEnsemble(models);
    assert.equal(e.data.daily.precipitation_sum[0], null);
    assert.equal(e.data.daily.precipitation_probability_max[0], null);
    c.renderHourly(e.data);
    // v10.9.03: saatlik matris hucresi = sr-only satir adi + deger; kullanicinin okudugu metin uzerinden sorulur.
    assert.ok(!duzMetin(c.nodes.hourlyForecast.innerHTML).includes('Yağış: 0 mm'));
    c.renderDaily(e.data, null, noHazards);
    assert.ok(!c.nodes.dailyForecast.innerHTML.includes('Yağış: 0 mm'));
    const summary = c.buildWeeklyForecastSummary(e.data, null, noHazards);
    assert.ok(!summary.includes('sakin ve yağışsız'), summary);
    assert.ok(summary.includes('verisi eksik'), summary);
  });
  test('B04 negative control genuine zeros remain visible and dry', () => {
    const e = c.buildWeightedEnsemble(clone(originals));
    assert.equal(e.data.daily.precipitation_sum[0], 0);
    c.renderHourly(e.data);
    assert.ok(duzMetin(c.nodes.hourlyForecast.innerHTML).includes('Yağış: 0 mm'));
    assert.ok(c.buildWeeklyForecastSummary(e.data, null, noHazards).includes('sakin ve yağışsız'));
  });
  test('B05 daily probability uses raw hourly probability', () => {
    const models = clone(originals);
    for (const r of models) { r.data.hourly.precipitation.fill(0.2); r.data.hourly.precipitation_probability.fill(90); r.data.daily.precipitation_probability_max.fill(null); }
    const e = c.buildWeightedEnsemble(models);
    assert.equal(e.current.modelPrecipProb, 90);
    assert.equal(e.current.precipProb, 30);
    assert.equal(e.data.daily.precipitation_probability_max[0], 90);
  });
  test('B06 zero degree today retains frost warning', () => {
    const d = clone(originals[0].data);
    d.hourly.temperature_2m.fill(0); d.hourly.apparent_temperature.fill(0);
    d.daily.temperature_2m_max.fill(10); d.daily.temperature_2m_min.fill(5);
    const summary = c.buildWeeklyForecastSummary(d, null, noHazards);
    assert.ok(summary.startsWith('Bugün') && summary.includes('don riski'), summary);
    d.hourly.temperature_2m.fill(2); d.hourly.apparent_temperature.fill(1);
    assert.ok(!c.buildWeeklyForecastSummary(d, null, noHazards).includes('don riski'));
  });
  test('B07 tomorrow is not labeled Today when first day absent', () => {
    const d = clone(originals[0].data);
    for (const k of Object.keys(d.daily)) d.daily[k] = d.daily[k].slice(1);
    c.renderDaily(d, null, noHazards);
    assert.ok(!c.nodes.dailyForecast.innerHTML.includes('>Bugün</div>'));
    assert.ok(c.nodes.dailyForecast.innerHTML.toLowerCase().includes('cumartesi'));
    const full = clone(originals[0].data);
    c.renderDaily(full, null, noHazards);
    assert.ok(c.nodes.dailyForecast.innerHTML.includes('>Bugün</div>'));
  });
  test('B08 first meaningful precipitation is not called heavy', () => {
    assert.ok(!html.includes('>İlk Güçlü Yağış Saati</div>'));
    assert.ok(html.includes('>İlk Belirgin Yağış Saati</div>'));
  });
  test('B09 calm weekly summary is fully localized', () => {
    const d = clone(originals[0].data);
    for (const lang of ['en', 'de']) {
      c.activeLanguage = lang; c.activeLocale = lang === 'en' ? 'en-US' : 'de-DE';
      const summary = c.buildWeeklyForecastSummary(d, null, noHazards);
      assert.ok(!summary.includes('olacak'), summary);
      assert.ok(lang === 'en' ? summary.startsWith('The next') : summary.startsWith('Die nächsten'), summary);
    }
    c.activeLanguage = 'tr'; c.activeLocale = 'tr-TR';
  });
  test('B10 impossible calendar dates cannot migrate forecast to another day', () => {
    for(const time of ['2026-02-30T18:00', '2026-02-30T18:00+03:00', '2026-02-29T18:00Z', '2026-10-02T25:00', '2026-13-02T17:00']) assert.equal(c.parseIstanbulDate(time), null, time);
    assert.ok(c.parseIstanbulDate('2028-02-29T18:00'));
    assert.ok(c.parseIstanbulDate('2026-10-02T00:00Z'));
  });
  test('B11 negative rain is missing data; negative temperature is valid', () => {
    const r={source:{modelParam:'ecmwf_ifs'},data:{hourly:{time:['2026-10-02T18:00'],precipitation:[-1],temperature_2m:[-5]},daily:{time:['2026-10-02'],precipitation_sum:[-2]}}};
    assert.equal(c.hourlyValueForResult(r,'precipitation','2026-10-02T18:00'),null);
    assert.equal(c.dailyValueForResult(r,'precipitation_sum','2026-10-02'),null);
    assert.equal(c.hourlyValueForResult(r,'temperature_2m','2026-10-02T18:00'),-5);
    const model=c.modelSnapshotForActiveLocation(r,new Date('2026-10-02T15:00:00Z'));
    assert.equal(model.precipitation,null);assert.equal(model.temp,-5);
    for(const value of [0,2]){r.data.hourly.precipitation[0]=value;r.data.daily.precipitation_sum[0]=value;assert.equal(c.hourlyValueForResult(r,'precipitation','2026-10-02T18:00'),value);assert.equal(c.dailyValueForResult(r,'precipitation_sum','2026-10-02'),value);assert.equal(c.modelSnapshotForActiveLocation(r,new Date('2026-10-02T15:00:00Z')).precipitation,value);}
  });
  test('B12 old computed cache adopts new meteorological calculation', () => {
    const models=clone(originals);for(const r of models){r.data.hourly.precipitation.fill(.2);r.data.hourly.precipitation_probability.fill(r.source.key==='ecmwf'?90:null);r.data.daily.precipitation_probability_max.fill(null);}
    const e=c.buildWeightedEnsemble(models);
    const old={successful:models,best:models.find(r=>r.source.key==='best'),settled:models.map(value=>({status:'fulfilled',value})),activeData:e.data,activeCurrent:{...e.current,modelPrecipProb:44},ensemble:e,timestamp:Date.parse(NOW)};
    const migrated=c.onbellekZamanUyumunuSagla(old);
    assert.equal(migrated.activeCurrent.modelPrecipProb,90);assert.equal(migrated.meteorologySchema,1);
    assert.equal(c.onbellekZamanUyumunuSagla(migrated),migrated);
    assert.equal(c.onbellekZamanUyumunuSagla({activeCurrent:{modelPrecipProb:44}}),null);
  });
  test('harness has no swallowed production exception', () => assert.deepEqual(c.__warnings, []));
  return results;
}

if (require.main === module) {
  const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
  const results = runCases(html);
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ': ' + r.error : ''}`);
  assert.ok(results.every(r => r.pass), JSON.stringify(results.filter(r => !r.pass)));
} else {
  module.exports = { runCases };
}
