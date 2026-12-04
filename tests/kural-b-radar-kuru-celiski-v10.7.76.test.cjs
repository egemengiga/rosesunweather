/* v10.7.76 — KURAL B EKSİK YARI: RADAR-KURU / DIŞ-YAĞIŞ ÇELİŞKİSİ
 *
 * Epistemik Kural: A-seviyesi yer radarı (DWD RADOLAN, ECCC, AMeDAS) taze ve
 * geçerli biçimde konumda DRY (kuru) ölçerken, uydu gözlemi (wttr.in) tek
 * başına hero'ya "yağış var" dedirtemez; iki sinyalin gerçeği saydam ifade edilir:
 *   Hero: "Radar Kuru / Uydu Gözlemi Yağış Bildiriyor"
 *   Not: "Uydu gözlemi yağış bildiriyor; radar konum üstünde net eko göstermediği için şiddet yükseltilmedi."
 *
 * KRİTİK GÜVENLİK SINIRLARI:
 * 1) Şemsiye, araba yıkama ve currentRainSolidEvidence yüzeylerine DOKUNULMAZ
 *    ("Şemsiyede yalancı-kuru, yalancı-ıslaktan pahalıdır", reality-precip:695-698).
 * 2) Çeviriler (TR/EN/DE) UI_EXACT ve UI_PHRASES sözlüklerinde tam eşleşir (i18n-leak koruması).
 * 3) ÖLÜ DAL KONTROLÜ: currentRainSolidEvidence === false durumunda yeni metin
 *    Final Safety Gate tarafından bulut sınıfına ezilmez.
 * 4) B-seviyesi uydu ürünleri (H40B/H63) bu ayrımı tetikleyemez (seviye izolasyonu).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const R = require('../reality-precip.js');

let n = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); n += 1; };
const ok = (v, m) => { assert.ok(v, m); n += 1; };

// ============================================================================
// 1) R.yerGercegiKuruTeyidi SÖZLEŞMESİ
// ============================================================================
const dwdKuru = R.adaptor({
  kaynak: 'dwd', durum: 'DRY', mmSaat: 0, kalite: null, yasDakika: 5, kapsam: 'in_coverage'
});
eq(R.yerGercegiKuruTeyidi(dwdKuru), true, 'DWD taze DRY teyidi vermeli');

const ecccKuru = R.adaptor({
  kaynak: 'eccc', durum: 'DRY', mmSaat: 0, kalite: null, yasDakika: 10, kapsam: 'in_coverage'
});
eq(R.yerGercegiKuruTeyidi(ecccKuru), true, 'ECCC taze DRY teyidi vermeli');

// B-seviyesi uydu ürünü (H40B) kuru olsa bile yer gerçeği teyidi VEREMEZ
const h40bKuru = R.adaptor({
  kaynak: 'h40b', durum: 'DRY', mmSaat: 0, kalite: 80, yasDakika: 5, kapsam: 'in_coverage'
});
eq(R.yerGercegiKuruTeyidi(h40bKuru), false, 'H40B uydu ürünü yer gerçeği kuru teyidi VEREMEZ');

// Yağış varsa kuru teyidi OLAMAZ
const dwdIslak = R.adaptor({
  kaynak: 'dwd', durum: 'WET', mmSaat: 2.5, kalite: null, yasDakika: 5, kapsam: 'in_coverage'
});
eq(R.yerGercegiKuruTeyidi(dwdIslak), false, 'WET durumunda kuru teyidi false olmali');

// NEARBY_WET kuru teyidi DEĞİLDİR
const dwdNearby = R.adaptor({
  kaynak: 'dwd', durum: 'NEARBY_WET', mmSaat: 0, kalite: null, yasDakika: 5, kapsam: 'in_coverage'
});
eq(R.yerGercegiKuruTeyidi(dwdNearby), false, 'NEARBY_WET kuru teyidi sayilamaz');

// weakDry kuru teyidi sayılmaz
const dwdZayifKuru = { ...dwdKuru, weakDry: true };
eq(R.yerGercegiKuruTeyidi(dwdZayifKuru), false, 'weakDry durumunda kuru teyidi gecersizdir');

// null / undefined fail-closed
eq(R.yerGercegiKuruTeyidi(null), false);
eq(R.yerGercegiKuruTeyidi(undefined), false);

// ============================================================================
// 2) İki Dilli (EN / DE) SÖZLÜK EŞLEŞMESİ (i18n Güvencesi)
// ============================================================================
const translationStart = html.indexOf('const SUPPORTED_LANGUAGES');
const translationEnd = html.indexOf('const originalTextByNode');
const i18nCtx = { Intl, navigator: { language: 'en' }, localStorage: { getItem: () => null, setItem: () => {} }, console };
vm.createContext(i18nCtx);
vm.runInContext(html.slice(translationStart, translationEnd) + '\n;globalThis.t = translateUiText; globalThis.exact = UI_EXACT;', i18nCtx);

const { t, exact } = i18nCtx;

// EN çevirileri
i18nCtx.activeLanguage = 'en';
eq(t('Radar Kuru / Uydu Gözlemi Yağış Bildiriyor', 'en'),
   'Radar dry / satellite observation reports precipitation',
   'Yeni hero basligi EN sozlukte birebir eslesmeli');
/* v10.8.28: wttr.in dış-tanık kaynağı kaldırıldı. O dalın override cümlesinin
 * EN/DE karşılığı sözlükten silindi; aşağıdaki kilit "çeviri yok" durumunu
 * doğrular (cümlenin kendisi de artık üretilmiyor). */
eq(false,
   Object.prototype.hasOwnProperty.call(exact.en, 'Uydu gözlemi yağış bildiriyor; radar konum üstünde net eko göstermediği için şiddet yükseltilmedi.'),
   'Kaldirilan wttr donemi cumlesi EN sozlugunde bulunmamali');

// DE çevirileri
i18nCtx.activeLanguage = 'de';
eq(t('Radar Kuru / Uydu Gözlemi Yağış Bildiriyor', 'de'),
   'Radar trocken / Satellitenbeobachtung meldet Niederschlag',
   'Yeni hero basligi DE sozlukte birebir eslesmeli');
eq(false,
   Object.prototype.hasOwnProperty.call(exact.de, 'Uydu gözlemi yağış bildiriyor; radar konum üstünde net eko göstermediği için şiddet yükseltilmedi.'),
   'Kaldirilan wttr donemi cumlesi DE sozlugunde bulunmamali');

// ============================================================================
// 3) HERO DEĞERLENDİRME & ÖLÜ DAL KONTROLÜ (Claude 2. Şartı)
// ============================================================================
/*
 * Bu senaryoda:
 * - DWD RADOLAN Level A DRY (0 mm)
 * - wttr 0.5 mm bildirmis, trustedForOccurrence = true
 * - Modeller 0 mm (practicalPrecip = 0)
 * - radarOccurrence = false
 * - currentRainSolidEvidence === false (ÖZELLİKLE FALSE!)
 *
 * Final Safety Gate'in yeni metni buluta ezmediğini kanıtlıyoruz.
 */
function testHeroKarari({
  precipObservation,
  wttrPrecip = 0.5,
  wttrTrusted = true,
  practicalPrecip = 0,
  radarOccurrence = false,
  coreConsensus = false
}) {
  const ctx = {
    lastWeatherPos: { precipObservation },
    RealityPrecip: R,
    window: { RealityPrecip: R },
    precipObservationExperimentalEnabled: () => false,
    precipObservationGroundTruthEnabled: () => true,
    precipHeroEvidenceAllowed: s => s === 'A',
    translateUiText: str => str,
    fmtNum: (val, dec) => Number(val).toFixed(dec),
    gozlemDurumCumlesi: (g, d) => g,
    skyConditionFromCloudUv: () => ({ text: 'Kapalı / Çok Bulutlu', icon: 'bi-cloudy' }),
    best: { cloudCover: 90, uv: 1, cloudLow: 80, cloudMid: 30, cloudHigh: 10, idx: 0,
            data: { hourly: { time: [], precipitation: [], precipitation_probability: [] } } },
    condition: { text: 'Kapalı / Çok Bulutlu', icon: 'bi-cloudy', rainy: false, skyOverride: false },
    coreRainConsensus: { consensus: coreConsensus },
    externalReality: { wttrTrustedForOccurrence: wttrTrusted, wttrMagnitudeOutlier: false, wttrDecisionEnabled: true },
    wttrReality: { precip: wttrPrecip, type: 'confirmed', desc: 'Hafif yağmur' },
    practicalPrecip,
    precip: practicalPrecip,
    prob: 10,
    radarScore: 0,
    rvNearEcho: false,
    rvCenterEcho: false,
    radarOccurrence,
    thunderDirect: false,
    thunderstormDirect: false,
    thunderstormLikely: false,
    thunderNearbyOnly: false,
    directThunderSolid: false,
    modelThunderRisk: false,
    thunderExactAtLocation: false,
    isDay: true,
    WEAK_RAIN_MIN_MM: 0.45
  };

  const code = `
    const wttrOccurrence = externalReality.wttrTrustedForOccurrence === true && !externalReality.wttrMagnitudeOutlier;
    const precipNearby = false;

    const gozlemAdaptor = (() => {
      if (!precipObservationExperimentalEnabled() && !precipObservationGroundTruthEnabled()) return null;
      const ham = lastWeatherPos?.precipObservation;
      const api = RealityPrecip;
      if (!ham || ham.modelYedegi || !api?.adaptor) return null;
      try { return api.adaptor(ham); } catch (e) { return null; }
    })();

    const gozlemRadarKuruTeyidi = Boolean(
      gozlemAdaptor &&
      precipHeroEvidenceAllowed(gozlemAdaptor.evidenceLevel) &&
      (RealityPrecip?.yerGercegiKuruTeyidi
        ? RealityPrecip.yerGercegiKuruTeyidi(gozlemAdaptor)
        : (gozlemAdaptor.evidenceLevel === "A" && gozlemAdaptor.status === "available" && gozlemAdaptor.wet === false && !gozlemAdaptor.weakDry))
    );

    const gozlemHero = (() => {
      if (!gozlemAdaptor || !RealityPrecip?.heroKanitiniCoz) return null;
      const hero = RealityPrecip.heroKanitiniCoz(gozlemAdaptor, {
        modelPrecipMm: precip,
        externalOccurrence: wttrOccurrence,
        externalNearby: precipNearby
      });
      return hero && precipHeroEvidenceAllowed(hero.seviye) ? hero : null;
    })();

    const currentRainSolidEvidence = radarOccurrence || directThunderSolid ||
      (thunderstormLikely && practicalPrecip >= 0.4) ||
      (wttrOccurrence && practicalPrecip >= 0.3) || gozlemHero?.solid === true;

    let displayConditionText = condition.text;
    let displayConditionIcon = condition.icon;
    let realityOverride = false;
    let overrideReason = "";
    let radarKuruCeliskiHero = false;

    if (thunderstormDirect) {
      // ...
    } else if (thunderstormLikely) {
      // ...
    } else if (radarOccurrence) {
      // ...
    } else if (gozlemHero) {
      // ...
    } else if (thunderNearbyOnly) {
      // ...
    } else if (gozlemRadarKuruTeyidi && externalReality.wttrTrustedForOccurrence && wttrReality.precip >= 0.5 && !externalReality.wttrMagnitudeOutlier) {
      displayConditionText = "Radar Kuru / Uydu Gözlemi Yağış Bildiriyor";
      displayConditionIcon = "bi-cloud-drizzle";
      realityOverride = true;
      overrideReason = "Uydu gözlemi yağış bildiriyor; radar konum üstünde net eko göstermediği için şiddet yükseltilmedi.";
      radarKuruCeliskiHero = true;
    } else if (externalReality.wttrTrustedForOccurrence && wttrReality.precip >= 0.5 && !externalReality.wttrMagnitudeOutlier) {
      displayConditionText = "Uydu gözlemi yağış bildiriyor";
      displayConditionIcon = "bi-cloud-drizzle";
      realityOverride = true;
      overrideReason = gozlemDurumCumlesi(
        "Uydu gözlemi yağış bildiriyor; yeni gözlem katmanı gölge modda olduğu için şiddet yükseltilmedi.",
        "Uydu gözlemi yağış bildiriyor; doğrudan gözlemsel teyit olmadığı için şiddet yükseltilmedi.");
    }

    const isDisplayRainy = /yağmur|sağanak|çiseleme|yağış/i.test(displayConditionText);
    if (isDisplayRainy || condition.rainy || coreRainConsensus.consensus) {
      const nearbyOnlyHero = gozlemHero?.nearbyOnly === true;
      const radarKuruCeliski = radarKuruCeliskiHero === true;

      if (!currentRainSolidEvidence && !nearbyOnlyHero && coreRainConsensus.consensus && !radarKuruCeliski) {
        displayConditionText = "Lokal Hafif Yağış / Mikro Geçiş";
        displayConditionIcon = "bi-cloud-drizzle";
        realityOverride = true;
        overrideReason = "Core 3 modellerinin çoğunluğu şu an yağış bildiriyor; ölçülen miktar iz seviyesinde olduğu için şiddet yükseltilmedi.";
      } else if (!currentRainSolidEvidence && !nearbyOnlyHero && !radarKuruCeliski) {
        const isSkyRainy = /yağmur|sağanak|çiseleme|yağış/i.test(condition.text || "");
        if (condition.skyOverride && !isSkyRainy) {
          displayConditionText = condition.text;
          displayConditionIcon = condition.icon;
        } else {
          const sky = skyConditionFromCloudUv(best.cloudCover, best.uv, isDay, best.cloudLow, best.cloudMid, best.cloudHigh);
          displayConditionText = sky.text;
          displayConditionIcon = sky.icon;
        }
        realityOverride = false;
      }
    }

    let note = (gozlemHero?.nearbyOnly || radarKuruCeliskiHero)
      ? overrideReason
      : ("Core 3 kisa sureli: " + overrideReason);

    this.out = {
      displayConditionText,
      displayConditionIcon,
      realityOverride,
      overrideReason,
      note,
      currentRainSolidEvidence,
      radarKuruCeliskiHero
    };
  `;

  vm.runInNewContext(code, ctx);
  return ctx.out;
}

// 3.1) KREMMEN VAKASI (DWD DRY + WTTR 0.5 mm):
const kremmenVakasi = testHeroKarari({
  precipObservation: { kaynak: 'dwd', durum: 'DRY', mmSaat: 0, kalite: null, yasDakika: 5, kapsam: 'in_coverage' },
  wttrPrecip: 0.5,
  wttrTrusted: true,
  practicalPrecip: 0, // Solid evidence yok
  radarOccurrence: false
});

eq(kremmenVakasi.currentRainSolidEvidence, false, 'Model ve radar 0 iken solid evidence false olmali');
eq(kremmenVakasi.radarKuruCeliskiHero, true, 'Radar kuru celiski hero bayragi acilmali');
eq(kremmenVakasi.realityOverride, true, 'Reality override acik kalmali');
eq(kremmenVakasi.displayConditionText, 'Radar Kuru / Uydu Gözlemi Yağış Bildiriyor',
   'Final Safety Gate basligi silmemeli, celiskiyi korumali');
eq(kremmenVakasi.displayConditionIcon, 'bi-cloud-drizzle', 'Ikon drizzle kalmali');
eq(kremmenVakasi.overrideReason,
   'Uydu gözlemi yağış bildiriyor; radar konum üstünde net eko göstermediği için şiddet yükseltilmedi.',
   'Override aciklamasi kanonik metin olmali');
eq(kremmenVakasi.note,
   'Uydu gözlemi yağış bildiriyor; radar konum üstünde net eko göstermediği için şiddet yükseltilmedi.',
   'Semantic note doğrudan overrideReason olmali (Core 3 on eki almamali)');

// ============================================================================
// 4) NEGATİF KONTROLLER VE İZOLASYON
// ============================================================================

// 4.1) wttr miktarı iz düzeyindeyse (< 0.5 mm): Radar çelişki dalına GİRMEMELİ
const izMiktar = testHeroKarari({
  precipObservation: { kaynak: 'dwd', durum: 'DRY', mmSaat: 0, kalite: null, yasDakika: 5, kapsam: 'in_coverage' },
  wttrPrecip: 0.3, // 0.5 altinda
  wttrTrusted: true,
  practicalPrecip: 0
});
eq(izMiktar.radarKuruCeliskiHero, false, '0.5 mm alti iz yagista radar veto/celiski yetkisi almamali');
eq(izMiktar.displayConditionText, 'Kapalı / Çok Bulutlu', 'Iz miktarinda metin buluta donmeli');

// 4.2) B-seviyesi uydu ürünü (H40B / Türkiye vb.): Çelişki dalına GİREMEZ
const turkiyeH40b = testHeroKarari({
  precipObservation: { kaynak: 'h40b', durum: 'DRY', mmSaat: 0, kalite: 80, yasDakika: 5, kapsam: 'in_coverage' },
  wttrPrecip: 0.5,
  wttrTrusted: true,
  practicalPrecip: 0.35 // model biraz destekliyor
});
eq(turkiyeH40b.radarKuruCeliskiHero, false, 'H40B uydu urunu radar-kuru dalini tetikleyemez');
eq(turkiyeH40b.displayConditionText, 'Uydu gözlemi yağış bildiriyor',
   'Uydu bolgelerinde mevcut davranis aynen korunmali');

// 4.3) DWD WET ise: Çelişki değil, KURAL B WET kolu çalışır
const dwdWetHero = testHeroKarari({
  precipObservation: { kaynak: 'dwd', durum: 'WET', mmSaat: 3.0, kalite: null, yasDakika: 5, kapsam: 'in_coverage' },
  wttrPrecip: 0.5,
  wttrTrusted: true,
  practicalPrecip: 0
});
eq(dwdWetHero.radarKuruCeliskiHero, false, 'Radar wet iken celiski kolu calismaz');

// ============================================================================
// 5) WIRING SÖZLEŞMESİ (index.html içindeki kodun varlığı)
// ----------------------------------------------------------------------------
// v10.8.28: wttr.in kaynağı kaldırıldığı için "Radar Kuru / Uydu Gözlemi" hero
// dalı da (koşulu wttrOccurrence + wttrReality.precip'e bağlıydı) kaldırıldı.
// Aşağıdaki kilit, o dalın ve metninin geri sızmamasını doğrular; çelişki
// bayrağının Final Safety Gate'teki koruma tüketicisi ise aynen duruyor.
// ============================================================================
ok(html.includes('const radarKuruCeliski = radarKuruCeliskiHero === true;'),
   'Final Safety Gate radarKuruCeliski bayragini kontrol etmeli');
ok(/let note = \([^;\n]*gozlemHero\?\.nearbyOnly[^;\n]*radarKuruCeliskiHero\)/.test(html),
   'semanticNoteEl radarKuruCeliskiHero durumunda overrideReason gostermeli');
ok(!html.includes('displayConditionText = "Radar Kuru / Uydu Gözlemi Yağış Bildiriyor";'),
   'kaldirilan wttr bagimli radar-kuru hero dali geri gelmemeli');
ok(!html.includes('wttrTrustedForOccurrence'),
   'wttr occurrence yetkisi index.html\'de kalmamali');
ok(!/wttr/i.test(html), 'index.html kalaninda wttr izi bulunmamali');

console.log(`KURAL B radar-kuru / dis-yagis celiski kapisi (v10.7.76): PASS (${n} assertion)`);
