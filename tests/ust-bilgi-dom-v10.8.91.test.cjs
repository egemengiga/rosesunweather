// v10.8.91 Su An karti ust bilgi satiri — gercek Chromium yerlesim ve davranis testi.
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam olculur.
//   - "Tahmin saati" (#updateTime) DOM'da yok; kartta tahmin saati metni gorunmez
//   - Son guncelleme tek satir "GG.AA.YYYY - SS:dd", ikonlu, gorunur etiketsiz; deger
//     ekrandaki verinin damgasindan uygulamadan bagimsiz Intl kahiniyle hesaplananla ayni
//   - Cihaz konumu tek satir "GPS / tarayıcı konumu" (TR/EN/DE), ikonlu; dogruluk ipucunda (title)
//   - 320-1280 px x TR/EN/DE x koyu/acik: parcalar tek satir, tasma yok, ortali, baslik baskin
//   - Ayni sayfada A/B: eski uc satirli ust alana gore yukseklik (her genislik ve dilde azalmali)
//   - 5 mevsimsel tema x koyu/acik: ust bilgi metin/ikon kontrasti WCAG esiginde
//   - Bayat veri uyarisi dar ekranda tasmaz; elle aranan konumda konum notu gizli
//   - Sayfa istisnasi yok; konsol hatalari toplanir, uygulama kodu hatasi varsa FAIL
// Dil degisimi cihaz konumunda ters cografi kodlama ister (Nominatim). Test bunu
// sayfada etkisizlestirir (kural: v10.8.69 dersi, toplu sorgu atma); hava verisi
// tek bir getWeather cagrisiyla alinir, sonraki cizimler ayni veriden yapilir.
// GH_EKRAN_DIZINI verilirse ust alanin PNG goruntuleri kaydedilir.
const fs = require('node:fs');
const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');
const { DENETIM_IFADESI } = require('./lib/kontrast-denetci.cjs');

const KONUM = { ad: 'Örnekli, Bandırma, Balıkesir', lat: 40.3517, lon: 27.9743, dogruluk: 15 };
const GENISLIKLER = [320, 360, 390, 412, 768, 1024, 1280];
const TARIH_DESENI = /^\d{2}\.\d{2}\.\d{4} - \d{2}:\d{2}$/;
const KONUM_METNI = { tr: 'GPS / tarayıcı konumu', en: 'GPS / browser location', de: 'GPS / Browserstandort' };
const DOGRULUK = { tr: 'Yaklaşık doğruluk: 15 m', en: 'Approximate accuracy: 15 m', de: 'Ungefähre Genauigkeit: 15 m' };
const ETIKET = { tr: 'Son güncelleme', en: 'Last updated', de: 'Zuletzt aktualisiert' };
// v10.8.90 ust alaninin birebir metinleri (A/B icin ayni sayfada yeniden kurulur).
const ESKI = {
  tr: ['Tahmin saati: 19.10.2026 18:00:00', 'Son güncelleme: 18:28', 'Konum: cihaz GPS / tarayıcı konumu ile bulundu • Yaklaşık doğruluk: 15 m'],
  en: ['Forecast time: 19/10/2026, 18:00:00', 'Last updated: 18:28', 'Location: found using device GPS / browser location • Approximate accuracy: 15 m'],
  de: ['Vorhersagezeit: 19.10.2026, 18:00:00', 'Zuletzt aktualisiert: 18:28', 'Standort: über Geräte-GPS / Browserstandort ermittelt • Ungefähre Genauigkeit: 15 m']
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let checks = 0;
const hatalar = [];
const check = (condition, message) => { checks += 1; if (!condition) hatalar.push(message); };

const OLCUM = `(() => {
  const kart = document.getElementById('currentWeather');
  const h2 = document.getElementById('locationName');
  const meta = kart.querySelector('.gh-hero-meta');
  const ikonSatiri = document.getElementById('currentIcon').parentElement;
  const gorunur = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
  const satir = el => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size; };
  const kb = kart.getBoundingClientRect(), mb = meta.getBoundingClientRect(), hb = h2.getBoundingClientRect(), ib = ikonSatiri.getBoundingClientRect();
  const csKart = getComputedStyle(kart);
  const icSol = kb.left + parseFloat(csKart.paddingLeft), icSag = kb.right - parseFloat(csKart.paddingRight);
  const parcalar = [...meta.children].filter(gorunur).map(p => {
    const b = p.getBoundingClientRect();
    const metin = p.querySelector('[data-gh-last-update-text],[data-gh-location-source-text]');
    const ikon = p.querySelector('i.bi');
    const etiket = p.querySelector('[data-gh-last-update-label]');
    const bayat = p.querySelector('[data-gh-last-update-stale]');
    const ib2 = ikon.getBoundingClientRect();
    const kopya = p.cloneNode(true); kopya.querySelectorAll('.sr-only, .hidden').forEach(x => x.remove());
    return { id: p.id, metin: metin.textContent, gorunurMetin: kopya.textContent.replace(/\\s+/g, ' ').trim(), satir: satir(metin),
      tekSatir: b.height <= parseFloat(getComputedStyle(metin).lineHeight) + 2, sol: b.left, sag: b.right, ust: Math.round(b.top), alt: b.bottom, h: b.height,
      fs: parseFloat(getComputedStyle(metin).fontSize), ikonW: ib2.width, ikonH: ib2.height,
      ikonIcerik: getComputedStyle(ikon, '::before').content, ikonFont: getComputedStyle(ikon, '::before').fontFamily,
      ikonAria: ikon.getAttribute('aria-hidden'), title: p.title,
      etiket: etiket ? { metin: etiket.textContent, w: etiket.getBoundingClientRect().width, gorunur: etiket.getBoundingClientRect().width > 1 } : null,
      bayat: bayat ? { metin: bayat.textContent, gizli: getComputedStyle(bayat).display === 'none' } : null };
  });
  const satirlar = {};
  for (const p of parcalar) (satirlar[p.ust] ||= []).push(p);
  const merkezFarki = Object.values(satirlar).map(s => ((Math.min(...s.map(x => x.sol)) + Math.max(...s.map(x => x.sag))) / 2) - ((mb.left + mb.right) / 2));
  const kartMetni = kart.innerText;
  return { vw: document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth,
    metaSW: meta.scrollWidth, metaCW: meta.clientWidth, icSol, icSag, parcalar, satirSayisi: Object.keys(satirlar).length, merkezFarki,
    h2fs: parseFloat(getComputedStyle(h2).fontSize), h2W: Number(getComputedStyle(h2).fontWeight),
    ustAlan: ib.top - hb.top, metaIkonArasi: ib.top - mb.bottom, h2MetaArasi: mb.top - hb.bottom,
    ad: h2.textContent, updateTimeVar: !!document.getElementById('updateTime'),
    tahminMetni: /Tahmin saati|Forecast time|Vorhersagezeit/.test(kartMetni),
    gorunurEtiket: (() => { const k = meta.cloneNode(true); k.querySelectorAll('.sr-only').forEach(x => x.remove()); return /Son güncelleme|Last updated|Zuletzt aktualisiert/.test(k.textContent); })(),
    scheme: document.documentElement.getAttribute('data-scheme'), theme: document.documentElement.getAttribute('data-theme'), lang: document.documentElement.lang,
    kahin: (() => { const ms = Number(lastWeatherRenderSnapshot?.cache?.timestamp); if (!Number.isFinite(ms)) return null;
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
      return p.day + '.' + p.month + '.' + p.year + ' - ' + p.hour + ':' + p.minute; })() };
})()`;

// Ayni sayfada v10.8.90 ust alani: meta satiri gizlenir, eski uc satir eski siniflariyla eklenir.
const ESKI_KUR = metinler => `(() => {
  const h2 = document.getElementById('locationName');
  const meta = h2.parentElement.querySelector('.gh-hero-meta');
  meta.style.display = 'none';
  const siniflar = ['text-sm text-slate-400 mt-1 text-center', 'text-[11px] text-slate-500 mt-0.5 text-center', 'text-xs text-emerald-300 mt-1 text-center'];
  let onceki = h2;
  ${JSON.stringify(metinler)}.forEach((m, i) => { const p = document.createElement('p'); p.className = siniflar[i]; p.textContent = m; p.dataset.ghEskiAb = '1'; onceki.after(p); onceki = p; });
  const ib = document.getElementById('currentIcon').parentElement.getBoundingClientRect();
  return ib.top - h2.getBoundingClientRect().top;
})()`;
const ESKI_KALDIR = `(() => { document.querySelectorAll('[data-gh-eski-ab]').forEach(p => p.remove()); document.querySelector('#currentWeather .gh-hero-meta').style.display = ''; return true; })()`;

function yerlesimDenetle(o, etiket, { cihazKonumu = true, bayat = false } = {}) {
  check(!o.updateTimeVar && !o.tahminMetni, `${etiket}: tahmin saati hala kartta`);
  check(!o.gorunurEtiket, `${etiket}: gorunur "Son guncelleme:" etiketi var`);
  check(o.scrollW <= o.vw, `${etiket}: sayfa yatay tasma ${o.scrollW} > ${o.vw}`);
  check(o.metaSW <= o.metaCW + 0.5, `${etiket}: meta satiri tasiyor ${o.metaSW} > ${o.metaCW}`);
  check(o.parcalar.length === (cihazKonumu ? 2 : 1), `${etiket}: gorunur parca sayisi ${o.parcalar.length}`);
  check(o.h2fs >= 2 * Math.max(...o.parcalar.map(p => p.fs)) && o.h2W >= 800, `${etiket}: baslik baskin degil (h2 ${o.h2fs}px/${o.h2W})`);
  check(o.merkezFarki.every(f => Math.abs(f) <= 1), `${etiket}: meta ortali degil ${o.merkezFarki.map(f => f.toFixed(2)).join(',')}`);
  check(Math.abs(o.metaIkonArasi - 12) <= 0.5, `${etiket}: meta ile Su An satiri arasi ${o.metaIkonArasi} (12 bekleniyor)`);
  for (const p of o.parcalar) {
    const e = `${etiket} ${p.id}`;
    check(p.satir === 1, `${e}: metin tek satir degil (${p.satir}) "${p.metin}"`);
    check(p.sol >= o.icSol - 0.5 && p.sag <= o.icSag + 0.5, `${e}: kart icinden tasiyor`);
    check(p.ikonW > 4 && p.ikonH > 4 && /bootstrap-icons/.test(p.ikonFont) && p.ikonIcerik !== 'none' && p.ikonAria === 'true', `${e}: ikon cizilmiyor (${p.ikonW}x${p.ikonH} ${p.ikonFont} ${p.ikonIcerik})`);
    check(p.fs >= 10.5 && p.fs <= 12.5, `${e}: yazi boyu ${p.fs}px`);
    if (!bayat) check(p.tekSatir, `${e}: parca tek satir degil (h=${p.h})`);
  }
  const g = o.parcalar.find(p => p.id === 'ghLastUpdate');
  check(g && TARIH_DESENI.test(g.metin), `${etiket}: guncelleme bicimi "${g?.metin}"`);
  if (!bayat) check(g && g.gorunurMetin === g.metin, `${etiket}: gorunur guncelleme metni "${g?.gorunurMetin}"`);
  check(g && g.metin === o.kahin, `${etiket}: guncelleme ${g?.metin} != kahin ${o.kahin}`);
  check(g && g.etiket && !g.etiket.gorunur && g.etiket.metin === `${ETIKET[o.lang]}:` && g.title === ETIKET[o.lang], `${etiket}: etiket ${JSON.stringify(g?.etiket)} title=${g?.title}`);
  check(g && (bayat ? !g.bayat.gizli && g.bayat.metin.startsWith('·') : g.bayat.gizli), `${etiket}: bayat parcasi ${JSON.stringify(g?.bayat)}`);
  const k = o.parcalar.find(p => p.id === 'locationSourceNote');
  if (cihazKonumu) check(o.ad === KONUM.ad, `${etiket}: baslik "${o.ad}"`);
  if (cihazKonumu) check(k && k.metin === KONUM_METNI[o.lang] && k.gorunurMetin === KONUM_METNI[o.lang] && k.title === DOGRULUK[o.lang], `${etiket}: konum notu "${k?.gorunurMetin}" title="${k?.title}"`);
  else check(!k, `${etiket}: elle aranan konumda konum notu gorunuyor`);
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
  const ozet = { url, ab: [], konsolHatalari: [], konsolUyarilari: 0, kontrast: { olculen: 0 } };

  // Konsol: startBrowser yalniz istisnalari topluyor; acilis dahil tum konsol hatalari icin
  // dinleyici takilip sayfa yeniden yuklenir.
  browser.ws.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.method === 'Runtime.consoleAPICalled') {
      if (m.params.type === 'error') ozet.konsolHatalari.push({ tur: 'console.error', metin: (m.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300) });
      if (m.params.type === 'warning') ozet.konsolUyarilari += 1;
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') ozet.konsolHatalari.push({ tur: `log/${m.params.entry.source}`, metin: `${m.params.entry.text} ${m.params.entry.url || ''}`.slice(0, 300) });
  });
  await send('Log.enable');
  await send('Page.reload', { ignoreCache: true });
  await wait(500);
  await browser.ensureReady();

  const katmanlariKapat = async () => {
    const k = await evalp(`(() => { const k = []; if (document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')) { document.getElementById('ghHelpClose').click(); k.push('yardim'); }
      for (const [kart, d] of [['ghYenilikKarti','ghYenilikKapat'],['ghGecmisDuyuruKarti','ghGecmisDuyuruKapat'],['ghGelecekDuyuruKarti','ghGelecekDuyuruKapat'],['ghRuscaDuyuruKarti','ghRuscaDuyuruKapat']])
        if (document.getElementById(kart)?.classList.contains('gh-gorunur')) { document.getElementById(d)?.click(); k.push(kart); } return k; })()`);
    if (k.length) { (ozet.kapatilan ||= []).push(...k); await wait(400); }
  };
  const ekran = async ad => {
    if (!ekranDizini) return;
    await katmanlariKapat();
    await evalp(`document.activeElement?.blur(); window.scrollTo(0, 0); true`);
    const b = await evalp(`(() => { const k = document.getElementById('currentWeather'); k.scrollIntoView({ block: 'start', behavior: 'instant' }); const r = k.getBoundingClientRect(); const ozet = document.getElementById('currentIcon').parentElement.getBoundingClientRect(); return { x: 0, y: r.top + scrollY - 8, width: document.documentElement.clientWidth, height: ozet.bottom - r.top + 28 }; })()`);
    await wait(250);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 }, captureBeyondViewport: true });
    fs.writeFileSync(path.join(ekranDizini, `${ad}.png`), Buffer.from(shot.data, 'base64'));
  };
  const cihazMeta = `{ isDeviceLocation: true, accuracy: ${KONUM.dogruluk}, sourceText: 'GPS / tarayıcı konumu', nameLanguage: 'tr', localizedNames: { tr: ${JSON.stringify(KONUM.ad)} } }`;

  try {
    for (let i = 0; i < 16 && !ozet.yardimAcikti; i++) {
      ozet.yardimAcikti = await evalp(`!!document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`);
      if (!ozet.yardimAcikti) await wait(500);
    }
    await katmanlariKapat();
    const kimlik = () => evalp(`({ surum: document.getElementById('ghVersionLine')?.textContent.trim() || null, build: document.querySelector('meta[name="gh-build"]')?.content || null, title: document.title })`);
    Object.assign(ozet, await kimlik());
    check(/^v\d+\.\d+\.\d+$/.test(ozet.surum || ''), `surum okunamadi (${ozet.surum})`);
    if (process.env.GH_BEKLENEN_SURUM) check(ozet.surum === process.env.GH_BEKLENEN_SURUM, `hedef surum ${process.env.GH_BEKLENEN_SURUM} degil: ${ozet.surum}`);
    check(ozet.title.includes(ozet.surum), `title (${ozet.title}) rozetle ayni surumu tasimiyor`);
    // Yalniz test: dil degisiminde cihaz konumu icin ters cografi kodlama istegi atilmasin.
    await evalp(`window.relocalizeSelectedLocation = async () => false; true`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await evalp(`applyLanguage('tr', { persist: false, rerender: false }); applyColorScheme('dark'); true`);
    // Taze profilde uygulama kendi acilis konumunu yukler; once o oturur (aksi halde gec biten
    // acilis istegi cizimi ezer). Sonra AYNI veriden cihaz konumu bilgisiyle yeniden cizilir:
    // ust bilgi veriden bagimsizdir, ek ag istegi gerekmez.
    const ilkCizim = async () => {
      for (let i = 0; i < 120; i++) {
        if (await evalp(`!!lastWeatherRenderSnapshot && !document.getElementById('currentWeather').classList.contains('hidden') && !document.getElementById('ghLastUpdate').classList.contains('hidden')`)) return true;
        await wait(250);
      }
      return false;
    };
    let acilis = await ilkCizim();
    if (!acilis) {
      await evalp(`getWeather(${KONUM.lat}, ${KONUM.lon}, ${JSON.stringify(KONUM.ad)}, ${cihazMeta}).then(() => true)`);
      acilis = await ilkCizim();
    }
    check(acilis, 'acilista hava verisi cizilmedi');
    await wait(1500);
    // Acilis yuklemesinin birakdigi bekleyen yerel ad (ayni koordinat) basligi ezmesin.
    const cihazKonumuCiz = `(() => { pendingLocalizedLocationLabel = null; renderWeatherUI(lastWeatherRenderSnapshot.cache, ${JSON.stringify(KONUM.ad)}, ${cihazMeta}); return true; })()`;
    await evalp(cihazKonumuCiz);
    // Her olcumden once: arka planda baska bir cizim ekrani degistirdiyse geri kur (sayilir).
    ozet.yenidenKurulum = 0;
    const cihazKonumuGuvence = async () => {
      const dogru = await evalp(`lastWeatherRenderSnapshot?.name === ${JSON.stringify(KONUM.ad)} && lastWeatherRenderSnapshot?.locationMeta?.isDeviceLocation === true`);
      if (!dogru) { ozet.yenidenKurulum += 1; await evalp(cihazKonumuCiz); await wait(150); }
    };
    await katmanlariKapat();
    const cekirdek = await evalp(`({ sart: document.getElementById('conditionText').textContent.trim(), temp: document.getElementById('temp').textContent.trim(), ikon: !!document.querySelector('#currentIcon i'), metrik: document.querySelectorAll('#currentMetrics [data-metric-card]').length })`);
    ozet.cekirdek = cekirdek;
    check(cekirdek.sart && cekirdek.sart !== '--' && /°[CF]/.test(cekirdek.temp) && cekirdek.ikon && cekirdek.metrik >= 8, `kartin geri kalani bozuk: ${JSON.stringify(cekirdek)}`);
    await cihazKonumuGuvence();
    const ilk = await evalp(OLCUM);
    ozet.ornek = { guncelleme: ilk.parcalar.find(p => p.id === 'ghLastUpdate')?.gorunurMetin, konum: ilk.parcalar.find(p => p.id === 'locationSourceNote')?.gorunurMetin };
    await ekran('ust-bilgi-1280px-koyu-tr');

    // 1) Yerlesim matrisi + A/B yukseklik
    for (const w of GENISLIKLER) {
      const mobil = w < 1024;
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: mobil ? 800 : 900, deviceScaleFactor: 1, mobile: mobil });
      await wait(200);
      for (const scheme of ['dark', 'light']) {
        await evalp(`applyColorScheme(${JSON.stringify(scheme)}); true`);
        await wait(350);
        for (const lang of ['tr', 'en', 'de']) {
          await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: true }); true`);
          await wait(150);
          await cihazKonumuGuvence();
          const o = await evalp(OLCUM);
          const etiket = `${w}px/${scheme}/${lang}`;
          check(o.scheme === scheme && o.lang === lang, `${etiket}: sema/dil uygulanmadi (${o.scheme}/${o.lang})`);
          yerlesimDenetle(o, etiket);
          if (scheme === 'dark') {
            const eski = await evalp(ESKI_KUR(ESKI[lang]));
            await evalp(ESKI_KALDIR);
            ozet.ab.push({ w, lang, eski: Math.round(eski * 10) / 10, yeni: Math.round(o.ustAlan * 10) / 10, metaSatir: o.satirSayisi });
            check(o.ustAlan < eski - 0.5, `${etiket}: ust alan kisalmadi (eski ${eski}, yeni ${o.ustAlan})`);
          }
        }
      }
      if ([320, 390, 1280].includes(w)) {
        for (const scheme of ['dark', 'light']) {
          await evalp(`applyColorScheme(${JSON.stringify(scheme)}); applyLanguage('tr', { persist: false, rerender: true }); true`);
          await wait(350);
          await ekran(`ust-bilgi-${w}px-${scheme === 'dark' ? 'koyu' : 'acik'}-tr`);
        }
      }
      if (w === 390) {
        await evalp(`applyColorScheme('dark'); true`);
        for (const lang of ['en', 'de']) {
          await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: true }); true`);
          await wait(200);
          await ekran(`ust-bilgi-390px-koyu-${lang}`);
        }
        await evalp(`applyLanguage('tr', { persist: false, rerender: true }); true`);
        await evalp(ESKI_KUR(ESKI.tr));
        await ekran('eski-v10.8.90-ust-bilgi-390px-koyu-tr');
        await evalp(ESKI_KALDIR);
      }
    }

    // 2) Mevsimsel temalar x sema: ust bilgi metin ve ikon kontrasti
    for (const w of [390, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 1024 });
      for (const scheme of ['dark', 'light']) {
        for (const tema of ['autumn', 'winter', 'spring', 'summer', 'default']) {
          await evalp(`applyColorScheme(${JSON.stringify(scheme)}); applyTheme(${JSON.stringify(tema)}); applyLanguage('tr', { persist: false, rerender: true }); true`);
          await wait(700);
          await cihazKonumuGuvence();
          const o = await evalp(OLCUM);
          const etiket = `${w}px/${scheme}/tema-${tema}`;
          check(o.theme === tema, `${etiket}: tema uygulanmadi (${o.theme})`);
          yerlesimDenetle(o, etiket);
          const k = await evalp(DENETIM_IFADESI);
          const ihlal = k.ihlal.filter(x => /^#(ghLastUpdate|locationSourceNote)\b/.test(x.yol));
          ozet.kontrast.olculen += 1;
          check(ihlal.length === 0, `${etiket}: kontrast ihlali ${JSON.stringify(ihlal)}`);
          // A/B (bilgi): ayni zeminde v10.8.90 ust alaninin en kotu orani
          await evalp(ESKI_KUR(ESKI.tr));
          const ke = await evalp(DENETIM_IFADESI);
          await evalp(ESKI_KALDIR);
          const eskiIhlal = ke.ihlal.filter(x => /^#currentWeather > div\.border-b[^>]* > p\./.test(x.yol));
          const enKotu = l => l.reduce((m, x) => Math.min(m, x.oran), Infinity);
          ozet.kontrast.ab = ozet.kontrast.ab || [];
          ozet.kontrast.ab.push({ etiket, eskiIhlal: eskiIhlal.length, eskiMin: Number.isFinite(enKotu(eskiIhlal)) ? enKotu(eskiIhlal) : null, yeniIhlal: ihlal.length });
          if (w === 390 && tema !== 'default') await ekran(`ust-bilgi-390px-${scheme === 'dark' ? 'koyu' : 'acik'}-${tema}`);
        }
      }
      await evalp(`applyTheme('auto'); applyColorScheme('dark'); true`);
    }

    // 3) Bayat veri uyarisi en dar ekranda: tarih tek satir, tasma yok; sonra geri alinir
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
    await evalp(`applyLanguage('tr', { persist: false, rerender: true }); true`);
    await wait(200);
    await cihazKonumuGuvence();
    const asilDamga = await evalp(`lastWeatherRenderSnapshot.cache.timestamp`);
    await evalp(`lastWeatherRenderSnapshot.cache.timestamp = Date.now() - WEATHER_DATA_MAX_AGE_MS - 60000; ghYenilemeSebebi = 'istek çakıştı'; ghSonGuncellemeYaz(); true`);
    const b = await evalp(OLCUM);
    yerlesimDenetle(b, '320px/bayat', { bayat: true });
    ozet.bayat = b.parcalar.find(p => p.id === 'ghLastUpdate')?.gorunurMetin;
    check(ozet.bayat && ozet.bayat.endsWith('· yenilenemedi (istek çakıştı)'), `bayat metni: ${ozet.bayat}`);
    await ekran('ust-bilgi-320px-koyu-tr-bayat');
    await evalp(`lastWeatherRenderSnapshot.cache.timestamp = ${asilDamga}; ghYenilemeSebebi = null; ghSonGuncellemeYaz(); true`);
    const geri = await evalp(OLCUM);
    yerlesimDenetle(geri, '320px/bayat-sonrasi');

    // 4) Elle aranan konum: konum notu gizli, guncelleme tek basina ortada (ayni veriden cizim)
    for (const w of [320, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 1024 });
      await evalp(`renderWeatherUI(lastWeatherRenderSnapshot.cache, 'Bandırma, Balıkesir', {}); true`);
      await wait(200);
      yerlesimDenetle(await evalp(OLCUM), `${w}px/elle-konum`, { cihazKonumu: false });
    }
    await ekran('ust-bilgi-1280px-koyu-tr-elle-konum');

    const son = await kimlik();
    check(son.surum === ozet.surum && son.build === ozet.build, `test sirasinda surum/build degisti: ${JSON.stringify(son)}`);
    ozet.sayfaHatalari = browser.pageErrors.slice();
    check(browser.pageErrors.length === 0, `sayfa istisnalari: ${browser.pageErrors.join(' | ')}`);
    // Yerel test sunucusu service worker'i bilerek 404 ile kapatir (live-20 startServer).
    for (const h of ozet.konsolHatalari) if (!hedef && /bad HTTP response code \(404\) was received when fetching the script/.test(h.metin)) h.tur += ' [beklenen: yerel sunucu SW kapali]';
    const uygulamaHatasi = ozet.konsolHatalari.filter(h => /TypeError|ReferenceError|SyntaxError|updateTime|ghLastUpdate|locationSource|ghSonGuncelleme|gh-hero-meta/.test(h.metin));
    check(uygulamaHatasi.length === 0, `uygulama kodu konsol hatasi: ${JSON.stringify(uygulamaHatasi)}`);
  } finally {
    await browser.close();
    if (server) { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
  }

  if (process.env.GH_OZET_JSON) fs.writeFileSync(process.env.GH_OZET_JSON, JSON.stringify(ozet, null, 2));
  console.log(`hedef: ${ozet.url} · surum: ${ozet.surum} · build: ${ozet.build || '-'}`);
  console.log(`  ornek: "${ozet.ornek?.guncelleme}" | "${ozet.ornek?.konum}" · bayat: "${ozet.bayat}"`);
  console.log(`  kartin geri kalani: ${JSON.stringify(ozet.cekirdek)}`);
  console.log('  ust alan yuksekligi (baslik ustu -> Su An satiri), eski v10.8.90 -> yeni v10.8.91:');
  for (const a of ozet.ab) console.log(`    ${String(a.w).padStart(4)}px ${a.lang}: ${a.eski} -> ${a.yeni} px (−${(a.eski - a.yeni).toFixed(1)} px, meta ${a.metaSatir} satir)`);
  console.log(`  kontrast: ${ozet.kontrast.olculen} tema/sema/genislik olcumu; yeni ust bilgi WCAG ihlali 0 bekleniyor`);
  for (const k of ozet.kontrast.ab || []) if (k.eskiIhlal) console.log(`    A/B ${k.etiket}: eski v10.8.90 ust alan ${k.eskiIhlal} ihlal (en kotu ${k.eskiMin}:1) -> yeni ${k.yeniIhlal}`);
  console.log(`  cihaz konumu cizimi yeniden kuruldu: ${ozet.yenidenKurulum} kez (arka plan cizimi ezdiginde)`);
  console.log(`  sayfa istisnasi: ${ozet.sayfaHatalari?.length ?? '?'} · konsol hatasi: ${ozet.konsolHatalari.length} · konsol uyarisi: ${ozet.konsolUyarilari}`);
  for (const h of ozet.konsolHatalari) console.log(`    KONSOL ${h.tur}: ${h.metin}`);
  if (ozet.kapatilan) console.log(`  kapatilan acilis katmanlari: ${ozet.kapatilan.join(', ')}`);
  if (hatalar.length) {
    for (const h of hatalar.slice(0, 40)) console.log(`  BULGU: ${h}`);
    console.log(`v10.8.91 ust bilgi DOM: FAIL (${hatalar.length}/${checks} bulgu)`);
    process.exit(1);
  }
  console.log(`v10.8.91 ust bilgi DOM: PASS (${checks} kontrol; 7 genislik x 3 dil x 2 sema + 5 tema x 2 sema x 2 genislik + bayat + elle konum)`);
}

main().catch(error => { console.error(error); process.exit(1); });
