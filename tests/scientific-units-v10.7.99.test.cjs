/* Real production functions; independent arithmetic/time expectations.
 * The same cases run inside Chromium and the golden-case deployment gate.
 * GH_SOURCE_HTML supports proving that the pre-fix source fails these cases.
 */
function runScientificCases(api) {
  const rows = [];
  const check = (name, pass, actual) => rows.push({ name, pass: pass === true, actual });
  const now = Date.now();
  const time = [-3, -2, -1, 0].map(h => new Date(now + h * 3600000).toISOString());
  const fallback = (precipitation, interval = 900, extra = {}) => api.buildBestMatchPrecipFallback({
    data: { current: { time: time[3], precipitation, interval, ...extra } }
  });
  for (const [seconds, expected] of [[900, 4], [1800, 2], [3600, 1]]) {
    const r = fallback(1, seconds);
    check(`1 mm in ${seconds}s -> ${expected} mm/h`, r.mmSaat === expected && r.durum === 'WET', r);
    check('model has no observation authority', r.modelYedegi === true && r.kararEtkisi === 0, r);
  }
  for (const value of [null, undefined, '', false, [], NaN, Infinity, -1]) {
    const r = fallback(value, 900, { rain: null, showers: null, snowfall: null });
    check(`missing/invalid amount ${String(value)} is not dry`, r.durum === 'unavailable', r);
  }
  const dry = fallback(0);
  check('measured zero stays dry', dry.durum === 'DRY' && dry.mmSaat === 0, dry);
  for (const interval of [null, 0, -1, Infinity]) {
    const r = fallback(1, interval);
    check('unknown duration cannot produce a rate', r.durum === 'WET' && r.mmSaat === null, r);
  }
  const snow = fallback(1, 900, { rain: 0, showers: 0, snowfall: 0.7 });
  check('snow water equivalent is already in total; no double counting', snow.mmSaat === 4, snow);
  const mixed = fallback(1, 900, { rain: 0.4, showers: 0.6, snowfall: 0 });
  check('rain and showers are components of total', mixed.mmSaat === 4, mixed);
  const trend = (pressure_msl, extra = {}, otherTime = time) => api.getPressureTrendInfo({
    hourly: { time: otherTime, pressure_msl, ...extra.hourly }, ...extra.current && { current: extra.current }
  });
  for (const [past, expected] of [[1000, 4], [1008, -4], [1004, 0]]) {
    const r = trend([past, 1002, 1003, 1004]);
    check(`complete 3h pressure change ${expected}`, r.delta === expected && r.detail.length > 0, r);
  }
  for (const values of [[null, 1000, 1001, 1004], [null, null, 1001, 1004]]) {
    const r = trend(values);
    check('1h/2h difference must not be labelled 3h', r.delta === null && r.detail === '', r);
  }
  const absent = trend([null, null, null, 1004], { current: { pressure_msl: 1004 } });
  check('current cannot impersonate past pressure', absent.delta === null && absent.value === 1004, absent);
  const irregular = [-5, -4, -1, 0].map(h => new Date(now + h * 3600000).toISOString());
  const gap = trend([990, 1000, 1003, 1004], {}, irregular);
  check('three array steps need not equal three hours', gap.delta === null, gap);
  const denseTimes = [-3, -1.5, -1, -0.5, 0].map(h => new Date(now + h * 3600000).toISOString());
  const dense = trend([1000, 1001, 1002, 1003, 1004], {}, denseTimes);
  check('find real 3h timestamp even with extra rows', dense.delta === 4, dense);
  const surface = trend([null, null, null, null], { hourly: { surface_pressure: [900, 901, 902, 904] } });
  check('surface-to-surface trend remains supported', surface.delta === 4 && surface.value === 904, surface);
  const mismatched = trend([null, 1002, 1003, 1004], { hourly: { surface_pressure: [900, 901, 902, 904] } });
  check('do not mix sea-level and surface pressure', mismatched.delta === null && mismatched.value === 1004, mismatched);
  return { passed: rows.filter(r => r.pass).length, failed: rows.filter(r => !r.pass).length, rows };
}

if (require.main === module) {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const html = fs.readFileSync(process.env.GH_SOURCE_HTML || path.join(__dirname, '..', 'index.html'), 'utf8');
  const extract = name => {
    const match = html.match(new RegExp('function ' + name + '\\([^]*?\\n\\}(?=\\n|$)'));
    if (!match) throw Error(`Missing production function: ${name}`);
    return match[0];
  };
  const context = {
    Date, Number, Math, SU_AN_SLOT_MAX_SAPMA_MS: 90 * 60000,
    translateUiText: s => s, fmtNum: (x, d) => Number(x).toFixed(d),
    hourlyArray: (d, k) => d?.hourly?.[k] || [], safeTimeMs: t => Number.isFinite(Date.parse(t)) ? Date.parse(t) : null,
    nearestHourlyIndex: (a, date) => a.reduce((best, t, i) => best < 0 || Math.abs(Date.parse(t) - date) < Math.abs(Date.parse(a[best]) - date) ? i : best, -1)
  };
  vm.createContext(context);
  vm.runInContext(['isValidNumber', 'buildBestMatchPrecipFallback', 'pickPressureValue', 'pressureTrendLabel', 'pressureTrendDetail', 'getPressureTrendInfo'].map(extract).join('\n'), context);
  const result = runScientificCases(context);
  for (const row of result.rows) console.log(`${row.pass ? 'PASS' : 'FAIL'} ${row.name}${row.pass ? '' : ': ' + JSON.stringify(row.actual)}`);
  console.log(`Scientific units/time: ${result.passed} PASS / ${result.failed} FAIL`);
  process.exitCode = result.failed ? 1 : 0;
}
module.exports = { runScientificCases };
