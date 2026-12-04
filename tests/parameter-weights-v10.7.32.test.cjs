// v10.7.32 regresyon testi: bulut agirliklarini diger meteorolojik alanlardan
// ayirir ve 6-48 saatlik ufkun yanlislikla long profile dusmesini engeller.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

function objectBlock(name) {
  const match = html.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\n\\};`));
  assert.ok(match, `${name} blogu bulunmali`);
  return `const ${name} = {${match[1]}\n};`;
}

function functionBlock(name) {
  const marker = `function ${name}(`;
  const start = html.indexOf(marker);
  assert.ok(start >= 0, `${name} fonksiyonu bulunmali`);
  const brace = html.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === "{") depth += 1;
    else if (html[i] === "}") {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  assert.fail(`${name} fonksiyon sonu bulunmali`);
}

const now = 2_000_000_000_000;
const context = {
  safeTimeMs: value => Number.isFinite(Number(value)) ? Number(value) : null,
  Date: { now: () => now }
};

vm.runInNewContext([
  objectBlock("ensembleWeights"),
  objectBlock("cloudEnsembleWeights"),
  functionBlock("horizonForTime"),
  functionBlock("ensembleHorizonKey"),
  functionBlock("horizonLabel"),
  functionBlock("weightForModel"),
  "this.api = { horizonForTime, ensembleHorizonKey, horizonLabel, weightForModel, ensembleWeights, cloudEnsembleWeights };"
].join("\n"), context);

const { api } = context;

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

const oldGeneral = { ecmwf: 40, gfs: 20, icon: 30 };
assert.deepEqual(plain(api.ensembleWeights.short), oldGeneral);
assert.deepEqual(plain(api.ensembleWeights.mid), oldGeneral);
assert.deepEqual(plain(api.ensembleWeights.long), oldGeneral);

assert.deepEqual(plain(api.cloudEnsembleWeights.short), { ecmwf: 40, gfs: 30, icon: 20 });
assert.deepEqual(plain(api.cloudEnsembleWeights.mid), { ecmwf: 44, gfs: 28, icon: 18 });
assert.deepEqual(plain(api.cloudEnsembleWeights.long), { ecmwf: 44, gfs: 28, icon: 18 });

for (const sets of [api.ensembleWeights, api.cloudEnsembleWeights]) {
  for (const horizon of ["short", "mid", "long"]) {
    assert.equal(Object.values(sets[horizon]).reduce((sum, value) => sum + value, 0), 90,
      `${horizon} agirlik toplami 90 olmali`);
  }
}

const hoursFromNow = hours => now + hours * 3_600_000;
assert.equal(api.horizonForTime(hoursFromNow(5)), "3-6h");
assert.equal(api.horizonForTime(hoursFromNow(7)), "6-48s");
assert.equal(api.horizonForTime(hoursFromNow(24)), "6-48s");
assert.equal(api.horizonForTime(hoursFromNow(48)), "6-48s");
assert.equal(api.horizonForTime(hoursFromNow(49)), "daily");
assert.equal(api.ensembleHorizonKey("6-48s"), "mid");
assert.equal(api.ensembleHorizonKey("daily"), "long");
assert.equal(api.horizonLabel("0-1h"), "0-6s");
assert.equal(api.horizonLabel("6-48s"), "6-48s");
assert.equal(api.horizonLabel("daily"), "3-7g");

assert.equal(api.weightForModel("gfs", "6-48s"), 20, "genel GFS mid agirligi korunmali");
assert.equal(api.weightForModel("gfs", "6-48s", "cloud"), 28, "bulut GFS mid agirligi ayrilmali");
assert.equal(api.weightForModel("icon", "daily"), 30, "genel ICON long agirligi korunmali");
assert.equal(api.weightForModel("icon", "daily", "cloud"), 18, "bulut ICON long agirligi ayrilmali");

for (const field of ["cloud_cover", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high"]) {
  assert.match(html, new RegExp(`ensembleValuesAt\\(decisionResults, t, "${field}", horizon, "avg", "cloud"\\)`),
    `${field} bulut profilini kullanmali`);
}

for (const field of ["apparent_temperature", "relative_humidity_2m", "wind_speed_10m", "wind_gusts_10m", "dew_point_2m", "pressure_msl", "visibility"]) {
  const line = html.split("\n").find(candidate => candidate.includes(`"${field}"`) && candidate.includes("ensembleValuesAt"));
  assert.ok(line, `${field} ensemble cagrisi bulunmali`);
  assert.doesNotMatch(line, /"cloud"/, `${field} bulut profilini kullanmamali`);
}

assert.match(html, /const weightText = `Genel: %\$\{weight\} • Bulut: %\$\{cloudWeight\}`;/,
  "model karti genel ve bulut agirliklarini ayri gostermeli");

console.log("Parameter-specific Core 3 weights and 6-48h routing passed for v10.7.32.");
