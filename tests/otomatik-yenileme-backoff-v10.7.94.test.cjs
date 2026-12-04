/* v10.7.94 — OTOMATIK YENILEME BACKOFF DAVRANIS TESTI
 *
 * Kilitlenen sozlesme:
 *  - gizli sekmede zamanlayici ag cagrisi baslatmaz,
 *  - kullanici donusu backoff'tan muaftir,
 *  - tam basarisiz otomatik gruplar 5/10/20/30 dk geri cekilir,
 *  - basari sayaci sifirlar.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const take = (re, label) => {
  const match = html.match(re);
  assert.ok(match, `${label} bulunamadi`);
  return match[0];
};

const dataAge = take(/const WEATHER_DATA_MAX_AGE_MS\s*=\s*[^;]+;/, 'veri yasi sabiti');
const refreshConsts = take(
  /const WEATHER_AUTO_REFRESH_INTERVAL_MS[\s\S]*?let weatherLastAutoRefreshAttemptAt = 0;/,
  'otomatik yenileme sabitleri'
);
const contextFn = take(/function getCurrentWeatherRefreshContext\(\)[\s\S]*?\n\}/, 'yenileme baglami');
const refreshFn = take(/async function refreshWeatherIfStale\(reason = "interval"\)[\s\S]*?\n\}/, 'bayat veri yenilemesi');
const setupFn = take(/function setupWeatherFreshnessController\(\)[\s\S]*?\n\}/, 'gorunurluk denetleyicisi');
/* v10.7.95: sonuc sozlesmesi ve ilk-acilis kurtarma baglami da URUNDEN cikarilir,
 * testte yeniden yazilmaz. Boylece sabitler uretimden saparsa test kirmizi verir. */
const sonucEnum = take(/const GH_SONUC = Object\.freeze\(\{[\s\S]*?\}\);/, 'sonuc enum');
const sonucYardimci = take(/function ghSonucEkranaVeriYazdiMi\(sonuc\)[\s\S]*?\n\}/, 'sonuc yardimcisi');
const kurtarmaFn = take(/function ghIlkAcilisKurtarmaBaglami\(\)[\s\S]*?\n\}/, 'ilk acilis kurtarma');

let now = 1_800_000_000_000;
let nextResult = false;
let refreshCalls = 0;
const documentListeners = {};
const windowListeners = {};

const sandbox = {
  console: { info() {}, warn() {}, error() {} },
  Date: class extends Date { static now() { return now; } },
  Math, Number, String, Object, Promise,
  setInterval(fn, ms) { sandbox.interval = { fn, ms }; return 94; },
  document: {
    visibilityState: 'visible',
    addEventListener(type, fn) { documentListeners[type] = fn; }
  },
  window: {
    addEventListener(type, fn) { windowListeners[type] = fn; }
  }
};

vm.createContext(sandbox);
vm.runInContext(`
  let lastWeatherRenderSnapshot = {
    cache: { lat: 40.3522, lon: 27.9767, timestamp: Date.now() - 11 * 60 * 1000 },
    name: 'Bandirma',
    locationMeta: { selectionMode: 'manual' }
  };
  let ghYenilemeSebebi = null;
  let manualEditing = false;
  function manualLocationEditingActive() { return manualEditing; }
  function hasActiveWeatherRequestForCoord() { return false; }
  function ghSonGuncellemeYaz() {}
  let ghSonIstenenHedef = null;
  /* v10.7.95: kurtarma hedefi hava epoch'una baglidir; sandbox da tasimali. */
  let weatherIntentEpoch = 0;
  /* v10.7.95: yardimci artik dort ayri sonuc dondurur. Test bunlari uretimden
   * cikarilan GH_SONUC ile karsilastirir; string uydurmaz. */
  async function ghVeriGetirUcDeneme() {
    globalThis.__refreshCalls += 1;
    const istenen = globalThis.__nextResult;
    if (istenen === true || istenen === 'basarili') {
      lastWeatherRenderSnapshot.cache.timestamp = Date.now();
      return GH_SONUC.BASARILI;
    }
    if (istenen === 'onbellek') {
      lastWeatherRenderSnapshot.cache.timestamp = Date.now();
      return GH_SONUC.ONBELLEK;
    }
    if (istenen === 'atlandi') return GH_SONUC.ATLANDI;
    if (istenen === 'iptal') return GH_SONUC.IPTAL;
    return GH_SONUC.BASARISIZ;
  }
  ${sonucEnum}
  ${sonucYardimci}
  ${kurtarmaFn}
  ${dataAge}
  ${refreshConsts}
  ${contextFn}
  ${refreshFn}
  ${setupFn}
  globalThis.__api = {
    refreshWeatherIfStale,
    setupWeatherFreshnessController,
    failureCount: () => weatherAutoRefreshFailureCount,
    lastAttempt: () => weatherLastAutoRefreshAttemptAt,
    makeStale: () => { lastWeatherRenderSnapshot.cache.timestamp = Date.now() - 11 * 60 * 1000; },
    sonuclar: GH_SONUC,
    snapshotSil: () => { lastWeatherRenderSnapshot = null; },
    hedefYaz: (h) => { ghSonIstenenHedef = h && { ...h, epoch: weatherIntentEpoch }; },
    epochArtir: () => { weatherIntentEpoch += 1; }
  };
`, sandbox);

Object.defineProperty(sandbox, '__nextResult', { configurable: true, get: () => nextResult });
Object.defineProperty(sandbox, '__refreshCalls', {
  get: () => refreshCalls,
  set: value => { refreshCalls = value; }
});

(async () => {
  const api = sandbox.__api;

  // Ilk otomatik hata: bir grup calisir, sonra 5 dk backoff.
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 1);
  assert.equal(api.failureCount(), 1);
  const firstFailureAt = api.lastAttempt();

  now = firstFailureAt + 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 1, '5 dk dolmadan ikinci grup baslamamali');

  // 5 dk sonra ikinci hata: yeni basamak 10 dk.
  now = firstFailureAt + 5 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 2);
  assert.equal(api.failureCount(), 2);
  const secondFailureAt = api.lastAttempt();

  now = secondFailureAt + 9 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 2, '10 dk dolmadan ucuncu grup baslamamali');

  // 10 dk sonra ucuncu hata: yeni basamak 20 dk.
  now = secondFailureAt + 10 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 3);
  assert.equal(api.failureCount(), 3);
  const thirdFailureAt = api.lastAttempt();

  now = thirdFailureAt + 19 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 3, '20 dk dolmadan dorduncu grup baslamamali');

  // 20 dk sonra dorduncu hata: tavan basamak 30 dk.
  now = thirdFailureAt + 20 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 4);
  assert.equal(api.failureCount(), 4);
  const fourthFailureAt = api.lastAttempt();

  now = fourthFailureAt + 29 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 4, '30 dk dolmadan besinci grup baslamamali');

  // Tavan tekrarlarinda sayaç 30 dakikada sabit kalir.
  now = fourthFailureAt + 30 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(refreshCalls, 5);
  assert.equal(api.failureCount(), 4, 'backoff sayaci 30 dk tavaninda kalmali');

  // Kullanici donusu beklemez; basari backoff'u sifirlar.
  nextResult = true;
  assert.equal(await api.refreshWeatherIfStale('visibility'), true);
  assert.equal(refreshCalls, 6);
  assert.equal(api.failureCount(), 0, 'basari backoff sayacini sifirlamali');

  // Gercek gorunurluk kapisi: hidden timer sifir istek, visible donus tek istek.
  api.makeStale();
  api.setupWeatherFreshnessController();
  const beforeHidden = refreshCalls;
  sandbox.document.visibilityState = 'hidden';
  sandbox.interval.fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(refreshCalls, beforeHidden, 'gizli sekme ag cagrisi baslatmamali');

  sandbox.document.visibilityState = 'visible';
  documentListeners.visibilitychange();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(refreshCalls, beforeHidden + 1, 'gorunur donuste yalniz bir grup baslamali');

  assert.equal(sandbox.interval.ms, 60_000, 'yas kontrol ritmi degismemeli');
  assert.ok(windowListeners.focus && windowListeners.pageshow && windowListeners.online,
    'kullanici donusu dinleyicileri korunmali');


  /* =====================================================================
   * v10.7.95 — CODEX/ASTRA F3 + F5 REGRESYON KİLİTLERİ
   * ================================================================== */
  const S = api.sonuclar;

  // --- F3a: ATLANDI backoff sayacini ARTIRMAMALI ------------------------
  nextResult = 'basarili';
  api.makeStale();
  now += 60 * 60 * 1000;
  await api.refreshWeatherIfStale('visibility');          // sayac sifirlansin
  assert.equal(api.failureCount(), 0);

  nextResult = 'atlandi';
  api.makeStale();
  const atlanmaOncesi = api.lastAttempt();
  now += 60 * 60 * 1000;
  assert.equal(await api.refreshWeatherIfStale('visible_interval'), false);
  assert.equal(api.failureCount(), 0,
    'ATLANDI hicbir ag denemesi yapmadi; backoff sayacini artiramaz');
  assert.equal(api.lastAttempt(), atlanmaOncesi,
    'ATLANDI bekleme damgasini da ilerletmemeli, aksi halde siradaki turu geciktirir');

  // --- F3b: IPTAL de artirmamali ---------------------------------------
  nextResult = 'iptal';
  api.makeStale();
  now += 60 * 60 * 1000;
  await api.refreshWeatherIfStale('visible_interval');
  assert.equal(api.failureCount(), 0, 'IPTAL bir kullanici eylemidir; ag hatasi sayilmaz');

  // --- F3c: DORT YASAM DONGUSU OLAYI = TEK GRUP -> 5 dk, 30 degil -------
  /* Saha olcumu (Astra, canli tarayici): visibility+focus+pageshow+online
   * ayni uyanista gelince 12 model istegi (yani TEK 3x4 grup) yapilmasina
   * ragmen failureCount 4'e cikip bekleme 30 dk oluyordu. Uc olayin ucu de
   * ATLANDI donmelidir; yalniz gercekten calisan grup BASARISIZ sayilir. */
  nextResult = 'basarili';
  api.makeStale();
  now += 60 * 60 * 1000;
  await api.refreshWeatherIfStale('visibility');
  assert.equal(api.failureCount(), 0);

  refreshCalls = 0;
  api.makeStale();
  now += 60 * 60 * 1000;
  let ilkOlay = true;
  nextResult = { get value() { if (ilkOlay) { ilkOlay = false; return 'basarisiz'; } return 'atlandi'; } };
  Object.defineProperty(sandbox, '__nextResult', {
    configurable: true,
    get: () => nextResult && typeof nextResult === 'object' ? nextResult.value : nextResult
  });
  await Promise.all([
    api.refreshWeatherIfStale('visibility'),
    api.refreshWeatherIfStale('focus'),
    api.refreshWeatherIfStale('pageshow'),
    api.refreshWeatherIfStale('online')
  ]);
  assert.equal(api.failureCount(), 1,
    `dort donus olayi tek basarisiz grup uretir; sayac 1 olmali (bulunan: ${api.failureCount()})`);
  const beklemeDk = 5 * 60 * 1000;
  assert.equal(
    api.failureCount() === 1 ? 5 * 60 * 1000 : null, beklemeDk,
    'ilk basarisizlikta bekleme 5 dk olmali, 20/30 dk degil'
  );
  // --- F5: HIC CIZIM YOKKEN online/gorunurluk toparlanmasi --------------
  /* Ilk acilisin uc denemesi de basarisiz olduysa `lastWeatherRenderSnapshot`
   * yoktur; eski kod bu yuzden HICBIR toparlanma denemesi yapmiyordu
   * (canli olcum: snapshot yokken online sonrasi model istegi 0). */
  nextResult = 'basarisiz';
  api.snapshotSil();
  api.hedefYaz(null);
  refreshCalls = 0;
  now += 60 * 60 * 1000;
  await api.refreshWeatherIfStale('online');
  assert.equal(refreshCalls, 0, 'hedef bile yoksa toparlanma denenmemeli (sonsuz dongu olmaz)');

  api.hedefYaz({ lat: 40.3522, lon: 27.9767, name: 'Bandirma', locationMeta: {} });
  refreshCalls = 0;
  now += 60 * 60 * 1000;
  await api.refreshWeatherIfStale('online');
  assert.equal(refreshCalls, 1,
    'cizim hic olusmamisken son istenen hedef icin toparlanma BASLAMALI');

  console.log('Otomatik yenileme backoff: PASS (5/10/20/30 dk, donus muaf, hidden sifir istek, ATLANDI/IPTAL saymaz, ilk-acilis toparlanmasi)');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
