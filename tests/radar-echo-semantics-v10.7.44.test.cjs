// v10.7.44 — Radar eko siddeti ve model/gozlem ayrimi metin kilitleri.
//
// Neden: Araba yikama paneli dBZ'ye HIC bakmayan bir else dalindan
// "guclu yagis ekosu" diyordu; Ornekli/Bandirma'da 21 dBZ zayif eko "guclu"
// olarak sunuldu. Ayni turda yagis karar paneli "Su an olculebilir yagis yok"
// derken alt satirda radar ekosu bildiriyordu.
//
// Bu test siddet siniflandirmasini ve celiskisiz metni kilitler.
// Karar motoru ve esikler bu testin konusu DEGILDIR.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
const hatalar = [];
const kontrol = (b, k, ek) => { if (!k) hatalar.push(b + (ek ? "\n    " + ek : "")); };

// --- fonksiyonlari izole calistir -----------------------------------------
const cls = html.match(/function radarEchoStrengthClass[\s\S]*?\n\}/);
const sen = html.match(/function radarEchoSentence[\s\S]*?\n\}/);
const dry = html.match(/function localizedDryEnsembleMessage[\s\S]*?\n\}/);
assert.ok(cls && sen && dry, "v10.7.44 fonksiyonlari bulunamadi");

const sandbox = {};
Function(`
  const RAINVIEWER_ECHO_DBZ = 18, RAINVIEWER_HEAVY_DBZ = 44;
  const SUPPORTED_LANGUAGES = ["tr","en","de"];
  let activeLanguage = "tr";
  const activeLocale = "tr-TR";
  const translateUiText = t => t;
  ${cls[0]}
  ${sen[0]}
  this.radarEchoStrengthClass = radarEchoStrengthClass;
  this.radarEchoSentence = radarEchoSentence;
`).call(sandbox);
const { radarEchoStrengthClass, radarEchoSentence } = sandbox;

// --- 1) Siddet siniflandirmasi --------------------------------------------
const beklenen = [[10,null],[17,null],[18,"weak"],[21,"weak"],[29,"weak"],
                  [30,"moderate"],[43,"moderate"],[44,"heavy"],[55,"heavy"]];
for (const [dbz, exp] of beklenen) {
  kontrol(`radarEchoStrengthClass(${dbz}) yanlis`, radarEchoStrengthClass(dbz) === exp,
    `beklenen: ${exp}, donen: ${radarEchoStrengthClass(dbz)}`);
}
kontrol("gecersiz dBZ null donmeli", radarEchoStrengthClass(null) === null && radarEchoStrengthClass(NaN) === null);

// --- 2) ANA KILIT: zayif eko ASLA "guclu" denmemeli ------------------------
for (const dbz of [18, 21, 25, 29]) {
  for (const [dil, gucluKelime] of [["tr", /güçlü/i], ["en", /strong/i], ["de", /stark/i]]) {
    const c = radarEchoSentence(dbz, dil);
    kontrol(`${dbz} dBZ (${dil}) "guclu" olarak sunuluyor -- v10.7.44 regresyonu`,
      !gucluKelime.test(c), `uretilen: ${c}`);
  }
}

// --- 3) Gercekten guclu eko "guclu" demeye devam etmeli --------------------
kontrol("44 dBZ (tr) guclu dememis", /güçlü/i.test(radarEchoSentence(44, "tr")));
kontrol("50 dBZ (en) strong dememis", /strong/i.test(radarEchoSentence(50, "en")));
kontrol("60 dBZ (de) stark dememis", /stark/i.test(radarEchoSentence(60, "de")));

// --- 4) Esik altinda cumle uretilmemeli -----------------------------------
kontrol("esik alti eko icin cumle uretiliyor", radarEchoSentence(12, "tr") === "");

// --- 5) i18n: EN/DE cumlelerinde Turkce sizinti olmamali -------------------
for (const dbz of [21, 35, 50]) {
  for (const dil of ["en", "de"]) {
    const c = radarEchoSentence(dbz, dil);
    kontrol(`${dil} cumlesinde Turkce karakter (${dbz} dBZ)`, !/[çğışÇĞİŞ]/.test(c), `uretilen: ${c}`);
  }
}

// --- 6) Celiskili "olculebilir yagis yok" metni geri donmemeli -------------
kontrol("kuru dal radarOccurrence farkindaligini kaybetmis",
  /radarDbz\s*=\s*null/.test(dry[0]) && /radarEchoStrengthLabel\(radarDbz\)/.test(dry[0]),
  "localizedDryEnsembleMessage radar bilgisini almiyor");
kontrol("rainBox kuru dali radar bilgisini gecirmiyor",
  /const dryRadarDbz = radarOccurrence \? radarDbz : null/.test(html));
kontrol("araba yikama hala dBZ'siz 'guclu' else dalini kullaniyor",
  !/:\s*translateUiText\("Canlı radar konum üzerinde güçlü yağış ekosu gösteriyor\."\);/.test(html),
  "dBZ'ye bakmayan else dali geri gelmis");

// --- 7) Atmosferik trend radar-only ayrimi --------------------------------
kontrol("rainConfirmedByRadarOnly bayragi yok", /rainConfirmedByRadarOnly/.test(html));
kontrol("radar-only basligi bagli degil",
  /rainConfirmedByRadarOnly\s*\n?\s*\?\s*"Radar ekosu görülürken/.test(html));

if (hatalar.length) {
  console.error("HATA: v10.7.44 radar eko semantigi denetimi basarisiz\n");
  hatalar.forEach(h => console.error("  - " + h));
  process.exit(1);
}
console.log("v10.7.44 radar echo semantics: PASS");
