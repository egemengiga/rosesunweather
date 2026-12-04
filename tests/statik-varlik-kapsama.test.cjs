#!/usr/bin/env node
/* v10.8.19 — STATIK VARLIK KAPSAMA KAPISI (bakimi yapilan, surumsuz kapi)
 *
 * NEDEN VAR: v10.8.19'da Tailwind Play CDN ve jsdelivr bootstrap-icons
 * kaldirildi; ikisinin ciktisi da index.html icine gomulu bloklara alindi.
 * Bunun TEK riski sudur: Play CDN calisma aninda HER sinif icin CSS uretirdi;
 * gomulu blok ise DERLEME aninda uretilmis sabit bir metindir. Yani bir ajan
 * index.html icine yeni bir Tailwind sinifi (ornegin `text-rose-400`) yazip
 * `scripts/tailwind-statik-derle.cjs` calistirmayi unutursa, o sinif
 * SESSIZCE stilsiz kalir — sayfa patlamaz, sadece yanlis gorunur.
 * Sessiz bozulma bu projede en pahali hata turudur; bu yuzden kapi mekaniktir.
 *
 * NE DENETLER:
 *   1. Iki gomulu blok var mi ve dolu mu
 *   2. Kaldirilan iki ucuncu kaynak gercekten geri gelmemis mi (yorumlar haric)
 *   3. Kaynakta gecen her Tailwind sinifinin gomulu CSS'te karsiligi var mi
 *   4. Kullanilan her `bi-*` ikonunun gomulu alt kumede glifi var mi
 *   5. Ikon fontu data URI olarak gomulu mu (disariya font istegi kalmamis mi)
 *
 * Ag gerektirmez, derleyici calistirmaz; pre-commit kapisina baglanabilir.
 */
const fs = require("fs");
const path = require("path");

/* GH_KOK: yalniz bu kapinin NEGATIF KONTROLU icin vardir — kasitli bozulmus
 * bir kopya uzerinde kapinin gercekten kirmizi yandigi boylece olculur.
 * Uretimde kullanilmaz; verilmezse reponun kendisi denetlenir. */
const KOK = process.env.GH_KOK ? path.resolve(process.env.GH_KOK) : path.resolve(__dirname, "..");
/* GH_INDEX_HTML_PATH: pre-commit hook'unun yerlesik sozlesmesi — kapi calisma
 * agacini degil STAGE EDILEN kopyayi denetlesin diye (i18n-leak ve
 * mevsimsel-tema testleriyle ayni kullanim). */
const INDEX = process.env.GH_INDEX_HTML_PATH
  ? path.resolve(process.env.GH_INDEX_HTML_PATH)
  : path.join(KOK, "index.html");
const html = fs.readFileSync(INDEX, "utf8");

/* v10.8.20 — SINIF/IKON TARAMASI HTML YORUMLARINI SAYMAZ.
 *
 * Tarayicilar kaba: ham metinde `bi-*` veya `class="..."` gorunce kullanildi
 * sanarlar. Oysa bir yorumun icindeki sinif adi HICBIR SEY cizmez. v10.8.20'de
 * olu `bi-cloud-radar` ikonu gercek isaretlemeden kaldirilip yerine `bi-radar`
 * kondu, ama ESKI adi aciklama yorumunda anildi — kapi da onu hala kullaniliyor
 * sandi. Ayni tuzak `</style>` cikaricilarinda da yasanmisti: kaba bir cikarici
 * prose ile kodu ayirt etmez.
 * Ayiklamanin guvenli oldugu OLCULDU: 18 acilis / 18 kapanis dengeli, class
 * token sayisi 376 -> 376 (hicbir gercek sinif yorumda yasamiyor), ikon 62 -> 61
 * (tek fark, yalniz yorumda gecen olu ad). */
const htmlYorumsuz = html.replace(/<!--[\s\S]*?-->/g, "");

let gecen = 0;
const bulgular = [];
function kontrol(ad, kosul, ayrinti) {
  if (kosul) { gecen++; return; }
  bulgular.push(ad + (ayrinti ? " — " + ayrinti : ""));
}

function blok(id) {
  const bas = html.indexOf('<style id="' + id + '">');
  if (bas === -1) return null;
  const icBas = html.indexOf(">", bas) + 1;
  const son = html.indexOf("</style>", icBas);
  return son === -1 ? null : html.slice(icBas, son);
}

// ---------------------------------------------------------------- 1) bloklar
const tw = blok("gh-tailwind-statik");
const ikon = blok("gh-ikon-statik");
kontrol("gh-tailwind-statik blogu var", tw !== null);
kontrol("gh-ikon-statik blogu var", ikon !== null);
kontrol("gomulu Tailwind CSS dolu", tw !== null && tw.length > 20000, tw ? tw.length + " bayt" : "yok");
kontrol("gomulu ikon CSS dolu", ikon !== null && ikon.length > 5000, ikon ? ikon.length + " bayt" : "yok");
if (tw === null || ikon === null) { rapor(); process.exit(1); }

// ------------------------------------------------- 2) ucuncu kaynaklar geri gelmis mi
const yorumsuz = htmlYorumsuz;
kontrol("Tailwind Play CDN geri gelmemis", !yorumsuz.includes("cdn.tailwindcss.com"),
  "407 KB senkron JS; kaldirilmasi bu surumun ana performans kazancidir");
/* v10.9.05: Piper TEST pilotu (gh-piper-ses) jsdelivr'i YALNIZ kullanici yuksek kaliteli sesi secip
 * Uygula dediginde, worker icinden, SHA-256 dogrulamali fetch ile kullanir: sayfa acilisinda istek yok,
 * render engellemez. Kapinin amaci (bootstrap-icons <link> / ucuncu origin acilis yuku) korunur: o modul
 * blogu disinda jsdelivr adresi olmamali; hicbir yerde jsdelivr <link>/<script src> ve bootstrap-icons yolu olmamali. */
const piperBas = yorumsuz.indexOf('<script id="gh-piper-ses">');
const piperDisi = piperBas < 0 ? yorumsuz : yorumsuz.slice(0, piperBas) + yorumsuz.slice(yorumsuz.indexOf("</script>", piperBas));
kontrol("jsdelivr bootstrap-icons geri gelmemis", !piperDisi.includes("cdn.jsdelivr.net") &&
  !/<(?:link|script)[^>]+cdn\.jsdelivr\.net/i.test(yorumsuz) && !/jsdelivr\.net\/npm\/bootstrap-icons/i.test(yorumsuz),
  "ucuncu origin + render engelleyici CSS + 130 KB font demektir");

// -------------------------------------------------- 3) Tailwind sinif kapsamasi
/* Gomulu CSS'teki sinif adlari (kacislar cozulmus halde). */
const cssSiniflari = new Set();
(tw.match(/\.((?:\\.|[A-Za-z0-9_-])+)/g) || []).forEach((m) => {
  cssSiniflari.add(m.slice(1).replace(/\\(.)/g, "$1"));
});
/* Ad uzaylari: `text`, `bg`, `p`, `grid-cols` ... Yalniz bu ailelerden gelen
 * bir sinif eksikse bulgu yazilir; `glass`, `hide-scroll` gibi uygulamanin
 * kendi sinifleri dogal olarak Tailwind ciktisinda yoktur ve elenir. */
const adUzaylari = new Set();
cssSiniflari.forEach((s) => {
  const t = s.replace(/^-/, "");
  adUzaylari.add(t.split("-")[0]);
});

function temelAd(token) {
  // `md:hover:bg-x` -> `bg-x` ; `!p-2` -> `p-2` ; `group-hover:text-y` -> `text-y`
  let t = token;
  while (/^[a-z0-9@[\]./_-]+:/.test(t)) t = t.slice(t.indexOf(":") + 1);
  return t.replace(/^!/, "");
}

const kaynakTokenlari = new Set();
const classRe = /class=(?:"([^"]*)"|\\"([^\\"]*)\\")/g;
let m;
while ((m = classRe.exec(htmlYorumsuz))) {
  /* 19.09.2026: `${...}` iceren nitelik eskiden TAMAMEN atlaniyordu (608'in 18'i);
   * AGY'nin rozetleri gibi `mt-1.5 px-1.5 ${stil}` kaliplarindaki statik
   * siniflar hic denetlenmiyordu. Artik yalniz ara deger cikarilir. */
  const ham = (m[1] || m[2] || "").replace(/\$\{[^}]*\}/g, " ");
  ham.split(/\s+/).forEach((t) => { if (t && !/[${}]/.test(t)) kaynakTokenlari.add(t); });
}
const atamaRe = /(?:className\s*=\s*|classList\.(?:add|toggle|remove)\()\s*"([^"]+)"/g;
while ((m = atamaRe.exec(htmlYorumsuz))) {
  m[1].split(/\s+/).forEach((t) => { if (t) kaynakTokenlari.add(t); });
}

/* OLU SINIFLAR — Tailwind'de karsiligi olmayan, dolayisiyla hicbir stil
 * uretmeyen siniflar icin muafiyet listesi. SU AN BOS.
 *
 * v10.8.19'da burada `border-sky-850/40` vardi (index.html, #aiWeatherSummary):
 * Tailwind sky paletinde 850 tonu YOKTUR (50..800, 900, 950), yani kutu
 * `border` yuzunden cerceveliydi ama rengi varsayilanda kaliyordu. O tur
 * performans isiydi, gorunum degistirmek kapsam disindaydi; maintainer'e bildirildi
 * ve v10.8.20'de onun onayiyla `border-sky-800/40` yapildi (uygulamada zaten
 * bes yerde kullanilan ton).
 *
 * Buraya bir sinif eklemek, onun EKRANDA HICBIR SEY YAPMADIGINI kabul etmek
 * demektir. Gerekcesi yazilmadan eklenmez. */
const OLU_SINIFLAR = new Set([]);

const eksikSiniflar = [];
kaynakTokenlari.forEach((token) => {
  if (token.startsWith("bi-") || token === "bi") return;
  if (OLU_SINIFLAR.has(token)) return;
  const temel = temelAd(token);
  if (!temel || cssSiniflari.has(token) || cssSiniflari.has(temel)) return;
  const aile = temel.replace(/^-/, "").split("-")[0];
  if (!adUzaylari.has(aile)) return; // uygulamanin kendi sinifi, Tailwind degil
  eksikSiniflar.push(token);
});
kontrol("her Tailwind sinifinin gomulu karsiligi var", eksikSiniflar.length === 0,
  eksikSiniflar.length
    ? eksikSiniflar.sort().join(", ") + "  ->  node scripts/tailwind-statik-derle.cjs"
    : kaynakTokenlari.size + " token tarandi");

// ---------------------------------------- 3b) FAZLA (hayalet) sinif — v10.8.23
/* 19.09.2026 (Server bug avi B5/B6/B7): derleyici eskiden kendi gomulu blogunu
 * da tariyordu; `.px-1\.5` gibi kacisli seciciler kaynakta HIC olmayan
 * siniflar (`px-1`) uretiyordu — HEAD'de 42 sinif / 3.292 B. Bu kapi yalniz
 * EKSIK ariyordu, FAZLA'yi goremiyordu; `--kontrol` ise ag (npm) istedigi icin
 * pre-commit'e baglanmamisti. Bu kontrol AGSIZDIR: bloktaki her secici sinifin
 * bloğun DISINDAKI kaynak metninde (derleyicinin taradigi dosyalar, ham metin)
 * bagimsiz bir token olarak gecmesini ister. */
{
  const cssKacisCoz = (s) => s
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\\(.)/g, "$1");
  const secicilerMetni = (() => {
    /* Preflight yorumlarindaki URL'ler (github.com/mozilla/...) secici sanilmasin. */
    let t = tw.replace(/\/\*[\s\S]*?\*\//g, "");
    for (let i = 0; i < 6; i++) t = t.replace(/\{[^{}]*\}/g, "{}");
    return t;
  })();
  const blokSiniflari = new Set();
  (secicilerMetni.match(/\.((?:\\[0-9a-fA-F]{1,6}\s?|\\.|[A-Za-z0-9_-])+)/g) || []).forEach((x) => {
    blokSiniflari.add(cssKacisCoz(x.slice(1)));
  });
  const blokBas = html.indexOf('<style id="gh-tailwind-statik">');
  const blokSon = html.indexOf("</style>", blokBas);
  const kaynakMetni = html.slice(0, blokBas) + html.slice(blokSon) + "\n" +
    ["reality-cloud.js", "reality-precip.js", "reality-fog.js", "reality-lightning.js", "suncalc.js"]
      .map((f) => fs.readFileSync(path.join(KOK, f), "utf8")).join("\n");
  const kacir = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const fazla = [...blokSiniflari].filter((s) =>
    !new RegExp("(?<![A-Za-z0-9_\\-.\\/\\[:])" + kacir(s) + "(?![A-Za-z0-9_\\-.\\/\\[%])").test(kaynakMetni));
  kontrol("gomulu blokta kaynakta olmayan (hayalet) sinif yok", fazla.length === 0,
    fazla.length
      ? fazla.length + " sinif: " + fazla.sort().slice(0, 12).join(", ") + (fazla.length > 12 ? " ..." : "") +
        "  ->  node scripts/tailwind-statik-derle.cjs (derleyici kendi blogunu taramamali)"
      : blokSiniflari.size + " secici sinif kaynakta bulundu");
}

// ------------------------------------------------------------ 4) ikon kapsamasi
/* bootstrap-icons 1.11.3'te BULUNMAYAN ikon siniflari icin muafiyet listesi.
 * SU AN BOS.
 *
 * v10.8.19'da burada `bi-cloud-radar` vardi: yazildigi gunden beri hicbir glif
 * cizmeyen, sette hic var olmamis bir ad. v10.8.20'de gercek bir ikonla
 * (`bi-radar`) degistirildi. Eski ad yalniz aciklama yorumunda anildigi icin
 * de listeye gerek kalmadi — tarama artik yorumlari saymiyor. */
const SETTE_OLMAYANLAR = new Set([]);
const kullanilanIkonlar = new Set();
[htmlYorumsuz,
  fs.readFileSync(path.join(KOK, "reality-cloud.js"), "utf8"),
  fs.readFileSync(path.join(KOK, "reality-precip.js"), "utf8"),
  fs.readFileSync(path.join(KOK, "reality-fog.js"), "utf8"),
  fs.readFileSync(path.join(KOK, "reality-lightning.js"), "utf8"),
  fs.readFileSync(path.join(KOK, "suncalc.js"), "utf8")]
  .forEach((metin) => {
    (metin.match(/\bbi-[a-z0-9-]+/g) || []).forEach((t) => kullanilanIkonlar.add(t));
  });
// Kod icinde birlestirilerek uretilen ikon adlari (bkz. scripts/ikon-altkume-derle.cjs)
["bi-info-circle", "bi-check-circle"].forEach((t) => kullanilanIkonlar.add(t));

const eksikIkonlar = [...kullanilanIkonlar].filter(
  (k) => !SETTE_OLMAYANLAR.has(k) && !ikon.includes("." + k + "::before")
);
kontrol("her kullanilan ikonun glifi gomulu", eksikIkonlar.length === 0,
  eksikIkonlar.length
    ? eksikIkonlar.join(", ") + "  ->  node scripts/ikon-altkume-derle.cjs"
    : kullanilanIkonlar.size - SETTE_OLMAYANLAR.size + " ikon gomulu");

/* Dinamik ikon adi uretimi yeni bir yerde ortaya cikarsa derleyicinin elle
 * tutulan listesi eksik kalir. Kaynaktaki dinamik desen sayisi sabitlenmistir. */
const dinamikDesenler = (htmlYorumsuz.match(/bi-\$\{/g) || []).length;
kontrol("dinamik ikon adi ureten yer sayisi degismemis", dinamikDesenler === 1,
  dinamikDesenler + " adet bulundu, beklenen 1 (index.html icindeki info/check-circle). " +
  "Yeni bir tane eklendiyse scripts/ikon-altkume-derle.cjs icindeki DINAMIK_IKONLAR listesine yaz.");

// ------------------------------------------------------- 5) font gercekten gomulu
kontrol("ikon fontu data URI olarak gomulu", ikon.includes("src:url(\"data:font/woff2;base64,"),
  "disariya font istegi kalmamali");
kontrol("ikon @font-face tek ve woff2", (ikon.match(/@font-face/g) || []).length === 1);

function rapor() {
  console.log("=== STATIK VARLIK KAPSAMA KAPISI ===");
  console.log("GECEN : " + gecen);
  console.log("BULGU : " + bulgular.length);
  bulgular.forEach((b) => console.log("  ! " + b));
}
rapor();
process.exit(bulgular.length ? 1 : 0);
