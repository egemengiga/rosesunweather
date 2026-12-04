const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { baslangicSupur } = require('./lib/oksuz-temizle.cjs');

const root = path.resolve('/srv/rosesun-weather');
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gh40-malatya-'));
  const port = 19440;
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

  console.log('=== CANLI NOMINATIM MALATYA ARAMASI TESTİ ===');
  const searchResults = await evalp(`(async () => {
    document.getElementById("searchInput").value = "Malatya";
    await searchLocation();
    const items = Array.from(document.querySelectorAll("#searchResults li")).map(li => ({
      title: li.querySelector(".font-bold")?.textContent || "",
      subtitle: li.querySelector(".text-xs")?.textContent || ""
    }));
    return JSON.stringify(items);
  })()`);
  
  const parsed = JSON.parse(searchResults);
  console.log('Bulunan Sonuclar:');
  console.table(parsed);

  if (!parsed.length) throw Error('Malatya aramasında hiçbir sonuç dönmedi!');
  const firstTitle = parsed[0].title;
  console.log('İlk Sonuç Başlığı:', firstTitle);
  if (!firstTitle.startsWith('Malatya')) {
    throw Error(`İlk sonuç 'Malatya' ile başlamalıdır. Alınan: ${firstTitle}`);
  }

  console.log('=== İLK SONUCA TIKLAMA VE KOORDİNAT DOĞRULAMASI ===');
  const selectionData = await evalp(`(async () => {
    const firstLi = document.querySelector("#searchResults li");
    firstLi.click();
    
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 200));
      if (lastWeatherRenderSnapshot?.cache?.lat) break;
    }
    await new Promise(r => setTimeout(r, 1000));

    const s = lastWeatherRenderSnapshot?.cache || {};
    const active = s.activeCurrent || {};
    return JSON.stringify({
      selectedLabel: document.getElementById("searchInput")?.value || "",
      lat: s.lat,
      lon: s.lon,
      condition: active.condition?.text || document.querySelector("#conditionText")?.textContent || null,
      hero: document.querySelector("#conditionText")?.textContent || document.querySelector("#currentCondition")?.textContent || null
    });
  })()`);

  const sel = JSON.parse(selectionData);
  console.log('Seçilen Konum ve Hava Durumu:', sel);
  const latNum = Number(sel.lat);
  const lonNum = Number(sel.lon);

  // Doğrulama: Şehir merkezi ~38.35, ~38.32 olmalı; il poligon centroidi 38.48202, 38.10354 olmamalı
  if (Math.abs(latNum - 38.34872) > 0.08 || Math.abs(lonNum - 38.31907) > 0.08) {
    if (Math.abs(latNum - 38.48202) < 0.02 && Math.abs(lonNum - 38.10354) < 0.02) {
      throw Error('HATA: İl idari sınır centroidi (38.48202, 38.10354) seçildi!');
    }
    throw Error(`Beklenmeyen koordinat seçildi: ${latNum}, ${lonNum}`);
  }

  console.log(`✅ Doğrulandı: Seçilen koordinat (${latNum.toFixed(5)}, ${lonNum.toFixed(5)}) Malatya gerçek şehir merkezidir.`);

  ws.close();
  chrome.kill('SIGTERM');
  server.closeAllConnections?.();
  await new Promise(r => server.close(r));
  console.log('=== MALATYA CANLI ARAMA VE SEÇİM DOĞRULAMASI: TÜMÜ PASS ===');
}

run().catch(e => { console.error(e.stack || e); process.exit(1); });
