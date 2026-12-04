// v10.8.97 mobil kaydirma (koyu sema) — agsiz sozlesme testi.
//   Firefox 159 (Android GeckoView 159 ile ayni Gecko derlemesi, rev 5add844c) profilinde koyu
//   semada kaydirma karesi acik semanin ~4 kati suruyordu. Fark yaratan: surekli ekranda duran
//   buzlu cam (backdrop-filter) katmanlari + kaydirma sirasinda suren koyu sema neon nabzi.
//   Bu test duzeltmenin yerinde kaldigini ve yeni bir surekli buzlu camin sessizce eklenmedigini
//   kilitler; kart tasima dinleyicisinin (Android Gecko geregi) degismedigini de denetler.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (kosul, mesaj) => { assert.ok(kosul, mesaj); n += 1; };
const YENI = ':not([data-gh-kaydirma="eski"])';
// <head> stilleri, CSS yorumlari ayiklanmis (yorumlardaki secici adlari kurali sanilmasin)
const css = html.slice(0, html.indexOf('</head>')).replace(/\/\*[\s\S]*?\*\//g, '');

// --- 1) A/B ozniteligi yalniz TEST ve yerel test sunucusunda yazilir ------------------
{
  const yazanlar = html.match(/setAttribute\("data-gh-kaydirma"/g) || [];
  ok(yazanlar.length === 1, `data-gh-kaydirma tek yerde yazilmali (bulunan ${yazanlar.length})`);
  const yer = html.indexOf('setAttribute("data-gh-kaydirma"');
  const kapi = html.lastIndexOf('if (kh === "test.rosesunweather.com" || kh === "127.0.0.1" || kh === "localhost")', yer);
  ok(kapi > 0 && yer - kapi < 400, 'oznitelik yalniz TEST/yerel host kapisinin icinde yazilmali (CANLI her zaman yeni yol)');
  ok(kapi < html.indexOf('</head>'), 'oznitelik ilk cizimden once (<head> icinde) yazilmali');
  ok(/function ghKaydirmaEskiYol\(\) \{\s*return document\.documentElement\.getAttribute\("data-gh-kaydirma"\) === "eski";\s*\}/.test(html),
    'ghKaydirmaEskiYol yalniz ozniteligi okumali');
  ok(html.includes('+ (ghKaydirmaEskiYol() ? " - ESKİ KAYDIRMA" : "")'), 'TEST surum ekinde eski yol gorunur olmali');
}

// --- 2) Surekli gorunen buzlu camlar yeni yolda kalkar; yenisi eklenmez ---------------
{
  ok(html.includes(`html${YENI} #appHeader.glass,\n    html${YENI} .hourly-scroll-cue {\n      -webkit-backdrop-filter: none;\n      backdrop-filter: none;`),
    'baslik ve saatlik ipucu buzlu cami yeni yolda kalkmali');
  const dugme = html.indexOf(`html.gh-kaydirma-suruyor${YENI} #ghScrollTop {`);
  ok(dugme > 0 && /backdrop-filter: none;\s*background: rgba\(15,23,42,\.8\);/.test(html.slice(dugme, dugme + 200)),
    'En uste don dugmesi kaydirma surerken buzlu cami birakip zeminini koyulastirmali');
  ok(html.includes(`html[data-scheme="light"].gh-kaydirma-suruyor${YENI} #ghScrollTop {\n      background: rgba(255,255,255,.96);`),
    'acik semada kaydirma zemini acik kalmali');
  // Tailwind araclari (--tw-backdrop / .backdrop-*) disinda bulaniklik bildiren her secici bilinmeli.
  const bilinen = new Map([
    ['.glass', 'yeni yolda kalkar'],
    ['#ghScrollTop', 'yalniz sayfa dururken'],
    ['#ghHelpOverlay', 'yalniz yardim acikken'],
    ['.gh-card-drag-badge', 'yalniz kart tasinirken'],
    ['.hourly-scroll-cue', 'yeni yolda kalkar']
  ]);
  const bulunan = [];
  const desen = /([^{};\/]+)\{([^{}]*?(?:-webkit-)?backdrop-filter:\s*blur\([^{}]*)\}/g;
  let m;
  while ((m = desen.exec(css))) {
    const secici = m[1].trim().split('\n').pop().trim();
    if (secici.includes('--tw') || /\.backdrop-/.test(secici)) continue;
    bulunan.push(secici);
  }
  ok(bulunan.length === 5, `buzlu cam bildiren secici sayisi 5 olmali (bulunan ${bulunan.length}: ${bulunan.join(' | ')})`);
  for (const s of bulunan) ok(bilinen.has(s), `yeni buzlu cam bildirimi: "${s}" — surekli ekrandaysa kaydirmada her kare yeniden cizdirir; once Firefox kaydirma olcumu`);
  ok((html.match(/backdrop-blur-md/g) || []).length <= 2, 'tema menusu disinda backdrop-blur sinifi eklenmemeli');
  ok(/class="hidden absolute right-0 top-full[^"]*backdrop-blur-md/.test(html), 'tema menusu buzlu cami yalniz acikken (hidden) kalmali');
}

// --- 3) v10.8.98: sus animasyonlari kalici olarak kalkti; kaydirma isareti yalniz dugme cami icin --
{
  ok(!/neon-soft-pulse|rainbow-shimmer|hourly-cue-|@keyframes gh-gecmis-vurgu/.test(html), 'sus animasyonlari tamamen kalkmis olmali (v10.8.98)');
  ok(!/animation-play-state/.test(css), 'duraklatilacak sus animasyonu kalmadigi icin duraklatma kurali da olmamali');
  // Yeni kurallarin hepsi eski yol kapisini tasir (TEST A/B esitligi).
  const kurallar = css.match(/[^{}]*gh-kaydirma-suruyor[^{}]*\{/g) || [];
  ok(kurallar.length >= 2, 'kaydirma kurallari bulunmali');
  for (const k of kurallar) ok(k.split(',').every(p => p.includes(YENI)), `kaydirma kurali eski yol kapisini tasimali: ${k.trim().slice(0, 90)}`);
}

// --- 4) Isaret: tek scroll dinleyicisi, 250 ms, eski yolda hic yazilmaz -----------------
{
  const bas = html.indexOf('function ghUsteDonKur() {');
  const son = html.indexOf('\n}\n', bas);
  ok(bas > 0 && son > bas, 'ghUsteDonKur bulunmali');
  const govde = html.slice(bas, son);
  ok((govde.match(/addEventListener\("scroll"/g) || []).length === 1, 'yeni scroll dinleyicisi eklenmemeli (mevcut dinleyici kullanilir)');
  ok(/addEventListener\("scroll", \(\) => \{[\s\S]*?\}, \{ passive: true \}\);/.test(govde), 'scroll dinleyicisi pasif kalmali');
  ok(govde.includes('const camiKaydirmadaBirak = !ghKaydirmaEskiYol();'), 'isaret eski yolda hic yazilmamali');
  ok(/kok\.classList\.add\("gh-kaydirma-suruyor"\)/.test(govde) && /kok\.classList\.remove\("gh-kaydirma-suruyor"\)/.test(govde), 'isaret <html> uzerinde konup kalkmali');
  ok(govde.includes('kaydirmaBitis = setTimeout(kaydirmaBitti, 250);'), 'isaret son kaydirmadan 250 ms sonra kalkmali');
  ok(!/getBoundingClientRect|offsetTop|offsetHeight/.test(govde.slice(govde.indexOf('addEventListener("scroll"'))),
    'scroll olayinda duzen okunmamali');
}

// --- 5) Kart tasima dinleyicisi degismedi (Android Gecko geregi) ----------------------
{
  const satir = 'document.addEventListener("touchmove", event => { if (active) event.preventDefault(); }, { passive: false });';
  ok((html.split(satir).length - 1) === 1, 'belge duzeyinde engelleyici touchmove dinleyicisi tam bir kez kalmali');
  const bas = html.indexOf('function setupCardReordering() {');
  ok(html.indexOf(satir) > bas, 'dinleyici setupCardReordering icinde kalmali');
  ok(!/addEventListener\("touchmove"[^;]*passive: true[^;]*preventDefault/.test(html), 'pasif dinleyicide preventDefault olmamali');
  ok(/root\.addEventListener\("contextmenu"/.test(html), 'kart uzun basisinda baglam menusu engeli korunmali');
}

console.log(`Mobil kaydirma buzlu cam / nabiz (v10.8.97): PASS (${n} assertion)`);
