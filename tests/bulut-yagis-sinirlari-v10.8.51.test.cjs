/**
 * v10.8.51 — BULUT / ZAYIF UYDU YAĞIŞI SINIRLARI (hedefli; GPT bağımsız denetim + saha)
 *
 * Kaynak: GPT_BAGIMSIZ_BUG_RAPORU_v10.8.50_2026-09-26 + maintainer Marmarakoy fotoğrafları
 * (26.09.2026 ~10:05: güneş görünür, geniş mavi açıklıklar) + AGY c8c2601.
 *
 *  A) H-SAF H40B İZ SEVİYESİ (reality-precip.js, düğüm): iz sınıfındaki (< 0.25 mm/sa)
 *     B seviyesi uydu kestirimi, model izi ya da aynı ürünün komşu pikselleriyle
 *     hero kanıtı OLMAZ; bağımsız dış tanık veya modelin ölçülebilir yağışı
 *     (>= 0.5 mm) gerekir. İz üstü şiddet, A seviyesi ve destekli vakalar DEĞİŞMEZ.
 *  B) Bulut (gerçek sayfa akışı, sağlayıcı taklidi):
 *     - iki modelin ORTA bulutu (ortalama %31) "yalnız yüksek" sayılmaz (BUG-03);
 *     - ORTA katmanda tek model >= 35 engeller (METAR: 7 saatin 5'inde haklı);
 *     - ALÇAK katmanda yalnız teyitli değer engeller: iki model ya da ICON >= 35;
 *       tek ECMWF/GFS alçak değeri engellemez (v10.7.83: %21–22 isabet);
 *     - yalnız yüksek: gece ve gündüz aynı ad "Yüksek İnce Bulut"; gündüz güneş
 *       ölçülmeden "Güneşli" denmez (BUG-01); gün doğumunda ad sıçramaz (BUG-02);
 *     - Best Match orta katmanı null, alçak %60 → Şu An ince bulut demez (BUG-04).
 *  C) Gerçek vaka (Open-Meteo tahmin + uydu radyasyonu kaydı, Marmarakoy 26.09.2026):
 *     10:05'te gökyüzü sınıfı uydu doğrudan güneş ölçümüne göre:
 *       DNI örneği 195 W/m² (>= 120, WMO güneşlenme) → "Güneşli / Parçalı Bulutlu"
 *       DNI örneği 54 W/m² (< 120)                   → yoğun bulut adı, "Güneşli" değil
 *     Her iki durumda Şu An yağış başlığı DEĞİLDİR (model yağışı 0).
 *
 * KULLANIM: node tests/bulut-yagis-sinirlari-v10.8.51.test.cjs  (GH_HEDEF=<url>)
 */
'use strict';
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const R = require('../reality-precip.js');
const GUNDUZ = require('./fixtures/gece-yuksek-ince-bulut/marmarakoy-2026-09-26-gunduz.json');

const HEDEF = process.env.GH_HEDEF || 'yerel';
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };
const TZ = 'Europe/Istanbul';
const YOGUN = ['Çok Bulutlu', 'Kapalı / Çok Bulutlu', 'Bulutlu'];
const INCE = 'Yüksek İnce Bulut';

/* ── A) H40B iz seviyesi ── */
function ham(kaynak, durum, ek = {}) {
  return { kaynak, durum, mmSaat: durum === 'WET' ? 4 : 0, kalite: kaynak === 'h40b' ? 50 : null, yasDakika: 3, kapsam: 'in_coverage',
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: durum === 'WET', islakNoktaSayisi: durum === 'WET' ? 7 : 0, cevreIslakOrani: durum === 'WET' ? 0.78 : 0 },
    dogrudanTeyit: { durum: R.DOGRUDAN_TEYIT.NO_COVERAGE, kaynaklar: [] }, ...ek };
}
const uydu = (mm, oran) => R.adaptor(ham('h40b', 'WET', { mmSaat: mm, uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: Math.round(oran * 9), cevreIslakOrani: oran } }));
const hero = (a, b) => R.heroKanitiniCoz(a, { externalOccurrence: false, modelPrecipMm: 0, ...b });
{
  const iz = uydu(0.2, 0.11);
  dogrula(iz.intensityClass === 'trace', `0.2 mm/sa iz sinifi degil: ${iz.intensityClass}`);
  dogrula(hero(iz, { modelPrecipMm: 0.1 }) === null, 'Marmarakoy 10:05 tipi: iz uydu + model izi hero kaniti uretti');
  dogrula(hero(uydu(0.2, 0.78), {}) === null, 'iz uydu + ayni urunun komsu pikselleri hero kaniti uretti');
  dogrula(hero(uydu(0.2, 0.11), { modelPrecipMm: 0.3 }) === null, 'iz uydu + olculebilir olmayan model (0.3) hero kaniti uretti');
  const olculebilir = hero(uydu(0.1, 0.22), { modelPrecipMm: 0.62 });
  dogrula(olculebilir && olculebilir.kind === 'satellite_wet', 'iz uydu + olculebilir model (0.62 mm) destegi kayboldu (v10.7.71 kilidi)');
  const disTanik = hero(uydu(0.2, 0.11), { externalOccurrence: true });
  dogrula(disTanik && disTanik.kind === 'satellite_wet', 'iz uydu + bagimsiz dis tanik destegi kayboldu');
  const hafif = hero(uydu(0.3, 0.11), { modelPrecipMm: 0.1 });
  dogrula(hafif && hafif.kind === 'satellite_wet', 'iz ustu (0.3 mm/sa) uydu + model izi davranisi degisti');
  const guclu = hero(uydu(4, 0.78), {});
  dogrula(guclu && guclu.kind === 'satellite_wet' && guclu.mm === 4, 'guclu uydu yagisi zayifladi');
  const aIz = hero(R.adaptor(ham('eccc', 'WET', { mmSaat: 0.2 })), {});
  dogrula(aIz && aIz.kind === 'direct_wet' && aIz.seviye === 'A', 'A seviyesi dogrudan olcum etkilendi');
  const yakin = R.heroKanitiniCoz(R.adaptor(ham('h40b', 'NEARBY_WET', { uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: false, islakNoktaSayisi: 1, cevreIslakOrani: 0.11 } })), { modelPrecipMm: 0.3, externalNearby: true });
  dogrula(yakin && yakin.kind === 'nearby_transition', 'yakin cevre gecisi etkilendi');
  console.log('  A) H40B iz seviyesi: 10 birim kontrol');
}

/* ── B/C) Sayfa akışı ── */
function uyduTaklidi(plan) {
  const png = async yuzde => {
    const W = 21; const t = new OffscreenCanvas(W, W); const c = t.getContext('2d'); const img = c.createImageData(W, W);
    for (let i = 0; i < W * W; i += 1) { const b = ((i * 0.6180339887) % 1) < yuzde / 100; const o = i * 4; img.data[o] = b ? 255 : 0; img.data[o + 1] = b ? 255 : 140; img.data[o + 2] = b ? 255 : 0; img.data[o + 3] = 255; }
    c.putImageData(img, 0, 0); return t.convertToBlob({ type: 'image/png' });
  };
  const alt = window.fetch;
  window.fetch = function (girdi, ayar) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (plan.radyasyon && /satellite-api\.open-meteo\.com/.test(url)) {
      return Promise.resolve(new Response(JSON.stringify(plan.radyasyon), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    if (/view\.eumetsat\.int\/geoserver/i.test(url)) {
      let u = null; try { u = new URL(url); } catch (e) {}
      const q = k => (u && (u.searchParams.get(k) || u.searchParams.get(k.toLowerCase()))) || '';
      const istek = q('REQUEST').toLowerCase();
      const katmanAdi = q('LAYERS') || q('QUERY_LAYERS');
      if (plan.bulut === undefined || !/clm/i.test(katmanAdi + url)) return Promise.resolve(new Response('yok', { status: 503 }));
      if (istek === 'getcapabilities') {
        const zaman = new Date(Math.floor((Date.now() - 10 * 60000) / 60000) * 60000).toISOString();
        const k = ad => `<Layer queryable="1"><Name>${ad}</Name><Dimension name="time" default="${zaman}" units="ISO8601">${zaman}</Dimension></Layer>`;
        return Promise.resolve(new Response(`<?xml version="1.0"?><WMS_Capabilities version="1.3.0"><Capability><Layer>${k('msg_fes:clm')}${k('msg_iodc:clm')}</Layer></Capability></WMS_Capabilities>`, { status: 200, headers: { 'Content-Type': 'application/xml' } }));
      }
      if (istek === 'getmap') return png(plan.bulut).then(b => new Response(b, { status: 200, headers: { 'Content-Type': 'image/png' } }));
      return Promise.resolve(new Response('yok', { status: 503 }));
    }
    return alt.apply(this, arguments);
  };
}
async function sayfaVaka(fx) {
  sayfaSahteSaat(fx.simdiMs);
  sayfaSaglayici(fx);
  (new Function('plan', fx.uyduKodu))(fx.plan || {});
  await getWeather(fx.lat, fx.lon, 'sinir', { selectionMode: 'manual' });
  const k = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  for (let i = 0; i < 400 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 2000));
  const d = lastWeatherRenderSnapshot.cache.activeData, H = d.hourly;
  const saatler = {};
  for (const saat of fx.saatler || []) {
    const i = H.time.findIndex(t => String(t).includes('T' + saat));
    if (i < 0) continue;
    const g = isDaytimeFor(d, H.time[i]);
    const r = safeSegmentCondition(H.weather_code[i], H.precipitation_probability[i], H.precipitation[i], H.cloud_cover[i], H.uv_index[i], g, H.cloud_cover_low[i], H.cloud_cover_mid[i], H.cloud_cover_high[i], { timeStr: H.time[i], weatherData: d });
    saatler[saat] = { gunduz: g, metin: r.text, ikon: r.icon, l: H.cloud_cover_low[i], m: H.cloud_cover_mid[i], cmax: (H.cekirdek_katman_engeli || [])[i] ?? null };
  }
  const sat = lastWeatherRenderSnapshot.cache.satelliteCloudObservation || null;
  return { hero: (document.getElementById('conditionText').textContent || '').replace(/^Şu An:\s*/, '').trim(), saatler,
    gunes: sat ? sat.directSun ?? null : null, panel: (document.getElementById('rainDecision') || {}).textContent?.replace(/\s+/g, ' ').trim() || '' };
}
const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);
const UYDU_KODU = `(${uyduTaklidi.toString()})(plan)`;
function sentetik(tz, lat, lon, simdiMs, katman) {
  return L.senaryoKur({ tz, lat, lon, istekMs: simdiMs, senaryoDeger: (param, ms, gun, t) => ({ ...t, cloud_cover: 100, cloud_cover_high: 100,
    cloud_cover_low: katman[param].l, cloud_cover_mid: katman[param].m, precipitation: 0, rain: 0, showers: 0, weather_code: 3, relative_humidity_2m: 60, uv_index: 1, uv_index_clear_sky: 3 }) }).yanitlar;
}
const K = (e, g, i, b = i) => ({ ecmwf_ifs025: e, gfs_seamless: g, icon_seamless: i, best_match: b });

(async () => {
  let s = null;
  try {
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    console.log(`Hedef: ${s.url} · sürüm satırı "${await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`)}"`);
    const simdi = L.yerelToMs('2026-09-26T02:30', TZ);
    const SEN = [
      ['iki-model-orta', K({ l: 0, m: 40 }, { l: 0, m: 40 }, { l: 0, m: 0 }), 'yogun'],
      ['tek-model-orta', K({ l: 0, m: 0 }, { l: 0, m: 40 }, { l: 0, m: 0 }), 'yogun'],
      ['iki-model-alcak', K({ l: 40, m: 0 }, { l: 40, m: 0 }, { l: 0, m: 0 }), 'yogun'],
      /* GPT 1/3 veto sorusu (ölçüldü): tek ECMWF/GFS alçak değeri %21–22 isabetli
       * (v10.7.83, 2899 METAR) → veto ETMEZ; ICON tek başına %50 → teyitli sayılır. */
      ['tek-model-alcak-gfs', K({ l: 0, m: 0 }, { l: 40, m: 0 }, { l: 0, m: 0 }), 'ince'],
      ['tek-model-alcak-icon', K({ l: 0, m: 0 }, { l: 0, m: 0 }, { l: 40, m: 0 }), 'yogun'],
      ['yalniz-yuksek', K({ l: 0, m: 0 }, { l: 0, m: 0 }, { l: 0, m: 0 }), 'ince']
    ];
    let n = 0;
    for (const [ad, katman, beklenen] of SEN) {
      const lat = Number((39.91 + (n++) / 100).toFixed(4)), lon = 32.85;
      const r = await ev(s, sayfaVaka, { lat, lon, simdiMs: simdi, yanitlar: sentetik(TZ, lat, lon, simdi, katman), uyduKodu: UYDU_KODU, saatler: ['02:00', '05:00', '06:00', '07:00', '08:00', '12:00'] });
      await s.ev(`(${L.sayfaGeriAl.toString()})(); 1`);
      const ozet = Object.entries(r.saatler).map(([h, v]) => `${h}${v.gunduz ? 'G' : 'N'}:${v.metin}`).join(' · ');
      console.log(`  B) ${ad.padEnd(16)} ${ozet} · Su An: ${r.hero}`);
      for (const [h, v] of Object.entries(r.saatler)) {
        if (beklenen === 'yogun') dogrula(v.metin !== INCE && v.metin !== 'İnce Bulutlu / Güneşli', `${ad} ${h}: model alcak/orta bulutu varken "${v.metin}"`);
        else dogrula(v.metin === INCE, `${ad} ${h}: yalniz yuksek bulutta "${v.metin}" (beklenen "${INCE}" — gunduz gunes olculmeden "Gunesli" denmez)`);
      }
      if (beklenen === 'yogun') dogrula(r.hero !== INCE && !/İnce Bulutlu/.test(r.hero), `${ad}: Su An "${r.hero}"`);
      else dogrula(r.hero === INCE, `${ad}: Su An "${r.hero}"`);
      if (beklenen === 'ince') {
        const gd = [r.saatler['06:00'], r.saatler['07:00']].filter(Boolean);
        dogrula(gd.length === 2 && gd[0].gunduz !== gd[1].gunduz && gd[0].metin === gd[1].metin, `gun dogumu surekliligi: ${JSON.stringify(gd.map(v => [v.gunduz, v.metin]))}`);
      }
    }
    /* BUG-04: Best Match orta null, alçak %60; Core 3 yalnız yüksek → Şu An ince demez */
    {
      const lat = 39.99, lon = 32.85;
      const y = sentetik(TZ, lat, lon, simdi, K({ l: 0, m: 0 }, { l: 0, m: 0 }, { l: 0, m: 0 }));
      const bm = y['best_match|7'].yerel;
      if (bm.current) { bm.current.cloud_cover_low = 60; bm.current.cloud_cover_mid = null; bm.current.cloud_cover_high = 100; bm.current.cloud_cover = 100; }
      else bm.current = { time: bm.hourly.time[2], interval: 900, cloud_cover: 100, cloud_cover_low: 60, cloud_cover_mid: null, cloud_cover_high: 100, precipitation: 0, rain: 0, showers: 0, snowfall: 0, weather_code: 3 };
      const r = await ev(s, sayfaVaka, { lat, lon, simdiMs: simdi, yanitlar: y, uyduKodu: UYDU_KODU, plan: { bulut: 98 } });
      await s.ev(`(${L.sayfaGeriAl.toString()})(); 1`);
      console.log(`  B) best-match-null-orta  Su An: ${r.hero}`);
      dogrula(r.hero !== INCE, `BUG-04: Best Match alcak %60 (orta null) iken Su An "${r.hero}"`);
    }
    /* C) Marmarakoy 10:05 gerçek vaka */
    {
      const lat = 40.3531, lon = 27.9763, simdiMs = L.yerelToMs('2026-09-26T10:05', TZ);
      const tahmin = {};
      for (const [k, v] of Object.entries(GUNDUZ.yanitlar)) if (k !== 'uydu-radyasyon') tahmin[k] = { yerel: JSON.parse(JSON.stringify(v.yerel)) };
      // Kayıt 11:31'de yapıldı; `current` bloğu o anın değeridir. Vaka anına (10:00) hizalanır.
      for (const v of Object.values(tahmin)) {
        const H = v.yerel.hourly, c = v.yerel.current; const i = H.time.indexOf('2026-09-26T10:00');
        if (c && i >= 0) for (const alan of Object.keys(c)) if (Array.isArray(H[alan])) c[alan] = H[alan][i];
      }
      const rad = GUNDUZ.yanitlar['uydu-radyasyon'].govde;
      // Yanıt timezone=GMT; zaman dizeleri ofsetsiz UTC'dir (Date.parse bunları yerel sanar).
      const utcMs = t => typeof t === 'number' ? t * 1000 : Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(t) ? t : t + 'Z');
      const kes = sonMs => { const g = JSON.parse(JSON.stringify(rad)); const H = g.hourly; const iz = H.time.map((t, i) => [t, i]).filter(([t]) => utcMs(t) <= sonMs).map(([, i]) => i);
        for (const a of Object.keys(H)) H[a] = iz.map(i => H[a][i]); return g; };
      /* Her senaryo TAZE oturumda: aynı konumdaki önceki uydu/radyasyon gözlemi
       * uygulamada önbelleğe alınır ve bir sonrakine sızar (ölçüldü). */
      for (const [ad, sonUtc, bek] of [['DNI 195 (09:40)', '2026-09-26T06:40:00Z', 'Güneşli / Parçalı Bulutlu'], ['DNI 54 (10:00)', '2026-09-26T07:00:00Z', 'yogun']]) {
        const t = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
        let r;
        try {
          r = await ev(t, sayfaVaka, { lat, lon, simdiMs, yanitlar: tahmin, uyduKodu: UYDU_KODU, plan: { bulut: 100, radyasyon: kes(Date.parse(sonUtc)) }, saatler: ['10:00'] });
          const ist = t.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
          dogrula(ist.length === 0, `Marmarakoy ${ad} sayfa istisnalari: ${ist.slice(0, 2).join(' | ')}`);
        } finally { await t.kapat(); }
        console.log(`  C) Marmarakoy 10:05 ${ad.padEnd(16)} Su An: ${r.hero} · dogrudan gunes ${r.gunes} · 10:00 saatlik: ${r.saatler['10:00'] && r.saatler['10:00'].metin} · panel: ${r.panel.slice(0, 70)}`);
        dogrula(!/yağış|yağmur|sağanak|çisele|mikro/i.test(r.hero), `Marmarakoy 10:05 ${ad}: Su An yagis basligi "${r.hero}"`);
        if (bek === 'yogun') dogrula(YOGUN.includes(r.hero) && r.gunes === false, `Marmarakoy 10:05 ${ad}: gunes olculmemisken "${r.hero}" (gunes ${r.gunes})`);
        else dogrula(r.hero === bek && r.gunes === true, `Marmarakoy 10:05 ${ad}: "${r.hero}" beklenen "${bek}" (gunes ${r.gunes})`);
      }
    }
    const ist = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    dogrula(ist.length === 0, `sayfa istisnalari: ${ist.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  try { if (s) await s.kapat(); } catch {}
  if (hatalar.length) {
    console.log(`\nBULUT/YAGIS SINIRLARI: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 25).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nBULUT/YAGIS SINIRLARI: GEÇTİ — ${kontrol}/${kontrol} kontrol (H40B iz + bulut katman + Marmarakoy 10:05)`);
  process.exit(0);
})();
