/* v10.7.90 — OTOMATİK TAZELEME ESKİ NİYET NUMARASINI TAŞIMAMALI
 *
 * SAHA HATASI (maintainer, GPS açık, hiç hareket etmeden): ekranda
 * "Son güncelleme: 18:58 · yenilenemedi (konum değişti)" — ama konum
 * değişmemişti.
 *
 * Kök neden: `lastWeatherRenderSnapshot.locationMeta` ilk çekimden kalmadır ve
 * içinde o anki `intentGeneration` durur. Arka plan GPS yoklaması (kullanıcı
 * kıpırdamasa bile çalışır) `locationIntentGeneration` sayacını artırdıkça
 * saklanan numara eskir. Otomatik tazeleme onu aynen gönderince `getWeather`
 * ilk satırda `isLocationIntentCurrent` kontrolüne takılıp `return false`
 * ediyordu — veri HİÇ çekilmiyordu.
 *
 * Tarayıcıda üretilip kapatıldı:
 *   niyet taşınırsa  -> getWeather=false, sebep="istek eskimiş"
 *   taşınmazsa       -> yenileme=true, etiket ilerledi
 *
 * Otomatik tazeleme YENİ bir istektir; eski bir konum niyetinin devamı değil.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

// --- 1) Bağlam niyet numarasını AYIKLAMALI --------------------------------
{
  const fn = /function getCurrentWeatherRefreshContext\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'getCurrentWeatherRefreshContext bulunmalı');
  const govde = fn[0];

  ok(/intentGeneration:\s*_?\w+\s*,\s*\.\.\.\w+/.test(govde) ||
     /const \{\s*intentGeneration[^}]*\}\s*=\s*snapshot\.locationMeta/.test(govde),
    'locationMeta içinden intentGeneration ayıklanmalı');
  // Ayıklanan meta gönderilmeli, ham kopya DEĞİL.
  assert.doesNotMatch(govde, /locationMeta:\s*\{\s*\.\.\.\(snapshot\.locationMeta \|\| \{\}\)\s*\}/,
    'ham locationMeta kopyası gönderilmemeli — eski niyet numarasını taşır');
  n += 1;
}

// --- 2) getWeather'ın niyet kapısı DURMALI --------------------------------
// Kapının kendisi doğrudur: kullanıcı yeni konum seçtiğinde eski istek
// atılmalıdır. Yanlış olan, tazelemenin oraya eski numara göndermesiydi.
{
  ok(/if \(hasIntentGeneration && !isLocationIntentCurrent/.test(html),
    'getWeather niyet kapısı korunmalı — kaldırmak yarış korumasını yok eder');
  ok(/ghYenilemeSebebi = "istek eskimiş"/.test(html),
    'niyet kapısı tetiklenirse teşhis sebebi bırakmalı');
}

// --- 3) Diğer yarış korumaları YERİNDE kalmalı ----------------------------
// Niyet numarası taşınmıyor; korumayı bunlar sürdürür.
{
  ok(/const startedWeatherEpoch = weatherIntentEpoch;/.test(html),
    'epoch yakalama korunmalı');
  ok(/latestWeatherRequestId/.test(html), 'istek kimliği korunmalı');
  ok(/hasActiveWeatherRequestForCoord\(coordKey\)/.test(html),
    'koordinat kilidi korunmalı');
  n += 1;
}

// --- 4) Yanıltıcı etiket düzeltilmiş olmalı -------------------------------
// "konum değişti" yazıyordu ama konum değişmiyordu; eskiyen sayaçtı.
{
  assert.doesNotMatch(html, /ghYenilemeSebebi = "konum değişti"/,
    'yanıltıcı "konum değişti" etiketi kalmamalı — konum değişmiyor, sayaç eskiyor');
  n += 1;
}

console.log(`Tazeleme niyet numarası taşımaz (v10.7.90): PASS (${n} assertion)`);
