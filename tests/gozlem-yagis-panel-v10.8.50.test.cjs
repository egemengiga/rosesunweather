/**
 * v10.8.50 — GÖZLEM YAĞIŞ DERKEN ŞEMSİYE PANELİ "YAĞIŞ YOK" DEMEZ (gerçek Chromium)
 *
 * SAHA/KAPI VAKASI (26.09.2026): altın vaka "Weeping Water" kırmızı yandı. Hero
 * yer radarı gözlemiyle (MRMS) "Yağış Sinyali" derken şemsiye paneli "Şu an
 * ölçülebilir yağış yok" diyordu. Aynı anda canlı v10.8.49'da da aynıydı (A/B
 * ölçüldü): panel yalnız RainViewer merkez ekosuna bakıyordu, gözlem hero'sunu
 * bilmiyordu. v10.8.50: panel önce gözlemi söyler ("model kuru, gözlem ıslak").
 *
 *  A) `localizedObservedPrecipMessage` — TR/EN/DE × radar/istasyon/uydu ×
 *     konumda/yakın × mm var/yok: altın vaka kalıbına ("ölçülebilir yağış yok",
 *     "no measurable precipitation", "kein messbarer") HİÇ uymaz; model-kuru
 *     cümlesi ve kaynak adı vardır; mm yalnız > 0 iken yazılır; EN/DE'de Türkçe
 *     harf yok.
 *  B) Yapı: şemsiye paneli zincirinde gözlem dalı, "ölçülebilir yağış yok"
 *     diyen kuru dallardan ÖNCE gelir; kuru dallar gökyüzünü hero etiketiyle
 *     (`panelGokMetni`) söyler.
 *  Gerçek veriyle bütünleşik kilit: tests/altin-vakalar.test.cjs (Weeping Water).
 *
 * KULLANIM: node tests/gozlem-yagis-panel-v10.8.50.test.cjs  (GH_HEDEF=<url>)
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const HEDEF = process.env.GH_HEDEF || 'yerel';
let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };
const ALTIN_KURU = /ölçülebilir yağış yok|no measurable precipitation|kein messbarer/i;

(async () => {
  let s = null;
  try {
    /* B) yapı (kaynak) */
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const zBas = html.indexOf('const gozlemYagisHero =');
    const zGozlem = html.indexOf('localizedObservedPrecipMessage(gozlemHero)', zBas);
    const zKuru = html.indexOf('localizedDryEnsembleMessage(panelGokMetni)', zBas);
    const zKuruRadar = html.indexOf('localizedDryEnsembleMessage(panelGokMetni, { radarDbz: dryRadarDbz })', zBas);
    dogrula(zBas > 0 && zGozlem > zBas && zKuru > zGozlem && zKuruRadar > zKuru, `panel zinciri sirasi: gozlem ${zGozlem} kuru ${zKuru} kuruRadar ${zKuruRadar}`);
    dogrula(!/localizedDryEnsembleMessage\(condition\.text/.test(html), 'kuru panel hala condition.text kullaniyor (hero etiketi degil)');

    /* A) mesaj */
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    console.log(`Hedef: ${s.url} · sürüm satırı "${await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`)}"`);
    const r = await s.ev(`(() => {
      const o = [];
      for (const dil of ['tr', 'en', 'de']) {
        applyLanguage(dil, { persist: false, rerender: false });
        for (const tur of ['radar', 'ground', 'satellite']) for (const nearbyOnly of [false, true]) for (const mm of [0.1, 2.35, null, 0]) {
          o.push({ dil, tur, nearbyOnly, mm, m: localizedObservedPrecipMessage({ tur, nearbyOnly, mm }) });
        }
      }
      applyLanguage('tr', { persist: false, rerender: false });
      return o;
    })()`);
    dogrula(Array.isArray(r) && r.length === 72, `ornek sayisi ${r && r.length}`);
    const KAYNAK = { tr: { radar: 'yer radarı', ground: 'yer istasyonu', satellite: 'uydu yağış tahmini' },
      en: { radar: 'ground radar', ground: 'a ground station', satellite: 'the satellite precipitation estimate' },
      de: { radar: 'das Bodenradar', ground: 'eine Bodenstation', satellite: 'die Satelliten-Niederschlagsschätzung' } };
    const MODEL_KURU = { tr: 'Core 3 şu anda ölçülebilir model yağışı göstermiyor', en: 'Core 3 currently shows no measurable model precipitation', de: 'Core 3 zeigt derzeit keinen messbaren Modellniederschlag' };
    const YER = { tr: ['konumda', 'yakın çevrede'], en: ['at the location', 'nearby'], de: ['am Standort', 'in der Nähe'] };
    const BIRIM = { tr: 'mm/sa', en: 'mm/h', de: 'mm/h' };
    for (const x of (r || [])) {
      const e = `${x.dil}/${x.tur}/${x.nearbyOnly ? 'yakin' : 'konum'}/${x.mm}`;
      dogrula(!ALTIN_KURU.test(x.m), `${e}: altin vaka kuru kalibina uyuyor "${x.m}"`);
      dogrula(x.m.startsWith(MODEL_KURU[x.dil]), `${e}: model kuru cumlesi yok "${x.m}"`);
      dogrula(x.m.includes(KAYNAK[x.dil][x.tur]), `${e}: kaynak adi yok "${x.m}"`);
      dogrula(x.m.includes(YER[x.dil][x.nearbyOnly ? 1 : 0]), `${e}: konum/yakin ifadesi yok "${x.m}"`);
      const mmVar = x.mm !== null && x.mm > 0;
      dogrula(mmVar === x.m.includes(BIRIM[x.dil]), `${e}: mm yazimi yanlis "${x.m}"`);
      if (x.dil !== 'tr') dogrula(!/[ıİşŞğĞ]/.test(x.m), `${e}: Turkce harf sizintisi "${x.m}"`);
      dogrula(!/undefined|NaN|null/.test(x.m), `${e}: bozuk metin "${x.m}"`);
    }
    const ist = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    dogrula(ist.length === 0, `sayfa istisnalari: ${ist.slice(0, 3).join(' | ')}`);
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  try { if (s) await s.kapat(); } catch {}
  if (hatalar.length) {
    console.log(`\nGOZLEM YAGIS PANELI: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 20).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nGOZLEM YAGIS PANELI: GEÇTİ — ${kontrol}/${kontrol} kontrol (3 dil × 3 kaynak × konum/yakin × mm + yapi)`);
  process.exit(0);
})();
