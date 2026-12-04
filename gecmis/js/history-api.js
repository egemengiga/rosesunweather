/* RoseSun Weather · Geçmiş — ağ katmanı.
 *
 * Kurallar:
 *  - Her istek bir zaman aşımına (varsayılan 15 sn) ve çağıranın
 *    AbortSignal'ına bağlıdır; yeni istek eskisini iptal eder.
 *  - 429 (istek sınırı) ayrı ele alınır ve YENİDEN DENENMEZ (sınırı büyütür).
 *  - 5xx ve ağ hatasında, istek hâlâ güncelse, 1,2 sn sonra TEK yeniden deneme.
 *  - 400 "out of allowed range from A to B" yanıtı ayrıştırılır; aralık
 *    daraltılabiliyorsa bir kez yeniden istenir (sunucu saatinin gün
 *    sınırında bizden farklı olabileceği durum).
 *  - `cache: "no-store"`: tarayıcı HTTP önbelleği kullanılmaz (API zaten
 *    önbellek başlığı göndermiyor; son günlerin ön verisi değişebilir).
 *    Aynı oturumdaki tekrarlar için küçük bir bellek içi önbellek vardır.
 *  - `credentials: "omit"`: üçüncü taraf isteğe çerez/kimlik taşınmaz.
 */

import { ARCHIVE_MIN_DATE, addDaysIso, isValidTimeZone, maxIso, minIso } from "./history-time.js";
import { DAILY_VARIABLES, HOURLY_VARIABLES } from "./history-summary.js";
import { sanitizeName } from "./history-state.js";

export const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
export const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
export const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
export const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
/* v1.2.4 (11.11.2026): yazarken yer araması için Photon (OpenStreetMap, otomatik tamamlama için yapılmış;
 * "please be fair - extensive usage will be throttled"). Open-Meteo Bandırma'daki Marmarakoy gibi mahalleleri
 * bilmiyor; Nominatim'in kuralı yazarken kullanılmasını yasaklıyor. */
export const PHOTON_URL = "https://photon.komoot.io/api/";

export const DEFAULT_TIMEOUT_MS = 15000;
const RETRY_DELAY_MS = 1200;

export class HistoryApiError extends Error {
  constructor(kind, info = {}) {
    super(`${kind}${info.status ? ` (HTTP ${info.status})` : ""}${info.reason ? `: ${info.reason}` : ""}`);
    this.name = "HistoryApiError";
    this.kind = kind;
    this.status = info.status ?? null;
    this.reason = info.reason ?? null;
    this.range = info.range ?? null;
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new HistoryApiError("aborted"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new HistoryApiError("aborted"));
    }, { once: true });
  });
}

const RANGE_PATTERN = /out of allowed range from (\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/;

export async function fetchJson(url, { signal, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  if (signal?.aborted) throw new HistoryApiError("aborted");
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener("abort", onOuterAbort, { once: true });
  try {
    let response;
    try {
      response = await fetchImpl(String(url), {
        signal: controller.signal,
        cache: "no-store",
        credentials: "omit",
        headers: { Accept: "application/json" }
      });
    } catch (error) {
      if (signal?.aborted) throw new HistoryApiError("aborted");
      if (timedOut) throw new HistoryApiError("timeout");
      throw new HistoryApiError("network", { reason: error?.message || String(error) });
    }
    let text;
    try {
      text = await response.text();
    } catch {
      if (signal?.aborted) throw new HistoryApiError("aborted");
      if (timedOut) throw new HistoryApiError("timeout");
      throw new HistoryApiError("network", { status: response.status });
    }
    if (response.status === 429) throw new HistoryApiError("rate-limit", { status: 429 });
    if (!response.ok) {
      let reason = null;
      try {
        const body = JSON.parse(text);
        if (body && typeof body.reason === "string") reason = body.reason.slice(0, 300);
      } catch {}
      if (response.status >= 500) throw new HistoryApiError("server", { status: response.status, reason });
      const range = reason ? RANGE_PATTERN.exec(reason) : null;
      if (response.status === 400 && range) {
        throw new HistoryApiError("range", { status: 400, reason, range: { min: range[1], max: range[2] } });
      }
      throw new HistoryApiError("client", { status: response.status, reason });
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new HistoryApiError("parse", { status: response.status });
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onOuterAbort);
  }
}

export function buildArchiveUrl({ lat, lon, startIso, endIso, timezone = "GMT", daily = true }) {
  const url = new URL(ARCHIVE_URL);
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("start_date", startIso);
  url.searchParams.set("end_date", endIso);
  url.searchParams.set("hourly", HOURLY_VARIABLES.join(","));
  if (daily) url.searchParams.set("daily", DAILY_VARIABLES.join(","));
  url.searchParams.set("timezone", timezone);
  url.searchParams.set("models", "best_match");
  return url;
}

/* Seçilen yerel günü kapsayan UTC penceresi: D-1 … D+1 (UTC-12 … UTC+14
 * ofsetlerinin hepsini kapsar), arşiv sınırlarına kırpılır. */
export function archiveWindow(dateIso, todayUtcIso) {
  const start = maxIso(ARCHIVE_MIN_DATE, addDaysIso(dateIso, -1));
  const end = minIso(todayUtcIso, addDaysIso(dateIso, 1));
  return { start, end };
}

async function withSingleRetry(task, signal) {
  try {
    return await task();
  } catch (error) {
    if (!(error instanceof HistoryApiError) || !["server", "network"].includes(error.kind) || signal?.aborted) throw error;
    await sleep(RETRY_DELAY_MS, signal);
    return task();
  }
}

const archiveCache = new Map();
const ARCHIVE_CACHE_LIMIT = 24;

export function clearArchiveCache() {
  archiveCache.clear();
}

export async function fetchArchiveDay({ lat, lon, dateIso, todayUtcIso, signal, fetchImpl, timeoutMs }) {
  let { start, end } = archiveWindow(dateIso, todayUtcIso);
  const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)},${start},${end}`;
  if (archiveCache.has(cacheKey)) return archiveCache.get(cacheKey);
  const run = () => fetchJson(buildArchiveUrl({ lat, lon, startIso: start, endIso: end }), { signal, fetchImpl, timeoutMs });
  let json;
  try {
    json = await withSingleRetry(run, signal);
  } catch (error) {
    if (error instanceof HistoryApiError && error.kind === "range" && error.range) {
      const narrowedStart = maxIso(start, error.range.min);
      const narrowedEnd = minIso(end, error.range.max);
      // Seçilen gün aralığın tamamen dışındaysa yeniden denemenin anlamı yok.
      if (narrowedStart <= narrowedEnd && dateIso >= error.range.min && dateIso <= error.range.max &&
          (narrowedStart !== start || narrowedEnd !== end)) {
        start = narrowedStart;
        end = narrowedEnd;
        json = await withSingleRetry(run, signal);
      } else {
        throw error;
      }
    } else {
      throw error;
    }
  }
  if (archiveCache.size >= ARCHIVE_CACHE_LIMIT) archiveCache.delete(archiveCache.keys().next().value);
  archiveCache.set(cacheKey, json);
  return json;
}

/* Saat dilimi bilinmeyen konumlar (Nominatim sonucu, GPS) için tek küçük
 * istek: `timezone=auto` yalnız IANA ADINI öğrenmek için kullanılır;
 * döndürdüğü (bugünkü) ofset KULLANILMAZ. */
const timezoneCache = new Map();
export async function fetchTimezone({ lat, lon, signal, fetchImpl, timeoutMs }) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (timezoneCache.has(key)) return timezoneCache.get(key);
  const url = new URL(ARCHIVE_URL);
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("start_date", "2000-01-01");
  url.searchParams.set("end_date", "2000-01-01");
  url.searchParams.set("daily", "sunrise");
  url.searchParams.set("timezone", "auto");
  const json = await withSingleRetry(() => fetchJson(url, { signal, fetchImpl, timeoutMs }), signal);
  const tz = json && typeof json.timezone === "string" && isValidTimeZone(json.timezone) ? json.timezone : null;
  if (!tz) throw new HistoryApiError("shape", { reason: "timezone" });
  timezoneCache.set(key, tz);
  return tz;
}

/* ---- Yer arama ------------------------------------------------------------ */

function finiteCoord(value, limit) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export function normalizeGeocodingResults(json) {
  const list = Array.isArray(json?.results) ? json.results : [];
  const out = [];
  for (const r of list) {
    const lat = finiteCoord(r?.latitude, 90);
    const lon = finiteCoord(r?.longitude, 180);
    const name = sanitizeName(r?.name);
    if (lat === null || lon === null || !name) continue;
    out.push({
      name,
      admin1: sanitizeName(r.admin1),
      admin2: sanitizeName(r.admin2),
      country: sanitizeName(r.country),
      countryCode: typeof r.country_code === "string" && /^[A-Za-z]{2}$/.test(r.country_code) ? r.country_code.toUpperCase() : null,
      lat,
      lon,
      tz: isValidTimeZone(r.timezone) ? r.timezone : null,
      source: "geocoding"
    });
  }
  return out;
}

async function geocodingSorgusu(name, lang, { signal, fetchImpl } = {}) {
  const url = new URL(GEOCODING_URL);
  url.searchParams.set("name", name);
  url.searchParams.set("count", "8");
  url.searchParams.set("language", lang);
  url.searchParams.set("format", "json");
  const json = await fetchJson(url, { signal, fetchImpl, timeoutMs: 10000 });
  return normalizeGeocodingResults(json);
}

/* Yerel (halk arasındaki) il adları (v1.1.3, 10.10.2026): Open-Meteo "Urfa" için Şanlıurfa'yı
 * HİÇ döndürmüyor (Urfat, Urfar, Urfahr…); "Antep" ve "Maraş" da aynı, "Afyon"da havalimanı
 * şehrin önüne geçiyor. Yazılan ad tam olarak bu kısa adlardan biriyse resmi ad da aynı anda
 * sorulur ve en iyi sonucu başa konur; resmi sorgu başarısızsa asıl sonuçlar aynen kalır.
 * gelecek.rosesunweather.com ile aynı tablo. */
export const YEREL_IL_ADLARI = Object.freeze({ urfa: "Şanlıurfa", antep: "Gaziantep", maras: "Kahramanmaraş", afyon: "Afyonkarahisar" });
const TR_SADE = { "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" };
export function sadeAd(metin) {
  return Array.from(String(metin ?? "").trim().toLocaleLowerCase("tr")).map(c => TR_SADE[c] || c).join("");
}

export async function searchGeocoding(query, lang, { signal, fetchImpl } = {}) {
  const resmi = YEREL_IL_ADLARI[sadeAd(query)];
  if (!resmi) return geocodingSorgusu(query, lang, { signal, fetchImpl });
  const [asil, yerel] = await Promise.all([
    geocodingSorgusu(query, lang, { signal, fetchImpl }),
    geocodingSorgusu(resmi, lang, { signal, fetchImpl }).catch(error => {
      if (error instanceof HistoryApiError && error.kind === "aborted") throw error;
      return [];
    })
  ]);
  const ilk = yerel[0];
  if (!ilk) return asil;
  const ayni = r => Math.abs(r.lat - ilk.lat) < 0.01 && Math.abs(r.lon - ilk.lon) < 0.01;
  return [ilk, ...asil.filter(r => !ayni(r))].slice(0, 8);
}

export function normalizeNominatimResults(json) {
  const list = Array.isArray(json) ? json : [];
  const out = [];
  for (const r of list) {
    const lat = Number.parseFloat(r?.lat);
    const lon = Number.parseFloat(r?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const a = r?.address && typeof r.address === "object" ? r.address : {};
    const name = sanitizeName(r?.name) || sanitizeName(a.village || a.town || a.city || a.suburb || a.county) ||
      sanitizeName(String(r?.display_name || "").split(",")[0]);
    if (!name) continue;
    out.push({
      name,
      admin1: sanitizeName(a.province || a.state || a.region),
      admin2: sanitizeName(a.town || a.city_district || a.county || a.city),
      country: sanitizeName(a.country),
      countryCode: typeof a.country_code === "string" && /^[A-Za-z]{2}$/.test(a.country_code) ? a.country_code.toUpperCase() : null,
      lat,
      lon,
      tz: null,
      source: "nominatim"
    });
  }
  return out;
}

export async function searchNominatim(query, lang, { signal, fetchImpl } = {}) {
  const url = new URL(NOMINATIM_SEARCH_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "6");
  url.searchParams.set("accept-language", lang);
  const json = await fetchJson(url, { signal, fetchImpl, timeoutMs: 10000 });
  return normalizeNominatimResults(json);
}

/* ---- v1.2.4: ana sayfanın Ara sıralamasına HAM girdi (history-ana-arama.js birebir kopyası işler) ---- */
const hamYerMi = r => r && typeof r === "object" && typeof r.name === "string" && Number.isFinite(r.latitude) && Number.isFinite(r.longitude);

/* Ana sayfa (searchOpenMeteoLocations) gibi: tek dil, en çok 50 sonuç, ham GeoNames kaydı. */
export async function geocodingHam(name, lang, { signal, fetchImpl } = {}) {
  const url = new URL(GEOCODING_URL);
  url.searchParams.set("name", name);
  url.searchParams.set("count", "50");
  url.searchParams.set("language", lang);
  url.searchParams.set("format", "json");
  const json = await fetchJson(url, { signal, fetchImpl, timeoutMs: 10000 });
  return Array.isArray(json?.results) ? json.results.filter(hamYerMi) : [];
}

/* Ana sayfa (searchNominatimLocations) gibi: en çok 20 sonuç, adres ayrıntılı. YALNIZ açık aramada (Enter). */
export async function nominatimHam(query, lang, { signal, fetchImpl } = {}) {
  const url = new URL(NOMINATIM_SEARCH_URL);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "20");
  url.searchParams.set("accept-language", lang);
  url.searchParams.set("q", query);
  const json = await fetchJson(url, { signal, fetchImpl, timeoutMs: 10000 });
  return Array.isArray(json) ? json.filter(r => r && typeof r === "object") : [];
}

/* Photon dili her zaman "default" (yerel ad): gönderilmezse tarayıcının Accept-Language'ına göre ad verir
 * (İngilizce Chrome'da Türkçe arayüze "Marmarakoy Neighborhood"); en/de istenince de OSM çevirisi geliyor
 * (de: Bandırma → "Tauchen"). Ölçüm 11.11.2026. Arayüz dilindeki büyük yer adları Open-Meteo'dan gelir. */
export async function photonHam(query, { signal, fetchImpl, timeoutMs = 8000 } = {}) {
  const url = new URL(PHOTON_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "10");
  url.searchParams.set("lang", "default");
  return fetchJson(url, { signal, fetchImpl, timeoutMs });
}

/* Photon sonucunu ana sayfanın Nominatim dönüştürücüsünün (nominatimPlaceToResult) okuduğu biçime çevirir.
 *  - Yalnız yerleşim yerleri (sokak, meydan, dükkân, durak elenir; ana sayfa da bunları elerdi).
 *  - Yalnız adı yazılan ilk kelimeyle başlayanlar: Photon benzer yazılı alakasız yerleri de döndürür
 *    (бандырма → Балдырка, Бандурка, Бадарма — ölçüldü); Nominatim bunu yapmaz.
 *  - Nominatim "importance" yerine yer türünün tipik önemi (Photon önem vermez). */
const PHOTON_YER_TURLERI = new Set(["city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "borough",
  "locality", "isolated_dwelling", "municipality", "province", "state", "county", "district", "region", "island"]);
const PHOTON_ONEM = { city: 0.6, province: 0.6, state: 0.6, region: 0.55, municipality: 0.45, district: 0.45, county: 0.45,
  borough: 0.4, administrative: 0.45, town: 0.5, suburb: 0.35, quarter: 0.3, neighbourhood: 0.3, village: 0.3,
  island: 0.3, hamlet: 0.25, locality: 0.25, isolated_dwelling: 0.2 };
const PHOTON_ADRES_ANAHTARI = { city: "city", town: "town", village: "village", hamlet: "village", suburb: "suburb",
  quarter: "quarter", neighbourhood: "neighbourhood", borough: "suburb", municipality: "municipality", locality: "village",
  isolated_dwelling: "village" };
export function photonNominatimBicimi(json, ilkKelime) {
  const list = json && Array.isArray(json.features) ? json.features : [];
  const out = [];
  for (const f of list) {
    const p = f?.properties && typeof f.properties === "object" ? f.properties : {};
    const yerlesim = p.osm_key === "place" && PHOTON_YER_TURLERI.has(p.osm_value);
    const idari = p.osm_key === "boundary" && p.osm_value === "administrative";
    if (!yerlesim && !idari) continue;
    const c = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : [];
    const lon = typeof c[0] === "number" ? c[0] : NaN;
    const lat = typeof c[1] === "number" ? c[1] : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const name = sanitizeName(p.name);
    if (!name || (ilkKelime && !sadeAd(name).startsWith(ilkKelime))) continue;
    const tur = idari ? "administrative" : p.osm_value;
    const address = {
      city_district: sanitizeName(p.district) || undefined,
      city: sanitizeName(p.city) || undefined,
      county: sanitizeName(p.county) || undefined,
      state: sanitizeName(p.state) || undefined,
      province: sanitizeName(p.state) || undefined,
      country: sanitizeName(p.country) || undefined,
      country_code: typeof p.countrycode === "string" && /^[A-Za-z]{2}$/.test(p.countrycode) ? p.countrycode.toLowerCase() : undefined
    };
    if (PHOTON_ADRES_ANAHTARI[tur]) address[PHOTON_ADRES_ANAHTARI[tur]] = name;
    out.push({
      lat: String(lat), lon: String(lon), name,
      display_name: [name, address.city_district, address.city, address.county, address.state, address.country].filter(Boolean).join(", "),
      category: idari ? "boundary" : "place", class: idari ? "boundary" : "place", type: tur, addresstype: tur,
      importance: PHOTON_ONEM[tur] ?? 0.25, address, kaynak: "photon"
    });
  }
  return out;
}

export async function reverseGeocode(lat, lon, lang, { signal, fetchImpl } = {}) {
  const url = new URL(NOMINATIM_REVERSE_URL);
  url.searchParams.set("lat", lat.toFixed(2));
  url.searchParams.set("lon", lon.toFixed(2));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("zoom", "12");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", lang);
  const json = await fetchJson(url, { signal, fetchImpl, timeoutMs: 10000 });
  const [first] = normalizeNominatimResults(json ? [json] : []);
  return first || null;
}
