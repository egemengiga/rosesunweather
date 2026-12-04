const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const reality = require("../reality-cloud.js");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

// Existing Best Match request must carry current total+layer cloud data without a second API call.
assert.match(html, /source\.key === "best"[\s\S]*?"&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,rain,showers,snowfall,weather_code"/);

// Extract Best Match helper block and execute it against a realistic Open-Meteo response shape.
const start = html.indexOf("function bestMatchCurrentCloudMeta(bestResult)");
const end = html.indexOf("function formatSatelliteCloudReason(meta)", start);
assert.ok(start >= 0 && end > start, "Best Match cloud helper block missing");
const context = {
  window: { RealityCloudV2: reality },
  isValidNumber: v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)),
  isDaytimeFor: () => true
};
vm.createContext(context);
vm.runInContext(html.slice(start, end) + "\nthis.__helpers={bestMatchCurrentCloudMeta,coreCurrentCloudDiagnostics,buildBestMatchCloudFallback,attachBestMatchCloudContext};", context);

const bestResult = {
  time: "2026-08-17T12:30",
  cloudCover: 77,
  data: { current: {
    time: "2026-08-17T12:30",
    cloud_cover: 64,
    cloud_cover_low: 12,
    cloud_cover_mid: 25,
    cloud_cover_high: 58
  }}
};
const meta = context.__helpers.bestMatchCurrentCloudMeta(bestResult);
assert.deepEqual(JSON.parse(JSON.stringify(meta)), {
  cloud: 64, lowCloud: 12, midCloud: 25, highCloud: 58,
  sampleTime: "2026-08-17T12:30", source: "Open-Meteo Best Match current"
});
const baseCurrent = { cloudCover: 20, forecastCloudCover: 20, condition: { text: "Az Bulutlu", icon: "bi-cloud-sun", rainy: false } };
const modelResults = [
  { source: { key: "ecmwf", short: "ECMWF" }, cloudCover: 20 },
  { source: { key: "gfs", short: "GFS" }, cloudCover: 22 },
  { source: { key: "icon", short: "ICON" }, cloudCover: 18 }
];
const fallback = context.__helpers.buildBestMatchCloudFallback(bestResult, baseCurrent, modelResults);
assert.equal(fallback.kind, "model-fallback");
assert.equal(fallback.bestMatchCloud, 64);
assert.equal(fallback.bestMatchLowCloud, 12);
assert.equal(fallback.bestMatchMidCloud, 25);
assert.equal(fallback.bestMatchHighCloud, 58);
assert.equal(fallback.isObservation, false);

const satellite = context.__helpers.attachBestMatchCloudContext({ kind: "cloud-mask", observedCloud: 50 }, bestResult);
assert.equal(satellite.bestMatchCloud, 64);
assert.equal(satellite.bestMatchHighCloud, 58);

// Flow contract: direct satellite wins, while the model fallback is also attached as
// freshness/conflict context and only becomes the primary observation if satellite is absent.
assert.match(html, /rawInitialSatelliteObservation\?\.usableForCloud === true/);
assert.match(html, /const modelFallbackObservation = buildBestMatchCloudFallback\(best, baseActiveCurrent, successful\)/);
assert.match(html, /const fallbackObservation = initialSatelliteObservation\s*\?\s*null\s*:\s*modelFallbackObservation/);
// v10.8.44: uydu hala yoldaysa ayni konumun taze son uydu gozlemi (yasi yeniden hesaplanmis).
// v10.8.77: uydu SONUCLANIP kullanilamadiysa da taze son gozlem model yedeginden once gelir
// (kilit tests/gece-bulut-dom-v10.8.77.test.cjs); yeni uydu kullanilabilirse o kullanilir.
assert.match(html, /const yeniUyduKullanilabilir = satelliteState\.settled && satelliteState\.value\?\.usableForCloud === true;/);
assert.match(html, /const onbellekUyduGozlemi = yeniUyduKullanilabilir \? null : uyduBulutSonAl\(coordKey, lat, lon\);/);
assert.match(html, /attachBestMatchCloudContext\(\s*yeniUyduKullanilabilir \? satelliteState\.value : \(onbellekUyduGozlemi \|\| \(satelliteState\.settled \? satelliteState\.value : null\)\),\s*best,\s*modelFallbackObservation\s*\)/);
assert.match(html, /const cloudObservation = initialSatelliteObservation \|\| fallbackObservation/);
// Late direct satellite completion must replace the temporary model fallback against the unmodified Core3 base.
// v10.8.44: gec isleyici uyduGecSonucUygula (yerlesme kaydindan once).
assert.match(html, /const gozlenen = applySatelliteCloudToCurrent\(baseCurrent, baglamli\)/);
assert.match(html, /baseCurrent: baseActiveCurrent, best, modelFallbackObservation/);

console.log("v10.7.35 global cloud integration contract passed.");
