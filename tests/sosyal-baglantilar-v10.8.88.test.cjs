// v10.8.88 sosyal medya baglantilari sozlesmesi (cevrimdisi).
// Alt bolumde Facebook | Geri bildirim | Instagram duzeni, dogru hedefler,
// yeni sekme guvenligi, TR/EN/DE erisilebilirlik etiketleri ve takip
// entegrasyonu olmadigi kilitlenir. Geri bildirim baglantisi birebir korunur.
const fs = require('node:fs');
const path = require('node:path');

const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const must = (condition, message) => { if (!condition) throw new Error(message); };
let checks = 0;
const check = (condition, message) => { must(condition, message); checks += 1; };

const FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61595197539972';
const INSTAGRAM_URL = 'https://www.instagram.com/rosesunweather/';
const BUTTON_CLASS = 'inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/55 px-3 py-2 text-xs font-semibold text-slate-400 transition-colors hover:border-sky-800 hover:text-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/70';

const area = index.match(/<div id="feedbackArea"[\s\S]*?<div id="cardDragBadge"/)?.[0] || '';
check(area, 'feedbackArea bulunamadi');
const row = area.match(/<div id="ghContactRow" class="gh-contact-row">/);
check(row, 'iletisim satiri (ghContactRow) yok');

const anchor = id => area.match(new RegExp(`<a\\s+id="${id}"[\\s\\S]*?<\\/a>`))?.[0] || '';
const facebook = anchor('ghFacebookLink');
const feedback = anchor('feedbackEmailLink');
const instagram = anchor('ghInstagramLink');
check(facebook && feedback && instagram, 'uc baglanti da alt bolumde olmali');

// DOM sirasi: Facebook, Geri bildirim, Instagram (masaustu gorunum ve klavye sirasi)
check(area.indexOf('id="ghFacebookLink"') < area.indexOf('id="feedbackEmailLink"'), 'Facebook geri bildirimden once olmali');
check(area.indexOf('id="feedbackEmailLink"') < area.indexOf('id="ghInstagramLink"'), 'Instagram geri bildirimden sonra olmali');

// Hedefler ve yeni sekme guvenligi
check(facebook.includes(`href="${FACEBOOK_URL}"`), 'Facebook hedefi yanlis');
check(instagram.includes(`href="${INSTAGRAM_URL}"`), 'Instagram hedefi yanlis');
for (const [ad, html] of [['Facebook', facebook], ['Instagram', instagram]]) {
  check(html.includes('target="_blank"'), `${ad}: target=_blank yok`);
  check(html.includes('rel="noopener noreferrer"'), `${ad}: rel=noopener noreferrer yok`);
  check(html.includes(`class="${BUTTON_CLASS}"`), `${ad}: geri bildirim dugmesiyle ayni stil sinifi kullanilmali`);
  check(/<svg class="gh-social-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">/.test(html), `${ad}: satir ici dekoratif SVG ikon yok`);
  check(html.includes(`<span>${ad}</span>`), `${ad}: gorunur metin yok`);
}
check(facebook.includes('aria-label="RoseSun Weather Facebook sayfası (yeni sekmede açılır)"'), 'Facebook TR aria-label yok');
check(instagram.includes('aria-label="RoseSun Weather Instagram hesabı (yeni sekmede açılır)"'), 'Instagram TR aria-label yok');

// Geri bildirim baglantisi korunur. v10.8.90: statik yedek konu surumsuz marka adidir;
// surumlu konu acilista JS ile yazilir (bkz. tests/geri-bildirim-konu-v10.8.90.test.cjs).
check(feedback.includes('href="mailto:contact@rosesunweather.com?subject=RoseSun%20Weather%20Geri%20Bildirimi"'), 'geri bildirim mailto degisti');
check(feedback.includes(`class="${BUTTON_CLASS}"`), 'geri bildirim stil sinifi degisti');
check(feedback.includes('<span>Geri bildirim gönder</span>'), 'geri bildirim metni degisti');
check(!/target=|rel=/.test(feedback), 'geri bildirim baglantisina yeni sekme eklenmemeli');
check(index.indexOf('id="ghHelpArea"') < index.indexOf('id="feedbackArea"'), 'Nasil kullanilir dugmesi geri bildirimin ustunde kalmali');

// Yerlesim CSS sozlesmesi: dar ekranda geri bildirim ustte, genis ekranda tek satir
const css = index.match(/\.gh-contact-row \{[\s\S]*?@media \(min-width: 480px\) \{[\s\S]*?\}\s*\}/)?.[0] || '';
check(css, 'gh-contact-row CSS blogu yok');
check(css.includes('grid-template-areas: "geri geri" "fb ig";'), 'dar ekran duzeni yanlis');
check(css.includes('grid-template-areas: "fb geri ig";'), 'genis ekran duzeni yanlis');
check(css.includes('#feedbackEmailLink { grid-area: geri; justify-self: center; }'), 'geri bildirim ortalanmali');
check(css.includes('padding-bottom: calc(1.5rem + env(safe-area-inset-bottom, 0px));'), 'En uste don dugmesi icin alt bosluk kaldirildi');

// Ceviriler ve oznitelik guncellemesi
for (const [source, en, de] of [
  ['RoseSun Weather Facebook sayfası (yeni sekmede açılır)', 'RoseSun Weather on Facebook (opens in a new tab)', 'RoseSun Weather auf Facebook (öffnet in neuem Tab)'],
  ['RoseSun Weather Instagram hesabı (yeni sekmede açılır)', 'RoseSun Weather on Instagram (opens in a new tab)', 'RoseSun Weather auf Instagram (öffnet in neuem Tab)']
]) {
  check(index.includes(`${JSON.stringify(source)}: ${JSON.stringify(en)}`), `EN ceviri yok: ${source}`);
  check(index.includes(`${JSON.stringify(source)}: ${JSON.stringify(de)}`), `DE ceviri yok: ${source}`);
}
const updater = index.match(/function updateContactControlsI18n\(\) \{[\s\S]*?\n\}/)?.[0] || '';
check(updater.includes('["ghFacebookLink", "RoseSun Weather Facebook sayfası (yeni sekmede açılır)"]'), 'dil degisiminde Facebook etiketi guncellenmiyor');
check(updater.includes('["ghInstagramLink", "RoseSun Weather Instagram hesabı (yeni sekmede açılır)"]'), 'dil degisiminde Instagram etiketi guncellenmiyor');

// Takip/SDK/gomulu icerik yok; sosyal alan adlari yalniz bu iki baglantida gecer
for (const yasak of ['connect.facebook.net', 'fbq(', 'fbevents', 'instagram.com/embed', 'platform.instagram.com', 'facebook.com/tr?', 'graph.facebook.com']) {
  check(!index.includes(yasak), `takip/SDK izi bulundu: ${yasak}`);
}
// v10.8.99: tam ekran takip cagrisi (#ghSosyalTakip) ayni iki adresi bir kez daha tasir;
// alan adlari yine YALNIZ bu dort duz baglantida ve hepsi ayni dogrulanmis hedefe gider.
check((index.match(/facebook\.com/g) || []).length <= 3, 'facebook.com yalniz alt bolum, takip ekrani ve JSON-LD sameAs icinde gecmeli');
check((index.match(/instagram\.com/g) || []).length <= 3, 'instagram.com yalniz alt bolum, takip ekrani ve JSON-LD sameAs icinde gecmeli');
check((index.match(/https?:\/\/[^"'\s]*facebook\.com[^"'\s]*/g) || []).every(u => u === FACEBOOK_URL), 'her facebook.com adresi dogrulanmis sayfa olmali');
check((index.match(/https?:\/\/[^"'\s]*instagram\.com[^"'\s]*/g) || []).every(u => u === INSTAGRAM_URL), 'her instagram.com adresi dogrulanmis hesap olmali');

console.log(`v10.8.88 sosyal baglantilar sozlesmesi: PASS (${checks} kontrol)`);
