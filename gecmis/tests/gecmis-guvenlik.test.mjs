/* RoseSun Weather · Geçmiş — statik güvenlik ve sözleşme kapısı (ağsız).
 * Kaynak metni tarar; tarayıcı gerektirmez. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = rel => readFileSync(new URL(rel, root), "utf8");
const jsFiles = readdirSync(new URL("js/", root)).filter(f => f.endsWith(".js"));
const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("JS: HTML enjeksiyonu ve dinamik kod yürütme yok", () => {
  for (const f of jsFiles) {
    const src = stripComments(read(`js/${f}`));
    for (const banned of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "new Function", "setAttribute(\"style\"", "javascript:"]) {
      assert.ok(!src.includes(banned), `${f}: yasak kullanım ${banned}`);
    }
    // setTimeout/setInterval yalnız fonksiyonla çağrılır (string değil).
    assert.ok(!/set(?:Timeout|Interval)\(\s*["'`]/.test(src), `${f}: string ile zamanlayıcı`);
  }
});

test("HTML: satır içi betik/olay işleyici/stil yok; CSP var; canlı: indekslenebilir (index, follow)", () => {
  const html = read("index.html");
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)) {
    assert.match(m[1], /type="application\/ld\+json"/i, `yalnızca JSON-LD veri betiğine izin verilir: ${m[0].slice(0, 60)}`);
    JSON.parse(m[2]);
  }
  assert.ok(!/\son[a-z]+\s*=/i.test(html), "satır içi olay işleyici");
  assert.ok(!/\sstyle\s*=/i.test(html), "satır içi style özniteliği (CSP style-src 'self')");
  assert.ok(!/<style[\s>]/i.test(html), "satır içi <style>");
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  assert.ok(csp, "CSP meta");
  const policy = csp[1];
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self'(;|$)/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(policy), "unsafe-* yok");
  // v10.8.71 CANLI (05.10.2026): TEST dönemindeki noindex kaldırıldı; site kamuya açık.
  assert.match(html, /<meta name="robots" content="index, follow">/);
  assert.ok(!/noindex/i.test(html), "noindex kalmamalı");
  const robots = read("robots.txt");
  assert.match(robots, /^User-agent: \*\nAllow: \/(?:\nSitemap: https:\/\/gecmis\.rosesunweather\.com\/sitemap\.xml)?\n?$/);
  assert.match(html, /<html[^>]*\sdata-env="prod"/, "canlı ortam işareti");
  for (const m of html.matchAll(/<a\s[^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="[^"]*noopener/, "target=_blank noopener");
});

test("CSP connect-src, kodun çağırdığı origin'lerle birebir", () => {
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read("index.html"))[1];
  const connect = /connect-src ([^;]+)/.exec(policy)[1].trim().split(/\s+/).sort();
  const api = read("js/history-api.js");
  const used = [...new Set([...api.matchAll(/"(https:\/\/[a-z0-9.-]+)\//g)].map(m => m[1]))].sort();
  assert.deepEqual(connect, used);
});

test("izleme/analitik yok; dış betik/stil/font yok", () => {
  const all = [read("index.html"), read("history.css"), ...jsFiles.map(f => read(`js/${f}`))].join("\n");
  for (const bad of ["google-analytics", "googletagmanager", "gtag(", "plausible", "matomo", "hotjar", "facebook.net", "cdn.jsdelivr", "unpkg.com", "fonts.googleapis", "cdn.tailwindcss"]) {
    assert.ok(!all.includes(bad), `izin verilmeyen kaynak: ${bad}`);
  }
  assert.ok(!/@import\s/.test(read("history.css")), "CSS @import yok");
});

test("render katmanı dış metni yalnız textContent ile basar", () => {
  const render = stripComments(read("js/history-render.js"));
  assert.ok(render.includes("textContent"));
  assert.ok(!/\.innerText\s*=/.test(render));
  // el() yardımcısı öznitelik adı olarak yalnız sabit anahtarlar alır; on* olay özniteliği kullanılmaz.
  assert.ok(!/attrs:\s*\{[^}]*\bon[a-z]+:/i.test(render));
});

test("ikon kapsamı: kaynakta geçen her bi-* sınıfı history-icons.css'te var", () => {
  const css = read("history-icons.css");
  const have = new Set([...css.matchAll(/\.(bi-[a-z0-9-]+)::before/g)].map(m => m[1]));
  const sources = [read("index.html").replace(/<!--[\s\S]*?-->/g, ""), ...jsFiles.map(f => stripComments(read(`js/${f}`)))];
  const used = new Set(sources.flatMap(s => s.match(/\bbi-[a-z0-9-]+/g) || []));
  used.delete("bi-");
  const missing = [...used].filter(n => !have.has(n));
  assert.deepEqual(missing, [], "eksik ikon — node gecmis/scripts/ikon-derle.cjs");
});
