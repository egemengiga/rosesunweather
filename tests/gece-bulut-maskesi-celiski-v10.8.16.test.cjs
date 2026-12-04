/* v10.8.16 — GECE BULUT MASKESİ / MODEL UÇURUMU: AĞIRLIK KISITLAMASI
 *
 * SAHA VAKASI (maintainer, 17.09.2026 00:22 TSİ, Marmarakoy/Bandırma, CANLI v10.8.15):
 * Gökyüzü açıktı, uygulama "Kapalı / Çok Bulutlu" dedi.
 *   uydu %97 (Meteosat-0° FES, gece) -> sonuç %97, maske ağırlığı %100
 *   Core %10 · Best Match %30 · ECMWF/GFS/ICON %40/%30/%20 · hava kodu 1 (açık)
 *
 * KÖK NEDEN — ASİMETRİ: kod, maskenin "AÇIK" iddiasına zaten güvenmiyordu
 * (`weakClearAgainstCloudyModels` onu susturur). Ama maskenin "AŞIRI BULUTLU"
 * iddiasına gece %100 ağırlık veriyordu; "maske yanlışlıkla bulutlu diyor"
 * koruması `isDay === true && directSun` ile yalnız gündüze kilitliydi.
 * Aynı gece 04:03'te ölçüldü: maske bu kez %0 derken METAR LTBA `FEW040 SCT100`
 * (parçalı bulut) gösteriyordu — yani gece maskesi HER İKİ YÖNDE de yanılabiliyor.
 *
 * NEDEN SUSTURMA DEĞİL, KISITLAMA: ilk denemede uydu karantinaya alınıyordu
 * (ağırlık 0). Bağımsız yer gözlemi bunu ÇÜRÜTTÜ: Delhi VIDP 21:30Z METAR
 * `SCT035 FEW040CB BKN090 ... TEMPO TSRA` — gerçek fırtına bulutu varken
 * modeller %9 diyordu ve karantina bulutu %9'a düşürüyordu. Modeller aynı
 * fiziği paylaştığı için BİRLİKTE yanılabilir; çoklu model mutabakatı uyduyu
 * geçersiz kılmaya yetmez. Bu yüzden uydu susturulmaz, yalnız tek hakem
 * olmaktan çıkarılır (ağırlık en çok 0.30).
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const R = require(path.resolve(__dirname, '..', 'reality-cloud.js'));

let n = 0;
const ok = (kosul, mesaj) => { assert.ok(kosul, mesaj); n++; };
const esit = (a, b, mesaj) => { assert.deepEqual(a, b, mesaj); n++; };

const GECE = {
  kind: 'cloud-mask', usableForCloud: true,
  observedCloud: 97, bestMatchCloud: 30, bestMatchLowCloud: 10,
  bestMatchMidCloud: 15, bestMatchHighCloud: 12, modelFallbackCloud: 30,
  ageMinutes: 22, directSun: false,
  satelliteName: 'Meteosat-0° (FES)', radiusKm: 3, viewQuality: 1,
};

function uygula(gozlem, cipa, gunduz) {
  const s = R.applyObservationToCurrent(
    { cloudCover: cipa, condition: { text: '?', icon: 'bi-sun', rainy: false } },
    gozlem, gunduz);
  return { bulut: s.condition.cloudReality, meta: s.currentCloudObservation || {} };
}

/* 1) SAHA VAKASI — tek gece pikseli sınıfı tek başına değiştiremez */
const tani = R.cloudMaskConflictDiagnostics(GECE, 10, false);
esit(tani.nightMaskGulfDetected, true, 'gece uçurumu tespit edilmeli');
esit(tani.modelCeilingCloud, 30, 'model tavanı en yüksek kanaldır');
esit(tani.maskModelGulf, 67, 'uçurum 97-30 = 67');
esit(tani.severe, false, 'gece uçurumu KARANTINA sayılmamalı (severe=false)');

const vaka = uygula(GECE, 10, false);
esit(vaka.meta.satelliteWeight, 0.30, 'uydu ağırlığı 0.30 ile sınırlanmalı');
esit(vaka.meta.conflictQuarantined !== true, true, 'uydu SUSTURULMAMALI, yalnız kısıtlanmalı');
ok(vaka.bulut >= 26 && vaka.bulut <= 50,
  `sonuç parçalı bulutlu bandında olmalı, gelen: ${vaka.bulut}`);
ok(vaka.bulut < 88, 'sonuç artık kapalı/çok bulutlu sınıfına zorlanmamalı');
ok(vaka.bulut > 10, 'uydu hâlâ yukarı çekebilmeli — kanıt tamamen silinmez');

/* 2) DELHI — uydu haklıyken bulut SİLİNMEMELİ (METAR BKN090 + CB + TSRA) */
const DELHI = { ...GECE, observedCloud: 100, bestMatchCloud: 9, bestMatchLowCloud: 4,
  bestMatchMidCloud: 1, bestMatchHighCloud: 3, modelFallbackCloud: 9, ageMinutes: 12 };
const delhi = uygula(DELHI, 9, false);
ok(delhi.bulut >= 26,
  `gerçek fırtına bulutu varken sonuç açık sayılmamalı, gelen: ${delhi.bulut}`);
ok(delhi.bulut > 9 + 15,
  'karantina yaklaşımının sildiği bulut (%9) geri kazanılmalı');

/* 3) NAIROBI BKN021 — tek model kanalı varken uydu tam yetkili kalmalı */
const NAIROBI = { kind: 'cloud-mask', usableForCloud: true, observedCloud: 94,
  ageMinutes: 12, directSun: null, satelliteName: 'Meteosat-0° (FES)', viewQuality: 1 };
esit(R.cloudMaskConflictDiagnostics(NAIROBI, 10, false).nightMaskGulfDetected, false,
  'tek model kanalı varken kapı açılmamalı');
const nairobi = uygula(NAIROBI, 10, false);
esit(nairobi.meta.satelliteWeight, 1, 'Nairobi vakasında uydu ağırlığı korunmalı');
ok(nairobi.bulut >= 88, `uydu bulutu yukarı çekmeli, gelen: ${nairobi.bulut}`);

/* 4) NEGATİF — modeller de bulutluyken hiçbir şey değişmemeli */
const BULUTLU = { ...GECE, observedCloud: 95, bestMatchCloud: 85, bestMatchLowCloud: 80,
  bestMatchMidCloud: 70, bestMatchHighCloud: 60, modelFallbackCloud: 88 };
esit(R.cloudMaskConflictDiagnostics(BULUTLU, 82, false).nightMaskGulfDetected, false,
  'modeller de bulutluyken kapı açılmamalı');
ok(uygula(BULUTLU, 82, false).bulut >= 88, 'gerçek bulutlu gece korunmalı');

/* 5) NEGATİF — orta çelişki ve eşik sınırları */
const ORTA = { ...GECE, observedCloud: 92, bestMatchCloud: 50, bestMatchLowCloud: 45,
  bestMatchMidCloud: 40, bestMatchHighCloud: 35, modelFallbackCloud: 48 };
esit(R.cloudMaskConflictDiagnostics(ORTA, 40, false).nightMaskGulfDetected, false,
  'uçurum 42 (<55) ölçüm belirsizliğiyle açıklanabilir');
esit(R.cloudMaskConflictDiagnostics({ ...GECE, observedCloud: 89 }, 10, false).nightMaskGulfDetected,
  false, 'maske %89 gözlem eşiğinin altında');
// Bir kanal bile anlamlı bulut gösteriyorsa uydu söz sahibi kalır.
const TEK_YUKSEK = { ...GECE, bestMatchMidCloud: 60 };
esit(R.cloudMaskConflictDiagnostics(TEK_YUKSEK, 10, false).nightMaskGulfDetected, false,
  'bir kanal %60 ise (tavan > 40) kapı açılmamalı');

/* 6) NEGATİF — GÜNDÜZ davranışı hiç değişmemeli */
esit(R.cloudMaskConflictDiagnostics(GECE, 10, true).nightMaskGulfDetected, false,
  'gece kapısı gündüz çalışmamalı');
const gunduz = uygula(GECE, 10, true);
esit(gunduz.meta.satelliteWeight, R.DAY_CLOUD_MASK_WEIGHT,
  'gündüz ağırlığı DAY_CLOUD_MASK_WEIGHT olarak kalmalı');

/* 7) v10.7.50 gündüz karantinası bozulmamalı */
const GUNDUZ_KARANTINA = { ...GECE, observedCloud: 97, bestMatchCloud: 19, directSun: true,
  bestMatchLowCloud: 0, bestMatchMidCloud: 19, bestMatchHighCloud: 0, modelFallbackCloud: 19 };
const gk = R.cloudMaskConflictDiagnostics(GUNDUZ_KARANTINA, 3, true);
esit(gk.severe, true, 'v10.7.50 gündüz karantinası hâlâ çalışmalı');
esit(gk.reason, 'day-direct-sun-core-best-low-cloud-vs-mask-overcast', 'gündüz gerekçesi korunmalı');

/* 9) v10.8.17 doğrulaması — GECE TABAN AĞIRLIĞI SINIF DÜŞÜRMEMELİ.
 *
 * v10.8.17'nin ilk halinde gece tabanı gündüzle eşitlenip 0.50 yapılmıştı. Ölçümle
 * yakalandı: uyduyu DOĞRULAYACAK ikinci kanal yokken gökyüzü sınıfı iki kademe
 * düşüyordu (uydu %90, model %10, tek kanal → 1.00'da %90 "Kapalı", 0.75'te
 * %70 "Çok Bulutlu", 0.50'de %50 "Parçalı"). Nairobi vakasında (METAR BKN016 =
 * %75, uydu %94 HAKLI) sonuç %94'ten %52'ye iniyordu.
 *
 * Taban 0.75, AGY'nin 18 istasyonluk METAR kalibrasyonunda ölçülen gece
 * yanlış-pozitif oranıyla (%25 → maske "bulutlu" derken %75 doğru) hizalıdır.
 * Bu blok, tabanın bir daha sınıf düşürecek kadar aşağı çekilmemesini kilitler. */
{
  const tekKanalGece = { kind: 'cloud-mask', usableForCloud: true, observedCloud: 94,
    ageMinutes: 12, directSun: null, viewQuality: 1, satelliteWeight: 0.75 };
  const nairobi75 = uygula(tekKanalGece, 10, false);
  ok(nairobi75.bulut >= 51,
    `Nairobi tipi vakada sonuç "Çok Bulutlu" bandında kalmalı, gelen: ${nairobi75.bulut}`);
  ok(Math.abs(nairobi75.bulut - 75) <= 10,
    `sonuç METAR BKN016 (%75) çevresinde olmalı, gelen: ${nairobi75.bulut}`);

  // Sınıf düşürme kapısı: 0.50 taban bu vakayı "Parçalı" bandına indiriyordu.
  const dusukTaban = uygula({ ...tekKanalGece, observedCloud: 90, satelliteWeight: 0.50 }, 10, false);
  const yeterliTaban = uygula({ ...tekKanalGece, observedCloud: 90, satelliteWeight: 0.75 }, 10, false);
  ok(dusukTaban.bulut < 51 && yeterliTaban.bulut >= 51,
    'bu kontrol 0.50 tabanın sınıf düşürdüğünü, 0.75 tabanın düşürmediğini kanıtlar; ' +
    `ölçülen: 0.50→${dusukTaban.bulut}, 0.75→${yeterliTaban.bulut}`);
}

/* 8) Eşikler dışa aktarılmış olmalı (denetlenebilirlik) */
esit(R.NIGHT_MASK_CONFLICT_OBSERVED_MIN, 90, 'gözlem eşiği');
esit(R.NIGHT_MASK_CONFLICT_GULF_MIN, 55, 'uçurum eşiği');
esit(R.NIGHT_MASK_CONFLICT_MIN_SOURCES, 2, 'en az kanal sayısı');
esit(R.NIGHT_MASK_CONFLICT_CEILING_MAX, 40, 'model tavanı üst sınırı');
ok(R.NIGHT_MASK_GULF_MAX_WEIGHT > 0 && R.NIGHT_MASK_GULF_MAX_WEIGHT < 1,
  'kısıtlanan ağırlık sıfır olmamalı (susturma değil) ve tam yetki de vermemeli');

console.log(`v10.8.16 gece maske-model uçurumu / ağırlık kısıtlaması: PASS (${n} assertion)`);
