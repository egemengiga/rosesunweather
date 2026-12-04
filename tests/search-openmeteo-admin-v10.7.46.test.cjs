const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

function block(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const brace = html.indexOf('{', start);
  let depth = 0, quote = null, escaped = false, templateDepth = 0;
  for (let i = brace; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (c === '\\') { escaped = true; continue; }
      if (quote === '`' && c === '$' && html[i + 1] === '{') { templateDepth++; i++; continue; }
      if (quote === '`' && c === '}' && templateDepth) { templateDepth--; continue; }
      if (c === quote && !templateDepth) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`${name} block did not close`);
}

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(`
  ${block('normalizeSearchText')}
  ${block('cleanLocationPart')}
  ${block('uniqueLocationParts')}
  ${block('buildLocationLabel')}
  ${block('openMeteoPlaceToResult')}
  ${block('nominatimPlaceToResult')}
  ${block('isAdministrativeSearchResult')}
  ${block('isSettlementSearchResult')}
  ${block('searchResultDistanceKm')}
  ${block('suppressShadowedAdministrativeCentroids')}
  this.f = {
    openMeteoPlaceToResult,
    nominatimPlaceToResult,
    isAdministrativeSearchResult,
    isSettlementSearchResult,
    suppressShadowedAdministrativeCentroids
  };
`, sandbox);

// Real regression coordinates from the Isparta bug report:
// 37.9465, 30.9602 is the province centroid, not Isparta city centre.
const ispartaProvince = sandbox.f.openMeteoPlaceToResult({
  name: 'Isparta', latitude: 37.9465, longitude: 30.9602,
  feature_code: 'ADM1', country_code: 'TR', country: 'Türkiye', admin1: 'Isparta',
  population: 446000, timezone: 'Europe/Istanbul'
});

const ispartaCity = sandbox.f.openMeteoPlaceToResult({
  name: 'Isparta', latitude: 37.764444, longitude: 30.552222,
  feature_code: 'PPLA', country_code: 'TR', country: 'Türkiye', admin1: 'Isparta',
  admin2: 'Isparta Merkez', population: 172334, timezone: 'Europe/Istanbul'
});

assert.equal(ispartaProvince.featureCode, 'ADM1');
assert.equal(ispartaProvince.type, 'administrative');
assert.equal(ispartaProvince.category, 'boundary');
assert.equal(sandbox.f.isAdministrativeSearchResult(ispartaProvince), true,
  'Open-Meteo ADM1 must be administrative');
assert.equal(sandbox.f.isSettlementSearchResult(ispartaProvince), false,
  'Open-Meteo ADM1 must never be treated as a settlement');

assert.equal(ispartaCity.featureCode, 'PPLA');
assert.equal(ispartaCity.type, 'city');
assert.equal(sandbox.f.isAdministrativeSearchResult(ispartaCity), false);
assert.equal(sandbox.f.isSettlementSearchResult(ispartaCity), true,
  'Open-Meteo PPL* must be treated as a settlement');

const withCity = sandbox.f.suppressShadowedAdministrativeCentroids([ispartaProvince, ispartaCity]);
assert.equal(withCity.length, 1, 'same-name Isparta province centroid must be suppressed when city exists');
assert.ok(Math.abs(withCity[0].latitude - 37.764444) < 1e-6);
assert.ok(Math.abs(withCity[0].longitude - 30.552222) < 1e-6);

// Browser screenshot fallback: if the populated-place record is absent but
// Nominatim returns "Isparta Merkez, Isparta" at the city point, the broad ADM1
// centroid must still be hidden in Turkey.
const ispartaCentralDistrict = sandbox.f.nominatimPlaceToResult({
  name: 'Isparta Merkez', type: 'administrative', category: 'boundary', importance: 0.53,
  lat: '37.764444', lon: '30.552222',
  address: {
    county: 'Isparta Merkez', province: 'Isparta', state: 'Isparta',
    country: 'Türkiye', country_code: 'tr'
  }
});
const centralFallback = sandbox.f.suppressShadowedAdministrativeCentroids([
  ispartaProvince, ispartaCentralDistrict
]);
assert.equal(centralFallback.length, 1,
  'TR <province> Merkez fallback must shadow the broad province centroid');
assert.equal(centralFallback[0].name, 'Isparta Merkez');

// Safety rails: do not globally ban administrative regions.
assert.equal(
  sandbox.f.suppressShadowedAdministrativeCentroids([ispartaProvince]).length,
  1,
  'province must remain selectable when no better local candidate exists'
);

const washingtonState = {
  source: 'nominatim', name: 'Washington', type: 'administrative', category: 'boundary',
  admin1: 'Washington', country: 'United States', countryCode: 'US',
  latitude: 47.4, longitude: -120.7
};
const washingtonCentral = {
  source: 'nominatim', name: 'Washington Central', type: 'administrative', category: 'boundary',
  admin1: 'Washington', admin2: 'Washington Central', country: 'United States', countryCode: 'US',
  latitude: 47.5, longitude: -120.6
};
assert.equal(
  sandbox.f.suppressShadowedAdministrativeCentroids([washingtonState, washingtonCentral]).length,
  2,
  'TR-only central-district fallback must not affect other countries'
);

console.log('v10.7.46 Open-Meteo administrative geocoding guard: PASS');
