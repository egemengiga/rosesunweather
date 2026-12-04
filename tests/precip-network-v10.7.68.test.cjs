/*
 * v10.7.68 — Yagis haritasi AG KONTRATI kapisi (GERCEK CHROMIUM + CDP Network).
 *
 * Neyi kanitlar: "Leaflet katman nesnesi olusturuldu" ile "harita GERCEKTEN
 * cizildi" ayrimi. Sadece DOM'a bakan test, tile hic gelmese bile yesil
 * kalabilirdi.
 *
 * Ayrica RainViewer'a SIFIR istek gittigini ve lazy-load sozunun gercekten
 * tutuldugunu (panel acilmadan Leaflet CSS/JS ve tile istegi yok) olcer.
 *
 * DIKKAT — asagidakiler harita trafigi DEGILDIR, kontrata girmez:
 *   msg_fes:clm + STYLES=msg_clm + 21x21  -> bulut maskesi (v10.7.30'dan beri
 *                                            sayfa acilisinda calisir)
 *   REQUEST=GetFeatureInfo                -> kartin golge olcumu (nokta sorgusu)
 * Harita tile'i YALNIZ REQUEST=GetMap'tir.
 *
 * Hedef ortam TEST'tir. Calistirma: node tests/precip-network-v10.7.68.test.cjs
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

function wmsParam(url, name) {
  try {
    const aranan = String(name).toLowerCase();
    for (const [key, value] of new URL(url).searchParams) {
      if (key.toLowerCase() === aranan) return value;
    }
  } catch (_) {}
  return null;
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
      let istemciRef = null;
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
          const istemci = {
            olaylar: [],
            olayDinle(fn) { this._fn = fn; },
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
          };
          istemciRef = istemci;
          resolve(istemci);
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
            else if (m.method && istemciRef && istemciRef._fn) istemciRef._fn(m);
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
    ['Bandirma',  40.3517,  27.9743, 'eumetsat'],
    ['Toronto',   43.7000, -79.4200, 'north-america'],
    ['Auckland', -36.8500, 174.7600, null],
    ['Sidney',   -33.8688, 151.2093, null]
  ];

  const RV = /rainviewer\.com|api\.rainviewer|tilecache/i;
  const EUM = /view\.eumetsat\.int\/geoserver/i;
  // Harita KAPLAMASI yalniz h40b/h63 katmanlaridir. msg_fes:clm (STYLES=msg_clm,
  // 21x21) BULUT MASKESIDIR ve v10.7.30'dan beri sayfa acilisinda calisir;
  // haritayla ilgisi yoktur, lazy-load kontratina girmez.
  const HARITA_KAPLAMASI = /(mtg_fd(%3A|:)h40b|msg_iodc(%3A|:)h63|RADAR_1KM_RRAI|conus_base_reflectivity_mosaic)/i;
  const ECCC = /geo\.weather\.gc\.ca\/geomet/i;
  const MRMS = /nowcoast\.noaa\.gov\/geoserver\/weather_radar\/wms/i;
  const OSM = /tile\.openstreetmap\.org/i;
  const LEAFLET = /unpkg\.com\/leaflet/i;

  try {
    const hedef = await istek(port, `/json/new?${encodeURIComponent(TEST)}`, 'PUT');
    const c = await wsBaglan(hedef.webSocketDebuggerUrl);

    const istekler = [];   // {url}
    const yanitlar = [];   // {url, status}
    let kumulatifRvSayisi = 0;
    c.olayDinle(m => {
      if (m.method === 'Network.requestWillBeSent') {
        istekler.push(m.params.request.url);
        if (RV.test(m.params.request.url)) kumulatifRvSayisi++;
      }
      else if (m.method === 'Network.responseReceived') yanitlar.push({ url: m.params.response.url, status: m.params.response.status });
    });

    await c.gonder('Network.enable');
    await c.gonder('Page.enable');
    await c.gonder('Runtime.enable');
    let openMeteo429 = false;
    for (let deneme = 1; deneme <= 3; deneme++) {
      yanitlar.length = 0;
      istekler.length = 0;
      await c.gonder('Page.navigate', { url: TEST });
      await bekle(9000);
      await calistir(c, `localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'`);
      const r429 = yanitlar.find(y => /api\.open-meteo\.com\/v1\/forecast/i.test(y.url) && y.status === 429);
      if (!r429) { openMeteo429 = false; break; }
      openMeteo429 = true;
      if (deneme < 3) {
        console.log(`  (bilgi) acilista Open-Meteo burst 429 yakalandi, deneme ${deneme}/3; 3 sn soguma bekleniyor...`);
        await bekle(3000);
      }
    }
    if (openMeteo429) {
      const e = new Error('Open-Meteo HTTP 429 — günlük VPS/IP kotası');
      e.rateLimited = true;
      throw e;
    }

    // --- 1. AŞAMA: panel acilmadan ---
    const acilmadanLeaflet = istekler.filter(u => LEAFLET.test(u));
    // Harita TILE'i = GetMap. GetFeatureInfo, kartin golge olcumudur (nokta
    // sorgusu) ve panel acilmadan da calismalidir; harita lazy-load'iyla
    // ilgisi yoktur.
    const acilmadanTile = istekler.filter(u =>
      OSM.test(u) || (HARITA_KAPLAMASI.test(u) && /REQUEST=GetMap/i.test(u)));
    kontrol('LAZY: panel acilmadan Leaflet CSS/JS istegi YOK',
      acilmadanLeaflet.length === 0, `${acilmadanLeaflet.length} istek: ${acilmadanLeaflet.slice(0,2)}`);
    kontrol('LAZY: panel acilmadan OSM/kaplama tile istegi YOK',
      acilmadanTile.length === 0, `${acilmadanTile.length} istek: ${acilmadanTile.slice(0,2)}`);
    const bulutMaskesi = istekler.filter(u => EUM.test(u) && !HARITA_KAPLAMASI.test(u));
    const kartOlcumu = istekler.filter(u => /REQUEST=GetFeatureInfo/i.test(u));
    console.log(`  (bilgi) panel acilmadan: bulut maskesi ${bulutMaskesi.length}, kart golge olcumu ${kartOlcumu.length} — ikisi de beklenen, haritayla ilgisiz`);

    for (const [ad, lat, lon, beklenen] of NOKTALAR) {
      const basla = istekler.length;
      const yanitBasla = yanitlar.length;

      await calistir(c, `(async()=>{try{
        await getWeather(${lat},${lon},${JSON.stringify(ad)},{selectionMode:'manual'});
        const key=precipObservationCoordKey(${lat},${lon});
        for(let i=0;i<400 && hasActiveWeatherRequestForCoord(key);i++) await new Promise(r=>setTimeout(r,100));
      }catch(e){return String(e);} return 'ok';})()`);
      await bekle(2000);
      const acik = await calistir(c, `!document.getElementById('curiousContent').classList.contains('hidden')`);
      if (!acik) { await calistir(c, `toggleCurious(); 'ok'`); }
      await bekle(8000);

      let yeniIstek = istekler.slice(basla);
      let yeniYanit = yanitlar.slice(yanitBasla);
      let eum200 = yeniYanit.filter(y => EUM.test(y.url) && y.status === 200);
      let eccc200 = yeniYanit.filter(y => ECCC.test(y.url) && y.status === 200);
      let mrms200 = yeniYanit.filter(y => MRMS.test(y.url) && y.status === 200);
      let eumGetMap = eum200.filter(y => /REQUEST=GetMap/i.test(y.url) && HARITA_KAPLAMASI.test(y.url));
      let ecccGetMap = eccc200.filter(y => /REQUEST=GetMap/i.test(y.url) && HARITA_KAPLAMASI.test(y.url));
      let mrmsGetMap = mrms200.filter(y => /REQUEST=GetMap/i.test(y.url) && HARITA_KAPLAMASI.test(y.url));
      let osm200 = yeniYanit.filter(y => OSM.test(y.url) && y.status === 200);

      // EUMETSAT nokta sorgusu ilk denemede geçici olarak boş/ulaşılamazsa
      // uygulama güvenli biçimde model yedeğine düşer ve doğal olarak GetMap
      // çıkarmaz. Ağ sözleşmesini tek dış-servis anına bağlamamak için yalnız
      // bu durumda önbelleksiz bir kez daha ölç; ikinci sonuç yine boşsa kapı
      // aşağıdaki gerçek GetMap şartıyla kırmızı kalır.
      if (beklenen === 'eumetsat' && eumGetMap.length === 0) {
        const tekrar = await calistir(c, `(async()=>{try{
          window.RealityPrecip?._onbellegiTemizle?.();
          const x=await refreshPrecipObservationShadow(${lat},${lon},{force:true});
          if(x?.kaynak==='h40b' || x?.kaynak==='h63') ensurePrecipMap();
          return {kaynak:x?.kaynak||null,durum:x?.durum||null,neden:x?.neden||null};
        }catch(e){return {durum:'unavailable',neden:String(e&&e.message||e)}}})()`);
        await bekle(10000);
        yeniIstek = istekler.slice(basla);
        yeniYanit = yanitlar.slice(yanitBasla);
        eum200 = yeniYanit.filter(y => EUM.test(y.url) && y.status === 200);
        eccc200 = yeniYanit.filter(y => ECCC.test(y.url) && y.status === 200);
        mrms200 = yeniYanit.filter(y => MRMS.test(y.url) && y.status === 200);
        eumGetMap = eum200.filter(y => /REQUEST=GetMap/i.test(y.url) && HARITA_KAPLAMASI.test(y.url));
        ecccGetMap = eccc200.filter(y => /REQUEST=GetMap/i.test(y.url) && HARITA_KAPLAMASI.test(y.url));
        mrmsGetMap = mrms200.filter(y => /REQUEST=GetMap/i.test(y.url) && HARITA_KAPLAMASI.test(y.url));
        osm200 = yeniYanit.filter(y => OSM.test(y.url) && y.status === 200);
        console.log(`  ${ad}: EUMETSAT yeniden olcum -> ${JSON.stringify(tekrar)}`);
      }

      const kartKaynak = await calistir(c, `(lastWeatherPos && lastWeatherPos.precipObservation && lastWeatherPos.precipObservation.kaynak) || null`);
      const aktifEumKatman = await calistir(c, `precipMapState?.overlayTanim?.katman || null`);
      const aktifEumGetMap = eumGetMap.filter(y => wmsParam(y.url, 'layers') === aktifEumKatman);
      console.log(`  ${ad}: kaynak=${kartKaynak} aktifKatman=${aktifEumKatman || '-'} OSM=${osm200.length} EUM(GetMap 200)=${eumGetMap.length}/${aktifEumGetMap.length} ECCC(GetMap 200)=${ecccGetMap.length} MRMS(GetMap 200)=${mrmsGetMap.length}`);

      kontrol(`${ad}: OSM zemin tile'i gercekten 200 dondu`, osm200.length >= 1, `osm200=${osm200.length}`);

      if (beklenen === 'eumetsat') {
        kontrol(`${ad}: EUMETSAT WMS GetMap gercekten 200 (en az 1 tile)`,
          aktifEumGetMap.length >= 1, `aktifKatman=${aktifEumKatman}, aktifGetMap=${aktifEumGetMap.length}`);
        const kareler = aktifEumGetMap.map(y => wmsParam(y.url, 'time'));
        const tekilKareler = [...new Set(kareler.filter(Boolean))];
        kontrol(`${ad}: aktif EUMETSAT karolari ve kadraj probu acik TIME tasimali`,
          kareler.length > 0 && kareler.every(v => Number.isFinite(Date.parse(v))),
          `time=${JSON.stringify(kareler)}`);
        kontrol(`${ad}: aktif EUMETSAT karolari ve kadraj probu AYNI zaman karesinde olmali`,
          tekilKareler.length === 1,
          `tekil=${JSON.stringify(tekilKareler)}`);
        kontrol(`${ad}: aktif EUMETSAT OSM ile ayni EPSG:3857 CRS'te kalmali`,
          aktifEumGetMap.every(y => wmsParam(y.url, 'crs') === 'EPSG:3857'),
          `crs=${JSON.stringify(aktifEumGetMap.map(y => wmsParam(y.url, 'crs')))}`);
        kontrol(`${ad}: aktif EUMETSAT dogal 256x256 WMS rasteri kullanmali`,
          aktifEumGetMap.every(y => wmsParam(y.url, 'width') === '256' && wmsParam(y.url, 'height') === '256'),
          `boyut=${JSON.stringify(aktifEumGetMap.map(y => [wmsParam(y.url, 'width'), wmsParam(y.url, 'height')]))}`);
        kontrol(`${ad}: ECCC istegi YAPILMAMALI`, ecccGetMap.length === 0, `eccc=${ecccGetMap.length}`);
      } else if (beklenen === 'eccc') {
        kontrol(`${ad}: ECCC WMS GetMap gercekten 200 (en az 1 tile)`,
          ecccGetMap.length >= 1, `ecccGetMap=${ecccGetMap.length}`);
      } else if (beklenen === 'north-america') {
        kontrol(`${ad}: resolved kaynak MRMS veya ECCC`, kartKaynak === 'mrms' || kartKaynak === 'eccc',
          `kartKaynak=${kartKaynak}`);
        if (kartKaynak === 'mrms') {
          kontrol(`${ad}: kart MRMS ise MRMS WMS GetMap 200`, mrmsGetMap.length >= 1,
            `mrmsGetMap=${mrmsGetMap.length}`);
          kontrol(`${ad}: kart MRMS iken ECCC kaplamasi yok`, ecccGetMap.length === 0,
            `ecccGetMap=${ecccGetMap.length}`);
        } else if (kartKaynak === 'eccc') {
          kontrol(`${ad}: MRMS gecersizse ECCC WMS GetMap 200`, ecccGetMap.length >= 1,
            `ecccGetMap=${ecccGetMap.length}`);
          kontrol(`${ad}: kart ECCC iken MRMS kaplamasi yok`, mrmsGetMap.length === 0,
            `mrmsGetMap=${mrmsGetMap.length}`);
        }
      } else {
        kontrol(`${ad}: gozlem WMS GetMap istegi YAPILMAMALI`,
          eumGetMap.length === 0 && ecccGetMap.length === 0 && mrmsGetMap.length === 0,
          `eum=${eumGetMap.length} eccc=${ecccGetMap.length} mrms=${mrmsGetMap.length}`);
      }
      await bekle(1500);
    }

    // --- RainViewer: tum oturum boyunca SIFIR ---
    const rvIstek = istekler.filter(u => RV.test(u));
    kontrol('RainViewer network istegi KESIN 0', kumulatifRvSayisi === 0 && rvIstek.length === 0,
      `kumulatif: ${kumulatifRvSayisi}, son tur: ${rvIstek.length} istek: ${rvIstek.slice(0,3)}`);

    // --- OSM attribution gorunur ---
    const atif = await calistir(c, `(document.querySelector('.leaflet-control-attribution')||{}).textContent||''`);
    kontrol('OSM attribution gorunur', /OpenStreetMap/i.test(String(atif)), `atif="${String(atif).slice(0,90)}"`);

    console.log(`\n  toplam istek: ${istekler.length} · RainViewer: ${rvIstek.length}`);
    c.kapat();
  } finally {
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    await bekle(300);
    try { fs.rmSync(profil, { recursive: true, force: true }); } catch {}
  }

  console.log('');
  if (bulgular.length) {
    console.log(`NETWORK KONTRATI: ${bulgular.length} BULGU`);
    bulgular.forEach(b => console.log('  - ' + b));
    process.exit(1);
  }
  console.log('NETWORK KONTRATI: PASS');
})().catch(error => {
  if (error?.rateLimited) {
    console.log(`NETWORK KONTRATI: RATE_LIMITED — ${error.message}`);
    process.exitCode = 75;
    return;
  }
  console.error(error);
  process.exitCode = 1;
});
