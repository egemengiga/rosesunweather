/* GECE ZAMAN SERISI OYNATICI (v10.8.77) — uretim fonksiyonlariyla (index.html + reality-cloud.js)
 * gercek EUMETSAT kareleri ve gercek Open-Meteo modelleri uzerinde kare kare Su An karari.
 * Kaynak: inceleme/2026-10-12-v77-gece-bulut/oynat.cjs (kesif bayraklari cikarildi).
 * Zincir: modelSnapshotForActiveLocation -> buildWeightedEnsemble -> buildBestMatchCloudFallback
 *   -> classifyCloudMaskImageData -> buildCloudMaskObservation (gece agirligi 0.75, gorus kalitesi)
 *   -> [kokte varsa nightAreaCloudObservation] -> attachBestMatchCloudContext -> applySatelliteCloudToCurrent
 *   -> Su An yuksek-ince-bulut sunumu (renderCurrent kopyasi; kokte varsa gece miktar kurali).
 * Zaman: kare F, uygulama ani F + LAG dk. Best Match current = saatlik dizinin dogrusal araderlemesi.
 * Yalniz GECE karelerinde sonuc verir (aksi halde null). */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const MODELLER = { best_match: 'best', ecmwf_ifs025: 'ecmwf', gfs_seamless: 'gfs', icon_seamless: 'icon' };

function yukle(kok) {
  const { extractFunction } = require(path.join(kok, 'tests/lib/source-functions.cjs'));
  const html = fs.readFileSync(path.join(kok, 'index.html'), 'utf8');
  const saat = { ms: Date.parse('2026-10-11T20:00:00Z') };
  class FixedDate extends Date {
    constructor(...a) { super(...(a.length ? a : [saat.ms])); }
    static now() { return saat.ms; }
  }
  const nodes = {};
  delete require.cache[require.resolve(path.join(kok, 'reality-cloud.js'))];
  const rc = require(path.join(kok, 'reality-cloud.js'));
  const api = {
    Date: FixedDate, Intl, console, URL, URLSearchParams,
    activeLanguage: 'tr', activeLocale: 'tr-TR', activeLocationTimeZone: 'Europe/Istanbul',
    activeTemperatureUnit: 'c', activeWindUnit: 'kmh',
    zonedLocalDateCache: new Map(), zonedDateFormatterCache: new Map(),
    ghGunAnahtarBicimlendirici: null, ghGunAnahtarSaatDilimi: null,
    SunCalc: require(path.join(kok, 'suncalc.js')),
    window: { RealityCloud: rc, RealityCloudV2: rc.RealityCloudV2 || rc,
      RealityFog: require(path.join(kok, 'reality-fog.js')), RealityLightning: require(path.join(kok, 'reality-lightning.js')) },
    document: { getElementById: id => nodes[id] || (nodes[id] = { innerHTML: '', textContent: '' }), querySelector: () => null },
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} }, lastWeatherPos: null,
    lastWeatherRenderSnapshot: null, modelSources: [], ghVeriRedSebebi: null,
    translateUiText: x => x, translateElementTree: () => {},
    setupHourlyScrollCue: () => {}, updateWeeklyForecastToggleUI: () => {},
    getWeeklyForecastState: () => false, nodes, __warnings: []
  };
  api.console = { ...console, error: (...a) => api.__warnings.push(a.map(String).join(' ')), warn: () => {}, log: () => {} };
  vm.createContext(api);
  for (const name of ['weatherMap', 'ensembleWeights', 'cloudEnsembleWeights']) {
    const block = html.match(new RegExp('const ' + name + ' = (\\{[\\s\\S]*?\\n\\});'));
    vm.runInContext(block[0], api);
  }
  const names = [...new Set([...html.matchAll(/^(?:async )?function (\w+)\s*\(/gm)].map(m => m[1]))];
  const decl = names.map(n => n === 'escapeHtml' ? html.match(/^function escapeHtml\([\s\S]*?^\}/m)[0] : extractFunction(html, n));
  vm.runInContext(decl.join('\n'), api, { timeout: 20000 });
  for (const name of ['TRACE_RAIN_MAX_MM', 'WEAK_RAIN_MIN_MM', 'MEANINGFUL_RAIN_MIN_MM', 'SU_AN_SLOT_MAX_SAPMA_MS', 'SEMSIYE_OLASILIK_ESIGI',
    'SNOW_WMO_CODES', 'SLEET_WMO_CODES', 'SNOW_SAFE_MAX_TEMP_C', 'SLEET_SAFE_MAX_TEMP_C',
    'EUMETSAT_CLOUD_MASK_RADIUS_KM', 'EUMETSAT_CLOUD_MASK_IMAGE_SIZE', 'EUMETSAT_NIGHT_CLOUD_MASK_RADIUS_KM']) {
    const b = html.match(new RegExp('const ' + name + ' = [^;]+;')); if (b) vm.runInContext(b[0], api);
  }
  for (const b of html.matchAll(/^const (?:YUKSEK_INCE_BULUT\w*|UV_KORUMA_MIN|UV_YUKSEK_MIN|UV_GUNDUZ_DILIMLERI|GUNES_\w+|UV_ACIK_FARK_MIN) = [^;]+;/gm)) vm.runInContext(b[0], api);
  /* DUZENEK HIZLANDIRMA (v10.8.76 global regresyonla ayni; urun kodu degil, iki koka AYNI):
   * parseIstanbulDate dize girdisinde saftir; sonuc ms olarak hatirlanir, her cagrida YENI Date. */
  vm.runInContext(`(function () {
    const asil = parseIstanbulDate;
    const bellek = new Map();
    parseIstanbulDate = function (value) {
      if (typeof value !== "string") return asil(value);
      const anahtar = activeLocationTimeZone + "|" + value;
      if (bellek.has(anahtar)) { const ms = bellek.get(anahtar); return ms === null ? null : new Date(ms); }
      const d = asil(value);
      bellek.set(anahtar, d ? d.getTime() : null);
      return d;
    };
    const asilN = nearestHourlyIndex;
    const dizi = new WeakMap();
    nearestHourlyIndex = function (times, targetDate = new Date()) {
      if (!Array.isArray(times) || !targetDate || typeof targetDate.getTime !== "function") return asilN(times, targetDate);
      let m = dizi.get(times);
      if (!m) { m = new Map(); dizi.set(times, m); }
      const anahtar = activeLocationTimeZone + "|" + targetDate.getTime() + "|" + times.length;
      if (m.has(anahtar)) return m.get(anahtar);
      const r = asilN(times, targetDate);
      m.set(anahtar, r);
      return r;
    };
  })();`, api);
  api.__saat = saat;
  api.__html = html;
  // Aday kok gece alan gozlemi tasiyorsa (v10.8.77+) gece kutusu yaricapi; yoksa null.
  api.__geceAlan = vm.runInContext('typeof EUMETSAT_NIGHT_CLOUD_MASK_RADIUS_KM === "undefined" ? null : EUMETSAT_NIGHT_CLOUD_MASK_RADIUS_KM', api);
  return api;
}

/* renderCurrent Su An yuksek-ince-bulut blogu — v10.8.76 global regresyon duzenegiyle ayni kopya. */
function heroSunum(c, ak, isDay, metin, ikon) {
  const gozlem = ak?.condition?.currentCloudObservation || ak?.currentCloudObservation || null;
  const bmAlcak = gozlem?.bestMatchLowCloud, bmOrta = gozlem?.bestMatchMidCloud, bmYuksek = gozlem?.bestMatchHighCloud;
  const bmCeliskili = [bmAlcak, bmOrta].some(v => c.isValidNumber(v) && Number(v) >= 35)
    || (c.isValidNumber(bmYuksek) && Number(bmYuksek) < 45);
  const cekirdekEngel = c.cekirdekKatmanEngeliAt(ak?.data, ak?.time);
  const cekirdekAlcakVar = cekirdekEngel === null && gozlem && gozlem.lowCloudCorroborated === true
    && c.isValidNumber(gozlem.maxCoreLowCloud) && Number(gozlem.maxCoreLowCloud) >= 35;
  if (bmCeliskili || cekirdekAlcakVar) return { metin, ikon };
  const low = c.isValidNumber(ak?.cloudLow) ? ak.cloudLow : (gozlem?.bestMatchLowCloud ?? null);
  const mid = c.isValidNumber(ak?.cloudMid) ? ak.cloudMid : (gozlem?.bestMatchMidCloud ?? null);
  const high = c.isValidNumber(ak?.cloudHigh) ? ak.cloudHigh : (gozlem?.bestMatchHighCloud ?? null);
  const gunesKaniti = isDay && gozlem ? (gozlem.directSun === true ? true : gozlem.directSun === false ? false : null) : null;
  // KESIF (--ince-miktar): gece "Parcali" etiketi yalniz sirrus indirimi yuzunden olustuysa
  // (sayisal miktar >= 51) ince-yuksek sunumu yogun etiketle ayni kurala baglanir.
  const miktarMin = vm.runInContext('typeof YUKSEK_INCE_BULUT_GECE_MIKTAR_MIN === "undefined" ? null : YUKSEK_INCE_BULUT_GECE_MIKTAR_MIN', c);
  const kuralVar = miktarMin !== null;
  // v10.8.78+: kokte gunduz bilesim etiketi kurali varsa (renderCurrent kopyasi) gunduz ayagi da uygulanir.
  const gunduzKurali = typeof c.__html === 'string' && c.__html.includes('condition?.skyClassSource === "day-mask-composition"');
  const gunduzBilesim = gunduzKurali && isDay !== false && ak?.condition?.skyClassSource === 'day-mask-composition';
  const miktarYogun = kuralVar && (isDay === false || gunduzBilesim) && metin === 'Parçalı Bulutlu' && c.isValidNumber(ak?.cloudCover) && Math.round(Number(ak.cloudCover)) >= (miktarMin ?? 51);
  const girdiMetin = miktarYogun ? 'Çok Bulutlu' : metin;
  const ince = c.inceYuksekBulutKosulu({ text: girdiMetin, icon: ikon, rainy: false }, isDay, low, mid, high, { cekirdekAlcakOrtaMax: cekirdekEngel, gunesKaniti });
  return ince.yuksekInceBulut && ince.text !== metin ? { metin: ince.text, ikon: ince.icon } : { metin, ikon };
}

function yerelIso(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function araDeger(H, alan, ms, ofsMs) {
  // saatlik yerel dizide simdi anina dogrusal araderleme (Open-Meteo current kurali)
  const yerel = new Date(ms + ofsMs);
  const tamSaat = yerel.toISOString().slice(0, 13) + ':00';
  const i = H.time.indexOf(tamSaat);
  if (i < 0 || !Array.isArray(H[alan])) return null;
  const a = H[alan][i], b = H[alan][i + 1];
  const f = yerel.getUTCMinutes() / 60;
  if (a === null || a === undefined) return null;
  if (b === null || b === undefined) return a;
  return Math.round(a + (b - a) * f);
}

function karar(c, veri, lat, lon, kareIso, img, LAG = 25) {
  const GECE_ALAN = c.__geceAlan;
  const tz = veri.best_match.timezone;
  const ofs = (veri.best_match.utc_offset_seconds || 0) * 1000;
  const kareMs = Date.parse(kareIso);
  const simdiMs = kareMs + LAG * 60000;
  const alt = Number(c.SunCalc.getPosition(new Date(simdiMs), lat, lon).altitude);
  const gece = Number.isFinite(alt) && alt <= -0.833;
  if (!gece) return null;
  c.__saat.ms = simdiMs;
  c.activeLocationTimeZone = tz;
  const H = veri.best_match.hourly;
  const bm = {};
  bm.current = { time: yerelIso(Math.floor(simdiMs / 900000) * 900000, tz), interval: 900,
    cloud_cover: araDeger(H, 'cloud_cover', simdiMs, ofs), cloud_cover_low: araDeger(H, 'cloud_cover_low', simdiMs, ofs),
    cloud_cover_mid: araDeger(H, 'cloud_cover_mid', simdiMs, ofs), cloud_cover_high: araDeger(H, 'cloud_cover_high', simdiMs, ofs),
    precipitation: 0, rain: 0, showers: 0, snowfall: 0, weather_code: araDeger(H, 'weather_code', simdiMs, ofs) ?? 0 };
  // Ayni dizi nesneleri korunur (bellekleme WeakMap'i dizi kimligine bakar); yalniz current degisir.
  const v = { ...veri, best_match: { ...veri.best_match, current: bm.current } };
  const sonuclar = Object.entries(MODELLER).map(([fixtureParam, key]) => {
    const modelParam = key === 'ecmwf' && c.__html.includes('modelParam: "ecmwf_ifs"') ? 'ecmwf_ifs' : fixtureParam;
    return { source: { key, modelParam, name: key, short: key.toUpperCase() }, data: v[fixtureParam] };
  });
  const successful = sonuclar.map(r => c.modelSnapshotForActiveLocation(r, new c.Date()));
  const best = successful.find(r => r.source.key === 'best') || successful[0];
  const ens = c.buildWeightedEnsemble(successful);
  const base = ens?.current;
  if (!base) return null;
  const fb = c.buildBestMatchCloudFallback(best, base, successful);
  const rc = c.window.RealityCloudV2;
  const ozet = rc.classifyCloudMaskImageData(img, img.width, img.height);
  let ak, gozlem = null;
  if (ozet && ozet.ok) {
    ozet.spatialRadiusKm = Math.round((GECE_ALAN || 9) * 0.36);
    const m = rc.buildCloudMaskObservation(ozet, kareIso, simdiMs, 'EUMETSAT MSG Cloud Mask / msg_fes:clm');
    const sat = c.selectEumetsatCloudMaskLayer(lat, lon);
    m.satelliteName = sat.name; m.viewDistanceDeg = Number(sat.viewDistanceDeg); m.coverageLimitDeg = Number(sat.coverageLimitDeg); m.viewQuality = Number(sat.viewQuality || 1);
    if (GECE_ALAN) { const z = rc.nightAreaCloudObservation(m, GECE_ALAN); Object.keys(m).forEach(x => delete m[x]); Object.assign(m, z); }
    m.observationPeriod = 'night'; m.satelliteWeight = 0.75;
    gozlem = c.attachBestMatchCloudContext(m, best, fb);
  }
  if (gozlem && gozlem.usableForCloud === true) ak = c.applySatelliteCloudToCurrent(base, gozlem);
  else ak = fb ? c.applyBestMatchCloudFallbackToCurrent(base, fb) : base;
  const isDay = c.isDaytimeFor(ak.data, ak.time);
  const hero = heroSunum(c, ak, isDay, ak.condition?.text, ak.condition?.icon);
  const o = ak.currentCloudObservation || ak.condition?.currentCloudObservation || {};
  return {
    kare: kareIso, simdi: new Date(simdiMs).toISOString(), akTime: ak.time, isDay,
    hero: hero.metin, ikon: hero.ikon, kosul: ak.condition?.text,
    sayi: Math.round(ak.cloudCover), etkin: o.effectiveCloud, sinif: o.skyClassCloud ?? null,
    obs: o.observedCloud ?? null, sahne: o.cloudPct ?? null, yas: o.ageMinutes != null ? Math.round(o.ageMinutes) : null,
    agirlik: o.satelliteWeight ?? null, model: o.modelCloud ?? null, fb: o.modelFallbackCloud ?? null,
    mod: o.conflictArbitrationMode || (o.conflictQuarantined ? 'karantina' : (o.kind === 'model-fallback' ? 'model-yedegi' : (o.confirmOnly ? 'teyit' : 'fuzyon'))),
    neden: o.conflictReason || null, gulf: o.nightMaskGulfDetected || false,
    bm: [o.bestMatchCloud, o.bestMatchLowCloud, o.bestMatchMidCloud, o.bestMatchHighCloud],
    ens: [Math.round(ak.cloudLow), Math.round(ak.cloudMid), Math.round(ak.cloudHigh)],
    tanı: o.skyClassTemporal || null
  };
}


module.exports = { yukle, karar, heroSunum, MODELLER };
