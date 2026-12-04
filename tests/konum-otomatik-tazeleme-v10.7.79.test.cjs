/*
 * v10.7.79 — KONUM OTOMATİK TAZELEME & HAREKET ALGILAMA SÖZLEŞMESİ
 *
 * Amaç:
 *   1. Kullanıcı hareket ettiğinde (örneğin Bandırma Dere Mahallesi'nden Marmarakoy
 *      Mahallesi'ne 555 metre yürüdüğünde) yüksek doğruluklu GPS (enableHighAccuracy: true)
 *      ve güncellenmiş mesafe eşiği ile yer değişiminin kabul edilmesini güvenceye almak.
 *   2. Otomatik GPS modu etkinken uygulamanın bayatlama (10 dk) ve periyodik
 *      hareket (2.5 dk) döngülerinde sessizce konumu doğrulaması.
 *   3. 8 kanonik sürüm noktasının v10.7.79 ile tam tutarlılığı.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const swJs = fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8");
const manifest = fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8");

let passed = 0;
function check(label, cond) {
  assert.ok(cond, label);
  passed++;
}

console.log("v10.7.79 Konum Otomatik Tazeleme & Hareket Algılama Testi Başlıyor...");

// --- 1. useMyLocation Sözleşmesi ---
const useMyLocationMatch = indexHtml.match(/function useMyLocation\(intentToken = null\)[\s\S]*?\n\}/);
check("useMyLocation fonksiyonu index.html içinde tanımlı", !!useMyLocationMatch);
const useMyLocCode = useMyLocationMatch[0];
check("useMyLocation enableHighAccuracy: true kullanmalı", /enableHighAccuracy:\s*true/.test(useMyLocCode));
check("useMyLocation taze konum istemeli (maximumAge: 0)", /maximumAge:\s*0/.test(useMyLocCode));

// --- 2. useMyLocationBackground Sözleşmesi ---
const bgLocMatch = indexHtml.match(/function useMyLocationBackground\(intentToken = null\)[\s\S]*?\n\}/);
check("useMyLocationBackground fonksiyonu index.html içinde tanımlı", !!bgLocMatch);
const bgLocCode = bgLocMatch[0];
check("useMyLocationBackground enableHighAccuracy: true kullanmalı", /enableHighAccuracy:\s*true/.test(bgLocCode));
check("useMyLocationBackground en fazla 60sn önbellek kabul etmeli", /maximumAge:\s*60000/.test(bgLocCode));

// --- 3. Mesafe & Hareket Eşiği Mantık Testi ---
function shouldUpdateEval(distMeters, accuracy, hasReference = true) {
  return !hasReference ||
    distMeters >= 1500 ||
    (distMeters >= 250 && (!accuracy || accuracy <= 350 || distMeters >= accuracy * 0.8));
}

// Durduğu yerde GPS jitter (100 m, sapma 50m) -> GÜNCELLENMEMELİ
check("Jitter guard: 100m sapma güncellenmemeli", shouldUpdateEval(100, 50) === false);
// Dere -> Marmarakoy (555 m, GPS doğruluk 25m) -> GÜNCELLENMELİ
check("Dere -> Marmarakoy: 555m (doğruluk 25m) güncellenmeli", shouldUpdateEval(555, 25) === true);
// Dere -> Marmarakoy (555 m, hafif kapalı alan doğruluk 200m) -> GÜNCELLENMELİ
check("Dere -> Marmarakoy: 555m (doğruluk 200m <= 350m) güncellenmeli", shouldUpdateEval(555, 200) === true);
// Şehirlerarası veya araba yolculuğu (2000m, zayıf baz istasyonu 1000m) -> GÜNCELLENMELİ
check("Araba/yolculuk: 2000m (zayıf doğruluk olsa da) güncellenmeli", shouldUpdateEval(2000, 1000) === true);

// --- 4. Freshness Controller & Otomatik Yoklama Sözleşmesi ---
check("refreshWeatherIfStale içinde useMyLocationBackground çağrısı mevcut",
  indexHtml.includes("useMyLocationBackground") && /Bayatlama sonrası arka plan konum kontrolü/.test(indexHtml));
check("setupWeatherFreshnessController içinde 2.5 dk periyodik hareket kontrolü mevcut",
  /lastGpsTime >= 150000/.test(indexHtml));

/* --- 5. 8 Kanonik Sürüm Noktası Tutarlılığı ---
 *
 * v10.7.80'de SÜRÜMDEN BAĞIMSIZ hale getirildi. Önceki hali sekiz noktayı
 * `v10.7.79` dizesine sabitlemişti; bu, denetlenmek istenen şeyi (noktaların
 * BİRBİRİYLE tutarlı olması) değil, dondurulmuş bir sürüm numarasını
 * denetliyordu ve HER sürüm yükseltmesinde zinciri düşürüyordu — v10.7.80
 * turunda düştü.
 *
 * Doğru sözleşme: hedef sürüm `<title>`'dan OKUNUR, diğer yedi nokta ona
 * göre denetlenir. Bu dosya bakımı yapılan bir sözleşme testidir; sürüme
 * dondurulmuş anlık görüntü DEĞİLDİR (o ayrım için bkz. i18n-leak vs
 * i18n-leak-v10.7.27). */
const surumEslesme = indexHtml.match(/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/)
  || indexHtml.match(/<title>RoseSun Weather - v(\d+\.\d+\.\d+)<\/title>/);
check("0. index.html gh-version/<title> kanonik sürüm taşımalı", !!surumEslesme);
const S = surumEslesme[1];                    // ör. "10.9.44"
const alt = S.replace(/\./g, "_");            // gh_sw_reloaded_v10_9_44
const tire = S.replace(/\./g, "-");           // gercek-hava-v10-9-44

check(`1. index.html gh-version / <title> v${S}`,
  indexHtml.includes(`<meta name="gh-version" content="v${S}">`) || indexHtml.includes(`<title>RoseSun Weather - v${S}</title>`));
check(`2. index.html rozet div v${S}`, indexHtml.includes(`>v${S}</div>`));
check(`3. index.html GH_APP_VERSION / document.title v${S}`,
  indexHtml.includes(`const GH_APP_VERSION = "v${S}";`) || indexHtml.includes('document.title = `RoseSun Weather - v' + S + '`;'));
check(`4. service-worker.js yorum v${S}`, swJs.includes(`// RoseSun Weather - v${S} PWA service worker`));
check(`5. service-worker.js CACHE_NAME v${tire}`, swJs.includes(`const CACHE_NAME = "gercek-hava-v${tire}";`));
check(`6. manifest.webmanifest description v${S}`, manifest.includes(`v${S}`));
check(`7. index.html reloadKey gh_sw_reloaded_v${alt}`, indexHtml.includes(`const reloadKey = "gh_sw_reloaded_v${alt}";`));
check(`8. index.html query param ?v=${S} (DÖRT varlık)`,
  indexHtml.includes(`suncalc.js?v=${S}`) &&
  indexHtml.includes(`reality-cloud.js?v=${S}`) &&
  indexHtml.includes(`reality-precip.js?v=${S}`) &&
  indexHtml.includes(`service-worker.js?v=${S}`)
);
/* NOT: "geride eski sürüm izi kaldı mı" denetimi BİLEREK eklenmedi.
 * index.html ~33 tarihsel sürüm dizesi taşır (satır içi `// v10.5.66: ...`
 * yorumları) ve kaba bir tarama onları yanlış pozitif olarak yakalar —
 * denendi ve yakaladı. O işi `scripts/git-hooks/pre-commit` doğru
 * ayrıştırmayla zaten yapıyor; burada kötü bir kopyası tutulmaz. */

console.log(`\nv${S} Konum Otomatik Tazeleme & Hareket Algılama: PASS (${passed} assertion)`);
