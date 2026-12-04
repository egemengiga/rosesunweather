'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
let checks=0;const check=(v,label)=>{checks++;assert.ok(v,label);};
check(html.includes('<title>RoseSun Weather - v10.8.92</title>'),'title');
check(/id="ghVersionLine"[^>]*>v10\.8\.92<\/div>/.test(html),'badge');
check(html.includes('document.title = `RoseSun Weather - v10.8.92`'),'dynamic title');
check(sw.split('\n')[0].includes('v10.8.92'),'SW header');
check(sw.includes('const CACHE_NAME = "gercek-hava-v10-8-92";'),'SW cache');
check(manifest.description.includes('v10.8.92'),'manifest');
check(html.includes('gh_sw_reloaded_v10_8_92'),'reload guard');
for(const file of ['suncalc.js','reality-cloud.js','reality-precip.js','reality-fog.js','reality-lightning.js','service-worker.js'])check(html.includes(file+'?v=10.8.92'),'asset '+file);
check(!html.includes('?v=10.8.91'),'no old asset query');
for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
 if(/\bsrc\s*=|application\/ld\+json/i.test(m[1]))continue;
 new vm.Script(m[2]);check(true,'inline JavaScript parses');
}
const shell=sw.match(/const APP_SHELL = (\[[\s\S]*?\]);/)[1];
for(const file of JSON.parse(shell).filter(x=>x!=='./'))check(fs.existsSync(path.join(root,file)),'offline shell '+file);
for(const file of fs.readdirSync(path.join(root,'v10-5-14-source'))){
 check(fs.readFileSync(path.join(root,file)).equals(fs.readFileSync(path.join(root,'v10-5-14-source',file))),'publish source '+file);
}
console.log('v10.8.92 local release consistency: PASS ('+checks+' assertions; version, syntax, shell, publish source)');
