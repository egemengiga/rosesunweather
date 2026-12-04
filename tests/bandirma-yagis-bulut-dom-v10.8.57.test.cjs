'use strict';
// Provider responses are controlled fixtures. This is not a recovered historic API response.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const L=require('./lib/uzun-vade-ortak.cjs');
const {surucuBaslat, kaynakSurumu}=require('./lib/canli-surucu.cjs');
const {extractFunction}=require('./lib/source-functions.cjs');
const legacy=fs.readFileSync(path.join(__dirname,'bulut-yagis-sinirlari-v10.8.51.test.cjs'),'utf8');
const maskCode=extractFunction(legacy,'uyduTaklidi');
const lat=40.3531,lon=27.9763,simdiMs=Date.parse('2026-10-01T15:48:00Z');
const stages={ecmwf_ifs025:{p:.1,prob:57,cloud:40,code:51},gfs_seamless:{p:0,prob:17,cloud:30,code:0},icon_seamless:{p:0,prob:20,cloud:20,code:2},best_match:{p:.1,prob:57,cloud:53,code:3}};
function payload(dry=false){
 return L.senaryoKur({tz:'Europe/Istanbul',lat,lon,istekMs:simdiMs,senaryoDeger:(param,ms,gun,t)=>{
  const m=stages[param]||stages.best_match;
  return {...t,temperature_2m:param==='gfs_seamless'?18:param==='icon_seamless'?16.8:17.5,
   apparent_temperature:16,relative_humidity_2m:78,precipitation:dry?0:m.p,rain:dry?0:m.p,showers:0,snowfall:0,
   precipitation_probability:dry?0:m.prob,weather_code:dry?0:m.code,cloud_cover:dry?2:m.cloud,
   cloud_cover_low:dry?0:11,cloud_cover_mid:dry?0:9,cloud_cover_high:0,uv_index:0};
 }}).yanitlar;
}
(async()=>{
 let s;
 const results=[];
 try{
  const fx={lat,lon,simdiMs,yanitlar:payload()};
  const inject=L.SAYFA_YARDIMCI+'\n'+maskCode+'\n'+
   'sayfaSahteSaat('+simdiMs+');sayfaSaglayici('+JSON.stringify(fx)+');uyduTaklidi({bulut:98});';
  s=await surucuBaslat({hedef:process.env.GH_HEDEF||'yerel',dil:'tr',oncedenEnjekte:inject});
  const run=async(dry)=>s.ev(`(async()=>{
    ${L.SAYFA_YARDIMCI}
    sayfaSaglayici(${JSON.stringify({...fx,yanitlar:payload(dry)})});
    await getWeather(${lat},${lon},'Marmarakoy P0 fixture',{selectionMode:'manual',forceRefresh:true});
    const k=${JSON.stringify(lat.toFixed(4)+'_'+lon.toFixed(4))};
    for(let i=0;i<200&&hasActiveWeatherRequestForCoord(k);i++)await new Promise(r=>setTimeout(r,100));
    await new Promise(r=>setTimeout(r,500));
    const c=lastWeatherRenderSnapshot.cache;
    // Apply exact captured cloud fields after controlled API parsing; no fabricated layer evidence.
    const obs={kind:'cloud-mask',usableForCloud:true,observedCloud:${dry?1:98},cloudPct:${dry?1:98},bestMatchCloud:${dry?3:53},modelFallbackCloud:${dry?2:42},ageMinutes:${dry?5:21.9},viewQuality:1,satelliteWeight:.5,directSun:true};
    const raw={...c.activeCurrent,cloudCover:${dry?2:34},forecastCloudCover:${dry?2:34},cloudLow:${dry?0:11},condition:{text:${JSON.stringify(dry?'Açık':'Çok Bulutlu')},icon:${JSON.stringify(dry?'bi-sun':'bi-clouds')},rainy:false}};
    const applied=RealityCloudV2.applyObservationToCurrent(raw,obs,true);
    const models=c.successful;const vote=renderModelCompare(models,c.settled||[],c.ensemble);
    const ctx=renderCurrent(applied,'Marmarakoy P0 fixture',{},null,null,models);
    renderFinalDecision(vote,{score:18,metrics:{maxPrecip:${dry?0:.1}}},c.activeData,null,null,null,null,null,ctx);
    return {version:document.getElementById('ghVersionLine').textContent.trim(),cloud:applied.cloudCover,
      rain:vote.weightedOccurrencePct,trace:vote.weightedTracePct,dry:vote.weightedDryPct,caution:ctx.traceRainCaution,
      panel:document.getElementById('rainDecision').textContent,decision:document.getElementById('finalDecisionText').textContent,
      scope:applied.currentCloudObservation?.broadCloudBandPreserved};
  })()`);
  const wet=await run(false);assert.ok(!wet.__hata,JSON.stringify(wet));
  assert.ok(wet.version.includes(kaynakSurumu(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'))));assert.equal(wet.cloud,88);assert.equal(wet.rain,44);assert.equal(wet.dry,56);
  assert.equal(wet.caution,true);assert.match(wet.panel,/Kısa süreli yağış dışlanamaz/);assert.doesNotMatch(wet.decision,/Şemsiye gerekmez/);
  results.push(wet);
  for(const language of ['en','de']){
   const value=await s.ev(`applyLanguage('${language}',{persist:false,rerender:false});localizedTraceRainCaution()`);
   assert.ok(typeof value==='string'&&!/[çğışÇĞİŞ]/.test(value));
  }
  await s.ev("applyLanguage('tr',{persist:false,rerender:false});true");
  const dry=await run(true);assert.ok(!dry.__hata,JSON.stringify(dry));assert.equal(dry.caution,false);assert.equal(dry.dry,100);assert.equal(dry.rain,0);
  assert.doesNotMatch(dry.panel,/Kısa süreli yağış dışlanamaz/);assert.match(dry.panel,/model yağışı/);results.push(dry);
  const errors=s.sayfaHatalari.filter(x=>/ReferenceError|TypeError|SyntaxError/.test(x)&&!/fetch|Network|Failed|test:/.test(x));
  assert.equal(errors.length,0,errors.join('\n'));
  if(process.env.GH_P0_DOM_OUTPUT)fs.writeFileSync(process.env.GH_P0_DOM_OUTPUT,JSON.stringify(results,null,2)+'\n');
  console.log('P0 REAL DOM: PASS (v10.8.57, cloud88/rain44/dry56, TR/EN/DE, rain departure clears caution, runtime errors0)');
 }finally{if(s)await s.kapat();}
})().catch(e=>{console.error(e);process.exitCode=1;});
