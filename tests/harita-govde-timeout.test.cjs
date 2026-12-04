const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
async function runMapTimeoutCases(html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')) {
  const fn = name => {const m=html.match(new RegExp('(?:async )?function '+name+'\\([^]*?\\n\\}(?=\\n|$)'));assert.ok(m,name);return m[0];};
  let mode='stall', aborts=0, calls=0, count=0;
  const check=(v,m)=>{assert.ok(v,m);count++;};
  const timers=new Set();
  const c={console:{warn(){}},AbortController,Date,Map,Promise,
    setTimeout(f,ms){const id=setTimeout(()=>{timers.delete(id);f();},Math.min(ms,20));timers.add(id);return id;},
    clearTimeout(id){clearTimeout(id);timers.delete(id);},
    precipMapFrameCache:new Map(),precipMapLayerTimeDefault:()=> '2026-09-14T00:00:00Z',
    fetch:async(url,{signal})=>{
      calls++;
      const body=()=> mode==='ok' ? Promise.resolve(url.includes('jma') ? [{basetime:'20260914000000',validtime:'20260914000000'}] : '<xml/>')
        : mode==='invalid' ? Promise.reject(new SyntaxError('invalid body'))
        : new Promise((resolve,reject)=>{const abort=()=>{aborts++;reject(new DOMException('Aborted','AbortError'));};if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});});
      return {ok:mode!=='http-error',status:mode==='http-error'?503:200,text:body,json:body};
    }};
  vm.createContext(c);
  vm.runInContext(['precipMapZamanAsimliGetir','precipMapJmaFrame','precipMapLatestFrame'].map(fn).join('\n'),c);
  // Large max age allows a fixed date fixture; this tests transport, not freshness.
  const jma={zamanDizini:'https://example.test/jma',azamiYasDk:1e9};
  const wms={url:'https://example.test/wms',timeDimensionLayer:'layer'};
  let watchdog;
  try {
    const work=(async()=>{
      for(const [name,tanim,method] of [['JMA',jma,'precipMapJmaFrame'],['WMS',wms,'precipMapLatestFrame']]){
        mode='stall'; c.precipMapFrameCache.clear(); const before=aborts;
        const result=await c[method](tanim);
        check(result===null, name+' stalled body terminates with unavailable result');
        check(aborts===before+1,name+' body remains covered by AbortSignal');
        check([...c.precipMapFrameCache.values()].every(x=>x.promise===null),name+' cached pending promise cleared');
        const beforeCalls=calls;await c[method](tanim);
        check(calls===beforeCalls,name+' failed frame uses backoff');
        mode='ok';c.precipMapFrameCache.clear();
        check(typeof await c[method](tanim)==='string',name+' recovers on a successful response');
        check(timers.size===0,name+' successful response cleans timer');
      }
      for(const failure of ['invalid','http-error']){
        mode=failure;c.precipMapFrameCache.clear();
        check(await c.precipMapLatestFrame(wms)===null,failure+' handled without stuck cache');
        check(timers.size===0,failure+' cleans timer');
      }
    })();
    await Promise.race([work,new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(Error('map response body remained pending after timeout')),500);})]);
    return count;
  }finally{clearTimeout(watchdog);for(const id of timers)clearTimeout(id);}
}
if(require.main===module)runMapTimeoutCases().then(n=>console.log(`Map body timeout: ${n} assertions PASS`)).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={runMapTimeoutCases};
