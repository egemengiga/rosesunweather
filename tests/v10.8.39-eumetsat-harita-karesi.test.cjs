#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

function functionSource(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} bulunamadi`);
  const next = html.indexOf("\nfunction ", start + 1);
  assert.ok(next > start, `${name} sonu bulunamadi`);
  return html.slice(start, next);
}

const source = functionSource("precipObservationMapFrame");
const precipObservationMapFrame = new Function(`${source}; return precipObservationMapFrame;`)();
const h40b = { timeDimensionLayer: "h40b" };
const h63 = { timeDimensionLayer: "h63" };

assert.strictEqual(
  precipObservationMapFrame({ kaynak: "h40b", damga: "2026-09-22T03:20:00Z" }, h40b),
  "2026-09-22T03:20:00Z",
  "H40B karar karesi haritaya aktarilmali"
);
assert.strictEqual(
  precipObservationMapFrame({ kaynak: "h63", damga: "2026-09-22T03:15:00Z" }, h63),
  "2026-09-22T03:15:00Z",
  "H63 karar karesi haritaya aktarilmali"
);
assert.strictEqual(
  precipObservationMapFrame({ kaynak: "h40b", damga: "gecersiz" }, h40b),
  null,
  "gecersiz zaman TIME olarak kullanilmamali"
);
assert.strictEqual(
  precipObservationMapFrame({ kaynak: "eccc", damga: "2026-09-22T03:20:00Z" }, { timeDimensionLayer: "eccc" }),
  null,
  "EUMETSAT disi kaynak bu yoldan degismemeli"
);

const overlaySource = functionSource("precipOverlayTanimi");
assert.ok(overlaySource.includes("precipObservationMapFrame(value, t)"), "karar karesi katman secimine baglanmali");
assert.ok(overlaySource.includes("wmsTime: observationFrame"), "Leaflet WMS acik TIME almali");
assert.ok(overlaySource.includes("wmsFrameResolved: true"), "ikinci Capabilities istegi atlanmali");

console.log("v10.8.39 EUMETSAT karar/harita karesi: PASS (7 assertion)");
