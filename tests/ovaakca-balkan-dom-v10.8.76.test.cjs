/**
 * v10.8.76 — OVAAKÇA (negatif) / BALKAN (pozitif) GERÇEK CHROMIUM REGRESYONU
 *
 * İki saha vakası, aynı gün aynı şehir, aynı tür gökyüzü (geniş mavi + ince
 * yüksek bulut), FARKLI karar yolları:
 *  - Ovaakça/Osmangazi 16:15 (Koray): uydu %0 ama 32 dk yaşlı → gecikmiş-açık
 *    karantinası → model fallback %51 → CANLI v10.8.75 "Çok Bulutlu" (YANLIŞ).
 *    Yer gerçeği: MGM Bursa/Osmangazi 16:34 → 0/8 okta.
 *  - Balkan/Nilüfer 16:41 (maintainer): uydu %99 → füzyon %88 → yüksek ince bulut
 *    sunumu → "Yüksek İnce Bulut" (DOĞRU, korunmalı).
 *
 * Girdi: Open-Meteo gerçek yanıtları (fikstür, 11.10.2026 13:37–13:44Z) + CAMS UV;
 * Best Match `current` bloğu saha ekranındaki tanı değerleriyle kurulur; uydu
 * maskesi taklit (yüzde + kare yaşı); uydu DNI reddedilir (o saatte ürün 4 saat
 * gecikmeliydi → doğrudan güneş ölçümü yok). Saat sahte.
 *
 * SÖZLEŞME (aday ↔ referans git c5033ad = CANLI v10.8.75, aynı girdi):
 *  1) Ovaakça 16:15: aday "Parçalı Bulutlu", referans "Çok Bulutlu"; füzyon
 *     sayıları ve tüm saatlik/günlük veriler birebir.
 *  2) Balkan 16:41: her ikisi "Yüksek İnce Bulut"; füzyon %88 birebir.
 *  3) Negatif kontroller (teyitli alçak, tek model orta %70, Best Match orta
 *     null, Balkan Best Match %44): aday = referans (etiket dahil). v10.8.78 dar istisnası: Balkan BM %44
 *     gündüz bileşim sınıfıyla "Parçalı Bulutlu" olabilir (yalnız bileşim kaynaklı, sayılar birebir).
 *  4) Gece (22:15) ve gün batımı ±10 dk: aday = referans; tek izin, gündüz
 *     gecikmiş-açık dalında daha az bulutlu etiket.
 *  5) Sayfa istisnası yok; EN/DE karşılığı var.
 * KULLANIM: node tests/ovaakca-balkan-dom-v10.8.76.test.cjs   (GH_HEDEF=<url> ile aday)
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const SunCalc = require('../suncalc.js');

const KOK = path.resolve(__dirname, '..');
const HEDEF = process.env.GH_HEDEF || 'yerel';
const REFERANS = process.env.GH_REFERANS_REF || 'c5033ad';
const FX = {
  ovaakca: require('./fixtures/v10.8.76-ovaakca/ovaakca-2026-10-11.json'),
  balkan: require('./fixtures/v10.8.76-ovaakca/balkan-2026-10-11.json')
};
const YOGUN = ['Çok Bulutlu', 'Kapalı / Çok Bulutlu', 'Bulutlu'];
const BANT = t => /Kapalı/.test(t) ? 4 : /Çok Bulutlu|^Bulutlu$/.test(t) ? 3 : /Parçalı|Yüksek İnce|İnce Bulutlu/.test(t) ? 2 : /Az Bulutlu/.test(t) ? 1 : 0;

let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

function referansKoku(ref = REFERANS) {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-v76-dom-ref-'));
  for (const f of ['index.html', 'suncalc.js', 'reality-cloud.js', 'reality-precip.js', 'reality-lightning.js', 'reality-fog.js', 'service-worker.js', 'manifest.webmanifest']) {
    fs.writeFileSync(path.join(kok, f), execFileSync('git', ['show', `${ref}:${f}`], { cwd: KOK, maxBuffer: 64 * 1024 * 1024 }));
  }
  return kok;
}

function sayfaUyduVeHavaKalitesi(plan) {
  const png = async yuzde => {
    const W = 21; const t = new OffscreenCanvas(W, W); const c = t.getContext('2d'); const img = c.createImageData(W, W);
    for (let i = 0; i < W * W; i += 1) { const b = ((i * 0.6180339887) % 1) < yuzde / 100; const o = i * 4; img.data[o] = b ? 255 : 0; img.data[o + 1] = b ? 255 : 140; img.data[o + 2] = b ? 255 : 0; img.data[o + 3] = 255; }
    c.putImageData(img, 0, 0); return t.convertToBlob({ type: 'image/png' });
  };
  const alt = window.fetch;
  window.fetch = function (girdi, ayar) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (/air-quality-api\.open-meteo\.com/i.test(url) && plan.havaKalitesi) {
      return Promise.resolve(new Response(JSON.stringify(plan.havaKalitesi), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    if (/view\.eumetsat\.int\/geoserver\/wms/i.test(url)) {
      let u = null; try { u = new URL(url); } catch (e) {}
      const q = k => (u && (u.searchParams.get(k) || u.searchParams.get(k.toLowerCase()))) || '';
      const istek = q('REQUEST').toLowerCase();
      if (istek === 'getcapabilities') {
        const zaman = new Date(Math.floor((Date.now() - plan.uydu.yasDk * 60000) / 60000) * 60000).toISOString();
        const katman = ad => `<Layer queryable="1"><Name>${ad}</Name><Dimension name="time" default="${zaman}" units="ISO8601">${zaman}</Dimension></Layer>`;
        return Promise.resolve(new Response(`<?xml version="1.0"?><WMS_Capabilities version="1.3.0"><Capability><Layer>${katman('msg_fes:clm')}${katman('msg_iodc:clm')}</Layer></Capability></WMS_Capabilities>`, { status: 200, headers: { 'Content-Type': 'application/xml' } }));
      }
      if (istek === 'getmap') return png(plan.uydu.bulut).then(b => new Response(b, { status: 200, headers: { 'Content-Type': 'image/png' } }));
    }
    return alt.apply(this, arguments);
  };
}

async function sayfaVaka(fx) {
  sayfaSahteSaat(fx.simdiMs);
  sayfaSaglayici(fx);
  /* Acilista gercek agdan alinmis kare zamani / gozlem onbellekleri taklidi
   * gecersiz kilar (olculdu: kare yasi 32 yerine 0). Hepsi temizlenir. */
  for (const a of Object.keys(eumetsatCloudMaskTimeCache)) delete eumetsatCloudMaskTimeCache[a];
  eumetsatCloudMaskCache = { key: null, timestamp: 0, data: null };
  satelliteCloudCache = { key: null, timestamp: 0, data: null };
  try { sessionStorage.clear(); } catch (e) {}
  (new Function('plan', fx.ekKod))(fx.plan);
  try { localStorage.setItem('gh_long_range_open_v1', 'false'); } catch (e) {}
  await getWeather(fx.lat, fx.lon, fx.ad, { selectionMode: 'manual' });
  const k = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  for (let i = 0; i < 400 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 2500));
  const cur = lastWeatherRenderSnapshot.cache;
  const ak = cur.activeCurrent || null;
  const o = (ak && ak.currentCloudObservation) || (ak && ak.condition && ak.condition.currentCloudObservation) || null;
  const d = cur.activeData;
  const hero = (document.getElementById('conditionText').textContent || '').replace(/^Şu An:\s*/, '').trim();
  return {
    surum: (document.getElementById('ghVersionLine') || {}).textContent?.trim() || null,
    hero,
    heroIkon: [...((document.querySelector('#currentIcon i') || {}).classList || [])].find(c => c.startsWith('bi-')) || null,
    heroEn: translateUiText(hero, 'en'), heroDe: translateUiText(hero, 'de'),
    gunduz: ak ? isDaytimeFor(ak.data, ak.time) : null,
    ayakIzi: o ? (o.observationFootprint || null) : null,
    kaynak: ak && ak.condition ? (ak.condition.skyClassSource || null) : null,
    fuzyon: o ? { tur: o.kind, uydu: o.observedCloud, yas: o.ageMinutes != null ? Math.round(o.ageMinutes) : null, model: o.modelCloud, best: o.bestMatchCloud,
      fallback: o.modelFallbackCloud, etkin: o.effectiveCloud, agirlik: o.satelliteWeight, akBulut: ak.cloudCover,
      karantina: !!o.conflictQuarantined, arbitraj: !!o.conflictArbitrated, sebep: o.conflictReason || null, gecikmis: o.conflictReason === 'delayed-clear-mask-vs-cloudier-model-context' || o.detectedConflictReason === 'delayed-clear-mask-vs-cloudier-model-context' } : null,
    sayilar: JSON.stringify({ daily: d.daily, hourly: { time: d.hourly.time, c: d.hourly.cloud_cover, l: d.hourly.cloud_cover_low, m: d.hourly.cloud_cover_mid, h: d.hourly.cloud_cover_high, p: d.hourly.precipitation, t: d.hourly.temperature_2m } }),
    saatlik: [...document.querySelectorAll('#hourlyForecast > div')].slice(0, 12).map(el => el.innerText.replace(/\s+/g, ' ').trim())
  };
}

/* Senaryo: fikstur + Best Match current blogu + uydu plani + istege bagli katman degisikligi. */
function senaryo(ad, yer, simdiYerel, bmCurrent, uydu, degistir) {
  const fx = FX[yer];
  const yanitlar = JSON.parse(JSON.stringify(fx.yanitlar));
  const bm = yanitlar['best_match|7'].yerel;
  if (bmCurrent === 'saatlik') {
    const H = bm.hourly; const i = H.time.indexOf(simdiYerel.slice(0, 13) + ':00');
    bm.current = { ...bm.current, time: simdiYerel, cloud_cover: H.cloud_cover[i], cloud_cover_low: H.cloud_cover_low[i], cloud_cover_mid: H.cloud_cover_mid[i], cloud_cover_high: H.cloud_cover_high[i], weather_code: H.weather_code[i] };
  } else if (bmCurrent) bm.current = { ...bm.current, ...bmCurrent };
  if (degistir) for (const [m, saatler] of Object.entries(degistir)) {
    const H = yanitlar[`${m}|7`].yerel.hourly;
    for (const [saat, alanlar] of Object.entries(saatler)) { const i = H.time.indexOf(saat); for (const [a, v] of Object.entries(alanlar)) H[a][i] = v; }
  }
  return { ad, lat: fx.konum.lat, lon: fx.konum.lon, simdiMs: L.yerelToMs(simdiYerel, fx.konum.tz), yanitlar,
    plan: { uydu, havaKalitesi: fx.havaKalitesi }, ekKod: `(${sayfaUyduVeHavaKalitesi.toString()})(plan)` };
}
const yerelDakika = (ms, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

const BM1615 = { time: '2026-10-11T16:15', cloud_cover: 52, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 52 };
const batim = SunCalc.getTimes(new Date('2026-10-11T12:00:00Z'), FX.ovaakca.konum.lat, FX.ovaakca.konum.lon).sunset.getTime();
const SENARYOLAR = [
  senaryo('ovaakca-1615', 'ovaakca', '2026-10-11T16:15', BM1615, { bulut: 0, yasDk: 32 }),
  senaryo('balkan-1641', 'balkan', '2026-10-11T16:41', { time: '2026-10-11T16:45', cloud_cover: 47, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 47 }, { bulut: 99, yasDk: 26 }),
  senaryo('ovaakca-alcak-teyitli', 'ovaakca', '2026-10-11T16:15', BM1615, { bulut: 0, yasDk: 32 },
    { ecmwf_ifs025: { '2026-10-11T16:00': { cloud_cover_low: 60, cloud_cover: 75 } }, icon_seamless: { '2026-10-11T16:00': { cloud_cover_low: 60, cloud_cover: 75 } } }),
  senaryo('ovaakca-orta-tekmodel', 'ovaakca', '2026-10-11T16:15', BM1615, { bulut: 0, yasDk: 32 },
    { ecmwf_ifs025: { '2026-10-11T16:00': { cloud_cover_mid: 70, cloud_cover: 80 } } }),
  senaryo('ovaakca-bm-orta-null', 'ovaakca', '2026-10-11T16:15', { ...BM1615, cloud_cover_mid: null }, { bulut: 0, yasDk: 32 }),
  senaryo('balkan-bm44', 'balkan', '2026-10-11T16:41', null, { bulut: 99, yasDk: 26 }),
  senaryo('ovaakca-gece-2215', 'ovaakca', '2026-10-11T22:15', 'saatlik', { bulut: 0, yasDk: 32 }),
  senaryo('balkan-gece-2215', 'balkan', '2026-10-11T22:15', 'saatlik', { bulut: 99, yasDk: 26 }),
  senaryo('ovaakca-batim-eksi10', 'ovaakca', yerelDakika(batim - 10 * 60000, 'Europe/Istanbul'), 'saatlik', { bulut: 0, yasDk: 32 }),
  senaryo('ovaakca-batim-arti10', 'ovaakca', yerelDakika(batim + 10 * 60000, 'Europe/Istanbul'), 'saatlik', { bulut: 0, yasDk: 32 })
];

/* v10.8.92 (Server): v10.8.89 saatlik kart basligina tarih ekledi ("17:00 - 11/10").
 * Referans c5033ad (v10.8.75) bu etiketi tasimaz; ham metin karsilastirmasi v89dan beri
 * her adayda 10 kontrolu kirmiziya cekiyordu (TEST v10.8.91 de ayni 10 kontrolde kirildi).
 * Yalniz bu tarih etiketi normalize edilir; saat, ikon metni, sicaklik, his, yagis, risk,
 * nem, UV, ruzgar ve AQI birebir karsilastirilmaya devam eder. Tarih etiketinin kendisi
 * saatlik-tarih-v10.8.89 + saatlik-tarih-dom-v10.8.89 (10707 kontrol) ile kilitlidir. */
const kartlar = k => (Array.isArray(k) ? k : []).map(t => String(t).replace(/^(\d{2}:\d{2}) - \d{2}\/\d{2}(?= )/, '$1'));

async function kos(hedef, kok) {
  const out = { istisna: [] };
  for (const sen of SENARYOLAR) {
    const s = await surucuBaslat(kok ? { hedef: 'yerel', kok, dil: 'tr' } : { hedef, dil: 'tr' });
    try {
      out[sen.ad] = await s.ev(`${L.SAYFA_YARDIMCI}\n(${sayfaVaka.toString()})(${JSON.stringify(sen)})`);
      // A failed evaluation is a harness/runtime failure, never an undefined
      // weather measurement to be compared against a real reference.
      if (out[sen.ad]?.__hata) throw new Error(`${sen.ad}: ${out[sen.ad].__hata}`);
      if (process.env.GH_OVAAKCA_OUTPUT) fs.writeFileSync(process.env.GH_OVAAKCA_OUTPUT, JSON.stringify(out, null, 2));
      out.istisna.push(...s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h)));
    } finally { await s.kapat(); }
  }
  return out;
}

(async () => {
  let refKok = null, kartKok = null;
  try {
    refKok = referansKoku();
    const R = await kos(null, refKok);
    const A = await kos(HEDEF, HEDEF === 'yerel' ? KOK : null);
    // v10.9.18 release: meteorology still compares with frozen v10.8.75.
    // Hourly DOM compares with the actual preceding CANLI v10.9.17 (ac5d94c).
    // v10.9.03 replaced the old cards with a table; v10.9.10 renamed gust labels.
    // Compare every hourly text byte against that baseline, without dropping
    // labels/values to make an obsolete v10.8.75 presentation comparison pass.
    kartKok = referansKoku('ac5d94c');
    const H = await kos(null, kartKok);
    dogrula(H.istisna.length === 0, `saatlik referans sayfa istisnalari: ${H.istisna.slice(0, 3).join(' | ')}`);
    console.log(`Referans ${REFERANS} (${R['ovaakca-1615'].surum}) · Aday ${HEDEF} (${A['ovaakca-1615'].surum})`);
    for (const sen of SENARYOLAR) {
      const r = R[sen.ad], a = A[sen.ad];
      console.log(`  ${sen.ad.padEnd(24)} ref "${r.hero}" -> aday "${a.hero}" · fuzyon ${JSON.stringify({ e: a.fuzyon && a.fuzyon.etkin, m: a.fuzyon && a.fuzyon.model, b: a.fuzyon && a.fuzyon.best, u: a.fuzyon && a.fuzyon.uydu, y: a.fuzyon && a.fuzyon.yas, k: a.fuzyon && a.fuzyon.karantina })} · gunduz ${a.gunduz}`);
      dogrula(a.sayilar === r.sayilar, `${sen.ad}: saatlik/gunluk sayisal veri referanstan farkli`);
      /* v10.8.77: GECE karar girdisi yerel daire yerine alan payıdır (night-area; kilit
       * gece-alan-gozlemi-v10.8.77). Taklit desende yerel ve sahne payı 1-2 puan ayrışabilir;
       * yalnız uydu/etkin/akBulut sayıları serbesttir, etiket (bölüm 4) ve diğer alanlar birebir. */
      const geceAlan = a.ayakIzi === 'night-area';
      const fz = f => (f && geceAlan ? { ...f, uydu: null, etkin: null, akBulut: null } : f);
      dogrula(JSON.stringify(fz(a.fuzyon)) === JSON.stringify(fz(r.fuzyon)), `${sen.ad}: fuzyon sayilari farkli ${JSON.stringify(r.fuzyon)} / ${JSON.stringify(a.fuzyon)}`);
      if (geceAlan) dogrula(a.gunduz === false && Math.abs(a.fuzyon.uydu - r.fuzyon.uydu) <= 3, `${sen.ad}: alan gozlemi yalniz gecede ve taklit desen farki kadar olmali (${r.fuzyon.uydu} -> ${a.fuzyon.uydu})`);
      dogrula(a.hero && a.hero !== '--' && a.heroEn && a.heroDe, `${sen.ad}: Su An bos / ceviri yok ("${a.hero}")`);
    }
    /* 1) Ovaakca negatif regresyon */
    const ro = R['ovaakca-1615'], ao = A['ovaakca-1615'];
    dogrula(ro.hero === 'Çok Bulutlu' && ro.fuzyon.karantina && ro.fuzyon.etkin === 51 && ro.fuzyon.model === 40 && ro.fuzyon.best === 52 && ro.fuzyon.yas === 32,
      `referans saha vakasini uretmeli (Çok Bulutlu, karantina, %51/%40/%52, 32 dk): "${ro.hero}" ${JSON.stringify(ro.fuzyon)}`);
    dogrula(ao.hero === 'Parçalı Bulutlu' && ao.heroIkon === 'bi-cloud-sun', `Ovaakca aday "${ao.hero}" ${ao.heroIkon} (beklenen Parçalı Bulutlu)`);
    dogrula(!/Güneşli/.test(ao.hero), 'gunes olcumu yokken Guneşli denmemeli');
    /* 2) Balkan pozitif regresyon */
    const rb = R['balkan-1641'], ab = A['balkan-1641'];
    dogrula(rb.hero === 'Yüksek İnce Bulut' && ab.hero === 'Yüksek İnce Bulut' && ab.fuzyon.etkin === 88 && ab.fuzyon.tur === 'cloud-mask' && ab.fuzyon.uydu >= 90,
      `Balkan dogru sonucu korunmali: ref "${rb.hero}" aday "${ab.hero}" ${JSON.stringify(ab.fuzyon)}`);
    /* 3) Negatif kontroller: aday = referans */
    for (const ad of ['ovaakca-alcak-teyitli', 'ovaakca-orta-tekmodel', 'ovaakca-bm-orta-null', 'balkan-bm44']) {
      /* v10.8.78 DAR ISTISNA (yalniz balkan-bm44): bu kontrol "v10.8.76 duzeltmesi normal fuzyon etiketine
       * dokunmasin" diye kondu; dogrulanmis yer gercegi degildir (gercek sahne ince sirrus, BM yuksek %47 =
       * balkan-1641 korunur). v10.8.78 gunduz uydu maskesinde sinifi bilesimden kurar: BM 0/0/44 + fuzyon %88
       * -> kapaniklik indeksi 48 -> "Parçalı Bulutlu" (yuksek < 45 oldugu icin ince-bulut sunumu yok). Gercek
       * veride bu bolgede (BM yalniz yuksek, yuksek < 45) METAR v78 hafifletmesini v77den sik hakli cikardi
       * (inceleme/2026-10-12-v78-gunduz-esik/RAPOR.md §3). Izin yalniz: bilesim kaynakli, daha az bulutlu,
       * "Parçalı Bulutlu" ve fuzyon sayilari birebir (yukarida denetlendi). Kilit: gunduz-sinif-surekliligi-v10.8.78. */
      const v78Bilesim = ad === 'balkan-bm44' && A[ad].kaynak === 'day-mask-composition' && A[ad].hero === 'Parçalı Bulutlu'
        && BANT(A[ad].hero) < BANT(R[ad].hero) && JSON.stringify(A[ad].fuzyon) === JSON.stringify(R[ad].fuzyon);
      dogrula((A[ad].hero === R[ad].hero && A[ad].heroIkon === R[ad].heroIkon) || v78Bilesim, `${ad}: koruma bozuldu "${R[ad].hero}" -> "${A[ad].hero}" (kaynak ${A[ad].kaynak})`);
      dogrula(JSON.stringify(kartlar(A[ad].saatlik)) === JSON.stringify(kartlar(H[ad].saatlik)), `${ad}: saatlik kartlar degisti`);
    }
    dogrula(YOGUN.includes(A['ovaakca-alcak-teyitli'].hero) && YOGUN.includes(A['ovaakca-orta-tekmodel'].hero), 'teyitli alcak / orta bulutta yogun etiket korunmali');
    /* 4) Gece ve gun batimi */
    for (const ad of ['ovaakca-gece-2215', 'balkan-gece-2215', 'ovaakca-batim-eksi10', 'ovaakca-batim-arti10']) {
      const r = R[ad], a = A[ad];
      const izinli = a.gunduz === true && a.fuzyon && a.fuzyon.gecikmis && BANT(a.hero) < BANT(r.hero);
      dogrula(a.hero === r.hero || izinli, `${ad}: "${r.hero}" -> "${a.hero}" (gunduz ${a.gunduz}, gecikmis ${a.fuzyon && a.fuzyon.gecikmis})`);
      if (a.gunduz !== true) dogrula(a.hero === r.hero && a.heroIkon === r.heroIkon, `${ad}: GECE etiketi degisti`);
      dogrula(JSON.stringify(kartlar(a.saatlik)) === JSON.stringify(kartlar(H[ad].saatlik)), `${ad}: saatlik kartlar degisti`);
    }
    dogrula(A['ovaakca-gece-2215'].gunduz === false, 'gece senaryosu gerceekten gece olmali');
    for (const ad of ['ovaakca-1615', 'balkan-1641']) dogrula(JSON.stringify(kartlar(A[ad].saatlik)) === JSON.stringify(kartlar(H[ad].saatlik)), `${ad}: saatlik kartlar degisti`);
    dogrula(A.istisna.length === 0, `sayfa istisnalari: ${A.istisna.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  finally { for (const kok of [refKok, kartKok]) if (kok) try { fs.rmSync(kok, { recursive: true, force: true }); } catch {} }
  if (hatalar.length) {
    console.log(`\nOVAAKCA/BALKAN DOM v10.8.76: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 25).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nOVAAKCA/BALKAN DOM v10.8.76: GEÇTİ — ${kontrol}/${kontrol} kontrol (Ovaakca negatif + Balkan pozitif + negatif kontroller + gece/batim)`);
  process.exit(0);
})();
