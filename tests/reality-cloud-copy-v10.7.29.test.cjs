const assert = require("node:assert/strict");
const reality = require("../reality-cloud.js");

function maskMeta(period) {
  return {
    kind: "cloud-mask",
    localCloudPct: 30,
    observedCloud: 30,
    modelCloud: 0,
    effectiveCloud: 15,
    ageMinutes: 12,
    centerCloud: true,
    spatialRadiusKm: 3,
    observationPeriod: period,
    satelliteWeight: period === "day" ? 0.50 : 1,
    satelliteName: "Meteosat-0° (FES)",
    modelBand: "clear",
    observedBand: "partly-cloudy",
    effectiveBand: "few-clouds",
    deltaCloud: 30,
    confirmOnly: false,
    classificationChanged: true,
    weatherPriorityPreserved: false
  };
}

const day = maskMeta("day");
const night = maskMeta("night");

for (const [language, caveat, dayWord, nightWord] of [
  ["tr", /yerden gözlenen gökyüzü kaplamasıyla aynı büyüklük değildir/i, /gündüz/i, /gece/i],
  ["en", /not the same quantity as ground-observed sky cover/i, /day/i, /night/i],
  ["de", /nicht identisch mit der vom Boden beobachteten Himmelsbedeckung/i, /Tag/i, /Nacht/i]
]) {
  const d = reality.formatCloudCalibrationReason(day, language);
  const n = reality.formatCloudCalibrationReason(night, language);
  assert.match(d, caveat, `${language} day caveat missing: ${d}`);
  assert.match(n, caveat, `${language} night caveat missing: ${n}`);
  assert.match(d, dayWord, `${language} day label missing: ${d}`);
  assert.match(n, nightWord, `${language} night label missing: ${n}`);
}

console.log("Reality Cloud day/night copy contract passed for v10.7.35.");
