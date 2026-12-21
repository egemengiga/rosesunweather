const path = require('node:path');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');

const must = (condition, message) => { if (!condition) throw new Error(message); };

async function main() {
  const root = path.resolve(__dirname, '..');
  const target = process.env.GH_HEDEF || '';
  const server = target ? null : await startServer(root);
  const url = target || `http://127.0.0.1:${server.address().port}/`;
  const browser = await startBrowser(url);

  try {
    const result = await browser.evalp(`(async () => {
      const shareButton = document.getElementById('shareSiteButton');
      const feedbackLink = document.getElementById('ghFeedbackLink');
      const resetButton = document.getElementById('cardOrderResetButton');
      const feedbackArea = document.getElementById('feedbackArea');

      let nativePayload = null;
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async payload => { nativePayload = payload; }
      });
      await shareSiteLink();

      let copiedUrl = null;
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async value => { copiedUrl = value; } }
      });
      await shareSiteLink();

      applyLanguage('en', { persist: false, rerender: false });
      const en = {
        shareLabel: shareButton.getAttribute('aria-label'),
        feedbackText: feedbackLink.textContent.trim(),
        feedbackLabel: feedbackLink.getAttribute('aria-label')
      };
      applyLanguage('de', { persist: false, rerender: false });
      const de = {
        shareLabel: shareButton.getAttribute('aria-label'),
        feedbackText: feedbackLink.textContent.trim(),
        feedbackLabel: feedbackLink.getAttribute('aria-label')
      };

      return {
        nativePayload,
        copiedUrl,
        canonical: document.querySelector('link[rel="canonical"]').href,
        feedbackHref: feedbackLink.getAttribute('href'),
        symbolOnly: shareButton.textContent.trim() === '',
        iconVisible: shareButton.querySelector('svg')?.getBoundingClientRect().width > 0,
        bottomOrder: feedbackArea.contains(resetButton) && feedbackArea.contains(feedbackLink)
          && Boolean(resetButton.compareDocumentPosition(feedbackLink) & Node.DOCUMENT_POSITION_FOLLOWING),
        en,
        de
      };
    })()`);

    must(result.nativePayload?.url === result.canonical, 'native share did not receive the canonical URL');
    must(result.copiedUrl === result.canonical, 'clipboard fallback did not copy the canonical URL');
    // v10.9.72: feedback goes to GitHub Issues; the unverified mailto link was removed.
    must(result.feedbackHref === 'https://github.com/egemengiga/rosesunweather/issues', 'feedback link target is wrong');
    must(result.symbolOnly && result.iconVisible, 'share control is not symbol-only');
    must(result.bottomOrder, 'feedback area is not after the reset area');
    must(result.en.shareLabel === 'Share site link', 'EN share label is wrong');
    must(result.en.feedbackText === 'Send feedback', 'EN feedback text is wrong');
    must(result.en.feedbackLabel === 'Send feedback via GitHub Issues (GitHub account required, opens in a new tab)', 'EN feedback label is wrong');
    must(result.de.shareLabel === 'Website-Link teilen', 'DE share label is wrong');
    must(result.de.feedbackText === 'Feedback senden', 'DE feedback text is wrong');
    must(result.de.feedbackLabel === 'Feedback über GitHub Issues senden (GitHub-Konto erforderlich, öffnet in neuem Tab)', 'DE feedback label is wrong');
    must(browser.pageErrors.length === 0, `page errors: ${browser.pageErrors.join(' | ')}`);

    console.log('v10.7.57 browser share + clipboard fallback + GitHub feedback + TR/EN/DE UI: PASS');
  } finally {
    await browser.close();
    if (server) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
