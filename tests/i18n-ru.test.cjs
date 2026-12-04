// Gerçek Hava Durumu — Rusça (RU) arayüz bekçisi (v10.8.94, SÜRÜMDEN BAĞIMSIZ)
// ----------------------------------------------------------------------------
// maintainer (27.10.2026): "Rusça dil talebi geldi — Türkçe sızıntı olmadan."
// Bu dosya `scripts/git-hooks/pre-commit` tarafından index.html stage'e her
// girdiğinde çalıştırılır. Dört şeyi kilitler:
//
//   1) TAMLIK — EN/DE sözlüğüne giren her TR anahtarın RU karşılığı vardır.
//      Yeni bir metin yalnız EN/DE'ye eklenirse RU arayüzde Türkçe kalırdı;
//      commit burada durur.
//   2) SIZINTI — RU değerlerinde ve TR kaynakların RU çevirisinde Türkçe harf
//      (çğıöşü) ve Türkçe kelime kalmaz.
//   3) İNGİLİZCE KALINTI — RU çıktısındaki Latin kelimeler yalnız özel ad /
//      kısaltma listesinden olabilir (EN dalına düşen kalıp yakalanır).
//   4) RUSÇA DİLBİLGİSİ — gün hâlleri (с понедельника по среду, в пятницу),
//      çoğul (1 час / 3 часа / 5 часов), dilim zarfı (утром), Kiril birim.
//
// Kullanım:
//   node tests/i18n-ru.test.cjs
//   GH_INDEX_HTML_PATH=/tmp/staged-index.html node tests/i18n-ru.test.cjs

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { extractFunction } = require("./lib/source-functions.cjs");

const kok = path.join(__dirname, "..");
const indexPath = process.env.GH_INDEX_HTML_PATH || path.join(kok, "index.html");
const html = fs.readFileSync(indexPath, "utf8");

const bas = html.indexOf("const SUPPORTED_LANGUAGES");
const son = html.indexOf("const originalTextByNode");
assert.ok(bas >= 0 && son > bas, "çeviri çalışma bloğu (SUPPORTED_LANGUAGES..originalTextByNode) bulunamadı");
const depo = new Map();
const baglam = {
  localStorage: { getItem: k => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) },
  navigator: { language: "ru-RU" },
  Intl,
  console
};
vm.createContext(baglam);
// v10.8.94: Rusça sözlük ayrı dosyadadır (i18n-ru.js); sayfada <head> yükleyicisi onu
// ana betikten ÖNCE çalıştırır. Test aynı sırayı kurar.
const ruDosya = fs.readFileSync(path.join(kok, "i18n-ru.js"), "utf8");
vm.runInContext(ruDosya, baglam);
// v10.8.96: detectInitialLanguage kararı <head>'deki ghDilKarariOku ile ortaktır; aynı sıra.
for (const ad of ["ghCihazDili", "ghDilKarari", "ghDilKarariOku"]) vm.runInContext(extractFunction(html, ad), baglam);
vm.runInContext(html.slice(bas, son) + "\n;globalThis.__ru = { SUPPORTED_LANGUAGES, LANGUAGE_LOCALES, UI_EXACT, UI_PHRASES, translateUiText, detectInitialLanguage, ruCogul };", baglam);
const { SUPPORTED_LANGUAGES, LANGUAGE_LOCALES, UI_EXACT, UI_PHRASES, translateUiText, detectInitialLanguage, ruCogul } = baglam.__ru;
const ru = s => translateUiText(s, "ru");

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };

// ---------------------------------------------------------------------------
// 0) Dil kaydı
ok(SUPPORTED_LANGUAGES.includes("ru"), "SUPPORTED_LANGUAGES ru içermeli");
ok(LANGUAGE_LOCALES.ru === "ru-RU", "ru yerel ayarı ru-RU olmalı");
ok(detectInitialLanguage() === "ru", "ru-RU tarayıcısı Rusça açılmalı");
ok(/<option value="ru">Русский<\/option>/.test(html), "dil seçicide Русский seçeneği olmalı");

// Performans sözleşmesi (maintainer: "Rusça seçmeyen kullanıcı yavaşlamasın"): sözlük
// index.html'e GÖMÜLMEZ. index.html no-store ile her açılışta yeniden iner; sözlük
// burada olsaydı herkese her açılışta ~77 KB (gzip) eklerdi. Kod dallarındaki kısa
// Rusça metinler için üst sınır: 20 000 Kiril harfi (v10.8.94: ~16 700).
{
  const kiril = (html.match(/[\u0400-\u04FF]/g) || []).length;
  ok(kiril < 20000, `index.html içinde ${kiril} Kiril harfi — Rusça sözlük index.html'e gömülmüş olabilir`);
  ok(!/UI_EXACT\.ru = \{\s*"/.test(html), "UI_EXACT.ru index.html'de satır içi sözlük olmamalı (i18n-ru.js)");
  ok(/document\.write\('<script src="\.\/i18n-ru\.js\?v=/.test(html) && /betik\.src = "\.\/i18n-ru\.js\?v=/.test(html),
    "Rusça sözlük yalnız gerektiğinde yüklenir (<head> yükleyicisi + dil seçici)");
  const sw = fs.readFileSync(path.join(kok, "service-worker.js"), "utf8");
  const kabuk = (sw.match(/const APP_SHELL = \[[\s\S]*?\];/) || [""])[0];
  ok(!/i18n-ru\.js/.test(kabuk) && /path\.endsWith\("\/i18n-ru\.js"\)/.test(sw),
    "i18n-ru.js APP_SHELL'de değil (herkes indirmesin), ilk kullanımda önbelleğe girer");
}

// ---------------------------------------------------------------------------
// 1) Tamlık
const exactKaynak = new Set([...Object.keys(UI_EXACT.en), ...Object.keys(UI_EXACT.de)]);
const eksikExact = [...exactKaynak].filter(k => !Object.prototype.hasOwnProperty.call(UI_EXACT.ru, k));
ok(eksikExact.length === 0, `UI_EXACT.ru eksik ${eksikExact.length} anahtar: ${eksikExact.slice(0, 8).join(" | ")}`);
const ruParca = new Set(UI_PHRASES.ru.map(p => p[0]));
const eksikParca = [...new Set([...UI_PHRASES.en, ...UI_PHRASES.de].map(p => p[0]))].filter(k => !ruParca.has(k));
ok(eksikParca.length === 0, `UI_PHRASES.ru eksik ${eksikParca.length} parça: ${eksikParca.slice(0, 8).join(" | ")}`);
ok(Object.keys(UI_EXACT.ru).length > 780 && UI_PHRASES.ru.length > 520, "RU sözlükleri beklenenden küçük — biçim değişmiş olabilir");

// ---------------------------------------------------------------------------
// 2–3) Sızıntı ve Latin kalıntısı
const TR_HARF = /[çğıöşüÇĞİÖŞÜ]/u;
const TR_KELIME = /(?<![\p{L}])(?:ve|ile|için|değil|yağış|yağmur|bugün|yarın|sabah|akşam|gece|öğle|saat|hava|rüzgâr|rüzgar|şemsiye|uygun|var|yok|veri|konum|bekleniyor|olabilir|olarak|kadar|gösteriyor|modeller|gözlem|uydu|bulut)(?![\p{L}])/iu;
// Özel ad, marka ve kısaltmalar; bunlar dışındaki Latin kelime İngilizce kalıntı sayılır.
const LATIN_IZINLI = new Set([
  "RoseSun", "Weather", "Core", "Best", "Match", "ECMWF", "GFS", "ICON", "JMA", "EUMETSAT", "H-SAF", "H40B", "H63",
  "ECCC", "GeoMet", "NOAA", "MRMS", "CONUS", "AMeDAS", "DWD", "RADOLAN", "Open-Meteo", "Forecast", "API", "OSM",
  "Nominatim", "BigDataCloud", "OpenStreetMap", "GDACS", "CAMS", "AQI", "European", "Reality", "Check", "REALITY",
  "CHECK", "Practical", "Blend", "SPF", "UV400", "dBZ", "GPS", "Wi-Fi", "HTTP", "IANA", "Chrome", "Firefox",
  "Cloud", "Mask", "NWP", "MSG", "MTG", "Himawari", "IODC", "Level-2", "WMS", "PM2.5", "PM10", "TEST",
  "MAE", "IFS", "W", "b", "C", "F", "UTC", "Bremen",
  // v10.9.15: "Uygulama olarak yükle" kartı — tarayıcı / işletim sistemi ürün adları (Rusça arayüzde de Latin yazılır).
  "Safari", "Dock", "macOS", "Sonoma",
  // v10.9.72: alt bilgi GitHub baglantilari — urun adlari cevrilmez ("GitHub Issues").
  "GitHub", "Issues"
]);
const latinKalinti = metin => (String(metin).match(/[A-Za-z][A-Za-z0-9.+\-]*/g) || [])
  .map(w => w.replace(/[.\-]+$/u, ""))
  .filter(w => w && !LATIN_IZINLI.has(w));
const denetle = (kaynak, cikti, etiket) => {
  ok(!TR_HARF.test(cikti), `${etiket}: Türkçe harf — ${kaynak} → ${cikti}`);
  ok(!TR_KELIME.test(cikti), `${etiket}: Türkçe kelime — ${kaynak} → ${cikti}`);
  const latin = latinKalinti(cikti);
  ok(latin.length === 0, `${etiket}: İngilizce/Latin kalıntı [${latin.join(", ")}] — ${kaynak} → ${cikti}`);
};
for (const [k, v] of Object.entries(UI_EXACT.ru)) denetle(k, v, "UI_EXACT.ru");
for (const [k, v] of UI_PHRASES.ru) denetle(k, v, "UI_PHRASES.ru");
// TR kaynakların çeviri zincirinden geçmiş hâli (tam eşleşme + parça + kalıp)
for (const k of exactKaynak) denetle(k, ru(k), "translateUiText(exact)");
for (const k of ruParca) denetle(k, ru(k), "translateUiText(parça)");

// ---------------------------------------------------------------------------
// 4) Kalıp cümleler ve Rusça dilbilgisi (birebir beklenen)
const BEKLENEN = [
  ["Pazartesi–Çarşamba arasında aralıklı yağmur bekleniyor.", "С понедельника по среду временами ожидается дождь."],
  ["Salı–Cuma arasında kuvvetli rüzgâr bekleniyor.", "Со вторника по пятницу ожидается сильный ветер."],
  ["Bugünden Cuma'ya kadar aralıklı yağmur bekleniyor.", "С сегодняшнего дня по пятницу временами ожидается дождь."],
  ["Bugün ve yarın yağmur bekleniyor.", "Сегодня и завтра ожидается дождь."],
  ["Cumartesi yerel sağanak riski var.", "В субботу возможны местные ливни."],
  ["Salı yağmur bekleniyor.", "Во вторник ожидается дождь."],
  ["1 saat sonra dışarı çıkacaksan şemsiye/yağmurluk al.", "Если выходите через 1 час, возьмите зонт или дождевик."],
  ["3 saat sonra dışarı çıkacaksan şemsiye/yağmurluk al.", "Если выходите через 3 часа, возьмите зонт или дождевик."],
  ["11 saat sonra dışarı çıkacaksan şemsiye/yağmurluk al.", "Если выходите через 11 часов, возьмите зонт или дождевик."],
  ["25 dk sonra dışarı çıkacaksan şemsiye/yağmurluk al.", "Если выходите через 25 мин, возьмите зонт или дождевик."],
  ["Yarın 05:00–08:00 arasında yoğun sis bekleniyor; görüş 200 metrenin altına inebilir.", "Завтра с 05:00 до 08:00 ожидается густой туман; видимость может упасть ниже 200 м."],
  ["Mevcut model saatinde 2/3 model karar eşiğini aşan yağış gösteriyor.", "Сейчас 2 из 3 моделей показывают осадки выше порога решения."],
  ["Yağış: %40", "Осадки: 40%"],
  ["Rüzgâr: 12 km/h", "Ветер: 12 км/ч"],
  ["Basınç düşüş eğiliminde.", "Давление имеет тенденцию к снижению."],
  ["Sabah", "Утро"],
  ["Yarın sabah yağmur bekleniyor.", "Завтра утром ожидается дождь."]
];
for (const [kaynak, beklenen] of BEKLENEN) {
  const cikti = ru(kaynak);
  ok(cikti === beklenen, `RU kalıp: ${kaynak} → «${cikti}» (beklenen «${beklenen}»)`);
}
ok(ruCogul(1, "час", "часа", "часов") === "час" && ruCogul(4, "час", "часа", "часов") === "часа"
  && ruCogul(12, "час", "часа", "часов") === "часов" && ruCogul(21, "час", "часа", "часов") === "час",
  "ruCogul Rusça çoğul kuralı (1/4/12/21)");

// Türkçe kaynak motor cümleleri: TR'ye düşmemeli, İngilizceye de düşmemeli.
const KORPUS = [
  "Bugün hava serin-ılık aralığında olacak, sabah belirgin yağmur bekleniyor, bu nedenle şemsiye veya yağmurluk almak gerekiyor.",
  "Bugün hava sıcak ve genel olarak dengeli, akşam yağmur görülebilir, bu nedenle şemsiye almak iyi fikir.",
  "Radar konum üzerinde 46 dBZ kuvvetli yağış ekosu gösteriyor; merkez çevresindeki medyan 34 dBZ ve bağımsız yağış desteği var.",
  "Radar konum üzerinde 24 dBZ hafif yağış ekosu gösteriyor; Core 3 bu küçük ölçekli geçişi zayıf yakalamış olabilir.",
  "Çok Bulutlu (Lokal Mikro Geçiş Uyarısı)",
  "Şemsiye opsiyonel; yağış penceresini takip et. Radar hareketliliği izlenebilir.",
  "Konum alındı. Yaklaşık doğruluk: 15 m. İl/ilçe/mahalle çözümleniyor...",
  "Hava durumu verisi çekilemedi: Bilinmeyen hata",
  "Meteoroloji istasyonu görüşü 0,6 km altında bildiriyor; sis etkili.",
  "Araba Yıkamak İçin Uygun Değil. Bugün (15:00) yağış riski bekleniyor. Yıkarsanız çamurlanabilir.",
  "ECMWF IFS yanıt vermedi.",
  "DWD ICON eksik veri döndürdü.",
  "Yeni: RoseSun Weather artık Rusça!",
  "Dil seçiciden “Русский” dilini seçebilirsiniz. Rusça konuşan arkadaşlarınızla paylaşabilirsiniz."
];
for (const kaynak of KORPUS) denetle(kaynak, ru(kaynak), "RU korpus");
for (const aralik of ["sabahtan yarın akşama kadar", "öğle saatlerinden yarın geceye kadar", "akşamdan yarın öğlene kadar", "geceden yarın akşama kadar"]) {
  const cikti = ru(aralik);
  denetle(aralik, cikti, "RU aralık");
  ok(/(?:^|\s)(?:с|до)\s/u.test(cikti), `RU aralık yerelleşmedi: ${aralik} → ${cikti}`);
}

// ---------------------------------------------------------------------------
// 5) Koddaki dil dalları: TR'ye düşen RU yolu kalmamalı (yapısal)
const ETA = extractFunction(html, "formatEta");
const formatEta = new Function(`${ETA}; return formatEta;`)();
ok(formatEta(null, "ru") === "не ожидается" && formatEta(3, "ru") === "очень скоро" && formatEta(40, "ru") === "через 40 мин"
  && formatEta(150, "ru") === "через 2 ч 30 мин" && formatEta(10, "ru", true) === "уже сейчас", "formatEta RU");
const pusula = new Function(`${extractFunction(html, "localizedCompassPoint")}; return localizedCompassPoint;`)();
ok(pusula("NNE", "ru") === "ССВ" && pusula("SW", "ru") === "ЮЗ", "rüzgâr yönü RU kısaltması (ССВ, ЮЗ)");
for (const desen of [
  /const lang = \["tr", "en", "de"\]\.includes/,
  /\(lang === 'en' \|\| lang === 'de'\) \? lang : 'tr'/,
  /\{tr:0,en:1,de:2\}\[language\]/
]) ok(!desen.test(html), `RU'yu Türkçeye düşüren eski dil listesi kaldı: ${desen}`);
const bulut = fs.readFileSync(path.join(kok, "reality-cloud.js"), "utf8");
ok(/const lang = \["tr", "en", "de", "ru"\]\.includes\(language\) \? language : "tr";/.test(bulut), "reality-cloud.js RU dalını tanımalı");
ok((bulut.match(/lang === "ru"/g) || []).length >= 12, "reality-cloud.js açıklamalarında RU dalları eksik");

// ---------------------------------------------------------------------------
// 6) Paylaşım dili parametresi (?lang=ru) — satır başı fonksiyon, yan etkisiz test
const adrestenDil = new Function(`${extractFunction(html, "ghAdrestenDilAl")}; return ghAdrestenDilAl;`)();
const sahteDepo = () => { const m = new Map(); return { m, setItem: (k, v) => m.set(k, v) }; };
{
  const d = sahteDepo();
  const s = adrestenDil("?lang=ru&utm_source=wa", d);
  // v10.8.96: bağlantı dili KALICI kayda değil oturuma (sessionStorage) yazılır.
  ok(s && s.dil === "ru" && s.arama === "?utm_source=wa" && s.yazildi === true && d.m.get("gh_oturum_dili") === "ru" && !d.m.has("gercek_hava_language"),
    "?lang=ru yalnız oturum diline yazılır, kalıcı kayda dokunmaz, diğer parametre korunur");
  const yazilamaz = { setItem() { throw new Error("kota"); } };
  const y = adrestenDil("?lang=ru", yazilamaz);
  ok(y && y.dil === "ru" && y.yazildi === false && y.arama === "", "oturum deposu yazılamazsa dil yine döner (bellek yedeği), parametre silinir");
  const d2 = sahteDepo();
  ok(adrestenDil("?lang=xx", d2) === null && d2.m.size === 0, "beyaz liste dışı dil yok sayılır");
  ok(adrestenDil("?lang=ru&lang=en", sahteDepo()) === null, "çift lang parametresi yok sayılır");
  ok(adrestenDil("", sahteDepo()) === null, "parametresiz adres dokunulmaz");
}

// ---------------------------------------------------------------------------
// 7) Rusça duyurusu + /ru/ önizleme sayfası (statik sözleşme)
ok(/id="ghRuscaDuyuruKarti"/.test(html) && /class="gh-ru-bayrak"/.test(html), "duyuru kartı ve SVG bayrak");
ok(/const GH_RUSCA_DUYURU_ANAHTAR = "gh_duyuru_rusca_v1";/.test(html), "duyuru anahtarı özelliğe bağlı");
ok(/const GH_RUSCA_PAYLASIM_METNI = "🇷🇺 /.test(html), "paylaşım metni bayrakla başlar");
ok(/new URL\("\/ru\/", location\.origin\)/.test(html), "paylaşım adresi /ru/ (ortamın kendi origin'i)");
ok(html.indexOf("ghRuscaDuyurusuKur();") > 0 && html.indexOf("ghRuscaDuyurusuKur();") < html.indexOf("ghAcikTemaDuyurusuKur();\n"),
  "Rusça duyurusu öncelik bayrağını diğer kartlardan önce yazar");
ok((html.match(/if \(window\.__ghRuscaDuyuruBuAcilista\) return/g) || []).length >= 3, "açık tema / Gelecek / Geçmiş kartı aynı açılışta çıkmaz");
for (const metin of ["Yeni: RoseSun Weather artık Rusça!", "Paylaş", "Tamam", "Paylaşım bağlantısı panoya kopyalandı."]) {
  ok(UI_EXACT.en[metin] && UI_EXACT.de[metin] && UI_EXACT.ru[metin], `duyuru metni dört dilde: ${metin}`);
}
const ruSayfa = fs.readFileSync(path.join(kok, "ru", "index.html"), "utf8");
ok(/<html lang="ru">/.test(ruSayfa) && /location\.replace\("\/\?lang=ru"\)/.test(ruSayfa), "/ru/ Rusça ve /?lang=ru yönlendirmesi");
for (const etiket of ["og:title", "og:description", "og:image", "og:url", "og:image:width", "og:image:height"]) {
  ok(new RegExp(`<meta property="${etiket}" content="[^"]+">`).test(ruSayfa), `/ru/ ${etiket} etiketi`);
}
ok(/<meta property="og:image" content="https:\/\/rosesunweather\.com\/ru\/paylasim\.jpg">/.test(ruSayfa), "/ru/ og:image mutlak production adresi (TEST'te deploy çevirir)");
ok(/<meta name="twitter:card" content="summary_large_image">/.test(ruSayfa), "büyük önizleme kartı");
{
  const jpg = fs.readFileSync(path.join(kok, "ru", "paylasim.jpg"));
  ok(jpg[0] === 0xff && jpg[1] === 0xd8, "paylaşım görseli JPEG");
  let boyut = null;
  for (let i = 2; i < jpg.length - 9;) {
    if (jpg[i] !== 0xff) break;
    const tur = jpg[i + 1], uzun = jpg.readUInt16BE(i + 2);
    if (tur >= 0xc0 && tur <= 0xc3) { boyut = { h: jpg.readUInt16BE(i + 5), w: jpg.readUInt16BE(i + 7) }; break; }
    i += 2 + uzun;
  }
  ok(boyut && boyut.w === 1200 && boyut.h === 630, `paylaşım görseli 1200×630 (${JSON.stringify(boyut)})`);
  ok(jpg.length < 300 * 1024, `paylaşım görseli WhatsApp için küçük (${jpg.length} bayt < 300 KB)`);
}

if (hatalar.length) {
  console.error(`i18n-ru: ${hatalar.length}/${kontrol} kontrol KALDI`);
  hatalar.slice(0, 60).forEach(h => console.error("  - " + h));
  if (hatalar.length > 60) console.error(`  … ve ${hatalar.length - 60} hata daha`);
  process.exit(1);
}
console.log(`i18n-ru: ${kontrol} kontrol geçti (UI_EXACT.ru ${Object.keys(UI_EXACT.ru).length} + UI_PHRASES.ru ${UI_PHRASES.ru.length}; Türkçe/İngilizce sızıntı yok).`);
