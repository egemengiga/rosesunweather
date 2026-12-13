// v10.9.75 topluluk alt bilgisi — gercek Chromium yerlesim ve davranis testi.
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam olculur.
// Dort dil x acik/koyu x tum tema tercihleri, mobil ve masaustu
// (klasik, cikolata, Yeni Yil, dort mevsim) koyu ve acik:
//   - Dort eylem dar ekranda 2x2, genis ekranda tek satir. Lisans notu altta ortali.
//   - ust uste binme yok, yatay kaydirma yok, etiketler dile gore dogru, GitHub cevrilmez
//   - lisans baglantisi metni okunur (arka planla en az 4,5:1 kontrast)
//   - sayfa en alttayken sabit En uste don dugmesi baglantilara binmez (320-1280 px)
//   - Tab sirasi: Nasil kullanilir? -> Geri bildirim -> GitHub -> Apache License 2.0
//   - gercek tiklama yeni sekmede dogru hedefi acar, uygulama sayfasi yerinde kalir
// GH_EKRAN_DIZINI verilirse PNG kaydedilir.
const fs = require('node:fs');
const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');

const REPO = 'https://github.com/egemengiga/rosesunweather';
const ISSUES = `${REPO}/issues`;
const LICENSE = `${REPO}/blob/master/LICENSE`;
const ETIKETLER = {
  tr: {
    reset: 'Sıralamayı sıfırla', hold: '3 sn basılı tut', help: 'Nasıl kullanılır?',
    feedback: 'Geri bildirim gönder',
    feedbackAria: 'GitHub Issues üzerinden geri bildirim gönder (GitHub hesabı gerekir, yeni sekmede açılır)',
    githubAria: 'RoseSun Weather GitHub deposu (yeni sekmede açılır)',
    not: 'Geri bildirim için GitHub hesabı gerekir.',
    acik: 'Açık kaynak yazılım'
  },
  en: {
    reset: 'Reset order', hold: 'Hold for 3 seconds', help: 'How it works',
    feedback: 'Send feedback',
    feedbackAria: 'Send feedback via GitHub Issues (GitHub account required, opens in a new tab)',
    githubAria: 'RoseSun Weather on GitHub (opens in a new tab)',
    not: 'Feedback requires a GitHub account.',
    acik: 'Open-source software'
  },
  de: {
    reset: 'Reihenfolge zurücksetzen', hold: '3 Sek. gedrückt halten', help: 'So funktioniert es',
    feedback: 'Feedback senden',
    feedbackAria: 'Feedback über GitHub Issues senden (GitHub-Konto erforderlich, öffnet in neuem Tab)',
    githubAria: 'RoseSun Weather auf GitHub (öffnet in neuem Tab)',
    not: 'Für Feedback ist ein GitHub-Konto erforderlich.',
    acik: 'Open-Source-Software'
  },
  ru: {
    reset: 'Сбросить порядок', hold: 'Удерживайте 3 с', help: 'Как пользоваться?',
    feedback: null, // i18n-ru.js degeri sayfadan okunur (index.html Kiril butcesi)
    feedbackAria: 'Отправить отзыв через GitHub Issues (нужна учётная запись GitHub, откроется в новой вкладке)',
    githubAria: 'RoseSun Weather на GitHub (откроется в новой вкладке)',
    not: 'Для отзыва нужна учётная запись GitHub.',
    acik: 'Программа с открытым исходным кодом'
  }
};
const DILLER = ['tr', 'en', 'de', 'ru'];
const GENISLIKLER = [
  { w: 320, h: 700, mobile: true },
  { w: 360, h: 780, mobile: true },
  { w: 390, h: 844, mobile: true },
  { w: 768, h: 1024, mobile: true },
  { w: 1280, h: 800, mobile: false }
];
const TEMALAR = ['auto', 'default', 'chocolate', 'newyear', 'autumn', 'winter', 'spring', 'summer'];

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let checks = 0;
const hatalar = [];
const check = (condition, message) => { checks += 1; if (!condition) hatalar.push(message); };

const OLCUM = `(() => {
  const r = el => {
    const b = (typeof el === 'string' ? document.getElementById(el) : el).getBoundingClientRect();
    return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
  };
  const link = id => {
    const el = document.getElementById(id);
    const cs = getComputedStyle(el);
    return {
      text: el.textContent.replace(/\\s+/g, ' ').trim(),
      aria: el.getAttribute('aria-label'),
      title: el.getAttribute('title'),
      href: el.getAttribute('href'),
      target: el.getAttribute('target'),
      rel: el.getAttribute('rel'),
      visible: cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetParent !== null,
      color: cs.color, bg: cs.backgroundColor, border: cs.borderTopColor, radius: cs.borderTopLeftRadius
    };
  };
  // Lisans metni kontrasti: ilk opak arka plani yukari dogru ara
  const rgb = s => (s.match(/[\\d.]+/g) || []).map(Number);
  const opakZemin = el => {
    for (let e = el; e; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor);
      if (c.length >= 3 && (c.length < 4 || c[3] > 0.95)) return c;
    }
    return rgb(getComputedStyle(document.body).backgroundColor);
  };
  const lum = c => { const k = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
  const kontrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const lisans = document.getElementById('ghLicenseLink');
  const meta = document.getElementById('ghContactMeta');
  const satirlar = [...meta.querySelectorAll('p')].map(p => r(p));
  return {
    vw: document.documentElement.clientWidth,
    scrollW: document.documentElement.scrollWidth,
    area: r('feedbackArea'),
    geri: r('ghFeedbackLink'), git: r('ghGithubLink'), lis: r(lisans), meta: r(meta), satirlar,
    help: r('ghHelpButton'), reset: r('cardOrderResetButton'),
    tercih: document.documentElement.dataset.themeMode,
    resetLabel: document.querySelector('#cardOrderResetButton [data-gh-i18n]').textContent,
    hold: document.querySelector('#cardOrderResetButton small').textContent,
    helpLabel: document.querySelector('#ghHelpButton span').textContent,
    eylemler: [...document.querySelectorAll('#ghContactRow > *')].map(el => ({
      id: el.id, tasma: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight
    })),
    svgGeri: r(document.querySelector('#ghFeedbackLink svg')), svgGit: r(document.querySelector('#ghGithubLink svg')),
    links: { geri: link('ghFeedbackLink'), git: link('ghGithubLink'), lis: link('ghLicenseLink') },
    metaMetin: [...meta.querySelectorAll('p')].map(p => p.textContent.replace(/\\s+/g, ' ').trim()),
    lisKontrast: kontrast(rgb(getComputedStyle(lisans).color), opakZemin(lisans)),
    notKontrast: kontrast(rgb(getComputedStyle(meta.querySelector('p')).color), opakZemin(meta)),
    scheme: document.documentElement.getAttribute('data-scheme'),
    theme: document.documentElement.getAttribute('data-theme'),
    lang: document.documentElement.lang
  };
})()`;

const ortusur = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

function yerlesimDenetle(o, etiket) {
  check(o.scrollW <= o.vw, `${etiket}: yatay tasma ${o.scrollW} > ${o.vw}`);
  for (const k of ['geri', 'git', 'lis']) {
    check(o.links[k].visible, `${etiket}: ${k} gorunmuyor`);
    check(o[k].left >= 0 && o[k].right <= o.vw + 0.5, `${etiket}: ${k} ekran disina tasiyor`);
  }
  check(o.meta.left >= 0 && o.meta.right <= o.vw + 0.5, `${etiket}: lisans notu ekran disina tasiyor`);
  check(!ortusur(o.geri, o.git), `${etiket}: Geri bildirim ve GitHub ust uste biniyor`);
  check(Math.abs(o.geri.top - o.git.top) <= 1, `${etiket}: Geri bildirim ve GitHub ayni satirda degil`);
  check(o.geri.right <= o.git.left, `${etiket}: sira Geri bildirim | GitHub degil`);
  check(Math.abs(o.geri.height - o.git.height) <= 1, `${etiket}: dugme yukseklikleri farkli`);
  const merkez = (o.area.left + o.area.right) / 2;
  const e = ETIKETLER[o.lang];
  check(o.resetLabel === e.reset && o.hold === e.hold && o.helpLabel === e.help,
    `${etiket}: alt bilgi dili hatali: ${o.resetLabel} / ${o.hold} / ${o.helpLabel}`);
  const genis = o.vw >= 832;
  const dugmeler = [o.reset, o.help, o.geri, o.git];
  check(o.eylemler.length === 4, `${etiket}: dort eylem olmali`);
  for (const [i, d] of dugmeler.entries()) {
    check(d.height >= 44 && Math.abs(d.width - o.reset.width) <= 1, `${etiket}: dugme boyutu hatali ${i}`);
    check(!o.eylemler[i]?.tasma, `${etiket}: dugme icerigi tasiyor ${i}`);
    check(d.left >= o.area.left && d.right <= o.area.right, `${etiket}: dugme panel disinda ${i}`);
    check(!dugmeler.slice(i + 1).some(diger => ortusur(d, diger)), `${etiket}: dugmeler cakisiyor ${i}`);
  }
  check(o.reset.right <= o.help.left && Math.abs(o.reset.top - o.help.top) <= 1, `${etiket}: sifirla ve yardim sirasi`);
  if (genis) {
    check(o.help.right <= o.geri.left && Math.abs(o.help.top - o.geri.top) <= 1, `${etiket}: dort dugme tek satirda olmali`);
  } else {
    check(o.help.bottom <= o.geri.top && Math.abs(o.reset.left - o.geri.left) <= 1, `${etiket}: iki satir hizali olmali`);
  }
  check(Math.abs((o.reset.left + o.git.right) / 2 - merkez) <= 1, `${etiket}: dugme grubu ortali degil`);
  check(o.meta.top >= Math.max(o.geri.bottom, o.git.bottom) - 0.5, `${etiket}: lisans notu dugmelerin altinda degil`);
  for (const s of o.satirlar) check(Math.abs((s.left + s.right) / 2 - merkez) <= 1.5, `${etiket}: lisans notu ortali degil`);
  check(o.lis.height >= 12, `${etiket}: lisans baglantisi cok kucuk (${o.lis.height})`);
  check(o.lisKontrast >= 4.5, `${etiket}: lisans baglantisi kontrasti dusuk (${o.lisKontrast.toFixed(2)})`);
  check(o.notKontrast >= 4.5, `${etiket}: GitHub hesabi notu kontrasti dusuk (${o.notKontrast.toFixed(2)})`);
  for (const k of ['svgGeri', 'svgGit']) check(Math.abs(o[k].width - 18) <= 1 && Math.abs(o[k].height - 18) <= 1, `${etiket}: ${k} boyutu ${o[k].width}x${o[k].height}`);
  for (const s of ['color', 'bg', 'border', 'radius']) check(o.links.geri[s] === o.links.git[s], `${etiket}: GitHub ${s} geri bildirimden farkli`);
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
  const ozet = { url, olcumler: 0, ekranlar: [] };

  const ekran = async ad => {
    const durum = await evalp(`({ yardim: document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik'), yy: document.getElementById('ghYeniYilDuyuru')?.getAttribute('aria-hidden'), odak: document.activeElement?.id || '' })`);
    check(!durum.yardim && durum.yy !== 'false', `${ad}: ekran aninda acik pencere var ${JSON.stringify(durum)}`);
    if (!ekranDizini) return;
    const b = await evalp(`(() => { const a = document.getElementById('feedbackArea').getBoundingClientRect(); return { x: 0, y: a.top + scrollY - 16, width: document.documentElement.clientWidth, height: a.height + 32 }; })()`);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 }, captureBeyondViewport: true });
    fs.writeFileSync(path.join(ekranDizini, `${ad}.png`), Buffer.from(shot.data, 'base64'));
    ozet.ekranlar.push(`${ad}.png`);
  };
  const dil = async lang => {
    if (lang === 'ru') {
      await evalp(`(async () => { if (typeof ghRuSozluguYukle === 'function') await ghRuSozluguYukle(); applyLanguage('ru', { persist: false, rerender: false }); })()`);
      for (let i = 0; i < 40; i++) {
        const tamam = await evalp(`document.documentElement.lang === 'ru' && document.querySelector('#ghContactMeta p').textContent.trim() !== 'Geri bildirim için GitHub hesabı gerekir.'`);
        if (tamam) break;
        await wait(150);
      }
    } else {
      await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: false })`);
    }
    await wait(60);
  };

  try {
    for (let i = 0; i < 60; i++) {
      const dolu = await evalp(`(() => { const t = document.getElementById('temp'); return !!t && /\\d/.test(t.textContent || ''); })()`).catch(() => false);
      if (dolu) break;
      await wait(500);
    }
    // Yayimlanmis ortamda ilk ziyarette service worker sayfayi bir kez yeniden yukler
    // (gh_sw_reloaded_*). Olcum, sayfa kimligi (timeOrigin) 8 sn degismeyene kadar beklenir.
    let sonKimlik = null, sabit = 0;
    for (let i = 0; i < 40 && sabit < 4; i++) {
      const k = await evalp(`(() => { const t = document.getElementById('temp'); return /\\d/.test(t?.textContent || '') ? String(performance.timeOrigin) : null; })()`).catch(() => null);
      sabit = (k && k === sonKimlik) ? sabit + 1 : 0;
      sonKimlik = k;
      await wait(2000);
    }
    ozet.sayfaSabit = sabit >= 4;
    ozet.surum = await evalp(`document.getElementById('ghVersionLine')?.textContent.trim()`);
    // Tema/sema gecis animasyonlari (body arka plani) olcumu ara degerde yakalamasin.
    await evalp(`(() => { const st = document.createElement('style'); st.id = 'gh-test-gecis-yok'; st.textContent = '*, *::before, *::after { transition: none !important; scroll-behavior: auto !important; }'; document.head.appendChild(st); return true; })()`);
    // Ilk ziyaretteki Nasil kullanilir? / duyuru kartlari olcumu ortmesin
    // Rehber kapaninca zincir 1,5 sn sonra siradaki bildirimi acar (Aralik-Ocak: Yeni Yil).
    // Her pencere kendi Kapat dugmesiyle kapatilir; art arda 4 temiz olcum beklenir.
    let temiz = 0;
    for (let i = 0; i < 30 && temiz < 4; i++) {
      const acik = await evalp(`(() => {
        const kapat = [];
        if (document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')) kapat.push('ghHelpClose');
        if (document.getElementById('ghYeniYilDuyuru')?.getAttribute('aria-hidden') === 'false') kapat.push('ghYeniYilKapat');
        if (document.getElementById('ghPwaYukleKarti')?.classList.contains('gh-gorunur')) kapat.push('ghPwaYukleKapat');
        kapat.forEach(d => document.getElementById(d)?.click());
        return kapat.length;
      })()`);
      temiz = acik ? 0 : temiz + 1;
      await wait(500);
    }
    ozet.pencereKapatildi = temiz >= 4;
    check(temiz >= 4, 'acilis pencereleri kapatilamadi (olcum gecersiz)');
    await evalp(`(() => { document.querySelectorAll('.gh-gorunur').forEach(el => el.classList.remove('gh-gorunur')); return true; })()`);

    // A. Dort genislik x dort dil x iki sema (klasik tema)
    await evalp(`applyTheme('default')`);
    for (const g of GENISLIKLER) {
      await send('Emulation.setDeviceMetricsOverride', { width: g.w, height: g.h, deviceScaleFactor: 1, mobile: g.mobile });
      await wait(250);
      for (const scheme of ['dark', 'light']) {
        await evalp(`selectColorScheme(${JSON.stringify(scheme)})`);
        for (const lang of DILLER) {
          await dil(lang);
          const o = await evalp(OLCUM);
          const etiket = `${g.w}px/${scheme}/${lang}`;
          ozet.olcumler += 1;
          check(o.scheme === scheme, `${etiket}: sema uygulanmadi (${o.scheme})`);
          check(o.lang === lang, `${etiket}: dil uygulanmadi (${o.lang})`);
          yerlesimDenetle(o, etiket);
          const e = ETIKETLER[lang];
          if (e.feedback) check(o.links.geri.text === e.feedback, `${etiket}: geri bildirim metni "${o.links.geri.text}"`);
          else check(/[Ѐ-ӿ]/.test(o.links.geri.text), `${etiket}: geri bildirim metni Rusca degil "${o.links.geri.text}"`);
          check(o.links.git.text === 'GitHub', `${etiket}: GitHub metni cevrildi/bozuldu "${o.links.git.text}"`);
          check(o.links.geri.aria === e.feedbackAria && o.links.geri.title === e.feedbackAria, `${etiket}: geri bildirim etiketi "${o.links.geri.aria}"`);
          check(o.links.git.aria === e.githubAria && o.links.git.title === e.githubAria, `${etiket}: GitHub etiketi "${o.links.git.aria}"`);
          check(o.metaMetin[0] === e.not, `${etiket}: hesap notu "${o.metaMetin[0]}"`);
          check(o.metaMetin[1] === `Apache License 2.0 · ${e.acik}`, `${etiket}: lisans satiri "${o.metaMetin[1]}"`);
          check(o.links.geri.href === ISSUES && o.links.git.href === REPO && o.links.lis.href === LICENSE, `${etiket}: hedef adres degisti`);
          for (const k of ['geri', 'git', 'lis']) {
            check(o.links[k].target === '_blank' && o.links[k].rel === 'noopener noreferrer', `${etiket}: ${k} yeni sekme guvenligi eksik`);
          }
        }
        await dil('tr');
        await evalp(`document.getElementById('feedbackArea').scrollIntoView({ block: 'center' })`);
        await wait(200);
        await ekran(`altbilgi-${g.w}px-${scheme === 'dark' ? 'koyu' : 'acik'}-tr`);
      }
      // Bu genislikte diger dillerin goruntusu (koyu)
      await evalp(`selectColorScheme('dark')`);
      for (const lang of ['en', 'de', 'ru']) {
        await dil(lang);
        await evalp(`document.getElementById('feedbackArea').scrollIntoView({ block: 'center' })`);
        await wait(150);
        await ekran(`altbilgi-${g.w}px-koyu-${lang}`);
      }
      await dil('tr');
    }

    // B. Tum dil ve tema tercihleri. Otomatik secim bir mevsime cozulur.
    for (const g of GENISLIKLER.filter(g => [320, 390, 1280].includes(g.w))) {
      await send('Emulation.setDeviceMetricsOverride', { width: g.w, height: g.h, deviceScaleFactor: 1, mobile: g.mobile });
      for (const lang of DILLER) {
        await dil(lang);
        for (const scheme of ['dark', 'light']) {
          await evalp(`selectColorScheme('${scheme}')`);
          for (const tema of TEMALAR) {
            await evalp(`applyTheme('${tema}'); true`);
            const o = await evalp(OLCUM);
            const etiket = `${g.w}px/${tema}/${scheme}/${lang}`;
            ozet.olcumler += 1;
            const aktif = tema === 'auto' ? ['autumn', 'winter', 'spring', 'summer'].includes(o.theme) : o.theme === tema;
            check(o.tercih === tema && aktif, `${etiket}: tema uygulanmadi (${o.theme})`);
            check(o.scheme === scheme && o.lang === lang, `${etiket}: sema veya dil uygulanmadi`);
            yerlesimDenetle(o, etiket);
            if (ekranDizini && lang === 'tr') {
              await evalp(`document.getElementById('feedbackArea').scrollIntoView({ block: 'center' })`);
              await ekran(`tema-${tema}-${scheme === 'dark' ? 'koyu' : 'acik'}-${g.w}px`);
            }
          }
        }
      }
    }
    for (const scheme of ['light', 'dark']) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      await evalp("selectColorScheme('system')");
      const o = await evalp(OLCUM);
      check(o.scheme === scheme, `sistem gorunumu ${scheme} uygulanmadi`);
      yerlesimDenetle(o, `sistem/${scheme}`);
    }
    await evalp(`selectColorScheme('dark'); applyTheme('default'); true`);

    // C. Sayfa en alttayken sabit En uste don dugmesi hicbir baglantiya binmez
    for (const w of [320, 360, 390, 412, 480, 500, 540, 768, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 768 ? 700 : 900, deviceScaleFactor: 1, mobile: w < 1024 });
      for (const lang of ['tr', 'de', 'ru']) {
        await dil(lang);
        await evalp(`window.scrollTo(0, document.documentElement.scrollHeight); true`);
        await wait(450);
        const c = await evalp(`(() => {
          const r = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
          const st = document.getElementById('ghScrollTop');
          const cs = getComputedStyle(st);
          const gorunur = cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
          const top = r(st);
          const kes = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
          const scrollW = document.documentElement.scrollWidth, vw = document.documentElement.clientWidth;
          return { gorunur, scrollW, vw, cakisan: ['cardOrderResetButton', 'ghHelpButton', 'ghFeedbackLink', 'ghGithubLink', 'ghLicenseLink'].filter(id => kes(top, r(document.getElementById(id)))) };
        })()`);
        check(c.gorunur, `${w}px/${lang}: en altta En uste don dugmesi gorunmuyor (olcum gecersiz)`);
        check(c.cakisan.length === 0, `${w}px/${lang}: En uste don dugmesi ${c.cakisan.join(', ')} ustune biniyor`);
        check(c.scrollW <= c.vw, `${w}px/${lang}: yatay tasma ${c.scrollW} > ${c.vw}`);
      }
    }
    await dil('tr');

    // Kisa dokunma siralamayi korur. Uzun basista kayit silinir ve durum duyurulur.
    await evalp(`localStorage.setItem('gh_card_order_v1', '["daily","current"]')`);
    const bas = async ms => {
      const nokta = await evalp(`(() => {
        const el = document.getElementById('cardOrderResetButton');
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      const mouse = { ...nokta, button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' });
      await wait(ms);
      await send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' });
    };
    await bas(100);
    check(await evalp(`localStorage.getItem('gh_card_order_v1') === '["daily","current"]'`), 'kisa basista sira silindi');
    await bas(3200);
    check(await evalp(`localStorage.getItem('gh_card_order_v1') === null && !!document.getElementById('cardOrderResetStatus').textContent`), 'uzun basista sira sifirlanmadi');
    await evalp(`document.getElementById('ghHelpButton').click()`);
    check(await evalp(`document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`), 'yardim acilmadi');
    await evalp(`document.getElementById('ghHelpClose').click()`);

    // D. Klavye: Tab sirasi ve odak halkasi
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await evalp(`document.getElementById('ghHelpButton').focus()`);
    const odak = [];
    for (let i = 0; i < 3; i++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await wait(80);
      odak.push(await evalp(`(() => { const el = document.activeElement; const cs = getComputedStyle(el); return { id: el.id, ring: cs.boxShadow, outline: cs.outlineStyle + ' ' + cs.outlineWidth }; })()`));
    }
    check(JSON.stringify(odak.map(f => f.id)) === JSON.stringify(['ghFeedbackLink', 'ghGithubLink', 'ghLicenseLink']), `Tab ile odak sirasi beklenmedik: ${odak.map(f => f.id).join(' > ')}`);
    for (const f of odak) {
      const halka = (f.ring && f.ring !== 'none' && /rgba?\(/.test(f.ring)) || !/^none|0px$/.test(f.outline);
      check(halka, `${f.id}: odak gostergesi yok (${f.ring} / ${f.outline})`);
    }
    ozet.odak = odak;
    await evalp(`document.activeElement?.blur()`);

    // E. Gercek fare tiklamasi: yeni sekme dogru hedefi acar, uygulama sayfasi yerinde kalir
    const sayfaOnce = await evalp('location.href');
    for (const [id, beklenen] of [['ghFeedbackLink', ISSUES], ['ghGithubLink', REPO], ['ghLicenseLink', LICENSE]]) {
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
        const hedefUrl = String(yeni.url).replace(/\/$/, '');
        check(hedefUrl === beklenen || hedefUrl.startsWith(beklenen), `${id}: yeni sekme hedefi beklenmedik: ${yeni.url}`);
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
  console.log(`hedef: ${ozet.url} · surum: ${ozet.surum} · olcum: ${ozet.olcumler} · ekran: ${ozet.ekranlar.length}`);
  for (const s of ozet.yeniSekmeler || []) console.log(`yeni sekme ${s.id}: ${s.url}`);
  if (hatalar.length) {
    for (const h of hatalar) console.log(`  BULGU: ${h}`);
    console.log(`v10.9.75 topluluk alt bilgisi DOM: FAIL (${hatalar.length}/${checks} bulgu)`);
    process.exit(1);
  }
  console.log(`v10.9.75 topluluk alt bilgisi DOM: PASS (${checks} kontrol; 5 genislik x 4 dil x 2 sema + 8 tercih x 4 dil x 2 sema x 3 genislik + sistem)`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
