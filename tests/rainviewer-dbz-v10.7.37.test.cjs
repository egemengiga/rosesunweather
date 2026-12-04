const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const brace = html.indexOf('{', start);
  let depth = 0, quote = null, esc = false, tplDepth = 0;
  for (let i = brace; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (quote === '`' && c === '$' && html[i+1] === '{') { tplDepth++; i++; continue; }
      if (quote === '`' && c === '}' && tplDepth) { tplDepth--; continue; }
      if (c === quote && tplDepth === 0) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  throw new Error(`unterminated ${name}`);
}
const constBlock = html.match(/const RAINVIEWER_MAX_TILE_ZOOM[\s\S]*?const RAINVIEWER_DBZ_RGB = \[[\s\S]*?\n\];/);
assert.ok(constBlock, 'RainViewer palette constants missing');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(`${constBlock[0]}\n${functionBlock('decodeRainViewerDbz')}\n${functionBlock('radarDbzBucket')}\nthis.api={decodeRainViewerDbz,radarDbzBucket,scheme:RAINVIEWER_COLOR_SCHEME};`, sandbox);
const { api } = sandbox;
assert.equal(api.scheme, 2, 'RainViewer must use Universal Blue scheme 2');
assert.equal(api.decodeRainViewerDbz([54,186,229,255]), 18);
assert.equal(api.decodeRainViewerDbz([0,85,136,255]), 30);
assert.equal(api.decodeRainViewerDbz([255,129,0,255]), 44);
assert.equal(api.decodeRainViewerDbz([193,0,0,255]), 50);
assert.equal(api.decodeRainViewerDbz([0,0,0,0]), null);
assert.equal(api.radarDbzBucket(17), 'none');
assert.equal(api.radarDbzBucket(24), 'light');
assert.equal(api.radarDbzBucket(32), 'moderate');
assert.equal(api.radarDbzBucket(45), 'strong');
assert.equal(api.radarDbzBucket(51), 'very-strong');
assert.match(html, /RAINVIEWER_COLOR_SCHEME\}\/0_0\.png/);
assert.doesNotMatch(html, /analysis\.maxAlpha|analysis\.nearAlpha/);
console.log('v10.7.37 RainViewer Universal Blue RGBA->dBZ contract passed.');
