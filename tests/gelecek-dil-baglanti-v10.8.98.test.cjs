// v10.8.98 Gelecek bağlantısı seçili dili taşır — ağsız sözleşme testi.
//   maintainer (28.10.2026): "gelecek olanda dili neyse onunla aktarmıyor basınca".
//   - ghGelecekBaglantisi: ?lang=<seçili dil> (TR/EN/DE/RU), desteklenmeyen dilde yalın adres
//   - CANLI ve diğer hostlarda gelecek.rosesunweather.com, TEST'te TEST kopyası (eğik çizgili)
//   - Düğme ve duyuru bağlantısı her etkileşimde tazelenir (dil değişince eski dil gitmez)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (kosul, mesaj) => { assert.ok(kosul, mesaj); n += 1; };

const al = re => { const m = re.exec(html); assert.ok(m, `bulunamadı: ${re}`); return m[0]; };
const kod = [
  al(/const SUPPORTED_LANGUAGES = \[[^\]]+\];/),
  al(/const GH_GELECEK_ADRESI = "[^"]+";/),
  al(/const GH_GELECEK_TEST_ADRESI = "[^"]+";/),
  al(/function ghGelecekBaglantisi\(\) \{[\s\S]*?\n\}/)
].join('\n');
const bag = (hostname, dil) => {
  const ctx = { location: { hostname }, activeLanguage: dil };
  vm.runInNewContext(`${kod}\nsonuc = ghGelecekBaglantisi();`, ctx);
  return ctx.sonuc;
};

for (const dil of ['tr', 'en', 'de', 'ru']) {
  ok(bag('rosesunweather.com', dil) === `https://gelecek.rosesunweather.com/?lang=${dil}`, `CANLI ${dil}`);
  ok(bag('test.rosesunweather.com', dil) === `https://test.rosesunweather.com/gelecek/?lang=${dil}`, `TEST ${dil}`);
}
ok(bag('rosesunweather.com', 'fr') === 'https://gelecek.rosesunweather.com/', 'desteklenmeyen dil taşınmaz');
ok(bag('127.0.0.1', 'de') === 'https://gelecek.rosesunweather.com/?lang=de', 'yerel test sunucusu CANLI Gelecek adresini kullanır');
ok(/GH_GELECEK_TEST_ADRESI = "https:\/\/test\.rosesunweather\.com\/gelecek\/"/.test(html), 'TEST adresi eğik çizgiyle biter (SW 301 tuzağı)');

const kur = al(/function ghGelecekDuyurusuKur\(\) \{[\s\S]*?\n\}/);
const tazelemeler = kur.match(/for \(const olay of \["pointerdown", "focus", "click", "auxclick", "contextmenu"\]\) (evet|dugme)\.addEventListener\(olay, tazele\);/g) || [];
ok(tazelemeler.length === 2, 'düğme ve duyuru bağlantısı her etkileşimde tazelenmeli');
ok(/el\.href = ghGelecekBaglantisi\(\);/.test(kur), 'tazeleyici seçili dille bağlantı kurmalı');
ok(!/evet\.href = GH_GELECEK_ADRESI;/.test(kur), 'duyuru bağlantısı yalın adrese sabitlenmemeli');

console.log(`Gelecek dil bağlantısı (v10.8.98): PASS (${n} assertion)`);
