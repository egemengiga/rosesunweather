'use strict';
const vm = require('node:vm');
const { extractFunction } = require('./source-functions.cjs');

async function runRetryEvidenceCases(html) {
  const start = html.indexOf('let ghAktifRetryGrubu = null;');
  const end = html.indexOf('async function refreshWeatherIfStale', start);
  if (start < 0 || end <= start) throw new Error('retry implementation not found');
  const noop = () => {};
  const context = {
    console: { info: noop, warn: noop, error: noop },
    activeLanguage: 'tr', weatherIntentEpoch: 7,
    latestWeatherRequestId: 42, activeWeatherRequestId: 42,
    activeWeatherCoordKey: '40.0000_27.0000', activeWeatherRequestStartedAt: Date.now(),
    activeWeatherIntentGeneration: 7, WEATHER_REQUEST_STALE_LOCK_MS: 30000,
    ghYenilemeSebebi: null, ghVeriRedSebebi: null,
    manualLocationEditingActive: () => false,
    document: { visibilityState: 'visible' }, setTimeout, clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext([
    extractFunction(html, 'hasActiveWeatherRequestForCoord'),
    extractFunction(html, 'getWeather'), html.slice(start, end),
    'ghSonCekimSonucu = {coordKey:"40.0000_27.0000",kaynak:"onbellek",istekId:42};',
    'globalThis.readEvidence = () => ghSonCekimSonucu;'
  ].join('\n'), context);
  const result = await context.ghVeriGetirUcDeneme(40, 27, 'active cached location', {},
    { denemeSayisi: 1, sebebiGoster: false });
  const evidence = context.readEvidence();
  return [
    { name: 'duplicate preserves accepted cached-render evidence', pass: evidence?.kaynak === 'onbellek' && evidence?.istekId === 42 },
    { name: 'duplicate cannot open another request', pass: context.latestWeatherRequestId === 42 },
    { name: 'foreign cached-render evidence cannot become duplicate success', pass: result !== 'basarili' && result !== 'onbellek' },
  ];
}

module.exports = { runRetryEvidenceCases };
