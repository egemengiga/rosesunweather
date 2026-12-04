'use strict';
/* v10.8.71 — Geçmiş Hava Durumu düğmesi ve konum/tercih fragment'ı (ağsız).
 *
 * Kilitlenenler:
 *  1. Düğme üst satırda tema seçicinin SOLUNDA, tema düğmesiyle aynı sınıflar,
 *     yeni sekme + noopener, ikon gömülü alt kümede.
 *  2. ghGecmisBaglantisi(): ekrandaki konum > kayıtlı konum; GPS 2 ondalık,
 *     elle 4 ondalık; yokluk 0'a dönmez (v10.8.14 dersi); geçersiz tz/dil/tema
 *     taşınmaz; from yalnız rosesunweather.com / test.rosesunweather.com.
 *  3. Üretilen fragment, geçmiş sitesinin KENDİ çözümleyicisinden (gecmis/js/
 *     history-state.js) reddedilmeden geçer — iki taraf aynı sözleşmeyi konuşur.
 *  4. EN/DE çevirisi ve dil değişiminde aria-label/title güncellemesi.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { extractFunction } = require('./lib/source-functions.cjs');

const KOK = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
let gecen = 0;
let kalan = 0;
function kontrol(ad, kosul, ayrinti = '') {
  if (kosul) { gecen++; console.log('  ok  ', ad); }
  else { kalan++; console.log('  KALDI', ad, ayrinti); }
}

// ---- 1. HTML yerleşimi ----------------------------------------------------
const dugmeIdx = html.indexOf('id="ghHistoryButton"');
const temaIdx = html.indexOf('id="ghThemeDropdownWrapper"');
const konumIdx = html.indexOf('id="locationBtn"');
kontrol('düğme var', dugmeIdx > 0);
kontrol('düğme tema seçicinin solunda, konumdan önce', dugmeIdx > 0 && dugmeIdx < temaIdx && temaIdx < konumIdx);
const dugmeEtiketi = html.slice(html.lastIndexOf('<a', dugmeIdx), html.indexOf('</a>', dugmeIdx) + 4);
kontrol('adres gecmis.rosesunweather.com', /href="https:\/\/gecmis\.rosesunweather\.com\/"/.test(dugmeEtiketi));
kontrol('yeni sekme + noopener', /target="_blank"/.test(dugmeEtiketi) && /rel="noopener"/.test(dugmeEtiketi));
kontrol('aria-label ve title TR', /aria-label="Geçmiş Hava Durumu"/.test(dugmeEtiketi) && /title="Geçmiş Hava Durumu"/.test(dugmeEtiketi));
kontrol('ikon bi-clock-history', /bi bi-clock-history/.test(dugmeEtiketi));
const temaDugmesi = html.slice(html.indexOf('id="ghThemeButton"'), html.indexOf('>', html.indexOf('id="ghThemeButton"')));
const sinif = s => (/class="([^"]+)"/.exec(s) || [])[1];
kontrol('tema düğmesiyle aynı görsel sınıflar', sinif(dugmeEtiketi) === sinif(temaDugmesi), `${sinif(dugmeEtiketi)} vs ${sinif(temaDugmesi)}`);
const ikonBlok = html.slice(html.indexOf('<style id="gh-ikon-statik">'), html.indexOf('</style>', html.indexOf('<style id="gh-ikon-statik">')));
kontrol('ikon gömülü alt kümede', ikonBlok.length > 1000 && ikonBlok.includes('.bi-clock-history::before'));
kontrol('vurgu CSS tema düğmesiyle ortak', /#ghThemeButton,\s*#ghHistoryButton(,\s*#ghFutureButton)?\s*\{/.test(html)); // v10.8.75: 🎃 aynı listede
kontrol('EN çeviri', html.includes('"Geçmiş Hava Durumu": "Historical Weather"'));
kontrol('DE çeviri', html.includes('"Geçmiş Hava Durumu": "Wetterhistorie"'));
kontrol('dil değişiminde aria-label/title', /getElementById\("ghHistoryButton"\)[\s\S]{0,200}translateUiText\("Geçmiş Hava Durumu"\)[\s\S]{0,120}aria-label/.test(html));
kontrol('kurulum çağrısı', /\nghGecmisDugmesiKur\(\);/.test(html));

// ---- 2. Fragment üretici ---------------------------------------------------
const kaynak = [
  extractFunction(html, 'ghGecmisSayi'),
  extractFunction(html, 'ghGecmisBaglantisi')
].join('\n');

function calistir({ snapshot = null, kayit = null, host = 'test.rosesunweather.com', dil = 'tr', tema = 'auto', gorunum = 'dark', tu = 'c', du = 'km', tz = 'Europe/Istanbul' } = {}) {
  const depo = new Map();
  if (kayit !== null) depo.set('last_selected_location', typeof kayit === 'string' ? kayit : JSON.stringify(kayit));
  const ctx = {
    URLSearchParams,
    JSON,
    Math,
    Number,
    String,
    lastWeatherRenderSnapshot: snapshot,
    activeLocationTimeZone: tz,
    activeLanguage: dil,
    activeThemePreference: tema,
    activeSchemePreference: gorunum,
    activeTemperatureUnit: tu,
    activeDistanceUnit: du,
    SUPPORTED_LANGUAGES: ['tr', 'en', 'de'],
    SCHEME_CHOICES: ['light', 'dark', 'system'],
    GH_GECMIS_ADRESI: 'https://gecmis.rosesunweather.com/',
    location: { hostname: host },
    localStorage: { getItem: k => (depo.has(k) ? depo.get(k) : null) }
  };
  vm.createContext(ctx);
  vm.runInContext(kaynak + '\nthis.__sonuc = ghGecmisBaglantisi();', ctx);
  const url = ctx.__sonuc;
  const hash = url.slice(url.indexOf('#') + 1);
  return { url, p: new URLSearchParams(hash), hash };
}

const bandirma = { cache: { lat: 40.35222, lon: 27.97667, activeData: { timezone: 'Europe/Istanbul' } }, name: 'Bandırma', locationMeta: { isDeviceLocation: false } };
let r = calistir({ snapshot: bandirma });
kontrol('adres + fragment', r.url.startsWith('https://gecmis.rosesunweather.com/#v=1&'));
kontrol('elle konum 4 ondalık', r.p.get('lat') === '40.3522' && r.p.get('lon') === '27.9767', r.hash);
kontrol('ad ve tz taşınır', r.p.get('name') === 'Bandırma' && r.p.get('tz') === 'Europe/Istanbul');
kontrol('src manual', r.p.get('src') === 'manual');
kontrol('tercihler', r.p.get('lang') === 'tr' && r.p.get('theme') === 'auto' && r.p.get('scheme') === 'dark' && r.p.get('tu') === 'c' && r.p.get('du') === 'km');
kontrol('from=test', r.p.get('from') === 'test');
kontrol('gizli anahtar/token yok', !/key|token|secret|apikey/i.test(r.hash));

// Self-review yarışı: yeni konum (Tokyo) yüklenirken activeLocationTimeZone çizimden ÖNCE değişir;
// ekranda hâlâ Bandırma varken fragment Bandırma'nın KENDİ saat dilimini taşımalı.
r = calistir({ snapshot: bandirma, tz: 'Asia/Tokyo' });
kontrol('yükleme yarışı: tz ekrandaki konumdan (activeLocationTimeZone değil)', r.p.get('lat') === '40.3522' && r.p.get('tz') === 'Europe/Istanbul', r.hash);
r = calistir({ snapshot: { cache: { lat: 40.35, lon: 27.98, best: { data: { timezone: 'Europe/Istanbul' } } }, name: 'B' }, tz: 'America/New_York' });
kontrol('tz yedeği: best.data.timezone', r.p.get('tz') === 'Europe/Istanbul', r.hash);
r = calistir({ snapshot: { cache: { lat: 40.35, lon: 27.98 }, name: 'B', locationMeta: {} }, tz: 'America/New_York' });
kontrol('snapshot tz bilmiyorsa tz taşınmaz (karşı taraf kendisi bulur)', !r.p.has('tz'), r.hash);
r = calistir({ snapshot: { cache: { lat: 40.3517, lon: 27.9743 }, name: 'Örnekli, Bandırma', locationMeta: { isDeviceLocation: true } } });
kontrol('GPS 2 ondalık (~1 km)', r.p.get('lat') === '40.35' && r.p.get('lon') === '27.97' && r.p.get('src') === 'device', r.hash);

r = calistir({ snapshot: null, kayit: { lat: -33.8678, lon: 151.2073, name: 'Sydney, Avustralya', isDeviceLocation: false, timezone: 'Australia/Sydney' }, host: 'rosesunweather.com', dil: 'en', tu: 'f', du: 'mi', gorunum: 'light', tema: 'summer' });
kontrol('ekran boşsa kayıtlı konum', r.p.get('lat') === '-33.8678' && r.p.get('tz') === 'Australia/Sydney' && r.p.get('name') === 'Sydney, Avustralya');
kontrol('from=prod, birimler', r.p.get('from') === 'prod' && r.p.get('tu') === 'f' && r.p.get('du') === 'mi' && r.p.get('scheme') === 'light' && r.p.get('theme') === 'summer');

r = calistir({ snapshot: null, kayit: { lat: null, lon: null, name: 'Bozuk' } });
kontrol('null koordinat 0,0 olmaz (v10.8.14)', !r.p.has('lat') && !r.p.has('lon') && !r.p.has('name'), r.hash);
r = calistir({ snapshot: null, kayit: { lat: '', lon: '' } });
kontrol('boş metin koordinat taşınmaz', !r.p.has('lat'));
r = calistir({ snapshot: null, kayit: '{bozuk json' });
kontrol('bozuk kayıt çökertmez', r.p.get('v') === '1' && !r.p.has('lat'));
r = calistir({ snapshot: { cache: { lat: 95, lon: 10 }, name: 'X' } });
kontrol('aralık dışı enlem taşınmaz', !r.p.has('lat'));
r = calistir({ snapshot: { ...bandirma, cache: { ...bandirma.cache, activeData: { timezone: '../../etc/passwd' } } }, dil: 'xx', tema: 'neon', gorunum: 'pink' });
kontrol('geçersiz tz/dil/tema/görünüm taşınmaz', !r.p.has('tz') && !r.p.has('lang') && !r.p.has('theme') && !r.p.has('scheme'), r.hash);
r = calistir({ snapshot: bandirma, host: 'gecmis.example.invalid' });
kontrol('yabancı host from taşımaz', !r.p.has('from'));
r = calistir({ snapshot: { cache: { lat: 1, lon: 2 }, name: 'x'.repeat(400) } });
kontrol('ad 120 karakterle sınırlı', r.p.get('name').length === 120);
r = calistir({ snapshot: { cache: { lat: 41.0082, lon: 28.9784 }, name: 'A&B=C#D <img>' } });
kontrol('özel karakterler kodlanır, fragment bozulmaz', r.p.get('name') === 'A&B=C#D <img>' && r.p.get('lat') === '41.0082');

// ---- 3. Karşı tarafın çözümleyicisiyle uyum ---------------------------------
(async () => {
  const { parseHashState } = await import(pathToFileURL(path.join(KOK, 'gecmis', 'js', 'history-state.js')).href);
  for (const senaryo of [
    { snapshot: bandirma },
    { snapshot: { cache: { lat: 40.3517, lon: 27.9743 }, name: 'Örnekli', locationMeta: { isDeviceLocation: true } } },
    { snapshot: null, kayit: { lat: -33.8678, lon: 151.2073, name: 'Sydney', timezone: 'Australia/Sydney' }, host: 'rosesunweather.com', dil: 'de', tu: 'f', du: 'mi' },
    { snapshot: { cache: { lat: -77.846, lon: 166.676, activeData: { timezone: 'Antarctica/McMurdo' } }, name: 'McMurdo Station Pegasus Field, Antarktika' } }
  ]) {
    const { hash, p } = calistir(senaryo);
    const s = parseHashState('#' + hash);
    kontrol(`geçmiş çözümleyicisi kabul eder (${p.get('name')})`, s.accepted && s.rejected.length === 0 && s.location &&
      s.location.lat === Number(p.get('lat')) && s.location.tz === (p.get('tz') || null), JSON.stringify(s));
  }
  // ---- 4. Geçmişten dönüş (ghGecmistenDonusuAl, <head>) --------------------
  const donusKaynak = extractFunction(html, 'ghGecmistenDonusuAl');
  kontrol('dönüş alma tema başlatıcısından ÖNCE çalışır', html.indexOf('function ghGecmistenDonusuAl(') < html.indexOf('v10.8.00: Mevsimsel Tema Anti-FOUC'));
  const donus = hash => {
    // v10.8.96: dil KALICI depoya değil oturum deposuna (sessionStorage) yazılır.
    const depo = new Map(), oturum = new Map();
    const ctx = { URLSearchParams, JSON, Math, Number, String, Array, Intl, depo: { setItem: (k, v) => depo.set(k, String(v)) },
      oturum: { setItem: (k, v) => oturum.set(k, String(v)) } };
    vm.createContext(ctx);
    vm.runInContext(donusKaynak + '\nthis.__s = ghGecmistenDonusuAl(' + JSON.stringify(hash) + ', depo, oturum);', ctx);
    return { sonuc: ctx.__s, depo, oturum };
  };
  const { buildAppReturnHash } = await import(pathToFileURL(path.join(KOK, 'gecmis', 'js', 'history-state.js')).href);
  let d = donus(buildAppReturnHash(
    { lat: 40.3371, lon: 27.9519, name: 'Örnekli', displayName: 'Örnekli, Bandırma, Balıkesir', tz: 'Europe/Istanbul', source: 'manual' },
    { language: 'de', theme: 'winter', scheme: 'light', temperatureUnit: 'f', distanceUnit: 'mi' }));
  const kayit = JSON.parse(d.depo.get('last_selected_location') || 'null');
  kontrol('gidiş-dönüş: geçmişin ürettiği fragment ana uygulamada kabul', d.sonuc.kabul && d.sonuc.konum);
  kontrol('konum kaydı ana uygulamanın açılış biçiminde (manuel, ad, tz)', kayit && kayit.lat === 40.3371 && kayit.lon === 27.9519 && kayit.name === 'Örnekli, Bandırma, Balıkesir' &&
    kayit.manualLabel === kayit.name && kayit.selectionMode === 'manual' && kayit.isDeviceLocation === false && kayit.timezone === 'Europe/Istanbul' && kayit.localizedNames.de === kayit.name, JSON.stringify(kayit));
  kontrol('otomatik GPS kapatılır (elle seçimle aynı anlam)', d.depo.get('auto_gps_enabled') === 'false');
  kontrol('tercihler yazılır; dil yalnız oturuma (v10.8.96)', !d.depo.has('gercek_hava_language') && d.oturum.get('gh_oturum_dili') === 'de' && d.depo.get('gh_theme_preference') === 'winter' && d.depo.get('gh_color_scheme') === 'light' &&
    d.depo.get('gercek_hava_temperature_unit') === 'f' && d.depo.get('gercek_hava_distance_unit') === 'mi');
  d = donus('#v=1&lat=40&lon=28&name=X&src=manual&lang=tr');
  kontrol('from=gecmis olmadan hiçbir şey yazılmaz', !d.sonuc.kabul && d.depo.size === 0 && d.oturum.size === 0);
  d = donus('#v=1&from=gecmis&lat=40.3&lon=28.0&name=Konumum&src=device&lang=en');
  kontrol('cihaz konumu yazılmaz, dil oturuma yazılır', d.sonuc.kabul && !d.depo.has('last_selected_location') && !d.depo.has('gercek_hava_language') && d.oturum.get('gh_oturum_dili') === 'en' && !d.depo.has('auto_gps_enabled'));
  d = donus('#v=1&from=gecmis&src=manual&lat=95&lon=28&name=X');
  kontrol('aralık dışı enlem yazılmaz', !d.depo.has('last_selected_location'));
  d = donus('#v=1&from=gecmis&src=manual&lat=1e1&lon=28&name=X');
  kontrol('üstel gösterim reddedilir', !d.depo.has('last_selected_location'));
  d = donus('#v=1&from=gecmis&src=manual&lat=40&lon=28&name=%E2%80%AE%00');
  kontrol('yalnız görünmez/kontrol karakterli ad → konum yazılmaz', !d.depo.has('last_selected_location'));
  d = donus('#v=1&from=gecmis&src=manual&lat=40&lon=28&name=%3Cimg%20onerror%3Dx%3E%E2%80%AEP&tz=..%2F..&lang=xx&theme=neon&scheme=pink&tu=k&du=ly');
  const k2 = JSON.parse(d.depo.get('last_selected_location') || '{}');
  kontrol('HTML metin olarak kalır (render textContent), bidi silinir; bozuk tz/tercih atılır', k2.name === '<img onerror=x>P' && !('timezone' in k2) &&
    !d.depo.has('gercek_hava_language') && !d.oturum.has('gh_oturum_dili') && !d.depo.has('gh_theme_preference') && !d.depo.has('gh_color_scheme') && !d.depo.has('gercek_hava_temperature_unit') && !d.depo.has('gercek_hava_distance_unit'), JSON.stringify(k2));
  d = donus('#v=1&from=gecmis&from=gecmis&lang=tr');
  kontrol('tekrarlanan anahtar → kabul yok', !d.sonuc.kabul);
  d = donus('#v=1&from=gecmis&' + 'x='.padEnd(2100, 'a'));
  kontrol('2048 karakteri aşan fragment reddedilir', !d.sonuc.kabul);

  // ---- 5. Duyuru kartı ve vurgu (statik sözleşme; davranış E2E'de) --------
  kontrol('duyuru kartı aynı yenilik bileşeni (:is)', /:is\(#ghYenilikKarti, #ghGecmisDuyuruKarti(, #ghGelecekDuyuruKarti)?(, #ghRuscaDuyuruKarti)?(, #ghSurumYenilikKarti)?(, #ghCikolataDuyuruKarti)?(, #ghPwaYukleKarti)?\)\s*\{\s*position: fixed;/.test(html)); // v10.9.13 Cikolata + v10.9.15 yukle karti ayni bilesen
  kontrol('duyuru metinleri TR + EN + DE', html.includes('>Doğduğunuz gün hava nasıldı, görmek ister misiniz?<') &&
    html.includes('"Doğduğunuz gün hava nasıldı, görmek ister misiniz?": "What was the weather like on the day you were born? Want to see?"') &&
    html.includes('"Doğduğunuz gün hava nasıldı, görmek ister misiniz?": "Wie war das Wetter am Tag deiner Geburt? Möchtest du es sehen?"'));
  // v10.8.98 (maintainer: parlama/salınım kalmasın): vurgu durağan ince halka; nabız ve hâle yok.
  kontrol('vurgu ::after durağan halka (nabız/hâle yok, düğmenin kendi rengi)',
    /#ghHistoryButton\.gh-gecmis-vurgu::after \{[^}]*box-shadow: 0 0 0 1px currentColor;\s*opacity: \.6;\s*\}/.test(html) &&
    !/@keyframes gh-gecmis-vurgu/.test(html));
  kontrol('kurulum çağrısı', /\nghGecmisDuyurusuKur\(\);/.test(html));
  // Gösterim sıklığı (maintainer 05.10.2026): ilk 3 gösterim ALT → ORTA → ÜST, bu evrede susturma yok.
  kontrol('gösterim sayacı anahtarı ve sıra', html.includes('const GH_GECMIS_DUYURU_GOSTERIM = "gh_history_promo_impressions";') &&
    html.includes('const GH_GECMIS_ZORUNLU_GOSTERIM = 3;') && html.includes('const GH_GECMIS_DUYURU_KONUMLAR = ["alt", "orta", "ust"];'));
  const uygun = extractFunction(html, 'ghGecmisDuyuruUygunMu');
  kontrol('zorunlu evrede erteleme uygulanmaz (erteleme denetimi sayaç ≥ 3 koşulunun içinde)', /if \(ghGecmisDuyuruGosterimSayisi\(\) >= GH_GECMIS_ZORUNLU_GOSTERIM\) \{\s*const ertele/.test(uygun), uygun.slice(0, 400));
  const kur = extractFunction(html, 'ghGecmisDuyurusuKur');
  kontrol('Daha sonra / × yalnız 3. gösterimden itibaren susturur', /if \(ghGecmisDuyuruAcikSira >= GH_GECMIS_ZORUNLU_GOSTERIM\) \{\s*ghGecmisDepoYaz\(GH_GECMIS_DUYURU_ERTELE/.test(kur));
  const tetik = extractFunction(html, 'ghGecmisDuyuruTetikle');
  kontrol('sayaç yalnız kart çizildiyse ve yazılabildiyse artar', /if \(!cizildi \|\| !ghGecmisDepoYaz\(GH_GECMIS_DUYURU_GOSTERIM, String\(onceki \+ 1\)\)\) \{\s*ghGecmisDuyuruGizle\(\);\s*return;/.test(tetik));
  kontrol('ORTA ve ÜST konum kuralları', /(?:#ghGecmisDuyuruKarti|:is\(#ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti\))\[data-konum="orta"\] \{[^}]*margin: auto;[^}]*height: fit-content;/.test(html) && /(?:#ghGecmisDuyuruKarti|:is\(#ghGecmisDuyuruKarti, #ghGelecekDuyuruKarti\))\[data-konum="ust"\] \{[^}]*calc\(var\(--gh-gd-ust, 32px\) \+ 10px\)[^}]*bottom: auto;/.test(html));
  const ustKonum = extractFunction(html, 'ghGecmisDuyuruUstKonumla');
  kontrol('ÜST çapası: Geçmiş düğmesinin satırı, belge koordinatı (scrollY)', /getElementById\("ghHistoryButton"\)\?\.parentElement\?\.parentElement/.test(ustKonum) && /kutu\.bottom \+ window\.scrollY/.test(ustKonum));
  kontrol('ÜST gösterimden önce konumlanır ve boyut değişiminde yeniden hesaplanır', /ghGecmisDuyuruUstKonumla\(kart\);\s*kart\.setAttribute\("aria-hidden", "false"\)/.test(html) && /addEventListener\("resize", \(\) => \{\s*if \(kart\.classList\.contains\("gh-gorunur"\)\) ghGecmisDuyuruUstKonumla\(kart\);/.test(html));

  console.log(`\ngecmis-dugmesi-v10.8.71: ${gecen} gecti, ${kalan} kaldi`);
  process.exit(kalan ? 1 : 0);
})();
