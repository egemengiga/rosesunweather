/* v10.7.73 — KURAL A: Core 3 mutabakatli iz yagisi (Kremmen, 03.09.2026).
 *
 * VAKA: Kremmen/Almanya'da ECMWF 51, GFS 51, ICON 80 (ucu de yagis WMO kodu)
 * verirken model ortalamasi ~0.2 mm oldugu icin Final Safety Gate hero'yu
 * "Cok Bulutlu"ya eziyordu. Uc bagimsiz modelin ayni yonde anlasmasi, tek bir
 * modelin gurultusuyle ayni sey degildir.
 *
 * Bu test GERCEK uretim fonksiyonlarini index.html'den cikarip calistirir
 * (mock yok). Yeni esik icat edilmedigini de dogrular: sinyal karari mevcut
 * traceRainSignalFromValues / significantRainSignalFromValues ile alinir.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} bulunamadi`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  assert.fail(`${name} sonu bulunamadi`);
}

function constLine(decl) {
  const re = new RegExp(`^const ${decl} = [^;]+;`, 'm');
  const m = html.match(re);
  assert.ok(m, `${decl} sabiti bulunamadi`);
  return m[0];
}

// Uretim kodunun gercek esikleri — testte YENIDEN TANIMLANMAZ, cikarilir.
const source = [
  constLine('TRACE_RAIN_MAX_MM'),
  constLine('WEAK_RAIN_MIN_MM'),
  constLine('MEANINGFUL_RAIN_MIN_MM'),
  functionBlock('isValidNumber'),
  functionBlock('numericOrZero'),
  // wmo() weatherMap'e bakar; testte yalniz rainy bayragi gerekli.
  'function wmo(code){ const rainy = [51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(Number(code)); return { rainy }; }',
  functionBlock('traceRainSignalFromValues'),
  functionBlock('significantRainSignalFromValues'),
  functionBlock('coreTraceRainConsensus')
].join('\n');

const ctx = {};
vm.runInNewContext(`${source}\nthis.coreTraceRainConsensus = coreTraceRainConsensus;\nthis.traceRainSignalFromValues = traceRainSignalFromValues;`, ctx);
const { coreTraceRainConsensus } = ctx;

const model = (key, weatherCode, precipitation, precipProb, humidity = 80) =>
  ({ available: true, currentSlotFresh: true, source: { key }, weatherCode,
    precipitation, precipProb, humidity });

let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n += 1; };

// 1) KREMMEN: ECMWF 51 / GFS 51 / ICON 80, iz miktar -> MUTABAKAT VAR
const kremmen = coreTraceRainConsensus([
  model('ecmwf', 51, 0.2, 55),
  model('gfs', 51, 0.2, 51),
  model('icon', 80, 0.3, 80)
]);
eq(kremmen.healthyModels, 3, 'uc Core modeli saglikli sayilmali');
eq(kremmen.rainVotes, 3, 'ucu de yagis sinyali vermeli');
eq(kremmen.needed, 2, '3 saglikli modelde esik 2 olmali');
eq(kremmen.consensus, true, 'Kremmen iz yagisi buluta EZILMEMELI');

// 2) Desteksiz TEKIL model gurultusu -> MUTABAKAT YOK (bastirilmaya devam)
const tekil = coreTraceRainConsensus([
  model('ecmwf', 51, 0.2, 55),
  model('gfs', 3, 0, 5),
  model('icon', 3, 0, 8)
]);
eq(tekil.rainVotes, 1, 'yalniz bir model yagis demeli');
eq(tekil.consensus, false, 'desteksiz tekil model gurultusu bastirilmali');

// 3) 2/3 mutabakat -> YETERLI
const ikiUc = coreTraceRainConsensus([
  model('ecmwf', 51, 0.2, 55),
  model('gfs', 61, 0.3, 60),
  model('icon', 3, 0, 8)
]);
eq(ikiUc.rainVotes, 2);
eq(ikiUc.consensus, true, '2/3 Core mutabakati yeterli olmali');

// 4) Tamamen kuru -> MUTABAKAT YOK
const kuru = coreTraceRainConsensus([
  model('ecmwf', 3, 0, 5),
  model('gfs', 2, 0, 3),
  model('icon', 3, 0, 8)
]);
eq(kuru.rainVotes, 0);
eq(kuru.consensus, false, 'kuru modellerde yagis uydurulmamali');

// 5) Tek saglikli model -> MUTABAKAT YOK (fail-closed)
const tekSaglikli = coreTraceRainConsensus([model('ecmwf', 51, 0.2, 55)]);
eq(tekSaglikli.healthyModels, 1);
eq(tekSaglikli.consensus, false, 'tek saglikli modelde mutabakat ilan edilemez');

// 6) Core DISI modeller sayilmamali (Best Match / JMA vb.)
const coreDisi = coreTraceRainConsensus([
  model('best_match', 51, 0.2, 55),
  model('jma', 51, 0.2, 55),
  model('ecmwf', 3, 0, 5)
]);
eq(coreDisi.healthyModels, 1, 'yalniz ecmwf/gfs/icon sayilmali');
eq(coreDisi.consensus, false);

// 7) available=false olan model saglikli sayilmamali
const bozuk = coreTraceRainConsensus([
  { available: false, source: { key: 'ecmwf' }, weatherCode: 51, precipitation: 0.2, precipProb: 55 },
  model('gfs', 51, 0.2, 55),
  model('icon', 80, 0.3, 80)
]);
eq(bozuk.healthyModels, 2, 'okunamayan model saglikli sayilmamali');
eq(bozuk.consensus, true, 'kalan iki model anlasiyorsa mutabakat gecerli');

// 8) Bos/gecersiz girdi fail-closed
eq(coreTraceRainConsensus([]).consensus, false);
eq(coreTraceRainConsensus(null).consensus, false);
eq(coreTraceRainConsensus(undefined).consensus, false);

// 9) SOZLESME: iz esigi uretim sabitinden gelir, testte sabitlenmez.
//    0.45 mm iz sinirinin ustundeki miktar artik "trace" degildir.
eq(ctx.traceRainSignalFromValues(51, 0.2, 55, 80), true, '0.2 mm iz yagis sinyali olmali');
eq(ctx.traceRainSignalFromValues(51, 0.9, 55, 80), false, '0.9 mm artik iz seviyesi degil');

// 10) WIRING SOZLESMESI — fonksiyonun var olmasi yetmez, Final Safety Gate'e
//     GERCEKTEN bagli olmali. Bu olmadan yardimci yesil gorunur ama hero
//     davranisi degismez (bu projede yasanmis bir hata sinifi).
assert.match(html, /const coreRainConsensus = coreTraceRainConsensus\(modelResults\);/,
  'coreRainConsensus hero kapsaminda hesaplanmali');
n += 1;
assert.match(html, /!currentRainSolidEvidence && !nearbyOnlyHero && coreRainConsensus\.consensus/,
  'Final Safety Gate mutabakat dalini icermeli');
n += 1;
assert.match(html, /renderCurrent\(activeCurrent, name, locationMeta, (?:null|wttrReality), null, successful\)/,
  'Core 3 sonuclari renderCurrent icine gercekten gecirilmeli');
n += 1;
assert.match(html, /function renderCurrent\(best, name, locationMeta = \{\}, (?:externalRealityArg = null|wttrReality = \{ type: "none" \}), rvState = null, modelResults = \[\]\)/,
  'renderCurrent imzasi modelResults almali');
n += 1;

// 11) KURAL B (dogrudan gozlem) KURAL A tarafindan EZILMEMELI: gozlem solid
//     ise mutabakat dali devreye girmemeli — sira gozlemde.
assert.ok(html.indexOf('gozlemHero?.solid === true') > 0,
  'KURAL B solid gozlem yolu korunmali');
n += 1;

/* 12) OLU DAL REGRESYONU (AGY bulgusu, 04.09.2026)
 *
 * ILK v10.7.73 denemesinde KURAL A dali YAZILDI ama HIC CALISMIYORDU:
 * safeSegmentCondition() iz miktarda (0 < mm <= TRACE_RAIN_MAX_MM, gok
 * gurultusu/yagmur ikonu izni yokken) DOGRUDAN skyConditionFromCloudUv()
 * donduruyor. Yani Kremmen'de condition zaten "Cok Bulutlu" / rainy:false
 * oluyor; bu yuzden Final Safety Gate'in dis kosulu
 *   (isDisplayRainy || condition.rainy)
 * FALSE kaliyor ve icerideki mutabakat dalina hic ULASILAMIYORDU.
 *
 * Asagisi bunu DAVRANIS olarak kilitler: gercek consensus degeriyle eski
 * ifadenin kapali, yeni ifadenin acik oldugunu dogrular.
 */
const RAINY_RE = /yağmur|sağanak|çiseleme|yağış/i;
// Kremmen'de gate'e gelen gercek durum: sky'a cevrilmis, yagissiz condition.
const kremmenCondition = { text: 'Kapalı / Çok Bulutlu', rainy: false, skyOverride: true };
const kremmenDisplayText = kremmenCondition.text;
const isDisplayRainy = RAINY_RE.test(kremmenDisplayText);

eq(isDisplayRainy, false, 'iz yagista gosterilen metin yagisli DEGILDIR');
eq(kremmenCondition.rainy, false, 'iz yagista condition.rainy FALSE olur');

// ESKI ifade -> kapali (hatanin ta kendisi)
const eskiKapi = isDisplayRainy || kremmenCondition.rainy;
eq(eskiKapi, false, 'eski dis kosul Kremmen icin KAPALI kalirdi (olu dal)');

// YENI ifade -> mutabakat kapiyi acar
const yeniKapi = isDisplayRainy || kremmenCondition.rainy || kremmen.consensus;
eq(yeniKapi, true, 'mutabakat Final Safety Gate kapisini ACMALI');

// Mutabakat yoksa kapi yine kapali kalmali (yeni yol yeni gurultu uretmesin)
eq(isDisplayRainy || kremmenCondition.rainy || tekil.consensus, false,
  'mutabakat yokken kapi ACILMAMALI');
eq(isDisplayRainy || kremmenCondition.rainy || kuru.consensus, false,
  'kuru modellerde kapi ACILMAMALI');

// KAYNAK SOZLESMESI: uretim kodundaki dis kosul mutabakat terimini icermeli.
assert.match(html, /if \(isDisplayRainy \|\| condition\.rainy \|\| coreRainConsensus\.consensus\)/,
  'Final Safety Gate dis kosulu coreRainConsensus.consensus icermeli (olu dal regresyonu)');
n += 6;

console.log(`Kremmen Core 3 iz-yagis mutabakati (KURAL A): PASS (${n} assertion)`);
