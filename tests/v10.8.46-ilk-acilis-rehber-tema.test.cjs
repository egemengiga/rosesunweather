/**
 * tests/v10.8.46-ilk-acilis-rehber-tema.test.cjs
 *
 * GERÇEK HAVA v10.8.46 — İlk Açılış Rehberi ve Açık Tema Tanıtımı Test Paketi
 *
 * Kapsanan Senaryolar:
 * 1. Temiz profil ile ilk ziyaret (Rehber açılır, tema kartı beklemede kalır).
 * 2. Rehberi 'Anladım' ile kapatma -> 1.5s sonra tema bildirimi -> 'Açık temayı dene'.
 * 3. Rehberi 'X' ile kapatma -> 1.5s sonra tema bildirimi -> 'Mevcut temamı koru'.
 * 4. Rehberi Escape ile kapatma -> 1.5s sonra tema bildirimi -> 'X' ile kapatma.
 * 5. Rehberi uzun süre açık tutma (arkada tema kartı sızmaz, kapanınca 1.5s sonra gelir).
 * 6. Manuel rehber açılışı (butondan açılıp kapanınca tema kartı tekrar tetiklenmez).
 * 7. Rehberi daha önce görmüş ama tema tanıtımını görmemiş kullanıcı (açılışta tema kartı gelir).
 * 8. Önceden kayıtlı tema tercihleri (Açık, Koyu, Sistem) sıfırlanmaz.
 * 9. Sayfa yenilendiğinde tekrarlamama garantisi.
 * 10. Dil kontrolleri (TR, EN, DE).
 * 11. Mobil (390×844) ve Masaüstü (1280×800) ekran uyumluluğu ve ekran görüntüleri.
 *
 * v10.8.47 eklemeleri: damga/anahtar kaynaktan okunur; kart ve rehber tema
 * düğmesinin GERÇEK yerini söyler (Konum tuşunun solu) ve bu yer DOM'da
 * ölçülür; Almanca ayrıca koşulur; v10.8.46'dan kalan eski kullanıcılar
 * (eski damga + eski "görüldü" anahtarı) rehberi ve kartı bir kez daha görür.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const bekle = ms => new Promise(resolve => setTimeout(resolve, ms));
const KOK = path.resolve(__dirname, '..');
// v10.8.47: damga ve duyuru anahtari KAYNAKTAN okunur. Elle yazilmis sabit,
// damga yenilendiginde testi sessizce eski kullanici senaryosuna cevirirdi.
const KAYNAK_HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const YARDIM_DAMGASI = /const GH_YARDIM_DAMGASI = "([^"]+)"/.exec(KAYNAK_HTML)[1];
const DUYURU_ANAHTARI = /const GH_ACIK_TEMA_DUYURU_ANAHTAR = "([^"]+)"/.exec(KAYNAK_HTML)[1];
// v10.8.49: yenilik notu da kaynaktan okunur. Not doluysa rehberin ustunde TAM o
// metin gorunmeli; bossa kutu cizilmemeli (bayat duyuru gosterilmez).
const YENILIK_NOTU = /const GH_YARDIM_YENILIK = "([^"]*)"/.exec(KAYNAK_HTML)[1];
// v10.8.46 canlisindaki gercek eski degerler: bu cihazlarda bildirimler
// "gorulmus" sayildigi icin hic cikmiyordu (maintainer, 24.09.2026).
const ESKI_DAMGA = '2026-09-09-tema-v1';
// Yayimlanmis ortami olcmek icin: GH_HEDEF=https://test.rosesunweather.com/
const HEDEF = process.env.GH_HEDEF || 'yerel';
const ESKI_DUYURU_ANAHTARI = 'gh_duyuru_acik_tema';
const EKRAN_DIZINI = path.join(KOK, 'scratch', 'rehber_tema_ekranlar');

let toplamKontrol = 0;
const basarili = [];
const hatali = [];

function kontrol(ad, kosul, detay = '') {
  toplamKontrol += 1;
  if (kosul) {
    basarili.push(ad);
    console.log(`  ✓ ${ad}`);
  } else {
    hatali.push({ ad, detay });
    console.error(`  ✗ ${ad} -> ${detay}`);
  }
}

async function ekranAl(s, dosyaAdi, tamSayfa = false) {
  try {
    fs.mkdirSync(EKRAN_DIZINI, { recursive: true });
    const olcu = await s.ev(`({ w: document.documentElement.clientWidth, h: Math.min(document.documentElement.scrollHeight, 6000), vh: innerHeight })`);
    const r = await s.cdp('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: tamSayfa,
      clip: { x: 0, y: 0, width: olcu.w, height: tamSayfa ? olcu.h : olcu.vh, scale: 1 }
    });
    if (r && r.data) {
      fs.writeFileSync(path.join(EKRAN_DIZINI, `${dosyaAdi}.png`), Buffer.from(r.data, 'base64'));
    }
  } catch (e) {
    console.warn(`Ekran alma uyarısı (${dosyaAdi}):`, e.message);
  }
}

async function calistir() {
  console.log('=== v10.8.46 İLK AÇILIŞ REHBERİ VE AÇIK TEMA TESTİ BAŞLIYOR ===\n');

  // --------------------------------------------------------------------------
  // SENARYO 1: Temiz profil ilk ziyaret -> Rehber açılır -> Anladım -> Açık tema dene
  // --------------------------------------------------------------------------
  console.log('--- Senaryo 1: Temiz profil ilk ziyaret + Açık temayı dene ---');
  let s1 = await surucuBaslat({ hedef: HEDEF, kok: KOK });
  try {
    for (let i = 0; i < 30; i++) {
      const open = await s1.ev(`document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`);
      if (open) break;
      await bekle(200);
    }
    const durum1 = await s1.ev(`(() => ({
      helpOpen: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      hasSunIcon: !!document.querySelector('#ghHelpCard .bi-sun'),
      helpText: document.getElementById('ghHelpCard').innerText
    }))()`);

    kontrol('S1: İlk açılışta rehber (Nasıl kullanılır?) açık', durum1.helpOpen === true);
    kontrol('S1: Rehber açıkken tema tanıtım kartı KAPALI (üst üste binmez)', durum1.promoOpen === false);
    kontrol('S1: Rehber içinde Açık/Koyu tema maddesi ve güneş ikonu var', durum1.hasSunIcon === true && /Açık \/ Koyu/.test(durum1.helpText));
    kontrol('S1: Rehber düğmenin gerçek yerini söylüyor (sağ üst demiyor)', /Konum tuşunun solundaki tema düğmesinin/.test(durum1.helpText) && !/sağ üst/i.test(durum1.helpText));
    const yerlesim = await s1.ev(`(() => {
      const t = document.getElementById('ghThemeButton').getBoundingClientRect();
      const k = document.getElementById('locationBtn').getBoundingClientRect();
      return { temaSag: Math.round(t.right), konumSol: Math.round(k.left), ayniSira: t.top < k.bottom && k.top < t.bottom };
    })()`);
    kontrol('S1 (masaüstü): Tema düğmesi gerçekten Konum tuşunun hemen solunda', yerlesim.ayniSira && yerlesim.temaSag <= yerlesim.konumSol && yerlesim.konumSol - yerlesim.temaSag < 40, JSON.stringify(yerlesim));

    await ekranAl(s1, '01_s1_rehber_acik_temiz_profil');

    // Rehberi 'Anladım' butonuyla kapat
    await s1.ev(`document.getElementById('ghHelpOk').click()`);
    await bekle(300);

    const kapandiMi = await s1.ev(`!document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`);
    kontrol('S1: Anladım butonuna basılınca rehber kapandı', kapandiMi);

    // 0.5 saniye sonra henüz çıkmamış olmalı (1-2 saniye bekleme kuralı)
    await bekle(500);
    const erkenMi = await s1.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    kontrol('S1: Rehber kapandıktan 0.5s sonra henüz tema kartı gelmedi (erken açılma yok)', erkenMi === false);

    // 1.5s civarında (toplam ~1.8s) gelmeli
    for (let i = 0; i < 20; i++) {
      const open = await s1.ev(`document.getElementById('ghYenilikKarti')?.classList.contains('gh-gorunur')`);
      if (open) break;
      await bekle(200);
    }
    const durum1_promo = await s1.ev(`(() => ({
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      baslik: document.getElementById('ghYenilikBaslik').innerText,
      metin: document.querySelector('#ghYenilikKarti .gh-yk-metin').innerText,
      hasDene: !!document.getElementById('ghYenilikDene'),
      hasKoru: !!document.getElementById('ghYenilikKoru'),
      hasKapat: !!document.getElementById('ghYenilikKapat')
    }))()`);

    kontrol('S1: Rehber kapandıktan 1-2 saniye sonra tema kartı göründü', durum1_promo.promoOpen === true);
    kontrol('S1: Tema kartı başlığı doğru', /Yeni! Açık tema geldi/.test(durum1_promo.baslik));
    kontrol('S1: Tema kartı düğmenin gerçek yerini söylüyor (konum tuşunun solu)', /konum tuşunun solundaki tema düğmesinden/.test(durum1_promo.metin) && !/sağ üst/i.test(durum1_promo.metin), durum1_promo.metin);
    kontrol('S1: Kartta iki seçenek ve X butonu mevcut', durum1_promo.hasDene && durum1_promo.hasKoru && durum1_promo.hasKapat);

    await ekranAl(s1, '02_s1_tema_bildirimi_gorundu');

    // 'Açık temayı dene' butonuna tıkla
    await s1.ev(`document.getElementById('ghYenilikDene').click()`);
    await bekle(300);

    const sonuc1 = await s1.ev(`(() => ({
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      scheme: document.documentElement.getAttribute('data-scheme'),
      ls_scheme: localStorage.getItem('gh_color_scheme'),
      ls_duyuru: localStorage.getItem(${JSON.stringify(DUYURU_ANAHTARI)}),
      ls_yardim: localStorage.getItem('gh_yardim_gorulen')
    }))()`);

    kontrol('S1: Açık temayı dene tıklanınca kart kapandı', sonuc1.promoOpen === false);
    kontrol('S1: Görünüm açık temaya (light) geçti', sonuc1.scheme === 'light' && sonuc1.ls_scheme === 'light');
    kontrol('S1: Tema duyurusu ve yardım rehberi görüldü olarak kaydedildi', sonuc1.ls_duyuru === '1' && !!sonuc1.ls_yardim);

    await ekranAl(s1, '03_s1_acik_tema_aktif');

    // Yenileme testi: sayfa yenilenince ne rehber ne tema kartı açılmamalı
    await s1.ev(`location.reload()`);
    await bekle(3000);
    const yenilemeSonuc = await s1.ev(`(() => ({
      helpOpen: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      scheme: document.documentElement.getAttribute('data-scheme')
    }))()`);

    kontrol('S1: Sayfa yenilendiğinde rehber TEKRAR AÇILMADI', yenilemeSonuc.helpOpen === false);
    kontrol('S1: Sayfa yenilendiğinde tema bildirimi TEKRAR AÇILMADI', yenilemeSonuc.promoOpen === false);
    kontrol('S1: Sayfa yenilendiğinde seçilen açık tema korundu', yenilemeSonuc.scheme === 'light');
  } finally {
    await s1.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 2: Rehberi X ile kapatma -> Mevcut temamı koru
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 2: Rehberi X ile kapatma + Mevcut temamı koru ---');
  let s2 = await surucuBaslat({ hedef: HEDEF, kok: KOK });
  try {
    await bekle(2500);
    // X butonuyla kapat
    await s2.ev(`document.getElementById('ghHelpClose').click()`);
    await bekle(1600); // 1.5s bekleme

    const promoGorundu = await s2.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    kontrol('S2: Rehber X ile kapatılınca da 1.5s sonra tema bildirimi geldi', promoGorundu === true);

    // 'Mevcut temamı koru' butonuna tıkla
    await s2.ev(`document.getElementById('ghYenilikKoru').click()`);
    await bekle(300);

    const sonuc2 = await s2.ev(`(() => ({
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      scheme: document.documentElement.getAttribute('data-scheme'),
      ls_scheme: localStorage.getItem('gh_color_scheme'),
      ls_duyuru: localStorage.getItem(${JSON.stringify(DUYURU_ANAHTARI)})
    }))()`);

    kontrol('S2: Mevcut temamı koru tıklanınca kart kapandı', sonuc2.promoOpen === false);
    kontrol('S2: Tema tercihi koyu kaldı (değiştirilmedi)', sonuc2.scheme === 'dark' && sonuc2.ls_scheme === null);
    kontrol('S2: Duyuru anahtarı kaydedildi', sonuc2.ls_duyuru === '1');
  } finally {
    await s2.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 3: Rehberi Escape ile kapatma -> Tema kartını X ile kapatma
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 3: Escape ile kapatma + Tema kartını X ile kapatma ---');
  let s3 = await surucuBaslat({ hedef: HEDEF, kok: KOK });
  try {
    await bekle(2500);
    // Escape tuşu
    await s3.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await bekle(1600);

    const promoGorundu = await s3.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    kontrol('S3: Rehber Escape ile kapatılınca tema bildirimi geldi', promoGorundu === true);

    // Tema kartını X butonuyla kapat
    await s3.ev(`document.getElementById('ghYenilikKapat').click()`);
    await bekle(300);

    const sonuc3 = await s3.ev(`(() => ({
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      scheme: document.documentElement.getAttribute('data-scheme'),
      ls_duyuru: localStorage.getItem(${JSON.stringify(DUYURU_ANAHTARI)})
    }))()`);

    kontrol('S3: Tema kartı X ile kapatılınca kapandı', sonuc3.promoOpen === false);
    kontrol('S3: Tema koyu kaldı', sonuc3.scheme === 'dark');
    kontrol('S3: Duyuru anahtarı kaydedildi', sonuc3.ls_duyuru === '1');
  } finally {
    await s3.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 4: Rehberi uzun süre açık tutma (Zaman aşımı veya sızma olmamalı)
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 4: Rehberi uzun süre açık tutma ---');
  let s4 = await surucuBaslat({ hedef: HEDEF, kok: KOK });
  try {
    await bekle(2500);
    // 6 saniye bekle
    await bekle(6000);
    const durum4_beklerken = await s4.ev(`(() => ({
      helpOpen: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')
    }))()`);

    kontrol('S4: 8.5 saniye sonra rehber hâlâ açık ve tema kartı ASLA sızmadı', durum4_beklerken.helpOpen === true && durum4_beklerken.promoOpen === false);

    // Şimdi kapat
    await s4.ev(`document.getElementById('ghHelpOk').click()`);
    await bekle(1600);

    const durum4_sonra = await s4.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    kontrol('S4: Rehber ne kadar geç kapanırsa kapansın, kapandıktan 1.5s sonra tema kartı açıldı', durum4_sonra === true);
  } finally {
    await s4.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 5: Manuel rehber açılışı (Butondan açılıp kapanınca tema kartı tetiklenmez)
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 5: Manuel rehber açılışı ---');
  let s5 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    oncedenEnjekte: `
      localStorage.setItem('gh_yardim_gorulen', ${JSON.stringify(YARDIM_DAMGASI)});
      localStorage.setItem(${JSON.stringify(DUYURU_ANAHTARI)}, '1');
    `
  });
  try {
    await bekle(2000);
    // Otomatik hiçbir şey açılmamış olmalı
    const baslangic = await s5.ev(`(() => ({
      helpOpen: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),
      promoOpen: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')
    }))()`);
    kontrol('S5: Daha önce görmüş kullanıcıda açılışta kartlar açılmadı', baslangic.helpOpen === false && baslangic.promoOpen === false);

    // Butondan manuel aç
    await s5.ev(`document.getElementById('ghHelpButton').click()`);
    await bekle(300);
    const manuelAcik = await s5.ev(`document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`);
    kontrol('S5: Nasıl kullanılır butonuna basılınca rehber açıldı', manuelAcik === true);

    // Rehberi kapat
    await s5.ev(`document.getElementById('ghHelpClose').click()`);
    await bekle(2500); // 2.5 saniye bekle

    const sonraDurum = await s5.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    kontrol('S5: Manuel açılan rehber kapatılınca otomatik tema bildirimi TETİKLENMEDİ', sonraDurum === false);
  } finally {
    await s5.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 6: Eski kullanıcı (Rehberi tamamlamış, açık tema tanıtımını görmemiş)
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 6: Eski kullanıcı (Rehber görülmüş, tema tanıtımı görülmemiş) ---');
  let s6 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    oncedenEnjekte: `
      localStorage.setItem('gh_yardim_gorulen', ${JSON.stringify(YARDIM_DAMGASI)});
      // guncel duyuru anahtari YOK
    `
  });
  try {
    await bekle(1000);
    const ilk = await s6.ev(`document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`);
    kontrol('S6: Eski kullanıcıya rehber zorla tekrar açılmadı', ilk === false);

    // Açılış işlemleri tamamlanınca (~2000ms gecikme) tema kartı açılmalı
    await bekle(1800);
    const temaKartAcik = await s6.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    kontrol('S6: Açık tema tanıtımını görmemiş eski kullanıcıya açılışta doğrudan tema kartı gösterildi', temaKartAcik === true);

    await ekranAl(s6, '04_s6_eski_kullanici_tema_karti');
  } finally {
    await s6.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 7: Önceden kayıtlı tema tercihleri korunmalı (Açık, Koyu, Sistem)
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 7: Kayıtlı tema tercihleri korunmalı ---');
  let s7 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    oncedenEnjekte: `
      localStorage.setItem('gh_color_scheme', 'system');
      localStorage.setItem('gh_theme_preference', 'winter');
    `
  });
  try {
    await bekle(2000);
    const ayarlar = await s7.ev(`(() => ({
      schemePref: localStorage.getItem('gh_color_scheme'),
      themePref: localStorage.getItem('gh_theme_preference')
    }))()`);
    kontrol('S7: Kayıtlı Sistem tema tercihi korundu', ayarlar.schemePref === 'system');
    kontrol('S7: Kayıtlı Kış mevsimi tercihi korundu', ayarlar.themePref === 'winter');
  } finally {
    await s7.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 8: Dil desteği (EN & DE)
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 8: İngilizce ve Almanca dil doğrulaması ---');
  let s8 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    dil: 'en',
    oncedenEnjekte: `localStorage.setItem('language', 'en');`
  });
  try {
    await bekle(2500);
    const enDurum = await s8.ev(`(() => ({
      helpTitle: document.getElementById('ghHelpTitle').innerText,
      helpCard: document.getElementById('ghHelpCard').innerText
    }))()`);
    kontrol('S8 (EN): Rehber başlığı İngilizce', /How it works/i.test(enDurum.helpTitle));
    kontrol('S8 (EN): Rehber içinde Light / Dark appearance İngilizce çevrildi', /Light \/ Dark appearance/i.test(enDurum.helpCard));

    // Kapat
    await s8.ev(`document.getElementById('ghHelpOk').click()`);
    await bekle(1600);

    const enPromo = await s8.ev(`(() => ({
      title: document.getElementById('ghYenilikBaslik').innerText,
      metin: document.querySelector('#ghYenilikKarti .gh-yk-metin').innerText,
      dene: document.getElementById('ghYenilikDene').innerText,
      koru: document.getElementById('ghYenilikKoru').innerText
    }))()`);

    kontrol('S8 (EN): Tema kartı başlığı İngilizce', /New! Light theme is here/i.test(enPromo.title));
    kontrol('S8 (EN): Tema kartı metni İngilizce ve düğmenin yerini doğru veriyor', /left of the Location button/i.test(enPromo.metin), enPromo.metin);
    kontrol('S8 (EN): Butonlar İngilizce', /Try the light theme/i.test(enPromo.dene) && /Keep my current theme/i.test(enPromo.koru));
    await ekranAl(s8, '05_s8_en_tema_karti');
  } finally {
    await s8.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 9: Mobil (390×844) Boyutu Uyumluluğu
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 9: Mobil ekran boyutu uyumluluğu ---');
  let s9 = await surucuBaslat({ hedef: HEDEF, kok: KOK });
  try {
    // Viewport ayarla
    await s9.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await bekle(2500);

    // Rehberi kapat
    await s9.ev(`document.getElementById('ghHelpOk').click()`);
    await bekle(1600);

    const mobilOlcu = await s9.ev(`(() => {
      const k = document.getElementById('ghYenilikKarti').getBoundingClientRect();
      const ustuste = ['conditionText', 'currentIcon', 'conditionSemanticNote', 'lightningNotice', 'statusBox'].filter(id => {
        const e = document.getElementById(id); if (!e) return false; const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
        const h = e.getBoundingClientRect(); if (h.width < 1 || h.height < 1) return false;
        return !(k.bottom <= h.top || k.top >= h.bottom || k.right <= h.left || k.left >= h.right);
      });
      const dene = document.getElementById('ghYenilikDene').getBoundingClientRect();
      const koru = document.getElementById('ghYenilikKoru').getBoundingClientRect();
      return {
        kartGenislik: Math.round(k.width),
        kartYukseklik: Math.round(k.height),
        kartUst: Math.round(k.top),
        vh: innerHeight,
        kesisir: ustuste.length > 0,
        ustuste,
        deneYukseklik: Math.round(dene.height),
        koruYukseklik: Math.round(koru.height)
      };
    })()`);

    kontrol('S9 (Mobil): Tema kartı ekrana sığıyor (<=390 px)', mobilOlcu.kartGenislik <= 390 && mobilOlcu.kartGenislik >= 300);
    kontrol('S9 (Mobil): Kart kritik hava durumu ve durum uyarılarının üstüne binmiyor', mobilOlcu.kesisir === false, JSON.stringify(mobilOlcu.ustuste));
    kontrol('S9 (Mobil): Kart ekranın üst/orta kısmını kapatmıyor (üst %70 görünür)', mobilOlcu.kartUst >= mobilOlcu.vh * 0.7);
    kontrol('S9 (Mobil): Buton dokunma alanları erişilebilir (yükseklik >= 38px)', mobilOlcu.deneYukseklik >= 38 && mobilOlcu.koruYukseklik >= 38);

    await ekranAl(s9, '06_s9_mobil_tema_karti_390');

    const mobilYer = await s9.ev(`(() => {
      const t = document.getElementById('ghThemeButton').getBoundingClientRect();
      const k = document.getElementById('locationBtn').getBoundingClientRect();
      return { temaSag: Math.round(t.right), konumSol: Math.round(k.left), ayniSira: t.top < k.bottom && k.top < t.bottom };
    })()`);
    kontrol('S9 (Mobil): Tema düğmesi gerçekten Konum tuşunun hemen solunda', mobilYer.ayniSira && mobilYer.temaSag <= mobilYer.konumSol && mobilYer.konumSol - mobilYer.temaSag < 40, JSON.stringify(mobilYer));
  } finally {
    await s9.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 10: Almanca (başlıkta vaat edilen ama S8'de koşulmayan dil)
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 10: Almanca rehber ve tema kartı ---');
  let s10 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    dil: 'de',
    oncedenEnjekte: `localStorage.setItem('gercek_hava_language', 'de');`
  });
  try {
    for (let i = 0; i < 30; i++) {
      if (await s10.ev(`document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`)) break;
      await bekle(200);
    }
    const deRehber = await s10.ev(`document.getElementById('ghHelpCard').innerText`);
    kontrol('S10 (DE): Rehberde Açık/Koyu maddesi Almanca ve düğmenin yerini doğru veriyor', /Helle \/ Dunkle Darstellung/.test(deRehber) && /links neben der Standort-Taste/.test(deRehber), deRehber.slice(0, 300));
    kontrol('S10 (DE): Rehberde Türkçe tema cümlesi kalmadı', !/Açık \/ Koyu görünüm|tema düğmesi/.test(deRehber));
    await s10.ev(`document.getElementById('ghHelpOk').click()`);
    for (let i = 0; i < 20; i++) {
      if (await s10.ev(`document.getElementById('ghYenilikKarti')?.classList.contains('gh-gorunur')`)) break;
      await bekle(200);
    }
    const dePromo = await s10.ev(`(() => ({
      acik: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      metin: document.getElementById('ghYenilikKarti').innerText
    }))()`);
    kontrol('S10 (DE): Tema kartı Almanca geldi', dePromo.acik && /Neu! Das helle Design ist da/.test(dePromo.metin) && /links neben der Standort-Taste/.test(dePromo.metin) && /Helles Design testen/.test(dePromo.metin), dePromo.metin);
  } finally {
    await s10.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 11: v10.8.46 canlısından kalan eski kullanıcı (maintainer'in cihazları)
  // Eski damga + eski "görüldü" anahtarı + açıkça Koyu + Kış mevsimi.
  // Rehber bir kez açılmalı, bayat "bu güncellemede yeni" kutusu çizilmemeli,
  // kapatınca tema kartı gelmeli, tercihler korunmalı, yenilemede tekrarlamamalı.
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 11: v10.8.46 eski kullanıcısı (koyu seçmiş) ---');
  let s11 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    oncedenEnjekte: `if (!sessionStorage.getItem('s11_kuruldu')) {
      sessionStorage.setItem('s11_kuruldu', '1');
      localStorage.setItem('gh_yardim_gorulen', ${JSON.stringify(ESKI_DAMGA)});
      localStorage.setItem(${JSON.stringify(ESKI_DUYURU_ANAHTARI)}, '1');
      localStorage.setItem('gh_color_scheme', 'dark');
      localStorage.setItem('gh_theme_preference', 'winter');
    }`
  });
  try {
    kontrol('S11: Kaynakta damga yenilenmiş (eski cihazlar yeniden görsün)', YARDIM_DAMGASI !== ESKI_DAMGA && DUYURU_ANAHTARI !== ESKI_DUYURU_ANAHTARI, `${YARDIM_DAMGASI} / ${DUYURU_ANAHTARI}`);
    let rehberAcik = false;
    for (let i = 0; i < 30 && !rehberAcik; i++) {
      rehberAcik = await s11.ev(`document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`);
      if (!rehberAcik) await bekle(200);
    }
    const r11 = await s11.ev(`(() => ({
      yenilikKutusuGizli: document.getElementById('ghHelpNewsBox')?.classList.contains('hidden') !== false,
      yenilikMetni: (document.getElementById('ghHelpNews')?.textContent || '').trim(),
      kart: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')
    }))()`);
    kontrol('S11: Eski kullanıcıya rehber bir kez daha açıldı', rehberAcik === true);
    if (YENILIK_NOTU.trim()) {
      kontrol('S11: "Bu güncellemede yeni" kutusu GÜNCEL notla çizildi (bayat mevsim duyurusu değil)',
        r11.yenilikKutusuGizli === false && r11.yenilikMetni === YENILIK_NOTU && !/Mevsim Teması/.test(r11.yenilikMetni), JSON.stringify(r11));
    } else {
      kontrol('S11: Bayat "bu güncellemede yeni" (mevsim teması) kutusu çizilmedi', r11.yenilikKutusuGizli === true);
    }
    kontrol('S11: Rehber açıkken tema kartı üst üste binmedi', r11.kart === false);
    await s11.ev(`document.getElementById('ghHelpOk').click()`);
    let kartGeldi = false;
    for (let i = 0; i < 20 && !kartGeldi; i++) {
      await bekle(200);
      kartGeldi = await s11.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    }
    kontrol('S11: Rehber kapanınca eski kullanıcıya tema kartı geldi', kartGeldi === true);
    await s11.ev(`document.getElementById('ghYenilikKoru').click()`);
    await bekle(300);
    await s11.ev(`(() => { setTimeout(() => location.reload(), 30); return 1; })()`);
    await bekle(1500);
    for (let i = 0; i < 40; i++) {
      const hazir = await s11.ev(`(() => { try { return document.readyState === 'complete' && typeof getWeather === 'function'; } catch (e) { return false; } })()`);
      if (hazir === true) break;
      await bekle(250);
    }
    await bekle(5000);
    const y11 = await s11.ev(`(() => ({
      rehber: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),
      kart: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      sema: document.documentElement.getAttribute('data-scheme'),
      semaDepo: localStorage.getItem('gh_color_scheme'),
      mevsim: localStorage.getItem('gh_theme_preference'),
      damga: localStorage.getItem('gh_yardim_gorulen'),
      duyuru: localStorage.getItem(${JSON.stringify(DUYURU_ANAHTARI)})
    }))()`);
    kontrol('S11: Yenilemede rehber ve kart tekrar çıkmadı (bir defalık)', y11.rehber === false && y11.kart === false, JSON.stringify(y11));
    kontrol('S11: Koyu tercih ve Kış mevsimi korundu', y11.sema === 'dark' && y11.semaDepo === 'dark' && y11.mevsim === 'winter', JSON.stringify(y11));
    kontrol('S11: Yeni damga ve yeni duyuru anahtarı kaydedildi', y11.damga === YARDIM_DAMGASI && y11.duyuru === '1', JSON.stringify(y11));
  } finally {
    await s11.kapat();
  }

  // --------------------------------------------------------------------------
  // SENARYO 12: v10.8.46 eski kullanıcısı, daha önce Açık seçmiş
  // Kart yine bir kez gelir ama "Mevcut temamı koru" açık temayı bozmamalı.
  // --------------------------------------------------------------------------
  console.log('\n--- Senaryo 12: v10.8.46 eski kullanıcısı (açık seçmiş) ---');
  let s12 = await surucuBaslat({
    hedef: HEDEF,
    kok: KOK,
    oncedenEnjekte: `if (!sessionStorage.getItem('s12_kuruldu')) {
      sessionStorage.setItem('s12_kuruldu', '1');
      localStorage.setItem('gh_yardim_gorulen', ${JSON.stringify(ESKI_DAMGA)});
      localStorage.setItem(${JSON.stringify(ESKI_DUYURU_ANAHTARI)}, '1');
      localStorage.setItem('gh_color_scheme', 'light');
    }`
  });
  try {
    for (let i = 0; i < 30; i++) {
      if (await s12.ev(`document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`)) break;
      await bekle(200);
    }
    await s12.ev(`document.getElementById('ghHelpClose').click()`);
    let kartGeldi = false;
    for (let i = 0; i < 20 && !kartGeldi; i++) {
      await bekle(200);
      kartGeldi = await s12.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    }
    kontrol('S12: Açık seçmiş eski kullanıcıya da kart bir kez geldi', kartGeldi === true);
    await s12.ev(`document.getElementById('ghYenilikKoru').click()`);
    await bekle(300);
    const d12 = await s12.ev(`({ sema: document.documentElement.getAttribute('data-scheme'), depo: localStorage.getItem('gh_color_scheme') })`);
    kontrol('S12: "Mevcut temamı koru" açık tercihi bozmadı', d12.sema === 'light' && d12.depo === 'light', JSON.stringify(d12));
  } finally {
    await s12.kapat();
  }

  console.log(`\n======================================================`);
  console.log(`SONUÇ: ${basarili.length} / ${toplamKontrol} KONTROL BAŞARILI`);
  if (hatali.length > 0) {
    console.error(`Hatalar:`, hatali);
    process.exit(1);
  } else {
    console.log(`Tüm senaryolar eksiksiz geçti!`);
  }
}

calistir().catch(err => {
  console.error('Kritik test hatası:', err);
  process.exit(1);
});
