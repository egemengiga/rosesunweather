/* Gerçek Open-Meteo arşiv yanıtlarını fixture olarak kaydeder (ağ gerekir).
 * Kullanım: node gecmis/tests/fixture-al.mjs
 * Üretim koduyla AYNI URL kurucusunu kullanır (buildArchiveUrl). */
import { writeFileSync } from "node:fs";
import { buildArchiveUrl, archiveWindow } from "../js/history-api.js";

const out = new URL("./fixtures/", import.meta.url);
const cases = [
  ["bandirma-1986-02-06", 40.3522, 27.9767, "1986-02-06"],
  ["newyork-2024-03-10-dst", 40.7143, -74.006, "2024-03-10"],
  ["newyork-2024-11-03-dst", 40.7143, -74.006, "2024-11-03"],
  ["tokyo-1940-01-01", 35.6895, 139.6917, "1940-01-01"],
  ["mcmurdo-2020-01-10-polar", -77.846, 166.676, "2020-01-10"]
];
for (const [name, lat, lon, date] of cases) {
  const { start, end } = archiveWindow(date, "2026-10-05");
  const url = buildArchiveUrl({ lat, lon, startIso: start, endIso: end });
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  writeFileSync(new URL(`${name}.json`, out), text);
  console.log(r.status, name, start, end, text.length + "B");
}
