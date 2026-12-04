const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { baslangicSupur } = require("./lib/oksuz-temizle.cjs");

const root = path.resolve(__dirname, "..");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const versionedFiles = new Set(["index.html", "service-worker.js", "manifest.webmanifest"]);
const currentIndex = fs.readFileSync(path.join(root, "index.html"), "utf8");
const detectedNewVersion = (currentIndex.match(/<meta\s+name="gh-version"\s+content="v(10\.\d+\.\d+)"/)
  || currentIndex.match(/<title>[^<]*v(10\.\d+\.\d+)<\/title>/))?.[1];
const newVersion = process.env.GH_PWA_NEW_VERSION || detectedNewVersion || "10.7.57";
const newParts = newVersion.split(".").map(Number);
const inferredOldVersion = newParts.length === 3 && newParts[2] > 0
  ? `${newParts[0]}.${newParts[1]}.${newParts[2] - 1}`
  : "10.7.56";
const oldVersion = process.env.GH_PWA_OLD_VERSION || inferredOldVersion;
const cacheName = version => `gercek-hava-v${version.replaceAll(".", "-")}`;
const oldRef = process.env.GH_PWA_OLD_REF || "";
const oldRefFiles = new Map();
if (oldRef) {
  for (const name of [...versionedFiles, "reality-cloud.js", "suncalc.js", "favicon.ico", "favicon-16x16.png",
    "favicon-32x32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png"]) {
    const result = spawnSync("git", ["show", `${oldRef}:${name}`],
      { cwd: root, maxBuffer: 8 * 1024 * 1024 });
    assert.equal(result.status, 0, `old PWA fixture missing ${oldRef}:${name}`);
    oldRefFiles.set(name, result.stdout);
  }
}
let phase = "old";

function fileForPhase(relative) {
  if (phase === "old" && oldRefFiles.has(relative)) return oldRefFiles.get(relative);
  const current = fs.readFileSync(path.join(root, relative));
  let text = current.toString("utf8");
  if (phase === "old" && versionedFiles.has(relative)) {
    text = text.replaceAll(`v${newVersion}`, `v${oldVersion}`)
      .replaceAll(newVersion, oldVersion)
      .replaceAll(`v${newVersion.replaceAll(".", "-")}`, `v${oldVersion.replaceAll(".", "-")}`)
      .replaceAll(`v${newVersion.replaceAll(".", "_")}`, `v${oldVersion.replaceAll(".", "_")}`);
  }
  if (relative === "index.html") {
    text = text
      .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/, "")
      .replace(/<link rel="stylesheet" href="https:\/\/cdn\.jsdelivr\.net[^>]+>/, "")
      .replace(/<link rel="stylesheet" href="https:\/\/unpkg\.com[^>]+>/, "");
  }
  return Buffer.from(text, "utf8");
}

function startServer() {
  const mime = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".ico": "image/x-icon"
  };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/__phase") {
      phase = url.searchParams.get("value") || phase;
      response.writeHead(204, { "cache-control": "no-store" }).end();
      return;
    }
    if (phase === "offline") {
      response.writeHead(503, { "cache-control": "no-store" }).end("offline fixture");
      return;
    }

    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end("not found");
      return;
    }
    try {
      const body = fileForPhase(relative);
      response.writeHead(200, {
        "content-type": mime[path.extname(relative)] || "application/octet-stream",
        "cache-control": "no-store"
      }).end(body);
    } catch (error) {
      response.writeHead(500).end(error.message);
    }
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function openChrome(url) {
  try { baslangicSupur(); } catch {}   // v10.8.31: once eski oksuzleri supur
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gercek-hava-pwa-upgrade-"));
  // Sabit CDP portu, ardışık/flaky koşulda artık kapanmamış hedefle çakışabiliyor.
  const debugPort = 19336 + Math.floor(Math.random() * 1000);
  const chrome = spawn(process.env.CHROME_BIN || (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : "google-chrome"), [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`, "about:blank"
  ], { stdio: "ignore" });

  let targets = [];
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      if (targets.some(target => target.type === "page")) break;
    } catch {}
    await wait(100);
  }
  const page = targets.find(target => target.type === "page");
  if (!page) throw new Error("Chrome CDP target bulunamadı");

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const handler = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) handler.reject(new Error(message.error.message));
    else handler.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeoutId = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP ${method} zaman aşımı`));
    }, 15000);
    pending.set(id, {
      resolve: value => { clearTimeout(timeoutId); resolve(value); },
      reject: error => { clearTimeout(timeoutId); reject(error); }
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluateOnce = async expression => {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  };
  // A real controllerchange can destroy an in-flight read context. Retry
  // only that navigation error; assertion values and JS errors remain strict.
  const evaluate = async expression => {
    for (let attempt = 0; ; attempt++) {
      try { return await evaluateOnce(expression); }
      catch (error) {
        if (attempt >= 5 || !/Inspected target navigated|Execution context was destroyed/.test(error.message)) throw error;
        await wait(300 * (attempt + 1));
      }
    }
  };
  const reload = () => send("Page.reload", { ignoreCache: true });

  await send("Runtime.enable");
  await send("Network.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });
  const setOffline = offline => send("Network.emulateNetworkConditions", {
    offline,
    latency: 0,
    downloadThroughput: offline ? 0 : -1,
    uploadThroughput: offline ? 0 : -1,
    connectionType: offline ? "none" : "wifi"
  });
  return { chrome, socket, evaluate, reload, setOffline, profile };
}

async function waitFor(evaluate, expression, message, attempts = 120) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      if (await evaluate(expression)) return;
    } catch {}
    await wait(100);
  }
  throw new Error(message);
}

async function main() {
  const server = await startServer();
  let browser;
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    browser = await openChrome(url);
    console.log(`PWA fixture: v${oldVersion} açılıyor...`);
    await waitFor(browser.evaluate, `document.title.endsWith("v${oldVersion}")`, `v${oldVersion} sayfası açılmadı`);
    if (oldRef) {
      const expectedOldTitle = oldRefFiles.get("index.html").toString("utf8").match(/<title>([^<]+)<\/title>/)?.[1];
      assert.ok(expectedOldTitle, "old fixture title missing");
      assert.equal(await browser.evaluate('document.title'), expectedOldTitle, 'old PWA title/brand mismatch');
      const expectedOldManifest = JSON.parse(oldRefFiles.get("manifest.webmanifest").toString("utf8"));
      assert.equal(await browser.evaluate('fetch("manifest.webmanifest").then(r => r.json()).then(m => m.name)'),
        expectedOldManifest.name, 'old manifest brand mismatch');
    }
    await waitFor(
      browser.evaluate,
      `navigator.serviceWorker.ready.then(() => navigator.serviceWorker.controller !== null)`,
      `v${oldVersion} service worker kontrolü alınamadı`
    );
    await waitFor(
      browser.evaluate,
      `caches.keys().then(keys => keys.includes(${JSON.stringify(cacheName(oldVersion))}))`,
      `v${oldVersion} cache oluşmadı`
    );

    // Close the real help overlay before asking for an update; product reload
    // intentionally waits while a reader has this dialog open.
    await browser.evaluate('if (typeof ghYardimKapat === "function") ghYardimKapat(); true');
    console.log(`PWA fixture: v${oldVersion} cache ve controller hazır.`);
    await fetch(`${url}__phase?value=new`, { cache: "no-store" });
    await browser.evaluate(`navigator.serviceWorker.getRegistration().then(registration => registration.update()); true`);
    await waitFor(
      browser.evaluate,
      `caches.keys().then(keys => keys.includes(${JSON.stringify(cacheName(newVersion))}) && !keys.includes(${JSON.stringify(cacheName(oldVersion))}))`,
      `v${newVersion} cache etkinleşmedi veya v${oldVersion} cache temizlenmedi`,
      200
    );

    console.log(`PWA fixture: v${newVersion} cache etkin, v${oldVersion} cache temiz.`);
    await browser.reload().catch(() => undefined);
    await waitFor(browser.evaluate, `document.getElementById("ghVersionLine")?.textContent.trim() === "v${newVersion}"`, `yenileme sonrası v${newVersion} açılmadı`);
    await wait(3500);
    await waitFor(browser.evaluate, `document.getElementById("ghVersionLine")?.textContent.trim() === "v${newVersion}" && Boolean(window.RealityCloudV2)`, "upgrade reload did not settle");
    assert.ok((await browser.evaluate('document.title')).includes('RoseSun Weather'),
      'new browser title must use RoseSun brand');
    assert.equal(await browser.evaluate('fetch("manifest.webmanifest").then(r => r.json()).then(m => m.name)'),
      'RoseSun Weather', 'new manifest brand mismatch');
    assert.equal(await browser.evaluate('document.querySelector("header h1")?.textContent.includes("RoseSun Weather")'),
      true, 'new header brand missing');
    await waitFor(browser.evaluate, `Boolean(window.RealityCloudV2)`, `v${newVersion} Reality Cloud modülü yüklenmedi`);

    const expectedCloudSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(root, "reality-cloud.js"))).digest("hex");
    const cloudHashExpression = `fetch("reality-cloud.js?v=${newVersion}").then(r => r.arrayBuffer()).then(b => crypto.subtle.digest("SHA-256", b)).then(b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join(""))`;
    assert.equal(await browser.evaluate(cloudHashExpression), expectedCloudSha, "warm upgrade cloud module SHA mismatch");

    console.log(`PWA fixture: v${newVersion} sayfası ve modülü hazır.`);
    await browser.setOffline(true);
    await browser.reload().catch(() => undefined);
    await waitFor(browser.evaluate, `document.getElementById("ghVersionLine")?.textContent.trim() === "v${newVersion}"`, `çevrimdışı shell v${newVersion} açılmadı`);
    await waitFor(browser.evaluate, `Boolean(window.RealityCloudV2)`, "çevrimdışı Reality Cloud modülü cache'ten yüklenmedi");
    assert.equal(await browser.evaluate(cloudHashExpression), expectedCloudSha, "offline upgraded cloud module SHA mismatch");
    assert.deepEqual(
      await browser.evaluate(`caches.keys()`),
      [cacheName(newVersion)]
    );
    console.log(`v${oldVersion} -> v${newVersion} warm PWA upgrade and offline fallback passed.`);
  } finally {
    /* PROFİL SIZINTISI — 31.08.2026 stabilizasyon turunda ölçüldü.
     *
     * Bu test ÇEKİRDEK KAPIDA koşuyor ve her koşuda ~56 MB'lık Chromium profili
     * `/tmp` altında bırakıyordu: profil hiç silinmiyordu ve `SIGTERM` Chromium'a
     * kapanırken profili yeniden yazma fırsatı veriyordu. Tek turda 25 yetim
     * `gercek-hava-pwa-upgrade-*` dizini sayıldı; `/tmp` iki kez doldu ve dolunca
     * ölçümler ENOSPC ile düştü — yani bu bir disk sorunu değil, ÖLÇÜM
     * GÜVENİLİRLİĞİ sorunuydu.
     *
     * Doğru sıra: önce SIGKILL (yazma imkânı kalmasın), ölümü bekle, sonra sil.
     */
    if (browser) {
      try { browser.socket.close(); } catch {}
      try {
        if (browser.chrome.exitCode === null && browser.chrome.signalCode === null) {
          require('./lib/own-browser-stop.cjs').stopOwnBrowser(browser.chrome);
        }
      } catch {}
      await Promise.race([
        new Promise(resolve => {
          if (browser.chrome.exitCode !== null || browser.chrome.signalCode !== null) resolve();
          else browser.chrome.once("exit", resolve);
        }),
        wait(2000)
      ]);
      try { fs.rmSync(browser.profile, { recursive: true, force: true }); } catch {}
    }
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
