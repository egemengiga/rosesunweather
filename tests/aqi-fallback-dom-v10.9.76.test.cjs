'use strict';
// Run the application with local weather fixtures. GH_AQI_LIVE=1 additionally
// checks the real provider at a public city-centre coordinate.
const assert = require('node:assert/strict');
const {surucuBaslat, bekle} = require('./lib/canli-surucu.cjs');
const {yama} = require('./lib/meteo-senaryolar.cjs');

function inject() {
  const mock = window.fetch;
  window.__aqMode = 'global';
  window.fetch = async (url, opts) => {
    if (!String(url).includes('air-quality-api.open-meteo.com')) return mock(url, opts);
    if (window.__aqMode === 'live') return window.__realAqFetch(url, opts);
    const global = new URL(url).searchParams.get('domains') === 'cams_global';
    if (global && window.__aqMode === 'offline') throw Error('network');
    const data = await (await mock(url, opts)).json();
    for (const k of ['european_aqi','pm2_5','pm10','ozone','nitrogen_dioxide','carbon_monoxide','sulphur_dioxide']) {
      const value = global ? (k === 'european_aqi' ? 63 : 14) : 0;
      data.current[k] = value;
      data.hourly[k] = data.hourly.time.map(() => value);
    }
    return Response.json(data);
  };
  localStorage.setItem('last_selected_location', JSON.stringify({
    lat:40.3517, lon:27.9743, name:'Bandırma', selectionMode:'manual', manualLabel:'Bandırma'
  }));
}
(async () => {
  const s = await surucuBaslat({hedef:process.env.GH_HEDEF || 'yerel',
    oncedenEnjekte:'window.__realAqFetch = window.fetch.bind(window);\n' + yama('saganak') + ';\n(' + inject.toString() + ')();'});
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    const read = () => s.ev(`({
      card:document.querySelector('#aqiNow').textContent,
      details:document.querySelector('#airQualityContent').textContent.includes('CAMS Global'),
      hour:document.querySelector('.gh-sh-aqi:not(.gh-saat-etiket)')?.textContent,
      hours:[...document.querySelectorAll('#hourlyForecast .gh-sh-aqi')].map(e=>e.textContent),
      day:document.querySelector('#dailyForecast').textContent.match(/AQI: [^·]+/g),
      version:document.querySelector('#ghVersionLine').textContent
    })`);
    for (const [mode, label] of [['global', 'Kötü'], ['offline', 'Veri yok']]) {
      await s.ev(`(async()=>{ window.__aqMode='${mode}'; airQualityCache.key=null;
        await getWeather(40.3517,27.9743,'Bandırma',{selectionMode:'manual'}); return true; })()`);
      await bekle(600);
      const r = await read();
      console.log(mode, r.version, r.card, r.details, r.hours?.length, r.hours?.[0], r.day?.[0]);
      assert.match(r.card, mode==='global' ? /AQI 63.*Kötü/ : /AQI --.*Veri yok/);
      assert.equal(r.details, mode==='global');
      assert.ok(r.hours.length===24 && r.hours.every(v => v.includes(label)));
      assert.ok(r.day?.length && r.day.every(v => v.includes(label)));
    }
    if (process.env.GH_AQI_LIVE === '1') {
      const result = await s.ev(`(async()=>{ window.__aqMode='live';airQualityCache.key=null;
        const d=await fetchAirQualityLayer(40.35,27.97);renderAirQualityPanel(d);
        return {value:d.current?.european_aqi, time:d.current?.time, source:d.current?.aqiSource, card:document.getElementById('aqiNow').textContent};})()`);
      console.log('provider',result);
      assert.ok(result.value > 0 && result.card.includes('AQI '+result.value));
    }
  } finally { await s.kapat(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
