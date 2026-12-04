/**
 * HIZLI ARAMA TEST MOTORU — Chrome'suz.
 *
 * NEDEN: Arama sonuclarini denetlemek icin tarayici gerekmiyor. index.html
 * icindeki gercek fonksiyonlar cikarilip Node'da calistirilir, gercek
 * Open-Meteo + Nominatim API'leri cagrilir. Chrome basligi (16 sn) ve
 * lokasyon basi render maliyeti odenmez; tum arama seti saniyeler surer.
 *
 * ONEMLI: Fonksiyonlar URETIM KODUNDAN cikarilir, kopyalanmaz. Kod degisirse
 * test otomatik olarak yeni kodu calistirir (v10.7.43'teki "sahte sandbox"
 * tuzagina dusmemek icin).
 */

const fs = require('node:fs');
const path = require('node:path');

const KOK = path.resolve(__dirname, '..', '..');

function fonksiyonCikar(kaynak, ad) {
  // async fonksiyonlarda "async" anahtar kelimesi de alinmalidir; aksi halde
  // govde "await is only valid in async functions" ile patlar.
  let bas = kaynak.indexOf(`async function ${ad}(`);
  if (bas < 0) bas = kaynak.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(`fonksiyon bulunamadi: ${ad}`);
  // Kaba ama guvenilir: fonksiyon govdesini suslu parantez sayarak kapat.
  let i = kaynak.indexOf('{', bas), derinlik = 0;
  for (let j = i; j < kaynak.length; j++) {
    const c = kaynak[j];
    if (c === '{') derinlik++;
    else if (c === '}') { derinlik--; if (derinlik === 0) return kaynak.slice(bas, j + 1); }
  }
  throw new Error(`fonksiyon govdesi kapanmadi: ${ad}`);
}

function sabitCikar(kaynak, ad) {
  const m = kaynak.match(new RegExp(`const\\s+${ad}\\s*=\\s*([^;]+);`));
  return m ? m[1] : null;
}

function motorYukle(kok = KOK, dil = 'tr') {
  const html = fs.readFileSync(path.join(kok, 'index.html'), 'utf8');

  const fonksiyonlar = [
    'cleanLocationPart', 'uniqueLocationParts', 'buildLocationLabel',
    'normalizeSearchText', 'nominatimPlaceToResult',
    'openMeteoPlaceToResult', 'isAdministrativeSearchResult', 'isSettlementSearchResult',
    'searchResultDistanceKm', 'isAllowedSearchResult', 'scoreSearchResult',
    'dedupeSearchResults', 'suppressShadowedAdministrativeCentroids',
    'detectProvinceHint', 'removeProvinceFromQuery',
    // Saglayici cagrilari da URETIM kodundan gelir; testin kendi kopyasi olmaz.
    'searchOpenMeteoLocations', 'searchNominatimLocations',
    /* v10.7.96: saglayici cagrilari artik bu yardimciyi kullaniyor. Yuklenmezse
     * uretim fonksiyonlari `ReferenceError` firlatir ve asagidaki
     * `.catch(() => [])` bunu SESSIZCE bos listeye cevirir; arama testleri
     * "sonuc yok" diye gecmis gibi gorunur. */
    'fetchJsonWithTimeout'
  ];

  /* Bu fonksiyonlar olmadan arama akisi anlamli calismaz. Eksikse test
   * kirmizi vermelidir; sessizce atlanmasi yanlis guven uretir. */
  const ZORUNLU = [
    'searchOpenMeteoLocations', 'searchNominatimLocations', 'fetchJsonWithTimeout',
    'scoreSearchResult', 'dedupeSearchResults'
  ];

  const parcalar = [];
  const eksik = [];
  for (const ad of fonksiyonlar) {
    try { parcalar.push(fonksiyonCikar(html, ad)); } catch (e) { eksik.push(ad); }
  }
  const zorunluEksik = eksik.filter(ad => ZORUNLU.includes(ad));
  if (zorunluEksik.length) {
    throw new Error(`arama motoru yuklenemedi — zorunlu fonksiyon(lar) cikarilamadi: ${zorunluEksik.join(', ')}`);
  }

  const mergeKm = sabitCikar(html, 'SEARCH_DUPLICATE_MERGE_KM') || '25';
  const timeoutMs = sabitCikar(html, 'ARAMA_SAGLAYICI_TIMEOUT_MS') || '3500';

  // Fonksiyonlarin bagimli oldugu dizi/nesne sabitleri de uretimden alinir.
  const sabitler = [];
  for (const ad of ['turkiyeIlleri', 'TURKIYE_ILLERI', 'PROVINCE_ALIASES']) {
    const m = html.match(new RegExp(`const\\s+${ad}\\s*=\\s*(\\[[\\s\\S]*?\\]|\\{[\\s\\S]*?\\});`));
    if (m) sabitler.push(`const ${ad} = ${m[1]};`);
  }

  const kod = `
    /* v10.7.96 — TEST ORTAMINDA KIMLIK BILDIRIMI.
     *
     * Nominatim kullanim politikasi istemcinin kendini tanitmasini sart kosar.
     * Tarayicida bunu tarayici yapar; Node'da fetch varsayilan bir User-Agent
     * gonderir ve Nominatim 403 doner. Sonuc: uretim kodu dogru calistigi halde
     * altin kapidaki arama vakalari "saglayici yanit vermiyor" diye SESSIZCE
     * ATLANIYORDU (olculdu: eski v10.7.95 kodu da ayni 403'u aliyor).
     *
     * Yerel \`fetch\` yalnizca bu blogun kapsaminda global'i golgeler; URETIM
     * kodu degismez ve tarayicida bu sarmalayici hic yoktur. */
    const fetch = (u, o) => globalThis.fetch(u, {
      ...(o || {}),
      headers: { ...((o && o.headers) || {}), "User-Agent": "gercek-hava-test/1.0 (+https://preview.example.invalid)" }
    });
    const SUPPORTED_LANGUAGES = ["tr","en","de"];
    let activeLanguage = ${JSON.stringify(dil)};
    const activeLocale = ${JSON.stringify(dil === 'tr' ? 'tr-TR' : dil === 'de' ? 'de-DE' : 'en-US')};
    const SEARCH_DUPLICATE_MERGE_KM = ${mergeKm};
    const translateUiText = t => t;
    // v10.7.96: saglayici zaman asimi butcesi ve hata sayaci uretimdeki adlarla.
    const ARAMA_SAGLAYICI_TIMEOUT_MS = ${timeoutMs};
    let ghAramaSaglayiciHatasi = 0;
    ${sabitler.join('\n')}
    ${parcalar.join('\n\n')}
    this.api = { ${fonksiyonlar.filter(a => html.includes(`function ${a}(`)).join(', ')},
      _saglayiciHatasi: () => ghAramaSaglayiciHatasi,
      _saglayiciHatasiSifirla: () => { ghAramaSaglayiciHatasi = 0; } };
  `;
  const kutu = {};
  Function(kod).call(kutu);
  return kutu.api;
}

async function jsonAl(url, basliklar = {}) {
  /* v10.7.96: kosumun KENDI istegi de sinirli olmali. Zaman asimi yokken
   * Nominatim yavaslayinca altin kapi tamamen asili kaldi (olculdu: 9+ dakika
   * ciktisiz). Uretimde kapattigimiz kusurun arac tarafindaki esi. */
  const r = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'gercek-hava-test/1.0', ...basliklar }
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return await r.json();
}

/** Uretim akisinin birebir aynisi: iki saglayici -> dedupe -> filtre -> skor -> centroid -> sirala */
async function aramaCalistir(api, sorgu, dil = 'tr') {
  const ph = api.detectProvinceHint ? api.detectProvinceHint(sorgu) : '';
  const pq = api.removeProvinceFromQuery ? api.removeProvinceFromQuery(sorgu, ph) : sorgu;

  // URETIM fonksiyonlari dogrudan cagrilir (cok dilli sorgu, hata yonetimi vb.
  // testin kendi kopyasinda degil, gercek kodda yasar).
  /* v10.7.96: saglayicilar artik `{ sonuclar, durum }` donduruyor. Eski
   * `[...om, ...nom]` yayilimi nesne uzerinde sessizce bos liste uretirdi. */
  const [om, nom] = await Promise.all([
    api.searchOpenMeteoLocations(sorgu, ph).catch(() => ({ sonuclar: [], durum: 'hata' })),
    api.searchNominatimLocations(sorgu).catch(() => ({ sonuclar: [], durum: 'hata' }))
  ]);
  for (const [ad, k] of [['open-meteo', om], ['nominatim', nom]]) {
    if (!k || !Array.isArray(k.sonuclar)) {
      throw new Error(`${ad} saglayicisi { sonuclar, durum } dondurmeli (alinan: ${JSON.stringify(k)})`);
    }
  }

  let liste = [...om.sonuclar, ...nom.sonuclar];
  if (api.dedupeSearchResults) liste = api.dedupeSearchResults(liste, pq);
  if (api.isAllowedSearchResult) liste = liste.filter(api.isAllowedSearchResult);
  if (api.scoreSearchResult) liste = liste.map(i => api.scoreSearchResult(i, sorgu, ph, pq));
  if (api.suppressShadowedAdministrativeCentroids) liste = api.suppressShadowedAdministrativeCentroids(liste);
  return liste.sort((a, b) => b.score - a.score).slice(0, 12);
}

function mesafeKm(aLat, aLon, bLat, bLon) {
  const R = 6371, d = Math.PI / 180;
  const dLat = (bLat - aLat) * d, dLon = (bLon - aLon) * d;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

module.exports = { motorYukle, aramaCalistir, mesafeKm };
