// v10.7.61 — Semantik metrik tonunun gerçek tarayıcıdaki bütünleşme testi.
//
// Statik sözleşme testi (metric-tone-v10.7.61.test.cjs) yalnız kodun varlığını
// kilitler. Bu dosya asıl kullanıcı yolunu doğrular: ton gerçekten uygulanıyor
// mu, °C↔°F ve km↔mi geçişinde renk sabit kalıyor mu, dil turunda kayboluyor
// mu ve konum değişiminde eski ton temizleniyor mu.

const assert = require('node:assert/strict');
const { startServer, startBrowser } = require('./live-20-locations-comprehensive.cjs');

const TONE_CARDS = ['temperature', 'feels', 'wind', 'gust', 'pressure', 'precip', 'precipProb', 'humidity', 'uv'];

// Sıcak/kurak ve soğuk/nemli iki uç, tonun gerçekten değere göre değiştiğini
// gösterecek kadar ayrışır.
const HOT = { lat: 30.0444, lon: 31.2357, name: 'Kahire' };
const COLD = { lat: -34.6037, lon: -58.3816, name: 'Buenos Aires' };

const readToneState = `(() => {
  const state = {};
  document.querySelectorAll('[data-metric-card]').forEach(card => {
    const kind = card.getAttribute('data-metric-card');
    const valueEl = card.querySelector('[data-tone-value]');
    state[kind] = {
      rgb: card.style.getPropertyValue('--metric-rgb').trim(),
      severity: card.getAttribute('data-metric-severity') || '',
      toned: card.classList.contains('metric-tone'),
      valueRgb: valueEl ? valueEl.style.getPropertyValue('--metric-rgb').trim() : '',
      valueToned: valueEl ? valueEl.classList.contains('metric-tone-value') : false,
      valueColor: valueEl ? getComputedStyle(valueEl).color : '',
      borderColor: getComputedStyle(card).borderTopColor,
      classCount: card.className.split(/\\s+/).filter(Boolean).length,
      staticClassCount: card.className.split(/\\s+/).filter(name => name && name !== 'metric-tone').length,
      duplicateClassCount: (() => {
        const names = card.className.split(/\\s+/).filter(Boolean);
        return names.length - new Set(names).size;
      })(),
      text: valueEl ? valueEl.textContent.trim() : ''
    };
  });
  return state;
})()`;

async function loadLocation(evalp, ensureReady, loc) {
  await ensureReady();
  await evalp(`(async () => {
    await getWeather(${loc.lat}, ${loc.lon}, ${JSON.stringify(loc.name)}, { selectionMode: 'manual' });
    for (let i = 0; i < 300 && hasActiveWeatherRequestForCoord('${loc.lat.toFixed(4)}_${loc.lon.toFixed(4)}'); i++) {
      await new Promise(r => setTimeout(r, 100));
    }
    await new Promise(r => setTimeout(r, 700));
    return true;
  })()`);
}

async function setSelect(evalp, id, value) {
  await evalp(`(() => {
    const el = document.getElementById(${JSON.stringify(id)});
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await evalp(`new Promise(r => setTimeout(() => r(true), 900))`);
}

async function main() {
  const server = await startServer();
  const browser = await startBrowser(`http://127.0.0.1:${server.address().port}/`);
  const { evalp, ensureReady, pageErrors } = browser;
  let failed = 0;
  const fail = message => { console.log(`  ❌ ${message}`); failed++; };

  try {
    // -----------------------------------------------------------------------
    console.log('[1/5] Ton uygulanıyor mu?');
    await loadLocation(evalp, ensureReady, HOT);
    const hot = await evalp(readToneState);

    for (const kind of TONE_CARDS) {
      if (!hot[kind]) { fail(`${kind} kartı DOM'da yok`); continue; }
    }
    // Sıcaklık, hissedilen, nem ve UV her koşulda ölçülebilir değerlerdir;
    // bunların tonlanmaması ton motorunun hiç çalışmadığı anlamına gelir.
    for (const kind of ['temperature', 'feels', 'humidity']) {
      if (!hot[kind].toned) fail(`${kind} kartı tonlanmadı`);
      if (!/^\d{1,3} \d{1,3} \d{1,3}$/.test(hot[kind].rgb)) fail(`${kind} --metric-rgb geçersiz: "${hot[kind].rgb}"`);
      if (!hot[kind].valueToned) fail(`${kind} büyük değeri tonlanmadı`);
      if (hot[kind].valueRgb !== hot[kind].rgb) fail(`${kind} çerçeve ve değer tonu ayrıştı`);
    }
    // Çerçeve rengi gerçekten hesaplanmış olmalı (Tailwind sınıfı ezmemeli).
    for (const kind of ['temperature', 'feels']) {
      const [r, g, b] = hot[kind].rgb.split(' ').map(Number);
      const border = hot[kind].borderColor;
      if (!border.includes(`${r}, ${g}, ${b}`)) {
        fail(`${kind} çerçeve rengi ton değişkenini kullanmıyor: ${border} (beklenen ${r}, ${g}, ${b})`);
      }
      if (hot[kind].valueColor !== `rgb(${r}, ${g}, ${b})`) {
        fail(`${kind} değer rengi ton değişkenini kullanmıyor: ${hot[kind].valueColor}`);
      }
    }
    if (failed === 0) console.log('  ✅ çerçeve ve değer tonu canlı DOM\'da uygulanıyor');

    // -----------------------------------------------------------------------
    console.log('[2/5] °C → °F geçişinde renk sabit mi?');
    const beforeF = await evalp(readToneState);
    await setSelect(evalp, 'temperatureUnitSelect', 'f');
    const afterF = await evalp(readToneState);
    if (!/°F|℉/.test(afterF.temperature.text)) fail(`°F'e geçilmedi: "${afterF.temperature.text}"`);
    for (const kind of ['temperature', 'feels']) {
      if (afterF[kind].rgb !== beforeF[kind].rgb) {
        fail(`${kind} tonu birim değişiminde kaydı: ${beforeF[kind].rgb} -> ${afterF[kind].rgb}`);
      }
      if (afterF[kind].severity !== beforeF[kind].severity) {
        fail(`${kind} şiddeti birim değişiminde kaydı`);
      }
    }
    await setSelect(evalp, 'temperatureUnitSelect', 'c');
    if (failed === 0) console.log('  ✅ Fahrenheit görünümünde sıcaklık tonu değişmedi');

    // -----------------------------------------------------------------------
    console.log('[3/5] km/h → mph geçişinde renk sabit mi?');
    const beforeMi = await evalp(readToneState);
    await setSelect(evalp, 'distanceUnitSelect', 'mi');
    const afterMi = await evalp(readToneState);
    if (!/mph/i.test(afterMi.wind.text)) fail(`mph'e geçilmedi: "${afterMi.wind.text}"`);
    for (const kind of ['wind', 'gust']) {
      if (afterMi[kind].rgb !== beforeMi[kind].rgb) {
        fail(`${kind} tonu mil geçişinde kaydı: ${beforeMi[kind].rgb} -> ${afterMi[kind].rgb}`);
      }
    }
    await setSelect(evalp, 'distanceUnitSelect', 'km');
    if (failed === 0) console.log('  ✅ mil görünümünde rüzgâr tonu değişmedi');

    // -----------------------------------------------------------------------
    console.log('[4/5] TR → EN → DE → TR dil turunda ton korunuyor mu?');
    const beforeLang = await evalp(readToneState);
    for (const language of ['en', 'de', 'tr']) {
      await setSelect(evalp, 'languageSelect', language);
      const state = await evalp(readToneState);
      for (const kind of ['temperature', 'feels', 'humidity']) {
        if (!state[kind].toned) fail(`${language.toUpperCase()} arayüzünde ${kind} tonu kayboldu`);
        if (state[kind].rgb !== beforeLang[kind].rgb) {
          fail(`${language.toUpperCase()} arayüzünde ${kind} tonu değişti`);
        }
      }
      // Dil değişimi sınıf birikmesine yol açmamalı.
      for (const kind of TONE_CARDS) {
        if (state[kind].classCount !== beforeLang[kind].classCount) {
          fail(`${language.toUpperCase()} turunda ${kind} sınıf sayısı değişti: ${beforeLang[kind].classCount} -> ${state[kind].classCount}`);
        }
      }
    }
    if (failed === 0) console.log('  ✅ üç dilde de ton ve sınıf sayısı sabit');

    // -----------------------------------------------------------------------
    console.log('[5/5] Konum değişiminde eski ton temizleniyor mu?');
    await loadLocation(evalp, ensureReady, COLD);
    const cold = await evalp(readToneState);
    for (const kind of TONE_CARDS) {
      // Bir metrik nötrden tonluya geçtiğinde tek meşru fark `metric-tone`
      // sınıfıdır. Dinamik tonu çıkarıp statik sınıfları karşılaştırmak, canlı
      // veriye bağlı nötr/tonlu geçişi "birikme" diye yanlış işaretlemez.
      if (cold[kind].staticClassCount !== hot[kind].staticClassCount) {
        fail(`${kind} statik sınıf sayısı konum değişiminde kaydı: ${hot[kind].staticClassCount} -> ${cold[kind].staticClassCount}`);
      }
      if (cold[kind].duplicateClassCount !== 0) {
        fail(`${kind} kartında yinelenen sınıf birikti: ${cold[kind].duplicateClassCount}`);
      }
      // Kart ya tonlu ya nötr olmalı; yarım kalmış durum olmamalı.
      if (cold[kind].toned && !cold[kind].rgb) fail(`${kind} tonlu ama --metric-rgb boş`);
      if (!cold[kind].toned && cold[kind].rgb) fail(`${kind} nötr ama --metric-rgb artık değer taşıyor`);
    }
    // İki uç konum arasında en az bir metrik gerçekten renk değiştirmeli;
    // aksi hâlde ton değere değil sabit bir şeye bağlanmış olurdu.
    const changed = TONE_CARDS.filter(kind => cold[kind].rgb !== hot[kind].rgb);
    if (changed.length === 0) {
      fail('İki farklı iklimde hiçbir metrik tonu değişmedi — ton değere bağlı değil');
    } else {
      console.log(`  ✅ eski ton temizlendi; değere göre değişen metrikler: ${changed.join(', ')}`);
    }

    // -----------------------------------------------------------------------
    const errors = pageErrors.filter(Boolean);
    if (errors.length) {
      fail(`sayfa hatası: ${errors.slice(0, 3).join(' | ')}`);
    } else {
      console.log(`  ✅ sayfa içi uncaught exception: 0`);
    }
  } finally {
    await browser.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }

  assert.equal(failed, 0, `${failed} canlı ton kontrolü başarısız`);
  console.log('v10.7.61 live DOM metric tone, unit and language invariance: PASS');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
