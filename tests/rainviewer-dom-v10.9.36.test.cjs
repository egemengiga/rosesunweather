/* Narrow real-Chromium UI/persistence checks. No provider requests or weather suite. */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), out=process.env.GH_RV_EVIDENCE_DIR||path.join(os.tmpdir(),'rv36-evidence-'+require('node:crypto').randomUUID());
// Evidence is retained output, not a Chrome profile for the orphan sweeper.
fs.mkdirSync(out,{recursive:true});
const network=process.env.RV_NETWORK==='1',fixtureDir=path.join(root,'tests/fixtures/rainviewer-v10.9.36');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const nodeResult=[], errors=[];
const firstDay='2026-11-14', secondDay='2026-11-15';
const record=(count,day=firstDay)=>({schema:2,version:'external-use-v10.9.30',day,count});
let checks=0,phase='prod',broken=false,chrome,server,profile,origin,connection;
const ok=(value,label)=>{assert(value,label);checks++;nodeResult.push(label);};
const countExpr=`new Promise((resolve,reject)=>{const q=indexedDB.open('rosesun-announcements',1);q.onupgradeneeded=()=>q.result.createObjectStore('shows');q.onerror=()=>reject(q.error);q.onsuccess=()=>{const d=q.result,t=d.transaction('shows'),g=t.objectStore('shows').get('external-use-v10.9.30');g.onsuccess=()=>resolve(g.result?.count??0);t.oncomplete=()=>d.close();};})`;
const putExpr=value=>`new Promise((resolve,reject)=>{const q=indexedDB.open('rosesun-announcements',1);q.onupgradeneeded=()=>q.result.createObjectStore('shows');q.onsuccess=()=>{const d=q.result,t=d.transaction('shows','readwrite');t.objectStore('shows').put(${JSON.stringify(value)},'external-use-v10.9.30');t.oncomplete=()=>{d.close();resolve(true)};t.onerror=()=>reject(t.error)};})`;
async function connect(url){
 const ws=new WebSocket(url);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const pending=new Map();
 const send=(method,params={})=>new Promise((r,j)=>{const n=++id,t=setTimeout(()=>{pending.delete(n);j(Error(method+' timeout'))},15000);pending.set(n,{r,j,t});ws.send(JSON.stringify({id:n,method,params}));});
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const h=pending.get(m.id);pending.delete(m.id);clearTimeout(h.t);m.error?h.j(Error(m.error.message)):h.r(m.result)}
  if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
  if(m.method==='Fetch.requestPaused'){
    const p=m.params,u=p.request.url;let body=null,mime='image/png';
    if(!network&&u.startsWith('https://api.rainviewer.com/')){body=fs.readFileSync(path.join(fixtureDir,'metadata.json'));mime='application/json'}
    if(!network&&u.startsWith('https://tilecache.rainviewer.com/'))body=fs.readFileSync(path.join(fixtureDir,u.includes('/coverage/')?'erdek-coverage.png':'erdek-radar-0730.png'));
    const action=body?send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:mime},{name:'Access-Control-Allow-Origin',value:'*'}],body:body.toString('base64')}):
      (u.startsWith(origin+'/')||(network&&/^https:\/\/(api|tilecache)\.rainviewer\.com\//.test(u)))?send('Fetch.continueRequest',{requestId:p.requestId}):send('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'});
    void action.catch(()=>{});
  }
 };
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 return {send,ev,close:()=>ws.close()};
}
async function wait(c,expr,label,ms=8000){for(let i=0;i<ms/100;i++){try{if(await c.ev(expr))return;}catch{}await sleep(100)}throw Error('wait '+label)}
async function nav(c,url=origin+'/'){await c.send('Page.navigate',{url});await wait(c,`document.readyState==='complete' && typeof getWeather==='function'`,'ready');await sleep(250)}
const isOpen=`!!document.getElementById('ghAnnouncement')?.open`;
async function close(c){await c.ev(`document.querySelector('#ghAnnouncement button')?.click()`);await sleep(120)}

const L=require('./lib/uzun-vade-ortak.cjs');
const lat=40.3974352,lon=27.7909871,NOW=network?Date.now():1794717300000;
const fixture=L.senaryoKur({tz:'Europe/Istanbul',lat,lon,istekMs:NOW,senaryoDeger:(p,ms,d,t)=>({...t,temperature_2m:12.3,apparent_temperature:8.3,precipitation:0,rain:0,showers:0,snowfall:0,precipitation_probability:0,weather_code:3,cloud_cover:100,wind_speed_10m:24.9,wind_gusts_10m:34.8})});
async function main(){
 fs.mkdirSync(out,{recursive:true});const packageRoot=path.join(out,'package'),zip=path.join(out,'test-package.zip');
 execFileSync('bash',['deploy_all.sh'],{cwd:root,env:{...process.env,GH_DEPLOY_TARGET:'test',GH_DEPLOY_DRY_RUN:'1',GH_TEST_ZIP_CIKTI:zip},stdio:'pipe'});
 execFileSync('python3',['-c','import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',zip,packageRoot]);
 server=http.createServer((req,res)=>{let n=new URL(req.url,'http://x').pathname.slice(1)||'index.html';try{if(n.includes('..'))throw Error();const b=fs.readFileSync(path.join(packageRoot,n));res.writeHead(200,{'Content-Type':n.endsWith('.js')?'text/javascript':n.endsWith('.webmanifest')?'application/manifest+json':n.endsWith('.png')?'image/png':n.endsWith('.css')?'text/css':n.endsWith('.svg')?'image/svg+xml':n.endsWith('.jpg')?'image/jpeg':'text/html','Cache-Control':'no-cache'});res.end(b)}catch{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 profile=fs.mkdtempSync(path.join(os.tmpdir(),'gh-canli-v936-target-'));
 chrome=spawn('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
 fs.writeFileSync(out+'/browser-owner.json',JSON.stringify({pid:chrome.pid,parent:process.pid,profile}));
 let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{}await sleep(100)}assert(port);
 const a=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();connection=await connect(a.find(x=>x.type==='page').webSocketDebuggerUrl);const c=connection;
 await c.send('Page.addScriptToEvaluateOnNewDocument',{source:L.SAYFA_YARDIMCI+(network?'':`sayfaSahteSaat(${NOW});`)+`sayfaSaglayici(${JSON.stringify({lat,lon,simdiMs:NOW,yanitlar:fixture.yanitlar})});try{localStorage.setItem('gercek_hava_language','tr');localStorage.setItem('gh_precip_observation_mode','experimental-active');localStorage.setItem('last_selected_location',JSON.stringify({lat:${lat},lon:${lon},name:'Erdek replay',source:'manual'}));}catch(_){}`});
 await nav(c);await wait(c,`!!lastWeatherRenderSnapshot?.cache?.activeCurrent && !!window.RainViewer`,'TEST fixture startup',12000);await sleep(1400);await wait(c,`document.readyState==='complete'&&!!window.RainViewer`,'SW settled',8000);
 ok(await c.ev(`document.querySelector('meta[name="gh-environment"]').content==='test'`),'packaged TEST environment');
 ok(!await c.ev(`typeof ghDuyuru!=='undefined'||!!document.getElementById('ghAnnouncement')`),'TEST no announcement');
 const measured=await c.ev(`(async()=>{const a=await RainViewer.read(${lat},${lon});const first={...RainViewer.stats};const b=await Promise.all([RainViewer.read(${lat},${lon}),RainViewer.read(${lat},${lon})]);return {a,first,after:{...RainViewer.stats},repeated:b}})()`);
 ok(measured.a.tile?.px===225&&measured.a.tile?.py===69,'browser real Erdek pixel');
 ok(!['SOURCE_ERROR'].includes(measured.a.status),network?'real browser HTTPS CORS and PNG decode':'browser replay archived PNG/CORS response handling');
 ok(measured.first.requests===measured.after.requests&&measured.first.decodes===measured.after.decodes,'repeat concurrent reads zero extra fetch/decode');
 await c.ev(`(()=>{const f=renderFinalDecision;renderFinalDecision=function(...args){window.__finalArgs=args;return f(...args)};const s=renderAiSummary;renderAiSummary=function(...args){window.__activeCtx=args[3];return s(...args)}})()`);
 const dryRaw={kaynak:'h40b',durum:'DRY',damga:new Date(NOW).toISOString(),yasDakika:0,taze:true,kapsam:true,kalite:80,mmSaat:0,uzamsal:{merkezGecerli:true,merkezIslak:false,islakNoktaSayisi:0,ornekSayisi:9,komsulukKm:25,cevreIslakOrani:0}};
 await c.ev(`refreshPrecipObservationShadow(${lat},${lon},{force:true,earlyPromise:Promise.resolve(${JSON.stringify(dryRaw)})})`);await sleep(150);
 const dryPresentation=await c.ev(`({main:document.getElementById('rainDecision').textContent,summary:document.getElementById('aiWeatherSummary').textContent})`);
 ok(!/Core 3|model|uydu|radar|ensemble/i.test(dryPresentation.main+dryPresentation.summary),'dry main/summary has no source debate');
 const raw={kaynak:'rainviewer' ,tur:'radar',durum:'WET',damga:new Date(NOW).toISOString(),yasDakika:0,taze:true,kapsam:true,kalite:null,mmSaat:null,yalnizOlusum:true,dogrudanTeyit:{durum:'DIRECT_WET'},uzamsal:{islakNoktaSayisi:9,ornekSayisi:9,cevreIslakOrani:1,komsulukKm:2},rainviewerEvidence:{status:'WET',supported:true,frame:NOW/1000,ageMinutes:0,centerDbz:30,wetPixels:9,samples:9}};
 await c.ev(`refreshPrecipObservationShadow(${lat},${lon},{force:true,earlyPromise:Promise.resolve(${JSON.stringify(raw)})})`);await sleep(200);
 const pull=()=>c.ev(`(()=>{const txt=id=>document.getElementById(id)?.textContent||'';return {condition:txt('conditionText'),main:txt('rainDecision'),summary:txt('aiWeatherSummary'),details:txt('precipObservationContent'),noteHidden:getComputedStyle(document.getElementById('heroObservationNote')).display==='none',semanticHidden:getComputedStyle(document.getElementById('conditionSemanticNote')).display==='none',model:txt('precip'),finalVisible:!document.getElementById('finalDecisionContainer').classList.contains('hidden'),finalAdvice:txt('finalDecisionText'),forceNoUmbrella:window.__activeCtx?.forceNoUmbrella,actual:window.__activeCtx?.practicalRainPct,decision:lastExperimentalDecision}})()`);
 const rendered=await pull(); fs.writeFileSync(out+"/browser-progress.json",JSON.stringify({rendered,measured},null,2));
 ok(/yağış|yağmur|çisele/i.test(rendered.condition),'real current renderer overrides dry Core3 with qualified radar');
 ok(rendered.model.includes('0'),'model amount not fabricated from echo');
 ok(rendered.finalVisible&&rendered.forceNoUmbrella===false,'qualified occurrence-only radar produces visible cautious advice, no hard no-umbrella');
 ok(rendered.decision?.actualDecisionUsed===true&&rendered.actual===rendered.decision.experimentalPct&&rendered.actual!==rendered.decision.baselinePct,'observation merged score really reaches main decision context');
 ok(!/deneysel|gölge|yalnız test/i.test(rendered.details),'active details have no experimental/shadow labels');
 ok(rendered.noteHidden&&rendered.semanticHidden,'technical main notes visually hidden');
 ok(!/Core 3|RainViewer|H40B|dBZ|Q[0-9]|Uydu yakın|yer radarı/.test(rendered.main+rendered.summary),'main advice/summary source debate absent');
 ok(rendered.details.includes('RainViewer')&&rendered.details.includes('Mozaik'),'details preserved in existing card');
 const belfort=await c.ev(`(()=>{const args=[...window.__finalArgs];const observation={kaynak:'dwd',tur:'radar',durum:'WET',damga:new Date().toISOString(),yasDakika:0,taze:true,kapsam:true,kalite:null,mmSaat:1.44,uzamsal:{merkezGecerli:true,merkezIslak:true,islakNoktaSayisi:7,ornekSayisi:9,cevreIslakOrani:7/9,komsulukKm:25}};lastWeatherPos.precipObservation=observation;args[0]={...args[0],score:60,weightedRainPct:50,weightedDryPct:50,rainVotes:2,healthyModels:3,modelRainMajority:true,disagreementPenalty:0};args[1]={...args[1],score:40,metrics:{...args[1].metrics,maxPrecip:.2}};args[3]={...args[3],first:null,maxPrecip:.2,maxPracticalPrecip:.2,score:0,traceOnlyPeriod:true,shouldShowFull:false};args[8]={...args[8],currentPrecipitation:.2,currentPracticalPrecipitation:.2,traceRainCaution:false};renderFinalDecision(...args);return {context:window.__activeCtx,decision:lastExperimentalDecision,visible:!document.getElementById('finalDecisionContainer').classList.contains('hidden'),advice:document.getElementById('finalDecisionText').textContent}})()`);
 ok(belfort.decision.baselinePct===35&&belfort.decision.experimentalPct===49&&belfort.context.practicalRainPct===49,'Belfort normalized same inputs35 to49 applied in real renderer');
 ok(belfort.decision.contribution.weight===.45,'Belfort weight unchanged');
 ok(belfort.context.umbrellaRecommended===true&&belfort.visible&&belfort.advice.includes('Şemsiye'),'fresh observed1.44 affects actual visible advice through existing .5 threshold');
 await c.ev(`refreshPrecipObservationShadow(${lat},${lon},{force:true,earlyPromise:Promise.resolve(${JSON.stringify(raw)})})`);await sleep(120);
 const locales=[];
 for(const lang of ['en','de','ru']){if(lang==='ru')await c.ev('ghRuSozluguYukle()');await c.ev(`applyLanguage('${lang}',{persist:false})`);await c.ev(`renderPrecipObservationPanel(lastWeatherPos.precipObservation,${lat},${lon})`);await sleep(100);const q=await pull();ok(!/[çğışÇĞİŞ]/.test(q.details),'radar detail '+lang+' translated');locales.push({lang,...q})}
 const locations=[['Samsun',41.2867,36.33],['Rize',41.0255,40.5177],['Fatsa',41.03,37.5],['Ordu',40.9862,37.8797],['Of',40.9446,40.2675],['New York',40.7128,-74.006],['Tokyo',35.6762,139.6503],['Sidney',-33.8688,151.2093],['Moskova',55.7558,37.6173],['Bremen',53.0793,8.8017],['Dakar (Senegal)',14.7167,-17.4677],['Rio de Janeiro',-22.9068,-43.1729]];
 const globalReads=[];
 for(const [name,la,lo] of (process.env.RV_GLOBAL==='1'&&network?locations:[])){const q=await c.ev(`(async()=>{const before={...RainViewer.stats};const radar=await RainViewer.read(${la},${lo});return {radar,existingRegionalRoute:RealityPrecip._siraAdlari(${la},${lo}),before,after:{...RainViewer.stats}}})()`);globalReads.push({name,lat:la,lon:lo,...q});ok(q.radar.status!=='DRY',name+' missing radar never dry vote');}
 if(globalReads.length)fs.writeFileSync(out+'/global-radar.json',JSON.stringify(globalReads,null,2));
 for(const [width,height] of [[360,800],[800,360],[1440,900]]){await c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await c.ev(`for(const id of ['ghHelpOverlay','ghSurumYenilikOverlay','ghCikolataDuyuruOverlay','ghRuscaDuyuruOverlay']){const e=document.getElementById(id);if(e){e.classList.remove('gh-acik');e.setAttribute('aria-hidden','true')}}`);const shot=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+`/simple-${width}.png`,Buffer.from(shot.data,'base64'));}
 ok(errors.length===0,'no uncaught UI errors');
 fs.writeFileSync(out+'/browser-results.json',JSON.stringify({checks,passed:nodeResult,measured,rendered,belfort,locales,globalReads,errors,scope:network?'real Chromium CORS reads + controlled forecast replay; not physical field validation':'offline archived PNG + controlled forecast/render replay; not live network or physical field validation'},null,2));
 console.log('RV DOM PASS',checks,'network',network,'evidence',out,JSON.stringify(measured));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{
 if(connection){try{await connection.send('Browser.close')}catch{}connection.close()}
 if(chrome&&chrome.exitCode===null){await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)]);if(chrome.exitCode===null){chrome.kill('SIGTERM');await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)])}}
 if(server)await new Promise(r=>server.close(r));
 if(profile&&chrome?.exitCode!==null){fs.rmSync(profile,{recursive:true,force:true});fs.writeFileSync(out+'/browser-cleanup.json',JSON.stringify({pid:chrome.pid,exitCode:chrome.exitCode,signal:chrome.signalCode,profileRemoved:!fs.existsSync(profile)}))}
});
