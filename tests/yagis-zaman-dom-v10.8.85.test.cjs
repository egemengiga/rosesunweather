'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {surucuBaslat, kaynakSurumu,bekle}=require('./lib/canli-surucu.cjs');
const {yama}=require('./lib/meteo-senaryolar.cjs');
const inject=`window.__v85Now=Date.parse('2026-10-13T09:10:00Z');
const RealDate=Date;window.Date=class extends RealDate{
  constructor(...args){super(...(args.length?args:[window.__v85Now]));}
  static now(){return window.__v85Now;}
};\n`+yama('asiriSicakKuru');
const root=path.resolve(__dirname,'..');
async function main(){
  let s;const results=[];
  try{
    s=await surucuBaslat({kok:root,hedef:process.env.GH_HEDEF||'yerel',oncedenEnjekte:inject});
    const expected=process.env.GH_EXPECT_VERSION||kaynakSurumu(fs.readFileSync(path.join(root,'index.html'),'utf8'));
    assert.ok(String(s.surum).includes(expected),'target version before measurement');
    const first=await s.konumOlc(40.35,27.97,'Bandirma');
    assert.ok(first.saatlik>=24 && !first.__hata,'controlled page fully loaded');
    for(const scenario of ['active','future','earlier','ended','rounding','missing-humidity','observed-light-rain','observed-only','unconfirmed-only'])for(const lang of ['tr','en','de']){
      const r=await s.ev(`(()=>{
        window.__v85Now=Date.parse(${JSON.stringify(scenario==='ended'?'2026-10-13T10:00:00Z':scenario==='rounding'?'2026-10-13T09:59:40Z':'2026-10-13T09:10:00Z')});
        applyLanguage(${JSON.stringify(lang)},{persist:false,rerender:false});
        activeLocationTimeZone='Europe/Istanbul';
        const data=JSON.parse(JSON.stringify(lastWeatherRenderSnapshot.cache.activeData));
        const hourly=data.hourly,base=Math.floor(Date.now()/3600000)*3600000;
        hourly.time=hourly.time.map((_,i)=>new Date(base+i*3600000).toISOString());
        const plan=${JSON.stringify(scenario==='active'||scenario==='missing-humidity'?{1:[2,65,70]}:scenario==='observed-only'||scenario==='unconfirmed-only'?{}:scenario==='observed-light-rain'?{2:[.5,35,0]}:scenario==='future'||scenario==='rounding'?{2:[2,65,70]}:scenario==='earlier'?{1:[.6,35,50],3:[2,65,70]}:{0:[2,65,70]})};
        hourly.precipitation=hourly.time.map((_,i)=>plan[i]?.[0]||0);
        hourly.precipitation_probability=hourly.time.map((_,i)=>plan[i]?.[1]||0);
        hourly.ensemble_rain_vote_pct=hourly.time.map((_,i)=>plan[i]?.[2]||0);
        hourly.weather_code=hourly.precipitation.map(v=>v>0?61:0);
        hourly.relative_humidity_2m=hourly.time.map(()=>${scenario==='missing-humidity'?'null':'85'});
        if(${scenario==='observed-light-rain'}){hourly.relative_humidity_2m.fill(62);hourly.temperature_2m.fill(18);hourly.dew_point_2m.fill(9);}
        if(${scenario==='observed-only'||scenario==='unconfirmed-only'}){hourly.relative_humidity_2m.fill(85);hourly.temperature_2m.fill(18);hourly.dew_point_2m.fill(16);}
        const rain=renderRainStartCard(data);
        const trend=renderNowcast(data,null,null,{});
        const model={score:20,modelRainMajority:false,weightedRainPct:10,weightedDryPct:90,disagreementPenalty:0,rainVotes:0,healthyModels:3};
        renderFinalDecision(model,trend,data,rain,null,null,null,null,{currentPrecipitation:${scenario.startsWith('observed-')?'.2':'0'},currentPracticalPrecipitation:${scenario.startsWith('observed-')?'.2':'0'},currentRainConfirmed:${scenario.startsWith('observed-')},currentRainSolidEvidence:${scenario==='unconfirmed-only'}});
        const txt=id=>(document.getElementById(id)?.textContent||'').replace(/\\s+/g,' ').trim();
        return {scenario:${JSON.stringify(scenario)},lang:${JSON.stringify(lang)},eta:rain.etaMinutes,active:rain.rainIntervalActive,first:rain.first?.index??null,
          window:typeof rainWindowTimeLabel==='function'?rainWindowTimeLabel(rain):safeTimeLabel(rain.first?.time),
          main:txt('finalDecisionText'),technical:txt('decisionTechnicalDetailsContent'),windowCleaning:txt('windowCleaningContent'),trend:txt('nowcastVerdict'),trendMetrics:txt('nowcastMetrics'),trendEta:trend.metrics.rainEtaMinutes,trendFirst:trend.metrics.firstMeaningfulRainTime,
          hidden:document.getElementById('finalDecisionContainer').classList.contains('hidden')};
      })()`);
      assert.ok(!r.__hata,JSON.stringify(r));results.push(r);
      if(process.env.GH_DOM_OUTPUT)fs.writeFileSync(process.env.GH_DOM_OUTPUT,JSON.stringify({results,errors:s.sayfaHatalari},null,2));
      if(scenario==='observed-only'){assert.ok(/Şu an yağış var|Precipitation is occurring now|Derzeit fällt Niederschlag/i.test(r.windowCleaning),'current confirmed rain must reach window cleaning: '+r.windowCleaning);continue;}
      if(scenario==='unconfirmed-only'){assert.ok(!/Şu an yağış var|Precipitation is occurring now|Derzeit fällt Niederschlag/i.test(r.windowCleaning),'broad evidence alone must not claim confirmed rain');continue;}
      if(scenario==='ended'){assert.equal(r.first,null);assert.equal(r.hidden,true);assert.equal(r.trendFirst,null);continue;}
      assert.equal(r.eta,scenario==='future'||scenario==='observed-light-rain'?50:0);
      assert.equal(r.active,scenario==='active'||scenario==='earlier'||scenario==='missing-humidity');
      assert.equal(r.window,r.active?'12:00–13:00':'13:00–14:00');
      assert.ok(r.main.includes(r.window)&&r.technical.includes(r.window),'same full interval in both panels');
      if(scenario!=='earlier'&&scenario!=='observed-light-rain'){assert.equal(r.trendEta,r.eta);assert.ok(r.trend.includes(r.window)&&r.trendMetrics.includes(r.window),'atmospheric trend uses the same range and ETA');}
      if(scenario==='observed-light-rain')assert.ok(!/Şu an yağış yok|Derzeit fällt kein Niederschlag|There is no precipitation now/.test(r.main),'measured light rain cannot be denied by a low future model score: '+r.main);
      if(scenario==='future')assert.ok(r.windowCleaning.includes(r.window),'window cleaning advice uses the accumulation interval too');
      if(lang!=='tr')assert.ok(!/[çğışİŞĞÇ]/.test(r.main+r.technical),'translated main and technical panel');
      assert.ok(!/şu an aktif dışarı|outside currently active|derzeit aktiv hinausgehen/.test(r.main),'natural umbrella sentence');
      if(r.active)assert.ok(!/penceresi yaklaşıyor|window is approaching|Niederschlagsfenster nähert|Yaklaşan yağış/.test(r.main),'active is not an approaching interval');
    }
    const actualErrors=s.sayfaHatalari.filter(e=>!e.startsWith('console.error:'));
    assert.equal(actualErrors.length,0,JSON.stringify(actualErrors));
    if(process.env.GH_DOM_OUTPUT)fs.writeFileSync(process.env.GH_DOM_OUTPUT,JSON.stringify({results,errors:actualErrors},null,2));
    console.log(`v10.8.85 rain timeline DOM: ${results.length}/27 scenario-language cases PASS; JS exceptions=${actualErrors.length}`);
  }finally{if(s)await s.kapat();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
