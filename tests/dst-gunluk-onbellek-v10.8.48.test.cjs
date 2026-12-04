/**
 * v10.8.48 (ek) — DST: GUNLUK TOPLAMLAR ve ESKI ACILIS ONBELLEGI
 * (gercek Chromium, uygulamanin kendi hatti; beklenenler yalniz Intl/IANA)
 *
 * NEDEN VAR (25.09.2026, v10.8.48 TEST denetiminden kalan iki P2):
 *  B) Open-Meteo gunluk toplamlari (maks/min, yagis, kar, olasilik, ruzgar,
 *     hamle, baskin yon, gunluk hava kodu) istek anindaki SABIT ofsetli gunlere
 *     gore uretir. DST gecisinden sonraki gunlerde gercek yerel gun sinirindan
 *     1 saat kayar; onceki/sonraki gunden bir saat sizar.
 *     Olculen saglayici yontemi (140 gun x 4 model): maks/min, olasilik, ruzgar,
 *     hamle, kar, hava kodu = o gunun 00:00-23:00 damgali saatleri (140/140).
 *     Yagis toplami GFS/ICON/Best Match'te ayni (140/140) fakat ECMWF IFS'te
 *     modelin kendi 3/6 saatlik birikiminden (26 gunde fark, 3,7 mm'ye kadar).
 *     Bu yuzden yagis/kar toplaminda saglayici degeri korunur ve yalniz sinirdan
 *     GIREN saat eklenir, CIKAN saat dusulur; ECMWF tabani bozulmaz.
 *  A) 10 dakikalik acilis onbellegi v10.8.47 bicimindeyse (sabit ofsetli gunes
 *     dizeleri + kaymis gunluk toplamlar) ag yenilemesi gelene kadar yanlis
 *     gunes saati gorunuyordu (Auckland 27.09: 06:03, dogrusu 07:03).
 *
 * YONTEM:
 *  - Saglayici yaniti Intl ofsetleri ve SunCalc ile uretilir; kodlama kurali
 *    tests/fixtures/open-meteo-dst/ icindeki 9 gercek yanitla birebir sinandi.
 *    Auckland icin ayrica GERCEK 4 model yaniti (fixtures/.../gunluk/) kullanilir.
 *  - Sinir saatlerine tuzak degerler konur (45,5 / -25,5 derece, 9,7 mm):
 *    bir saatlik sizma maks/min/toplamda hemen gorunur.
 *  - v10.8.47 onbellegi, v10.8.47 fetchModel hattinin birebir kopyasiyla
 *    (ham fetch + repairHourlyTimelineForDst, ek duzeltme YOK) sayfada kurulur.
 *
 * KULLANIM:
 *   node tests/dst-gunluk-onbellek-v10.8.48.test.cjs
 *   GH_HEDEF=https://test.rosesunweather.com/ node tests/dst-gunluk-onbellek-v10.8.48.test.cjs
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const SunCalc = require('../suncalc.js');

const HEDEF = process.env.GH_HEDEF || 'yerel';
const GERCEK_AUCKLAND = path.join(__dirname, 'fixtures', 'open-meteo-dst', 'gunluk', 'auckland-2026-4model.json');

/* ── Bagimsiz zaman yardimcilari (yalniz Intl) ── */
const bicimler = new Map();
function parcala(ms, tz) {
  let f = bicimler.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    bicimler.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  const iki = n => String(n).padStart(2, '0');
  return { ...p, gun: `${p.year}-${iki(p.month)}-${iki(p.day)}`, saat: `${iki(p.hour)}:${iki(p.minute)}` };
}
function ofsetMs(ms, tz) {
  const p = parcala(ms, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
function yerelToMs(dize, tz) {
  const m = String(dize).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  const istenen = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = istenen;
  for (let i = 0; i < 4; i++) t = istenen - ofsetMs(t, tz);
  const geri = parcala(t, tz);
  if (`${geri.gun}T${geri.saat}` !== dize) throw new Error(`yerel saat yok/iki kez: ${dize} ${tz}`);
  return t;
}
function gunEkle(gun, n) {
  const [y, m, d] = gun.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const dakikaTaban = ms => Math.floor(ms / 60000) * 60000;
const saglayiciDizesi = (ms, ofsetSn) => new Date(ms + ofsetSn * 1000).toISOString().slice(0, 16);
const sabitGun = (ms, ofsetSn) => new Date(ms + ofsetSn * 1000).toISOString().slice(0, 10);
/* Gecis anini Intl ile bul: [bas, bit) araliginda ofsetin degistigi ilk dakika. */
function gecisBul(tz, basMs, bitMs) {
  for (let t = basMs; t < bitMs; t += 3600e3) {
    if (ofsetMs(t, tz) !== ofsetMs(t + 3600e3, tz)) {
      for (let d = t; d <= t + 3600e3; d += 60e3) if (ofsetMs(d, tz) !== ofsetMs(t, tz)) return d;
    }
  }
  throw new Error(`gecis bulunamadi: ${tz}`);
}
/* SunCalc gunes olayini verilen anin cevresindeki GUNES gunune baglar; tarih cizgisine
 * yakin boylamda (Auckland) yerel oglen bir onceki gunun olayini verebiliyor. Olayin
 * YEREL tarihi Intl ile dogrulanir; tutmazsa komsu gun denenir. */
function gunesOlaylari(g, tz, lat, lon) {
  const oglen = yerelToMs(`${g}T12:00`, tz);
  const bul = ad => {
    for (const k of [0, -1, 1]) {
      const t = SunCalc.getTimes(new Date(oglen + k * 86400e3), lat, lon)[ad];
      if (t && Number.isFinite(t.getTime()) && parcala(t.getTime(), tz).gun === g) return t.getTime();
    }
    throw new Error(`gunes olayi bulunamadi: ${ad} ${g} ${tz}`);
  };
  return { sunrise: bul('sunrise'), sunset: bul('sunset') };
}
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
function vektorYon(saatler) {
  let u = 0, v = 0, n = 0;
  for (const s of saatler) {
    if (s.hiz == null || s.yon == null) continue;
    u += s.hiz * Math.sin(s.yon * Math.PI / 180); v += s.hiz * Math.cos(s.yon * Math.PI / 180); n++;
  }
  if (!n) return null;
  let a = Math.atan2(u, v) * 180 / Math.PI; if (a < 0) a += 360;
  return Math.round(a) % 360;
}

/* ── Saglayici yaniti uretici ── */
const MODELLER = [['best', 'best_match', 0], ['ecmwf', 'ecmwf_ifs025', 1], ['gfs', 'gfs_seamless', 2], ['icon', 'icon_seamless', 3]];
const KODLAR = [0, 1, 2, 3, 45, 51, 61, 63, 80, 95];
function saatlikDeger(ms, tohum, tuzak, lat, lon) {
  const h = Math.round(ms / 1800e3);
  let sicaklik = r1(8 + ((h * 37 + tohum * 11) % 120) / 10);
  let yagis = ((h * 13 + tohum * 5) % 9 === 0) ? r1(((h % 5) + 1) * 0.3) : 0;
  if (tuzak) { sicaklik = (h % 2) ? 45.5 : -25.5; yagis = 9.7; }
  const hiz = r1(4 + ((h * 29 + tohum) % 250) / 10);
  const gunduz = SunCalc.getPosition(new Date(ms), lat, lon).altitude > 0 ? 1 : 0;
  return {
    temperature_2m: sicaklik, apparent_temperature: r1(sicaklik - 1.2), precipitation: yagis,
    precipitation_probability: (h * 17 + tohum * 7) % 101, weather_code: KODLAR[(h * 7 + tohum * 3) % 10],
    is_day: gunduz, cloud_cover: (h * 23 + tohum) % 101, cloud_cover_low: (h * 19 + tohum) % 101,
    cloud_cover_mid: (h * 7 + tohum) % 101, cloud_cover_high: (h * 3 + tohum) % 101,
    uv_index: gunduz ? r1(((h * 3) % 60) / 10) : 0, uv_index_clear_sky: gunduz ? r1(((h * 3) % 60) / 10 + 0.5) : 0,
    relative_humidity_2m: 50 + ((h * 11) % 45), wind_speed_10m: hiz, wind_direction_10m: (h * 41 + tohum * 17) % 360,
    wind_gusts_10m: r1(hiz + 3 + (h % 7)), dew_point_2m: r1(sicaklik - 4), pressure_msl: 1010 + (h % 12),
    snowfall: 0, snow_depth: 0, visibility: 24000, cape: (h * 19) % 800
  };
}
const SAATLIK_ALANLAR = Object.keys(saatlikDeger(0, 0, false, 0, 0));
function gunlukTopla(saatler, modelParam) {
  const deg = ad => saatler.map(s => s[ad]).filter(x => x !== null && x !== undefined);
  const yagis = deg('precipitation').reduce((a, b) => a + b, 0);
  return {
    weather_code: Math.max(...deg('weather_code')), temperature_2m_max: Math.max(...deg('temperature_2m')),
    temperature_2m_min: Math.min(...deg('temperature_2m')),
    // ECMWF: saglayici gunluk yagisi modelin kendi birikiminden (olculdu); ayni bicimde saatlik toplamdan farkli tutulur.
    precipitation_sum: r1(yagis + (modelParam === 'ecmwf_ifs025' && yagis > 0 ? 0.3 : 0)),
    precipitation_probability_max: Math.max(...deg('precipitation_probability')),
    wind_speed_10m_max: Math.max(...deg('wind_speed_10m')), wind_gusts_10m_max: Math.max(...deg('wind_gusts_10m')),
    wind_direction_10m_dominant: vektorYon(saatler.map(s => ({ hiz: s.wind_speed_10m, yon: s.wind_direction_10m }))),
    snowfall_sum: r1(deg('snowfall').reduce((a, b) => a + b, 0))
  };
}
function senaryoUret({ ad, tz, lat, lon, istekMs, acilisMs = null }) {
  const ofsetSn = ofsetMs(istekMs, tz) / 1000;
  const ilkGun = parcala(istekMs, tz).gun;
  const gunler = Array.from({ length: 7 }, (_, k) => gunEkle(ilkGun, k));
  const p0 = Date.UTC(...ilkGun.split('-').map((x, i) => i === 1 ? +x - 1 : +x)) - ofsetSn * 1000;
  const tuzakMi = ms => sabitGun(ms, ofsetSn) !== parcala(ms, tz).gun;
  const yanitlar = {}, saatKaynak = {};
  for (const [, param, tohum] of MODELLER) {
    const deger = ms => saatlikDeger(ms, tohum, tuzakMi(ms), lat, lon);
    const yerelAnlar = Array.from({ length: 168 }, (_, i) => p0 + i * 3600e3);
    const hourly = { time: yerelAnlar.map(ms => saglayiciDizesi(ms, ofsetSn)) };
    for (const a of SAATLIK_ALANLAR) hourly[a] = yerelAnlar.map(ms => deger(ms)[a]);
    const daily = { time: gunler, sunrise: [], sunset: [] };
    gunler.forEach((g, d) => {
      const t = gunlukTopla(Array.from({ length: 24 }, (_, i) => deger(p0 + d * 86400e3 + i * 3600e3)), param);
      for (const [k, v] of Object.entries(t)) (daily[k] = daily[k] || []).push(v);
      const olay = gunesOlaylari(g, tz, lat, lon);
      daily.sunrise.push(saglayiciDizesi(olay.sunrise, ofsetSn));
      daily.sunset.push(saglayiciDizesi(olay.sunset, ofsetSn));
    });
    const yerel = { latitude: lat, longitude: lon, timezone: tz, utc_offset_seconds: ofsetSn, elevation: 10, hourly, daily };
    if (param === 'best_match') {
      const c = deger(Math.floor(istekMs / 900e3) * 900e3);
      yerel.current = { time: saglayiciDizesi(Math.floor(istekMs / 900e3) * 900e3, ofsetSn), interval: 900,
        cloud_cover: c.cloud_cover, cloud_cover_low: c.cloud_cover_low, cloud_cover_mid: c.cloud_cover_mid,
        cloud_cover_high: c.cloud_cover_high, precipitation: 0, rain: 0, showers: 0, snowfall: 0, weather_code: 2 };
    }
    const u0 = Date.UTC(new Date(istekMs).getUTCFullYear(), new Date(istekMs).getUTCMonth(), new Date(istekMs).getUTCDate() - 1);
    const utcAnlar = Array.from({ length: 240 }, (_, i) => u0 + i * 3600e3);
    const uh = { time: utcAnlar.map(ms => ms / 1000) };
    for (const a of SAATLIK_ALANLAR) uh[a] = utcAnlar.map(ms => deger(ms)[a]);
    yanitlar[param] = { yerel, utc: { latitude: lat, longitude: lon, timezone: 'GMT', utc_offset_seconds: 0, hourly: uh } };
    saatKaynak[param] = deger;
  }
  return { ad, tz, lat, lon, istekMs, acilisMs, ofsetSn, gunler, yanitlar, saatKaynak };
}
function gercekAucklandSenaryosu() {
  const j = JSON.parse(fs.readFileSync(GERCEK_AUCKLAND, 'utf8'));
  const yanitlar = {}, saatKaynak = {};
  for (const [, param] of MODELLER) {
    const m = j.modeller[param];
    yanitlar[param] = { yerel: m.yerel, utc: m.utc };
    const idx = new Map(m.utc.hourly.time.map((s, i) => [s * 1000, i]));
    saatKaynak[param] = ms => {
      const i = idx.get(ms); if (i === undefined) return null;
      return Object.fromEntries(Object.keys(m.utc.hourly).filter(k => k !== 'time').map(k => [k, m.utc.hourly[k][i]]));
    };
  }
  const ofsetSn = j.modeller.best_match.yerel.utc_offset_seconds;
  const gunler = j.modeller.best_match.yerel.daily.time;
  const istekMs = Date.UTC(...gunler[0].split('-').map((x, i) => i === 1 ? +x - 1 : +x)) - ofsetSn * 1000 + 12 * 3600e3;
  return { ad: 'auckland-gercek-4model', tz: j.tz, lat: j.lat, lon: j.lon, istekMs, ofsetSn, gunler, yanitlar, saatKaynak, gercek: true };
}

/* ── Beklenen gunluk degerler (B): her gercek yerel gun icin bagimsiz ── */
const GUNLUK_ALANLAR = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum', 'precipitation_probability_max',
  'wind_speed_10m_max', 'wind_gusts_10m_max', 'wind_direction_10m_dominant', 'snowfall_sum'];
function beklenenGunluk(sc, param) {
  const { tz, ofsetSn, gunler } = sc;
  const saglayici = sc.yanitlar[param].yerel.daily;
  const deger = sc.saatKaynak[param];
  const pencere = new Set(gunler);
  const mevcut = ms => pencere.has(parcala(ms, tz).gun) && deger(ms) !== null;   // onarilmis saatlik eksen
  return gunler.map((g, d) => {
    const tBas = yerelToMs(`${g}T00:00`, tz), tBit = yerelToMs(`${gunEkle(g, 1)}T00:00`, tz);
    const pBas = Date.UTC(...g.split('-').map((x, i) => i === 1 ? +x - 1 : +x)) - ofsetSn * 1000, pBit = pBas + 86400e3;
    const saatSayisi = (tBit - tBas) / 3600e3;
    const hizali = tBas === pBas && tBit === pBit;
    const sonuc = { g, saatSayisi, hizali, degerler: {} };
    if (hizali) { for (const a of GUNLUK_ALANLAR) sonuc.degerler[a] = saglayici[a]?.[d] ?? null; return sonuc; }
    const gercek = []; for (let t = tBas; t < tBit; t += 3600e3) gercek.push(t);
    const saatler = gercek.map(deger);
    const giren = gercek.filter(t => t < pBas || t >= pBit);
    const cikan = []; for (let t = pBas; t < pBit; t += 3600e3) if (t < tBas || t >= tBit) cikan.push(t);
    const al = ad => saatler.map(s => s?.[ad]).filter(x => x !== null && x !== undefined);
    const enb = ad => { const a = al(ad); return a.length ? Math.max(...a) : null; };
    const enk = ad => { const a = al(ad); return a.length ? Math.min(...a) : null; };
    const toplam = (ad, alan) => {
      const tumu = al(ad); const dogrudan = tumu.length === saatler.length ? r2(tumu.reduce((a, b) => a + b, 0)) : null;
      const p = saglayici[alan]?.[d];
      const sinirVar = [...giren, ...cikan].every(t => mevcut(t) && deger(t)?.[ad] != null);
      if (p !== null && p !== undefined && sinirVar) {
        return Math.max(0, r2(p + giren.reduce((a, t) => a + deger(t)[ad], 0) - cikan.reduce((a, t) => a + deger(t)[ad], 0)));
      }
      return dogrudan;
    };
    sonuc.degerler = {
      weather_code: enb('weather_code'), temperature_2m_max: enb('temperature_2m'), temperature_2m_min: enk('temperature_2m'),
      precipitation_sum: toplam('precipitation', 'precipitation_sum'), precipitation_probability_max: enb('precipitation_probability'),
      wind_speed_10m_max: enb('wind_speed_10m'), wind_gusts_10m_max: enb('wind_gusts_10m'),
      wind_direction_10m_dominant: vektorYon(saatler.map(s => ({ hiz: s?.wind_speed_10m, yon: s?.wind_direction_10m }))),
      snowfall_sum: toplam('snowfall', 'snowfall_sum')
    };
    return sonuc;
  });
}
/* Ensemble genel profil agirliklari (index.html ensembleWeights: tum ufuklarda 40/20/30). */
const ENS_AGIRLIK = { ecmwf_ifs025: 40, gfs_seamless: 20, icon_seamless: 30 };
function agirlikliMedyan(girdiler) {
  const g = girdiler.filter(x => x.v !== null && x.v !== undefined).sort((a, b) => a.v - b.v);
  const top = g.reduce((a, x) => a + x.w, 0); let t = 0;
  for (const x of g) { t += x.w / top; if (t >= 0.5) return x.v; }
  return g.length ? g[g.length - 1].v : null;
}
function agirlikliOrt(girdiler) {
  const g = girdiler.filter(x => x.v !== null && x.v !== undefined);
  const top = g.reduce((a, x) => a + x.w, 0);
  return top ? g.reduce((a, x) => a + x.v * x.w, 0) / top : null;
}

let kontrol = 0;
const hatalar = [];
function dogrula(kosul, mesaj) { kontrol++; if (!kosul) hatalar.push(mesaj); return kosul; }
const esit = (a, b, tol = 1e-6) => (a === null && b === null) || (a !== null && b !== null && a !== undefined && b !== undefined && Math.abs(a - b) <= tol);

/* ── Sayfa ici calisticilar (fonksiyon govdesi sayfada calisir) ── */
function sayfaSahteSaat(ms0) {
  const Gercek = window.__GH_GERCEK_DATE || (window.__GH_GERCEK_DATE = Date);
  const bas = Gercek.now();
  class Sahte extends Gercek {
    constructor(...a) { if (a.length) super(...a); else super(ms0 + (Gercek.now() - bas)); }
    static now() { return ms0 + (Gercek.now() - bas); }
    static [Symbol.hasInstance](x) { return x instanceof Gercek; }
  }
  window.Date = Sahte;
}
function sayfaSaglayici(fx, bekletilsin) {
  const orjinal = window.__GH_GERCEK_FETCH || (window.__GH_GERCEK_FETCH = window.fetch);
  window.__ghBekleyen = [];
  window.__ghAgAcik = !bekletilsin;
  window.fetch = async (url, secenek) => {
    const u = String(url);
    const bizim = u.includes('latitude=' + fx.lat + '&');
    if (bizim && u.includes('api.open-meteo.com/v1/forecast')) {
      const param = decodeURIComponent((u.match(/[?&]models=([^&]+)/) || [])[1] || '');
      const govde = fx.yanitlar[param] && fx.yanitlar[param][u.includes('timezone=GMT') ? 'utc' : 'yerel'];
      const yanit = () => govde ? new Response(JSON.stringify(govde), { status: 200, headers: { 'content-type': 'application/json' } })
        : new Response('{}', { status: 404 });
      if (window.__ghAgAcik === true) return yanit();
      if (window.__ghAgAcik === 'yok') throw new TypeError('test: ag yok');
      return new Promise((coz, ret) => {
        window.__ghBekleyen.push({ coz: () => coz(yanit()), ret: () => ret(new TypeError('test: ag yok')) });
        if (secenek && secenek.signal) secenek.signal.addEventListener('abort', () => ret(new DOMException('iptal', 'AbortError')), { once: true });
      });
    }
    if (bizim) throw new TypeError('test: kapsam disi saglayici');
    return orjinal(url, secenek);
  };
}
function sayfaGeriAl() {
  if (window.__GH_GERCEK_DATE) window.Date = window.__GH_GERCEK_DATE;
  if (window.__GH_GERCEK_FETCH) window.fetch = window.__GH_GERCEK_FETCH;
  if (window.__GH_GERCEK_ENS) window.buildWeightedEnsemble = window.__GH_GERCEK_ENS;
}

/* B: her model fetchModel hattindan gecer; gunluk diziler + ensemble gunlugu doner. */
async function sayfaB(fx) {
  sayfaSahteSaat(fx.istekMs);
  sayfaSaglayici(fx, false);
  try {
    const sonuclar = [];
    for (const src of modelSources) sonuclar.push(await fetchModel(src, fx.lat, fx.lon));
    setActiveLocationTimeZone(fx.tz);
    const modeller = {};
    for (const r of sonuclar) modeller[r.source.modelParam] = { daily: r.data.daily, saatMs: r.data.hourly.time.map(t => safeTimeMs(t)) };
    const ens = buildWeightedEnsemble(sonuclar.map(r => modelSnapshotForActiveLocation(r)), null);
    return { modeller, ensDaily: ens && ens.data ? ens.data.daily : null };
  } finally { sayfaGeriAl(); }
}

/* A: v10.8.47 onbellegi kur (v10.8.47 fetchModel kopyasi) -> acilis -> ag bekletilir -> ag acilir/yok. */
async function sayfaA(fx) {
  const uyu = ms => new Promise(r => setTimeout(r, ms));
  const kayit = { gozlenen: [], faz1: null, faz2: null };
  try {
    sayfaSahteSaat(fx.istekMs);
    sayfaSaglayici(fx, false);
    const sonuclar = [];
    for (const src of modelSources) {
      let data = await (await fetch(buildModelUrl(src, fx.lat, fx.lon))).json();
      data = await repairHourlyTimelineForDst(src, fx.lat, fx.lon, data);
      if (hasUsefulHourly(data)) sonuclar.push({ source: src, data, available: true });
    }
    setActiveLocationTimeZone(fx.tz);
    const successful = sonuclar.map(r => modelSnapshotForActiveLocation(r));
    const best = successful.find(r => r.source.key === 'best') || successful[0];
    const ensemble = buildWeightedEnsemble(successful, null);
    const onbellek = {
      lat: fx.lat, lon: fx.lon, settled: successful.map(v => ({ status: 'fulfilled', value: v })), successful, ensemble, best,
      activeCurrent: (ensemble && ensemble.current) || best, activeData: (ensemble && ensemble.data) || best.data,
      aqData: null, gdacsData: null, timestamp: Date.now(),
      ...(fx.ad === "A-istanbul" ? { meteorologySchema: 1 } : {})
    };
    const anahtar = 'weather_cache_v10738_' + locationCoordKey(fx.lat, fx.lon);
    localStorage.setItem(anahtar, JSON.stringify(onbellek));
    kayit.onbellekBayt = localStorage.getItem(anahtar).length;

    // Acilis: 7 dk sonra, ag bekletiliyor
    sayfaSahteSaat(fx.acilisMs);
    sayfaSaglayici(fx, true);
    window.__GH_GERCEK_ENS = window.__GH_GERCEK_ENS || window.buildWeightedEnsemble;
    let ensSayac = 0;
    window.buildWeightedEnsemble = (...a) => { ensSayac++; return window.__GH_GERCEK_ENS(...a); };
    const el = document.getElementById('sunriseTime');
    el.textContent = 'NOBETCI';
    const gozlemci = new MutationObserver(() => kayit.gozlenen.push(el.textContent.trim()));
    gozlemci.observe(el, { childList: true, characterData: true, subtree: true });
    const is = getWeather(fx.lat, fx.lon, fx.ad, { selectionMode: 'manual' }).catch(e => ({ hata: String(e && e.message || e) }));
    // Deterministic duplicate: it cannot clear the accepted cache render.
    if (fx.ad === 'A-newyork' || fx.ad === 'A-losangeles') {
      const onceki = latestWeatherRequestId;
      const sonuc = await ghVeriGetirUcDeneme(fx.lat, fx.lon, fx.ad,
        { selectionMode: 'manual' }, { sebep: 'dst-duplicate', oncelikli: true, denemeSayisi: 1, sebebiGoster: false });
      kayit.cakisma = { onceki, sonraki: latestWeatherRequestId, sonuc };
    }
    await uyu(1800);
    const anlik = () => {
      const s = lastWeatherRenderSnapshot && lastWeatherRenderSnapshot.cache;
      const d = s && s.activeData;
      if (!d) return null;
      return {
        koord: locationCoordKey(s.lat, s.lon), kaynak: (typeof ghSonCekimSonucu !== 'undefined' && ghSonCekimSonucu) ? ghSonCekimSonucu.kaynak : null,
        tz: activeLocationTimeZone, gunes: d.daily.time.map(g => { const x = daySunInfo(d, g); return [g, x.sunrise.getTime(), x.sunset.getTime(), x.fallback]; }),
        daily: d.daily, saatMs: d.hourly.time.map(t => safeTimeMs(t)),
        dilim: buildDailySegments(d).flatMap(k => k.segments.filter(x => x.available).map(x => [k.dayKey, x.key, safeTimeMs(x.time), safeTimeMs(x.sonSaat)])),
        ekran: el.textContent.trim(), ensSayac
      };
    };
    kayit.faz1 = anlik();
    if (fx.agYok) { window.__ghAgAcik = 'yok'; window.__ghBekleyen.forEach(b => b.ret()); }
    else { window.__ghAgAcik = true; window.__ghBekleyen.forEach(b => b.coz()); }
    const son = await Promise.race([is, uyu(20000).then(() => ({ hata: 'zaman asimi' }))]);
    await uyu(1500);
    kayit.getWeather = son || null;
    kayit.faz2 = anlik();
    gozlemci.disconnect();
    return kayit;
  } finally { sayfaGeriAl(); }
}
const sayfadaKos = (fn, fx) => `(${fn.toString()})(${JSON.stringify(fx)})`;
const YARDIMCILAR = [sayfaSahteSaat, sayfaSaglayici, sayfaGeriAl].map(f => f.toString()).join('\n');

(async () => {
  let s = null;
  const kapat = async kod => { try { if (s) await s.kapat(); } catch {} process.exit(kod); };
  process.on('SIGINT', () => kapat(130));
  process.on('SIGTERM', () => kapat(143));
  const tablo = [];
  try {
    const yil = 2026;
    const gecis = tz => gecisBul(tz, Date.UTC(yil, 8, 1), Date.UTC(yil, 10, 30));
    const B = [
      { ad: 'auckland-26-29eyl', tz: 'Pacific/Auckland', lat: -36.8485, lon: 174.7633, istekMs: yerelToMs('2026-09-26T09:00', 'Pacific/Auckland') },
      { ad: 'berlin-sonbahar', tz: 'Europe/Berlin', lat: 53.0793, lon: 8.8017, istekMs: yerelToMs('2026-10-22T12:00', 'Europe/Berlin') },
      { ad: 'newyork-sonbahar', tz: 'America/New_York', lat: 40.7128, lon: -74.006, istekMs: yerelToMs('2026-10-29T12:00', 'America/New_York') },
      { ad: 'losangeles-sonbahar', tz: 'America/Los_Angeles', lat: 34.0522, lon: -118.2437, istekMs: yerelToMs('2026-10-29T12:00', 'America/Los_Angeles') },
      { ad: 'istanbul', tz: 'Europe/Istanbul', lat: 40.3522, lon: 27.9767, istekMs: yerelToMs('2026-09-25T12:00', 'Europe/Istanbul') },
      { ad: 'tokyo', tz: 'Asia/Tokyo', lat: 35.6762, lon: 139.6503, istekMs: yerelToMs('2026-09-25T12:00', 'Asia/Tokyo') },
      { ad: 'kolkata', tz: 'Asia/Kolkata', lat: 28.6139, lon: 77.209, istekMs: yerelToMs('2026-09-25T12:00', 'Asia/Kolkata') },
      { ad: 'kiritimati', tz: 'Pacific/Kiritimati', lat: 1.8721, lon: -157.4278, istekMs: yerelToMs('2026-09-25T12:00', 'Pacific/Kiritimati') }
    ].map(senaryoUret);
    B.push(gercekAucklandSenaryosu());
    // A: kayit gecisten 2 dk once, acilis 5 dk sonra (ayni yerel gun, onbellek omru 10 dk icinde)
    const aSen = (ad, tz, lat, lon) => { const T = gecis(tz); return senaryoUret({ ad, tz, lat, lon, istekMs: T - 2 * 60e3, acilisMs: T + 5 * 60e3 }); };
    const A = [
      aSen('A-auckland', 'Pacific/Auckland', -36.8485, 174.7633),
      aSen('A-berlin', 'Europe/Berlin', 53.0793, 8.8017),
      aSen('A-newyork', 'America/New_York', 40.7128, -74.006),
      aSen('A-losangeles', 'America/Los_Angeles', 34.0522, -118.2437),
      senaryoUret({ ad: 'A-istanbul', tz: 'Europe/Istanbul', lat: 40.3522, lon: 27.9767, istekMs: yerelToMs('2026-09-25T09:00', 'Europe/Istanbul'), acilisMs: yerelToMs('2026-09-25T09:07', 'Europe/Istanbul') })
    ];
    const agYok = senaryoUret({ ad: 'A-auckland-ag-yok', tz: 'Pacific/Auckland', lat: -36.8485, lon: 174.7633, istekMs: gecis('Pacific/Auckland') - 2 * 60e3, acilisMs: gecis('Pacific/Auckland') + 5 * 60e3 });
    agYok.agYok = true;
    A.push(agYok);

    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    const surum = await s.ev(`(document.getElementById('ghVersionLine')||{}).textContent||''`);
    console.log(`Hedef: ${s.url} · sürüm satırı "${String(surum).trim()}"`);
    await bekle(3000);
    await s.ev(YARDIMCILAR + '; window.__ghYardimci = true; 1');

    /* ── B ── */
    console.log('\nB) GÜNLÜK TOPLAMLAR (model başına fetchModel + ensemble)');
    for (const sc of B) {
      const fx = { ad: sc.ad, tz: sc.tz, lat: sc.lat, lon: sc.lon, istekMs: sc.istekMs, yanitlar: sc.yanitlar };
      const r = await s.ev(YARDIMCILAR + '\n' + sayfadaKos(sayfaB, fx));
      if (!r || r.__hata) { dogrula(false, `${sc.ad}: sayfa hatasi ${r && r.__hata}`); continue; }
      let hizaliGun = 0, kaymisGun = 0, hata0 = hatalar.length;
      const beklenenModel = {};
      for (const [, param] of MODELLER) {
        const bek = beklenenGunluk(sc, param);
        beklenenModel[param] = bek;
        const app = r.modeller[param].daily;
        // Saat sayisi: her yerel gun 23/24/25, onarilmis eksende eksik/mukerrer yok
        const sayim = {}; r.modeller[param].saatMs.forEach(ms => { const g = parcala(ms, sc.tz).gun; sayim[g] = (sayim[g] || 0) + 1; });
        bek.forEach((b, d) => {
          if (param === 'best_match') b.hizali ? hizaliGun++ : kaymisGun++;
          dogrula(sayim[b.g] === b.saatSayisi, `${sc.ad} ${param} ${b.g}: saatlik eksende ${sayim[b.g]} saat, gercek yerel gun ${b.saatSayisi}`);
          for (const a of GUNLUK_ALANLAR) {
            const beklenen = b.degerler[a], gercek = app[a]?.[d] ?? null;
            const tol = a.endsWith('_sum') ? 0.005 : (a === 'wind_direction_10m_dominant' ? 1 : 1e-6);
            if (b.hizali) dogrula(gercek === beklenen, `${sc.ad} ${param} ${b.g} ${a}: hizali gunde saglayici degeri degismis (${beklenen} -> ${gercek})`);
            else dogrula(esit(Number(gercek), beklenen, tol), `${sc.ad} ${param} ${b.g} (${b.saatSayisi} sa) ${a}: app ${gercek} / beklenen ${beklenen}`);
          }
        });
      }
      // Ensemble: maks/min agirlikli medyan, yagis agirlikli ortalama (Core 3, 40/20/30)
      if (dogrula(!!r.ensDaily, `${sc.ad}: ensemble kurulamadi`)) {
        sc.gunler.forEach((g, d) => {
          const girdi = alan => Object.entries(ENS_AGIRLIK).map(([p, w]) => ({ v: beklenenModel[p][d].degerler[alan], w }));
          dogrula(esit(r.ensDaily.temperature_2m_max[d], agirlikliMedyan(girdi('temperature_2m_max'))), `${sc.ad} ensemble ${g} maks: ${r.ensDaily.temperature_2m_max[d]} / ${agirlikliMedyan(girdi('temperature_2m_max'))}`);
          dogrula(esit(r.ensDaily.temperature_2m_min[d], agirlikliMedyan(girdi('temperature_2m_min'))), `${sc.ad} ensemble ${g} min: ${r.ensDaily.temperature_2m_min[d]} / ${agirlikliMedyan(girdi('temperature_2m_min'))}`);
          const yo = agirlikliOrt(girdi('precipitation_sum'));
          dogrula(esit(r.ensDaily.precipitation_sum[d], Number((yo ?? 0).toFixed(2)), 0.005), `${sc.ad} ensemble ${g} yagis: ${r.ensDaily.precipitation_sum[d]} / ${Number((yo ?? 0).toFixed(2))}`);
        });
      }
      const uzun = beklenenModel.best_match.filter(b => b.saatSayisi !== 24).map(b => `${b.g.slice(5)}=${b.saatSayisi}sa`).join(',') || 'hepsi 24';
      tablo.push(`  ${sc.ad.padEnd(24)} ${sc.tz.padEnd(20)} hizalı ${hizaliGun} · kaymış ${kaymisGun} gün · ${uzun} · ${hatalar.length === hata0 ? '✓' : '✗ ' + (hatalar.length - hata0)}`);
    }
    console.log(tablo.splice(0).join('\n'));

    /* ── A ── */
    console.log('\nA) ESKİ (v10.8.47) AÇILIŞ ÖNBELLEĞİ → açılış, ağ bekletilir, sonra ağ açılır / yok');
    for (const sc of A) {
      const fx = { ad: sc.ad, tz: sc.tz, lat: sc.lat, lon: sc.lon, istekMs: sc.istekMs, acilisMs: sc.acilisMs, agYok: !!sc.agYok, yanitlar: sc.yanitlar };
      const r = await s.ev(YARDIMCILAR + '\n' + sayfadaKos(sayfaA, fx));
      if (!r || r.__hata) { dogrula(false, `${sc.ad}: sayfa hatasi ${r && r.__hata}`); continue; }
      const hata0 = hatalar.length;
      const bugun = parcala(sc.acilisMs, sc.tz).gun;
      const bi = sc.gunler.indexOf(bugun);
      const dogruSr = g => dakikaTaban(gunesOlaylari(g, sc.tz, sc.lat, sc.lon).sunrise), dogruSs = g => dakikaTaban(gunesOlaylari(g, sc.tz, sc.lat, sc.lon).sunset);
      const dogru = parcala(dogruSr(bugun), sc.tz).saat;
      const yanlis = sc.yanitlar.best_match.yerel.daily.sunrise[bi].slice(11, 16);   // v10.8.47 bu diziyi IANA ile okuyordu
      const f1 = r.faz1, f2 = r.faz2;
      if (sc.ad === 'A-newyork' || sc.ad === 'A-losangeles') {
        dogrula(r.cakisma && r.cakisma.sonraki === r.cakisma.onceki,
          `${sc.ad}: duplicate request advanced the accepted request id`);
        dogrula(r.cakisma && !['basarili', 'onbellek'].includes(r.cakisma.sonuc),
          `${sc.ad}: duplicate request claimed another request render`);
      }
      dogrula(bi >= 0, `${sc.ad}: bugun ${bugun} pencerede yok`);
      if (dogrula(!!f1 && f1.koord === `${sc.lat.toFixed(4)}_${sc.lon.toFixed(4)}` && f1.kaynak === 'onbellek', `${sc.ad}: faz 1 onbellek cizimi olmadi (${f1 && f1.kaynak})`)) {
        f1.gunes.forEach(([g, sr, ss]) => dogrula(sr === dogruSr(g) && ss === dogruSs(g),
          `${sc.ad} faz1 ${g} gunes: ${parcala(sr, sc.tz).saat}/${parcala(ss, sc.tz).saat} / dogru ${parcala(dogruSr(g), sc.tz).saat}/${parcala(dogruSs(g), sc.tz).saat}`));
        // Dilim pencereleri gercek gunes saatine gore
        for (const [g, k, ilk, son] of f1.dilim) {
          if (!sc.gunler.includes(g)) continue;
          const sr = dogruSr(g), ss = dogruSs(g), D = ss - sr;
          const sinir = { morning: [sr, sr + D * 0.34], noon: [sr + D * 0.34, sr + D * 0.68], evening: [sr + D * 0.68, ss] }[k];
          if (!sinir) continue;
          dogrula(ilk >= sinir[0] && son < sinir[1], `${sc.ad} faz1 ${g} ${k}: ${parcala(ilk, sc.tz).saat}-${parcala(son, sc.tz).saat} gercek pencere disinda`);
        }
        dogrula(sc.ad === 'A-istanbul' ? f1.ensSayac === 0 : f1.ensSayac >= 1,
          `${sc.ad}: onbellek acilisinda ensemble yeniden kurulumu ${f1.ensSayac} (guncel semali DSTsiz 0, eski kayit >=1 beklenir)`);
      }
      const gorulen = r.gozlenen.filter(x => x !== 'NOBETCI');
      if (yanlis !== dogru) dogrula(!gorulen.includes(yanlis), `${sc.ad}: YANLIS gunes dogusu ${yanlis} ekranda goruldu (${gorulen.join(' > ')})`);
      dogrula(gorulen.every(x => x === dogru || /^--/.test(x)), `${sc.ad}: ekranda beklenmeyen deger (${gorulen.join(' > ')}), dogru ${dogru}`);
      if (dogrula(!!f2, `${sc.ad}: faz 2 anlik goruntu yok`)) {
        dogrula(f2.ekran === dogru, `${sc.ad}: ${sc.agYok ? 'ag yokken' : 'ag sonrasi'} ekranda ${f2.ekran}, dogru ${dogru}`);
        if (!sc.agYok) {
          dogrula(f2.kaynak !== 'onbellek', `${sc.ad}: faz 2 ag cizimi olmadi (${f2.kaynak}; getWeather ${JSON.stringify(r.getWeather)})`);
          // Onbellekten kurulan gunluk = agdan kurulan gunluk (ayni sozlesme)
          for (const a of [...GUNLUK_ALANLAR, 'sunrise', 'sunset']) {
            dogrula(JSON.stringify(f1 && f1.daily[a]) === JSON.stringify(f2.daily[a]), `${sc.ad} ${a}: onbellek ${JSON.stringify(f1 && f1.daily[a])} / ag ${JSON.stringify(f2.daily[a])}`);
          }
        }
      }
      tablo.push(`  ${sc.ad.padEnd(20)} ${sc.tz.padEnd(20)} bugün ${bugun} · doğru ${dogru} · v10.8.47 dizesi ${yanlis} · ekranda: ${gorulen.join(' > ') || '(değişmedi)'} · ensemble yeniden ${f1 ? f1.ensSayac : '?'} · ${hatalar.length === hata0 ? '✓' : '✗ ' + (hatalar.length - hata0)}`);
    }
    console.log(tablo.join('\n'));
    const sayfaHatalari = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal/i.test(h));
    dogrula(sayfaHatalari.length === 0, `sayfa istisnalari: ${sayfaHatalari.slice(0, 3).join(' | ')}`);
  } catch (e) {
    hatalar.push('KOSU HATASI: ' + (e && e.stack || e));
  }
  if (hatalar.length) {
    console.log(`\nDST GÜNLÜK/ÖNBELLEK KAPISI: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 45).forEach(h => console.log('  ✗ ' + h));
    if (hatalar.length > 45) console.log(`  ... (+${hatalar.length - 45})`);
    return kapat(1);
  }
  console.log(`\nDST GÜNLÜK/ÖNBELLEK KAPISI: GEÇTİ — ${kontrol}/${kontrol} kontrol`);
  return kapat(0);
})();
