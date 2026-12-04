#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

function functionSource(name) {
  const start = HTML.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} bulunamadi`);
  const brace = HTML.indexOf("{", start);
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = brace; i < HTML.length; i++) {
    const ch = HTML[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) return HTML.slice(start, i + 1);
  }
  throw new Error(`${name} kapanisi bulunamadi`);
}

function sourceBetween(startMarker, endMarker) {
  const start = HTML.indexOf(startMarker);
  const end = HTML.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0, `${startMarker} bulunamadi`);
  assert.ok(end > start, `${endMarker} bulunamadi`);
  return HTML.slice(start, end);
}

const isValidNumber = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const segmentPrecipKnown = segment => segment?.precipKnown !== false;
const logicalSource = functionSource("logicalDayRainHeader");
const logicalDayRainHeader = new Function(
  "isValidNumber",
  "segmentPrecipKnown",
  `${logicalSource}; return logicalDayRainHeader;`
)(isValidNumber, segmentPrecipKnown);

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS ${name}`);
  } catch (error) {
    console.error(`  FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

console.log("\n=== v10.8.38 yagis sunum tutarliligi ===");

const bandirma = [
  { available: true, precipKnown: true, precipSum: 2.65, maxProb: 60 },
  { available: true, precipKnown: true, precipSum: 1.01, maxProb: 73 },
  { available: true, precipKnown: true, precipSum: 0.88, maxProb: 55 },
  { available: true, precipKnown: true, precipSum: 7.29, maxProb: 83 }
];

check("dort dilim ayni mantiksal gun toplaminda birlesir", () => {
  const result = logicalDayRainHeader(bandirma, 5.91, 83);
  assert.strictEqual(result.source, "logical-segments");
  assert.ok(Math.abs(result.amount - 11.83) < 1e-9, `toplam=${result.amount}`);
  assert.strictEqual(result.probability, 83);
});

check("tek gece dilimi baslik toplamindan buyuk kalmaz", () => {
  const result = logicalDayRainHeader(bandirma, 5.91, 83);
  assert.ok(result.amount >= bandirma[3].precipSum);
});

check("eksik dilimde kanonik gunluk alana geri doner", () => {
  const result = logicalDayRainHeader(bandirma.slice(0, 3), 5.91, 83);
  assert.deepStrictEqual(result, { amount: 5.91, probability: 83, source: "calendar-fallback" });
});

check("bilinmeyen yagis eksiksiz sayilmaz", () => {
  const rows = bandirma.map(row => ({ ...row }));
  rows[2].precipKnown = false;
  assert.strictEqual(logicalDayRainHeader(rows, 5.91, 83).source, "calendar-fallback");
});

check("saatlik kart pratik skoru olasilik gibi sunmaz", () => {
  const source = sourceBetween("function renderHourly(", "function getWeeklyForecastState(");
  // v10.9.03: saatlik matris; satir adi saatlikMatrisSatirlari tablosundan, deger ayni bicimde.
  assert.ok(source.includes('["olasilik", "Yağış riski"]'));
  assert.ok(source.includes('${s.prob ?? "--"}/100'));
  assert.ok(!source.includes("İht: %"));
});

check("gunluk baslik ve dilimler ayni risk semantigini kullanir", () => {
  const source = sourceBetween("function renderDaily(", "function cleanLocationPart(");
  assert.ok(source.includes("logicalDayRainHeader(segments"));
  assert.ok(source.includes('${rainRiskLabel} ${seg.maxProb ?? "--"}/100'));
  assert.ok(source.includes('rainHeader.source === "logical-segments"'));
  assert.ok(source.includes('${rainRiskLabel} ${rainHeader.probability ?? "--"}/100'));
  assert.ok(source.includes('${modelRainProbabilityLabel}:'));
  assert.ok(!source.includes("İht: %"));
});

check("ham model olasiligi karti yuzde olarak korunur", () => {
  const source = sourceBetween("function renderCurrent(", "function formatEta(");
  assert.ok(source.includes("best.modelPrecipProb"));
  assert.ok(source.includes('`%${gosterilenOlasilik}`'));
});

check("TR EN DE risk etiketleri mevcut", () => {
  assert.ok(HTML.includes('"Yağış riski:": "Rain risk:"'));
  assert.ok(HTML.includes('"Yağış riski:": "Regenrisiko:"'));
});

if (!process.exitCode) console.log(`\n${passed} GECEN · 0 BASARISIZ`);
