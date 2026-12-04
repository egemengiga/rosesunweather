/* Marmarakoy 22.09.2026: daha guclu H40B kaniti hero etiketini zayiflatamaz. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.GH_TEST_ROOT
  ? path.resolve(process.env.GH_TEST_ROOT)
  : path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const R = require(path.join(root, 'reality-precip.js'));

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  assert.fail(`${name} closing brace missing`);
}

function constLine(name) {
  const match = html.match(new RegExp(`^const ${name} = [^;]+;`, 'm'));
  assert.ok(match, `${name} missing`);
  return match[0];
}

let monotonicSource = functionBlock('rainHeroMonotonicDecision');
if (process.env.GH_TEST_MUTATION === 'drop-satellite-elevation') {
  monotonicSource = monotonicSource.replace(
    'const satelliteSignificant =',
    'const satelliteSignificant = false &&'
  );
}
if (process.env.GH_TEST_MUTATION === 'promote-all-satellite') {
  monotonicSource = monotonicSource.replace(
    'const satelliteSignificant =',
    'const satelliteSignificant = true ||'
  );
}

const source = [
  constLine('TRACE_RAIN_MAX_MM'),
  constLine('WEAK_RAIN_MIN_MM'),
  constLine('MEANINGFUL_RAIN_MIN_MM'),
  functionBlock('isValidNumber'),
  functionBlock('numericOrZero'),
  'function wmo(code) { return { rainy: [51,53,55,61,63,65,71,73,75,80,81,82].includes(Number(code)) }; }',
  functionBlock('traceRainSignalFromValues'),
  functionBlock('significantRainSignalFromValues'),
  functionBlock('coreTraceRainConsensus'),
  functionBlock('coreConsensusHeroDecision'),
  monotonicSource
].join('\n');
const ctx = {};
vm.runInNewContext(`${source}\nthis.vote=coreTraceRainConsensus; this.decide=rainHeroMonotonicDecision;`, ctx);

const model = (key, mm, code = 61, prob = 73) => ({
  available: true,
  currentSlotFresh: true,
  source: { key },
  precipitation: mm,
  weatherCode: code,
  precipProb: prob,
  humidity: 94
});
const significant = ctx.vote([
  model('ecmwf', 1.3), model('gfs', 0.6), model('icon', 0.4)
]);
const trace = ctx.vote([
  model('ecmwf', 0.2, 51, 55), model('gfs', 0.2, 51, 51),
  model('icon', 0.3, 80, 80)
]);

function h40bHero({ mm = 4.4, kalite = 48, oran = 1, taze = true } = {}) {
  const adapted = R.adaptor({
    kaynak: 'h40b',
    durum: 'WET',
    mmSaat: mm,
    kalite,
    taze,
    yasDakika: 22,
    kapsam: 'in_coverage',
    uzamsal: {
      ornekSayisi: 9,
      merkezGecerli: true,
      merkezIslak: true,
      islakNoktaSayisi: Math.round(oran * 9),
      cevreIslakOrani: oran,
      medyanMmSaat: mm,
      azamiMmSaat: mm,
      komsulukKm: 25
    }
  });
  return R.heroKanitiniCoz(adapted, { modelPrecipMm: 0.6 });
}

const marmarakoy = h40bHero();
assert.equal(marmarakoy.seviye, 'B');
assert.equal(marmarakoy.siddet, 'moderate');
assert.equal(marmarakoy.uzamsalDestek, true);
assert.equal(marmarakoy.dusukKalite, false);
assert.equal(marmarakoy.taze, true);

const modelOnly = ctx.decide(null, significant, 0.6);
const withMarmarakoy = ctx.decide(marmarakoy, significant, 0.6);
assert.equal(modelOnly.text, 'Yağış Sinyali');
assert.equal(withMarmarakoy.text, 'Yağış Sinyali',
  '4.4 mm/sa Q48 uzamsal H40B kaniti model sinyalini mikro gecise dusuremez');
assert.ok(withMarmarakoy.rank >= modelOnly.rank,
  'kanit eklemek hero siralamasini geriye goturemez');
assert.equal(withMarmarakoy.modelSignificant, true);

const satelliteOnly = ctx.decide(marmarakoy, trace, 0.2);
assert.equal(satelliteOnly.text, 'Yağış Sinyali',
  'anlamli ve uzamsal uydu kestirimi tek basina mikro gecise inmemeli');
assert.equal(withMarmarakoy.satelliteSignificant, true);

const lightSatellite = h40bHero({ mm: 0.7, kalite: 48, oran: 0.78 });
assert.equal(ctx.decide(lightSatellite, significant, 0.6).text, 'Yağış Sinyali',
  'anlamli model cogunlugu varken hafif uydu hero etiketi zayiflatmamali');
assert.equal(ctx.decide(lightSatellite, trace, 0.2).text,
  'Lokal Hafif Yağış / Mikro Geçiş',
  'yalniz hafif uydu ve iz model sinyali temkinli kalmali');

const staleSatellite = h40bHero({ taze: false });
assert.equal(ctx.decide(staleSatellite, trace, 0.2).text,
  'Lokal Hafif Yağış / Mikro Geçiş',
  'bayat uydu anlamli miktarla bile yuksek etikete oy vermemeli');

const lowQuality = h40bHero({ mm: 4.4, kalite: 34, oran: 1 });
assert.equal(lowQuality.dusukKalite, true);
assert.equal(ctx.decide(lowQuality, trace, 0.2).text,
  'Lokal Hafif Yağış / Mikro Geçiş',
  'dusuk kaliteli uydu tek basina siddet yukseltmemeli');

const nearby = { ...marmarakoy, nearbyOnly: true, solid: false };
assert.equal(ctx.decide(nearby, significant, 0.6).text,
  'Yakın çevrede yağış alanı var; konumda ölçülmedi',
  'yakin cevre kaniti konumda yagis sinyaline donusmemeli');

const ground = R.heroKanitiniCoz(R.adaptor({
  kaynak: 'amedas', durum: 'WET', mmSaat: 4.4, kalite: null,
  yasDakika: 5, taze: true, kapsam: 'in_coverage'
}), { modelPrecipMm: 0.6 });
assert.equal(ctx.decide(ground, significant, 0.6).text, 'Şu an yağış var',
  'A seviye dogrudan olcum en yetkili sonucu korumali');

const staleModels = ctx.vote([
  { ...model('ecmwf', 1.3), currentSlotFresh: false },
  { ...model('gfs', 0.6), currentSlotFresh: false },
  { ...model('icon', 0.4), currentSlotFresh: false }
]);
assert.equal(staleModels.consensus, false);
assert.equal(ctx.decide(null, staleModels, 0.6), null,
  'bayat model cogunlugu hero karari uretmemeli');
assert.equal(ctx.decide(null, ctx.vote([]), 0), null,
  'kanit yoksa hero karari notr kalmali');

assert.match(html, /rainHeroMonotonicDecision\(\s*gozlemHero, coreRainConsensus, practicalPrecip\)/,
  'production gozlem dali monoton karar yardimcisini kullanmali');
assert.match(html, /uydu kestirimi[^\n]+yer ölçümü değildir/i,
  'gerekce uydu kestirimini yer olcumu gibi sunmamali');

console.log('v10.8.41 yagis kanit monotonlugu: PASS');
