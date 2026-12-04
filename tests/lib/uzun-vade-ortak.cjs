/**
 * v10.8.49 — 8–15 günlük (Core 2) testlerinin ortak altyapısı.
 *
 * - Zaman yardımcıları YALNIZ Intl (IANA) kullanır; sabit ofset ve "gün 24 saattir"
 *   varsayımı yoktur.
 * - Sağlayıcı yanıtı, 9 gerçek Open-Meteo yanıtıyla birebir doğrulanan kodlama
 *   kuralıyla üretilir (tests/fixtures/open-meteo-dst/): bütün yerel dizeler
 *   yanıtın `utc_offset_seconds` değeriyle yazılır. Güneş olayları SunCalc'tan,
 *   olayın yerel tarihi Intl ile doğrulanarak alınır.
 * - Günlük toplamlar sağlayıcının ölçülen yöntemiyle (o sabit ofsetli günün
 *   00:00–23:00 saatleri) kurulur; uygulamanın DST hizalaması bunları gerçek
 *   yerel güne taşır.
 * - Sayfa içi yardımcılar (fetch sahtesi, sahte saat) fonksiyon metni olarak
 *   sayfaya gönderilir; sayfadaki uygulama kodu olduğu gibi çalışır.
 */
'use strict';
const SunCalc = require('../../suncalc.js');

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
  if (!m) throw new Error('yerel dize: ' + dize);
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
const r1 = x => Math.round(x * 10) / 10;
function gunesOlaylari(g, tz, lat, lon) {
  const oglen = yerelToMs(`${g}T12:00`, tz);
  const bul = ad => {
    for (const k of [0, -1, 1]) {
      const t = SunCalc.getTimes(new Date(oglen + k * 86400e3), lat, lon)[ad];
      if (t && Number.isFinite(t.getTime()) && parcala(t.getTime(), tz).gun === g) return t.getTime();
    }
    throw new Error(`gunes olayi yok: ${ad} ${g} ${tz}`);
  };
  return { sunrise: bul('sunrise'), sunset: bul('sunset') };
}
function gecisBul(tz, basMs, bitMs) {
  for (let t = basMs; t < bitMs; t += 3600e3) {
    if (ofsetMs(t, tz) !== ofsetMs(t + 3600e3, tz)) {
      for (let d = t; d <= t + 3600e3; d += 60e3) if (ofsetMs(d, tz) !== ofsetMs(t, tz)) return d;
    }
  }
  return null;
}
/* Gerçek yerel günün saatleri: gece yarısından ertesi gece yarısına (23/24/25). */
function yerelGunSaatleri(g, tz) {
  const bas = yerelToMs(`${g}T00:00`, tz), bit = yerelToMs(`${gunEkle(g, 1)}T00:00`, tz);
  const s = []; for (let t = bas; t < bit; t += 3600e3) s.push(t);
  return s;
}
const GUNLER_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
function haftaGunu(g, dil = 'tr') {
  const [y, m, d] = g.split('-').map(Number);
  const loc = { tr: 'tr-TR', en: 'en-US', de: 'de-DE' }[dil];
  return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

const SAATLIK = ['temperature_2m', 'apparent_temperature', 'precipitation', 'rain', 'showers', 'snowfall', 'precipitation_probability',
  'weather_code', 'is_day', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'uv_index', 'uv_index_clear_sky',
  'relative_humidity_2m', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'dew_point_2m', 'pressure_msl', 'snow_depth',
  'visibility', 'cape'];
/* Temel saatlik değer: yağışsız, az bulutlu, sakin. Senaryo fonksiyonu üzerine yazar. */
function temelDeger(ms, lat, lon, tohum = 0) {
  const h = Math.round(ms / 3600e3);
  const gunduz = SunCalc.getPosition(new Date(ms), lat, lon).altitude > 0 ? 1 : 0;
  const sicaklik = r1(14 + 5 * Math.sin((h % 24) / 24 * 2 * Math.PI) + tohum * 0);
  return {
    temperature_2m: sicaklik, apparent_temperature: r1(sicaklik - 1), precipitation: 0, rain: 0, showers: 0, snowfall: 0,
    precipitation_probability: 5, weather_code: 1, is_day: gunduz, cloud_cover: 10, cloud_cover_low: 5, cloud_cover_mid: 5,
    cloud_cover_high: 5, uv_index: gunduz ? 3 : 0, uv_index_clear_sky: gunduz ? 3.5 : 0, relative_humidity_2m: 60,
    wind_speed_10m: 10, wind_direction_10m: 180, wind_gusts_10m: 20, dew_point_2m: r1(sicaklik - 6), pressure_msl: 1015,
    snow_depth: 0, visibility: 24000, cape: 50
  };
}
function vektorYon(saatler) {
  let u = 0, v = 0, n = 0;
  for (const s of saatler) {
    if (s.wind_speed_10m == null || s.wind_direction_10m == null) continue;
    u += s.wind_speed_10m * Math.sin(s.wind_direction_10m * Math.PI / 180); v += s.wind_speed_10m * Math.cos(s.wind_direction_10m * Math.PI / 180); n++;
  }
  if (!n) return null;
  let a = Math.atan2(u, v) * 180 / Math.PI; if (a < 0) a += 360;
  return Math.round(a) % 360;
}
function saglayiciGunluk(saatler) {
  const al = ad => saatler.map(s => s[ad]).filter(x => x !== null && x !== undefined);
  const enb = ad => { const a = al(ad); return a.length ? Math.max(...a) : null; };
  const enk = ad => { const a = al(ad); return a.length ? Math.min(...a) : null; };
  const top = ad => { const a = al(ad); return a.length === saatler.length ? r1(a.reduce((x, y) => x + y, 0)) : null; };
  const tam = al('temperature_2m').length === saatler.length;
  return {
    weather_code: tam ? enb('weather_code') : null, temperature_2m_max: tam ? enb('temperature_2m') : null,
    temperature_2m_min: tam ? enk('temperature_2m') : null, precipitation_sum: tam ? top('precipitation') : null,
    precipitation_probability_max: tam ? enb('precipitation_probability') : null, wind_speed_10m_max: tam ? enb('wind_speed_10m') : null,
    wind_gusts_10m_max: tam ? enb('wind_gusts_10m') : null, wind_direction_10m_dominant: tam ? vektorYon(saatler) : null,
    snowfall_sum: tam ? top('snowfall') : null
  };
}
/**
 * Bir model için sağlayıcı yanıtı üretir.
 *  deger(ms) -> saatlik değer nesnesi (null ise o saat sağlayıcıda yok: tüm alanlar null)
 *  gunSayisi: forecast_days (yerel yanıt), utc yanıtı past_days=1 & forecast_days=gunSayisi+2 (en çok 16)
 */
function modelYaniti({ tz, lat, lon, istekMs, modelParam, gunSayisi, deger }) {
  const ofsetSn = ofsetMs(istekMs, tz) / 1000;
  const ilkGun = parcala(istekMs, tz).gun;
  const gunler = Array.from({ length: gunSayisi }, (_, k) => gunEkle(ilkGun, k));
  const [y, m, d] = ilkGun.split('-').map(Number);
  const p0 = Date.UTC(y, m - 1, d) - ofsetSn * 1000;
  const bos = Object.fromEntries(SAATLIK.map(a => [a, null]));
  const al = ms => { const v = deger(ms); return v ? v : bos; };
  const yerelAnlar = Array.from({ length: gunSayisi * 24 }, (_, i) => p0 + i * 3600e3);
  const hourly = { time: yerelAnlar.map(ms => saglayiciDizesi(ms, ofsetSn)) };
  for (const a of SAATLIK) hourly[a] = yerelAnlar.map(ms => al(ms)[a]);
  const daily = { time: gunler, sunrise: [], sunset: [] };
  gunler.forEach((g, di) => {
    const t = saglayiciGunluk(Array.from({ length: 24 }, (_, i) => al(p0 + di * 86400e3 + i * 3600e3)));
    for (const [k, v] of Object.entries(t)) (daily[k] = daily[k] || []).push(v);
    const o = gunesOlaylari(g, tz, lat, lon);
    daily.sunrise.push(saglayiciDizesi(o.sunrise, ofsetSn));
    daily.sunset.push(saglayiciDizesi(o.sunset, ofsetSn));
  });
  const yerel = { latitude: lat, longitude: lon, timezone: tz, utc_offset_seconds: ofsetSn, elevation: 10, hourly, daily };
  if (modelParam === 'best_match') {
    const c = al(Math.floor(istekMs / 900e3) * 900e3);
    yerel.current = { time: saglayiciDizesi(Math.floor(istekMs / 900e3) * 900e3, ofsetSn), interval: 900, cloud_cover: c.cloud_cover,
      cloud_cover_low: c.cloud_cover_low, cloud_cover_mid: c.cloud_cover_mid, cloud_cover_high: c.cloud_cover_high,
      precipitation: 0, rain: 0, showers: 0, snowfall: 0, weather_code: 1 };
  }
  const ist = new Date(istekMs);
  const u0 = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - 1);
  const utcSaat = (1 + Math.min(16, gunSayisi + 2)) * 24;
  const utcAnlar = Array.from({ length: utcSaat }, (_, i) => u0 + i * 3600e3);
  const uh = { time: utcAnlar.map(ms => ms / 1000) };
  for (const a of SAATLIK) uh[a] = utcAnlar.map(ms => al(ms)[a]);
  const utc = { latitude: lat, longitude: lon, timezone: 'GMT', utc_offset_seconds: 0, hourly: uh };
  return { yerel, utc, ofsetSn, gunler };
}

/* ── Sayfa içi yardımcılar (metin olarak gönderilir) ── */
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
/* yanitlar: { "<modelParam>|<gun>": {yerel, utc} }. mod: { "<modelParam>|<gun>": "500" | "asili" } */
function sayfaSaglayici(fx) {
  const orjinal = window.__GH_GERCEK_FETCH || (window.__GH_GERCEK_FETCH = window.fetch);
  window.__ghIstekler = window.__ghIstekler || [];
  window.__ghMod = fx.mod || {};
  window.__ghYanitlar = fx.yanitlar;
  window.fetch = async (url, secenek) => {
    const u = String(url);
    const bizim = u.includes('latitude=' + fx.lat + '&');
    if (bizim && u.includes('api.open-meteo.com/v1/forecast')) {
      const param = decodeURIComponent((u.match(/[?&]models=([^&]+)/) || [])[1] || '');
      const utc = u.includes('timezone=GMT');
      const gunParam = Number((u.match(/[?&]forecast_days=(\d+)/) || [])[1] || 0);
      // UTC onarım isteği forecast_days = gun + 2 (en çok 16) ister; hangi yerel isteğe ait olduğu gün sayısından çözülür.
      const adaylar = Object.keys(window.__ghYanitlar).filter(k => k.startsWith(param + '|'));
      const anahtar = utc
        ? adaylar.find(k => Math.min(16, Number(k.split('|')[1]) + 2) === gunParam) || adaylar[0]
        : `${param}|${gunParam}`;
      window.__ghIstekler.push({ param, gun: gunParam, utc, anahtar, zaman: Date.now() });
      const mod = window.__ghMod[anahtar];
      if (mod === '500') return new Response('{"error":true}', { status: 500 });
      if (mod === 'asili') return new Promise((_, ret) => { if (secenek && secenek.signal) secenek.signal.addEventListener('abort', () => ret(new DOMException('iptal', 'AbortError')), { once: true }); });
      const govde = window.__ghYanitlar[anahtar];
      if (!govde) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify(utc ? govde.utc : govde.yerel), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (bizim) throw new TypeError('test: kapsam disi saglayici');
    return orjinal(url, secenek);
  };
}
function sayfaGeriAl() {
  if (window.__GH_GERCEK_DATE) window.Date = window.__GH_GERCEK_DATE;
  if (window.__GH_GERCEK_FETCH) window.fetch = window.__GH_GERCEK_FETCH;
}
const SAYFA_YARDIMCI = [sayfaSahteSaat, sayfaSaglayici, sayfaGeriAl].map(f => f.toString()).join('\n');

/* Senaryo: Core 3 (4 model × 7 gün) + uzun vade (ECMWF 15, GFS 16) yanıtları.
 * senaryoDeger(param, ms, gunIndeksi) -> değer nesnesi veya null (o saat yok). */
function senaryoKur({ tz, lat, lon, istekMs, senaryoDeger = null }) {
  const ilkGun = parcala(istekMs, tz).gun;
  const gunIndeksi = ms => {
    const g = parcala(ms, tz).gun;
    const [y1, m1, d1] = ilkGun.split('-').map(Number), [y2, m2, d2] = g.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400e3) + 1;   // 1 = bugün (takvim günü farkı)
  };
  const yanitlar = {};
  const kaynak = {};
  const ekle = (param, gun) => {
    const deger = ms => {
      const temel = temelDeger(ms, lat, lon);
      if (!senaryoDeger) return temel;
      return senaryoDeger(param, ms, gunIndeksi(ms), temel);
    };
    yanitlar[`${param}|${gun}`] = modelYaniti({ tz, lat, lon, istekMs, modelParam: param, gunSayisi: gun, deger });
    kaynak[`${param}|${gun}`] = deger;
  };
  for (const p of ['best_match', 'ecmwf_ifs', 'gfs_seamless', 'icon_seamless']) ekle(p, 7);
  ekle('ecmwf_ifs', 15);
  ekle('gfs_seamless', 16);
  return { tz, lat, lon, istekMs, ilkGun, yanitlar, kaynak, gunIndeksi };
}

module.exports = {
  parcala, ofsetMs, yerelToMs, gunEkle, dakikaTaban, saglayiciDizesi, gunesOlaylari, gecisBul, yerelGunSaatleri,
  haftaGunu, GUNLER_TR, temelDeger, modelYaniti, senaryoKur, vektorYon, r1,
  sayfaSahteSaat, sayfaSaglayici, sayfaGeriAl, SAYFA_YARDIMCI, SAATLIK
};
