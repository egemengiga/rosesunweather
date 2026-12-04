/* v10.7.87 — ÖNBELLEK BÜTÜNLÜĞÜ + SON GÜNCELLEME ETİKETİ
 *
 * İki ayrı hatayı kilitler:
 *  1. Service worker `?v=` cache-bust'ı etkisiz kılıyordu (`ignoreSearch: true`
 *     ilk aramada). Yeni index.html eski motor dosyalarıyla çalışabiliyordu.
 *  2. "Son güncelleme" etiketi yalnız BAŞARILI çekimde ilerlemeli; başarısız
 *     çekimde ilerlerse "taze görünüp aslında bayat" yanılgısı üretir — yani
 *     etiketin çözmek için var olduğu sorunun tam tersi.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const kok = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(kok, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(kok, 'service-worker.js'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

// --- 1) SERVICE WORKER: ilk arama TAM eşleşme olmalı ---------------------
{
  const govde = /event\.respondWith\(\s*(?:\/\*[\s\S]*?\*\/\s*)?caches\.match\(([^)]*)\)/g;
  const aramalar = [...sw.matchAll(/caches\.match\(([^)]*)\)/g)].map(m => m[1]);
  ok(aramalar.length >= 2, 'service worker en az iki caches.match kullanmalı');

  // Cache-First bloğundaki İLK arama sorguyu yok saymamalı.
  const cacheFirst = sw.slice(sw.indexOf('Diğer shell assetleri'));
  const ilk = /caches\.match\(([^)]*)\)/.exec(cacheFirst);
  ok(ilk, 'cache-first bloğunda arama bulunmalı');
  assert.doesNotMatch(ilk[1], /ignoreSearch/,
    'ilk arama ignoreSearch KULLANMAMALI — `?v=` cache-bust etkisiz kalır');
  n += 1;

  // Gevşek eşleşme yalnız ağ hatası dalında (çevrimdışı çaresi) olmalı.
  const catchDali = /\.catch\(\(\)\s*=>([\s\S]{0,400}?)\)\;/.exec(cacheFirst);
  ok(catchDali, 'ağ hatası dalı bulunmalı');
  ok(/ignoreSearch:\s*true/.test(catchDali[1]),
    'çevrimdışı çaresi gevşek eşleşme kullanmalı (shell kaybolmasın)');
}

// --- 2) SÜRÜM: cache adı ve ?v= aynı sürümü göstermeli -------------------
{
  const surum = (/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/.exec(html)
    || /<title>RoseSun Weather - v(\d+\.\d+\.\d+)<\/title>/.exec(html))[1];
  const cacheAdi = /CACHE_NAME = "gercek-hava-v([\d-]+)"/.exec(sw)[1];
  assert.strictEqual(cacheAdi, surum.replace(/\./g, '-'),
    'service worker cache adı sürümle aynı olmalı; yoksa eski cache silinmez');
  n += 1;
  /* v10.8.23: eskiden burada sabit `4` yazıyordu ve modül eklenen her sürümde
   * testi elle güncellemek gerekiyordu — yani kapı, kendi konusunu değil bir
   * sayıyı koruyordu. Artık beklenen sayı BELGEDEN türetilir: yerel her
   * `<script src="./x.js">` bir cache-bust taşımak ZORUNDADIR, artı service
   * worker kaydının kendisi. Böylece yeni bir modül `?v=` almadan eklenirse
   * kapı yine kırmızı yanar, ama meşru bir ekleme testi bozmaz. */
  const yerelBetikler = [...html.matchAll(/<script\b[^>]*\bsrc="(?:\.\/)?([A-Za-z0-9._-]+\.js)([^"]*)"/g)];
  ok(yerelBetikler.length >= 3, `yerel betik bulunmalı, ${yerelBetikler.length} bulundu`);
  for (const [, dosya, kuyruk] of yerelBetikler) {
    ok(/^\?v=\d+\.\d+\.\d+$/.test(kuyruk), `${dosya} cache-bust taşımalı, taşıdığı: "${kuyruk}"`);
  }
  // v10.9.00: header logosu saydam SVG; zemini temaya göre CSS ile boyanır.
  const headerLogo = html.match(/<img[^>]+src="rosesun-logo-header-transparent\.svg\?v=(\d+\.\d+\.\d+)"/);
  ok(Boolean(headerLogo), 'header logosu sürümlü RoseSun SVG logosunu kullanmalı');
  // v10.8.94: isteğe bağlı yüklenen betik (i18n-ru.js) ayrıca `betik.src = "./x.js?v=…"`
  // ile de istenir; o da cache-bust taşımak zorundadır ve sayıma girer.
  const dinamikBetikler = [...html.matchAll(/\.src = "\.\/[A-Za-z0-9._-]+\.js(\?v=\d+\.\d+\.\d+)?"/g)];
  for (const [, kuyruk] of dinamikBetikler) ok(Boolean(kuyruk), 'isteğe bağlı yüklenen betik de cache-bust taşımalı');
  // v10.9.05: yalniz istenince baslatilan Piper worker'i (new Worker(PK_WORKER)) da cache-bust tasir ve sayima girer.
  const workerBetikleri = [...html.matchAll(/const PK_WORKER = "\.\/[A-Za-z0-9._-]+\.js(\?v=\d+\.\d+\.\d+)?";/g)];
  for (const [, kuyruk] of workerBetikleri) ok(Boolean(kuyruk), 'worker betigi de cache-bust tasimali');
  const yerelStiller = [...html.matchAll(/<link\b[^>]*\bhref="(?:\.\/)?([A-Za-z0-9._-]+\.css)([^"]*)"/g)];
  for (const [, dosya, kuyruk] of yerelStiller) ok(/^\?v=\d+\.\d+\.\d+$/.test(kuyruk), `${dosya} stylesheet cache-bust tasimali`);
  const beklenen = yerelBetikler.length + yerelStiller.length + dinamikBetikler.length + workerBetikleri.length + 2; // + service-worker.js?v= + header logosu
  const bustlar = [...html.matchAll(/\?v=(\d+\.\d+\.\d+)/g)].map(m => m[1]);
  ok(bustlar.length === beklenen, `${beklenen} adet ?v= bekleniyor, ${bustlar.length} bulundu`);
  ok(bustlar.every(v => v === surum), 'tüm ?v= değerleri sürümle aynı olmalı');
  n += yerelBetikler.length;
}

// --- 3) SON GÜNCELLEME: yalnız BAŞARILI çekimde ilerlemeli ---------------
{
  ok(/let ghSonBasariliCekimMs = null;/.test(html), 'son çekim değişkeni tanımlı olmalı');
  const atamalar = [...html.matchAll(/ghSonBasariliCekimMs\s*=\s*([^;]+);/g)].map(m => m[1].trim());
  ok(atamalar.length >= 2, 'değişken hem taze çekimde hem cache okumasında set edilmeli');
  // Date.now() ile doğrudan atanmamalı: o, "çekim denendi" demektir, "başarılı
  // oldu" demek değildir.
  for (const a of atamalar) {
    if (a === 'null') continue;
    assert.doesNotMatch(a, /^Date\.now\(\)$/,
      'son güncelleme Date.now() ile set edilmemeli — başarısız çekimde de ilerler');
  }
  n += 1;
  ok(/id="ghLastUpdate"/.test(html), 'etiket DOM elemanı bulunmalı');
  // v10.8.91: "Tahmin saati" satırı kullanıcı kararıyla karttan kaldırıldı;
  // kartta tek zaman bilgisi bu etikettir (son BAŞARILI çekim). Satır geri
  // gelirse iki saat yine aynı yerde yan yana yarışır.
  ok(!/id="updateTime"/.test(html),
    'v10.8.91: "Tahmin saati" satırı (#updateTime) kaldırılmış olmalı');
}

// --- 4) i18n: etiket TAM CÜMLE olarak sözlükte olmalı --------------------
// v10.7.86 dersi: sözlükte olmayan metin parça parça çevrilir ve karma çıkar.
{
  const ctx = { localStorage: { getItem: () => null, setItem: () => {} },
                navigator: { language: 'en' }, Intl, console };
  vm.createContext(ctx);
  vm.runInContext(
    html.slice(html.indexOf('const SUPPORTED_LANGUAGES'), html.indexOf('const originalTextByNode')) +
      '\n;globalThis.__x = { translateUiText };', ctx);
  const { translateUiText } = ctx.__x;
  for (const dil of ['en', 'de']) {
    const c = translateUiText('Son güncelleme', dil);
    assert.notStrictEqual(c, 'Son güncelleme', `"Son güncelleme" ${dil} dilinde çevrilmemiş`);
    assert.doesNotMatch(c, /[ıİşŞğĞ]/, `${dil} çevirisinde Türkçe kalıntı var`);
    n += 1;
  }
}

console.log(`Önbellek bütünlüğü + son güncelleme (v10.7.87): PASS (${n} assertion)`);
