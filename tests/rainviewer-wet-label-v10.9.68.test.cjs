'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const { sayfaSahteSaat } = require('./lib/uzun-vade-ortak.cjs');
const fixture = require('./fixtures/v10.8.59-sample-site-source-separation.json');

async function main() {
  const ms = Date.parse(fixture.now);
  const frame = Math.floor(ms / 1000) - 120;
  const radar = {
    status: 'WET', supported: true, centerDbz: 20, previousDbz: 20, wetPixels: 9,
    samples: 9, ageMinutes: 2, frame, neighborhoodKm: 2
  };
  const expected = {
    tr: 'Yağmur yağıyor',
    en: 'It is raining',
    de: 'Es regnet',
    ru: 'Идёт дождь'
  };
  const inject = sayfaSahteSaat.toString() +
    `\nsayfaSahteSaat(${ms});window.fetch=async()=>{throw Error('offline test');};`;
  const browser = await surucuBaslat({
    hedef: process.env.GH_HEDEF || 'yerel',
    kok: path.resolve(__dirname, '..'),
    oncedenEnjekte: inject
  });
  const controlCases = ['nearby', 'stale', 'model', 'cold', 'snow', 'freezing', 'sleet'];
  try {
    for (const [language, phrase] of Object.entries(expected)) {
      for (const scenario of language === 'tr' ? ['wet', ...controlCases] : ['wet']) {
        const result = await browser.ev(`(async () => {
          const language = ${JSON.stringify(language)}, scenario = ${JSON.stringify(scenario)};
          if (language === 'ru') await ghRuSozluguYukle();
          activeLocationTimeZone='Europe/Istanbul';
          applyLanguage(language,{persist:false,rerender:false});
          const best = ${JSON.stringify(fixture.best)};
          Object.assign(best, {temp:3.7, humidity:92, precipitation:2.13, modelPrecipProb:98,
            cloudCover:100, cloudLow:100, cloudMid:93, cloudHigh:0, weatherCode:63,
            condition:{icon:'bi-cloud-rain',text:'Kuvvetli Yağmur',rainy:true}});
          const models = ${JSON.stringify(fixture.models)};
          const field = {ecmwf:[71,1.3], gfs:[53,.7], icon:[63,4.2]};
          for (const model of models) {
            const values = field[model.source.key];
            if (values) [model.weatherCode,model.precipitation] = values;
          }
          const radar = ${JSON.stringify(radar)};
          if (scenario === 'nearby') Object.assign(radar,{status:'NEARBY_WET',supported:false,centerDbz:null});
          if (scenario === 'stale') radar.frame -= 30 * 60;
          if (scenario === 'cold') best.temp = 1.6;
          if (scenario === 'snow') Object.assign(best,{temp:0.3,weatherCode:73});
          if (scenario === 'freezing') Object.assign(best,{temp:0.3,weatherCode:66});
          if (scenario === 'sleet') best.weatherCode = 68;
          const observation = scenario === 'model' ? null : !radar.supported ? {rainviewerEvidence:radar} : {
            kaynak:'rainviewer', tur:'radar', durum:'WET', damga:new Date(radar.frame * 1000).toISOString(),
            taze:true, kapsam:true, mmSaat:null, yalnizOlusum:true, neden:'radar_echo',
            dogrudanTeyit:{durum:'DIRECT_WET'},
            uzamsal:{merkezGecerli:true,merkezIslak:true,cevreIslakOrani:1,islakNoktaSayisi:9,ornekSayisi:9},
            rainviewerEvidence:radar
          };
          lastWeatherPos={lat:40.3517,lon:27.9743,precipObservation:observation};
          heroDogrulamaAnahtari=null;heroBulutDogrulamaAnahtari=null;settlementSession=null;currentFogContext=null;heroKuruVetoBaglami=null;
          let spoken;
          window.ghSesliSuAnKaydet = value => { spoken = value; };
          const current = renderCurrent(best,'Bandırma',{},null,null,models);
          return {
            heading:document.getElementById('conditionText').textContent,
            sky:document.getElementById('sky79Result')?.textContent,
            icon:document.querySelector('#currentIcon i').className,
            spoken:spoken?.kosul,
            spokenKey:spoken?.kosulAnahtari,
            measured:current.currentRainPresentation.observedIntensityKnown
          };
        })()`);
        assert.ok(result && !result.__hata, JSON.stringify(result));
        assert.equal(result.sky, result.heading, scenario);
        if (scenario === 'wet') {
          assert.equal(result.spoken, phrase, JSON.stringify(result));
          assert.ok(result.heading.endsWith(phrase), JSON.stringify(result));
          assert.match(result.icon, /\bbi-cloud-rain\b/);
          assert.equal(result.spokenKey, 'Yağmur yağıyor');
          assert.equal(result.measured, false);
        } else {
          assert.notEqual(result.spoken, phrase, JSON.stringify(result));
          if (scenario === 'snow') assert.match(result.icon,/bi-cloud-snow/);
          if (scenario === 'freezing') assert.match(result.icon,/bi-cloud-sleet/);
        }
      }
    }
    console.log('RainViewer WET label DOM: 4 languages and 7 controls PASS');
  } finally {
    await browser.kapat();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
