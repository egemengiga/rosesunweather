/* RoseSun Weather · Geçmiş — yanıt doğrulama ve günlük özet (DOM'suz, saf).
 *
 * Tüm değerler METRİK tutulur (°C, km/sa, mm, cm, hPa). Birim dönüşümü
 * YALNIZ gösterim anında, tek bir yerde yapılır (history-i18n.js) — böylece
 * °F / mph iki kez uygulanamaz.
 *
 * Günlük değerler API'nin `daily` toplamlarından ALINMAZ: o toplamlar API'nin
 * (bugünkü ofsetle kaydırılmış) gün sınırına göre hesaplanır. Burada seçilen
 * yerel günün gerçek saatlerinden yeniden hesaplanır.
 */

import {
  DAY_PARTS,
  dayPartForHour,
  expectedHourCount,
  offsetSeconds,
  parseApiUtcStamp,
  zonedDateIso,
  zonedParts
} from "./history-time.js";

export const HOURLY_VARIABLES = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "dew_point_2m",
  "precipitation",
  "rain",
  "snowfall",
  "weather_code",
  "cloud_cover",
  "pressure_msl",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "sunshine_duration"
];

export const DAILY_VARIABLES = ["sunrise", "sunset", "daylight_duration"];

const KNOWN_WMO = new Set([0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]);

export class HistoryDataError extends Error {
  constructor(kind, detail = "") {
    super(`${kind}${detail ? `: ${detail}` : ""}`);
    this.name = "HistoryDataError";
    this.kind = kind;
  }
}

/* Yokluk-duyarlı sayı okuyucu (ana uygulama v10.8.14 dersi):
 * Number(null) / Number("") / Number([]) sessizce 0 olur. Burada yalnız gerçek
 * sonlu `number` kabul edilir; geri kalan her şey `null` (= veri yok). */
export function readNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readArray(source, key, length) {
  const arr = source?.[key];
  if (!Array.isArray(arr) || arr.length !== length) return new Array(length).fill(null);
  return arr.map(readNumber);
}

/* Arşiv yanıtını doğrular ve normalize eder. Biçim bozuksa HistoryDataError
 * fırlatır; tek tek eksik değişkenler hata değildir, null olarak taşınır. */
export function normalizeArchiveResponse(json) {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new HistoryDataError("shape", "root");
  if (json.error === true) throw new HistoryDataError("shape", "error-flag");
  const hourly = json.hourly;
  if (!hourly || typeof hourly !== "object" || !Array.isArray(hourly.time) || hourly.time.length === 0) {
    throw new HistoryDataError("shape", "hourly.time");
  }
  // İstek timezone=GMT ile yapılır; yine de sunucu bir ofset uyguladıysa geri alınır.
  const off = readNumber(json.utc_offset_seconds) ?? 0;
  const times = hourly.time.map(stamp => parseApiUtcStamp(stamp, off));
  if (times.some(ms => ms === null)) throw new HistoryDataError("shape", "time-stamp");
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] !== 3600000) throw new HistoryDataError("shape", "time-step");
  }
  const values = {};
  for (const key of HOURLY_VARIABLES) values[key] = readArray(hourly, key, times.length);

  const daily = json.daily && typeof json.daily === "object" ? json.daily : null;
  const sunEvents = [];
  const polarMarks = [];
  if (daily && Array.isArray(daily.time)) {
    const n = daily.time.length;
    const rises = Array.isArray(daily.sunrise) && daily.sunrise.length === n ? daily.sunrise : [];
    const sets = Array.isArray(daily.sunset) && daily.sunset.length === n ? daily.sunset : [];
    const lengths = readArray(daily, "daylight_duration", n);
    for (let i = 0; i < n; i++) {
      const dayMs = parseApiUtcStamp(`${daily.time[i]}T12:00`, 0);
      const len = lengths[i];
      // Kutup günü/gecesinde API sunrise/sunset alanına gün başı damgası yazar
      // (McMurdo Ocak: daylight 86400, Haziran: 0 — ölçüldü). Bunlar olay değildir.
      if (len === 0 || len === 86400) {
        if (dayMs !== null) polarMarks.push({ ms: dayMs, kind: len === 0 ? "night" : "day" });
        continue;
      }
      const rise = parseApiUtcStamp(rises[i], off);
      const set = parseApiUtcStamp(sets[i], off);
      if (rise !== null) sunEvents.push({ ms: rise, kind: "sunrise" });
      if (set !== null) sunEvents.push({ ms: set, kind: "sunset" });
    }
  }
  return {
    times,
    values,
    sunEvents,
    polarMarks,
    meta: {
      latitude: readNumber(json.latitude),
      longitude: readNumber(json.longitude),
      elevation: readNumber(json.elevation)
    }
  };
}

/* ---- İstatistik yardımcıları (null'u atlar; hiç değer yoksa null) -------- */

function present(arr) {
  return arr.filter(v => v !== null);
}

export function mean(arr) {
  const p = present(arr);
  return p.length ? p.reduce((a, b) => a + b, 0) / p.length : null;
}

export function min(arr) {
  const p = present(arr);
  return p.length ? Math.min(...p) : null;
}

export function max(arr) {
  const p = present(arr);
  return p.length ? Math.max(...p) : null;
}

export function sum(arr) {
  const p = present(arr);
  return p.length ? p.reduce((a, b) => a + b, 0) : null;
}

/* Baskın rüzgâr yönü: hıza göre ağırlıklı vektör ortalaması (meteorolojik
 * "nereden esiyor" açısı). Yönler birbirini götürüyorsa (bileşke < %15)
 * "değişken" sayılır ve null döner — uydurulmuş bir yön gösterilmez. */
export function dominantDirection(speeds, directions) {
  let x = 0;
  let y = 0;
  let total = 0;
  for (let i = 0; i < speeds.length; i++) {
    const s = speeds[i];
    const d = directions[i];
    if (s === null || d === null || s <= 0) continue;
    const r = (d * Math.PI) / 180;
    x += s * Math.sin(r);
    y += s * Math.cos(r);
    total += s;
  }
  if (total <= 0) return null;
  if (Math.hypot(x, y) / total < 0.15) return null;
  const deg = (Math.atan2(x, y) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
}

export function isPrecipCode(code) {
  return code !== null && code >= 51;
}

export function isThunderCode(code) {
  return code === 95 || code === 96 || code === 99;
}

function modeWithSeverityTieBreak(codes) {
  const counts = new Map();
  for (const c of codes) counts.set(c, (counts.get(c) || 0) + 1);
  let best = null;
  let bestCount = -1;
  for (const [code, count] of counts) {
    if (count > bestCount || (count === bestCount && code > best)) {
      best = code;
      bestCount = count;
    }
  }
  return best;
}

/* Bir zaman diliminin TEMSİLÎ WMO kodu — deterministik ve belgeli:
 *  1. Bilinmeyen / eksik kodlar atlanır.
 *  2. Yağış kodlu (>= 51) saat sayısı, dilimdeki geçerli saatlerin en az
 *     %25'i VE en az 2 saat ise: en sık yağış kodu (eşitlikte daha şiddetli,
 *     yani büyük kod).
 *  3. Değilse: yağışsız kodlar (0,1,2,3,45,48) içinde en sık olan
 *     (eşitlikte büyük kod).
 *  4. Yağışsız kod hiç yoksa: tüm geçerli kodların en sık olanı.
 * Open-Meteo'nun günlük `weather_code`'u "günün EN ŞİDDETLİ saati"dir;
 * 23:00'teki tek 0,3 mm çiseleme bütün günü "çiseleme" yapıyordu
 * (Bandırma 06.02.1986 ölçümü). Burada çoğunluk esas, yağış ayrıca not edilir. */
export function representativeCode(codes) {
  const valid = codes.filter(c => c !== null && KNOWN_WMO.has(c));
  if (!valid.length) return null;
  const precip = valid.filter(isPrecipCode);
  const threshold = Math.max(2, Math.ceil(valid.length * 0.25));
  if (precip.length >= threshold) return modeWithSeverityTieBreak(precip);
  const dry = valid.filter(c => !isPrecipCode(c));
  if (dry.length) return modeWithSeverityTieBreak(dry);
  return modeWithSeverityTieBreak(valid);
}

export const PRECIP_HOUR_THRESHOLD_MM = 0.1;

function aggregate(records) {
  const col = key => records.map(r => r.values[key]);
  const precip = col("precipitation");
  const precipKnown = present(precip);
  const codes = col("weather_code");
  return {
    count: records.length,
    tMin: min(col("temperature_2m")),
    tMax: max(col("temperature_2m")),
    tMean: mean(col("temperature_2m")),
    aMin: min(col("apparent_temperature")),
    aMax: max(col("apparent_temperature")),
    aMean: mean(col("apparent_temperature")),
    precip: sum(precip),
    rain: sum(col("rain")),
    snow: sum(col("snowfall")),
    precipHours: precipKnown.length ? precipKnown.filter(v => v >= PRECIP_HOUR_THRESHOLD_MM).length : null,
    rhMean: mean(col("relative_humidity_2m")),
    dewMean: mean(col("dew_point_2m")),
    cloudMean: mean(col("cloud_cover")),
    pressureMean: mean(col("pressure_msl")),
    windMax: max(col("wind_speed_10m")),
    windMean: mean(col("wind_speed_10m")),
    gustMax: max(col("wind_gusts_10m")),
    windDir: dominantDirection(col("wind_speed_10m"), col("wind_direction_10m")),
    sunshineSec: sum(col("sunshine_duration")),
    code: representativeCode(codes),
    thunder: codes.some(isThunderCode)
  };
}

function hourLabel(parts) {
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

/* Normalize edilmiş yanıttan seçilen YEREL günü çıkarır ve özetler.
 * `nowMs`'ten sonraki (henüz yaşanmamış) saatler savunma amaçlı atılır. */
export function buildDayModel(normalized, { dateIso, timeZone, nowMs = Date.now(), archiveStartMs = Date.UTC(1940, 0, 1) }) {
  const records = [];
  for (let i = 0; i < normalized.times.length; i++) {
    const ms = normalized.times[i];
    if (ms >= nowMs) continue;
    if (zonedDateIso(ms, timeZone) !== dateIso) continue;
    const parts = zonedParts(ms, timeZone);
    const values = {};
    for (const key of HOURLY_VARIABLES) values[key] = normalized.values[key][i];
    records.push({
      ms,
      hour: parts.hour,
      minute: parts.minute,
      label: hourLabel(parts),
      part: dayPartForHour(parts.hour),
      offset: offsetSeconds(ms, timeZone),
      values
    });
  }

  // Geri alma (DST bitişi) gününde aynı duvar saati iki kez yaşanır:
  // etiketler ofsetle ayrıştırılır, hiçbir kayıt silinmez.
  const labelCounts = new Map();
  for (const r of records) labelCounts.set(r.label, (labelCounts.get(r.label) || 0) + 1);
  for (const r of records) r.duplicateLabel = labelCounts.get(r.label) > 1;

  const expected = expectedHourCount(dateIso, timeZone);
  const withAnyValue = records.filter(r => HOURLY_VARIABLES.some(k => r.values[k] !== null));
  const offsets = [...new Set(records.map(r => r.offset))];

  // Güneş olayları: üç UTC gününün olaylarından yerel tarihi seçilen güne düşenler.
  const localEvents = normalized.sunEvents.filter(e => zonedDateIso(e.ms, timeZone) === dateIso);
  const sunrise = localEvents.find(e => e.kind === "sunrise") || null;
  const sunset = localEvents.find(e => e.kind === "sunset") || null;
  let polar = null;
  if (!sunrise && !sunset && normalized.polarMarks.length) {
    // Seçilen yerel günün ortasına en yakın UTC gününün işareti kullanılır.
    const mid = records.length ? records[Math.floor(records.length / 2)].ms : null;
    if (mid !== null) {
      let bestMark = null;
      for (const mark of normalized.polarMarks) {
        if (!bestMark || Math.abs(mark.ms - mid) < Math.abs(bestMark.ms - mid)) bestMark = mark;
      }
      if (bestMark && Math.abs(bestMark.ms - mid) <= 18 * 3600000) polar = bestMark.kind;
    }
  }

  for (const r of records) {
    if (polar === "night") r.isNight = true;
    else if (polar === "day") r.isNight = false;
    else if (sunrise && sunset) r.isNight = r.ms < sunrise.ms || r.ms >= sunset.ms;
    else r.isNight = r.hour < 6 || r.hour >= 18;
  }

  const day = aggregate(records);
  const parts = DAY_PARTS.map(p => {
    const inPart = records.filter(r => r.part === p.key);
    const agg = aggregate(inPart);
    // Dilim ikonu: dilimin ortasındaki saat gece mi?
    const midRecord = inPart[Math.floor(inPart.length / 2)];
    return { key: p.key, from: p.from, to: p.to, isNight: midRecord ? midRecord.isNight : p.key === "night", ...agg };
  });

  const precipParts = parts.filter(p => p.precip !== null && p.precip >= PRECIP_HOUR_THRESHOLD_MM).map(p => p.key);
  const missingHours = Math.max(0, expected - withAnyValue.length);
  const startsAtArchiveBoundary = records.length > 0 && normalized.times[0] === archiveStartMs && records[0].ms === archiveStartMs && missingHours > 0;

  return {
    dateIso,
    timeZone,
    hours: records,
    expectedHours: expected,
    presentHours: withAnyValue.length,
    missingHours,
    missingReason: startsAtArchiveBoundary ? "archive-start" : missingHours > 0 ? "gap" : null,
    offsets,
    day,
    parts,
    precipParts,
    sun: {
      sunrise: sunrise ? { ms: sunrise.ms } : null,
      sunset: sunset ? { ms: sunset.ms } : null,
      polar,
      daylightSec: sunrise && sunset && sunset.ms > sunrise.ms ? (sunset.ms - sunrise.ms) / 1000 : null
    },
    meta: normalized.meta
  };
}

/* Özet cümlesinin yapı taşları — metne çevirme history-i18n.js'tedir.
 * Sıcaklık sınıfı, kartlarda gösterilen AYNI günlük ortalamadan türetilir
 * (ana uygulama v10.8.65 dersi: özet ile kart aynı kademeyi kullanmalı). */
export function temperatureClass(meanC) {
  if (meanC === null) return null;
  if (meanC < 0) return "freezing";
  if (meanC < 8) return "cold";
  if (meanC < 15) return "cool";
  if (meanC < 22) return "mild";
  if (meanC < 28) return "warm";
  return "hot";
}

export function skyKey(code) {
  if (code === null) return null;
  if (code === 0) return "clear";
  if (code === 1) return "mostlyClear";
  if (code === 2) return "partlyCloudy";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 55) return "drizzle";
  if (code === 56 || code === 57) return "freezingDrizzle";
  if (code >= 61 && code <= 65) return "rain";
  if (code === 66 || code === 67) return "freezingRain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "showers";
  if (code === 85 || code === 86) return "snowShowers";
  if (isThunderCode(code)) return "thunder";
  return null;
}

export function summaryParts(model) {
  const d = model.day;
  const tempClass = temperatureClass(d.tMean);
  const sky = skyKey(d.code);
  let precipNote = null;
  if (!isPrecipCode(d.code) && d.precip !== null && d.precip >= PRECIP_HOUR_THRESHOLD_MM && model.precipParts.length) {
    const snow = d.snow !== null && d.snow > 0;
    const rain = d.rain !== null && d.rain > 0;
    precipNote = {
      parts: model.precipParts,
      kind: snow && rain ? "mixed" : snow ? "snow" : "rain",
      brief: d.precipHours !== null && d.precipHours <= 2,
      light: d.precip < 1,
      amountMm: d.precip
    };
  }
  const thunderNote = d.thunder && !isThunderCode(d.code);
  return { tempClass, sky, precipNote, thunderNote };
}
