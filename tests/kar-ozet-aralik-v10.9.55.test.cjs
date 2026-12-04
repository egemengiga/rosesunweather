'use strict';
/* v10.9.55 — Günlük özet 24 saat aralığı, yoğun kar/tipi uyarısı tutarlılığı
 * ve kar karar kartı (TR / EN / DE / RU) kilit testi.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const RV_SRC = fs.readFileSync(path.join(ROOT, 'rainviewer.js'), 'utf8');
const PRECIP_SRC = fs.readFileSync(path.join(ROOT, 'reality-precip.js'), 'utf8');

let checks = 0;
const ok = (cond, label) => { assert(cond, label); checks++; };

// ── 1) Kaynak kilitleri (umbrellaSaatAraligi, fullDayCarry, isSnowAdvice) ──
ok(HTML.includes('if (bas === son && Math.abs(sonMs - basMs) < 3600000) return ` (${bas})`;'),
  'umbrellaSaatAraligi 24 saatlik gün aşan aralıkları tek saate çökertmiyor');
ok(HTML.includes('const fullDayCarry = (day.hazards || []).filter(h => {'),
  'relevantHazardDays tam gün birikimli riskleri başlangıç saati penceredeyse koruyor');
ok(HTML.includes('snow: isSnowAdvice,'),
  'renderFinalDecision kar penceresi bayrağını presentFinalAdvice içine iletiyor');
ok(!/41\.82|27\.76|demirköy/i.test(HTML.slice(HTML.indexOf('const SNOW_ADVICE_CODES'), HTML.indexOf('const SNOW_ADVICE_CODES') + 700)),
  'Kar karar bayrağı konumdan bağımsız (global)');

// ── 2) Gerçek umbrellaSaatAraligi mantığı (24 saat vs tek saat) ──
{
  const formatSpan = (basIso, sonIso, tz = 'Europe/Istanbul') => {
    const basMs = Date.parse(basIso);
    const sonMs = Date.parse(sonIso);
    const bicim = ms => new Intl.DateTimeFormat('tr-TR', {
      timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(ms));
    const bas = bicim(basMs);
    const son = bicim(sonMs);
    if (bas === son && Math.abs(sonMs - basMs) < 3600000) return ` (${bas})`;
    return ` (${bas}–${son})`;
  };
  ok(formatSpan('2026-11-30T14:00:00+03:00', '2026-12-01T14:00:00+03:00') === ' (14:00–14:00)',
    '24 saatlik gün aşan 14:00 -> ertesi gün 14:00 aralığı (14:00–14:00) üretir');
  ok(formatSpan('2026-11-30T14:00:00+03:00', '2026-11-30T14:00:00+03:00') === ' (14:00)',
    'Aynı gün tek saatlik 14:00 hâlâ (14:00) üretir');
  ok(formatSpan('2026-11-30T10:00:00+03:00', '2026-11-30T12:00:00+03:00') === ' (10:00–12:00)',
    'Aynı gün 2 saatlik aralık (10:00–12:00) üretir');
}

// ── 3) Gerçek rainviewer.js presentFinalAdvice 4 dilde kar & yağmur kontrolü ──
for (const lang of ['tr', 'en', 'de', 'ru']) {
  const c = {
    Date, Map, URL, performance, console, setTimeout, clearTimeout, AbortController, TextDecoder, Blob,
    activeLanguage: lang,
    location: { origin: 'https://test.rosesunweather.com', hostname: 'test.rosesunweather.com' },
    document: {
      documentElement: { lang },
      head: { appendChild() {} },
      createElement: () => ({}),
      getElementById: () => ({ style: {} }),
      querySelector: q => ({ content: q.includes('environment') ? 'test' : q.includes('precip-decision') ? 'active' : 'abcdef1' })
    }
  };
  vm.createContext(c);
  vm.runInContext(PRECIP_SRC, c);
  vm.runInContext(RV_SRC, c);

  const makeBox = () => {
    const h3 = { textContent: '' };
    const p = { style: {} };
    const container = { querySelector: s => (s === 'h3' ? h3 : p) };
    const target = { innerHTML: '' };
    return { h3, p, container, target };
  };

  // Kar vakası (umbrella: true, snow: true)
  {
    const { h3, container, target } = makeBox();
    c.RainViewer.presentFinalAdvice(container, target, { umbrella: true, snow: true, later: false, possible: false, time: '13:00–14:00' });
    ok(h3.textContent.length > 5 && target.innerHTML.includes('13:00–14:00'), `${lang}: kar başlığı ve saat yazıldı`);
    ok(!/şemsiye|yağmurluk|umbrella|raincoat|Regenschirm|Regenmantel|зонт|дождевик/i.test(h3.textContent + ' ' + target.innerHTML),
      `${lang}: kar kararında şemsiye/yağmurluk geçmez: ${h3.textContent} | ${target.innerHTML}`);
    if (lang !== 'tr') {
      ok(!/[çğışÇĞİŞ]/.test(h3.textContent + target.innerHTML), `${lang}: kar kararında Türkçe harf sızıntısı yok`);
    }
    if (lang === 'ru') {
      ok(/[А-Яа-я]/.test(h3.textContent) && /[А-Яа-я]/.test(target.innerHTML), 'ru: kar kararında Kiril metin mevcut');
    }
  }

  // Kar vakası (later: true, snow: true)
  {
    const { container, target } = makeBox();
    c.RainViewer.presentFinalAdvice(container, target, { umbrella: false, snow: true, later: true, possible: false, time: '' });
    ok(/kar|snow|Schnee|снег/i.test(target.innerHTML), `${lang}: ilerleyen kar metni doğru`);
  }

  // Yağmur vakası (snow: false -> eski davranış birebir)
  {
    const { h3, container, target } = makeBox();
    c.RainViewer.presentFinalAdvice(container, target, { umbrella: true, snow: false, later: false, possible: false, time: '13:00–14:00' });
    ok(/Şemsiye|umbrella|Regenschirm|зонт/i.test(target.innerHTML), `${lang}: yağmur kararında şemsiye önerisi korunur`);
    ok(/Yağış ve Şemsiye|Rain and umbrella|Regen- und Regenschirm|дождю и зонту/i.test(h3.textContent), `${lang}: yağmur başlığı korunur`);
  }
}

console.log('KAR OZET ARALIK v10.9.55 PASS:', checks, 'checks');
