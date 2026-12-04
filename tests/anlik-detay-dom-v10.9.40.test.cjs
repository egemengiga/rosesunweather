'use strict';
// v10.9.40 (maintainer, TEST) — Su An ayrinti ac/kapa + Hissedilen tasima, GERCEK Chromium, TEK oturum, ic sinir 150 sn,
// AGSIZ hava verisi (Open-Meteo fikstur; fikstur disi istekler engellenir). Kontroller:
//   1 varsayilan KAPALI: izgara gizli, Gunluk Ozet + Su An + Hissedilen gorunur, dugme etiketi/aria
//   2 genislik taramasi (320..1440) x koyu/acik + Roboto ile telefon: yatay tasma yok, dugme hicbir metinle cakismaz,
//     Hissedilen kartin icinde ve Su An metninin SAGINDA (sigmazsa alt satira iner — kaydedilir)
//   3 6 tema x 2 sema: dugme ust alan dugmesiyle AYNI hesaplanmis stil; tasma yok
//   4 ac/kapa: izgara/aria/etiket/ikon/tercih; SESLI OKUMA parcalari acik/kapali BIREBIR ayni (4 dil)
//   5 EN/DE/RU etiketleri cevrilir; °F birimi tasinan kartta gorunur; yeniden yuklemede tercih korunur
// Ekran goruntuleri: GH_KANIT_DIZIN (varsayilan scratch yok -> kaydetmez).
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const TZ = 'Europe/Istanbul';
const LAT = 40.3522, LON = 27.9767;
const SIMDI = Date.now();
const AD = 'Örnekli, Bandırma, Balıkesir';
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
    auto_gps_enabled: 'false', gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

let gecen = 0; const hatalar = [];
const ok = (k, m) => { if (k) gecen++; else { hatalar.push(m); console.error('FAIL', m); } };
async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(150); } return false; }

const OLC = `(() => {
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const kes = (a, b) => !!(a && b && a.w > 0 && b.w > 0 && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5);
  const sec = document.getElementById('currentWeather'), d = document.getElementById('ghCurrentDetailsToggle');
  const his = document.querySelector('[data-metric-card="feels"]'), kopya = document.querySelector('.gh-current-status-copy');
  const ad = document.getElementById('locationName'), kosulP = document.getElementById('conditionText');
  const ozet = document.getElementById('aiWeatherSummary'), izgara = document.getElementById('currentMetrics');
  const S = r(sec), D = r(d), H = r(his), K = r(kopya), A = r(ad), C = r(kosulP);
  const cs = getComputedStyle(d), us = getComputedStyle(document.getElementById('ghHeaderToggleBtn'));
  const stil = x => [x.backgroundColor, x.borderTopColor, x.color, x.width, x.height, x.borderTopLeftRadius, x.borderTopWidth].join('|');
  return {
    tasma: document.documentElement.scrollWidth - window.innerWidth,
    boy: { kart: S && Math.round(S.w), durum: Math.round(r(document.querySelector('.gh-current-status')).w), ikon: Math.round(r(document.getElementById('currentIcon')).w), kopya: K && Math.round(K.w), his: H && Math.round(H.w), dugme: D && Math.round(D.w) },
    hisKartta: !!(H && S && H.l >= S.l - 0.5 && H.r <= S.r + 0.5),
    dugmeKartta: !!(D && S && D.l >= S.l && D.r <= S.r && D.t >= S.t),
    cakisma: ['his', 'ad', 'kosul'].filter((n, i) => kes(D, [H, A, C][i])),
    hisSagda: !!(H && C && H.l >= C.r - 0.5 && H.t < C.b && H.b > C.t),
    hisAltta: !!(H && C && H.t >= C.b - 1),
    notTasma: [...document.querySelectorAll('.gh-current-status-copy > p')].filter(e => !e.classList.contains('hidden') && e.offsetHeight > 0)
      .some(e => { const b = e.getBoundingClientRect(); return b.right > S.r + 0.5 || b.left < S.l - 0.5; }),
    hisDeger: (document.getElementById('feelsLike') || {}).textContent || '',
    hisEtiket: (his && his.firstElementChild ? his.firstElementChild.textContent : '').trim(),
    ozetGorunur: !!(ozet && !ozet.classList.contains('hidden') && ozet.offsetHeight > 0 && getComputedStyle(ozet).display !== 'none'),
    izgaraGorunur: getComputedStyle(izgara).display !== 'none' && izgara.offsetHeight > 0,
    aria: d.getAttribute('aria-expanded'), etiket: d.getAttribute('aria-label'), title: d.getAttribute('title'),
    ikon: document.getElementById('ghCurrentDetailsIcon').className,
    ayniStil: stil(cs) === stil(us), stilD: stil(cs), stilU: stil(us),
    hisStil: (() => { const c = getComputedStyle(his); return { bg: c.backgroundColor, bgi: c.backgroundImage, bt: c.borderTopWidth, br: c.borderRightWidth,
      bb: c.borderBottomWidth, bl: c.borderLeftWidth, blc: c.borderLeftColor, rad: c.borderTopLeftRadius, sh: c.boxShadow }; })(),
    ton: (() => { const v = document.getElementById('feelsLike'), sema = document.documentElement.getAttribute('data-scheme');
      const ham = ((sema === 'light' && v.style.getPropertyValue('--metric-rgb-acik')) || v.style.getPropertyValue('--metric-rgb') || '').trim();
      return { sinif: v.classList.contains('metric-tone-value'), renk: getComputedStyle(v).color, beklenen: ham ? 'rgb(' + ham.split(' ').filter(Boolean).join(', ') + ')' : null }; })(),
    durumAyrac: getComputedStyle(document.querySelector('.gh-current-status'), '::before').borderLeftColor,
    ayracArada: !!(H && C && H.l >= C.r - 0.5 && H.h >= 20),
    tercih: (() => { try { return localStorage.getItem('rosesun.current.details'); } catch (e) { return 'ERR'; } })()
  };
})()`;

const DAR = process.env.GH_DAR === '1';
function kutusuz(m, et, w) {
  const st = m.hisStil, enDar = !m.hisSagda && m.hisAltta;
  ok(/rgba\(0, 0, 0, 0\)|transparent/.test(st.bg) && st.bgi === 'none' && st.rad === '0px' && st.sh === 'none'
    && st.bt === '0px' && st.br === '0px' && st.bb === '0px', `K: ${et} Hissedilen kutusuz (dolgu/cerceve/kose/golge yok) ${JSON.stringify(st)}`);
  if (enDar) ok(st.bl === '0px', `K: ${et} en dar kartta alt satirdaki Hissedilen cizgisiz (${st.bl})`);
  else ok(st.bl === '1px' && st.blc === 'rgba(148, 163, 184, 0.28)' && m.ayracArada, `K: ${et} ince dikey ayrac Su An ile Hissedilen arasinda (${st.bl} ${st.blc})`);
  if (w >= 1024) ok(st.blc === m.durumAyrac, `K: ${et} ayrac rengi konum|Su An ayraciyla ayni (${st.blc} / ${m.durumAyrac})`);
  ok(m.ton.sinif && m.ton.beklenen && m.ton.renk === m.ton.beklenen, `K: ${et} sicakliga gore ton degerde korunur (${m.ton.renk} / ${m.ton.beklenen})`);
}
async function boyut(s, w, h = 900) {
  await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 700 ? 2 : 1, mobile: w < 700 });
  await s.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))))');
}
async function goruntu(s, ad) {
  if (!KANIT) return;
  await s.ev(`new Promise(r => { const k = document.getElementById('currentWeather'); window.scrollTo(0, k.getBoundingClientRect().top + window.scrollY - 8);
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 450))); })`);
  const { data } = await s.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(KANIT, ad + '.png'), Buffer.from(data, 'base64'));
}
const parcalar = s => s.ev(`JSON.stringify((window.ghSesliOkuma && window.ghSesliOkuma.parcalar()) || null)`);

(async () => {
  if (KANIT) fs.mkdirSync(KANIT, { recursive: true });
  const bas = Date.now();
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik });
  const sinir = setTimeout(() => { console.error('IC SINIR 150 sn'); s.kapat().finally(() => process.exit(2)); }, 150000);
  const rapor = { genislik: [], tema: [], dil: {} };
  try {
    await boyut(s, 390, 844);
    ok(await kosul(s, `/°/.test(document.getElementById('feelsLike')?.textContent || '') && (document.getElementById('conditionText')?.textContent || '').length > 6
      && !document.getElementById('currentWeather').classList.contains('hidden') && !!window.ghSesliOkuma
      && !document.getElementById('aiWeatherSummary').classList.contains('hidden')`, 40000), 'sayfa, Su An ve Gunluk Ozet hazir');
    await s.ev(`(() => { const sc = document.scrollingElement; window.scrollTo(0, document.getElementById('currentWeather').getBoundingClientRect().top + sc.scrollTop - 8); })()`);
    rapor.surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    // Surucu dili rerender:false ile sabitler; ilk cizim tarayici diliyle (en-US) yapilmis olabilir. Okuma anlik
    // goruntusu tutarli olsun diye TR bir kez yeniden cizdirilir (urunde dil degisimi zaten rerender:true).
    await s.ev(`applyLanguage('tr', { persist: false, rerender: true })`);
    await bekle(400);

    // 1 varsayilan kapali
    let m = await s.ev(OLC);
    ok(m.tercih === null, '1: tercih yokken (ilk acilis) ' + m.tercih);
    ok(!m.izgaraGorunur, '1: izgara varsayilan GIZLI');
    ok(m.ozetGorunur, '1: Gunluk Ozet gorunur');
    ok(/°C$/.test(m.hisDeger) && m.hisEtiket === 'Hissedilen', `1: Hissedilen gorunur (${m.hisEtiket} ${m.hisDeger})`);
    ok(m.aria === 'false' && m.etiket === 'Detayları göster' && m.title === 'Detayları göster' && /chevron-down/.test(m.ikon), `1: dugme kapali durumu (${m.aria} ${m.etiket})`);
    const tts0 = await parcalar(s);
    ok(tts0 && tts0 !== 'null' && JSON.parse(tts0).length > 3, '1: sesli okuma parcalari uretildi');
    rapor.ttsKapali = JSON.parse(tts0);
    await goruntu(s, '390-koyu-kapali');

    // 2 genislik taramasi
    for (const yazi of ['varsayilan', 'Roboto']) {
      if (yazi === 'Roboto') await s.ev(`(() => { const st = document.createElement('style'); st.id = 'testRoboto'; st.textContent = 'html,body,body *{font-family:Roboto,sans-serif!important}'; document.head.appendChild(st); })()`);
      const genislikler = yazi === 'Roboto' ? [320, 360, 384, 393, 412] : [320, 360, 390, 412, 480, 600, 720, 768, 900, 1024, 1280, 1440];
      for (const sema of ['dark', 'light']) {
        await s.ev(`(() => { localStorage.setItem('gh_color_scheme', ${JSON.stringify(sema)}); applyColorScheme(${JSON.stringify(sema)}); })()`);
        for (const w of genislikler) {
          await boyut(s, w);
          m = await s.ev(OLC);
          const semaGercek = await s.ev(`document.documentElement.getAttribute('data-scheme')`);
          ok(semaGercek === sema, `2: sema uygulandi ${sema} (${semaGercek})`);
          rapor.genislik.push({ yazi, sema, w, tasma: m.tasma, cakisma: m.cakisma, sagda: m.hisSagda, altta: m.hisAltta, boy: m.boy });
          ok(m.tasma <= 0, `2: ${yazi} ${sema} ${w}px yatay tasma yok (${m.tasma})`);
          ok(m.cakisma.length === 0, `2: ${yazi} ${sema} ${w}px dugme cakismasi yok (${m.cakisma})`);
          ok(m.hisKartta && m.dugmeKartta && !m.notTasma, `2: ${yazi} ${sema} ${w}px hissedilen/dugme/notlar kart icinde`);
          ok(m.hisSagda || m.hisAltta, `2: ${yazi} ${sema} ${w}px hissedilen Su An metninin saginda ya da altinda`);
          if (w >= 360) ok(m.hisSagda, `2: ${yazi} ${sema} ${w}px hissedilen Su An metninin SAGINDA`);
          kutusuz(m, `${yazi} ${sema} ${w}px`, w);
          ok(!m.izgaraGorunur && m.ozetGorunur, `2: ${yazi} ${sema} ${w}px izgara gizli, ozet gorunur`);
        }
      }
      if (yazi === 'Roboto') await s.ev(`document.getElementById('testRoboto').remove()`);
    }
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'dark'); applyColorScheme('dark'); })()`);
    await boyut(s, 390, 844); await goruntu(s, '390-koyu-kapali-2');
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'light'); applyColorScheme('light'); })()`); await goruntu(s, '390-acik-kapali');
    await boyut(s, 1280, 800); await goruntu(s, '1280-acik-kapali');
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'dark'); applyColorScheme('dark'); })()`); await goruntu(s, '1280-koyu-kapali');

    // 3 tema x sema
    for (const tema of ['default', 'autumn', 'winter', 'spring', 'summer', 'chocolate']) {
      for (const sema of ['dark', 'light']) {
        await s.ev(`(() => { localStorage.setItem('gh_color_scheme', ${JSON.stringify(sema)}); activeThemePreference = ${JSON.stringify(tema)}; applyColorScheme(${JSON.stringify(sema)}); })()`);
        for (const w of [390, 1280]) {
          await boyut(s, w);
          m = await s.ev(OLC);
          const gercek = await s.ev(`document.documentElement.getAttribute('data-theme') + '/' + document.documentElement.getAttribute('data-scheme')`);
          rapor.tema.push({ tema, sema, w, gercek, ayniStil: m.ayniStil, tasma: m.tasma });
          ok(gercek.endsWith('/' + sema), `3: ${tema} sema uygulandi (${gercek})`);
          ok(m.ayniStil, `3: ${tema}/${sema} ${w}px dugme ust alan dugmesiyle ayni stil (${m.stilD} vs ${m.stilU})`);
          ok(m.tasma <= 0 && m.cakisma.length === 0, `3: ${tema}/${sema} ${w}px tasma/cakisma yok`);
          kutusuz(m, `${tema}/${sema} ${w}px`, w);
        }
      }
    }
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'dark'); activeThemePreference = 'default'; applyColorScheme('dark'); })()`);

    // 4 ac/kapa + sesli okuma
    await boyut(s, 390, 844);
    await s.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
    await bekle(150);
    m = await s.ev(OLC);
    ok(m.izgaraGorunur && m.ozetGorunur, '4: acilinca izgara gorunur, ozet yerinde');
    ok(m.aria === 'true' && m.etiket === 'Detayları gizle' && /chevron-up/.test(m.ikon) && m.tercih === 'open', `4: acik durum (${m.aria} ${m.etiket} ${m.tercih})`);
    const izgaraKartlari = await s.ev(`[...document.querySelectorAll('#currentMetrics [data-metric-card]')].filter(e => !e.classList.contains('hidden')).map(e => e.dataset.metricCard).join(',')`);
    ok(/^temperature,wind,gust,pressure,precip,precipProb,humidity,uv/.test(izgaraKartlari), '4: izgara kartlari (Sicaklik ilk, feels yok): ' + izgaraKartlari);
    ok(await s.ev(`document.querySelectorAll('#feelsLike').length === 1 && !document.querySelector('#currentMetrics #feelsLike')`), '4: Hissedilen izgarada tekrar etmez');
    const tts1 = await parcalar(s);
    ok(tts1 === tts0, '4: SESLI OKUMA acik/kapali birebir ayni (TR)');
    for (const w of [320, 360, 1280]) { await boyut(s, w); m = await s.ev(OLC); ok(m.tasma <= 0 && m.cakisma.length === 0, `4: acik ${w}px tasma/cakisma yok`); kutusuz(m, `acik ${w}px`, w); }
    await boyut(s, 390, 844); await goruntu(s, '390-koyu-acik');
    await boyut(s, 1280, 900); await goruntu(s, '1280-koyu-acik');

    if (DAR) {
      for (const dil of ['ru', 'en', 'tr']) {
        await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`);
        if (dil === 'ru') await kosul(s, `typeof UI_EXACT !== 'undefined' && !!UI_EXACT.ru && Object.keys(UI_EXACT.ru).length > 100`, 15000);
        await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`);
        await bekle(400);
        for (const w of [360, 1280]) { await boyut(s, w, 800); m = await s.ev(OLC);
          ok(m.tasma <= 0 && m.cakisma.length === 0, `D: ${dil} ${w}px tasma/cakisma yok`); kutusuz(m, `${dil} ${w}px`, w);
          if (w === 360) ok(m.hisSagda, `D: ${dil} 360px Hissedilen Su An'in saginda`); }
        if (dil === 'ru') { await boyut(s, 360, 800); await goruntu(s, '360-ru-acik'); }
      }
      const ist = s.sayfaHatalari.filter(x => !x.startsWith('console.error:'));
      ok(!ist.some(x => /TypeError|ReferenceError/.test(x) && !/ag kapali|Failed to fetch|kapsam disi/.test(x)), 'D: TypeError/ReferenceError yok: ' + ist.join(' | ').slice(0, 300));
      throw { dar: true };
    }
    // 5 diller
    const BEKLENEN = { en: ['Show details', 'Hide details', 'Feels like'], de: ['Details anzeigen', 'Details ausblenden', 'Gefühlt'], ru: ['Показать подробности', 'Скрыть подробности', null] };
    for (const dil of ['en', 'de', 'ru', 'tr']) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`);
      if (dil === 'ru') await kosul(s, `typeof UI_EXACT !== 'undefined' && !!UI_EXACT.ru && Object.keys(UI_EXACT.ru).length > 100`, 15000);
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`);
      await bekle(400);
      const sonuc = {};
      for (const acik of [true, false]) {
        const simdiAcik = await s.ev(`!document.getElementById('currentWeather').classList.contains('gh-detay-kapali')`);
        if (simdiAcik !== acik) await s.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
        await bekle(120);
        await boyut(s, 360, 800);
        m = await s.ev(OLC);
        sonuc[acik ? 'acik' : 'kapali'] = { etiket: m.etiket, his: m.hisEtiket + ' ' + m.hisDeger, tts: await parcalar(s), tasma: m.tasma, sagda: m.hisSagda };
        ok(m.tasma <= 0 && m.cakisma.length === 0, `5: ${dil} ${acik ? 'acik' : 'kapali'} 360px tasma/cakisma yok`);
        if (BEKLENEN[dil]) ok(m.etiket === BEKLENEN[dil][acik ? 1 : 0] && m.title === m.etiket, `5: ${dil} dugme etiketi (${m.etiket})`);
        else ok(m.etiket === (acik ? 'Detayları gizle' : 'Detayları göster'), `5: tr dugme etiketi (${m.etiket})`);
      }
      if (BEKLENEN[dil] && BEKLENEN[dil][2]) ok(sonuc.kapali.his.startsWith(BEKLENEN[dil][2]), `5: ${dil} Hissedilen etiketi cevrildi (${sonuc.kapali.his})`);
      if (dil === 'ru') ok(/[А-Яа-я]/.test(sonuc.kapali.his) && !/Hissedilen/.test(sonuc.kapali.his), `5: ru Hissedilen etiketi cevrildi (${sonuc.kapali.his})`);
      ok(sonuc.acik.tts === sonuc.kapali.tts && sonuc.kapali.tts !== 'null', `5: ${dil} SESLI OKUMA acik/kapali birebir ayni`);
      rapor.dil[dil] = { etiketKapali: sonuc.kapali.etiket, etiketAcik: sonuc.acik.etiket, his: sonuc.kapali.his, ttsIlk: (JSON.parse(sonuc.kapali.tts) || []).slice(0, 4).map(p => p.metin) };
      if (dil === 'ru') { await boyut(s, 360, 800); await goruntu(s, '360-ru-kapali'); }
    }
    ok(rapor.dil.tr && JSON.stringify(JSON.parse(await parcalar(s))) === JSON.stringify(rapor.ttsKapali), '5: TR geri donuste okuma ilk durumla ayni');

    // °F
    await s.ev(`(() => { const e = document.getElementById('temperatureUnitSelect'); e.value = 'f'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await bekle(400);
    m = await s.ev(OLC);
    ok(/°F$/.test(m.hisDeger) && m.tasma <= 0, `5: °F tasinan kartta (${m.hisDeger})`);
    rapor.fahrenheit = m.hisDeger;
    await s.ev(`(() => { const e = document.getElementById('temperatureUnitSelect'); e.value = 'c'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await bekle(300);

    // tercih kaliciligi: acik birak, yeniden yukle
    const simdiAcik = await s.ev(`!document.getElementById('currentWeather').classList.contains('gh-detay-kapali')`);
    if (!simdiAcik) await s.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
    await s.cdp('Page.reload', { ignoreCache: true });
    await bekle(1500);
    ok(await kosul(s, `!!document.getElementById('ghCurrentDetailsToggle') && document.getElementById('ghCurrentDetailsToggle').getAttribute('aria-expanded') === 'true'
      && !document.getElementById('currentWeather').classList.contains('gh-detay-kapali')`, 20000), '5: yeniden yuklemede ACIK tercihi korunur');
    await s.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
    ok(await s.ev(`localStorage.getItem('rosesun.current.details') === 'closed' && document.getElementById('currentWeather').classList.contains('gh-detay-kapali')`), '5: kapatinca closed yazilir');

    const istisnalar = s.sayfaHatalari.filter(x => !x.startsWith('console.error:'));
    rapor.sayfaIstisnalari = istisnalar.slice(0, 20);
    ok(!istisnalar.some(x => /ghAnlikDetay|gh-anlik|ghCurrentDetails|feelsLike|ghKabukCevir/.test(x)), '5: yeni koda ait sayfa istisnasi yok');
    ok(!istisnalar.some(x => /TypeError|ReferenceError/.test(x) && !/ag kapali|Failed to fetch|kapsam disi/.test(x)), '5: TypeError/ReferenceError yok: ' + istisnalar.join(' | ').slice(0, 300));
  } catch (e) {
    if (!(e && e.dar)) { hatalar.push('istisna: ' + (e && e.stack || e)); console.error(e); }
  } finally {
    clearTimeout(sinir);
    await s.kapat();
  }
  if (KANIT) fs.writeFileSync(path.join(KANIT, 'anlik-detay-dom-rapor.json'), JSON.stringify(rapor, null, 2));
  const sagda = rapor.genislik.filter(x => x.sagda).length, altta = rapor.genislik.filter(x => x.altta && !x.sagda).map(x => `${x.yazi}/${x.sema}/${x.w}`);
  console.log(`genislik olcumu: ${rapor.genislik.length} (sagda ${sagda}; altta: ${altta.join(', ') || 'yok'}); tema: ${rapor.tema.length}`);
  console.log(`anlik-detay-dom-v10.9.40: ${gecen} gecti, ${hatalar.length} hata, ${Math.round((Date.now() - bas) / 1000)} sn`);
  process.exit(hatalar.length ? 1 : 0);
})();
