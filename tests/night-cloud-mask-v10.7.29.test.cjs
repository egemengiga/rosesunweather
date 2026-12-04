const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { baslangicSupur } = require("./lib/oksuz-temizle.cjs");

const root = path.resolve(__dirname, "..");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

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
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    if (relative.startsWith("service-worker.js")) {
      response.writeHead(404, { "cache-control": "no-store" }).end("disabled in Cloud Mask test");
      return;
    }
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end("not found");
      return;
    }
    response.writeHead(200, {
      "content-type": mime[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-store"
    });
    if (relative === "index.html") {
      const body = fs.readFileSync(file, "utf8")
        .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/, "")
        .replace(/<link rel="stylesheet" href="https:\/\/cdn\.jsdelivr\.net[^>]+>/, "")
        .replace(/<link rel="stylesheet" href="https:\/\/unpkg\.com[^>]+>/, "");
      response.end(body);
      return;
    }
    fs.createReadStream(file).pipe(response);
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function openChrome(url) {
  try { baslangicSupur(); } catch {}   // v10.8.31: once eski oksuzleri supur
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gercek-hava-night-clm-"));
  const debugPort = 19339;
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
  if (!page) throw new Error("Chrome CDP target not found");

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const handler = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) handler.reject(new Error(message.error.message));
      else handler.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeoutId = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout: ${method}`));
    }, 60000);
    pending.set(id, {
      resolve: value => { clearTimeout(timeoutId); resolve(value); },
      reject: error => { clearTimeout(timeoutId); reject(error); }
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if (await evaluate("typeof setActiveLocationTimeZone === 'function' && typeof fetchEumetsatNightCloudObservation === 'function' && typeof window.RealityCloudV2?.buildCloudMaskObservation === 'function'")) break;
    } catch {}
    await wait(100);
  }
  return { chrome, socket, evaluate, exceptions };
}

async function main() {
  const server = await startServer();
  let browser;
  try {
    browser = await openChrome(`http://127.0.0.1:${server.address().port}/`);
    const result = JSON.parse(await browser.evaluate(`(async () => JSON.stringify(await (async () => {
      setActiveLocationTimeZone("Europe/Istanbul");
      const timezoneBefore = activeLocationTimeZone;
      const sampleTime = await fetchLatestEumetsatCloudMaskTime();
      const observation = await fetchEumetsatNightCloudObservation(40.3522, 27.9767);
      const routedObservation = await fetchCurrentCloudObservation(40.3522, 27.9767);
      if (!observation) return {
        title: document.title,
        sampleTime,
        observation: null,
        timezoneBefore,
        timezoneAfter: activeLocationTimeZone
      };
      const dryCurrent = {
        cloudCover: 41,
        forecastCloudCover: 41,
        condition: { icon: "bi-cloud-moon", text: "Az Bulutlu", rainy: false }
      };
      const nightCurrent = window.RealityCloudV2.applyObservationToCurrent(dryCurrent, observation, false);
      const dayCurrent = window.RealityCloudV2.applyObservationToCurrent(dryCurrent, observation, true);
      return {
        title: document.title,
        sampleTime,
        observation,
        routedKind: routedObservation?.kind || null,
        nightCondition: nightCurrent.condition.text,
        nightCloudCover: nightCurrent.cloudCover,
        nightWeight: nightCurrent.currentCloudObservation?.satelliteWeight ?? null,
        nightMaskGulfDetected: nightCurrent.currentCloudObservation?.nightMaskGulfDetected === true,
        dayCondition: dayCurrent.condition.text,
        dayCloudCover: dayCurrent.cloudCover,
        dayWeight: dayCurrent.currentCloudObservation?.satelliteWeight ?? null,
        reason: formatSatelliteCloudReason(nightCurrent.currentCloudObservation),
        fixedNight: isNightForCloudObservation(40.3522, 27.9767, new Date("2026-08-16T19:47:00Z")),
        fixedDay: isNightForCloudObservation(40.3522, 27.9767, new Date("2026-08-16T09:00:00Z")),
        timezoneBefore,
        timezoneAfter: activeLocationTimeZone
      };
    })()))()`));

    /* v10.8.16: Bu iddia `v10.7.76` surumune CIVILENMISTI ve o surumden beri
     * her yayinda kiriliyordu — yani gece bulut maskesi yolunu korudugu sanilan
     * test aslinda kosmuyordu (16.09/17.09 denetiminde yakalandi). Amaci
     * korunur: baslikta gecerli bicimde bir surum damgasi bulunmalidir.
     * Belirli bir surum numarasina sabitlenmez; aksi halde her yayin bu testi
     * yeniden kirar ve gercek gece regresyonlari gurultunun icinde kaybolur. */
    assert.match(result.title, /v\d+\.\d+\.\d+$/,
      `baslikta surum damgasi bulunmali, gelen: ${result.title}`);
    /* v10.8.17 duzeltmesi — SAGLAYICI ERISILEMEZLIGI ILE GERCEK REGRESYON AYRILDI.
     *
     * `sampleTime` EUMETSAT GetCapabilities'teki zaman boyutundan gelir; yani
     * gozlemin kendisiyle AYNI dis bagimliliga dayanir. Test, gozlem yokken
     * zarifce "DOGRULANAMADI" deyip cikiyordu ama zaman boyutu alinamadiginda
     * sert patliyordu. Bu tutarsizlik yuzunden saglayici gecici olarak zaman
     * boyutu vermediginde test SAHTE bir basarisizlik uretiyordu (17.09.2026'da
     * ayni kok neden `run-test-ortami-dogrula.sh` icinde de "H40B karolari TIME
     * tasimali" bulgusu olarak gorundu ve tekrar kosuda kendiliginden gecti).
     *
     * Ayrim korunur: ikisi de yoksa saglayiciya ulasilamamistir ve vaka
     * ATLANIR (sessizce PASS SAYILMAZ, ekrana yazilir). Ama GOZLEM VARKEN
     * zamani yoksa bu gercek bir regresyondur ve test patlar. */
    if (!result.sampleTime && !result.observation) {
      assert.equal(result.timezoneAfter, result.timezoneBefore,
        "unavailable Cloud Mask must not mutate the active IANA timezone");
      console.log("Night Cloud Mask live WMS/CORS: DOĞRULANAMADI (EUMETSAT zaman boyutu ve gözlem alınamadı).");
      return;
    }
    assert.ok(result.sampleTime && Number.isFinite(Date.parse(result.sampleTime)),
      `gözlem varken EUMETSAT ürün zamanı açıkça taşınmalı, gelen: ${result.sampleTime}`);
    if (!result.observation) {
      assert.equal(result.timezoneAfter, result.timezoneBefore,
        "unavailable Cloud Mask must not mutate the active IANA timezone");
      console.log(`Night Cloud Mask live WMS/CORS: DOĞRULANAMADI (${result.sampleTime}; usable observation unavailable).`);
      return;
    }
    assert.ok(result.observation, "live EUMETSAT Cloud Mask observation must be available");
    assert.equal(result.observation.kind, "cloud-mask");
    assert.equal(result.routedKind, "cloud-mask", "night routing must select EUMETSAT Cloud Mask");
    assert.equal(result.observation.usableForCloud, true);
    assert.ok(result.observation.ageMinutes <= 45, "stale Cloud Mask must not be accepted");
    assert.ok(result.observation.localCloudPct >= 0 && result.observation.localCloudPct <= 100);
    /* v10.8.17/v10.8.37 — canlı veriyle değişen yolu, gerçekten devreye giren
     * koruma bayrağı üzerinden denetle.
     *
     * Bu blok eskiden sunu sart kosuyordu: dogrulanmamis rendered WMS RGB karar
     * DISI birakilsin (nightCloudCover === 41, yani Core degeri aynen kalsin;
     * dayWeight === 0). O "semantik karantina" v10.7.66 guarded-blend
     * restorasyonunda BILEREK kaldirildi — gerekcesi tests/caldiran-contract-
     * v10.7.71.test.cjs icinde belgelidir: karantina sahada olgunlasmis harman
     * davranisini bozuyordu. Test o gunden beri kirikti ve gece bulut maskesi
     * yolunu korudugu SANILIYORDU; 17.09.2026 denetiminde yakalandi.
     *
     * v10.8.17 testi yanlışlıkla her >=10 puan farkı `nightMaskGulf` sayıyordu.
     * Oysa gerçek kapı; aşırı bulutlu maske, >=55 puan uçurum ve en az iki
     * bağımsız düşük model kanıtını birlikte ister. Testin sabit Core fixture'ı
     * bu bağımsız kanalları sağlamaz. Ayrıca gecikmiş-açık arbitrajı, geniş sahne
     * de açıkken ağırlık metası 1'in altında olsa bile sayıyı doğrudan maskeye
     * indirebilir; bu bilinçli asimetrik yoldur. Harman zorunluluğu yalnız
     * `nightMaskGulfDetected` bayrağı gerçekten açıksa aranır. */
    const core = 41;
    const uydu = Number(result.observation.observedCloud);
    const altSinir = Math.min(core, uydu);
    const ustSinir = Math.max(core, uydu);
    console.log(`Night Cloud Mask live sample: core=${core}, satellite=${uydu}, result=${result.nightCloudCover}, weight=${result.nightWeight}, gulf=${result.nightMaskGulfDetected}.`);
    assert.ok(result.nightCloudCover >= altSinir && result.nightCloudCover <= ustSinir,
      `guarded-blend: sonuc Core (${core}) ile uydu (${uydu}) ARASINDA kalmali, gelen: ${result.nightCloudCover}`);
    assert.ok(result.nightWeight !== null && result.nightWeight >= 0 && result.nightWeight <= 1,
      `gece maske agirligi 0..1 olmali, gelen: ${result.nightWeight}`);
    if (result.nightMaskGulfDetected) {
      assert.ok(result.nightWeight <= 0.30,
        `nightMaskGulf agirligi <=0.30 olmali, gelen: ${result.nightWeight}`);
      assert.notEqual(result.nightCloudCover, uydu,
        "nightMaskGulf acikken WMS RGB Core'u tek basina ezmemeli");
    }
    assert.ok(Number.isFinite(result.dayCloudCover), "day Cloud Mask fusion must remain numeric");
    assert.ok(result.dayWeight !== null && result.dayWeight >= 0 && result.dayWeight <= 1,
      `gunduz maske agirligi 0..1 araliginda ve acikca tasinmali, gelen: ${result.dayWeight}`);
    assert.equal(typeof result.observation.categoricalSemanticsVerified, "boolean",
      "kaynak semantigi durustce etiketlenmeli (v10.7.66 sozlesmesi)");
    assert.equal(result.fixedNight, true);
    assert.equal(result.fixedDay, false);
    assert.equal(result.timezoneAfter, result.timezoneBefore, "Cloud Mask must not mutate the active IANA timezone");
    assert.deepEqual(browser.exceptions, []);
    console.log(`Night Cloud Mask live WMS/CORS passed: ${result.sampleTime}, ${result.observation.localCloudPct}% local cloud, weight=${result.nightWeight}, gulf=${result.nightMaskGulfDetected}.`);
  } finally {
    if (browser) {
      browser.socket.close();
      browser.chrome.kill("SIGTERM");
    }
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
