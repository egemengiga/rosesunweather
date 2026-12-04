/* Bandirma 22.09.2026: anlamli Core 3 oylarini iz gecise indirme;
 * taze A seviye yer istasyonu varsa dogrudan gozlemi koru. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const R = require('../reality-precip.js');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth++;
    if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  assert.fail(`${name} closing brace missing`);
}

function constLine(name) {
  const match = html.match(new RegExp(`^const ${name} = [^;]+;`, 'm'));
  assert.ok(match, `${name} missing`);
  return match[0];
}

const source = [
  constLine('TRACE_RAIN_MAX_MM'), constLine('WEAK_RAIN_MIN_MM'),
  constLine('MEANINGFUL_RAIN_MIN_MM'),
  functionBlock('isValidNumber'), functionBlock('numericOrZero'),
  'function wmo(code) { return { rainy: [51,53,55,61,63,65,71,73,75,80,81,82].includes(Number(code)) }; }',
  functionBlock('traceRainSignalFromValues'),
  functionBlock('significantRainSignalFromValues'),
  functionBlock('coreTraceRainConsensus'),
  functionBlock('coreConsensusHeroDecision'),
  functionBlock('rainHeroMonotonicDecision')
].join('\n');
const ctx = {};
vm.runInNewContext(`${source}\nthis.vote = coreTraceRainConsensus; this.hero = coreConsensusHeroDecision;`, ctx);
const model = (key, mm, code = 61, prob = 73) => ({
  available: true, currentSlotFresh: true, source: { key }, precipitation: mm, weatherCode: code,
  precipProb: prob, humidity: 87
});

// 1.3/0.6/0.4 mm: two significant model votes, one trace vote.
const bandirma = ctx.vote([
  model('ecmwf', 1.3), model('gfs', 0.6), model('icon', 0.4)
]);
assert.equal(bandirma.consensus, true);
assert.equal(bandirma.significantVotes, 2);
assert.equal(bandirma.significantConsensus, true);
const bandirmaHero = ctx.hero(bandirma, 0.6);
assert.equal(bandirmaHero.text, 'Yağış Sinyali');
assert.match(bandirmaHero.reason, /model tahminidir/);
assert.doesNotMatch(bandirmaHero.reason, /ölçülen miktar|mikro geçiş/i);

// Kremmen: trace-only consensus remains cautious and calls the amount modelled.
const kremmen = ctx.vote([
  model('ecmwf', 0.2, 51, 55), model('gfs', 0.2, 51, 51),
  model('icon', 0.3, 80, 80)
]);
assert.equal(kremmen.significantConsensus, false);
assert.equal(ctx.hero(kremmen, 0).text, 'Lokal Hafif Yağış / Mikro Geçiş');
assert.match(ctx.hero(kremmen, 0).reason, /modellenen miktar iz seviyesinde/);

// A single high outlier cannot by itself make a Core 3 majority.
const outlier = ctx.vote([
  model('ecmwf', 9), model('gfs', 0, 3, 8), model('icon', 0, 3, 8)
]);
assert.equal(outlier.consensus, false);
assert.equal(ctx.hero(outlier, 0.6), null);

// The existing station path already reaches solid evidence. Nearby/stale never do.
const groundWet = R.adaptor({
  kaynak: 'amedas', durum: 'WET', mmSaat: 2.6, kalite: null,
  yasDakika: 5, kapsam: 'in_coverage'
});
const groundHero = R.heroKanitiniCoz(groundWet, { modelPrecipMm: 0.6 });
assert.equal(groundHero.seviye, 'A');
assert.equal(groundHero.tur, 'ground');
assert.equal(groundHero.solid, true);
assert.equal(R.heroKanitiniCoz(R.adaptor({
  kaynak: 'amedas', durum: 'WET', mmSaat: 2.6, kalite: null,
  yasDakika: 80, kapsam: 'in_coverage'
}), { modelPrecipMm: 0.6 }), null);
assert.equal(R.heroKanitiniCoz(R.adaptor({
  kaynak: 'amedas', durum: 'NEARBY_WET', mmSaat: 2.6, kalite: null,
  yasDakika: 5, kapsam: 'in_coverage'
}), { modelPrecipMm: 0.6 }).solid, false);

// Execute the production flag and Final Safety Gate with the real station hero.
const flagStart = html.search(/  (?:const|let) currentRainSolidEvidence = radarOccurrence/);
assert.ok(flagStart >= 0);
const flagEnd = html.indexOf(';', flagStart) + 1;
const flagCode = html.slice(flagStart, flagEnd);
const gateStart = html.indexOf('    if (!currentRainSolidEvidence && !nearbyOnlyHero && coreRainConsensus.consensus');
assert.ok(gateStart >= 0);
const gateEnd = html.indexOf('    } else if (!currentRainSolidEvidence', gateStart);
assert.ok(gateEnd > gateStart);
const gateCode = html.slice(gateStart, gateEnd + 5);
/* v10.8.42: kapiya KURAL C kuru vetosu girdi (`gozlemKuruYalanladi`).
 * Varsayilan `false` — yani bu dosyanin korudugu v10.8.40 davranisi aynen
 * gecerli kalir. Veto ACIK hali ayrica asagida sinanir. */
function runGate(gozlemHero, consensus, practicalPrecip, gozlemKuruYalanladi = false) {
  const runCtx = {
    gozlemHero, coreRainConsensus: consensus, practicalPrecip, gozlemKuruYalanladi,
    radarOccurrence: false, directThunderSolid: false, thunderstormLikely: false,
    nearbyOnlyHero: false, radarKuruCeliski: false, yildirimGozlendi: false,
    thunderNearbyOnly: false, displayConditionText: 'Şu an yağış var',
    displayConditionIcon: 'bi-cloud-rain', overrideReason: 'Yer istasyonu ölçümü 2,6 mm/sa',
    realityOverride: true, modelConsensusHero: false,
    /* v10.8.43 acilis dogrulamasi: bu dosya v10.8.40 davranisini kilitler;
     * dogrulama gerekmiyor (null) varsayilir. Dogrulama durumu ayri testte:
     * tests/v10.8.43-acilis-dogrulama.test.cjs (gercek Chromium). */
    precipObservationCoordKey: () => null, heroGozlemDogrulamaDurumu: () => null,
    lastWeatherPos: null, kuruVetoModelAnlamli: false, heroDogrulamaNotu: false,
    heroDogrulamaAnahtari: null, heroDogrulamaZamanAsimiKur: () => {}
  };
  vm.runInNewContext(`${source}\n${flagCode}\n${gateCode}\nthis.result = { currentRainSolidEvidence, displayConditionText, overrideReason, modelConsensusHero };`, runCtx);
  return runCtx.result;
}
const stationGate = runGate(groundHero, bandirma, 0.6);
assert.equal(stationGate.currentRainSolidEvidence, true);
assert.equal(stationGate.displayConditionText, 'Şu an yağış var');
assert.equal(stationGate.overrideReason, 'Yer istasyonu ölçümü 2,6 mm/sa');
const modelGate = runGate(null, bandirma, 0.6);
assert.equal(modelGate.currentRainSolidEvidence, false);
assert.equal(modelGate.displayConditionText, 'Yağış Sinyali');
assert.equal(modelGate.modelConsensusHero, true);
const traceGate = runGate(null, kremmen, 0);
assert.equal(traceGate.displayConditionText, 'Lokal Hafif Yağış / Mikro Geçiş');
assert.equal(traceGate.modelConsensusHero, true);

/* KURAL C (Marmarakoy 23.09.2026): gozlem konumda ve cevresinde KURU hukum
 * veriyorsa model mutabakati hero yazamaz. Kapi kapanir, hero gokyuzu koluna
 * duser ve `modelConsensusHero` kalkmaz. */
const vetoluAnlamli = runGate(null, bandirma, 0.6, true);
assert.notEqual(vetoluAnlamli.displayConditionText, 'Yağış Sinyali');
assert.equal(vetoluAnlamli.modelConsensusHero, false);
const vetoluIz = runGate(null, kremmen, 0, true);
assert.notEqual(vetoluIz.displayConditionText, 'Lokal Hafif Yağış / Mikro Geçiş');
assert.equal(vetoluIz.modelConsensusHero, false);
/* NEGATIF KONTROL: veto A-seviyesi dogrudan olcumu ezemez. Yer istasyonu
 * 2,6 mm/sa olcerken kuru veto bayragi hero'yu dusuremez. */
const vetoluIstasyon = runGate(groundHero, bandirma, 0.6, true);
assert.equal(vetoluIstasyon.currentRainSolidEvidence, true);
assert.equal(vetoluIstasyon.displayConditionText, 'Şu an yağış var');

// The semantic note must not prepend the obsolete short-passage sentence.
assert.match(html,
  /let note = \(modelConsensusHero \|\| gozlemHero\?\.nearbyOnly \|\| radarKuruCeliskiHero\)\s*\? overrideReason/);

assert.doesNotMatch(html, /overrideReason = "Core 3 modellerinin çoğunluğu şu an yağış bildiriyor; ölçülen miktar iz seviyesinde/);
console.log('v10.8.40 mikro-gecis kaynak: PASS');
