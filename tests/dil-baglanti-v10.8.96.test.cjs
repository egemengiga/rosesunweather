#!/usr/bin/env node
/* v10.8.96 kilidi — paylaşım bağlantısı dili kalıcı tercihi ezmesin, eski hatalı Rusça
 * kayıt yenilemeyle düzelsin.
 *
 * HATA (27.10.2026, TeknoSeyir bildirimi, canlı v10.8.95'te yeniden üretildi): /ru/ →
 * /?lang=ru dili localStorage'a KALICI yazıyordu; bağlantıya bir kez dokunan İngilizce /
 * Türkçe telefon kök adreste de hep Rusça açılıyordu, önceki Türkçe seçimi de eziliyordu.
 *
 * Bu test <head>'deki satır başı fonksiyonları çıkarıp sahte depolarla sınar:
 *   ghCihazDili, ghDilKarari (oturum > elle > cihaz), ghDilGocuV96 (tek seferlik göç),
 *   ghAdrestenDilAl (bağlantı dili oturuma), ghGecmistenDonusuAl (dönüş dili oturuma).
 * Tarayıcıdaki gerçek yükseltme (eski v95 profili + SW/önbellek) TEST'te ayrıca ölçülür. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { extractFunction } = require("./lib/source-functions.cjs");

const kok = path.join(__dirname, "..");
const html = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(kok, "index.html"), "utf8");
const yukle = (...adlar) => new Function(`${adlar.map(a => extractFunction(html, a)).join("\n")}; return { ${adlar.join(", ")} };`)();
const { ghCihazDili, ghDilKarari, ghDilGocuV96, ghAdrestenDilAl } = yukle("ghCihazDili", "ghDilKarari", "ghDilGocuV96", "ghAdrestenDilAl");
const { ghGecmistenDonusuAl } = yukle("ghGecmistenDonusuAl");

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const depo = (ilk = {}) => {
  const m = new Map(Object.entries(ilk));
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

// 1) Cihaz dili
for (const [nav, beklenen] of [["tr-TR", "tr"], ["de-AT", "de"], ["ru-RU", "ru"], ["ru", "ru"], ["en-US", "en"], ["fr-FR", "en"], ["", "en"], [undefined, "en"]]) {
  ok(ghCihazDili(nav) === beklenen, `cihaz dili ${nav} → ${beklenen}`);
}

// 2) Karar: oturum > elle seçim > cihaz; oturum tabanla aynıysa şerit yok
{
  let k = ghDilKarari(null, null, "en-US");
  ok(k.dil === "en" && k.kaynak === "cihaz", "temiz EN telefon → en (cihaz)");
  k = ghDilKarari(null, "tr", "en-US");
  ok(k.dil === "tr" && k.kaynak === "elle", "elle tr kaydı telefon dilinden önce gelir");
  k = ghDilKarari("ru", null, "en-US");
  ok(k.dil === "ru" && k.taban === "en" && k.kaynak === "baglanti" && k.tabanKaynak === "cihaz", "bağlantı ru + EN telefon → bu sekmede ru, taban en, şerit");
  k = ghDilKarari("ru", "tr", "en-US");
  ok(k.dil === "ru" && k.taban === "tr" && k.kaynak === "baglanti" && k.tabanKaynak === "elle", "bağlantı ru + elle tr → bu sekmede ru, taban tr (kalıcı kayıt korunur)");
  k = ghDilKarari("ru", null, "ru-RU");
  ok(k.dil === "ru" && k.kaynak === "cihaz", "bağlantı ru + RU telefon → ru, şerit yok");
  k = ghDilKarari("en", "en", "tr-TR");
  ok(k.dil === "en" && k.kaynak === "elle", "oturum = elle seçim → şerit yok");
  k = ghDilKarari("xx", "zz", "de-DE");
  ok(k.dil === "de" && k.kaynak === "cihaz", "beyaz liste dışı oturum/kayıt yok sayılır");
}

// 3) Tek seferlik göç
{
  let d = depo({ gercek_hava_language: "ru" });
  let g = ghDilGocuV96(d, ["en-US", "en"]);
  ok(g.gocEtti && !d.m.has("gercek_hava_language") && d.m.get("gh_dil_gocu_v96") === "serit-0", "eski ru + EN telefon → kayıt silinir, göç şeridi bekler");
  ok(ghDilKarari(null, d.getItem("gercek_hava_language"), "en-US").dil === "en", "göç sonrası kök adres telefon dilinde (en)");
  g = ghDilGocuV96(d, ["en-US"]);
  ok(!g.gocEtti && d.m.get("gh_dil_gocu_v96") === "serit-0", "göç ikinci kez çalışmaz (durum korunur)");
  d.setItem("gercek_hava_language", "ru");
  ghDilGocuV96(d, ["en-US"]);
  ok(d.m.get("gercek_hava_language") === "ru", "göçten SONRA elle seçilen ru silinmez");

  d = depo({ gercek_hava_language: "ru" });
  ghDilGocuV96(d, ["tr-TR", "tr"]);
  ok(!d.m.has("gercek_hava_language") && ghDilKarari(null, null, "tr-TR").dil === "tr", "TR telefon (önce tr seçmiş, bağlantı ezmiş) → tr");
  d = depo({ gercek_hava_language: "ru" });
  ghDilGocuV96(d, ["de-DE"]);
  ok(!d.m.has("gercek_hava_language"), "DE telefon → eski ru silinir");

  d = depo({ gercek_hava_language: "ru" });
  g = ghDilGocuV96(d, ["ru-RU", "ru"]);
  ok(!g.gocEtti && d.m.get("gercek_hava_language") === "ru" && d.m.get("gh_dil_gocu_v96") === "tamam", "RU telefon → ru korunur, şerit yok");
  d = depo({ gercek_hava_language: "ru" });
  ghDilGocuV96(d, ["en-US", "en", "ru"]);
  ok(d.m.get("gercek_hava_language") === "ru", "dil listesinde Rusça olan (ikincil dil) → ru korunur");

  for (const dil of ["tr", "en", "de"]) {
    d = depo({ gercek_hava_language: dil });
    g = ghDilGocuV96(d, ["ru-RU"]);
    ok(!g.gocEtti && d.m.get("gercek_hava_language") === dil && d.m.get("gh_dil_gocu_v96") === "tamam", `bilinçli ${dil} tercihi göçte korunur`);
  }
  d = depo();
  g = ghDilGocuV96(d, ["en-US"]);
  ok(!g.gocEtti && d.m.get("gh_dil_gocu_v96") === "tamam" && !d.m.has("gercek_hava_language"), "temiz kullanıcı → yalnız göç işareti");
  const bozuk = { getItem() { throw new Error("erişim yok"); }, setItem() { throw new Error("erişim yok"); }, removeItem() {} };
  ok(ghDilGocuV96(bozuk, ["en"]).gocEtti === false, "depo erişilemezse çökmez");
}

// 4) Bağlantı dili yalnız oturuma
{
  const oturum = depo();
  const s = ghAdrestenDilAl("?lang=ru&utm_source=wa", oturum);
  ok(s && s.dil === "ru" && s.arama === "?utm_source=wa" && oturum.m.get("gh_oturum_dili") === "ru" && oturum.m.size === 1, "?lang=ru oturuma yazılır");
  ok(ghAdrestenDilAl("?lang=xx", depo()) === null && ghAdrestenDilAl("?lang=ru&lang=en", depo()) === null, "geçersiz / çift parametre yok sayılır");
}

// 5) Geçmiş dönüşü: dil oturuma, kalıcı kayda değil
{
  const kalici = depo(), oturum = depo();
  const s = ghGecmistenDonusuAl("#v=1&from=gecmis&lang=ru&theme=winter", kalici, oturum);
  ok(s.kabul && oturum.m.get("gh_oturum_dili") === "ru" && !kalici.m.has("gercek_hava_language") && kalici.m.get("gh_theme_preference") === "winter",
    "Geçmiş dönüş dili oturuma; tema yine kalıcı");
  const s2 = ghGecmistenDonusuAl("#v=1&from=gecmis&lang=en", depo(), null);
  ok(s2.kabul, "oturum deposu yoksa dönüş yine kabul edilir");
}

// 6) Statik sözleşme: tüm dil kararları tek fonksiyondan; kalıcı yazım yalnız elle seçimde
{
  ok(html.indexOf("function ghDilGocuV96(") < html.indexOf("v10.8.00: Mevsimsel Tema Anti-FOUC"), "göç <head>'de, ana betikten önce");
  const bas = html.indexOf("window.__ghDilGocu = ghDilGocuV96(");
  ok(bas > 0 && bas < html.indexOf("if (ghGecmistenDonusuAl(location.hash"), "göç, Geçmiş dönüşünden ve bağlantı dilinden önce çalışır");
  ok(/try \{ dil = ghDilKarariOku\(\)\.dil; \} catch \(e\) \{\}\s*if \(dil === "ru"\) document\.write/.test(html), "Rusça sözlük yükleyicisi ghDilKarariOku okur");
  ok(/function detectInitialLanguage\(\) \{[\s\S]{0,500}const karar = typeof ghDilKarariOku === "function" \? ghDilKarariOku\(\)/.test(html), "detectInitialLanguage ghDilKarariOku okur");
  ok(/const karar = ghDilKarariOku\(\);\s*if \(karar\.dil === "ru" && activeLanguage !== "ru"\) applyLanguage\("ru", \{ persist: false \}\);\s*ghDilSeridiKur\(karar\);/.test(html),
    "dil denetleyicisi aynı kararla Rusçaya geçer ve şeridi kurar");
  const kaliciYazimlar = html.match(/setItem\((LANGUAGE_STORAGE_KEY|"gercek_hava_language")/g) || [];
  ok(kaliciYazimlar.length === 1 && /if \(persist\) \{\s*localStorage\.setItem\(LANGUAGE_STORAGE_KEY, activeLanguage\);\s*\/\/[^\n]*\n\s*try \{ sessionStorage\.removeItem\("gh_oturum_dili"\)/.test(html),
    `kalıcı dil yazımı tek yerde (applyLanguage persist) ve oturum dilini siler (bulunan ${kaliciYazimlar.length})`);
  ok(/select\.addEventListener\("change", event => applyLanguage\(event\.target\.value\)\)/.test(html), "dil seçici elle seçimdir (persist varsayılan)");
  ok(/<div id="ghDilSeridi"[^>]*hidden[^>]*data-gh-ceviri-hazir/.test(html), "şerit başlangıçta gizli ve çeviri motoru dışında");
  ok(html.indexOf('id="ghDilSeridi"') < html.indexOf('id="appCardStack"'), "şerit kart yığınının dışında (sıralama/parıltı onu işlemez)");
  ok(/#ghDilSeridi\[hidden\] \{ display: none !important; \}/.test(html), "hidden şerit görünmez");
  ok(/function ghDilSeridiTuru\(karar\) \{[\s\S]{0,900}sessionStorage\.getItem\("gh_dil_gocu_sayildi"\)[\s\S]{0,120}if \(sayildi === "1"\) return "goc";/.test(html),
    "göç şeridi oturum başına sayılır (yenileme / SW yeniden yüklemesi hakkı yemez)");
  ok(/location\.replace\("\/\?lang=ru"\)/.test(fs.readFileSync(path.join(kok, "ru", "index.html"), "utf8")), "/ru/ hâlâ /?lang=ru adresine yönlendirir");
}

// 7) Şerit metinleri dört dilde eksiksiz
{
  const bas = html.indexOf("const GH_DIL_SERIDI_METIN = {");
  const son = html.indexOf("\n};", bas);
  const metin = new Function(`${html.slice(bas, son + 3)}; return GH_DIL_SERIDI_METIN;`)();
  for (const B of ["tr", "en", "de", "ru"]) {
    const m = metin[B];
    for (const alan of ["baglanti", "devam", "kalsin", "goc", "tamam", "kapat", "bolge"]) ok(typeof m[alan] === "string" && m[alan].trim(), `${B}.${alan} dolu`);
    for (const L of ["tr", "en", "de", "ru"]) ok(m.ad[L] && m.baglanti.replace("{ad}", m.ad[L]).indexOf("{") < 0, `${B} mesajı ${L} adıyla kurulur`);
    if (B !== "tr") ok(!/[çğışÇĞİŞ]/.test(Object.values(m).filter(v => typeof v === "string").join(" ")), `${B} şerit metninde Türkçe harf yok`);
  }
  ok(metin.ru.devam === "Продолжить на русском", "göç şeridindeki Rusça geri alma düğmesi");
}

if (hatalar.length) {
  console.error(`dil-baglanti-v10.8.96: ${hatalar.length} HATA / ${kontrol}`);
  for (const h of hatalar) console.error("  ✗ " + h);
  process.exit(1);
}
console.log(`dil-baglanti-v10.8.96: ${kontrol} kontrol geçti.`);
assert.ok(kontrol > 60);
