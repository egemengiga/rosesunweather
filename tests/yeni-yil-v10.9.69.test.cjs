#!/usr/bin/env node
/* v10.9.69 — Yeni Yil 2027 temasi ve tek seferlik bildirim kilidi (agsiz, tarayicisiz).
 * A) Tema: menu secenegi, CSS paletleri (koyu/acik), meteorolojik ton kartlarina dokunmama,
 *    getThemePreference / applyTheme / anti-FOUC dallari, susler yalniz newyear temasinda,
 *    hareket azaltma, kar yagdirmama.
 * B) Bildirim modulu (IIFE) sahte DOM ile vm icinde calistirilir: tarih penceresi (yerel takvim,
 *    02.12.2026-07.01.2027 dahil), her secimin kaydi, temanin yalniz "dene" ile degismesi,
 *    depo yazilamazsa gosterilmemesi, PWA karti onceligi, ilk ziyarette rehberi beklemesi,
 *    TEST onizlemesi (depoya yazmaz, CANLI adreste calismaz), kutlama seridi metni.
 * C) Oncelik zinciri: rehber kapaninca PWA -> Yeni Yil -> ses; alt duzey kartlar bayragi gorur.
 * D) Dort dil: EN/DE index.html, RU i18n-ru.js (index.html Kiril butcesine dokunulmaz). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const KOK = path.resolve(__dirname, "..");
const HTML = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(KOK, "index.html"), "utf8");
const RU = fs.readFileSync(path.join(KOK, "i18n-ru.js"), "utf8");

let gecen = 0;
const hatalar = [];
function dogrula(kosul, ad) { if (kosul) gecen++; else hatalar.push(ad); }
function esit(gelen, beklenen, ad) {
  if (gelen === beklenen) gecen++;
  else hatalar.push(`${ad}\n      beklenen: ${JSON.stringify(beklenen)}\n      gelen   : ${JSON.stringify(gelen)}`);
}

/* ---------- A) Tema ---------- */
dogrula(HTML.includes('data-theme-choice="newyear"') && HTML.includes('data-theme-check="newyear"'), "menude Yeni Yil secenegi ve onay isareti var");
const menu = HTML.slice(HTML.indexOf('id="ghThemeDropdown"'), HTML.indexOf("</div>", HTML.indexOf('data-theme-choice="summer"')));
const sira = ['data-theme-choice="default"', 'data-theme-choice="chocolate"', 'data-theme-choice="newyear"', 'data-theme-choice="auto"'].map(x => menu.indexOf(x));
dogrula(sira.every((v, i) => v > 0 && (i === 0 || v > sira[i - 1])), `menu sirasi Klasik -> Cikolata -> Yeni Yil -> Otomatik (${sira})`);
const nyDugme = menu.slice(menu.indexOf('data-theme-choice="newyear"') - 400, menu.indexOf('data-theme-check="newyear"'));
dogrula(nyDugme.includes(">🎉<") && nyDugme.includes("data-gh-i18n>Yeni Yıl<"), "Yeni Yil seceneginde 🎉 ve cevrilebilir etiket");
dogrula(nyDugme.includes("border-b border-slate-800/60 pb-2 mb-1"), "ayirici cizgi Yeni Yil seceneginin altinda (Otomatik grubundan once)");
const cikDugme = menu.slice(menu.indexOf('data-theme-choice="chocolate"') - 400, menu.indexOf('data-theme-check="chocolate"'));
dogrula(!cikDugme.includes("border-b border-slate-800/60"), "Cikolata seceneginden ayirici kaldirildi (tek ayirici)");

const koyu = HTML.match(/html\[data-theme="newyear"\] \{([^}]*)\}/);
dogrula(!!koyu, "koyu newyear degisken blogu var");
if (koyu) {
  for (const [ad, deger] of [["--gh-theme-bg", "#15251F"], ["--gh-theme-accent", "#E7BC68"], ["--gh-sabit-yazi", "#E7BC68"]]) {
    dogrula(new RegExp(ad + ":\\s*" + deger + ";").test(koyu[1]), `koyu ${ad} = ${deger}`);
  }
  dogrula(/--gh-theme-card-bg:\s*rgba\(36, 56, 46/.test(koyu[1]), "koyu kart #24382E tonunda");
}
const acik = HTML.match(/html\[data-scheme="light"\]\[data-theme="newyear"\] \{([^}]*)\}/);
dogrula(!!acik, "acik newyear degisken blogu var");
if (acik) {
  for (const [ad, deger] of [["--gh-theme-bg", "#FAF4E7"], ["--gh-theme-card-bg", "#FFFCF3"], ["--gh-theme-accent", "#843442"], ["--gh-sabit-yazi", "#843442"]]) {
    dogrula(new RegExp(ad + ":\\s*" + deger + ";").test(acik[1]), `acik ${ad} = ${deger}`);
  }
  dogrula(!/--gh-sabit-yazi:\s*#A47A28/.test(acik[1]), "acikta yazi vurgusu altin degil (kontrast)");
}
dogrula(HTML.indexOf('html[data-theme="newyear"] {') < HTML.indexOf('html[data-scheme="light"] {\n      color-scheme: light;'), "koyu blok acik taban kuralindan once (acik taban ezsin, acik newyear sonra gelsin)");
dogrula(HTML.indexOf('html[data-scheme="light"][data-theme="newyear"] {') > HTML.indexOf('html[data-scheme="light"] {\n      color-scheme: light;'), "acik newyear blogu acik taban kuralindan sonra");
dogrula(!/data-theme="newyear"\][^{]*(\[data-metric-card\]|\.metric-tone)/.test(HTML), "newyear meteorolojik ton kartlarina dokunmaz");
dogrula(/html\[data-theme="newyear"\] #currentWeather::before \{[^}]*pointer-events: none;/.test(HTML), "isik dizisi tiklama almaz");
dogrula(/html\[data-theme="newyear"\] #currentWeather\[data-gh-kutlama\]::after \{[^}]*content: attr\(data-gh-kutlama\);/.test(HTML), "kutlama seridi yalniz newyear + data-gh-kutlama ile");
const anim = HTML.match(/html\[data-theme="newyear"\] #currentWeather::before \{[^}]*background-image: (url\("[^"]*"\))/);
const acikDizi = HTML.match(/html\[data-scheme="light"\]\[data-theme="newyear"\] #currentWeather::before \{ background-image: (url\("[^"]*"\))/);
for (const [ad, gorsel] of [["koyu", anim], ["acik", acikDizi]]) {
  dogrula(!!gorsel && !/animation|keyframes|%3Canimate/i.test(gorsel[1]), `isik dizisi ${ad} gorunumde duragan`);
}
let svgCozuldu = false;
try { decodeURIComponent(anim[1].slice(5, -2).replace("data:image/svg+xml,", "")); svgCozuldu = true; } catch (_) {}
dogrula(svgCozuldu, "isik dizisi data URI gecerli yuzde kodlamasi");
dogrula(/@media \(prefers-reduced-motion: reduce\) \{\s*#ghYeniYilDuyuru\.gh-gorunur, #ghYeniYilDuyuru \.gh-yy-kart \{ animation: none; \}\s*#ghYeniYilDuyuru \.gh-yy-konfeti \{ display: none; \}/.test(HTML), "hareket azaltmada bildirim animasyonsuz, konfeti yok");
dogrula(!/animation|keyframes/i.test(HTML.split('<style id="gh-new-year-scene-style">')[1]?.split("</style>")[0] ?? "animation"), "sahne statik; hareketli kar yok");
dogrula(/"auto", "autumn", "winter", "spring", "summer", "default", "chocolate", "newyear"\]\.includes\(saved\)/.test(HTML), "getThemePreference newyear tercihini kabul eder");
dogrula(/newyear: "🎉"/.test(HTML) && /newyear: "Yeni Yıl"/.test(HTML), "THEME_ICONS ve etiket haritasinda newyear");
dogrula(/else if \(visualTheme === "newyear"\) \{ \/\/ v10\.9\.69\s*metaThemeColor\.setAttribute\("content", isLight \? "#FAF4E7" : "#15251F"\);/.test(HTML), "applyTheme theme-color dallari");
dogrula(/\} else if \(theme === "newyear"\) \{\s*tc\.setAttribute\("content", sc === "light" \? "#FAF4E7" : "#15251F"\);/.test(HTML), "ilk cizim (anti-FOUC) theme-color dali");
// Otomatik mod Yeni Yil temasini kendiliginden acmaz.
const belirle = HTML.slice(HTML.indexOf("function determineSeason("), HTML.indexOf("function getThemePreference("));
dogrula(!belirle.includes("newyear"), "Otomatik mevsim karari newyear uretmez");

/* ---------- B) Bildirim modulu (vm) ---------- */
const bas = HTML.indexOf("(function ghYeniYilModulu() {");
const son = HTML.indexOf("})();", bas) + 5;
dogrula(bas > 0 && son > bas, "ghYeniYilModulu IIFE bulundu");
const MODUL = HTML.slice(bas, son);
dogrula(!/^function /m.test(MODUL), "modulde satir basi function yok");
dogrula(MODUL.includes('const BASLANGIC = 20261202;') && MODUL.includes('const BITIS = 20270107;'), "pencere sabitleri 02.12.2026 - 07.01.2027");

function sahteEleman(id) {
  const sinif = new Set();
  const nitelik = {};
  const dinleyici = {};
  return {
    id, nitelik, dinleyici,
    classList: { add: c => sinif.add(c), remove: c => sinif.delete(c), contains: c => sinif.has(c) },
    setAttribute(k, v) { nitelik[k] = String(v); },
    getAttribute(k) { return k in nitelik ? nitelik[k] : null; },
    addEventListener(t, f) { (dinleyici[t] = dinleyici[t] || []).push(f); },
    tikla(hedef) { for (const f of dinleyici.click || []) f({ target: hedef || this }); },
    focus() { ortam.document.activeElement = this; },
    querySelectorAll() { return this.dugmeler || []; },
    contains(x) { return x === this || (this.dugmeler || []).includes(x); }
  };
}
let ortam;
function kur({ simdi = "2026-12-02T10:00:00", depo = {}, yazilamaz = false, host = "rosesunweather.com", arama = "", ilkZiyaret = false, pwa = false } = {}) {
  const ids = ["ghYeniYilDuyuru", "ghYeniYilDene", "ghYeniYilDevam", "ghYeniYilKapat", "currentWeather"];
  const el = Object.fromEntries(ids.map(i => [i, sahteEleman(i)]));
  el.ghYeniYilDuyuru.dugmeler = [el.ghYeniYilKapat, el.ghYeniYilDene, el.ghYeniYilDevam];
  const belgeDinleyici = {};
  const zaman = [];
  const kayit = Object.assign({}, depo);
  const temalar = [];
  const GercekDate = Date;
  const sabit = new GercekDate(simdi).getTime();
  class SahteDate extends GercekDate { constructor(...a) { if (a.length) super(...a); else super(sabit); } static now() { return sabit; } }
  ortam = {
    Date: SahteDate,
    console,
    location: { hostname: host, search: arama },
    URLSearchParams,
    localStorage: {
      getItem: k => (k in kayit ? kayit[k] : null),
      setItem: (k, v) => { if (yazilamaz) throw new Error("QuotaExceeded"); kayit[k] = String(v); },
      removeItem: k => { delete kayit[k]; }
    },
    setTimeout: (f, ms) => { zaman.push({ f, ms }); return zaman.length; },
    clearTimeout: () => {},
    MutationObserver: class { observe() {} },
    translateUiText: t => t,
    selectTheme: t => temalar.push(t),
    ghYardimIlkZiyaret: ilkZiyaret,
    document: {
      visibilityState: "visible",
      activeElement: null,
      body: {},
      documentElement: {},
      getElementById: i => el[i] || null,
      querySelector: () => null,
      contains: () => true,
      addEventListener: (t, f) => { (belgeDinleyici[t] = belgeDinleyici[t] || []).push(f); },
      removeEventListener: (t, f) => { belgeDinleyici[t] = (belgeDinleyici[t] || []).filter(x => x !== f); }
    }
  };
  ortam.window = ortam;
  if (pwa) ortam.__ghPwaYukleBuAcilista = true;
  vm.createContext(ortam);
  vm.runInContext(MODUL, ortam);
  ortam.ghYeniYilKur();
  const bosalt = () => { let n = 0; while (zaman.length && n++ < 100) zaman.shift().f(); };
  const tus = (key, shiftKey = false) => {
    let onlendi = false;
    for (const f of belgeDinleyici.keydown || []) f({ key, shiftKey, preventDefault() { onlendi = true; }, stopPropagation() {} });
    return onlendi;
  };
  const gorunur = () => el.ghYeniYilDuyuru.classList.contains("gh-gorunur");
  return { el, kayit, temalar, zaman, bosalt, tus, gorunur, w: ortam };
}
const ANAHTAR = "rsw_yeniyil_2027_duyuru";

// 1) Pencere icinde, ilk kez: bayrak + gosterim + odak "dene" dugmesinde.
let t = kur();
dogrula(t.w.__ghYeniYilBuAcilista === true, "pencerede: bu acilisin bayragi alinir");
esit(t.zaman[0] && t.zaman[0].ms, 2500, "gosterim 2,5 sn gecikmeyle");
t.bosalt();
dogrula(t.gorunur(), "pencerede ilk kez: bildirim gorunur");
esit(t.el.ghYeniYilDuyuru.getAttribute("aria-hidden"), "false", "gorununce aria-hidden=false");
dogrula(t.w.document.activeElement === t.el.ghYeniYilDene, "odak birincil dugmede");
// Devam: kayit "devam", tema degismez.
t.el.ghYeniYilDevam.tikla();
dogrula(!t.gorunur(), "devam: kapanir");
dogrula(/^devam:\d+$/.test(t.kayit[ANAHTAR] || ""), "devam: secim kaydedilir");
esit(t.temalar.length, 0, "devam: tema degismez");

// 2) Dene: tema newyear, kayit "dene".
t = kur(); t.bosalt(); t.el.ghYeniYilDene.tikla();
esit(JSON.stringify(t.temalar), '["newyear"]', "dene: selectTheme(newyear)");
dogrula(/^dene:\d+$/.test(t.kayit[ANAHTAR] || ""), "dene: secim kaydedilir");

// 3) x, Esc, karartı: kayit "kapat", tema degismez.
t = kur(); t.bosalt(); t.el.ghYeniYilKapat.tikla();
dogrula(/^kapat:/.test(t.kayit[ANAHTAR] || "") && t.temalar.length === 0 && !t.gorunur(), "x: kapat kaydedilir, tema ayni");
t = kur(); t.bosalt(); const onlendi = t.tus("Escape");
dogrula(onlendi && /^kapat:/.test(t.kayit[ANAHTAR] || "") && !t.gorunur(), "Esc: kapat kaydedilir");
t = kur(); t.bosalt(); t.el.ghYeniYilDuyuru.tikla(t.el.ghYeniYilDuyuru);
dogrula(/^kapat:/.test(t.kayit[ANAHTAR] || "") && !t.gorunur(), "karartiya dokunma: kapat kaydedilir");
t = kur(); t.bosalt(); t.el.ghYeniYilDuyuru.tikla(t.el.ghYeniYilDene);
dogrula(t.gorunur() && !t.kayit[ANAHTAR], "kart icine dokunma karartı sayilmaz");
// Odak tuzagi: son dugmeden Tab ilk dugmeye doner.
t = kur(); t.bosalt(); t.el.ghYeniYilDevam.focus(); t.tus("Tab");
dogrula(t.w.document.activeElement === t.el.ghYeniYilKapat, "Tab odagi bildirim icinde tutar");
// Kapandiktan sonra tus dinleyicisi kalkar.
t = kur(); t.bosalt(); t.el.ghYeniYilDevam.tikla();
dogrula(t.tus("Escape") === false, "kapaninca Esc dinleyicisi birakilir");

// 4) Daha once secim yapilmis: hic gosterilmez, bayrak yok.
t = kur({ depo: { [ANAHTAR]: "devam:1" } }); t.bosalt();
dogrula(!t.gorunur() && !t.w.__ghYeniYilBuAcilista, "kayit varsa bir daha gosterilmez");

// 5) Tarih sinirlari (cihazin yerel takvimi).
for (const [simdi, beklenen] of [["2026-12-01T23:59:00", false], ["2026-12-02T00:00:00", true], ["2026-12-31T23:59:00", true], ["2027-01-01T00:01:00", true], ["2027-01-07T23:59:00", true], ["2027-01-08T00:00:00", false], ["2027-12-05T12:00:00", false]]) {
  t = kur({ simdi }); t.bosalt();
  esit(t.gorunur(), beklenen, `tarih ${simdi}: gosterim ${beklenen}`);
}
const p = vm.runInContext("ghYeniYilPencerede", ortam);
esit(p(new Date(2026, 11, 2)) && p(new Date(2027, 0, 7)) && !p(new Date(2026, 11, 1)) && !p(new Date(2027, 0, 8)), true, "ghYeniYilPencerede sinirlari dahil");

// 6) Depo yazilamiyor: gosterilmez (her acilista yeniden cikmasin).
t = kur({ yazilamaz: true }); t.bosalt();
dogrula(!t.gorunur() && !t.w.__ghYeniYilBuAcilista, "depo yazilamazsa gosterilmez");

// 7) PWA yukle karti bu acilisi aldiysa Yeni Yil sonraki acilisa kalir.
t = kur({ pwa: true }); t.bosalt();
dogrula(!t.gorunur() && !t.w.__ghYeniYilBuAcilista && !t.kayit[ANAHTAR], "PWA kartinin acilisinda Yeni Yil beklemede, kayit yazilmaz");

// 8) Ilk ziyaret: bayrak alinir ama rehber kapanana kadar zamanlayici kurulmaz.
t = kur({ ilkZiyaret: true });
dogrula(t.w.__ghYeniYilBuAcilista === true && t.zaman.length === 0, "ilk ziyarette rehberi bekler");
t.w.ghYeniYilTetikle(1500); esit(t.zaman[0] && t.zaman[0].ms, 1500, "rehber kapaninca 1,5 sn sonra");
t.bosalt(); dogrula(t.gorunur(), "rehberden sonra gorunur");

// 9) Baska kart aciksa bekler.
t = kur();
t.el.ghPwaYukleKarti = sahteEleman("ghPwaYukleKarti");
t.el.ghPwaYukleKarti.classList.add("gh-gorunur");
t.zaman.shift().f();
dogrula(!t.gorunur() && t.zaman.length === 1 && t.zaman[0].ms === 1000, "baska kart acikken 1 sn arayla bekler");

// 10) TEST onizlemesi.
t = kur({ host: "test.rosesunweather.com", arama: "?yeniyil-onizleme=1", depo: { [ANAHTAR]: "dene:1" }, simdi: "2027-03-01T12:00:00" }); t.bosalt();
dogrula(t.gorunur(), "TEST onizlemesi kayit ve tarih disinda da gosterir");
t.el.ghYeniYilDevam.tikla();
esit(t.kayit[ANAHTAR], "dene:1", "onizleme depoya yazmaz");
t = kur({ host: "rosesunweather.com", arama: "?yeniyil-onizleme=1", depo: { [ANAHTAR]: "dene:1" } }); t.bosalt();
dogrula(!t.gorunur(), "CANLI adreste onizleme parametresi calismaz");

// 11) Kutlama seridi metni.
t = kur();
esit(t.el.currentWeather.getAttribute("data-gh-kutlama"), "✧ Mutlu Yıllar! ✧", "kutlama seridi metni");

/* ---------- C) Oncelik zinciri ---------- */
const yardimKapat = HTML.slice(HTML.indexOf("function ghYardimKapat() {"), HTML.indexOf("function ghYardimKur() {"));
const z = ["window.__ghPwaYukleBuAcilista && typeof window.ghPwaYukleTetikle", "window.__ghYeniYilBuAcilista && typeof window.ghYeniYilTetikle", "window.__ghSurumYenilikBuAcilista && typeof ghSurumYenilikTetikle"].map(x => yardimKapat.indexOf(x));
dogrula(z.every((v, i) => v > 0 && (i === 0 || v > z[i - 1])), `rehber kapaninca PWA -> Yeni Yil -> ses (${z})`);
const kurulum = ['if (typeof window.ghPwaYukleKur === "function") window.ghPwaYukleKur();', 'if (typeof window.ghYeniYilKur === "function") window.ghYeniYilKur();', "ghSurumYenilikleriKur();"].map(x => HTML.indexOf("\n" + x));
dogrula(kurulum.every((v, i) => v > 0 && (i === 0 || v > kurulum[i - 1])), `kurulum sirasi PWA -> Yeni Yil -> ses (${kurulum})`);
esit((HTML.match(/if \(window\.__ghYeniYilBuAcilista\) return;/g) || []).length, 4, "ses / Cikolata / Rusca / acik tema bu acilista kurulmaz (v10.9.72 sosyal takip ekrani kaldirildi)");
esit((HTML.match(/if \(window\.__ghYeniYilBuAcilista\) return false;/g) || []).length, 2, "Gelecek ve Gecmis uygunlugu bu acilista false");
dogrula(/const baskaDuyuru = [^;]*window\.__ghYeniYilBuAcilista/.test(HTML), "masaustu PWA karti Yeni Yil acilisini yutmaz");
esit((HTML.match(/"ghPwaYukleKarti", "ghYeniYilDuyuru"\]/g) || []).length, 2, "ses / Cikolata bekleme listeleri Yeni Yil bildirimini bekler (v10.9.72 sosyal takip ekrani kaldirildi)");
dogrula(HTML.includes('"ghGelecekDuyuruKarti", "ghYeniYilDuyuru"];'), "PWA modulu Yeni Yil bildirimi acikken bekler");

/* ---------- Isaretleme ---------- */
const dlg = HTML.slice(HTML.indexOf('<div id="ghYeniYilDuyuru"'), HTML.indexOf('<!-- v10.9.15: "Uygulama olarak yükle" daveti'));
dogrula(/role="dialog" aria-modal="true" aria-labelledby="ghYeniYilBaslik" aria-describedby="ghYeniYilMetin" aria-hidden="true"/.test(dlg), "bildirim erisilebilir dialog");
for (const id of ["ghYeniYilKapat", "ghYeniYilDene", "ghYeniYilDevam", "ghYeniYilBaslik", "ghYeniYilMetin"]) dogrula(dlg.includes(`id="${id}"`), `#${id} var`);
dogrula(dlg.includes('class="gh-yy-sahne" aria-hidden="true"') && dlg.includes(">2027</text>"), "sahne suslemesi ekran okuyucudan gizli, 2027 yazisi var");
dogrula(dlg.includes('fill="#25875C"') && dlg.includes('fill="#CB4049"'), "Fistik atkisi zumrut + kirmizi");
dogrula(!/Noel|Christmas|Weihnacht|santa|🎄|🎅|🦌/i.test(dlg), "bildirimde Noel ogesi yok");
const tr = ["Yeni Yıl", "Mutlu Yıllar!", "Yeni yıla renkli bir başlangıç!", "RoseSun Weather'ın yeni yıla özel hazırlanan temasını denemek ister misiniz?", "Yeni yılda sağlıklı, mutlu ve güzel havalar sizinle olsun!", "Yeni yılda da havanız Fıstık gibi olsun!", "Yeni yıl temasını dene", "Mevcut temamla devam et"];
for (const k of tr.slice(1)) dogrula(dlg.includes(`data-gh-i18n>${k}<`), `bildirimde cevrilebilir metin: ${k}`);
dogrula(HTML.includes('const yyKapat = document.getElementById("ghYeniYilKapat")'), "x dugmesinin aria-label cevirisi");

/* ---------- D) Dort dil ---------- */
const enBlok = HTML.slice(HTML.indexOf("/* v10.9.69 — Yeni Yıl 2027"), HTML.indexOf("/* v10.8.94 — Rusça (RU) sözlüğü AYRI DOSYADADIR"));
const beklenenEn = { "Yeni Yıl": "New Year", "Mutlu Yıllar!": "Happy New Year!" };
const beklenenDe = { "Yeni Yıl": "Neujahr", "Mutlu Yıllar!": "Frohes neues Jahr!" };
const beklenenRu = { "Yeni Yıl": "Новый год", "Mutlu Yıllar!": "С Новым годом!" };
for (const k of tr) {
  dogrula((enBlok.match(new RegExp(JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ":", "g")) || []).length === 2, `EN ve DE anahtari: ${k}`);
  dogrula(RU.includes(JSON.stringify(k) + ":"), `RU anahtari (i18n-ru.js): ${k}`);
}
for (const [k, v] of Object.entries(beklenenEn)) dogrula(enBlok.includes(`${JSON.stringify(k)}: ${JSON.stringify(v)}`), `EN ${k} = ${v}`);
for (const [k, v] of Object.entries(beklenenDe)) dogrula(enBlok.includes(`${JSON.stringify(k)}: ${JSON.stringify(v)}`), `DE ${k} = ${v}`);
for (const [k, v] of Object.entries(beklenenRu)) dogrula(RU.includes(`${JSON.stringify(k)}: ${JSON.stringify(v)}`), `RU ${k} = ${v}`);
dogrula(!/[Ѐ-ӿ]/.test(enBlok + MODUL + dlg), "yeni index.html eklerinde Kiril yok (butce i18n-ru.js)");

console.log(`yeni-yil-v10.9.69: ${hatalar.length ? hatalar.length + " HATA / " : ""}${gecen + hatalar.length} kontrol`);
for (const h of hatalar) console.log("  ✗ " + h);
if (hatalar.length) process.exit(1);
console.log(`yeni-yil-v10.9.69: PASS (${gecen} kontrol)`);
