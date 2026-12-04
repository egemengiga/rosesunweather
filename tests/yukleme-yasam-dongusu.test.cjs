/* Loading/settlement regression: real production state machine, virtual time.
 * Forecast requests already have bounded network/body timeouts. A 16s WTTR
 * fallback (or 24s forecast + DST repair) must not pre-empt a useful render.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function runLoadingCases(html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')) {
  const start = html.indexOf('// === SOURCE SETTLEMENT 3B1 BEGIN ===');
  const end = html.indexOf('// === SOURCE SETTLEMENT 3B1 END ===');
  const fn = name => {
    const match = html.match(new RegExp('function ' + name + '\\([^]*?\\n\\}(?=\\n|$)'));
    assert.ok(match, name); return match[0];
  };
  let now = 100000, serial = 0, count = 0;
  const timers = new Map(), classes = new Set();
  const s = {
    console, Date: class extends Date { static now() { return now; } },
    setTimeout(f, ms) { const id = ++serial; timers.set(id, {f, at: now + ms}); return id; },
    clearTimeout(id) { timers.delete(id); },
    document: { getElementById(id) {
      if (id === 'appCardStack') return {classList: {add: c => classes.add(c), remove: c => classes.delete(c)}};
      return {textContent: 'Cloudy'};
    } },
    showStatus() {}, hideStatus() {}, renderWeatherUI() {},
    weatherIntentEpoch: 1, locationIntentGeneration: 1, latestWeatherRequestId: 1,
    selectedWeatherCoordKey: '40.0000_28.0000', modelSources: [{}],
    locationRelocalizeRequestId: 0, precipObservationRequestId: 0, satelliteRefreshRequestId: 0,
    activeWeatherCoordKey: null, activeWeatherRequestId: 0, activeWeatherRequestStartedAt: 0,
    activeWeatherIntentGeneration: 0, lastWeatherRenderSnapshot: null
  };
  vm.createContext(s);
  vm.runInContext(html.slice(start, end) + '\nlet ghPariltiZamanlayici=null;\n' +
    fn('ghYenilemeParilti') + '\n' + fn('invalidatePendingLocationWork'), s);
  const ev = code => vm.runInContext(code, s);
  const tick = ms => { now += ms; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.f(); } };
  const check = (condition, label) => { assert.ok(condition, label); count++; };
  const create = () => ev(`latestWeatherRequestId++;settlementCreateSession({generation:1,requestId:latestWeatherRequestId,coordKey:selectedWeatherCoordKey});ghYenilemeParilti('basladi');for(const key of ['core','satellite','precipitation','wttrHealth'])settlementRecordSource(key,{providerRequested:true});`);
  create();
  tick(16000);
  check(ev('settlementSession.state') === 'LOADING', '16s external fallback must allow the pending useful model result');
  ev(`settlementRecordSource('core',{terminalState:'SUCCESS_DRY'});settlementMarkPreliminary();settlementBeginValidation();`);
  check(ev('settlementSession.state') === 'VALIDATING', 'late first render enters validation');
  tick(15001);
  check(ev('settlementSession.state') === 'SETTLED_WITH_UNAVAILABLE_SOURCES', 'unavailable observations settle within the validation deadline');
  check(!classes.has('gh-yenileniyor'), 'white glow ends after late useful data');
  tick(1401);
  check(!classes.has('gh-yenilendi'), 'success glow also fades');
  create();
  ev('settlementFinalizeNoUsefulResult()');
  check(ev('settlementSession.state') === 'ERROR_NO_USEFUL_RESULT', 'real failure stays a failure');
  check(!classes.has('gh-yenileniyor'), 'failure finalizer stops loading itself');
  create();
  ev('globalThis.oldSession=settlementSession;invalidatePendingLocationWork()');
  check(!classes.has('gh-yenileniyor'), 'starting a manual search cancels the abandoned glow');
  create();
  ev('settlementFinalizeNoUsefulResult(oldSession);settlementSafetyCap(oldSession)');
  check(classes.has('gh-yenileniyor'), 'old result cannot stop the new location glow');
  ev(`settlementMarkPreliminary();settlementBeginValidation();for(const key of ['core','satellite','precipitation','wttrHealth'])settlementRecordSource(key,{terminalState:'SUCCESS_DRY'});`);
  check(ev('settlementSession.state') === 'SETTLED', 'healthy providers still finish immediately');
  check(!classes.has('gh-yenileniyor'), 'normal completion stops white glow');
  return count;
}
if (require.main === module) console.log(`Loading lifecycle: ${runLoadingCases()} assertions PASS`);
module.exports = {runLoadingCases};
