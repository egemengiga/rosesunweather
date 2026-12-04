/* Narrow real-Chromium UI/persistence checks. No provider requests or weather suite. */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), out='/tmp/codex-v934';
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
  if(m.method==='Fetch.requestPaused'){const p=m.params;void send(p.request.url.startsWith(origin+'/')?'Fetch.continueRequest':'Fetch.failRequest',{requestId:p.requestId,...(p.request.url.startsWith(origin+'/')?{}:{errorReason:'BlockedByClient'})}).catch(()=>{});}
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
const {sample,NOW}=require('./nearby-satellite-v10.9.34.test.cjs');
const lat=40.3522,lon=27.9767;
const fixture=L.senaryoKur({tz:'Europe/Istanbul',lat,lon,istekMs:NOW,senaryoDeger:(param,ms,gun,t)=>({...t,temperature_2m:11.9,apparent_temperature:8.4,relative_humidity_2m:82,precipitation:0,rain:0,showers:0,snowfall:0,precipitation_probability:param==='ecmwf_ifs025'?8:param==='icon_seamless'?5:0,weather_code:3,cloud_cover:100,cloud_cover_low:100,cloud_cover_mid:100,cloud_cover_high:100,uv_index:0,wind_speed_10m:24.5,wind_gusts_10m:37.3,wind_direction_10m:45,pressure_msl:1027})});
async function main(){
 let test=false;
 server=http.createServer((req,res)=>{const n=new URL(req.url,'http://x').pathname.slice(1)||'index.html';if(n.includes('..')){res.writeHead(403);res.end();return}try{let b=fs.readFileSync(path.join(root,n));if(test&&n==='index.html')b=Buffer.from(b.toString().replace('<meta name="gh-environment" content="production">','<meta name="gh-environment" content="test">'));res.writeHead(200,{'Content-Type':n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':n.endsWith('.jpg')?'image/jpeg':n.endsWith('.webmanifest')?'application/manifest+json':n.endsWith('.svg')?'image/svg+xml':n.endsWith('.png')?'image/png':'text/html','Cache-Control':'no-cache'});res.end(b)}catch{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 profile=fs.mkdtempSync(path.join(os.tmpdir(),'gh-canli-v934-target-'));
 chrome=spawn('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
 fs.writeFileSync(out+'/browser-owner.json',JSON.stringify({pid:chrome.pid,parent:process.pid,profile}));
 let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{}await sleep(100)}assert(port);
 const a=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();connection=await connect(a.find(x=>x.type==='page').webSocketDebuggerUrl);const c=connection;
 const fx={lat,lon,simdiMs:NOW,yanitlar:fixture.yanitlar};
 await c.send('Page.addScriptToEvaluateOnNewDocument',{source:L.SAYFA_YARDIMCI+`
sayfaSahteSaat(${NOW});sayfaSaglayici(${JSON.stringify(fx)});
try{localStorage.setItem('gercek_hava_language','tr');localStorage.setItem('gh_yardim_gorulen','2026-09-25-15-gun-v1');localStorage.setItem('rsw_whatsnew_v10.9.06','seen');localStorage.setItem('rsw_whatsnew_v10.9.13_cikolata','seen');localStorage.setItem('last_selected_location',JSON.stringify({lat:${lat},lon:${lon},name:'Marmarakoy replay',source:'manual'}));}catch(_){}
`});
 await nav(c);await wait(c,`!!lastWeatherRenderSnapshot?.cache?.activeCurrent`,'full model fixture startup',12000);
 await wait(c,`!!document.getElementById('ghAnnouncement')?.open`,'preserved CANLI announcement',10000);await close(c);await sleep(300);
 await c.ev(`(()=>{const original=renderAiSummary;renderAiSummary=function(...args){window.__testContext=args[3];return original.apply(this,args)}})()`);
 const pull=()=>c.ev(`(()=>{const ctx=window.__testContext||{};const v=id=>document.getElementById(id)?.textContent||'';return {context:{finalScore:ctx.finalScore,practicalRainPct:ctx.practicalRainPct,forceNoUmbrella:ctx.forceNoUmbrella,umbrellaRecommended:ctx.umbrellaRecommended,rainIn0to6h:ctx.rainIn0to6h,rainIn6to12h:ctx.rainIn6to12h,modelRainVotes:ctx.modelRainVotes},hint:ctx.nearbySatelliteCaution,note:v('heroObservationNote'),panel:v('rainDecision'),action:v('finalDecisionText'),summary:v('aiWeatherSummary'),modelAmount:v('precip'),clothing:v('clothingContent'),banner:document.querySelector('meta[name="gh-environment"]').content,expected:translateUiText('Yerel yağış geçişleri olabilir.')}})()`);
 const update=async raw=>{await c.ev(`refreshPrecipObservationShadow(${lat},${lon},{force:true,earlyPromise:Promise.resolve(${JSON.stringify(raw)})})`);await sleep(300);return pull()};
 const before=await update({...sample,durum:'DRY',uzamsal:{...sample.uzamsal,islakNoktaSayisi:0,cevreIslakOrani:0}});
 ok(before.hint===false,'dry control has no satellite possibility');
 const after=await update(sample);
 ok(after.hint===true,'late arriving production nearby sample refreshes advice context');
 for(const n of ['note','panel','action','summary'])ok(after[n].includes(after.expected),'production '+n+' shows possibility');
 ok(after.note.includes('H40B')&&after.note.includes('3/9')&&after.note.includes('Q20'),'honest provider/spatial/quality retained');
 ok(!/Şu an yağış var|Kuvvetli Yağmur/.test(after.note),'no point wet claim');
 ok(JSON.stringify(before.context)===JSON.stringify(after.context),'same hourly model data numeric/umbrella/12h decisions unchanged');
 ok(before.modelAmount===after.modelAmount&&after.modelAmount.includes('0'),'model zero retained');
 ok(before.clothing===after.clothing,'clothing output unchanged');
 const localized=[];
 for(const lang of ['en','de','ru']){
  if(lang==='ru')await c.ev('ghRuSozluguYukle()');await c.ev(`applyLanguage('${lang}',{persist:false})`);await sleep(180);
  const q=await update(sample);for(const n of ['note','panel','action','summary'])ok(q[n].includes(q.expected),lang+' '+n+' consistent');
  ok(!/[çğışÇĞİŞ]/.test(q.note+q.action),lang+' no Turkish leak');localized.push({lang,...q});
 }
 await c.ev(`applyLanguage('tr',{persist:false})`);
 const stale=await update({...sample,damga:'2026-11-15T01:00:00Z'});
 ok(stale.hint===false&&!stale.action.includes(after.expected),'stale frame withdraws caution and restores model wording');
 await c.send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:1,mobile:false});
 await update(sample);await c.ev(`for(const id of ['ghHelpOverlay','ghSurumYenilikOverlay','ghCikolataDuyuruOverlay','ghRuscaDuyuruOverlay']){const e=document.getElementById(id);if(e){e.classList.remove('gh-acik');e.setAttribute('aria-hidden','true')}}`);const shot=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/nearby-production.png',Buffer.from(shot.data,'base64'));
 test=true;await c.send('Network.setBypassServiceWorker',{bypass:true});await nav(c);await wait(c,`!!lastWeatherRenderSnapshot?.cache?.activeCurrent`,'TEST fixture startup');
 await c.ev(`(()=>{const original=renderAiSummary;renderAiSummary=function(...args){window.__testContext=args[3];return original.apply(this,args)}})()`);
 const testResult=await update(sample);
 ok(!await c.ev(`typeof ghDuyuru!=='undefined'||!!document.getElementById('ghAnnouncement')`),'TEST popup/controller absent');
 ok(testResult.note.includes(testResult.expected)&&testResult.summary.includes(testResult.expected),'same presentation in TEST');
 ok(errors.length===0,'no uncaught errors in targeted UI replay');
 fs.writeFileSync(out+'/dom-results.json',JSON.stringify({checks,passed:nodeResult,before,after,localized,stale,testResult,errors,scope:'controlled fixtures, not recovered provider payload or physical field validation'},null,2));
 console.log('NEARBY DOM PASS',checks,'production/TEST real render; 4 languages; unchanged numeric decisions');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{
 if(connection){try{await connection.send('Browser.close')}catch{}connection.close()}
 if(chrome&&chrome.exitCode===null){await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)]);if(chrome.exitCode===null){chrome.kill('SIGTERM');await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)])}}
 if(server)await new Promise(r=>server.close(r));
 if(profile&&chrome?.exitCode!==null){fs.rmSync(profile,{recursive:true,force:true});fs.writeFileSync(path.join(out,'browser-cleanup.json'),JSON.stringify({pid:chrome.pid,exitCode:chrome.exitCode,signal:chrome.signalCode,profileRemoved:!fs.existsSync(profile)}))}
});
