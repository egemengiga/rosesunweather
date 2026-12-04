/* v10.7.97 — ARAMADAN VAZGECME KILIDI
 *
 * Saha vakasi: arama kutusuna TEK HARF yazip vazgecen kullanicinin otomatik
 * hava yenilemesi sayfa yenilenene kadar oluyordu. Escape de kurtarmiyordu.
 *
 * Kok neden: `manualLocationEditingActive()` dogru bir kilitti ama SONSUZDU.
 * `manual/editing|search` fazindan cikisin TEK yolu bir sonuca tiklamakti
 * (`phase:"selection"`). `hideSearchResults()` yalniz DOM listesini gizliyor,
 * niyeti birakmiyordu; `refreshWeatherIfStale` ilk satirda `false` donuyordu.
 *
 * Olculdu (gercek tarayici): hata CANLI v10.7.95'te de vardi, v10.7.96'ya ait
 * bir regresyon degildi.
 *
 * KILITLENEN SOZLESME:
 *   A) Kilit MESRU durumda korunur (aktif yazma/arama sirasinda pasif yenileme bekler)
 *   B) Kilit SURE ile sinirlidir (emniyet kemeri) ve sinir bayatlik esiginin altindadir
 *   C) Acik vazgecme (Escape / disari dokunma) niyeti birakir
 *   D) `selection` fazina DOKUNULMAZ — vazgecme secim akisini iptal edemez
 *   E) Vazgecme ucustaki hava isini OLDURMEZ
 *   F) Kaynak sozlesmesi: vazgecme yollari gercekten bagli ve "liste gizliyse
 *      hic bakma" erken cikisi geri gelmemis
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const fonk = (ad) => {
  const m = html.match(new RegExp('(?:async )?function ' + ad + '\\([^]*?\\n\\}(?=\\n|$)'));
  assert.ok(m, `zorunlu fonksiyon bulunamadi: ${ad}`);
  return m[0];
};
const sabit = (ad) => {
  const m = html.match(new RegExp('const ' + ad + '\\s*=\\s*[^;]+;'));
  assert.ok(m, `zorunlu sabit bulunamadi: ${ad}`);
  return m[0];
};
const sayi = (ad) => {
  const kaynak = sabit(ad);
  const c = { deger: null };
  vm.createContext(c);
  vm.runInContext(kaynak.replace(/^const /, 'deger = ').replace(new RegExp('^deger = ' + ad + '\\s*=\\s*'), 'deger = '), c);
  return Number(c.deger);
};

function kur() {
  const c = {
    console: { info() {}, warn() {}, error() {} },
    Number, String, Object, Array, Math, Date, JSON, Set,
    locationIntentGeneration: 0,
    locationRelocalizeRequestId: 0,
    weatherIntentEpoch: 0,
    activeLocationIntent: { generation: 0, kind: 'passive', phase: 'idle' },
    invalidatePendingLocationWork: () => { c.__invalidate = (c.__invalidate || 0) + 1; },
    updateLocationBtnUI: () => {},
    localStorage: {
      _d: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); }
    }
  };
  vm.createContext(c);
  vm.runInContext([
    sabit('MANUAL_EDIT_LOCK_MAX_MS'),
    fonk('beginLocationIntent'),
    fonk('manualLocationEditingActive'),
    fonk('abandonManualSearchIntent'),
    ';globalThis.__LIMIT = MANUAL_EDIT_LOCK_MAX_MS;'
  ].join('\n'), c);
  return c;
}

// --- SINIR DEGERI MAKUL MU ------------------------------------------------
const LIMIT = sayi('MANUAL_EDIT_LOCK_MAX_MS');
const BAYATLIK = sayi('WEATHER_DATA_MAX_AGE_MS');
ok(Number.isFinite(LIMIT) && LIMIT > 0, `kilit siniri sayi olmali (${LIMIT})`);
ok(LIMIT >= 30 * 1000, `sinir cok kisa olmamali — kullanici konum secerken kilit dusmemeli (${LIMIT} ms)`);
/* KRITIK: sinir bayatlik esiginin ALTINDA olmali. Ustunde olsaydi, yazip
 * vazgecen kullanici geri dondugunde veri hem bayat hem kilitli olurdu ve
 * duzeltme hicbir sey cozmezdi. */
ok(LIMIT < BAYATLIK,
  `kilit siniri (${LIMIT} ms) bayatlik esiginin (${BAYATLIK} ms) ALTINDA olmali`);

// --- A) KILIT MESRU DURUMDA KORUNUR --------------------------------------
{
  const c = kur();
  c.beginLocationIntent('manual', { phase: 'editing', disableAutoGps: true });
  ok(c.manualLocationEditingActive() === true, 'kullanici yazarken kilit AKTIF olmali');

  c.beginLocationIntent('manual', { phase: 'search', disableAutoGps: true });
  ok(c.manualLocationEditingActive() === true, 'arama surerken kilit AKTIF olmali');
}

// --- Kilitlemeyen fazlar --------------------------------------------------
{
  const c = kur();
  ok(c.manualLocationEditingActive() === false, 'passive/idle kilitlememeli');
  c.beginLocationIntent('manual', { phase: 'selection' });
  ok(c.manualLocationEditingActive() === false, 'selection fazi kilitlememeli');
  c.beginLocationIntent('geolocation', { phase: 'gps' });
  ok(c.manualLocationEditingActive() === false, 'geolocation kilitlememeli');
}

// --- Niyet DAMGALANIYOR mu -----------------------------------------------
{
  const c = kur();
  const t = c.beginLocationIntent('manual', { phase: 'editing' });
  ok(Number.isFinite(Number(t.startedAt)), 'niyet zaman damgasi tasimali (startedAt)');
  ok(Number.isFinite(Number(c.activeLocationIntent.startedAt)),
    'aktif niyet zaman damgasi tasimali');
}

// --- B) EMNIYET KEMERI: SURE SINIRI --------------------------------------
{
  const c = kur();
  c.beginLocationIntent('manual', { phase: 'editing' });

  // Sinirin hemen ALTINDA: hala kilitli olmali (sinir dogru yerde mi?)
  c.activeLocationIntent.startedAt = Date.now() - (LIMIT - 5000);
  ok(c.manualLocationEditingActive() === true,
    'sinirin altinda kilit HALA aktif olmali (erken dusmemeli)');

  // Sinirin USTUNDE: kilit dusmeli — saha hatasinin kalici caresi
  c.activeLocationIntent.startedAt = Date.now() - (LIMIT + 5000);
  ok(c.manualLocationEditingActive() === false,
    'sinir asilinca kilit DUSMELI (yazip birakan kullanici donmus kalmamali)');
}

// --- Damgasiz niyet: eski (kilitli) davranisa duser ----------------------
{
  const c = kur();
  c.beginLocationIntent('manual', { phase: 'editing' });
  delete c.activeLocationIntent.startedAt;
  ok(c.manualLocationEditingActive() === true,
    'damgasiz niyet guvenli tarafa (kilitli) dusmeli');
}

// --- C) ACIK VAZGECME ----------------------------------------------------
{
  const c = kur();
  c.beginLocationIntent('manual', { phase: 'editing', disableAutoGps: true });
  const oncekiEpoch = c.weatherIntentEpoch;
  const sonuc = c.abandonManualSearchIntent();
  ok(sonuc === true, 'editing fazinda vazgecme true donmeli');
  ok(c.manualLocationEditingActive() === false, 'vazgecme sonrasi kilit DUSMELI');
  ok(c.activeLocationIntent.kind !== 'manual',
    `vazgecme sonrasi niyet manual kalmamali (${c.activeLocationIntent.kind})`);
  // E) ucustaki hava isi olmemeli
  ok(c.weatherIntentEpoch === oncekiEpoch,
    `vazgecme hava epoch'unu ARTIRMAMALI (${oncekiEpoch} -> ${c.weatherIntentEpoch})`);
}
{
  const c = kur();
  c.beginLocationIntent('manual', { phase: 'search', disableAutoGps: true });
  ok(c.abandonManualSearchIntent() === true, 'search fazinda vazgecme true donmeli');
  ok(c.manualLocationEditingActive() === false, 'search fazindan vazgecme kilidi dusurmeli');
}

// --- D) SELECTION FAZINA DOKUNULMAZ --------------------------------------
/* Vazgecme her pointerdown'da cagriliyor. Secim akisini iptal etseydi,
 * kullanici sonuca tikladiktan sonraki ilk dokunusta secim olurdu. */
{
  const c = kur();
  c.beginLocationIntent('manual', { phase: 'selection' });
  const kusak = c.locationIntentGeneration;
  ok(c.abandonManualSearchIntent() === false, 'selection fazinda vazgecme false donmeli');
  ok(c.activeLocationIntent.phase === 'selection', 'selection fazi korunmali');
  ok(c.locationIntentGeneration === kusak, 'selection fazinda yeni niyet uretilmemeli');
}
{
  const c = kur();
  const kusak = c.locationIntentGeneration;
  ok(c.abandonManualSearchIntent() === false, 'zaten passive iken vazgecme false donmeli');
  ok(c.locationIntentGeneration === kusak, 'gereksiz niyet uretilmemeli');
}

// --- F) KAYNAK SOZLESMESI ------------------------------------------------
{
  ok(/refreshWeatherIfStale[^]*?manualLocationEditingActive\(\)/.test(html),
    'refreshWeatherIfStale kilidi hala sorgulamali (kilit kaldirilmamali)');

  // Escape yolu vazgecmeyi cagirmali
  const escBlok = html.match(/if \(e\.key === "Escape"\) \{[^]*?\n\s{4}\}/);
  ok(escBlok && /abandonManualSearchIntent\(\)/.test(escBlok[0]),
    'Escape yolu abandonManualSearchIntent cagirmali');

  // Disari dokunma yolu vazgecmeyi cagirmali
  const pdBlok = html.match(/document\.addEventListener\("pointerdown"[^]*?\n\s{2}\}\);/);
  ok(pdBlok && /abandonManualSearchIntent\(\)/.test(pdBlok[0]),
    'disari dokunma yolu abandonManualSearchIntent cagirmali');

  /* REGRESYON KAPISI: eski erken cikis geri gelmemeli.
   * `if (!resultsList || resultsList.classList.contains("hidden")) return;`
   * satiri, kullanici tek harf yazdiginda (liste zaten gizli) vazgecmeyi
   * gorunmez yapiyordu. Geri gelirse D senaryosu sessizce kirilir. */
  ok(pdBlok && !/classList\.contains\("hidden"\)\)\s*return;/.test(pdBlok[0]),
    'disari dokunmada "liste gizliyse hic bakma" erken cikisi GERI GELMEMELI');
}

console.log(`v10.7.97 vazgecme kilidi: PASS (${n} assertion, kilit siniri ${LIMIT} ms, bayatlik ${BAYATLIK} ms)`);
