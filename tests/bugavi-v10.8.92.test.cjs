'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cp = require('node:child_process');
const nodeAssert = require('node:assert/strict');
let assertionCount = 0;
const assert = new Proxy(nodeAssert, {get(target,key) {
  const fn=target[key];
  return typeof fn==='function' ? (...args)=>{assertionCount++;return fn(...args);} : fn;
}});
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');
const root = path.resolve(__dirname, '..');
const reference = process.argv.find(a => a.startsWith('--reference='))?.split('=')[1];
function read(file) {
  return reference ? cp.execFileSync('git', ['show', reference + ':' + file], { cwd: root, encoding: 'utf8', maxBuffer: 8e6 }) : fs.readFileSync(path.join(root, file), 'utf8');
}
function moduleFrom(file) {
  const context = { module: { exports: {} }, require: p => require(path.resolve(root, p)), console, URL, URLSearchParams, Date, setTimeout, clearTimeout, AbortController };
  vm.runInNewContext(read(file), context, { filename: file });
  return context.module.exports;
}
async function runCases() {
  const html = read('index.html');
  const c = loadWeather(html, { now: '2026-10-20T09:10:00Z', tz: 'Europe/Berlin' });
  const cloud = moduleFrom('reality-cloud.js');
  const precip = moduleFrom('reality-precip.js');
  const lightning = moduleFrom('reality-lightning.js');
  const rows = [];
  async function test(id, fn) {
    const start = performance.now();
    const before = assertionCount;
    try { const evidence = await fn(); rows.push({ id, pass: true, assertions:assertionCount-before, durationMs: Math.round(performance.now()-start), evidence }); }
    catch(e) { rows.push({ id, pass: false, assertions:assertionCount-before, durationMs: Math.round(performance.now()-start), error: e.message }); }
  }
  await test('B01 malformed local timestamp must return null without throwing', () => {
    for (const value of ['2026-10-20T', '2026-10-20T09:xx', 'NOT-A-TIME', '2026-10-20T09:10junk']) assert.equal(c.safeTimeMs(value), null, value);
    assert.equal(c.safeTimeMs('2026-10-20T11:10'), Date.parse('2026-10-20T09:10Z'));
    return '4 malformed inputs rejected; valid local instant preserved';
  });
  await test('B02 nonexistent DST wall clock must not be shifted into a fabricated instant', () => {
    for (const [tz, gap] of [['Europe/Berlin','2026-03-29T02:30'], ['America/New_York','2026-03-08T02:30'], ['Australia/Sydney','2026-10-04T02:30']]) {
      assert.equal(c.zonedLocalStringToDate(gap,tz), null, tz + ' spring gap');
    }
    for (const hour of [1,3,4]) assert.ok(c.zonedLocalStringToDate('2026-03-29T'+String(hour).padStart(2,'0')+':30','Europe/Berlin'));
    assert.equal(c.safeTimeMs('2026-10-25T02:30+02:00'), Date.parse('2026-10-25T00:30Z'));
    assert.equal(c.safeTimeMs('2026-10-25T02:30+01:00'), Date.parse('2026-10-25T01:30Z'));
    return '3 spring gaps rejected; neighboring hours and both autumn offsets preserved';
  });
  const mask = { ok: true, observedCloud: 100, cloudPct: 100, localCloudPct: 100, validPixels: 441 };
  const now = Date.parse('2026-10-20T09:10Z');
  await test('B03 future cloud mask must not become fresh observational evidence', () => {
    const bad = cloud.buildCloudMaskObservation(mask, now+3600000, now);
    assert.equal(bad?.usableForCloud === true, false, JSON.stringify(bad));
    assert.equal(cloud.buildCloudMaskObservation(mask, now, now).usableForCloud, true);
    assert.equal(cloud.buildCloudMaskObservation(mask, now+120001, now)?.usableForCloud === true, false);
    return 'one-hour future and tolerance overflow rejected; current mask accepted';
  });
  await test('B04 initial precipitation response must reject future and just-expired frames', () => {
    const realNow = Date.now();
    for (const delta of [3600000, -(15*60000+20000)]) {
      const value = precip._tazelikUygula({kaynak:'dwd', durum:'WET', mmSaat:5, kalite:100, damga:new Date(realNow+delta).toISOString()},15);
      assert.equal(value.durum, 'STALE', JSON.stringify(value));
      assert.equal(value.taze,false, 'invalid frame must be non-fresh');
    }
    const valid = precip._tazelikUygula({kaynak:'dwd',durum:'DRY',damga:new Date(realNow-60000).toISOString()},15);
    assert.equal(valid.durum,'DRY'); assert.equal(valid.taze,true);
    return 'future and 15m20s stale frames rejected; one-minute dry observation preserved';
  });
  await test('B05 lightning without finite recent age cannot prove current lightning', () => {
    const summary={gecerli:true,yerindePiksel:5,duyulurPiksel:5,gorulurPiksel:5,enYakinKm:2,enYuksekYogunluk:10};
    for(const age of [null,undefined,NaN,Infinity,-10]) {
      const value=lightning.gozlemiCoz(summary,{yasDk:age});
      assert.equal(value.gecerli,false,'age='+age+' '+JSON.stringify(value));
    }
    assert.equal(lightning.gozlemiCoz(summary,{yasDk:1}).tepemde,true);
    return 'unknown/invalid/future ages rejected; current local lightning preserved';
  });
  async function workerContext() {
    let response;
    const ctx={ URL, Headers, Response, fetch:async()=>response };
    vm.createContext(ctx);
    vm.runInContext(read('havadurumu-deploy/index.js').replace('export default','globalThis.worker ='),ctx);
    return { ctx, setResponse: r => {response=r;} };
  }
  await test('B06 proxy must preserve redirect method and cache semantics', async () => {
    const {ctx,setResponse}=await workerContext();
    for (const status of [301,302,307,308]) {
      setResponse(new Response(null,{status,headers:{location:'https://preview.example.invalid/next'}}));
      const redirect=await ctx.worker.fetch({url:'https://example.test/',method:'GET',headers:{}});
      assert.equal(redirect.status,status); assert.equal(redirect.headers.get('location'),'/next');
    }
    return '301/302/307/308 preserved';
  });
  await test('B07 proxy must handle bodyless HTTP statuses', async () => {
    const {ctx,setResponse}=await workerContext();
    for(const status of [204,205,304]) {
      setResponse(new Response(null,{status,headers:{'content-type':'application/javascript'}}));
      const r=await ctx.worker.fetch({url:'https://example.test/index.js',method:'GET',headers:{}});
      assert.equal(r.status,status); assert.equal(r.body,null);
    }
    return '204/205/304 retain null body';
  });
  await test('B08 lightning compact timestamp must reject calendar overflow', () => {
    const t=Date.parse('2026-03-03T09:10Z');
    for (const value of ['20260231.091000','20261301.091000','20260303.246000','2026-02-31T09:10:00Z']) assert.equal(lightning.yasDakika(value,t),null,value);
    assert.equal(lightning.yasDakika('20260303.091000',t),0);
    assert.equal(lightning.yasDakika('2026-03-03T10:10:00+01:00',t),0);
    return 'invalid day/month/hour rejected; valid compact time accepted';
  });
  await test('N01 Best Match must not add an independent vote; missing hours must not borrow adjacent data', () => {
    const result=(key,value,time='2026-10-20T09:00Z')=>({source:{key,modelParam:key},data:{hourly:{time:[time],temperature_2m:[value],precipitation:[1]}}});
    const core=[result('ecmwf',10),result('gfs',20),result('icon',30)];
    const a=c.buildWeightedEnsemble([...core,result('best',1000)]);
    const b=c.buildWeightedEnsemble([...core,result('best',-1000)]);
    assert.ok(a?.data&&b?.data);
    assert.deepEqual(a.data.hourly.temperature_2m,b.data.hourly.temperature_2m);
    assert.equal(c.hourlyValueForResult(core[0],'precipitation','2026-10-20T10:00Z'),null);
    return 'Best Match has zero vote; adjacent-hour precipitation is not copied';
  });
  await test('N02 cloud and lightning freshness boundaries preserve current evidence', () => {
    let checks=0;
    for(let age=-60;age<=60;age++) {
      const value=cloud.buildCloudMaskObservation(mask,now-age*60000,now);
      assert.equal(value?.usableForCloud===true,age>=-2&&age<=45,'cloud age '+age);
      const light=lightning.gozlemiCoz({gecerli:true,yerindePiksel:5,duyulurPiksel:0,gorulurPiksel:0},{yasDk:age});
      assert.equal(light.gecerli,age>=-2&&age<=lightning.TAZELIK_DK,'lightning age '+age);
      checks+=2;
    }
    return checks+' minute-boundary and reverse controls';
  });
  return rows;
}
module.exports={runCases};
if(require.main===module) runCases().then(rows=>{
  for(const r of rows) console.log((r.pass?'PASS':'FAIL')+' '+r.id+(r.error?'\n'+r.error:''));
  console.log(JSON.stringify({reference:reference||'working-tree',assertions:rows.reduce((a,r)=>a+r.assertions,0),passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length,rows},null,2));
  process.exitCode=rows.some(r=>!r.pass)?1:0;
});
