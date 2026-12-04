/**
 * v10.8.48 — DST / SAAT DILIMI KAPISI (gercek Chromium, gercek IANA verisi)
 *
 * NEDEN VAR (25.09.2026, canli v10.8.47 turu, Claude Code):
 *   Open-Meteo `timezone=auto` yanitindaki TUM yerel dizeleri (gunluk + saatlik)
 *   tek bir `utc_offset_seconds` ile yazar. Bu, 9 gercek yanitta %100 olculdu
 *   (tests/fixtures/open-meteo-dst/, iso ve unixtime ciftleri). Saatlik eksen
 *   v10.7.24'ten beri UTC'den yeniden kuruluyordu; gunluk sunrise/sunset ise
 *   konumun IANA diliminde okunuyordu:
 *     Auckland 27.09.2026: dize "06:03", gercek 07:03 NZDT -> 1 sa ERKEN
 *     Bremen   26.10.2025: dize "08:11", gercek 07:11 CET  -> 1 sa GEC
 *   Haftalik Sabah/Oglen/Aksam/Gece pencereleri bu yuzden 1 saat kayiyordu.
 *   Ayrica "dun/yarin" +-86400000 ms ile bulunuyordu; 23/25 saatlik gunde yanlis
 *   takvim gunune dusuyordu (Auckland 28.09 00:00 saati 26.09 Gece dilimine).
 *
 * YONTEM:
 *   - Uygulamanin KENDI fetchModel hatti calisir (DST saatlik onarimi dahil);
 *     yalniz fetch, gercek saglayici yanitiyla yanitlanir.
 *   - Beklenen degerler bu dosyada, uygulama fonksiyonlari KULLANILMADAN,
 *     Intl.DateTimeFormat (IANA) ile hesaplanir. Hicbir yerde sabit ofset veya
 *     "gun 24 saattir" varsayimi yoktur.
 *   - 2026 sonbahar gecisleri (Berlin 25.10, New York/Los Angeles 01.11) henuz
 *     tahmin ufkunda degil. Bunlar icin yanit, gercek yanitlarla birebir
 *     dogrulanan saglayici kuraliyla uretilir; kuralin kendisi once 2025
 *     gercek yanitlarina karsi SINANIR (oz-dogrulama), tutmazsa test durur.
 *
 * KULLANIM:
 *   node tests/dst-saat-dilimi-v10.8.48.test.cjs
 *   GH_HEDEF=https://test.rosesunweather.com/ node tests/dst-saat-dilimi-v10.8.48.test.cjs
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const SunCalc = require('../suncalc.js');

const HEDEF = process.env.GH_HEDEF || 'yerel';
const FIKSTUR = path.join(__dirname, 'fixtures', 'open-meteo-dst');

/* ── Bagimsiz zaman yardimcilari (yalniz Intl) ── */
const bicimler = new Map();
function parcala(ms, tz) {
  let f = bicimler.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    bicimler.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  const iki = n => String(n).padStart(2, '0');
  return { ...p, gun: `${p.year}-${iki(p.month)}-${iki(p.day)}`, saat: `${iki(p.hour)}:${iki(p.minute)}` };
}
function ofsetMs(ms, tz) {
  const p = parcala(ms, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
function yerelToMs(dize, tz) {
  const m = String(dize).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  const istenen = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = istenen;
  for (let i = 0; i < 4; i++) t = istenen - ofsetMs(t, tz);
  const geri = parcala(t, tz);
  if (`${geri.gun}T${geri.saat}` !== dize) throw new Error(`yerel saat yok/iki kez: ${dize} ${tz}`);
  return t;
}
function gunEkle(gun, n) {
  const [y, m, d] = gun.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const dakikaTaban = ms => Math.floor(ms / 60000) * 60000;

/* ── Saglayici kodlama kurali: mutlak an -> sabit ofsetli yerel dize ── */
function saglayiciDizesi(ms, ofsetSn, saniyesiz = true) {
  const d = new Date(ms + ofsetSn * 1000).toISOString();
  return saniyesiz ? d.slice(0, 16) : d.slice(0, 19);
}

/* 2026 sonbahar yaniti: gunes olaylari SunCalc (astronomik, uygulamadan bagimsiz),
 * saglayici ofseti = ilk gun yerel gece yarisindaki IANA ofseti (Intl). */
function yanitUret({ ad, tz, lat, lon, ilkGun, gunSayisi }) {
  const gunler = Array.from({ length: gunSayisi }, (_, k) => gunEkle(ilkGun, k));
  const baslangic = yerelToMs(`${ilkGun}T00:00`, tz);
  const ofsetSn = ofsetMs(baslangic, tz) / 1000;
  const olay = gunler.map(g => SunCalc.getTimes(new Date(yerelToMs(`${g}T12:00`, tz)), lat, lon));
  const saatUnix = Array.from({ length: gunSayisi * 24 }, (_, i) => baslangic / 1000 + i * 3600);
  const govde = (iso) => ({
    latitude: lat, longitude: lon, timezone: tz, utc_offset_seconds: ofsetSn,
    daily: {
      time: gunler,
      sunrise: olay.map(o => iso ? saglayiciDizesi(o.sunrise.getTime(), ofsetSn) : Math.floor(o.sunrise.getTime() / 1000)),
      sunset: olay.map(o => iso ? saglayiciDizesi(o.sunset.getTime(), ofsetSn) : Math.floor(o.sunset.getTime() / 1000))
    },
    hourly: {
      time: saatUnix.map(s => iso ? saglayiciDizesi(s * 1000, ofsetSn) : s),
      temperature_2m: saatUnix.map(() => 10)
    }
  });
  return { ad, tz, lat, lon, uretilmis: true, iso: govde(true), unix: govde(false) };
}

let kontrol = 0;
const hatalar = [];
function dogrula(kosul, mesaj) { kontrol++; if (!kosul) hatalar.push(mesaj); return kosul; }

/* ── Sayfa ici calistirici: uygulamanin kendi hatti, ham sonuc doner ── */
const SAYFA = fx => `(async () => {
  const fx = ${JSON.stringify(fx)};
  const orjinal = window.fetch;
  window.fetch = async (url, secenek) => {
    const u = String(url);
    if (u.includes('open-meteo.com/v1/forecast') && u.includes('latitude=' + fx.lat + '&')) {
      const govde = u.includes('timeformat=unixtime') ? fx.unix : fx.iso;
      return new Response(JSON.stringify(govde), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return orjinal(url, secenek);
  };
  let sonuc;
  try { sonuc = await fetchModel(modelSources.find(s => s.key === 'best'), fx.lat, fx.lon); }
  finally { window.fetch = orjinal; }
  const data = sonuc.data;
  const oncekiTz = activeLocationTimeZone;
  setActiveLocationTimeZone(data.timezone);
  try {
    const saatler = data.hourly.time.slice();
    data.hourly = { ...data.hourly, precipitation: saatler.map(() => 1), temperature_2m: saatler.map((_, i) => i) };
    const gunes = data.daily.time.map(g => { const s = daySunInfo(data, g); return { g, sr: s.sunrise.getTime(), ss: s.sunset.getTime(), yedek: s.fallback }; });
    const dilim = buildDailySegments(data).flatMap(d => d.segments.filter(s => s.available).map(s => ({
      gun: d.dayKey, anahtar: s.key, ilk: safeTimeMs(s.time), son: safeTimeMs(s.sonSaat), adet: s.precipSum, ortIdx: s.avgTemp })));
    const etiketler = buildForecastTimeLabels(saatler);
    /* Sahte simdi: yalniz senkron cagrilar icin, hemen geri alinir. */
    const sahteSimdi = (ms, is) => {
      const Gercek = Date;
      class Sahte extends Gercek { constructor(...a) { if (a.length) super(...a); else super(ms); } static now() { return ms; } }
      window.Date = Sahte;
      try { return is(); } finally { window.Date = Gercek; }
    };
    const simdiSonuclari = (fx.simdiKontrolleri || []).map(k => sahteSimdi(k.simdi, () => {
      if (k.tur === 'kiyafet') { const s = todayClothingSegments(data, null, null)[0]; return s ? s.dayKey + '|' + s.key + '|' + safeTimeMs(s.time) : null; }
      if (k.tur === 'tavsiye') return formatAdviceTime(new Date(k.hedef), false);
      if (k.tur === 'tehlike') { const i = data.hourly.time.findIndex(t => safeTimeMs(t) === k.hedef); return i < 0 ? 'INDEKS-YOK' : hazardTimeLabel(data, { startIndex: i }, 'YEDEK'); }
      return null;
    }));
    return {
      tz: data.timezone, zamanModu: data.timeline_mode || null,
      gunluk: { time: data.daily.time, sunrise: data.daily.sunrise, sunset: data.daily.sunset },
      saatler, saatMs: saatler.map(t => safeTimeMs(t)), etiketler, gunes, dilim, simdiSonuclari
    };
  } finally { setActiveLocationTimeZone(oncekiTz); }
})()`;

function senaryoDenetle(fx, r) {
  const tz = fx.tz;
  const on = fx.ad;
  const gercekSr = new Map(), gercekSs = new Map();
  // Gun anahtari dizinle eslenir: unixtime gunluk time alani sabit ofsetli gece
  // yarisidir ve sonbahar gecisinden sonra bir onceki takvim gunune duser.
  fx.iso.daily.time.forEach((g, i) => {
    gercekSr.set(g, dakikaTaban(fx.unix.daily.sunrise[i] * 1000));
    gercekSs.set(g, dakikaTaban(fx.unix.daily.sunset[i] * 1000));
  });

  // 1) Gunes olaylari: her gun, bagimsiz mutlak anla birebir
  let gunesHata = 0;
  for (const x of r.gunes) {
    const sr = gercekSr.get(x.g), ss = gercekSs.get(x.g);
    const ok = dogrula(x.sr === sr && x.ss === ss && x.yedek === false,
      `${on} ${x.g} gunes: app ${parcala(x.sr, tz).saat}/${parcala(x.ss, tz).saat} bagimsiz ${parcala(sr, tz).saat}/${parcala(ss, tz).saat}`);
    if (!ok) gunesHata++;
  }

  // 2) DST olmayan gunlerde dize bayt bayt ayni kalmali (Turkiye dahil)
  fx.iso.daily.time.forEach((g, i) => {
    const sabit = ofsetMs(gercekSr.get(g), tz) / 1000 === fx.iso.utc_offset_seconds;
    if (sabit) {
      dogrula(r.gunluk.sunrise[i] === fx.iso.daily.sunrise[i] && r.gunluk.sunset[i] === fx.iso.daily.sunset[i],
        `${on} ${g}: DST farki yokken gunluk dize degisti (${fx.iso.daily.sunrise[i]} -> ${r.gunluk.sunrise[i]})`);
    }
  });

  // 3) Saatlik eksen: gercek anlar kumesiyle birebir, eksik/mukerrer yok, etiketler gun icinde tekil
  const gunKume = new Set(fx.iso.daily.time);
  const beklenenAnlar = fx.unix.hourly.time.map(s => s * 1000).filter(ms => gunKume.has(parcala(ms, tz).gun));
  dogrula(JSON.stringify(r.saatMs) === JSON.stringify(beklenenAnlar),
    `${on} saatlik eksen: ${r.saatMs.length} satir, beklenen ${beklenenAnlar.length}`);
  const gunBasi = {};
  beklenenAnlar.forEach(ms => { const g = parcala(ms, tz).gun; gunBasi[g] = (gunBasi[g] || 0) + 1; });
  const tekil = new Map();
  r.saatMs.forEach((ms, i) => { const k = parcala(ms, tz).gun + '|' + r.etiketler[i]; tekil.set(k, (tekil.get(k) || 0) + 1); });
  dogrula([...tekil.values()].every(n => n === 1), `${on} ayni gun icinde tekrar eden saat etiketi var`);

  // 4) Dilimler: her saat satiri dogru mantiksal gune ve dilime
  const beklenen = new Map();
  r.saatMs.forEach((ms, i) => {
    let gun = parcala(ms, tz).gun;
    if (gercekSr.has(gun) && ms < gercekSr.get(gun)) gun = gunEkle(gun, -1);
    let anahtar = 'night';
    if (gercekSr.has(gun)) {
      const sr = gercekSr.get(gun), ss = gercekSs.get(gun), D = Math.max(1, ss - sr);
      if (ms >= sr && ms < ss) anahtar = ms < sr + D * 0.34 ? 'morning' : ms < sr + D * 0.68 ? 'noon' : 'evening';
    }
    const k = gun + '|' + anahtar;
    if (!beklenen.has(k)) beklenen.set(k, []);
    beklenen.get(k).push({ ms, i });
  });
  let dilimHata = 0;
  const gorulen = new Set();
  for (const s of r.dilim) {
    const k = s.gun + '|' + s.anahtar; gorulen.add(k);
    const b = beklenen.get(k) || [];
    const ort = b.length ? b.reduce((a, x) => a + x.i, 0) / b.length : null;
    const ok = dogrula(b.length === s.adet && s.ilk === b[0]?.ms && s.son === b[b.length - 1]?.ms && Math.abs(s.ortIdx - ort) < 1e-9,
      `${on} ${s.gun} ${s.anahtar}: app ${parcala(s.ilk, tz).gun.slice(5)} ${parcala(s.ilk, tz).saat}-${parcala(s.son, tz).gun.slice(5)} ${parcala(s.son, tz).saat} (${s.adet} sa) / beklenen ` +
      (b.length ? `${parcala(b[0].ms, tz).gun.slice(5)} ${parcala(b[0].ms, tz).saat}-${parcala(b[b.length - 1].ms, tz).gun.slice(5)} ${parcala(b[b.length - 1].ms, tz).saat} (${b.length} sa)` : 'yok'));
    if (!ok) dilimHata++;
  }
  for (const k of beklenen.keys()) {
    if (!dogrula(gorulen.has(k), `${on} ${k}: beklenen dilim uygulamada yok`)) dilimHata++;
  }
  return { gunesHata, dilimHata, gunBasi };
}

(async () => {
  let s = null;
  const kapat = async kod => { try { if (s) await s.kapat(); } catch {} process.exit(kod); };
  process.on('SIGINT', () => kapat(130));
  process.on('SIGTERM', () => kapat(143));
  try {
    const gercekler = fs.readdirSync(FIKSTUR).filter(f => f.endsWith('.json')).sort()
      .map(f => ({ ad: f.replace(/\.json$/, ''), ...JSON.parse(fs.readFileSync(path.join(FIKSTUR, f), 'utf8')) }));

    /* Oz-dogrulama: saglayici kurali gercek yanitlari birebir uretiyor mu? */
    for (const fx of gercekler) {
      const off = fx.iso.utc_offset_seconds;
      const ilkGeceYarisi = yerelToMs(`${fx.iso.daily.time[0]}T00:00`, fx.tz);
      dogrula(ofsetMs(ilkGeceYarisi, fx.tz) / 1000 === off, `oz-dogrulama ${fx.ad}: utc_offset_seconds ilk gun ofsetine esit degil`);
      const esit = fx.unix.daily.sunrise.every((u, i) => saglayiciDizesi(u * 1000, off) === fx.iso.daily.sunrise[i])
        && fx.unix.hourly.time.every((u, i) => saglayiciDizesi(u * 1000, off) === fx.iso.hourly.time[i]);
      dogrula(esit, `oz-dogrulama ${fx.ad}: saglayici kodlama kurali gercek yaniti uretemedi`);
    }
    if (hatalar.length) throw new Error('Saglayici kurali gercek yanitlarla tutmuyor; uretilmis senaryolar guvenilmez:\n' + hatalar.join('\n'));

    const uretilmis = [
      yanitUret({ ad: 'berlin-2026-uretilmis', tz: 'Europe/Berlin', lat: 53.0793, lon: 8.8017, ilkGun: '2026-10-22', gunSayisi: 7 }),
      yanitUret({ ad: 'newyork-2026-uretilmis', tz: 'America/New_York', lat: 40.7128, lon: -74.006, ilkGun: '2026-10-29', gunSayisi: 7 }),
      yanitUret({ ad: 'losangeles-2026-uretilmis', tz: 'America/Los_Angeles', lat: 34.0522, lon: -118.2437, ilkGun: '2026-10-29', gunSayisi: 7 })
    ];

    /* "Dun / yarin" kontrolleri: gecis gunlerinin kenarlarinda sahte simdi. */
    const simdiEkle = (fx, tur, simdiYerel, hedefYerel, beklenenFn) => {
      fx.simdiKontrolleri = fx.simdiKontrolleri || [];
      fx.beklenenler = fx.beklenenler || [];
      fx.simdiKontrolleri.push({ tur, simdi: yerelToMs(simdiYerel, fx.tz), hedef: hedefYerel ? yerelToMs(hedefYerel, fx.tz) : null });
      fx.beklenenler.push({ tur, simdiYerel, hedefYerel, beklenenFn });
    };
    const oncekiGunGecesi = (fx, simdiYerel) => {
      const ms = yerelToMs(simdiYerel, fx.tz);
      const g = parcala(ms, fx.tz).gun;
      const [y, m, d] = g.split('-').map(Number);
      const i = fx.iso.daily.time.indexOf(g);
      const sr = i >= 0 ? dakikaTaban(fx.unix.daily.sunrise[i] * 1000) : null;
      return (sr !== null && ms < sr) ? `${gunEkle(g, -1)}|night` : null;
    };
    const auckland = gercekler.find(f => f.ad === 'auckland-2026');
    // 28.09 00:30 NZDT: 23 saatlik 27.09 gununden sonraki gece yarisi (hata B)
    simdiEkle(auckland, 'kiyafet', '2026-09-28T00:30', null, fx => oncekiGunGecesi(fx, '2026-09-28T00:30'));
    // 26.09 23:30 NZST: ertesi gun 23 saat; "yarin" 27.09 olmali
    simdiEkle(auckland, 'tavsiye', '2026-09-26T23:30', '2026-09-27T12:00', () => 'YARIN');
    simdiEkle(auckland, 'tehlike', '2026-09-26T23:30', '2026-09-27T13:00', () => 'YARIN');
    for (const fx of uretilmis) {
      const gecis = { 'Europe/Berlin': '2026-10-25', 'America/New_York': '2026-11-01', 'America/Los_Angeles': '2026-11-01' }[fx.tz];
      // Gecis gunu 25 saat: gece yarisindan 24 sa sonrasi hala ayni gun. "Yarin" ertesi takvim gunu olmali.
      simdiEkle(fx, 'tavsiye', `${gecis}T00:30`, `${gunEkle(gecis, 1)}T12:00`, () => 'YARIN');
      simdiEkle(fx, 'tehlike', `${gecis}T00:30`, `${gunEkle(gecis, 1)}T13:00`, () => 'YARIN');
      simdiEkle(fx, 'kiyafet', `${gunEkle(gecis, 1)}T00:30`, null, f => oncekiGunGecesi(f, `${gunEkle(gecis, 1)}T00:30`));
    }

    s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
    const surum = await s.ev(`(document.getElementById('ghVersionLine')||{}).textContent||''`);
    console.log(`Hedef: ${s.url} · başlık "${s.surum}" · sürüm satırı "${String(surum).trim()}"`);
    await bekle(3000);   // uygulamanin kendi ilk yuklemesi otursun

    const tablo = [];
    for (const fx of [...gercekler, ...uretilmis]) {
      const r = await s.ev(SAYFA(fx));
      if (!r || r.__hata) { dogrula(false, `${fx.ad}: sayfa hatasi ${r && r.__hata}`); continue; }
      const d = senaryoDenetle(fx, r);
      const simdiSatir = [];
      (fx.beklenenler || []).forEach((b, i) => {
        const deger = r.simdiSonuclari[i];
        const yarinMetni = 'Yarın';
        let ok;
        if (b.tur === 'kiyafet') {
          const bek = b.beklenenFn(fx);
          ok = dogrula(bek !== null && typeof deger === 'string' && deger.startsWith(bek + '|'),
            `${fx.ad} simdi=${b.simdiYerel}: ilk kiyafet dilimi ${deger} / beklenen ${bek}`);
        } else {
          ok = dogrula(typeof deger === 'string' && deger.startsWith(yarinMetni),
            `${fx.ad} simdi=${b.simdiYerel}, hedef ${b.hedefYerel}: "${deger}" / beklenen "${yarinMetni} ..."`);
        }
        simdiSatir.push(`${b.tur}:${ok ? '✓' : '✗'}`);
      });
      const gunluk = Object.entries(d.gunBasi).filter(([, n]) => n !== 24).map(([g, n]) => `${g.slice(5)}=${n}sa`).join(',') || 'hepsi 24';
      tablo.push(`${fx.ad.padEnd(26)} ${fx.tz.padEnd(20)} güneş ${d.gunesHata ? '✗' + d.gunesHata : '✓'}  dilim ${d.dilimHata ? '✗' + d.dilimHata : '✓'}  gün uzunluğu: ${gunluk}  ${simdiSatir.join(' ')}`);
    }
    console.log(tablo.join('\n'));
    const sayfaHatalari = s.sayfaHatalari.filter(h => !/Failed to fetch|NetworkError|429|ERR_/i.test(h));
    dogrula(sayfaHatalari.length === 0, `sayfa istisnalari: ${sayfaHatalari.slice(0, 3).join(' | ')}`);
  } catch (e) {
    hatalar.push('KOSU HATASI: ' + (e && e.stack || e));
  }
  if (hatalar.length) {
    console.log(`\nDST KAPISI: BASARISIZ — ${hatalar.length}/${kontrol} kontrol`);
    hatalar.slice(0, 40).forEach(h => console.log('  ✗ ' + h));
    if (hatalar.length > 40) console.log(`  ... (+${hatalar.length - 40})`);
    return kapat(1);
  }
  console.log(`\nDST KAPISI: GEÇTİ — ${kontrol}/${kontrol} kontrol`);
  return kapat(0);
})();
