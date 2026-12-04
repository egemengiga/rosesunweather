'use strict';
const fs=require('fs'),http=require('http'),path=require('path'),cp=require('child_process'),assert=require('assert/strict');
const L=require('./lib/giyim-fikstur.cjs');
const repo=process.env.GH_TEST_ROOT||path.resolve(__dirname,'..');
const out=process.env.GH_EVIDENCE_DIR||'/tmp/codex-v929';fs.mkdirSync(out,{recursive:true});
const source=fs.readFileSync(process.env.GH_HTML_FILE||path.join(repo,'index.html'),'utf8');
const fx=L.makeOpusColdEveningFixture('2026-11-14T10:09:00');
const api=L.loadContext(source,fx.nowIsoUtc,'Europe/Istanbul',{loadAllI18n:true});
const cards={};for(const lang of ['tr','en','de','ru']){
 api.activeLanguage=lang;api.activeLocale={tr:'tr-TR',en:'en-GB',de:'de-DE',ru:'ru-RU'}[lang];
 const shared=L.makeSharedContext(api,fx.data);cards[lang]=api.todayClothingSegments(fx.data,{},{}).map(s=>api.clothingCardHtml(s,shared)).join('');
}
const html=source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*(?:https?:)?\/\/[^>]*>/gi,'');
let child,server,ws;const profile=fs.mkdtempSync('/tmp/gh-canli-');fs.writeFileSync(out+'/browser-owner.json',JSON.stringify({profile,pid:process.pid}));
(async()=>{try{
server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');if(u.pathname==='/'){res.setHeader('content-type','text/html');return res.end(html)}let p=path.join(repo,u.pathname);if(!p.startsWith(repo+'/'))return res.end();try{res.setHeader('content-type',p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.end(fs.readFileSync(p))}catch{res.statusCode=404;res.end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
child=cp.spawn('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-component-update','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});let stderr='';child.stderr.on('data',b=>{stderr+=b.toString()});fs.writeFileSync(out+'/browser-owner.json',JSON.stringify({profile,parent:process.pid,pid:child.pid}));
let port;for(let i=0;i<80;i++){try{port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);break}catch{}if(child.exitCode!==null)throw Error('Chrome exited '+child.exitCode+' '+stderr.slice(-1000));await new Promise(r=>setTimeout(r,100))}if(!port)throw Error('No debug port');
const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}};const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};await cdp('Page.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://*.com/*']});await cdp('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});await new Promise(r=>setTimeout(r,500));
const results=[];for(const [w,h] of [[360,800],[640,800],[767,800],[768,1024],[800,360],[900,1440],[1023,768],[1024,768],[1440,900]])for(const lang of ['tr','en','de','ru'])for(const theme of ['dark','light']){
 await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
 await ev(`(()=>{document.documentElement.lang=${JSON.stringify(lang)};document.documentElement.dataset.scheme=${JSON.stringify(theme)};let el=document.getElementById('clothingContent');el.innerHTML=${JSON.stringify(cards[lang])};for(let p=el;p;p=p.parentElement){p.classList.remove('hidden');p.removeAttribute('hidden')}const t=document.getElementById('locationName');if(t)t.textContent='Milas-Bodrum Havalimanı, Milas İlçesi, Muğla — Ciudad Autónoma de Buenos Aires';return true})()`);
 await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 const result=await ev(`(()=>{const el=document.getElementById('clothingContent'),r=el.getBoundingClientRect();const cs=getComputedStyle(el);const cards=[...el.children];const bad=cards.flatMap((c,i)=>[c,...c.querySelectorAll('*')].filter(n=>n.scrollWidth>n.clientWidth+2&&getComputedStyle(n).overflowX==='visible'&&n.clientWidth>0).map(n=>({i,tag:n.tagName,cl:n.className,text:n.textContent.slice(0,100),scroll:n.scrollWidth,client:n.clientWidth})));return{width:innerWidth,doc:document.documentElement.scrollWidth,grid:cs.gridTemplateColumns,rows:[...new Set(cards.map(c=>Math.round(c.getBoundingClientRect().top)))].length,count:cards.length,box:{x:r.x,y:r.y,width:r.width,height:r.height},bad}})()`);results.push({w,h,lang,theme,...result});
 const expected=w>=1024?5:w>=768?3:w>=640?2:1;
 assert.equal(result.count,5,'five production cards');assert.equal(result.grid.split(' ').length,expected,'actual CSS breakpoint '+w);assert(result.doc<=w+2,'document overflow '+w);assert.equal(result.bad.length,0,'card overflow '+w+' '+lang);

 if(lang==='tr'&&theme==='light'){await ev("document.getElementById('clothingContent').scrollIntoView({block:'start'})");const img=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(`${out}/viewport-${w}x${h}.png`,Buffer.from(img.data,'base64'));}
}
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/viewport-results.json',JSON.stringify(results,null,2));console.log(JSON.stringify({cases:results.length,bad:results.filter(x=>x.bad.length||x.doc>x.w+2),grids:results.filter(x=>x.lang==='tr'&&x.theme==='light').map(x=>({w:x.w,h:x.h,grid:x.grid,rows:x.rows,count:x.count}))}));
// Independent grid mutation: measure the real DOM after breaking the class.
await ev("document.getElementById('clothingContent').className='grid grid-cols-1 gap-3'");
const mutation=await ev("getComputedStyle(document.getElementById('clothingContent')).gridTemplateColumns.split(' ').length");
assert.equal(mutation,1);assert.notEqual(mutation,5,'grid mutation detected at 1440');console.log('GRID MUTATION RED');
await cdp('Browser.close');
}finally{if(ws)ws.close();if(child&&child.exitCode===null){child.kill('SIGTERM');await Promise.race([new Promise(r=>child.once('exit',r)),new Promise(r=>setTimeout(r,1500))]);if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await new Promise(r=>child.once('exit',r))}}if(server)await new Promise(r=>server.close(r));fs.rmSync(profile,{recursive:true,force:true});fs.writeFileSync(out+'/browser-cleanup.json',JSON.stringify({pid:child?.pid,exitCode:child?.exitCode,signalCode:child?.signalCode,profileExists:fs.existsSync(profile)}));}})().catch(e=>{console.error(e.stack);process.exitCode=1});
