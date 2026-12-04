#!/usr/bin/env node
/**
 * v10.8.69 — ARAMADA POI ADI KORUNUR (agsiz).
 *
 * Saha (maintainer 03.10.2026 13:35): "Ağrı dağı milli parkı" aramasi listede ve
 * kart basliginda yalniz "Iğdır" gosteriyordu; harita/koordinat dogruydu.
 * Neden: nominatimPlaceToResult yerlesim olmayan adaylarda etiketi yalniz adres
 * zincirinden kuruyor, place.name dusuyordu. Ayni turda bulunan kardes hatalar:
 *   - Nominatim ayni parki bazen leisure=nature_reserve dondurur; leisure
 *     sinifi tamamen yasak oldugu icin Kackar/Banff aramasi bos donuyordu.
 *   - Il ipucu etikette ALT DIZE araniyordu: "Van" ipucu Heggadadevanakote
 *     icinde eslesiyor, "Van Gölü" Hindistandaki Golur koyune gidiyordu.
 *   - Il ipucu sorgudan dusurulunce "Ağrı Dağı" kendi adiyla eslesemiyor,
 *     Afyondaki Dagilgan koyu one geciyordu.
 *
 * Sabitler gercek saglayici yanitlarindan alinmistir (03.10.2026). Fonksiyonlar
 * URETIM kodundan cikarilir (tests/lib/arama-motoru.cjs); ag cagrisi yoktur.
 * Siralama gercek akisla aynidir: dedupe -> filtre -> skor -> centroid -> sirala.
 */
'use strict';
const path = require('node:path');
const { motorYukle } = require('./lib/arama-motoru.cjs');

const KOK = path.resolve(__dirname, '..');
const api = motorYukle(KOK, 'tr');

let gecen = 0;
const hatalar = [];
function kontrol(ad, kosul, ayrinti = '') {
  if (kosul) { gecen++; return; }
  hatalar.push(`${ad}${ayrinti ? ' — ' + ayrinti : ''}`);
}

function sirala(sorgu, omHam, nomHam) {
  const ph = api.detectProvinceHint(sorgu);
  const pq = api.removeProvinceFromQuery(sorgu, ph);
  const liste = [
    ...omHam.map(p => api.openMeteoPlaceToResult(p, sorgu, ph)),
    ...nomHam.map(api.nominatimPlaceToResult)
  ];
  return api.suppressShadowedAdministrativeCentroids(
    api.dedupeSearchResults(liste, pq)
      .filter(api.isAllowedSearchResult)
      .map(i => api.scoreSearchResult(i, sorgu, ph, pq))
  ).sort((a, b) => b.score - a.score);
}

// ── Gercek saglayici kayitlari ──────────────────────────────────────────
const NOM_AGRI_MP_SINIR = {
  name: 'Ağrı Dağı Millî Parkı', category: 'boundary', type: 'national_park',
  lat: '39.6810', lon: '44.2920', importance: 0.27,
  address: { national_park: 'Ağrı Dağı Millî Parkı', province: 'Iğdır', region: 'Doğu Anadolu Bölgesi', country: 'Türkiye', country_code: 'tr' }
};
const NOM_AGRI_MP_REZERV = { ...NOM_AGRI_MP_SINIR, category: 'leisure', type: 'nature_reserve',
  address: { nature_reserve: 'Ağrı Dağı Millî Parkı', province: 'Iğdır', country: 'Türkiye', country_code: 'tr' } };
const NOM_KACKAR_REZERV = {
  name: 'Kaçkar Dağları Millî Parkı', category: 'leisure', type: 'nature_reserve',
  lat: '40.8316', lon: '41.0873', importance: 0.28,
  address: { nature_reserve: 'Kaçkar Dağları Millî Parkı', province: 'Rize', country: 'Türkiye', country_code: 'tr' }
};
const NOM_SEHIR_PARKI = {
  name: 'Gençlik Parkı', category: 'leisure', type: 'park', lat: '39.9390', lon: '32.8510', importance: 0.3,
  address: { park: 'Gençlik Parkı', county: 'Altındağ', province: 'Ankara', country: 'Türkiye', country_code: 'tr' }
};
const NOM_AGRI_DAGI = {
  name: 'Ağrı Dağı', category: 'natural', type: 'volcano', lat: '39.7019346', lon: '44.2983964', importance: 0.5493,
  address: { volcano: 'Ağrı Dağı', city: 'Iğdır', province: 'Iğdır', country: 'Türkiye', country_code: 'tr' }
};
const NOM_VAN_GOLU = {
  name: 'Van Gölü', category: 'water', type: 'lake', lat: '38.6562775', lon: '42.8073689', importance: 0.5495,
  address: { lake: 'Van Gölü', province: 'Bitlis', country: 'Türkiye', country_code: 'tr' }
};
const NOM_ULUDAG_SINIR = {
  name: 'Uludağ Millî Parkı', category: 'boundary', type: 'national_park', lat: '40.1115893', lon: '29.1499337', importance: 0.2703,
  address: { national_park: 'Uludağ Millî Parkı', province: 'Bursa', country: 'Türkiye', country_code: 'tr' }
};
const NOM_YELLOWSTONE = {
  name: 'Yellowstone National Park', category: 'leisure', type: 'nature_reserve', lat: '44.6200885', lon: '-110.5606893', importance: 0.6002,
  address: { nature_reserve: 'Yellowstone National Park', state: 'Wyoming', country: 'Amerika Birleşik Devletleri', country_code: 'us' }
};
const NOM_IGDIR_IL = {
  name: 'Iğdır', category: 'boundary', type: 'administrative', lat: '39.8945292', lon: '43.9427459', importance: 0.5769,
  address: { province: 'Iğdır', country: 'Türkiye', country_code: 'tr' }
};
const NOM_BANDIRMA = {
  name: 'Bandırma', category: 'place', type: 'town', lat: '40.3520', lon: '27.9767', importance: 0.45,
  address: { town: 'Bandırma', county: 'Bandırma', province: 'Balıkesir', country: 'Türkiye', country_code: 'tr' }
};
const NOM_ADSIZ_ZIRVE = {
  name: '', category: 'natural', type: 'peak', lat: '40.0700', lon: '29.2200', importance: 0.1,
  address: { village: 'Kirazlıyayla', county: 'Osmangazi', province: 'Bursa', country: 'Türkiye', country_code: 'tr' }
};

const OM_ULUDAG_MP = { name: 'Uludağ Milli Parkı', feature_code: 'PRK', admin1: 'Bursa İli', admin2: 'Osmangazi',
  country: 'Türkiye Cumhuriyeti', country_code: 'TR', latitude: 40.08553, longitude: 29.16754, timezone: 'Europe/Istanbul' };
const OM_GOLUR = { name: 'Golur', feature_code: 'PPL', admin1: 'State of Karnataka', admin2: 'Mysore', admin3: 'Heggadadevanakote Taluk',
  country: 'Hindistan', country_code: 'IN', latitude: 11.87623, longitude: 76.17733, timezone: 'Asia/Kolkata' };
const OM_DAGILGAN = { name: 'Dağılgan', feature_code: 'PPL', admin1: 'Afyonkarahisar', admin2: 'Emirdağ İlçesi',
  country: 'Türkiye Cumhuriyeti', country_code: 'TR', latitude: 39.03683, longitude: 31.2149, population: 85, timezone: 'Europe/Istanbul' };
const OM_YELLOWSTONE = { name: 'Yellowstone National Park', feature_code: 'PRK', admin1: 'Wyoming', admin2: 'Park County',
  country: 'Amerika Birleşik Devletleri', country_code: 'US', latitude: 44.42796, longitude: -110.58846, timezone: 'America/Denver' };

// ── 1) Etiket: POI adi basta, koordinat aynen ───────────────────────────
{
  const r = api.nominatimPlaceToResult(NOM_AGRI_MP_SINIR);
  kontrol('Ağrı Dağı MP etiketi ad + il', r.label === 'Ağrı Dağı Millî Parkı, Iğdır', `label="${r.label}"`);
  kontrol('Ağrı Dağı MP etiketi yalniz Iğdır degil', r.label !== 'Iğdır');
  kontrol('Ağrı Dağı MP koordinati degismez', r.latitude === 39.681 && r.longitude === 44.292, `${r.latitude},${r.longitude}`);
  kontrol('Ağrı Dağı MP poi=true', r.poi === true);
  kontrol('Ağrı Dağı MP siralama etiketi eski adres etiketi', r.matchLabel === 'Iğdır', `matchLabel="${r.matchLabel}"`);
  kontrol('Ağrı Dağı MP alt satir il + ulke', r.subtitle === 'Iğdır, Türkiye', `subtitle="${r.subtitle}"`);
}
{
  const r = api.nominatimPlaceToResult(NOM_VAN_GOLU);
  kontrol('Van Gölü etiketi ad + il', r.label === 'Van Gölü, Bitlis', `label="${r.label}"`);
  const h = api.nominatimPlaceToResult({ name: 'İstanbul Havalimanı', category: 'aeroway', type: 'aerodrome', lat: '41.2753', lon: '28.7519', importance: 0.5,
    address: { aeroway: 'İstanbul Havalimanı', village: 'Yeniköy', county: 'Arnavutköy', province: 'İstanbul', country: 'Türkiye', country_code: 'tr' } });
  kontrol('Havalimani etiketi ad + ilce + il (koy adi degil)', h.label === 'İstanbul Havalimanı, Arnavutköy, İstanbul', `label="${h.label}"`);
}

// ── 2) Yerlesim ve idari adaylarin etiketi DEGISMEZ ─────────────────────
{
  const il = api.nominatimPlaceToResult(NOM_IGDIR_IL);
  kontrol('Idari il adayi etiketi aynen (Iğdır)', il.label === 'Iğdır', `label="${il.label}"`);
  kontrol('Idari il adayi poi degil', il.poi === false);
  const b = api.nominatimPlaceToResult(NOM_BANDIRMA);
  kontrol('Yerlesim adayi etiketi adla baslar', b.label.startsWith('Bandırma'), `label="${b.label}"`);
  kontrol('Yerlesim adayi poi degil, matchLabel = label', b.poi === false && b.matchLabel === b.label);
  const z = api.nominatimPlaceToResult(NOM_ADSIZ_ZIRVE);
  kontrol('Adsiz POI eski adres etiketine duser', z.label === 'Kirazlıyayla, Osmangazi, Bursa', `label="${z.label}"`);
}

// ── 3) Filtre: nature_reserve serbest, sehir parki yasak ────────────────
kontrol('leisure=nature_reserve (Kaçkar) filtreden gecer',
  api.isAllowedSearchResult(api.nominatimPlaceToResult(NOM_KACKAR_REZERV)) === true);
kontrol('leisure=park (sehir parki) yasak kalir',
  api.isAllowedSearchResult(api.nominatimPlaceToResult(NOM_SEHIR_PARKI)) === false);
{
  const l = sirala('Kaçkar Dağları Milli Parkı', [], [NOM_KACKAR_REZERV]);
  kontrol('Kaçkar MP aramasi bos donmez', l.length === 1 && l[0].label === 'Kaçkar Dağları Millî Parkı, Rize',
    l.map(x => x.label).join(' | ') || '(bos)');
}

// ── 4) Kullanicinin vakasi: liste/kart basligi ──────────────────────────
for (const nom of [NOM_AGRI_MP_SINIR, NOM_AGRI_MP_REZERV]) {
  const l = sirala('Ağrı dağı milli parkı', [], [nom]);
  kontrol(`Ağrı dağı milli parkı ilk sonuc (${nom.type})`,
    l[0] && l[0].label === 'Ağrı Dağı Millî Parkı, Iğdır' && l[0].latitude === 39.681,
    l.map(x => x.label).join(' | ') || '(bos)');
}

// ── 5) Uludağ regresyonu: OM kaydi korunur, park tek satir ──────────────
{
  const l = sirala('Uludağ milli parkı', [OM_ULUDAG_MP], [NOM_ULUDAG_SINIR]);
  kontrol('Uludağ MP ilk sonuc onceki OM kaydi',
    l[0] && l[0].source === 'openmeteo' && l[0].label === 'Uludağ Milli Parkı, Osmangazi, Bursa İli' && l[0].latitude === 40.08553,
    l.map(x => `${x.source}:${x.label}`).join(' | '));
  kontrol('Uludağ MP tek satir (yakin ayni adli POI birlesir)', l.length === 1, `${l.length} satir`);
}
{
  const l = sirala('Yellowstone National Park', [OM_YELLOWSTONE], [NOM_YELLOWSTONE]);
  kontrol('Yellowstone ilk sonuc onceki OM noktasi (21 km)',
    l[0] && l[0].source === 'openmeteo' && l[0].latitude === 44.42796, l.map(x => `${x.source}:${x.label}`).join(' | '));
  kontrol('Yellowstone tek satir', l.length === 1, `${l.length} satir`);
}

// ── 6) Il ipucu: kelime siniri + tam ad ─────────────────────────────────
{
  const l = sirala('Van Gölü', [OM_GOLUR], [NOM_VAN_GOLU]);
  kontrol('Van Gölü ilk sonuc gol (Hindistan Golur degil)', l[0] && l[0].label === 'Van Gölü, Bitlis',
    l.map(x => `${x.label} (${Math.round(x.score)})`).join(' | '));
  const golur = l.find(x => x.name === 'Golur');
  kontrol('Golur il ipucu puani almaz (Heggadadevanakote icinde van alt dizesi)', golur && golur.score < 160,
    golur ? `puan ${golur.score}` : 'Golur yok');
}
{
  const l = sirala('Ağrı Dağı', [OM_DAGILGAN], [NOM_AGRI_DAGI]);
  kontrol('Ağrı Dağı ilk sonuc volkan (Afyon Dağılgan degil)', l[0] && l[0].label === 'Ağrı Dağı, Iğdır' && l[0].latitude === 39.7019346,
    l.map(x => `${x.label} (${Math.round(x.score)})`).join(' | '));
}
{
  // Negatif: il adi tek basina sorguda il merkezi yine birinci.
  const omIgdir = { name: 'Iğdır', feature_code: 'PPLA', admin1: 'Iğdır', country: 'Türkiye Cumhuriyeti', country_code: 'TR',
    latitude: 39.92371, longitude: 44.045, population: 75927, timezone: 'Europe/Istanbul' };
  const l = sirala('Iğdır', [omIgdir], [NOM_IGDIR_IL, NOM_AGRI_DAGI, NOM_AGRI_MP_SINIR]);
  kontrol('Iğdır aramasi il merkezi birinci (POI one gecmez)', l[0] && l[0].latitude === 39.92371,
    l.map(x => `${x.label} (${Math.round(x.score)})`).join(' | '));
}

// ── 7) Kaynak hijyeni: fonksiyon ici yorumlarda tirnak yok ──────────────
{
  const fs = require('node:fs');
  const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
  // "// v10.8.69" ile baslayan her yorum blogu ve onu izleyen ardisik yorum satirlari.
  const satirlar = html.split('\n');
  const bloklar = [];
  for (let i = 0; i < satirlar.length; i++) {
    if (!/^\s*\/\/ v10\.8\.69/.test(satirlar[i])) continue;
    for (let j = i; j < satirlar.length && /^\s*\/\//.test(satirlar[j]); j++) bloklar.push(satirlar[j]);
  }
  kontrol('v10.8.69 yorumlari bulundu', bloklar.length >= 10, `${bloklar.length} satir`);
  const tirnakli = bloklar.filter(s => /["'`]/.test(s));
  kontrol('v10.8.69 fonksiyon ici yorumlarinda tirnak/kesme yok', tirnakli.length === 0, tirnakli.join(' / '));
}

const toplam = gecen + hatalar.length;
if (hatalar.length) {
  console.error(`v10.8.69 arama POI adi: FAIL (${hatalar.length}/${toplam})`);
  hatalar.forEach(h => console.error('  ✗ ' + h));
  process.exit(1);
}
console.log(`v10.8.69 arama POI adi: PASS (${gecen} kontrol)`);
