(async () => {
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
function take(re) {
  const m = html.match(re);
  assert.ok(m, `source block not found: ${re}`);
  return m[0];
}
const dataAge = take(/const WEATHER_DATA_MAX_AGE_MS\s*=\s*[^;]+;/);
const refreshConsts = take(/const WEATHER_AUTO_REFRESH_INTERVAL_MS[\s\S]*?let weatherLastAutoRefreshAttemptAt = 0;/);
const contextFn = take(/function getCurrentWeatherRefreshContext\(\)[\s\S]*?\n\}/);
/* v10.7.93: üç deneme + sahiplik kapıları `ghVeriGetirUcDeneme` yardımcısına
 * taşındı; `refreshWeatherIfStale` artık onu çağırıyor. Yardımcı bu sandbox'a
 * alınmazsa fonksiyon `ReferenceError` ile düşer. */
const retryFn = take(/let ghAktifRetryGrubu = null;[\s\S]*?(?=async function refreshWeatherIfStale)/);
const refreshFn = take(/async function refreshWeatherIfStale\(reason = "interval"\)[\s\S]*?\n\}/);
const setupFn = take(/function setupWeatherFreshnessController\(\)[\s\S]*?\n\}/);

let now = 1_800_000_000_000;
const documentListeners = {};
const windowListeners = {};
const calls = [];
const sandbox = {
  console,
  Date: class extends Date { static now() { return now; } },
  setInterval(fn, ms) { sandbox.interval = { fn, ms }; return 123; },
  document: {
    visibilityState: "visible",
    addEventListener(type, fn) { documentListeners[type] = fn; }
  },
  window: {
    addEventListener(type, fn) { windowListeners[type] = fn; }
  }
};
sandbox.__hostCalls = calls;
vm.createContext(sandbox);
vm.runInContext(`
  let lastWeatherRenderSnapshot = null;
  let activeWeatherCoordKey = null;
  let manualEditing = false;
  function manualLocationEditingActive() { return manualEditing; }
  function hasActiveWeatherRequestForCoord() { return false; }
  async function getWeather(lat, lon, name, meta) {
    globalThis.__calls.push({ lat, lon, name, meta });
    /* v10.7.95: gercek getWeather kendi istegini ++latestWeatherRequestId ile
     * numaralar ve bayraga o kimligi yazar. Sahte surum de ayni sozlesmeyi
     * tasimali, aksi halde grup sonucu BASKA istege ait sanar. */
    latestWeatherRequestId += 1;
    lastWeatherRenderSnapshot = { cache: { lat, lon, timestamp: Date.now() }, name, locationMeta: meta };
    /* v10.7.95: başarı artık "ekranda aynı konumun verisi duruyor" ile değil,
     * BU çağrının çizim yaptığı kanıtıyla tanınır. Sahte getWeather de gerçek
     * sözleşmeyi taklit etmek zorunda. */
    ghSonCekimSonucu = { coordKey: Number(lat).toFixed(4) + '_' + Number(lon).toFixed(4), kaynak: 'ag', istekId: latestWeatherRequestId };
  }
  globalThis.__calls = globalThis.__hostCalls;
  // v10.7.93 retry yardımcısının bağımlılıkları:
  let locationIntentGeneration = 0;
  // v10.7.95: retry sahipliği artık kuşağı değil hava epoch'unu okuyor.
  let weatherIntentEpoch = 0;
  let latestWeatherRequestId = 0;
  let ghYenilemeSebebi = null;
  let ghVeriRedSebebi = null;
  function showStatus() {}
  function translateUiText(s) { return s; }
  function ghSonGuncellemeYaz() {}
  ${dataAge}
  ${refreshConsts}
  ${contextFn}
  ${retryFn}
  ${refreshFn}
  ${setupFn}
  globalThis.__api = {
    setupWeatherFreshnessController,
    setSnapshot(v) { lastWeatherRenderSnapshot = v; },
    setManualEditing(v) { manualEditing = v; },
    getThreshold() { return WEATHER_DATA_MAX_AGE_MS; }
  };
`, sandbox);

const api = sandbox.__api;
api.setupWeatherFreshnessController();
assert.equal(sandbox.interval.ms, 60_000, "visible freshness check must run each minute");
assert.ok(documentListeners.visibilitychange, "visibilitychange listener missing");
assert.ok(windowListeners.focus, "focus listener missing");
assert.ok(windowListeners.pageshow, "pageshow listener missing");

const threshold = api.getThreshold();
api.setSnapshot({
  cache: { lat: 40.3522, lon: 27.9767, timestamp: now - threshold + 1 },
  name: "Bandirma", locationMeta: { selectionMode: "manual" }
});
documentListeners.visibilitychange();
await new Promise(resolve => setImmediate(resolve));
assert.equal(calls.length, 0, "fresh data must not refresh early");

api.setSnapshot({
  cache: { lat: 40.3522, lon: 27.9767, timestamp: now - threshold },
  name: "Bandirma", locationMeta: { selectionMode: "manual" }
});
api.setManualEditing(true);
windowListeners.focus();
await new Promise(resolve => setImmediate(resolve));
assert.equal(calls.length, 0, "manual location editing must block stale selected-location refresh");

api.setManualEditing(false);
windowListeners.focus();
await new Promise(resolve => setImmediate(resolve));
assert.equal(calls.length, 1, "returning to a stale visible tab must call getWeather immediately");
assert.equal(calls[0].lat, 40.3522);
assert.equal(calls[0].lon, 27.9767);

console.log("auto-refresh lifecycle: stale focus/visibility behavior passed.");

})().catch(err => { console.error(err); process.exit(1); });
