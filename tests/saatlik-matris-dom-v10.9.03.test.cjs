/**
 * v10.9.03 — SAATLİK MATRİS DOM / ETKİLEŞİM KİLİDİ (gerçek Chromium, sağlayıcı fixture'ı; ağ kotası yok)
 *
 *   H) Hiza: 24 sütunun HER hücresi sabit sütundaki satırla aynı üst kenar ve yükseklikte.
 *   O) Oklar: başta geri pasif; ileri sütun sınırına hizalı birkaç saat; sonda ileri pasif; geri döner.
 *   K) Kaydırma: dokunmatik yatay jest yalnız saatleri kaydırır (sayfa ve sabit sütun yerinde);
 *      dokunmatik dikey jest matris üstünde sayfayı kaydırır (saatler yerinde); klavye oku; fare sürükleme.
 *   T) Taşma: 320/360/390/430 px'te sayfada yatay taşma yok; 360–430 px'te en az 2,4 saat görünür.
 *   R) Renk: açık/koyu × 5 tema, matris ve oklarda WCAG kontrast ihlali yok.
 *   D) Dil/birim: EN/DE/RU satır adları çevrilmiş (Türkçe harf yok / Kiril), °F ve mph dönüşümü.
 *   C) Çizgiler: saat sütunları arası 2 px ayraç, gün değişimi 3 px vurgu renginde, ilk sütunda çizgi yok;
 *      sütun genişliği aynı kalır. Tek sözcüklük uzun AQI/polen adı hecelenebilir sınıf alır.
 *   V) 15 günlük kart: taşıma simgesi yok; ‹ 👆 › okları gün sütununa hizalı 3 gün kaydırır; boş üst
 *      kısmına (başlık) basılı tutunca kart taşıma başlar, grafik içinde başlamaz.
 *   G) Genişlik: parametre sütunu sabit değil, en geniş satır içeriğine göre (Excel otomatik sığdırma
 *      gibi): sütun = en geniş satır + dolgu, tek satır, kesilmeden. Satır adları gömülü simge (UV/AQI
 *      yazı): sütun her dilde aynı ve telefonda en az 3,3 saat görünür; tam ad ipucunda.
 *   S) Koşullu satırlar: sis + fırtına satırı çizilince hiza bozulmaz.
 *   Konsol/sayfa hatası yok.
 * Kullanım: node tests/saatlik-matris-dom-v10.9.03.test.cjs   (GH_HEDEF=https://test.rosesunweather.com/ ile yayın)
 * İç zaman sınırı 420 sn; tarayıcı her durumda kapatılır. timeout/döngü ile SARMAYIN.
 */
'use strict';
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const { DENETIM_IFADESI } = require('./lib/kontrast-denetci.cjs');

const KOK = path.resolve(__dirname, '..');
const LAT = 40.3517, LON = 27.9743, TZ = 'Europe/Istanbul', SIMDI = Date.now();
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const KONUM = { lat: LAT, lon: LON, name: 'Bandırma', isDeviceLocation: false, selectionMode: 'manual',
  manualLabel: 'Bandırma', nameLanguage: 'tr', localizedNames: { tr: 'Bandırma' } };
const TOHUM = { last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1',
  gh_duyuru_rusca_v1: '1', gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: 'tamam:1', gercek_hava_language: 'tr',
  gh_color_scheme: 'dark', gh_theme_preference: 'default' };

/* Saatlik hava kalitesi fixture (Istanbul yerel saat metni; bazi saatler eksik, bazi AQI null). */
function sayfaHavaKalitesi(lat) {
  const onceki = window.fetch;
  const bas = Math.floor(Date.now() / 3600e3) * 3600e3 - 24 * 3600e3;
  const zaman = [], aqi = [], cim = [], bos = [];
  for (let i = 0; i < 24 * 6; i++) {
    const yerel = new Date(bas + i * 3600e3 + 3 * 3600e3);
    if (yerel.getUTCHours() >= 6 && yerel.getUTCHours() <= 8) continue;
    zaman.push(yerel.toISOString().slice(0, 13) + ':00');
    aqi.push(i % 3 === 2 ? null : [12, 28, 47, 66, 91, 120][i % 6]);
    cim.push(i % 4 === 0 ? 0 : (i * 7) % 60);
    bos.push(null);
  }
  const govde = { latitude: lat, hourly: { time: zaman, european_aqi: aqi, alder_pollen: bos, birch_pollen: bos, grass_pollen: cim,
    mugwort_pollen: bos, olive_pollen: bos, ragweed_pollen: bos }, current: { european_aqi: 28, pm10: 12, pm2_5: 6 } };
  window.fetch = async (url, secenek) => {
    const u = String(url);
    if (u.includes('air-quality-api.open-meteo.com') && u.includes('latitude=' + lat + '&')) {
      return new Response(JSON.stringify(govde), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return onceki(url, secenek);
  };
}
const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
(${sayfaHavaKalitesi.toString()})(${LAT});
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify(TOHUM)}; for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1'); } } catch (e) {}`;

const bekle = ms => new Promise(r => setTimeout(r, ms));
let n = 0;
const hatalar = [];
function kontrol(ad, kosul, ek) {
  n++;
  console.log(`${kosul ? 'PASS' : 'FAIL'}  ${ad}${ek !== undefined ? '  ' + JSON.stringify(ek).slice(0, 300) : ''}`);
  if (!kosul) hatalar.push(ad);
}
async function bekleKosul(s, ifade, ms) {
  const son = Date.now() + ms;
  for (;;) { const v = await s.ev(ifade); if (v && !v.__hata) return v; if (Date.now() > son) return null; await bekle(150); }
}

const HIZA = `(() => {
  const et = [...document.getElementById('hourlyLabels').children].map(e => e.getBoundingClientRect());
  let maks = 0, hucre = 0;
  for (const s of document.querySelectorAll('#hourlyForecast > .gh-saat-sutun')) {
    [...s.children].forEach((c, i) => { const r = c.getBoundingClientRect(); hucre++;
      maks = Math.max(maks, et[i] ? Math.abs(r.top - et[i].top) + Math.abs(r.height - et[i].height) : 999); });
    if (s.children.length !== et.length) maks = 999;
  }
  return { maks, hucre, satir: et.length };
})()`;
const DURUM = `(() => { const k = document.getElementById('hourlyForecast'); const s = k.firstElementChild;
  return { sl: k.scrollLeft, enFazla: k.scrollWidth - k.clientWidth, gen: s ? s.getBoundingClientRect().width : 0,
    y: scrollY, etiketX: document.getElementById('hourlyLabels').getBoundingClientRect().left,
    geri: document.getElementById('hourlyPrev').getAttribute('aria-disabled'),
    ileri: document.getElementById('hourlyNext').getAttribute('aria-disabled'),
    sol: document.getElementById('hourlyMatrix').dataset.sol, sag: document.getElementById('hourlyMatrix').dataset.sag }; })()`;
/* Parametre sutunu: genislik, en uzun adin metin genisligi, dolgu, satir sayisi ve kesilme. */
const ETIKET_OLC = `(() => {
  const sutun = document.getElementById('hourlyLabels'), k = document.getElementById('hourlyForecast');
  const cs = getComputedStyle(sutun.firstElementChild);
  const dolgu = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const adlar = [...sutun.children].map(h => { const sp = h.firstElementChild; const r = document.createRange(); r.selectNodeContents(sp);
    return { ad: h.title || sp.textContent.trim(), metin: r.getBoundingClientRect().width, satir: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size,
      kesik: sp.scrollHeight > sp.clientHeight + 1 || sp.scrollWidth > sp.clientWidth + 1 }; });
  const enUzun = adlar.reduce((a, b) => b.metin > a.metin ? b : a);
  const gen = sutun.getBoundingClientRect().width;
  return { gen: +gen.toFixed(2), enUzun: enUzun.ad, metin: +enUzun.metin.toFixed(2), dolgu,
    ikiSatir: adlar.filter(x => x.satir > 1).map(x => x.ad), kesik: adlar.filter(x => x.kesik).map(x => x.ad),
    oran: +(gen / document.getElementById('hourlyMatrix').getBoundingClientRect().width).toFixed(3),
    gorunen: +(k.clientWidth / k.firstElementChild.getBoundingClientRect().width).toFixed(2), hiza: ${HIZA}.maks };
})()`;
const ORTA = sec => `(() => { const r = document.querySelector(${JSON.stringify(sec)}).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`;

async function dokun(s, sec) {
  const p = await s.ev(ORTA(sec));
  await s.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await bekle(40);
  await s.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await bekle(900);
}
const matriseGit = s => s.ev(`(() => { const m = document.getElementById('hourlyMatrix'); scrollTo({ top: m.getBoundingClientRect().top + scrollY - 120, behavior: 'instant' }); return true; })()`);

let acik = null;
for (const sinyal of ['SIGINT', 'SIGTERM']) process.on(sinyal, () => { (acik ? acik.kapat() : Promise.resolve()).finally(() => process.exit(130)); });

async function main() {
  const sinir = setTimeout(() => { console.error('ic zaman siniri (420 sn) doldu');
    (acik ? acik.kapat() : Promise.resolve()).finally(() => process.exit(2)); }, 420000);
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', kok: KOK, dil: 'tr', oncedenEnjekte: hazirlik });
  acik = s;
  let d, d2, d3, p;
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await s.cdp('Page.reload', { ignoreCache: false });
    await bekle(700);
    const hazir = await bekleKosul(s, `document.querySelectorAll('#hourlyForecast > .gh-saat-sutun').length === 24 && !document.getElementById('hourlyForecastContainer').classList.contains('hidden')`, 30000);
    kontrol('acilis: 24 saat sutunu cizildi', !!hazir, { surum: await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`) });
    await bekle(800);

    /* H) hiza */
    const h = await s.ev(HIZA);
    kontrol('H1 24 sutunun her hucresi sabit sutunla ayni hizada (0,5 px)', h.maks <= 0.5 && h.hucre === 24 * h.satir, h);
    const ilk = await s.ev(`(() => { const d = lastWeatherRenderSnapshot.cache.activeData; const i = nextHourlyIndex(d.hourly.time, new Date());
      return { beklenen: safeTimeLabel(d.hourly.time[i]), ilk: document.querySelector('#hourlyForecast > div > p > span').textContent }; })()`);
    kontrol('H2 ilk sutun ilk gecerli tahmin saati (gecmis saat yok)', ilk.beklenen === ilk.ilk, ilk);

    /* C) sutun cizgileri */
    const cizgi = await s.ev(`(() => { const sut = [...document.querySelectorAll('#hourlyForecast > .gh-saat-sutun')];
      const bilgi = sut.map(x => { const c = getComputedStyle(x); return { gun: x.classList.contains('gh-saat-gun-basi'), w: parseFloat(c.borderLeftWidth), renk: c.borderLeftColor, gen: x.getBoundingClientRect().width }; });
      const hece = [...document.querySelectorAll('#hourlyForecast .gh-saat-hece')].map(e => e.lastChild.textContent.trim());
      return { ilk: bilgi[0].w, gun: bilgi.filter(b => b.gun).map(b => [b.w, b.renk]), diger: [...new Set(bilgi.slice(1).filter(b => !b.gun).map(b => b.w + ' ' + b.renk))],
        gen: [...new Set(bilgi.map(b => b.gen))], hece: [...new Set(hece)] }; })()`);
    kontrol('C1 saat sutunlari arasi 2 px ayrac, gun degisimi 3 px vurgu renginde, ilk sutunda cizgi yok, sutun genisligi ayni',
      cizgi.ilk === 0 && cizgi.gun.length >= 1 && cizgi.gun.every(g => g[0] === 3) && cizgi.diger.length === 1 && cizgi.diger[0].startsWith('2 ')
      && cizgi.gun.every(g => !cizgi.diger[0].endsWith(g[1])) && cizgi.gen.length === 1, cizgi);
    kontrol('C2 hecelenebilir sinif yalniz tek sozcuklu hava kalitesi/polen adinda', cizgi.hece.length > 0 && cizgi.hece.every(t => !/\s/.test(t)), cizgi.hece);

    /* Masaustu: klavye + fare (dokunmatik taklitten ONCE: TouchEmulator acikken fare olayina yanit donmez) */
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await bekle(700);
    await s.ev(`document.getElementById('hourlyForecast').scrollLeft = 0`);
    await matriseGit(s); await bekle(400);
    await s.ev(`document.getElementById('hourlyForecast').focus({ preventScroll: true })`);
    for (let i = 0; i < 3; i++) {
      await s.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      await s.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      await bekle(250);
    }
    await bekle(500);
    d = await s.ev(DURUM);
    kontrol('K4 klavye: odaklanan bolge ok tusuyla kayar', d.sl > 20 && (await s.ev(`document.activeElement.id`)) === 'hourlyForecast', { sl: d.sl });
    await s.ev(`document.getElementById('hourlyForecast').scrollLeft = 0`); await bekle(300);
    await s.ev(`addEventListener('pointerdown', e => { window.__ghPtip = e.pointerType; }, true); true`);
    p = await s.ev(ORTA('#hourlyForecast'));
    await s.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 12; i++) { await s.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x - i * 20, y: p.y, button: 'left', buttons: 1 }); await bekle(16); }
    await s.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x - 240, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
    await bekle(400);
    d = await s.ev(DURUM);
    kontrol('K5 fare surukleme (masaustu) saatleri kaydirir', d.sl > 150 && (await s.ev('window.__ghPtip')) === 'mouse', { sl: d.sl, tip: await s.ev('window.__ghPtip') });
    kontrol('K6 masaustu genisliginde daha fazla saat (>= 10)', (await s.ev(`(() => { const k = document.getElementById('hourlyForecast'); return k.clientWidth / k.firstElementChild.getBoundingClientRect().width; })()`)) >= 10);

    /* V) 15 gunluk kart: baslikta basili tutunca tasima baslar, grafik icinde baslamaz (fare, masaustu) */
    const tut = async (ifade, ms) => {
      await s.ev(`document.getElementById('weatherChart79').scrollIntoView({ block: 'center', behavior: 'instant' })`); await bekle(400);
      const n = await s.ev(ifade);
      await s.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: n.x, y: n.y, button: 'left', buttons: 1, clickCount: 1 });
      await bekle(ms);
      const durum = await s.ev(`(() => { const k = document.getElementById('weatherChart79'); return { tasima: k.classList.contains('gh-card-drag-active'), hazirlik: k.classList.contains('gh-sort-arming') }; })()`);
      await s.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: n.x, y: n.y, button: 'left', buttons: 0, clickCount: 1 });
      await bekle(700);
      return durum;
    };
    const baslikTut = await tut(`(() => { const r = document.getElementById('chart79Title').getBoundingClientRect(); return { x: Math.round(r.left + 12), y: Math.round(r.top + r.height / 2) }; })()`, 2400);
    const grafikTut = await tut(`(() => { const r = document.querySelector('#chart79Content .rs79-legend').getBoundingClientRect(); return { x: Math.round(r.left + 12), y: Math.round(r.top + r.height / 2) }; })()`, 2400);
    const sonra79 = await s.ev(`!document.body.classList.contains('gh-card-dragging') && !document.getElementById('weatherChart79').classList.contains('gh-card-drag-active')`);
    kontrol('V1 15 gunluk kart: bos ust kisma basili tutunca tasima baslar, grafik icinde baslamaz', baslikTut.tasima && !grafikTut.tasima && !grafikTut.hazirlik && sonra79, { baslikTut, grafikTut, sonra79 });

    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await s.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await s.ev(`document.getElementById('hourlyForecast').scrollLeft = 0`);
    await bekle(800);

    /* O) oklar */
    await matriseGit(s); await bekle(500);
    d = await s.ev(DURUM);
    kontrol('O1 baslangic: en solda, geri pasif, ileri etkin, sag kenar golgesi', d.sl === 0 && d.geri === 'true' && d.ileri === 'false' && d.sag === '1' && d.sol === '0', d);
    await dokun(s, '#hourlyNext');
    d2 = await s.ev(DURUM);
    kontrol('O2 ileri: sutun sinirina hizali 3 saat, geri etkin', Math.abs(d2.sl - 3 * d2.gen) <= 1 && d2.geri === 'false' && d2.sol === '1', { sl: d2.sl, gen: d2.gen });
    for (let i = 0; i < 12 && (await s.ev(DURUM)).ileri !== 'true'; i++) await dokun(s, '#hourlyNext');
    d2 = await s.ev(DURUM);
    kontrol('O3 son: en sagda, ileri pasif (aria-disabled, odak dusmez)', Math.abs(d2.sl - d2.enFazla) <= 1 && d2.ileri === 'true' && d2.sag === '0', d2);
    await dokun(s, '#hourlyNext');
    d3 = await s.ev(DURUM);
    kontrol('O4 pasif ileri tiklaninca hicbir sey olmaz', Math.abs(d3.sl - d2.sl) <= 1, { once: d2.sl, sonra: d3.sl });
    await dokun(s, '#hourlyPrev');
    const d4 = await s.ev(DURUM);
    kontrol('O5 geri: geri doner, ileri yeniden etkin', d4.sl < d3.sl - d4.gen && d4.ileri === 'false', { once: d3.sl, sonra: d4.sl });
    await s.ev(`document.getElementById('hourlyForecast').scrollLeft = 0`); await bekle(300);

    /* V2) 15 gunluk oklar (dokunma) */
    const DURUM79 = `(() => { const k = document.getElementById('chart79Scroll'), c = document.getElementById('chart79Cue');
      const aralik = k.firstElementChild.getBoundingClientRect().width / k.querySelectorAll('.rs79-day').length;
      return { gizli: c.classList.contains('hidden'), sl: Math.round(k.scrollLeft), gun: aralik, adim: Math.min(8, Math.max(3, Math.floor(k.clientWidth / aralik) - 1)),
        geri: document.getElementById('chart79Prev').getAttribute('aria-disabled'), ileri: document.getElementById('chart79Next').getAttribute('aria-disabled'),
        sira: [...c.children].map(e => e.id || e.className), tasimaSimgesi: !!document.querySelector('#weatherChart79 .bi-arrows-move') }; })()`;
    await s.ev(`(() => { document.getElementById('chart79Scroll').scrollLeft = 0; document.getElementById('weatherChart79').scrollIntoView({ block: 'center', behavior: 'instant' }); return true; })()`);
    await bekle(600);
    const v0 = await s.ev(DURUM79);
    await dokun(s, '#chart79Next');
    const v1 = await s.ev(DURUM79);
    await dokun(s, '#chart79Prev');
    const v2 = await s.ev(DURUM79);
    kontrol('V2 15 gunluk: ‹ 👆 › gorunur, tasima simgesi yok; ileri en az 3 gun (gun sinirina hizali), geri basa doner',
      !v0.gizli && !v0.tasimaSimgesi && v0.geri === 'true' && v0.sira.join('|') === 'chart79Prev|bi bi-hand-index-thumb gh-kaydir-el|chart79Next'
      && v0.adim >= 3 && Math.abs(v1.sl - v0.adim * v0.gun) <= 1 && v1.geri === 'false' && v2.sl === 0 && v2.geri === 'true', { v0, v1: [v1.sl, v1.gun, v1.geri], v2: [v2.sl, v2.geri] });
    const el24 = await s.ev(`[...document.getElementById('hourlyScrollCue').children].map(e => e.id || e.className).join('|')`);
    kontrol('V3 24 saatlik: parmak isareti oklarin ortasinda', el24 === 'hourlyPrev|bi bi-hand-index-thumb gh-kaydir-el|hourlyNext', el24);

    /* K) kaydirma */
    await matriseGit(s); await bekle(400);
    d = await s.ev(DURUM);
    /* Dokunma: fare olaylari dokunmaya cevrilir (tests/kaydirma-dokunma-dom-v10.8.97 ile ayni yol). TouchEmulator
     * acikken Input.dispatchMouseEvent yaniti donmez; yanit beklenmez, sira CDP kanalinda korunur. */
    await s.cdp('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    const fare = (type, x, y, buttons) => { s.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'mouse' }).catch(() => {}); return bekle(0); };
    const kaydir = async (x, y, dx, dy) => {
      await fare('mousePressed', x, y, 1);
      for (let i = 1; i <= 14; i++) { await fare('mouseMoved', x + dx * i / 14, y + dy * i / 14, 1); await bekle(16); }
      await fare('mouseReleased', x + dx, y + dy, 0);
      await bekle(1200);
    };
    p = await s.ev(ORTA('#hourlyForecast'));
    await kaydir(p.x + 60, p.y, -230, 4);
    d2 = await s.ev(DURUM);
    kontrol('K1 dokunmatik yatay jest: saatler kayar, sayfa ve sabit sutun yerinde', d2.sl - d.sl > 100 && Math.abs(d2.y - d.y) < 4 && Math.abs(d2.etiketX - d.etiketX) < 0.5, { sl: [d.sl, d2.sl], y: [d.y, d2.y], etiketX: [d.etiketX, d2.etiketX] });
    p = await s.ev(ORTA('#hourlyForecast'));
    await kaydir(p.x, p.y + 80, 4, -300);
    d3 = await s.ev(DURUM);
    kontrol('K2 dokunmatik dikey jest matris ustunde: sayfa kayar, saatler yerinde', d3.y - d2.y > 100 && Math.abs(d3.sl - d2.sl) < 2, { y: [d2.y, d3.y], sl: [d2.sl, d3.sl] });
    const hizaKaydirma = await s.ev(HIZA);
    kontrol('K3 kaydirma sonrasi hiza bozulmadi', hizaKaydirma.maks <= 0.5, hizaKaydirma);

    /* T) tasma */
    const tasma = {};
    for (const en of [320, 360, 390, 430]) {
      await s.cdp('Emulation.setDeviceMetricsOverride', { width: en, height: 844, deviceScaleFactor: 3, mobile: true });
      await bekle(600);
      tasma[en] = await s.ev(`(() => { const k = document.getElementById('hourlyForecast'); const g = k.firstElementChild.getBoundingClientRect().width;
        return { sayfa: document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth, gorunen: +(k.clientWidth / g).toFixed(2), hiza: ${HIZA}.maks }; })()`);
    }
    kontrol('T1 320-430 px sayfada yatay tasma yok, hiza tam', Object.values(tasma).every(t => t.sayfa <= 0 && t.hiza <= 0.5), tasma);
    kontrol('T2 360-430 px en az 2,4 saat gorunur (390 px >= 2,7)', [360, 390, 430].every(en => tasma[en].gorunen >= 2.4) && tasma[390].gorunen >= 2.7, tasma);

    /* R) kontrast, 390 px */
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    const kontrast = [];
    /* En basta: geri oku PASIF (soluk) durumda da olculur. */
    await s.ev(`document.getElementById('hourlyForecast').scrollLeft = 0`); await bekle(300);
    for (const sema of ['dark', 'light']) for (const tema of ['default', 'autumn', 'winter', 'spring', 'summer']) {
      await s.ev(`applyColorScheme(${JSON.stringify(sema)}); applyTheme(${JSON.stringify(tema)}); true`);
      await bekle(700);
      const k = await s.ev(DENETIM_IFADESI);
      const ihlal = (k.ihlal || []).filter(x => /#hourly(Matrix|Forecast|Labels|ScrollCue|Prev|Next)/.test(x.yol));
      kontrast.push({ sema, tema, tema2: await s.ev(`document.documentElement.dataset.theme`), ihlal: ihlal.length, ornek: ihlal.slice(0, 2).map(x => `${x.yol.slice(-60)} ${x.oran}`) });
    }
    kontrol('R1 acik/koyu x 5 tema: matris ve oklarda (pasif geri oku dahil) kontrast ihlali yok', kontrast.every(k => k.ihlal === 0 && k.tema2 === k.tema)
      && (await s.ev(`document.getElementById('hourlyPrev').getAttribute('aria-disabled')`)) === 'true', kontrast.filter(k => k.ihlal));
    await s.ev(`applyColorScheme('dark'); applyTheme('default'); true`);

    /* D) dil ve birim */
    const diller = {}, genislik = {};
    for (const dil of ['en', 'de', 'ru', 'tr']) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false })`);
      await bekleKosul(s, `activeLanguage === ${JSON.stringify(dil)} && document.querySelectorAll('#hourlyForecast > .gh-saat-sutun').length === 24`, 15000);
      await bekle(900);
      diller[dil] = await s.ev(`(() => ({ etiket: [...document.getElementById('hourlyLabels').children].map(e => e.textContent.trim()),
        ipucu: [...document.getElementById('hourlyLabels').children].map(e => e.title),
        sr: [...document.querySelectorAll('#hourlyForecast > div:first-child .sr-only')].map(e => e.textContent.trim()),
        ruzgar: document.querySelector('#hourlyForecast .gh-sh-ruzgar').lastChild.textContent,
        okEtiket: document.getElementById('hourlyNext').getAttribute('aria-label'),
        bolge: document.getElementById('hourlyForecast').getAttribute('aria-label'),
        kilavuz: [document.querySelector('#ghHelpCard .gh-yardim-simgeler').previousElementSibling.textContent.trim(),
          ...[...document.querySelectorAll('#ghHelpCard .gh-yardim-simgeler li > span:last-child')].map(e => e.textContent.trim())] }))()`);
      /* Kilavuz telefonda: liste iki sutun, kartta yatay tasma yok. */
      diller[dil].kilavuzYerlesim = await s.ev(`(() => { const o = document.getElementById('ghHelpOverlay'); o.classList.add('gh-acik');
        const kart = document.getElementById('ghHelpCard'), ogeler = [...kart.querySelectorAll('.gh-yardim-simgeler li')];
        const sutun = new Set(ogeler.map(e => Math.round(e.getBoundingClientRect().left))).size;
        const tasan = ogeler.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim());
        const sonuc = { sutun, tasan, kartTasma: kart.scrollWidth - kart.clientWidth, oge: ogeler.length };
        o.classList.remove('gh-acik'); return sonuc; })()`);
      genislik[dil] = {};
      for (const [en, mobil] of [[390, true], [1280, false], [320, true]]) {
        await s.cdp('Emulation.setDeviceMetricsOverride', { width: en, height: en > 800 ? 900 : 844, deviceScaleFactor: mobil ? 3 : 1, mobile: mobil });
        await bekle(600);
        genislik[dil][en] = await s.ev(ETIKET_OLC);
      }
      await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
      await bekle(400);
    }
    console.log('       etiket sutunu genisligi:', JSON.stringify(Object.fromEntries(Object.entries(genislik).map(([dl, g]) =>
      [dl, Object.fromEntries(Object.entries(g).map(([en, o]) => [en, [o.gen, o.enUzun, o.gorunen]]))]))));
    const sigdir = o => Math.abs(o.gen - (o.metin + o.dolgu)) <= 1.5 && o.ikiSatir.length === 0 && o.kesik.length === 0 && o.hiza <= 0.5;
    kontrol('G1 390 px ve masaustu: her dilde sutun = en uzun ad + dolgu (1,5 px), adlar tek satir, kesilen yok, hiza tam',
      Object.values(genislik).every(g => sigdir(g[390]) && sigdir(g[1280])), genislik.ru[390]);
    /* Simgeler dilden bagimsiz: sutun her dilde ayni (0,5 px) ve 390 px en az 3,3 saat gorunur. */
    const gen390 = Object.values(genislik).map(g => g[390].gen);
    kontrol('G2 simgeli satir adlari: sutun her dilde ayni, 390 px her dilde en az 3,3 saat',
      Object.values(genislik).every(g => g[390].gorunen >= 3.3) && Math.max(...gen390) - Math.min(...gen390) <= 0.5,
      Object.fromEntries(Object.entries(genislik).map(([dl, g]) => [dl, [g[390].gen, g[390].enUzun, g[390].gorunen]])));
    kontrol('G3 320 px: emniyet siniri (%50) asilmaz, ad kesilmez, hiza tam',
      Object.values(genislik).every(g => g[320].oran <= 0.501 && g[320].kesik.length === 0 && g[320].hiza <= 0.5), Object.fromEntries(Object.entries(genislik).map(([dl, g]) => [dl, g[320]])));
    const trHarf = /[çğışÇĞİŞ]/;
    kontrol('D1 EN/DE: satir adlari, ekran okuyucu adlari ve ok/bolge etiketleri cevrilmis', ['en', 'de'].every(dl =>
      diller[dl].etiket.every(t => !trHarf.test(t)) && diller[dl].ipucu.every(t => !trHarf.test(t)) && diller[dl].sr.every(t => !trHarf.test(t)) && !trHarf.test(diller[dl].okEtiket + diller[dl].bolge)
      && diller[dl].ipucu[2] && diller[dl].ipucu[2] !== 'Sıcaklık'), { en: diller.en.ipucu, de: diller.de.ipucu });
    kontrol('D5 simgeli satirlarda gorunen yazi yok, fare ipucu ve ekran okuyucu adi tam ad (4 dil)', ['tr', 'en', 'de', 'ru'].every(dl =>
      diller[dl].etiket.every((t, i) => diller[dl].ipucu[i] ? t === '' : /^(UV|AQI)$/.test(t)) && diller[dl].ipucu.filter(Boolean).length >= 10
      && diller[dl].sr.some(t => t.length > 0)) && diller.tr.sr.includes('Sıcaklık:') && diller.ru.sr.includes('Температура:') && diller.de.sr.includes('Temperatur:'),
      { tr: diller.tr.ipucu, ru: diller.ru.ipucu, srRu: diller.ru.sr.slice(1, 4) });
    kontrol('D6 kilavuz simge aciklamasi 4 dilde cevrilmis; telefonda 2 sutun, 16 oge, tasma yok', ['en', 'de'].every(dl => diller[dl].kilavuz.every(t => !trHarf.test(t)))
      && diller.ru.kilavuz.every(t => /[А-Яа-я]/.test(t) || /^(UV|AQI)/.test(t)) && diller.tr.kilavuz[0].startsWith('Saatlik tahmin tablosu')
      && ['tr', 'en', 'de', 'ru'].every(dl => diller[dl].kilavuz.length === 17 && diller[dl].kilavuzYerlesim.sutun === 2 && diller[dl].kilavuzYerlesim.oge === 16
        && diller[dl].kilavuzYerlesim.tasan.length === 0 && diller[dl].kilavuzYerlesim.kartTasma <= 0),
      { en: diller.en.kilavuz.slice(0, 4), ru: diller.ru.kilavuz.slice(0, 4), yerlesim: Object.fromEntries(Object.entries(diller).map(([dl, d]) => [dl, d.kilavuzYerlesim])) });
    kontrol('D2 RU: satir adi ipuclari Kiril, ruzgar birimi км/ч', diller.ru.ipucu.slice(1, 7).every(t => /[А-Яа-я]/.test(t)) && /км\/ч/.test(diller.ru.ruzgar) && /[А-Яа-я]/.test(diller.ru.okEtiket), diller.ru);
    kontrol('D3 TR geri donus (simgeli satirlarda ipucu tam Turkce ad)', diller.tr.ipucu.slice(2, 12).join('|') === 'Sıcaklık|Hissedilen|Yağış|Yağış riski|Basınç|Nem||Rüzgâr|Rüzgâr hamlesi|Rüzgâr yönü'
      && diller.tr.etiket[8] === 'UV' && diller.tr.okEtiket === 'Sonraki saatler', diller.tr.ipucu);
    await s.ev(`(() => { const t = document.getElementById('temperatureUnitSelect'), m = document.getElementById('distanceUnitSelect');
      t.value = 'f'; t.dispatchEvent(new Event('change')); m.value = 'mi'; m.dispatchEvent(new Event('change')); return true; })()`);
    await bekle(1200);
    const birim = await s.ev(`(() => ({ sicaklik: [...document.querySelectorAll('#hourlyForecast .gh-sh-sicaklik')].map(e => e.lastChild.textContent),
      his: document.querySelector('#hourlyForecast .gh-sh-his').lastChild.textContent,
      ruzgar: [...document.querySelectorAll('#hourlyForecast .gh-sh-ruzgar, #hourlyForecast .gh-sh-ani')].map(e => e.lastChild.textContent) }))()`);
    kontrol('D4 °F ve mph: her saat donusturuldu', birim.sicaklik.length === 24 && birim.sicaklik.every(t => /°F$/.test(t)) && /°F$/.test(birim.his) && birim.ruzgar.every(t => /mph$/.test(t)), { ilk: birim.sicaklik.slice(0, 3), ruzgar: birim.ruzgar.slice(0, 2) });
    await s.ev(`(() => { const t = document.getElementById('temperatureUnitSelect'), m = document.getElementById('distanceUnitSelect');
      t.value = 'c'; t.dispatchEvent(new Event('change')); m.value = 'km'; m.dispatchEvent(new Event('change')); return true; })()`);
    await bekle(1000);

    /* S) kosullu satirlar (sis + firtina) */
    const kosullu = await s.ev(`(() => {
      const d = JSON.parse(JSON.stringify(lastWeatherRenderSnapshot.cache.activeData));
      const i = nextHourlyIndex(d.hourly.time, new Date());
      d.hourly.cape = d.hourly.time.map((_, k) => k === i + 1 ? 3200 : 0);
      d.hourly.cloud_cover[i + 1] = 95;
      d.hourly.sis_uzlasisi = d.hourly.time.map((_, k) => k === i + 2 ? 'SIS' : null);
      d.hourly.sis_gorus_tahmini = d.hourly.time.map((_, k) => k === i + 2 ? 300 : null);
      renderHourly(d, null, {});
      return { satirlar: [...document.getElementById('hourlyLabels').children].map(e => e.title || e.textContent.trim()),
        firtina: document.querySelectorAll('#hourlyForecast .gh-sh-firtina .gh-saat-rozet').length,
        sis: [...document.querySelectorAll('#hourlyForecast .gh-sh-sis')].map(e => e.textContent.replace(/^Sis: /, '').trim()).filter(Boolean) };
    })()`);
    await bekle(400);
    const hizaKosullu = await s.ev(HIZA);
    kontrol('S1 firtina + sis satirlari cizildi ve hiza bozulmadi', kosullu.satirlar.includes('Fırtına') && kosullu.satirlar.includes('Sis') && kosullu.firtina === 1 && kosullu.sis.length === 1 && hizaKosullu.maks <= 0.5,
      { ...kosullu, hiza: hizaKosullu.maks });

    const hatali = s.sayfaHatalari.filter(x => !/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|kapsam disi saglayici/.test(x));
    kontrol('sayfa/konsol hatasi yok', hatali.length === 0, hatali.slice(0, 5));
  } finally { acik = null; await s.kapat(); clearTimeout(sinir); }
  console.log(hatalar.length ? `v10.9.03 saatlik matris DOM: FAIL (${hatalar.length}/${n}) -> ${hatalar.join(' | ')}` : `v10.9.03 saatlik matris DOM: PASS (${n} kontrol)`);
  process.exit(hatalar.length ? 1 : 0);
}
main().catch(async e => { console.error('HATA', e && e.stack || e); if (acik) await acik.kapat(); process.exit(1); });
