/* RoseSun Weather · Geçmiş — saf modüllerin birim testleri (ağsız).
 * Çalıştır: node --test gecmis/tests/
 * Gerçek API yanıtları tests/fixtures/ altındadır (fixture-al.mjs ile alındı). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  addDaysIso, expectedHourCount, formatUtcOffset, isLeapYear, isValidTimeZone, offsetSeconds,
  parseApiUtcStamp, parseIsoDate, todayIsoIn, validateDateParts, zonedDateIso, dayPartForHour
} from "../js/history-time.js";
import {
  buildDayModel, dominantDirection, mean, normalizeArchiveResponse, readNumber, representativeCode,
  summaryParts, temperatureClass, HistoryDataError
} from "../js/history-summary.js";
import {
  APP_ORIGINS, MAX_NAME_LENGTH, buildShareHash, chooseInitialLocation, loadPrefs, loadSavedLocation,
  parseHashState, roundCoordinate, sanitizeName
} from "../js/history-state.js";
import {
  compassLabel, convertSpeed, convertTemperature, dateErrorMessage, formatDuration, formatLongDate,
  formatPercent, formatSpeed, formatTemperature, precipNoteSentence, stringKeys, summarySentence,
  t, wmoIcon, wmoLabel, WMO_CODES
} from "../js/history-i18n.js";
import {
  HistoryApiError, archiveWindow, buildArchiveUrl, fetchArchiveDay, fetchJson, clearArchiveCache,
  normalizeGeocodingResults, normalizeNominatimResults, photonHam, photonNominatimBicimi, sadeAd, PHOTON_URL
} from "../js/history-api.js";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { displayNameFor, describeResult, locationFromResult, anaAramaSirala, photonKorumali, PHOTON_BEKLEME_MS, PHOTON_ARA_MS, yazilanYazimiUygula } from "../js/history-location.js";

const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const NOW = Date.parse("2026-10-05T12:00:00Z");
const TODAY = "2026-10-05";

/* ---------------------------------------------------------------- tarih -- */

test("artık yıl kuralı (400/100/4)", () => {
  assert.equal(isLeapYear(1940), true);
  assert.equal(isLeapYear(1941), false);
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2024), true);
});

test("tarih doğrulama: geçerli ve geçersiz günler", () => {
  const v = (d, m, y) => validateDateParts(d, m, y, { todayIso: TODAY });
  assert.deepEqual(v("06", "02", "1986"), { ok: true, iso: "1986-02-06", year: 1986, month: 2, day: 6 });
  assert.equal(v("6", "2", "1986").iso, "1986-02-06");
  assert.equal(v("31", "02", "1986").code, "day-overflow");
  assert.equal(v("30", "02", "1986").code, "day-overflow");
  assert.equal(v("29", "02", "1940").ok, true, "1940 artık yıl");
  assert.equal(v("29", "02", "2000").ok, true, "2000 artık yıl");
  const notLeap = v("29", "02", "1941");
  assert.equal(notLeap.code, "not-leap");
  assert.equal(notLeap.params.year, 1941);
  assert.equal(v("31", "04", "1990").code, "day-overflow");
  assert.equal(v("31", "04", "1990").params.max, 30);
  assert.equal(v("31", "12", "1939").code, "before-archive");
  assert.equal(v("01", "01", "1940").ok, true, "arşivin ilk günü kabul");
  assert.equal(v("05", "10", "2026").code, "today");
  assert.equal(v("06", "10", "2026").code, "future");
  assert.equal(v("01", "01", "2999").code, "future");
  assert.equal(v("04", "10", "2026").ok, true, "dün kabul");
  assert.equal(v("", "02", "1986").code, "incomplete");
  assert.equal(v("1a", "02", "1986").code, "format");
  assert.equal(v("06", "02", "86").code, "format", "yıl 4 hane");
  assert.equal(v("06", "13", "1986").code, "month-range");
  assert.equal(v("06", "00", "1986").code, "month-range");
  assert.equal(v("00", "02", "1986").code, "day-range");
  assert.equal(v("123", "02", "1986").code, "format");
});

test("hata metinleri üç dilde ve ay adıyla", () => {
  const overflow = validateDateParts("31", "04", "1990", { todayIso: TODAY });
  assert.equal(dateErrorMessage(overflow, "tr"), "Nisan en fazla 30 gün çeker.");
  assert.equal(dateErrorMessage(overflow, "en"), "April has at most 30 days.");
  assert.equal(dateErrorMessage(overflow, "de"), "Der April hat höchstens 30 Tage.");
  const leap = validateDateParts("29", "02", "1941", { todayIso: TODAY });
  assert.match(dateErrorMessage(leap, "tr"), /^1941 artık yıl değil/);
});

test("ISO çözümleyici takvim kaymasını reddeder (Date.UTC dersi)", () => {
  assert.equal(parseIsoDate("1941-02-29"), null);
  assert.equal(parseIsoDate("2026-09-35"), null);
  assert.equal(parseIsoDate("2026-13-01"), null);
  assert.ok(parseIsoDate("1940-02-29"));
  assert.equal(addDaysIso("1940-03-01", -1), "1940-02-29");
  assert.equal(parseApiUtcStamp("1986-02-06T25:00"), null);
  assert.equal(parseApiUtcStamp("1986-02-30T10:00"), null);
  assert.equal(parseApiUtcStamp("1986-02-06T10:00"), Date.UTC(1986, 1, 6, 10));
  assert.equal(parseApiUtcStamp("1986-02-06T13:00", 10800), Date.UTC(1986, 1, 6, 10), "uygulanmış ofset geri alınır");
});

/* ---------------------------------------------------------- saat dilimi -- */

test("tarihsel ofsetler tarayıcı tz veritabanından gelir", () => {
  // Türkiye 1986 kışı UTC+2, yazı UTC+3; 2016'dan beri sürekli +3.
  assert.equal(offsetSeconds(Date.UTC(1986, 1, 6, 12), "Europe/Istanbul"), 7200);
  assert.equal(offsetSeconds(Date.UTC(1986, 6, 6, 12), "Europe/Istanbul"), 10800);
  assert.equal(offsetSeconds(Date.UTC(2026, 0, 6, 12), "Europe/Istanbul"), 10800);
  assert.equal(offsetSeconds(Date.UTC(2024, 0, 10, 12), "America/New_York"), -18000);
  assert.equal(offsetSeconds(Date.UTC(2024, 6, 10, 12), "America/New_York"), -14400);
  assert.equal(offsetSeconds(Date.UTC(2020, 0, 10, 12), "Asia/Kathmandu"), 20700);
  assert.equal(formatUtcOffset(20700), "UTC+5:45");
  assert.equal(formatUtcOffset(-18000), "UTC−5");
});

test("günün saat sayısı: normal 24, DST ileri 23, geri 25", () => {
  assert.equal(expectedHourCount("1986-02-06", "Europe/Istanbul"), 24);
  assert.equal(expectedHourCount("2024-03-10", "America/New_York"), 23);
  assert.equal(expectedHourCount("2024-11-03", "America/New_York"), 25);
  assert.equal(expectedHourCount("2024-03-31", "Europe/Berlin"), 23);
  assert.equal(expectedHourCount("2024-10-27", "Europe/Berlin"), 25);
  assert.equal(expectedHourCount("2020-01-10", "Asia/Kathmandu"), 24);
});

test("saat dilimi doğrulama ve bugünün yerel tarihi", () => {
  assert.equal(isValidTimeZone("Europe/Istanbul"), true);
  assert.equal(isValidTimeZone("America/Argentina/Buenos_Aires"), true);
  assert.equal(isValidTimeZone("UTC"), true);
  assert.equal(isValidTimeZone("Europe/../etc/passwd"), false);
  assert.equal(isValidTimeZone("Mars/Olympus"), false);
  assert.equal(isValidTimeZone("<script>"), false);
  assert.equal(isValidTimeZone(42), false);
  // 05.10.2026 23:30 UTC: Tokyo'da 6 Ekim, New York'ta 5 Ekim.
  const late = Date.parse("2026-10-05T23:30:00Z");
  assert.equal(todayIsoIn("Asia/Tokyo", late), "2026-10-06");
  assert.equal(todayIsoIn("America/New_York", late), "2026-10-05");
  assert.equal(zonedDateIso(Date.UTC(1986, 1, 5, 22), "Europe/Istanbul"), "1986-02-06", "yerel gece yarısı");
});

test("gün dilimleri deterministik sınırlar", () => {
  assert.equal(dayPartForHour(0), "night");
  assert.equal(dayPartForHour(5), "night");
  assert.equal(dayPartForHour(6), "morning");
  assert.equal(dayPartForHour(11), "morning");
  assert.equal(dayPartForHour(12), "afternoon");
  assert.equal(dayPartForHour(17), "afternoon");
  assert.equal(dayPartForHour(18), "evening");
  assert.equal(dayPartForHour(23), "evening");
});

/* ------------------------------------------------------- yanıt / özet -- */

test("yokluk-duyarlı sayı: null/'' /[]/NaN veri yok, 0 korunur", () => {
  assert.equal(readNumber(null), null);
  assert.equal(readNumber(undefined), null);
  assert.equal(readNumber(""), null);
  assert.equal(readNumber("5"), null);
  assert.equal(readNumber([]), null);
  assert.equal(readNumber([0]), null);
  assert.equal(readNumber(NaN), null);
  assert.equal(readNumber(Infinity), null);
  assert.equal(readNumber(0), 0);
  assert.equal(readNumber(-3.5), -3.5);
  assert.equal(mean([null, null]), null);
});

test("bozuk yanıtlar HistoryDataError verir", () => {
  assert.throws(() => normalizeArchiveResponse(null), HistoryDataError);
  assert.throws(() => normalizeArchiveResponse({}), HistoryDataError);
  assert.throws(() => normalizeArchiveResponse({ hourly: { time: [] } }), HistoryDataError);
  assert.throws(() => normalizeArchiveResponse({ hourly: { time: ["1986-02-06T25:00"] } }), HistoryDataError);
  assert.throws(() => normalizeArchiveResponse({ hourly: { time: ["1986-02-06T00:00", "1986-02-06T02:00"] } }), HistoryDataError);
  assert.throws(() => normalizeArchiveResponse({ error: true, reason: "x" }), HistoryDataError);
  // Değişken eksik veya boyu yanlış: hata değil, null.
  const n = normalizeArchiveResponse({ hourly: { time: ["1986-02-06T00:00"], temperature_2m: [1, 2] } });
  assert.deepEqual(n.values.temperature_2m, [null]);
});

test("ALTIN VAKA — Bandırma 06.02.1986: ham JSON ile birebir", () => {
  const raw = fixture("bandirma-1986-02-06");
  assert.equal(raw.utc_offset_seconds, 0, "istek GMT ile yapıldı");
  const n = normalizeArchiveResponse(raw);
  const m = buildDayModel(n, { dateIso: "1986-02-06", timeZone: "Europe/Istanbul", nowMs: NOW });
  assert.equal(m.hours.length, 24);
  assert.equal(m.missingHours, 0);
  assert.deepEqual(m.offsets, [7200], "1986 kışında Türkiye UTC+2");
  // Yerel 00:00 = 05.02.1986 22:00 UTC; ham dizide aynı indeksin değeri kullanılmalı.
  const start = raw.hourly.time.indexOf("1986-02-05T22:00");
  assert.ok(start >= 0);
  const slice = key => raw.hourly[key].slice(start, start + 24);
  assert.equal(m.hours[0].label, "00:00");
  assert.equal(m.hours[23].label, "23:00");
  assert.deepEqual(m.hours.map(h => h.values.temperature_2m), slice("temperature_2m"));
  assert.equal(m.day.tMin, Math.min(...slice("temperature_2m")));
  assert.equal(m.day.tMax, Math.max(...slice("temperature_2m")));
  const precip = slice("precipitation").reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(m.day.precip - precip) < 1e-9);
  assert.equal(m.day.gustMax, Math.max(...slice("wind_gusts_10m")));
  // Gün doğumu/batımı 1986 yerel saatiyle (UTC+2): 07:12 / 17:32.
  const local = ms => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);
  assert.equal(local(m.sun.sunrise.ms), "07:12");
  assert.equal(local(m.sun.sunset.ms), "17:32");
  assert.equal(m.day.code, 1, "günün çoğunluğu az bulutlu; 23:00'teki tek çiseleme günü belirlemez");
  const sp = summaryParts(m);
  assert.equal(sp.tempClass, "cold");
  assert.equal(sp.sky, "mostlyClear");
  assert.deepEqual(sp.precipNote.parts, ["evening"]);
  assert.equal(summarySentence(sp, "tr"), "Soğuk ve çoğunlukla açık bir gündü.");
  assert.equal(precipNoteSentence(sp.precipNote, "tr"), "Akşam saatlerinde kısa süreli hafif yağış vardı (0,3 mm).");
  assert.equal(formatLongDate("1986-02-06", "tr"), "6 Şubat 1986 Perşembe");
});

test("DST ileri alma: New York 10.03.2024 — 23 saat, 02:00 yok", () => {
  const m = buildDayModel(normalizeArchiveResponse(fixture("newyork-2024-03-10-dst")), { dateIso: "2024-03-10", timeZone: "America/New_York", nowMs: NOW });
  assert.equal(m.hours.length, 23);
  assert.equal(m.expectedHours, 23);
  assert.equal(m.missingHours, 0);
  assert.ok(!m.hours.some(h => h.label === "02:00"));
  assert.deepEqual(m.offsets, [-18000, -14400]);
  assert.equal(m.parts.find(p => p.key === "night").count, 5);
});

test("DST geri alma: New York 03.11.2024 — 25 saat, iki 01:00 ofsetle ayrışır", () => {
  const m = buildDayModel(normalizeArchiveResponse(fixture("newyork-2024-11-03-dst")), { dateIso: "2024-11-03", timeZone: "America/New_York", nowMs: NOW });
  assert.equal(m.hours.length, 25);
  const ones = m.hours.filter(h => h.label === "01:00");
  assert.equal(ones.length, 2);
  assert.ok(ones.every(h => h.duplicateLabel));
  assert.notEqual(ones[0].offset, ones[1].offset);
  assert.equal(m.parts.find(p => p.key === "night").count, 7);
});

test("Arşiv başlangıcı: Tokyo 01.01.1940 — UTC+9'da ilk 9 saat yok, uydurulmaz", () => {
  const m = buildDayModel(normalizeArchiveResponse(fixture("tokyo-1940-01-01")), { dateIso: "1940-01-01", timeZone: "Asia/Tokyo", nowMs: NOW });
  assert.equal(m.expectedHours, 24);
  assert.equal(m.hours.length, 15);
  assert.equal(m.missingHours, 9);
  assert.equal(m.missingReason, "archive-start");
  assert.equal(m.hours[0].label, "09:00");
  assert.equal(m.parts.find(p => p.key === "night").count, 0);
  // İlk 7 UTC saatinde hamle/kod null; sıcaklık var → gün hatası değil.
  assert.ok(m.day.tMin !== null && m.day.gustMax !== null);
});

test("Kutup gündüzü: McMurdo 10.01.2020 — sahte gün doğumu yazılmaz", () => {
  const m = buildDayModel(normalizeArchiveResponse(fixture("mcmurdo-2020-01-10-polar")), { dateIso: "2020-01-10", timeZone: "Antarctica/McMurdo", nowMs: NOW });
  assert.equal(m.sun.sunrise, null);
  assert.equal(m.sun.sunset, null);
  assert.equal(m.sun.polar, "day");
  assert.ok(m.hours.every(h => h.isNight === false));
});

test("henüz yaşanmamış saatler savunma amaçlı atılır", () => {
  const raw = fixture("bandirma-1986-02-06");
  const n = normalizeArchiveResponse(raw);
  const cut = Date.UTC(1986, 1, 6, 4); // yerel 06:00
  const m = buildDayModel(n, { dateIso: "1986-02-06", timeZone: "Europe/Istanbul", nowMs: cut });
  assert.equal(m.hours.length, 6);
});

test("temsilî kod: çoğunluk, %25 yağış eşiği, eşitlikte şiddetli", () => {
  assert.equal(representativeCode([1, 1, 1, 2, 3, 51]), 1);
  assert.equal(representativeCode([3, 3, 61, 61, 63, 63, 63, 3]), 63);
  assert.equal(representativeCode([2, 2, 3, 3]), 3);
  assert.equal(representativeCode([null, null]), null);
  assert.equal(representativeCode([1234, 7]), null, "tanımsız kodlar atlanır");
  assert.equal(representativeCode([61]), 61, "tek saat ve yalnız yağış");
  assert.equal(representativeCode([95, 95, 1, 1, 1, 1, 1, 1]), 95, "2/8 = %25 gök gürültüsü");
});

test("baskın rüzgâr yönü: vektör ortalaması, zıt yönler değişken", () => {
  assert.equal(dominantDirection([10, 10], [350, 10]), 0);
  assert.equal(dominantDirection([10, 10], [90, 270]), null);
  assert.equal(dominantDirection([null, 5], [90, 180]), 180);
  assert.equal(dominantDirection([0, 0], [90, 180]), null);
});

test("sıcaklık sınıfı eşikleri", () => {
  assert.equal(temperatureClass(-0.1), "freezing");
  assert.equal(temperatureClass(0), "cold");
  assert.equal(temperatureClass(8), "cool");
  assert.equal(temperatureClass(15), "mild");
  assert.equal(temperatureClass(22), "warm");
  assert.equal(temperatureClass(28), "hot");
  assert.equal(temperatureClass(null), null);
});

/* ------------------------------------------------------------- metinler -- */

test("özet cümlesi dilbilgisi (TR/EN/DE)", () => {
  assert.equal(summarySentence({ tempClass: "warm", sky: "overcast" }, "en"), "It was a warm, overcast day.");
  assert.equal(summarySentence({ tempClass: null, sky: "overcast" }, "en"), "It was an overcast day.");
  assert.equal(summarySentence({ tempClass: "hot", sky: "thunder" }, "de"), "Es war ein heißer Tag mit Gewittern.");
  assert.equal(summarySentence({ tempClass: "freezing", sky: "snow" }, "tr"), "Dondurucu soğuk ve karlı bir gündü.");
  assert.equal(summarySentence({ tempClass: null, sky: null }, "tr"), null);
  assert.equal(precipNoteSentence({ parts: ["morning", "evening"], kind: "snow", brief: false, light: false, amountMm: 3.25 }, "en"),
    "Snowfall in the morning and in the evening (3.3 mm).");
});

test("EN/DE sözlüklerinde TR karşılığı eksik anahtar yok ve TR harf sızıntısı yok", () => {
  const tr = stringKeys("tr");
  for (const lang of ["en", "de"]) {
    const keys = new Set(stringKeys(lang));
    assert.deepEqual(tr.filter(k => !keys.has(k)), [], `${lang} eksik anahtar`);
    for (const k of stringKeys(lang)) {
      const text = t(lang, k);
      // Almanca ö/ü normaldir; yalnız TR'ye özgü harfler aranır.
      assert.ok(!/[çğışÇĞİŞ]/.test(text), `${lang}.${k} Türkçe harf içeriyor: ${text}`);
    }
  }
  for (const code of WMO_CODES) {
    assert.ok(!/[çğışÇĞİŞ]/.test(wmoLabel(code, "en")) && !/[çğışÇĞİŞ]/.test(wmoLabel(code, "de")), `WMO ${code}`);
    assert.match(wmoIcon(code), /^bi-[a-z0-9-]+$/);
  }
  assert.equal(wmoLabel(9999, "tr"), "Veri yok");
  assert.equal(wmoIcon(1, true), "bi-cloud-moon");
});

test("birimler tek kez dönüşür; model metrik kalır", () => {
  assert.equal(formatTemperature(0, "tr", "f"), "32,0 °F");
  assert.equal(formatTemperature(-40, "en", "f"), "-40.0 °F");
  assert.equal(formatTemperature(6.6, "tr", "c"), "6,6 °C");
  assert.equal(formatTemperature(null, "tr", "c"), null);
  assert.equal(formatSpeed(100, "en", "mi"), "62 mph");
  assert.equal(formatSpeed(26.3, "tr", "km"), "26 km/sa");
  assert.equal(formatSpeed(26.3, "de", "km"), "26 km/h");
  assert.equal(convertTemperature(convertTemperature(0, "c"), "f"), 32);
  assert.equal(convertSpeed(null, "mi"), null);
  assert.equal(formatPercent(73, "tr"), "%73");
  assert.equal(formatDuration(33237.82, "tr"), "9 sa 14 dk");
  assert.equal(formatTemperature(-0.04, "tr", "c"), "0,0 °C", "-0,0 görünmez");
  const m = buildDayModel(normalizeArchiveResponse(fixture("bandirma-1986-02-06")), { dateIso: "1986-02-06", timeZone: "Europe/Istanbul", nowMs: NOW });
  const before = m.day.tMax;
  formatTemperature(m.day.tMax, "tr", "f");
  assert.equal(m.day.tMax, before);
  assert.equal(compassLabel(46, "tr"), "KD");
  assert.equal(compassLabel(46, "de"), "NO");
  assert.equal(compassLabel(359, "en"), "N");
});

/* -------------------------------------------------------- fragment state -- */

test("fragment: geçerli durum okunur", () => {
  const s = parseHashState("#v=1&lat=40.3522&lon=27.9767&name=Band%C4%B1rma&tz=Europe%2FIstanbul&src=manual&lang=de&theme=winter&scheme=light&tu=f&du=mi&from=test");
  assert.equal(s.accepted, true);
  assert.deepEqual(s.location, { lat: 40.3522, lon: 27.9767, name: "Bandırma", tz: "Europe/Istanbul", source: "manual" });
  assert.deepEqual(s.prefs, { language: "de", theme: "winter", scheme: "light", temperatureUnit: "f", distanceUnit: "mi" });
  assert.equal(s.from, "test");
  assert.deepEqual(s.rejected, []);
});

test("fragment: bozuk/uydurma alanlar yalnız kendini düşürür", () => {
  assert.equal(parseHashState("#lat=1&lon=2").accepted, false, "sürüm yok");
  assert.equal(parseHashState("#v=2&lat=1&lon=2").accepted, false);
  assert.equal(parseHashState("#v=1&lat=91&lon=0").location, null);
  assert.equal(parseHashState("#v=1&lat=0&lon=180.5").location, null);
  assert.equal(parseHashState("#v=1&lat=1e1&lon=2").location, null, "üstel gösterim yok");
  assert.equal(parseHashState("#v=1&lat=0x10&lon=2").location, null);
  assert.equal(parseHashState("#v=1&lat=40").location, null, "eksik boylam");
  assert.equal(parseHashState("#v=1&lat=40&lat=41&lon=2").location, null, "tekrarlanan anahtar");
  const s = parseHashState("#v=1&lat=40&lon=28&tz=..%2F..%2Fetc&lang=xx&theme=neon&scheme=pink&tu=k&du=ly&from=evil.example&date=1941-02-29");
  assert.ok(s.location);
  assert.equal(s.location.tz, null);
  assert.deepEqual(s.prefs, {});
  assert.equal(s.from, null);
  assert.equal(s.dateIso, null);
  assert.deepEqual(s.rejected.sort(), ["date", "du", "from", "lang", "scheme", "theme", "tu", "tz"].sort());
  assert.equal(parseHashState("#v=1&" + "x=".padEnd(2100, "a")).accepted, false, "uzun fragment");
  assert.equal(Object.hasOwn(APP_ORIGINS, "__proto__"), false);
  assert.equal(parseHashState("#v=1&from=__proto__").from, null);
  assert.equal(parseHashState("#v=1&from=constructor").from, null);
});

test("ad temizliği: kontrol ve bidi karakterleri silinir, HTML metin kalır, uzunluk sınırı", () => {
  assert.equal(sanitizeName("Paris‮sirap"), "Parissirap");
  assert.equal(sanitizeName("A\u0000B​C﻿"), "ABC");
  assert.equal(sanitizeName("<img src=x onerror=alert(1)>"), "<img src=x onerror=alert(1)>", "kaçış render'da textContent ile");
  assert.equal(sanitizeName("   "), null);
  assert.equal(sanitizeName(42), null);
  assert.equal(Array.from(sanitizeName("ğ".repeat(500))).length, MAX_NAME_LENGTH);
  const s = parseHashState("#v=1&lat=1&lon=2&name=%E2%80%AE");
  assert.equal(s.location.name, null);
  assert.ok(s.rejected.includes("name"));
});

test("paylaşım bağlantısı yalnız konum + tarih taşır ve geri okunur", () => {
  const hash = buildShareHash({ lat: 40.35222, lon: 27.97667, name: "Bandırma, Balıkesir", tz: "Europe/Istanbul" }, "1986-02-06");
  assert.ok(!/lang=|theme=|scheme=|tu=|du=/.test(hash));
  const back = parseHashState(hash);
  assert.equal(back.location.lat, 40.3522);
  assert.equal(back.location.name, "Bandırma, Balıkesir");
  assert.equal(back.dateIso, "1986-02-06");
});

test("konum önceliği: fragment > kayıt > yok", () => {
  const saved = { lat: 1, lon: 2, name: "Kayıt", tz: null, source: "manual" };
  assert.equal(chooseInitialLocation({ location: { lat: 3, lon: 4 } }, saved).origin, "hash");
  assert.equal(chooseInitialLocation({ location: null }, saved).origin, "saved");
  assert.equal(chooseInitialLocation({ location: null }, null).origin, "none");
  assert.equal(roundCoordinate(40.352219, "device"), 40.35);
  assert.equal(roundCoordinate(40.352219, "manual"), 40.3522);
});

test("depo güvenilmez girdidir; erişim hatası çökertmez", () => {
  const broken = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceeded"); } };
  assert.deepEqual(loadPrefs(broken), { theme: "auto", scheme: "dark", language: null, temperatureUnit: "c", distanceUnit: "km" });
  const store = new Map([["gecmis_last_location", '{"lat":"40","lon":28}']]);
  const fake = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(loadSavedLocation(fake), null, "string enlem reddedilir");
  store.set("gecmis_last_location", "{bozuk");
  assert.equal(loadSavedLocation(fake), null);
  store.set("gecmis_last_location", JSON.stringify({ lat: 40.35, lon: 27.98, name: "X‮", tz: "Bad/Zone", countryCode: "tr" }));
  assert.deepEqual(loadSavedLocation(fake), { lat: 40.35, lon: 27.98, name: "X", countryCode: null, tz: null, source: "manual" });
});

/* -------------------------------------------------------------- konum -- */

test("başlıkta ülke: TR'de yok, globalde arayüz dilinde (v10.8.70 kuralı)", () => {
  const tr = locationFromResult({ name: "Bandırma", admin1: "Balıkesir", countryCode: "TR", lat: 40.35222, lon: 27.97667, tz: "Europe/Istanbul" });
  assert.equal(displayNameFor(tr, "tr"), "Bandırma, Balıkesir");
  const tokyo = locationFromResult({ name: "Tokyo", admin1: "Tokyo", countryCode: "JP", lat: 35.6895, lon: 139.69171, tz: "Asia/Tokyo" });
  assert.equal(displayNameFor(tokyo, "tr"), "Tokyo, Japonya");
  assert.equal(displayNameFor(tokyo, "en"), "Tokyo, Japan");
  assert.equal(displayNameFor({ name: "Berlin, Almanya", countryCode: "DE" }, "tr"), "Berlin, Almanya", "ülke tekrar eklenmez");
  assert.deepEqual(describeResult({ name: "Bandırma", admin1: "Balıkesir", countryCode: "TR" }, "en"), { title: "Bandırma", detail: "Balıkesir, Türkiye".replace("Türkiye", new Intl.DisplayNames(["en-GB"], { type: "region" }).of("TR")) });
});

test("arama yanıtları doğrulanır; bozuk kayıt atlanır", () => {
  const list = normalizeGeocodingResults({ results: [
    { name: "Ok", latitude: 1, longitude: 2, country_code: "tr", timezone: "Europe/Istanbul" },
    { name: "Bad lat", latitude: 95, longitude: 2 },
    { name: "", latitude: 1, longitude: 2 },
    { name: "Str", latitude: "1", longitude: 2 }
  ] });
  assert.equal(list.length, 1);
  assert.equal(list[0].countryCode, "TR");
  assert.deepEqual(normalizeGeocodingResults({}), []);
  const nom = normalizeNominatimResults([{ lat: "40.3", lon: "28.0", name: "Marmarakoy", address: { province: "Balıkesir", country_code: "tr" } }, { lat: "x", lon: "1" }]);
  assert.equal(nom.length, 1);
  assert.equal(nom[0].tz, null);
});

/* ----------------------------------------------------------------- ağ -- */

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push(String(url));
    const next = responses.shift();
    if (typeof next === "function") return next(url, init);
    return { status: next.status, ok: next.status >= 200 && next.status < 300, text: async () => next.body };
  };
  impl.calls = calls;
  return impl;
}

test("ağ: 429 ayrı türdür ve yeniden denenmez", async () => {
  clearArchiveCache();
  const f = fakeFetch([{ status: 429, body: "{}" }]);
  await assert.rejects(fetchArchiveDay({ lat: 1, lon: 2, dateIso: "2000-01-01", todayUtcIso: TODAY, fetchImpl: f }), e => e.kind === "rate-limit" && e.status === 429);
  assert.equal(f.calls.length, 1);
});

test("ağ: 5xx bir kez yeniden denenir, sonra başarı", async () => {
  clearArchiveCache();
  const ok = JSON.stringify({ hourly: { time: ["2000-01-01T00:00"] } });
  const f = fakeFetch([{ status: 503, body: "" }, { status: 200, body: ok }]);
  const json = await fetchArchiveDay({ lat: 1, lon: 2, dateIso: "2000-01-01", todayUtcIso: TODAY, fetchImpl: f });
  assert.equal(json.hourly.time.length, 1);
  assert.equal(f.calls.length, 2);
});

test("ağ: 5xx iki kez → server hatası, durum kodu korunur", async () => {
  clearArchiveCache();
  const f = fakeFetch([{ status: 500, body: "" }, { status: 502, body: "" }]);
  await assert.rejects(fetchArchiveDay({ lat: 1, lon: 2, dateIso: "2001-01-01", todayUtcIso: TODAY, fetchImpl: f }), e => e.kind === "server" && e.status === 502);
});

test("ağ: 4xx client, bozuk JSON parse, aralık hatası ayrıştırılır", async () => {
  await assert.rejects(fetchJson("https://x", { fetchImpl: fakeFetch([{ status: 404, body: "nope" }]) }), e => e.kind === "client" && e.status === 404);
  await assert.rejects(fetchJson("https://x", { fetchImpl: fakeFetch([{ status: 200, body: "<html>" }]) }), e => e.kind === "parse");
  const reason = JSON.stringify({ error: true, reason: "Parameter 'start_date' is out of allowed range from 1940-01-01 to 2026-10-05" });
  await assert.rejects(fetchJson("https://x", { fetchImpl: fakeFetch([{ status: 400, body: reason }]) }),
    e => e.kind === "range" && e.range.min === "1940-01-01" && e.range.max === "2026-10-05");
});

test("ağ: aralık hatasında pencere daraltılıp bir kez yeniden istenir", async () => {
  clearArchiveCache();
  const reason = JSON.stringify({ error: true, reason: "Parameter 'end_date' is out of allowed range from 1940-01-01 to 2026-10-04" });
  const ok = JSON.stringify({ hourly: { time: ["2026-10-03T00:00"] } });
  const f = fakeFetch([{ status: 400, body: reason }, { status: 200, body: ok }]);
  await fetchArchiveDay({ lat: 1, lon: 2, dateIso: "2026-10-04", todayUtcIso: "2026-10-05", fetchImpl: f });
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[1], /end_date=2026-10-04/);
});

test("ağ: zaman aşımı ve dış iptal ayrı türlerdir", async () => {
  const never = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });
  await assert.rejects(fetchJson("https://x", { fetchImpl: never, timeoutMs: 30 }), e => e.kind === "timeout");
  const outer = new AbortController();
  const p = fetchJson("https://x", { fetchImpl: never, timeoutMs: 5000, signal: outer.signal });
  outer.abort();
  await assert.rejects(p, e => e.kind === "aborted");
  await assert.rejects(fetchJson("https://x", { fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), e => e.kind === "network");
});

test("istek penceresi ve URL: yalnız gereken değişkenler, GMT, best_match", () => {
  assert.deepEqual(archiveWindow("1940-01-01", TODAY), { start: "1940-01-01", end: "1940-01-02" });
  assert.deepEqual(archiveWindow("2026-10-04", TODAY), { start: "2026-10-03", end: "2026-10-05" });
  assert.deepEqual(archiveWindow("1986-02-06", TODAY), { start: "1986-02-05", end: "1986-02-07" });
  const url = buildArchiveUrl({ lat: 40.35222, lon: 27.97667, startIso: "1986-02-05", endIso: "1986-02-07" });
  assert.equal(url.origin + url.pathname, "https://archive-api.open-meteo.com/v1/archive");
  assert.equal(url.searchParams.get("timezone"), "GMT");
  assert.equal(url.searchParams.get("models"), "best_match");
  assert.equal(url.searchParams.get("latitude"), "40.3522");
  assert.ok(!url.searchParams.has("apikey"));
});

test("basınç binlik ayraçsız: 1013 hPa (TR/DE'de 1.013 ondalık sanılmasın)", async () => {
  const { formatPressure } = await import("../js/history-i18n.js");
  assert.equal(formatPressure(1013.4, "tr"), "1013 hPa");
  assert.equal(formatPressure(1013.4, "de"), "1013 hPa");
});

test("geçmiş → ana uygulama dönüş fragment'ı: elle konum + tercihler, from=gecmis", async () => {
  const { buildAppReturnHash, parseHashState } = await import("../js/history-state.js");
  const h = buildAppReturnHash(
    { lat: 40.3371, lon: 27.9519, name: "Örnekli", displayName: "Örnekli, Bandırma, Balıkesir", tz: "Europe/Istanbul", source: "manual" },
    { language: "de", theme: "winter", scheme: "light", temperatureUnit: "f", distanceUnit: "mi" }
  );
  const p = new URLSearchParams(h.slice(1));
  assert.equal(p.get("v"), "1");
  assert.equal(p.get("from"), "gecmis");
  assert.equal(p.get("lat"), "40.3371");
  assert.equal(p.get("lon"), "27.9519");
  assert.equal(p.get("name"), "Örnekli, Bandırma, Balıkesir");
  assert.equal(p.get("tz"), "Europe/Istanbul");
  assert.equal(p.get("src"), "manual");
  assert.deepEqual([p.get("lang"), p.get("theme"), p.get("scheme"), p.get("tu"), p.get("du")], ["de", "winter", "light", "f", "mi"]);
  // Geçmiş sitesinin kendi çözümleyicisi de aynı biçimi okuyabilir (simetri).
  assert.equal(parseHashState(h).location.name, "Örnekli, Bandırma, Balıkesir");
});

test("dönüş fragment'ı: cihaz konumu, bozuk ad/tz ve geçersiz tercihler taşınmaz", async () => {
  const { buildAppReturnHash } = await import("../js/history-state.js");
  const cihaz = new URLSearchParams(buildAppReturnHash({ lat: 40.35, lon: 27.97, name: "Konumum", source: "device" }, { language: "tr" }).slice(1));
  assert.equal(cihaz.has("lat"), false, "GPS konumu ana uygulamaya kesin konum gibi gitmez");
  assert.equal(cihaz.get("lang"), "tr");
  const bozuk = new URLSearchParams(buildAppReturnHash({ lat: 1, lon: 2, name: "‮\u0000", tz: "../etc", source: "manual" }, { language: "xx", theme: "neon", scheme: "pink", temperatureUnit: "k", distanceUnit: "ly" }).slice(1));
  assert.equal(bozuk.has("lat"), false, "adsız konum taşınmaz");
  for (const k of ["lang", "theme", "scheme", "tu", "du", "tz"]) assert.equal(bozuk.has(k), false, k);
  assert.equal(new URLSearchParams(buildAppReturnHash(null, {}).slice(1)).toString(), "v=1&from=gecmis");
});


/* v1.1.3 — yerel il adları: "Urfa" → ilk sonuç Şanlıurfa (Open-Meteo kısa adı bilmiyor). */
test("yerel il adı: Urfa/Antep/Maraş/Afyon resmi adla da sorulur, en iyi sonuç başa", async () => {
  const { searchGeocoding, sadeAd } = await import("../js/history-api.js");
  const istekler = [];
  const yanit = govde => ({ ok: true, status: 200, json: async () => govde, text: async () => JSON.stringify(govde) });
  const fetchImpl = async url => {
    const ad = new URL(String(url)).searchParams.get("name");
    istekler.push(ad);
    if (ad === "Urfa") return yanit({ results: [{ name: "Urfat", latitude: 39.6, longitude: 39.5, country_code: "TR", admin1: "Erzincan" }] });
    if (ad === "Şanlıurfa") return yanit({ results: [{ name: "Şanlıurfa", latitude: 37.167, longitude: 38.794, country_code: "TR", admin1: "Şanlıurfa" }] });
    if (ad === "Bandırma") return yanit({ results: [{ name: "Bandırma", latitude: 40.35, longitude: 27.97, country_code: "TR", admin1: "Balıkesir" }] });
    return yanit({});
  };
  const urfa = await searchGeocoding("Urfa", "tr", { fetchImpl });
  assert.deepEqual(urfa.map(r => r.name), ["Şanlıurfa", "Urfat"]);
  assert.deepEqual(istekler.sort(), ["Urfa", "Şanlıurfa"].sort());
  istekler.length = 0;
  const band = await searchGeocoding("Bandırma", "tr", { fetchImpl });
  assert.deepEqual(band.map(r => r.name), ["Bandırma"]);
  assert.deepEqual(istekler, ["Bandırma"], "eşleme dışı aramada tek istek");
  assert.equal(sadeAd(" MARAŞ "), "maras");
  assert.equal(sadeAd("Maras"), "maras");
  assert.equal(sadeAd("ANTEP"), "antep");
});

/* ------- v1.2.4 arama: ana sayfanın Ara sıralamasının BİREBİR kopyası (maintainer: "kopya çek, bozmadan") ------- */
// Girdi: 11.11.2026 gerçek Open-Meteo/Photon/Nominatim yanıtları (tests/fixtures/ana-arama-20261111.json); ağ yok.
const ARAMA = fixture("ana-arama-20261111");
const KOK = new URL("../../", import.meta.url).pathname;
const girdi = (dil, q) => ({
  omHam: [...new Set([dil, "en", "de", "tr"])].flatMap(l => ARAMA.om[`${l}|${q}`] || []),
  photon: photonNominatimBicimi(ARAMA.photon[q], sadeAd(q).split(/\s+/)[0])
});
const VAKALAR = [["tr", "marmarakoy"], ["tr", "marmarakoy bandırma"], ["tr", "yeniköy"], ["tr", "bandırma"], ["tr", "kadıköy"],
  ["ru", "бандырма"], ["ru", "bandırma"], ["en", "marmarakoy"], ["de", "marmarakoy"]];
test("kopya güncel: history-ana-arama.js = ana sayfa index.html'deki arama sıralaması", () => {
  const r = spawnSync(process.execPath, ["gecmis/scripts/ana-arama-kopyala.cjs", "--kontrol"], { cwd: KOK, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
test("aynı girdiyle ana sayfanın KENDİ kodu ile birebir aynı liste (9 gerçek vaka)", () => {
  const { motorYukle } = createRequire(import.meta.url)("../../tests/lib/arama-motoru.cjs");
  const api = motorYukle(KOK, "tr");
  const anahtar = l => l.map(r => `${Number(r.lat ?? r.latitude).toFixed(4)},${Number(r.lon ?? r.longitude).toFixed(4)}`).join(";");
  for (const [dil, q] of VAKALAR) {
    const { omHam, photon } = girdi(dil, q);
    const ph = api.detectProvinceHint(q), pq = api.removeProvinceFromQuery(q, ph);
    const ana = api.suppressShadowedAdministrativeCentroids(api.dedupeSearchResults(
      [...omHam.map(p => api.openMeteoPlaceToResult(p, q, ph)), ...photon.map(api.nominatimPlaceToResult)], pq)
      .filter(api.isAllowedSearchResult).map(i => api.scoreSearchResult(i, q, ph, pq))).sort((a, b) => b.score - a.score).slice(0, 12);
    const site = anaAramaSirala(q, { omHam, nominatimHam: photon });
    assert.ok(ana.length > 0, `${dil} ${q}: boş`);
    assert.equal(anahtar(site), anahtar(ana), `${dil} ${q}: ana sayfadan farklı`);
  }
});
test("maintainer vakaları: marmarakoy her dilde Bandırma önde; Rusça gürültü yok; Urfa → Şanlıurfa; Enter'da Nominatim", () => {
  for (const dil of ["tr", "en", "de", "ru"]) {
    const { omHam, photon } = girdi(dil, "marmarakoy");
    const r = anaAramaSirala("marmarakoy", { omHam: dil === "ru" ? [...(ARAMA.om["en|marmarakoy"] || [])] : omHam, nominatimHam: photon });
    assert.deepEqual([r[0].name, r[0].admin2], ["Marmarakoy", "Bandırma"], dil);
    assert.ok(!r.some(x => /Neighborhood|Tauchen/.test(`${x.name} ${x.admin2}`)), dil);
  }
  const sb = girdi("tr", "marmarakoy bandırma");
  const yazarken = anaAramaSirala("marmarakoy bandırma", { omHam: sb.omHam, nominatimHam: sb.photon });
  assert.equal(yazarken[0].name, "Marmarakoy");
  const ru = anaAramaSirala("бандырма", { omHam: girdi("ru", "бандырма").omHam, nominatimHam: girdi("ru", "бандырма").photon });
  assert.deepEqual(ru.map(x => x.name), ["Бандырма"]);
  const urfa = girdi("tr", "urfa");
  assert.equal(anaAramaSirala("urfa", { ...urfa, nominatimHam: urfa.photon, yerelResmi: ARAMA.om["tr|Şanlıurfa"][0] })[0].name, "Şanlıurfa");
  // Enter: gerçek Nominatim "Marmarakoy Mahallesi" eklenir, aynı yer tek kayıt kalır.
  const enter = anaAramaSirala("marmarakoy", { omHam: girdi("tr", "marmarakoy").omHam, nominatimHam: [...ARAMA.nominatim["tr|marmarakoy"], ...girdi("tr", "marmarakoy").photon] });
  assert.equal(enter.filter(x => /^Marmarakoy/.test(x.name)).length, 1);
  // Ana sayfanın etiketi gibi: "Marmarakoy, Bandırma, Balıkesir" (Nominatim adı "Marmarakoy Mahallesi" olsa da).
  assert.deepEqual([enter[0].name, enter[0].admin2, enter[0].admin1], ["Marmarakoy", "Bandırma", "Balıkesir"]);
});
test("v1.2.6 İçerenköy: Open-Meteo ASCII kaydı Türkçe harfli yazımla görünür, nokta aynı (ana sayfa v10.9.26)", () => {
  // Girdi: 12.11.2026 gerçek yanıtlar (tests/fixtures/icerenkoy-20261112.json); ağ yok. GeoNames 11524791 adı
  // language=tr ile bile "Icerenkoy"; Photon/Nominatim "İçerenköy". Yazarken (Photon) ve Enter (+Nominatim) aynı sonuç.
  const I = fixture("icerenkoy-20261112");
  const photon = photonNominatimBicimi(I.photon, sadeAd("İçerenköy").split(/\s+/)[0]);
  // Photon/Nominatim yoksa: ASCII yazınca sağlayıcının yazımı kalır (uydurulmaz); Türkçe harfle yazınca yazılan biçim (v1.2.7).
  assert.equal(anaAramaSirala("icerenkoy", { omHam: I.om })[0].name, "Icerenkoy");
  for (const q of ["İçerenköy", "içerenköy", "İÇERENKÖY"]) assert.equal(anaAramaSirala(q, { omHam: I.om })[0].name, "İçerenköy", q);
  assert.equal(anaAramaSirala("içerenk", { omHam: I.om })[0].name, "Icerenkoy"); // yarım ad değiştirmez
  for (const nominatimHam of [photon, [...I.nominatim, ...photon], I.nominatim]) {
    const r = anaAramaSirala("İçerenköy", { omHam: I.om, nominatimHam });
    assert.deepEqual([r[0].name, r[0].admin2, r[0].admin1, r[0].lat, r[0].lon, r[0].source],
      ["İçerenköy", "Ataşehir", "İstanbul", 40.97483, 29.10909, "openmeteo"]);
    assert.equal(r.filter(x => /çerenk|cerenk/i.test(x.name)).length, 1);
  }
});
test("v1.2.7 Photon yavaşken liste beklemez: en çok 2,5 sn; zaman aşımı/ağ hatasından sonra 60 sn sorulmaz", async () => {
  // 12.11.2026 ölçüm: Photon 29–35 sn, Open-Meteo 0,02 sn; liste ikisini birlikte beklediği için her harfte 8 sn duruyordu.
  assert.equal(PHOTON_BEKLEME_MS, 2500);
  assert.equal(PHOTON_ARA_MS, 60000);
  const never = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });
  await assert.rejects(photonHam("örnekli", { fetchImpl: never, timeoutMs: 30 }), e => e.kind === "timeout");
  let saat = 1000, cagri = 0;
  const sira = [];
  const sor = photonKorumali(async () => { cagri++; const y = sira.shift(); if (y instanceof Error) throw y; return y; },
    { araMs: 60000, simdi: () => saat });
  sira.push(new HistoryApiError("timeout"));
  await assert.rejects(sor("örnekli"), e => e.kind === "timeout");
  saat += 59999;
  assert.equal(await sor("örnekli"), null);          // kapalıyken Photon'a hiç gidilmez
  assert.equal(cagri, 1);
  saat += 1;
  sira.push({ features: [] });
  assert.deepEqual(await sor("ankara"), { features: [] }); // süre dolunca yeniden sorulur
  assert.equal(cagri, 2);
  sira.push(new HistoryApiError("aborted"), { features: [] });
  await assert.rejects(sor("a"), e => e.kind === "aborted");
  await sor("an");                                   // yeni harfle iptal devreyi kapatmaz
  assert.equal(cagri, 4);
  sira.push(new HistoryApiError("rate-limit"), { features: [] });
  await assert.rejects(sor("ank"), e => e.kind === "rate-limit");
  await sor("anka");                                 // yalnız zaman aşımı / ağ hatası kapatır
  assert.equal(cagri, 6);
  sira.push(new HistoryApiError("network"));
  await assert.rejects(sor("ankar"), e => e.kind === "network");
  assert.equal(await sor("ankara"), null);
  assert.equal(cagri, 7);
});
test("v1.2.8 Photon kapatma durumunu yalnız en son istek değiştirir (Codex: eski yanıt yarışı)", async () => {
  let saat = 1000, cagri = 0;
  const bekleyen = [];
  const sor = photonKorumali(() => { cagri++; return new Promise((coz, red) => bekleyen.push({ coz, red })); }, { araMs: 60000, simdi: () => saat });
  // Eski istek sonra başarılı olur, yeni istek önce zaman aşımına düşer: kapatma silinmemeli.
  const eski = sor("a"), yeni = sor("an");
  bekleyen[1].red(new HistoryApiError("timeout"));
  await assert.rejects(yeni, e => e.kind === "timeout");
  bekleyen[0].coz({ features: [] });
  await eski;
  const ucuncu = sor("ank");
  assert.equal(cagri, 2, "kapalıyken Photon çağrılmamalı");   // çağrı eşzamanlı sayılır; eski kodda burada kırmızı yanar, asılı kalmaz
  assert.equal(await ucuncu, null);
  // Yeni istek başarılı, eski istek sonra ağ hatası verir: kapatma başlamamalı.
  saat += 60000;
  const eski2 = sor("x"), yeni2 = sor("xy");
  bekleyen[3].coz({ features: [] });
  await yeni2;
  bekleyen[2].red(new HistoryApiError("network"));
  await assert.rejects(eski2, e => e.kind === "network");
  const sonraki = sor("xyz");
  assert.equal(cagri, 5);
  bekleyen[4].coz({ features: [] });
  await sonraki;
});
test("v1.2.7 yazılan Türkçe yazım: yalnız işaret eklenir; I/İ tek başına, harf farkı, yarım ad, ASCII yazım değiştirmez", () => {
  const r = name => ({ name, admin1: "X", lat: 1, lon: 2 });
  assert.equal(yazilanYazimiUygula(r("Icerenkoy"), "içerenköy").name, "İçerenköy");
  assert.equal(yazilanYazimiUygula(r("Icerenkoy"), "içerenköy ataşehir").name, "İçerenköy");
  assert.equal(yazilanYazimiUygula(r("Isparta"), "İsparta").name, "Isparta");      // yalnız İ: kanıt sayılmaz
  assert.equal(yazilanYazimiUygula(r("Isparta"), "ısparta").name, "Isparta");
  assert.equal(yazilanYazimiUygula(r("Bandırma"), "bandirma").name, "Bandırma");   // işaret asla silinmez
  assert.equal(yazilanYazimiUygula(r("Bandırma"), "bändırma").name, "Bandırma");   // Türkçe olmayan işaret eklenmez
  assert.equal(yazilanYazimiUygula(r("Icerenkoy"), "işerenköy").name, "Icerenkoy"); // c ≠ ş: harf farkı
  assert.equal(yazilanYazimiUygula(r("Icerenkoy"), "içerenköyler").name, "Icerenkoy");
  assert.equal(yazilanYazimiUygula(r("Örnekli"), "örnekli").name, "Örnekli");
  // v1.2.8 (Codex): büyük harf + düz I, "ı" üretmez; ASCII kayıtta işaretler yine eklenir.
  assert.equal(yazilanYazimiUygula(r("Ornekli"), "ÖRNEKLI").name, "Örnekli");
  assert.equal(yazilanYazimiUygula(r("Örnekli"), "ÖRNEKLI").name, "Örnekli");
  assert.equal(yazilanYazimiUygula(r("Sisli"), "ŞIŞLI").name, "Şişli");
  const once = r("Icerenkoy");
  const sonra = yazilanYazimiUygula(once, "içerenköy");
  assert.notEqual(sonra, once);
  assert.deepEqual([once.name, sonra.admin1, sonra.lat, sonra.lon], ["Icerenkoy", "X", 1, 2]);
});
test("Photon → Nominatim biçimi: yalnız yerleşim, yazılan kelimeyle başlayan; dil her zaman default", async () => {
  const p = photonNominatimBicimi({ features: [
    { geometry: { coordinates: [27.974, 40.352] }, properties: { osm_key: "place", osm_value: "suburb", name: "Marmarakoy", city: "Bandırma", state: "Balıkesir", country: "Türkiye", countrycode: "TR" } },
    { geometry: { coordinates: [27.97, 40.35] }, properties: { osm_key: "highway", osm_value: "pedestrian", name: "Marmarakoy Caddesi" } },
    { geometry: { coordinates: [47.9, 56.6] }, properties: { osm_key: "place", osm_value: "village", name: "Балдырка" } },
    { geometry: { coordinates: ["x", 1] }, properties: { osm_key: "place", osm_value: "village", name: "Marmarakoyköy" } }
  ] }, "marmarakoy");
  assert.deepEqual(p.map(x => [x.name, x.type, x.lat, x.address.suburb, x.address.city, x.address.country_code]), [["Marmarakoy", "suburb", "40.352", "Marmarakoy", "Bandırma", "tr"]]);
  assert.deepEqual(photonNominatimBicimi(null, "x"), []);
  const urls = [];
  const fetchImpl = async url => { urls.push(String(url)); return new Response("{\"features\":[]}", { status: 200, headers: { "content-type": "application/json" } }); };
  await photonHam("marmarakoy", { fetchImpl });
  const u = new URL(urls[0]);
  assert.ok(urls[0].startsWith(PHOTON_URL));
  assert.deepEqual([u.searchParams.get("q"), u.searchParams.get("lang"), u.searchParams.get("limit")], ["marmarakoy", "default", "10"]);
});
test("kaynak kodu kilidi: yazarken Open-Meteo (çok dil) + Photon; Nominatim yalnız Enter'da ve önbellekli", () => {
  const kod = readFileSync(new URL("../js/history-location.js", import.meta.url), "utf8");
  const run = kod.slice(kod.indexOf("async function run("), kod.indexOf('input.addEventListener("input"'));
  // v1.2.7: Photon korumalı yardımcıdan (en çok PHOTON_BEKLEME_MS, zaman aşımından sonra PHOTON_ARA_MS sorulmaz).
  assert.ok(run.includes("geocodingHam(omSorgu, d") && run.includes("photonSor(query, signal)"));
  assert.match(kod, /const photonSor = photonKorumali\(\(query, signal\) => photonHam\(query, \{ signal, fetchImpl, timeoutMs: PHOTON_BEKLEME_MS \}\)\);/);
  assert.equal((kod.match(/photonHam\(/g) || []).length, 1, "Photon yalnız korumalı yardımcıdan");
  assert.match(run, /\.\.\.\(explicit \? \[nominatimOnbellekli\(query, lang, signal\)\] : \[\]\)/, "Nominatim yalnız açık aramada");
  assert.equal((kod.match(/nominatimHam\(/g) || []).length, 1, "Nominatim yalnız önbellekli yardımcıdan");
  assert.match(run, /anaAramaSirala\(query,/);
});
