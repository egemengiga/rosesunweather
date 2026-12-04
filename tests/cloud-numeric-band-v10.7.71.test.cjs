const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  assert.fail(`${name} end missing`);
}

const context = {};
const block = functionBlock('cloudDisplayBandFromCondition');
vm.runInNewContext(`${block}\nthis.fn=cloudDisplayBandFromCondition;`, context);

// The formatted sky text must not override the canonical numeric cloud cover.
assert.equal(context.fn({ text: 'Güneşli / Parçalı Bulutlu' }, 76), 'mostly-cloudy');
assert.equal(context.fn({ text: 'Çok Bulutlu' }, 76), 'mostly-cloudy');
assert.equal(context.fn({ text: 'Açık' }, 76), 'mostly-cloudy');

// Canonical numeric thresholds remain unchanged.
assert.equal(context.fn({ text: 'herhangi' }, 40), 'partly-cloudy');
assert.equal(context.fn({ text: 'herhangi' }, 20), 'few-clouds');
assert.equal(context.fn({ text: 'herhangi' }, 92), 'overcast');
assert.equal(context.fn({ text: 'herhangi' }, 12), 'clear');

// Important-weather priority remains machine-readable and independent of UI text.
assert.equal(context.fn({ text: 'Yağmurlu', rainy: true }, 76, 63), null);
assert.equal(context.fn({ text: 'Sisli', rainy: false }, 76, 45), null);
assert.equal(context.fn({ text: 'Gök Gürültüsü', rainy: false }, 76, 95), null);

// Missing numeric evidence cannot manufacture a mathematical category from UI text.
assert.equal(context.fn({ text: 'Güneşli / Parçalı Bulutlu' }), null);

const reality = require('../reality-cloud.js');
const V2 = reality.RealityCloudV2 || reality;
const fallback = V2.buildModelFallbackObservation(61, 76, {
  coreModelClouds: [
    { key: 'ecmwf', label: 'ECMWF', cloud: 82, displayBand: 'mostly-cloudy', weight: 40 },
    { key: 'gfs', label: 'GFS', cloud: 76, displayBand: 'mostly-cloudy', weight: 30 },
    { key: 'icon', label: 'ICON', cloud: 64, displayBand: 'mostly-cloudy', weight: 20 }
  ]
});

assert.equal(fallback.bestMatchCloud, 61);
assert.equal(fallback.modelCloud, 76);
assert.equal(fallback.unboundedEffectiveCloud, 63);
assert.equal(fallback.coreDisplayMajorityBand, 'mostly-cloudy');
assert.equal(fallback.coreDisplayMajorityCount, 3);
assert.equal(fallback.categoricalConstraintApplied, false);
assert.equal(fallback.effectiveCloud, 63);
assert.ok(fallback.effectiveCloud > 50, 'Edirne numeric fallback must not hit a false partly-cloudy ceiling');

console.log('cloud numeric band P1 fix: PASS');
