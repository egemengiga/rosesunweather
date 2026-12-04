/**
 * v10.8.49 — 8–15 GÜNLÜK KART: SAAT DİLİMİ / DST / TARİH SINIRI (gerçek Chromium)
 *
 * Chromium bilerek TZ=America/Los_Angeles ile başlatılır: uygulama tarayıcının saat
 * dilimini değil, konumun IANA dilimini kullanmalı.
 *
 * 8 dilim: Europe/Istanbul, Europe/Berlin (25.10 = 25 sa), America/New_York (01.11 =
 * 25 sa), America/Los_Angeles (01.11 = 25 sa), Pacific/Auckland (27.09 = 23 sa),
 * Asia/Tokyo, Asia/Kolkata (+05:30), Pacific/Kiritimati (+14, tarih UTC'nin önünde).
 * Sahte "şimdi" her dilimde DST geçişi 8–15 penceresine düşecek şekilde seçilir.
 *
 * Her dilimde (beklenenler yalnız Intl ile):
 *  - 1. gün = konumun yerel bugünü; 8. kart = 7. günün ertesi takvim günü; 15. kart = +8.
 *  - Gün adı ve tarih; 1–7 ile 8–15 birleşimi 15 ardışık, tekrarsız gün.
 *  - Core 2 günlük gün doğumu/batımı = gerçek (SunCalc, dakika tabanı).
 *  - Core 2 saatlik eksende her yerel günün saat sayısı 23/24/25 (Intl).
 *  - Sabah/Öğlen/Akşam/Gece: her saat satırı gerçek güneş saatine göre doğru
 *    mantıksal güne/dilime (buildDailySegments, satır sayısı + ortalama indeks).
 *
 * KULLANIM: node tests/long-range-timezone-v10.8.49.test.cjs (GH_HEDEF=<url>)
 */
'use strict';
process.env.TZ = 'America/Los_Angeles';     // tarayıcı süreci bu dilimle açılır
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

const DILIMLER = [
  { ad: 'istanbul', tz: 'Europe/Istanbul', lat: 40.3631, lon: 27.9831, simdi: '2026-09-25T10:00' },
  { ad: 'berlin', tz: 'Europe/Berlin', lat: 52.5211, lon: 13.4051, simdi: '2026-10-17T12:00' },
  { ad: 'newyork', tz: 'America/New_York', lat: 40.7131, lon: -74.0061, simdi: '2026-10-24T12:00' },
  { ad: 'losangeles', tz: 'America/Los_Angeles', lat: 34.0531, lon: -118.2431, simdi: '2026-10-24T12:00' },
  { ad: 'auckland', tz: 'Pacific/Auckland', lat: -36.8481, lon: 174.7631, simdi: '2026-09-19T12:00' },
  { ad: 'tokyo', tz: 'Asia/Tokyo', lat: 35.6771, lon: 139.6511, simdi: '2026-09-25T12:00' },
  { ad: 'kolkata', tz: 'Asia/Kolkata', lat: 28.6141, lon: 77.2091, simdi: '2026-09-25T12:00' },
  { ad: 'kiritimati', tz: 'Pacific/Kiritimati', lat: 1.8731, lon: -157.4271, simdi: '2026-09-26T00:30' }
];

async function sayfaYukleAc(fx) {
  sayfaSahteSaat(fx.simdiMs); sayfaSaglayici(fx);
  try { localStorage.setItem('gh_long_range_open_v1', 'true'); } catch (e) {}
  if (typeof updateLongRangeToggleUI === 'function') updateLongRangeToggleUI(true);
  const anahtar = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  await getWeather(fx.lat, fx.lon, fx.ad, { selectionMode: 'manual' });
  for (let i = 0; i < 300 && hasActiveWeatherRequestForCoord(anahtar); i++) await new Promise(r => setTimeout(r, 100));
  for (let i = 0; i < 200; i++) {
    const d = uzunVadeVerisi();
    if (d && ['hazir','kismi','hata'].includes(d.durum) && document.querySelector('#longRangeForecast [data-lr-gun], #longRangeStatus button')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  const v = uzunVadeVerisi();
  const data = v && v.veri && v.veri.data;
  const core3 = lastWeatherRenderSnapshot.cache.activeData;
  const kartlar = [...document.querySelectorAll('#longRangeForecast [data-lr-gun]')].map(k => ({
    gun: k.dataset.lrGun, sira: Number(k.dataset.lrSira), ad: (k.querySelector('[data-lr-ad]') || {}).textContent?.trim(),
    tarih: (k.querySelector('[data-lr-tarih]') || {}).textContent?.trim()
  }));
  const core3Kartlar = [...document.querySelectorAll('#dailyForecast > div')].length;
  const dilim = data ? buildDailySegments(data).flatMap(g => g.segments.filter(x => x.available).map(x => ({
    gun: g.dayKey, anahtar: x.key, ilk: safeTimeMs(x.time), son: safeTimeMs(x.sonSaat), adet: x.precipSum, ortIdx: x.avgTemp }))) : [];
  return {
    tz: activeLocationTimeZone, durum: v && v.durum, core3Gunler: core3.daily.time.slice(0, 7), core3Kartlar, kartlar,
    lrGunler: data ? data.daily.time : [], gunes: data ? data.daily.time.map((g, i) => [g, safeTimeMs(data.daily.sunrise[i]), safeTimeMs(data.daily.sunset[i])]) : [],
    saatMs: data ? data.hourly.time.map(t => safeTimeMs(t)) : [], dilim, tarayiciTz: Intl.DateTimeFormat().resolvedOptions().timeZone
  };
}
const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);

(async () => {
  let s = null;
  const kapat = async kod => { try { if (s) { await s.ev(`(${L.sayfaGeriAl.toString()})()`).catch(() => {}); await s.kapat(); } } catch {} process.exit(kod); };
  process.on('SIGINT', () => kapat(130)); process.on('SIGTERM', () => kapat(143));
  const tablo = [];
  try {
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    console.log(`Hedef: ${s.url} · sürüm satırı "${await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`)}" · tarayıcı TZ ${await s.ev(`Intl.DateTimeFormat().resolvedOptions().timeZone`)}`);
    await bekle(2500);
    for (const d of DILIMLER) {
      const hata0 = hatalar.length;
      const simdiMs = L.yerelToMs(d.simdi, d.tz);
      // Saatlik değerler: iki modelde de sıcaklık = mutlak saat indeksi, yağış = 1 mm (satır sayımı için)
      const t0 = L.yerelToMs(`${L.parcala(simdiMs, d.tz).gun}T00:00`, d.tz);
      const senaryo = (param, ms, gun, t) => ({ ...t, temperature_2m: Math.round((ms - t0) / 3600e3), apparent_temperature: 0, precipitation: 1, rain: 1, weather_code: 61 });
      const sc = L.senaryoKur({ tz: d.tz, lat: d.lat, lon: d.lon, istekMs: simdiMs, senaryoDeger: senaryo });
      const r = await ev(s, sayfaYukleAc, { lat: d.lat, lon: d.lon, ad: 'LR-' + d.ad, simdiMs, yanitlar: sc.yanitlar });
      dogrula(r.tz === d.tz && r.tarayiciTz === 'America/Los_Angeles', `${d.ad}: etkin dilim ${r.tz}, tarayici ${r.tarayiciTz}`);
      dogrula(r.durum === 'hazir' && r.kartlar.length === 8, `${d.ad}: durum ${r.durum}, kart ${r.kartlar.length}`);
      const bugun = L.parcala(simdiMs, d.tz).gun;
      dogrula(r.core3Gunler[0] === bugun && r.core3Kartlar === 7, `${d.ad}: 1. gun ${r.core3Gunler[0]} beklenen ${bugun} (kart ${r.core3Kartlar})`);
      const d7 = L.gunEkle(bugun, 6);
      dogrula(r.core3Gunler[6] === d7, `${d.ad}: 7. gun ${r.core3Gunler[6]} beklenen ${d7}`);
      r.kartlar.forEach((k, i) => {
        const g = L.gunEkle(d7, i + 1);
        dogrula(k.gun === g && k.sira === i + 8, `${d.ad}: kart ${i + 8} = ${k.gun} beklenen ${g}`);
        dogrula(k.ad && k.ad.toLocaleLowerCase('tr') === L.haftaGunu(g, 'tr').toLocaleLowerCase('tr'), `${d.ad}: ${g} gun adi "${k.ad}"`);
        const [dd, mm] = (k.tarih || '').match(/\d+/g) || [];
        dogrula(+dd === +g.slice(8) && +mm === +g.slice(5, 7), `${d.ad}: ${g} tarih "${k.tarih}"`);
      });
      const birlesik = [...r.core3Gunler, ...r.kartlar.map(k => k.gun)];
      dogrula(birlesik.length === 15 && new Set(birlesik).size === 15 && birlesik.every((g, i) => g === L.gunEkle(bugun, i)), `${d.ad}: 1-15 ardisik degil ${birlesik.join(',')}`);

      // Güneş olayları ve saat sayısı (8–15 günleri)
      const lrGun = r.kartlar.map(k => k.gun);
      const saatSay = {};
      r.saatMs.forEach(ms => { const g = L.parcala(ms, d.tz).gun; saatSay[g] = (saatSay[g] || 0) + 1; });
      const uzun = [];
      for (const g of lrGun) {
        const beklenenSaat = L.yerelGunSaatleri(g, d.tz).length;
        if (beklenenSaat !== 24) uzun.push(`${g.slice(5)}=${beklenenSaat}sa`);
        dogrula(saatSay[g] === beklenenSaat, `${d.ad}: ${g} Core2 saat sayisi ${saatSay[g]} beklenen ${beklenenSaat}`);
        const o = L.gunesOlaylari(g, d.tz, d.lat, d.lon);
        const x = r.gunes.find(y => y[0] === g);
        dogrula(x && x[1] === L.dakikaTaban(o.sunrise) && x[2] === L.dakikaTaban(o.sunset), `${d.ad}: ${g} gunes ${x && L.parcala(x[1], d.tz).saat}/${x && L.parcala(x[2], d.tz).saat} beklenen ${L.parcala(o.sunrise, d.tz).saat}/${L.parcala(o.sunset, d.tz).saat}`);
      }
      // Dilimler: satır satır mantıksal gün + dilim (gerçek güneş saatlerine göre)
      const sr = g => { try { return L.dakikaTaban(L.gunesOlaylari(g, d.tz, d.lat, d.lon).sunrise); } catch { return null; } };
      const ss = g => { try { return L.dakikaTaban(L.gunesOlaylari(g, d.tz, d.lat, d.lon).sunset); } catch { return null; } };
      const beklenen = new Map();
      r.saatMs.forEach(ms => {
        let g = L.parcala(ms, d.tz).gun;
        if (sr(g) !== null && ms < sr(g)) g = L.gunEkle(g, -1);
        let k = 'night';
        const a = sr(g), b = ss(g);
        if (a !== null && b !== null && ms >= a && ms < b) { const D = b - a; k = ms < a + D * 0.34 ? 'morning' : ms < a + D * 0.68 ? 'noon' : 'evening'; }
        const key = g + '|' + k; if (!beklenen.has(key)) beklenen.set(key, []); beklenen.get(key).push(ms);
      });
      let dilimHata = 0;
      for (const x of r.dilim) {
        if (!lrGun.includes(x.gun)) continue;
        const b = beklenen.get(x.gun + '|' + x.anahtar) || [];
        const ortIdx = b.length ? b.reduce((a, ms) => a + Math.round((ms - t0) / 3600e3), 0) / b.length : null;
        const ok = b.length === x.adet && x.ilk === b[0] && x.son === b[b.length - 1] && Math.abs(x.ortIdx - ortIdx) < 1e-6;
        if (!dogrula(ok, `${d.ad}: ${x.gun} ${x.anahtar} ${L.parcala(x.ilk, d.tz).saat}-${L.parcala(x.son, d.tz).saat} (${x.adet} sa) beklenen ${b.length ? L.parcala(b[0], d.tz).saat + '-' + L.parcala(b[b.length - 1], d.tz).saat : 'yok'} (${b.length} sa)`)) dilimHata++;
      }
      dogrula(r.dilim.filter(x => lrGun.includes(x.gun)).length >= 31, `${d.ad}: 8-15 dilim sayisi ${r.dilim.filter(x => lrGun.includes(x.gun)).length}`);
      tablo.push(`  ${d.ad.padEnd(11)} ${d.tz.padEnd(20)} bugün ${bugun} · 8.gün ${r.kartlar[0] && r.kartlar[0].gun} · 15.gün ${r.kartlar[7] && r.kartlar[7].gun} · ${uzun.join(',') || 'hepsi 24 sa'} · dilim hata ${dilimHata} · ${hatalar.length === hata0 ? '✓' : '✗ ' + (hatalar.length - hata0)}`);
    }
    console.log(tablo.join('\n'));
    const sayfaHatalari = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    dogrula(sayfaHatalari.length === 0, `sayfa istisnalari: ${sayfaHatalari.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); if (tablo.length) console.log(tablo.join('\n')); }
  if (hatalar.length) {
    console.log(`\nUZUN VADE SAAT DİLİMİ: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 40).forEach(h => console.log('  ✗ ' + h));
    return kapat(1);
  }
  console.log(`\nUZUN VADE SAAT DİLİMİ: GEÇTİ — ${kontrol}/${kontrol} kontrol (8 dilim)`);
  return kapat(0);
})();
