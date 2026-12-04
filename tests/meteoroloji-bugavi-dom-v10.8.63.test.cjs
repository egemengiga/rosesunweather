'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const { sayfaSahteSaat, senaryoKur } = require('./lib/uzun-vade-ortak.cjs');
const root = path.resolve(__dirname, '..'), now = '2026-10-02T14:30:00Z';
const fx = senaryoKur({ tz: 'Europe/Istanbul', lat: 40.3517, lon: 27.9743, istekMs: Date.parse(now) });
const keyMap = { best_match: 'best', ecmwf_ifs: 'ecmwf', gfs_seamless: 'gfs', icon_seamless: 'icon' };
const models = Object.entries(keyMap).map(([p,key]) => ({source:{key,modelParam:p},data:fx.yanitlar[p+'|7'].yerel}));
for(const r of models) for(const group of ['hourly','daily']) for(const k of Object.keys(r.data[group])) r.data[group][k]=r.data[group][k].slice(0,group==='hourly'?48:2);
const cases = ['dry', 'missing', 'partial-wet', 'zero-frost', 'raw-pop', 'tomorrow', 'negative-rain', 'old-cache'];
(async()=>{ let s; const results=[]; try{
  s=await surucuBaslat({hedef:process.env.GH_HEDEF||'yerel',kok:root,oncedenEnjekte:sayfaSahteSaat.toString()+`\nsayfaSahteSaat(${Date.parse(now)});window.fetch=async()=>{throw Error('controlled offline fixture')};`});
  for(const scenario of cases) for(const lang of ['tr','en','de']) {
    const result=await s.ev(`(()=>{
      activeLocationTimeZone='Europe/Istanbul';applyLanguage('${lang}',{persist:false,rerender:false});
      const models=${JSON.stringify(models)};const scenario='${scenario}';
      for(const r of models){
        if(scenario==='missing'){for(const k of ['precipitation','precipitation_probability','weather_code'])r.data.hourly[k].fill(null);r.data.daily.precipitation_sum.fill(null);r.data.daily.precipitation_probability_max.fill(null);}
        if(scenario==='partial-wet'){r.data.hourly.precipitation.fill(0);r.data.hourly.precipitation[20]=null;r.data.hourly.precipitation[21]=2;r.data.daily.precipitation_sum.fill(null);}
        if(scenario==='zero-frost'){r.data.hourly.temperature_2m.fill(0);r.data.hourly.apparent_temperature.fill(0);}
        if(scenario==='raw-pop'||scenario==='old-cache'){r.data.hourly.precipitation.fill(.2);r.data.hourly.precipitation_probability.fill(r.source.key==='ecmwf'?90:null);r.data.daily.precipitation_probability_max.fill(null);}
        if(scenario==='tomorrow'){for(const k of Object.keys(r.data.daily))r.data.daily[k]=r.data.daily[k].slice(1);}
        if(scenario==='negative-rain'){r.data.hourly.precipitation.fill(-1);r.data.daily.precipitation_sum.fill(-2);}
      }
      let e=buildWeightedEnsemble(models);if(scenario==='old-cache'){const cached=onbellekZamanUyumunuSagla({successful:models,best:models.find(r=>r.source.key==='best'),settled:models.map(value=>({status:'fulfilled',value})),activeData:e.data,ensemble:e,activeCurrent:{...e.current,modelPrecipProb:44},timestamp:Date.now()});e=cached.ensemble;}heroDogrulamaAnahtari=null;heroBulutDogrulamaAnahtari=null;settlementSession=null;currentFogContext=null;heroKuruVetoBaglami=null;
      lastWeatherPos={lat:40.3517,lon:27.9743,precipObservation:null};
      renderCurrent(e.current,'Test',{},null,null,models);renderModelCompare(models,models.map(value=>({status:'fulfilled',value})),e);renderHourly(e.data);renderDaily(e.data,null,{hazardContext:{localDays:[],externalAlerts:[]}});
      const text=id=>document.getElementById(id)?.innerText||'';
      return {scenario,lang:'${lang}',currentProbability:text('precipProb'),hourly:text('hourlyForecast'),daily:text('dailyForecast'),summary:text('weeklyForecastSummary'),dailyPop:e.data.daily.precipitation_probability_max[0],modelCards:text('modelCards')};
    })()`);
    assert.ok(result&&!result.__hata,JSON.stringify(result));
    if(scenario==='missing'){assert.ok(!/Yağış: 0 mm|Precipitation: 0 mm|Niederschlag: 0 mm/.test(result.hourly));assert.equal(result.currentProbability,'--');assert.ok(/eksik|missing|fehlen/.test(result.summary),result.summary);}
    if(scenario==='dry'){assert.ok(/0 mm/.test(result.hourly));if(lang!=='tr')assert.ok(!result.summary.includes('olacak'),result.summary);}
    if(scenario==='partial-wet')assert.ok(result.daily.includes('≥'),result.daily);
    if(scenario==='zero-frost')assert.ok(/don riski|frost|Frost/.test(result.summary),result.summary);
    if(scenario==='raw-pop'||scenario==='old-cache'){assert.ok(result.currentProbability.includes('90'),result.currentProbability);assert.equal(result.dailyPop,90);}
    if(scenario==='tomorrow')assert.ok(!/Bugün|Today|Heute/.test(result.daily),result.daily);
    if(scenario==='negative-rain'){assert.ok(result.hourly.includes('-- mm'));assert.ok(!result.hourly.includes('-1 mm'));assert.ok(!result.daily.includes('-2 mm'));assert.ok(!result.modelCards.includes('-1 mm'));assert.ok(result.modelCards.includes('--'));}
    results.push({scenario,lang,probability:result.currentProbability,summary:result.summary});
  }
}finally{if(s)await s.kapat();if(process.env.GH_METEO_OUTPUT)fs.writeFileSync(process.env.GH_METEO_OUTPUT,JSON.stringify({results},null,2));}
console.log('v10.8.63 real DOM: PASS ('+results.length+' scenarios/languages)');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
