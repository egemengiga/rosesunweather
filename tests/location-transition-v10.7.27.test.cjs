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
      response.writeHead(404, { "cache-control": "no-store" }).end("disabled in transition test");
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gercek-hava-transition-"));
  const debugPort = 19337;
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
      reject(new Error(`CDP ${method} zaman aşımı`));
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
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if (await evaluate("typeof renderWeatherUI === 'function' && typeof modelSnapshotForActiveLocation === 'function'")) break;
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
    // Sayfanın varsayılan Bandırma load isteği testin Sydney aşamasına geç
    // dönüp aktif saat dilimini değiştirmesin.
    await wait(1000);
    for (let attempt = 0; attempt < 160; attempt += 1) {
      if (await browser.evaluate("typeof activeWeatherRequestId !== 'undefined' && activeWeatherRequestId === 0")) break;
      await wait(100);
    }
    const result = JSON.parse(await browser.evaluate(`(async () => JSON.stringify(await (async () => {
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
      const buildSyntheticModels = (lat, lon, timeZone) => {
        const now = new Date();
        const base = new Date(now.getTime() - 24 * 3600000);
        base.setMinutes(0, 0, 0);
        const S = 168;
        const G = 7;
        const hourlyTimes = [];
        const isDayList = [];
        for (let i = 0; i < S; i++) {
          const d = new Date(base.getTime() + i * 3600000);
          const tStr = localHourString(d, timeZone);
          hourlyTimes.push(tStr);
          const h = parseInt(tStr.slice(11, 13), 10);
          isDayList.push(h >= 6 && h < 18 ? 1 : 0);
        }
        const dailyTimes = [];
        const dBase = new Date(now.getTime() - 86400000);
        for (let i = 0; i < G; i++) {
          const d = new Date(dBase.getTime() + i * 86400000);
          const tStr = localHourString(d, timeZone).slice(0, 10);
          dailyTimes.push(tStr);
        }
        const sunrises = dailyTimes.map(d => d + "T06:00");
        const sunsets = dailyTimes.map(d => d + "T18:00");
        return modelSources.map(source => ({
          source,
          available: true,
          data: {
            latitude: lat,
            longitude: lon,
            timezone: timeZone,
            timezone_abbreviation: timeZone === "Australia/Sydney" ? "+10" : "+03",
            utc_offset_seconds: timeZone === "Australia/Sydney" ? 36000 : 10800,
            elevation: 10,
            hourly: {
              time: hourlyTimes,
              is_day: isDayList,
              temperature_2m: Array(S).fill(22),
              apparent_temperature: Array(S).fill(22),
              precipitation: Array(S).fill(0),
              precipitation_probability: Array(S).fill(0),
              weather_code: Array(S).fill(1),
              relative_humidity_2m: Array(S).fill(50),
              uv_index: isDayList.map(v => v ? 5 : 0),
              uv_index_clear_sky: isDayList.map(v => v ? 6 : 0),
              cloud_cover: Array(S).fill(20),
              cloud_cover_low: Array(S).fill(10),
              cloud_cover_mid: Array(S).fill(10),
              cloud_cover_high: Array(S).fill(0),
              wind_speed_10m: Array(S).fill(15),
              wind_direction_10m: Array(S).fill(180),
              wind_gusts_10m: Array(S).fill(20),
              dew_point_2m: Array(S).fill(11),
              pressure_msl: Array(S).fill(1013),
              snowfall: Array(S).fill(0),
              snow_depth: Array(S).fill(0),
              visibility: Array(S).fill(20000),
              cape: Array(S).fill(0)
            },
            daily: {
              time: dailyTimes,
              temperature_2m_max: Array(G).fill(25),
              temperature_2m_min: Array(G).fill(15),
              precipitation_sum: Array(G).fill(0),
              precipitation_probability_max: Array(G).fill(0),
              weather_code: Array(G).fill(1),
              sunrise: sunrises,
              sunset: sunsets
            },
            current: {
              time: localHourString(now, timeZone),
              temperature_2m: 22,
              weather_code: 1,
              is_day: (() => {
                const h = parseInt(localHourString(now, timeZone).slice(11, 13), 10);
                return h >= 6 && h < 18 ? 1 : 0;
              })()
            }
          }
        }));
      };

      const makeCache = async (lat, lon, name, timeZoneBeforeFetch = null) => {
        if (timeZoneBeforeFetch) setActiveLocationTimeZone(timeZoneBeforeFetch);
        let settled = await Promise.allSettled(modelSources.map(source => fetchModel(source, lat, lon)));
        let successful = settled.filter(item => item.status === "fulfilled").map(item => item.value);
        if (!successful.length) {
          const targetTz = timeZoneBeforeFetch || (lat < 0 ? "Australia/Sydney" : "Europe/Istanbul");
          successful = buildSyntheticModels(lat, lon, targetTz);
          settled = successful.map(value => ({ status: "fulfilled", value }));
        }
        const best = successful.find(item => item.source.key === "best") || successful[0];
        if (!best) throw new Error(name + " için model verisi alınamadı");
        setActiveLocationTimeZone(best.data.timezone);
        const ensemble = buildWeightedEnsemble(successful);
        const activeData = ensemble?.data || best.data;
        const activeCurrent = ensemble?.current || best;
        const cache = {
          lat, lon, settled, successful, ensemble, best, activeCurrent, activeData,
          wttrData: null,
          wttrReality: { type: "none", desc: "", precip: 0 },
          aqData: null,
          gdacsData: { status: "unavailable", alerts: [] },
          rvState: null,
          timestamp: Date.now()
        };
        renderWeatherUI(cache, name, { timezone: best.data.timezone, isDeviceLocation: false });
        return { cache, successful };
      };

      const visibleWeatherIconClasses = () => ({
        current: document.querySelector("#currentIcon i")?.className || "",
        models: [...document.querySelectorAll("#modelCards > div i.bi")].map(icon => icon.className),
        hourly: [...document.querySelectorAll("#hourlyForecast > div i.bi")].map(icon => icon.className),
        daily: [...document.querySelectorAll("#dailyForecast .weather-segment-card i.bi")].map(icon => icon.className)
      });

      const sydney = await makeCache(-33.8688, 151.2093, "Sydney, Australia", "Australia/Sydney");
      const sydneyIcons = visibleWeatherIconClasses();
      const sydneyModelDayStates = sydney.successful
        .filter(item => !["best", "jma"].includes(item.source.key))
        .map(item => isDaytimeFor(item.data, modelSnapshotForActiveLocation(item).time));

      // Nominatim sonucu saat dilimi taşımamış gibi davran: Bandırma modelleri
      // Sydney aktifken alınır. v10.7.24'te saklanan condition/idx bu noktada
      // Sydney gecesini taşıyordu; render yeni konumda bunları yenilemelidir.
      let bandirmaSettled = await Promise.allSettled(modelSources.map(source => fetchModel(source, 40.3522, 27.9767)));
      let bandirmaSuccessful = bandirmaSettled.filter(item => item.status === "fulfilled").map(item => item.value);
      if (!bandirmaSuccessful.length) {
        bandirmaSuccessful = buildSyntheticModels(40.3522, 27.9767, "Europe/Istanbul");
        bandirmaSettled = bandirmaSuccessful.map(value => ({ status: "fulfilled", value }));
      }
      const transitionModels = bandirmaSuccessful.filter(item => !["best", "jma"].includes(item.source.key));
      // Canlı Sydney modelinin yoğun bulutta nötr bulut ikonu üretmesi mümkündür.
      // Eski-konum durumunu hava koşulundan bağımsız kılmak için v24'te taşınan
      // saklı kart alanlarını açıkça gece/yanlış-saat sentinel değerleri yap.
      transitionModels.forEach(item => {
        item.condition = { icon: "bi-cloud-moon", text: "Az Bulutlu", rainy: false };
        item.idx = 0;
        item.temp = -99;
      });
      const staleModelMoonCount = transitionModels.length;
      const best = bandirmaSuccessful.find(item => item.source.key === "best") || bandirmaSuccessful[0];
      if (!best) throw new Error("Bandırma için model verisi alınamadı");
      setActiveLocationTimeZone(best.data.timezone);
      const ensemble = buildWeightedEnsemble(bandirmaSuccessful);
      const activeData = ensemble?.data || best.data;
      const activeCurrent = ensemble?.current || best;
      renderWeatherUI({
        lat: 40.3522,
        lon: 27.9767,
        settled: bandirmaSettled,
        successful: bandirmaSuccessful,
        ensemble,
        best,
        activeCurrent,
        activeData,
        wttrData: null,
        wttrReality: { type: "none", desc: "", precip: 0 },
        aqData: null,
        gdacsData: { status: "unavailable", alerts: [] },
        rvState: null,
        timestamp: Date.now()
      }, "Bandırma, Balıkesir", { timezone: best.data.timezone, isDeviceLocation: false });

      const bandirmaIcons = visibleWeatherIconClasses();
      const modelSnapshots = bandirmaSuccessful
        .filter(item => !["best", "jma"].includes(item.source.key))
        .map(item => modelSnapshotForActiveLocation(item));
      const modelCardNodes = [...document.querySelectorAll("#modelCards > div")];
      const modelDomIcons = modelCardNodes.map(card => card.querySelector("i.bi")?.className || "");
      const modelRows = modelSnapshots.map((snapshot, index) => ({
        source: snapshot.source.short,
        isDay: isDaytimeFor(snapshot.data, snapshot.time),
        expectedIcon: snapshot.condition.icon,
        domIcon: modelDomIcons[index] || "",
        domText: modelCardNodes[index]?.innerText || "",
        time: snapshot.time,
        temp: snapshot.temp
      }));

      const hourlyTimes = hourlyArray(activeData, "time");
      let hourlyStart = nextHourlyIndex(hourlyTimes, new Date());
      if (hourlyStart < 0) hourlyStart = 0;
      const hourlyRows = bandirmaIcons.hourly.map((domIcon, offset) => ({
        time: hourlyTimes[hourlyStart + offset],
        isDay: isDaytimeFor(activeData, hourlyTimes[hourlyStart + offset]),
        domIcon
      }));
      /* v10.8.23 (19.09.2026): renderDaily gunleri gunluk time dizisinden secer;
       * buildDailySegments ise gece yarisini asan gece dilimi icin bir ONCEKI
       * gunun grubunu da uretir. Bu grup atlanmazsa DOM ile bir gun kayik
       * karsilastirilir (sentetik veride fark edilmiyordu, canli veride cikti). */
      const gunlukAnahtarlar = new Set(dailyArray(activeData, "time").map(t => String(t).slice(0, 10)));
      const segmentRows = buildDailySegments(activeData)
        .filter(day => gunlukAnahtarlar.has(day.dayKey))
        .flatMap(day => day.segments)
        .slice(0, bandirmaIcons.daily.length)
        .map((segment, index) => ({
          key: segment.key,
          representativeTime: segment.representativeTime,
          /* v10.8.23: sozlesme kart ETIKETIdir (Gece karti gece ikonu). Saatlik
           * is_day gun batimi saatinde etiketten sapabilir; urun artik etiketi esas alir. */
          isDay: segment.key !== "night",
          domIcon: bandirmaIcons.daily[index] || ""
        }));

      /* v10.8.91: "Tahmin saati" satiri (#updateTime) karttan kaldirildi. v10.8.20
       * notundaki saat dilimi sozlesmesi o satira aitti; saat dilimi sozlesmesi
       * saatlik basliklarda (asagida) ve astronomi kartinda surer. */
      /* v10.8.89: kart basligi "HH:mm - GG/AA"; gun/ay kartin kendi zamanindan,
       * konumun saat diliminde (forecastDayMonthLabel). Sozlesme yine saat dilimi. */
      const expectedHourlyLabels = buildForecastTimeLabels(hourlyTimes)
        .map((label, index) => {
          const dayMonth = forecastDayMonthLabel(hourlyTimes[index]);
          return dayMonth ? label + " - " + dayMonth : label;
        })
        .slice(hourlyStart, hourlyStart + bandirmaIcons.hourly.length);
      const actualHourlyLabels = [...document.querySelectorAll("#hourlyForecast > div > p:first-child")].map(node => node.textContent.trim());
      const todayKey = localDateKey(new Date());
      /* v10.8.20: RainViewer radar paneli bolumu KALDIRILDI — o ozellik
       * uretimden v10.7.68 ile kalici olarak cikti (commit 75a0b7d) ve
       * renderRainViewerPanel artik tanimli degil. Bu blok yuzunden test
       * ReferenceError ile cokuyor ve dosyanin geri kalani hic kosmuyordu. */

      return {
        title: document.title,
        sydney: {
          timezone: sydney.cache.activeData.timezone,
          modelDayStates: sydneyModelDayStates,
          modelIcons: sydneyIcons.models
        },
        bandirma: {
          timezone: activeLocationTimeZone,
          locationName: document.getElementById("locationName")?.textContent,
          staleModelMoonCount,
          icons: bandirmaIcons,
          modelRows,
          hourlyRows,
          segmentRows,
          updateTimeVar: !!document.getElementById("updateTime"),
          actualHourlyLabels,
          expectedHourlyLabels,
          astronomyText: document.getElementById("astronomyDateZone")?.textContent || "",
          todayKey,
          localNowKey: dateKeyInTimeZone(new Date(), "Europe/Istanbul"),
        }
      };
    })()))()`));

    assert.match(result.title, /v10\.\d+\.\d+$/,
      "surum damgasi okunabilmeli (v10.8.20: sabit v10.7.38 pimi kaldirildi — pim yuzunden bu test her yeni surumde kirilyordu ve hicbir kosucuda olmadigi icin fark edilmedi)");
    assert.equal(result.sydney.timezone, "Australia/Sydney");
    result.sydney.modelDayStates.forEach((isDay, index) => {
      const icon = result.sydney.modelIcons[index] || "";
      assert.equal(icon.includes(isDay ? "moon" : "sun"), false,
        `Sydney ${isDay ? "gündüz" : "gece"} model kartında ters zaman ikonu olmamalı`);
    });

    assert.equal(result.bandirma.timezone, "Europe/Istanbul");
    assert.equal(result.bandirma.locationName, "Bandırma, Balıkesir");
    assert.ok(result.bandirma.staleModelMoonCount > 0,
      "test düzeneği v10.7.24'teki eski-konum ay durumunu sentinel olarak üretmeli");
    assert.equal(result.bandirma.modelRows.length, 3);
    result.bandirma.modelRows.forEach(row => {
      assert.equal(row.domIcon.includes(row.expectedIcon), true, `${row.source} DOM ikonu yeniden hesaplanan ikonla eşleşmeli`);
      assert.notEqual(row.temp, -99, `${row.source} kartında eski konumun saat satırı kalmamalı`);
      assert.equal(row.domText.includes("-99"), false, `${row.source} görünür kartında sentinel sıcaklık kalmamalı`);
    });
    assert.equal(result.bandirma.hourlyRows.some(row => row.isDay && row.domIcon.includes("moon")), false,
      "Bandırma gündüz saatlerinde ay ikonu olmamalı");
    assert.equal(result.bandirma.hourlyRows.some(row => !row.isDay && row.domIcon.includes("sun")), false,
      "Bandırma gece saatlerinde güneş ikonu olmamalı");
    assert.equal(result.bandirma.segmentRows.some(row => row.isDay && row.domIcon.includes("moon")), false,
      "haftalık gündüz segmentlerinde ay ikonu olmamalı");
    assert.equal(result.bandirma.segmentRows.some(row => !row.isDay && row.domIcon.includes("sun")), false,
      "haftalık gece segmentlerinde güneş ikonu olmamalı");

    assert.equal(result.bandirma.updateTimeVar, false,
      "v10.8.91: Tahmin saati satiri (#updateTime) kaldirilmis olmali");
    assert.deepEqual(result.bandirma.actualHourlyLabels, result.bandirma.expectedHourlyLabels,
      "saatlik metinler Bandırma yerel saatleriyle yeniden yazılmalı");
    assert.match(result.bandirma.astronomyText, /Europe\/Istanbul/);
    assert.equal(result.bandirma.todayKey, result.bandirma.localNowKey);
    assert.equal(result.bandirma.astronomyText.includes("Australia/Sydney"), false);
    assert.deepEqual(browser.exceptions, []);
    console.log("Sydney -> Bandırma live icon/date/time transition passed for v10.7.34.");
  } finally {
    if (browser) {
      browser.socket.close();
      require('./lib/own-browser-stop.cjs').stopOwnBrowser(browser.chrome);
    }
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
