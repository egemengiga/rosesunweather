const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
const block = html.match(/function angularDistanceDeg[\s\S]*?function selectEumetsatNightLayer[\s\S]*?\n\}/);
assert.ok(block, "EUMETSAT router block missing");
const sandbox = {};
Function(`${block[0]}\nthis.angularDistanceDeg=angularDistanceDeg;this.selectEumetsatCloudMaskLayer=selectEumetsatCloudMaskLayer;`).call(sandbox);
const { angularDistanceDeg, selectEumetsatCloudMaskLayer: select } = sandbox;

// Stable FES routing: working Turkey/Europe locations must not move to IODC.
for (const [name, lat, lon] of [
  ["Bandirma", 40.35, 27.98],
  ["Istanbul", 41.01, 28.97],
  ["Ankara", 39.93, 32.86],
  ["London", 51.51, -0.13],
  ["Moscow", 55.76, 37.62],
  ["Reykjavik", 64.15, -21.94],
  ["Buenos Aires", -34.60, -58.38]
]) {
  const route = select(lat, lon);
  assert.ok(route, `${name} unexpectedly lost EUMETSAT route`);
  assert.equal(route.layer, "msg_fes:clm", `${name} must remain on FES`);
}

// IODC center is Meteosat-9 at 45.5E.
assert.equal(Math.round(angularDistanceDeg(0, 45.5, 0, 45.5)), 0);
for (const [name, lat, lon] of [
  ["Delhi", 28.61, 77.21],
  ["Karachi", 24.86, 67.00],
  ["Tashkent", 41.30, 69.24],
  ["Jakarta", -6.21, 106.85]
]) {
  const route = select(lat, lon);
  assert.ok(route, `${name} should be inside IODC safe route`);
  assert.equal(route.layer, "msg_iodc:clm", `${name} should use IODC`);
  assert.equal(route.name, "Meteosat-45.5°E (IODC)");
}

// v10.7.35 safe limb: legacy 70-degree selection must not survive the center change.
// Equator 111.4E is ~65.9 degrees from 45.5E -> inside; 112.0E is ~66.5 -> outside.
const inside = select(0, 111.4);
assert.ok(inside);
assert.equal(inside.layer, "msg_iodc:clm");
assert.equal(select(0, 112.0), null, "IODC safe angular limit must be 66 degrees, not legacy 70");
assert.equal(select(0, 113.5), null, "Outside official longitude bound must be rejected");
assert.equal(select(68.0, 45.5), null, "Outside official latitude bound must be rejected");

// Regions outside EUMETSAT must cleanly fall through to global model fallback.
assert.equal(select(40.71, -74.01), null, "New York should fall through to global fallback");
assert.equal(select(35.68, 139.65), null, "Tokyo should fall through when no EUMETSAT mask applies");
assert.equal(select(-33.87, 151.21), null, "Sydney should fall through when no EUMETSAT mask applies");

console.log("v10.7.35 IODC 45.5E/66deg/product-bounds routing contract passed.");
