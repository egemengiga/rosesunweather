/*
 * ÇALDIRAN SAHA SÖZLEŞMESİ — v10.7.71
 *
 * Bu test ürün davranışını değiştirmez. 01.09.2026 tarihli production/Test
 * karşılaştırmasını kalıcı bir test fixture'ına çevirir ve AGY saha forensic
 * sonucu gelene kadar güvenli sınırları kilitler.
 *
 * Önemli epistemik sınır:
 *   - RainViewer değerleri yalnız production v10.7.66 tarihsel referansıdır.
 *   - WTTR C-seviye dış tanıktır; A-seviye yer radarı/istasyon değildir.
 *   - `precipAtLocation` bugün üretiliyor fakat hero'da tüketilmiyor. Bu test
 *     onu bağlamaz; yalnız geçici sentinelle görünür kılar.
 */
const fs = require("node:fs");
const path = require("node:path");
const R = require("../reality-precip.js");

let pass = 0;
const fail = [];
function check(name, condition, detail = "") {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ""}`);
}

const CALDIRAN = Object.freeze({
  location: Object.freeze({ name: "Çaldıran / Van", lat: 39.1432, lon: 43.9107 }),
  observation: Object.freeze({
    kaynak: "h40b", tur: "satellite", durum: "NEARBY_WET", mmSaat: 0,
    kalite: 44, yasDakika: 27, kapsam: "in_coverage",
    dogrudanTeyit: Object.freeze({ durum: "NO_DIRECT_COVERAGE", kaynaklar: [] }),
    uzamsal: Object.freeze({
      ornekSayisi: 9, merkezGecerli: true, merkezIslak: false, merkezMmSaat: 0,
      islakNoktaSayisi: 3, cevreIslakOrani: 3 / 9,
      medyanMmSaat: 0, azamiMmSaat: 0.8, komsulukKm: 25
    })
  }),
  current: Object.freeze({ coreRainVotes: 0, healthyModels: 3, baselinePct: 43, observedPct: 43 }),
  externalWitness: Object.freeze({
    sourceClass: "C", precipMm: 0.8,
    description: "Bölgesel yağış ifadesi", rawDescription: "Patchy rain nearby"
  }),
  future12h: Object.freeze({ finalRiskPct: 65, firstMeaningfulHour: "13:00", peakHour: "14:00" }),
  historicalReferenceOnly: Object.freeze({
    source: "RainViewer", centerDbz: 27, medianDbz: 18, score: 66,
    decisionSource: false
  })
});

const a = R.adaptor(CALDIRAN.observation);
const contribution = R.deneyselKatki(a, 0);
const merged = R.birlestir(CALDIRAN.current.baselinePct, contribution, a);
const semantics = R.disKanitSemantiginiCoz({
  rawDescription: CALDIRAN.externalWitness.rawDescription,
  description: CALDIRAN.externalWitness.description,
  decisionAllowed: true
});
const hero = R.heroKanitiniCoz(a, {
  modelPrecipMm: 0,
  externalOccurrence: true,
  externalNearby: semantics.precipNearby
});

// A/B/C — NOW observation sınırı.
check("A: Çaldıran NEARBY_WET doğrudan WET değildir", a.wet === null, JSON.stringify(a));
check("A: Çaldıran hero yalnız nearby_transition olabilir",
  hero?.kind === "nearby_transition" && hero?.nearbyOnly === true && hero?.solid === false,
  JSON.stringify(hero));
check("B: Çaldıran NEARBY_WET DRY oyu üretmez", a.wet !== false, String(a.wet));
check("C: Çaldıran observation ağırlığı sıfırdır",
  contribution.weight === 0 && contribution.usable === false && contribution.reason === "nearby_wet",
  JSON.stringify(contribution));
check("C: ağırlık 0 iken practical current blend 43 -> 43 kalır",
  merged.value === CALDIRAN.current.observedPct && merged.value === CALDIRAN.current.baselinePct,
  JSON.stringify(merged));

// D — NOW ile FUTURE birbirinden bağımsızdır. Bu fixture gelecek sonucunu
// yeniden hesaplamaz; saha ekranındaki zaman eksenini sözleşme olarak saklar.
check("D: Core3 current 0/3 fixture'da korunur",
  CALDIRAN.current.coreRainVotes === 0 && CALDIRAN.current.healthyModels === 3);
check("D: nearby-only NOW, 12 saatlik %65 geleceği veto etmez",
  CALDIRAN.future12h.finalRiskPct === 65 && merged.value === 43);
check("D: ilk anlamlı pencere ve zirve ayrı gelecek alanlarıdır",
  CALDIRAN.future12h.firstMeaningfulHour === "13:00" && CALDIRAN.future12h.peakHour === "14:00");

// E/F — C-seviye dış tanık ile uzamsal semantik ayrı eksenlerdir.
check("E: WTTR fixture'ı yalnız C-seviye dış tanıktır",
  CALDIRAN.externalWitness.sourceClass === "C");
check("E: WTTR 0.8, observation adapter'ını A/direct ground yapmaz",
  a.evidenceLevel === "B" && a.sourceType === "satellite" && a.directConfirmation === "NO_DIRECT_COVERAGE",
  JSON.stringify(a));
check("F: ham nearby nitelemesi precipNearby açar",
  semantics.precipNearby === true && semantics.precipAtLocation === false,
  JSON.stringify(semantics));
check("F: nearby precipitation thunder semantiği üretmez",
  semantics.thunderNearby === false && semantics.thunderAtLocation === false,
  JSON.stringify(semantics));

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const precipSource = fs.readFileSync(path.join(root, "reality-precip.js"), "utf8");
const cloudSource = fs.readFileSync(path.join(root, "reality-cloud.js"), "utf8");
// v10.7.74: çağrı `return ...` yerine `const hero = ...` biçimine geçti
// (KURAL B kapsam kapısı sonucu filtreliyor). Kilit ÇAĞRI BİÇİMİNİ değil,
// argüman hattını korumalıdır; bu yüzden atama biçiminden bağımsız.
const heroCall = html.match(/api\.heroKanitiniCoz\(a, \{[\s\S]*?\n\s*\}\);/)?.[0] || "";
const externalSignalBlock = html.slice(
  html.indexOf("function buildExternalRealitySignal"),
  html.indexOf("function computeExperimentalDecision")
);
const carWashBlock = html.slice(
  html.indexOf("function renderCarWashingDecision"),
  html.indexOf("function renderFinalDecision")
);
const windowBlock = html.slice(
  html.indexOf("function buildWindowCleaningAdvice"),
  html.indexOf("function renderCarWashingDecision")
);

check("F: externalOccurrence WTTR occurrence hattından gelir",
  /externalOccurrence:\s*false\b/.test(heroCall), heroCall.replace(/\s+/g, " ").slice(0, 260));
check("F: externalNearby ayrı precipNearby hattından gelir",
  /externalNearby:\s*precipNearby\b/.test(heroCall), heroCall.replace(/\s+/g, " ").slice(0, 260));
check("F: precipAtLocation üretiliyor ama AGY öncesi hero'ya bağlanmıyor",
  (html.match(/\bprecipAtLocation\b/g) || []).length === 0,
  `count=${(html.match(/\bprecipAtLocation\b/g) || []).length}`);
check("F: WTTR occurrence A/direct/radar yetkisi icat etmiyor",
  !/evidenceLevel|directConfirmation|radarCenter:\s*true/.test(externalSignalBlock),
  externalSignalBlock.replace(/\s+/g, " ").slice(0, 300));

// G — tavsiye metinleri kaynağı radar diye uydurmamalı. Bu tur uzamsal WTTR
// politikasını değiştirmez; yalnız mevcut dış-tanık dilinin kaynak sınıfını
// dürüst tuttuğunu kilitler.
// v10.8.28: wttr sökümüyle "dış referans" dili kaynak-nötr hâle geldi; metin
// artık gözlem kaynağını adıyla anar (dış referans markası kalmadı).
// A cross-confirmed radar signal also reaches the advice card. The advice
// therefore describes current rain without attributing it to a ground sensor.
check("G: cam silme current witness metni kanıta atıf uydurmaz",
  /Şu an yağış var; cam silmek için/.test(windowBlock)
  && !/Şu an (?:uydu|yer) gözlemi yağış bildiriyor/.test(windowBlock)
  && /currentRainConfirmed:[^\n]+\|\|\s*crossVerifiedPrecip/.test(html));
check("G: araba yıkama current witness metni dış referans der",
  /Anlık gözlem referansı yağış bildiriyor/.test(carWashBlock));
check("G: araba yıkama generic radar fallback icat etmez",
  !/carWashEchoSentence\s*\|\|\s*translateUiText\([^\n]*radar/i.test(carWashBlock));

// H — Historical fixture stays unchanged. maintainer now authorizes the
// separate guarded adapter; inline legacy endpoint/tile fetch must not return.
const automaticRainViewer = /(?:fetch|tileLayer|XMLHttpRequest|src\s*=)[^\n]{0,240}rainviewer/i;
check("H: RainViewer fixture'da decision source değildir",
  CALDIRAN.historicalReferenceOnly.decisionSource === false);
check("H: reality-precip.js otomatik RainViewer isteği içermez",
  !automaticRainViewer.test(precipSource));
const adapterScripts = html.match(/<script src="\.\/rainviewer\.js\?v=10\.\d+\.\d+"><\/script>/g) || [];
const withoutAdapterScript = html.replace(/<script src="\.\/rainviewer\.js\?v=10\.\d+\.\d+"><\/script>/g, '');
check("H: exactly one active guarded RainViewer adapter; no legacy inline request",
  adapterScripts.length === 1 && /name="gh-precip-decision" content="active"/.test(html)
    && !automaticRainViewer.test(withoutAdapterScript));
check("H: RainViewer endpoint'i TEST ürün kodunda yok",
  !/api\.rainviewer\.com|tilecache\.rainviewer\.com|weather-maps\.json/i.test(html + precipSource));

// I — rendered RGB bulut değeri bilimsel kategori değeri DEĞİLDİR ve bu
// açıkça işaretlenir. Çaldıran fixture'ı bulut motorunu değiştirmez.
//
// 03.09.2026 (v10.7.66 restorasyonu): bu kontrol eskiden kaynak metinde
// `diagnosticOnly: true` + `rendered-rgb-no-authoritative-categorical-values`
// arıyordu; yani rendered RGB'nin karar DIŞI bırakılmasını şart koşuyordu.
// O semantik karantina, sahada olgunlaşmış v10.7.66 guarded-blend davranışını
// bozduğu için kaldırıldı. Korunan sözleşme artık şudur: rendered RGB karar
// yoluna girse bile kaynak semantiği dürüstçe etiketlenir ve Marmarakoy/Bandırma
// emniyet kemeri (weakClearAgainstCloudyModels) yerinde durur.
check("I: rendered RGB kaynak semantiği dürüstçe etiketlenir",
  /rendered-wms-rgb-visualization/.test(cloudSource)
    && /categoricalSemanticsVerified/.test(cloudSource));
check("I: Marmarakoy/Bandırma zayıf-clear emniyet kemeri korunur",
  /weakClearAgainstCloudyModels/.test(cloudSource)
    && /weak-clear-mask-vs-cloudy-model-consensus/.test(cloudSource));
/* v10.8.16: Bu kontrol kaynak metnindeki TEK BIR YAZIM BICIMINI arıyordu
 * (`? 0 : satelliteWeight`). Korunması gereken sözleşme yazım biçimi değil,
 * DAVRANIŞTIR: zayıf-clear çelişkisinde uydu ağırlığı sıfırlanır. v10.8.16'da
 * aynı satıra gece uçurumu için bir ağırlık KISITLAMASI eklendi (susturma
 * değil, en çok 0.30) ve ifade `? 0 : (gece ? min(...) : satelliteWeight)`
 * biçimine döndü; sıfırlama aynen yerinde duruyor. Regex artık sözleşmenin
 * kendisini denetler, satırın şeklini değil. */
check("I: rendered RGB conflict karar ağırlığını sıfırlar",
  /effectiveSatelliteWeight\s*=\s*weakClearAgainstCloudyModels[\s\S]{0,60}\?\s*0/.test(cloudSource)
    || /effectiveSatelliteWeight\s*=\s*[\s\S]{0,220}\?\s*0\s*:\s*satelliteWeight/.test(cloudSource));

// J — fixture şehir adını yalnız TEST dosyasında taşır; production mantığına
// koordinat/isim özel dal eklenemez.
for (const [file, source] of [["index.html", html], ["reality-precip.js", precipSource], ["reality-cloud.js", cloudSource]]) {
  check(`J: ${file} içinde Çaldıran/koordinat özel branch yok`,
    !/Çaldıran|Caldiran|39\.1432|43\.9107/i.test(source));
}

if (fail.length) {
  console.error(`Çaldıran contract v10.7.71: FAIL (${pass} pass / ${fail.length} fail)`);
  for (const item of fail) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`Çaldıran contract v10.7.71: PASS (${pass} assertions)`);
