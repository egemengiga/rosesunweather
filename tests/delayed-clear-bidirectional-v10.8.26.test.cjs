const assert = require('node:assert/strict');
const path = require('node:path');

const realityCloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));
const V2 = realityCloud.RealityCloudV2 || realityCloud;

function current(cloud, text = 'Güneşli / Az Bulutlu', rainy = false) {
  return {
    cloudCover: cloud,
    forecastCloudCover: cloud,
    condition: { icon: rainy ? 'bi-cloud-rain' : 'bi-cloud-sun', text, rainy }
  };
}

function baseMask(overrides = {}) {
  return {
    kind: 'cloud-mask',
    usableForCloud: true,
    fresh: true,
    observedCloud: 0,
    localCloudPct: 0,
    cloudPct: 0,
    centerCloud: false,
    transition: false,
    observationPeriod: 'night',
    satelliteWeight: 0.50,
    directSun: false,
    bestMatchCloud: 70,
    modelFallbackCloud: 70,
    ageMinutes: 18,
    satelliteName: 'Meteosat-0° (FES)',
    spatialRadiusKm: 3,
    viewQuality: 1.0,
    ...overrides
  };
}

console.log('Testing v10.8.26 bidirectional delayed-clear guard...');

// ── 1. SABİT VE SÖZLEŞME DENETİMİ ──────────────────────────────────────────
{
  assert.equal(V2.FES_PUBLICATION_LAG_MINUTES, 20, 'FES publication lag must be 20 minutes');
  assert.equal(V2.DELAYED_CLEAR_MASK_MIN_AGE_MINUTES, 20, 'Delayed-clear min age must match FES lag (20 min)');
  assert.equal(V2.DELAYED_CLEAR_MASK_MAX_WEIGHT, 0.30, 'Delayed-clear max weight must be 0.30');
}

// ── 2. VAKA 1: BULUT GİRİŞİ / KAPANMA (25.08.2026 Bandırma Örnekli) ─────────
// Gündüz, valid-time 07:45 maskesi 0%, saat 08:06 (21 dk). Model bulut geliyor diyor (39%).
// Gecikmiş açık maske ekranı Açık (%7) yapmamalı, Parçalı Bulutlu tabanı (%26) korunmalı.
{
  const out = V2.applyObservationToCurrent(
    current(14),
    baseMask({
      observationPeriod: 'day',
      directSun: true,
      bestMatchCloud: 39,
      modelFallbackCloud: 30,
      ageMinutes: 21,
      cloudPct: 1
    }),
    true
  );
  assert.equal(out.cloudCover, 26, 'Kapanma vakasında 26% tabanı korunmalı');
  assert.equal(out.condition.text, 'Güneşli / Parçalı Bulutlu');
  assert.equal(out.currentCloudObservation.conflictArbitrated, true);
  assert.equal(out.currentCloudObservation.conflictQuarantined, false);
}

// ── 3. VAKA 2A: BULUT DAĞILMASI / AÇILMA — TAZE MASKE (19.09.2026 Bandırma) ─
// Gece 20:32 TR. Gökyüzü fiilen açık (ay+yıldızlar net). EUMETSAT CLM açık (0%).
// Model %70 Çok Bulutlu diyor. Maske yaşı 18.4 dk (FES yayın gecikmesi 20 dk altında = TAZE).
// Taze açık maske delayed-clear damgası YEMEZ; sonuç Çok Bulutlu (%70) kalamaz!
{
  const out = V2.applyObservationToCurrent(
    current(70, 'Çok Bulutlu'),
    baseMask({
      ageMinutes: 18.4,
      observedCloud: 0,
      cloudPct: 1,
      bestMatchCloud: 70,
      modelFallbackCloud: 70,
      viewQuality: 1.0
    }),
    false
  );
  assert.notEqual(out.cloudCover, 70, 'Taze açık maske varken model %70 dayatılamaz');
  assert.notEqual(out.condition.text, 'Çok Bulutlu', 'Taze açık maske varken hero Çok Bulutlu kalamaz');
  assert.equal(out.currentCloudObservation.conflictQuarantined, undefined, 'Taze maske karantinaya alınamaz');
}

// ── 4. VAKA 2B: BULUT DAĞILMASI / AÇILMA — GECİKMİŞ MASKE (22 dk) ──────────
// Yerel piksel açık (0%) ancak geniş sahne açık teyitli değil (cloudPct: 40 > 12).
// viewQuality = 1.0 (Bandırma) iken uydu tamamen susturulamaz (weight=0 olamaz).
// DELAYED_CLEAR_MASK_MAX_WEIGHT (0.30) kısıtlı ağırlığı ve uzamsal bağlam uygulanır;
// modelFallbackCloud (70) ile blend edilir: 0*0.3 + 70*0.7 = 49 -> Parçalı Bulutlu.
{
  const out = V2.applyObservationToCurrent(
    current(70, 'Çok Bulutlu'),
    baseMask({
      ageMinutes: 22,
      observedCloud: 0,
      cloudPct: 40,
      bestMatchCloud: 70,
      modelFallbackCloud: 70,
      viewQuality: 1.0
    }),
    false
  );
  assert.ok(out.cloudCover <= 50, `Gecikmiş açık arbitrajında bulut cover <= 50 olmalı, alınan: ${out.cloudCover}`);
  assert.notEqual(out.condition.text, 'Çok Bulutlu', 'Hero Çok Bulutlu kalamaz');
  assert.equal(out.condition.text, 'Parçalı Bulutlu');
  assert.equal(out.currentCloudObservation.conflictArbitrated, true);
  assert.equal(out.currentCloudObservation.conflictQuarantined, false);
  assert.equal(out.currentCloudObservation.conflictArbitrationMode, 'delayed-clear-limited-weight');
  assert.equal(out.currentCloudObservation.satelliteWeight, 0.30, 'Uydu ağırlığı 0 değil en fazla 0.30 olmalı');
}

// ── 4.1 VAKA 2C: MODEL SALINIMI DAYANIKLILIĞI (Bandırma 20:18 vs 20:35) ────
// Saha vakası: 19.09.2026 Bandırma'da gökyüzü açık.
// 20:18'de Model %70 (Çok Bulutlu), 20:35'te Model %22 (Açık).
// Her iki anda da hem yerel piksel (2%) hem geniş sahne (2%) AÇIK ve alçak bulut yok.
// Model salınımından bağımsız olarak iki durumda da sonuç "Açık" kalmalıdır!
{
  // 20:18 — Model %70 iken
  const out2018 = V2.applyObservationToCurrent(
    current(70, 'Çok Bulutlu'),
    baseMask({
      ageMinutes: 22,
      observedCloud: 2,
      localCloudPct: 2,
      cloudPct: 2,
      bestMatchCloud: 70,
      modelFallbackCloud: 70,
      viewQuality: 1.0
    }),
    false
  );
  assert.ok(out2018.cloudCover <= 12, `20:18 model 70 iken bulut <= 12 olmalı, alınan: ${out2018.cloudCover}`);
  assert.equal(out2018.condition.text, 'Açık', '20:18 model 70 iken sonuç Açık olmalı');

  // 20:35 — Model %22 iken
  const out2035 = V2.applyObservationToCurrent(
    current(22, 'Açık'),
    baseMask({
      ageMinutes: 22,
      observedCloud: 2,
      localCloudPct: 2,
      cloudPct: 2,
      bestMatchCloud: 22,
      modelFallbackCloud: 22,
      viewQuality: 1.0
    }),
    false
  );
  assert.ok(out2035.cloudCover <= 12, `20:35 model 22 iken bulut <= 12 olmalı, alınan: ${out2035.cloudCover}`);
  assert.equal(out2035.condition.text, 'Açık', '20:35 model 22 iken sonuç Açık olmalı');
}

// ── 5. VAKA 3: NEGATİF KONTROL — KUTUP/LİMB (Reykjavik viewQuality=0.37) ────
// Kutup/limb sınırında görüş kalitesi düşüktür (< 0.50).
// Model %83 Çok Bulutlu derken limbdeki gecikmiş açık maske karantinaya alınmalı ve model korunmalıdır.
{
  const out = V2.applyObservationToCurrent(
    current(54, 'Çok Bulutlu'),
    baseMask({
      observationPeriod: 'night',
      satelliteWeight: 1,
      bestMatchCloud: 99,
      modelFallbackCloud: 83,
      ageMinutes: 21,
      viewQuality: 0.37
    }),
    false
  );
  assert.equal(out.cloudCover, 83, 'Limb vakasında model fallback korunmalı');
  assert.equal(out.condition.text, 'Çok Bulutlu');
  assert.equal(out.currentCloudObservation.conflictQuarantined, true);
  assert.equal(out.currentCloudObservation.satelliteWeight, 0);
}

// ── 6. VAKA 4: DONMUŞ KARE (FROZEN/STALE FRAME) KONTROLÜ ───────────────────
// Yaş 15 dk olsa dahi (FES lag altı), açıkça frozenFrame: true bayrağı varsa
// donmuş açık kare koruması tetiklenmelidir.
{
  const diag = V2.cloudMaskConflictDiagnostics(
    baseMask({
      ageMinutes: 15,
      frozenFrame: true,
      observedCloud: 0,
      modelFallbackCloud: 60
    }),
    60,
    false
  );
  assert.equal(diag.severe, true, 'frozenFrame: true iken severe çelişki tetiklenmeli');
  assert.equal(diag.reason, 'delayed-clear-mask-vs-cloudier-model-context');
}

// ── 7. VAKA 5: ÇOK DİLLİ AÇIKLAMA (TR / EN / DE) METİN DENETİMİ ────────────
{
  const out = V2.applyObservationToCurrent(
    current(70, 'Çok Bulutlu'),
    baseMask({
      ageMinutes: 25,
      observedCloud: 0,
      cloudPct: 1,
      bestMatchCloud: 70,
      modelFallbackCloud: 70,
      viewQuality: 1.0
    }),
    false
  );
  const meta = out.currentCloudObservation;
  const tr = V2.formatCloudCalibrationReason(meta, 'tr');
  const en = V2.formatCloudCalibrationReason(meta, 'en');
  const de = V2.formatCloudCalibrationReason(meta, 'de');

  assert.match(tr, /gecikmiş/i);
  assert.match(tr, /kısıtlı ağırlık/i);
  assert.match(en, /delayed/i);
  assert.match(en, /capped/i);
  assert.match(de, /verzögert/i);
  assert.match(de, /gedeckelt/i);
}

console.log('v10.8.26 bidirectional delayed-clear guard test: ALL PASS ✅');
