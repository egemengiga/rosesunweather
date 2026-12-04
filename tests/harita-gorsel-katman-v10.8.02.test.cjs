/**
 * v10.8.02 — HARİTA GÖRSEL KATMANI ve KART BAŞLIĞI SÖZLEŞMESİ
 *
 * Saha bulgusu (maintainer, Piombino + Soligorsk ekran görüntüsü): dış radar yağış
 * gösterirken kart `model yedeği`ne düştüğünde harita TAMAMEN boş kalıyordu.
 * Kök neden `precipOverlayTanimi()` içindeki `if (value.modelYedegi) return null`
 * kapısıydı — WMS hiç denenmiyordu. Bağımsız ölçüm bunun bir sunucu arızası
 * OLMADIĞINI kanıtladı: Piombino'da GetCapabilities 226 ms / HTTP 200,
 * GetMap 8147 bayt, karenin %76,89'u dolu.
 *
 * Bu test iki şeyi birden kilitler:
 *   POZİTİF — kapsamdaki konumda model yedeğinde bile görsel katman döner
 *   NEGATİF — görsel katman ASLA karar kanıtı gibi işaretlenmez, kapsam
 *             dışında uydurulmaz, A-seviye kaynağın yerine geçmez
 *
 * Fonksiyonlar ÜRETİM KODUNDAN çıkarılır, kopyalanmaz.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const KOK = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const PRECIP_JS = fs.readFileSync(path.join(KOK, 'reality-precip.js'), 'utf8');

function fonksiyonCikar(kaynak, ad) {
  let bas = kaynak.indexOf(`async function ${ad}(`);
  if (bas < 0) bas = kaynak.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(`fonksiyon bulunamadi: ${ad}`);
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
  throw new Error(`fonksiyon govdesi kapanmadi: ${ad}`);
}

function bloguCikar(kaynak, bildirim) {
  const bas = kaynak.indexOf(bildirim);
  if (bas < 0) throw new Error(`blok bulunamadi: ${bildirim}`);
  const govdeBas = kaynak.indexOf('{', bas);
  let d = 0;
  for (let j = govdeBas; j < kaynak.length; j++) {
    const c = kaynak[j];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return kaynak.slice(bas, j + 1) + ';'; }
  }
  throw new Error(`blok kapanmadi: ${bildirim}`);
}

// --- gerçek kapsama sınırları üretim reality-precip.js'ten okunur -------------
const SAGLAYICILAR = (() => {
  const kod = bloguCikar(PRECIP_JS, 'var SAGLAYICILAR = {');
  const SEVIYE = { A: 'A', B: 'B' };
  return new Function('SEVIYE', `${kod} return SAGLAYICILAR;`)(SEVIYE);
})();

const ortam = {
  PRECIP_OVERLAY_TANIMLARI: new Function(
    `${bloguCikar(HTML, 'const PRECIP_OVERLAY_TANIMLARI = {')} return PRECIP_OVERLAY_TANIMLARI;`)(),
  window: { RealityPrecip: { SAGLAYICILAR } }
};

const kur = (kaynak, ad, ek = {}) => {
  const g = Object.assign({}, ortam, ek);
  const adlar = Object.keys(g);
  return new Function(...adlar, `${fonksiyonCikar(kaynak, ad)} return ${ad};`)(...adlar.map(k => g[k]));
};

const gorselKatmanTanimi = kur(HTML, 'gorselKatmanTanimi');
const precipObservationMapFrame = kur(HTML, 'precipObservationMapFrame');
const precipOverlayTanimi = new Function('window', 'PRECIP_OVERLAY_TANIMLARI', 'gorselKatmanTanimi', 'precipObservationMapFrame',
  `${fonksiyonCikar(HTML, 'precipOverlayTanimi')} return precipOverlayTanimi;`
)(ortam.window, ortam.PRECIP_OVERLAY_TANIMLARI, gorselKatmanTanimi, precipObservationMapFrame);

let gecen = 0, kalan = 0;
const bak = (ad, fn) => {
  try { fn(); gecen++; console.log(`  ✅ ${ad}`); }
  catch (e) { kalan++; console.log(`  ❌ ${ad}\n     ${e.message}`); }
};

// Ölçülmüş saha koordinatları
const PIOMBINO  = [42.9250, 10.5230];   // H40B karesi %76,89 dolu ölçüldü
const SOLIGORSK = [52.7876, 27.5415];   // kapsamda ama kare boş ölçüldü
const BANDIRMA  = [40.3521, 27.9727];
const HAMBURG   = [53.5511,  9.9937];   // DWD (A-seviye) kapsamı
const ELPASO    = [31.7619, -106.4850]; // MRMS (A-seviye) kapsamı
const TOKYO     = [35.6762, 139.6503];  // AMeDAS (A-seviye) kapsamı
const GUNEY_KUTUP = [-85.0, 0.0];       // hiçbir uydu kapsamında değil

console.log('\n=== 1) POZİTİF: model yedeğinde bile kapsamdaki uydu çizilir ===');
for (const [ad, k] of [['Piombino', PIOMBINO], ['Soligorsk', SOLIGORSK],
                       ['Bandırma', BANDIRMA], ['Hamburg', HAMBURG]]) {
  bak(`${ad}: modelYedegi=true → görsel katman döner`, () => {
    const t = precipOverlayTanimi({ modelYedegi: true, kaynak: 'model' }, k[0], k[1]);
    assert.ok(t, 'katman null döndü — harita yine boş kalırdı');
    assert.strictEqual(t.gorselOnly, true, 'gorselOnly işareti yok');
    assert.ok(/eumetsat/i.test(t.url), `beklenmeyen kaynak: ${t.url}`);
  });
}

console.log('\n=== 2) NEGATİF: kapsam dışında katman UYDURULMAZ ===');
bak('Güney Kutbu: kapsam dışı → null', () => {
  assert.strictEqual(precipOverlayTanimi({ modelYedegi: true }, GUNEY_KUTUP[0], GUNEY_KUTUP[1]), null);
});
bak('El Paso H40B/H63 kapsamı dışında (Amerika kıtası) → null', () => {
  assert.strictEqual(gorselKatmanTanimi(ELPASO[0], ELPASO[1]), null);
});
bak('Tokyo EUMETSAT kapsamı dışında ama JMA kapsamında (v10.8.03)', () => {
  const t = gorselKatmanTanimi(TOKYO[0], TOKYO[1]);
  assert.ok(t, 'Tokyo için görsel katman yok — harita yine boş kalır');
  assert.strictEqual(t.tur, 'tile', 'JMA WMS değil XYZ karo servisidir');
  assert.ok(/jma\.go\.jp/.test(t.urlSablonu), `beklenmeyen kaynak: ${t.urlSablonu}`);
  assert.strictEqual(t.gorselOnly, true);
  // Ölçüldü: H40B lon<=70, H63 lon<=125; Tokyo lon=139,65 — ikisi de bakmıyor.
  assert.ok(!/eumetsat/i.test(t.urlSablonu || ''), 'Tokyo için EUMETSAT seçildi (kapsamı dışı)');
});
bak('geçersiz koordinat → null (NaN kapsamda sayılmaz)', () => {
  assert.strictEqual(gorselKatmanTanimi(NaN, 10), null);
  assert.strictEqual(gorselKatmanTanimi(undefined, undefined), null);
  assert.strictEqual(gorselKatmanTanimi('abc', 'def'), null);
});
bak('RealityPrecip yüklenmemişse → null (çökmez)', () => {
  const f = kur(HTML, 'gorselKatmanTanimi', { window: {} });
  assert.strictEqual(f(PIOMBINO[0], PIOMBINO[1]), null);
});

console.log('\n=== 3) KARAR YETKİSİ SIZMAZ: görsel katman kanıt değildir ===');
bak('gorselOnly katman A-seviye kaynağın yerine geçmez', () => {
  const t = gorselKatmanTanimi(HAMBURG[0], HAMBURG[1]);
  assert.strictEqual(t.gorselOnly, true);
  assert.ok(!['dwd', 'mrms', 'eccc', 'amedas'].includes(t.katman),
    'görsel katman A-seviye radar katmanı olarak dönmemeli');
});
bak('gerçek gözlem varken katman gorselOnly DEĞİL (karar kanıtı korunur)', () => {
  const t = precipOverlayTanimi({ modelYedegi: false, kaynak: 'dwd', durum: 'WET' },
    HAMBURG[0], HAMBURG[1]);
  assert.ok(t, 'gerçek DWD gözlemi için katman dönmedi');
  assert.ok(!t.gorselOnly, 'karar kaynağı yanlışlıkla "yalnız görsel" işaretlendi');
  assert.strictEqual(t.katman, ortam.PRECIP_OVERLAY_TANIMLARI.dwd.katman);
});
bak('bilinmeyen durumda (UNKNOWN) karar katmanı çizilmez, görsele düşer', () => {
  const t = precipOverlayTanimi({ modelYedegi: false, kaynak: 'dwd', durum: 'UNKNOWN' },
    HAMBURG[0], HAMBURG[1]);
  assert.ok(!t || t.gorselOnly === true,
    'UNKNOWN durum karar kanıtı gibi çizildi');
});
bak('kapsam dışında UNKNOWN → tamamen null', () => {
  assert.strictEqual(
    precipOverlayTanimi({ modelYedegi: false, kaynak: 'dwd', durum: 'UNKNOWN' },
      GUNEY_KUTUP[0], GUNEY_KUTUP[1]), null);
});

console.log('\n=== 4) KART BAŞLIĞI DOĞRU KAPIYA BAĞLI (v10.8.02) ===');
const leadKur = (deneysel, uretim) => {
  const sabit = ad => {
    const m = HTML.match(new RegExp(`const ${ad} = ("(?:[^"\\\\]|\\\\.)*");`));
    if (!m) throw new Error(`sabit bulunamadi: ${ad}`);
    return JSON.parse(m[1]);
  };
  const g = {
    window: {},
    LEAD_GOLGE: sabit('LEAD_GOLGE'),
    LEAD_DENEYSEL: sabit('LEAD_DENEYSEL'),
    LEAD_URETIM: sabit('LEAD_URETIM'),
    precipObservationExperimentalEnabled: () => deneysel,
    precipObservationGroundTruthEnabled: () => uretim
  };
  const adlar = Object.keys(g);
  const kod = fonksiyonCikar(HTML, 'ghGozlemKararaKatiliyorMu') + '\n'
            + fonksiyonCikar(HTML, 'ghGozlemLeadMetni');
  return {
    metin: new Function(...adlar, `${kod} return ghGozlemLeadMetni;`)(...adlar.map(k => g[k]))(),
    g
  };
};

bak('ÜRETİM (groundTruth açık, deneysel kapalı) → "etkilemez" DEMEZ', () => {
  const { metin, g } = leadKur(false, true);
  assert.strictEqual(metin, g.LEAD_URETIM);
  assert.ok(!/karar motorunu etkilemez/.test(metin),
    'canlıdaki bayat cümle hâlâ yazılıyor — saha bulgusu geri döndü');
});
bak('İKİ KAPI DA KAPALI → gölge cümlesi (fail-closed korunur)', () => {
  const { metin, g } = leadKur(false, false);
  assert.strictEqual(metin, g.LEAD_GOLGE);
  assert.ok(/karar motorunu etkilemez/.test(metin));
});
bak('DENEYSEL açık → deneysel cümlesi önceliklidir', () => {
  const { metin, g } = leadKur(true, true);
  assert.strictEqual(metin, g.LEAD_DENEYSEL);
});
bak('kapı fonksiyonu yoksa muhafazakâr davranır (gölge)', () => {
  const sabit = ad => JSON.parse(HTML.match(new RegExp(`const ${ad} = ("(?:[^"\\\\]|\\\\.)*");`))[1]);
  const g = { window: {}, LEAD_GOLGE: sabit('LEAD_GOLGE'), LEAD_DENEYSEL: sabit('LEAD_DENEYSEL'),
              LEAD_URETIM: sabit('LEAD_URETIM'),
              precipObservationExperimentalEnabled: undefined,
              precipObservationGroundTruthEnabled: undefined };
  const adlar = Object.keys(g);
  const kod = fonksiyonCikar(HTML, 'ghGozlemKararaKatiliyorMu') + '\n'
            + fonksiyonCikar(HTML, 'ghGozlemLeadMetni');
  const f = new Function(...adlar, `${kod} return ghGozlemLeadMetni;`)(...adlar.map(k => g[k]));
  assert.strictEqual(f(), g.LEAD_GOLGE);
});

console.log('\n=== 5) TEK KAYNAK: başlık iki yerden farklı yazılmıyor ===');
bak('renderPrecipObservationPanel artık ghGozlemLeadMetni() kullanıyor', () => {
  const govde = fonksiyonCikar(HTML, 'renderPrecipObservationPanel');
  assert.ok(/lead\.textContent\s*=\s*translateUiText\(ghGozlemLeadMetni\(\)\)/.test(govde),
    'panel hâlâ kendi cümlesini yazıyor — iki kaynak yarışır');
  assert.ok(!/gozlemDurumCumlesi\([\s\S]{0,40}EUMETSAT uydu yağış tahmini/.test(govde),
    'panel hâlâ eski deneysel-kapı çiftini kullanıyor');
});
bak('statik HTML başlığı sözlükte tam paragraf olarak duruyor', () => {
  const el = HTML.match(/<p id="precipObservationLead"[^>]*>([^<]+)<\/p>/);
  assert.ok(el, 'başlık paragrafı bulunamadı');
  assert.ok(!/<span/i.test(el[0]),
    '<span> ile bölünmüş — TreeWalker çevirisi bozulur (bu hata 2 kez yaşandı)');
});

console.log('\n=== 6) EN/DE SÖZLÜK KAPSAMI ===');
for (const anahtar of [
  'LEAD_URETIM',
  'Bu katman yalnız görseldir ve karar motoruna kanıt sağlamaz; kartta model yedeği kullanılıyor. Katman boşsa uydu o karede yağış görmüyor demektir.',
  'yalnız görsel'
]) {
  const metin = anahtar === 'LEAD_URETIM'
    ? JSON.parse(HTML.match(/const LEAD_URETIM = ("(?:[^"\\]|\\.)*");/)[1])
    : anahtar;
  bak(`sözlükte EN+DE karşılığı var: "${metin.slice(0, 42)}…"`, () => {
    const kacar = metin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const say = (HTML.match(new RegExp(`"${kacar}":`, 'g')) || []).length;
    assert.ok(say >= 2, `sözlük girişi eksik (bulunan: ${say}, beklenen: >=2)`);
  });
}

console.log('\n=== 7) JMA NOWCAST (v10.8.03) — Japonya kapsama boşluğu ===');
const JMA = ortam.PRECIP_OVERLAY_TANIMLARI.jma;

bak('AMeDAS nokta gözlemi karar kaynağıyken harita JMA rasterine düşer', () => {
  const t = precipOverlayTanimi({ modelYedegi: false, kaynak: 'amedas', durum: 'NEARBY_WET' },
    TOKYO[0], TOKYO[1]);
  assert.ok(t, 'Tokyo AMeDAS kararında katman yok');
  assert.strictEqual(t.tur, 'tile');
  assert.strictEqual(t.gorselOnly, true, 'JMA rasteri kanıt gibi işaretlendi');
  assert.strictEqual(t.kararKaynagiEtiketi, ortam.PRECIP_OVERLAY_TANIMLARI.amedas.etiket,
    'karar kaynağının etiketi kayboldu — rozet hangi verinin hüküm verdiğini saklar');
});
bak('RASTER karar kaynağı (DWD) bu daldan GEÇMEZ — kanıt katmanı korunur', () => {
  const t = precipOverlayTanimi({ modelYedegi: false, kaynak: 'dwd', durum: 'WET' },
    HAMBURG[0], HAMBURG[1]);
  assert.ok(!t.gorselOnly, 'DWD karar katmanı yanlışlıkla görsele çevrildi');
  assert.ok(!t.kararKaynagiEtiketi);
});
/* v10.8.04 — JMA kapsaması ÖLÇÜLMÜŞ sınırlarla kilitlenir.
 *
 * Sunucu kapsama dışında 404 DEĞİL, 200 + tamamen şeffaf 334 baytlık karo
 * dönüyor: "yağış yok" ile "bakmıyorum" ayırt edilemiyor. Kutu gevşerse
 * kullanıcı Seul'de boş katmana bakıp "yağmur yok" sanır. Bu yüzden komşu
 * ülkeler NEGATİF kontrol olarak kilitlenmiştir. */
const jmaIcinde = (lat, lon) => {
  const kutular = Array.isArray(JMA.kapsamalar) ? JMA.kapsamalar
    : (JMA.kapsama ? [JMA.kapsama] : []);
  return kutular.some(k =>
    lat >= k.latMin && lat <= k.latMax && lon >= k.lonMin && lon <= k.lonMax);
};
bak('JMA kapsamında: Japonya adaları (ölçümde içerik döndü)', () => {
  for (const [ad, lat, lon] of [['Tokyo', 35.68, 139.65], ['Osaka', 34.69, 135.50],
                                ['Sapporo', 43.06, 141.35], ['Naha', 26.21, 127.68]]) {
    assert.ok(jmaIcinde(lat, lon), `${ad} JMA kapsamı dışında kaldı`);
  }
});
bak('JMA kapsamı DIŞINDA: komşu ülkeler (200+boş karo tuzağı)', () => {
  for (const [ad, lat, lon] of [['Seul', 37.57, 126.98], ['Şanghay', 31.23, 121.47],
                                ['Pekin', 39.90, 116.41], ['Vladivostok', 43.12, 131.89],
                                ['Taipei', 25.03, 121.57]]) {
    assert.ok(!jmaIcinde(lat, lon),
      `${ad} JMA kapsamına girdi — boş karo "yağış yok" gibi okunur`);
  }
});
bak('JMA kapsaması Avrupa/Amerika ile karışmaz', () => {
  for (const [ad, k] of [['Hamburg', HAMBURG], ['El Paso', ELPASO],
                         ['Piombino', PIOMBINO], ['Bandırma', BANDIRMA]]) {
    assert.ok(!jmaIcinde(k[0], k[1]), `${ad} yanlışlıkla JMA kapsamına girdi`);
  }
});
bak('Seul JMA dışında kaldığı için görsel katman almaz', () => {
  assert.strictEqual(gorselKatmanTanimi(37.57, 126.98), null,
    'Seul için katman döndü — boş JMA karesi yanlış güven verir');
});
bak('Hamburg hâlâ EUMETSAT görselini alır, JMA değil', () => {
  const t = gorselKatmanTanimi(HAMBURG[0], HAMBURG[1]);
  assert.ok(/eumetsat/i.test(t.url || ''),
    `Hamburg için beklenmeyen kaynak: ${t.url || t.urlSablonu}`);
});
bak('El Paso görsel katman yok (uydu da JMA da kapsamıyor)', () => {
  assert.strictEqual(gorselKatmanTanimi(ELPASO[0], ELPASO[1]), null);
});
bak('JMA tanımı zaman dizini + fail-closed tazelik kapısı taşır', () => {
  assert.ok(Array.isArray(JMA.kapsamalar) && JMA.kapsamalar.length >= 2,
    "kapsama çok kutuya bölünmemiş");
  assert.ok(/targetTimes/.test(JMA.zamanDizini), 'zaman dizini tanımsız');
  assert.ok(Number(JMA.azamiYasDk) > 0 && Number(JMA.azamiYasDk) <= 60,
    'tazelik kapısı yok veya çok gevşek');
  assert.ok(Array.isArray(JMA.sinir), 'karo sınırı yok — kapsam dışı istek üretir');
  assert.ok(/\{zaman\}/.test(JMA.urlSablonu) && /\{z\}\/\{x\}\/\{y\}/.test(JMA.urlSablonu),
    'karo şablonu eksik');
  assert.ok(/気象庁|Japan Meteorological/.test(JMA.atif), 'atıf yok');
});
bak('zaman çözücü YALNIZ gözlem karesi seçer ve en büyüğünü alır', () => {
  const govde = fonksiyonCikar(HTML, 'precipMapJmaFrame');
  assert.ok(/o\.basetime === o\.validtime/.test(govde),
    'tahmin kareleri elenmiyor — haritada tahmin gösterilir');
  assert.ok(/reduce\(\(a, b\) => a\.validtime > b\.validtime \? a : b\)/.test(govde),
    'liste sırasına güveniliyor — JMA listesi TERS sıralıdır, bayat kare seçilir');
  assert.ok(/yasDk > azami/.test(govde), 'tazelik kapısı yok');
  assert.ok(/Math\.max\(0,/.test(govde), 'negatif yaş korumasız');
});
bak('zaman çözülemezse katman ÇİZİLMEZ (fail-closed)', () => {
  const govde = fonksiyonCikar(HTML, 'precipMapUpdateOverlay');
  const dal = govde.slice(govde.indexOf('tanim.tur === "tile"'));
  assert.ok(/if \(!tanim\.wmsTime\)[\s\S]{0,900}return;/.test(dal),
    'zaman yokken karo çizilmeye çalışılıyor — bayat/yanlış kare riski');
});

console.log('\n=== 8) AGY BAĞIMSIZ BUG AVI (v10.8.05) — 5 bulgunun kalıcı kilidi ===');

/* B01 — KAPSAMA SIZINTISI (P1).
 * Ölçülen: Busan/Jeju/Gwangju/Zhoushan kutudaydı ve 334 B boş PNG dönüyordu;
 * uygulama "katman boşsa yağış yok" diyerek SAHTE KURU GÜVENCE üretiyordu.
 * Daegu ise kutudaydı ve %6,64 DOLU geldi — yani doluluk da boşluk da sınır
 * kanıtı değildir (z8 karosu ~156 km, Tsushima/Kyushu kıyısına değer).
 * Tek güvenli yol kutuları Japonya kara sınırına oturtmaktır. */
bak('B01/P1: Kore ve Çin kıyısı JMA kutusundan tamamen çıktı', () => {
  for (const [ad, lat, lon] of [['Busan', 35.18, 129.08], ['Daegu', 35.87, 128.60],
                                ['Jeju', 33.50, 126.53], ['Gwangju', 35.16, 126.85],
                                ['Changwon', 35.23, 128.68], ['Mokpo', 34.81, 126.39],
                                ['Zhoushan', 29.98, 122.21], ['Ningbo', 29.87, 121.55],
                                ['Seul', 37.57, 126.98], ['Şanghay', 31.23, 121.47],
                                ['Taipei', 25.03, 121.57], ['Vladivostok', 43.12, 131.89]]) {
    assert.ok(!jmaIcinde(lat, lon),
      `${ad} hâlâ JMA kutusunda — boş karo "yağış yok" gibi okunur (sahte kuru güvence)`);
  }
});
bak('B01/P1: Japonya kentleri ve adaları kapsamda KALDI (aşırı daraltma yok)', () => {
  for (const [ad, lat, lon] of [['Tokyo', 35.68, 139.65], ['Osaka', 34.69, 135.50],
                                ['Fukuoka', 33.59, 130.40], ['Sapporo', 43.06, 141.35],
                                ['Naha', 26.21, 127.68], ['Sendai', 38.27, 140.87],
                                ['Hiroshima', 34.39, 132.46], ['Nagoya', 35.18, 136.91],
                                ['Niigata', 37.90, 139.02], ['Kagoshima', 31.60, 130.56],
                                ['Aomori', 40.82, 140.74], ['Ishigaki', 24.34, 124.16],
                                ['Kanazawa', 36.56, 136.66],
                                ['Goto Fukue', 32.69, 128.84], ['Tsushima', 34.20, 129.29],
                                ['Yakushima', 30.34, 130.52], ['Tanegashima', 30.50, 130.95],
                                ['Sado', 38.02, 138.24], ['Himeji', 34.82, 134.69],
                                ['Matsue', 35.47, 133.05], ['Tottori', 35.50, 134.24]]) {
    assert.ok(jmaIcinde(lat, lon), `${ad} kapsam dışına düştü — Japonya'da harita körleşir`);
  }
});
bak('B01/P1: Tsushima içeride ama Busan dışarıda (enlem ayrımı korunuyor)', () => {
  assert.ok(jmaIcinde(34.20, 129.29), 'Tsushima düştü');
  assert.ok(!jmaIcinde(35.18, 129.08), 'Busan sızdı');
});

/* v10.8.08 / AGY B01 — UÇ NOKTA KİLİTLERİ.
 *
 * Bir önceki tur "Japonya kapsamda" sınavını yalnız ana ada metropolleriyle
 * geçmişti. AGY'nin bağımsız avı üç deliği buldu, kendi ölçümüm doğruladı:
 *   (a) lat[32,9–34,0] × lon[135,6–136,0] — ~37 km'lik şerit KARA DELİK.
 *       İçinde Honshu'nun en güney burnu ve JMA'nın KENDİ gözlemevi vardı
 *       (Shionomisaki 潮岬). Canlı ölçüm: z8 karosu HTTP 200 / 2345 bayt,
 *       aktif yağış ekosu — JMA oraya bakıyordu, biz çizmiyorduk.
 *   (b) Aogashima, Kutu 4'ün latMin 32.9 sınırı dışında.
 *   (c) Kamitsushima (Tsushima kuzeyi), Kutu 2'nin latMax 34.6 sınırı dışında.
 *
 * DERS: metropol listesi kapsama sınavı için YETERLİ DEĞİLDİR. Sınır uçları
 * ayrıca kilitlenir — kapsama hatası tam da sınırda yaşanır. */
bak('B01/uç: Kii güneyi · Tsushima kuzeyi · Aogashima kapsamda', () => {
  for (const [ad, lat, lon] of [['Shionomisaki', 33.433, 135.763], ['Kushimoto', 33.473, 135.782],
                                ['Nachikatsuura', 33.626, 135.940], ['Taiji', 33.598, 135.950],
                                ['Kozagawa', 33.528, 135.795], ['Owase', 34.07, 136.19],
                                ['Kamitsushima', 34.697, 129.467], ['Aogashima', 32.456, 139.763]]) {
    assert.ok(jmaIcinde(lat, lon), `${ad} kapsam dışında — JMA oraya bakıyor, biz çizmiyoruz`);
  }
});
bak('B01/uç: Tsushima kutusu Geoje\'yi BOYLAMLA dışarıda tutar', () => {
  // AGY latMax'ı 34.72 yapmayı önerdi; ÖLÇÜMLE REDDEDİLDİ — o sınır Geoje
  // güney ucunu (34,68/128,60) içeri sokuyor ve v10.8.05'te kapatılan
  // sahte-kuru-güvence riskini geri açıyordu. Ayrım BOYLAMLA yapılır (0,87°).
  assert.ok(jmaIcinde(34.697, 129.467), 'Kamitsushima düştü');
  assert.ok(!jmaIcinde(34.68, 128.60), 'Geoje güney ucu sızdı — sahte kuru güvence riski');
  assert.ok(!jmaIcinde(34.88, 128.62), 'Geoje sızdı');
  assert.ok(!jmaIcinde(34.85, 128.43), 'Tongyeong sızdı');
});

/* B02 — RADAR KÖRLEŞMESİ (P1).
 * Ölçülen (Tokyo merkez karo, tek zaman karesi):
 *   z4 %3,88 · z5 BOŞ · z6 %34,47 · z7 BOŞ · z8 %31,52 · z9 BOŞ · z10 %93,75 · z11 BOŞ
 * hrpns piramidi yalnız ÇİFT seviyelerde veri üretir. Harita z10 açılır;
 * bir kademe uzaklaşınca (z9) ekrandaki tüm yağış silinirdi. */
bak('B02/P1: JMA tanımı çift zoom kilidi taşıyor', () => {
  assert.ok(JMA.ciftZoomKilidi, 'çift zoom kilidi yok — z9\'da radar silinir');
  assert.strictEqual(JMA.ciftZoomKilidi.enAz % 2, 0, 'alt sınır çift değil');
  assert.strictEqual(JMA.ciftZoomKilidi.enCok % 2, 0, 'üst sınır çift değil');
});
bak('B02/P1: _clampZoom her tek zoom\'u alt çift seviyeye indirir', () => {
  const govde = fonksiyonCikar(HTML, 'ciftZoomKaroSinifi');
  assert.ok(/_clampZoom/.test(govde), '_clampZoom geçersiz kılınmamış');
  assert.ok(/z % 2 === 0 \? z : z - 1/.test(govde),
    'aşağı yuvarlama yok — yukarı yuvarlamak karo sayısını 4 kat artırır');
  // Kilidi gerçekten koştur: sahte Leaflet ile davranışı ölç.
  const sahteTaban = { _clampZoom: z => z };
  const sahteL = {
    TileLayer: Object.assign(function () {}, {
      prototype: sahteTaban,
      extend: proto => Object.assign(function () {}, { prototype: Object.assign({}, sahteTaban, proto) })
    })
  };
  const f = new Function('L', `let jmaKaroSinifi = null; ${govde} return ciftZoomKaroSinifi;`)(sahteL);
  const Sinif = f(JMA.ciftZoomKilidi);
  assert.ok(Sinif, 'sınıf üretilmedi');
  const c = Sinif.prototype._clampZoom;
  const beklenen = { 3: 4, 4: 4, 5: 4, 6: 6, 7: 6, 8: 8, 9: 8, 10: 10, 11: 10, 14: 10 };
  for (const [girdi, cikti] of Object.entries(beklenen)) {
    assert.strictEqual(c.call({}, Number(girdi)), cikti,
      `zoom ${girdi} → ${c.call({}, Number(girdi))}, beklenen ${cikti}`);
  }
});
bak('B02/P1: Leaflet iç API yoksa çökmez (sürüm dayanıklılığı)', () => {
  const govde = fonksiyonCikar(HTML, 'ciftZoomKaroSinifi');
  const f = new Function('L', `let jmaKaroSinifi = null; ${govde} return ciftZoomKaroSinifi;`)(
    { TileLayer: { prototype: {} } });
  assert.strictEqual(f(JMA.ciftZoomKilidi), null, '_clampZoom yokken null dönmeli');
  const f2 = new Function('L', `let jmaKaroSinifi = null; ${govde} return ciftZoomKaroSinifi;`)(undefined);
  assert.strictEqual(f2(JMA.ciftZoomKilidi), null, 'L tanımsızken çökmemeli');
});

/* B03 — TERMİNOLOJİ (P2). JMA hrpns bir YER RADARI kompozitidir (AMeDAS ile
 * kalibre edilir), uydu değildir. EUMETSAT cümlesi gorselOnly olduğu için
 * JMA'da da basılıyordu. */
bak('B03/P2: JMA karo katmanına "uydu" denmiyor', () => {
  const govde = fonksiyonCikar(HTML, 'precipMapUpdateBadge');
  assert.ok(/tanim\?\.tur === "tile"/.test(govde),
    'karo katmanı için ayrı dal yok — EUMETSAT "uydu" cümlesi JMA\'da basılır');
  assert.ok(/yer radarı o karede yağış görmüyor/.test(govde),
    'yer radarı cümlesi eksik');
});
bak('B03/P2: yer radarı cümlesi EN+DE sözlükte var', () => {
  const m = 'Bu katman yalnız görseldir ve karar motoruna kanıt sağlamaz; kartta model yedeği kullanılıyor. Katman boşsa yer radarı o karede yağış görmüyor demektir.';
  const kacar = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.ok((HTML.match(new RegExp(`"${kacar}":`, 'g')) || []).length >= 2, 'sözlük girişi eksik');
});

/* B04 — ROZET/DİPNOT ÇELİŞKİSİ (P2). Rozet senkron yazılıyordu; asenkron zaman
 * çözümü başarısız olunca dipnot "çizilemedi" derken rozet "aktif" diyordu. */
/* v10.8.06 — B04'ün İKİNCİ YÜZÜ. v10.8.05'te yalnız karo dalı + "zaman
 * çözülemedi" yolu kapatılmıştı. Canlı ölçüm (Roma) WMS `tileerror` yolunun
 * açık kaldığını gösterdi: dipnot "çizilemedi" derken rozet "yalnız görsel"
 * diyordu. Boş haritaya bakan kullanıcı bunu "yağış yok" diye okur. */
bak('B04/P2: ÜÇ yolun üçü de ortak "çizilemedi" bildirimini kullanır', () => {
  const y = fonksiyonCikar(HTML, 'precipMapKatmanCizilemedi');
  assert.ok(/precipMapNote/.test(y) && /precipMapBadge/.test(y),
    'ortak yardımcı hem dipnotu hem rozeti güncellemiyor');
  const govde = fonksiyonCikar(HTML, 'precipMapUpdateOverlay');
  const cagri = (govde.match(/precipMapKatmanCizilemedi/g) || []).length;
  assert.ok(cagri >= 3,
    `çizilemedi bildirimi ${cagri} yolda bağlı, 3 olmalı (karo hatası · WMS hatası · zaman yok)`);
  assert.ok(!/not\.textContent = translateUiText\("Gözlem katmanı şu anda çizilemedi/.test(govde),
    'hâlâ satır içi kopya var — bir yol güncellenmeden kalabilir');
});
bak('B04/P2: zaman çözülemezse rozet de "çizilemedi" der', () => {
  const govde = fonksiyonCikar(HTML, 'precipMapUpdateOverlay');
  const dal = govde.slice(govde.indexOf('tanim.tur === "tile"'));
  const blok = dal.slice(dal.indexOf('if (!tanim.wmsTime)'), dal.indexOf('if (!tanim.wmsTime)') + 400);
  assert.ok(/precipMapKatmanCizilemedi/.test(blok),
    'rozet güncellenmiyor — dipnot "çizilemedi" derken rozet "aktif" kalır');
});

/* B05 — SINIRSIZ FETCH (P2). Askıda kalan istek precipMapFrameCache'te
 * saklandığı için sonraki harita açılışları da kilitli promise'e bağlanırdı. */
bak('B05/P2: her iki zaman isteğinde de zaman aşımı var', () => {
  const getirici = fonksiyonCikar(HTML, 'precipMapZamanAsimliGetir');
  assert.ok(/AbortController/.test(getirici), 'AbortController yok');
  assert.ok(/setTimeout/.test(getirici) && /clearTimeout/.test(getirici),
    'sayaç kurulmuyor veya temizlenmiyor (sızıntı)');
  for (const ad of ['precipMapJmaFrame', 'precipMapLatestFrame']) {
    const govde = fonksiyonCikar(HTML, ad);
    assert.ok(/precipMapZamanAsimliGetir/.test(govde),
      `${ad} hâlâ çıplak fetch kullanıyor — askıda kalırsa harita kalıcı ölür`);
    assert.ok(!/\bfetch\(/.test(govde), `${ad} içinde hâlâ doğrudan fetch var`);
  }
});
bak('B05/P2: AbortController yoksa çökmez', () => {
  const getirici = fonksiyonCikar(HTML, 'precipMapZamanAsimliGetir');
  assert.ok(/typeof AbortController === "function"/.test(getirici),
    'AbortController varlığı sınanmıyor');
});

console.log(`\n=== SONUÇ: ${gecen} geçti, ${kalan} kaldı ===`);
process.exit(kalan ? 1 : 0);
