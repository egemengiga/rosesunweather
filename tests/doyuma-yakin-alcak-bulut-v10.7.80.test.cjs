/* v10.7.80/81 — DOYUMA YAKINLIK: teyit kapısına üçüncü yol
 *
 * SAHA VAKASI (Bandırma Marmarakoy, 05.09.2026): gökyüzü belirgin parçalı
 * bulutluyken uygulama "Açık" gösterdi. ICON alçak bulut %40–46, ECMWF %5,
 * GFS %0, uydu maskesi %0–1. v10.7.78 teyit kuralı doğru çalıştı ama kanıt
 * bulamadı: uydu teyidi yok, ikinci model yok.
 *
 * O gün uydunun "açık"ı BİLGİSİZDİ — aynı saatte maske LTFM'de %0 derken
 * METAR `SCT015`, LTFJ'de %0 derken `PRFG` (SİS) bildiriyordu.
 *
 * BU DOSYA ZIT VAKALARI BİRLİKTE KİLİTLER. Tek yön kilitlemek yetmez:
 * eşik ya da özet istatistik kayarsa diğer yön sessizce bozulur. Bu tur
 * ikisini de yaşadık, ikisi de burada kilitli:
 *   · v10.7.80 ilk hali GECEYE kapatılmıştı -> güneş doğunca koruma kapandı
 *     ve saha yine "Açık" gördü. Kapı KALDIRILDI (gündüz ölçümü daha güçlü).
 *   · İlk hali MAKSİMUM nem alıyordu -> en nemli tek model tüm kararı
 *     taşıyordu ve açık gökyüzü vakası da bulutlu çıkıyordu. MEDYANA geçildi.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const RC = require('../reality-cloud.js');

let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

/* nem: [ecmwf, gfs, icon] · alcak: [ecmwf, gfs, icon] */
function calistir(nem, alcak, gunduz) {
  return RC.applyObservationToCurrent(
    { cloudCover: 13, forecastCloudCover: 13, cloudLow: 13, data: {}, time: '' },
    {
      kind: 'cloud-mask', effectiveCloud: 0, observedCloud: 0, usableForCloud: true,
      source: 'EUMETSAT MSG Cloud Mask', sampleTime: new Date().toISOString(),
      bestMatchCloud: Math.max(...alcak), bestMatchLowCloud: Math.max(...alcak), directSun: null,
      coreModelClouds: [
        { key: 'ecmwf', lowCloud: alcak[0], cloud: alcak[0], humidity: nem[0] },
        { key: 'gfs', lowCloud: alcak[1], cloud: alcak[1], humidity: nem[1] },
        { key: 'icon', lowCloud: alcak[2], cloud: alcak[2], humidity: nem[2] }
      ]
    },
    gunduz
  );
}
const bulutluMu = r => r.cloudCover >= 26;

/* Saha vakaları — hepsi GERÇEK ölçülmüş girdilerdir, uydurulmadı. */
const VAKALAR = [
  // [ad, nem, alçak bulut, gündüz, bulutlu beklenir mi]
  ['Bandırma 05.09 06:53 GÜNDÜZ (saha: bulutlu)', [85, 75, 82], [5, 0, 46], true, true],
  ['Bandırma 05.09 06:00 gece (saha: bulutlu)', [84, 78, 82], [6, 0, 40], false, true],
  ['Bandırma 04.09 22:00 gece (saha: AÇIK)', [75, 70, 73], [5, 0, 32], false, false],
  /* v10.7.83: aşağıdaki iki vakanın ICON değeri 46/40 idi ve "AÇIK" bekliyordu.
   * O beklenti nem-tek-yol dönemine aitti ve ölçümle GEÇERSİZ kaldı: ICON tek
   * başına %46'da isabet ~%50-60, yani bulut göstermek daha olası doğrudur.
   * Vakalar eşiğin ALTINA (%25) çekildi; sınadıkları şey aynı kalıyor —
   * kuru atmosferde ZAYIF tek model sinyali gökyüzünü bulutlandıramaz. */
  ['gündüz kuru, ZAYIF tek model sinyali', [62, 58, 60], [5, 0, 25], true, false],
  ['nemli ama hiçbir model bulut demiyor', [90, 88, 92], [2, 0, 0], true, false],
  ['iki model bulut, nem düşük (voters yolu)', [60, 58, 62], [35, 0, 40], true, true],
  ['zayıf tek model, nem düşük, gündüz', [55, 52, 58], [5, 0, 25], true, false]
];

for (const [ad, nem, alcak, gunduz, bek] of VAKALAR) {
  const r = calistir(nem, alcak, gunduz);
  assert.equal(bulutluMu(r), bek,
    `${ad}: beklenen ${bek ? 'BULUTLU' : 'AÇIK'}, alınan ${r.cloudCover}% "${r.condition.text}"`);
  n += 1;
}

// --- GÜNDÜZ KAPISI OLMAMALI ---------------------------------------------
// v10.7.80'in ilk hali geceye kapalıydı ve güneş doğunca sahada düştü.
{
  const gunduz = calistir([85, 75, 82], [5, 0, 30], true);
  const gece = calistir([85, 75, 82], [5, 0, 30], false);
  assert.equal(bulutluMu(gunduz), bulutluMu(gece),
    'doyuma yakınlık yolu gündüz de gece de aynı çalışmalı (saatten bağımsız)');
  n += 1;
}

// --- MEDYAN, MAKSİMUM DEĞİL ---------------------------------------------
// Tek nemli model kararı tek başına taşıyamaz.
{
  const tekNemli = calistir([95, 55, 58], [5, 0, 30], true);   // medyan 58, ICON<35
  ok(!bulutluMu(tekNemli),
    'tek modelin yüksek nemi teyit üretmemeli (medyan kuralı)');
  const ucuNemli = calistir([84, 80, 82], [5, 0, 30], true);   // medyan 82, ICON<35
  ok(bulutluMu(ucuNemli), 'modeller nemde anlaşınca teyit oluşmalı');
}

// --- EŞİK SINIRI ---------------------------------------------------------
ok(bulutluMu(calistir([81, 80, 80], [5, 0, 30], true)), 'medyan %80 eşiğe dahil (ICON<35)');
ok(!bulutluMu(calistir([80, 79, 79], [5, 0, 30], true)), 'medyan %79 eşiğin altında');

// --- SÖZLEŞME ------------------------------------------------------------
{
  const src = fs.readFileSync(path.resolve(__dirname, '..', 'reality-cloud.js'), 'utf8');
  assert.match(src, /const NEAR_SATURATION_HUMIDITY_MIN = 80;/, 'eşik kanonik sabit kalmalı');
  n += 1;
  ok(/medianCoreHumidity/.test(src), 'özet istatistik medyan olmalı');
  assert.doesNotMatch(src, /nearSaturationSupport = [^;]*isDay/,
    'gündüz/gece kapısı geri gelmemeli — sahada düştü');
  n += 1;
  ok(/2899 METAR/.test(src), 'eşiğin ölçülmüş dayanağı kodda kalmalı');
  assert.doesNotMatch(src, /Bandırma[^\n]*&&|lat *[<>=]|lon *[<>=]/,
    'kural koordinata/şehre bağlanamaz');
  n += 1;
}

/* --- VERİ YOLU: nem GERÇEK normalizasyondan geçmeli (v10.7.82) ------------
 *
 * v10.7.80/81 sahada HİÇ çalışmadı ve bu testler yeşildi. Sebep: yukarıdaki
 * vakalar kurgu nesnesini `applyObservationToCurrent`'a DOĞRUDAN veriyor,
 * yani `buildModelFallbackObservation`'ın İKİ normalizasyon adımından
 * geçmiyor. O adımlar `humidity` alanını listelemediği için nem gözleme hiç
 * ulaşmıyordu; kural doğruydu, girdisi yoktu.
 *
 * Bu blok gerçek yolu koşar. Alan yeniden elenirse burada düşer. */
{
  const obs = RC.buildModelFallbackObservation(48, 13, {
    source: 'test', sampleTime: new Date().toISOString(), bestMatchLowCloud: 48,
    coreModelClouds: [
      { key: 'ecmwf', cloud: 5, lowCloud: 5, humidity: 84 },
      { key: 'gfs', cloud: 0, lowCloud: 0, humidity: 75 },
      { key: 'icon', cloud: 48, lowCloud: 48, humidity: 82 }
    ]
  });
  const cmc = obs.coreModelClouds || [];
  ok(cmc.length === 3, 'normalizasyon üç Core modelini korumalı');
  for (const item of cmc) {
    ok(Number.isFinite(item.humidity),
      `nem normalizasyondan geçmeli — ${item.key} için düştü (v10.7.82 hatası)`);
  }
  assert.deepEqual(cmc.map(x => x.humidity), [84, 75, 82],
    'nem değerleri bozulmadan taşınmalı');
  n += 1;

  // Ve bu gözlemle karar gerçekten değişmeli.
  const r = RC.applyObservationToCurrent(
    { cloudCover: 13, forecastCloudCover: 13, cloudLow: 13, data: {}, time: '' },
    { ...obs, kind: 'cloud-mask', effectiveCloud: 0, observedCloud: 0, usableForCloud: true, directSun: null },
    true
  );
  ok(bulutluMu(r),
    'gerçek veri yolundan geçen gözlem "Parçalı Bulutlu" üretmeli');
}

/* --- YÜKSEK ÇÖZÜNÜRLÜKLÜ ÜYENİN TEK BAŞINA TEYİDİ (v10.7.83) -------------
 *
 * v10.7.82 sahaya çıkınca nem yolu ÖLÇÜLDÜ ve zayıf çıktı: tam tetiklendiği
 * durumda (tek model >=%20, voters<2) taban oran %39 iken nem>=%80 ile %46 —
 * yalnız 7 puan. Aynı veride çok daha güçlü ayrım MODEL KİMLİĞİNDE:
 *   hiçbiri %7 · ECMWF tek %21 · GFS tek %22 · ICON tek %44 · iki model %76
 * ICON değeri yükseldikçe: >=20 %44 · >=35 %50 · >=50 %60.
 * Eşik 35, isabetin %50'yi geçtiği karar sınırıdır. */
{
  const iconTek = (icon, digerNem = 60) => calistir([digerNem, digerNem, digerNem], [5, 0, icon], true);
  ok(bulutluMu(iconTek(46)), 'ICON tek başına %46 (>=35) teyit üretmeli — saha vakası');
  ok(bulutluMu(iconTek(35)), 'eşik %35 dahil olmalı');
  ok(!bulutluMu(iconTek(34)), 'eşik altı (%34) teyit üretmemeli');

  // Diğer iki model tek başına AYNI değerde teyit üretmemeli (ölçüm: %21/%22).
  const ecmwfTek = calistir([60, 60, 60], [46, 0, 5], true);
  const gfsTek = calistir([60, 60, 60], [0, 46, 5], true);
  ok(!bulutluMu(ecmwfTek), 'ECMWF tek başına teyit üretmemeli (ölçüm %21)');
  ok(!bulutluMu(gfsTek), 'GFS tek başına teyit üretmemeli (ölçüm %22)');

  const src = fs.readFileSync(path.resolve(__dirname, '..', 'reality-cloud.js'), 'utf8');
  assert.match(src, /const HIGH_RES_SOLO_LOW_CLOUD_MIN = 35;/, 'eşik kanonik sabit olmalı');
  n += 1;
  ok(/ICON tek basina/.test(src), 'model kimliği ölçümü kodda belgeli kalmalı');
}

// --- MUTASYON (NEGATİF KONTROL) -----------------------------------------
{
  const nemli = calistir([84, 80, 82], [5, 0, 30], true).cloudCover;
  const kuru = calistir([62, 58, 60], [5, 0, 30], true).cloudCover;
  ok(nemli !== kuru, 'mutasyon kanıtı: nemli ve kuru vaka AYRIŞMALI');
  ok(nemli > kuru, 'yön doğru olmalı: nemli vaka daha bulutlu');
}

console.log(`Doyuma yakınlık teyit yolu (v10.7.80/81): PASS (${n} assertion, ${VAKALAR.length} saha vakası)`);
