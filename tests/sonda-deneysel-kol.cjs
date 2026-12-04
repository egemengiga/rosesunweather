/*
 * Teşhis sondası: YAYIMLANMIŞ test ortamında deneysel gözlem kolunun uçtan
 * uca çalıştığını kanıtlar. Kapı DEĞİLDİR; rapor üretir.
 *
 * Neden fixture ile: Open-Meteo günlük IP kotası dolu (HTTP 429). Kota
 * dolduğunda getWeather() tamamlanamıyor, dolayısıyla gözlem katmanı hiç
 * tetiklenmiyor ve harita kapısı ölçüm yapamıyor. Fixture aynı deterministik
 * yanıtları tarayıcı içinde üretir; ÜRETİM KODUNA hiçbir test dalı
 * eklenmemiştir, yalnız ağ katmanı değiştirilir.
 *
 * Çalıştırma: node tests/sonda-deneysel-kol.cjs
 */

const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const { fetchYamasi } = require('./lib/sahte-openmeteo.cjs');

const TEST = 'https://test.rosesunweather.com/';

const GOZLEMLER = [
  ['H40B hafif yagis  Q43  7dk',
   { kaynak: 'h40b', tur: 'uydu', durum: 'wet', mmSaat: 1.8, kalite: 43,
     yasDakika: 7, kapsam: 'in_coverage', taze: true, guvenCarpani: 0.6 }],
  ['H40B kuvvetli     Q95  2dk',
   { kaynak: 'h40b', tur: 'uydu', durum: 'wet', mmSaat: 9.0, kalite: 95,
     yasDakika: 2, kapsam: 'in_coverage', taze: true, guvenCarpani: 1 }],
  ['H40B kuru         Q88  4dk',
   { kaynak: 'h40b', tur: 'uydu', durum: 'dry', mmSaat: 0, kalite: 88,
     yasDakika: 4, kapsam: 'in_coverage', taze: true, guvenCarpani: 1 }],
  ['H40B erisilemez',
   { kaynak: 'h40b', durum: 'unavailable', neden: 'HTTP 503' }],
  ['H40B bayat        90dk',
   { kaynak: 'h40b', durum: 'wet', mmSaat: 5, kalite: 70, yasDakika: 90, kapsam: 'in_coverage' }]
];

async function tur(dil) {
  const s = await surucuBaslat({
    hedef: TEST,
    dil,
    oncedenEnjekte: fetchYamasi('kuru')   // KURU uretim: gozlemin etkisi net gorunur
  });
  try {
    await new Promise(r => setTimeout(r, 6000));

    // canli-surucu dili rerender:false ile uyguluyor; DOM eski dilde kaliyor.
    // Panelin GERCEK dilini olcmek icin yeniden cizdirmek ZORUNLU.
    await s.ev(`applyLanguage(${JSON.stringify(dil)}, { persist: false, rerender: true }); 1`);
    await new Promise(r => setTimeout(r, 1500));
    console.log('aktif dil       :', await s.ev(`activeLanguage`));

    console.log('build damgasi   :', await s.ev(`(document.querySelector('meta[name="gh-build"]')||{}).content || "YOK"`));
    console.log('deneysel bayrak :', await s.ev(`precipObservationExperimentalEnabled()`));
    console.log('adaptor yuklu   :', await s.ev(`!!(window.RealityPrecip && window.RealityPrecip.adaptor)`));
    console.log('fixture kurulu  :', await s.ev(`(window.__sahteOpenMeteo && window.__sahteOpenMeteo.senaryo) || 'YOK'`));

    await s.ev(`(()=>{try{getWeather(40.35,27.97,"Bandırma");}catch(e){return String(e);} return 'ok';})()`);
    await new Promise(r => setTimeout(r, 9000));
    await s.ev(`(()=>{ if(document.getElementById('curiousContent').classList.contains('hidden')) toggleCurious(); return 1; })()`);
    await new Promise(r => setTimeout(r, 2500));

    const hero = await s.ev(`(document.getElementById('conditionText')||{}).textContent||''`);
    console.log('\nbaseline hero   :', JSON.stringify(String(hero).trim()));

    console.log('\n%-30s %8s %10s %8s %9s'.replace(/%(-?\d+)s/g, (m, w) => '%s'), '');
    console.log('GOZLEM                          BASELINE  DENEYSEL   DELTA   AGIRLIK  DURUM');
    console.log('-'.repeat(84));

    for (const [ad, gozlem] of GOZLEMLER) {
      // ONEMLI: enjeksiyon lastWeatherPos'a DEGIL snapshot cache'ine yapilir.
      // renderWeatherUI(cache) icinde lastWeatherPos cache'ten yeniden kuruluyor;
      // lastWeatherPos'a yazmak render sirasinda uzerine yazilir. Uretimdeki
      // refreshPrecipObservationShadow da tam olarak cache'i guncelliyor.
      await s.ev(`(() => {
        const g = ${JSON.stringify(gozlem)};
        lastWeatherRenderSnapshot.cache = Object.assign({}, lastWeatherRenderSnapshot.cache, { precipObservation: g });
        renderWeatherUI(lastWeatherRenderSnapshot.cache, lastWeatherRenderSnapshot.name, lastWeatherRenderSnapshot.locationMeta);
        renderPrecipObservationPanel(g, 40.35, 27.97);
        return 1;
      })()`);
      await new Promise(r => setTimeout(r, 1800));

      const d = await s.ev(`lastExperimentalDecision ? JSON.stringify({
        b: lastExperimentalDecision.baselinePct,
        e: lastExperimentalDecision.experimentalPct,
        d: lastExperimentalDecision.delta,
        w: lastExperimentalDecision.contribution.weight,
        st: lastExperimentalDecision.adapter.status,
        ub: lastExperimentalDecision.baselineUmbrella,
        ue: lastExperimentalDecision.experimentalUmbrella
      }) : "null"`);
      const o = d === 'null' ? null : JSON.parse(d);
      if (!o) { console.log(ad.padEnd(30) + '  (deneysel karar uretilmedi)'); continue; }
      console.log(
        ad.padEnd(30) +
        `%${String(o.b).padStart(3)}` +
        `    %${String(o.e).padStart(3)}` +
        `  ${(o.d > 0 ? '+' : '') + o.d}`.padStart(8) +
        `  ${(o.w * 100).toFixed(1)}%`.padStart(9) +
        `  ${o.st}` +
        (o.ub !== o.ue ? `  <- SEMSIYE KARARI DEGISTI` : '')
      );
    }

    const blok = await s.ev(`(() => {
      const el = document.querySelector('#precipObservationContent .border-fuchsia-800\\\\/60');
      return el ? el.innerText.replace(/\\\\n+/g, ' | ').slice(0, 400) : 'BLOK YOK';
    })()`);
    console.log('\n--- TEST panelindeki karsilastirma blogu ---\n' + blok);

    const dbz = await s.ev(`(() => {
      const t = (document.getElementById('precipObservationContent')||{}).innerText || '';
      // DIKKAT: "radar veya dBZ olcumu DEGILDIR" cumlesi DOGRUDUR ve kalmali.
      // Aranan sey bir IDDIA: sayiya bagli dBZ degeri veya radar yansimasi.
      return /\\d+\\s*dbz|dbz\\s*[:=]\\s*\\d|radar (yansıma|echo|trend)/i.test(t);
    })()`);
    console.log('\npanelde dBZ/radar iddiasi (OLMAMALI):', dbz);

    const h = s.sayfaHatalari;
    console.log('sayfa hatalari:', h.length ? h.slice(0, 6) : 'yok');
    // TR'ye ozgu harf sizintisi EN/DE'de OLMAMALI (o/u Almanca'da normaldir).
    if (dil !== 'tr') {
      const sizinti = await s.ev(`(() => {
        const el = document.querySelector('#precipObservationContent .border-fuchsia-800\\\\/60');
        if (!el) return 'BLOK YOK';
        const m = (el.innerText || '').match(/[^\\\\s]*[çğışÇĞİŞ][^\\\\s]*/g);
        return m ? m.slice(0, 6).join(' | ') : 'YOK';
      })()`);
      console.log(`${dil.toUpperCase()} Turkce harf sizintisi:`, sizinti);
    }
  } finally {
    await s.kapat();
  }
}

(async () => {
  for (const dil of ['tr', 'en', 'de']) {
    console.log('\n' + '='.repeat(84));
    console.log('DIL: ' + dil.toUpperCase());
    console.log('='.repeat(84));
    await tur(dil);
  }
})();
