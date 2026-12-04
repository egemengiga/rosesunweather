// v10.7.65 — radar haritasi taban katmani sozlesmesi (CARTO -> resmi OSM raster)
// ---------------------------------------------------------------------------
// CARTO dark_all tile'lari uretilen PNG'nin ICINE "API KEY REQUIRED" filigrani
// basmaya basladi (istek HTTP 200 donuyor, bu yuzden ag katmaninda gorunmuyor).
// Taban harita resmi OSM raster'a tasindi. Bu kapi, tasimanin uc klasik hatasini
// ve daha onemlisi "yalniz basemap degisecek" sinirini kilitler:
//
//   1. {s} subdomain kalintisi  -> OSM tek host istiyor
//   2. {r} retina kalintisi     -> OSM'de @2x ucu YOK, birakilirsa 404
//   3. attribution eksikligi    -> OSM politikasinin zorunlu sarti
//   4. RainViewer zincirine dokunulmasi -> radar/karar motoru kaymasi
//
// Kullanim: node tests/basemap-osm-v10.7.65.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const indexPath = process.env.GH_INDEX_HTML_PATH || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const swPath = path.join(__dirname, '..', 'service-worker.js');
const sw = fs.readFileSync(swPath, 'utf8');

// --- 1) CARTO aktif koddan tamamen cikti ------------------------------------
// NOT: yalniz calisan kod denetlenir. CHANGELOG/rapor gibi tarihsel belgelerde
// CARTO gecmesi normaldir ve temizlenmemelidir.
assert.equal(/basemaps\.cartocdn\.com/.test(html), false,
  'aktif kodda CARTO tile host hala var');
assert.equal(/cartocdn/.test(sw), false,
  'service-worker.js icinde CARTO referansi var');

// --- 2) Resmi OSM ucu, tek host, retina uzantisi yok -------------------------
const osmUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/* v10.8.21: TIRNAK TURU SOZLESMEYE DAHIL DEGIL. Test tek tirnak bekliyordu,
 * urun cift tirnak kullaniyor; bu bicimsel fark yuzunden test cokuyor ve
 * ASIL sozlesme (resmi OSM raster ucu, subdomain/retina kalintisi yok,
 * attribution var) hic denetlenmiyordu. Urun DOGRUYDU. */
assert.ok(
  html.includes("L.tileLayer('" + osmUrl + "'") || html.includes('L.tileLayer("' + osmUrl + '"'),
  'resmi OSM raster ucu birebir bu bicimde kullanilmali: ' + osmUrl);

/* v10.8.21 — BLOK CIPASI ONARILDI (ucuncu kez ayni tuzak).
 *
 * Bitis cipasi `const radarUrl =` idi; o satir RainViewer cikisinda (v10.7.68)
 * URUNDEN SILINDI. indexOf -1 donunce html.slice(bas, -1) calisti ve dilim
 * birkac yuz karakter yerine 610.463 KARAKTER oldu — yani test, basemap blogu
 * yerine dosyanin yarisini denetliyordu. Bu yuzden asagidaki opacity kontrolu
 * baska yerdeki mesru bir opacity ye takiliyor, urun DOGRU oldugu halde
 * kirmizi yaniyordu.
 *
 * Artik blok kendi kapanisiyla sinirlaniyor ve dilimin makul boyutta oldugu
 * AYRICA dogrulaniyor: sessiz -1 bir daha gecmesin.
 */
const basemapBas = Math.max(
  html.indexOf("L.tileLayer('https://tile.openstreetmap.org"),
  html.indexOf('L.tileLayer("https://tile.openstreetmap.org')
);
assert.ok(basemapBas > 0, 'basemap L.tileLayer cagrisi bulunamadi');
const basemapSon = html.indexOf('.addTo(map)', basemapBas);
assert.ok(basemapSon > basemapBas, 'basemap blogunun kapanisi bulunamadi');
const basemapBlok = html.slice(basemapBas, basemapSon);
assert.ok(basemapBlok.length > 50 && basemapBlok.length < 1200,
  'basemap blogu beklenen boyutta degil (' + basemapBlok.length + ' karakter) — cipa kaymis olabilir');
assert.equal(/\{s\}/.test(basemapBlok), false, 'basemap URL\'inde {s} subdomain kalintisi var');
assert.equal(/\{r\}/.test(basemapBlok), false, 'basemap URL\'inde {r} retina kalintisi var (OSM 404 doner)');
assert.equal(/@2x/.test(basemapBlok), false, 'basemap URL\'inde @2x retina ucu var (OSM desteklemez)');

// --- 3) Attribution gorunur ve baglantili -----------------------------------
assert.ok(basemapBlok.includes('https://www.openstreetmap.org/copyright'),
  'OSM attribution baglantisi eksik');
assert.ok(/OpenStreetMap contributors/.test(basemapBlok),
  'OSM attribution metni eksik');

// --- 4) Zemin bu turda karartilmadi -----------------------------------------
// Basemap ile RainViewer ayni Leaflet tilePane'inde durdugu icin pane/global
// filtre radar paletini de bozar. Karartma bilincli olarak ertelendi; bu kilit,
// ilerideki bir turda sessizce eklenmesini engeller.
assert.equal(/opacity/.test(basemapBlok), false,
  'basemap katmanina opacity eklenmis — bu tur icin kapsam disi');
assert.equal(/filter\s*:/.test(basemapBlok), false,
  'basemap katmanina CSS filter eklenmis — radar paletini bozma riski');
assert.equal(/leaflet-tile-pane\s*\{/.test(html), false,
  'global .leaflet-tile-pane filtresi tanimlanmis — RainViewer renklerini de etkiler');

/* v10.8.21: 5. ve 6. bolumler (RainViewer gorsel katmani ve RAINVIEWER_*
 * sabitleri) KALDIRILDI. RainViewer urunden v10.7.68 ile KALICI olarak cikti
 * (AGENTS.md: asla canliya cikarilmayacak); o assertion lar artik var olmayan
 * bir seyi siniyordu ve bu testin CANLI sozlesmelerini (resmi OSM ucu,
 * subdomain/retina kalintisi yok, attribution var, service worker dis kaynak
 * tile cache lemiyor) gorunmez kiliyordu. */
// --- 7) Service worker dis kaynak tile cache'lemiyor ------------------------
// OSM politikasi prefetch/bulk/offline tile saklamayi yasaklar.
assert.ok(/url\.origin\s*!==\s*self\.location\.origin\)\s*return;/.test(sw),
  'service worker dis kaynakli istekleri disarida birakan koruma kaybolmus');
assert.equal(/tile\.openstreetmap\.org/.test(sw), false,
  'OSM tile host service worker icine girmis — precache/offline yasagi ihlali');

console.log('v10.7.65 basemap OSM sozlesmesi: PASS (CARTO cikti, {s}/{r} yok, attribution var, SW dis kaynak temiz)');
