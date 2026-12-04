/**
 * v10.8.49 — 8–15 GÜNLÜK KART: DUYARLI YERLEŞİM (gerçek Chromium)
 *
 * Genişlikler 320 360 390 412 768 1024 1440 1920 × tema açık/koyu × dil TR/DE
 * (Almanca en uzun metin). Kart açık, içinde tek model, düşük/orta/yüksek uyum ve
 * yağışlı günler var.
 *  - Sayfada yatay taşma yok (scrollWidth ≤ innerWidth).
 *  - Blok, her gün kartı ve kart içindeki her öğe kartın sınırları içinde.
 *  - Başlık, alt başlık, düğme metni ve uyum rozeti kendi kutusundan taşmıyor.
 *  - Her günde 4 dilim görünür; ikonlar ezilmiyor (≥ 16 px); min/maks okunur.
 *  - Yazı rengi arka plan rengiyle aynı değil (iki temada).
 *  - WCAG kontrastı (tests/lib/kontrast-denetci.cjs, yalnız #longRangeBlock):
 *    390 ve 1440 px'te, iki tema × iki dilde ihlal yok; ölçülemeyen öğe yok.
 *
 * KULLANIM: node tests/long-range-responsive-v10.8.49.test.cjs (GH_HEDEF=<url>)
 */
'use strict';
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const { DENETIM_IFADESI } = require('./lib/kontrast-denetci.cjs');
const KAPSAM_ESKI = "document.body.querySelectorAll('*')";
if (DENETIM_IFADESI.split(KAPSAM_ESKI).length !== 2) throw new Error('kontrast denetcisinin tarama kapsami bulunamadi');
const LR_KONTRAST = DENETIM_IFADESI.replace(KAPSAM_ESKI, "document.getElementById('longRangeBlock').querySelectorAll('*')");
const KONTRAST_GENISLIK = [390, 1440];

const HEDEF = process.env.GH_HEDEF || 'yerel';
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };
const GENISLIK = [320, 360, 390, 412, 768, 1024, 1440, 1920];
const TZ = 'Europe/Istanbul', LAT = 40.3641, LON = 27.9841;
const SIMDI = L.yerelToMs('2026-09-25T10:00', TZ);
function senaryo(param, ms, gun, t) {
  const v = { ...t };
  const saat = L.parcala(ms, TZ).hour;
  if (param === 'ecmwf_ifs') { v.uv_index = null; v.uv_index_clear_sky = null; }
  if (gun === 9 && saat >= 11 && saat <= 14) { v.precipitation = 1.2; v.weather_code = 63; v.cloud_cover = 90; v.precipitation_probability = 80; }
  if (gun === 10 && param === 'ecmwf_ifs' && saat >= 11 && saat <= 14) { v.precipitation = 1.5; v.weather_code = 63; v.cloud_cover = 90; }
  if (gun === 11 && saat >= 14 && saat <= 16) { v.precipitation = 2; v.weather_code = 95; v.cloud_cover = 95; v.wind_speed_10m = 45; v.wind_gusts_10m = 88; }
  if (gun === 13 && param === 'gfs_seamless') v.temperature_2m = L.r1(t.temperature_2m + 3);
  if (gun === 15 && param === 'ecmwf_ifs' && saat >= 21) return null;
  return v;
}
async function sayfaYukleAc(fx) {
  sayfaSahteSaat(fx.simdiMs); sayfaSaglayici(fx);
  try { localStorage.setItem('gh_long_range_open_v1', 'true'); } catch (e) {}
  if (typeof updateLongRangeToggleUI === 'function') updateLongRangeToggleUI(true);
  const anahtar = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  await getWeather(fx.lat, fx.lon, fx.ad, { selectionMode: 'manual' });
  for (let i = 0; i < 300 && hasActiveWeatherRequestForCoord(anahtar); i++) await new Promise(r => setTimeout(r, 100));
  for (let i = 0; i < 200; i++) {
    const d = uzunVadeVerisi();
    if (d && ['hazir','kismi'].includes(d.durum) && document.querySelector('#longRangeForecast [data-lr-gun]')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  // Haftalık 7 gün ayrıntısı da açık olsun (iki bölüm birlikte ölçülür)
  if (typeof getWeeklyForecastState === 'function' && !getWeeklyForecastState()) toggleWeeklyForecastDetails();
  return document.querySelectorAll('#longRangeForecast [data-lr-gun]').length;
}
function sayfaOlc() {
  const sorun = [];
  const vw = window.innerWidth;
  const sayfaGenislik = document.documentElement.scrollWidth;
  if (sayfaGenislik > vw + 1) sorun.push(`sayfa yatay tasma ${sayfaGenislik} > ${vw}`);
  const blok = document.getElementById('longRangeBlock');
  const br = blok.getBoundingClientRect();
  if (br.left < -1 || br.right > vw + 1) sorun.push(`blok ekran disinda ${Math.round(br.left)}..${Math.round(br.right)} / ${vw}`);
  const tasma = el => el && el.scrollWidth > el.clientWidth + 1;
  // A numeric cell can fit its own box while an adjacent label extends into it.
  // Check real text-line rectangles as well as element/scroll bounds.
  const metinKutulari = el => {
    const out = []; if (!el) return out;
    const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const n = nodes.currentNode; if (!n.nodeValue.trim()) continue;
      if (n.parentElement.closest('.sr-only,[hidden]')) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) out.push(r);
    }
    return out;
  };
  for (const id of ['longRangeTitle', 'longRangeSubtitle', 'longRangeToggleText', 'longRangeStatus']) {
    const el = document.getElementById(id);
    if (el && el.clientWidth && tasma(el)) sorun.push(`${id} metin tasmasi ${el.scrollWidth}>${el.clientWidth}`);
    if (el) { const r = el.getBoundingClientRect(); if (r.width && (r.left < br.left - 1 || r.right > br.right + 1)) sorun.push(`${id} blok disinda`); }
  }
  const kartlar = [...document.querySelectorAll('#longRangeForecast [data-lr-gun]')];
  kartlar.forEach(k => {
    const kr = k.getBoundingClientRect();
    if (kr.left < br.left - 1 || kr.right > br.right + 1) sorun.push(`${k.dataset.lrGun} kart blok disinda`);
    for (const el of k.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      if (r.left < kr.left - 1 || r.right > kr.right + 1) { sorun.push(`${k.dataset.lrGun} ogesi kart disinda: <${el.tagName.toLowerCase()} ${el.className && el.className.baseVal === undefined ? el.className : ''}> ${Math.round(r.left)}..${Math.round(r.right)} kart ${Math.round(kr.left)}..${Math.round(kr.right)}`); break; }
    }
    const rozet = k.querySelector('[data-lr-uyum-metin]');
    if (rozet && tasma(rozet)) sorun.push(`${k.dataset.lrGun} uyum rozeti tasmasi`);
    const dilimler = [...k.querySelectorAll('.weather-segment-card')];
    if (k.dataset.lrDurum === 'tamam') {
      if (dilimler.length !== 4) sorun.push(`${k.dataset.lrGun} dilim ${dilimler.length}`);
      dilimler.forEach(d => {
        const r = d.getBoundingClientRect();
        if (r.width < 60) sorun.push(`${k.dataset.lrGun} dilim dar ${Math.round(r.width)}`);
        const ikon = d.querySelector('i.bi');
        const ir = ikon && ikon.getBoundingClientRect();
        if (!ir || ir.width < 16 || ir.height < 16) sorun.push(`${k.dataset.lrGun} ikon ezik ${ir && Math.round(ir.width)}x${ir && Math.round(ir.height)}`);
        for (const p of d.querySelectorAll('p')) if (tasma(p)) { sorun.push(`${k.dataset.lrGun} dilim metni tasiyor: ${p.textContent.trim().slice(0, 40)}`); break; }
      });
      const mm = k.querySelector('[data-lr-minmax]');
      const mr = mm && mm.getBoundingClientRect();
      if (!mr || mr.width < 20 || mr.left < kr.left - 1 || mr.right > kr.right + 1 || tasma(mm)) sorun.push(`${k.dataset.lrGun} min/maks okunmuyor`);
      if (mm) {
        const komsu = [...metinKutulari(mm.previousElementSibling), ...metinKutulari(mm.nextElementSibling)];
        const kesisim = metinKutulari(mm).some(a => komsu.some(b =>
          Math.min(a.right,b.right)-Math.max(a.left,b.left) > .5 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top) > .5));
        if (kesisim) sorun.push(`${k.dataset.lrGun} min/maks metni komşu metinle çakışıyor`);
      }
    }
    const renk = getComputedStyle(k).color, zemin = getComputedStyle(k).backgroundColor;
    if (renk === zemin) sorun.push(`${k.dataset.lrGun} yazi rengi = zemin (${renk})`);
  });
  return { sorun, kart: kartlar.length, sema: document.documentElement.getAttribute('data-scheme'), dil: activeLanguage, vw };
}
const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);

(async () => {
  let s = null;
  const kapat = async kod => { try { if (s) { await s.cdp('Emulation.clearDeviceMetricsOverride').catch(() => {}); await s.ev(`(${L.sayfaGeriAl.toString()})()`).catch(() => {}); await s.kapat(); } } catch {} process.exit(kod); };
  process.on('SIGINT', () => kapat(130)); process.on('SIGTERM', () => kapat(143));
  const tablo = [];
  let kontrastOlculen = 0;
  try {
    const sc = L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI, senaryoDeger: senaryo });
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    console.log(`Hedef: ${s.url} · sürüm satırı "${await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`)}"`);
    await bekle(2500);
    const n = await ev(s, sayfaYukleAc, { lat: LAT, lon: LON, ad: 'LR-duyarli', simdiMs: SIMDI, yanitlar: sc.yanitlar });
    dogrula(n === 8, `kart sayisi ${n}`);
    for (const dil of ['tr', 'de']) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}); 1`);
      for (const sema of ['dark', 'light']) {
        await s.ev(`selectColorScheme(${JSON.stringify(sema)}); 1`);
        const satir = [];
        for (const w of GENISLIK) {
          await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 });
          await bekle(350);
          const r = await s.ev(`(${sayfaOlc.toString()})()`);
          dogrula(r.vw === w && r.sema === sema && r.dil === dil, `olcum ortami ${JSON.stringify({ vw: r.vw, sema: r.sema, dil: r.dil })}`);
          dogrula(r.kart === 8, `${dil}/${sema}/${w}: kart ${r.kart}`);
          let tamam = dogrula(r.sorun.length === 0, `${dil}/${sema}/${w}px: ${r.sorun.slice(0, 4).join(' | ')}`);
          if (KONTRAST_GENISLIK.includes(w)) {
            const k = await s.ev(LR_KONTRAST);
            const ornek = (k.ihlal || []).slice(0, 3).map(i => `${i.oran}<${i.esik} "${i.metin}" ${i.yol} [${i.on}/${i.zemin}]`).join(' || ');
            tamam = dogrula(!k.__hata && k.olculen >= 150 && k.ihlal.length === 0, `${dil}/${sema}/${w}px kontrast: olculen ${k.olculen} ihlal ${k.ihlal && k.ihlal.length} ${ornek}`) && tamam;
            tamam = dogrula(k.olculemez && k.olculemez.length === 0, `${dil}/${sema}/${w}px olculemeyen: ${(k.olculemez || []).slice(0, 3).map(o => o.yol).join(' | ')}`) && tamam;
            kontrastOlculen += k.olculen || 0;
          }
          satir.push(tamam ? `${w}✓` : `${w}✗`);
        }
        tablo.push(`  ${dil} ${sema.padEnd(5)} ${satir.join(' ')}`);
      }
    }
    await s.cdp('Emulation.clearDeviceMetricsOverride');
    await s.ev(`applyLanguage('tr'); selectColorScheme('dark'); 1`);
    console.log(tablo.join('\n'));
    console.log(`  kontrast (WCAG, #longRangeBlock): ${KONTRAST_GENISLIK.join('/')} px × 2 tema × 2 dil, ${kontrastOlculen} öğe ölçüldü`);
    const sayfaHatalari = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    dogrula(sayfaHatalari.length === 0, `sayfa istisnalari: ${sayfaHatalari.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); if (tablo.length) console.log(tablo.join('\n')); }
  if (hatalar.length) {
    console.log(`\nUZUN VADE DUYARLI: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 40).forEach(h => console.log('  ✗ ' + h));
    return kapat(1);
  }
  console.log(`\nUZUN VADE DUYARLI: GEÇTİ — ${kontrol}/${kontrol} kontrol (8 genişlik × 2 tema × 2 dil)`);
  return kapat(0);
})();
