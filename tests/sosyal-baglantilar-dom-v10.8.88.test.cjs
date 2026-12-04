// v10.8.88 sosyal medya baglantilari — gercek Chromium yerlesim ve davranis testi.
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam olculur.
// 360/390/768/1280 px x TR/EN/DE x koyu/acik + bes mevsimsel tema:
//   - dar ekranda geri bildirim ustte, Facebook/Instagram altinda yan yana ve simetrik
//   - genis ekranda Facebook | Geri bildirim | Instagram tek satirda, geri bildirim ortada
//   - ust uste binme yok, yatay kaydirma yok, etiketler dile gore dogru
//   - gercek tiklama yeni sekmede dogru hedefi acar, uygulama sayfasi yerinde kalir
//   - Nasil kullanilir? penceresi acilip kapanir, odak halkasi gorunur, sayfa hatasi yok
//   - sayfa en alttayken sabit En uste don dugmesi baglantilara binmez (320-1280 px)
// GH_EKRAN_DIZINI verilirse her genislik icin PNG kaydedilir.
const fs = require('node:fs');
const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');

const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61595197539972';
const INSTAGRAM_URL = 'https://www.instagram.com/rosesunweather/';
const ETIKETLER = {
  tr: {
    feedback: 'Geri bildirim gönder',
    facebook: 'RoseSun Weather Facebook sayfası (yeni sekmede açılır)',
    instagram: 'RoseSun Weather Instagram hesabı (yeni sekmede açılır)'
  },
  en: {
    feedback: 'Send feedback',
    facebook: 'RoseSun Weather on Facebook (opens in a new tab)',
    instagram: 'RoseSun Weather on Instagram (opens in a new tab)'
  },
  de: {
    feedback: 'Feedback senden',
    facebook: 'RoseSun Weather auf Facebook (öffnet in neuem Tab)',
    instagram: 'RoseSun Weather auf Instagram (öffnet in neuem Tab)'
  }
};
const GENISLIKLER = [
  { w: 360, h: 780, mobile: true },
  { w: 390, h: 844, mobile: true },
  { w: 768, h: 1024, mobile: true },
  { w: 1280, h: 800, mobile: false }
];

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let checks = 0;
const hatalar = [];
const check = (condition, message) => { checks += 1; if (!condition) hatalar.push(message); };

const OLCUM = `(() => {
  const r = id => {
    const b = document.getElementById(id).getBoundingClientRect();
    return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
  };
  const svg = document.querySelector('#ghFacebookLink svg').getBoundingClientRect();
  const link = id => {
    const el = document.getElementById(id);
    const cs = getComputedStyle(el);
    return {
      text: el.textContent.trim(),
      aria: el.getAttribute('aria-label'),
      title: el.getAttribute('title'),
      href: el.getAttribute('href'),
      target: el.getAttribute('target'),
      rel: el.getAttribute('rel'),
      visible: cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetParent !== null,
      color: cs.color,
      bg: cs.backgroundColor,
      border: cs.borderTopColor,
      radius: cs.borderTopLeftRadius
    };
  };
  return {
    vw: document.documentElement.clientWidth,
    scrollW: document.documentElement.scrollWidth,
    area: r('feedbackArea'),
    fb: r('ghFacebookLink'), geri: r('feedbackEmailLink'), ig: r('ghInstagramLink'),
    help: r('ghHelpButton'),
    svg: { w: svg.width, h: svg.height },
    links: { fb: link('ghFacebookLink'), geri: link('feedbackEmailLink'), ig: link('ghInstagramLink') },
    scheme: document.documentElement.getAttribute('data-scheme'),
    theme: document.documentElement.getAttribute('data-theme'),
    lang: document.documentElement.lang
  };
})()`;

const ortusur = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

function yerlesimDenetle(o, etiket, w) {
  check(o.scrollW <= o.vw, `${etiket}: yatay tasma ${o.scrollW} > ${o.vw}`);
  for (const k of ['fb', 'geri', 'ig']) {
    check(o.links[k].visible, `${etiket}: ${k} gorunmuyor`);
    check(o[k].left >= 0 && o[k].right <= o.vw + 0.5, `${etiket}: ${k} ekran disina tasiyor`);
  }
  check(!ortusur(o.fb, o.geri) && !ortusur(o.geri, o.ig) && !ortusur(o.fb, o.ig), `${etiket}: baglantilar ust uste biniyor`);
  check(o.help.bottom <= Math.min(o.fb.top, o.geri.top, o.ig.top) + 0.5, `${etiket}: Nasil kullanilir? dugmesi baglantilarin ustunde degil`);
  const merkez = (o.area.left + o.area.right) / 2;
  const geriMerkez = (o.geri.left + o.geri.right) / 2;
  check(Math.abs(merkez - geriMerkez) <= 1, `${etiket}: geri bildirim ortada degil (${geriMerkez.toFixed(1)} vs ${merkez.toFixed(1)})`);
  if (w < 480) {
    check(o.geri.bottom <= o.fb.top + 0.5 && o.geri.bottom <= o.ig.top + 0.5, `${etiket}: dar ekranda geri bildirim sosyal baglantilarin ustunde degil`);
    check(Math.abs(o.fb.top - o.ig.top) <= 1, `${etiket}: Facebook/Instagram ayni satirda degil`);
    check(o.fb.right <= o.ig.left, `${etiket}: Facebook Instagram'in solunda degil`);
    const bosluk = ((o.fb.right + o.ig.left) / 2) - merkez;
    check(Math.abs(bosluk) <= 1, `${etiket}: sosyal satir ortada degil (${bosluk.toFixed(1)})`);
  } else {
    check(Math.abs(o.fb.top - o.geri.top) <= 1 && Math.abs(o.ig.top - o.geri.top) <= 1, `${etiket}: genis ekranda uc baglanti tek satirda degil`);
    check(o.fb.right <= o.geri.left && o.geri.right <= o.ig.left, `${etiket}: sira Facebook | Geri bildirim | Instagram degil`);
  }
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const hedef = process.env.GH_HEDEF || '';
  const ekranDizini = process.env.GH_EKRAN_DIZINI || '';
  if (ekranDizini) fs.mkdirSync(ekranDizini, { recursive: true });
  const server = hedef ? null : await startServer(root);
  const url = hedef || `http://127.0.0.1:${server.address().port}/`;
  const browser = await startBrowser(url);
  const { send, evalp } = browser;
  const ozet = { url, olcumler: [] };

  try {
    // Uygulama verisini yuklemesini bekle: baglantilar veri olmadan da vardir,
    // ama tam sayfa yuksekligiyle olcmek gercek kullanimi temsil eder.
    for (let i = 0; i < 60; i++) {
      const dolu = await evalp(`(() => { const t = document.getElementById('temp'); return !!t && /\\d/.test(t.textContent || ''); })()`).catch(() => false);
      if (dolu) break;
      await wait(500);
    }
    ozet.surum = await evalp(`document.getElementById('ghVersionLine')?.textContent.trim()`);

    for (const g of GENISLIKLER) {
      await send('Emulation.setDeviceMetricsOverride', { width: g.w, height: g.h, deviceScaleFactor: 1, mobile: g.mobile });
      await wait(250);
      for (const scheme of ['dark', 'light']) {
        await evalp(`applyColorScheme(${JSON.stringify(scheme)})`);
        for (const lang of ['tr', 'en', 'de']) {
          await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: false })`);
          await wait(60);
          const o = await evalp(OLCUM);
          const etiket = `${g.w}px/${scheme}/${lang}`;
          check(o.scheme === scheme, `${etiket}: sema uygulanmadi (${o.scheme})`);
          check(o.lang === lang, `${etiket}: dil uygulanmadi (${o.lang})`);
          yerlesimDenetle(o, etiket, g.w);
          const e = ETIKETLER[lang];
          check(o.links.geri.text === e.feedback, `${etiket}: geri bildirim metni "${o.links.geri.text}"`);
          check(o.links.fb.text === 'Facebook' && o.links.ig.text === 'Instagram', `${etiket}: sosyal metinler bozuk`);
          check(o.links.fb.aria === e.facebook && o.links.fb.title === e.facebook, `${etiket}: Facebook etiketi "${o.links.fb.aria}"`);
          check(o.links.ig.aria === e.instagram && o.links.ig.title === e.instagram, `${etiket}: Instagram etiketi "${o.links.ig.aria}"`);
          check(o.links.fb.href === FACEBOOK_URL && o.links.ig.href === INSTAGRAM_URL, `${etiket}: hedef adres degisti`);
          for (const k of ['fb', 'ig']) {
            check(o.links[k].target === '_blank' && o.links[k].rel === 'noopener noreferrer', `${etiket}: ${k} yeni sekme guvenligi eksik`);
            for (const s of ['color', 'bg', 'border', 'radius']) {
              check(o.links[k][s] === o.links.geri[s], `${etiket}: ${k} ${s} geri bildirimden farkli (${o.links[k][s]} vs ${o.links.geri[s]})`);
            }
          }
          check(Math.abs(o.svg.w - 12) <= 1 && Math.abs(o.svg.h - 12) <= 1, `${etiket}: ikon boyutu ${o.svg.w}x${o.svg.h}`);
          ozet.olcumler.push({ etiket, fb: o.fb, geri: o.geri, ig: o.ig, vw: o.vw, scrollW: o.scrollW });
        }
      }
      // Ekran goruntusu: koyu/TR, alt bolum
      await evalp(`applyColorScheme('dark'); applyLanguage('tr', { persist: false, rerender: false }); document.getElementById('ghHelpArea').scrollIntoView({ block: 'center' })`);
      await wait(300);
      if (ekranDizini) {
        const b = await evalp(`(() => { const a = document.getElementById('ghHelpArea').getBoundingClientRect(); const z = document.getElementById('feedbackArea').getBoundingClientRect(); return { x: 0, y: a.top + scrollY - 24, width: document.documentElement.clientWidth, height: z.bottom - a.top + 48 }; })()`);
        const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 }, captureBeyondViewport: true });
        fs.writeFileSync(path.join(ekranDizini, `alt-bolum-${g.w}px-koyu-tr.png`), Buffer.from(shot.data, 'base64'));
        await evalp(`applyColorScheme('light')`);
        await wait(150);
        const shot2 = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 }, captureBeyondViewport: true });
        fs.writeFileSync(path.join(ekranDizini, `alt-bolum-${g.w}px-acik-tr.png`), Buffer.from(shot2.data, 'base64'));
        await evalp(`applyColorScheme('dark')`);
      }
    }

    // Mevsimsel temalar (koyu, 390 ve 1280 px): yerlesim ve uyum bozulmaz
    for (const g of [GENISLIKLER[1], GENISLIKLER[3]]) {
      await send('Emulation.setDeviceMetricsOverride', { width: g.w, height: g.h, deviceScaleFactor: 1, mobile: g.mobile });
      for (const tema of ['autumn', 'winter', 'spring', 'summer', 'default']) {
        await evalp(`applyColorScheme('dark'); applyTheme(${JSON.stringify(tema)}); applyLanguage('tr', { persist: false, rerender: false })`);
        await wait(80);
        const o = await evalp(OLCUM);
        const etiket = `${g.w}px/tema-${tema}`;
        check(o.theme === tema, `${etiket}: tema uygulanmadi (${o.theme})`);
        yerlesimDenetle(o, etiket, g.w);
        for (const k of ['fb', 'ig']) {
          check(o.links[k].color === o.links.geri.color && o.links[k].bg === o.links.geri.bg, `${etiket}: ${k} renk uyumu bozuk`);
        }
      }
      await evalp(`applyTheme('auto')`);
    }

    // Sayfa en alttayken sabit "En ustte don" dugmesi hicbir baglantinin ustune binmez
    // (320 px ve 480-540 px araliginda ilk taslakta Instagram'a biniyordu).
    for (const w of [320, 360, 390, 412, 480, 500, 540, 768, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 768 ? 700 : 900, deviceScaleFactor: 1, mobile: w < 1024 });
      for (const lang of ['tr', 'de']) {
        await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: false }); window.scrollTo(0, document.documentElement.scrollHeight); true`);
        await wait(450);
        const c = await evalp(`(() => {
          const r = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
          const st = document.getElementById('ghScrollTop');
          const cs = getComputedStyle(st);
          const gorunur = cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
          const top = r(st);
          const kes = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
          return { gorunur, cakisan: ['ghHelpButton', 'ghFacebookLink', 'feedbackEmailLink', 'ghInstagramLink'].filter(id => kes(top, r(document.getElementById(id)))) };
        })()`);
        check(c.gorunur, `${w}px/${lang}: en altta En uste don dugmesi gorunmuyor (olcum gecersiz)`);
        check(c.cakisan.length === 0, `${w}px/${lang}: En uste don dugmesi ${c.cakisan.join(', ')} ustune biniyor`);
      }
    }

    // Odak halkasi (klavye erisimi). Headless sayfa sistem odaginda olmadigi icin
    // :focus eslesmez; once CDP odak emulasyonu acilir. Sonra GERCEK Tab tusuyla
    // Nasil kullanilir? -> Facebook -> Geri bildirim -> Instagram gezilir.
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await evalp(`document.getElementById('ghHelpButton').focus()`);
    const odak = [];
    for (let i = 0; i < 3; i++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await wait(80);
      odak.push(await evalp(`(() => { const el = document.activeElement; return { id: el.id, ring: getComputedStyle(el).boxShadow }; })()`));
    }
    check(JSON.stringify(odak.map(f => f.id)) === JSON.stringify(['ghFacebookLink', 'feedbackEmailLink', 'ghInstagramLink']), `Tab ile odak sirasi beklenmedik: ${odak.map(f => f.id).join(' > ')}`);
    for (const f of odak) {
      check(f.ring && f.ring !== 'none' && /rgba?\(/.test(f.ring), `${f.id}: odak halkasi gorunmuyor (${f.ring})`);
    }
    ozet.odak = odak;
    await evalp(`document.activeElement?.blur()`);

    // Tab sirasi: Nasil kullanilir? -> Facebook -> Geri bildirim -> Instagram
    const tabSirasi = await evalp(`(() => {
      const hepsi = [...document.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter(el => el.offsetParent !== null && el.tabIndex >= 0);
      const i = hepsi.indexOf(document.getElementById('ghHelpButton'));
      return hepsi.slice(i, i + 4).map(el => el.id);
    })()`);
    check(JSON.stringify(tabSirasi) === JSON.stringify(['ghHelpButton', 'ghFacebookLink', 'feedbackEmailLink', 'ghInstagramLink']), `tab sirasi beklenmedik: ${tabSirasi.join(' > ')}`);

    // Nasil kullanilir? penceresi calisiyor
    const yardim = await evalp(`(async () => {
      document.getElementById('ghHelpButton').click();
      await new Promise(r => setTimeout(r, 300));
      const acik = document.getElementById('ghHelpOverlay').classList.contains('gh-acik');
      document.getElementById('ghHelpClose').click();
      await new Promise(r => setTimeout(r, 300));
      return { acik, kapali: !document.getElementById('ghHelpOverlay').classList.contains('gh-acik') };
    })()`);
    check(yardim.acik && yardim.kapali, `Nasil kullanilir? penceresi acilip kapanmadi: ${JSON.stringify(yardim)}`);

    // Gercek fare tiklamasi: yeni sekme dogru hedefi acar, uygulama sayfasi yerinde kalir
    const sayfaOnce = await evalp('location.href');
    for (const [id, beklenen] of [['ghFacebookLink', /facebook\.com\/(profile\.php\?id=61595197539972|p\/Rosesunweather-61595197539972)/], ['ghInstagramLink', /instagram\.com\/.*rosesunweather/]]) {
      const once = new Set((await (await fetch(`http://127.0.0.1:${browser.port}/json/list`)).json()).map(t => t.id));
      const nokta = await evalp(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      await wait(200);
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x: nokta.x, y: nokta.y, button: 'left', clickCount: 1 });
      }
      let yeni = null;
      for (let i = 0; i < 40 && !yeni; i++) {
        await wait(150);
        const liste = await (await fetch(`http://127.0.0.1:${browser.port}/json/list`)).json();
        yeni = liste.find(t => t.type === 'page' && !once.has(t.id)) || null;
      }
      check(yeni, `${id}: tiklama yeni sekme acmadi`);
      if (yeni) {
        check(beklenen.test(yeni.url), `${id}: yeni sekme hedefi beklenmedik: ${yeni.url}`);
        (ozet.yeniSekmeler ||= []).push({ id, url: yeni.url });
        await fetch(`http://127.0.0.1:${browser.port}/json/close/${yeni.id}`).catch(() => {});
      }
    }
    check(await evalp('location.href') === sayfaOnce, 'tiklama uygulama sayfasindan ayrildi');

    check(browser.pageErrors.length === 0, `sayfa hatalari: ${browser.pageErrors.join(' | ')}`);
    ozet.sayfaHatalari = browser.pageErrors.length;
  } finally {
    await browser.close();
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  }

  if (process.env.GH_OZET_JSON) fs.writeFileSync(process.env.GH_OZET_JSON, JSON.stringify(ozet, null, 2));
  console.log(`hedef: ${ozet.url} · surum: ${ozet.surum}`);
  for (const s of ozet.yeniSekmeler || []) console.log(`yeni sekme ${s.id}: ${s.url}`);
  if (hatalar.length) {
    for (const h of hatalar) console.log(`  BULGU: ${h}`);
    console.log(`v10.8.88 sosyal baglantilar DOM: FAIL (${hatalar.length}/${checks} bulgu)`);
    process.exit(1);
  }
  console.log(`v10.8.88 sosyal baglantilar DOM: PASS (${checks} kontrol, 4 genislik x 3 dil x 2 sema + 5 mevsimsel tema)`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
