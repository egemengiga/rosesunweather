const assert = require('node:assert/strict');
const path = require('node:path');
const { motorYukle } = require('./lib/arama-motoru.cjs');

const KOK = path.resolve(__dirname, '..');

function api(dil) { return motorYukle(KOK, dil); }

function om(dil, place, query = place.name) {
  return api(dil).openMeteoPlaceToResult(place, query, '');
}

// v10.7.49 ana regresyonu: Bremen bir PPLA'dir ve admin1 ayni sehri
// yerellestirilmis idari unvanla tekrar edebilir. Baslik TR/EN/DE'de ayni ve
// sade olmali; ayrinti subtitle'da kaybolmamalidir.
const bremenFixtures = {
  tr: {
    name: 'Bremen', admin1: 'Bremen', country: 'Almanya'
  },
  en: {
    name: 'Bremen', admin1: 'Free Hanseatic City of Bremen', country: 'Germany'
  },
  de: {
    name: 'Bremen', admin1: 'Freie Hansestadt Bremen', country: 'Deutschland'
  }
};

for (const [dil, x] of Object.entries(bremenFixtures)) {
  const r = om(dil, {
    ...x,
    country_code: 'DE', latitude: 53.0758, longitude: 8.8072,
    population: 586271, feature_code: 'PPLA'
  }, 'Bremen');
  assert.equal(r.label, 'Bremen', `${dil}: Bremen basligi yalniz "Bremen" olmali`);
  assert.match(r.subtitle, new RegExp(x.admin1.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
    `${dil}: idari ayrinti subtitle'da korunmali`);
}

// Koruma vakalari: admin1 gercek, farkli bir bolge ise BASLIKTAN dusmemeli.
const safeguards = [
  ['tr', { name: 'Paris', admin1: 'Île-de-France', country: 'Fransa', country_code: 'FR', latitude: 48.8566, longitude: 2.3522, feature_code: 'PPLC' }, /Île-de-France/i],
  ['de', { name: 'München', admin1: 'Bayern', country: 'Deutschland', country_code: 'DE', latitude: 48.1351, longitude: 11.5820, feature_code: 'PPLA' }, /Bayern/i],
  ['en', { name: 'Rome', admin1: 'Lazio', country: 'Italy', country_code: 'IT', latitude: 41.9028, longitude: 12.4964, feature_code: 'PPLC' }, /Lazio/i],
  ['en', { name: 'London', admin1: 'England', country: 'United Kingdom', country_code: 'GB', latitude: 51.5074, longitude: -0.1278, feature_code: 'PPLC' }, /England/i]
];
for (const [dil, place, re] of safeguards) {
  const r = om(dil, place, place.name);
  assert.match(r.label, re, `${place.name}: gercek admin1 bilgisi baslikta korunmali`);
}

// Duzeltme sadece PPLC/PPLA icin: normal PPL/PPLA2 ayrintisi degismemeli.
const normal = om('en', {
  name: 'Sampletown', admin2: 'Sample County', admin1: 'Sample State',
  country: 'Exampleland', country_code: 'EX', latitude: 10, longitude: 20,
  feature_code: 'PPL'
}, 'Sampletown');
assert.match(normal.label, /Sample County/i);

// Ranking/dedupe semantigi v10.7.48 ile birebir korunmali. Display label artik
// "Bremen" olsa da matchLabel eski "Bremen, Free Hanseatic City of Bremen"
// degerini tasir. Asagidaki skorlar v10.7.48 paketinden alinmis referanslardir.
const scoringApi = api('en');
const bremenScoreFixture = om('en', {
  name: 'Bremen', admin1: 'Free Hanseatic City of Bremen', country: 'Germany',
  country_code: 'DE', latitude: 53.0758, longitude: 8.8072,
  population: 586271, feature_code: 'PPLA'
}, 'Bremen');
assert.equal(bremenScoreFixture.label, 'Bremen');
assert.match(bremenScoreFixture.matchLabel, /Free Hanseatic City of Bremen/i);
for (const [q, expected] of [
  ['Bremen', 241.44909068338978],
  ['Bremen Germany', 131.44909068338978],
  ['Free Hanseatic City of Bremen', 165.44909068338978]
]) {
  const scored = scoringApi.scoreSearchResult({ ...bremenScoreFixture }, q, '', q);
  assert.ok(Math.abs(scored.score - expected) < 1e-9,
    `${q}: v10.7.48 ranking skoru korunmali (${scored.score} != ${expected})`);
}

console.log('v10.7.49 multilingual high-level-seat label semantics: PASS');
