/* RoseSun Weather · Geçmiş — DOM üretimi.
 *
 * GÜVENLİK: Bu dosyada innerHTML / insertAdjacentHTML / outerHTML YOKTUR.
 * Dış kaynaktan gelen her metin (yer adı, ülke, hata nedeni, arama girdisi)
 * yalnız textContent ile basılır. tests/gecmis-guvenlik.test.mjs bunu
 * mekanik olarak denetler.
 *
 * Eksik değer asla "NaN" / "undefined" / "null" olarak görünmez: kartlarda
 * kart hiç çizilmez ya da "Veri yok" yazılır, saat satırlarında "—" kullanılır.
 */

import { addDaysIso, formatUtcOffset } from "./history-time.js";
import { summaryParts } from "./history-summary.js";
import {
  compassLabel,
  formatClock,
  formatCoordinates,
  formatDuration,
  formatLongDate,
  formatNumber,
  formatPercent,
  formatPrecip,
  formatPressure,
  formatSnow,
  formatSpeed,
  formatTemperature,
  convertTemperature,
  precipNoteSentence,
  summarySentence,
  t,
  wmoIcon,
  wmoLabel
} from "./history-i18n.js";

export const DASH = "—";

export function el(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined && options.text !== null) node.textContent = String(options.text);
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function icon(name, extraClass = "") {
  return el("i", { className: `bi ${name}${extraClass ? ` ${extraClass}` : ""}`, attrs: { "aria-hidden": "true" } });
}

function or(value) {
  return value === null || value === undefined ? DASH : value;
}

function temperatureRange(minC, maxC, lang, unit) {
  if (minC === null || maxC === null) return null;
  const a = formatNumber(convertTemperature(minC, unit), lang, 1);
  const b = formatNumber(convertTemperature(maxC, unit), lang, 1);
  return `${a} … ${b} °${unit === "f" ? "F" : "C"}`;
}

/* ---- Konum çipi ve arama sonuçları -------------------------------------- */

export function renderLocationChip({ chip, nameEl, coordsEl }, location, lang) {
  if (!location) {
    chip.dataset.empty = "true";
    nameEl.textContent = t(lang, "noLocation");
    coordsEl.textContent = "";
    return;
  }
  chip.dataset.empty = "false";
  nameEl.textContent = location.displayName || location.name || formatCoordinates(location.lat, location.lon, lang);
  coordsEl.textContent = formatCoordinates(location.lat, location.lon, lang);
}

export function renderSearchResults(list, results, describe, onPick) {
  list.replaceChildren();
  results.forEach((result, index) => {
    const { title, detail } = describe(result);
    const button = el("button", {
      className: "result-option",
      attrs: { type: "button", role: "option", "aria-selected": "false", "data-index": index }
    }, [
      el("span", { className: "result-name", text: title }),
      detail ? el("span", { className: "result-detail", text: detail }) : null
    ]);
    button.addEventListener("click", () => onPick(result));
    list.append(el("li", { attrs: { role: "presentation" } }, [button]));
  });
  list.hidden = results.length === 0;
}

/* ---- Durum (yükleniyor / hata) ------------------------------------------ */

export function renderLoading(area, lang) {
  area.replaceChildren(el("div", { className: "status-box", attrs: { role: "status" } }, [
    el("span", { className: "spinner", attrs: { "aria-hidden": "true" } }),
    el("span", { text: t(lang, "loading") })
  ]));
}

export function renderError(area, message, lang, onRetry) {
  const children = [icon("bi-exclamation-triangle"), el("span", { text: message })];
  if (onRetry) {
    const retry = el("button", { className: "button secondary", text: t(lang, "retry"), attrs: { type: "button" } });
    retry.addEventListener("click", onRetry);
    children.push(retry);
  }
  area.replaceChildren(el("div", { className: "status-box is-error", attrs: { role: "alert" } }, children));
}

export function clearStatus(area) {
  area.replaceChildren();
}

/* ---- Sonuç --------------------------------------------------------------- */

function metric(iconName, label, value, sub = null) {
  const empty = value === null || value === undefined;
  return el("div", { className: `metric${empty ? " is-empty" : ""}` }, [
    el("p", { className: "metric-label" }, [icon(iconName), el("span", { text: label })]),
    el("p", { className: "metric-value", text: empty ? DASH : value }),
    sub ? el("p", { className: "metric-sub", text: sub }) : null
  ]);
}

function buildMetrics(model, lang, tu, du) {
  const d = model.day;
  const cards = [];
  if (d.tMin !== null) cards.push(metric("bi-thermometer-low", t(lang, "cardMin"), formatTemperature(d.tMin, lang, tu)));
  if (d.tMax !== null) cards.push(metric("bi-thermometer-high", t(lang, "cardMax"), formatTemperature(d.tMax, lang, tu)));
  if (d.tMean !== null) cards.push(metric("bi-thermometer-half", t(lang, "cardMean"), formatTemperature(d.tMean, lang, tu), t(lang, "subDayAverage")));
  if (d.aMin !== null && d.aMax !== null) {
    cards.push(metric("bi-thermometer", t(lang, "cardFeels"), temperatureRange(d.aMin, d.aMax, lang, tu), t(lang, "subFeelsRange")));
  }
  if (d.precip !== null) {
    const sub = d.precipHours === null ? null : d.precipHours > 0 ? t(lang, "subPrecipHours", { n: d.precipHours }) : t(lang, "subNoPrecipHours");
    cards.push(metric("bi-umbrella", t(lang, "cardPrecip"), formatPrecip(d.precip, lang), sub));
  }
  if (d.snow !== null && d.snow > 0) cards.push(metric("bi-snow", t(lang, "cardSnow"), formatSnow(d.snow, lang)));
  if (d.rhMean !== null) cards.push(metric("bi-droplet", t(lang, "cardHumidity"), formatPercent(d.rhMean, lang), t(lang, "subDayAverage")));
  if (d.windMax !== null) {
    const subParts = [];
    if (d.gustMax !== null) subParts.push(t(lang, "subGust", { value: formatSpeed(d.gustMax, lang, du) }));
    subParts.push(t(lang, "subDirection", { dir: d.windDir === null ? t(lang, "variable") : compassLabel(d.windDir, lang) }));
    cards.push(metric("bi-wind", t(lang, "cardWind"), formatSpeed(d.windMax, lang, du), subParts.join(" · ")));
  }
  if (d.pressureMean !== null) {
    cards.push(metric("bi-speedometer2", t(lang, "cardPressure"), formatPressure(d.pressureMean, lang), `${t(lang, "subSeaLevel")} · ${t(lang, "subDayAverage")}`));
  }
  if (d.cloudMean !== null) cards.push(metric("bi-clouds", t(lang, "cardCloud"), formatPercent(d.cloudMean, lang), t(lang, "subDayAverage")));
  if (d.sunshineSec !== null) {
    const daylight = model.sun.daylightSec !== null ? t(lang, "subDaylight", { value: formatDuration(model.sun.daylightSec, lang) }) : null;
    cards.push(metric("bi-sun", t(lang, "cardSunshine"), formatDuration(d.sunshineSec, lang), daylight));
  }
  if (model.sun.polar) {
    cards.push(metric(model.sun.polar === "day" ? "bi-sun" : "bi-moon-stars", t(lang, "cardSunrise"), t(lang, model.sun.polar === "day" ? "polarDay" : "polarNight")));
  } else {
    if (model.sun.sunrise) cards.push(metric("bi-sunrise", t(lang, "cardSunrise"), formatClock(model.sun.sunrise.ms, model.timeZone, lang)));
    if (model.sun.sunset) cards.push(metric("bi-sunset", t(lang, "cardSunset"), formatClock(model.sun.sunset.ms, model.timeZone, lang)));
  }
  return cards;
}

function buildNotes(model, lang, todayUtcIso) {
  const notes = [];
  if (model.missingHours > 0) {
    const key = model.missingReason === "archive-start" ? "missingArchiveStart" : "missingGap";
    notes.push(el("p", { className: "note is-warning", text: t(lang, key, { n: model.missingHours }) }));
  }
  if (model.offsets.length > 1) {
    notes.push(el("p", {
      className: "note",
      text: t(lang, "dstNote", { from: formatUtcOffset(model.offsets[0]), to: formatUtcOffset(model.offsets[model.offsets.length - 1]), n: model.expectedHours })
    }));
  }
  if (todayUtcIso && model.dateIso >= addDaysIso(todayUtcIso, -7)) {
    notes.push(el("p", { className: "note", text: t(lang, "recentNote") }));
  }
  return notes;
}

function attribution() {
  return el("p", { className: "attribution" }, [
    el("a", { text: "Weather data by Open-Meteo.com", attrs: { href: "https://open-meteo.com/", rel: "noopener noreferrer", target: "_blank" } }),
    " · ERA5 / ERA5-Land: Copernicus C3S · ",
    el("a", { text: "CC BY 4.0", attrs: { href: "https://creativecommons.org/licenses/by/4.0/", rel: "noopener noreferrer", target: "_blank" } })
  ]);
}

function windCell(speed, direction, lang, du) {
  const span = el("span");
  if (speed === null) {
    span.append(icon("bi-wind"), DASH);
    return span;
  }
  if (direction !== null) {
    const arrow = icon("bi-arrow-up", "wind-arrow");
    // Ok rüzgârın GİTTİĞİ yönü gösterir; etiket geldiği yönü yazar.
    arrow.style.transform = `rotate(${(direction + 180) % 360}deg)`;
    span.append(arrow, `${formatSpeed(speed, lang, du)} ${compassLabel(direction, lang)}`);
  } else {
    span.append(icon("bi-wind"), formatSpeed(speed, lang, du));
  }
  return span;
}

function partCard(part, lang, tu, du) {
  const range = `${String(part.from).padStart(2, "0")}:00–${String(part.to - 1).padStart(2, "0")}:59`;
  const empty = part.count === 0;
  const kv = el("dl", { className: "kv" });
  const row = (label, value) => kv.append(el("dt", { text: label }), el("dd", { text: or(value) }));
  if (!empty) {
    row(t(lang, "labelFeels"), formatTemperature(part.aMean, lang, tu));
    row(t(lang, "labelPrecip"), formatPrecip(part.precip, lang));
    row(t(lang, "labelHumidity"), formatPercent(part.rhMean, lang));
    const windText = part.windMax === null ? null
      : `${formatSpeed(part.windMax, lang, du)}${part.windDir !== null ? ` ${compassLabel(part.windDir, lang)}` : ""}`;
    row(t(lang, "labelWind"), windText);
    row(t(lang, "labelGust"), formatSpeed(part.gustMax, lang, du));
  }
  return el("article", { className: `part${empty ? " is-empty" : ""}` }, [
    el("div", { className: "part-head" }, [
      el("h3", { className: "part-name", text: t(lang, `part.${part.key}`) }),
      el("span", { className: "part-range", text: range })
    ]),
    el("div", { className: "part-main" }, [
      icon(empty ? "bi-question-circle" : wmoIcon(part.code, part.isNight), "part-icon"),
      el("div", {}, [
        el("p", { className: "part-temp", text: empty ? DASH : or(formatTemperature(part.tMean, lang, tu)) }),
        el("p", { className: "part-temprange", text: empty ? "" : or(temperatureRange(part.tMin, part.tMax, lang, tu)) })
      ])
    ]),
    el("p", { className: "part-condition", text: empty ? t(lang, "noData") : wmoLabel(part.code, lang) }),
    empty ? null : kv
  ]);
}

function hourRow(record, lang, tu, du) {
  const v = record.values;
  const time = el("span", { className: "hour-time", text: record.label });
  if (record.duplicateLabel) time.append(el("small", { text: formatUtcOffset(record.offset) }));
  const temp = el("span", { className: "hour-temp", text: or(formatTemperature(v.temperature_2m, lang, tu)) });
  if (v.apparent_temperature !== null) temp.append(el("small", { text: `${t(lang, "labelFeels")} ${formatTemperature(v.apparent_temperature, lang, tu)}` }));
  const details = el("span", { className: "hour-details" });
  const add = (iconName, text, title) => {
    const s = el("span", { attrs: { title } });
    s.append(icon(iconName), or(text));
    details.append(s);
  };
  add("bi-umbrella", formatPrecip(v.precipitation, lang), t(lang, "labelPrecip"));
  add("bi-droplet", formatPercent(v.relative_humidity_2m, lang), t(lang, "labelHumidity"));
  const wind = windCell(v.wind_speed_10m, v.wind_direction_10m, lang, du);
  wind.setAttribute("title", t(lang, "labelWind"));
  details.append(wind);
  add("bi-wind", v.wind_gusts_10m === null ? null : `${t(lang, "labelGust")} ${formatSpeed(v.wind_gusts_10m, lang, du)}`, t(lang, "labelGust"));
  add("bi-clouds", formatPercent(v.cloud_cover, lang), t(lang, "labelCloud"));
  add("bi-speedometer2", formatPressure(v.pressure_msl, lang), t(lang, "labelPressure"));
  return el("li", { className: "hour" }, [
    time,
    icon(v.weather_code === null ? "bi-question-circle" : wmoIcon(v.weather_code, record.isNight), "hour-icon"),
    temp,
    details,
    el("span", { className: "hour-condition", text: v.weather_code === null ? t(lang, "noData") : wmoLabel(v.weather_code, lang) })
  ]);
}

export function renderResult(container, model, ctx) {
  const { lang, tu, du, location, todayUtcIso, onShare, hoursOpen = false, onHoursToggle, shareHint = false, onShareHintClose } = ctx;
  const sp = summaryParts(model);
  const sentence = summarySentence(sp, lang);
  const precipNote = precipNoteSentence(sp.precipNote, lang);

  const shareButton = el("button", { className: "button secondary share-button", attrs: { type: "button" } }, [
    icon("bi-share"), el("span", { text: t(lang, "share") })
  ]);
  // Paylaş ipucu (bir kez): akışta, düğmenin altında; düğmeyi örtmez.
  let hint = null;
  if (shareHint) {
    const kapat = el("button", { className: "share-hint-close", text: "×", attrs: { type: "button", "aria-label": t(lang, "shareHintClose"), title: t(lang, "shareHintClose") } });
    hint = el("div", { className: "share-hint", attrs: { role: "note" } }, [el("span", { text: t(lang, "shareHint") }), kapat]);
    kapat.addEventListener("click", () => { hint.remove(); if (onShareHintClose) onShareHintClose(); });
  }
  shareButton.addEventListener("click", () => {
    if (hint) { hint.remove(); hint = null; if (onShareHintClose) onShareHintClose(); }
    if (onShare) onShare();
  });

  const summaryCard = el("article", { className: "card result-card" }, [
    el("div", { className: "result-head" }, [
      el("div", {}, [
        el("h2", { className: "result-place", text: location.displayName || location.name, attrs: { id: "resultPlace" } }),
        el("p", { className: "result-date", text: formatLongDate(model.dateIso, lang) }),
        el("p", { className: "result-coords", text: formatCoordinates(location.lat, location.lon, lang) })
      ]),
      shareButton
    ]),
    hint,
    el("div", { className: "hero-weather" }, [
      icon(model.day.code === null ? "bi-question-circle" : wmoIcon(model.day.code, false), "hero-icon"),
      el("div", {}, [
        el("p", { className: "hero-condition", text: model.day.code === null ? t(lang, "noData") : wmoLabel(model.day.code, lang) }),
        sentence ? el("p", { className: "hero-sentence", text: sentence }) : null,
        precipNote ? el("p", { className: "hero-note", text: precipNote }) : null,
        sp.thunderNote ? el("p", { className: "hero-note", text: t(lang, "thunderNote") }) : null
      ])
    ]),
    el("div", { className: "notes" }, buildNotes(model, lang, todayUtcIso)),
    el("div", { className: "metric-grid" }, buildMetrics(model, lang, tu, du)),
    attribution()
  ]);

  const partsCard = el("section", { className: "card parts", attrs: { "aria-labelledby": "partsTitle" } }, [
    el("h2", { className: "section-title", attrs: { id: "partsTitle" } }, [icon("bi-clock"), el("span", { text: t(lang, "partsTitle") })]),
    el("div", { className: "parts-grid" }, model.parts.map(p => partCard(p, lang, tu, du)))
  ]);

  const offsetText = model.offsets.length ? model.offsets.map(formatUtcOffset).join(" → ") : "";
  const details = el("details", { attrs: { open: hoursOpen } }, [
    el("summary", {}, [
      el("span", { text: t(lang, "hoursTitle") }),
      el("span", { className: "toggle-text" }, [
        el("span", { className: "toggle-label", text: t(lang, hoursOpen ? "hoursHide" : "hoursShow", { n: model.hours.length }) }),
        " ",
        icon("bi-chevron-down")
      ])
    ]),
    el("p", { className: "local-time-note", text: t(lang, "localTimeNote", { tz: model.timeZone, offset: offsetText }) }),
    el("ol", { className: "hour-list" }, model.hours.map(r => hourRow(r, lang, tu, du)))
  ]);
  details.addEventListener("toggle", () => {
    const label = details.querySelector(".toggle-label");
    if (label) label.textContent = t(lang, details.open ? "hoursHide" : "hoursShow", { n: model.hours.length });
    if (onHoursToggle) onHoursToggle(details.open);
  });
  const hoursCard = el("section", { className: "card hours" }, [details]);

  container.replaceChildren(summaryCard, partsCard, hoursCard);
  container.hidden = false;
}

export function showToast(node, message) {
  node.textContent = message;
  node.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { node.hidden = true; }, 2600);
}
