'use strict';
// Reproduce a dry forecast with only a nearby H63 signal, including language switches.
const assert = require('node:assert/strict');
const {surucuBaslat} = require('./lib/canli-surucu.cjs');
const L = require('./lib/uzun-vade-ortak.cjs');
const lat = 40.35, lon = 27.97, now = Date.parse('2026-12-19T06:56:00+03:00');
const {yanitlar} = L.senaryoKur({
  lat, lon, tz:'Europe/Istanbul', istekMs:now,
  senaryoDeger: (_, ms, day, defaults) => ({
    ...defaults, temperature_2m:4.2, apparent_temperature:1.3, relative_humidity_2m:80,
    precipitation:0, rain:0, showers:0, snowfall:0, precipitation_probability:0,
    weather_code:3, cloud_cover:85, cloud_cover_low:70, uv_index:0,
    wind_speed_10m:7, wind_gusts_10m:11
  })
});
const inject = L.SAYFA_YARDIMCI + `
  window.fetch = async () => { throw Error('offline fixture'); };
  sayfaSahteSaat(${now});
  sayfaSaglayici(${JSON.stringify({lat,lon,yanitlar})});
  localStorage.setItem('last_selected_location', JSON.stringify({lat:${lat},lon:${lon},name:'Bandırma',selectionMode:'manual'}));
`;
async function main() {
  const s = await surucuBaslat({hedef:process.env.GH_HEDEF || 'yerel', oncedenEnjekte:inject});
  try {
    console.log(s.surum);
    await s.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    const cases = {tr:'yakın çevrede', en:'nearby', de:'Umgebung', ru:'поблизости'};
    for (const [lang, word] of Object.entries(cases)) {
      const row = await s.ev(`(async () => {
        if ('${lang}' === 'ru') await ghRuSozluguYukle();
        applyLanguage('${lang}',{persist:false,rerender:false});
        const {cache, name, locationMeta} = lastWeatherRenderSnapshot;
        const show = age => {
          const precipObservation = {
            kaynak:'h63', tur:'satellite', durum:'NEARBY_WET', kapsam:true, taze:true,
            damga:new Date(Date.now() - age*60000).toISOString(), yasDakika:age,
            uzamsal:{merkezGecerli:true,merkezIslak:false,islakNoktaSayisi:5,ornekSayisi:9,komsulukKm:25,cevreIslakOrani:5/9}
          };
          const render = renderAiSummary;
          let score;
          renderAiSummary = (...args) => {
            score = args[3].practicalRainPct;
            return render(...args);
          };
          try { renderWeatherUI({...cache,precipObservation}, name, locationMeta); }
          finally { renderAiSummary = render; }
          const p = document.querySelector('#aiWeatherSummary p');
          return {text:p.textContent, score,
                  model:document.getElementById('precip').textContent, fits:p.scrollWidth<=p.clientWidth};
        };
        return {near:show(28), stale:show(60)};
      })()`);
      assert.ok(row.near, JSON.stringify(row));
      console.log(lang, JSON.stringify(row));
      assert.ok(row.near.text.includes(word) && !row.stale.text.includes(word));
      assert.ok(row.near.fits && row.stale.fits);
      assert.ok(Number.isFinite(row.near.score));
      assert.equal(row.near.score,row.stale.score);
      assert.equal(row.near.model,row.stale.model);
    }
  } finally { await s.kapat(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
