/**
 * v10.8.49 — YENİLİK NOTU + KILAVUZ (gerçek Chromium)
 *
 * maintainer (25.09.2026): "49 sürümünü ilk defa açanlar hem açık temayı hem 15
 * günlük tahminin eklendiğini bilmeli; 15 gün çok kısa yazılsın." Metinler
 * maintainer tarafından onaylandı (CLAUDE.md §5.8).
 *
 *  A) v10.8.48 kullanıcısı (eski damga + açık tema kartını görmüş, Koyu + Kış):
 *     rehber bir kez açılır, en üstte onaylı TR notu; kılavuzda 8–15 maddesi ve
 *     içindeki tuş adı ekrandaki GERÇEK etiket; kapatınca açık tema kartı
 *     ÇIKMAZ (zaten görmüş); yenilemede hiçbir şey tekrar çıkmaz; tercihler
 *     korunur; yeni damga kaydedilir.
 *  B) Hiç girmemiş kullanıcı: rehber + not; kapatınca açık tema kartı gelir.
 *  C) EN ve D) DE: not ve kılavuz maddesi onaylı metnin birebir aynısı; tuş adı
 *     o dildeki gerçek etiket; Türkçe harf yok.
 *  E) Rehber açıkken dil değişimi: not ve madde yeni dile döner, geri döner.
 *  F) Rehber elle açılınca not kutusu çizilmez, kılavuz maddesi durur.
 *  G) WCAG kontrastı, açık ve koyu tema: yenilik kutusu + kılavuz maddeleri
 *     (bu sürümde eklenen/gösterilen içerik). BİLİNEN BORÇ (sessiz değil, her
 *     koşuda ölçülüp yazdırılır): koyu temada "Anladım" tuşu beyaz / sky-600 =
 *     4,1:1. v10.8.48'de aynı; koyu temanın ana tuş rengi (arama tuşu da aynı).
 *     Açık tema bu sınıfa özel eşleme yaptığı için sınıf değişimi kapsam dışı;
 *     ayrı tasarım kararı gerekir.
 *
 * KULLANIM: node tests/yenilik-v10.8.49.test.cjs  (GH_HEDEF=<url>)
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const { DENETIM_IFADESI } = require('./lib/kontrast-denetci.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
const KAYNAK = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const DAMGA = /const GH_YARDIM_DAMGASI = "([^"]+)"/.exec(KAYNAK)[1];
const DUYURU_ANAHTARI = /const GH_ACIK_TEMA_DUYURU_ANAHTAR = "([^"]+)"/.exec(KAYNAK)[1];
const ESKI_DAMGA = '2026-09-24-acik-tema-v1';            // v10.8.47/48 canlısındaki damga
const ONAYLI = {
  tr: { not: 'Açık tema: Tema düğmesinden Açık, Koyu veya Sistem seçebilirsin. 8–15 günlük tahmin: Haftalık tahminin altına eklendi.',
    madde: '8–15 günlük tahmin: Haftalık tahminin altındaki 8–15 günlük ayrıntıları göster tuşuyla açılır.', etiket: '8–15 günlük ayrıntıları göster' },
  en: { not: 'Light theme: choose Light, Dark or System from the theme button. 8–15 day forecast: added below the weekly forecast.',
    madde: '8–15 day forecast: open it with the Show 8–15 day details button below the weekly forecast.', etiket: 'Show 8–15 day details' },
  de: { not: 'Helles Design: Wähle über die Design-Taste Hell, Dunkel oder System. 8–15-Tage-Vorhersage: jetzt unter der Wochenvorhersage.',
    madde: '8–15-Tage-Vorhersage: Öffne sie unter der Wochenvorhersage mit 8–15-Tage-Details anzeigen.', etiket: '8–15-Tage-Details anzeigen' }
};
const KONTRAST = (() => {
  const eski = "document.body.querySelectorAll('*')";
  if (DENETIM_IFADESI.split(eski).length !== 2) throw new Error('kontrast denetcisinin tarama kapsami bulunamadi');
  return DENETIM_IFADESI.replace(eski, "document.querySelectorAll('#ghHelpNewsBox *, #ghHelpCard > .space-y-3 *')");
})();
const KONTRAST_BORC = DENETIM_IFADESI.replace("document.body.querySelectorAll('*')", "document.querySelectorAll('#ghHelpOk, #ghHelpOk *')");

let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

const kur = depo => `if (!sessionStorage.getItem('gh_y49_kuruldu')) {
  sessionStorage.setItem('gh_y49_kuruldu', '1');
  const d = { 'rsw_whatsnew_v10.9.06': '1', 'rsw_whatsnew_v10.9.13_cikolata': '1',
    gh_duyuru_sosyal_takip_v1: '1', gh_pwa_kurulu: '1', ...${JSON.stringify(depo)} };
  for (const k of Object.keys(d)) localStorage.setItem(k, d[k]);
}`;
async function rehberiBekle(s, ms = 12000) {
  for (let i = 0; i < ms / 200; i++) {
    if (await s.ev(`!!document.getElementById('ghHelpOverlay')?.classList.contains('gh-acik')`)) return true;
    await bekle(200);
  }
  return false;
}
function sayfaRehber() {
  const t = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  const kutu = document.getElementById('ghHelpNewsBox');
  const madde = [...document.querySelectorAll('#ghHelpCard p')].find(p => p.previousElementSibling && p.previousElementSibling.classList.contains('bi-calendar-week'));
  return {
    acik: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),
    kutuGorunur: !!kutu && !kutu.classList.contains('hidden'), not: t(document.getElementById('ghHelpNews')),
    madde: t(madde), maddeKalin: madde ? t(madde.querySelector('b')) : null,
    etiket: t(document.getElementById('longRangeToggleText')),
    kart: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
    dil: activeLanguage
  };
}
async function yeniden(s) {
  await s.ev(`(() => { setTimeout(() => location.reload(), 30); return 1; })()`);
  await bekle(1500);
  for (let i = 0; i < 60; i++) {
    const h = await s.ev(`(() => { try { return document.readyState === 'complete' && typeof getWeather === 'function'; } catch (e) { return false; } })()`);
    if (h === true) break;
    await bekle(250);
  }
  await bekle(6000);
}
function metinDenetle(r, dil, etiket) {
  const b = ONAYLI[dil];
  dogrula(r.kutuGorunur && r.not === b.not, `${etiket}: yenilik notu "${r.not}" (gorunur ${r.kutuGorunur})`);
  dogrula(r.madde === b.madde, `${etiket}: kilavuz maddesi "${r.madde}"`);
  dogrula(r.maddeKalin === b.etiket && r.maddeKalin === r.etiket, `${etiket}: kilavuzdaki tus adi "${r.maddeKalin}" ekrandaki etiket "${r.etiket}"`);
  if (dil !== 'tr') dogrula(!/[ıİşŞğĞ]/.test(r.not + r.madde), `${etiket}: Turkce harf sizintisi`);
}

(async () => {
  let s = null;
  const sayfaIstisnalari = [];
  const kapat = async () => {
    if (s) sayfaIstisnalari.push(...s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_|AbortError|iptal|yanıt vermedi|eksik veri/i.test(h)));
    try { if (s) await s.kapat(); } catch {} s = null;
  };
  process.on('SIGINT', async () => { await kapat(); process.exit(130); });
  try {
    dogrula(DAMGA !== ESKI_DAMGA, `damga yenilenmemis (${DAMGA})`);
    const yenilik = /const GH_YARDIM_YENILIK = "([^"]*)"/.exec(KAYNAK)[1];
    dogrula(yenilik === ONAYLI.tr.not, `kaynaktaki yenilik notu onayli metinden farkli: "${yenilik}"`);

    /* A) v10.8.48 kullanıcısı, TR */
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr', oncedenEnjekte: kur({ gh_yardim_gorulen: ESKI_DAMGA, [DUYURU_ANAHTARI]: '1', gh_color_scheme: 'dark', gh_theme_preference: 'winter', gercek_hava_language: 'tr' }) });
    console.log(`Hedef: ${s.url} · sürüm satırı "${await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`)}" · damga ${DAMGA}`);
    dogrula(await rehberiBekle(s), 'A: v10.8.48 kullanicisina rehber acilmadi');
    let r = await s.ev(`(${sayfaRehber.toString()})()`);
    metinDenetle(r, 'tr', 'A/TR');
    dogrula(r.kart === false, 'A: rehber acikken tema karti ust uste bindi');
    for (const sema of ['dark', 'light']) {
      await s.ev(`selectColorScheme(${JSON.stringify(sema)}); 1`);
      await bekle(300);
      const k = await s.ev(KONTRAST);
      dogrula(!k.__hata && k.olculen >= 10 && k.ihlal.length === 0, `A/${sema}: rehber kontrasti ihlal ${k.ihlal && k.ihlal.length} ${(k.ihlal || []).slice(0, 2).map(i => i.oran + '<' + i.esik + ' "' + i.metin + '"').join(' | ')}`);
      console.log(`  kontrast ${sema}: yenilik kutusu + kilavuz ${k.olculen} oge, ihlal ${k.ihlal ? k.ihlal.length : '?'}`);
      const borc = await s.ev(KONTRAST_BORC);
      dogrula(borc && !borc.__hata && borc.olculen > 0 && borc.ihlal.length === 0, `Anladım/${sema}: kontrast AA altinda ${JSON.stringify(borc)}`);
      if (borc && borc.ihlal && borc.ihlal.length) console.log(`  BILINEN BORC (${sema}): ${borc.ihlal.map(i => '"' + i.metin + '" ' + i.oran + ':1 < ' + i.esik + ' [' + i.on + '/' + i.zemin + ']').join(' | ')}`);
    }
    await s.ev(`selectColorScheme('dark'); 1`);
    /* E) rehber açıkken dil değişimi */
    await s.ev(`applyLanguage('de'); 1`);
    metinDenetle(await s.ev(`(${sayfaRehber.toString()})()`), 'de', 'E/TR->DE');
    await s.ev(`applyLanguage('tr'); 1`);
    metinDenetle(await s.ev(`(${sayfaRehber.toString()})()`), 'tr', 'E/DE->TR');
    await s.ev(`document.getElementById('ghHelpOk').click(); 1`);
    await bekle(3500);
    r = await s.ev(`(${sayfaRehber.toString()})()`);
    dogrula(r.acik === false && r.kart === false, `A: kapatinca tema karti yeniden cikti (zaten gormustu) ${JSON.stringify({ acik: r.acik, kart: r.kart })}`);
    /* F) elle açılış */
    await s.ev(`document.getElementById('ghHelpButton').click(); 1`);
    await bekle(400);
    r = await s.ev(`(${sayfaRehber.toString()})()`);
    dogrula(r.acik && !r.kutuGorunur && r.madde === ONAYLI.tr.madde, `F: elle acilista kutu/madde ${JSON.stringify({ acik: r.acik, kutu: r.kutuGorunur, madde: r.madde })}`);
    await s.ev(`document.getElementById('ghHelpClose').click(); 1`);
    await yeniden(s);
    const y = await s.ev(`(() => ({ rehber: document.getElementById('ghHelpOverlay').classList.contains('gh-acik'), kart: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),
      sema: localStorage.getItem('gh_color_scheme'), mevsim: localStorage.getItem('gh_theme_preference'), damga: localStorage.getItem('gh_yardim_gorulen'), dil: localStorage.getItem('gercek_hava_language') }))()`);
    dogrula(y.rehber === false && y.kart === false, `A: yenilemede tekrar cikti ${JSON.stringify(y)}`);
    dogrula(y.sema === 'dark' && y.mevsim === 'winter' && y.dil === 'tr', `A: tercihler korunmadi ${JSON.stringify(y)}`);
    dogrula(y.damga === DAMGA, `A: yeni damga kaydedilmedi ${y.damga}`);
    await kapat();

    /* B) Hiç girmemiş kullanıcı */
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr', oncedenEnjekte: `localStorage.setItem('auto_gps_enabled','false');const network=fetch;window.fetch=(u,o)=>String(u).startsWith('/')||String(u).startsWith(location.origin)?network(u,o):Promise.reject(new TypeError('controlled onboarding without provider dependency'));` });
    dogrula(await rehberiBekle(s), 'B: yeni kullaniciya rehber acilmadi');
    metinDenetle(await s.ev(`(${sayfaRehber.toString()})()`), 'tr', 'B/TR');
    await s.ev(`document.getElementById('ghHelpOk').click(); 1`);
    /* v10.9.04 explicitly retired automatic Russian notices; v10.9.06 voice
     * introduction has priority. Keep that real onboarding contract here. */
    let sesGeldi = false, ruGeldi = false, temaAyniAcilis = false;
    for (let i = 0; i < 25 && !sesGeldi; i++) {
      await bekle(200);
      sesGeldi = await s.ev(`document.getElementById('ghSurumYenilikKarti').classList.contains('gh-gorunur')`);
      ruGeldi = ruGeldi || await s.ev(`document.getElementById('ghRuscaDuyuruKarti').classList.contains('gh-gorunur')`);
      temaAyniAcilis = temaAyniAcilis || await s.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`);
    }
    dogrula(sesGeldi && !ruGeldi && !temaAyniAcilis, 'B: ses tanıtımı öncelikli; kaldırılmış otomatik Rusça veya ikinci tema kartı çıkmamalı');
    dogrula(await s.ev(`localStorage.getItem('gh_duyuru_rusca_v1')`) === null, 'B: kaldırılmış otomatik Rusça duyurusu depoya işaret yazmamalı');
    await kapat();

    /* B2) Newer announcements already seen: isolate the original light-theme flow. */
    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr', oncedenEnjekte: `localStorage.setItem('auto_gps_enabled','false');localStorage.setItem('gh_duyuru_rusca_v1','1');localStorage.setItem('rsw_whatsnew_v10.9.06','1');localStorage.setItem('rsw_whatsnew_v10.9.13_cikolata','1');localStorage.setItem('gh_duyuru_sosyal_takip_v1','1');localStorage.setItem('gh_pwa_kurulu','1');const network=fetch;window.fetch=(u,o)=>String(u).startsWith('/')||String(u).startsWith(location.origin)?network(u,o):Promise.reject(new TypeError('controlled onboarding without provider dependency'));` });
    dogrula(await rehberiBekle(s), 'B2: yeni kullaniciya rehber acilmadi');
    await s.ev(`document.getElementById('ghHelpOk').click(); 1`);
    let kartGeldi = false;
    for (let i = 0; i < 25 && !kartGeldi; i++) { await bekle(200); kartGeldi = await s.ev(`document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')`); }
    dogrula(kartGeldi, 'B2: rehberden sonra acik tema karti gelmedi (Rusça duyurusunu görmüş kullanici)');
    await kapat();

    /* C/D) EN ve DE, v10.8.48 kullanıcısı */
    for (const dil of ['en', 'de']) {
      s = await surucuBaslat({ hedef: HEDEF, dil, oncedenEnjekte: kur({ gh_yardim_gorulen: ESKI_DAMGA, [DUYURU_ANAHTARI]: '1', gercek_hava_language: dil }) });
      dogrula(await rehberiBekle(s), `${dil}: rehber acilmadi`);
      await s.ev(`applyLanguage(${JSON.stringify(dil)}); 1`);
      metinDenetle(await s.ev(`(${sayfaRehber.toString()})()`), dil, `${dil.toUpperCase()}`);
      await kapat();
    }
  } catch (e) { hatalar.push('KOSU HATASI: ' + (e && e.stack || e)); }
  await kapat();
  dogrula(sayfaIstisnalari.length === 0, `sayfa istisnalari: ${sayfaIstisnalari.slice(0, 3).join(' | ')}`);
  if (hatalar.length) {
    console.log(`\nYENILIK v10.8.49: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 30).forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nYENILIK v10.8.49: GEÇTİ — ${kontrol}/${kontrol} kontrol (eski/yeni kullanici, TR/EN/DE, dil degisimi, elle acilis, kontrast)`);
  process.exit(0);
})();
