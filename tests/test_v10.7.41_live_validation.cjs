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

async function run() {
  const server = await startServer();
  try { baslangicSupur(); } catch {}   // v10.8.31
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gh41-validation-'));
  const port = 19448;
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
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; i < 150; i++) {
    try {
      if (await evalp(`typeof searchLocation === 'function' && typeof getWeather === 'function'`)) break;
    } catch {}
    await wait(100);
  }
  await wait(2000);

  console.log('=== 1. MALATYA SEARCH ADMIN CENTROID FILTER TESTİ ===');
  const malatyaResultsRaw = await evalp(`(async () => {
    document.getElementById("searchInput").value = "Malatya";
    await searchLocation();
    const items = Array.from(document.querySelectorAll("#searchResults li")).map(li => ({
      title: li.querySelector(".font-bold")?.textContent || "",
      subtitle: li.querySelector(".text-xs")?.textContent || ""
    }));
    return JSON.stringify(items);
  })()`);
  const malatyaResults = JSON.parse(malatyaResultsRaw);
  console.log('Malatya Arama Sonuçları:');
  console.table(malatyaResults);

  // Top result check
  const topResult = malatyaResults[0];
  console.log('Top Result:', topResult);
  if (!topResult || !topResult.title.startsWith("Malatya")) {
    throw Error('Top result does not start with Malatya');
  }

  console.log('\n=== 2. UZUNGÖL EN/DE HERO DİNAMİK i18n TESTİ ===');
  // Uzungöl coordinates: 40.6186, 40.2889
  // Test in EN
  const uzungolEn = await evalp(`(async () => {
    applyLanguage('en');
    await getWeather(40.6186, 40.2889, 'Uzungöl', { selectionMode: 'manual' });
    for (let i = 0; i < 240 && hasActiveWeatherRequestForCoord('40.6186_40.2889'); i++) {
      await new Promise(r => setTimeout(r, 100));
    }
    await new Promise(r => setTimeout(r, 500));
    return document.getElementById("conditionText")?.textContent || "";
  })()`);
  console.log('Uzungöl Hero (EN):', uzungolEn);

  // Test in DE
  const uzungolDe = await evalp(`(async () => {
    applyLanguage('de');
    await getWeather(40.6186, 40.2889, 'Uzungöl', { selectionMode: 'manual' });
    for (let i = 0; i < 240 && hasActiveWeatherRequestForCoord('40.6186_40.2889'); i++) {
      await new Promise(r => setTimeout(r, 100));
    }
    await new Promise(r => setTimeout(r, 500));
    return document.getElementById("conditionText")?.textContent || "";
  })()`);
  console.log('Uzungöl Hero (DE):', uzungolDe);

  // Check for Turkish leakage in EN and DE
  const enLeak = /Lokal|Mikro|Geçiş|Uyarısı|Şu An|[ıİşŞğĞçÇ]/u.test(uzungolEn);
  const deLeak = /Lokal Mikro|Geçiş|Uyarısı|Şu An|[ıİşŞğĞçÇ]/u.test(uzungolDe);

  if (enLeak) throw Error(`EN hero text has Turkish leakage: ${uzungolEn}`);
  if (deLeak) throw Error(`DE hero text has Turkish leakage: ${uzungolDe}`);

  console.log('✅ Uzungöl EN/DE hero dinamik i18n kontrolü: 0 Türkçe sızıntı PASS!');

  ws.close();
  chrome.kill('SIGTERM');
  server.closeAllConnections?.();
  await new Promise(r => server.close(r));
  console.log('\n=== v10.7.41 TÜM CANLI DOĞRULAMALAR: BAŞARILI (PASS) ===');
}

run().catch(e => { console.error(e.stack || e); process.exit(1); });
