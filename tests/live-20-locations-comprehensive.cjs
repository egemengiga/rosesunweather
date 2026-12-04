/**
 * Gerçek Hava — 20 lokasyon canlı DOM kapısının ortak altyapısı.
 *
 * Veri sözleşmesi 20 lokasyonun tamamında, gerçek CSS/geometri sözleşmesi ise
 * temsili beş lokasyonda ölçülür. Uygulama HTML'i değiştirilmeden sunulur;
 * böylece test, kullanıcının yüklediği Tailwind/Bootstrap Icons
 * bağımlılıklarıyla aynı DOM'u görür.
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { baslangicSupur } = require('./lib/oksuz-temizle.cjs');

const root = path.resolve(__dirname, '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const FAILURE = Object.freeze({
  HARNESS: 'HARNESS_ERROR',
  PROVIDER: 'PROVIDER_TRANSIENT',
  DATA: 'PRODUCT_DATA',
  RENDER: 'PRODUCT_RENDER',
  VERSION: 'VERSION_MISMATCH'
});

const TOP_LEVEL_SECTIONS = Object.freeze([
  'currentWeather',
  'windowCleaningContainer',
  'carWashingContainer',
  'clothingContainer',
  'hourlyForecastContainer',
  'dailyForecastContainer',
  'astronomyContainer',
  'curiousContainer'
]);

const DETAIL_SECTIONS = Object.freeze([
  'modelCompareContainer',
  'decisionTechnicalDetailsContainer',
  'cloudCalibrationContainer',
  'airQualityContainer',
  'precipObservationContainer'
]);

const PANEL_FIELDS = Object.freeze([
  'finalDecisionText',
  'windowCleaningContent',
  'carWashingContent',
  'clothingContent',
  'weeklyForecastSummary',
  'modelCards',
  'modelVerdict',
  'rainDecision',
  'decisionTechnicalDetailsContent',
  'cloudCalibrationContent',
  'airQualityContent',
  'precipObservationContent'
]);

const ASTRONOMY_FIELDS = Object.freeze([
  'astronomyDateZone',
  'sunriseTime',
  'sunsetTime',
  'moonPhaseIcon',
  'moonPhaseName',
  'moonIllumination',
  'moonriseTime',
  'moonsetTime'
]);

function readIndex(targetDir = root) {
  return fs.readFileSync(path.join(targetDir, 'index.html'), 'utf8');
}

function readExpectedVersion(targetDir = root) {
  if (process.env.GH_EXPECTED_VERSION) return process.env.GH_EXPECTED_VERSION.replace(/^v/, '');
  const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, 'manifest.webmanifest'), 'utf8'));
  const match = String(manifest.description || '').match(/\bv(\d+\.\d+\.\d+)\b/);
  if (!match) throw new Error('manifest.webmanifest içinde beklenen sürüm bulunamadı');
  return match[1];
}

function startServer(targetDir = root) {
  const resolvedTarget = path.resolve(targetDir);
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://local.test').pathname);
    if (pathname.startsWith('/service-worker.js')) return res.writeHead(404).end('disabled for test');
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(readIndex(resolvedTarget));
      return;
    }

    const file = path.resolve(resolvedTarget, pathname.replace(/^\/+/, ''));
    if (!file.startsWith(resolvedTarget + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return res.writeHead(404).end('not found');
    }
    const ext = path.extname(file);
    const mime = {
      '.js': 'text/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.png': 'image/png',
      '.ico': 'image/x-icon'
    };
    res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}

async function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return Promise.race([
    new Promise(resolve => child.once('exit', () => resolve(true))),
    wait(timeoutMs).then(() => false)
  ]);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  if (await waitForExit(child, 2000)) return;
  child.kill('SIGKILL');
  await waitForExit(child, 2000);
}

async function startBrowser(url) {
  if (process.platform !== 'win32') try { baslangicSupur(); } catch {}
  const profilePath = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-comp-20-'));
  const bin = process.env.CHROME_BIN || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : 'google-chrome');
  let chrome;
  let ws;
  let closed = false;
  let signalCleanupStarted = false;
  let onSigint;
  let onSigterm;
  let onExit;

  const detachSignalHandlers = () => {
    if (onSigint) process.removeListener('SIGINT', onSigint);
    if (onSigterm) process.removeListener('SIGTERM', onSigterm);
  };

  /* Silme + DOĞRULAMA. Süreç grubu öldürüldüğü için normalde tek geçiş yeter;
   * yine de çekirdek sinyali işlerken kısa bir yarış kalabilir. Dizin geri
   * gelirse tekrar silinir — "sildim" demek yetmez, GİTTİĞİNİ doğrularız. */
  const profiliSil = () => {
    for (let i = 0; i < 3; i++) {
      try { fs.rmSync(profilePath, { recursive: true, force: true }); } catch {}
      if (!fs.existsSync(profilePath)) return true;
    }
    return !fs.existsSync(profilePath);
  };

  /* Chromium'u SIGKILL ile öldürür.
   *
   * ÖLÇÜLEN GEREKÇE (31.08.2026): `stopChild` önce SIGTERM gönderiyor ve
   * Chromium bunu "temiz kapanış" sayıp profil dizinini YENİDEN YAZIYOR.
   * Sinyal yolunda profil önce silinip sonra SIGTERM atıldığında, silinen
   * dizin kapanış sırasında 3 dosyayla yeniden oluştu:
   *   Default/TransportSecurity, Default/Network Persistent State,
   *   Default/Cache/Cache_Data/index-dir/the-real-index
   * (hepsi SIGINT anından SONRAKİ zaman damgasıyla).
   *
   * Test tarayıcısının temiz kapanışa ihtiyacı yoktur; SIGKILL'de Chromium
   * hiçbir şey yazamaz. Bu yüzden sinyal yolunda ÖNCE ÖLDÜR, SONRA SİL.
   */
  /* SÜREÇ GRUBUNU öldür — yalnız ebeveyni değil.
   *
   * ÖLÇÜLEN GEREKÇE (31.08.2026, ikinci tur): yalnız `chrome.kill('SIGKILL')`
   * YETMİYORDU. Chromium tek süreç değildir; zygote, gpu-process, network/storage
   * utility, renderer ve crashpad_handler ayrı süreçlerdir. Ebeveyn SIGKILL ile
   * ölünce çocuklar YETİM KALIP ÇALIŞMAYA DEVAM EDİYOR ve profil dizinine
   * yazmayı sürdürüyor. Bu yüzden `profiliSil()` ile silinen dizin hemen geri
   * geliyordu — SIGTERM turu 3 koşunun 2'sinde düştü ve her koşuda tam olarak
   * 1 profil sızdırdı.
   *
   * Bir önceki turda bu test 10/10 PASS vermişti; o ŞANSLI bir koşuydu ve
   * "sızıntı kapandı" sonucu bu yüzden fazla iyimserdi.
   *
   * Çözüm: `detached: true` ile Chromium'a kendi süreç grubunu ver, sonra
   * `process.kill(-pid)` ile GRUBUN TAMAMINI öldür. Hiçbir torun yazamaz.
   */
  const sertOldur = () => {
    if (!chrome || chrome.exitCode !== null || chrome.signalCode !== null) return;
    require('./lib/own-browser-stop.cjs').stopOwnBrowser(chrome);
  };

  const cleanup = async () => {
    if (closed) return;
    closed = true;
    detachSignalHandlers();
    try { ws?.close(); } catch {}
    /* `stopChild(chrome)` ARTIK KULLANILMIYOR. O yol önce SIGTERM gönderiyordu;
     * Chromium bunu temiz kapanış sayıp profil dizinini yeniden yazıyor ve
     * normal close() yolu da aralıklı olarak profil sızdırıyordu (ölçüldü:
     * 3 koşunun 1'inde). Test tarayıcısının temiz kapanışa ihtiyacı yok —
     * sinyal yoluyla aynı sert yolu kullanırız: grubu öldür, ölümü bekle, sil. */
    sertOldur();
    await waitForExit(chrome, 2000);
    // Çekirdeğin süreçleri toplaması için kısa pay; ardından silme DOĞRULANIR.
    await wait(150);
    profiliSil();
    if (onExit) process.removeListener('exit', onExit);
  };

  const cleanupOnSignal = signal => {
    if (signalCleanupStarted) return;
    signalCleanupStarted = true;
    closed = true;
    detachSignalHandlers();
    // SIRA ÖNEMLİ: önce öldür (yazma imkânı kalmasın), sonra sil.
    sertOldur();
    try { ws?.close(); } catch {}
    const bitir = () => { profiliSil(); process.exit(signal === 'SIGINT' ? 130 : 143); };
    waitForExit(chrome, 1500).then(bitir, bitir);
  };
  onSigint = () => cleanupOnSignal('SIGINT');
  onSigterm = () => cleanupOnSignal('SIGTERM');
  // Bir PTY bütün process grubunu aynı anda kapatırsa async SIGINT zinciri
  // bitmeyebilir. Node exit evresindeki senkron silme son emniyet kemeridir.
  onExit = () => {
    try { fs.rmSync(profilePath, { recursive: true, force: true }); } catch {}
  };
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
  process.once('exit', onExit);

  try {
    chrome = spawn(bin, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--user-data-dir=${profilePath}`,
      '--remote-debugging-port=0',
      'about:blank'
      // detached: Chromium'a KENDİ process grubunu ver. Gerekçe aşağıda
      // `sertOldur` içinde ölçümle birlikte yazılı.
    ], { stdio: 'ignore', detached: true });

    let spawnError = null;
    chrome.once('error', error => { spawnError = error; });
    const activePortFile = path.join(profilePath, 'DevToolsActivePort');
    let port = null;
    for (let i = 0; i < 150; i++) {
      if (spawnError) throw spawnError;
      if (chrome.exitCode !== null || chrome.signalCode !== null) {
        throw new Error(`Chromium erken kapandı (exit=${chrome.exitCode}, signal=${chrome.signalCode || '-'})`);
      }
      if (fs.existsSync(activePortFile)) {
        const debugPort = require('./lib/own-browser-stop.cjs').readDebugPort(activePortFile);
        if (debugPort !== null) {
          port = debugPort;
          break;
        }
      }
      await wait(100);
    }
    if (!port) throw new Error('Chromium dinamik DevTools portunu 15 saniyede açmadı');

    let targets = [];
    for (let i = 0; i < 100; i++) {
      if (spawnError) throw spawnError;
      if (chrome.exitCode !== null || chrome.signalCode !== null) throw new Error('Chromium hedef sayfası açılmadan kapandı');
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`);
        targets = await response.json();
        if (targets.some(target => target.type === 'page')) break;
      } catch {}
      await wait(100);
    }
    const page = targets.find(target => target.type === 'page');
    if (!page?.webSocketDebuggerUrl) throw new Error('Chromium CDP sayfa hedefi bulunamadı');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let id = 0;
    const pending = new Map();
    const pageErrors = [];
    ws.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params?.exceptionDetails;
        pageErrors.push(details?.exception?.description || details?.text || 'Uncaught Exception');
      }
      if (message.id && pending.has(message.id)) {
        const handler = pending.get(message.id);
        pending.delete(message.id);
        message.error ? handler.reject(Error(message.error.message)) : handler.resolve(message.result);
      }
    });

    const send = (method, params = {}) => new Promise((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) return reject(new Error(`CDP kapalıyken komut gönderilemedi: ${method}`));
      const requestId = ++id;
      pending.set(requestId, { resolve, reject });
      ws.send(JSON.stringify({ id: requestId, method, params }));
    });

    const evalp = async expression => {
      const result = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true
      });
      if (result.exceptionDetails) {
        throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      }
      return result.result.value;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url });

    async function ensureReady() {
      for (let i = 0; i < 300; i++) {
        try {
          const state = await evalp(`({
            ready: typeof getWeather === 'function' && document.readyState === 'complete',
            href: location.href
          })`);
          if (state.ready) return true;
        } catch {}
        await wait(100);
      }
      throw new Error(`Uygulama 30 saniyede hazır olmadı: ${url}`);
    }

    await ensureReady();
    await wait(1000);

    const close = async () => {
      if (closed) return;
      try {
        await Promise.race([send('Browser.close'), wait(750)]);
      } catch {}
      await cleanup();
    };

    return { chrome, ws, send, evalp, ensureReady, pageErrors, profilePath, port, close };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

const LOCATIONS = [
  { name: 'Bandırma', lat: 40.3522, lon: 27.9767, zone: 'TR' },
  { name: 'İstanbul', lat: 40.9927, lon: 29.0275, zone: 'TR' },
  { name: 'Ankara', lat: 39.9334, lon: 32.8597, zone: 'TR' },
  { name: 'İzmir', lat: 38.4192, lon: 27.1287, zone: 'TR' },
  { name: 'Antalya', lat: 36.8969, lon: 30.7133, zone: 'TR' },
  { name: 'Trabzon', lat: 41.0027, lon: 39.7168, zone: 'TR' },
  { name: 'Erzurum', lat: 39.9043, lon: 41.2678, zone: 'TR' },
  { name: 'Diyarbakır', lat: 37.9144, lon: 40.2306, zone: 'TR' },
  { name: 'Malatya', lat: 38.3487, lon: 38.3191, zone: 'TR' },
  { name: 'Konya', lat: 37.8746, lon: 32.4932, zone: 'TR' },
  { name: 'Londra', lat: 51.5074, lon: -0.1278, zone: 'EU' },
  { name: 'Paris', lat: 48.8566, lon: 2.3522, zone: 'EU' },
  { name: 'Berlin', lat: 52.5200, lon: 13.4050, zone: 'EU' },
  { name: 'Kahire', lat: 30.0444, lon: 31.2357, zone: 'AF' },
  { name: 'Dubai', lat: 25.2048, lon: 55.2708, zone: 'ME' },
  { name: 'Yeni Delhi', lat: 28.6139, lon: 77.2090, zone: 'AS' },
  { name: 'Tokyo', lat: 35.6762, lon: 139.6503, zone: 'AS' },
  { name: 'Sidney', lat: -33.8688, lon: 151.2093, zone: 'OC' },
  { name: 'New York', lat: 40.7128, lon: -74.0060, zone: 'NA' },
  { name: 'Buenos Aires', lat: -34.6037, lon: -58.3816, zone: 'SA' }
];

const REPRESENTATIVE_LAYOUTS = Object.freeze({
  'Bandırma': { width: 390, height: 844 },
  'Londra': { width: 768, height: 1024 },
  'Tokyo': { width: 1440, height: 900 },
  'Sidney': { width: 1280, height: 800 },
  'New York': { width: 412, height: 915 }
});

async function validateLocation(evalp, ensureReady, loc) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const startedAt = Date.now();
    try {
      await ensureReady();
      const snapshot = await evalp(`(async () => {
        await getWeather(${loc.lat}, ${loc.lon}, ${JSON.stringify(loc.name)}, { selectionMode: 'manual' });
        for (let i = 0; i < 450 && hasActiveWeatherRequestForCoord('${loc.lat.toFixed(4)}_${loc.lon.toFixed(4)}'); i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        await new Promise(resolve => setTimeout(resolve, 700));

        const text = id => document.getElementById(id)?.textContent?.trim() || '';
        const state = id => {
          const element = document.getElementById(id);
          if (!element) return { exists: false, rendered: false, width: 0, height: 0 };
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return {
            exists: true,
            rendered: element.getClientRects().length > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0 && rect.width > 0 && rect.height > 0,
            display: style.display,
            visibility: style.visibility,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            hiddenClass: element.classList.contains('hidden')
          };
        };
        const texts = {};
        ${JSON.stringify(PANEL_FIELDS)}.forEach(id => { texts[id] = text(id); });
        const sections = {};
        ${JSON.stringify(TOP_LEVEL_SECTIONS)}.forEach(id => { sections[id] = state(id); });
        const astronomy = {};
        ${JSON.stringify(ASTRONOMY_FIELDS)}.forEach(id => { astronomy[id] = text(id); });
        const hourlyCards = Array.from(document.querySelectorAll('#hourlyForecast > div')).map(card => ({
          text: card.textContent.trim(),
          iconClass: card.querySelector('i')?.className || ''
        }));
        const dailyRows = Array.from(document.querySelectorAll('#dailyForecast > div')).map(row => ({
          text: row.textContent.trim(),
          iconCount: row.querySelectorAll('i.bi').length
        }));
        const badge = Array.from(document.querySelectorAll('.rgb-gradient-text'))
          .map(element => element.textContent.trim())
          .find(value => /^v\\d+\\.\\d+\\.\\d+$/.test(value)) || '';
        const bootstrapIcon = document.querySelector('#currentIcon i') || document.querySelector('i.bi');
        const bootstrapContent = bootstrapIcon ? getComputedStyle(bootstrapIcon, '::before').content : '';
        return {
          location: ${JSON.stringify(loc.name)},
          version: { meta: document.querySelector('meta[name=gh-version]')?.content || '', badge },
          core: {
            locationName: text('locationName'),
            lastUpdate: text('ghLastUpdate'),
            temp: text('temp'),
            feelsLike: text('feelsLike'),
            condition: text('conditionText'),
            iconClass: document.querySelector('#currentIcon i')?.className || '',
            wind: text('wind'),
            gust: text('gust'),
            pressure: text('pressure'),
            pressureTrend: text('pressureTrend'),
            precipLabel: text('precipLabel'),
            precip: text('precip'),
            precipProbLabel: text('precipProbLabel'),
            precipProb: text('precipProb'),
            precipNote: text('precipObservationNote'),
            precipNoteRendered: state('precipObservationNote').rendered,
            humidity: text('humidityNow'),
            uv: text('uvNow'),
            aqi: text('aqiNow'),
            pollen: text('pollenNow')
          },
          counts: { hourly: hourlyCards.length, daily: dailyRows.length },
          hourlyCards,
          dailyRows,
          sections,
          panels: texts,
          astronomy,
          assets: {
            tailwindScript: Boolean(document.querySelector('script[src*="cdn.tailwindcss.com"]')),
            bootstrapCss: Boolean(document.querySelector('link[href*="bootstrap-icons"]')),
            bodyBackground: getComputedStyle(document.body).backgroundColor,
            bootstrapContent
          }
        };
      })()`);
      snapshot.durationMs = Date.now() - startedAt;
      snapshot.attempt = attempt;
      return snapshot;
    } catch (error) {
      lastError = error;
      await wait(750 * attempt);
    }
  }
  throw new Error(`${loc.name}: üç denemede okunamadı (${lastError?.message || 'bilinmeyen hata'})`);
}

async function collectLayoutSnapshot(browser, language, viewport) {
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.width < 600
  });
  return browser.evalp(`(async () => {
    applyLanguage(${JSON.stringify(language)}, { persist: false, rerender: true });
    await new Promise(resolve => setTimeout(resolve, 350));
    // Match a real user opening the section: background renders read this
    // preference and otherwise undo a direct DOM-only test toggle.
    setWeeklyForecastState(true);
    updateWeeklyForecastToggleUI(true);
    const curious = document.getElementById('curiousContent');
    curious?.classList.remove('hidden');
    updateCuriousToggleUI();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const state = id => {
      const element = document.getElementById(id);
      if (!element) return { exists: false, rendered: false, width: 0, height: 0 };
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        exists: true,
        rendered: element.getClientRects().length > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0 && rect.width > 0 && rect.height > 0,
        display: style.display,
        visibility: style.visibility,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        hiddenClass: element.classList.contains('hidden')
      };
    };
    // Mevsim paleti değişebilir; gerçek CSS hazır olmalı ve gövde seçili
    // temanın zeminini kullanmalı. Sabit slate RGB artık geçerli bir ölçüt değil.
    const probe = document.createElement('span');
    probe.className = 'fixed';
    probe.style.visibility = 'hidden';
    probe.style.backgroundColor = 'var(--gh-theme-bg, #020617)';
    document.body.appendChild(probe);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const probeStyle = getComputedStyle(probe);
    const expectedBodyBackground = probeStyle.backgroundColor;
    const tailwindReady = probeStyle.position === 'fixed' && Boolean(document.querySelector('script[src*="cdn.tailwindcss.com"]') || document.getElementById('gh-tailwind-statik'));
    probe.remove();
    // Language/weather renders can replace the icon during those two frames.
    // Read the connected DOM after waiting; a detached old icon has empty CSS content.
    const sections = {};
    ${JSON.stringify([...TOP_LEVEL_SECTIONS, ...DETAIL_SECTIONS, 'dailyForecast', 'curiousContent'])}.forEach(id => { sections[id] = state(id); });
    const icon = document.querySelector('#currentIcon i') || document.querySelector('i.bi');
    return {
      language: document.documentElement.lang,
      viewport: { width: innerWidth, height: innerHeight },
      bodyWidth: document.body.scrollWidth,
      rootWidth: document.documentElement.scrollWidth,
      sections,
      assets: {
        tailwindScript: Boolean(document.querySelector('script[src*="cdn.tailwindcss.com"]') || document.getElementById('gh-tailwind-statik')),
        bootstrapCss: Boolean(document.querySelector('link[href*="bootstrap-icons"]') || [...document.querySelectorAll('style')].some(s => s.textContent.includes('bootstrap-icons'))),
        bodyBackground: getComputedStyle(document.body).backgroundColor,
        expectedBodyBackground,
        tailwindReady,
        bootstrapContent: icon ? getComputedStyle(icon, '::before').content : ''
      }
    };
  })()`);
}

function issue(category, code, message) {
  return { category, code, message };
}

function usableText(value) {
  return typeof value === 'string' &&
    value.trim() !== '' &&
    !/(?:^|[\s:=([{])(?:NaN|undefined|null)(?=$|[\s,.;:%)\]}])/i.test(value) &&
    !/^--(?:\s|$|°|%)/.test(value.trim());
}

function validateSnapshot(snapshot, { expectedVersion, requireLayout = false } = {}) {
  const issues = [];
  const expected = String(expectedVersion || '').replace(/^v/, '');
  if (snapshot?.version?.meta !== `v${expected}`) {
    issues.push(issue(FAILURE.VERSION, 'META_VERSION_MISMATCH', `meta=${JSON.stringify(snapshot?.version?.meta)}, beklenen=v${expected}`));
  }
  if (snapshot?.version?.badge !== `v${expected}`) {
    issues.push(issue(FAILURE.VERSION, 'BADGE_VERSION_MISMATCH', `rozet=${JSON.stringify(snapshot?.version?.badge)}, beklenen=v${expected}`));
  }

  const coreRules = {
    locationName: /\S/,
    // v10.8.91: "Tahmin saati" (#updateTime) kaldirildi; son guncelleme tek satir GG.AA.YYYY - SS:dd
    lastUpdate: /\d{2}\.\d{2}\.\d{4} - \d{2}:\d{2}/,
    temp: /°[CF]/,
    feelsLike: /°[CF]/,
    condition: /\S/,
    wind: /(?:km\/(?:h|sa)|mph)/,
    gust: /(?:km\/(?:h|sa)|mph)/,
    pressure: /hPa/,
    pressureTrend: /\S/,
    precipLabel: /\S/,
    precip: /mm/,
    precipProbLabel: /\S/,
    precipProb: /%/,
    humidity: /%/,
    uv: /\S/
  };
  for (const [field, pattern] of Object.entries(coreRules)) {
    const value = snapshot?.core?.[field];
    if (!usableText(value) || !pattern.test(value)) {
      issues.push(issue(FAILURE.DATA, 'CORE_FIELD_INVALID', `${field} geçersiz: ${JSON.stringify(value)}`));
    }
  }
  if (!/\bbi-[\w-]+/.test(snapshot?.core?.iconClass || '')) {
    issues.push(issue(FAILURE.RENDER, 'CURRENT_ICON_INVALID', `ikon sınıfı=${JSON.stringify(snapshot?.core?.iconClass)}`));
  }
  const precipNote = snapshot?.core?.precipNote;
  const precipNoteRendered = snapshot?.core?.precipNoteRendered === true;
  if ((usableText(precipNote) && !precipNoteRendered) || (!usableText(precipNote) && precipNoteRendered)) {
    issues.push(issue(FAILURE.RENDER, 'PRECIP_NOTE_VISIBILITY_INVALID', `yağış gözlem notu/metin görünürlüğü tutarsız: ${JSON.stringify(precipNote)}`));
  }
  for (const field of ['aqi', 'pollen']) {
    if (!usableText(snapshot?.core?.[field])) {
      issues.push(issue(FAILURE.PROVIDER, 'AIR_QUALITY_FIELD_UNAVAILABLE', `${field} kullanılamıyor: ${JSON.stringify(snapshot?.core?.[field])}`));
    }
  }

  if (snapshot?.counts?.hourly !== 24) {
    issues.push(issue(FAILURE.DATA, 'HOURLY_COUNT_NOT_24', `saatlik kart=${snapshot?.counts?.hourly}`));
  }
  if (snapshot?.counts?.daily !== 7) {
    issues.push(issue(FAILURE.DATA, 'DAILY_COUNT_NOT_7', `günlük kart=${snapshot?.counts?.daily}`));
  }
  for (const [index, card] of (snapshot?.hourlyCards || []).entries()) {
    if (!usableText(card?.text) || /--/.test(card.text) || !/\bbi-[\w-]+/.test(card?.iconClass || '')) {
      issues.push(issue(FAILURE.DATA, 'HOURLY_CARD_INVALID', `saatlik[${index}] eksik/bozuk`));
    }
  }
  for (const [index, row] of (snapshot?.dailyRows || []).entries()) {
    if (!usableText(row?.text) || Number(row?.iconCount) < 4) {
      issues.push(issue(FAILURE.DATA, 'DAILY_ROW_INVALID', `günlük[${index}] eksik/bozuk`));
    }
  }

  for (const id of TOP_LEVEL_SECTIONS) {
    if (!snapshot?.sections?.[id]?.rendered) {
      issues.push(issue(FAILURE.RENDER, 'SECTION_NOT_VISIBLE', `${id} kullanıcıya görünmüyor`));
    }
  }
  for (const id of PANEL_FIELDS) {
    const value = snapshot?.panels?.[id];
    if (!usableText(value) || /^(?:Hesaplanıyor|Yükleniyor)\.{0,3}$/i.test(value)) {
      const category = id === 'airQualityContent' ? FAILURE.PROVIDER : FAILURE.RENDER;
      issues.push(issue(category, 'PANEL_INVALID', `${id} boş/yüklemede: ${JSON.stringify(String(value ?? '').slice(0, 160))}`));
    }
  }

  for (const id of ASTRONOMY_FIELDS) {
    const value = snapshot?.astronomy?.[id];
    if (!usableText(value)) {
      issues.push(issue(FAILURE.DATA, 'ASTRONOMY_FIELD_INVALID', `${id} geçersiz: ${JSON.stringify(value)}`));
    }
  }

  if (requireLayout) {
    const layout = snapshot?.layout;
    if (!layout) {
      issues.push(issue(FAILURE.HARNESS, 'LAYOUT_SNAPSHOT_MISSING', 'yerleşim anlık görüntüsü üretilmedi'));
    } else {
      if (!['tr', 'en', 'de'].includes(layout.language)) {
        issues.push(issue(FAILURE.RENDER, 'LAYOUT_LANGUAGE_INVALID', `dil=${JSON.stringify(layout.language)}`));
      }
      const assets = layout.assets || {};
      const iconContent = String(assets.bootstrapContent || '');
      if (!assets.tailwindScript || !assets.tailwindReady || !assets.bootstrapCss || !assets.expectedBodyBackground || assets.bodyBackground !== assets.expectedBodyBackground || ['', 'none', 'normal', '""'].includes(iconContent)) {
        issues.push(issue(FAILURE.PROVIDER, 'CSS_RUNTIME_MISSING', `stil hazır değil: ${JSON.stringify(assets)}`));
      }
      if (Number(layout.bodyWidth) > Number(layout.viewport?.width) + 1 || Number(layout.rootWidth) > Number(layout.viewport?.width) + 1) {
        issues.push(issue(FAILURE.RENDER, 'LAYOUT_HORIZONTAL_OVERFLOW', `viewport=${layout.viewport?.width}, body=${layout.bodyWidth}, root=${layout.rootWidth}`));
      }
      for (const id of [...TOP_LEVEL_SECTIONS, ...DETAIL_SECTIONS, 'dailyForecast', 'curiousContent']) {
        if (!layout.sections?.[id]?.rendered) {
          const category = id === 'airQualityContainer' ? FAILURE.PROVIDER : FAILURE.RENDER;
          issues.push(issue(category, 'LAYOUT_SECTION_NOT_VISIBLE', `${id} ayrıntılı turda görünmüyor`));
        }
      }
    }
  }
  return issues;
}

module.exports = {
  ASTRONOMY_FIELDS,
  DETAIL_SECTIONS,
  FAILURE,
  LOCATIONS,
  PANEL_FIELDS,
  REPRESENTATIVE_LAYOUTS,
  TOP_LEVEL_SECTIONS,
  collectLayoutSnapshot,
  readExpectedVersion,
  startBrowser,
  startServer,
  validateLocation,
  validateSnapshot
};
