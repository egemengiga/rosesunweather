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
  ${block('nominatimPlaceToResult')}
  ${block('isAdministrativeSearchResult')}
  ${block('isSettlementSearchResult')}
  ${block('searchResultDistanceKm')}
  ${block('suppressShadowedAdministrativeCentroids')}
  this.f = { nominatimPlaceToResult, isAdministrativeSearchResult, suppressShadowedAdministrativeCentroids };
`, sandbox);

const cityRaw = {
  name: 'Malatya', type: 'city', category: 'place', importance: 0.62,
  lat: '38.34872', lon: '38.31907',
  address: {
    city: 'Malatya', city_district: 'Battalgazi', province: 'Malatya', state: 'Malatya',
    country: 'Türkiye', country_code: 'tr'
  }
};
const adminRaw = {
  name: 'Malatya', type: 'administrative', category: 'boundary', importance: 0.55,
  lat: '38.48202', lon: '38.10354',
  address: { province: 'Malatya', state: 'Malatya', country: 'Türkiye', country_code: 'tr' }
};

const city = sandbox.f.nominatimPlaceToResult(cityRaw);
const admin = sandbox.f.nominatimPlaceToResult(adminRaw);
assert.match(city.label, /^Malatya(?:,|$)/, 'real city result must lead with the searched city name');
assert.doesNotMatch(city.label, /^Battalgazi,\s*Malatya/, 'district must not hide the actual city name');

const malatyaFiltered = sandbox.f.suppressShadowedAdministrativeCentroids([city, admin]);
assert.equal(malatyaFiltered.length, 1, 'same-name nearby administrative centroid must be suppressed');
assert.equal(malatyaFiltered[0].type, 'city');
assert.ok(Math.abs(malatyaFiltered[0].latitude - 38.34872) < 1e-6);
assert.ok(Math.abs(malatyaFiltered[0].longitude - 38.31907) < 1e-6);

// Nominatim may expose the same province centroid as type=state/category=place
// instead of type=administrative/category=boundary. v10.7.41 must still
// recognize it as administrative-like for the narrow shadow-suppression rule.
const adminStateRaw = {
  name: 'Malatya', type: 'state', category: 'place', importance: 0.55,
  lat: '38.48202', lon: '38.10354',
  address: { province: 'Malatya', state: 'Malatya', country: 'Türkiye', country_code: 'tr' }
};
const adminState = sandbox.f.nominatimPlaceToResult(adminStateRaw);
assert.equal(sandbox.f.isAdministrativeSearchResult(adminState), true, 'state/province-style centroid must be administrative-like');
const malatyaStateFiltered = sandbox.f.suppressShadowedAdministrativeCentroids([city, adminState]);
assert.equal(malatyaStateFiltered.length, 1, 'same-name nearby state/province centroid must be removed');
assert.equal(malatyaStateFiltered[0].type, 'city');

// Administrative results are not banned globally: without a real same-name settlement they remain selectable.
assert.equal(sandbox.f.suppressShadowedAdministrativeCentroids([admin]).length, 1);

// A distant same-name place in the same country must not hide a legitimate administrative region.
const washingtonCity = {
  source: 'nominatim', name: 'Washington', type: 'city', category: 'place',
  admin1: 'District of Columbia', country: 'United States', countryCode: 'US',
  latitude: 38.9072, longitude: -77.0369
};
const washingtonState = {
  source: 'nominatim', name: 'Washington', type: 'administrative', category: 'boundary',
  admin1: 'Washington', country: 'United States', countryCode: 'US',
  latitude: 47.4, longitude: -120.7
};
assert.equal(
  sandbox.f.suppressShadowedAdministrativeCentroids([washingtonCity, washingtonState]).length,
  2,
  'distant same-name administrative regions must remain available'
);

// Same name across countries must never cross-suppress.
const georgiaCountryLikeAdmin = {
  source: 'nominatim', name: 'Georgia', type: 'administrative', category: 'boundary',
  admin1: 'Georgia', country: 'United States', countryCode: 'US', latitude: 32.7, longitude: -83.2
};
const georgiaOtherCountryCity = {
  source: 'nominatim', name: 'Georgia', type: 'city', category: 'place',
  admin1: 'Tbilisi', country: 'Georgia', countryCode: 'GE', latitude: 41.7, longitude: 44.8
};
assert.equal(
  sandbox.f.suppressShadowedAdministrativeCentroids([georgiaCountryLikeAdmin, georgiaOtherCountryCity]).length,
  2,
  'country mismatch must prevent suppression'
);

const searchLocation = block('searchLocation');
assert.match(searchLocation, /suppressShadowedAdministrativeCentroids\(/, 'search pipeline must apply administrative-centroid guard');
assert.match(searchLocation, /\.sort\(\(a, b\) => b\.score - a\.score\)/, 'existing ranking must remain intact after the guard');

console.log('v10.7.41 search administrative-centroid guard: PASS');
