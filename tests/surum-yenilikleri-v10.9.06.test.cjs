// v10.9.06 surum yenilikleri paneli (yuksek kaliteli ses duyurusu; v10.9.04 bileseni) + kilavuz maddeleri — TARAYICISIZ.
// Uretim fonksiyonlari index.html'den cikarilip vm icinde sahte DOM + sahte localStorage +
// sahte zamanlayicilarla calistirilir.
//   A. Statik sozlesme: kart bileseni, ortak CSS listesi, kurulum sirasi, oncelik satirlari,
//      anahtar, 4 dilde metin (TR kaynak + EN/DE UI_EXACT + RU sozluk), kilavuz maddesi.
//   B. Gosterim mantigi: eski kullanici bir kez gorur; kapatinca bir daha yok (yenileme / PWA
//      yeniden acilis = yeni ortam ayni depo); dil degisimi tetiklemez; ilk ziyaretci gormez;
//      Rusca/takip acilisinda sonraki acilisa kalir; bekleme kosullari; depo yazilamazsa gosterilmez;
//      sonraki surum anahtari bu anahtardan bagimsiz; sesli okuma baslatilmaz, izin istenmez.
//   v10.9.06: Ses Ayarlarina Git -> panel kapanir, Seslendirme Ayarlari acilir + kaydirilir + odaklanir,
//      ses indirmesi baslamaz; hareket azaltma; v10.9.04 u kapatmis kullanici yeni paneli bir kez gorur.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { extractFunction } = require('./lib/source-functions.cjs');

const KOK = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const RU = fs.readFileSync(path.join(KOK, 'i18n-ru.js'), 'utf8');

let kontrol = 0;
const hatalar = [];
const dogrula = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const esit = (g, b, m) => dogrula(g === b, `${m}\n      beklenen: ${JSON.stringify(b)}\n      gelen   : ${JSON.stringify(g)}`);

const ANAHTAR = 'rsw_whatsnew_v10.9.06';
// TR metin maintainer'den (02.11.2026), birebir.
const METIN = {
  baslik: "RoseSun Weather'da Yenilikler",
  sesB: 'Yeni: Yüksek Kaliteli Seslendirme',
  p1: 'Artık hava durumu özetlerini daha doğal seslerle dinleyebilirsiniz! Türkçe, İngilizce ve Almanca için yüksek kaliteli ses seçenekleri eklendi.',
  p2: 'Yeni sesleri denemek için sayfanın en altındaki ⚙️ Seslendirme Ayarları bölümünü açın.',
  p3: 'Yüksek kaliteli ses isteğe bağlıdır. İlk kullanımda seçilen ses için gerekli dosyalar cihazınıza indirilir ve konuşma cihazınızda oluşturulur. Rusçada standart seslendirme kullanılmaya devam eder.'
};
const GIT = 'Ses Ayarlarına Git';

// ---------------------------------------------------------------- A. statik sozlesme
const kartBas = HTML.indexOf('<div id="ghSurumYenilikKarti"');
const kartHtml = HTML.slice(kartBas, HTML.indexOf('<!-- v10.8.75: Gelecek', kartBas));
dogrula(kartBas > 0 && kartHtml.length > 500, 'panel HTML dilimi');
dogrula(/role="dialog" aria-modal="false"/.test(kartHtml), 'panel sayfayi kilitlemez (aria-modal=false)');
dogrula(/id="ghSurumYenilikKapat" type="button" class="gh-yk-kapat" aria-label="Kapat"/.test(kartHtml), 'kapat (×) dugmesi');
dogrula(/id="ghSurumYenilikSesAyarlari" type="button" class="gh-yk-dugme gh-yk-birincil"><span data-gh-i18n>Ses Ayarlarına Git<\/span>/.test(kartHtml), 'birincil dugme: Ses Ayarlarina Git');
dogrula(/id="ghSurumYenilikTamam" type="button" class="gh-yk-dugme gh-yk-ikincil"><span data-gh-i18n>Kapat<\/span>/.test(kartHtml), 'ikincil dugme: Kapat');
dogrula(kartHtml.indexOf('ghSurumYenilikSesAyarlari') < kartHtml.indexOf('id="ghSurumYenilikTamam"'), 'dugme sirasi: Ses Ayarlarina Git, Kapat');
dogrula(!kartHtml.includes('ghSurumYenilikKilavuz') && !HTML.includes('"ghSurumYenilikKilavuz"'), 'eski Nasil kullanilir dugmesi kalmadi');
dogrula((kartHtml.match(/<li class="gh-sy-madde">/g) || []).length === 1, 'panelde tek madde (yuksek kaliteli ses)');
for (const [ad, m] of Object.entries(METIN)) dogrula(kartHtml.includes(`data-gh-i18n>${m}</`), `panel TR metni: ${ad}`);
dogrula(kartHtml.includes('<span class="gh-sy-ikon" aria-hidden="true">🔊</span>') && !kartHtml.includes('🕒'), 'madde simgesi 🔊 (aria-hidden span); eski 24 saat maddesi yok');
dogrula(!/ghSesli|speechSynthesis|ghPiperSes|kurulumBaslat/.test(kartHtml), 'panel sesli okumaya ve ses kurulumuna dokunmaz');
dogrula(/Türkçe, İngilizce ve Almanca/.test(METIN.p1) && !/Rusça/.test(METIN.p1) && /Rusçada standart seslendirme/.test(METIN.p3), 'TR: Rusca icin yuksek kaliteli ses vaadi yok');
// v10.9.13 Cikolata, v10.9.15 Uygulama olarak yukle karti ayni ortak listeye katildi.
const ortak = ':is(#ghYenilikKarti, #ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti, #ghRuscaDuyuruKarti, #ghSurumYenilikKarti, #ghCikolataDuyuruKarti, #ghPwaYukleKarti)';
dogrula(HTML.split(ortak).length - 1 === 24, `ortak kart CSS listesine 24 kuralda katildi (${HTML.split(ortak).length - 1})`);
dogrula(!HTML.includes(':is(#ghYenilikKarti, #ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti, #ghRuscaDuyuruKarti)'), 'eski 4lu liste kalmadi');
const sira = ['ghYardimKur();', 'ghSurumYenilikleriKur();', 'ghRuscaDuyurusuKur();', 'ghSosyalTakipKur();', 'ghAcikTemaDuyurusuKur();', 'ghGelecekDuyurusuKur();', 'ghGecmisDuyurusuKur();']
  .map(x => HTML.indexOf('\n' + x));
dogrula(sira.every((v, i) => v > 0 && (i === 0 || v > sira[i - 1])), `kurulum sirasi rehber -> YENILIKLER -> Rusca -> takip -> acik tema -> Gelecek -> Gecmis (${sira})`);
// v10.9.13: Cikolata duyurusu da panelin acilisinda kurulmaz (6. satir).
dogrula((HTML.match(/if \(window\.__ghSurumYenilikBuAcilista\) return/g) || []).length === 6, 'Rusca / takip / acik tema / Gelecek / Gecmis / Cikolata panelin acilisinda kurulmaz (6 satir)');
dogrula(HTML.includes(`const GH_SURUM_YENILIK_ANAHTAR = "${ANAHTAR}";`), 'surume ozgu anahtar');
const fonkAdlari = ['ghSurumYenilikBekliyorMu', 'ghSurumYenilikIsaretle', 'ghSurumYenilikDepoYazilabilirMi', 'ghSurumYenilikAcikMi',
  'ghSurumYenilikGizle', 'ghSurumYenilikSesAyarlarinaGit', 'ghSurumYenilikTetikle', 'ghSurumYenilikleriKur'];
const fonklar = fonkAdlari.map(a => extractFunction(HTML, a)).join('\n');
dogrula(!/geolocation|Notification|requestPermission|getUserMedia|ghSesli|speechSynthesis|ghPiperSes|kurulumBaslat|Worker|fetch\(|caches/.test(fonklar), 'panel mantigi izin istemez, sesli okumayi ve ses indirmesini baslatmaz');
const git = extractFunction(HTML, 'ghSurumYenilikSesAyarlarinaGit');
dogrula(/prefers-reduced-motion: reduce/.test(git) && /behavior: azalt \? "auto" : "smooth"/.test(git) && /kutu\.open = true/.test(git) && /focus\(\{ preventScroll: true \}\)/.test(git), 'Ses Ayarlarina Git: bolumu acar, hareket azaltmaya uyar, odak tasir');
dogrula(!/language|activeLanguage/.test(fonklar), 'panel mantigi dile bagli degil (dil degisimi tetiklemez)');
// 4 dil
const enBlok = HTML.slice(HTML.indexOf('/* v10.9.06 — sürüm yenilikleri paneli'), HTML.indexOf('/* v10.8.49 — yenilik notu'));
dogrula(enBlok.length > 1000, 'v10.9.06 sozluk blogu');
for (const eski of ['Sesli Hava Durumu', '24 Saatlik Tahmin Yenilendi']) dogrula(!HTML.includes(JSON.stringify(eski) + ':') && !RU.includes(JSON.stringify(eski) + ':'), `eski panel cevirisi kaldirildi: ${eski}`);
const kilavuz2 = (HTML.match(/<p data-gh-i18n>(Yüksek kaliteli ses: [^\n]*?)<\/p>/) || [])[1];
dogrula(!!kilavuz2 && /varsayılan olarak cihazının ya da tarayıcının sesiyle/.test(kilavuz2) && /<b>⚙️ Seslendirme Ayarları<\/b>/.test(kilavuz2) && /<b>Yüksek kaliteli ses<\/b>/.test(kilavuz2)
  && /<b>Uygula<\/b>/.test(kilavuz2) && /bir kez indirilir/.test(kilavuz2) && /tamamen cihazında oluşturulur/.test(kilavuz2) && /Rusçada standart ses/.test(kilavuz2) && /standart sesle okunur/.test(kilavuz2),
  'kilavuz yuksek kaliteli ses maddesi: varsayilan ses, yer, gercek etiketler, indirme, cihazda, Rusca, geri donus');
const kilavuzSira = [HTML.indexOf('<p data-gh-i18n>Sesli hava durumu: '), HTML.indexOf('<p data-gh-i18n>Yüksek kaliteli ses: ')];
dogrula(kilavuzSira[0] > 0 && kilavuzSira[1] > kilavuzSira[0] && kilavuzSira[1] - kilavuzSira[0] < 2000, 'yeni madde sesli okuma maddesinin hemen altinda');
// Gercek etiketler: kilavuz her dilde ses ayarlari modulunun (PK_METIN) gosterdigi etiketi kullanir
const pkMetin = HTML.slice(HTML.indexOf('const PK_METIN = {'), HTML.indexOf('const pk = {', HTML.indexOf('const PK_METIN = {')));
const sozluk = vm.runInNewContext(`(${pkMetin.replace('const PK_METIN = ', '').replace(/;\s*$/, '')})`);
const kilavuzTr = (HTML.match(/<p data-gh-i18n>(Sesli hava durumu: [^<]*<b>[^<]*<\/b>[^<]*)<\/p>/) || [])[1];
dogrula(!!kilavuzTr && kilavuzTr.includes('Şu an → Günlük özet → 7 gün'), 'kilavuz maddesi: sira Su an -> Gunluk -> 7 gun');
dogrula(!!kilavuzTr && /hoparlör simgesine/.test(kilavuzTr) && /durur/.test(kilavuzTr) && /uygulamanın dilidir/.test(kilavuzTr) && /cihazına ve tarayıcına/.test(kilavuzTr),
  'kilavuz: yer, dinle/durdur, uygulama dili, cihaz/tarayici sesleri');
const kilavuzCeviri = { en: (enBlok.split('UI_EXACT.de')[0].match(/"Yüksek kaliteli ses: [^"]*": ("[^\n]*?"),?\n/) || [])[1], de: (enBlok.split('UI_EXACT.de')[1].match(/"Yüksek kaliteli ses: [^"]*": ("[^\n]*?"),?\n/) || [])[1],
  ru: (RU.match(/"Yüksek kaliteli ses: [^"]*": ("[^\n]*?"),?\n/) || [])[1] };
for (const d of ['en', 'de', 'ru']) {
  const k = kilavuzCeviri[d] ? JSON.parse(kilavuzCeviri[d].replace(/,$/, '')) : '';
  dogrula(k.includes(`<b>⚙️ ${sozluk[d].baslik}</b>`) && k.includes(`<b>${sozluk[d].piper}</b>`) && k.includes(`<b>${sozluk[d].uygula}</b>`), `${d}: kilavuz ekrandaki gercek etiketleri verir (${sozluk[d].baslik} / ${sozluk[d].piper} / ${sozluk[d].uygula})`);
}
dogrula(kilavuz2.includes(`<b>⚙️ ${sozluk.tr.baslik}</b>`) && kilavuz2.includes(`<b>${sozluk.tr.piper}</b>`) && kilavuz2.includes(`<b>${sozluk.tr.uygula}</b>`), 'tr: kilavuz ekrandaki gercek etiketleri verir');
const ruPanel = (RU.match(/"Artık hava durumu özetlerini[^"]*": ("[^"]*")/) || [])[1] || '';
dogrula(/турецкого, английского и немецкого/.test(ruPanel) && !/русск/.test(ruPanel), 'RU panel: yuksek kaliteli ses listesinde Rusca yok');
dogrula(/"Для русского языка по-прежнему используется стандартная озвучка\."/.test(RU.match(/"Yüksek kaliteli ses isteğe bağlıdır[^\n]*/)[0].replace(/^.*": "/, '"').replace(/",?$/, '"').replace(/^"[^"]*\. (Для)/, '"$1')), 'RU panel: Rusca standart ses bilgisi');
const anahtarlar = [...Object.values(METIN), kilavuzTr, kilavuz2, GIT];
for (const k of anahtarlar) {
  const kod = JSON.stringify(k);
  const enSay = enBlok.split(kod + ':').length - 1;
  dogrula(enSay === 2, `EN+DE ceviri var: ${k.slice(0, 40)} (${enSay})`);
  dogrula(RU.includes(kod + ':'), `RU ceviri var: ${k.slice(0, 40)}`);
}
dogrula(/"What's new in RoseSun Weather"/.test(enBlok) && /"Neu in RoseSun Weather"/.test(enBlok) && RU.includes('"Что нового в RoseSun Weather"'), 'panel basligi 3 dilde');
dogrula(enBlok.includes('<b>Now → Daily summary → 7 days</b>') && enBlok.includes('<b>Jetzt → Tageszusammenfassung → 7 Tage</b>') && RU.includes('<b>Сейчас → Сводка на день → 7 дней</b>'), 'kilavuz sirasi 3 dilde');
dogrula(!/GH_YARDIM_DAMGASI = "(?!2026-09-25-15-gun-v1")/.test(HTML), 'GH_YARDIM_DAMGASI artirilmadi (tum rehber yeniden acilmaz)');

// ---------------------------------------------------------------- B. davranis (vm)
function sinifListesi(baslangic = []) {
  const s = new Set(baslangic);
  return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c) };
}
function ogeYap(id, siniflar = []) {
  const oz = {}; const din = {};
  return {
    id, classList: sinifListesi(siniflar), oz, din,
    setAttribute(k, v) { oz[k] = String(v); }, getAttribute(k) { return oz[k] ?? null; },
    addEventListener(t, f) { (din[t] = din[t] || []).push(f); },
    tetikle(t) { (din[t] || []).forEach(f => f({ type: t })); }
  };
}
function ortam({ depo = {}, ilkZiyaret = false, rusca = false, takip = false, depoBozuk = false, gorunurluk = 'visible', azalt = false } = {}) {
  let saat = 0;
  const zamanlayicilar = [];
  const ogeler = Object.fromEntries(['ghSurumYenilikKarti', 'ghSurumYenilikTamam', 'ghSurumYenilikKapat', 'ghSurumYenilikSesAyarlari',
    'appCardStack', 'ghHelpOverlay', 'ghRuscaDuyuruKarti', 'ghYenilikKarti', 'ghGecmisDuyuruKarti', 'ghGelecekDuyuruKarti',
    'ghSesAyarlari', 'ghSesAyarlariKutu', 'ghSesAyarlariBaslik']
    .map(id => [id, ogeYap(id)]));
  const kayit = { kaydir: [], odak: [], kurulum: 0 };
  ogeler.ghSesAyarlari.scrollIntoView = o => kayit.kaydir.push(o);
  ogeler.ghSesAyarlariKutu.open = false;
  ogeler.ghSesAyarlariBaslik.focus = o => kayit.odak.push(o);
  const belgeDin = {};
  const yardim = [];
  const ls = {
    getItem: k => { if (depoBozuk) throw new Error('kapali'); return Object.prototype.hasOwnProperty.call(depo, k) ? depo[k] : null; },
    setItem: (k, v) => { if (depoBozuk) throw new Error('kapali'); depo[k] = String(v); },
    removeItem: k => { delete depo[k]; }
  };
  const ctx = {
    localStorage: ls, String, Date: { now: () => saat },
    document: {
      visibilityState: gorunurluk,
      getElementById: id => ogeler[id] || null,
      querySelector: () => null,
      addEventListener: (t, f) => { (belgeDin[t] = belgeDin[t] || []).push(f); }
    },
    setTimeout: (f, ms) => { zamanlayicilar.push({ f, at: saat + ms }); return zamanlayicilar.length; },
    clearTimeout: n => { if (zamanlayicilar[n - 1]) zamanlayicilar[n - 1].iptal = true; },
    ghYardimIlkZiyaret: ilkZiyaret,
    ghYardimAc: elle => yardim.push(elle),
    ghSosyalTakipAcikMi: () => false,
    matchMedia: q => ({ matches: azalt && /prefers-reduced-motion: reduce/.test(q) }),
    // v10.9.13: Ses Ayarlarina Git kaydirmayi cift rAF ile yapar (reflow sonrasi); test esanli calistirir.
    requestAnimationFrame: f => { f(); return 1; },
    ghPiperSes: { kurulumBaslat: () => { kayit.kurulum += 1; } }
  };
  ctx.window = ctx;
  ctx.__ghRuscaDuyuruBuAcilista = rusca;
  ctx.__ghSosyalTakipBuAcilista = takip;
  vm.createContext(ctx);
  vm.runInContext(`const GH_SURUM_YENILIK_ANAHTAR = "${ANAHTAR}"; const GH_SURUM_YENILIK_GECIKME_MS = 2500;
    let ghSurumYenilikZamanlayici = null; let ghSurumYenilikKalanDeneme = 40;\n` + fonklar, ctx);
  return {
    ctx, ogeler, depo, yardim, belgeDin, kayit,
    kur: () => vm.runInContext('ghSurumYenilikleriKur()', ctx),
    ilerle(ms) {
      const hedef = saat + ms;
      for (;;) {
        const sira2 = zamanlayicilar.filter(z => !z.iptal && !z.calisti && z.at <= hedef).sort((a, b) => a.at - b.at)[0];
        if (!sira2) break;
        saat = sira2.at; sira2.calisti = true; sira2.f();
      }
      saat = hedef;
    },
    acik: () => ogeler.ghSurumYenilikKarti.classList.contains('gh-gorunur'),
    bayrak: () => ctx.__ghSurumYenilikBuAcilista === true
  };
}

{ // B1 eski kullanici: 2,5 sn sonra bir kez gorur
  const o = ortam();
  o.kur();
  dogrula(o.bayrak(), 'eski kullanicida oncelik bayragi (acik tema/Gelecek/Gecmis bu acilista cikmaz)');
  o.ilerle(2000);
  dogrula(!o.acik(), 'hemen degil (2,5 sn bekler)');
  o.ilerle(600);
  dogrula(o.acik(), 'eski kullaniciya panel acilir');
  esit(o.ogeler.ghSurumYenilikKarti.getAttribute('aria-hidden'), 'false', 'acikken aria-hidden=false');
  dogrula(!(ANAHTAR in o.depo), 'gorunmek anahtari yazmaz (kapatinca yazilir)');
  // Kapat kapatir ve isaretler
  o.ogeler.ghSurumYenilikTamam.tetikle('click');
  dogrula(!o.acik() && ANAHTAR in o.depo, 'Kapat: kapanir + anahtar yazilir');
  // yenileme / PWA yeniden acilis: ayni depo, yeni sayfa
  const o2 = ortam({ depo: o.depo });
  o2.kur();
  o2.ilerle(10000);
  dogrula(!o2.acik() && !o2.bayrak(), 'kapatildiktan sonra yenilemede/yeniden acilista cikmaz');
}
{ // B2 × ve Esc ve Ses Ayarlarina Git de kapatir
  for (const yol of ['kapat', 'esc', 'ses']) {
    const o = ortam();
    o.kur();
    o.ilerle(3000);
    dogrula(o.acik(), `${yol}: once acik`);
    if (yol === 'kapat') o.ogeler.ghSurumYenilikKapat.tetikle('click');
    if (yol === 'esc') (o.belgeDin.keydown || []).forEach(f => f({ key: 'Escape' }));
    if (yol === 'ses') o.ogeler.ghSurumYenilikSesAyarlari.tetikle('click');
    dogrula(!o.acik() && ANAHTAR in o.depo, `${yol}: kapanir + anahtar yazilir`);
    if (yol === 'ses') {
      dogrula(o.ogeler.ghSesAyarlariKutu.open === true, 'Ses Ayarlarina Git: Seslendirme Ayarlari bolumu acilir');
      esit(JSON.stringify(o.kayit.kaydir), JSON.stringify([{ behavior: 'smooth', block: 'start' }]), 'Ses Ayarlarina Git: bolume yumusak kaydirir (v10.9.13: block start, sayfa tabanina tam)');
      esit(JSON.stringify(o.kayit.odak), JSON.stringify([{ preventScroll: true }]), 'Ses Ayarlarina Git: odak bolum basligina (kaydirmayi bozmadan)');
      esit(o.kayit.kurulum, 0, 'Ses Ayarlarina Git: ses indirmesi baslamaz');
      esit(o.yardim.length, 0, 'Ses Ayarlarina Git: rehber acilmaz');
    } else esit(o.kayit.kaydir.length, 0, `${yol}: kaydirma yok`);
  }
  const az = ortam({ azalt: true });
  az.kur(); az.ilerle(3000);
  az.ogeler.ghSurumYenilikSesAyarlari.tetikle('click');
  esit(JSON.stringify(az.kayit.kaydir), JSON.stringify([{ behavior: 'auto', block: 'start' }]), 'hareket azaltma tercihinde animasyonsuz kaydirma');
  const acikKutu = ortam();
  acikKutu.ogeler.ghSesAyarlariKutu.open = true;
  acikKutu.kur(); acikKutu.ilerle(3000);
  acikKutu.ogeler.ghSurumYenilikSesAyarlari.tetikle('click');
  dogrula(acikKutu.ogeler.ghSesAyarlariKutu.open === true && acikKutu.kayit.kaydir.length === 1, 'bolum zaten aciksa acik kalir (kapanip acilmaz), kaydirilir');
  const o = ortam();
  o.kur();
  (o.belgeDin.keydown || []).forEach(f => f({ key: 'Escape' }));
  dogrula(!(ANAHTAR in o.depo), 'panel gorunmezken Esc anahtar yazmaz');
}
{ // B3 okumadan kapatilan sekme: bir sonraki acilista yine gorur
  const o = ortam();
  o.kur();
  o.ilerle(3000);
  const o2 = ortam({ depo: o.depo });
  o2.kur();
  o2.ilerle(3000);
  dogrula(o2.acik(), 'kapatilmadan birakilan panel sonraki acilista yine cikar');
}
{ // B4 ilk ziyaretci: bayrak hemen kurulur (eski duyurular bu acilista kurulmaz); panel rehber kapaninca tetiklenir
  const o = ortam({ ilkZiyaret: true });
  o.ogeler.ghHelpOverlay.classList.add('gh-acik');
  o.kur();
  o.ilerle(10000);
  dogrula(o.bayrak() && !o.acik(), 'ilk ziyarette bayrak kurulur, rehber acikken panel kendiliginden acilmaz');
  o.ogeler.ghHelpOverlay.classList.remove('gh-acik');
  o.ctx.__t = 1500; vm.runInContext('ghSurumYenilikTetikle(__t)', o.ctx);   // ghYardimKapat ayni cagriyi yapar (C1)
  o.ilerle(1600);
  dogrula(o.acik(), 'rehber kapaninca panel AYNI ziyarette cikar');
  dogrula(!(ANAHTAR in o.depo), 'ilk ziyarette anahtar yalniz kapatinca yazilir');
}
{ // B5 panel eski duyurulara oncelikli: Rusca / takip bekliyor olsa da panel bu acilista cikar
  const o = ortam({ rusca: true, takip: true });
  o.ctx.ghRuscaDuyuruBekliyorMu = () => true;
  o.kur();
  o.ilerle(3000);
  dogrula(o.acik() && o.bayrak(), 'bekleyen eski duyurular paneli ertelemez');
}
{ // B6 bekleme kosullari: rehber / baska kart / veri yenilemesi / gizli sekme
  const o = ortam();
  o.ogeler.ghHelpOverlay.classList.add('gh-acik');
  o.kur();
  o.ilerle(5000);
  dogrula(!o.acik(), 'rehber acikken beklenir');
  o.ogeler.ghHelpOverlay.classList.remove('gh-acik');
  o.ogeler.ghYenilikKarti.classList.add('gh-gorunur');
  o.ilerle(2000);
  dogrula(!o.acik(), 'baska kart acikken beklenir');
  o.ogeler.ghYenilikKarti.classList.remove('gh-gorunur');
  o.ogeler.appCardStack.classList.add('gh-yenileniyor');
  o.ilerle(2000);
  dogrula(!o.acik(), 'veri yenilenirken beklenir');
  o.ogeler.appCardStack.classList.remove('gh-yenileniyor');
  o.ilerle(1100);
  dogrula(o.acik(), 'engeller kalkinca acilir');
  const g = ortam({ gorunurluk: 'hidden' });
  g.kur();
  g.ilerle(60000);
  dogrula(!g.acik() && !(ANAHTAR in g.depo), 'gizli sekmede gosterilmez, hak yanmaz');
}
{ // B7 depo yazilamiyorsa hic gosterilmez (her acilista cikmasin)
  const o = ortam({ depoBozuk: true });
  let hata = null;
  try { o.kur(); o.ilerle(10000); } catch (e) { hata = e; }
  dogrula(!hata && !o.acik(), 'depo yoksa istisnasiz, panel yok');
}
{ // B8 dil degisimi tetiklemez; sonraki surum anahtari bagimsiz
  const o = ortam();
  o.kur();
  o.ilerle(3000);
  o.ogeler.ghSurumYenilikTamam.tetikle('click');
  // dil degisimi = ayni depo, Kur yeniden cagrilmaz; ghKabukCevir yalniz metni cevirir.
  dogrula(!o.acik(), 'dil degisimi paneli yeniden acmaz');
  dogrula(Object.keys(o.depo).filter(k => /whatsnew|duyuru/.test(k)).join(',') === ANAHTAR, 'yalniz bu surumun anahtari yazildi');
  dogrula(!('rsw_whatsnew_v10.9.07' in o.depo), 'sonraki surum anahtari bos kalir (engellenmez)');
}
{ // B9 v10.9.04 panelini kapatmis eski kullanici yeni paneli BIR KEZ gorur; eski anahtar silinmez
  const o = ortam({ depo: { 'rsw_whatsnew_v10.9.04': '1700000000000' } });
  o.kur();
  o.ilerle(3000);
  dogrula(o.acik(), 'v10.9.04 u gormus kullanici v10.9.06 panelini gorur');
  o.ogeler.ghSurumYenilikKapat.tetikle('click');
  dogrula(o.depo['rsw_whatsnew_v10.9.04'] === '1700000000000' && ANAHTAR in o.depo, 'eski anahtar oldugu gibi, yeni anahtar yazildi');
  const o2 = ortam({ depo: o.depo });
  o2.kur(); o2.ilerle(10000);
  dogrula(!o2.acik(), 'kapattiktan sonra bir daha cikmaz');
}

// ---------------------------------------------------------------- C. diger duyurularla etkilesim (gercek fonksiyonlar)
{
  const kod = ['ghYardimKapat', 'ghRuscaDuyurusuKur', 'ghSosyalTakipKur'].map(a => extractFunction(HTML, a)).join('\n');
  function cevre({ bayrak, ilkZiyaret = false, yardimGoruldu = true }) {
    const cagri = [];
    const oge = () => ({ classList: sinifListesi(['gh-acik']), addEventListener() {}, setAttribute() {}, getAttribute: () => null });
    const ctx = {
      document: { getElementById: () => oge(), addEventListener() {} },
      localStorage: { getItem: k => (k === 'gh_yardim_gorulen' && yardimGoruldu ? 'D' : null), setItem() {} },
      GH_YARDIM_ANAHTAR: 'gh_yardim_gorulen', GH_YARDIM_DAMGASI: 'D', ghYardimIlkZiyaret: ilkZiyaret,
      ghRuscaDuyuruBekliyorMu: () => true, ghSosyalTakipBekliyorMu: () => true,
      ghRuscaDuyuruTetikle: ms => cagri.push('rusca:' + ms), ghSosyalTakipTetikle: () => cagri.push('takip'),
      ghAcikTemaDuyurusuTetikle: ms => cagri.push('acikTema:' + ms), ghSurumYenilikTetikle: ms => cagri.push('yenilik:' + ms),
      ghRuscaDuyuruGizle() {}, ghRuscaPaylas() {}, ghSosyalTakipKapat() {}, ghSosyalTakipIsaretle() {}, ghSosyalTakipYaziAlani: () => false,
      ghSosyalTakipSonYazma: 0, ghSosyalTakipAcilisAni: 0, GH_SOSYAL_TAKIP_KILIT_MS: 900, Date, Array
    };
    ctx.window = ctx;
    if (bayrak) ctx.__ghSurumYenilikBuAcilista = true;
    vm.createContext(ctx);
    vm.runInContext(kod, ctx);
    return { ctx, cagri, calistir: k => vm.runInContext(k, ctx) };
  }
  // C1 ilk ziyaret, panel bekliyor: rehber kapaninca YALNIZ panel (1,5 sn); Rusca / takip / acik tema yok
  let c = cevre({ bayrak: true, ilkZiyaret: true });
  c.calistir('ghYardimKapat()');
  esit(c.cagri.join(','), 'yenilik:1500', 'ilk ziyarette rehber kapaninca yalniz yenilik paneli tetiklenir');
  dogrula(!c.ctx.__ghRuscaDuyuruBuAcilista, 'ayni ziyarette Rusca bayragi kurulmaz');
  // C2 panel yoksa (gorulmus) eski zincir aynen: Rusca
  c = cevre({ bayrak: false, ilkZiyaret: true });
  c.calistir('ghYardimKapat()');
  esit(c.cagri.join(','), 'rusca:1500', 'panel gorulmusse ilk ziyaret zinciri eskisi gibi (Rusca)');
  // C3 Rusca ve takip kurulumu panelin acilisinda hicbir sey kurmaz
  c = cevre({ bayrak: true });
  c.calistir('ghRuscaDuyurusuKur(); ghSosyalTakipKur();');
  esit(c.cagri.join(','), '', 'panel acilisinda Rusca ve takip ekrani tetiklenmez');
  dogrula(!c.ctx.__ghRuscaDuyuruBuAcilista && !c.ctx.__ghSosyalTakipBuAcilista, 'Rusca / takip bayraklari kurulmaz (anahtarlar degismez, sonraki ziyaret)');
  // C4 panel yokken eski davranis aynen
  c = cevre({ bayrak: false });
  c.calistir('ghRuscaDuyurusuKur(); ghSosyalTakipKur();');
  esit(c.cagri.join(','), 'rusca:2000', 'panel yokken Rusca eskisi gibi (takip Rusca kapaninca)');
  dogrula(c.ctx.__ghRuscaDuyuruBuAcilista && c.ctx.__ghSosyalTakipBuAcilista, 'panel yokken eski bayraklar eskisi gibi');
}

// ---------------------------------------------------------------- D. eski Rusca duyurusu kalici kapali (CANLI onayi)
{
  const ctx = { localStorage: { getItem: () => null }, GH_RUSCA_DUYURU_ANAHTAR: 'gh_duyuru_rusca_v1' };
  vm.createContext(ctx);
  vm.runInContext(extractFunction(HTML, 'ghRuscaDuyuruBekliyorMu'), ctx);
  esit(vm.runInContext('ghRuscaDuyuruBekliyorMu()', ctx), false, 'eski Rusca duyurusu bos depoda (yeni kullanici) da bekliyor sayilmaz');
  dogrula(HTML.includes('const GH_RUSCA_DUYURU_ANAHTAR = "gh_duyuru_rusca_v1";') && HTML.includes('<div id="ghRuscaDuyuruKarti"'), 'anahtar sabiti ve kart HTML yerinde (yalniz otomatik acilma kapali)');
  // v10.9.05: surum yukseldikce ?v= degisir; Rusca sozluk betigi baslikla AYNI surumu tasimali.
  const surumRu = (HTML.match(/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/)
    || HTML.match(/<title>RoseSun Weather - v(\d+\.\d+\.\d+)<\/title>/) || [])[1];
  dogrula(!!surumRu && HTML.includes(`src="./i18n-ru.js?v=${surumRu}"`) && HTML.includes('<option value="ru">Русский</option>'), 'Rusca dil destegi yerinde');
}

if (hatalar.length) {
  console.error(`surum-yenilikleri-v10.9.06: ${hatalar.length}/${kontrol} BASARISIZ`);
  hatalar.forEach(h => console.error('  - ' + h));
  process.exit(1);
}
console.log(`surum-yenilikleri-v10.9.06: ${kontrol}/${kontrol} kontrol gecti (panel sozlesmesi, 4 dil, kilavuz + gercek etiketler, bir kez gosterim, Ses Ayarlarina Git, oncelik, bekleme, depo).`);
