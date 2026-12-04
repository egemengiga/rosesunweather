'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { extractFunction } = require('./source-functions.cjs');

// Load production declarations without executing startup, network or timers.
function loadWeather(html, { now = '2026-10-02T14:30:00Z', tz = 'Europe/Istanbul' } = {}) {
  const instant = Date.parse(now);
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  const nodes = {};
  const api = {
    Date: FixedDate, Intl, console, URL, URLSearchParams,
    activeLanguage: 'tr', activeLocale: 'tr-TR', activeLocationTimeZone: tz,
    activeTemperatureUnit: 'c', activeWindUnit: 'kmh',
    zonedLocalDateCache: new Map(), zonedDateFormatterCache: new Map(),
    ghGunAnahtarBicimlendirici: null, ghGunAnahtarSaatDilimi: null,
    SunCalc: require('../../suncalc.js'),
    window: { RealityCloud: require('../../reality-cloud.js'), RealityCloudV2: require('../../reality-cloud.js') },
    document: { getElementById: id => nodes[id] || (nodes[id] = { innerHTML: '', textContent: '' }), querySelector: () => null },
    localStorage: { getItem: () => null }, lastWeatherPos: null,
    lastWeatherRenderSnapshot: null, modelSources: [], ghVeriRedSebebi: null,
    translateUiText: x => x, translateElementTree: () => {},
    setupHourlyScrollCue: () => {}, updateWeeklyForecastToggleUI: () => {},
    getWeeklyForecastState: () => false,
    nodes, __warnings: []
  };
  api.console = { ...console, error: (...args) => api.__warnings.push(args.map(String).join(' ')), warn: () => {} };
  vm.createContext(api);
  for (const name of ['weatherMap', 'ensembleWeights', 'cloudEnsembleWeights']) {
    const block = html.match(new RegExp('const ' + name + ' = (\\{[\\s\\S]*?\\n\\});'));
    if (!block) throw new Error('Missing production constant: ' + name);
    vm.runInContext(block[0], api);
  }
  const names = [...new Set([...html.matchAll(/^(?:async )?function (\w+)\s*\(/gm)].map(m => m[1]))];
  const declarations = names.map(n => n === 'escapeHtml'
    ? html.match(/^function escapeHtml\([\s\S]*?^\}/m)[0]
    : extractFunction(html, n));
  vm.runInContext(declarations.join('\n'), api, { timeout: 5000 });
  for (const name of ['TRACE_RAIN_MAX_MM', 'WEAK_RAIN_MIN_MM', 'MEANINGFUL_RAIN_MIN_MM', 'SU_AN_SLOT_MAX_SAPMA_MS', 'SEMSIYE_OLASILIK_ESIGI',
    'SNOW_WMO_CODES', 'SLEET_WMO_CODES', 'SNOW_SAFE_MAX_TEMP_C', 'SLEET_SAFE_MAX_TEMP_C', 'WIND_SLOTS79', 'WIND_SLOT_LABELS79']) {
    const block = html.match(new RegExp('const ' + name + ' = [^;]+;'));
    if (block) vm.runInContext(block[0], api);
  }
  for (const block of html.matchAll(/^const (?:YUKSEK_INCE_BULUT\w*|UV_KORUMA_MIN|UV_YUKSEK_MIN|UV_GUNDUZ_DILIMLERI|GUNES_\w+|UV_ACIK_FARK_MIN) = [^;]+;/gm)) {
    vm.runInContext(block[0], api);
  }
  // Daily rendering captures chart rows; load its real presentation state too.
  const chartStart = html.indexOf('const UI79_COPY =');
  const chartEnd = html.indexOf('function copy79()', chartStart);
  if (chartStart >= 0 && chartEnd > chartStart) vm.runInContext(html.slice(chartStart, chartEnd), api);
  // Display infrastructure is outside the meteorological calculation under test.
  api.translateUiText = x => x;
  api.translateElementTree = () => {};
  api.setupHourlyScrollCue = () => {};
  api.updateWeeklyForecastToggleUI = () => {};
  api.getWeeklyForecastState = () => false;
  api.sourceRoot = path.resolve(__dirname, '../..');
  return api;
}
module.exports = { loadWeather };
