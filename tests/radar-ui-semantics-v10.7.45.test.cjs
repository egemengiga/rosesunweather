// v10.7.45 — Radar/UI semantic reachability hardening.
// Scope: UI branch precedence, source-accurate car-wash wording, dynamic i18n.
// Decision engine, radar thresholds, reality-cloud.js and suncalc.js are out of scope.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
const failures = [];
const check = (name, ok, detail="") => { if (!ok) failures.push(name + (detail ? `\n    ${detail}` : "")); };

// 1) Ornekli canonical reachability: use the production else-if predicate text.
const externalDry = html.match(/else if \((wttrReality\.precip <= 0 && practicalPrecip <= 0 && !condition\.rainy && !traceOnly && !radarOccurrence)\) \{/);
assert.ok(externalDry, "v10.7.45 external-dry predicate not found");
const radarAware = html.match(/else if \((practicalPrecip <= 0 && !condition\.rainy && !traceOnly)\) \{\s*\/\/ v10\.7\.44:[\s\S]*?const dryRadarDbz = radarOccurrence \? radarDbz : null;/);
assert.ok(radarAware, "v10.7.44 radar-aware dry branch not found");

const evalCond = (expr, vars) => Function(...Object.keys(vars), `return (${expr});`)(...Object.values(vars));
const ornekli = {
  wttrReality: { precip: 0 },
  practicalPrecip: 0,
  condition: { rainy: false },
  traceOnly: false,
  radarOccurrence: true
};
check("Ornekli: external dry branch must NOT swallow 21 dBZ radar occurrence",
  evalCond(externalDry[1], ornekli) === false,
  externalDry[1]);
check("Ornekli: radar-aware dry branch must remain reachable",
  evalCond(radarAware[1], ornekli) === true,
  radarAware[1]);
check("branch order changed unexpectedly",
  html.indexOf(externalDry[0]) < html.indexOf('const dryRadarDbz = radarOccurrence ? radarDbz : null;'));

// 2) Dynamic leadText i18n: no raw ${leadText} may be appended to dynamic mm.
const rainDecisionStart = html.indexOf('const rainBox = document.getElementById("rainDecision")');
const rainDecisionEnd = html.indexOf('translateElementTree(rainBox);', rainDecisionStart);
assert.ok(rainDecisionStart >= 0 && rainDecisionEnd > rainDecisionStart, "rainDecision block not found");
const rainDecision = html.slice(rainDecisionStart, rainDecisionEnd);
check("raw dynamic leadText still leaks into rainDecision", !/\$\{leadText\}/.test(rainDecision));
const translatedLeadCount = (rainDecision.match(/\$\{translateUiText\(leadText\)\}/g) || []).length;
check("all three dynamic leadText paths must translate before suffixing", translatedLeadCount === 3,
  `count=${translatedLeadCount}`);

// 3) Car-wash source semantics: no generic radar fallback after radarEchoSentence.
const carStart = html.indexOf('function renderCarWashingDecision');
const carEnd = html.indexOf('\nfunction ', carStart + 10);
const car = html.slice(carStart, carEnd > carStart ? carEnd : html.length);
check("car wash still invents radar via generic fallback",
  !/carWashEchoSentence\s*\|\|\s*translateUiText\("Canlı radar konum üzerinde yağış ekosu gösteriyor\."\)/.test(car));
check("car wash external current confirmation source is missing",
  /currentContext\?\.currentRainConfirmed \|\| currentExternal\?\.wttrTrustedForOccurrence/.test(car));
check("car wash keeps dBZ-aware radar sentence",
  /const carWashEchoSentence = radarEchoSentence\(currentContext\?\.radarDbz\)/.test(car));

// 4) Keep v10.7.44 dBZ semantics intact.
check("weak/moderate/heavy helper removed", /function radarEchoStrengthClass\(dbz\)/.test(html));
check("heavy threshold changed", /value >= RAINVIEWER_HEAVY_DBZ/.test(html));
check("echo threshold changed", /value < RAINVIEWER_ECHO_DBZ/.test(html));

if (failures.length) {
  console.error("FAIL: v10.7.45 radar/UI semantic hardening");
  failures.forEach(f => console.error("  - " + f));
  process.exit(1);
}
console.log("v10.7.45 radar/UI semantic hardening: PASS");
