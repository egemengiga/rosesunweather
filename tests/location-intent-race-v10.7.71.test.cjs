/*
 * MOBILE LOCATION / MANUAL SEARCH RACE — v10.7.71
 *
 * Gerçek tarayıcı DOM/input olayları ve kontrollü geciktirilmiş callback'lerle
 * "en son açık kullanıcı niyeti kazanır" sözleşmesini sınar. Ağ veya gerçek
 * GPS kullanmaz; geolocation, reverse-geocode ve arama yanıtlarının tamamı
 * tarayıcı belleğinde deterministik olarak tutulup istenen sırada çözülür.
 */
const path = require('node:path');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const bekle = ms => new Promise(resolve => setTimeout(resolve, ms));
let pass = 0;
const fail = [];
function check(name, condition, detail = '') {
  if (condition) { pass += 1; console.log(`  ✓ ${name}`); return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ''}`);
  console.log(`  ✗ ${name}${detail ? ` | ${detail}` : ''}`);
}

async function main() {
  const s = await surucuBaslat({ hedef: 'yerel', kok: path.resolve(__dirname, '..') });
  try {
    const reset = async () => s.ev(`(() => {
      window.__ghRace = { geo: [], reverse: [], weather: [], statuses: [] };
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition(ok, error) { window.__ghRace.geo.push({ ok, error }); }
        }
      });
      reverseGeocodeDetailed = (lat, lon) => new Promise(resolve => {
        window.__ghRace.reverse.push({ lat, lon, resolve });
      });
      getWeather = async (lat, lon, name, meta = {}) => {
        window.__ghRace.weather.push({ lat: Number(lat), lon: Number(lon), name, meta });
        const heading = document.getElementById('locationName');
        if (heading) heading.textContent = name;
        return true;
      };
      showStatus = (message, type) => window.__ghRace.statuses.push({ message, type });
      hideStatus = () => undefined;
      checkGeolocationPermission = async () => 'granted';
      const input = document.getElementById('searchInput');
      input.value = '';
      input.dataset.selectedLocation = '0';
      document.getElementById('searchResults').innerHTML = '';
      document.getElementById('searchResults').classList.add('hidden');
      document.getElementById('locationName').textContent = 'Başlangıç';
      localStorage.setItem('auto_gps_enabled', 'false');
      updateLocationBtnUI();
      return true;
    })()`);

    const inputManual = value => s.ev(`(() => {
      const input = document.getElementById('searchInput');
      input.focus();
      input.value = ${JSON.stringify(value)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return { value: input.value, focused: document.activeElement === input };
    })()`);

    const geoSuccess = (index, lat, lon, accuracy = 20) => s.ev(`(() => {
      const item = window.__ghRace.geo[${index}];
      if (!item) return false;
      item.ok({ coords: { latitude:${lat}, longitude:${lon}, accuracy:${accuracy} } });
      return true;
    })()`);
    const geoError = (index, code = 3) => s.ev(`(() => {
      const item = window.__ghRace.geo[${index}];
      if (!item) return false;
      item.error({ code:${code} });
      return true;
    })()`);
    const reverseResolve = (index, label) => s.ev(`(() => {
      const item = window.__ghRace.reverse[${index}];
      if (!item) return false;
      item.resolve({ label:${JSON.stringify(label)}, providerName:'fixture',
        sourceText:'GPS / tarayıcı konumu' });
      return true;
    })()`);
    const state = () => s.ev(`(() => ({
      input: document.getElementById('searchInput').value,
      selected: document.getElementById('searchInput').dataset.selectedLocation,
      heading: document.getElementById('locationName').textContent,
      weather: window.__ghRace.weather.map(x => x.name),
      reverseCount: window.__ghRace.reverse.length,
      statusCount: window.__ghRace.statuses.length,
      autoGps: localStorage.getItem('auto_gps_enabled')
    }))()`);

    console.log('\n1) GEO -> MANUAL -> late GPS');
    await reset();
    await s.ev(`useMyLocation(); true`);
    const mobile = await inputManual('Erdek');
    await geoSuccess(0, 40.3996, 27.7935);
    await bekle(30);
    await reverseResolve(0, 'Örnekli, Bandırma, Balıkesir');
    await bekle(30);
    let got = await state();
    check('mobil input focus + input olayı gerçekten oluştu', mobile.focused && mobile.value === 'Erdek', JSON.stringify(mobile));
    check('late GPS textbox Erdek metnini ezemez', got.input === 'Erdek', JSON.stringify(got));
    check('late GPS weather/selected location başlatamaz', got.weather.length === 0 && got.heading === 'Başlangıç', JSON.stringify(got));

    console.log('\n2) GEO -> reverse pending -> MANUAL');
    await reset();
    await s.ev(`useMyLocation(); true`);
    await geoSuccess(0, 40.3996, 27.7935);
    await bekle(20);
    await inputManual('Erdek');
    await reverseResolve(0, 'Örnekli, Bandırma, Balıkesir');
    await bekle(30);
    got = await state();
    check('stale reverse-geocode manuel metni korur', got.input === 'Erdek', JSON.stringify(got));
    check('stale reverse-geocode weather başlatmaz', got.weather.length === 0, JSON.stringify(got));

    console.log('\n3) MANUAL -> explicit GEO');
    await reset();
    await inputManual('Erdek');
    await s.ev(`useMyLocation(); true`);
    await geoSuccess(0, 40.3996, 27.7935);
    await bekle(20);
    await reverseResolve(0, 'Örnekli, Bandırma, Balıkesir');
    await bekle(30);
    got = await state();
    check('son açık niyet GEO ise GPS textbox yazabilir', got.input === 'Örnekli, Bandırma, Balıkesir', JSON.stringify(got));
    check('son açık niyet GEO ise GPS weather başlatabilir', got.weather.length === 1 && got.weather[0].startsWith('Örnekli'), JSON.stringify(got));

    console.log('\n4) GEO A -> GEO B out-of-order');
    await reset();
    await s.ev(`useMyLocation(); useMyLocation(); true`);
    await geoSuccess(1, 41.0082, 28.9784);
    await bekle(20);
    await reverseResolve(0, 'İstanbul');
    await bekle(20);
    await geoSuccess(0, 40.3996, 27.7935);
    await bekle(20);
    await reverseResolve(1, 'Örnekli, Bandırma, Balıkesir');
    await bekle(30);
    got = await state();
    check('yeni GEO B korunur, eski GEO A uygulanmaz',
      got.input === 'İstanbul' && got.weather.length === 1 && got.weather[0] === 'İstanbul', JSON.stringify(got));

    console.log('\n5) MANUAL A -> MANUAL B search response out-of-order');
    await reset();
    await s.ev(`(() => {
      window.__ghRace.search = [];
      /* v10.7.96: saglayicilar artik { sonuclar, durum } donduruyor. Taklitler
       * de GERCEK sozlesmeyi tasimali; aksi halde uretim kodu bu turu "hata"
       * sayar ve testin olcmek istedigi YARIS hic olusmaz. resolve cagrilari
       * dizi vermeye devam eder, sarmalama burada yapilir. */
      searchOpenMeteoLocations = query => new Promise(resolve =>
        window.__ghRace.search.push({ query, resolve: (liste) => resolve({ sonuclar: liste, durum: 'ok' }) }));
      searchNominatimLocations = async () => ({ sonuclar: [], durum: 'ok' });
      return true;
    })()`);
    await inputManual('Erdek');
    await s.ev(`window.__ghRace.searchPromiseA = searchLocation(); true`);
    await inputManual('Kadıköy');
    await s.ev(`window.__ghRace.searchPromiseB = searchLocation(); true`);
    await s.ev(`window.__ghRace.search[1].resolve([{
      source:'fixture', name:'Kadıköy', label:'Kadıköy, İstanbul', subtitle:'İstanbul',
      type:'town', category:'place', countryCode:'TR', country:'Türkiye',
      latitude:40.9900, longitude:29.0300, score:100
    }]); true`);
    await bekle(30);
    await s.ev(`window.__ghRace.search[0].resolve([{
      source:'fixture', name:'Erdek', label:'Erdek, Balıkesir', subtitle:'Balıkesir',
      type:'town', category:'place', countryCode:'TR', country:'Türkiye',
      latitude:40.3996, longitude:27.7935, score:100
    }]); true`);
    await bekle(40);
    const searchState = await s.ev(`(() => ({
      input:document.getElementById('searchInput').value,
      rows:[...document.querySelectorAll('#searchResults li')].map(x=>x.textContent.trim())
    }))()`);
    check('geç gelen Erdek sonucu yeni Kadıköy listesini ezemez',
      searchState.input === 'Kadıköy' && searchState.rows.length === 1 && /Kadıköy/.test(searchState.rows[0]),
      JSON.stringify(searchState));

    console.log('\n6) location timeout while typing');
    await reset();
    await s.ev(`useMyLocation(); true`);
    await inputManual('Erdek');
    const statusesBefore = (await state()).statusCount;
    await geoError(0, 3);
    await bekle(30);
    got = await state();
    check('stale timeout manuel textboxı korur', got.input === 'Erdek', JSON.stringify(got));
    check('stale timeout yeni akışa hata/status yazmaz', got.statusCount === statusesBefore, JSON.stringify(got));

    console.log('\n7) GEO -> MANUAL selected weather -> late GPS');
    await reset();
    await s.ev(`useMyLocation(); true`);
    await inputManual('Erdek');
    await s.ev(`setSearchInputSelectedValue('Erdek, Balıkesir');
      getWeather(40.3996,27.7935,'Erdek, Balıkesir',{selectionMode:'manual'}); true`);
    await geoSuccess(0, 40.3522, 27.9767);
    await bekle(20);
    await reverseResolve(0, 'Örnekli, Bandırma, Balıkesir');
    await bekle(30);
    got = await state();
    check('tamamlanmış manuel seçim late GPS ile dönmez',
      got.input === 'Erdek, Balıkesir' && got.heading === 'Erdek, Balıkesir'
        && got.weather.length === 1 && got.weather[0] === 'Erdek, Balıkesir',
      JSON.stringify(got));

    console.log('\n8) location OFF invalidates pending callback');
    await reset();
    await s.ev(`localStorage.setItem('auto_gps_enabled','true'); updateLocationBtnUI(); useMyLocation(); true`);
    await s.ev(`toggleLocationMode()`);
    await geoSuccess(0, 40.3522, 27.9767);
    await bekle(20);
    await reverseResolve(0, 'Örnekli, Bandırma, Balıkesir');
    await bekle(30);
    got = await state();
    check('Konum OFF eski callback state yazamaz',
      got.weather.length === 0 && got.heading === 'Başlangıç' && got.autoGps === 'false', JSON.stringify(got));

    console.log('\n9) MANUAL weather A -> MANUAL weather B ownership');
    await reset();
    const weatherOwnership = await s.ev(`(() => {
      const intentA = beginLocationIntent('manual', { phase:'selection' });
      const requestA = ++latestWeatherRequestId;
      const intentB = beginLocationIntent('manual', { phase:'selection' });
      const requestB = ++latestWeatherRequestId;
      return {
        staleA: isWeatherRequestCurrent(requestA, intentA.generation),
        currentB: isWeatherRequestCurrent(requestB, intentB.generation),
        activeGeneration: locationIntentGeneration,
        generationB: intentB.generation
      };
    })()`);
    check('geç MANUAL A weather yanıtı MANUAL B state yazamaz',
      weatherOwnership.staleA === false && weatherOwnership.currentB === true
        && weatherOwnership.activeGeneration === weatherOwnership.generationB,
      JSON.stringify(weatherOwnership));

    console.log('\n10) stale background reverse retry application');
    await reset();
    const retryState = await s.ev(`(() => {
      lastWeatherRenderSnapshot = {
        cache:{ lat:40.3522, lon:27.9767 },
        name:'Başlangıç',
        locationMeta:{ isDeviceLocation:true, localizedNames:{} }
      };
      selectedWeatherCoordKey = '40.3522_27.9767';
      const oldGeo = beginLocationIntent('geolocation', { phase:'reverse-retry' });
      const input = document.getElementById('searchInput');
      input.value = 'Erdek';
      input.dispatchEvent(new Event('input', { bubbles:true }));
      const applied = applyLocalizedLocationLabel(
        '40.3522_27.9767',
        'Örnekli, Bandırma, Balıkesir',
        'tr',
        'fixture',
        oldGeo
      );
      return { applied, input:input.value, snapshot:lastWeatherRenderSnapshot.name };
    })()`);
    check('stale reverse retry etiketi manuel konumu değiştiremez',
      retryState.applied === false && retryState.input === 'Erdek' && retryState.snapshot === 'Başlangıç',
      JSON.stringify(retryState));

    console.log('\n11) background freshness while manual editing');
    await reset();
    await inputManual('Erdek');
    const freshnessState = await s.ev(`(async () => {
      let precipCalls = 0;
      let satelliteCalls = 0;
      window.RealityPrecip = {
        yagisGercekligiGetir: async () => { precipCalls += 1; return { durum:'DRY' }; }
      };
      fetchCurrentCloudObservation = async () => {
        satelliteCalls += 1;
        return { usableForCloud:true, observedCloud:100 };
      };
      await refreshPrecipObservationShadow(40.3522, 27.9767, { force:true });
      await refreshSelectedSatelliteCloud({ force:true, reason:'fixture' });
      return { precipCalls, satelliteCalls, manualEditing:manualLocationEditingActive() };
    })()`);
    check('manuel yazım sırasında eski konumun arka plan katmanları hero yenileyemez',
      freshnessState.manualEditing === true && freshnessState.precipCalls === 0
        && freshnessState.satelliteCalls === 0,
      JSON.stringify(freshnessState));

    console.log('\n=== SONUÇ ===');
    if (fail.length) {
      console.error(`location intent race: FAIL (${pass} pass / ${fail.length} fail)`);
      for (const item of fail) console.error(` - ${item}`);
      process.exitCode = 1;
      return;
    }
    console.log(`location intent race: PASS (${pass} assertions)`);
  } finally {
    await s.kapat();
  }
}

main().catch(error => {
  console.error('location intent race test crashed:', error.stack || error.message);
  process.exit(1);
});
