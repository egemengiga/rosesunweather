/**
 * v10.8.49 — 8–15 GÜNLÜK KART: TR / EN / DE (gerçek Chromium)
 *
 *  - Sözlük: UZUN_VADE_METINLERI içindeki her TR kaynak metnin EN ve DE karşılığı
 *    var, karşılıklar kaynaktan farklı ve TR'ye özgü harf (ı İ ş Ş ğ Ğ) taşımıyor.
 *  - Dil değişimi sayfa yenilemeden: kart anında yeni dile döner, açık/kapalı
 *    durumu ve konum korunur, yeni uzun vade isteği atılmaz.
 *  - Performans (eşli ölçüm, aynı sayfa/veri): kart AÇIKKEN dil değişimi, kart
 *    KAPALIYKEN olandan (v10.8.48 davranışı) en çok 250 ms uzun sürer. Süre sayfa
 *    içinde ölçülür: applyLanguage + çeviri gözlemcisinin mikro görevleri.
 *    Mutlak eşik kullanılmaz: 2 çekirdekli sunucuda v10.8.48 de 2,8–3,0 sn ölçüldü.
 *    Uzun vade kabı çeviri taramasına üç kez girdiğinde fark ≈850 ms idi (FAIL).
 *    v10.8.50: ölçüm DÖNÜŞÜMLÜ yapılır — 6 turun her birinde açık ve kapalı durum
 *    aynı TR→EN/DE geçişiyle art arda ölçülür (sıra turdan tura değişir) ve EŞLİ
 *    farkların medyanı sınanır. Önceki yöntem önce 4 açık sonra 4 kapalı örnek
 *    alıyordu; yük dalgalanması tek tarafa binince aynı kod 186 ms ile 694 ms
 *    arasında oynuyordu. Eşik değişmedi (250 ms).
 *  - Sızıntı: EN ve DE'de kart metni + aria-label + title içinde Türkçe kelime/harf
 *    yok; DE'de İngilizce kelime yok.
 *  - Yükleniyor / hata / veri yok / tek model / uyum metinleri üç dilde.
 *  - Tarih ve gün adı etkin yerel ayara ve konumun IANA dilimine göre.
 *
 * KULLANIM: node tests/long-range-i18n-v10.8.49.test.cjs  (GH_HEDEF=<url> ile yayımlanmış ortam)
 */
'use strict';
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

const TZ = 'Europe/Istanbul', LAT = 40.3621, LON = 27.9821;
const SIMDI = L.yerelToMs('2026-09-25T10:00', TZ);
function senaryo(param, ms, gun, t) {
  const v = { ...t };
  const saat = L.parcala(ms, TZ).hour;
  if (param === 'ecmwf_ifs') { v.uv_index = null; v.uv_index_clear_sky = null; v.visibility = null; }
  if (gun === 10 && param === 'ecmwf_ifs' && saat >= 11 && saat <= 14) { v.precipitation = 1.5; v.weather_code = 63; v.cloud_cover = 90; }
  if (gun === 13 && param === 'gfs_seamless') v.temperature_2m = L.r1(t.temperature_2m + 3);
  if (gun === 15 && param === 'ecmwf_ifs' && saat >= 21) return null;
  return v;
}

const BEKLENEN = {
  en: { baslik: '8–15 Day Forecast', alt: 'Long-range ECMWF + GFS outlook', ac: 'Show 8–15 day details', kapa: 'Hide 8–15 day details',
    yuksek: 'Model Agreement: High', orta: 'Model Agreement: Medium', dusuk: 'Model Agreement: Low', tek: 'Single model (GFS)',
    hata: '8–15 day data could not be loaded right now.', tekrar: 'Try again', yukleniyor: 'Loading 8–15 day data…', yok: 'No model data for this day.' },
  de: { baslik: '8–15-Tage-Vorhersage', alt: 'Langfristiger ECMWF- + GFS-Ausblick', ac: '8–15-Tage-Details anzeigen', kapa: '8–15-Tage-Details ausblenden',
    yuksek: 'Modellübereinstimmung: Hoch', orta: 'Modellübereinstimmung: Mittel', dusuk: 'Modellübereinstimmung: Niedrig', tek: 'Einzelmodell (GFS)',
    hata: '8–15-Tage-Daten konnten gerade nicht geladen werden.', tekrar: 'Erneut versuchen', yukleniyor: '8–15-Tage-Daten werden geladen…', yok: 'Für diesen Tag liegen keine Modelldaten vor.' },
  tr: { baslik: '8–15 Günlük Tahmin', alt: 'Uzun vadeli ECMWF + GFS görünümü', ac: '8–15 günlük ayrıntıları göster', kapa: '8–15 günlük ayrıntıları gizle',
    yuksek: 'Model Uyumu: Yüksek', orta: 'Model Uyumu: Orta', dusuk: 'Model Uyumu: Düşük', tek: 'Tek model (GFS)',
    hata: '8–15 günlük veriler şu an alınamadı.', tekrar: 'Tekrar dene', yukleniyor: '8–15 günlük veriler yükleniyor…', yok: 'Bu gün için model verisi yok.' }
};
const TR_KELIME = /\b(gün|günlük|Günlük|Tahmin|Uyumu|Yüksek|Orta|Düşük|Tek model|Sabah|Öğlen|Akşam|Gece|Yağış|Rüzgâr|Ani|His|Nem|yükleniyor|alınamadı|verisi|Bugün|ayrıntıları|görünümü|vadeli|Tekrar dene)\b/u;
const TR_HARF = /[ıİşŞğĞ]/;
const EN_KELIME = /\b(Forecast|Model Agreement|High|Medium|Low|Single model|Loading|could not|Show|Hide|details|No model data|Try again|Morning|Noon|Evening|Night|Precipitation|Feels|Humidity|Gusts|Rain risk|Peak UV|outlook|Long-range)\b/u;

function sayfaMetinleri() {
  const blok = document.getElementById('longRangeBlock');
  const metin = [];
  const w = document.createTreeWalker(blok, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const v = w.currentNode.nodeValue.trim(); if (v) metin.push(v); }
  const nitelik = [...blok.querySelectorAll('[aria-label],[title]')].flatMap(e => [e.getAttribute('aria-label'), e.getAttribute('title')]).filter(Boolean);
  const kartlar = [...document.querySelectorAll('#longRangeForecast [data-lr-gun]')].map(k => ({
    gun: k.dataset.lrGun, ad: (k.querySelector('[data-lr-ad]') || {}).textContent?.trim(), tarih: (k.querySelector('[data-lr-tarih]') || {}).textContent?.trim(),
    uyum: (k.querySelector('[data-lr-uyum-metin]') || {}).textContent?.trim(), durum: k.dataset.lrDurum, dilim: [...k.querySelectorAll('.weather-segment-card > p:first-child')].map(p => p.textContent.trim())
  }));
  const beklenenTarih = kartlar.map(k => {
    const [y, m, d] = k.gun.split('-').map(Number);
    const an = zonedLocalStringToDate(`${k.gun}T12:00:00`, activeLocationTimeZone);
    return {
      ad: new Intl.DateTimeFormat(activeLocale, { timeZone: activeLocationTimeZone, weekday: 'long' }).format(an),
      tarih: new Intl.DateTimeFormat(activeLocale, { timeZone: activeLocationTimeZone, day: '2-digit', month: '2-digit' }).format(an)
    };
  });
  return { dil: activeLanguage, yerel: activeLocale, metin, nitelik, kartlar, beklenenTarih,
    baslik: document.getElementById('longRangeTitle').textContent.trim(), alt: document.getElementById('longRangeSubtitle').textContent.trim(),
    tus: document.getElementById('longRangeToggleText').textContent.trim(), durum: document.getElementById('longRangeStatus').textContent.trim(),
    acik: !document.getElementById('longRangeForecast').classList.contains('hidden'),
    koord: locationCoordKey(lastWeatherRenderSnapshot.cache.lat, lastWeatherRenderSnapshot.cache.lon),
    istek: window.__ghIstekler.filter(x => x.gun >= 15).length };
}
async function sayfaYukle(fx) {
  sayfaSahteSaat(fx.simdiMs); sayfaSaglayici(fx);
  try { localStorage.setItem('gh_long_range_open_v1', 'false'); } catch (e) {}
  if (typeof updateLongRangeToggleUI === 'function') updateLongRangeToggleUI(false);
  const anahtar = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  await getWeather(fx.lat, fx.lon, fx.ad, { selectionMode: 'manual' });
  for (let i = 0; i < 300 && hasActiveWeatherRequestForCoord(anahtar); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 500));
  return true;
}
async function sayfaAc(azamiMs) {
  if (localStorage.getItem('gh_long_range_open_v1') !== 'true') toggleLongRangeForecast();
  for (let i = 0; i < azamiMs / 100; i++) {
    const d = uzunVadeVerisi();
    if (d && ['hazir','kismi','hata'].includes(d.durum) && document.querySelector('#longRangeForecast [data-lr-gun], #longRangeStatus button')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  return true;
}
const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);

function dilDenetle(r, dil) {
  const b = BEKLENEN[dil];
  dogrula(r.dil === dil, `dil ${r.dil} beklenen ${dil}`);
  dogrula(r.baslik === b.baslik && r.alt === b.alt, `${dil} baslik "${r.baslik}" / "${r.alt}"`);
  dogrula(r.tus === (r.acik ? b.kapa : b.ac), `${dil} tus metni "${r.tus}"`);
  const k = n => r.kartlar[n - 8] || {};
  dogrula(k(8).uyum === b.yuksek && k(13).uyum === b.orta && k(10).uyum === b.dusuk, `${dil} uyum metinleri "${k(8).uyum}" / "${k(13).uyum}" / "${k(10).uyum}"`);
  dogrula(r.metin.some(x => x.includes(b.tek)), `${dil} tek model metni yok`);
  r.kartlar.forEach((kk, i) => {
    dogrula(kk.ad === r.beklenenTarih[i].ad || kk.ad?.toLocaleLowerCase() === r.beklenenTarih[i].ad.toLocaleLowerCase(), `${dil} ${kk.gun} gun adi "${kk.ad}" beklenen "${r.beklenenTarih[i].ad}"`);
    dogrula(kk.tarih === r.beklenenTarih[i].tarih, `${dil} ${kk.gun} tarih "${kk.tarih}" beklenen "${r.beklenenTarih[i].tarih}"`);
  });
  if (dil !== 'tr') {
    const tum = [...r.metin, ...r.nitelik];
    const trSizinti = tum.filter(x => TR_HARF.test(x) || TR_KELIME.test(x));
    dogrula(trSizinti.length === 0, `${dil} Türkçe sızıntı: ${trSizinti.slice(0, 5).join(' | ')}`);
    if (dil === 'de') {
      const enSizinti = tum.filter(x => EN_KELIME.test(x));
      dogrula(enSizinti.length === 0, `de İngilizce sızıntı: ${enSizinti.slice(0, 5).join(' | ')}`);
    }
  }
}

(async () => {
  let s = null;
  const kapat = async kod => { try { if (s) { await s.ev(`(${L.sayfaGeriAl.toString()})()`).catch(() => {}); await s.kapat(); } } catch {} process.exit(kod); };
  process.on('SIGINT', () => kapat(130)); process.on('SIGTERM', () => kapat(143));
  try {
    const sc = L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI, senaryoDeger: senaryo });
    const fx = { lat: LAT, lon: LON, ad: 'LR-i18n', simdiMs: SIMDI, yanitlar: sc.yanitlar };
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    console.log(`Hedef: ${s.url} · sürüm satırı "${await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`)}"`);
    await bekle(2500);

    /* 1) Sözlük tamlığı */
    const sozluk = await s.ev(`JSON.stringify(UZUN_VADE_METINLERI.map(k => ({ k, en: translateUiText(k, 'en'), de: translateUiText(k, 'de') })))`).then(JSON.parse);
    dogrula(sozluk.length >= 20, `UZUN_VADE_METINLERI sayisi ${sozluk.length}`);
    for (const { k, en, de } of sozluk) {
      dogrula(en && en !== k && !/[ıİşŞğĞ]/.test(en), `EN karsilik eksik/sizintili: "${k}" -> "${en}"`);
      dogrula(de && de !== k && !/[ıİşŞğĞ]/.test(de), `DE karsilik eksik/sizintili: "${k}" -> "${de}"`);
    }

    /* 2) TR yükle, aç; sonra sayfa yenilemeden DE → EN → TR */
    await ev(s, sayfaYukle, fx);
    await ev(s, sayfaAc, 20000);
    const tr = await s.ev(`(${sayfaMetinleri.toString()})()`);
    dogrula(tr.kartlar.length === 8 && tr.acik, `TR kart ${tr.kartlar.length}`);
    dilDenetle(tr, 'tr');
    const DIL_SIRASI = ['de', 'en', 'de', 'en', 'tr'];
    const dilSuresi = dil => s.ev(`(async () => { const t0 = performance.now(); applyLanguage(${JSON.stringify(dil)}); await new Promise(r => setTimeout(r, 0)); return Math.round(performance.now() - t0); })()`);
    const medyan = a => { const x = [...a].sort((p, q) => p - q); return x.length % 2 ? x[(x.length - 1) / 2] : Math.round((x[x.length / 2 - 1] + x[x.length / 2]) / 2); };
    for (const dil of DIL_SIRASI) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}); 1`);
      const r = await s.ev(`(${sayfaMetinleri.toString()})()`);
      dogrula(r.acik && r.kartlar.length === 8, `${dil}: acik durum/kartlar korunmadi (${r.acik}, ${r.kartlar.length})`);
      dogrula(r.koord === tr.koord, `${dil}: konum degisti ${r.koord}`);
      dogrula(r.istek >= 2 && r.istek <= 6, `${dil}: kismi veride en fazla ilk istek + iki kontrollu tekrar (${r.istek})`);
      dilDenetle(r, dil);
    }
    /* 2b) Performans — eşli ve DÖNÜŞÜMLÜ ölçüm (kart açık ↔ kapalı, v10.8.48 davranışı) */
    const durumaGetir = async acik => {
      if ((await s.ev(`getLongRangeState()`)) !== acik) await s.ev(`toggleLongRangeForecast(); 1`);
      if (acik) await ev(s, sayfaAc, 20000);
    };
    const acikSure = [], kapaliSure = [], farklar = [];
    for (let tur = 0; tur < 6; tur++) {
      const hedefDil = tur % 2 ? 'en' : 'de';
      const olcum = {};
      for (const acik of (tur % 2 ? [false, true] : [true, false])) {
        await durumaGetir(acik);
        await s.ev(`applyLanguage('tr'); 1`);          // her ölçüm aynı geçiş: TR -> hedef
        olcum[acik ? 'acik' : 'kapali'] = await dilSuresi(hedefDil);
      }
      acikSure.push(olcum.acik); kapaliSure.push(olcum.kapali); farklar.push(olcum.acik - olcum.kapali);
    }
    await durumaGetir(true);
    const fark = medyan(farklar);
    console.log(`  dil degisimi (TR->EN/DE, 6 donusumlu tur) kart acik ms: ${acikSure.join(' ')} · kart kapali ms: ${kapaliSure.join(' ')} · esli fark ${farklar.join(' ')} · medyan ${fark} ms`);
    dogrula(fark <= 250, `kart acikken dil degisimi ${fark} ms daha yavas (esli farklar ${farklar.join('/')})`);

    /* 3) Kapalı durum metni üç dilde (açık/kapalı korunur) */
    for (const dil of ['tr', 'en', 'de']) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}); toggleLongRangeForecast(); 1`);
      const r = await s.ev(`(${sayfaMetinleri.toString()})()`);
      dogrula(!r.acik && r.tus === BEKLENEN[dil].ac, `${dil} kapali tus metni "${r.tus}"`);
      const aria = await s.ev(`document.getElementById('longRangeToggle').getAttribute('aria-label')`);
      dogrula(aria && (dil === 'tr' || (!TR_HARF.test(aria) && !TR_KELIME.test(aria))), `${dil} aria-label "${aria}"`);
      await s.ev(`toggleLongRangeForecast(); 1`);
    }

    /* 4) Yükleniyor / hata / veri yok üç dilde */
    for (const dil of ['tr', 'en', 'de']) {
      await s.ev(`applyLanguage(${JSON.stringify(dil)}); uzunVadeOnbellegiTemizle(); window.__ghMod = { 'ecmwf_ifs|15': 'asili', 'gfs_seamless|16': 'asili' }; toggleLongRangeForecast(); toggleLongRangeForecast(); 1`);
      await bekle(700);
      const yuk = await s.ev(`document.getElementById('longRangeStatus').textContent.trim()`);
      dogrula(yuk === BEKLENEN[dil].yukleniyor, `${dil} yukleniyor metni "${yuk}"`);
      await s.ev(`uzunVadeOnbellegiTemizle(); window.__ghMod = { 'ecmwf_ifs|15': '500', 'gfs_seamless|16': '500' }; toggleLongRangeForecast(); toggleLongRangeForecast(); 1`);
      await ev(s, sayfaAc, 15000);
      const hata = await s.ev(`JSON.stringify({ d: document.getElementById('longRangeStatus').textContent.replace(/\\s+/g,' ').trim(), b: (document.querySelector('#longRangeStatus button')||{}).textContent })`).then(JSON.parse);
      dogrula(hata.d.includes(BEKLENEN[dil].hata) && (hata.b || '').trim() === BEKLENEN[dil].tekrar, `${dil} hata metni "${hata.d}" / tus "${hata.b}"`);
      /* Dil degisimi backoff'u asamaz; zamanlanan otomatik tekrar izinlidir.
       * Gercek saglayici taklidinin zaman damgasi ve bounded sayaci denetlenir. */
      const tekrarEnErken = await s.ev(`uzunVadeVerisi()?.sonrakiDeneme || 0`);
      const hataIstekOnce = await s.ev(`window.__ghIstekler.filter(x => x.gun >= 15).length`);
      for (const d2 of ['de', 'en', dil]) await s.ev(`applyLanguage(${JSON.stringify(d2)}); 1`);
      await bekle(2500);
      const hataIstekSonra = await s.ev(`window.__ghIstekler.filter(x => x.gun >= 15).length`);
      const hataMetniSonra = await s.ev(`document.getElementById('longRangeStatus').textContent.replace(/\\s+/g,' ').trim()`);
      const ekIstekler = await s.ev(`window.__ghIstekler.filter(x => x.gun >= 15).slice(${hataIstekOnce})`);
      dogrula(hataIstekSonra - hataIstekOnce <= 2 && ekIstekler.every(x => x.zaman >= tekrarEnErken), `${dil} hata durumunda dil degisimi yeni istek atti (${hataIstekOnce} -> ${hataIstekSonra})`);
      dogrula(hataMetniSonra.includes(BEKLENEN[dil].hata), `${dil} dil degisiminden sonra hata metni "${hataMetniSonra}"`);
      await s.ev(`uzunVadeOnbellegiTemizle(); window.__ghMod = { 'gfs_seamless|16': '500' }; toggleLongRangeForecast(); toggleLongRangeForecast(); 1`);
      await ev(s, sayfaAc, 15000);
      const yok = await s.ev(`(${sayfaMetinleri.toString()})()`);
      dogrula(yok.metin.some(x => x.includes(BEKLENEN[dil].yok)), `${dil} veri yok metni yok`);
      dogrula(yok.metin.some(x => x.includes(dil === 'tr' ? 'Tek model (ECMWF)' : dil === 'en' ? 'Single model (ECMWF)' : 'Einzelmodell (ECMWF)')), `${dil} tek model ECMWF metni yok`);
      if (dil !== 'tr') {
        const siz = [...yok.metin, ...yok.nitelik].filter(x => TR_HARF.test(x) || TR_KELIME.test(x) || (dil === 'de' && EN_KELIME.test(x)));
        dogrula(siz.length === 0, `${dil} yedek durumda sızıntı: ${siz.slice(0, 5).join(' | ')}`);
      }
      await s.ev(`window.__ghMod = {}; 1`);
    }
    await s.ev(`applyLanguage('tr'); 1`);
    const sayfaHatalari = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    dogrula(sayfaHatalari.length === 0, `sayfa istisnalari: ${sayfaHatalari.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  if (hatalar.length) {
    console.log(`\nUZUN VADE i18n: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 40).forEach(h => console.log('  ✗ ' + h));
    return kapat(1);
  }
  console.log(`\nUZUN VADE i18n: GEÇTİ — ${kontrol}/${kontrol} kontrol (TR/EN/DE)`);
  return kapat(0);
})();
