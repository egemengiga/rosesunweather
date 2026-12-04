const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../rainviewer.js'),'utf8');
function load(origin='https://test.rosesunweather.com',env='test'){

 const c={document:{getElementById:()=>null,head:{appendChild(){}},createElement:()=>({}),querySelector:q=>({content:q.includes('environment')?env:q.includes('precip-decision')?'active':'abcdef1'}),documentElement:{lang:'tr'}},location:{origin,hostname:new URL(origin).hostname},Date,Map,URL,performance,console,setTimeout,clearTimeout,AbortController,TextDecoder,Blob};
 vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../reality-precip.js'),'utf8'),c);vm.runInContext(source,c);return c;
}
let n=0;function ok(v,label){assert(v,label);n++}
const c=load(),A=c.RainViewer,R=c.RealityPrecip;
ok(!!load('https://rosesunweather.com','production').RainViewer,'approved production active');
ok(!load('https://other.example','production').RainViewer,'other production origin fail closed');
ok(!load(undefined,'production').RainViewer,'TEST origin with production stamp fail closed');
ok(JSON.stringify(A.coord('47.6038','-122.3301'))===JSON.stringify(A.coord(47.6038,-122.3301)),'Seattle manual-search strings normalize to same pixel');
ok(JSON.stringify(A.coord('47.6380','6.8629'))===JSON.stringify(A.coord(47.6380,6.8629)),'Belfort string normalizes');
ok(JSON.stringify(A.coord('41.1816','41.8217'))===JSON.stringify(A.coord(41.1816,41.8217)),'Artvin string normalizes');
for(const v of [null,true,false,'',' ','0x2a',[],{},undefined,NaN,Infinity])ok(A.coord(v,0)===null,'invalid coordinate must not coerce to zero: '+String(v));
let p=A.coord(40.3974352,27.7909871);ok(p.x===73&&p.y===48&&p.px===225&&p.py===69,'actual Erdek pixel not tile center');
ok(A.coord(90,0)===null&&A.coord(null,0)===null,'poles/null rejected');
ok(A.coord(0,180).x===0&&A.coord(0,-180).x===0,'antimeridian wrap');
for(const [lat,lon] of [[35.68,139.69],[40.7,-74],[-33.86,151.2],[71.3,-156.8],[64.18,-51.7]]){p=A.coord(lat,lon);ok(p.x>=0&&p.x<128&&p.y>=0&&p.y<128&&p.px<256&&p.py<256,'global geometry '+lat)}
ok(A.dbz(new Uint8Array([81,197,232,255]),0)===17,'official opaque rain palette');
ok(A.dbz(new Uint8Array([0,0,0,0]),0)===null,'transparent is nodata/unknown not dry');
ok(A.dbz(new Uint8Array([1,2,3,255]),0)===null,'unknown colour not invented reflectivity');
const wet=Array(9).fill(30);
ok(!A.classify(17,Array(9).fill(17),17).supported,'Erdek weak signal not definite point rain');
ok(!A.classify(null,wet,30).supported,'neighbors never replace missing center');
ok(!A.classify(30,wet,null).supported,'moderate single frame not enough');
ok(!A.classify(40,[null,null,null,null,40,null,null,null,null],40).supported,'isolated strong clutter rejected');
ok(A.classify(30,wet,20).supported,'spatial and temporal supported radar');
ok(A.classify(40,wet,null).supported,'broad strong echo not suppressed waiting second frame');
const base={kaynak:'h40b',durum:'DRY',mmSaat:0,damga:new Date().toISOString(),taze:true,kapsam:true,kalite:100,uzamsal:{merkezGecerli:true,merkezIslak:false,ornekSayisi:9,islakNoktaSayisi:0,cevreIslakOrani:0,azamiMmSaat:0}},radar={...A.classify(30,wet,20),frame:Date.now()/1000-600,ageMinutes:10};
ok(R.adaptor(base).status==='available'&&R.adaptor(base).wet===false,'radar-wet versus satellite-dry control has valid fresh dry evidence');
const chosen=A.choose(base,radar);ok(chosen.kaynak==='rainviewer'&&chosen.durum==='WET','Core3/satellite dry does not veto qualified radar');
const a=R.adaptor(chosen);ok(a.sourceType==='radar'&&a.wet===true&&a.intensityClass==='unknown'&&a.rainRateMmH===null,'no fabricated intensity/mm');
ok(R.heroKanitiniCoz(a,{modelPrecipMm:0})?.solid===true,'actual current hero authority with zero model');
for(const status of ['STALE','OUT_OF_COVERAGE','UNKNOWN','SOURCE_ERROR'])ok(A.choose(base,{status}).kaynak==='h40b',status+' retains existing fallback');
ok(A.choose(base,{...radar,ageMinutes:21}).kaynak==='h40b','stale signal cannot win');
ok(A.choose(base,{...radar,ageMinutes:-1}).kaynak==='h40b','future signal cannot win');
ok(A.choose({kaynak:'dwd',durum:'WET',damga:new Date(Date.now()-7200000).toISOString(),taze:true},radar).kaynak==='rainviewer','stale cached national source cannot block fresh radar');
ok(A.revalidateNative({kaynak:'dwd',durum:'WET',damga:'bad',taze:true}).durum==='UNKNOWN','unknown native time is not fresh');
ok(A.revalidateNative({kaynak:'dwd',durum:'WET',damga:new Date(Date.now()+30000).toISOString(),taze:true}).durum==='UNKNOWN','future native time rejected');
ok(A.choose({kaynak:'dwd',durum:'WET',mmSaat:8,damga:new Date().toISOString(),taze:true,kapsam:true},radar).mmSaat===8,'native strong observation retained no double vote');
ok(A.choose({kaynak:'dwd',durum:'DRY',damga:new Date().toISOString(),taze:true,kapsam:true},radar).kaynak==='dwd','native ground/radar conflict retained for comparison');
ok(A.panel({...base,rainviewerEvidence:radar}).includes('RainViewer'),'visible attribution in existing details');
for(const [centerDbz,band] of [[74,'65–74'],[75,'75–95']])ok(A.panel({...base,rainviewerEvidence:{...radar,centerDbz}}).includes(band+' dBZ'),'repeated official colour displays band, not false precision '+band);
const mapEvidence={status:'WET',supported:true,frame:Date.now()/1000-60,ageMinutes:1,host:'https://tilecache.rainviewer.com',path:'/v2/radar/test'};
// v10.9.38 contract (maintainer 15633): fresh national radar rasters keep the map;
// a selected satellite estimate no longer hides the RainViewer radar map.
for(const source of ['dwd','mrms','eccc'])ok(A.overlay({kaynak:source,durum:'WET',damga:new Date().toISOString(),taze:true,kapsam:true,kalite:100,mmSaat:1,rainviewerEvidence:mapEvidence})===null,source+' selected national radar map retained instead of RV overlay');
for(const source of ['h40b','h63']){const o=A.overlay({kaynak:source,durum:'WET',damga:new Date().toISOString(),taze:true,kapsam:true,kalite:100,mmSaat:1,rainviewerEvidence:mapEvidence});ok(o?.kimlik==='rainviewer'&&o.gorselOnly===true,source+' satellite decision keeps RV as labelled visual map');}
ok(A.overlay({kaynak:'rainviewer',durum:'WET',damga:new Date().toISOString(),taze:true,kapsam:true,rainviewerEvidence:mapEvidence})?.maxNativeZoom===7,'selected RV map uses supported native zoom');
ok(A.overlay({kaynak:'rainviewer',rainviewerEvidence:{...mapEvidence,frame:Date.now()/1000-1260}})===null,'cached display age cannot disguise stale map frame');
ok(A.overlay({kaynak:'rainviewer',rainviewerEvidence:{...mapEvidence,frame:Date.now()/1000+60}})===null,'future map frame rejected');

// Independent mutation: remove spatial requirement; isolated clutter must fail.
const mutated=source.replace('center>=20&&wet>=5&&','center>=20&&wet>=0&&');
const m=load();vm.runInContext(mutated,m);ok(m.RainViewer.classify(40,[40,null,null,null,null,null,null,null,null],40).supported,'mutation activated');
async function timingChecks(){
 for(const [label,offset,expected] of [['stale',-1260,'STALE'],['future',60,'UNKNOWN']]){
  const v=load();let calls=0;
  v.fetch=async()=>{calls++;return new Response(JSON.stringify({host:'https://tilecache.rainviewer.com',radar:{past:[{time:Date.now()/1000+offset-600,path:'/v2/radar/older'},{time:Date.now()/1000+offset,path:'/v2/radar/newest'}]}}))};
  const r=await v.RainViewer.read(40.3974352,27.7909871);
  ok(r.status===expected,label+' actual read status');ok(calls===1,label+' no tile fetch and no historical substitution');
 }
 const v=load();let calls=0;v.fetch=async()=>{calls++;throw Error('offline')};
 const r=await v.RainViewer.read(40,28),again=await v.RainViewer.read(40,28);
 ok(r.status==='SOURCE_ERROR'&&again.status==='SOURCE_ERROR','offline is unavailable not dry');ok(calls===1,'backoff prevents repeated failed metadata fetch');
 const alt=load(),AR=alt.RealityPrecip;let alternativeCalls=0;
 AR._okuH63=async()=>{alternativeCalls++;return {kaynak:'h63',durum:'WET',damga:new Date().toISOString(),taze:true,kapsam:true,kalite:null,yalnizOlusum:true,mmSaat:null}};
 const low={kaynak:'h40b',durum:'NEARBY_WET',damga:new Date().toISOString(),taze:true,kapsam:true,kalite:13,mmSaat:0};
 let selected=await alt.RainViewer.selectAlternative(low,{status:'UNKNOWN'},41.1816,41.8217);
 ok(selected.kaynak==='h63'&&selected.alternativeEvidence.quality===13,'Artvin invalid-quality H40B permits existing regional H63 alternative');
 await alt.RainViewer.selectAlternative(low,{status:'UNKNOWN'},41.1816,41.8217);ok(alternativeCalls===1,'alternative reader coalesced by coordinate/cache');
 selected=await alt.RainViewer.selectAlternative({...low,kalite:36},{status:'UNKNOWN'},41.1816,41.8217);ok(selected.kaynak==='h40b'&&alternativeCalls===1,'valid nearby source does not trigger redundant satellite scan');
 const dryAlt=load();dryAlt.RealityPrecip._okuH63=async()=>({kaynak:'h63',durum:'DRY',damga:new Date().toISOString(),taze:true,kapsam:true,kalite:null,yalnizOlusum:true,mmSaat:null});
 selected=await dryAlt.RainViewer.selectAlternative(low,{status:'UNKNOWN'},41.1816,41.8217);ok(selected.kaynak==='h40b','secondary satellite dry does not erase weak wet vicinity');
 for(const [reader,properties] of [['_okuH40b',{Instantaneous_rain_rate:-99,Quality_index:-99}],['_okuEccc',{value:-99,class:'NoData'}],['_okuDwd',{GRAY_INDEX:-9999}]]){
  const transport=load(),stamp=new Date(Date.now()-300000).toISOString();
  transport.fetch=async url=>String(url).includes('GetCapabilities')
    ?new Response('<WMS_Capabilities><Layer><Name>h40b</Name><Dimension name="time" default="'+stamp+'">'+stamp+'</Dimension></Layer></WMS_Capabilities>')
    :new Response(JSON.stringify({type:'FeatureCollection',features:[{properties}]}),{headers:{'content-type':'application/json'}});
  const value=await transport.RealityPrecip[reader](40,30);
  ok(value.durum==='UNKNOWN',reader+' negative fill is UNKNOWN, not DRY');
 }
 for(const [reader,properties,expected] of [['_okuH40b',{Instantaneous_rain_rate:0,Quality_index:100},'DRY'],['_okuH40b',{Instantaneous_rain_rate:1.44,Quality_index:100},'WET'],['_okuEccc',{value:1.44,class:'Rain'},'WET'],['_okuDwd',{GRAY_INDEX:.12},'WET']]){
  const transport=load(),stamp=new Date(Date.now()-300000).toISOString();
  transport.fetch=async url=>String(url).includes('GetCapabilities')
    ?new Response('<WMS_Capabilities><Layer><Name>h40b</Name><Dimension name="time" default="'+stamp+'">'+stamp+'</Dimension></Layer></WMS_Capabilities>')
    :new Response(JSON.stringify({type:'FeatureCollection',features:[{properties:{...properties,TIME:stamp,time:stamp}}]}),{headers:{'content-type':'application/json'}});
  const value=await transport.RealityPrecip[reader](43.65,-79.38);
  ok(value.durum===expected,reader+' valid nonnegative sample preserved '+expected);
  ok(value.mmSaat===(expected==='DRY'?0:1.44),reader+' valid amount unchanged');
 }
 ok(A.revalidateNative({kaynak:'h40b',durum:'DRY',mmSaat:-99,kalite:-99,damga:new Date().toISOString(),taze:true}).durum==='UNKNOWN','old cached sentinel not a dry observation');
 console.log('RainViewer targeted PASS',n,'(isolated-clutter mutation caught; actual freshness/backoff path checked)');
}
timingChecks().catch(e=>{console.error(e);process.exitCode=1});
