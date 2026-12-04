'use strict';
// v10.8.99 Instagram / Facebook takip cagrisi — TAM EKRAN (agsiz sozlesme + zincir mantigi).
// Tarayici ACMAZ: HTML/CSS/sozluk statik denetlenir; zincir (rehber -> 5 sn -> takip ekrani;
// eski Rusca duyurusu v10.9.04ten beri kalici kapali) uretim fonksiyonlari index.html'den cikarilip sahte DOM ve sahte
// saatle vm icinde oynatilir.
//   S  statik: dialog, duz https baglantilar, uygulama semasi yok, karartiya/Esc kapatma yok,
//      basparmak hizasi (alt cubuk + guvenli alan), masaustu kart, acik sema, kontrast,
//      dort dil, kurulum sirasi, rehber damgasi ve Rusca anahtari DEGISMEDI.
//   Z  zincir: ilk ziyaret, Rusca yoksa, eski kullanici, Rusca bekleyen eski kullanici,
//      bir kez, depo yok, bekleme kosullari (rehber/yenileme/yazma/gizli sekme),
//      erken dokunus, baglanti acilinca isaret, odak ve inert geri alinir.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { extractFunction } = require('./lib/source-functions.cjs');

const KOK = path.resolve(__dirname, '..');
const html = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(KOK, 'index.html'), 'utf8');
const ruKaynak = fs.readFileSync(path.join(KOK, 'i18n-ru.js'), 'utf8');

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };

const INSTAGRAM = 'https://www.instagram.com/rosesunweather/';
const FACEBOOK = 'https://www.facebook.com/profile.php?id=61595197539972';

// ---------------------------------------------------------------- S: statik
const ekran = html.match(/<div id="ghSosyalTakip"[\s\S]*?\n  <\/div>\n/)?.[0] || '';
ok(ekran.length > 500, 'takip ekrani HTML blogu bulunamadi');
ok(/role="dialog"/.test(ekran) && /aria-modal="true"/.test(ekran), 'ekran modal dialog olmali');
ok(/aria-labelledby="ghSosyalTakipBaslik"/.test(ekran) && /id="ghSosyalTakipBaslik"/.test(ekran), 'baslik etiketi');
ok(/aria-describedby="ghSosyalTakipMetin"/.test(ekran) && /id="ghSosyalTakipMetin"/.test(ekran), 'aciklama etiketi');
ok(/id="ghSosyalTakipKart" tabindex="-1"/.test(ekran), 'odak karta verilebilmeli (tabindex -1)');
const baglanti = id => ekran.match(new RegExp(`<a id="${id}"[^>]*>`))?.[0] || '';
for (const [id, adres] of [['ghSosyalTakipInstagram', INSTAGRAM], ['ghSosyalTakipFacebook', FACEBOOK]]) {
  const a = baglanti(id);
  ok(a.includes(`href="${adres}"`), `${id}: hedef ${adres} olmali`);
  ok(a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'), `${id}: yeni sekme + noopener noreferrer`);
}
ok(!/href="(?:instagram|fb|intent):/i.test(html), 'uygulama semasi (instagram:// fb:// intent:) kullanilmamali');
ok(!/cplk=/.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'Instagram izleme eki (cplk) adreste olmamali');
ok(/id="ghSosyalTakipTamam"[^>]*class="gh-st-tamam"><span data-gh-i18n>Tamam<\/span>/.test(ekran), 'Tamam dugmesi');
ok(ekran.indexOf('class="gh-st-alt"') > ekran.indexOf('class="gh-st-icerik"'), 'Tamam icerikten sonra, alt cubukta');
ok(/<img class="gh-st-logo" src="\.\/icon-192\.png"/.test(ekran), 'uygulama simgesi (SW onbelleginde)');
const sw = fs.readFileSync(path.join(KOK, 'service-worker.js'), 'utf8');
ok(sw.includes('"./icon-192.png"'), 'icon-192.png service worker onbellek listesinde');
ok(html.indexOf('id="ghSosyalTakip"') > html.indexOf('id="ghGelecekDuyuruKarti"'), 'ekran diger kartlardan sonra (body cocugu)');

// CSS
const cssBas = html.indexOf('/* --- v10.8.99: SOSYAL TAKİP');
const cssSon = html.indexOf('/* Görünüm bölümü eklenince menü genişledi', cssBas);
const css = cssBas > 0 && cssSon > cssBas ? html.slice(cssBas, cssSon) : '';
ok(css.length > 1500, 'takip ekrani CSS blogu bulunamadi');
const kural = sec => css.match(new RegExp(sec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] || '';
const kok = kural('#ghSosyalTakip');
ok(/position: fixed/.test(kok) && /inset: 0/.test(kok), 'tum goruntu alanini kaplar');
const z = Number(kok.match(/z-index: (\d+)/)?.[1]);
const yardimZ = Number(html.match(/#ghHelpOverlay \{[^}]*z-index: (\d+)/)?.[1]);
ok(z > yardimZ && z > 9998, `z-index rehberin (${yardimZ}) ve kartlarin ustunde olmali (bulunan ${z})`);
ok(/background: #0b1324/.test(kok), 'koyu semada zemin OPAK');
ok(!/animation/.test(css), 'v10.8.98 duragan karari: takip ekraninda animasyon yok');
ok(/html\.gh-sosyal-acik, html\.gh-sosyal-acik body \{ overflow: hidden; \}/.test(css), 'arkadaki sayfa kaymaz');
const alt = kural('#ghSosyalTakip .gh-st-alt');
ok(/flex: none/.test(alt) && /env\(safe-area-inset-bottom/.test(alt), 'telefonda Tamam altta, guvenli alan payiyla');
const tamam = kural('#ghSosyalTakip .gh-st-tamam');
ok(Number(tamam.match(/min-height: (\d+)px/)?.[1]) >= 48 && /width: 100%/.test(tamam), 'Tamam en az 48 px ve tam genislik');
ok(/touch-action: manipulation/.test(tamam), 'Tamam cift dokunma yakinlastirmasi beklemez');
const hesap = kural('#ghSosyalTakip .gh-st-hesap');
ok(Number(hesap.match(/min-height: (\d+)px/)?.[1]) >= 48, 'hesap dugmeleri en az 48 px');
ok(/flex: 1 1 auto/.test(kural('#ghSosyalTakip .gh-st-icerik')) && /overflow-y: auto/.test(kural('#ghSosyalTakip .gh-st-icerik')), 'icerik kayabilir, Tamam sabit kalir');
ok(/margin: auto/.test(kural('#ghSosyalTakip .gh-st-govde')), 'guvenli ortalama (uzun icerikte ust kesilmez)');
ok(/@media \(min-width: 768px\) and \(min-height: 600px\) \{\s*#ghSosyalTakip \{[^}]*align-items: center;[^}]*justify-content: center;/.test(css), 'masaustunde ortada kart');
ok(/@media \(min-width: 768px\)[\s\S]*#ghSosyalTakipKart \{[^}]*width: min\(100%, 520px\)/.test(css), 'masaustu kart genisligi 520 px');
ok(/html\[data-scheme="light"\] #ghSosyalTakip \{ background: #F4F8FB;/.test(css), 'acik sema zemini');
ok(/html\[data-scheme="light"\] #ghSosyalTakip \.gh-st-tamam \{ background: #17639B; \}/.test(css), 'acik sema Tamam rengi');

// Kontrast (WCAG): beyaz yazi her dugme renginde >= 4,5
const L = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const K = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const renkler = [
  ...(kural('#ghSosyalTakip .gh-st-instagram').match(/#[0-9A-Fa-f]{6}/g) || []),
  ...(kural('#ghSosyalTakip .gh-st-facebook').match(/#[0-9A-Fa-f]{6}/g) || []),
  ...(tamam.match(/background: (#[0-9A-Fa-f]{6})/) || []).slice(1),
  '#17639B'
];
ok(renkler.length >= 6, `dugme renkleri okunamadi: ${renkler}`);
for (const r of renkler) ok(K(r, '#FFFFFF') >= 4.5, `beyaz yazi ${r} uzerinde ${K(r, '#FFFFFF').toFixed(2)} < 4,5`);
for (const [yazi, zemin] of [['#cbd5e1', '#0b1324'], ['#94a3b8', '#0b1324'], ['#94a3b8', '#0f172a'], ['#2B4763', '#F4F8FB'], ['#52677D', '#F4F8FB'], ['#52677D', '#FFFFFF']]) {
  ok(K(yazi, zemin) >= 4.5, `metin ${yazi} / ${zemin} kontrasti ${K(yazi, zemin).toFixed(2)}`);
}

// Dort dil
const METINLER = [
  'Bizi takip edin!',
  'RoseSun Weather ücretsiz ve reklamsız. Instagram ve Facebook’ta bizi takip ederek yenilikleri ilk siz öğrenin, büyümemize de destek olun.',
  'Instagram’da takip et',
  'Facebook’ta takip et',
  'Uygulama yüklüyse orada, değilse tarayıcıda açılır.',
  'Tamam'
];
const ruBaglam = {};
vm.createContext(ruBaglam);
vm.runInContext(ruKaynak, ruBaglam);
const ruExact = ruBaglam.GH_RU_SOZLUK.exact;
for (const m of METINLER) {
  ok(ekran.includes(`data-gh-i18n>${m}<`), `metin ekranda data-gh-i18n ile: ${m.slice(0, 40)}`);
  for (const dil of ['en', 'de']) {
    const satir = new RegExp(`Object\\.assign\\(UI_EXACT\\.${dil}, \\{[\\s\\S]*?${JSON.stringify(m).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: "([^"]+)"`);
    const ceviri = html.match(satir)?.[1] || '';
    ok(ceviri && !/[çğıöşüÇĞİÖŞÜ]/.test(dil === 'de' ? ceviri.replace(/[öüÖÜ]/g, '') : ceviri), `${dil.toUpperCase()} ceviri yok/sizinti: ${m.slice(0, 40)} -> ${ceviri}`);
  }
  ok(ruExact[m] && /[А-Яа-яЁё]/.test(ruExact[m]) && !/[çğıöşüÇĞİÖŞÜ]/.test(ruExact[m]), `RU ceviri: ${m.slice(0, 40)}`);
}

// Kurulum sirasi ve dokunulmayan anahtarlar
const kurIdx = html.indexOf('\nghSosyalTakipKur();');
ok(kurIdx > html.indexOf('\nghRuscaDuyurusuKur();') && kurIdx < html.indexOf('\nghAcikTemaDuyurusuKur();')
  && kurIdx < html.indexOf('\nghGelecekDuyurusuKur();') && kurIdx < html.indexOf('\nghGecmisDuyurusuKur();'), 'kurulum: Rusca duyurusundan sonra, diger kartlardan once');
ok(html.includes('const GH_YARDIM_DAMGASI = "2026-09-25-15-gun-v1";'), 'rehber damgasi DEGISMEDI (eski kullanici rehberi yeniden gormez)');
ok(html.includes('const GH_RUSCA_DUYURU_ANAHTAR = "gh_duyuru_rusca_v1";'), 'Rusca duyurusu anahtari DEGISMEDI');
ok(html.includes('const GH_SOSYAL_TAKIP_ANAHTAR = "gh_duyuru_sosyal_takip_v1";'), 'takip ekrani anahtari ozellige bagli');
ok(html.includes('const GH_SOSYAL_TAKIP_GECIKME_MS = 5000;'), '5 sn gecikme');
for (const ad of ['ghGecmisDuyuruUygunMu', 'ghGelecekDuyuruUygunMu']) {
  ok(/if \(window\.__ghSosyalTakipBuAcilista\) return false;/.test(extractFunction(html, ad)), `${ad}: takip ekraninin acilisinda kart cikmaz`);
}
ok(/if \(window\.__ghSosyalTakipBuAcilista\) return;/.test(extractFunction(html, 'ghAcikTemaDuyurusuTetikle')), 'acik tema karti takip ekraninin acilisinda cikmaz');
const kurGovde = extractFunction(html, 'ghSosyalTakipKur');
const sosyalGovde = ['ghSosyalTakipAc', 'ghSosyalTakipKapat', 'ghSosyalTakipTetikle', 'ghSosyalTakipKur'].map(ad => extractFunction(html, ad)).join('\n');
ok(!/Escape/.test(sosyalGovde), 'Esc takip ekranini kapatmaz');
ok(!/e\.target === ov/.test(kurGovde) && !/ov\.addEventListener\("click"/.test(kurGovde), 'karartiya dokunmak kapatmaz');

// ---------------------------------------------------------------- Z: zincir
const sabitBas = html.indexOf('const GH_SOSYAL_TAKIP_ANAHTAR');
const sabitler = html.slice(sabitBas, html.indexOf('function ghSosyalTakipBekliyorMu', sabitBas));
ok(/let ghSosyalTakipKalanDeneme = \d+;/.test(sabitler), 'sinirli yeniden deneme sayaci');
const FONKSIYONLAR = [
  'ghYardimKapat', 'ghRuscaDuyuruBekliyorMu', 'ghRuscaDuyuruGizle', 'ghRuscaDuyuruTetikle', 'ghRuscaDuyurusuKur',
  'ghSosyalTakipBekliyorMu', 'ghSosyalTakipDepoYazilabilirMi', 'ghSosyalTakipAcikMi', 'ghSosyalTakipIsaretle',
  'ghSosyalTakipYaziAlani', 'ghSosyalTakipAc', 'ghSosyalTakipKapat', 'ghSosyalTakipTetikle', 'ghSosyalTakipKur',
  'ghAcikTemaDuyurusuTetikle'
];
const kod = FONKSIYONLAR.map(ad => extractFunction(html, ad)).join('\n');
const DAMGA = '2026-09-25-15-gun-v1';

function kur({ depo = {}, ilkZiyaret = false, depoBozuk = false } = {}) {
  let saat = 1e9;
  let sira = 0;
  const zamanlayicilar = new Map();
  const ctx = {};
  ctx.window = ctx;
  ctx.console = console;
  ctx.Array = Array;
  ctx.String = String;
  ctx.Date = { now: () => saat };
  ctx.setTimeout = (f, ms) => { const id = ++sira; zamanlayicilar.set(id, { f, t: saat + (ms || 0), id }); return id; };
  ctx.clearTimeout = id => { zamanlayicilar.delete(id); };
  const ilerlet = ms => {
    const hedef = saat + ms;
    for (;;) {
      let en = null;
      for (const z of zamanlayicilar.values()) if (z.t <= hedef && (!en || z.t < en.t || (z.t === en.t && z.id < en.id))) en = z;
      if (!en) break;
      zamanlayicilar.delete(en.id);
      saat = en.t;
      en.f();
    }
    saat = hedef;
  };
  const harita = new Map(Object.entries(depo));
  ctx.localStorage = {
    getItem: k => { if (depoBozuk) throw new Error('SecurityError'); return harita.has(k) ? harita.get(k) : null; },
    setItem: (k, v) => { if (depoBozuk) throw new Error('SecurityError'); harita.set(k, String(v)); },
    removeItem: k => { if (depoBozuk) throw new Error('SecurityError'); harita.delete(k); }
  };
  const belgeDinleyici = {};
  class Ogeler {
    constructor(id, { tag = 'DIV', yazi = false, cls = [] } = {}) {
      this.id = id; this.tagName = tag; this.yazi = yazi; this.inert = false; this.isConnected = true;
      this.isContentEditable = false; this.scrollTop = 0; this.attrs = new Map(); this.dinleyici = {};
      const c = new Set(cls);
      this.classList = { contains: x => c.has(x), add: x => c.add(x), remove: x => c.delete(x) };
      this.odaklar = [];
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    addEventListener(t, f) { (this.dinleyici[t] ||= []).push(f); }
    tetikle(t, ek = {}) {
      const olay = { defaultPrevented: false, target: this, preventDefault() { this.defaultPrevented = true; }, ...ek };
      for (const f of this.dinleyici[t] || []) f(olay);
      return olay;
    }
    focus() { ctx.document.activeElement = this; }
    matches() { return this.yazi; }
    querySelector() { return null; }
    querySelectorAll() { return this.odaklar; }
  }
  ctx.HTMLElement = Ogeler;
  const o = {};
  for (const id of ['appCardStack', 'ghHelpOverlay', 'ghRuscaDuyuruKarti', 'ghRuscaDuyuruTamam', 'ghYenilikKarti',
    'ghGecmisDuyuruKarti', 'ghGelecekDuyuruKarti', 'ghSosyalTakip', 'ghSosyalTakipKart', 'ghSosyalTakipInstagram',
    'ghSosyalTakipFacebook', 'ghSosyalTakipTamam']) o[id] = new Ogeler(id);
  o.arama = new Ogeler('locationInput', { tag: 'INPUT', yazi: true });
  o.betik = new Ogeler('', { tag: 'SCRIPT' });
  o.ghSosyalTakip.odaklar = [o.ghSosyalTakipInstagram, o.ghSosyalTakipFacebook, o.ghSosyalTakipTamam];
  const govde = new Ogeler('body', { tag: 'BODY' });
  govde.children = [o.appCardStack, o.ghHelpOverlay, o.ghRuscaDuyuruKarti, o.ghYenilikKarti, o.ghSosyalTakip, o.betik];
  let suruklenen = false;
  ctx.document = {
    body: govde,
    documentElement: new Ogeler('html', { tag: 'HTML' }),
    visibilityState: 'visible',
    activeElement: govde,
    getElementById: id => o[id] || null,
    querySelector: () => (suruklenen ? o.appCardStack : null),
    addEventListener: (t, f) => { (belgeDinleyici[t] ||= []).push(f); },
    removeEventListener: (t, f) => { belgeDinleyici[t] = (belgeDinleyici[t] || []).filter(x => x !== f); }
  };
  const belgeOlay = (t, olay = {}) => { for (const f of [...(belgeDinleyici[t] || [])]) f(olay); };
  vm.createContext(ctx);
  vm.runInContext(`
    const GH_YARDIM_ANAHTAR = "gh_yardim_gorulen";
    const GH_YARDIM_DAMGASI = ${JSON.stringify(DAMGA)};
    const GH_RUSCA_DUYURU_ANAHTAR = "gh_duyuru_rusca_v1";
    const GH_ACIK_TEMA_DUYURU_ANAHTAR = "gh_duyuru_acik_tema_v2";
    let ghYardimIlkZiyaret = ${ilkZiyaret ? 'true' : 'false'};
    let ghRuscaDuyuruZamanlayici = null;
    let ghRuscaDuyuruKalanDeneme = 40;
    let ghTemaDuyuruZamanlayici = null;
    let ghTemaDuyuruKalanDeneme = 60;
    function ghRuscaPaylas() { return Promise.resolve(false); }
    ${sabitler}
    ${kod}
    globalThis.__api = { ghYardimKapat, ghRuscaDuyuruGizle, ghSosyalTakipKur, ghRuscaDuyurusuKur, ghSosyalTakipKapat,
      ghAcikTemaDuyurusuTetikle, sonYazmaYaz: v => { ghSosyalTakipSonYazma = v; } };
  `, ctx);
  const acik = () => o.ghSosyalTakip.classList.contains('gh-acik');
  const rusca = () => o.ghRuscaDuyuruKarti.classList.contains('gh-gorunur');
  // Uretimdeki acilis sirasi (ghYardimKur rehberi kendi acar; burada sinifla taklit edilir).
  const acilis = () => {
    if (ilkZiyaret) o.ghHelpOverlay.classList.add('gh-acik');
    ctx.__api.ghRuscaDuyurusuKur();
    ctx.__api.ghSosyalTakipKur();
    ctx.__api.ghAcikTemaDuyurusuTetikle(2000);
  };
  return { ctx, o, api: ctx.__api, ilerlet, harita, acik, rusca, acilis, belgeOlay, surukle: v => { suruklenen = v; }, saat: () => saat };
}

// Z1 ilk ziyaret: rehber -> Tamam -> 5 sn -> takip ekrani
// (v10.9.04 CANLI onayi: eski Rusca duyurusu kalici kapali; Rusca dil destegi aynen yerinde)
{
  const t = kur({ ilkZiyaret: true });
  t.acilis();
  t.ilerlet(30000);
  ok(!t.acik() && !t.rusca(), 'Z1: rehber acikken takip ekrani ve Rusca karti cikmaz');
  t.api.ghYardimKapat();
  t.ilerlet(1500);
  ok(!t.rusca() && !t.acik(), 'Z1: rehber kapaninca eski Rusca karti artik cikmaz (v10.9.04)');
  t.ilerlet(3499);
  ok(!t.acik(), 'Z1: rehberden sonra 5 sn dolmadan takip ekrani yok');
  t.ilerlet(1);
  ok(t.acik() && !t.rusca(), 'Z1: rehberden 5 sn sonra takip ekrani acik, Rusca karti yok');
  ok(t.harita.get('gh_duyuru_rusca_v1') == null, 'Z1: Rusca anahtari yazilmadi (tercihlere dokunulmaz)');
  ok(t.o.ghSosyalTakip.getAttribute('aria-hidden') === 'false', 'Z1: aria-hidden false');
  ok(t.ctx.document.activeElement === t.o.ghSosyalTakipKart, 'Z1: odak karta (Tamam dugmesine degil)');
  ok(t.ctx.document.documentElement.classList.contains('gh-sosyal-acik'), 'Z1: sayfa kaydirmasi kilitli');
  ok(t.o.appCardStack.inert && t.o.ghHelpOverlay.inert && !t.o.ghSosyalTakip.inert && !t.o.betik.inert, 'Z1: arkadaki sayfa inert, ekranin kendisi degil');
  ok(t.harita.get('gh_duyuru_sosyal_takip_v1') == null, 'Z1: gosterim tek basina gorulmus saymaz');
  ok(!t.o.ghYenilikKarti.classList.contains('gh-gorunur'), 'Z1: ayni acilista acik tema karti cikmaz');
  // erken dokunus yok sayilir
  t.ilerlet(500);
  t.o.ghSosyalTakipTamam.tetikle('click');
  ok(t.acik(), 'Z1: acilistan sonraki ilk 900 ms Tamam dokunusu yok sayilir');
  const erken = t.o.ghSosyalTakipInstagram.tetikle('click');
  ok(erken.defaultPrevented && t.harita.get('gh_duyuru_sosyal_takip_v1') == null, 'Z1: ilk 900 ms baglanti dokunusu baska uygulamaya gotirmez');
  // Tab ekranin icinde doner
  t.o.ghSosyalTakipTamam.focus();
  const tab = t.o.ghSosyalTakip.tetikle('keydown', { key: 'Tab', shiftKey: false });
  ok(tab.defaultPrevented && t.ctx.document.activeElement === t.o.ghSosyalTakipInstagram, 'Z1: Tab son dugmeden ilke doner');
  const esc = t.o.ghSosyalTakip.tetikle('keydown', { key: 'Escape' });
  ok(t.acik() && !esc.defaultPrevented, 'Z1: Esc kapatmaz');
  t.ilerlet(500);
  const ig = t.o.ghSosyalTakipInstagram.tetikle('click');
  ok(!ig.defaultPrevented && /^instagram:\d+$/.test(t.harita.get('gh_duyuru_sosyal_takip_v1') || '') && t.acik(),
    'Z1: Instagram acilinca isaretlenir, ekran acik kalir (Facebook da takip edilebilsin)');
  t.o.ghSosyalTakipTamam.tetikle('click');
  ok(!t.acik() && t.o.ghSosyalTakip.getAttribute('aria-hidden') === 'true', 'Z1: Tamam kapatir');
  ok(/^instagram:/.test(t.harita.get('gh_duyuru_sosyal_takip_v1')), 'Z1: Tamam onceki baglanti isaretini ezmez');
  ok(!t.o.appCardStack.inert && !t.o.ghHelpOverlay.inert && !t.ctx.document.documentElement.classList.contains('gh-sosyal-acik'), 'Z1: inert ve kaydirma kilidi geri alinir');
}

// Z2 ilk ziyaret, Rusca duyurusu daha once gorulmus: rehberden 5 sn sonra, acik tema cikmaz
{
  const t = kur({ ilkZiyaret: true, depo: { gh_duyuru_rusca_v1: '1' } });
  t.acilis();
  t.ilerlet(10000);
  t.api.ghYardimKapat();
  t.ilerlet(4999);
  ok(!t.acik() && !t.rusca(), 'Z2: Rusca yoksa rehberden sonra 5 sn dolmadan bir sey yok');
  t.ilerlet(1);
  ok(t.acik(), 'Z2: Rusca yoksa rehberden 5 sn sonra takip ekrani');
  t.ilerlet(10000);
  ok(!t.o.ghYenilikKarti.classList.contains('gh-gorunur'), 'Z2: acik tema karti sonraki acilisa kalir');
}

// Z3 eski kullanici (rehber + Rusca gorulmus): acilistan 5 sn sonra
{
  const t = kur({ depo: { gh_yardim_gorulen: DAMGA, gh_duyuru_rusca_v1: '1' } });
  t.acilis();
  ok(t.ctx.__ghSosyalTakipBuAcilista === true, 'Z3: oncelik bayragi yazildi (Gelecek/Gecmis bu acilista susar)');
  t.ilerlet(4999);
  ok(!t.acik(), 'Z3: 5 sn dolmadan yok');
  t.ilerlet(1);
  ok(t.acik(), 'Z3: eski kullanicida acilistan 5 sn sonra');
  ok(!t.o.ghYenilikKarti.classList.contains('gh-gorunur'), 'Z3: acik tema karti ayni acilista yok');
  t.ilerlet(1000);
  t.o.ghSosyalTakipTamam.tetikle('click');
  ok(!t.acik() && /^tamam:\d+$/.test(t.harita.get('gh_duyuru_sosyal_takip_v1') || ''), 'Z3: Tamam kapatir ve isaretler');
  // ikinci acilis: bir daha cikmaz, bayrak yazilmaz
  const t2 = kur({ depo: Object.fromEntries(t.harita) });
  t2.acilis();
  t2.ilerlet(60000);
  ok(!t2.acik() && t2.ctx.__ghSosyalTakipBuAcilista !== true, 'Z3: ikinci acilista cikmaz, diger kartlarin sirasi geri gelir');
}

// Z4 rehberi gormus ama Rusca duyurusunu gormemis eski kullanici: Rusca karti artik cikmaz -> 5 sn -> takip
// (v10.9.04 CANLI onayi: eski Rusca duyurusu kalici kapali)
{
  const t = kur({ depo: { gh_yardim_gorulen: DAMGA } });
  t.acilis();
  t.ilerlet(2000);
  ok(!t.rusca() && !t.acik(), 'Z4: eski Rusca karti cikmaz (v10.9.04)');
  t.ilerlet(2999);
  ok(!t.acik(), 'Z4: 5 sn dolmadan takip ekrani yok');
  t.ilerlet(1);
  ok(t.acik() && !t.rusca(), 'Z4: acilistan 5 sn sonra takip ekrani, Rusca karti yok');
  ok(t.harita.get('gh_duyuru_rusca_v1') == null, 'Z4: Rusca anahtari yazilmadi');
}

// Z5 depo yok / yazilamiyor: hic gosterilmez (her acilista cikmasin)
{
  const t = kur({ depoBozuk: true });
  t.acilis();
  t.ilerlet(60000);
  ok(!t.acik(), 'Z5: depo yazilamiyorsa gosterilmez');
}

// Z6 bekleme kosullari: rehber acik / veri yenileniyor / kart surukleniyor / yazma / gizli sekme
{
  const t = kur({ depo: { gh_yardim_gorulen: DAMGA, gh_duyuru_rusca_v1: '1' } });
  t.acilis();
  t.o.appCardStack.classList.add('gh-yenileniyor');
  t.ilerlet(8000);
  ok(!t.acik(), 'Z6: veri yenilenirken acilmaz');
  t.o.appCardStack.classList.remove('gh-yenileniyor');
  t.surukle(true);
  t.ilerlet(3000);
  ok(!t.acik(), 'Z6: kart surukleniyorken acilmaz');
  t.surukle(false);
  t.o.arama.focus();
  t.api.sonYazmaYaz(t.saat());
  t.ilerlet(1000);
  ok(!t.acik(), 'Z6: arama kutusuna yazilirken acilmaz');
  t.ilerlet(3500);
  ok(t.acik(), 'Z6: yazmaya 4 sn ara verilince acilir (odak karta gecer, klavye kapanir)');
  t.ilerlet(1000);
  t.o.ghSosyalTakipTamam.tetikle('click');
  ok(t.ctx.document.activeElement !== t.o.arama, 'Z6: kapaninca arama kutusuna odak geri verilmez (klavye kendiliginden acilmasin)');
}
{
  const t = kur({ depo: { gh_yardim_gorulen: DAMGA, gh_duyuru_rusca_v1: '1' } });
  t.ctx.document.visibilityState = 'hidden';
  t.acilis();
  t.ilerlet(120000);
  ok(!t.acik(), 'Z6: gizli sekmede acilmaz, deneme hakki yakilmaz');
  t.ctx.document.visibilityState = 'visible';
  t.belgeOlay('visibilitychange');
  t.ilerlet(4999);
  ok(!t.acik(), 'Z6: sekmeye donunce 5 sn yeniden sayilir');
  t.ilerlet(1);
  ok(t.acik(), 'Z6: sekmeye donuldukten 5 sn sonra acilir');
}
{
  const t = kur({ depo: { gh_yardim_gorulen: DAMGA, gh_duyuru_rusca_v1: '1' } });
  t.ctx.__ghSurumYenilemesiBekliyor = true;
  t.acilis();
  t.ilerlet(20000);
  ok(!t.acik(), 'Z6: surum yenilemesi bekliyorken acilmaz (sayfa birazdan yeniden yuklenecek)');
}

if (hatalar.length) {
  console.error(`sosyal-takip-v10.8.99: ${hatalar.length}/${kontrol} kontrol KALDI`);
  for (const h of hatalar) console.error('  - ' + h);
  process.exit(1);
}
console.log(`Sosyal takip tam ekran (v10.8.99): PASS (${kontrol} kontrol)`);
