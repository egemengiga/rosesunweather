/*
 * tests/sis-baglam-v10.8.23.test.cjs
 *
 * v10.8.23 (19.09.2026, Claude Opus 5) — SİS: GERÇEK ÇAĞIRAN + MODÜL SÖZLEŞMESİ.
 *
 * NEDEN AYRI DOSYA: yildirim-ve-sis testi `buildFogContext`in yalnız VAR
 * olduğunu regex ile arıyordu. Çağıran ile modül arasındaki sözleşme test
 * dışıydı; Server bug avının kanıt betiği bile çağıranı atlayıp modüle
 * `gorus: null` veriyordu. Bu test index.html içinden GERÇEK fonksiyonları
 * (buildFogContext, sisHeroNedeni, sisGorusMetni, renderFogNotice) çıkarır ve
 * gerçek reality-fog.js ile koşar. Kod değişirse test yeni kodu koşar.
 *
 * KİLİTLENEN VAKALAR:
 *  1) BOLU (18.09.2026 22:18, AGY canlı verisi): wttr 248 Fog + görüş "0".
 *     Ekran "Çok yoğun sis · görüş 0 m" diyordu. wttr görüşü TAM SAYI km'dir;
 *     "0" 1 km altı demektir. Beklenen: SIS, sayı yok, üst sınır 1 km.
 *  2) MODEL KODU ASLA "olcum" ÜRETMEZ. Önceki sürüm istasyon kodu yoksa model
 *     kodunu istasyon kodu sayıp "Meteoroloji istasyonu sis gözlemi bildirdi"
 *     yazıyordu.
 *  3) 143 (Mist) PUS'tur, SİS değildir (WMO: pus görüşü >= 1 km).
 *  4) Sis hero gerekçesi rainSoon/radarScore satırlarınca EZİLMEZ.
 *  5) Sis hero cümleleri EN/DE'de Türkçe kalıntı bırakmaz.
 * NEGATİF KONTROLLER:
 *  - Model görüşü 24 km iken model kodu 45 tek başına hero'yu SİS yapmaz.
 *  - Ondalıklı (çözünürlüğü bildirilmemiş) gerçek 30 m ölçüm hâlâ ÇOK YOĞUN SİS'tir.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const KOK = process.env.GH_KOK || path.resolve(__dirname, "..");
const HTML = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(KOK, "index.html"), "utf8");
const FOG_KAYNAK = fs.readFileSync(path.join(KOK, "reality-fog.js"), "utf8");
const F = require(path.join(KOK, "reality-fog.js"));

let n = 0;
const bulgular = [];
function ok(kosul, mesaj) {
  n++;
  if (!kosul) bulgular.push(mesaj);
}

/* String, template ve yorum farkında parantez eşleyici. tests/lib altındaki
 * sayaç yorumdaki tırnağı string sanabildiği için burada ayrı tutulur. */
function fonksiyonCikar(kaynak, ad) {
  const re = new RegExp("(^|\\n)(async\\s+)?function\\s+" + ad + "\\s*\\(");
  const m = re.exec(kaynak);
  if (!m) throw new Error("fonksiyon bulunamadi: " + ad);
  const bas = m.index + m[1].length;
  let i = kaynak.indexOf("{", kaynak.indexOf(")", bas));
  let derinlik = 0;
  for (; i < kaynak.length; i++) {
    const c = kaynak[i], d = kaynak[i + 1];
    if (c === "/" && d === "/") { i = kaynak.indexOf("\n", i); continue; }
    if (c === "/" && d === "*") { i = kaynak.indexOf("*/", i + 2) + 1; continue; }
    if (c === '"' || c === "'") {
      for (i++; i < kaynak.length && kaynak[i] !== c; i++) if (kaynak[i] === "\\") i++;
      continue;
    }
    if (c === "`") { i = templateAtla(kaynak, i + 1); continue; }
    if (c === "{") derinlik++;
    if (c === "}") { derinlik--; if (derinlik === 0) return kaynak.slice(bas, i + 1); }
  }
  throw new Error("fonksiyon kapanmadi: " + ad);
}
function templateAtla(k, i) {
  for (; i < k.length; i++) {
    if (k[i] === "\\") { i++; continue; }
    if (k[i] === "`") return i;
    if (k[i] === "$" && k[i + 1] === "{") {
      let d = 1; i += 2;
      for (; i < k.length && d > 0; i++) {
        const c = k[i];
        if (c === "`") { i = templateAtla(k, i + 1); continue; }
        if (c === '"' || c === "'") { for (i++; i < k.length && k[i] !== c; i++) if (k[i] === "\\") i++; continue; }
        if (c === "{") d++;
        if (c === "}") d--;
      }
      i--;
    }
  }
  return i;
}

// ── Sandbox: gerçek modül + gerçek çağıran ────────────────────────────────
/* v10.8.73: buildFogContext Core 3 sis uzlasisini da okur (sisUzlasiOkuyucu); bu
 * fixture larda sis_uzlasisi dizisi yok, yani uzlasi null doner ve v10.8.23
 * sozlesmesi AYNEN sinanir. Bagimliliklar sandbox a eklendi. */
const fonk = ["buildFogContext", "hasUsefulHourly", "hourlyArray", "pickArray", "nearestHourlyIndex",
  "sisGorusMetni", "sisHeroNedeni", "renderFogNotice", "sisUzlasiOkuyucu", "sisUzlasiHamOkuyucu", "sisUzlasiDonemleri",
  "sisSinifSiddeti", "isValidNumber"]
  .map(ad => fonksiyonCikar(HTML, ad)).join("\n\n");
const eleman = { textContent: "", classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); } } };
const sb = { console, document: { getElementById: () => eleman } };
vm.createContext(sb);
vm.runInContext(FOG_KAYNAK, sb);
vm.runInContext("var window = globalThis; let currentFogContext = null;\n" +
  "function translateUiText(v){ return v; }\n" +
  "function safeTimeMs(v){ const t = Date.parse(v); return Number.isFinite(t) ? t : null; }\n" + fonk, sb);
const cagir = (ad, ...args) => vm.runInContext(ad, sb)(...args);

const simdi = new Date(); simdi.setUTCMinutes(0, 0, 0);
function saatlik({ gorus, kod, T = 9, Td = 8, rh = 93, ruzgar = 4, yagis = 0 }) {
  const z = [-1, 0, 1].map(h => new Date(simdi.getTime() + h * 3600e3).toISOString());
  const uc = v => [v, v, v];
  return { hourly: { time: z, visibility: uc(gorus), weather_code: uc(kod), temperature_2m: uc(T),
    dew_point_2m: uc(Td), relative_humidity_2m: uc(rh), wind_speed_10m: uc(ruzgar), precipitation: uc(yagis) } };
}
const baglam = (veri) => cagir("buildFogContext", veri);

// ── 1) BOLU: istasyon "0" + 248 Fog ───────────────────────────────────────
{
  const r = F.sisiCoz({ gorus: 0, gorusBirim: "km", gorusCozunurlukMetre: 1000, dayanak: "olcum", istasyonHavaKodu: 248, istasyonHavaMetni: "Fog" });
  ok(r.sinif === "SIS", `Bolu: istasyon 0 km SIS olmali, gelen ${r.sinif}`);
  ok(r.sinif !== "COK_YOGUN_SIS", "Bolu: tam sayi km 0 degeri < 50 m sinifi KURAMAZ");
  ok(r.gorusMetre === null, `Bolu: olculmemis sayi uydurulmaz (gorusMetre null), gelen ${r.gorusMetre}`);
  ok(r.gorusUstSinirMetre === 1000, `Bolu: ust sinir 1000 m olmali, gelen ${r.gorusUstSinirMetre}`);
  ok(r.dayanak === "olcum", "Bolu: istasyon gozlemi olcum dayanagi tasir");
  const neden = cagir("sisHeroNedeni", r);
  ok(neden === "Meteoroloji istasyonu görüşü 1 km altında bildiriyor; sis etkili.", `Bolu hero gerekcesi: ${neden}`);
  ok(!/0 m\b/.test(neden), "Bolu: hero cumlesinde 0 m gecemez");
  cagir("renderFogNotice", r);
  ok(eleman.textContent.includes("görüş < 1 km"), `Bolu rozeti < 1 km demeli: ${eleman.textContent}`);
  ok(!/görüş 0 m/.test(eleman.textContent), "Bolu rozeti görüş 0 m diyemez");
  ok(!eleman.textContent.includes("model tahmini"), "Bolu: gozlem rozetine model etiketi eklenmez");
}

// ── İstasyon tam sayı basamakları: 1-4 km PUS, 5+ YOK ─────────────────────
for (const [v, beklenen] of [["1", "PUS"], ["2", "PUS"], ["4", "PUS"], ["5", "YOK"], ["10", "YOK"]]) {
  const r = F.sisiCoz({ gorus: Number(v), gorusBirim: "km", dayanak: "olcum", istasyonHavaKodu: 143, istasyonHavaMetni: "Mist" });
  ok(r.sinif === beklenen, `istasyon ${v} km -> ${beklenen} beklenir, gelen ${r.sinif}`);
  ok(r.gorusMetre === Number(v) * 1000, `istasyon ${v} km sayisi korunur`);
}

// ── 2) MODEL KODU ASLA "olcum" ÜRETMEZ ───────────────────────────────────
{
  // model görüşü YOK (yalnız ECMWF kaldıysa) + model kodu 45
  const r = baglam(saatlik({ gorus: null, kod: 45 }));
  ok(r.sinif === "SIS" && r.dayanak === "model", `gorus yok + kod 45: SIS/model beklenir, gelen ${r.sinif}/${r.dayanak}`);
  const neden = cagir("sisHeroNedeni", r);
  ok(neden === "Hava modelleri düşük görüş ve sis öngörüyor.", `model sis gerekcesi: ${neden}`);
  ok(!/wttr|Meteoroloji|istasyon/.test(neden), "model kaynakli sis istasyon/gozlem diye sunulamaz");
  cagir("renderFogNotice", r);
  ok(eleman.textContent.includes("model tahmini"), `model kaynakli rozet model tahmini etiketi tasimali: ${eleman.textContent}`);
}
for (let kod = 0; kod <= 99; kod++) {
  const r = F.sisiCoz({ gorus: null, havaKodu: kod, dayanak: "model", sicaklik: 8, ciyNoktasi: 8, bagilNem: 97, ruzgarKmh: 3 });
  if (r.dayanak === "olcum") { ok(false, `WMO kodu ${kod} olcum dayanagi uretti`); break; }
}
ok(true, "WMO 0-99 taramasi");
{
  // model görüşü var (24 km): kod 45 tek başına hero yapmaz
  const r = baglam(saatlik({ gorus: 24000, kod: 45 }));
  ok(r.sinif === "YOK" && r.dayanak === "model", `model gorus 24 km + kod 45: YOK/model beklenir, gelen ${r.sinif}/${r.dayanak}`);
}

// ── 3) 143 Mist PUS'tur ──────────────────────────────────────────────────
{
  const r = F.sisiCoz({ gorus: null, dayanak: "olcum", istasyonHavaKodu: 143, istasyonHavaMetni: "Mist" });
  ok(r.sinif === "PUS", `gorussuz 143 Mist: PUS beklenir, gelen ${r.sinif}`);
  ok(r.sis === false, "Mist sis bayragi tasimaz");
  ok(r.dayanak === "olcum", "istasyon kodu olcum dayanagi tasir");
  const r2 = F.sisiCoz({ gorus: null, dayanak: "olcum", istasyonHavaKodu: 248, istasyonHavaMetni: "Fog" });
  ok(r2.sinif === "SIS" && r2.dayanak === "olcum", `gorussuz 248 Fog: SIS/olcum, gelen ${r2.sinif}/${r2.dayanak}`);
  ok(cagir("sisHeroNedeni", r2) === "Meteoroloji istasyonu sis bildiriyor; görüş kısıtlı.", "gorussuz sis gerekcesi");
}

// ── Model görüşü sınıfları ve negatif kontrol ────────────────────────────
{
  const r = baglam(saatlik({ gorus: 150, kod: 45 }));
  ok(r.sinif === "YOGUN_SIS" && r.gorusMetre === 150, `model 150 m YOGUN_SIS, gelen ${r.sinif}`);
  ok(cagir("sisHeroNedeni", r) === "Hava tahmin modelleri düşük görüş (150 m) ve sis öngörüyor.", "model gorus gerekcesi");
  // Çözünürlüğü bildirilmemiş gerçek ölçüm (ör. ondalıklı kaynak) hâlâ en ağır sınıfı kurabilir.
  const g = F.sisiCoz({ gorus: 30, gorusBirim: "m", dayanak: "olcum" });
  ok(g.sinif === "COK_YOGUN_SIS" && g.gorusMetre === 30, "gercek 30 m olcumu COK_YOGUN_SIS kalir");
  // Yağış varken 0 km sis değildir.
  const y = F.sisiCoz({ gorus: 0, gorusBirim: "km", gorusCozunurlukMetre: 1000, dayanak: "olcum", istasyonHavaKodu: 248, istasyonHavaMetni: "Fog", yagisMm: 1.2 });
  ok(y.sinif === "DUSUK_GORUS" && y.sis === false, `yagis varken 0 km sis sayilmaz, gelen ${y.sinif}`);
}

// ── Türetilmiş dal olasılık dili ─────────────────────────────────────────
ok(cagir("sisHeroNedeni", { dayanak: "turetilmis" }) ===
  "Yüksek bağıl nem ve dar çiy noktası açıklığı radyasyon sisi oluşturabilir.", "turetilmis gerekce olasilik dili");

// ── 4) Kaynak sözleşmeleri (index.html) ──────────────────────────────────
ok(!HTML.includes("wttr.in gözlemi"), "wttr gözlem cümlesi kalmamalı");
ok((HTML.match(/overrideReason = sisHeroNedeni\(fogContext\);/g) || []).length === 2, "iki hero dali ayni yardimciyi kullanmali");
ok(/if \(sisHeroYazildi\) \{/.test(HTML), "sis gerekcesi rainSoon/radarScore satirlarinca ezilmemeli");
ok(/gorusCozunurlukMetre: null/.test(HTML), "cagiran gorusCozunurlukMetre bildirmeli");
ok(!/b\.istasyonHavaKodu !== undefined \? b\.istasyonHavaKodu : b\.havaKodu/.test(FOG_KAYNAK), "model kodu istasyon kodu yerine gecmemeli");

// ── 5) EN/DE: sis hero cümlelerinde Türkçe kalıntı yok ───────────────────
{
  const a = HTML.indexOf("const SUPPORTED_LANGUAGES"), b = HTML.indexOf("const originalTextByNode");
  const depo = new Map();
  const ctx = { localStorage: { getItem: k => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) },
    navigator: { language: "en" }, Intl, console };
  vm.createContext(ctx);
  vm.runInContext(HTML.slice(a, b) + "\n;globalThis.__t = translateUiText;", ctx);
  const cumleler = [
    cagir("sisHeroNedeni", { dayanak: "olcum", gorusMetre: null, gorusUstSinirMetre: 1000 }),
    cagir("sisHeroNedeni", { dayanak: "olcum", gorusMetre: 300, gorusUstSinirMetre: null }),
    cagir("sisHeroNedeni", { dayanak: "olcum", gorusMetre: null, gorusUstSinirMetre: null }),
    cagir("sisHeroNedeni", { dayanak: "model", gorusMetre: 600, gorusUstSinirMetre: null }),
    cagir("sisHeroNedeni", { dayanak: "model", gorusMetre: 1200, gorusUstSinirMetre: null }),
    cagir("sisHeroNedeni", { dayanak: "model", gorusMetre: null, gorusUstSinirMetre: null }),
    cagir("sisHeroNedeni", { dayanak: "turetilmis" })
  ];
  const turkce = /[ıİşŞğĞ]|\b(görüş|sis|öngörüyor|bildiriyor|gözlemi|Hava|etkili|kısıtlı|altında)\b/u;
  for (const c of cumleler) {
    for (const dil of ["en", "de"]) {
      const t = ctx.__t(c, dil);
      ok(!turkce.test(t), `${dil} sis gerekcesi Turkce kalinti: ${t}`);
    }
  }
}

if (bulgular.length) {
  console.error("v10.8.23 sis baglami (gercek cagiran): FAIL");
  bulgular.forEach(b => console.error("  - " + b));
  process.exit(1);
}
console.log(`v10.8.23 sis baglami (gercek cagiran + i18n): PASS (${n} assertion)`);
