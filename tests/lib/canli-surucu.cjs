/**
 * Ortak canli test surucusu — altin vakalar ve fuzzing icin.
 *
 * NEDEN AYRI MODUL:
 *   Her test kendi Chrome/CDP kurulumunu kopyalayinca SW reload yarisi (CLAUDE.md
 *   5.1) her dosyada yeniden yanlis yaziliyordu. Stabilizasyon mantigi tek yerde
 *   dogru olsun diye buraya alindi.
 *
 * KULLANIM:
 *   const { surucuBaslat } = require('./lib/canli-surucu.cjs');
 *   const s = await surucuBaslat({ hedef: 'yerel' | 'https://...' });
 *   await s.konumOlc(41.0, 29.0, 'Istanbul');
 *   await s.aramaYap('Isparta');
 *   await s.kapat();
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { baslangicSupur } = require('./oksuz-temizle.cjs');
const { stopOwnBrowser } = require('./own-browser-stop.cjs');

const KOK = path.resolve(__dirname, '..', '..');
const bekle = ms => new Promise(r => setTimeout(r, ms));

function stripCDN(html) {
  return html
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/cdn\.jsdelivr\.net[^>]+>/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/unpkg\.com[^>]+>/, '');
}

function yerelSunucu(kok = KOK) {
  const server = http.createServer((req, res) => {
    const pn = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // SW kasitli kapali: yerel kosuda upgrade yarisi olusmasin.
    if (pn.startsWith('/service-worker.js')) return res.writeHead(404).end('disabled');
    if (pn === '/' || pn === '/index.html') {
      return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' })
        .end(stripCDN(fs.readFileSync(path.join(kok, 'index.html'), 'utf8')));
    }
    const f = path.resolve(kok, pn.replace(/^\/+/, ''));
    if (!f.startsWith(kok + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      return res.writeHead(404).end('x');
    }
    const ext = path.extname(f);
    const mime = {
      '.js': 'text/javascript', '.json': 'application/json',
      '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon',
      // v10.9.00: header logosu SVG; octet-stream ile img SVG cizmez (sunucu image/svg+xml verir).
      '.svg': 'image/svg+xml', '.jpg': 'image/jpeg'
    };
    res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

// v10.7.68 (Codex audit, 8dff456): iki yeni SECENEK.
//   oncedenEnjekte : Page.navigate'ten ONCE calisacak script. Sayfa acilir
//                    acilmaz otomatik sorgu baslattigi icin, fetch yamasi
//                    navigasyondan sonra kurulursa ilk saniyelerde GERCEK
//                    saglayici istekleri internete cikar ve "offline test"
//                    iddiasi yanlis yesil olur.
//   agIzle         : CDP Network olaylariyla TUM oturumun saglayici trafigini
//                    sayar. Sayfa ici fetch sayaci yetmez; o da yalniz yama
//                    kurulduktan sonrasini gorur.
async function surucuBaslat({ hedef = 'yerel', kok = KOK, dil = 'tr',
  oncedenEnjekte = null, agIzle = false,
  // Rastgele port: ayni anda birden fazla kosu cakismasin.
  port = 19000 + Math.floor(Math.random() * 900) } = {}) {
  let server = null;
  let url = hedef;
  if (hedef === 'yerel') {
    server = await yerelSunucu(kok);
    url = `http://127.0.0.1:${server.address().port}/`;
  }

  /* v10.8.31 — BASLANGICTA OKSUZ SUPURME.
   *
   * `kapat()` asagida dogru calisiyor (once SIGKILL, sonra sil) AMA surucunun
   * KENDISI oldugunde hic cagrilamaz: cagiranin elinde surucu nesnesi yoktur.
   * O durumda `detached: true` ile baslatilan Chromium surec grubu systemd'ye
   * duser ve yetim kalir. 20.09.2026'da tam bu oldu: 12 surec 10.5 saat %42 CPU
   * yedi ve ayni gece /tmp'de (tmpfs=RAM) 24 artik profil birikti.
   *
   * Supurucu yalniz PROFIL_ONEKLERI ile baslayan, 5 dakikadan yasli ve CANLI
   * SAHIBI OLMAYAN dizinlere dokunur; es zamanli kosulari korur.
   * Hata kosuyu ASLA dusurmez: supurucu yardimcidir, testin onkosulu degildir. */
  if (process.platform !== 'win32') try { baslangicSupur(); } catch {}

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-canli-'));
  const bin = process.env.CHROME_BIN || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : 'chromium');
  const chrome = spawn(bin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--host-resolver-rules=MAP geocoding-api.open-meteo.com 202.61.206.6',
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'
    // detached: Chromium'a kendi surec grubunu ver ki kapanista GRUBUN TAMAMI
    // oldurulebilsin. Yalniz ebeveyni oldurmek yetmiyor: zygote/gpu/renderer/
    // crashpad cocuklari yetim kalip profil dizinine yazmaya devam ediyor ve
    // silinen dizin geri geliyor (olculdu 31.08.2026).
  ], { stdio: 'ignore', detached: true });

  try {
  let targets = [];
  for (let i = 0; i < 200; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`, {signal:AbortSignal.timeout(2000)})).json();
      if (targets.some(t => t.type === 'page')) break;
    } catch {}
    await bekle(100);
  }
  const page = targets.find(t => t.type === 'page');
  if (!page) {
    /* 19.09.2026: baslangic basarisizsa kapat() hic cagrilamaz (cagiranin
     * elinde surucu nesnesi yok). Detached baslatilan grup ve profil burada
     * temizlenmezse yetim kalir (AI_RUNTIME_RULES 1/3). Sik sebep: TMPDIR cok
     * uzun, profil/SingletonSocket UNIX soket yolu 107 karakteri asiyor. */
    stopOwnBrowser(chrome);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
    if (server) { try { server.close(); } catch {} }
    throw new Error(`CDP hedefi bulunamadi (profil yolu ${profile.length} karakter; SingletonSocket siniri ~107)`);
  }

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    const timer = setTimeout(() => { ws.close(); rej(new Error('CDP connection timeout (20000 ms)')); }, 20000);
    ws.addEventListener('open', () => { clearTimeout(timer); res(); }, { once: true });
    ws.addEventListener('error', error => { clearTimeout(timer); rej(error); }, { once: true });
  });

  let id = 0;
  const pending = new Map();
  const sayfaHatalari = [];
  const agIstekleri = [];   // { url, kaynak: 'network' }
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (agIzle && m.method === 'Network.requestWillBeSent') {
      const u = m.params?.request?.url || '';
      if (u) agIstekleri.push(u);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params?.exceptionDetails;
      sayfaHatalari.push(String(d?.exception?.description || d?.text || 'Uncaught').split('\n')[0]);
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      sayfaHatalari.push('console.error: ' + (m.params.args || []).map(a => a.value || a.description || '').join(' ').slice(0, 160));
    }
    if (m.id && pending.has(m.id)) {
      const h = pending.get(m.id); pending.delete(m.id); clearTimeout(h.timer);
      m.error ? h.reject(new Error(m.error.message)) : h.resolve(m.result);
    }
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    if (ws.readyState !== WebSocket.OPEN) return rej(new Error(`CDP closed: ${method}`));
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); rej(new Error(`CDP command timeout (90000 ms): ${method}`)); }, 90000);
    pending.set(n, { resolve: res, reject: rej, timer });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  ws.addEventListener('close', () => {
    for (const h of pending.values()) { clearTimeout(h.timer); h.reject(new Error('CDP connection closed while awaiting response')); }
    pending.clear();
  });

  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      return { __hata: String(r.exceptionDetails.exception?.description || r.exceptionDetails.text || '').slice(0, 220) };
    }
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  // ONEMLI: asagidaki iki adim Page.navigate'ten ONCE gelmek ZORUNDA.
  if (agIzle) await send('Network.enable');
  if (oncedenEnjekte) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: oncedenEnjekte });
  }
  await send('Page.navigate', { url });

  // SW upgrade yarisi: ilk olumlu okuma yeterli degil. Ayni navigation
  // timeOrigin ile 8 sn sonra TEKRAR dogrula (CLAUDE.md 5.1).
  const hazirMi = () => ev(`(()=>{try{return {ok:document.readyState==='complete'
      && typeof getWeather==='function'
      && typeof searchNominatimLocations==='function',t:performance.timeOrigin};}catch(e){return {ok:false,t:0}}})()`);
  let dogrulanan = 0;
  for (let tur = 0; tur < 5 && !dogrulanan; tur++) {
    let ilk = null;
    for (let i = 0; i < 220; i++) {
      const st = await hazirMi();
      if (st && st.ok) { ilk = st; break; }
      await bekle(200);
    }
    if (!ilk) continue;
    await bekle(8000);
    const ikinci = await hazirMi();
    if (ikinci && ikinci.ok && ikinci.t === ilk.t) dogrulanan = ikinci.t;
  }
  if (!dogrulanan) throw new Error('uygulama kararli hale gelmedi (SW stabilizasyon)');

  // Dil sabitlenir: Nominatim name alani dile bagli oldugu icin (v10.7.46
  // Isparta vakasi) testin hangi dilde kostugu belirleyici.
  await ev(`(()=>{try{ if(typeof applyLanguage==='function'){applyLanguage(${JSON.stringify(dil)},{persist:false,rerender:false});}
    else { activeLanguage=${JSON.stringify(dil)}; } return activeLanguage; }catch(e){return 'ERR'}})()`);
  await bekle(600);

  const surum = await ev(`document.querySelector('meta[name="gh-version"]')?.content || document.title`);

  // Tek lokasyon askida kalirsa tum kosu kilitlenmesin: sert ust sinir.
  function zamanSinirli(sozP, ms, etiket) {
    return Promise.race([
      sozP,
      new Promise(r => setTimeout(() => r({ __hata: `zaman asimi (${ms} ms) — ${etiket}` }), ms))
    ]);
  }

  async function konumOlc(lat, lon, ad = 'X') {
    const key = `${Number(lat).toFixed(4)}_${Number(lon).toFixed(4)}`;
    return await zamanSinirli(ev(`(async()=>{try{
      await getWeather(${lat},${lon},${JSON.stringify(ad)},{selectionMode:'manual'});
      for(let i=0;i<400 && hasActiveWeatherRequestForCoord(${JSON.stringify(key)});i++) await new Promise(r=>setTimeout(r,100));
      /* v10.8.42: yagis gozlemi (reality-precip) ana hava akisinin DISINDA,
       * ayri bir golge yolda gelir ve hasActiveWeatherRequestForCoord onu
       * BEKLEMEZ. Eski sabit 1000 ms, H40B'nin olculen 0,5-4 sn suresini
       * yakalamiyordu: kapi gozlem alanlarini raporluyor ama olcumu daima
       * gozlem inmeden aliyordu — yani gozlem katmani hic sinanmiyordu.
       * Artik gozlem icin ayrica beklenir. Ust sinir dolarsa olcum yine
       * alinir; gozlemsiz oldugu gozlemKaynak/gozlemDurum alanlarindan
       * gorulur ve vaka sessizce PASS sayilmaz. */
      for(let i=0;i<100 && !(typeof lastWeatherPos!=='undefined' && lastWeatherPos && lastWeatherPos.precipObservation);i++) await new Promise(r=>setTimeout(r,100));
      await new Promise(r=>setTimeout(r,1200));
      const s=lastWeatherRenderSnapshot?.cache||{};
      const c=s.activeCurrent||{}, rv=s.rvState||{}, w=s.wttrReality||{};
      const sat=s.satelliteCloudObservation||null;
      const meta=(typeof radarIntensityMeta==='function')?radarIntensityMeta(rv):null;
      const g=i=>{const e=document.getElementById(i);return e?e.textContent.trim():null;};
      const gizli=i=>{const e=document.getElementById(i);return e?e.classList.contains('hidden'):null;};
      // Saatlik/gunluk kartlari sarmalayici yapisi degisebildigi icin genis
      // secici kullanilir (id'ler: #hourlyForecast / #dailyForecast).
      const sayHourly=()=>document.querySelectorAll('#hourlyForecast > div, #hourlyForecast .flex-shrink-0').length;
      const sayDaily=()=>document.querySelectorAll('#dailyForecast > div, #dailyForecast tr').length;
      const core=(s.successful||[]).filter(x=>x.source&&x.source.key!=='best');
      return {
        temp:c.temp, feels:c.feels, nem:c.humidity, uv:c.uv, bulut:c.cloudCover,
        mm:c.precipitation, prob:c.precipProb, rainy:c.rainy,
        durum:c.condition?.text||null,
        domTemp:g('temp'), domFeels:g('feelsLike'), domNem:g('humidityNow'), domUv:g('uvNow'),
        domRuzgar:g('wind'), domPrecip:g('precip'), domProb:g('precipProb'),
        hero:g('conditionText'), ikon:(document.getElementById('currentIcon')||{}).className||'',
        rozet:g('precipObservationNote'), rozetGizli:gizli('precipObservationNote'),
        semsiye:g('rainDecision'), cam:g('windowCleaningContent'),
        araba:g('carWashingContent'), giyim:g('clothingContent'),
        haftalik:g('weeklyForecastSummary'), teknik:g('decisionTechnicalDetailsContent'),
        saatlik:sayHourly(), gunluk:sayDaily(),
        radarDbz:meta?meta.centerDbz:null, radarYakin:meta?meta.nearDbz:null,
        radarEko:meta?meta.centerOccurrence===true:false,
        radarDurum:rv.status, radarYas:rv.radarAgeMin,
        // v10.7.68: RainViewer kaldirildi; gercek yagis gozlemi artik
        // reality-precip katmanindan gelir. radar* alanlari geriye donuk
        // uyumluluk icin duruyor ve daima bos/false doner.
        gozlemKaynak:(lastWeatherPos&&lastWeatherPos.precipObservation)?lastWeatherPos.precipObservation.kaynak:null,
        gozlemDurum:(lastWeatherPos&&lastWeatherPos.precipObservation)?lastWeatherPos.precipObservation.durum:null,
        gozlemMm:(lastWeatherPos&&lastWeatherPos.precipObservation)?(lastWeatherPos.precipObservation.mmSaat??null):null,
        gozlemKalite:(lastWeatherPos&&lastWeatherPos.precipObservation)?(lastWeatherPos.precipObservation.kalite??null):null,
        gozlemModelYedegi:(lastWeatherPos&&lastWeatherPos.precipObservation)?lastWeatherPos.precipObservation.modelYedegi===true:false,
        uyduBulut:sat?(sat.localCloudPct??sat.observedCloud??null):null,
        uyduYas:sat?sat.ageMinutes:null, uyduKaynak:sat?sat.source:null,
        wttrTip:w.type||null, wttrMm:w.precip??null, wttrKarar:w.health?.decisionState||null,
        coreMm:core.map(x=>x.precipitation), coreBulut:core.map(x=>x.cloudCover)
      };
    }catch(e){return {__hata:String(e&&e.message||e)};}})()`), 45000, ad);
  }

  async function aramaYap(sorgu) {
    return await zamanSinirli(ev(`(async()=>{try{
      const q=${JSON.stringify(sorgu)};
      const ph=(typeof detectProvinceHint==='function')?detectProvinceHint(q):"";
      const pq=(typeof removeProvinceFromQuery==='function')?removeProvinceFromQuery(q,ph):q;
      const [om,nom]=await Promise.all([
        searchOpenMeteoLocations(q,ph).catch(e=>({durum:'hata',sonuclar:[],error:String(e)})),
        searchNominatimLocations(q).catch(e=>({durum:'hata',sonuclar:[],error:String(e)}))
      ]);
      window.__ghSearchDiagnostics={query:q,language:activeLanguage,providers:[om,nom].map(r=>({status:r?.durum,count:r?.sonuclar?.length||0,error:r?.error||null}))};
      let liste=[...(om?.sonuclar||[]),...(nom?.sonuclar||[])];
      if(typeof dedupeSearchResults==='function') liste=dedupeSearchResults(liste,pq);
      if(typeof isAllowedSearchResult==='function') liste=liste.filter(isAllowedSearchResult);
      if(typeof scoreSearchResult==='function') liste=liste.map(i=>scoreSearchResult(i,q,ph,pq));
      if(typeof suppressShadowedAdministrativeCentroids==='function') liste=suppressShadowedAdministrativeCentroids(liste);
      liste=liste.sort((a,b)=>b.score-a.score).slice(0,12);
      return liste.map(x=>({ad:x.label||x.name,name:x.name,tip:x.type,kaynak:x.source||'open-meteo',
        puan:Math.round(x.score||0),lat:Number(x.latitude),lon:Number(x.longitude)}));
    }catch(e){return {__hata:String(e&&e.message||e)};}})()`), 25000, 'arama:'+sorgu);
  }

  /* SIRA ÖNEMLİ: önce ÖLDÜR, ölümü bekle, sonra sil.
   *
   * ÖLÇÜLEN GEREKÇE (31.08.2026): eski hali `SIGTERM` gönderip 300 ms sonra
   * siliyordu. Chromium SIGTERM'i "temiz kapanış" sayar ve kapanırken profil
   * dizinini YENİDEN YAZAR; 300 ms de ölümü garanti etmez. Sonuç: dizin
   * silindikten sonra geri geliyordu. `/tmp` altında 2 gün yaşamış bir
   * `gh-canli-*` yetimi bu davranışın kanıtıdır.
   *
   * Bu sürücü DETERMİNİSTİK KAPIDA kullanılıyor (shadow-enjeksiyon-v10.7.68),
   * yani sızıntı her çekirdek koşusunda birikiyordu.
   */
  async function kapat() {
    try { ws.close(); } catch {}
    if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
      // SUREC GRUBUNU oldur; yalniz ebeveyni degil.
      stopOwnBrowser(chrome);
    }
    // Profiline bagli ayrilmis (zygote/renderer/crashpad) surecleri temizle.
    try {
      const { execSync } = require('node:child_process');
      if (process.platform !== 'win32') execSync(`pkill -9 -f "${profile}" || true`);
    } catch {}
    // Olumu bekle: yazma imkani kalmasin.
    await Promise.race([
      new Promise(r => { if (chrome.exitCode !== null || chrome.signalCode !== null) r(true); else chrome.once('exit', () => r(true)); }),
      bekle(2000)
    ]);
    if (server) await new Promise(r => server.close(r));
    await bekle(150);
    // "Sildim" demek yetmez; GITTIGINI dogrula.
    for (let i = 0; i < 3; i++) {
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
      if (!fs.existsSync(profile)) break;
    }
  }

  // v10.8.45: ham CDP komutu (ekran goruntusu, cihaz/renk semasi taklidi) icin.
  return { url, surum, ev, konumOlc, aramaYap, sayfaHatalari, agIstekleri, kapat, cdp: send };
  } catch (error) {
    // Startup failure must close our browser/server even before a driver exists.
    stopOwnBrowser(chrome);
    await Promise.race([new Promise(resolve => chrome.exitCode !== null || chrome.signalCode !== null ? resolve() : chrome.once('exit', resolve)), bekle(2000)]);
    try { fs.rmSync(profile, {recursive:true,force:true}); } catch {}
    if (server) { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
    throw error;
  }
}

function mesafeKm(aLat, aLon, bLat, bLon) {
  const R = 6371, d = Math.PI / 180;
  const dLat = (bLat - aLat) * d, dLon = (bLon - aLon) * d;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}


function kaynakSurumu(html) {
  const meta = html.match(/<meta\s+name="gh-version"\s+content="(v\d+\.\d+\.\d+)"/i);
  const legacy = html.match(/<title>[^<]*(v\d+\.\d+\.\d+)/i);
  const version = meta?.[1] || legacy?.[1];
  if (!version) throw new Error("Kaynak HTML sürüm etiketi bulunamadı.");
  return version;
}

module.exports = { surucuBaslat, kaynakSurumu, mesafeKm, bekle };
