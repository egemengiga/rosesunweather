'use strict';
// Controlled weather scenarios, not reconstructed historical provider responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat, kaynakSurumu } = require('./lib/canli-surucu.cjs');
const { sayfaSahteSaat } = require('./lib/uzun-vade-ortak.cjs');
const before = process.env.GH_UV_BEFORE === '1';
const out = process.env.GH_UV_OUTPUT;
const cases = [
  { id: 'rain98-uv4', now: '2026-10-02T04:36:00+03:00', cloud: 98, prob: 98, mm: .8, uv: 4, glasses: false, cream: false },
  { id: 'summer-noon-uv8', now: '2026-06-21T12:00:00+03:00', cloud: 5, prob: 5, mm: 0, uv: 8, glasses: true, cream: true },
  // v10.8.68: gun dogumu kamasmasi tek basina gozluk uretmez; morning UV7 gozluk uretir.
  { id: 'morning-uv7', now: '2026-10-02T08:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 7, glasses: true, cream: true },
  { id: 'sunrise-uv0', now: '2026-10-02T07:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 0, glasses: false, cream: false },
  { id: 'sunrise-uv4', now: '2026-10-02T07:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 4, glasses: false, cream: true },
  { id: 'partly-cloudy-sunrise-uv1', now: '2026-10-02T07:00:00+03:00', cloud: 40, prob: 0, mm: 0, uv: 1, glasses: false, cream: false },
  { id: 'sunset-uv1', now: '2026-10-02T17:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 1, glasses: false, cream: false },
  // v10.8.67: aksam kartinda UV>=6 -> SPF 50+ ile gozluk; dusuk UV aksam kamasmasi (sunset-uv1) gozluksuz kalir.
  { id: 'evening-uv7', now: '2026-10-02T17:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 7, glasses: true, cream: true },
  { id: 'night-uv8-invalid', now: '2026-10-02T21:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 8, glasses: false, cream: false },
  { id: 'clear-noon-uv4', now: '2026-10-02T12:00:00+03:00', cloud: 5, prob: 5, mm: 0, uv: 4, glasses: false, cream: true },
  { id: 'overcast-uv8', now: '2026-10-02T12:00:00+03:00', cloud: 98, prob: 0, mm: 0, uv: 8, glasses: false, cream: false },
  { id: 'clear-rain50-uv8', now: '2026-10-02T12:00:00+03:00', cloud: 0, prob: 50, mm: 0, uv: 8, glasses: false, cream: false },
  { id: 'umbrella35-uv8', now: '2026-10-02T12:00:00+03:00', cloud: 0, prob: 35, mm: 0, uv: 8, glasses: false, cream: false },
  { id: 'unknown-cloud-uv8', now: '2026-10-02T12:00:00+03:00', cloud: null, prob: 0, mm: 0, uv: 8, glasses: false, cream: false },
  { id: 'unknown-rain-uv8', now: '2026-10-02T12:00:00+03:00', cloud: 0, prob: null, mm: null, uv: 8, glasses: false, cream: false },
  { id: 'cloudy-uv-peak-clear-uv1', now: '2026-10-02T12:00:00+03:00', cloud: 0, prob: 0, mm: 0, uv: 1, glasses: false, cream: false },
];
function dataFor(c) {
  const day = c.now.slice(0, 10);
  let hours = Array.from({ length: 24 }, (_, h) => h);
  if (c.id !== 'rain98-uv4') {
    const h = Number(c.now.slice(11, 13));
    hours = hours.filter(x => h < 10 ? x >= 7 && x <= 10 : h < 16 ? x >= 11 && x <= 15 : h < 19 ? x >= 17 && x < 19 : x >= 19);
  }
  const time = hours.map(h => `${day}T${String(h).padStart(2, '0')}:00:00+03:00`);
  const fill = x => time.map(() => x);
  const data = { latitude: 40.3531, longitude: 27.9763, timezone: 'Europe/Istanbul',
    hourly: { time, temperature_2m: fill(22), apparent_temperature: fill(22), relative_humidity_2m: fill(70),
      precipitation: fill(c.mm), precipitation_probability: fill(c.prob), precipitation_known: fill(c.mm !== null),
      weather_code: fill(c.mm > 0 ? 61 : c.cloud >= 51 ? 3 : 0), cloud_cover: fill(c.cloud),
      cloud_cover_low: fill(c.cloud), cloud_cover_mid: fill(0), cloud_cover_high: fill(0),
      wind_speed_10m: fill(8), wind_direction_10m: fill(200), wind_gusts_10m: fill(12), uv_index: fill(c.uv) },
    // Deliberately fixed events: exact two-hour glare boundary is independently exercised.
    daily: { time: [day], sunrise: [`${day}T07:00:00+03:00`], sunset: [`${day}T19:00:00+03:00`] } };
  if (c.id === 'cloudy-uv-peak-clear-uv1') {
    const i = hours.indexOf(12);
    data.hourly.uv_index[i] = 8;
    data.hourly.cloud_cover[i] = 100;
    data.hourly.cloud_cover_low[i] = 100;
  }
  return data;
}
(async () => {
  let s;
  const results = [];
  try {
    const inject = sayfaSahteSaat.toString() + `\nsayfaSahteSaat(${Date.parse(cases[0].now)});` +
      '\nwindow.fetch=async()=>{throw new TypeError("test: offline controlled scenarios")};';
    s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', kok: process.env.GH_UV_ROOT || path.resolve(__dirname, '..'), oncedenEnjekte: inject });
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 960, deviceScaleFactor: 1, mobile: false });
    await s.ev("localStorage.setItem(GH_YARDIM_ANAHTAR,GH_YARDIM_DAMGASI);document.getElementById('ghHelpOverlay')?.classList.remove('gh-acik');true");
    const expected = before ? 'v10.8.57' : kaynakSurumu(fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8'));
    assert.ok(s.surum.includes(expected), `target version mismatch: ${s.surum} != ${expected}`);
    for (const c of cases) {
      for (const lang of before ? ['tr'] : ['tr', 'en', 'de']) {
        const r = await s.ev(`(()=>{
          sayfaSahteSaat(${Date.parse(c.now)}); activeLocationTimeZone='Europe/Istanbul';
          applyLanguage('${lang}',{persist:false,rerender:false});
          const data=${JSON.stringify(dataFor(c))};
          const model={score:0,modelRainMajority:false,weightedRainPct:0,weightedDryPct:100,rainVotes:0,healthyModels:3};
          const nc={score:0,metrics:{maxPrecip:${c.mm === null ? 'null' : c.mm}}};
          renderFinalDecision(model,nc,data);
          renderAiSummary(data,model,nc);
          const segs=todayClothingSegments(data,model,nc);
          const cards=[...document.querySelectorAll('#clothingContent > div')];
          return {version:document.getElementById('ghVersionLine').textContent.trim(),
            cards:cards.map((el,i)=>({key:segs[i]?.key,text:el.textContent.replace(/\\s+/g,' ').trim(),html:el.outerHTML,
              icons:[...el.querySelectorAll('.clothing-icon')].map(x=>x.textContent)})),
            summary:document.getElementById('aiWeatherSummary').textContent.replace(/\\s+/g,' ').trim(),
            segments:segs, decision:document.getElementById('finalDecisionText').textContent};
        })()`);
        assert.ok(r && !r.__hata, JSON.stringify(r));
        assert.ok(r.cards.length > 0, 'clothing DOM must be populated');
        const card = c.id === 'rain98-uv4' ? r.cards.filter(x => x.key !== 'night') : [r.cards[0]];
        assert.ok(card.length > 0, 'scenario must exercise a card');
        if (!before) for (const k of card) {
          const glasses = /gözlüğü|sunglasses|Sonnenbrille/i.test(k.text);
          const cream = /güneş kremi|sunscreen|Sonnenschutz/i.test(k.text);
          assert.equal(glasses, c.glasses, `${c.id}/${lang}: glasses: ${k.text}`);
          assert.equal(k.icons.includes('🕶️'), c.glasses, `${c.id}/${lang}: icon`);
          assert.equal(cream, c.cream, `${c.id}/${lang}: cream: ${k.text}`);
        }
        if (!before) {
          // Since v50 the weather summary describes conditions; the
          // matching accessory advice is verified on the clothing cards above.
          assert.doesNotMatch(r.summary, /gözlüğü|sunglasses|Sonnenbrille|güneş kremi|sunscreen|Sonnenschutz/i);
          if (lang !== 'tr') assert.doesNotMatch(r.cards.map(k => k.text).join(' ') + r.summary, /[çğışÇĞİŞ]/);
        }
        results.push({ id: c.id, lang, ...r });
        if (out && lang === 'tr' && cases.indexOf(c) < 7) {
          await s.ev("document.getElementById('clothingContent').scrollIntoView();true");
          const clip = await s.ev("(()=>{const r=document.getElementById('clothingContainer').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};})()");
          const shot = await s.cdp('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
          fs.writeFileSync(path.join(out, `${before ? 'before' : 'after'}-${c.id}.png`), Buffer.from(shot.data, 'base64'));
        }
      }
    }
    const errors = s.sayfaHatalari.filter(x => /ReferenceError|TypeError|SyntaxError/.test(x) && !/test:|fetch|Network|Failed/.test(x));
    assert.equal(errors.length, 0, errors.join('\n'));
    if (out) fs.writeFileSync(path.join(out, before ? 'before-dom.json' : 'after-dom.json'), JSON.stringify(results, null, 2) + '\n');
    console.log(`SUN ACCESSORIES REAL DOM: ${before ? 'BASELINE' : 'PASS'} (${cases.length} scenarios x ${before ? 1 : 3} languages, target ${expected}, runtime errors 0)`);
  } finally { if (s) await s.kapat(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
