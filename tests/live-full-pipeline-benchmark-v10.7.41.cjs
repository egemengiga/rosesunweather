const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { baslangicSupur } = require('./lib/oksuz-temizle.cjs');

const root = path.resolve(__dirname, '..');
const EXPECTED_VERSION = 'v10.7.41';
const STABILIZE_MS = Number(process.env.GH_BENCH_STABILIZE_MS || 6000);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function strippedIndex() {
  return fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/cdn\.jsdelivr\.net[^>]+>/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/unpkg\.com[^>]+>/, '');
}

function startServer() {
  const server = http.createServer((req, res) => {
    const pn = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // Local harness intentionally disables SW. Use GH_BENCHMARK_URL for a live
    // run where SW upgrade/reload behavior must also be exercised.
    if (pn.startsWith('/service-worker.js')) return res.writeHead(404).end('disabled');
    if (pn === '/' || pn === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(strippedIndex());
      return;
    }
    const f = path.resolve(root, pn.replace(/^\/+/, ''));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      return res.writeHead(404).end('x');
    }
    const ext = path.extname(f);
    const mime = { '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
    res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function browser(url) {
  try { baslangicSupur(); } catch {}   // v10.8.31
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gh40-pipeline-'));
  const port = 19440;
  const bin = process.env.CHROME_BIN || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : 'google-chrome');
  const chrome = spawn(bin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'
  ], { stdio: 'ignore' });

  let targets = [];
  for (let i = 0; i < 120; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (targets.some(t => t.type === 'page')) break;
    } catch {}
    await wait(100);
  }
  const page = targets.find(t => t.type === 'page');
  if (!page) throw Error('CDP target missing');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const h = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? h.reject(Error(msg.error.message)) : h.resolve(msg.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evalp = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });

  async function readiness() {
    try {
      return await evalp(`({
        ready:Boolean(
          document.readyState === 'complete' &&
          typeof getWeather === 'function' &&
          typeof fetchCurrentCloudObservation === 'function' &&
          document.body && document.body.innerText.includes(${JSON.stringify(EXPECTED_VERSION)})
        ),
        timeOrigin:performance.timeOrigin
      })`);
    } catch {
      return { ready: false, timeOrigin: 0 };
    }
  }

  let verifiedTimeOrigin = 0;
  // SW warm-up can make getWeather briefly exist and then disappear during the
  // controller-change reload. A first positive readiness result is therefore not
  // enough: wait ~6 s and verify the SAME navigation timeOrigin again. Once a
  // navigation is verified, later rows do not pay another 6 s unless a reload
  // changes performance.timeOrigin.
  async function waitForStableApp() {
    for (let pass = 0; pass < 4; pass++) {
      let first = null;
      for (let i = 0; i < 180; i++) {
        const state = await readiness();
        if (state.ready) { first = state; break; }
        await wait(100);
      }
      if (!first) continue;
      if (verifiedTimeOrigin && first.timeOrigin === verifiedTimeOrigin) return true;
      await wait(STABILIZE_MS);
      const second = await readiness();
      if (second.ready && second.timeOrigin === first.timeOrigin) {
        verifiedTimeOrigin = second.timeOrigin;
        return true;
      }
    }
    return false;
  }

  if (!await waitForStableApp()) throw Error('application did not reach stable post-SW readiness');
  return { chrome, ws, evalp, waitForStableApp };
}

const LOCS = [
  ['Bandirma', 40.3522, 27.9767, true],
  ['Ornekli', 41.0737, 29.4562, true],
  ['KaradenizRef', 41.1814, 31.3851, true],
  ['Ankara', 39.9334, 32.8597, true],
  ['Diyarbakir', 37.9144, 40.2306, true],
  ['Delhi', 28.6139, 77.2090, true],
  ['New York', 40.7128, -74.0060, false],
  ['Tokyo', 35.6762, 139.6503, false]
];

async function measureWithRetry(b, name, lat, lon) {
  const expression = `(async()=>{try{
    if(typeof getWeather!=='function') return 'ERR:getWeather is not defined';
    const directSatellite=await fetchCurrentCloudObservation(${lat},${lon}).catch(()=>null);
    await getWeather(${lat},${lon},${JSON.stringify(name)},{selectionMode:'manual'});
    for(let i=0;i<300&&hasActiveWeatherRequestForCoord(${JSON.stringify(lat.toFixed(4) + '_' + lon.toFixed(4))});i++) await new Promise(r=>setTimeout(r,100));
    const s=lastWeatherRenderSnapshot?.cache||{};
    const sat=s.satelliteCloudObservation||null;
    const models=(s.successful||[]).map(x=>({key:x.source?.key,cloud:x.cloudCover}));
    const c=s.activeCurrent||{};
    const wttr=s.wttrReality||null;
    return JSON.stringify({
      name:${JSON.stringify(name)},
      appKind:sat?.kind||null,
      satSource:sat?.source||null,
      satUsable:sat?.usableForCloud===true,
      satCloud:sat?.localCloudPct??sat?.observedCloud??null,
      satAge:sat?.ageMinutes??null,
      directKind:directSatellite?.kind||null,
      directUsable:directSatellite?.usableForCloud===true,
      directAge:directSatellite?.ageMinutes??null,
      directReason:directSatellite?.reason||directSatellite?.unusableReason||null,
      decisionMode:sat?.decisionMode||c.currentCloudObservation?.decisionMode||null,
      sourceEcho:sat?.bestMatchSourceEcho?.key||c.currentCloudObservation?.bestMatchSourceEcho?.key||null,
      models,
      finalCloud:c.cloudCover,
      condition:c.condition?.text,
      hero:document.querySelector('#conditionText')?.textContent||document.querySelector('#currentCondition')?.textContent||null,
      wttrDecisionEnabled:wttr?.health?.decisionEnabled??null,
      wttrDecisionState:wttr?.health?.decisionState??null
    });
  }catch(e){return 'ERR:'+String(e?.message||e)}})()`;

  let last = 'ERR:not attempted';
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      if (!await b.waitForStableApp()) {
        last = 'ERR:application not stable';
      } else {
        last = await b.evalp(expression);
        // "ERR:..." is a retryable transient result, never a successful row.
        if (typeof last === 'string' && !last.startsWith('ERR:')) return JSON.parse(last);
      }
    } catch (error) {
      last = `ERR:${error.message}`;
    }
    await wait(1200 * attempt);
  }
  throw Error(`${name}: benchmark failed after retries: ${last}`);
}

(async () => {
  const liveUrl = process.env.GH_BENCHMARK_URL || '';
  const server = liveUrl ? null : await startServer();
  const url = liveUrl || `http://127.0.0.1:${server.address().port}/`;
  let b;
  try {
    b = await browser(url);
    const rows = [];
    for (const [name, lat, lon] of LOCS) rows.push(await measureWithRetry(b, name, lat, lon));
    console.table(rows.map(r => ({
      location: r.name,
      'APP-kind': r.appKind,
      usable: r.satUsable,
      satCloud: r.satCloud,
      directUsable: r.directUsable,
      directAge: r.directAge,
      finalCloud: r.finalCloud,
      decisionMode: r.decisionMode,
      sourceEcho: r.sourceEcho,
      wttrState: r.wttrDecisionState
    })));

    for (const [name,,, maskCoverageExpected] of LOCS) {
      if (!maskCoverageExpected) continue;
      const row = rows.find(r => r.name === name);
      // Coverage alone is not enough to demand cloud-mask. If the direct
      // observation call itself says the frame is stale/unusable/unavailable,
      // model fallback is the correct product behavior for that moment.
      // Only fail when a usable direct mask exists but the full app pipeline
      // nevertheless falls back to a model.
      if (row.directUsable && (row.appKind !== 'cloud-mask' || !row.satUsable)) {
        throw Error(`${name}: usable direct cloud-mask existed but app fell back; APP-kind=${row.appKind || 'NULL'}, directAge=${row.directAge ?? 'n/a'}`);
      }
    }
    console.log(`v10.7.41 full-pipeline benchmark PASS for this measurement window (${liveUrl ? 'live/SW-aware' : 'local/SW-disabled'}).`);
  } finally {
    if (b) { b.ws.close(); b.chrome.kill('SIGTERM'); }
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  }
})().catch(error => {
  console.error(error.stack || error);
  process.exit(1);
});
