'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/giyim-fikstur.cjs');
const html = fs.readFileSync(path.join(process.env.GH_TEST_ROOT || path.resolve(__dirname, '..'), 'index.html'), 'utf8');

function weather(wet) {
  return L.buildGlobalWeatherFixture({
    lat: 40.35, lon: 27.97, tz: 'Europe/Istanbul',
    startDayKey: '2026-12-18', days: 5, nowLocalIso: '2026-12-19T06:56:00',
    hourlyRule: ({dayKey, hour}) => {
      const rain = wet && dayKey === '2026-12-19' && hour >= 12 && hour <= 15;
      return { temp: 4, feels: hour < 9 ? 1 : 11, gust: 8, uv: 0, cloud: 80,
        prob: rain ? 98 : 0, precip: rain ? 2 : 0, code: rain ? 63 : 3 };
    }
  });
}

const phrases = {
  tr: ['Bugün soğuk.', 'Konumunuzda belirgin yağış beklenmiyor', 'yakın çevrede', ', yağış beklenmiyor.'],
  en: ['Cold today.', 'No significant precipitation is expected at your location', 'nearby', ', staying dry.'],
  de: ['Heute kalt.', 'An Ihrem Standort wird kein nennenswerter Niederschlag erwartet', 'Umgebung', ', es bleibt trocken.'],
  ru: ['Сегодня холодно.', 'В вашем районе существенных осадков не ожидается', 'поблизости', ', без осадков.']
};
for (const [lang, [cold, local, nearby, dry]] of Object.entries(phrases)) {
  for (const wet of [false, true]) {
    const fx = weather(wet);
    const api = L.loadContext(html, fx.nowIsoUtc, fx.data.timezone, {loadAllI18n: true});
    api.activeLanguage = lang;
    api.window.RainViewer = {};
    const shared = L.makeSharedContext(api, fx.data);
    const render = (nearbySatelliteCaution, hasNearbyPrecipSignal = nearbySatelliteCaution) => {
      api.renderAiSummary(fx.data, {}, {}, {...shared, nearbySatelliteCaution, hasNearbyPrecipSignal});
      return L.summaryTextOf(api);
    };
    const normal = render(false);
    const warning = render(true);
    console.log(lang, wet ? 'rain' : 'dry', warning);
    assert.equal(render(false), normal, 'no stale warning after refresh');
    if (!wet) {
      assert.ok(normal.endsWith(dry));
      assert.ok(warning.includes(cold + ' ' + local) && warning.includes(nearby));
      assert.ok(!warning.includes(dry) && !warning.includes(api.localizedNearbySatelliteCaution()));
      const recentOnly = render(true, false);
      assert.ok(recentOnly.endsWith(api.localizedNearbySatelliteCaution() + ' ' + cold));
      fx.data.hourly.precipitation.fill(null);
      assert.equal(render(true), recentOnly, 'missing precipitation must not imply a dry forecast');
    } else {
      assert.match(normal, /\d\d:\d\d/);
      assert.ok(!warning.includes(local));
      assert.ok(warning.endsWith(api.localizedNearbySatelliteCaution() + ' ' + normal.slice(normal.indexOf(cold))));
    }
  }
}
