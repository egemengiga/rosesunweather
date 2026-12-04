/*
 * v10.8.23 — CANLI DOM DOGRULAMA (yerel sunucu + gercek Chromium).
 *
 * Deterministik testler yesilse bile CLAUDE.md §5.6 gercek DOM turunu zorunlu
 * kilar. Bu betik yeni iki satiri (yildirim + sis) ve hero/saatlik/haftalik
 * kartlarin BOZULMADIGINI olcer.
 *
 * Konum seti kasitli: kullanicinin 18.09.2026'da bildirdigi FIRTINALI noktalar,
 * MTG diski DISINDA kalan noktalar ve sakin kontrol noktalari birlikte.
 * Calistirma: node tests/canli-yildirim-sis-dogrulama.cjs
 */
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const NOKTALAR = [
  // --- Turkiye (10) ---
  ['Sivas',            39.750,  37.020, 'kapsam-ici'],
  ['Ordu/Persembe',    41.070,  37.770, 'kapsam-ici'],
  ['Ankara',           39.930,  32.850, 'kapsam-ici'],
  ['Bandirma',         40.350,  27.970, 'kapsam-ici'],
  ['Istanbul',         41.010,  28.980, 'kapsam-ici'],
  ['Antalya',          36.890,  30.710, 'kapsam-ici'],
  ['Trabzon',          41.000,  39.720, 'kapsam-ici'],
  ['Erzurum',          39.900,  41.270, 'kapsam-ici'],
  ['Izmir',            38.420,  27.140, 'kapsam-ici'],
  ['Hatay/Antakya',    36.200,  36.160, 'kapsam-ici'],
  // --- Dunya (10, farkli kitalar) ---
  ['Moregnano/Fermo',  43.084,  13.657, 'kapsam-ici'],
  ['Montoro/Avellino', 40.833,  14.792, 'kapsam-ici'],
  ['Berlin',           52.520,  13.400, 'kapsam-ici'],
  ['Lizbon',           38.720,  -9.140, 'kapsam-ici'],
  ['Kahire',           30.040,  31.240, 'kapsam-ici'],
  ['Nairobi',          -1.290,  36.820, 'kapsam-ici'],
  ['Reykjavik',        64.150, -21.940, 'kapsam-ici'],
  ['Salt Lake City',   40.761,-111.891, 'kapsam-ici'],
  ['Tokyo',            35.680, 139.690, 'kapsam-disi'],
  ['Sidney',          -33.870, 151.210, 'kapsam-disi']
];

const bekle = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const s = await surucuBaslat({ hedef: 'yerel' });
  const bulgular = [];
  const satirlar = [];
  try {
    console.log('surum:', s.surum, '| url:', s.url);
    for (const [ad, lat, lon, beklenenKapsam] of NOKTALAR) {
      await s.ev(`(async()=>{ await getWeather(${lat},${lon},${JSON.stringify(ad)},{selectionMode:'manual'});
        for(let i=0;i<300 && hasActiveWeatherRequestForCoord(${JSON.stringify(`${lat.toFixed(4)}_${lon.toFixed(4)}`)});i++) await new Promise(r=>setTimeout(r,100));
        return true; })()`);
      // Golge yollar (yildirim + yagis) icin ek pencere.
      await bekle(6000);
      const o = await s.ev(`(()=>{try{
        const g=i=>{const e=document.getElementById(i);return e?e.textContent.trim():null;};
        const gizli=i=>{const e=document.getElementById(i);const q=e&&e.classList.contains('hidden');return e?q:null;};
        const y=lastWeatherPos&&lastWeatherPos.lightningObservation||null;
        const snap=lastWeatherRenderSnapshot&&lastWeatherRenderSnapshot.cache||{};
        return {
          hero:g('conditionText'), temp:g('temp'), nem:g('humidityNow'), uv:g('uvNow'),
          ruzgar:g('wind'), precip:g('precip'), prob:g('precipProb'),
          semsiye:!!g('rainDecision'), cam:!!g('windowCleaningContent'),
          araba:!!g('carWashingContent'), giyim:!!g('clothingContent'),
          saatlik:document.querySelectorAll('#hourlyForecast > div').length,
          gunluk:document.querySelectorAll('#dailyForecast > div').length,
          simsekMetin:g('lightningNotice'), simsekGizli:gizli('lightningNotice'),
          sisMetin:g('fogNotice'), sisGizli:gizli('fogNotice'),
          yValid:y?y.valid:null, yVar:y?y.available:null, ySinif:y?y.sinif:null,
          yYakinKm:y?y.enYakinKm:null, yNeden:y?y.neden:null, yYas:y?y.yasDk:null,
          capeVar:Array.isArray(snap.best&&snap.best.data&&snap.best.data.hourly&&snap.best.data.hourly.cape),
          modulYildirim:typeof window.RealityLightning==='object',
          modulSis:typeof window.RealityFog==='object'
        };}catch(e){return {__hata:String(e&&e.message||e)};}})()`);
      if (o.__hata) { bulgular.push(`${ad}: DOM okunamadi — ${o.__hata}`); continue; }

      // --- Zorunlu alanlar hic bir konumda bos kalamaz (CLAUDE.md §5.6) ---
      const bos = v => v === null || v === '' || v === '--' || String(v).includes('NaN') || String(v).includes('undefined');
      for (const [alan, deger] of [['hero',o.hero],['temp',o.temp],['nem',o.nem],['uv',o.uv],
                                   ['ruzgar',o.ruzgar],['precip',o.precip],['prob',o.prob]]) {
        if (bos(deger)) bulgular.push(`${ad}: ${alan} bos/gecersiz -> ${JSON.stringify(deger)}`);
      }
      if (o.saatlik < 20) bulgular.push(`${ad}: saatlik kart sayisi ${o.saatlik} (<20)`);
      if (o.gunluk < 5) bulgular.push(`${ad}: gunluk kart sayisi ${o.gunluk} (<5)`);
      if (!o.semsiye || !o.cam || !o.araba || !o.giyim) bulgular.push(`${ad}: karar kartlarindan biri bos`);
      if (!o.modulYildirim) bulgular.push(`${ad}: RealityLightning yuklenmedi`);
      if (!o.modulSis) bulgular.push(`${ad}: RealityFog yuklenmedi`);
      if (!o.capeVar) bulgular.push(`${ad}: cape saatlik dizisi gelmedi`);

      // --- Kapsam sozlesmesi ---
      if (beklenenKapsam === 'kapsam-disi') {
        if (o.yVar === true) bulgular.push(`${ad}: MTG diski disinda ama gozlem available:true`);
        if (o.simsekGizli === false) bulgular.push(`${ad}: kapsam disinda simsek satiri gorunur olmamali`);
      }
      // --- Gozlem yokken satir gorunmemeli ---
      if (o.ySinif === 'YOK' && o.simsekGizli === false) {
        bulgular.push(`${ad}: sinif YOK iken simsek satiri gorunur`);
      }
      // --- Gozlem varken satir gorunmeli ---
      if (o.yVar === true && o.ySinif && o.ySinif !== 'YOK' && o.simsekGizli !== false) {
        bulgular.push(`${ad}: sinif ${o.ySinif} iken simsek satiri GIZLI`);
      }

      satirlar.push([ad, o.hero, o.ySinif, o.yValid, o.yYakinKm, o.simsekMetin, o.sisMetin, o.saatlik, o.gunluk]);
      console.log(`  ${ad.padEnd(18)} hero="${String(o.hero).slice(0,32).padEnd(32)}" yildirim=${String(o.ySinif).padEnd(12)} valid=${String(o.yValid).padEnd(5)} ` +
        `yakin=${String(o.yYakinKm).padEnd(6)} simsek="${String(o.simsekMetin||'').slice(0,40)}" sis="${String(o.sisMetin||'').slice(0,34)}" s/g=${o.saatlik}/${o.gunluk}`);
    }
    const hatalar = (s.sayfaHatalari || []).filter(h => !/favicon|manifest/i.test(String(h)));
    if (hatalar.length) bulgular.push(`sayfa hatalari: ${JSON.stringify(hatalar.slice(0, 5))}`);
  } finally {
    await s.kapat();
  }

  console.log('\n=== SONUC ===');
  if (bulgular.length) {
    console.error(`CANLI DOGRULAMA: FAIL (${bulgular.length} bulgu)`);
    for (const b of bulgular) console.error('  ! ' + b);
    process.exit(1);
  }
  console.log(`CANLI DOGRULAMA: PASS (${NOKTALAR.length} konum, tum zorunlu alanlar dolu)`);
})().catch(e => { console.error('COKME:', e && e.stack || e); process.exit(1); });
