/**
 * tests/yagis-haritasi-acilis-zoom-v10.8.25.test.cjs
 *
 * v10.8.25 — YAĞIŞ HARİTASI VERİYE BAĞLI AÇILIŞ ZOOM'U, ARİANO İRPİNO 61 KM VAKASI
 * VE YAN ETKİ KAPISI SÖZLEŞMESİ (BANDIRMA KURU KORUMASI).
 *
 * Saha Vakası (maintainer bildirimi, Ariano Irpino 41.1494, 15.0894):
 *   H40B uydusunda en yakın yağış pikseli (41.07, 15.81) konumdan 61 km uzakta.
 *   Mobil harita kartı genişliğinde (~360 px):
 *     - Sabit z10 zoom'u yalnız ~±20 km gösterir -> 61 km'deki yağış EKRAN DIŞI kalır.
 *     - z8 zoom'u ise ~±80 km gösterir -> 61 km'deki yağış KADRAJA GİRER.
 *
 * Yan Etki Kapısı (DeepSeek 4.1 Flash bağımsız saha denetimi):
 *   Geniş kadrajda yağış yoksa (Bandırma gibi tamamen kuru konumlar):
 *     - Harita z8'e genişletilmemelidir; v10.7.68 kararı ("kuşbakışı memleket haritası olmasın")
 *       uyarınca lokal z10 (~±20 km) korunmalıdır.
 *     - YALNIZCA geniş kadrajda (±75 km) gerçekten yağış varsa (> 1500 bayt) z8 açılmalıdır.
 *
 * Çözüm Sözleşmesi:
 *   1) Doğrudan yağışta (WET) komşuluk ıslak olsa bile yerel yapı için her zaman z10 korunur.
 *   2) NEARBY_WET veya karar motoru çevre ıslaklığında doğrudan z8 açılır.
 *   3) Kuru durumda (DRY): z10 açılır; WMS ±75 km geniş BBOX kontrolü yapılır.
 *      - Bandırma (boş karo <= 1500 bayt, ölçülen 1225 B): z10'da KALIR.
 *      - Ariano Irpino (dolu karo > 1500 bayt, ölçülen 4116 B): z8'e GENİŞLER.
 *   4) Kullanıcı elle zoom yaptıysa (userZoomed: true) programatik zoom müdahalesi kilitlenir.
 *   5) Sistem programatik zoom yaparken userZoomed yanlışlıkla true olamaz (_programmaticZoom koruması).
 *
 * Çalıştırma: node tests/yagis-haritasi-acilis-zoom-v10.8.25.test.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const HTML_PATH = path.join(__dirname, '..', 'index.html');
const HTML = fs.readFileSync(HTML_PATH, 'utf8');

let n = 0;
function test(ad, fn) {
  try {
    fn();
    n++;
  } catch (err) {
    console.error(`❌ FAIL: ${ad}`);
    console.error(err);
    process.exit(1);
  }
}

// 1. Üretim fonksiyonunu kaynaktan çıkar
function fonksiyonCikar(kaynak, ad) {
  const bas = kaynak.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(`${ad} bulunamadı`);
  const parenBas = kaynak.indexOf('(', bas);
  let dp = 0, govdeBas = -1;
  for (let j = parenBas; j < kaynak.length; j++) {
    const c = kaynak[j];
    if (c === '(') dp++;
    else if (c === ')') { dp--; if (dp === 0) { govdeBas = kaynak.indexOf('{', j); break; } }
  }
  let d = 0;
  for (let j = govdeBas; j < kaynak.length; j++) {
    const c = kaynak[j];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return kaynak.slice(bas, j + 1); }
  }
  throw new Error(`${ad} gövdesi kapanmadı`);
}

const fnKod = fonksiyonCikar(HTML, 'precipMapAcilisZoom');
const precipMapAcilisZoom = new Function('PRECIP_MAP_ZOOM', 'PRECIP_MAP_NEARBY_ZOOM', `
  ${fnKod}
  return precipMapAcilisZoom;
`)(10, 8);

const fnBboxKod = fonksiyonCikar(HTML, 'precipMapGenisBbox');
const precipMapGenisBbox = new Function('PRECIP_MAP_GENIS_KADRAJ_KM', `
  ${fnBboxKod}
  return precipMapGenisBbox;
`)(75);

// ── 1) VERİYE BAĞLI ZOOM SÖZLEŞMESİ (WET, DRY, NEARBY VE NEGATİF KONTROLLER) ──

test('Gözlem nesnesi yokken (null/undefined) varsayılan z10 döner', () => {
  assert.strictEqual(precipMapAcilisZoom(null), 10);
  assert.strictEqual(precipMapAcilisZoom(undefined), 10);
});

test('Doğrudan yağışta (WET) yerel yapıyı net göstermek için z10 korunur', () => {
  assert.strictEqual(precipMapAcilisZoom({ durum: 'WET', mmSaat: 2.5 }), 10);
  assert.strictEqual(precipMapAcilisZoom({ status: 'SUCCESS_WET' }), 10);
  assert.strictEqual(precipMapAcilisZoom({ wet: true }), 10);
  assert.strictEqual(precipMapAcilisZoom({ merkezIslak: true }), 10);
});

test('Merkezde doğrudan yağmur varken komşularda da yağmur olsa bile kesinlikle z10 korunur (WET kilit kontrolü)', () => {
  // DeepSeek bulgusu: merkez WET iken islakNoktaSayisi > 0 yüzünden isNearby'a düşmemeli
  assert.strictEqual(precipMapAcilisZoom({
    durum: 'WET',
    uzamsal: { islakNoktaSayisi: 5, cevreIslakOrani: 0.55 }
  }), 10, 'Merkez ıslakken çevre ıslak olsa bile z10 yerel yapısı korunmalıdır');

  assert.strictEqual(precipMapAcilisZoom({
    status: 'SUCCESS_WET',
    spatial: { islakNoktaSayisi: 8, cevreIslakOrani: 0.88 }
  }), 10, 'SUCCESS_WET durumunda çevre ıslak olsa bile z10 korunmalıdır');
});

test('Tam kuru durumda (DRY ve çevre kuru) varsayılan z10 korunur', () => {
  assert.strictEqual(precipMapAcilisZoom({
    durum: 'DRY',
    uzamsal: { islakNoktaSayisi: 0, cevreIslakOrani: 0 }
  }), 10);
});

test('NEARBY_WET durumunda açılış zoom\'u z8 olur (geniş kadraj)', () => {
  assert.strictEqual(precipMapAcilisZoom({ durum: 'NEARBY_WET' }), 8);
  assert.strictEqual(precipMapAcilisZoom({ status: 'SUCCESS_NEARBY' }), 8);
  assert.strictEqual(precipMapAcilisZoom({ durum: 'NEARBY' }), 8);
});

test('Merkez kuru iken uzamsal çevre örneklemesinde ıslak nokta varsa z8 açılır', () => {
  assert.strictEqual(precipMapAcilisZoom({
    durum: 'DRY',
    uzamsal: { islakNoktaSayisi: 2, cevreIslakOrani: 0.22 }
  }), 8);
  assert.strictEqual(precipMapAcilisZoom({
    durum: 'DRY',
    spatial: { islakNoktaSayisi: 1, cevreIslakOrani: 0.11 }
  }), 8);
});

test('Merkez kuru iken yakinIslak veya DIRECT_NEARBY_WET bayrağı varsa z8 açılır', () => {
  assert.strictEqual(precipMapAcilisZoom({ durum: 'DRY', yakinIslak: true }), 8);
  assert.strictEqual(precipMapAcilisZoom({
    durum: 'DRY',
    dogrudanTeyit: { durum: 'DIRECT_NEARBY_WET' }
  }), 8);
});

// ── 2) 61 KM ARİANO İRPİNO VAKA KURGUSU VE COĞRAFİ KADRAJ MATEMATİĞİ ──

test('Ariano Irpino (61 km uzaklıkta yağış) coğrafi ve kadraj doğrulaması', () => {
  const merkezLat = 41.1494;
  const merkezLon = 15.0894;
  const yagisLat = 41.07;
  const yagisLon = 15.81;

  // 1) Mesafe hesabı (haversine)
  const R = 6371; // km
  const dLat = (yagisLat - merkezLat) * Math.PI / 180;
  const dLon = (yagisLon - merkezLon) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(merkezLat * Math.PI / 180) * Math.cos(yagisLat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  const mesafeKm = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  assert.ok(mesafeKm >= 60 && mesafeKm <= 62, `mesafe 61 km civarı olmalı: ${mesafeKm.toFixed(1)} km`);

  // 2) 360 px genişliğinde harita kartında görünür boylam açıklığı
  function boylamAcikligiDerece(zoom, widthPx = 360) {
    const dunyaPx = 256 * (2 ** zoom);
    return (widthPx / dunyaPx) * 360;
  }

  const aciklikZ10 = boylamAcikligiDerece(10, 360); // ~0.494°
  const aciklikZ8 = boylamAcikligiDerece(8, 360);   // ~1.977°
  const deltaLon = Math.abs(yagisLon - merkezLon);  // 0.7206°

  const yariGenislikZ10 = aciklikZ10 / 2; // ~0.247°
  const yariGenislikZ8 = aciklikZ8 / 2;   // ~0.988°

  // KANIT: z10'da 61 km'deki yağış pikseli EKRAN DIŞIDIR
  assert.ok(deltaLon > yariGenislikZ10,
    `z10'da yağış pikseli (${deltaLon.toFixed(4)}°) yarı-genişliğin (${yariGenislikZ10.toFixed(4)}°) DIŞINDA kalmalıdır`);

  // KANIT: z8'de 61 km'deki yağış pikseli KADRAJA GİRER
  assert.ok(deltaLon < yariGenislikZ8,
    `z8'de yağış pikseli (${deltaLon.toFixed(4)}°) yarı-genişliğin (${yariGenislikZ8.toFixed(4)}°) İÇİNDE kalmalıdır`);
});

// ── 3) GENİŞ BBOX VE EPSG:3857 METRE MATEMATİĞİ ──

test('precipMapGenisBbox 75 km yarıçapında geçerli Web Mercator BBOX üretir', () => {
  const bbox = precipMapGenisBbox(41.1494, 15.0894, 75);
  const parcalar = bbox.split(',').map(Number);
  assert.strictEqual(parcalar.length, 4, '4 koordinat parcası olmalı');
  assert.ok(parcalar.every(Number.isFinite), 'koordinatlar sayısal olmalı');
  const genislikM = parcalar[2] - parcalar[0];
  const yukseklikM = parcalar[3] - parcalar[1];
  assert.strictEqual(genislikM, 150000, 'Genişlik 150 km (2x75 km) olmalı');
  assert.strictEqual(yukseklikM, 150000, 'Yükseklik 150 km (2x75 km) olmalı');
});

// ── 4) SONUÇ-GÜDÜMLÜ GÜVENCE & YAN ETKİ KAPISI MOCK TESTİ ──

test('precipMapOtomatikKadroKontrolu: Bandırma (tamamen kuru, <= 1500 bayt) z10 KALMALIDIR (yan etki kapısı)', () => {
  const fnOtoKod = fonksiyonCikar(HTML, 'precipMapOtomatikKadroKontrolu');
  let zoomAyarlandi = null;
  const mockState = {
    map: {
      getZoom: () => 10,
      setZoom: (z) => { zoomAyarlandi = z; },
      getCenter: () => ({ lat: 40.35, lng: 27.97 }),
      on: () => {},
      off: () => {}
    },
    userZoomed: false,
    autoZoomChecked: false,
    acilisZoom: 10,
    overlayDeger: { durum: 'DRY' },
    overlayTanim: { url: 'https://view.eumetsat.int/geoserver/wms', katman: 'mtg_fd:h40b' },
    _programmaticZoom: false
  };

  // Mock fetch: Bandırma için kuru boş karo (1225 bayt)
  const mockZamanAsimli = (url) => Promise.resolve({ size: 1225 });

  const calistir = new Function('precipMapState', 'PRECIP_MAP_ZOOM', 'PRECIP_MAP_NEARBY_ZOOM',
    'PRECIP_MAP_GENIS_KADRAJ_KM', 'PRECIP_MAP_BOS_KARO_ESIK_BAYT', 'precipMapGenisBbox', 'precipMapZamanAsimliGetir', `
    ${fnOtoKod}
    precipMapOtomatikKadroKontrolu();
  `);

  calistir(mockState, 10, 8, 75, 1500, precipMapGenisBbox, mockZamanAsimli);

  // microtask sırasını bekle
  return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
    assert.strictEqual(zoomAyarlandi, null, 'Bandırma için z8 setZoom ÇAĞRILMAMALIDIR (z10 kalmalı)');
    assert.strictEqual(mockState.acilisZoom, 10, 'acilisZoom z10 olarak kalmalıdır');
    assert.strictEqual(mockState.autoZoomChecked, true, 'autoZoomChecked işaretlenmelidir');
  });
});

test('precipMapOtomatikKadroKontrolu: Ariano Irpino (61 km yağış, 4116 bayt) z8 GENİŞLEMELİDİR', () => {
  const fnOtoKod = fonksiyonCikar(HTML, 'precipMapOtomatikKadroKontrolu');
  let zoomAyarlandi = null;
  let zoomendDinleyicisi = null;
  const mockState = {
    map: {
      getZoom: () => 10,
      setZoom: (z) => { zoomAyarlandi = z; },
      getCenter: () => ({ lat: 41.1494, lng: 15.0894 }),
      on: (ev, fn) => { if (ev === 'zoomend') zoomendDinleyicisi = fn; },
      off: () => {}
    },
    userZoomed: false,
    autoZoomChecked: false,
    acilisZoom: 10,
    overlayDeger: { durum: 'DRY' },
    overlayTanim: { url: 'https://view.eumetsat.int/geoserver/wms', katman: 'mtg_fd:h40b' },
    _programmaticZoom: false
  };

  // Mock fetch: Ariano Irpino için yağışlı BBOX karosu (4116 bayt)
  const mockZamanAsimli = (url) => Promise.resolve({ size: 4116 });

  const calistir = new Function('precipMapState', 'PRECIP_MAP_ZOOM', 'PRECIP_MAP_NEARBY_ZOOM',
    'PRECIP_MAP_GENIS_KADRAJ_KM', 'PRECIP_MAP_BOS_KARO_ESIK_BAYT', 'precipMapGenisBbox', 'precipMapZamanAsimliGetir', `
    ${fnOtoKod}
    precipMapOtomatikKadroKontrolu();
  `);

  calistir(mockState, 10, 8, 75, 1500, precipMapGenisBbox, mockZamanAsimli);

  return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
    assert.strictEqual(zoomAyarlandi, 8, 'Ariano Irpino için z8 setZoom ÇAĞRILMALIDIR');
    assert.strictEqual(mockState.acilisZoom, 8, 'acilisZoom z8 olmalıdır');
    assert.strictEqual(mockState.autoZoomChecked, true, 'autoZoomChecked true olmalıdır');
    assert.strictEqual(mockState._programmaticZoom, true, '_programmaticZoom animasyon bitene kadar açık kalmalıdır');
    assert.strictEqual(typeof zoomendDinleyicisi, 'function', 'zoomend dinleyicisi kurulmalıdır');
  });
});

test('precipMapOtomatikKadroKontrolu: userZoomed true ise genişletme yapılmaz', () => {
  const fnOtoKod = fonksiyonCikar(HTML, 'precipMapOtomatikKadroKontrolu');
  let zoomAyarlandi = null;
  const mockState = {
    map: {
      getZoom: () => 10,
      setZoom: (z) => { zoomAyarlandi = z; },
      getCenter: () => ({ lat: 41.1494, lng: 15.0894 }),
      on: () => {}, off: () => {}
    },
    userZoomed: true,
    autoZoomChecked: false,
    acilisZoom: 10,
    overlayDeger: { durum: 'DRY' },
    overlayTanim: { url: 'https://view.eumetsat.int/geoserver/wms', katman: 'mtg_fd:h40b' },
    _programmaticZoom: false
  };

  const mockZamanAsimli = (url) => Promise.resolve({ size: 4116 });

  const calistir = new Function('precipMapState', 'PRECIP_MAP_ZOOM', 'PRECIP_MAP_NEARBY_ZOOM',
    'PRECIP_MAP_GENIS_KADRAJ_KM', 'PRECIP_MAP_BOS_KARO_ESIK_BAYT', 'precipMapGenisBbox', 'precipMapZamanAsimliGetir', `
    ${fnOtoKod}
    precipMapOtomatikKadroKontrolu();
  `);

  calistir(mockState, 10, 8, 75, 1500, precipMapGenisBbox, mockZamanAsimli);
  return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
    assert.strictEqual(zoomAyarlandi, null, 'userZoomed varken setZoom çağrılmamalıdır');
  });
});

test('precipMapOtomatikKadroKontrolu: WET durumunda z10 yerel yapısı korunur (genişletme yapılmaz)', () => {
  const fnOtoKod = fonksiyonCikar(HTML, 'precipMapOtomatikKadroKontrolu');
  let zoomAyarlandi = null;
  const mockState = {
    map: {
      getZoom: () => 10,
      setZoom: (z) => { zoomAyarlandi = z; },
      getCenter: () => ({ lat: 41.1494, lng: 15.0894 }),
      on: () => {}, off: () => {}
    },
    userZoomed: false,
    autoZoomChecked: false,
    acilisZoom: 10,
    overlayDeger: { durum: 'WET' },
    overlayTanim: { url: 'https://view.eumetsat.int/geoserver/wms', katman: 'mtg_fd:h40b' },
    _programmaticZoom: false
  };

  const mockZamanAsimli = (url) => Promise.resolve({ size: 4116 });

  const calistir = new Function('precipMapState', 'PRECIP_MAP_ZOOM', 'PRECIP_MAP_NEARBY_ZOOM',
    'PRECIP_MAP_GENIS_KADRAJ_KM', 'PRECIP_MAP_BOS_KARO_ESIK_BAYT', 'precipMapGenisBbox', 'precipMapZamanAsimliGetir', `
    ${fnOtoKod}
    precipMapOtomatikKadroKontrolu();
  `);

  calistir(mockState, 10, 8, 75, 1500, precipMapGenisBbox, mockZamanAsimli);
  return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
    assert.strictEqual(zoomAyarlandi, null, 'WET durumunda setZoom çağrılmamalıdır');
  });
});

// ── 5) DOM VE KULLANICI ETKİLEŞİMİ SÖZLEŞMELERİ ──

test('Harita sözleşmesinde zoomstart kullanıcının manuel zoom tercihini kaydeder', () => {
  assert.ok(HTML.includes('map.on("zoomstart"'), 'zoomstart dinleyicisi olmalı');
  assert.ok(HTML.includes('precipMapState.userZoomed = true'), 'userZoomed bayrağı set edilmeli');
});

test('Programatik zoom adaptasyonu kullanıcının manuel zoom tercihini ezmez', () => {
  assert.ok(HTML.includes('if (!precipMapState.userZoomed && precipMapState.map.getZoom() !== acilisZoom)'),
    'userZoomed kontrolü bulunmalı');
  assert.ok(HTML.includes('precipMapState._programmaticZoom = true'),
    '_programmaticZoom bayrağı bulunmalı');
});

test('removePrecipMap zoom durumunu temizler', () => {
  assert.ok(HTML.includes('userZoomed: false'), 'removePrecipMap userZoomed sıfırlamalı');
  assert.ok(HTML.includes('_programmaticZoom: false'), 'removePrecipMap _programmaticZoom sıfırlamalı');
  assert.ok(HTML.includes('autoZoomChecked: false'), 'removePrecipMap autoZoomChecked sıfırlamalı');
});

// ── 6) ZORUNLU DEPLOY KAPISI ENTEGRASYONU SÖZLEŞMESİ ──

test('run-deploy-kapisi.sh içinde yagis-haritasi-acilis-zoom-v10.8.25.test.cjs zorunlu kapi olarak tanimlidir', () => {
  const DEPLOY_KAPISI_PATH = path.join(__dirname, 'run-deploy-kapisi.sh');
  const deployKod = fs.readFileSync(DEPLOY_KAPISI_PATH, 'utf8');
  assert.ok(deployKod.includes('tests/yagis-haritasi-acilis-zoom-v10.8.25.test.cjs'),
    'run-deploy-kapisi.sh dosyasında v10.8.25 yağış haritası testi bulunmalıdır');
});

console.log(`v10.8.25 yagis haritasi acilis zoomu ve 61 km vakasi: PASS (${n} assertion)`);
