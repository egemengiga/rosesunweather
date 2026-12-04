// tests/bitter-beyaz-cikolata-ve-rh.test.cjs
// v10.9.12 palette/R.H. checks, maintained for the v10.9.13 unified Chocolate menu.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const indexPath = path.join(__dirname, "..", "index.html");
const html = fs.readFileSync(indexPath, "utf8");

let passed = 0;
function ok(val, msg) {
  assert.ok(val, msg);
  passed++;
}
function equal(act, exp, msg) {
  assert.equal(act, exp, msg);
  passed++;
}

console.log("=== v10.9.12 TEMA VE R.H. KONTROL TESTİ BAŞLIYOR ===");

// 1. DOM VE BUTON SIRALAMASI
ok(html.includes('data-theme-choice="default"'), "default seçeneği menüde bulunmalı");
ok(html.includes('data-theme-choice="chocolate"'), "tek Çikolata seçeneği menüde bulunmalı");
ok(!html.includes('data-theme-choice="bitter"') && !html.includes('data-theme-choice="white_chocolate"'), "eski iki ayrı Çikolata seçeneği geri gelmemeli");
ok(html.includes('id="ghThemeChocolateLabel"') && html.includes('id="ghThemeChocolateIcon"'), "dinamik Çikolata adı ve simgesi korunmalı");

const posKlasik = html.indexOf('data-theme-choice="default"');
const posCikolata = html.indexOf('data-theme-choice="chocolate"');
const posAuto = html.indexOf('data-theme-choice="auto"');
const posAutumn = html.indexOf('data-theme-choice="autumn"');

ok(posKlasik > 0 && posCikolata > posKlasik && posAuto > posCikolata && posAutumn > posAuto,
  "Sıralama tam olarak Klasik -> Çikolata -> Otomatik -> Sonbahar şeklinde olmalı");

// 2. ANTİ-FOUC VE CSS DEĞİŞKENLERİ
ok(html.includes('html[data-theme="bitter"]'), "html[data-theme=\"bitter\"] CSS değişkenleri tanımlı olmalı");
ok(html.includes('html[data-theme="white_chocolate"]'), "html[data-theme=\"white_chocolate\"] CSS değişkenleri tanımlı olmalı");
ok(html.includes('--gh-theme-bg: #17191C'), "Bitter zemin #17191C tanımlı olmalı");
ok(html.includes('--gh-theme-bg: #F7F6F3'), "Beyaz Çikolata zemin #F7F6F3 tanımlı olmalı");

// 3. WCAG AA KONTRAST ÖLÇÜMÜ (MATEMATİKSEL FONKSİYON)
function relLuminance(hex) {
  const c = hex.replace("#", "");
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  const a = [r, g, b].map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrastRatio(hex1, hex2) {
  const l1 = relLuminance(hex1);
  const l2 = relLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Bitter Çikolata Kontrastları
const bitterCardBg = "#22252A";
const bitterTextAna = "#E9EAEC";
const bitterTextIkinci = "#B5BAC1";
const bitterTextPasif = "#959BA3";
const bitterAccent = "#D4A373";

const crBitterAna = contrastRatio(bitterCardBg, bitterTextAna);
const crBitterIkinci = contrastRatio(bitterCardBg, bitterTextIkinci);
const crBitterPasif = contrastRatio(bitterCardBg, bitterTextPasif);
const crBitterAccent = contrastRatio(bitterCardBg, bitterAccent);

console.log(`Bitter Çikolata Kontrastları (Kart: ${bitterCardBg}):`);
console.log(`  - Ana metin (${bitterTextAna}): ${crBitterAna.toFixed(2)} : 1 (WCAG AA >= 4.5)`);
console.log(`  - İkincil metin (${bitterTextIkinci}): ${crBitterIkinci.toFixed(2)} : 1 (WCAG AA >= 4.5)`);
console.log(`  - Pasif metin (${bitterTextPasif}): ${crBitterPasif.toFixed(2)} : 1 (WCAG AA >= 4.5)`);
console.log(`  - Vurgu rengi (${bitterAccent}): ${crBitterAccent.toFixed(2)} : 1 (WCAG AA >= 4.5)`);

ok(crBitterAna >= 4.5, "Bitter ana metin WCAG AA 4.5:1 kontrastını sağlamalı");
ok(crBitterIkinci >= 4.5, "Bitter ikincil metin WCAG AA 4.5:1 kontrastını sağlamalı");
ok(crBitterPasif >= 4.5, "Bitter pasif metin WCAG AA 4.5:1 kontrastını sağlamalı");
ok(crBitterAccent >= 4.5, "Bitter vurgu rengi WCAG AA 4.5:1 kontrastını sağlamalı");

// Beyaz Çikolata Kontrastları
const beyazCardBg = "#FFFFFF";
const beyazZemin = "#F7F6F3";
const beyazTextAna = "#292927";
const beyazTextIkinci = "#575651";
const beyazTextPasif = "#74716C";
const beyazAccent = "#6B5344";

const crBeyazAna = contrastRatio(beyazCardBg, beyazTextAna);
const crBeyazIkinci = contrastRatio(beyazCardBg, beyazTextIkinci);
const crBeyazPasif = contrastRatio(beyazCardBg, beyazTextPasif);
const crBeyazAccent = contrastRatio(beyazCardBg, beyazAccent);

console.log(`Beyaz Çikolata Kontrastları (Kart: ${beyazCardBg}, Zemin: ${beyazZemin}):`);
console.log(`  - Ana metin (${beyazTextAna}): ${crBeyazAna.toFixed(2)} : 1 (WCAG AA >= 4.5)`);
console.log(`  - İkincil metin (${beyazTextIkinci}): ${crBeyazIkinci.toFixed(2)} : 1 (WCAG AA >= 4.5)`);
console.log(`  - Pasif metin (${beyazTextPasif}): ${crBeyazPasif.toFixed(2)} : 1 (WCAG AA >= 4.5)`);
console.log(`  - Vurgu rengi (${beyazAccent}): ${crBeyazAccent.toFixed(2)} : 1 (WCAG AA >= 4.5)`);

ok(crBeyazAna >= 4.5, "Beyaz Çikolata ana metin WCAG AA 4.5:1 kontrastını sağlamalı");
ok(crBeyazIkinci >= 4.5, "Beyaz Çikolata ikincil metin WCAG AA 4.5:1 kontrastını sağlamalı");
ok(crBeyazPasif >= 4.5, "Beyaz Çikolata pasif metin WCAG AA 4.5:1 kontrastını sağlamalı");
ok(crBeyazAccent >= 4.5, "Beyaz Çikolata vurgu rengi WCAG AA 4.5:1 kontrastını sağlamalı");

// 4. R.H. ETİKETLERİ VE KISALTMA DOĞRULAMASI
ok(html.includes('<abbr title="Rüzgâr hamlesi" class="no-underline">R.H.:</abbr>'),
  "7 günlük tahminde abbr ile R.H.: kısaltması bulunmalı");
ok(html.includes('${T("R.H.:")}'), "8-15 günlük tahminde T(\"R.H.:\") çevirisi bulunmalı");
ok(html.includes('<p class="text-slate-400 text-sm">Rüzgâr Hamlesi</p>'),
  "Şu An kartında Rüzgâr Hamlesi tam adı korunmalı");

// 5. SESLENDİRME İLE R.H. KARIŞMAMA KONTROLÜ
const sesliBas = html.indexOf("function ghSesliOkumaModulu");
ok(sesliBas >= 0, "seslendirme modülü dilimi gerçekten bulunmalı");
const sesliSon = html.indexOf("function ghSesliPanelKur", sesliBas);
const sesliKodu = html.substring(sesliBas, sesliSon > sesliBas ? sesliSon : sesliBas + 10000);
assert.doesNotMatch(sesliKodu, /aniRuzgar:\s*["'][^"']*R\.H\./, "Seslendirme kodu asla 'R.H.' okumaz");
ok(sesliKodu.includes('aniRuzgar: "Rüzgâr hamlesinin hızı {s}."'), "Seslendirmede 'Rüzgâr hamlesinin hızı {s}.' kalıbı korunmalı");

// 6. Current canonical version, rather than a permanently pinned v10.9.12 title.
const surum = (/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/.exec(html)
  || /<title>RoseSun Weather - v(\d+\.\d+\.\d+)<\/title>/.exec(html))?.[1];
ok(surum && surum.localeCompare('10.9.13', undefined, { numeric: true }) >= 0, "Çikolata sürümü okunmalı ve en az10.9.13 olmalı");
ok(html.includes(`id="ghVersionLine" class="rgb-gradient-text neon-soft-text text-xs md:text-sm mt-0.5">v${surum}</div>`), "görünen sürüm güncel başlıkla aynı olmalı");
const swContent = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");
ok(swContent.includes(`CACHE_NAME = "gercek-hava-v${surum.replace(/\./g,'-')}"`), "service-worker önbellek sürümü güncel başlıkla aynı olmalı");

console.log(`\nBAŞARILI: ${passed} kontrolün tamamı geçti!`);
