/* v10.7.75 — TEYİTLİ MAKSİMUM ALÇAK BULUT ÇIPASI
 *
 * SAHA VAKASI (Bandırma, 04.09.2026 — kullanıcı gözüyle doğrulandı):
 *   ECMWF  %7  (low %0)
 *   GFS    %0  (low %0)
 *   ICON   %43 (low %44)   <-- yer gözlemi 4/8 okta ile ICON'u dogruluyor
 *   ensemble ortalamasi -> %13, hero "Acik", UV 3
 *
 * FIZIK: alcak tabaka bulutu kaba kuresel modellerin sinir tabakasi
 * cozunurlugunun altinda kalir. Boyle bir modelin "%0"i "bulut yok" degil
 * "goremedim" demektir. Ortalama almak DOGRU BILGIYI SILER.
 *
 * FAKAT tek modelin gurultusu de gokyuzunu bulutlandiramaz: maksimuma gecis
 * TEYIT sartina baglidir (uydu >= %20 VEYA >= 2 model belirgin alcak bulut).
 *
 * Bu dosyada sehir adi/koordinat YOKTUR; senaryolar fiziksel durumla anilir.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cloud = require('../reality-cloud.js');

let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n += 1; };
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const core = (key, cloudPct, lowCloud) =>
  ({ key, label: key.toUpperCase(), cloud: cloudPct, lowCloud, displayBand: null, weight: 1 });

// Kaba modeller alcak tabakayi goremiyor, yuksek cozunurluklu model goruyor.
const BOLUNMUS_CORE = [core('ecmwf', 7, 0), core('gfs', 0, 0), core('icon', 43, 44)];

const gokyuzu = (total, low, text = 'Açık') => ({
  cloudCover: total, forecastCloudCover: total, cloudLow: low,
  condition: { icon: 'bi-sun', text, rainy: false }
});
const maske = extra => ({
  kind: 'cloud-mask', usableForCloud: true, fresh: true, ageMinutes: 8,
  satelliteWeight: 0.5, ...extra
});

/* 1) TEYİTLİ: uydu bagimsiz olarak >= %20 bulut goruyor.
 *    Cipa ensemble %10'a degil, cozulmus alcak buluta (%44) yukselir. */
for (const [ad, observed] of [['uydu %32', 32], ['uydu %23', 23]]) {
  const r = cloud.applyObservationToCurrent(
    gokyuzu(13, 10),
    maske({ observedCloud: observed, directSun: false, bestMatchCloud: 43, bestMatchLowCloud: 44, coreModelClouds: BOLUNMUS_CORE }),
    true
  );
  const o = r.currentCloudObservation;
  eq(o.lowCloudCorroborated, true, `${ad}: bagimsiz uydu teyidi taninmali`);
  eq(o.maxCoreLowCloud, 44, `${ad}: en guclu Core alcak bulut sinyali korunmali`);
  eq(o.modelCloud, 44, `${ad}: cipa cozulmus alcak buluta yukselmeli`);
  ok(r.cloudCover >= 26, `${ad}: sonuc parcali bulutlu bandinda olmali (bulunan %${r.cloudCover})`);
  ok(!/Açık|Clear/.test(r.condition.text), `${ad}: hero "Acik" olamaz (bulunan: ${r.condition.text})`);
}

/* 2) TEYİTSİZ: uydu da acik, tek ZAYIF model alcak bulut diyor -> DEGISMEZ.
 *
 * v10.7.83 GUNCELLEMESI: bu vaka once `icon: 44` kullaniyordu ve "tek model
 * asla teyit uretmez" diyordu. O sozlesme OLCUMLE GECERSIZ kaldi (2899 METAR):
 *   ICON tek basina >=%20 -> gercekten bulut %44 · >=%35 -> %50 · >=%50 -> %60
 *   ECMWF tek basina %21 · GFS tek basina %22 · hicbiri %7
 * ICON, Core 3'un en yuksek cozunurluklu uyesidir ve sinir tabakasi bulutunu
 * cozebilen tek uyedir; tek basina %35'i asan sinyali artik teyitli sayilir
 * (bkz. HIGH_RES_SOLO_LOW_CLOUD_MIN). Bu, saha vakasinin (Bandirma 05.09,
 * ICON %46-48, gokyuzu gercekten bulutlu) kok cozumudur.
 *
 * Testin KORUDUGU sey aynen duruyor ve asagida ayrica kilitleniyor:
 * ZAYIF tek model sinyali (esik alti) gokyuzunu bulutlandiramaz. */
const ZAYIF_TEK_CORE = [core('ecmwf', 7, 0), core('gfs', 0, 0), core('icon', 30, 30)];
const teyitsiz = cloud.applyObservationToCurrent(
  gokyuzu(13, 10),
  maske({ observedCloud: 1, directSun: true, bestMatchCloud: 30, bestMatchLowCloud: 30, coreModelClouds: ZAYIF_TEK_CORE }),
  true
);
eq(teyitsiz.currentCloudObservation.lowCloudCorroborated, false, 'zayif tek model sinyali teyit uretmemeli');
eq(teyitsiz.currentCloudObservation.modelCloud, 13, 'teyitsiz durumda cipa ensemble degerinde kalmali');

/* 2b) ECMWF veya GFS tek basina, ESIGI ASSA BILE teyit uretmemeli.
 *     Kural modele ozgudur; olcum ikisini de ~%21-22'de birakiyor. */
for (const [ad, dizi] of [
  ['ECMWF tek', [core('ecmwf', 46, 46), core('gfs', 0, 0), core('icon', 5, 5)]],
  ['GFS tek', [core('ecmwf', 5, 5), core('gfs', 46, 46), core('icon', 0, 0)]]
]) {
  const r = cloud.applyObservationToCurrent(
    gokyuzu(13, 10),
    maske({ observedCloud: 1, directSun: true, bestMatchCloud: 46, bestMatchLowCloud: 46, coreModelClouds: dizi }),
    true
  );
  eq(r.currentCloudObservation.lowCloudCorroborated, false,
    `${ad} basina teyit uretmemeli (olcum: %21-22)`);
}

/* 3) İKİ MODEL TEYİDİ: uydu acik olsa bile iki Core modeli alcak bulut derse
 *    maksimum kullanilir (model ici capraz teyit). */
const ikiModel = cloud.applyObservationToCurrent(
  gokyuzu(20, 12),
  maske({ observedCloud: 2, directSun: true, coreModelClouds: [core('ecmwf', 5, 0), core('gfs', 30, 28), core('icon', 35, 33)] }),
  true
);
eq(ikiModel.currentCloudObservation.lowCloudCorroborated, true, 'iki model alcak bulut derse teyit sayilmali');
eq(ikiModel.currentCloudObservation.maxCoreLowCloud, 33);

/* 4) GERCEKTEN ACIK GOKYUZU: hicbir model alcak bulut gormuyor -> yukseltme YOK. */
const gercektenAcik = cloud.applyObservationToCurrent(
  gokyuzu(5, 2),
  maske({ observedCloud: 3, directSun: true, coreModelClouds: [core('ecmwf', 4, 0), core('gfs', 3, 1), core('icon', 6, 2)] }),
  true
);
eq(gercektenAcik.currentCloudObservation.lowCloudCorroborated, false);
ok(gercektenAcik.cloudCover <= 12, 'acik gokyuzunde bulut UYDURULMAMALI');

/* 5) confirmOnly KISA DEVRESI — olculmus regresyon.
 * Cipa yukseldiginde uydu ile ayni banda dusup delta <= 12 olabilir; eski
 * kodda bu `confirmOnly` tetikleyip ekrani HIC GUNCELLEMIYORDU (Bandirma
 * merkezde cipa 13->44 iken hero "Acik" KALIYORDU). */
const kisaDevre = cloud.applyObservationToCurrent(
  gokyuzu(13, 10),
  maske({ observedCloud: 32, directSun: false, coreModelClouds: BOLUNMUS_CORE }),
  true
);
eq(kisaDevre.currentCloudObservation.confirmOnly, false,
  'cipa yukseldiyse confirmOnly kisa devresi ekrani bayat birakamaz');
ok(kisaDevre.cloudCover >= 26, 'cipa yukseldiginde sonuc ekrana yansimali');

/* 6) SOZLESME: kural yalniz YUKARI yonludur, mevcut bulutu azaltamaz. */
const bulutlu = cloud.applyObservationToCurrent(
  gokyuzu(70, 65, 'Çok Bulutlu'),
  maske({ observedCloud: 80, directSun: true, coreModelClouds: [core('ecmwf', 70, 65), core('gfs', 68, 60), core('icon', 72, 66)] }),
  true
);
ok(bulutlu.cloudCover >= 65, 'kural mevcut bulutu AZALTMAMALI');

/* 7) EVRENSELLIK: kaynak kodda konum adi / koordinat sabiti olamaz. */
const src = fs.readFileSync(path.resolve(__dirname, '..', 'reality-cloud.js'), 'utf8');
const bolge = src.slice(src.indexOf('TEYİTLİ MAKSİMUM ALÇAK BULUT'), src.indexOf('const layerAwareBaseCloud'));
ok(bolge.length > 0, 'kural bolgesi bulunmali');
assert.doesNotMatch(bolge, /Marmarakoy|Örnekli|Ornekli|Edirne|Kremmen|Tokyo|Londra/i,
  'evrensel kural bolgesinde konum adi gecemez');
n += 1;
// Koordinat CIFTI arar (ornek: 40.3521, 27.9727). Yorumlardaki tarihleri
// (04.09.2026) yanlislikla koordinat saymamak icin cift kalibi kullanilir.
assert.doesNotMatch(bolge, /-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/,
  'evrensel kural bolgesinde koordinat sabiti gecemez');
n += 1;

/* 8) WIRING: model bazli alcak bulut zincir boyunca tasinmali. */
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
assert.match(html, /lowCloud: isValidNumber\(result\.data\?\.hourly\?\.cloud_cover_low\?\.\[result\.idx\]\)/,
  'index.html Core modelin kendi alcak bulutunu tasimali');
n += 1;
assert.match(src, /lowCloud: hasRealNumber\(item\.lowCloud\)/,
  'buildModelFallbackObservation lowCloud alanini korumali');
n += 1;

console.log(`Teyitli maksimum alcak bulut capasi (v10.7.75): PASS (${n} assertion)`);
