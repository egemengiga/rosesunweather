'use strict';
/*
 * v10.8.65 mikro performans (kapi DEGIL): degisen fonksiyonlarin maliyeti,
 * iki kaynak dizini ayni sabit veri ve sahte saatle, agsiz, sirali ve donusumlu.
 * Kullanim: GH_KOKLER='["/srv/rosesun-weather","/srv/rosesun-weather-v10.8.65-rezillik"]' node ...
 */
const { surucuBaslat } = require('./canli-surucu.cjs');
const { sayfaSahteSaat } = require('./uzun-vade-ortak.cjs');

const KOKLER = JSON.parse(process.env.GH_KOKLER);
const TUR = Number(process.env.GH_TUR || 3);
const N = Number(process.env.GH_N || 40);
const SIMDI = '2026-10-03T08:00:00+03:00';

function veri() {
  const time = []; const h = {};
  const alan = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation', 'precipitation_probability', 'precipitation_known',
    'weather_code', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'uv_index', 'is_day'];
  alan.forEach(a => { h[a] = []; });
  const gunler = [];
  for (let g = 0; g < 7; g++) {
    const gk = new Date(Date.UTC(2026, 9, 3 + g)).toISOString().slice(0, 10); gunler.push(gk);
    for (let s = 0; s < 24; s++) {
      const gd = s >= 7 && s < 19; const yag = (g % 2 === 0 && s >= 13 && s <= 16);
      time.push(`${gk}T${String(s).padStart(2, '0')}:00:00+03:00`);
      h.temperature_2m.push(12 + Math.sin(s / 24 * 6.28) * 6); h.apparent_temperature.push(10 + Math.sin(s / 24 * 6.28) * 7);
      h.relative_humidity_2m.push(70); h.precipitation.push(yag ? 0.8 : (s % 5 === 0 ? 0.1 : 0)); h.precipitation_probability.push(yag ? 60 : 20);
      h.precipitation_known.push(true); h.weather_code.push(yag ? 61 : 3); h.cloud_cover.push(yag ? 95 : 40);
      h.cloud_cover_low.push(30); h.cloud_cover_mid.push(10); h.cloud_cover_high.push(10);
      h.wind_speed_10m.push(20 + (s % 7) * 3); h.wind_direction_10m.push((s * 30) % 360); h.wind_gusts_10m.push(35 + (s % 5) * 4);
      h.uv_index.push(gd ? 4 : 0); h.is_day.push(gd ? 1 : 0);
    }
  }
  const gunluk = (f, g) => h[f].slice(g * 24, g * 24 + 24);
  return { latitude: 40.3531, longitude: 27.9763, timezone: 'Europe/Istanbul', hourly: { time, ...h },
    daily: { time: gunler, sunrise: gunler.map(g => `${g}T07:06:00+03:00`), sunset: gunler.map(g => `${g}T18:47:00+03:00`),
      temperature_2m_max: gunler.map((_, g) => Math.max(...gunluk('temperature_2m', g))), temperature_2m_min: gunler.map((_, g) => Math.min(...gunluk('temperature_2m', g))),
      precipitation_sum: gunler.map((_, g) => gunluk('precipitation', g).reduce((a, b) => a + b, 0)),
      precipitation_probability_max: gunler.map((_, g) => Math.max(...gunluk('precipitation_probability', g))),
      wind_gusts_10m_max: gunler.map((_, g) => Math.max(...gunluk('wind_gusts_10m', g))), weather_code: gunler.map((_, g) => Math.max(...gunluk('weather_code', g))) } };
}

const medyan = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)]; };

(async () => {
  const sonuc = {};
  const inject = sayfaSahteSaat.toString() + `\nsayfaSahteSaat(${Date.parse(SIMDI)});` + '\nwindow.fetch=async()=>{throw new TypeError("test: offline")};';
  for (let tur = 0; tur < TUR; tur++) {
    for (const kok of (tur % 2 ? [...KOKLER].reverse() : KOKLER)) {
      const s = await surucuBaslat({ hedef: 'yerel', kok, oncedenEnjekte: inject });
      try {
        const r = await s.ev(`(()=>{sayfaSahteSaat(${Date.parse(SIMDI)}); activeLocationTimeZone='Europe/Istanbul';
          applyLanguage('tr',{persist:false,rerender:false});
          const data=${JSON.stringify(veri())};
          const model={score:0,modelRainMajority:false,weightedRainPct:0,weightedDryPct:100,rainVotes:0,healthyModels:3};
          const nc={score:0,metrics:{maxPrecip:0}}; const rs=analyzeRainStart(data);
          const olc=f=>{for(let i=0;i<5;i++)f(); const a=[]; for(let i=0;i<${N};i++){const t=performance.now(); f(); a.push(performance.now()-t);} return a;};
          return {
            karar: olc(()=>renderFinalDecision(model,nc,data,rs)),
            araba: olc(()=>renderCarWashingDecision(data,model,nc,null,{})),
            haftalik: olc(()=>buildWeeklyForecastSummary(data,null,{}))
          };})()`);
        (sonuc[s.surum] ||= { karar: [], araba: [], haftalik: [] });
        for (const k of ['karar', 'araba', 'haftalik']) sonuc[s.surum][k].push(...r[k]);
      } finally { await s.kapat(); }
    }
  }
  const ozet = Object.fromEntries(Object.entries(sonuc).map(([v, o]) => [v, Object.fromEntries(Object.entries(o).map(([k, a]) => [k, { n: a.length, medyanMs: Math.round(medyan(a) * 100) / 100 }]))]));
  console.log(JSON.stringify(ozet, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });
