/* v10.7.78 — GECE TEYİTSİZ ALÇAK BULUT KORUMASI & GÜNDÜZ/GECE AYRIMI
 *
 * FİZİK:
 * Gündüz güneş varken (directSun: true), uydu görünür ışık (VIS) kanalıyla
 * alçak tabaka bulutlarını görür; doğrudan güneş varsa uydunun açıklık teyidi
 * güçlüdür ve uydunun "açık" sonucunu bastırmak için çift model mutabakatı aranır.
 *
 * Gece (directSun: false) uydu termal kızılötesi (IR) kanalı yüzeyle aynı
 * sıcaklıktaki alçak tabaka bulutuna kördür. ANCAK modeller de gece sınır
 * tabakası nemini abartarak tek başına "hayalet stratus / sis" üretebilir.
 * Çoklu Core modeli varken tek bir modelin teyitsiz alçak bulut tahmini
 * (lowCloudCorroborated: false), ne uydunun açıklığını ne de diğer modellerin
 * açıklık mutabakatını ezemez.
 *
 * TEYİT KONTRAKTI:
 * - En az 2 model belirgin alçak bulut derse (lowCloudVoters >= 2) -> TEYİTLİ, alçak bulut korunur.
 * - Uydu bağımsız olarak bulut görürse (observedCloud >= %20) -> TEYİTLİ, alçak bulut korunur.
 * - Yalnız tek bir model alçak bulut derse ve uydu açıksa -> TEYİTSİZ, çıpa ensemble seviyesinde kalır.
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

const BOLUNMUS_CORE = [core('ecmwf', 7, 0), core('gfs', 0, 0), core('icon', 43, 44)];
const IKI_MODEL_CORE = [core('ecmwf', 5, 0), core('gfs', 30, 28), core('icon', 35, 33)];

const gokyuzu = (total, low, text = 'Açık') => ({
  cloudCover: total, forecastCloudCover: total, cloudLow: low,
  condition: { icon: 'bi-sun', text, rainy: false }
});
const maske = extra => ({
  kind: 'cloud-mask', usableForCloud: true, fresh: true, ageMinutes: 8,
  satelliteWeight: 0.5, ...extra
});

/* 1) GECE TEYİTSİZ: Gece, uydu açık (%1), ECMWF %0, GFS %0, tek başına ZAYIF
 *    ICON sinyali. Teyit yokken tek model gökyüzünü bulutlandıramaz.
 *
 * v10.7.83 GÜNCELLEMESİ: bu vaka önce `ICON %44` kullanıyordu. O sözleşme
 * ÖLÇÜMLE geçersiz kaldı (2899 METAR): ICON tek başına ≥%35 iken gerçekten
 * bulut olma oranı %50-60, ECMWF/GFS tek başına ise %21-22. ICON Core 3'ün
 * en yüksek çözünürlüklü üyesidir; eşiği aşan tek başına sinyali artık
 * teyitli sayılır (`HIGH_RES_SOLO_LOW_CLOUD_MIN`). Saha kanıtı: Bandırma
 * 05.09.2026, ICON %46-48, gökyüzü gerçekten parçalı bulutlu.
 *
 * Testin KORUDUĞU çekirdek aynen duruyor: ZAYIF tek model sinyali (eşik altı)
 * gece de gündüz de gökyüzünü bulutlandıramaz. Değer eşiğin altına çekildi. */
const ZAYIF_TEK = BOLUNMUS_CORE.map(x =>
  String(x.key).toLowerCase() === 'icon' ? { ...x, cloud: 30, lowCloud: 30 } : x);
const geceTeyitsiz = cloud.applyObservationToCurrent(
  gokyuzu(13, 10),
  maske({ observedCloud: 1, directSun: false, bestMatchCloud: 30, bestMatchLowCloud: 30, coreModelClouds: ZAYIF_TEK }),
  false
);
const o1 = geceTeyitsiz.currentCloudObservation;
eq(o1.lowCloudCorroborated, false, 'gece ZAYIF tek model alcak bulut teyitsiz kalmali');
eq(o1.modelCloud, 13, 'gece teyitsiz durumda cipa ensemble degerinde (13) kalmali');
ok(geceTeyitsiz.cloudCover <= 15, `gece sonuc acik bandinda kalmali (bulunan: %${geceTeyitsiz.cloudCover})`);
ok(/Açık|Clear/.test(geceTeyitsiz.condition.text), `gece hero "Acik" olmali (bulunan: ${geceTeyitsiz.condition.text})`);

/* 2) GECE TEYİTLİ (İKİ MODEL): Gece uydu açık (%2) olsa bile iki Core modeli
 *    alçak bulut derse gerçek sis/stratus mutabakatı korunur. */
const geceIkiModel = cloud.applyObservationToCurrent(
  gokyuzu(20, 12),
  maske({ observedCloud: 2, directSun: false, coreModelClouds: IKI_MODEL_CORE, bestMatchCloud: 35, bestMatchLowCloud: 33 }),
  false
);
const o2 = geceIkiModel.currentCloudObservation;
eq(o2.lowCloudCorroborated, true, 'gece iki model mutabakati teyit sayilmali');
eq(o2.maxCoreLowCloud, 33, 'gece en guclu Core alcak bulut sinyali korunmali');
eq(o2.modelCloud, 33, 'gece cipa mutabakatli alcak buluta yukselmeli');
ok(geceIkiModel.cloudCover >= 26, `gece sonuc parcali bulutlu bandinda olmali (bulunan: %${geceIkiModel.cloudCover})`);
ok(!/Açık|Clear/.test(geceIkiModel.condition.text), 'gece hero "Acik" olamaz');

/* 3) GECE TEYİTLİ (UYDU BULUT GÖRÜYOR): Uydu bağımsız olarak bulut görürse
 *    tek modelin alçak bulutu doğrulanmış sayılır. */
const geceUyduTeyit = cloud.applyObservationToCurrent(
  gokyuzu(13, 10),
  maske({ observedCloud: 28, directSun: false, bestMatchCloud: 43, bestMatchLowCloud: 44, coreModelClouds: BOLUNMUS_CORE }),
  false
);
const o3 = geceUyduTeyit.currentCloudObservation;
eq(o3.lowCloudCorroborated, true, 'uydu bulut gorurse gece de teyit sayilmali');
eq(o3.modelCloud, 44, 'cipa cozulmus alcak buluta yukselmeli');
ok(geceUyduTeyit.cloudCover >= 26, 'sonuc parcali bulutlu olmali');

/* 4) GÜNDÜZ TEYİTSİZ: Gündüz de ZAYIF tek model açık gökyüzünü bozamaz.
 * (v10.7.83: eşik üstü ICON artık teyitlidir; bu vaka eşik ALTINI sınar.) */
const gunduzTeyitsiz = cloud.applyObservationToCurrent(
  gokyuzu(13, 10),
  maske({ observedCloud: 1, directSun: true, bestMatchCloud: 30, bestMatchLowCloud: 30, coreModelClouds: ZAYIF_TEK }),
  true
);
eq(gunduzTeyitsiz.currentCloudObservation.lowCloudCorroborated, false);
eq(gunduzTeyitsiz.currentCloudObservation.modelCloud, 13);
ok(/Açık|Clear/.test(gunduzTeyitsiz.condition.text));

/* 5) MODEL FALLBACK (Core modeli yok): Core dizisi bosken tekil Best Match
 *    alçak bulut sinyali kaybolmamalı (v10.7.70 marmarakoy mock uyumluluğu). */
const fallback = cloud.applyObservationToCurrent(
  gokyuzu(30, 25),
  maske({ observedCloud: 0, bestMatchCloud: 15, bestMatchLowCloud: 30, modelFallbackCloud: 25, ageMinutes: 3 }),
  false
);
ok(fallback.cloudCover >= 20, 'Core modelleri yokken Best Match fallback alcak bulutu silinmemeli');

/* 6) EVRENSELLİK: Kaynak kodda konum adı veya koordinat sabiti bulunamaz. */
const src = fs.readFileSync(path.resolve(__dirname, '..', 'reality-cloud.js'), 'utf8');
const bolge = src.slice(src.indexOf('v10.7.78 — GECE TEYİTSİZ ALÇAK BULUT KORUMASI'), src.indexOf('const positiveSunEvidence'));
ok(bolge.length > 0, 'kural bolgesi bulunmali');
assert.doesNotMatch(bolge, /Marmarakoy|Örnekli|Ornekli|Edirne|Kremmen|Tokyo|Londra/i,
  'evrensel kural bolgesinde konum adi gecemez');
n += 1;
assert.doesNotMatch(bolge, /-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/,
  'evrensel kural bolgesinde koordinat sabiti gecemez');
n += 1;

console.log(`Gece teyitsiz alcak bulut korumasi (v10.7.78): PASS (${n} assertion)`);
