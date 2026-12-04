const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('const SUPPORTED_LANGUAGES');
const end = html.indexOf('const originalTextByNode');
assert.ok(start >= 0 && end > start, 'translation runtime not found');

const storage = new Map();
const context = {
  localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,String(v)) },
  navigator: { language: 'en' }, Intl, console
};
vm.createContext(context);
vm.runInContext(html.slice(start, end) + '\n;globalThis.__t = translateUiText;', context);
const t = context.__t;

assert.equal(t('Lokal Mikro Geçiş Uyarısı', 'en'), 'Local micro-passage warning');
assert.equal(t('Lokal Mikro Geçiş Uyarısı', 'de'), 'Warnung vor lokalem kurzem Durchzug');

// Actual failure mode from Uzungöl: a base sky state plus a dynamically appended suffix.
const enComposite = t('Çok Bulutlu (Lokal Mikro Geçiş Uyarısı)', 'en');
const deComposite = t('Çok Bulutlu (Lokal Mikro Geçiş Uyarısı)', 'de');
assert.match(enComposite, /Local micro-passage warning/);
assert.match(deComposite, /Warnung vor lokalem kurzem Durchzug/);
assert.doesNotMatch(enComposite, /Lokal|Geçiş|Uyarısı|[ıİşŞğĞçÇ]/u);
assert.doesNotMatch(deComposite, /Lokal Mikro|Geçiş|Uyarısı|[ıİşŞğĞçÇ]/u);

// v10.7.41 also localizes the suffix immediately before the final whole-string pass.
const enTwoStage = t(`Çok Bulutlu (${t('Lokal Mikro Geçiş Uyarısı', 'en')})`, 'en');
const deTwoStage = t(`Çok Bulutlu (${t('Lokal Mikro Geçiş Uyarısı', 'de')})`, 'de');
assert.match(enTwoStage, /Local micro-passage warning/);
assert.match(deTwoStage, /Warnung vor lokalem kurzem Durchzug/);
assert.doesNotMatch(enTwoStage, /[ıİşŞğĞçÇ]/u);
assert.doesNotMatch(deTwoStage, /[ıİşŞğĞçÇ]/u);

console.log('v10.7.41 dynamic hero i18n micro-passage guard: PASS');
