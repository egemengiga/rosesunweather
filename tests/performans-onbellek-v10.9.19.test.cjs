'use strict';
/* v10.9.19 PERFORMANS ONBELLEKLERI — KILIT (cevrimdisi, tarayicisiz, saniyelik).
 *
 * v10.9.19 uc saf hesabi onbellege aldi; meteorolojik sonucun DEGISMEMESI sarttir:
 *   1) nearestHourlyIndex: ayristirilmis zaman dizisi + (dizi, hedef an) sonucu
 *   2) parseIstanbulDate: tam ISO metnin (metin, saat dilimi) -> milisaniye sonucu
 *   3) translateUiText: dil basina sirali + derlenmis kalip listesi
 * Bu test her onbellekli sonucu, AYNI girdide ONBELLEKSIZ referansla karsilastirir:
 *   - (1)/(2) icin referans v10.9.18 dongusunun birebir kopyasidir (asagida).
 *   - (3) icin referans, her cagridan once onbellek bosaltilarak alinan sonuctur.
 * Ayrica onbellegin gecersizlenmesi gereken durumlar kilitlenir: dizinin yerinde
 * degismesi, saat dilimi degisimi, donen Date nesnesinin degistirilmesi, Rusca
 * kalip listesinin calisma aninda yerinde (splice) degismesi.
 * Ayrintili kanit (18 konum x 2 an, 160 bin ceviri, mutasyon): v10.9.19 CHANGELOG. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');
const { extractFunction } = require('./lib/source-functions.cjs');

const kok = path.join(__dirname, '..');
const html = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(kok, 'index.html'), 'utf8');
let kontrol = 0;
const ok = (kosul, mesaj) => { kontrol++; assert.ok(kosul, mesaj); };

/* ── 1-2) Zaman: v10.9.18 referansi (onbelleksiz) ─────────────────────── */
const c = loadWeather(html, { now: '2026-10-25T00:30:00Z', tz: 'Europe/Berlin' });
ok(typeof c.nearestHourlyIndex === 'function' && typeof c.parseIstanbulDate === 'function', 'uretim fonksiyonlari yuklendi');
ok(/nearestHourlyIndex\.onbellek/.test(extractFunction(html, 'nearestHourlyIndex')), 'nearestHourlyIndex onbellegi fonksiyonun KENDI icinde (tek basina yuklenebilir)');
const refNearest = (times, targetDate) => {
  if (!times || !times.length) return -1;
  let bestIndex = -1, bestDiff = Infinity;
  times.forEach((t, i) => {
    if (t === null || t === undefined) return;
    const timeMs = c.safeTimeMs(t);
    if (!Number.isFinite(timeMs)) return;
    const diff = Math.abs(timeMs - targetDate.getTime());
    if (diff < bestDiff) { bestDiff = diff; bestIndex = i; }
  });
  return bestIndex;
};
// Referans safeTimeMs de onbellekli olabilir; bu yuzden parse sonucunu ayrica
// onbellek bosaltilarak (cold) ve dolu (warm) karsilastiririz.
const parseSoguk = s => { if (c.parseIstanbulDate.onbellek) c.parseIstanbulDate.onbellek.clear(); const d = c.parseIstanbulDate(s); return d ? d.getTime() : null; };
const parseSicak = s => { c.parseIstanbulDate(s); const d = c.parseIstanbulDate(s); return d ? d.getTime() : null; };

let tohum = 1911;
const rnd = n => { tohum = (tohum * 1103515245 + 12345) % 2147483648; return tohum % n; };
const pad = x => String(x).padStart(2, '0');
const bolgeler = ['Europe/Berlin', 'America/Havana', 'Australia/Lord_Howe', 'Europe/Istanbul', 'Asia/Kolkata'];
const gunler = ['2026-03-08', '2026-03-29', '2026-10-04', '2026-10-25', '2026-11-01', '2026-02-31'];
const metin = () => {
  const g = gunler[rnd(gunler.length)], h = pad(rnd(25)), m = pad([0, 0, 30, 45, 61][rnd(5)]);
  return [`${g}T${h}:${m}`, `${g}T${h}:${m}:00+03:00`, g, `${g}T${h}:${m}Z`, 'bozuk', ` ${g}T${h}:${m} `][rnd(6)];
};
for (let tur = 0; tur < 120; tur++) {
  c.activeLocationTimeZone = bolgeler[rnd(bolgeler.length)];
  const dizi = Array.from({ length: 1 + rnd(40) }, () => rnd(12) === 0 ? null : metin());
  for (let k = 0; k < 12; k++) {
    const hedef = new c.Date(Date.parse('2026-02-28T00:00Z') + rnd(260 * 1440) * 60000);
    ok(c.nearestHourlyIndex(dizi, hedef) === refNearest(dizi, hedef), `nearestHourlyIndex == v10.9.18 referansi (${c.activeLocationTimeZone})`);
    const s = dizi[rnd(dizi.length)] || metin();
    ok(parseSicak(s) === parseSoguk(s), `parseIstanbulDate onbellekli == onbelleksiz: ${s}`);
    if (rnd(5) === 0) dizi[rnd(dizi.length)] = metin();                       // yerinde degisim
    if (rnd(7) === 0) c.activeLocationTimeZone = bolgeler[rnd(bolgeler.length)]; // ayni dizi, yeni bolge
  }
}
// Donen Date degistirilirse onbellek bozulmaz.
c.activeLocationTimeZone = 'Europe/Istanbul';
const d1 = c.parseIstanbulDate('2026-10-25T03:00'); const ms1 = d1.getTime(); d1.setTime(0);
ok(c.parseIstanbulDate('2026-10-25T03:00').getTime() === ms1, 'donen Date nesnesi degistirilince onbellek etkilenmez');
// Ayni metin, farkli bolge -> farkli an (anahtar bolgeyi icerir).
c.activeLocationTimeZone = 'Asia/Kolkata';
ok(c.parseIstanbulDate('2026-10-25T03:00').getTime() !== ms1, 'saat dilimi degisince bolgesiz metin yeni bolgede cozulur');
// Metin disi eleman: onbelleksiz eski yol (ayni sonuc).
const karisik = ['2026-10-25T01:00', 1792900000000, '2026-10-25T02:00'];
ok(c.nearestHourlyIndex(karisik, new c.Date('2026-10-25T02:10:00+05:30')) === refNearest(karisik, new c.Date('2026-10-25T02:10:00+05:30')), 'sayi elemanli dizi eski yoldan ayni sonuc');

/* ── 3) Ceviri kaliplari ──────────────────────────────────────────────── */
const bas = html.indexOf('const SUPPORTED_LANGUAGES'), son = html.indexOf('const originalTextByNode');
ok(bas >= 0 && son > bas, 'ceviri dilimi bulundu');
const depo = new Map();
const b = { localStorage: { getItem: k => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) }, navigator: { language: 'tr-TR' }, Intl, console };
vm.createContext(b);
vm.runInContext(fs.readFileSync(path.join(kok, 'i18n-ru.js'), 'utf8'), b);
for (const ad of ['ghCihazDili', 'ghDilKarari', 'ghDilKarariOku']) vm.runInContext(extractFunction(html, ad), b);
vm.runInContext(html.slice(bas, son) + '\n;globalThis.__t = { UI_EXACT, UI_PHRASES, translateUiText };', b);
const { UI_EXACT, UI_PHRASES, translateUiText } = b.__t;
const soguk = (s, dil) => { if (translateUiText.kalipOnbellegi) translateUiText.kalipOnbellegi.clear(); return translateUiText(s, dil); };
const derlem = [...new Set([...Object.keys(UI_EXACT.en), ...UI_PHRASES.en.map(p => p[0]), ...UI_PHRASES.de.map(p => p[0])])];
const ornek = [];
for (let i = 0; i < 220; i++) ornek.push(derlem[rnd(derlem.length)] + ' ' + derlem[rnd(derlem.length)] + ' 12°C 30 km/sa');
for (const dil of ['en', 'de', 'ru']) {
  const beklenen = ornek.map(s => soguk(s, dil));
  const sicak = ornek.map(s => translateUiText(s, dil));
  ok(JSON.stringify(sicak) === JSON.stringify(beklenen), `translateUiText(${dil}) onbellekli == onbelleksiz (${ornek.length} birlesik metin)`);
}
// Rusca kalip listesi yerinde degisirse onbellek yenilenir (sozluk gec yukleme taklidi).
const ruKopya = UI_PHRASES.ru.slice();
translateUiText(ornek[0], 'ru');
UI_PHRASES.ru.splice(0, UI_PHRASES.ru.length, ...ruKopya.slice(0, 40));
ok(ornek.every(s => translateUiText(s, 'ru') === soguk(s, 'ru')), 'RU kalip listesi splice ile degisince onbellek yeniden kurulur');
UI_PHRASES.ru.splice(0, UI_PHRASES.ru.length, ...ruKopya);
ok(ornek.every(s => translateUiText(s, 'ru') === soguk(s, 'ru')), 'RU kalip listesi geri yuklenince onbellek yeniden kurulur');
// Ayni dizide tek eleman degisirse (ayni uzunluk) onbellek yenilenir.
const i0 = UI_PHRASES.en.findIndex(p => p[0] === 'Sabah');
ok(i0 >= 0, 'EN kaliplarinda Sabah var');
const eskiCift = UI_PHRASES.en[i0];
translateUiText('Xyz Sabah Qwe', 'en');
UI_PHRASES.en[i0] = ['Sabah', 'KILIT-TEST'];
ok(/KILIT-TEST/.test(translateUiText('Xyz Sabah Qwe', 'en')) && translateUiText('Xyz Sabah Qwe', 'en') === soguk('Xyz Sabah Qwe', 'en'), 'tek kalip yerinde degisince onbellek yenilenir');
UI_PHRASES.en[i0] = eskiCift;

console.log(`v10.9.19 performans onbellekleri: ${kontrol}/${kontrol} PASS`);
