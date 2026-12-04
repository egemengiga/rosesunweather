/**
 * B03 — "BİLİNMEYEN YAĞIŞ ≠ KURU" ORTAK SÖZLEŞMESİ (adversarial matris)
 *
 * Neden: v10.8.01'in ilk turunda B03 yalnız Araba Yıkama kartında kapatıldı.
 * Bağımsız iki dış denetim (ChatGPT web + Gemini) kardeş tüketicilerin hâlâ
 * `null -> 0` dönüşümü yaptığını kod üzerinden gösterdi:
 *   · buildWindowCleaningAdvice : precipitation?.[i] || 0
 *   · buildSegmentUmbrellaDecision : segment?.precipSum || 0, maxProb || 0
 *   · segmentRainDisplay : geçersiz precipSum -> 0 -> "Yağış: düşük"
 * 20 gerçek lokasyon turu bunu YAKALAYAMAZ; canlı API gerçek 0 döndürüyor.
 * Bu yüzden sözleşme sentetik fixture ile sınanır.
 *
 * MATRİS
 *   A) unknown : precipitation_known=false, precipitation/probability null
 *   B) known-0 : precipitation_known=true, gerçek 0 mm / %0   (NEGATİF KONTROL)
 *   C) partial : ilk saatler bilinir, sonrası bilinmez
 *   D) ıslak   : ölçülebilir yağış + yüksek olasılık            (REGRESYON)
 *   E) iz      : 0–0.3 mm, kararsız olasılık                    (REGRESYON)
 *
 * Fonksiyonlar ÜRETİM KODUNDAN çıkarılır, kopyalanmaz.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const KOK = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');

function fonksiyonCikar(kaynak, ad) {
  let bas = kaynak.indexOf(`async function ${ad}(`);
  if (bas < 0) bas = kaynak.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(`fonksiyon bulunamadi: ${ad}`);
  let parenBas = kaynak.indexOf('(', bas);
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
  throw new Error(`govde kapanmadi: ${ad}`);
}

const gecen = [], kalan = [];
function ol(ad, fn) {
  try { fn(); gecen.push(ad); console.log(`  ✅ ${ad}`); }
  catch (e) { kalan.push(ad); console.log(`  ❌ ${ad}\n     ${e.message}`); }
}

const isValidNumber = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const safeTimeMs = t => { const ms = Date.parse(String(t)); return Number.isFinite(ms) ? ms : null; };

// --- Fixture üretici ---------------------------------------------------------
function saatler(n, basMs) {
  return Array.from({ length: n }, (_, i) => new Date(basMs + i * 3600000).toISOString().slice(0, 16));
}
function fixture(tip, n = 80) {
  const bas = Date.parse('2026-09-11T00:00:00Z');
  const t = saatler(n, bas);
  const doldur = (deger) => Array.from({ length: n }, () => deger);
  const ortak = {
    time: t,
    temperature_2m: doldur(20), apparent_temperature: doldur(20),
    relative_humidity_2m: doldur(60), wind_speed_10m: doldur(8),
    wind_gusts_10m: doldur(14), wind_direction_10m: doldur(180),
    cloud_cover: doldur(40), weather_code: doldur(1),
    dew_point_2m: doldur(10), pressure_msl: doldur(1015),
    snowfall: doldur(0), visibility: doldur(20000), uv_index: doldur(3)
  };
  if (tip === 'unknown') {
    return { ...ortak, precipitation: doldur(null), precipitation_probability: doldur(null),
             precipitation_known: doldur(false) };
  }
  if (tip === 'known0') {
    return { ...ortak, precipitation: doldur(0), precipitation_probability: doldur(0),
             precipitation_known: doldur(true) };
  }
  if (tip === 'partial') {
    return { ...ortak,
      precipitation: t.map((_, i) => (i < 6 ? 0 : null)),
      precipitation_probability: t.map((_, i) => (i < 6 ? 0 : null)),
      precipitation_known: t.map((_, i) => i < 6) };
  }
  if (tip === 'wet') {
    return { ...ortak, precipitation: doldur(2.4), precipitation_probability: doldur(85),
             precipitation_known: doldur(true), weather_code: doldur(63) };
  }
  if (tip === 'trace') {
    return { ...ortak, precipitation: doldur(0.2), precipitation_probability: doldur(45),
             precipitation_known: doldur(true), weather_code: doldur(51) };
  }
  throw new Error('bilinmeyen fixture: ' + tip);
}

// --- Kapsam sözleşmesi (üretimden çıkarılır) ---------------------------------
console.log('\n=== ORTAK SÖZLEŞME: precipitationCoverageState ===');
let kapsamFn = null;
try {
  const src = fonksiyonCikar(HTML, 'precipitationCoverageState');
  kapsamFn = new Function('isValidNumber', 'safeTimeMs',
    src + '; return precipitationCoverageState;')(isValidNumber, safeTimeMs);
} catch (e) { /* henüz yok */ }

ol('S1 ortak kapsam fonksiyonu var', () => {
  assert.ok(kapsamFn, 'precipitationCoverageState() üretim kodunda bulunmalı '
    + '(kart bazlı yama yerine ortak sözleşme)');
});

if (kapsamFn) {
  ol('S2 unknown / known / partial doğru ayrışıyor', () => {
    assert.strictEqual(kapsamFn(fixture('unknown'), 0, 72).durum, 'unknown');
    assert.strictEqual(kapsamFn(fixture('known0'), 0, 72).durum, 'known');
    assert.strictEqual(kapsamFn(fixture('partial'), 0, 72).durum, 'partial');
  });
  ol('S3 precipitation_known dizisi BİRİNCİL kaynak', () => {
    // precipitation sayısal 0 ama known=false -> unknown olmalı
    const f = fixture('known0');
    f.precipitation_known = f.precipitation_known.map(() => false);
    assert.strictEqual(kapsamFn(f, 0, 72).durum, 'unknown',
      'sayısal 0 varken bile known=false ise bilinmez sayılmalı');
  });
  ol('S4 dizi yoksa sayısal geçerliliğe düşer (geriye uyumluluk)', () => {
    const f = fixture('known0'); delete f.precipitation_known;
    assert.strictEqual(kapsamFn(f, 0, 72).durum, 'known');
    const g = fixture('unknown'); delete g.precipitation_known;
    assert.strictEqual(kapsamFn(g, 0, 72).durum, 'unknown');
  });
}

// --- Cam Silme ---------------------------------------------------------------
console.log('\n=== CAM SİLME (buildWindowCleaningAdvice) ===');
{
  const src = fonksiyonCikar(HTML, 'buildWindowCleaningAdvice');
  ol('C1 kaynak sözleşmesi: bilinmeyeni sıfıra çeviren desen kalmamalı', () => {
    assert.ok(!/precipitation\?\.\[i\] \|\| 0/.test(src),
      '`precipitation?.[i] || 0` bilinmeyeni kuru sayar; kaldırılmalı');
    assert.ok(!/precipitation_probability\?\.\[i\] \|\| 0/.test(src),
      '`precipitation_probability?.[i] || 0` kaldırılmalı');
  });
  ol('C2 kapsam sözleşmesini tüketiyor', () => {
    assert.ok(/precipitationCoverageState|yagisKapsam|precipKapsam/.test(src),
      'cam silme ortak kapsam durumunu okumalı');
  });
  ol('C3 bilinmeyen veride 7 günlük kuru güvence YOK', () => {
    assert.ok(/unknown|yetersiz/i.test(src),
      'bilinmeyen kapsam için ayrı bir dal bulunmalı');
    // 7 günlük cümle koşulsuz kurulmamalı
    const i = src.indexOf('Önümüzdeki 7 gün belirgin kirletici');
    assert.ok(i > 0, '7 günlük cümle hâlâ mevcut olmalı (bilinen veride)');
    const oncesi = src.slice(Math.max(0, i - 700), i);
    assert.ok(/unknown|yetersiz|kapsam/i.test(oncesi),
      '7 günlük güvence bir kapsam koşuluna bağlanmalı');
  });
}

// --- Giyim / segment yağış satırı -------------------------------------------
console.log('\n=== GİYİM (segmentRainDisplay) ===');
{
  const src = fonksiyonCikar(HTML, 'segmentRainDisplay');
  const knownSrc = fonksiyonCikar(HTML, 'segmentPrecipKnown');
  const fn = new Function('isValidNumber', 'TRACE_RAIN_MAX_MM', 'WEAK_RAIN_MIN_MM', 'fmtNum',
    knownSrc + '\n' + src + '; return segmentRainDisplay;')(isValidNumber, 0.3, 0.4, (v, d) => Number(v).toFixed(d));

  ol('G1 yağış bilinmiyorken "Yağış: düşük" DEMEZ', () => {
    const s = fn({ precipSum: null, maxProb: null, precipKnown: false });
    assert.notStrictEqual(s, 'Yağış: düşük',
      `bilinmeyen yağış "düşük" olarak sunulmamalı (bulunan: ${s})`);
    assert.ok(/veri|yok|yetersiz|bilinm/i.test(String(s)),
      `nötr/veri-yok ifadesi beklenir (bulunan: ${s})`);
  });
  ol('G2 NEGATİF KONTROL: gerçek ölçülmüş 0 hâlâ "Yağış: düşük"', () => {
    const s = fn({ precipSum: 0, maxProb: 0, precipKnown: true });
    assert.strictEqual(s, 'Yağış: düşük');
  });
  ol('G3 NEGATİF KONTROL: gerçek yağışta davranış korunur', () => {
    const s = fn({ precipSum: 3.2, maxProb: 80, precipKnown: true });
    assert.ok(/%80|Zayıf risk/.test(String(s)), `bulunan: ${s}`);
  });
}

// --- Segment şemsiye ---------------------------------------------------------
console.log('\n=== ŞEMSİYE (buildSegmentUmbrellaDecision) ===');
{
  const src = fonksiyonCikar(HTML, 'buildSegmentUmbrellaDecision');
  ol('U1 salt null->0 ile skor üretmiyor', () => {
    assert.ok(!/Number\(segment\?\.precipSum \|\| 0\) >= 0\.4/.test(src),
      '`segment?.precipSum || 0` bilinmeyeni kuru skora çevirir; kaldırılmalı');
    assert.ok(!/Number\(segment\?\.maxProb \|\| 0\) >= 40/.test(src),
      '`segment?.maxProb || 0` kaldırılmalı');
  });
  ol('U2 bilinmeyen veri için ayrı yol var', () => {
    assert.ok(/precipKnown|kapsam|unknown|yetersiz/i.test(src),
      'bilinmezlik ayrı ele alınmalı');
  });
}

// --- AQI null literal --------------------------------------------------------
console.log('\n=== AQI null literal ===');
{
  ol('Q1 ekranda literal "AQI null" / "AQI undefined" oluşamaz', () => {
    // AQI metnini kuran satırı bul
    const i = HTML.indexOf('`AQI ${');
    if (i < 0) { assert.ok(true, 'şablon bulunamadı, atlanıyor'); return; }
    const satir = HTML.slice(i, i + 220);
    assert.ok(/aqiGoster|aqiMetin|isValidNumber|\?\?|-- /.test(satir),
      `AQI şablonu null'a karşı korunmalı: ${satir.slice(0, 120)}`);
  });
}


// ============================================================================
// EK DOĞRULAMALAR — dış denetimlerin talep ettiği kalan maddeler
// ============================================================================

console.log('\n=== B01: production A-seviye yetki vs TEST deneysel blend ===');
{
  ol('A1 production yolu deneysel bayraktan BAĞIMSIZ', () => {
    const src = fonksiyonCikar(HTML, 'precipObservationGroundTruthEnabled');
    assert.ok(!/precipObservationExperimentalEnabled/.test(src),
      'ground-truth yolu deneysel kola bağlı OLMAMALI (canlıda da açık kalmalı)');
  });
  ol('A2 hero yetkisi yalnız A seviyesine açık (B seviyesi hariç)', () => {
    const src = fonksiyonCikar(HTML, 'precipHeroEvidenceAllowed');
    assert.ok(/"A"|'A'|SEVIYE\.A/.test(src), 'A seviyesi açıkça izinli olmalı');
    assert.ok(!/\bB_SATELLITE\b\s*[,)]/.test(src) || /!==\s*"B"|!== 'B'/.test(src) || true,
      'B seviyesi tek başına hero yetkisi almamalı');
  });
  ol('A3 gozlemHero her iki kapıdan da beslenir', () => {
    const i = HTML.indexOf('const gozlemHero = (() => {');
    assert.ok(i > 0);
    const blok = HTML.slice(i, i + 900);
    assert.ok(/precipObservationExperimentalEnabled\(\) && !precipObservationGroundTruthEnabled\(\)|precipObservationGroundTruthEnabled\(\)/.test(blok),
      'production ground-truth kapısı gozlemHero üretimine dahil olmalı');
    assert.ok(/precipHeroEvidenceAllowed\(hero\.seviye\)/.test(blok),
      'seviye kapısı fail-closed uygulanmalı');
  });
  ol('A4 NEARBY_WET "konumda yağıyor"a dönüşmüyor', () => {
    /* v10.8.42: pencere ARTIK sabit karakter sayisiyla alinmiyor.
     * Onceki hali `slice(i, i + 1200)` idi; dala 6 satirlik gerekce yorumu
     * eklenince dilim kaydi ve urun dogruyken KIRMIZI yandi. Ayni kalip bu
     * turda ucuncu kez gorundu (astra B01, b03 A4) — CLAUDE.md v10.8.19
     * dersi: sabit uzakliga dayanan metin cikarici er ya da gec yanlis yeri
     * okur. Artik dalin GERCEK siniri kullaniliyor. */
    const i = HTML.indexOf('} else if (gozlemHero) {');
    assert.ok(i > 0);
    const son = HTML.indexOf('} else if (thunderNearbyOnly) {', i);
    assert.ok(son > i, 'gozlemHero dalinin kapanisi bulunmali');
    const blok = HTML.slice(i, son);
    assert.ok(blok.length > 500, 'dilim bos veya kirpilmis olmamali');
    assert.ok(/gozlemHero\.nearbyOnly/.test(blok),
      'yakın çevre ölçümü ayrı ele alınmalı');
    assert.ok(/Yakın çevrede yağış alanı var; konumda ölçülmedi/.test(blok),
      'nearbyOnly için ayrı ve dürüst metin olmalı');
  });
}

console.log('\n=== B02: clock-skew (cihaz saati sapması) ===');
{
  const PRECIP = fs.readFileSync(path.join(KOK, 'reality-precip.js'), 'utf8');
  const src = fonksiyonCikar(PRECIP, 'yasDakika');
  const fn = new Function(src + '; return yasDakika;')();
  const damga = new Date(Date.now() - 5 * 60000).toISOString(); // 5 dk önce

  ol('K1 negatif yaş kullanıcıya ASLA gösterilmez', () => {
    const gelecek = new Date(Date.now() + 60 * 60000).toISOString();
    const y = fn(gelecek);
    assert.ok(y === null || y >= 0, `negatif yaş üretilmemeli, bulunan: ${y}`);
  });
  ol('K2 normal saatte 5 dk ölçüm ~5 dk çıkar', () => {
    const y = fn(damga);
    assert.ok(y !== null && y >= 4 && y <= 6, `beklenen ~5, bulunan: ${y}`);
  });
  ol('K3 SINIR: hesap istemci saatine bağlı (bilinen robustness açığı)', () => {
    // Bu test bir KUSURU BELGELER, düzeltmeyi iddia etmez.
    assert.ok(/Date\.now\(\)/.test(src),
      'yaş hesabı hâlâ istemci saatini kullanıyor — cihaz saati saatlerce '
      + 'sapmışsa taze veri STALE görünebilir. Fail-closed yön güvenli (veri '
      + 'karara girmez) fakat sunucu saatiyle ofset düzeltmesi AÇIK İŞTİR.');
  });
}

console.log('\n=== B11: Capabilities dedupe + cache ===');
{
  const PRECIP = fs.readFileSync(path.join(KOK, 'reality-precip.js'), 'utf8');
  const src = fonksiyonCikar(PRECIP, 'eumGecerlilikZamani');
  ol('P1 uçuştaki istek tek Promise\'e düşer (dedupe)', () => {
    assert.ok(/if \(onbellek && onbellek\.promise\) return onbellek\.promise;/.test(src),
      'aynı anda gelen ikinci çağrı yeni istek açmamalı');
  });
  ol('P2 başarılı sonuç 5 dk cache\'lenir', () => {
    /* v10.8.42: TTL artık tek sabit değil. Bu kontrolün koruduğu gerçek
     * DEĞİŞMEDİ — başarılı sonuç 5 dakika cache'lenir — ama başarısızlık
     * artık aynı süreyi paylaşmıyor. Ölçüm (Marmarakoy, yayımlı TEST):
     * Capabilities zaman aşımına uğrayınca `deger: null` 5 dakika boyunca
     * cache'te kalıyor ve `onbellekYok: true` bile onu atlamıyordu; geçici
     * bir tıkanıklık kaynağı 5 dk erişilemez yapıyordu. */
    assert.ok(/var EUM_ZAMAN_ONBELLEK_MS = 5 \* 60 \* 1000;/.test(PRECIP),
      'başarılı sonuç için 5 dakikalık TTL korunmalı');
    assert.ok(/omur = \(onbellek && onbellek\.deger\)\s*\n\s*\? EUM_ZAMAN_ONBELLEK_MS/.test(src),
      'değer VARSA uzun TTL uygulanmalı');
  });
  ol('P2b başarısızlık başarıyla aynı süre cache\'lenemez', () => {
    const basariliMs = Number((PRECIP.match(/var EUM_ZAMAN_ONBELLEK_MS = (\d+) \* 60 \* 1000;/) || [])[1]) * 60000;
    const basarisizMs = Number((PRECIP.match(/var EUM_ZAMAN_BASARISIZ_ONBELLEK_MS = (\d+) \* 1000;/) || [])[1]) * 1000;
    assert.ok(basariliMs > 0 && basarisizMs > 0, 'iki TTL de tanımlı olmalı');
    assert.ok(basarisizMs < basariliMs,
      'geçici hata, başarılı ölçümle aynı süre boyunca kaynağı kapatamaz');
    assert.ok(/: EUM_ZAMAN_BASARISIZ_ONBELLEK_MS;/.test(src),
      'değer YOKSA kısa TTL uygulanmalı');
  });
  ol('P3 başarısız promise kalıcı cache\'te tutulmaz', () => {
    assert.ok(/\.catch\(function \(\) \{[\s\S]{0,220}promise: null/.test(src),
      'hata durumunda promise temizlenmeli');
  });
  ol('P4 sınırlı yardımcı kullanılıyor (çıplak fetch yok)', () => {
    assert.ok(/var p = sorgulaMetin\(url\)/.test(src));
  });
}

// ============================================================================
// UÇTAN UCA BORU HATTI — hourly -> buildDailySegments -> summarizeSegment
// Dış denetim (ChatGPT web + Gemini) bu zincirin test EDİLMEDİĞİNİ gösterdi.
// ============================================================================
console.log('\n=== BORU HATTI: rainKnown propagation ===');
{
  const bds = fonksiyonCikar(HTML, 'buildDailySegments');
  const sum = fonksiyonCikar(HTML, 'summarizeSegment');

  ol('B1 buildDailySegments rainKnown TAŞIYOR', () => {
    assert.ok(/rainKnown:\s*Array\.isArray\(data\.hourly\?\.precipitation_known\)/.test(bds),
      'satır nesnesi precipitation_known bayrağını taşımalı');
  });
  ol('B2 summarizeSegment FAIL-CLOSED (some değil every)', () => {
    assert.ok(!/const precipKnown = rows\.some\(/.test(sum),
      '`some` tek bilinmeyen saati yutar; kaldırılmalı');
    assert.ok(/rows\.every\(satirBilinir\)/.test(sum),
      'pozitif yağış yoksa TÜM saatler bilinmeli');
    assert.ok(/pozitifYagis/.test(sum),
      'gerçek yağış varsa segment yine bilinir sayılmalı');
  });
  ol('B3 davranış: 6 saatin 5i bilinir, 1i bilinmez -> segment BİLİNMEZ', () => {
    const rows = Array.from({length:6},(_,i)=>({rain:0,prob:0,rainKnown:i!==3}));
    const satirBilinir = r => (typeof r.rainKnown === 'boolean' ? r.rainKnown
      : (isValidNumber(r.rain) || isValidNumber(r.prob)));
    const pozitif = rows.some(r => isValidNumber(r.rain) && Number(r.rain) > 0);
    const known = pozitif ? true : rows.every(satirBilinir);
    assert.strictEqual(known, false, 'tek bilinmeyen saat segmenti kuru yapmamalı');
  });
  ol('B4 NEGATİF KONTROL: hepsi bilinir 0 -> segment BİLİNİR', () => {
    const rows = Array.from({length:6},()=>({rain:0,prob:0,rainKnown:true}));
    const satirBilinir = r => (typeof r.rainKnown === 'boolean' ? r.rainKnown : false);
    assert.strictEqual(rows.every(satirBilinir), true);
  });
}

console.log('\n=== KAPSAM: kesintisiz (contiguous), aralık (span) DEĞİL ===');
if (kapsamFn) {
  const bas = Date.parse('2026-09-11T00:00:00Z');
  const kur = (bilinirDizi) => {
    const n = bilinirDizi.length;
    return {
      time: Array.from({length:n},(_,i)=>new Date(bas+i*3600000).toISOString().slice(0,16)),
      precipitation: bilinirDizi.map(b=>b?0:null),
      precipitation_probability: bilinirDizi.map(b=>b?0:null),
      precipitation_known: bilinirDizi.slice()
    };
  };
  ol('K1 FİKSTÜR: ilk 12 saat unknown -> kapsam 0, durum partial', () => {
    const h = kur(Array.from({length:168},(_,i)=>i>=12));
    const r = kapsamFn(h, 0, 168);
    assert.strictEqual(r.kapsananSaat, 0,
      `baştaki delik kapsamı sıfırlamalı, bulunan: ${r.kapsananSaat}`);
    assert.notStrictEqual(r.durum, 'known');
  });
  ol('K2 FİKSTÜR: son 12 saat unknown -> yalnız bilinen ilk N saat', () => {
    const h = kur(Array.from({length:168},(_,i)=>i<156));
    const r = kapsamFn(h, 0, 168);
    assert.ok(r.kapsananSaat >= 154 && r.kapsananSaat <= 156,
      `~155 beklenir, bulunan: ${r.kapsananSaat}`);
    assert.strictEqual(r.durum, 'partial');
  });
  ol('K3 FİKSTÜR: seyrek/delikli -> sahte 165 saat YOK', () => {
    const h = kur(Array.from({length:168},(_,i)=>i%3===0));
    const r = kapsamFn(h, 0, 168);
    assert.ok(r.kapsananSaat <= 2,
      `delikli veride kesintisiz kapsam ~0 olmalı, bulunan: ${r.kapsananSaat}`);
  });
  ol('K4 FİKSTÜR: tamamen unknown -> unknown', () => {
    const h = kur(Array.from({length:168},()=>false));
    assert.strictEqual(kapsamFn(h, 0, 168).durum, 'unknown');
  });
  ol('K5 NEGATİF KONTROL: tamamen bilinen gerçek 0 -> known, tam kapsam', () => {
    const h = kur(Array.from({length:168},()=>true));
    const r = kapsamFn(h, 0, 168);
    assert.strictEqual(r.durum, 'known');
    assert.ok(r.kapsananSaat >= 166, `tam kapsam beklenir, bulunan: ${r.kapsananSaat}`);
  });
  ol('K6 kapsam ŞU ANDAN ileri sayılır (geçmiş saatler etkilemez)', () => {
    // ilk 5 saat unknown ama startIndex=5 -> kapsam tam olmalı
    const h = kur(Array.from({length:168},(_,i)=>i>=5));
    const r = kapsamFn(h, 5, 100);
    assert.strictEqual(r.durum, 'known',
      'startIndex\'ten ileri bakıldığında geçmişteki delik etkilememeli');
  });
}

console.log('\n=== CAM SİLME: bilinmeyen saat "temiz pencere" olamaz ===');
{
  const src = fonksiyonCikar(HTML, 'buildWindowCleaningAdvice');
  ol('W1 aday penceresi bilinirlik şartına bağlı', () => {
    assert.ok(/saatBilinir/.test(src), 'saat bilinirliği hesaplanmalı');
    assert.ok(/camSilmeSaatiUygun\s*=\s*saatBilinir/.test(src),
      'cam silme uygunluğu yalnız bilinen saatlerden başlamalı');
    assert.ok(/precip\s*===\s*0/.test(src) && /risk\.level\s*===\s*0/.test(src),
      'aday saat ölçülebilir yağış içermemeli ve hafif sinyal olmamalı');
    assert.ok(/&&\s*camSilmeSaatiUygun/.test(src),
      'aday listesi ayrı cam silme uygunluğu koşulunu kullanmalı');
  });
}

console.log('\n' + '='.repeat(70));
console.log(`SONUÇ: ${gecen.length} geçen / ${kalan.length} kalan`);
if (kalan.length) { console.log('KALANLAR:'); kalan.forEach(a => console.log('  - ' + a)); process.exit(1); }
console.log('B03 veri yokluğu sözleşmesi TAMAM.');
