'use strict';
/* v10.9.51 — Çapraz Teyitli Hafif Çiseleme (5 fiziksel kapı, global) testleri.
 *
 * Gerçek rainviewer.js ve index.html üretim fonksiyonlarını (caprazTeyitliHafifCiseleme,
 * coreTraceRainConsensus, traceRainSignalFromValues, significantRainSignalFromValues)
 * doğrudan çalıştırır. Pozitif saha profili (Örnekli 30.11.2026) + tüm yanlış pozitif
 * korumaları (kıyı clutter/ECMWF çelişkisi, tek kare, izole piksel, bayat kare, virga,
 * açık/ince sirrus, kar/donma, yer kuru vetosu, şimşek, sis) + 4 dil sızıntı denetimi.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { extractFunction } = require('./lib/source-functions.cjs');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const RV_SRC = fs.readFileSync(path.join(ROOT, 'rainviewer.js'), 'utf8');
const PRECIP_SRC = fs.readFileSync(path.join(ROOT, 'reality-precip.js'), 'utf8');
const RU_SRC = fs.readFileSync(path.join(ROOT, 'i18n-ru.js'), 'utf8');

let checks = 0;
const ok = (cond, label) => { assert(cond, label); checks++; };

// ── 1) index.html üretim fonksiyonlarını gerçek ortamda yükle ──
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
  'caprazTeyitliHafifCiseleme'
]) {
  vm.runInContext(extractFunction(HTML, fn), ctx);
}

const NOW = Date.parse('2026-11-30T05:54:00Z');
const frameSec = (minAgo) => Math.floor(NOW / 1000) - minAgo * 60;

function makeModel(key, { p = 0.6, pop = 80, wc = 53, rh = 84, available = true, fresh = true } = {}) {
  return {
    source: { key },
    available,
    currentSlotFresh: fresh,
    precipitation: p,
    precipProb: pop,
    weatherCode: wc,
    humidity: rh
  };
}

function ornekliBaz(overrides = {}) {
  const models = overrides.modelResults ?? [
    makeModel('ecmwf', { p: 0.6, pop: 100, wc: 53, rh: 86 }),
    makeModel('icon',  { p: 0.6, pop: 75,  wc: 61, rh: 83 }),
    makeModel('gfs',   { p: 0.2, pop: 69,  wc: 51, rh: 81 })
  ];
  const coreRainConsensus = overrides.coreRainConsensus ?? ctx.coreTraceRainConsensus(models);
  const rv = {
    status: 'NEARBY_WET',
    supported: false,
    frame: frameSec(4),
    ageMinutes: 4,
    centerDbz: 17,
    wetPixels: 9,
    samples: 9,
    previousDbz: 16,
    ...(overrides.rv || {})
  };
  const best = {
    idx: 8,
    temp: 7.2,
    humidity: 84,
    cloudCover: 100,
    cloudLow: 100,
    cloudMid: 80,
    cloudHigh: 40,
    precipitation: 0.5,
    precipitationKnown: true,
    precipProb: 80,
    modelPrecipProb: 80,
    weatherCode: 53,
    data: { hourly: { dew_point_2m: Object.assign([], { 8: 4.7 }) } },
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
    observation: overrides.observation !== undefined ? overrides.observation : { kaynak: 'h40b', durum: 'UNKNOWN', rainviewerEvidence: rv },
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

// ── 2) Pozitif vakalar ──
{
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz());
  ok(r.confirmed === true && r.text === 'Yağmur yağıyor' && r.icon === 'bi-cloud-rain' && r.reason === 'cross_verified_light_drizzle' && r.weakEchoUnconfirmed === false,
    'Örnekli 30.11.2026 08:29 gerçek saha profili Yağmur yağıyor sonucunu verir: ' + JSON.stringify(r));
  ok(r.evidence.centerDbz === 17 && r.evidence.wetPixels === 9 && r.evidence.previousDbz === 16 && r.evidence.dewSpread === 2.5,
    'Kanıt özeti doğru alanları döner');
}
{
  // Örnekli 30.11.2026 09:31 gerçek saha profili ("çok yağıyor, sırılsıklam olurum"):
  // px=246,py=79: centerSubDbz=14 (ded097be), wetPixels=3/9, echoPixels=9/9, previousDbz=33 (10 dk önce!)
  // ECMWF 0.5 mm %100 + ICON 1.2 mm %75 + GFS 0.2 mm -> ensemble 0.7 mm %76 -> Hafif Yağmur!
  const models = [
    makeModel('ecmwf', { p: 0.5, pop: 100, wc: 53, rh: 85 }),
    makeModel('icon',  { p: 1.2, pop: 75,  wc: 61, rh: 84 }),
    makeModel('gfs',   { p: 0.2, pop: 31,  wc: 51, rh: 82 })
  ];
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    modelResults: models,
    rv: { centerDbz: null, centerSubDbz: 14, wetPixels: 3, echoPixels: 9, previousDbz: 33, previousSubDbz: null, maxNeighborhoodDbz: 15, frame: frameSec(1), ageMinutes: 1 },
    best: { temp: 7.6, humidity: 84, cloudCover: 100, cloudLow: 100, precipitation: 0.7, modelPrecipProb: 76, data: { hourly: { dew_point_2m: Object.assign([], { 8: 5.1 }) } } }
  }));
  ok(r.confirmed === true && r.text === 'Hafif Yağmur' && r.icon === 'bi-cloud-rain' && r.reason === 'cross_verified_light_rain',
    'Örnekli 09:31 yoğun yağmur bandı kenarı (14 dBZ + prev 33 dBZ + 0.7 mm) Hafif Yağmur verir: ' + JSON.stringify(r));
}
{
  // Örnekli 09:31 zayıf önceki çekirdekli piksel (prev=19 dBZ) -> muhafazakâr Hafif Çiseleme
  const models = [
    makeModel('ecmwf', { p: 0.5, pop: 100, wc: 53, rh: 85 }),
    makeModel('icon',  { p: 1.2, pop: 75,  wc: 61, rh: 84 }),
    makeModel('gfs',   { p: 0.2, pop: 31,  wc: 51, rh: 82 })
  ];
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    modelResults: models,
    rv: { centerDbz: null, centerSubDbz: 14, wetPixels: 3, echoPixels: 9, previousDbz: 19, previousSubDbz: null, maxNeighborhoodDbz: 15, frame: frameSec(1), ageMinutes: 1 },
    best: { temp: 7.6, humidity: 84, cloudCover: 100, cloudLow: 100, precipitation: 0.7, modelPrecipProb: 76, data: { hourly: { dew_point_2m: Object.assign([], { 8: 5.1 }) } } }
  }));
  ok(r.confirmed === true && r.text === 'Yağmur yağıyor', 'prev=19 dBZ kenar vakası Yağmur yağıyor sonucunu verir');
}
{
  // Dal B2: 2 kare üst üste 13 dBZ (12–14 dBZ) + 3/9 >=15 dBZ + 7/9 echoPixels
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    rv: { centerDbz: null, centerSubDbz: 13, wetPixels: 3, echoPixels: 7, previousDbz: null, previousSubDbz: 13, maxNeighborhoodDbz: 16 }
  }));
  ok(r.confirmed === true && r.text === 'Yağmur yağıyor', 'Dal B2 sürekli 13/13 dBZ kenar bandı Yağmur yağıyor sonucunu verir');
}
{
  // Dal B yanlış pozitif korumaları: şeffaf gökyüzü, izole sub-15 lekesi, tek kare sub-15, ECMWF çelişkisi
  const rClear = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    rv: { centerDbz: null, centerSubDbz: null, wetPixels: 5, echoPixels: 5, previousDbz: 30, previousSubDbz: null }
  }));
  ok(rClear.confirmed === false && rClear.reason === 'no_point_echo', 'Konum pikseli şeffafken (alpha=0) yağış teyit edilmez');
  const rSpeck = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    rv: { centerDbz: null, centerSubDbz: 14, wetPixels: 2, echoPixels: 4, previousDbz: 30, previousSubDbz: null }
  }));
  ok(rSpeck.confirmed === false && rSpeck.reason === 'rv_isolated_speck', 'İzole sub-15 lekesi (echoPixels<5) reddedilir');
  const rSingle = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    rv: { centerDbz: null, centerSubDbz: 14, wetPixels: 3, echoPixels: 9, previousDbz: null, previousSubDbz: null }
  }));
  ok(rSingle.confirmed === false && rSingle.reason === 'rv_single_frame', 'Tek karelik sub-15 eko reddedilir');
  const rClutterSub = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    modelResults: [
      makeModel('ecmwf', { p: 0.0, pop: 10, wc: 3, rh: 85 }),
      makeModel('icon',  { p: 0.6, pop: 75, wc: 61, rh: 84 }),
      makeModel('gfs',   { p: 0.2, pop: 55, wc: 51, rh: 82 })
    ],
    rv: { centerDbz: null, centerSubDbz: 14, wetPixels: 3, echoPixels: 9, previousDbz: 30, previousSubDbz: null }
  }));
  ok(rClutterSub.confirmed === false && rClutterSub.reason === 'ecmwf_disagrees' && rClutterSub.weakEchoUnconfirmed === true,
    'Sub-15 kenar ekosu ECMWF 9 km ile çelişirse reddedilir');
}
{
  // Sınır pozitif: 15 dBZ, 5/9 piksel, 15 dBZ önceki kare, 20 dk yaş, 2/3 Core (ECMWF dahil), bulut 75%, RH 70%, spread 5.0°C
  const models = [
    makeModel('ecmwf', { p: 0.1, pop: 50, wc: 51, rh: 70 }),
    makeModel('icon',  { p: 0.2, pop: 55, wc: 51, rh: 72 }),
    makeModel('gfs',   { p: 0.0, pop: 20, wc: 3,  rh: 70 })
  ];
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    modelResults: models,
    rv: { centerDbz: 15, wetPixels: 5, previousDbz: 15, frame: frameSec(20), ageMinutes: 20 },
    best: { temp: 6.5, humidity: 70, cloudCover: 75, cloudLow: 25, cloudMid: 10, precipitation: 0.1, modelPrecipProb: 40, data: { hourly: { dew_point_2m: Object.assign([], { 8: 1.5 }) } } }
  }));
  ok(r.confirmed === true, 'Tüm fiziksel alt sınırlarda çapraz teyit geçer: ' + JSON.stringify(r));
}
{
  // ECMWF çevrimdışıyken ICON + GFS ikisi birden anlamlı + yağış kodlu ise yedek çalışır
  const models = [
    makeModel('ecmwf', { available: false }),
    makeModel('icon',  { p: 0.6, pop: 80, wc: 61, rh: 82 }),
    makeModel('gfs',   { p: 0.5, pop: 75, wc: 51, rh: 80 })
  ];
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ modelResults: models }));
  ok(r.confirmed === true, 'ECMWF yokken ICON+GFS güçlü mutabakatıyla yedek teyit çalışır');
}

// ── 3) Yanlış pozitif korumaları (TÜMÜ REDDEDİLMELİ) ──
{
  // Kıyı nemi / clutter ECMWF 9 km ile çelişiyor (ICON+GFS yağışlı bile olsa ECMWF 0 mm / kuru!)
  const models = [
    makeModel('ecmwf', { p: 0.0, pop: 10, wc: 3,  rh: 85 }),
    makeModel('icon',  { p: 0.4, pop: 60, wc: 51, rh: 84 }),
    makeModel('gfs',   { p: 0.2, pop: 55, wc: 51, rh: 82 })
  ];
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ modelResults: models }));
  ok(r.confirmed === false && r.reason === 'ecmwf_disagrees' && r.weakEchoUnconfirmed === true,
    'Kıyı clutter ECMWF 9 km ile çelişirse RainViewer elenir: ' + JSON.stringify(r));
}
{
  // Core 3 tamamen kuru iken 18 dBZ kıyı ekosu -> kesin red
  const models = [
    makeModel('ecmwf', { p: 0, pop: 5, wc: 3, rh: 88 }),
    makeModel('icon',  { p: 0, pop: 5, wc: 3, rh: 88 }),
    makeModel('gfs',   { p: 0, pop: 5, wc: 3, rh: 88 })
  ];
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ modelResults: models, rv: { centerDbz: 18, wetPixels: 9, previousDbz: 18 } }));
  ok(r.confirmed === false && r.reason === 'no_core3_consensus', 'Kuru Core 3 karşısında zayıf RV elenir');
}
{
  // Tek karelik radar gürültüsü (previousDbz null veya 14)
  for (const prev of [null, undefined, 14]) {
    const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rv: { previousDbz: prev } }));
    ok(r.confirmed === false && r.reason === 'rv_single_frame' && r.weakEchoUnconfirmed === true,
      'Tek karelik radar ekosu reddedilir (prev=' + prev + ')');
  }
}
{
  // İzole piksel / küçük leke (wetPixels < 5)
  const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rv: { wetPixels: 4 } }));
  ok(r.confirmed === false && r.reason === 'rv_isolated_speck' && r.weakEchoUnconfirmed === true,
    'İzole 4/9 radar lekesi reddedilir');
}
{
  // Bayat (> 20 dk) ve gelecek (< 0 dk) kareler
  for (const [label, minAgo] of [['stale 21dk', 21], ['future -1dk', -1]]) {
    const r = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rv: { frame: frameSec(minAgo), ageMinutes: minAgo } }));
    ok(r.confirmed === false && r.reason === 'rv_stale_or_invalid' && r.weakEchoUnconfirmed === false,
      label + ' reddedilir');
  }
}
{
  // Çöl / kurak virga: düşük nem (RH 65%) veya geniş çiy noktası farkı (T - Td = 5.5°C)
  const rRh = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { humidity: 65 } }));
  ok(rRh.confirmed === false && rRh.reason === 'rh_too_low', 'Düşük yüzey neminde virga reddedilir');
  const rTd = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { temp: 14.0, data: { hourly: { dew_point_2m: Object.assign([], { 8: 8.5 }) } } } }));
  ok(rTd.confirmed === false && rTd.reason === 'dew_spread_virga', 'Geniş çiy noktası farkında (5.5°C) virga reddedilir');
}
{
  // Açık/parçalı kıyı anapropu (cloudCover 60%) ve yüksek ince sirrus (cloudCover 95%, low 10%, mid 15%)
  const rCloud = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { cloudCover: 60 } }));
  ok(rCloud.confirmed === false && rCloud.reason === 'cloud_too_low', 'Parçalı bulutta kıyı anapropu reddedilir');
  const rCirrus = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { cloudCover: 95, cloudLow: 10, cloudMid: 15, cloudHigh: 95 } }));
  ok(rCirrus.confirmed === false && rCirrus.reason === 'high_thin_cloud_only', 'Yalnız yüksek ince sirrus reddedilir');
}
{
  // Soğuk / kar / donan çiseleme koruması
  const rCold = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { temp: 1.0, data: { hourly: { dew_point_2m: Object.assign([], { 8: 0.2 }) } } } }));
  ok(rCold.confirmed === false && rCold.reason === 'cold_or_snow_guard', 'T <= 1.5°C soğukta Hafif Çiseleme basılmaz');
  const rSnow = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { temp: 2.5, weatherCode: 71, data: { hourly: { dew_point_2m: Object.assign([], { 8: 1.0 }) } } } }));
  ok(rSnow.confirmed === false && rSnow.reason === 'cold_or_snow_guard', 'Kar WMO kodunda (71) Hafif Çiseleme basılmaz');
}
{
  // 23.11 Marmarakoy yer kuru vetosu (directDry veya gozlemKuruYalanladi)
  const rDirect = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rainPresentation: { directDry: true, currentState: 'dry' } }));
  ok(rDirect.confirmed === false && rDirect.reason === 'direct_dry_veto' && rDirect.weakEchoUnconfirmed === false,
    'Doğrudan yer/radar kuru teyidi her zaman veto eder');
  const rVeto = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    observation: { kaynak: 'dwd', tur: 'radar', durum: 'DRY', rainviewerEvidence: { status: 'NEARBY_WET', supported: false, frame: frameSec(4), ageMinutes: 4, centerDbz: 17, wetPixels: 9, samples: 9, previousDbz: 16 } },
    gozlemKuruYalanladi: true
  }));
  ok(rVeto.confirmed === false && rVeto.reason === 'direct_dry_veto', 'Seviye A yer/radar kuru gözlem vetosu her zaman veto eder');
}
{
  // Şimşek, sis, zaten ıslak, uydu açık boşluğu
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ yildirimGozlendi: true })).reason === 'lightning_priority', 'Şimşek önceliği korunur');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ thunderNearbyOnly: true })).reason === 'lightning_priority', 'Yakın şimşek önceliği korunur');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ fogContext: { gecerli: true, sis: true, sinif: 'YOGUN_SIS' } })).reason === 'fog_priority', 'Sis önceliği korunur');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rainPresentation: { wet: true } })).reason === 'already_wet', 'Zaten WET olan akışa dokunulmaz');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rainPresentation: { satelliteClearBreak: true } })).reason === 'satellite_clear_break', 'Uydu açık boşluğu veto eder');
}
{
  // Fail-closed: eksik çiy noktası / bilinmeyen yağış / düşük ihtimal / şeffaf piksel
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { data: { hourly: { dew_point_2m: [] } } } })).reason === 'thermo_missing', 'Çiy noktası yoksa fail-closed');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { precipitationKnown: false } })).reason === 'precip_unknown', 'Yağış bilinmiyorsa fail-closed');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ best: { modelPrecipProb: 35, precipProb: 35 } })).reason === 'ens_prob_too_low', 'İhtimal < %40 fail-closed');
  ok(ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rv: { centerDbz: null, status: 'UNKNOWN' } })).reason === 'no_point_echo', 'Şeffaf piksel (23.11 Marmarakoy) kesin red');
}

// ── 4) Global kural & 4 dil sözlük denetimi ──
{
  const fnSrc = extractFunction(HTML, 'caprazTeyitliHafifCiseleme');
  ok(!/40\.3|27\.9|bandırma|örnekli|marmarakoy|2026-11-30/i.test(fnSrc),
    'caprazTeyitliHafifCiseleme içinde sabit koordinat/şehir/tarih yok (global)');
  ok(HTML.includes('"Zayıf radar ekosu var; yağış kesinleşmedi.": "Weak radar echo present; precipitation is unconfirmed."'), 'EN sözlük hazır');
  ok(HTML.includes('"Zayıf radar ekosu var; yağış kesinleşmedi.": "Schwaches Radarecho vorhanden; Niederschlag ist unbestätigt."'), 'DE sözlük hazır');
  ok(RU_SRC.includes('"Zayıf radar ekosu var; yağış kesinleşmedi.": "Есть слабое радарное эхо; осадки не подтверждены."'), 'RU sözlük i18n-ru.js içinde hazır');
  ok(RU_SRC.includes('"Hafif Çiseleme": "Слабая морось"'), 'RU Hafif Çiseleme karşılığı mevcut');
}

// ── 5) Gerçek rainviewer.js transport testi: 15–19 dBZ'de previousDbz okunur, supported=false kalır ──
async function testRainViewerWeakPrev() {
  const now = Date.parse('2026-11-30T05:54:00Z');
  const f1 = Math.floor(now / 1000) - 240; // 4 dk önce
  const f0 = f1 - 600; // 14 dk önce
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  let fetchedPaths = [];
  const makeRvEnv = (rgbaPixel) => {
    fetchedPaths = [];
    const c = {
      Date: Clock, Map, URL, performance, console, setTimeout, clearTimeout, AbortController, TextDecoder, Blob, Response,
      location: { origin: 'https://test.rosesunweather.com', hostname: 'test.rosesunweather.com' },
      document: {
        documentElement: { lang: 'tr' }, head: { appendChild() {} }, createElement: () => ({}),
        getElementById: () => null,
        querySelector: q => ({ content: q.includes('environment') ? 'test' : q.includes('precip-decision') ? 'active' : 'abcdef1' })
      }
    };
    c.fetch = async (url) => {
      const u = String(url);
      fetchedPaths.push(u);
      if (u.includes('weather-maps')) {
        return new Response(JSON.stringify({
          host: 'https://tilecache.rainviewer.com',
          radar: { past: [{ time: f0, path: '/v2/radar/prev10' }, { time: f1, path: '/v2/radar/curr0' }] }
        }));
      }
      const isCov = u.includes('/coverage/');
      const isPrev = u.includes('/prev10/');
      return new Response(new Uint8Array([isCov ? 0 : (isPrev ? 2 : 1)]));
    };
    c.createImageBitmap = async (blob) => ({ width: 256, height: 256, kind: new Uint8Array(await blob.arrayBuffer())[0], close() {} });
    c.OffscreenCanvas = class {
      getContext() {
        let kind = 0;
        return {
          drawImage(b) { kind = b.kind; },
          getImageData() {
            const a = new Uint8ClampedArray(256 * 256 * 4);
            if (kind === 1 || kind === 2) {
              const px = kind === 1 ? rgbaPixel.curr : rgbaPixel.prev;
              if (px) for (let i = 0; i < a.length; i += 4) a.set(px, i);
            }
            return { data: a };
          }
        };
      }
    };
    vm.createContext(c);
    vm.runInContext(PRECIP_SRC, c);
    vm.runInContext(RV_SRC, c);
    return c.RainViewer;
  };

  // 17 dBZ = [81, 197, 232, 255] (51c5e8ff), 16 dBZ = [108, 209, 235, 255] (6cd1ebff)
  const rvWeak = makeRvEnv({ curr: [81, 197, 232, 255], prev: [108, 209, 235, 255] });
  const rWeak = await rvWeak.read(40.3167, 27.9833);
  ok(rWeak.centerDbz === 17 && rWeak.wetPixels === 9 && rWeak.previousDbz === 16,
    'rainviewer.js 17 dBZ bandında previousDbz=16 okuyor: ' + JSON.stringify(rWeak));
  ok(rWeak.supported === false && rWeak.status === 'NEARBY_WET',
    'rainviewer.js tek başına 17 dBZ için supported=false kuralını koruyor');
  ok(fetchedPaths.some(u => u.includes('/prev10/')), '15–19 dBZ için önceki kare örneklendi');

  // Şeffaf (kuru) günde önceki kare hiç çekilmez (ek ağ maliyeti 0)
  const rvDry = makeRvEnv({ curr: null, prev: [108, 211, 240, 255] });
  const rDry = await rvDry.read(40.3167, 27.9833);
  ok(rDry.centerDbz === null && rDry.previousDbz === null && !fetchedPaths.some(u => u.includes('/prev10/')),
    'Şeffaf (kuru) karede önceki kare için ek istek yapılmaz');

  // End-to-end: rainviewer.js çıktısı doğrudan caprazTeyitliHafifCiseleme'ye girdiğinde teyit verir!
  const e2e = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({ rv: rWeak, nowMs: now }));
  ok(e2e.confirmed === true && e2e.text === 'Yağmur yağıyor', 'rainviewer.js (17/16 dBZ, 9/9) -> caprazTeyitliHafifCiseleme uçtan uca teyit verir');

  // End-to-end Örnekli 09:31: merkez 14 dBZ (ded097be), sol sütun 15 dBZ (88ddeeff), prev 33 dBZ (004a70ff)
  const makeEdgeEnv = () => {
    const c = {
      Date: Clock, Map, URL, performance, console, setTimeout, clearTimeout, AbortController, TextDecoder, Blob, Response,
      location: { origin: 'https://test.rosesunweather.com', hostname: 'test.rosesunweather.com' },
      document: {
        documentElement: { lang: 'tr' }, head: { appendChild() {} }, createElement: () => ({}),
        getElementById: () => null,
        querySelector: q => ({ content: q.includes('environment') ? 'test' : q.includes('precip-decision') ? 'active' : 'abcdef1' })
      }
    };
    c.fetch = async (url) => {
      const u = String(url);
      if (u.includes('weather-maps')) {
        return new Response(JSON.stringify({
          host: 'https://tilecache.rainviewer.com',
          radar: { past: [{ time: f0, path: '/v2/radar/prev10' }, { time: f1, path: '/v2/radar/curr0' }] }
        }));
      }
      return new Response(new Uint8Array([u.includes('/coverage/') ? 0 : (u.includes('/prev10/') ? 2 : 1)]));
    };
    c.createImageBitmap = async (blob) => ({ width: 256, height: 256, kind: new Uint8Array(await blob.arrayBuffer())[0], close() {} });
    c.OffscreenCanvas = class {
      getContext() {
        let kind = 0;
        return {
          drawImage(b) { kind = b.kind; },
          getImageData() {
            const a = new Uint8ClampedArray(256 * 256 * 4);
            if (kind === 1) {
              // Tüm piksel 14 dBZ (ded097be), merkez-sol sütun (x = cx - 1) 15 dBZ (88ddeeff)
              for (let i = 0; i < a.length; i += 4) a.set([0xde, 0xd0, 0x97, 0xbe], i);
              const pt = c.RainViewer.coord(40.3167, 27.9833);
              for (let dy = -1; dy <= 1; dy++) {
                const idx = ((pt.py + dy) * 256 + (pt.px - 1)) * 4;
                a.set([0x88, 0xdd, 0xee, 0xff], idx);
              }
            } else if (kind === 2) {
              // Önceki kare 33 dBZ (004a70ff)
              for (let i = 0; i < a.length; i += 4) a.set([0x00, 0x4a, 0x70, 0xff], i);
            }
            return { data: a };
          }
        };
      }
    };
    vm.createContext(c);
    vm.runInContext(PRECIP_SRC, c);
    vm.runInContext(RV_SRC, c);
    return c.RainViewer;
  };
  const rEdge = await makeEdgeEnv().read(40.3167, 27.9833);
  ok(rEdge.centerDbz === null && rEdge.centerSubDbz === 14 && rEdge.wetPixels === 3 && rEdge.echoPixels === 9 && rEdge.previousDbz === 33 && rEdge.supported === false,
    'rainviewer.js 14 dBZ + 3/9 15 dBZ + prev 33 dBZ tam çözer: ' + JSON.stringify(rEdge));
  const e2eEdge = ctx.caprazTeyitliHafifCiseleme(ornekliBaz({
    rv: rEdge,
    nowMs: now,
    modelResults: [
      makeModel('ecmwf', { p: 0.5, pop: 100, wc: 53, rh: 85 }),
      makeModel('icon',  { p: 1.2, pop: 75,  wc: 61, rh: 84 }),
      makeModel('gfs',   { p: 0.2, pop: 31,  wc: 51, rh: 82 })
    ],
    best: { temp: 7.6, humidity: 84, cloudCover: 100, cloudLow: 100, precipitation: 0.7, modelPrecipProb: 76, data: { hourly: { dew_point_2m: Object.assign([], { 8: 5.1 }) } } }
  }));
  ok(e2eEdge.confirmed === true && e2eEdge.text === 'Hafif Yağmur' && e2eEdge.icon === 'bi-cloud-rain',
    'Örnekli 09:31 uçtan uca rainviewer.js -> Hafif Yağmur verir: ' + JSON.stringify(e2eEdge));

  console.log('CISELEME TEYIT v10.9.51 PASS:', checks, 'checks');
}

testRainViewerWeakPrev().catch(e => { console.error(e); process.exitCode = 1; });
