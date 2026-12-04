const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { baslangicSupur } = require('./lib/oksuz-temizle.cjs');

const root = path.resolve(__dirname, '..');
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
      res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(strippedIndex());
      return;
    }
    const f = path.resolve(root, pn.replace(/^\/+/,''));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      return res.writeHead(404).end('x');
    }
    const ext = path.extname(f);
    const mime = { '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
    res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

async function browser(url) {
  try { baslangicSupur(); } catch {}   // v10.8.31
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gh40-bench20-'));
  const port = 19445;
  const bin = process.env.CHROME_BIN || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : 'google-chrome');
  const chrome = spawn(bin, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
  let targets = [];
  for (let i = 0; i < 100; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (targets.some(t => t.type === 'page')) break;
    } catch {}
    await wait(100);
  }
  const page = targets.find(t => t.type === 'page');
  if (!page) throw Error('CDP target missing');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r, { once: true });
    ws.addEventListener('error', j, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const h = pending.get(m.id);
      pending.delete(m.id);
      m.error ? h.j(Error(m.error.message)) : h.r(m.result);
    }
  });
  const send = (method, params = {}) => new Promise((r, j) => {
    const n = ++id;
    pending.set(n, { r, j });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evalp = async expr => {
    const x = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (x.exceptionDetails) throw Error(x.exceptionDetails.exception?.description || x.exceptionDetails.text);
    return x.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });

  for (let i = 0; i < 150; i++) {
    try {
      if (await evalp(`typeof getWeather === 'function'`)) break;
    } catch {}
    await wait(100);
  }
  await wait(3000);
  return { chrome, ws, evalp };
}

const TURKEY_LOCATIONS = [
  { name: 'Bandırma', lat: 40.3522, lon: 27.9767, region: 'Marmara' },
  { name: 'İstanbul (Kadıköy)', lat: 40.9927, lon: 29.0275, region: 'Marmara' },
  { name: 'Ankara', lat: 39.9334, lon: 32.8597, region: 'İç Anadolu' },
  { name: 'İzmir', lat: 38.4192, lon: 27.1287, region: 'Ege' },
  { name: 'Antalya', lat: 36.8969, lon: 30.7133, region: 'Akdeniz' },
  { name: 'Trabzon', lat: 41.0027, lon: 39.7168, region: 'Doğu Karadeniz' },
  { name: 'Erzurum', lat: 39.9043, lon: 41.2678, region: 'Doğu Anadolu' },
  { name: 'Diyarbakır', lat: 37.9144, lon: 40.2306, region: 'Güneydoğu Anadolu' },
  { name: 'KaradenizRef (Zonguldak)', lat: 41.1814, lon: 31.3851, region: 'Batı Karadeniz' },
  { name: 'Malatya', lat: 38.3487, lon: 38.3191, region: 'Doğu Anadolu' }
];

const GLOBAL_LOCATIONS = [
  { name: 'Londra (İngiltere)', lat: 51.5074, lon: -0.1278, zone: 'Avrupa (FES)' },
  { name: 'Paris (Fransa)', lat: 48.8566, lon: 2.3522, zone: 'Avrupa (FES)' },
  { name: 'Berlin (Almanya)', lat: 52.5200, lon: 13.4050, zone: 'Avrupa (FES)' },
  { name: 'Kahire (Mısır)', lat: 30.0444, lon: 31.2357, zone: 'Kuzey Afrika (FES)' },
  { name: 'Dubai (BAE)', lat: 25.2048, lon: 55.2708, zone: 'Orta Doğu (IODC)' },
  { name: 'Yeni Delhi (Hindistan)', lat: 28.6139, lon: 77.2090, zone: 'Güney Asya (IODC)' },
  { name: 'Tokyo (Japonya)', lat: 35.6762, lon: 139.6503, zone: 'Doğu Asya' },
  { name: 'Sidney (Avustralya)', lat: -33.8688, lon: 151.2093, zone: 'Okyanusya' },
  { name: 'New York (ABD)', lat: 40.7128, lon: -74.0060, zone: 'Kuzey Amerika' },
  { name: 'Buenos Aires (Arjantin)', lat: -34.6037, lon: -58.3816, zone: 'Güney Amerika' }
];

async function measureLocation(b, loc) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const raw = await b.evalp(`(async () => {
        try {
          await getWeather(${loc.lat}, ${loc.lon}, ${JSON.stringify(loc.name)}, { selectionMode: 'manual' });
          for (let i = 0; i < 240 && hasActiveWeatherRequestForCoord(${JSON.stringify(loc.lat.toFixed(4) + '_' + loc.lon.toFixed(4))}); i++) {
            await new Promise(r => setTimeout(r, 100));
          }
          await new Promise(r => setTimeout(r, 500));

          const s = lastWeatherRenderSnapshot?.cache || {};
          const c = s.activeCurrent || {};
          const sat = s.satelliteCloudObservation || null;
          const rv = s.rvState || {};

          // DOM text contents
          const tempText = document.getElementById("temp")?.textContent || "";
          const feelsText = document.getElementById("feelsLike")?.textContent || "";
          const precipText = document.getElementById("precip")?.textContent || "";
          const precipProbText = document.getElementById("precipProb")?.textContent || "";
          const humidityText = document.getElementById("humidityNow")?.textContent || "";
          const uvText = document.getElementById("uvNow")?.textContent || "";
          const conditionText = document.getElementById("conditionText")?.textContent || "";

          // Parsed numbers
          const temp = parseFloat(tempText.replace(/[^0-9.-]/g, '')) || c.temp || c.temperature || 0;
          const apparentTemp = parseFloat(feelsText.replace(/[^0-9.-]/g, '')) || c.feels || c.apparentTemperature || temp;
          const precipMm = parseFloat(precipText.replace(/[^0-9.-]/g, '')) || Number(c.precipitation || 0);
          const precipProb = parseInt(precipProbText.replace(/[^0-9]/g, ''), 10) || Number(c.precipProb || 0);
          const humidity = parseInt(humidityText.replace(/[^0-9]/g, ''), 10) || Number(c.humidity || 0);
          const uv = parseFloat(uvText.replace(/[^0-9.]/g, '')) || Number(c.uv || 0);

          const finalCloud = Math.round(c.cloudCover ?? c.cloudReality ?? 0);
          const radarDbz = rv.maxDbz ?? rv.analysis?.maxDbz ?? null;

          return JSON.stringify({
            name: ${JSON.stringify(loc.name)},
            lat: ${loc.lat},
            lon: ${loc.lon},
            temp,
            apparentTemp,
            tempText,
            feelsText,
            finalCloud,
            conditionText: conditionText.replace(/^Şu An:\s*/i, '').replace(/^Right Now:\s*/i, ''),
            obsKind: sat?.kind || 'model-fallback',
            obsSource: sat?.source || 'Open-Meteo Best Match',
            satCloud: sat?.localCloudPct ?? sat?.observedCloud ?? null,
            satAge: sat?.ageMinutes !== undefined && sat?.ageMinutes !== null ? Math.round(sat.ageMinutes * 10) / 10 : null,
            precipMm,
            precipProb,
            radarDbz: radarDbz !== null ? Math.round(radarDbz) : null,
            humidity,
            uv
          });
        } catch (err) {
          return JSON.stringify({ error: String(err.message || err) });
        }
      })()`);

      const parsed = JSON.parse(raw);
      if (parsed && !parsed.error && parsed.temp !== null) {
        return parsed;
      }
      await wait(1000);
    } catch (e) {
      await wait(1000);
    }
  }
  return { name: loc.name, error: 'Measurement failed' };
}

(async () => {
  const server = await startServer();
  let b;
  try {
    b = await browser(`http://127.0.0.1:${server.address().port}/`);
    
    console.log('=== 10 TÜRKİYE LOKASYONU ÖLÇÜLÜYOR ===');
    const trResults = [];
    for (const loc of TURKEY_LOCATIONS) {
      const res = await measureLocation(b, loc);
      trResults.push({ ...loc, ...res });
      console.log(`[TR] ${loc.name.padEnd(20)} | Sıcaklık: ${res.tempText.padEnd(7)} (Hissedilen: ${res.feelsText.padEnd(7)}) | Bulut: %${String(res.finalCloud).padEnd(3)} (${res.obsKind.padEnd(14)}) | Yağış: ${res.precipMm} mm (%${res.precipProb}) | Durum: ${res.conditionText}`);
    }

    console.log('\n=== 10 DÜNYA LOKASYONU ÖLÇÜLÜYOR ===');
    const globalResults = [];
    for (const loc of GLOBAL_LOCATIONS) {
      const res = await measureLocation(b, loc);
      globalResults.push({ ...loc, ...res });
      console.log(`[GLOBAL] ${loc.name.padEnd(24)} | Sıcaklık: ${res.tempText.padEnd(7)} (Hissedilen: ${res.feelsText.padEnd(7)}) | Bulut: %${String(res.finalCloud).padEnd(3)} (${res.obsKind.padEnd(14)}) | Yağış: ${res.precipMm} mm (%${res.precipProb}) | Durum: ${res.conditionText}`);
    }

    fs.writeFileSync(path.join(root, 'reports', 'benchmark_20_live_results.json'), JSON.stringify({
      timestamp: new Date().toISOString(),
      turkey: trResults,
      global: globalResults
    }, null, 2));

    console.log('\n20 Lokasyon Ölçümü Başarıyla Tamamlandı.');
  } finally {
    if (b) {
      b.ws.close();
      b.chrome.kill('SIGTERM');
    }
    server.closeAllConnections?.();
    await new Promise(r => server.close(r));
  }
})().catch(e => {
  console.error(e.stack || e);
  process.exit(1);
});
