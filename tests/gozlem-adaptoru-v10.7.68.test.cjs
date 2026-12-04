/*
 * v10.7.68 — KAYNAKTAN BAĞIMSIZ YAĞIŞ GÖZLEM ADAPTÖRÜ KAPISI
 *
 * Bu katman RainViewer'ın karar motorunda doldurduğu ROLÜ dolduruyor. Onu
 * taklit etmiyor. Bu dosya iki sınıf hatayı kalıcı olarak kilitler:
 *
 *   1) dBZ / radar alanlarının geri sızması.
 *      H40B bir radar değildir; mikrodalga/IR tabanlı uydu yağış kestirimidir.
 *      Şemada radarDbz/radarNearDbz/radarTrend alanları NULL OLARAK BİLE
 *      bulunmamalıdır — null bir alan yıllar sonra "demek ki bir yerden dBZ
 *      çıkarıyorduk" diye okunur.
 *
 *   2) "Kaynak bilmiyor"un sessizce "kaynak kuru diyor"a dönüşmesi.
 *      unavailable / stale / out_of_coverage / no_source durumlarında wet
 *      ASLA false olmamalı, null olmalı. Bu tam olarak v10.7.66'daki hatanın
 *      sınıfıdır: kaynak yokken karar motoruna sıfır oy gidiyordu.
 *
 * Çalıştırma: node tests/gozlem-adaptoru-v10.7.68.test.cjs
 */

const fs = require("fs");
const vm = require("vm");
const path = require("path");
const R = require(path.join(__dirname, "..", "reality-precip.js"));

let bulgular = [];
let sayac = 0;
function kontrol(iddia, gecti, kanit) {
  sayac++;
  if (!gecti) bulgular.push(`${iddia} | ${kanit}`);
}

const RADAR_ALANLARI = /^(radarDbz|radarNearDbz|radarTrend|echoTop|dbz|maxDbz)$/i;

// --- 1) ŞEMA: radar/dBZ alanı HİÇ bulunmamalı ------------------------------
const ornekler = [
  { ad: "h40b ıslak", ham: { kaynak: "h40b", durum: "wet", mmSaat: 1.8, kalite: 43, yasDakika: 7, kapsam: true } },
  { ad: "h40b kuru", ham: { kaynak: "h40b", durum: "dry", mmSaat: 0, kalite: 88, yasDakika: 4, kapsam: true } },
  { ad: "eccc ıslak", ham: { kaynak: "eccc", durum: "wet", mmSaat: 4.2, kalite: null, yasDakika: 6, kapsam: true } },
  { ad: "h63 oluşum", ham: { kaynak: "h63", durum: "wet", mmSaat: null, yalnizOlusum: true, yasDakika: 9, kapsam: true } },
  { ad: "kapsam dışı", ham: { kaynak: "h40b", durum: "out_of_coverage" } },
  { ad: "erişilemez", ham: { kaynak: "h40b", durum: "unavailable", neden: "HTTP 503" } },
  { ad: "kaynak yok", ham: null }
];

for (const o of ornekler) {
  const a = R.adaptor(o.ham);
  const kirli = Object.keys(a).filter(k => RADAR_ALANLARI.test(k));
  kontrol(`${o.ad}: şemada radar/dBZ alanı bulunmamalı`, kirli.length === 0, kirli.join(","));
  kontrol(`${o.ad}: status alanı dolu olmalı`, typeof a.status === "string" && a.status.length > 0, JSON.stringify(a.status));
}

// --- 2) "BİLMİYOR" ASLA "KURU" OLMAMALI ------------------------------------
const bilinmeyenler = [
  ["unavailable", { kaynak: "h40b", durum: "unavailable", neden: "HTTP 503" }],
  ["out_of_coverage", { kaynak: "h40b", durum: "out_of_coverage" }],
  ["no_source", null],
  ["stale (yaş 90 dk)", { kaynak: "h40b", durum: "wet", mmSaat: 5, yasDakika: 90, kapsam: true }],
  ["stale (kuru ama bayat)", { kaynak: "h40b", durum: "dry", mmSaat: 0, yasDakika: 120, kapsam: true }]
];

for (const [ad, ham] of bilinmeyenler) {
  const a = R.adaptor(ham);
  kontrol(`${ad}: wet false DEĞİL null olmalı`, a.wet === null, `wet=${JSON.stringify(a.wet)}`);
  kontrol(`${ad}: status "available" olmamalı`, a.status !== "available", a.status);

  const k = R.deneyselKatki(a, 0);
  kontrol(`${ad}: karar ağırlığı sıfır olmalı`, k.weight === 0, `weight=${k.weight}`);
  kontrol(`${ad}: kullanılabilir sayılmamalı`, k.usable === false, `usable=${k.usable}`);
}

// Bayat ölçümün DEĞERİ korunur (panelde gösterilebilsin), yalnız oy kullanmaz.
{
  const a = R.adaptor({ kaynak: "h40b", durum: "wet", mmSaat: 5, yasDakika: 90, kapsam: true });
  kontrol("bayat ölçümün mm/sa değeri kaybolmamalı", a.rainRateMmH === 5, `mm=${a.rainRateMmH}`);
}

// --- 3) MEŞRU KURU OY: kaynak var, taze ve "yağış yok" diyor ---------------
{
  const a = R.adaptor({ kaynak: "h40b", durum: "dry", mmSaat: 0, kalite: 88, yasDakika: 4, kapsam: true });
  kontrol("taze kuru gözlem: wet açıkça false olmalı", a.wet === false, `wet=${a.wet}`);
  kontrol("taze kuru gözlem: status available olmalı", a.status === "available", a.status);
  const k = R.deneyselKatki(a, 0);
  kontrol("taze kuru gözlem: skor 0 olmalı", k.score === 0, `score=${k.score}`);
  kontrol("taze kuru gözlem: ağırlık pozitif olmalı", k.weight > 0, `weight=${k.weight}`);
}

// --- 4) AĞIRLIK TAVANI: RainViewer'ın %60'ı DEVRALINMADI -------------------
{
  kontrol("deneysel tavan %60 (RainViewer) OLMAMALI", R.DENEYSEL_TAVAN < 0.6, `tavan=${R.DENEYSEL_TAVAN}`);

  /* v10.7.69 GÜNCELLEMESİ — tavan artık TEK bir sayı değil, KANIT SEVİYESİNE
   * bağlıdır. Eski kilit "H40B en iyi koşulda genel tavana ulaşmalı" diyordu;
   * bu, uydunun yer radarıyla aynı yetkiyi kazanması demekti ve v10.7.69'da
   * bilinçli olarak yasaklandı (Çilehane/Artvin dersleri). Kilit mimariye göre
   * yeniden yazıldı: A seviyesi genel tavana ulaşır, B seviyesi ulaşamaz.
   */
  const enIyiUydu = R.adaptor({ kaynak: "h40b", durum: "wet", mmSaat: 20, kalite: 100, yasDakika: 1, kapsam: true });
  const kUydu = R.deneyselKatki(enIyiUydu, 0);
  const enIyiRadar = R.adaptor({ kaynak: "eccc", durum: "wet", mmSaat: 20, kalite: null, yasDakika: 1, kapsam: true });
  const kRadar = R.deneyselKatki(enIyiRadar, 0);

  kontrol("en güçlü gözlemde bile ağırlık genel tavanı aşmamalı",
    kUydu.weight <= R.DENEYSEL_TAVAN + 1e-9 && kRadar.weight <= R.DENEYSEL_TAVAN + 1e-9,
    `uydu=${kUydu.weight} radar=${kRadar.weight} tavan=${R.DENEYSEL_TAVAN}`);
  kontrol("en iyi koşulda A seviyesi (yer radarı) genel tavana ulaşmalı",
    Math.abs(kRadar.weight - R.DENEYSEL_TAVAN) < 0.06, `radar=${kRadar.weight} tavan=${R.DENEYSEL_TAVAN}`);
  kontrol("B seviyesi (uydu) genel tavana ULAŞMAMALI — radar yetkisi kazanamaz",
    kUydu.weight < R.DENEYSEL_TAVAN - 1e-9, `uydu=${kUydu.weight} tavan=${R.DENEYSEL_TAVAN}`);
  kontrol("uydu ağırlığı kendi seviye tavanıyla sınırlı olmalı",
    kUydu.weight <= R.SEVIYE_TAVANI.B + 1e-9, `uydu=${kUydu.weight} B tavanı=${R.SEVIYE_TAVANI.B}`);
}

// --- 5) KALİTE VE TAZELİK MONOTON AZALTMALI --------------------------------
{
  const w = (kalite, yas) => R.deneyselKatki(
    R.adaptor({ kaynak: "h40b", durum: "wet", mmSaat: 3, kalite, yasDakika: yas, kapsam: true }), 0).weight;

  kontrol("düşük kalite ağırlığı azaltmalı", w(30, 5) < w(90, 5), `${w(30, 5)} vs ${w(90, 5)}`);
  kontrol("eski ölçüm ağırlığı azaltmalı", w(90, 45) < w(90, 5), `${w(90, 45)} vs ${w(90, 5)}`);
  kontrol("düşük kalite ağırlığı SIFIRLAMAMALI (kapı değil, çarpan)", w(30, 5) > 0, `${w(30, 5)}`);
  kontrol("60 dk üstü ölçüm oy kullanmamalı", w(90, 61) === 0, `${w(90, 61)}`);
}

// --- 6) UFUK: gözlem yalnız yakın vadede anlamlı ---------------------------
{
  const a = R.adaptor({ kaynak: "h40b", durum: "wet", mmSaat: 3, kalite: 90, yasDakika: 5, kapsam: true });
  const yakin = R.deneyselKatki(a, 0).weight;
  const orta = R.deneyselKatki(a, 1.2).weight;
  const uzak = R.deneyselKatki(a, 3).weight;
  kontrol("orta ufukta ağırlık azalmalı", orta > 0 && orta < yakin, `${orta} vs ${yakin}`);
  kontrol("uzak ufukta gözlem oy kullanmamalı", uzak === 0, `${uzak}`);
}

// --- 7) ŞİDDET SINIFI mm/sa İLE TUTARLI OLMALI -----------------------------
{
  const sinif = mm => R.adaptor({ kaynak: "h40b", durum: mm > 0 ? "wet" : "dry", mmSaat: mm, yasDakika: 5, kapsam: true }).intensityClass;
  const beklenen = [[0, "none"], [0.1, "trace"], [1.0, "light"], [5, "moderate"], [12, "heavy"]];
  for (const [mm, bek] of beklenen) {
    kontrol(`${mm} mm/sa -> ${bek}`, sinif(mm) === bek, `${sinif(mm)}`);
  }
  // Occurrence-only kaynak mm/sa veremez; "unknown" demeli, sayı uydurmamalı.
  const h63 = R.adaptor({ kaynak: "h63", durum: "wet", mmSaat: null, yalnizOlusum: true, yasDakika: 5, kapsam: true });
  kontrol("occurrence-only kaynak mm/sa uydurmamalı", h63.rainRateMmH === null, `${h63.rainRateMmH}`);
  kontrol("occurrence-only şiddet sınıfı 'unknown' olmalı", h63.intensityClass === "unknown", `${h63.intensityClass}`);
}

// --- 8) KAYNAK TÜRÜ DOĞRU ETİKETLENMELİ ------------------------------------
{
  const tur = k => R.adaptor({ kaynak: k, durum: "wet", mmSaat: 1, yasDakika: 5, kapsam: true }).sourceType;
  kontrol("h40b uydu olarak etiketlenmeli", tur("h40b") === "satellite", tur("h40b"));
  kontrol("h63 uydu olarak etiketlenmeli", tur("h63") === "satellite", tur("h63"));
  kontrol("eccc radar olarak etiketlenmeli", tur("eccc") === "radar", tur("eccc"));
}

// --- 9) FAIL-CLOSED ORIGIN KAPISI: CANLIDA ASLA AÇILAMAZ -------------------
{
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  function fonksiyonCikar(ad) {
    const bas = html.indexOf("function " + ad + "(");
    if (bas < 0) throw new Error(ad + " bulunamadi");
    const acilis = html.indexOf("{", bas);
    let derinlik = 0, tirnak = null, kacis = false, yorum = null;
    for (let i = acilis; i < html.length; i++) {
      const ch = html[i];
      const next = html[i + 1];
      if (yorum === "satir") {
        if (ch === "\n") yorum = null;
        continue;
      }
      if (yorum === "blok") {
        if (ch === "*" && next === "/") { yorum = null; i++; }
        continue;
      }
      if (tirnak) {
        if (kacis) kacis = false;
        else if (ch === "\\") kacis = true;
        else if (ch === tirnak) tirnak = null;
        continue;
      }
      if (ch === "/" && next === "/") { yorum = "satir"; i++; continue; }
      if (ch === "/" && next === "*") { yorum = "blok"; i++; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { tirnak = ch; continue; }
      if (ch === '{') derinlik++;
      else if (ch === '}' && --derinlik === 0) return html.slice(bas, i + 1);
    }
    throw new Error(ad + " kapanisi bulunamadi");
  }

  const fnCode = fonksiyonCikar("precipObservationExperimentalEnabled");

  // Sahte location TAM origin kurmali. Ilk surumu yalniz hostname veriyordu;
  // uretim kapisi 29.08.2026'da protokol+port+tam origin denetimine gecince
  // (Codex'in gizli negatif matrisi) bu koşum gercegi yansitmaz oldu.
  // Uretim kodu zayiflatilmadi; kosum gerceklestirildi.
  function testOrigin(hostname, metaContent, localMode, protokol, port) {
    const storage = { gh_precip_observation_mode: localMode || "" };
    const p = protokol || "https:";
    const pt = port || "";
    const ctx = {
      GH_TEST_ORIGIN: "https://test.rosesunweather.com",
      GH_BUILD_DAMGA_KALIBI: /^[0-9a-f]{7,40}(?:-kirli)?$/,
      location: { hostname, protocol: p, port: pt, origin: p + "//" + hostname + (pt ? ":" + pt : "") },
      document: {
        querySelector: (sel) => {
          if (sel === 'meta[name="gh-build"]' && metaContent !== null) {
            return { content: metaContent };
          }
          return null;
        }
      },
      localStorage: {
        getItem: (k) => storage[k] || null
      }
    };
    vm.createContext(ctx);
    vm.runInContext(fnCode + "; res = precipObservationExperimentalEnabled();", ctx);
    return ctx.res;
  }

  // Canlı prodüksiyon origin'lerinde meta damgası ve localStorage olsa BİLE fail-closed:
  kontrol("canlı Netlify prod: meta + localStorage olsa da kapalı olmalı",
    testOrigin("preview.example.invalid", "1234567", "experimental-active") === false, "canlıda açık çıktı");
  kontrol("RoseSun prod: meta + localStorage olsa da kapalı olmalı",
    testOrigin("rosesunweather.com", "1234567", "experimental-active") === false, "RoseSun canlıda açık çıktı");
  kontrol("canlı LegacyHost ayna: meta + localStorage olsa da kapalı olmalı",
    testOrigin("legacy.example.invalid", "1234567", "experimental-active") === false, "LegacyHost aynasında açık çıktı");
  kontrol("canlı Cloudflare Worker: meta + localStorage olsa da kapalı olmalı",
    testOrigin("proxy.example.invalid", "1234567", "experimental-active") === false, "Worker'da açık çıktı");

  // TEST ortamında (test.rosesunweather.com) yalnız geçerli build damgasıyla açık:
  kontrol("TEST ortamı: geçerli build damgasıyla açık olmalı",
    testOrigin("test.rosesunweather.com", "1234567", "") === true, "TEST'te açılamadı");
  kontrol("TEST ortamı: damgasız deploy'da kapalı kalmalı",
    testOrigin("test.rosesunweather.com", null, "") === false, "damgasız TEST'te açık çıktı");
  kontrol("TEST ortamı: boş damgayla kapalı kalmalı",
    testOrigin("test.rosesunweather.com", "", "") === false, "boş damgayla açık çıktı");

  // Yerel geliştirme ortamında yalnız açık tercihle:
  kontrol("localhost: localStorage ile açık olmalı",
    testOrigin("localhost", null, "experimental-active") === true, "localhost'ta açılamadı");
  kontrol("localhost: açık tercih yoksa kapalı kalmalı",
    testOrigin("localhost", null, "") === false, "localhost'ta tercihsiz açık çıktı");
  kontrol("127.0.0.1: localStorage ile açık olmalı",
    testOrigin("127.0.0.1", null, "experimental-active") === true, "127.0.0.1'de açılamadı");
}

console.log("");
if (bulgular.length) {
  console.log(`gozlem-adaptoru: ${bulgular.length} BULGU / ${sayac} kontrol`);
  bulgular.slice(0, 15).forEach(b => console.log("  - " + b));
  process.exit(1);
}
console.log(`gozlem-adaptoru: PASS — ${sayac} kontrol, 0 bulgu`);
