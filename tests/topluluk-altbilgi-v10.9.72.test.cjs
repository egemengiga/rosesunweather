// v10.9.72 Open Source Community Update — agsiz kilit testi.
// - Facebook/Instagram baglantilari ve sosyal takip ekrani her yerden kalkti
// - calismadigi dogrulanamayan e-posta (mailto) baglantisi yok
// - alt bilgi: Geri bildirim (GitHub Issues) + GitHub yan yana, altta Apache License 2.0 baglantisi
// - EN/DE/RU cevirileri var, GitHub cevrilmez, slogan degismedi
// - JSON-LD sameAs yalniz GitHub deposu
// - lisans dosyalari ve topluluk dosyalari depoda
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const oku = f => fs.readFileSync(path.join(root, f), 'utf8');
const index = oku('index.html');
const ru = oku('i18n-ru.js');
const hakkimizda = oku('hakkimizda/index.html');

const REPO = 'https://github.com/egemengiga/rosesunweather';
const ISSUES = `${REPO}/issues`;
const LICENSE = `${REPO}/blob/master/LICENSE`;
const SLOGAN = 'Ücretsiz, Reklamsız, Takipsiz, Kar Amacı Olmayan, Deneysel, Açık Kaynak Hava Uygulaması';
const BUTTON_CLASS = 'inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/55 px-3 py-2 text-xs font-semibold text-slate-400 transition-colors hover:border-sky-800 hover:text-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/70';

let checks = 0;
const hatalar = [];
const check = (kosul, mesaj) => { checks += 1; if (!kosul) hatalar.push(mesaj); };

// 1. Sosyal medya ve e-posta kalintisi yok
const YASAK = [/facebook\.com/i, /instagram\.com/i, /SosyalTakip/, /sosyal_takip/, /ghFacebookLink/, /ghInstagramLink/, /feedbackEmailLink/, /mailto:/i, /ghGeriBildirimKonusu/, /ghUygulamaSurumu/];
for (const [ad, metin] of [['index.html', index], ['i18n-ru.js', ru], ['hakkimizda/index.html', hakkimizda], ['service-worker.js', oku('service-worker.js')], ['manifest.webmanifest', oku('manifest.webmanifest')]]) {
  for (const desen of YASAK) check(!desen.test(metin), `${ad}: yasak kalinti ${desen}`);
}
// Tek istisna: PWA yukleme davetinin uygulama ici tarayici (WebView) algilamasi.
// Bu bir paylasim/yukleme islevidir, sosyal medya baglantisi degildir; korunur.
const indexSosyalsiz = index.split('\n').filter(s => !/uygulamaIci = |Uygulama içi tarayıcılar \(Instagram/.test(s)).join('\n');
check(/const uygulamaIci = [^\n]*Instagram/.test(index), 'PWA uygulama ici tarayici algilamasi bozuldu');
for (const kelime of ['Facebook', 'Instagram']) {
  check(!indexSosyalsiz.includes(kelime), `index.html: "${kelime}" kelimesi kaldi`);
  check(!ru.includes(kelime), `i18n-ru.js: "${kelime}" kelimesi kaldi`);
  check(!hakkimizda.includes(kelime), `hakkimizda: "${kelime}" kelimesi kaldi`);
}

// 2. Alt bilgi yapisi
const alan = (index.match(/<div id="feedbackArea"[\s\S]*?<div id="ghSeoFooterWrap"/) || [''])[0];
check(alan.length > 200, 'feedbackArea bulunamadi');
const baglanti = id => (alan.match(new RegExp(`<a\\s+id="${id}"[\\s\\S]*?</a>`)) || [''])[0];
const geri = baglanti('ghFeedbackLink');
const github = baglanti('ghGithubLink');
const lisans = (alan.match(/<a id="ghLicenseLink"[^>]*>[^<]*<\/a>/) || [''])[0];
check(geri && github && lisans, 'alt bilgi baglantilarindan biri eksik');
check(geri.includes(`href="${ISSUES}"`), 'geri bildirim GitHub Issues adresine gitmiyor');
check(github.includes(`href="${REPO}"`), 'GitHub dugmesi depo adresine gitmiyor');
check(lisans.includes(`href="${LICENSE}"`) && lisans.includes('>Apache License 2.0</a>'), 'lisans baglantisi bozuk');
for (const [ad, a] of [['geri', geri], ['github', github], ['lisans', lisans]]) {
  check(a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'), `${ad}: yeni sekme guvenligi eksik`);
}
for (const [ad, a] of [['geri', geri], ['github', github]]) {
  check(a.includes(`class="${BUTTON_CLASS}"`), `${ad}: dugme sinifi farkli`);
  check(/<svg class="gh-contact-icon"[^>]*aria-hidden="true"/.test(a), `${ad}: ikon eksik`);
}
check(geri.includes('<span data-gh-i18n>Geri bildirim gönder</span>'), 'geri bildirim etiketi bozuk');
check(github.includes('<span>GitHub</span>') && !github.includes('data-gh-i18n'), 'GitHub etiketi cevrilmemeli');
check(alan.indexOf('ghFeedbackLink') < alan.indexOf('ghGithubLink'), 'sira Geri bildirim | GitHub degil');
check(alan.includes('<p data-gh-i18n>Geri bildirim için GitHub hesabı gerekir.</p>'), 'GitHub hesabi notu eksik');
check(alan.includes('<span data-gh-i18n>Açık kaynak yazılım</span>'), 'acik kaynak notu eksik');
check(/\.gh-contact-row\s*\{[^}]*flex-wrap:\s*wrap/.test(index), 'gh-contact-row sarmali degil (dar ekran tasmasi)');

// 3. Ceviriler
const TR_ARIA_GERI = 'GitHub Issues üzerinden geri bildirim gönder (GitHub hesabı gerekir, yeni sekmede açılır)';
const TR_ARIA_GITHUB = 'RoseSun Weather GitHub deposu (yeni sekmede açılır)';
check(geri.includes(`aria-label="${TR_ARIA_GERI}"`) && geri.includes(`title="${TR_ARIA_GERI}"`), 'geri bildirim aria/title bozuk');
check(github.includes(`aria-label="${TR_ARIA_GITHUB}"`) && github.includes(`title="${TR_ARIA_GITHUB}"`), 'GitHub aria/title bozuk');
const anahtarlar = [TR_ARIA_GERI, TR_ARIA_GITHUB, 'Geri bildirim için GitHub hesabı gerekir.', 'Açık kaynak yazılım', 'Geri bildirim gönder'];
for (const k of anahtarlar) {
  const say = index.split(`"${k}":`).length - 1;
  check(say >= 2, `EN/DE cevirisi eksik: ${k} (${say})`);
  check(ru.includes(`"${k}":`), `RU cevirisi eksik: ${k}`);
}
check(/function updateContactControlsI18n\(\)[\s\S]*?ghFeedbackLink[\s\S]*?ghGithubLink/.test(index), 'updateContactControlsI18n yeni baglantilari cevirmiyor');

// 4. Slogan ve SEO
check(index.includes(`<span class="rgb-gradient-text inline-block">${SLOGAN}</span>`), 'slogan degisti');
const sameAs = (index.match(/"sameAs":\s*(\[[^\]]*\])/) || [])[1];
check(sameAs === `["${REPO}"]`, `sameAs beklenmedik: ${sameAs}`);
check(hakkimizda.includes(`href="${REPO}"`) && hakkimizda.includes(`href="${ISSUES}"`) && hakkimizda.includes(`href="${LICENSE}"`), 'Hakkimizda GitHub/lisans baglantilari eksik');

// 5. Lisans ve topluluk dosyalari
for (const f of ['LICENSE', 'NOTICE', 'TRADEMARK.md', 'THIRD_PARTY_NOTICES.txt', 'README.md', 'CONTRIBUTING.md', 'SECURITY.md',
  '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/feature_request.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/pull_request_template.md']) {
  check(fs.existsSync(path.join(root, f)), `${f} yok`);
}
check(/Apache License\s+Version 2\.0, January 2004/.test(oku('LICENSE')), 'LICENSE resmi Apache 2.0 metni degil');
const security = oku('SECURITY.md');
check(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(security), 'SECURITY.md e-posta adresi icermemeli');
check(/Report a vulnerability/.test(security), 'SECURITY.md ozel bildirim yolunu anlatmiyor');

// 6. README yerel baglantilari mevcut
const readme = oku('README.md');
const yerel = [...readme.matchAll(/(?:src|href)="([^"#:]+)"|\]\(([^)#:]+)\)/g)].map(m => m[1] || m[2]).filter(Boolean);
check(yerel.length >= 7, `README yerel baglanti sayisi az (${yerel.length})`);
for (const y of yerel) check(fs.existsSync(path.join(root, y)), `README yerel baglanti yok: ${y}`);
check(readme.includes('Free, ad-free, tracking-free, non-profit, experimental, open-source weather application.'), 'README resmi aciklama eksik');

if (hatalar.length) {
  for (const h of hatalar) console.log(`  BULGU: ${h}`);
  console.log(`v10.9.72 topluluk alt bilgisi: FAIL (${hatalar.length}/${checks})`);
  process.exit(1);
}
console.log(`v10.9.72 topluluk alt bilgisi: PASS (${checks} kontrol)`);
