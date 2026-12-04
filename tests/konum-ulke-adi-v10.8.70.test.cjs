#!/usr/bin/env node
/**
 * v10.8.70 — GLOBAL KONUM BASLIGINDA ULKE ADI (agsiz).
 *
 * Saha (maintainer 03.10.2026 14:36): TR konumlarda mahalle/ilce/il basligi guzel
 * ("Marmarakoy, Bandırma, Balıkesir"), TR disinda ulke yok: kart basligi yalniz
 * "Bremen", "Berlin". Istek: "Bremen, Almanya"; TR hiyerarsisi bozulmasin; ek
 * istek olmasin; arama siralamasi (bremen -> en meshur Bremen) degismesin.
 *
 * Kontroller:
 *   1) konumBasliginaUlkeEkle: TR/EN/DE ulke adi, TR degismez, tekrar yok, yedek.
 *   2) GPS ters geocode (Nominatim + BigDataCloud) sahte yanitla: TR etiketi
 *      birebir ayni, TR disi ulke ekli; ek istek sayisi 1 (ayni yanit).
 *   3) Arama: liste basligi place.label (degismedi), secilen baslik ulkeli.
 * Fonksiyonlar URETIM kodundan cikarilir; ag cagrisi yoktur.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');

function cikar(kaynak, ad) {
  let bas = kaynak.indexOf(`async function ${ad}(`);
  if (bas < 0) bas = kaynak.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(`fonksiyon bulunamadi: ${ad}`);
  let i = kaynak.indexOf('{', bas), d = 0;
  for (let j = i; j < kaynak.length; j++) {
    if (kaynak[j] === '{') d++;
    else if (kaynak[j] === '}' && --d === 0) return kaynak.slice(bas, j + 1);
  }
  throw new Error(`govde kapanmadi: ${ad}`);
}

let gecen = 0;
const hatalar = [];
function kontrol(ad, kosul, ayrinti = '') {
  if (kosul) { gecen++; return; }
  hatalar.push(`${ad}${ayrinti ? ' — ' + ayrinti : ''}`);
}

// Sahte ag: ters geocode saglayicilari icin URL -> yanit. Istek sayisi da sayilir.
const sahteYanitlar = [];
let istekSayisi = 0;
const kutu = {};
Function('sahteYanitlar', 'sayac', `
  const SUPPORTED_LANGUAGES = ["tr", "en", "de"];
  let activeLanguage = "tr";
  const ghUlkeAdiSozlukleri = new Map();
  const fetch = async (url) => {
    sayac();
    const y = sahteYanitlar.find(x => url.includes(x.anahtar));
    return { ok: Boolean(y), json: async () => (y ? y.govde : {}) };
  };
  ${['normalizeSearchText', 'cleanLocationPart', 'uniqueLocationParts', 'buildLocationLabel', 'ghUlkeAdi',
    'konumBasliginaUlkeEkle', 'reverseGeocodeWithNominatim', 'reverseGeocodeWithBigDataCloud'].map(a => cikar(html, a)).join('\n')}
  this.api = { konumBasliginaUlkeEkle, reverseGeocodeWithNominatim, reverseGeocodeWithBigDataCloud };
`).call(kutu, sahteYanitlar, () => { istekSayisi++; });
const api = kutu.api;
const E = (label, kod, yedek, dil) => api.konumBasliginaUlkeEkle(label, kod, yedek, dil);

// ── 1) Baslik kurali ────────────────────────────────────────────────────
kontrol('Bremen TR', E('Bremen', 'DE', 'Deutschland', 'tr') === 'Bremen, Almanya', E('Bremen', 'DE', 'Deutschland', 'tr'));
kontrol('Bremen EN', E('Bremen', 'DE', 'Almanya', 'en') === 'Bremen, Germany', E('Bremen', 'DE', 'Almanya', 'en'));
kontrol('Bremen DE', E('Bremen', 'DE', 'Almanya', 'de') === 'Bremen, Deutschland', E('Bremen', 'DE', 'Almanya', 'de'));
kontrol('Venedik bolge korunur + ulke', E('Venedik, Veneto', 'IT', 'Italia', 'tr') === 'Venedik, Veneto, İtalya', E('Venedik, Veneto', 'IT', 'Italia', 'tr'));
kontrol('Berlin TR', E('Berlin', 'DE', '', 'tr') === 'Berlin, Almanya');
kontrol('Kucuk harf ulke kodu (Nominatim de)', E('Mitte, Bremen', 'de', '', 'tr') === 'Mitte, Bremen, Almanya');
kontrol('Saglayici ulke metni yanlis dilde olsa da arayuz dili kullanilir',
  E('London, England', 'GB', 'United Kingdom', 'tr') === 'London, England, Birleşik Krallık');
kontrol('TR: Marmarakoy hiyerarsisi aynen', E('Marmarakoy, Bandırma, Balıkesir', 'TR', 'Türkiye', 'tr') === 'Marmarakoy, Bandırma, Balıkesir');
kontrol('TR: Bandırma aynen (EN arayuz)', E('Bandırma, Balıkesir', 'TR', 'Turkey', 'en') === 'Bandırma, Balıkesir');
kontrol('TR: kucuk harf tr kodu da aynen', E('Paşakonak, Bandırma, Balıkesir', 'tr', 'Türkiye', 'tr') === 'Paşakonak, Bandırma, Balıkesir');
kontrol('Ulke zaten etikette: Singapur tekrar edilmez', E('Singapur', 'SG', 'Singapur', 'tr') === 'Singapur', E('Singapur', 'SG', 'Singapur', 'tr'));
kontrol('Ulke zaten etikette (yedek adla): tekrar yok', E('Luxembourg, Luxembourg', 'LU', 'Luxembourg', 'en') === 'Luxembourg, Luxembourg');
kontrol('Ulke kodu yok: degismez', E('Bremen', '', 'Almanya', 'tr') === 'Bremen');
kontrol('Gecersiz ulke kodu: degismez', E('Bremen', 'DEU', 'Almanya', 'tr') === 'Bremen');
kontrol('Sozlukte olmayan kod: saglayici adi yedek', E('Yer', 'QQ', 'Pseudoland', 'tr') === 'Yer, Pseudoland', E('Yer', 'QQ', 'Pseudoland', 'tr'));
kontrol('Bos etiket: bos kalir', E('', 'DE', 'Almanya', 'tr') === '');

// ── 2) GPS ters geocode (sahte yanitla) ──────────────────────────────────
(async () => {
  sahteYanitlar.length = 0;
  sahteYanitlar.push({ anahtar: 'nominatim.openstreetmap.org/reverse?format=jsonv2&lat=40.3531', govde: {
    address: { neighbourhood: 'Marmarakoy', town: 'Bandırma', county: 'Bandırma', province: 'Balıkesir', country: 'Türkiye', country_code: 'tr' } } });
  sahteYanitlar.push({ anahtar: 'nominatim.openstreetmap.org/reverse?format=jsonv2&lat=53.0758', govde: {
    address: { suburb: 'Mitte', city: 'Bremen', state: 'Bremen', country: 'Almanya', country_code: 'de' } } });
  sahteYanitlar.push({ anahtar: 'api-bdc.io/data/reverse-geocode-client?latitude=53.0758', govde: {
    locality: 'Mitte', city: 'Bremen', principalSubdivision: 'Bremen', countryCode: 'DE', countryName: 'Almanya', localityInfo: {} } });
  sahteYanitlar.push({ anahtar: 'api-bdc.io/data/reverse-geocode-client?latitude=40.3531', govde: {
    locality: 'Bandırma', city: 'Bandırma', principalSubdivision: 'Balıkesir', countryCode: 'TR', countryName: 'Türkiye', localityInfo: {} } });

  istekSayisi = 0;
  const nTr = await api.reverseGeocodeWithNominatim(40.3531, 27.9763, 'tr');
  kontrol('GPS Nominatim TR aynen', nTr === 'Marmarakoy, Bandırma, Balıkesir', nTr);
  const nDe = await api.reverseGeocodeWithNominatim(53.0758, 8.8072, 'tr');
  kontrol('GPS Nominatim Bremen ulkeli', nDe === 'Mitte, Bremen, Almanya', nDe);
  const nEn = await api.reverseGeocodeWithNominatim(53.0758, 8.8072, 'en');
  kontrol('GPS Nominatim Bremen EN ulkesi Germany', nEn === 'Mitte, Bremen, Germany', nEn);
  const bDe = await api.reverseGeocodeWithBigDataCloud(53.0758, 8.8072, 'tr');
  kontrol('GPS BigDataCloud Bremen ulkeli', bDe === 'Mitte, Bremen, Almanya', bDe);
  const bTr = await api.reverseGeocodeWithBigDataCloud(40.3531, 27.9763, 'tr');
  kontrol('GPS BigDataCloud TR aynen', bTr === 'Bandırma, Balıkesir', bTr);
  kontrol('Ek istek yok: her ters geocode tek istek', istekSayisi === 5, `istek ${istekSayisi}`);
  const bos = await api.reverseGeocodeWithNominatim(1, 1, 'tr').catch(e => 'HATA:' + e.message);
  kontrol('Basarisiz yanit eski davranis (hata firlatir)', String(bos).startsWith('HATA:'), String(bos));

  // ── 3) Arama: liste basligi degismedi, secim ulkeli ──────────────────
  const arama = cikar(html, 'searchLocation');
  kontrol('Liste basligi hala place.label', /title\.textContent = place\.label;/.test(arama));
  kontrol('Secim basligi konumBasliginaUlkeEkle ile',
    /const manualLabel = konumBasliginaUlkeEkle\(place\.label, place\.countryCode, place\.country\);/.test(arama));
  for (const ad of ['ghUlkeAdi', 'konumBasliginaUlkeEkle']) {
    kontrol(`${ad} ag cagrisi yapmaz`, !/\bfetch\s*\(|XMLHttpRequest/.test(cikar(html, ad)));
  }

  // ── 4) Fonksiyon ici v10.8.70 yorumlarinda tirnak yok ───────────────
  const satirlar = html.split('\n').filter(s => /^\s*\/\/ v10\.8\.70/.test(s));
  kontrol('v10.8.70 satir ici yorumlari bulundu', satirlar.length >= 3, `${satirlar.length}`);
  kontrol('v10.8.70 satir ici yorumlarinda tirnak yok', satirlar.every(s => !/["'`]/.test(s)), satirlar.join(' / '));

  const toplam = gecen + hatalar.length;
  if (hatalar.length) {
    console.error(`v10.8.70 konum ulke adi: FAIL (${hatalar.length}/${toplam})`);
    hatalar.forEach(h => console.error('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`v10.8.70 konum ulke adi: PASS (${gecen} kontrol)`);
})().catch(e => { console.error(e); process.exit(1); });
