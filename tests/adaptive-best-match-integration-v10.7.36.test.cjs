const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const reality = require("../reality-cloud.js");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

// Best Match still piggybacks on the existing model request; no extra API call is introduced.
assert.match(html, /source\.key === "best"[\s\S]*?"&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,rain,showers,snowfall,weather_code"/);

const start = html.indexOf("function bestMatchCurrentCloudMeta(bestResult)");
const end = html.indexOf("function formatSatelliteCloudReason(meta)", start);
assert.ok(start >= 0 && end > start, "adaptive Best Match helper block missing");

const context = {
  window: { RealityCloudV2: reality },
  isValidNumber: v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)),
  isDaytimeFor: () => true
};
vm.createContext(context);
vm.runInContext(html.slice(start, end) + "\nthis.__helpers={bestMatchCurrentCloudMeta,coreCurrentCloudDiagnostics,buildBestMatchCloudFallback,attachBestMatchCloudContext};", context);

const bestResult = {
  time: "2026-08-17T13:00",
  cloudCover: 72,
  data: { current: {
    time: "2026-08-17T13:00",
    cloud_cover: 72,
    cloud_cover_low: 10,
    cloud_cover_mid: 30,
    cloud_cover_high: 68
  }}
};
const modelResults = [
  { source: { key: "best", short: "ANA" }, cloudCover: 72 },
  { source: { key: "ecmwf", short: "ECMWF" }, cloudCover: 5 },
  { source: { key: "gfs", short: "GFS" }, cloudCover: 70 },
  { source: { key: "icon", short: "ICON" }, cloudCover: 75 }
];
const diagnostics = context.__helpers.coreCurrentCloudDiagnostics(modelResults);
assert.deepEqual(JSON.parse(JSON.stringify(diagnostics.coreModelClouds.map(({key,label,cloud}) => ({key,label,cloud})))), [
  { key: "ecmwf", label: "ECMWF", cloud: 5 },
  { key: "gfs", label: "GFS", cloud: 70 },
  { key: "icon", label: "ICON", cloud: 75 }
]);

const baseCurrent = { cloudCover: 37, forecastCloudCover: 37, condition: { text: "Parçalı Bulutlu", icon: "bi-cloud", rainy: false } };
const fallback = context.__helpers.buildBestMatchCloudFallback(bestResult, baseCurrent, modelResults);
assert.equal(fallback.decisionMode, "best-supported");
assert.equal(fallback.bestSupportCount, 2);
assert.equal(fallback.effectiveCloud, 69);
assert.equal(fallback.bestMatchHighCloud, 68);

// Direct satellite still wins; model fallback is only used when direct satellite is absent.
assert.match(html, /rawInitialSatelliteObservation\?\.usableForCloud === true/);
assert.match(html, /const modelFallbackObservation = buildBestMatchCloudFallback\(best, baseActiveCurrent, successful\)/);
assert.match(html, /const fallbackObservation = initialSatelliteObservation\s*\?\s*null\s*:\s*modelFallbackObservation/);
// v10.8.44: gec uydu isleyicisi uyduGecSonucUygula'ya tasindi (yerlesme kaydindan
// ONCE calisir). Sozlesme ayni: yalniz kullanilabilir gozlem, degismemis Core3 tabanina.
assert.match(html, /const kullanilabilir = gozlem\?\.usableForCloud === true;/);
assert.match(html, /if \(kullanilabilir && snapshotEslesti && baseCurrent\)/);
assert.match(html, /const cloudObservation = initialSatelliteObservation \|\| fallbackObservation/);
assert.match(html, /const gozlenen = applySatelliteCloudToCurrent\(baseCurrent, baglamli\)/);
assert.match(html, /baseCurrent: baseActiveCurrent, best, modelFallbackObservation/);

// The adaptive model fallback remains a Now-only diagnostic; hourly/daily Core3 arrays are not rewritten.
assert.doesNotMatch(html.slice(start, end), /hourly\.cloud_cover\s*=|daily\.weather_code\s*=/);

console.log("v10.7.36 adaptive Best Match integration contract passed.");
