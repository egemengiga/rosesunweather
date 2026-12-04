'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const source = html.match(/<script id="rs-header-diag80">([\s\S]*?)<\/script>/)[1];
let count = 0;
function check(name, fn) { fn(); count++; console.log('PASS ' + name); }
function fixture(hostname = 'test.rosesunweather.com', search = '?headerdiag80=1') {
  const listeners = new Map();
  let callback, connected = true, reads = 0;
  const node = {isConnected: true, hidden: false, getAttribute: () => null,
    getBoundingClientRect() { reads++; return {x: 0, y: 0, width: 100, height: 20}; }};
  const header = {isConnected: true, querySelector: () => connected ? node : null};
  const stack = {querySelector: () => header, classList: {contains: () => true}};
  const add = (name, fn) => listeners.set(name, fn);
  const remove = (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); };
  const window = {scrollY: 0, devicePixelRatio: 1, innerWidth: 1440, innerHeight: 900};
  const context = {window, location: {hostname, search}, URLSearchParams, Date, performance: {now: () => 123},
    navigator: {userAgent: 'test'}, addEventListener: add, removeEventListener: remove,
    document: {readyState: 'loading', getElementById: () => stack, querySelector: () => ({content: 'test-build'}),
      addEventListener: add, removeEventListener: remove},
    MutationObserver: class {constructor(cb) {callback = cb;} observe() {} disconnect() {this.closed = true;}},
    getComputedStyle() { reads++; return {display: 'block', visibility: 'visible', opacity: '1'}; },
    fetch() { throw Error('unexpected network'); }, setTimeout() { throw Error('unexpected timer'); }};
  window.MutationObserver = context.MutationObserver;
  vm.runInNewContext(source, context);
  return {window, listeners, callback, reads: () => reads,
    disconnectNode() {connected = false; node.isConnected = false;},
    scroll(y) {window.scrollY = y; listeners.get('scroll')?.();}};
}
check('Normal TEST URL is inert', () => assert.equal(fixture('test.rosesunweather.com', '').window.__rsHeaderDiag80, undefined));
check('CANLI URL cannot activate recorder', () => assert.equal(fixture('rosesunweather.com').window.__rsHeaderDiag80, undefined));
check('Other origins cannot activate recorder', () => assert.equal(fixture('example.com').window.__rsHeaderDiag80, undefined));
check('Wrong flag is inert', () => assert.equal(fixture('test.rosesunweather.com', '?headerdiag80=0').window.__rsHeaderDiag80, undefined));
check('Loopback supports offline verification', () => assert.ok(fixture('127.0.0.1').window.__rsHeaderDiag80));
const f = fixture(), api = f.window.__rsHeaderDiag80;
const dump = () => JSON.parse(api.dump());
check('Installed before DOM ready and includes build', () => {assert.equal(dump().events[0].ready, 'loading'); assert.equal(dump().build, 'test-build');});
check('Passive scroll records distinct zones only', () => {f.scroll(1700); f.scroll(1800); f.scroll(0); assert.equal(dump().events.filter(e => e.kind.startsWith('scroll')).length, 2);});
check('Passive recorder and dump do not force layout', () => assert.equal(f.reads(), 0));
check('Removed nodes are distinguishable', () => {f.disconnectNode(); f.callback([{type: 'childList', addedNodes: [], removedNodes: [1]}]); assert.equal(dump().events.at(-1).nodes[0].present, false); assert.equal(dump().events.at(-1).changes.removed, 1);});
check('No location, storage or DOM text enters export', () => assert.ok(!/localStorage|sessionStorage|textContent|innerHTML|location\.href|\.value\b/.test(source)));
check('Bounded recorder detaches listeners', () => {for (let i=0;i<300;i++) f.scroll(i%2?0:1700); assert.equal(dump().events.length, 200); assert.equal(dump().active, false); assert.equal(f.listeners.size, 0);});
check('Stop is idempotent and preserves export', () => {api.stop(); api.stop(); assert.equal(dump().events.length, 200);});
check('Geometry reads require explicit capture', () => {const g=fixture(); g.window.__rsHeaderDiag80.capture(); assert.equal(g.reads(), 16);});
check('Pagehide cleans up listener and observer lifetime', () => {const g=fixture(); g.listeners.get('pagehide')(); assert.equal(JSON.parse(g.window.__rsHeaderDiag80.dump()).active, false); assert.equal(g.listeners.size, 0);});
console.log(count + ' PASS / 0 FAIL');
