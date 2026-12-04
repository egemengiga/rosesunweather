// v10.7.30 tarihsel regresyonu: WMS yeniden ornekleme ara tonlarinin legacy
// GORSEL INDEKSTE kaybolmamasi. Bu test EUMETSAT CLM kategorisi veya bilimsel
// bulut kesri iddia ETMEZ; v10.7.70'te bu yol diagnostic-only'dir.
//
// v10.7.29'da siniflandirma kati esiklerle ikiliydi; WMS'in bulut sinirlarinda
// urettigi ara tonlar hicbir sinifa girmeyip "bilinmeyen" sayilarak atiliyordu.
// Canli olcumde Ankara'da 441 pikselin 127'si dusuyor, KaradenizRef'da ise gecerli
// piksel sayisi alt esigin altina inip olcum tamamen iptal oluyordu.
//
// Bu test, eski gorsel indeksin mekanik davranisini dondurur; ham kategorik
// decoder ayri `cloud-mask-categorical-shadow-v10.7.70` testindedir.

const assert = require("node:assert/strict");
const path = require("node:path");

const realityCloud = require(path.resolve(__dirname, "..", "reality-cloud.js"));
const V2 = realityCloud.RealityCloudV2 || realityCloud;

function maskImage(width, height, pixelFor) {
  const bytes = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = pixelFor(x, y);
      const i = (y * width + x) * 4;
      bytes[i] = r; bytes[i + 1] = g; bytes[i + 2] = b; bytes[i + 3] = a;
    }
  }
  return bytes;
}

// --- 1) Saf palet renkleri degismemeli ---
assert.equal(V2.cloudMaskCloudFraction(255, 255, 255), 1, "saf beyaz legacy gorsel indeks 1 olmali");
assert.equal(V2.cloudMaskCloudFraction(0, 192, 0), 0, "saf yesil legacy gorsel indeks 0 olmali");
assert.equal(V2.cloudMaskCloudFraction(0, 0, 255), 0, "saf mavi legacy gorsel indeks 0 olmali");
assert.equal(V2.cloudMaskCloudFraction(0, 0, 0), null, "siyah piksel veri-yok olmali");

// --- 2) Canli olcumde gorulen gercek ara tonlar cozulmeli (v10.7.29'da atiliyordu) ---
const araTonlar = [
  // [r, g, b, beklenen bulut payi yuzdesi]
  [240, 249, 234, 92],  // Ankara merkez pikseli
  [155, 214, 152, 60],  // Ankara yerel bolge ara tonu
  [179, 247, 175, 69],  // Diyarbakir ara tonu
  [125, 210, 130, 49],  // Diyarbakir ara tonu 2
  [108, 224, 103, 40],  // Samsun ara tonu
  [218, 255, 218, 85]   // beyaza yakin yesilimsi
];
for (const [r, g, b, beklenen] of araTonlar) {
  const fraction = V2.cloudMaskCloudFraction(r, g, b);
  assert.notEqual(fraction, null, `ara ton ${r},${g},${b} artik atilmamali`);
  assert.equal(Math.round(fraction * 100), beklenen,
    `ara ton ${r},${g},${b} legacy gorsel indeks ${beklenen}% olmali`);
}

// --- 3) Ara tonlu goruntude hicbir piksel kaybedilmemeli ---
// Sol yari saf yesil, sag yari beyaz, ortada gercekci gecis bandi.
const gecisli = V2.classifyCloudMaskImageData(
  maskImage(21, 21, x => {
    if (x < 8) return [0, 192, 0, 255];
    if (x > 12) return [255, 255, 255, 255];
    const t = (x - 8) / 4;                       // 0..1 beyaz payi
    const v = Math.round(255 * t);
    return [v, Math.round(192 + 63 * t), v, 255];
  }),
  21, 21
);
assert.equal(gecisli.ok, true, "gecis bandi olan goruntu gecerli olmali");
assert.equal(gecisli.unknownPixels, 0, "ara tonlar bilinmeyen sayilmamali");
assert.equal(gecisli.validPixels, 441, "tum pikseller olcume girmeli");
assert.ok(gecisli.cloudPct > 0 && gecisli.cloudPct < 100,
  "gecis bandi ara bir legacy gorsel indeks uretmeli");

// --- 4) v10.7.29 regresyonu: yogun ara ton "insufficient-data" vermemeli (KaradenizRef vakasi) ---
const yogunAraTon = V2.classifyCloudMaskImageData(
  maskImage(21, 21, () => [150, 210, 148, 255]),
  21, 21
);
assert.equal(yogunAraTon.ok, true, "yogun ara tonlu goruntu olcum disi birakilmamali");
assert.equal(yogunAraTon.unknownPixels, 0);
assert.equal(yogunAraTon.localValidPixels > 0, true, "yerel bolge gecerli piksel icermeli");

// --- 5) Merkez sinifi bulut payindan turetilmeli ---
const merkezBulutlu = V2.classifyCloudMaskImageData(maskImage(21, 21, () => [240, 249, 234, 255]), 21, 21);
assert.equal(merkezBulutlu.centerCloud, true, "beyaza yakin merkez bulut sayilmali");
const merkezAcik = V2.classifyCloudMaskImageData(maskImage(21, 21, () => [108, 224, 103, 255]), 21, 21);
assert.equal(merkezAcik.centerCloud, false, "yesil baskin merkez acik sayilmali");

// --- 6) Siyah pikseller noDataPixels sayilmali, unknownPixels degil ---
const siyah = V2.classifyCloudMaskImageData(
  maskImage(21, 21, (x) => x < 10 ? [0, 0, 0, 255] : [0, 192, 0, 255]),
  21, 21
);
assert.equal(siyah.unknownPixels, 0, "siyah piksel bilinmeyen sayilmamali");
assert.ok(siyah.noDataPixels > 0, "siyah piksel veri-yok sayilmali");

// --- 7) NaN gozlem Core 3'u bozmamali ---
const dryCurrent = {
  cloudCover: 41, forecastCloudCover: 41,
  condition: { icon: "bi-cloud-moon", text: "Az Bulutlu", rainy: false }
};
const nanObservation = {
  kind: "cloud-mask", usableForCloud: true, observedCloud: NaN,
  sampleTimeMs: Date.now(), ageMinutes: 5, fresh: true, transition: false
};
const nanSonuc = V2.applyObservationToCurrent(dryCurrent, nanObservation, false);
assert.equal(nanSonuc.cloudCover, 41, "NaN gozlemde Core 3 bulut degeri korunmali");
assert.equal(nanSonuc.condition.text, "Az Bulutlu", "NaN gozlemde Core 3 kosulu korunmali");

// --- 8) Onemli hava kosulu korunmali; v10.7.34 gunduz Cloud Mask muhafazakar blend ile acik ---
const clearObservation = {
  kind: "cloud-mask", usableForCloud: true, observedCloud: 0,
  sampleTimeMs: Date.now(), ageMinutes: 5, fresh: true, transition: false
};
const yagmurlu = {
  cloudCover: 90, forecastCloudCover: 90,
  condition: { icon: "bi-cloud-rain", text: "Yağmurlu", rainy: true }
};
assert.equal(V2.applyObservationToCurrent(yagmurlu, clearObservation, false).condition.text, "Yağmurlu",
  "yagmur uydu 'acik' dese de korunmali");
const dayClear = V2.applyObservationToCurrent(dryCurrent, { ...clearObservation, observationPeriod: "day", satelliteWeight: 0.50 }, true);
assert.equal(dayClear.cloudCover, 21,
  "gunduz Cloud Mask Core 3 ile %50/%50 muhafazakar blend edilmelidir");

console.log("Cloud Mask resample regression checks passed for v10.7.30.");
