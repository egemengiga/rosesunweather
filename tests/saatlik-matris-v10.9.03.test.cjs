/**
 * v10.9.03 — SAATLİK TAHMİN MATRİSİ KİLİDİ (ağsız, tarayıcısız)
 *
 * Talep (maintainer, 31.10.2026): "Saatlik Tahmin - 24 Saat" kartları yerine solda sabit parametre
 * sütunu + sağda yatay kayan saat sütunları. Bilgi azalmayacak, değerler saat sütunları arasında
 * kaymayacak, hesaplama/ikon/birim mantığı değişmeyecek.
 *
 * Bu dosya kilitler:
 *   A) Aynı veriden v10.9.02 kartı (tests/fixtures/v10.9.02-saatlik-kart, değiştirilmemiş eski
 *      fonksiyon) ile yeni matris HER SAATTE aynı değerleri verir: saat/tarih, ikon, sıcaklık, his,
 *      yağış, risk, nem, UV, rüzgâr + yön, ani, fırtına, sis, AQI/polen. Gerçek Karacabey verisi
 *      (sisli gece) + eksik/sıfır değer + fırtına + hava kalitesi senaryoları.
 *   B) Yapı: 24 sütun, her sütunda satır sayısı = sabit sütundaki satır sayısı, aynı sıra.
 *   C) Koşullu satırlar: sis/fırtına/AQI-polen yalnız gösterilecek değer varsa; boş hücre aria-hidden.
 *   D) Gün sınırı: yalnız tarihi bir önceki sütundan farklı olan sütun işaretlenir.
 *   E) Erişilebilirlik: sütun role=group + saat etiketi, her değer hücresinde sr-only satır adı,
 *      görsel etiket sütunu aria-hidden, kaydırıcı odaklanabilir bölge, oklar aria-controls.
 *   F) Kaynak/CSS: etiket sütunu kaydırıcının DIŞINDA; renkler tema değişkenlerinden; otomatik
 *      kaydırma yok; eski kart seçicileri kalktı.
 *   G) Çeviri: yeni satır adları ve ok etiketleri EN/DE/RU sözlüklerinde.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');
const { extractFunction } = require('./lib/source-functions.cjs');

const KOK = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const ru = fs.readFileSync(path.join(KOK, 'i18n-ru.js'), 'utf8');
const ESKI = fs.readFileSync(path.join(__dirname, 'fixtures', 'v10.9.02-saatlik-kart', 'renderHourly-v10.9.02.js'), 'utf8')
  .replace('function renderHourly(', 'function renderHourlyV902(');

let gecen = 0;
const hatalar = [];
function test(ad, fn) {
  try { fn(); gecen++; console.log('  ✓ ' + ad); }
  catch (e) { hatalar.push(ad + ': ' + e.message); console.log('  ✗ ' + ad + '\n      ' + e.message.split('\n').slice(0, 6).join('\n      ')); }
}

const FIX = path.join(__dirname, 'fixtures', 'v10.8.73-karacabey-sis');
const MODEL = { best_match: 'best', ecmwf_ifs025: 'ecmwf', gfs_seamless: 'gfs', icon_seamless: 'icon' };
const sonuclar = () => Object.entries(MODEL).map(([modelParam, key]) => ({
  source: { key, modelParam }, data: JSON.parse(fs.readFileSync(path.join(FIX, modelParam + '.json'), 'utf8'))
}));
const VERI_ANI = '2026-10-07T20:45:00Z';
const fog = require('../reality-fog.js');
const yildirim = require('../reality-lightning.js');

/* Eski ve yeni fonksiyon AYNI baglamda, ayni veriyle ve ayni yardimcilarla cizilir. */
function ciz({ now = VERI_ANI, aq = null, degistir = null } = {}) {
  const kurucu = loadWeather(html, { now: VERI_ANI, tz: 'Europe/Istanbul' });
  kurucu.window.RealityFog = fog;
  const data = kurucu.buildWeightedEnsemble(sonuclar()).data;
  if (degistir) degistir(data);
  const c = loadWeather(html, { now, tz: 'Europe/Istanbul' });
  c.window.RealityLightning = yildirim;
  c.window.RealityFog = fog;
  vm.runInContext(ESKI, c);
  c.renderHourlyV902(data, aq);
  const eski = c.nodes.hourlyForecast.innerHTML;
  c.renderHourly(data, aq);
  return { c, data, eski, yeni: c.nodes.hourlyForecast.innerHTML, etiket: c.nodes.hourlyLabels.innerHTML,
    ilk: c.nextHourlyIndex(data.hourly.time, new c.Date()), uyarilar: [...kurucu.__warnings, ...c.__warnings] };
}

const metin = s => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/* Eski kart -> alanlar. */
function eskiKartlar(s) {
  return s.split('<div class="flex-shrink-0 bg-slate-800').slice(1).map(k => {
    const satir = re => { const m = k.match(re); return m ? metin(m[1]) : null; };
    const aq = satir(/<p class="text-\[9px\][^"]*">([\s\S]*?)<\/p>/);
    return {
      baslik: satir(/<p class="text-sm[^"]*">([\s\S]*?)<\/p>/),
      ikon: (k.match(/<i class="bi ([^ "]+) text-3xl/) || [])[1],
      sicaklik: satir(/<p class="font-black text-xl mt-2">([\s\S]*?)<\/p>/),
      his: satir(/<p class="text-xs text-orange-300">His: ([\s\S]*?)<\/p>/),
      yagis: satir(/<p class="text-xs text-sky-300 mt-2">Yağış: ([\s\S]*?)<\/p>/),
      olasilik: satir(/<p class="text-xs text-indigo-300">Yağış riski: ([\s\S]*?)<\/p>/),
      nem: satir(/<p class="text-xs text-cyan-300">Nem: ([\s\S]*?)<\/p>/),
      uv: satir(/<p class="text-xs text-yellow-300">UV: ([\s\S]*?)<\/p>/),
      ruzgarTam: satir(/<p class="text-xs text-teal-300 mt-1">Rüzgâr: ([\s\S]*?)<\/p>/),
      aniTam: satir(/<p class="text-xs text-red-300">Ani: ([\s\S]*?)<\/p>/),   // eski kart (dondurulmus v10.9.02) Ani: onekini korur
      okDonus: (k.match(/text-teal-300 mt-1">[\s\S]*?rotate\(([\d.]+)deg\)/) || [])[1] || null,
      firtina: (k.match(/>⚡ ([^<]*)<\/p>/) || [])[1] || null,
      sis: (k.match(/>🌫️ ([^<]*)<\/p>/) || [])[1] || null,
      aqi: aq ? aq.match(/^AQI: (.*) · Polen: (.*)$/)[1] : null,
      polen: aq ? aq.match(/^AQI: (.*) · Polen: (.*)$/)[2] : null
    };
  });
}
/* Yeni sutun -> hucreler (anahtar -> {ham, deger, sr}). */
function yeniSutunlar(s) {
  return s.split('<div class="gh-saat-sutun').slice(1).map(k => {
    const ac = k.match(/^([^"]*)" role="group" aria-label="([^"]*)">/);
    const hucreler = [];
    for (const m of k.matchAll(/<(p|div) class="gh-sh gh-sh-([a-z]+)([^"]*)"([^>]*)>([\s\S]*?)<\/\1>/g)) {
      const sr = (m[5].match(/<span class="sr-only">([^<]*)<\/span>/) || [])[1] || null;
      hucreler.push({ anahtar: m[2], sinif: m[3], nitelik: m[4], ham: m[5], sr,
        deger: metin(m[5].replace(/<span class="sr-only">[^<]*<\/span>/, '')) });
    }
    return { ekSinif: ac ? ac[1] : '', aria: ac ? ac[2] : null, hucreler, h: Object.fromEntries(hucreler.map(x => [x.anahtar, x])) };
  });
}
/* [anahtar, gorunen icerik (simge HTML ya da yazi), tam ad]; simgeli satirda tam ad title niteliginde. */
const etiketAnahtarlari = s => [...s.matchAll(/<div class="gh-sh gh-sh-([a-z]+)[^"]*"(?: title="([^"]*)")?><span>([\s\S]*?)<\/span><\/div>/g)].map(m => [m[1], m[3], m[2] || m[3]]);

/* Hava kalitesi fixture: veri saatlerinin bir kismi eksik (eslesmeyen saat), bir kismi null. */
/* Eslesme toleransi +-90 dk (mevcut kural): 2-6 arasi bes saatlik bosluk -> 3, 4, 5 eslesmez; 2 ve 6 komsu saati alir. */
function havaKalitesi(data, { bosluk = [2, 3, 4, 5, 6], nullAqi = [9], polenYok = false } = {}) {
  const zaman = [], aqi = [], cim = [], bos = [];
  data.hourly.time.forEach((t, i) => {
    if (bosluk.includes(i % 24)) return;
    zaman.push(t);
    aqi.push(nullAqi.includes(i % 24) ? null : [15, 35, 55, 75, 95, 140][i % 6]);
    cim.push(polenYok ? null : (i % 5) * 30);
    bos.push(null);
  });
  return { hourly: { time: zaman, european_aqi: aqi, alder_pollen: bos, birch_pollen: bos, grass_pollen: cim,
    mugwort_pollen: bos, olive_pollen: bos, ragweed_pollen: bos } };
}

/* Eski kart ile yeni sutunu alan alan karsilastir. */
function esitle(r, etiketSor = true) {
  const E = eskiKartlar(r.eski), Y = yeniSutunlar(r.yeni);
  assert.equal(E.length, 24, 'eski kart sayisi');
  assert.equal(Y.length, 24, 'yeni sutun sayisi');
  const aqSatiri = Y[0].h.aqi !== undefined;
  E.forEach((e, j) => {
    const y = Y[j].h;
    const yer = `saat ${j} (${e.baslik})`;
    assert.equal(metin(y.saat.ham), e.baslik, yer + ' baslik');
    assert.equal(Y[j].aria, e.baslik, yer + ' sutun aria-label');
    assert.equal((y.ikon.ham.match(/<i class="bi ([^ "]+) /) || [])[1], e.ikon, yer + ' ikon');
    assert.equal(y.sicaklik.deger, e.sicaklik, yer + ' sicaklik');
    assert.equal(y.his.deger, e.his, yer + ' his');
    assert.equal(y.yagis.deger, e.yagis, yer + ' yagis');
    assert.equal(y.olasilik.deger, e.olasilik, yer + ' risk');
    assert.equal(y.nem.deger, e.nem, yer + ' nem');
    assert.equal(y.uv.deger, e.uv, yer + ' uv');
    /* Eski: "V km/h YON" tek satir; yeni: hiz ve yon ayri satir, ok ayni aci. */
    assert.equal(`${y.ruzgar.deger} ${y.yon.deger}`.trim(), e.ruzgarTam, yer + ' ruzgar + yon');
    assert.equal(`${y.ani.deger} ${y.yon.deger}`.trim(), e.aniTam, yer + ' ani + yon');
    /* Eski kart hiz yokken oku cizmiyordu (yon etiketi vardi); matriste yon kendi satirinda, yon bilindikce ok cizilir. */
    if (e.okDonus !== null) assert.equal((y.yon.ham.match(/rotate\(([\d.]+)deg\)/) || [])[1], e.okDonus, yer + ' yon oku acisi');
    assert.equal(y.firtina ? (y.firtina.deger.replace(/^⚡ /, '') || null) : null, e.firtina, yer + ' firtina');
    assert.equal(y.sis ? (y.sis.deger.replace(/^🌫️ /, '') || null) : null, e.sis, yer + ' sis');
    if (e.aqi !== null) {
      assert.equal(y.aqi.deger, e.aqi, yer + ' AQI');
      assert.equal(y.polen.deger, e.polen, yer + ' polen');
    } else if (aqSatiri) {
      /* Eski kart eslesmeyen saatte AQ satirini hic cizmiyordu; matriste ayni anlam: Veri yok. */
      assert.equal(y.aqi.deger, 'Veri yok', yer + ' AQI eslesmeyen saat');
      assert.equal(y.polen.deger, 'Veri yok', yer + ' polen eslesmeyen saat');
    }
    if (etiketSor) for (const hc of Y[j].hucreler) {
      if (hc.anahtar === 'saat' || /aria-hidden="true"/.test(hc.nitelik)) continue;
      assert.ok(hc.sr && hc.sr.startsWith(SATIR_ADI[hc.anahtar] + ': '), `${yer} ${hc.anahtar} sr-only satir adi yok: ${hc.sr}`);
    }
  });
  return { E, Y };
}

console.log('v10.9.03 saatlik matris kilidi');
const SATIR_ADI = Object.fromEntries(Array.from(loadWeather(html).saatlikMatrisSatirlari({ firtina: true, sis: true, havaKalitesi: true }), ([a, ad]) => [a, ad]));

/* ── A) ESKİ KART = YENİ MATRİS ─────────────────────────────────── */
const gece = ciz();
test('A1 gercek Karacabey verisi (sisli gece): 24 saatin hepsinde eski kart ile ayni degerler', () => {
  const { E } = esitle(gece);
  assert.ok(E.some(e => e.sis), 'fixture sisli saat icermeli (sis satiri sinanmali)');
  assert.deepEqual(gece.uyarilar, []);
});
test('A2 hava kalitesi + polen saatlik: eslesen saatte ayni etiket, eslesmeyen saatte Veri yok (deger uydurulmaz)', () => {
  const r = ciz({ aq: havaKalitesi(ciz().data) });
  const { E, Y } = esitle(r);
  assert.ok(E.some(e => e.aqi === null) && E.some(e => e.aqi !== null), 'senaryo hem eslesen hem eslesmeyen saat icermeli');
  assert.ok(E.some(e => e.aqi === 'Veri yok'), 'null AQI saati');
  assert.ok(Y.some(y => /text-slate-400/.test(y.h.aqi.sinif)), 'Veri yok hucresi soluk');
});
test('A3 eksik ve sifir degerler: "--" bicimleri eski kartla ayni, gercek 0 korunur', () => {
  const r = ciz({ degistir: d => {
    const i = loadWeather(html, { now: VERI_ANI }).nextHourlyIndex(d.hourly.time, new Date(Date.parse(VERI_ANI)));
    d.hourly.pressure_msl[i] = null;
    d.hourly.temperature_2m[i] = null;
    d.hourly.apparent_temperature[i] = null;
    d.hourly.precipitation_known = d.hourly.time.map((_, k) => k !== i + 1);
    d.hourly.precipitation[i + 2] = 0;
    d.hourly.precipitation_probability[i + 2] = null;
    d.hourly.relative_humidity_2m[i + 3] = null;
    d.hourly.uv_index[i + 3] = null;
    d.hourly.uv_index[i + 4] = 0;
    d.hourly.wind_speed_10m[i + 5] = null;
    d.hourly.wind_gusts_10m[i + 5] = null;
    d.hourly.wind_direction_10m[i + 6] = null;
  } });
  const { Y } = esitle(r);
  assert.equal(Y[0].h.basinc.deger, '--');
  assert.equal(Y[0].h.sicaklik.deger, '--°C');
  assert.equal(Y[0].h.his.deger, '--°C');
  assert.equal(Y[1].h.yagis.deger, '-- mm');
  assert.equal(Y[2].h.yagis.deger, '0 mm');
  assert.equal(Y[2].h.olasilik.deger, '--/100');
  assert.equal(Y[3].h.nem.deger, '%--');
  assert.equal(Y[3].h.uv.deger, '--');
  assert.equal(Y[4].h.uv.deger, '0');
  assert.equal(Y[5].h.ruzgar.deger, '-- km/h');
  assert.equal(Y[5].h.ani.deger, '-- km/h');
  assert.equal(Y[6].h.yon.deger, '--');
  assert.match(Y[5].h.yon.ham, /wind-arrow/, 'hiz eksik ama yon biliniyor: ok yon satirinda');
  assert.ok(!/wind-arrow/.test(Y[6].h.yon.ham), 'yon yokken ok cizilmez');
  assert.ok(!/NaN|undefined|null°|Invalid/.test(metin(r.yeni)));
});
test('A4 firtina: CAPE yuksek tek saat -> Firtina satiri; ayni rozet eski kartla ayni saatte', () => {
  const r = ciz({ degistir: d => {
    const i = loadWeather(html, { now: VERI_ANI }).nextHourlyIndex(d.hourly.time, new Date(Date.parse(VERI_ANI)));
    d.hourly.cape = d.hourly.time.map(() => 0);
    d.hourly.cape[i + 3] = 3200;
    d.hourly.cloud_cover[i + 3] = 95;
  } });
  const { E, Y } = esitle(r);
  assert.equal(E.filter(e => e.firtina).length, 1);
  assert.equal(Y[3].h.firtina.deger, '⚡ Fırtına riski');
  assert.ok(/gh-saat-rozet/.test(Y[3].h.firtina.ham));
  assert.match(Y[0].h.firtina.nitelik, /aria-hidden="true"/, 'bos firtina hucresi okuyucuya bos okunmaz');
});
test('A5 31/12 -> 01/01 kaydirilmis seri: basliklar ve degerler eski kartla ayni', () => {
  const r = ciz({ now: '2026-12-31T18:30:00Z', degistir: d => {
    d.hourly.time = d.hourly.time.map((_, i) => new Date(Date.UTC(2026, 11, 31, 0, 0) + i * 3600000).toISOString().slice(0, 16));
  } });
  const { Y } = esitle(r);
  assert.equal(metin(Y[0].h.saat.ham), '22:00 - 31/12');
  assert.equal(metin(Y[2].h.saat.ham), '00:00 - 01/01');
});

/* ── B) YAPI ────────────────────────────────────────────────────── */
test('B1 24 sutun; her sutunda sabit sutunla ayni satirlar ayni sirada', () => {
  const Y = yeniSutunlar(gece.yeni);
  const et = etiketAnahtarlari(gece.etiket);
  assert.equal(Y.length, 24);
  const beklenen = Array.from(gece.c.saatlikMatrisSatirlari({ sis: true }), ([a]) => a);
  assert.deepEqual(et.map(([a]) => a), beklenen);
  for (const y of Y) assert.deepEqual(y.hucreler.map(h => h.anahtar), beklenen);
  /* Gorunen icerik simge (UV yazi), tam ad title ipucunda. */
  const simgeAdi = h => [...h.matchAll(/<i class="bi (bi-[a-z0-9-]+)" aria-hidden="true"><\/i>/g)].map(m => m[1]).join('+') || h;
  assert.deepEqual(et.map(([, ad]) => simgeAdi(ad)).slice(0, 12),
    ['bi-clock', 'bi-cloud-sun', 'bi-thermometer-half', 'bi-person+bi-thermometer-half', 'bi-cloud-rain', 'bi-umbrella', 'bi-activity', 'bi-moisture', 'UV', 'bi-wind', 'bi-wind+bi-exclamation-lg', 'bi-compass']);
  assert.deepEqual(et.map(([, , tam]) => tam).slice(0, 12),
    ['Saat', 'Hava', 'Sıcaklık', 'Hissedilen', 'Yağış', 'Yağış riski', 'Basınç', 'Nem', 'UV', 'Rüzgâr', 'Rüzgâr hamlesi', 'Rüzgâr yönü']);
});
test('B1b satir simgeleri: dilden bagimsiz, her satirda (UV/AQI disinda) gomulu ikon; ekran okuyucu metni tam ad', () => {
  const c = gece.c;
  for (const [anahtar] of c.saatlikMatrisSatirlari({ firtina: true, sis: true, havaKalitesi: true })) {
    const h = c.saatlikEtiketSimgesi(anahtar);
    if (anahtar === 'uv' || anahtar === 'aqi') { assert.equal(h, '', anahtar + ' yazi kalir'); continue; }
    assert.match(h, /^(<i class="bi bi-[a-z0-9-]+" aria-hidden="true"><\/i>){1,2}$/, anahtar);
    for (const m of h.matchAll(/(bi-[a-z0-9-]+)"/g)) assert.ok(html.includes('.' + m[1] + '::before'), m[1] + ' gomulu ikon kumesinde yok');
  }
  /* Simge HTML dil degiskeni okumaz: ayni anahtar her dilde ayni. */
  assert.ok(!/activeLanguage|dil/.test(extractFunction(html, 'saatlikEtiketSimgesi').replace(/\/\*[\s\S]*?\*\//g, '')), 'simge dile bagli olmamali');
  assert.ok(!/saatlikKisaEtiket/.test(html), 'eski kisa ad tablosu kaldi');
  /* Deger hucrelerindeki sr-only satir adi tam ad kalir. */
  const ilkSutun = yeniSutunlar(gece.yeni)[0];
  assert.match(ilkSutun.hucreler.find(h => h.anahtar === 'sicaklik').ham, /<span class="sr-only">Sıcaklık: <\/span>/);
  assert.match(ilkSutun.hucreler.find(h => h.anahtar === 'yon').ham, /<span class="sr-only">Rüzgâr yönü: <\/span>/);
});
test('B2 her sutun kendi saatinin verisini tasir (sutun j = saatlik indeks ilk+j)', () => {
  const { c, data, ilk } = gece;
  const Y = yeniSutunlar(gece.yeni);
  const T = c.hourlyArray(data, 'temperature_2m'), N = c.hourlyArray(data, 'relative_humidity_2m');
  Y.forEach((y, j) => {
    const i = ilk + j;
    assert.equal(metin(y.h.saat.ham), `${c.safeTimeLabel(data.hourly.time[i])} - ${c.forecastDayMonthLabel(data.hourly.time[i])}`);
    assert.equal(y.h.sicaklik.deger, `${c.fmtNum(T[i])}°C`);
    assert.equal(y.h.basinc.deger, `${c.fmtNum(data.hourly.pressure_msl[i], 0)} hPa`);
    assert.equal(y.h.nem.deger, `%${c.fmtNum(N[i], 0)}`);
  });
});

/* ── C) KOŞULLU SATIRLAR ────────────────────────────────────────── */
test('C1 hava kalitesi yoksa veya hataliysa AQI/polen satiri yok; varsa iki satir', () => {
  const satirlar = r => etiketAnahtarlari(r.etiket).map(([a]) => a);
  assert.ok(!satirlar(gece).includes('aqi') && !satirlar(gece).includes('polen'));
  const hata = ciz({ aq: { error: true } });
  assert.ok(!satirlar(hata).includes('aqi'));
  const var_ = ciz({ aq: havaKalitesi(gece.data) });
  assert.deepEqual(satirlar(var_).slice(-2), ['aqi', 'polen']);
});
test('C2 sis satiri yalniz bir saatte sis varken; sissiz saat hucresi bos ve aria-hidden', () => {
  const Y = yeniSutunlar(gece.yeni);
  assert.ok(Y.some(y => y.h.sis.deger));
  for (const y of Y.filter(y => !y.h.sis.deger)) assert.match(y.h.sis.nitelik, /aria-hidden="true"/);
  const ogle = ciz({ now: '2026-10-08T09:30:00Z' });
  const sisli = yeniSutunlar(ogle.yeni).some(y => y.h.sis && y.h.sis.deger);
  assert.equal(etiketAnahtarlari(ogle.etiket).some(([a]) => a === 'sis'), sisli, 'sis yoksa satir da yok');
});
test('C3 grup ayraci: Yagis, Ruzgar ve ilk ek satir (her iki sutunda ayni)', () => {
  const grup = s => [...s.matchAll(/gh-sh gh-sh-([a-z]+) gh-sh-grup/g)].map(m => m[1]);
  const et = grup(gece.etiket);
  assert.deepEqual(et, ['yagis', 'ruzgar', 'sis']);
  assert.deepEqual(grup(gece.yeni.split('<div class="gh-saat-sutun')[1]), et);
});

/* ── D) GÜN SINIRI ──────────────────────────────────────────────── */
test('D1 yalniz tarihi bir oncekinden farkli sutun gh-saat-gun-basi (ilk sutun asla)', () => {
  for (const r of [gece, ciz({ now: '2026-10-08T05:30:00Z' })]) {
    const Y = yeniSutunlar(r.yeni);
    const tarih = y => metin(y.h.saat.ham).split(' - ')[1];
    Y.forEach((y, j) => {
      const beklenen = j > 0 && tarih(y) !== tarih(Y[j - 1]);
      assert.equal(/gh-saat-gun-basi/.test(y.ekSinif), beklenen, `sutun ${j} ${metin(y.h.saat.ham)}`);
    });
  }
  assert.ok(yeniSutunlar(gece.yeni).every(y => !/gh-saat-gun-basi/.test(y.ekSinif)), '07.10 23:45: ilk sutun 00:00, sonra gun degismez');
});

/* ── E) ERİŞİLEBİLİRLİK VE İŞARETLEME ───────────────────────────── */
const bolum = html.slice(html.indexOf('<section id="hourlyForecastContainer"'), html.indexOf('</section>', html.indexOf('<section id="hourlyForecastContainer"')));
test('E1 etiket sutunu aria-hidden ve kaydiricinin DISINDA; kaydirici odaklanabilir bolge', () => {
  assert.match(bolum, /<div id="hourlyMatrix" class="gh-saat-matris">\s*<div id="hourlyLabels" class="gh-saat-etiketler" aria-hidden="true"><\/div>\s*<div id="hourlyForecast" class="gh-saat-kaydirma hide-scroll drag-scroll" role="region" tabindex="0" aria-label="Saatlik tahmin tablosu sağa ve sola kaydırılabilir"><\/div>\s*<\/div>/);
});
test('E2 oklar gercek dugme: aria-controls, aria-label, baslangicta geri aria-disabled', () => {
  assert.match(bolum, /<button type="button" id="hourlyPrev" class="gh-saat-ok" aria-controls="hourlyForecast" aria-label="Önceki saatler" title="Önceki saatler" aria-disabled="true">/);
  assert.match(bolum, /<button type="button" id="hourlyNext" class="gh-saat-ok" aria-controls="hourlyForecast" aria-label="Sonraki saatler" title="Sonraki saatler">/);
  /* maintainer (TEST geri bildirimi): parmak isareti oklarin ortasinda, duragan; dugme degil, sus. */
  assert.match(bolum, /id="hourlyPrev"[^>]*>[\s\S]*?<\/button>\s*<i class="bi bi-hand-index-thumb gh-kaydir-el" aria-hidden="true"><\/i>\s*<button type="button" id="hourlyNext"/);
});
test('E3 ikon hucresi: ikon aria-hidden, durum metni sr-only ve title', () => {
  for (const y of yeniSutunlar(gece.yeni)) {
    assert.match(y.h.ikon.ham, /<i class="bi [^ "]+ text-sky-300" aria-hidden="true"><\/i><span class="sr-only">Hava: [^<]+<\/span>/);
    assert.match(y.h.ikon.nitelik, / title="[^"]+"/);
  }
});

/* ── F) KAYNAK / CSS ────────────────────────────────────────────── */
const css = (() => { const b = html.indexOf('/* v10.9.03: Saatlik tahmin matrisi.'); return html.slice(b, html.indexOf('@media (min-width: 1024px)', b)); })();
test('F1 matris renkleri tema degiskenlerinden; sabit hex renk yok', () => {
  assert.ok(css.length > 1500, 'CSS blogu bulunamadi');
  for (const v of ['--gh-theme-inner-card-bg', '--gh-theme-inner-card-border', '--gh-theme-card-bg', '--gh-theme-accent-border', '--gh-sabit-rgb', '--gh-sabit-yazi', '--gh-theme-accent'])
    assert.ok(css.includes(`var(${v}`), v);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), 'matris CSS icinde sabit hex renk');
  assert.match(html, /html\[data-scheme="light"\] \.gh-saat-matris \{[^}]*--gh-saat-zebra:[^}]*--gh-saat-golge:/);
});
test('F2 yalniz saat bolumu yatay kayar: overflow-x auto, overflow-y hidden, overscroll contain; saat sutunu sabit, parametre sutunu icerige gore', () => {
  assert.match(css, /\.gh-saat-kaydirma \{[^}]*overflow-x: auto;[^}]*overflow-y: hidden;[^}]*overscroll-behavior-x: contain;/);
  assert.match(css, /\.gh-saat-sutun \{ flex: none; width: var\(--gh-saat-sutun-gen\); \}/);
  assert.match(css, /\.gh-saat-matris \{\s*--gh-saat-sutun-gen: 80px;/);
  /* Excel otomatik sigdirma: sabit piksel genislik yok, o dildeki en uzun ad kadar; ust sinir yalniz emniyet. */
  assert.match(css, /\.gh-saat-etiketler \{[^}]*flex: none;\s*width: max-content;\s*max-width: 50%;/);
  assert.ok(!css.includes('--gh-saat-etiket-gen'), 'sabit etiket genisligi degiskeni geri gelmis');
});
test('F3 otomatik kaydirma yok: ipucu kurulumu yalniz gorunurluk; oklar yalniz tiklaninca kaydirir; dinleyici pasif', () => {
  const ipucu = extractFunction(html, 'setupHourlyScrollCue');
  assert.ok(!/scrollLeft|scrollTo|requestAnimationFrame|IntersectionObserver/.test(ipucu));
  const gez = extractFunction(html, 'setupHourlyNavigation');
  const adim = extractFunction(html, 'ghYatayIlerle');
  /* Tek scrollTo ortak adim fonksiyonunda; saatlik ve 15 gunluk oklar onu cagirir. */
  assert.equal((html.match(/\.scrollTo\(\{ left: hedef/g) || []).length, 1);
  assert.equal((adim.match(/scrollTo\(/g) || []).length, 1);
  assert.match(adim, /prefers-reduced-motion: reduce/);
  assert.match(gez, /const ilerle = yon => \{[\s\S]*ghYatayIlerle\(kaydirici,/);
  assert.match(gez, /addEventListener\("scroll", [\s\S]*\{ passive: true \}\)/);
  assert.ok(!/scrollLeft\s*=/.test(gez + adim + extractFunction(html, 'ghSaatlikKenarDurumu') + extractFunction(html, 'ghYatayKenarDurumu')), 'scrollLeft atamasi yok');
  assert.match(html, /enableMouseDragScroll\(document\.getElementById\("hourlyForecast"\)\);\n  setupHourlyNavigation\(\);/);
});
test('F4 eski kart seciciler kalkti (tema ic kart zemini artik saat sutunlarina uygulanmaz)', () => {
  assert.ok(!/#hourlyForecast > div/.test(html.slice(0, html.indexOf('<body'))), 'stil blogunda eski #hourlyForecast > div kurali');
  assert.ok(!/flex-shrink-0 bg-slate-800 border border-slate-700 p-3 rounded-2xl text-center min-w-\[118px\]/.test(html));
});

/* ── H) 15 GÜNLÜK KART: OKLAR + PARMAK, BAŞLIKTAN TAŞIMA ───────────── */
const kart79 = html.slice(html.indexOf('<section id="weatherChart79"'), html.indexOf('</section>', html.indexOf('<section id="weatherChart79"')));
test('H1 15 gunluk kartta tasima simgesi yok; yerine saatlikle ayni ok grubu, ortada parmak isareti', () => {
  assert.ok(!/bi-arrows-move|chart79Move|data-chart-drag-handle/.test(kart79), 'eski tasima tutamaci kaldi');
  assert.ok(!/chart79Move|data-chart-drag-handle|rs79-move|C\.move/.test(html), 'tutamac kodu/stili kaldi');
  assert.match(kart79, /<div id="chart79Cue" class="hourly-scroll-cue hidden shrink-0" role="group" aria-label="[^"]+"[^>]*><button type="button" id="chart79Prev" class="gh-saat-ok" aria-controls="chart79Scroll" aria-label="Önceki günler" title="Önceki günler" aria-disabled="true"><i class="bi bi-chevron-left" aria-hidden="true"><\/i><\/button><i class="bi bi-hand-index-thumb gh-kaydir-el" aria-hidden="true"><\/i><button type="button" id="chart79Next" class="gh-saat-ok" aria-controls="chart79Scroll" aria-label="Sonraki günler"/);
  assert.match(html, /<div id="chart79Scroll" class="rs79-scroll" tabindex="0"/);
  assert.match(html, /#hourlyScrollCue, #chart79Cue \{ padding: 2px; gap: 2px; min-width: 0; \}/);
});
test('H2 15 gunluk oklar ortak adim ve kenar fonksiyonunu kullanir; kaydirma dinleyicisi pasif; yuklemede kurulur', () => {
  const kur = extractFunction(html, 'setupChart79Navigation');
  assert.match(kur, /ghYatayIlerle\(k,tuval\.getBoundingClientRect\(\)\.width\/gunler,yon\)/);
  assert.match(kur, /aria-disabled'\)!=='true'\)ilerle\(-1\)/);
  assert.match(kur, /ResizeObserver/);
  const kenar = extractFunction(html, 'chart79KenarDurumu');
  assert.match(kenar, /ghYatayKenarDurumu\(k,/);
  assert.match(kenar, /classList\.toggle\('hidden',!\(k&&k\.scrollWidth>k\.clientWidth\+8\)\)/);
  const ciz = extractFunction(html, 'renderWeatherChart79');
  assert.match(ciz, /scrollEl\.addEventListener\('scroll',[\s\S]*?\{passive:true\}\)/);
  assert.match(ciz, /ipucu79\.setAttribute\('aria-label',C\.cue\)/);
  assert.match(html, /setupHourlyNavigation\(\);\n  setupChart79Navigation\(\);/);
});
test('H3 15 gunluk kart bos ust kismindan basili tutularak tasinir; grafik icerigi tasimayi baslatmaz', () => {
  const bas = html.indexOf('root.addEventListener("pointerdown", event => {');
  const blok = html.slice(bas, html.indexOf('}, { passive: true });', bas));
  assert.match(blok, /if \(event\.target\.closest\("#chart79Content"\)\) return;/);
  assert.ok(!/#weatherChart79/.test(blok), 'kartin tamami hala dislaniyor');
  assert.match(blok, /isInteractive\(event\.target\)\) return;/);
  assert.match(html, /\["weather-chart", "#weatherChart79"\]/);
});
test('H4 15 gunluk ok metinleri 4 dilde (UI79_COPY), eski tasima metni yok', () => {
  const kopya = html.slice(html.indexOf('const UI79_COPY = {'), html.indexOf('\n};', html.indexOf('const UI79_COPY = {')));
  for (const dil of ['tr', 'en', 'de', 'ru']) {
    const satir = kopya.split('\n').find(x => x.trim().startsWith(dil + ': {'));
    assert.ok(satir, dil);
    for (const k of ['prev', 'next', 'cue']) assert.match(satir, new RegExp(`\\b${k}:'[^']+'`), `${dil}.${k}`);
    assert.ok(!/\bmove:/.test(satir), `${dil}.move kaldi`);
  }
});

test('H5 kilavuz simge aciklamasi tablodaki simgelerle ayni sirada ve ayni simgeyle; metinler 4 dilde', () => {
  const yardim = html.slice(html.indexOf('<div id="ghHelpCard">'), html.indexOf('id="ghHelpOk"'));
  const liste = yardim.slice(yardim.indexOf('<ul class="gh-yardim-simgeler">'), yardim.indexOf('</ul>', yardim.indexOf('<ul class="gh-yardim-simgeler">')));
  const ogeler = [...liste.matchAll(/<li><span class="gh-yardim-simge text-sky-400" aria-hidden="true">([\s\S]*?)<\/span><span data-gh-i18n>([^<]+)<\/span><\/li>/g)]
    .map(m => [[...m[1].matchAll(/bi-[a-z0-9-]+/g)].map(x => x[0]).join('+') || m[1], m[2]]);
  const c = gece.c;
  const tumu = c.saatlikMatrisSatirlari({ firtina: true, sis: true, havaKalitesi: true });
  const ozel = { uv: ['UV', 'UV indeksi'], aqi: ['AQI', 'Hava kalitesi'] };
  const beklenen = Array.from(tumu, ([anahtar, ad]) => ozel[anahtar] || [[...c.saatlikEtiketSimgesi(anahtar).matchAll(/bi-[a-z0-9-]+/g)].map(x => x[0]).join('+'), ad]);
  assert.deepEqual(ogeler, beklenen);
  const giris = (yardim.match(/<p data-gh-i18n>(Saatlik tahmin tablosu:[^<]*<b>[^<]*<\/b>[^<]*)<\/p>/) || [])[1];
  assert.ok(giris, 'giris paragrafi');
  assert.equal(html.split(giris).length - 1, 3, 'TR kaynak + EN + DE ifade tablosu');
  assert.ok(ru.includes(giris), 'RU ifade');
  for (const k of ['UV indeksi', 'Hava kalitesi']) {
    assert.equal((html.match(new RegExp(`"${k}": "[^"]+"`, 'g')) || []).length, 2, k + ' EN/DE');
    assert.ok(ru.includes(`"${k}": "`), k + ' RU');
  }
});

/* ── G) ÇEVİRİ ──────────────────────────────────────────────────── */
test('G1 yeni metinler EN/DE/RU sozluklerinde', () => {
  const yeni = ['Saat', 'Hava', 'Yağış riski', 'Basınç', 'Rüzgâr hamlesi', 'Rüzgâr yönü', 'Fırtına', 'Önceki saatler', 'Sonraki saatler', 'Saatlik tahmin tablosu sağa ve sola kaydırılabilir'];
  const c = loadWeather(html);
  vm.runInContext(html.match(/const UI_EXACT = \{[\s\S]*?\n\};/)[0] + '\nthis.__UI = UI_EXACT;', c);
  for (const dil of ['en', 'de']) {
    const ek = [...html.matchAll(new RegExp(`Object\\.assign\\(UI_EXACT\\.${dil}, \\{([\\s\\S]*?)\\n\\}\\);`, 'g'))].map(m => m[1]).join('\n');
    for (const k of yeni) assert.ok(new RegExp(`"${k}": "[^"]+"`).test(ek) || c.__UI[dil][k], `${dil}: ${k}`);
  }
  for (const k of yeni) assert.ok(ru.includes(`"${k}": "`), `ru: ${k}`);
  for (const k of ['Sıcaklık', 'Hissedilen', 'Yağış', 'Nem', 'Rüzgâr', 'Polen', 'Veri yok']) assert.ok(c.__UI.en[k] && c.__UI.de[k], k);
});

console.log(hatalar.length
  ? `v10.9.03 saatlik matris: FAIL (${hatalar.length} hata / ${gecen + hatalar.length})`
  : `v10.9.03 saatlik matris: PASS (${gecen} test)`);
process.exit(hatalar.length ? 1 : 0);
