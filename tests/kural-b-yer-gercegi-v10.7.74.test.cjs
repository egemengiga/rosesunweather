/* v10.7.74 — KURAL B: A-SEVİYESİ YER GERÇEĞİ PRODUCTION'DA
 *
 * HEDEF: doğrudan yer radarı/istasyonu gözlemi (DWD RADOLAN · NOAA MRMS ·
 * ECCC GeoMet · JMA AMeDAS) hero'da yağış gerçeğini bildirebilsin.
 *
 * KRİTİK SINIR: bu yetki, DENEYSEL KARAR KOLUNDAN (yüzde karışımı,
 * `computeExperimentalDecision`) TAMAMEN AYRIDIR. O kol production'da KAPALI
 * kalmalıdır ve bu dosya bunu da ayrıca kilitler.
 *
 * Kapsam kuralı: deneysel kol kapalıyken YALNIZ seviye "A" geçer.
 * B-seviyesi uydu kestirimi (H40B/H63) hero'da yağış gerçeği ilan EDEMEZ.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const precip = require('../reality-precip.js');
const R = precip.RealityPrecip || precip;

let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n += 1; };
const ok = (v, m) => { assert.ok(v, m); n += 1; };

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} bulunamadi`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') { depth -= 1; if (depth === 0) return html.slice(start, i + 1); }
  }
  assert.fail(`${name} sonu bulunamadi`);
}

// --- Kapsam kapisini izole calistir: deneysel bayrak ve localStorage stub ---
function kapiKur({ deneysel, killSwitch = null }) {
  const ctx = {
    localStorage: { getItem: k => (k === 'gh_precip_ground_truth' ? killSwitch : null) },
    precipObservationExperimentalEnabled: () => deneysel
  };
  const src = [
    html.match(/^const GH_GROUND_TRUTH_KILL_SWITCH = .+;$/m)[0],
    functionBlock('precipObservationGroundTruthEnabled'),
    functionBlock('precipHeroEvidenceAllowed')
  ].join('\n');
  vm.runInNewContext(`${src}\nthis.izin = precipHeroEvidenceAllowed;\nthis.acik = precipObservationGroundTruthEnabled;`, ctx);
  return ctx;
}

// 1) PRODUCTION (deneysel kol KAPALI) — yalniz A-seviyesi gecer.
const prod = kapiKur({ deneysel: false });
eq(prod.izin('A'), true, 'A-seviyesi yer gercegi production hero yetkisi almali');
eq(prod.izin('B'), false, 'B-seviyesi uydu kestirimi production hero yetkisi ALMAMALI');
eq(prod.izin('C'), false);
eq(prod.izin('D'), false, 'model seviyesi asla hero gozlemi olamaz');
eq(prod.izin(null), false, 'seviyesi bilinmeyen kanit fail-closed reddedilmeli');
eq(prod.izin(undefined), false);
eq(prod.izin(''), false);

// 2) TEST/DEV (deneysel kol ACIK) — mevcut davranis DEGISMEZ, hepsi gecer.
const test = kapiKur({ deneysel: true });
eq(test.izin('A'), true);
eq(test.izin('B'), true, 'deneysel kolda B-seviyesi eskisi gibi gecebilmeli');
eq(test.izin(null), true, 'deneysel kolda kapsam kapisi daraltma YAPMAZ');

// 3) KILL-SWITCH — deploy beklemeden kapatilabilmeli.
const kapali = kapiKur({ deneysel: false, killSwitch: 'off' });
eq(kapali.acik(), false, 'kill-switch yetkiyi kapatmali');
eq(kapali.izin('A'), false, 'kill-switch acikken A-seviyesi bile gecmemeli');
// Kill-switch YALNIZ production kolunu kapatir; deneysel kol ayri bir karardir.
const kapaliTest = kapiKur({ deneysel: true, killSwitch: 'off' });
eq(kapaliTest.izin('A'), true, 'kill-switch deneysel TEST kolunu etkilememeli');

// 4) localStorage erisilemezse yetki ACIK kalir (depolama yoksa kilitlenme).
const depolamasiz = (() => {
  const ctx = {
    localStorage: { getItem: () => { throw new Error('storage yok'); } },
    precipObservationExperimentalEnabled: () => false
  };
  const src = [
    html.match(/^const GH_GROUND_TRUTH_KILL_SWITCH = .+;$/m)[0],
    functionBlock('precipObservationGroundTruthEnabled'),
    functionBlock('precipHeroEvidenceAllowed')
  ].join('\n');
  vm.runInNewContext(`${src}\nthis.izin = precipHeroEvidenceAllowed;`, ctx);
  return ctx;
})();
eq(depolamasiz.izin('A'), true, 'depolama hatasi yetkiyi kilitlememeli');

// --- 5) SAGLAYICI SEVIYELERI: maintainer'in saydigi kaynaklar gercekten A mi? ---
const S = R.SAGLAYICILAR;
for (const key of ['dwd', 'mrms', 'eccc', 'amedas']) {
  ok(S[key], `${key} saglayicisi tanimli olmali`);
  eq(S[key].seviye, 'A', `${key} A-seviyesi dogrudan yer gozlemi olmali`);
}
for (const key of ['h40b', 'h63']) {
  eq(S[key].seviye, 'B', `${key} uydu kestirimi B-seviyesinde kalmali`);
}

// --- 6) heroKanitiniCoz sozlesmeleri KORUNUYOR (KURAL B'nin dayanagi) ---
const aSeviyeIslak = R.heroKanitiniCoz(
  { status: 'available', wet: true, evidenceLevel: 'A', intensityClass: 'light',
    rainRateMmH: 0.36, sourceType: 'radar', providerLabel: 'DWD RADOLAN',
    spatial: { cevreIslakOrani: 0.8 } },
  { modelPrecipMm: 0.2 }
);
eq(aSeviyeIslak.solid, true, 'A-seviyesi taze WET solid kanit olmali');
eq(aSeviyeIslak.seviye, 'A');
eq(aSeviyeIslak.nearbyOnly, false);

// NEARBY_WET asla "konumda yagiyor" DEMEZ — bu sozlesme bozulamaz.
const yakinCevre = R.heroKanitiniCoz(
  { status: 'nearby_wet', nearbyWet: true, evidenceLevel: 'A', qualityBand: 'YUKSEK',
    rainRateMmH: 0.4, sourceType: 'radar', providerLabel: 'DWD RADOLAN' },
  { modelPrecipMm: 0.2 }
);
eq(yakinCevre.solid, false, 'NEARBY_WET solid kanit OLAMAZ');
eq(yakinCevre.nearbyOnly, true);

// Kuru gozlem hero kaniti uretmez.
eq(R.heroKanitiniCoz({ status: 'available', wet: false, evidenceLevel: 'A' }, {}), null,
  'kuru gozlem hero kaniti uretmemeli');

// --- 7) WIRING SOZLESMELERI (fonksiyon var olsa da bagli degilse ise yaramaz) ---
assert.match(html, /return hero && precipHeroEvidenceAllowed\(hero\.seviye\) \? hero : null;/,
  'gozlemHero kapsam kapisini UYGULAMALI');
n += 1;
assert.match(html, /if \(!precipHeroEvidenceAllowed\(tanim\?\.seviye\)\) return gizle\(\);/,
  'hero rozeti AYNI kapsam kapisini uygulamali (hero ile rozet ayrismamali)');
n += 1;
assert.match(html, /decisionAllowed: precipDecisionCapable/,
  'settlement denetim izi gercek karar yetkisini yansitmali');
n += 1;
/* v10.8.42: karar yetkisine KURAL C kuru vetosu eklendi. Bu testin korudugu
 * gercek DEGISMEDI — model yedegi asla karar yetkisi alamaz — ama kosul artik
 * tek terim degil. Bu yuzden metin esitligi yerine SOZLESME denetlenir:
 *   (1) `modelYedegi !== true` hala kapinin ILK ve zorunlu terimi,
 *   (2) eklenen kuru veto yetkisi de model yedegini eliyor (adaptorOn null). */
const kararYetkisiBloklari = [
  { ad: 'precipDecisionCapable', desen: /const precipDecisionCapable = result\?\.modelYedegi !== true\s*\n\s*&& \(precipHeroEvidenceAllowed\(precipEvidenceSeviye\) \|\| kuruVetoYetkisi\);/ },
  { ad: 'yetkiliGozlem', desen: /const yetkiliGozlem = !!result && result\.modelYedegi !== true\s*\n\s*&& \(window\.RainViewer\?\.decisionEnabled === true\s*\n\s*\? activeContribution : \(precipHeroEvidenceAllowed\(seviyeOn\) \|\| kuruVetoYetkisi\)\);/ }
];
for (const blok of kararYetkisiBloklari) {
  assert.match(html, blok.desen,
    `${blok.ad}: model yedegi asla karar yetkisi almamali (modelYedegi kapisi ilk terim olmali)`);
  n += 1;
}
/* Kuru veto yetkisinin girdisi de model yedegini elemeli; aksi halde yukaridaki
 * ILK terim tek basina kalir ve bir modelin tahmini baska bir modeli veto eder. */
assert.match(html, /const adaptorOn = \(!result \|\| result\.modelYedegi === true\)\s*\n\s*\? null/,
  'kuru veto girdisi model yedeginde null olmali (model modeli veto edemez)');
n += 1;
assert.match(html, /if \(adaptor\.evidenceLevel !== "A" && adaptor\.evidenceLevel !== "B"\) return false;/,
  'kuru veto yalniz A ve B seviyesi kanitla acilmali');
n += 1;

// --- 8) maintainer active decision uses the explicit capability gate;
// baseline function itself stays model-only. Production wiring separately tested v36. ---
const deneyselBlok = functionBlock('computeExperimentalDecision');
assert.match(deneyselBlok, /if \(!precipObservationExperimentalEnabled\(\)\) return null;/,
  'deneysel yuzde karisimi hala YALNIZ deneysel bayraga bagli olmali');
n += 1;
assert.doesNotMatch(deneyselBlok, /precipObservationGroundTruthEnabled|precipHeroEvidenceAllowed/,
  'yer gercegi yetkisi deneysel karar koluna SIZMAMALI');
n += 1;

// Baseline karar yolu gozlem terimi icermemeli (shadow sozlesmesi).
const baseline = functionBlock('calculatePracticalBlend');
assert.doesNotMatch(baseline, /precipObservation|gozlemHero|GroundTruth/,
  'baseline karar yoluna gozlem sizmamali');
n += 1;

console.log(`KURAL B — A-seviyesi yer gercegi (v10.7.74): PASS (${n} assertion)`);
