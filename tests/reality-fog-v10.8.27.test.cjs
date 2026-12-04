/**
 * v10.8.27 — SİS VE FİZİKSEL SINIR SÖZLEŞMESİ KAPISI
 * 
 * Kanıtlanan Bulgular:
 * 1. Negatif görüş mesafesi (-50 m) sensör arızası veya eksik veri kodudur.
 *    Eski kod -50 < 50 diyerek kuru havada dahi "Çok Yoğun Sis" üretiyordu.
 *    Artık gorusuMetreyeCevir n < 0 için null döner; kuru havada sis üretilmez.
 * 2. Çiy noktası açıklığı aciklikC negatif olamaz (bağıl nem %100'ü aşamaz,
 *    yoğuşma tabanı 0°C'dir).
 * 3. RealityCloud ve RealityCloudV2 global uyumluluk kilitleri.
 */

const assert = require('node:assert/strict');
const path = require('node:path');

const realityFog = require('../reality-fog.js');
const realityCloud = require('../reality-cloud.js');

console.log('Testing v10.8.27 fog and physics boundary contracts...');

// ── 1. NEGATİF GÖRÜŞ MESAFESİ SÖZLEŞMESİ ──────────────────────────────────
{
  // Kuru havada sensörden -50 metre arızalı veri geldiğinde:
  const out = realityFog.sisiCoz({
    gorus: -50,
    gorusBirim: 'm',
    sicaklik: 20,
    ciyNoktasi: 5
  });
  assert.equal(out.gorusMetre, null, 'Negatif görüş mesafesi gorusMetre olarak taşınamaz');
  assert.equal(out.sis, false, 'Kuru havada arızalı negatif görüş sis üretemez');
  assert.equal(out.sinif, 'YOK', 'Kuru havada sınıf YOK olmalıdır');
}

// ── 2. DOYMA VE AÇIKLIK TABANI SÖZLEŞMESİ (aciklikC >= 0) ───────────────────
{
  const out = realityFog.sisiCoz({
    gorus: 800,
    gorusBirim: 'm',
    sicaklik: 2,
    ciyNoktasi: 15 // Fizik ihlali: çiğ noktası sıcaklıktan yüksek
  });
  assert.ok(out.aciklikC >= 0, `aciklikC negatif olamaz, alınan: ${out.aciklikC}`);
  assert.equal(out.aciklikC, 0, 'Doymuş/aşırı doymuş havada açıklık 0 C olmalıdır');
}

// ── 3. NEGATİF KONTROL: GERÇEK SİS VERİSİ KORUNUR ──────────────────────────
{
  const out = realityFog.sisiCoz({
    gorus: 300,
    gorusBirim: 'm',
    sicaklik: 8,
    ciyNoktasi: 8
  });
  assert.equal(out.gecerli, true);
  assert.equal(out.sis, true);
  assert.equal(out.sinif, 'SIS');
  assert.equal(out.gorusMetre, 300);
  assert.equal(out.aciklikC, 0);
}

// ── 4. REALITY-CLOUD GLOBAL VE V2 UYUMLULUĞU ────────────────────────────────
{
  const V2 = realityCloud.RealityCloudV2 || realityCloud;
  assert.ok(V2, 'RealityCloudV2 bulunmalıdır');
  assert.equal(typeof V2.applyObservationToCurrent, 'function');
  assert.equal(V2.FES_PUBLICATION_LAG_MINUTES, 20);
}

console.log('v10.8.27 fog and physics boundary contracts: ALL PASS ✅');
