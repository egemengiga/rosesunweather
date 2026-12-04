'use strict';
/*
 * v10.8.65 — "REZILLIK AVI" REGRESYON KILIDI (gercek Chrome DOM, TR/EN/DE)
 *
 * Canli v10.8.64'te (03.10.2026 04:30 TSI, 24 gercek konum taramasi) ve
 * kontrollu senaryolarda yeniden uretilen kullaniciya donuk sacmaliklar:
 *   R1 Ozet hissedilen -14 °C'de "belirgin serin ... ince ustluk iyi olur"
 *      (Erzurum, Kars, Moskova, Anchorage, Yakutsk canli).
 *   R2 32 °C Ege meltemi / Sidney kuzeyli sicak ruzgar: sort+terlik yaninda
 *      "ruzgar kesen kalin ceket"; ayrica TR "onerilir onerilir".
 *   R3 Kar yagisi ozet cumlesinde "belirgin yagmur bekleniyor".
 *   R4 Ayni kartta "semsiye/yagmurluk al" + "Zayif risk (takip)" (Antalya,
 *      Sidney canli); TR "semsiye/yagmurluk al onerilir" bozuk cumlesi.
 *   R5 Aksam yuksek UV ozet cumlesi (Codex v10.8.64 658047f) EN/DE sozlukte
 *      yoktu; Ingilizce/Almanca ozette Turkce sizinti. Aksam gozlugu yasagi
 *      korunur; UV 3+ kremi maintainer 23.09.2026 WHO kararidir, kaldirilmaz.
 *   R6 Haftalik ozet desteksiz iz toplamindan "Bugun yerel saganak riski"
 *      (Marmarakoy, Istanbul canli; kart "Semsiye gerekmez" derken).
 *   R7 Ozet UV 7 sabahina "alcak gunesin kamasmasi" gerekcesi (Perth canli).
 *   R8 Cam silme "yagis riski var, sonra silin" + "bu aralikta kirletici
 *      yagis gorunmuyor" ayni paragrafta (Longyearbyen canli).
 *   R9 Donma noktasinda "Araba yikamak icin uygun" / "cam silmek icin uygun".
 * Her pozitif kontrolun yaninda bir NEGATIF kontrol vardir: duzeltme dogru
 * davranisi oldurmemelidir (12-18 °C ince ustluk, soguk poyraz kalin ceket,
 * yagmurda semsiye, sabah UV kremi, aksam yuksek UV kremi, destekli yagista
 * yerel saganak, ilik havada yikama).
 * Kontrollu senaryolardir; tarihsel saglayici yaniti degildir.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat, kaynakSurumu } = require('./lib/canli-surucu.cjs');
const { sayfaSahteSaat } = require('./lib/uzun-vade-ortak.cjs');

const KOK = process.env.GH_KOK || path.resolve(__dirname, '..');
const DILLER = ['tr', 'en', 'de'];

function veri({ gun = '2026-10-03', lat = 40.3531, lon = 27.9763, tz = 'Europe/Istanbul', ofset = '+03:00', gunSayisi = 3, dogus = '07:00', batis = '19:00', saat }) {
  const time = [];
  const h = {};
  ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation', 'precipitation_probability',
    'precipitation_known', 'weather_code', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high',
    'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'uv_index', 'is_day'].forEach(a => { h[a] = []; });
  const gunler = [];
  const [Y, M, D] = gun.split('-').map(Number);
  for (let g = 0; g < gunSayisi; g++) {
    const gk = new Date(Date.UTC(Y, M - 1, D + g)).toISOString().slice(0, 10);
    gunler.push(gk);
    for (let s = 0; s < 24; s++) {
      const gunduz = s >= Number(dogus.slice(0, 2)) && s < Number(batis.slice(0, 2));
      const v = Object.assign({ temp: 18, feels: 18, rh: 70, mm: 0, prob: 0, code: 0, cloud: 10, wind: 8, dir: 200, gust: 14, uv: gunduz ? 3 : 0 }, saat(g, s, gunduz) || {});
      time.push(`${gk}T${String(s).padStart(2, '0')}:00:00${ofset}`);
      h.temperature_2m.push(v.temp); h.apparent_temperature.push(v.feels); h.relative_humidity_2m.push(v.rh);
      h.precipitation.push(v.mm); h.precipitation_probability.push(v.prob); h.precipitation_known.push(v.mm !== null);
      h.weather_code.push(v.code); h.cloud_cover.push(v.cloud); h.cloud_cover_low.push(v.cloud); h.cloud_cover_mid.push(0); h.cloud_cover_high.push(0);
      h.wind_speed_10m.push(v.wind); h.wind_direction_10m.push(v.dir); h.wind_gusts_10m.push(v.gust); h.uv_index.push(v.uv); h.is_day.push(gunduz ? 1 : 0);
    }
  }
  const gunluk = (f, g) => h[f].slice(g * 24, g * 24 + 24);
  return {
    latitude: lat, longitude: lon, timezone: tz, hourly: { time, ...h },
    daily: {
      time: gunler,
      sunrise: gunler.map(g => `${g}T${dogus}:00${ofset}`),
      sunset: gunler.map(g => `${g}T${batis}:00${ofset}`),
      temperature_2m_max: gunler.map((_, g) => Math.max(...gunluk('temperature_2m', g))),
      temperature_2m_min: gunler.map((_, g) => Math.min(...gunluk('temperature_2m', g))),
      precipitation_sum: gunler.map((_, g) => gunluk('precipitation', g).reduce((a, b) => a + (b || 0), 0)),
      precipitation_probability_max: gunler.map((_, g) => Math.max(...gunluk('precipitation_probability', g))),
      wind_gusts_10m_max: gunler.map((_, g) => Math.max(...gunluk('wind_gusts_10m', g))),
      weather_code: gunler.map((_, g) => Math.max(...gunluk('weather_code', g)))
    }
  };
}

const S = {
  dondurucu: { now: '2026-10-03T08:00:00+03:00', data: veri({ saat: (g, s) => ({ temp: -8 + (s > 10 && s < 16 ? 4 : 0), feels: -14 + (s > 10 && s < 16 ? 5 : 0), uv: 0 }) }) },
  soguk3: { now: '2026-10-03T04:30:00+03:00', data: veri({ saat: (g, s) => ({ temp: 7, feels: 3 + (s > 10 && s < 16 ? 3 : 0), uv: 0 }) }) },
  serin13: { now: '2026-10-03T12:30:00+03:00', data: veri({ saat: () => ({ temp: 15, feels: 13.5, uv: 2 }) }) },
  meltem: { now: '2026-07-15T12:00:00+03:00', data: veri({ gun: '2026-07-15', dogus: '06:00', batis: '20:00', saat: (g, s, gd) => ({ temp: 31, feels: 32, wind: 42, gust: 60, dir: 10, uv: gd ? 8 : 0, cloud: 5 }) }) },
  poyraz: { now: '2026-01-15T12:00:00+03:00', data: veri({ gun: '2026-01-15', dogus: '08:00', batis: '17:00', saat: () => ({ temp: 9, feels: 6, wind: 42, gust: 60, dir: 20, uv: 1, cloud: 40 }) }) },
  sidneyKuzey: { now: '2026-12-15T12:00:00+11:00', data: veri({ gun: '2026-12-15', lat: -33.87, lon: 151.21, tz: 'Australia/Sydney', ofset: '+11:00', dogus: '06:00', batis: '20:00', saat: (g, s, gd) => ({ temp: 33, feels: 34, wind: 40, gust: 55, dir: 0, uv: gd ? 10 : 0, cloud: 5 }) }) },
  sidneyGuney: { now: '2026-12-15T12:00:00+11:00', data: veri({ gun: '2026-12-15', lat: -33.87, lon: 151.21, tz: 'Australia/Sydney', ofset: '+11:00', dogus: '06:00', batis: '20:00', saat: (g, s, gd) => ({ temp: 19, feels: 14, wind: 40, gust: 60, dir: 180, uv: gd ? 6 : 0, cloud: 60 }) }) },
  kar: { now: '2026-10-03T08:00:00+03:00', data: veri({ saat: () => ({ temp: -2, feels: -6, mm: 1.5, prob: 90, code: 73, cloud: 100, uv: 0 }) }) },
  yagmur45: { now: '2026-10-03T08:00:00+03:00', data: veri({ saat: (g, s) => (s >= 12 && s <= 15 ? { mm: 1.2, prob: 45, code: 61, cloud: 95 } : { cloud: 80 }) }) },
  aksamUv4: { now: '2026-10-03T15:30:00+03:00', data: veri({ saat: (g, s, gd) => ({ temp: 22, feels: 22, uv: gd ? (s <= 16 ? 4 : 1) : 0, cloud: 5 }) }) },
  aksamUv7: { now: '2026-06-21T16:30:00+03:00', data: veri({ gun: '2026-06-21', dogus: '05:30', batis: '20:30', saat: (g, s, gd) => ({ temp: 30, feels: 30, uv: gd ? (s <= 17 ? 7 : 2) : 0, cloud: 5 }) }) },
  izToplami: { now: '2026-10-03T04:30:00+03:00', data: veri({ saat: (g, s) => (g === 0 && s >= 5 && s <= 10 ? { mm: 0.1, prob: 30, code: 3, cloud: 90 } : { cloud: 70 }) }) },
  destekliYagis: { now: '2026-10-03T08:00:00+03:00', data: veri({ saat: (g, s) => (g === 0 && s >= 14 && s <= 16 ? { mm: 0.4, prob: 52, code: 61, cloud: 95 } : (g === 1 ? { prob: 32, cloud: 60 } : { cloud: 30 })) }) },
  sabahUvYuksek: { now: '2026-06-21T09:30:00+03:00', data: veri({ gun: '2026-06-21', dogus: '05:30', batis: '20:30', saat: (g, s, gd) => ({ temp: 26, feels: 26, uv: gd ? (s < 10 ? 2 : s < 12 ? 7 : s < 15 ? 9 : 4) : 0, cloud: 5 }) }) }
};

const sahne = (id, dil) => `(()=>{try{
  const c=${JSON.stringify(S[id])};
  sayfaSahteSaat(Date.parse(c.now)); activeLocationTimeZone=c.data.timezone;
  applyLanguage('${dil}',{persist:false,rerender:false});
  const data=c.data;
  const model={score:0,modelRainMajority:false,weightedRainPct:0,weightedDryPct:100,rainVotes:0,healthyModels:3};
  const nc={score:0,metrics:{maxPrecip:0}};
  let rs=null; try{ rs=analyzeRainStart(data); }catch(e){ rs=null; }
  renderFinalDecision(model,nc,data,rs);
  renderCarWashingDecision(data,model,nc,null,{});
  const g=i=>{const e=document.getElementById(i);return e?e.textContent.replace(/\\s+/g,' ').trim():'';};
  const kartlar=[...document.querySelectorAll('#clothingContent > div')].map(el=>({
    metin:el.textContent.replace(/\\s+/g,' ').trim(),
    ikon:[...el.querySelectorAll('.clothing-icon')].map(x=>x.textContent).join('')}));
  return {ozet:g('aiWeatherSummary'), kartlar, cam:g('windowCleaningContent'), araba:g('carWashingContent'),
    haftalik:translateUiText(buildWeeklyForecastSummary(data,null,{}))};
}catch(e){return {__hata:String(e&&e.stack||e).slice(0,500)}}})()`;

// Yakin yagis var, kirletici yok: Longyearbyen sinifi (buildWindowCleaningAdvice dogrudan).
const camSahnesi = dil => `(()=>{try{
  const c=${JSON.stringify(S.destekliYagis)};
  sayfaSahteSaat(Date.parse(c.now)); activeLocationTimeZone=c.data.timezone;
  applyLanguage('${dil}',{persist:false,rerender:false});
  const t=c.data.hourly.time; const i=t.findIndex(x=>x.includes('T14:00')); const son=t.findIndex(x=>x.includes('T16:00'));
  const r=buildWindowCleaningAdvice(c.data,{weightedRainPct:20},{},{rainIn0to6h:true,
    rainStart:{first:{time:t[i],index:i},windowEnd:{time:t[son],index:son}}});
  return r.text;
}catch(e){return '__hata '+String(e&&e.stack||e).slice(0,400)}})()`;

const RX = {
  inceUstluk: /ince üstlük|light layer|leichte zusätzliche Schicht/i,
  kalinMont: /kalın mont, bere ve eldiven|heavy coat, hat and gloves|dicke Jacke, Mütze und Handschuhe/i,
  dondurucu: /dondurucu soğuk|freezing cold|eisig kalt/i,
  soguk: /soğuk|cold|kalt/i,
  serinIlik: /serin-ılık|cool to mild|kühl bis mild/i,
  yuksekUv: /yüksek UV|high UV|hoher UV-Index/i,
  serinBase: /belirgin şekilde serin|distinctly cool|deutlich kühl/i,
  kalinCeket: /kalın ceket|thick windproof jacket|dicke winddichte Jacke/i,
  poyrazTr: /poyraz/i,
  lodosTr: /lodos/i,
  kuzeyliSicak: /Kuzeyli sıcak rüzgâr|warm northerly wind|warmer Nordwind/i,
  sogukGuneyli: /Soğuk güneyli rüzgâr|cold southerly wind|kalten Südwinds/i,
  karYagisi: /kar yağışı|snowfall|Schneefall/i,
  belirginYagmur: /belirgin yağmur|significant rain|deutlicher Regen/i,
  zayifRisk: /Zayıf risk|Low risk \(monitor\)|Niedriges Risiko/i,
  krem: /güneş kremi|sunscreen|Sonnenschutz/i,
  gozluk: /gözlüğü|sunglasses|Sonnenbrille/i,
  yerelSaganak: /yerel sağanak|local showers|lokaler Schauer|lokale Schauer/i,
  alcakGunes: /alçak güneş|low sun|tief stehende Sonne/i,
  izCiseleme: /iz düzeyinde çiseleme|trace drizzle|Spuren von Niesel/i,
  yagissiz: /sakin ve yağışsız|calm and dry|ruhig und trocken/i,
  donAraba: /Don Riski|frost risk|Frostgefahr/i,
  donCam: /donma noktasında|freezing point|Gefrierpunkt/i,
  trHarf: /[çğışÇĞİŞ]/
};

let kontrol = 0;
const hatalar = [];
function denetle(ad, kosul, ayrinti = '') {
  kontrol++;
  if (!kosul) hatalar.push(`${ad}${ayrinti ? ' :: ' + String(ayrinti).slice(0, 400) : ''}`);
}

(async () => {
  let s;
  try {
    const inject = sayfaSahteSaat.toString() + `\nsayfaSahteSaat(${Date.parse(S.dondurucu.now)});` +
      '\nwindow.fetch=async()=>{throw new TypeError("test: offline controlled scenarios")};';
    s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', kok: KOK, oncedenEnjekte: inject });
    await s.ev("localStorage.setItem(GH_YARDIM_ANAHTAR,GH_YARDIM_DAMGASI);document.getElementById('ghHelpOverlay')?.classList.remove('gh-acik');true");
    const beklenen = kaynakSurumu(fs.readFileSync(path.join(KOK, 'index.html'), 'utf8'));
    assert.ok(s.surum.includes(beklenen), `hedef surum uyusmuyor: ${s.surum} != ${beklenen}`);

    for (const dil of DILLER) {
      const R = {};
      for (const id of Object.keys(S)) {
        R[id] = await s.ev(sahne(id, dil));
        assert.ok(R[id] && !R[id].__hata, `${id}/${dil}: ${JSON.stringify(R[id])}`);
        assert.ok(R[id].kartlar.length > 0, `${id}/${dil}: giyim DOM bos`);
      }
      const k = (id, i) => R[id].kartlar[i].metin;
      const tum = id => [R[id].ozet, ...R[id].kartlar.map(x => x.metin), R[id].cam, R[id].araba, R[id].haftalik].join(' ');

      // R1 soguk ozet
      denetle(`R1 dondurucu ozet ince ustluk demez [${dil}]`, !RX.inceUstluk.test(R.dondurucu.ozet), R.dondurucu.ozet);
      denetle(`R1 v50 dondurucu ozet kiyafet eklemez [${dil}]`, !RX.kalinMont.test(R.dondurucu.ozet), R.dondurucu.ozet);
      denetle(`R1 dondurucu ana cumle dondurucu, serin degil [${dil}]`, RX.dondurucu.test(R.dondurucu.ozet) && !RX.serinBase.test(R.dondurucu.ozet), R.dondurucu.ozet);
      denetle(`R1 hissedilen 3 C ozet ince ustluk demez [${dil}]`, !RX.inceUstluk.test(R.soguk3.ozet) && !RX.kalinMont.test(R.soguk3.ozet) && RX.soguk.test(R.soguk3.ozet), R.soguk3.ozet);
      denetle(`R1 NEGATIF 13,5 C serin-ilik ve kiyafetsiz [${dil}]`, !RX.inceUstluk.test(R.serin13.ozet) && !RX.kalinMont.test(R.serin13.ozet) && RX.serinIlik.test(R.serin13.ozet), R.serin13.ozet);

      // R2 ruzgar
      denetle(`R2 32 C meltem: kalin ceket yok [${dil}]`, !R.meltem.kartlar.some(x => RX.kalinCeket.test(x.metin)), k('meltem', 0));
      denetle(`R2 NEGATIF soguk poyraz: kalin ceket korunur [${dil}]`, RX.kalinCeket.test(k('poyraz', 0)), k('poyraz', 0));
      denetle(`R2 Sidney kuzeyli sicak: dogru yon, ceket yok [${dil}]`, RX.kuzeyliSicak.test(k('sidneyKuzey', 0)) && !RX.kalinCeket.test(k('sidneyKuzey', 0)), k('sidneyKuzey', 0));
      denetle(`R2 Sidney guneyli soguk: kalin ceket [${dil}]`, RX.sogukGuneyli.test(k('sidneyGuney', 0)), k('sidneyGuney', 0));
      if (dil === 'tr') {
        denetle('R2 Sidney metninde poyraz/lodos yerel adi yok', !RX.poyrazTr.test(tum('sidneyKuzey') + tum('sidneyGuney')) && !RX.lodosTr.test(tum('sidneyKuzey') + tum('sidneyGuney')));
        denetle('R2 TR cift onerilir yok', !Object.keys(S).some(id => R[id].kartlar.some(x => /önerilir önerilir/.test(x.metin))));
        denetle('R2 TR isim grubu tek cumle', /Ek: güneş gözlüğü, şapka ve güneş kremi \(SPF 50\+\) önerilir\./.test(k('meltem', 0)), k('meltem', 0));
        denetle('R2 TR cumleden sonraki isim grubu buyuk harfle baslar', /tüketilmeli\. Güneş gözlüğü, şapka ve güneş kremi \(SPF 50\+\) önerilir\./.test(k('sidneyKuzey', 0)), k('sidneyKuzey', 0));
      }

      // R3 kar
      denetle(`R3 kar ozet kar yagisi der [${dil}]`, RX.karYagisi.test(R.kar.ozet), R.kar.ozet);
      denetle(`R3 kar ozet belirgin yagmur demez [${dil}]`, !RX.belirginYagmur.test(R.kar.ozet), R.kar.ozet);
      denetle(`R3 NEGATIF ilik yagmur belirgin yagmur der [${dil}]`, RX.belirginYagmur.test(R.yagmur45.ozet), R.yagmur45.ozet);

      // R4 semsiye karti
      const semsiyeKarti = R.yagmur45.kartlar.find(x => x.ikon.includes('☂️'));
      denetle(`R4 semsiyeli kart var [${dil}]`, !!semsiyeKarti);
      if (semsiyeKarti) {
        denetle(`R4 semsiyeli kart zayif risk demez [${dil}]`, !RX.zayifRisk.test(semsiyeKarti.metin), semsiyeKarti.metin);
        denetle(`R4 semsiyeli kart olasiligi yazar [${dil}]`, /%45|45%|45 %/.test(semsiyeKarti.metin), semsiyeKarti.metin);
        if (dil === 'tr') denetle('R4 TR al onerilir bozuk cumlesi yok', !/al önerilir|olabilir önerilir/.test(semsiyeKarti.metin), semsiyeKarti.metin);
      }

      // R5 aksam UV: gozluk aksama tasinmaz (v10.8.64); krem maintainer 23.09.2026
      // WHO kararina gore UV 3 ve ustunde korunur (kalan gunun riski kacmaz).
      const aksam4 = R.aksamUv4.kartlar[0].metin;
      denetle(`R5 aksam UV4 kartinda gozluk yok, WHO kremi korunur [${dil}]`, !RX.gozluk.test(aksam4) && RX.krem.test(aksam4), aksam4);
      denetle(`R5 NEGATIF ertesi sabah UV4 krem korunur [${dil}]`, RX.krem.test(R.aksamUv4.kartlar[2].metin), R.aksamUv4.kartlar[2].metin);
      const aksam7 = R.aksamUv7.kartlar[0].metin;
      // v10.8.67: UV>=6 gozlugu SPF 50+ ile her gunduz kartinda (Katar/Bandirma Haziran simulasyonu).
      denetle(`R5 aksam UV7 krem ve gozluk var [${dil}]`, RX.krem.test(aksam7) && RX.gozluk.test(aksam7), aksam7);
      denetle(`R5 aksam yuksek UV ozeti cevrilir; aksesuar kartta [${dil}]`, RX.yuksekUv.test(R.aksamUv7.ozet) && !RX.krem.test(R.aksamUv7.ozet) && !RX.gozluk.test(R.aksamUv7.ozet), R.aksamUv7.ozet);

      // R6 haftalik iz toplami
      denetle(`R6 desteksiz iz toplami yerel saganak demez [${dil}]`, !RX.yerelSaganak.test(R.izToplami.haftalik), R.izToplami.haftalik);
      denetle(`R6 NEGATIF destekli yagis yerel saganak der [${dil}]`, RX.yerelSaganak.test(R.destekliYagis.haftalik), R.destekliYagis.haftalik);
      denetle(`R6 iz-only gun yagissiz denmez, iz ciseleme soylenir [${dil}]`, RX.izCiseleme.test(R.izToplami.haftalik) && !RX.yagissiz.test(R.izToplami.haftalik), R.izToplami.haftalik);
      denetle(`R6 NEGATIF tamamen kuru hafta yagissiz kalir [${dil}]`, RX.yagissiz.test(R.serin13.haftalik) && !RX.izCiseleme.test(R.serin13.haftalik), R.serin13.haftalik);

      // R7 kamasma gerekcesi
      denetle(`R7 UV7 sabahi alcak gunes demez [${dil}]`, !RX.alcakGunes.test(R.sabahUvYuksek.ozet), R.sabahUvYuksek.ozet);
      // v10.8.68: kamasma gerekceli gozluk kaldirildi; ozet alcak gunes cumlesi uretmez.
      denetle(`R7 kamasma gozlugu ozette yok (v10.8.68) [${dil}]`, !RX.alcakGunes.test(R.serin13.ozet) && !RX.gozluk.test(R.serin13.ozet), R.serin13.ozet);

      // R8 cam silme celiskisi
      const cam = await s.ev(camSahnesi(dil));
      denetle(`R8 cam metni uretildi [${dil}]`, typeof cam === 'string' && !cam.startsWith('__hata'), cam);
      if (dil === 'tr') {
        denetle('R8 yagis riski cumlesi var', /yağış riski var/.test(cam), cam);
        denetle('R8 ayni paragrafta kirletici yagis gorunmuyor celiskisi yok', !/kirletici yağış görünmüyor|kirletici yağış veya rüzgar görünmüyor/.test(cam), cam);
      }

      // R9 don
      denetle(`R9 donda araba yikama yesil degil [${dil}]`, RX.donAraba.test(R.dondurucu.araba), R.dondurucu.araba);
      denetle(`R9 donda cam silme uygun degil [${dil}]`, RX.donCam.test(R.dondurucu.cam), R.dondurucu.cam);
      denetle(`R9 NEGATIF ilik havada don uyarisi yok [${dil}]`, !RX.donAraba.test(R.serin13.araba) && !RX.donCam.test(R.serin13.cam), R.serin13.araba);

      // Dil sizintisi
      if (dil !== 'tr') {
        for (const id of Object.keys(S)) denetle(`TR harf sizintisi yok ${id} [${dil}]`, !RX.trHarf.test(tum(id)), tum(id).match(/\S*[çğışÇĞİŞ]\S*/g));
        denetle(`TR harf sizintisi yok cam [${dil}]`, !RX.trHarf.test(cam), cam);
      }
    }

    const calismaHatalari = s.sayfaHatalari.filter(x => /ReferenceError|TypeError|SyntaxError/.test(x) && !/test:|fetch|Network|Failed/.test(x));
    denetle('calisma zamani hatasi 0', calismaHatalari.length === 0, calismaHatalari.join(' | '));

    if (hatalar.length) {
      console.error(`REZILLIK AVI v10.8.65: ${hatalar.length}/${kontrol} KONTROL BASARISIZ`);
      hatalar.forEach(h => console.error('  KALDI ' + h));
      process.exitCode = 1;
    } else {
      console.log(`REZILLIK AVI v10.8.65 REAL DOM: PASS (${kontrol} kontrol, ${Object.keys(S).length} senaryo x 3 dil + cam, hedef ${beklenen}, runtime hata 0)`);
    }
  } finally { if (s) await s.kapat(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
