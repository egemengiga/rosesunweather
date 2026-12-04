/*
 * reality-precip.js için deterministik kapı.
 *
 * En kritik iddia: "kaynak yok" ile "kaynak kuru diyor" ASLA aynı sonuca
 * çökmemeli. v10.7.66'da radar erişilemediğinde skor 0 yazılıp ağırlık %60
 * yerinde bırakıldığı için Core 3 %100 yağış dese bile sonuç %30'a iniyordu.
 * Bu dosya o hatanın bu modülde tekrarlanmasını engeller.
 *
 * Ağ GEREKTİRMEZ: fetch taklit edilir. Canlı doğrulama için:
 *   GH_CANLI=1 node tests/reality-precip.test.cjs
 */

const path = require('path');

const MODUL = path.join(__dirname, '..', 'reality-precip.js');

let bulgular = [];
let sayac = 0;

function kontrol(vaka, iddia, gecti, kanit) {
  sayac++;
  if (!gecti) bulgular.push(`${vaka} — ${iddia} | ${kanit}`);
}

function modulYukle() {
  delete require.cache[require.resolve(MODUL)];
  return require(MODUL);
}

// --- fetch taklidi --------------------------------------------------------

function sahteFetch(yanitlar) {
  const cagrilar = [];
  global.fetch = async function (url) {
    cagrilar.push(url);
    for (const [desen, yanit] of yanitlar) {
      if (url.includes(desen)) {
        if (yanit === 'AG_HATASI') throw new Error('network down');
        const defaultTime = yanit.govde?.timeStamp || new Date().toISOString();
        const capXml = `<WMS_Capabilities version="1.3.0"><Capability><Layer><Layer><Name>mtg_fd:h40b</Name><Dimension name="time" default="${defaultTime}"></Dimension></Layer><Layer><Name>msg_iodc:h63</Name><Dimension name="time" default="${defaultTime}"></Dimension></Layer></Layer></Capability></WMS_Capabilities>`;
        return {
          ok: yanit.ok !== false,
          status: yanit.status || 200,
          json: async () => yanit.govde,
          text: async () => url.includes('GetCapabilities') ? capXml : (typeof yanit.govde === 'string' ? yanit.govde : JSON.stringify(yanit.govde))
        };
      }
    }
    throw new Error('beklenmeyen URL: ' + url);
  };
  return cagrilar;
}

function ozellikli(props, timeStamp = new Date(Date.now() - 5 * 60 * 1000).toISOString()) {
  const p = Object.assign({ time: timeStamp }, props);
  return { govde: { type: 'FeatureCollection', features: [{ properties: p }], timeStamp } };
}
const BOS = { govde: { type: 'FeatureCollection', features: [], timeStamp: new Date().toISOString() } };

// --- Testler --------------------------------------------------------------

async function onFiltreVakasi(RP) {
  const vaka = 'cografi on filtre (28.08.2026 olcumleriyle)';
  // Gercek olcum: bu noktalarda H40B DEGER dondurdu
  const h40bVar = [['Bandirma', 40.35, 27.97], ['Bremen', 53.08, 8.81],
                   ['Dubai', 25.20, 55.27], ['Sao Paulo', -23.55, -46.63],
                   ['Cape Town', -33.92, 18.42]];
  // Gercek olcum: bu noktalarda H40B BOS dondu
  const h40bYok = [['Tokyo', 35.68, 139.65], ['Sidney', -33.87, 151.21],
                   ['Auckland', -36.85, 174.76], ['Mexico City', 19.43, -99.13],
                   ['Delhi', 28.61, 77.21]];

  for (const [ad, lat, lon] of h40bVar) {
    kontrol(vaka, `${ad} H40B on filtresinden gecmeli`,
      RP._onFiltreGecer('h40b', lat, lon), `${lat},${lon}`);
  }
  for (const [ad, lat, lon] of h40bYok) {
    kontrol(vaka, `${ad} H40B on filtresinden GECMEMELI`,
      !RP._onFiltreGecer('h40b', lat, lon), `${lat},${lon}`);
  }
  // ECCC: olculen 5 nokta iceride, Mexico City disarida
  for (const [ad, lat, lon] of [['Toronto', 43.70, -79.42], ['Chicago', 41.88, -87.63],
                                 ['Vancouver', 49.28, -123.12]]) {
    kontrol(vaka, `${ad} ECCC on filtresinden gecmeli`,
      RP._onFiltreGecer('eccc', lat, lon), `${lat},${lon}`);
  }
  kontrol(vaka, 'Mexico City ECCC on filtresinden GECMEMELI',
    !RP._onFiltreGecer('eccc', 19.43, -99.13), '19.43,-99.13');
  kontrol(vaka, 'Bandirma ECCC on filtresinden GECMEMELI',
    !RP._onFiltreGecer('eccc', 40.35, 27.97), '40.35,27.97');
}

async function siralamaVakasi(RP) {
  const vaka = 'kaynak siralamasi';
  const trSira = RP._sira(40.35, 27.97).length;
  const naSira = RP._sira(43.70, -79.42);
  kontrol(vaka, 'Turkiye icin en az bir kaynak secilmeli', trSira >= 1, `adet=${trSira}`);
  // v10.7.69: MRMS eklendi ve "dar kapsamali ulusal ag once" kuralı geregi
  // ECCC'nin onune gecti. Kilit kaynagin ADINA degil YETKISINE baglandi.
  kontrol(vaka, 'Kuzey Amerika icin ilk kaynak A seviyesi radar olmali',
    naSira.length > 0 && (naSira[0] === RP._okuEccc || naSira[0] === RP._okuMrms),
    `ilk=${naSira[0] && naSira[0].name}`);
  kontrol(vaka, 'Kuzey Amerika icin her iki radar da sirada olmali',
    naSira.includes(RP._okuEccc) && naSira.includes(RP._okuMrms), `adet=${naSira.length}`);
  const pasifik = RP._sira(-36.85, 174.76);
  kontrol(vaka, 'Auckland icin hicbir kaynak secilmemeli', pasifik.length === 0, `adet=${pasifik.length}`);
}

async function h40bOkumaVakasi(RP) {
  const vaka = 'H40B okuma (Bremen gercek degeri)';
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 4.7, Quality_index: 46 })]]);
  const s = await RP._okuH40b(53.08, 8.81);
  kontrol(vaka, 'durum wet olmali', s.durum === 'WET', `durum=${s.durum}`);
  kontrol(vaka, 'mm/saat korunmali', s.mmSaat === 4.7, `mmSaat=${s.mmSaat}`);
  kontrol(vaka, 'kalite korunmali', s.kalite === 46, `kalite=${s.kalite}`);
  kontrol(vaka, 'dusuk kalite guveni azaltmali ama SIFIRLAMAMALI',
    s.guvenCarpani > 0 && s.guvenCarpani < 1, `carpan=${s.guvenCarpani}`);
  kontrol(vaka, 'tur uydu olmali, radar DEGIL', s.tur === 'satellite', `tur=${s.tur}`);

  // Kuru vaka: Bandirma
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 0, Quality_index: 100 })]]);
  const k = await RP._okuH40b(40.35, 27.97);
  kontrol(vaka, 'sifir yagis dry olmali (unavailable DEGIL)', k.durum === 'DRY', `durum=${k.durum}`);
  kontrol(vaka, 'tam kalite tam guven vermeli', k.guvenCarpani === 1, `carpan=${k.guvenCarpani}`);
}

async function ecccOkumaVakasi(RP) {
  const vaka = 'ECCC okuma';
  sahteFetch([['geo.weather.gc.ca', ozellikli({ value: 0, 'class': 'Undetected' })]]);
  const s = await RP._okuEccc(43.70, -79.42);
  kontrol(vaka, 'Undetected dry olmali', s.durum === 'DRY', `durum=${s.durum}`);
  kontrol(vaka, 'ECCC tur radar olmali', s.tur === 'radar', `tur=${s.tur}`);
  kontrol(vaka, 'ECCC tam guven almali', s.guvenCarpani === 1, `carpan=${s.guvenCarpani}`);

  sahteFetch([['geo.weather.gc.ca', ozellikli({ value: 2.4, 'class': 'Light' })]]);
  const y = await RP._okuEccc(43.70, -79.42);
  kontrol(vaka, 'pozitif deger wet olmali', y.durum === 'WET', `durum=${y.durum}`);
  kontrol(vaka, 'mm/saat korunmali', y.mmSaat === 2.4, `mmSaat=${y.mmSaat}`);
}

async function h63OkumaVakasi(RP) {
  const vaka = 'H63 okuma (yalniz olusum)';
  // Delhi'de olculen gercek deger
  sahteFetch([['msg_iodc', ozellikli({ RED_BAND: 117, GREEN_BAND: 201, BLUE_BAND: 187 })]]);
  const s = await RP._okuH63(28.61, 77.21);
  kontrol(vaka, 'renkli piksel wet olmali', s.durum === 'WET', `durum=${s.durum}`);
  kontrol(vaka, 'H63 SAYISAL DEGER URETMEMELI', s.mmSaat === null, `mmSaat=${s.mmSaat}`);
  kontrol(vaka, 'yalnizOlusum bayragi acik olmali', s.yalnizOlusum === true, `bayrak=${s.yalnizOlusum}`);
  kontrol(vaka, 'H63 guveni dusuk olmali', s.guvenCarpani < 1, `carpan=${s.guvenCarpani}`);

  sahteFetch([['msg_iodc', ozellikli({ RED_BAND: 0, GREEN_BAND: 0, BLUE_BAND: 0 })]]);
  const k = await RP._okuH63(40.35, 27.97);
  kontrol(vaka, 'siyah piksel dry olmali', k.durum === 'DRY', `durum=${k.durum}`);
}

async function kapsamVakasi(RP) {
  const vaka = 'kapsam disi -> sonraki kaynaga gecis';
  RP._onbellegiTemizle();
  // Turkiye: H40B bos donerse H63'e dusmeli
  sahteFetch([
    ['mtg_fd', BOS],
    ['msg_iodc', ozellikli({ RED_BAND: 0, GREEN_BAND: 0, BLUE_BAND: 0 })]
  ]);
  const s = await RP.yagisGercekligiGetir(40.35, 27.97, { onbellekYok: true });
  kontrol(vaka, 'H63 kaynagina dusmeli', s.kaynak === 'h63', `kaynak=${s.kaynak}`);
  kontrol(vaka, 'denenen listesi H40B kapsam disini kaydetmeli',
    Array.isArray(s.denenen) && s.denenen.some(d => d.kaynak === 'h40b' && d.durum === 'OUT_OF_COVERAGE'),
    JSON.stringify(s.denenen));
}

async function kaynakYokVakasi(RP) {
  const vaka = 'KRITIK: kaynak yok != kuru';
  RP._onbellegiTemizle();
  // Tum kaynaklar kapsam disi
  sahteFetch([['mtg_fd', BOS], ['msg_iodc', BOS], ['geo.weather.gc.ca', BOS]]);
  const s = await RP.yagisGercekligiGetir(40.35, 27.97, { onbellekYok: true });
  const o = RP.ozetle(s);
  kontrol(vaka, 'durum no_source olmali', s.durum === 'no_source', `durum=${s.durum}`);
  kontrol(vaka, 'gozlemVar FALSE olmali', o.gozlemVar === false, `gozlemVar=${o.gozlemVar}`);
  kontrol(vaka, 'yagisVar NULL olmali — false DEGIL',
    o.yagisVar === null, `yagisVar=${o.yagisVar}`);
  kontrol(vaka, 'agirlikPayi 0 olmali (agirlik yeniden dagitilsin)',
    o.agirlikPayi === 0, `pay=${o.agirlikPayi}`);

  // Karsilastirma: gercekten kuru olan vaka
  RP._onbellegiTemizle();
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 0, Quality_index: 100 })]]);
  const kuru = RP.ozetle(await RP.yagisGercekligiGetir(40.35, 27.97, { onbellekYok: true }));
  kontrol(vaka, 'gercek kuru vakada gozlemVar TRUE olmali',
    kuru.gozlemVar === true, `gozlemVar=${kuru.gozlemVar}`);
  kontrol(vaka, 'gercek kuru vakada yagisVar FALSE olmali',
    kuru.yagisVar === false, `yagisVar=${kuru.yagisVar}`);
  kontrol(vaka, 'gercek kuru vakada agirlikPayi SIFIR OLMAMALI',
    kuru.agirlikPayi > 0, `pay=${kuru.agirlikPayi}`);
  // Iki durum ayirt edilebilir olmali
  kontrol(vaka, 'kaynak-yok ile kuru AYNI OZETI URETMEMELI',
    JSON.stringify(o) !== JSON.stringify(kuru), 'ozetler ayni cikti');
}

async function agHatasiVakasi(RP) {
  const vaka = 'ag hatasi';
  RP._onbellegiTemizle();
  sahteFetch([['mtg_fd', 'AG_HATASI'], ['msg_iodc', 'AG_HATASI']]);
  const s = await RP.yagisGercekligiGetir(40.35, 27.97, { onbellekYok: true });
  const o = RP.ozetle(s);
  kontrol(vaka, 'ag hatasinda gozlemVar FALSE olmali', o.gozlemVar === false, `gozlemVar=${o.gozlemVar}`);
  kontrol(vaka, 'ag hatasi yagisVar=false URETMEMELI', o.yagisVar === null, `yagisVar=${o.yagisVar}`);
}

async function bozukVeriVakasi(RP) {
  const vaka = 'bozuk/eksik alan';
  RP._onbellegiTemizle();
  // Number(null)===0 tuzagi: v10.7.61'de yasandi, tekrarlanmamali
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: null, Quality_index: 100 })],
              ['msg_iodc', BOS]]);
  const s = await RP.yagisGercekligiGetir(40.35, 27.97, { onbellekYok: true });
  kontrol(vaka, 'null rain_rate "dry" olarak yorumlanMAMALI',
    s.durum !== 'DRY', `durum=${s.durum}`);

  RP._onbellegiTemizle();
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 'abc', Quality_index: 100 })],
              ['msg_iodc', BOS]]);
  const s2 = await RP.yagisGercekligiGetir(40.35, 27.97, { onbellekYok: true });
  kontrol(vaka, 'metin rain_rate kabul edilMEMELI', s2.durum !== 'DRY' && s2.durum !== 'WET', `durum=${s2.durum}`);
}

async function kaliteVakasi(RP) {
  const vaka = 'kalite carpani';
  kontrol(vaka, 'kalite 100 -> tam guven', RP._kaliteCarpani(100) === 1, `${RP._kaliteCarpani(100)}`);
  kontrol(vaka, 'kalite 46 (Bremen) -> kismi guven',
    RP._kaliteCarpani(46) > 0 && RP._kaliteCarpani(46) < 1, `${RP._kaliteCarpani(46)}`);
  kontrol(vaka, 'kalite 10 -> GECERSIZ bant, karara alinmaz (v10.7.69)',
    RP._kaliteCarpani(10) === 0, `${RP._kaliteCarpani(10)}`);   // v10.7.69: Q<20 GECERSIZ bant
  kontrol(vaka, 'kalite bilinmiyor -> ihtiyatli carpan',
    RP._kaliteCarpani(null) > 0 && RP._kaliteCarpani(null) < 1, `${RP._kaliteCarpani(null)}`);
  kontrol(vaka, 'carpan monoton artmali',
    RP._kaliteCarpani(10) <= RP._kaliteCarpani(46) && RP._kaliteCarpani(46) <= RP._kaliteCarpani(100),
    `${RP._kaliteCarpani(10)} ${RP._kaliteCarpani(46)} ${RP._kaliteCarpani(100)}`);
}

// v10.7.68 (28.08.2026 kullanici karari): KALITE BIR KAPI DEGILDIR.
// Dusuk kaliteli olcum ELENMEZ; korunur ve yalniz guveni duser. Model yedegi
// SADECE kaynak gercekten veri vermediginde devreye girer.
// Posof vakasi: H40B rain_rate=0, Q=33 donduruyordu ve eski kod bunu tamamen
// yok sayip best_match'e dusuyordu.
async function kaliteKapiDegilVakasi(RP) {
  const vaka = 'KRITIK: kalite kapi degil, guven carpani';

  // 1) Q=100 -> korunur, tam guven
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 0, Quality_index: 100 })]]);
  const q100 = await RP._okuH40b(40.35, 27.97);
  kontrol(vaka, 'Q=100 korunmali', q100.durum === 'DRY', `durum=${q100.durum}`);
  kontrol(vaka, 'Q=100 tam guven', q100.guvenCarpani === 1, `carpan=${q100.guvenCarpani}`);
  kontrol(vaka, 'Q=100 dusukKalite bayragi KAPALI', q100.dusukKalite !== true, `bayrak=${q100.dusukKalite}`);

  // 2) Q=46 (Bremen/Amasra) -> korunur, kismi guven
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 4.7, Quality_index: 46 })]]);
  const q46 = await RP._okuH40b(53.08, 8.81);
  kontrol(vaka, 'Q=46 korunmali ve WET kalmali', q46.durum === 'WET', `durum=${q46.durum}`);
  kontrol(vaka, 'Q=46 kismi guven', q46.guvenCarpani > 0 && q46.guvenCarpani < 1, `carpan=${q46.guvenCarpani}`);

  // 3) Q=33 (Posof) -> KORUNUR, dusuk guven, FALLBACK YOK
  RP._onbellegiTemizle();
  sahteFetch([
    ['mtg_fd', ozellikli({ Instantaneous_rain_rate: 0, Quality_index: 33 })],
    ['msg_iodc', BOS]
  ]);
  const q33 = await RP._okuH40b(41.5108, 42.7297);
  kontrol(vaka, 'Q=33 ELENMEMELI, dry kalmali', q33.durum === 'DRY', `durum=${q33.durum}`);
  kontrol(vaka, 'Q=33 dusukKalite bayragi ACIK', q33.dusukKalite === true, `bayrak=${q33.dusukKalite}`);
  kontrol(vaka, 'Q=33 guven dusuk ama SIFIR DEGIL',
    q33.guvenCarpani > 0 && q33.guvenCarpani < 0.6, `carpan=${q33.guvenCarpani}`);

  RP._onbellegiTemizle();
  const posof = await RP.yagisGercekligiGetir(41.5108, 42.7297, { onbellekYok: true });
  const posofOzet = RP.ozetle(posof);
  kontrol(vaka, 'Q=33 icin model yedegine DUSULMEMELI',
    posofOzet.kaynak === 'h40b', `kaynak=${posofOzet.kaynak}`);
  kontrol(vaka, 'Q=33 gozlem SAYILMALI', posofOzet.gozlemVar === true, `gozlemVar=${posofOzet.gozlemVar}`);
  kontrol(vaka, 'Q=33 modelYedegi OLMAMALI', !posofOzet.modelYedegi, `modelYedegi=${posofOzet.modelYedegi}`);

  // 4) Kaynak GERCEKTEN veri vermezse fallback serbest
  RP._onbellegiTemizle();
  sahteFetch([['mtg_fd', BOS], ['msg_iodc', BOS], ['geo.weather.gc.ca', BOS]]);
  const yok = RP.ozetle(await RP.yagisGercekligiGetir(41.5108, 42.7297, { onbellekYok: true }));
  kontrol(vaka, 'kaynak veri VERMEZSE gozlem yok sayilmali',
    yok.gozlemVar === false, `gozlemVar=${yok.gozlemVar}`);

  // 5) Bozuk yanit da fallback'e izin vermeli (kalite dususuyle karistirilmamali)
  RP._onbellegiTemizle();
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: null, Quality_index: 33 })],
              ['msg_iodc', BOS], ['geo.weather.gc.ca', BOS]]);
  const bozuk = RP.ozetle(await RP.yagisGercekligiGetir(41.5108, 42.7297, { onbellekYok: true }));
  kontrol(vaka, 'bozuk deger gozlem sayilmamali', bozuk.gozlemVar === false, `gozlemVar=${bozuk.gozlemVar}`);

  // 6) Golge modda karar katkisi: agirlikPayi tasinir ama surum karar etkisi %0
  kontrol(vaka, 'dusuk kalite agirlikPayi 0 ile 0.6 arasinda olmali',
    posofOzet.agirlikPayi > 0 && posofOzet.agirlikPayi < 0.6, `pay=${posofOzet.agirlikPayi}`);
}

async function tazelikDurumVakasi(RP) {
  const vaka = 'tazelik ve kalite durum modeli';
  const eski = new Date(Date.now() - 90 * 60 * 1000).toISOString();
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 3.2, Quality_index: 90 }, eski)]]);
  const stale = await RP._okuH40b(40.35, 27.97);
  const staleOzet = RP.ozetle(stale);
  kontrol(vaka, '90 dakikalık H40B stale olmalı', stale.durum === 'STALE', `durum=${stale.durum}`);
  kontrol(vaka, 'stale veri yağış/kuru oyu vermemeli', staleOzet.gozlemVar === false && staleOzet.yagisVar === null,
    JSON.stringify(staleOzet));
  kontrol(vaka, 'stale veri ağırlığı sıfır olmalı', staleOzet.agirlikPayi === 0, `pay=${staleOzet.agirlikPayi}`);

  // v10.7.68 SOZLESME DEGISIKLIGI (28.08.2026 kullanici karari):
  // Onceki sozlesme "kalite 10 -> low_quality, karar oyu YOK" idi; yani olcum
  // ELENIYORDU. Posof vakasi bunun yanlis oldugunu gosterdi: kaynak veri
  // verdiyse kaynak odur, kalite yalniz GUVENI belirler. Test gevsetilmedi —
  // korudugu sey degisti: artik "elendi mi" degil, "guveni dustu mu" olculuyor.
  RP._onbellegiTemizle();
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 1.1, Quality_index: 10 })]]);
  const dusuk = await RP._okuH40b(40.35, 27.97);
  const dusukOzet = RP.ozetle(dusuk);
  kontrol(vaka, 'kalite 10 ELENMEMELI, wet kalmali', dusuk.durum === 'WET', `durum=${dusuk.durum}`);
  kontrol(vaka, 'kalite 10 dusukKalite bayragi acmali', dusuk.dusukKalite === true, `bayrak=${dusuk.dusukKalite}`);
  kontrol(vaka, 'kalite 10 olcumu GORUNUR kalmali (elenmemeli)',
    dusukOzet.gozlemVar === true && dusukOzet.dusukKalite === true,
    JSON.stringify(dusukOzet));
  // v10.7.69 MIMARI DEGISIKLIGI: Q<20 GECERSIZ banttir ve karara ALINMAZ.
  // Olcum silinmez -- kullanici "kaynak var ama guvenilmez" bilgisini gorur.
  kontrol(vaka, 'kalite 10 karara ALINMAMALI (agirlik 0)',
    dusukOzet.agirlikPayi === 0, `pay=${dusukOzet.agirlikPayi}`);
}

async function adlandirmaVakasi(RP) {
  const vaka = 'adlandirma sozlesmesi';
  const kaynak = require('fs').readFileSync(MODUL, 'utf8');
  // Uydu kaynaklari arayuzde radar/dBZ diye sunulmamali; kod da bu adlari
  // veri alani olarak URETMEMELI.
  // v10.7.69: yasak UYDU icindir. MRMS gercek yer radaridir ve base
  // reflectivity dBZ onun dogal birimidir; orada dBZ mesrudur. Kural, uydu
  // okuyucularinin kendilerini radar gibi sunmasini engellemek icin daraltildi.
  const kodsuzYorum = kaynak.replace(/\/\*[\s\S]*?\*\//g, '');
  const uyduBlok = (ad) => {
    const i = kodsuzYorum.indexOf('function ' + ad);
    if (i < 0) return '';
    return kodsuzYorum.slice(i, i + 1200);
  };
  const uyduKod = uyduBlok('noktaH40b') + uyduBlok('noktaH63') + uyduBlok('okuH40b') + uyduBlok('okuH63');
  kontrol(vaka, 'UYDU okuyuculari dBZ alani uretmemeli', !/\bdbz\b/i.test(uyduKod), 'uydu kodunda dBZ gecti');
  kontrol(vaka, 'MRMS (gercek radar) dBZ tasiyabilmeli', /\bdbz\b/i.test(uyduBlok('noktaMrms')), 'MRMS dBZ tasimiyor');
  sahteFetch([['mtg_fd', ozellikli({ Instantaneous_rain_rate: 1.2, Quality_index: 80 })]]);
  const s = await RP._okuH40b(53.08, 8.81);
  kontrol(vaka, 'H40B kendini radar ilan etmemeli', s.tur !== 'radar', `tur=${s.tur}`);
}

// --- Canli dogrulama (istege bagli) ---------------------------------------

async function canliVaka(RP, gercekFetch) {
  const vaka = 'CANLI';
  // Sahte fetch'i kaldirip Node'un yerlesigini geri koy. `delete` KULLANMA:
  // yerlesik fetch de silinir ve modul ReferenceError verir.
  global.fetch = gercekFetch;
  RP._onbellegiTemizle();
  const noktalar = [
    ['Bandirma', 40.35, 27.97, true],
    ['Toronto', 43.70, -79.42, true],
    ['Auckland', -36.85, 174.76, false]
  ];
  for (const [ad, lat, lon, beklenenGozlem] of noktalar) {
    const o = RP.ozetle(await RP.yagisGercekligiGetir(lat, lon, { onbellekYok: true }));
    console.log(`   ${ad.padEnd(10)} gozlem=${String(o.gozlemVar).padEnd(5)} yagis=${String(o.yagisVar).padEnd(5)} kaynak=${o.kaynak || '-'} mm/h=${o.mmSaat ?? '-'} kalite=${o.kalite ?? '-'}`);
    kontrol(vaka, `${ad} gozlem beklentisi`, o.gozlemVar === beklenenGozlem,
      `beklenen=${beklenenGozlem} gelen=${o.gozlemVar}`);
  }
}

// --- Kosucu ---------------------------------------------------------------

(async () => {
  const RP = modulYukle();
  const orijinalFetch = global.fetch;

  const testler = [
    ['on filtre', onFiltreVakasi],
    ['siralama', siralamaVakasi],
    ['H40B okuma', h40bOkumaVakasi],
    ['ECCC okuma', ecccOkumaVakasi],
    ['H63 okuma', h63OkumaVakasi],
    ['kapsam gecisi', kapsamVakasi],
    ['kaynak yok != kuru', kaynakYokVakasi],
    ['ag hatasi', agHatasiVakasi],
    ['bozuk veri', bozukVeriVakasi],
    ['kalite carpani', kaliteVakasi],
    ['kalite kapi degil', kaliteKapiDegilVakasi],
    ['tazelik/durum', tazelikDurumVakasi],
    ['adlandirma', adlandirmaVakasi]
  ];

  for (const [ad, fn] of testler) {
    const oncekiBulgu = bulgular.length;
    process.stdout.write(`  ${ad.padEnd(22)}`);
    if (typeof RP._onbellegiTemizle === 'function') RP._onbellegiTemizle();
    await fn(RP);
    console.log(bulgular.length === oncekiBulgu ? 'TAMAM' : 'BULGU');
  }

  if (process.env.GH_CANLI === '1') {
    console.log('  canli dogrulama:');
    const oncekiBulgu = bulgular.length;
    await canliVaka(RP, orijinalFetch);
    console.log(`  ${'canli'.padEnd(22)}${bulgular.length === oncekiBulgu ? 'TAMAM' : 'BULGU'}`);
  } else {
    console.log('  canli dogrulama       ATLANDI (GH_CANLI=1 ile calistirilir)');
  }

  global.fetch = orijinalFetch;

  console.log('');
  if (bulgular.length) {
    console.log(`reality-precip: ${bulgular.length} BULGU / ${sayac} kontrol`);
    bulgular.forEach(b => console.log('  - ' + b));
    process.exit(1);
  }
  console.log(`reality-precip: PASS — ${sayac} kontrol, 0 bulgu`);
})();
