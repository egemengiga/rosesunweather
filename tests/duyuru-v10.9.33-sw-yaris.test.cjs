/* Narrow real-Chromium UI/persistence checks. No provider requests or weather suite. */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), out='/tmp/codex-v933';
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
async function cleanupBrowser(){
 if(connection){try{await connection.send('Browser.close')}catch{}connection.close();connection=null}
 if(chrome&&chrome.exitCode===null)await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)]);
 if(chrome&&chrome.exitCode===null){chrome.kill('SIGTERM');await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)])}
 if(profile&&chrome?.exitCode!==null){fs.rmSync(profile,{recursive:true,force:true});fs.appendFileSync(out+'/cleanup.jsonl',JSON.stringify({pid:chrome.pid,exitCode:chrome.exitCode,profileRemoved:!fs.existsSync(profile)})+'\n')}
 chrome=null;profile=null;
}
async function scenario(bad,delay){
 const old=path.join(fs.readFileSync(out+'/backup.txt','utf8').trim(),'prod/webroot');
 const oldHtml=fs.readFileSync(old+'/index.html','utf8');
 const proposed=oldHtml.replaceAll('v10.9.31','v10.9.33').replaceAll('?v=10.9.31','?v=10.9.33').replaceAll('gh_sw_reloaded_v10_9_31','gh_sw_reloaded_v10_9_33');
 phase='old';let navCount=0;const requests=[];
 server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');let n=decodeURIComponent(u.pathname).replace(/^\//,'')||'index.html';
  if(n.includes('..')){res.writeHead(403);res.end();return}
  const active=phase;
  if(n==='service-worker.js'||n==='index.html')requests.push({path:req.url,phase:active,mode:req.headers['sec-fetch-mode'],at:Date.now()});
  if(active!=='old'&&n==='index.html'&&req.headers['sec-fetch-mode']==='navigate'){
   navCount++;
   if(navCount>1)await sleep(350); // Network navigation commit gap; old renderer is still alive.
  }
  if(active!=='old'&&n==='service-worker.js')await sleep(delay);
  const dir=active==='old'?old:root;
  try{
   let b=fs.readFileSync(path.join(dir,n));
   if(n==='service-worker.js'&&u.searchParams.get('v')==='10.9.31')b=fs.readFileSync(old+'/'+n);
   if(active==='candidate'&&bad){if(n==='index.html')b=Buffer.from(proposed);else if(n==='duyuru-v10.9.30.js')b=fs.readFileSync(old+'/'+n);}
   res.writeHead(200,{'Content-Type':n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':n.endsWith('.jpg')?'image/jpeg':n.endsWith('.webmanifest')?'application/manifest+json':'text/html','Cache-Control':'no-cache'});res.end(b);
  }catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 profile=fs.mkdtempSync(path.join(os.tmpdir(),'gh-canli-v933-upgrade-'));
 chrome=spawn('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
 fs.writeFileSync(out+`/owner-${bad?'old':'fixed'}.json`,JSON.stringify({pid:chrome.pid,parent:process.pid,profile}));
 let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{}await sleep(100)}assert(port);
 const a=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();connection=await connect(a.find(x=>x.type==='page').webSocketDebuggerUrl);const c=connection;
 // Observe native showModal; never call a popup/refresh controller manually.
 // Delay REAL decoded images to the controllerchange->navigation gap. This
 // reproduces a legal slow-image/fast-SW scheduling order, not a fake modal.
 await c.send('Page.addScriptToEvaluateOnNewDocument',{source:`
  try{localStorage.setItem('gercek_hava_language','tr');localStorage.setItem('gh_yardim_gorulen','2026-09-25-15-gun-v1');localStorage.setItem('last_selected_location',JSON.stringify({lat:40.3522,lon:27.9767,name:'Bandırma',source:'manual'}));}catch(_){}
  const evt=(kind)=>{const t=JSON.parse(sessionStorage.getItem('__events')||'[]');t.push({kind,at:Date.now(),origin:performance.timeOrigin,controller:navigator.serviceWorker.controller?.scriptURL,pending:window.__ghSurumYenilemesiBekliyor});sessionStorage.setItem('__events',JSON.stringify(t))};evt('document-start');navigator.serviceWorker.addEventListener('controllerchange',()=>evt('controllerchange'));window.addEventListener('load',()=>evt('load'));
  const show=HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal=function(...args){const result=show.apply(this,args);if(this.id==='ghAnnouncement'){const t=JSON.parse(sessionStorage.getItem('__trace')||'[]');t.push({color:this.dataset.artwork,timeOrigin:performance.timeOrigin,title:document.title,pending:!!window.__ghSurumYenilemesiBekliyor});sessionStorage.setItem('__trace',JSON.stringify(t))}return result};
  const decode=HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode=async function(...args){await decode.apply(this,args);if(document.title.includes('v10.9.33')&&!sessionStorage.getItem('gh_sw_reloaded_v10_9_33')){const until=performance.now()+8000;while(!sessionStorage.getItem('gh_sw_reloaded_v10_9_33')&&performance.now()<until)await new Promise(r=>setTimeout(r,10));}};
 `});
 await nav(c);await wait(c,isOpen,'old v31 startup');
 await wait(c,`!!navigator.serviceWorker.controller&&navigator.serviceWorker.controller.scriptURL.includes('10.9.31')`,'old controller');
 await close(c);await sleep(700);await wait(c,`document.readyState==='complete'&&typeof getWeather==='function'`,'old SW reload');
 const cachesBefore=await c.ev('caches.keys()');ok(cachesBefore.includes('gercek-hava-v10-9-31'),'real v31 old cache exists');
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // Only fixture setup: existing profile/cache/selected location, unused daily slot.
 await c.ev(putExpr({schema:2,version:'external-use-v10.9.30',day,count:0}));
 await c.ev(`sessionStorage.setItem('__trace','[]')`);
 phase='candidate';await c.send('Page.navigate',{url:origin+'/'});
 try { await wait(c,`!!navigator.serviceWorker.controller&&navigator.serviceWorker.controller.scriptURL.includes('10.9.33')&&sessionStorage.getItem('gh_sw_reloaded_v10_9_33')==='1'`,'actual new SW + automatic reload',15000); } catch(error) { const debug=await c.ev(`(async()=>({title:document.title,controller:navigator.serviceWorker.controller?.scriptURL,keys:Object.keys(sessionStorage),trace:sessionStorage.getItem('__trace'),events:sessionStorage.getItem('__events'),pending:window.__ghSurumYenilemesiBekliyor,help:document.getElementById('ghHelpOverlay')?.className,scriptKeys:[...document.scripts].map(x=>x.textContent).filter(x=>x.includes('const reloadKey')).map(x=>x.match(/const reloadKey = [^;]+/)[0]),regs:await navigator.serviceWorker.getRegistrations().then(a=>a.map(r=>({active:r.active?.scriptURL,installing:r.installing?.state,waiting:r.waiting?.state}))) }))()`);fs.writeFileSync(out+'/debug.json',JSON.stringify({bad,navCount,debug,errors,requests},null,2));throw error; }
 await wait(c,isOpen,'new build first stable popup',10000);await sleep(500);
 const count=await c.ev(countExpr),trace=await c.ev(`JSON.parse(sessionStorage.getItem('__trace'))`),state=await c.ev(`({color:document.getElementById('ghAnnouncement').dataset.artwork,origin:performance.timeOrigin,version:document.title})`);
 const entry={bad,delay,navCount,count,trace,state,cachesBefore,cachesAfter:await c.ev('caches.keys()')};
 if(bad){
  ok(count===2&&trace.length===2&&trace[0].color==='red'&&trace[0].pending&&state.color==='blue','NEGATIVE CONTROL: unfixed startup flashes red then reload spends blue');
 }else{
  ok(navCount>=2,'real candidate navigation plus automatic SW reload occurred');
  ok(count===1&&trace.length===1&&state.color==='red','v33 after mandatory reload: one red, count one, no premature flash');
  ok(trace[0].timeOrigin===state.origin&&!trace[0].pending,'red first painted only on final stable document');
  const firstOrigin=state.origin;await sleep(300);
  ok(await c.ev(countExpr)===1&&await c.ev(isOpen),'red remains readable without consuming another slot');
  await close(c);await sleep(200);
  ok(await c.ev('performance.timeOrigin')===firstOrigin,'Tamam does not trigger another queued SW reload');
  await c.ev(`document.getElementById('ghRefreshButton').click()`);await wait(c,isOpen,'real user button refresh blue');
  ok(await c.ev(countExpr)===2&&await c.ev(`document.getElementById('ghAnnouncement').dataset.artwork==='blue'`),'actual user refresh gets blue second slot');
  entry.afterUserRefresh={count:await c.ev(countExpr),trace:await c.ev(`JSON.parse(sessionStorage.getItem('__trace'))`)};
 }
 await cleanupBrowser();await new Promise(r=>server.close(r));server=null;return entry;
}
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const reproduction=await scenario(true,80);
 const fixed=await scenario(false,350);
 ok(errors.length===0,'no uncaught errors in actual startup/reload scenarios');
 fs.writeFileSync(out+'/upgrade-results.json',JSON.stringify({checks,passed:nodeResult,reproduction,fixed,errors,scope:'real Chromium old SW/cache + controlled decode/network scheduling; no physical device'},null,2));
 console.log('UPGRADE PASS',checks,'negative v31 reproduction + v33 real full startup/reload');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{
 if(connection){try{await connection.send('Browser.close')}catch{}connection.close()}
 if(chrome&&chrome.exitCode===null){await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)]);if(chrome.exitCode===null){chrome.kill('SIGTERM');await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)])}}
 if(server)await new Promise(r=>server.close(r));
 if(profile&&chrome?.exitCode!==null){fs.rmSync(profile,{recursive:true,force:true});fs.writeFileSync(path.join(out,'browser-cleanup.json'),JSON.stringify({pid:chrome.pid,exitCode:chrome.exitCode,signal:chrome.signalCode,profileRemoved:!fs.existsSync(profile)}))}
});
