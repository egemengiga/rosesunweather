/**
 * v10.8.89 — SAATLİK KART BAŞLIĞINDA GÜN/AY KİLİDİ (ağsız)
 *
 * Talep (maintainer, 19.10.2026): "Saatlik Tahmin - 24 Saat" kartlarının başlığı
 * yalnız saat yerine "HH:mm - GG/AA" olsun; saat kalın, tarih normal ağırlıkta,
 * aynı satırda. Tarih kartın KENDİ tahmin zamanından, tahmin konumunun saat
 * diliminde üretilir; cihaz saati, bugünün tarihi veya kart sırası kullanılmaz.
 *
 * Bu dosya kilitler:
 *   A) Aynı gün, 23:00 → 00:00, ay sonu, yıl sonu (31/12 → 01/01), artık gün
 *   B) Aynı an farklı konumlarda o konumun takvim gününü verir
 *   C) Cihaz saat dilimi (TZ) ve "şimdi" sonucu değiştirmez
 *   D) Geçersiz/eksik zaman tarih uydurmaz; başlık yalnız saate düşer
 *   E) DST tekrar eden saat (Berlin 25.10.2026 02:00) ofset etiketini korur, gün aynı
 *   F) renderHourly: her kart başlığı = kendi zaman damgasının yerel saati + gün/ayı
 *      (gerçek Karacabey verisi ve 31/12 → 01/01 kaydırılmış seri), tek satır işaretleme
 *   G) 24 saat biçimi üç dilde korunur
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');

const KOK = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');

// Alt süreç kipi (C): cihaz saat dilimi farklıyken aynı etiketleri bas.
if (process.argv[2] === '--tz-cocuk') {
  const c = loadWeather(html, { tz: 'Europe/Istanbul' });
  const girdiler = ['2026-10-19T23:00', '2026-10-20T00:00', '2026-12-31T23:00', '2027-01-01T00:00', '2026-10-19T21:30:00Z'];
  process.stdout.write(JSON.stringify(girdiler.map(t => [c.safeTimeLabel(t), c.forecastDayMonthLabel(t)])));
  process.exit(0);
}

let gecen = 0;
const hatalar = [];
function test(ad, fn) {
  try { fn(); gecen++; console.log(`  ✓ ${ad}`); }
  catch (e) { hatalar.push(ad); console.log(`  ✗ ${ad}\n    ${e.message.split('\n').join('\n    ')}`); }
}

const ist = loadWeather(html, { tz: 'Europe/Istanbul' });
const gm = (t, c = ist) => c.forecastDayMonthLabel(t);

/* ── A) TAKVİM GEÇİŞLERİ ─────────────────────────────────────────── */
test('A1 ayni gun: 11:00 → 19/10', () => {
  assert.equal(ist.safeTimeLabel('2026-10-19T11:00'), '11:00');
  assert.equal(gm('2026-10-19T11:00'), '19/10');
});
test('A2 gece yarisi: 23:00 → 19/10, 00:00 → 20/10', () => {
  assert.equal(gm('2026-10-19T23:00'), '19/10');
  assert.equal(gm('2026-10-20T00:00'), '20/10');
});
test('A3 ay sonu: 31/10 23:00 → 01/11 00:00', () => {
  assert.equal(gm('2026-10-31T23:00'), '31/10');
  assert.equal(gm('2026-11-01T00:00'), '01/11');
});
test('A4 yil sonu: 31/12 23:00 → 01/01 00:00', () => {
  assert.equal(gm('2026-12-31T23:00'), '31/12');
  assert.equal(gm('2027-01-01T00:00'), '01/01');
});
test('A5 artik gun ve subat sonu', () => {
  assert.equal(gm('2028-02-29T12:00'), '29/02');
  assert.equal(gm('2028-03-01T00:00'), '01/03');
  assert.equal(gm('2027-02-28T23:00'), '28/02');
  assert.equal(gm('2027-03-01T00:00'), '01/03');
});

/* ── B) KONUMUN SAAT DİLİMİ ──────────────────────────────────────── */
test('B1 ayni an (19.10 21:30 UTC) her konumda kendi takvim gunu', () => {
  const an = '2026-10-19T21:30:00Z';
  const beklenen = {
    'Europe/Istanbul': ['00:30', '20/10'],
    'Asia/Tokyo': ['06:30', '20/10'],
    'America/New_York': ['17:30', '19/10'],
    'Australia/Sydney': ['08:30', '20/10'],
    'America/Los_Angeles': ['14:30', '19/10'],
    'UTC': ['21:30', '19/10']
  };
  for (const [tz, [saat, gun]] of Object.entries(beklenen)) {
    const c = loadWeather(html, { tz });
    assert.equal(c.safeTimeLabel(an), saat, tz + ' saat');
    assert.equal(c.forecastDayMonthLabel(an), gun, tz + ' gun');
  }
});
test('B2 Open-Meteo yerel saat metni konumun gununu verir (ofsetsiz ve ofsetli)', () => {
  const tokyo = loadWeather(html, { tz: 'Asia/Tokyo' });
  assert.equal(tokyo.forecastDayMonthLabel('2026-12-31T23:00'), '31/12');
  assert.equal(tokyo.forecastDayMonthLabel('2027-01-01T00:00'), '01/01');
  assert.equal(gm('2026-10-19T23:00+03:00'), '19/10');
  assert.equal(gm('2026-10-19T21:00Z'), '20/10');
});

/* ── C) CİHAZ SAATİ VE "ŞİMDİ" BAĞIMSIZLIĞI ──────────────────────── */
test('C1 cihaz TZ farkli (Los Angeles, Kiritimati, UTC) → ayni etiketler', () => {
  const sonuclar = ['America/Los_Angeles', 'Pacific/Kiritimati', 'UTC'].map(TZ => {
    const r = spawnSync(process.execPath, [__filename, '--tz-cocuk'], { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  });
  const beklenen = JSON.stringify([['23:00', '19/10'], ['00:00', '20/10'], ['23:00', '31/12'], ['00:00', '01/01'], ['00:30', '20/10']]);
  for (const s of sonuclar) assert.equal(s, beklenen);
});
test('C2 "simdi" farkli (yil once/sonra) → ayni etiket', () => {
  for (const now of ['2020-01-01T00:00:00Z', '2026-10-19T08:00:00Z', '2031-06-15T12:00:00Z']) {
    const c = loadWeather(html, { now, tz: 'Europe/Istanbul' });
    assert.equal(c.forecastDayMonthLabel('2026-12-31T23:00'), '31/12');
    assert.equal(c.forecastDayMonthLabel('2027-01-01T00:00'), '01/01');
  }
});

/* ── D) TARİH UYDURULMAZ ─────────────────────────────────────────── */
test('D1 gecersiz/eksik zaman → bos (2026-02-31 marta kaymaz)', () => {
  for (const v of [null, undefined, '', 'abc', '2026-02-31T10:00', '2026-13-01T10:00', '2026-10-19T25:00']) {
    assert.equal(gm(v), '', String(v));
  }
});

/* ── E) DST TEKRAR EDEN SAAT ─────────────────────────────────────── */
test('E1 Berlin 25.10.2026 02:00 iki kez: ofset etiketi korunur, gun 25/10', () => {
  const ber = loadWeather(html, { tz: 'Europe/Berlin' });
  const anlar = ['2026-10-24T23:00:00Z', '2026-10-25T00:00:00Z', '2026-10-25T01:00:00Z', '2026-10-25T02:00:00Z'];
  const etiket = ber.buildForecastTimeLabels(anlar);
  assert.deepEqual(etiket, ['01:00', '02:00 (UTC+02:00)', '02:00 (UTC+01:00)', '03:00']);
  assert.deepEqual(anlar.map(t => ber.forecastDayMonthLabel(t)), ['25/10', '25/10', '25/10', '25/10']);
});

/* ── F) renderHourly ENTEGRASYONU ────────────────────────────────── */
const FIX = path.join(__dirname, 'fixtures', 'v10.8.73-karacabey-sis');
const anahtar = { best_match: 'best', ecmwf_ifs025: 'ecmwf', gfs_seamless: 'gfs', icon_seamless: 'icon' };
const sonuclar = () => Object.entries(anahtar).map(([modelParam, key]) => ({
  source: { key, modelParam }, data: JSON.parse(fs.readFileSync(path.join(FIX, modelParam + '.json'), 'utf8'))
}));
// v10.9.03: saatlik matris sutun basligi. Saat kalin span, gun/ay ayri span (gorselde ikinci satir);
// metin icerigi yine "HH:mm - GG/AA" (ayrac yalniz gorselde gizli).
const BASLIK = /<p class="gh-sh gh-sh-saat[^"]*"><span class="font-bold[^"]*">([^<]*)<\/span>((?:<span class="gh-saat-ayrac">[^<]*<\/span><span class="gh-saat-tarih">[^<]*<\/span>)?)<\/p>/g;

const VERI_ANI = '2026-10-07T20:45:00Z';
function kartlariCiz(now, zamanlariDegistir) {
  // Ensemble verinin kendi aninda kurulur (bayat veri kapisi); cizim istenen "simdi" ile.
  const kurucu = loadWeather(html, { now: VERI_ANI, tz: 'Europe/Istanbul' });
  const data = kurucu.buildWeightedEnsemble(sonuclar()).data;
  if (zamanlariDegistir) data.hourly.time = zamanlariDegistir(data.hourly.time);
  const c = loadWeather(html, { now, tz: 'Europe/Istanbul' });
  c.window.RealityLightning = require('../reality-lightning.js');
  c.window.RealityFog = require('../reality-fog.js');
  c.renderHourly(data);
  const cikti = c.nodes.hourlyForecast.innerHTML;
  const kartSayisi = (cikti.match(/<div class="gh-saat-sutun[ "]/g) || []).length;
  const basliklar = [...cikti.matchAll(BASLIK)].map(m => ({ saat: m[1], ek: m[2].replace(/<[^>]+>/g, '') }));
  const ilk = c.nextHourlyIndex(data.hourly.time, new c.Date());
  return { c, data, cikti, kartSayisi, basliklar, ilk, uyarilar: [...kurucu.__warnings, ...c.__warnings] };
}
// Bağımsız kâhin: Open-Meteo yerel saat metni zaten konumun takvimindedir.
const kahin = t => { const m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return { saat: `${m[4]}:${m[5]}`, ek: ` - ${m[3]}/${m[2]}` }; };

test('F1 gercek Karacabey verisi (07.10 23:45): 24 kartin her basligi kendi saat + gun/ayi (ilk kart 00:00 - 08/10)', () => {
  const r = kartlariCiz('2026-10-07T20:45:00Z');
  assert.equal(r.kartSayisi, 24);
  assert.equal(r.basliklar.length, 24, 'her kartta tek satir baslik');
  const beklenen = r.data.hourly.time.slice(r.ilk, r.ilk + 24).map(kahin);
  assert.deepEqual(r.basliklar, beklenen);
  assert.deepEqual(r.basliklar[0], { saat: '00:00', ek: ' - 08/10' });
  assert.deepEqual(r.uyarilar, []);
});
test('F2 kaydirilmis seri: 31/12 22:00 → 01/01 21:00, yil gecisi dogru', () => {
  const r = kartlariCiz('2026-12-31T18:30:00Z', t => t.map((_, i) => {
    const d = new Date(Date.UTC(2026, 11, 31, 0, 0) + i * 3600000);
    return d.toISOString().slice(0, 16);
  }));
  assert.equal(r.kartSayisi, 24);
  const beklenen = r.data.hourly.time.slice(r.ilk, r.ilk + 24).map(kahin);
  assert.deepEqual(r.basliklar, beklenen);
  assert.deepEqual(r.basliklar.slice(0, 3), [
    { saat: '22:00', ek: ' - 31/12' }, { saat: '23:00', ek: ' - 31/12' }, { saat: '00:00', ek: ' - 01/01' }]);
  assert.deepEqual(r.uyarilar, []);
});
test('F3 isaretleme (v10.9.03 matris): sutun basligi ilk cocuk, saat kalin span + gun/ay span; ikon hemen altinda; her satir sr-only adiyla', () => {
  const r = kartlariCiz('2026-10-07T20:45:00Z');
  const kart = r.cikti.split('<div class="gh-saat-sutun')[1];
  assert.match(kart, /^"? ?[^>]*role="group" aria-label="00:00 - 08\/10">/);
  assert.match(kart, /^[^>]*><p class="gh-sh gh-sh-saat[^"]*"><span class="font-bold[^"]*">00:00<\/span><span class="gh-saat-ayrac"> - <\/span><span class="gh-saat-tarih">08\/10<\/span><\/p><div class="gh-sh gh-sh-ikon"[^>]*><i class="bi /);
  for (const satir of ['Hava:', 'Sıcaklık:', 'Hissedilen:', 'Yağış:', 'Yağış riski:', 'Nem:', 'UV:', 'Rüzgâr:', 'Rüzgâr hamlesi:', 'Rüzgâr yönü:']) {
    assert.ok(kart.includes(`<span class="sr-only">${satir}`), satir);
  }
});
test('F4 statik CSS: whitespace-nowrap ve font-bold gomulu Tailwind blogunda', () => {
  const blok = html.slice(html.indexOf('<style id="gh-tailwind-statik">'), html.indexOf('</style>', html.indexOf('<style id="gh-tailwind-statik">')));
  assert.ok(blok.length > 1000);
  assert.match(blok, /\.whitespace-nowrap\s*\{\s*white-space:\s*nowrap/);
  assert.match(blok, /\.font-bold\s*\{\s*font-weight:\s*700/);
});

/* ── G) 24 SAAT BİÇİMİ ───────────────────────────────────────────── */
test('G1 tr/en/de saat etiketi 24 saat (AM/PM yok)', () => {
  for (const loc of ['tr-TR', 'en-GB', 'de-DE']) {
    const c = loadWeather(html, { tz: 'Europe/Istanbul' });
    c.activeLocale = loc;
    assert.equal(c.safeTimeLabel('2026-10-19T23:00'), '23:00', loc);
    assert.equal(c.safeTimeLabel('2026-10-19T13:00'), '13:00', loc);
  }
});

console.log(hatalar.length
  ? `v10.8.89 saatlik tarih: FAIL (${hatalar.length} hata / ${gecen + hatalar.length})`
  : `v10.8.89 saatlik tarih: PASS (${gecen} test)`);
process.exit(hatalar.length ? 1 : 0);
