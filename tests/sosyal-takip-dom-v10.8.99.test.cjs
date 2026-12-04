'use strict';
// v10.8.99 Instagram / Facebook takip ekrani — gercek Chromium, KISA (iki tarayici oturumu).
// Saglayici yanitlari fixture'dir (Open-Meteo kotasi harcanmaz; v10.8.69 dersi).
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam olculur.
//   A) Telefon 390x844, TR, koyu, ilk ziyaret: rehber -> Anladim -> Rusca karti -> Tamam ->
//      5 sn -> takip ekrani. Ekran tum goruntu alanini kaplar, Tamam altta basparmak
//      hizasinda, bos yere dokunmak ve Esc kapatmaz, acik sema okunur, Tamam kapatir,
//      yenilemede bir daha cikmaz (sonraki acilista acik tema karti sirasini alir).
//   B) Masaustu 1366x768, RU, eski kullanici: acilistan ~5 sn sonra ortada kart, Tamam
//      kartin icinde altta; Gelecek/Gecmis karti ayni acilista yok; canli dil degisimi
//      EN/DE/TR; Rusca metinde Turkce harf yok.
// GH_EKRAN_DIZINI verilirse ekran goruntuleri yazilir.
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3517, LON = 27.9743, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const DAMGA = '2026-09-25-15-gun-v1';
const ANAHTAR = 'gh_duyuru_sosyal_takip_v1';
const EKRAN = process.env.GH_EKRAN_DIZINI || '';
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI,
  yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const KONUM = { lat: LAT, lon: LON, name: 'Bandırma', isDeviceLocation: false, selectionMode: 'manual',
  manualLabel: 'Bandırma', nameLanguage: 'tr', localizedNames: { tr: 'Bandırma' } };

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

// Sayfa her yuklendiginde (yenileme dahil) calisir; tohum YALNIZ ilk yuklemede yazilir.
const hazirlik = tohum => `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), ...tohum })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}
window.__ghKayit = [];
document.addEventListener('DOMContentLoaded', () => {
  window.__ghDcl = performance.now();
  const izle = (id, sinif) => {
    const el = document.getElementById(id); if (!el) return;
    let onceki = el.classList.contains(sinif);
    new MutationObserver(() => { const s = el.classList.contains(sinif);
      if (s !== onceki) { onceki = s; window.__ghKayit.push({ id, acik: s, t: performance.now() }); } })
      .observe(el, { attributes: true, attributeFilter: ['class'] });
  };
  izle('ghHelpOverlay', 'gh-acik'); izle('ghSosyalTakip', 'gh-acik');
  for (const id of ['ghRuscaDuyuruKarti', 'ghYenilikKarti', 'ghGecmisDuyuruKarti', 'ghGelecekDuyuruKarti']) izle(id, 'gh-gorunur');
});`;

const DURUM = `(() => { const ov = document.getElementById('ghSosyalTakip'); const r = e => { const b = e.getBoundingClientRect();
  return { x: b.left, y: b.top, w: b.width, h: b.height, alt: b.bottom, sag: b.right }; };
  return { acik: ov.classList.contains('gh-acik'), vw: innerWidth, vh: innerHeight, ov: r(ov),
    kart: r(document.getElementById('ghSosyalTakipKart')), tamam: r(document.getElementById('ghSosyalTakipTamam')),
    ig: r(document.getElementById('ghSosyalTakipInstagram')), fb: r(document.getElementById('ghSosyalTakipFacebook')),
    baslik: document.getElementById('ghSosyalTakipBaslik').textContent.trim(),
    metin: ov.innerText, anahtar: localStorage.getItem('${ANAHTAR}'),
    kilit: document.documentElement.classList.contains('gh-sosyal-acik'), inert: !!document.getElementById('appCardStack').inert,
    tasma: ov.scrollWidth > ov.clientWidth + 1, zemin: getComputedStyle(ov).backgroundColor,
    kayit: window.__ghKayit, dcl: window.__ghDcl, simdi: performance.now() }; })()`;

async function bekleKosul(s, ifade, ms, adim = 150) {
  const son = Date.now() + ms;
  for (;;) {
    const v = await s.ev(ifade);
    if (v && !v.__hata) return v;
    if (Date.now() > son) return null;
    await bekle(adim);
  }
}
async function dokun(s, x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await s.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}
async function ekranAl(s, ad) {
  if (!EKRAN) return;
  const { data } = await s.cdp('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(EKRAN, { recursive: true });
  fs.writeFileSync(path.join(EKRAN, ad), Buffer.from(data, 'base64'));
}
async function yenidenYukle(s) {
  await s.cdp('Page.reload', { ignoreCache: true });
  await bekle(800);
  return bekleKosul(s, `document.readyState === 'complete' && typeof getWeather === 'function' && !!window.__ghKayit`, 30000);
}

let acikSurucu = null;
async function oturum(secenek, govde) {
  const s = await surucuBaslat(secenek);
  acikSurucu = s;
  try { await govde(s); } finally { acikSurucu = null; await s.kapat(); }
}
for (const sinyal of ['SIGINT', 'SIGTERM']) {
  process.on(sinyal, () => { (acikSurucu ? acikSurucu.kapat() : Promise.resolve()).finally(() => process.exit(130)); });
}

async function main() {
  const hedef = process.env.GH_HEDEF || 'yerel';
  const sinir = setTimeout(() => {
    console.error('sosyal-takip-dom: ic zaman siniri (240 sn) doldu');
    (acikSurucu ? acikSurucu.kapat() : Promise.resolve()).finally(() => process.exit(2));
  }, 240000);
  const satirlar = [];

  // ---- A: telefon, TR, ilk ziyaret ------------------------------------------------------
  await oturum({ hedef, dil: 'tr', oncedenEnjekte: hazirlik({}) }, async s => {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    ok(/^v10\.8\.99/.test(surum), `A: hedef surum v10.8.99 olmali (DOM: ${surum})`);
    const rehber = await bekleKosul(s, `document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`, 15000);
    ok(rehber, 'A: ilk ziyarette rehber acildi');
    let d = await s.ev(DURUM);
    ok(!d.acik && !d.kayit.some(k => k.id === 'ghRuscaDuyuruKarti'), 'A: rehber acikken Rusca karti ve takip ekrani yok');
    await s.ev(`document.getElementById('ghHelpOk').click()`);
    const rusca = await bekleKosul(s, `document.getElementById('ghRuscaDuyuruKarti').classList.contains('gh-gorunur')`, 6000);
    ok(rusca, 'A: rehber kapaninca Rusca karti geldi');
    await bekle(3000);
    d = await s.ev(DURUM);
    ok(!d.acik, 'A: Rusca karti acikken takip ekrani bekler');
    const t0 = await s.ev(`(() => { document.getElementById('ghRuscaDuyuruTamam').click(); return performance.now(); })()`);
    const acildi = await bekleKosul(s, `document.getElementById('ghSosyalTakip').classList.contains('gh-acik')`, 12000, 100);
    ok(acildi, 'A: Rusca karti gecilince takip ekrani acildi');
    d = await s.ev(DURUM);
    const acilis = d.kayit.find(k => k.id === 'ghSosyalTakip' && k.acik);
    const gecikme = acilis ? acilis.t - t0 : NaN;
    satirlar.push(`A gecikme Rusca Tamam -> takip ekrani: ${Math.round(gecikme)} ms`);
    ok(gecikme >= 4900 && gecikme <= 7000, `A: gecikme ~5 sn olmali (olculen ${Math.round(gecikme)} ms)`);
    ok(d.ov.x === 0 && d.ov.y === 0 && Math.round(d.ov.w) === d.vw && Math.round(d.ov.h) === d.vh, `A: ekran tum goruntu alanini kaplar ${JSON.stringify(d.ov)} / ${d.vw}x${d.vh}`);
    ok(d.tamam.y >= d.vh * 0.8 && d.tamam.alt <= d.vh && d.tamam.alt >= d.vh - 40, `A: Tamam ekranin altinda basparmak hizasinda ${JSON.stringify(d.tamam)}`);
    ok(d.tamam.w >= d.vw * 0.85 && d.tamam.h >= 48, `A: Tamam genis ve en az 48 px ${JSON.stringify(d.tamam)}`);
    ok(d.ig.h >= 48 && d.fb.h >= 48 && d.ig.alt <= d.tamam.y && d.fb.alt <= d.tamam.y && d.ig.y >= 0, 'A: iki hesap dugmesi gorunur, Tamam ile cakismaz');
    ok(d.baslik === 'Bizi takip edin!' && /Instagram’da takip et/.test(d.metin) && /Facebook’ta takip et/.test(d.metin), `A: TR metin (${d.baslik})`);
    ok(d.kilit && d.inert && !d.tasma, 'A: arka sayfa kilitli/inert, yatay tasma yok');
    ok(d.zemin === 'rgb(11, 19, 36)', `A: koyu zemin opak (${d.zemin})`);
    const kaplar = await s.ev(`[[195, 30], [10, ${Math.round(d.vh * 0.45)}], [380, 300]].every(([x, y]) => document.getElementById('ghSosyalTakip').contains(document.elementFromPoint(x, y)))`);
    ok(kaplar === true, 'A: kosedeki/kenardaki noktalar ekrana ait (arkadaki sayfaya dokunulamaz)');
    await ekranAl(s, 'telefon-koyu-tr.png');
    await bekle(1000);
    await dokun(s, 8, Math.round(d.vh * 0.45));
    await s.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await s.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await bekle(400);
    d = await s.ev(DURUM);
    ok(d.acik && d.anahtar === null, 'A: bos yere dokunmak ve Esc kapatmaz, gorulmus sayilmaz');
    await s.ev(`selectColorScheme('light')`);
    await bekle(300);
    d = await s.ev(DURUM);
    ok(d.zemin === 'rgb(244, 248, 251)', `A: acik semada zemin (${d.zemin})`);
    await ekranAl(s, 'telefon-acik-tr.png');
    await s.ev(`selectColorScheme('dark')`);
    await dokun(s, Math.round(d.tamam.x + d.tamam.w / 2), Math.round(d.tamam.y + d.tamam.h / 2));
    await bekle(300);
    d = await s.ev(DURUM);
    ok(!d.acik && /^tamam:\d+$/.test(d.anahtar || ''), `A: Tamam kapatir ve isaretler (${d.anahtar})`);
    ok(!d.kilit && !d.inert, 'A: kilit ve inert geri alindi');
    const yuklendi = await yenidenYukle(s);
    ok(yuklendi, 'A: yenileme sonrasi sayfa hazir');
    await bekle(9000);
    d = await s.ev(DURUM);
    ok(!d.acik && !d.kayit.some(k => k.id === 'ghSosyalTakip'), 'A: ikinci acilista takip ekrani cikmaz');
    // Acik tema karti veri yenilemesi bitmeden cikmaz (v10.8.45 kurali); yuklemeyi bekle.
    const tema = await bekleKosul(s, `window.__ghKayit.some(k => k.id === 'ghYenilikKarti' && k.acik)`, 30000, 250);
    ok(tema, 'A: ikinci acilista sira acik tema kartinda (zincir devam ediyor)');
  });

  // ---- B: masaustu, RU, eski kullanici ----------------------------------------------------
  await oturum({ hedef, dil: 'ru', oncedenEnjekte: hazirlik({ gercek_hava_language: 'ru', gh_yardim_gorulen: DAMGA,
    gh_duyuru_rusca_v1: '1', gh_duyuru_acik_tema_v2: '1' }) }, async s => {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    const acildi = await bekleKosul(s, `document.getElementById('ghSosyalTakip').classList.contains('gh-acik')`, 15000, 100);
    ok(acildi, 'B: eski kullanicida takip ekrani acildi');
    await bekle(400);
    let d = await s.ev(DURUM);
    const acilis = d.kayit.find(k => k.id === 'ghSosyalTakip' && k.acik);
    const sure = acilis ? acilis.t - d.dcl : NaN;
    satirlar.push(`B acilis (DOMContentLoaded -> takip ekrani): ${Math.round(sure)} ms`);
    ok(sure >= 4500 && sure <= 12000, `B: acilistan ~5 sn sonra (olculen ${Math.round(sure)} ms)`);
    ok(!d.kayit.some(k => ['ghRuscaDuyuruKarti', 'ghYenilikKarti', 'ghGecmisDuyuruKarti', 'ghGelecekDuyuruKarti'].includes(k.id) && k.acik),
      `B: ayni acilista baska kart yok ${JSON.stringify(d.kayit)}`);
    ok(d.baslik === 'Подписывайтесь на нас!', `B: RU baslik (${d.baslik})`);
    ok(!/[çğıöşüÇĞİÖŞÜ]/.test(d.metin), 'B: RU metinde Turkce harf yok');
    const latin = (d.metin.match(/[A-Za-z]+/g) || []).filter(w => !['RoseSun', 'Weather', 'Instagram', 'Facebook'].includes(w));
    ok(latin.length === 0, `B: RU metinde Latin kalinti yok (${latin.join(',')})`);
    const ortaX = d.kart.x + d.kart.w / 2, ortaY = d.kart.y + d.kart.h / 2;
    ok(Math.abs(ortaX - d.vw / 2) < 2 && Math.abs(ortaY - d.vh / 2) < 40 && d.kart.w <= 520, `B: masaustunde ortada kart ${JSON.stringify(d.kart)}`);
    ok(d.tamam.y > d.fb.alt && d.tamam.alt <= d.kart.alt - 20 && d.tamam.x >= d.kart.x && d.tamam.sag <= d.kart.sag, `B: Tamam kartin icinde altta ${JSON.stringify(d.tamam)}`);
    ok(d.ov.w === d.vw && d.ov.h === d.vh && d.zemin === 'rgb(2, 6, 23)', `B: zemin yine tum ekran ve OPAK (${d.zemin})`);
    await ekranAl(s, 'masaustu-koyu-ru.png');
    for (const [dil, baslik, ig] of [['en', 'Follow us!', 'Follow on Instagram'], ['de', 'Folge uns!', 'Auf Instagram folgen'], ['tr', 'Bizi takip edin!', 'Instagram’da takip et']]) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false })`);
      await bekle(400);
      d = await s.ev(DURUM);
      ok(d.baslik === baslik && d.metin.includes(ig), `B: canli dil degisimi ${dil}: ${d.baslik}`);
      if (dil !== 'tr') ok(!/[çğışÇĞİŞ]/.test(d.metin), `B: ${dil} metinde Turkce harf yok`);
    }
    await ekranAl(s, 'masaustu-koyu-tr.png');
    await dokun(s, Math.round(d.tamam.x + d.tamam.w / 2), Math.round(d.tamam.y + d.tamam.h / 2));
    await bekle(300);
    d = await s.ev(DURUM);
    ok(!d.acik && /^tamam:/.test(d.anahtar || ''), 'B: Tamam kapatir');
  });

  clearTimeout(sinir);
  for (const satir of satirlar) console.log('  ' + satir);
  if (hatalar.length) {
    console.error(`sosyal-takip-dom-v10.8.99 (${hedef}): ${hatalar.length}/${kontrol} kontrol KALDI`);
    for (const h of hatalar) console.error('  - ' + h);
    process.exit(1);
  }
  console.log(`Sosyal takip tam ekran DOM (v10.8.99, ${hedef}): PASS (${kontrol} kontrol)`);
}

main().catch(async e => {
  console.error('sosyal-takip-dom: beklenmeyen hata:', e && e.stack || e);
  if (acikSurucu) { try { await acikSurucu.kapat(); } catch {} }
  process.exit(1);
});
