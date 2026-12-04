/* RoseSun Weather · Geçmiş — ana uygulamadan gelen state ve yerel depolama.
 *
 * NEDEN FRAGMENT: rosesunweather.com ile gecmis.rosesunweather.com farklı
 * origin'lerdir; localStorage ortak değildir. Konum ve tercihler cookie ile
 * .rosesunweather.com geneline yayılmaz. Ana uygulama kısa bir durumu URL'nin
 * `#` kısmına yazar: fragment HTTP isteğiyle sunucuya GİTMEZ, Nginx erişim
 * günlüğüne düşmez. Bu sayfa onu okur, doğrular, kendi deposuna yazar ve
 * adres çubuğundan siler (history.replaceState).
 *
 * GÜVENLİK: Fragment herkesin üretebileceği bir girdidir. Yalnız beyaz
 * listedeki anahtarlar okunur; her değer tip, biçim ve aralık denetiminden
 * geçer. Bozuk bir alan YALNIZ kendini düşürür. Ad metni hiçbir zaman HTML
 * olarak basılmaz (render textContent kullanır); burada ayrıca kontrol ve
 * yön değiştirme (bidi) karakterleri temizlenir ki "Paris" görünüp başka bir
 * şey okunmasın.
 */

import { isValidTimeZone, parseIsoDate } from "./history-time.js";

export const STATE_VERSION = "1";
export const MAX_HASH_LENGTH = 2048;
export const MAX_NAME_LENGTH = 120;

export const THEME_CHOICES = ["auto", "autumn", "winter", "spring", "summer", "default"];
export const SCHEME_CHOICES = ["light", "dark", "system"];

/* Ana uygulamayla AYNI anahtar adları: tercih bu origin'de de aynı anlamı taşır. */
export const STORAGE_KEYS = {
  theme: "gh_theme_preference",
  scheme: "gh_color_scheme",
  language: "gercek_hava_language",
  temperatureUnit: "gercek_hava_temperature_unit",
  distanceUnit: "gercek_hava_distance_unit",
  location: "gecmis_last_location",
  date: "gecmis_last_date",
  shareHint: "gecmis_share_hint_seen"
};

/* Geri dönüş bağlantısı yalnız bu iki origin'e gidebilir. */
export const APP_ORIGINS = {
  prod: "https://rosesunweather.com/",
  test: "https://test.rosesunweather.com/"
};

const LAT_PATTERN = /^-?\d{1,2}(?:\.\d{1,6})?$/;
const LON_PATTERN = /^-?\d{1,3}(?:\.\d{1,6})?$/;
// Kontrol karakterleri, sıfır genişlikli karakterler ve bidi geçersiz kılıcıları.
const UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;

export function sanitizeName(value) {
  if (typeof value !== "string") return null;
  let text = value.normalize("NFC").replace(UNSAFE_CHARS, "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const chars = Array.from(text);
  if (chars.length > MAX_NAME_LENGTH) text = chars.slice(0, MAX_NAME_LENGTH).join("").trim();
  return text || null;
}

export function parseLatitude(text) {
  if (typeof text !== "string" || !LAT_PATTERN.test(text)) return null;
  const v = Number(text);
  return Number.isFinite(v) && v >= -90 && v <= 90 ? v : null;
}

export function parseLongitude(text) {
  if (typeof text !== "string" || !LON_PATTERN.test(text)) return null;
  const v = Number(text);
  return Number.isFinite(v) && v >= -180 && v <= 180 ? v : null;
}

function pick(value, allowed) {
  return allowed.includes(value) ? value : null;
}

/* `#v=1&lat=..&lon=..&name=..&tz=..&src=..&lang=..&theme=..&scheme=..&tu=..&du=..&from=..&date=..`
 * Dönen nesnede yalnız GEÇERLİ alanlar bulunur. */
export function parseHashState(hash) {
  const raw = typeof hash === "string" ? hash.replace(/^#/, "") : "";
  const result = { present: raw.length > 0, accepted: false, location: null, prefs: {}, dateIso: null, from: null, rejected: [] };
  if (!raw) return result;
  if (raw.length > MAX_HASH_LENGTH) {
    result.rejected.push("length");
    return result;
  }
  let params;
  try {
    params = new URLSearchParams(raw);
  } catch {
    result.rejected.push("syntax");
    return result;
  }
  // Tekrarlanan anahtar belirsizliktir: o anahtar tümden reddedilir.
  const single = key => {
    const all = params.getAll(key);
    if (all.length > 1) {
      result.rejected.push(key);
      return null;
    }
    return all.length ? all[0] : null;
  };
  if (single("v") !== STATE_VERSION) {
    result.rejected.push("v");
    return result;
  }
  result.accepted = true;

  const latText = single("lat");
  const lonText = single("lon");
  if (latText !== null || lonText !== null) {
    const lat = parseLatitude(latText);
    const lon = parseLongitude(lonText);
    if (lat === null || lon === null) {
      result.rejected.push("coords");
    } else {
      const nameText = single("name");
      const name = nameText === null ? null : sanitizeName(nameText);
      if (nameText !== null && name === null) result.rejected.push("name");
      const tzText = single("tz");
      const tz = tzText !== null && isValidTimeZone(tzText) ? tzText : null;
      if (tzText !== null && tz === null) result.rejected.push("tz");
      const src = pick(single("src"), ["device", "manual"]) || "manual";
      result.location = { lat, lon, name, tz, source: src };
    }
  }

  const lang = single("lang");
  if (lang !== null) {
    if (["tr", "en", "de", "ru"].includes(lang)) result.prefs.language = lang;
    else result.rejected.push("lang");
  }
  const theme = single("theme");
  if (theme !== null) {
    if (THEME_CHOICES.includes(theme)) result.prefs.theme = theme;
    else result.rejected.push("theme");
  }
  const scheme = single("scheme");
  if (scheme !== null) {
    if (SCHEME_CHOICES.includes(scheme)) result.prefs.scheme = scheme;
    else result.rejected.push("scheme");
  }
  const tu = single("tu");
  if (tu !== null) {
    if (tu === "c" || tu === "f") result.prefs.temperatureUnit = tu;
    else result.rejected.push("tu");
  }
  const du = single("du");
  if (du !== null) {
    if (du === "km" || du === "mi") result.prefs.distanceUnit = du;
    else result.rejected.push("du");
  }
  const from = single("from");
  if (from !== null) {
    if (Object.hasOwn(APP_ORIGINS, from)) result.from = from;
    else result.rejected.push("from");
  }
  const date = single("date");
  if (date !== null) {
    if (parseIsoDate(date)) result.dateIso = date;
    else result.rejected.push("date");
  }
  return result;
}

/* Paylaşım bağlantısı: yalnız konum + tarih. Tercihler (dil, tema, birim)
 * paylaşılmaz; alıcı kendi tercihleriyle görür. */
export function buildShareHash(location, dateIso) {
  const params = new URLSearchParams();
  params.set("v", STATE_VERSION);
  params.set("lat", location.lat.toFixed(4));
  params.set("lon", location.lon.toFixed(4));
  if (location.name) params.set("name", location.name);
  if (location.tz) params.set("tz", location.tz);
  params.set("date", dateIso);
  return `#${params.toString()}`;
}

/* Geçmiş → ana uygulama ("Canlı Hava İçin"). Ana uygulama yalnız from=gecmis
 * taşıyan fragment'ı kabul eder (index.html ghGecmistenDonusuAl). Konum YALNIZ
 * elle seçilmişse taşınır: cihaz konumu ana uygulamanın kendi GPS'inde kalır,
 * ~1 km'ye yuvarlanmış koordinat orada "kesin konum" sanılmasın. */
export function buildAppReturnHash(location, prefs) {
  const params = new URLSearchParams();
  params.set("v", STATE_VERSION);
  if (location && location.source !== "device" && Number.isFinite(location.lat) && Number.isFinite(location.lon)) {
    const name = sanitizeName(location.displayName || location.name);
    if (name) {
      params.set("lat", location.lat.toFixed(4));
      params.set("lon", location.lon.toFixed(4));
      params.set("name", name);
      if (location.tz && isValidTimeZone(location.tz)) params.set("tz", location.tz);
      params.set("src", "manual");
    }
  }
  const p = prefs || {};
  if (["tr", "en", "de", "ru"].includes(p.language)) params.set("lang", p.language);
  if (THEME_CHOICES.includes(p.theme)) params.set("theme", p.theme);
  if (SCHEME_CHOICES.includes(p.scheme)) params.set("scheme", p.scheme);
  if (p.temperatureUnit === "c" || p.temperatureUnit === "f") params.set("tu", p.temperatureUnit);
  if (p.distanceUnit === "km" || p.distanceUnit === "mi") params.set("du", p.distanceUnit);
  params.set("from", "gecmis");
  return `#${params.toString()}`;
}

/* ---- localStorage (her erişim try/catch: gizli pencere / engelli depo) --- */

export function safeGet(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function safeSet(storage, key, value) {
  try {
    if (storage) storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadPrefs(storage) {
  return {
    theme: pick(safeGet(storage, STORAGE_KEYS.theme), THEME_CHOICES) || "auto",
    // Ana uygulamayla aynı: tercih yoksa koyu.
    scheme: pick(safeGet(storage, STORAGE_KEYS.scheme), SCHEME_CHOICES) || "dark",
    language: pick(safeGet(storage, STORAGE_KEYS.language), ["tr", "en", "de", "ru"]),
    temperatureUnit: safeGet(storage, STORAGE_KEYS.temperatureUnit) === "f" ? "f" : "c",
    distanceUnit: safeGet(storage, STORAGE_KEYS.distanceUnit) === "mi" ? "mi" : "km"
  };
}

export function savePref(storage, name, value) {
  const key = STORAGE_KEYS[name];
  if (key) safeSet(storage, key, value);
}

/* Depodaki konum da güvenilmez girdidir (eski sürüm, elle değiştirilmiş). */
export function loadSavedLocation(storage) {
  const raw = safeGet(storage, STORAGE_KEYS.location);
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return null;
    const lat = typeof obj.lat === "number" && obj.lat >= -90 && obj.lat <= 90 ? obj.lat : null;
    const lon = typeof obj.lon === "number" && obj.lon >= -180 && obj.lon <= 180 ? obj.lon : null;
    if (lat === null || lon === null) return null;
    return {
      lat,
      lon,
      name: sanitizeName(obj.name),
      countryCode: typeof obj.countryCode === "string" && /^[A-Z]{2}$/.test(obj.countryCode) ? obj.countryCode : null,
      tz: isValidTimeZone(obj.tz) ? obj.tz : null,
      source: obj.source === "device" ? "device" : "manual"
    };
  } catch {
    return null;
  }
}

export function saveLocation(storage, location) {
  safeSet(storage, STORAGE_KEYS.location, JSON.stringify({
    lat: location.lat,
    lon: location.lon,
    name: location.name || null,
    countryCode: location.countryCode || null,
    tz: location.tz || null,
    source: location.source === "device" ? "device" : "manual"
  }));
}

export function loadSavedDate(storage) {
  const raw = safeGet(storage, STORAGE_KEYS.date);
  return raw && parseIsoDate(raw) ? raw : null;
}

export function saveDate(storage, dateIso) {
  if (parseIsoDate(dateIso)) safeSet(storage, STORAGE_KEYS.date, dateIso);
}

/* Konum önceliği (görev tanımı §4):
 *   1. ana uygulamadan gelen aktif konum (fragment)
 *   2. bu sayfanın daha önce kaydettiği konum
 *   3. kullanıcının elle seçimi / 4. açık izinle cihaz konumu (arayüzde) */
export function chooseInitialLocation(hashState, saved) {
  if (hashState?.location) return { location: hashState.location, origin: "hash" };
  if (saved) return { location: saved, origin: "saved" };
  return { location: null, origin: "none" };
}

export function roundCoordinate(value, source) {
  // Cihaz konumu ~1 km'ye (2 ondalık) yuvarlanır: yeniden analiz ızgarası
  // 9–25 km olduğu için veriyi değiştirmez, kesin GPS ağdan çıkmaz.
  const digits = source === "device" ? 2 : 4;
  return Number(value.toFixed(digits));
}
