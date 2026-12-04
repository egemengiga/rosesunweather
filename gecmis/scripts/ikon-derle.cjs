#!/usr/bin/env node
/* RoseSun Weather · Geçmiş — Bootstrap Icons alt küme derleyicisi.
 *
 * Ana uygulamanın scripts/ikon-altkume-derle.cjs yöntemiyle aynı: bootstrap-
 * icons 1.11.3'ten YALNIZ geçmiş sayfasının kullandığı ikonları içeren bir
 * woff2 alt kümesi üretir ve onu data: URI olarak `history-icons.css`
 * dosyasına yazar. Çalışma anında CDN / üçüncü kaynak yoktur.
 *
 * NE ZAMAN: gecmis/ altındaki HTML/JS'e yeni bir `bi-*` ikonu eklendiğinde.
 *   node gecmis/scripts/ikon-derle.cjs            # derle (ağ + subset-font)
 *   node gecmis/scripts/ikon-derle.cjs --kontrol  # ağsız kapsam denetimi
 * Dinamik olarak birleştirilen ikon adı YOKTUR; WMO tablosundaki adlar
 * düz metin olarak yazılıdır, böylece metin taraması hepsini görür.
 */
const fs = require("fs");
const path = require("path");

const KOK = path.resolve(__dirname, "..");
const CIKTI = path.join(KOK, "history-icons.css");
const TABAN = "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/";
const SADECE_KONTROL = process.argv.includes("--kontrol");

function kaynaklar() {
  const list = [path.join(KOK, "index.html")];
  for (const f of fs.readdirSync(path.join(KOK, "js"))) if (f.endsWith(".js")) list.push(path.join(KOK, "js", f));
  return list;
}

function ikonlariTopla() {
  const set = new Set();
  for (const dosya of kaynaklar()) {
    let metin = fs.readFileSync(dosya, "utf8");
    if (dosya.endsWith(".html")) metin = metin.replace(/<!--[\s\S]*?-->/g, "");
    // Yorum satırlarındaki örnek adlar sayılmaz.
    if (dosya.endsWith(".js")) metin = metin.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const ad of metin.match(/\bbi-[a-z0-9-]+/g) || []) set.add(ad);
  }
  set.delete("bi-");
  return [...set].sort();
}

function mevcutKurallar() {
  if (!fs.existsSync(CIKTI)) return new Set();
  const css = fs.readFileSync(CIKTI, "utf8");
  return new Set([...css.matchAll(/\.(bi-[a-z0-9-]+)::before/g)].map(m => m[1]));
}

(async () => {
  const istenen = ikonlariTopla();
  if (SADECE_KONTROL) {
    const var_ = mevcutKurallar();
    const eksik = istenen.filter(k => !var_.has(k));
    const fazla = [...var_].filter(k => !istenen.includes(k));
    if (eksik.length || fazla.length) {
      console.error("IKON KAPSAMI TUTARSIZ.", eksik.length ? `Eksik: ${eksik.join(", ")}` : "", fazla.length ? `Fazla: ${fazla.join(", ")}` : "");
      process.exit(1);
    }
    console.log(`ikon kapsami tamam: ${istenen.length} ikon`);
    return;
  }
  // subset-font repo kökünde (npm i --no-save subset-font) ya da GH_NODE_MODULES_ROOT
  // ile gösterilen bir checkout'ta aranır; worktree'lerde node_modules yoktur.
  const aramaYollari = [path.resolve(KOK, ".."), process.cwd(), process.env.GH_NODE_MODULES_ROOT].filter(Boolean);
  const subsetFont = require(require.resolve("subset-font", { paths: aramaYollari }));
  const cssMetni = await (await fetch(TABAN + "bootstrap-icons.css")).text();
  const harita = new Map();
  const re = /\.(bi-[a-z0-9-]+)::before\s*\{\s*content:\s*"\\([0-9a-fA-F]+)";?\s*\}/g;
  let m;
  while ((m = re.exec(cssMetni))) harita.set(m[1], m[2]);
  if (harita.size < 1500) throw new Error("bootstrap-icons.css beklenenden az ikon iceriyor: " + harita.size);
  const bulunamayan = istenen.filter(k => !harita.has(k));
  if (bulunamayan.length) throw new Error("sette olmayan ikon: " + bulunamayan.join(", "));
  const metin = istenen.map(k => String.fromCodePoint(parseInt(harita.get(k), 16))).join("");
  const woff2 = Buffer.from(await (await fetch(TABAN + "fonts/bootstrap-icons.woff2")).arrayBuffer());
  const altKume = await subsetFont(woff2, metin, { targetFormat: "woff2" });
  const kurallar = istenen.map(k => "." + k + '::before{content:"\\' + harita.get(k) + '"}').join("\n");
  const css =
    "/* Uretilmis dosya — elle duzenlemeyin. Kaynak: gecmis/scripts/ikon-derle.cjs\n" +
    " * bootstrap-icons 1.11.3 (MIT) alt kumesi, " + istenen.length + " ikon. */\n" +
    '@font-face{font-family:"bootstrap-icons";font-display:block;font-style:normal;font-weight:400;' +
    'src:url("data:font/woff2;base64,' + altKume.toString("base64") + '") format("woff2")}\n' +
    '.bi::before,[class^="bi-"]::before,[class*=" bi-"]::before{display:inline-block;font-family:bootstrap-icons!important;' +
    "font-style:normal;font-weight:400!important;font-variant:normal;text-transform:none;line-height:1;vertical-align:-.125em;" +
    "-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}\n" + kurallar + "\n";
  fs.writeFileSync(CIKTI, css);
  console.log(`history-icons.css yazildi: ${istenen.length} ikon, font ${altKume.length} bayt`);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
