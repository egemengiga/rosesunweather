#!/usr/bin/env node
/* v10.8.19 — BOOTSTRAP ICONS ALT KUME DERLEYICISI
 *
 * NEDEN VAR: Uygulama ikonlari `cdn.jsdelivr.net` uzerinden aliyordu. Bu
 * ucuncu bir kaynak demekti ve mobilde zincir suydu:
 *   DNS + TCP + TLS (yeni origin)  ->  bootstrap-icons.css (render engelleyici)
 *   -> CSS ayristirilir -> ICINDEKI woff2 adresi ogrenilir -> 130 KB font inilir
 * Yani ilk cizim, uzak bir sunucuya iki ardisik gidis-donus tamamlanmadan
 * bitemiyordu. 5G'de bant genisligi genis ama GECIKME hala gercek.
 *
 * NE YAPAR: bootstrap-icons 1.11.3'ten YALNIZ bu uygulamanin kullandigi
 * ikonlari iceren bir woff2 alt kumesi uretir ve onu, ikon kurallariyla
 * birlikte, data URI olarak index.html icine `gh-ikon-statik` blogu diye
 * gomer. 130 KB font ~6,5 KB'a iner; ucuncu kaynak ve iki gidis-donus
 * tamamen ortadan kalkar. Gorunum ayni ikon setinin ayni glifleridir.
 *
 * NE ZAMAN CALISTIRILIR: yeni bir `bi-*` ikonu kullanildiginda.
 * Unutulursa `tests/ikon-altkume-kapsama.test.cjs` kapisi commit'i durdurur.
 *
 * DIKKAT — DINAMIK IKON ADLARI: sinif adi kod icinde birlestirilerek
 * uretiliyorsa (`bi-${kosul ? "info" : "check"}-circle`) metin taramasi onu
 * goremez. Boyle her yer asagidaki DINAMIK_IKONLAR listesine ELLE yazilir;
 * kapi testi kaynaktaki dinamik desen sayisini da denetler.
 */
const fs = require("fs");
const path = require("path");
const subsetFont = require("subset-font");

const KOK = path.resolve(__dirname, "..");
const INDEX = path.join(KOK, "index.html");
const TABAN = "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/";
const BASLA = '<style id="gh-ikon-statik">';
const BITIR = "</style>";
const SADECE_KONTROL = process.argv.includes("--kontrol");

const KAYNAKLAR = ["index.html", "reality-cloud.js", "reality-precip.js", "suncalc.js"];

/* index.html:14019 — `bi-${dryRadarDbz ? "info" : "check"}-circle`
 * Iki olasi degerin ikisi de burada acikca yazilir. */
const DINAMIK_IKONLAR = ["bi-info-circle", "bi-check-circle"];

function ikonlariTopla() {
  const set = new Set(DINAMIK_IKONLAR);
  KAYNAKLAR.forEach((d) => {
    let metin = fs.readFileSync(path.join(KOK, d), "utf8");
    /* v10.8.20: HTML yorumlari sayilmaz. Bir yorumda anilan olu ikon adi
     * (ornegin kaldirilmis bir ikonun tarihcesi) alt kumeye girmemeli. */
    if (d.endsWith(".html")) metin = metin.replace(/<!--[\s\S]*?-->/g, "");
    (metin.match(/\bbi-[a-z0-9-]+/g) || []).forEach((t) => set.add(t));
  });
  set.delete("bi-");
  return [...set].sort();
}

(async () => {
  const istenen = ikonlariTopla();
  const cssMetni = await (await fetch(TABAN + "bootstrap-icons.css")).text();

  const harita = new Map();
  const re = /\.(bi-[a-z0-9-]+)::before\s*\{\s*content:\s*"\\([0-9a-fA-F]+)";?\s*\}/g;
  let m;
  while ((m = re.exec(cssMetni))) harita.set(m[1], m[2]);
  if (harita.size < 1500) throw new Error("bootstrap-icons.css beklenenden az ikon iceriyor: " + harita.size);

  const bulunan = istenen.filter((k) => harita.has(k));
  const bulunamayan = istenen.filter((k) => !harita.has(k));
  /* `bi-cloud-radar` bootstrap-icons 1.11.3'te YOKTUR (index.html:633).
   * Play CDN'li eski surumde de hicbir glif cizmiyordu; davranis aynen
   * korunuyor — burada sessizce atlanir, uydurma glif uretilmez. */
  if (bulunamayan.length) console.log("NOT: sette olmayan sinif(lar) atlandi:", bulunamayan.join(", "));

  const metin = bulunan.map((k) => String.fromCodePoint(parseInt(harita.get(k), 16))).join("");
  const woff2 = Buffer.from(await (await fetch(TABAN + "fonts/bootstrap-icons.woff2")).arrayBuffer());
  const altKume = await subsetFont(woff2, metin, { targetFormat: "woff2" });

  const dataUri = "data:font/woff2;base64," + altKume.toString("base64");
  const kurallar = bulunan.map((k) => "." + k + '::before{content:"\\' + harita.get(k) + '"}').join("");
  const css =
    '@font-face{font-family:"bootstrap-icons";font-display:block;font-style:normal;font-weight:400;' +
    'src:url("' + dataUri + '") format("woff2")}' +
    '.bi::before,[class^="bi-"]::before,[class*=" bi-"]::before{display:inline-block;' +
    "font-family:bootstrap-icons!important;font-style:normal;font-weight:400!important;font-variant:normal;" +
    "text-transform:none;line-height:1;vertical-align:-.125em;-webkit-font-smoothing:antialiased;" +
    "-moz-osx-font-smoothing:grayscale}" +
    kurallar;

  const html = fs.readFileSync(INDEX, "utf8");
  const basIdx = html.indexOf(BASLA);
  let yeni;
  if (basIdx === -1) {
    const hedef = html.lastIndexOf("</head>");
    if (hedef === -1) throw new Error("</head> bulunamadi");
    yeni = html.slice(0, hedef) + "  " + BASLA + css + BITIR + "\n" + html.slice(hedef);
  } else {
    const sonIdx = html.indexOf(BITIR, basIdx);
    if (sonIdx === -1) throw new Error("gh-ikon-statik blogu kapanmamis");
    yeni = html.slice(0, basIdx + BASLA.length) + css + html.slice(sonIdx);
  }

  if (SADECE_KONTROL) {
    /* Font alt kumesi ikili cikti oldugu icin bayt bayt karsilastirma
     * kirilgan olur (harfbuzz surumu degisebilir). Kontrol modunda yalniz
     * IKON KAPSAMASI denetlenir; bayt esitligi aranmaz. */
    const gomulu = basIdx === -1 ? "" : html.slice(basIdx, html.indexOf(BITIR, basIdx));
    const eksik = bulunan.filter((k) => !gomulu.includes("." + k + "::before"));
    if (basIdx === -1) { console.error("BULGU: gh-ikon-statik blogu YOK."); process.exit(1); }
    if (eksik.length) { console.error("BULGU: gomulu ikon CSS'inde eksik:", eksik.join(", ")); process.exit(1); }
    console.log("TAMAM: " + bulunan.length + " ikon gomulu ve eksiksiz.");
    process.exit(0);
  }

  fs.writeFileSync(INDEX, yeni);
  console.log(
    "YAZILDI: " + bulunan.length + " ikon · woff2 " + woff2.length + " -> " + altKume.length +
    " bayt · gomulu CSS " + css.length + " bayt."
  );
})().catch((e) => { console.error("HATA:", e.message); process.exit(1); });
