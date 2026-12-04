'use strict';
/* v10.9.56 — Küresel anlık kar / donan yağmur fazı (karFaziCoz) ve
 * 5 fiziksel kapılı çapraz kar teyidi (caprazTeyitliKar) kilit testi.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { extractFunction } = require('./lib/source-functions.cjs');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const RU_SRC = fs.readFileSync(path.join(ROOT, 'i18n-ru.js'), 'utf8');

let checks = 0;
const ok = (cond, label) => { assert(cond, label); checks++; };

const ctx = {
  Date, Math, Number, Set, Array, Object, String, Boolean,
  WEAK_RAIN_MIN_MM: 0.4,
  MEANINGFUL_RAIN_MIN_MM: 1.0,
  TRACE_RAIN_MAX_MM: 0.25,
  isValidNumber: v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)),
  numericOrZero: v => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) ? Number(v) : 0,
  wmo: code => {
    const rainy = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99].includes(Number(code));
    return { rainy, text: rainy ? 'Yağış' : 'Bulutlu', icon: 'bi-clouds' };
  }
};
vm.createContext(ctx);
for (const fn of [
  'significantRainSignalFromValues',
  'traceRainSignalFromValues',
  'coreTraceRainConsensus',
  'karFaziCoz',
  'caprazTeyitliKar'
]) {
  vm.runInContext(extractFunction(HTML, fn), ctx);
}

const NOW = Date.parse('2026-11-30T11:55:00Z');
const frameSec = minAgo => Math.floor(NOW / 1000) - minAgo * 60;
const makeModel = (key, { p = 0.2, pop = 80, wc = 71, rh = 92, available = true, fresh = true } = {}) => ({
  source: { key }, available, currentSlotFresh: fresh, precipitation: p, precipProb: pop, weatherCode: wc, humidity: rh
});

function kirunaBaz(overrides = {}) {
  const models = overrides.modelResults ?? [
    makeModel('ecmwf', { p: 0.1, pop: 75, wc: 71, rh: 92 }),
    makeModel('icon',  { p: 0.5, pop: 100, wc: 71, rh: 89 }),
    makeModel('gfs',   { p: 0.2, pop: 84, wc: 71, rh: 98 })
  ];
  const coreRainConsensus = overrides.coreRainConsensus ?? ctx.coreTraceRainConsensus(models);
  const rv = {
    status: 'NEARBY_WET',
    supported: false,
    frame: frameSec(5),
    ageMinutes: 5,
    centerDbz: null,
    centerSubDbz: 14,
    wetPixels: 2,
    echoPixels: 9,
    previousDbz: null,
    previousSubDbz: 13,
    previousEchoPixels: 9,
    maxNeighborhoodDbz: 15,
    ...(overrides.rv || {})
  };
  const best = {
    idx: 12,
    temp: -8.6,
    humidity: 92,
    cloudCover: 100,
    cloudLow: 100,
    cloudMid: 90,
    cloudHigh: 50,
    precipitation: 0.2,
    precipitationKnown: true,
    precipProb: 81,
    modelPrecipProb: 81,
    weatherCode: 71,
    data: { hourly: { dew_point_2m: Object.assign([], { 12: -9.7 }) } },
    ...(overrides.best || {})
  };
  const rainPresentation = {
    wet: false,
    directDry: false,
    satelliteClearBreak: false,
    currentState: 'unknown',
    ...(overrides.rainPresentation || {})
  };
  return {
    best,
    observation: { kaynak: 'h40b', tur: 'satellite', durum: 'UNKNOWN', rainviewerEvidence: rv, ...(overrides.observation || {}) },
    rainPresentation,
    coreRainConsensus,
    modelResults: models,
    gozlemKuruYalanladi: overrides.gozlemKuruYalanladi ?? false,
    yildirimGozlendi: overrides.yildirimGozlendi ?? false,
    thunderNearbyOnly: overrides.thunderNearbyOnly ?? false,
    fogContext: overrides.fogContext ?? null,
    nowMs: overrides.nowMs ?? NOW
  };
}

// ── 1) karFaziCoz faz ve şiddet denetimleri ──
{
  const k = ctx.karFaziCoz(kirunaBaz());
  ok(k.phase === 'snow' && k.text === 'Hafif Kar' && k.icon === 'bi-cloud-snow', 'Kiruna (-8.6°C, 0.2 mm) -> Hafif Kar');
  const rov = ctx.karFaziCoz(kirunaBaz({
    best: { temp: -0.6, precipitation: 0.5, weatherCode: 73 },
    modelResults: [
      makeModel('ecmwf', { p: 0.4, wc: 73 }),
      makeModel('icon',  { p: 0.6, wc: 71 }),
      makeModel('gfs',   { p: 0.5, wc: 73 })
    ]
  }));
  ok(rov.phase === 'snow' && rov.text === 'Kar' && rov.icon === 'bi-cloud-snow', 'Rovaniemi (-0.6°C, 0.5 mm) -> Kar');
  const heavy = ctx.karFaziCoz(kirunaBaz({ best: { temp: -3.0, precipitation: 2.0, weatherCode: 75 } }));
  ok(heavy.phase === 'snow' && heavy.text === 'Yoğun Kar', 'Yoğun kar doğrudan WET için Yoğun Kar döner');
  const frz = ctx.karFaziCoz(kirunaBaz({ best: { temp: -0.5, precipitation: 0.5, weatherCode: 66 } }));
  ok(frz.phase === 'freezing' && frz.text === 'Donan Yağmur' && frz.icon === 'bi-cloud-sleet', 'Donan yağmur fazı doğru');
  ok(ctx.karFaziCoz(kirunaBaz({ best: { temp: 7.2, weatherCode: 61 } })).phase === 'rain', 'Sıcak yağmur rain fazında kalır');
  ok(ctx.karFaziCoz(kirunaBaz({ best: { temp: 3.1, weatherCode: 71 } })).phase === 'rain', 'T > 2.5°C asla kar fazı olmaz');
}

// ── 2) Pozitif canlı METAR saha profilleri ──
{
  // Kiruna (METAR SN, -9°C, RV 14/13 dBZ 9/9)
  const r = ctx.caprazTeyitliKar(kirunaBaz());
  ok(r.confirmed === true && r.text === 'Hafif Kar' && r.icon === 'bi-cloud-snow' && r.reason === 'cross_verified_light_snow',
    'Kiruna canlı kar profili Hafif Kar verir: ' + JSON.stringify(r));
}
{
  // Rovaniemi (METAR -SN, -1°C, RV 16/13 dBZ 9/9, ECMWF 0.4 / ICON 0.6 / GFS 0.5)
  const r = ctx.caprazTeyitliKar(kirunaBaz({
    modelResults: [
      makeModel('ecmwf', { p: 0.4, pop: 100, wc: 73, rh: 94 }),
      makeModel('icon',  { p: 0.6, pop: 98,  wc: 71, rh: 97 }),
      makeModel('gfs',   { p: 0.5, pop: 97,  wc: 73, rh: 98 })
    ],
    rv: { centerDbz: 16, centerSubDbz: null, wetPixels: 4, echoPixels: 9, previousDbz: null, previousSubDbz: 13, previousEchoPixels: 9 },
    best: { temp: -0.6, humidity: 94, precipitation: 0.5, modelPrecipProb: 98, weatherCode: 73, data: { hourly: { dew_point_2m: Object.assign([], { 12: -1.5 }) } } }
  }));
  ok(r.confirmed === true && r.text === 'Kar' && r.icon === 'bi-cloud-snow' && r.reason === 'cross_verified_snow',
    'Rovaniemi canlı kar profili Kar verir: ' + JSON.stringify(r));
}
{
  // 30.11.2026 15:12 Kiruna canlı profili: H40B uydu DRY (kalite 38) + 9/9 Doppler radar (wetPixels 3, prevEcho 2) + 3/3 Core 0.3 mm %30
  const r = ctx.caprazTeyitliKar(kirunaBaz({
    modelResults: [
      makeModel('ecmwf', { p: 0.3, pop: 30, wc: 71, rh: 92 }),
      makeModel('icon',  { p: 0.3, pop: 30, wc: 71, rh: 91 }),
      makeModel('gfs',   { p: 0.2, pop: 30, wc: 71, rh: 93 })
    ],
    observation: {
      tur: 'satellite',
      kaynak: 'h40b',
      durum: 'DRY',
      kalite: 38,
      rainviewerEvidence: {
        status: 'NEARBY_WET',
        supported: false,
        frame: frameSec(2),
        ageMinutes: 2,
        centerDbz: null,
        centerSubDbz: 13,
        wetPixels: 3,
        echoPixels: 9,
        maxNeighborhoodDbz: 16,
        previousDbz: null,
        previousSubDbz: null,
        previousEchoPixels: 3
      }
    },
    gozlemKuruYalanladi: true,
    best: { temp: -8.6, humidity: 92, precipitation: 0.26, modelPrecipProb: 30, weatherCode: 71 }
  }));
  ok(r.confirmed === true && r.text === 'Hafif Kar' && r.icon === 'bi-cloud-snow',
    'Kiruna canlı profili (H40B uydu DRY + 9/9 Doppler + prev 3/9 + 0.3 mm 3/3 Core %30) Hafif Kar verir: ' + JSON.stringify(r));
}
{
  // Donan yağmur çapraz teyidi
  const r = ctx.caprazTeyitliKar(kirunaBaz({
    modelResults: [
      makeModel('ecmwf', { p: 0.4, pop: 90, wc: 66, rh: 92 }),
      makeModel('icon',  { p: 0.5, pop: 90, wc: 66, rh: 92 }),
      makeModel('gfs',   { p: 0.3, pop: 80, wc: 66, rh: 90 })
    ],
    rv: { centerDbz: 16, centerSubDbz: null, wetPixels: 7, echoPixels: 9, previousDbz: 15, previousEchoPixels: 9 },
    best: { temp: -0.5, humidity: 92, precipitation: 0.4, modelPrecipProb: 88, weatherCode: 66, data: { hourly: { dew_point_2m: Object.assign([], { 12: -1.2 }) } } }
  }));
  ok(r.confirmed === true && r.text === 'Donan Yağmur' && r.icon === 'bi-cloud-sleet', 'Donan yağmur çapraz teyidi doğru');
}

// ── 3) Yanlış pozitif korumaları (TÜMÜ REDDEDİLMELİ) ──
{
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rv: { centerDbz: null, centerSubDbz: null, echoPixels: 0 } })).reason === 'no_point_echo', 'Şeffaf gökyüzü reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rv: { centerDbz: null, centerSubDbz: 11 } })).reason === 'no_point_echo', '< 12 dBZ zayıf gürültü reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rv: { echoPixels: 4 } })).reason === 'rv_isolated_speck', 'İzole < 5/9 leke reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rv: { previousDbz: null, previousSubDbz: null, previousEchoPixels: 1 } })).reason === 'rv_single_frame', 'Tek kare eko (prev 1) reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rv: { wetPixels: 0, previousDbz: null, previousSubDbz: null, previousEchoPixels: 2 } })).reason === 'rv_single_frame', 'Zayıf öncü kare (wetPixels 0, prev 2) reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rv: { frame: frameSec(25), ageMinutes: 25 } })).reason === 'rv_stale_or_invalid', 'Bayat kare reddedilir');
  // 2/3 mutabakatta %30 olasılık hâlâ reddedilir (>=%45 gerekir); 3/3 mutabakatta <%25 reddedilir
  ok(ctx.caprazTeyitliKar(kirunaBaz({
    modelResults: [
      makeModel('ecmwf', { p: 0.3, pop: 30, wc: 71, rh: 92 }),
      makeModel('icon',  { p: 0.3, pop: 30, wc: 71, rh: 91 }),
      makeModel('gfs',   { p: 0.0, pop: 10, wc: 3,  rh: 85 })
    ],
    best: { modelPrecipProb: 30 }
  })).reason === 'ens_prob_too_low', '2/3 mutabakatta %30 olasılık reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ best: { modelPrecipProb: 20 } })).reason === 'ens_prob_too_low', '3/3 mutabakatta %20 olasılık reddedilir');
  // ECMWF 9 km çelişkisi (kıyı/dağ clutter)
  const rEcmwf = ctx.caprazTeyitliKar(kirunaBaz({
    modelResults: [
      makeModel('ecmwf', { p: 0.0, pop: 20, wc: 3,  rh: 92 }),
      makeModel('icon',  { p: 0.4, pop: 80, wc: 71, rh: 90 }),
      makeModel('gfs',   { p: 0.4, pop: 80, wc: 71, rh: 92 })
    ]
  }));
  ok(rEcmwf.confirmed === false && rEcmwf.reason === 'ecmwf_disagrees', 'ECMWF 9 km çelişirse kar ekosu reddedilir');
  // Kar virgası / kuru soğuk hava
  ok(ctx.caprazTeyitliKar(kirunaBaz({ best: { humidity: 68 } })).reason === 'rh_too_low', 'RH < 75% kuru kar virgası reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ best: { temp: -4.0, data: { hourly: { dew_point_2m: Object.assign([], { 12: -9.0 }) } } } })).reason === 'dew_spread_virga', 'T-Td > 4°C kar virgası reddedilir');
  // Bulut ve sıcaklık sınırları
  ok(ctx.caprazTeyitliKar(kirunaBaz({ best: { cloudCover: 60 } })).reason === 'cloud_too_low', 'Bulut < %75 reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ best: { cloudLow: 10, cloudMid: 15, cloudHigh: 90 } })).reason === 'high_thin_cloud_only', 'Yalnız yüksek sirrus reddedilir');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ best: { temp: 3.5 } })).reason === 'not_snow_phase', 'T > 2.5°C reddedilir');
  // Sert vetolar (Seviye A yer/radar kuru teyidi veto eder; uydu DRY veto etmez)
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rainPresentation: { directDry: true } })).reason === 'direct_dry_veto', 'Yer kuru teyidi veto eder');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ observation: { tur: 'radar', rainviewerEvidence: { status: 'NEARBY_WET', supported: false, frame: frameSec(4), ageMinutes: 4, centerSubDbz: 14, echoPixels: 9, previousSubDbz: 13, previousEchoPixels: 9 } }, gozlemKuruYalanladi: true })).reason === 'direct_dry_veto', 'Seviye A radar kuru vetosu veto eder');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ rainPresentation: { wet: true } })).reason === 'already_wet', 'Zaten WET akışına dokunulmaz');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ yildirimGozlendi: true })).reason === 'lightning_priority', 'Şimşek önceliği korunur');
  ok(ctx.caprazTeyitliKar(kirunaBaz({ fogContext: { gecerli: true, sis: true } })).reason === 'fog_priority', 'Sis önceliği korunur');
}

// ── 4) Global kural & 4 dil sözlük denetimi ──
{
  const fnSrc = extractFunction(HTML, 'karFaziCoz') + extractFunction(HTML, 'caprazTeyitliKar');
  ok(!/67\.8|20\.3|66\.5|25\.8|kiruna|rovaniemi|demirköy/i.test(fnSrc), 'karFaziCoz/caprazTeyitliKar konumdan bağımsız (global)');
  for (const key of ['Hafif Kar', 'Kar', 'Yoğun Kar', 'Donan Yağmur']) {
    ok(HTML.includes(`"${key}":`), `index.html EN/DE sözlükte "${key}" mevcut`);
    ok(RU_SRC.includes(`"${key}":`), `i18n-ru.js sözlükte "${key}" mevcut`);
  }
}

// ── v10.9.60: Yağışın varlığına verilen oy kar/donan yağmur fazı oyu değildir. ──
{
  const keys = ['ecmwf', 'icon', 'gfs'];
  const phases = [
    { code: 71, wrongCode: 66, reason: 'cross_verified_light_snow' },
    { code: 66, wrongCode: 71, reason: 'cross_verified_freezing_rain' }
  ];

  for (const { code, wrongCode, reason } of phases) {
    for (const other of [61, wrongCode]) {
      for (let votes = 0; votes <= 3; votes++) {
        for (const probability of [90, 24, 25, 44, 45]) {
          const result = ctx.caprazTeyitliKar(kirunaBaz({
            modelResults: keys.map((key, i) => makeModel(key, { p: 0.2, wc: i < votes ? code : other })),
            best: { temp: code === 71 ? 1.2 : -0.5, dewPoint: -1.2, weatherCode: code, modelPrecipProb: probability }
          }));
          const threshold = votes === 3 ? 25 : 45;
          const expected = votes < 2 ? 'no_core3_phase_consensus'
            : probability < threshold ? 'ens_prob_too_low' : reason;
          ok(result.reason === expected,
            `Faz ${code}, diğer ${other}, oy ${votes}/3, olasılık ${probability}: ${result.reason} != ${expected}`);
        }
      }
    }

    for (const fresh of [true, false]) {
      const result = ctx.caprazTeyitliKar(kirunaBaz({
        modelResults: [
          makeModel('ecmwf', { p: 0.2, wc: code, fresh }),
          makeModel('icon', { p: 0.2, wc: code }),
          makeModel('gfs', { p: 0.2, wc: 61 })
        ],
        best: { temp: -0.5, dewPoint: -1.2, weatherCode: code, modelPrecipProb: 80 }
      }));
      ok(result.reason === (fresh ? reason : 'no_core3_phase_consensus'),
        `Bayat model faz oyuna katılmaz: ${code}, fresh=${fresh}, ${result.reason}`);
    }
  }
}

console.log('KAR TEYIT v10.9.56 PASS:', checks, 'checks');
