'use strict';
/* v10.9.58 — Örnekli 30.11.2026 18:34 TSİ saha vakası kilidi:
 *  1) Seviye B jeostasyoner uydu (H40B/H63) DRY yanıtı, 5 dk taze canlı Doppler
 *     radar (13 dBZ merkez, 5/9 >= 15 dBZ, 10 dk önce 18 dBZ / 32 dBZ çekirdek)
 *     + Core 3 + ECMWF + nem/bulut teyidini veto etmez.
 *  2) Seviye A yer/radar kuru teyidi (DWD/MRMS/ECCC/AMeDAS), uydu güneş açıklığı
 *     ve şeffaf radar (Marmarakoy kuru gökyüzü) veto/ret etmeye devam eder.
 *  3) 0.26–0.39 mm ara hız boşluğu sıcak yağmurda da kapalıdır; güçlü çekirdek
 *     (>=22 dBZ) hemen yakındayken ensProb >= 20 kabul, düz zayıf ekoda >= 40 korunur.
 *  4) Chrome 157 Canvas 12 dBZ hex (d7c88eaa) tanınır; harita alt yazısı 10–14 dBZ
 *     merkez ekosu varken 4 dilde "konum pikselinde yok" demez.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { extractFunction } = require('./lib/source-functions.cjs');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const RV_SRC = fs.readFileSync(path.join(ROOT, 'rainviewer.js'), 'utf8');

let checks = 0;
const ok = (cond, label) => { assert(cond, label); checks++; };

const ctx = vm.createContext({
  console, Math, Date, Number, String, Array, Object, Set, Map, RegExp, Boolean,
  isFinite, isNaN,
  TRACE_RAIN_MAX_MM: 0.25,
  WEAK_RAIN_MIN_MM: 0.4,
  MEANINGFUL_RAIN_MIN_MM: 1.0,
  isValidNumber: v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)),
  numericOrZero: v => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) ? Number(v) : 0
});
const wmStart = HTML.indexOf('const weatherMap =');
const wmEnd = HTML.indexOf('\n};', wmStart) + 3;
vm.runInContext(HTML.slice(wmStart, wmEnd), ctx);
for (const fn of ['wmo', 'significantRainSignalFromValues', 'traceRainSignalFromValues', 'coreTraceRainConsensus', 'caprazTeyitliHafifCiseleme', 'karFaziCoz', 'caprazTeyitliKar']) {
  vm.runInContext(extractFunction(HTML, fn), ctx);
}

const NOW = Date.now();
const frameSec = minAgo => Math.floor((NOW - minAgo * 60000) / 1000);
const makeModel = (key, { p = 0.12, pop = 30, wc = 51, rh = 92, fresh = true } = {}) => ({
  source: { key }, available: true, currentSlotFresh: fresh,
  precipitation: p, precipProb: pop, weatherCode: wc, humidity: rh
});

function ornekli1834(overrides = {}) {
  const models = overrides.modelResults || [
    makeModel('ecmwf', { p: 0.12, pop: 25, wc: 51, rh: 92 }),
    makeModel('icon',  { p: 0.15, pop: 30, wc: 51, rh: 92 }),
    makeModel('gfs',   { p: 0.10, pop: 25, wc: 51, rh: 91 })
  ];
  const rv = {
    status: 'NEARBY_WET', supported: false, frame: frameSec(5), ageMinutes: 5,
    centerDbz: null, centerSubDbz: 13, wetPixels: 5, echoPixels: 6, samples: 9,
    maxNeighborhoodDbz: 17, previousDbz: 18, previousSubDbz: null,
    previousWetPixels: 7, previousEchoPixels: 9, previousMaxDbz: 32,
    ...(overrides.rv || {})
  };
  const best = {
    idx: 18, temp: 5.3, humidity: 92, cloudCover: 100, cloudLow: 95, cloudMid: 85,
    precipitation: 0.12, precipitationKnown: true, precipProb: 25, modelPrecipProb: 25,
    weatherCode: 51, data: { hourly: { dew_point_2m: Object.assign([], { 18: 4.1 }) } },
    ...(overrides.best || {})
  };
  return {
    best,
    observation: { kaynak: 'h40b', tur: 'satellite', durum: 'DRY', rainviewerEvidence: rv, ...(overrides.observation || {}) },
    rainPresentation: { wet: false, directDry: false, satelliteClearBreak: false, currentState: 'unknown', ...(overrides.rainPresentation || {}) },
    coreRainConsensus: overrides.coreRainConsensus ?? ctx.coreTraceRainConsensus(models),
    modelResults: models,
    gozlemKuruYalanladi: overrides.gozlemKuruYalanladi ?? true,
    yildirimGozlendi: overrides.yildirimGozlendi ?? false,
    thunderNearbyOnly: overrides.thunderNearbyOnly ?? false,
    fogContext: overrides.fogContext ?? null,
    nowMs: NOW
  };
}

// Örnekli 09:50 actual 3x3 radar: first point echo after two empty grids.
{
  const rv = {frame:frameSec(1), centerDbz:16, centerSubDbz:null, wetPixels:6,
    echoPixels:6, maxNeighborhoodDbz:18, previousDbz:null, previousSubDbz:null,
    previousWetPixels:0, previousEchoPixels:0, previousMaxDbz:null};
  const best = {temp:6, humidity:79, dewPoint:2.6, precipitation:0.32, modelPrecipProb:67};
  const modelResults = [makeModel('ecmwf',{p:0.6,wc:53}), makeModel('icon',{p:0.1,wc:61}), makeModel('gfs',{p:0.1,wc:51})];
  const verify = overrides => ctx.caprazTeyitliHafifCiseleme(ornekli1834({rv,best,modelResults,
    observation:{kaynak:'h63',tur:'satellite',durum:'NEARBY_WET'}, ...overrides}));
  ok(verify().confirmed, 'Örnekli 09:50 broad arrival cross-verified');
  ok(!verify({rv:{...rv,frame:frameSec(4)}}).confirmed, 'Aged first frame stays provisional');
  ok(!verify({rv:{...rv,wetPixels:5}}).confirmed, 'Narrower first echo stays provisional');
  ok(!verify({modelResults:modelResults.slice(0,2)}).confirmed, 'Two models cannot upgrade a first weak frame');
  ok(!verify({best:{...best,humidity:73}}).confirmed, 'Dryer surface rejects first-frame fallback');
  ok(!verify({rainPresentation:{directDry:true}}).confirmed, 'Direct dry observation keeps priority');
}

// ── 1) Örnekli 18:34 TSİ canlı saha vakası (H40B/H63 uydu DRY + 13/18/32 dBZ radar) ──
{
  const rH40b = ctx.caprazTeyitliHafifCiseleme(ornekli1834());
  ok(rH40b.confirmed === true && rH40b.text === 'Yağmur yağıyor',
    'Örnekli 18:34 (H40B uydu DRY + 13/18/32 dBZ + 0.12 mm %25) teyit edilir: ' + JSON.stringify(rH40b));

  const rH63 = ctx.caprazTeyitliHafifCiseleme(ornekli1834({ observation: { kaynak: 'h63', tur: 'satellite', durum: 'DRY' } }));
  ok(rH63.confirmed === true && rH63.text === 'Yağmur yağıyor',
    'H63 uydu DRY canlı Doppler radarı veto etmez: ' + JSON.stringify(rH63));

  // 0.30 mm ara hız boşluğu (eski 0.26–0.39 mm)
  const r03 = ctx.caprazTeyitliHafifCiseleme(ornekli1834({
    modelResults: [
      makeModel('ecmwf', { p: 0.3, pop: 55, wc: 61, rh: 90 }),
      makeModel('icon',  { p: 0.3, pop: 55, wc: 61, rh: 90 }),
      makeModel('gfs',   { p: 0.3, pop: 55, wc: 61, rh: 90 })
    ],
    best: { precipitation: 0.3, modelPrecipProb: 55, precipProb: 55 }
  }));
  ok(r03.confirmed === true, '0.30 mm ara hız boşluğu sıcak yağmurda da teyit edilir: ' + JSON.stringify(r03));
}

// ── 2) Yanlış pozitif korumaları (TÜMÜ REDDEDİLMELİ) ──
{
  // Seviye A yer/radar kuru teyidi HÂLÂ veto eder
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ rainPresentation: { directDry: true } })).reason === 'direct_dry_veto',
    'Seviye A directDry veto eder');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ observation: { kaynak: 'dwd', tur: 'radar', durum: 'DRY' }, gozlemKuruYalanladi: true })).reason === 'direct_dry_veto',
    'Seviye A radar DRY veto eder');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ observation: { kaynak: 'amedas', tur: 'yer', durum: 'DRY' }, gozlemKuruYalanladi: true })).reason === 'direct_dry_veto',
    'Seviye A AMeDAS gerçek tur:yer DRY veto eder');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ observation: { kaynak: 'amedas', tur: 'ground', durum: 'DRY' }, gozlemKuruYalanladi: true })).reason === 'direct_dry_veto',
    'Seviye A yer istasyonu tur:ground DRY veto eder');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ observation: { kaynak: 'amedas', durum: 'DRY' }, gozlemKuruYalanladi: true })).reason === 'direct_dry_veto',
    'Seviye A AMeDAS tursuz da sağlayıcı tablosundan DRY veto eder');

  // Aynı AMeDAS tur:"yer" kilidi caprazTeyitliKar (kar teyidi) için de geçerli
  {
    const snowModels = [
      makeModel('ecmwf', { p: 0.3, pop: 60, wc: 71, rh: 92 }),
      makeModel('icon',  { p: 0.3, pop: 60, wc: 71, rh: 92 }),
      makeModel('gfs',   { p: 0.25, pop: 55, wc: 71, rh: 91 })
    ];
    const snowInput = (obsOverrides = {}) => ({
      best: {
        idx: 18, temp: -2.0, humidity: 92, cloudCover: 100, cloudLow: 95, cloudMid: 85,
        precipitation: 0.3, precipitationKnown: true, precipProb: 60, modelPrecipProb: 60,
        weatherCode: 71, data: { hourly: { dew_point_2m: Object.assign([], { 18: -3.2 }) } }
      },
      observation: {
        kaynak: 'amedas', tur: 'yer', durum: 'DRY',
        rainviewerEvidence: {
          status: 'NEARBY_WET', supported: false, frame: frameSec(5), ageMinutes: 5,
          centerDbz: 16, centerSubDbz: null, wetPixels: 6, echoPixels: 8, samples: 9,
          maxNeighborhoodDbz: 18, previousDbz: 16, previousSubDbz: null,
          previousWetPixels: 6, previousEchoPixels: 8, previousMaxDbz: 18
        },
        ...obsOverrides
      },
      rainPresentation: { wet: false, directDry: false, satelliteClearBreak: false, currentState: 'unknown' },
      coreRainConsensus: ctx.coreTraceRainConsensus(snowModels),
      modelResults: snowModels,
      gozlemKuruYalanladi: true,
      nowMs: NOW
    });
    ok(ctx.caprazTeyitliKar(snowInput()).reason === 'direct_dry_veto',
      'caprazTeyitliKar: AMeDAS gerçek tur:yer DRY veto eder');
    ok(ctx.caprazTeyitliKar(snowInput({ kaynak: 'h40b', tur: 'satellite' })).confirmed === true,
      'caprazTeyitliKar: H40B uydu DRY kar teyidini veto etmez');
  }

  // Uydu güneş açıklığı HÂLÂ veto eder
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ rainPresentation: { satelliteClearBreak: true } })).reason === 'satellite_clear_break',
    'Uydu açık boşluğu (güneş) veto eder');

  // Marmarakoy şeffaf gökyüzü (radar eko yok) HÂLÂ kesin ret
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ rv: { centerDbz: null, centerSubDbz: null, wetPixels: 0, echoPixels: 0 } })).reason === 'no_point_echo',
    'Şeffaf gökyüzü (Marmarakoy kuru) kesin reddedilir');

  // Güçlü çekirdek (>=22 dBZ) YOKSA ensProb < 40 HÂLÂ reddedilir
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({
    rv: { centerDbz: 16, centerSubDbz: null, wetPixels: 6, echoPixels: 6, maxNeighborhoodDbz: 17, previousDbz: 16, previousMaxDbz: 17 },
    best: { modelPrecipProb: 30, precipProb: 30 }
  })).reason === 'ens_prob_too_low', 'Düz zayıf ekoda (<22 dBZ) %30 olasılık hâlâ reddedilir');

  // 10 dk önce uzaktan geçip giden çekirdek (previousDbz < 18 iken yalnız previousMaxDbz >= 22) eşiği %20'ye indirmez
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({
    rv: { centerDbz: 16, centerSubDbz: null, wetPixels: 6, echoPixels: 6, maxNeighborhoodDbz: 17, previousDbz: 14, previousMaxDbz: 30 },
    best: { modelPrecipProb: 25, precipProb: 25 }
  })).reason === 'ens_prob_too_low', 'Uzaktan geçen eski çekirdek (previousDbz<18) %25 olasılığı açmaz');

  // Güçlü çekirdek olsa bile < %20 olasılık veya ECMWF=0 reddedilir
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({ best: { modelPrecipProb: 15, precipProb: 15 } })).reason === 'ens_prob_too_low',
    'Güçlü çekirdekte bile <%20 olasılık reddedilir');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekli1834({
    modelResults: [
      makeModel('ecmwf', { p: 0.0, pop: 10, wc: 3, rh: 90 }),
      makeModel('icon',  { p: 0.4, pop: 60, wc: 61, rh: 90 }),
      makeModel('gfs',   { p: 0.4, pop: 60, wc: 61, rh: 90 })
    ]
  })).reason === 'ecmwf_disagrees', 'ECMWF 0 mm iken güçlü çekirdek de reddedilir');
}

// ── 3) Chrome 157 Canvas 12 dBZ (d7c88eaa) + 4 dil harita alt yazısı ──
{
  const palCtx = vm.createContext({});
  for (const name of ['subPalette', 'subPaletteCanvas']) {
    vm.runInContext(RV_SRC.match(new RegExp('const ' + name + ' = [^;]+;'))[0], palCtx);
  }
  vm.runInContext(extractFunction(RV_SRC.replace(/^ {2}function subDbz/m, 'function subDbz'), 'subDbz'), palCtx);
  for (const [hex, exp] of [['d6c88faa', 12], ['d7c88faa', 12], ['d7c88eaa', 12], ['dacc93b4', 13], ['ddd098be', 14]]) {
    const rgba = new Uint8Array([parseInt(hex.slice(0,2),16), parseInt(hex.slice(2,4),16), parseInt(hex.slice(4,6),16), parseInt(hex.slice(6,8),16)]);
    ok(palCtx.subDbz(rgba, 0) === exp, `subDbz(${hex}) === ${exp}`);
  }

  // Harita alt yazısı (4 dil)
  const docStub = {
    querySelector: sel => {
      if (sel.includes('gh-environment')) return { content: 'production' };
      if (sel.includes('gh-precip-decision')) return { content: 'active' };
      return null;
    },
    getElementById: () => null,
    createElement: () => ({ textContent: '' }),
    head: { appendChild: () => {} }
  };
  const rvCtx = vm.createContext({
    console, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Boolean, URL,
    activeLanguage: 'tr',
    location: { origin: 'https://rosesunweather.com', hostname: 'rosesunweather.com' },
    document: docStub,
    RealityPrecip: {
      SAGLAYICILAR: { h40b: { seviye: 'B', tur: 'satellite', etiket: 'EUMETSAT H-SAF H40B' } },
      yagisGercekligiGetir: async () => null,
      adaptor: () => ({ fresh: true, coverage: true, qualityBand: 'LOW', status: 'available', sourceType: 'satellite', providerLabel: 'EUMETSAT H-SAF H40B' }),
      tazelikDogrula: v => v
    }
  });
  rvCtx.globalThis = rvCtx;
  vm.runInContext(RV_SRC, rvCtx);

  const mkVal = centerSubDbz => ({
    kaynak: 'h40b', tur: 'satellite', durum: 'DRY',
    rainviewerEvidence: {
      host: 'https://tilecache.rainviewer.com', path: '/v2/radar/abc123',
      frame: frameSec(5), status: 'NEARBY_WET', centerDbz: null, centerSubDbz
    }
  });
  for (const [lang, mustHave, mustNot] of [
    ['tr', '10–14 dBZ', 'konum pikselinde yok'],
    ['en', '10–14 dBZ', 'none at the location pixel'],
    ['de', '10–14 dBZ', 'keines am Standortpixel'],
    ['ru', '10–14 dBZ', 'в пикселе точки его нет']
  ]) {
    rvCtx.activeLanguage = lang;
    const v13 = mkVal(13);
    const t13 = rvCtx.RainViewer.mapText(rvCtx.RainViewer.overlay(v13, null), v13);
    ok(t13.note.includes(mustHave) && !t13.note.includes(mustNot),
      `13 dBZ harita notu [${lang}] doğru: "${t13.note}"`);

    const vNull = mkVal(null);
    const tNull = rvCtx.RainViewer.mapText(rvCtx.RainViewer.overlay(vNull, null), vNull);
    ok(tNull.note.includes(mustNot), `Şeffaf merkez harita notu [${lang}] korunur`);
  }
}

console.log('ORNEKLI UYDU VETO v10.9.58 PASS:', checks, 'checks');
