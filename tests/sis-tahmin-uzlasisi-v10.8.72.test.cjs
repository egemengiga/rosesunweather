/**
 * v10.8.72 — SİS TAHMİN UZLAŞISI KİLİDİ (ağsız)
 *
 * Kök neden (08.10.2026 Marmarakoy/Bandırma, gerçek Open-Meteo yanıtı, bu dizindeki
 * fixtures/v10.8.72-marmarakoy-sis): ensemble görüşü ağırlıklı ortalamadır. ICON
 * 07:00 için 40 m + WMO 45 verdi, GFS 24140 m, ECMWF null -> ortalama 9680 m ve
 * v10.8.71 sisiCoz() "YOK" dedi; kart bulutlu kaldı. v10.8.72 her Core 3 modelini
 * ayrı değerlendirip uzlaşı alır ve yalnız SUNUM katmanını değiştirir.
 *
 * Bu dosya kilitler:
 *   A) maintainer/ChatGPT zorunlu 12 vaka
 *   B) Global yanlış pozitifler (RH %99 açık görüş, çöl, tropik, toz, yağmur, kar,
 *      alçak bulut, tek model)
 *   C) Desteklenen sis tipleri (radyasyon, adveksiyon/kıyı, vadi, donan sis, pus/is)
 *   D) Bandırma altın vakası: ensemble alanları uzlaşısız koşuyla BİREBİR aynı,
 *      yalnız kart ikonu/rozeti ve günlük rozet değişir
 *   E) Coğrafya/saat bağımsızlığı (yeni fonksiyonlarda koordinat/saat sabiti yok)
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');

const KOK = path.resolve(__dirname, '..');
const fog = require('../reality-fog.js');
const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const fogKaynak = fs.readFileSync(path.join(KOK, 'reality-fog.js'), 'utf8');

let gecti = 0;
const kaldi = [];
function test(ad, fn) {
  try { fn(); gecti++; } catch (e) { kaldi.push(`${ad}: ${e.message}`); }
}

/* Varsayılan: kuru, açık, rüzgârlı bir saat. Her vaka yalnız değiştirdiğini yazar. */
const acik = (model, ek = {}) => fog.modelSisSinyali({
  model, gorus: 20000, gorusBirim: 'm', sicaklik: 15, ciyNoktasi: 8, bagilNem: 63,
  ruzgarKmh: 10, yagisMm: 0, havaKodu: 1, ...ek
});
const uzlas = (...s) => fog.sisTahminUzlasisi(s).seviye;
const doymus = { sicaklik: 10, ciyNoktasi: 10, bagilNem: 100, ruzgarKmh: 2 };
const gucluTermo = { gorus: null, sicaklik: 10, ciyNoktasi: 9.7, bagilNem: 98, ruzgarKmh: 3 };
const ortaTermo = { gorus: null, sicaklik: 10, ciyNoktasi: 9.4, bagilNem: 96, ruzgarKmh: 5 };

/* ── A) ZORUNLU 12 VAKA ─────────────────────────────────────────────── */
test('A1 iki model dusuk gorus -> SIS', () => {
  assert.equal(uzlas(acik('icon', { gorus: 300, ...doymus }), acik('gfs', { gorus: 600, ...doymus }), acik('ecmwf', { gorus: null })), 'SIS');
});
test('A2 WMO 45/48 + baska modelde guclu termo -> SIS', () => {
  assert.equal(uzlas(acik('icon', { havaKodu: 45, gorus: 3000, bagilNem: 97 }), acik('ecmwf', gucluTermo), acik('gfs')), 'SIS');
  assert.equal(uzlas(acik('gfs', { havaKodu: 48, gorus: null, ...doymus, sicaklik: -3, ciyNoktasi: -3 }), acik('ecmwf', gucluTermo), acik('icon')), 'SIS');
});
test('A2b kod-gorus celiskisi: 45 kodu + modelin kendi gorusu acik (>= 5 km) -> dogrudan degil', () => {
  /* 08.10.2026 ICON 03:00: kod 45, gorus 14460 m. WMO sis tanimi gorus < 1 km. */
  assert.equal(acik('icon', { havaKodu: 45, gorus: 14460, bagilNem: 95 }).dogrudan, false);
  assert.equal(acik('icon', { havaKodu: 45, gorus: 5000, bagilNem: 95 }).dogrudan, false);
  assert.equal(acik('icon', { havaKodu: 45, gorus: 4500, bagilNem: 98 }).dogrudan, true, 'pus araligi');
  assert.equal(acik('ecmwf', { havaKodu: 45, gorus: null }).dogrudan, true, 'gorus yok: kod konusur');
});
test('A3 yalniz tek model sis -> kesin SIS yok', () => {
  assert.notEqual(uzlas(acik('icon', { gorus: 40, havaKodu: 45, ...doymus }), acik('gfs'), acik('ecmwf', { gorus: null })), 'SIS');
});
test('A4 yalniz RH %97 -> SIS yok', () => {
  const s = ['ecmwf', 'gfs', 'icon'].map(m => acik(m, { bagilNem: 97 }));
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
  assert.equal(s.every(x => x.termo === null && x.dogrudan === false), true);
});
test('A5 RH yuksek ama ruzgar > 20 -> SIS yok', () => {
  const s = ['ecmwf', 'gfs', 'icon'].map(m => acik(m, { gorus: null, sicaklik: 10, ciyNoktasi: 10, bagilNem: 100, ruzgarKmh: 25 }));
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
  assert.equal(s.every(x => x.termo === null), true);
});
test('A6 dusuk gorus + yagis >= bastirma esigi -> SIS degil (yagis)', () => {
  const s = ['icon', 'gfs', 'ecmwf'].map(m => acik(m, { gorus: 400, ...doymus, yagisMm: 1.2, havaKodu: 61 }));
  assert.equal(s.every(x => x.bastirma === 'yagis' && !x.dogrudan), true);
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
  const ens = fog.sisiCoz({ gorus: 400, yagisMm: 1.2, havaKodu: 61, dayanak: 'model' });
  assert.equal(ens.sinif, 'DUSUK_GORUS');
  assert.equal(ens.sebep, 'yagis');
});
test('A7 kar nedeniyle dusuk gorus -> SIS degil', () => {
  const s = ['icon', 'gfs', 'ecmwf'].map(m => acik(m, { gorus: 300, sicaklik: -2, ciyNoktasi: -2, bagilNem: 100, ruzgarKmh: 4, yagisMm: 0.1, havaKodu: 73 }));
  assert.equal(s.every(x => x.bastirma === 'kar'), true);
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
  assert.equal(fog.sisiCoz({ gorus: 300, havaKodu: 73, dayanak: 'model' }).sebep, 'kar');
});
test('A8 gorus temiz + termo yetersiz -> SIS yok', () => {
  assert.equal(uzlas(acik('icon', { bagilNem: 88, ciyNoktasi: 13 }), acik('gfs', { bagilNem: 90 }), acik('ecmwf', { gorus: null, bagilNem: 89, ciyNoktasi: 13.2 })), 'YOK');
});
test('A9 bir model cok dusuk gorus + digerleri acik -> yanlis kesin alarm yok', () => {
  assert.equal(uzlas(acik('icon', { gorus: 20, ...doymus }), acik('gfs'), acik('ecmwf')), 'YOK');
});
test('A10 iki bagimsiz guclu termo, dogrudan kanit yok -> yalniz Sis ihtimali', () => {
  assert.equal(uzlas(acik('ecmwf', gucluTermo), acik('icon', { ...gucluTermo, gorus: 3000 }), acik('gfs')), 'IHTIMAL');
  /* Kendi gorusu acik (>= 5 km) olan model termo destek veremez: dogrudan kanit turetmeden gucludur. */
  assert.equal(uzlas(acik('ecmwf', gucluTermo), acik('icon', { ...gucluTermo, gorus: 20000 }), acik('gfs')), 'YOK');
});
test('A11 Bolu / istasyon / model dayanak semantigi bozulmadi', () => {
  const bolu = fog.sisiCoz({ gorus: 0, gorusBirim: 'km', gorusCozunurlukMetre: 1000, dayanak: 'olcum', istasyonHavaKodu: 248 });
  assert.equal(bolu.sinif, 'SIS');
  assert.equal(bolu.gorusMetre, null);
  assert.equal(bolu.gorusUstSinirMetre, 1000);
  assert.equal(bolu.dayanak, 'olcum');
  const modelKodu = fog.sisiCoz({ havaKodu: 45 });
  assert.equal(modelKodu.dayanak, 'model', 'model kodu olcum dayanagi uretemez');
  const istasyon = fog.sisiCoz({ istasyonHavaKodu: 248 });
  assert.equal(istasyon.dayanak, 'olcum');
  /* Model sinyali de hicbir dalda olcum dayanagi tasimaz. */
  assert.equal('dayanak' in acik('icon', { havaKodu: 45 }), false);
});
test('A12 null 0 olmaz (yokluk sis uretmez, gercek 0 korunur)', () => {
  for (const bos of [null, undefined, '', [], [0], false, true]) {
    const s = fog.modelSisSinyali({ model: 'icon', gorus: bos, sicaklik: bos, ciyNoktasi: bos, bagilNem: bos, ruzgarKmh: bos, yagisMm: bos, havaKodu: bos });
    assert.equal(s.gecerli, false, String(bos));
    assert.equal(s.dogrudan, false, String(bos));
    assert.equal(s.gorusMetre, null, String(bos));
  }
  /* Nem bilinmiyorsa termo destek YOK (sisiCoz turetmesinden daha kati). */
  assert.equal(acik('ecmwf', { ...gucluTermo, bagilNem: null }).termo, null);
  assert.equal(acik('ecmwf', { ...gucluTermo, ruzgarKmh: null }).termo, null);
  /* Gercek 0 m gorus + nemli hava = dogrudan sis kaniti; 0 yokluk degildir. */
  assert.equal(acik('icon', { gorus: 0, ...doymus }).dogrudan, true);
  /* Tek konusan model uzlasi kuramaz. */
  assert.equal(fog.sisTahminUzlasisi([acik('icon', { gorus: 40, ...doymus })]).seviye, 'BILINMIYOR');
  assert.equal(fog.sisTahminUzlasisi(null).seviye, 'BILINMIYOR');
});

/* ── B) GLOBAL YANLIŞ POZİTİFLER ────────────────────────────────────── */
test('B1 RH %99 ama gorus acik -> kesin sis yok', () => {
  const s = [acik('ecmwf', { gorus: null, sicaklik: 20, ciyNoktasi: 19.8, bagilNem: 99, ruzgarKmh: 3 }),
    acik('gfs', { gorus: 24140, sicaklik: 20, ciyNoktasi: 19.8, bagilNem: 99, ruzgarKmh: 3 }),
    acik('icon', { gorus: 18000, sicaklik: 20, ciyNoktasi: 19.9, bagilNem: 99, ruzgarKmh: 2 })];
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
});
test('B2 col gecesi T-Td dar ama hava acik -> sis yok', () => {
  const s = ['ecmwf', 'gfs', 'icon'].map(m => acik(m, { gorus: m === 'ecmwf' ? null : 24000, sicaklik: 12, ciyNoktasi: 11.8, bagilNem: 98, ruzgarKmh: 2 }));
  assert.notEqual(fog.sisTahminUzlasisi(s).seviye, 'SIS');
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
});
test('B3 col tozu: kuru havada dusuk gorus sis sayilmaz', () => {
  const s = ['gfs', 'icon', 'ecmwf'].map(m => acik(m, { gorus: 600, sicaklik: 34, ciyNoktasi: 2, bagilNem: 12, ruzgarKmh: 45 }));
  assert.equal(s.every(x => x.dogrudan === false), true);
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'YOK');
});
test('B4 tropik butun gece yuksek nem -> surekli sis yok', () => {
  let sayac = 0;
  for (let saat = 0; saat < 12; saat++) {
    const s = ['ecmwf', 'gfs', 'icon'].map(m => acik(m, { gorus: m === 'ecmwf' ? null : 16000 + saat * 100, sicaklik: 26, ciyNoktasi: 25 - (saat % 3) * 0.2, bagilNem: 94, ruzgarKmh: 5 }));
    if (fog.sisTahminUzlasisi(s).seviye !== 'YOK') sayac++;
  }
  assert.equal(sayac, 0);
});
test('B5 alcak bulut cok ama yuzey gorusu iyi -> sis yok', () => {
  /* Alcak bulut uzlasinin girdisi DEGILDIR; yuzey gorusu ve dogyum konusur. */
  assert.equal(fog.modelSisSinyali.length, 1);
  assert.equal(/cloud|bulut/i.test(fog.modelSisSinyali.toString()), false);
  assert.equal(uzlas(acik('icon', { gorus: 15000, bagilNem: 90, ciyNoktasi: 13 }), acik('gfs', { gorus: 24140, bagilNem: 88 }), acik('ecmwf', { gorus: null, bagilNem: 90, ciyNoktasi: 13 })), 'YOK');
});
test('B6 tek model gorus dusuk, digerleri acik -> kesin sis yok (WMO dahil)', () => {
  assert.notEqual(uzlas(acik('gfs', { gorus: 200, havaKodu: 45, ...doymus }), acik('icon'), acik('ecmwf', { gorus: null })), 'SIS');
});

/* ── C) DESTEKLENEN SİS TİPLERİ ─────────────────────────────────────── */
test('C1 radyasyon sisi (sakin, doymus, iki model)', () => {
  assert.equal(uzlas(acik('icon', { gorus: 150, havaKodu: 45, ...doymus }), acik('gfs', { gorus: 700, ...doymus }), acik('ecmwf', { gorus: null, ...doymus })), 'SIS');
});
test('C2 adveksiyon / kiyi sisi: ruzgarli ama iki model dogrudan', () => {
  const kiyi = { sicaklik: 14, ciyNoktasi: 14, bagilNem: 100, ruzgarKmh: 22 };
  assert.equal(uzlas(acik('gfs', { gorus: 300, havaKodu: 45, ...kiyi }), acik('icon', { gorus: null, havaKodu: 45, ...kiyi }), acik('ecmwf', { gorus: null, ...kiyi })), 'SIS');
});
test('C3 vadi sisi: bir model dogrudan + baska model guclu doygunluk', () => {
  assert.equal(uzlas(acik('icon', { gorus: 100, ...doymus }), acik('ecmwf', gucluTermo), acik('gfs', { gorus: 24140, sicaklik: 9, ciyNoktasi: 6, bagilNem: 81 })), 'SIS');
});
test('C4 donan sis (WMO 48, eksi derece) kar sayilmaz', () => {
  const donan = { gorus: null, havaKodu: 48, sicaklik: -6, ciyNoktasi: -6.2, bagilNem: 98, ruzgarKmh: 2 };
  const s = [acik('gfs', donan), acik('icon', donan), acik('ecmwf', { gorus: null, sicaklik: -6, ciyNoktasi: -6.3, bagilNem: 97, ruzgarKmh: 3 })];
  assert.equal(s.every(x => x.bastirma === null), true);
  assert.equal(fog.sisTahminUzlasisi(s).seviye, 'SIS');
});
test('C5 pus / is ayrimi: 1-5 km gorus sis uretmez; mevcut Pus rozeti korunur', () => {
  assert.equal(uzlas(acik('icon', { gorus: 3000, bagilNem: 90 }), acik('gfs', { gorus: 2500, bagilNem: 92 }), acik('ecmwf', { gorus: null })), 'YOK');
  assert.equal(fog.sisiCoz({ gorus: 3000, bagilNem: 90, dayanak: 'model' }).sinif, 'PUS');
  /* Kuru is/duman (nem < %80) dogrudan sis kaniti olamaz. */
  assert.equal(acik('icon', { gorus: 900, bagilNem: 45 }).dogrudan, false);
  assert.equal(acik('icon', { gorus: 900, bagilNem: 85 }).dogrudan, true);
});
test('C6 dogrudan kanit turetmeden guclu: tek dogrudan + orta destek ihtimal, guclu destek sis', () => {
  assert.equal(uzlas(acik('icon', { gorus: 40, ...doymus }), acik('ecmwf', ortaTermo), acik('gfs')), 'IHTIMAL');
  assert.equal(uzlas(acik('icon', { gorus: 40, ...doymus }), acik('ecmwf', gucluTermo), acik('gfs')), 'SIS');
  /* Dogrudan modelin kendi doygunlugu destek sayilmaz (baska model sart). */
  assert.equal(uzlas(acik('icon', { gorus: 40, ...doymus }), acik('gfs'), acik('ecmwf')), 'YOK');
});

/* ── E) COĞRAFYA / SAAT BAĞIMSIZLIĞI ─────────────────────────────────── */
const { extractFunction } = require('./lib/source-functions.cjs');
const yeniKaynaklar = [
  extractFunction(html, 'sisTahminUzlasisiAt'),
  extractFunction(html, 'sisUzlasisiSunumu'),
  extractFunction(html, 'sisUzlasisiGunRozeti'),
  fog.modelSisSinyali.toString(),
  fog.sisTahminUzlasisi.toString()
];
test('E1 yeni fonksiyonlarda koordinat / yer / saat / tarih sabiti yok', () => {
  const yasak = /Bandırma|Bandirma|Marmarakoy|Marmara|\blat\b|\blon\b|latitude|longitude|getHours|getUTCHours|slice\(11|timeZone|toLocale|Date\(|sunrise|sunset|\b\d{1,2}:\d{2}\b|40\.3|27\.9/;
  /* Yorumlar aciklama icin tarih/saat/yer anabilir; KOD govdesi taranir. */
  const kod = k => k.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const k of yeniKaynaklar) assert.equal(yasak.test(kod(k)), false, kod(k).match(yasak)?.[0]);
});
test('E2 esikler mevcut kanonik sabitlerden okunur, gevsetilmedi', () => {
  assert.deepEqual(fog.TURETME, { guclu: { aciklik: 0.4, nem: 97, ruzgar: 8 }, orta: { aciklik: 1.0, nem: 93, ruzgar: 12 }, ruzgarTavani: 20 });
  assert.equal(fog.GORUS_ESIK.sis, 1000);
  assert.equal(fog.GORUS_ESIK.pus, 5000);
  assert.equal(fog.NEM_PUS_ESIGI, 80);
  assert.equal(fog.YAGIS_SIS_BASTIRMA_MM, 0.3);
  const govde = fog.modelSisSinyali.toString().replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/[<>]=?\s*\d/.test(govde.replace(/>= 71|<= 77|=== 85|=== 86|< 0|>= 0/g, '')), false, 'modelSisSinyali sayi sabiti tasimamali');
});
test('E3 i18n: Sis ihtimali EN/DE sozlukte ve kisa Sis girdisinden once', () => {
  const en = html.indexOf('["Sis ihtimali", "Fog possible"]');
  const de = html.indexOf('["Sis ihtimali", "Nebel möglich"]');
  assert.ok(en > 0 && de > 0);
  assert.ok(en < html.indexOf('["Sis", "Fog"]'));
  assert.ok(de < html.indexOf('["Sis", "Nebel"]'));
});

/* ── D) BANDIRMA ALTIN VAKASI (gerçek Open-Meteo, 07.10.2026 akşamı çekildi) ── */
const FIX = path.join(__dirname, 'fixtures', 'v10.8.72-marmarakoy-sis');
const anahtar = { best_match: 'best', ecmwf_ifs025: 'ecmwf', gfs_seamless: 'gfs', icon_seamless: 'icon' };
const sonuclar = () => Object.entries(anahtar).map(([modelParam, key]) => ({
  source: { key, modelParam }, data: JSON.parse(fs.readFileSync(path.join(FIX, modelParam + '.json'), 'utf8'))
}));
const c = loadWeather(html, { now: '2026-10-07T19:00:00Z' });
c.window.RealityLightning = require('../reality-lightning.js');
const tehlikesiz = { hazardContext: { localDays: [], externalAlerts: [] } };

/* Uzlasisiz kosu: modul yokken sis_uzlasisi null olur, kart v10.8.71 davranisinda kalir. */
const ensYok = c.buildWeightedEnsemble(sonuclar());
c.renderHourly(ensYok.data);
const saatlikYok = c.nodes.hourlyForecast.innerHTML;
c.renderDaily(ensYok.data, null, tehlikesiz);
const gunlukYok = c.nodes.dailyForecast.innerHTML;

c.window.RealityFog = fog;
const ens = c.buildWeightedEnsemble(sonuclar());
c.renderHourly(ens.data);
const saatlik = c.nodes.hourlyForecast.innerHTML;
c.renderDaily(ens.data, null, tehlikesiz);
const gunluk = c.nodes.dailyForecast.innerHTML;
const h = ens.data.hourly;
const idx = t => h.time.indexOf(t);
// v10.9.03: saatlik matris; her saat bir gh-saat-sutun. Sis hucresi (gh-sh-sis) kosullu satirdir.
const kartlar = s => s.split('<div class="gh-saat-sutun').slice(1);
const sisHucresiz = s => s.replace(/<div class="gh-sh gh-sh-sis[^"]*"[^>]*>(?:<span class="sr-only">[^<]*<\/span><span class="gh-saat-rozet[^"]*">[^<]*<\/span>)?<\/div>/g, '');
const bas = c.nextHourlyIndex(h.time, new c.Date());
const kart = (s, t) => kartlar(s)[idx(t) - bas];

test('D1 08.10 uzlasisi: 08:00 SIS, 05-07 ve 09 IHTIMAL; 03-04 (kod 45 ama gorus acik) ve 10 YOK', () => {
  const beklenen = { '02': 'YOK', '03': 'YOK', '04': 'YOK', '05': 'IHTIMAL', '06': 'IHTIMAL', '07': 'IHTIMAL', '08': 'SIS', '09': 'IHTIMAL', '10': 'YOK' };
  for (const [saat, sev] of Object.entries(beklenen)) assert.equal(h.sis_uzlasisi[idx(`2026-10-08T${saat}:00`)], sev, saat);
  assert.equal(ensYok.data.hourly.sis_uzlasisi.every(x => x === null), true, 'modul yokken null');
});
test('D2 v10.8.71 kok neden fixture uzerinde: ensemble gorusu ~9,7 km, sisiCoz YOK', () => {
  const i = idx('2026-10-08T07:00');
  assert.ok(h.visibility[i] > 9000 && h.visibility[i] < 10000, String(h.visibility[i]));
  assert.equal(fog.sisiCoz({ gorus: h.visibility[i], dayanak: 'model', sicaklik: h.temperature_2m[i], ciyNoktasi: h.dew_point_2m[i], bagilNem: h.relative_humidity_2m[i], ruzgarKmh: h.wind_speed_10m[i], yagisMm: h.precipitation[i], havaKodu: h.weather_code[i] }).sinif, 'YOK');
});
test('D3 sis_uzlasisi ve sis_gorus_tahmini disindaki TUM ensemble alanlari uzlasisiz kosuyla birebir', () => {
  const a = { ...ens.data.hourly }; delete a.sis_uzlasisi; delete a.sis_gorus_tahmini;
  const b = { ...ensYok.data.hourly }; delete b.sis_uzlasisi; delete b.sis_gorus_tahmini;
  assert.deepEqual(a, b);
  assert.deepEqual(ens.data.daily, ensYok.data.daily);
  /* current.data ensemble verisine referanstir; onu disarida kiyasla. */
  const { data: dA, ...curA } = ens.current; const { data: dB, ...curB } = ensYok.current;
  assert.deepEqual(curA, curB);
  assert.equal(dA, ens.data); assert.equal(dB, ensYok.data);
});
test('D4 saatlik kart: 08:00 Cok yogun sis (ICON 40 m + ECMWF guclu); 07:00 ham ihtimal ama kesin donemde ICON 40 m -> Cok yogun sis (v10.8.73); 05:00 nicel gorussuz ihtimal; 10:00 birebir', () => {
  const k8 = kart(saatlik, '2026-10-08T08:00');
  assert.match(k8, /<i class="bi bi-cloud-fog2 /);
  assert.match(k8, /🌫️ Çok yoğun sis</);
  const k7 = kart(saatlik, '2026-10-08T07:00');
  assert.equal(h.sis_uzlasisi[idx('2026-10-08T07:00')], 'IHTIMAL');
  assert.match(k7, /<i class="bi bi-cloud-fog2 [\s\S]*🌫️ Çok yoğun sis</);
  const k5 = kart(saatlik, '2026-10-08T05:00');
  const k5Yok = kart(saatlikYok, '2026-10-08T05:00');
  if (h.sis_gorus_tahmini[idx('2026-10-08T05:00')] === null) {
    assert.equal(k5.match(/<i class="bi ([^ "]+)/)[1], k5Yok.match(/<i class="bi ([^ "]+)/)[1]);
    assert.match(k5, /🌫️ Sis ihtimali</);
  }
  assert.equal(sisHucresiz(kart(saatlik, '2026-10-08T10:00')), sisHucresiz(kart(saatlikYok, '2026-10-08T10:00')));
  /* Yagis, olasilik, nem, ruzgar satirlari sis rozeti ve ikon disinda ayni. */
  const notr = s => sisHucresiz(s).replace(/<i class="bi [^ "]+ text-sky-300/, '<i class="bi X text-sky-300');
  kartlar(saatlik).forEach((k, j) => assert.equal(notr(k), notr(kartlar(saatlikYok)[j]), String(j)));
});
test('D5 gunluk kart: 08.10 basligi Cok yogun sis 05–09 (donem kurali), sis disi her sey birebir', () => {
  assert.match(gunluk, /🌫️ Çok yoğun sis 05–09</);
  assert.equal(/🌫️/.test(gunlukYok), false);
  /* Dilim kartlari: sis rozeti olmayan dilim birebir; olan dilimde yalniz ikon ve rozet farkli. */
  const bosluk = s => s.replace(/\s+/g, ' ');
  const basliksiz = s => bosluk(s.replace(/<span class="px-2[^"]*"[^>]*>🌫️ [^<]*<\/span>/g, '').replace(/<div class="mt-2 flex flex-wrap gap-1\.5"><\/div>/g, ''));
  const dilimler = s => basliksiz(s).split('weather-segment-card');
  const a = dilimler(gunluk), b = dilimler(gunlukYok);
  assert.equal(a.length, b.length);
  a.forEach((d, j) => {
    if (!/🌫️/.test(d)) return assert.equal(d, b[j], 'dilim ' + j);
    const notr = x => bosluk(x.replace(/<p class="text-\[10px\][^"]*"[^>]*>🌫️ [^<]*<\/p>/g, '').replace(/<i class="bi [^ "]+ text-3xl/, '<i class="bi X text-3xl'));
    assert.equal(notr(d), notr(b[j]), 'sisli dilim ' + j);
  });
});

const duz = x => JSON.parse(JSON.stringify(x));
/* ── F) SUNUM KORUMALARI ────────────────────────────────────────────── */
const bosSunum = { ikon: null, rozetEtiket: null, rozetSinif: null };
test('F1 yagis/kar/firtina gosterilen saatte uzlasi sunumu devreye girmez', () => {
  assert.deepEqual(duz(c.sisUzlasisiSunumu('SIS', { icon: 'bi-cloud-rain', rainy: true }, 0.8, null)), bosSunum);
  assert.deepEqual(duz(c.sisUzlasisiSunumu('COK_YOGUN_SIS', { icon: 'bi-cloud-snow', rainy: false }, 0, null)), bosSunum);
  assert.deepEqual(duz(c.sisUzlasisiSunumu('SIS', { icon: 'bi-cloud-lightning', rainy: false }, 0, null)), bosSunum);
  assert.deepEqual(duz(c.sisUzlasisiSunumu('SIS', { icon: 'bi-clouds', rainy: false }, 0.4, null)), bosSunum);
  assert.deepEqual(duz(c.sisUzlasisiSunumu('YOK', { icon: 'bi-clouds' }, 0, null)), bosSunum);
  assert.deepEqual(duz(c.sisUzlasisiSunumu(null, { icon: 'bi-clouds' }, 0, null)), bosSunum);
  assert.deepEqual(duz(c.sisUzlasisiSunumu(undefined, { icon: 'bi-clouds' }, 0, null)), bosSunum);
});
test('F2 ensemble sis sinifi esit/agirsa rozeti korunur; uzlasi agirsa yogunluk rozeti; ikon yalniz kesin sinifta degisir', () => {
  assert.deepEqual(duz(c.sisUzlasisiSunumu('SIS', { icon: 'bi-clouds' }, 0, { gecerli: true, sis: true, sinif: 'SIS' })), { ikon: 'bi-cloud-fog', rozetEtiket: null, rozetSinif: null });
  assert.deepEqual(duz(c.sisUzlasisiSunumu('SIS', { icon: 'bi-clouds' }, 0, { gecerli: true, sis: true, sinif: 'YOGUN_SIS' })), { ikon: 'bi-cloud-fog2', rozetEtiket: null, rozetSinif: null });
  assert.deepEqual(duz(c.sisUzlasisiSunumu('YOGUN_SIS', { icon: 'bi-clouds' }, 0, { gecerli: true, sis: true, sinif: 'SIS' })), { ikon: 'bi-cloud-fog2', rozetEtiket: 'Yoğun sis', rozetSinif: 'YOGUN_SIS' });
  assert.deepEqual(duz(c.sisUzlasisiSunumu('SIS', { icon: 'bi-clouds' }, 0, null)), { ikon: 'bi-cloud-fog', rozetEtiket: 'Sis', rozetSinif: 'SIS' });
  assert.deepEqual(duz(c.sisUzlasisiSunumu('IHTIMAL', { icon: 'bi-clouds' }, 0, { gecerli: true, sis: false, sinif: 'PUS' })), { ikon: null, rozetEtiket: 'Sis ihtimali', rozetSinif: 'IHTIMAL' });
});
test('F3 gunluk rozet donem kurali: tek saat rozet uretmez, en az iki saat gerekir, yagis saati donemi boler', () => {
  const d = (sev, yag, gorus) => ({ hourly: { time: sev.map((_, i) => `2026-01-05T${String(i).padStart(2, '0')}:00`), sis_uzlasisi: sev,
    precipitation: yag || sev.map(() => 0), sis_gorus_tahmini: gorus || sev.map(() => null) } });
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'YOK']), '2026-01-05'), null);
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'YOK', 'SIS']), '2026-01-05'), null, 'ardisik olmayan iki tek saat donem degil');
  assert.equal(c.sisUzlasisiGunRozeti(d(['IHTIMAL', 'IHTIMAL']), '2026-01-05'), 'Sis ihtimali');
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'IHTIMAL']), '2026-01-05'), 'Sis', 'kesin saat iceren donem kesin');
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'SIS']), '2026-01-05'), 'Sis');
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'SIS'], null, [40, 150]), '2026-01-05'), 'Çok yoğun sis');
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'SIS'], null, [600, 150]), '2026-01-05'), 'Yoğun sis');
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'SIS'], [0, 1.0]), '2026-01-05'), null);
  assert.equal(c.sisUzlasisiGunRozeti(d(['SIS', 'SIS']), '2026-01-06'), null);
  assert.equal(c.sisUzlasisiGunRozeti({ hourly: { time: ['2026-01-05T01:00'] } }, '2026-01-05'), null, 'eski onbellek: dizi yok');
});

console.log(`sis-tahmin-uzlasisi-v10.8.72: ${gecti} gecti, ${kaldi.length} kaldi`);
if (kaldi.length) { for (const k of kaldi) console.log('  KALDI ' + k); process.exit(1); }
