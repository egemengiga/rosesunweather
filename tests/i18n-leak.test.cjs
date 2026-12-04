// Gerçek Hava Durumu — EN/DE Türkçe sızıntı bekçisi (SÜRÜMDEN BAĞIMSIZ)
// ----------------------------------------------------------------------------
// Bu dosya `scripts/git-hooks/pre-commit` tarafından index.html stage'e her
// girdiğinde OTOMATİK çalıştırılır (bkz. AGENTS.md §3). Amaç: v10.7.27'de
// btt.community üzerinden bildirilen EN/DE arayüzlerine Türkçe metin sızması
// hatasının bir daha sessizce geri dönmemesi.
//
// `tests/i18n-leak-v10.7.27.test.cjs` o sürüme dondurulmuş bir regresyon
// anlık görüntüsüdür (sürüm rozeti/başlık gibi noktaları da doğrular) ve artık
// gelecekteki sürümlerde güncellenmez. Bu dosya YERİNE her sürümde bakımı
// yapılan, sürüm string'i içermeyen kalıcı kapıdır.
//
// Kullanım:
//   node tests/i18n-leak.test.cjs
//   GH_INDEX_HTML_PATH=/tmp/staged-index.html node tests/i18n-leak.test.cjs

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const indexPath = process.env.GH_INDEX_HTML_PATH || path.join(__dirname, "..", "index.html");
const html = fs.readFileSync(indexPath, "utf8");

const translationStart = html.indexOf("const SUPPORTED_LANGUAGES");
const translationEnd = html.indexOf("const originalTextByNode");
assert.ok(
  translationStart >= 0 && translationEnd > translationStart,
  "translation runtime (SUPPORTED_LANGUAGES..originalTextByNode) bulunamadı — çeviri bloğu yeniden adlandırıldıysa bu testi güncelleyin"
);

const storage = new Map();
const context = {
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value))
  },
  navigator: { language: "en" },
  Intl,
  console
};
vm.createContext(context);
// v10.8.94: Rusça sözlük ayrı dosyada (i18n-ru.js); RU değerleri de bu bekçiden geçer.
const ruSozlukYolu = path.join(__dirname, "..", "i18n-ru.js");
if (fs.existsSync(ruSozlukYolu)) vm.runInContext(fs.readFileSync(ruSozlukYolu, "utf8"), context);
vm.runInContext(
  html.slice(translationStart, translationEnd) +
    "\n;globalThis.__i18nTest = { UI_EXACT, UI_PHRASES, translateUiText };",
  context
);
const { UI_EXACT, UI_PHRASES, translateUiText } = context.__i18nTest;

// ============================================================================
// 1) TÜM SÖZLÜĞÜ TARA — belirli örneklerle sınırlı kalma
// ============================================================================
// ı İ ş Ş ğ Ğ Türkçe'ye özgüdür ve İngilizce/Almanca'da meşru şekilde hiç
// geçmez (ç/Ç, ö/ü Almanca'da da var olduğundan bilerek dışarıda bırakıldı).
const trOnlyChars = /[ıİşŞğĞ]/;

// Bilinen ve kasıtlı istisnalar (çeviri değil, örnek yer adı). Yeni bir
// istisna eklerken NEDEN meşru olduğunu buraya yazın.
const ALLOWLIST_VALUES = new Set([
  // Arama kutusu placeholder'ı — şehir adları çevrilmez, "Bandırma" kasıtlı örnek.
  "Search any city or district: Bremen, London, Bandırma...",
  "Beliebigen Ort oder Bezirk suchen: Bremen, London, Bandırma..."
]);

const dictionaryLeaks = [];
const taranan = { UI_EXACT: 0, UI_PHRASES: 0 };

/* İKİ FARKLI SÖZLÜK BİÇİMİ VAR — 05.09.2026'da ölçülerek bulundu.
 *   UI_EXACT[lang]   = { "tr metni": "çeviri", ... }   (obje)
 *   UI_PHRASES[lang] = [ ["tr metni", "çeviri"], ... ] (DİZİ, çift listesi)
 * Önceki `typeof value !== "string"` filtresi dizi çiftlerini eleyip
 * UI_PHRASES'in 503 EN + 503 DE girdisinin TAMAMINI sessizce atlıyordu:
 * cümle düzeyi çeviriler yıllardır bekçisizdi. Uzun kullanıcı cümleleri
 * (yardım metni, uyarı gerekçeleri) tam olarak burada durur — bu projenin
 * geçmişteki üç sızıntısı da cümle düzeyindeydi. */
function ceviriDegeri(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[1] === "string") return value[1];
  return null;
}
function scanDictionary(dict, dictName) {
  if (!dict) return;
  for (const lang of ["en", "de", "ru"]) {
    const obj = dict[lang] || {};
    for (const [key, value] of Object.entries(obj)) {
      const ceviri = ceviriDegeri(value);
      if (ceviri === null) continue;
      taranan[dictName] += 1;
      if (ALLOWLIST_VALUES.has(ceviri)) continue;
      if (trOnlyChars.test(ceviri)) {
        const etiket = Array.isArray(value) ? value[0] : key;
        dictionaryLeaks.push(`${dictName}.${lang}["${etiket}"] = "${ceviri}"`);
      }
    }
  }
}
scanDictionary(UI_EXACT, "UI_EXACT");
scanDictionary(UI_PHRASES, "UI_PHRASES");

/* Biçim değişirse sessizce sıfır tarayıp "PASS" demesin: her iki sözlükten
 * de gerçekten değer okunduğunu kanıtla. */
assert.ok(taranan.UI_EXACT > 400,
  `UI_EXACT taranamadı (${taranan.UI_EXACT} değer) — sözlük biçimi değişmiş olabilir`);
assert.ok(taranan.UI_PHRASES > 400,
  `UI_PHRASES taranamadı (${taranan.UI_PHRASES} değer) — sözlük biçimi değişmiş olabilir`);

if (dictionaryLeaks.length > 0) {
  console.error("Türkçe sızıntı bulundu (EN/DE sözlük değerinde TR-özel karakter):");
  dictionaryLeaks.forEach(l => console.error("  - " + l));
  console.error("\nGerçek bir yer adı/özel isimse ALLOWLIST_VALUES'e ekleyip nedenini belgeleyin.");
  process.exit(1);
}

// ============================================================================
// 2) v10.7.27'DE BİLDİRİLEN KOŞULLU CÜMLELER — hâlâ doğru çevriliyor mu?
// ============================================================================
const turkishLeakPattern = /[ıİşŞğĞçÇ]|\b(?:yarın|bugün|sabahtan|geceden|kadar|veri|yağış|basınç|sinyal|teyit|konum|hata|modeller|oylar)\b/iu;
const assertLocalized = (source, expectedEn, expectedDe) => {
  const en = translateUiText(source, "en");
  const de = translateUiText(source, "de");
  assert.equal(en, expectedEn, `unexpected EN translation for: ${source}`);
  assert.equal(de, expectedDe, `unexpected DE translation for: ${source}`);
  assert.equal(turkishLeakPattern.test(en), false, `Turkish leak in EN: ${en}`);
  assert.equal(turkishLeakPattern.test(de), false, `Turkish leak in DE: ${de}`);
};

const exactCases = [
  ["Trend analizi yapılamadı", "Trend analysis could not be performed", "Die Trendanalyse konnte nicht durchgeführt werden"],
  ["Basınç düşüş eğiliminde.", "Pressure is trending downward.", "Der Luftdruck zeigt einen fallenden Trend."],
  ["Çiğ noktası farkı daralıyor.", "The dew-point spread is narrowing.", "Die Taupunktdifferenz wird kleiner."],
  ["Model yağış ihtimali orta seviyeye çıkıyor.", "Model precipitation probability is rising to a moderate level.", "Die modellierte Niederschlagswahrscheinlichkeit steigt auf ein mittleres Niveau."],
  ["Yağış ihtimali kısa sürede hızlı yükseliyor.", "Precipitation probability is increasing rapidly in the short term.", "Die Niederschlagswahrscheinlichkeit steigt kurzfristig schnell an."],
  ["Yağış ihtimali artışta.", "Precipitation probability is increasing.", "Die Niederschlagswahrscheinlichkeit nimmt zu."],
  ["Yağış devam ediyor; atmosferik koşullar güçlü risk üretmeye devam ediyor.", "Precipitation is ongoing; atmospheric conditions continue to indicate a high risk.", "Es fällt weiterhin Niederschlag; die atmosphärischen Bedingungen weisen weiterhin auf ein hohes Risiko hin."],
  ["Yağış devam ederken atmosferik risk orta seviyede sürüyor.", "While precipitation continues, atmospheric risk remains moderate.", "Während der Niederschlag anhält, bleibt das atmosphärische Risiko mittel."],
  ["Atmosferik koşullar iz seviyesinde sinyal üretiyor; pratik yağış teyidi yok.", "Atmospheric conditions are producing only a trace-level signal; there is no practical precipitation confirmation.", "Die atmosphärischen Bedingungen erzeugen nur ein Signal auf Spurenniveau; eine Bestätigung praktisch relevanten Niederschlags fehlt."],
  ["Ham modeller yağış sinyalinde kararsız; oylar eşit bölünmüş.", "The raw models disagree on precipitation; the votes are evenly split.", "Die Rohmodelle sind beim Niederschlag uneins; die Stimmen sind gleichmäßig verteilt."],
  ["Ağırlıklı model çoğunluğu seçili tahmin ufkunda yağış/çiseleme ihtimalini destekliyor.", "The weighted model majority supports a rain or drizzle signal within the selected forecast horizon.", "Die gewichtete Modellmehrheit unterstützt im gewählten Vorhersagehorizont ein Regen- oder Nieselsignal."],
  ["Yağış ekosu konumdan uzaklaşıyor görünüyor.", "The precipitation echo appears to be moving away from the location.", "Das Niederschlagsecho scheint sich vom Standort zu entfernen."],
  ["Konum bulunamadı. Şehir + ülke/bölge şeklinde dene: örn. Bremen Almanya.", "Location not found. Try a city plus country or region, for example Bremen, Germany.", "Standort nicht gefunden. Versuchen Sie es mit Ort plus Land oder Region, zum Beispiel Bremen, Deutschland."],
  ["GDACS afet olayı", "GDACS disaster event", "GDACS-Katastrophenereignis"],
  ["Önümüzdeki günlerin ayrıntılı tahminleri hazır.", "Detailed forecasts for the coming days are ready.", "Die ausführlichen Vorhersagen für die kommenden Tage sind verfügbar."],
  ["Kalın mont + kazak + termal içlik", "Thick coat + sweater + thermal base layer", "Dicker Mantel + Pullover + Thermounterwäsche"],
  ["Termal içlik + kalın pantolon", "Thermal base layer + thick trousers", "Thermounterwäsche + dicke Hose"],
  ["Kalın mont + kazak/içlik", "Thick coat + sweater/base layer", "Dicker Mantel + Pullover/Unterwäsche"],
  ["Termal içlik + pantolon", "Thermal base layer + trousers", "Thermounterwäsche + Hose"],
  ["Bot / kapalı ayakkabı", "Boots / closed shoes", "Stiefel / geschlossene Schuhe"],
  ["Kazak + mont", "Sweater + coat", "Pullover + Mantel"],
  ["Kalın mont + kazak", "Thick coat + sweater", "Dicker Mantel + Pullover"],
  ["Kalın pantolon", "Thick trousers", "Dicke Hose"],
  ["Bot", "Boots", "Stiefel"],
  ["İz sinyal", "Trace signal", "Signal im Spurenbereich"],
  ["İz çiseleme", "Trace drizzle", "Nieselregen in Spuren"],
  ["Radar hareketliliği izlenebilir.", "Radar activity can be monitored.", "Die Radaraktivität kann beobachtet werden."],
  ["Yağış geçişleri yaşanabilir; dikkatli olun.", "Precipitation spells may occur; exercise caution.", "Niederschlagsphasen sind möglich; seien Sie vorsichtig."],
  ["Planlarınızı yağış geçişlerine göre ayarlayın.", "Adjust your plans for possible precipitation spells.", "Passen Sie Ihre Pläne an mögliche Niederschlagsphasen an."],
  ["Bilinmeyen hata", "Unknown error", "Unbekannter Fehler"]
];
exactCases.forEach(args => assertLocalized(...args));

const nowcastMetricLabels = [
  "4s Basınç Düşüşü",
  "Maks. Nem",
  "Min. Çiğ Noktası Farkı",
  "Maks. Yağış İhtimali",
  "Maks. Yakın Saat Yağışı",
  "İlk Belirgin Yağış Saati",
  "Tahmini Başlama Süresi",
  "Rüzgâr Destek Faktörü",
  "Ortalama Rüzgâr Yönü",
  "Maks. Rüzgâr Hamlesi",
  "Yön Kararlılığı"
];
for (const label of nowcastMetricLabels) {
  assert.ok(Object.hasOwn(UI_EXACT.en, label), `missing EN nowcast key: ${label}`);
  assert.ok(Object.hasOwn(UI_EXACT.de, label), `missing DE nowcast key: ${label}`);
  assert.equal(turkishLeakPattern.test(translateUiText(label, "en")), false, `EN metric leak: ${label}`);
  assert.equal(turkishLeakPattern.test(translateUiText(label, "de")), false, `DE metric leak: ${label}`);
}

const dynamicRanges = [
  "sabahtan akşama kadar",
  "sabahtan geceye kadar",
  "sabahtan yarın sabaha kadar",
  "sabahtan yarın öğlene kadar",
  "sabahtan yarın akşama kadar",
  "sabahtan yarın geceye kadar",
  "öğle saatlerinden geceye kadar",
  "öğle saatlerinden yarın sabaha kadar",
  "öğle saatlerinden yarın öğlene kadar",
  "öğle saatlerinden yarın akşama kadar",
  "öğle saatlerinden yarın geceye kadar",
  "akşamdan yarın sabaha kadar",
  "akşamdan yarın öğlene kadar",
  "akşamdan yarın akşama kadar",
  "akşamdan yarın geceye kadar",
  "geceden yarın öğlene kadar",
  "geceden yarın akşama kadar",
  "geceden yarın geceye kadar",
  "yarın sabahtan yarın akşama kadar",
  "yarın sabahtan yarın geceye kadar",
  "yarın öğle saatlerinden yarın geceye kadar"
];
for (const source of dynamicRanges) {
  const en = translateUiText(source, "en");
  const de = translateUiText(source, "de");
  assert.equal(turkishLeakPattern.test(en), false, `Turkish range leak in EN: ${en}`);
  assert.equal(turkishLeakPattern.test(de), false, `Turkish range leak in DE: ${de}`);
  assert.match(en, /(?:from|until)/i, `EN range was not localized: ${en}`);
  assert.match(de, /(?:ab|von|bis)/i, `DE range was not localized: ${de}`);
}

assertLocalized("ECMWF IFS yanıt vermedi.", "ECMWF IFS did not respond.", "ECMWF IFS hat nicht geantwortet.");
assertLocalized("DWD ICON eksik veri döndürdü.", "DWD ICON returned incomplete data.", "DWD ICON hat unvollständige Daten zurückgegeben.");

// v10.7.68 TEST Londra vakası: teknik kart "Mevcut model saatinde" ile
// üretilirken dinamik çeviri yalnız eski "Şu anda" önekini tanıyordu. Yağışlı
// saatte cümlenin başı EN/DE, oy durumu Türkçe kalıyordu.
assertLocalized(
  "Mevcut model saatinde 2/3 model karar eşiğini aşan yağış gösteriyor.",
  "Currently, 2 of 3 models show precipitation above the decision threshold.",
  "Derzeit zeigen 2 von 3 Modellen Niederschlag oberhalb der Entscheidungsschwelle."
);


// v10.7.37 radar dBZ / WTTR-outlier dynamic copy must remain fully localized.
for (const label of ["Merkez", "Medyan", "Şu an kuvvetli yağış var", "Şu an yağmur / yerel sağanak", "Lokal Hafif Yağış / Mikro Geçiş", "Lokal Mikro Geçiş Uyarısı"]) {
  assert.equal(turkishLeakPattern.test(translateUiText(label, "en")), false, `EN v10.7.37 label leak: ${label}`);
  assert.equal(turkishLeakPattern.test(translateUiText(label, "de")), false, `DE v10.7.37 label leak: ${label}`);
}
const v1037Dynamic = [
  "Radar konum üzerinde 46 dBZ kuvvetli yağış ekosu gösteriyor; merkez çevresindeki medyan 34 dBZ ve bağımsız yağış desteği var.",
  "Radar konum üzerinde 36 dBZ yağış ekosu gösteriyor; kuvvetli yağmur için gereken uzamsal/bağımsız destek tamamlanmadı.",
  "Radar konum üzerinde 24 dBZ hafif yağış ekosu gösteriyor; Core 3 bu küçük ölçekli geçişi zayıf yakalamış olabilir."
];
for (const source of v1037Dynamic) {
  const en = translateUiText(source, "en");
  const de = translateUiText(source, "de");
  assert.equal(turkishLeakPattern.test(en), false, `Turkish v10.7.37 dynamic leak in EN: ${en}`);
  assert.equal(turkishLeakPattern.test(de), false, `Turkish v10.7.37 dynamic leak in DE: ${de}`);
}

// v10.7.41: catch the real Uzungol failure mode: a translated sky state with
// a dynamically appended Turkish micro-passage suffix. Dictionary-only scans
// cannot detect this composite render path.
for (const language of ["en", "de"]) {
  const composite = translateUiText("Çok Bulutlu (Lokal Mikro Geçiş Uyarısı)", language);
  assert.equal(turkishLeakPattern.test(composite), false, `Turkish composite hero leak in ${language}: ${composite}`);
  assert.equal(/Lokal Mikro|Geçiş|Uyarısı/u.test(composite), false, `Untranslated micro-passage suffix in ${language}: ${composite}`);
}

assertLocalized(
  "Şemsiye opsiyonel; yağış penceresini takip et. Radar hareketliliği izlenebilir.",
  "An umbrella is optional; monitor the precipitation window. Radar activity can be monitored.",
  "Ein Regenschirm ist optional; beobachten Sie das Niederschlagsfenster. Die Radaraktivität kann beobachtet werden."
);
// v10.8.28: wttr.in kaynaklı dış-tanık cümleleri ("Dış anlık referans ...",
// "Dış referans yağış sinyalini destekliyor.") kaynakla birlikte kaldırıldı.
// Bu cümlelerin hem üreticisi hem sözlük girdisi silindiği için buradaki
// beklentiler de kaldırıldı; EN/DE Türkçe sızıntı bekçisi aynen sürüyor.

// v10.7.66: Kars'ta (1.9 mm dis teyit) yakalanan IKI ayri canli sizinti.
// (a) index.html ~9602'deki IKINCI rvNote. Cumle UI_EXACT'te vardi ama ana
//     cumleyle tek text node olarak birlestigi icin tam-eslesme devreye
//     giremiyordu; UI_PHRASES'e eklendi. v10.7.64'te ayni kalibin 9638/9640
//     kopyasi duzeltilmis, bu ikinci nokta atlanmisti.
// (b) wttr.in aciklamasi (`wttrReality.desc`) TURKCE gelir ve bes satirda ham
//     basiliyordu ("... 1.9 mm (Hafif yagmur)"). Cevirisi zaten sozlukteydi,
//     yalniz translateUiText() cagrisi eksikti.
assertLocalized(
  "Radar haritasını kontrol etmeniz önerilir.",
  "Checking the radar map is recommended.",
  "Es wird empfohlen, die Radarkarte zu prüfen."
);
for (const language of ["en", "de"]) {
  // wttr aciklamasi: sozlukte cevirisi var; ham basilirsa TR kalir.
  for (const desc of ["Hafif yağmur", "Sağanak yağmur", "Parçalı bulutlu"]) {
    const cev = translateUiText(desc, language);
    assert.equal(turkishLeakPattern.test(cev), false, `Turkish wttr desc leak in ${language}: ${desc} -> ${cev}`);
  }
}
// Kod sozlesmesi: wttrReality tamamen kaldirilmis olmali.
const indexSrc = fs.readFileSync(indexPath, "utf8");
assert.equal(/wttrReality/.test(indexSrc), false,
  "wttrReality uretim kodundan tamamen kaldirilmis olmali");

console.log(
  `i18n leak guard passed (${taranan.UI_EXACT} UI_EXACT + ${taranan.UI_PHRASES} UI_PHRASES değeri taranmış, sızıntı yok).`
);
