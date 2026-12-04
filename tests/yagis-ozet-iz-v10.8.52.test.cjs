#!/usr/bin/env node
/* v10.8.52 — GÜNLÜK ÖZETTE İZ YAĞIŞI TOPLANMAZ, ŞEMSİYE ARALIĞI GERÇEK RİSK SAATİNE DAYANIR.
 *
 * Saha vakası (maintainer, 26.09.2026 ~17:16, Bandırma, canlı v10.8.51):
 *   Özet: "geceden yarın öğlene kadar (19:00–15:00) hafif veya yerel yağmur
 *   görülebilir, bu nedenle küçük şemsiye iyi fikir olabilir"
 *   Saatlik kartlar: 19:00–01:00 0 mm / olasılık 0–5; sonrası 0,02–0,1 mm, en çok 30.
 * Kök neden (GPT bağımsız incelemesi, burada ölçüldü):
 *   1) summarizeSegment saatlik miktarları precipSum olarak topluyor; şemsiye
 *      kararının "amount >= 0.1" dalı, tek tek iz gürültüsü olan saatlerin
 *      toplamıyla tetikleniyordu (0,02 + 0,02 + 0,07 + ... >= 0,1).
 *   2) umbrellaSaatAraligi dilimin ilk/son satırını yazıyordu; risk 02:00'de
 *      başlasa bile aralık 19:00'dan başlıyordu.
 * Düzeltme, yeni eşik icat etmez: saatin iz gürültüsü sayılması mevcut
 * TRACE_RAIN_MAX_MM + traceRainSignalFromValues sözleşmesidir (olasılık >= 35,
 * model oyu >= 45 ya da nemli yağış kodu); 35 mevcut şemsiye olasılık eşiğidir.
 *
 * A) Gerçek fikstürün ilk 26 saati desteksiz iz: bu saatlere şemsiye YOK.
 *    v29 beşinci dönem ertesi 20:00'deki gerçek yağışı da kapsar; o uyarı korunur.
 * B) 03:00–05:00 destekli iz (olasılık 40) → şemsiye var, aralık 03:00'te başlar.
 * C) Sabah 0,8 mm / olasılık 60 → uyarı korunur (zayıflatılmaz), aralık 07:00.
 *    Sabah 0,6 mm / olasılık 20 → zayıf yağış miktarı tek başına yine sayılır.
 * D) Her şemsiye cümlesinin başlangıç ve bitiş saati, saatlik kartta risk
 *    taşıyan bir saattir (desteksiz iz değil ya da olasılık >= 35).
 * U) Fonksiyon düzeyi: summarizeSegment + buildSegmentUmbrellaDecision.
 *
 * Kullanım: node tests/yagis-ozet-iz-v10.8.52.test.cjs   (GH_HEDEF=<url> ile yayımlı ortam)
 */
'use strict';
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
/* GH_KOK: yerel hedefte başka bir kök (mutasyon denetimi için). */
const KOK_SECENEK = process.env.GH_KOK ? { kok: process.env.GH_KOK } : {};
const FIKSTUR = require('./fixtures/gece-yuksek-ince-bulut/marmarakoy-2026-09-26.json');
const LAT = 40.3531, LON = 27.9763, TZ = 'Europe/Istanbul';
const SIMDI = L.yerelToMs('2026-09-26T17:16', TZ);   // saha ekran görüntüsü anı

let kontrol = 0;
const hatalar = [];
const dogrula = (k, m) => { kontrol++; if (!k) hatalar.push(m); return k; };

/* Fikstürde verilen saatleri dört modelde aynı değere çeker (ensemble aynı değeri üretir). */
function fikstur(degisiklik) {
  const y = JSON.parse(JSON.stringify(FIKSTUR.yanitlar));
  if (degisiklik) for (const v of Object.values(y)) {
    const H = v.yerel.hourly;
    H.time.forEach((t, i) => {
      if (!degisiklik.saatler.includes(t)) return;
      H.precipitation[i] = degisiklik.mm;
      H.precipitation_probability[i] = degisiklik.olasilik;
      H.weather_code[i] = degisiklik.kod;
    });
  }
  return y;
}

/* Yağış dışındaki dış kaynaklar (radar, uydu, istasyon, wttr) kapatılır: karar yalnız model saatlerinden. */
function sayfaDisKapat() {
  const alt = window.fetch;
  window.fetch = function (girdi) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (/api\.open-meteo\.com\/v1\/forecast/.test(url)) return alt.apply(this, arguments);
    if (!/^https?:/.test(url) || /^https?:\/\/(127\.0\.0\.1|localhost)/.test(url) || url.startsWith(location.origin)) return alt.apply(this, arguments);
    return Promise.resolve(new Response('test: dis kaynak kapali', { status: 503 }));
  };
}

async function sayfaVaka(fx) {
  sayfaSahteSaat(fx.simdiMs);
  sayfaSaglayici(fx);
  (new Function(fx.disKodu))();
  try { localStorage.setItem('gh_long_range_open_v1', 'false'); } catch (e) {}
  await getWeather(fx.lat, fx.lon, 'Marmarakoy', { selectionMode: 'manual' });
  const k = fx.lat.toFixed(4) + '_' + fx.lon.toFixed(4);
  for (let i = 0; i < 400 && hasActiveWeatherRequestForCoord(k); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 2500));
  const d = lastWeatherRenderSnapshot.cache.activeData;
  const H = d.hourly;
  const bas = nextHourlyIndex(H.time, new Date());
  const cards = todayClothingSegments(d, {}, {});
  const last = cards[cards.length - 1];
  const end = last ? H.time.indexOf(last.sonSaat || last.time) : bas - 1;
  const saatler = [];
  for (let i = Math.max(0, bas); i <= end; i++) {
    const mm = isValidNumber(H.precipitation[i]) ? Number(H.precipitation[i]) : 0;
    const olasilik = isValidNumber(H.precipitation_probability[i]) ? Number(H.precipitation_probability[i]) : 0;
    const oy = H.ensemble_rain_vote_pct ? H.ensemble_rain_vote_pct[i] : null;
    const izDestekli = traceRainSignalFromValues(H.weather_code[i], mm, olasilik, H.relative_humidity_2m[i], oy);
    const desteksizIz = mm > 0 && mm <= TRACE_RAIN_MAX_MM && !izDestekli;
    saatler.push({ t: H.time[i], saat: H.time[i].slice(11, 16), mm, olasilik, kod: H.weather_code[i], oy,
      riskli: (mm > 0 && !desteksizIz) || olasilik >= 35 });
  }
  const ozet = ((document.getElementById('aiWeatherSummary') || {}).innerText || '').replace(/\s+/g, ' ').trim();
  return { surum: document.getElementById('ghVersionLine').textContent.trim(), ozet, saatler };
}

/* Fonksiyon düzeyi (sahte saat içinde): sentetik dilim satırları. */
function sayfaBirim() {
  const satir = (t, rain, prob, code = 3, humidity = 80, rainVotePct = 0) => ({
    time: t, temp: 18, feels: 18, code, rain, rainKnown: true, prob, humidity, uv: 0,
    cloudCover: 90, cloudLow: 10, cloudMid: 10, cloudHigh: 90, wind: 8, windDir: 30, gust: 15, rainVotePct
  });
  const gece = ['2026-09-26T19:00', '2026-09-26T20:00', '2026-09-26T21:00', '2026-09-26T22:00', '2026-09-26T23:00', '2026-09-27T00:00', '2026-09-27T01:00', '2026-09-27T02:00', '2026-09-27T03:00', '2026-09-27T04:00', '2026-09-27T05:00', '2026-09-27T06:00'];
  const meta = { key: 'night', label: 'Gece', short: 'Gece', icon: 'bi-moon-stars' };
  const vaka = (ad, degerler) => {
    const rows = gece.map((t, i) => satir(t, ...(degerler[i] || [0, 0])));
    const seg = summarizeSegment(meta, rows, '2026-09-26', null);
    const karar = buildSegmentUmbrellaDecision(seg, {});
    return { ad, need: karar.need, precipSum: seg.precipSum, semsiyeYagisToplami: seg.semsiyeYagisToplami, riskIlkSaat: seg.riskIlkSaat || null, riskSonSaat: seg.riskSonSaat || null };
  };
  const iz = [0, 5];
  return [
    // Marmarakoy gecesinin kendisi: 0,02–0,07 mm, olasılık <= 18, kod 3, oy 0
    vaka('desteksiz-iz-toplami', [iz, iz, [0, 1], [0, 2], [0, 4], [0, 5], [0, 5], [0.02, 5], [0.02, 5], [0.07, 7], [0.07, 13], [0.04, 18]]),
    vaka('olasilik-destekli-iz', [iz, iz, iz, iz, iz, iz, iz, iz, [0.2, 40], [0.2, 40], iz, iz]),
    vaka('yagis-kodu-destekli-iz', [iz, iz, iz, iz, iz, iz, iz, iz, [0.2, 20, 51, 80], iz, iz, iz]),
    vaka('oy-destekli-iz', [iz, iz, iz, iz, iz, iz, iz, iz, [0.2, 20, 3, 80, 50], iz, iz, iz]),
    vaka('zayif-miktar-dusuk-olasilik', [iz, iz, iz, iz, iz, iz, iz, iz, [0.6, 20], iz, iz, iz]),
    vaka('anlamli-yagis', [iz, iz, iz, iz, iz, iz, iz, iz, [1.2, 50, 61], [0.4, 50, 61], iz, iz]),
    vaka('yalniz-olasilik', [iz, iz, iz, iz, iz, iz, iz, iz, iz, [0, 40], iz, iz]),
    vaka('kuru', [])
  ];
}

const ev = (s, fn, ...a) => s.ev(`${L.SAYFA_YARDIMCI}\n(${fn.toString()})(${a.map(x => JSON.stringify(x)).join(',')})`);
const SEMSIYE = /şemsiye|umbrella|Regenschirm/i;
const aralik = ozet => [...ozet.matchAll(/\((\d{2}:\d{2})(?:–(\d{2}:\d{2}))?\)/g)].map(m => ({ bas: m[1], son: m[2] || m[1] }));

/* D) Özetteki her aralığın uçları, saatlik kartta risk taşıyan saatler olmalı. */
function uclariDenetle(ad, r) {
  for (const a of aralik(r.ozet)) {
    // Clock labels repeat on different dates. Only actual risk-bearing rows
    // within the displayed horizon may support an endpoint (never first HH:mm).
    const bas = r.saatler.find(x => x.saat === a.bas && x.riskli);
    const son = r.saatler.find(x => x.saat === a.son && x.riskli);
    dogrula(bas && bas.riskli, `${ad}: aralık başı ${a.bas} saatlik kartta risk taşımıyor (${bas ? `${bas.mm} mm / ${bas.olasilik}` : 'saat yok'})`);
    dogrula(son && son.riskli, `${ad}: aralık sonu ${a.son} saatlik kartta risk taşımıyor (${son ? `${son.mm} mm / ${son.olasilik}` : 'saat yok'})`);
  }
}

async function kos(sen) {
  const s = await surucuBaslat({ hedef: HEDEF, dil: sen.dil || 'tr', ...KOK_SECENEK });
  try {
    const r = await ev(s, sayfaVaka, { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: fikstur(sen.degisiklik), disKodu: `(${sayfaDisKapat.toString()})()` });
    const istisna = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|503|ERR_|test: |AbortError|iptal|yanıt vermedi|eksik veri/i.test(h));
    return { ...r, istisna };
  } finally { await s.kapat(); }
}

(async () => {
  const saat = (gun, hh) => `2026-09-${gun}T${hh}:00`;
  const SENARYO = [
    { ad: 'A-gercek-1716' },
    { ad: 'B-iz-destekli-03', degisiklik: { saatler: [saat(27, '03'), saat(27, '04'), saat(27, '05')], mm: 0.2, olasilik: 40, kod: 51 } },
    { ad: 'C-sabah-anlamli', degisiklik: { saatler: [saat(27, '07'), saat(27, '08'), saat(27, '09')], mm: 0.8, olasilik: 60, kod: 61 } },
    { ad: 'C-sabah-zayif-dusuk-olasilik', degisiklik: { saatler: [saat(27, '08')], mm: 0.6, olasilik: 20, kod: 3 } },
    { ad: 'B-iz-destekli-03-EN', dil: 'en', degisiklik: { saatler: [saat(27, '03'), saat(27, '04'), saat(27, '05')], mm: 0.2, olasilik: 40, kod: 51 } }
  ];
  const R = {};
  for (const sen of SENARYO) R[sen.ad] = await kos(sen);
  const U = await (async () => {
    const s = await surucuBaslat({ hedef: HEDEF, dil: 'tr', ...KOK_SECENEK });
    try { await s.ev(`${L.SAYFA_YARDIMCI}\nsayfaSahteSaat(${SIMDI})`); return await ev(s, sayfaBirim); } finally { await s.kapat(); }
  })();

  const surum = R['A-gercek-1716'].surum;
  console.log(`Hedef ${HEDEF} · sürüm ${surum}`);
  for (const [ad, r] of Object.entries(R)) {
    if (r.__hata) { hatalar.push(`${ad}: KOSU HATASI ${r.__hata}`); continue; }
    console.log(`  ${ad.padEnd(30)} ${r.ozet.replace(/^(HAVA DURUMU GÜNLÜK ÖZETİ|DAILY WEATHER SUMMARY|TÄGLICHE WETTERZUSAMMENFASSUNG)\s*/i, '').slice(0, 230)}`);
    dogrula(r.istisna.length === 0, `${ad}: sayfa hatası ${JSON.stringify(r.istisna).slice(0, 200)}`);
    dogrula(r.ozet.length > 40, `${ad}: özet boş`);
    uclariDenetle(ad, r);
  }

  /* A) gerçek vaka */
  const A = R['A-gercek-1716'];
  if (!A.__hata) {
    const ilk26 = A.saatler.slice(0, 26);
    const riskliSaat = ilk26.filter(x => x.riskli);
    dogrula(riskliSaat.length === 0, `A: ilk26 saat desteksiz iz olmalı: ${riskliSaat.map(x => x.t).join(',')}`);
    const yeniUfukRiski = A.saatler.slice(26).filter(x => x.riskli);
    if (yeniUfukRiski.length === 0) {
      dogrula(!SEMSIYE.test(A.ozet), `A: bütün ufuk kuru iken şemsiye: ${A.ozet}`);
    } else {
      // The archived providers explicitly predict rain at 2026-09-27 20:00:
      // ICON 0.3mm/78, ECMWF 0.4mm/56, GFS 0.4mm/82. Do not erase it to
      // satisfy the obsolete four-period/26-hour oracle.
      dogrula(yeniUfukRiski.some(x => x.t === '2026-09-27T20:00'), 'A: archived fifth-period rain exists');
      dogrula(SEMSIYE.test(A.ozet) && /yarın akşam.*20:00/i.test(A.ozet), 'A: preserve genuine tomorrow-evening rain');
      dogrula(aralik(A.ozet).every(a => a.bas === '20:00' && a.son === '20:00'), 'A: unsupported first26 trace must not create another interval');
    }
    dogrula(!/\(19:00/.test(A.ozet), 'A: interval must not start at dry segment boundary');
  }
  /* B) iz destekli yağış 03:00'te başlıyor */
  for (const ad of ['B-iz-destekli-03', 'B-iz-destekli-03-EN']) {
    const B = R[ad];
    if (B.__hata) continue;
    dogrula(SEMSIYE.test(B.ozet), `${ad}: destekli iz yağışında şemsiye önerisi kayboldu`);
    const a = aralik(B.ozet);
    dogrula(a.length >= 1 && a[0].bas === '03:00', `${ad}: aralık 03:00'te başlamıyor: ${JSON.stringify(a)}`);
    dogrula(!/\(19:00/.test(B.ozet), `${ad}: aralık 19:00'dan başlıyor`);
  }
  /* C) anlamlı sabah yağışı korunur */
  const C = R['C-sabah-anlamli'];
  if (!C.__hata) {
    dogrula(/şemsiye almak iyi fikir|şemsiye\/yağmurluk alın|şemsiye veya yağmurluk/i.test(C.ozet), `C: anlamlı sabah yağışında güçlü şemsiye uyarısı yok: "${C.ozet.slice(0, 260)}"`);
    const a = aralik(C.ozet);
    dogrula(a.length >= 1 && a[0].bas === '07:00', `C: aralık 07:00'de başlamıyor: ${JSON.stringify(a)}`);
  }
  const C2 = R['C-sabah-zayif-dusuk-olasilik'];
  if (!C2.__hata) {
    dogrula(SEMSIYE.test(C2.ozet), `C2: 0,6 mm (zayıf yağış miktarı) düşük olasılıkta şemsiye önerisi kayboldu`);
    const a = aralik(C2.ozet);
    dogrula(a.length >= 1 && a[0].bas === '08:00' && a[0].son === '08:00', `C2: aralık yalnız 08:00 olmalı: ${JSON.stringify(a)}`);
  }

  /* U) fonksiyon düzeyi */
  if (U.__hata) hatalar.push(`U: KOSU HATASI ${U.__hata}`);
  else {
    const u = Object.fromEntries(U.map(x => [x.ad, x]));
    console.log('  birim: ' + U.map(x => `${x.ad}=${x.need}${x.riskIlkSaat ? ` [${x.riskIlkSaat.slice(11)}–${(x.riskSonSaat || '').slice(11)}]` : ''}`).join(' · '));
    dogrula(u['desteksiz-iz-toplami'].need === 'none', `U: desteksiz iz toplamı (${u['desteksiz-iz-toplami'].precipSum} mm) şemsiye üretti: ${u['desteksiz-iz-toplami'].need}`);
    dogrula(Math.abs(u['desteksiz-iz-toplami'].precipSum - 0.22) < 1e-9, `U: precipSum değişmemeli (dilim kartı ve haftalık özet onu gösterir): ${u['desteksiz-iz-toplami'].precipSum}`);
    for (const ad of ['olasilik-destekli-iz', 'yagis-kodu-destekli-iz', 'oy-destekli-iz', 'zayif-miktar-dusuk-olasilik', 'yalniz-olasilik']) {
      dogrula(['optional', 'recommended', 'required'].includes(u[ad].need), `U: ${ad} şemsiye üretmeli, ${u[ad].need}`);
    }
    dogrula(u['anlamli-yagis'].need === 'required', `U: anlamlı yağış (1,2 + 0,4 mm, olasılık 50) "required" kalmalı, ${u['anlamli-yagis'].need}`);
    dogrula(u['kuru'].need === 'none', `U: kuru dilim ${u['kuru'].need}`);
    dogrula(u['olasilik-destekli-iz'].riskIlkSaat === '2026-09-27T03:00' && u['olasilik-destekli-iz'].riskSonSaat === '2026-09-27T04:00', `U: olasılık destekli iz risk aralığı 03:00–04:00 olmalı: ${u['olasilik-destekli-iz'].riskIlkSaat}–${u['olasilik-destekli-iz'].riskSonSaat}`);
    dogrula(u['yalniz-olasilik'].riskIlkSaat === '2026-09-27T04:00', `U: yalnız olasılık (04:00) risk saati: ${u['yalniz-olasilik'].riskIlkSaat}`);
    dogrula(u['desteksiz-iz-toplami'].riskIlkSaat === null, `U: desteksiz izde risk saati olmamalı: ${u['desteksiz-iz-toplami'].riskIlkSaat}`);
  }

  if (hatalar.length) {
    console.log(`\nYAGIS OZET IZ: BAŞARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.forEach(h => console.log('  ✗ ' + h));
    process.exit(1);
  }
  console.log(`\nYAGIS OZET IZ: GEÇTİ — ${kontrol}/${kontrol} kontrol (gerçek vaka + destekli iz + anlamlı yağış + aralık uçları + birim)`);
})().catch(e => { console.error('YAGIS OZET IZ: KOSU HATASI', e); process.exit(1); });
