// Exercise the shipped fetch/cache logic without contacting any provider.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.slice(html.indexOf('let airQualityCache ='), html.indexOf('// ===== v10.7.61 SEMANTIK'));
const valid = html.match(/function isValidNumber\(v\) \{[^}]*\}/)[0];
const T = ['2026-12-15T07:00', '2026-12-15T08:00', '2026-12-15T09:00'];
const area = { timezone: 'Europe/Istanbul', utc_offset_seconds: 10800 };
const bad = {
  ...area,
  current: { time: T[0], european_aqi: 0, pm2_5: 0, pm10: 0, ozone: 0, nitrogen_dioxide: 0,
    sulphur_dioxide: 0, carbon_monoxide: 0, dust: 4, grass_pollen: 3 },
  hourly: { time: T, european_aqi: [0, 27, 0], pm2_5: [0, 11, 0], pm10: [0, 21, 0],
    ozone: [0, 35, 0], nitrogen_dioxide: [0, 11, 0], uv_index: [1, 2, 3], grass_pollen: [5, 6, 7] }
};
const backup = { ...area, hourly: { time: [T[2], T[0], T[1]], european_aqi: [66, 63, 64],
  pm2_5: [56, 55.3, 54], pm10: [57, 57.3, 58], ozone: [32, 31, 30], carbon_monoxide: [123, 200, 201] } };
function setup(primary, secondary) {
  const calls = [];
  const fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push(u);
    if (!u.searchParams.has('domains')) return Response.json(primary);
    if (typeof secondary === 'function') return secondary(opts);
    return Response.json(secondary);
  };
  const mod = new Function('fetch', valid + src + ';return {fetchAirQualityLayer,maskEmptyAqi}')(fetch);
  return { calls, run: () => mod.fetchAirQualityLayer(40.35, 27.97), mask: mod.maskEmptyAqi };
}
(async () => {
  const ok = setup(bad, backup);
  const a = await ok.run();
  assert.equal(a.current.european_aqi, 63);
  assert.equal(a.current.pm2_5, 55.3);
  assert.equal(a.current.carbon_monoxide, 200);
  assert.equal(a.current.sulphur_dioxide, null);
  assert.equal(a.current.aqiSource, 'cams_global');
  assert.equal(a.current.dust, 4);
  assert.equal(a.current.grass_pollen, 3);
  assert.deepEqual(a.hourly.european_aqi, [63, 27, 66]);
  assert.deepEqual(a.hourly.pm2_5, [55.3, 11, 56]);
  assert.deepEqual(a.hourly.uv_index, bad.hourly.uv_index);
  assert.deepEqual(a.hourly.grass_pollen, bad.hourly.grass_pollen);
  assert.equal(await ok.run(), a);
  assert.equal(ok.calls.length, 2);
  assert.equal(ok.calls[1].searchParams.get('domains'), 'cams_global');
  for (const k of ['latitude','longitude','timezone','forecast_days'])
    assert.equal(ok.calls[0].searchParams.get(k), ok.calls[1].searchParams.get(k));
  for (const v of [0, 31, null]) {
    const clean = structuredClone(bad);
    clean.current.european_aqi = v;
    clean.current.ozone = 0.1;
    clean.hourly.ozone = [0.1, 1, 0.2];
    const c = setup(clean);
    assert.deepEqual(await c.run(), clean);
    assert.equal(c.calls.length, 1);
  }
  const offline = structuredClone(bad);
  ok.mask(offline);
  assert.equal(offline.current.european_aqi, null);
  assert.deepEqual(offline.hourly.european_aqi, [null, 27, null]);
  assert.match(html, /maskEmptyAqi\(hamOnbellek.aqData\)/);
  const cases = [
    () => new Response(null, {status:503}), () => new Response('invalid'),
    () => { throw Error('offline'); }, {}, bad, { ...backup, timezone:'UTC' },
    { ...backup, hourly:{...backup.hourly, time:[T[0], T[0]]} },
    { ...backup, hourly:{...backup.hourly, time:[T[1]]} },
    { ...backup, hourly:{time:T, european_aqi:[55,56,57]} },
    { ...backup, hourly:{...backup.hourly, european_aqi:[null, -1, 0]} }
  ];
  for (const failure of cases) {
    const f = setup(bad, failure);
    const r = await f.run();
    assert.equal(r.current.european_aqi, null);
    assert.equal(r.current.ozone, null);
    assert.deepEqual(r.hourly.european_aqi, [null,27,null]);
    assert.deepEqual(r.hourly.uv_index, bad.hourly.uv_index);
    await f.run();
    assert.equal(f.calls.length, 4, 'failed fallback must not persist for 30 minutes');
  }
  const slow = setup(bad, ({signal}) => new Promise((resolve, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), {once:true})));
  assert.equal((await slow.run()).current.european_aqi, null);
  console.log('PASS: primary, hourly merge, old cache, fallback errors and timeout');
})().catch(err => { console.error(err); process.exitCode = 1; });
