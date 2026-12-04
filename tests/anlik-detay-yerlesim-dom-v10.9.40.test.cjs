'use strict';
// v10.9.40 (maintainer 17.11, TEST) — Su An grubu AKISKAN yerlesim: konum/zaman, Su An (+ bugun hissedilen) ve anlik
// Hissedilen tek iliskili grup; metrik kartlari gibi daralip gerekince alt satira gecer ama kart kenarligi yok.
// GERCEK Chromium, TEK oturum, ic sinir 150 sn, AGSIZ Open-Meteo fikstur (fikstur disi istek engellenir).
// Her olcumde: yatay tasma 0, dugme cakismasi 0, Hissedilen Su An ile AYNI satirda ve metnin HEMEN yaninda
// (saga firlama yok), konum|Su An ayraci yalniz ayni satirdayken bosluk ortasinda (kirilmada kirpilir), grup
// tek satirda ortali / kirilinca Gunluk Ozet ile ayni sol kenarda, Hissedilen kutusuz + sicaklik tonu degerde.
// Kisa ve UZUN konum adi (GPS satiri dahil), TR + RU/DE; 540 px kirilma noktasinin iki yani.
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const TZ = 'Europe/Istanbul';
const LAT = 40.3522, LON = 27.9767;
const SIMDI = Date.now();
const AD = 'Örnekli, Bandırma, Balıkesir';
const UZUN_AD = 'Kemalpaşa Mahallesi, Ortahisar İlçesi, Trabzon';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const fx = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const KANIT = process.env.GH_KANIT_DIZIN || '';

const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fx)});
(() => { const f = window.fetch; window.fetch = (u, o) => String(u).includes('latitude=${LAT}&') ? f(u, o) : Promise.reject(new TypeError('test: ag kapali')); })();
new MutationObserver(() => { const a = document.getElementById('ghAnnouncement'); if (a) a.remove(); }).observe(document, { childList: true, subtree: true });
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1', gh_duyuru_rusca_v1: '1',
    gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', 'rsw_whatsnew_v10.9.04': '1', 'rsw_whatsnew_v10.9.06': '1', 'rsw_whatsnew_v10.9.13_cikolata': '1',
    gercek_hava_language: 'tr', gh_pwa_kurulu: '1', gh_future_promo_seen: '1', gh_future_used: '1', gh_history_promo_seen: '1', gh_history_used: '1',
    auto_gps_enabled: 'false', gh_color_scheme: 'light', gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

let gecen = 0; const hatalar = [];
const ok = (k, m) => { if (k) gecen++; else { hatalar.push(m); console.error('FAIL', m); } };
async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(150); } return false; }

const OLC = `(() => {
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const kes = (a, b) => !!(a && b && a.w > 0 && b.w > 0 && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5);
  const sec = document.getElementById('currentWeather'), cs = getComputedStyle(sec);
  const icerik = sec.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const bas = document.querySelector('.gh-current-heading'), yer = document.querySelector('.gh-current-place'), dur = document.querySelector('.gh-current-status');
  const his = document.querySelector('[data-metric-card="feels"]'), kosulP = document.getElementById('conditionText');
  const d = document.getElementById('ghCurrentDetailsToggle'), ozet = document.getElementById('aiWeatherSummary'), ad = document.getElementById('locationName');
  const B = r(bas), Y = r(yer), U = r(dur), H = r(his), C = r(kosulP), D = r(d), O = r(ozet), A = r(ad);
  const metinSag = els => { let m = -1e9; for (const e of els) { if (!e || e.classList.contains('hidden') || !e.offsetHeight) continue;
    const g = document.createRange(); g.selectNodeContents(e); for (const q of g.getClientRects()) if (q.width > 0) m = Math.max(m, q.right); } return m; };
  const telefon = icerik < 540;
  const kopyaP = [...document.querySelectorAll('.gh-current-status-copy > p')];
  const sag = telefon ? metinSag([kosulP]) : metinSag(kopyaP);
  const hc = getComputedStyle(his), once = getComputedStyle(dur, '::before');
  const v = document.getElementById('feelsLike'), sema = document.documentElement.getAttribute('data-scheme');
  const ham = ((sema === 'light' && v.style.getPropertyValue('--metric-rgb-acik')) || v.style.getPropertyValue('--metric-rgb') || '').trim();
  const ayniSatir = !!(U && Y && U.t < Y.b - 1 && U.l > Y.r - 1);
  return {
    icerik: Math.round(icerik), telefon, ayniSatir,
    tasma: document.documentElement.scrollWidth - window.innerWidth,
    cakisma: (() => { const satirlar = e => { const g = document.createRange(); g.selectNodeContents(e);
        return [...g.getClientRects()].filter(q => q.width > 0).map(q => ({ l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height })); };
      const c = []; if (satirlar(ad).some(q => kes(D, q))) c.push('ad'); if (satirlar(kosulP).some(q => kes(D, q))) c.push('kosul'); if (kes(D, H)) c.push('his'); return c; })(),
    hisSagda: !!(H && C && H.l >= C.r - 0.5 && H.t < C.b && H.b > C.t),
    bosluk: H ? Math.round(H.l - sag) : null,
    hisKartta: !!(H && H.r <= sec.getBoundingClientRect().right - parseFloat(cs.paddingRight) + 0.5),
    yerAyracBosluk: ayniSatir ? Math.round(U.l - Y.r) : null,
    durumBasta: !!(U && B && Math.abs(U.l - B.l) <= 1),
    kirpma: getComputedStyle(bas).clipPath,
    onceRenk: once.borderLeftColor, onceIcerik: once.content,
    basSol: B && Math.round(B.l), ozetSol: O && Math.round(O.l), basOrta: B && Math.round((B.l + B.r) / 2), ozetOrta: O && Math.round((O.l + O.r) / 2),
    basYuk: B && Math.round(B.h), satir: [Y, U].filter(Boolean).map(x => Math.round(x.t)),
    kutu: { bg: hc.backgroundColor, bgi: hc.backgroundImage, bt: hc.borderTopWidth, br: hc.borderRightWidth, bb: hc.borderBottomWidth, bl: hc.borderLeftWidth,
      blc: hc.borderLeftColor, rad: hc.borderTopLeftRadius, sh: hc.boxShadow },
    ton: { sinif: v.classList.contains('metric-tone-value'), renk: getComputedStyle(v).color, beklenen: ham ? 'rgb(' + ham.split(' ').filter(Boolean).join(', ') + ')' : null }
  };
})()`;

async function boyut(s, w, h) {
  const mobil = w < 700;
  await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h || (mobil ? 844 : 900), deviceScaleFactor: mobil ? 2 : 1, mobile: mobil });
  await s.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))))');
}
async function goruntu(s, ad) {
  if (!KANIT) return;
  await s.ev(`new Promise(r => { const k = document.getElementById('currentWeather'); window.scrollTo(0, k.getBoundingClientRect().top + window.scrollY - 8);
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 350))); })`);
  const { data } = await s.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(KANIT, ad + '.png'), Buffer.from(data, 'base64'));
}
async function adKur(s, uzun) {
  await s.ev(`(() => { document.getElementById('locationName').textContent = ${JSON.stringify(uzun ? UZUN_AD : AD)};
    const n = document.getElementById('locationSourceNote'); if (${uzun}) { n.classList.remove('hidden'); n.querySelector('[data-gh-location-source-text]').textContent = 'GPS / tarayıcı konumu'; }
    else n.classList.add('hidden'); })()`);
  await bekle(150);
}

function denetle(m, et, w) {
  ok(m.tasma <= 0, `${et}: yatay tasma yok (${m.tasma})`);
  ok(m.cakisma.length === 0, `${et}: dugme hicbir metinle cakismaz (${m.cakisma})`);
  ok(m.hisSagda && m.hisKartta, `${et}: Hissedilen Su An ile ayni satirda, metnin saginda, kart icinde`);
  ok(m.bosluk !== null && m.bosluk >= 0 && m.bosluk <= 96, `${et}: Hissedilen saga firlamaz (metin sonu -> ayrac ${m.bosluk} px)`);
  ok(/rgba\(0, 0, 0, 0\)|transparent/.test(m.kutu.bg) && m.kutu.bgi === 'none' && m.kutu.rad === '0px' && m.kutu.sh === 'none'
    && m.kutu.bt === '0px' && m.kutu.br === '0px' && m.kutu.bb === '0px' && m.kutu.bl === '1px' && m.kutu.blc === 'rgba(148, 163, 184, 0.28)',
    `${et}: Hissedilen kutusuz + ince ayrac ${JSON.stringify(m.kutu)}`);
  ok(m.ton.sinif && m.ton.renk === m.ton.beklenen, `${et}: sicaklik tonu degerde (${m.ton.renk} / ${m.ton.beklenen})`);
  if (m.telefon) {
    ok(Math.abs(m.basSol - m.ozetSol) <= 1, `${et}: telefon: grup Gunluk Ozet ile ayni sol kenarda (${m.basSol}/${m.ozetSol})`);
  } else {
    ok(/^inset\(-60px 0px -60px 0px\)|^inset\(-60px 0px -60px\)|^inset\(-60px 0px\)/.test(m.kirpma), `${et}: kirilmada ayrac kirpilir (clip-path ${m.kirpma})`);
    ok(m.onceIcerik === '""' && m.onceRenk === m.kutu.blc, `${et}: konum|Su An ayraci Hissedilen ayraciyla ayni renk (${m.onceRenk})`);
    if (m.ayniSatir) {
      ok(Math.abs(m.yerAyracBosluk - 48) <= 1, `${et}: tek satir: konum ile Su An arasi 48 px, ayrac ortada (${m.yerAyracBosluk})`);
      ok(Math.abs(m.basOrta - (m.ozetOrta - 26)) <= 2, `${et}: tek satir: grup ortali (dugme payi kadar sola) (${m.basOrta} / ${m.ozetOrta - 26})`);
    } else {
      ok(m.durumBasta, `${et}: kirilinca Su An satir basinda (ayraci kirpilir)`);
      ok(Math.abs(m.basSol - m.ozetSol) <= 1, `${et}: kirilinca satirlar Gunluk Ozet ile ayni sol kenarda (${m.basSol}/${m.ozetSol})`);
    }
  }
  ok(m.basYuk <= (m.telefon ? 300 : 200), `${et}: grup yuksekligi makul (${m.basYuk} px; sinir ${m.telefon ? 300 : 200})`);
}

(async () => {
  if (KANIT) fs.mkdirSync(KANIT, { recursive: true });
  const bas = Date.now();
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik });
  const sinir = setTimeout(() => { console.error('IC SINIR 150 sn'); s.kapat().finally(() => process.exit(2)); }, 150000);
  const rapor = { olcum: [] };
  try {
    await boyut(s, 390, 844);
    ok(await kosul(s, `/°/.test(document.getElementById('feelsLike')?.textContent || '') && (document.getElementById('conditionText')?.textContent || '').length > 6
      && !document.getElementById('currentWeather').classList.contains('hidden') && !document.getElementById('aiWeatherSummary').classList.contains('hidden')`, 40000), 'sayfa hazir');
    await s.ev(`applyLanguage('tr', { persist: false, rerender: true })`); await bekle(400);
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'light'); applyColorScheme('light'); })()`);
    rapor.surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    ok(await s.ev(`document.getElementById('currentWeather').classList.contains('gh-detay-kapali')`), 'ayrinti varsayilan kapali (korundu)');

    // 540 px kirilma noktasi: icerik = genislik - k (bant icinde sabit) -> esik genislik
    await boyut(s, 640); const k = 640 - (await s.ev(OLC)).icerik; const esik = 540 + k;
    rapor.esik = { k, esik };
    const GEN = [[320], [360], [390], [412], [esik - 2], [esik + 2], [667, 375], [740, 360], [800, 412], [850], [915, 412], [1024], [1180], [1280], [1440]];
    for (const uzun of [false, true]) {
      await adKur(s, uzun);
      for (const [w, h] of GEN) {
        await boyut(s, w, h);
        const m = await s.ev(OLC);
        const et = `tr ${uzun ? 'uzun' : 'kisa'} ${w}px (icerik ${m.icerik})`;
        rapor.olcum.push({ dil: 'tr', uzun, w, icerik: m.icerik, telefon: m.telefon, ayniSatir: m.ayniSatir, bosluk: m.bosluk, basYuk: m.basYuk, tasma: m.tasma });
        denetle(m, et, w);
        if (w === esik - 2 || w === esik + 2) ok(m.telefon === (w === esik - 2), `${et}: kirilma noktasinin dogru yaninda (telefon=${m.telefon})`);
      }
    }
    // goruntuler (acik sema, maintainer'in kullandigi)
    for (const [ad, w, h, uzun] of [['390-kisa', 390, 844, false], ['390-uzun', 390, 844, true], ['520-kisa', 520, 900, false], ['740-yatay-kisa', 740, 360, false],
      ['850-kisa', 850, 900, false], ['850-uzun', 850, 900, true], ['1024-kisa', 1024, 800, false], ['1280-kisa', 1280, 800, false], ['1280-uzun', 1280, 800, true]]) {
      await adKur(s, uzun); await boyut(s, w, h); await goruntu(s, ad);
    }
    // diller (uzun ad, en zor durum) + koyu sema bir kez
    for (const dil of ['ru', 'de']) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`);
      if (dil === 'ru') await kosul(s, `typeof UI_EXACT !== 'undefined' && !!UI_EXACT.ru && Object.keys(UI_EXACT.ru).length > 100`, 15000);
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`); await bekle(400);
      await adKur(s, true);
      for (const [w, h] of [[360], [esik + 2], [850], [1280]]) {
        await boyut(s, w, h); const m = await s.ev(OLC);
        rapor.olcum.push({ dil, uzun: true, w, icerik: m.icerik, telefon: m.telefon, ayniSatir: m.ayniSatir, bosluk: m.bosluk, basYuk: m.basYuk, tasma: m.tasma });
        denetle(m, `${dil} uzun ${w}px`, w);
      }
      await boyut(s, dil === 'ru' ? 360 : 850, 844); await goruntu(s, `${dil === 'ru' ? 360 : 850}-${dil}-uzun`);
    }
    await s.ev(`applyLanguage('tr', { persist: false, rerender: true })`); await bekle(300); await adKur(s, false);
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'dark'); applyColorScheme('dark'); })()`);
    for (const w of [390, 850, 1280]) { await boyut(s, w); denetle(await s.ev(OLC), `koyu tr kisa ${w}px`, w); }
    await boyut(s, 850, 900); await goruntu(s, '850-koyu-kisa');
    // ac/kapa ve ozet korunur
    await s.ev(`document.getElementById('ghCurrentDetailsToggle').click()`); await bekle(150);
    ok(await s.ev(`getComputedStyle(document.getElementById('currentMetrics')).display !== 'none' && !document.getElementById('aiWeatherSummary').classList.contains('hidden')`), 'ac/kapa: acilinca izgara gorunur, ozet yerinde');
    await s.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
    const ist = s.sayfaHatalari.filter(x => !x.startsWith('console.error:'));
    ok(!ist.some(x => /TypeError|ReferenceError/.test(x) && !/ag kapali|Failed to fetch|kapsam disi/.test(x)), 'sayfa istisnasi yok: ' + ist.join(' | ').slice(0, 300));
  } catch (e) {
    hatalar.push('istisna: ' + (e && e.stack || e)); console.error(e);
  } finally {
    clearTimeout(sinir);
    await s.kapat();
  }
  if (KANIT) fs.writeFileSync(path.join(KANIT, 'yerlesim-rapor.json'), JSON.stringify(rapor, null, 2));
  const tek = rapor.olcum.filter(x => !x.telefon && x.ayniSatir).length, kirik = rapor.olcum.filter(x => !x.telefon && !x.ayniSatir).length;
  const bos = rapor.olcum.map(x => x.bosluk).filter(x => x !== null);
  console.log(`esik ${JSON.stringify(rapor.esik)}; olcum ${rapor.olcum.length} (telefon ${rapor.olcum.filter(x => x.telefon).length}, tek satir ${tek}, iki satir ${kirik}); ayrac boslugu en cok ${Math.max(...bos)} px; grup yuksekligi en cok ${Math.max(...rapor.olcum.map(x => x.basYuk))} px`);
  console.log(`anlik-detay-yerlesim-dom-v10.9.40: ${gecen} gecti, ${hatalar.length} hata, ${Math.round((Date.now() - bas) / 1000)} sn`);
  process.exit(hatalar.length ? 1 : 0);
})();
