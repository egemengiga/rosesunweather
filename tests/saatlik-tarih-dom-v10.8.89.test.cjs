// v10.8.89 saatlik kart basligi "HH:mm - GG/AA" — gercek Chromium yerlesim ve davranis testi.
// Yerel calisma dizini (varsayilan) veya GH_HEDEF ile yayimlanmis ortam olculur.
//   - Uc konum (Istanbul, Tokyo, New York): her basligin saat + gun/ayi, uygulamanin
//     kendi saatlik verisinden bagimsiz hesaplanan 24 saatlik pencereyle birebir eslesir
//   - 320-1280 px x TR/EN/DE x koyu/acik + bes mevsimsel tema: baslik tek satir, kesilmez,
//     ortada, saat kalin / tarih normal; sayfa ve kart tasmasi yok
//   - Ayni sayfada A/B: eski (yalniz saat) basliga gore kart genisligi/yuksekligi farki
//   - WCAG kontrast: baslik metni eski basliga gore dusmez (A/B; onceden var olan ihlal ayrica raporlanir)
//   - Fare surukleme ve dokunmatik yatay kaydirma calisir (ilk ziyaretteki yardim penceresi
//     once kapatilir; aksi halde gercek giris olaylari pencereye gider)
// GH_EKRAN_DIZINI verilirse saatlik bolumun PNG goruntuleri kaydedilir.
const fs = require('node:fs');
const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');
const { DENETIM_IFADESI } = require('./lib/kontrast-denetci.cjs');

const KONUMLAR = [
  { ad: 'Tokyo', kisa: 'tokyo', lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
  { ad: 'New York', kisa: 'new-york', lat: 40.7128, lon: -74.006, tz: 'America/New_York' },
  { ad: 'Bandırma', kisa: 'bandirma', lat: 40.3522, lon: 27.9767, tz: 'Europe/Istanbul' }
];
const GENISLIKLER = [320, 360, 390, 412, 768, 1024, 1280];
const BASLIK_DESENI = /^\d{2}:\d{2}( \(UTC[+-]\d{2}:\d{2}\))? - \d{2}\/\d{2}$/;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let checks = 0;
const hatalar = [];
const check = (condition, message) => { checks += 1; if (!condition) hatalar.push(message); };

// Uygulamanin saatlik verisinden BAGIMSIZ kahin: Open-Meteo yerel saat metni zaten
// konumun takvimindedir; ofsetli/sayisal deger Intl ile verinin kendi timezone alaninda cozulur.
const ESLESTIR = `(() => {
  const data = lastWeatherRenderSnapshot?.cache?.activeData;
  const zamanlar = data?.hourly?.time || [];
  const tz = data?.timezone;
  const bicim = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const kahin = zamanlar.map(t => {
    const m = typeof t === 'string' && t.match(/^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})$/);
    if (m) return m[4] + ':' + m[5] + ' - ' + m[3] + '/' + m[2];
    const d = typeof t === 'number' ? new Date(t * 1000) : new Date(t);
    const p = Object.fromEntries(bicim.formatToParts(d).map(x => [x.type, x.value]));
    return p.hour + ':' + p.minute + ' - ' + p.day + '/' + p.month;
  });
  const basliklar = [...document.querySelectorAll('#hourlyForecast > div > p:first-child')].map(p => p.textContent.trim());
  let pencere = -1;
  for (let j = 0; j + basliklar.length <= kahin.length; j++) {
    if (basliklar.every((b, k) => b.replace(/ \\(UTC[^)]*\\)/, '') === kahin[j + k])) { pencere = j; break; }
  }
  return { tz, aktifTz: activeLocationTimeZone, basliklar, pencere, ornek: kahin.slice(0, 3) };
})()`;

const OLCUM = `(() => {
  const kap = document.getElementById('hourlyForecast');
  const kartlar = [...kap.children];
  const metinKutusu = el => { const r = document.createRange(); r.selectNodeContents(el); return { kutu: r.getBoundingClientRect(), satir: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size }; };
  const olc = k => {
    const p = k.querySelector('p');
    const m = metinKutusu(p);
    const kb = k.getBoundingClientRect();
    let digerMax = 0;
    for (const el of k.children) if (el !== p) digerMax = Math.max(digerMax, metinKutusu(el).kutu.width);
    return { p, m, kb, digerMax };
  };
  const sonuc = { vw: document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth,
    kap: { sw: kap.scrollWidth, cw: kap.clientWidth }, kartlar: [],
    scheme: document.documentElement.getAttribute('data-scheme'), theme: document.documentElement.getAttribute('data-theme'), lang: document.documentElement.lang };
  for (const k of kartlar) {
    const { p, m, kb, digerMax } = olc(k);
    const span = p.querySelector('span');
    const csP = getComputedStyle(p);
    const yeni = { metin: p.textContent.trim(), saat: span ? span.textContent : null, satir: m.satir, pH: p.getBoundingClientRect().height,
      lineH: parseFloat(csP.lineHeight), pSW: p.scrollWidth, pCW: p.clientWidth, kartW: kb.width, kartH: kb.height,
      kartSW: k.scrollWidth, kartCW: k.clientWidth, metinW: m.kutu.width, digerMax,
      wSpan: span ? Number(getComputedStyle(span).fontWeight) : 0, wP: Number(csP.fontWeight), fs: csP.fontSize,
      merkezFark: ((m.kutu.left + m.kutu.right) / 2) - ((kb.left + kb.right) / 2) };
    // A/B: ayni kartta eski v10.8.88 basligi (yalniz saat, nowrap/span yok)
    const eskiHtml = p.innerHTML, eskiSinif = p.className;
    p.className = 'text-sm text-slate-400 mb-2';
    p.textContent = yeni.saat || '';
    const eb = k.getBoundingClientRect();
    yeni.eskiW = eb.width; yeni.eskiH = eb.height;
    p.className = eskiSinif; p.innerHTML = eskiHtml;
    sonuc.kartlar.push(yeni);
  }
  return sonuc;
})()`;

function yerlesimDenetle(o, etiket) {
  check(o.kartlar.length === 24, `${etiket}: kart sayisi ${o.kartlar.length}`);
  check(o.scrollW <= o.vw, `${etiket}: sayfa yatay tasma ${o.scrollW} > ${o.vw}`);
  check(o.kap.sw > o.kap.cw, `${etiket}: saatlik serit yatay kaydirilabilir degil (${o.kap.sw}/${o.kap.cw})`);
  o.kartlar.forEach((k, i) => {
    const e = `${etiket} kart${i + 1} "${k.metin}"`;
    check(BASLIK_DESENI.test(k.metin), `${e}: bicim HH:mm - GG/AA degil`);
    check(k.satir === 1 && k.pH <= k.lineH + 1, `${e}: baslik tek satir degil (satir=${k.satir}, h=${k.pH})`);
    check(k.pSW <= k.pCW + 0.5, `${e}: baslik kesiliyor (${k.pSW} > ${k.pCW})`);
    check(k.kartSW <= k.kartCW + 0.5, `${e}: kart icerigi tasiyor`);
    check(k.wSpan >= 700 && k.wP <= 500, `${e}: agirlik saat=${k.wSpan} tarih=${k.wP}`);
    check(Math.abs(k.merkezFark) <= 1, `${e}: baslik ortada degil (${k.merkezFark.toFixed(2)})`);
    check(Math.abs(k.kartH - k.eskiH) <= 0.5, `${e}: kart yuksekligi degisti ${k.eskiH} -> ${k.kartH}`);
  });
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
  const ozet = { url, konumlar: [], genislikFarki: { max: 0, kartlar: 0, toplam: 0 }, kontrastOnceden: [] };

  const kartlarHazir = async () => {
    for (let i = 0; i < 80; i++) {
      const n = await evalp(`document.querySelectorAll('#hourlyForecast > div').length`).catch(() => 0);
      if (n >= 24) return true;
      await wait(250);
    }
    return false;
  };
  const katmanlariKapat = async () => {
    const kapatilan = await evalp(`(() => {
      const k = [];
      const ov = document.getElementById('ghHelpOverlay');
      if (ov?.classList.contains('gh-acik')) { document.getElementById('ghHelpClose').click(); k.push('yardim'); }
      for (const [kart, dugme] of [['ghYenilikKarti', 'ghYenilikKapat'], ['ghGecmisDuyuruKarti', 'ghGecmisDuyuruKapat'], ['ghGelecekDuyuruKarti', 'ghGelecekDuyuruKapat'], ['ghRuscaDuyuruKarti', 'ghRuscaDuyuruKapat']]) {
        const el = document.getElementById(kart);
        if (el?.classList.contains('gh-gorunur')) { (document.getElementById(dugme) || el.querySelector('.gh-yk-kapat'))?.click(); k.push(kart); }
      }
      return k;
    })()`);
    if (kapatilan.length) { (ozet.kapatilanKatmanlar ||= []).push(...kapatilan); await wait(400); }
  };
  const kontrastBaslik = async () => {
    const k = await evalp(DENETIM_IFADESI);
    const ihlal = k.ihlal.filter(x => x.yol.startsWith('#hourlyForecast') && /> p\.text-sm|> span\.font-bold/.test(x.yol));
    const enKotu = ihlal.reduce((a, x) => (!a || x.oran < a.oran ? x : a), null);
    return { min: enKotu ? enKotu.oran : null, on: enKotu?.on, zemin: enKotu?.zemin };
  };
  const seritNoktasi = async oran => {
    for (let i = 0; i < 20; i++) {
      await katmanlariKapat();
      const n = await evalp(`(() => { const s = document.getElementById('hourlyForecast'); s.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = s.getBoundingClientRect(); const x = b.left + b.width * ${oran}, y = b.top + b.height / 2; return { x, y }; })()`);
      await wait(250);
      const isabet = await evalp(`(() => { const el = document.elementFromPoint(${n.x}, ${n.y}); return !!(el && el.closest('#hourlyForecast')); })()`);
      if (isabet) return n;
    }
    return null;
  };
  const ekran = async ad => {
    if (!ekranDizini) return;
    await katmanlariKapat();
    // Goruntu durtme animasyonunun ortasinda degil, seridin basinda alinsin.
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await evalp(`stopHourlyNudge({ reset: true }); document.getElementById('hourlyForecast').scrollLeft = 0; true`);
    const b = await evalp(`(() => { const s = document.getElementById('hourlyForecastContainer'); s.scrollIntoView({ block: 'center' }); const r = s.getBoundingClientRect(); return { x: 0, y: r.top + scrollY - 12, width: document.documentElement.clientWidth, height: r.height + 24 }; })()`);
    await wait(250);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 }, captureBeyondViewport: true });
    fs.writeFileSync(path.join(ekranDizini, `${ad}.png`), Buffer.from(shot.data, 'base64'));
    await send('Emulation.setEmulatedMedia', { features: [] });
  };

  try {
    for (let i = 0; i < 60; i++) {
      const hazir = await evalp(`typeof getWeather === 'function' && document.readyState === 'complete'`).catch(() => false);
      if (hazir) break;
      await wait(500);
    }
    ozet.surum = await evalp(`document.getElementById('ghVersionLine')?.textContent.trim()`);
    // Taze profilde "Nasil kullanilir?" penceresi ~2 sn sonra kendiliginden acilir ve sayfayi
    // orter; ardindan duyuru kartlari gelebilir. Gorulmesini bekleyip kapat.
    for (let i = 0; i < 16 && !ozet.yardimAcikti; i++) {
      ozet.yardimAcikti = await evalp(`!!document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`);
      if (!ozet.yardimAcikti) await wait(500);
    }
    await katmanlariKapat();
    check(await evalp(`!document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`), 'yardim penceresi kapanmadi');
    // Surum, ilk yuklemedeki olasi service worker yenilemesinden SONRA okunur.
    const kimlik = async () => evalp(`({ surum: document.getElementById('ghVersionLine')?.textContent.trim() || null, build: document.querySelector('meta[name="gh-build"]')?.content || null })`);
    Object.assign(ozet, await kimlik());
    const beklenen = process.env.GH_BEKLENEN_SURUM || '';
    check(/^v\d+\.\d+\.\d+$/.test(ozet.surum || ''), `surum DOM'dan okunamadi (${ozet.surum})`);
    if (beklenen) check(ozet.surum === beklenen, `hedef surum ${beklenen} degil: ${ozet.surum}`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await evalp(`applyLanguage('tr', { persist: false, rerender: false }); applyColorScheme('dark'); true`);

    // 1) Konumun saat dilimi: her baslik bagimsiz kahinin 24 saatlik penceresiyle eslesmeli
    for (const k of KONUMLAR) {
      await evalp(`getWeather(${k.lat}, ${k.lon}, ${JSON.stringify(k.ad)}, { selectionMode: 'manual' }).then(() => true)`);
      check(await kartlarHazir(), `${k.ad}: saatlik kartlar gelmedi`);
      await wait(400);
      const e = await evalp(ESLESTIR);
      check(e.tz === k.tz && e.aktifTz === k.tz, `${k.ad}: saat dilimi ${e.tz}/${e.aktifTz}, beklenen ${k.tz}`);
      check(e.basliklar.length === 24 && e.pencere >= 0, `${k.ad}: basliklar kahinle eslesmedi: ${e.basliklar.slice(0, 3).join(' | ')} ... kahin ${e.ornek.join(' | ')}`);
      const gecis = e.basliklar.findIndex((b, i) => i > 0 && b.slice(-5) !== e.basliklar[i - 1].slice(-5));
      ozet.konumlar.push({ ad: k.ad, tz: e.tz, ilk: e.basliklar[0], son: e.basliklar[23], gunGecisi: gecis > 0 ? `${e.basliklar[gecis - 1]} → ${e.basliklar[gecis]}` : 'yok' });
      if (gecis > 0) {
        check(e.basliklar[gecis].startsWith('00:'), `${k.ad}: gun gece yarisindan baska saatte degisti (${e.basliklar[gecis]})`);
      }
      await ekran(`saatlik-${k.kisa}-1280px-koyu-tr`);
    }

    // 2) Yerlesim matrisi (son konum Bandirma): genislik x sema x dil
    for (const w of GENISLIKLER) {
      const mobil = w < 1024;
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: mobil ? 800 : 900, deviceScaleFactor: 1, mobile: mobil });
      await wait(200);
      for (const scheme of ['dark', 'light']) {
        await evalp(`applyColorScheme(${JSON.stringify(scheme)}); true`);
        await wait(400);
        for (const lang of ['tr', 'en', 'de']) {
          await evalp(`applyLanguage(${JSON.stringify(lang)}, { persist: false, rerender: true }); true`);
          await kartlarHazir();
          await wait(120);
          const o = await evalp(OLCUM);
          const etiket = `${w}px/${scheme}/${lang}`;
          check(o.scheme === scheme && o.lang === lang, `${etiket}: sema/dil uygulanmadi (${o.scheme}/${o.lang})`);
          yerlesimDenetle(o, etiket);
          for (const k of o.kartlar) {
            const fark = k.kartW - k.eskiW;
            ozet.genislikFarki.toplam += 1;
            if (fark > 0.5) ozet.genislikFarki.kartlar += 1;
            ozet.genislikFarki.max = Math.max(ozet.genislikFarki.max, fark);
          }
        }
      }
      if ([320, 390, 1280].includes(w)) {
        for (const scheme of ['dark', 'light']) {
          await evalp(`applyColorScheme(${JSON.stringify(scheme)}); applyLanguage('tr', { persist: false, rerender: true }); true`);
          await kartlarHazir();
          await ekran(`saatlik-bandirma-${w}px-${scheme === 'dark' ? 'koyu' : 'acik'}-tr`);
        }
      }
    }

    // 3) Mevsimsel temalar + kontrast (yalniz saatlik baslik metni)
    for (const w of [390, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 1024 });
      for (const scheme of ['dark', 'light']) {
        for (const tema of ['autumn', 'winter', 'spring', 'summer', 'default']) {
          await evalp(`applyColorScheme(${JSON.stringify(scheme)}); applyTheme(${JSON.stringify(tema)}); applyLanguage('tr', { persist: false, rerender: false }); true`);
          // Kartlarda background-color 0.3 sn gecisi var; ara renk olculmesin.
          await wait(700);
          const o = await evalp(OLCUM);
          const etiket = `${w}px/${scheme}/tema-${tema}`;
          check(o.theme === tema, `${etiket}: tema uygulanmadi (${o.theme})`);
          yerlesimDenetle(o, etiket);
          const yeniK = await kontrastBaslik();
          await evalp(`(() => { window.__eskiBaslik = []; for (const p of document.querySelectorAll('#hourlyForecast > div > p:first-child')) { const s = p.querySelector('span'); window.__eskiBaslik.push([p, p.className, p.innerHTML]); const t = s ? s.textContent : p.textContent; p.className = 'text-sm text-slate-400 mb-2'; p.textContent = t; } return true; })()`);
          const eskiK = await kontrastBaslik();
          await evalp(`(() => { for (const [p, c, h] of window.__eskiBaslik) { p.className = c; p.innerHTML = h; } delete window.__eskiBaslik; return true; })()`);
          check(yeniK.min === null || (eskiK.min !== null && yeniK.min >= eskiK.min - 0.01),
            `${etiket}: baslik kontrasti dustu (eski ${eskiK.min}, yeni ${yeniK.min})`);
          if (yeniK.min !== null) ozet.kontrastOnceden.push({ etiket, eski: eskiK.min, yeni: yeniK.min, on: yeniK.on, zemin: yeniK.zemin });
          if (w === 390 && tema !== 'default') await ekran(`saatlik-bandirma-390px-${scheme === 'dark' ? 'koyu' : 'acik'}-${tema}`);
        }
      }
      await evalp(`applyTheme('auto'); applyColorScheme('dark'); true`);
    }

    // 4) En uzun bicim (DST tekrar saati) dar ekranda kesilmez, tek satir kalir
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
    await wait(150);
    const uzun = await evalp(`(() => {
      const p = document.querySelector('#hourlyForecast > div > p');
      const eski = p.innerHTML;
      p.innerHTML = '<span class="font-bold">02:00 (UTC+02:00)</span> - 25/10';
      const r = document.createRange(); r.selectNodeContents(p);
      const satir = new Set([...r.getClientRects()].map(x => Math.round(x.top))).size;
      const s = { satir, pSW: p.scrollWidth, pCW: p.clientWidth, kartW: p.parentElement.getBoundingClientRect().width, scrollW: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth };
      p.innerHTML = eski;
      return s;
    })()`);
    check(uzun.satir === 1 && uzun.pSW <= uzun.pCW + 0.5 && uzun.scrollW <= uzun.vw, `DST uzun baslik 320px: ${JSON.stringify(uzun)}`);
    ozet.dstUzunBaslik = uzun;

    // 5) Fare ile surukleme (masaustu) ve dokunmatik kaydirma (mobil). Durtme animasyonu
    // scrollLeft degerini her karede yazdigi icin olcum azaltilmis hareket tercihinde yapilir
    // (urun bu tercihte animasyonu zaten kapatir); nokta, gec yuklenen kartlarin
    // kaydirdigi yerlesimde gercekten seride dustugu dogrulanarak secilir.
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await evalp(`stopHourlyNudge({ reset: true }); document.getElementById('hourlyForecast').scrollLeft = 0; true`);
    const nokta = await seritNoktasi(0.7);
    check(nokta, 'fare: seritte tiklanabilir nokta bulunamadi');
    if (nokta) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: nokta.x, y: nokta.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nokta.x, y: nokta.y, button: 'left', buttons: 1, clickCount: 1 });
      check(await evalp(`document.getElementById('hourlyForecast').classList.contains('dragging')`), 'fare: surukleme baslamadi');
      for (let s = 1; s <= 10; s++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: nokta.x - s * 40, y: nokta.y, button: 'left', buttons: 1 });
        await wait(16);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nokta.x - 400, y: nokta.y, button: 'left', buttons: 0, clickCount: 1 });
      await wait(200);
      ozet.fareSurukleme = await evalp(`document.getElementById('hourlyForecast').scrollLeft`);
      check(Math.abs(ozet.fareSurukleme - 400) <= 2, `fare surukleme 400 px kaydirmadi (scrollLeft=${ozet.fareSurukleme})`);
      check(!(await evalp(`document.getElementById('hourlyForecast').classList.contains('dragging')`)), 'fare: birakinca surukleme bitmedi');
    }

    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await evalp(`document.getElementById('hourlyForecast').scrollLeft = 0; true`);
    const tn = await seritNoktasi(0.8);
    check(tn, 'dokunma: seritte nokta bulunamadi');
    if (tn) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tn.x, y: tn.y }] });
      for (let s = 1; s <= 12; s++) {
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tn.x - s * 20, y: tn.y }] });
        await wait(16);
      }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(600);
      ozet.dokunmatikKaydirma = await evalp(`document.getElementById('hourlyForecast').scrollLeft`);
      check(ozet.dokunmatikKaydirma >= 150, `dokunmatik kaydirma calismadi (scrollLeft=${ozet.dokunmatikKaydirma})`);
    }
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await send('Emulation.setEmulatedMedia', { features: [] });

    const son = await kimlik();
    check(son.surum === ozet.surum && son.build === ozet.build, `test sirasinda surum/build degisti: ${JSON.stringify(son)}`);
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
  console.log(`hedef: ${ozet.url} · surum: ${ozet.surum} · build: ${ozet.build || '-'}`);
  for (const k of ozet.konumlar) console.log(`  ${k.ad} (${k.tz}): ${k.ilk} … ${k.son} · gun gecisi ${k.gunGecisi}`);
  const g = ozet.genislikFarki;
  console.log(`  kart genisligi A/B (eski basliga gore): ${g.kartlar}/${g.toplam} kart genisledi, en fazla +${g.max.toFixed(1)} px`);
  if (ozet.kapatilanKatmanlar) console.log(`  kapatilan acilis katmanlari: ${ozet.kapatilanKatmanlar.join(', ')}`);
  console.log(`  DST uzun baslik 320px: ${JSON.stringify(ozet.dstUzunBaslik)} · fare ${ozet.fareSurukleme}px · dokunmatik ${ozet.dokunmatikKaydirma}px · yardim penceresi acikti: ${ozet.yardimAcikti}`);
  for (const k of ozet.kontrastOnceden) console.log(`  ONCEDEN VAR (v10.8.88 ile ayni) baslik kontrasti ${k.etiket}: eski ${k.eski} → yeni ${k.yeni} (${k.on} / ${k.zemin})`);
  if (hatalar.length) {
    for (const h of hatalar.slice(0, 40)) console.log(`  BULGU: ${h}`);
    console.log(`v10.8.89 saatlik tarih DOM: FAIL (${hatalar.length}/${checks} bulgu)`);
    process.exit(1);
  }
  console.log(`v10.8.89 saatlik tarih DOM: PASS (${checks} kontrol, 3 konum + 7 genislik x 3 dil x 2 sema + 5 tema x 2 sema)`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
