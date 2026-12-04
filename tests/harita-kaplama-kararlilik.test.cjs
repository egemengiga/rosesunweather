/*
 * v10.7.68 — HARİTA KAPLAMASI KARARLILIK KAPISI
 *
 * NEDEN VAR (maintainer saha bildirimi, 29.08.2026):
 *   "Test sürümünde zoom in / zoom out yaparken radar katmanında kaybolmalar
 *    ve bozulmalar geri gelmiş."
 *
 * KÖK NEDEN ZİNCİRİ: (1) kaplama her panel çiziminde gereksiz yeniden
 * kuruluyordu, (2) TIME verilmeyen "latest" GetMap URL'leri eski/saydam kareyi
 * cache'leyebiliyordu, (3) ilk doğal-CRS düzeltmesi OSM zeminiyle projeksiyon
 * kayması oluşturabiliyordu. Son sözleşme aynı EPSG:3857 BBOX + doğal 256 karo
 * + bütün zoom isteklerinde tek ve açık TIME karesidir.
 *
 * Bu kapı üretim fonksiyonunu sahte bir Leaflet ile çalıştırır ve şunları
 * kilitler:
 *   1) Aynı kaynak+katman ile tekrar çağrı kaplamayı YENİDEN KURMAZ.
 *   2) Kaynak DEĞİŞTİĞİNDE eski kaplama kaldırılır, yenisi kurulur.
 *   3) Kaplama yokken (tanım null) artık kaplama kalmaz.
 *   4) noWrap + bounds hâlâ veriliyor (eski regresyonun kilidi).
 *   5) Zaman karesi hedef yapraktan okunuyor ve eski asenkron sonuç yeni
 *      kaynak/konum kararını ezemiyor.
 *
 * Çalıştırma: node tests/harita-kaplama-kararlilik.test.cjs
 */

const fs = require('fs');
const vm = require('vm');
const path = require('path');

const kaynak = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

let bulgular = [];
let sayac = 0;
function kontrol(iddia, gecti, kanit) {
  sayac++;
  if (!gecti) bulgular.push(`${iddia} | ${kanit}`);
}

/*
 * Fonksiyon gövdesi çıkarıcı — YORUM DUYARLI.
 *
 * Bu projedeki diğer test dosyalarındaki basit sürüm yorumları atlamıyor.
 * Türkçe yorumlarda kesme işareti çok geçtiği için ("zoom-out'ta") çıkarıcı
 * orada dize başlangıcı sanıyor ve gövdeyi ERKEN KESİYOR. Sonuç sessiz bir
 * SyntaxError; bu kapı ilk yazıldığında tam olarak buna takıldı.
 */
function sabitOku(ad) {
  const m = kaynak.match(new RegExp(`const ${ad}\\s*=\\s*([^;]+);`));
  if (!m) throw new Error(ad + " sabiti bulunamadi");
  return Function(`"use strict"; return (${m[1]});`)();
}

function fonksiyonCikar(ad) {
  let bas = kaynak.indexOf('async function ' + ad + '(');
  if (bas < 0) bas = kaynak.indexOf('function ' + ad + '(');
  if (bas < 0) throw new Error(ad + ' bulunamadi');
  const acilis = kaynak.indexOf('{', bas);
  let derinlik = 0, tirnak = null, kacis = false, yorum = null;
  for (let i = acilis; i < kaynak.length; i++) {
    const ch = kaynak[i];
    const sonraki = kaynak[i + 1];

    if (yorum === 'satir') { if (ch === '\n') yorum = null; continue; }
    if (yorum === 'blok') { if (ch === '*' && sonraki === '/') { yorum = null; i++; } continue; }

    if (tirnak) {
      if (kacis) kacis = false;
      else if (ch === '\\') kacis = true;
      else if (ch === tirnak) tirnak = null;
      continue;
    }

    if (ch === '/' && sonraki === '/') { yorum = 'satir'; i++; continue; }
    if (ch === '/' && sonraki === '*') { yorum = 'blok'; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { tirnak = ch; continue; }
    if (ch === '{') derinlik++;
    else if (ch === '}' && --derinlik === 0) return kaynak.slice(bas, i + 1);
  }
  throw new Error(ad + ' kapanisi bulunamadi');
}

// --- Sahte Leaflet: sayac tutar, gercek ag istegi YAPMAZ -------------------
function ortamKur(secenekler = {}) {
  const sayaclar = { kurulan: 0, kaldirilan: 0, eklenen: 0 };
  const kurulanSecenekler = [];

  const ctx = {
    Set,
    Date,
    console: { warn() {} },
    document: { getElementById: () => null },
    translateUiText: t => t,
    precipMapState: {
      map: null,
      basemap: null,
      overlay: null,
      coordKey: null,
      overlayKimlik: null,
      overlayIstenenKimlik: null,
      // v10.8.11: karo saglik durumu (uretimdeki alanlarla hizali)
      overlayHatali: false,
      overlayHataSayaci: 0,
      overlayYuklenenSayaci: 0,
      toparlanmaSayaci: 0,
      toparlanmaSonDeneme: 0,
      toparlanmaTimer: null,
      failedTiles: new Set()
    },
    precipMapLatestFrame: secenekler.precipMapLatestFrame || (() => {
      throw new Error('cozulmemis EUMETSAT tanimi beklenmiyordu');
    }),
    L: {
      tileLayer: {
        wms(url, secenek) {
          sayaclar.kurulan++;
          kurulanSecenekler.push({ url, secenek });
          const katman = {
            _url: url,
            _secenek: secenek,
            // Leaflet WMS gercekte 256 CSS piksel kullanir ve bu degerleri
            // wmsParams'e yazar. Uretim fonksiyonu yalniz sunucu rasterini
            // buyutur; karo izgara boyutunu degistirmez.
            wmsParams: { width: 256, height: 256, ...(secenek.time ? { time: secenek.time } : {}) },
            getTileSize() { return { x: 256, y: 256 }; },
            on() { return katman; },
            addTo(m) { sayaclar.eklenen++; m._katmanlar.push(katman); return katman; }
          };
          return katman;
        }
      }
    }
  };
  ctx.precipMapState.map = {
    _katmanlar: [],
    removeLayer(k) {
      sayaclar.kaldirilan++;
      ctx.precipMapState.map._katmanlar =
        ctx.precipMapState.map._katmanlar.filter(x => x !== k);
    }
  };
  vm.createContext(ctx);
  /* v10.8.11: uretim `precipMapUpdateOverlay` artik karo saglik olaylarini
   * baglıyor (`tileload`/`load`) ve ayni-kare dalinda toparlanma deniyor.
   * Bu yardimcilar context'te YOKSA `overlay.on("load", ...)` satirinda
   * ReferenceError olusur, fonksiyon yarida kesilir ve katman hic atanmaz.
   * Test ortami uretim koduyla hizali tutulur. */
  vm.runInContext(`const HARITA_TOPARLANMA_TAVANI = ${sabitOku('HARITA_TOPARLANMA_TAVANI')};`, ctx);
  vm.runInContext(`const HARITA_TOPARLANMA_BEKLEME_MS = ${sabitOku('HARITA_TOPARLANMA_BEKLEME_MS')};`, ctx);
  vm.runInContext(fonksiyonCikar('precipMapKatmanCizilemedi'), ctx);
  vm.runInContext(fonksiyonCikar('precipMapKaroYuklendi'), ctx);
  vm.runInContext(fonksiyonCikar('precipMapKaroKaldirildi'), ctx);
  vm.runInContext(fonksiyonCikar('precipMapKatmanYuklendi'), ctx);
  vm.runInContext(fonksiyonCikar('precipMapToparlanmaDene'), ctx);
  vm.runInContext(fonksiyonCikar('precipMapUpdateOverlay'), ctx);
  return { ctx, sayaclar, kurulanSecenekler };
}

/*
 * Kaynak tanimlari URETIMDEN okunur, testte KOPYALANMAZ.
 * Ilk surumde burada elle yazilmis nesneler vardi; uretimdeki tanim
 * degistiginde test bunu GORMUYORDU. Mutasyon denemesinde tam olarak bu
 * ortaya cikti: H40B'ye maxNativeZoom:7 geri eklendiginde test yesil kaldi.
 */
function tanimlariCikar() {
  const bas = kaynak.indexOf('const PRECIP_OVERLAY_TANIMLARI = {');
  if (bas < 0) throw new Error('PRECIP_OVERLAY_TANIMLARI bulunamadi');
  const acilis = kaynak.indexOf('{', bas);
  let derinlik = 0, tirnak = null, kacis = false, yorum = null, son = -1;
  for (let i = acilis; i < kaynak.length; i++) {
    const ch = kaynak[i], nx = kaynak[i + 1];
    if (yorum === 'satir') { if (ch === '\n') yorum = null; continue; }
    if (yorum === 'blok') { if (ch === '*' && nx === '/') { yorum = null; i++; } continue; }
    if (tirnak) {
      if (kacis) kacis = false;
      else if (ch === '\\') kacis = true;
      else if (ch === tirnak) tirnak = null;
      continue;
    }
    if (ch === '/' && nx === '/') { yorum = 'satir'; i++; continue; }
    if (ch === '/' && nx === '*') { yorum = 'blok'; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { tirnak = ch; continue; }
    if (ch === '{') derinlik++;
    else if (ch === '}' && --derinlik === 0) { son = i; break; }
  }
  if (son < 0) throw new Error('tanim blogu kapanmadi');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext('globalThis.T = ' + kaynak.slice(acilis, son + 1) + ';', ctx);
  return ctx.T;
}

const TANIMLAR = tanimlariCikar();
const H40B = TANIMLAR.h40b;
const ECCC = TANIMLAR.eccc;
const H63 = TANIMLAR.h63;
function cozulmus(tanim, frame = '2026-08-29T09:20:00.000Z') {
  return tanim?.timeDimensionLayer
    ? { ...tanim, wmsTime: frame, wmsFrameResolved: true }
    : tanim;
}
const H40B_COZULMUS = cozulmus(H40B);

// --- 1) AYNI TANIM: tekrar cagri kaplamayi YENIDEN KURMAMALI --------------
{
  const { ctx, sayaclar } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  const ilkKurulum = sayaclar.kurulan;
  const ilkKatman = ctx.precipMapState.overlay;

  // Gozlem yenileme zamanlayicisi / panel cizimi bunu tekrar tekrar cagirir.
  for (let i = 0; i < 5; i++) ctx.precipMapUpdateOverlay(H40B_COZULMUS);

  kontrol('aynı tanımla ilk kurulum yapılmalı', ilkKurulum === 1, `kurulan=${ilkKurulum}`);
  kontrol('aynı tanımla TEKRAR kurulum YAPILMAMALI (zoom kaybolması)',
    sayaclar.kurulan === 1, `5 tekrar sonrası kurulan=${sayaclar.kurulan}`);
  kontrol('aynı tanımla kaplama KALDIRILMAMALI',
    sayaclar.kaldirilan === 0, `kaldirilan=${sayaclar.kaldirilan}`);
  kontrol('kaplama nesnesi AYNI kalmalı (tile önbelleği korunur)',
    ctx.precipMapState.overlay === ilkKatman, 'kaplama nesnesi degisti');
  kontrol('haritada tam bir kaplama katmanı olmalı',
    ctx.precipMapState.map._katmanlar.length === 1,
    `katman=${ctx.precipMapState.map._katmanlar.length}`);
}

// --- 2) TANIM DEGISTIGINDE: eski kaldirilir, yenisi kurulur ----------------
{
  const { ctx, sayaclar } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  ctx.precipMapUpdateOverlay(ECCC);
  kontrol('kaynak değişince yeni kaplama kurulmalı', sayaclar.kurulan === 2, `kurulan=${sayaclar.kurulan}`);
  kontrol('kaynak değişince eski kaplama kaldırılmalı', sayaclar.kaldirilan === 1, `kaldirilan=${sayaclar.kaldirilan}`);
  kontrol('kaynak değişince tek katman kalmalı',
    ctx.precipMapState.map._katmanlar.length === 1,
    `katman=${ctx.precipMapState.map._katmanlar.length}`);
  kontrol('kimlik yeni kaynağı göstermeli',
    String(ctx.precipMapState.overlayKimlik).includes('RADAR_1KM_RRAI'),
    String(ctx.precipMapState.overlayKimlik));
}

// --- 2b) ZAMAN KARESI: 7 GUNLUK "latest" CACHE KULLANILMAMALI ------------
{
  const { ctx, sayaclar } = ortamKur();
  const ilk = { ...H40B, wmsTime: '2026-08-29T09:20:00.000Z' };
  const ayni = { ...H40B, wmsTime: '2026-08-29T09:20:00.000Z' };
  const yeni = { ...H40B, wmsTime: '2026-08-29T09:30:00.000Z' };
  ctx.precipMapUpdateOverlay(ilk);
  ctx.precipMapUpdateOverlay(ayni);
  kontrol('ayni zaman karesinde kaplama yeniden kurulmamalı',
    sayaclar.kurulan === 1, `kurulan=${sayaclar.kurulan}`);
  kontrol('WMS TIME parametresi katmana iletilmeli',
    ctx.precipMapState.overlay?.wmsParams?.time === ilk.wmsTime,
    `time=${ctx.precipMapState.overlay?.wmsParams?.time}`);
  ctx.precipMapUpdateOverlay(yeni);
  kontrol('yeni zaman karesinde eski tile cache kullanilmamali',
    sayaclar.kurulan === 2 && sayaclar.kaldirilan === 1,
    `kurulan=${sayaclar.kurulan} kaldirilan=${sayaclar.kaldirilan}`);
  kontrol('kaplama kimligi zaman karesini tasimali',
    String(ctx.precipMapState.overlayKimlik).includes(yeni.wmsTime),
    String(ctx.precipMapState.overlayKimlik));
}

// Parent/kardeş katmanın TIME değeri hedef H40B/H63 değerini ezmemeli.
{
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fonksiyonCikar('precipMapLayerTimeDefault'), ctx);
  const xml = [
    '<Layer><Name>onceki</Name><Dimension name="time" default="2026-08-29T09:50:00Z"/></Layer>',
    '<Layer queryable="1"><Name>h40b</Name><Title>H40B</Title>',
    '<Dimension units="ISO8601" name="time" default="2026-08-29T09:40:00Z"/></Layer>',
    '<Layer><Name>msg_iodc:h63</Name>',
    '<Dimension default="2026-08-29T09:30:00Z" name="time"/></Layer>'
  ].join('');
  kontrol('H40B kendi yaprak TIME degerini okumali',
    ctx.precipMapLayerTimeDefault(xml, 'h40b') === '2026-08-29T09:40:00Z',
    ctx.precipMapLayerTimeDefault(xml, 'h40b'));
  kontrol("H63 namespace'li Name ile kendi TIME degerini okumali",
    ctx.precipMapLayerTimeDefault(xml, 'h63') === '2026-08-29T09:30:00Z',
    ctx.precipMapLayerTimeDefault(xml, 'h63'));
}

// --- 3) TANIM YOKSA: kaplama kalmamali ------------------------------------
{
  const { ctx, sayaclar } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  ctx.precipMapUpdateOverlay(null);
  kontrol('gözlem kaynağı yokken kaplama kaldırılmalı',
    ctx.precipMapState.overlay === null, 'kaplama duruyor');
  kontrol('gözlem kaynağı yokken haritada kaplama katmanı kalmamalı',
    ctx.precipMapState.map._katmanlar.length === 0,
    `katman=${ctx.precipMapState.map._katmanlar.length}`);
  kontrol('gözlem yokken yeni kaplama kurulmamalı', sayaclar.kurulan === 1, `kurulan=${sayaclar.kurulan}`);
}

// --- 4) ESKI REGRESYONUN KILIDI: noWrap + bounds hala veriliyor mu? -------
// Zoom-out'ta dünya sarmalı BBOX'ı ±180'i aşırıyor ve WMS 404 donuyordu.
{
  const { ctx, kurulanSecenekler } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  const s = kurulanSecenekler[0]?.secenek || {};
  kontrol('kaplama noWrap:true almalı (zoom-out 404 regresyonu)', s.noWrap === true, `noWrap=${s.noWrap}`);
  kontrol('kaplama bounds almalı', Array.isArray(s.bounds), `bounds=${JSON.stringify(s.bounds)}`);
  kontrol('bounds ±180 ile sınırlı olmalı',
    Array.isArray(s.bounds) && s.bounds[0][1] === -180 && s.bounds[1][1] === 180,
    JSON.stringify(s.bounds));
  kontrol('WMS sürümü 1.3.0 olmalı', s.version === '1.3.0', `version=${s.version}`);
  kontrol('kaplama saydam olmalı', s.transparent === true, `transparent=${s.transparent}`);
  kontrol('H40B maxNativeZoom ile tek seviyeye sabitlenmemeli',
    s.maxNativeZoom === undefined, `maxNativeZoom=${s.maxNativeZoom}`);
  kontrol('kaplama maxZoom en az 14 olmalı', typeof s.maxZoom === 'number' && s.maxZoom >= 14, `maxZoom=${s.maxZoom}`);
  kontrol('pinch zoom sirasinda ara WMS istekleri kapali olmali',
    s.updateWhenZooming === false, `updateWhenZooming=${s.updateWhenZooming}`);
  kontrol('WMS istegi hareket bittiginde yenilenmeli',
    s.updateWhenIdle === true, `updateWhenIdle=${s.updateWhenIdle}`);
}

// --- 4b) AYNI CRS + DOGAL KARO + SABIT TIME SOZLESMESI --------------------
/*
 * TIME verilmeyen GetMap eski/saydam bir kareyi cache'leyebilir. EPSG:4326
 * zorlamak EPSG:3857 OSM zeminiyle projeksiyon kaymasi; 4x raster ise gereksiz
 * ag yuku uretir. Dogru sozlesme: ayni CRS + dogal 256 karo + acik TIME.
 */
{
  const { ctx, kurulanSecenekler } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  const katman = ctx.precipMapState.overlay;
  const s2 = kurulanSecenekler[0]?.secenek || {};
  kontrol('H40B baska CRS zorlamamali (OSM ile ayni projeksiyon)',
    s2.crs === undefined, `crs=${s2.crs && s2.crs.code}`);
  kontrol('H40B WMS genisligi dogal 256 kalmali',
    katman?.wmsParams?.width === 256, `width=${katman?.wmsParams?.width}`);
  kontrol('H40B WMS yuksekligi dogal 256 kalmali',
    katman?.wmsParams?.height === 256, `height=${katman?.wmsParams?.height}`);
  kontrol('CSS karo izgara boyutu da 256 kalmali',
    katman?.getTileSize().x === 256 && katman?.getTileSize().y === 256,
    JSON.stringify(katman?.getTileSize()));

  const sahteSunucu = time => time
    ? { bayt: 8080, gorunurPiksel: 29830 }
    : { bayt: 1225, gorunurPiksel: 0 };
  const cevap = sahteSunucu(katman.wmsParams.time);
  kontrol('sabit TIME verilen WMS yaniti gorunur piksel icermeli',
    cevap.gorunurPiksel > 0, `gorunur=${cevap.gorunurPiksel} bayt=${cevap.bayt}`);

  const { ctx: c2 } = ortamKur();
  c2.precipMapUpdateOverlay(ECCC);
  kontrol('ECCC WMS genisligi 256 kalmali',
    c2.precipMapState.overlay?.wmsParams?.width === 256,
    `width=${c2.precipMapState.overlay?.wmsParams?.width}`);
}

// --- 4b2) URETIM TANIMLARININ SOZLESMESI ---------------------------------
{
  kontrol('h40b tanimi 4x WMS cizimine zorlanmamali', H40B.wmsRenderScale === undefined, `scale=${H40B.wmsRenderScale}`);
  kontrol('h63 tanimi 4x WMS cizimine zorlanmamali', H63.wmsRenderScale === undefined, `scale=${H63.wmsRenderScale}`);
  kontrol('h40b baska CRS zorlamamali', H40B.crs === undefined, `crs=${H40B.crs}`);
  kontrol('h63 baska CRS zorlamamali', H63.crs === undefined, `crs=${H63.crs}`);
  kontrol('h40b tanımında maxNativeZoom OLMAMALI (boş z7 karosu tuzağı)',
    H40B.maxNativeZoom === undefined, `maxNativeZoom=${H40B.maxNativeZoom}`);
  kontrol('h63 tanımında maxNativeZoom OLMAMALI',
    H63.maxNativeZoom === undefined, `maxNativeZoom=${H63.maxNativeZoom}`);
  kontrol('ECCC de 4x WMS cizimine zorlanmamali', ECCC.wmsRenderScale === undefined, `scale=${ECCC.wmsRenderScale}`);
}

// --- 4c) H40B'ye maxNativeZoom SABITLENMEMELI -----------------------------
// Tek bir zoom seviyesini buyutmek yerel hucreleri kalici olarak dusurebilir.
{
  const { ctx, kurulanSecenekler } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  const s4 = kurulanSecenekler[kurulanSecenekler.length - 1]?.secenek || {};
  kontrol('H40B maxNativeZoom ile sabitlenMEMELI (bos z7 karosu tuzagi)',
    s4.maxNativeZoom === undefined, `maxNativeZoom=${s4.maxNativeZoom}`);
}

// --- 5) ZOOM SOZLESMESI: zemin ile kaplama AYNI maxZoom'u paylasmali -----
// Leaflet Map._updateZoomLevels katmanlarin maxZoom'unun MAKSIMUMUNU alir:
//     maxZoom = Math.max(...katmanlarinMaxZoomlari)
// Zemin 12, kaplama tanimsiz (varsayilan 18) oldugunda harita 18'e izin
// veriyordu. z>12'de OSM zemini tile vermiyor, H40B de o cozunurlukte veri
// tasimiyor -> ekran boslasiyordu. TARAYICIDA OLCULDU (29.08.2026):
// duzeltmeden once map.getMaxZoom() = 18, zemin = 12.
//
// Katman tek bir native zoom'a sabitlenmez; küçük hücrelerin seçilen kaynak
// seviyesinde düşmesi bu hatanın önceki nedenlerinden biriydi.
{
  const { ctx, kurulanSecenekler } = ortamKur();
  ctx.precipMapUpdateOverlay(H40B_COZULMUS);
  const s2 = kurulanSecenekler[0]?.secenek || {};
  const init = fonksiyonCikar('initPrecipMap');
  const zeminMax = (init.match(/maxZoom:\s*(\d+)/) || [])[1];

  kontrol('kaplama maxZoom TANIMLI olmalı (yoksa Leaflet 18 varsayar)',
    Number.isFinite(Number(s2.maxZoom)), `maxZoom=${s2.maxZoom}`);
  kontrol('zemin ile kaplama AYNI maxZoom\'u paylaşmalı',
    String(s2.maxZoom) === String(zeminMax), `kaplama=${s2.maxZoom} zemin=${zeminMax}`);
}

// --- 6) KOD SOZLESMESI ----------------------------------------------------
{
  const govde = fonksiyonCikar('precipMapUpdateOverlay');
  kontrol('fonksiyon kaplama kimliği tutmalı', /overlayKimlik/.test(govde), 'overlayKimlik yok');
  kontrol('aynı kimlikte erken çıkış olmalı',
    /precipMapState\.overlay\s*&&\s*precipMapState\.overlayKimlik\s*===\s*yeniKimlik/.test(govde),
    'erken cikis bulunamadi');
  kontrol('WMS raster boyutu elle buyutulmemeli',
    !/overlay\.wmsParams\.(?:width|height)\s*=/.test(govde),
    'wmsParams boyut mutasyonu bulundu');
  kontrol('tileSize 1024 yapilmamali (harita izgara hizasi bozulur)',
    !/tileSize\s*:\s*1024/.test(govde), 'tileSize:1024 bulundu');

  // Zemin katmani da noWrap olmali, yoksa kaplamayla gorsel olarak kayarlar.
  const init = fonksiyonCikar('initPrecipMap');
  kontrol('zemin katmanı da noWrap olmalı', /noWrap:\s*true/.test(init), 'zeminde noWrap yok');
  kontrol('fitBounds kullanılmamalı (viewport analiz koordinatına ait)',
    !/\.fitBounds\s*\(/.test(init), 'fitBounds bulundu');
  kontrol('invalidateSize yalnız panel gizliyken çağrılmalı',
    /gizliydi/.test(init), 'kosulsuz invalidateSize');
}

// --- 7) ASENKRON TIME YARISI + CACHE --------------------------------------
async function asenkronKontroller() {
  // Eski H40B Capabilities yanıtı daha sonra gelse bile yeni ECCC kaynağını
  // ezmemeli. Bu yarış gerçek ağ gecikmesinde sessizce yanlış harita üretirdi.
  {
    let cozumle;
    const bekleyen = new Promise(resolve => { cozumle = resolve; });
    const { ctx, sayaclar } = ortamKur({ precipMapLatestFrame: () => bekleyen });
    ctx.precipMapUpdateOverlay(H40B);
    ctx.precipMapUpdateOverlay(ECCC);
    cozumle('2026-08-29T09:40:00Z');
    await bekleyen;
    await Promise.resolve();
    kontrol('gecikmis H40B TIME sonucu yeni ECCC katmanini ezmemeli',
      String(ctx.precipMapState.overlayKimlik).includes('RADAR_1KM_RRAI') &&
      sayaclar.kurulan === 1 && sayaclar.kaldirilan === 0,
      `kimlik=${ctx.precipMapState.overlayKimlik} kurulan=${sayaclar.kurulan} kaldirilan=${sayaclar.kaldirilan}`);
  }

  // Aynı yarışta yeni karar "gözlem yok" ise eski H40B sonradan geri
  // gelmemeli; harita yalnız OSM zemini göstermeye devam etmeli.
  {
    let cozumle;
    const bekleyen = new Promise(resolve => { cozumle = resolve; });
    const { ctx, sayaclar } = ortamKur({ precipMapLatestFrame: () => bekleyen });
    ctx.precipMapUpdateOverlay(H40B);
    ctx.precipMapUpdateOverlay(null);
    cozumle('2026-08-29T09:40:00Z');
    await bekleyen;
    await Promise.resolve();
    kontrol('gecikmis H40B TIME sonucu gozlem-yok kararindan sonra katman eklememeli',
      ctx.precipMapState.overlay === null && sayaclar.kurulan === 0,
      `overlay=${!!ctx.precipMapState.overlay} kurulan=${sayaclar.kurulan}`);
  }

  // Aynı kaynak çözülmeyi beklerken mükerrer panel çizimleri tek katmanla
  // sonuçlanmalı; promise paylaşımı yeni flicker üretmemeli.
  {
    let cozumle;
    const bekleyen = new Promise(resolve => { cozumle = resolve; });
    const { ctx, sayaclar } = ortamKur({ precipMapLatestFrame: () => bekleyen });
    for (let i = 0; i < 5; i++) ctx.precipMapUpdateOverlay(H40B);
    cozumle('2026-08-29T09:40:00Z');
    await bekleyen;
    await Promise.resolve();
    kontrol('ayni bekleyen H40B kaynagi cozulunce tek kaplama kurulmali',
      sayaclar.kurulan === 1 && ctx.precipMapState.map._katmanlar.length === 1,
      `kurulan=${sayaclar.kurulan} katman=${ctx.precipMapState.map._katmanlar.length}`);
  }

  function frameOrtami(fetchImpl) {
    const ctx = {
      console: { warn() {} },
      fetch: fetchImpl,
      AbortController, setTimeout, clearTimeout,
      precipMapFrameCache: new Map()
    };
    vm.createContext(ctx);
    vm.runInContext(fonksiyonCikar('precipMapZamanAsimliGetir'), ctx);
    vm.runInContext(fonksiyonCikar('precipMapLayerTimeDefault'), ctx);
    vm.runInContext(fonksiyonCikar('precipMapLatestFrame'), ctx);
    return ctx;
  }

  const capabilities = [
    '<Layer><Name>onceki</Name><Dimension name="time" default="2026-08-29T09:50:00Z"/></Layer>',
    '<Layer><Name>h40b</Name><Dimension name="time" default="2026-08-29T09:40:00Z"/></Layer>'
  ].join('');
  {
    let fetchSayisi = 0;
    const ctx = frameOrtami(async () => {
      fetchSayisi++;
      return { ok: true, status: 200, text: async () => capabilities };
    });
    const ilk = await ctx.precipMapLatestFrame(H40B);
    const ikinci = await ctx.precipMapLatestFrame(H40B);
    kontrol('Capabilities hedef H40B TIME degerini kullanmali',
      ilk === '2026-08-29T09:40:00Z' && ikinci === ilk,
      `ilk=${ilk} ikinci=${ikinci}`);
    kontrol('basarili Capabilities sonucu 5 dk cachelenmeli',
      fetchSayisi === 1, `fetch=${fetchSayisi}`);
  }

  {
    let fetchSayisi = 0;
    const ctx = frameOrtami(async () => {
      fetchSayisi++;
      return { ok: false, status: 503, text: async () => '' };
    });
    const ilk = await ctx.precipMapLatestFrame(H40B);
    const ikinci = await ctx.precipMapLatestFrame(H40B);
    kontrol('Capabilities hatasinda fail-soft null donmeli',
      ilk === null && ikinci === null, `ilk=${ilk} ikinci=${ikinci}`);
    kontrol('basarisiz Capabilities sonucu da 5 dk cachelenmeli',
      fetchSayisi === 1, `fetch=${fetchSayisi}`);
  }
}

function bitir() {
  console.log('');
  if (bulgular.length) {
    console.log(`harita-kaplama-kararlilik: ${bulgular.length} BULGU / ${sayac} kontrol`);
    bulgular.slice(0, 15).forEach(b => console.log('  - ' + b));
    process.exit(1);
  }
  console.log(`harita-kaplama-kararlilik: PASS — ${sayac} kontrol, 0 bulgu`);
}

asenkronKontroller().then(bitir).catch(error => {
  console.error(error);
  process.exit(1);
});
