const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
function block(name){const start=html.indexOf(`function ${name}(`);assert.ok(start>=0,name);const b=html.indexOf('{',start);let d=0,q=null,e=false,t=0;for(let i=b;i<html.length;i++){const c=html[i];if(q){if(e){e=false;continue}if(c==='\\'){e=true;continue}if(q==='`'&&c==='$'&&html[i+1]==='{'){t++;i++;continue}if(q==='`'&&c==='}'&&t){t--;continue}if(c===q&&!t)q=null;continue}if(c==='"'||c==="'"||c==='`'){q=c;continue}if(c==='{')d++;if(c==='}'&&--d===0)return html.slice(start,i+1)}throw Error(name)}
const sandbox={};vm.createContext(sandbox);
vm.runInContext(`function isValidNumber(v){return v!==null&&v!==''&&Number.isFinite(Number(v));} function nearestHourlyIndex(){return 0;} function valAt(h,k,i){return h[k]?.[i];}
${block('cloudSeriesForResult')}\n${block('compareCloudSeries')}\n${block('detectBestMatchSourceEcho')}\nthis.api={detectBestMatchSourceEcho};`,sandbox);
const times=['00','01','02','03','04','05'];
const mk=(vals,key)=>({idx:0,source:{key},data:{hourly:{time:times,cloud_cover:vals}}});
const best=mk([74,70,68,65,62,60],'best');
const iconSeries=times.map((time,i)=>({time,cloud:[74,70,68,65,62,60][i]}));
const gfsSeries=times.map((time,i)=>({time,cloud:[10,15,20,25,30,35][i]}));
const ecmwfSeries=times.map((time,i)=>({time,cloud:[30,32,34,36,38,40][i]}));
let echo=sandbox.api.detectBestMatchSourceEcho(best,[{key:'icon',label:'ICON',series:iconSeries},{key:'gfs',label:'GFS',series:gfsSeries},{key:'ecmwf',label:'ECMWF',series:ecmwfSeries}]);
assert.equal(echo.key,'icon');assert.equal(echo.sampleCount,6);assert.equal(echo.mae,0);
// If two models genuinely have the same series, uniqueness guard must refuse a duplicate label.
echo=sandbox.api.detectBestMatchSourceEcho(best,[{key:'icon',label:'ICON',series:iconSeries},{key:'gfs',label:'GFS',series:iconSeries},{key:'ecmwf',label:'ECMWF',series:ecmwfSeries}]);
assert.equal(echo.key,null);
console.log('v10.7.37 temporal Best Match source-echo fingerprint passed.');
