'use strict';
const fs=require('node:fs'),path=require('node:path');
const L=require('./lib/uzun-vade-ortak.cjs'),{surucuBaslat}=require('./lib/canli-surucu.cjs');
const root=path.resolve(__dirname,'..'),out=root+'/inceleme/2026-10-12-v79-bugavi';
const stamp=L.yerelToMs('2026-10-12T21:00','Europe/Istanbul');
const inject=L.SAYFA_YARDIMCI+'\n'+`localStorage.setItem('auto_gps_enabled','false');sayfaSahteSaat(${stamp});window.__chartErrors=[];window.addEventListener('error',e=>window.__chartErrors.push(e.message));const originalFetch=fetch;window.fetch=(u,o)=>String(u).startsWith('/')||String(u).startsWith(location.origin)?originalFetch(u,o):Promise.reject(new TypeError('Controlled source-fallback test'));`;
let browser;
(async()=>{const results=[];try{
 browser=await surucuBaslat({hedef:process.env.GH_HEDEF||'yerel',kok:root,oncedenEnjekte:inject});
 if(process.env.GH_EXPECTED_BUILD){const release=await browser.ev(`(()=>({version:document.getElementById('ghVersionLine').textContent,build:document.querySelector('meta[name=gh-build]')?.content}))()`);if(!release.version.includes('v10.8.80')||release.build!==process.env.GH_EXPECTED_BUILD)throw Error(JSON.stringify(release));}
 for(const [index,disabled,expected] of [[0,[],'Core 3'],[1,['icon_seamless'],'ECMWF + GFS'],[2,['ecmwf_ifs','gfs_seamless','icon_seamless'],'Best Match']]){
  const fx=L.senaryoKur({tz:'Europe/Istanbul',lat:40.3531+index*.01,lon:27.9763,istekMs:stamp});
  fx.mod=Object.fromEntries(Object.keys(fx.yanitlar).filter(k=>disabled.includes(k.split('|')[0])).map(k=>[k,'500']));
  const r=await browser.ev(`(async()=>{sayfaSaglayici(${JSON.stringify(fx)});await getWeather(${fx.lat},${fx.lon},'Source fallback',{selectionMode:'manual'});await new Promise(r=>setTimeout(r,600));const c=lastWeatherRenderSnapshot.cache,rows=collectChartDays79();showChartDay79(rows[0].date,rows);const restored=JSON.parse(JSON.stringify(c));renderWeatherUI(restored,'Source fallback restored cache',{});const restoredRows=collectChartDays79();showChartDay79(restoredRows[0].date,restoredRows);return {cachedSource:restoredRows[0].source,keys:c.successful.map(r=>r.source.key),ensemble:!!c.ensemble,source:rows[0].source,detail:document.getElementById('chart79Detail').innerText,errors:window.__chartErrors};})()`);
  if(r.__hata||r.source!==expected||r.cachedSource!==expected||!r.detail.includes(expected)||r.errors.length)throw Error(JSON.stringify(r));results.push(r);
 }
 fs.mkdirSync(out,{recursive:true});
 for(const width of [390,1440]){
  await browser.cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
  const setup=await browser.ev(`(()=>{applyLanguage('tr');selectColorScheme('${width===390?'dark':'light'}');selectTheme('auto');ghYardimKapat();document.getElementById('ghYenilikKapat')?.click();const chart=document.getElementById('weatherChart79');chart.scrollIntoView({block:'start'});showChartDay79(collectChartDays79()[0].date);document.querySelector('.rs79-scroll').scrollLeft=0;return true;})()`);
  if(setup?.__hata)throw Error(JSON.stringify(setup));
  await new Promise(r=>setTimeout(r,300));
  const box=await browser.ev(`(()=>{const r=document.getElementById('weatherChart79').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};})()`);
  const img=await browser.cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(out+'/fallback-'+width+'.png',Buffer.from(img.data,'base64'));
 }
 fs.writeFileSync(out+'/chart-source-fallback.json',JSON.stringify(results,null,2));console.log('PASS: full Core 3 / partial Core 2 / Best Match-only source labels in actual forecast DOM');
}finally{if(browser)await browser.kapat();}})().catch(e=>{console.error(e);process.exitCode=1;});
