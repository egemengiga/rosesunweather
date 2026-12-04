/* v10.7.88 — ARKA PLANDAN DÖNÜNCE TAZELEME
 *
 * Saha hatası: "PWA/sekmeyi arkada bırakıp 10 dk sonra açınca yenilemiyor,
 * son güncelleme saati de değişmiyor."
 *
 * İki kusur kilitleniyor:
 *  1. Bekleme kilidi (5 dk) KULLANICI DÖNÜŞÜNÜ de blokluyordu. Sekmeye dönmek
 *     bir kullanıcı eylemidir; o an taze veri beklenir.
 *  2. v10.7.94 iyileştirmesi: kullanıcı dönüşü muaf kalırken kendiliğinden
 *     çalışan sayaç, tam başarısız üçlü gruptan sonra artan backoff uygular.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const fn = /async function refreshWeatherIfStale\([\s\S]*?\n\}/.exec(html);
ok(fn, 'refreshWeatherIfStale bulunmalı');
const govde = fn[0];

// --- 1) Kullanıcı dönüşü bekleme kilidinden muaf ---
{
  ok(/kullaniciDonusu/.test(govde), 'kullanıcı dönüşü ayrımı yapılmalı');
  const liste = /\["visibility",\s*"focus",\s*"pageshow",\s*"online"\]/.exec(govde);
  ok(liste, 'dört kullanıcı-dönüşü sebebi de sayılmalı');
  ok(/if \(!kullaniciDonusu && now - weatherLastAutoRefreshAttemptAt/.test(govde),
    'bekleme kilidi YALNIZ kendiliğinden çalışan sayaç için uygulanmalı');
  n += 1;
}

// --- 2) Başarısız otomatik denemede kilit korunmalı ve backoff artmalı ---
{
  /* v10.7.95: sayaç artık `!basarili` ile değil, AÇIK sonuç sözleşmesiyle
   * tetiklenir. Eski koşul ATLANDI ve IPTAL'i de ağ hatası sayıyordu; dört
   * yaşam döngüsü olayı tek gerçek grubu 30 dakikalık beklemeye çeviriyordu. */
  const basarisizBlok = /if \(sonuc === GH_SONUC\.BASARISIZ\) \{[\s\S]*?\n  \}/.exec(govde);
  ok(basarisizBlok, 'backoff YALNIZ açık BASARISIZ sonucuna bağlı olmalı');
  ok(/weatherLastAutoRefreshAttemptAt = Date\.now\(\);/.test(basarisizBlok[0]),
    'başarısız grubun bitiş zamanı yeni bekleme başlangıcı olmalı');
  ok(/weatherAutoRefreshFailureCount = Math\.min/.test(basarisizBlok[0]),
    'başarısızlık sayacı artırılmalı');
  ok(/WEATHER_AUTO_REFRESH_BACKOFF_STEPS_MS/.test(govde),
    'otomatik sayaç artan backoff tablosunu kullanmalı');
  ok(!/weatherLastAutoRefreshAttemptAt = oncekiDeneme;/.test(govde),
    'başarısızlıkta kilidi geri alma dönmemeli; dakika başı üçlü istek üretir');
  // NEGATİF: kaba `!basarili` koşuluna geri dönülürse ATLANDI yine hata sayılır.
  ok(!/if \(!basarili\)/.test(govde),
    'kaba "!basarili" koşuluna dönülmemeli; atlanan çağrı hata sayılır');
  ok(/ghSonucEkranaVeriYazdiMi\(sonuc\)/.test(govde),
    'ATLANDI/IPTAL yolu ekrana veri yazan sonuçlardan ayrı ele alınmalı');
  n += 1;
  /* v10.7.93: getWeather hatasını yakalama, üç denemeyle birlikte
   * `ghVeriGetirUcDeneme` yardımcısına taşındı (Codex P1-2: ilk açılış ve
   * yeni konum akışları refreshWeatherIfStale'e hiç uğramıyordu).
   * Kontrol davranışın durduğu yere taşındı, kaldırılmadı. */
  const retryKaynak = html.slice(
    html.indexOf('async function ghVeriGetirUcDeneme'),
    html.indexOf('async function refreshWeatherIfStale')
  );
  ok(/catch \(error\)/.test(retryKaynak), 'getWeather hatası yakalanmalı');
  ok(/await ghVeriGetirUcDeneme\(/.test(govde),
    'refreshWeatherIfStale kopya döngü değil, ortak retry yolunu kullanmalı');
  // Sessiz başarısızlık olmamalı: kullanıcı etiketten görebilmeli.
  ok(/ghSonGuncellemeYaz\(\);/.test(govde), 'başarısız yolda etiket tazelenmeli');
}

// --- 3) Etiket bayatlığı söylemeli ---
{
  const etiket = /function ghSonGuncellemeYaz\([\s\S]*?\n\}/.exec(html);
  ok(etiket, 'ghSonGuncellemeYaz bulunmalı');
  ok(/WEATHER_DATA_MAX_AGE_MS/.test(etiket[0]),
    'bayatlık eşiği tazeleme eşiğiyle AYNI kaynaktan gelmeli');
  ok(/yenilenemedi/.test(etiket[0]), 'bayat veri açıkça belirtilmeli');
  n += 1;
  // Tanım, kullandığı sabitten SONRA gelmeli (TDZ).
  assert.ok(html.indexOf('const WEATHER_DATA_MAX_AGE_MS') < html.indexOf('function ghSonGuncellemeYaz'),
    'etiket fonksiyonu WEATHER_DATA_MAX_AGE_MS tanımından sonra gelmeli');
  n += 1;
}

// --- 4) i18n: tam kelime sözlükte (v10.7.86 dersi) ---
{
  const ctx = { localStorage: { getItem: () => null, setItem: () => {} },
                navigator: { language: 'en' }, Intl, console };
  vm.createContext(ctx);
  vm.runInContext(
    html.slice(html.indexOf('const SUPPORTED_LANGUAGES'), html.indexOf('const originalTextByNode')) +
      '\n;globalThis.__x = { translateUiText };', ctx);
  const { translateUiText } = ctx.__x;
  for (const kelime of ['Son güncelleme', 'yenilenemedi']) {
    for (const dil of ['en', 'de']) {
      const c = translateUiText(kelime, dil);
      assert.notStrictEqual(c, kelime, `"${kelime}" ${dil} dilinde çevrilmemiş`);
      assert.doesNotMatch(c, /[ıİşŞğĞ]/, `"${kelime}" ${dil} çevirisinde Türkçe kalıntı`);
      n += 1;
    }
  }
}

console.log(`Arka plandan dönünce tazeleme (v10.7.88): PASS (${n} assertion)`);
