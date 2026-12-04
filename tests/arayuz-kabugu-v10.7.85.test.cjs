/* v10.7.85 — ARAYÜZ KABUĞU SÖZLEŞMESİ
 *
 * Üst bildirim çubuğu · kart parıltısı · en üste dön · yardım penceresi ·
 * yenileme tuşu. Hepsi karar motorundan BAĞIMSIZDIR ve öyle kalmalıdır.
 *
 * Bu dosya statik sözleşmeyi kilitler (DOM + CSS + çeviri + bağımsızlık).
 * Canlı davranış (parıltı döngüsü, dil değişimi, 0 sayfa hatası) tarayıcıda
 * ayrıca ölçüldü; burada tarayıcı başlatılmaz — çekirdek zincir hızlı kalsın.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

/* Yenilik notu çevirisini gerçekten çalıştırabilmek için çeviri katmanını
 * ayrı bir realm'de koştur (i18n-leak.test.cjs ile aynı yöntem). */
const vm = require('node:vm');
const __ctx = { localStorage: { getItem: () => null, setItem: () => {} },
                navigator: { language: 'en' }, Intl, console };
vm.createContext(__ctx);
vm.runInContext(
  html.slice(html.indexOf('const SUPPORTED_LANGUAGES'), html.indexOf('const originalTextByNode')) +
    '\n;globalThis.__x = { translateUiText };', __ctx);
const { translateUiText } = __ctx.__x;

// --- 1) DURUM ÇUBUĞU AKIŞTAN ÇIKMIŞ OLMALI --------------------------------
// Eskiden konum alanının altındaki akıştaydı; her mesajda satır açılıp
// kapanıyor ve sayfa zıplıyordu. `fixed` olması "satır silinsin" derdini
// kökten çözer: satır hiç açılmaz.
{
  const blok = /#statusBox\s*\{([\s\S]*?)\}/.exec(html);
  ok(blok, '#statusBox için CSS bloğu bulunmalı');
  ok(/position:\s*fixed/.test(blok[1]), 'durum çubuğu akıştan çıkarılmalı (position: fixed)');
  ok(/env\(safe-area-inset-top/.test(blok[1]), 'iOS çentiği / PWA için safe-area okunmalı');
  ok(/--gh-top-offset/.test(blok[1]), 'TEST bandının altına inmek için üst boşluk değişkeni kullanılmalı');
  // TEST bandı z-index 9999; çubuk ONUN ALTINDA kalmalı, üstünü örtmemeli.
  const z = /z-index:\s*(\d+)/.exec(blok[1]);
  ok(z && Number(z[1]) < 9999, `çubuk TEST bandının (9999) altında kalmalı, bulunan ${z && z[1]}`);
}

// --- 1b) KAPSAYICI BLOK TUZAĞI -------------------------------------------
// `position: fixed` bir eleman, üst atalarından biri `transform` / `filter` /
// `backdrop-filter` bildiriyorsa VIEWPORT'a değil O ATAYA çakılır ve sayfayla
// birlikte kayar. Kutu başlangıçta `header` içindeydi; header `.glass` sınıfı
// taşıyor ve `.glass { backdrop-filter: blur(10px) }`. Sahada "aşağı
// kaydırınca saçmalıyor" diye bildirildi; ölçüldü: 600px kaydırmada
// top = -579px. Çözüm: kutu BODY seviyesine taşındı.
{
  ok(/\.glass\s*\{[^}]*backdrop-filter/.test(html),
    'bu sözleşme .glass içindeki backdrop-filter varsayımına dayanır');
  const kutu = html.indexOf('id="statusBox"');
  ok(kutu > 0, 'statusBox bulunmalı');
  const rozet = html.indexOf('id="cardDragBadge"');
  const yiginKapanis = html.indexOf('\n  </div>', rozet);
  ok(kutu > yiginKapanis,
    'statusBox kart yığınının/header\'ın DIŞINDA, body seviyesinde olmalı — ' +
    'backdrop-filter taşıyan bir ata onu viewport\'a çakılmaktan alıkoyar');
}

// --- 2) ÇEVİRİ: showStatus ham metin basmamalı ----------------------------
// v10.7.85 öncesi `showStatus` çeviriden HİÇ geçmiyordu; sözlükte karşılığı
// olan mesajlar bile EN/DE arayüzde Türkçe görünüyordu.
{
  const fn = /function showStatus\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'showStatus tanımı bulunmalı');
  ok(/translateUiText/.test(fn[0]), 'showStatus metni çeviriden geçirmeli');
  ok(/aria-live|setAttribute\("aria-live"/.test(fn[0]), 'durum çubuğu ekran okuyucuya bildirilmeli');
}

// --- 3) EKSİK ÇEVİRİLER EKLENMİŞ OLMALI -----------------------------------
for (const [tr, en, de] of [
  ['Analiz tamamlandı', 'Analysis complete', 'Analyse abgeschlossen'],
  ['Veriler doğrulanıyor...', 'Verifying data...', 'Daten werden überprüft...'],
  ['Nasıl kullanılır?', 'How it works', 'So funktioniert es'],
  ['Sayfayı yenile', 'Refresh the page', 'Seite neu laden'],
  ['En üste dön', 'Back to top', 'Nach oben']
]) {
  ok(html.includes(`["${tr}", "${en}"]`), `EN çevirisi eksik: ${tr}`);
  ok(html.includes(`["${tr}", "${de}"]`), `DE çevirisi eksik: ${tr}`);
}

// --- 4) PARILTI YALNIZ ÜST DÜZEY KARTLARA UYGULANMALI ---------------------
// PERFORMANS SÖZLEŞMESİ: sayfada 80+ `rounded-2xl` eleman var. Hepsine
// sürekli animasyon vermek mobilde takılmaya yol açar. Seçici
// `#appCardStack > *` (doğrudan çocuk) olmak ZORUNDA; `*` veya sınıf geneli
// seçiciye genişletilemez.
{
  ok(/#appCardStack\.gh-yenileniyor > \*/.test(html),
    'parıltı yalnız yığının DOĞRUDAN çocuklarına uygulanmalı');
  assert.doesNotMatch(html, /#appCardStack\.gh-yenileniyor\s+\*\s*\{/,
    'parıltı torun elemanlara yayılamaz (mobil performansı)');
  n += 1;
  // v10.8.98: parıltı durağan (maintainer: neon patlama/parlama/geçiş kalmasın); hareket
  // olmadığı için ayrı hareket-azaltma kuralı gerekmez.
  ok(!/@keyframes gh-parilti/.test(html), 'parıltı animasyonu (keyframes) kalmamalı');
  /* Parıltı KURALLARININ KENDİSİ `will-change` bildirmemeli: 15 kartta
   * kalıcı katman oluşturmak düşük bellekli telefonlarda faydadan çok zarar
   * verir. Sayfadaki başka `will-change` kullanımları (ör. saatlik kaydırma
   * ipucu) bu sözleşmenin dışındadır — yalnız kendi kurallarımıza bakılır. */
  /* Kuralları ADA GÖRE al. Serbest `#appCardStack[^{]*\{` deseni YORUMLARI da
   * yakalıyor (yorumlarda seçici adı geçiyor) ve test sahte düşüyordu. */
  const kuralAl = sec => {
    const re = new RegExp(sec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{[^}]*\\}', 'g');
    return (html.match(re) || []).join('\n');
  };
  const pariltiKurallari = [
    '#appCardStack.gh-yenileniyor > *',
    '#appCardStack.gh-yenilendi > *',
    '#appCardStack > *'
  ].map(kuralAl).join('\n');
  ok(/box-shadow:\s*0 0 0 2px rgba\(var\(--gh-sabit-rgb\), \.7\) !important/.test(pariltiKurallari),
    'yenileme çerçevesi temanın sabit tonunda olmalı');
  assert.doesNotMatch(pariltiKurallari, /animation|transition/,
    'yenileme çerçevesi durağan olmalı (nabız/sönme geçişi yok)');
  assert.doesNotMatch(pariltiKurallari, /will-change/,
    'parıltı kuralları will-change bildirmemeli (düşük bellekli cihaz)');
  n += 1;
}

// --- 5) KARAR MOTORU ARAYÜZ KABUĞUNA SIKI BAĞLANMAMALI --------------------
// Kabuk bozulsa/olmasa bile tahmin akışı sürmeli. Çağrılar savunmacıdır.
{
  const cagrilar = html.match(/ghYenilemeParilti\("(basladi|bitti|durdu)"\)/g) || [];
  ok(cagrilar.length >= 3, 'parıltı üç durumda da tetiklenmeli');
  const savunmasiz = /(?<!typeof ghYenilemeParilti === "function"\) )ghYenilemeParilti\("/g;
  const tumu = [...html.matchAll(/(.{0,60})ghYenilemeParilti\("/g)];
  const motorCagrilari = tumu.filter(m => !/function ghYenilemeParilti/.test(m[1]));
  for (const m of motorCagrilari) {
    ok(/typeof ghYenilemeParilti === "function"/.test(m[1]),
      `karar akışındaki çağrı savunmacı olmalı: ...${m[1].slice(-40)}`);
  }
}

// --- 6) HATA YOLU PARILTIYI DURDURMALI ------------------------------------
// İlk yazımda yalnız başarı yoluna bağlıydı; veri çekilemeyince kartlar
// sonsuza dek parıldıyordu (yerel koşuda yakalandı).
ok(/Hava durumu verisi çekilemedi[\s\S]{0,400}ghYenilemeParilti\("durdu"\)/.test(html),
  'hata halinde parıltı durdurulmalı');

// --- 7) YENİLEME TUŞU: konum akışına DOKUNMAMALI --------------------------
// Kullanıcı isteği: "sadece aşağı çekmişim gibi sayfa yenilensin".
{
  const fn = /function ghYenilemeTusuKur\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'yenileme tuşu kurulumu bulunmalı');
  ok(/location\.reload\(\)/.test(fn[0]), 'yenileme sayfayı baştan yüklemeli');
  assert.doesNotMatch(fn[0], /beginLocationIntent|getWeather\(|useMyLocation/,
    'yenileme konum niyeti üretmemeli veya hava isteği başlatmamalı');
  n += 1;
  ok(/id="ghRefreshButton"/.test(html) && /id="shareSiteButton"/.test(html),
    'yenileme ve paylaş tuşları birlikte bulunmalı');
}

// --- 8) YARDIM: damga sürüm numarasına BAĞLANMAMALI -----------------------
// Her yama sürümünde pencere açmak kullanıcıyı yorar ve okunmaz hale getirir.
// Damga yalnız KULLANICIYI İLGİLENDİREN değişiklikte elle artırılır.
{
  const damga = /const GH_YARDIM_DAMGASI = "([^"]+)"/.exec(html);
  ok(damga, 'yardım damgası tanımlı olmalı');
  assert.doesNotMatch(damga[1], /^v?\d+\.\d+\.\d+$/,
    'damga uygulama sürüm numarası OLMAMALI (her yamada pencere açılır)');
  n += 1;
  ok(/localStorage\.setItem\(GH_YARDIM_ANAHTAR/.test(html), 'görüldü bilgisi saklanmalı');
  ok(/id="ghHelpButton"/.test(html), 'yardım tuşu bulunmalı');
  // Sürükle-bırak ZATEN var olan bir özellik; yardım onu anlatmalı.
  ok(/basılı tut/.test(html), 'yardım kart sürüklemeyi anlatmalı');
}

// --- 8a) YENİLİK NOTU: TAM CÜMLE OLARAK ÇEVRİLMELİ -----------------------
// v10.7.85 canlıda ölçüldü: yenilik notu sözlükte YOKTU. `translateUiText`
// tam eşleşme bulamayınca cümlenin İÇİNDEKİ parçaları çevirdi ve EN arayüzde
// `Sağ altta "Back to top", başlıkta yenileme tuşu eklendi.` gibi Türkçe-
// İngilizce karma bir metin çıktı. Parça çevirisini engellemenin tek yolu
// cümlenin UI_EXACT'te TAM olarak bulunmasıdır.
{
  const m = /const GH_YARDIM_YENILIK = "((?:[^"\\]|\\.)*)"/.exec(html);
  ok(m, 'yenilik notu tanımlı olmalı');
  const tr = m[1];
  if (tr.trim()) {
    for (const dil of ['en', 'de']) {
      const ceviri = translateUiText(tr, dil);
      assert.notStrictEqual(ceviri, tr,
        `yenilik notu ${dil} dilinde çevrilmemiş — UI_EXACT'e tam cümle olarak eklenmeli`);
      assert.doesNotMatch(ceviri, /[ıİşŞğĞ]/,
        `yenilik notu ${dil} çevirisinde Türkçe kalıntı var (parça çevirisi belirtisi)`);
      n += 1;
    }
  }
  // Damga sürüme bağlanmamalı (8. blok bunu ayrıca kilitliyor) ama yenilik
  // notu DEĞİŞTİYSE damga da değişmiş olmalı; yoksa kimse yeni notu görmez.
  ok(/const GH_YARDIM_DAMGASI = "[^"]+"/.test(html), 'damga tanımlı olmalı');
}

// --- 8b) TEST BANDI: SÜRÜM BÖLÜMÜNDE, AKIŞTA -----------------------------
// v10.7.85'te sayfanın en üstünden sürüm satırının altına taşındı. Üstte sabit
// şerit bırakmak durum çubuğunu aşağı itiyordu ve ekranın en değerli yerini
// kalıcı olarak yiyordu. Bandın yeniden `sticky/fixed` yapılması ya da body'nin
// başına geri konması bu iki sorunu da geri getirir.
{
  const fn = /function setupTestEnvironmentBanner\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'TEST bandı kurulumu bulunmalı');
  assert.doesNotMatch(fn[0], /document\.body\.insertBefore/,
    'bant sayfanın en üstüne (body başına) geri konmamalı');
  assert.doesNotMatch(fn[0], /position\s*:\s*(sticky|fixed)/,
    'bant akışta durmalı — sticky/fixed üstte şerit oluşturur');
  n += 1;
  ok(/getElementById\("ghVersionLine"\)/.test(fn[0]),
    'bant sürüm satırının yanına yerleşmeli');
  ok(/id="ghVersionLine"/.test(html), 'sürüm satırı yuva kimliğini taşımalı');
  // Yuva yoksa çökmemeli: TEST origin'inde bir DOM değişikliği bandı kaybettirir,
  // uygulamayı DEĞİL.
  ok(/if \(!yuva \|\| !yuva\.parentNode\) return;/.test(fn[0]),
    'yuva yoksa sessizce vazgeçmeli, hata atmamalı');

  // Üst boşluk ölçümü artık ELEMAN ADINA değil KONUMLANDIRMAYA bakmalı;
  // yoksa akıştaki bandın yüksekliği kadar boşluk bırakır.
  const olc = /function ghUstBoslugunuOlc\([\s\S]*?\n\}/.exec(html);
  ok(olc, 'üst boşluk ölçümü bulunmalı');
  ok(/position/.test(olc[0]) && /sticky|fixed/.test(olc[0]),
    'ölçüm yalnız sabit konumlu şeritleri saymalı');
  n += 1;
}

// --- 9) EN ÜSTE DÖN: kaydırma dinleyicisi kısılmış olmalı -----------------
{
  const fn = /function ghUsteDonKur\([\s\S]*?\n\}/.exec(html);
  ok(fn, 'en üste dön kurulumu bulunmalı');
  ok(/\{ passive: true \}/.test(fn[0]), 'kaydırma dinleyicisi passive olmalı');
  ok(/requestAnimationFrame/.test(fn[0]), 'kaydırma işi rAF ile kısılmalı');
  ok(/prefers-reduced-motion/.test(fn[0]), 'hareket azaltma tercihi karşılanmalı');
}

// --- 10) YENİ ELEMANLAR KART SIRALAMASINI BOZMAMALI -----------------------
// `setupCardReordering` yalnız `#appCardStack` çocuklarıyla ilgilenir;
// yeni elemanlar yığının DIŞINDA olmalı, yoksa sürüklenebilir sanılır.
{
  /* Yığının KAPANIŞINI bul, sonra yeni elemanların ondan SONRA geldiğini
   * doğrula. İlk yazımda dilim script etiketine kadar uzatılmıştı ve
   * kapanıştan sonrasını da "içeride" sayıyordu — test sahte düşüyordu.
   * `cardDragBadge` yığının bilinen SON çocuğudur; kapanış onu izler. */
  const rozet = html.indexOf('id="cardDragBadge"');
  ok(rozet > 0, 'cardDragBadge yığının son çocuğu olarak bulunmalı');
  const kapanis = html.indexOf('\n  </div>', rozet);
  ok(kapanis > rozet, 'kart yığınının kapanış etiketi bulunmalı');
  for (const id of ['ghScrollTop', 'ghHelpOverlay']) {
    const yer = html.indexOf(`id="${id}"`);
    ok(yer > kapanis, `${id} kart yığınının DIŞINDA olmalı (sürüklenebilir sayılmasın)`);
  }
}

console.log(`Arayüz kabuğu sözleşmesi (v10.7.85): PASS (${n} assertion)`);
