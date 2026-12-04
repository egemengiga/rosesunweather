'use strict';
// v10.8.94 Rusça arayüz — gerçek Chromium DOM taraması (Türkçe/İngilizce sızıntı + tema + duyuru).
// Sağlayıcı yanıtları kontrollü fixture'dır (Open-Meteo kotası harcanmaz; v10.8.69 dersi).
// Yerel çalışma dizini (varsayılan) veya GH_HEDEF ile yayımlanmış ortam ölçülür.
//   A) Üç hava senaryosu (yağmurlu ılık, sıcak kuru, soğuk karlı/sisli); Meraklısına, 7 gün,
//      8–15 gün ve tüm <details> açık. Body'deki TÜM metin düğümleri + title/aria-label/
//      placeholder/alt: Türkçe harf/kelime yok, Latin sözcük yalnız özel ad listesinden.
//   B) 6 mevsim teması × açık/koyu: Rusça başlık satırı taşmaz, sayfa yatay kaymaz,
//      tema menüsü Rusça; TR ile aynı genişlikte üst alan yüksekliği değişmez.
//   C) Rusça duyurusu: eski kullanıcıda açılışta çıkar, Rusça, SVG bayraklı; Paylaş
//      (Web Share yoksa) panoya /ru/ bağlantısını yazar; ikinci açılışta çıkmaz.
//   D) /?lang=ru: taze profil Rusça açılır, parametre adresten silinir; /ru/ sayfası
//      og: önizleme etiketleri taşır.
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3517, LON = 27.9743, TZ = 'Europe/Istanbul';
const SIMDI = Date.parse('2026-10-27T11:20:00Z');
const AD = 'Бандырма';
const YARDIM_DAMGASI = '2026-09-25-15-gun-v1';
const TR_HARF = /[çğıöşüÇĞİÖŞÜ]/u;
const TR_KELIME = /(?<![\p{L}])(?:ve|ile|için|değil|yağış|yağmur|bugün|yarın|sabah|akşam|gece|öğle|saat|hava|rüzgâr|rüzgar|şemsiye|uygun|var|yok|veri|konum|bekleniyor|olabilir|olarak|kadar|gösteriyor|modeller|gözlem|uydu|bulut|dk)(?![\p{L}])/iu;
const LATIN_IZINLI = new Set([
  'RoseSun', 'Weather', 'Core', 'Best', 'Match', 'ECMWF', 'GFS', 'ICON', 'JMA', 'EUMETSAT', 'H-SAF', 'H40B', 'H63', 'ECCC',
  'GeoMet', 'NOAA', 'MRMS', 'CONUS', 'AMeDAS', 'DWD', 'RADOLAN', 'Open-Meteo', 'Forecast', 'API', 'OSM', 'Nominatim',
  'BigDataCloud', 'OpenStreetMap', 'GDACS', 'CAMS', 'AQI', 'European', 'Reality', 'Check', 'REALITY', 'CHECK', 'Practical',
  'Blend', 'SPF', 'UV400', 'dBZ', 'GPS', 'Wi-Fi', 'HTTP', 'IANA', 'Chrome', 'Firefox', 'GitHub', 'Issues', 'Apache', 'License', 'Cloud',
  'Mask', 'NWP', 'MSG', 'MTG', 'Himawari', 'IODC', 'Level-2', 'WMS', 'PM2.5', 'PM10', 'TEST', 'MAE', 'IFS', 'W', 'C', 'F',
  'UTC', 'Bremen', 'Leaflet', 'pp', 'UV', 'DE', 'EN', 'TR', 'RU',
  // kimyasal formüller (NO₂, O₃, SO₂, CO), teknik bölüm harfleri, yıldırım haritası sağlayıcıları
  'NO', 'O', 'SO', 'CO', 'A', 'B', 'D', 'E', 'LightningMaps', 'Blitzortung'
]);

const SENARYOLAR = {
  yagisli: (param, ms, gun, t) => ({ ...t, temperature_2m: 13, apparent_temperature: 10, precipitation: 2.4, rain: 2.4,
    precipitation_probability: 88, weather_code: 63, cloud_cover: 96, cloud_cover_low: 80, cloud_cover_mid: 70,
    relative_humidity_2m: 93, wind_speed_10m: 28, wind_gusts_10m: 52, wind_direction_10m: 20, pressure_msl: 1003 }),
  sicak: (param, ms, gun, t) => ({ ...t, temperature_2m: 35, apparent_temperature: 39, precipitation: 0, rain: 0,
    precipitation_probability: 0, weather_code: 0, cloud_cover: 3, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 3,
    uv_index: t.is_day ? 9 : 0, uv_index_clear_sky: t.is_day ? 9.5 : 0, relative_humidity_2m: 22, wind_direction_10m: 200 }),
  soguk: (param, ms, gun, t) => ({ ...t, temperature_2m: -5, apparent_temperature: -11, precipitation: gun % 2 ? 1.1 : 0,
    snowfall: gun % 2 ? 0.9 : 0, precipitation_probability: gun % 2 ? 75 : 20, weather_code: gun % 2 ? 73 : 45,
    cloud_cover: 100, cloud_cover_low: 100, visibility: gun % 2 ? 2000 : 180, relative_humidity_2m: 98, wind_speed_10m: 18 })
};
const fixture = senaryo => ({ lat: LAT, lon: LON, simdiMs: SIMDI,
  yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI, senaryoDeger: SENARYOLAR[senaryo] }).yanitlar });

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const TARA = `(() => {
  // Tarama dışı (gerekçeli): dil adları kendi dillerinde; kasıtlı çok dilli ekran okuyucu
  // etiketleri (data-gh-cok-dilli, Rusça kısım dahil); konum adı (kullanıcı/coğrafi veri);
  // marka satırı (by RoseSun Weather, kişi adı) ve sürüm; birim kodları (°C/°F, km/mi);
  // Leaflet harita denetimleri ve atıf (üçüncü taraf kütüphane, her dilde İngilizce).
  const haric = el => !!el.closest('#languageSelect, script, style, noscript, svg, #locationName, #locationTitle, .gh-brand-title, ' +
    '[data-gh-cok-dilli], [data-gh-tara-haric], #unitControls, #ghVersionLine, .rgb-gradient-text, .leaflet-control-container');
  const sonuc = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode, t = (n.nodeValue || '').replace(/\\s+/g, ' ').trim();
    if (!t || !n.parentElement || haric(n.parentElement)) continue;
    sonuc.push({ yer: (n.parentElement.id || n.parentElement.className || n.parentElement.tagName).toString().slice(0, 40), t });
  }
  for (const el of document.body.querySelectorAll('[title],[aria-label],[placeholder],[alt]')) {
    if (haric(el)) continue;
    for (const a of ['title', 'aria-label', 'placeholder', 'alt']) {
      const v = (el.getAttribute(a) || '').trim();
      if (v) sonuc.push({ yer: (el.id || el.tagName) + '@' + a, t: v });
    }
  }
  return sonuc;
})()`;

const ACILIRLARI_AC = `(async () => {
  const tikla = id => { const b = document.getElementById(id); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); };
  tikla('curiousToggle'); tikla('weeklyForecastToggle'); tikla('longRangeToggle');
  await new Promise(r => setTimeout(r, 700));
  document.querySelectorAll('details').forEach(d => { if (!d.open) { d.open = true; d.dispatchEvent(new Event('toggle')); } });
  await new Promise(r => setTimeout(r, 700));
  return document.querySelectorAll('details[open]').length;
})()`;

function denetle(metinler, etiket) {
  const gorulen = new Set();
  for (const { yer, t } of metinler) {
    const anahtar = yer + '|' + t;
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    ok(!TR_HARF.test(t), `${etiket} Türkçe harf [${yer}]: ${t.slice(0, 160)}`);
    ok(!TR_KELIME.test(t), `${etiket} Türkçe kelime [${yer}]: ${t.slice(0, 160)}`);
    // IANA saat dilimi kimliği (Europe/Istanbul) ve UTC ofseti teknik koddur.
    const temiz = t.replace(/\b[A-Z][A-Za-z_]+\/[A-Za-z_\/-]+\b/g, '').replace(/UTC[+−-]\d{2}:\d{2}/g, '');
    const latin = (temiz.match(/[A-Za-z][A-Za-z0-9.+\-)]*/g) || []).map(x => x.replace(/[.\-)]+$/u, '')).filter(x => x && !LATIN_IZINLI.has(x));
    ok(latin.length === 0, `${etiket} İngilizce/Latin kalıntı [${latin.join(', ')}] [${yer}]: ${t.slice(0, 160)}`);
  }
  return gorulen.size;
}

async function senaryoCiz(s, senaryo) {
  return s.ev(`(async () => {
    ${L.SAYFA_YARDIMCI}
    sayfaSaglayici(${JSON.stringify(fixture(senaryo))});
    await getWeather(${LAT}, ${LON}, ${JSON.stringify(AD)}, { selectionMode: 'manual', forceRefresh: true });
    const k = ${JSON.stringify(LAT.toFixed(4) + '_' + LON.toFixed(4))};
    for (let i = 0; i < 200 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 900));
    return { dil: activeLanguage, saat: document.querySelectorAll('#hourlyForecast > div').length,
      gun: document.querySelectorAll('#dailyForecast > *').length, durum: (document.getElementById('conditionText') || {}).textContent || '' };
  })()`);
}

async function main() {
  const hedef = process.env.GH_HEDEF || 'yerel';
  const hazirlik = `${L.SAYFA_YARDIMCI}\nsayfaSahteSaat(${SIMDI});sayfaSaglayici(${JSON.stringify(fixture('yagisli'))});`;
  const satirlar = [];
  let s = null;
  try {
    // ---- A + B: eski kullanıcı (rehber görülmüş), dil ru -------------------------------
    s = await surucuBaslat({ hedef, dil: 'ru', oncedenEnjekte: hazirlik +
      `try{localStorage.setItem('gercek_hava_language','ru');localStorage.setItem('gh_yardim_gorulen','${YARDIM_DAMGASI}');` +
      `localStorage.setItem('gh_duyuru_acik_tema_v2','1');}catch(e){}` });
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const ilk = await s.ev(`({ dil: activeLanguage, ruHazir: ghRuSozlukHazir(), lang: document.documentElement.lang,
      secici: document.getElementById('languageSelect').value })`);
    ok(ilk.dil === 'ru' && ilk.ruHazir && ilk.lang === 'ru' && ilk.secici === 'ru', `Rusça açılış: ${JSON.stringify(ilk)}`);

    // C: Rusça duyurusu açılışta çıkar (eski kullanıcı), Rusça ve bayraklı
    let kart = null;
    for (let i = 0; i < 30; i++) {
      kart = await s.ev(`(() => { const k = document.getElementById('ghRuscaDuyuruKarti'); return { gorunur: k.classList.contains('gh-gorunur'),
        baslik: document.getElementById('ghRuscaDuyuruBaslik').textContent.trim(), metin: k.querySelector('.gh-yk-metin').textContent.trim(),
        paylas: document.getElementById('ghRuscaDuyuruPaylas').textContent.trim(), bayrak: !!k.querySelector('svg.gh-ru-bayrak'),
        anahtar: localStorage.getItem('gh_duyuru_rusca_v1'), digerKart: ['ghYenilikKarti','ghGecmisDuyuruKarti','ghGelecekDuyuruKarti']
          .some(id => document.getElementById(id)?.classList.contains('gh-gorunur')) }; })()`);
      if (kart.gorunur) break;
      await bekle(500);
    }
    ok(kart.gorunur && kart.anahtar, `duyuru eski kullanıcıda açılışta çıkmalı: ${JSON.stringify(kart)}`);
    ok(kart.baslik === 'Новинка: RoseSun Weather теперь на русском!' && /Поделитесь с друзьями/.test(kart.metin) && kart.paylas === 'Поделиться',
      `duyuru Rusça: ${JSON.stringify(kart)}`);
    ok(kart.bayrak && !kart.digerKart, `duyuru SVG bayraklı ve tek kart: ${JSON.stringify(kart)}`);
    const pano = await s.ev(`(async () => {
      let yazilan = null;
      try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (e) {}
      window.copyShareUrl = async metin => { yazilan = metin; return true; };
      document.getElementById('ghRuscaDuyuruPaylas').click();
      await new Promise(r => setTimeout(r, 400));
      return { yazilan, durum: (document.getElementById('statusBar') || document.body).textContent.includes('Ссылка скопирована'),
        kapandi: !document.getElementById('ghRuscaDuyuruKarti').classList.contains('gh-gorunur') };
    })()`);
    ok(pano.yazilan && /^🇷🇺 RoseSun Weather теперь на русском!/.test(pano.yazilan) && /\/ru\/$/.test(pano.yazilan) && pano.kapandi,
      `Paylaş: bayraklı slogan + /ru/ bağlantısı panoya: ${JSON.stringify(pano)}`);

    // A: senaryolar
    for (const senaryo of Object.keys(SENARYOLAR)) {
      const c = await senaryoCiz(s, senaryo);
      ok(c.dil === 'ru' && c.saat >= 24 && c.gun >= 7, `${senaryo}: çizim tamam ${JSON.stringify(c)}`);
      const acik = await s.ev(ACILIRLARI_AC);
      await s.ev(`translateElementTree(document.body)`);
      const n = denetle(await s.ev(TARA), `[${senaryo}]`);
      satirlar.push(`${senaryo}: ${n} benzersiz metin tarandı, açık details ${acik}, durum «${c.durum.slice(0, 60)}»`);
    }
    // Dil gidiş-dönüş: TR → RU sonrası yine Türkçe kalıntı yok
    await s.ev(`applyLanguage('tr', { persist: false })`);
    await bekle(400);
    await s.ev(`applyLanguage('ru', { persist: false })`);
    await bekle(600);
    denetle(await s.ev(TARA), '[tr→ru]');

    // B: tema × şema; yerleşim
    const TEMALAR = ['auto', 'autumn', 'winter', 'spring', 'summer', 'default'];
    for (const sema of ['dark', 'light']) {
      for (const tema of TEMALAR) {
        const r = await s.ev(`(() => {
          if (typeof selectColorScheme === 'function') selectColorScheme(${JSON.stringify(sema)});
          if (typeof selectTheme === 'function') selectTheme(${JSON.stringify(tema)});
          const h = document.getElementById('appHeader'), sec = document.getElementById('languageSelect');
          const hb = h.getBoundingClientRect(), sb = sec.getBoundingClientRect();
          return { tema: document.documentElement.getAttribute('data-theme'), sema: document.documentElement.getAttribute('data-scheme'),
            yatay: document.documentElement.scrollWidth - window.innerWidth, baslikH: Math.round(hb.height),
            secTasma: sb.right > hb.right + 1, secMetin: sec.options[sec.selectedIndex].text,
            menu: [...document.querySelectorAll('[data-scheme-choice]')].map(x => x.textContent.trim()).join('/') };
        })()`);
        ok(r.yatay <= 1, `${tema}/${sema}: yatay taşma ${r.yatay}px`);
        ok(!r.secTasma && r.secMetin === 'Русский', `${tema}/${sema}: dil seçici taşmamalı (${JSON.stringify(r)})`);
        ok(r.menu === 'Светлая/Тёмная/Системная', `${tema}/${sema}: tema menüsü Rusça (${r.menu})`);
        satirlar.push(`tema ${tema}/${sema}: başlık ${r.baslikH}px, yatay ${r.yatay}px`);
      }
    }
    // Üst alan yüksekliği TR ile aynı (390 px, koyu)
    const yukseklik = async dil => s.ev(`(async () => { selectColorScheme('dark'); applyLanguage(${JSON.stringify(dil)}, { persist: false });
      await new Promise(r => setTimeout(r, 400)); return Math.round(document.getElementById('appHeader').getBoundingClientRect().height); })()`);
    const hTr = await yukseklik('tr'), hRu = await yukseklik('ru');
    ok(hTr === hRu, `üst alan yüksekliği TR ${hTr}px = RU ${hRu}px olmalı`);
    satirlar.push(`üst alan 390px: TR ${hTr}px, RU ${hRu}px`);
    const hatalarSayfa = (s.sayfaHatalari || []).filter(x => !/perf|test:|kapsam disi|controlled|Failed to fetch|NetworkError|ERR_/i.test(String(x)));
    ok(hatalarSayfa.length === 0, `sayfa hatası: ${JSON.stringify(hatalarSayfa).slice(0, 300)}`);
    await s.kapat(); s = null;

    // ---- C2 + D: taze profil, /?lang=ru, ilk ziyaret sırası ----------------------------
    s = await surucuBaslat({ hedef: hedef === 'yerel' ? 'yerel' : hedef + '?lang=ru', dil: 'ru', oncedenEnjekte: hazirlik +
      (hedef === 'yerel' ? `try{if(!sessionStorage.getItem('__gh_lang_yonlendi')){sessionStorage.setItem('__gh_lang_yonlendi','1');` +
        `history.replaceState(null,'',location.pathname+'?lang=ru&kaynak=wa');}}catch(e){}` : '') });
    const taze = await s.ev(`({ dil: activeLanguage, kayit: localStorage.getItem('gercek_hava_language'), arama: location.search,
      ruBetik: [...document.scripts].some(x => /i18n-ru\\.js/.test(x.src)) })`);
    ok(taze.dil === 'ru', `taze profil Rusça açılır: ${JSON.stringify(taze)}`);
    ok(!/lang=/.test(taze.arama), `lang parametresi adresten silinir: ${JSON.stringify(taze)}`);
    // İlk ziyaret: önce rehber; rehber kapanınca Rusça duyurusu (açık tema kartı sonraki açılışa)
    let rehber = false;
    for (let i = 0; i < 20 && !rehber; i++) { rehber = await s.ev(`document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`); if (!rehber) await bekle(500); }
    ok(rehber, 'ilk ziyarette önce rehber açılır');
    const rehberMetin = await s.ev(`document.getElementById('ghHelpCard').textContent.replace(/\\s+/g,' ').trim()`);
    denetle([{ yer: 'ghHelpCard', t: rehberMetin }], '[rehber]');
    await s.ev(`document.getElementById('ghHelpOk').click()`);
    let sonra = null;
    for (let i = 0; i < 16; i++) {
      await bekle(500);
      sonra = await s.ev(`({ ru: document.getElementById('ghRuscaDuyuruKarti').classList.contains('gh-gorunur'),
        tema: document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur') })`);
      if (sonra.ru) break;
    }
    ok(sonra && sonra.ru && !sonra.tema, `rehber kapanınca Rusça duyurusu (tek kart): ${JSON.stringify(sonra)}`);
    await s.kapat(); s = null;
  } finally {
    if (s) await s.kapat();
  }

  satirlar.forEach(x => console.log('  ' + x));
  if (hatalar.length) {
    console.error(`rusca-dom: ${hatalar.length}/${kontrol} kontrol KALDI`);
    [...new Set(hatalar)].slice(0, 80).forEach(h => console.error('  - ' + h));
    process.exit(1);
  }
  console.log(`rusca-dom: ${kontrol} kontrol geçti (Türkçe/İngilizce sızıntı yok; tema/duyuru/paylaşım doğru).`);
}

main().catch(e => { console.error(e); process.exit(1); });
