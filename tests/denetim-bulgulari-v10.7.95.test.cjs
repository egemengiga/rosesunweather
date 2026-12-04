/* v10.7.95 — CODEX/ASTRA İKİNCİ TUR DENETİM BULGULARININ KİLİTLERİ
 *
 * Bu dosya, v10.7.95'in İLK yamasında ortaya çıkan üç kusuru kilitler. Üçü de
 * mevcut `davranis-retry-*` testinden KAÇTI, çünkü o test `getWeather`i sahte
 * bir fonksiyonla değiştiriyor. Buradaki koşum GERÇEK `getWeather` gövdesini
 * çalıştırır; yalnız ağ, render ve settlement katmanları kontrollü bağımlılıktır.
 *
 *  A) Çizim hata verse bile sonuç "basarili" dönüyordu (ekran boş, sonuç başarı).
 *  B) Pasif GPS yoklaması `locationIntentGeneration`i artırınca, 2. ve 3.
 *     denemeler `getWeather`in niyet kapısına takılıp HİÇ istek yapmıyordu;
 *     ilk açılış toparlanması da aynı nedenle sıfır istek üretiyordu.
 *  C) Hamle bandı `49,9` üst sınırıyla tam hizalı değildi: saatlik hamle
 *     modellerin AĞIRLIKLI ORTALAMASIDIR, tek ondalıklı değildir. 49,9222
 *     gibi bir değer uyarı eşiğinin (>=50) altındayken amber oluyordu.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const araliktaAl = (a, b) => {
  const i = html.indexOf(a);
  const j = html.indexOf(b, i + a.length);
  assert.ok(i >= 0 && j > i, `blok bulunamadi: ${a}`);
  return html.slice(i, j);
};
const fonk = (ad) => {
  const m = html.match(new RegExp('(?:async )?function ' + ad + '\\([^]*?\\n\\}(?=\\n|$)'));
  assert.ok(m, `fonksiyon bulunamadi: ${ad}`);
  return m[0];
};

/* GERÇEK getWeather + retry zincirini kuran koşum. `getWeather` TAKLIT
 * EDİLMEZ; yalnız ağ (`fetchModel`), çizim (`renderWeatherUI`) ve settlement
 * sahte bağımlılıklardır. */
function kosumKur({ cizimPatlar = false, agPatlar = false, denemedePasifGps = false } = {}) {
  const olcum = { model: 0, cizim: 0, mesaj: [], duyuruRefresh: 0 };
  const bos = () => {};
  const c = {
    console: { info: bos, warn: bos, error: bos },
    Promise, Number, String, Object, Math, Date, JSON,
    clearTimeout,
    setTimeout: (f) => setTimeout(() => {
      // Denemeler arasındaki beklemede pasif GPS yoklamasını simüle et.
      if (denemedePasifGps) { c.locationIntentGeneration++; denemedePasifGps = false; }
      f();
    }, 1),
    window: { ghDuyuru: { refresh: () => { olcum.duyuruRefresh++; } } },
    activeLanguage: 'tr',
    activeLocationTimeZone: 'UTC',
    locationIntentGeneration: 7,
    weatherIntentEpoch: 3,
    activeLocationIntent: { generation: 7, kind: 'geolocation' },
    locationRelocalizeRequestId: 0,
    latestWeatherRequestId: 0,
    activeWeatherCoordKey: null,
    activeWeatherRequestId: 0,
    activeWeatherRequestStartedAt: 0,
    activeWeatherIntentGeneration: 0,
    selectedWeatherCoordKey: null,
    precipObservationRequestId: 0,
    satelliteRefreshRequestId: 0,
    pendingLocalizedLocationLabel: null,
    WEATHER_REQUEST_STALE_LOCK_MS: 30000,
    WEATHER_DATA_MAX_AGE_MS: 600000,
    ghYenilemeSebebi: null,
    ghVeriRedSebebi: null,
    ghSonBasariliCekimMs: null,
    lastWeatherRenderSnapshot: null,
    document: { visibilityState: 'visible' },
    manualLocationEditingActive: () => false,
    localStorage: { getItem: () => null, setItem: bos, removeItem: bos },
    showStatus: (s) => olcum.mesaj.push(s),
    hideStatus: bos,
    ghYenilemeParilti: bos,
    ghSonGuncellemeYaz: bos,
    translateUiText: (s) => s,
    updateLocationBtnUI: bos,
    setSearchInputSelectedValue: bos,
    invalidatePendingLocationWork: bos,
    settlementCreateSession: () => ({ sources: { core: {}, satellite: {}, precipitation: {}, wttrHealth: {} } }),
    settlementRecordSource: bos,
    settlementMarkSourceFromValue: bos,
    settlementFinalizeNoUsefulResult: bos,
    settlementMarkPreliminary: bos,
    settlementBeginValidation: bos,
    fetchCurrentCloudObservation: async () => null,
    // v10.8.77: uydu sonuclanip kullanilamazsa ilk cizim taze son gozlemi sorar (depo bos -> null).
    uyduBulutSonAl: () => null,
    uyduBulutSonKaydet: () => false,
    getWttrProviderHealth: async () => null,
    readWttrProviderHealthCache: () => null,
    currentWttrProviderHealthForDecision: () => null,
    fetchWttrRealityLayer: async () => null,
    fetchAirQualityLayer: async () => null,
    fetchGdacsAlertsForLocation: async () => null,
    modelSources: ['best', 'ecmwf', 'gfs', 'icon'].map(key => ({ key })),
    fetchModel: async (source) => {
      olcum.model++;
      if (agPatlar) throw new Error('sahte-ag-hatasi');
      return { source, data: { timezone: 'UTC' } };
    },
    setActiveLocationTimeZone: bos,
    modelSnapshotForActiveLocation: (r) => r,
    buildWeightedEnsemble: () => ({ current: { time: new Date().toISOString() }, data: { timezone: 'UTC' } }),
    buildBestMatchCloudFallback: () => null,
    attachBestMatchCloudContext: () => null,
    classifyWttrReality: () => ({}),
    attachWttrHealth: () => ({}),
    buildBestMatchPrecipFallback: () => null,
    getCurrentPrecipObservation: () => null,
    safeSetWeatherCache: () => true,
    locationCoordKey: (a, b) => Number(a).toFixed(4) + '_' + Number(b).toFixed(4),
    refreshPrecipObservationShadow: async () => null,
    /* v10.8.23: yildirim gozlemi ayni noktadan AYRI bir golge yolda
     * atesleniyor. Kosum baglami butun bagimliliklari acikca sayar;
     * stub eklenmezse `void refreshLightningObservationShadow(...)`
     * ReferenceError atar ve akis sinandigi yerde degil, baska yerde
     * kopar. */
    refreshLightningObservationShadow: async () => null,
    renderWeatherUI(cache, name, locationMeta) {
      olcum.cizim++;
      if (cizimPatlar) throw new Error('sahte-cizim-hatasi');
      c.lastWeatherRenderSnapshot = { cache, name, locationMeta };
    }
  };
  vm.createContext(c);
  vm.runInContext([
    fonk('isLocationIntentCurrent'),
    fonk('isWeatherRequestCurrent'),
    fonk('hasActiveWeatherRequestForCoord'),
    fonk('getWeather'),
    araliktaAl('const WEATHER_AUTO_REFRESH_INTERVAL_MS', 'function getCurrentWeatherRefreshContext'),
    fonk('getCurrentWeatherRefreshContext'),
    araliktaAl('let ghAktifRetryGrubu = null;', 'async function refreshWeatherIfStale'),
    fonk('refreshWeatherIfStale'),
    ';globalThis.__sonuclar = GH_SONUC;',
    ';globalThis.__sonCekim = () => ghSonCekimSonucu;',
    ';globalThis.__yabanciCekimYaz = (v) => { ghSonCekimSonucu = v; };',
    ';globalThis.__grubuDevral = () => { ghAktifRetryGrubu = { coordKey: "devralan", epoch: weatherIntentEpoch, sebep: "yeni-grup" }; };',
    ';globalThis.__beklemeDurumu = () => ({ damga: weatherLastAutoRefreshAttemptAt, sayac: weatherAutoRefreshFailureCount });',
    ';globalThis.__snapshotYaz = (v) => { lastWeatherRenderSnapshot = v; };',
    ';globalThis.__grubuTemizle = () => { ghAktifRetryGrubu = null; };',
    ';globalThis.__damgaYaz = (v) => { weatherLastAutoRefreshAttemptAt = v; };'
  ].join('\n'), c);
  return { c, olcum, agiDuzelt: () => { agPatlar = false; } };
}

(async () => {

// --- A) ÇİZİM PATLARSA SONUÇ BAŞARI OLAMAZ ------------------------------
{
  const { c, olcum } = kosumKur({ cizimPatlar: true });
  const sonuc = await c.ghVeriGetirUcDeneme(40, 27, 'A', {}, { araliklarMs: [1, 1] });
  ok(sonuc !== c.__sonuclar.BASARILI,
    `cizim hata verdiyse BASARILI donulemez (donen: ${sonuc})`);
  ok(c.lastWeatherRenderSnapshot === null,
    'cizim patladiginda snapshot yazilmamis olmali (ekran bos)');
  ok(olcum.cizim >= 1, 'cizim gercekten denenmis olmali');
}

// --- B) PASİF GPS YOKLAMASI DENEMELERİ ÖLDÜRMEMELİ ----------------------
{
  const { c, olcum, agiDuzelt } = kosumKur({ agPatlar: true, denemedePasifGps: true });
  await c.ghVeriGetirUcDeneme(40, 27, 'A', { intentGeneration: 7 }, { araliklarMs: [1, 1] });
  ok(olcum.model === 12,
    `uc denemenin ucu de saglayiciya ulasmali: 3 x 4 model = 12 istek (olculen: ${olcum.model})`);

  // Ağ düzelince ilk-açılış toparlanması gerçekten istek yapmalı.
  agiDuzelt();
  olcum.model = 0;
  await c.refreshWeatherIfStale('online');
  ok(olcum.duyuruRefresh === 1, 'kabul edilen gercek yenileme duyuru hookunu yalniz bir kez cagirir');
  ok(olcum.model > 0,
    `cizim hic olusmamisken online toparlanmasi istek yapmali (olculen: ${olcum.model})`);
}

// --- C) HAMLE BANDI AĞIRLIKLI ORTALAMAYA DA DAYANMALI -------------------
{
  const t = { isValidNumber: (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) };
  vm.createContext(t);
  vm.runInContext(araliktaAl('const METRIC_TONE_PALETTE', 'function resetMetricTone'), t);
  const ton = (v) => t.classifyMetricTone('gust', v).tone;

  /* Saatlik hamle `ensembleValuesAt(..., "wind_gusts_10m", ...)` ile ECMWF/GFS/
   * ICON `40/20/30` agirliklarindan uretilir; tek ondalikli DEGILDIR. */
  const agirlikli = (49.9 * 40 + 50 * 20 + 49.9 * 30) / 90;   // 49.92222...
  ok(agirlikli < 50, 'kurgu deger uyari esiginin altinda olmali');
  ok(ton(agirlikli) === 'yellow',
    `uyari esigi asilmadan ust banda gecilmemeli (${agirlikli} -> ${ton(agirlikli)})`);

  // Kanonik esiklerin HEMEN altindaki ondalik degerler alt bantta kalmali.
  for (const [esik, ust, alt] of [[50, 'amber', 'yellow'], [70, 'orange', 'amber'],
                                  [90, 'red', 'orange'], [118, 'fuchsia', 'red']]) {
    ok(ton(esik) === ust, `${esik} -> ${ust}`);
    ok(ton(esik - 0.0001) === alt, `${esik - 0.0001} hala ${alt} olmali (uyari tetiklenmedi)`);
    ok(ton(esik + 0.0001) === ust, `${esik + 0.0001} ${ust} olmali`);
  }
}


// --- D1) BASKA ISTEGIN CIZIMI BU GRUBU BASARILI YAPAMAZ (istekId) -------
/* `ghSonCekimSonucu` modul duzeyinde TEK globaldir. Bizim await'imiz surerken
 * BASKA bir istek tamamlanip bayragi yazabilir; koordinat da eslesiyorsa grup
 * kendini "basarili" saniyordu. Koruma: bayrak `istekId` tasir ve grup, cagri
 * oncesi okudugu sayacin BIR FAZLASINI arar. */
{
  const { c } = kosumKur({});
  // Cizimden SONRA calisan async adimdan yabanci bir istek sonucu yaz.
  c.refreshPrecipObservationShadow = async () => {
    c.__yabanciCekimYaz({ coordKey: '40.0000_27.0000', kaynak: 'ag', istekId: 9999 });
    return null;
  };
  const sonuc = await c.ghVeriGetirUcDeneme(40, 27, 'A', {}, { araliklarMs: [1, 1] });
  ok(sonuc !== c.__sonuclar.BASARILI,
    `bayrak baska istege aitse BASARILI donulemez (donen: ${sonuc})`);
}

// --- D2) AWAIT SIRASINDA SAHIPLIK DEGISIRSE ESKI GRUP IPTAL DONER -------
// v10.8.64: rejected duplicate cannot erase the active cache-render evidence.
{
  const { c, olcum } = kosumKur({});
  c.latestWeatherRequestId = 42;
  c.activeWeatherCoordKey = '40.0000_27.0000';
  c.activeWeatherRequestId = 42;
  c.activeWeatherRequestStartedAt = Date.now();
  c.__yabanciCekimYaz({ coordKey: '40.0000_27.0000', kaynak: 'onbellek', istekId: 42 });
  const sonuc = await c.ghVeriGetirUcDeneme(40, 27, 'active cached location', {}, { denemeSayisi: 1, sebebiGoster: false });
  ok(c.__sonCekim()?.kaynak === 'onbellek' && c.__sonCekim()?.istekId === 42,
    'duplicate must preserve accepted cache-render evidence');
  ok(c.latestWeatherRequestId === 42 && olcum.model === 0,
    'duplicate cannot create another provider request');
  ok(sonuc !== c.__sonuclar.BASARILI && sonuc !== c.__sonuclar.ONBELLEK,
    'duplicate cannot claim success from the preserved foreign evidence');
}

/* Bizim istegimiz gercekten cizdi (bayrak BIZE ait), ama await surerken yeni
 * bir grup devraldi. Eski grup basari ilan ederse yeni grubun durumunu ve
 * backoff sayacini etkiler. Dogru sonuc IPTAL. */
{
  const { c } = kosumKur({});
  c.refreshPrecipObservationShadow = async () => { c.__grubuDevral(); return null; };
  const sonuc = await c.ghVeriGetirUcDeneme(40, 27, 'A', {}, { araliklarMs: [1, 1] });
  ok(sonuc === c.__sonuclar.IPTAL,
    `await sirasinda devralinan grup IPTAL donmeli (donen: ${sonuc})`);
  ok(sonuc !== c.__sonuclar.BASARISIZ,
    'devralma ag hatasi degildir; backoff sayacini artirmamali');
}

// --- E) KURTARMA HEDEFI YENI KONUM NIYETINI EZMEMELI --------------------
/* `ghSonIstenenHedef` kalicidir. A konumu basarisiz olduktan sonra kullanici
 * yeni bir konum niyeti baslatirsa (hava epoch'u artar), `online` toparlanmasi
 * ESKI A hedefini cekip ekrana basiyordu. Pasif GPS yoklamasi ise (epoch'a
 * dokunmaz) hedefi gecersizlestirmemelidir. */
{
  const { c, olcum, agiDuzelt } = kosumKur({ agPatlar: true });
  await c.ghVeriGetirUcDeneme(40, 27, 'eski hedef A', {}, { araliklarMs: [1, 1] });
  ok(c.lastWeatherRenderSnapshot === null, 'A hic cizilmemis olmali');

  // Kullanici YENI konum niyeti baslatti: hava epoch'u artar.
  c.weatherIntentEpoch += 1;
  agiDuzelt();
  olcum.model = 0;
  await c.refreshWeatherIfStale('online');
  ok(olcum.model === 0,
    `yeni hava niyeti baslayinca eski kurtarma hedefi CEKILMEMELI (olculen: ${olcum.model})`);
  ok(c.lastWeatherRenderSnapshot === null,
    'eski hedef yeni niyetin uzerine cizilmemeli');
}

// --- E2) PASIF GPS YOKLAMASI hedefi gecersizlestirmemeli ----------------
{
  const { c, olcum, agiDuzelt } = kosumKur({ agPatlar: true });
  await c.ghVeriGetirUcDeneme(40, 27, 'hedef A', {}, { araliklarMs: [1, 1] });
  ok(c.lastWeatherRenderSnapshot === null, 'A hic cizilmemis olmali');

  // Pasif yoklama YALNIZ kusagi artirir; hava epoch'una dokunmaz.
  c.locationIntentGeneration += 1;
  agiDuzelt();
  olcum.model = 0;
  await c.refreshWeatherIfStale('online');
  ok(olcum.model > 0,
    `pasif GPS yoklamasi toparlanmayi engellememeli (olculen: ${olcum.model})`);
}


// --- F) ESKI IPTAL, YENI GRUBUN BEKLEME DURUMUNU BOZMAMALI --------------
/* `refreshWeatherIfStale` ATLANDI/IPTAL yolunda sakladigi ESKI zaman damgasini
 * KOSULSUZ geri yaziyordu. Eski cagri en son tamamlaninca, arada calisip
 * basarisiz olan YENI grubun taze damgasini siliyor ve 5 dakikalik bekleme
 * bozuluyordu: hemen sonraki otomatik tur beklemeden istek aciyordu. */
{
  const { c, olcum } = kosumKur({ agPatlar: true });
  c.__snapshotYaz({ cache: { lat: 40, lon: 27, timestamp: Date.now() - 11 * 60 * 1000 },
                    name: 'A', locationMeta: {} });

  // 1) ESKI otomatik cagri ucusa cikar ve askida kalir.
  let serbestBirak;
  const askida = new Promise(r => { serbestBirak = r; });
  let ilkModel = true;
  const orijinalFetch = c.fetchModel;
  c.fetchModel = async (source) => {
    olcum.model++;
    if (ilkModel) { ilkModel = false; await askida; }
    throw new Error('sahte-ag-hatasi');
  };
  const eskiCagri = c.refreshWeatherIfStale('visible_interval');
  await new Promise(r => setTimeout(r, 5));

  // 2) YENI oncelikli grup devralir (kullanici niyeti) -> eski grup sahipligini yitirir.
  c.__grubuDevral();
  // Devralan grup isini bitirdi; alan yeni otomatik tura acilir.
  c.__grubuTemizle();

  // 3) YENI otomatik grup calisir ve basarisiz olur -> sayac 1, taze damga.
  c.fetchModel = orijinalFetch;
  /* Yeni grup BASKA konumdadir: kullanici bu sirada konum degistirdi. Ayni
   * koordinat olsaydi eski istegin aktif-istek kilidi yeni grubu bloklardi ve
   * senaryo backoff yolunu hic sinamazdi. */
  c.__snapshotYaz({ cache: { lat: 41, lon: 29, timestamp: Date.now() - 11 * 60 * 1000 },
                    name: 'B', locationMeta: {} });
  await c.refreshWeatherIfStale('visibility');
  const yeniDurum = c.__beklemeDurumu();
  ok(yeniDurum.sayac >= 1, `yeni grup basarisiz sayilmali (sayac: ${yeniDurum.sayac})`);
  ok(yeniDurum.damga > 0, 'yeni grubun bekleme damgasi taze olmali');

  // 4) ESKI cagri EN SON tamamlanir; yeni grubun durumuna dokunmamali.
  serbestBirak();
  await eskiCagri;
  const sonDurum = c.__beklemeDurumu();
  ok(sonDurum.damga === yeniDurum.damga,
    `eski cagri yeni grubun damgasini degistiremez (${yeniDurum.damga} -> ${sonDurum.damga})`);
  ok(sonDurum.sayac === yeniDurum.sayac,
    `eski cagri yeni grubun sayacini degistiremez (${yeniDurum.sayac} -> ${sonDurum.sayac})`);

  // 5) 5 dakika dolmadan otomatik tur BASLAMAMALI.
  c.__snapshotYaz({ cache: { lat: 41, lon: 29, timestamp: Date.now() - 11 * 60 * 1000 },
                    name: 'B', locationMeta: {} });
  olcum.model = 0;
  await c.refreshWeatherIfStale('visible_interval');
  ok(olcum.model === 0,
    `5 dk dolmadan otomatik istek acilmamali (olculen: ${olcum.model})`);
}


// --- G) ESKI BASARISIZ CAGRI, DAHA YENI DAMGAYI EZEMEZ ------------------
/* F vakasi eski cagriyi IPTAL yolundan sinar. Bu vaka BASARISIZ yolundaki
 * karsilastir-ve-yaz korumasini sinar: cagri surerken damga daha ileri bir
 * degere tasinmissa (yani daha YENI bir cagri yazmissa), bu cagri geride
 * kalmistir ve kendi sonucunu ustune yazamaz.
 *
 * NOT: gercek akista bu pencereyi uretmek zordur — aktif grup kilidi, yeni bir
 * cagrinin biz calisirken damga yazmasini buyuk olcude engeller. Koruma yine de
 * savunma amaclidir; burada pencere dogrudan kurularak kilitlenir. */
{
  const { c, olcum } = kosumKur({ agPatlar: true });
  c.__snapshotYaz({ cache: { lat: 40, lon: 27, timestamp: Date.now() - 11 * 60 * 1000 },
                    name: 'A', locationMeta: {} });
  const ileriDamga = Date.now() + 5 * 60 * 1000;
  // Cagri surerken daha YENI bir cagri damgayi ilerletmis gibi davran.
  c.settlementFinalizeNoUsefulResult = () => { c.__damgaYaz(ileriDamga); };

  await c.refreshWeatherIfStale('visible_interval');
  const durum = c.__beklemeDurumu();
  ok(durum.damga === ileriDamga,
    `geride kalan cagri daha yeni damgayi ezemez (${ileriDamga} -> ${durum.damga})`);
  ok(durum.sayac === 0,
    `geride kalan cagri sayaci da artiramaz (sayac: ${durum.sayac})`);
}

console.log(`v10.7.95 denetim bulgulari (cizim/GPS/hamle): PASS (${n} assertion)`);
})().catch(e => { console.error(e); process.exitCode = 1; });
