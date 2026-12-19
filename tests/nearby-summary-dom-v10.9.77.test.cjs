'use strict';
// Reproduce a dry forecast with only a nearby H63 signal, including language switches.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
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
  // RainViewer only runs locally in a stamped TEST package.
  const hedef = process.env.GH_HEDEF || 'yerel';
  const kok = hedef === 'yerel' ? fs.mkdtempSync(path.join(os.tmpdir(), 'rsw-nearby-')) : undefined;
  let s;
  try {
    if (kok) {
      const zip = path.join(kok, 'test.zip');
      execFileSync('bash', ['deploy_all.sh'], {
        cwd: path.resolve(__dirname, '..'),
        env: {...process.env, GH_DEPLOY_TARGET:'test', GH_DEPLOY_DRY_RUN:'1', GH_TEST_ZIP_CIKTI:zip}
      });
      execFileSync('python3', ['-m', 'zipfile', '-e', zip, kok]);
    }
    s = await surucuBaslat({hedef, kok, oncedenEnjekte:inject});
    assert.equal(await s.ev('typeof window.RainViewer?.caution'), 'function');
    console.log(s.surum);
    await s.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    const cases = {tr:'yakın çevrede', en:'nearby', de:'Umgebung', ru:'поблизости'};
    for (const [lang, word] of Object.entries(cases)) {
      const row = await s.ev(`(async () => {
        if ('${lang}' === 'ru') await ghRuSozluguYukle();
        applyLanguage('${lang}',{persist:false,rerender:false});
        const {cache, name, locationMeta} = lastWeatherRenderSnapshot;
        const show = (age, rainviewerEvidence = null, dry = false) => {
          const precipObservation = {
            kaynak:'h63', tur:'satellite', durum:dry ? 'DRY' : 'NEARBY_WET', kapsam:true, taze:true, rainviewerEvidence,
            damga:new Date(Date.now() - age*60000).toISOString(), yasDakika:age,
            uzamsal:{merkezGecerli:true,merkezIslak:false,islakNoktaSayisi:dry ? 0 : 5,ornekSayisi:9,komsulukKm:25,cevreIslakOrani:dry ? 0 : 5/9}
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
        const frame = Date.now()/1000 - 120;
        const nearby = {status:'NEARBY_WET', frame, ageMinutes:2, wetPixels:5, samples:9};
        const recent = {status:'UNKNOWN', reason:'no_echo_or_nodata', frame, ageMinutes:2,
          recentEvidence:{frame:frame-600, latestWasUnknown:true}};
        return {
          near:show(28), stale:show(60), radar:show(1, nearby, true),
          lost:show(1, recent, true), error:show(1, {...recent,status:'SOURCE_ERROR'}, true),
          both:show(28, recent), expired:show(1, {...recent,recentEvidence:{frame:frame-1200}}, true),
          caution:localizedNearbySatelliteCaution()
        };
      })()`);
      assert.ok(row.near, JSON.stringify(row));
      console.log(lang, JSON.stringify(row));
      assert.equal(row.radar.text,row.near.text);
      assert.equal(row.both.text,row.near.text);
      assert.equal(row.expired.text,row.stale.text);
      for (const result of [row.lost, row.error]) {
        assert.ok(result.text.includes(row.caution) && !result.text.includes(word));
        assert.ok(!result.text.includes(row.stale.text));
        assert.ok(result.fits);
      }
      assert.ok(row.near.text.includes(word) && !row.stale.text.includes(word));
      assert.ok(row.near.fits && row.stale.fits);
      assert.ok(Number.isFinite(row.near.score));
      assert.equal(row.near.score,row.stale.score);
      assert.equal(row.near.model,row.stale.model);
    }
  } finally {
    try { await s?.kapat(); }
    finally { if (kok) fs.rmSync(kok, {recursive:true, force:true}); }
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
