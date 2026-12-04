// tests/mevsimsel-tema.test.cjs
// Gerçek Hava Durumu — Mevsimsel ve Takvimsel Tema Sözleşmesi & Olasılık Matrisi
// ----------------------------------------------------------------------------
// Bu test mevsimsel tema sisteminin statik DOM yapısını, CSS yalıtımını,
// 12 ay × 2 yarımküre otomatik mevsim hesaplama matrisini, enlem girdi
// olasılıklarını (sayı, dize, sınır değerler, fallback'ler), kart ışığı korumasını
// ve i18n çevirilerini kilitler.
//
// Kullanım:
//   node tests/mevsimsel-tema.test.cjs
//   GH_INDEX_HTML_PATH=/tmp/staged-index.html node tests/mevsimsel-tema.test.cjs

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const indexPath = process.env.GH_INDEX_HTML_PATH || path.join(__dirname, "..", "index.html");
const html = fs.readFileSync(indexPath, "utf8");

let passedAssertions = 0;
function ok(val, msg) {
  assert.ok(val, msg);
  passedAssertions++;
}
function equal(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  passedAssertions++;
}

console.log("=== MEVSİMSEL TEMA SÖZLEŞMESİ VE TÜM OLASILIKLAR MATRİSİ ===");

// ----------------------------------------------------------------------------
// 1. STATİK DOM VE KABUK DÜZENİ
// ----------------------------------------------------------------------------
ok(html.includes('id="ghThemeDropdownWrapper"'), "Tema sarmalayıcı elemanı (#ghThemeDropdownWrapper) bulunmalı");
ok(html.includes('id="ghThemeButton"'), "Tema açma butonu (#ghThemeButton) bulunmalı");
ok(html.includes('id="ghThemeCurrentIcon"'), "Aktif tema ikon alanı (#ghThemeCurrentIcon) bulunmalı");
ok(html.includes('id="ghThemeDropdown"'), "Tema açılır menüsü (#ghThemeDropdown) bulunmalı");
ok(html.includes('id="ghThemeBackground"'), "Zemin ışıltı katmanı (#ghThemeBackground) bulunmalı");

// Buton sırası: Mobilde üst çubuk sıkışmasını önlemek için tema butonu KONUM butonunun SOLUNDA yer alır.
const themeBtnPos = html.indexOf('id="ghThemeDropdownWrapper"');
const locationBtnPos = html.indexOf('id="locationBtn"');
ok(themeBtnPos > 0 && locationBtnPos > themeBtnPos, "Tema butonu konum butonunun solunda olmalı");

// Menü seçenekleri: auto, autumn, winter, spring, summer, default
for (const choice of ["auto", "autumn", "winter", "spring", "summer", "default"]) {
  ok(html.includes(`data-theme-choice="${choice}"`), `data-theme-choice="${choice}" seçeneği menüde bulunmalı`);
  ok(html.includes(`data-theme-check="${choice}"`), `data-theme-check="${choice}" onay işareti menüde bulunmalı`);
}

// ----------------------------------------------------------------------------
// 2. ANTİ-FOUC VE CSS İZOLASYON SÖZLEŞMESİ
// ----------------------------------------------------------------------------
const headEnd = html.indexOf("</head>");
const antiFoucPos = html.indexOf("Mevsimsel Tema Anti-FOUC");
ok(antiFoucPos > 0 && antiFoucPos < headEnd, "Anti-FOUC scripti <head> etiketi içinde yer almalı");

ok(html.includes("#ghThemeBackground") && html.includes("transform: translateZ(0)"),
  "Zemin parıltısı GPU kompozit katmanında (transform: translateZ(0)) olmalı");

for (const t of ["autumn", "winter", "spring", "summer", "default"]) {
  ok(html.includes(`html[data-theme="${t}"]`), `html[data-theme="${t}"] CSS kuralı tanımlı olmalı`);
}

// METEOROLOJİK İZOLASYON:
// Tema seçicileri ASLA metric-tone veya metric-rgb değerlerine müdahale etmemeli
/* v10.8.19: kapanis etiketi uygulamanin kendi <style> blogunun BASINDAN
 * itibaren aranir. Eskiden fromIndex yoktu; belgedeki ilk `</style>` ile
 * eslesiyordu ve v10.8.19'da gomulu ikon blogu one gectigi icin baslangic >
 * bitis oldu. `substring` bu durumda argumanlari SESSIZCE takas eder — yani
 * test kirmizi bile yanmaz, YANLIS BLOGU denetlerdi. Meteorolojik izolasyon
 * kontrolu boylece sessizce korlesirdi. */
const styleBasi = html.indexOf("<style>");
assert.ok(styleBasi !== -1, "uygulamanin kendi <style> blogu bulunamadi");
const styleBlock = html.substring(styleBasi, html.indexOf("</style>", styleBasi));
assert.ok(styleBlock.includes("metric-tone") || styleBlock.length > 5000,
  "uygulama <style> blogu cikarilamadi (yanlis veya bos dilim)");
assert.doesNotMatch(styleBlock, /html\[data-theme="[^"]+"\]\s+\[data-metric-card\]/,
  "Tema CSS seçicileri [data-metric-card] elemanlarını hedef alamaz (meteorolojik yalıtım)");
assert.doesNotMatch(styleBlock, /html\[data-theme="[^"]+"\]\s+\.metric-tone/,
  "Tema CSS seçicileri .metric-tone sınıflarını hedef alamaz (meteorolojik yalıtım)");

// YENİLEME IŞIKLARI KORUMASI:
// Tema kart gölgeleri ASLA !important bildirmemeli; aksi halde yenileme/bitiş çerçevesini ezer (v10.8.98: durağan)
assert.doesNotMatch(styleBlock, /#appCardStack\s*>\s*section[^{]*\{[^}]*box-shadow:[^}]*!important/,
  "Tema kart gölgesi !important içeremez (veri yenilenme ve analiz tamamlandı ışıklarını ezer)");
ok(html.includes('#appCardStack.gh-yenilendi > *') && /#appCardStack\.gh-yenilendi > \*[^{]*\{[^}]*!important/.test(html),
  "gh-yenilendi yeşil bitiş ışığı !important ile temayı geçebilmeli");
passedAssertions += 4;

// ----------------------------------------------------------------------------
// 3. YARIMKÜRE DUYARLI MEVSİM HESAPLAMA MOTORU (VM TESTİ)
// ----------------------------------------------------------------------------
const themeCodeStart = html.indexOf("const THEME_STORAGE_KEY");
const themeCodeEnd = html.indexOf("function ghYenilemeTusuKur");
ok(themeCodeStart > 0 && themeCodeEnd > themeCodeStart, "Tema yönetici JS kodu bulunmalı");

const scriptToRun = html.substring(themeCodeStart, themeCodeEnd);
const storageMap = new Map();
const ctx = {
  localStorage: {
    getItem: k => storageMap.get(k) || null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: k => storageMap.delete(k)
  },
  document: {
    documentElement: {
      setAttribute: (k, v) => { ctx.__attrs[k] = v; },
      getAttribute: (k) => ctx.__attrs[k] || null
    },
    querySelector: (sel) => {
      if (sel === 'meta[name="theme-color"]') {
        return { setAttribute: (k, v) => { ctx.__metaThemeColor = v; } };
      }
      return null;
    },
    querySelectorAll: () => [],
    getElementById: () => ({
      textContent: "",
      classList: { contains: () => false, add: () => {}, remove: () => {} },
      setAttribute: () => {},
      getAttribute: () => null
    }),
    addEventListener: () => {}
  },
  window: { addEventListener: () => {} },
  translateUiText: (t) => t,
  console,
  __attrs: {},
  __metaThemeColor: null
};

vm.createContext(ctx);
vm.runInContext(scriptToRun, ctx);

const { determineSeason, getThemePreference, resolveActiveVisualTheme } = ctx;
ok(typeof determineSeason === "function", "determineSeason fonksiyonu bulunmalı");
ok(typeof resolveActiveVisualTheme === "function", "resolveActiveVisualTheme fonksiyonu bulunmalı");

// ----------------------------------------------------------------------------
// 4. TÜM AY VE YARIMKÜRE OLASILIK MATRİSİ (12 AY × 2 YARIMKÜRE = 24 KONTROL)
// ----------------------------------------------------------------------------
const kuzeyBeklenen = {
  0: "winter", 1: "winter", 2: "spring", 3: "spring", 4: "spring",
  5: "summer", 6: "summer", 7: "summer", 8: "autumn", 9: "autumn",
  10: "autumn", 11: "winter"
};

const guneyBeklenen = {
  0: "summer", 1: "summer", 2: "autumn", 3: "autumn", 4: "autumn",
  5: "winter", 6: "winter", 7: "winter", 8: "spring", 9: "spring",
  10: "spring", 11: "summer"
};

const ayAdlari = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
];

// Kuzey testleri (sayı enlem 40.35)
for (let ay = 0; ay < 12; ay++) {
  equal(determineSeason(ay, 40.35), kuzeyBeklenen[ay],
    `Kuzey: ${ayAdlari[ay]} ayı (ay indeksi ${ay}) '${kuzeyBeklenen[ay]}' olmalı`);
}

// Güney testleri (sayı enlem -33.86)
for (let ay = 0; ay < 12; ay++) {
  equal(determineSeason(ay, -33.86), guneyBeklenen[ay],
    `Güney: ${ayAdlari[ay]} ayı (ay indeksi ${ay}) '${guneyBeklenen[ay]}' olmalı`);
}

// ----------------------------------------------------------------------------
// 5. ENLEM GİRDİ FORMATLARI VE SINIR DEĞER OLASILIKLARI
// ----------------------------------------------------------------------------
// Ekvator (0.0): Kuzey kabul edilir
equal(determineSeason(8, 0.0), "autumn", "Ekvator (0.0): Eylül sonbahar olmalı");
equal(determineSeason(8, -0.0001), "spring", "Ekvatorun hemen güneyi (-0.0001): Eylül ilkbahar olmalı");
equal(determineSeason(8, 0.0001), "autumn", "Ekvatorun hemen kuzeyi (0.0001): Eylül sonbahar olmalı");

// Kutuplar: 90 ve -90
equal(determineSeason(6, 90.0), "summer", "Kuzey Kutbu (90.0): Temmuz yaz olmalı");
equal(determineSeason(6, -90.0), "winter", "Güney Kutbu (-90.0): Temmuz kış olmalı");

// Dize (string) enlemler — Nominatim / OpenMeteo ve URL parametresi olasılıkları
equal(determineSeason(8, "40.3522"), "autumn", "Dize pozitif enlem '40.3522' doğru parse edilmeli");
equal(determineSeason(8, "-33.8688"), "spring", "Dize negatif enlem '-33.8688' doğru parse edilmeli");
equal(determineSeason(8, "  -37.8136  "), "spring", "Boşluklu dize enlem '  -37.8136  ' doğru parse edilmeli");
equal(determineSeason(8, "+41.0082"), "autumn", "Artı işaretli dize '+41.0082' doğru parse edilmeli");

// Geçersiz / Eksik enlem olasılıkları (Fallback: Kuzey kabul edilmeli)
const gecersizEnlemler = [null, undefined, NaN, false, "", "   ", "invalid"];
for (const invalid of gecersizEnlemler) {
  equal(determineSeason(8, invalid), "autumn",
    `Geçersiz enlem (${JSON.stringify(invalid)}) verildiğinde güvenli varsayılan Kuzey sonbahar olmalı`);
}

// Popüler dünya şehirleri doğrulaması (Eylül ayı)
const sehirOlasiliklari = [
  ["İstanbul", 41.01, "autumn"],
  ["Londra", "51.5074", "autumn"],
  ["New York", 40.7128, "autumn"],
  ["Tokyo", "35.6762", "autumn"],
  ["Paris", 48.8566, "autumn"],
  ["Sidney", "-33.8688", "spring"],
  ["Melbourne", -37.8136, "spring"],
  ["Auckland", "-36.8485", "spring"],
  ["Queenstown", -45.0312, "spring"],
  ["Cape Town", "-33.9249", "spring"],
  ["Johannesburg", -26.2041, "spring"],
  ["Buenos Aires", "-34.6037", "spring"],
  ["Santiago", "-33.4489", "spring"]
];

for (const [sehir, lat, beklenen] of sehirOlasiliklari) {
  equal(determineSeason(8, lat), beklenen,
    `${sehir} (lat=${lat}) için Eylül mevsimi '${beklenen}' olmalı`);
}

// ----------------------------------------------------------------------------
// 6. KULLANICI TERCİHİ VE MANUEL/OTOMATİK ÇÖZÜMLEME OLASILIKLARI
// ----------------------------------------------------------------------------
equal(getThemePreference(), "auto", "Varsayılan kullanıcı tercihi 'auto' olmalı");

// Manuel tercihler her koşulda (Kuzey, Güney, Ekvator) kendi temasını dönmeli
for (const manual of ["autumn", "winter", "spring", "summer", "default"]) {
  equal(resolveActiveVisualTheme(manual, 41.0), manual, `Kuzeyde manuel '${manual}' seçimi '${manual}' kalmalı`);
  equal(resolveActiveVisualTheme(manual, -33.8), manual, `Güneyde manuel '${manual}' seçimi '${manual}' kalmalı`);
  equal(resolveActiveVisualTheme(manual, 0.0), manual, `Ekvatorda manuel '${manual}' seçimi '${manual}' kalmalı`);
}

// Otomatik mod çözümlemesi
const autoNorth = resolveActiveVisualTheme("auto", 41.0);
ok(["autumn", "winter", "spring", "summer"].includes(autoNorth), "Otomatik Kuzey geçerli bir mevsim dönmeli");
const autoSouth = resolveActiveVisualTheme("auto", -33.8);
ok(["autumn", "winter", "spring", "summer"].includes(autoSouth), "Otomatik Güney geçerli bir mevsim dönmeli");

// ----------------------------------------------------------------------------
// 7. ÇOK DİLLİ (TR / EN / DE) SÖZLÜK VE SIZINTISIZLIK SÖZLEŞMESİ
// ----------------------------------------------------------------------------
const trKeys = [
  "Mevsim Teması", "Tema", "Otomatik", "Sonbahar", "Kış", "İlkbahar", "Yaz", "Varsayılan", "Klasik"
];
const translationStart = html.indexOf("const SUPPORTED_LANGUAGES");
const translationEnd = html.indexOf("const originalTextByNode");
const i18nCtx = {
  localStorage: { getItem: () => null, setItem: () => {} },
  navigator: { language: "en" },
  Intl,
  console
};
vm.createContext(i18nCtx);
vm.runInContext(
  html.slice(translationStart, translationEnd) +
    "\n;globalThis.__i18nTest = { UI_EXACT, translateUiText };",
  i18nCtx
);
const { UI_EXACT } = i18nCtx.__i18nTest;

for (const key of trKeys) {
  ok(UI_EXACT.en[key] && typeof UI_EXACT.en[key] === "string", `EN sözlüğünde '${key}' çevirisi bulunmalı`);
  ok(UI_EXACT.de[key] && typeof UI_EXACT.de[key] === "string", `DE sözlüğünde '${key}' çevirisi bulunmalı`);
  assert.doesNotMatch(UI_EXACT.en[key], /[ıİşŞğĞ]/, `EN çevirisinde Türkçe sızıntı olamaz: ${key}`);
  assert.doesNotMatch(UI_EXACT.de[key], /[ıİşŞğĞ]/, `DE çevirisinde Türkçe sızıntı olamaz: ${key}`);
  passedAssertions += 2;
}

// Almanca özel karakter kontrolü (ASCII yerine orijinal umlaut kullanılmış olmalı)
ok(UI_EXACT.de["İlkbahar"].includes("Frühling"), "Almanca İlkbahar 'Frühling' olarak yazılmalı");

console.log(`MEVSİMSEL TEMA VE OLASILIK MATRİSİ SÖZLEŞMESİ: PASS (${passedAssertions} assertion)\n`);
