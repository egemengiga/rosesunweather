/*
 * Sahte Open-Meteo yanıt üreteci — sağlayıcıdan bağımsız test için.
 *
 * Neden var: Open-Meteo günlük IP kotası dolduğunda canlı veri gerektiren
 * testler çalıştırılamıyor ve "veri yok" durumu sessizce yeşil sayılma riski
 * taşıyor. Bu üreteç, tarayıcı içinde `fetch`'i sararak Open-Meteo
 * yanıtlarını deterministik biçimde taklit eder; diğer sağlayıcılara giden
 * istekler olduğu gibi bırakılır (RainViewer'a zaten hiç istek gitmez).
 *
 * Üretilen veri GERÇEKÇİ olmak zorunda değildir; deterministik ve şema olarak
 * doğru olması yeterlidir. Amaç meteorolojiyi değil, render zincirini beslemek.
 */

// Tarayıcıya enjekte edilecek kod. Argüman: senaryo adı.
function fetchYamasi(senaryo = 'yagisli') {
  return `(() => {
    if (window.__sahteOpenMeteo) return 'zaten kurulu';
    const SENARYO = ${JSON.stringify(senaryo)};

    const pad = n => String(n).padStart(2, '0');
    const simdi = new Date();
    // Saat başına hizala; uygulama en yakın saatlik dilimi seçiyor.
    simdi.setMinutes(0, 0, 0);

    function saatDizisi(adet) {
      const dizi = [];
      for (let i = 0; i < adet; i++) {
        const d = new Date(simdi.getTime() + i * 3600000);
        dizi.push(\`\${d.getFullYear()}-\${pad(d.getMonth() + 1)}-\${pad(d.getDate())}T\${pad(d.getHours())}:00\`);
      }
      return dizi;
    }
    function gunDizisi(adet) {
      const dizi = [];
      for (let i = 0; i < adet; i++) {
        const d = new Date(simdi.getTime() + i * 86400000);
        dizi.push(\`\${d.getFullYear()}-\${pad(d.getMonth() + 1)}-\${pad(d.getDate())}\`);
      }
      return dizi;
    }
    const doldur = (adet, fn) => Array.from({ length: adet }, (_, i) => fn(i));

    const S = 168; // 7 gun x 24 saat
    const G = 7;
    const yagisli = SENARYO === 'yagisli';

    // Model bazli profil: ECMWF 2.4mm/%90, GFS 1.8mm/%85, ICON 2.1mm/%88.
    // Kuru senaryoda hepsi 0 mm ve dusuk ihtimal. Degerler her saat AYNI kalir;
    // boylece "en yakin saatlik dilim" secimi sonucu oynatmaz.
    function modelProfili(url) {
      if (!yagisli) return { mm: 0, olasilik: 5, kod: 1, bulut: 20, nem: 55 };
      if (/models=ecmwf/.test(url)) return { mm: 2.4, olasilik: 90, kod: 61, bulut: 95, nem: 90 };
      if (/models=gfs/.test(url))   return { mm: 1.8, olasilik: 85, kod: 61, bulut: 90, nem: 88 };
      if (/models=icon/.test(url))  return { mm: 2.1, olasilik: 88, kod: 61, bulut: 92, nem: 89 };
      return { mm: 2.1, olasilik: 88, kod: 61, bulut: 92, nem: 89 };
    }

    function saatlikGovde(pr) {
      return {
        time: saatDizisi(S),
        temperature_2m:        doldur(S, i => 18 + (i % 6)),
        apparent_temperature:  doldur(S, i => 19 + (i % 6)),
        precipitation:         doldur(S, () => pr.mm),
        precipitation_probability: doldur(S, () => pr.olasilik),
        relative_humidity_2m:  doldur(S, () => pr.nem),
        dew_point_2m:          doldur(S, () => 12),
        uv_index:              doldur(S, i => ((i % 24 > 8 && i % 24 < 18) ? 4 : 0)),
        uv_index_clear_sky:    doldur(S, i => ((i % 24 > 8 && i % 24 < 18) ? 5 : 0)),
        cloud_cover:           doldur(S, () => pr.bulut),
        cloud_cover_low:       doldur(S, () => Math.round(pr.bulut * 0.85)),
        cloud_cover_mid:       doldur(S, () => Math.round(pr.bulut * 0.65)),
        cloud_cover_high:      doldur(S, () => Math.round(pr.bulut * 0.45)),
        weather_code:          doldur(S, () => pr.kod),
        wind_speed_10m:        doldur(S, () => 12),
        wind_gusts_10m:        doldur(S, () => 20),
        wind_direction_10m:    doldur(S, () => 220),
        pressure_msl:          doldur(S, () => 1012),
        visibility:            doldur(S, () => 20000),
        snowfall:              doldur(S, () => 0),
        snow_depth:            doldur(S, () => 0),
        is_day:                doldur(S, i => ((i % 24 > 6 && i % 24 < 20) ? 1 : 0))
      };
    }
    function gunlukGovde(pr) {
      return {
        time: gunDizisi(G),
        temperature_2m_max: doldur(G, () => 24),
        temperature_2m_min: doldur(G, () => 15),
        precipitation_sum:  doldur(G, () => pr.mm * 8),
        precipitation_probability_max: doldur(G, () => pr.olasilik),
        snowfall_sum:       doldur(G, () => 0),
        weather_code:       doldur(G, () => pr.kod),
        wind_speed_10m_max: doldur(G, () => 18),
        wind_gusts_10m_max: doldur(G, () => 30),
        wind_direction_10m_dominant: doldur(G, () => 220),
        sunrise: gunDizisi(G).map(d => d + 'T06:30'),
        sunset:  gunDizisi(G).map(d => d + 'T19:45')
      };
    }

    function forecastYaniti(url) {
      const bestMi = /models=best_match/.test(url) || !/[?&]models=/.test(url);
      const pr = modelProfili(url);
      const govde = {
        latitude: 40.3, longitude: 28.0, timezone: 'Europe/Istanbul',
        timezone_abbreviation: '+03', utc_offset_seconds: 10800, elevation: 20,
        hourly: saatlikGovde(pr), daily: gunlukGovde(pr)
      };
      if (bestMi) {
        govde.current = {
          time: saatDizisi(1)[0], interval: 900,
          cloud_cover: pr.bulut, cloud_cover_low: Math.round(pr.bulut * 0.85),
          cloud_cover_mid: Math.round(pr.bulut * 0.65), cloud_cover_high: Math.round(pr.bulut * 0.45),
          precipitation: pr.mm, rain: pr.mm, showers: 0, snowfall: 0, weather_code: pr.kod
        };
      }
      // Coklu koordinat istegi (saglayici sagligi) dizi bekler.
      if ((url.match(/latitude=([^&]*)/) || ['', ''])[1].includes(',')) {
        return [govde, govde, govde];
      }
      return govde;
    }

    const orijinal = window.fetch.bind(window);
    window.__sahteOpenMeteo = { senaryo: SENARYO, istekler: [] };

    window.fetch = function (girdi, secenek) {
      const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
      window.__sahteOpenMeteo.istekler.push(url);

      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return Promise.resolve(new Response(JSON.stringify(forecastYaniti(url)),
          { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url.includes('satellite-api.open-meteo.com')) {
        return Promise.resolve(new Response(JSON.stringify({
          hourly: { time: saatDizisi(S),
            direct_normal_irradiance_instant: doldur(S, () => 0),
            shortwave_radiation_instant: doldur(S, () => (yagisli ? 40 : 400)),
            shortwave_radiation_clear_sky_instant: doldur(S, () => 500) }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return Promise.resolve(new Response(JSON.stringify({
          hourly: { time: saatDizisi(S), european_aqi: doldur(S, () => 30), pm10: doldur(S, () => 15),
                    pm2_5: doldur(S, () => 8), ozone: doldur(S, () => 60), nitrogen_dioxide: doldur(S, () => 10),
                    dust: doldur(S, () => 2), alder_pollen: doldur(S, () => 0), birch_pollen: doldur(S, () => 0),
                    grass_pollen: doldur(S, () => 1), mugwort_pollen: doldur(S, () => 0),
                    olive_pollen: doldur(S, () => 0), ragweed_pollen: doldur(S, () => 0) },
          current: { european_aqi: 30, pm10: 15, pm2_5: 8, ozone: 60, nitrogen_dioxide: 10,
                     carbon_monoxide: 120, sulphur_dioxide: 3, dust: 2, alder_pollen: 0, birch_pollen: 0,
                     grass_pollen: 1, mugwort_pollen: 0, olive_pollen: 0, ragweed_pollen: 0 }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url.includes('wttr.in')) {
        return Promise.resolve(new Response(JSON.stringify({
          current_condition: [{
            temp_C: '19', FeelsLikeC: '20', humidity: yagisli ? '90' : '55',
            precipMM: yagisli ? '1.1' : '0.0', pressure: '1012', visibility: '10',
            weatherDesc: [{ value: yagisli ? 'Light rain' : 'Sunny' }],
            observation_time: '12:00 PM'
          }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      // EUMETSAT H40B/H63 ve ECCC: testte GERCEK istek atilmaz. Golge gozlem
      // zaten dogrudan enjekte edildigi icin burada notr yanit yeterlidir.
      if (url.includes('view.eumetsat.int') || url.includes('geo.weather.gc.ca')) {
        return Promise.resolve(new Response(JSON.stringify({
          type: 'FeatureCollection', features: [], timeStamp: new Date().toISOString()
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url.includes('gdacs.org')) {
        return Promise.resolve(new Response(JSON.stringify({ features: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      // AG GUVENLIK KAPISI: fixture disina cikan SAGLAYICI istegi olmamali.
      // (OSM tile gibi zararsiz istekler serbesttir; sayilmaz.)
      if (/rainviewer|open-meteo|wttr\.in|eumetsat|weather\.gc\.ca/i.test(url)) {
        window.__sahteOpenMeteo.fixtureDisi = window.__sahteOpenMeteo.fixtureDisi || [];
        window.__sahteOpenMeteo.fixtureDisi.push(url.slice(0, 120));
      }
      if (/rainviewer/i.test(url)) {
        window.__sahteOpenMeteo.rainviewerIstegi = (window.__sahteOpenMeteo.rainviewerIstegi || 0) + 1;
      }
      // Kalanlar (OSM tile vb.) dokunulmadan gecer.
      return orijinal(girdi, secenek);
    };
    return 'kuruldu';
  })()`;
}

module.exports = { fetchYamasi };
