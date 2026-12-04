/* v10.8.00 — YARDIM PENCERESİ SAHA BULGULARI (maintainer, 09.09.2026)
 *
 * BULGU 1 — mobil odak (Samsung A55 / PWA):
 *   "bildirim geldi ama en sona odaklandı, Nasıl kullanılır kısmı sığmadı"
 *   Sebep: `#ghHelpOk` kartın EN ALTINDAKİ butondur; ona `focus()` verilince
 *   tarayıcı kaydırılabilir kartı dibe kaydırıyor, başlık ve yenilik notu
 *   ekrandan çıkıyor. Ölçüldü: kart küçük ekranda ~350 px taşıyor.
 *
 * BULGU 2 — "kılavuz bildirimi açıkken kart yok olup tekrar geliyor"
 *   Sebep: pencere AÇIKKEN yeni service worker devralıyor ve sayfa yeniden
 *   yükleniyor. v10.7.92/93 koruması yalnız pencere AÇILMADAN ÖNCEsini
 *   kapsıyordu. Reload iptal edilmemeli, ERTELENMELİ.
 *   (Not: veri yenilemesi sırasında titreme 19 sn'lik ölçümde ÜRETİLEMEDİ;
 *    kapatılan yol sürüm değişimi yoludur.)
 *
 * BULGU 3 — duyuru dil değişiminde çevrilemiyor:
 *   Metin bir kez basıldıktan sonra KAYNAK kayboluyordu. Sözlük Türkçe->EN/DE
 *   yönünde çalıştığı için İngilizce basılmış duyuru Türkçeye geri
 *   çevrilemiyordu. Kabuk çeviri mekanizmasına bağlanmalı.
 *
 * BULGU 4 — yeni Almanca metinlerde ASCII umlaut yedeği (`Fruehling` vb.)
 *   Aynı dosyada `Frühling` doğru yazılıyken duyuruda ASCII kullanılmıştı.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const fonk = (ad) => {
  const m = html.match(new RegExp('function ' + ad + '\\([^]*?\\n\\}(?=\\n|$)'));
  assert.ok(m, `fonksiyon bulunamadi: ${ad}`);
  return m[0];
};

// --- BULGU 1: ODAK KARTI DIBE KAYDIRMAMALI -------------------------------
{
  const ac = fonk('ghYardimAc');
  ok(/preventScroll:\s*true/.test(ac),
    'yardım penceresi odağı `preventScroll: true` kullanmalı (kartı dibe kaydırmasın)');
  ok(/scrollTop\s*=\s*0/.test(ac),
    'pencere açılırken kart başa alınmalı (scrollTop = 0)');
  /* Odak KALDIRILMAMALI: erisilebilirlik ve Enter ile kapatma bozulmasin. */
  ok(/ghHelpOk/.test(ac) && /\.focus\(/.test(ac),
    'odak yine de OK tuşunda kalmalı (Enter ile kapatma korunmalı)');
  /* Kaydirma bastirmayi desteklemeyen tarayicida yedek yol olmali. */
  ok(/catch\s*\(_\)\s*\{[^}]*focus\(\)/.test(ac.replace(/\n/g, ' ')),
    'preventScroll desteklenmeyen tarayıcı için yedek odak yolu olmalı');
}

// --- BULGU 3: DUYURU DIL DEGISIMINDE YENIDEN CEVRILEBILMELI --------------
{
  const ac = fonk('ghYardimAc');
  ok(/dataset\.ghKaynak\s*=\s*metin/.test(ac),
    'duyurunun TÜRKÇE kaynağı `data-gh-kaynak` içinde saklanmalı');
  ok(/setAttribute\("data-gh-i18n"/.test(ac),
    'duyuru `data-gh-i18n` ile işaretlenmeli ki ghKabukCevir onu yeniden yazsın');
  /* Kabuk cevirici gercekten bu iki alani kullaniyor olmali. */
  const kabuk = fonk('ghKabukCevir');
  ok(/querySelectorAll\("\[data-gh-i18n\]"\)/.test(kabuk),
    'ghKabukCevir data-gh-i18n düğümlerini taramalı');
  ok(/dataset\.ghKaynak/.test(kabuk),
    'ghKabukCevir kaynağı data-gh-kaynak üzerinden okumalı');
}

// --- BULGU 2: PENCERE ACIKKEN RELOAD ERTELENMELI -------------------------
{
  const blok = html.match(/addEventListener\("controllerchange"[^]*?\n {4}\}\);/);
  assert.ok(blok, 'controllerchange bloğu bulunamadı');
  const kod = blok[0];

  ok(/gh-acik/.test(kod),
    'reload, yardım penceresinin açık olup olmadığına BAKMALI');
  ok(/MutationObserver/.test(kod),
    'pencere kapanışı izlenmeli (kapanınca reload yapılmalı)');
  /* Reload IPTAL EDILMEMELI: kullanici eski surumde kalmamali. */
  ok(/setTimeout\(/.test(kod),
    'pencere hiç kapatılmazsa emniyet süresiyle yine de yenilenmeli');
  ok(/sessionStorage\.setItem\(reloadKey/.test(kod),
    'tek-sefer reload koruması (sessionStorage) korunmalı');
  ok(/window\.location\.reload\(\)/.test(kod),
    'yenileme yolu kaldırılmamalı, yalnız ertelenmeli');
  ok(/__ghSurumYenilemesiBekliyor\s*=\s*true/.test(kod),
    'v10.7.92 bayrağı korunmalı (pencere açılışını erteleyen koruma)');
}

// --- BULGU 4: ALMANCA ASCII UMLAUT YEDEGI KALMAMALI ----------------------
{
  const kotu = ['waehlen', 'Atmosphaere', 'Hemisphaere', 'Fruehling', 'Sueden', 'vollstaendig'];
  for (const k of kotu) {
    ok(!html.includes(k), `Almanca metinde ASCII umlaut yedeği kalmamalı: ${k}`);
  }
  /* Dogru yazimlar gercekten var mi (yanlislikla silinmemis olsun). */
  ok(/Atmosphäre/.test(html), 'Atmosphäre doğru yazımıyla bulunmalı');
  ok(/Frühling/.test(html), 'Frühling doğru yazımıyla bulunmalı');
}

// --- v10.7.92/93 KORUMALARI HALA YERINDE ---------------------------------
/* Bu tur eski korumalari BOZMAMALI. */
{
  const kur = fonk('ghYardimKur');
  ok(/__ghSurumYenilemesiBekliyor/.test(kur),
    'sürüm yenilemesi beklerken pencere açılmama koruması korunmalı');
  ok(/gh-yenileniyor/.test(kur),
    'kartlar yenilenirken pencere açılmama koruması korunmalı');
  ok(/visibilityState/.test(kur),
    'gizli sekmede duyurunun kaybolmaması koruması korunmalı');
}

console.log(`v10.8.00 yardim penceresi saha bulgulari: PASS (${n} assertion)`);
