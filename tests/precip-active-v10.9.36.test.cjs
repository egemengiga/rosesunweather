// Executable production functions, not a copied score implementation.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const {extractFunction}=require('./lib/source-functions.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const ctx={Date,console,URL,Map,performance,document:{head:{appendChild(){}},createElement:()=>({}),getElementById:()=>null,querySelector:q=>({content:q.includes('environment')?'production':q.includes('precip-decision')?'active':'abcdef1'}),documentElement:{lang:'tr'}},location:{origin:'https://rosesunweather.com',hostname:'rosesunweather.com'},activeLanguage:'tr',DRY_VETO_MIN_SAMPLES:5,heroKuruVetoBaglami:{modelAnlamli:true},isValidNumber:v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v)),clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),precipObservationExperimentalEnabled:()=>true};
ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../reality-precip.js'),'utf8'),ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../rainviewer.js'),'utf8'),ctx);
for(const name of ['modelMutabakatiniYalanlayanKuruGozlem','computeExperimentalDecision'])vm.runInContext(extractFunction(html,name),ctx);
let checks=0;function ok(v,label){assert(v,label);checks++}
const raw=(source,mm,extra={})=>({kaynak:source,durum:'WET',damga:new Date(Date.now()-6*60000).toISOString(),taze:true,kapsam:true,kalite:null,mmSaat:mm,...extra});
let d=ctx.computeExperimentalDecision(35,raw('dwd',1.44),0);ok(d.experimentalPct===49&&d.delta===14,'Belfort existing .45 authority yields actual 49');ok(d.contribution.weight===.45,'no arbitrary weight increase');
d=ctx.computeExperimentalDecision(56,raw('mrms',.27),0);ok(d.experimentalPct===60&&d.delta===4,'Seattle 56 to60');
d=ctx.computeExperimentalDecision(95,raw('mrms',.27),0);ok(d.experimentalPct===95,'light wet never suppresses strong existing rain');
for(const source of ['mrms','dwd','h40b','h63']){
 for(const status of ['UNKNOWN','OUT_OF_COVERAGE','SOURCE_ERROR','STALE','NEARBY_WET']){
  d=ctx.computeExperimentalDecision(78,raw(source,0,{durum:status,kalite:13}),0);
  ok(!d||d.experimentalPct===78,source+' '+status+' no dry vote');
 }
}
for(const change of [{damga:null},{damga:'bad'},{damga:new Date(Date.now()-7200000).toISOString()},{damga:new Date(Date.now()+30000).toISOString()},{kapsam:false}]){
 d=ctx.computeExperimentalDecision(35,raw('dwd',1.44,change),0);ok(d===null,'missing/stale/future/outside decision fail closed');
}
const dry={durum:'DRY',kalite:90,uzamsal:{merkezGecerli:true,merkezIslak:false,ornekSayisi:9,cevreIslakOrani:0,islakNoktaSayisi:0,azamiMmSaat:0}};
d=ctx.computeExperimentalDecision(80,raw('h40b',0,dry),0);ok(d.experimentalPct===80&&d.contribution.weight===0,'satellite dry cannot veto meaningful rain');
ctx.heroKuruVetoBaglami={modelAnlamli:false};d=ctx.computeExperimentalDecision(40,raw('h40b',0,dry),0);ok(d.experimentalPct===28,'eligible satellite dry trace correction uses existing .30 gate');
ctx.heroKuruVetoBaglami={modelAnlamli:true};d=ctx.computeExperimentalDecision(80,raw('dwd',0,{...dry,kalite:null}),0);ok(d.experimentalPct===44,'valid direct dry authority can correct current model');
d=ctx.computeExperimentalDecision(40,raw('h63',null,{damga:new Date(Date.now()-35*60000).toISOString(),yalnizOlusum:true}),0);ok(d?.experimentalPct===42&&d.contribution.weight===.084,'H63 35minute valid product uses its40minute limit and existing age factor');
d=ctx.computeExperimentalDecision(35,raw('dwd',1.44),2);ok(d.experimentalPct===35&&d.contribution.weight===0,'no current observation spread into future horizon');
const rv=ctx.RainViewer;ok(rv.coord('47.6038','-122.3301').x===20,'production module accepts manual search strings');
for(const language of ['tr','en','de','ru']){ctx.activeLanguage=language;const d=ctx.computeExperimentalDecision(35,raw('dwd',1.44),0);d.actualDecisionUsed=true;d.umbrellaRecommended=true;const panel=rv.decisionPanel(d);ok(!/experimental|deneysel|gölge|shadow|experimentell|эксперимент/i.test(panel),language+' active labels truthful');ok(panel.includes('49/100')&&panel.includes('35 → 49'),language+' actual score unambiguous');}
// Mutation sensitivity: restoring the old display-only path must fail Belfort.
const modified=extractFunction(html,'computeExperimentalDecision').replace('const experimentalPct = merged.value;','const experimentalPct = base;');
vm.runInContext(modified,ctx);d=ctx.computeExperimentalDecision(35,raw('dwd',1.44),0);ok(d.experimentalPct!==49,'old display-only mutation detected by Belfort expected49');
console.log('ACTIVE PRECIP PASS',checks,'real production functions + dry/freshness/4 languages + mutation');
