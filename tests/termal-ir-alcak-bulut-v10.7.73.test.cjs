/* v10.7.73 — TERMAL IR ALÇAK BULUT KÖRLÜĞÜ (EVRENSEL KURAL)
 *
 * SAHA BULGUSU: şafak saatlerinde gökyüzünde alçak tabaka bulutu (stratus /
 * deniz sisi, ~2.000 ft) varken uygulama "Açık" gösteriyordu.
 *
 * FİZİKSEL KÖK NEDEN (konuma bağlı DEĞİL):
 *  A) Jeosenkron uyduların termal IR bulut maskeleri, güneş sinyali yokken
 *     alçak tabaka bulutunun tepe sıcaklığını yüzey sıcaklığından ayıramaz;
 *     pikseli "açık" kodlar (observedCloud = %0).
 *  B) Kaba küresel modeller sınır tabakasını çözemeyip toplam bulutu sıfıra
 *     çekerken yüksek çözünürlüklü modeller alçak tabakayı doğru yakalar;
 *     toplam ortalama alçak bulut gerçeğini yutar.
 *
 * BU DOSYADA ŞEHİR ADI / KOORDİNAT YOKTUR. Senaryolar fiziksel durumla
 * adlandırılmıştır ve kural her konumda birebir aynı çalışmalıdır.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cloud = require('../reality-cloud.js');

let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n += 1; };

const skyCurrent = (total, low, text = 'Az Bulutlu') => ({
  cloudCover: total,
  forecastCloudCover: total,
  cloudLow: low,
  condition: { icon: 'bi-cloud-sun', text, rainy: false }
});

const irMask = extra => ({
  kind: 'cloud-mask',
  usableForCloud: true,
  fresh: true,
  ageMinutes: 6,
  observedCloud: 0,
  cloudPct: 0,
  localCloudPct: 0,
  ...extra
});

/* 1) ŞAFAK STRATUS — asıl saha vakası.
 * Kaba model toplamı %13'e çekmiş, yüksek çözünürlüklü model alçak tabakayı
 * %29 görüyor, uydu IR %0 diyor, doğrudan güneş kanıtı YOK.
 * Beklenen: "Açık" (%7) DEĞİL; alçak bulutu yansıtan >= %20. */
for (const isDay of [false, true]) {
  const safak = cloud.applyObservationToCurrent(
    skyCurrent(13, 29),
    irMask({ bestMatchLowCloud: 29, bestMatchCloud: 15, modelFallbackCloud: 18, directSun: null }),
    isDay
  );
  const etiket = isDay ? 'gunduz-gunessiz' : 'gece/safak';
  eq(safak.currentCloudObservation.layerAwareModelAnchorApplied, true,
    `${etiket}: alcak bulut toplami astiginda katman duyarli taban devreye girmeli`);
  eq(safak.currentCloudObservation.modelCloud, 29,
    `${etiket}: etkin model tabani max(toplam, alcak) olmali`);
  eq(safak.currentCloudObservation.satelliteWeight, 0,
    `${etiket}: gunes kaniti yokken IR maskesi asagi yonlu etki yapamaz`);
  eq(safak.currentCloudObservation.thermalIrLowCloudBlindness, true, `${etiket}: koruma isaretlenmeli`);
  eq(safak.cloudCover, 29, `${etiket}: alcak bulut silinmemeli`);
  assert.ok(safak.cloudCover >= 20, `${etiket}: sonuc >= %20 olmali`);
  n += 1;
  assert.ok(!/Açık|Clear/.test(safak.condition.text),
    `${etiket}: safak stratusunda gokyuzu "Acik" gosterilemez (bulunan: ${safak.condition.text})`);
  n += 1;
}

/* 1b) KANIT SİMETRİSİ — sahada ölçülmüş gerçek runtime vakası.
 *
 * Uyduyu SUSTURAN kanıt ile yerine KONULAN değer birbirini tutmalıdır.
 * Ölçülen hata: `bestMatchLowCloud = %28` yüzünden maske susturuluyor, ama
 * sonuç kaba modellerin düşürdüğü `%11` çıpasında kalıyor ve ekranda hâlâ
 * "Açık" yazıyordu. Ensemble alçak ortalaması (%6) da kör modellerle
 * kirlendiği için tek başına yetmiyor.
 *
 * AYRICA REGRESYON: `%11` ile uydu `%0` aynı bantta (clear) ve fark 11 <= 12
 * olduğu için `confirmOnly` kısa devresi devreye girip çıpayı geri çekiyordu.
 * Bu yüzden yükseltme, band/delta/confirmOnly hesabından ÖNCE yapılmalıdır. */
const kanitSimetrisi = cloud.applyObservationToCurrent(
  skyCurrent(11, 6, 'Açık'),
  irMask({ bestMatchLowCloud: 28, bestMatchCloud: 15, modelFallbackCloud: 14, directSun: null }),
  true
);
eq(kanitSimetrisi.currentCloudObservation.satelliteWeight, 0, 'maske susturulmali');
eq(kanitSimetrisi.currentCloudObservation.confirmOnly, false,
  'confirmOnly kisa devresi capayi geri cekmemeli');
eq(kanitSimetrisi.currentCloudObservation.modelCloud, 28,
  'capa, susturmayi tetikleyen en guclu model kanitina yukseltilmeli');
eq(kanitSimetrisi.cloudCover, 28, 'sonuc %11 kaba capada kalmamali');
assert.ok(!/Açık|Clear/.test(kanitSimetrisi.condition.text),
  `alcak bulut kaniti varken hero "Acik" olamaz (bulunan: ${kanitSimetrisi.condition.text})`);
n += 1;

/* 2) GERÇEKTEN AÇIK GÖKYÜZÜ — koruma bulut UYDURMAMALI.
 * Modeller de açık (toplam %5, alçak %0), uydu %0, güneş kanıtı yok.
 * Beklenen: koruma TETİKLENMEZ, sonuç açık kalır. */
const gercektenAcik = cloud.applyObservationToCurrent(
  skyCurrent(5, 0, 'Açık'),
  irMask({ bestMatchCloud: 4, bestMatchLowCloud: 0, modelFallbackCloud: 5, directSun: null }),
  true
);
eq(gercektenAcik.currentCloudObservation.thermalIrLowCloudBlindness, undefined,
  'modeller de acikken koruma tetiklenmemeli');
assert.ok(gercektenAcik.cloudCover <= 12, 'koruma yoktan bulut uretmemeli');
n += 1;

/* 3) DOĞRUDAN GÜNEŞ KANITI — maskenin "açık" iddiasını teyit eden tek kanıt.
 * Aynı bulutlu model bağlamı, ama directSun = true.
 * Beklenen: koruma devre dışı, uydu normal ağırlıkla karara girer. */
const gunesli = cloud.applyObservationToCurrent(
  skyCurrent(13, 29),
  irMask({ bestMatchLowCloud: 29, directSun: true }),
  true
);
eq(gunesli.currentCloudObservation.thermalIrLowCloudBlindness, undefined,
  'dogrudan gunes olcumu varken koruma uygulanmamali');
eq(gunesli.currentCloudObservation.satelliteWeight, 0.5,
  'gunes teyidi varken uydu normal agirligini korur');

/* 4) KATMAN DUYARLI TABAN NO-OP — tutarlı veride hiçbir şey değişmemeli.
 * low (%10) <= total (%60): max() etkisiz olmalı. */
const tutarliVeri = cloud.applyObservationToCurrent(
  skyCurrent(60, 10, 'Çok Bulutlu'),
  irMask({ observedCloud: 95, cloudPct: 95, localCloudPct: 95, directSun: true }),
  true
);
eq(tutarliVeri.currentCloudObservation.layerAwareModelAnchorApplied, false,
  'low <= total iken katman duyarli taban NO-OP olmali');
eq(tutarliVeri.currentCloudObservation.modelCloud, 60, 'tutarli veride model tabani degismemeli');

/* 5) ALÇAK BULUT VERİSİ YOKKEN fail-safe: cloudLow null ise eski davranış. */
const alcakVeriYok = cloud.applyObservationToCurrent(
  { cloudCover: 40, forecastCloudCover: 40, condition: { icon: 'bi-cloud', text: 'Parçalı Bulutlu', rainy: false } },
  irMask({ observedCloud: 95, cloudPct: 95, directSun: true }),
  true
);
eq(alcakVeriYok.currentCloudObservation.layerAwareModelAnchorApplied, false,
  'cloudLow yokken katman duyarli taban uygulanmamali');
eq(alcakVeriYok.currentCloudObservation.modelCloud, 40);

/* 6) EVRENSELLİK SÖZLEŞMESİ — kuralda konuma özel yama olamaz.
 * Kullanıcının kesin talimatı: "milyonlarca lokasyona özel iş yapamayız". */
const src = fs.readFileSync(path.resolve(__dirname, '..', 'reality-cloud.js'), 'utf8');
const guardBolgesi = src.slice(src.indexOf('UYDUDAN NEGATİF KANIT'), src.indexOf('const effectiveSatelliteWeight'));
assert.ok(guardBolgesi.length > 0, 'guard bolgesi bulunmali');
n += 1;
assert.doesNotMatch(guardBolgesi, /Marmarakoy|Bandırma|Bandirma|Kremmen|Erzurum|Edirne|Tokyo|Londra/i,
  'evrensel kural bolgesinde konum adi gecemez');
n += 1;
assert.doesNotMatch(guardBolgesi, /\b\d{2}\.\d{3,}\b/,
  'evrensel kural bolgesinde koordinat sabiti gecemez');
n += 1;
/* ALCAK BULUT DALI GUNDUZE KISITLANAMAZ.
 * Guard'da `isDay === true` gecebilir — mevcut GUNDUZ IKI KAYNAK korumasi
 * bunu mesru sekilde kullanir. Yasak olan sey, ALCAK BULUT dalinin da
 * gunduze bagli olmasidir; safak/gece korlugu asil vakadir. */
assert.match(guardBolgesi, /\(meaningfulLowCloud \|\| daytimeTwoSourceCloud\)/,
  'alcak bulut dali bagimsiz (gunduz kositundan ayri) bir tetikleyici olmali');
n += 1;
const alcakDal = guardBolgesi.slice(
  guardBolgesi.indexOf('const meaningfulLowCloud'),
  guardBolgesi.indexOf('const positiveSunEvidence')
);
assert.doesNotMatch(alcakDal, /isDay/,
  'alcak bulut kaniti isDay ile kositlanamaz (gece/safak korumasiz kalir)');
n += 1;

console.log(`Termal IR alcak bulut korumasi (evrensel): PASS (${n} assertion)`);
