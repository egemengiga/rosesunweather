// v10.9.01 logo v2 her yerde sozlesmesi (cevrimdisi).
// Eski bordo gul logosu (v1) yayinlanan HICBIR dosyada kalmaz: favicon, Apple, PWA,
// maskable, satir ici favicon, paylasim gorselleri (ana + /ru/), marka kaynagi ve
// TEST ikonlari. Uretim ikonlari paketin onayli PNG'leriyle bayt bayt ayni; paylasim
// gorseli yeni adreste (platform onbellegi gorseli adrese gore tutar); yayin listesi,
// SW onbellegi, TEST paketi ve TEST dogrulayici ayni dosya kumesini bekler.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const KOK = path.join(__dirname, '..');
const oku = ad => fs.readFileSync(path.join(KOK, ad));
const metin = ad => oku(ad).toString('utf8');
const sha = veri => crypto.createHash('sha256').update(veri).digest('hex');
let kontrol = 0;
const check = (kosul, mesaj) => { if (!kosul) throw new Error(mesaj); kontrol += 1; };
const pngBilgi = veri => ({ w: veri.readUInt32BE(16), h: veri.readUInt32BE(20), tip: veri[25] });

// v1 (bordo gul + dalga) dosyalarinin SHA-256 degerleri (ea060af).
const ESKI = new Set([
  'f023332397731c3271c69b915cf91c0f9c7f55a67ab6f9cb4ef07cf87e6f3ebc', // favicon.ico
  'ee8b0e71d994d7649bcb4215f32cbd420e1ec0169fa76339bcc7c941235cd1f3', // favicon-16x16.png
  '6c4e4bdab2866adb47b38afdfb1dfbea27c40a492da9f17860c7b1a9411ce2c6', // favicon-32x32.png (satir ici favicon da)
  '43e66437450f46f1ecf6eba08010378347920fe6f316b60c41b02d1ab11f0f6f', // apple-touch-icon.png
  '8513db582869b9880306af56c50596b0441d0323284dbd46011909e7a86b9710', // icon-192.png
  'b43b2d69702ab92d84e066de220ad8559dd1fb6e4bc4af6e40252ce981b981a0', // icon-512.png
  'f37f89d627d21a646be4556355384962037a46e7b5d461c13a67aacd083cb26f', // ru/paylasim.jpg
  '931034e30d4df47c03af04bc7603c0126c81b9e32c119fbd0b2c9859d87b6431', // assets/branding/RoseSunWeather-icon.png
  '5f4bab5dd9f92a1c9c6fd0654b58a4ddec0a6e7cfc437a492501346ae534d636', // TEST favicon.ico
  'e49d333e2300fe5947d8eab060c2e55100c76ffd7be5354483dcea1534bfce19', // TEST favicon-16x16.png
  '763aab08e28b529f8e2b58af0e842563c46359e54679f5d7ea32bca58d31ad84', // TEST favicon-32x32.png
  'c1dc41eb12406c2b9047c90025a4863eb921af0e9a35b001bf4cc1a5ea71eadf', // TEST apple-touch-icon.png
  'a98d12122bee921f175ca98c07765264ce0d5cf33a075d2d30f389aa88682816', // TEST icon-192.png
  'df95517737c48588753a082071a63fc85a13a0325c076e66ab0a6277d7347c3a'  // TEST icon-512.png
]);
const IKONLAR = ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png',
  'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png'];
const OLCU = { 'favicon-16x16.png': 16, 'favicon-32x32.png': 32, 'apple-touch-icon.png': 180, 'icon-192.png': 192,
  'icon-512.png': 512, 'icon-maskable-192.png': 192, 'icon-maskable-512.png': 512 };

// 1) Hicbir yayin / TEST / kaynak dosyasi eski logo degil
for (const ad of [...IKONLAR, 'ru/paylasim.jpg', 'assets/branding/RoseSunWeather-icon.png', ...IKONLAR.map(a => 'assets/test-pwa/' + a)]) {
  check(fs.existsSync(path.join(KOK, ad)), `dosya yok: ${ad}`);
  check(!ESKI.has(sha(oku(ad))), `eski (v1) logo hala duruyor: ${ad}`);
}

// 2) Favicon dosyalari paketin onayli PNG/ICO ciktilari; PWA ikonlari v10.9.02 den beri ayni
// maskable SVG den cizilir (tests/pwa-ikon-geometri-v10.9.02.test.cjs); Apple ikonu tam dolu.
for (const ad of ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png']) {
  check(sha(oku(ad)) === sha(oku('assets/branding/v2/png/' + ad)), `${ad} paketteki onayli dosyayla ayni olmali`);
}
for (const [ad, olcu] of Object.entries(OLCU)) {
  for (const yol of [ad, 'assets/test-pwa/' + ad]) {
    const b = pngBilgi(oku(yol));
    check(b.w === olcu && b.h === olcu, `${yol} ${olcu}x${olcu} olmali (${b.w}x${b.h})`);
  }
}
for (const yol of ['apple-touch-icon.png', 'icon-maskable-192.png', 'icon-maskable-512.png',
  'assets/test-pwa/apple-touch-icon.png', 'assets/test-pwa/icon-maskable-192.png', 'assets/test-pwa/icon-maskable-512.png']) {
  check(pngBilgi(oku(yol)).tip === 2, `${yol} tam dolu (RGB, saydam kose yok) olmali: iOS saydami siyaha boyar`);
}
for (const yol of ['favicon.ico', 'assets/test-pwa/favicon.ico']) {
  const ico = oku(yol);
  const boyutlar = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i] || 256);
  check(JSON.stringify(boyutlar) === '[16,32,48,64]', `${yol} 16/32/48/64 icermeli (${boyutlar})`);
}

// 3) index.html: satir ici favicon yeni 32 px; paylasim gorseli yeni adres, tam dolu maskable
const index = metin('index.html');
const satirIci = index.match(/<link rel="icon" type="image\/png" sizes="32x32" href="data:image\/png;base64,([A-Za-z0-9+/=]+)">/);
check(satirIci, 'satir ici favicon yok');
check(sha(Buffer.from(satirIci[1], 'base64')) === sha(oku('favicon-32x32.png')), 'satir ici favicon yeni favicon-32x32.png ile ayni olmali');
const PAYLASIM = 'https://rosesunweather.com/icon-maskable-512.png';
for (const etiket of ['<meta property="og:image" content="', '<meta property="og:image:secure_url" content="', '<meta name="twitter:image" content="']) {
  check(index.includes(etiket + PAYLASIM + '">'), `paylasim gorseli yeni adreste olmali: ${etiket}`);
}
check(!index.includes('https://rosesunweather.com/icon-512.png'), 'eski paylasim adresi (icon-512.png) kalmamali');
check(index.includes('<meta property="og:image:width" content="512">') && index.includes('<meta property="og:image:height" content="512">'), 'og:image olcusu 512');

// 4) Manifest: any ve maskable ayri dosyalar
const manifest = JSON.parse(metin('manifest.webmanifest'));
const ikonlar = manifest.icons.map(i => `${i.src}|${i.sizes}|${i.purpose}|${i.type}`).sort();
check(JSON.stringify(ikonlar) === JSON.stringify([
  'icon-192.png|192x192|any|image/png', 'icon-512.png|512x512|any|image/png',
  'icon-maskable-192.png|192x192|maskable|image/png', 'icon-maskable-512.png|512x512|maskable|image/png'].sort()),
  `manifest ikonlari beklenen degil: ${ikonlar}`);

// 5) Boru hatti: yayin listesi, SW onbellegi, TEST paketi, TEST dogrulayici, damgalayici
const deploy = metin('deploy_all.sh');
const whitelist = deploy.match(/WHITELIST=\(\n([\s\S]*?)\n\)/)[1].split('\n').map(s => s.trim());
const testVarlik = deploy.match(/TEST_PWA_ASSETS=\(\n([\s\S]*?)\n  \)/)[1].split(/\s+/).filter(Boolean);
const appShell = (metin('service-worker.js').match(/const APP_SHELL = \[(.*?)\];/s) || [])[1] || '';
const dogrulayici = metin('scripts/test-env-verify.py');
const ikonAdlari = (dogrulayici.match(/ICON_NAMES = \(([\s\S]*?)\)/) || [])[1] || '';
for (const ad of IKONLAR) {
  check(whitelist.includes(ad), `deploy_all.sh WHITELIST ${ad} icermeli`);
  check(testVarlik.includes(ad), `TEST_PWA_ASSETS ${ad} icermeli`);
  check(appShell.includes(`"./${ad}"`), `APP_SHELL ${ad} icermeli`);
  check(ikonAdlari.includes(`"${ad}"`), `TEST dogrulayici ICON_NAMES ${ad} icermeli`);
}
check(whitelist.includes('ru/paylasim.jpg'), 'ru/paylasim.jpg yayinda kalmali');
check(dogrulayici.includes("icon-maskable-512.png?build=' + build"), 'TEST dogrulayici yeni paylasim adresini aramali');
const damga = metin('scripts/test-paketi-damgala.py');
check(damga.includes("'https://test.rosesunweather.com/icon-maskable-512.png?build=%s' % sha") && (damga.includes('if n_sosyal not in (3, 4):') || damga.includes('if n_sosyal != 3:')),
  'TEST damgalayici paylasim adresini TEST alanina cevirmeli ve 3 veya 4 kez saymali');
// Gecmis sitesi marka ikonlarini ana kokten kopyalar: yeni logo oraya da gider
check(metin('gecmis/deploy-gecmis.sh').includes('KOK_DOSYALARI=(favicon.ico favicon-32x32.png apple-touch-icon.png icon-192.png\n  rosesun-logo-header-transparent.svg icon-maskable-512.png)'),
  'Gecmis yayin betigi marka ikonlarini ana kokten almali');
// Uretici betik yeni kaynaktan calisir
const uretici = metin('scripts/rosesun-icon-uret.sh');
check(uretici.includes('V2="assets/branding/v2"') && !uretici.includes('crop=1100:1100:77:77'), 'ikon uretici v2 kaynagini kullanmali (v1 kirpma yok)');

console.log(`v10.9.01 logo v2 her yerde: PASS (${kontrol} kontrol)`);
