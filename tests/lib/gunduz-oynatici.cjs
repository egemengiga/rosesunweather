/* GUNDUZ ZAMAN SERISI OYNATICI (v10.8.78) — uretim fonksiyonlariyla (index.html + reality-cloud.js)
 * gercek EUMETSAT kareleri, gercek uydu isinimi arsivi ve gercek Open-Meteo modelleri uzerinde kare kare Su An karari.
 * Kaynak: inceleme/2026-10-12-v78-gunduz-esik/analiz/gunduz-oynat.cjs (ayni zincir).
 * Zincir: modelSnapshotForActiveLocation -> buildWeightedEnsemble -> buildBestMatchCloudFallback
 *   -> classifyCloudMaskImageData (21x21, ±9 km) -> buildCloudMaskObservation (gunduz agirligi 0.50, gorus kalitesi)
 *   + buildSatelliteObservation (isinim -> directSun; uygulamanin istegi gibi 2 saat geri + 1 saat ileri dilim)
 *   -> attachBestMatchCloudContext -> applySatelliteCloudToCurrent -> Su An sunumu (gece-oynatici heroSunum).
 * Zaman: kare F, uygulama ani F + LAG dk. Yalniz GUNDUZ karelerinde sonuc verir (aksi halde null). */
'use strict';
const { yukle, heroSunum, MODELLER } = require('./gece-oynatici.cjs');

function yerelIso(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function araDeger(H, alan, ms, ofs) {
  const yerel = new Date(ms + ofs); const i = H.time.indexOf(yerel.toISOString().slice(0, 13) + ':00');
  if (i < 0 || !Array.isArray(H[alan])) return null;
  const a = H[alan][i], b = H[alan][i + 1]; if (a == null) return null; if (b == null) return a;
  return Math.round(a + (b - a) * yerel.getUTCMinutes() / 60);
}
function isinimDilimi(isinim, simdiMs) {
  const H = isinim.hourly; const t0 = (simdiMs - 2 * 3600000) / 1000, t1 = (simdiMs + 3600000) / 1000;
  const idx = H.time.map((t, i) => [t, i]).filter(([t]) => t >= t0 && t <= t1).map(([, i]) => i);
  const h = {}; for (const [k, v] of Object.entries(H)) h[k] = Array.isArray(v) ? idx.map(i => v[i]) : v;
  return { ...isinim, hourly: h };
}

function gunduzKarar(c, veri, isinim, lat, lon, kareIso, img, LAG = 25) {
  const tz = veri.best_match.timezone, ofs = (veri.best_match.utc_offset_seconds || 0) * 1000;
  const simdiMs = Date.parse(kareIso) + LAG * 60000;
  const alt = Number(c.SunCalc.getPosition(new Date(simdiMs), lat, lon).altitude);
  if (!(Number.isFinite(alt) && alt > -0.833)) return null;
  c.__saat.ms = simdiMs; c.activeLocationTimeZone = tz;
  const H = veri.best_match.hourly;
  const cur = { time: yerelIso(Math.floor(simdiMs / 900000) * 900000, tz), interval: 900,
    cloud_cover: araDeger(H, 'cloud_cover', simdiMs, ofs), cloud_cover_low: araDeger(H, 'cloud_cover_low', simdiMs, ofs),
    cloud_cover_mid: araDeger(H, 'cloud_cover_mid', simdiMs, ofs), cloud_cover_high: araDeger(H, 'cloud_cover_high', simdiMs, ofs),
    precipitation: 0, rain: 0, showers: 0, snowfall: 0, weather_code: araDeger(H, 'weather_code', simdiMs, ofs) ?? 0 };
  const v = { ...veri, best_match: { ...veri.best_match, current: cur } };
  const successful = Object.entries(MODELLER).map(([param, key]) => c.modelSnapshotForActiveLocation({ source: { key, modelParam: param, name: key, short: key.toUpperCase() }, data: v[param] }, new c.Date()));
  const best = successful.find(r => r.source.key === 'best') || successful[0];
  const ens = c.buildWeightedEnsemble(successful); const base = ens?.current; if (!base) return null;
  const fb = c.buildBestMatchCloudFallback(best, base, successful);
  const rc = c.window.RealityCloudV2;
  const rad = isinim ? rc.buildSatelliteObservation(isinimDilimi(isinim, simdiMs), simdiMs, lat, lon) : null;
  let obs = null;
  const ozet = rc.classifyCloudMaskImageData(img, img.width, img.height);
  if (ozet && ozet.ok) {
    ozet.spatialRadiusKm = Math.round(9 * 0.36);
    const m = rc.buildCloudMaskObservation(ozet, kareIso, simdiMs, 'EUMETSAT MSG Cloud Mask / msg_fes:clm');
    const sat = c.selectEumetsatCloudMaskLayer(lat, lon);
    m.satelliteName = sat.name; m.viewDistanceDeg = Number(sat.viewDistanceDeg); m.coverageLimitDeg = Number(sat.coverageLimitDeg); m.viewQuality = Number(sat.viewQuality || 1);
    if (m.usableForCloud) {
      m.observationPeriod = 'day'; m.satelliteWeight = 0.50;
      m.directSun = rad?.directSun ?? null; m.directSunAgeMinutes = rad?.directSunAgeMinutes ?? null; m.directSunSource = rad?.source || null;
      obs = m;
    }
  }
  if (!obs) obs = rad;
  const g = obs ? c.attachBestMatchCloudContext(obs, best, fb) : null;
  const ak = g && g.usableForCloud === true ? c.applySatelliteCloudToCurrent(base, g) : (fb ? c.applyBestMatchCloudFallbackToCurrent(base, fb) : base);
  const isDay = c.isDaytimeFor(ak.data, ak.time);
  const hero = heroSunum(c, ak, isDay, ak.condition?.text, ak.condition?.icon);
  const o = ak.currentCloudObservation || ak.condition?.currentCloudObservation || {};
  return {
    kare: kareIso, simdi: new Date(simdiMs).toISOString(), isDay, hero: hero.metin, kosul: ak.condition?.text,
    sayi: Math.round(ak.cloudCover), etkin: o.effectiveCloud ?? null, sinif: o.skyClassCloud ?? null, tur: o.kind || null,
    obs: o.observedCloud ?? null, sahne: o.cloudPct ?? null, gunes: o.directSun ?? null,
    genisKapali: o.broadCloudBandPreserved === true, teyit: o.confirmOnly === true,
    coreAlcakTeyitli: o.lowCloudCorroborated === true,
    coreOrtaMax: Array.isArray(o.coreModelClouds) ? Math.max(-1, ...o.coreModelClouds.map(x => (x && x.midCloud != null ? Number(x.midCloud) : -1))) : null,
    bm: [o.bestMatchCloud, o.bestMatchLowCloud, o.bestMatchMidCloud, o.bestMatchHighCloud]
  };
}

module.exports = { yukle, gunduzKarar, heroSunum, MODELLER };
