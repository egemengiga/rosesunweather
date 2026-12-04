/* v10.7.91 — BAYAT SLOT FAIL-OPEN'I KAPATILDI + ETİKET RENDER'A BAĞLANDI
 *
 * SAHA HATASI (maintainer, 06.09.2026 22:24, TEST v10.7.90, taze sekme):
 *   Tahmin saati : 04.09.2026 23:00   ← 2 gün bayat
 *   Son güncelleme: 22:24             ← taze
 *   Hero         : "Lokal Hafif Yağış" (o gün yağmurluydu)
 * Model kartı ise 3/3 sağlıklı model ve "yağışsız/bulutlu tarafa yakın"
 * diyordu — yani ekranda farklı zamanlardan parçalar vardı.
 *
 * İKİ AYRI KUSUR:
 *  1. `nearestHourlyIndex` -1 dönemiyordu. `bestIndex` 0 ile başlıyor, dizideki
 *     zamanların hiçbiri ayrıştırılamazsa 0 dönüyordu: "eşleşme yok" yerine
 *     "dizinin ilk elemanı". `past_days=1` ile dizinin başı geçmiştedir.
 *     Çağıranların `idx < 0` kontrolleri bu yüzden hiç çalışmıyordu.
 *  2. Ana "Şu An" seçiminde MESAFE kapısı yoktu. En yakın slot 2 gün uzakta
 *     olsa bile "Şu An" diye basılıyordu. Aynı 90 dk kapısı `isDaytimeFor` ve
 *     hava kalitesi eşlemesinde zaten vardı.
 *
 * AYRICA: "Son güncelleme" etiketi cache YAZIMI anında set ediliyordu, render
 * anında değil — veri kaydedilip ekrana basılmazsa etiket yalan söylüyordu.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

// --- 1) nearestHourlyIndex FAIL-CLOSED olmalı ----------------------------
{
  const fn = /function nearestHourlyIndex\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'nearestHourlyIndex bulunmalı');
  ok(/let bestIndex = -1;/.test(fn[0]),
    'bestIndex -1 ile başlamalı — 0 ile başlarsa "eşleşme yok" durumu ilk elemanı seçer');
  assert.doesNotMatch(fn[0], /let bestIndex = 0;/,
    'fail-open başlangıç değeri geri gelmemeli');
  n += 1;
}

// --- 2) Ana "Şu An" seçimi: mesafe kapısı + fail-closed -------------------
{
  const fn = /function buildWeightedEnsemble\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'buildWeightedEnsemble bulunmalı');
  const govde = fn[0];

  assert.doesNotMatch(govde, /const i = idx < 0 \? 0 : idx;/,
    'eşleşme bulunamayınca dizinin ilk elemanına düşülmemeli');
  n += 1;
  /* Biçime değil DAVRANIŞA bak: v10.7.92'de bu dala teşhis satırı eklendi ve
   * tek satırlık kalıp bloğa dönüştü. Test o zaman kırıldı ama davranış
   * bozulmamıştı — kırılgan kalıp eşleşmesi yanlış alarm üretmişti. */
  ok(/if \(idx < 0\)[\s\S]{0,300}?return null;/.test(govde),
    'eşleşme yoksa veri üretilmemeli (fail-closed)');
  ok(/SU_AN_SLOT_MAX_SAPMA_MS/.test(govde),
    '"Şu An" slotu için mesafe kapısı olmalı');
  ok(/Math\.abs\(secilenMs - Date\.now\(\)\)/.test(govde),
    'sapma şu ana göre ölçülmeli');
}

// --- 3) Eşik, mevcut 90 dk kapılarıyla AYNI değerde olmalı ---------------
// Üçüncü bir sayı türetmek zamanla birbirinden kopan eşikler üretir.
{
  const sabit = /const SU_AN_SLOT_MAX_SAPMA_MS = ([^;]+);/.exec(html);
  ok(sabit, 'sapma eşiği tanımlı olmalı');
  assert.match(sabit[1], /90 \* 60 \* 1000/,
    'eşik, kodun diğer iki yerindeki 90 dakika ile aynı olmalı');
  n += 1;
  // Diğer iki kapı hâlâ yerinde mi (birini düzeltirken diğerini kaybetmeyelim)
  const doksanDk = (html.match(/90 \* 60 \* 1000/g) || []).length;
  ok(doksanDk >= 3, `90 dk kapıları korunmalı (bulunan: ${doksanDk})`);
}

// --- 4) Etiket cache yazımına DEĞİL render'a bağlı olmalı -----------------
{
  const fn = /function ghSonGuncellemeYaz\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'ghSonGuncellemeYaz bulunmalı');
  ok(/lastWeatherRenderSnapshot\?\.cache\?\.timestamp/.test(fn[0]),
    'etiket EKRANDA GÖSTERİLEN verinin damgasını okumalı');
  n += 1;
  // Yaş hesabı da aynı kaynaktan gelmeli; yoksa "taze etiket + bayat içerik"
  // çelişkisi geri döner.
  ok(/const yas = Date\.now\(\) - kaynakMs;/.test(fn[0]),
    'bayatlık hesabı da gösterilen veriden türemeli');
}

console.log(`Bayat slot kapısı + etiket render bağı (v10.7.91): PASS (${n} assertion)`);
