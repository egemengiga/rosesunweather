const assert = require('node:assert/strict');
const path = require('node:path');
const { motorYukle } = require('./lib/arama-motoru.cjs');

const KOK = path.resolve(__dirname, '..');
const api = motorYukle(KOK, 'tr');

// 1) Kastamonu regresyonu: GeoNames PPLA kaydi sehir merkezinde olsa bile
// admin2=Cide gibi alt idari veri tasiyabiliyor. Kullaniciya "Kastamonu, Cide"
// diye yanlis bir ilce etiketi sunulmamalidir.
const kastamonu = api.openMeteoPlaceToResult({
  name: 'Kastamonu',
  admin2: 'Cide',
  admin1: 'Kastamonu',
  country: 'Türkiye Cumhuriyeti',
  country_code: 'TR',
  latitude: 41.3781,
  longitude: 33.7753,
  population: 150000,
  feature_code: 'PPLA'
}, 'kastamonu', 'Kastamonu');

assert.match(kastamonu.label, /Kastamonu/i);
assert.doesNotMatch(kastamonu.label, /Cide/i);
assert.doesNotMatch(kastamonu.subtitle, /Cide/i);
assert.equal(kastamonu.featureCode, 'PPLA');

// Normal PPL kayitlarinda alt hiyerarsi ayrintisi kaybolmamalidir; duzeltme
// yalniz PPLC/PPLA merkez semantigine uygulanir.
const normalSettlement = api.openMeteoPlaceToResult({
  name: 'Sampletown',
  admin2: 'Sample County',
  admin1: 'Sample State',
  country: 'Exampleland',
  country_code: 'EX',
  latitude: 10,
  longitude: 20,
  population: 12000,
  feature_code: 'PPL'
}, 'sampletown', '');
assert.match(normalSettlement.label, /Sample County/i);

// 2) Roma/Rome regresyonu: provider diline gore "Roma" yerine "Rome" gelebilir.
// Ayni isimli kucuk bir yerlesimin exact-name puani, ulke baskenti + cok daha
// yuksek nufuslu gercek Roma'yi gecmemeli. Bu sentetik vaka yalniz skorlama
// semantigini kilitler; canli Altin Vaka gercek provider zincirini ayrica dener.
const romaCapital = {
  source: 'openmeteo', name: 'Rome', label: 'Rome, Lazio', subtitle: 'Lazio, Italy',
  admin1: 'Lazio', admin2: '', country: 'Italy', countryCode: 'IT',
  latitude: 41.9028, longitude: 12.4964, population: 2800000, importance: 0,
  featureCode: 'PPLC', type: 'city', category: 'place', score: 0
};
const romaSmall = {
  source: 'openmeteo', name: 'Roma', label: 'Roma, Sample Province', subtitle: 'Sample Province',
  admin1: 'Sample Province', admin2: '', country: 'Exampleland', countryCode: 'EX',
  latitude: 50, longitude: 20, population: 5000, importance: 0,
  featureCode: 'PPL', type: 'city', category: 'place', score: 0
};

for (const query of ['Roma', 'Rome', 'Rom']) {
  const capital = api.scoreSearchResult({ ...romaCapital }, query, '', query);
  const small = api.scoreSearchResult({ ...romaSmall }, query, '', query);
  assert.ok(capital.score > small.score,
    `${query}: gercek Roma baskenti kucuk ayni-isimli yerlesimden yuksek puan almali (${capital.score} <= ${small.score})`);
}

// Nitelikli sorguda (iki+ token) PPLC tie-break bonusu devreye girmemeli.
const bareCapital = api.scoreSearchResult({ ...romaCapital }, 'Rome', '', 'Rome');
const qualifiedCapital = api.scoreSearchResult({ ...romaCapital }, 'Rome Italy', '', 'Rome Italy');
assert.ok(bareCapital.score > qualifiedCapital.score,
  'PPLC bonusu ciplak yer sorgusuna ozgu kalmali; nitelikli sorguyu ezmemeli');

console.log('v10.7.48 search label/ranking semantics: PASS');
