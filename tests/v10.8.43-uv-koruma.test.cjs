// v10.8.58: clear/dry UV>=3 still recommends cream; sunglasses need UV>=6 or timed glare.
/*
 * v10.8.43 — UV KORUMA KARARI TEK YERDE + KÜRESEL MATRİS (23.09.2026)
 *
 * maintainer'in kararları (23.09.2026):
 *   - WHO gibi UV 3'ten itibaren güneş kremi de önerilir.
 *   - Bulutlu havada UV SAYISINA dokunulmaz; Şu An kartına not eklenir
 *     (model tahmini, bulutsuz gökyüzü değeri, yoğun bulut uyarısı).
 *   - Güneş gözlüğü UV'den AYRI da değerlendirilir (kamaşma, UV400).
 *   - Özet ve dilim kartları AYNI UV kararını kullanır; geçmiş saatler
 *     tavsiyeyi etkilemez, kalan günün riski kaçmaz.
 *
 * Bölümler:
 *   1. Kademe sınırları (WHO): 2.9/3.0/5.9/6.0, geçersiz girdi
 *   2. Tavsiye penceresi: gerçek todayClothingSegments + sahte saat
 *   3. Dilim kartları (gerçek clothingAdvice): krem, SPF, kamaşma, gece
 *   4. Şu An kartı notu (uvSimdiNotu)
 *   5. Tek sahip sözleşmesi: özet/kart/iki UV yolu merkezi fonksiyonlarda
 *   6. KÜRESEL MATRİS (SİMÜLASYON): 45 konum × 4 tarih × 7 yerel saat.
 *      UV, gerçek güneş yüksekliğinden açık gökyüzü yaklaşımıyla üretilir
 *      (UVI ≈ 12,5·μ^2,42, ozon 300 DU). Gerçek API verisi DEĞİLDİR; karar
 *      fonksiyonlarının saat/dilim/yarımküre/kutup davranışını sınar.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.GH_TEST_ROOT
  ? path.resolve(process.env.GH_TEST_ROOT)
  : path.resolve(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const SunCalc = require(path.join(root, 'suncalc.js'));

let gecen = 0;
function kontrol(ad, kosul) {
  assert.ok(kosul, `BASARISIZ: ${ad}`);
  gecen += 1;
}

const mutasyon = process.env.GH_TEST_MUTATION || '';
const MUTASYONLAR = {
  'yalniz-oglen': [
    '.filter(s => s && gunesAksesuarKarari(s, sharedContext).uvKademe);',
    '.filter(s => s && s.key === "noon" && gunesAksesuarKarari(s, sharedContext).uvKademe);'],
  'orta-kademede-krem-yok': [
    'extras.push("şapka", gunes.uvKademe === "yuksek" ? "güneş kremi (SPF 50+)" : "güneş kremi");',
    'extras.push("şapka");'],
  'krem-esigi-6': ['const UV_KORUMA_MIN = 3;', 'const UV_KORUMA_MIN = 6;'],
  'parlama-kapali': ['const kamasma = exposure?.kamasma === true;', 'const kamasma = false;'],
  'gecmis-saatler-de-girsin': [
    'if (rowMs === null || (firstFutureMs !== null && rowMs < firstFutureMs)) return;',
    'if (rowMs === null) return;'],
  'not-bulutu-gormesin': [
    'yogunBulutUyarisi: yogunBulut && uvKorumaKademesi(deger) !== null',
    'yogunBulutUyarisi: false'],
  'cams-yok-say': [
    'if (cams && isValidNumber(cams.uv)) {',
    'if (false) {'],
  'bilinmiyor-sifir': [
    'return { uv: null, acik: null, kaynak: null };',
    'return { uv: 0, acik: 0, kaynak: null };'],
  'tolerans-genis': [
    'Math.abs(ms - hedef.getTime()) > 30 * 60 * 1000) return null;',
    'Math.abs(ms - hedef.getTime()) > 180 * 60 * 1000) return null;'],
  'model-yolu-kacis-geri': [
    'let effectiveUv = uv;',
    'let effectiveUv = isDay ? Math.max(Number(uv) || 0, Number(uvClearSky) || 0) : uv;'],
};
if (mutasyon) {
  const m = MUTASYONLAR[mutasyon];
  if (!m) throw new Error(`MUTASYON TANIMSIZ: ${mutasyon}`);
  if (!html.includes(m[0])) throw new Error(`MUTASYON UYGULANMADI: ${mutasyon} — kalip kodda yok.`);
  html = html.replace(m[0], m[1]);
}

/* ── Gerçek fonksiyon yükleyici ─────────────────────────────────────────
 * Gövde parantez dengesiyle bulunur (sabit uzaklık yok; CLAUDE.md v10.8.19).
 * Eksik bağımlılık ReferenceError ile keşfedilip eklenir. */
function blok(ad) {
  let bas = html.search(new RegExp(`\\n(async )?function ${ad}\\(`));
  if (bas >= 0) {
    bas += 1;
    const govde = html.indexOf(') {', bas) + 2;
    let d = 0;
    for (let i = govde; i < html.length; i += 1) {
      if (html[i] === '{') d += 1;
      if (html[i] === '}') { d -= 1; if (d === 0) return html.slice(bas, i + 1); }
    }
  }
  const m = html.match(new RegExp(`\\n(const|let|var) ${ad} = `));
  if (!m) return null;
  const b = m.index + 1;
  const ilk = html[html.indexOf('=', b) + 2];
  if (ilk === '{' || ilk === '[') {
    const kap = ilk === '{' ? '}' : ']';
    let d = 0;
    for (let i = html.indexOf(ilk, b); i < html.length; i += 1) {
      if (html[i] === ilk) d += 1;
      if (html[i] === kap) { d -= 1; if (d === 0) return html.slice(b, i + 1) + ';'; }
    }
  }
  // Tek satirlik sabit: satir sonunda kesilir (satir sonu yorumu sonraki
  // satirlari yutmasin).
  const satir = html.slice(b, html.indexOf('\n', b));
  if (satir.includes(';')) return satir;
  return html.slice(b, html.indexOf(';\n', b) + 1);
}

let sahteSimdi = Date.parse('2026-09-23T12:00:00+03:00');
const RealDate = Date;
class SahteDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(sahteSimdi); else super(...a); }
  static now() { return sahteSimdi; }
}

function yukle(adlar, deneme) {
  const eklenen = new Set();
  const parcalar = [];
  const ekle = ad => {
    if (eklenen.has(ad)) return;
    const k = blok(ad);
    if (!k) throw new Error(`fonksiyon bulunamadi: ${ad}`);
    eklenen.add(ad);
    parcalar.unshift(k);
  };
  adlar.forEach(ekle);
  for (let tur = 0; tur < 120; tur += 1) {
    const ctx = { Date: SahteDate, console, Intl, Math, JSON, Map, Set, Number, String, Array, Object,
      isFinite, activeLanguage: 'tr', activeLocationTimeZone: 'Europe/Istanbul', window: {} };
    vm.createContext(ctx);
    try {
      vm.runInContext(`${parcalar.join('\n')}\nthis.api = {${adlar.join(',')}};`, ctx);
      deneme(ctx.api, ctx);
      return ctx;
    } catch (e) {
      const m = /^(\w+) is not defined/.exec(e.message);
      if (!m) throw e;
      ekle(m[1]);
    }
  }
  throw new Error('bagimliliklar cozulemedi');
}

// ── Veri üreticisi: bir konum/tarih için Open-Meteo biçiminde saatlik veri ──
function saatDilimiFarkiMs(tz, epoch) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new RealDate(epoch)).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
  return RealDate.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - epoch;
}
function yereldenEpoch(tz, y, a, g, s, dk = 0) {
  const tahmin = RealDate.UTC(y, a - 1, g, s, dk);
  return tahmin - saatDilimiFarkiMs(tz, tahmin - saatDilimiFarkiMs(tz, tahmin));
}
function yerelDize(tz, epoch) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(new RealDate(epoch)).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const gunEkle = (g, n) => new RealDate(RealDate.parse(`${g}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function veriKur({ lat, lon, tz, merkezGun, uvFn }) {
  const gunler = [-1, 0, 1, 2].map(n => gunEkle(merkezGun, n));
  const saatler = [];
  const epochlar = [];
  for (const g of gunler) {
    const [y, a, gg] = g.split('-').map(Number);
    for (let s = 0; s < 24; s += 1) {
      const e = yereldenEpoch(tz, y, a, gg, s);
      const dize = yerelDize(tz, e);
      if (saatler.includes(dize)) continue;   // DST tekrar eden saat
      saatler.push(dize);
      epochlar.push(e);
    }
  }
  const uv = epochlar.map(e => uvFn(e));
  const n = saatler.length;
  const sabit = v => Array(n).fill(v);
  const gunDogumu = [];
  const gunBatimi = [];
  for (const g of gunler) {
    const [y, a, gg] = g.split('-').map(Number);
    const ogle = yereldenEpoch(tz, y, a, gg, 12);
    const t = SunCalc.getTimes(new RealDate(ogle), lat, lon);
    const gecerli = x => x instanceof RealDate && Number.isFinite(x.getTime());
    if (gecerli(t.sunrise) && gecerli(t.sunset)) {
      gunDogumu.push(yerelDize(tz, t.sunrise.getTime()));
      gunBatimi.push(yerelDize(tz, t.sunset.getTime()));
    } else if (SunCalc.getPosition(new RealDate(ogle), lat, lon).altitude > 0) {
      gunDogumu.push(`${g}T00:00`); gunBatimi.push(`${gunEkle(g, 1)}T00:00`);   // kutup gunu
    } else {
      gunDogumu.push(`${g}T12:00`); gunBatimi.push(`${g}T12:00`);               // kutup gecesi
    }
  }
  return {
    epochlar,
    data: {
      timezone: tz,
      hourly: { time: saatler, uv_index: uv, temperature_2m: sabit(22), apparent_temperature: sabit(22),
        weather_code: sabit(1), precipitation: sabit(0), precipitation_probability: sabit(5),
        relative_humidity_2m: sabit(55), cloud_cover: sabit(20), cloud_cover_low: sabit(10),
        cloud_cover_mid: sabit(5), cloud_cover_high: sabit(10), wind_speed_10m: sabit(8),
        wind_direction_10m: sabit(200), wind_gusts_10m: sabit(15), precipitation_known: sabit(true) },
      daily: { time: gunler, sunrise: gunDogumu, sunset: gunBatimi },
    },
  };
}
// Açık gökyüzü UVI yaklaşımı (ozon 300 DU): 12,5 · μ^2,42; güneş ufkun altında 0.
const acikGokUv = (lat, lon) => e => {
  const yuk = SunCalc.getPosition(new RealDate(e), lat, lon).altitude;   // derece
  if (!(yuk > 0)) return 0;
  return Math.round(12.5 * Math.pow(Math.sin(yuk * Math.PI / 180), 2.42) * 10) / 10;
};

const ctx = yukle(['todayClothingSegments', 'uvKorumaDilimiSec', 'uvKorumaKademesi', 'clothingAdvice',
  'gunesMaruziyetiHesapla', 'gunesAksesuarKarari', 'uvSimdiNotu', 'uvParlamaGozluguGerekir', 'safeTimeMs', 'camsUvAt', 'uvKaynagiSec'], api => {
  const { data } = veriKur({ lat: 40.35, lon: 27.97, tz: 'Europe/Istanbul', merkezGun: '2026-09-23',
    uvFn: acikGokUv(40.35, 27.97) });
  const seg = api.todayClothingSegments(data, null, null);
  api.uvKorumaDilimiSec(seg);
  seg.forEach(s => api.clothingAdvice({ ...s, available: true }, {}));
  api.uvSimdiNotu(4, 6, 'Çok Bulutlu');
  api.uvKaynagiSec(api.camsUvAt({ hourly: { time: ['2026-09-23T12:00'], uv_index: [1], uv_index_clear_sky: [4] } }, '2026-09-23T12:00'), 5, 6);
});
const A = ctx.api;


// ── 1. KADEME SINIRLARI (WHO) ──────────────────────────────────────────────
for (const [uv, beklenen] of [[2.9, null], [2.99, null], [3, 'orta'], [5.9, 'orta'], [5.99, 'orta'],
  [6, 'yuksek'], [8.5, 'yuksek'], [11.4, 'yuksek'], [0, null], [-1, null], [null, null],
  [undefined, null], [NaN, null], ['abc', null]]) {
  kontrol(`kademe(${uv}) = ${beklenen}`, A.uvKorumaKademesi(uv) === beklenen);
}


// ── 2. TAVSİYE PENCERESİ (gerçek todayClothingSegments, sahte saat) ────────
function pencere({ lat, lon, tz, gun, saat, uvFn }) {
  const { data } = veriKur({ lat, lon, tz, merkezGun: gun, uvFn: uvFn || acikGokUv(lat, lon) });
  const [y, a, g] = gun.split('-').map(Number);
  const [s, dk] = saat.split(':').map(Number);
  sahteSimdi = yereldenEpoch(tz, y, a, g, s, dk);
  const seg = A.todayClothingSegments(data, null, null);
  return { seg, secim: A.uvKorumaDilimiSec(seg), simdi: sahteSimdi, data };
}
const BANDIRMA = { lat: 40.35, lon: 27.97, tz: 'Europe/Istanbul' };

{
  const s10 = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '10:00' });
  kontrol('Eylul 10:00: secim bugunun oglen tepe noktasi',
    s10.secim && s10.secim.dayKey === '2026-09-23' && s10.secim.key === 'noon');

  const s1440 = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '14:40' });
  const oglen = s1440.seg[0];
  kontrol('14:40: oglen dilimi kalan saatlere kirpilir (ilk saat simdiden once degil)',
    oglen.key === 'noon' && A.safeTimeMs(oglen.time) >= s1440.simdi);

  const s17 = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '17:00' });
  kontrol('Eylul 17:00: bugunun oglen dilimi pencerede YOK (gecmis tavsiyeye karismaz)',
    !s17.seg.some(s => s.dayKey === '2026-09-23' && s.key === 'noon'));
  kontrol('Eylul 17:00: aksam UV < 3 -> secim YARIN',
    s17.secim && s17.secim.dayKey === '2026-09-24');

  const gece = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '21:00' });
  kontrol('gun batimindan sonra bugune ait tavsiye yok',
    !gece.secim || gece.secim.dayKey !== '2026-09-23');

  // Yaz: oglen dilimi ~15:40'ta biter, 16:00'da UV hala 3 ustu.
  const yaz = pencere({ ...BANDIRMA, gun: '2026-06-21', saat: '16:00' });
  const aksam = yaz.seg[0];
  kontrol('Haziran 16:00: simdiki dilim aksam ve kalan UV >= 3',
    aksam.key === 'evening' && aksam.maxUv >= 3);
  kontrol('Haziran 16:00: kalan gunun riski KACMAZ (bugunun aksami secilir)',
    yaz.secim && yaz.secim.dayKey === '2026-06-21' && yaz.secim.key === 'evening');

  // Gecersiz UV verisi: tavsiye uretilmez, hata atilmaz.
  const bos = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '10:00', uvFn: () => null });
  kontrol('UV verisi yoksa tavsiye yok', bos.secim === null);

  // Tahmin guncellenince tavsiye degisir (K senaryosu).
  const once = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '10:00', uvFn: () => 2 });
  const sonra = pencere({ ...BANDIRMA, gun: '2026-09-23', saat: '10:00' });
  kontrol('guncelleme: dusuk UV tavsiyesiz, yuksek UV tavsiyeli', once.secim === null && sonra.secim !== null);
}


// ── 3. DİLİM KARTLARI (gerçek clothingAdvice) ──────────────────────────────
function kart(ek) {
  const s = { key: 'noon', available: true, avgTemp: 22, avgFeels: 22, maxUv: 0, avgCloudCover: 20,
    precipSum: 0, maxProb: 5, avgWind: 8, maxGust: 15, avgWindDir: 200, avgHumidity: 55,
    time: '2026-09-23T12:00', dayKey: '2026-09-23', ...ek };
  return A.clothingAdvice(s, {});
}
const krem = k => /güneş kremi/.test(k.extra);
const gozluk = k => /güneş gözlüğü/.test(k.extra);
{
  const sabah4 = kart({ key: 'morning', maxUv: 4 });
  kontrol('sabah UV 4, kamasma yok: krem + sapka, gozluk yok (v10.8.58)',
    krem(sabah4) && !gozluk(sabah4) && /şapka/.test(sabah4.extra));
  const oglen29 = kart({ maxUv: 2.9, avgCloudCover: 90 });
  kontrol('oglen UV 2,9 kapali: krem yok, gozluk yok', !krem(oglen29) && !gozluk(oglen29));
  const oglen3 = kart({ maxUv: 3.0 });
  kontrol('oglen UV 3,0: krem VAR (WHO)', krem(oglen3) && !/SPF 50\+/.test(oglen3.extra));
  const oglen59 = kart({ maxUv: 5.9 });
  kontrol('oglen UV 5,9: krem var, SPF 50+ yok', krem(oglen59) && !/SPF 50\+/.test(oglen59.extra));
  const oglen6 = kart({ maxUv: 6.0 });
  kontrol('oglen UV 6,0: SPF 50+', /SPF 50\+/.test(oglen6.extra));
  const bulutlu7 = kart({ maxUv: 7, avgCloudCover: 85 });
  kontrol('bulutlu UV 7: gunes aksesuari yok (v10.8.58)', !krem(bulutlu7) && !gozluk(bulutlu7));
  const aksamAcik = kart({ key: 'evening', maxUv: 1.8, avgCloudCover: 15, gunesMaruziyeti: {maxUv:1.8,kamasma:true} });
  kontrol('aksam karti: gun batimi kamasmasi gozluk/kremini aksam kartina tasimaz',
    !gozluk(aksamAcik) && !krem(aksamAcik));
  const aksamKapali = kart({ key: 'evening', maxUv: 1.8, avgCloudCover: 80 });
  kontrol('aksam UV 1,8 kapali: gozluk yok', !gozluk(aksamKapali));
  const yagisli = kart({ maxUv: 2, avgCloudCover: 30, precipSum: 1.2 });
  kontrol('yagisli dusuk UV: kamasma gozlugu yok', !/UV400/.test(yagisli.extra));
  const gece = kart({ key: 'night', maxUv: 0, avgCloudCover: 0 });
  kontrol('gece: ne krem ne gozluk', !krem(gece) && !gozluk(gece));
  const geceHatali = kart({ key: 'night', maxUv: 5 });
  kontrol('gece dilimi hatali UV 5 tasisa bile tavsiye yok', !krem(geceHatali) && !gozluk(geceHatali));
}


// v10.8.58: timed glare, same-hour UV exposure, unknown data and rain veto.
{
  sahteSimdi = Date.parse('2026-10-02T07:00:00+03:00');
  const day = '2026-10-02';
  const data = { daily: {time:[day],sunrise:[day+'T07:00:00+03:00'],sunset:[day+'T19:00:00+03:00']} };
  const row = (time, extra={}) => ({time:day+'T'+time+':00+03:00',uv:0,cloudCover:0,prob:0,rain:0,rainKnown:true,...extra});
  for (const [t, yes] of [['06:59',false],['07:00',true],['09:00',true],['09:01',false],
    ['12:00',false],['16:59',false],['17:00',true],['18:59',true],['19:00',false]]) {
    kontrol('glare horizon boundary '+t, A.gunesMaruziyetiHesapla({key:'morning'},[row(t)],data).kamasma === yes);
  }
  for(const extra of [{cloudCover:51},{cloudCover:null},{prob:50},{prob:null},{rain:.1},{rain:null},{rainKnown:false}]) {
    const e=A.gunesMaruziyetiHesapla({key:'morning'},[row('08:00',extra)],data);
    kontrol('glare/exposure blocked '+JSON.stringify(extra),!e.kamasma && e.maxUv === null);
  }
  const mixed=A.gunesMaruziyetiHesapla({key:'noon'},[row('12:00',{uv:8,cloudCover:100}),row('13:00',{uv:1,cloudCover:0})],data);
  kontrol('cloudy UV8 peak cannot combine with clear UV1 hour',mixed.maxUv===1);
  for(const cloud of [25,26,50]) {
    const e=A.gunesMaruziyetiHesapla({key:'morning'},[row('08:00',{cloudCover:cloud,uv:4})],data);
    kontrol('glare requires low cloud '+cloud,e.kamasma === (cloud < 26) && e.maxUv === 4);
  }
  const daylight=A.gunesMaruziyetiHesapla({key:'noon'},[row('12:00',{uv:8})],data);
  kontrol('clear noon UV8 remains eligible for cream, without glare',daylight.maxUv===8 && !daylight.kamasma);
  const sunny={key:'noon',available:true,time:day+'T12:00:00+03:00',avgCloudCover:0,maxUv:8,maxProb:0,precipSum:0,precipKnown:true,gunesMaruziyeti:daylight};
  for(const prob of [35,49.9,50,96,97,98,100]) {
    const c=A.gunesAksesuarKarari({...sunny,maxProb:prob});
    kontrol('rain/umbrella probability veto '+prob,!c.gozluk && !c.krem);
  }
  for(const cloud of [51,80,98,100,null]) {
    const c=A.gunesAksesuarKarari({...sunny,avgCloudCover:cloud});
    kontrol('overcast/unknown veto '+cloud,!c.gozluk && !c.krem);
  }
  const noon4=A.gunesAksesuarKarari({...sunny,maxUv:4,gunesMaruziyeti:{maxUv:4,kamasma:false}});
  kontrol('UV4 clear noon: cream, no glasses',noon4.krem && !noon4.gozluk);
  const atHorizon=A.gunesAksesuarKarari({...sunny,maxUv:0,gunesMaruziyeti:{maxUv:0,kamasma:true}});
  // v10.8.68: kamasma tek basina gozluk uretmez; kamasma bayragi teshis icin korunur.
  kontrol('UV0 glare: no glasses, no cream (v10.8.68)',!atHorizon.gozluk && !atHorizon.krem && atHorizon.kamasma === true);
  const invalidNight=A.gunesAksesuarKarari({...sunny,key:'night',gunesMaruziyeti:{maxUv:8,kamasma:true}});
  kontrol('night veto even with inconsistent exposure',!invalidNight.gozluk && !invalidNight.krem);
}

// ── 4. ŞU AN KARTI NOTU ────────────────────────────────────────────────────
{
  const bandirma = A.uvSimdiNotu(5.3, 5.8, 'Kapalı / Çok Bulutlu');
  kontrol('Bandirma tipi: yogun bulut uyarisi VAR', bandirma && bandirma.yogunBulutUyarisi === true);
  kontrol('Bandirma tipi: fark 0,5 -> bulutsuz deger yazilir', bandirma && bandirma.acik === 5.8);
  const yakin = A.uvSimdiNotu(5.5, 5.8, 'Açık');
  kontrol('fark < 0,5: bulutsuz deger TEKRAR yazilmaz', yakin && yakin.acik === null && !yakin.yogunBulutUyarisi);
  const acikGun = A.uvSimdiNotu(8, 8, 'Açık / UV Çok Yüksek');
  kontrol('acik gun: uyari yok', acikGun && !acikGun.yogunBulutUyarisi);
  const parcali = A.uvSimdiNotu(4, 7, 'Parçalı Bulutlu');
  kontrol('parcali bulutlu yogun bulut sayilmaz', parcali && !parcali.yogunBulutUyarisi && parcali.acik === 7);
  const yagmur = A.uvSimdiNotu(3.2, 6, 'Yağış Sinyali');
  kontrol('yagisli gokyuzu: uyari var', yagmur && yagmur.yogunBulutUyarisi);
  const dusuk = A.uvSimdiNotu(1.5, 6, 'Çok Bulutlu');
  kontrol('UV < 3 iken uyari yok (koruma esigi altinda)', dusuk && !dusuk.yogunBulutUyarisi && dusuk.acik === 6);
  kontrol('gece (UV 0): not yok', A.uvSimdiNotu(0, 0, 'Açık') === null);
  kontrol('UV yok: not yok', A.uvSimdiNotu(null, 5, 'Açık') === null);
}


// ── 5. TEK SAHİP SÖZLEŞMESİ ────────────────────────────────────────────────
{
  const ozet = blok('renderAiSummary');
  kontrol('ozet merkezi secimi kullanir', /const uvSegment = uvKorumaDilimiSec\(segments, sharedContext\);/.test(ozet));
  kontrol('ozet merkezi kademeyi kullanir', /gunesAksesuarKarari\(uvSegment, sharedContext\)/.test(ozet));
  kontrol('ozette yerel UV esigi kalmadi', !/const UV_KORUMA_MIN|const UV_KREM_MIN|seg\.key === "noon"/.test(ozet));
  const kartKod = blok('clothingAdvice');
  kontrol('kart merkezi kademeyi kullanir', /gunesAksesuarKarari\(segment, sharedContext, umbrella\)/.test(kartKod));
  kontrol('kartta noon kisiti kalmadi', !/isNoon/.test(kartKod));
  const model = blok('modelSnapshotForActiveLocation');
  kontrol('model yolu UV degerini aynen kullanir (acik-gok kacisi kaldirildi)', /let effectiveUv = uv;/.test(model));
  kontrol('ensemble UV kaynagi merkezden (uvKaynagiSec)',
    /const uvSecim = uvKaynagiSec\(camsUvAt\(uvKaynagi, t\), gfsUv, gfsUvAcik\);/.test(html));
  kontrol('hicbir yerde bulutsuz UV ile Math.max yok',
    !/Math\.max\([^)]*(clearUvVal|uvClearSky|uv_index_clear_sky|gfsUvAcik)/.test(html));
  // i18n: yeni metinler EN ve DE sozluklerinde.
  for (const tr of ['Model tahmini, ölçüm değil', 'CAMS model tahmini, ölçüm değil',
    'GFS model tahmini, ölçüm değil', 'Bulutsuz gökyüzünde',
    'Yoğun bulutta gerçek UV daha düşük olabilir.', 'parlak güneş için UV400 güneş gözlüğü']) {
    const n = html.split('\n').filter(l => l.includes(`"${tr}": "`)).length;
    kontrol(`"${tr.slice(0, 30)}" EN+DE sozlukte (>= 2 kayit)`, n >= 2);
  }
  for (const tr of ['UV orta düzeyde olacağı için güneş kremi ve şapka iyi olur',
    'alçak güneşin kamaşması için UV400 güneş gözlüğü iyi olur', 'En yüksek UV:']) {
    const n = html.split('\n').filter(l => l.includes(`["${tr}", "`)).length;
    kontrol(`"${tr.slice(0, 30)}" EN+DE UI_PHRASES`, n >= 2);
  }
}


// ── 6. KÜRESEL MATRİS (SİMÜLASYON) ────────────────────────────────────────
const KONUMLAR = [
  // Türkiye: 7 bölge × 3
  ['Bandırma', 40.35, 27.97, 'Europe/Istanbul'], ['Örnekli (sample site)', 40.3517, 27.9743, 'Europe/Istanbul'],
  ['İstanbul', 41.01, 28.98, 'Europe/Istanbul'], ['İzmir', 38.42, 27.14, 'Europe/Istanbul'],
  ['Afyonkarahisar', 38.76, 30.54, 'Europe/Istanbul'], ['Muğla', 37.22, 28.36, 'Europe/Istanbul'],
  ['Antalya', 36.90, 30.70, 'Europe/Istanbul'], ['Adana', 37.00, 35.32, 'Europe/Istanbul'],
  ['Hatay', 36.20, 36.16, 'Europe/Istanbul'], ['Ankara', 39.93, 32.86, 'Europe/Istanbul'],
  ['Konya', 37.87, 32.48, 'Europe/Istanbul'], ['Sivas', 39.75, 37.02, 'Europe/Istanbul'],
  ['KaradenizRef', 41.18, 31.39, 'Europe/Istanbul'], ['Trabzon', 41.00, 39.72, 'Europe/Istanbul'],
  ['Artvin', 41.18, 41.82, 'Europe/Istanbul'], ['Erzurum', 39.90, 41.27, 'Europe/Istanbul'],
  ['Erciş', 39.03, 43.36, 'Europe/Istanbul'], ['Kars', 40.60, 43.10, 'Europe/Istanbul'],
  ['Gaziantep', 37.07, 37.38, 'Europe/Istanbul'], ['Diyarbakır', 37.91, 40.24, 'Europe/Istanbul'],
  ['Mardin', 37.31, 40.74, 'Europe/Istanbul'],
  // Dünya: 24
  ['Mexico City', 19.43, -99.13, 'America/Mexico_City'], ['Cancún', 21.16, -86.85, 'America/Cancun'],
  ['Monterrey', 25.67, -100.31, 'America/Monterrey'], ['New York', 40.71, -74.01, 'America/New_York'],
  ['Miami', 25.76, -80.19, 'America/New_York'], ['Anchorage', 61.22, -149.90, 'America/Anchorage'],
  ['Quito', -0.18, -78.47, 'America/Guayaquil'], ['Rio de Janeiro', -22.91, -43.17, 'America/Sao_Paulo'],
  ['Ushuaia', -54.80, -68.30, 'America/Argentina/Ushuaia'], ['Nairobi', -1.29, 36.82, 'Africa/Nairobi'],
  ['Kahire', 30.04, 31.24, 'Africa/Cairo'], ['Cape Town', -33.92, 18.42, 'Africa/Johannesburg'],
  ['Mumbai', 19.08, 72.88, 'Asia/Kolkata'], ['Singapur', 1.35, 103.82, 'Asia/Singapore'],
  ['Tokyo', 35.68, 139.69, 'Asia/Tokyo'], ['Sidney', -33.87, 151.21, 'Australia/Sydney'],
  ['Auckland', -36.85, 174.76, 'Pacific/Auckland'], ['Reykjavik', 64.15, -21.94, 'Atlantic/Reykjavik'],
  ['Longyearbyen', 78.22, 15.65, 'Arctic/Longyearbyen'], ['McMurdo', -77.85, 166.67, 'Antarctica/McMurdo'],
  ['Güney Kutbu', -89.99, 0, 'Antarctica/McMurdo'], ['La Paz', -16.50, -68.15, 'America/La_Paz'],
  ['Kiritimati', 1.87, -157.36, 'Pacific/Kiritimati'], ['Apia', -13.83, -171.76, 'Pacific/Apia'],
];
kontrol('matris 45 konum (21 TR + 24 dunya)', KONUMLAR.length === 45);
const TARIHLER = ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-21'];
const SAATLER = ['02:00', '08:00', '11:00', '13:00', '15:30', '17:00', '21:00'];

let kosu = 0;
let tavsiyeli = 0;
let kutupGecesi = 0;
const ihlaller = [];
for (const [ad, lat, lon, tz] of KONUMLAR) {
  for (const gun of TARIHLER) {
    const { data, epochlar } = veriKur({ lat, lon, tz, merkezGun: gun, uvFn: acikGokUv(lat, lon) });
    for (const saat of SAATLER) {
      kosu += 1;
      const [y, a, g] = gun.split('-').map(Number);
      const [s, dk] = saat.split(':').map(Number);
      sahteSimdi = yereldenEpoch(tz, y, a, g, s, dk);
      let seg;
      let secim;
      try {
        seg = A.todayClothingSegments(data, null, null);
        secim = A.uvKorumaDilimiSec(seg);
      } catch (e) {
        ihlaller.push(`${ad} ${gun} ${saat}: HATA ${e.message}`);
        continue;
      }
      const etiket = `${ad} ${gun} ${saat}`;
      if (secim) {
        tavsiyeli += 1;
        if (!['morning', 'noon', 'evening'].includes(secim.key)) ihlaller.push(`${etiket}: gunduz disi dilim ${secim.key}`);
        if (!(secim.maxUv >= 3)) ihlaller.push(`${etiket}: UV < 3 dilim secildi (${secim.maxUv})`);
        if (A.safeTimeMs(secim.time) < sahteSimdi) ihlaller.push(`${etiket}: GECMIS saat tavsiyeye girdi (${secim.time})`);
      }
      /* Kalan gunun riski kacmaz: bugunun (mantiksal gun) gelecekteki gunduz
       * saatlerinde UV >= 3 varsa secim BUGUNE ait olmalidir. Mantiksal bugun
       * pencerenin ilk dilimidir. */
      const bugun = seg[0] && seg[0].dayKey;
      const bugunDilimleri = seg.filter(x => x.dayKey === bugun && ['morning', 'noon', 'evening'].includes(x.key));
      const kalanTepe = Math.max(0, ...bugunDilimleri.map(x => Number(x.maxUv) || 0));
      if (kalanTepe >= 3 && !(secim && secim.dayKey === bugun)) {
        ihlaller.push(`${etiket}: bugun kalan UV ${kalanTepe} ama secim ${secim ? secim.dayKey : 'yok'}`);
      }
      // Kutup gecesi: UV hep 0 -> tavsiye olamaz.
      const gunUvMax = Math.max(...data.hourly.uv_index);
      if (gunUvMax === 0) {
        kutupGecesi += 1;
        if (secim) ihlaller.push(`${etiket}: kutup gecesinde tavsiye`);
      }
      void epochlar;
    }
  }
}
kontrol(`kuresel matris: ${kosu} kosu, ihlal 0${ihlaller.length ? ` (ilk: ${ihlaller.slice(0, 3).join(' | ')})` : ''}`,
  ihlaller.length === 0);
kontrol('matris gercekten tavsiye uretti (bos gecmedi)', tavsiyeli > 200);
kontrol('matris kutup gecesini icerdi', kutupGecesi > 0);


// ── 7. ANA UV KAYNAĞI: CAMS, GFS YEDEK (v10.8.43, maintainer kararı) ──────────
{
  const S = A.uvKaynagiSec;
  const c = S({ uv: 1.2, acik: 4.35 }, 5.25, 5.4);
  kontrol('CAMS varsa ana UV CAMS', c.kaynak === 'cams' && c.uv === 1.2);
  kontrol('bulutsuz UV AYNI kaynaktan (CAMS)', c.acik === 4.35);
  const g = S({ uv: null, acik: 4.35 }, 5.25, 5.4);
  kontrol('CAMS UV yoksa GFS yedek (cift olarak)', g.kaynak === 'gfs' && g.uv === 5.25 && g.acik === 5.4);
  kontrol('CAMS hic yoksa GFS', S(null, 3.1, 3.3).kaynak === 'gfs');
  const yok = S(null, null, null);
  kontrol('iki kaynak da yoksa UV BILINMIYOR (null), sifir DEGIL', yok.uv === null && yok.kaynak === null);
  const karma = S({ uv: 2, acik: null }, 5, 6);
  kontrol('CAMS bulutsuzu yoksa GFS bulutsuzu KARISTIRILMAZ', karma.kaynak === 'cams' && karma.acik === null);
  kontrol('ortalama alinmaz', S({ uv: 1, acik: 4 }, 5, 6).uv === 1);

  // camsUvAt: gercek zaman eslestirme, 30 dk tolerans, DST ofset bicimi
  const aq = { hourly: { time: ['2026-09-23T11:00', '2026-09-23T12:00', '2026-09-23T13:00', '2026-09-23T14:00'],
    uv_index: [0.9, 1.0, null, 1.2], uv_index_clear_sky: [3.65, 4.65, 4.9, 4.35] } };
  const at = A.camsUvAt;
  kontrol('ayni saat eslesir', at(aq, '2026-09-23T12:00')?.uv === 1.0);
  kontrol('acik ofsetli DST bicimi de eslesir', at(aq, '2026-09-23T12:00:00+03:00')?.uv === 1.0);
  kontrol('saatteki null CAMS null doner (yedege dusulur)', at(aq, '2026-09-23T13:00')?.uv === null);
  kontrol('seri disi saat -> null (6-7. gun)', at(aq, '2026-09-28T12:00') === null);
  kontrol('45 dk kayik eslesme reddedilir', at({ hourly: { time: ['2026-09-23T12:00'], uv_index: [1], uv_index_clear_sky: [4] } }, '2026-09-23T12:45') === null);
  kontrol('servis hatasi -> null', at({ error: true }, '2026-09-23T12:00') === null);
  kontrol('bos yanit -> null', at({}, '2026-09-23T12:00') === null && at(null, '2026-09-23T12:00') === null);

  /* GERCEK VERI KILIDI — Ornekli 23.09.2026 ogle dilimi (yerel 12-15):
   * Open-Meteo historical-forecast (GFS) + Air Quality (CAMS). MGM Bandirma
   * 11:37: 7/8 oktas, 1,2 mm yagis. Eski kaynak (GFS) ogle max 5,25 (ekranda
   * 5,3) ve krem tavsiyesi; CAMS max 1,45, tavsiye yok. */
  const GFS = [[4.35, 4.75], [5.00, 5.35], [5.25, 5.40], [4.80, 4.80]];
  const CAMS = [[1.00, 4.65], [1.10, 4.90], [1.20, 4.35], [1.45, 3.15]];
  const secilen = GFS.map((g, i) => S({ uv: CAMS[i][0], acik: CAMS[i][1] }, g[0], g[1]));
  const tepe = Math.max(...secilen.map(x => x.uv));
  kontrol('Ornekli ogle: yeni tepe 1,45 (CAMS), eski 5,25 (GFS)', tepe === 1.45 && Math.max(...GFS.map(x => x[0])) === 5.25);
  kontrol('Ornekli ogle: yeni kaynakla krem tavsiyesi YOK', A.uvKorumaKademesi(tepe) === null);
  kontrol('Ornekli ogle: eski kaynak krem derdi (kilidin anlami)', A.uvKorumaKademesi(5.25) === 'orta');
  const not = A.uvSimdiNotu(1.2, 4.35, 'Parçalı Bulutlu');
  kontrol('Ornekli 14:00 notu: bulutsuz 4,35 ayrica yazilir', not && not.acik === 4.35);

  // Kaynak koda bagli sozlesme
  const ens = blok('buildWeightedEnsemble');
  kontrol('ensemble ikinci parametre ile CAMS serisini alir', /function buildWeightedEnsemble\(results, uvKaynagi = null\)/.test(ens));
  kontrol('ensemble kaynagi saat saat tasir', /hourly\.uv_kaynak\.push\(/.test(ens));
  kontrol('cagri yeri aqData verir', /buildWeightedEnsemble\(successful, aqData\)/.test(html));
  kontrol('AQ istegi CAMS UV alanlarini ister', /air-quality\?[^`]*hourly=uv_index,uv_index_clear_sky,/.test(html));
  kontrol('Su An notu kaynagi yazar', /best\.uvKaynak === "cams" \? "CAMS model tahmini, ölçüm değil"/.test(html));
  kontrol('bulut emniyet freni UV null iken sifir saymaz',
    /const uv = skyMetrics\.uv === null \|\| skyMetrics\.uv === undefined \? NaN : Number\(skyMetrics\.uv\);/.test(html));
}

console.log(`v10.8.43 UV koruma: ${gecen} kontrol gecti · matris ${kosu} kosu, ${tavsiyeli} tavsiyeli, ` +
  `${kutupGecesi} kutup gecesi (SIMULASYON)${mutasyon ? ` (mutasyon: ${mutasyon})` : ''}.`);
