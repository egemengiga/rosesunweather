/**
 * v10.8.49 — 8–15 GÜNLÜK TAHMİN (CORE 2) ANA KAPISI (gerçek Chromium)
 *
 * Kapsam:
 *  - 1–7 gün Core 3 DOKUNULMAZ: 8–15 kartı yüklenmeden önce ve sonra haftalık,
 *    saatlik ve özet DOM'u birebir aynı.
 *  - v79: görünür 15 günlük grafik, kapalı uzun vade kartından bağımsız Core 2'yi
 *    yükler. ECMWF 15 + GFS 16 gün = toplam 2 istek; kartı açmak bunları tekrarlamaz.
 *    Grafik bulunmayan eski kaynakta kapalı kart için 0 istek sözleşmesi korunur.
 *  - Core 2 ağırlığı: ECMWF:GFS = Core 3 genel profilindeki göreli oran (40:20).
 *    Saatlik Core 2 değeri her saatte bağımsız ağırlıklı ortalamayla aynı.
 *  - 7→8 sınırı: 1. uzun vade kartı = 7. günün ertesi takvim günü, 8 kart, boşluk/tekrar yok.
 *  - Temkin: tek modelin yağışı yağmur ikonu yapmaz; gök gürültüsü ikonu iki model ister.
 *  - Model uyumu: deterministik formül (birim vektörler + senaryo günleri).
 *  - Yedek: yalnız GFS, yalnız ECMWF, ikisi de yok (hata + tekrar dene), askıda istek
 *    (zaman aşımı). 15. günde ECMWF eksikse o gün uydurulmaz, GFS'e düşer.
 *  - Metin: NaN / undefined / Invalid Date / null° / "-- mm" / "--°C" yok.
 *  - Service worker: önbellek adı, kayıt sorgusu ve başlık depodaki kanonik
 *    sürümle tutarlı (v10.8.50'den beri sürüm sabit yazılmaz).
 *
 * KULLANIM:
 *   node tests/long-range-v10.8.49.test.cjs
 *   GH_HEDEF=https://test.rosesunweather.com/ node tests/long-range-v10.8.49.test.cjs
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };
const yakin = (a, b, tol = 0.051) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const W = { e: 2 / 3, g: 1 / 3 };

// The feature minimum is semantic: patch 100 and minor 9 remain newer than 10.8.49.
function ozellikSurumuYeterli(surum) {
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(surum);
  if (!m) return false;
  const v = m.slice(1).map(Number), enAz = [10, 8, 49];
  if (!v.every(Number.isSafeInteger)) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== enAz[i]) return v[i] > enAz[i];
  return true;
}
for (const [surum, beklenen] of [
  ['v10.8.48', false], ['v10.7.999', false], ['v9.99.999', false],
  ['v10.8.49', true], ['v10.8.50', true], ['v10.8.100', true],
  ['v10.9.00', true], ['v10.9.18', true], ['v11.0.0', true],
  ['', false], ['v10.9.18-extra', false], ['10.9.18', false]
]) dogrula(ozellikSurumuYeterli(surum) === beklenen, `surum siniri ${surum}: ${beklenen}`);


/* Senaryo günleri (8–15). Her gün bir kuralı sınar. */
const TZ = 'Europe/Istanbul', LAT = 40.3611, LON = 27.9811;
const SIMDI = L.yerelToMs('2026-09-25T10:00', TZ);
function istanbulSenaryo(param, ms, gun, t) {
  const e = param === 'ecmwf_ifs', g = param === 'gfs_seamless';
  const saat = L.parcala(ms, TZ).hour;
  const v = { ...t };
  if (e) { v.uv_index = null; v.uv_index_clear_sky = null; v.visibility = null; }
  const yagmur = (mm, kod, bulut = 90) => { v.precipitation = mm; v.rain = mm; v.weather_code = kod; v.cloud_cover = bulut; v.cloud_cover_low = 80; v.cloud_cover_mid = 70; v.precipitation_probability = 80; };
  if (gun === 9 && saat >= 11 && saat <= 14) yagmur(1.2, 63);
  if (gun === 10 && e && saat >= 11 && saat <= 14) yagmur(1.5, 63);
  if (gun === 11 && saat >= 14 && saat <= 16) yagmur(2.0, 95, 95);
  if (gun === 12 && saat >= 14 && saat <= 16) yagmur(2.0, g ? 95 : 63, 95);
  if (gun === 13 && g) { v.temperature_2m = L.r1(t.temperature_2m + 3); v.apparent_temperature = L.r1(t.apparent_temperature + 3); }
  if (gun === 14 && g) { v.cloud_cover = 90; v.cloud_cover_low = 85; v.cloud_cover_mid = 80; v.weather_code = 3; }
  if (gun === 15 && e && saat >= 21) return null;           // ECMWF ufku 15. günün son saatlerini kapsamıyor
  if (param === 'best_match' || param === 'icon_seamless') return v;
  return v;
}

/* ── Sayfa içi işlemler ── */
async function sayfaYukle(fx) {
  sayfaSahteSaat(fx.simdiMs);
  sayfaSaglayici(fx);
  try { localStorage.setItem('gh_long_range_open_v1', fx.acik ? 'true' : 'false'); } catch (e) {}
  if (typeof updateLongRangeToggleUI === 'function') updateLongRangeToggleUI(!!fx.acik);
  window.__ghCore3Cizim = null;
  const hedef = document.getElementById('dailyForecast');
  const gozlemci = new MutationObserver(() => { if (!window.__ghCore3Cizim && hedef.children.length) window.__ghCore3Cizim = Date.now(); });
  gozlemci.observe(hedef, { childList: true });
  const anahtar = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  await getWeather(fx.lat, fx.lon, fx.ad, { selectionMode: 'manual' });
  for (let i = 0; i < 300 && hasActiveWeatherRequestForCoord(anahtar); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 600));
  gozlemci.disconnect();
  return { core3: window.__ghCore3Cizim, tz: activeLocationTimeZone, koord: locationCoordKey(lastWeatherRenderSnapshot.cache.lat, lastWeatherRenderSnapshot.cache.lon) };
}
function sayfaLrOku() {
  const t = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
  const blok = document.getElementById('longRangeBlock');
  const icerik = document.getElementById('longRangeForecast');
  const tus = document.getElementById('longRangeToggle');
  const kartlar = [...document.querySelectorAll('#longRangeForecast [data-lr-gun]')].map(k => ({
    gun: k.dataset.lrGun, sira: Number(k.dataset.lrSira), modeller: k.dataset.lrModeller || '', uyum: k.dataset.lrUyum || '',
    durum: k.dataset.lrDurum || '', ad: t(k.querySelector('[data-lr-ad]')), tarih: t(k.querySelector('[data-lr-tarih]')),
    minmax: t(k.querySelector('[data-lr-minmax]')), yagis: t(k.querySelector('[data-lr-yagis]')),
    uyumMetni: t(k.querySelector('[data-lr-uyum-metin]')), ozet: t(k.querySelector('[data-lr-ozet]')),
    ozetIkon: [...((k.querySelector('[data-lr-ozet] i.bi') || {}).classList || [])].find(c => c.startsWith('bi-')) || null,
    dilim: [...k.querySelectorAll('.weather-segment-card')].map(x => ({ ad: t(x.querySelector('p')), ikon: [...((x.querySelector('i.bi') || {}).classList || [])].find(c => c.startsWith('bi-')) || null })),
    metin: t(k)
  }));
  return {
    var: !!blok, gorunur: !!blok && !blok.closest('.hidden'), acik: !!icerik && !icerik.classList.contains('hidden'),
    durum: t(document.getElementById('longRangeStatus')), baslik: t(document.getElementById('longRangeTitle')),
    altBaslik: t(document.getElementById('longRangeSubtitle')), tusMetni: t(document.getElementById('longRangeToggleText')),
    ariaExpanded: tus && tus.getAttribute('aria-expanded'), ariaLabel: tus && tus.getAttribute('aria-label'),
    tekrarTusu: !!document.querySelector('#longRangeStatus button'), kartlar, blokMetni: t(blok)
  };
}
function sayfaCore3Dom() {
  const h = id => (document.getElementById(id) || {}).innerHTML || '';
  return { gunluk: h('dailyForecast'), saatlik: h('hourlyForecast'), ozet: h('weeklyForecastSummary'),
    gunler: (lastWeatherRenderSnapshot.cache.activeData.daily.time || []).slice(0, 7) };
}
async function sayfaAcVeBekle(azamiMs) {
  if (localStorage.getItem('gh_long_range_open_v1') !== 'true') toggleLongRangeForecast();
  const t0 = Date.now();
  for (let i = 0; i < azamiMs / 100; i++) {
    const d = uzunVadeVerisi();
    if (d && ['hazir','kismi','hata'].includes(d.durum) && document.querySelector('#longRangeForecast [data-lr-gun], #longRangeStatus button')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  return Date.now() - t0;
}
const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);

function beklenenGunluk(sc, gun, modeller) {
  const saatler = L.yerelGunSaatleri(gun, TZ);
  const ozet = p => {
    const d = sc.kaynak[p === 'e' ? 'ecmwf_ifs|15' : 'gfs_seamless|16'];
    const v = saatler.map(ms => d(ms));
    if (v.some(x => !x || x.temperature_2m == null)) return null;
    return { max: Math.max(...v.map(x => x.temperature_2m)), min: Math.min(...v.map(x => x.temperature_2m)) };
  };
  const e = modeller.includes('ecmwf') ? ozet('e') : null, g = modeller.includes('gfs') ? ozet('g') : null;
  if (e && g) return { max: W.e * e.max + W.g * g.max, min: W.e * e.min + W.g * g.min };
  return e || g;
}

(async () => {
  let s = null;
  const kapat = async kod => { try { if (s) { await s.ev(`(${L.sayfaGeriAl.toString()})()`).catch(() => {}); await s.kapat(); } } catch {} process.exit(kod); };
  process.on('SIGINT', () => kapat(130)); process.on('SIGTERM', () => kapat(143));
  try {
    const sc = L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI, senaryoDeger: istanbulSenaryo });
    const fxTemel = { lat: LAT, lon: LON, ad: 'LR-Istanbul', simdiMs: SIMDI, yanitlar: sc.yanitlar };

    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    const surum = await s.ev(`(document.getElementById('ghVersionLine')||{}).textContent.trim()`);
    console.log(`Hedef: ${s.url} · sürüm satırı "${surum}"`);
    /* v10.8.50: beklenen sürüm sabit yazılmaz, depodaki kanonik sürüm satırından
     * okunur (bu test 8–15 özelliğini sınar; sürüm tutarlılığı her sürümde aranır). */
    const KAYNAK_HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const BEKLENEN_SURUM = process.env.GH_BEKLENEN_SURUM || (KAYNAK_HTML.match(/id="ghVersionLine"[^>]*>(v\d+\.\d+\.\d+)</) || [])[1] || '';
    const surumNokta = BEKLENEN_SURUM.replace(/^v/, '').replace(/\./g, '\\.');
    const surumTire = BEKLENEN_SURUM.replace(/\./g, '-');
    dogrula(ozellikSurumuYeterli(BEKLENEN_SURUM), `kanonik surum okunamadi / 8-15 ozelliginden eski: ${BEKLENEN_SURUM}`);
    dogrula(surum === BEKLENEN_SURUM, `surum satiri ${surum} beklenen ${BEKLENEN_SURUM}`);
    await bekle(2500);

    /* 0) Service worker ve sürüm noktaları */
    const oku = async ad => HEDEF === 'yerel' ? fs.readFileSync(path.join(__dirname, '..', ad), 'utf8') : (await (await fetch(new URL(ad, HEDEF), { cache: 'no-store' })).text());
    const sw = await oku('service-worker.js');
    const html = await oku('index.html');
    const cache = (sw.match(/const CACHE_NAME = "([^"]+)"/) || [])[1] || '';
    dogrula(new RegExp(`^gercek-hava-${surumTire}(-[0-9a-f]{7,})?$`).test(cache), `SW CACHE_NAME ${cache} beklenen gercek-hava-${surumTire}`);
    // TEST paketi ?v=X.Y.Z değerini build SHA'sıyla damgalar (scripts/test-paketi-damgala.py): ?v=X.Y.Z-<sha>
    dogrula(new RegExp(`service-worker\\.js\\?v=${surumNokta}(-[0-9a-f]{7,})?["&]`).test(html), `index SW kaydi ?v=${BEKLENEN_SURUM.replace(/^v/, '')} degil`);
    dogrula(new RegExp(`<title>[^<]*${BEKLENEN_SURUM.replace(/\./g, '\\.')}<|RoseSun Weather TEST`).test(html), `title ${BEKLENEN_SURUM} degil`);

    /* 1) Ağırlık yapılandırması */
    const agirlik = await s.ev(`JSON.stringify({ lr: LONG_RANGE_CORE2_WEIGHTS, genel: ensembleWeights.long, norm: uzunVadeAgirliklari() })`).then(JSON.parse);
    dogrula(agirlik.lr.ecmwf / agirlik.lr.gfs === agirlik.genel.ecmwf / agirlik.genel.gfs, `Core2 orani Core3 genel ECMWF:GFS oranindan farkli ${JSON.stringify(agirlik)}`);
    dogrula(yakin(agirlik.norm.ecmwf, 2 / 3, 1e-9) && yakin(agirlik.norm.gfs, 1 / 3, 1e-9) && !('icon' in agirlik.norm), `normalize agirlik ${JSON.stringify(agirlik.norm)}`);

    /* 2) Model uyumu formülü (birim) */
    const uyumVakalari = [
      ['ayni', { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 20, sinif: 'acik', ruzgarMax: 15 }, { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 20, sinif: 'acik', ruzgarMax: 15 }, 'yuksek'],
      ['2 derece', { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 40, sinif: 'parcali', ruzgarMax: 15 }, { tmax: 22, tmin: 11, yagis: 0, gunduzBulut: 45, sinif: 'parcali', ruzgarMax: 18 }, 'yuksek'],
      ['3 derece', { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 40, sinif: 'parcali', ruzgarMax: 15 }, { tmax: 23, tmin: 10, yagis: 0, gunduzBulut: 40, sinif: 'parcali', ruzgarMax: 15 }, 'orta'],
      ['yagis/kuru', { tmax: 20, tmin: 10, yagis: 6, gunduzBulut: 90, sinif: 'yagmur', ruzgarMax: 15 }, { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 85, sinif: 'kapali', ruzgarMax: 15 }, 'dusuk'],
      ['acik/kapali', { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 10, sinif: 'acik', ruzgarMax: 15 }, { tmax: 20, tmin: 10, yagis: 0, gunduzBulut: 90, sinif: 'kapali', ruzgarMax: 15 }, 'dusuk'],
      ['cok alan', { tmax: 20, tmin: 10, yagis: 3, gunduzBulut: 60, sinif: 'yagmur', ruzgarMax: 15 }, { tmax: 25, tmin: 14, yagis: 14, gunduzBulut: 95, sinif: 'gok', ruzgarMax: 40 }, 'dusuk'],
      ['iz yagis', { tmax: 20, tmin: 10, yagis: 1.2, gunduzBulut: 60, sinif: 'yagmur', ruzgarMax: 15 }, { tmax: 20, tmin: 10, yagis: 0.2, gunduzBulut: 60, sinif: 'parcali', ruzgarMax: 15 }, 'orta']
    ];
    for (const [ad, a, b, bek] of uyumVakalari) {
      const r = await s.ev(`JSON.stringify(uzunVadeModelUyumu(${JSON.stringify(a)}, ${JSON.stringify(b)}))`).then(JSON.parse);
      dogrula(r && r.seviye === bek, `model uyumu "${ad}": ${r && r.seviye} (puan ${r && r.puan}; ${r && (r.nedenler || []).join(',')}) beklenen ${bek}`);
      const ters = await s.ev(`uzunVadeModelUyumu(${JSON.stringify(b)}, ${JSON.stringify(a)}).seviye`);
      dogrula(ters === bek, `model uyumu "${ad}" simetrik degil (${ters})`);
    }

    /* 3) Core 3 önce çizilir; v79 grafiği aynı uzun vade önbelleğini kullanır. */
    const y1 = await ev(s, sayfaYukle, { ...fxTemel, acik: false });
    const istek0 = await s.ev(`JSON.stringify(window.__ghIstekler.filter(x => x.gun >= 15))`).then(JSON.parse);
    dogrula(y1.koord === `${LAT.toFixed(4)}_${LON.toFixed(4)}` && y1.tz === TZ, `Core3 yuklenmedi ${JSON.stringify(y1)}`);
    const grafik = await s.ev(`(async () => {
      const el = document.getElementById('weatherChart79');
      const visible = !!el && !el.classList.contains('hidden');
      if (visible) for (let i=0; i<40 && collectChartDays79().length!==15; i++) await new Promise(r=>setTimeout(r,100));
      return {visible, days:visible ? collectChartDays79().length : 0};
    })()`);
    dogrula(istek0.length === (grafik.visible ? 2 : 0),
      `kapali kart / grafik ${JSON.stringify(grafik)}: ${istek0.length} uzun vade istegi`);
    if (grafik.visible) {
      dogrula(grafik.days === 15 && istek0.every(x => x.zaman >= y1.core3),
        `15 gunluk grafik Core3'u bekletmeden yuklenmeli: ${JSON.stringify({grafik, core3:y1.core3, istekler:istek0})}`);
    }
    const lr0 = await s.ev(`(${sayfaLrOku.toString()})()`);
    dogrula(lr0.var && lr0.gorunur && !lr0.acik && lr0.ariaExpanded === 'false', `kapali kart durumu ${JSON.stringify({ var: lr0.var, gorunur: lr0.gorunur, acik: lr0.acik, aria: lr0.ariaExpanded })}`);
    dogrula(lr0.baslik === '8–15 Günlük Tahmin' && lr0.altBaslik === 'Uzun vadeli ECMWF + GFS görünümü', `baslik "${lr0.baslik}" / "${lr0.altBaslik}"`);
    const core3Once = await s.ev(`(${sayfaCore3Dom.toString()})()`);

    /* 4) Kartı aç: 2 istek, 8 gün, sınır, değerler, ikonlar, uyum */
    const sure = await s.ev(`(${sayfaAcVeBekle.toString()})(20000)`);
    const lr = await s.ev(`(${sayfaLrOku.toString()})()`);
    const istek1 = await s.ev(`JSON.stringify(window.__ghIstekler.filter(x => x.gun >= 15))`).then(JSON.parse);
    dogrula(istek1.length === 2 && istek1.some(x => x.param === 'ecmwf_ifs' && x.gun === 15 && !x.utc) && istek1.some(x => x.param === 'gfs_seamless' && x.gun === 16 && !x.utc),
      `acilista uzun vade istekleri ${JSON.stringify(istek1.map(x => x.param + '|' + x.gun + (x.utc ? '|utc' : '')))}`);
    dogrula(lr.acik && lr.ariaExpanded === 'true' && lr.kartlar.length === 8, `acik kart ${lr.kartlar.length} gun, aria ${lr.ariaExpanded}, sure ${sure} ms, durum "${lr.durum}"`);
    const d7 = core3Once.gunler[6];
    lr.kartlar.forEach((k, i) => {
      const g = L.gunEkle(d7, i + 1);
      dogrula(k.gun === g && k.sira === i + 8, `kart ${i}: ${k.gun}/${k.sira} beklenen ${g}/${i + 8}`);
      dogrula(k.ad && k.ad.toLocaleLowerCase('tr') === L.haftaGunu(g, 'tr').toLocaleLowerCase('tr'), `${g} gun adi "${k.ad}" beklenen ${L.haftaGunu(g, 'tr')}`);
      const [dd, mm] = (k.tarih || '').match(/\d+/g) || [];
      dogrula(+dd === +g.slice(8) && +mm === +g.slice(5, 7), `${g} tarih metni "${k.tarih}"`);
      dogrula(!/NaN|undefined|Invalid Date|null°|-- ?mm|--°C|--\/100/.test(k.metin), `${g} kart metninde bozuk deger: ${k.metin.slice(0, 160)}`);
      dogrula(k.dilim.length === 4 && k.dilim.every(x => x.ikon), `${g} dort dilim/ikon (${k.dilim.length})`);
    });
    dogrula(new Set(lr.kartlar.map(k => k.gun)).size === 8 && !lr.kartlar.some(k => core3Once.gunler.includes(k.gun)), '8-15 kartlari 1-7 ile cakisiyor veya tekrar ediyor');

    // Core 2 saatlik: bağımsız ağırlıklı ortalama (ECMWF 2/3, GFS 1/3; eksik model varsa kalan tek model)
    const veri = await s.ev(`JSON.stringify(uzunVadeVerisi())`).then(JSON.parse);
    dogrula(veri && veri.durum === 'kismi' && veri.tani.modeller.length === 2, `uzunVadeVerisi durum ${veri && veri.durum}`);
    const h = veri.veri.data.hourly;
    let saatKontrol = 0, saatHata = 0;
    h.time.forEach((t, i) => {
      const ms = Date.parse(t);
      const gun = L.parcala(ms, TZ).gun;
      const sira = lr.kartlar.findIndex(k => k.gun === gun);
      if (sira < 0) return;
      const gm = veri.veri.gunler.find(x => x.gun === gun);
      const e = gm.modeller.includes('ecmwf') ? sc.kaynak['ecmwf_ifs|15'](ms) : null;
      const g = gm.modeller.includes('gfs') ? sc.kaynak['gfs_seamless|16'](ms) : null;
      for (const alan of ['temperature_2m', 'cloud_cover', 'cloud_cover_low', 'wind_speed_10m', 'relative_humidity_2m', 'precipitation']) {
        const ag = [[e, W.e], [g, W.g]].filter(([x]) => x && x[alan] != null);
        const top = ag.reduce((a, [, w]) => a + w, 0);
        const bek = ag.reduce((a, [x, w]) => a + x[alan] * w, 0) / top;
        saatKontrol++;
        if (!yakin(h[alan][i], bek, 1e-6)) { saatHata++; if (saatHata < 4) hatalar.push(`Core2 saatlik ${alan} ${t}: ${h[alan][i]} beklenen ${bek}`); }
      }
    });
    kontrol += 1; if (saatHata) hatalar.push(`Core2 saatlik: ${saatHata}/${saatKontrol} deger bagimsiz ortalamadan farkli`);
    dogrula(saatKontrol > 1000, `Core2 saatlik kontrol sayisi az (${saatKontrol})`);

    // Günlük min/maks: gerçek yerel günün saatlerinden model başına, sonra ağırlıklı
    for (const k of lr.kartlar) {
      const gm = veri.veri.gunler.find(x => x.gun === k.gun);
      const bek = beklenenGunluk(sc, k.gun, gm.modeller);
      const sayi = (k.minmax || '').match(/-?\d+(?:\.\d+)?/g) || [];
      dogrula(bek && sayi.length === 2 && yakin(+sayi[0], bek.min) && yakin(+sayi[1], bek.max), `${k.gun} min/maks "${k.minmax}" beklenen ${bek && bek.min.toFixed(2)}/${bek && bek.max.toFixed(2)}`);
    }

    // Senaryo günleri
    const kart = n => lr.kartlar.find(k => k.sira === n) || { dilim: [], modeller: '', uyum: '' };
    const yagmurIkon = i => /rain|drizzle/.test(i || '');
    const firtinaIkon = i => /lightning/.test(i || '');
    dogrula(kart(8).uyum === 'yuksek' && kart(8).modeller === 'ecmwf,gfs', `gun 8 uyum ${kart(8).uyum} modeller ${kart(8).modeller}`);
    dogrula(kart(9).dilim.some(x => yagmurIkon(x.ikon)) && kart(9).uyum === 'yuksek', `gun 9 (iki model yagmur): ikonlar ${kart(9).dilim.map(x => x.ikon)} uyum ${kart(9).uyum}`);
    dogrula(!kart(10).dilim.some(x => yagmurIkon(x.ikon) || firtinaIkon(x.ikon)) && kart(10).uyum === 'dusuk', `gun 10 (tek model yagmur) ikonlar ${kart(10).dilim.map(x => x.ikon)} uyum ${kart(10).uyum}`);
    dogrula(kart(11).dilim.some(x => firtinaIkon(x.ikon)) && kart(11).uyum === 'yuksek', `gun 11 (iki model firtina) ikonlar ${kart(11).dilim.map(x => x.ikon)} uyum ${kart(11).uyum}`);
    dogrula(!kart(12).dilim.some(x => firtinaIkon(x.ikon)) && kart(12).dilim.some(x => yagmurIkon(x.ikon)) && kart(12).uyum === 'orta', `gun 12 (tek model firtina) ikonlar ${kart(12).dilim.map(x => x.ikon)} uyum ${kart(12).uyum}`);
    dogrula(kart(13).uyum === 'orta', `gun 13 (3 derece fark) uyum ${kart(13).uyum}`);
    dogrula(kart(14).uyum === 'dusuk', `gun 14 (acik/kapali) uyum ${kart(14).uyum}`);
    dogrula(kart(15).modeller === 'gfs' && kart(15).uyum === 'tek' && /Tek model \(GFS\)/.test(kart(15).metin), `gun 15 (ECMWF eksik) modeller ${kart(15).modeller} uyum ${kart(15).uyum}`);
    dogrula(/Model Uyumu: Yüksek/.test(kart(8).uyumMetni || '') && /Model Uyumu: Orta/.test(kart(13).uyumMetni || '') && /Model Uyumu: Düşük/.test(kart(14).uyumMetni || ''), 'uyum metinleri');
    dogrula(lr.kartlar.every(k => k.ozetIkon && k.ozet), 'her gun icin ozet ikon ve aciklama');

    /* 5) 1–7 değişmedi */
    const core3Sonra = await s.ev(`(${sayfaCore3Dom.toString()})()`);
    dogrula(core3Sonra.gunluk === core3Once.gunluk && core3Sonra.saatlik === core3Once.saatlik && core3Sonra.ozet === core3Once.ozet, '8-15 yuklenince 1-7 / saatlik / ozet DOM degisti');

    /* 6) Önbellek: kapa-aç ve dil değişimi yeni istek atmaz */
    await s.ev(`toggleLongRangeForecast(); toggleLongRangeForecast(); applyLanguage('de'); applyLanguage('tr'); 1`);
    await bekle(800);
    const istek2 = await s.ev(`window.__ghIstekler.filter(x => x.gun >= 15).length`);
    dogrula(istek2 === 2, `kapa-ac/dil degisimi sonrasi uzun vade istek sayisi ${istek2} (2 olmali)`);
    const lr2 = await s.ev(`(${sayfaLrOku.toString()})()`);
    dogrula(lr2.acik && lr2.kartlar.length === 8, 'dil degisimi sonrasi kart acik ve 8 gun kalmali');

    /* 7) Kalıcı açık durum: Core 3 çizildikten SONRA arka planda yüklenir */
    await s.ev(`window.__ghIstekler.length = 0; uzunVadeOnbellegiTemizle(); 1`);
    const y2 = await ev(s, sayfaYukle, { ...fxTemel, acik: true });
    await s.ev(`(${sayfaAcVeBekle.toString()})(20000)`);
    const istek3 = await s.ev(`JSON.stringify(window.__ghIstekler)`).then(JSON.parse);
    const lrIlk = istek3.find(x => x.gun >= 15);
    dogrula(!!lrIlk && y2.core3 && lrIlk.zaman >= y2.core3, `kalici acik: uzun vade istegi Core3 cizimden once (${lrIlk && lrIlk.zaman} < ${y2.core3})`);

    /* 8) Yedekler */
    const yedek = async (ad, mod, bekleyis = 20000) => {
      // Close before clearing: an idle load queued by the previous open
      // scenario must not repopulate the cache with its old provider plan.
      await s.ev(`setLongRangeState(false); updateLongRangeToggleUI(false); window.__ghIstekler.length = 0; uzunVadeOnbellegiTemizle(); 1`);
      await ev(s, sayfaYukle, { ...fxTemel, acik: false, mod });
      const once = await s.ev(`(${sayfaCore3Dom.toString()})()`);
      await s.ev(`(${sayfaAcVeBekle.toString()})(${bekleyis})`);
      const r = await s.ev(`(${sayfaLrOku.toString()})()`);
      const sonra = await s.ev(`(${sayfaCore3Dom.toString()})()`);
      dogrula(once.gunluk === sonra.gunluk && once.saatlik === sonra.saatlik, `${ad}: 1-7 DOM degisti`);
      dogrula(!/NaN|undefined|Invalid Date|null°|-- ?mm|--°C/.test(r.blokMetni || ''), `${ad}: bozuk metin ${String(r.blokMetni).slice(0, 160)}`);
      return r;
    };
    const sadeceGfs = await yedek('sadece GFS', { 'ecmwf_ifs|15': '500' });
    dogrula(sadeceGfs.kartlar.length === 8 && sadeceGfs.kartlar.every(k => k.modeller === 'gfs' && k.uyum === 'tek' && /Tek model \(GFS\)/.test(k.metin)), `sadece GFS: ${sadeceGfs.kartlar.map(k => k.modeller + '/' + k.uyum)}`);
    const sadeceEcmwf = await yedek('sadece ECMWF', { 'gfs_seamless|16': '500' });
    dogrula(sadeceEcmwf.kartlar.length === 8 && sadeceEcmwf.kartlar.slice(0, 7).every(k => k.modeller === 'ecmwf' && k.uyum === 'tek'), `sadece ECMWF: ${sadeceEcmwf.kartlar.map(k => k.modeller + '/' + k.uyum + '/' + k.durum)}`);
    const son = sadeceEcmwf.kartlar[7] || {};
    dogrula(son.durum === 'veri-yok' && /Bu gün için model verisi yok\./.test(son.metin || ''), `sadece ECMWF: 15. gun (ECMWF eksik, GFS yok) uydurulmamali: ${son.durum} "${(son.metin || '').slice(0, 80)}"`);
    const hicbiri = await yedek('ikisi de yok', { 'ecmwf_ifs|15': '500', 'gfs_seamless|16': '500' });
    dogrula(hicbiri.kartlar.length === 0 && /8–15 günlük veriler şu an alınamadı\./.test(hicbiri.durum || '') && hicbiri.tekrarTusu, `ikisi de yok: kart ${hicbiri.kartlar.length}, durum "${hicbiri.durum}", tekrar tusu ${hicbiri.tekrarTusu}`);
    // Tekrar dene: sağlayıcı düzelince çizilir
    // User retries respect the 5s backoff; wait for its scheduled request.
    await s.ev(`window.__ghMod = {}; document.querySelector('#longRangeStatus button').click(); 1`);
    await bekle(5200);
    await s.ev(`(${sayfaAcVeBekle.toString()})(20000)`);
    const tekrar = await s.ev(`(${sayfaLrOku.toString()})()`);
    dogrula(tekrar.kartlar.length === 8 && !tekrar.tekrarTusu, `tekrar dene sonrasi ${tekrar.kartlar.length} kart`);
    const askida = await yedek('askida istek', { 'ecmwf_ifs|15': 'asili', 'gfs_seamless|16': 'asili' }, 40000);
    dogrula(/8–15 günlük veriler şu an alınamadı\./.test(askida.durum || '') && askida.tekrarTusu, `askida istek: sonsuz bekleme yok olmali, durum "${askida.durum}"`);

    const sayfaHatalari = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    dogrula(sayfaHatalari.length === 0, `sayfa istisnalari: ${sayfaHatalari.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  if (hatalar.length) {
    console.log(`\nUZUN VADE KAPISI: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 40).forEach(h => console.log('  ✗ ' + h));
    return kapat(1);
  }
  console.log(`\nUZUN VADE KAPISI: GEÇTİ — ${kontrol}/${kontrol} kontrol`);
  return kapat(0);
})();
