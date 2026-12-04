#!/usr/bin/env node
"use strict";

/*
 * Alternatif model adaylarini TEK Open-Meteo isteginde golge olarak olcer.
 * Uretim kararini veya modelSources listesini degistirmez. Bu bir kalibrasyon
 * araci degil; erisilebilirlik, kopya oy ve cogunluk hassasiyeti deneyidir.
 * Agirlik/esik onerisi ancak bagimsiz yer gercegi eklenince uretilebilir.
 */

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const ROOT = path.resolve(__dirname, "..");
const INDEX = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

const LOCATIONS = [
  { name: "Marmarakoy", lat: 40.3531, lon: 27.9763 },
  { name: "London", lat: 51.5074, lon: -0.1278 },
  { name: "New York", lat: 40.7128, lon: -74.0060 },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503 },
  { name: "Sydney", lat: -33.8688, lon: 151.2093 }
];

const CORE = ["ecmwf_ifs025", "gfs_seamless", "icon_seamless"];
const CANDIDATES = [
  "ecmwf_aifs025_single",
  "gem_seamless",
  "ukmo_seamless",
  "icon_global"
];
// Yalniz kopya teshisi icin sorgulanir; uretime eklenmeleri yasaktir.
const DUPLICATE_CONTROLS = ["icon_eu", "gem_global"];
const ALL_MODELS = [...CORE, ...CANDIDATES, ...DUPLICATE_CONTROLS];
const FIELDS = [
  "precipitation",
  "precipitation_probability",
  "weather_code",
  "relative_humidity_2m"
];
const RAIN_CODES = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77,
  80, 81, 82, 85, 86, 95, 96, 99
]);

const TRACE_RAIN_MAX_MM = 0.45;
const WEAK_RAIN_MIN_MM = 0.50;
const MEANINGFUL_RAIN_MIN_MM = 1.00;

function isNumber(value) {
  return value !== null && value !== undefined && Number.isFinite(Number(value));
}

function signals(code, precipitation, probability, humidity) {
  const amount = isNumber(precipitation) ? Number(precipitation) : 0;
  const prob = isNumber(probability) ? Number(probability) : null;
  const hum = isNumber(humidity) ? Number(humidity) : null;
  const rawRainy = RAIN_CODES.has(Number(code));
  const humidityOk = hum === null || hum >= 62;
  const strongHumidityOk = hum === null || hum >= 68;
  const significant =
    (rawRainy && amount >= MEANINGFUL_RAIN_MIN_MM && (prob === null || prob >= 25)) ||
    (amount >= MEANINGFUL_RAIN_MIN_MM && (prob === null || prob >= 25) && humidityOk) ||
    (amount >= WEAK_RAIN_MIN_MM && ((prob !== null && prob >= 45) || rawRainy) && humidityOk) ||
    (prob !== null && prob >= 70 && amount >= WEAK_RAIN_MIN_MM && strongHumidityOk) ||
    ([65, 75, 82, 86, 95, 96, 99].includes(Number(code)) &&
      ((prob !== null && prob >= 35) || amount >= WEAK_RAIN_MIN_MM));
  const trace = amount > 0 && amount <= TRACE_RAIN_MAX_MM && (
    (prob !== null && prob >= 35) || (rawRainy && (hum === null || hum >= 58))
  );
  return { trace, significant, rain: trace || significant };
}

function productionModelParams() {
  const block = INDEX.match(/const modelSources = \[([\s\S]*?)\n\];/);
  assert.ok(block, "modelSources blogu bulunamadi");
  return [...block[1].matchAll(/modelParam:\s*"([^"]+)"/g)].map(match => match[1]);
}

function valueAt(data, field, model, index) {
  return data.hourly?.[`${field}_${model}`]?.[index] ?? null;
}

function modelAvailable(data, model) {
  return FIELDS.some(field => Array.isArray(data.hourly?.[`${field}_${model}`]));
}

function modelSignal(data, model, index) {
  return signals(
    valueAt(data, "weather_code", model, index),
    valueAt(data, "precipitation", model, index),
    valueAt(data, "precipitation_probability", model, index),
    valueAt(data, "relative_humidity_2m", model, index)
  );
}

function consensus(data, models, index) {
  const rows = models
    .filter(model => modelAvailable(data, model))
    .map(model => ({ model, ...modelSignal(data, model, index) }));
  const needed = Math.max(2, Math.ceil(rows.length * 2 / 3));
  const rainVotes = rows.filter(row => row.rain).length;
  const significantVotes = rows.filter(row => row.significant).length;
  return {
    healthyModels: rows.length,
    needed,
    rainVotes,
    significantVotes,
    consensus: rows.length >= 2 && rainVotes >= needed,
    significantConsensus: rows.length >= 2 && significantVotes >= needed
  };
}

function comparePair(datasets, first, second) {
  let rows = 0;
  let exactRows = 0;
  let voteAgreementRows = 0;
  const byLocation = [];
  datasets.forEach((data, locationIndex) => {
    if (!modelAvailable(data, first) || !modelAvailable(data, second)) return;
    let localRows = 0;
    let localExact = 0;
    for (let index = 0; index < data.hourly.time.length; index += 1) {
      const a = FIELDS.map(field => valueAt(data, field, first, index));
      const b = FIELDS.map(field => valueAt(data, field, second, index));
      const exact = JSON.stringify(a) === JSON.stringify(b);
      const aSignal = modelSignal(data, first, index);
      const bSignal = modelSignal(data, second, index);
      rows += 1;
      localRows += 1;
      if (exact) { exactRows += 1; localExact += 1; }
      if (aSignal.rain === bSignal.rain &&
          aSignal.significant === bSignal.significant) voteAgreementRows += 1;
    }
    byLocation.push({
      location: LOCATIONS[locationIndex].name,
      rows: localRows,
      exactRows: localExact,
      exactPct: localRows ? Number((100 * localExact / localRows).toFixed(1)) : null
    });
  });
  return {
    first,
    second,
    rows,
    exactRows,
    exactPct: rows ? Number((100 * exactRows / rows).toFixed(1)) : null,
    voteAgreementPct: rows ? Number((100 * voteAgreementRows / rows).toFixed(1)) : null,
    byLocation
  };
}

function locationSummary(data, locationIndex) {
  const change = { raise: 0, drop: 0, same: 0 };
  let coreConsensusHours = 0;
  let sevenConsensusHours = 0;
  let coreSignificantHours = 0;
  let sevenSignificantHours = 0;
  for (let index = 0; index < data.hourly.time.length; index += 1) {
    const core = consensus(data, CORE, index);
    const seven = consensus(data, [...CORE, ...CANDIDATES], index);
    coreConsensusHours += Number(core.consensus);
    sevenConsensusHours += Number(seven.consensus);
    coreSignificantHours += Number(core.significantConsensus);
    sevenSignificantHours += Number(seven.significantConsensus);
    if (core.consensus === seven.consensus) change.same += 1;
    else if (seven.consensus) change.raise += 1;
    else change.drop += 1;
  }
  return {
    location: LOCATIONS[locationIndex].name,
    apiGrid: { latitude: data.latitude, longitude: data.longitude },
    hours: data.hourly.time.length,
    availableModels: ALL_MODELS.filter(model => modelAvailable(data, model)),
    coreConsensusHours,
    sevenConsensusHours,
    coreSignificantHours,
    sevenSignificantHours,
    change
  };
}

async function main() {
  assert.match(INDEX, /^const TRACE_RAIN_MAX_MM = 0\.45;$/m,
    "deneydeki iz yagis esigi production ile ayni olmali");
  assert.match(INDEX, /^const WEAK_RAIN_MIN_MM = 0\.50;$/m,
    "deneydeki zayif yagis esigi production ile ayni olmali");
  assert.match(INDEX, /^const MEANINGFUL_RAIN_MIN_MM = 1\.00;$/m,
    "deneydeki anlamli yagis esigi production ile ayni olmali");
  const production = productionModelParams();
  for (const forbidden of DUPLICATE_CONTROLS) {
    assert.equal(production.includes(forbidden), false,
      `${forbidden} uretim modelSources listesine eklenmemeli`);
  }

  const hours = 48;
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", LOCATIONS.map(location => location.lat).join(","));
  url.searchParams.set("longitude", LOCATIONS.map(location => location.lon).join(","));
  url.searchParams.set("hourly", FIELDS.join(","));
  url.searchParams.set("models", ALL_MODELS.join(","));
  url.searchParams.set("timezone", "GMT");
  url.searchParams.set("forecast_hours", String(hours));

  const startedAt = Date.now();
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(30000)
  });
  assert.equal(response.ok, true, `Open-Meteo HTTP ${response.status}`);
  const raw = await response.text();
  const datasets = JSON.parse(raw);
  assert.equal(Array.isArray(datasets), true, "coklu konum yaniti dizi olmali");
  assert.equal(datasets.length, LOCATIONS.length, "bes konumun tamami donmeli");

  const result = {
    measuredAt: new Date().toISOString(),
    request: {
      count: 1,
      locations: LOCATIONS.length,
      models: ALL_MODELS.length,
      forecastHours: hours,
      responseBytes: Buffer.byteLength(raw),
      elapsedMs: Date.now() - startedAt
    },
    productionModelParams: production,
    candidates: CANDIDATES,
    forbiddenProductionDuplicates: DUPLICATE_CONTROLS,
    locations: datasets.map(locationSummary),
    duplicateChecks: [
      comparePair(datasets, "icon_seamless", "icon_eu"),
      comparePair(datasets, "gem_seamless", "gem_global")
    ],
    calibrationDecision: {
      integrateIntoProductionVote: false,
      thresholdRecommendation: null,
      weightRecommendation: null,
      reason: "Tahminler model bagimsizligini ve oy hassasiyetini olcer; bagimsiz yer gercegi olmadan dogruluk esigi veya agirlik kalibre edilemez."
    }
  };

  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => {
  console.error(`ALTERNATIF MODEL DENEYI BASARISIZ: ${error.stack || error}`);
  process.exitCode = 1;
});
