/*
 * tests/kota-reddi-429-v10.8.23.test.cjs
 *
 * v10.8.23 (19.09.2026, Claude Opus 5) — Server bug avı B4.
 * Open-Meteo 429 (günlük/dakikalık kota reddi) "bağlanamadı" diye
 * etiketleniyordu; ağ sağlamken kullanıcı bağlantısından şüphelenirdi.
 * Ayrıca veri çekme hata kutusunun öneki EN/DE sözlükte yoktu:
 * EN arayüz "weather data çekilemedi: Hiçbir modelden veri alınamadı." diyordu.
 *
 * Gerçek fetchModel index.html'den çıkarılır, fetch sahte 429/503 döner.
 * NEGATİF: 503 gibi başka hatalar kota reddi SAYILMAZ; tek model 429 alıp
 * diğerleri başka hata verirse genel etiket korunur.
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const KOK = process.env.GH_KOK || path.resolve(__dirname, "..");
const HTML = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(KOK, "index.html"), "utf8");

let n = 0;
const bulgular = [];
function ok(kosul, mesaj) { n++; if (!kosul) bulgular.push(mesaj); }

function fonksiyonCikar(kaynak, ad) {
  const re = new RegExp("(^|\\n)(async\\s+)?function\\s+" + ad + "\\s*\\(");
  const m = re.exec(kaynak);
  if (!m) throw new Error("fonksiyon bulunamadi: " + ad);
  const bas = m.index + m[1].length;
  let i = kaynak.indexOf("{", kaynak.indexOf(")", bas)), d = 0;
  for (; i < kaynak.length; i++) {
    const c = kaynak[i], s = kaynak[i + 1];
    if (c === "/" && s === "/") { i = kaynak.indexOf("\n", i); continue; }
    if (c === "/" && s === "*") { i = kaynak.indexOf("*/", i + 2) + 1; continue; }
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < kaynak.length && kaynak[i] !== c; i++) if (kaynak[i] === "\\") i++;
      continue;
    }
    if (c === "{") d++;
    if (c === "}") { d--; if (d === 0) return kaynak.slice(bas, i + 1); }
  }
  throw new Error("fonksiyon kapanmadi: " + ad);
}

(async () => {
  // ── fetchModel: HTTP durumu hataya taşınır ──────────────────────────────
  let durum = 429;
  const sb = {
    console, AbortController, setTimeout, clearTimeout,
    fetch: async () => ({ ok: false, status: durum, json: async () => ({}) })
  };
  vm.createContext(sb);
  vm.runInContext("function buildModelUrl(){ return \"https://ornek\"; }\n" +
    "async function repairHourlyTimelineForDst(s,a,b,d){ return d; }\n" +
    "function hasUsefulHourly(d){ return !!d; }\n" + fonksiyonCikar(HTML, "fetchModel"), sb);
  const fetchModel = vm.runInContext("fetchModel", sb);
  for (const kod of [429, 503]) {
    durum = kod;
    try {
      await fetchModel({ name: "Best Match", key: "best" }, 40, 28);
      ok(false, `${kod}: fetchModel hata firlatmali`);
    } catch (e) {
      ok(e.ghHttpDurum === kod, `${kod}: hata nesnesi HTTP durumunu tasimali, gelen ${e.ghHttpDurum}`);
      ok(/yanıt vermedi\.$/.test(e.message), `${kod}: model hata metni sozlukteki kalipta kalmali`);
    }
  }

  // ── getWeather sözleşmesi: yalnız HEPSİ 429 ise kota reddi ──────────────
  const gw = fonksiyonCikar(HTML, "getWeather");
  ok(/settled\.every\(r => r\.status === "rejected" && r\.reason\?\.ghHttpDurum === 429\)/.test(gw),
    "kota reddi yalniz butun modeller 429 aldiginda ilan edilmeli (every, some degil)");
  ok(/hata\.ghKotaReddi = true;/.test(gw), "kota reddi hata nesnesinde tasinmali");
  ok(/error\?\.ghKotaReddi === true\s*\?\s*"sağlayıcı istek sınırı"/.test(gw), "catch 429 icin ayri etiket yazmali");
  ok(/: \(ghVeriRedSebebi \|\| "bağlanamadı"\)/.test(gw), "429 disi hatalarda eski etiket korunmali");

  // ── EN/DE ──────────────────────────────────────────────────────────────
  const a = HTML.indexOf("const SUPPORTED_LANGUAGES"), b = HTML.indexOf("const originalTextByNode");
  const depo = new Map();
  const ctx = { localStorage: { getItem: k => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) },
    navigator: { language: "en" }, Intl, console };
  vm.createContext(ctx);
  vm.runInContext(HTML.slice(a, b) + "\n;globalThis.__t = translateUiText;", ctx);
  const t = ctx.__t;
  const turkce = /[ıİşŞğĞ]|\b(çekilemedi|Hiçbir|alınamadı|sınır)/u;
  for (const metin of [
    "Hava durumu verisi çekilemedi: Hiçbir modelden veri alınamadı.",
    "Hava durumu verisi çekilemedi: Open-Meteo istek sınırına ulaşıldı (HTTP 429).",
    "sağlayıcı istek sınırı"
  ]) {
    for (const dil of ["en", "de"]) {
      const c = t(metin, dil);
      ok(!turkce.test(c), `${dil}: Turkce kalinti: ${c}`);
    }
  }
  ok(t("sağlayıcı istek sınırı", "tr") === "sağlayıcı istek sınırı", "TR etiket degismemeli");

  if (bulgular.length) {
    console.error("v10.8.23 kota reddi 429: FAIL");
    bulgular.forEach(x => console.error("  - " + x));
    process.exit(1);
  }
  console.log(`v10.8.23 kota reddi 429 + hata kutusu i18n: PASS (${n} assertion)`);
})().catch(e => { console.error(e); process.exit(1); });
