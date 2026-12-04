
// v10.7.68 GUNCELLEME NOTU (28.08.2026):
// Bu dosya v10.7.27'ye DONDURULMUS bir regresyon anlik gorutusudur ve
// korudugu sey "EN/DE arayuzde Turkce metin kalmasi" hatasinin geri
// donmemesidir. O koruma AYNEN duruyor.
// Asagidaki uc satirdaki BEKLENEN METINLER, epistemik seviye duzeltmesi
// nedeniyle guncellendi: uzak bir kaynak (wttr.in) tek basina "teyit /
// confirmation / Bestatigung" statusune yukseltilemez; o bir DIS REFERANSTIR.
// Amasra ve Ornekli (28.08.2026) saha vakalari bunu somut gosterdi.
// Test GEVSETILMEDI; sozlesme bilincli degisti, snapshot onu takip ediyor.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const serviceWorker = fs.readFileSync("service-worker.js", "utf8");
const manifest = fs.readFileSync("manifest.webmanifest", "utf8");

const translationStart = html.indexOf("const SUPPORTED_LANGUAGES");
const translationEnd = html.indexOf("const originalTextByNode");
assert.ok(translationStart >= 0 && translationEnd > translationStart, "translation runtime not found");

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
vm.runInContext(
  html.slice(translationStart, translationEnd) +
    "\n;globalThis.__i18nTest = { UI_EXACT, UI_PHRASES, translateUiText };",
  context
);

const { UI_EXACT, translateUiText } = context.__i18nTest;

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
  "Maks. Rüzgâr Hamlesi",   // v10.9.10: TR gust terimi (eski: Maks. Ani Rüzgâr)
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

const titleVersion = (html.match(/<meta\s+name="gh-version"\s+content="(v10\.\d+\.\d+)"/)
  || html.match(/<title>RoseSun Weather - (v10\.\d+\.\d+)<\/title>/))?.[1];
assert.ok(titleVersion, "canonical title version missing");
assert.ok(manifest.includes(titleVersion), "manifest version must match title version");
assert.ok(serviceWorker.includes(titleVersion), "service worker version must match title version");
console.log(`i18n leak regression checks passed (${titleVersion}).`);
