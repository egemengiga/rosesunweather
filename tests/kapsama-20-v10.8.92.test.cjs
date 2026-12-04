'use strict';
// Controlled model fixtures; this verifies software contracts, not weather accuracy.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {surucuBaslat}=require('./lib/canli-surucu.cjs');
const {LOCATIONS}=require('./live-20-locations-comprehensive.cjs');
const L=require('./lib/uzun-vade-ortak.cjs');
const zones=['Europe/London','Europe/Paris','Europe/Berlin','Africa/Cairo','Asia/Dubai','Asia/Kolkata','Asia/Tokyo','Australia/Sydney','America/New_York','America/Argentina/Buenos_Aires'];
const now=Date.parse('2026-10-20T09:10:00Z');
const out=process.env.GH_COVERAGE_OUTPUT;
async function main(){
 let s;const results=[];let assertions=0;
 const check=(value,label)=>{assertions++;assert.ok(value,label);};
 try {
  s=await surucuBaslat({oncedenEnjekte:L.sayfaSahteSaat.toString()+`\nsayfaSahteSaat(${now});window.fetch=async()=>{throw Error('controlled provider blocked')};`});
  check(String(s.surum).includes('v10.8.92'),'version before measurement');
  for(const [i,loc] of LOCATIONS.entries()){
   const started=performance.now();const tz=i<10?'Europe/Istanbul':zones[i-10];
   const scenario=['dry','wet','snow','fog'][i%4];
   const fx=L.senaryoKur({tz,lat:loc.lat,lon:loc.lon,istekMs:now,senaryoDeger:(model,ms,day,t)=>{
    if(scenario==='wet')return {...t,precipitation:2,rain:2,weather_code:63,precipitation_probability:90,relative_humidity_2m:95,cloud_cover:100};
    if(scenario==='snow')return {...t,temperature_2m:-4,apparent_temperature:-9,precipitation:2,rain:0,snowfall:2,weather_code:73,precipitation_probability:90,relative_humidity_2m:90,cloud_cover:100};
    if(scenario==='fog')return {...t,temperature_2m:10,dew_point_2m:9.8,wind_speed_10m:2,relative_humidity_2m:99,visibility:model==='icon_seamless'?100:null,weather_code:model==='icon_seamless'?45:3,cloud_cover:100};
    return t;
   }});
   const inject=L.sayfaSaglayici.toString()+`\nsayfaSaglayici(${JSON.stringify({lat:loc.lat,lon:loc.lon,yanitlar:fx.yanitlar})});`;
   await s.cdp('Emulation.setDeviceMetricsOverride',{width:i%2?1280:360,height:900,deviceScaleFactor:1,mobile:i%2===0});
   const value=await s.ev(`(async()=>{
     ${inject}
     pendingLocalizedLocationLabel=null;
     beginLocationIntent('manual',{invalidateWeather:true});
     await getWeather(${loc.lat},${loc.lon},${JSON.stringify(loc.name)},{selectionMode:'manual',forceRefresh:true});
     await new Promise(r=>setTimeout(r,200));
     const cache=lastWeatherRenderSnapshot?.cache;
     if(!cache)return {error:'no snapshot'};
     await uzunVadeYukle(uzunVadeBaglami());
     const long=uzunVadeVerisi();
     const cards={};
     for(const id of ['conditionText','rainDecision','windowCleaningContent','carWashingContent','clothingContent','cloudCalibrationContent','modelCards','weeklyForecastSummary','ghLastUpdate','sunriseTime','sunsetTime']) cards[id]=document.getElementById(id)?.textContent.trim()||'';
     const languages=[];
     for(const lang of ['tr','en','de']){
       applyLanguage(lang,{persist:false,rerender:true});
       languages.push({lang,condition:document.getElementById('conditionText')?.textContent.trim(),hourly:document.querySelectorAll('#hourlyForecast > div').length});
     }
     applyLanguage('tr',{persist:false,rerender:true});
     return {version:document.getElementById('ghVersionLine')?.textContent,timezone:activeLocationTimeZone,lat:cache.lat,lon:cache.lon,cards,languages,
       hourly:document.querySelectorAll('#hourlyForecast > div').length,daily:cache.activeData.daily.time.length,
       longStatus:long?.durum,longDays:long?.veri?.data?.daily?.time?.length,
       overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,
       modelCount:cache.ensemble?.data?.hourly?.ensemble_model_count[cache.ensemble.current.idx]};
    })()`);
   check(value&&!value.__hata&&!value.error,loc.name+' runtime '+JSON.stringify(value));
   check(value.version==='v10.8.92',loc.name+' version');
   check(value.timezone===tz,loc.name+' timezone '+value.timezone);
   check(value.lat===loc.lat&&value.lon===loc.lon,loc.name+' ownership');
   check(value.hourly===24&&value.daily===7,loc.name+' 24h/7d');
   check(value.modelCount===3,loc.name+' Core 3');
   check(value.longStatus==='hazir'&&value.longDays>=8,loc.name+' Core 2 8-15 '+JSON.stringify({s:value.longStatus,n:value.longDays}));
   check(!value.overflow,loc.name+' overflow');
   for(const [id,text] of Object.entries(value.cards))check(text.length>0&&!/(?:\bNaN\b|\bundefined\b)/.test(text),loc.name+' '+id);
   for(const lang of value.languages)check(!!lang.condition&&lang.hourly===24,loc.name+' '+lang.lang);
   results.push({name:loc.name,tz,scenario,durationMs:Math.round(performance.now()-started),...value});
   if(out)fs.writeFileSync(out,JSON.stringify({kind:'synthetic controlled fixtures',assertions,results},null,2));
   console.log('PASS',loc.name,tz,scenario,results.at(-1).durationMs+'ms');
  }
 }finally{if(s)await s.kapat();}
 console.log('20 location controlled DOM: PASS ('+assertions+' assertions; 10 TR + 10 world; TR/EN/DE; 360/1280px)');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
