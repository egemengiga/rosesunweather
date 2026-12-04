/* v10.7.71 — değişken gerçek hava koşullarında kanıt/coverage/ağ denetimi.
 * Bu bir meteorolojik ground-truth PASS üretmez; yalnız uygulamanın aynı anda
 * gösterdiği kaynak sınıfını, konumsal niteliği ve ağ sözleşmesini ölçer.
 *
 *   node tests/field-precip-evidence-v10.7.71.cjs
 *   GH_HEDEF=https://test.rosesunweather.com/ node ...
 */
const { startBrowser, startServer } = require('./live-20-locations-comprehensive.cjs');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const LOCATIONS = [
  { name:'Doğruyol', lat:41.0619298, lon:43.3342564 },
  { name:'Artvin', lat:41.1828, lon:41.8183 },
  { name:'Posof', lat:41.5108, lon:42.7297 },
  { name:'Giresun', lat:40.9128, lon:38.3895 },
  { name:'Ulubey', lat:40.8686, lon:37.7544 },
  { name:'Altınordu', lat:40.9862, lon:37.8797 },
  { name:'Bandırma/Marmarakoy', lat:40.3531, lon:27.9763 },
  { name:'Chicago', lat:41.8781, lon:-87.6298 },
  { name:'Miyako', lat:39.6414, lon:141.9571 },
  { name:'Tokyo', lat:35.6762, lon:139.6503 },
  { name:'Ankara kuru kontrol', lat:39.9334, lon:32.8597 },
  { name:'İzmir kuru kontrol', lat:38.4237, lon:27.1428 }
];

function domainOf(url) {
  try { return new URL(url).hostname; } catch { return 'invalid'; }
}

async function main() {
  const remote = process.env.GH_HEDEF || null;
  const server = remote ? null : await startServer('/srv/rosesun-weather');
  const target = remote || `http://127.0.0.1:${server.address().port}/`;
  const t = await startBrowser(target);
  const requests = new Map();
  let currentRun = 0;

  t.ws.addEventListener('message', event => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    const p = msg.params || {};
    if (msg.method === 'Network.requestWillBeSent') {
      requests.set(p.requestId, { run:currentRun, url:p.request?.url || '', start:p.timestamp, end:null, failed:false });
    } else if (msg.method === 'Network.loadingFinished' && requests.has(p.requestId)) {
      requests.get(p.requestId).end = p.timestamp;
    } else if (msg.method === 'Network.loadingFailed' && requests.has(p.requestId)) {
      const rec = requests.get(p.requestId);
      rec.end = p.timestamp;
      rec.failed = true;
      rec.error = p.errorText || 'loadingFailed';
    }
  });

  try {
    await t.send('Network.enable');
    // Uzak TEST origin'inde service worker ilk controllerchange'de tek sefer
    // reload yapabilir. Ölçümü o geçişin ortasında başlatma.
    await wait(2500);
    await t.ensureReady();
    await t.evalp("localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'");
    const rows = [];
    for (let i = 0; i < LOCATIONS.length; i++) {
      const loc = LOCATIONS[i];
      currentRun = i + 1;
      const pageErrorStart = t.pageErrors.length;
      const started = Date.now();
      let value;
      let lastError = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await t.ensureReady();
          await t.evalp("localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'");
          value = await t.evalp(`(async()=>{
          await getWeather(${loc.lat},${loc.lon},${JSON.stringify(loc.name)},{selectionMode:'manual'});
          const key=precipObservationCoordKey(${loc.lat},${loc.lon});
          for(let i=0;i<600&&hasActiveWeatherRequestForCoord(key);i++) await new Promise(r=>setTimeout(r,100));
          await new Promise(r=>setTimeout(r,900));
          const text=id=>(document.getElementById(id)?.textContent||'').replace(/\\s+/g,' ').trim();
          const snap=lastWeatherRenderSnapshot;
          const active=snap?.cache?.activeCurrent||snap?.cache?.best||null;
          const wttr=snap?.cache?.wttrReality||null;
          const obs=lastWeatherPos?.precipObservation||null;
          let adapter=null;
          try { adapter=obs&&!obs.modelYedegi?RealityPrecip.adaptor(obs):null; } catch(e) {}
          return {
            title:document.title,
            build:document.querySelector('meta[name="gh-build"]')?.content||null,
            hero:text('conditionText'), semantic:text('conditionSemanticNote'),
            model:{precipMm:active?.precipitation??null,prob:active?.precipProb??null,code:active?.weatherCode??null},
            cloud:{effective:active?.condition?.cloudReality??null,class:active?.condition?.text??null,
              observationState:active?.condition?.currentCloudObservation?.observationState??null},
            observation:obs?{
              provider:obs.kaynak,type:obs.tur,state:obs.durum,level:adapter?.evidenceLevel??null,
              rainRate:obs.mmSaat??null,quality:obs.kalite??null,ageMin:obs.yasDakika??null,
              coverage:obs.kapsam??null,direct:obs.dogrudanTeyit?.durum??null,
              centerWet:obs.uzamsal?.merkezIslak??null,median:obs.uzamsal?.medyanMmSaat??null,
              max:obs.uzamsal?.azamiMmSaat??null,wetCount:obs.uzamsal?.islakNoktaSayisi??null,
              sampleCount:obs.uzamsal?.ornekSayisi??null,wetRatio:obs.uzamsal?.cevreIslakOrani??null
            }:null,
            external:{type:wttr?.type??null,precip:wttr?.precip??null,desc:wttr?.desc??null,
              decisionEnabled:wttr?.health?.decisionEnabled??null},
            panel:text('precipObservationContent')
          };
          })()`);
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          await wait(1200);
        }
      }
      if (lastError) value = { error:lastError.message };
      await wait(150);
      const own = [...requests.values()].filter(r => r.run === currentRun);
      const domains = {};
      for (const req of own) domains[domainOf(req.url)] = (domains[domainOf(req.url)] || 0) + 1;
      const providerLatencies = own.filter(r => r.end !== null && /eumetsat|weather\.gc\.ca|noaa|jma|amedas/i.test(r.url))
        .map(r => Math.round((r.end - r.start) * 1000));
      const row = {
        utc:new Date(started).toISOString(), location:loc.name,lat:loc.lat,lon:loc.lon,
        completionMs:Date.now()-started,
        network:{count:own.length,failed:own.filter(r=>r.failed).length,
          providerMeanMs:providerLatencies.length?Math.round(providerLatencies.reduce((a,b)=>a+b,0)/providerLatencies.length):null,
          h40b:own.filter(r=>/h40b/i.test(r.url)).length,
          mrms:own.filter(r=>/mrms|nowcoast/i.test(r.url)).length,
          rainviewer:own.filter(r=>/rainviewer/i.test(r.url)).length,
          domains},
        pageErrors:t.pageErrors.slice(pageErrorStart),
        ...value
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
    const summary = {
      target, locations:rows.length,
      failedLocations:rows.filter(r=>r.error||r.pageErrors.length).map(r=>r.location),
      requestCount:rows.reduce((n,r)=>n+r.network.count,0),
      failedRequests:rows.reduce((n,r)=>n+r.network.failed,0),
      rainviewerRequests:rows.reduce((n,r)=>n+r.network.rainviewer,0),
      meanCompletionMs:Math.round(rows.reduce((n,r)=>n+r.completionMs,0)/rows.length)
    };
    console.log(`SUMMARY ${JSON.stringify(summary)}`);
    if (summary.failedLocations.length || summary.rainviewerRequests > 0) process.exitCode = 1;
  } finally {
    await t.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exit(1); });
