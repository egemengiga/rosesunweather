'use strict';

const assert = require('node:assert/strict');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const { yama } = require('./lib/meteo-senaryolar.cjs');

async function main() {
  const driver = await surucuBaslat({
    hedef: process.env.GH_HEDEF || 'yerel',
    oncedenEnjekte: yama('asiriSicakKuru') + `; (() => {
      const fetchFixture = window.fetch;
      window.__missingModels = ["icon_seamless"];
      window.fetch = (input, options) => {
        const url = new URL(typeof input === "string" ? input : input.url, location.href);
        const model = url.searchParams.get("models");
        if (url.hostname === "api.open-meteo.com" && window.__missingModels.includes(model)) {
          return Promise.resolve(new Response("{}", { status: 429 }));
        }
        return fetchFixture(input, options);
      };
    })();`
  });

  try {
    await driver.ev(`localStorage.setItem(GH_YARDIM_ANAHTAR, GH_YARDIM_DAMGASI);
      document.getElementById('ghHelpOverlay')?.classList.remove('gh-acik');
      true`);
    const states = [
      { missing: ['icon_seamless'], remaining: 2 },
      { missing: ['ecmwf_ifs', 'gfs_seamless', 'icon_seamless'], remaining: 0 },
      { missing: [], remaining: 3 }
    ];
    for (const [index, { missing, remaining }] of states.entries()) {
      await driver.ev(`window.__missingModels = ${JSON.stringify(missing)}`);
      const lat = 40.30 + index / 100;
      const result = await driver.konumOlc(lat, 28.02, 'Bandırma');
      assert.ok(Number.isFinite(result.temp), JSON.stringify(result));
      const coverage = await driver.ev(`(() => {
        const el = document.getElementById('coreModelCoverageNote');
        const cache = lastWeatherRenderSnapshot.cache;
        return {
          shown: el ? !el.classList.contains('hidden') : null,
          text: el?.textContent,
          codes: cache.settled.filter(result => result.status === 'rejected').map(result => result.reason?.ghHttpDurum),
          core: cache.successful.filter(result => ['ecmwf', 'gfs', 'icon'].includes(result.source.key)).length,
          lat: cache.lat
        };
      })()`);
      assert.equal(coverage.lat, lat);
      assert.equal(coverage.core, remaining);
      assert.deepEqual(coverage.codes, missing.map(() => 429));
      assert.equal(coverage.shown, remaining < 3);
      assert.equal(coverage.text, remaining < 3
        ? 'Bazı tahmin modellerinin verisi eksik. Mevcut veriler gösteriliyor.' : '');
    }

    const sentences = {
      tr: ['Şu anda yağmur yağıyor.', 'Şu anda hafif kar yağıyor.', 'Şu anda donan yağmur var.'],
      en: ['It is raining now.', 'Light snow is falling.', 'Freezing rain is falling.'],
      de: ['Es regnet gerade.', 'Es schneit leicht.', 'Es fällt gefrierender Regen.'],
      ru: ['Сейчас идёт дождь.', 'Идёт небольшой снег.', 'Идёт ледяной дождь.']
    };
    const cases = ['Yağmur yağıyor', 'Hafif Kar', 'Donan Yağmur'];
    for (const [language, expected] of Object.entries(sentences)) {
      const readings = await driver.ev(`(async () => {
        const language = ${JSON.stringify(language)};
        if (language === 'ru') await ghRuSozluguYukle();
        applyLanguage(language, { persist: false, rerender: false });
        return ${JSON.stringify(cases)}.map(kosulAnahtari => {
          ghSesliSuAnKaydet({
            kosul: localizedWeatherConditionText(kosulAnahtari),
            kosulAnahtari,
            konumAnahtari: selectedWeatherCoordKey
          });
          return window.ghSesliOkuma.parcalar()[0]?.metin || '';
        });
      })()`);
      for (const [i, sentence] of expected.entries()) assert.ok(readings[i]?.startsWith(sentence), JSON.stringify(readings));
    }
    console.log('Core 3 kısmi 429, Best Match yedeği ve iyileşme; 4 dilde 12 sesli okuma vakası PASS');
  } finally {
    await driver.kapat();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
