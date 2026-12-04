#!/usr/bin/env node
/* v10.8.52 — GÜNLÜK ÖZET ŞEMSİYE ARALIĞI: KONUM / SAAT DİLİMİ / DST BAĞIMSIZLIĞI (gerçek Chromium)
 *
 * GPT denetimi isteği: v10.8.52 düzeltmesi Bandırma vakasında doğru; canlıdan önce
 * lokasyona ve saat dilimine bağlı olmadığı mühürlensin.
 *
 * Tarayıcı bilerek Asia/Kathmandu (+05:45) ile açılır: uygulama tarayıcının değil,
 * konumun IANA dilimini kullanmalıdır. Beklenen her saat yalnız Intl ile hesaplanır.
 *
 * Her senaryoda "şimdi" = yerel 17:16 ve yerel saatlere göre kurulan dört model:
 *   bugün 18:00–22:00       0,03 mm · olasılık 10 · kod 3   (desteksiz iz → sayılmaz)
 *   bugün 23:00 → yarın 03:00  0,3 mm · olasılık 45 · kod 51 (destekli iz, GECE YARISINI AŞAR)
 *   yarın 06:00–10:00       0,04 mm · olasılık 20 · kod 3   (desteksiz iz → sayılmaz)
 *   yarın 12:00–13:00       0,8 mm · olasılık 60 · kod 61   (anlamlı yağış)
 * Beklenen özet aralıkları: "(23:00–03:00)" gece ve "(12:00–13:00)" yarın öğlen.
 * Düzeltme öncesi kod bu kurguda dilim sınırından başlayan ve dilimleri birleştiren
 * tek bir geniş aralık üretir.
 *
 * Denetlenen (GPT maddeleri):
 *  1) Aralık, dilim başlangıcı değil ilk gerçek risk saatidir (23:00, dilim başı gün batımı).
 *  2) Gece yarısını aşan 23:00–03:00 bozulmaz.
 *  3) Bugün/yarın kayması yok: gece aralığı "yarın gece" DEĞİL; öğlen "yarın öğle".
 *     UTC− dilimlerde yerel 17:16, UTC'de ertesi gündür (Los Angeles 00:16 UTC).
 *  4) DST günleri: Londra 25.10 (25 sa) ve 29.03 (23 sa), New York / Los Angeles 01.11
 *     (25 sa), Sidney 04.10 (23 sa) — aralık saatleri kaymaz.
 *  5) Saatlik kart aynı yerel saati gösterir: aralık başı/sonu kartında yağış
 *     görünür, aralıktan hemen önceki kartta (22:00) risk yoktur.
 *  6) Kod: yeni fonksiyonlarda konuma/ofsete özel sabit yoktur; aralık
 *     activeLocationTimeZone ile biçimlenir.
 *
 * Kullanım: node tests/yagis-ozet-saat-dilimi-v10.8.52.test.cjs   (GH_HEDEF=<url>)
 */
'use strict';
process.env.TZ = 'Asia/Kathmandu';   // tarayıcı süreci bu dilimle açılır
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
const KOK_SECENEK = process.env.GH_KOK ? { kok: process.env.GH_KOK } : {};
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

const SENARYOLAR = [
  { ad: 'istanbul', tz: 'Europe/Istanbul', lat: 40.3531, lon: 27.9763, gun: '2026-09-26' },
  { ad: 'london', tz: 'Europe/London', lat: 51.5072, lon: -0.1276, gun: '2026-09-26' },
  { ad: 'newyork', tz: 'America/New_York', lat: 40.7128, lon: -74.006, gun: '2026-09-26' },
  { ad: 'losangeles', tz: 'America/Los_Angeles', lat: 34.0522, lon: -118.2437, gun: '2026-09-26' },
  { ad: 'tokyo', tz: 'Asia/Tokyo', lat: 35.6762, lon: 139.6503, gun: '2026-09-26' },
  { ad: 'sydney', tz: 'Australia/Sydney', lat: -33.8688, lon: 151.2093, gun: '2026-09-26' },
  { ad: 'london-dst25', tz: 'Europe/London', lat: 51.5072, lon: -0.1276, gun: '2026-10-24' },
  { ad: 'london-dst23', tz: 'Europe/London', lat: 51.5072, lon: -0.1276, gun: '2026-03-28' },
  { ad: 'newyork-dst25', tz: 'America/New_York', lat: 40.7128, lon: -74.006, gun: '2026-10-31' },
  { ad: 'losangeles-dst25', tz: 'America/Los_Angeles', lat: 34.0522, lon: -118.2437, gun: '2026-10-31' },
  { ad: 'sydney-dst23', tz: 'Australia/Sydney', lat: -33.8688, lon: 151.2093, gun: '2026-10-03' }
];

/* Yerel saate göre senaryo değeri (gunIndeksi 1 = bugün). */
function senaryoDegeri(tz) {
  return (param, ms, gun, t) => {
    const s = L.parcala(ms, tz).hour;
    const ayarla = (mm, olasilik, kod, nem) => ({ ...t, precipitation: mm, rain: mm, precipitation_probability: olasilik, weather_code: kod, relative_humidity_2m: nem, cloud_cover: 95, cloud_cover_low: 70 });
    if (gun === 1 && s >= 18 && s <= 22) return ayarla(0.03, 10, 3, 60);
    if ((gun === 1 && s === 23) || (gun === 2 && s <= 3)) return ayarla(0.3, 45, 51, 85);
    if (gun === 2 && s >= 6 && s <= 10) return ayarla(0.04, 20, 3, 60);
    if (gun === 2 && (s === 12 || s === 13)) return ayarla(0.8, 60, 61, 85);
    return t;
  };
}

async function sayfaVaka(fx) {
  sayfaSahteSaat(fx.simdiMs);
  sayfaSaglayici(fx);
  (new Function(fx.disKodu))();
  try { localStorage.setItem('gh_long_range_open_v1', 'false'); } catch (e) {}
  await getWeather(fx.lat, fx.lon, 'Test-' + fx.ad, { selectionMode: 'manual' });
  const k = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  for (let i = 0; i < 400 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 2500));
  const d = lastWeatherRenderSnapshot.cache.activeData;
  const ozet = ((document.getElementById('aiWeatherSummary') || {}).innerText || '').replace(/\s+/g, ' ').trim();
  const kartlar = [...document.querySelectorAll('#hourlyForecast > div')].map(el => {
    /* v10.9.03: saatlik matris; deger hucreleri gh-sh-* (ekran okuyucu satir adi sr-only, deger disinda). */
    const hucre = ad => { const h = el.querySelector('.gh-sh-' + ad); if (!h) return ''; const sr = h.querySelector('.sr-only'); return h.textContent.slice(sr ? sr.textContent.length : 0).trim(); };
    const mm = hucre('yagis').match(/(-?[\d.,]+)\s*mm/);
    const risk = hucre('olasilik').match(/(\d+)\/100$/);
    // The matrix heading includes a separate date span; compare the time cell,
    // not the whole heading ('23:00 - 26/09') with a bare '23:00' key.
    const baslik = ((el.querySelector('.gh-sh-saat > span:first-child') || el.querySelector('p'))?.textContent || '').trim();
    const saat = /^(\d{2}:\d{2})(?:\s|$)/.exec(baslik)?.[1] || baslik;
    return { saat, mm: mm ? Number(mm[1].replace(',', '.')) : null, olasilik: risk ? Number(risk[1]) : null };
  });
  return { surum: document.getElementById('ghVersionLine').textContent.trim(), tz: d.timezone, tarayiciTz: Intl.DateTimeFormat().resolvedOptions().timeZone, ozet, kartlar };
}

function sayfaDisKapat() {
  const alt = window.fetch;
  window.fetch = function (girdi) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (/api\.open-meteo\.com\/v1\/forecast/.test(url)) return alt.apply(this, arguments);
    if (!/^https?:/.test(url) || /^https?:\/\/(127\.0\.0\.1|localhost)/.test(url) || url.startsWith(location.origin)) return alt.apply(this, arguments);
    return Promise.resolve(new Response('test: dis kaynak kapali', { status: 503 }));
  };
}

const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);
const araliklar = ozet => [...ozet.matchAll(/\((\d{2}:\d{2})(?:–(\d{2}:\d{2}))?\)/g)].map(m => ({ metin: m[0], bas: m[1], son: m[2] || m[1], konum: m.index }));

/* 6) Kod düzeyi: yeni/değişen fonksiyonlarda konum veya ofset sabiti yok. */
function kodDenetimi() {
  const html = fs.readFileSync(path.join(process.env.GH_KOK || path.join(__dirname, '..'), 'index.html'), 'utf8');
  const yorumsuz = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const govde = (bas) => {
    const i = html.indexOf(bas);
    if (i < 0) return null;
    const metin = yorumsuz(html.slice(i, i + 6000));
    let derinlik = 0, basladi = false;
    for (let j = 0; j < metin.length; j++) {
      if (metin[j] === '{') { derinlik++; basladi = true; }
      else if (metin[j] === '}') { derinlik--; if (basladi && derinlik === 0) return metin.slice(0, j + 1); }
    }
    return null;
  };
  const parcalar = {
    saatDesteksizIzMi: govde('function saatDesteksizIzMi('),
    saatSemsiyeRiskiTasirMi: govde('function saatSemsiyeRiskiTasirMi('),
    segmentSemsiyeMiktari: govde('function segmentSemsiyeMiktari('),
    umbrellaSaatAraligi: govde('const umbrellaSaatAraligi = items => {')
  };
  const YASAK = /Bandırma|Bandirma|Marmarakoy|Haydar|Istanbul|İstanbul|Europe\/|America\/|Asia\/|\b40\.3\d*|\b27\.9\d*|10800|\+03|UTC\+|getTimezoneOffset|toLocaleTimeString\(\s*["']tr/;
  for (const [ad, g] of Object.entries(parcalar)) {
    dogrula(!!g && g.length > 40, `kod: ${ad} gövdesi bulunamadı`);
    if (!g) continue;
    const m = g.match(YASAK);
    dogrula(!m, `kod: ${ad} konuma/ofsete özel sabit içeriyor: "${m && m[0]}"`);
  }
  dogrula(parcalar.umbrellaSaatAraligi && /timeZone:\s*activeLocationTimeZone/.test(parcalar.umbrellaSaatAraligi), 'kod: umbrellaSaatAraligi activeLocationTimeZone ile biçimlemiyor');
  dogrula(parcalar.umbrellaSaatAraligi && /riskIlkSaat/.test(parcalar.umbrellaSaatAraligi) && /riskSonSaat/.test(parcalar.umbrellaSaatAraligi), 'kod: umbrellaSaatAraligi risk saatlerini kullanmıyor');
  return Object.fromEntries(Object.entries(parcalar).map(([k, v]) => [k, v ? v.length : 0]));
}

(async () => {
  const kod = kodDenetimi();
  console.log(`Kod denetimi: ${Object.entries(kod).map(([k, v]) => `${k} ${v} krk`).join(' · ')}`);
  const tablo = [];
  let surum = null;
  for (const sc of SENARYOLAR) {
    const hata0 = hatalar.length;
    const simdiMs = L.yerelToMs(`${sc.gun}T17:16`, sc.tz);
    const kurgu = L.senaryoKur({ tz: sc.tz, lat: sc.lat, lon: sc.lon, istekMs: simdiMs, senaryoDeger: senaryoDegeri(sc.tz) });
    const yarin = L.gunEkle(sc.gun, 1);
    const gunSaat = L.yerelGunSaatleri(yarin, sc.tz).length;
    const bugunSaat = L.yerelGunSaatleri(sc.gun, sc.tz).length;
    const s = await surucuBaslat({ hedef: HEDEF, dil: 'tr', ...KOK_SECENEK });
    let r;
    try {
      r = await ev(s, sayfaVaka, { ad: sc.ad, lat: sc.lat, lon: sc.lon, simdiMs, yanitlar: kurgu.yanitlar, disKodu: `(${sayfaDisKapat.toString()})()` });
      if (r && !r.__hata) r.istisna = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|503|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    } finally { await s.kapat(); }
    if (!r || r.__hata) { hatalar.push(`${sc.ad}: KOSU HATASI ${r && r.__hata}`); tablo.push(`  ${sc.ad.padEnd(17)} ✗ koşu hatası`); continue; }
    surum = surum || r.surum;
    dogrula(r.tz === sc.tz && /^Asia\/Kath?mandu$/.test(r.tarayiciTz), `${sc.ad}: etkin dilim ${r.tz}, tarayıcı ${r.tarayiciTz}`);
    dogrula(r.istisna.length === 0, `${sc.ad}: sayfa hatası ${JSON.stringify(r.istisna).slice(0, 160)}`);
    const a = araliklar(r.ozet);
    const gece = a.find(x => x.bas === '23:00');
    const oglen = a.find(x => x.bas === '12:00');
    // 1) + 2) aralıklar tam olarak bunlar; dilim sınırından başlayan aralık yok
    dogrula(gece && gece.son === '03:00', `${sc.ad}: gece aralığı (23:00–03:00) yok: ${JSON.stringify(a.map(x => x.metin))}`);
    dogrula(oglen && oglen.son === '13:00', `${sc.ad}: öğlen aralığı (12:00–13:00) yok: ${JSON.stringify(a.map(x => x.metin))}`);
    dogrula(a.length === 2, `${sc.ad}: beklenmeyen aralık sayısı ${a.length}: ${JSON.stringify(a.map(x => x.metin))}`);
    // 3) bugün/yarın: gece aralığı "bu gece", öğlen "yarın öğle"
    if (gece) {
      const once = r.ozet.slice(Math.max(0, gece.konum - 24), gece.konum);
      dogrula(/gece\s*$/i.test(once) && !/yarın gece\s*$/i.test(once), `${sc.ad}: gece aralığının etiketi "${once.trim()}" (bu gece bekleniyordu)`);
    }
    if (oglen) {
      const once = r.ozet.slice(Math.max(0, oglen.konum - 30), oglen.konum);
      dogrula(/yarın öğle/i.test(once), `${sc.ad}: öğlen aralığının etiketi "${once.trim()}" (yarın öğle bekleniyordu)`);
    }
    // 5) saatlik kart aynı yerel saat: aralık uçlarında yağış görünür, 22:00'de risk yok
    const kart = saat => r.kartlar.find(x => x.saat === saat);
    for (const [saat, beklenen] of [['23:00', 0.3], ['03:00', 0.3], ['12:00', 0.8], ['13:00', 0.8]]) {
      const kk = kart(saat);
      dogrula(kk && kk.mm === beklenen, `${sc.ad}: ${saat} saatlik kartı ${kk ? `${kk.mm} mm / ${kk.olasilik}` : 'yok'} (beklenen ${beklenen} mm)`);
    }
    const k22 = kart('22:00');
    dogrula(k22 && k22.mm === 0 && k22.olasilik < 35, `${sc.ad}: 22:00 kartı risk göstermemeli: ${k22 ? `${k22.mm} mm / ${k22.olasilik}` : 'yok'}`);
    tablo.push(`  ${sc.ad.padEnd(17)} ${sc.tz.padEnd(20)} ${sc.gun} 17:16 · bugün ${bugunSaat} sa / yarın ${gunSaat} sa · özet ${a.map(x => x.metin).join(' ') || '—'} · ${hatalar.length === hata0 ? '✓' : '✗ ' + (hatalar.length - hata0)}`);
  }
  console.log(`Hedef ${HEDEF} · sürüm ${surum} · tarayıcı Asia/Kathmandu`);
  tablo.forEach(x => console.log(x));
  if (hatalar.length) {
    console.log(`\nYAGIS OZET SAAT DILIMI: BAŞARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nYAGIS OZET SAAT DILIMI: GEÇTİ — ${kontrol}/${kontrol} kontrol (6 dilim + 5 DST günü, gece yarısı aşımı, bugün/yarın, saatlik kart, kod)`);
})().catch(e => { console.error('YAGIS OZET SAAT DILIMI: KOSU HATASI', e); process.exit(1); });
