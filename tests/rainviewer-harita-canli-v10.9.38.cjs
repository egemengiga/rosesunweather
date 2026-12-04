'use strict';
/* v10.9.38 — elle/ağlı harita kanıtı (deploy kapısının parçası DEĞİL).
 *
 * Gerçek yayın adresinde (TEST/CANLI) gerçek açılış akışını çalıştırır:
 * konum -> getWeather -> yağış gözlemi (RainViewer + H40B/H63) -> harita.
 * Haritada hangi katmanın gerçekten çizildiğini, rozet/notu, RainViewer
 * karolarının HTTP yanıtlarını ve görünür karolardaki eko piksel sayısını
 * kaydeder; boş haritayı başarı saymaz (karo 200 + çözümlenmiş PNG + sayım).
 * Ardından KONTROLLÜ enjeksiyonla RainViewer kapsama dışı ve ağ hatası
 * senaryolarında uydu yedeğine geçişi aynı sayfada doğrular.
 *
 * Kullanım:
 *   GH_HEDEF=https://test.rosesunweather.com/ GH_PROFIL=<dizin> GH_KANIT=<dizin> \
 *   GH_ASAMA=kontrol|onceki GH_PROFIL_SIL=1 node tests/rainviewer-harita-canli-v10.9.38.cjs
 * GH_ASAMA=onceki yalnız eski sürümü açıp SW/önbellek/sayaç durumunu kaydeder
 * (aynı profil yeni yayından sonra GH_ASAMA=kontrol ile yeniden açılır).
 * Tarayıcı ve profil sahipliği bu sürece aittir; finally içinde kapatılır.
 */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn } = require('node:child_process');

const HEDEF = (process.env.GH_HEDEF || 'https://test.rosesunweather.com/').replace(/\/?$/, '/');
const ORIGIN = new URL(HEDEF).origin;
const ASAMA = process.env.GH_ASAMA || 'kontrol';
// Kanıt dizini tarayıcı profili DEĞİLDİR (süpürücü kapsamı dışında kalır).
const KANIT = process.env.GH_KANIT || path.join(os.tmpdir(), 'rv38-harita-kanit-' + require('node:crypto').randomUUID());
// Profil, kayıtlı `gh-canli-` ailesindendir (tests/lib/oksuz-temizle.cjs):
// sahibi ölürse proje süpürücüsü yetim profili/süreci temizleyebilir.
const PROFIL = process.env.GH_PROFIL || fs.mkdtempSync(path.join(os.tmpdir(), 'gh-canli-v938-harita-'));
const PROFIL_SIL = process.env.GH_PROFIL_SIL === '1' || !process.env.GH_PROFIL;
const KONUMLAR = JSON.parse(process.env.GH_KONUMLAR || JSON.stringify([
  { ad: 'Artvin', lat: 41.18277, lon: 41.81829 },
  { ad: 'Bandirma-Pasabayir', lat: 40.3442318, lon: 27.9668885 }
]));
const ENJEKSIYON = process.env.GH_ENJEKSIYON !== '0';
fs.mkdirSync(KANIT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sonuc = { hedef: HEDEF, asama: ASAMA, basla: new Date().toISOString(), konumlar: [], hatalar: [],
  kapsam: 'gerçek yayın + gerçek sağlayıcı ağı; enjeksiyon adımları kontrollü replay, saha gözlemi değildir' };
let chrome, baglanti;

async function baglan(url) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const bekleyen = new Map(); const ag = new Map();
  const gonder = (method, params = {}) => new Promise((r, j) => {
    const n = ++id, t = setTimeout(() => { bekleyen.delete(n); j(Error(method + ' zaman asimi')); }, 20000);
    bekleyen.set(n, { r, j, t }); ws.send(JSON.stringify({ id: n, method, params }));
  });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && bekleyen.has(m.id)) { const h = bekleyen.get(m.id); bekleyen.delete(m.id); clearTimeout(h.t); m.error ? h.j(Error(m.error.message)) : h.r(m.result); }
    if (m.method === 'Runtime.exceptionThrown') sonuc.hatalar.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Network.responseReceived') {
      const u = m.params.response.url;
      if (/tilecache\.rainviewer\.com|api\.rainviewer\.com|view\.eumetsat\.int\/geoserver\/.*GetMap/i.test(u))
        ag.set(m.params.requestId, { url: u.replace(/\?.*$/, (q) => q.length > 160 ? q.slice(0, 160) + '…' : q), status: m.params.response.status, mime: m.params.response.mimeType });
    }
    if (m.method === 'Network.loadingFinished' && ag.has(m.params.requestId)) ag.get(m.params.requestId).bayt = m.params.encodedDataLength;
  };
  const deg = async ifade => {
    const r = await gonder('Runtime.evaluate', { expression: ifade, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await gonder('Page.enable'); await gonder('Runtime.enable'); await gonder('Network.enable');
  return { gonder, deg, ag, kapat: () => ws.close() };
}
async function bekle(c, ifade, etiket, ms) {
  for (let i = 0; i < ms / 250; i++) { try { if (await c.deg(ifade)) return true; } catch {} await sleep(250); }
  throw Error('bekleme: ' + etiket);
}
const SAYAC = `new Promise(res=>{try{const q=indexedDB.open('rosesun-announcements',1);q.onupgradeneeded=()=>q.result.createObjectStore('shows');q.onerror=()=>res(null);q.onsuccess=()=>{const d=q.result;try{const t=d.transaction('shows'),g=t.objectStore('shows').get('external-use-v10.9.30');g.onsuccess=()=>{res(g.result||null)};t.oncomplete=()=>d.close();}catch(e){d.close();res(null)}}}catch(e){res(null)}})`;
const KIMLIK = `(async()=>({surum:document.getElementById('ghVersionLine')?.textContent||null,ortam:document.querySelector('meta[name="gh-environment"]')?.content||null,build:document.querySelector('meta[name="gh-build"]')?.content||null,sw:navigator.serviceWorker?.controller?.scriptURL||null,onbellek:await caches.keys(),duyuruAcik:!!document.getElementById('ghAnnouncement')?.open,duyuruVar:!!document.getElementById('ghAnnouncement'),konumKaydi:localStorage.getItem('last_selected_location'),sayac:await ${SAYAC}}))()`;
// Görünür RainViewer karolarını CORS ile yeniden okuyup eko pikseli sayar
// (Leaflet <img> tuvali kirlettiği için doğrudan okunamaz).
const PIKSEL = `(async()=>{const s=precipMapState,o=s.overlay;if(!o||!o._tiles)return null;const kap=s.map.getContainer().getBoundingClientRect();let karo=0,cozulen=0,eko=0,zayif=0,toplam=0;const urls=[];for(const k in o._tiles){const t=o._tiles[k];if(!t.el||!t.loaded)continue;const q=t.el.getBoundingClientRect();if(!(q.right>kap.left&&q.left<kap.right&&q.bottom>kap.top&&q.top<kap.bottom))continue;karo++;urls.push(t.el.src);}for(const u of [...new Set(urls)]){try{const r=await fetch(u,{mode:'cors',credentials:'omit'});const b=await createImageBitmap(await r.blob());const cv=new OffscreenCanvas(b.width,b.height),x=cv.getContext('2d');x.drawImage(b,0,0);const d=x.getImageData(0,0,b.width,b.height).data;cozulen++;for(let i=0;i<d.length;i+=4){toplam++;if(d[i+3]===0)continue;const mavi=d[i+2]>d[i]+40;if(mavi||d[i+3]===255)eko++;else zayif++;}}catch(e){}}return {gorunurKaro:karo,benzersizKaro:new Set(urls).size,cozulen,ekoPiksel:eko,zayifPiksel:zayif,toplamPiksel:toplam,ornekKaro:urls[0]||null}})()`;
const DURUM = `(()=>{const s=precipMapState,t=s.overlayTanim||null,v=lastWeatherPos?.precipObservation||null,e=v?.rainviewerEvidence||null,d=lastExperimentalDecision||null;const txt=id=>document.getElementById(id)?.textContent?.trim()||'';return {harita:{kimlik:t?.kimlik||null,katman:t?.katman||null,tur:t?.tur||null,sablon:t?.urlSablonu||null,wmsTime:t?.wmsTime||null,gorselOnly:t?.gorselOnly??null,yuklenen:s.overlayYuklenenSayaci||0,hatali:!!s.overlayHatali,hataliKaro:s.failedTiles?.size||0,zoom:s.map?.getZoom?.()??null},rozet:txt('precipMapBadge'),not:txt('precipMapNote'),karar:{kaynak:v?.kaynak||null,durum:v?.durum||null,mmSaat:v?.mmSaat??null,kalite:v?.kalite??null,yas:v?.yasDakika??null,model:!!v?.modelYedegi},rv:e?{status:e.status,reason:e.reason||null,frame:e.frame?new Date(e.frame*1000).toISOString():null,yasDk:e.ageMinutes??null,merkezDbz:e.centerDbz??null,islak:e.wetPixels??null,ornek:e.samples??null,tile:e.tile||null}:null,deneysel:d?{taban:d.baselinePct,son:d.experimentalPct,delta:d.delta,yon:d.mergeDirection,agirlik:d.contribution?.weight,kullanildi:d.actualDecisionUsed,adaptorKaynak:d.adapter?.source||null,adaptorOrnek:d.adapter?.spatial?.ornekSayisi??null,adaptorIslak:d.adapter?.spatial?.islakNoktaSayisi??null,gozlemOrnek:v?.uzamsal?.ornekSayisi??null,gozlemIslak:v?.uzamsal?.islakNoktaSayisi??null,modCumlesi:document.querySelector('#precipObservationContent .rounded-full')?.textContent||null}:null,kart:txt('precipObservationContent').slice(0,1400)}})()`;

async function haritaAc(c) {
  // Kullanıcı yolu: "Meraklısına" paneli açılır (toggleCurious haritayı tembel kurar).
  await c.deg(`(()=>{const k=document.getElementById('curiousContent');if(k&&k.classList.contains('hidden'))toggleCurious();else ensurePrecipMap();const w=document.getElementById('precipObservationContainer');if(w)w.scrollIntoView({block:'center'});return true})()`);
  await bekle(c, `!!precipMapState?.map && !!precipMapState.overlayTanim`, 'harita kuruldu', 20000);
  await bekle(c, `(precipMapState.overlayYuklenenSayaci||0)>0 || precipMapState.overlayHatali===true`, 'karo yüklendi', 25000);
  await sleep(1500);
}
async function ekran(c, ad) {
  // Yardım/duyuru/kurulum kaplamaları yalnız görüntü anında GÖRSEL olarak gizlenir
  // (kapatma işleyicisi çağrılmaz, sayaç/depolama değişmez), sonra geri alınır.
  await c.deg(`(()=>{const s=document.createElement('style');s.id='gh-kanit-gizle';s.textContent='[id$="Overlay"],#ghPwaYukleKarti,dialog[open]{visibility:hidden!important}';document.head.appendChild(s);return true})()`);
  // Kartın üst kenarını (rozet) ve haritayı birlikte al.
  const r = await c.deg(`(()=>{const e=document.getElementById('precipMapWrap');e.scrollIntoView({block:'center'});const q=e.getBoundingClientRect();return {x:q.left+scrollX,y:q.top+scrollY,w:q.width,h:q.height}})()`);
  await sleep(900);
  try {
    const g = await c.gonder('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 1 } });
    const yol = path.join(KANIT, ad + '.png'); fs.writeFileSync(yol, Buffer.from(g.data, 'base64')); return yol;
  } finally {
    await c.deg(`(()=>{document.getElementById('gh-kanit-gizle')?.remove();return true})()`);
  }
}

async function main() {
  // Proje sözleşmesi (oksuz-temizle-v10.8.31): profil açan her harness başlarken
  // yalnız sahibi ölmüş harness profillerini süpürür; canlı sahipliye dokunmaz.
  require('./lib/oksuz-temizle.cjs').baslangicSupur();
  // Saklanan profilde önceki koşunun port dosyası kalır; yenisini okumak için sil.
  fs.rmSync(path.join(PROFIL, 'DevToolsActivePort'), { force: true });
  chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--window-size=412,915', `--user-data-dir=${PROFIL}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
  fs.writeFileSync(path.join(KANIT, `tarayici-sahiplik-${ASAMA}.json`), JSON.stringify({ pid: chrome.pid, ebeveyn: process.pid, profil: PROFIL }));
  let port;
  for (let i = 0; i < 100; i++) { try { port = fs.readFileSync(path.join(PROFIL, 'DevToolsActivePort'), 'utf8').split('\n')[0]; break; } catch {} await sleep(100); }
  if (!port) throw Error('DevTools portu yok');
  const liste = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  baglanti = await baglan(liste.find(x => x.type === 'page').webSocketDebuggerUrl);
  const c = baglanti;
  await c.gonder('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true });

  for (const [i, k] of KONUMLAR.entries()) {
    const kayit = { ad: k.ad, lat: k.lat, lon: k.lon };
    // İlk konumda mevcut kayıt varsa (eski sürüm profili) KORUNUR; ölçülür.
    const ilkVeKayitli = i === 0 && ASAMA === 'kontrol' && process.env.GH_KONUM_KORU === '1';
    if (!ilkVeKayitli) {
      await c.gonder('Page.navigate', { url: ORIGIN + '/favicon.ico' }); await sleep(400);
      await c.deg(`localStorage.setItem('gercek_hava_language','tr');localStorage.setItem('last_selected_location',JSON.stringify({lat:${k.lat},lon:${k.lon},name:${JSON.stringify(k.ad)},source:'manual'}));true`);
    }
    await c.gonder('Page.navigate', { url: HEDEF });
    await bekle(c, `document.readyState==='complete' && typeof getWeather==='function'`, 'sayfa hazır', 30000);
    await sleep(4500); // SW yenilemesi olabilir; ardından yeniden hazır bekle
    await bekle(c, `document.readyState==='complete' && typeof getWeather==='function'`, 'SW sonrası hazır', 30000);
    kayit.kimlik = await c.deg(KIMLIK);
    if (ASAMA === 'onceki') { sonuc.konumlar.push(kayit); break; }
    await bekle(c, `!!lastWeatherPos?.precipObservation && lastWeatherPos.precipObservation.rainviewerEvidence!==undefined`, 'yağış gözlemi', 45000);
    await sleep(1500);
    await haritaAc(c);
    kayit.gercek = await c.deg(DURUM);
    kayit.gercek.piksel = await c.deg(PIKSEL);
    kayit.gercek.ekran = await ekran(c, `${ASAMA}-${k.ad}-gercek`);
    if (ENJEKSIYON) {
      kayit.enjeksiyon = {};
      for (const [ad, ev] of [['kapsama-disi', { status: 'OUT_OF_COVERAGE', reason: 'coverage_mask' }], ['ag-hatasi', { status: 'SOURCE_ERROR', reason: 'Failed to fetch' }]]) {
        await c.deg(`(()=>{const v={...lastWeatherPos.precipObservation,rainviewerEvidence:${JSON.stringify(ev)}};initPrecipMap(lastWeatherPos.lat,lastWeatherPos.lon,v);return true})()`);
        await sleep(500);
        try { await bekle(c, `(precipMapState.overlayYuklenenSayaci||0)>0 || precipMapState.overlayHatali===true || !precipMapState.overlay`, 'enjeksiyon karo', 25000); } catch (e) { sonuc.hatalar.push(ad + ': ' + e.message); }
        await sleep(1200);
        const s = await c.deg(DURUM); delete s.kart;
        s.ekran = await ekran(c, `${ASAMA}-${k.ad}-${ad}`);
        kayit.enjeksiyon[ad] = s;
      }
    }
    sonuc.konumlar.push(kayit);
  }
  sonuc.ag = [...c.ag.values()];
  sonuc.agOzet = {
    rvKaro200: sonuc.ag.filter(x => /tilecache\.rainviewer\.com\/v2\/radar\//.test(x.url) && x.status === 200).length,
    rvKaroHata: sonuc.ag.filter(x => /tilecache\.rainviewer\.com/.test(x.url) && x.status >= 400).length,
    rvMeta200: sonuc.ag.filter(x => /api\.rainviewer\.com/.test(x.url) && x.status === 200).length,
    h40bGetMap200: sonuc.ag.filter(x => /eumetsat/.test(x.url) && x.status === 200).length
  };
}

main().catch(e => { sonuc.hata = String(e.stack || e); process.exitCode = 1; }).finally(async () => {
  if (baglanti) { try { await baglanti.gonder('Browser.close'); } catch {} baglanti.kapat(); }
  if (chrome && chrome.exitCode === null) {
    await Promise.race([new Promise(r => chrome.once('exit', r)), sleep(3000)]);
    if (chrome.exitCode === null) { chrome.kill('SIGTERM'); await Promise.race([new Promise(r => chrome.once('exit', r)), sleep(3000)]); }
  }
  const kapandi = chrome ? (chrome.exitCode !== null || chrome.signalCode !== null) : true;
  if (PROFIL_SIL && kapandi) fs.rmSync(PROFIL, { recursive: true, force: true });
  sonuc.temizlik = { pid: chrome?.pid, cikis: chrome?.exitCode, sinyal: chrome?.signalCode, kapandi, profilSilindi: PROFIL_SIL ? !fs.existsSync(PROFIL) : 'korundu (sonraki aşama)' };
  sonuc.bitis = new Date().toISOString();
  const yol = path.join(KANIT, `sonuc-${ASAMA}-${new URL(HEDEF).hostname}.json`);
  fs.writeFileSync(yol, JSON.stringify(sonuc, null, 2));
  console.log('RV HARITA KANIT', process.exitCode ? 'HATA' : 'TAMAM', yol);
});
