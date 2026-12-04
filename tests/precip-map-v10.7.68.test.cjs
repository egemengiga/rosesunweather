/*
 * v10.7.68 — Yagis haritasi kaynak yonlendirme kapisi (GERCEK CHROMIUM).
 *
 * Neyi kanitlar: haritadaki kaplama, kartin okudugu kaynakla AYNI mi?
 * RainViewer duzeninde bu tutarlilik yoktu; kart bir kaynaktan, harita baska
 * bir tile'dan besleniyordu.
 *
 * Hedef ortam TEST'tir (test.rosesunweather.com). Canliya dokunmaz.
 * Calistirma:  node tests/precip-map-v10.7.68.test.cjs
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const { baslangicSupur } = require('./lib/oksuz-temizle.cjs');

const TEST = process.env.GH_TEST_URL || 'https://test.rosesunweather.com/';

let bulgular = [];
function kontrol(iddia, gecti, kanit) {
  console.log(`  ${gecti ? '✅' : '❌'} ${iddia}${gecti ? '' : ' | ' + kanit}`);
  if (!gecti) bulgular.push(`${iddia} | ${kanit}`);
}

function istek(port, yol, metot) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: yol, method: metot || 'GET' }, res => {
      let veri = '';
      res.on('data', p => veri += p);
      res.on('end', () => { try { resolve(JSON.parse(veri)); } catch (e) { reject(e); } });
    });
    r.on('error', reject);
    r.end();
  });
}

async function bekle(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {
  const bin = process.env.CHROME_BIN || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : 'google-chrome');
  try { baslangicSupur(); } catch {}   // v10.8.31: once eski oksuzleri supur
  const profil = fs.mkdtempSync('/tmp/izolasyon-profil-');
  const chrome = spawn(bin, [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--user-data-dir=${profil}`, '--remote-debugging-port=0'
  ], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });

  let port = null;
  chrome.stderr.on('data', d => {
    const m = String(d).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
    if (m) port = Number(m[1]);
  });
  for (let i = 0; i < 100 && !port; i++) await bekle(100);
  if (!port) { console.error('Chromium portu alinamadi'); chrome.kill(); process.exit(1); }
  console.log(`Chromium CDP portu: ${port}\n`);

  const WebSocket = require('node:worker_threads') && null; // ws yok; CDP HTTP + fetch domain kullanmayacagiz
  // CDP yerine basit yol: her origin icin ayri sekme acip Runtime.evaluate
  // yapmak ws gerektirir. ws bagimliligi olmadan, Chromium'un
  // --dump-dom benzeri yollari yeterli degil. Bu yuzden minimal ws istemcisi:
  const net = require('node:net');
  const crypto = require('node:crypto');

  function wsBaglan(wsUrl) {
    return new Promise((resolve, reject) => {
      const u = new URL(wsUrl);
      const anahtar = crypto.randomBytes(16).toString('base64');
      const soket = net.connect(Number(u.port), u.hostname, () => {
        soket.write(
          `GET ${u.pathname}${u.search} HTTP/1.1\r\n` +
          `Host: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${anahtar}\r\nSec-WebSocket-Version: 13\r\n\r\n`
        );
      });
      let elKitabi = false;
      let tampon = Buffer.alloc(0);
      const bekleyen = new Map();
      let sonId = 0;
      soket.on('data', veri => {
        tampon = Buffer.concat([tampon, veri]);
        if (!elKitabi) {
          const son = tampon.indexOf('\r\n\r\n');
          if (son < 0) return;
          elKitabi = true;
          tampon = tampon.subarray(son + 4);
          resolve({
            gonder(metot, parametre) {
              const id = ++sonId;
              const govde = JSON.stringify({ id, method: metot, params: parametre || {} });
              const yuk = Buffer.from(govde);
              let baslik;
              if (yuk.length < 126) baslik = Buffer.from([0x81, 0x80 | yuk.length]);
              else { baslik = Buffer.alloc(4); baslik[0] = 0x81; baslik[1] = 0xFE; baslik.writeUInt16BE(yuk.length, 2); }
              const maske = crypto.randomBytes(4);
              const maskeli = Buffer.alloc(yuk.length);
              for (let i = 0; i < yuk.length; i++) maskeli[i] = yuk[i] ^ maske[i % 4];
              soket.write(Buffer.concat([baslik, maske, maskeli]));
              return new Promise(r => bekleyen.set(id, r));
            },
            kapat() { soket.destroy(); }
          });
        }
        while (tampon.length >= 2) {
          const uzunlukBiti = tampon[1] & 0x7F;
          let ofset = 2, uzunluk = uzunlukBiti;
          if (uzunlukBiti === 126) { if (tampon.length < 4) return; uzunluk = tampon.readUInt16BE(2); ofset = 4; }
          else if (uzunlukBiti === 127) { if (tampon.length < 10) return; uzunluk = Number(tampon.readBigUInt64BE(2)); ofset = 10; }
          if (tampon.length < ofset + uzunluk) return;
          const govde = tampon.subarray(ofset, ofset + uzunluk).toString();
          tampon = tampon.subarray(ofset + uzunluk);
          try {
            const m = JSON.parse(govde);
            if (m.id && bekleyen.has(m.id)) { bekleyen.get(m.id)(m.result); bekleyen.delete(m.id); }
          } catch (_) {}
        }
      });
      soket.on('error', reject);
    });
  }

  async function sayfaAc(url) {
    const hedef = await istek(port, `/json/new?${encodeURIComponent(url)}`, 'PUT');
    const c = await wsBaglan(hedef.webSocketDebuggerUrl);
    await c.gonder('Page.enable');
    await c.gonder('Runtime.enable');
    await bekle(5000);
    return { c, id: hedef.id };
  }

  async function calistir(c, ifade) {
    const r = await c.gonder('Runtime.evaluate', { expression: ifade, returnByValue: true, awaitPromise: true });
    return r && r.result ? r.result.value : undefined;
  }

  const NOKTALAR = [
    ['Bandirma',  40.3517,  27.9743, 'eumetsat', /H40B|H63/i],
    ['Toronto',   43.7000, -79.4200, 'north-america', /MRMS|ECCC|Radar mosaic|Radarmosaik|Radar moza/i],
    ['Auckland', -36.8500, 174.7600, null,   /doğrudan gözlem|direct observation|direkte Beobachtung/i],
    ['Sidney',   -33.8688, 151.2093, null,   /doğrudan gözlem|direct observation|direkte Beobachtung/i]
  ];

  try {
    const t = await sayfaAc(TEST);
    await calistir(t.c, `localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'`);

    // Bu kapı tam hava render'ı gerektirir. VPS günlük Open-Meteo kotası
    // dolmuşsa konum değişimi render olmaz ve önceki konumun H40B state'i yeni
    // konumda kalır; bunu ürün/source-arbitration hatası diye raporlamak yanlış
    // pozitiftir. Tek preflight ile açık RATE_LIMITED üret, retry/bypass yapma.
    const kota = await calistir(t.c, `(async()=>{
      const u='https://api.open-meteo.com/v1/forecast?latitude=40.3517&longitude=27.9743&current=temperature_2m&models=best_match&timezone=auto';
      const r=await fetch(u,{cache:'no-store'});
      let reason=null; try{reason=(await r.json())?.reason||null}catch(_){}
      return {status:r.status,retryAfter:r.headers.get('retry-after'),reason};
    })()`);
    if (kota?.status === 429) {
      const e = new Error(kota.reason || 'Open-Meteo HTTP 429');
      e.rateLimited = true; e.retryAfter = kota.retryAfter; throw e;
    }

    // v10.7.68 GERCEK lazy-load: Leaflet sayfa acilisinda YUKLENMEZ.
    // Bu yuzden burada L'nin TANIMSIZ olmasi beklenir; yuklenmesi panel
    // acildiktan sonra dogrulanir (asagida, ilk nokta turunda).
    const leafletErken = await calistir(t.c, `typeof L !== 'undefined'`);
    kontrol('LAZY: sayfa acilisinda Leaflet YUKLENMEMIS', leafletErken === false, `L=${leafletErken}`);

    // LAZY INIT: panel acilmadan harita kurulmamis olmali
    const erkenHarita = await calistir(t.c, `!!(typeof precipMapState !== "undefined" && precipMapState.map)`);
    kontrol('LAZY: panel acilmadan harita kurulMAMIS', erkenHarita === false, `map=${erkenHarita}`);

    for (const [ad, lat, lon, beklenenKaynak, rozetDeseni] of NOKTALAR) {
      await calistir(t.c, `(()=>{try{getWeather(${lat},${lon},${JSON.stringify(ad)});}catch(e){return String(e);} return 'ok';})()`);
      await bekle(9000);
      // Panel kapaliysa ac
      const acik = await calistir(t.c, `!document.getElementById('curiousContent').classList.contains('hidden')`);
      if (!acik) { await calistir(t.c, `toggleCurious(); 'ok'`); await bekle(4000); }
      await bekle(3000);
      // Leaflet lazy-init ve ilk WMS katmanı ağdan bağımsız bir yarışa girmesin.
      // Harita state'i oluşana kadar kısa aralıklarla bekle; sabit sleep tek
      // başına yeterli değil (özellikle CI/Netlify cold-start koşulunda).
      for (let deneme = 0; deneme < 20; deneme += 1) {
        const hazir = await calistir(t.c, `!!(typeof precipMapState !== "undefined" && precipMapState.map)`);
        if (hazir) break;
        await bekle(500);
      }

      const leafletSonra = await calistir(t.c, `typeof L !== 'undefined'`);
      kontrol(`${ad}: panel acilinca Leaflet yuklenmis`, leafletSonra === true, `L=${leafletSonra}`);
      const haritaVar = await calistir(t.c, `!!(typeof precipMapState !== "undefined" && precipMapState.map)`);
      const kaplama = await calistir(t.c, `(typeof precipMapState !== "undefined" && precipMapState.overlay) ? (precipMapState.overlay.wmsParams && precipMapState.overlay.wmsParams.layers) || 'katman-yok' : null`);
      const rozet = await calistir(t.c, `(document.getElementById('precipMapBadge')||{}).textContent||''`);
      const gorunur = await calistir(t.c, `!document.getElementById('precipMapWrap').classList.contains('hidden')`);
      const kartKaynak = await calistir(t.c, `(lastWeatherPos && lastWeatherPos.precipObservation && lastWeatherPos.precipObservation.kaynak) || null`);

      console.log(`  ${ad}: harita=${haritaVar} gorunur=${gorunur} kaplama=${JSON.stringify(kaplama)} kartKaynak=${kartKaynak}`);
      console.log(`    rozet: ${JSON.stringify(String(rozet).trim().slice(0,70))}`);

      kontrol(`${ad}: harita kuruldu`, haritaVar === true, `map=${haritaVar}`);
      kontrol(`${ad}: harita gorunur`, gorunur === true, `gorunur=${gorunur}`);
      kontrol(`${ad}: rozet dogru`, rozetDeseni.test(String(rozet)), `rozet="${String(rozet).trim().slice(0,80)}"`);

      if (beklenenKaynak === 'eumetsat') {
        kontrol(`${ad}: coverage/freshness/validity sonucu H40B veya H63`,
          kartKaynak === 'h40b' || kartKaynak === 'h63', `kart=${kartKaynak}`);
        if (kartKaynak === 'h40b') {
          kontrol(`${ad}: H40B kaplamasi cizildi`, String(kaplama).includes('h40b'), `kaplama=${kaplama}`);
          kontrol(`${ad}: rozette "radar" YAZMAMALI`, !/radar/i.test(String(rozet)), `rozet="${String(rozet).trim()}"`);
          kontrol(`${ad}: kart, rozet ve harita H40B`, /H40B/i.test(String(rozet)),
            `kart=${kartKaynak} rozet=${String(rozet).trim()} kaplama=${kaplama}`);
        } else if (kartKaynak === 'h63') {
          kontrol(`${ad}: H63 kaplamasi cizildi`, String(kaplama).includes('h63'), `kaplama=${kaplama}`);
          kontrol(`${ad}: rozette "radar" YAZMAMALI`, !/radar/i.test(String(rozet)), `rozet="${String(rozet).trim()}"`);
          kontrol(`${ad}: kart, rozet ve harita H63`, /H63/i.test(String(rozet)),
            `kart=${kartKaynak} rozet=${String(rozet).trim()} kaplama=${kaplama}`);
        }
      } else if (beklenenKaynak === 'north-america') {
        kontrol(`${ad}: coverage/freshness/validity sonucu MRMS veya ECCC`,
          kartKaynak === 'mrms' || kartKaynak === 'eccc', `kart=${kartKaynak}`);
        if (kartKaynak === 'mrms') {
          kontrol(`${ad}: MRMS kaplamasi cizildi`, String(kaplama).includes('conus_base_reflectivity_mosaic'),
            `kaplama=${kaplama}`);
          kontrol(`${ad}: kart, rozet ve harita MRMS`, /MRMS/i.test(String(rozet)),
            `kart=${kartKaynak} rozet=${String(rozet).trim()} kaplama=${kaplama}`);
        } else if (kartKaynak === 'eccc') {
          kontrol(`${ad}: ECCC kaplamasi cizildi`, String(kaplama).includes('RADAR_1KM_RRAI'), `kaplama=${kaplama}`);
          kontrol(`${ad}: kart, rozet ve harita ECCC`, /ECCC|Radar mosaic|Radarmosaik|Radar moza/i.test(String(rozet)),
            `kart=${kartKaynak} rozet=${String(rozet).trim()} kaplama=${kaplama}`);
        }
      } else if (beklenenKaynak === 'eccc') {
        kontrol(`${ad}: ECCC kaplamasi cizildi`, String(kaplama).includes('RADAR_1KM_RRAI'), `kaplama=${kaplama}`);
      } else {
        kontrol(`${ad}: kaplama CIZILMEMELI (gozlem yok)`, kaplama === null, `kaplama=${kaplama}`);
      }
      // Kart ile harita ayni kaynagi gostermeli
      if (kartKaynak && beklenenKaynak && beklenenKaynak !== 'north-america' && beklenenKaynak !== 'eumetsat') {
        kontrol(`${ad}: kart ve harita ayni kaynak`, kartKaynak === beklenenKaynak,
          `kart=${kartKaynak} harita=${beklenenKaynak}`);
      }
    }

    const sayfaHatasi = await calistir(t.c, `(window.__hatalar||[]).length`);
    t.c.kapat();
  } finally {
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    await bekle(300);
    try { fs.rmSync(profil, { recursive: true, force: true }); } catch {}
  }

  console.log('');
  if (bulgular.length) {
    console.log(`HARITA: ${bulgular.length} BULGU`);
    bulgular.forEach(b => console.log('  - ' + b));
    process.exit(1);
  }
  console.log('HARITA: PASS');
})().catch(error => {
  if (error?.rateLimited) {
    console.log(`HARITA: RATE_LIMITED — ${error.message}${error.retryAfter ? ` · Retry-After=${error.retryAfter}` : ' · Retry-After yok'}`);
    process.exitCode = 75;
    return;
  }
  console.error(error);
  process.exitCode = 1;
});
