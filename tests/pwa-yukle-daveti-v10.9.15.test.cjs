// v10.9.15 "Uygulama olarak yukle" daveti (ghPwaYukleModulu) — TARAYICISIZ.
// Modul index.html'den cikarilip vm icinde sahte DOM + sahte localStorage + sahte zamanlayici +
// sahte beforeinstallprompt ile calistirilir.
//   A. Statik sozlesme: kart bileseni, ortak CSS listesi, kurulum sirasi, oncelik satirlari, bekleme
//      listeleri, modul satir basi function icermez, izin istemez, 4 dilde metin, kilavuz satiri,
//      manifest related_applications, TEST damgalayici, rehber damgasi artirilmadi.
//   B. Platform karari (saf): Android Chrome/Samsung/Firefox/WebView, iOS Safari/Chrome, iPadOS,
//      Instagram/Facebook, macOS Safari 17/16, masaustu Chrome/Edge/Firefox, uygulama kipi.
//   C. Davranis: eski kullanici gorur; PWA icinde hic; tek dokunus (kabul / iptal); adimlar; uygulama ici
//      kopyala; masaustu yalniz olay gelince ve aciliş baskasinin degilse; ilk ziyaret rehber sonrasi;
//      bekleme kosullari; 7 gun / 3 kapanis / yanitsiz 1 gun / 6 gosterim; depo bozuk; onizleme; kilavuz tusu.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KOK = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const RU = fs.readFileSync(path.join(KOK, 'i18n-ru.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(KOK, 'manifest.webmanifest'), 'utf8'));
const DAMGA = fs.readFileSync(path.join(KOK, 'scripts', 'test-paketi-damgala.py'), 'utf8');

let kontrol = 0;
const hatalar = [];
const dogrula = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const esit = (g, b, m) => dogrula(g === b, `${m}\n      beklenen: ${JSON.stringify(b)}\n      gelen   : ${JSON.stringify(g)}`);
const GUN = 86400000;

// ---------------------------------------------------------------- A. statik sozlesme
const modBas = HTML.indexOf('(function ghPwaYukleModulu() {');
const modSon = HTML.indexOf('})(); // ghPwaYukleModulu sonu', modBas);
dogrula(modBas > 0 && modSon > modBas, 'modul IIFE sinirlari bulundu');
const MODUL = HTML.slice(modBas, modSon + '})();'.length);
dogrula(MODUL.length > 5000, `modul dilimi bos degil (${MODUL.length})`);
dogrula(!/^function /m.test(MODUL), 'modulde satir basi function yok (test duzenekleri ^function toplar)');
dogrula(!/geolocation|Notification|requestPermission|getUserMedia|speechSynthesis|fetch\(|caches\./.test(MODUL), 'modul izin istemez, ag/onbellek kullanmaz');
dogrula(/e\.preventDefault\(\)/.test(MODUL) && /addEventListener\("beforeinstallprompt"/.test(MODUL) && /addEventListener\("appinstalled"/.test(MODUL), 'beforeinstallprompt yakalanir, appinstalled dinlenir');

const kartBas = HTML.indexOf('<div id="ghPwaYukleKarti"');
const kartHtml = HTML.slice(kartBas, HTML.indexOf('<!-- v10.8.75: Gelecek', kartBas));
dogrula(kartBas > 0 && kartHtml.length > 400, 'kart HTML dilimi');
dogrula(/role="dialog" aria-modal="false" aria-labelledby="ghPwaYukleBaslik" aria-hidden="true"/.test(kartHtml), 'kart sayfayi kilitlemez (aria-modal=false), baslangicta gizli');
dogrula(/id="ghPwaYukleKapat" type="button" class="gh-yk-kapat" aria-label="Kapat"/.test(kartHtml), 'kapat (x) dugmesi');
dogrula(/id="ghPwaYukleBirincil" type="button" class="gh-yk-dugme gh-yk-birincil"><span id="ghPwaYukleBirincilMetin" data-gh-i18n>Yükle<\/span>/.test(kartHtml), 'birincil dugme: Yukle');
dogrula(/id="ghPwaYukleSonra" type="button" class="gh-yk-dugme gh-yk-ikincil"><span id="ghPwaYukleSonraMetin" data-gh-i18n>Daha sonra<\/span>/.test(kartHtml), 'ikincil dugme: Daha sonra');
dogrula(kartHtml.includes("data-gh-i18n>RoseSun Weather'ı uygulama olarak yükleyin</span>"), 'baslik TR');
dogrula(/<ol id="ghPwaYukleAdimlar" class="gh-pwa-adimlar" hidden><\/ol>/.test(kartHtml), 'adim listesi bos ve gizli baslar');
// maintainer 06.11.2026: Chrome daki gibi ustten bildirim seridi + uygulamanin kendi simgesi
dogrula(/<img class="gh-pwa-simge" src="icon-192\.png" width="40" height="40" alt="" aria-hidden="true">/.test(kartHtml) && !kartHtml.includes('📲'), 'seritte uygulama simgesi (suslu emoji yerine)');
dogrula(HTML.includes('#ghPwaYukleKarti { top: calc(var(--gh-top-offset, 0px) + env(safe-area-inset-top, 0px) + 8px); bottom: auto;'), 'kart USTTE: yenileme cubugu + centik altinda');
dogrula(/#ghPwaYukleKarti\.gh-gorunur \{ animation: gh-pwa-ustten-gir \.35s ease-out; \}/.test(HTML) && /@keyframes gh-pwa-ustten-gir \{ from \{ opacity: 0; transform: translateY\(-24px\); \}/.test(HTML), 'giris yukaridan asagi kayar');
const ustKural = HTML.indexOf('#ghPwaYukleKarti.gh-gorunur { animation: gh-pwa-ustten-gir');
const azaltKural = HTML.indexOf('@media (prefers-reduced-motion: reduce) { :is(#ghYenilikKarti');
dogrula(ustKural > 0 && azaltKural > ustKural, 'hareket azaltma kurali yukle kartinin animasyonundan SONRA (animasyonu kapatir)');

const ortak7 = ':is(#ghYenilikKarti, #ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti, #ghRuscaDuyuruKarti, #ghSurumYenilikKarti, #ghCikolataDuyuruKarti, #ghPwaYukleKarti)';
esit(HTML.split(ortak7).length - 1, 24, 'ortak kart CSS listesine 24 kuralda katildi');
dogrula(!HTML.includes(':is(#ghYenilikKarti, #ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti, #ghRuscaDuyuruKarti, #ghSurumYenilikKarti, #ghCikolataDuyuruKarti)'), 'eski 6li liste kalmadi');
dogrula(/#ghPwaYardimSatiri:not\(\.gh-pwa-goster\) \{ display: none; \}/.test(HTML), 'kilavuz satiri yalniz .gh-pwa-goster ile gorunur');

const sira = ['ghYardimKur();', 'if (typeof window.ghPwaYukleKur === "function") window.ghPwaYukleKur();', 'ghSurumYenilikleriKur();', 'ghCikolataDuyurusuKur();', 'ghRuscaDuyurusuKur();', 'ghAcikTemaDuyurusuKur();', 'ghGelecekDuyurusuKur();', 'ghGecmisDuyurusuKur();']
  .map(x => HTML.indexOf('\n' + x));
dogrula(sira.every((v, i) => v > 0 && (i === 0 || v > sira[i - 1])), `kurulum sirasi rehber -> YUKLE -> yenilikler -> Cikolata -> Rusca -> acik tema -> Gelecek -> Gecmis (${sira})`);
esit((HTML.match(/if \(window\.__ghPwaYukleBuAcilista\) return;/g) || []).length, 4, 'ses / Cikolata / Rusca / acik tema bu acilista kurulmaz (4 satir; v10.9.72 sosyal takip ekrani kaldirildi)');
esit((HTML.match(/if \(window\.__ghPwaYukleBuAcilista\) return false;/g) || []).length, 2, 'Gelecek ve Gecmis uygunlugu bu acilista false (2 satir)');
// v10.9.69: Yeni Yil bildirimi dali PWA dalindan HEMEN sonra gelebilir; PWA yine zincirin ilk dalidir.
const yardimKapat = HTML.slice(HTML.indexOf('function ghYardimKapat() {'), HTML.indexOf('function ghYardimKur() {'));
dogrula(/if \(ghYardimIlkZiyaret\) \{[\s\S]*?if \(window\.__ghPwaYukleBuAcilista && typeof window\.ghPwaYukleTetikle === "function"\) \{\s*window\.ghPwaYukleTetikle\(1500\);\s*\}(?: else if \(window\.__ghYeniYilBuAcilista[^\n]*\n[^\n]*\n\s*\})? else if \(window\.__ghSurumYenilikBuAcilista/.test(yardimKapat), 'rehber kapaninca zincirin ILK dali yukle karti');
esit((HTML.match(/"ghGelecekDuyuruKarti", "(?:ghCikolataDuyuruKarti|ghSurumYenilikKarti)", "ghPwaYukleKarti"(?:, "ghYeniYilDuyuru")?\]|"ghGelecekDuyuruKarti", "ghPwaYukleKarti"(?:, "ghYeniYilDuyuru")?\]/g) || []).length, 2, 'ses / Cikolata bekleme listeleri yukle kartini bekler (v10.9.72 sosyal takip ekrani kaldirildi)');
esit((HTML.match(/document\.getElementById\("ghPwaYukleKarti"\)\?\.classList\.contains\("gh-gorunur"\)/g) || []).length, 3, 'Gecmis / Gelecek / Rusca bekleme kosullari yukle kartini bekler');
dogrula(/const pyKapat = document\.getElementById\("ghPwaYukleKapat"\);[\s\S]{0,200}translateUiText\("Kapat"\)/.test(HTML), 'x dugmesinin aria-label i dil degisiminde cevrilir');
dogrula(HTML.includes('const GH_YARDIM_DAMGASI = "2026-09-25-15-gun-v1";'), 'GH_YARDIM_DAMGASI artirilmadi (rehber herkese yeniden acilmaz)');

// Kilavuz satiri: yalniz tarayicida gorunen satir + tus, yuksek kaliteli ses maddesinden sonra
const yardimSatir = HTML.slice(HTML.indexOf('<div id="ghPwaYardimSatiri"'), HTML.indexOf('<!-- v10.9.03: saatlik tahmin tablosu'));
const KILAVUZ = "Uygulama olarak yükle: RoseSun Weather'ı telefonunun ana ekranına ya da bilgisayarına ekleyebilirsin; uygulama gibi kendi penceresinde, tek dokunuşla açılır. Aşağıdaki tuş, kullandığın tarayıcıya göre yolu gösterir.";
dogrula(yardimSatir.includes(`<p data-gh-i18n>${KILAVUZ}</p>`) && /<button id="ghPwaYardimDugme" type="button"><span data-gh-i18n>Uygulamayı yükle<\/span><\/button>/.test(yardimSatir), 'kilavuz satiri ve tusu');
dogrula(HTML.indexOf('<div id="ghPwaYardimSatiri"') > HTML.indexOf('<p data-gh-i18n>Yüksek kaliteli ses: ') && HTML.indexOf('<div id="ghPwaYardimSatiri"') < HTML.indexOf('id="ghHelpOk"'), 'kilavuz satiri yardim penceresinde, ses maddesinden sonra');

// Metinler: modulun TR kaynaklari + HTML metinleri; her biri EN + DE (v10.9.15 blogu) + RU
const nesne = ad => {
  const bas = MODUL.indexOf(`const ${ad} = {`);
  const son = MODUL.indexOf('\n  };', bas);
  return vm.runInNewContext(`(${MODUL.slice(bas + `const ${ad} = `.length, son + 4)})`);
};
const METIN = nesne('METIN');
const ADIMLAR = nesne('ADIMLAR');
const NOTLAR = nesne('NOTLAR');
const kaynaklar = new Set([
  ...Object.values(METIN), ...Object.values(ADIMLAR).flat(), ...Object.values(NOTLAR),
  "RoseSun Weather'ı uygulama olarak yükleyin", KILAVUZ, 'Uygulamayı yükle'
]);
dogrula(kaynaklar.size >= 25, `metin kumesi (${kaynaklar.size})`);
const sozBas = HTML.indexOf('/* v10.9.15 — "Uygulama olarak yükle" kartı');
const sozBlok = HTML.slice(sozBas, HTML.indexOf('/* v10.8.94 — Rusça (RU) sözlüğü AYRI DOSYADADIR', sozBas));
dogrula(sozBas > 0 && sozBlok.length > 3000, 'v10.9.15 sozluk blogu');
const enDe = sozBlok.split('Object.assign(UI_EXACT.de, {');
for (const k of kaynaklar) {
  const kod = JSON.stringify(k) + ':';
  const ortakVar = ['Daha sonra', 'Kapat'].includes(k);
  if (ortakVar) { dogrula(HTML.split(kod).length - 1 >= 2 && RU.includes(kod), `onceki bloklarda EN/DE/RU var: ${k}`); continue; }
  dogrula(enDe[0].includes(kod) && enDe[1] && enDe[1].includes(kod), `EN+DE ceviri var: ${k.slice(0, 50)}`);
  dogrula(RU.includes(kod), `RU ceviri var: ${k.slice(0, 50)}`);
}
// Gercek tarayici etiketleri her dilde (iOS / Chrome / macOS Safari)
// v10.9.16: etiketler Apple iPhone Kullanma Kilavuzu iOS 26 sayfasindan (iphea86e5236, TR/EN/DE/RU) birebir.
dogrula(enDe[0].includes('<b>Add to Home Screen</b>') && enDe[1].includes('<b>Zu Home-Bildschirm hinzufügen</b>') && !sozBlok.includes('<b>Zum Home-Bildschirm</b>') && RU.includes('<b>На экран «Домой»</b>'), 'iOS Ana Ekrana Ekle etiketi 3 dilde (DE Zu Home-Bildschirm hinzufugen)');
dogrula(ADIMLAR.ios[1].includes('<b>Eylemleri Düzenle</b>') && enDe[0].includes('<b>Edit Actions</b>') && enDe[1].includes('<b>Aktionen bearbeiten</b>') && RU.includes('<b>Редактировать действия</b>'), 'iOS listede yoksa Eylemleri Duzenle 4 dilde');
dogrula(ADIMLAR.ios[2].includes('<b>Web Uygulaması Olarak Aç</b>') && enDe[0].includes('<b>Open as Web App</b>') && enDe[1].includes('<b>Als Web-App öffnen</b>') && RU.includes('<b>Открыть как веб-приложение</b>'), 'iOS 26 Web Uygulamasi Olarak Ac anahtari 4 dilde');
dogrula(ADIMLAR.ios[0].indexOf('<b>•••</b>') < ADIMLAR.ios[0].indexOf('<b>Paylaş</b>') && /aşağı kaydırıp/.test(ADIMLAR.ios[1]), 'iOS 26 sirasi: once ••• sonra Paylas; listede asagi kaydir');
dogrula(enDe[0].includes('<b>Share</b>') && enDe[1].includes('<b>Teilen</b>') && RU.includes('<b>Поделиться</b>'), 'iOS Paylas etiketi 3 dilde');
// v10.9.16: Apple Safari (Mac) kilavuzu ibrw9e991864: arac cubugunda Paylas -> Dock a Ekle; eski Sonoma yolu Dosya menusu.
dogrula(enDe[0].includes('<b>Share</b> button (□↑) in the Safari toolbar and choose <b>Add to Dock</b>') && enDe[1].includes('<b>Zum Dock hinzufügen</b>') && enDe[1].includes('<b>Ablage</b> → <b>Zum Dock hinzufügen</b>') && RU.includes('<b>Файл</b> → <b>Добавить в Dock</b>'), 'macOS Paylas -> Dock a Ekle (ya da Dosya) 3 dilde');
dogrula(enDe[0].includes('<b>Install app</b> or <b>Add to Home screen</b>') && enDe[1].includes('<b>App installieren</b> oder <b>Zum Startbildschirm hinzufügen</b>'), 'Chrome menu etiketleri EN/DE');
// maintainer 06.11.2026 saha denemesi: Chrome gizli sekmede yukleme yok (beforeinstallprompt gelmez, menude secenek yok).
// Android notu bunu soyler; 4 dilde.
dogrula(/gizli sekmede uygulama yüklenemez, sayfayı normal bir sekmede açın/.test(NOTLAR.android), 'Android notu: gizli sekmede yuklenemez, normal sekmede acin');
dogrula(/incognito tab[^"]*normal tab/.test(enDe[0]) && /Inkognito-Tab[^"]*normalen Tab/.test(enDe[1]) && /режиме инкогнито[^"]*обычной вкладке/.test(RU), 'gizli sekme notu EN/DE/RU');

// Manifest + TEST damgalayici
esit(MANIFEST.prefer_related_applications, false, 'prefer_related_applications false kalir (magaza uygulamasina yonlendirmez)');
dogrula(Array.isArray(MANIFEST.related_applications) && MANIFEST.related_applications.length === 1
  && MANIFEST.related_applications[0].platform === 'webapp' && MANIFEST.related_applications[0].url === 'https://rosesunweather.com/manifest.webmanifest', 'manifest kendini related_applications webapp olarak gosterir');
dogrula(/uygulama\["url"\] = "https:\/\/test\.rosesunweather\.com\/manifest\.webmanifest"/.test(DAMGA), 'TEST damgalayici related_applications adresini TEST e cevirir');

// ---------------------------------------------------------------- B/C. vm ortami
const UA = {
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-A556B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-A556B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
  androidWebView: 'Mozilla/5.0 (Linux; Android 14; SM-A556B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  instagramAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-A556B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0',
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0',
  iphoneFacebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.0]',
  ipadOs: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macSafari16: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'
};

function sinifListesi(baslangic = []) {
  const s = new Set(baslangic);
  return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c), toggle: (c, z) => { const v = z === undefined ? !s.has(c) : !!z; if (v) s.add(c); else s.delete(c); return v; } };
}
function ogeYap(id) {
  const oz = {}; const din = {};
  const o = {
    id, classList: sinifListesi(), dataset: {}, oz, din, cocuklar: [], hidden: false, innerHTML: '', textContent: '', className: '', odak: 0,
    setAttribute(k, v) { oz[k] = String(v); }, getAttribute(k) { return oz[k] ?? null; },
    addEventListener(t, f) { (din[t] = din[t] || []).push(f); },
    async tetikle(t, olay = {}) { for (const f of din[t] || []) await f(Object.assign({ type: t }, olay)); },
    appendChild(c) { o.cocuklar.push(c); return c; },
    querySelector(sec) { return sec === '.gh-pwa-adres' ? (o.cocuklar.find(c => c.cocuklar && c.cocuklar.some(x => x.className === 'gh-pwa-adres')) || null) : null; },
    focus() { o.odak += 1; }
  };
  Object.defineProperty(o, 'innerHTML', {
    get() { return o._html || ''; },
    set(v) { o._html = String(v); if (v === '') o.cocuklar = []; }
  });
  return o;
}
const KART_IDLER = ['ghPwaYukleKarti', 'ghPwaYukleKapat', 'ghPwaYukleMetin', 'ghPwaYukleAdimlar', 'ghPwaYukleBirincil', 'ghPwaYukleBirincilMetin',
  'ghPwaYukleSonra', 'ghPwaYukleSonraMetin', 'ghPwaYardimSatiri', 'ghPwaYardimDugme', 'ghHelpOverlay', 'appCardStack',
  'ghSurumYenilikKarti', 'ghCikolataDuyuruKarti', 'ghRuscaDuyuruKarti', 'ghYenilikKarti', 'ghGecmisDuyuruKarti', 'ghGelecekDuyuruKarti'];

function ortam({ ua = UA.androidChrome, dokunma = 5, kip = null, iosStandalone = false, referrer = '', depo = {}, ilkZiyaret = false,
  host = 'rosesunweather.com', arama = '', veri = true, depoBozuk = false, gorunurluk = 'visible', bayraklar = {}, saatBas = 1_800_000_000_000,
  ilgiliUygulamalar = null, pano = 'tamam' } = {}) {
  let saat = saatBas;
  const zamanlayicilar = [];
  const ogeler = Object.fromEntries(KART_IDLER.map(id => [id, ogeYap(id)]));
  const belgeDin = {}; const pencereDin = {};
  const kayit = { pano: [], prompt: 0, yardimKapat: 0 };
  const ls = {
    getItem: k => { if (depoBozuk) throw new Error('kapali'); return Object.prototype.hasOwnProperty.call(depo, k) ? depo[k] : null; },
    setItem: (k, v) => { if (depoBozuk) throw new Error('kapali'); depo[k] = String(v); },
    removeItem: k => { delete depo[k]; }
  };
  const ctx = {
    localStorage: ls, String, Number, Array, Object, Promise, URLSearchParams, Date: { now: () => saat },
    navigator: {
      userAgent: ua, maxTouchPoints: dokunma, standalone: iosStandalone,
      clipboard: { writeText: async m => { if (pano !== 'tamam') throw new Error('izin yok'); kayit.pano.push(m); } },
      ...(ilgiliUygulamalar ? { getInstalledRelatedApps: async () => ilgiliUygulamalar } : {})
    },
    location: { hostname: host, search: arama, origin: `https://${host}`, pathname: '/' },
    document: {
      visibilityState: gorunurluk, referrer,
      getElementById: id => ogeler[id] || null,
      querySelector: () => null,
      createElement: () => ogeYap(''),
      addEventListener: (t, f) => { (belgeDin[t] = belgeDin[t] || []).push(f); }
    },
    matchMedia: q => ({ matches: !!kip && q === `(display-mode: ${kip})` }),
    addEventListener: (t, f) => { (pencereDin[t] = pencereDin[t] || []).push(f); },
    setTimeout: (f, ms) => { zamanlayicilar.push({ f, at: saat + ms }); return zamanlayicilar.length; },
    clearTimeout: n => { if (zamanlayicilar[n - 1]) zamanlayicilar[n - 1].iptal = true; },
    translateUiText: m => m,
    ghYardimIlkZiyaret: ilkZiyaret,
    ghYardimKapat: () => { kayit.yardimKapat += 1; ogeler.ghHelpOverlay.classList.remove('gh-acik'); },
    lastWeatherRenderSnapshot: veri ? { var: 1 } : null
  };
  ctx.window = ctx;
  Object.assign(ctx, bayraklar);
  vm.createContext(ctx);
  vm.runInContext(MODUL, ctx);
  const o = {
    ctx, ogeler, depo, kayit,
    kur: () => vm.runInContext('window.ghPwaYukleKur()', ctx),
    ilerle(ms) {
      const hedef = saat + ms;
      for (;;) {
        const s2 = zamanlayicilar.filter(z => !z.iptal && !z.calisti && z.at <= hedef).sort((a, b) => a.at - b.at)[0];
        if (!s2) break;
        saat = s2.at; s2.calisti = true; s2.f();
      }
      saat = hedef;
    },
    gunIlerle(g) { saat += g * GUN; },
    acik: () => ogeler.ghPwaYukleKarti.classList.contains('gh-gorunur'),
    bayrak: () => ctx.__ghPwaYukleBuAcilista === true,
    birincil: () => ogeler.ghPwaYukleBirincilMetin.dataset.ghKaynak,
    sonra: () => ogeler.ghPwaYukleSonraMetin.dataset.ghKaynak,
    metin: () => ogeler.ghPwaYukleMetin.dataset.ghKaynak,
    adimlar: () => ogeler.ghPwaYukleAdimlar.cocuklar.map(c => c.dataset.ghKaynak),
    adimlarGorunur: () => !ogeler.ghPwaYukleAdimlar.hidden,
    birincilGorunur: () => !ogeler.ghPwaYukleBirincil.hidden,
    yardimGorunur: () => ogeler.ghPwaYardimSatiri.classList.contains('gh-pwa-goster'),
    esc: () => (belgeDin.keydown || []).forEach(f => f({ key: 'Escape' })),
    olay(sonuc = 'accepted') {
      const e = { prompt: async () => { kayit.prompt += 1; }, userChoice: Promise.resolve({ outcome: sonuc }), preventDefault() { e.engellendi = true; } };
      (pencereDin.beforeinstallprompt || []).forEach(f => f(e));
      return e;
    },
    kuruldu: () => (pencereDin.appinstalled || []).forEach(f => f({})),
    simdi: () => saat
  };
  return o;
}
const bekle = () => new Promise(r => setImmediate(r));

(async () => {
  // --- B. platform karari (saf)
  const k = ortam().ctx.ghPwaPlatformKarari;
  const karar = (ua, dokunma = 0, uygulamaKipi = false) => k({ ua, maxTouchPoints: dokunma, uygulamaKipi });
  esit(karar(UA.androidChrome, 5), 'android', 'Android Chrome');
  esit(karar(UA.samsung, 5), 'android', 'Samsung Internet (Chromium)');
  esit(karar(UA.androidFirefox, 5), 'android-firefox', 'Android Firefox');
  esit(karar(UA.androidWebView, 5), 'android-uygulama-ici', 'Android WebView (wv)');
  esit(karar(UA.instagramAndroid, 5), 'android-uygulama-ici', 'Instagram Android');
  esit(karar(UA.iphoneSafari, 5), 'ios', 'iPhone Safari');
  esit(karar(UA.iphoneChrome, 5), 'ios', 'iPhone Chrome (Paylas menusu)');
  esit(karar(UA.iphoneInstagram, 5), 'ios-uygulama-ici', 'Instagram iOS');
  esit(karar(UA.iphoneFacebook, 5), 'ios-uygulama-ici', 'Facebook iOS');
  esit(karar(UA.ipadOs, 5), 'ios', 'iPadOS masaustu UA + dokunma = iOS');
  esit(karar(UA.ipadOs, 0), 'macos-safari', 'macOS Safari 18');
  esit(karar(UA.macSafari16, 0), null, 'macOS Safari 16 desteklenmez');
  esit(karar(UA.winChrome, 0), 'masaustu', 'Windows Chrome');
  esit(karar(UA.winEdge, 0), 'masaustu', 'Windows Edge');
  esit(karar(UA.macChrome, 0), 'masaustu', 'macOS Chrome');
  esit(karar(UA.linuxFirefox, 0), null, 'masaustu Firefox desteklenmez');
  esit(karar(UA.androidChrome, 5, true), 'pwa', 'uygulama kipi');
  esit(karar('', 0), null, 'bos UA');

  // --- C1 eski kullanici, Android Chrome, olay yok -> adimlar
  {
    const o = ortam();
    o.kur();
    dogrula(o.bayrak(), 'C1 Android: oncelik bayragi (diger duyurular bu acilista kurulmaz)');
    dogrula(o.yardimGorunur(), 'C1 kilavuz satiri tarayicida gorunur');
    o.ilerle(2500);
    dogrula(!o.acik(), 'C1 hemen degil (3 sn)');
    o.ilerle(600);
    dogrula(o.acik(), 'C1 kart acilir');
    esit(o.ogeler.ghPwaYukleKarti.getAttribute('aria-hidden'), 'false', 'C1 aria-hidden=false');
    esit(o.birincil(), 'Nasıl yüklenir?', 'C1 olay yokken birincil: Nasil yuklenir?');
    esit(o.sonra(), 'Daha sonra', 'C1 ikincil: Daha sonra');
    esit(o.metin(), METIN.mobil, 'C1 telefon metni');
    dogrula(!o.adimlarGorunur() && o.adimlar().length === 3, 'C1 adimlar hazir ama gizli (2 adim + not)');
    esit(o.depo.gh_pwa_yukle_gosterim, '1', 'C1 gosterim 1');
    esit(Number(o.depo.gh_pwa_yukle_ertele), 1_800_000_000_000 + 3000 + GUN, 'C1 yanitsiz kalirsa en erken ertesi gun (gosterim 3. saniyede)');
    await o.ogeler.ghPwaYukleBirincil.tetikle('click');
    dogrula(o.adimlarGorunur() && !o.birincilGorunur() && o.sonra() === 'Kapat', 'C1 Nasil yuklenir -> adimlar acilir, ikincil Kapat olur');
    dogrula(o.adimlar()[1].includes('<b>Uygulamayı yükle</b>'), 'C1 Android adim: Uygulamayi yukle');
    await o.ogeler.ghPwaYukleSonra.tetikle('click');
    dogrula(!o.acik(), 'C1 kapanir');
    esit(o.depo.gh_pwa_yukle_ret_sayisi, '1', 'C1 kapanis 1');
    esit(Number(o.depo.gh_pwa_yukle_ertele), o.simdi() + 7 * GUN, 'C1 7 gun ertelenir');
  }
  // --- C2 tek dokunus kabul
  {
    const o = ortam();
    o.kur();
    const e = o.olay('accepted');
    dogrula(e.engellendi, 'C2 tarayicinin kendi cubugu yerine kart (preventDefault)');
    o.ilerle(3100);
    esit(o.birincil(), 'Yükle', 'C2 olay varken birincil: Yukle');
    dogrula(!o.adimlarGorunur(), 'C2 tek dokunusta adim yok');
    await o.ogeler.ghPwaYukleBirincil.tetikle('click');
    await bekle();
    esit(o.kayit.prompt, 1, 'C2 tarayicinin yukleme penceresi bir kez');
    dogrula(!o.acik() && o.depo.gh_pwa_kurulu === '1', 'C2 kabul -> kurulu, kart kapanir');
    dogrula(!('gh_pwa_yukle_ret_sayisi' in o.depo), 'C2 kabul kapanis sayilmaz');
    const o2 = ortam({ depo: o.depo });
    o2.kur(); o2.gunIlerle(30); o2.ilerle(10000);
    dogrula(!o2.bayrak() && !o2.acik(), 'C2 kurulduktan sonra tarayicida da cikmaz');
  }
  // --- C3 tek dokunus iptal
  {
    const o = ortam();
    o.kur(); o.olay('dismissed'); o.ilerle(3100);
    await o.ogeler.ghPwaYukleBirincil.tetikle('click');
    await bekle();
    dogrula(!o.acik() && o.depo.gh_pwa_yukle_ret_sayisi === '1' && !o.depo.gh_pwa_kurulu, 'C3 iptal = Daha sonra (kapanis 1, kurulu degil)');
  }
  // --- C4 olay kart acikken gelir -> tek dokunusa gecer
  {
    const o = ortam();
    o.kur(); o.ilerle(3100);
    esit(o.birincil(), 'Nasıl yüklenir?', 'C4 once adim kipi');
    o.olay();
    esit(o.birincil(), 'Yükle', 'C4 olay gelince Yukle');
  }
  // --- C5 sıklık: 3 kapanis, 7 gun; ayni gun yeniden acilista yok
  {
    let depo = {};
    let saat = 1_800_000_000_000;
    for (let tur = 1; tur <= 3; tur += 1) {
      const o = ortam({ depo, saatBas: saat });
      o.kur(); o.ilerle(3100);
      dogrula(o.acik(), `C5 tur ${tur}: kart cikar`);
      o.esc();
      dogrula(!o.acik(), `C5 tur ${tur}: Esc kapatir`);
      const ayni = ortam({ depo, saatBas: o.simdi() + 3600000 });
      ayni.kur(); ayni.ilerle(10000);
      dogrula(!ayni.acik() && !ayni.bayrak(), `C5 tur ${tur}: ayni hafta cikmaz, diger duyurular calisir`);
      const alti = ortam({ depo, saatBas: o.simdi() + 6 * GUN });
      alti.kur(); alti.ilerle(10000);
      dogrula(!alti.acik(), `C5 tur ${tur}: 6. gun cikmaz`);
      saat = o.simdi() + 7 * GUN + 1000;
      depo = o.depo;
    }
    esit(depo.gh_pwa_yukle_ret_sayisi, '3', 'C5 uc kapanis');
    const son = ortam({ depo, saatBas: saat + 365 * GUN });
    son.kur(); son.ilerle(10000);
    dogrula(!son.acik() && !son.bayrak(), 'C5 3 kapanistan sonra bir daha kendiliginden cikmaz');
    dogrula(son.yardimGorunur(), 'C5 kilavuz tusu kalir');
  }
  // --- C6 yanitsiz: ertesi gun yine, en cok 6 gosterim
  {
    let depo = {}; let saat = 1_800_000_000_000; let goruldu = 0;
    for (let g = 0; g < 10; g += 1) {
      const o = ortam({ depo, saatBas: saat });
      o.kur(); o.ilerle(3100);
      if (o.acik()) goruldu += 1;
      depo = o.depo; saat = o.simdi() + GUN + 1000;
    }
    esit(goruldu, 6, 'C6 hic yanit vermeyen kisiye en cok 6 gun');
  }
  // --- C7 PWA icinde hic yok
  for (const [ad, ayar] of [['standalone', { kip: 'standalone' }], ['minimal-ui', { kip: 'minimal-ui' }], ['iOS navigator.standalone', { ua: UA.iphoneSafari, iosStandalone: true }], ['TWA referrer', { referrer: 'android-app://com.x/' }]]) {
    const o = ortam(ayar);
    o.kur(); o.olay(); o.ilerle(10000);
    dogrula(!o.acik() && !o.bayrak(), `C7 ${ad}: kart yok, zincir aynen`);
    esit(o.depo.gh_pwa_kurulu, '1', `C7 ${ad}: kurulu isareti yazilir`);
    dogrula(!o.yardimGorunur(), `C7 ${ad}: kilavuz satiri gizli`);
  }
  {
    const o = ortam({ kip: 'fullscreen' });
    o.kur(); o.ilerle(3100);
    dogrula(o.acik(), 'C7 tarayici tam ekrani (F11) uygulama sayilmaz');
  }
  // --- C8 getInstalledRelatedApps
  {
    const o = ortam({ ilgiliUygulamalar: [{ platform: 'webapp' }] });
    o.kur(); await bekle(); o.ilerle(10000);
    dogrula(!o.acik() && o.depo.gh_pwa_kurulu === '1', 'C8 yuklu uygulama bulunursa kart cikmaz');
    const b = ortam({ ilgiliUygulamalar: [] });
    b.kur(); await bekle(); b.ilerle(3100);
    dogrula(b.acik(), 'C8 bos liste kart engellemez');
  }
  // --- C9 appinstalled
  {
    const o = ortam();
    o.kur(); o.ilerle(3100); o.kuruldu();
    dogrula(!o.acik() && o.depo.gh_pwa_kurulu === '1', 'C9 appinstalled -> kurulu, kart kapanir');
  }
  // --- C10 iOS Safari / iPadOS
  for (const [ad, ua] of [['iPhone', UA.iphoneSafari], ['iPadOS', UA.ipadOs]]) {
    const o = ortam({ ua, dokunma: 5 });
    o.kur(); o.olay(); o.ilerle(3100);
    dogrula(o.acik() && o.birincil() === 'Nasıl yüklenir?', `C10 ${ad}: kart + Nasil yuklenir (olay olsa da)`);
    await o.ogeler.ghPwaYukleBirincil.tetikle('click');
    const a = o.adimlar();
    dogrula(a.length === 4 && a[0].includes('<b>Paylaş</b>') && a[1].includes('<b>Ana Ekrana Ekle</b>') && a[2].includes('<b>Ekle</b>') && a[3] === NOTLAR.ios, `C10 ${ad}: Paylas -> Ana Ekrana Ekle -> Ekle + Safari notu`);
    esit(o.kayit.prompt, 0, `C10 ${ad}: iOS ta yukleme penceresi cagrilmaz`);
  }
  // --- C11 uygulama ici (Instagram iOS / Android WebView)
  {
    const o = ortam({ ua: UA.iphoneInstagram, dokunma: 5 });
    o.kur(); o.ilerle(3100);
    dogrula(o.acik() && o.adimlarGorunur() && o.birincil() === 'Bağlantıyı kopyala', 'C11 Instagram iOS: adimlar acik + Baglantiyi kopyala');
    dogrula(o.adimlar()[1].includes('Safari'), 'C11 iOS: Safari de acin');
    await o.ogeler.ghPwaYukleBirincil.tetikle('click');
    esit(o.kayit.pano[0], 'https://rosesunweather.com/', 'C11 kopyalanan adres sayfanin kendisi (parametresiz)');
    esit(o.birincil(), 'Bağlantı kopyalandı ✓', 'C11 kopyalandi bildirimi');
    dogrula(o.acik(), 'C11 kopyalamak karti kapatmaz');
    const a = ortam({ ua: UA.androidWebView, pano: 'hata', arama: '?lang=de' });
    a.kur(); a.ilerle(3100);
    dogrula(a.adimlar()[1].includes('Chrome'), 'C11 Android WebView: Chrome da acin');
    await a.ogeler.ghPwaYukleBirincil.tetikle('click');
    const adresLi = a.ogeler.ghPwaYukleAdimlar.cocuklar.find(c => c.cocuklar.some(x => x.className === 'gh-pwa-adres'));
    dogrula(!!adresLi && adresLi.cocuklar[1].textContent === 'https://rosesunweather.com/', 'C11 pano yoksa secilebilir adres gosterilir');
    await a.ogeler.ghPwaYukleBirincil.tetikle('click');
    esit(a.ogeler.ghPwaYukleAdimlar.cocuklar.filter(c => c.cocuklar.some(x => x.className === 'gh-pwa-adres')).length, 1, 'C11 adres satiri bir kez');
  }
  // --- C12 masaustu Chrome: yalniz olay gelince; acilis baskasinin ise yok
  {
    const o = ortam({ ua: UA.winChrome, dokunma: 0 });
    o.kur();
    dogrula(!o.bayrak(), 'C12 masaustu: olay gelmeden bayrak yok (duyurular yutulmaz)');
    o.ilerle(10000);
    dogrula(!o.acik(), 'C12 olay yoksa kart yok (yuklu masaustu)');
    o.olay();
    dogrula(o.bayrak(), 'C12 olay gelince bayrak');
    o.ilerle(3100);
    dogrula(o.acik() && o.birincil() === 'Yükle' && o.metin() === METIN.masaustu, 'C12 masaustu: tek tik + bilgisayar metni');
    const b = ortam({ ua: UA.winChrome, dokunma: 0, bayraklar: { __ghCikolataDuyuruBuAcilista: true } });
    b.kur(); b.olay(); b.ilerle(10000);
    dogrula(!b.bayrak() && !b.acik(), 'C12 acilisi Cikolata duyurusu aldiysa masaustu karti sonraki ziyarete');
    const c = ortam({ ua: UA.winChrome, dokunma: 0 });
    c.ogeler.ghGecmisDuyuruKarti.classList.add('gh-gorunur');
    c.kur(); c.olay(); c.ilerle(10000);
    dogrula(!c.acik(), 'C12 baska kart acikken masaustu karti cikmaz');
  }
  // --- C13 desteklenmeyen / macOS Safari
  {
    const o = ortam({ ua: UA.linuxFirefox, dokunma: 0 });
    o.kur(); o.ilerle(10000);
    dogrula(!o.bayrak() && !o.acik() && !o.yardimGorunur(), 'C13 masaustu Firefox: kart ve kilavuz satiri yok');
    const m = ortam({ ua: UA.ipadOs, dokunma: 0 });
    m.kur(); m.ilerle(3100);
    dogrula(m.bayrak() && m.acik() && m.metin() === METIN.masaustu, 'C13 macOS Safari: kart + bilgisayar metni');
    await m.ogeler.ghPwaYukleBirincil.tetikle('click');
    dogrula(m.adimlar()[0].includes("<b>Dock'a Ekle</b>") && m.adimlar()[0].includes('<b>Paylaş</b>') && m.adimlar()[2] === NOTLAR['macos-safari'], 'C13 macOS: Paylas -> Dock a Ekle + Sonoma notu');
  }
  // --- C14 ilk ziyaret: rehber sonrasi
  {
    const o = ortam({ ilkZiyaret: true });
    o.kur();
    dogrula(o.bayrak(), 'C14 ilk ziyaret: bayrak (rehberden sonraki tek duyuru)');
    o.ilerle(10000);
    dogrula(!o.acik(), 'C14 rehber kapanmadan cikmaz');
    vm.runInContext('window.ghPwaYukleTetikle(1500)', o.ctx);
    o.ilerle(1600);
    dogrula(o.acik(), 'C14 rehber kapaninca (ghYardimKapat) cikar');
  }
  // --- C15 bekleme kosullari
  for (const [ad, hazirla, coz] of [
    ['rehber acik', o => o.ogeler.ghHelpOverlay.classList.add('gh-acik'), o => o.ogeler.ghHelpOverlay.classList.remove('gh-acik')],
    ['baska kart acik', o => o.ogeler.ghSurumYenilikKarti.classList.add('gh-gorunur'), o => o.ogeler.ghSurumYenilikKarti.classList.remove('gh-gorunur')],
    ['veri yenileniyor', o => o.ogeler.appCardStack.classList.add('gh-yenileniyor'), o => o.ogeler.appCardStack.classList.remove('gh-yenileniyor')],
    ['surum yenilemesi', o => { o.ctx.__ghSurumYenilemesiBekliyor = true; }, o => { o.ctx.__ghSurumYenilemesiBekliyor = false; }],
    ['hava verisi yok', o => { o.ctx.lastWeatherRenderSnapshot = null; }, o => { o.ctx.lastWeatherRenderSnapshot = { var: 1 }; }],
    ['gizli sekme', o => { o.ctx.document.visibilityState = 'hidden'; }, o => { o.ctx.document.visibilityState = 'visible'; }]
  ]) {
    const o = ortam();
    hazirla(o); o.kur(); o.ilerle(8000);
    dogrula(!o.acik(), `C15 ${ad}: bekler`);
    coz(o); o.ilerle(1100);
    dogrula(o.acik(), `C15 ${ad}: kosul kalkinca cikar`);
  }
  // --- C16 depo bozuk / yazilamiyor
  {
    const o = ortam({ depoBozuk: true });
    o.kur(); o.ilerle(10000);
    dogrula(!o.bayrak() && !o.acik(), 'C16 depo yoksa gosterilmez (her acilista cikmasin)');
  }
  // --- C17 onizleme (yalniz TEST / yerel), depoya yazmaz, PWA icinde de calisir
  {
    const o = ortam({ host: 'test.rosesunweather.com', arama: '?pwa-onizleme=ios', kip: 'standalone' });
    o.kur(); o.ilerle(1600);
    dogrula(o.acik() && o.birincil() === 'Nasıl yüklenir?', 'C17 TEST PWA icinde ?pwa-onizleme=ios karti gosterir');
    o.esc();
    dogrula(!o.acik() && !('gh_pwa_yukle_ret_sayisi' in o.depo) && !('gh_pwa_yukle_gosterim' in o.depo), 'C17 onizleme sayaclara yazmaz');
    const c = ortam({ host: 'rosesunweather.com', arama: '?pwa-onizleme=ios', kip: 'standalone' });
    c.kur(); c.ilerle(10000);
    dogrula(!c.acik(), 'C17 CANLI da onizleme parametresi yok sayilir');
    const ici = ortam({ host: 'test.rosesunweather.com', arama: '?pwa-onizleme=uygulama-ici', ua: UA.iphoneSafari });
    ici.kur(); ici.ilerle(1600);
    dogrula(ici.acik() && ici.birincil() === 'Bağlantıyı kopyala', 'C17 uygulama-ici onizlemesi');
    const kapali = ortam({ host: 'test.rosesunweather.com', arama: '?pwa-onizleme=masaustu', depo: { gh_pwa_yukle_ret_sayisi: '3' } });
    kapali.kur(); kapali.ilerle(1600);
    dogrula(kapali.acik() && kapali.metin() === METIN.masaustu, 'C17 onizleme sayac doluyken de gosterir');
  }
  // --- C18 kilavuz tusu (elle): adimlar hemen, sayaca yazmaz, rehberi kapatir
  {
    const o = ortam({ depo: { gh_pwa_yukle_ret_sayisi: '3' } });
    o.ogeler.ghHelpOverlay.classList.add('gh-acik');
    o.kur();
    dogrula(!o.bayrak(), 'C18 sayac dolu: otomatik yok');
    await o.ogeler.ghPwaYardimDugme.tetikle('click');
    dogrula(o.acik() && o.adimlarGorunur() && !o.birincilGorunur() && o.sonra() === 'Kapat', 'C18 elle: adimlar acik, ikincil Kapat');
    esit(o.kayit.yardimKapat, 1, 'C18 rehber penceresi kapatilir');
    await o.ogeler.ghPwaYukleKapat.tetikle('click');
    dogrula(!o.acik(), 'C18 x kapatir');
    esit(o.depo.gh_pwa_yukle_ret_sayisi, '3', 'C18 elle kapanis sayaci degistirmez');
    const t = ortam();
    t.kur(); t.olay();
    await t.ogeler.ghPwaYardimDugme.tetikle('click');
    dogrula(t.acik() && t.birincil() === 'Yükle' && t.birincilGorunur(), 'C18 Android + olay: elle de tek dokunus');
  }
  // --- C19 kaynak metinler ceviri icin isaretli (ghKabukCevir dil degisiminde yeniden yazar)
  {
    const o = ortam({ ua: UA.iphoneSafari });
    o.kur(); o.ilerle(3100);
    const li = o.ogeler.ghPwaYukleAdimlar.cocuklar[0];
    dogrula(li.getAttribute('data-gh-i18n') === '' && li.dataset.ghKaynak === ADIMLAR.ios[0], 'C19 adimlar data-gh-i18n + TR kaynak');
    dogrula(o.ogeler.ghPwaYukleMetin.getAttribute('data-gh-i18n') === '' && o.ogeler.ghPwaYukleBirincilMetin.getAttribute('data-gh-i18n') === '', 'C19 metin ve dugme etiketi isaretli');
  }

  if (hatalar.length) {
    console.error(`pwa-yukle-daveti-v10.9.15: ${hatalar.length} HATA / ${kontrol} kontrol`);
    for (const h of hatalar) console.error('  ✗ ' + h);
    process.exit(1);
  }
  console.log(`pwa-yukle-daveti-v10.9.15: PASS (${kontrol} kontrol)`);
})().catch(e => { console.error(e); process.exit(1); });
