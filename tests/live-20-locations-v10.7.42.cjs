// v10.7.42 — 10 Turkiye + 10 dunya lokasyonunda yagis / sicaklik / hissedilen
// sicaklik / bulutlanma canli olcumu.
//
// CLAUDE.md 5.2: olcume baslamadan once DOM'daki surum hedefle eslesmelidir.
// CLAUDE.md 5.1: SW reload yarisini beklemeden satir basilmaz.

const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const { baslangicSupur } = require('./lib/oksuz-temizle.cjs');

const root = path.resolve(__dirname, '..');
const EXPECTED_VERSION = process.env.GH_EXPECT_VERSION || 'v10.7.42';
const STABILIZE_MS = Number(process.env.GH_BENCH_STABILIZE_MS || 6000);
const wait = ms => new Promise(r => setTimeout(r, ms));

function strippedIndex() {
  return fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/cdn\.jsdelivr\.net[^>]+>/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/unpkg\.com[^>]+>/, '');
}

function startServer() {
  const server = http.createServer((req, res) => {
    const pn = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (pn.startsWith('/service-worker.js')) return res.writeHead(404).end('disabled');
    if (pn === '/' || pn === '/index.html') {
      return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(strippedIndex());
    }
    const f = path.resolve(root, pn.replace(/^\/+/, ''));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end('x');
    const ext = path.extname(f);
    const mime = { '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
    res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

async function browser(url) {
  try { baslangicSupur(); } catch {}   // v10.8.31
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gh42-20loc-'));
  const port = 19482;
  const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'
  ], { stdio: 'ignore' });

  let targets = [];
  for (let i = 0; i < 150; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (targets.some(t => t.type === 'page')) break; } catch {}
    await wait(100);
  }
  const page = targets.find(t => t.type === 'page');
  if (!page) throw Error('CDP target yok');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  let id = 0; const pending = new Map();
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const h = pending.get(m.id); pending.delete(m.id); m.error ? h.reject(Error(m.error.message)) : h.resolve(m.result); }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: n, method, params })); });
  const evalp = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate', { url });

  async function readiness() {
    try {
      return await evalp(`({ready:Boolean(document.readyState==='complete'&&typeof getWeather==='function'&&typeof fetchCurrentCloudObservation==='function'&&document.body&&document.body.innerText.includes(${JSON.stringify(EXPECTED_VERSION)})),timeOrigin:performance.timeOrigin})`);
    } catch { return { ready: false, timeOrigin: 0 }; }
  }
  let verified = 0;
  async function waitForStableApp() {
    for (let pass = 0; pass < 4; pass++) {
      let first = null;
      for (let i = 0; i < 180; i++) { const s = await readiness(); if (s.ready) { first = s; break; } await wait(100); }
      if (!first) continue;
      if (verified && first.timeOrigin === verified) return true;
      await wait(STABILIZE_MS);
      const second = await readiness();
      if (second.ready && second.timeOrigin === first.timeOrigin) { verified = second.timeOrigin; return true; }
    }
    return false;
  }
  if (!await waitForStableApp()) throw Error('uygulama kararli hale gelmedi');
  return { chrome, ws, evalp, waitForStableApp };
}

const TR = [
  ['Bandirma',    40.3522, 27.9767],
  ['Istanbul',    41.0082, 28.9784],
  ['Ornekli',      41.0737, 29.4562],
  ['Ankara',      39.9334, 32.8597],
  ['Izmir',       38.4237, 27.1428],
  ['Antalya',     36.8969, 30.7133],
  ['Trabzon',     41.0027, 39.7168],
  ['Diyarbakir',  37.9144, 40.2306],
  ['Erzurum',     39.9043, 41.2679],
  ['Konya',       37.8746, 32.4932]
];
const DUNYA = [
  ['Londra',        51.5074,  -0.1278],
  ['Paris',         48.8566,   2.3522],
  ['Moskova',       55.7558,  37.6173],
  ['Kahire',        30.0444,  31.2357],
  ['Delhi',         28.6139,  77.2090],
  ['Jakarta',       -6.2088, 106.8456],
  ['Reykjavik',     64.1466, -21.9426],
  ['Buenos Aires', -34.6037, -58.3816],
  ['New York',      40.7128, -74.0060],
  ['Tokyo',         35.6762, 139.6503]
];

async function measure(b, name, lat, lon) {
  const key = JSON.stringify(lat.toFixed(4) + '_' + lon.toFixed(4));
  const expression = `(async()=>{try{
    if(typeof getWeather!=='function') return 'ERR:getWeather yok';
    const d=await fetchCurrentCloudObservation(${lat},${lon}).catch(()=>null);
    await getWeather(${lat},${lon},${JSON.stringify(name)},{selectionMode:'manual'});
    for(let i=0;i<300&&hasActiveWeatherRequestForCoord(${key});i++) await new Promise(r=>setTimeout(r,100));
    await new Promise(r=>setTimeout(r,900));
    const s=lastWeatherRenderSnapshot?.cache||{};
    const c=s.activeCurrent||{};
    const sat=s.satelliteCloudObservation||null;
    const wttr=s.wttrReality||null;
    const txt=id=>{const el=document.getElementById(id);return el?el.textContent.trim():null};
    return JSON.stringify({
      name:${JSON.stringify(name)},
      temp:c.temp??null,
      feels:c.feels??c.apparentTemperature??null,
      domTemp:txt('currentTemp'),
      domFeels:txt('feelsLike'),
      domPrecip:txt('precip'),
      domPrecipProb:txt('precipProb'),
      precip:c.precipitation??null,
      precipProb:c.precipProb??null,
      rainy:c.rainy??null,
      cloud:c.cloudCover??null,
      condition:c.condition?.text??null,
      hero:txt('conditionText'),
      satSource:sat?.source||null,
      satReason:sat?.reason||sat?.unusableReason||null,
      dirKind:d?.kind||null,
      dirUsable:d?.usableForCloud===true,
      dirReason:d?.reason||d?.unusableReason||null,
      dirWms:d?.wmsReachable??null,
      dirFresh:d?.maskFresh??null,
      dirDecode:d?.decodeSuccess??null,
      satKind:sat?.kind||null,
      satUsable:sat?.usableForCloud===true,
      satCloud:sat?.localCloudPct??sat?.observedCloud??null,
      satAge:sat?.ageMinutes??null,
      wttrState:wttr?.health?.decisionState??null,
      wttrEnabled:wttr?.health?.decisionEnabled??null,
      wttrStale:wttr?.health?.providerStale??null
    });
  }catch(e){return 'ERR:'+String(e?.message||e)}})()`;

  let last = 'ERR:denenmedi';
  for (let a = 1; a <= 4; a++) {
    try {
      if (!await b.waitForStableApp()) last = 'ERR:kararsiz';
      else {
        last = await b.evalp(expression);
        if (typeof last === 'string' && !last.startsWith('ERR:')) return JSON.parse(last);
      }
    } catch (e) { last = 'ERR:' + e.message; }
    await wait(1200 * a);
  }
  throw Error(`${name}: olculemedi -> ${last}`);
}

const n = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(Number(v))) ? '-' : Number(v).toFixed(d);
const pad = (s, w) => String(s ?? '-').padEnd(w).slice(0, w);
const padL = (s, w) => String(s ?? '-').padStart(w);

function tablo(baslik, rows) {
  console.log(`\n${baslik}`);
  console.log('-'.repeat(118));
  console.log(pad('Lokasyon', 14) + padL('Sic', 6) + padL('His', 6) + padL('Fark', 6) + padL('Yagis', 8) + padL('Iht%', 6) + padL('Bulut', 7) + '  ' + pad('Durum', 26) + '  ' + pad('Uydu', 22) + padL('Yas', 5));
  console.log('-'.repeat(118));
  for (const r of rows) {
    const fark = (Number.isFinite(Number(r.temp)) && Number.isFinite(Number(r.feels))) ? (Number(r.feels) - Number(r.temp)) : null;
    const farkS = fark === null ? '-' : (fark > 0 ? '+' : '') + fark.toFixed(1);
    console.log(
      pad(r.name, 14) +
      padL(n(r.temp) + '', 6) +
      padL(n(r.feels) + '', 6) +
      padL(farkS, 6) +
      padL(n(r.precip, 2) + 'mm', 8) +
      padL(r.precipProb ?? '-', 6) +
      padL(n(r.cloud, 0) + '%', 7) + '  ' +
      pad(r.condition || r.hero, 26) + '  ' +
      pad((r.satUsable ? (r.satSource || r.satKind) : 'model-fallback'), 22) +
      padL(r.satAge === null ? '-' : Math.round(r.satAge), 5)
    );
  }
  console.log('-'.repeat(118));
}

(async () => {
  const srv = await startServer();
  const url = process.env.GH_BENCHMARK_URL || `http://127.0.0.1:${srv.address().port}/`;
  const b = await browser(url);

  const domVersion = await b.evalp(`(document.querySelector('title')?.textContent||'').trim()`);
  console.log(`Hedef surum: ${EXPECTED_VERSION}`);
  console.log(`DOM title  : ${domVersion}`);
  if (!String(domVersion).includes(EXPECTED_VERSION)) {
    throw Error(`SURUM UYUSMAZLIGI: DOM "${domVersion}", beklenen "${EXPECTED_VERSION}" -- olcum baslatilmadi`);
  }
  console.log(`URL        : ${url}`);
  console.log(`Zaman      : ${new Date().toISOString()}`);

  const trRows = [], dunyaRows = [];
  for (const [name, lat, lon] of TR) { process.stderr.write(`  TR    ${name}...\n`); trRows.push(await measure(b, name, lat, lon)); }
  for (const [name, lat, lon] of DUNYA) { process.stderr.write(`  DUNYA ${name}...\n`); dunyaRows.push(await measure(b, name, lat, lon)); }

  tablo('TURKIYE (10 lokasyon)', trRows);
  tablo('DUNYA (10 lokasyon)', dunyaRows);

  console.log('\nWTTR saglik durumu (v10.7.42 bayat/bozuk ayrimi):');
  const all = [...trRows, ...dunyaRows];
  const wttrOzet = {};
  for (const r of all) { const k = `${r.wttrState || 'yok'} (stale=${r.wttrStale})`; wttrOzet[k] = (wttrOzet[k] || 0) + 1; }
  for (const [k, v] of Object.entries(wttrOzet)) console.log(`  ${pad(k, 44)} ${v} lokasyon`);

  const gercekUydu = all.filter(r => r.satKind === 'satellite' || /EUMETSAT/i.test(String(r.satSource||'')));
  const fallback = all.filter(r => !(r.satKind === 'satellite' || /EUMETSAT/i.test(String(r.satSource||''))));
  console.log(`\nGERCEK uydu maskesi (EUMETSAT): ${gercekUydu.length}/${all.length}`);
  console.log(`Model-fallback                : ${fallback.length}/${all.length}`);
  for (const r of fallback) {
    console.log(`  - ${pad(r.name,14)} kind=${pad(r.satKind,16)} dirKind=${pad(r.dirKind,16)} wms=${r.dirWms} fresh=${r.dirFresh} decode=${r.dirDecode} reason=${r.dirReason||r.satReason||'-'}`);
  }
  console.log(`Sicaklik alani dolu             : ${all.filter(r => Number.isFinite(Number(r.temp))).length}/${all.length}`);
  console.log(`Hissedilen alani dolu           : ${all.filter(r => Number.isFinite(Number(r.feels))).length}/${all.length}`);
  console.log(`Bulut alani dolu                : ${all.filter(r => Number.isFinite(Number(r.cloud))).length}/${all.length}`);
  console.log(`Yagis alani dolu                : ${all.filter(r => Number.isFinite(Number(r.precip))).length}/${all.length}`);

  fs.writeFileSync(path.join(root, 'reports', 'benchmark-20-lokasyon-v10.7.42.json'), JSON.stringify({ tarih: new Date().toISOString(), surum: EXPECTED_VERSION, turkiye: trRows, dunya: dunyaRows }, null, 2));
  console.log('\nHam veri: reports/benchmark-20-lokasyon-v10.7.42.json');

  b.ws.close(); b.chrome.kill(); srv.close(); process.exit(0);
})().catch(e => { console.error('BENCHMARK HATASI:', e.message); process.exit(1); });
