'use strict';
const assert = require('node:assert/strict');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

async function exerciseTranslationNodes() {
  const results = [];
  const check = (pass, name) => results.push({ name, pass: !!pass });
  const saved = { language: activeLanguage, locale: activeLocale, temperature: activeTemperatureUnit, distance: activeDistanceUnit };
  const originalTranslate = translateUiText;
  let sunnyTranslations = 0;
  const probe = document.createElement('div');
  const sibling = document.createElement('input');
  sibling.placeholder = 'Ara';
  document.body.append(sibling);
  const label = document.createElement('p');
  label.textContent = 'Güneşli';
  const metric = document.createElement('p');
  metric.textContent = '20°C · 16 km/h';
  const input = document.createElement('input');
  input.placeholder = 'Ara';
  const protectedBlock = document.createElement('div');
  protectedBlock.setAttribute('data-gh-ceviri-hazir', '');
  protectedBlock.innerHTML = '<div><p>Güneşli</p><input placeholder="Ara"></div>';
  const script = document.createElement('script');
  script.type = 'application/json';
  script.textContent = 'Güneşli';
  probe.append(label, metric, input, protectedBlock, script);
  document.body.append(probe);
  translateUiText = (...args) => {
    if (args[0] === 'Güneşli') sunnyTranslations++;
    return originalTranslate(...args);
  };
  const setContext = (language, temperature = 'c', distance = 'km') => {
    activeLanguage = language;
    activeLocale = LANGUAGE_LOCALES[language];
    activeTemperatureUnit = temperature;
    activeDistanceUnit = distance;
  };
  try {
    setContext('en');
    translateElementTree(probe);
    check(label.textContent === 'Sunny', 'canonical TR to EN');
    check(input.placeholder === 'Search', 'subtree placeholder translated');
    check(sibling.placeholder === 'Ara', 'subtree scan cannot modify sibling placeholder');
    check(protectedBlock.textContent === 'Güneşli', 'prepared subtree text preserved');
    check(protectedBlock.querySelector('input').placeholder === 'Ara', 'prepared subtree placeholder preserved');
    check(script.textContent === 'Güneşli', 'script text preserved');
    translateElementTree(script);
    check(script.textContent === 'Güneşli', 'script root is skipped');
    const before = sunnyTranslations;
    translateElementTree(probe);
    check(sunnyTranslations === before, 'same context skips repeated text conversion');
    translateElementTree(protectedBlock.firstElementChild);
    check(sunnyTranslations === before, 'prepared descendant root is skipped');
    for (const [language, expected] of [['de', 'Sonnig'], ['tr', 'Güneşli'], ['en', 'Sunny']]) {
      setContext(language);
      translateElementTree(probe);
      check(label.textContent === expected, `source preserved for ${language}`);
    }
    setContext('en', 'f', 'mi');
    translateElementTree(probe);
    check(metric.textContent.includes('68°F') && metric.textContent.includes('9.9 mph'), 'units invalidate text cache');
    setContext('en', 'c', 'km');
    translateElementTree(probe);
    check(metric.textContent === '20°C · 16 km/h', 'units return to canonical values');
    label.firstChild.nodeValue = 'Parçalı Bulutlu';
    translateElementTree(probe);
    check(label.textContent === 'Partly cloudy', 'changed text node replaces old source');
    setContext('tr');
    translateElementTree(probe);
    check(label.textContent === 'Parçalı Bulutlu', 'changed source survives next language');
    setContext('en');
    setLocalizedText(label, 'Güneşli');
    const localizedBefore = sunnyTranslations;
    translateElementTree(probe);
    check(sunnyTranslations === localizedBefore && label.textContent === 'Sunny', 'localized setter shares cache context');
    const dynamic = document.createElement('p');
    dynamic.textContent = 'Güneşli';
    probe.append(dynamic);
    await new Promise(resolve => setTimeout(resolve, 0));
    check(dynamic.textContent === 'Sunny', 'observer translates newly inserted node');
    dynamic.firstChild.nodeValue = 'Parçalı Bulutlu';
    await new Promise(resolve => setTimeout(resolve, 0));
    check(dynamic.textContent === 'Partly cloudy', 'observer translates changed existing node');
    check(protectedBlock.textContent === 'Güneşli', 'observer preserves prepared subtree');
    return results;
  } finally {
    translateUiText = originalTranslate;
    setContext(saved.language, saved.temperature, saved.distance);
    probe.remove();
    sibling.remove();
  }
}

if (require.main === module) (async () => {
  let driver;
  try {
    driver = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr',
      oncedenEnjekte: "window.fetch = async () => new Response('{}', {status:503});" });
    const results = await driver.ev(`(${exerciseTranslationNodes.toString()})()`);
    assert.ok(Array.isArray(results), JSON.stringify(results));
    const failed = results.filter(result => !result.pass);
    if (failed.length) console.log('I18N NODE FAILURES:', JSON.stringify(failed));
    assert.equal(failed.length, 0, 'translation-node behavior regression');
    console.log(`I18N NODE CACHE v10.8.64: PASS (${results.length} real DOM checks)`);
  } finally {
    await driver?.kapat();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { exerciseTranslationNodes };
