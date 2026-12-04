// Shared deterministic weather inputs; expectations live in the tests.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadWeather } = require('./meteoroloji-kosum.cjs');
const { extractFunction } = require('./source-functions.cjs');
const root = path.resolve(__dirname, '../..');
const i18nRu = fs.readFileSync(path.join(root, 'i18n-ru.js'), 'utf8');
const SunCalc = require(path.join(root, 'suncalc.js'));
function zonedDateParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const m = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return {
    dayKey: `${m.year}-${m.month}-${m.day}`,
    hour: Number(m.hour),
    minute: Number(m.minute),
    hm: `${m.hour}:${m.minute}`
  };
}

function zonedLocalToMs(localIso, timeZone) {
  const [datePart, timePart = '00:00:00'] = String(localIso).split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm, ss = 0] = timePart.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  for (let i = 0; i < 4; i += 1) {
    const p = zonedDateParts(new Date(guess), timeZone);
    const [py, pm, pd] = p.dayKey.split('-').map(Number);
    const gotUtc = Date.UTC(py, pm - 1, pd, p.hour, p.minute, 0);
    const wantUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
    const diff = wantUtc - gotUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

function addDaysCal(dayKey, delta) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function buildGlobalWeatherFixture({
  lat,
  lon,
  tz,
  startDayKey,
  days = 5,
  nowLocalIso,
  forcePolar = null,
  hourlyRule = () => ({})
}) {
  const dailyTime = [];
  const dailySunrise = [];
  const dailySunset = [];
  const dailyWeatherCode = [];
  const dailyTempMax = [];
  const dailyTempMin = [];
  const dailyPrecipSum = [];

  const hourlyTime = [];
  const hourlyTemp = [];
  const hourlyFeels = [];
  const hourlyCode = [];
  const hourlyPrecip = [];
  const hourlyPrecipKnown = [];
  const hourlyProb = [];
  const hourlyHumidity = [];
  const hourlyUv = [];
  const hourlyCloud = [];
  const hourlyCloudLow = [];
  const hourlyCloudMid = [];
  const hourlyCloudHigh = [];
  const hourlyWind = [];
  const hourlyWindDir = [];
  const hourlyGust = [];
  const hourlyIsDay = [];
  const hourlyVote = [];

  for (let d = 0; d < days; d += 1) {
    const dk = addDaysCal(startDayKey, d);
    const noonMs = zonedLocalToMs(`${dk}T12:00:00`, tz);
    const noonDate = new Date(noonMs);
    const pos = SunCalc.getPosition(noonDate, lat, lon);
    const findSunrise = () => {
      for (const k of [0, 1, -1]) {
        const dt = SunCalc.getTimes(new Date(noonMs + k * 86400000), lat, lon)?.sunrise;
        if (dt instanceof Date && !Number.isNaN(dt.getTime()) && zonedDateParts(dt, tz).dayKey === dk) {
          return dt;
        }
      }
      return null;
    };
    const srDay = findSunrise();
    const findSunset = () => {
      if (srDay) {
        const adaylar = [-1, 0, 1]
          .map(k => SunCalc.getTimes(new Date(noonMs + k * 86400000), lat, lon)?.sunset)
          .filter(dt => dt instanceof Date && !Number.isNaN(dt.getTime()) && dt > srDay && (dt.getTime() - srDay.getTime()) < 24 * 3600000)
          .sort((a, b) => a - b);
        if (adaylar.length) return adaylar[0];
      }
      for (const k of [0, 1, -1]) {
        const dt = SunCalc.getTimes(new Date(noonMs + k * 86400000), lat, lon)?.sunset;
        if (dt instanceof Date && !Number.isNaN(dt.getTime()) && zonedDateParts(dt, tz).dayKey === dk) {
          return dt;
        }
      }
      return null;
    };
    let sr = forcePolar ? null : srDay;
    let ss = forcePolar ? null : findSunset();

    if (!sr || !ss || ss <= sr) {
      const startMs = zonedLocalToMs(`${dk}T00:00:00`, tz);
      const endMs = zonedLocalToMs(`${addDaysCal(dk, 1)}T00:00:00`, tz);
      const isPolarDay = forcePolar === 'day' || (!forcePolar && pos.altitude >= 0);
      if (isPolarDay) {
        sr = new Date(startMs);
        ss = new Date(endMs - 1000);
      } else {
        sr = new Date(endMs - 1000);
        ss = new Date(endMs - 1000);
      }
    }

    const fmtLocalIso = dt => {
      const p = zonedDateParts(dt, tz);
      return `${p.dayKey}T${p.hm}`;
    };

    dailyTime.push(dk);
    dailySunrise.push(fmtLocalIso(sr));
    dailySunset.push(fmtLocalIso(ss));
    dailyWeatherCode.push(3);
    dailyTempMax.push(18);
    dailyTempMin.push(9);
    dailyPrecipSum.push(0);
  }

  const windowStartMs = zonedLocalToMs(`${startDayKey}T00:00:00`, tz);
  const windowEndMs = zonedLocalToMs(`${addDaysCal(startDayKey, days)}T00:00:00`, tz);

  for (let ms = windowStartMs; ms < windowEndMs; ms += 3600000) {
    const dt = new Date(ms);
    const p = zonedDateParts(dt, tz);
    const dk = p.dayKey;
    const di = dailyTime.indexOf(dk);
    const srMs = di >= 0 ? zonedLocalToMs(`${dailySunrise[di]}:00`, tz) : null;
    const ssMs = di >= 0 ? zonedLocalToMs(`${dailySunset[di]}:00`, tz) : null;
    const isDay = srMs !== null && ssMs !== null
      ? (ssMs - srMs > 82800000 ? 1 : (ssMs - srMs < 120000 ? 0 : (ms >= srMs && ms < ssMs ? 1 : 0)))
      : 0;

    const base = {
      temp: p.hour >= 10 && p.hour <= 16 ? 18 : 13,
      feels: p.hour >= 10 && p.hour <= 16 ? 17.5 : 13.0,
      code: 2,
      precip: 0,
      prob: 5,
      humidity: 68,
      uv: isDay ? 2 : 0,
      cloud: 45,
      wind: 14,
      gust: 24,
      vote: 0
    };
    const patch = hourlyRule({ dayKey: dk, hour: p.hour, minute: p.minute, dt, ms, tz }) || {};
    const v = { ...base, ...patch };

    hourlyTime.push(`${p.dayKey}T${String(p.hour).padStart(2, '0')}:00`);
    hourlyTemp.push(v.temp);
    hourlyFeels.push(v.feels);
    hourlyCode.push(v.code);
    hourlyPrecip.push(v.precip);
    hourlyPrecipKnown.push(true);
    hourlyProb.push(v.prob);
    hourlyHumidity.push(v.humidity);
    hourlyUv.push(v.uv);
    hourlyCloud.push(v.cloud);
    hourlyCloudLow.push(Math.round(v.cloud * 0.5));
    hourlyCloudMid.push(Math.round(v.cloud * 0.4));
    hourlyCloudHigh.push(Math.round(v.cloud * 0.3));
    hourlyWind.push(v.wind);
    hourlyWindDir.push(210);
    hourlyGust.push(v.gust);
    hourlyIsDay.push(isDay);
    hourlyVote.push(v.vote);
  }

  const nowIsoUtc = new Date(zonedLocalToMs(nowLocalIso, tz)).toISOString();
  const data = {
    latitude: lat,
    longitude: lon,
    timezone: tz,
    utc_offset_seconds: 0,
    current: {
      time: hourlyTime[0],
      temperature_2m: 15,
      apparent_temperature: 14.5,
      relative_humidity_2m: 72,
      weather_code: 2,
      wind_speed_10m: 12,
      wind_gusts_10m: 22,
      precipitation: 0,
      is_day: 0
    },
    hourly: {
      time: hourlyTime,
      temperature_2m: hourlyTemp,
      apparent_temperature: hourlyFeels,
      weather_code: hourlyCode,
      precipitation: hourlyPrecip,
      precipitation_known: hourlyPrecipKnown,
      precipitation_probability: hourlyProb,
      relative_humidity_2m: hourlyHumidity,
      uv_index: hourlyUv,
      cloud_cover: hourlyCloud,
      cloud_cover_low: hourlyCloudLow,
      cloud_cover_mid: hourlyCloudMid,
      cloud_cover_high: hourlyCloudHigh,
      wind_speed_10m: hourlyWind,
      wind_direction_10m: hourlyWindDir,
      wind_gusts_10m: hourlyGust,
      is_day: hourlyIsDay,
      ensemble_rain_vote_pct: hourlyVote
    },
    daily: {
      time: dailyTime,
      sunrise: dailySunrise,
      sunset: dailySunset,
      weather_code: dailyWeatherCode,
      temperature_2m_max: dailyTempMax,
      temperature_2m_min: dailyTempMin,
      precipitation_sum: dailyPrecipSum
    }
  };
  return { data, nowIsoUtc };
}

function makeBandirmaScreenshotFixture(nowLocalIso) {
  return buildGlobalWeatherFixture({
    lat: 40.3537,
    lon: 27.9763,
    tz: 'Europe/Istanbul',
    startDayKey: '2026-11-13',
    days: 5,
    nowLocalIso,
    hourlyRule: ({ dayKey, hour }) => {
      if (dayKey === '2026-11-14') {
        if (hour === 18) return { temp: 16, feels: 15.2, code: 61, precip: 0.5, prob: 35, humidity: 82, cloud: 88, vote: 55 };
        if (hour === 19) return { temp: 15, feels: 14.0, code: 63, precip: 2.2, prob: 68, humidity: 90, cloud: 95, vote: 80 };
        if (hour === 20) return { temp: 14, feels: 12.8, code: 63, precip: 2.5, prob: 86, humidity: 93, cloud: 98, vote: 92 };
        if (hour === 21) return { temp: 13, feels: 11.6, code: 63, precip: 2.4, prob: 99, humidity: 95, cloud: 99, vote: 98 };
        if (hour === 22) return { temp: 12, feels: 10.5, code: 61, precip: 0.7, prob: 98, humidity: 94, cloud: 96, vote: 95 };
        if (hour === 23) return { temp: 11, feels: 9.6, code: 61, precip: 0.4, prob: 70, humidity: 91, cloud: 90, vote: 72 };
        if (hour >= 7 && hour <= 17) return { temp: hour >= 12 ? 18.5 : 15.0, feels: hour >= 12 ? 18.0 : 14.2, code: 2, precip: 0, prob: 10, wind: 22, gust: 40 };
      }
      if (dayKey === '2026-11-15') {
        if (hour === 0) return { temp: 10.5, feels: 9.0, code: 63, precip: 1.3, prob: 85, humidity: 94, cloud: 95, vote: 88 };
        if (hour === 1) return { temp: 10.0, feels: 8.6, code: 61, precip: 0.4, prob: 60, humidity: 90, cloud: 85, vote: 65 };
      }
      return {};
    }
  });
}

function makeCodexLateNightOnlyFixture(nowLocalIso) {
  return buildGlobalWeatherFixture({
    lat: 40.3537,
    lon: 27.9763,
    tz: 'Europe/Istanbul',
    startDayKey: '2026-11-13',
    days: 5,
    nowLocalIso,
    hourlyRule: ({ dayKey, hour }) => {
      if (dayKey === '2026-11-14' && hour === 23) {
        return { temp: 11, feels: 9.5, code: 63, precip: 3.0, prob: 95, humidity: 94, cloud: 95, vote: 90 };
      }
      return {};
    }
  });
}

function makeOpusColdEveningFixture(nowLocalIso) {
  const feelsByHour = {
    15: 18.5,
    16: 17.3,
    17: 15.8,
    18: 11.5,
    19: 10.5,
    20: 9.9,
    21: 8.6
  };
  return buildGlobalWeatherFixture({
    lat: 40.3537,
    lon: 27.9763,
    tz: 'Europe/Istanbul',
    startDayKey: '2026-11-13',
    days: 5,
    nowLocalIso,
    hourlyRule: ({ dayKey, hour }) => {
      if (dayKey === '2026-11-14') {
        if (Object.prototype.hasOwnProperty.call(feelsByHour, hour)) {
          return {
            temp: feelsByHour[hour] + 1.0,
            feels: feelsByHour[hour],
            code: hour >= 18 ? 63 : 2,
            precip: hour >= 18 ? 2.0 : 0,
            prob: hour >= 18 ? 85 : 10,
            wind: 16,
            gust: 28,
            vote: hour >= 18 ? 85 : 0
          };
        }
        return { temp: 20, feels: 19.5, code: 2, precip: 0, prob: 5 };
      }
      if (dayKey === '2026-11-13' || dayKey === '2026-11-15') {
        return { temp: 20, feels: 19.5, code: 2, precip: 0, prob: 5 };
      }
      return {};
    }
  });
}

function loadContext(htmlSource, nowIsoUtc, tz, { loadAllI18n = false } = {}) {
  const api = loadWeather(htmlSource, { now: nowIsoUtc, tz });
  const extraSentences = htmlSource.match(/const CLOTHING_EXTRA_SENTENCES = \{[\s\S]*?\n\};/);
  if (extraSentences) vm.runInContext(extraSentences[0], api);
  const clothingExtraBlock = htmlSource.match(/const CLOTHING_EXTRA_TR_CUMLE = \{[\s\S]*?\n\};/);
  if (clothingExtraBlock) vm.runInContext(clothingExtraBlock[0], api);
  api.activeDistanceUnit = 'km';
  const makeNode = () => ({
    innerHTML: '',
    textContent: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelector: () => null,
    querySelectorAll: () => [],
    setAttribute() {},
    removeAttribute() {},
    style: {}
  });
  api.document = {
    getElementById: id => api.nodes[id] || (api.nodes[id] = makeNode()),
    querySelector: () => makeNode(),
    querySelectorAll: () => []
  };
  api.window.document = api.document;
  api.window.SunCalc = api.SunCalc;
  api.renderLongTermSummary = () => {};
  api.buildOutdoorSummary = () => [];
  api.outdoorSuitabilityCardHtml = () => '';
  if (loadAllI18n) {
    const dictSlice = htmlSource.slice(
      htmlSource.indexOf('const UI_EXACT ='),
      htmlSource.indexOf('function ruBirimleriYerellestir(')
    );
    vm.runInContext(dictSlice, api);
    vm.runInContext(extractFunction(htmlSource, 'translateUiText'), api);
    vm.runInContext(extractFunction(htmlSource, 'ghRuSozluguBagla'), api);
    api.globalThis = api;
    vm.runInContext(i18nRu, api);
    if (api.window?.GH_RU_SOZLUK && !api.GH_RU_SOZLUK) api.GH_RU_SOZLUK = api.window.GH_RU_SOZLUK;
    const loaded = api.ghRuSozluguBagla();
    assert.equal(loaded, true, 'RU sozlugu yuklenmeli');
  }
  return api;
}

function summaryTextOf(api) {
  const el = api.nodes.aiWeatherSummary;
  const raw = el?.innerHTML || el?.textContent || '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function makeSharedContext(api, data) {
  const rainStart = api.analyzeRainStart(data);
  const hasNearRain = Boolean(rainStart && rainStart.first && Number.isFinite(rainStart.etaMinutes) && rainStart.etaMinutes <= 720);
  const rainIn0to6h = Boolean(hasNearRain && rainStart.etaMinutes <= 360);
  const rainIn6to12h = Boolean(hasNearRain && !rainIn0to6h);
  return {
    umbrellaRecommended: rainStart?.decision === 'take',
    currentRainConfirmed: false,
    rainIn0to6h,
    rainIn6to12h,
    rainStart,
    forceNoUmbrella: false,
    finalScore: Number(rainStart?.score || 0),
    finalDisplayRisk: Number(rainStart?.score || 0),
    practicalRainPct: Number(rainStart?.score || 0),
    sharedPrecipMm: Number(rainStart?.maxPracticalPrecip || 0),
    rainStartScore: Number(rainStart?.score || 0),
    modelRainVotes: 3,
    externalSignal: { score: 0, rainSupport: 'none', sourceFlags: {} },
    latitude: Number.isFinite(Number(data?.latitude)) ? Number(data.latitude) : null
  };
}


module.exports = { buildGlobalWeatherFixture, makeBandirmaScreenshotFixture, makeCodexLateNightOnlyFixture, makeOpusColdEveningFixture, loadContext, makeSharedContext, summaryTextOf };
