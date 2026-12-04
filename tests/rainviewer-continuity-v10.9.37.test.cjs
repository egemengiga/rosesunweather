'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../rainviewer.js'),'utf8');
let checks=0;function ok(v,label){assert(v,label);checks++}
function fixture(code=source){
 let now=Date.parse('2026-11-15T07:30:00Z'),frame=now/1000-300,mode='wet',fetches=0;
 class Clock extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}}
 const c={Date:Clock,Map,URL,performance,console,setTimeout,clearTimeout,AbortController,TextDecoder,Blob,Response,location:{origin:'https://test.rosesunweather.com',hostname:'test.rosesunweather.com'},document:{documentElement:{lang:'tr'},head:{appendChild(){}},createElement:()=>({}),getElementById:()=>null,querySelector:q=>({content:q.includes('environment')?'test':q.includes('precip-decision')?'active':'abcdef1'})}};
 c.fetch=async url=>{fetches++;if(mode==='offline')throw Error('Failed to fetch');if(String(url).includes('weather-maps'))return new Response(JSON.stringify({host:mode==='badhost'?'https://untrusted.example':'https://tilecache.rainviewer.com',radar:{past:[{time:frame,path:'/v2/radar/f'+frame}]}}));return new Response(new Uint8Array([String(url).includes('/coverage/')?(mode==='outside'?2:0):mode==='blank'?0:1]))};
 c.createImageBitmap=async blob=>({width:256,height:256,value:new Uint8Array(await blob.arrayBuffer())[0],close(){}});
 c.OffscreenCanvas=class{getContext(){let value;return {drawImage(b){value=b.value},getImageData(){const a=new Uint8ClampedArray(256*256*4);if(value)for(let i=0;i<a.length;i+=4)a.set(value===2?[0,0,0,255]:[255,170,0,255],i);return{data:a}}}}};
 vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../reality-precip.js'),'utf8'),c);vm.runInContext(code,c);
 return {c,A:c.RainViewer,advance:ms=>now+=ms,set:(m,f)=>{mode=m;if(f!==undefined)frame=f},get now(){return now},get calls(){return fetches}};
}
async function main(){
 const f=fixture(),a=f.A;let r=await a.read('41.5111','42.7292');const original=r.frame;
 ok(r.status==='WET'&&r.supported,'real fetch/decode/classification path accepts5minute-old echo');ok(f.calls===3,'cold metadata+coverage+radar only');
 await a.read(41.5111,42.7292);ok(f.calls===3,'repeat has no added fetch/decode');
 f.advance(180000);f.set('offline');r=await a.read(41.5111,42.7292);
 ok(r.status==='WET'&&r.refreshDelayed===true,'transient metadata failure retains qualified same-location observation');ok(r.frame===original&&r.ageMinutes===8,'original measurement clock preserved, not refreshed to now');
 const calls=f.calls;await a.read(41.5111,42.7292);ok(f.calls===calls,'backoff retained evidence does not refetch');
 ok((await a.read(41.9,42.9)).status==='SOURCE_ERROR','another location never borrows wet state');
 ok(a.choose({kaynak:'dwd',durum:'DRY',damga:new Date(f.now).toISOString(),taze:true,kapsam:true},r).kaynak==='dwd','qualified national dry remains protected');
 f.advance(120000);f.set('blank',f.now/1000);r=await a.read(41.5111,42.7292);
 ok(r.status==='UNKNOWN'&&!r.supported&&r.frame!==original,'successful transparent new frame staysUNKNOWN, not retained-current WET');ok(r.recentEvidence?.frame===original&&a.caution({rainviewerEvidence:r}),'recent valid rain provides short caution, not sudden clear claim');
 ok(a.panel({rainviewerEvidence:r}).includes('(10 dk)'),'recent-frame age is displayed separately from latest blank frame age');
 ok(a.choose({kaynak:'best_match',modelYedegi:true,durum:'WET'},r).kaynak==='best_match','historical hint cannot replace current observation/model');
 for(const language of ['tr','en','de','ru']){f.c.activeLanguage=language;ok(a.panel({rainviewerEvidence:r}).includes({tr:'Son geçerli karede',en:'last valid frame had',de:'letzte gültige Bild',ru:'последнем допустимом'}[language]),language+' truthful technical continuity note')}
 f.advance(120000);f.set('offline');r=await a.read(41.5111,42.7292);
 ok(r.status==='SOURCE_ERROR'&&!r.supported&&!r.refreshDelayed,'network failure after a transparent newer frame cannot resurrect older confirmed WET');
 ok(r.recentEvidence?.latestWasUnknown&&a.caution({rainviewerEvidence:r}),'subsequent network gap retains only the honest recent caution');
 f.advance(540000);f.set('blank',f.now/1000);r=await a.read(41.5111,42.7292);ok(!r.recentEvidence&&!a.caution({rainviewerEvidence:r}),'older-than20minute prior echo expires even if latest frame fresh');
 for(const [mode,offset,status] of [['badhost',0,'SOURCE_ERROR'],['wet',60,'UNKNOWN'],['wet',-1260,'STALE']]){
  const g=fixture();await g.A.read(40,28);g.advance(180000);g.set(mode,g.now/1000+offset);const current=await g.A.read(40,28);ok(current.status===status&&!current.refreshDelayed&&!current.recentEvidence,mode+'/'+offset+' integrity/coverage/time gate never resurrects older echo');
  g.set('offline');g.advance(120000);ok(!(await g.A.read(40,28)).refreshDelayed,'invalidated prior cannot return through later backoff');
 }
 const outside=fixture();outside.set('outside');ok((await outside.A.read(40,28)).status==='OUT_OF_COVERAGE','coverage outside never creates remembered evidence');
 const race=fixture();let release;const originalFetch=race.c.fetch;
 race.c.fetch=async function(url){if(String(url).includes('/v2/radar/')&&!release)return new Promise(resolve=>{release=()=>resolve(new Response(new Uint8Array([1])))});return originalFetch(url)};
 const oldRead=race.A.read(40,28);for(let i=0;i<20&&!release;i++)await new Promise(r=>setTimeout(r,1));ok(!!release,'old frame tile is genuinely in flight');
 race.advance(180000);race.set('wet',race.now/1000);const newest=await race.A.read(40,28);release();await oldRead;
 race.advance(180000);race.set('offline');const retained=await race.A.read(40,28);ok(retained.frame===newest.frame,'late older frame cannot overwrite newer retained evidence');
 const mutation=fixture(source.replace("return {...prior,ageMinutes,refreshDelayed:true,refreshFailure:current.reason};","return current;"));await mutation.A.read(40,28);mutation.advance(180000);mutation.set('offline');ok((await mutation.A.read(40,28)).status==='SOURCE_ERROR','removing continuity reproduces original loss; mutation detected');
 console.log('RainViewer continuity PASS',checks,'transport/decode path; no history substituted for latest frame');
}
main().catch(e=>{console.error(e);process.exitCode=1});
