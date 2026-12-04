/**
 * v10.8.50 — GECE YÜKSEK İNCE BULUT (gerçek Chromium, referansa karşı hücre hücre)
 *
 * SAHA VAKASI (maintainer, Marmarakoy/Bandırma 26.09.2026 05:30–06:20): ekranda
 * "Çok Bulutlu", gökyüzünde yıldızlar görünüyor. Ölçüldü:
 *   - ECMWF/ICON/GFS bulutun tamamını YÜKSEK katmanda veriyor (yüksek %79–100,
 *     alçak ≤ %23, orta 0) → ince sirüs tabakası.
 *   - Çevre METAR'ları (LTBR, LTBF, LTBA, LTFJ, LTBU) gece boyunca CAVOK.
 *   - Uydu bulutu görüyor (önce %42, sonra %98): bulut VAR, ama yıldız
 *     geçiren ince yüksek bulut.
 *   - Uygulama yalnız toplam yüzdeye baktığı için "Çok Bulutlu" yazıyordu.
 *
 * SÖZLEŞME:
 *  A) `skyConditionFromCloudUv` ve `safeSegmentCondition` geniş bir girdi
 *     ızgarasında referansla (v10.8.49, git `b60c0a4`) BİREBİR aynı çıktıyı
 *     verir. TEK istisna: gece + katmanlar biliniyor + yüksek ≥ %45 + alçak ve
 *     orta < %35 (gündüz "İnce Bulutlu / Güneşli" tanımıyla aynı eşik) ve
 *     referans etiketi "Çok Bulutlu" / "Kapalı / Çok Bulutlu" / "Bulutlu" ise
 *     yeni etiket "Yüksek İnce Bulut" (ikon bi-cloud-moon). Bu hücrelerin
 *     HEPSİ değişmek zorundadır; başka hiçbir hücre değişemez.
 *  B) Gerçek vaka (Open-Meteo gerçek yanıtları, fikstür) sahte saat 06:20:
 *     uydu yok / %98 / %42 taklitlerinde Şu An kartı yoğun bulut demez;
 *     06:00 saatlik kartı "Yüksek İnce Bulut"; bütün SAYILAR
 *     (günlük/saatlik veri, füzyon değeri) referansla aynı; gündüz kartları,
 *     yağış ve sayısal alanlar değişmez.
 *  C) Negatif kontrol: aynı vakaya %60 alçak bulut eklenince etiket
 *     referansla aynı kalır (yoğun bulut).
 *  D) EN/DE karşılığı var, Türkçe sızıntı yok.
 *
 * KULLANIM: node tests/gece-yuksek-ince-bulut-v10.8.50.test.cjs  (GH_HEDEF=<url> ile aday; referans daima yerel git)
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const KOK = path.resolve(__dirname, '..');
const HEDEF = process.env.GH_HEDEF || 'yerel';
const REFERANS = process.env.GH_REFERANS_REF || 'b60c0a4';
const FIKSTUR = require('./fixtures/gece-yuksek-ince-bulut/marmarakoy-2026-09-26.json');
const LAT = 40.3531, LON = 27.9763, TZ = 'Europe/Istanbul';
const SIMDI = L.yerelToMs('2026-09-26T06:20', TZ);   // saha gözlem anı; kayıttaki `current` bloğu 06:28, gün doğumu 06:58
const YOGUN = ['Çok Bulutlu', 'Kapalı / Çok Bulutlu', 'Bulutlu'];
const YENI = 'Yüksek İnce Bulut';
const YENI_IKON = 'bi-cloud-moon';
/* v10.8.51: gündüz güneş ÖLÇÜLMEDEN "Güneşli" denmez (GPT BUG-01); ızgaradaki
 * fonksiyon düzeyinde güneş ölçümü yoktur → gündüz de aynı ad, güneşli ikon. */
const YENI_GUNDUZ = 'Yüksek İnce Bulut';
const YENI_GUNDUZ_IKON = 'bi-cloud-sun';
const CEVIRI = { en: 'Thin high cloud', de: 'Dünne hohe Bewölkung' };

let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };
const yalnizYuksek = (l, m, h) => l !== null && m !== null && h !== null && h >= 45 && Math.max(l, m) < 35;
// v10.8.57 intentionally bounds a dry forecast to model evidence. Preserve
// the full reference comparison except this one documented sentence; no
// cloud, rain, hourly or fusion assertion is relaxed.
const modelSinirliPanel = panel => panel.replace(
  /^Şu an ölçülebilir yağış yok\./,
  'Core 3 şu anda ölçülebilir model yağışı göstermiyor; yerde yağış doğrudan doğrulanmadı.');

/* ── Referans v10.8.49'u git'ten geçici bir köke çıkar ── */
function referansKoku() {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-yib-ref-'));
  for (const f of ['index.html', 'suncalc.js', 'reality-cloud.js', 'reality-precip.js', 'reality-lightning.js', 'reality-fog.js', 'service-worker.js', 'manifest.webmanifest']) {
    fs.writeFileSync(path.join(kok, f), execFileSync('git', ['show', `${REFERANS}:${f}`], { cwd: KOK, maxBuffer: 64 * 1024 * 1024 }));
  }
  return kok;
}

/* ── A) Izgara (sayfa içinde) ── */
const IZ = { kapak: [0, 10, 20, 30, 45, 55, 68, 80, 88, 90, 95, 100], katman: [null, 0, 20, 34, 35, 50, 90], yuksek: [null, 0, 30, 44, 45, 60, 100], uv: [null, 0, 2, 4, 6] };
const SEG = { kod: [0, 2, 3, 45, 51, 61, 80, 95], kapak: [30, 88, 95], alcak: [0, 50], yuksek: [0, 100] };
function sayfaIzgara(IZ, SEG) {
  const o = [];
  for (const gun of [true, false]) for (const c of IZ.kapak) for (const l of IZ.katman) for (const m of IZ.katman) for (const h of IZ.yuksek) for (const uv of IZ.uv) {
    const r = skyConditionFromCloudUv(c, uv, gun, l, m, h);
    o.push(r.text + '|' + r.icon);
  }
  for (const kod of SEG.kod) for (const gun of [true, false]) for (const c of SEG.kapak) for (const l of SEG.alcak) for (const h of SEG.yuksek) {
    const r = safeSegmentCondition(kod, 60, kod >= 51 ? 1.2 : 0, c, gun ? 5 : 0, gun, l, 0, h, {});
    o.push(r.text + '|' + r.icon);
  }
  return o;
}
function izgaraGirdileri() {
  const g = [];
  for (const gun of [true, false]) for (const c of IZ.kapak) for (const l of IZ.katman) for (const m of IZ.katman) for (const h of IZ.yuksek) for (const uv of IZ.uv) g.push({ gun, c, l, m, h, uv, tur: 'sky' });
  for (const kod of SEG.kod) for (const gun of [true, false]) for (const c of SEG.kapak) for (const l of SEG.alcak) for (const h of SEG.yuksek) g.push({ gun, c, l, m: 0, h, kod, tur: 'seg' });
  return g;
}

/* ── B) Gerçek vaka: uydu taklidi + sağlayıcı fikstürü + sahte saat ── */
function sayfaUyduTaklidi(plan) {
  const png = async yuzde => {
    const W = 21; const t = new OffscreenCanvas(W, W); const c = t.getContext('2d'); const img = c.createImageData(W, W);
    for (let i = 0; i < W * W; i += 1) { const b = ((i * 0.6180339887) % 1) < yuzde / 100; const o = i * 4; img.data[o] = b ? 255 : 0; img.data[o + 1] = b ? 255 : 140; img.data[o + 2] = b ? 255 : 0; img.data[o + 3] = 255; }
    c.putImageData(img, 0, 0); return t.convertToBlob({ type: 'image/png' });
  };
  const alt = window.fetch;
  window.fetch = function (girdi, ayar) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (/view\.eumetsat\.int\/geoserver\/wms/i.test(url)) {
      let u = null; try { u = new URL(url); } catch (e) {}
      const q = k => (u && (u.searchParams.get(k) || u.searchParams.get(k.toLowerCase()))) || '';
      const istek = q('REQUEST').toLowerCase();
      if (plan.sonuc === 'yok') return Promise.resolve(new Response('yok', { status: 503 }));
      if (istek === 'getcapabilities') {
        const zaman = new Date(Math.floor((Date.now() - 10 * 60000) / 60000) * 60000).toISOString();
        const katman = ad => `<Layer queryable="1"><Name>${ad}</Name><Dimension name="time" default="${zaman}" units="ISO8601">${zaman}</Dimension></Layer>`;
        return Promise.resolve(new Response(`<?xml version="1.0"?><WMS_Capabilities version="1.3.0"><Capability><Layer>${katman('msg_fes:clm')}${katman('msg_iodc:clm')}</Layer></Capability></WMS_Capabilities>`, { status: 200, headers: { 'Content-Type': 'application/xml' } }));
      }
      if (istek === 'getmap') return png(plan.bulut).then(b => new Response(b, { status: 200, headers: { 'Content-Type': 'image/png' } }));
    }
    return alt.apply(this, arguments);
  };
}
async function sayfaVaka(fx) {
  sayfaSahteSaat(fx.simdiMs);
  /* v10.8.92: acilista GERCEK saatle alinan EUMETSAT kare zamani hem bellekte hem
   * sessionStorage (gh_cm_time_*) icinde kalir; sahte saat geri gidince bu onbellek taze
   * sayilir ve 24 gun ilerideki kare zamani doner. B03 gelecekteki kareyi dogru bicimde
   * reddeder, taklit hic kullanilmaz (v91 bu kareyi yas 0 sayip kabul ediyordu). Taklitten
   * once iki onbellek de temizlenir (v76/v77 DOM testleriyle ayni ders). */
  for (const k of Object.keys(eumetsatCloudMaskTimeCache)) delete eumetsatCloudMaskTimeCache[k];
  try { for (const k of Object.keys(sessionStorage)) if (k.startsWith('gh_cm_time_')) sessionStorage.removeItem(k); } catch (e) {}
  eumetsatCloudMaskCache = { key: null, timestamp: 0, data: null };
  satelliteCloudCache = { key: null, timestamp: 0, data: null };
  sayfaSaglayici(fx);
  (new Function('plan', fx.uyduKodu))(fx.uydu);
  try { localStorage.setItem('gh_long_range_open_v1', 'false'); } catch (e) {}
  await getWeather(fx.lat, fx.lon, 'Marmarakoy', { selectionMode: 'manual' });
  const k = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  for (let i = 0; i < 400 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 2500));
  const d = lastWeatherRenderSnapshot.cache.activeData;
  const H = d.hourly;
  const saatIdx = t => H.time.findIndex(x => safeTimeMs(x) === safeTimeMs(t));
  const kartlar = [...document.querySelectorAll('#hourlyForecast > div')].map(el => {
    const saat = (el.querySelector('p, div') || {}).textContent?.trim() || '';
    const ikon = [...((el.querySelector('i.bi') || {}).classList || [])].find(c => c.startsWith('bi-')) || null;
    return { saat, metin: el.innerText.replace(/\s+/g, ' ').trim(), ikon };
  });
  const gunlukSegment = buildDailySegments(d).map(g => ({ gun: g.dayKey, dilim: g.segments.map(s => ({ k: s.key, var: !!s.available, t: s.condition && s.condition.text, i: s.condition && s.condition.icon })) }));
  const saatlikKosul = [];
  const bas = saatIdx(d.current?.time || H.time[0]);
  for (let i = Math.max(0, bas); i < Math.min(H.time.length, Math.max(0, bas) + 8); i++) {
    const gunduz = isDaytimeFor(d, H.time[i]);
    const r = safeSegmentCondition(H.weather_code[i], H.precipitation_probability[i], H.precipitation[i], H.cloud_cover[i], H.uv_index[i], gunduz, H.cloud_cover_low[i], H.cloud_cover_mid[i], H.cloud_cover_high[i], { timeStr: H.time[i], weatherData: d });
    saatlikKosul.push({ t: H.time[i], gunduz, l: H.cloud_cover_low[i], m: H.cloud_cover_mid[i], h: H.cloud_cover_high[i], c: H.cloud_cover[i], metin: r.text, ikon: r.icon,
      cmax: Array.isArray(H.cekirdek_katman_engeli) ? H.cekirdek_katman_engeli[i] : null });
  }
  const hero = (document.getElementById('conditionText').textContent || '').replace(/^Şu An:\s*/, '').trim();
  const heroIkon = [...((document.querySelector('#currentIcon i') || {}).classList || [])].find(c => c.startsWith('bi-')) || null;
  const cur = lastWeatherRenderSnapshot.cache;
  const ak = cur.activeCurrent || cur.best || null;
  const cObs = (ak && ak.condition && ak.condition.currentCloudObservation) || (ak && ak.currentCloudObservation) || null;
  const sat = cur.satelliteCloudObservation || null;
  return {
    hero, heroIkon, saatlikKosul, kartMetinleri: kartlar.map(k => k.metin), gunlukSegment,
    sayilar: JSON.stringify({ daily: d.daily, hourly: { time: H.time, cloud_cover: H.cloud_cover, low: H.cloud_cover_low, mid: H.cloud_cover_mid, high: H.cloud_cover_high, precipitation: H.precipitation, temperature_2m: H.temperature_2m } }),
    ayakIzi: sat ? (sat.observationFootprint || null) : null,
    fuzyon: { etkin: cObs ? (cObs.effectiveCloud ?? null) : null, model: cObs ? (cObs.modelCloud ?? null) : null, gozlenen: sat ? (sat.observedCloud ?? null) : null, tur: sat ? (sat.kind || null) : null, akBulut: ak ? (ak.cloudCover ?? null) : null },
    heroEn: translateUiText(hero, 'en'), heroDe: translateUiText(hero, 'de'),
    panel: (document.getElementById('rainDecision') || {}).textContent ? document.getElementById('rainDecision').textContent.replace(/\s+/g, ' ').trim() : ''
  };
}
const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);

function fikstur(alcakEkle) {
  const y = JSON.parse(JSON.stringify(FIKSTUR.yanitlar));
  if (alcakEkle) for (const v of Object.values(y)) {
    const Hh = v.yerel.hourly;
    Hh.time.forEach((t, i) => { if (/2026-09-26T0[3-7]/.test(t)) { Hh.cloud_cover_low[i] = 60; } });
    if (v.yerel.current && 'cloud_cover_low' in v.yerel.current) v.yerel.current.cloud_cover_low = 60;
  }
  return y;
}

/* Her senaryo AYRI ve taze tarayıcı oturumunda: uydu gözlemi uygulamada birden
 * fazla katmanda (bellek + depo) tutulduğu için aynı sayfada senaryolar birbirine
 * sızıyordu (ölçüldü: %42 senaryosu önceki %98 gözlemini gösterdi). */
async function kos(hedef, kok, senaryolar) {
  const ac = () => surucuBaslat(kok ? { hedef: 'yerel', kok, dil: 'tr' } : { hedef, dil: 'tr' });
  const out = { istisna: [] };
  let s = await ac();
  try {
    out.surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    out.izgara = await s.ev(`(${sayfaIzgara.toString()})(${JSON.stringify(IZ)}, ${JSON.stringify(SEG)})`);
  } finally { await s.kapat(); }
  for (const sen of senaryolar) {
    s = await ac();
    try {
      out[sen.ad] = await ev(s, sayfaVaka, { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: fikstur(sen.alcakEkle), uydu: sen.uydu, uyduKodu: `(${sayfaUyduTaklidi.toString()})(plan)` });
      out.istisna.push(...s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h)));
    } finally { await s.kapat(); }
  }
  return out;
}

(async () => {
  let refKok = null;
  try {
    refKok = referansKoku();
    const SENARYO = [
      { ad: 'uyduYok', uydu: { sonuc: 'yok' } },
      { ad: 'uydu98', uydu: { sonuc: 'basari', bulut: 98 } },
      { ad: 'uydu42', uydu: { sonuc: 'basari', bulut: 42 } },
      { ad: 'alcakBulut', uydu: { sonuc: 'yok' }, alcakEkle: true }
    ];
    const R = await kos(null, refKok, SENARYO);
    const A = await kos(HEDEF, null, SENARYO);
    console.log(`Referans ${REFERANS} (${R.surum}) · Aday ${HEDEF} (${A.surum})`);

    /* A) ızgara */
    const g = izgaraGirdileri();
    dogrula(R.izgara.length === g.length && A.izgara.length === g.length, `izgara uzunlugu ${R.izgara.length}/${A.izgara.length}/${g.length}`);
    let degisen = 0, beklenenDegisim = 0, yanlisSay = 0, yanlis = [];
    g.forEach((x, i) => {
      const [rt] = R.izgara[i].split('|');
      const hedefHucreGece = !x.gun && yalnizYuksek(x.l, x.m, x.h) && YOGUN.includes(rt);
      const hedefHucreGunduz = x.gun && yalnizYuksek(x.l, x.m, x.h) && YOGUN.includes(rt);
      if (hedefHucreGece || hedefHucreGunduz) beklenenDegisim++;
      const beklenen = hedefHucreGece ? `${YENI}|${YENI_IKON}`
        : hedefHucreGunduz ? `${YENI_GUNDUZ}|${YENI_GUNDUZ_IKON}`
        : R.izgara[i];
      if (A.izgara[i] !== R.izgara[i]) degisen++;
      kontrol++;
      if (A.izgara[i] !== beklenen) { yanlisSay++; if (yanlis.length < 8) yanlis.push(`${JSON.stringify(x)} ref "${R.izgara[i]}" aday "${A.izgara[i]}" beklenen "${beklenen}"`); }
    });
    if (yanlisSay) hatalar.push(`izgara: ${yanlisSay}/${g.length} hucre beklenenden farkli; ornek: ${yanlis.join(' || ')}`);
    console.log(`  izgara: ${g.length} hucre · hedef hucre ${beklenenDegisim} · degisen ${degisen} · beklenenden farkli ${yanlisSay}`);
    dogrula(beklenenDegisim > 50, `hedef hucre sayisi az (${beklenenDegisim}) — izgara kurali sinamiyor`);

    /* B) gerçek vaka */
    for (const ad of ['uyduYok', 'uydu98', 'uydu42']) {
      const r = R[ad], a = A[ad];
      dogrula(a.sayilar === r.sayilar, `${ad}: sayisal veri referanstan farkli`);
      /* v10.8.77: GECE karar girdisi yerel daire yerine alan payıdır (night-area; kilit
       * gece-alan-gozlemi-v10.8.77). Taklit desende yerel ve sahne payı birkaç puan ayrışır;
       * yalnız gozlenen/etkin/akBulut serbesttir (fark ≤ 3 puan), diğer alanlar ve etiket kuralları aynı. */
      const geceAlan = a.ayakIzi === 'night-area';
      const fz = f => (f && geceAlan ? { ...f, gozlenen: null, etkin: null, akBulut: null } : f);
      dogrula(JSON.stringify(fz(a.fuzyon)) === JSON.stringify(fz(r.fuzyon)), `${ad}: fuzyon sayilari farkli ${JSON.stringify(r.fuzyon)} / ${JSON.stringify(a.fuzyon)}`);
      if (geceAlan) dogrula(Math.abs(a.fuzyon.gozlenen - r.fuzyon.gozlenen) <= 3, `${ad}: alan gozlemi taklit desen farkini asmamali (${r.fuzyon.gozlenen} -> ${a.fuzyon.gozlenen})`);
      dogrula(!YOGUN.includes(a.hero), `${ad}: Su An hala yogun bulut "${a.hero}" (referans "${r.hero}")`);
      if (YOGUN.includes(r.hero)) dogrula(a.hero === YENI && a.heroIkon === YENI_IKON, `${ad}: Su An "${a.hero}" ${a.heroIkon} beklenen "${YENI}"`);
      else dogrula(a.hero === r.hero, `${ad}: Su An degismemeliydi "${r.hero}" -> "${a.hero}"`);
      r.saatlikKosul.forEach((rk, i) => {
        const ak = a.saatlikKosul[i];
        // v10.8.51: adayın model bazlı engel değeri >= 35 ise kural uygulanmaz (orta tek model, alçak teyitli)
        const modelEngeli = ak && ak.cmax !== null && ak.cmax !== undefined && ak.cmax >= 35;
        const hedefHucreGece = !rk.gunduz && !modelEngeli && yalnizYuksek(rk.l, rk.m, rk.h) && YOGUN.includes(rk.metin);
        const hedefHucreGunduz = rk.gunduz && !modelEngeli && yalnizYuksek(rk.l, rk.m, rk.h) && YOGUN.includes(rk.metin);
        const bek = hedefHucreGece ? YENI : hedefHucreGunduz ? YENI_GUNDUZ : rk.metin;
        dogrula(ak && ak.metin === bek, `${ad} saat ${rk.t}: "${ak && ak.metin}" beklenen "${bek}" (ref "${rk.metin}", gunduz ${rk.gunduz}, L${rk.l} M${rk.m} H${rk.h})`);
      });
      const gece0506 = a.saatlikKosul.filter(k => /T06:00/.test(k.t));
      dogrula(gece0506.length === 1 && gece0506.every(k => k.metin === YENI), `${ad}: 06:00 saati ${JSON.stringify(gece0506.map(k => [k.t.slice(11, 16), k.metin]))}`);
      r.gunlukSegment.forEach((rg, gi) => rg.dilim.forEach((rd, di) => {
        const ad2 = A[ad].gunlukSegment[gi] && A[ad].gunlukSegment[gi].dilim[di];
        const izinliGece = rd.k === 'night' && YOGUN.includes(rd.t) && ad2 && ad2.t === YENI;
        const izinliGunduz = rd.k !== 'night' && YOGUN.includes(rd.t) && ad2 && ad2.t === YENI_GUNDUZ;
        dogrula(ad2 && (ad2.t === rd.t || izinliGece || izinliGunduz), `${ad} ${rg.gun}/${rd.k}: "${rd.t}" -> "${ad2 && ad2.t}"`);
      }));
      /* Şemsiye paneli gökyüzünü hero ile aynı adla söyler (v10.8.50): hero "Yüksek
       * İnce Bulut" iken panel "çok bulutlu" / "kapalı" diyemez. */
      if (a.hero === YENI) dogrula(/yüksek ince bulut/i.test(a.panel) && !/çok bulutlu|kapalı/i.test(a.panel), `${ad}: panel hero ile celisiyor "${a.panel}"`);
      else dogrula(a.panel === modelSinirliPanel(r.panel), `${ad}: panelin meteorolojik icerigi degismemeliydi "${r.panel}" -> "${a.panel}"`);
      dogrula(a.heroEn && (a.hero !== YENI || a.heroEn === CEVIRI.en), `${ad}: EN "${a.heroEn}"`);
      dogrula(a.heroDe && (a.hero !== YENI || a.heroDe === CEVIRI.de), `${ad}: DE "${a.heroDe}"`);
      console.log(`  ${ad.padEnd(10)} Su An: ref "${r.hero}" -> aday "${a.hero}" · fuzyon ${JSON.stringify(a.fuzyon)} · 06:00: ${gece0506.map(k => k.metin).join(', ')}`);
    }
    dogrula(A.uydu98.fuzyon.tur === 'cloud-mask' && A.uydu98.fuzyon.gozlenen >= 90 && A.uydu42.fuzyon.tur === 'cloud-mask' && A.uydu42.fuzyon.gozlenen <= 50 && A.uyduYok.fuzyon.tur !== 'cloud-mask',
      `uydu taklitleri etkisiz: yok ${JSON.stringify(A.uyduYok.fuzyon)} / 98 ${JSON.stringify(A.uydu98.fuzyon)} / 42 ${JSON.stringify(A.uydu42.fuzyon)}`);
    /* C) negatif kontrol: alçak bulut eklenince yoğun etiket korunur */
    const rn = R.alcakBulut, an = A.alcakBulut;
    dogrula(an.hero === rn.hero && YOGUN.includes(an.hero), `alcak bulut: Su An "${an.hero}" (ref "${rn.hero}")`);
    dogrula(rn.panel.startsWith('Şu an ölçülebilir yağış yok.'), 'alcak bulut: reference dry-message control missing');
    dogrula(an.panel === modelSinirliPanel(rn.panel), `alcak bulut: model sinirli panel yanlis "${rn.panel}" -> "${an.panel}"`);
    dogrula(JSON.stringify(an.saatlikKosul.map(k => k.metin)) === JSON.stringify(rn.saatlikKosul.map(k => k.metin)), `alcak bulut: saatlik degisti ${JSON.stringify(an.saatlikKosul.map(k => k.metin))}`);
    console.log(`  alcakBulut Su An: ref "${rn.hero}" -> aday "${an.hero}" (degismemeli)`);
    dogrula(A.istisna.length === 0, `sayfa istisnalari: ${A.istisna.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  finally { if (refKok) try { fs.rmSync(refKok, { recursive: true, force: true }); } catch {} }
  /* uydu senaryolarının gerçekten farklı gözlem ürettiği (test boş koşmuyor) */
  if (hatalar.length) {
    console.log(`\nGECE YUKSEK INCE BULUT: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 25).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nGECE YUKSEK INCE BULUT: GEÇTİ — ${kontrol}/${kontrol} kontrol (izgara + gercek vaka + negatif kontrol + EN/DE)`);
  process.exit(0);
})();
