/*
 * v10.8.45 — AÇIK TEMA ("SOFT SKY") + AÇIK / KOYU / SİSTEM + YENİLİK KARTI
 * v10.8.46 — İKİNCİ TEST RÖTUŞU: sakin test rozeti, mobil menü, kontrast,
 *             kenarlık, renk sistemi, footer, saatlik kart ve durum bandı.
 * (gerçek Chromium; statik sözleşme + davranış + WCAG kontrast + regresyon)
 *
 * maintainer/GPT talebi: kullanıcılardan açık tema isteği. Koyu ve mevsimsel
 * tasarım korunur; açık tema yeni seçenek. Mevcut tercih habersiz değişmez;
 * yeni sürümü açan herkes özelliği BİR KEZ görür.
 *
 * Bölümler
 *  S  statik: her Tailwind renk sınıfının açık karşılığı var; açık kurallar
 *     yalnız html[data-scheme="light"] altında; başlatıcı <head> içinde;
 *     derleyici açık tema bloğunu taramıyor.
 *  A  ilk kez gelen kullanıcı: koyu açılır; kart yardım penceresi kapanınca
 *     BİR KEZ çıkar; "Mevcut temamı koru" tercihi değiştirmez; yenilemede
 *     kart tekrar çıkmaz; kart Şu An kartının üstüne binmez, veri yüklenir.
 *  B  "Açık temayı dene": açığa geçer ve kalıcıdır.
 *  C  açık tema kalıcılığı + İLK ÇİZİMDE açık (koyu->açık titremesi yok) +
 *     konum ve dil değişimi + WCAG kontrast denetimi (senaryolar, mevsimler,
 *     mobil/masaüstü, menü, yardım, kart, durum şeridi, yükleme, API hatası)
 *     + hava kararları temadan bağımsız.
 *  D  Sistem: cihaz açık/koyu taklidi, uygulama açıkken değişim.
 *  E  eski sürümden geçiş: eski kullanıcının mevsim, konum, dil tercihleri
 *     korunur, görünüm koyu kalır, kart bir kez çıkar.
 *  F  (GH_ESKI_KOK verilirse) koyu tema regresyonu: eski ve yeni kodun
 *     hesaplanmış stilleri öğe öğe aynı.
 *  GH_EKRAN_DIZINI verilirse standart ekran görüntüleri yazılır.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const senaryolar = require('./lib/meteo-senaryolar.cjs');
const { DENETIM_IFADESI } = require('./lib/kontrast-denetci.cjs');
const { parmakIziIfadesi, stilFarklari } = require('./lib/stil-parmak-izi.cjs');

const KOK = process.env.GH_TEST_ROOT ? path.resolve(process.env.GH_TEST_ROOT) : path.join(__dirname, '..');
const HEDEF = process.env.GH_HEDEF || 'yerel';
// v10.8.47: rehber damgasi ve duyuru anahtari kaynaktan okunur; sabit yazilirsa
// damga yenilendiginde senaryolar sessizce "eski kullanici" akisina kayar.
const KAYNAK_HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const YARDIM_DAMGASI = /const GH_YARDIM_DAMGASI = "([^"]+)"/.exec(KAYNAK_HTML)[1];
const DUYURU_ANAHTARI = /const GH_ACIK_TEMA_DUYURU_ANAHTAR = "([^"]+)"/.exec(KAYNAK_HTML)[1];
const EKRAN = process.env.GH_EKRAN_DIZINI || '';
const BANDIRMA = [40.3522, 27.9767];
const ACIK_ZEMIN = 'rgb(243, 248, 252)';

const bulgular = [];
let gecen = 0;
const kontrol = (ad, kosul, kanit = '') => { if (kosul) gecen += 1; else bulgular.push(`${ad}${kanit ? ` -> ${kanit}` : ''}`); };

/* ---------------------------------------------------------------- S statik */
{
  const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
  const blok = (id) => { const a = html.indexOf(`<style id="${id}">`); return a < 0 ? null : html.slice(a, html.indexOf('</style>', a)); };
  const tw = blok('gh-tailwind-statik');
  const acik = blok('gh-acik-tema');
  kontrol('S açık tema bloğu var', !!acik);
  if (tw && acik) {
    const renk = /(^|;|\s)(color|background-color|border-color|--tw-gradient-from|--tw-gradient-to|--tw-gradient-stops|--tw-ring-color|--tw-shadow-color)\s*:/;
    const notr = new Set(['shadow-2xl', 'shadow-inner', 'shadow-lg', 'shadow-sm', 'shadow', 'shadow-xl', 'transition-colors', 'transition']);
    const eksik = [];
    for (const r of tw.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!renk.test(r[2])) continue;
      for (const m of r[1].matchAll(/\.((?:[\w-]|\\.)+)/g)) {
        const k = m[1];
        const duz = k.replace(/\\/g, '');
        if (!/^(text|bg|border|from|via|to|shadow|ring|hover|focus)/.test(duz) || notr.has(duz)) continue;
        if (!acik.includes(`html[data-scheme="light"] .${k}`)) eksik.push(duz);
      }
    }
    kontrol('S her Tailwind renk sınıfının açık tema karşılığı var', eksik.length === 0, [...new Set(eksik)].join(' '));
    // Kuralların seçicileri: açık tema dışında yalnız yeni bileşenler (iki temada) olabilir.
    let yorumsuz = acik.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^<style[^>]*>/, '');
    yorumsuz = yorumsuz.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');   // animasyon kareleri
    yorumsuz = yorumsuz.replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, '$1');     // medya bloğunun içi
    // v10.8.71: Geçmiş duyuru kartı yenilik kartıyla AYNI bileşendir; kurallar
    // :is(#ghYenilikKarti, #ghGecmisDuyuruKarti) ile paylaşılır. Seçici listesi
    // parantez içindeki virgülde bölünmez (yoksa :is( yarım parça sayılırdı).
    // v10.8.75: Gelecek duyuru kartı aynı bileşeni paylaşır (#ghGelecekDuyuruKarti, :is listesinde).
    // v10.8.94: Rusça duyuru kartı aynı bileşeni paylaşır (#ghRuscaDuyuruKarti, :is listesinde).
    // v10.9.69: Yeni Yıl bildirimi (#ghYeniYilDuyuru) iki temada da çizilen yeni bileşendir.
    const serbest = /^(\.gh-scheme-|#ghYenilikKarti\b|#ghGecmisDuyuruKarti\b|#ghGelecekDuyuruKarti\b|#ghRuscaDuyuruKarti\b|:is\(#ghYenilikKarti, #ghGecmisDuyuruKarti(, #ghGelecekDuyuruKarti)?(, #ghRuscaDuyuruKarti)?\)|:is\(#ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti\)|#ghThemeDropdown\b|#ghSurumYenilikKarti\b|#ghCikolataDuyuruKarti\b|#ghPwaYukleKarti\b|#ghDilSeridi\b|#ghPwaYardimSatiri\b|#ghPwaYardimDugme\b|#ghFullscreenButton\b|#ghSosyalTakip\b|#ghYeniYilDuyuru\b|#ghSosyalTakipKart\b|html\.gh-sosyal-acik(?: body)?$|:is\(#ghYenilikKarti, #ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti, #ghRuscaDuyuruKarti, #ghSurumYenilikKarti, #ghCikolataDuyuruKarti, #ghPwaYukleKarti\))/;
    const seciciBol = metin => { const p = []; let d = 0, b = 0; for (let i = 0; i < metin.length; i++) { const c = metin[i]; if (c === '(') d++; else if (c === ')') d--; else if (c === ',' && d === 0) { p.push(metin.slice(b, i)); b = i + 1; } } p.push(metin.slice(b)); return p; };
    const disari = [];
    for (const r of yorumsuz.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      for (const parca of seciciBol(r[1]).map(x => x.trim()).filter(Boolean)) {
        if (!parca.startsWith('html[data-scheme="light"]') && !serbest.test(parca)) disari.push(parca);
      }
    }
    kontrol('S açık tema kuralları koyu temaya sızmıyor (yalnız html[data-scheme="light"] ya da yeni bileşen)', disari.length === 0, disari.slice(0, 6).join(' || '));
  }
  const bas = html.indexOf('<head>'), son = html.indexOf('</head>');
  const baslatici = html.indexOf('gh_color_scheme');
  kontrol('S görünüm başlatıcısı <head> içinde (ilk çizimden önce)', baslatici > bas && baslatici < son);
  const derleyici = fs.readFileSync(path.join(KOK, 'scripts', 'tailwind-statik-derle.cjs'), 'utf8');
  kontrol('S Tailwind derleyicisi açık tema bloğunu taramıyor', derleyici.includes('<style id="gh-acik-tema">'));

  // v10.8.46 ikinci test rötuşu: görsel geri bildirimlerin her biri statik
  // sözleşmeyle kilitlenir; meteoroloji ve veri akışı bu testin dışındadır.
  // v10.8.94: ayrı TEST bandı kaldırıldı (CANLI ile aynı dikey hiza). v10.8.98: başlık
  // CANLI gibi temanın rengi; TEST kimliği yalnız sürüm satırı CSS eki (durağan mor,
  // açık şemada koyu mor), parıltı yok.
  kontrol('S rötuş: TEST kimliği ek satırsız (bant yok, durağan mor sürüm eki)',
    !/testEnvBanner/.test(acik || '') && !/etiket\.textContent\s*=\s*`🧪 RoseSun TEST/.test(html) &&
    /html\.gh-test-ortami #ghVersionLine\[data-test-ek\]::after\s*\{\s*content:\s*" - " attr\(data-test-ek\);/.test(html) &&
    /html\[data-scheme="light"\]\.gh-test-ortami #ghVersionLine\[data-test-ek\]::after\s*\{\s*color:\s*#6b21a8;/.test(acik || '') &&
    !/gh-test-ortami \.gh-brand-title/.test(html));
  kontrol('S rötuş: mobil tema menüsü 600px altında daralıyor',
    /@media \(max-width:\s*600px\)\s*\{[\s\S]*?#ghThemeDropdown\s*\{\s*width:\s*12\.25rem;/.test(acik || ''));
  kontrol('S rötuş: Varsayılan yerine Klasik etiketi ve EN-DE çevirileri var',
    />Klasik<\/span>/.test(html) && /"Klasik":\s*"Classic"/.test(html) && /"Klasik":\s*"Klassisch"/.test(html));
  kontrol('S rötuş: kart kenarlığı güçlendirildi',
    /--gh-theme-card-border:\s*#C8D9E6;/.test(acik || '') && /--gh-theme-inner-card-border:\s*#CFDFEB;/.test(acik || ''));
  kontrol('S rötuş: küçük gri metinler koyulaştırıldı',
    /\.text-slate-400\s*\{\s*color:\s*#475B70;\s*\}/.test(acik || '') && /\.text-slate-500\s*\{\s*color:\s*#4A5E72;\s*\}/.test(acik || ''));
  // v10.8.98 removed RGB/gradient text by user request; the theme accent is static.
  kontrol('S rötuş: footer statik tema vurgu rengiyle, animasyonsuz',
    /\.rgb-gradient-text\s*\{\s*color:\s*var\(--gh-sabit-yazi\);\s*font-weight:\s*900;\s*\}/.test(html) &&
    /\.neon-soft-text\s*\{[^}]*background:\s*none !important;/.test(html));
  /* v10.9.03: saatlik kartlar matris oldu; ayraç artık tema tonunda ince grup çizgisi (açıkta kendi değişkeni). */
  kontrol('S rötuş: saatlik matris açık şemada kendi ton/ayraç değişkenleriyle',
    /html\[data-scheme="light"\] \.gh-saat-matris \{[^}]*--gh-saat-zebra:[^}]*--gh-saat-cizgi:/.test(acik || ''));
  kontrol('S rötuş: bilgi durum bandı sakin ve ince',
    /#statusBox\.bg-sky-950\\\/95[\s\S]*?background-color:\s*#EEF5FB;/.test(acik || '') && /#statusBox\s*\{[\s\S]*?padding:\s*4px 12px;/.test(acik || ''));
}

/* -------------------------------------------------------------- yardımcılar */
const ONCEDEN = (senaryo, ekLs = {}) => `${senaryolar.yama(senaryo)};
(() => {
  // Baslangic ayarlari YALNIZ ilk belgede yazilir; yenilemede kullanicinin
  // o arada yaptigi secim ezilmesin.
  try {
    if (!sessionStorage.getItem('__ghTestEkUygulandi')) {
      // v10.8.94: Rusça dil duyurusu açılışta öncelikli; bu test AÇIK TEMA kartını
      // ölçtüğü için o duyuru görülmüş sayılır (sırası tests/yenilik-v10.8.49 ve
      // tests/rusca-dom-v10.8.94 içinde ayrıca sınanır).
      localStorage.setItem('gh_duyuru_rusca_v1', '1');
      // This suite isolates the older light-theme notice; newer notices have
      // their own UI tests and must be marked seen to respect real priority.
      localStorage.setItem('rsw_whatsnew_v10.9.06', '1');
      localStorage.setItem('rsw_whatsnew_v10.9.13_cikolata', '1');
      localStorage.setItem('gh_duyuru_sosyal_takip_v1', '1');
      localStorage.setItem('gh_pwa_kurulu', '1');
      localStorage.setItem('rsw_yeniyil_2027_duyuru', 'devam:1'); // v10.9.69: Yeni Yil bildirimi (02.12.2026-07.01.2027) bu acilisi alir
      const ek = ${JSON.stringify(ekLs)}; for (const k in ek) localStorage.setItem(k, ek[k]);
      sessionStorage.setItem('__ghTestEkUygulandi', '1');
    }
  } catch (e) {}
  // Ilk kare kaydi: html[data-scheme] degerleri ve body gorundugu andaki zemin.
  // Belge basinda <html> henuz yok; gozlemci document'a baglanir.
  window.__semaIzi = [];
  const yaz = (kayitlar) => { for (const k of kayitlar) if (k.target === document.documentElement) window.__semaIzi.push(document.documentElement.getAttribute('data-scheme')); };
  new MutationObserver(yaz).observe(document, { attributes: true, attributeFilter: ['data-scheme'], subtree: true });
  const govdeGozcu = new MutationObserver(() => {
    if (document.body && !window.__ilkGovde) {
      window.__ilkGovde = { sema: document.documentElement.getAttribute('data-scheme'), zemin: getComputedStyle(document.body).backgroundColor };
      govdeGozcu.disconnect();
    }
  });
  govdeGozcu.observe(document, { childList: true, subtree: true });
})();`;

async function baslat(senaryo, ekLs = {}, w = 412) {
  const s = await surucuBaslat({ hedef: HEDEF, kok: KOK, oncedenEnjekte: ONCEDEN(senaryo, ekLs) });
  await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: w < 600 ? 915 : 900, deviceScaleFactor: 1, mobile: w < 600 });
  return s;
}
async function kapat(s, ad) {
  if (!s) return;
  const h = typeof s.sayfaHatalari === 'function' ? s.sayfaHatalari() : (Array.isArray(s.sayfaHatalari) ? [...s.sayfaHatalari] : []);
  const ciddi = h.filter(x => /TypeError|ReferenceError|SyntaxError|is not defined|Cannot read/i.test(x));
  kontrol(`${ad} sayfada JS hatası yok`, !ciddi.length, ciddi.slice(0, 2).join(' | '));
  try { await s.kapat(); } catch (e) { bulgular.push(`${ad} tarayıcı kapatılamadı: ${e.message}`); }
}
const sema = (s) => s.ev(`({ sema: document.documentElement.getAttribute('data-scheme'), mod: document.documentElement.getAttribute('data-scheme-mode'),
  depo: localStorage.getItem('gh_color_scheme'), mevsim: document.documentElement.getAttribute('data-theme'),
  meta: (document.querySelector('meta[name="theme-color"]')||{}).content })`);
const hava = (s, senaryo, konum = BANDIRMA, ek = '') => s.ev(`(()=>{ ${ek} window.__ghSenaryoSec(${JSON.stringify(senaryo)});
  void getWeather(${konum[0]}, ${konum[1]}, 'Test', { selectionMode: 'manual' }); return 1; })()`);
const kartGorunur = (s) => s.ev(`(()=>{ const k = document.getElementById('ghYenilikKarti'); return !!k && getComputedStyle(k).display !== 'none'; })()`);
async function yenile(s) {
  await s.ev(`(()=>{ setTimeout(() => location.reload(), 30); return 1; })()`);
  await bekle(1200);
  for (let i = 0; i < 80; i += 1) {
    const ok = await s.ev(`(()=>{ try { return document.readyState === 'complete' && typeof getWeather === 'function'; } catch (e) { return false; } })()`);
    if (ok === true) break;
    await bekle(250);
  }
}
async function ekranAl(s, ad, tamSayfa = false) {
  if (!EKRAN) return;
  fs.mkdirSync(EKRAN, { recursive: true });
  const olcu = await s.ev(`({ w: document.documentElement.clientWidth, h: Math.min(document.documentElement.scrollHeight, 6000), vh: innerHeight })`);
  const r = await s.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: tamSayfa,
    clip: { x: 0, y: 0, width: olcu.w, height: tamSayfa ? olcu.h : olcu.vh, scale: 1 } });
  fs.writeFileSync(path.join(EKRAN, `${ad}.png`), Buffer.from(r.data, 'base64'));
}
async function denetle(s, ad) {
  // Measure the settled status banner, including its success/info/error colors.
  // A fade-out frame blends the text into the background before it becomes hidden.
  const r = await s.ev(`(async () => {
    for (let i = 0; i < 30; i++) {
      const e = document.getElementById('statusBox');
      const opacity = e ? Number(getComputedStyle(e).opacity) : 1;
      if (opacity === 0 || opacity === 1) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return ${DENETIM_IFADESI};
  })()`);
  if (r && r.__hata) { bulgular.push(`${ad} kontrast ölçülemedi: ${r.__hata}`); return; }
  const ornek = r.ihlal.slice(0, 3).map(i => `${i.oran}<${i.esik} "${i.metin}" ${i.yol} [${i.on}/${i.zemin}]`).join(' || ');
  kontrol(`${ad}: WCAG kontrast ihlali yok (${r.olculen} öğe)`, r.ihlal.length === 0 && r.olculen > 50, ornek || `ölçülen ${r.olculen}`);
  kontrol(`${ad}: ölçülemeyen öğe yok`, r.olculemez.length === 0, r.olculemez.slice(0, 3).map(o => o.yol).join(' | '));
  denetimSayisi += 1; olculenToplam += r.olculen;
}
let denetimSayisi = 0, olculenToplam = 0;
const METEO = `({ hero: (document.getElementById('conditionText')||{}).textContent, sicak: (document.getElementById('temp')||{}).textContent,
  uv: (document.getElementById('uvNow')||{}).textContent, nem: (document.getElementById('humidityNow')||{}).textContent,
  karar: ((document.getElementById('rainDecision')||{}).textContent||'').replace(/\\s+/g,' ').slice(0, 300),
  saatlik: ((document.getElementById('hourlyForecast')||{}).textContent||'').replace(/\\s+/g,' ').slice(0, 400) })`;

(async () => {
  let s = null;
  /* ------------------------------------------------ A ilk kez gelen kullanıcı */
  try {
    s = await baslat('asiriSicakKuru');
    await hava(s, 'asiriSicakKuru');
    await bekle(3500);
    let d = await sema(s);
    kontrol('A ilk açılış koyu (tercih yok, görünüm habersiz değişmez)', d.sema === 'dark' && d.mod === 'dark' && d.depo === null, JSON.stringify(d));
    const yardimAcik = await s.ev(`document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`);
    kontrol('A yardım penceresi açıkken kart üstüne binmez', !(yardimAcik && await kartGorunur(s)), `yardim=${yardimAcik}`);
    await s.ev(`(()=>{ ghYardimKapat(); return 1; })()`);
    let gorundu = false;
    for (let i = 0; i < 20 && !gorundu; i += 1) { await bekle(500); gorundu = await kartGorunur(s); }
    kontrol('A yenilik kartı bir kez görünür', gorundu);
    const yer = await s.ev(`(()=>{ const k = document.getElementById('ghYenilikKarti').getBoundingClientRect();
      // Kritik bilgi: Su An basligi/ikonu, gerekce notu, simsek uyarisi, ust durum seridi.
      const ustuste = ['conditionText', 'currentIcon', 'conditionSemanticNote', 'lightningNotice', 'statusBox'].filter(id => {
        const e = document.getElementById(id); if (!e) return false; const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
        const h = e.getBoundingClientRect(); if (h.width < 1 || h.height < 1) return false;
        return !(k.bottom <= h.top || k.top >= h.bottom || k.right <= h.left || k.left >= h.right); });
      const kesisir = ustuste.length > 0;
      return { kesisir, ustuste, kartUst: Math.round(k.top), vh: innerHeight, sicak: document.getElementById('temp').textContent,
        depo: localStorage.getItem(${JSON.stringify(DUYURU_ANAHTARI)}), metin: document.getElementById('ghYenilikKarti').innerText.replace(/\\s+/g,' ') }; })()`);
    kontrol('A kart kritik uyarıların (Şu An başlığı, not, şimşek, durum şeridi) üstüne binmez', yer.kesisir === false, JSON.stringify(yer));
    kontrol('A kart gösterildiğinde veri yüklenmiş (sıcaklık dolu)', /\d/.test(yer.sicak || ''), yer.sicak);
    kontrol('A kart gösterilince "görüldü" yazıldı', yer.depo === '1', String(yer.depo));
    kontrol('A kart metni ve iki seçenek', /Açık tema geldi/.test(yer.metin) && /Açık temayı dene/.test(yer.metin) && /Mevcut temamı koru/.test(yer.metin), yer.metin);
    await bekle(700);   // giris animasyonu (0,35 sn) bitsin
    await ekranAl(s, '05_duyuru_karti_koyu_mobil');
    await s.ev(`(()=>{ document.getElementById('ghYenilikKoru').click(); return 1; })()`);
    await bekle(300);
    d = await sema(s);
    kontrol('A "Mevcut temamı koru" tercihi değiştirmez', d.sema === 'dark' && d.depo === null && !(await kartGorunur(s)), JSON.stringify(d));
    await yenile(s);
    await bekle(6000);
    kontrol('A yenilemede kart tekrar çıkmaz', !(await kartGorunur(s)));
  } catch (e) { bulgular.push(`A ölçüm hatası: ${e.message}`); }
  finally { await kapat(s, 'A'); s = null; }

  /* --------------------------------------------------- B "Açık temayı dene" */
  try {
    s = await baslat('saganak', { gh_yardim_gorulen: YARDIM_DAMGASI });
    await hava(s, 'saganak');
    let gorundu = false;
    for (let i = 0; i < 24 && !gorundu; i += 1) { await bekle(500); gorundu = await kartGorunur(s); }
    kontrol('B kart çıktı (yardım zaten görülmüş kullanıcı)', gorundu);
    if (gorundu) {
      await s.cdp('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true });
      await s.ev(`(()=>{ selectColorScheme('light'); return 1; })()`);
      await bekle(700);
      await ekranAl(s, '06_duyuru_karti_acik_mobil');
      await denetle(s, 'B duyuru kartı (açık tema)');
      await s.ev(`(()=>{ selectColorScheme('dark'); localStorage.removeItem('gh_color_scheme'); return 1; })()`);
      await s.ev(`(()=>{ document.getElementById('ghYenilikDene').click(); return 1; })()`);
      await bekle(300);
      const d = await sema(s);
      kontrol('B "Açık temayı dene" açığa geçirir ve kaydeder', d.sema === 'light' && d.depo === 'light' && d.meta === '#F3F8FC', JSON.stringify(d));
    }
  } catch (e) { bulgular.push(`B ölçüm hatası: ${e.message}`); }
  finally { await kapat(s, 'B'); s = null; }

  /* ------------------------ C açık tema: kalıcılık, ilk kare, kontrast, meteo */
  try {
    s = await baslat('asiriSicakKuru', { gh_color_scheme: 'light', [DUYURU_ANAHTARI]: '1', gh_yardim_gorulen: YARDIM_DAMGASI });
    let d = await sema(s);
    const ilk = await s.ev(`({ iz: window.__semaIzi, govde: window.__ilkGovde })`);
    kontrol('C kayıtlı açık tercih: açık açılır', d.sema === 'light' && d.mod === 'light', JSON.stringify(d));
    kontrol('C ilk çizimde açık (gövde oluşurken zemin buz mavisi)', ilk.govde && ilk.govde.sema === 'light' && ilk.govde.zemin === ACIK_ZEMIN, JSON.stringify(ilk.govde));
    kontrol('C koyu->açık titremesi yok (data-scheme hiç "dark" olmadı)', !(ilk.iz || []).includes('dark'), JSON.stringify(ilk.iz));
    // v10.8.94: ayrı TEST bandı yok; yayımlı TEST'te sürüm satırı tek satır ve metni yalnız sürüm.
    const testRozeti = await s.ev(`(()=>{ const v=document.getElementById('ghVersionLine'); const r=v.getBoundingClientRect();
      return {bant:!!document.getElementById('testEnvBanner'), yukseklik:Math.round(r.height), metin:v.textContent.trim(), ek:v.dataset.testEk||null}; })()`);
    kontrol('C TEST kimliği ek satır üretmez (bant yok, sürüm satırı tek satır)',
      !testRozeti.bant && testRozeti.yukseklik <= 24 && /^v\d+\.\d+\.\d+$/.test(testRozeti.metin), JSON.stringify(testRozeti));
    const menuDurum = await s.ev(`(()=>{ const b=[...document.querySelectorAll('[data-scheme-choice]')]; return b.map(x=>x.getAttribute('data-scheme-choice')+':'+x.getAttribute('aria-checked')+':'+x.textContent.trim()).join(' '); })()`);
    kontrol('C menüde Açık seçili görünür', /light:true:Açık/.test(menuDurum) && /dark:false:Koyu/.test(menuDurum) && /system:false:Sistem/.test(menuDurum), menuDurum);

    // Kontrast: hava senaryolari (mobil)
    const ekler = {
      saganak: `(()=>{ const p = { kaynak:'h40b', tur:'satellite', durum:'WET', islak:true, mmSaat:3.2, kalite:80, taze:true, yasDakika:6, kapsam:'in_coverage', kuruOyuZayif:false,
        damga:new Date(Date.now()-6*60000).toISOString(), uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:true,islakNoktaSayisi:7,cevreIslakOrani:0.8,azamiMmSaat:4,komsulukKm:25},
        dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[],denenen:[]} };
        window.RealityPrecip.yagisGercekligiGetir = () => Promise.resolve(p);
        window.RealityLightning.yildirimGozlemiGetir = () => Promise.resolve({ gecerli:true, gozlem:true, sinif:'DUYULABILIR', tepemde:false, duyulabilir:true, gorulebilir:true, enYakinKm:9, yogunluk:4, kareZamani:new Date(Date.now()-4*60000).toISOString(), yasDk:4, kaynak:'eumetsat-mtg-li-afa', neden:null }); })();`
    };
    const acKatlanir = `(()=>{ document.querySelectorAll('details').forEach(x=>x.open=true); for (const b of document.querySelectorAll('button')) { if (/ayrıntıları göster|Detayları göster/i.test(b.textContent)) b.click(); } return 1; })()`;
    let n = 0;
    for (const sen of ['asiriSicakKuru', 'saganak', 'dondurucuKar', 'sis', 'kutupGecesi']) {
      await hava(s, sen, [BANDIRMA[0] + (n += 0.011), BANDIRMA[1]], ekler[sen] || '');
      await bekle(7000);
      if (sen === 'saganak') {
        const hero = await s.ev(`(document.getElementById('conditionText')||{}).textContent`);
        kontrol('C şimşek senaryosu gerçekten uyarı üretti', /Gök Gürültülü|Şimşek/.test(hero), hero);
        await ekranAl(s, '01_acik_mobil_saganak_simsek');
      }
      if (sen === 'asiriSicakKuru') await ekranAl(s, '02_acik_mobil_gunesli');
      await s.ev(acKatlanir); await bekle(1200);
      if (sen === 'saganak') await ekranAl(s, '03_acik_mobil_saganak_tam', true);
      await denetle(s, `C açık/mobil/${sen}`);
    }
    // Menu, yardim, durum seridi (acik)
    await s.ev(`(()=>{ window.scrollTo(0,0); toggleThemeMenu(); return 1; })()`); await bekle(400);
    const menuOlcu = await s.ev(`(()=>{ const d=document.getElementById('ghThemeDropdown'); const r=d.getBoundingClientRect();
      const sec=[...d.querySelectorAll('.gh-scheme-option')].map(x=>Math.round(x.getBoundingClientRect().height));
      return { genislik:Math.round(r.width), yukseklik:Math.round(r.height), sec, klasik:(d.querySelector('[data-theme-choice="default"]')||{}).textContent||'' }; })()`);
    kontrol('C mobil tema menüsü sıkı (<=196 px, seçim satırı <=40 px)',
      menuOlcu.genislik <= 196 && menuOlcu.genislik >= 190 && menuOlcu.sec.every(x => x <= 40), JSON.stringify(menuOlcu));
    kontrol('C mobil tema menüsünde Klasik etiketi görünür', /Klasik/.test(menuOlcu.klasik), JSON.stringify(menuOlcu));
    await ekranAl(s, '04_acik_mobil_tema_menusu');
    await denetle(s, 'C açık/tema menüsü');
    await s.ev(`(()=>{ closeThemeMenu(); ghYardimAc(true); return 1; })()`); await bekle(500);
    await denetle(s, 'C açık/yardım penceresi');
    await s.ev(`(()=>{ ghYardimKapat(); return 1; })()`);
    for (const tur of ['info', 'ok', 'warn', 'error']) {
      await s.ev(`(()=>{ showStatus('Durum şeridi denemesi', '${tur}'); return 1; })()`); await bekle(350);
      await denetle(s, `C açık/durum şeridi ${tur}`);
      if (tur === 'info') {
        const durumOlcu = await s.ev(`(()=>{ const e=document.getElementById('statusBox'); const s=getComputedStyle(e); return {
          yukseklik:Math.round(e.getBoundingClientRect().height), zemin:s.backgroundColor, agirlik:s.fontWeight, padding:s.padding }; })()`);
        kontrol('C açık bilgi bandı ince ve sakin', durumOlcu.yukseklik <= 30 && durumOlcu.zemin === 'rgb(238, 245, 251)' && durumOlcu.agirlik === '600', JSON.stringify(durumOlcu));
      }
    }
    // Yukleme ("dogrulaniyor") ve API hatasi: model istegi hic donmez / reddedilir.
    await s.ev(`(()=>{ window.__asilFetch = window.__asilFetch || window.fetch; window.fetch = (u, o) => /api\\.open-meteo\\.com\\/v1\\/forecast/.test(String(u && u.url || u)) ? new Promise(() => {}) : window.__asilFetch(u, o); return 1; })()`);
    await hava(s, 'asiriSicakKuru', [41.01, 28.97]); await bekle(1500);
    await denetle(s, 'C açık/veriler yüklenirken');
    await s.ev(`(()=>{ window.fetch = (u, o) => /api\\.open-meteo\\.com\\/v1\\/forecast/.test(String(u && u.url || u)) ? Promise.reject(new Error('test: API hatasi')) : window.__asilFetch(u, o); return 1; })()`);
    await hava(s, 'asiriSicakKuru', [39.93, 32.85]); await bekle(5000);
    const hataMetni = await s.ev(`(document.getElementById('statusBox')||{}).textContent || ''`);
    await denetle(s, 'C açık/API hatası');
    kontrol('C API hatası senaryosu gerçekten hata gösterdi', /çekilemedi|alınamadı|bağlan/i.test(hataMetni), hataMetni);
    await s.ev(`(()=>{ window.fetch = window.__asilFetch; return 1; })()`);

    // Mevsimler (acik): vurgu degisir, okunabilirlik korunur
    for (const m of ['winter', 'spring', 'summer', 'default']) {
      await s.ev(`(()=>{ selectTheme(${JSON.stringify(m)}); return 1; })()`);
      await hava(s, 'asiriSicakKuru', [BANDIRMA[0] + (n += 0.011), BANDIRMA[1]]); await bekle(6500);
      const vurgu = await s.ev(`getComputedStyle(document.documentElement).getPropertyValue('--gh-theme-accent').trim()`);
      kontrol(`C açık/mevsim ${m}: ana vurgu mavi kalır`, vurgu === '#17639B', vurgu);
      await s.ev(acKatlanir); await bekle(800);
      await denetle(s, `C açık/mevsim ${m}`);
      if (m === 'winter') await ekranAl(s, '07_acik_mobil_kis');
    }
    await s.ev(`(()=>{ selectTheme('auto'); return 1; })()`);

    // Masaustu
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const sen of ['saganak', 'asiriSicakKuru']) {
      await hava(s, sen, [BANDIRMA[0] + (n += 0.011), BANDIRMA[1]], ekler[sen] || ''); await bekle(7000);
      if (sen === 'saganak') {
        await ekranAl(s, '08_acik_masaustu');
        await s.ev(`(()=>{ selectColorScheme('dark'); return 1; })()`); await bekle(300);
        await ekranAl(s, '08b_koyu_masaustu');
        await s.ev(`(()=>{ selectColorScheme('light'); return 1; })()`); await bekle(300);
      }
      await s.ev(acKatlanir); await bekle(800);
      await denetle(s, `C açık/masaüstü/${sen}`);
    }
    // Tablet
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 800, height: 1280, deviceScaleFactor: 1, mobile: true });
    await hava(s, 'dondurucuKar', [BANDIRMA[0] + (n += 0.011), BANDIRMA[1]]); await bekle(6500);
    await denetle(s, 'C açık/tablet/dondurucuKar');
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true });

    // Hava kararlari temadan bagimsiz: ayni veri, acik ve koyu
    const nokta = [40.2, 27.5];
    await hava(s, 'saganak', nokta); await bekle(6500);
    const acikMeteo = await s.ev(METEO);
    await s.ev(`(()=>{ selectColorScheme('dark'); return 1; })()`); await bekle(300);
    const koyuMeteo = await s.ev(METEO);
    kontrol('C hava kararı/saatler/UV temadan bağımsız (açık = koyu)', JSON.stringify(acikMeteo) === JSON.stringify(koyuMeteo) && /\d/.test(acikMeteo.sicak || ''),
      JSON.stringify(acikMeteo).slice(0, 160));
    await ekranAl(s, '09_koyu_mobil_saganak');
    await s.ev(`(()=>{ selectColorScheme('light'); return 1; })()`);

    // Konum ve dil degisimi: tercih kalir, etiketler cevrilir
    await hava(s, 'asiriSicakKuru', [-33.8688, 151.2093]); await bekle(6000);
    d = await sema(s);
    kontrol('C konum değişince açık tema korunur', d.sema === 'light' && d.depo === 'light', JSON.stringify(d));
    for (const [dil, beklenen, klasik] of [['en', /Light.*Dark.*System/, /Classic/], ['de', /Hell.*Dunkel.*System/, /Klassisch/]]) {
      await s.ev(`(()=>{ applyLanguage(${JSON.stringify(dil)}, { persist: true, rerender: true }); return 1; })()`); await bekle(900);
      const r = await s.ev(`({ sema: document.documentElement.getAttribute('data-scheme'), etiket: [...document.querySelectorAll('[data-scheme-label]')].map(x=>x.textContent).join(' '),
        baslik: document.getElementById('ghSchemeTitle').textContent, kart: document.getElementById('ghYenilikKarti').innerText.replace(/\\s+/g,' '),
        tus: document.getElementById('ghThemeButton').getAttribute('aria-label'), klasik: document.querySelector('[data-theme-choice="default"]').textContent })`);
      kontrol(`C dil ${dil}: açık tema korunur`, r.sema === 'light', JSON.stringify(r));
      kontrol(`C dil ${dil}: görünüm etiketleri çevrildi`, beklenen.test(r.etiket) && !/[çğışÇĞİŞ]/.test(r.etiket + r.baslik + r.tus), `${r.baslik} / ${r.etiket} / ${r.tus}`);
      kontrol(`C dil ${dil}: Klasik etiketi çevrildi`, klasik.test(r.klasik), r.klasik);
      kontrol(`C dil ${dil}: yenilik kartı Türkçe sızdırmıyor`, !/[çğışÇĞİŞ]/.test(r.kart), r.kart.slice(0, 160));
    }
    await s.ev(`(()=>{ applyLanguage('tr', { persist: true, rerender: true }); return 1; })()`);
    await yenile(s); await bekle(1500);
    d = await sema(s);
    kontrol('C sayfa yenilenince açık tema korunur', d.sema === 'light' && d.depo === 'light', JSON.stringify(d));
  } catch (e) { bulgular.push(`C ölçüm hatası: ${e.message}`); }
  finally { await kapat(s, 'C'); s = null; }

  /* ------------------------------------------------------------- D Sistem */
  try {
    s = await baslat('asiriSicakKuru', { gh_color_scheme: 'system', [DUYURU_ANAHTARI]: '1', gh_yardim_gorulen: YARDIM_DAMGASI });
    await s.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await yenile(s);
    let d = await sema(s);
    const ilk = await s.ev(`({ govde: window.__ilkGovde })`);
    kontrol('D Sistem + cihaz açık (gündüz) -> açık, ilk çizimden itibaren', d.sema === 'light' && d.mod === 'system' && ilk.govde && ilk.govde.sema === 'light', JSON.stringify({ d, ilk }));
    await hava(s, 'asiriSicakKuru'); await bekle(6000);
    await ekranAl(s, '10_sistem_acik_mobil');
    await s.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await bekle(500);
    d = await sema(s);
    kontrol('D uygulama açıkken cihaz koyuya geçince uygulama da koyuya geçer', d.sema === 'dark' && d.mod === 'system' && d.depo === 'system', JSON.stringify(d));
    await ekranAl(s, '11_sistem_koyu_mobil');
    await yenile(s);
    d = await sema(s);
    kontrol('D Sistem + cihaz koyu (gece) -> koyu', d.sema === 'dark' && d.mod === 'system', JSON.stringify(d));
    await s.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await bekle(500);
    d = await sema(s);
    kontrol('D cihaz tekrar açığa dönünce uygulama da döner', d.sema === 'light', JSON.stringify(d));
    // Kayitli "koyu" tercihi cihaz acik olsa da koyu kalir
    await s.ev(`(()=>{ selectColorScheme('dark'); return 1; })()`);
    await yenile(s);
    d = await sema(s);
    kontrol('D açıkça Koyu seçen kullanıcı cihaz açıkken de koyu kalır', d.sema === 'dark' && d.depo === 'dark', JSON.stringify(d));
  } catch (e) { bulgular.push(`D ölçüm hatası: ${e.message}`); }
  finally { await kapat(s, 'D'); s = null; }

  /* ------------------------------------------------ E eski sürümden geçiş */
  try {
    const eskiKullanici = {
      gh_theme_preference: 'winter',
      gh_yardim_gorulen: YARDIM_DAMGASI,
      gercek_hava_language: 'de',
      last_selected_location: JSON.stringify({ lat: 40.3522, lon: 27.9767, name: 'Bandırma', isDeviceLocation: false, selectionMode: 'manual', manualLabel: 'Bandırma' })
    };
    s = await baslat('asiriSicakKuru', eskiKullanici);
    await bekle(3000);
    const d = await sema(s);
    const ls = await s.ev(`({ mevsim: localStorage.getItem('gh_theme_preference'), konum: localStorage.getItem('last_selected_location'), dil: localStorage.getItem('gercek_hava_language'), aktifDil: activeLanguage })`);
    kontrol('E eski kullanıcı: görünüm koyu kalır, tercih yazılmaz', d.sema === 'dark' && d.depo === null, JSON.stringify(d));
    kontrol('E eski kullanıcı: mevsim tercihi (kış) korunur', d.mevsim === 'winter' && ls.mevsim === 'winter', JSON.stringify(ls.mevsim));
    kontrol('E eski kullanıcı: kayıtlı konum korunur', /Bandırma/.test(ls.konum || ''), ls.konum);
    kontrol('E eski kullanıcı: kayıtlı dil tercihi (Almanca) silinmez', ls.dil === 'de', JSON.stringify({ dil: ls.dil }));
    let gorundu = false;
    for (let i = 0; i < 24 && !gorundu; i += 1) { await bekle(500); gorundu = await kartGorunur(s); }
    kontrol('E eski kullanıcı yeni sürümde kartı bir kez görür', gorundu);
  } catch (e) { bulgular.push(`E ölçüm hatası: ${e.message}`); }
  finally { await kapat(s, 'E'); s = null; }

  /* --------------------------------------- F koyu tema regresyonu (isteğe bağlı) */
  if (process.env.GH_ESKI_KOK) {
    const HARIC = ['#ghYenilikKarti', '.gh-scheme-row', '#ghSchemeTitle', '#statusBox', '#ghThemeDropdown'];
    for (const [sen, mevsim, w] of [['saganak', 'auto', 412], ['asiriSicakKuru', 'default', 412], ['dondurucuKar', 'winter', 1366]]) {
      const al = async (kok) => {
        let t = null;
        try {
          t = await surucuBaslat({ hedef: 'yerel', kok, oncedenEnjekte: ONCEDEN(sen, { [DUYURU_ANAHTARI]: '1', gh_yardim_gorulen: YARDIM_DAMGASI, gh_theme_preference: mevsim }) });
          await t.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
          await t.ev(`(()=>{ applyLanguage('tr',{persist:true,rerender:false}); window.__ghSenaryoSec(${JSON.stringify(sen)}); void getWeather(40.3522, 27.9767, 'Bandırma', {selectionMode:'manual'}); return 1; })()`);
          await bekle(8000);
          await t.ev(`(()=>{ document.getAnimations().forEach(a=>{try{a.finish()}catch(e){a.cancel()}}); return 1; })()`);
          return await t.ev(parmakIziIfadesi(HARIC));
        } finally { if (t) await t.kapat(); }
      };
      try {
        const e = await al(path.resolve(process.env.GH_ESKI_KOK));
        const y = await al(KOK);
        const { ortak, farkli, veriFarki } = stilFarklari(e, y);
        kontrol(`F koyu tema (${sen}/${mevsim}/${w}) eski koddakiyle öğe öğe aynı (${ortak.length} öğe; veri farkı ${veriFarki.length})`,
          farkli.length === 0 && ortak.length > 500 && veriFarki.length < ortak.length / 10,
          farkli.slice(0, 2).map(k => `${k.slice(-80)}: ${e[k].slice(0, 60)} => ${y[k].slice(0, 60)}`).join(' || '));
      } catch (err) { bulgular.push(`F ölçüm hatası: ${err.message}`); }
    }
  }

  console.log(`\n  kontrast: ${denetimSayisi} ekran durumu, ${olculenToplam} öğe ölçüldü`);
  if (EKRAN) console.log(`  ekran görüntüleri: ${EKRAN}`);
  if (bulgular.length) {
    console.log(`\nAÇIK TEMA: ${bulgular.length} BULGU (${gecen} geçti)`);
    bulgular.forEach(b => console.log(`  - ${b}`));
    process.exit(1);
  }
  console.log(`\nAÇIK TEMA: PASS — ${gecen} kontrol (gerçek Chromium; statik + davranış + WCAG + regresyon)`);
})().catch(e => { console.error(e); process.exit(1); });
