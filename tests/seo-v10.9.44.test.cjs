'use strict';

/**
 * RoseSun Weather v10.9.44 — Kapsamlı Teknik & Çok Dilli SEO Sözleşme Testi (ağsız).
 *
 * Doğrular:
 *  1) Ana uygulama & Geçmiş alt alan adında sürüm numarası <title> dışına çıkarıldı,
 *     <meta name="gh-version"> ile kanonik sürüm korunur.
 *  2) Tüm kamuya açık sayfalarda benzersiz <title>, <meta name="description"> (>=50 karakter),
 *     <link rel="canonical">, OpenGraph/Twitter kartları, geçerli JSON-LD ve <h1> mevcuttur.
 *  3) Çok dilli hreflang kümesi (/, /en/, /de/, /ru/pogoda/) karşılıklı tutarlı ve x-default köke işaret eder.
 *  4) /ru/ yönlendirme köprüsü noindex kalır; 404.html noindex kalır; hiçbir sayfada izleyici/analitik/reklam yoktur.
 *  5) sitemap.xml tüm dizinlenen URL'leri içerir ve robots.txt ile llms.txt tutarlıdır.
 *  6) TEST paketleyicisi index ve static SEO sayfalarında indekslemeyi kapatır (noindex).
 */

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let checks = 0;
function ok(cond, msg) {
  checks += 1;
  assert.ok(cond, msg);
}

const INDEXABLE_PAGES = [
  { rel: 'index.html', url: 'https://rosesunweather.com/', lang: 'tr', localizedDesc: true },
  { rel: 'en/index.html', url: 'https://rosesunweather.com/en/', lang: 'en' },
  { rel: 'de/index.html', url: 'https://rosesunweather.com/de/', lang: 'de' },
  { rel: 'ru/pogoda/index.html', url: 'https://rosesunweather.com/ru/pogoda/', lang: 'ru' },
  { rel: 'reklamsiz-hava-durumu/index.html', url: 'https://rosesunweather.com/reklamsiz-hava-durumu/', lang: 'tr' },
  { rel: 'sesli-hava-durumu/index.html', url: 'https://rosesunweather.com/sesli-hava-durumu/', lang: 'tr' },
  { rel: '15-gunluk-hava-durumu/index.html', url: 'https://rosesunweather.com/15-gunluk-hava-durumu/', lang: 'tr' },
  { rel: 'semsiye-almali-miyim/index.html', url: 'https://rosesunweather.com/semsiye-almali-miyim/', lang: 'tr' },
  { rel: 'hava-modelleri/index.html', url: 'https://rosesunweather.com/hava-modelleri/', lang: 'tr' },
  { rel: 'uygulama-yukle/index.html', url: 'https://rosesunweather.com/uygulama-yukle/', lang: 'tr' },
  { rel: 'gecmis-hava-durumu/index.html', url: 'https://rosesunweather.com/gecmis-hava-durumu/', lang: 'tr' },
  { rel: 'veri-kaynaklari/index.html', url: 'https://rosesunweather.com/veri-kaynaklari/', lang: 'tr' },
  { rel: 'hakkimizda/index.html', url: 'https://rosesunweather.com/hakkimizda/', lang: 'tr' },
  { rel: 'gecmis/index.html', url: 'https://gecmis.rosesunweather.com/', lang: 'tr' }
];

const seenTitles = new Set();
const seenDescs = new Set();
const sitemap = read('sitemap.xml');

for (const page of INDEXABLE_PAGES) {
  const html = read(page.rel);
  const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
  ok(titleMatch && titleMatch[1].trim().length >= 15, `${page.rel}: <title> eksik veya çok kısa`);
  const title = titleMatch[1].trim();
  ok(!/v10\.\d+\.\d+/i.test(title), `${page.rel}: <title> içinde sürüm numarası olmamalı (${title})`);
  ok(!seenTitles.has(title), `${page.rel}: benzersiz <title> olmalı (${title})`);
  seenTitles.add(title);

  const descMatch = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(html);
  ok(descMatch && descMatch[1].trim().length >= 50, `${page.rel}: description eksik veya kısa`);
  ok(!seenDescs.has(descMatch[1].trim()), `${page.rel}: benzersiz description olmalı`);
  seenDescs.add(descMatch[1].trim());

  ok(new RegExp(`<html[^>]*\\blang="${page.lang}"`, 'i').test(html), `${page.rel}: html lang=${page.lang}`);
  ok(/<meta\s+name="robots"\s+content="index,\s*follow/i.test(html), `${page.rel}: index, follow eksik`);
  ok(html.includes(`<link rel="canonical" href="${page.url}">`), `${page.rel}: canonical=${page.url}`);
  ok(/<meta\s+property="og:image"\s+content="https:\/\/[^"]+"/i.test(html), `${page.rel}: og:image eksik`);
  ok(/<meta\s+property="og:image:alt"\s+content="[^"]+"/i.test(html), `${page.rel}: og:image:alt eksik`);
  ok(/<meta\s+name="twitter:title"\s+content="[^"]+"/i.test(html), `${page.rel}: twitter:title eksik`);
  ok(/<meta\s+name="twitter:description"\s+content="[^"]+"/i.test(html), `${page.rel}: twitter:description eksik`);
  ok(/<h1[\s>]/i.test(html), `${page.rel}: <h1> eksik`);

  const jsonLdBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  ok(jsonLdBlocks.length >= 1, `${page.rel}: JSON-LD eksik`);
  for (const [, raw] of jsonLdBlocks) {
    const parsed = JSON.parse(raw);
    ok(parsed['@context'] === 'https://schema.org', `${page.rel}: JSON-LD @context schema.org olmalı`);
  }

  for (const tracker of ['google-analytics', 'googletagmanager', 'gtag(', 'plausible.io', 'matomo', 'hotjar', 'doubleclick', 'googlesyndication']) {
    ok(!html.includes(tracker), `${page.rel}: yasak takip/reklam kodu bulundu: ${tracker}`);
  }

  if (page.url.startsWith('https://rosesunweather.com/')) {
    ok(sitemap.includes(`<loc>${page.url}</loc>`), `${page.rel}: sitemap.xml içinde ${page.url} eksik`);
  }
}

// Hreflang bidirectional symmetry on main hubs
const HREFLANG_HUBS = ['index.html', 'en/index.html', 'de/index.html', 'ru/pogoda/index.html'];
const EXPECTED_ALTERNATES = [
  ['tr', 'https://rosesunweather.com/'],
  ['en', 'https://rosesunweather.com/en/'],
  ['de', 'https://rosesunweather.com/de/'],
  ['ru', 'https://rosesunweather.com/ru/pogoda/'],
  ['x-default', 'https://rosesunweather.com/']
];
for (const hub of HREFLANG_HUBS) {
  const html = read(hub);
  for (const [lang, href] of EXPECTED_ALTERNATES) {
    ok(
      html.includes(`<link rel="alternate" hreflang="${lang}" href="${href}">`),
      `${hub}: hreflang=${lang} -> ${href} eksik`
    );
  }
}

// Main index.html specifics: head OG byte threshold (<32KB), gh-version meta, Footer links
const mainHtml = read('index.html');
const ogPos = mainHtml.indexOf('<meta property="og:image"');
ok(ogPos > 0 && ogPos < 8192, `index.html og:image <head> ilk 8 KB içinde olmalı (${ogPos})`);
ok(/<meta\s+name="gh-version"\s+content="v10\.\d+\.\d+">/.test(mainHtml), 'index.html gh-version meta eksik');
ok(mainHtml.includes('<nav id="ghSeoNav"'), 'index.html footer SEO nav (#ghSeoNav) eksik');

// /ru/ bridge must remain noindex + redirect intact; 404.html must remain noindex
const ruBridge = read('ru/index.html');
ok(/<meta\s+name="robots"\s+content="noindex,\s*follow"/i.test(ruBridge), 'ru/index.html noindex, follow korunmalı');
ok(ruBridge.includes('location.replace("/?lang=ru")'), 'ru/index.html JS yönlendirmesi korunmalı');

const notFound = read('404.html');
ok(/<meta\s+name="robots"\s+content="noindex,\s*follow"/i.test(notFound), '404.html noindex, follow olmalı');
ok(!sitemap.includes('404.html') && !sitemap.includes('https://rosesunweather.com/ru/</loc>'), 'sitemap.xml 404 veya /ru/ köprüsünü içermemeli');

// robots.txt, llms.txt, gecmis/robots.txt, gecmis/sitemap.xml
const robots = read('robots.txt');
ok(robots.includes('Allow: /') && robots.includes('Sitemap: https://rosesunweather.com/sitemap.xml'), 'robots.txt Sitemap eksik');
const gecmisRobots = read('gecmis/robots.txt');
ok(gecmisRobots.includes('Sitemap: https://gecmis.rosesunweather.com/sitemap.xml'), 'gecmis/robots.txt Sitemap eksik');
const gecmisSitemap = read('gecmis/sitemap.xml');
ok(gecmisSitemap.includes('<loc>https://gecmis.rosesunweather.com/</loc>'), 'gecmis/sitemap.xml URL eksik');
const llms = read('llms.txt');
ok(llms.includes('https://rosesunweather.com/') && llms.includes('https://gecmis.rosesunweather.com/'), 'llms.txt URL referansları eksik');

// WHITELIST coverage for all new files
const deploySh = read('deploy_all.sh');
for (const file of ['seo-pages.css', 'robots.txt', 'sitemap.xml', 'llms.txt', '404.html', 'en/index.html', 'de/index.html', 'ru/pogoda/index.html', 'reklamsiz-hava-durumu/index.html', 'hakkimizda/index.html']) {
  ok(deploySh.includes(`  ${file}\n`), `deploy_all.sh WHITELIST içinde ${file} eksik`);
}

// Verify TEST packaging strips indexation (noindex) on index.html
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-seo-test-'));
try {
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(tmpDir, 'index.html'));
  fs.copyFileSync(path.join(ROOT, 'service-worker.js'), path.join(tmpDir, 'service-worker.js'));
  fs.copyFileSync(path.join(ROOT, 'manifest.webmanifest'), path.join(tmpDir, 'manifest.webmanifest'));
  const res = spawnSync('python3', [
    path.join(ROOT, 'scripts/test-paketi-damgala.py'),
    path.join(tmpDir, 'index.html'),
    path.join(tmpDir, 'service-worker.js'),
    path.join(tmpDir, 'manifest.webmanifest'),
    '1234abc'
  ], { encoding: 'utf8' });
  ok(res.status === 0, `TEST paketleyici hata verdi: ${res.stderr}`);
  const testHtml = fs.readFileSync(path.join(tmpDir, 'index.html'), 'utf8');
  ok(testHtml.includes('<meta name="robots" content="noindex, nofollow, noarchive">'), 'TEST paketinde meta robots noindex olmalı');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`seo-v10.9.44: PASS (${checks} kontrol)`);
