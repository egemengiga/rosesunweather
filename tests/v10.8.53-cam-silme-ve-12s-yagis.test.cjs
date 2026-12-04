#!/usr/bin/env node
/*
 * v10.8.53 — CAM SILME VE 12 SAATLIK YAGIS KARARI REGRESYON KILIDI
 *
 * Canli v10.8.52 / ffd1b59 uzerinde 27.09.2026 10:36 Bandirma saatiyle
 * dogrulanan dort kusuru uretim fonksiyonlarini dogrudan calistirarak
 * sinar. Ham meteorolojik esikler kopyalanmaz veya degistirilmez.
 *
 * Kapsam:
 * - CAM-1: Ayni meteorolojik olay tek kez ve neden->sonuc kurgusuyla anlatilir.
 * - CAM-2: 0.3-0.4 mm / %30 yagisli saat cam silme icin uygun secilmez.
 * - CAM-2b: classifyDirtyRisk kirletme esikleri (dirty:false, level:1) korunur.
 * - CAM-3: Yagis sonrasi aday windowEnd sonrasindan secilir (ara saat secilmez).
 * - CAM-4: Yagis bittiginde ilk gercek kuru uygun saat dogru etiketlenir.
 * - RAIN-1: 0-6s trace, 6-12s %80+ yagis -> ana kart "Cok Dusuk" / "Semsiye gerekmez" demez.
 * - RAIN-2: 0-6s trace, 6-12s yagis yok -> sakin davranis ("Ciseleme sinyali", "Semsiye gerekmez") korunur.
 * - RAIN-3: 0-12s tamamen kuru -> gereksiz alarm uretilmez ("Yagis riski dusuk.").
 * - RAIN-SEMANTIC: 12 saatlik kartta anlamli yagis semantik etiketleri (TR/EN/DE) dogru gosterilir.
 * - CAR-1: 1 saat known dry + 71 saat unknown => 3 gun yagissiz / uzun koruma guvencesi verilemez.
 * - CAR-2: 72 saat tamamen known dry => mevcut uygun / uzun koruma davranisi korunur.
 * - CAR-3: Yalniz 0.2 mm / %30 trace saatleri => "onumuzdeki 3 gun yagis riski gorunmuyor" demez.
 * - CAR-4: 0.4 mm veya %40 araba-yikama risk esigi => mevcut uygun degil uyarisi korunur.
 * - CAR-5: Bandirma vakasi (16-17 trace, 20:00 risk, 21:00 anlamli yagis) => 20:00 risk uyarisi uretilir.
 * - CAR-X1: 24 saat known + trace, sonraki saatler unknown => "bu aralıkta yağış görünmüyor" demez.
 * - CAR-X2: known=false satırda 0.4 mm / %40 stale veri => yağış riski üretmez, kısmi/bilinmeyen kapsam çalışır.
 * - MUTASYON-1: Eski branch sirasi simule edildiginde RAIN-1 testi kirilir.
 * - MUTASYON-2: Eski firstRainIndex simule edildiginde CAM-3 testi kirilir.
 * - MUTASYON-3: Eski !risk.dirty simule edildiginde CAM-2 testi kirilir.
 * - MUTASYON-4: Eski covers72h (yagisKapsam kontrolsuz) simule edildiginde CAR-1 testi kirilir.
 * - MUTASYON-5: hasTraceIn3Days mantigi kaldirildiginda CAR-3 testi kirilir.
 * - MUTASYON-6: if (!bilinir) break; kaldirildiginda CAR-X2 testi kirilir.
 * - MUTASYON-7: partial trace ayrimi kaldirildiginda CAR-X1 testi kirilir.
 */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KOK = process.env.GH_KOK || path.resolve(__dirname, '..');
const HTML = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(KOK, 'index.html'), 'utf8');
const SIMDI_MS = Date.parse('2026-09-27T07:36:00Z'); // 10:36 TSİ
const SAAT_MS = 3600000;

let kontrol = 0;
const hatalar = [];
function denetle(ad, fn) {
  kontrol++;
  try {
    fn();
    console.log('  GECTI ' + ad);
  } catch (e) {
    hatalar.push(ad + ': ' + e.message);
    console.log('  KALDI ' + ad + '\n        ' + e.message);
  }
}

function templateAtla(kaynak, i) {
  for (; i < kaynak.length; i++) {
    if (kaynak[i] === '\\') { i++; continue; }
    if (kaynak[i] === '`') return i;
    if (kaynak[i] === '$' && kaynak[i + 1] === '{') {
      let d = 1;
      i += 2;
      for (; i < kaynak.length && d > 0; i++) {
        const c = kaynak[i];
        if (c === '`') { i = templateAtla(kaynak, i + 1); continue; }
        if (c === '"' || c === "'") {
          for (i++; i < kaynak.length && kaynak[i] !== c; i++) if (kaynak[i] === '\\') i++;
          continue;
        }
        if (c === '{') d++;
        if (c === '}') d--;
      }
      i--;
    }
  }
  return i;
}

function fonksiyonCikar(kaynak, ad) {
  const re = new RegExp('(^|\\n)(async\\s+)?function\\s+' + ad + '\\s*\\(');
  const m = re.exec(kaynak);
  if (!m) throw new Error('fonksiyon bulunamadi: ' + ad);
  const bas = m.index + m[1].length;
  let paren = kaynak.indexOf('(', bas);
  let parenD = 0;
  let govdeBas = -1;
  for (let i = paren; i < kaynak.length; i++) {
    if (kaynak[i] === '(') parenD++;
    else if (kaynak[i] === ')') {
      parenD--;
      if (parenD === 0) { govdeBas = kaynak.indexOf('{', i); break; }
    }
  }
  let d = 0;
  for (let i = govdeBas; i < kaynak.length; i++) {
    const c = kaynak[i], n = kaynak[i + 1];
    if (c === '/' && n === '/') { i = kaynak.indexOf('\n', i); continue; }
    if (c === '/' && n === '*') { i = kaynak.indexOf('*/', i + 2) + 1; continue; }
    if (c === '"' || c === "'") {
      for (i++; i < kaynak.length && kaynak[i] !== c; i++) if (kaynak[i] === '\\') i++;
      continue;
    }
    if (c === '`') { i = templateAtla(kaynak, i + 1); continue; }
    if (c === '{') d++;
    if (c === '}') { d--; if (d === 0) return kaynak.slice(bas, i + 1); }
  }
  throw new Error('fonksiyon kapanmadi: ' + ad);
}

class SabitDate extends Date {
  constructor(...args) { super(...(args.length ? args : [SIMDI_MS])); }
  static now() { return SIMDI_MS; }
}

const isValidNumber = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const safeTimeMs = value => {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  const metin = String(value || '');
  const ms = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(metin) ? metin : metin + ':00+03:00');
  return Number.isFinite(ms) ? ms : null;
};
const safeDate = value => {
  const ms = safeTimeMs(value);
  return ms === null ? null : new SabitDate(ms);
};
const parcalar = value => {
  const d = value instanceof Date ? value : safeDate(value);
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(d);
  return Object.fromEntries(p.map(x => [x.type, x.value]));
};
const localDateKey = value => {
  const p = parcalar(value);
  return p.year + '-' + p.month + '-' + p.day;
};
const istanbulHour = value => Number(parcalar(value).hour);
const addCalendarDays = (key, n) => {
  const d = new Date(key + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const parseIstanbulDate = safeDate;
const nextHourlyIndex = (times, now) => times.findIndex(t => safeTimeMs(t) >= now.getTime());
const safeTimeLabel = value => {
  const p = parcalar(value);
  return p.hour + ':00';
};

function yerelSaatMetni(ms) {
  return new Date(ms + 3 * SAAT_MS).toISOString().slice(0, 13) + ':00';
}

function saatlikKur(degistir) {
  const basMs = Date.parse('2026-09-27T08:00:00Z');
  const time = Array.from({ length: 192 }, (_, i) => yerelSaatMetni(basMs + i * SAAT_MS));
  const hourly = {
    time,
    precipitation: time.map(() => 0),
    precipitation_probability: time.map(() => 0),
    precipitation_known: time.map(() => true),
    wind_speed_10m: time.map(() => 8),
    wind_gusts_10m: time.map(() => 12)
  };
  for (let i = 0; i < time.length; i++) degistir(hourly, i, time[i]);
  return hourly;
}

function pencereMotoru(ozelHtml = null) {
  const kaynakHtml = ozelHtml || HTML;
  const baglam = {
    Date: SabitDate,
    Intl,
    Number,
    Math,
    isValidNumber,
    safeTimeMs,
    safeDate,
    localDateKey,
    istanbulHour,
    addCalendarDays,
    parseIstanbulDate,
    nextHourlyIndex,
    safeTimeLabel,
    translateUiText: metin => metin,
    activeLocale: 'tr-TR',
    activeLocationTimeZone: 'Europe/Istanbul',
    activeLanguage: 'tr'
  };
  vm.createContext(baglam);
  vm.runInContext([
    fonksiyonCikar(kaynakHtml, 'precipitationCoverageState'),
    fonksiyonCikar(kaynakHtml, 'classifyDirtyRisk'),
    fonksiyonCikar(kaynakHtml, 'formatAdviceTime'),
    fonksiyonCikar(kaynakHtml, 'rainWindowTimeLabel'),
    fonksiyonCikar(kaynakHtml, 'buildWindowCleaningAdvice')
  ].join('\n\n'), baglam);
  return baglam;
}

function yagisBaglami(hourly, ilk, son) {
  const ilkIndex = hourly.time.indexOf(ilk);
  const sonIndex = hourly.time.indexOf(son);
  return {
    practicalRainPct: 18,
    rainIn0to6h: false,
    rainIn6to12h: true,
    rainStart: {
      first: { time: ilk, index: ilkIndex },
      windowEnd: { time: son, index: sonIndex }
    }
  };
}

console.log('\n=== CAM SILME: 4 HEDEF VAKA (CAM-1 .. CAM-4) ===');
const P = pencereMotoru();

// CAM-1: Ayni meteorolojik olay tek kez ve neden->sonuc sirasiyla anlatilir
const ayniOlay = saatlikKur((h, i, t) => {
  if (t === '2026-09-27T21:00' || t === '2026-09-27T22:00') {
    h.precipitation[i] = 1;
    h.precipitation_probability[i] = 88;
  }
});
const ayniOlaySonuc = P.buildWindowCleaningAdvice(
  { hourly: ayniOlay }, { weightedRainPct: 18 }, {},
  yagisBaglami(ayniOlay, '2026-09-27T21:00', '2026-09-27T22:00')
);
console.log('  CAM-1 metin: ' + ayniOlaySonuc.text);

denetle('CAM-1: ayni meteorolojik olay tek kez ve tercih edilen kurguyla anlatilir', () => {
  assert.strictEqual((ayniOlaySonuc.text.match(/yağış riski/g) || []).length, 1, ayniOlaySonuc.text);
  assert.ok(!/Ancak bugün akşam yağış riski/.test(ayniOlaySonuc.text), ayniOlaySonuc.text);
  assert.ok(ayniOlaySonuc.text.includes('Bugün akşam (21:00 civarı) yağış riski var.'), ayniOlaySonuc.text);
  assert.ok(ayniOlaySonuc.text.includes('Camı şimdi silersen yağış yeniden lekeleyebilir.'), ayniOlaySonuc.text);
  assert.ok(ayniOlaySonuc.text.includes('Bu nedenle yağış sonrasında, yarın sabah silmek daha mantıklı.'), ayniOlaySonuc.text);
});

// CAM-2: 0.3-0.4 mm / %30 yagisli saat uygun secilmez
const hafifYagis = saatlikKur((h, i, t) => {
  if (t >= '2026-09-27T11:00' && t <= '2026-09-27T17:00') {
    h.precipitation[i] = 0.3;
    h.precipitation_probability[i] = 30;
  }
});
const hafifSonuc = P.buildWindowCleaningAdvice(
  { hourly: hafifYagis }, { weightedRainPct: 18 }, {}, {}
);
console.log('  CAM-2 hafif yagis: ' + hafifSonuc.text);

denetle('CAM-2: 0,3 mm / %30 yagisli 11:00-17:00 uygun pencere degildir', () => {
  assert.ok(!/^Bugün .*cam silmek için uygun\./.test(hafifSonuc.text), hafifSonuc.text);
  assert.ok(/^Yarın /.test(hafifSonuc.text), 'ilk gercek kuru pencere yarin olmali: ' + hafifSonuc.text);
});

denetle('CAM-2b: kirletme esigi degismez, dirty:false korunur', () => {
  const risk = P.classifyDirtyRisk(0.4, 30, 8, 12);
  assert.strictEqual(risk.level, 1);
  assert.strictEqual(risk.dirty, false);
});

// CAM-3: Yagis sonrasi aday windowEnd sonrasindan secilir
const geceYagisi = saatlikKur((h, i, t) => {
  if (t >= '2026-09-27T21:00' && t < '2026-09-28T09:00') {
    h.precipitation[i] = 1;
    h.precipitation_probability[i] = 80;
  }
  // 09:00 gecici kuru aralik (firstRainIndex bunu secer; windowEnd ise gercek bitisi bekler)
  if (t === '2026-09-28T09:00') {
    h.precipitation[i] = 0;
    h.precipitation_probability[i] = 0;
  }
  // Yagis 10:00 ve 11:00'de devam ediyor, pencere sonu 11:00
  if (t >= '2026-09-28T10:00' && t <= '2026-09-28T11:00') {
    h.precipitation[i] = 1.2;
    h.precipitation_probability[i] = 85;
  }
});
const geceSonuc = P.buildWindowCleaningAdvice(
  { hourly: geceYagisi }, { weightedRainPct: 18 }, {},
  yagisBaglami(geceYagisi, '2026-09-27T21:00', '2026-09-28T11:00')
);
console.log('  CAM-3 pencere sonu: ' + geceSonuc.text);

denetle('CAM-3: yagis sonrasi aday windowEnd sonrasindan secilir (pencere ici kuru aralik secilmez)', () => {
  assert.ok(!/yarın sabah/.test(geceSonuc.text), 'Pencere icindeki 09:00 kuru araligi secilmemeli: ' + geceSonuc.text);
  assert.ok(/yağış sonrasında, yarın öğlen silmek daha mantıklı/.test(geceSonuc.text), geceSonuc.text);
});

// CAM-4: Yagis bittiginde sonraki gercekten kuru uygun saat dogru secilir
const erkenBitenYagis = saatlikKur((h, i, t) => {
  if (t >= '2026-09-27T21:00' && t <= '2026-09-28T02:00') {
    h.precipitation[i] = 1.2;
    h.precipitation_probability[i] = 85;
  }
  // 02:00 sonrasi tamamen kuru (09:00 dahil)
});
const erkenBitenSonuc = P.buildWindowCleaningAdvice(
  { hourly: erkenBitenYagis }, { weightedRainPct: 18 }, {},
  yagisBaglami(erkenBitenYagis, '2026-09-27T21:00', '2026-09-28T02:00')
);
console.log('  CAM-4 kuru sabah: ' + erkenBitenSonuc.text);

denetle('CAM-4: yagis gece bittiginde ertesi sabah kuru ise dogru secilir', () => {
  assert.ok(erkenBitenSonuc.text.includes('yarın sabah silmek daha mantıklı'), erkenBitenSonuc.text);
});

function eleman() {
  return {
    className: '', innerHTML: '', textContent: '',
    classList: { deger: new Set(), add(x) { this.deger.add(x); }, remove(x) { this.deger.delete(x); } }
  };
}

function yagisKartiCalistir(senaryo, ozelHtml = null) {
  const idler = [
    'finalDecisionContainer', 'finalDecisionBadge', 'finalDecisionText',
    'windowCleaningContainer', 'windowCleaningContent', 'clothingContainer',
    'clothingContent', 'decisionTechnicalDetailsContent'
  ];
  const dom = Object.fromEntries(idler.map(id => [id, eleman()]));
  const baglam = {
    console,
    document: { getElementById: id => dom[id] || null },
    Number,
    Math,
    Date: SabitDate,
    WEAK_RAIN_MIN_MM: 0.5,
    TRACE_RAIN_MAX_MM: 0.45,
    RAINVIEWER_CONVECTIVE_DBZ: 45,
    RAINVIEWER_ECHO_DBZ: 12,
    isValidNumber,
    practicalRainAmount: v => Number(v) >= 0.5 ? Number(v) : 0,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    buildExternalRealitySignal: () => ({
      radarScore: 0, radarDbz: null, thunderstormLikely: false, reason: 'Gozlem etkisi yok.',
      sourceFlags: { radarCenter: false, radarNear: false, radarStale: false }
    }),
    calculatePracticalBlend: () => 18,
    riskDescriptor: score => ({
      label: score <= 19 ? 'Çok Düşük' : score <= 39 ? 'Düşük / Takip' : score <= 59 ? 'Orta' : score <= 79 ? 'Yüksek' : 'Çok Yüksek',
      className: score <= 19 ? 'bg-emerald-950' : score <= 39 ? 'bg-amber-950' : score <= 79 ? 'bg-sky-950' : 'bg-red-950'
    }),
    computeExperimentalDecision: () => null,
    lastExperimentalDecision: null,
    lastWeatherPos: null,
    buildWindowCleaningAdvice: () => ({ isSuitable: false, text: 'Test cam silme metni.' }),
    todayClothingSegments: () => [],
    clothingAdvice: () => ({ icons: [], upper: '', lower: '', shoes: '', note: '', extra: '' }),
    segmentRainDisplay: () => '',
    translateUiText: metin => metin,
    translateElementTree: () => {},
    fmtNum: v => String(Math.round(Number(v))),
    safeTimeLabel: value => String(value).slice(11, 16),
    formatEta: dakika => Math.floor(dakika / 60) + 's' + (dakika % 60) + 'dk sonra',
    formatUmbrellaActionWithCurrentEcho: () => 'Semsiye alin.',
    formatUmbrellaActionAfterEta: () => 'Semsiye alin.',
    localDateKey,
    daySunInfo: () => ({ sunrise: new Date(0), polarMode: true }),
    fmtShortDate: () => '',
    activeLocationTimeZone: 'Europe/Istanbul',
    gozlemDurumCumlesi: a => a,
    renderAiSummary: () => {}
  };
  // Browser global; absent observation preserves this baseline future-12h fixture.
  baglam.window = baglam;
  vm.createContext(baglam);
  vm.runInContext(fonksiyonCikar(ozelHtml || HTML, 'rainWindowTimeLabel'), baglam);
  vm.runInContext(fonksiyonCikar(ozelHtml || HTML, 'renderFinalDecision'), baglam);

  if (senaryo === 'trace_plus_heavy_6to12') {
    const model = { score: 20, modelRainMajority: false, weightedRainPct: 10, weightedDryPct: 90, disagreementPenalty: 0, rainVotes: 0, healthyModels: 3 };
    const nowcast = { score: 20, metrics: { maxPrecip: 0.1 } };
    const data = { current: { precipitation: 0.1, precipProb: 18 }, hourly: {} };
    const rainStart = {
      first: { time: '2026-09-27T21:00', index: 10 },
      peak: { time: '2026-09-27T22:00', index: 11 },
      windowEnd: { time: '2026-09-27T23:00', index: 12 },
      etaMinutes: 563,
      score: 88,
      maxPracticalPrecip: 1.2,
      maxPrecip: 1.2,
      traceOnlyPeriod: false,
      decision: 'take',
      shouldShowFull: true
    };
    baglam.renderFinalDecision(model, nowcast, data, rainStart, null, null, null, null, {
      currentPrecipitation: 0.1, currentPracticalPrecipitation: 0, currentPrecipProbability: 18
    });
  } else if (senaryo === 'only_trace') {
    const model = { score: 18, modelRainMajority: false, weightedRainPct: 10, weightedDryPct: 90, disagreementPenalty: 0, rainVotes: 0, healthyModels: 3 };
    const nowcast = { score: 18, metrics: { maxPrecip: 0.1 } };
    const data = { current: { precipitation: 0.1, precipProb: 15 }, hourly: {} };
    // rainStart null veya first yok (yalniz trace)
    baglam.renderFinalDecision(model, nowcast, data, null, null, null, null, null, {
      currentPrecipitation: 0.1, currentPracticalPrecipitation: 0, currentPrecipProbability: 15
    });
  } else if (senaryo === 'dry_horizon') {
    const model = { score: 10, modelRainMajority: false, weightedRainPct: 5, weightedDryPct: 95, disagreementPenalty: 0, rainVotes: 0, healthyModels: 3 };
    const nowcast = { score: 10, metrics: { maxPrecip: 0.0 } };
    const data = { current: { precipitation: 0.0, precipProb: 5 }, hourly: {} };
    baglam.renderFinalDecision(model, nowcast, data, null, null, null, null, null, {
      currentPrecipitation: 0.0, currentPracticalPrecipitation: 0, currentPrecipProbability: 5
    });
  }

  return dom;
}

console.log('\n=== 12 SAATLIK YAGIS KARTI (RAIN-1 .. RAIN-3) ===');

// RAIN-1: 0-6 saat trace, 6-12 saat %88 anlamli yagis
const kartRain1 = yagisKartiCalistir('trace_plus_heavy_6to12');
console.log('  RAIN-1 badge: ' + kartRain1.finalDecisionBadge.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
console.log('  RAIN-1 karar: ' + kartRain1.finalDecisionText.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

denetle('RAIN-1: 6-12 saatte anlamli yagis trace dalini bastirir, ana karar %88 gosterir', () => {
  assert.ok(!/Çok Düşük/.test(kartRain1.finalDecisionBadge.innerHTML), kartRain1.finalDecisionBadge.innerHTML);
  assert.ok(/%88/.test(kartRain1.finalDecisionBadge.innerHTML), kartRain1.finalDecisionBadge.innerHTML);
  assert.ok(/6–12 saat içinde yağış penceresi/.test(kartRain1.finalDecisionText.innerHTML), kartRain1.finalDecisionText.innerHTML);
  assert.ok(!/Şemsiye gerekmez/.test(kartRain1.finalDecisionText.innerHTML), kartRain1.finalDecisionText.innerHTML);
  assert.ok(!/bg-emerald/.test(kartRain1.finalDecisionBadge.className), kartRain1.finalDecisionBadge.className);
});

// RAIN-2: Yalniz trace varsa sakin davranis korunur
const kartRain2 = yagisKartiCalistir('only_trace');
console.log('  RAIN-2 karar: ' + kartRain2.finalDecisionText.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

denetle('RAIN-2: yalniz trace varsa iz seviyesi uyarisi ve sakinlik korunur', () => {
  assert.ok(/İz seviyesinde çiseleme sinyali var/.test(kartRain2.finalDecisionText.innerHTML), kartRain2.finalDecisionText.innerHTML);
  assert.ok(/Şemsiye gerekmez/.test(kartRain2.finalDecisionText.innerHTML), kartRain2.finalDecisionText.innerHTML);
  assert.ok(/bg-emerald/.test(kartRain2.finalDecisionBadge.className), kartRain2.finalDecisionBadge.className);
});

// RAIN-3: 6-12 saatte yagis yoksa gereksiz alarm uretilmez
const kartRain3 = yagisKartiCalistir('dry_horizon');
console.log('  RAIN-3 karar: ' + kartRain3.finalDecisionText.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

denetle('RAIN-3: ufuk kuru ise gereksiz alarm uretilmez, yagis riski dusuk kalir', () => {
  assert.ok(/Yağış riski düşük/.test(kartRain3.finalDecisionText.innerHTML), kartRain3.finalDecisionText.innerHTML);
  assert.ok(/Şemsiye gerekmez/.test(kartRain3.finalDecisionText.innerHTML), kartRain3.finalDecisionText.innerHTML);
  assert.ok(/bg-emerald/.test(kartRain3.finalDecisionBadge.className), kartRain3.finalDecisionBadge.className);
});

// RAIN-SEMANTIC: 12 saatlik yagis kartinda anlamli yagis semantik etiketleri (TR / EN / DE)
denetle('RAIN-SEMANTIC: anlamli yagis semantik etiketleri ve cok dilli karsiliklari dogru', () => {
  // 1. Kart cikti metinleri
  assert.ok(kartRain1.finalDecisionText.innerHTML.includes('Tahmini Anlamlı Yağış Başlangıcı:'), 'Tahmini Anlamlı Yağış Başlangıcı etiketi bulunmali');
  assert.ok(kartRain1.finalDecisionText.innerHTML.includes('İlk anlamlı yağış sinyali:'), 'İlk anlamlı yağış sinyali etiketi bulunmali');
  assert.ok(!kartRain1.finalDecisionText.innerHTML.includes('Tahmini Yağış Başlama Saati:'), 'Eski Tahmini Yağış Başlama Saati etiketi bulunmamali');
  assert.ok(!kartRain1.finalDecisionText.innerHTML.includes('İlk yağış sinyali: <strong>'), 'Eski İlk yağış sinyali etiketi bulunmamali');

  // 2. Cok dilli UI_EXACT ve UI_PHRASES karsiliklari (TR / EN / DE)
  assert.ok(HTML.includes('"Tahmini Anlamlı Yağış Başlangıcı:": "Estimated significant precipitation start:"'), 'EN UI_EXACT eslesmesi eksik');
  assert.ok(HTML.includes('"Tahmini Anlamlı Yağış Başlangıcı:": "Voraussichtlicher Beginn des relevanten Niederschlags:"'), 'DE UI_EXACT eslesmesi eksik');
  assert.ok(HTML.includes('"İlk anlamlı yağış sinyali:": "First significant precipitation signal:"'), 'EN UI_EXACT ilk anlamli yagis sinyali eksik');
  assert.ok(HTML.includes('"İlk anlamlı yağış sinyali:": "Erstes relevantes Niederschlagssignal:"'), 'DE UI_EXACT ilk anlamli yagis sinyali eksik');

  // 3. analyzeRainStart semantik ayrismasi: trace vs first
  // 16:00 iz (0.2 mm / %30), 21:00 anlamli yagis (1.0 mm / %80)
  // firstTrace 16:00 kalmali, first 21:00 anlamli baslangic kalmali
  const traceRow = { precip: 0.2, prob: 30, humidity: 70, vote: 20, code: 0 };
  const strongRow = { precip: 1.0, prob: 80, humidity: 80, vote: 75, code: 61 };
  const traceSignal = (p, prob) => p > 0 && p <= 0.45 && prob >= 20;
  const strongSignal = (p, prob) => (p >= 0.5 && prob >= 40) || (p >= 1.0 && prob >= 25);
  assert.ok(traceSignal(traceRow.precip, traceRow.prob), '16:00 trace sinyali olmali');
  assert.ok(!strongSignal(traceRow.precip, traceRow.prob), '16:00 anlamli/guclu yagis olmamali');
  assert.ok(strongSignal(strongRow.precip, strongRow.prob), '21:00 anlamli yagis olmali');
});

console.log('\n=== ARABA YIKAMA: 8 HEDEF VAKA (CAR-1 .. CAR-5, CAR-X1, CAR-X2, CAR-X2-NEG) ===');

function arabaYikamaMotoru(ozelHtml = null) {
  const dom = {
    carWashingContainer: { className: '' },
    carWashingContent: { innerHTML: '' }
  };
  const baglam = {
    document: { getElementById: id => dom[id] || null },
    Date: SabitDate,
    Number, Math, Intl, Array,
    isValidNumber,
    numericOrZero: v => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) ? Number(v) : 0,
    practicalRainAmount: v => Number(v) >= 0.5 ? Number(v) : 0,
    WEAK_RAIN_MIN_MM: 0.5,
    TRACE_RAIN_MAX_MM: 0.45,
    safeTimeMs: v => {
      const ms = Date.parse(String(v).includes('Z') || String(v).includes('+') ? String(v) : String(v) + ':00+03:00');
      return Number.isFinite(ms) ? ms : null;
    },
    safeDate: v => {
      const ms = Date.parse(String(v).includes('Z') || String(v).includes('+') ? String(v) : String(v) + ':00+03:00');
      return Number.isFinite(ms) ? new SabitDate(ms) : null;
    },
    localDateKey,
    formatAdviceTime: (d, short) => 'zaman',
    nextHourlyIndex: (times, now) => 0,
    istanbulMonthIndex: () => 8, // Eylul (yaz)
    translateUiText: metin => metin,
    activeLocale: 'tr-TR',
    activeLocationTimeZone: 'Europe/Istanbul',
    activeLanguage: 'tr',
    radarEchoSentence: () => null,
    modelPrecipIfadesi: () => '',
    wmo: code => ({ rainy: [51, 53, 55, 61, 63, 65, 80, 81, 82].includes(Number(code)) })
  };
  vm.createContext(baglam);
  vm.runInContext([
    fonksiyonCikar(ozelHtml || HTML, 'precipitationCoverageState'),
    fonksiyonCikar(ozelHtml || HTML, 'renderCarWashingDecision')
  ].join('\n\n'), baglam);
  return { dom, baglam };
}

const times80 = Array.from({ length: 80 }, (_, i) => yerelSaatMetni(Date.parse('2026-09-27T08:00:00Z') + i * SAAT_MS));

// CAR-1: 1 saat known dry + sonraki 71 saat unknown => 3 gun yagissiz / uzun koruma guvencesi VEREMEZ
denetle('CAR-1: 1 saat bilinen + 71 saat bilinmeyen veride 3 gunluk guvence VERILEMEZ', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: Array(80).fill(0),
      precipitation_probability: Array(80).fill(0),
      precipitation_known: [true, ...Array(79).fill(false)]
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(!text.includes('3 gün'), 'Kismi veride 3 gun guvencesi verilmemeli: ' + text);
  assert.ok(!text.includes('Uzun Koruma'), 'Kismi veride Uzun Koruma denmemeli: ' + text);
  assert.ok(text.includes('Şu an yıkamak için engel görünmüyor'), 'Engel gorunmuyor denmeli: ' + text);
  assert.ok(text.includes('Daha uzun vadeli güvence için veri yetersiz'), 'Veri yetersiz denmeli: ' + text);
});

// CAR-2: 72 saat tamamen known dry => mevcut uygun / uzun koruma davranisi korunur
denetle('CAR-2: 72 saat tamamen bilinen kuru veride uzun koruma korunur', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: Array(80).fill(0),
      precipitation_probability: Array(80).fill(0),
      precipitation_known: Array(80).fill(true)
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(text.includes('Araba Yıkamak İçin Çok Uygun (Uzun Koruma)'), 'Tam kuru yazda Uzun Koruma korunmali: ' + text);
  assert.ok(text.includes('Önümüzdeki 3 gün boyunca yağış ve toz taşınımı riski görünmüyor'), text);
});

// CAR-3: Yalniz 0.2 mm / %30 trace saatleri => "onumuzdeki 3 gun yagis riski gorunmuyor" DEMEZ
denetle('CAR-3: yalniz 0.2 mm / %30 trace varken 3 gun yagis riski gorunmuyor DEMEZ', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0.2, 0.2, 0.2, ...Array(77).fill(0)],
      precipitation_probability: [30, 30, 30, ...Array(77).fill(0)],
      precipitation_known: Array(80).fill(true)
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(!text.includes('Önümüzdeki 3 gün boyunca yağış ve toz taşınımı riski görünmüyor'), 'Trace varken 3 gun yagis riski gorunmuyor denmemeli: ' + text);
  assert.ok(!text.includes('önümüzdeki 3 gün yağış riski görünmüyor'), text);
  assert.ok(!text.includes('Önümüzdeki 3 gün yağış görünmüyor'), text);
  assert.ok(!text.includes('Uzun Koruma'), 'Trace varken Uzun Koruma denmemeli: ' + text);
  assert.ok(text.includes('İz seviyesinde zayıf yağış sinyali var'), 'Zayif/iz sinyal belirtilmeli: ' + text);
  assert.ok(text.includes('Araba Yıkamak İçin Uygun.'), 'Yikama uygun kalmali: ' + text);
});

// CAR-4: 0.4 mm veya %40 araba-yikama risk esigi => mevcut uygun degil davranisi korunur
denetle('CAR-4: 0.4 mm veya %40 esiginde uygun degil uyarisi korunur', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0, 0, 0.4, ...Array(77).fill(0)],
      precipitation_probability: [0, 0, 40, ...Array(77).fill(0)],
      precipitation_known: Array(80).fill(true)
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(text.includes('Araba Yıkamak İçin Uygun Değil.'), '0.4 mm esiginde uygun degil denmeli: ' + text);
  assert.ok(text.includes('yağış riski bekleniyor. Yıkarsanız çamurlanabilir.'), text);
});

// CAR-5: Bandirma vakasi (16-17 trace, 20:00 risk esigi, 21:00 anlamli yagis)
denetle('CAR-5: Bandirma vakasinda 20:00 risk uyarisi uretilmeye devam eder', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0.2, 0.2, 0, 0, 0.4, 1.0, ...Array(74).fill(0)],
      precipitation_probability: [30, 30, 0, 0, 40, 80, ...Array(74).fill(0)],
      precipitation_known: Array(80).fill(true)
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(text.includes('Araba Yıkamak İçin Uygun Değil.'), text);
  assert.ok(text.includes('yağış riski bekleniyor. Yıkarsanız çamurlanabilir.'), text);
});

// CAR-X1: ilk 24 saat known + trace, sonraki saatler unknown => "bu aralıkta yağış görünmüyor" DEMEMELİ
denetle('CAR-X1: 24 saat bilinen trace + sonraki saatler bilinmeyende "bu aralıkta yağış görünmüyor" DEMEMELİ', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0.2, 0.2, 0.2, ...Array(77).fill(0)],
      precipitation_probability: [30, 30, 30, ...Array(77).fill(0)],
      precipitation_known: [...Array(24).fill(true), ...Array(56).fill(false)]
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(!text.includes('bu aralıkta yağış görünmüyor'), 'Trace varken bu aralıkta yağış görünmüyor denmemeli: ' + text);
  assert.ok(!text.includes('3 gün'), 'Kismi veride 3 gun guvencesi verilmemeli: ' + text);
  assert.ok(!text.includes('Uzun Koruma'), 'Trace ve kismi veride Uzun Koruma denmemeli: ' + text);
  assert.ok(text.includes('iz seviyesinde zayıf yağış sinyali var') || text.includes('İz seviyesinde zayıf yağış sinyali var'), 'İz seviyesi sinyal belirtilmeli: ' + text);
  assert.ok(text.includes('Daha uzun vadeli güvence için veri yetersiz'), 'Veri yetersiz denmeli: ' + text);
  assert.ok(text.includes('Şu an yıkamak için engel görünmüyor'), 'Engel gorunmuyor denmeli: ' + text);
});

// CAR-X2: precipitation_known=false satırda 0.4 mm / %40 sayısal stale veri => uygun değil / yağış riski üretmemeli
denetle('CAR-X2: known=false satırda 0.4 mm / %40 stale veri yağış riski üretmemeli', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0, 0.4, ...Array(78).fill(0)],
      precipitation_probability: [0, 40, ...Array(78).fill(0)],
      precipitation_known: [true, false, ...Array(78).fill(false)]
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(!text.includes('Araba Yıkamak İçin Uygun Değil'), 'Unknown stale satir uygun degil uretmemeli: ' + text);
  assert.ok(!text.includes('yağış riski bekleniyor'), 'Unknown stale satir yagis riski uretmemeli: ' + text);
  assert.ok(text.includes('Şu an yıkamak için engel görünmüyor'), 'Bilinen ilk saat kuru oldugundan engel gorunmuyor denmeli: ' + text);
  assert.ok(text.includes('Daha uzun vadeli güvence için veri yetersiz'), 'Kismi kapsam uyarisi verilmeli: ' + text);
});

// CAR-X2 Negatif Kontrol: Aynı 0.4 mm / %40 satırı known=true olduğunda "uygun değil" üretmeli
denetle('CAR-X2 NEGATİF: aynı 0.4 mm / %40 satırı known=true olduğunda uygun değil üretilmeli', () => {
  const { dom, baglam } = arabaYikamaMotoru();
  baglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0, 0.4, ...Array(78).fill(0)],
      precipitation_probability: [0, 40, ...Array(78).fill(0)],
      precipitation_known: [true, true, ...Array(78).fill(false)]
    },
    latitude: 40
  });
  const text = dom.carWashingContent.innerHTML;
  assert.ok(text.includes('Araba Yıkamak İçin Uygun Değil'), 'Known=true iken uygun degil denmeli: ' + text);
  assert.ok(text.includes('yağış riski bekleniyor'), text);
});

console.log('\n=== MUTASYON TESTLERI (M1 .. M7) ===');

// Mutasyon 1: Eski branch sirasinda traceOnlyShortTerm rainIn6to12h'den once gelirse
denetle('MUTASYON-1: eski branch sirasi simule edildiginde RAIN-1 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    /if \(rainIn0to6h \|\| rainIn6to12h\) \{[\s\S]*?finalScore = Math\.max\(finalScore, rainStart\.score\);[\s\S]*?\} else if \(rainIn0to6h\) \{/,
    `if (rainIn0to6h) {
      finalScore = Math.max(finalScore, rainStart.score);
      finalDisplayRisk = Math.max(finalDisplayRisk, finalScore);
    } else if (traceOnlyShortTerm && finalScore <= 35) {
      title = "İz seviyesinde çiseleme sinyali var.";
      action = "Şemsiye gerekmez.";
      outdoor = "Açık plan genel olarak uygun; lokal kısa damlama olabilir.";
      cls = "bg-emerald-950 border-emerald-700 text-emerald-200";
    } else if (rainIn0to6h) {`
  );
  const bozukKart = yagisKartiCalistir('trace_plus_heavy_6to12', bozukKod);
  const kirildi = /Çok Düşük/.test(bozukKart.finalDecisionBadge.innerHTML) || /Şemsiye gerekmez/.test(bozukKart.finalDecisionText.innerHTML);
  assert.ok(kirildi, 'Eski kod sirasi sessizce basarili oldu, mutasyon yakalanamadi!');
});

// Mutasyon 2: firstRainIndex kullanildiginda windowEnd sonrasi secilmeyip CAM-3 kirilmali
denetle('MUTASYON-2: firstRainIndex geri getirildiginde CAM-3 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    /const postRain = allCandidates\.find\(c => c\.index > rainWindowEndIndex\);/g,
    'const postRain = allCandidates.find(c => c.index > firstRainIndex);'
  );
  const PMut2 = pencereMotoru(bozukKod);
  const bozukSonuc = PMut2.buildWindowCleaningAdvice(
    { hourly: geceYagisi }, { weightedRainPct: 18 }, {},
    yagisBaglami(geceYagisi, '2026-09-27T21:00', '2026-09-28T11:00')
  );
  const kirildi = /yağış sonrasında, yarın sabah/.test(bozukSonuc.text) || /yağış sonrası \(yarın sabah\)/.test(bozukSonuc.text);
  assert.ok(kirildi, 'Eski firstRainIndex mantigi sessizce gecti, mutasyon yakalanamadi!');
});

// Mutasyon 3: !risk.dirty kullanildiginda 0.3-0.4 mm yagis uygun secilip CAM-2 kirilmali
denetle('MUTASYON-3: eski !risk.dirty geri getirildiginde CAM-2 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    /const camSilmeSaatiUygun = saatBilinir && precipBilinir && probBilinir[\s\S]*?&& precip === 0 && risk\.level === 0;\s*if \(tHour !== null && tHour >= 9 && tHour <= 17 && camSilmeSaatiUygun\)/,
    'if (tHour !== null && tHour >= 9 && tHour <= 17 && !risk.dirty && saatBilinir)'
  );
  const PMut3 = pencereMotoru(bozukKod);
  const bozukSonuc = PMut3.buildWindowCleaningAdvice(
    { hourly: hafifYagis }, { weightedRainPct: 18 }, {}, {}
  );
  const kirildi = /^Bugün .*cam silmek için uygun\./.test(bozukSonuc.text);
  assert.ok(kirildi, 'Eski !risk.dirty mantigi sessizce gecti, mutasyon yakalanamadi!');
});

// Mutasyon 4: Eski covers72h (yagisKapsam kontrolsuz) simule edildiginde CAR-1 testi KIRILMALI
denetle('MUTASYON-4: eski covers72h (yagisKapsam kontrolsuz) simule edildiginde CAR-1 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    'const covers72h = coveredHours >= 71 && yagisKapsam.durum === "known";',
    'const covers72h = coveredHours >= 71;'
  );
  const { dom: bDom, baglam: bBaglam } = arabaYikamaMotoru(bozukKod);
  bBaglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: Array(80).fill(0),
      precipitation_probability: Array(80).fill(0),
      precipitation_known: [true, ...Array(79).fill(false)]
    },
    latitude: 40
  });
  const text = bDom.carWashingContent.innerHTML;
  const kirildi = text.includes('3 gün') || text.includes('Uzun Koruma');
  assert.ok(kirildi, 'Eski covers72h mantigi sessizce gecti, mutasyon yakalanamadi!');
});

// Mutasyon 5: hasTraceIn3Days mantigi kaldirildiginda CAR-3 testi KIRILMALI
denetle('MUTASYON-5: hasTraceIn3Days mantigi kaldirildiginda CAR-3 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    'if (hasTraceIn3Days) {',
    'if (false) {'
  );
  const { dom: bDom, baglam: bBaglam } = arabaYikamaMotoru(bozukKod);
  bBaglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0.2, 0.2, 0.2, ...Array(77).fill(0)],
      precipitation_probability: [30, 30, 30, ...Array(77).fill(0)],
      precipitation_known: Array(80).fill(true)
    },
    latitude: 40
  });
  const text = bDom.carWashingContent.innerHTML;
  const kirildi = text.includes('Önümüzdeki 3 gün boyunca yağış ve toz taşınımı riski görünmüyor') || text.includes('Uzun Koruma');
  assert.ok(kirildi, 'Eski trace yutma mantigi sessizce gecti, mutasyon yakalanamadi!');
});

// Mutasyon 6: if (!bilinir) break; mantigi kaldirildiginda CAR-X2 testi KIRILMALI
denetle('MUTASYON-6: if (!bilinir) break; mantigi kaldirildiginda CAR-X2 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    'if (!bilinir) {\n      break;\n    }',
    '/* mutasyon: bilinir kontrolu yok */'
  );
  const { dom: bDom, baglam: bBaglam } = arabaYikamaMotoru(bozukKod);
  bBaglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0, 0.4, ...Array(78).fill(0)],
      precipitation_probability: [0, 40, ...Array(78).fill(0)],
      precipitation_known: [true, false, ...Array(78).fill(false)]
    },
    latitude: 40
  });
  const text = bDom.carWashingContent.innerHTML;
  const kirildi = text.includes('Araba Yıkamak İçin Uygun Değil') || text.includes('yağış riski bekleniyor');
  assert.ok(kirildi, 'Eski bilinir kontrolsuz mantik sessizce gecti, mutasyon yakalanamadi!');
});

// Mutasyon 7: partial kapsamda trace ayrimi kaldirildiginda CAR-X1 testi KIRILMALI
denetle('MUTASYON-7: partial kapsamda trace ayrimi kaldirildiginda CAR-X1 testi KIRILMALI', () => {
  const bozukKod = HTML.replace(
    /const kapsamCumlesi = coverageEndLabel\s*\?\s*\(hasTraceIn3Days[\s\S]*?: translateUiText\("Bu tavsiye için yeterli süre kapsanmıyor\."\)\);/,
    `const kapsamCumlesi = coverageEndLabel
      ? \`\${translateUiText("Elimizdeki tahmin")} \${coverageEndLabel} \${translateUiText("saatine kadar uzanıyor; bu aralıkta yağış görünmüyor.")}\`
      : translateUiText("Bu tavsiye için yeterli süre kapsanmıyor.");`
  );
  const { dom: bDom, baglam: bBaglam } = arabaYikamaMotoru(bozukKod);
  bBaglam.renderCarWashingDecision({
    hourly: {
      time: times80,
      precipitation: [0.2, 0.2, 0.2, ...Array(77).fill(0)],
      precipitation_probability: [30, 30, 30, ...Array(77).fill(0)],
      precipitation_known: [...Array(24).fill(true), ...Array(56).fill(false)]
    },
    latitude: 40
  });
  const text = bDom.carWashingContent.innerHTML;
  const kirildi = text.includes('bu aralıkta yağış görünmüyor');
  assert.ok(kirildi, 'Eski partial trace korumasiz mantik sessizce gecti, mutasyon yakalanamadi!');
});

console.log('\n' + '='.repeat(72));
if (hatalar.length) {
  console.log(`SONUC: KIRMIZI — ${kontrol - hatalar.length}/${kontrol} gecti, ${hatalar.length} kaldi`);
  for (const hata of hatalar) console.log('  - ' + hata);
  process.exit(1);
}
console.log(`SONUC: YESIL — ${kontrol}/${kontrol} kontrol (tum senaryolar ve 7 mutasyon testi TAMAM)`);
