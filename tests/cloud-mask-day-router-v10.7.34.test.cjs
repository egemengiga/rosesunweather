const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
const match = html.match(/async function fetchCurrentCloudObservation\(lat, lon(?:, options = \{\})?\) \{[\s\S]*?\n\}/);
assert.ok(match, "fetchCurrentCloudObservation block missing");

const calls = [];
const sandbox = {
  isNightForCloudObservation: () => false,
  selectEumetsatCloudMaskLayer: () => ({ layer: "msg_fes:clm", name: "Meteosat-0° (FES)" }),
  fetchEumetsatCloudMaskObservation: async () => {
    calls.push("mask");
    return { kind: "cloud-mask", usableForCloud: true, observedCloud: 30, localCloudPct: 30 };
  },
  fetchSatelliteCloudObservation: async () => {
    calls.push("radiation");
    return { kind: "radiation", directSun: true, directSunAgeMinutes: 12, source: "sat" };
  }
};
vm.createContext(sandbox);
vm.runInContext(`${match[0]}; globalThis.route = fetchCurrentCloudObservation;`, sandbox);

(async () => {
  const day = await sandbox.route(40.35, 27.98);
  assert.deepEqual(calls.sort(), ["mask", "radiation"], "covered daytime must request mask and radiation in parallel");
  assert.equal(day.kind, "cloud-mask");
  assert.equal(day.observationPeriod, "day");
  assert.equal(day.satelliteWeight, 0.50);
  assert.equal(day.directSun, true);

  calls.length = 0;
  sandbox.isNightForCloudObservation = () => true;
  const night = await sandbox.route(40.35, 27.98);
  assert.deepEqual(calls, ["mask"], "covered night must use Cloud Mask only");
  assert.equal(night.observationPeriod, "night");

  calls.length = 0;
  sandbox.isNightForCloudObservation = () => false;
  sandbox.selectEumetsatCloudMaskLayer = () => null;
  const outsideDay = await sandbox.route(40.71, -74.01);
  assert.deepEqual(calls, ["radiation"], "outside EUMETSAT daytime must try satellite-radiation fallback");
  assert.equal(outsideDay.kind, "radiation");

  calls.length = 0;
  sandbox.isNightForCloudObservation = () => true;
  const outsideNight = await sandbox.route(40.71, -74.01);
  assert.equal(outsideNight, null, "outside EUMETSAT night must stay Core3 fallback");
  assert.deepEqual(calls, []);

  console.log("v10.7.34 cloud-mask day/night routing contract passed.");
})().catch(error => { console.error(error); process.exit(1); });
