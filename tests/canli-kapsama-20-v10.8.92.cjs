'use strict';
// Read-only live providers against a local site. No remote deployment or mutation.
const fs=require('node:fs'),path=require('node:path');
const H=require('./live-20-locations-comprehensive.cjs');
async function main(){
 const results=[];const root=path.resolve(__dirname,'..');
 const out=process.env.GH_LIVE_COVERAGE_OUTPUT;
 const server=await H.startServer(root);let browser;
 try{
  browser=await H.startBrowser('http://127.0.0.1:'+server.address().port+'/');
  await browser.evalp('window.relocalizeSelectedLocation=async()=>false;true');
  const version=H.readExpectedVersion(root);
  if(version!=='10.8.92')throw Error('Wrong target version '+version);
  for(const loc of H.LOCATIONS){
   const start=performance.now();
   let snapshot,issues;
   try{
    snapshot=await H.validateLocation(browser.evalp,browser.ensureReady,loc);
    issues=H.validateSnapshot(snapshot,{expectedVersion:version});
    if(H.REPRESENTATIVE_LAYOUTS[loc.name]){
     snapshot.layout=await H.collectLayoutSnapshot(browser,'tr',H.REPRESENTATIVE_LAYOUTS[loc.name]);
     issues=H.validateSnapshot(snapshot,{expectedVersion:version,requireLayout:true});
    }
   }catch(e){issues=[{category:'HARNESS_ERROR',code:'READ_FAILED',message:e.message}];}
   const row={name:loc.name,lat:loc.lat,lon:loc.lon,source:'live provider responses; not independent field truth',status:issues.length?'REVIEW':'PASS',durationMs:Math.round(performance.now()-start),issues,snapshot};
   results.push(row);if(out)fs.writeFileSync(out,JSON.stringify({kind:'local app / live providers',results,pageErrors:browser.pageErrors},null,2));
   console.log(row.status,loc.name,row.durationMs+'ms',issues.map(x=>x.code).join(','));
  }
 }finally{if(browser)await browser.close();server.closeAllConnections?.();await new Promise(r=>server.close(r));}
 const bad=results.filter(x=>x.status!=='PASS');console.log('Live 20 location DOM: '+(bad.length?'REVIEW':'PASS')+' ('+results.length+' locations; '+bad.length+' with issues)');
 process.exitCode=bad.length?1:0;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
