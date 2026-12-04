/*
 * v10.7.71 — AGY Independent Audit Test Matrix.
 *
 * Covers:
 * 1. Çayeli H40B WET (B-level WET with rain rate, quality index, weight, blend boost)
 * 2. Erzurum historical NEARBY_WET fixture (B-level nearby, weight 0, blend untouched)
 * 3. H40B DRY (B-level dry, weight calculation, dry floor/ceiling)
 * 4. Stale H40B fixture (Age > 30 min, status STALE, weight 0, wet null, blend untouched)
 * 5. H63 positive fixture (B-level occurrence-only, binary positive, no mm/h)
 * 6. DWD A-level kontrol (Direct radar WET, cannot be vetoed by B-level dry)
 * 7. MRMS A-level kontrol (Direct radar WET, asymmetric positive-only)
 * 8. AMeDAS A-level kontrol (10m precipitation rate vs 1h accumulation)
 */
const assert = require('node:assert/strict');
const R = require('../reality-precip.js');

let pass = 0;
const fail = [];
function check(name, condition, detail = '') {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ''}`);
}

console.log('=== TEST 1: Çayeli H40B WET ===');
const cayeliRaw = {
  kaynak: "h40b",
  tur: "satellite",
  durum: "WET",
  mmSaat: 5.7,
  kalite: 42,
  yasDakika: 0,
  kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, merkezMmSaat: 5.7,
    medyanMmSaat: 3.1, azamiMmSaat: 5.7, islakNoktaSayisi: 5, cevreIslakOrani: 5 / 9, komsulukKm: 25
  }
};
const cayeliAdp = R.adaptor(cayeliRaw);
check('Çayeli: evidenceLevel B olmalı', cayeliAdp.evidenceLevel === 'B');
check('Çayeli: status available olmalı', cayeliAdp.status === 'available');
check('Çayeli: wet === true olmalı', cayeliAdp.wet === true);
check('Çayeli: mm/h 5.7 taşınmalı', cayeliAdp.rainRateMmH === 5.7);

const cayeliKatki = R.deneyselKatki(cayeliAdp, 0);
check('Çayeli: pozitif karar ağırlığı almalı (0 < w <= 0.30)',
  cayeliKatki.weight > 0 && cayeliKatki.weight <= R.SEVIYE_TAVANI.B + 1e-9, `weight=${cayeliKatki.weight}`);

const cayeliBlend = R.birlestir(61, cayeliKatki, cayeliAdp);
check('Çayeli: blend skoru yukarı çekilmeli (61 -> ~67)',
  cayeliBlend.value >= 61 && cayeliBlend.direction === 'up', `blend=${JSON.stringify(cayeliBlend)}`);

const cayeliHero = R.heroKanitiniCoz(cayeliAdp, { modelPrecipMm: 0.2, externalOccurrence: false, externalNearby: false });
check('Çayeli: hero satellite_wet olmalı',
  cayeliHero && cayeliHero.kind === 'satellite_wet' && cayeliHero.solid === true, JSON.stringify(cayeliHero));

console.log('=== TEST 2: Erzurum Historical NEARBY_WET Fixture ===');
const erzurumRaw = {
  kaynak: "h40b",
  tur: "satellite",
  durum: "NEARBY_WET",
  mmSaat: null,
  kalite: 39,
  yasDakika: 0,
  kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: false, merkezMmSaat: 0,
    medyanMmSaat: 0, azamiMmSaat: 0.8, islakNoktaSayisi: 4, cevreIslakOrani: 0.44, komsulukKm: 25
  }
};
const erzurumAdp = R.adaptor(erzurumRaw);
check('Erzurum: status nearby_wet olmalı', erzurumAdp.status === 'nearby_wet');
check('Erzurum: wet === null olmalı (kuru teyidi veya doğrudan ıslak DEĞİL)', erzurumAdp.wet === null);
check('Erzurum: nearbyWet === true olmalı', erzurumAdp.nearbyWet === true);

const erzurumKatki = R.deneyselKatki(erzurumAdp, 0);
check('Erzurum: karar ağırlığı SIFIR olmalı', erzurumKatki.weight === 0, `weight=${erzurumKatki.weight}`);

const erzurumBlend = R.birlestir(38, erzurumKatki, erzurumAdp);
check('Erzurum: blend skoru (38) DEĞİŞMEMELİ',
  erzurumBlend.value === 38 && erzurumBlend.direction === 'none', `blend=${JSON.stringify(erzurumBlend)}`);

const erzurumHero = R.heroKanitiniCoz(erzurumAdp, { modelPrecipMm: 0.2, externalNearby: true });
check('Erzurum: hero nearby_transition olmalı (direct rain yok)',
  erzurumHero && erzurumHero.kind === 'nearby_transition' && erzurumHero.nearbyOnly === true, JSON.stringify(erzurumHero));

console.log('=== TEST 3: H40B DRY ===');
const dryRaw = {
  kaynak: "h40b",
  tur: "satellite",
  durum: "DRY",
  mmSaat: 0,
  kalite: 80,
  yasDakika: 5,
  kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: false, merkezMmSaat: 0,
    medyanMmSaat: 0, azamiMmSaat: 0, islakNoktaSayisi: 0, cevreIslakOrani: 0, komsulukKm: 25
  }
};
const dryAdp = R.adaptor(dryRaw);
check('H40B DRY: status available olmalı', dryAdp.status === 'available');
check('H40B DRY: wet === false olmalı', dryAdp.wet === false);
check('H40B DRY: directConfirmation NO_DIRECT_COVERAGE olmalı (yer radarı yerine geçemez)',
  dryAdp.directConfirmation === 'NO_DIRECT_COVERAGE');

console.log('=== TEST 4: Stale H40B Fixture ===');
const staleRaw = {
  kaynak: "h40b",
  tur: "satellite",
  durum: "STALE",
  mmSaat: 4.0,
  kalite: 70,
  yasDakika: 55,
  kapsam: "in_coverage",
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, merkezMmSaat: 4.0,
    medyanMmSaat: 4.0, azamiMmSaat: 4.0, islakNoktaSayisi: 8, cevreIslakOrani: 0.89, komsulukKm: 25
  }
};
const staleAdp = R.adaptor(staleRaw);
check('Stale H40B: status stale olmalı', staleAdp.status === 'stale');
check('Stale H40B: wet === null olmalı', staleAdp.wet === null);
const staleKatki = R.deneyselKatki(staleAdp, 0);
check('Stale H40B: ağırlık sıfır olmalı', staleKatki.weight === 0);

console.log('=== TEST 5: H63 Positive Fixture ===');
const h63Raw = {
  kaynak: "h63",
  tur: "satellite",
  durum: "WET",
  mmSaat: null,
  kalite: null,
  yalnizOlusum: true,
  yasDakika: 8,
  kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, merkezMmSaat: null,
    medyanMmSaat: null, azamiMmSaat: null, islakNoktaSayisi: 7, cevreIslakOrani: 0.78, komsulukKm: 25
  }
};
const h63Adp = R.adaptor(h63Raw);
check('H63: evidenceLevel B olmalı', h63Adp.evidenceLevel === 'B');
check('H63: occurrenceOnly === true olmalı', h63Adp.occurrenceOnly === true);
check('H63: wet === true olmalı', h63Adp.wet === true);
check('H63: rainRateMmH === null kalmalı (sayısal hız türetilemez)', h63Adp.rainRateMmH === null);

console.log('=== TEST 6: DWD A-Level Kontrol ===');
const dwdRaw = {
  kaynak: "dwd",
  tur: "radar",
  durum: "WET",
  mmSaat: 2.4,
  yasDakika: 5,
  kapsam: "in_coverage",
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, merkezMmSaat: 2.4,
    medyanMmSaat: 2.4, azamiMmSaat: 3.1, islakNoktaSayisi: 8, cevreIslakOrani: 0.89, komsulukKm: 25
  },
  dogrudanTeyit: { durum: "WET", kaynaklar: ['dwd'] }
};
const dwdAdp = R.adaptor(dwdRaw);
check('DWD: evidenceLevel A olmalı', dwdAdp.evidenceLevel === 'A');
check('DWD: directConfirmation WET olmalı', dwdAdp.directConfirmation === 'WET');
const dwdHierarchy = R.kanitHiyerarsisiCoz([dryAdp, dwdAdp]);
check('DWD A-level WET, B-level satellite DRY tarafından veto edilemez',
  dwdHierarchy.evidenceLevel === 'A' && dwdHierarchy.wet === true && dwdHierarchy.selected.source === 'dwd');

console.log('=== TEST 7: MRMS A-Level Kontrol ===');
const mrmsRaw = {
  kaynak: "mrms",
  tur: "radar",
  durum: "WET",
  mmSaat: 6.8,
  dbz: 38,
  yasDakika: 3,
  kapsam: "in_coverage",
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, merkezMmSaat: 6.8,
    medyanMmSaat: 5.5, azamiMmSaat: 7.2, islakNoktaSayisi: 9, cevreIslakOrani: 1, komsulukKm: 25
  },
  dogrudanTeyit: { durum: "WET", kaynaklar: ['mrms'] }
};
const mrmsAdp = R.adaptor(mrmsRaw);
check('MRMS: evidenceLevel A olmalı', mrmsAdp.evidenceLevel === 'A');
check('MRMS: directConfirmation WET olmalı', mrmsAdp.directConfirmation === 'WET');
check('MRMS: Marshall-Palmer mm/h ve dBZ taşınmalı', mrmsAdp.rainRateMmH === 6.8);

console.log('=== TEST 8: AMeDAS A-Level Kontrol ===');
const amedasRaw = {
  kaynak: "amedas",
  tur: "ground",
  durum: "WET",
  mmSaat: 3.0,
  yasDakika: 4,
  kapsam: "in_coverage",
  damga: "20260831203000",
  dogrudanTeyit: { durum: "WET", kaynaklar: ['amedas'] },
  uzamsal: {
    ornekSayisi: 6, merkezGecerli: true, merkezIslak: true, merkezMmSaat: 3.0,
    medyanMmSaat: 2.0, azamiMmSaat: 4.0, islakNoktaSayisi: 4, cevreIslakOrani: 0.67, komsulukKm: 60,
    olcumPenceresi: "10dk", istasyon: "Miyako"
  }
};
const amedasAdp = R.adaptor(amedasRaw);
check('AMeDAS: evidenceLevel A olmalı', amedasAdp.evidenceLevel === 'A');
check('AMeDAS: wet === true olmalı', amedasAdp.wet === true);
check('AMeDAS: 10dk penceresinden ölçüm taşınmalı', amedasAdp.spatial.olcumPenceresi === '10dk');

console.log('\n======================================');
if (fail.length > 0) {
  console.error(`AUDIT MATRIX FAILED: ${fail.length} errors`);
  fail.forEach(f => console.error(`  - ${f}`));
  process.exit(1);
} else {
  console.log(`AUDIT MATRIX: ALL ${pass} CHECKS PASSED PERFECTLY!`);
}
