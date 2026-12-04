'use strict';
/*
 * v10.9.50 — GÜNLÜK ÖZET SADELEŞTİRME SÖZLEŞMESİ (KIYAFETSİZ, YR TARZI, 4 DİL)
 *
 * Doğrular:
 *   1) Kıyafet / aksesuar tavsiyeleri (mont, kazak, ince üstlük, bere, eldiven,
 *      bot, şemsiye, yağmurluk, güneş kremi, şapka, güneş gözlüğü) günlük özette
 *      (#aiWeatherSummary) HİÇ yer almaz (4 dilde).
 *   2) Ayrıntılı Giyim Tavsiyesi kartları (#clothingContent / clothingAdvice)
 *      aynen korunur.
 *   3) Önemli saatlik/dönemsel olaylar (yağış/kar saat aralıkları, kuvvetli
 *      rüzgâr, yüksek UV >= 6, yarın ani dondurucu soğuma) ve TÜM ciddi uyarılar
 *      (fırtına, sel, dolu/gök gürültüsü, aşırı sıcak/soğuk, GDACS, yoğun sis)
 *      4 dilde eksiksiz ve kısa biçimde korunur.
 *   4) EN/DE/RU çıktılarında Türkçe karakter sızıntısı ve dilbilgisi bozukluğu yoktur.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/giyim-fikstur.cjs');

const root = process.env.GH_TEST_ROOT || path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const langs = ['tr', 'en', 'de', 'ru'];

let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed += 1;
}

const CLOTHING_BANNED = /kalın mont|mont ve kazak|ince üstlük|bere ve eldiven|su geçirmez mont|şemsiye|yağmurluk|güneş kremi|güneş gözlüğü|\bşapka\b|heavy coat|coat and sweater|light layer|hat and gloves|waterproof coat|\bumbrella\b|\braincoat\b|\bsunscreen\b|\bsunglasses\b|\ba hat\b|dicke Jacke|Jacke und Pullover|leichte zusätzliche Schicht|Mütze und Handschuhe|wasserdichte Jacke|Regenschirm|Regenjacke|Sonnenschutz|Sonnenbrille|\bHut\b|тёплая куртка|куртка и свитер|лёгкий слой|шапка и перчатки|непромокаемая куртка|\bзонт\b|дождевик|солнцезащитн|головной убор/i;
const TR_LEAK = /[ıİşŞğĞçÇ]/u;
const EN_IN_RU = /\b(today|tomorrow|rain|wind|morning|evening|night|snow|storm|fog|strong|light|possible|expected)\b/i;

function makeFixture(rule, now = '2026-11-28T21:16:00', startDayKey = '2026-11-27') {
  return L.buildGlobalWeatherFixture({
    lat: 40.3537,
    lon: 27.9763,
    tz: 'Europe/Istanbul',
    startDayKey,
    days: 5,
    nowLocalIso: now,
    hourlyRule: x => ({ temp: 13, feels: 12, precip: 0, prob: 0, uv: 0, gust: 18, cloud: 60, code: 3, ...rule(x) })
  });
}

function runSummary(fx, lang = 'tr', extraShared = {}) {
  const api = L.loadContext(html, fx.nowIsoUtc, fx.data.timezone, { loadAllI18n: true });
  api.activeLanguage = lang;
  api.activeLocale = { tr: 'tr-TR', en: 'en-GB', de: 'de-DE', ru: 'ru-RU' }[lang];
  const shared = { ...L.makeSharedContext(api, fx.data), ...extraShared };
  const segments = api.todayClothingSegments(fx.data, {}, {});
  api.renderAiSummary(fx.data, {}, {}, shared);
  const fullText = L.summaryTextOf(api);
  const body = fullText.replace(/^(Hava Durumu Günlük Özeti|Daily weather summary|Tägliche Wetterzusammenfassung|Сводка погоды на день|Ежедневная сводка погоды)\s*/i, '').trim();
  return { api, shared, segments, fullText, body };
}

// 0) Markup contract: #aiWeatherSummary has data-gh-ceviri-hazir
ok(/id="aiWeatherSummary"[^>]*data-gh-ceviri-hazir/.test(html), '#aiWeatherSummary carries data-gh-ceviri-hazir');

// 1) Bandirma 28.11.2026 21:16 storm + two rain windows + cold drop (from user screenshot)
const bandirmaFx = makeFixture(({ dayKey, hour }) => {
  if (dayKey === '2026-11-28') {
    return {
      temp: hour >= 12 && hour <= 15 ? 15 : 11,
      feels: hour >= 12 && hour <= 15 ? 15 : (hour >= 21 ? 8 : 10),
      gust: hour >= 21 ? 62 : 25
    };
  }
  if (dayKey === '2026-11-29') {
    if (hour <= 7) return { temp: 8, feels: 6, gust: 62 };
    if (hour === 9) return { temp: 7, feels: 4, gust: 78 }; // strong storm hazard (tomorrow morning, after 08:06 sunrise)
    if (hour >= 10 && hour <= 12) return { temp: 8, feels: 4, precip: 0.3, prob: 45, code: 61, vote: 65, gust: 40 };
    return { temp: 5, feels: 2, gust: 35 };
  }
  if (dayKey === '2026-11-30' && hour >= 1 && hour <= 8) {
    return { temp: 5, feels: 2, precip: 2.2, prob: 85, code: 63, vote: 95, gust: 38 };
  }
  return { temp: 7, feels: 4 };
}, '2026-11-28T21:16:00', '2026-11-27');

const samples = {};
for (const lang of langs) {
  const r = runSummary(bandirmaFx, lang);
  samples[lang] = r.body;
  ok(!CLOTHING_BANNED.test(r.body), `Bandirma [${lang}] no clothing/umbrella words: ${r.body}`);
  ok(r.body.includes('10:00–12:00'), `Bandirma [${lang}] keeps first rain window 10:00–12:00: ${r.body}`);
  ok(r.body.includes('01:00–08:00'), `Bandirma [${lang}] keeps second rain window 01:00–08:00: ${r.body}`);
  ok(/fırtına|storm|Sturm|шторм/i.test(r.body), `Bandirma [${lang}] keeps serious storm warning: ${r.body}`);
  ok(/rüzgâr|wind|Wind|ветер/i.test(r.body), `Bandirma [${lang}] keeps strong wind event: ${r.body}`);
  ok(r.body.length < 280, `Bandirma [${lang}] compact length (${r.body.length} < 280): ${r.body}`);
  // Strict forward chronology: tonight wind -> tomorrow morning storm (09:00) -> 10:00-12:00 rain -> 01:00-08:00 rain
  const idxWind = r.body.search(/rüzgâr|wind|Wind|ветер/i);
  const idxStorm = r.body.search(/fırtına|storm|Sturm|шторм/i);
  const idxRain1 = r.body.indexOf('10:00–12:00');
  const idxRain2 = r.body.indexOf('01:00–08:00');
  ok(idxWind >= 0 && idxStorm > idxWind && idxRain1 > idxStorm && idxRain2 > idxRain1,
    `Bandirma [${lang}] strict forward chronology (wind=${idxWind} < storm=${idxStorm} < rain1=${idxRain1} < rain2=${idxRain2}): ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `Bandirma [${lang}] no Turkish leak: ${r.body}`);
  if (lang === 'ru') ok(!EN_IN_RU.test(r.body), `Bandirma [ru] no English leak: ${r.body}`);
  if (lang === 'de') ok(!/\sEs besteht\b/.test(r.body), `Bandirma [de] clean V2 grammar (no mid-sentence "Es besteht"): ${r.body}`);
  // Dedicated clothing cards remain untouched
  const coldSeg = r.segments.find(s => s.avgFeels < 5);
  ok(coldSeg && r.api.clothingAdvice(coldSeg, r.shared).upper.includes('mont'), `Bandirma [${lang}] clothing card still recommends coat`);
}

// 2) Calm dry day: short 1-sentence Yr style across all 4 languages
const dryFx = makeFixture(() => ({ temp: 19, feels: 19, uv: 2, gust: 10 }), '2026-11-28T10:00:00');
for (const lang of langs) {
  const r = runSummary(dryFx, lang);
  ok(!CLOTHING_BANNED.test(r.body), `Dry [${lang}] no clothing words: ${r.body}`);
  ok(r.body.length <= 60, `Dry [${lang}] ultra-short (${r.body.length} <= 60): ${r.body}`);
  ok(/yağış beklenmiyor|staying dry|bleibt trocken|без осадков/i.test(r.body), `Dry [${lang}] dry confirmation: ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `Dry [${lang}] no Turkish leak: ${r.body}`);
}

// 3) Same-period Rain + Wind merges cleanly with single hour range
const rainWindFx = makeFixture(({ dayKey, hour }) => {
  if (dayKey === '2026-11-28' && hour >= 20 && hour <= 23) {
    return { temp: 10, feels: 7, precip: 2.0, prob: 90, code: 63, vote: 95, gust: 58 };
  }
  return { temp: 12, feels: 10, gust: 15 };
}, '2026-11-28T12:00:00');
for (const lang of langs) {
  const r = runSummary(rainWindFx, lang);
  ok(!CLOTHING_BANNED.test(r.body), `Rain+Wind [${lang}] no clothing: ${r.body}`);
  ok(r.body.includes('20:00–23:00'), `Rain+Wind [${lang}] hour window: ${r.body}`);
  ok(/yağmur.*rüzgâr|rüzgâr.*yağmur|rain.*wind|wind.*rain|Regen.*Wind|Wind.*Regen|дождь.*ветер|ветер.*дождь/i.test(r.body), `Rain+Wind [${lang}] merged: ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `Rain+Wind [${lang}] no TR leak: ${r.body}`);
}

// 4) Snow day: says snow, NOT rain, and zero clothing words (no waterproof coat/boots)
const snowFx = makeFixture(({ dayKey, hour }) => {
  if (dayKey === '2026-11-28' && hour >= 12 && hour <= 15) {
    return { temp: -2, feels: -7, precip: 2.0, prob: 90, code: 73, vote: 95, cloud: 100 };
  }
  return { temp: -3, feels: -8, cloud: 80 };
}, '2026-11-28T09:00:00');
for (const lang of langs) {
  const r = runSummary(snowFx, lang);
  ok(!CLOTHING_BANNED.test(r.body), `Snow [${lang}] no clothing: ${r.body}`);
  ok(/kar|snow|Schnee|снег/i.test(r.body), `Snow [${lang}] mentions snow: ${r.body}`);
  ok(!/(?:belirgin|hafif)\s+yağmur|significant rain|light rain|deutlicher Regen|leichter Regen|заметный дождь|небольшой дождь/i.test(r.body), `Snow [${lang}] does not say rain in narrative: ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `Snow [${lang}] no TR leak: ${r.body}`);
}

// 5) High UV (>= 6) included meteorologically WITHOUT sunscreen/hat/glasses; Moderate UV (4) omitted
const highUvFx = makeFixture(({ hour }) => ({
  temp: 29, feels: 30, cloud: 5, code: 0, uv: (hour >= 11 && hour <= 14) ? 8 : 0
}), '2026-06-21T09:00:00', '2026-06-20');
const modUvFx = makeFixture(({ hour }) => ({
  temp: 22, feels: 22, cloud: 5, code: 0, uv: (hour >= 11 && hour <= 14) ? 4 : 0
}), '2026-06-21T09:00:00', '2026-06-20');
for (const lang of langs) {
  const rHigh = runSummary(highUvFx, lang);
  ok(!CLOTHING_BANNED.test(rHigh.body), `HighUV [${lang}] no sunscreen/hat/glasses: ${rHigh.body}`);
  ok(/UV|УФ/.test(rHigh.body), `HighUV [${lang}] keeps high UV signal: ${rHigh.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(rHigh.body), `HighUV [${lang}] no TR leak: ${rHigh.body}`);
  const rMod = runSummary(modUvFx, lang);
  ok(!/UV|УФ/.test(rMod.body), `ModUV [${lang}] omits moderate UV clutter: ${rMod.body}`);
}

// 6) Sudden sub-zero freeze tomorrow (today mild 16C, tomorrow morning -8C)
const freezeDropFx = makeFixture(({ dayKey, hour }) => {
  if (dayKey === '2026-11-29' && hour >= 8 && hour <= 11) return { temp: -5, feels: -8 };
  return { temp: 16, feels: 16 };
}, '2026-11-28T10:00:00');
for (const lang of langs) {
  const r = runSummary(freezeDropFx, lang);
  ok(!CLOTHING_BANNED.test(r.body), `FreezeDrop [${lang}] no clothing: ${r.body}`);
  ok(/dondurucu|freezing|eisig|мороз/i.test(r.body), `FreezeDrop [${lang}] warns about tomorrow freeze: ${r.body}`);
  ok(/yarın|tomorrow|morgen|завтра/i.test(r.body), `FreezeDrop [${lang}] says tomorrow: ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `FreezeDrop [${lang}] no TR leak: ${r.body}`);
}

// 7) Pre-dawn continuation (04:49) + critical storm hazard
const dawnFx = makeFixture(({ dayKey, hour }) => {
  if (dayKey === '2026-11-28' && hour === 5) return { temp: 10, feels: 8, precip: 3, prob: 95, code: 63, vote: 95, gust: 95 };
  return { temp: 14, feels: 13 };
}, '2026-11-28T04:49:00');
const dawnExpected = { tr: 'gecenin devamında', en: 'during the rest of the night', de: 'im weiteren Verlauf der Nacht', ru: 'в оставшуюся часть ночи' };
for (const lang of langs) {
  const r = runSummary(dawnFx, lang);
  ok(r.body.toLowerCase().includes(dawnExpected[lang].toLowerCase()), `Dawn [${lang}] continuation label: ${r.body}`);
  ok(/fırtına|storm|Sturm|шторм/i.test(r.body), `Dawn [${lang}] keeps critical storm hazard: ${r.body}`);
  ok(!CLOTHING_BANNED.test(r.body), `Dawn [${lang}] no clothing: ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `Dawn [${lang}] no TR leak: ${r.body}`);
}

// 8) Early-night critical icing hazard must appear BEFORE tomorrow rain/snow (Oslo-style chronology)
const osloChronFx = makeFixture(({ dayKey, hour }) => {
  if (dayKey === '2026-11-28' && hour >= 22) return { temp: -1, feels: -5, precip: 1.5, prob: 80, code: 66, vote: 80 };
  if (dayKey === '2026-11-29' && hour === 13) return { temp: 1, feels: -2, precip: 0.3, prob: 45, code: 61, vote: 60 };
  if (dayKey === '2026-11-29' && hour >= 16 && hour <= 20) return { temp: -2, feels: -6, precip: 2.0, prob: 90, code: 73, vote: 95 };
  return { temp: -1, feels: -4 };
}, '2026-11-28T20:00:00', '2026-11-27');
for (const lang of langs) {
  const r = runSummary(osloChronFx, lang);
  const idxIce = r.body.search(/buzlanma|icing|Glätte|гололёд/i);
  const idxMid = r.body.indexOf('13:00');
  const idxSnow = r.body.indexOf('16:00–20:00');
  ok(idxIce >= 0 && idxMid > idxIce && idxSnow > idxMid,
    `OsloChron [${lang}] icing(${idxIce}) < 13:00(${idxMid}) < 16:00-20:00(${idxSnow}): ${r.body}`);
  ok(!CLOTHING_BANNED.test(r.body), `OsloChron [${lang}] no clothing: ${r.body}`);
  if (lang !== 'tr') ok(!TR_LEAK.test(r.body), `OsloChron [${lang}] no TR leak: ${r.body}`);
}

console.log('SAMPLES (Bandirma 28.11.2026 21:16):');
for (const lang of langs) console.log(`  [${lang.toUpperCase()}] (${samples[lang].length} chars) ${samples[lang]}`);
console.log(`gunluk-ozet-sade-v10.9.50: PASS (${passed} checks)`);
