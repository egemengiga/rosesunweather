const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const realityCloud = require("../reality-cloud.js");

const fixturePath = path.join(__dirname, "fixtures", "bandirma-cloud-boundary-20260812.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

function dryCurrent(modelCloud = fixture.modelCloud) {
  return {
    cloudCover: 40,
    forecastCloudCover: modelCloud,
    condition: { icon: "bi-cloud-sun", text: "Güneşli / Az Bulutlu", rainy: false }
  };
}

function observationFor(testCase) {
  return realityCloud.buildSatelliteObservation(testCase.payload, Date.parse(testCase.now));
}

const marmarakoyObservation = observationFor(fixture.marmarakoy);
assert.equal(marmarakoyObservation.dni, 0, "null tail must not replace the latest valid DNI");
assert.equal(marmarakoyObservation.directSun, false);
assert.ok(marmarakoyObservation.observedCloud >= 95, "Marmarakoy must be diagnosed as near-overcast");
const marmarakoyCurrent = realityCloud.applyObservationToCurrent(dryCurrent(), marmarakoyObservation, true);
assert.ok(fixture.marmarakoy.expectedTexts.includes(marmarakoyCurrent.condition.text));
assert.ok(marmarakoyCurrent.cloudCover >= 88);
assert.equal(marmarakoyCurrent.currentCloudObservation.modelCloud, fixture.modelCloud, "legacy OM blend must not become a second model vote");

const ornekliObservation = observationFor(fixture.ornekli);
assert.equal(ornekliObservation.dni, 320.9, "future null tail must be ignored");
assert.equal(ornekliObservation.directSun, true);
assert.ok(ornekliObservation.observedCloud >= 45 && ornekliObservation.observedCloud <= 65);
const ornekliCurrent = realityCloud.applyObservationToCurrent(dryCurrent(), ornekliObservation, true);
assert.ok(fixture.ornekli.expectedTexts.includes(ornekliCurrent.condition.text));
assert.ok(ornekliCurrent.cloudCover < 69, "OM/ICON 69 must not force an overcast current label");

const allNull = realityCloud.buildSatelliteObservation({
  hourly: {
    time: ["2026-08-12T05:10:00Z"],
    direct_normal_irradiance_instant: [null],
    shortwave_radiation_instant: [null],
    shortwave_radiation_clear_sky_instant: [null]
  }
}, Date.parse("2026-08-12T05:17:00Z"));
assert.equal(allNull, null, "all-null satellite rows must remain missing, never zero");

const partialTail = realityCloud.buildSatelliteObservation({
  hourly: {
    time: ["2026-08-12T05:00:00Z", "2026-08-12T05:10:00Z"],
    direct_normal_irradiance_instant: [200, 250],
    shortwave_radiation_instant: [220, null],
    shortwave_radiation_clear_sky_instant: [260, null]
  }
}, Date.parse("2026-08-12T05:17:00Z"));
assert.equal(partialTail.dni, 250, "latest valid DNI may be newer than the cloud sample");
assert.ok(partialTail.usableForCloud, "a still-fresh prior GHI/clear-sky pair must remain usable");

const staleObservation = realityCloud.buildSatelliteObservation({
  hourly: {
    time: ["2026-08-12T04:00:00Z"],
    direct_normal_irradiance_instant: [0],
    shortwave_radiation_instant: [20],
    shortwave_radiation_clear_sky_instant: [200]
  }
}, Date.parse("2026-08-12T05:00:00Z"));
assert.equal(staleObservation.fresh, false);
assert.equal(staleObservation.usableForCloud, false);
assert.equal(realityCloud.applyObservationToCurrent(dryCurrent(), staleObservation, true).condition.text, "Güneşli / Az Bulutlu");

const lowSunObservation = realityCloud.buildSatelliteObservation({
  hourly: {
    time: ["2026-08-12T03:00:00Z"],
    direct_normal_irradiance_instant: [0],
    shortwave_radiation_instant: [5],
    shortwave_radiation_clear_sky_instant: [30]
  }
}, Date.parse("2026-08-12T03:05:00Z"));
assert.equal(lowSunObservation.usableForCloud, false, "low-sun radiation must not drive cloud amount");

const rainyCurrent = {
  ...dryCurrent(),
  condition: { icon: "bi-cloud-rain", text: "Yağmurlu", rainy: true }
};
const rainyRadiationUpdate = realityCloud.applyObservationToCurrent(rainyCurrent, ornekliObservation, true);
assert.equal(rainyRadiationUpdate.condition.text, rainyCurrent.condition.text, "important weather text must keep priority");
assert.equal(rainyRadiationUpdate.condition.icon, rainyCurrent.condition.icon, "important weather icon must keep priority");
assert.equal(rainyRadiationUpdate.condition.rainy, true);
assert.equal(rainyRadiationUpdate.currentCloudObservation.weatherPriorityPreserved, true);
assert.equal(
  realityCloud.applyObservationToCurrent(dryCurrent(), ornekliObservation, false).condition.text,
  "Güneşli / Az Bulutlu",
  "radiation must not override night conditions"
);

const immutableCurrent = {
  ...dryCurrent(),
  data: { hourly: { cloud_cover: [fixture.modelCloud, 45] } }
};
const immutableSnapshot = JSON.stringify(immutableCurrent);
realityCloud.applyObservationToCurrent(immutableCurrent, marmarakoyObservation, true);
assert.equal(JSON.stringify(immutableCurrent), immutableSnapshot, "current-only observation must not mutate shared forecast arrays");

function cloudMaskImage(width, height, pixelFor) {
  const bytes = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = pixelFor(x, y);
      const index = (y * width + x) * 4;
      bytes[index] = r;
      bytes[index + 1] = g;
      bytes[index + 2] = b;
      bytes[index + 3] = a;
    }
  }
  return bytes;
}

const clearLandMask = realityCloud.classifyCloudMaskImageData(
  cloudMaskImage(21, 21, () => [0, 192, 0, 255]),
  21,
  21
);
assert.equal(clearLandMask.ok, true);
assert.equal(clearLandMask.observedCloud, 0);
assert.equal(clearLandMask.centerCloud, false);

const cloudyMask = realityCloud.classifyCloudMaskImageData(
  cloudMaskImage(21, 21, () => [255, 255, 255, 255]),
  21,
  21
);
assert.equal(cloudyMask.ok, true);
assert.equal(cloudyMask.observedCloud, 100);
assert.equal(cloudyMask.centerCloud, true);

const coastalClearMask = realityCloud.classifyCloudMaskImageData(
  cloudMaskImage(21, 21, x => x < 10 ? [0, 0, 255, 255] : [0, 192, 0, 255]),
  21,
  21
);
assert.equal(coastalClearMask.ok, true, "clear sea and clear land must both be valid clear pixels");
assert.equal(coastalClearMask.observedCloud, 0);

const freshNightMask = realityCloud.buildCloudMaskObservation(
  { ...clearLandMask, spatialRadiusKm: 3 },
  "2026-08-16T19:15:00Z",
  Date.parse("2026-08-16T19:47:00Z")
);
assert.equal(freshNightMask.kind, "cloud-mask");
assert.equal(freshNightMask.usableForCloud, true);
assert.equal(freshNightMask.ageMinutes, 32);
const clearNightCurrent = realityCloud.applyObservationToCurrent(dryCurrent(41), freshNightMask, false);
assert.equal(clearNightCurrent.condition.text, "Açık");
assert.equal(clearNightCurrent.condition.icon, "bi-moon-stars");
assert.equal(clearNightCurrent.cloudCover, 0);
assert.equal(clearNightCurrent.currentCloudObservation.modelCloud, 41);
const dayMask = {
  ...freshNightMask,
  observationPeriod: "day",
  satelliteWeight: realityCloud.DAY_CLOUD_MASK_WEIGHT,
  directSun: true
};
const dayMaskCurrent = realityCloud.applyObservationToCurrent(dryCurrent(41), dayMask, true);
assert.equal(dayMaskCurrent.cloudCover, 21, "day Cloud Mask must blend conservatively with Core 3");
assert.equal(dayMaskCurrent.currentCloudObservation.satelliteWeight, 0.50);
assert.equal(dayMaskCurrent.condition.text, "Güneşli / Az Bulutlu");

const falseClearGuard = realityCloud.applyObservationToCurrent(
  dryCurrent(0),
  { ...dayMask, observedCloud: 30, localCloudPct: 30, directSun: null },
  true
);
assert.equal(falseClearGuard.cloudCover, 15, "30% local mask + 0% Core3 must no longer remain falsely clear");
assert.equal(falseClearGuard.condition.text, "Az Bulutlu");

const staleNightMask = realityCloud.buildCloudMaskObservation(
  clearLandMask,
  "2026-08-16T18:30:00Z",
  Date.parse("2026-08-16T19:47:00Z")
);
assert.equal(staleNightMask.usableForCloud, false, "stale Cloud Mask frames must not override Core 3");
assert.equal(
  realityCloud.applyObservationToCurrent(dryCurrent(41), staleNightMask, false).condition.text,
  "Güneşli / Az Bulutlu"
);
const rainyNightMaskUpdate = realityCloud.applyObservationToCurrent(rainyCurrent, freshNightMask, false);
assert.equal(rainyNightMaskUpdate.condition.text, rainyCurrent.condition.text, "night Cloud Mask must not erase important weather text");
assert.equal(rainyNightMaskUpdate.condition.icon, rainyCurrent.condition.icon, "night Cloud Mask must not erase important weather icon");
assert.equal(rainyNightMaskUpdate.condition.rainy, true);
assert.equal(rainyNightMaskUpdate.currentCloudObservation.weatherPriorityPreserved, true);

console.log("Reality Cloud v2: all deterministic tests passed.");
