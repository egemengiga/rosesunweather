#!/usr/bin/env node
/* v10.8.19 — TAILWIND STATIK DERLEYICI
 *
 * NEDEN VAR: Uygulama daha once `https://cdn.tailwindcss.com` (Play CDN)
 * kullaniyordu. Play CDN 407 KB'lik bir JS paketidir; <head> icinde SENKRON
 * calisir, once indirilip ayristirilmasi gerekir, sonra DOM'u tarayip CSS'i
 * TARAYICIDA uretir ve MutationObserver ile her DOM degisiminde yeniden
 * uretir. Bu uygulama 24 saatlik + 7 gunluk + onlarca karti surekli yeniden
 * cizdigi icin bu maliyet tekrar tekrar odeniyordu. Tailwind'in kendi
 * dokumantasyonu da Play CDN'i yalniz gelistirme icin onerir.
 *
 * NE YAPAR: Ayni Tailwind surumunu (3.4.17) derleme zamaninda calistirip
 * URETILEN CSS'i index.html icine `<style id="gh-tailwind-statik">` blogu
 * olarak gomer. Ciktinin gorunumu birebir aynidir; fark yalnizca isin
 * kullanicinin telefonunda degil burada yapilmasidir.
 *
 * NE ZAMAN CALISTIRILIR: index.html / reality-*.js icine YENI bir Tailwind
 * sinifi eklendiginde. Unutulursa `tests/statik-varlik-kapsama.test.cjs`
 * kapisi commit'i durdurur.
 *
 * v10.8.23 (19.09.2026) — DERLEYICI KENDI CIKTISINI TARAMAZ.
 * Tailwind content taramasi index.html'in TAMAMINI okuyordu; buna gomulu
 * `gh-tailwind-statik` blogu da dahildi. Kacisli secici (`.px-1\.5`,
 * `.border-cyan-500\/50`) tokenlara bolunup kaynakta HIC olmayan siniflar
 * uretiyordu (`px-1`, `border-cyan-500`). Olculdu: HEAD blogu 43.876 B,
 * blok bosaltilip derlenince 40.584 B; fark 42 hayalet sinif. Ustelik derleyici
 * tek geciste sabit noktaya varmiyordu: bir kez calistirmak `--kontrol`u
 * KIRMIZI birakiyordu (AGY'nin 18.09 WIP'i tam olarak buna takildi).
 * Artik blok icerigi cikarilmis bir kopya taranir.
 *
 * Kullanim: node scripts/tailwind-statik-derle.cjs [--kontrol]
 *   --kontrol : dosyayi degistirmez, gomulu blok guncel mi diye bakar.
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const KOK = path.resolve(__dirname, "..");
const INDEX = path.join(KOK, "index.html");
const TAILWIND_SURUM = "3.4.17";
const BASLA = '<style id="gh-tailwind-statik">';
const BITIR = "</style>";
const SADECE_KONTROL = process.argv.includes("--kontrol");

const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "gh-tw-"));
try {
  const konfig = path.join(gecici, "tailwind.config.js");
  /* Taranacak index.html: gomulu blogun ICI bos birakilmis kopya. */
  const hamHtml = fs.readFileSync(INDEX, "utf8");
  const blokBas = hamHtml.indexOf(BASLA);
  let taramaHtml = blokBas === -1
    ? hamHtml
    : hamHtml.slice(0, blokBas + BASLA.length) + hamHtml.slice(hamHtml.indexOf(BITIR, blokBas));
  /* v10.8.45: acik tema blogu da taranmaz. Icindeki kacisli secici
   * (`.bg-slate-900\/95`, `.hover\:bg-sky-500:hover`) ayni v10.8.23 hatasini
   * tekrar ederdi: tokenlara bolunup kaynakta olmayan siniflar uretirdi. */
  const ACIK_BASLA = '<style id="gh-acik-tema">';
  const acikBas = taramaHtml.indexOf(ACIK_BASLA);
  if (acikBas !== -1) {
    taramaHtml = taramaHtml.slice(0, acikBas + ACIK_BASLA.length) + taramaHtml.slice(taramaHtml.indexOf(BITIR, acikBas));
  }
  const taramaYolu = path.join(gecici, "index-tarama.html");
  fs.writeFileSync(taramaYolu, taramaHtml);
  const icerik = [
    taramaYolu,
    path.join(KOK, "reality-cloud.js"),
    path.join(KOK, "reality-precip.js"),
    path.join(KOK, "reality-fog.js"),
    path.join(KOK, "reality-lightning.js"),
    path.join(KOK, "suncalc.js")
  ];
  fs.writeFileSync(
    konfig,
    "module.exports = {\n" +
      "  content: " + JSON.stringify(icerik) + ",\n" +
      /* v10.9.03: Tailwind tarayicisi duz metindeki sozcukleri de sinif adayi sayar; v10.8.99
       * takip ekraninin EN metnindeki "help us grow." `.grow` uretti. Uygulamada `grow`
       * sinifi kullanilmiyor (kapsama kapisi bunu hayalet sayar); kullanilirsa eksik kapisi
       * yakalar ve buradan cikarilir. */
      "  blocklist: [\"grow\"],\n" +
      "  theme: { extend: {} },\n" +
      "  plugins: []\n" +
      "};\n"
  );
  const giris = path.join(gecici, "giris.css");
  fs.writeFileSync(giris, "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n");
  const cikti = path.join(gecici, "cikti.css");

  /* AUTOPREFIXER KULLANILMIYOR — denendi ve GERI ALINDI (17.09.2026, olcumle).
   * Play CDN ciktisini autoprefixer'dan gecirir, bu yuzden once "aynisini
   * yapalim" denildi. Sonuc ters cikti: autoprefixer bu ortamda
   * `-webkit-backdrop-filter` oneklerinin 4'unu birden DUSURDU (`remove: false`
   * verilmesine ragmen), yani `.glass` bulanikligi Safari'de kaybolabilirdi.
   * Sebep muhtemelen eskimis caniuse-lite verisi. Tailwind'in kendi varsayilan
   * ciktisi bu onekleri koruyor; risk/fayda acikca varsayilandan yana.
   * Geriye tek bilinen fark kaliyor: `transition-colors` Play CDN'de listesinde
   * `-webkit-text-decoration-color` de tasiyordu. Bu ozellik unprefixed
   * `text-decoration-color`in takma adidir ve o zaten listede; uygulamada
   * metin alt cizgi rengi zaten hicbir yerde gecislendirilmiyor. Gorunur
   * etkisi olculdu: yok. */
  fs.writeFileSync(path.join(gecici, "package.json"), '{"name":"gh-tw-derleme","private":true}\n');
  execFileSync(
    "npm",
    ["install", "--no-audit", "--no-fund", "--silent", "tailwindcss@" + TAILWIND_SURUM],
    { stdio: ["ignore", "ignore", "inherit"], cwd: gecici }
  );

  /* MINIFY KULLANILMIYOR — bilerek. `--minify` (cssnano) renkleri yeniden
   * yazar: olcumde `rgb(253 230 138 / 0.9)` -> `hsla(48,97%,77%,.9)` oldu ve
   * tarayicida rgb(253,230,139) diye geri okundu; yesil kanalda 1 birimlik
   * GERCEK kayma. Goz gormez ama "gorunum degismedi" iddiasi zedelenir.
   * Sikistirilmis boyut farki brotli sonrasi birkac KB'dir; degmez. */
  execFileSync(
    path.join(gecici, "node_modules", ".bin", "tailwindcss"),
    ["-c", konfig, "-i", giris, "-o", cikti],
    { stdio: ["ignore", "ignore", "inherit"], cwd: gecici }
  );

  const css = fs.readFileSync(cikti, "utf8").trim();
  const html = fs.readFileSync(INDEX, "utf8");

  const basIdx = html.indexOf(BASLA);
  let yeni;
  if (basIdx === -1) {
    /* Ilk yerlestirme: Play CDN'in enjekte ettigi <style> ile AYNI kaskad
     * konumuna, yani </head>'den hemen once koyulur. Olcumle dogrulandi:
     * Play CDN kendi style'ini uygulamanin kendi <style> blogundan SONRA
     * ekliyordu; sirayi degistirmek ayni ozgulluklu kurallarda gorunumu
     * degistirebilirdi. */
    const hedef = html.lastIndexOf("</head>");
    if (hedef === -1) throw new Error("</head> bulunamadi");
    yeni = html.slice(0, hedef) + "  " + BASLA + css + BITIR + "\n" + html.slice(hedef);
  } else {
    const sonIdx = html.indexOf(BITIR, basIdx);
    if (sonIdx === -1) throw new Error("gh-tailwind-statik blogu kapanmamis");
    yeni = html.slice(0, basIdx + BASLA.length) + css + html.slice(sonIdx);
  }

  /* process.exit() burada KULLANILMAZ: finally'deki temizlik atlanir ve her
   * --kontrol kosusu gecici dizinde ~16 MB node_modules birakir (19.09.2026'da
   * /tmp'de 8 adet, 128 MB olculdu). Cikis kodu exitCode ile verilir. */
  if (SADECE_KONTROL) {
    if (yeni === html) {
      console.log("TAMAM: gomulu Tailwind CSS guncel (" + css.length + " bayt).");
    } else {
      console.error("BULGU: gomulu Tailwind CSS guncel DEGIL.");
      console.error("Calistir: node scripts/tailwind-statik-derle.cjs");
      process.exitCode = 1;
    }
  } else if (yeni === html) {
    console.log("TAMAM: degisiklik yok (CSS " + css.length + " bayt).");
  } else {
    fs.writeFileSync(INDEX, yeni);
    console.log("YAZILDI: gomulu Tailwind CSS " + css.length + " bayt (tailwindcss@" + TAILWIND_SURUM + ").");
  }
} finally {
  fs.rmSync(gecici, { recursive: true, force: true });
}
