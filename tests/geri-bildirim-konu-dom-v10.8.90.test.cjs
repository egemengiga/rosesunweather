// v10.8.90 geri bildirim e-posta konusu — gercek Chromium testi.
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam olculur.
//   - Acilistan sonra #feedbackEmailLink konusu = "RoseSun Weather <rozet surumu> Geri Bildirimi"
//   - TR/EN/DE dil degisiminde konu ve alici ayni kalir (konu bilincli olarak Turkce)
//   - Gercek fare tiklamasi aninda tarayicinin acacagi mailto ayni konuyu tasir
//     (tiklama yakalanip preventDefault ile durdurulur; e-posta istemcisi acilmaz, posta gitmez)
//   - Sayfa hatasi yok. GH_BEKLENEN_SURUM verilirse rozet ona esit olmalidir.
// GH_EKRAN_DIZINI verilirse alt bolumun (390/1280 px, koyu/acik) PNG goruntuleri kaydedilir.
const fs = require('node:fs');
const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');

const ALICI = 'mailto:contact@rosesunweather.com';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let checks = 0;
const hatalar = [];
const check = (condition, message) => { checks += 1; if (!condition) hatalar.push(message); };

async function main() {
  const root = path.resolve(__dirname, '..');
  const hedef = process.env.GH_HEDEF || '';
  const server = hedef ? null : await startServer(root);
  const url = hedef || `http://127.0.0.1:${server.address().port}/`;
  const browser = await startBrowser(url);
  const { send, evalp } = browser;
  const ozet = { url };
  try {
    for (let i = 0; i < 60; i++) {
      if (await evalp(`typeof updateContactControlsI18n === 'function' && document.readyState === 'complete'`).catch(() => false)) break;
      await wait(500);
    }
    // Ilk yuklemedeki olasi service worker yenilemesi ve acilis katmanlari oturdu mu
    for (let i = 0; i < 16; i++) {
      if (await evalp(`!!document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`)) break;
      await wait(500);
    }
    // Yardim penceresi ve duyuru kartlari gec acilabilir; her etkilesimden once kapatilir.
    const katmanlariKapat = async () => {
      const k = await evalp(`(() => { const k = []; if (document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')) { document.getElementById('ghHelpClose').click(); k.push('yardim'); }
        for (const [kart, d] of [['ghYenilikKarti','ghYenilikKapat'],['ghGecmisDuyuruKarti','ghGecmisDuyuruKapat'],['ghGelecekDuyuruKarti','ghGelecekDuyuruKapat'],['ghRuscaDuyuruKarti','ghRuscaDuyuruKapat']])
          if (document.getElementById(kart)?.classList.contains('gh-gorunur')) { document.getElementById(d)?.click(); k.push(kart); } return k; })()`);
      if (k.length) { (ozet.kapatilan ||= []).push(...k); await wait(400); }
    };
    await katmanlariKapat();

    const oku = () => evalp(`(() => { const a = document.getElementById('feedbackEmailLink'); const h = a.getAttribute('href') || '';
      return { rozet: document.getElementById('ghVersionLine')?.textContent.trim() || null, title: document.title, href: h,
        alici: h.split('?')[0], konu: decodeURIComponent(h.split('?subject=')[1] || ''), metin: a.textContent.trim(), aria: a.getAttribute('aria-label') }; })()`);
    const ilk = await oku();
    Object.assign(ozet, { rozet: ilk.rozet, title: ilk.title, href: ilk.href, konu: ilk.konu });
    check(/^v\d+\.\d+\.\d+$/.test(ilk.rozet || ''), `rozet surumu okunamadi: ${ilk.rozet}`);
    if (process.env.GH_BEKLENEN_SURUM) check(ilk.rozet === process.env.GH_BEKLENEN_SURUM, `hedef surum ${process.env.GH_BEKLENEN_SURUM} degil: ${ilk.rozet}`);
    check(ilk.title.includes(ilk.rozet), `title (${ilk.title}) rozetle (${ilk.rozet}) ayni surumu tasimiyor`);
    check(ilk.konu === `RoseSun Weather ${ilk.rozet} Geri Bildirimi`, `konu beklenmedik: "${ilk.konu}"`);
    check(ilk.alici === ALICI, `alici degisti: ${ilk.alici}`);
    check(!/Ger(ç|%C3%A7)ek/.test(ilk.href), 'eski marka konusu hala href te');

    for (const [lang, metin, aria] of [['en', 'Send feedback', 'Send feedback by email'], ['de', 'Feedback senden', null], ['tr', 'Geri bildirim gönder', 'E-posta ile geri bildirim gönder']]) {
      await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: false }); true`);
      await wait(150);
      const d = await oku();
      check(d.href === ilk.href, `${lang}: href degisti (${d.href})`);
      check(d.metin === metin, `${lang}: baglanti metni "${d.metin}"`);
      if (aria) check(d.aria === aria, `${lang}: aria-label "${d.aria}"`);
    }

    // Gercek fare tiklamasi: tarayicinin acacagi adres yakalanir, istemci acilmaz.
    await evalp(`(() => { window.__mailto = null; document.addEventListener('click', e => { const a = e.target.closest('#feedbackEmailLink'); if (a) { window.__mailto = a.href; e.preventDefault(); } }, true); return true; })()`);
    let nokta = null;
    for (let i = 0; i < 20 && !nokta; i++) {
      await katmanlariKapat();
      const n = await evalp(`(() => { const el = document.getElementById('feedbackEmailLink'); el.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      await wait(250);
      if (await evalp(`(() => { const el = document.elementFromPoint(${n.x}, ${n.y}); return !!(el && el.closest('#feedbackEmailLink')); })()`)) nokta = n;
    }
    check(nokta, 'tiklama noktasi geri bildirim baglantisina dusmuyor');
    if (!nokta) throw new Error('tiklanabilir nokta yok');
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: nokta.x, y: nokta.y, button: 'left', clickCount: 1 });
    await wait(300);
    const tiklanan = await evalp(`window.__mailto`);
    ozet.tiklananMailto = tiklanan;
    check(tiklanan && decodeURIComponent(tiklanan.split('?subject=')[1] || '') === `RoseSun Weather ${ilk.rozet} Geri Bildirimi`, `tiklamadaki mailto beklenmedik: ${tiklanan}`);
    const ekranDizini = process.env.GH_EKRAN_DIZINI || '';
    if (ekranDizini) {
      fs.mkdirSync(ekranDizini, { recursive: true });
      for (const [w, h, mobil] of [[390, 844, true], [1280, 800, false]]) {
        await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: mobil });
        for (const sema of ['dark', 'light']) {
          await katmanlariKapat();
          // Testin onceki tiklamasindan kalan odak halkasi goruntuye girmesin.
          await evalp(`document.activeElement?.blur(); true`);
          await evalp(`applyColorScheme(${JSON.stringify(sema)}); document.getElementById('ghHelpArea').scrollIntoView({ block: 'center', behavior: 'instant' }); true`);
          await wait(500);
          const b = await evalp(`(() => { const a = document.getElementById('ghHelpArea').getBoundingClientRect(); const z = document.getElementById('feedbackArea').getBoundingClientRect(); return { x: 0, y: a.top + scrollY - 24, width: document.documentElement.clientWidth, height: z.bottom - a.top + 48 }; })()`);
          const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 }, captureBeyondViewport: true });
          fs.writeFileSync(path.join(ekranDizini, `geri-bildirim-${w}px-${sema === 'dark' ? 'koyu' : 'acik'}.png`), Buffer.from(shot.data, 'base64'));
        }
      }
      await evalp(`applyColorScheme('dark'); true`);
    }
    check(browser.pageErrors.length === 0, `sayfa hatalari: ${browser.pageErrors.join(' | ')}`);
  } finally {
    await browser.close();
    if (server) { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
  }
  console.log(`hedef: ${ozet.url} · rozet: ${ozet.rozet} · title: ${ozet.title}`);
  console.log(`  href: ${ozet.href}`);
  console.log(`  konu: ${ozet.konu}`);
  console.log(`  tiklamada acilacak: ${ozet.tiklananMailto}`);
  if (ozet.kapatilan) console.log(`  kapatilan acilis katmanlari: ${ozet.kapatilan.join(', ')}`);
  if (hatalar.length) {
    for (const h of hatalar) console.log(`  BULGU: ${h}`);
    console.log(`v10.8.90 geri bildirim konusu DOM: FAIL (${hatalar.length}/${checks} bulgu)`);
    process.exit(1);
  }
  console.log(`v10.8.90 geri bildirim konusu DOM: PASS (${checks} kontrol)`);
}

main().catch(error => { console.error(error); process.exit(1); });
