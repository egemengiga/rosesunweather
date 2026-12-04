const assert = require("node:assert/strict");
const realityCloud = require("../reality-cloud.js");

// 1. Doğrudan Haurwitz berrak gökyüzü GHI hesap testleri
assert.equal(typeof realityCloud.calculateHaurwitzClearSky, "function");

// Gece (Güneş ufkun altında, Tokyo 00:00 JST / 15:00 UTC): GHI = 0
const nightGhi = realityCloud.calculateHaurwitzClearSky(new Date("2026-08-17T15:00:00Z"), 35.68, 139.65);
assert.equal(nightGhi, 0, "Gece Haurwitz GHI 0 olmalıdır");

// Gündüz Tokyo (17.08.2026 12:00 JST / 03:00 UTC)
const tokyoNoonGhi = realityCloud.calculateHaurwitzClearSky(new Date("2026-08-17T03:00:00Z"), 35.6762, 139.6503);
assert.ok(tokyoNoonGhi >= 850 && tokyoNoonGhi <= 1050, `Tokyo öğle vakti GHI makul olmalıdır: ${tokyoNoonGhi}`);

// 2. Open-Meteo Himawari payload simülasyonu (clear_sky null, sadece GHI var)
const tokyoPayload = {
  latitude: 35.68,
  longitude: 139.65,
  hourly: {
    time: ["2026-08-17T03:00:00Z"],
    direct_normal_irradiance_instant: [0],
    shortwave_radiation_instant: [320], // Bulut altı ölçülen GHI
    shortwave_radiation_clear_sky_instant: [null] // Himawari API'sinde null dönen alan
  }
};

const nowMs = Date.parse("2026-08-17T03:10:00Z");
const observation = realityCloud.buildSatelliteObservation(tokyoPayload, nowMs, 35.68, 139.65);

assert.ok(observation !== null, "Himawari payload gözleme çevrilebilmelidir");
assert.equal(observation.isSyntheticClearSky, true, "clear_sky sentetik Haurwitz olarak işaretlenmelidir");
assert.equal(observation.satelliteWeight, 0.70, "Sentetik clear-sky için güven ağırlığı 0.70 olmalıdır");
assert.ok(observation.usableForCloud, "Taze gündüz Himawari verisi kullanılabilir olmalıdır");
assert.ok(observation.observedCloud >= 40 && observation.observedCloud <= 100, `Hesaplanan bulut oranı makul olmalıdır: ${observation.observedCloud}`);

// 3. Model harmanlama testi (0.70 uydu + 0.30 model)
const dryCurrent = {
  cloudCover: 100,
  forecastCloudCover: 100,
  condition: { icon: "bi-clouds", text: "Kapalı", rainy: false }
};

const blendedCurrent = realityCloud.applyObservationToCurrent(dryCurrent, observation, true);
assert.equal(blendedCurrent.currentCloudObservation.confidence, "high");
// v10.7.35 dead-band: 97% radiation diagnostic and 100% Core3 are both overcast
// and differ by only 3 pp, so no cosmetic rewrite/sky override is needed.
assert.equal(blendedCurrent.currentCloudObservation.confirmOnly, true);
assert.equal(blendedCurrent.condition.skyOverride, undefined, "Aynı sınıftaki küçük fark gereksiz override üretmemelidir");
assert.equal(blendedCurrent.cloudCover, 100, "Aynı sınıftaki küçük fark Core3 anlık değerini doğrulamalıdır");

// 4. Düşük güneş açısı (< 120 W/m²) emniyet freni
const lowSunPayload = {
  latitude: 35.68,
  longitude: 139.65,
  hourly: {
    time: ["2026-08-17T09:15:00Z"], // Gün batımına çok yakın
    direct_normal_irradiance_instant: [0],
    shortwave_radiation_instant: [30],
    shortwave_radiation_clear_sky_instant: [null]
  }
};

const lowSunObs = realityCloud.buildSatelliteObservation(lowSunPayload, Date.parse("2026-08-17T09:20:00Z"), 35.68, 139.65);
assert.equal(lowSunObs.usableForCloud, false, "GHI_clear < 120 W/m² iken uydu gözlemi devre dışı kalmalıdır");

console.log("Haurwitz clear-sky ve Himawari gündüz testleri: TÜMÜ BAŞARILI");
