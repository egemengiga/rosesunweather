/* v10.7.76 — BULUT ÇOĞUNLUK EMNİYET FRENİ: döngüsel UV vetosu kaldırıldı.
 *
 * ESKİ DAVRANIŞ (v10.5.62): `uv_index >= 4` ise fren VETO ediliyordu.
 *
 * ÖLÇÜLDÜ (04.09.2026, 8 küresel konum, 5 gün):
 *   · Veto tetiklenen 61 saatte AĞIRLIKLI ensemble bulut ortalaması %83
 *   · Bunların %80'inde bulut >= %70 — fren tam da gerektiği yerde kapanıyordu
 *   · uv / uv_index_clear_sky = 0.92 iken bulut %83: fiziksel olarak tutarsız
 *   · `uv_index` zaten AYNI Core 3 modellerinden türüyor -> döngüsellik
 *
 * YENİ: kaçış kapısı UV yerine frenin kendi konusu olan BULUTA bakar.
 * Sayı-çoğunluğu bulutlu derken ağırlıklı ensemble hâlâ mostly-cloudy
 * bandının altındaysa (< 51) gerçek uyuşmazlık vardır, fren uygulanmaz.
 *
 * Bu dosya frenin davranışını KALICI olarak kilitler; öncesinde hiçbir test
 * bu freni korumuyordu (ölçüldü: `grep -rl isSunStrongForEnsemble tests/` boş).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

// --- 1) DÖNGÜSEL UV VETOSU GERİ GELMEMELİ -----------------------------------
assert.doesNotMatch(html, /const isSunStrongForEnsemble\s*=/,
  'döngüsel UV vetosu (isSunStrongForEnsemble) geri getirilemez');
n += 1;

// Frenin karar satırı UV'ye DAYANMAMALI.
const frenSatiri = html.split('\n').find(l =>
  l.includes('cloudyModels.length >= decisionResults.length * 0.5'));
ok(Boolean(frenSatiri), 'bulut çoğunluk freni satırı bulunmalı');
assert.doesNotMatch(frenSatiri, /uv_index|isSunStrong/,
  'fren kararı UV türevi bir büyüklüğe bağlanamaz (döngüsellik)');
n += 1;

// --- 2) YENİ KAÇIŞ KAPISI: ağırlıklı ensemble bulutu ------------------------
assert.match(html, /const ensembleCloudNow = isValidNumber\(hourly\.cloud_cover\[i\]\)/,
  'kaçış kapısı ağırlıklı ensemble bulutunu okumalı');
n += 1;
assert.match(html, /const weightedEnsembleNotCloudy = ensembleCloudNow !== null && ensembleCloudNow < 51;/,
  'kaçış eşiği kanonik bant sınırı 51 olmalı (yeni eşik icat edilmez)');
n += 1;
assert.match(frenSatiri, /&& !weightedEnsembleNotCloudy\)/,
  'fren, yeni bulut tabanlı kaçış kapısını kullanmalı');
n += 1;

// --- 3) EŞİK KANONİK BANT SINIRIYLA TUTARLI --------------------------------
const cloud = require('../reality-cloud.js');
assert.equal(cloud.cloudBandKey(51), 'mostly-cloudy', '51 mostly-cloudy bandının başlangıcı olmalı');
n += 1;
assert.equal(cloud.cloudBandKey(50), 'partly-cloudy', '50 hâlâ partly-cloudy olmalı');
n += 1;

// --- 4) FRENİN DİĞER KORUMALARI BOZULMADI ----------------------------------
// Yağışlı hava fren tarafından ezilemez.
assert.match(frenSatiri, /!condition\.rainy/, 'yağış önceliği korunmalı');
n += 1;
// Zaten bulutlu olan metin tekrar ezilmemeli.
assert.match(frenSatiri, /!\["Çok Bulutlu", "Kapalı \/ Çok Bulutlu"\]\.includes\(condition\.text\)/,
  'zaten bulutlu sınıf yeniden ezilmemeli');
n += 1;
// Sayı-çoğunluğu şartı (>= yarısı) korunmalı.
assert.match(frenSatiri, /cloudyModels\.length >= decisionResults\.length \* 0\.5/,
  'çoğunluk şartı korunmalı');
n += 1;

// --- 5) SÖZLEŞME: ölçüm gerekçesi kodda belgeli kalmalı ---------------------
ok(html.includes('DÖNGÜSEL UV FRENİ KALDIRILDI'),
  'değişikliğin ölçülmüş gerekçesi kodda belgeli kalmalı');
ok(/uv_index_clear_sky = 0\.92|0\.92/.test(html.slice(html.indexOf('DÖNGÜSEL UV FRENİ KALDIRILDI'), html.indexOf('const ensembleCloudNow'))),
  'ölçüm sayıları yorumda korunmalı (gelecekte tekrar tartışılmasın)');

console.log(`Bulut çoğunluk emniyet freni — döngüsel UV vetosu kaldırıldı: PASS (${n} assertion)`);
