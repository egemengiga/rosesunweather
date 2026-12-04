/* RainViewer current-observation adapter for approved production and TEST builds.
 * Mosaic generation time is NOT the source radar scan time. Positive-only:
 * transparent / absent echo never casts a dry vote. No forecast weighting.
 */
(function (g) {
  'use strict';
  const R = g.RealityPrecip;
  const doc = g.document;
  const env=doc?.querySelector('meta[name="gh-environment"]')?.content;
  const testStamp=doc?.querySelector('meta[name="gh-build"]')?.content||'';
  const enabled=doc?.querySelector('meta[name="gh-precip-decision"]')?.content==='active';
  const prod=env==='production'&&g.location.origin==='https://rosesunweather.com';
  const test=env==='test'&&/^[a-f0-9]{7,40}(?:-kirli)?$/.test(testStamp)&&
    (g.location.origin==='https://test.rosesunweather.com'||['localhost','127.0.0.1','[::1]'].includes(g.location.hostname));
  if(!R||!doc||!enabled||(!prod&&!test))return;
  // 10-minute publication cadence: accept <=20min, never a future frame.
  // This bounds mosaic age, not unavailable individual radar scan timestamps.
  const MAX_AGE = 20 * 60000, META_TTL = 120000, BACKOFF = 60000;
  const cache = new Map(), inflight = new Map();
  const stats = { requests:0, bytes:0, decodes:0, decodeMs:0, hits:0, peakDecodedBytes:0 };
  let metaRecord = null, retryAt = 0;
  const resourceRetry = new Map();
  const palette = {"88ddeeff":15,"6cd1ebff":16,"51c5e8ff":17,"36bae5ff":18,"1baee2ff":19,"00a3e0ff":20,"009ad5ff":21,"0091caff":22,"0088bfff":23,"007fb4ff":24,"0077aaff":25,"0070a3ff":26,"00699cff":27,"006295ff":28,"005b8eff":29,"005588ff":30,"005180ff":31,"004e78ff":32,"004a70ff":33,"004768ff":34,"ffee00ff":35,"ffe000ff":36,"ffd200ff":37,"ffc500ff":38,"ffb700ff":39,"ffaa00ff":40,"ff9f00ff":41,"ff9500ff":42,"ff8b00ff":43,"ff8100ff":44,"ff4400ff":45,"f23600ff":46,"e62800ff":47,"d91b00ff":48,"cd0d00ff":49,"c10000ff":50,"a80000ff":51,"8f0000ff":52,"760000ff":53,"5d0000ff":54,"ffaaffff":55,"ff9fffff":56,"ff95ffff":57,"ff8bffff":58,"ff81ffff":59,"ff77ffff":60,"ff6cffff":61,"ff62ffff":62,"ff58ffff":63,"ff4effff":64,"ffffffff":74,"00ff00ff":75};
  const baseGet = R.yagisGercekligiGetir, baseAdapter = R.adaptor;
  R.SAGLAYICILAR.rainviewer = {seviye:'A',tur:'radar',etiket:'RainViewer',cors:true,
    azamiYasDk:20,tazeYasDk:20,yalnizPozitif:true,mmSaat:false,
    kapsama:{latMin:-85.05112878,latMax:85.05112878,lonMin:-180,lonMax:180}};
  function coordinateNumber(v){
    if(typeof v==='number')return Number.isFinite(v)?v:null;
    if(typeof v!=='string'||!v.trim()||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(v.trim()))return null;
    const n=Number(v);return Number.isFinite(n)?n:null;
  }
  function coord(lat,lon) {
    lat=coordinateNumber(lat);lon=coordinateNumber(lon);
    if(lat===null||lon===null||Math.abs(lat)>85.05112878||Math.abs(lon)>180)return null;
    const wx=((lon+180)/360*32768)%32768;
    const wy=Math.min(32767.999999,Math.max(0,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*32768));
    return {x:Math.floor(wx/256),y:Math.floor(wy/256),px:Math.floor(wx%256),py:Math.floor(wy%256)};
  }
  function memo(key,ttl,job) {
    const now=Date.now(), entry=cache.get(key);
    if(entry && now-entry.at<ttl){stats.hits++;return Promise.resolve(entry.value)}
    if(inflight.has(key)){stats.hits++;return inflight.get(key)}
    const promise=job().then(value=>{cache.set(key,{at:Date.now(),value});
      while(cache.size>12)cache.delete(cache.keys().next().value);return value}).finally(()=>inflight.delete(key));
    inflight.set(key,promise);return promise;
  }
  async function fetchBody(url,json) {
    if(Date.now()<(resourceRetry.get(url)||0))throw Error('resource_backoff');
    const c=new AbortController(),t=setTimeout(()=>c.abort(),5000);
    try { stats.requests++;const r=await fetch(url,{signal:c.signal,mode:'cors',credentials:'omit',cache:json?'no-store':'default'});
      if(!r.ok)throw Error('HTTP '+r.status);
      const b=await r.arrayBuffer();stats.bytes+=b.byteLength;
      if(b.byteLength>2*1024*1024)throw Error('oversize');
      return json?JSON.parse(new TextDecoder().decode(b)):new Blob([b],{type:'image/png'});
    } catch(e) {resourceRetry.set(url,Date.now()+BACKOFF);while(resourceRetry.size>24)resourceRetry.delete(resourceRetry.keys().next().value);throw e} finally {clearTimeout(t)}
  }
  async function metadata() {
    if(Date.now()<retryAt)throw Error('backoff');
    return memo('metadata',META_TTL,async()=>{
      try {
        const m=await fetchBody('https://api.rainviewer.com/public/weather-maps.json',true);
        const host=new URL(m.host);
        if(host.protocol!=='https:' || host.hostname!=='tilecache.rainviewer.com' || host.port || host.username || host.password)throw Error('host');
        const frames=(m.radar?.past||[]).filter(f=>Number.isFinite(f.time)&&/^\/v2\/radar\/[a-zA-Z0-9_-]+$/.test(f.path)).sort((a,b)=>b.time-a.time);
        if(!frames.length)throw Error('missing_time');
        metaRecord={host:host.origin,frames};return metaRecord;
      } catch(e){retryAt=Date.now()+BACKOFF;throw e}
    });
  }
  async function tile(url,coverage) {
    return memo(url,coverage?86400000:MAX_AGE,async()=>{
      const blob=await fetchBody(url,false),start=performance.now();let bitmap;
      try {
        bitmap=await createImageBitmap(blob);
        if(bitmap.width!==256 || bitmap.height!==256)throw Error('tile_size');
        const canvas=new OffscreenCanvas(256,256),ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(bitmap,0,0);const rgba=ctx.getImageData(0,0,256,256).data;
        stats.decodes++;stats.decodeMs+=performance.now()-start;
        stats.peakDecodedBytes=Math.max(stats.peakDecodedBytes,(cache.size+1)*rgba.byteLength);
        return rgba;
      } finally {bitmap?.close()}
    });
  }
  // Exact official UniversalBlue sub-15 dBZ (10–14 dBZ) RGBA ramp. Never replaces
  // dbz()/classify() (>=15/20 dBZ); exposed solely for cross-verified continuity.
  const subPalette = {"cec08796":10,"d2c48ba0":11,"d6c88faa":12,"dacc93b4":13,"ded097be":14};
  // Canvas stores translucent pixels with premultiplied alpha. Exact known
  // 8-bit round-trip variants of the same palette retain their original dBZ.
  const subPaletteCanvas = {"cec08696":10,"d7c88faa":12,"d7c88eaa":12,"ddd098be":14};
  function dbz(rgba,index) {
    const i=index*4;if(!rgba || rgba[i+3]===0)return null;
    // Exact official UniversalBlue RGBA. No nearest-colour invented reflectivity.
    const key=Array.from(rgba.slice(i,i+4),v=>v.toString(16).padStart(2,'0')).join('');
    return Object.prototype.hasOwnProperty.call(palette,key)?palette[key]:null;
  }
  function subDbz(rgba,index) {
    const i=index*4;if(!rgba || rgba[i+3]===0)return null;
    const key=Array.from(rgba.slice(i,i+4),v=>v.toString(16).padStart(2,'0')).join('');
    return subPalette[key] ?? subPaletteCanvas[key] ?? null;
  }
  function classify(center,values,previous) {
    const wet=values.filter(v=>v!==null&&v>=15).length;
    const supported=center!==null&&center>=20&&wet>=5&&
      ((previous!==null&&previous>=15)||center>=35);
    return {status:supported?'WET':wet?'NEARBY_WET':'UNKNOWN',supported,centerDbz:center,
      wetPixels:wet,samples:values.length,previousDbz:previous};
  }
  // Match a local echo pattern across the two decoded mosaics. Comparing
  // with zero displacement rejects persistent clutter next to a new speck.
  // Leave the result unknown if the patch is truncated at a tile boundary.
  function movingEchoMatches(current, previous, x, y, frameSeconds, lat) {
    const radius = 5;
    const pixelKm = 40075.0167 * Math.cos(lat * Math.PI / 180) / 32768;
    const search = Math.min(10, Math.ceil(80 * frameSeconds / 3600 / pixelKm));
    if (x < radius || x > 255 - radius || y < radius || y > 255 - radius) return false;
    const echo = (rgba, px, py) => {
      const index = py * 256 + px;
      return dbz(rgba, index) ?? subDbz(rgba, index) ?? 0;
    };
    const patch = [];
    let currentEchoes = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const value = echo(current, x + dx, y + dy);
        patch.push({ dx, dy, value });
        if (value >= 10) currentEchoes++;
      }
    }
    if (currentEchoes < 16) return false;

    const minX = Math.max(0, x - radius - search);
    const maxX = Math.min(255, x + radius + search);
    const minY = Math.max(0, y - radius - search);
    const maxY = Math.min(255, y + radius + search);
    const width = maxX - minX + 1;
    const previousEchoes = new Uint8Array(width * (maxY - minY + 1));
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        previousEchoes[(py - minY) * width + px - minX] = echo(previous, px, py);
      }
    }
    const compare = (dx, dy) => {
      let overlap = 0;
      let union = 0;
      let error = 0;
      for (const point of patch) {
        const prev = previousEchoes[(y + point.dy + dy - minY) * width + x + point.dx + dx - minX];
        if (point.value >= 10 && prev >= 10) overlap++;
        if (point.value < 10 && prev < 10) continue;
        union++;
        error += Math.abs(point.value - prev);
      }
      return { overlap, score: 1 - error / (20 * union) };
    };
    const stationary = compare(0, 0).score;
    for (let dy = -search; dy <= search; dy++) {
      for (let dx = -search; dx <= search; dx++) {
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < 4 || distanceSquared > search * search) continue;
        if (x + dx < radius || x + dx > 255 - radius || y + dy < radius || y + dy > 255 - radius) continue;
        if (previousEchoes[(y + dy - minY) * width + x + dx - minX] < 12) continue;
        const { overlap, score } = compare(dx, dy);
        if (overlap >= Math.max(12, currentEchoes * 0.6) && score >= 0.62 && score >= stationary + 0.16) return true;
      }
    }
    return false;
  }
  async function readLatest(lat,lon) {
    lat=coordinateNumber(lat);lon=coordinateNumber(lon);
    if(lat===null||lon===null)return {status:'UNKNOWN',reason:'invalid_coordinate'};
    const c=coord(lat,lon);
    if(!c)return {status:'OUT_OF_COVERAGE',reason:'projection'};
    try {
      const m=await metadata(),f=m.frames[0],age=Date.now()-f.time*1000;
      const common={frame:f.time,ageMinutes:age/60000,tile:c,host:m.host,path:f.path,neighborhoodKm:Math.ceil(40075.0167*Math.cos(lat*Math.PI/180)/32768*1.5)};
      if(age<0)return {...common,status:'UNKNOWN',reason:'future_time'};
      if(age>MAX_AGE)return {...common,status:'STALE',reason:'mosaic_age'};
      const mask=await tile(`${m.host}/v2/coverage/0/256/7/${c.x}/${c.y}/0/0_0.png`,true);
      if(mask[(c.py*256+c.px)*4+3]!==0)return {...common,status:'OUT_OF_COVERAGE',reason:'coverage_mask'};
      // All 3x3 samples addressed in world-pixel space: tile edges wrap longitude.
      const sample=async(frame,dx,dy)=>{
        let x=c.x,y=c.y,px=c.px+dx,py=c.py+dy;
        if(px<0){x--;px+=256}if(px>=256){x++;px-=256}
        if(py<0){y--;py+=256}if(py>=256){y++;py-=256}
        if(y<0||y>127)return {v:null,sub:null};x=(x+128)%128;
        const a=await tile(`${m.host}${frame.path}/256/7/${x}/${y}/2/0_0.png`,false);
        const idx=py*256+px;
        return {v:dbz(a,idx),sub:subDbz(a,idx)};
      };
      const values=[],subValues=[];
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const s=await sample(f,dx,dy);values.push(s.v);subValues.push(s.sub);}
      const center=values[4],centerSubDbz=center===null?subValues[4]:null;
      const wetCount=values.filter(v=>v!==null&&v>=15).length;
      const echoPixels=values.reduce((acc,v,i)=>acc+((v!==null&&v>=15)||subValues[i]!==null?1:0),0);
      const maxNeighborhoodDbz=wetCount?Math.max(...values.filter(v=>v!==null&&v>=15)):null;
      const prev=m.frames[1];let previous=null,previousSubDbz=null;
      const wantPrev=((center!==null&&center>=15&&center<35)||(centerSubDbz!==null&&echoPixels>=5&&(wetCount>=1||centerSubDbz>=12)))
        &&prev&&f.time-prev.time<=1200&&f.time>prev.time;
      let previousWetPixels=null,previousEchoPixels=null,previousMaxDbz=null;
      let movingEcho=false;
      if(wantPrev){
        const pv=[],psub=[];
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const s=await sample(prev,dx,dy);pv.push(s.v);psub.push(s.sub);}
        previous=pv[4];previousSubDbz=pv[4]===null?psub[4]:null;
        const pw=pv.filter(v=>v!==null&&v>=15);
        previousWetPixels=pw.length;
        previousEchoPixels=pv.reduce((acc,v,i)=>acc+((v!==null&&v>=15)||psub[i]!==null?1:0),0);
        previousMaxDbz=pw.length?Math.max(...pw):null;
        const localPersistence = previous >= 15 || (previousEchoPixels >= 5 && previousWetPixels >= 1);
        if (!localPersistence && center >= 15 && wetCount >= 4 && maxNeighborhoodDbz >= 20) {
          const suffix = `/256/7/${c.x}/${c.y}/2/0_0.png`;
          // Both center tiles are already decoded by the 3×3 sampling above.
          const currentTile = await tile(m.host + f.path + suffix, false);
          const previousTile = await tile(m.host + prev.path + suffix, false);
          movingEcho = movingEchoMatches(currentTile, previousTile, c.px, c.py, f.time - prev.time, lat);
        }
      }
      return {...common,...classify(center,values,previous),centerSubDbz,previousSubDbz,echoPixels,maxNeighborhoodDbz,previousWetPixels,previousEchoPixels,previousMaxDbz,movingEcho,reason:center===null?'no_echo_or_nodata':'radar_echo'};
    }catch(e){return {status:'SOURCE_ERROR',reason:String(e.message||e)}}
  }
  // Restore the useful pre-removal continuity rule without refreshing the
  // measurement clock. Bounded per-location metadata only; no extra fetch/timer.
  const lastSupported = new Map();
  function freshEcho(e){const age=(Date.now()-Number(e?.frame)*1000)/60000;
    return e?.supported===true&&Number.isFinite(age)&&age>=0&&age<=20;}
  async function read(lat,lon){
    const la=coordinateNumber(lat),lo=coordinateNumber(lon);
    const key=la===null||lo===null?null:la.toFixed(4)+','+lo.toFixed(4);
    const current=await readLatest(lat,lon),prior=key?lastSupported.get(key):null;
    if(key&&current.supported===true&&freshEcho(current)){
      if(!freshEcho(prior)||current.frame>=Math.max(prior.frame,prior.supersededByUnknown||0)){lastSupported.delete(key);lastSupported.set(key,{...current});}
      while(lastSupported.size>12)lastSupported.delete(lastSupported.keys().next().value);
      return current;
    }
    if(prior&&!freshEcho(prior))lastSupported.delete(key);
    if(prior&&freshEcho(prior)){
      const ageMinutes=(Date.now()-prior.frame*1000)/60000;
      const transient=current.status==='SOURCE_ERROR'&&/fetch|network|offline|abort|timeout|backoff|HTTP (?:429|5\d\d)/i.test(current.reason||'');
      if(transient){
        if(prior.supersededByUnknown)return {...current,recentEvidence:{frame:prior.frame,ageMinutes,reason:'last_supported_echo',latestWasUnknown:true}};
        return {...prior,ageMinutes,refreshDelayed:true,refreshFailure:current.reason};
      }
      if(current.status==='UNKNOWN'&&current.reason==='no_echo_or_nodata'&&current.frame>=prior.frame){
        lastSupported.set(key,{...prior,supersededByUnknown:Math.max(current.frame,prior.supersededByUnknown||0)});
        return {...current,recentEvidence:{frame:prior.frame,ageMinutes,reason:'last_supported_echo'}};
      }
    }
    // Invalid metadata, outside coverage and stale/future frames never revive
    // old evidence, even if a later retry reports only "backoff".
    if(key&&!(current.status==='UNKNOWN'&&current.reason==='no_echo_or_nodata'))lastSupported.delete(key);
    return current;
  }
  function revalidateNative(value){
    if(!value||value.modelYedegi||!['WET','DRY','NEARBY_WET'].includes(value.durum))return value;
    if((value.mmSaat!==null&&value.mmSaat!==undefined&&Number(value.mmSaat)<0)||(value.kalite!==null&&value.kalite!==undefined&&Number(value.kalite)<0))return {...value,durum:'UNKNOWN',taze:false,neden:'nodata'};
    const ms=Date.parse(String(value.damga||'')),now=Date.now();
    if(!Number.isFinite(ms)||ms>now)return {...value,durum:'UNKNOWN',taze:false,neden:ms>now?'future_time':'unknown_time'};
    if(value.kapsam===false)return {...value,durum:'OUT_OF_COVERAGE',taze:false};
    const current=R.tazelikDogrula(value,now);
    return current?.taze===true?current:{...value,durum:'STALE',taze:false,neden:'source_age'};
  }
  function choose(original,radar) {
    original=revalidateNative(original);
    const own=R.SAGLAYICILAR[original?.kaynak];
    // National observation and RV may share the same underlying radar: no voting.
    if(own?.seviye==='A'&&['WET','DRY'].includes(original?.durum))return {...original,rainviewerEvidence:radar};
    if(radar.supported && radar.ageMinutes>=0 && radar.ageMinutes<=20) {
      return {kaynak:'rainviewer',tur:'radar',durum:'WET',damga:new Date(radar.frame*1000).toISOString(),
        yasDakika:radar.ageMinutes,taze:true,kapsam:true,kalite:null,mmSaat:null,yalnizOlusum:true,
        neden:'radar_echo',dogrudanTeyit:{durum:'DIRECT_WET'},
        uzamsal:{merkezGecerli:true,merkezIslak:true,komsulukKm:radar.neighborhoodKm,islakNoktaSayisi:radar.wetPixels,ornekSayisi:radar.samples,cevreIslakOrani:radar.wetPixels/radar.samples},
        rainviewerEvidence:radar,comparison:{source:original?.kaynak,state:original?.durum,frame:original?.damga}};
    }
    return {...original,rainviewerEvidence:radar};
  }
  async function selectAlternative(original,radar,lat,lon){
    original=revalidateNative(original);
    // The legacy router stops on H40B NEARBY even when Q<20. Only in that
    // unusable-quality case try the existing regional H63 fallback, once/cache.
    // These are alternatives, never two independent votes. A weak wet hint is
    // not replaced by a satellite dry estimate.
    const a=R.adaptor(original);
    const canTry=original?.kaynak==='h40b'&&a.qualityBand==='INVALID'&&
      !radar.supported&&typeof R._okuH63==='function'&&R._onFiltreGecer('h63',lat,lon);
    if(canTry){
      let secondary;
      try{secondary=revalidateNative(await memo('h63:'+lat.toFixed(4)+','+lon.toFixed(4),META_TTL,()=>R._okuH63(lat,lon)))}catch{secondary=null}
      const b=R.adaptor(secondary);
      const usable=b.fresh===true&&b.coverage===true&&b.qualityBand!=='INVALID'&&
        (b.wet===true||b.nearbyWet===true||(b.wet===false&&a.wet!==true&&a.nearbyWet!==true));
      if(usable)original={...secondary,alternativeEvidence:{source:original.kaynak,state:original.durum,quality:original.kalite,reason:'invalid_quality'}};
      else original={...original,alternativeAttempt:{source:'h63',state:secondary?.durum||'SOURCE_ERROR',reason:'no_usable_alternative'}};
    }
    return choose(original,radar);
  }
  R.yagisGercekligiGetir=async function(lat,lon,opts){
    lat=coordinateNumber(lat);lon=coordinateNumber(lon);
    if(lat===null||lon===null||Math.abs(lat)>90||Math.abs(lon)>180)return {durum:'UNKNOWN',neden:'invalid_coordinate',rainviewerEvidence:{status:'UNKNOWN',reason:'invalid_coordinate'}};
    const [original,radar]=await Promise.all([Promise.resolve().then(()=>baseGet(lat,lon,opts)).catch(()=>({durum:'SOURCE_ERROR',neden:'native_source_error'})),read(lat,lon)]);
    return selectAlternative(original,radar,lat,lon);
  };
  R.adaptor=function(s){s=revalidateNative(s);const a=baseAdapter(s);if(s?.kaynak==='rainviewer')a.sourceType='radar';return a};
  const text={
    tr:['Radar yağış sinyali','Radar kararı belirsiz','Kare yaşı','dk','Mozaik saati; radar tarama yaşı bilinmiyor. Eko, yerde kesin yağmur ölçümü değildir.','Seçilen kaynak korunuyor','Radar yağış sinyali anlık sunuma katılıyor'],
    en:['Radar precipitation signal','Radar inconclusive','Frame age','min','Mosaic time; radar scan age unknown. Echo is not a confirmed surface rain measurement.','Selected source retained','Radar precipitation signal contributes to current conditions'],
    de:['Radar-Niederschlagssignal','Radar nicht eindeutig','Bildalter','Min','Mosaikzeit; Alter der Radarmessung unbekannt. Ein Echo bestätigt keinen Regen am Boden.','Ausgewählte Quelle bleibt erhalten','Radar-Niederschlagssignal fließt in die aktuelle Anzeige ein'],
    ru:['Радарный сигнал осадков','Данные радара неопределённы','Возраст кадра','мин','Время мозаики; возраст сканирования неизвестен. Эхо не подтверждает дождь у земли.','Сохранён выбранный источник','Радарный сигнал учитывается в текущих условиях']
  };
  function words(){return text[(typeof activeLanguage!=='undefined'?activeLanguage:doc.documentElement.lang)||'tr']||text.en}
  const style=doc.createElement('style');
  style.textContent='#heroObservationNote,#conditionSemanticNote,#observedRainIntensityNote,#precipObservationNote{display:none!important}';
  doc.head.appendChild(style);
  function simpleMessage(){return ({tr:'Yerel yağış geçişleri olabilir. Dışarı çıkarken tedbirli olun.',en:'Local showers are possible. Be prepared when going outside.',de:'Örtliche Schauer sind möglich. Seien Sie draußen vorbereitet.',ru:'Возможны местные осадки. Будьте готовы при выходе на улицу.'})[typeof activeLanguage!=='undefined'?activeLanguage:'tr']||'Local showers are possible.'}
  let mainExplanation='';
  function mainAdvice(context){
    const lang=typeof activeLanguage!=='undefined'?activeLanguage:'tr';
    const phrases={tr:['Belirgin yağış beklenmiyor.','Yerel yağış geçişleri olabilir. Dışarı çıkarken tedbirli olun.','Yağışa karşı şemsiye veya yağmurluk alın.','Sert rüzgârda şemsiye yerine yağmurluk tercih edin.','Kar yağışı bekleniyor; su geçirmez mont ve kaymaz bot tercih edin.','Donan yağmur ve buzlanma riskine karşı kaymaz bot ve su geçirmez mont tercih edin.'],en:['No significant precipitation is expected.','Local showers are possible. Be prepared when going outside.','Take an umbrella or raincoat for the rain.','Strong wind expected; wear a raincoat instead of an umbrella.','Snowfall expected; wear a waterproof coat and non-slip boots.','Freezing rain and icing risk; wear non-slip boots and a waterproof coat.'],de:['Es wird kein nennenswerter Niederschlag erwartet.','Örtliche Schauer sind möglich. Seien Sie draußen vorbereitet.','Nehmen Sie einen Regenschirm oder Regenmantel mit.','Bei starkem Wind lieber eine Regenjacke statt eines Regenschirms tragen.','Schneefall erwartet; tragen Sie eine wasserdichte Jacke und rutschfeste Stiefel.','Gefrierender Regen und Glättegefahr; tragen Sie rutschfeste Stiefel und eine wasserdichte Jacke.'],ru:['Значительных осадков не ожидается.','Возможны местные осадки. Будьте готовы при выходе на улицу.','Возьмите зонт или дождевик.','При сильном ветре лучше надеть дождевик вместо зонта.','Ожидается снегопад; наденьте водонепроницаемую куртку и нескользящую обувь.','Риск ледяного дождя и гололёда; наденьте нескользящую обувь и водонепроницаемую куртку.']};
    const t=phrases[lang]||phrases.en;
    const protective=context?.confirmed||context?.significant;
    return t[protective?(context.freezing?5:context.snow?4:context.windy?3:2):context?.possible?1:0];
  }
  function simplifyMain(element,context){
    if(!element)return;
    mainExplanation=element.textContent||'';
    element.textContent=mainAdvice(context);
  }
  const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function uniqueDetails(parts){
    const lines=[];
    for(const value of parts){const line=String(value||'').trim();if(!line||lines.some(x=>x.includes(line)))continue;
      for(let i=lines.length-1;i>=0;i--)if(line.includes(lines[i]))lines.splice(i,1);
      lines.push(line);
    }
    return lines.map(escape).join('<br>');
  }
  // v10.9.38: the details line separates a transparent in-coverage point from
  // missing coverage, stale frames and network failure in plain words.
  const stateWords={tr:{transparent:'Konum pikselinde radar ekosu yok (kuru teyidi değildir)',outside:'Konum RainViewer kapsamı dışında',stale:'RainViewer karesi eski',error:'RainViewer verisine ulaşılamadı',nearby:'Yakın çevrede radar ekosu var; konum pikselinde yok'},
    en:{transparent:'No radar echo at the location pixel (not a dry confirmation)',outside:'Location is outside RainViewer coverage',stale:'RainViewer frame is too old',error:'RainViewer data could not be reached',nearby:'Radar echo nearby; none at the location pixel'},
    de:{transparent:'Kein Radarecho am Standortpixel (keine Bestätigung für Trockenheit)',outside:'Standort liegt außerhalb der RainViewer-Abdeckung',stale:'RainViewer-Bild ist zu alt',error:'RainViewer-Daten nicht erreichbar',nearby:'Radarecho in der Nähe; keines am Standortpixel'},
    ru:{transparent:'В пикселе точки нет радарного эха (это не подтверждение сухой погоды)',outside:'Точка вне зоны покрытия RainViewer',stale:'Кадр RainViewer устарел',error:'Данные RainViewer недоступны',nearby:'Радарное эхо рядом; в пикселе точки его нет'}};
  function lang(){return (typeof activeLanguage!=='undefined'?activeLanguage:doc.documentElement.lang)||'tr'}
  function stateText(e){const s=stateWords[lang()]||stateWords.en;
    if(e?.status==='UNKNOWN'&&e.reason==='no_echo_or_nodata')return s.transparent;
    if(e?.status==='NEARBY_WET')return s.nearby;
    if(e?.status==='OUT_OF_COVERAGE')return s.outside;
    if(e?.status==='STALE')return s.stale;
    if(e?.status==='SOURCE_ERROR')return s.error;
    return null;}
  function panel(value){const e=value?.rainviewerEvidence;if(!e)return '';const t=words();
    const signal=Number.isFinite(e.centerDbz)&&e.centerDbz>=15;
    // UniversalBlue repeats white/green over bands: do not imply exact reflectivity.
    const displayedDbz=e.centerDbz===74?'65–74':e.centerDbz===75?'75–95':e.centerDbz;
    const state=signal?t[0]:(stateText(e)||t[1]),age=Number.isFinite(e.ageMinutes)?Math.floor(e.ageMinutes)+' '+t[3]:'?';
    const continuity={tr:['Yenileme gecikti; son geçerli kare korunuyor.','Son geçerli karede yağış sinyali vardı; yeni karede konum sinyali belirsiz.'],en:['Refresh delayed; last valid frame retained.','The last valid frame had a precipitation signal; the location is inconclusive in the new frame.'],de:['Aktualisierung verzögert; letztes gültiges Bild bleibt erhalten.','Das letzte gültige Bild zeigte Niederschlag; das Signal am Standort ist im neuen Bild unklar.'],ru:['Обновление задерживается; сохранён последний допустимый кадр.','На последнем допустимом кадре был сигнал осадков; на новом кадре сигнал в точке неопределён.']};
    const notes=continuity[typeof activeLanguage!=='undefined'?activeLanguage:doc.documentElement.lang]||continuity.en;
    const continuityNote=e.refreshDelayed?notes[0]:e.recentEvidence?notes[1]+' ('+Math.floor((Date.now()-e.recentEvidence.frame*1000)/60000)+' '+t[3]+')':'';
    const fallback=value.nativeFallbackEvidence;
    const detail=uniqueDetails([fallback?String(fallback.source||'')+' · '+String(fallback.state||'')+' · '+String(fallback.reason||''):'',doc.getElementById('conditionSemanticNote')?.textContent,mainExplanation,doc.getElementById('observedRainIntensityNote')?.textContent,doc.getElementById('precipObservationNote')?.textContent]);
    return `<div class="mt-2 text-[11px] text-slate-300" data-rainviewer-state="${e.status}"><a href="https://www.rainviewer.com/" target="_blank" rel="noopener noreferrer">RainViewer</a> · ${state}${signal?' · '+displayedDbz+' dBZ':''} · ${t[2]} ${age} · ${e.status} · ${escape(e.reason||'')}<br>${t[4]}<br>${escape(continuityNote)}<br>${detail}<br>${value.alternativeEvidence?escape(value.alternativeEvidence.source+' Q'+value.alternativeEvidence.quality+' → '+value.kaynak):''}<br>${value.kaynak==='rainviewer'?t[6]:t[5]}</div>`;
  }
  function caution(value){const e=value?.rainviewerEvidence;
    const recentAge=(Date.now()-Number(e?.recentEvidence?.frame)*1000)/60000;
    if(((e?.status==='UNKNOWN'&&e.reason==='no_echo_or_nodata')||(e?.status==='SOURCE_ERROR'&&e.recentEvidence?.latestWasUnknown===true))&&Number.isFinite(recentAge)&&recentAge>=0&&recentAge<=20)return true;
    return !!(e && e.status==='NEARBY_WET' && e.ageMinutes>=0 && e.ageMinutes<=20 && e.wetPixels>=3 && Date.now()-e.frame*1000<=MAX_AGE && Date.now()>=e.frame*1000);}
  /* v10.9.38 MAP PRIORITY. Map and decision are separate questions.
   * 1) A selected fresh national radar raster (DWD/ECCC/MRMS) or the JMA radar
   *    nowcast in Japan stays on the map: same radar family, finer native zoom.
   * 2) Otherwise the newest usable RainViewer mosaic is the default map layer,
   *    also when the location pixel is transparent inside coverage.
   * 3) Outside coverage, stale/future frame, network error or no frame: the
   *    existing satellite/national visual fallback is kept and labelled.
   * The decision path (choose/selectAlternative) is unchanged. */
  const NATIONAL_RADAR_MAP=['dwd','eccc','mrms'];
  const TILE_HOST='https://tilecache.rainviewer.com';
  function nationalRadarSelected(value){
    if(!value||value.modelYedegi||!NATIONAL_RADAR_MAP.includes(value.kaynak))return false;
    const s=R.adaptor(value);
    return s.fresh===true&&s.coverage===true&&s.qualityBand!=='INVALID'&&['available','nearby_wet'].includes(s.status);
  }
  function mapAvailability(value){
    const e=value?.rainviewerEvidence;
    if(!e)return {usable:false,reason:'no_evidence'};
    if(e.status==='OUT_OF_COVERAGE')return {usable:false,reason:'out_of_coverage'};
    if(e.status==='SOURCE_ERROR')return {usable:false,reason:'source_error'};
    if(e.status==='STALE')return {usable:false,reason:'stale'};
    const frameAge=(Date.now()-Number(e.frame)*1000)/60000;
    if(!Number.isFinite(frameAge))return {usable:false,reason:'no_frame'};
    if(frameAge<0)return {usable:false,reason:'future'};
    if(frameAge>20)return {usable:false,reason:'stale'};
    if(e.host!==TILE_HOST||!/^\/v2\/radar\/[a-zA-Z0-9_-]+$/.test(String(e.path||'')))return {usable:false,reason:'no_frame'};
    const transparentPoint=e.status==='UNKNOWN'&&e.reason==='no_echo_or_nodata';
    if(!['WET','NEARBY_WET'].includes(e.status)&&!transparentPoint)return {usable:false,reason:'no_frame'};
    return {usable:true,frameAge,pointEcho:Number.isFinite(e.centerDbz)&&e.centerDbz>=15,weakPoint:Number.isFinite(e.centerSubDbz)&&e.centerSubDbz>=10,transparentPoint,refreshDelayed:e.refreshDelayed===true};
  }
  function overlay(value,regional){
    if(nationalRadarSelected(value))return null;
    if(regional&&regional.bolgeselRadar===true)return null;
    const m=mapAvailability(value);
    if(!m.usable)return null;
    const e=value.rainviewerEvidence;
    return {tur:'tile',kimlik:'rainviewer',ikon:'📡',etiket:'RainViewer',urlSablonu:`${e.host}${e.path}/256/{z}/{x}/{y}/2/0_0.png`,
      wmsTime:String(e.frame),wmsCacheKey:String(e.frame),wmsFrameResolved:true,maxNativeZoom:7,
      atif:'<a href="https://www.rainviewer.com/">RainViewer</a>',gorselOnly:value.kaynak!=='rainviewer',
      rvHarita:{frame:e.frame,status:e.status,pointEcho:m.pointEcho,weakPoint:m.weakPoint,transparentPoint:m.transparentPoint,refreshDelayed:m.refreshDelayed}};
  }
  const mapWords={
    tr:{mosaic:'radar mozaiği',decision:'karar',model:'model tahmini',satellite:'uydu yağış tahmini',ground:'yer istasyonu',
      echo:'Konumunuzda bu karede radar ekosu var.',transparent:'Konumunuzda bu karede radar ekosu yok; bu kuru teyidi değildir.',nearby:'Yakın çevrede radar ekosu var; konum pikselinde yok.',weakNearby:'Konum pikselinde zayıf radar ekosu (10–14 dBZ) ve yakın çevrede daha belirgin eko var.',
      delayed:'Yenileme gecikti; son geçerli kare gösteriliyor.',frame:'Kare',ago:'dk önce',
      legend:'Mavi tonlar 15 dBZ ve üstü ekodur; gri-bej tonlar daha zayıf ekodur ve yağış olmayabilir.',
      differ:'Harita RainViewer radar mozaiğini, kart {0} verisini kullanıyor; ikisi farklı üründür.',same:'Harita ve kart aynı RainViewer karesini kullanıyor.',
      national:'Bu bölgede {0} ulusal radarı daha ayrıntılı olduğu için haritada o gösteriliyor.',
      fb:{out_of_coverage:'RainViewer bu konumu kapsamıyor.',stale:'RainViewer karesi 20 dakikadan eski.',future:'RainViewer kare zamanı geçersiz.',source_error:'RainViewer verisine şu an ulaşılamadı.',no_evidence:'RainViewer verisi henüz yok.',no_frame:'Kullanılabilir RainViewer karesi yok.'},
      satFallback:'Haritada uydu yağış tahmini gösteriliyor; radar ölçümü değildir.',h40bLegend:'Açık yeşil 0–2 mm/sa, yeşil 2–4 mm/sa; yeşil zeminde zor seçilebilir.'},
    en:{mosaic:'radar mosaic',decision:'decision',model:'model forecast',satellite:'satellite precipitation estimate',ground:'ground station',
      echo:'There is a radar echo at your location in this frame.',transparent:'No radar echo at your location in this frame; this is not a dry confirmation.',nearby:'Radar echo nearby; none at the location pixel.',weakNearby:'Weak radar echo (10–14 dBZ) at the location pixel with stronger echo nearby.',
      delayed:'Refresh delayed; the last valid frame is shown.',frame:'Frame',ago:'min ago',
      legend:'Blue shades are echoes of 15 dBZ and above; grey-beige shades are weaker echoes and may not be precipitation.',
      differ:'The map uses the RainViewer radar mosaic, the card uses {0}; they are different products.',same:'Map and card use the same RainViewer frame.',
      national:'In this region the {0} national radar is more detailed, so it is shown on the map.',
      fb:{out_of_coverage:'RainViewer does not cover this location.',stale:'The RainViewer frame is older than 20 minutes.',future:'The RainViewer frame time is invalid.',source_error:'RainViewer data cannot be reached right now.',no_evidence:'No RainViewer data yet.',no_frame:'No usable RainViewer frame.'},
      satFallback:'The map shows a satellite precipitation estimate; it is not a radar measurement.',h40bLegend:'Light green 0–2 mm/h, green 2–4 mm/h; hard to see over green terrain.'},
    de:{mosaic:'Radarmosaik',decision:'Entscheidung',model:'Modellprognose',satellite:'Satelliten-Niederschlagsschätzung',ground:'Bodenstation',
      echo:'An Ihrem Standort gibt es in diesem Bild ein Radarecho.',transparent:'An Ihrem Standort gibt es in diesem Bild kein Radarecho; das ist keine Bestätigung für Trockenheit.',nearby:'Radarecho in der Nähe; keines am Standortpixel.',weakNearby:'Schwaches Radarecho (10–14 dBZ) am Standortpixel und stärkeres Echo in der Nähe.',
      delayed:'Aktualisierung verzögert; das letzte gültige Bild wird angezeigt.',frame:'Bild',ago:'Min alt',
      legend:'Blautöne sind Echos ab 15 dBZ; grau-beige Töne sind schwächere Echos und nicht unbedingt Niederschlag.',
      differ:'Die Karte nutzt das RainViewer-Radarmosaik, die Entscheidung stützt sich auf {0}; das sind verschiedene Produkte.',same:'Karte und Entscheidung nutzen dasselbe RainViewer-Bild.',
      national:'In dieser Region ist das nationale Radar {0} detaillierter und wird daher auf der Karte gezeigt.',
      fb:{out_of_coverage:'RainViewer deckt diesen Standort nicht ab.',stale:'Das RainViewer-Bild ist älter als 20 Minuten.',future:'Die Zeit des RainViewer-Bildes ist ungültig.',source_error:'RainViewer-Daten sind derzeit nicht erreichbar.',no_evidence:'Noch keine RainViewer-Daten.',no_frame:'Kein nutzbares RainViewer-Bild.'},
      satFallback:'Die Karte zeigt eine Satelliten-Niederschlagsschätzung; das ist keine Radarmessung.',h40bLegend:'Hellgrün 0–2 mm/h, Grün 2–4 mm/h; auf grünem Untergrund schwer zu erkennen.'},
    ru:{mosaic:'радарная мозаика',decision:'решение',model:'прогноз модели',satellite:'спутниковая оценка осадков',ground:'наземная станция',
      echo:'В этом кадре в вашей точке есть радарное эхо.',transparent:'В этом кадре в вашей точке нет радарного эха; это не подтверждение сухой погоды.',nearby:'Радарное эхо рядом; в пикселе точки его нет.',weakNearby:'В пикселе точки слабое радарное эхо (10–14 dBZ), рядом эхо сильнее.',
      delayed:'Обновление задерживается; показан последний допустимый кадр.',frame:'Кадр',ago:'мин назад',
      legend:'Синие оттенки — эхо от 15 dBZ; серо-бежевые — более слабое эхо, это может быть не осадки.',
      differ:'Карта использует радарную мозаику RainViewer, карточка — {0}; это разные продукты.',same:'Карта и карточка используют один кадр RainViewer.',
      national:'В этом регионе национальный радар {0} детальнее, поэтому на карте показан он.',
      fb:{out_of_coverage:'RainViewer не покрывает эту точку.',stale:'Кадр RainViewer старше 20 минут.',future:'Время кадра RainViewer недопустимо.',source_error:'Данные RainViewer сейчас недоступны.',no_evidence:'Данных RainViewer пока нет.',no_frame:'Нет пригодного кадра RainViewer.'},
      satFallback:'На карте спутниковая оценка осадков; это не радарное измерение.',h40bLegend:'Светло-зелёный 0–2 мм/ч, зелёный 2–4 мм/ч; на зелёном фоне плохо различимо.'}
  };
  function mapWord(){return mapWords[lang()]||mapWords.en}
  // Which product feeds the card decision, in plain words. Model fallback and
  // unusable observations are named as model forecast, never as a measurement.
  function decisionSourceLabel(value){const w=mapWord();
    if(!value||value.modelYedegi)return w.model;
    if(value.kaynak==='rainviewer')return 'RainViewer';
    const s=R.adaptor(value);
    if(!(s.fresh===true&&s.coverage===true&&['available','nearby_wet'].includes(s.status)))return w.model;
    const label=String(s.providerLabel||value.kaynak||'');
    return s.sourceType==='satellite'?label+' ('+w.satellite+')':(s.sourceType==='ground'||s.sourceType==='yer')?label+' ('+w.ground+')':label;
  }
  function fill(template,value){return String(template).replace('{0}',value)}
  // Localised badge/note for the precipitation map. Returns null when the
  // existing index.html wording should stay; {append} adds to it.
  function mapText(tanim,value){const w=mapWord();
    if(tanim?.kimlik==='rainviewer'){
      const h=tanim.rvHarita||{},age=(Date.now()-Number(h.frame)*1000)/60000;
      const different=value?.kaynak!=='rainviewer';
      const source=decisionSourceLabel(value);
      const badge='📡 RainViewer · '+w.mosaic+(different?' · '+w.decision+': '+source:'');
      const point=h.pointEcho?w.echo:(h.status==='NEARBY_WET'?(h.weakPoint?w.weakNearby:w.nearby):(h.transparentPoint?w.transparent:''));
      const frame=Number.isFinite(age)&&age>=0?w.frame+': '+Math.floor(age)+' '+w.ago+'.':'';
      const note=[h.refreshDelayed?w.delayed:'',frame,point,different?fill(w.differ,source):w.same,w.legend,words()[4]].filter(Boolean).join(' ');
      return {badge,note};
    }
    if(nationalRadarSelected(value)){
      return {append:fill(w.national,String(R.SAGLAYICILAR[value.kaynak]?.etiket||value.kaynak))};
    }
    if(tanim?.bolgeselRadar===true)return {append:fill(w.national,String(tanim.kisaEtiket||tanim.etiket||''))};
    const m=mapAvailability(value);
    const parts=[w.fb[m.reason]||''];
    const satellite=/h40b|h63/i.test(String(tanim?.katman||''));
    if(satellite)parts.push(w.satFallback);
    if(/h40b/i.test(String(tanim?.katman||'')))parts.push(w.h40bLegend);
    const append=parts.filter(Boolean).join(' ');
    return append?{append}:null;
  }
  const decisionTranslations={
    tr:['Anlık yağış kararı','Kullanılan anlık risk skoru','Model girdisi','Gözlem katkısı','ağırlık','Şemsiye veya yağmurluk önerilir.','Kısa süreli yağışa karşı tedbirli olun.','Bu gözlem sayısal karara katılmadı.','Gözlem güncel karara katılıyor.','Güncel radar/istasyon verisi ve kapsama uygun uydu kestirimi, tazelik ve kalite kapılarıyla anlık karara katılır. Gelecek saatler model tahminidir.','Kullanılan katkı ve risk skoru, doğruluğu kalibre edilmiş yağış olasılığı değildir.','dk'],
    en:['Current precipitation decision','Current risk score used','Model input','Observation contribution','weight','An umbrella or raincoat is recommended.','Be prepared for brief rain.','This observation did not contribute to the numerical decision.','Observation contributes to the current decision.','Current radar/station data and satellite estimates within coverage contribute through freshness and quality gates. Future hours remain model forecasts.','The contribution and risk score are not calibrated precipitation probabilities.','min'],
    de:['Aktuelle Niederschlagsentscheidung','Verwendeter aktueller Risikowert','Modelleingabe','Beobachtungsbeitrag','Gewicht','Regenschirm oder Regenmantel empfohlen.','Seien Sie auf kurzen Regen vorbereitet.','Diese Beobachtung ging nicht in die numerische Entscheidung ein.','Die Beobachtung fließt in die aktuelle Entscheidung ein.','Aktuelle Radar-/Stationsdaten und Satellitenschätzungen im Abdeckungsbereich werden nach Aktualitäts- und Qualitätsprüfung berücksichtigt. Künftige Stunden bleiben Modellprognosen.','Beitrag und Risikowert sind keine kalibrierten Niederschlagswahrscheinlichkeiten.','Min'],
    ru:['Текущее решение об осадках','Используемый текущий балл риска','Входные данные модели','Вклад наблюдения','вес','Рекомендуется зонт или дождевик.','Будьте готовы к кратковременному дождю.','Это наблюдение не участвовало в численном решении.','Наблюдение учитывается в текущем решении.','Актуальные данные радара/станции и спутниковые оценки в зоне покрытия учитываются после проверки возраста и качества. Будущие часы остаются прогнозом моделей.','Вклад и балл риска не являются калиброванной вероятностью осадков.','мин']
  };
  function decisionWords(){return decisionTranslations[typeof activeLanguage!=='undefined'?activeLanguage:'tr']||decisionTranslations.en}
  /* v10.9.38: "contributes" with a net change of 0 read as a contradiction
   * (Artvin H40B 1.5 mm/h, Q36, weight 0.105, model 75 -> 75). The zero is
   * legitimate: the wet evidence may not lower the model risk (wet floor).
   * The sentence now states the real effect and names a satellite estimate
   * as an estimate, never as a radar/ground observation. */
  const effectWords={
    tr:{kind:{satellite:'Uydu kestirimi',radar:'Radar gözlemi',ground:'Yer gözlemi',other:'Gözlem'},up:'{0}: anlık skor {1} puan yükseldi.',down:'{0}: anlık skor {1} puan düştü.',wetFloor:'{0} yağışı destekliyor; model riski zaten daha yüksek olduğu için skor değişmedi.',dryCeiling:'{0} kuru gösteriyor; model riski zaten daha düşük olduğu için skor değişmedi.',same:'{0} değerlendirildi; skor değişmedi.',none:'{0} sayısal karara katılmadı.',net:'Net katkı'},
    en:{kind:{satellite:'Satellite estimate',radar:'Radar observation',ground:'Ground observation',other:'Observation'},up:'{0}: current score up by {1} points.',down:'{0}: current score down by {1} points.',wetFloor:'{0} supports precipitation; the model risk was already higher, so the score did not change.',dryCeiling:'{0} shows dry conditions; the model risk was already lower, so the score did not change.',same:'{0} was evaluated; the score did not change.',none:'{0} did not contribute to the numerical decision.',net:'Net contribution'},
    de:{kind:{satellite:'Satellitenschätzung',radar:'Radarbeobachtung',ground:'Bodenbeobachtung',other:'Beobachtung'},up:'{0}: aktueller Wert um {1} Punkte gestiegen.',down:'{0}: aktueller Wert um {1} Punkte gesunken.',wetFloor:'{0} stützt Niederschlag; das Modellrisiko war bereits höher, daher blieb der Wert unverändert.',dryCeiling:'{0} zeigt trockene Bedingungen; das Modellrisiko war bereits niedriger, daher blieb der Wert unverändert.',same:'{0} wurde berücksichtigt; der Wert blieb unverändert.',none:'{0} ging nicht in die numerische Entscheidung ein.',net:'Nettobeitrag'},
    ru:{kind:{satellite:'Спутниковая оценка',radar:'Радарное наблюдение',ground:'Наземное наблюдение',other:'Наблюдение'},up:'{0}: текущий балл выше на {1}.',down:'{0}: текущий балл ниже на {1}.',wetFloor:'{0}: осадки подтверждаются, но риск модели уже выше, поэтому балл не изменился.',dryCeiling:'{0}: сухо, но риск модели уже ниже, поэтому балл не изменился.',same:'{0}: учтено, балл не изменился.',none:'{0}: в численном решении не учтено.',net:'Чистый вклад'}
  };
  function effectSentence(d,used,sourceType){const w=effectWords[lang()]||effectWords.en;
    const kind=w.kind[sourceType]||w.kind.other;
    if(!used)return fill(w.none,kind);
    const delta=Number(d?.delta)||0;
    if(delta>0)return fill(w.up,kind).replace('{1}',String(delta));
    if(delta<0)return fill(w.down,kind).replace('{1}',String(Math.abs(delta)));
    if(d?.mergeDirection==='wet-floor')return fill(w.wetFloor,kind);
    if(d?.mergeDirection==='dry-ceiling')return fill(w.dryCeiling,kind);
    return fill(w.same,kind);
  }
  function decisionMode(value,decision){
    const used=decision?.actualDecisionUsed===true && decision?.adapter?.source===value?.kaynak && decision?.contribution?.usable===true;
    const sourceType=decision?.adapter?.source===value?.kaynak?decision?.adapter?.sourceType:R.adaptor(value).sourceType;
    return effectSentence(decision,used,sourceType);
  }
  function decisionPanel(d){
    if(!d)return '';
    const t=decisionWords(),a=d.adapter,c=d.contribution,w=effectWords[lang()]||effectWords.en;
    const delta=(d.delta>0?'+':'')+d.delta;
    const age=Number.isFinite(a.ageMinutes)?Math.round(a.ageMinutes)+' '+t[11]:'?';
    return `<div class="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3"><div class="text-[11px] font-black text-slate-300">${t[0]}</div><div class="text-xs mt-2">${t[1]}: <strong>${d.experimentalPct}/100</strong> · ${d.umbrellaRecommended?t[5]:t[6]}</div><div class="text-[11px] text-slate-400 mt-2">${t[2]}: ${d.baselinePct} → ${d.experimentalPct} · ${w.net}: ${delta} · ${t[4]} ${Math.round(c.weight*100)}%<br>${escape(a.providerLabel||a.source)} · ${age}<br>${escape(effectSentence(d,c.usable===true&&d.actualDecisionUsed!==false,a.sourceType))}<br>${t[10]}</div></div>`;
  }
  // The amber chip said "no direct observation" next to a used satellite
  // estimate. Say what is missing (radar/station confirmation) and what is used.
  function directGapText(value){
    const sat=R.adaptor(value).sourceType==='satellite';
    return ({tr:sat?'Bu kutuda uydu yağış kestirimi gösteriliyor.':'Konumda yağışı teyit eden radar/istasyon ölçümü yok.',
      en:sat?'This panel shows a satellite precipitation estimate.':'No radar/station measurement confirms precipitation here.',
      de:sat?'Dieses Feld zeigt eine satellitengestützte Niederschlagsschätzung.':'Keine Radar-/Stationsmessung bestätigt hier Niederschlag.',
      ru:sat?'В этом блоке показана спутниковая оценка осадков.':'Здесь нет подтверждения осадков радаром/станцией.'})[lang()]||'No radar/station measurement confirms precipitation here.';
  }
  function effectLabel(){return ({tr:'Gözlem karar ağırlığı',en:'Observation decision weight',de:'Entscheidungsgewicht der Beobachtung',ru:'Вес наблюдения в решении'})[typeof activeLanguage!=='undefined'?activeLanguage:'tr']||'Observation decision weight'}
  function presentFinalAdvice(container,target,c){
    const lang=typeof activeLanguage!=='undefined'?activeLanguage:'tr';
    const rainPhrases={tr:['Yağış ve Şemsiye Kararı','Şemsiye veya yağmurluk alın.','İlerleyen saatlerde yağışa karşı hazırlıklı olun.','Kısa süreli yağışa karşı tedbirli olun.','Şemsiye gerekmez.','Sert rüzgârda şemsiye yerine yağmurluk tercih edin.'],en:['Rain and umbrella advice','Take an umbrella or raincoat.','Be prepared for rain later.','Be prepared for brief rain.','No umbrella needed.','Strong wind expected; wear a raincoat instead of an umbrella.'],de:['Regen- und Regenschirmempfehlung','Nehmen Sie einen Regenschirm oder Regenmantel mit.','Seien Sie später auf Regen vorbereitet.','Seien Sie auf kurzen Regen vorbereitet.','Kein Regenschirm nötig.','Bei starkem Wind lieber eine Regenjacke statt eines Regenschirms tragen.'],ru:['Рекомендация по дождю и зонту','Возьмите зонт или дождевик.','Будьте готовы к дождю позднее.','Будьте готовы к кратковременному дождю.','Зонт не нужен.','При сильном ветре лучше надеть дождевик вместо зонта.']};
    const snowPhrases={tr:['Yağış ve Kar Kararı','Kar yağışı bekleniyor; su geçirmez mont ve kaymaz bot tercih edin.','İlerleyen saatlerde kar yağışına karşı hazırlıklı olun.','Kısa süreli kar geçişine karşı tedbirli olun.','Kar veya yağış beklenmiyor.'],en:['Precipitation and snow advice','Snowfall expected; wear a waterproof coat and non-slip boots.','Be prepared for snow later.','Be prepared for brief snow showers.','No snow or rain expected.'],de:['Niederschlags- und Schneeempfehlung','Schneefall erwartet; tragen Sie eine wasserdichte Jacke und rutschfeste Stiefel.','Seien Sie später auf Schnee vorbereitet.','Seien Sie auf kurze Schneeschauer vorbereitet.','Kein Schnee oder Regen erwartet.'],ru:['Рекомендация по осадкам и снегу','Ожидается снегопад; наденьте водонепроницаемую куртку и нескользящую обувь.','Будьте готовы к снегу позднее.','Будьте готовы к кратковременному снегу.','Снег и дождь не ожидаются.']};
    const freezingPhrases={tr:['Yağış ve Buzlanma Kararı','Donan yağmur ve buzlanma bekleniyor; su geçirmez mont ve kaymaz bot tercih edin.','İlerleyen saatlerde donan yağmur ve buzlanmaya karşı hazırlıklı olun.','Kısa süreli donan yağış ve buzlanmaya karşı tedbirli olun.','Donan yağış veya buzlanma beklenmiyor.'],en:['Precipitation and icing advice','Freezing rain and icing expected; wear a waterproof coat and non-slip boots.','Be prepared for freezing rain and icing later.','Be prepared for brief freezing rain and icing.','No freezing rain or icing expected.'],de:['Niederschlags- und Glätteempfehlung','Gefrierender Regen und Glätte erwartet; tragen Sie eine wasserdichte Jacke und rutschfeste Stiefel.','Seien Sie später auf gefrierenden Regen und Glätte vorbereitet.','Seien Sie auf kurzen gefrierenden Regen und Glätte vorbereitet.','Kein gefrierender Regen oder Glätte erwartet.'],ru:['Рекомендация по осадкам и гололёду','Ожидается ледяной дождь и гололёд; наденьте водонепроницаемую куртку и нескользящую обувь.','Будьте готовы к ледяному дождю и гололёду позднее.','Будьте готовы к кратковременному ледяному дождю и гололёду.','Ледяной дождь и гололёд не ожидаются.']};
    const phase=c.currentProtection||c;
    const phrases=phase.freezing===true?freezingPhrases:(phase.snow===true?snowPhrases:rainPhrases);
    const t=phrases[lang]||phrases.en,header=container.querySelector('h3'),description=container.querySelector('h3 + p');
    if(header)header.textContent=t[0];if(description)description.style.display='none';
    const badge=doc.getElementById('finalDecisionBadge');if(badge)badge.style.display='none';
    const windyRain=!c.snow&&!c.freezing&&c.windy===true&&(c.umbrella||c.forecastRain)&&!c.later;
    const action=c.currentProtection?mainAdvice(c.currentProtection):windyRain?t[5]:t[c.later?2:c.umbrella?1:(c.possible||c.forecastRain)?3:4];
    target.innerHTML='<div class="text-lg font-black">'+escape(action)+'</div>'+(c.time&&!c.currentProtection?'<div class="text-sm mt-2">'+escape(c.time)+'</div>':'');
  }
  g.RainViewer={read,coord,dbz,classify,choose,panel,overlay,decisionEnabled:true,selectAlternative,revalidateNative,decisionPanel,decisionMode,effectLabel,presentFinalAdvice,observationLead:()=>decisionWords()[9],stats,caution,simpleMessage,simplifyMain,mapNotice:()=>words()[4],mapText,mapAvailability,nationalRadarSelected,decisionSourceLabel,directGapText,stateText};
})(globalThis);
