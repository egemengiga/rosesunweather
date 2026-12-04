// Global location analysis test — v10.7.25
// Read-ONLY: analyzes live API responses for 10 worldwide locations.
// No file/state mutation. Only analysis + report.

const LOCATIONS = [
  { name: "Bandırma (TR)", lat: 40.3522, lon: 27.9766 },
  { name: "New York (US)", lat: 40.7128, lon: -74.0060 },
  { name: "Tromsø (NO)", lat: 69.6492, lon: 18.9553 },
  { name: "Sydney (AU)", lat: -33.8688, lon: 151.2093 },
  { name: "Tokyo (JP)", lat: 35.6762, lon: 139.6503 },
  { name: "Berlin (DE)", lat: 52.5200, lon: 13.4050 },
  { name: "São Paulo (BR)", lat: -23.5505, lon: -46.6333 },
  { name: "Nairobi (KE)", lat: -1.2921, lon: 36.8219 },
  { name: "Reykjavík (IS)", lat: 64.1466, lon: -21.9426 },
  { name: "Singapore (SG)", lat: 1.3521, lon: 103.8198 },
];

const MODELS = [
  { key: "best", param: "best_match" },
  { key: "ecmwf", param: "ecmwf_ifs025" },
  { key: "gfs", param: "gfs_seamless" },
  { key: "icon", param: "icon_seamless" },
];

const hourlyVars = [
  "temperature_2m", "apparent_temperature", "precipitation",
  "precipitation_probability", "weather_code", "is_day", "cloud_cover",
  "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high", "uv_index",
  "uv_index_clear_sky", "relative_humidity_2m", "wind_speed_10m",
  "wind_direction_10m", "wind_gusts_10m", "dew_point_2m", "pressure_msl",
  "snowfall", "snow_depth", "visibility",
];

const dailyVars = [
  "weather_code", "temperature_2m_max", "temperature_2m_min",
  "precipitation_sum", "precipitation_probability_max", "wind_speed_10m_max",
  "wind_gusts_10m_max", "wind_direction_10m_dominant", "sunrise", "sunset",
  "snowfall_sum",
];

function buildUrl(modelParam, lat, lon) {
  return "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${lat}&longitude=${lon}` +
    `&hourly=${hourlyVars.join(",")}` +
    `&daily=${dailyVars.join(",")}` +
    `&models=${encodeURIComponent(modelParam)}` +
    `&timezone=auto&forecast_days=7`;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, data: await res.json() };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    clearTimeout(t);
  }
}

function analyze(data) {
  const h = data.hourly || {};
  const d = data.daily || {};
  const tz = data.timezone || null;
  const times = Array.isArray(h.time) ? h.time : [];
  const dtimes = Array.isArray(d.time) ? d.time : [];

  const issues = [];
  if (!tz) issues.push("timezone_missing");

  // is_day coverage
  if (Array.isArray(h.is_day)) {
    const hasDay = h.is_day.some(v => v === 1);
    const hasNight = h.is_day.some(v => v === 0);
    if (!hasDay) issues.push("no_daytime_hours");
    if (!hasNight) issues.push("no_nighttime_hours");
  } else {
    issues.push("is_day_missing");
  }

  // temperature sanity
  if (Array.isArray(h.temperature_2m)) {
    const valid = h.temperature_2m.filter(v => Number.isFinite(v));
    if (valid.length) {
      const min = Math.min(...valid);
      const max = Math.max(...valid);
      if (min < -90 || max > 60) issues.push("temperature_out_of_range");
    }
  }

  // sentinel / null scans across hourly numeric arrays
  const hourlyKeys = Object.keys(h).filter(k => k !== "time");
  for (const k of hourlyKeys) {
    const arr = h[k];
    if (!Array.isArray(arr)) continue;
    if (arr.length !== times.length) issues.push(`length_mismatch:${k}`);
    const nulls = arr.filter(v => v === null).length;
    if (nulls > 0) issues.push(`nulls:${k}:${nulls}`);
  }

  // day/night consistency: is_day vs sunrise/sunset
  if (Array.isArray(d.sunrise) && Array.isArray(d.sunset)) {
    if (d.sunrise.length !== dtimes.length || d.sunset.length !== dtimes.length) {
      issues.push("sun_events_length_mismatch");
    }
  } else {
    issues.push("sun_events_missing");
  }

  const firstTemp = Array.isArray(h.temperature_2m) ? h.temperature_2m[0] : null;
  const hourlyCount = times.length;
  const dailyCount = dtimes.length;

  return { tz, hourlyCount, dailyCount, firstTemp, issues };
}

(async () => {
  const report = [];
  const failures = [];
  const started = new Date().toISOString();

  for (const loc of LOCATIONS) {
    const row = { location: loc.name, lat: loc.lat, lon: loc.lon, models: {} };
    for (const m of MODELS) {
      const url = buildUrl(m.param, loc.lat, loc.lon);
      const r = await fetchJson(url);
      if (!r.ok) {
        row.models[m.key] = { ok: false, error: r.error };
        failures.push(`${loc.name}/${m.key}: ${r.error}`);
        continue;
      }
      const a = analyze(r.data);
      row.models[m.key] = {
        ok: true,
        tz: a.tz,
        hourly: a.hourlyCount,
        daily: a.dailyCount,
        firstTempC: a.firstTemp,
        issues: a.issues,
      };
      if (a.issues.length) {
        failures.push(`${loc.name}/${m.key}: ${a.issues.join(", ")}`);
      }
    }
    report.push(row);
  }

  // print report
  console.log("=== GERCEK HAVA v10.7.25 — GLOBAL LOCATION ANALYSIS ===");
  console.log("Started:", started);
  console.log("Locations:", LOCATIONS.length, "| Models/loc:", MODELS.length);
  console.log("Total requests:", LOCATIONS.length * MODELS.length);
  console.log("");

  for (const row of report) {
    console.log(`📍 ${row.location}  (${row.lat}, ${row.lon})`);
    for (const [mk, mv] of Object.entries(row.models)) {
      if (!mv.ok) {
        console.log(`   ✗ ${mk.toUpperCase()}: ERROR ${mv.error}`);
        continue;
      }
      const iss = mv.issues.length ? ` ⚠ [${mv.issues.join(", ")}]` : " ✓";
      console.log(
        `   ${mk.toUpperCase().padEnd(6)} tz=${(mv.tz || "--").padEnd(20)} hourly=${String(mv.hourly).padStart(4)} daily=${mv.daily} firstTemp=${mv.firstTemp ?? "--"}°C${iss}`
      );
    }
    console.log("");
  }

  const totalChecks = LOCATIONS.length * MODELS.length;
  const errorCount = failures.length;
  console.log("=== SUMMARY ===");
  console.log(`Requests OK: ${totalChecks - errorCount}/${totalChecks}`);
  console.log(`Problems: ${errorCount}`);
  if (failures.length) {
    console.log("--- Details ---");
    failures.forEach(f => console.log("  " + f));
  }
  console.log("\nVerdict: " + (errorCount === 0 ? "ALL PASS" : "ISSUES FOUND"));
  process.exit(errorCount === 0 ? 0 : 1);
})();
