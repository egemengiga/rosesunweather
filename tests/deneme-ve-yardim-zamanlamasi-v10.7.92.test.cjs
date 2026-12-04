/* v10.7.92 — ÜÇ DENEME + SEBEBİ ÜSTTE BİLDİR + YARDIM PENCERESİ ZAMANLAMASI
 *
 * SAHA İSTEĞİ (maintainer):
 *  1. "veri bulamadım vs dediğinde sebebini üstte bildirmeli ve/veya en azından
 *     üç defa verileri yenilemeyi deneyebilir"
 *  2. "yeni sürüm yükleyip sürüm bilgisi ekranı çıkarken, arka planda veriler
 *     yenilendiği için 'neler yeni' kartı açılıp kapanıyor, garipleşiyor"
 *  3. "hem PWA'da hem Chrome masaüstü hem mobilde düzgün çalışsın"
 *
 * Sessiz başarısızlık, yanlış veri kadar kötüdür: kullanıcı ne olduğunu
 * bilemez ve uygulamanın bozulduğunu sanar.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

/* v10.7.93: üç deneme + sebep bildirimi `refreshWeatherIfStale` içinden
 * `ghVeriGetirUcDeneme` yardımcısına taşındı, çünkü ilk açılış/arama/GPS
 * akışları o fonksiyona hiç uğramıyordu (Codex P1-2). Kontroller davranışın
 * DURDUĞU yere taşındı — kaldırılmadı. Gerçek çağrı sayısı ve sahiplik
 * ölçümü için bkz. tests/davranis-retry-ve-bayat-slot-v10.7.93.test.cjs */
const RETRY_KAYNAK = html.slice(
  html.indexOf('async function ghVeriGetirUcDeneme'),
  html.indexOf('async function refreshWeatherIfStale')
);

// --- 1) ÜÇ DENEME -------------------------------------------------------
{
  ok(RETRY_KAYNAK.length > 0, 'ghVeriGetirUcDeneme bulunmalı');
  const g = RETRY_KAYNAK;

  ok(/denemeSayisi = 3/.test(g), 'üç deneme yapılmalı');
  ok(/for \(let deneme = 1; deneme <= denemeSayisi && !basarili; deneme\+\+\)/.test(g),
    'başarılı olunca döngü ERKEN bitmeli — gereksiz istek atılmamalı');
  n += 1;
  // Artan aralık: geçici kesinti için yeterli, sunucuyu dövmeyecek kadar seyrek.
  const aralik = /araliklarMs = \[([^\]]+)\]/.exec(g);
  ok(aralik, 'denemeler arası bekleme tanımlı olmalı');
  const sayilar = aralik[1].split(',').map(x => Number(x.trim()));
  ok(sayilar.length >= 2 && sayilar[1] > sayilar[0],
    `aralık artan olmalı (bulunan: ${sayilar.join(', ')})`);
  ok(sayilar[0] >= 1000, 'ilk bekleme en az 1 sn olmalı — art arda istek atılmamalı');
  // v10.7.93: ilk açılış ve yeni konum akışları da bu yolu kullanmalı.
  ok(/void ghVeriGetirUcDeneme\(40\.3522, 27\.9767/.test(html),
    'varsayılan konum (ilk açılış) üç deneme sözleşmesine bağlı olmalı');
  ok((html.match(/void ghVeriGetirUcDeneme\(/g) || []).length >= 5,
    'ilk açılış, kayıtlı konumlar, arama seçimi ve GPS akışları bağlanmalı');
}

// --- 2) SEBEP ÜSTTE BİLDİRİLMELİ ----------------------------------------
{
  const g = RETRY_KAYNAK;
  ok(/showStatus\(`\$\{translateUiText\("Veriler yenilenemedi"\)\}/.test(g),
    'üç deneme de sonuçsuzsa sebep durum çubuğunda gösterilmeli');
  ok(/translateUiText\(sonSebep\)/.test(g), 'sebep de çevrilmeli');
  n += 1;
  // Sebep, veri katmanından gelmeli; "yanıt yok" yalnız son çare olmalı.
  ok(/ghVeriRedSebebi/.test(g), 'veri katmanının bıraktığı sebep okunmalı');
  ok(/let ghVeriRedSebebi = null;/.test(html), 'sebep değişkeni tanımlı olmalı');
}

// --- 3) "Şu An" reddi sessiz KALMAMALI ----------------------------------
{
  const fn = /function buildWeightedEnsemble\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'buildWeightedEnsemble bulunmalı');
  ok(/ghVeriRedSebebi = "saat bilgisi okunamadı"/.test(fn[0]),
    'zaman dizisi ayrıştırılamazsa sebep bırakılmalı');
  ok(/ghVeriRedSebebi = "veri güncel saate ait değil"/.test(fn[0]),
    'slot uzaksa sebep bırakılmalı');
  n += 1;
}

// --- 4) YARDIM PENCERESİ: sürüm geçişiyle çarpışmamalı ------------------
{
  const fn = /function ghYardimKur\([\s\S]*?\n\}\n/.exec(html);
  ok(fn, 'ghYardimKur bulunmalı');
  const g = fn[0];
  ok(/window\.__ghSurumYenilemesiBekliyor/.test(g),
    'sürüm yenilemesi kuyruktaysa pencere açılmamalı');
  ok(/gh-yenileniyor/.test(g),
    'kartlar yenilenirken pencere beklemeli — hareketin üstüne binmemeli');
  n += 1;
  ok(/visibilityState !== "visible"/.test(g),
    'arka plandaki sekmede pencere açılmamalı');
  // Bayrak, reload'u tetikleyen yerde kurulmalı.
  ok(/window\.__ghSurumYenilemesiBekliyor = true;/.test(html) &&
     /controllerchange/.test(html),
    'bayrak service worker devralınca kurulmalı');
}

// --- 5) i18n: yeni metinler TAM olarak sözlükte -------------------------
{
  const ctx = { localStorage: { getItem: () => null, setItem: () => {} },
                navigator: { language: 'en' }, Intl, console };
  vm.createContext(ctx);
  vm.runInContext(
    html.slice(html.indexOf('const SUPPORTED_LANGUAGES'), html.indexOf('const originalTextByNode')) +
      '\n;globalThis.__x = { translateUiText };', ctx);
  const { translateUiText } = ctx.__x;
  for (const kelime of ['Veriler yenilenemedi', 'saat bilgisi okunamadı', 'veri güncel saate ait değil']) {
    for (const dil of ['en', 'de']) {
      const c = translateUiText(kelime, dil);
      assert.notStrictEqual(c, kelime, `"${kelime}" ${dil} dilinde çevrilmemiş`);
      assert.doesNotMatch(c, /[ıİşŞğĞ]/, `"${kelime}" ${dil} çevirisinde Türkçe kalıntı`);
      n += 1;
    }
  }
}

// --- 6) PWA/mobil: sabit şeritler çentiği hesaba katmalı ----------------
{
  ok(/env\(safe-area-inset-top/.test(html),
    'iOS çentiği / PWA tam ekran için safe-area kullanılmalı');
}

console.log(`Üç deneme + sebep bildirimi + yardım zamanlaması (v10.7.92): PASS (${n} assertion)`);
