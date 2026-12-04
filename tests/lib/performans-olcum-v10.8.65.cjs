'use strict';
/*
 * v10.8.65 performans olcumu (kapi DEGIL, raporlama araci).
 * Ayni sunucudaki iki hedefi (orn. CANLI ve TEST) ayni sirayla olcer:
 *   1) Acilis: FCP, LCP, ilk sicaklik cizimi, uzun gorev (>50 ms) sayisi/toplami
 *   2) Konum gecisi (ag + cizim): 5 konum, getWeather -> aktif istek bitisi
 *   3) Saf cizim: renderWeatherUI(lastWeatherRenderSnapshot) x N, ag yok
 *   4) Dil degisimi (tam yeniden cizim + ceviri): tr->en->de->tr
 *   5) JS heap
 * Kullanim:
 *   GH_HEDEFLER='["https://rosesunweather.com/","https://test.rosesunweather.com/"]' \
 *   node tests/lib/performans-olcum-v10.8.65.cjs > perf.json
 */
const { surucuBaslat, bekle } = require('./canli-surucu.cjs');

const HEDEFLER = JSON.parse(process.env.GH_HEDEFLER || '["https://rosesunweather.com/"]');
const TEKRAR = Number(process.env.GH_TEKRAR || 15);
const KONUMLAR = [
  ['Marmarakoy', 40.3531, 27.9763], ['Erzurum', 39.9055, 41.2658],
  ['New York', 40.7128, -74.006], ['Sydney', -33.8688, 151.2093], ['Tokyo', 35.6762, 139.6503]
];

const GOZLEM = `(()=>{
  window.__perf={uzun:[],lcp:0,ilkSicaklik:null};
  try{new PerformanceObserver(l=>{for(const e of l.getEntries()) window.__perf.uzun.push(e.duration);}).observe({type:'longtask',buffered:true});}catch(e){}
  try{new PerformanceObserver(l=>{for(const e of l.getEntries()) window.__perf.lcp=Math.max(window.__perf.lcp,e.startTime);}).observe({type:'largest-contentful-paint',buffered:true});}catch(e){}
  const izle=()=>{const el=document.getElementById('temp');
    if(!el){return requestAnimationFrame(izle);}
    const kontrol=()=>{const t=(el.textContent||'').trim(); if(window.__perf.ilkSicaklik===null && /\\d/.test(t)) window.__perf.ilkSicaklik=performance.now();};
    kontrol(); new MutationObserver(kontrol).observe(el,{childList:true,characterData:true,subtree:true});};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',izle); else izle();
})();`;

const medyan = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const p90 = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)] : null; };
const r1 = x => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

async function olc(hedef) {
  const s = await surucuBaslat({ hedef, dil: 'tr', oncedenEnjekte: GOZLEM });
  try {
    await s.ev("try{localStorage.setItem(GH_YARDIM_ANAHTAR,GH_YARDIM_DAMGASI);document.getElementById('ghHelpOverlay')?.classList.remove('gh-acik');}catch(e){};true");
    await bekle(1500);
    const acilis = await s.ev(`(()=>{const n=performance.getEntriesByType('navigation')[0]||{};
      const fcp=(performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||null;
      const u=window.__perf.uzun;
      return {dcl:n.domContentLoadedEventEnd||null, load:n.loadEventEnd||null, transferKB:n.transferSize?Math.round(n.transferSize/1024):null,
        fcp, lcp:window.__perf.lcp||null, ilkSicaklik:window.__perf.ilkSicaklik,
        uzunGorevSayisi:u.length, uzunGorevToplamMs:u.reduce((a,b)=>a+b,0), enUzunGorevMs:u.length?Math.max(...u):0};})()`);
    const gecis = [];
    for (const [ad, lat, lon] of KONUMLAR) {
      const key = `${lat.toFixed(4)}_${lon.toFixed(4)}`;
      const ms = await s.ev(`(async()=>{const t=performance.now();
        await getWeather(${lat},${lon},${JSON.stringify(ad)},{selectionMode:'manual'});
        for(let i=0;i<400 && hasActiveWeatherRequestForCoord(${JSON.stringify(key)});i++) await new Promise(r=>setTimeout(r,50));
        return performance.now()-t;})()`);
      gecis.push({ ad, ms: r1(ms) });
    }
    // Saf cizim ve dil degisimi Marmarakoy uzerinde.
    await s.ev(`(async()=>{await getWeather(40.3531,27.9763,'Marmarakoy',{selectionMode:'manual'});
      for(let i=0;i<400 && hasActiveWeatherRequestForCoord('40.3531_27.9763');i++) await new Promise(r=>setTimeout(r,50)); return true;})()`);
    await bekle(2500);
    const cizim = await s.ev(`(()=>{const sn=lastWeatherRenderSnapshot; const sure=[];
      for(let i=0;i<${TEKRAR};i++){const t=performance.now(); renderWeatherUI(sn.cache,sn.name,sn.locationMeta); sure.push(performance.now()-t);} return sure;})()`);
    const dil = await s.ev(`(()=>{const sure={en:[],de:[],tr:[]};
      for(let i=0;i<5;i++){for(const d of ['en','de','tr']){const t=performance.now(); applyLanguage(d,{persist:false,rerender:true}); sure[d].push(performance.now()-t);}} return sure;})()`);
    const metrik = await s.cdp('Performance.enable').then(() => s.cdp('Performance.getMetrics'));
    const m = Object.fromEntries((metrik.metrics || []).map(x => [x.name, x.value]));
    return {
      hedef, surum: s.surum,
      acilis: Object.fromEntries(Object.entries(acilis || {}).map(([k, v]) => [k, typeof v === 'number' ? r1(v) : v])),
      konumGecisi: { medyanMs: r1(medyan(gecis.map(x => x.ms))), p90Ms: r1(p90(gecis.map(x => x.ms))), konumlar: gecis },
      safCizim: { tekrar: cizim.length, medyanMs: r1(medyan(cizim)), p90Ms: r1(p90(cizim)), enAzMs: r1(Math.min(...cizim)) },
      dilDegisimi: Object.fromEntries(Object.entries(dil).map(([d, a]) => [d, { medyanMs: r1(medyan(a)), p90Ms: r1(p90(a)) }])),
      jsHeapMB: r1((m.JSHeapUsedSize || 0) / 1048576),
      sayfaHatalari: s.sayfaHatalari.filter(x => /ReferenceError|TypeError|SyntaxError/.test(x)).length
    };
  } finally { await s.kapat(); }
}

(async () => {
  const sonuc = [];
  for (const h of HEDEFLER) sonuc.push(await olc(h));
  console.log(JSON.stringify(sonuc, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });
