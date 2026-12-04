/* v10.7.71 — kaynak sınıfı, coverage ve monotonluk sözleşmesi. */
const fs = require('node:fs');
const path = require('node:path');
const R = require('../reality-precip.js');

let pass = 0;
const fail = [];
function check(name, condition, detail = '') {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ''}`);
}

function raw(source, state, extra = {}) {
  return {
    kaynak: source,
    durum: state,
    mmSaat: state === 'WET' ? 4 : 0,
    kalite: source === 'h40b' ? 50 : null,
    yasDakika: 3,
    kapsam: 'in_coverage',
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: state === 'WET',
      islakNoktaSayisi: state === 'WET' ? 7 : 0, cevreIslakOrani: state === 'WET' ? 0.78 : 0 },
    ...extra
  };
}

// A — direct radar WET + satellite DRY: A kazanır.
const aWet = R.adaptor(raw('eccc', 'WET', {
  dogrudanTeyit: { durum: R.DOGRUDAN_TEYIT.WET, kaynaklar: ['eccc'] }
}));
const bDry = R.adaptor(raw('h40b', 'DRY', {
  dogrudanTeyit: { durum: R.DOGRUDAN_TEYIT.NO_COVERAGE, kaynaklar: [] }
}));
let resolved = R.kanitHiyerarsisiCoz([bDry, aWet]);
check('A direct radar WET, B satellite DRY tarafından veto edilemez',
  resolved.wet === true && resolved.evidenceLevel === 'A' && resolved.selected.source === 'eccc',
  JSON.stringify(resolved));

// B — direct radar WET + satellite NEARBY_WET: A korunur.
const bNearby = R.adaptor(raw('h40b', 'NEARBY_WET', {
  uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: false,
    islakNoktaSayisi: 1, cevreIslakOrani: 0.11 },
  dogrudanTeyit: { durum: R.DOGRUDAN_TEYIT.NO_COVERAGE, kaynaklar: [] }
}));
resolved = R.kanitHiyerarsisiCoz([bNearby, aWet]);
check('A direct radar WET, B NEARBY_WET yanında korunur',
  resolved.wet === true && resolved.evidenceLevel === 'A', JSON.stringify(resolved));
check('NEARBY_WET merkez için kuru oyu değildir', bNearby.wet === null && bNearby.nearbyWet === true,
  JSON.stringify(bNearby));

// C — doğrudan radar kapsamı yok + satellite DRY: uydu kuru olabilir, doğrudan
// teyit ise açıkça NO_DIRECT_COVERAGE kalır.
const cRaw = R._dogrudanTeyitEkle(raw('h40b', 'DRY'), ['h40b', 'h63'], []);
const c = R.adaptor(cRaw);
check('B satellite DRY, yer radarı kuru teyidine dönüşmez',
  c.wet === false && c.evidenceLevel === 'B' && c.directConfirmation === 'NO_DIRECT_COVERAGE',
  JSON.stringify(c));

// D — satellite WET + yer radarı yok: B sınıfıyla ve sınırlı hero yetkisiyle görünür.
const d = R.adaptor(raw('h40b', 'WET', {
  dogrudanTeyit: { durum: R.DOGRUDAN_TEYIT.NO_COVERAGE, kaynaklar: [] }
}));
const dHero = R.heroKanitiniCoz(d, { modelPrecipMm: 0, externalOccurrence: false });
check('Yer radarı yokken destekli satellite WET kullanılabilir',
  dHero && dHero.kind === 'satellite_wet' && dHero.seviye === 'B' && dHero.solid === true,
  JSON.stringify(dHero));
const weakSpatialWet = R.adaptor(raw('h40b', 'WET', {
  mmSaat: 0.1,
  uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true,
    islakNoktaSayisi: 2, cevreIslakOrani: 0.22 },
  dogrudanTeyit: { durum: R.DOGRUDAN_TEYIT.NO_COVERAGE, kaynaklar: [] }
}));
const weakSpatialHero = R.heroKanitiniCoz(weakSpatialWet, { modelPrecipMm: 0.62, externalOccurrence: false });
check('B merkez WET + eşzamanlı model izi, zayıf komşulukta da temkinli hero yetkisi alır',
  weakSpatialHero && weakSpatialHero.kind === 'satellite_wet' && weakSpatialHero.seviye === 'B',
  JSON.stringify(weakSpatialHero));

// Doğruyol: B NEARBY_WET + model izi, exact-WET değil yakın-çevre hero'sudur.
const dogruyolHero = R.heroKanitiniCoz(bNearby, { modelPrecipMm: 0.3, externalNearby: true });
check('Doğruyol sınıfı nearby transition olarak görünür',
  dogruyolHero && dogruyolHero.kind === 'nearby_transition' && dogruyolHero.solid === false && dogruyolHero.nearbyOnly === true,
  JSON.stringify(dogruyolHero));

// P2 — dış kaynağın yağış-yakın / thunder-yakın / thunder-konumda sinyalleri
// ayrı eksenlerdir. WTTR'nin çevrilmiş açıklaması "nearby" sözcüğünü kaybetse
// bile ham açıklama uzamsal niteliği korur.
check('Dış kanıt semantiği çözücüsü mevcut', typeof R.disKanitSemantiginiCoz === 'function');
if (typeof R.disKanitSemantiginiCoz === 'function') {
  const patchy = R.disKanitSemantiginiCoz({
    rawDescription: 'Patchy rain nearby',
    description: 'Bölgesel yağış ifadesi',
    decisionAllowed: true
  });
  check('A: patchy rain nearby precipitation-nearby açar',
    patchy.precipNearby === true, JSON.stringify(patchy));
  check('A: patchy rain nearby thunder açmaz',
    patchy.thunderNearby === false && patchy.thunderAtLocation === false, JSON.stringify(patchy));

  const thunderNear = R.disKanitSemantiginiCoz({
    rawDescription: 'Thunderstorm nearby', decisionAllowed: true
  });
  check('B: thunder nearby yalnız thunderNearby açar',
    thunderNear.thunderNearby === true && thunderNear.thunderAtLocation === false,
    JSON.stringify(thunderNear));

  const thunderHere = R.disKanitSemantiginiCoz({
    rawDescription: 'Thunderstorm at the location', decisionAllowed: true
  });
  check('F: konumdaki thunder kanıtı at-location kalır',
    thunderHere.thunderNearby === false && thunderHere.thunderAtLocation === true,
    JSON.stringify(thunderHere));

  const quarantined = R.disKanitSemantiginiCoz({
    rawDescription: 'Patchy rain nearby', decisionAllowed: false
  });
  check('Sağlık kapısından geçmeyen dış metin nearby kanıtı üretmez',
    quarantined.precipNearby === false && quarantined.thunderNearby === false,
    JSON.stringify(quarantined));
}

// Entegrasyon kilidi: hero precipitation-nearby bağlamını thunder boolean'ı
// üzerinden değil ayrı precipNearby sinyalinden almalıdır.
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
// v10.7.74: çağrı `return ...` yerine `const hero = ...` biçimine geçti
// (KURAL B kapsam kapısı sonucu filtreliyor). Kilit ÇAĞRI BİÇİMİNİ değil,
// argüman sözleşmesini korumalıdır; bu yüzden atama biçiminden bağımsız.
const heroCall = html.match(/api\.heroKanitiniCoz\(a, \{[\s\S]*?\n\s*\}\);/)?.[0] || '';
check('P2 wiring: hero externalNearby ayrı precipNearby sinyalinden beslenir',
  /externalNearby:\s*precipNearby\b/.test(heroCall), heroCall.replace(/\s+/g, ' ').slice(0, 240));
check('P2 wiring: hero externalNearby thunderNearbyOnly üzerinden beslenmez',
  !/externalNearby:\s*thunderNearbyOnly\b/.test(heroCall), heroCall.replace(/\s+/g, ' ').slice(0, 240));

// E/F — radar reflectivity kendi başına thunder kanıtı değildir; gerçek
// lightning/thunder zinciri varsa yükseltme mümkündür.
const noThunder = R.thunderKanitiniCoz({ modelThunder: false, externalThunder: false, lightningObserved: false });
check('Radar WET bağlamında ayrı thunder kanıtı yoksa thunder yok', noThunder.kind === 'NONE');
const nearbyThunder = R.thunderKanitiniCoz({ externalThunder: true, externalNearby: true });
check('Nearby thunder konumda thunder değildir', nearbyThunder.kind === 'EXTERNAL_NEARBY' && nearbyThunder.atLocation === false);
const modelAndNearbyThunder = R.thunderKanitiniCoz({ modelThunder: true, externalThunder: true, externalNearby: true });
check('Mevcut model thunder riski nearby dış tanıkla exact thunder olmaz',
  modelAndNearbyThunder.kind === 'MODEL_RISK' && modelAndNearbyThunder.atLocation === false);
for (const phrase of ['Thunderstorm nearby', 'Yakınlarda gökgürültülü fırtına', 'Gewitter in der Nähe']) {
  check(`Yakın çevre niteliği dil bağımsız korunur: ${phrase}`,
    R.yakinCevreNitelemesiVar(phrase) === true);
}
check('Konumda thunder ifadesi nearby değildir',
  R.yakinCevreNitelemesiVar('Konumda gök gürültülü sağanak') === false);
const directThunder = R.thunderKanitiniCoz({ lightningObserved: true });
check('Geçerli yıldırım gözlemi thunder hero yetkisi sağlayabilir',
  directThunder.kind === 'DIRECT_LIGHTNING' && directThunder.atLocation === true);

// UNKNOWN/STALE/SOURCE_ERROR/OUT_OF_COVERAGE kuru değildir.
for (const state of ['UNKNOWN', 'STALE', 'SOURCE_ERROR', 'OUT_OF_COVERAGE']) {
  const adapter = R.adaptor(raw('h40b', state));
  check(`${state} kuru değildir`, adapter.wet === null, JSON.stringify(adapter));
}

// G — güvenilir WET eklemek her baseline'da monoton kalır.
for (const baseline of [10,20,30,40,50,60,70,80,90]) {
  for (const adapter of [aWet, d]) {
    const contribution = R.deneyselKatki(adapter, 0);
    const merged = R.birlestir(baseline, contribution, adapter);
    check(`WET monotonicity ${adapter.source} baseline ${baseline}`,
      merged.value >= baseline, JSON.stringify({baseline, contribution, merged}));
  }
}

if (fail.length) {
  console.error(`precip evidence hierarchy v10.7.71: FAIL (${pass} pass / ${fail.length} fail)`);
  for (const item of fail) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`precip evidence hierarchy v10.7.71: PASS (${pass} assertions)`);
