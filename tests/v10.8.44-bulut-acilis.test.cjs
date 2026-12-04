/*
 * v10.8.44 — AÇILIŞTA DOĞRULANMAMIŞ BULUT SINIFI KESİN GÖSTERİLMEZ
 * (gerçek Chromium, zaman damgalı başlık + ikon kaydı)
 *
 * SAHA (maintainer, Örnekli/Bandırma, 23.09.2026 21:15, Ctrl+Shift+R): önce
 * "Kapalı / Çok Bulutlu", birkaç saniye sonra "Parçalı Bulutlu". maintainer: sonuç
 * doğruydu, yalnız ikon ve metin GEÇ güncelleniyordu.
 * Kök neden: modeller gelince uyduya en fazla 450 ms beklenir; gelmezse başlık
 * model bulutuyla KESİN gibi çizilir, uydu sonra sınıfı değiştirir. Önbellekli
 * açılışta ise önbellekteki current hiç uydu taşımaz.
 *
 * YENİ DAVRANIŞ (yalnız Şu An başlığı; karar kuralları aynı):
 *   EUMETSAT kapsamı + uydu yolda + başlık uydusuz -> "--" + "Hava durumu doğrulanıyor…"
 *   uydu geldi                                     -> nihai sınıf TEK adımda
 *   uydu hata / bayat / 15 sn                      -> model sınıfı + "Uydu gözlemi alınamadı…"
 *   aynı konumun hâlâ taze son uydu gözlemi         -> ilk çizimde o (yaşı yeniden hesaplanır)
 *   kapsama dışı (Meteosat görmüyor)               -> BEKLEME YOK
 *
 * EUMETSAT WMS gerçek biçimiyle taklit edilir: GetCapabilities XML'i ve 21x21
 * PNG bulut maskesi (beyaz = bulut, yeşil = açık kara). Uygulamanın kendi
 * GetCapabilities ayrıştırıcısı, PNG çözücüsü ve bulut füzyonu çalışır.
 * Model verisi tests/lib/meteo-senaryolar.cjs yamasından gelir.
 *
 * Zaman: sonuç gece/gündüz dönemine göre farklı sınıf verebilir; test sınıf
 * adını SABİTLEMEZ, aynı oturumdaki kontrol koşularından ÖLÇER:
 *   M = uydu başarısız -> model sınıfı · S = uydu hızlı -> uydu sınıfı.
 * M == S ise "model sınıfı hiç görünmez" kontrolü anlamsızdır ve ATLANDI der.
 */
'use strict';

const path = require('node:path');
const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const senaryolar = require('./lib/meteo-senaryolar.cjs');

senaryolar.SENARYOLAR.bulutAcikModel = {
  baslik: 'Model açık, kuru', t: 15, his: 15, nem: 70, mm: 0, olasilik: 5, kod: 0,
  ruzgar: 8, hamle: 14, bulut: 5, uvGunduz: 3, kar: 0, basinc: 1020, bekle: {}
};
senaryolar.SENARYOLAR.bulutKapaliModel = {
  baslik: 'Model kapalı, kuru', t: 14, his: 14, nem: 90, mm: 0, olasilik: 10, kod: 3,
  ruzgar: 8, hamle: 14, bulut: 98, uvGunduz: 1, kar: 0, basinc: 1016, bekle: {}
};
// maintainer yönü (model bulutlu -> uydu daha az) için kademeler: gece füzyonu
// %98'de uydunun az bulut iddiasını susturabilir; sınıfın değiştiği ilk kademe seçilir.
senaryolar.SENARYOLAR.bulutCokModel = { ...senaryolar.SENARYOLAR.bulutKapaliModel, baslik: 'Model çok bulutlu', bulut: 85 };
senaryolar.SENARYOLAR.bulutOrtaModel = { ...senaryolar.SENARYOLAR.bulutKapaliModel, baslik: 'Model bulutlu', bulut: 70, kod: 2 };

const TR = i => [40.1 + i * 0.013, 30.1 + i * 0.011];   // FES kapsamı, her koşu soğuk konum
const MONTERREY = [25.67, -100.31];                     // Meteosat ufkunun dışı
const AUCKLAND = [-36.85, 174.76];                      // FES/IODC dışı

const bulgular = [];
const atlananlar = [];
let gecen = 0;
const kontrol = (ad, kosul, kanit = '') => { if (kosul) gecen += 1; else bulgular.push(`${ad}${kanit ? ` -> ${kanit}` : ''}`); };

/* Sayfaya NAVİGASYONDAN ÖNCE girer (senaryo yamasının üstüne). Plan
 * localStorage'dadır ki sayfa yenilemesinde de geçerli olsun. */
function uyduYamasi() {
  const VARSAYILAN = { sonuc: 'basari', gecikme: 200, bulut: 100, yasDk: 10 };
  const oku = () => {
    try { return Object.assign({}, VARSAYILAN, JSON.parse(localStorage.getItem('__ghTestUyduPlani') || '{}')); } catch (e) { return VARSAYILAN; }
  };
  window.__uyduIstek = 0;
  const png = async yuzde => {
    const W = 21;
    const tuval = new OffscreenCanvas(W, W);
    const c = tuval.getContext('2d');
    const img = c.createImageData(W, W);
    for (let i = 0; i < W * W; i += 1) {
      const bulutlu = ((i * 0.6180339887) % 1) < yuzde / 100;
      const o = i * 4;
      img.data[o] = bulutlu ? 255 : 0;
      img.data[o + 1] = bulutlu ? 255 : 140;
      img.data[o + 2] = bulutlu ? 255 : 0;
      img.data[o + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return tuval.convertToBlob({ type: 'image/png' });
  };
  const alt = window.fetch;
  window.fetch = function (girdi, ayar) {
    const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
    if (/view\.eumetsat\.int\/geoserver\/wms/i.test(url)) {
      const p = oku();
      let u = null;
      try { u = new URL(url); } catch (e) { u = null; }
      const q = k => (u && (u.searchParams.get(k) || u.searchParams.get(k.toLowerCase()))) || '';
      const istek = q('REQUEST').toLowerCase();
      if (istek === 'getcapabilities') {
        const zaman = new Date(Math.floor((Date.now() - p.yasDk * 60000) / 60000) * 60000).toISOString();
        const katman = ad => `<Layer queryable="1"><Name>${ad}</Name><Dimension name="time" default="${zaman}" units="ISO8601">${zaman}</Dimension></Layer>`;
        const xml = `<?xml version="1.0"?><WMS_Capabilities version="1.3.0"><Capability><Layer>${katman('msg_fes:clm')}${katman('msg_iodc:clm')}</Layer></Capability></WMS_Capabilities>`;
        return Promise.resolve(new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } }));
      }
      if (istek === 'getmap' && /msg_(fes|iodc):clm/i.test(q('LAYERS'))) {
        window.__uyduIstek += 1;
        if (p.sonuc === 'asla') return new Promise(() => {});
        return new Promise(coz => {
          const started = performance.now();
          const finish = async () => {
            if (performance.now() - started < 10000 && ((p.afterFirstPending
              && !window.__kayit?.some(k => /Şu An:\s*--\s*$/.test(k.hero)))
              || (p.afterMidMeasurement && !window.__cloudMidRead))) {
              setTimeout(finish, 50); return;
            }
            setTimeout(async () => {
              if (p.sonuc === 'hata') { coz(new Response('hata', { status: 500 })); return; }
              coz(new Response(await png(p.bulut), { status: 200, headers: { 'Content-Type': 'image/png' } }));
            }, p.gecikme);
          };
          finish();
        });
      }
    }
    return alt.apply(this, arguments);
  };
}

/* Belge başından itibaren başlık, ikon, not ve durum şeridi kaydı. */
function kaydedici() {
  window.__kayit = [];
  const yaz = () => {
    const m = id => ((document.getElementById(id) || {}).textContent || '').replace(/\s+/g, ' ').trim();
    const ik = document.querySelector('#currentIcon i');
    const sb = document.getElementById('statusBox');
    const k = { t: Math.round(performance.now()), hero: m('conditionText'), ikon: ik ? ik.className : '',
      not: m('conditionSemanticNote'), durum: sb && !sb.classList.contains('hidden') ? m('statusBox') : '' };
    const son = window.__kayit[window.__kayit.length - 1];
    if (!son || son.hero !== k.hero || son.not !== k.not || son.durum !== k.durum || son.ikon !== k.ikon) window.__kayit.push(k);
  };
  new MutationObserver(yaz).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
}

const enjekte = senaryo => `${senaryolar.yama(senaryo)};\n(${uyduYamasi.toString()})();\n(${kaydedici.toString()})();`;

async function baslat(senaryo) {
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', oncedenEnjekte: enjekte(senaryo),
    ...(process.env.GH_TEST_ROOT ? { kok: path.resolve(process.env.GH_TEST_ROOT) } : {}) });
  await s.ev(`(() => { if (typeof applyLanguage === 'function') applyLanguage('tr', { persist: true, rerender: false }); return 1; })()`);
  return s;
}

const heroAdi = h => String(h || '').replace(/^Şu An:\s*/, '').trim();
const tire = h => /Şu An:\s*--\s*$/.test(h);

/* Bir koşu: plan + senaryo + konum; kayıt yalnız bu çağrıdan sonrası. */
async function kos(s, { senaryo, konum, plan, bekleMs, ara = null, ortaOlcum = null, pendingDeadlineMs = null }) {
  // Isaret: onceki konumun basligi yeni cizimle ayni olabilir; ayrim isaretle yapilir.
  const onceki = 'ÖNCEKİ-KOŞU';
  await s.ev(`(async() => { localStorage.setItem('__ghTestUyduPlani', ${JSON.stringify(JSON.stringify(plan))});
    eumetsatCloudMaskCache = { key: null, timestamp: 0, data: null }; eumetsatCloudMaskTimeCache = {};
    window.__ghSenaryoSec(${JSON.stringify(senaryo)});
    document.getElementById('conditionText').textContent = ${JSON.stringify(onceki)}; window.__kayit = []; window.__cloudMidRead = false;
    window.__t0 = performance.now();
    const start = getWeather(${konum[0]}, ${konum[1]}, 'Test', { selectionMode: 'manual' });
    if (!${Boolean(ara)}) await start; return 1; })()`);
  let orta = null;
  let gecenMs = 0;
  if (ara) {
    await bekle(ara.sonraMs); gecenMs += ara.sonraMs;
    await s.ev(`(() => { window.__ghSenaryoSec(${JSON.stringify(ara.senaryo)});
      void getWeather(${ara.konum[0]}, ${ara.konum[1]}, 'Test2', { selectionMode: 'manual' }); return 1; })()`);
  }
  if (ortaOlcum) {
    await bekle(ortaOlcum.ms - gecenMs); gecenMs = ortaOlcum.ms;
    orta = await s.ev(ortaOlcum.ifade);
    await s.ev('window.__cloudMidRead = true');
  }
  await bekle(Math.max(0, bekleMs - gecenMs));
  // Measure the deadline from the first pending draw, as the product does.
  // A slow first draw at 4703 ms made the old 19500 ms sample premature.
  // The existing 14–18.5 second acceptance interval remains unchanged.
  if (pendingDeadlineMs !== null) {
    const hardEnd = Date.now() + pendingDeadlineMs;
    while (Date.now() < hardEnd) {
      const timing = await s.ev(`(() => {
        const pending = window.__kayit.find(k => /Şu An:\\s*--\\s*$/.test(k.hero));
        const final = pending && window.__kayit.some(k => k.t >= pending.t && /Şu An/.test(k.hero) && !/Şu An:\\s*--\\s*$/.test(k.hero));
        return { done: !!final, expired: !pending || performance.now() - pending.t >= ${pendingDeadlineMs} };
      })()`);
      if (timing?.done || timing?.expired) break;
      await bekle(100);
    }
  }
  const r = await s.ev(`({ kayit: window.__kayit.map(k => ({ ...k, t: k.t - Math.round(window.__t0) })) })`);
  return zamanCizelgesi(r.kayit, onceki, orta);
}

/* Önceki konumun başlığı yeni çizim gelene kadar ekranda kalır; o kısım atılır. */
function zamanCizelgesi(kayit, oncekiHero, orta = null) {
  let i = 0;
  while (i < kayit.length && kayit[i].hero === oncekiHero) i += 1;
  const k = kayit.slice(i).filter(x => /Şu An/.test(x.hero));
  const heroSirasi = [];
  for (const x of k) if (!heroSirasi.length || heroSirasi[heroSirasi.length - 1] !== x.hero) heroSirasi.push(x.hero);
  const son = k[k.length - 1] || null;
  return { k, tum: kayit.slice(i), heroSirasi, son, orta,
    ozet: k.map(x => `${x.t}ms ${heroAdi(x.hero)}${x.durum ? ` [${x.durum}]` : ''}`).join(' | ') };
}

(async () => {
  const hatalar = [];
  let s = null;
  let M = null, S = null, Mk = null, Sk = null, Sikon = null, Mauck = null;
  try {
    s = await baslat('bulutAcikModel');

    // K1 releases the error only after the pending draw, independent of CPU timing.
    // At 1.5 s the error could finish BEFORE the first draw (~1.84 s), in which
    // case skipping "--" is correct product behavior. Keep the error deferred.
    const k1 = await kos(s, { senaryo: 'bulutAcikModel', konum: TR(1), plan: { sonuc: 'hata', gecikme: 250, afterFirstPending: true }, bekleMs: 10000 });
    M = heroAdi(k1.son?.hero);
    kontrol('K1 uydu hatasında önce "--"', k1.heroSirasi.some(tire), k1.ozet);
    kontrol('K1 sonunda model sınıfı (-- kalmaz)', k1.son && !tire(k1.son.hero), k1.ozet);
    kontrol('K1 not: uydu alınamadı, model tahmini', /Uydu gözlemi alınamadı; bulut durumu model tahmini/.test(k1.son?.not || ''), k1.son?.not);
    console.log(`  K1 (uydu hata)      : ${k1.ozet}`);

    // K2: kontrol — uydu 100 ms (450 ms penceresinde) -> uydu sınıfı, bekleme yok
    const k2 = await kos(s, { senaryo: 'bulutAcikModel', konum: TR(2), plan: { sonuc: 'basari', gecikme: 100, bulut: 100 }, bekleMs: 5000 });
    S = heroAdi(k2.son?.hero); Sikon = k2.son?.ikon;
    kontrol('K2 hızlı uyduda "--" görünmez', !k2.heroSirasi.some(tire), k2.ozet);
    kontrol('K2 hızlı uyduda not "alınamadı" demez', !/alınamadı/.test(k2.son?.not || ''), k2.son?.not);
    console.log(`  K2 (uydu 100 ms)    : ${k2.ozet}`);
    kontrol('K1/K2 uydu sınıfı modelden farklı (test anlamlı)', M && S && M !== S, `M=${M} S=${S}`);

    // B1: delayed satellite is released 2.5 s after the pending draw.
    // If a slow model finishes after a satellite released at request+2.5 s,
    // skipping -- is correct; force the intended source ordering, as K1 does.
    const b1 = await kos(s, { senaryo: 'bulutAcikModel', konum: TR(3), plan: { sonuc: 'basari', gecikme: 2500, bulut: 100, afterFirstPending: true }, bekleMs: 7000, pendingDeadlineMs: 4500 });
    kontrol('B1 uydu beklenirken "--"', b1.heroSirasi.some(tire), b1.ozet);
    kontrol('B1 doğrulanmamış model sınıfı HİÇ gösterilmez', !b1.heroSirasi.some(h => heroAdi(h) === M), b1.ozet);
    kontrol('B1 "--" -> nihai sınıf TEK adım (ara sınıf yok)', b1.heroSirasi.length === 2 && tire(b1.heroSirasi[0]) && heroAdi(b1.heroSirasi[1]) === S, b1.heroSirasi.join(' → '));
    kontrol('B1 bekleme sırasında ikon bi-arrow-repeat', b1.k.filter(x => tire(x.hero)).every(x => /bi-arrow-repeat/.test(x.ikon)), b1.ozet);
    kontrol('B1 nihai ikon kontrol koşusuyla aynı', b1.son?.ikon === Sikon, `${b1.son?.ikon} / ${Sikon}`);
    kontrol('B1 bekleme notu "Hava durumu doğrulanıyor"', b1.k.some(x => tire(x.hero) && /doğrulanıyor/.test(x.not)), b1.ozet);
    kontrol('B1 "Analiz tamamlandı" başlık -- iken görünmez', !b1.k.some(x => /Analiz tamamlandı/.test(x.durum) && tire(x.hero)), b1.ozet);
    const b1Cozum = b1.k.find(x => heroAdi(x.hero) === S);
    const b1Pending = b1.k.find(x => tire(x.hero));
    const b1WaitMs = b1Cozum && b1Pending ? b1Cozum.t - b1Pending.t : null;
    kontrol('B1 nihai sınıf uydu gelince gelir (ilk beklemeden 2,4–4,5 sn)', b1WaitMs !== null && b1WaitMs >= 2400 && b1WaitMs <= 4500, b1WaitMs === null ? 'yok' : `${b1WaitMs} ms`);
    kontrol('B1 nihai notta "alınamadı" yok', !/alınamadı/.test(b1.son?.not || ''), b1.son?.not);
    console.log(`  B1 (uydu 2,5 sn)    : ${b1.ozet}`);

    // Ters yön (maintainer'in gördüğü yön): model kapalı, uydu az bulut
    let b2Senaryo = 'bulutKapaliModel';
    const denenen = [];
    for (const [i, ad] of ['bulutKapaliModel', 'bulutCokModel', 'bulutOrtaModel'].entries()) {
      const k3 = await kos(s, { senaryo: ad, konum: TR(30 + i * 2), plan: { sonuc: 'hata', gecikme: 1500 }, bekleMs: 6500 });
      const k4 = await kos(s, { senaryo: ad, konum: TR(31 + i * 2), plan: { sonuc: 'basari', gecikme: 100, bulut: 15 }, bekleMs: 5000 });
      Mk = heroAdi(k3.son?.hero); Sk = heroAdi(k4.son?.hero); b2Senaryo = ad;
      denenen.push(`${ad}: M=${Mk} S=${Sk}`);
      if (Mk !== Sk) break;
    }
    console.log(`  B2 kademe seçimi    : ${denenen.join(' · ')}`);
    const b2 = await kos(s, { senaryo: b2Senaryo, konum: TR(6), plan: { sonuc: 'basari', gecikme: 2500, bulut: 15, afterFirstPending: true }, bekleMs: 7000, pendingDeadlineMs: 4500 });
    kontrol('B2 (model kapalı) uydu beklenirken "--"', b2.heroSirasi.some(tire), b2.ozet);
    kontrol('B2 sonuç kontrol koşusuyla aynı', heroAdi(b2.son?.hero) === Sk, `${heroAdi(b2.son?.hero)} / ${Sk}`);
    if (Mk !== Sk) {
      kontrol('B2 doğrulanmamış model sınıfı HİÇ gösterilmez', !b2.heroSirasi.some(h => heroAdi(h) === Mk), b2.ozet);
    } else {
      atlananlar.push(`B2 "model hiç görünmez": üç kademede de füzyon uyduyla sınıfı değiştirmedi (M=S=${Mk})`);
    }
    console.log(`  B2 (kapalı→uydu)    : M=${Mk} S=${Sk} · ${b2.ozet}`);

    // B3: uydu hiç dönmez -> mevcut 15 sn yerleşme sınırında model + not
    const b3 = await kos(s, { senaryo: 'bulutAcikModel', konum: TR(7), plan: { sonuc: 'asla' }, bekleMs: 19500, pendingDeadlineMs: 18500 });
    kontrol('B3 sonsuza kadar beklemez (-- kalmaz)', b3.son && !tire(b3.son.hero), b3.ozet);
    kontrol('B3 sonuç model sınıfı + "alınamadı" notu', heroAdi(b3.son?.hero) === M && /Uydu gözlemi alınamadı/.test(b3.son?.not || ''), `${b3.son?.hero} · ${b3.son?.not}`);
    const b3Cozum = b3.k.find(x => !tire(x.hero));
    const b3Pending = b3.k.find(x => tire(x.hero));
    const b3WaitMs = b3Cozum && b3Pending ? b3Cozum.t - b3Pending.t : null;
    kontrol('B3 bekleme başlangıcından çözüm ~15 sn (14–18,5 sn)', b3WaitMs !== null && b3WaitMs >= 14000 && b3WaitMs <= 18500, b3WaitMs === null ? 'yok' : `${b3WaitMs} ms (fetch dahil ${b3Cozum.t} ms)`);
    console.log(`  B3 (uydu hiç)       : ${b3.ozet}`);

    // B4: kapsama dışı -> bekleme yok
    for (const [ad, konum] of [['Monterrey', MONTERREY], ['Auckland', AUCKLAND]]) {
      const r = await kos(s, { senaryo: 'bulutAcikModel', konum, plan: { sonuc: 'basari', gecikme: 2500 }, bekleMs: 5000 });
      kontrol(`B4 ${ad} kapsama dışı: "--" HİÇ görünmez`, !r.heroSirasi.some(tire), r.ozet);
      kontrol(`B4 ${ad} başlık çizildi ve sınıf değişmedi`, r.heroSirasi.length === 1 && !tire(r.heroSirasi[0]), r.heroSirasi.join(' → '));
      kontrol(`B4 ${ad} "alınamadı" notu yok`, !/Uydu gözlemi alınamadı/.test(r.son?.not || ''), r.son?.not);
      if (ad === 'Auckland') Mauck = heroAdi(r.son?.hero);
      console.log(`  B4 ${ad.padEnd(9)}       : ${r.ozet}`);
    }

    // B5: konum değişimi — TR uydusu 4 sn'de gelir, 1,5 sn'de Auckland'a geçilir
    const b5 = await kos(s, { senaryo: 'bulutAcikModel', konum: TR(8), plan: { sonuc: 'basari', gecikme: 4000, bulut: 100 },
      ara: { sonraMs: 1500, senaryo: 'bulutAcikModel', konum: AUCKLAND }, bekleMs: 8000 });
    const b5Sonra = b5.k.filter(x => x.t >= 1500);
    kontrol('B5 yeni konumda (Auckland) son başlık Auckland sınıfı', heroAdi(b5.son?.hero) === Mauck, b5.ozet);
    kontrol('B5 eski konumun geç uydusu yeni konumu değiştirmez', !b5Sonra.some(x => heroAdi(x.hero) === S) || S === Mauck, b5.ozet);
    const kayitAnahtari = await s.ev(`(uyduBulutSonKayit && uyduBulutSonKayit.key) || null`);
    kontrol('B5 geç gelen eski konum uydusu son gözlem deposuna yazılmaz', kayitAnahtari !== `${TR(8)[0].toFixed(4)}_${TR(8)[1].toFixed(4)}`, String(kayitAnahtari));
    console.log(`  B5 (konum değişimi) : ${b5.ozet}`);

    // B6: sıcak açılış: yeni uydu yanıtı ara ölçüm alınana kadar kontrollü bekletilir
    /* v10.8.51 — B6 KARARSIZLIĞI (eşik GEVŞETİLMEDİ, 12 dk kalır).
     * Ölçüldü: yeniden kullanılan "eski" gözlemin örnek zamanı bazen hazırlık
     * koşusunun (yaş 12) değil, bir önceki B5 senaryosunun (yaş 10, ~1,7 km
     * uzaktaki TR(8)) zaman aralığına denk geliyordu → yaş 11,9. B6 "son uydu
     * gözlemi bellekte" durumunu sınar; o hâlde hazırlıktan önce son gözlem
     * deposu temizlenir, bellekte yalnız hazırlık koşusunun gözlemi kalır.
     * (`kos` WMS zaman önbelleğini zaten her koşuda temizliyor.)
     * Ara ölçüm anı 2200 ms (ab5af60): yayımlı ortamda (TEST URL) sayfa geç
     * başladığı için 1500 ms'de B6 akışı henüz başlamamış oluyordu (ölçüldü:
     * tekrar=false); 2200 ms 3000 ms'lik uydu gecikme penceresinin içindedir. */
    await s.ev(`(() => { uyduBulutSonKayit = null; localStorage.removeItem(UYDU_BULUT_SON_DEPO); return 1; })()`);
    await kos(s, { senaryo: 'bulutAcikModel', konum: TR(9), plan: { sonuc: 'basari', gecikme: 100, bulut: 100, yasDk: 12 }, bekleMs: 5000 });
    const b6OrnekMs = await s.ev('uyduBulutSonKayit?.gozlem?.sampleTimeMs ?? null');
    const anahtar9 = `${TR(9)[0].toFixed(4)}_${TR(9)[1].toFixed(4)}`;
    await s.ev(`(() => { localStorage.removeItem('weather_cache_v10738_${anahtar9}'); eumetsatCloudMaskTimeCache = {}; return 1; })()`);
    // Observe the exact decision time. Rendering/polling occurs after the age was computed;
    // comparing against the later DOM read created a 3.07-second false failure on Server.
    // The reader's arguments/result and 3-second tolerance are unchanged.
    await s.ev(`(() => { window.__b6Reader = uyduBulutSonAl; window.__b6Reads = [];
      uyduBulutSonAl = (key, lat, lon, at = Date.now()) => {
        const value = window.__b6Reader(key, lat, lon, at);
        if (value) window.__b6Reads.push({ key, at, sample: value.sampleTimeMs, age: value.ageMinutes });
        return value;
      }; return 1; })()`);
    const b6 = await kos(s, { senaryo: 'bulutAcikModel', konum: TR(9), plan: { sonuc: 'basari', gecikme: 250, afterMidMeasurement: true, bulut: 100, yasDk: 5 }, bekleMs: 7000,
      ortaOlcum: { ms: 2200, ifade: `(async () => { let o; const end = performance.now() + 7000;
        do { o = lastWeatherRenderSnapshot?.cache?.satelliteCloudObservation;
          if (o?.reusedFromPreviousFetch === true) break;
          await new Promise(r => setTimeout(r, 50));
        } while (performance.now() < end);
        const read = o && window.__b6Reads.findLast(r => r.sample === o.sampleTimeMs && r.age === o.ageMinutes);
        return o ? { tekrar: o.reusedFromPreviousFetch === true, yas: o.ageMinutes, ornek: o.sampleTimeMs,
          kararMs: read?.at ?? null, gercekYas: read ? (read.at - o.sampleTimeMs) / 60000 : null,
          domOkumaYasi: (Date.now() - o.sampleTimeMs) / 60000 } : null; })()` } });
    await s.ev('uyduBulutSonAl = window.__b6Reader; true');
    kontrol('B6 sıcak açılışta "--" görünmez (taze son gözlem var)', !b6.heroSirasi.some(tire), b6.ozet);
    kontrol('B6 sıcak açılışta model sınıfı görünmez', !b6.heroSirasi.some(h => heroAdi(h) === M), b6.ozet);
    kontrol('B6 başlık baştan sona uydu sınıfı', b6.heroSirasi.length === 1 && heroAdi(b6.heroSirasi[0]) === S, b6.heroSirasi.join(' → '));
    kontrol('B6 bekleme sırasında gösterilen gözlem ESKİ gözlem olarak işaretli', b6.orta && b6.orta.tekrar === true, JSON.stringify(b6.orta));
    // The WMS-selected timestamp is authoritative, not the nominal fixture age.
    // A boundary of >=12 produced a false failure for an actual age of 11.97.
    // Check the original sample identity AND age against that exact timestamp.
    kontrol('B6 eski gözlemin örnekleme zamanı korunmuş',
      Number.isFinite(b6OrnekMs) && b6.orta?.ornek === b6OrnekMs, JSON.stringify({ b6OrnekMs, orta: b6.orta }));
    kontrol('B6 eski gözlemin yaşı örnekleme zamanından yeniden hesaplanmış (karar anında sapma < 3 sn)',
      b6.orta && Number.isFinite(b6.orta.kararMs) && Number.isFinite(b6.orta.gercekYas)
        && Number.isFinite(b6.orta.yas) && b6.orta.yas >= 0
        && Math.abs(b6.orta.gercekYas - b6.orta.yas) < 0.05, JSON.stringify(b6.orta));
    console.log(`  B6 (sıcak, bellek)  : ${b6.ozet} · orta=${JSON.stringify(b6.orta)}`);

    // B7: yaş/geçerlilik kuralları (gerçek fonksiyon, kontrollü kayıt)
    const b7 = await s.ev(`(() => {
      const k = '40.0000_30.0000'; const simdi = Date.now();
      const donem = isNightForCloudObservation(40, 30) ? 'night' : 'day';
      const taban = { kind: 'cloud-mask', usableForCloud: true, observedCloud: 60, observationPeriod: donem, directSun: true };
      const dene = (g, kayitOnceDk = 12, anahtar = k) => {
        uyduBulutSonKayit = { key: k, gozlem: { ...taban, ...g }, kayitMs: simdi - kayitOnceDk * 60000 };
        const r = uyduBulutSonAl(anahtar, 40, 30, simdi); return r ? { yas: Math.round(r.ageMinutes * 10) / 10, gunes: r.directSun, gunesYas: r.directSunAgeMinutes === null ? null : Math.round(r.directSunAgeMinutes) } : null;
      };
      const out = {
        taze: dene({ sampleTimeMs: simdi - 20 * 60000, ageMinutes: 8, directSunAgeMinutes: 5 }),
        gunesBayat: dene({ sampleTimeMs: simdi - 20 * 60000, directSunAgeMinutes: 30 }),
        sinirAsildi: dene({ sampleTimeMs: simdi - 46 * 60000 }),
        baskaKonum: dene({ sampleTimeMs: simdi - 5 * 60000 }, 5, '40.0100_30.0000'),
        radyasyon: dene({ kind: 'radiation', sampleTimeMs: simdi - 5 * 60000 }),
        kullanilamaz: dene({ usableForCloud: false, sampleTimeMs: simdi - 5 * 60000 }),
        donemFarkli: dene({ observationPeriod: donem === 'night' ? 'day' : 'night', sampleTimeMs: simdi - 5 * 60000 }),
        gelecek: dene({ sampleTimeMs: simdi + 5 * 60000 })
      };
      uyduBulutSonKayit = null;
      localStorage.setItem(UYDU_BULUT_SON_DEPO, JSON.stringify({ key: k, gozlem: { ...taban, sampleTimeMs: simdi - 10 * 60000 }, kayitMs: simdi - 5 * 60000 }));
      const r = uyduBulutSonAl(k, 40, 30, simdi); out.depodan = r ? Math.round(r.ageMinutes) : null;
      localStorage.removeItem(UYDU_BULUT_SON_DEPO); uyduBulutSonKayit = null;
      return out; })()`);
    kontrol('B7 taze gözlem: yaş örnekleme zamanından (20 dk, eski 8 değil)', b7.taze && b7.taze.yas === 20, JSON.stringify(b7.taze));
    kontrol('B7 doğrudan güneş yaşı geçen süre kadar büyür (5+12=17)', b7.taze && b7.taze.gunes === true && b7.taze.gunesYas === 17, JSON.stringify(b7.taze));
    kontrol('B7 güneş ölçümü bayatlayınca bilinmez olur (30+12>35)', b7.gunesBayat && b7.gunesBayat.gunes === null, JSON.stringify(b7.gunesBayat));
    kontrol('B7 45 dk sınırı aşılınca kullanılmaz', b7.sinirAsildi === null, JSON.stringify(b7.sinirAsildi));
    kontrol('B7 başka konum kullanılmaz', b7.baskaKonum === null, JSON.stringify(b7.baskaKonum));
    kontrol('B7 radyasyon gözlemi yeniden kullanılmaz', b7.radyasyon === null, JSON.stringify(b7.radyasyon));
    kontrol('B7 kullanılamaz gözlem yeniden kullanılmaz', b7.kullanilamaz === null, JSON.stringify(b7.kullanilamaz));
    kontrol('B7 gece/gündüz dönemi değiştiyse kullanılmaz', b7.donemFarkli === null, JSON.stringify(b7.donemFarkli));
    kontrol('B7 gelecek zamanlı örnek reddedilir', b7.gelecek === null, JSON.stringify(b7.gelecek));
    kontrol('B7 sert yenileme yolu: kayıt localStorage\'dan okunur', b7.depodan === 10, JSON.stringify(b7.depodan));

    const hatalarA = typeof s.sayfaHatalari === 'function' ? s.sayfaHatalari() : (Array.isArray(s.sayfaHatalari) ? [...s.sayfaHatalari] : []);
    hatalar.push(...hatalarA.filter(h => !/senaryo: dış sağlayıcı|Failed to load resource|net::/i.test(h)));
  } catch (e) {
    bulgular.push(`oturum A ölçüm hatası: ${e && e.message || e}`);
  } finally {
    if (s) { try { await s.kapat(); } catch (e) { bulgular.push(`oturum A kapatılamadı: ${e.message}`); } }
    s = null;
  }

  // OTURUM B: GERÇEK SAYFA YENİLEMESİ (Ctrl+Shift+R karşılığı)
  try {
    s = await baslat('bulutAcikModel');
    const konum = TR(20);
    await kos(s, { senaryo: 'bulutAcikModel', konum, plan: { sonuc: 'basari', gecikme: 100, bulut: 100, yasDk: 10 }, bekleMs: 6000 });
    const yenile = async hazirlik => {
      await s.ev(`(() => { ${hazirlik}; localStorage.setItem('__ghTestUyduPlani', JSON.stringify({ sonuc: 'basari', gecikme: 3000, bulut: 100, yasDk: 3 })); setTimeout(() => location.reload(), 50); return 1; })()`);
      await bekle(1500);
      for (let i = 0; i < 60; i += 1) {
        const hazir = await s.ev(`(() => { try { return document.readyState === 'complete' && typeof getWeather === 'function'; } catch (e) { return false; } })()`);
        if (hazir === true) break;
        await bekle(250);
      }
      await bekle(9000);
      const r = await s.ev(`({ kayit: window.__kayit || [] })`);
      return zamanCizelgesi(r.kayit, '__yok__');
    };
    const y1 = await yenile('');
    kontrol('Y1 sert yenileme: "--" görünmez (taze son gözlem depoda)', !y1.heroSirasi.some(tire), y1.ozet);
    kontrol('Y1 sert yenileme: model sınıfı HİÇ görünmez', M && M !== S ? !y1.heroSirasi.some(h => heroAdi(h) === M) : true, y1.ozet);
    kontrol('Y1 sert yenileme: son başlık uydu sınıfı', heroAdi(y1.son?.hero) === S, y1.ozet);
    console.log(`  Y1 (yenile, taze)   : ${y1.ozet}`);

    const y2 = await yenile(`const d = JSON.parse(localStorage.getItem(UYDU_BULUT_SON_DEPO) || 'null');
      if (d) { d.gozlem.sampleTimeMs = Date.now() - 50 * 60000; d.kayitMs = Date.now() - 40 * 60000; localStorage.setItem(UYDU_BULUT_SON_DEPO, JSON.stringify(d)); }`);
    kontrol('Y2 sert yenileme, bayat son gözlem: "--" görünür', y2.heroSirasi.some(tire), y2.ozet);
    kontrol('Y2 bayat gözlemle model sınıfı HİÇ görünmez', M && M !== S ? !y2.heroSirasi.some(h => heroAdi(h) === M) : true, y2.ozet);
    kontrol('Y2 son başlık uydu sınıfı', heroAdi(y2.son?.hero) === S, y2.ozet);
    console.log(`  Y2 (yenile, bayat)  : ${y2.ozet}`);

    const hatalarB = typeof s.sayfaHatalari === 'function' ? s.sayfaHatalari() : (Array.isArray(s.sayfaHatalari) ? [...s.sayfaHatalari] : []);
    hatalar.push(...hatalarB.filter(h => !/senaryo: dış sağlayıcı|Failed to load resource|net::/i.test(h)));
  } catch (e) {
    bulgular.push(`oturum B ölçüm hatası: ${e && e.message || e}`);
  } finally {
    if (s) { try { await s.kapat(); } catch (e) { bulgular.push(`oturum B kapatılamadı: ${e.message}`); } }
  }

  const ciddi = hatalar.filter(h => /TypeError|ReferenceError|SyntaxError|is not defined|Cannot read/i.test(h));
  kontrol('Sayfada JS hatası yok (TypeError/ReferenceError)', !ciddi.length, ciddi.slice(0, 3).join(' | '));

  console.log(`\n  sınıflar: model açık M=${M} · uydu S=${S} · model kapalı Mk=${Mk} · uydu Sk=${Sk}`);
  atlananlar.forEach(a => console.log(`  ATLANDI: ${a}`));
  if (bulgular.length) {
    console.log(`\nBULUT AÇILIŞ: ${bulgular.length} BULGU (${gecen} geçti)`);
    bulgular.forEach(b => console.log(`  - ${b}`));
    process.exit(1);
  }
  console.log(`\nBULUT AÇILIŞ: PASS — ${gecen} kontrol (gerçek Chromium, zaman damgalı, gerçek sayfa yenilemesi dahil)`);
})().catch(e => { console.error(e); process.exit(1); });
