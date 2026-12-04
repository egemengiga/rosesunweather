const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const reality = require(path.resolve(__dirname, "..", "reality-cloud.js"));

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
const begin = html.indexOf("// === SOURCE SETTLEMENT 3B1 BEGIN ===");
const end = html.indexOf("// === SOURCE SETTLEMENT 3B1 END ===", begin);
assert.ok(begin >= 0 && end > begin, "3B1 settlement adapter block missing");
const block = html.slice(begin, end);

let now = 1_800_000_000_000;
let timerId = 0;
const timers = new Map();
const statusCalls = [];
let renderCalls = 0;
let visibleStatus = "";
const document = {
  getElementById(id) {
    if (id !== "conditionText") return null;
    return { textContent: document.hero };
  },
  hero: "Şu An: Açık"
};
const sandbox = {
  console,
  Date: class extends Date { static now() { return now; } },
  setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, ms }); return id; },
  clearTimeout(id) { timers.delete(id); },
  document,
  showStatus(message, type) { visibleStatus = message; statusCalls.push({ message, type }); },
  hideStatus() { visibleStatus = ""; },
  renderWeatherUI(cache) { renderCalls++; document.hero = cache.hero || document.hero; }
};
vm.createContext(sandbox);
vm.runInContext(`${block}
  globalThis.api = {
    create: settlementCreateSession,
    begin: settlementBeginValidation,
    preliminary: settlementMarkPreliminary,
    record: settlementRecordSource,
    recordValue: settlementMarkSourceFromValue,
    request: settlementRequestRerender,
    cap: settlementSafetyCap,
    map: settlementRecordMap,
    terminal: settlementTerminalState,
    spatial: settlementPrecipitationSpatialState,
    syncAuthority: settlementSyncHeroAuthority,
    finalAuthority: settlementFinalHeroAuthority,
    wttr(patch, session) { return settlementRecordSource("wttrHealth", patch, session); },
    isCurrent: settlementIsCurrent,
    allTerminal: settlementAllBlockingTerminal,
    getStates() { return { session: settlementSession, terminal: SETTLEMENT_TERMINAL_STATES, success: SETTLEMENT_SUCCESS_STATES }; }
  };
`, sandbox);

// The adapter uses the existing location/request guards; tests model those
// guards directly without loading the browser application.
sandbox.locationIntentGeneration = 7;
/* v10.7.84: yerleşim oturumu artık KUŞAĞA değil, hava epoch'una bakar.
 * Sebep: arka plan konum yoklaması kuşağı artırıyor ama havayı geçersiz
 * kılmamalı; eskiden kılıyordu ve ekran "çekiliyor" mesajında takılı
 * kalıyordu (saha hatası, 05.09.2026). */
sandbox.weatherIntentEpoch = 0;
sandbox.latestWeatherRequestId = 11;
sandbox.selectedWeatherCoordKey = "40.3522_27.9767";
sandbox.lastWeatherRenderSnapshot = { cache: { hero: "Şu An: Açık" }, name: "Bandırma", locationMeta: {} };

const api = sandbox.api;
// Sydney is outside every real precipitation provider route. Use the actual
// router's exported route resolver rather than forcing routeCandidate=false.
sandbox.window = { RealityPrecip: require(path.resolve(__dirname, "..", "reality-precip.js")) };
sandbox.selectEumetsatCloudMaskLayer = () => null;
sandbox.isNightForCloudObservation = () => true;
const requestAllSources = session => {
  for (const key of ["core", "precipitation", "satellite", "wttrHealth"]) {
    api.record(key, { providerRequested: true }, session);
  }
};
const session = api.create({ generation: 7, requestId: 11, coordKey: "40.3522_27.9767" });
api.preliminary(session);
requestAllSources(session);
assert.equal(session.state, "PRELIMINARY", "preliminary state must be distinct");
api.begin(session);
assert.equal(session.state, "VALIDATING", "validation must follow preliminary");

for (const durum of ["NO_SOURCE", "STALE", "TIMEOUT", "BLOCKED", "UNKNOWN"]) {
  assert.notEqual(api.terminal({ durum }, "UNAVAILABLE"), "SUCCESS_DRY", `${durum} must not become dry`);
}
assert.equal(api.terminal({ durum: "NEARBY_WET" }), "SUCCESS_NEARBY");

api.record("core", { terminalState: "SUCCESS_DRY" }, session);
api.record("precipitation", { terminalState: "SUCCESS_WET", spatialState: "AT_LOCATION" }, session);
api.record("satellite", { terminalState: "OUT_OF_COVERAGE", decisionAllowed: false, decisionRole: "NONE" }, session);
api.record("wttrHealth", {
  terminalState: "SUCCESS_TRACE",
  decisionAllowed: true,
  decisionRole: "CORROBORATOR",
  actualEvidenceAuthority: "C_STATION_OR_EXTERNAL"
}, session);
assert.equal(session.sources.wttrHealth.decisionRole, "CORROBORATOR", "healthy WTTR metadata must remain corroborative");
assert.equal(visibleStatus, "Analiz tamamlandı", "settled session must show terminal status");
assert.equal(api.begin(session), false, "terminal session must reject late validation status");
assert.equal(visibleStatus, "Analiz tamamlandı", "late validation must not overwrite terminal status");
for (const authority of ["D_MODEL", "A_DIRECT", "B_SATELLITE"]) {
  sandbox.lastWeatherRenderSnapshot.heroAuthority = authority;
  assert.equal(api.syncAuthority(session), true, `${authority} must come from the rendered hero snapshot`);
  assert.equal(session.finalHeroAuthority, authority);
}
sandbox.lastWeatherRenderSnapshot.heroAuthority = "UNKNOWN";
assert.equal(api.syncAuthority(session), false, "unknown snapshot authority must not fabricate a final hero authority");
assert.equal(session.finalHeroAuthority, "B_SATELLITE");
assert.equal(session.map.state, "NOT_REQUESTED", "map starts outside meteorological source states");
assert.equal(session.sources.map, undefined, "map must not be a meteorological source record");
api.map({ state: "LOADING", available: true }, session);
assert.equal(session.map.state, "LOADING");
api.map({ ready: true }, session);
assert.equal(session.map.state, "READY");
assert.equal(session.state, "SETTLED_WITH_UNAVAILABLE_SOURCES", "out-of-coverage must settle explicitly, not as dry");

const timeoutSession = api.create({ generation: 7, requestId: 14, coordKey: "40.3522_27.9767" });
sandbox.latestWeatherRequestId = 14;
api.preliminary(timeoutSession);
requestAllSources(timeoutSession);
api.begin(timeoutSession);
api.cap(timeoutSession);
assert.equal(timeoutSession.sources.precipitation.terminalState, "TIMEOUT");
assert.equal(timeoutSession.state, "SETTLED_WITH_UNAVAILABLE_SOURCES", "safety cap must close pending sources explicitly");

sandbox.latestWeatherRequestId = 15;
sandbox.selectedWeatherCoordKey = "-33.8688_151.2093";
const noRouteSession = api.create({ generation: 7, requestId: 15, coordKey: "-33.8688_151.2093", lat: -33.8688, lon: 151.2093 });
api.preliminary(noRouteSession);
requestAllSources(noRouteSession);
api.begin(noRouteSession);
assert.equal(noRouteSession.sources.satellite.routeCandidate, false, "real cloud router must mark Sydney outside route");
assert.equal(noRouteSession.sources.precipitation.routeCandidate, false, "real precipitation router must mark Sydney outside route");
assert.equal(noRouteSession.sources.satellite.terminalState, "UNAVAILABLE", "no-route source must close without waiting");
assert.equal(noRouteSession.sources.precipitation.terminalState, "UNAVAILABLE", "no-route precipitation source must close without waiting");
for (const key of ["core", "precipitation", "wttrHealth"]) api.record(key, { terminalState: "SUCCESS_DRY" }, noRouteSession);
assert.ok(noRouteSession.settledAt, "no-route source must not hold settlement until the safety cap");
sandbox.selectedWeatherCoordKey = "40.3522_27.9767";

sandbox.latestWeatherRequestId = 16;
const noUsefulSession = api.create({ generation: 7, requestId: 16, coordKey: "40.3522_27.9767" });
api.cap(noUsefulSession);
assert.equal(noUsefulSession.state, "ERROR_NO_USEFUL_RESULT", "safety cap without preliminary hero must be an error");
assert.notEqual(noUsefulSession.state, "SETTLED");
assert.notEqual(noUsefulSession.state, "SETTLED_WITH_UNAVAILABLE_SOURCES");
visibleStatus = "Hava durumu verisi çekilemedi.";
assert.equal(api.begin(noUsefulSession), false, "error terminal session must reject validation status");
assert.equal(visibleStatus, "Hava durumu verisi çekilemedi.", "error status must remain terminal");

sandbox.latestWeatherRequestId = 21;
const oldTerminalSession = api.create({ generation: 7, requestId: 21, coordKey: "40.3522_27.9767" });
api.preliminary(oldTerminalSession);
requestAllSources(oldTerminalSession);
api.begin(oldTerminalSession);
for (const key of ["core", "precipitation", "satellite", "wttrHealth"]) {
  api.record(key, { terminalState: key === "wttrHealth" ? "SUCCESS_TRACE" : "SUCCESS_DRY" }, oldTerminalSession);
}
assert.ok(["SETTLED", "SETTLED_WITH_UNAVAILABLE_SOURCES"].includes(oldTerminalSession.state));
sandbox.latestWeatherRequestId = 22;
const newValidationSession = api.create({ generation: 7, requestId: 22, coordKey: "40.3522_27.9767" });
api.preliminary(newValidationSession);
api.record("core", { providerRequested: true }, newValidationSession);
assert.equal(api.begin(newValidationSession), true, "new session may enter validation after old session settled");
assert.equal(visibleStatus, "Veriler doğrulanıyor...", "new session validation status must remain available");
assert.equal(api.begin(oldTerminalSession), false, "stale terminal session must not write status");
assert.equal(visibleStatus, "Veriler doğrulanıyor...", "stale session must not overwrite new status");

sandbox.latestWeatherRequestId = 12;
const lateSession = api.create({ generation: 7, requestId: 12, coordKey: "40.3522_27.9767" });
api.preliminary(lateSession);
requestAllSources(lateSession);
api.begin(lateSession);
for (const key of ["core", "precipitation", "satellite", "wttrHealth"]) api.record(key, { terminalState: "SUCCESS_DRY" }, lateSession);
assert.ok(["SETTLED", "SETTLED_WITH_UNAVAILABLE_SOURCES"].includes(lateSession.state));
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Yağış";
assert.equal(api.request(lateSession), true, "first controlled late revision should be allowed");
assert.equal(lateSession.lateHeroRevisionCount, 1);
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Fırtına";
assert.equal(api.request(lateSession), false, "second late revision must be suppressed");
assert.equal(lateSession.lateHeroRevisionCount, 1);
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Açık";
const backgroundCycle1 = "precip:1";
const statusCountBeforeBackground = statusCalls.length;
assert.equal(api.request(lateSession, { background: true, backgroundCycleId: backgroundCycle1 }), true, "background cycle 1 first revision should be allowed");
assert.equal(lateSession.backgroundHeroRevisionCount, 1);
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Fırtına";
assert.equal(api.request(lateSession, { background: true, backgroundCycleId: backgroundCycle1 }), false, "same background cycle second revision must be suppressed");
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Açık";
const backgroundCycle2 = "precip:2";
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Yağış";
assert.equal(api.request(lateSession, { background: true, backgroundCycleId: backgroundCycle2 }), true, "background cycle 2 first revision should be allowed");
assert.equal(lateSession.backgroundHeroRevisionCount, 1);
assert.equal(lateSession.backgroundHeroRevisionLedger.get(backgroundCycle1), 1);
assert.equal(lateSession.backgroundHeroRevisionLedger.get(backgroundCycle2), 1);
assert.equal(statusCalls.length, statusCountBeforeBackground, "background revisions must not reopen full progress status");

sandbox.latestWeatherRequestId = 19;
const wttrPostSettleSession = api.create({ generation: 7, requestId: 19, coordKey: "40.3522_27.9767" });
api.preliminary(wttrPostSettleSession);
requestAllSources(wttrPostSettleSession);
api.begin(wttrPostSettleSession);
for (const key of ["core", "precipitation", "satellite", "wttrHealth"]) api.record(key, { terminalState: "SUCCESS_DRY" }, wttrPostSettleSession);
assert.ok(["SETTLED", "SETTLED_WITH_UNAVAILABLE_SOURCES"].includes(wttrPostSettleSession.state));
const renderCountBeforeWttrChange = renderCalls;
sandbox.lastWeatherRenderSnapshot.cache.hero = "Şu An: Yağış";
assert.equal(api.wttr({ terminalState: "SUCCESS_TRACE", decisionAllowed: true, decisionRole: "CORROBORATOR", queueRender: false }, wttrPostSettleSession), true);
assert.equal(api.request(wttrPostSettleSession, { background: true, backgroundCycleId: "wttr:1" }), true);
assert.equal(renderCalls - renderCountBeforeWttrChange, 1, "post-settle WTTR health change must render exactly once");
const renderCountBeforeWttrUnchanged = renderCalls;
assert.equal(api.wttr({ terminalState: "SUCCESS_TRACE", decisionAllowed: true, decisionRole: "CORROBORATOR", queueRender: false }, wttrPostSettleSession), true);
assert.equal(renderCalls - renderCountBeforeWttrUnchanged, 0, "unchanged WTTR health must render zero times");
sandbox.latestWeatherRequestId = 20;
api.create({ generation: 7, requestId: 20, coordKey: "40.3522_27.9767" });
const renderCountBeforeWttrStale = renderCalls;
assert.equal(api.wttr({ terminalState: "SUCCESS_TRACE", queueRender: false }, wttrPostSettleSession), false, "stale WTTR session must not render");
assert.equal(api.request(wttrPostSettleSession), false, "stale WTTR coordinator request must not render");
assert.equal(renderCalls - renderCountBeforeWttrStale, 0);

const directCurrent = reality.applyObservationToCurrent(
  { cloudCover: 20, forecastCloudCover: 20, condition: { text: "Az Bulutlu", icon: "bi-cloud-sun", rainy: false } },
  { kind: "cloud-mask", usableForCloud: true, fresh: true, observedCloud: 80, localCloudPct: 80, cloudPct: 80, centerCloud: true, directSun: false, satelliteWeight: 0.9 },
  true
);
assert.equal(directCurrent.currentCloudObservation.kind, "cloud-mask");
assert.equal(api.finalAuthority({ condition: directCurrent.condition }), "B_SATELLITE", "real cloud-mask schema must produce satellite hero authority");
const modelCurrent = reality.applyModelFallbackToCurrent(
  { cloudCover: 20, forecastCloudCover: 20, condition: { text: "Az Bulutlu", icon: "bi-cloud-sun", rainy: false } },
  { kind: "model-fallback", usableForCloud: true, effectiveCloud: 30, modelCloud: 20 },
  true
);
assert.equal(api.finalAuthority({ condition: modelCurrent.condition }), "D_MODEL", "model fallback must stay model authority");
assert.equal(api.finalAuthority({ radarOccurrence: true, condition: { currentCloudObservation: null } }), "A_DIRECT", "radar hero must stay direct authority");
assert.equal(api.finalAuthority({ gozlemHero: { seviye: "A", nearbyOnly: true }, condition: { currentCloudObservation: null } }), "D_MODEL", "nearby evidence must not claim A/B hero authority");
assert.equal(api.finalAuthority({ condition: { currentCloudObservation: { kind: "cloud-mask", usableForCloud: true, satelliteWeight: 0, conflictQuarantined: true } } }), "D_MODEL", "quarantined satellite metadata must not claim hero authority");

sandbox.latestWeatherRequestId = 18;
const singleRenderSession = api.create({ generation: 7, requestId: 18, coordKey: "40.3522_27.9767" });
api.preliminary(singleRenderSession);
requestAllSources(singleRenderSession);
api.begin(singleRenderSession);
const renderCountBeforeSettlement = renderCalls;
api.record("satellite", { terminalState: "SUCCESS_DRY", queueRender: true }, singleRenderSession);
for (const key of ["core", "precipitation", "wttrHealth"]) api.record(key, { terminalState: "SUCCESS_DRY" }, singleRenderSession);
assert.equal(renderCalls - renderCountBeforeSettlement, 1, "one source terminal arrival may cause at most one full render");

assert.equal(api.spatial({ durum: "WET", modelYedegi: true }), "NONE");
assert.equal(api.spatial({ durum: "DRY", modelYedegi: true }), "NONE");
assert.equal(api.spatial({ durum: "UNKNOWN" }), "UNKNOWN");
assert.equal(api.spatial({ durum: "NEARBY_WET" }), "NEARBY");
assert.equal(api.spatial({ durum: "TRACE" }), "NUMERIC_TRACE");
assert.equal(api.spatial({ durum: "WET", uzamsal: { merkezGecerli: true } }), "AT_LOCATION");
assert.equal(api.spatial({ durum: "WET", uzamsal: { merkezGecerli: false } }), "UNKNOWN");

sandbox.latestWeatherRequestId = 13;
const oldGeneration = api.create({ generation: 8, requestId: 13, coordKey: "40.3522_27.9767" });
/* v10.7.84: oturumu bayatlatan şey artık hava EPOCH'udur. Testin niyeti
 * aynı — bayat oturum mutasyon yapamamalı — yalnız hangi sayacın bayatlattığı
 * değişti. Gerçek konum değişimi (invalidateWeather:true) epoch'u artırır. */
sandbox.weatherIntentEpoch = 1;
assert.equal(api.record("core", { terminalState: "SUCCESS_WET" }, oldGeneration), false, "old generation callback must not mutate");
sandbox.weatherIntentEpoch = 0;
sandbox.latestWeatherRequestId = 17;
const newSession = api.create({ generation: 8, requestId: 17, coordKey: "40.3522_27.9767" });
assert.equal(api.map({ state: "READY", ready: true }, oldGeneration), false, "old map completion must not mutate the new session");
assert.equal(newSession.map.state, "NOT_REQUESTED");

assert.doesNotMatch(block, /visibility|dewpoint|fog/i, "settlement adapter must not introduce fog policy");
assert.doesNotMatch(block, /isObservation/, "hero authority must use the real cloud observation schema");
assert.match(html, /ensembleRainStatsAt\(decisionResults, t, horizon\)/, "existing precipitation resolver must remain present");
assert.match(html, /rain\.code \?\? weightedMostFrequentCode/, "existing local rain precedence must remain present");
assert.doesNotMatch(html, /else if \(!settlementSession\)\s*\{\s*\/\/ Eski oturum yoksa/, "late background render must remain coordinator-owned");
assert.match(html, /settlementCreateSession\(\{[\s\S]*?lat,\s*lon/);
assert.match(html, /settlementRecordSource\("core", \{\s*providerRequested:/);
assert.match(html, /backgroundHeroRevisionCount/);
assert.match(html, /backgroundCycleId/);
assert.match(html, /backgroundHeroRevisionLedger/);
assert.match(html, /lastWeatherRenderSnapshot\.heroAuthority/);
// v10.8.43: yagis kaydi yalniz Su An basligi dogrulama beklerken (--) kuyruk acar;
// aksi halde varsayilan false (bkz. v10.8.43-acilis-dogrulama).
assert.match(html, /queueRender: heroDogrulamaBekliyordu,/);
assert.match(html, /const heroDogrulamaBekliyordu = heroDogrulamaAnahtari === key;/);
assert.match(html, /settlementPrecipitationSpatialState\(result\)/);
assert.match(html, /initPrecipMap\(lat, lon, lastWeatherPos\?\.precipObservation \|\| null, session\)/);
assert.match(html, /settlementCloseSourceWithoutRequest/);

console.log("source settlement 3B1 characterization contracts: PASS");
