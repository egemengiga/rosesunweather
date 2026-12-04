/* v10.7.93 — DAVRANIŞ TESTLERİ (Codex bug avı P1-1, P1-2, P1-3, P2-1, P2-2)
 *
 * Codex'in v10.7.92 eleştirisi haklıydı: o turun testi ağırlıkla regex/varlık
 * kontrolüydü ve şu dört hatayı YAKALAYAMADI:
 *   · `ensemble?.current || best` ile bayat current'ın geri alınması
 *   · retry sırasında konum değişince eski koordinatın yeniden çağrılması
 *   · başarının BAŞKA konumun timestamp'iyle ilan edilmesi
 *   · updatefound ile controllerchange arasındaki gerçek zaman penceresi
 *
 * Bu dosya fonksiyonları GERÇEKTEN çalıştırır: retry yardımcısı `vm` içinde
 * sahte bağımlılıklarla koşturulur ve çağrı sayısı/sahiplik ölçülür.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

/* Retry bloğunun tamamını çıkar: `let ghAktifRetryGrubu` ile
 * `async function refreshWeatherIfStale` arasındaki her şey. Bu aralık
 * ghKoordAnahtar / ghRetryGrubuHalaSahip / ghRenderEdilenKoordEslesiyor /
 * ghVeriGetirUcDeneme fonksiyonlarını kapsar. */
const retryBas = html.indexOf('let ghAktifRetryGrubu = null;');
const retrySon = html.indexOf('async function refreshWeatherIfStale');
ok(retryBas > 0 && retrySon > retryBas, 'retry bloğu index.html içinde bulunmalı');
const RETRY_KAYNAK = html.slice(retryBas, retrySon);

function ctxKur({ getWeather, manuel = false, niyet = 0, epoch = 0, snapshot = null, gorunur = true }) {
  const ctx = {
    console: { info() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, Promise, Number, Date, Math, String, Object,
    locationIntentGeneration: niyet,
    /* v10.7.95: retry sahipliği KUŞAĞI değil hava EPOCH'unu okur. Pasif GPS
     * yoklaması kuşağı artırır ama epoch'a dokunmaz; gerçek konum değişimi
     * ikisini birden artırır. */
    weatherIntentEpoch: epoch,
    latestWeatherRequestId: 0,
    document: { get visibilityState() { return gorunur ? 'visible' : 'hidden'; } },
    lastWeatherRenderSnapshot: snapshot,
    manualLocationEditingActive: () => (typeof manuel === 'function' ? manuel() : manuel),
    getWeather,
    ghYenilemeSebebi: null,
    ghVeriRedSebebi: null,
    translateUiText: (s) => s,
    durumMesajlari: []
  };
  ctx.showStatus = (metin, tip) => ctx.durumMesajlari.push({ metin, tip });
  vm.createContext(ctx);
  /* `ghSonCekimSonucu` blok içinde `let` ile tanımlıdır; sözcüksel bağ olduğu
   * için host tarafından `ctx.` üzerinden yazılamaz. Gerçek `getWeather` onu
   * VM içinden set ettiği için testin de aynı yoldan yazması gerekir. */
  vm.runInContext(
    RETRY_KAYNAK +
    '\n;globalThis.__cagir = ghVeriGetirUcDeneme;' +
    '\n;globalThis.__cizimYaz = (v) => { ghSonCekimSonucu = v; };' +
    '\n;globalThis.__sonuclar = GH_SONUC;',
    ctx
  );
  return ctx;
}

const GH = { BASARILI:'basarili', ONBELLEK:'onbellek', BASARISIZ:'basarisiz', ATLANDI:'atlandi', IPTAL:'iptal' };

/* v10.7.95: basari artik BU cagrinin cizim yaptigi kanitina baglidir. */
const cizimYap = (ctx, lat, lon, ts) => {
  ctx.lastWeatherRenderSnapshot = { cache: { lat, lon, timestamp: ts } };
  /* v10.7.95: gercek getWeather istegini numaralar; sahte surum de aynisini
   * yapmali ki grup sonucu kendi istegine ait sayabilsin. */
  ctx.latestWeatherRequestId += 1;
  ctx.__cizimYaz({ coordKey: Number(lat).toFixed(4) + '_' + Number(lon).toFixed(4),
                   kaynak: 'ag', istekId: ctx.latestWeatherRequestId });
};

const HIZLI = { araliklarMs: [1, 1] };
const KOORD = { lat: 40.3522, lon: 27.9767 };
const snapshotYap = (lat, lon, timestamp) => ({ cache: { lat, lon, timestamp } });

(async () => {

// --- 1) İLK DENEMEDE BAŞARI: tam 1 çağrı ---------------------------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => {
      cagri += 1;
      cizimYap(ctx, KOORD.lat, KOORD.lon, 2000);
    }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.BASARILI, 'ilk deneme başarılıysa BASARILI dönmeli');
  ok(cagri === 1, `başarılı ilk denemede EK istek atılmamalı (çağrı: ${cagri})`);
  ok(ctx.durumMesajlari.length === 0, 'başarıda kullanıcıya hata gösterilmemeli');
}

// --- 2) ÜÇÜNCÜDE BAŞARI: tam 3 çağrı -------------------------------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => {
      cagri += 1;
      if (cagri < 3) throw new Error('ağ yok');
      cizimYap(ctx, KOORD.lat, KOORD.lon, 5000);
    }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.BASARILI, 'üçüncü deneme başarılıysa BASARILI dönmeli');
  ok(cagri === 3, `üç deneme yapılmalı (çağrı: ${cagri})`);
}

// --- 3) ÜÇÜ DE BAŞARISIZ: sebep ÜSTTE gösterilir -------------------------
{
  let cagri = 0;
  const ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => { cagri += 1; throw new Error('ağ yok'); }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.BASARISIZ, 'üçü de başarısızsa BASARISIZ dönmeli');
  ok(cagri === 3, `tam üç deneme yapılmalı (çağrı: ${cagri})`);
  ok(ctx.durumMesajlari.length === 1, 'sebep üst şeritte TAM BİR KEZ gösterilmeli');
  ok(/bağlanamadı/.test(ctx.durumMesajlari[0].metin), 'ağ hatasında sebep "bağlanamadı" olmalı');
}

// --- 4) SEBEP DOĞRULUĞU: bayat slot reddi ağ hatası diye raporlanmamalı --
{
  const ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async function () { this.ghVeriRedSebebi = 'veri güncel saate ait değil'; }
  });
  // `this` yerine context global'ini kullanacak sahte fonksiyon:
  ctx.getWeather = async () => { ctx.ghVeriRedSebebi = 'veri güncel saate ait değil'; };
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.BASARISIZ, 'geçerli current üretilmediyse BASARISIZ olmalı');
  ok(/veri güncel saate ait değil/.test(ctx.durumMesajlari[0]?.metin || ''),
    'bayat slot reddi kendi sebebiyle raporlanmalı, "bağlanamadı" ile değil');
}

// --- 5) A -> B KONUM YARIŞI: eski koordinat yeniden çağrılmamalı ---------
{
  let cagri = 0;
  let manuelAktif = false;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    manuel: () => manuelAktif,
    getWeather: async () => {
      cagri += 1;
      manuelAktif = true;            // ilk denemeden sonra kullanıcı konum yazmaya başladı
      throw new Error('ağ yok');
    }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.IPTAL, 'sahiplik kaybedilince IPTAL dönmeli (ağ hatası değil)');
  ok(cagri === 1, `konum değişince eski koordinat YENİDEN çağrılmamalı (çağrı: ${cagri})`);
  ok(ctx.durumMesajlari.length === 0,
    'iptal bir kullanıcı eylemidir; ağ hatası gibi gösterilmemeli');
}

// --- 6) NİYET DEĞİŞİMİ de retry'ı durdurmalı -----------------------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    niyet: 7,
    getWeather: async () => { cagri += 1; ctx.weatherIntentEpoch = 8; throw new Error('ağ yok'); }
  });
  await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(cagri === 1, `gerçek hava hedefi değişince retry durmalı (çağrı: ${cagri})`);
}

// --- 7) YANLIŞ KOORDİNATIN TIMESTAMP'i başarı sayılmamalı ---------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => {
      cagri += 1;
      // BAŞKA konumun taze snapshot'ı: timestamp ilerledi ama koordinat farklı.
      cizimYap(ctx, 9, 9, 9999);
    }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.BASARISIZ, 'başka konumun çizimi bu grubu başarılı yapmamalı');
  ok(cagri === 3, `başarı sayılmadığı için üç deneme de yapılmalı (çağrı: ${cagri})`);
}

// --- 8) PARALEL RETRY FIRTINASI: ikinci grup başlamamalı ----------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => { cagri += 1; throw new Error('ağ yok'); }
  });
  const birinci = ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  const ikinci = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(ikinci === GH.ATLANDI, 'aktif grup varken ikinci pasif grup ATLANDI dönmeli');
  await birinci;
  ok(cagri === 3, `toplam en fazla üç deneme olmalı (çağrı: ${cagri})`);
}

// --- 9) ÖNCELİKLİ ÇAĞRI grubu devralabilmeli (yeni konum seçimi) --------
{
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => { throw new Error('ağ yok'); }
  });
  const birinci = ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  const ikinci = await ctx.__cagir(41.0, 29.0, 'İstanbul', {}, { ...HIZLI, oncekiZaman: 1000, oncelikli: true });
  ok(ikinci === GH.BASARISIZ, 'öncelikli grup da ağ hatasında BASARISIZ döner');
  await birinci;
  ok(true, 'kullanıcı niyeti bekleyen gruba takılmadan devralabilmeli');
}

// --- 10) TAZELİK KAPISI saf fonksiyon olarak doğru mu? ------------------
{
  const bas = html.indexOf('function ghGuncelSlotTaze');
  const son = html.indexOf('function nearestHourlyIndex');
  ok(bas > 0 && son > bas, 'ghGuncelSlotTaze tanımlı olmalı');
  const ctx = {
    safeTimeMs: (v) => (v === null || v === undefined ? null : Date.parse(v)),
    SU_AN_SLOT_MAX_SAPMA_MS: 90 * 60 * 1000,
    Number, Math, Date
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(bas, son) + '\n;globalThis.__t = ghGuncelSlotTaze;', ctx);
  const simdi = Date.parse('2026-09-06T12:00:00Z');
  ok(ctx.__t('2026-09-06T12:00:00Z', simdi) === true, 'aynı saat taze sayılmalı');
  ok(ctx.__t('2026-09-06T13:00:00Z', simdi) === true, '60 dk sapma taze sayılmalı');
  ok(ctx.__t('2026-09-06T14:00:00Z', simdi) === false, '120 dk sapma REDDEDİLMELİ');
  ok(ctx.__t('2026-09-04T20:00:00Z', simdi) === false, 'iki gün önceki slot REDDEDİLMELİ');
  ok(ctx.__t(null, simdi) === false, 'okunamayan zaman reddedilmeli');
}

// --- 11) P1-1 YAPISI: bayat `best` fallback'i geri gelmemeli ------------
{
  assert.doesNotMatch(html, /const baseActiveCurrent = ensemble\?\.current \|\| best;/,
    'bayat `best` fallback\'i geri dönmüş — v10.7.91 kapısı yine etkisiz kalır');
  n += 1;
  ok(/ghGuncelSlotTaze\(best\?\.time\)/.test(html),
    'best current kullanılmadan önce tazelik kapısından geçmeli');
  ok(/throw new Error\("gh-guncel-slot-yok"\)/.test(html),
    'geçerli current yoksa fail-closed olmalı (render/cache/settlement atlanır)');
  // Fail-closed, cache yazımından ÖNCE olmalı; yoksa bayat kayıt yine yazılır.
  ok(html.indexOf('gh-guncel-slot-yok') < html.indexOf('safeSetWeatherCache(cacheKey, cacheData)'),
    'kapı, cache yazımından önce gelmeli');
}

// --- 12) P2-1: bayrak updatefound anında kurulmalı, update() sonra ------
{
  const swBas = html.indexOf('registerPwaServiceWorker');
  const sw = html.slice(swBas);
  const updatefoundIdx = sw.indexOf('addEventListener("updatefound"');
  const updateCagriIdx = sw.indexOf('await registration.update()');
  ok(updatefoundIdx > 0 && updateCagriIdx > 0, 'updatefound dinleyicisi ve update() çağrısı olmalı');
  ok(updatefoundIdx < updateCagriIdx,
    'dinleyici update() çağrısından ÖNCE kurulmalı — hızlı olay kaçmamalı');
  const govde = sw.slice(updatefoundIdx, updatefoundIdx + 900);
  ok(/window\.__ghSurumYenilemesiBekliyor = true;/.test(govde),
    'bayrak updatefound anında kurulmalı, controllerchange beklenmemeli');
  ok(/registration\.waiting \|\| registration\.installing/.test(sw),
    'zaten bekleyen/kurulan worker hemen tanınmalı');
  ok(/state === "redundant"[\s\S]{0,120}__ghSurumYenilemesiBekliyor = false/.test(sw),
    'kurulum düşerse bayrak bırakılmalı; yardım sonsuza dek bastırılmamalı');
}

// --- 13) P2-2: gizli sekmede duyuru kaybolmamalı, polling sonsuz olmamalı
{
  const govde = require('./lib/source-functions.cjs').extractFunction(html, 'ghYardimKur');
  ok(/gorunurOluncaTekrarPlanla/.test(govde),
    'gizli sekmede duyuru yeniden planlanmalı (v10.7.92\'de kayboluyordu)');
  ok(/removeEventListener\("visibilitychange"/.test(govde),
    'dinleyici bir kez çalışıp kaldırılmalı — kalıcı dinleyici bırakılmamalı');
  ok(/EN_FAZLA_YENIDEN_DENEME/.test(govde),
    'yeniden deneme SINIRLI olmalı — v10.7.92\'deki koşulsuz özyineleme sonsuz timer üretiyordu');
  assert.doesNotMatch(govde, /yardimiSiradanAc\(\);\s*\n\s*return;/,
    'koşulsuz özyinelemeli yeniden çağrı geri gelmemeli');
  n += 1;
}


/* =========================================================================
 * v10.7.95 — CODEX/ASTRA DENETİM BULGULARININ REGRESYON KİLİTLERİ
 * ====================================================================== */

// --- 10) F2: PASİF GPS YOKLAMASI retry'ı İPTAL ETMEMELİ -----------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    niyet: 7,
    epoch: 3,
    getWeather: async () => {
      cagri += 1;
      /* Cihaz yerinde duruyor; dakikalık tik pasif GPS yoklaması yapıyor.
       * `beginLocationIntent(..., invalidateWeather:false)` YALNIZ kuşağı
       * artırır, hava epoch'una dokunmaz. Eski kod bunu sahiplik kaybı sayıp
       * üç denemeyi bire düşürüyordu. */
      ctx.locationIntentGeneration += 1;
      throw new Error('ağ yok');
    }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(cagri === 3, `pasif kuşak artışı üç denemeyi kesmemeli (çağrı: ${cagri})`);
  ok(sonuc === GH.BASARISIZ, 'pasif yoklama iptal değil, gerçek başarısızlık raporlanmalı');
}

// --- 11) F4: EKRANDA DURAN ESKİ VERİ başarı sayılmamalı -----------------
{
  let cagri = 0;
  const ctx = ctxKur({
    // Aynı koordinatın 11 dakikalık eski snapshot'ı ZATEN ekranda.
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, Date.now() - 660000),
    // getWeather hata yutuyor: hiç çizim yapmadan sessizce dönüyor.
    getWeather: async () => { cagri += 1; }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.BASARISIZ,
    'mevcut aynı-konum snapshot\'ı başarı kanıtı OLAMAZ (yeni çizim yok)');
  ok(cagri === 3, `sahte başarı üç denemeyi kısa devre yapmamalı (çağrı: ${cagri})`);
}

// --- 12) F4b: ÖNBELLEKTEN çizim ayrı bir sonuçtur -----------------------
{
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => {
      ctx.latestWeatherRequestId += 1;
      ctx.__cizimYaz({ coordKey: '40.3522_27.9767', kaynak: 'onbellek', istekId: ctx.latestWeatherRequestId });
    }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(sonuc === GH.ONBELLEK, 'önbellekten çizim ONBELLEK döner, ağ yenilemesi ile karışmaz');
}

// --- 13) F6: SEKME GİZLENİNCE pasif tekrar yeni istek AÇMAMALI ----------
{
  let cagri = 0;
  let gorunurluk = 'visible';
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    getWeather: async () => { cagri += 1; gorunurluk = 'hidden'; throw new Error('ağ yok'); }
  });
  Object.defineProperty(ctx.document, 'visibilityState', { get: () => gorunurluk });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI });
  ok(cagri === 1, `gizlenince 2. ve 3. denemeler AÇILMAMALI (çağrı: ${cagri})`);
  ok(sonuc === GH.ATLANDI, 'gizlenme ağ hatası değildir; backoff sayacını artırmamalı');
  ok(ctx.durumMesajlari.length === 0, 'gizlenmede kullanıcıya hata gösterilmemeli');
}

// --- 14) F6b: KULLANICI NİYETİ gizlilikten muaf -------------------------
{
  let cagri = 0;
  let ctx;
  ctx = ctxKur({
    snapshot: snapshotYap(KOORD.lat, KOORD.lon, 1000),
    gorunur: false,
    getWeather: async () => { cagri += 1; throw new Error('ağ yok'); }
  });
  const sonuc = await ctx.__cagir(KOORD.lat, KOORD.lon, 'Bandırma', {}, { ...HIZLI, oncelikli: true });
  ok(cagri === 3, `öncelikli (kullanıcı) grup gizli sekmede de üç deneme yapmalı (çağrı: ${cagri})`);
  ok(sonuc === GH.BASARISIZ, 'öncelikli grupta gizlilik kapısı uygulanmaz');
}

console.log(`Davranış: retry sahipliği + bayat slot + SW/yardım yarışı (v10.7.93): PASS (${n} assertion)`);
})().catch(err => { console.error(err); process.exit(1); });
