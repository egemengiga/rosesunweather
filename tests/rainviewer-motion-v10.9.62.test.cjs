'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pngCoz } = require('./lib/png-coz.cjs');
const root = path.resolve(__dirname, '..');
const fixture = path.join(__dirname, 'fixtures/rv-marmarakoy-2026-11-30');
const metadata = require('./fixtures/rv-marmarakoy-2026-11-30/weather-maps.json');
const adapter = fs.readFileSync(path.join(root,'rainviewer.js'),'utf8');
const precip = fs.readFileSync(path.join(root,'reality-precip.js'),'utf8');

function pixelLatLon(x,y) {
  const wx = 73 * 256 + x + 0.5;
  const wy = 48 * 256 + y + 0.5;
  return [Math.atan(Math.sinh(Math.PI * (1 - 2 * wy / 32768))) * 180 / Math.PI, wx / 32768 * 360 - 180];
}
async function replay(time, first, second, check, {
  archive = metadata, coverageRaster = coverage, earlier, expectedRequests = 2
} = {}) {
  const lower = earlier ? 1200 : 600;
  const frames = archive.radar.past.filter(frame => frame.time >= time - lower && frame.time <= time);
  assert.equal(frames.length, earlier ? 3 : 2);
  const pictures = earlier ? [earlier, first, second] : [first, second];
  let now = time * 1000 + 8 * 60000;
  class Clock extends Date {
    static now() { return now; }
    constructor(...args) { super(...(args.length ? args : [Clock.now()])); }
  }
  let radarRequests = 0;
  const sandbox = vm.createContext({
    Date: Clock, URL, performance, AbortController, setTimeout, clearTimeout, TextDecoder, Blob, Response, console,
    location: { origin: 'https://rosesunweather.com' },
    document: {
      head: { appendChild() {} },
      createElement: () => ({}),
      querySelector: key => ({ content: key.includes('environment') ? 'production' : 'active' })
    },
    fetch: async url => {
      if (url.includes('weather-maps.json')) {
        return new Response(JSON.stringify({...archive, radar:{past:frames.filter(frame => frame.time * 1000 <= Clock.now())}}));
      }
      if (url.includes('/coverage/')) return new Response(new Uint8Array([255]));
      const index = frames.findIndex(frame => url.includes(frame.path+'/'));
      assert.ok(url.includes('/256/7/73/48/') && index !== -1, url);
      radarRequests++;
      return new Response(new Uint8Array([index]));
    },
    createImageBitmap: async blob => {
      const index = new Uint8Array(await blob.arrayBuffer())[0];
      return { data: index === 255 ? coverageRaster : pictures[index], width:256, height:256, close() {} };
    },
    OffscreenCanvas: class {
      getContext() {
        let data;
        return {drawImage(image) {data = image.data;}, getImageData() {return {data};}};
      }
    }
  });
  vm.runInContext(precip, sandbox);
  vm.runInContext(adapter, sandbox);
  await check(sandbox.RainViewer, ms => { now = ms; });
  assert.equal(radarRequests, expectedRequests, 'matching uses the two already sampled mosaics');
}

const read = file => pngCoz(fs.readFileSync(path.join(fixture,file))).data;
const coverage = read('coverage.png');
const early = read('radar-1796064600.png');
const arrival = read('radar-1796065200.png');
const next = read('radar-1796065800.png');
const blank = () => new Uint8Array(256 * 256 * 4);
const set = (raster,x,y,color) => raster.set(color,(y * 256 + x) * 4);

async function main() {
  await replay(1796065200,early,arrival,async api => {
    for (const [x,y] of [[242,76],[241,76],[241,77]]) {
      const radar = await api.read(...pixelLatLon(x,y));
      assert.ok(radar.movingEcho, JSON.stringify(radar));
      assert.ok(radar.wetPixels >= 4);
      assert.equal(radar.previousWetPixels,0);
    }
  });
  await replay(1796065800,arrival,next,async api => {
    const radar = await api.read(...pixelLatLon(242,76));
    assert.ok(radar.supported || radar.movingEcho || radar.previousDbz >= 15, JSON.stringify(radar));
  });
  const previous = blank();
  const current = blank();
  const blue = [0,163,224,255];
  // Fixed clutter in both mosaics + unrelated new 5/9 pixel echo at the point.
  for (let y=72; y<80; y++) {
    set(previous,248,y,blue);
    set(current,248,y,blue);
  }
  for (const [x,y] of [[242,76],[241,76],[243,76],[242,75],[242,77]]) set(current,x,y,blue);
  await replay(1796065200,previous,current,async api => {
    const radar = await api.read(...pixelLatLon(242,76));
    assert.equal(radar.movingEcho,false);
    assert.equal(radar.supported,false);
  });
  const dryFixture = path.join(__dirname, 'fixtures/rv-bandirma-2026-12-01-dry');
  const dryRead = file => pngCoz(fs.readFileSync(path.join(dryFixture,file))).data;
  const archive = require('./fixtures/rv-bandirma-2026-12-01-dry/weather-maps.json');
  const station = require('./fixtures/rv-bandirma-2026-12-01-dry/mgm-91003.json')[0];
  assert.equal(station.hadiseKodu,'CB');
  assert.equal(station.yagis10Dk,0);
  assert.equal(station.yagis1Saat,0);
  assert.equal(station.yagis00Now,2.6);
  await replay(1796073000, dryRead('radar-1796072400.png'), dryRead('radar-1796073000.png'), async (api,setNow) => {
    setNow(1796072400 * 1000 + 120000);
    const previous = await api.read(40.3315,27.9965);
    assert.equal(previous.centerDbz,15);
    assert.equal(previous.supported,false);
    setNow(1796073000 * 1000 + 120000);
    for (const point of [[40.3315,27.9965],[40.3531,27.9763]]) {
      const current = await api.read(...point);
      assert.equal(current.wetPixels,0);
      assert.equal(current.movingEcho,false);
      assert.equal(current.supported,false);
      assert.equal(current.status,'UNKNOWN');
    }
  }, {archive,coverageRaster:dryRead('coverage.png'),earlier:dryRead('radar-1796071800.png'),expectedRequests:3});
  console.log('RainViewer motion PASS: real Marmarakoy arrival, Bandirma dry after passage, fixed clutter, no motion fetches');
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { runRadarMotionCases: main };
