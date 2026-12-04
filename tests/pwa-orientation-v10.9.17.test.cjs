const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'..','manifest.webmanifest'),'utf8'));
assert.equal(manifest.display,'fullscreen');assert.equal(manifest.orientation,'any');
assert.equal(manifest.id,'./');assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./index.html');
const code=html.match(/<script id="gh-free-orientation">([\s\S]*?)<\/script>/)[1];
async function check(installed,full,denied){
 const calls=[],events={};const doc={fullscreenElement:full?{}:null,visibilityState:'visible',addEventListener:(n,f)=>events[n]=f,removeEventListener:()=>{}};
 const win={matchMedia:q=>({matches:installed&&q.includes('standalone')}),screen:{orientation:{lock:async v=>{calls.push(v);if(denied)throw Error('denied');}}}};
 vm.runInNewContext(code,{window:win,navigator:{},document:doc});await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,installed||full?['any']:[]);
 events.pointerup({isTrusted:false});await new Promise(r=>setImmediate(r));assert.equal(calls.length,installed||full?1:0);
 events.pointerup({isTrusted:true});events.fullscreenchange();events.visibilitychange();await new Promise(r=>setImmediate(r));
 assert.ok(calls.every(v=>v==='any'));assert.equal(calls.length,installed||full?4:0);
}
(async()=>{for(const a of [false,true])for(const b of [false,true])for(const c of [false,true])await check(a,b,c);console.log('PASS 8 installed/fullscreen/API-denial scenarios; trusted gesture/visibility; never force landscape');})();
