// Hava verisi bayatlama esiginin TEK KAYNAKTAN gelmesini denetler.
//
// Neden: v10.7.32'ye kadar localStorage cache'i 10 dakika, sekmeye donusteki
// otomatik yenileme ise 15 dakika esik kullaniyordu. Aradaki 5 dakikada
// uygulama kendi cache'ini bayat sayiyor (F5 yeni veri getiriyor) ama sekmeye
// donuste hicbir sey yapmiyordu. Kullanici masaustu Chrome'da "otomatik
// yenileme calismiyor" olarak bildirdi. Iki esik v10.7.33'te
// WEATHER_DATA_MAX_AGE_MS altinda birlestirildi.
//
// Bu test surumden bagimsizdir; bakimi yapilan dosya budur.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const kaynak = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
const hatalar = [];

function kontrol(baslik, kosul, ayrinti) {
  if (kosul) return;
  hatalar.push(`${baslik}${ayrinti ? "\n    " + ayrinti : ""}`);
}

// 1) Ortak sabit tanimli mi ve degeri makul mu?
const tanim = kaynak.match(/const\s+WEATHER_DATA_MAX_AGE_MS\s*=\s*([^;]+);/);
kontrol("WEATHER_DATA_MAX_AGE_MS tanimi bulunamadi", Boolean(tanim));

if (tanim) {
  const deger = Function(`"use strict"; return (${tanim[1]});`)();
  kontrol(
    "WEATHER_DATA_MAX_AGE_MS makul araligin disinda",
    Number.isFinite(deger) && deger >= 5 * 60 * 1000 && deger <= 20 * 60 * 1000,
    `okunan deger: ${deger} ms`
  );
}

// 2) Otomatik yenileme esigi ortak sabitten TURETILMIS olmali; kendi sayisini
//    yazarsa iki esik yeniden ayrisabilir.
const oto = kaynak.match(/const\s+WEATHER_AUTO_REFRESH_INTERVAL_MS\s*=\s*([^;]+);/);
kontrol("WEATHER_AUTO_REFRESH_INTERVAL_MS tanimi bulunamadi", Boolean(oto));
if (oto) {
  kontrol(
    "WEATHER_AUTO_REFRESH_INTERVAL_MS ortak sabitten turetilmemis",
    /WEATHER_DATA_MAX_AGE_MS/.test(oto[1]),
    `okunan tanim: ${oto[1].trim()}`
  );
}

// 3) Cache gecerlilik kontrolu de ayni sabiti kullanmali; ham 600000 kalmamali.
const cacheKosulu = kaynak.match(/const\s+cacheAge\s*=[\s\S]{0,400}?if\s*\(\s*cacheAge\s*<\s*([A-Za-z0-9_]+)/);
kontrol("cacheAge karsilastirmasi bulunamadi", Boolean(cacheKosulu));
if (cacheKosulu) {
  kontrol(
    "cache TTL ortak sabiti kullanmiyor",
    cacheKosulu[1] === "WEATHER_DATA_MAX_AGE_MS",
    `karsilastirmada kullanilan: ${cacheKosulu[1]}`
  );
}

// 4) Tekrar-deneme kilidi esikten buyuk olmamali; olursa yenileme kendi
//    kilidine takilip esigi fiilen uzatir.
const retry = kaynak.match(/const\s+WEATHER_AUTO_REFRESH_RETRY_MS\s*=\s*([^;]+);/);
if (retry && tanim) {
  const r = Function(`"use strict"; return (${retry[1]});`)();
  const t = Function(`"use strict"; return (${tanim[1]});`)();
  kontrol(
    "WEATHER_AUTO_REFRESH_RETRY_MS bayatlama esiginden buyuk",
    r <= t,
    `retry: ${r} ms, esik: ${t} ms`
  );
}

if (hatalar.length) {
  console.error("HATA: otomatik yenileme esigi denetimi basarisiz\n");
  hatalar.forEach(h => console.error("  - " + h));
  process.exit(1);
}

assert.ok(true);
console.log("auto-refresh-threshold: TAMAM (esikler tek kaynaktan)");
