'use strict';
// v10.9.42 (maintainer 17.11, YALNIZ TEST) — 15 gunluk grafikte gun basina 4 dilim ruzgar oku + secili gun detayinda 4 dilim.
// GERCEK Chromium, TEK oturum, ic sinir 120 sn, AGSIZ Open-Meteo fikstur (Core 3 1-7. gun, Core 2 8-15. gun).
// Fikstur ruzgari saat saat degistirir: yon = gun*40 + saat*9, hamle gunden gune 10 -> 125 km/h (tum renk bantlari).
// Denetlenen: (1) her dilimin oku, o dilimin GERCEK saatlerinin fikstur yonlerinden testte bagimsiz hesaplanan
// dairesel ortalamasina +180 (yanlis saat eslesmesi / 180 derece tersligi yakalanir); (2) ok rengi = dilimin en yuksek
// hamlesinin kanonik tonu (koyu + acik sema); (3) son gunun gece verisi yok -> ok/yon/hiz uydurulmaz;
// (4) grafik sutunu 68 px, tuval genisligi ve sayfa tasmasi degismez, ok satiri sicaklik cizimi ile UV bandi arasinda;
// (5) detayda 4 dilim grafikle ayni yon/renk, tek yonsuz gunluk ruzgar yok; (6) EN/DE/RU + mph; (7) ac/kapa yerinde.
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const TZ = 'Europe/Istanbul';
const LAT = 40.3522, LON = 27.9767;
const SIMDI = Date.now();
const AD = 'Örnekli, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const HAMLE = [10, 22, 40, 55, 75, 95, 125, 14, 30, 48, 60, 80, 100, 120, 35, 20];
const yonF = (ms, gun) => (gun * 40 + L.parcala(ms, TZ).hour * 9) % 360;
const SON_GUN = 15;   // son gorunur gunun gecesi ve sonrasi: ruzgar verisi YOK
const veriYok = (ms, gun) => gun > SON_GUN || (gun === SON_GUN && L.parcala(ms, TZ).hour >= 18);
const senaryo = L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI, senaryoDeger: (param, ms, gun, t) => {
  if (veriYok(ms, gun)) return { ...t, wind_speed_10m: null, wind_direction_10m: null, wind_gusts_10m: null };
  const g = HAMLE[(gun - 1) % HAMLE.length];
  return { ...t, wind_direction_10m: yonF(ms, gun), wind_speed_10m: Math.max(3, Math.round(g / 2)), wind_gusts_10m: g };
} });
const fx = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: senaryo.yanitlar };
const KANIT = process.env.GH_KANIT_DIZIN || '';

const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fx)});
(() => { const f = window.fetch; window.fetch = (u, o) => String(u).includes('latitude=${LAT}&') ? f(u, o) : Promise.reject(new TypeError('test: ag kapali')); })();
new MutationObserver(() => { const a = document.getElementById('ghAnnouncement'); if (a) a.remove(); }).observe(document, { childList: true, subtree: true });
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1', gh_duyuru_rusca_v1: '1',
    gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', 'rsw_whatsnew_v10.9.04': '1', 'rsw_whatsnew_v10.9.06': '1', 'rsw_whatsnew_v10.9.13_cikolata': '1',
    gercek_hava_language: 'tr', gh_pwa_kurulu: '1', gh_future_promo_seen: '1', gh_future_used: '1', gh_history_promo_seen: '1', gh_history_used: '1',
    auto_gps_enabled: 'false', gh_color_scheme: 'dark', gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

let gecen = 0; const hatalar = [];
const ok = (k, m) => { if (k) gecen++; else { hatalar.push(m); console.error('FAIL', m); } };
async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(200); } return false; }
async function boyut(s, w, h) {
  const mobil = w < 700;
  await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h || (mobil ? 844 : 900), deviceScaleFactor: mobil ? 2 : 1, mobile: mobil });
  await s.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150))))');
}
async function goruntu(s, ad) {
  if (!KANIT) return;
  await s.ev(`new Promise(r => { const k = document.getElementById('weatherChart79'); window.scrollTo(0, k.getBoundingClientRect().top + window.scrollY - 8);
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300))); })`);
  const { data } = await s.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(KANIT, ad + '.png'), Buffer.from(data, 'base64'));
}
const dairesel = degs => { let x = 0, y = 0; for (const d of degs) { x += Math.cos(d * Math.PI / 180); y += Math.sin(d * Math.PI / 180); }
  let a = Math.atan2(y, x) * 180 / Math.PI; if (a < 0) a += 360; return a; };
const acifark = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

/* Sayfada: satirlar + her dilimin GERCEK saat penceresi (segment.time..sonSaat) ms listesi + DOM oklari. */
const OKU = `(() => {
  const rows = collectChartDays79(), ctx = uzunVadeBaglami(), st = ctx ? uzunVadeOnbellek.get(ctx.anahtar) : null;
  const kisa = buildDailySegments(lastWeatherRenderSnapshot.cache.activeData);
  const pencere = (data, seg) => { if (!seg?.available) return []; const t = data.hourly.time, out = [];
    for (let i = 0; i < t.length; i++) if (t[i] >= seg.time && t[i] <= seg.sonSaat) out.push({ ms: safeTimeMs(t[i]), g: data.hourly.wind_gusts_10m[i] }); return out; };
  const hucreler = [...document.querySelectorAll('#chart79Content .rs79-wind')];
  return rows.map((r, i) => {
    const uzun = !weatherChart79State.short.some(x => x.date === r.date);
    const segs = uzun ? uzunVadeGunDilimleri(st.veri, r.date, st.veri.gunler.find(m => m.gun === r.date).modeller) : (kisa.find(d => d.dayKey === r.date)?.segments || []);
    const data = uzun ? st.veri.data : lastWeatherRenderSnapshot.cache.activeData;
    const h = hucreler[i];
    return { date: r.date, uzun, winds: r.winds, saatler: r.winds.map(w => pencere(data, segs.find(s => s.key === w.key))),
      dom: h ? [...h.querySelectorAll('svg')].map(v => ({ rot: v.getAttribute('data-wind-rotate'), renk: getComputedStyle(v).color, eksik: v.classList.contains('is-missing'), w: v.getBoundingClientRect().width })) : null,
      hucreGun: h?.dataset.chartDay };
  });
})()`;
const YERLESIM = `(() => {
  const r = e => e && e.getBoundingClientRect();
  const tuval = document.querySelector('#chart79Content .rs79-chart-canvas'), plot = r(document.querySelector('#chart79Content .rs79-plot'));
  const ruz = r(document.querySelector('#chart79Content .rs79-winds')), uv = r(document.querySelector('#chart79Content .rs79-uvs'));
  const gunler = [...document.querySelectorAll('#chart79Content .rs79-day')].map(r), hucre = [...document.querySelectorAll('#chart79Content .rs79-wind')];
  const metin = [...document.querySelectorAll('#chart79Content .rs79-plot text')].map(r);
  return { tuvalW: Math.round(r(tuval).width), stil: tuval.style.width, gunSay: gunler.length, tasma: document.documentElement.scrollWidth - window.innerWidth,
    sira: !!(plot && ruz && uv && ruz.top >= plot.bottom - 0.5 && ruz.bottom <= uv.top + 0.5), ruzH: Math.round(ruz.height),
    metinCakisma: metin.filter(t => t.bottom > ruz.top + 0.5 && t.top < ruz.bottom - 0.5).length,
    hucreTasma: hucre.filter(h => h.scrollWidth > h.clientWidth + 0.5).length,
    sutun: hucre.every((h, i) => { const a = r(h), g = gunler[i]; return Math.abs((a.left + a.right) / 2 - (g.left + g.right) / 2) < 3; }) };
})()`;

(async () => {
  if (KANIT) fs.mkdirSync(KANIT, { recursive: true });
  const bas = Date.now();
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik });
  const sinir = setTimeout(() => { console.error('IC SINIR 120 sn'); s.kapat().finally(() => process.exit(2)); }, 120000);
  const rapor = {};
  try {
    await boyut(s, 390, 844);
    ok(await kosul(s, `!document.getElementById('currentWeather').classList.contains('hidden') && /°/.test(document.getElementById('feelsLike')?.textContent || '')`, 40000), 'sayfa hazir');
    rapor.surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    ok(/^v10\.9\.42(\s|$)/.test(rapor.surum), 'surum v10.9.42 (' + rapor.surum + ')');  // TEST'te sürüm satırına build eki gelebilir
    await s.ev(`(() => { if (typeof loadChartHorizon79 === 'function') loadChartHorizon79(); })()`);
    ok(await kosul(s, `typeof collectChartDays79 === 'function' && collectChartDays79().length === 15 && document.querySelectorAll('#chart79Content .rs79-wind').length === 15`, 45000), 'grafik 15 gun + 15 ok hucresi');
    await s.ev(`applyLanguage('tr', { persist: false, rerender: true })`); await bekle(400);

    // (1)(2)(3) yon, renk, eksik veri — koyu sema
    const pal = await s.ev(`({ k: METRIC_TONE_PALETTE, a: METRIC_TONE_PALETTE_ACIK })`);
    const tonRgb = (g, acik) => { if (g === null || g === undefined) return null; const b = [[14, 'green', 0], [36, 'teal', 0], [50, 'yellow', 1], [70, 'amber', 1], [90, 'orange', 1], [118, 'red', 1], [Infinity, 'fuchsia', 0]]
      .find(([m, , yari]) => (yari ? g < m : g <= m)); const v = (acik ? pal.a : pal.k)[b[1]]; return 'rgb(' + v.split(' ').join(', ') + ')'; };
    const satir = await s.ev(OKU);
    let dilim = 0, uzunDilim = 0, eksik = 0, renkSay = 0;
    for (const r of satir) {
      ok(r.dom && r.dom.length === 4 && r.hucreGun === r.date, `${r.date}: 4 isaret, hucre gunu dogru`);
      r.winds.forEach((w, j) => {
        const et = `${r.date} ${w.key}${r.uzun ? ' (8-15)' : ''}`, d = r.dom[j], saat = r.saatler[j];
        const beklenenVar = saat.some(x => !veriYok(x.ms, senaryo.gunIndeksi(x.ms)));
        if (!beklenenVar) {
          eksik++;
          ok(w.dir === null && w.gust === null && w.wind === null && d.rot === null && d.eksik, `${et}: veri yok -> ok/yon/hiz uydurulmaz`);
          return;
        }
        const yonlar = saat.filter(x => !veriYok(x.ms, senaryo.gunIndeksi(x.ms))).map(x => yonF(x.ms, senaryo.gunIndeksi(x.ms)));
        const bek = dairesel(yonlar);
        ok(w.dir !== null && acifark(w.dir, bek) < 0.6, `${et}: yon = dilim saatlerinin bagimsiz dairesel ortalamasi (${w.dir?.toFixed(1)} / ${bek.toFixed(1)}, ${saat.length} saat)`);
        ok(d.rot !== null && acifark(Number(d.rot), (bek + 180) % 360) < 0.6, `${et}: ok gittigi yone (+180) bakar (${d.rot} / ${((bek + 180) % 360).toFixed(1)})`);
        const gMax = Math.max(...saat.map(x => x.g).filter(v => v !== null && v !== undefined));
        ok(Math.abs(w.gust - gMax) < 1e-9, `${et}: hamle = dilimin en yuksek saatlik hamlesi (${w.gust} / ${gMax})`);
        ok(d.renk === tonRgb(w.gust, false), `${et}: koyu sema renk = hamle ${w.gust} tonu (${d.renk})`);
        ok(Math.abs(d.w - 14) < 0.6, `${et}: ok 14 px (${d.w})`);
        dilim++; if (r.uzun) uzunDilim++; renkSay++;
      });
    }
    rapor.dilim = { toplam: dilim, uzun: uzunDilim, eksik, renkler: [...new Set(satir.flatMap(r => r.dom.map(d => d.renk)))].length };
    ok(uzunDilim >= 20, `8-15. gunlerde de dilim oklari var (${uzunDilim})`);
    ok(eksik >= 1, `son gunun verisiz dilimi eksik gosterildi (${eksik})`);
    ok(rapor.dilim.renkler >= 6, `hamle bantlari ayri renklerde (${rapor.dilim.renkler} farkli renk)`);

    // acik sema rengi
    await s.ev(`(() => { localStorage.setItem('gh_color_scheme', 'light'); applyColorScheme('light'); })()`); await bekle(300);
    const acik = await s.ev(OKU);
    let acikOk = 0; acik.forEach(r => r.winds.forEach((w, j) => { if (w.gust !== null && r.dom[j].renk === tonRgb(w.gust, true)) acikOk++; }));
    ok(acikOk === renkSay, `acik sema: ${acikOk}/${renkSay} ok rengi aynı tonun acik sema karsiligi`);

    // (4) yerlesim
    rapor.yerlesim = [];
    for (const [w, h] of [[320], [360], [390], [412], [740, 360], [768], [1024], [1280]]) {
      await boyut(s, w, h); const m = await s.ev(YERLESIM); rapor.yerlesim.push({ w, ...m });
      const et = `${w}px`;
      ok(m.tasma <= 0, `${et}: sayfada yatay tasma yok (${m.tasma})`);
      if (w < 1024) ok(m.tuvalW === 15 * 68 && m.stil === '1020px', `${et}: grafik tuvali 15 x 68 px degismedi (${m.tuvalW})`);
      ok(m.sira, `${et}: ok satiri sicaklik cizimi ile UV bandi arasinda`);
      ok(m.metinCakisma === 0, `${et}: sicaklik etiketleri ok satiriyla cakismaz (${m.metinCakisma})`);
      ok(m.hucreTasma === 0 && m.sutun, `${et}: oklar gun sutununa sigar ve ortali`);
      ok(m.ruzH >= 18 && m.ruzH <= 26, `${et}: ok satiri ince (${m.ruzH} px)`);
    }
    await boyut(s, 390, 844); await goruntu(s, '390-acik-grafik');

    // (5) detay: kisa gun + uzun gun
    for (const idx of [1, 10, 14]) {
      const r = satir[idx];
      await s.ev(`document.querySelectorAll('#chart79Content .rs79-wind')[${idx}].click()`); await bekle(250);
      const d = await s.ev(`(() => { const el = document.getElementById('chart79Detail'); const li = [...el.querySelectorAll('.rs79-wind-row')];
        return { sec: weatherChart79State.selected, li: li.map(x => ({ slot: x.dataset.windSlot, ad: x.querySelector('.rs79-wind-slot').textContent, yon: x.querySelector('.rs79-wind-dir').textContent,
          rot: x.querySelector('svg').getAttribute('data-wind-rotate'), renk: getComputedStyle(x.querySelector('svg')).color, metin: x.textContent })),
          degerler: el.querySelector('.rs79-detail-values').textContent, baslik: el.querySelector('.rs79-detail-winds > p')?.textContent }; })()`);
      const grafik = (await s.ev(OKU))[idx].dom;
      const et = `detay ${r.date}${r.uzun ? ' (8-15)' : ''}`;
      ok(d.sec === r.date, `${et}: ok hucresine dokununca gun secilir`);
      ok(d.li.map(x => x.slot).join() === 'morning,noon,evening,night' && d.li.map(x => x.ad).join() === 'Sabah,Öğlen,Akşam,Gece', `${et}: 4 dilim sirayla`);
      ok(d.li.every((x, j) => x.rot === grafik[j].rot && x.renk === grafik[j].renk), `${et}: detay oklari grafikle ayni yon/renk`);
      ok(d.li.every((x, j) => r.winds[j].dir === null ? (x.yon === 'Veri yok' || x.yon === '—') : /^[KDBG]{1,3}$/.test(x.yon)), `${et}: yon pusula kisaltmasiyla: ${d.li.map(x => x.yon).join(' | ')}`);
      ok(d.li.every((x, j) => r.winds[j].gust === null || (x.metin.includes('Rüzgâr ') && x.metin.includes('Hamle ') && x.metin.includes(' km/h'))), `${et}: ruzgar ve hamle ayri etiketli`);
      ok(!/Rüzgâr/.test(d.degerler) && d.baslik === 'Gün içinde rüzgâr', `${et}: tek yonsuz gunluk ruzgar kalkti; baslik "Gün içinde rüzgâr"`);
      if (idx === 14) ok(d.li[3].yon === 'Veri yok', `${et}: verisiz gece dilimi "Veri yok"`);
      rapor['detay' + idx] = d.li.map(x => x.metin);
    }
    await goruntu(s, '390-acik-detay-14');
    await boyut(s, 1280, 900); await goruntu(s, '1280-acik-detay');

    // (6) diller + mph
    for (const [dil, yonRe, birim] of [['en', /^[NESW]{1,3}$/, 'km/h'], ['de', /^[NOSW]{1,3}$/, 'km/h'], ['ru', /^[СВЮЗ]{1,3}$/, 'км/ч']]) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`);
      if (dil === 'ru') await kosul(s, `typeof UI_EXACT !== 'undefined' && !!UI_EXACT.ru && Object.keys(UI_EXACT.ru).length > 100`, 15000);
      await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true })`); await bekle(400);
      await s.ev(`document.querySelectorAll('#chart79Content .rs79-wind')[1].click()`); await bekle(250);
      const t = await s.ev(`({ detay: document.getElementById('chart79Detail').textContent, yon: [...document.querySelectorAll('#chart79Detail .rs79-wind-dir')].map(x => x.textContent),
        dip: document.querySelector('#chart79Content .rs79-foot').textContent, aria: document.querySelectorAll('#chart79Content .rs79-wind')[1].getAttribute('aria-label') })`);
      ok(!/Sabah|Öğlen|Akşam|Gece|Hamle|yönünden|Gün içinde|Oklar soldan/.test(t.detay + t.dip + t.aria), `${dil}: grafik/detay/aria Turkce kalinti yok`);
      ok(t.yon.every(y => yonRe.test(y)), `${dil}: yon adlari yerel (${t.yon.join(' | ')})`);
      ok(t.detay.includes(birim), `${dil}: hiz birimi ${birim}`);
      rapor[dil] = { yon: t.yon, dip: t.dip.slice(0, 160) };
      if (dil === 'ru') { await boyut(s, 360, 844); await goruntu(s, '360-ru-detay'); }
    }
    await s.ev(`applyLanguage('tr', { persist: false, rerender: true })`); await bekle(300);
    const once = (await s.ev(OKU)).map(r => r.dom.map(d => d.renk).join()).join('|');
    await s.ev(`(() => { const e = document.getElementById('distanceUnitSelect'); e.value = 'mi'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await bekle(400);
    await s.ev(`document.querySelectorAll('#chart79Content .rs79-wind')[1].click()`); await bekle(250);
    const mph = await s.ev(`({ detay: document.getElementById('chart79Detail').textContent, birim: activeDistanceUnit })`);
    const sonra = (await s.ev(OKU)).map(r => r.dom.map(d => d.renk).join()).join('|');
    ok(mph.birim === 'mi' && /mph/.test(mph.detay) && !/km\/h/.test(mph.detay), `mph: detay mph (${mph.detay.slice(0, 120)})`);
    ok(once === sonra, 'mph: renkler km/h ham degerden, birim degisince ayni');
    await s.ev(`(() => { const e = document.getElementById('distanceUnitSelect'); e.value = 'km'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);

    // (7) korunanlar
    ok(await s.ev(`document.getElementById('currentWeather').classList.contains('gh-detay-kapali') && !!document.getElementById('ghCurrentDetailsToggle') && !document.getElementById('aiWeatherSummary').classList.contains('hidden')`),
      'Su An ayrinti varsayilan kapali, aç/kapa düğmesi ve Günlük Özet yerinde');
    const ist = s.sayfaHatalari.filter(x => !x.startsWith('console.error:'));
    ok(!ist.some(x => /TypeError|ReferenceError|SyntaxError/.test(x) && !/ag kapali|Failed to fetch|kapsam disi/.test(x)), 'sayfa istisnasi yok: ' + ist.join(' | ').slice(0, 300));
  } catch (e) {
    hatalar.push('istisna: ' + (e && e.stack || e)); console.error(e);
  } finally {
    clearTimeout(sinir);
    await s.kapat();
  }
  if (KANIT) fs.writeFileSync(path.join(KANIT, 'ruzgar-ok-rapor.json'), JSON.stringify(rapor, null, 2));
  console.log(`dilim ${JSON.stringify(rapor.dilim)}; yerlesim ${JSON.stringify((rapor.yerlesim || []).map(x => [x.w, x.tuvalW, x.ruzH]))}`);
  console.log(`ruzgar-dilim-ok-dom-v10.9.42: ${gecen} gecti, ${hatalar.length} hata, ${Math.round((Date.now() - bas) / 1000)} sn`);
  process.exit(hatalar.length ? 1 : 0);
})();
