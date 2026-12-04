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
    ".webmanifest": "application/manifest+json"
  };
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    if (relative.startsWith("service-worker.js")) {
      response.writeHead(404, { "cache-control": "no-store" }).end("disabled in test");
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gercek-hava-v10725-"));
  const debugPort = 19335;
  const chrome = spawn(process.env.CHROME_BIN || (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : "google-chrome"), [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`, "about:blank"
  ], { stdio: "ignore" });

  let targets = [];
  for (let attempt = 0; attempt < 80; attempt += 1) {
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
  const exceptions = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const handler = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) handler.reject(new Error(message.error.message));
      else handler.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      exceptions.push(message.params.exceptionDetails.text);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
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

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await evaluate("typeof mergeDstSafeHourlyTimeline === 'function' && typeof skyConditionFromCloudUv === 'function'")) break;
    await wait(100);
  }
  return { chrome, profile, socket, evaluate, exceptions };
}

async function main() {
  const server = await startServer();
  let browser;
  try {
    browser = await openChrome(`http://127.0.0.1:${server.address().port}/`);
    const result = JSON.parse(await browser.evaluate(`JSON.stringify((() => {
      const covers = [0, 19, 20, 34, 35, 50, 67, 68, 80, 90, 100];
      const nightIcons = covers.map(cover => ({
        cover,
        icon: skyConditionFromCloudUv(cover, 0, false, cover, cover, 0).icon
      }));

      const berlinSpring = {
        timezone: "Europe/Berlin",
        daily: { time: ["2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30"] }
      };
      const berlinStable = {
        timezone: "Europe/Berlin",
        daily: { time: ["2026-08-12", "2026-08-13", "2026-08-14"] }
      };
      const istanbul = {
        timezone: "Europe/Istanbul",
        daily: { time: ["2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30"] }
      };

      const fallStart = Date.parse("2026-10-24T22:00:00Z") / 1000;
      const fallTimes = Array.from({ length: 25 }, (_, index) => fallStart + index * 3600);
      const fall = mergeDstSafeHourlyTimeline(
        { timezone: "Europe/Berlin", daily: { time: ["2026-10-25"] }, hourly: {} },
        { hourly: { time: fallTimes, temperature_2m: fallTimes.map((_, index) => index) } }
      );

      const springStart = Date.parse("2026-03-28T23:00:00Z") / 1000;
      const springTimes = Array.from({ length: 23 }, (_, index) => springStart + index * 3600);
      const spring = mergeDstSafeHourlyTimeline(
        { timezone: "Europe/Berlin", daily: { time: ["2026-03-29"] }, hourly: {} },
        { hourly: { time: springTimes, temperature_2m: springTimes.map((_, index) => index) } }
      );

      const makePolarData = (dayKey, isDayValue, sunrise, sunset) => ({
        latitude: 69.6492,
        longitude: 18.9553,
        timezone: "Europe/Oslo",
        hourly: {
          time: Array.from({ length: 24 }, (_, hour) => dayKey + "T" + String(hour).padStart(2, "0") + ":00"),
          is_day: Array(24).fill(isDayValue)
        },
        daily: { time: [dayKey], sunrise: [sunrise], sunset: [sunset] }
      });
      setActiveLocationTimeZone("Europe/Oslo");
      const polarSummer = makePolarData("2026-06-21", 1, "2026-06-21T00:00", "2026-06-22T00:00");
      const polarWinter = makePolarData("2025-12-21", 0, "2025-12-21T00:00", "2025-12-21T00:00");
      const polarSummerMissingSun = makePolarData("2026-06-21", 1, null, null);
      const polarWinterMissingSun = makePolarData("2025-12-21", 0, null, null);
      const summerInfo = daySunInfo(polarSummer, "2026-06-21");
      const winterInfo = daySunInfo(polarWinter, "2025-12-21");
      const summerFallbackInfo = daySunInfo(polarSummerMissingSun, "2026-06-21");
      const winterFallbackInfo = daySunInfo(polarWinterMissingSun, "2025-12-21");

      setActiveLocationTimeZone("Europe/Berlin");
      const repeatedHourLabels = buildForecastTimeLabels([
        "2026-10-25T02:00:00+02:00",
        "2026-10-25T02:00:00+01:00",
        "2026-10-25T03:00:00+01:00"
      ]);

      const localHourString = (date, timeZone) => {
        const parts = new Intl.DateTimeFormat("en-CA", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          hourCycle: "h23"
        }).formatToParts(date);
        const value = type => parts.find(part => part.type === type)?.value;
        return value("year") + "-" + value("month") + "-" + value("day") + "T" + value("hour") + ":00";
      };
      const currentBandirmaHour = localHourString(new Date(), "Europe/Istanbul");
      const staleSydneyHour = localHourString(new Date(Date.now() - 6 * 3600000), "Europe/Istanbul");
      const fakeSources = [
        { key: "ecmwf", short: "ECMWF", modelParam: "ecmwf_ifs025", note: "test" },
        { key: "gfs", short: "GFS", modelParam: "gfs_seamless", note: "test" },
        { key: "icon", short: "ICON", modelParam: "icon_seamless", note: "test" }
      ];
      const transitionResults = fakeSources.map(source => ({
        source,
        available: true,
        idx: 0,
        time: staleSydneyHour,
        temp: 8,
        precipitation: 0,
        precipProb: 0,
        humidity: 70,
        weatherCode: 1,
        wind: 8,
        windDir: 180,
        condition: { icon: "bi-cloud-moon", text: "Az Bulutlu", rainy: false },
        data: {
          latitude: 40.3522,
          longitude: 27.9767,
          timezone: "Europe/Istanbul",
          hourly: {
            time: [staleSydneyHour, currentBandirmaHour],
            is_day: [0, 1],
            weather_code: [1, 1],
            temperature_2m: [8, 28],
            apparent_temperature: [7, 29],
            precipitation: [0, 0],
            precipitation_probability: [0, 0],
            relative_humidity_2m: [70, 45],
            uv_index: [0, 5],
            uv_index_clear_sky: [0, 6],
            cloud_cover: [25, 25],
            cloud_cover_low: [20, 20],
            cloud_cover_mid: [10, 10],
            cloud_cover_high: [0, 0],
            wind_speed_10m: [8, 18],
            wind_direction_10m: [180, 30],
            wind_gusts_10m: [12, 28]
          },
          daily: { time: [currentBandirmaHour.slice(0, 10)], sunrise: [null], sunset: [null] }
        }
      }));
      setActiveLocationTimeZone("Europe/Istanbul");
      renderModelCompare(transitionResults, transitionResults.map(value => ({ status: "fulfilled", value })));
      const modelTransitionIcons = [...document.querySelectorAll("#modelCards > div i.bi")].map(icon => icon.className);
      const refreshedTransition = transitionResults.map(result => modelSnapshotForActiveLocation(result));
      const unavailableBestFallback = modelSnapshotForActiveLocation({
        ...transitionResults[0],
        source: { key: "best", short: "ANA", modelParam: "best_match", note: "test" },
        available: false,
        idx: 0,
        temp: null,
        wind: null,
        condition: { icon: "bi-cloud-moon", text: "Az Bulutlu", rainy: false }
      });

      /* v10.8.20: radar son-kare etiketi bolumu KALDIRILDI — radarFrameTimeLabel
       * uretimden v10.7.68 ile cikti (commit 75a0b7d, RainViewer cikisi) ve
       * artik tanimli degil. Bu blok yuzunden test ReferenceError ile cokuyor,
       * dosyanin geri kalani hic kosmuyordu. */

      return {
        version: document.title,
        nightIcons,
        berlinSpringDetected: forecastCrossesUtcOffsetChange(berlinSpring),
        berlinStableDetected: forecastCrossesUtcOffsetChange(berlinStable),
        istanbulDetected: forecastCrossesUtcOffsetChange(istanbul),
        fallTimes: fall.hourly.time,
        springTimes: spring.hourly.time,
        fallMode: fall.timeline_mode,
        springMode: spring.timeline_mode,
        omCurrentFetchRemoved: typeof fetchOpenMeteoCurrent === "undefined",
        omMutationRemoved: !buildWeightedEnsemble.toString().includes("omCurrent") &&
          !buildWeightedEnsemble.toString().includes("hourly.cloud_cover[i] ="),
        isDayRequested: richHourlyVariables.includes("is_day"),
        polarSummerMode: summerInfo.polarMode,
        polarWinterMode: winterInfo.polarMode,
        polarSummerAllDay: [0, 6, 12, 18, 23].every(hour =>
          isDaytimeFor(polarSummer, "2026-06-21T" + String(hour).padStart(2, "0") + ":00")),
        polarWinterAllNight: [0, 6, 12, 18, 23].every(hour =>
          !isDaytimeFor(polarWinter, "2025-12-21T" + String(hour).padStart(2, "0") + ":00")),
        polarSummerFallbackMode: summerFallbackInfo.polarMode,
        polarWinterFallbackMode: winterFallbackInfo.polarMode,
        repeatedHourLabels,
        modelTransitionIcons,
        modelTransitionIndices: refreshedTransition.map(result => result.idx),
        modelTransitionTemps: refreshedTransition.map(result => result.temp),
        unavailableBestFallback: {
          available: unavailableBestFallback.available,
          idx: unavailableBestFallback.idx,
          temp: unavailableBestFallback.temp,
          icon: unavailableBestFallback.condition.icon
        },
      };
    })())`));

    assert.match(result.version, /v10\.\d+\.\d+$/,
      "surum damgasi okunabilmeli (v10.8.20: sabit v10.7.38 pimi kaldirildi — pim yuzunden bu test her yeni surumde kirilyordu ve hicbir kosucuda olmadigi icin fark edilmedi)");
    assert.deepEqual(
      result.nightIcons.filter(row => row.icon.includes("sun")),
      [],
      "gece bulut eşiklerinin hiçbiri güneş ikonu üretmemeli"
    );
    assert.equal(result.berlinSpringDetected, true);
    assert.equal(result.berlinStableDetected, false);
    assert.equal(result.istanbulDetected, false);
    assert.equal(result.fallMode, "utc-dst-safe");
    assert.equal(result.fallTimes.length, 25, "geri alınan saatte 25 fiziksel saat korunmalı");
    assert.equal(result.fallTimes.filter(value => value.includes("T02:00:00")).length, 2);
    assert.ok(result.fallTimes.some(value => value.endsWith("+02:00")));
    assert.ok(result.fallTimes.some(value => value.endsWith("+01:00")));
    assert.equal(new Set(result.fallTimes.map(Date.parse)).size, 25, "tekrarlanan 02:00 anları benzersiz olmalı");
    assert.equal(result.springMode, "utc-dst-safe");
    assert.equal(result.springTimes.length, 23, "ileri alınan saatte 23 fiziksel saat korunmalı");
    assert.equal(result.springTimes.some(value => value.includes("T02:00:00")), false);
    assert.equal(result.omCurrentFetchRemoved, true);
    assert.equal(result.omMutationRemoved, true);
    assert.equal(result.isDayRequested, true);
    assert.equal(result.polarSummerMode, "day");
    assert.equal(result.polarWinterMode, "night");
    assert.equal(result.polarSummerAllDay, true);
    assert.equal(result.polarWinterAllNight, true);
    assert.equal(result.polarSummerFallbackMode, "day");
    assert.equal(result.polarWinterFallbackMode, "night");
    assert.deepEqual(result.repeatedHourLabels, [
      "02:00 (UTC+02:00)",
      "02:00 (UTC+01:00)",
      "03:00"
    ]);
    assert.equal(result.modelTransitionIcons.length, 3);
    assert.equal(result.modelTransitionIcons.some(icon => icon.includes("moon")), false,
      "Sydney gece kartından Bandırma gündüz kartına ay ikonu taşınmamalı");
    assert.equal(result.modelTransitionIcons.every(icon => icon.includes("sun")), true,
      "Bandırma model kıyaslama kartlarının üçü de gündüz ikonu üretmeli");
    assert.deepEqual(result.modelTransitionIndices, [1, 1, 1],
      "konum değişiminde model kartları yeni konumun güncel saat satırını seçmeli");
    assert.deepEqual(result.modelTransitionTemps, [28, 28, 28]);
    assert.deepEqual(result.unavailableBestFallback, {
      available: true,
      idx: 1,
      temp: 28,
      icon: "bi-cloud-sun"
    }, "yalnız best_match kalırsa ham eski-konum sonucu aktif konumda yeniden kurulmalı");
    assert.deepEqual(browser.exceptions, []);
    console.log("Timezone/icon deterministic browser tests passed for v10.7.38.");
  } finally {
    if (browser) {
      browser.socket.close();
      browser.chrome.kill("SIGTERM");
    }
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
