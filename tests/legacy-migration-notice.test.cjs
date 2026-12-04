// Only migration UI/origin/cache checks; no weather/API assertions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const https = require('node:https');
const { spawn, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const live = process.env.RS_LEGACY_LIVE === '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-legacy-check-'));
const packageDir = path.join(tmp, 'package');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let chrome, socket, server, phase = 'old';
let checks = 0;
const ok = (condition, message) => { assert.ok(condition, message); checks++; };

(async () => {
  const build = spawnSync('python3', ['scripts/legacy-migration-package.py', packageDir], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr);
  const notice = fs.readFileSync(path.join(root, 'assets/legacy/migration-notice.html'), 'utf8');
  const cert = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', path.join(tmp, 'key.pem'), '-out', path.join(tmp, 'cert.pem')], { stdio: 'ignore' });
  assert.equal(cert.status, 0, 'local fixture certificate');
  server = https.createServer({ key: fs.readFileSync(path.join(tmp, 'key.pem')), cert: fs.readFileSync(path.join(tmp, 'cert.pem')) }, (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname.endsWith('/scopecheck')) {
      response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
      response.end('<!doctype html><html><body>' + notice + '</body></html>');
      return;
    }
    const relative = pathname.replace(/^\/weather\//, '/').replace(/^\/+/, '') || 'index.html';
    if (relative.includes('..')) { response.writeHead(400).end(); return; }
    const file = path.join(phase === 'old' ? path.join(root, 'v10-5-14-source') : packageDir, relative);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
    response.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    if (relative === 'index.html') {
      // Exercise the real SW/cache on a minimal shell, without weather startup.
      response.end('<!doctype html><html><body>' + (phase === 'old' ? '' : notice) +
        `<script>navigator.serviceWorker.register('./service-worker.js?v=10.8.56', {updateViaCache:'none'});<\/script></body></html>`);
      return;
    }
    response.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const hosts = ['preview.example.invalid', 'legacy.example.invalid', 'rosesunweather.com', 'test.rosesunweather.com', 'www.legacy.example.invalid'];
  const profile = path.join(tmp, 'chrome');
  chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-proxy-server', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    ...(!live ? ['--ignore-certificate-errors', `--host-resolver-rules=${hosts.map(h => `MAP ${h} 127.0.0.1`).join(',')}`] : []), 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await pause(100);
  const debugPort = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data), job = pending.get(message.id);
    if (!job) return;
    pending.delete(message.id); clearTimeout(job.timer);
    message.error ? job.reject(new Error(message.error.message)) : job.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); reject(new Error(`CDP timeout: ${method}`)); }, 5000);
    pending.set(n, { resolve, reject, timer }); socket.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const until = async (expression, label) => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) { try { if (await evaluate(expression)) { checks++; return; } } catch {} await pause(100); }
    throw new Error(label);
  };
  await send('Network.enable'); await send('Page.enable');
  // Local TLS fixtures only; prevent weather API traffic during UI checks.
  await send('Network.setBlockedURLs', { urls: ['*open-meteo*', '*nominatim*', '*rainviewer*', '*wttr.in*', '*eumetsat*', '*api.*', '*cdn.*', '*unpkg.com*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  console.log("Chromium migration checks started");
  const scenarios = live ? [
    ['preview.example.invalid', '/', true],
    ['legacy.example.invalid', '/weather/', true],
    ['rosesunweather.com', '/', false],
    ['test.rosesunweather.com', '/', false],
  ] : [
    ['preview.example.invalid', '/scopecheck', true],
    ['legacy.example.invalid', '/weather/scopecheck', true],
    ['legacy.example.invalid', '/weatherish/scopecheck', false],
    ['rosesunweather.com', '/scopecheck', false],
    ['test.rosesunweather.com', '/scopecheck', false],
    ['www.legacy.example.invalid', '/weather/scopecheck', false],
  ];
  for (const [host, route, expected] of scenarios) {
    console.log("Origin check:",host,route);
    const url = `https://${host}${live ? '' : ':' + port}${route}`;
    await send('Page.navigate', { url });
    await until(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`, 'fixture navigation');
    ok(await evaluate(`Boolean(document.querySelector('#rs-migration')?.open) === ${expected}`), `origin guard ${host}${route}`);
    if (!expected) continue;
    ok(await evaluate(`document.querySelector('.rs-migration-link').href === 'https://rosesunweather.com/'`), 'canonical link');
    ok(await evaluate(`(() => { const r=document.querySelector('#rs-migration').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height<=innerHeight; })()`), 'mobile fits');
    if (process.env.RS_LEGACY_SCREENSHOT && host === 'preview.example.invalid') {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.RS_LEGACY_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    for (const selector of ['.rs-migration-close', '.rs-migration-ok']) {
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
      ok(await evaluate(`!document.querySelector('#rs-migration').open`), selector + ' closes');
      await evaluate(`window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))`);
      ok(await evaluate(`document.querySelector('#rs-migration').open`), 'reopening shows notice');
    }
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 4, y: 4, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 4, y: 4, button: 'left', clickCount: 1 });
    ok(await evaluate(`!document.querySelector('#rs-migration').open`), 'backdrop closes');
    await send('Page.reload', { ignoreCache: true });
    await until(`document.querySelector('#rs-migration')?.open`, 'reload must show notice');
  }
  // Same-version hot upgrade with the previous reload guard already used.
  for (const [host, route] of (live ? [] : [['preview.example.invalid', '/'], ['legacy.example.invalid', '/weather/']])) {
    console.log("Warm upgrade:",host);
    phase = 'old';
    await send('Page.navigate', { url: `https://${host}:${port}${route}` });
    await until(`Boolean(navigator.serviceWorker.controller)`, 'old worker controller');
    await until(`document.readyState === 'complete' && !document.getElementById('rs-migration')`, 'old page');
    await evaluate(`sessionStorage.setItem('gh_sw_reloaded_v10_8_56', '1')`);
    phase = 'legacy';
    await evaluate(`navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)`);
    await until(`Boolean(document.querySelector('#rs-migration')?.open)`, 'worker activation must refresh old open PWA');
    await until(`caches.keys().then(keys => keys.includes('gercek-hava-v10-8-56-legacy-move-20260930') && !keys.includes('gercek-hava-v10-8-56'))`, 'old shell cache removed');
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await send('Page.reload', { ignoreCache: true });
    await until(`document.querySelector('#rs-migration')?.open`, 'offline upgraded PWA must show notice');
    await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  }
  console.log(`Legacy migration UI/origin/PWA: PASS (${checks} checks; ${live ? 'LIVE: both old sites show notice, new PROD/TEST absent' : 'mobile, both old origins, same-version warm/offline upgrade'})`);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (socket) socket.close();
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill('SIGTERM');
    await Promise.race([exited, pause(3000)]);
    if (chrome.exitCode === null) { chrome.kill('SIGKILL'); await exited; }
  }
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  fs.rmSync(tmp, { recursive: true, force: true });
});
