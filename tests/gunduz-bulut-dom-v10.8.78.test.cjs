/**
 * v10.8.78 — GÜNDÜZ BULUT SINIFI SÜREKLİLİĞİ: GERÇEK CHROMIUM REGRESYONU (deploy kapısı)
 *
 * Girdi: Balkan/Nilüfer Open-Meteo gerçek yanıtları (v10.8.76 fikstürü) + CAMS; Best Match "current"
 * senaryoya göre yazılır; uydu maskesi taklit (DÜZ: her piksel aynı bulut payı). Uydu ışınımı isteği
 * düzenekte kapsam dışıdır → doğrudan güneş ölçümü yok (null), deterministik. Saat sahte (gündüz).
 *
 * SÖZLEŞME (aday ↔ referans git 4b50b72 = CANLI v10.8.77, aynı girdi):
 *  1) Saha mekanizması (BM yalnız orta %35, uydu %95): referansta tutarlılık kapısı açık → sınıf = ölçülen;
 *     adayda sınıf bileşimden (orta ağırlığı 0,75) → en az bir kademe az yoğun; sayılar BİREBİR;
 *     aday etiketi sınıftan gelir (skyClassSource) ve kalibrasyon kartı bunu ayrıca söyler.
 *  2) Sirrus (BM yalnız yüksek %56, uydu %88): ikisi de "Yüksek İnce Bulut" (aday gündüz miktar kuralıyla);
 *     sayılar birebir.
 *  3) Negatif — alçak bulut baskın kapalı (BM alçak %60, uydu %95): iki sürüm aynı etiket (kapalı korunur).
 *  4) Saatlik/günlük sayısal veri birebir; Şu An boş değil; sayfa istisnası yok.
 * KULLANIM: node tests/gunduz-bulut-dom-v10.8.78.test.cjs   (GH_HEDEF=<url> ile aday)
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
const REFERANS = process.env.GH_REFERANS_REF || '4b50b72';
const FX = require('./fixtures/v10.8.76-ovaakca/balkan-2026-10-11.json');
const sira = t => /Kapalı/.test(t) ? 4 : /Çok Bulutlu|İnce/.test(t) ? 3 : /Parçalı/.test(t) ? 2 : /Az Bulutlu/.test(t) ? 1 : /Açık|^Güneşli$/.test(t) ? 0 : null;

let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

function referansKoku() {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-v78-dom-ref-'));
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
      kutu: (window.__ghUyduIstek.find(x => /REQUEST=GetMap/i.test(x)) || '').match(/BBOX=([^&]+)/)?.[1] || null,
      kaynak: ak && ak.condition ? (ak.condition.skyClassSource || null) : null,
      kart: (document.getElementById('cloudCalibrationContent') || {}).textContent || ''
    });
  }
  return out;
}

function senaryo(ad, bmCurrent, adimlar) {
  const yanitlar = JSON.parse(JSON.stringify(FX.yanitlar));
  const bm = yanitlar['best_match|7'].yerel;
  bm.current = { ...bm.current, time: adimlar[0].yerel, ...bmCurrent };
  return {
    ad, lat: FX.konum.lat, lon: FX.konum.lon, yanitlar, havaKalitesi: FX.havaKalitesi,
    uyduKod: `(${sayfaUyduKur.toString()})(hk)`,
    adimlar: adimlar.map(a => ({ islem: a.islem || 'getWeather', simdiMs: L.yerelToMs(a.yerel, FX.konum.tz), uydu: a.uydu }))
  };
}
const GUNDUZ = '2026-10-11T16:41';
const SENARYOLAR = [
  senaryo('gunduz-orta35-uydu95', { cloud_cover: 35, cloud_cover_low: 0, cloud_cover_mid: 35, cloud_cover_high: 0 }, [{ yerel: GUNDUZ, uydu: { merkez: 95, cevre: 95, yasDk: 26, duz: true } }]),
  senaryo('gunduz-sirrus56-uydu88', { cloud_cover: 56, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 56 }, [{ yerel: GUNDUZ, uydu: { merkez: 88, cevre: 88, yasDk: 26, duz: true } }]),
  senaryo('gunduz-alcak60-uydu95', { cloud_cover: 60, cloud_cover_low: 60, cloud_cover_mid: 0, cloud_cover_high: 0 }, [{ yerel: GUNDUZ, uydu: { merkez: 95, cevre: 95, yasDk: 26, duz: true } }])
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
      console.log(`  ${(sen.ad + '#' + i).padEnd(28)} ref "${r.hero}" (${r.tur} u${r.uydu} %${r.akBulut} e${r.etkin} c${r.sinif} bm ${JSON.stringify(r.bm)} ens ${JSON.stringify(r.ens)}) -> aday "${a.hero}" (%${a.akBulut} e${a.etkin} c${a.sinif} ${a.kaynak || '-'})`);
      dogrula(a.sayilar === r.sayilar, `${sen.ad}#${i}: saatlik/gunluk sayisal veri farkli`);
      dogrula(a.hero && a.hero !== '--', `${sen.ad}#${i}: Su An bos`);
      dogrula(r.gunduz === true && a.gunduz === true && a.tur === 'cloud-mask', `${sen.ad}#${i}: senaryo gunduz uydu maskesi olmali (${a.gunduz} ${a.tur})`);
      dogrula(a.akBulut === r.akBulut && a.etkin === r.etkin, `${sen.ad}#${i}: sayi degismemeli (%${r.akBulut}/%${a.akBulut} e${r.etkin}/e${a.etkin})`);
    }
    const g = (X, ad) => X[ad][0];
    /* 1) saha mekanizması */
    {
      const r = g(R, 'gunduz-orta35-uydu95'), a = g(A, 'gunduz-orta35-uydu95');
      dogrula(r.sinif === r.etkin && r.etkin - 35 > 25, `referansta kapi acik olmali (sinif ${r.sinif} = olculen ${r.etkin})`);
      dogrula(a.sinif < r.sinif && sira(a.hero) <= sira(r.hero) - 1, `aday sinifi bilesimden daha az yogun olmali: ref "${r.hero}" c${r.sinif} -> aday "${a.hero}" c${a.sinif}`);
      dogrula(a.kaynak === 'day-mask-composition' && r.kaynak === null, `aday etiketi bilesim sinifindan gelmeli (${a.kaynak} / ref ${r.kaynak})`);
      dogrula(/kapanıklık indeksi/.test(a.kart) && !/kapanıklık indeksi/.test(r.kart), `kalibrasyon karti aday sinifi ayrica soylemeli (aday: ${a.kart.slice(0, 160)})`);
    }
    /* 2) sirrus */
    {
      const r = g(R, 'gunduz-sirrus56-uydu88'), a = g(A, 'gunduz-sirrus56-uydu88');
      dogrula(r.hero === 'Yüksek İnce Bulut' && a.hero === 'Yüksek İnce Bulut', `sirrus iki surumde "Yuksek Ince Bulut" olmali: ref "${r.hero}" aday "${a.hero}" (c${r.sinif}/c${a.sinif} %${a.akBulut})`);
      dogrula(a.sinif < 51 && a.akBulut >= 51, `aday sirrusta gunduz miktar kuraliyla adlandirmali (c${a.sinif} %${a.akBulut})`);
    }
    /* 3) negatif: alçak bulut baskın kapalı */
    {
      const r = g(R, 'gunduz-alcak60-uydu95'), a = g(A, 'gunduz-alcak60-uydu95');
      dogrula(a.hero === r.hero && sira(a.hero) >= 3, `alcak bulut baskin kapali korunmali: ref "${r.hero}" aday "${a.hero}"`);
    }
    dogrula(A.istisna.length === 0, `sayfa istisnalari: ${A.istisna.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  finally { if (refKok) try { fs.rmSync(refKok, { recursive: true, force: true }); } catch {} }
  if (hatalar.length) {
    console.log(`\nGUNDUZ BULUT DOM v10.8.78: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 25).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nGUNDUZ BULUT DOM v10.8.78: GEÇTİ — ${kontrol}/${kontrol} kontrol (saha mekanizmasi + sirrus + alcak bulut kapali + kart)`);
  process.exit(0);
})();
