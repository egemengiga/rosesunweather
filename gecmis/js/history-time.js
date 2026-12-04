/* RoseSun Weather · Geçmiş — tarih ve saat dilimi çekirdeği (DOM'suz, saf).
 *
 * NEDEN AYRI MODÜL: Bu sayfanın en kolay sessizce bozulacak yeri zamandır.
 *
 * 1) Open-Meteo `timezone=auto` geçmiş tarihlere BUGÜNKÜ UTC ofsetini uygular
 *    (05.10.2026 ölçümü): Bandırma 06.02.1986 için `utc_offset_seconds=10800`
 *    (+3) döner, oysa Türkiye o gün UTC+2 kullanıyordu; New York 10.01.2024
 *    "GMT-4" döner, doğrusu EST (-5). DST günlerinde bile hep 24 saat gelir.
 *    Bu yüzden veri UTC (`timezone=GMT`) çekilir ve her saat, tarayıcının
 *    IANA saat dilimi veritabanıyla (tarihsel kurallar dahil) yerel saate
 *    çevrilir. Böylece 23 / 24 / 25 saatlik günler kendiliğinden doğru çıkar.
 *
 * 2) `Date.UTC(1941, 1, 29)` sessizce 1 Mart 1941'e kayar; API de
 *    `start_date=1941-02-29` isteğini HATA VERMEDEN 1941-03-01 verisiyle
 *    yanıtlar (ölçüldü). Tarih doğrulaması bu yüzden istemcide, istekten ÖNCE
 *    ve takvimi geri okuyarak yapılır (ana uygulama v10.8.15 dersi).
 */

export const ARCHIVE_MIN_DATE = "1940-01-01";
const DAY_MS = 86400000;
const HOUR_MS = 3600000;

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year, month) {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function isoFromParts(year, month, day) {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/* ISO tarihini (YYYY-AA-GG) sıkı biçimde çözer ve takvimi geri okuyarak
 * doğrular. Geçersizse null — asla "en yakın geçerli güne" kaydırmaz. */
export function parseIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ""));
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  const ms = Date.UTC(year, month - 1, day);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== year || back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day) return null;
  return { year, month, day, ms };
}

export function addDaysIso(iso, days) {
  const p = parseIsoDate(iso);
  if (!p) return null;
  return new Date(p.ms + days * DAY_MS).toISOString().slice(0, 10);
}

export function minIso(a, b) {
  return a <= b ? a : b;
}

export function maxIso(a, b) {
  return a >= b ? a : b;
}

/* Kullanıcının üç kutuya yazdığı gün / ay / yıl metnini doğrular.
 * `todayIso`: konumun yerel takvimindeki bugün. En geç seçilebilen gün DÜNDÜR:
 * arşiv API'si bugünün henüz yaşanmamış saatlerini de dolu döndürüyor
 * (05.10.2026 11:17 UTC'de 12:00–23:00 dolu geldi) — bunlar tahmindir,
 * geçmiş değildir. */
export function validateDateParts(dayText, monthText, yearText, { todayIso }) {
  const d = String(dayText ?? "").trim();
  const m = String(monthText ?? "").trim();
  const y = String(yearText ?? "").trim();
  if (!d || !m || !y) return { ok: false, code: "incomplete" };
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^\d{4}$/.test(y)) {
    return { ok: false, code: "format" };
  }
  const day = Number(d);
  const month = Number(m);
  const year = Number(y);
  if (month < 1 || month > 12) return { ok: false, code: "month-range" };
  if (day < 1) return { ok: false, code: "day-range" };
  const limit = daysInMonth(year, month);
  if (day > limit) {
    if (month === 2 && day === 29) return { ok: false, code: "not-leap", params: { year } };
    return { ok: false, code: "day-overflow", params: { month, max: limit, day } };
  }
  const iso = isoFromParts(year, month, day);
  if (!parseIsoDate(iso)) return { ok: false, code: "format" };
  if (iso < ARCHIVE_MIN_DATE) return { ok: false, code: "before-archive", params: { iso } };
  if (todayIso && iso === todayIso) return { ok: false, code: "today", params: { iso } };
  if (todayIso && iso > todayIso) return { ok: false, code: "future", params: { iso } };
  return { ok: true, iso, year, month, day };
}

/* ---- Saat dilimi --------------------------------------------------------- */

const IANA_PATTERN = /^(?:UTC|GMT|[A-Za-z][A-Za-z0-9_+-]{0,30}(?:\/[A-Za-z0-9_+-]{1,30}){0,2})$/;
const formatterCache = new Map();

export function isValidTimeZone(tz) {
  if (typeof tz !== "string" || tz.length > 64 || !IANA_PATTERN.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(0);
    return true;
  } catch {
    return false;
  }
}

function partsFormatter(tz) {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    formatterCache.set(tz, f);
  }
  return f;
}

/* Bir UTC anının, verilen IANA bölgesindeki duvar saati bileşenleri.
 * Tarihsel kurallar (1986 Türkiye UTC+2, 1940'ların savaş saati vb.)
 * tarayıcının tz veritabanından gelir. */
export function zonedParts(ms, tz) {
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  // Bazı eski motorlar gece yarısını "24" yazar; h23 ile gelmemeli, yine de kapatılır.
  if (out.hour === 24) out.hour = 0;
  return { year: out.year, month: out.month, day: out.day, hour: out.hour, minute: out.minute, second: out.second };
}

export function zonedDateIso(ms, tz) {
  const p = zonedParts(ms, tz);
  return isoFromParts(p.year, p.month, p.day);
}

/* UTC ofseti (saniye). Saniyeli yerel ortalama zaman (LMT) ofsetlerini de
 * korur; yuvarlama yalnız gösterimde yapılır. */
export function offsetSeconds(ms, tz) {
  const p = zonedParts(ms, tz);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((wall - Math.floor(ms / 1000) * 1000) / 1000);
}

export function formatUtcOffset(seconds) {
  const sign = seconds < 0 ? "−" : "+";
  const abs = Math.abs(seconds);
  const h = Math.floor(abs / 3600);
  const m = Math.round((abs % 3600) / 60);
  return m ? `UTC${sign}${h}:${pad2(m)}` : `UTC${sign}${h}`;
}

/* Yerel takvimde "bugün" (konumun saat dilimine göre). */
export function todayIsoIn(tz, nowMs = Date.now()) {
  return isValidTimeZone(tz) ? zonedDateIso(nowMs, tz) : new Date(nowMs).toISOString().slice(0, 10);
}

/* Seçilen yerel günün kaç saat sürdüğü: o güne düşen tam-saat UTC anları
 * sayılır. Normal gün 24; DST ileri alma 23, geri alma 25. API'den
 * BAĞIMSIZ hesaplanır; böylece eksik veri (ör. 1940 arşiv başlangıcı)
 * "kısa gün" sanılmaz. */
export function expectedHourCount(dateIso, tz) {
  const p = parseIsoDate(dateIso);
  if (!p || !isValidTimeZone(tz)) return 24;
  let count = 0;
  const start = p.ms - 2 * DAY_MS;
  for (let ms = start; ms < p.ms + 3 * DAY_MS; ms += HOUR_MS) {
    if (zonedDateIso(ms, tz) === dateIso) count++;
  }
  return count;
}

/* Gün dilimleri — yerel duvar saatine göre, belgeli ve deterministik:
 *   Gece 00:00–05:59 · Sabah 06:00–11:59 · Öğle 12:00–17:59 · Akşam 18:00–23:59
 * DST ileri alma gününde Gece 5 saat, geri alma gününde 7 saat sürebilir;
 * dilim, ölçümün yerel saatine göre seçilir, sabit "24 kayıt" varsayılmaz. */
export const DAY_PARTS = [
  { key: "night", from: 0, to: 6 },
  { key: "morning", from: 6, to: 12 },
  { key: "afternoon", from: 12, to: 18 },
  { key: "evening", from: 18, to: 24 }
];

export function dayPartForHour(hour) {
  for (const part of DAY_PARTS) {
    if (hour >= part.from && hour < part.to) return part.key;
  }
  return null;
}

/* API'nin "YYYY-AA-GGTSS:DD" zaman damgasını UTC milisaniyeye çevirir;
 * istek `timezone=GMT` ile yapıldığı için damga UTC'dir. Takvim geri
 * okunur, kayan / uydurulmuş zaman kabul edilmez. */
export function parseApiUtcStamp(stamp, offsetSecondsValue = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(stamp ?? ""));
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59) return null;
  const ms = Date.UTC(year, month - 1, day, hour, minute);
  return ms - offsetSecondsValue * 1000;
}
