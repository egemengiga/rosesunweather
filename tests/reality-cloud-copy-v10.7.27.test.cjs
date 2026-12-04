const assert = require("node:assert/strict");
const reality = require("../reality-cloud.js");

const sample = {
  kind: "radiation",
  clearSkyIndex: 1,
  observedCloud: 0,
  modelCloud: 2,
  effectiveCloud: 2,
  ageMinutes: 22,
  directSun: true,
  modelBand: "clear",
  observedBand: "clear",
  effectiveBand: "clear",
  deltaCloud: 2,
  confirmOnly: true,
  weatherPriorityPreserved: false
};

for (const [lang, required] of [
  ["tr", [/anlamlı bir Şu An düzeltmesi gerekmedi/i, /doğrudan güneş/i, /ışınımdan türetilen tanıdır/i]],
  ["en", [/no meaningful Now correction was required/i, /direct sunlight/i, /radiation-derived diagnostic/i]],
  ["de", [/relevante Korrektur.*nicht nötig/i, /Strahlung/i, /keine direkte Level-2-Wolkenmaske/i]]
]) {
  const out = reality.formatCloudCalibrationReason(sample, lang);
  for (const re of required) assert.match(out, re, `${lang}: ${out}`);
}
console.log("Reality Cloud radiation copy regression passed (v10.7.35 formatter).");
