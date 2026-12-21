const fs = require('node:fs');
const crypto = require('node:crypto');

const index = fs.readFileSync('index.html', 'utf8');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const must = (condition, message) => { if (!condition) throw new Error(message); };

const shareButton = index.match(/<button\s+id="shareSiteButton"[\s\S]*?<\/button>/)?.[0] || '';
must(shareButton, 'share button is missing');
must(shareButton.includes('<svg ') && shareButton.includes('stroke="currentColor"') && !shareButton.includes('bi-share'), 'share button icon is missing');
must(shareButton.includes('h-10 w-10'), 'share button touch target contract changed');
must(shareButton.includes('aria-label="Site bağlantısını paylaş"'), 'share button accessible label is missing');
must(shareButton.replace(/<[^>]+>/g, '').trim() === '', 'share button must remain symbol-only');

must(index.includes('async function shareSiteLink()'), 'share handler is missing');
must(index.includes('document.querySelector(\'link[rel="canonical"]\')?.href'), 'share target must prefer the canonical URL');
must(index.includes('await navigator.share({ title, url });'), 'native Web Share path is missing');
must(index.includes('error?.name === "AbortError"'), 'cancelled native share must stay silent');
must(index.includes('navigator.clipboard?.writeText'), 'clipboard fallback is missing');
must(index.includes('document.execCommand("copy")'), 'legacy local-copy fallback is missing');

// v10.9.72: feedback goes to GitHub Issues (the unverified mailto link was removed).
const feedbackLink = index.match(/<a\s+id="ghFeedbackLink"[\s\S]*?<\/a>/)?.[0] || '';
must(feedbackLink, 'feedback link is missing');
must(feedbackLink.includes('href="https://github.com/egemengiga/rosesunweather/issues"'), 'feedback target is wrong');
must(!index.includes('mailto:'), 'no mailto link may remain');
must(feedbackLink.includes('<span data-gh-i18n>Geri bildirim gönder</span>'), 'feedback link text is missing');
must(/id="feedbackArea"[\s\S]*id="cardOrderResetButton"[\s\S]*id="ghFeedbackLink"[\s\S]*id="ghSeoFooterWrap"/.test(index), 'feedback must follow reset in the footer');

for (const [source, en, de] of [
  ['Site bağlantısını paylaş', 'Share site link', 'Website-Link teilen'],
  ['Site bağlantısı panoya kopyalandı.', 'Site link copied to the clipboard.', 'Der Website-Link wurde in die Zwischenablage kopiert.'],
  ['Site bağlantısı kopyalanamadı.', 'The site link could not be copied.', 'Der Website-Link konnte nicht kopiert werden.'],
  ['Geri bildirim gönder', 'Send feedback', 'Feedback senden']
]) {
  must(index.includes(`${JSON.stringify(source)}: ${JSON.stringify(en)}`), `EN translation missing: ${source}`);
  must(index.includes(`${JSON.stringify(source)}: ${JSON.stringify(de)}`), `DE translation missing: ${source}`);
}

must(index.includes('updateContactControlsI18n();'), 'language changes must update control attributes');
must(sha('suncalc.js') === '60a615ead215baf6869b7c8f43639751d9b0067866f7dfc7f5a84d48a48d3a6a',
  'suncalc.js changed in logic-neutral update');
// Paylaşım/geri bildirim kontratı, ilgisiz reality-cloud.js dosyasının tam
// SHA'sını kilitlemez. Bulut davranışı sürümlü meteoroloji testlerinin işidir.

console.log('v10.7.57 share + feedback regression contract: PASS');
