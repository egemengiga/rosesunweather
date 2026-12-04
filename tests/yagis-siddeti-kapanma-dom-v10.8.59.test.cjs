'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {surucuBaslat}=require('./lib/canli-surucu.cjs');
const {sayfaSahteSaat}=require('./lib/uzun-vade-ortak.cjs');
const fixture=require('./fixtures/v10.8.59-sample-site-source-separation.json');
const before=process.env.GH_PRECIP_BEFORE==='1',out=process.env.GH_PRECIP_OUTPUT;
const cases=[
 // Marmarakoy 23.11 22:46 screenshot inputs. Observation age is relative to the replay clock.
 {id:'MARMARAKOY_20261123_NO_POINT_ECHO',mm:1.5,code:61,modelPop:89,decisionPop:74,warning:false,skyOverride:true,marmarakoy:true,
  obs:{kaynak:'h40b',tur:'satellite',durum:'DRY',mmSaat:0,kalite:25,taze:false,kapsam:true,
    damga:new Date(Date.parse(fixture.now)-27*60000).toISOString(),
    rainviewerEvidence:{status:'UNKNOWN',reason:'no_echo_or_nodata',supported:false,centerDbz:null,wetPixels:0,samples:9,ageMinutes:6}}},
 {id:'ORNEKLI_20261002_1614_FORECAST_92_DECISION_30',mm:.21,code:53,modelPop:92,decisionPop:30,obs:null,warning:false,skyOverride:true,trace:true},
 {id:'LOW_FORECAST_10_DECISION_88_NO_HINT',mm:.21,code:53,modelPop:10,decisionPop:88,obs:null,warning:false,skyOverride:true,noSignal:true},
 {id:'UNKNOWN_FORECAST_FALLS_BACK_TO_DECISION',mm:.21,code:53,modelPop:null,decisionPop:88,obs:null,warning:false,skyOverride:true,trace:true},
 {id:'ORNEKLI_20261002_1515_TRACE_043',mm:.43,code:53,obs:null,warning:false,skyOverride:true,trace:true},
 // v10.8.66: Marmarakoy 03.10.2026 08:15 canli v10.8.65 girdisi; yalniz ECMWF iz, GFS/ICON 0 mm -> baslik eki yok.
 {id:'MARMARAKOY_20261003_0815_TEK_MODEL_IZ',mm:.09,code:2,modelPop:66,decisionPop:30,obs:null,warning:false,skyOverride:true,noSignal:true,modelOverride:{best:{precipitation:0,precipProb:18,weatherCode:2},ecmwf:{precipitation:.2,precipProb:99,weatherCode:51},gfs:{precipitation:0,precipProb:70,weatherCode:1},icon:{precipitation:0,precipProb:18,weatherCode:2}}},
 {id:'MARMARAKOY_20261003_0840_GFS_KOD1_KIRINTI',mm:.11,code:1,modelPop:61,decisionPop:30,obs:null,warning:false,skyOverride:true,noSignal:true,modelOverride:{best:{precipitation:0,precipProb:18,weatherCode:2},ecmwf:{precipitation:.2,precipProb:99,weatherCode:51},gfs:{precipitation:.1,precipProb:70,weatherCode:1},icon:{precipitation:0,precipProb:18,weatherCode:2}}},
 {id:'ZERO_MODEL_NO_SIGNAL',mm:0,code:3,obs:null,warning:false,noSignal:true},
 {id:'SAMPLE_SITE_20261002_1458_CLOUD_OVERRIDE_MODEL_RAIN',mm:.47,code:53,obs:null,warning:false,skyOverride:true},
 {id:'SAMPLE_SITE_20261002_1106_RAIN_END',mm:.6,code:53,obs:fixture.observation,warning:false},
 {id:'METEOBLUE_1_6_MODEL',mm:1.6,code:53,obs:null,warning:false,heavy:true},
 {id:'WEAWOW_2_3_MODEL',mm:2.3,code:53,obs:null,warning:false,heavy:true},
 {id:'WMO53_5MM_STRONG_PRIORITY',mm:5,code:53,obs:null,warning:false,heavy:true},
 {id:'SAMPLE_SITE_20261002_1135_PRECURSOR_RESTART',mm:.6,code:53,obs:null,warning:false},
 {id:'LIGHT_MODEL_CONTROL',mm:.64,code:53,obs:null,warning:false,heavy:false},
 {id:'UNKNOWN_MODEL_RATE',mm:null,code:3,obs:null,warning:false},
 {id:'HEAVY_ENTRY_GROUND_8MM',mm:.6,code:53,obs:{kaynak:'mrms',tur:'radar',durum:'WET',mmSaat:8,taze:true,damga:'2026-10-02T08:12:35Z',yasDakika:1,kapsam:true},warning:true,observed:true},
 {id:'RAIN_END_GROUND_WITH_SUN',mm:2.3,code:53,obs:{kaynak:'mrms',tur:'radar',durum:'DRY',mmSaat:0,taze:true,damga:'2026-10-02T08:12:35Z',yasDakika:1,kapsam:true,uzamsal:{merkezGecerli:true,merkezIslak:false,cevreIslakOrani:0,azamiMmSaat:0,islakNoktaSayisi:0}},warning:false},
 {id:'SUN_WITH_REAL_RAIN_NEGATIVE',mm:.6,code:53,obs:{kaynak:'h40b',tur:'satellite',durum:'WET',mmSaat:1,kalite:60,taze:true,damga:'2026-10-02T08:12:35Z',yasDakika:1,kapsam:true,uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:true,islakNoktaSayisi:8,cevreIslakOrani:.89,azamiMmSaat:1,medyanMmSaat:1}},warning:true}
];
(async()=>{let s;const results=[];let checks=0;try{
 const inject=sayfaSahteSaat.toString()+`\nsayfaSahteSaat(${Date.parse(fixture.now)});window.fetch=async()=>{throw Error('offline controlled scenarios')};`;
 s=await surucuBaslat({hedef:process.env.GH_HEDEF||'yerel',kok:process.env.GH_PRECIP_ROOT||path.resolve(__dirname,'..'),oncedenEnjekte:inject});
 const expected=process.env.GH_EXPECT_VERSION||(before?'v10.8.58':fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8').match(/<meta name="gh-version" content="([^"]+)"/)[1]);
 const actual=await s.ev(`document.querySelector('meta[name="gh-version"]')?.content || document.title`);
 assert.ok(actual.includes(expected),actual);
 for(const sc of cases) for(const lang of sc.marmarakoy ? ['tr','en','de','ru'] : ['tr','en','de']){
 const result=await s.ev(`(async()=>{
  if ('${lang}'==='ru') await ghRuSozluguYukle();
  activeLocationTimeZone='Europe/Istanbul';applyLanguage('${lang}',{persist:false,rerender:false});
  const best=${JSON.stringify(fixture.best)};const models=${JSON.stringify(fixture.models)};const ov=${JSON.stringify(sc.modelOverride||null)};if(ov)for(const m of models){const o=ov[m.source&&m.source.key];if(o)Object.assign(m,o);}
  best.precipitation=${JSON.stringify(sc.mm)};best.precipitationKnown=${sc.mm!==null};best.weatherCode=${sc.code};
  if(${Object.hasOwn(sc,'modelPop')})best.modelPrecipProb=${JSON.stringify(sc.modelPop??null)};
  if(${Object.hasOwn(sc,'decisionPop')})best.precipProb=${JSON.stringify(sc.decisionPop??null)};
  best.condition=safeSegmentCondition(best.weatherCode,92,best.precipitation,88,2,true,70,78,0,{forceRainAllowed:${sc.mm!==null&&sc.mm>0},timeStr:best.time,weatherData:best.data});
  if(${sc.skyOverride===true}) best.condition={icon:'bi-clouds',text:'Kapalı / Çok Bulutlu',rainy:false,skyOverride:true};
  best.condition.currentCloudObservation=${JSON.stringify(fixture.best.condition.currentCloudObservation)};
  best.condition.currentCloudObservation.directSun=true;best.condition.currentCloudObservation.directSunAgeMinutes=1;
  if (${sc.marmarakoy===true}) { best.condition.currentCloudObservation.directSun=false; best.uv=0; }
  lastWeatherPos={lat:${sc.marmarakoy ? 40.3531 : fixture.location.lat},lon:${sc.marmarakoy ? 27.9763 : fixture.location.lon},precipObservation:${JSON.stringify(sc.obs)}};
  heroDogrulamaAnahtari=null;heroBulutDogrulamaAnahtari=null;settlementSession=null;currentFogContext=null;heroKuruVetoBaglami=null;
  const ctx=renderCurrent(best,'Marmara Sample Site',{},null,null,models);
  const model=renderModelCompare(models,[],null);const nc=renderNowcast(best.data,null,null,ctx);
  renderCarWashingDecision(best.data,model,nc,null,ctx);
  const text=id=>document.getElementById(id)?.textContent?.trim()||'';
  return {currentIcon:document.getElementById('currentIcon').innerHTML,case:${JSON.stringify(sc.id)},lang:'${lang}',hero:text('conditionText'),forecast:text('currentRainForecastNote'),forecastHidden:document.getElementById('currentRainForecastNote')?.classList.contains('hidden'),modelNote:text('modelRainRateNote'),observedNote:text('observedRainIntensityNote'),panel:text('rainDecision'),semantic:text('conditionSemanticNote'),nowcast:text('nowcastVerdict'),carWashing:text('carWashingContent'),status:document.getElementById('currentWeather').dataset.currentRainStatus,warning:document.getElementById('rainDecision').dataset.currentRainWarning,condition:best.condition.text,context:ctx,decisionProbability:best.precipProb,forecastProbability:best.modelPrecipProb};
 })()`);
 assert.ok(result&&!result.__hata,JSON.stringify(result));results.push(result);
 if(process.env.GH_PRECIP_SCREENSHOTS && lang==='tr' && ['SAMPLE_SITE_20261002_1106_RAIN_END','HEAVY_ENTRY_GROUND_8MM','WEAWOW_2_3_MODEL'].includes(sc.id)){
  const dir=path.resolve(process.env.GH_PRECIP_SCREENSHOTS);fs.mkdirSync(dir,{recursive:true});
  await s.cdp('Emulation.setDeviceMetricsOverride',{width:1280,height:1200,deviceScaleFactor:1,mobile:false});
  await s.ev(`(()=>{document.getElementById('ghHelpClose')?.click();document.getElementById('currentWeather').classList.remove('hidden');document.getElementById('currentWeather').scrollIntoView();return true;})()`);
  const shot=await s.cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(dir,(before?'before-':'after-')+sc.id+'.png'),Buffer.from(shot.data,'base64'));
 }

 if(!before){
  checks++;assert.ok(!/\bmodel\b|Modell/i.test(result.hero),sc.id+' main forecast uses plain language');
  if(Object.hasOwn(sc,'decisionPop')){checks++;assert.equal(result.decisionProbability,sc.decisionPop,sc.id+' forecast display must not alter decision probability');}
  checks++;assert.equal(result.warning,String(sc.warning),sc.id+' current warning');
  const forecast=result.forecast;
  if(!sc.warning){checks++;assert.ok(!/Yağış Sinyali|Rain Signal|Niederschlagssignal|Çiseleme|Drizzle|Nieselregen/i.test(result.hero),sc.id+' observed hero: '+result.hero);}
  if(sc.skyOverride&&!sc.noSignal){
    checks++;assert.match(result.modelNote,/Yağış|Yağmur|Rain|precipitation|Niederschlag|Regen|дождь/i,sc.id+' '+lang+' model rain must survive sky override: '+result.modelNote);
    checks++;assert.match(forecast,/Saatlik model tahmini:|Hourly model forecast:|Stündliche Modellprognose:|Почасовой прогноз модели:/,sc.id+' qualified forecast visible');
    checks++;assert.equal(result.forecastHidden,false);
  }
  if(sc.trace){
    checks++;assert.ok(!/Çiseleme|Drizzle|Nieselregen/i.test(result.modelNote),sc.id+' model trace not stated as ground intensity');
    checks++;assert.match(forecast,/Yağış geçişleri olabilir|Precipitation possible|Niederschlag möglich/i);
  }
  if(sc.noSignal||sc.id==='RAIN_END_GROUND_WITH_SUN'||sc.observed){
    checks++;assert.equal(forecast,'',sc.id+' no forecast override');
    checks++;assert.equal(result.forecastHidden,true,sc.id+' stale forecast node must be cleared');
  }
  if(sc.marmarakoy){
    checks++;assert.match(result.hero,/^(Şu An:|Right Now:|Jetzt:|Сейчас:)/);
    checks++;assert.doesNotMatch(result.hero,/Kuvvetli Yağmur|Heavy rain|Starker Regen|Сильный дождь/i);
    checks++;assert.doesNotMatch(result.currentIcon,/bi-cloud-(rain|drizzle)/);
    checks++;assert.match(forecast,/Kuvvetli Yağmur|Heavy rain|Starker Regen|сильный дождь/i);
    checks++;assert.match(forecast,/Konumda yağış doğrulanmadı|is unconfirmed|ist unbestätigt|не подтверждены/i);
    checks++;assert.equal(result.status,'unknown','empty radar pixel and satellite estimate must not vote dry');
  }
  checks++;assert.match(result.modelNote,/(?:mm\/(?:sa|h)|мм\/ч)/,sc.id+' source-qualified rate');
  if(sc.mm!==null){checks++;assert.equal(Number(/([0-9.]+) (?:mm|мм)\//.exec(result.modelNote)?.[1]),sc.mm,sc.id+' numeric model rate');}
  if(sc.heavy!==undefined){checks++;assert.equal(/Kuvvetli/.test(result.condition),sc.heavy,sc.id+' model intensity');}
  if(sc.observed){checks++;assert.match(result.observedNote,/8 mm\//);checks++;assert.match(result.hero,/Kuvvetli|Heavy|Stark/i);}
  if(sc.id.includes('RAIN_END')){checks++;assert.ok(!/Yağış devam|Rain continues|Regen hält/i.test(result.nowcast));checks++;assert.ok(!/Yağışın geçmesini|wait for (the )?rain|Regen vorüber/i.test(result.carWashing),'closure car advice no current rain claim');}
  if(lang!=='tr'){checks++;assert.ok(!/[çğıİş]/.test(result.modelNote+' '+result.observedNote),sc.id+' translation');}
 }
 }
 if(out)fs.writeFileSync(out,JSON.stringify({before,checks,results},null,2)+'\n');
 console.log(`YAGIS DOM v10.8.59: ${results.length} scenarios / ${checks} PASS / 0 FAIL`);
 }finally{if(s)await s.kapat();}})().catch(e=>{console.error(e.stack);process.exitCode=1});
