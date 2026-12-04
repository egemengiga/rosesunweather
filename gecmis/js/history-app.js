/* RoseSun Weather · Geçmiş — uygulama denetleyicisi.
 *
 * İstek yarışları: her yükleme bir sıra numarası (requestSeq) ve kendi
 * AbortController'ını alır. Yeni yükleme eskisini iptal eder; geç gelen
 * eski yanıt sıra numarası tutmadığı için ekrana HİÇ yazılmaz. Konum
 * değişince, tarih değişince ve "Tekrar dene"de aynı kapı kullanılır.
 */

import { HistoryApiError, fetchArchiveDay, fetchTimezone } from "./history-api.js";
import {
  LOCALES,
  dateErrorMessage,
  detectLanguage,
  formatShortDate,
  t
} from "./history-i18n.js";
import { createLocationController, displayNameFor } from "./history-location.js";
import { clearStatus, renderError, renderLoading, renderLocationChip, renderResult, showToast } from "./history-render.js";
import {
  APP_ORIGINS,
  SCHEME_CHOICES,
  STORAGE_KEYS,
  buildAppReturnHash,
  THEME_CHOICES,
  buildShareHash,
  chooseInitialLocation,
  loadPrefs,
  loadSavedDate,
  loadSavedLocation,
  parseHashState,
  roundCoordinate,
  safeGet,
  safeSet,
  saveDate,
  saveLocation,
  savePref
} from "./history-state.js";
import { HistoryDataError, buildDayModel, normalizeArchiveResponse } from "./history-summary.js";
import { addDaysIso, isValidTimeZone, parseIsoDate, todayIsoIn, validateDateParts } from "./history-time.js";

export const GECMIS_VERSION = "1.2.8";

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
const session = (() => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
})();

const $ = id => document.getElementById(id);
const root = document.documentElement;
const dom = {
  form: $("queryForm"),
  day: $("dayInput"),
  month: $("monthInput"),
  year: $("yearInput"),
  calendarButton: $("calendarButton"),
  nativeDate: $("nativeDate"),
  dateError: $("dateError"),
  showButton: $("showButton"),
  status: $("statusArea"),
  result: $("result"),
  chip: $("locationChip"),
  locationName: $("locationName"),
  locationCoords: $("locationCoords"),
  searchInput: $("searchInput"),
  searchResults: $("searchResults"),
  searchStatus: $("searchStatus"),
  gpsButton: $("gpsButton"),
  languageSelect: $("languageSelect"),
  temperatureSelect: $("temperatureUnitSelect"),
  distanceSelect: $("distanceUnitSelect"),
  themeButton: $("themeButton"),
  themeIcon: $("themeIcon"),
  themeMenu: $("themeMenu"),
  themeAutoLabel: $("themeAutoLabel"),
  backLink: $("backLink"),
  versionLine: $("versionLine"),
  scrollTop: $("ghScrollTop"),
  toast: $("toast")
};

const state = {
  lang: "tr",
  tu: "c",
  du: "km",
  theme: "auto",
  scheme: "dark",
  from: null,
  shareHint: false,
  location: null,
  dateIso: null,
  model: null,
  modelLocation: null,
  hoursOpen: false,
  requestSeq: 0,
  controller: null,
  lastDateError: null,
  status: null
};

/* Ana uygulamanın adresi: fragment'la gelen from (prod/test) önceliklidir; yoksa
 * bu sitenin ortamı (TEST aşamasında test.rosesunweather.com, canlıda rosesunweather.com). */
function appOrigin() {
  if (state.from && Object.hasOwn(APP_ORIGINS, state.from)) return APP_ORIGINS[state.from];
  return root.dataset.env === "test" ? APP_ORIGINS.test : APP_ORIGINS.prod;
}

/* "← Canlı Hava İçin": bağlantı tıklama/odak anında o anki konum ve tercihlerle tazelenir. */
function appReturnUrl() {
  const location = state.location ? { ...state.location, displayName: displayNameFor(state.location, state.lang) } : null;
  return appOrigin() + buildAppReturnHash(location, {
    language: state.lang, theme: state.theme, scheme: state.scheme, temperatureUnit: state.tu, distanceUnit: state.du
  });
}

/* ---- Tema ve görünüm (ana uygulamayla aynı kurallar) -------------------- */

const THEME_ICONS = { auto: "🔄", autumn: "🍂", winter: "❄️", spring: "🌸", summer: "☀️", default: "🌌" };
const THEME_LABEL_KEYS = { autumn: "themeAutumn", winter: "themeWinter", spring: "themeSpring", summer: "themeSummer", default: "themeDefault" };

export function determineSeason(month, lat) {
  const north = lat === null || lat === undefined || !Number.isFinite(lat) ? true : lat >= 0;
  if (month >= 2 && month <= 4) return north ? "spring" : "autumn";
  if (month >= 5 && month <= 7) return north ? "summer" : "winter";
  if (month >= 8 && month <= 10) return north ? "autumn" : "spring";
  return north ? "winter" : "summer";
}

function visualTheme() {
  return state.theme === "auto" ? determineSeason(new Date().getMonth(), state.location?.lat ?? null) : state.theme;
}

const systemLight = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

function applyAppearance() {
  const theme = visualTheme();
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-theme-mode", state.theme);
  const scheme = state.scheme === "system" ? (systemLight?.matches ? "light" : "dark") : state.scheme;
  root.setAttribute("data-scheme", scheme);
  root.setAttribute("data-scheme-mode", state.scheme);
  dom.themeIcon.textContent = state.theme === "auto" ? THEME_ICONS[theme] : THEME_ICONS[state.theme];
  for (const btn of dom.themeMenu.querySelectorAll("[data-theme-choice]")) {
    btn.setAttribute("aria-checked", btn.dataset.themeChoice === state.theme ? "true" : "false");
  }
  for (const btn of dom.themeMenu.querySelectorAll("[data-scheme-choice]")) {
    btn.setAttribute("aria-checked", btn.dataset.schemeChoice === state.scheme ? "true" : "false");
  }
  dom.themeAutoLabel.textContent = `${t(state.lang, "themeAuto")} (${t(state.lang, THEME_LABEL_KEYS[determineSeason(new Date().getMonth(), state.location?.lat ?? null)])})`;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const bg = getComputedStyle(root).getPropertyValue("--gh-theme-bg").trim();
    if (bg) meta.setAttribute("content", bg);
  }
}

if (systemLight?.addEventListener) {
  systemLight.addEventListener("change", () => {
    if (state.scheme === "system") applyAppearance();
  });
}

function setThemeMenu(open) {
  dom.themeMenu.hidden = !open;
  dom.themeButton.setAttribute("aria-expanded", open ? "true" : "false");
}

/* ---- Dil ------------------------------------------------------------------ */

function applyLanguage() {
  const lang = state.lang;
  root.setAttribute("lang", lang);
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(lang, node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.setAttribute("placeholder", t(lang, node.dataset.i18nPlaceholder));
  for (const node of document.querySelectorAll("[data-i18n-label]")) {
    const text = t(lang, node.dataset.i18nLabel);
    node.setAttribute("aria-label", text);
    node.setAttribute("title", text);
  }
  dom.languageSelect.value = lang;
  updateDocumentTitle();
  renderChip();
  applyAppearance();
  locationController?.refresh();
  if (state.lastDateError) showDateError(state.lastDateError);
  renderStatus();
  rerenderResult();
}

function renderStatus() {
  if (state.status?.kind === "loading") renderLoading(dom.status, state.lang);
  else if (state.status?.kind === "error") renderError(dom.status, errorMessage(state.status.error), state.lang, () => load({ reveal: true }));
  else clearStatus(dom.status);
}

function updateDocumentTitle() {
  if (state.model && state.modelLocation) {
    document.title = `${displayNameFor(state.modelLocation, state.lang)} · ${formatShortDate(state.model.dateIso, state.lang)} — ${t(state.lang, "appTitle")}`;
  } else {
    document.title = t(state.lang, "pageTitle");
  }
}

/* ---- Konum ---------------------------------------------------------------- */

function renderChip() {
  const loc = state.location ? { ...state.location, displayName: displayNameFor(state.location, state.lang) } : null;
  renderLocationChip({ chip: dom.chip, nameEl: dom.locationName, coordsEl: dom.locationCoords }, loc, state.lang);
}

function setLocation(location, { persist = true } = {}) {
  state.location = location;
  if (persist && location) saveLocation(storage, location);
  renderChip();
  applyAppearance();
}

function onLocationSelected(location) {
  setLocation(location);
  // Tarih geçerliyse yeni konum için hemen yükle; değilse kullanıcıyı bekle.
  const v = currentDateValidation();
  if (v.ok) submit();
}

/* ---- Tarih ---------------------------------------------------------------- */

function referenceTimeZone() {
  if (state.location?.tz && isValidTimeZone(state.location.tz)) return state.location.tz;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

function currentDateValidation() {
  return validateDateParts(dom.day.value, dom.month.value, dom.year.value, { todayIso: todayIsoIn(referenceTimeZone()) });
}

function fillDateInputs(iso) {
  const p = parseIsoDate(iso);
  if (!p) return;
  dom.day.value = String(p.day).padStart(2, "0");
  dom.month.value = String(p.month).padStart(2, "0");
  dom.year.value = String(p.year);
}

function markInvalid(code) {
  const fields = {
    "month-range": [dom.month],
    "day-range": [dom.day],
    "day-overflow": [dom.day],
    "not-leap": [dom.day],
    "before-archive": [dom.year],
    future: [dom.day, dom.month, dom.year],
    today: [dom.day, dom.month, dom.year],
    format: [dom.day, dom.month, dom.year],
    incomplete: [dom.day, dom.month, dom.year].filter(i => !i.value.trim())
  }[code] || [];
  for (const input of [dom.day, dom.month, dom.year]) {
    if (fields.includes(input)) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }
}

function showDateError(result) {
  state.lastDateError = result;
  dom.dateError.replaceChildren();
  if (result.code === "need-location") {
    dom.dateError.textContent = t(state.lang, "needLocation");
  } else {
    dom.dateError.textContent = dateErrorMessage(result, state.lang);
    if (result.code === "today") {
      const link = document.createElement("a");
      link.href = appOrigin();
      link.rel = "noopener";
      link.textContent = " RoseSun Weather →";
      dom.dateError.append(link);
    }
    markInvalid(result.code);
  }
  dom.dateError.hidden = false;
}

function clearDateError() {
  state.lastDateError = null;
  dom.dateError.hidden = true;
  dom.dateError.replaceChildren();
  for (const input of [dom.day, dom.month, dom.year]) input.removeAttribute("aria-invalid");
}

function updateNativeDateBounds() {
  dom.nativeDate.min = "1940-01-01";
  dom.nativeDate.max = addDaysIso(todayIsoIn(referenceTimeZone()), -1);
}

/* ---- Kaydırma -------------------------------------------------------------
 * Telefonda sonuç formun altında, ekranın dışında oluşuyordu; kullanıcı elle
 * kaydırmak zorundaydı. Göster (dokunma ya da klavyenin Git/Enter'ı) ve Tekrar
 * dene ile başlayan yükleme bitip sonuç ya da hata DOM'a YAZILDIKTAN sonra hedef
 * yumuşakça görünüme alınır. Zamanlayıcı yok: render senkron, hedef o an kesin;
 * sıra numarası tutmayan eski yanıt buraya hiç ulaşmaz. Kırılım CSS'teki geniş
 * ekran kuralıyla aynı (min-width: 720px); masaüstü davranışı değişmez.
 * Kaydırmayan yollar (kullanıcı formda kalır): açılıştaki otomatik yükleme,
 * aramadan konum seçimi ve takvimden seçim — takvimden sonra yılı elle düzeltmek
 * olağan akış (05.10.2026 dolu kutu kilidi), form ekrandan kaçmamalı.
 * Kenar boşluğu CSS scroll-margin ile. */
const wideScreen = window.matchMedia ? window.matchMedia("(min-width: 720px)") : null;
const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

function scrollBehavior() {
  return reducedMotion?.matches ? "auto" : "smooth";
}

function revealOnMobile(target, block) {
  if (!wideScreen || wideScreen.matches) return;
  target.scrollIntoView({ behavior: scrollBehavior(), block });
}

/* ---- Yükleme -------------------------------------------------------------- */

function errorMessage(error) {
  const lang = state.lang;
  if (error instanceof HistoryApiError && error.kind === "shape" && error.reason === "timezone") return t(lang, "err.timezone");
  if (error instanceof HistoryApiError) {
    if (error.kind === "range" && error.range) {
      return t(lang, "err.range", { min: formatShortDate(error.range.min, lang), max: formatShortDate(error.range.max, lang) });
    }
    if (["timeout", "network", "rate-limit", "server", "client", "parse", "shape"].includes(error.kind)) {
      return t(lang, `err.${error.kind}`, { status: error.status ?? "?" });
    }
  }
  if (error instanceof HistoryDataError) return t(lang, error.kind === "nodata" ? "err.nodata" : "err.shape");
  return t(lang, "err.shape");
}

async function load({ reveal = false } = {}) {
  const location = state.location;
  const dateIso = state.dateIso;
  if (!location || !dateIso) return;
  const seq = ++state.requestSeq;
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  const { signal } = controller;

  dom.result.hidden = true;
  // Eski sonuç bellekten de düşürülür: yükleme/hata/"bugün" dalı sürerken dil ya da
  // birim değişimi (rerenderResult) önceki günün sonucunu yeniden açamasın.
  state.model = null;
  state.modelLocation = null;
  state.shareHint = false;
  state.status = { kind: "loading" };
  renderStatus();
  try {
    let tz = location.tz;
    if (!tz) {
      tz = await fetchTimezone({ lat: location.lat, lon: location.lon, signal });
      if (seq !== state.requestSeq) return;
      if (state.location === location) {
        location.tz = tz;
        saveLocation(storage, location);
        updateNativeDateBounds();
      }
    }
    // Saat dilimi artık kesin: "bugün / gelecek" kontrolü konumun takvimiyle tekrarlanır.
    const todayLocal = todayIsoIn(tz);
    if (dateIso >= todayLocal) {
      state.status = null;
      renderStatus();
      showDateError({ ok: false, code: dateIso === todayLocal ? "today" : "future" });
      return;
    }
    const todayUtcIso = new Date().toISOString().slice(0, 10);
    const json = await fetchArchiveDay({ lat: location.lat, lon: location.lon, dateIso, todayUtcIso, signal });
    if (seq !== state.requestSeq) return;
    const normalized = normalizeArchiveResponse(json);
    const model = buildDayModel(normalized, { dateIso, timeZone: tz, nowMs: Date.now() });
    if (model.presentHours === 0) throw new HistoryDataError("nodata");
    state.model = model;
    state.modelLocation = location;
    state.todayUtcIso = todayUtcIso;
    // Paylaş ipucu: ilk başarılı sonuçta BİR KEZ. Depo yazılamıyorsa hiç gösterilmez
    // (yoksa her sonuçta çıkardı).
    if (!safeGet(storage, STORAGE_KEYS.shareHint) && safeSet(storage, STORAGE_KEYS.shareHint, String(Date.now()))) {
      state.shareHint = true;
    }
    state.status = null;
    renderStatus();
    rerenderResult();
    updateDocumentTitle();
    if (reveal) revealOnMobile(dom.result, "start");
  } catch (error) {
    if (seq !== state.requestSeq) return;
    if (error instanceof HistoryApiError && error.kind === "aborted") return;
    state.status = { kind: "error", error };
    renderStatus();
    if (reveal) revealOnMobile(dom.status, "nearest");
  }
}

function rerenderResult() {
  // Yükleme sürerken veya hata gösterilirken eski sonuç yeniden açılmaz.
  if (!state.model || !state.modelLocation || state.status) return;
  renderResult(dom.result, state.model, {
    lang: state.lang,
    tu: state.tu,
    du: state.du,
    location: { ...state.modelLocation, displayName: displayNameFor(state.modelLocation, state.lang) },
    todayUtcIso: state.todayUtcIso,
    hoursOpen: state.hoursOpen,
    onHoursToggle: open => { state.hoursOpen = open; },
    onShare: share,
    shareHint: state.shareHint,
    onShareHintClose: () => { state.shareHint = false; }
  });
}

function submit({ reveal = false } = {}) {
  clearDateError();
  if (!state.location) {
    showDateError({ ok: false, code: "need-location" });
    dom.searchInput.focus();
    return;
  }
  const v = currentDateValidation();
  if (!v.ok) {
    showDateError(v);
    return;
  }
  state.dateIso = v.iso;
  saveDate(storage, v.iso);
  load({ reveal });
}

/* ---- Paylaşım ------------------------------------------------------------- */

async function share() {
  if (!state.model || !state.modelLocation) return;
  const loc = state.modelLocation;
  const url = `${window.location.origin}${window.location.pathname}${buildShareHash({ ...loc, name: displayNameFor(loc, state.lang) }, state.model.dateIso)}`;
  const text = t(state.lang, "shareText", { place: displayNameFor(loc, state.lang), date: formatShortDate(state.model.dateIso, state.lang) });
  if (navigator.share) {
    try {
      await navigator.share({ title: text, text, url });
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast(dom.toast, t(state.lang, "shareCopied"));
  } catch {
    showToast(dom.toast, t(state.lang, "shareFailed"));
  }
}

/* ---- Fragment state ------------------------------------------------------- */

function applyHashState(hashState) {
  if (!hashState.accepted) return false;
  const p = hashState.prefs;
  if (p.language) { state.lang = p.language; savePref(storage, "language", p.language); }
  if (p.theme) { state.theme = p.theme; savePref(storage, "theme", p.theme); }
  if (p.scheme) { state.scheme = p.scheme; savePref(storage, "scheme", p.scheme); }
  if (p.temperatureUnit) { state.tu = p.temperatureUnit; savePref(storage, "temperatureUnit", p.temperatureUnit); }
  if (p.distanceUnit) { state.du = p.distanceUnit; savePref(storage, "distanceUnit", p.distanceUnit); }
  if (hashState.from) {
    state.from = hashState.from;
    safeSet(session, "gecmis_from", hashState.from);
  }
  return true;
}

function normalizeIncomingLocation(loc) {
  if (!loc) return null;
  return {
    lat: roundCoordinate(loc.lat, loc.source),
    lon: roundCoordinate(loc.lon, loc.source),
    name: loc.name || null,
    countryCode: null,
    tz: loc.tz || null,
    source: loc.source === "device" ? "device" : "manual"
  };
}

function clearHash() {
  if (window.location.hash) {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
  }
}

function handleHashChange() {
  const hashState = parseHashState(window.location.hash);
  clearHash();
  if (!applyHashState(hashState)) return;
  applyUnitsAndLanguage();
  if (hashState.location) setLocation(normalizeIncomingLocation(hashState.location));
  if (hashState.dateIso) fillDateInputs(hashState.dateIso);
  if (state.location && currentDateValidation().ok) submit();
}

function applyUnitsAndLanguage() {
  dom.backLink.href = appOrigin();
  dom.temperatureSelect.value = state.tu;
  dom.distanceSelect.value = state.du;
  applyLanguage();
}

/* ---- Olaylar -------------------------------------------------------------- */

function wireEvents() {
  dom.form.addEventListener("submit", event => {
    event.preventDefault();
    submit({ reveal: true });
  });
  const digitsOnly = (input, next) => {
    input.addEventListener("input", event => {
      const cleaned = input.value.replace(/\D+/g, "");
      if (cleaned !== input.value) input.value = cleaned;
      if (next && event.inputType === "insertText" && input.value.length === input.maxLength) next.focus();
    });
  };
  digitsOnly(dom.day, dom.month);
  digitsOnly(dom.month, dom.year);
  digitsOnly(dom.year, null);

  /* Dolu tarih kutusu (15, 1990) kilitlenmesin. Ölçüm (05.10.2026): takvimden
   * sonra kutuya tıklayınca imleç tek noktaya iniyor; yeni rakamda beforeinput
   * geliyor ama maxlength yüzünden input HİÇ gelmiyordu — kullanıcıya kutu
   * kilitli görünüyordu. Takvime özgü değil; elle/kayıttan dolan kutu da aynı.
   *  1) İLK odakta (fare, dokunma, Tab, otomatik ilerleme) değerin tamamı seçilir.
   *     Fareyle odakta tarayıcı imleci odaktan sonra da yerleştirebildiği için
   *     seçim bir tur sonra yinelenir ve odak tıklamasının mouseup'ı seçimi
   *     bozmaz. Aynı odaktaki sonraki tıklamalar imleci serbestçe taşır.
   *  2) Seçim yine de kaybolduysa (bazı mobil klavyeler), dolu kutuya yazılan
   *     rakam mevcut değerin YERİNE geçer; kutu hiçbir durumda kilitlenmez.
   * Kısmi girişe karışılmaz: sıfır ekleme / normalize yalnız Göster'de. */
  const tumunuSec = input => {
    try { input.setSelectionRange(0, input.value.length); } catch { input.select(); }
  };
  for (const input of [dom.day, dom.month, dom.year]) {
    let odakTiklamasi = false;
    input.addEventListener("focus", () => {
      odakTiklamasi = true;
      tumunuSec(input);
      setTimeout(() => { if (odakTiklamasi && document.activeElement === input) tumunuSec(input); }, 0);
    });
    input.addEventListener("mouseup", event => { if (odakTiklamasi) event.preventDefault(); });
    for (const bitti of ["click", "keydown", "blur"]) input.addEventListener(bitti, () => { odakTiklamasi = false; });
    input.addEventListener("beforeinput", event => {
      if (event.inputType !== "insertText" || !/^\d+$/.test(event.data || "")) return;
      if (input.value.length < input.maxLength || input.selectionStart !== input.selectionEnd) return;
      event.preventDefault();
      input.value = event.data.slice(0, input.maxLength);
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: event.data }));
    });
  }

  dom.calendarButton.addEventListener("click", () => {
    updateNativeDateBounds();
    const v = currentDateValidation();
    dom.nativeDate.value = v.ok ? v.iso : "";
    try {
      if (typeof dom.nativeDate.showPicker === "function") {
        dom.nativeDate.showPicker();
        return;
      }
    } catch {}
    dom.nativeDate.focus();
    dom.nativeDate.click();
  });
  dom.nativeDate.addEventListener("change", () => {
    if (!parseIsoDate(dom.nativeDate.value)) return;
    fillDateInputs(dom.nativeDate.value);
    submit();
  });

  dom.languageSelect.addEventListener("change", () => {
    const lang = dom.languageSelect.value;
    if (!["tr", "en", "de", "ru"].includes(lang)) return;
    state.lang = lang;
    savePref(storage, "language", lang);
    applyLanguage();
  });
  dom.temperatureSelect.addEventListener("change", () => {
    state.tu = dom.temperatureSelect.value === "f" ? "f" : "c";
    savePref(storage, "temperatureUnit", state.tu);
    rerenderResult();
  });
  dom.distanceSelect.addEventListener("change", () => {
    state.du = dom.distanceSelect.value === "mi" ? "mi" : "km";
    savePref(storage, "distanceUnit", state.du);
    rerenderResult();
  });

  dom.themeButton.addEventListener("click", event => {
    event.stopPropagation();
    setThemeMenu(dom.themeMenu.hidden);
  });
  dom.themeMenu.addEventListener("click", event => {
    const themeBtn = event.target.closest("[data-theme-choice]");
    const schemeBtn = event.target.closest("[data-scheme-choice]");
    if (themeBtn && THEME_CHOICES.includes(themeBtn.dataset.themeChoice)) {
      state.theme = themeBtn.dataset.themeChoice;
      savePref(storage, "theme", state.theme);
      applyAppearance();
      setThemeMenu(false);
      dom.themeButton.focus();
    } else if (schemeBtn && SCHEME_CHOICES.includes(schemeBtn.dataset.schemeChoice)) {
      state.scheme = schemeBtn.dataset.schemeChoice;
      savePref(storage, "scheme", state.scheme);
      applyAppearance();
    }
  });
  document.addEventListener("click", event => {
    if (!dom.themeMenu.hidden && !dom.themeMenu.contains(event.target) && event.target !== dom.themeButton) setThemeMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !dom.themeMenu.hidden) {
      setThemeMenu(false);
      dom.themeButton.focus();
    }
  });
  window.addEventListener("hashchange", handleHashChange);
  const tazeleDonus = () => { dom.backLink.href = appReturnUrl(); };
  for (const olay of ["pointerdown", "focus", "click", "auxclick", "contextmenu"]) dom.backLink.addEventListener(olay, tazeleDonus);
  setupScrollTop();
}

/* En üste dön — ana uygulamanın v10.7.85 ghUsteDonKur'u ile aynı mantık: 320 px
 * eşiği; kaydırma dinleyicisi passive ve rAF ile kısılmış (her olayda düzen
 * okumak mobilde takılmanın bilinen sebebi). init'te bir kez kurulur. */
function setupScrollTop() {
  const btn = dom.scrollTop;
  let bekliyor = false;
  const guncelle = () => {
    bekliyor = false;
    btn.classList.toggle("gh-gorunur", window.scrollY > 320);
  };
  window.addEventListener("scroll", () => {
    if (bekliyor) return;
    bekliyor = true;
    requestAnimationFrame(guncelle);
  }, { passive: true });
  btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: scrollBehavior() }));
  guncelle();
}

/* ---- Başlatma ------------------------------------------------------------- */

let locationController = null;

function init() {
  const prefs = loadPrefs(storage);
  state.theme = prefs.theme;
  state.scheme = prefs.scheme;
  state.tu = prefs.temperatureUnit;
  state.du = prefs.distanceUnit;
  state.lang = detectLanguage(prefs.language, navigator.language);
  const savedFrom = safeGet(session, "gecmis_from");
  if (savedFrom && Object.hasOwn(APP_ORIGINS, savedFrom)) state.from = savedFrom;

  const hashState = parseHashState(window.location.hash);
  if (hashState.present) clearHash();
  applyHashState(hashState);

  const { location } = chooseInitialLocation(hashState, loadSavedLocation(storage));
  if (location) setLocation(hashState.location ? normalizeIncomingLocation(location) : location, { persist: Boolean(hashState.location) });

  const initialDate = hashState.dateIso || loadSavedDate(storage);
  if (initialDate) fillDateInputs(initialDate);

  const env = root.dataset.env === "test" ? " · TEST" : "";
  const build = root.dataset.build && /^[0-9a-f]{7,12}(-kirli)?$/.test(root.dataset.build) ? ` · ${root.dataset.build}` : "";
  // v1.2.0: dilden bağımsız (Rusça dahil her dilde Türkçe "Geçmiş" kalmasın).
  dom.versionLine.textContent = `v${GECMIS_VERSION}${env}${build}`;

  locationController = createLocationController({
    input: dom.searchInput,
    list: dom.searchResults,
    chip: dom.chip,
    spacer: document.getElementById("klavyeBoslugu"),
    status: dom.searchStatus,
    gpsButton: dom.gpsButton,
    getLang: () => state.lang,
    onSelect: onLocationSelected
  });

  wireEvents();
  updateNativeDateBounds();
  applyUnitsAndLanguage();

  if (state.location && initialDate && currentDateValidation().ok) submit();
}

init();

// Testler ve hata ayıklama için salt-okunur durum özeti (veri değiştirmez).
window.__gecmis = Object.freeze({
  version: GECMIS_VERSION,
  snapshot: () => ({
    lang: state.lang,
    tu: state.tu,
    du: state.du,
    theme: state.theme,
    scheme: state.scheme,
    from: state.from,
    appOrigin: appOrigin(),
    shareHint: state.shareHint,
    location: state.location ? { ...state.location } : null,
    dateIso: state.dateIso,
    requestSeq: state.requestSeq,
    model: state.model ? {
      dateIso: state.model.dateIso,
      timeZone: state.model.timeZone,
      hours: state.model.hours.length,
      expectedHours: state.model.expectedHours,
      missingHours: state.model.missingHours,
      offsets: state.model.offsets,
      day: { ...state.model.day },
      sun: { ...state.model.sun },
      locale: LOCALES[state.lang]
    } : null
  })
});
