// v10.9.00 baslik logosu tema uyumu sozlesmesi (cevrimdisi).
// Header logosu saydam SVG; yalniz .brand-logo-icon kare zemini data-scheme /
// data-theme degerine gore boyanir. Genel tema paletlerine dokunan kural yok,
// acik semada bordo kare yok, SVG aktif icerik tasimaz, yayin listesi / SW /
// TEST damgalayici / TEST dogrulayici ayni dosyayi bekler.
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.join(__dirname, '..');
const oku = ad => fs.readFileSync(path.join(KOK, ad), 'utf8');
const index = oku('index.html');
const SVG_ADI = 'rosesun-logo-header-transparent.svg';
let kontrol = 0;
const check = (kosul, mesaj) => { if (!kosul) throw new Error(mesaj); kontrol += 1; };

const surum = (index.match(/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/)
  || index.match(/<title>RoseSun Weather - v(\d+\.\d+\.\d+)<\/title>/) || [])[1];
check(surum, 'baslikta surum yok');

// 1) Header: tek img, SVG, surumlu cache-bust, boyut ve erisilebilirlik ayni
const header = index.match(/<h1 class="gh-brand-title[\s\S]*?<\/h1>/)?.[0] || '';
check(header, 'gh-brand-title bulunamadi');
check(header.includes(`<img src="${SVG_ADI}?v=${surum}" width="32" height="32" alt="" aria-hidden="true" class="brand-logo-icon shrink-0"> RoseSun Weather`),
  'header logosu surumlu saydam SVG olmali (boyut, alt, aria-hidden, sinif korunur)');
check((header.match(/<img\b/g) || []).length === 1, 'header da tek logo olmali');
check(!/<img[^>]+favicon-32x32\.png/.test(index), 'header artik 32 px bitmap kullanmamali');

// 2) SVG: saydam, aktif icerik yok, tanimsiz gradyan yok
const svg = oku(SVG_ADI);
check(Buffer.byteLength(svg) < 8192, 'SVG 8 KB altinda olmali');
check(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*viewBox="0 0 512 512"/.test(svg), 'SVG koku / viewBox beklenen degil');
for (const [ad, desen] of [['script', /<script/i], ['foreignObject', /foreignObject/i], ['image', /<image/i],
  ['href', /\bhref\s*=/i], ['olay ozniteligi', /\son[a-z]+\s*=/i], ['dis url', /url\(\s*['"]?(?:https?:|data:|\/\/)/i],
  ['tam kare zemin', /<rect/i]]) {
  check(!desen.test(svg), `SVG ${ad} icermemeli`);
}
const tanimli = new Set([...svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) check(tanimli.has(id), `SVG tanimsiz gradyan: ${id}`);

// 3) CSS: v10.9.00 blogu yalniz logo zemini; beklenen renkler
const blokBas = index.indexOf('/* v10.9.00: başlık logosu saydam SVG');
check(blokBas > 0, 'v10.9.00 logo CSS blogu yok');
const blokSon = index.indexOf('/* v10.8.49:', blokBas);
check(blokSon > blokBas, 'v10.9.00 logo CSS blogunun sonu bulunamadi');
const blok = index.slice(index.indexOf('*/', blokBas) + 2, blokSon);
const kurallar = [...blok.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ secici: m[1].trim(), govde: m[2].trim() }));
check(kurallar.length === 7, `7 logo kurali bekleniyor, ${kurallar.length} bulundu`);
check(kurallar.every(k => k.secici.endsWith('.brand-logo-icon')), 'blokta yalniz .brand-logo-icon secicileri olmali (genel palet degismez)');
const BEKLENEN = {
  '.brand-logo-icon': ['#132b46', '#07182a'],
  'html[data-scheme="light"] .brand-logo-icon': ['#f8fdff', '#ddf2fc'],
  'html[data-scheme="dark"][data-theme="autumn"] .brand-logo-icon': ['#652036', '#250717'],
  'html[data-scheme="dark"][data-theme="winter"] .brand-logo-icon': ['#163856', '#071427'],
  'html[data-scheme="dark"][data-theme="spring"] .brand-logo-icon': ['#174a37', '#0a241c'],
  'html[data-scheme="dark"][data-theme="summer"] .brand-logo-icon': ['#13617a', '#062c46'],
  'html[data-scheme="dark"][data-theme="default"] .brand-logo-icon': ['#123f65', '#0b213e']
};
for (const [secici, [a, b]] of Object.entries(BEKLENEN)) {
  const kural = kurallar.find(k => k.secici === secici);
  check(kural, `kural yok: ${secici}`);
  check(kural.govde.includes(`background: linear-gradient(145deg, ${a}, ${b});`), `renk yanlis: ${secici}`);
  check(!/animation|transition|filter|box-shadow/.test(kural.govde), `logo zemini durağan olmali: ${secici}`);
}
check(kurallar[0].govde.includes('border-radius: 22%;'), 'logo kosesi %22 olmali');
const goreliParlaklik = hex => {
  const k = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
};
check(BEKLENEN['html[data-scheme="light"] .brand-logo-icon'].every(h => goreliParlaklik(h) > 0.8), 'acik semada logo zemini acik olmali (bordo kare yok)');
for (const [secici, renkler] of Object.entries(BEKLENEN)) {
  if (secici.includes('"dark"')) check(renkler.every(h => goreliParlaklik(h) < 0.15), `koyu semada logo zemini koyu olmali: ${secici}`);
}
// Baska hicbir kural logo zeminini boyamaz; yalniz bu blok
const tumLogoKurallari = [...index.matchAll(/([^{}]*\.brand-logo-icon[^{}]*)\{([^{}]*)\}/g)];
check(tumLogoKurallari.filter(m => /background/.test(m[2])).length === 7, 'logo zemini yalniz v10.9.00 blogunda boyanmali');
// Sema ve tema oznitelikleri kodda gercekten yaziliyor ve her mevsim paleti var
check(index.includes('document.documentElement.setAttribute("data-scheme", sc);'), 'data-scheme yazimi bulunamadi');
check(index.includes('document.documentElement.setAttribute("data-theme", theme);'), 'data-theme yazimi bulunamadi');
for (const tema of ['autumn', 'winter', 'spring', 'summer', 'default']) check(index.includes(`html[data-theme="${tema}"] {`), `tema paleti yok: ${tema}`);

// 4) Boru hatti: dosya yayina, onbellege ve TEST denetimine girer
const sw = oku('service-worker.js');
const appShell = (sw.match(/const APP_SHELL = \[(.*?)\];/s) || [])[1] || '';
check(appShell.includes(`"./${SVG_ADI}"`), 'APP_SHELL logo SVG icermeli');
check(/\n  rosesun-logo-header-transparent\.svg\n/.test(oku('deploy_all.sh')), 'deploy_all.sh WHITELIST logo SVG icermeli');
check(oku('scripts/test-paketi-damgala.py').includes('src="rosesun-logo-header-transparent\\.svg\\?v=10\\.\\d+\\.\\d+"'), 'TEST damgalayici header logosunu SVG adiyla aramali');
check(oku('scripts/test-env-verify.py').includes('src="rosesun-logo-header-transparent.svg?v={expected_version[1:]}-{build}"'), 'TEST dogrulayici header logosunu SVG adiyla aramali');

console.log(`v10.9.00 logo tema uyumu: PASS (${kontrol} kontrol)`);
