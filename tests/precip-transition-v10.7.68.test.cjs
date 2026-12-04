/* v10.7.68 RainViewer çıkışı + ağırlık normalizasyonu deterministik kapısı. */
const fs = require("fs");
const vm = require("vm");

const source = fs.readFileSync(require("path").join(__dirname, "..", "index.html"), "utf8");
let failures = [];
let checks = 0;

function check(label, condition, evidence = "") {
  checks++;
  if (!condition) failures.push(`${label}${evidence ? ` | ${evidence}` : ""}`);
}

function extractFunction(name) {
  const needle = `function ${name}(`;
  const start = source.indexOf(needle);
  if (start < 0) throw new Error(`${name} bulunamadı`);
  const brace = source.indexOf("{", start);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = brace; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`${name} kapanışı bulunamadı`);
}

const context = {
  isValidNumber: value => value !== null && value !== "" && Number.isFinite(Number(value)),
  calculateWttrRealityScore: reality => Number(reality?.score || 0),
  calculateRadarRealityScore: state => Number(state?.score || 0),
  safeTimeMs: value => value === null || value === undefined ? null : Number(value),
  wttrDecisionAllowed: reality => !reality?.health || reality.health.decisionEnabled === true,
  Date,
  Math
};
context.window = context;
vm.createContext(context);
vm.runInContext(extractFunction("calculatePracticalBlend"), context);

const blend = context.calculatePracticalBlend;
const now = Date.now();
const healthyDryWttr = { type: "none", score: 0, health: { decisionEnabled: true } };
const quarantinedWttr = { type: "none", score: 0, health: { decisionEnabled: false } };
const unavailableRadar = null;

check("Core %100, gözlem yok: Core tam otoritedir (%100)",
  blend(100, unavailableRadar, healthyDryWttr, now, { wttrScore: 0, radarScore: 0 }) === 100);
check("Core %80, gözlem yok: Core tam otoritedir (%80)",
  blend(80, unavailableRadar, healthyDryWttr, now, { wttrScore: 0, radarScore: 0 }) === 80);
check("Gözlem ve wttr kullanılamıyorsa Core %100 ağırlık almalı",
  blend(83, unavailableRadar, quarantinedWttr, now, { wttrScore: 0, radarScore: 0 }) === 83);
check("90 dakika sonrası uydu gözlemilar zaten karar vermemeli",
  blend(67, unavailableRadar, healthyDryWttr, now + 2 * 3600000, { wttrScore: 100, radarScore: 100 }) === 67);

const getWeather = extractFunction("getWeather");
const renderWeatherUI = extractFunction("renderWeatherUI");
const onLoad = source.slice(source.indexOf('window.addEventListener("load"'), source.indexOf('window.addEventListener("load"') + 1800);

check("RainViewer metadata endpoint'i üretim HTML'inde bulunmamalı",
  !source.includes("api.rainviewer.com") && !source.includes("weather-maps.json"));
check("RainViewer tile/Canvas/dBZ çözümleyicisi üretim HTML'inde bulunmamalı",
  !source.includes("analyzeRainViewerTile")
    && !source.includes("RAINVIEWER_DBZ_RGB")
    && !source.includes("initRainViewerLeafletMap")
    && !source.includes("getCurrentRadarStateForCoord"));
// v10.7.68 sozlesme guncellemesi: Leaflet KALDIRILMADI, RainViewer tile
// katmanindan AYRILDI. Harita bilincli olarak geri getirildi; zemin OSM,
// kaplama ise kartla ayni kaynaktan (H40B / ECCC WMS) gelir. Bu yuzden
// "Leaflet bulunmamali" kontrolu, "Leaflet var ama RainViewer tile'i yok"
// kontroluyle degistirildi. Test gevsetilmedi: RainViewer yasagi aynen duruyor,
// uzerine harita katmanlarinin dogrulugu eklendi.
check("Leaflet kendi haritamiz icin kullanilmali", source.includes("unpkg.com/leaflet"));
// GERCEK lazy-load: Leaflet CSS ve JS ilk sayfa yuklemesinde ISTENMEZ.
// Onceki turda harita ornegi lazy'ydi ama CSS/JS statik etiketle geliyordu.
check("Leaflet STATIK script etiketiyle yuklenmemeli",
  !/<script[^>]+src=["']https:\/\/unpkg\.com\/leaflet[^>]*>/.test(source));
check("Leaflet STATIK stylesheet etiketiyle yuklenmemeli",
  !/<link[^>]+href=["']https:\/\/unpkg\.com\/leaflet[^>]*>/.test(source));
check("loadLeaflet tek promise ile mukerrer yuklemeyi engellemeli",
  source.includes("function loadLeaflet()") && source.includes("leafletYuklemePromise"));
check("harita acilisi loadLeaflet uzerinden gitmeli",
  /loadLeaflet\(\)[\s\S]{0,200}initPrecipMap\(/.test(source));
check("Harita zemini OpenStreetMap olmali", source.includes("tile.openstreetmap.org"));
check("RainViewer tile sablonu HICBIR yerde olmamali",
  !/\$\{rvState\.host\}|tilecache\.rainviewer|\/256\/\{z\}\/\{x\}\/\{y\}\/2\//.test(source));
check("H40B kaplamasi EUMETSAT WMS uzerinden tanimlanmali",
  source.includes("view.eumetsat.int/geoserver/mtg_fd/wms") && source.includes("mtg_fd:h40b"));
check("ECCC kaplamasi GeoMet WMS uzerinden tanimlanmali",
  source.includes("geo.weather.gc.ca/geomet") && source.includes("RADAR_1KM_RRAI"));
// v10.8.02 changed the map contract: visual-only coverage remains available
// even when the decision falls back to a model. Keep authority separate.
vm.runInContext(extractFunction("precipOverlayTanimi"), context);
const visualOnly = { gorselOnly: true };
context.gorselKatmanTanimi = () => visualOnly;
check("Model yedegi yalniz gorsel harita yolunu kullanmali",
  context.precipOverlayTanimi({ modelYedegi: true }, 40, 28) === visualOnly);
check("Harita lazy init olmali (ilk yuklemede kurulmamali)",
  source.includes("function ensurePrecipMap()") && !/window\.addEventListener\("load"[\s\S]{0,1800}ensurePrecipMap\(\)/.test(source));
check("Konum degisince eski harita ornegi temizlenmeli",
  source.includes("function removePrecipMap()") && source.includes("precipMapState.coordKey"));
// v10.7.68 — Posof (28.08.2026): wttr "Thundery outbreaks in NEARBY" derken
// regex yalniz "thundery"yi goruyor, "nearby" nitelemesi dusuyordu ve sinyal
// "Su An" basligina konumda oluyormus gibi tasiniyordu. Nitelemenin ayri
// tutuldugunu kilitler.
check("wttr nitelemesi uretim kodundan tamamen arindirilmis olmali",
  !source.includes("wttrThunderNearbyOnly"));
check("yalniz-yakin-cevre sinyali icin ayri hero metni olmali",
  source.includes("Yakın Çevrede Gök Gürültüsü / Şimşek İhtimali"));
check("yakin-cevre dali model konumda thunder gosterirken DEVREYE GIRMEMELI",
  source.includes('if (baglam.modelThunder === true) return { kind: "MODEL_RISK"')
    || require("../reality-precip.js").thunderKanitiniCoz({ modelThunder: true, externalThunder: true, externalNearby: true }).kind === "MODEL_RISK");
check("yakin-cevre metni EN ve DE sozlukte olmali",
  /"Yakın Çevrede Gök Gürültüsü \/ Şimşek İhtimali": "[^"]*nearby[^"]*"/i.test(source)
    && /"Yakın Çevrede Gök Gürültüsü \/ Şimşek İhtimali": "[^"]*Umgebung[^"]*"/i.test(source));

// v10.7.68 — ZAMAN EKSENI VE EPISTEMIK SEVIYE (Amasra 28.08.2026).
// nearestHourlyIndex() XX:31 sonrasi BIR SONRAKI saati secer; o degerin
// "su an" diye sunulmasi kullaniciya gelecekteki model yagisini anlik
// gerceklik gibi anlatir. Amasra'da 14:00 dilimindeki 2.6 mm "Su an Core 3
// anlik yagis sinyali" diye cikmisti.
check("model slot zamani karar baglaminda tasinmali",
  source.includes("currentSlotTime") && source.includes("currentSlotIsFuture"));
check("slot gelecekte mi hesabi saat basina gore yapilmali",
  source.includes("function modelSlotGelecekte") && source.includes("setMinutes(0, 0, 0)"));
check("model yagisi zaman eksenine gore ifade edilmeli",
  source.includes("function modelPrecipIfadesi"));
check("'Su an Core 3 ANLIK yagis sinyali' ifadesi UretimDE KULLANILMAMALI",
  !/currentLead = .{0,80}Şu an Core 3 anlık yağış sinyali/.test(source));
// Uzak kaynak tek basina "teyit/confirmed/verified" statusune yukselmez.
check("dis kaynak 'anlik teyit' diye adlandirilmamali",
  !source.includes("Dış anlık teyit") && !source.includes("real-time confirmation"));
check("anlik yagis sinyali varken 'baslama saati' yerine model penceresi denmeli",
  source.includes("Model tabanlı belirgin yağış penceresi:") && /suAndaYagisSinyali/.test(source));
// Harita viewport regresyonu: baslangic zoom'u 7'ye dusurulmustu. v10.8.25: varsayilan 10,
// yakin yagista (NEARBY_WET) ~60 km piksellerini kadraja almak icin z8 acilir, fitBounds ile ezilmez.
check("harita zoom'u veriye bagli olmali (varsayilan 10, yakin cevre 8)",
  /const PRECIP_MAP_ZOOM = 10;/.test(source) &&
  /const PRECIP_MAP_NEARBY_ZOOM = 8;/.test(source) &&
  source.includes("precipMapAcilisZoom") &&
  source.includes("setView([latNum, lonNum], acilisZoom)"));
// Yorumda "fitBounds kullanilmiyor" yazdigimiz icin duz metin aramasi
// yaniltici olur; GERCEK cagriyi ariyoruz.
// Zoom-out regresyonu: sarmal acikken WMS BBOX'i +-180'i asiyor ve sunucu
// 404 donuyordu (olculdu). Zemin ve kaplama AYNI sarmal davranisini paylasmali.
check("zemin ve kaplama noWrap kullanmali",
  (source.match(/noWrap:\s*true/g) || []).length >= 2);
// v10.7.71: kaplama siniri artik SAGLAYICIYA GORE daralabiliyor. Gerekce
// olculdu: DWD GeoServer Almanya kapsamasi disinda tRNS'siz (saydamligi olmayan)
// OPAK karo donduruyor (Paris z9, 1784 B); dunya clamp'i ile birakilirsa kaplama
// harita zeminini orterdi. Sozlesme ZAYIFLAMADI, tam tersi daraldi:
//   · zemin -> her zaman dunya clamp'i
//   · kaplama -> saglayici siniri varsa o, YOKSA dunya clamp'ine duser
// Yani kaplama HER KOSULDA bir sinira baglidir; zoom-out'ta +-180 asan BBOX
// uretilemez (bu kontrolun asil korudugu 404 regresyonu).
check("zemin dunya sinirina baglanmali",
  (source.match(/bounds:\s*\[\[-85, -180\], \[85, 180\]\]/g) || []).length >= 1);
check("kaplama her kosulda bir sinira bagli olmali (saglayici siniri veya dunya clamp'i)",
  /bounds:\s*Array\.isArray\(tanim\.sinir\)\s*\?\s*tanim\.sinir\s*:\s*\[\[-85, -180\], \[85, 180\]\]/.test(source));

check("kaplama viewport'u fitBounds ile EZMEMELI", !/\.fitBounds\s*\(/.test(source));

// v10.7.68 — EPISTEMIK VE ZAMAN DILI (Amasra yan-yana saha turu).
// Uzak kaynak "teyit" degil "referans"tir; model ciktisi "su an" degil
// "mevcut model saati"dir; model tabanli gok gurultusu YER GERCEGI gibi
// hero'ya tasinamaz (yildirim gozlemi yok, yalniz manuel baglanti var).
// v10.7.68 — Codex denetimi (0873919): onceki statik grep YETERSIZDI.
// Yalniz kucuk harfli "Dış teyit" ariyordu ve kullaniciya GORUNEN
// "Yağış Sinyali • Dış Teyit Güveni" ifadesini kacirdi; ben de "teyit ailesi 0"
// diye yanlis raporladim. Artik statik arama BUYUK/KUCUK HARF DUYARSIZ ve
// ayrica formatWttrSignalSubtitle() ciktisi UC DILDE dogrudan calistirilir.
check("uretim kodunda kullaniciya gorunen 'teyit' ailesi kalmamali",
  !/(dış|Dış)\s*[Tt]eyit|teyitli;|anlık teyitsiz|[Tt]eyit Güveni/.test(source));
check("EN/DE'de 'confirmation'/'Bestätigung' kullanici metni kalmamali",
  !/External-confirmation|externe Bestätigung|externen Bestätigung|Echtzeit-Bestätigung/.test(source));
check("'saha verisi' ground-truth cagrisimi kalmamali",
  !source.includes("saha verisiyle"));
check("model ciktisi 'su an' degil 'mevcut model saati' diye anlatilmali",
  source.includes("Mevcut model saatinde") && !/Şu anda \$\{model\.rainVotes\}/.test(source));
check("model tabanli gok gurultusu ayri hero metni kullanmali",
  source.includes("Yağış / Yerel Sağanak Sinyali") && /thunderYalnizModel/.test(source));
check("gok gurultusu yalniz-model dali wttr destegi varken DEVREYE GIRMEMELI",
  /modelThunderRisk && !thunderExactAtLocation/.test(source));

check("H40B arayuzde radar/dBZ diye adlandirilmamali",
  /EUMETSAT H-SAF H40B · Uydu yağış tahmini/.test(source)
    && !/H40B[^"']{0,40}[Rr]adar/.test(source));
check("getWeather RainViewer yenilemesi çağırmamalı", !getWeather.includes("refreshRainViewerRadar("));
check("ana yükleme radar tazelik denetleyicisini başlatmamalı", !onLoad.includes("setupRadarFreshnessController("));
check("render RainViewer panelini çağırmamalı", !renderWeatherUI.includes("renderRainViewerPanel("));
check("yeni yağış paneli render zincirinde olmalı", renderWeatherUI.includes("renderPrecipObservationPanel("));
// Surumden BAGIMSIZ: surum tutarliligini pre-commit kapisi denetler; burada
// sabit surum yazmak her yukseltmede yanlis kirilma uretiyordu (v10.7.69).
check("yeni sağlayıcı modülü PWA sayfasında yüklenmeli", /\.\/reality-precip\.js\?v=[\d.]+/.test(source));
// Kullanici karari (28.08.2026): RainViewer bagimliligi tamamen kaldirilsin.
// Dis baglanti izinliydi, fakat proje bagimsiz gozlem altyapisina gectigi icin
// uretim kodunda hicbir RainViewer URL'si birakilmadi.
check("Uretim kodunda hicbir RainViewer URL'si kalmamali",
  !/https:\/\/(www\.)?(api\.)?rainviewer\.com/.test(source));

if (failures.length) {
  console.error(`precip-transition: ${failures.length} BULGU / ${checks} kontrol`);
  failures.forEach(item => console.error(`  - ${item}`));
  process.exit(1);
}
console.log(`precip-transition: PASS — ${checks} kontrol, 0 bulgu`);
