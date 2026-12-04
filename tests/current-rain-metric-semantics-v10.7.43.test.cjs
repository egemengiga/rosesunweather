const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync('index.html', 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert(start >= 0, `${name} function not found`);
  const next = source.indexOf('\nfunction renderCurrent(', start);
  assert(next > start, `${name} end marker not found`);
  return source.slice(start, next).trim();
}

const fnSource = extractFunction(src, 'currentRainMetricSemantics');
const sandbox = {
  activeLanguage: 'tr',
  SUPPORTED_LANGUAGES: ['tr', 'en', 'de']
};
vm.createContext(sandbox);
vm.runInContext(`${fnSource}; this.currentRainMetricSemantics = currentRainMetricSemantics;`, sandbox);
const present = sandbox.currentRainMetricSemantics;

// Weeping Water regression: models may say 0 mm / 3%, while direct radar observes rain.
const trRadar = present({
  currentRainSolidEvidence: true,
  radarOccurrence: true,
  radarDbz: 49,
  wttrOccurrence: true
}, 'tr');
assert.strictEqual(trRadar.amount, 'Model Yağışı');
assert.strictEqual(trRadar.probability, 'Model Yağış İhtimali');
assert.match(trRadar.observationText, /Anlık radar: yağış ekosu var/);
assert.match(trRadar.observationText, /49 dBZ/);

const enRadar = present({
  currentRainSolidEvidence: true,
  radarOccurrence: true,
  radarDbz: 49,
  wttrOccurrence: true
}, 'en');
assert.strictEqual(enRadar.amount, 'Model precipitation');
assert.strictEqual(enRadar.probability, 'Model precipitation probability');
assert.strictEqual(enRadar.observationText, 'Current radar: precipitation echo detected • 49 dBZ');

const deRadar = present({
  currentRainSolidEvidence: true,
  radarOccurrence: true,
  radarDbz: 49,
  wttrOccurrence: true
}, 'de');
assert.strictEqual(deRadar.amount, 'Modellniederschlag');
assert.strictEqual(deRadar.probability, 'Modell-Niederschlagswahrscheinlichkeit');
assert.strictEqual(deRadar.observationText, 'Aktuelles Radar: Niederschlagsecho erkannt • 49 dBZ');

// Dry/no-observation locations keep model semantics and do not get a false rain note.
const dryTr = present({ currentRainSolidEvidence: false }, 'tr');
assert.strictEqual(dryTr.amount, 'Model Yağışı');
assert.strictEqual(dryTr.probability, 'Model Yağış İhtimali');
assert.strictEqual(dryTr.observationText, '');

// External-only branch remains generic; no location/country-specific behavior is allowed.
const wttrEn = present({
  currentRainSolidEvidence: true,
  radarOccurrence: false,
  wttrOccurrence: true
}, 'en');
/* v10.8.21 — BEKLENTI GUNCELLENDI, SOZLESME GEVSETILMEDI.
 *
 * Eskiden burada "External real-time confirmation: precipitation reported"
 * araniyordu. Urun bu metni v10.7.68 ile BILEREK degistirdi: yeni gozlem
 * katmani golge modda oldugu icin wttr artik bir TEYIT (confirmation) degil,
 * bir REFERANS (reference) olarak sunuluyor. Ayni epistemik ayrim sozlukte de
 * yazili ("...intensity was not raised because the new observation layer is in
 * shadow mode").
 * Yani urun DOGRU, testin beklentisi eskimisti — ve test hicbir kosucuda
 * olmadigi icin bu ~50 surum boyunca fark edilmedi.
 *
 * Metin yine BIREBIR denetleniyor: bu dosyanin amaci zaten kullaniciya
 * gosterilen ifadenin sessizce kaymasini engellemektir. */
assert.strictEqual(wttrEn.observationText, 'Current precipitation signal: active');

// Static wiring: labels must never be switched back to generic "Rain / probability" when
// direct observation is active. Numbers remain model values; observation gets its own note.
assert(src.includes('id="precipLabel" class="text-slate-400 text-sm">Model Yağışı</p>'));
assert(src.includes('id="precipProbLabel" class="text-slate-400 text-sm">Model Yağış İhtimali</p>'));
assert(src.includes('id="precipObservationNote"'));
assert(!src.includes('currentRainSolidEvidence ? "Yağış İhtimali" : "Model Yağış İhtimali"'));
assert(src.includes('Model + Atmosfer Risk Skoru'));

console.log('v10.7.43 current-rain metric semantics: PASS');

// Örnekli: a fresh positive mosaic and a small model amount are different signals.
const now = Date.parse('2026-12-01T05:25:00Z');
const rainViewer = age => ({kaynak:'rainviewer', tur:'radar', durum:'WET', taze:true,
  yalnizOlusum:true, mmSaat:null, damga:new Date(now - age * 60000).toISOString()});
const current = (observation) => sandbox.currentRainPresentation({precipitation:0.1}, observation, null, now);
for (const age of [6, 15, 16, 20]) {
  const value = current(rainViewer(age));
  assert.equal(value.wet, true);
  assert.equal(value.observedIntensityKnown, false);
}
assert.equal(current(rainViewer(20.1)).wet, false);
for (const kaynak of ['dwd', 'mrms', 'eccc']) {
  assert.equal(current({...rainViewer(20),kaynak}).wet, true);
  assert.equal(current({...rainViewer(21),kaynak}).wet, false);
  assert.equal(current({...rainViewer(16),kaynak,durum:'DRY',mmSaat:0}).directDry, false);
}
assert.equal(current({...rainViewer(6),durum:'UNKNOWN'}).wet, false);
sandbox.localizedWeatherConditionText = value => value;
const rainNotes = sandbox.localizedRainSourceNotes(current(rainViewer(6)), 'Yağış Sinyali', 'tr');
assert.match(rainNotes.model, /0\.1 mm\/sa/);
assert.equal(rainNotes.observed, 'Yerde yağış şiddeti: doğrulanmadı');
const estimated = current({...rainViewer(6),kaynak:'mrms',mmSaat:1.6});
assert.match(sandbox.localizedRainSourceNotes(estimated, 'Yağış', 'tr').observed, /Radarın tahmin ettiği/);
const guard = src.match(/if \(!rainAssertionWithdrawn && \(currentContext\.currentRainConfirmed \|\| radarOccurrence\)\) \{[^}]+\}/);
assert.ok(guard && src.indexOf(guard[0]) < src.indexOf('} else if (traceOnly) {', src.indexOf(guard[0])));
const rainBox = {};
vm.runInNewContext(guard[0], {rainBox, sourceNotes:rainNotes, rainAssertionWithdrawn:false,
  currentContext:{currentRainConfirmed:true}, radarOccurrence:false});
assert.equal(rainBox.textContent, rainNotes.model + ' · ' + rainNotes.observed);
assert.doesNotMatch(rainBox.textContent, /gözlemsel teyit yok/);

const protectionBlock = src.match(/if \(confirmedProtection\) \{[\s\S]*?\n  \}/)[0];
for (const displayConditionText of ['Kar Taneleri', 'Hafif Kar Sağanağı', 'Yoğun Kar Sağanağı', 'Yağmur yağıyor']) {
  const currentContext = {};
  vm.runInNewContext(protectionBlock, {confirmedProtection:true, currentContext, displayConditionText,
    karTeyit:{confirmed:false}, currentWindyRain:false});
  assert.equal(currentContext.currentProtection.snow, displayConditionText !== 'Yağmur yağıyor');
}
