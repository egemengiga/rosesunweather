/* Narrow real-Chromium UI/persistence checks. No provider requests or weather suite. */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), out='/tmp/codex-v931';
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
async function main(){
 const repo=root;let env='production';
 const recipient=fs.readFileSync(repo+'/index.html','utf8').match(/id="feedbackEmailLink"\s+href="([^"]+)"/)[1];
 server=http.createServer((req,res)=>{const n=new URL(req.url,'http://x').pathname.slice(1);if(!n){res.setHeader('Content-Type','text/html');res.end(`<meta name="gh-environment" content="${env}"><title>UI check</title><link rel="stylesheet" href="duyuru-v10.9.30.css"><a id="feedbackEmailLink" href="${recipient}">Feedback</a><script defer src="duyuru-v10.9.30.js"></script>`);return}try{res.setHeader('Content-Type',n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':'image/jpeg');res.end(fs.readFileSync(repo+'/'+path.basename(n)))}catch{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 profile=fs.mkdtempSync(path.join(os.tmpdir(),'gh-canli-v930-five-'));
 chrome=spawn('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
 let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];break}catch{}await sleep(100)}assert(port);
 const a=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();connection=await connect(a.find(x=>x.type==='page').webSocketDebuggerUrl);const c=connection;
 await c.send('Page.navigate',{url:origin+'/'});
 await wait(c,isOpen,'initial fixture');await close(c);
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const rec=count=>({schema:2,version:'external-use-v10.9.30',day,count});
 await c.ev(putExpr(rec(6)));await c.ev('ghDuyuru.refresh()');await wait(c,isOpen,'preserved count');
 ok(await c.ev(countExpr)===7,'existing six preserved, next is seven');
 ok(await c.ev(`document.getElementById('ghAnnouncement').dataset.artwork==='red'`),'seventh remains red');await close(c);
 await c.ev(putExpr(rec(9)));await c.ev('ghDuyuru.refresh()');await wait(c,isOpen,'tenth');
 ok(await c.ev(countExpr)===10,'tenth counted');
 ok(await c.ev(`document.getElementById('ghAnnouncement').dataset.artwork==='blue'`),'tenth is blue');
 ok(await c.ev(`document.querySelector('#ghAnnouncement img').naturalWidth===1254 && document.querySelectorAll('#ghAnnouncement a,#ghAnnouncement button').length===2 && document.querySelector('#ghAnnouncement a').href===document.getElementById('feedbackEmailLink').href`),'original image and unchanged two actions');
 await close(c);await c.ev('ghDuyuru.refresh()');await sleep(100);
 ok(!(await c.ev(isOpen))&&await c.ev(countExpr)===10,'eleventh absent');
 env='test';await c.send('Page.navigate',{url:origin+'/'});await sleep(400);
 ok(await c.ev(`typeof ghDuyuru==='undefined'&&!document.getElementById('ghAnnouncement')`),'TEST absent');
 ok(await c.ev(countExpr)===10,'TEST preserves count ten');
 ok(errors.length===0,'no uncaught errors');
 fs.writeFileSync(out+'/short-results.json',JSON.stringify({checks,passed:nodeResult,errors},null,2));console.log('SHORT PASS',checks);
}
main().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{
 if(connection){try{await connection.send('Browser.close')}catch{}connection.close()}
 if(chrome&&chrome.exitCode===null){await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)]);if(chrome.exitCode===null){chrome.kill('SIGTERM');await Promise.race([new Promise(r=>chrome.once('exit',r)),sleep(2000)])}}
 if(server)await new Promise(r=>server.close(r));
 if(profile&&chrome?.exitCode!==null){fs.rmSync(profile,{recursive:true,force:true});fs.writeFileSync(path.join(out,'browser-cleanup.json'),JSON.stringify({pid:chrome.pid,exitCode:chrome.exitCode,signal:chrome.signalCode,profileRemoved:!fs.existsSync(profile)}))}
});
