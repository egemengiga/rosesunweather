'use strict';
// v10.9.06 surum yenilikleri paneli (yuksek kaliteli ses duyurusu) + kilavuz + baslik/hoparlor — gercek Chromium, TEK oturum,
// KISA (hedef ~40 sn; ic sinir 90 sn). Saglayici yanitlari fixture (Open-Meteo kotasi harcanmaz).
// Ses motoru sayfa ici SAHTE (gercek ses uretimi yok). GH_HIZLI=1: yayimlanmis TEST icin kisa duman testi.
//   A) Surumu ilk acan kullanici: panel ~2,5 sn sonra acilir; 320/390/1280 px koyu/acik tasmasiz, ekrana sigar
//   B) Panel acikken dil EN/DE/RU/TR: panel ve kilavuz maddeleri o dilde (gercek etiketler); anahtar yazilmaz
//   C) Ses Ayarlarina Git: kapanir, anahtar yazilir, Seslendirme Ayarlari acik + gorunur + odakli, ses indirmesi
//      ve okuma baslamaz; sayfa yenilenince ve dil degisince cikmaz
//   D) Ilk ziyaret: once rehber acilir; panel rehber acikken cikmaz, rehber kapaninca AYNI ziyarette cikar
//   E) Baslik: logo yazisi ile ust uc dugme arasi bosluk (varsayilan yazi tipi + Roboto) 8 genislikte
//   F) Hoparlor dugmesi dil menusunun solunda; 24 saatlik kart yapisi yerinde; sahte motorla okuma basla/bitir
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const HIZLI = process.env.GH_HIZLI === '1';
const LAT = 40.3522, LON = 27.9767, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const DAMGA = '2026-09-25-15-gun-v1';
const ANAHTAR = 'rsw_whatsnew_v10.9.06';
const EKRAN = process.env.GH_EKRAN_DIZINI || '';
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const BASLA = Date.now();

let kontrol = 0;
const hatalar = [];
const ok = (k, m) => { kontrol += 1; if (!k) hatalar.push(m); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const SAHTE_MOTOR = `(() => { const m = { speaking: false, pending: false, paused: false, kuyruk: [], konusulan: [],
  sesler: [{ name: 'Yerel Türkçe', lang: 'tr-TR', localService: true, default: true }, { name: 'English', lang: 'en-GB', localService: true }],
  getVoices() { return this.sesler.slice(); }, addEventListener() {}, removeEventListener() {}, resume() {},
  speak(u) { this.kuyruk.push(u); this.speaking = true; if (this.kuyruk.length === 1) this._oynat(); },
  cancel() { const e = this.kuyruk.splice(0); this.speaking = false; e.forEach(u => u.onerror && u.onerror({ error: 'interrupted' })); },
  _oynat() { const u = this.kuyruk[0]; if (!u) { this.speaking = false; return; }
    setTimeout(() => { if (this.kuyruk[0] !== u) return; u.onstart && u.onstart({}); setTimeout(() => { if (this.kuyruk[0] !== u) return;
      this.kuyruk.shift(); this.konusulan.push(u.text); u.onend && u.onend({}); this._oynat(); }, 30); }, 10); } };
  Object.defineProperty(window, 'speechSynthesis', { value: m, configurable: true }); window.__sahteMotor = m; })();`;
const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
${SAHTE_MOTOR}
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: DAMGA, gh_duyuru_rusca_v1: '1',
    gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', gercek_hava_language: 'tr' })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

let acik = null;
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { (acik ? acik.kapat() : Promise.resolve()).finally(() => process.exit(130)); });
async function bekleKosul(s, ifade, ms, adim = 150) {
  const son = Date.now() + ms;
  while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(adim); }
  return false;
}
async function ekran(s, ad, secici = '#ghSurumYenilikKarti') {
  if (!EKRAN) return;
  fs.mkdirSync(EKRAN, { recursive: true });
  const b = await s.ev(`(() => { const r = document.querySelector('${secici}').getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8 + scrollY), w: r.width + 16, h: r.height + 16 }; })()`);
  if (!b || !b.w) return;
  const g = await s.cdp('Page.captureScreenshot', { format: 'png', clip: { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1 } });
  fs.writeFileSync(path.join(EKRAN, `${ad}.png`), Buffer.from(g.data, 'base64'));
}
const dil = async (s, d) => {
  await s.ev(`(() => { const x = document.getElementById('languageSelect'); x.value = '${d}'; x.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  return bekleKosul(s, `document.documentElement.lang === '${d}'`, 8000);
};
const PANEL = `(() => { const k = document.getElementById('ghSurumYenilikKarti'); const r = k.getBoundingClientRect();
  const kilavuz = [...document.querySelectorAll('#ghHelpCard p[data-gh-i18n]')].find(p => p.previousElementSibling && p.previousElementSibling.tagName === 'svg');
  const kilavuz2 = [...document.querySelectorAll('#ghHelpCard p[data-gh-i18n]')].find(p => p.previousElementSibling && p.previousElementSibling.textContent.trim() === '⚙️');
  return { acik: k.classList.contains('gh-gorunur'), baslik: document.getElementById('ghSurumYenilikBaslik').innerText.trim(),
    maddeler: [...k.querySelectorAll('.gh-sy-baslik')].map(x => x.innerText.trim()), dugme: document.getElementById('ghSurumYenilikTamam').innerText.trim(),
    git: document.getElementById('ghSurumYenilikSesAyarlari').innerText.trim(), govde: [...k.querySelectorAll('.gh-yk-metin')].map(x => x.innerText.trim()).join(' '),
    kilavuz2: kilavuz2 ? kilavuz2.innerHTML.trim() : null,
    kapatEtiket: document.getElementById('ghSurumYenilikKapat').getAttribute('aria-label'),
    kilavuz: kilavuz ? kilavuz.innerText.trim() : null, anahtar: localStorage.getItem('${ANAHTAR}'),
    l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    ks: k.scrollWidth, kc: k.clientWidth, renk: getComputedStyle(k).color, zemin: getComputedStyle(k).backgroundColor }; })()`;
const BASLIK = `(() => { const h1 = document.querySelector('h1.gh-brand-title'); const act = document.querySelector('.gh-header-actions');
  const tn = [...h1.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()); const r = document.createRange(); r.selectNodeContents(tn);
  const tr = r.getBoundingClientRect(); const ar = act.getBoundingClientRect();
  const satir = h1.parentElement.getBoundingClientRect().height; const dugme = Math.max(...[...act.children].map(x => x.getBoundingClientRect().height));
  return { bosluk: Math.round((ar.left - tr.right) * 10) / 10, fs: getComputedStyle(h1).fontSize, satirlar: r.getClientRects().length > 1 ? 2 : 1,
    satirTasma: Math.round((satir - dugme) * 10) / 10 }; })()`;

async function main() {
  const hedef = process.env.GH_HEDEF || 'yerel';
  const sinir = setTimeout(() => { console.error('ic zaman siniri (90 sn) doldu'); (acik ? acik.kapat() : Promise.resolve()).finally(() => process.exit(2)); }, 90000);
  const s = await surucuBaslat({ hedef, dil: 'tr', oncedenEnjekte: hazirlik });
  acik = s;
  const satirlar = [];
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    // Panel v10.9.06 da geldi; sonraki surumler (hotfix) ayni paneli tasir. Surum >= v10.9.06 olmali.
    const sm = (surum.match(/^v10\.9\.(\d+)/) || [])[1];
    ok(!!sm && Number(sm) >= 6, `surum >= v10.9.06 (${surum})`);
    // A
    ok(await bekleKosul(s, `document.getElementById('ghSurumYenilikKarti').classList.contains('gh-gorunur')`, 9000), 'A: eski kullaniciya panel acildi');
    let p = await s.ev(PANEL);
    ok(p.baslik === "RoseSun Weather'da Yenilikler" && p.maddeler.join('|') === 'Yeni: Yüksek Kaliteli Seslendirme' && p.dugme === 'Kapat' && p.git === 'Ses Ayarlarına Git', `A: TR metin (${p.baslik} / ${p.maddeler} / ${p.git} / ${p.dugme})`);
    ok(p.govde.includes('Türkçe, İngilizce ve Almanca için yüksek kaliteli ses seçenekleri eklendi.') && p.govde.includes('⚙️ Seslendirme Ayarları') && p.govde.includes('Rusçada standart seslendirme kullanılmaya devam eder.'), 'A: TR govde (maintainer metni)');
    ok(await s.ev(`window.ghPiperSes.durum().kurulum === null && window.ghPiperSes.durum().motor === null`), 'A: panel acilisi ses kurulumu/motoru baslatmaz');
    ok(p.anahtar === null, 'A: acilmak anahtari yazmaz');
    for (const [w, h, mobil] of (HIZLI ? [[390, 844, true]] : [[320, 640, true], [390, 844, true], [1280, 900, false]])) {
      for (const sema of (HIZLI ? ['dark'] : ['dark', 'light'])) {
        await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobil ? 2 : 1, mobile: mobil });
        await s.ev(`document.documentElement.setAttribute('data-scheme', '${sema}')`);
        await bekle(200);
        p = await s.ev(PANEL);
        ok(p.acik && p.l >= 0 && p.r <= p.vw + 0.5 && p.t >= 0 && p.b <= p.vh + 0.5, `A: ${w}px ${sema} panel ekrana sigar (${p.l},${p.r},${p.t},${p.b})`);
        ok(p.sw <= p.vw + 0.5 && p.ks <= p.kc + 1, `A: ${w}px ${sema} yatay tasma yok`);
        ok(p.renk !== p.zemin, `A: ${w}px ${sema} yazi zeminden ayrisir`);
        if (!HIZLI && (w === 320 || w === 1280 || sema === 'light')) await ekran(s, `panel-${sema}-${w}`);
      }
    }
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'dark')`);
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    // B
    const bek = { en: ["What's new in RoseSun Weather", 'New: High-quality voice', 'Close', 'Now → Daily summary → 7 days', 'Go to speech settings', 'Speech settings', 'High-quality voice', 'Apply'],
      de: ['Neu in RoseSun Weather', 'Neu: Hochwertige Sprachausgabe', 'Schließen', 'Jetzt → Tageszusammenfassung → 7 Tage', 'Zu den Sprachausgabe-Einstellungen', 'Sprachausgabe-Einstellungen', 'Hochwertige Stimme', 'Übernehmen'],
      ru: ['Что нового в RoseSun Weather', 'Новое: озвучивание высокого качества', 'Закрыть', 'Сейчас → Сводка на день → 7 дней', 'К настройкам озвучивания', 'Настройки озвучивания', 'Голос высокого качества', 'Применить'],
      tr: ["RoseSun Weather'da Yenilikler", 'Yeni: Yüksek Kaliteli Seslendirme', 'Kapat', 'Şu an → Günlük özet → 7 gün', 'Ses Ayarlarına Git', 'Seslendirme Ayarları', 'Yüksek kaliteli ses', 'Uygula'] };
    for (const d of (HIZLI ? ['en', 'tr'] : ['en', 'de', 'ru', 'tr'])) {
      ok(await dil(s, d), `B: ${d} dili uygulandi`);
      await bekle(250);
      p = await s.ev(PANEL);
      const [bb, m1, dg, sira, gt, ayar, secenek, uygula] = bek[d];
      ok(p.acik && p.anahtar === null, `B: ${d} dil degisimi paneli kapatmaz/anahtar yazmaz`);
      ok(p.baslik === bb && p.maddeler[0] === m1 && p.dugme === dg && p.git === gt, `B: ${d} panel metni (${p.baslik} | ${p.maddeler[0]} | ${p.git} | ${p.dugme})`);
      ok(!!p.kilavuz && p.kilavuz.includes(sira), `B: ${d} kilavuz sesli okuma maddesi (${(p.kilavuz || '').slice(0, 60)})`);
      const gercek = await s.ev(`document.getElementById('ghSesAyarlariBaslikMetin').textContent`);
      ok(gercek === ayar && !!p.kilavuz2 && p.kilavuz2.includes(`<b>⚙️ ${ayar}</b>`) && p.kilavuz2.includes(`<b>${secenek}</b>`) && p.kilavuz2.includes(`<b>${uygula}</b>`),
        `B: ${d} kilavuz yuksek kaliteli ses maddesi ekrandaki gercek etiketlerle (${gercek} | ${(p.kilavuz2 || '').slice(0, 70)})`);
      ok(p.govde.includes(ayar) || d === 'tr', `B: ${d} panel metni ayarlar bolumunun gercek adini verir`);
      if (d === 'ru') ok(/для турецкого, английского и немецкого/.test(p.govde) && /Для русского языка по-прежнему используется стандартная озвучка/.test(p.govde), 'B: ru panel Rusca yuksek kaliteli ses vaat etmez');
      if (d !== 'tr') ok(!/[çğışÇĞİŞ]/.test(p.baslik + p.maddeler.join('') + p.govde + p.git + p.dugme + (p.kilavuz || '') + (p.kilavuz2 || '')), `B: ${d} metinde Turkce harf yok`);
      if (!HIZLI && d === 'ru') await ekran(s, 'panel-ru-390');
    }
    // C Ses Ayarlarina Git
    await s.ev(`window.scrollTo(0, 0)`); await bekle(200);
    const konusulanOnce = await s.ev(`window.__sahteMotor.konusulan.length`);
    await s.ev(`document.getElementById('ghSurumYenilikSesAyarlari').click()`);
    p = await s.ev(PANEL);
    ok(!p.acik && /^\d+$/.test(p.anahtar || ''), `C: Ses Ayarlarina Git paneli kapatir, anahtar yazilir (${p.anahtar})`);
    const gorunur = await bekleKosul(s, `(() => { const r = document.getElementById('ghSesAyarlari').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 40; })()`, 3000, 100);
    const ay = await s.ev(`(() => ({ acik: document.getElementById('ghSesAyarlariKutu').open, odak: document.activeElement && document.activeElement.id,
      piper: !!document.getElementById('ghSesKalite-piper'), durum: window.ghPiperSes.durum(), okuma: window.ghSesliOkuma.durum().durum }))()`);
    ok(gorunur && ay.acik && ay.piper, `C: Seslendirme Ayarlari acildi ve gorunur alana kaydirildi (${gorunur}, ${ay.acik})`);
    ok(ay.odak === 'ghSesAyarlariBaslik', `C: odak bolum basliginda (${ay.odak})`);
    ok(ay.durum.kurulum === null && ay.durum.motor === null && ay.durum.modal === null && ay.okuma === 'bos' && (await s.ev(`window.__sahteMotor.konusulan.length`)) === konusulanOnce,
      `C: ses indirmesi, kurulum penceresi ve okuma baslamadi (${JSON.stringify(ay.durum)} ${ay.okuma})`);
    await ekran(s, 'ses-ayarlari-acildi-390', '#ghSesAyarlari');
    await s.ev(`document.getElementById('ghSesAyarlariKutu').open = false; window.scrollTo(0, 0)`);
    ok(await dil(s, 'en'), 'C: dil EN');
    await bekle(800);
    ok(!(await s.ev(PANEL)).acik, 'C: kapattiktan sonra dil degisimi paneli yeniden acmaz');
    ok(await dil(s, 'tr'), 'C: dil TR');
    // F (yeniden yuklemeden once): hoparlor, 24 saatlik kart, sahte motorla okuma
    for (const w of (HIZLI ? [390] : [320, 390, 1280])) {
      await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: w < 768 ? 2 : 1, mobile: w < 768 });
      await bekle(450);
      const g = await s.ev(`(() => { const d = document.getElementById('ghSesliOkuDugmesi').getBoundingClientRect(); const l = document.getElementById('languageSelect').getBoundingClientRect();
        const u = document.getElementById('unitControls').getBoundingClientRect(); return { aralik: l.left - d.right, bosluk: d.left - u.right, ayniSatir: Math.abs((d.top + d.bottom) / 2 - (l.top + l.bottom) / 2) <= 1,
        sw: document.documentElement.scrollWidth, vw: innerWidth }; })()`);
      ok(g.ayniSatir && g.aralik >= 3.5 && g.aralik <= 6.5 && g.bosluk >= 5.5 && g.sw <= g.vw + 0.5, `F: ${w}px hoparlor dil menusunun solunda, ayni satir (${JSON.stringify(g)})`);
    }
    const saat = await s.ev(`(() => ({ etiket: document.querySelectorAll('#hourlyLabels > *').length, sutun: document.querySelectorAll('#hourlyForecast > *').length,
      ok: !!document.getElementById('hourlyMatrix') && !!document.querySelector('#hourlyCue, .gh-saat-ok') }))()`);
    ok(saat.etiket >= 8 && saat.sutun === 24 && saat.ok, `F: 24 saatlik matris yerinde (${JSON.stringify(saat)})`);
    await s.ev(`document.getElementById('ghSesliOkuDugmesi').click()`);
    ok(await bekleKosul(s, `document.getElementById('ghSesliOkuDugmesi').dataset.durum === 'okuyor'`, 2000, 50), 'F: sahte motorla okuma basladi');
    ok(await bekleKosul(s, `document.getElementById('ghSesliOkuDugmesi').dataset.durum === 'bos' && window.__sahteMotor.konusulan.length > 4`, 8000, 100), 'F: sahte motor tum parcalari bitirdi, durum bos');
    const sira = await s.ev(`window.__sahteMotor.konusulan.slice(0, 1).concat(window.__sahteMotor.konusulan.filter(x => /özeti\\.|hava durumu\\.$/.test(x)))`);
    ok(sira[0] === 'Marmarakoy için hava durumu.' && sira.includes('Günlük hava durumu özeti.') && sira.includes('Önümüzdeki yedi günün hava durumu.'), `F: sira Su an -> Gunluk -> 7 gun (${sira.join(' | ')})`);
    if (!HIZLI) {
      // E baslik olcumu (varsayilan yazi tipi ve Roboto = Android sistem yazi tipi)
      for (const font of ['varsayilan', 'Roboto']) {
        await s.ev(`(() => { let st = document.getElementById('tani-font'); if (!st) { st = document.createElement('style'); st.id = 'tani-font'; document.head.appendChild(st); }
          st.textContent = ${JSON.stringify(font === 'Roboto' ? 'h1.gh-brand-title{font-family:Roboto,sans-serif!important}' : '')}; })()`);
        const sonuc = [];
        for (const w of [320, 360, 390, 412, 440, 768, 1280, 1920]) {
          await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: w < 768 ? 2 : 1, mobile: w < 768 });
          await bekle(150);
          const b = await s.ev(BASLIK);
          sonuc.push(`${w}:${b.bosluk}${b.satirlar === 2 ? '(2 satir)' : ''}`);
          ok(b.bosluk >= 4, `E: ${font} ${w}px logo yazisi ust dugmelere degmez (bosluk ${b.bosluk} px, ${b.fs})`);
          ok(b.satirTasma <= 0.5, `E: ${font} ${w}px ust satir dugmelerden yuksek degil (${b.satirTasma})`);
          if (font === 'Roboto' && w >= 360) ok(b.satirlar === 1, `E: Roboto ${w}px baslik tek satir`);
        }
        satirlar.push(`baslik bosluk (${font}): ${sonuc.join('  ')}`);
      }
      await s.ev(`document.getElementById('tani-font').textContent = ''`);
      // C devam: yenileme sonrasi cikmaz
      await s.cdp('Page.reload', { ignoreCache: false });
      await bekleKosul(s, `document.readyState === 'complete' && !!window.ghSesliOkuma`, 10000);
      await bekle(3500);
      p = await s.ev(PANEL);
      ok(!p.acik, 'C: sayfa yenilenince panel cikmaz');
      // D ilk ziyaret
      await s.ev(`(() => { localStorage.removeItem('${ANAHTAR}'); localStorage.removeItem('gh_yardim_gorulen'); })()`);
      await s.cdp('Page.reload', { ignoreCache: false });
      await bekleKosul(s, `document.readyState === 'complete' && !!window.ghSesliOkuma`, 10000);
      // Rehber veri yuklemesi bitince acilir (1,8 sn + en cok ~14 sn yeniden deneme, ghYardimKur); 2 cekirdekli sunucuda 6 sn yetmedi.
      const rehber = await bekleKosul(s, `document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`, 15000);
      await bekle(3000);
      p = await s.ev(PANEL);
      ok(rehber && !p.acik && p.anahtar === null, `D: ilk ziyarette once rehber; panel rehber acikken cikmaz (${rehber}, ${p.acik}, ${p.anahtar})`);
      if (rehber) await ekran(s, 'kilavuz-tr-390', '#ghHelpCard');
      await s.ev(`document.getElementById('ghHelpOk').click()`);
      ok(await bekleKosul(s, `document.getElementById('ghSurumYenilikKarti').classList.contains('gh-gorunur')`, 6000), 'D: rehber kapaninca panel AYNI ziyarette acilir');
      ok(await s.ev(`!document.getElementById('ghHelpOverlay').classList.contains('gh-acik') && ['ghRuscaDuyuruKarti', 'ghYenilikKarti', 'ghGecmisDuyuruKarti', 'ghGelecekDuyuruKarti'].every(id => !document.getElementById(id)?.classList.contains('gh-gorunur'))`),
        'D: ayni anda tek duyuru (rehber kapali, diger kartlar kapali)');
      await s.ev(`document.getElementById('ghSurumYenilikKapat').click()`);
      await s.cdp('Page.reload', { ignoreCache: false });
      await bekleKosul(s, `document.readyState === 'complete' && !!window.ghSesliOkuma`, 10000);
      await bekle(3500);
      ok(!(await s.ev(PANEL)).acik && !(await s.ev(`document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`)), 'D: kapattiktan sonra yenilemede panel de rehber de cikmaz');
    }
    const yeniHata = s.sayfaHatalari.filter(h => /ghSurumYenilik|ghSesli|sesli|Yenilik/i.test(h));
    ok(yeniHata.length === 0, `yeni kod kaynakli sayfa hatasi yok: ${yeniHata.join(' | ')}`);
    satirlar.forEach(x => console.log(x));
  } finally {
    acik = null;
    await s.kapat();
    clearTimeout(sinir);
  }
  const sure = Math.round((Date.now() - BASLA) / 1000);
  if (hatalar.length) {
    console.error(`surum-yenilikleri-dom-v10.9.06${HIZLI ? ' (hizli)' : ''}: ${hatalar.length}/${kontrol} BASARISIZ (${sure} sn)`);
    hatalar.forEach(h => console.error('  - ' + h));
    process.exit(1);
  }
  console.log(`surum-yenilikleri-dom-v10.9.06${HIZLI ? ' (hizli)' : ''}: ${kontrol}/${kontrol} kontrol gecti (${sure} sn).`);
}
main().catch(async e => { console.error('HATA:', e && e.stack || e); if (acik) await acik.kapat(); process.exit(1); });
