// v10.8.97 mobil kaydirma ve kart tasima — gercek Chromium, yeni ve eski (?kaydirma=eski) yol.
// Dokunma girdisi TouchEmulator yolundan gelir: fare olayi tarayici surecinde dokunma olayina ve
// kaydirma/uzun basma jestine cevrilir (compositor, touch-action ve engelleyici dinleyici kurallari
// isler). Bu bir Android/Firefox fiziksel jest testi DEGILDIR; iptal senaryosu pointercancel'i DOM'dan
// gonderir (taniticisi gercek dokunmanin pointerId'si).
//   S1 dikey kaydirma  S2 uzun bas-tasi-birak  S3 iptal  S4 yatay saatlik  S5 2 sn dolmadan hareket
//   S6 En uste don + sabit durum cubugu   K kaydirma isareti / buzlu cam / neon (yalniz yeni yol)
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam.
const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');
const REPO = path.resolve(__dirname, '..');
const bekle = ms => new Promise(r => setTimeout(r, ms));
const HAZIRLIK = '?v=1&from=gecmis&lang=tr&scheme=dark&theme=auto&src=manual&lat=40.3520&lon=27.9767&name=Bandırma&tz=Europe/Istanbul';

async function kur(ek = '') {
  const hedef = process.env.GH_HEDEF || '';
  const server = hedef ? null : await startServer(REPO);
  const url = `${hedef ? hedef.replace(/\/?$/, '/') : `http://127.0.0.1:${server.address().port}/`}${HAZIRLIK}${ek}`;
  const b = await startBrowser(url);
  const olaylar = [];
  b.ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method) olaylar.push(m); });
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await b.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
  await b.send('Page.reload', {}); await bekle(1500); await b.ensureReady();
  for (let i = 0; i < 60; i++) { const ok = await b.evalp(`!!document.getElementById('temp')?.textContent?.match(/\\d/) && !document.getElementById('appCardStack').classList.contains('gh-yenileniyor')`); if (ok) break; await bekle(500); }
  await bekle(2500);
  await b.evalp(KAPAT); await bekle(800); await b.evalp(KAPAT);
  await b.evalp(`window.__ghPid = null; addEventListener('pointerdown', e => { window.__ghPid = e.pointerId; window.__ghPtype = e.pointerType; }, true); window.__ghTm = []; document.addEventListener('touchmove', e => window.__ghTm.push(e.cancelable), { passive: true, capture: true });`);
  return { b, server, olaylar };
}

// TouchEmulator acikken Input.dispatchMouseEvent yaniti donmuyor (olay yine de islenir, olculdu):
// yanit beklenmez, sira CDP kanalinda korunur.
// Ilk ziyaret kartlari (yardim, duyurular) gecikmeli acilir; her senaryodan once yeniden kapatilir.
const KAPAT = `(() => { for (const [k, d] of [['ghYenilikKarti','ghYenilikKapat'],['ghGecmisDuyuruKarti','ghGecmisDuyuruKapat'],['ghGelecekDuyuruKarti','ghGelecekDuyuruKapat'],['ghRuscaDuyuruKarti','ghRuscaDuyuruKapat']]) { const el = document.getElementById(k); if (el?.classList.contains('gh-gorunur')) (document.getElementById(d) || el.querySelector('.gh-yk-kapat'))?.click(); } const y = document.getElementById('ghHelpOverlay'); if (y?.classList.contains('gh-acik')) document.getElementById('ghHelpClose')?.click(); })()`;
const fare = (b, type, x, y, buttons) => { b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'mouse' }).catch(() => {}); return bekle(0); };
async function surukle(b, x, y0, x1, y1, adim = 12, araMs = 16) {
  for (let i = 1; i <= adim; i++) { await fare(b, 'mouseMoved', x + (x1 - x) * i / adim, y0 + (y1 - y0) * i / adim, 1); await bekle(araMs); }
}
const durum = b => b.evalp(`({ y: Math.round(scrollY), aktif: !!document.querySelector('.gh-card-drag-active'), arming: !!document.querySelector('.gh-sort-arming'), govde: document.body.classList.contains('gh-card-dragging'), isaret: !!document.querySelector('#appCardStack > .gh-card-drop-marker'), sira: [...document.getElementById('appCardStack').children].map(e => e.dataset?.ghSortId).filter(Boolean).join(','), kayit: localStorage.getItem('gh_card_order_v1') || localStorage.getItem(Object.keys(localStorage).find(k => /card.*order/i.test(k)) || '') })`);
// Kartin ici: etkilesimsiz ve gorunur bir nokta
const noktaBul = (b, secici) => b.evalp(`(() => { const el = document.querySelector(${JSON.stringify(secici)}); if (!el) return null; const r = el.getBoundingClientRect();
  const etk = "button,a,input,select,textarea,label,[role='button'],[contenteditable='true'],.drag-scroll,.rs79-scroll";
  for (let dy = 14; dy < Math.min(r.height - 6, 400); dy += 9) for (let dx = 14; dx < r.width - 14; dx += 23) { const x = r.left + dx, y = r.top + dy; if (y < 110 || y > innerHeight - 110) continue; const h = document.elementFromPoint(x, y); if (h && el.contains(h) && !h.closest(etk)) return { x: Math.round(x), y: Math.round(y) }; } return null; })()`);
const kartaGit = (b, secici, hedefY = 300) => b.evalp(`(() => { ${KAPAT}; const el = document.querySelector(${JSON.stringify(secici)}); window.scrollBy({ top: el.getBoundingClientRect().top - ${hedefY}, behavior: 'instant' }); return Math.round(scrollY); })()`);

async function senaryolar(b) {
  const sonuc = []; const kontrol = (ad, kosul, ayrinti) => sonuc.push({ ad, gecti: !!kosul, ayrinti });
  // S1 normal dikey kaydirma (kartin ustunden baslar)
  await b.evalp(`scrollTo({ top: 0, behavior: 'instant' })`); await bekle(400);
  await kartaGit(b, '#currentWeather', 120); await bekle(300);
  let p = await noktaBul(b, '#currentWeather'); let d0 = await durum(b);
  await fare(b, 'mousePressed', p.x, p.y, 1); await surukle(b, p.x, p.y, p.x, p.y - 420, 16, 16); await fare(b, 'mouseReleased', p.x, p.y - 420, 0); await bekle(1200);
  let d1 = await durum(b);
  kontrol('S1 dikey kaydırma sayfayı kaydırır', d1.y - d0.y > 150 && !d1.aktif && !d1.arming && d1.sira === d0.sira, { once: d0.y, sonra: d1.y });
  // S2 uzun bas -> tasi -> birak
  // Ust komsu kartin tamami gorunsun: hedef nokta onun ortasinin USTUNDE kalmali.
  const onceki = await b.evalp(`(() => { const s = [...document.getElementById('appCardStack').children].filter(e => e.dataset?.ghSortId && e.offsetParent); const i = s.indexOf(document.getElementById('carWashingContainer')); return s[i-1].id; })()`);
  await kartaGit(b, '#' + onceki, 140); await bekle(500);
  p = await noktaBul(b, '#carWashingContainer'); d0 = await durum(b);
  const hedef = await b.evalp(`(() => { const r = document.getElementById(${JSON.stringify(onceki)}).getBoundingClientRect(); return Math.round(Math.min(r.top + 12, r.top + r.height / 2 - 10)); })()`);
  await fare(b, 'mousePressed', p.x, p.y, 1); await bekle(2350);
  const dAkt = await durum(b);
  await surukle(b, p.x, p.y, p.x, hedef, 14, 24); await bekle(250);
  const dTasi = await durum(b);
  await fare(b, 'mouseReleased', p.x, hedef, 0); await bekle(600);
  const dBit = await durum(b);
  const sira0 = d0.sira.split(','), sira1 = dBit.sira.split(',');
  kontrol('S2a uzun basma taşımayı başlatır', dAkt.aktif && dAkt.govde && dAkt.isaret, dAkt);
  kontrol('S2b taşıma sırasında sayfa kaymaz', Math.abs(dTasi.y - dAkt.y) <= 3, { aktifY: dAkt.y, tasiY: dTasi.y });
  kontrol('S2c bırakınca sıra değişir ve kaydedilir', sira1.indexOf('carwash') < sira0.indexOf('carwash') && JSON.parse(dBit.kayit || '[]').indexOf('carwash') === sira1.indexOf('carwash'), { once: d0.sira, sonra: dBit.sira, hedef, onceki });
  kontrol('S2d bırakma temizliği', !dBit.aktif && !dBit.govde && !dBit.isaret && !dBit.arming, dBit);
  // S3 iptal (pointercancel DOM olayi; taniticisi gercek dokunmanin pointerId'si)
  await kartaGit(b, '#clothingContainer', 330); await bekle(500);
  p = await noktaBul(b, '#clothingContainer'); d0 = await durum(b);
  await fare(b, 'mousePressed', p.x, p.y, 1); await bekle(2350);
  await surukle(b, p.x, p.y, p.x, p.y - 160, 8, 24);
  const dAkt3 = await durum(b);
  await b.evalp(`window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: window.__ghPid, pointerType: 'touch', bubbles: true }))`); await bekle(300);
  const dIpt = await durum(b);
  await fare(b, 'mouseReleased', p.x, p.y - 160, 0); await bekle(400);
  const dIpt2 = await durum(b);
  kontrol('S3 iptal sırayı geri alır ve temizler', dAkt3.aktif && !dIpt.aktif && !dIpt.govde && !dIpt.isaret && dIpt.sira === d0.sira && dIpt2.sira === d0.sira, { aktif: dAkt3.aktif, ptype: await b.evalp('window.__ghPtype'), once: d0.sira, sonra: dIpt2.sira });
  // S4 yatay saatlik kaydirma
  await kartaGit(b, '#hourlyForecastContainer', 260); await bekle(500);
  const h = await b.evalp(`(() => { const el = document.getElementById('hourlyForecast'); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width * .75), y: Math.round(r.top + Math.min(60, r.height / 2)), sl: el.scrollLeft }; })()`);
  d0 = await durum(b);
  await fare(b, 'mousePressed', h.x, h.y, 1); await surukle(b, h.x, h.y, h.x - 230, h.y + 4, 14, 16); await fare(b, 'mouseReleased', h.x - 230, h.y + 4, 0); await bekle(900);
  const sl1 = await b.evalp(`document.getElementById('hourlyForecast').scrollLeft`); d1 = await durum(b);
  kontrol('S4 yatay saatlik kaydırma', sl1 - h.sl > 100 && Math.abs(d1.y - d0.y) < 30 && !d1.aktif, { scrollLeft: [h.sl, sl1], y: [d0.y, d1.y] });
  // S5 kisa basili tutup kaydirma (2 sn dolmadan): tasima baslamaz
  await kartaGit(b, '#windowCleaningContainer', 330); await bekle(500);
  p = await noktaBul(b, '#windowCleaningContainer'); d0 = await durum(b);
  await fare(b, 'mousePressed', p.x, p.y, 1); await bekle(900); await surukle(b, p.x, p.y, p.x, p.y - 260, 12, 16); await fare(b, 'mouseReleased', p.x, p.y - 260, 0); await bekle(900);
  d1 = await durum(b);
  kontrol('S5 2 sn dolmadan hareket taşıma başlatmaz', !d1.aktif && !d1.arming && d1.sira === d0.sira, { y: [d0.y, d1.y], sayfaKaydi: d1.y !== d0.y });
  // S6 En uste don + sabit cubuk
  await b.evalp(KAPAT); await b.evalp(`scrollTo({ top: 2200, behavior: 'instant' })`); await bekle(700); await b.evalp(KAPAT); await bekle(400);
  const ust = await b.evalp(`(() => { const btn = document.getElementById('ghScrollTop'); const r = btn.getBoundingClientRect(); const sb = getComputedStyle(document.getElementById('statusBox')); return { gorunur: btn.classList.contains('gh-gorunur'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), sbPos: sb.position, sbTop: sb.top }; })()`);
  await fare(b, 'mousePressed', ust.x, ust.y, 1); await bekle(60); await fare(b, 'mouseReleased', ust.x, ust.y, 0); await bekle(1800);
  const yUst = await b.evalp('Math.round(scrollY)');
  kontrol('S6 En üste dön dokunması ve sabit durum çubuğu', ust.gorunur && yUst < 10 && ust.sbPos === 'fixed', { ...ust, sonraY: yUst });
  return sonuc;
}

async function bolge(b, olaylar) {
  olaylar.length = 0;
  await b.send('LayerTree.enable', {});
  await b.evalp(`scrollTo({ top: 0, behavior: 'instant' })`); await bekle(1500);
  const ag = [...olaylar].reverse().find(m => m.method === 'LayerTree.layerTreeDidChange' && m.params.layers);
  await b.send('LayerTree.disable', {});
  if (!ag) return { hata: 'layerTreeDidChange gelmedi' };
  const r = ag.params.layers.flatMap(l => (l.scrollRects || []).filter(s => s.type === 'TouchEventHandler').map(s => ({ katman: l.layerId, ...s.rect })));
  const belge = await b.evalp(`({ genislik: document.documentElement.scrollWidth, yukseklik: document.documentElement.scrollHeight, yigin: (() => { const r = document.getElementById('appCardStack').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; })() })`);
  const alan = r.reduce((t, x) => t + x.width * x.height, 0);
  return { dikdortgen: r.length, alanPx: alan, belgeAlanPx: belge.genislik * belge.yukseklik, oran: +(alan / (belge.genislik * belge.yukseklik)).toFixed(3), ornek: r.slice(0, 4), belge };
}


// K: kaydirma isareti, dugme cami, baslik cami, neon durumu (gercek dokunma kaydirmasi sirasinda)
async function isaret(b) {
  await b.evalp(`scrollTo({ top: 900, behavior: 'instant' })`); await bekle(1200);
  const p = await b.evalp(`(() => { const el = document.getElementById('currentWeather') || document.getElementById('appCardStack'); return { x: 195, y: 600 }; })()`);
  await fare(b, 'mousePressed', p.x, p.y, 1);
  await surukle(b, p.x, p.y, p.x, p.y - 300, 12, 16);
  const surerken = await b.evalp(`({ isaret: document.documentElement.classList.contains('gh-kaydirma-suruyor'), dugme: getComputedStyle(document.getElementById('ghScrollTop')).backdropFilter, neon: document.getAnimations().filter(a => a.animationName === 'neon-soft-pulse').map(a => a.playState).join(',') })`);
  await fare(b, 'mouseReleased', p.x, p.y - 300, 0); await bekle(2000);
  const sonra = await b.evalp(`({ isaret: document.documentElement.classList.contains('gh-kaydirma-suruyor'), dugme: getComputedStyle(document.getElementById('ghScrollTop')).backdropFilter, neon: document.getAnimations().filter(a => a.animationName === 'neon-soft-pulse').map(a => a.playState).join(','), baslik: getComputedStyle(document.getElementById('appHeader')).backdropFilter, ipucu: getComputedStyle(document.getElementById('hourlyScrollCue')).backdropFilter, oznitelik: document.documentElement.dataset.ghKaydirma || null })`);
  return { surerken, sonra };
}

(async () => {
  const sonuc = []; let kalan = 0;
  for (const [yol, ek] of [['yeni', ''], ['eski', '&kaydirma=eski']]) {
    const { b, server, olaylar } = await kur(ek);
    try {
      const surum = await b.evalp(`document.getElementById('ghVersionLine')?.textContent`);
      const bolgeSonuc = await bolge(b, olaylar);
      const senaryo = await senaryolar(b);
      const k = await isaret(b);
      const tm = await b.evalp(`(() => { const t = window.__ghTm; return { toplam: t.length, iptalEdilebilir: t.filter(Boolean).length }; })()`);
      if (yol === 'yeni') {
        senaryo.push({ ad: 'K1 kaydırma sürerken işaret + düğme camı yok (v10.8.98: neon durağan, animasyonsuz)', gecti: k.surerken.isaret && k.surerken.dugme === 'none' && k.surerken.neon === '', ayrinti: k.surerken });
        senaryo.push({ ad: 'K2 durunca işaret kalkar, cam geri gelir; başlık/ipucu camı yok', gecti: !k.sonra.isaret && k.sonra.dugme === 'blur(6px)' && k.sonra.neon === '' && k.sonra.baslik === 'none' && k.sonra.ipucu === 'none', ayrinti: k.sonra });
      } else {
        senaryo.push({ ad: 'K3 eski kaydırma yolu (işaret yok, camlar sürer; v10.8.98: neon her iki yolda durağan)', gecti: !k.surerken.isaret && k.surerken.dugme === 'blur(6px)' && k.surerken.neon === '' && k.sonra.baslik === 'blur(10px)' && k.sonra.ipucu === 'blur(8px)' && (process.env.GH_HEDEF ? k.sonra.oznitelik === 'eski' : true), ayrinti: k });
      }
      for (const x of senaryo) { console.log(`${x.gecti ? 'GEÇTİ' : 'KALDI'} [${yol}] ${x.ad}  ${JSON.stringify(x.ayrinti)}`); if (!x.gecti) kalan += 1; }
      console.log(`[${yol}] sürüm ${surum} | dokunma dinleyici bölgesi ${JSON.stringify({ dikdortgen: bolgeSonuc.dikdortgen, belgeOrani: bolgeSonuc.oran, hata: bolgeSonuc.hata })} | touchmove ${JSON.stringify(tm)} | sayfa hatası ${b.pageErrors.length}`);
      if (b.pageErrors.length) { kalan += 1; console.log('  hata:', b.pageErrors.slice(0, 3).join(' / ')); }
      sonuc.push(...senaryo);
    } finally { await b.close(); server?.close(); }
  }
  console.log(`MOBİL KAYDIRMA DOM v10.8.97: ${kalan ? 'KALDI' : 'GEÇTİ'} — ${sonuc.length - kalan}/${sonuc.length} kontrol`);
  process.exit(kalan ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
