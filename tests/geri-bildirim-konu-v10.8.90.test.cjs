/**
 * v10.8.90 — GERİ BİLDİRİM E-POSTA KONUSU KİLİDİ (ağsız)
 *
 * Talep (maintainer, 19.10.2026): geri bildirim e-postasının konusu eski marka adı
 * "Gerçek Hava Durumu Geri Bildirimi" yerine "RoseSun Weather vX.Y.Z Geri Bildirimi"
 * olsun; sürüm sabit yazılmasın, uygulamanın kanonik sürüm kaynağından gelsin.
 *
 * Kilitler:
 *   A) Konu biçimi ve sonraki sürümler (v10.8.91, v10.9.00, v11.0.00)
 *   B) Tek kaynak: kanonik sürüm rozeti (#ghVersionLine) = <title> sürümü;
 *      konu üreten kodda sabit sürüm dizgisi yok
 *   C) mailto: alıcı korunur, yalnız konu yazılır; tekrar çağrı aynı sonucu verir
 *   D) Eski marka konusu üretim index.html'de yok; JS'siz yedek konu sürümsüz marka adı
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { extractFunction } = require('./lib/source-functions.cjs');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const ALICI = 'mailto:contact@rosesunweather.com';

let gecen = 0;
const hatalar = [];
function test(ad, fn) {
  try { fn(); gecen++; console.log(`  ✓ ${ad}`); }
  catch (e) { hatalar.push(ad); console.log(`  ✗ ${ad}\n    ${e.message.split('\n').join('\n    ')}`); }
}

// Uretim fonksiyonlarini sahte DOM ile yukle.
function yukle(rozetMetni, href = `${ALICI}?subject=RoseSun%20Weather%20Geri%20Bildirimi`) {
  const ogeler = {};
  const oge = id => ogeler[id] || (ogeler[id] = {
    id, textContent: '', attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  });
  if (rozetMetni !== null) oge('ghVersionLine').textContent = rozetMetni;
  oge('feedbackEmailLink').attrs.href = href;
  const ctx = {
    document: { getElementById: id => (id === 'ghVersionLine' && rozetMetni === null) ? null : (['ghVersionLine', 'feedbackEmailLink'].includes(id) ? oge(id) : null) },
    translateUiText: x => x, encodeURIComponent
  };
  vm.createContext(ctx);
  for (const ad of ['ghUygulamaSurumu', 'ghGeriBildirimKonusu', 'updateContactControlsI18n']) {
    const kaynak = extractFunction(html, ad);
    assert.ok(kaynak, `${ad} bulunamadi`);
    vm.runInContext(kaynak, ctx);
  }
  return { ctx, link: oge('feedbackEmailLink') };
}
const konu = href => decodeURIComponent(String(href).split('?subject=')[1] || '');
const rozet = (html.match(/id="ghVersionLine"[^>]*>([^<]*)</) || [])[1];
const baslik = (html.match(/<meta\s+name="gh-version"\s+content="(v\d+\.\d+\.\d+)"/)
  || html.match(/<title>RoseSun Weather - (v\d+\.\d+\.\d+)<\/title>/) || [])[1];

/* ── A) BİÇİM VE SONRAKİ SÜRÜMLER ─────────────────────────────── */
test('A1 guncel surum: rozetteki surumle "RoseSun Weather vX.Y.Z Geri Bildirimi"', () => {
  const { ctx } = yukle(rozet);
  assert.equal(ctx.ghGeriBildirimKonusu(), `RoseSun Weather ${baslik} Geri Bildirimi`);
});
test('A2 v10.8.90 tam metin', () => {
  assert.equal(yukle('v10.8.90').ctx.ghGeriBildirimKonusu(), 'RoseSun Weather v10.8.90 Geri Bildirimi');
});
test('A3 sonraki surumler kendiliginden: v10.8.91, v10.9.00, v11.0.00', () => {
  for (const s of ['v10.8.91', 'v10.9.00', 'v11.0.00']) {
    assert.equal(yukle(s).ctx.ghGeriBildirimKonusu(), `RoseSun Weather ${s} Geri Bildirimi`);
  }
});
test('A4 rozet okunamazsa surumsuz marka konusu (eski marka adi asla)', () => {
  for (const r of [null, '', 'surum yok']) {
    assert.equal(yukle(r).ctx.ghGeriBildirimKonusu(), 'RoseSun Weather Geri Bildirimi', String(r));
  }
});

/* ── B) TEK KAYNAK ────────────────────────────────────────────── */
test('B1 rozet surumu = <title> surumu (8 kanonik nokta pre-commit kapisinda)', () => {
  assert.match(String(rozet).trim(), /^v\d+\.\d+\.\d+$/);
  assert.equal(String(rozet).trim(), baslik);
});
test('B2 konu ureten kodda sabit surum dizgisi yok', () => {
  for (const ad of ['ghUygulamaSurumu', 'ghGeriBildirimKonusu']) {
    assert.doesNotMatch(extractFunction(html, ad).replace(/\/\*[\s\S]*?\*\//g, ''), /\d+\.\d+\.\d+/, ad);
  }
  assert.match(extractFunction(html, 'ghUygulamaSurumu'), /getElementById\("ghVersionLine"\)/);
});

/* ── C) mailto ────────────────────────────────────────────────── */
test('C1 updateContactControlsI18n: alici korunur, konu surumlu yazilir', () => {
  const { ctx, link } = yukle('v10.8.90');
  ctx.updateContactControlsI18n();
  assert.equal(link.attrs.href, `${ALICI}?subject=RoseSun%20Weather%20v10.8.90%20Geri%20Bildirimi`);
  assert.equal(konu(link.attrs.href), 'RoseSun Weather v10.8.90 Geri Bildirimi');
  assert.equal(link.attrs['aria-label'], 'E-posta ile geri bildirim gönder');
});
test('C2 tekrar cagri (dil degisimi) ayni href; konu ikiye katlanmaz', () => {
  const { ctx, link } = yukle('v10.8.90');
  ctx.updateContactControlsI18n();
  const ilk = link.attrs.href;
  ctx.updateContactControlsI18n();
  ctx.updateContactControlsI18n();
  assert.equal(link.attrs.href, ilk);
  assert.equal((link.attrs.href.match(/\?/g) || []).length, 1);
});
test('C3 mailto olmayan href e dokunulmaz', () => {
  const { ctx, link } = yukle('v10.8.90', 'https://example.org/form');
  ctx.updateContactControlsI18n();
  assert.equal(link.attrs.href, 'https://example.org/form');
});

/* ── D) ESKİ MARKA ────────────────────────────────────────────── */
test('D1 uretim index.html de eski konu yok (duz ve URL kodlu)', () => {
  assert.ok(!html.includes('Gerçek Hava Durumu Geri Bildirimi'));
  assert.ok(!html.includes('Ger%C3%A7ek%20Hava%20Durumu%20Geri%20Bildirimi'));
});
test('D2 JS siz yedek: statik href surumsuz marka konusu, alici ayni', () => {
  const m = html.match(/id="feedbackEmailLink"\s+href="([^"]+)"/);
  assert.ok(m);
  assert.equal(m[1], `${ALICI}?subject=RoseSun%20Weather%20Geri%20Bildirimi`);
});

console.log(hatalar.length
  ? `v10.8.90 geri bildirim konusu: FAIL (${hatalar.length} hata / ${gecen + hatalar.length})`
  : `v10.8.90 geri bildirim konusu: PASS (${gecen} test)`);
process.exit(hatalar.length ? 1 : 0);
