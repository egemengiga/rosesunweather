'use strict';
/* v10.9.61 — Hızlı gelen yağış bandı (Marmarakoy 22:09), AMeDAS ground, kuru kar false-ice,
 * karla karışık yağmur WMO 68/69/83/84, donan yağmur / sert rüzgâr kararları,
 * karFaziCoz direct-WET, dolusuz gök gürültüsü, DE "Unterteil", SW rainviewer.js kilidi.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { extractFunction } = require('./lib/source-functions.cjs');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const RV_SRC = fs.readFileSync(path.join(ROOT, 'rainviewer.js'), 'utf8');
const RP_SRC = fs.readFileSync(path.join(ROOT, 'reality-precip.js'), 'utf8');
const RU_SRC = fs.readFileSync(path.join(ROOT, 'i18n-ru.js'), 'utf8');
const SW_SRC = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');

let checks = 0;
const ok = (cond, label) => { assert(cond, label); checks++; };

// ── 0) Kiril bütçesi + SW + AMeDAS kaynak kodu ──
{
  const cyrCount = (HTML.match(/[\u0400-\u04FF]/g) || []).length;
  ok(cyrCount <= 20000, `index.html Cyrillic budget <= 20000 (actual ${cyrCount})`);
  ok(SW_SRC.includes('path.endsWith("/rainviewer.js")'), 'service-worker.js caches rainviewer.js');
  ok(!/tur:\s*"yer"/.test(RP_SRC), 'reality-precip.js no longer emits Turkish tur:"yer" for AMeDAS');
}

// ── 1) Production VM yükleme ──
const ctx = {
  Date, Math, Number, Set, Array, Object, String, Boolean, Map, RegExp, console,
  SUPPORTED_LANGUAGES: ['tr', 'en', 'de', 'ru'],
  activeLanguage: 'tr',
  activeTemperatureUnit: 'C',
  activeDistanceUnit: 'km',
  WEAK_RAIN_MIN_MM: 0.50,
  MEANINGFUL_RAIN_MIN_MM: 1.0,
  TRACE_RAIN_MAX_MM: 0.45,
  SNOW_WMO_CODES: [71, 73, 75, 77, 85, 86],
  SLEET_WMO_CODES: [68, 69, 83, 84],
  SNOW_SAFE_MAX_TEMP_C: 2.5,
  SLEET_SAFE_MAX_TEMP_C: 4.0,
  isValidNumber: v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)),
  numericOrZero: v => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) ? Number(v) : 0,
  hourlyArray: (data, key) => Array.isArray(data?.hourly?.[key]) ? data.hourly[key] : [],
  isThunderIconAllowed: () => false,
  calculateFloodRiskForIndices: () => ({ level: 0, startIndex: null }),
  wmo(c) { return ctx.weatherMap[Number(c)] || { icon: 'bi-cloud', text: 'Bilinmeyen / Bulutlu', rainy: false }; }
};
vm.createContext(ctx);
const wmMatch = HTML.match(/const weatherMap = \{[\s\S]*?\n\};/);
ok(!!wmMatch, 'weatherMap found');
vm.runInContext(wmMatch[0].replace(/^const /, 'var '), ctx);

for (const fn of [
  'modelRainRateMmH',
  'currentRainPresentation',
  'significantRainSignalFromValues',
  'traceRainSignalFromValues',
  'coreTraceRainConsensus',
  'caprazTeyitliHafifCiseleme',
  'karFaziCoz',
  'caprazTeyitliKar',
  'rainConditionByIntensity',
  'calculateLocalHazardsForIndices'
]) {
  vm.runInContext(extractFunction(HTML, fn), ctx);
}

// Isolated i18n VM using full production UI_EXACT + UI_PHRASES + i18n-ru + translateUiText
const trCtx = vm.createContext({
  console, Math, Date, Number, String, Array, Object, Set, Map, RegExp, Boolean,
  activeLanguage: 'de', activeUnitSystem: 'metric', activeTemperatureUnit: 'c',
  activeWindUnit: 'kmh', activePressureUnit: 'hpa', activePrecipUnit: 'mm', activeDistanceUnit: 'km',
  convertUnitsInText: s => s
});
trCtx.globalThis = trCtx;
vm.runInContext(HTML.slice(HTML.indexOf('const UI_EXACT ='), HTML.indexOf('function translateAttributes(')), trCtx);
vm.runInContext(RU_SRC, trCtx);
vm.runInContext('if (globalThis.GH_RU_SOZLUK) { UI_EXACT.ru = GH_RU_SOZLUK.exact || {}; UI_PHRASES.ru = GH_RU_SOZLUK.phrases || []; }', trCtx);
ctx.translateUiText = (s, l) => trCtx.translateUiText(s, l);

// ── 2) P1-1: JMA AMeDAS (ground + geriye dönük yer savunması) ──
{
  const now = Date.parse('2026-11-30T12:00:00Z');
  const damga = new Date(now - 5 * 60000).toISOString();
  const wetGround = ctx.currentRainPresentation({ precipitation: 10 }, { kaynak: 'amedas', tur: 'ground', durum: 'WET', mmSaat: 15, taze: true, kapsam: true, damga }, null, now);
  ok(wetGround.wet === true && wetGround.currentState === 'wet', 'AMeDAS tur:ground WET is wet');
  const dryGround = ctx.currentRainPresentation({ precipitation: 0 }, { kaynak: 'amedas', tur: 'ground', durum: 'DRY', mmSaat: 0, taze: true, kapsam: true, damga }, null, now);
  ok(dryGround.directDry === true && dryGround.currentState === 'dry', 'AMeDAS tur:ground DRY is directDry');
  const wetLegacyYer = ctx.currentRainPresentation({ precipitation: 10 }, { kaynak: 'amedas', tur: 'yer', durum: 'WET', mmSaat: 15, taze: true, kapsam: true, damga }, null, now);
  ok(wetLegacyYer.wet === true, 'Legacy tur:yer defensively accepted in currentRainPresentation');
}

// ── 3) Marmarakoy 22:09 & 22:10 hızlı adveksiyon yağış varışı + tek-kare gürültü koruması ──
{
  const now2209 = Date.parse('2026-11-30T19:09:00Z');
  const now2212 = Date.parse('2026-11-30T19:12:00Z');
  const models = [
    { source: { key: 'ecmwf' }, available: true, currentSlotFresh: true, precipitation: 0.3, precipProb: 78, weatherCode: 51, humidity: 81 },
    { source: { key: 'icon' },  available: true, currentSlotFresh: true, precipitation: 0.2, precipProb: 20, weatherCode: 3,  humidity: 79 },
    { source: { key: 'gfs' },   available: true, currentSlotFresh: true, precipitation: 0.4, precipProb: 82, weatherCode: 51, humidity: 92 }
  ];
  const consensus = ctx.coreTraceRainConsensus(models);
  const best = { idx: 22, temp: 6.3, humidity: 81, dewPoint: 3.3, cloudCover: 100, cloudLow: 95, cloudMid: 85, cloudHigh: 60, precipitation: 0.29, precipitationKnown: true, precipProb: 60, modelPrecipProb: 60, weatherCode: 51 };
  const run = (rv, nowMs) => ctx.caprazTeyitliHafifCiseleme({
    best, observation: { kaynak: 'best_match', durum: 'WET', rainviewerEvidence: rv },
    rainPresentation: { wet: false, directDry: false, satelliteClearBreak: false },
    coreRainConsensus: consensus, modelResults: models, nowMs
  });

  // Actual historical PNGs and motion/noise are tested in the v62 radar replay.
  const confirmedMotion = run({ frame: 1796065200, status: 'NEARBY_WET', supported: false,
    centerDbz: 17, wetPixels: 4, echoPixels: 4, maxNeighborhoodDbz: 26, movingEcho: true }, now2209);
  ok(confirmedMotion.confirmed === true, 'A verified moving echo supports the rain decision');

  // NEGATIVE: true single-frame glitch (0 wet pixels in 12km on prev frame!) MUST stay rejected
  const rGlitch = run({ frame: 1796065200, status: 'NEARBY_WET', supported: false, centerDbz: 26, wetPixels: 8, echoPixels: 9, maxNeighborhoodDbz: 26, previousDbz: null, previousWetPixels: 0, previousEchoPixels: 0, previousAdvectionWetPixels: 0, previousAdvectionMaxDbz: null }, now2209);
  ok(rGlitch.confirmed === false && rGlitch.reason === 'rv_single_frame', 'True single-frame radar glitch stays rejected');

  // NEGATIVE: weak advection (<8 px or <20 dBZ) MUST stay rejected
  const rWeakAdv = run({ frame: 1796065200, status: 'NEARBY_WET', supported: false, centerDbz: 17, wetPixels: 5, echoPixels: 7, maxNeighborhoodDbz: 26, previousDbz: null, previousWetPixels: 0, previousEchoPixels: 0, previousAdvectionWetPixels: 4, previousAdvectionMaxDbz: 18 }, now2209);
  ok(rWeakAdv.confirmed === false && rWeakAdv.reason === 'rv_single_frame', 'Weak advection clutter stays rejected');
}

// ── 4) P1-2: Sıradan kış karı false-ice üretmez; gerçek donan yağmur ve sıvı yağmur üretir ──
{
  const mkData = (code, precip, rain, snowfall, temp) => ({
    hourly: {
      precipitation: [precip, precip, precip, precip],
      rain: [rain, rain, rain, rain],
      showers: [0, 0, 0, 0],
      snowfall: [snowfall, snowfall, snowfall, snowfall],
      precipitation_probability: [80, 80, 80, 80],
      weather_code: [code, code, code, code],
      wind_gusts_10m: [18, 18, 18, 18],
      wind_speed_10m: [10, 10, 10, 10],
      visibility: [4000, 4000, 4000, 4000],
      temperature_2m: [temp, temp, temp, temp],
      apparent_temperature: [temp - 3, temp - 3, temp - 3, temp - 3]
    }
  });
  const snowHaz = ctx.calculateLocalHazardsForIndices(mkData(71, 0.6, 0, 0.5, -6), [0, 1, 2, 3]);
  ok(!snowHaz.some(h => h.family === 'ice'), 'Ordinary dry snow (-6C, rain:0) produces NO ice_watch: ' + JSON.stringify(snowHaz));

  const frzHaz = ctx.calculateLocalHazardsForIndices(mkData(66, 0.8, 0.8, 0, -1), [0, 1, 2, 3]);
  ok(frzHaz.some(h => h.family === 'ice'), 'Freezing rain WMO 66 produces ice hazard');

  const subZeroLiquid = ctx.calculateLocalHazardsForIndices(mkData(61, 0.5, 0.5, 0, -1), [0, 1, 2, 3]);
  ok(subZeroLiquid.some(h => h.family === 'ice'), 'Sub-zero liquid rain (rain:0.5 x3 >=1) produces ice_watch');
}

// ── 5) P2-1: Karla Karışık Yağmur (WMO 68/69/83/84) ──
{
  for (const c of [68, 69, 83, 84]) {
    const w = ctx.wmo(c);
    ok(w.rainy === true && w.icon === 'bi-cloud-sleet' && /Karla Karışık Yağmur/.test(w.text), `wmo(${c}) is sleet: ${JSON.stringify(w)}`);
  }
  ok(ctx.rainConditionByIntensity(68, 75, 0.2).text === 'Karla Karışık Yağmur', 'trace WMO 68 stays sleet');
  ok(ctx.rainConditionByIntensity(68, 75, 0.8).text === 'Karla Karışık Yağmur', 'moderate WMO 68 stays sleet');
  ok(ctx.rainConditionByIntensity(68, 75, 2.0).icon === 'bi-cloud-sleet', 'heavy WMO 68 keeps sleet icon');
  ok(ctx.translateUiText('Karla Karışık Yağmur', 'en') === 'Sleet', 'EN sleet');
  ok(ctx.translateUiText('Karla Karışık Yağmur', 'de') === 'Schneeregen', 'DE sleet');
  ok(ctx.translateUiText('Karla Karışık Yağmur', 'ru') === 'Мокрый снег', 'RU sleet');
}

// ── 6) P2-5: karFaziCoz direct WET tek model 0.0 mm baskısı kapandı ──
{
  const caseA = ctx.karFaziCoz({
    best: { temp: 1.2, precipitation: 1.5, weatherCode: 61 },
    modelResults: [
      { source: { key: 'ecmwf' }, available: true, currentSlotFresh: true, precipitation: 0.0, weatherCode: 71 },
      { source: { key: 'icon' },  available: true, currentSlotFresh: true, precipitation: 1.5, weatherCode: 61 },
      { source: { key: 'gfs' },   available: true, currentSlotFresh: true, precipitation: 1.5, weatherCode: 61 }
    ]
  });
  ok(caseA.phase === 'rain', 'karFaziCoz: ECMWF 0mm snow does NOT override 2 rain models: ' + JSON.stringify(caseA));

  const caseB = ctx.karFaziCoz({
    best: { temp: 0.2, precipitation: 1.0, weatherCode: 71 },
    modelResults: [
      { source: { key: 'ecmwf' }, available: true, currentSlotFresh: true, precipitation: 0.0, weatherCode: 66 },
      { source: { key: 'icon' },  available: true, currentSlotFresh: true, precipitation: 1.0, weatherCode: 71 },
      { source: { key: 'gfs' },   available: true, currentSlotFresh: true, precipitation: 1.0, weatherCode: 71 }
    ]
  });
  ok(caseB.phase === 'snow', 'karFaziCoz: ECMWF 0mm freezing does NOT override 2 snow models: ' + JSON.stringify(caseB));
}

// ── 7) P2-7: Dolusuz gök gürültüsü + Almanca "Unterteil" düzeltmesi ──
{
  const thunderNoHail = ctx.calculateLocalHazardsForIndices({
    hourly: {
      precipitation: [2, 2], rain: [2, 2], showers: [0, 0], snowfall: [0, 0],
      precipitation_probability: [70, 70], weather_code: [95, 95],
      wind_gusts_10m: [65, 65], wind_speed_10m: [35, 35], visibility: [6000, 6000],
      temperature_2m: [20, 20], apparent_temperature: [20, 20]
    }
  }, [0, 1]);
  const th = thunderNoHail.find(h => h.family === 'thunder');
  ok(th && !/dolu/i.test(th.baseText), 'WMO 95 hailAtEvent:false omits dolu from baseText: ' + JSON.stringify(th));
  const deMap = ctx.translateUiText('Bild: 5 Min alt. An Ihrem Standort gibt es in diesem Bild ein Radarecho.', 'de');
  ok(deMap.includes('5 Min alt.') && !deMap.includes('Unterteil'), 'DE map note keeps "5 Min alt." without Unterteil: ' + deMap);
  ok(ctx.translateUiText('Alt:', 'de') === 'Unterteil:', 'Clothing label "Alt:" still translates to "Unterteil:"');
}

// ── 8) RainViewer presentFinalAdvice: freezing vs snow vs windy rain (4 dil) ──
{
  const fakeDoc = {
    documentElement: { lang: 'tr' },
    head: { appendChild() {} },
    createElement: () => ({ textContent: '' }),
    querySelector: sel => sel.includes('gh-environment') ? { content: 'production' } : sel.includes('gh-precip-decision') ? { content: 'active' } : null,
    getElementById: () => ({ style: {} })
  };
  const rvCtx = {
    Date, Math, Number, String, Array, Object, Map, Set, URL, RegExp, activeLanguage: 'tr',
    document: fakeDoc,
    location: { origin: 'https://rosesunweather.com', hostname: 'rosesunweather.com' },
    RealityPrecip: { SAGLAYICILAR: {}, yagisGercekligiGetir: async () => null, adaptor: () => ({}) }
  };
  rvCtx.globalThis = rvCtx;
  vm.createContext(rvCtx);
  vm.runInContext(RV_SRC, rvCtx);
  const runAdvice = (lang, opts) => {
    rvCtx.activeLanguage = lang;
    const hdr = { textContent: '' }, target = { innerHTML: '' };
    const cont = { querySelector: s => s === 'h3' ? hdr : { style: {} } };
    rvCtx.RainViewer.presentFinalAdvice(cont, target, opts);
    return { title: hdr.textContent, body: target.innerHTML };
  };
  const frzTr = runAdvice('tr', { umbrella: true, freezing: true, snow: false, later: false, time: '14:00–15:00' });
  ok(frzTr.title === 'Yağış ve Buzlanma Kararı' && frzTr.body.includes('Donan yağmur'), 'TR freezing advice separate from snow: ' + JSON.stringify(frzTr));
  const windTr = runAdvice('tr', { umbrella: true, windy: true, snow: false, freezing: false, later: false, time: '15:00–16:00' });
  ok(windTr.body.includes('yağmurluk') && windTr.body.includes('rüzgâr'), 'TR windy rain advice recommends raincoat: ' + JSON.stringify(windTr));
  const marmarakoy = runAdvice('tr', { umbrella: false, windy: true, forecastRain: true, time: '09:00–10:00' });
  ok(marmarakoy.body.includes('yağmurluk') && marmarakoy.body.includes('09:00–10:00'), 'Marmarakoy: windy forecast window keeps the raincoat advice');
  const dryWind = runAdvice('tr', { umbrella: false, windy: true, forecastRain: false });
  ok(dryWind.body.includes('Şemsiye gerekmez.'), 'Dry wind alone does not require rainwear');
  for (const l of ['tr', 'en', 'de', 'ru']) {
    for (const phase of [{}, {windy:true}, {snow:true,windy:true}, {freezing:true,snow:true,windy:true}]) {
      rvCtx.activeLanguage = l;
      const currentProtection = {confirmed:true,...phase};
      const main = {textContent:''};
      rvCtx.RainViewer.simplifyMain(main,currentProtection);
      const card = runAdvice(l,{currentProtection,time:'09:00–10:00',later:true});
      ok(card.body.includes(main.textContent) && !card.body.includes('09:00–10:00'), `${l} confirmed advice matches both cards`);
      if (l === 'tr' && (phase.freezing || phase.snow)) ok(main.textContent.includes('kaymaz bot'), 'Confirmed wintry phases require non-slip boots');
    }
    const f = runAdvice(l, { umbrella: true, freezing: true });
    const w = runAdvice(l, { umbrella: true, windy: true });
    ok(f.title.length > 5 && f.body.length > 10 && w.body.length > 10, `${l} freezing & windy advice non-empty`);
  }
}

console.log(`V10.9.61 PAKET PASS: ${checks} checks`);
