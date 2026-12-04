/* v10.7.71 — A–F hero fixtures. Gerçek hava koşulundan bağımsızdır: sayfa
 * yalnız çalışma ortamını sağlar; hero girdileri tarayıcı belleğinde sabitlenir. */
const { startBrowser, startServer } = require('./live-20-locations-comprehensive.cjs');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let pass = 0;
const fail = [];
function check(name, condition, detail = '') {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ''}`);
}

const drySatellite = {
  kaynak:'h40b', tur:'satellite', durum:'DRY', mmSaat:0, kalite:50, yasDakika:2,
  kapsam:'in_coverage', dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[]},
  uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:false,islakNoktaSayisi:0,cevreIslakOrani:0}
};
const nearbySatellite = {
  kaynak:'h40b', tur:'satellite', durum:'NEARBY_WET', mmSaat:0, kalite:45, yasDakika:2,
  kapsam:'in_coverage', dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[]},
  uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:false,islakNoktaSayisi:1,cevreIslakOrani:0.11,komsulukKm:25}
};
const caldiranSatellite = {
  kaynak:'h40b', tur:'satellite', durum:'NEARBY_WET', mmSaat:0, kalite:44, yasDakika:27,
  kapsam:'in_coverage', dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[]},
  uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:false,merkezMmSaat:0,
    islakNoktaSayisi:3,cevreIslakOrani:3/9,medyanMmSaat:0,azamiMmSaat:0.8,komsulukKm:25}
};
const wetSatellite = {
  kaynak:'h40b', tur:'satellite', durum:'WET', mmSaat:1.2, kalite:50, yasDakika:2,
  kapsam:'in_coverage', dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[]},
  uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:true,islakNoktaSayisi:7,cevreIslakOrani:0.78,komsulukKm:25}
};
const weakSpatialWetSatellite = {
  ...wetSatellite, mmSaat:0.1, kalite:43,
  uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:true,islakNoktaSayisi:2,cevreIslakOrani:0.22,komsulukKm:25}
};
const viennaSatellite = {
  kaynak:'h40b', tur:'satellite', durum:'WET', mmSaat:5.4, kalite:40, yasDakika:28,
  kapsam:'in_coverage', dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[]},
  uzamsal:{ornekSayisi:9,merkezGecerli:true,merkezIslak:true,merkezMmSaat:5.4,
    islakNoktaSayisi:9,cevreIslakOrani:1,medyanMmSaat:5.4,azamiMmSaat:5.4,komsulukKm:25}
};
const radar = {
  status:'ok', radarAgeMin:3,
  analysis:{centerEcho:true,nearEcho:false,regionalEcho:false,maxDbz:37,centerMedianDbz:37,nearMaxDbz:37,intensity:'moderate',computable:true,directions:{}}
};

async function main() {
  const server = await startServer('/srv/rosesun-weather');
  const url = `http://127.0.0.1:${server.address().port}/`;
  const t = await startBrowser(url);
  try {
    await t.evalp("localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'");
    // Bu kapı meteoroloji sağlayıcısını değil hero kararını ölçer. Önceki
    // sürüm getWeather() çağırıp Open-Meteo günlük kotası dolduğunda base
    // snapshot=null ile çöküyordu. Yerel deterministik model dilimi kullanmak
    // hem gereksiz dört isteği kaldırır hem 429'u ürün regresyonu sanmaz.
    await t.evalp(`(() => {
      const start = new Date();
      start.setMinutes(0, 0, 0);
      const times = Array.from({length:12}, (_, i) => new Date(start.getTime() + (i - 3) * 3600000).toISOString());
      const zeros = times.map(() => 0);
      const pressures = times.map(() => 1012);
      const daylight = times.map(() => 1);
      const day = times[3].slice(0, 10);
      const data = {
        latitude:40.3522, longitude:27.9767, timezone:'Europe/Istanbul',
        current:{pressure_msl:1012, surface_pressure:1012},
        hourly:{time:times, precipitation:zeros, precipitation_probability:zeros,
          pressure_msl:pressures, surface_pressure:pressures, is_day:daylight},
        daily:{time:[day], sunrise:[day+'T06:30:00'], sunset:[day+'T19:30:00']}
      };
      window.__ghHeroFixtureBase = {
        time:times[3], idx:3, data,
        condition:{text:'Kapalı / Çok Bulutlu',icon:'bi-clouds',rainy:false,skyOverride:true,cloudReality:90},
        precipitation:0, precipProb:0, weatherCode:3,
        temp:20, feels:20, wind:5, windDir:0, gust:8, humidity:60, uv:1,
        cloudCover:90, cloudLow:70, cloudMid:20, cloudHigh:30
      };
      return true;
    })()`);

    const render = async ({ observation, rv = null, lightning = false, precipitation = 0.3, wttr = null }) =>
      t.evalp(`(()=>{
        const snap=lastWeatherRenderSnapshot;
        const base=snap?.cache?.activeCurrent||snap?.cache?.best||window.__ghHeroFixtureBase;
        const fixture={...base,
          precipitation:${precipitation}, precipProb:40, weatherCode:3,
          condition:{...base.condition,text:'Kapalı / Çok Bulutlu',icon:'bi-clouds',rainy:false,skyOverride:true}
        };
        const injectedObservation={...${JSON.stringify(observation)}};
        if (Number.isFinite(Number(injectedObservation.yasDakika))) {
          injectedObservation.damga=new Date(Date.now()-Number(injectedObservation.yasDakika)*60000).toISOString();
        }
        lastWeatherPos={...lastWeatherPos,
          precipObservation:injectedObservation,
          lightningObservation:${lightning ? "{valid:true,ageMinutes:1}" : "null"}
        };
        renderCurrent(fixture,'Fixture',{}, ${JSON.stringify(wttr || {type:'none',precip:0,desc:'',health:null})}, ${JSON.stringify(rv)});
        // Normal akışta gözlem fetch'i bu bağlayıcıyı çağırır. Fixture doğrudan
        // lastWeatherPos yazdığı için aynı sunum adımını açıkça tetikliyoruz.
        heroObservationBadge(lastWeatherPos.precipObservation);
        const text=id=>(document.getElementById(id)?.textContent||'').replace(/\\s+/g,' ').trim();
        /* v10.7.75: ikon da AYNI eval icinde yakalanir.
         * Onceden ikon ayri bir CDP turunda okunuyordu; render ile okuma
         * arasinda arka plan yeniden cizimi ikonu degistirebiliyor ve test
         * ARALIKLI kirmizi veriyordu (hero metni dogru, ikon bayat).
         * Anlik goruntu ATOMIK olmali: ayni anda ayni render'dan. */
        const icon=(document.getElementById('currentIcon')?.innerHTML||'').trim();
        return {hero:text('conditionText'),semantic:text('conditionSemanticNote'),badge:text('heroObservationNote'),metric:text('precipObservationNote'),icon};
      })()`);

    const rain = /rain|precip|shower|yağmur|yağış|sağanak|niederschlag|regen|schauer/i;
    const thunder = /thunder|lightning|gök gürült|şimşek|gewitter|blitz/i;
    const nearby = /nearby|yakın çevre|umgebung/i;

    // A — radar WET + satellite DRY.
    let result = await render({ observation: drySatellite, rv: radar });
    check('A radar WET + satellite DRY hero yağışlı kalır', rain.test(result.hero), JSON.stringify(result));
    check('E radar WET, lightning yokken thunder hero üretmez', !thunder.test(result.hero), JSON.stringify(result));

    // B — radar WET + satellite NEARBY_WET.
    result = await render({ observation: nearbySatellite, rv: radar });
    check('B radar WET + satellite NEARBY_WET hero yağışlı kalır', rain.test(result.hero), JSON.stringify(result));
    check('B nearby satellite radar kanıtını bulut hero ile ezmez', !/overcast|cloudy|kapalı|bulutlu|bewölkt/i.test(result.hero), JSON.stringify(result));

    // C — radar coverage yok + satellite DRY.
    result = await render({ observation: drySatellite, rv: null });
    check('C satellite DRY tek başına yağış hero üretmez', !rain.test(result.hero), JSON.stringify(result));
    check('C satellite DRY thunder üretmez', !thunder.test(result.hero), JSON.stringify(result));

    // D / Doğruyol — satellite NEARBY_WET + model izi.
    result = await render({ observation: nearbySatellite, rv: null, precipitation: 0.3 });
    check('Doğruyol fixture yakın çevre yağışını hero’da görünür kılar', nearby.test(result.hero) && rain.test(result.hero), JSON.stringify(result));
    check('Doğruyol fixture konumda kesin yağış/thunder iddiası üretmez', !thunder.test(result.hero), JSON.stringify(result));
    check('Doğruyol fixture yağmur ikonu yerine uyarı ikon sözleşmesini kullanır',
      result.icon.includes('bi-exclamation-triangle'),
      JSON.stringify(result));

    // Gerçek wttr Türkçe metni de konumda thunder'a yükselmemeli.
    result = await t.evalp(`(()=>{
      const snap=lastWeatherRenderSnapshot;
      const base=snap?.cache?.activeCurrent||snap?.cache?.best||window.__ghHeroFixtureBase;
      const fixture={...base,precipitation:0.3,precipProb:30,weatherCode:3,
        condition:{...base.condition,text:'Kapalı / Çok Bulutlu',icon:'bi-clouds',rainy:false,skyOverride:true}};
      lastWeatherPos={...lastWeatherPos,precipObservation:${JSON.stringify(nearbySatellite)},lightningObservation:null};
      renderCurrent(fixture,'Doğruyol',{},
        {type:'trace',precip:0.1,desc:'Yakınlarda gökgürültülü fırtına',health:{decisionEnabled:true}},null);
      const text=id=>(document.getElementById(id)?.textContent||'').replace(/\\s+/g,' ').trim();
      return {hero:text('conditionText'),semantic:text('conditionSemanticNote')};
    })()`);
    check('Türkçe nearby thunder konumda thunder hero üretmez', !thunder.test(result.hero), JSON.stringify(result));
    check('Türkçe nearby thunder yakın çevre niteliğini korur', nearby.test(result.hero), JSON.stringify(result));

    // P2 gerçek WTTR şekli: çeviri "Bölgesel yağış ifadesi" diyerek nearby
    // sözcüğünü kaybetse de rawDesc uzamsal niteliği taşır. Model izi ve
    // ölçülebilir miktar olmadan yalnız precipitation-nearby bağlamı hero'yu
    // yakın çevre sınıfında görünür kılmalıdır; thunder üretmemelidir.
    result = await render({
      observation: nearbySatellite,
      rv: null,
      precipitation: 0,
      wttr: {
        type:'none', precip:0, desc:'Bölgesel yağış ifadesi',
        rawDesc:'Patchy rain nearby', health:{decisionEnabled:true}
      }
    });
    check('P2 wttr purged iken model izi yoksa kuru hero korunur',
      !rain.test(result.hero), JSON.stringify(result));
    check('P2 patchy-rain-nearby thunder hero üretmez', !thunder.test(result.hero), JSON.stringify(result));

    // Çaldıran saha fixture'ı — H40B merkezde doğrudan WET değil, WTTR ise
    // kaldırıldı. Hero konumda doğrudan yağmur/thunder iddiasına yükselmemeli;
    // badge 3/9 ve H40B kaynağını dürüstçe korumalı.
    result = await render({
      observation: caldiranSatellite,
      rv: null,
      precipitation: 0,
      wttr: {
        type:'confirmed', precip:0.8, desc:'Bölgesel yağış ifadesi',
        rawDesc:'Patchy rain nearby', health:{decisionEnabled:true}
      }
    });
    check('Çaldıran fixture wttr purged iken model izi yoksa kuru hero korunur',
      !rain.test(result.hero), JSON.stringify(result));
    check('Çaldıran fixture direct/thunder hero üretmez',
      !thunder.test(result.hero) && !/şu an yağmur|raining at|rain at the location|konumda yağıyor/i.test(result.hero),
      JSON.stringify(result));
    check('Çaldıran fixture badge H40B 3/9 ve 27 dk izini korur',
      /H40B/i.test(result.badge) && /3\/9/.test(result.badge) && /27/.test(result.badge),
      JSON.stringify(result));

    // D — satellite WET + no radar, B sınıfıyla temkinli yağış hero.
    result = await render({ observation: wetSatellite, rv: null, precipitation: 0 });
    check('D destekli satellite WET yağış hero üretebilir', rain.test(result.hero), JSON.stringify(result));
    check('D satellite WET thunder/heavy iddiası üretmez', !thunder.test(result.hero) && !/heavy|kuvvetli|stark/i.test(result.hero), JSON.stringify(result));

    // Ulubey sınıfı — merkez B-WET + model izi, komşuluk zayıf olsa da
    // temkinli mikro-geçiş hero'su üretir; şiddet yükselmez.
    result = await render({ observation: weakSpatialWetSatellite, rv: null, precipitation: 0.62 });
    check('Ulubey fixture B-WET + model izi hero’da görünür', rain.test(result.hero), JSON.stringify(result));
    check('Ulubey fixture zayıf komşulukta thunder/heavy üretmez',
      !thunder.test(result.hero) && !/heavy|kuvvetli|stark/i.test(result.hero), JSON.stringify(result));

    // Viyana baseline — Claude severity araştırması ÖNCESİ mevcut davranış.
    // Motor Q40/9-of-9/5.4 mm/sa ölçümünü moderate olarak çözer; sunum katmanı
    // B-seviye olduğu için hero'yu kategorik olarak lokal-hafif sınıfında tutar.
    result = await render({ observation: viennaSatellite, rv: null, precipitation: 0 });
    check('Viyana baseline B-WET hero’da lokal/mikro yağışı görünür kılar',
      /local|lokal|micro|mikro/i.test(result.hero) && rain.test(result.hero), JSON.stringify(result));
    check('Viyana baseline H40B 5.4 kanıtını badge’de korur',
      /H40B/i.test(result.badge) && /5[.,]4/.test(result.badge), JSON.stringify(result));
    check('Viyana baseline B-level şiddeti moderate/heavy hero’ya yükseltmez',
      !/moderate|heavy|kuvvetli|orta şiddet|stark/i.test(result.hero), JSON.stringify(result));

    // F — radar WET + geçerli lightning observation.
    result = await render({ observation: drySatellite, rv: radar, lightning: true });
    check('F radar WET + geçerli lightning thunder hero üretebilir', thunder.test(result.hero) && rain.test(result.hero), JSON.stringify(result));

    check('Fixture turunda yakalanmamış sayfa hatası yok', t.pageErrors.length === 0, t.pageErrors.join('\n'));
  } finally {
    await t.close();
    await new Promise(resolve => server.close(resolve));
  }

  if (fail.length) {
    console.error(`hero evidence hierarchy v10.7.71: FAIL (${pass} pass / ${fail.length} fail)`);
    for (const item of fail) console.error(` - ${item}`);
    process.exit(1);
  }
  console.log(`hero evidence hierarchy v10.7.71: PASS (${pass} assertions)`);
}

main().catch(error => { console.error(error); process.exit(1); });
