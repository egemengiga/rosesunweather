/**
 * v10.8.77 — GECE BULUT KARARSIZLIĞI: GERÇEK CHROMIUM REGRESYONU (deploy kapısı)
 *
 * Girdi: Balkan/Nilüfer Open-Meteo gerçek yanıtları (v10.8.76 fikstürü, 11.10.2026
 * 13:37–13:44Z çekim; gece saatleri o çekimin tahminidir) + CAMS. Uydu maskesi
 * taklit: 21x21 PNG, MERKEZ dairesi (r = 3 px, uygulamanın yerel penceresi) ile ÇEVRE
 * ayrı yüzdeyle doldurulur; böylece yerel piksel ile alan payı ayrışır. Saat sahte.
 *
 * SÖZLEŞME (aday ↔ referans git b48370d = CANLI v10.8.76, aynı girdi):
 *  1) Gece, merkez bulutlu / çevre açık: referans yoğun etiket (tek piksel kararı),
 *     aday "Açık" ve karar girdisi alan payı (night-area, yerel değer tanıda).
 *  2) Gece miktar kuralı: yalnız-yüksek katman (Best Match yüksek %85), füzyon sayısı
 *     ≥ %51: referans "Parçalı Bulutlu", aday "Yüksek İnce Bulut"; sayılar BİREBİR.
 *     Negatif: Best Match orta %40 → ikisi de değişmez; sayı < %51 → ikisi de "Parçalı".
 *  3) Gündüz Balkan 16:41 pozitif vakası: ikisi de "Yüksek İnce Bulut", sayı birebir.
 *  4) EUMETSAT yanıt vermezse (503): açılışta ve 3 dk yenilemede aday aynı konumun
 *     taze son gerçek gözlemini kullanır (yaşı büyür, reusedFromPreviousFetch);
 *     referans model yedeğine geçer. 45 dk sınırı aşılınca aday da model yedeğine döner.
 *  5) Saatlik/günlük sayısal veri birebir; sayfa istisnası yok.
 * KULLANIM: node tests/gece-bulut-dom-v10.8.77.test.cjs   (GH_HEDEF=<url> ile aday)
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const KOK = path.resolve(__dirname, '..');
const HEDEF = process.env.GH_HEDEF || 'yerel';
const REFERANS = process.env.GH_REFERANS_REF || 'b48370d';
const FX = require('./fixtures/v10.8.76-ovaakca/balkan-2026-10-11.json');
const YOGUN = ['Çok Bulutlu', 'Kapalı / Çok Bulutlu', 'Yüksek İnce Bulut'];

let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

function referansKoku() {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-v77-dom-ref-'));
  for (const f of ['index.html', 'suncalc.js', 'reality-cloud.js', 'reality-precip.js', 'reality-lightning.js', 'reality-fog.js', 'service-worker.js', 'manifest.webmanifest']) {
    fs.writeFileSync(path.join(kok, f), execFileSync('git', ['show', `${REFERANS}:${f}`], { cwd: KOK, maxBuffer: 64 * 1024 * 1024 }));
  }
  return kok;
}

/* Sayfada: EUMETSAT + hava kalitesi taklidi. Plan window.__ghUydu'dan her istekte okunur. */
function sayfaUyduKur(havaKalitesi) {
  const png = async (merkez, cevre) => {
    const W = 21; const t = new OffscreenCanvas(W, W); const c = t.getContext('2d'); const img = c.createImageData(W, W);
    for (let y = 0; y < W; y += 1) for (let x = 0; x < W; x += 1) {
      const i = y * W + x; const dx = x - 10, dy = y - 10;
      const yuzde = dx * dx + dy * dy <= 9 ? merkez : cevre;
      const o = i * 4;
      if (window.__ghUydu && window.__ghUydu.duz) {
        /* DÜZ: her piksel aynı kesirli bulut payı (çözücü min/255 okur) → yerel = sahne. */
        const v = Math.round(255 * yuzde / 100);
        img.data[o] = v; img.data[o + 1] = Math.max(140, v); img.data[o + 2] = v; img.data[o + 3] = 255;
        continue;
      }
      const b = ((i * 0.6180339887) % 1) < yuzde / 100;
      img.data[o] = b ? 255 : 0; img.data[o + 1] = b ? 255 : 140; img.data[o + 2] = b ? 255 : 0; img.data[o + 3] = 255;
    }
    c.putImageData(img, 0, 0); return t.convertToBlob({ type: 'image/png' });
  };
  const alt = window.fetch;
  window.fetch = function (girdi) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (/air-quality-api\.open-meteo\.com/i.test(url)) {
      return Promise.resolve(new Response(JSON.stringify(havaKalitesi), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    if (/view\.eumetsat\.int\/geoserver\/wms/i.test(url)) {
      const plan = window.__ghUydu;
      window.__ghUyduIstek = (window.__ghUyduIstek || []).concat([url]);
      let u = null; try { u = new URL(url); } catch (e) {}
      const q = k => (u && (u.searchParams.get(k) || u.searchParams.get(k.toLowerCase()))) || '';
      const istek = q('REQUEST').toLowerCase();
      if (!plan || plan.sonuc === 'yok') return Promise.resolve(new Response('yok', { status: 503 }));
      if (istek === 'getcapabilities') {
        const zaman = new Date(Math.floor((Date.now() - plan.yasDk * 60000) / 60000) * 60000).toISOString();
        const katman = ad => `<Layer queryable="1"><Name>${ad}</Name><Dimension name="time" default="${zaman}" units="ISO8601">${zaman}</Dimension></Layer>`;
        return Promise.resolve(new Response(`<?xml version="1.0"?><WMS_Capabilities version="1.3.0"><Capability><Layer>${katman('msg_fes:clm')}${katman('msg_iodc:clm')}</Layer></Capability></WMS_Capabilities>`, { status: 200, headers: { 'Content-Type': 'application/xml' } }));
      }
      if (istek === 'getmap') return png(plan.merkez, plan.cevre).then(b => new Response(b, { status: 200, headers: { 'Content-Type': 'image/png' } }));
    }
    return alt.apply(this, arguments);
  };
}

async function sayfaAdimlar(sen) {
  const out = [];
  try { localStorage.setItem('gh_long_range_open_v1', 'false'); } catch (e) {}
  for (const a of sen.adimlar) {
    sayfaSahteSaat(a.simdiMs);
    sayfaSaglayici(sen);
    (new Function('hk', sen.uyduKod))(sen.havaKalitesi);
    window.__ghUydu = a.uydu;
    window.__ghUyduIstek = [];
    /* Kare zamanı / maske önbellekleri her adımda temizlenir (açılışta gerçek ağdan gelen
     * değer taklidi ezer — v10.8.76 dersi). Son gözlem deposu (localStorage) KORUNUR. */
    for (const k of Object.keys(eumetsatCloudMaskTimeCache)) delete eumetsatCloudMaskTimeCache[k];
    eumetsatCloudMaskCache = { key: null, timestamp: 0, data: null };
    satelliteCloudCache = { key: null, timestamp: 0, data: null };
    try { Object.keys(sessionStorage).filter(k => k.startsWith('gh_cm_time_')).forEach(k => sessionStorage.removeItem(k)); } catch (e) {}
    if (a.islem === 'yenile') {
      await refreshSelectedSatelliteCloud({ force: true, reason: 'test' });
      await new Promise(r => setTimeout(r, 1500));
    } else {
      await getWeather(sen.lat, sen.lon, sen.ad, { selectionMode: 'manual' });
      const k = sen.lat.toFixed(4) + '_' + sen.lon.toFixed(4);
      for (let i = 0; i < 400 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
      await new Promise(r => setTimeout(r, 2500));
    }
    const cur = lastWeatherRenderSnapshot.cache;
    const ak = cur.activeCurrent || null;
    const o = (ak && ak.currentCloudObservation) || (ak && ak.condition && ak.condition.currentCloudObservation) || null;
    const d = cur.activeData;
    out.push({
      surum: (document.getElementById('ghVersionLine') || {}).textContent?.trim() || null,
      hero: (document.getElementById('conditionText').textContent || '').replace(/^Şu An:\s*/, '').trim(),
      kosul: ak && ak.condition ? ak.condition.text : null,
      gunduz: ak ? isDaytimeFor(ak.data, ak.time) : null,
      tur: o ? o.kind : null, uydu: o ? o.observedCloud : null, yerel: o ? (o.localObservedCloud ?? o.localCloudPct ?? null) : null,
      ayakIzi: o ? (o.observationFootprint || null) : null, yeniden: !!(o && o.reusedFromPreviousFetch), yas: o && o.ageMinutes != null ? Math.round(o.ageMinutes) : null,
      etkin: o ? o.effectiveCloud : null, akBulut: ak ? Math.round(ak.cloudCover) : null,
      bm: o ? [o.bestMatchCloud, o.bestMatchLowCloud, o.bestMatchMidCloud, o.bestMatchHighCloud] : null, sinif: o ? (o.skyClassCloud ?? null) : null,
      ens: ak ? [ak.cloudLow, ak.cloudMid, ak.cloudHigh].map(x => x == null ? null : Math.round(x)) : null,
      sayilar: JSON.stringify({ daily: d.daily, hourly: { time: d.hourly.time, c: d.hourly.cloud_cover, l: d.hourly.cloud_cover_low, m: d.hourly.cloud_cover_mid, h: d.hourly.cloud_cover_high, t: d.hourly.temperature_2m } }),
      kutu: (window.__ghUyduIstek.find(x => /REQUEST=GetMap/i.test(x)) || '').match(/BBOX=([^&]+)/)?.[1] || null
    });
  }
  return out;
}

function senaryo(ad, bmCurrent, adimlar) {
  const yanitlar = JSON.parse(JSON.stringify(FX.yanitlar));
  const bm = yanitlar['best_match|7'].yerel;
  const ilkYerel = adimlar[0].yerel;
  if (bmCurrent === 'saatlik') {
    const H = bm.hourly; const i = H.time.indexOf(ilkYerel.slice(0, 13) + ':00');
    bm.current = { ...bm.current, time: ilkYerel, cloud_cover: H.cloud_cover[i], cloud_cover_low: H.cloud_cover_low[i], cloud_cover_mid: H.cloud_cover_mid[i], cloud_cover_high: H.cloud_cover_high[i], weather_code: H.weather_code[i] };
  } else bm.current = { ...bm.current, time: ilkYerel, ...bmCurrent };
  return {
    ad, lat: FX.konum.lat, lon: FX.konum.lon, yanitlar, havaKalitesi: FX.havaKalitesi,
    uyduKod: `(${sayfaUyduKur.toString()})(hk)`,
    adimlar: adimlar.map(a => ({ islem: a.islem || 'getWeather', simdiMs: L.yerelToMs(a.yerel, FX.konum.tz), uydu: a.uydu }))
  };
}
const GECE = '2026-10-11T22:15';
const SENARYOLAR = [
  senaryo('gece-merkez-bulut-cevre-acik', 'saatlik', [{ yerel: GECE, uydu: { merkez: 100, cevre: 0, yasDk: 22 } }]),
  senaryo('gece-miktar-yuksek85', { cloud_cover: 85, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 85 }, [{ yerel: GECE, uydu: { merkez: 90, cevre: 90, yasDk: 22, duz: true } }]),
  senaryo('gece-miktar-negatif-orta40', { cloud_cover: 85, cloud_cover_low: 0, cloud_cover_mid: 40, cloud_cover_high: 85 }, [{ yerel: GECE, uydu: { merkez: 90, cevre: 90, yasDk: 22, duz: true } }]),
  senaryo('gece-miktar-negatif-az', { cloud_cover: 85, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 85 }, [{ yerel: GECE, uydu: { merkez: 25, cevre: 25, yasDk: 22, duz: true } }]),
  senaryo('gunduz-balkan-1641', { cloud_cover: 47, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 47 }, [{ yerel: '2026-10-11T16:41', uydu: { merkez: 99, cevre: 99, yasDk: 26 } }]),
  senaryo('gece-eumetsat-yok-acilis', 'saatlik', [
    { yerel: GECE, uydu: { merkez: 0, cevre: 0, yasDk: 22 } },
    { yerel: '2026-10-11T22:20', uydu: { sonuc: 'yok' } },
    { yerel: '2026-10-11T22:45', uydu: { sonuc: 'yok' } }
  ]),
  senaryo('gece-eumetsat-yok-yenileme', 'saatlik', [
    { yerel: GECE, uydu: { merkez: 0, cevre: 0, yasDk: 22 } },
    { yerel: '2026-10-11T22:18', uydu: { sonuc: 'yok' }, islem: 'yenile' }
  ])
];

async function kos(hedef, kok) {
  const out = { istisna: [] };
  for (const sen of SENARYOLAR) {
    const s = await surucuBaslat(kok ? { hedef: 'yerel', kok, dil: 'tr' } : { hedef, dil: 'tr' });
    try {
      out[sen.ad] = await s.ev(`${L.SAYFA_YARDIMCI}\n(${sayfaAdimlar.toString()})(${JSON.stringify(sen)})`);
      out.istisna.push(...s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|503|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h)));
    } finally { await s.kapat(); }
  }
  return out;
}

(async () => {
  let refKok = null;
  try {
    refKok = referansKoku();
    const R = await kos(null, refKok);
    const A = await kos(HEDEF, HEDEF === 'yerel' ? KOK : null);
    console.log(`Referans ${REFERANS} (${R[SENARYOLAR[0].ad][0].surum}) · Aday ${HEDEF} (${A[SENARYOLAR[0].ad][0].surum})`);
    for (const sen of SENARYOLAR) for (let i = 0; i < sen.adimlar.length; i++) {
      const r = R[sen.ad][i], a = A[sen.ad][i];
      if (!dogrula(r && a && !r.__hata && !a.__hata, `${sen.ad}#${i}: kosu hatasi ${JSON.stringify(r && r.__hata || a && a.__hata)}`)) continue;
      console.log(`  ${(sen.ad + '#' + i).padEnd(32)} ref "${r.hero}" (${r.tur} u${r.uydu} %${r.akBulut} c${r.sinif} bm ${JSON.stringify(r.bm)} ens ${JSON.stringify(r.ens)}) -> aday "${a.hero}" (${a.tur} u${a.uydu} yerel ${a.yerel} ${a.ayakIzi || '-'}${a.yeniden ? ' yeniden y' + a.yas : ''} %${a.akBulut} c${a.sinif})`);
      dogrula(a.sayilar === r.sayilar, `${sen.ad}#${i}: saatlik/gunluk sayisal veri farkli`);
      dogrula(a.hero && a.hero !== '--', `${sen.ad}#${i}: Su An bos`);
    }
    const g = (X, ad, i = 0) => X[ad][i];
    /* 1) merkez bulutlu / çevre açık */
    {
      const r = g(R, 'gece-merkez-bulut-cevre-acik'), a = g(A, 'gece-merkez-bulut-cevre-acik');
      dogrula(r.gunduz === false && a.gunduz === false, 'senaryo gece olmali');
      dogrula(YOGUN.includes(r.hero) && r.uydu >= 90, `referans tek piksel kararini uretmeli (yogun): "${r.hero}" u${r.uydu}`);
      dogrula(a.hero === 'Açık' && a.ayakIzi === 'night-area' && a.uydu <= 12 && a.yerel >= 90, `aday alan payindan karar vermeli: "${a.hero}" u${a.uydu} yerel ${a.yerel} ${a.ayakIzi}`);
      const yaricap = bb => { const p = String(bb).split(/,|%2C/).map(Number); return (p[3] - p[1]) / 2 * 111.32; };
      dogrula(Math.abs(yaricap(r.kutu) - 9) < 0.01 && Math.abs(yaricap(a.kutu) - 27) < 0.01, `gece kutusu ref 9 km / aday 27 km olmali (${r.kutu} / ${a.kutu})`);
    }
    /* 2) miktar kuralı */
    {
      const r = g(R, 'gece-miktar-yuksek85'), a = g(A, 'gece-miktar-yuksek85');
      dogrula(r.hero === 'Parçalı Bulutlu' && a.hero === 'Yüksek İnce Bulut', `miktar kurali: ref "${r.hero}" aday "${a.hero}" (beklenen Parcali -> Yuksek Ince)`);
      dogrula(r.etkin === a.etkin && r.akBulut === a.akBulut && r.akBulut >= 51 && r.kosul === a.kosul, `miktar kurali yalniz sunum olmali: sayi ${r.akBulut}/${a.akBulut} kosul ${r.kosul}/${a.kosul}`);
      // Negatif 1: Best Match orta %40 → ince bulut vetosu; sınıf %63 → iki sürüm de aynı yoğun etiket.
      const ro = g(R, 'gece-miktar-negatif-orta40'), ao = g(A, 'gece-miktar-negatif-orta40');
      dogrula(ro.hero === ao.hero && ao.hero !== 'Yüksek İnce Bulut' && ro.akBulut === ao.akBulut, `orta %40: degismemeli, ince bulut denmemeli ("${ro.hero}" -> "${ao.hero}")`);
      // Negatif 2: sayı < %51 → kural devreye girmez; iki sürüm de "Parçalı".
      const rz = g(R, 'gece-miktar-negatif-az'), az = g(A, 'gece-miktar-negatif-az');
      dogrula(rz.hero === az.hero && az.hero === 'Parçalı Bulutlu' && az.akBulut < 51, `sayi < 51: degismemeli ("${rz.hero}" -> "${az.hero}", %${az.akBulut})`);
    }
    /* 3) gündüz Balkan pozitif */
    {
      const r = g(R, 'gunduz-balkan-1641'), a = g(A, 'gunduz-balkan-1641');
      dogrula(r.gunduz === true && r.hero === 'Yüksek İnce Bulut' && a.hero === 'Yüksek İnce Bulut' && r.akBulut === a.akBulut && a.ayakIzi === null,
        `gunduz Balkan korunmali: ref "${r.hero}" %${r.akBulut} aday "${a.hero}" %${a.akBulut} ${a.ayakIzi}`);
    }
    /* 4) EUMETSAT yok: açılış ve yenileme */
    {
      const r = R['gece-eumetsat-yok-acilis'], a = A['gece-eumetsat-yok-acilis'];
      dogrula(r[0].hero === 'Açık' && a[0].hero === 'Açık' && a[0].tur === 'cloud-mask', `acilis-1 iki surumde Acik olmali: "${r[0].hero}" / "${a[0].hero}"`);
      dogrula(r[1].tur === 'model-fallback', `referans EUMETSAT yokken model yedegine gecmeli (${r[1].tur} "${r[1].hero}")`);
      dogrula(a[1].tur === 'cloud-mask' && a[1].yeniden && a[1].hero === 'Açık' && a[1].yas >= 26 && a[1].yas <= 28, `aday taze son gozlemi kullanmali (${a[1].tur} yeniden ${a[1].yeniden} yas ${a[1].yas} "${a[1].hero}")`);
      dogrula(a[2].tur === 'model-fallback' && r[2].tur === 'model-fallback' && a[2].hero === r[2].hero, `45 dk siniri asilinca aday da model yedegine donmeli (${a[2].tur} "${a[2].hero}" / ${r[2].tur} "${r[2].hero}")`);
      const ry = R['gece-eumetsat-yok-yenileme'], ay = A['gece-eumetsat-yok-yenileme'];
      dogrula(ry[1].tur === 'model-fallback' && YOGUN.concat(['Parçalı Bulutlu']).includes(ry[1].kosul), `referans yenilemede model yedegine gecmeli (${ry[1].tur} "${ry[1].kosul}")`);
      // Yeniden kullanılan gözlemin kimliği (tür/kare/değer) öncekiyle aynı olduğundan yenileme önceki
      // nesneyi yerinde bırakır: beklenen, ekranın uydu gözleminde KALMASIDIR (yeniden bayrağı gerekmez).
      dogrula(ay[1].tur === 'cloud-mask' && ay[1].kosul === 'Açık' && ay[1].uydu === ay[0].uydu, `aday yenilemede gecerli gozlemi korumali (${ay[1].tur} "${ay[1].kosul}")`);
    }
    dogrula(A.istisna.length === 0, `sayfa istisnalari: ${A.istisna.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  finally { if (refKok) try { fs.rmSync(refKok, { recursive: true, force: true }); } catch {} }
  if (hatalar.length) {
    console.log(`\nGECE BULUT DOM v10.8.77: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 25).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nGECE BULUT DOM v10.8.77: GEÇTİ — ${kontrol}/${kontrol} kontrol (alan gozlemi + miktar kurali + gunduz Balkan + EUMETSAT yokken son gozlem)`);
  process.exit(0);
})();
