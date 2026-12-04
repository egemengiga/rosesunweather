/*
 * v10.8.43 — AÇILIŞTA DOĞRULANMAMIŞ MODEL YAĞIŞI KESİN GÖSTERİLMEZ
 * (gerçek tarayıcı, zaman damgalı başlık kaydı)
 *
 * SAHA (maintainer, Örnekli, 23.09.2026, Ctrl+Shift+R): önce "Lokal Hafif Yağış /
 * Mikro Geçiş", bir süre sonra "Parçalı Bulutlu"; ilk sonuçla birlikte
 * "Analiz tamamlandı". Kök neden: kart önce yalnız modelle çiziliyor, yağış
 * gözlemi sonra geliyor ve KURAL C model yağışını geri çekiyor.
 *
 * YENİ DAVRANIŞ (yalnız Şu An başlığı; karar kuralları aynı):
 *   gözlem yolda ve kararı değiştirebilir -> "Şu An: --" + "Hava durumu doğrulanıyor…"
 *   gözlem geldi                          -> normal karar
 *   gözlem gelmedi / hata / zaman aşımı   -> gökyüzü + ayrı model tahmini ve alınamadı notu (v10.8.59)
 *   gözlem kararı değiştiremez (kaynak yok, ya da anlamlı yağışı yalnız A
 *   seviyesi çürütebilir ama A yok)       -> BEKLEME YOK
 *
 * Model verisi senaryo yamasından (tests/lib/meteo-senaryolar.cjs); yağış
 * gözlemi sayfada kontrollü bir sahteyle istenen gecikmede döner. Diğer dış
 * gözlem kaynakları yama tarafından bilerek kesilir.
 */
'use strict';

const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const senaryolar = require('./lib/meteo-senaryolar.cjs');

senaryolar.SENARYOLAR.izYagis = {
  baslik: 'İz yağış (çiseleme)', t: 17, his: 17, nem: 88, mm: 0.2, olasilik: 55, kod: 51,
  ruzgar: 12, hamle: 20, bulut: 88, uvGunduz: 1, kar: 0, basinc: 1012, bekle: {}
};
senaryolar.SENARYOLAR.anlamliYagis = {
  baslik: 'Anlamlı yağış', t: 16, his: 16, nem: 92, mm: 1.5, olasilik: 80, kod: 61,
  ruzgar: 15, hamle: 25, bulut: 95, uvGunduz: 1, kar: 0, basinc: 1008, bekle: {}
};

const TR = [40.0, 30.0];              // h40b + h63 (B seviyesi)
const TORONTO = [43.7, -79.42];       // ECCC + MRMS (A seviyesi)
const KAPSAMSIZ = [-36.85, 174.76];   // Auckland: yağış gözlem kaynağı yok

const bulgular = [];
let gecen = 0;
const kontrol = (ad, kosul, kanit = '') => { if (kosul) gecen += 1; else bulgular.push(`${ad}${kanit ? ` -> ${kanit}` : ''}`); };

const KURULUM = `(() => {
  // Dil kalici TR: uzak sitede uygulamanin acilisi surucunun dil ayarindan sonra
  // bitince tarayici varsayilanina (EN) donebiliyordu (yayimli TEST S4 kirmizisi).
  if (typeof applyLanguage === 'function') applyLanguage('tr', { persist: true, rerender: false });
  const P = { gecikme: 3000, sonuc: 'kuru', kaynak: 'h40b' };
  window.__gozlemPlani = P;
  const islak = kaynak => ({
    kaynak, tur: 'satellite', durum: 'WET', islak: true, mmSaat: 1.2, kalite: 80, taze: true, yasDakika: 8,
    kapsam: 'in_coverage', kuruOyuZayif: false, damga: new Date(Date.now() - 8 * 60000).toISOString(),
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 5,
      cevreIslakOrani: 0.55, azamiMmSaat: 1.5, komsulukKm: 25 },
    dogrudanTeyit: { durum: 'NO_DIRECT_COVERAGE', kaynaklar: [], denenen: [] }
  });
  const kuru = kaynak => ({
    kaynak, tur: kaynak === 'h40b' ? 'satellite' : 'radar', durum: 'DRY', islak: false, mmSaat: 0,
    kalite: kaynak === 'h40b' ? 90 : null, taze: true, yasDakika: 8, kapsam: 'in_coverage',
    kuruOyuZayif: false, damga: new Date(Date.now() - 8 * 60000).toISOString(),
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: false, islakNoktaSayisi: 0,
      cevreIslakOrani: 0, azamiMmSaat: 0, komsulukKm: 25 },
    dogrudanTeyit: { durum: kaynak === 'h40b' ? 'NO_DIRECT_COVERAGE' : 'DIRECT_DRY', kaynaklar: [], denenen: [] }
  });
  const siraAdlari = window.RealityPrecip._siraAdlari;
  window.RealityPrecip.yagisGercekligiGetir = (lat, lon) => new Promise(coz => {
    const p = window.__gozlemPlani;
    window.__gozlemIstekleri = (window.__gozlemIstekleri || 0) + 1;
    // Gercek yonlendiriciyle ayni: kapsama yoksa hemen no_source.
    if (!siraAdlari(Number(lat), Number(lon)).length) return coz({ durum: 'no_source', neden: 'kapsam yok', denenen: [] });
    if (p.sonuc === 'asla') return;
    setTimeout(() => coz(p.sonuc === 'hata' ? { durum: 'SOURCE_ERROR', neden: 'test' }
      : p.sonuc === 'islak' ? islak(p.kaynak) : kuru(p.kaynak)), p.gecikme);
  });
  // Simsek sahtesi: reality-lightning.js gozlemiCoz() cikti bicimi.
  window.__simsekPlani = { aktif: false, gecikme: 4000, km: 17, sinif: 'DUYULABILIR', kaynak: 'eumetsat-mtg-li-afa' };
  const simsek = (p, var_) => ({ gecerli: true, gozlem: true, sinif: var_ ? p.sinif : 'YOK',
    tepemde: var_ && p.sinif === 'TEPEMDE', duyulabilir: var_, gorulebilir: var_, enYakinKm: var_ ? p.km : null,
    yogunluk: var_ ? 3 : 0, kareZamani: new Date(Date.now() - 5 * 60000).toISOString(), yasDk: 5,
    kaynak: p.kaynak, neden: null });
  window.RealityLightning.yildirimGozlemiGetir = () => new Promise(coz => {
    const p = window.__simsekPlani;
    if (p.aktif) window.__simsekStarted = performance.now();
    if (!p.aktif) return coz(simsek(p, false));
    setTimeout(() => { window.__simsekDelivered = performance.now(); coz(simsek(p, true)); }, p.gecikme);
  });
  window.__kayit = [];
  const t0 = performance.now();
  const yaz = () => {
    const m = id => (document.getElementById(id)?.textContent || '').replace(/\\s+/g, ' ').trim();
    const son = window.__kayit[window.__kayit.length - 1];
    const k = { t: Math.round(performance.now() - t0), hero: m('conditionText'), not: m('conditionSemanticNote'), forecastHint: m('currentRainForecastNote'), forecast: m('modelRainRateNote'), rainStatus: document.getElementById('currentWeather')?.dataset.currentRainStatus || '',
      durum: document.getElementById('statusBox') && !document.getElementById('statusBox').classList.contains('hidden') ? m('statusBox') : '' };
    if (!son || son.hero !== k.hero || son.not !== k.not || son.durum !== k.durum || son.forecast !== k.forecast || son.forecastHint !== k.forecastHint || son.rainStatus !== k.rainStatus) window.__kayit.push(k);
  };
  new MutationObserver(yaz).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  yaz();
  return 'kuruldu';
})()`;

async function kos(ad, { senaryo, konum, plan, bekleMs, ara = null, simsek = null, onceki = [] }) {
  let s = null;
  try {
    s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', oncedenEnjekte: senaryolar.yama(senaryo),
      ...(process.env.GH_TEST_ROOT ? { kok: require('node:path').resolve(process.env.GH_TEST_ROOT) } : {}) });
    await s.ev(KURULUM);
    for (const o of onceki) {
      await s.ev(`(async () => { Object.assign(window.__gozlemPlani, ${JSON.stringify(plan)}); window.__ghSenaryoSec(${JSON.stringify(senaryo)});
        await getWeather(${o[0]}, ${o[1]}, 'Once', { selectionMode: 'manual' }); return 1; })()`);
      await bekle(6500);
    }
    if (onceki.length) await s.ev('(() => { window.__kayit = []; return 1; })()');
    await s.ev(`(() => { Object.assign(window.__simsekPlani, ${JSON.stringify(simsek || { aktif: false })}); window.__simsekStarted=null;window.__simsekDelivered=null; return 1; })()`);
    // Observe the model request through its real completion boundary. Provider
    // delays start after models; sampling from the click can end before a
    // mocked provider is even called. Pending/timeout assertions stay unchanged.
    await s.ev(`(async () => { Object.assign(window.__gozlemPlani, ${JSON.stringify(plan)}); window.__ghSenaryoSec(${JSON.stringify(senaryo)});
      await getWeather(${konum[0]}, ${konum[1]}, 'Test', { selectionMode: 'manual' }); return 1; })()`);
    if (ara) {
      await bekle(ara.sonraMs);
      await s.ev(`(async () => { window.__ghSenaryoSec(${JSON.stringify(ara.senaryo)});
        await getWeather(${ara.konum[0]}, ${ara.konum[1]}, 'Test2', { selectionMode: 'manual' }); return 1; })()`);
    }
    await bekle(bekleMs);
    // The lightning delay starts when its provider is called, after models.
    // At model+4488 ms, a 4000 ms response cannot exist at request+8000 ms.
    // Wait for actual delivery and a bounded render interval; hero assertions
    // remain mandatory, and no source answer is accepted as a passing case.
    if (simsek?.aktif) {
      const deadline = Date.now() + simsek.gecikme + 1500;
      while (Date.now() < deadline) {
        const state = await s.ev('({delivered:window.__simsekDelivered,now:performance.now()})');
        if (state?.delivered && state.now - state.delivered >= 750) break;
        await bekle(100);
      }
    }
    const r = await s.ev(`({ kayit: window.__kayit, istek: window.__gozlemIstekleri || 0,
      hata: (window.__sayfaHatalari || []).length,simsekTiming:{started:window.__simsekStarted,delivered:window.__simsekDelivered,read:performance.now()} })`);
    const hatalar = typeof s.sayfaHatalari === 'function' ? s.sayfaHatalari() : (Array.isArray(s.sayfaHatalari) ? [...s.sayfaHatalari] : []);
    return { ...r, hatalar };
  } catch (e) {
    return { __hata: String(e && e.message || e) };
  } finally {
    if (s) { try { await s.kapat(); } catch (e) { /* kapatma hatasi raporlanir */ } }
  }
}

const heroDegerleri = k => k.map(x => x.hero).filter(h => /Şu An/.test(h));
// A labelled model forecast is not a current ground-rain assertion.
// v83: a named model forecast ("Kuvvetli Yağmur beklentisi") can precede
// the current condition. Only the latter is an assertion about ground rain.
const yagisli = h => /Yağış|Mikro Geçiş|yağmur|Sağanak|Çiseleme/i.test(h.replace(/^Şu An: (?:Modelde yağış ihtimali|Yağış geçişleri olabilir|[^·]+beklentisi) · /, 'Şu An: '));
const modelForecast = x => /Model tahmini:/.test(x.forecast) && /mm\/sa/.test(x.forecast);
const tire = h => /Şu An:\s*--\s*$/.test(h);
const ozet = k => k.map(x => `${x.t}ms ${x.hero.replace('Şu An: ', '')}${x.durum ? ` [${x.durum}]` : ''}`).join(' | ');

(async () => {
  // S1: Örnekli tipi — iz yağış, B seviyesi kuru gözlem 3 sn sonra
  const s1 = await kos('S1', { senaryo: 'izYagis', konum: TR, plan: { gecikme: 3000, sonuc: 'kuru', kaynak: 'h40b' }, bekleMs: 9000 });
  if (s1.__hata) bulgular.push(`S1 ölçüm: ${s1.__hata}`); else {
    const h = heroDegerleri(s1.kayit);
    kontrol('S1 ilk karar ekranında "--" görünür', h.some(tire), ozet(s1.kayit));
    kontrol('S1 doğrulanmamış model yağışı HİÇ gösterilmez', !h.some(yagisli), ozet(s1.kayit));
    kontrol('S1 bekleme notu gösterilir', s1.kayit.some(x => /doğrulanıyor/.test(x.not)), ozet(s1.kayit));
    kontrol('S1 sonuç kesinleşir (-- kalmaz, yağış değil)', h.length && !tire(h[h.length - 1]) && !yagisli(h[h.length - 1]), h[h.length - 1]);
    kontrol('S1 "Analiz tamamlandı" başlık -- iken görünmez',
      !s1.kayit.some(x => /Analiz tamamlandı/.test(x.durum) && tire(x.hero)), ozet(s1.kayit));
    kontrol('S1 sayfa hatası yok', !s1.hatalar.length, JSON.stringify(s1.hatalar).slice(0, 200));
    console.log(`  S1 zaman çizelgesi: ${ozet(s1.kayit)}`);
  }

  // S2: gözlem hata verir -> model sonucu + açık not
  const s2 = await kos('S2', { senaryo: 'izYagis', konum: TR, plan: { gecikme: 1500, sonuc: 'hata' }, bekleMs: 7000 });
  if (s2.__hata) bulgular.push(`S2 ölçüm: ${s2.__hata}`); else {
    const h = heroDegerleri(s2.kayit);
    const son = s2.kayit[s2.kayit.length - 1];
    kontrol('S2 önce "--"', h.some(tire), ozet(s2.kayit));
    kontrol('S2 gökyüzü kesinleşir; model yağışı ayrı tahminde kalır', h.length && !tire(h[h.length - 1]) && !yagisli(h[h.length - 1]) && modelForecast(son) && son.rainStatus === "unknown", JSON.stringify(son));
    kontrol('S2 not model tahmini olduğunu söyler', /Gözlem alınamadı; model tahmini/.test(son.not), son.not);
    console.log(`  S2 zaman çizelgesi: ${ozet(s2.kayit)}`);
  }

  // S3: gözlem hiç gelmez -> mevcut 15 sn sınırıyla model + not
  const s3 = await kos('S3', { senaryo: 'izYagis', konum: TR, plan: { sonuc: 'asla' }, bekleMs: 26000 });
  if (s3.__hata) bulgular.push(`S3 ölçüm: ${s3.__hata}`); else {
    const h = heroDegerleri(s3.kayit);
    const son = s3.kayit[s3.kayit.length - 1];
    kontrol('S3 sonsuza kadar beklemez (-- kalmaz)', h.length && !tire(h[h.length - 1]), h[h.length - 1]);
    kontrol('S3 zaman aşımında not model tahmini', /Gözlem alınamadı/.test(son.not), son.not);
    const firstPending = s3.kayit.findIndex(x => tire(x.hero));
    const cozum = firstPending < 0 ? null : s3.kayit.slice(firstPending + 1).find(x => /Şu An/.test(x.hero) && !tire(x.hero) && /Gözlem alınamadı/.test(x.not) && modelForecast(x));
    kontrol('S3 çözüm ~15 sn sınırında (14–18 sn)', cozum && cozum.t - s3.kayit[firstPending].t >= 14000 && cozum.t - s3.kayit[firstPending].t <= 18500, cozum ? `${cozum.t - s3.kayit[firstPending].t} ms from pending start` : 'yok');
    console.log(`  S3 zaman çizelgesi: ${ozet(s3.kayit)}`);
  }

  // S4: kapsama yok -> BEKLEME YOK, model sonucu hemen
  const s4 = await kos('S4', { senaryo: 'izYagis', konum: KAPSAMSIZ, plan: { gecikme: 3000, sonuc: 'kuru' }, bekleMs: 5000 });
  if (s4.__hata) bulgular.push(`S4 ölçüm: ${s4.__hata}`); else {
    const h = heroDegerleri(s4.kayit);
    kontrol('S4 kapsama yokken "--" HİÇ görünmez', !h.some(tire), ozet(s4.kayit));
    const son = s4.kayit.at(-1);
    kontrol('S4 kapsama yok: model tahmini korunur; konumda yağış iddiası üretilmez', modelForecast(son) && son.rainStatus === 'unknown' && !yagisli(son.hero) && /0.2 mm\/sa/.test(son.forecast), JSON.stringify(son));
    console.log(`  S4 zaman çizelgesi: ${ozet(s4.kayit)}`);
  }

  // S5: anlamlı yağış, yalnız B seviyesi (TR) -> uydu çürütemez -> BEKLEME YOK
  const s5 = await kos('S5', { senaryo: 'anlamliYagis', konum: TR, plan: { gecikme: 3000, sonuc: 'kuru', kaynak: 'h40b' }, bekleMs: 7000 });
  if (s5.__hata) bulgular.push(`S5 ölçüm: ${s5.__hata}`); else {
    const h = heroDegerleri(s5.kayit);
    kontrol('S5 anlamlı yağış + yalnız uydu: "--" HİÇ görünmez', !h.some(tire), ozet(s5.kayit));
    const son = s5.kayit.at(-1);
    kontrol('S5 uydu kuru: anlamlı model tahmini korunur; yer yağışı uydurulmaz', modelForecast(son) && /Kuvvetli.*1.5 mm\/sa/.test(son.forecast) && son.rainStatus === 'unknown' && !yagisli(son.hero), JSON.stringify(son));
    console.log(`  S5 zaman çizelgesi: ${ozet(s5.kayit)}`);
  }

  // S6: anlamlı yağış + A seviyesi (Toronto, ECCC kuru) -> bekler, sonra veto
  const s6 = await kos('S6', { senaryo: 'anlamliYagis', konum: TORONTO, plan: { gecikme: 2500, sonuc: 'kuru', kaynak: 'eccc' }, bekleMs: 8000 });
  if (s6.__hata) bulgular.push(`S6 ölçüm: ${s6.__hata}`); else {
    const h = heroDegerleri(s6.kayit);
    kontrol('S6 A seviyesi beklenirken "--"', h.some(tire), ozet(s6.kayit));
    kontrol('S6 yağış başlığı HİÇ gösterilmez', !h.some(yagisli), ozet(s6.kayit));
    kontrol('S6 sonuç kesinleşir', h.length && !tire(h[h.length - 1]), h[h.length - 1]);
    console.log(`  S6 zaman çizelgesi: ${ozet(s6.kayit)}`);
  }

  // S7: bekleme sırasında konum değişir; eski konumun geç kuru gözlemi yeni konumu etkilemez
  const s7 = await kos('S7', { senaryo: 'izYagis', konum: TR, plan: { gecikme: 5000, sonuc: 'kuru', kaynak: 'h40b' },
    ara: { sonraMs: 1500, senaryo: 'izYagis', konum: KAPSAMSIZ }, bekleMs: 8000 });
  if (s7.__hata) bulgular.push(`S7 ölçüm: ${s7.__hata}`); else {
    const h = heroDegerleri(s7.kayit);
    const son = h[h.length - 1];
    const finalRecord = s7.kayit.at(-1);
    kontrol('S7 yeni kapsamasız konum: model tahmini korunur, eski konum kuru gözlemi karışmaz', son && !tire(son) && !yagisli(son) && modelForecast(finalRecord) && finalRecord.rainStatus === 'unknown' && !/Yer gözlemi: yağış yok/.test(finalRecord.not), JSON.stringify(finalRecord));
    console.log(`  S7 zaman çizelgesi: ${ozet(s7.kayit)}`);
  }

  const simsekli = h => /Gök Gürültülü Sağanak/.test(h);
  const gozlendi = h => /Yakın Çevrede Şimşek Gözlendi/.test(h);

  // S8: ONBELLEKLI ACILIS (maintainer 20:11): konum A -> B -> A; A onbellekten cizilir.
  const s8 = await kos('S8', { senaryo: 'izYagis', konum: TR, onceki: [TR, [40.35, 27.97]],
    plan: { gecikme: 3000, sonuc: 'kuru', kaynak: 'h40b' }, bekleMs: 8000 });
  if (s8.__hata) bulgular.push(`S8 ölçüm: ${s8.__hata}`); else {
    kontrol('S8 onbellekli acilista "Analiz tamamlandi" baslik -- iken gorunmez',
      !s8.kayit.some(x => /Analiz tamamlandı/.test(x.durum) && tire(x.hero)), ozet(s8.kayit));
    const h = heroDegerleri(s8.kayit);
    kontrol('S8 sonuc kesinlesir', h.length && !tire(h[h.length - 1]), ozet(s8.kayit));
    console.log(`  S8 zaman çizelgesi: ${ozet(s8.kayit)}`);
  }

  // S9: maintainer 20:11 SIRASI — iz yagis, uydu kuru (1,5 sn), sonra 17 km simsek (4 sn)
  const s9 = await kos('S9', { senaryo: 'izYagis', konum: TR, plan: { gecikme: 1500, sonuc: 'kuru', kaynak: 'h40b' },
    simsek: { aktif: true, gecikme: 4000, km: 17, sinif: 'DUYULABILIR', kaynak: 'eumetsat-mtg-li-afa' }, bekleMs: 8000 });
  if (s9.__hata) bulgular.push(`S9 ölçüm: ${s9.__hata}`); else {
    const h = heroDegerleri(s9.kayit);
    const son = s9.kayit[s9.kayit.length - 1];
    kontrol('S9 sağlayıcı 4sn gecikmesi gerçekten beklendi', s9.simsekTiming?.delivered > s9.simsekTiming?.started && s9.simsekTiming.read >= s9.simsekTiming.delivered + 750, JSON.stringify(s9.simsekTiming));
    kontrol('S9 yakin simsek + kuru gozlem: "Gok Gurultulu Saganak" HIC gosterilmez', !h.some(simsekli), ozet(s9.kayit));
    kontrol('S9 son baslik: Yakin Cevrede Simsek Gozlendi', gozlendi(h[h.length - 1] || ''), ozet(s9.kayit));
    kontrol('S9 not: konumda yagis yok + guvenlik onerisi', /konumda yağış doğrulanmadı/.test(son.not) && /kapalı bir yapıya/.test(son.not), son.not);
    console.log(`  S9 zaman çizelgesi: ${ozet(s9.kayit)}`);
  }

  // v80: strong model rain + nearby lightning is a forecast and measured nearby warning;
  // neither the model nor nearby lightning proves rain at the user's point.
  const s10 = await kos('S10', { senaryo: 'anlamliYagis', konum: TR, plan: { gecikme: 1500, sonuc: 'kuru', kaynak: 'h40b' },
    simsek: { aktif: true, gecikme: 3000, km: 12, sinif: 'DUYULABILIR', kaynak: 'eumetsat-mtg-li-afa' }, bekleMs: 7000 });
  if (s10.__hata) bulgular.push(`S10 ölçüm: ${s10.__hata}`); else {
    const h = heroDegerleri(s10.kayit);
    const final = h[h.length - 1] || '';
    kontrol('S10 model ihtimali ve yakin simsek korunur; yerel saganak uydurulmaz',
      !simsekli(final) && !yagisli(final) && /Yağış geçişleri olabilir|beklentisi\s*·/.test(s10.kayit.at(-1)?.forecastHint || '') && gozlendi(final), ozet(s10.kayit));
    console.log(`  S10 zaman çizelgesi: ${ozet(s10.kayit)}`);
  }

  // S11: konumda gercek yagis (uydu islak) + yakin simsek -> saganak
  const s11 = await kos('S11', { senaryo: 'izYagis', konum: TR, plan: { gecikme: 1500, sonuc: 'islak', kaynak: 'h40b' },
    simsek: { aktif: true, gecikme: 3000, km: 9, sinif: 'DUYULABILIR', kaynak: 'eumetsat-mtg-li-afa' }, bekleMs: 7000 });
  if (s11.__hata) bulgular.push(`S11 ölçüm: ${s11.__hata}`); else {
    const h = heroDegerleri(s11.kayit);
    kontrol('S11 konumda yagis + yakin simsek: Gok Gurultulu Saganak', simsekli(h[h.length - 1] || ''), ozet(s11.kayit));
    console.log(`  S11 zaman çizelgesi: ${ozet(s11.kayit)}`);
  }

  // S12: Toronto (A seviyesi ECCC kuru) + GOES-GLM yakin simsek -> gozlendi, saganak degil
  const s12 = await kos('S12', { senaryo: 'izYagis', konum: TORONTO, plan: { gecikme: 1500, sonuc: 'kuru', kaynak: 'eccc' },
    simsek: { aktif: true, gecikme: 3500, km: 20, sinif: 'DUYULABILIR', kaynak: 'noaa-goes-glm' }, bekleMs: 7500 });
  if (s12.__hata) bulgular.push(`S12 ölçüm: ${s12.__hata}`); else {
    const h = heroDegerleri(s12.kayit);
    kontrol('S12 Toronto: saganak HIC gosterilmez', !h.some(simsekli), ozet(s12.kayit));
    kontrol('S12 Toronto: Yakin Cevrede Simsek Gozlendi', gozlendi(h[h.length - 1] || ''), ozet(s12.kayit));
    console.log(`  S12 zaman çizelgesi: ${ozet(s12.kayit)}`);
  }

  if (bulgular.length) {
    console.log(`\nAÇILIŞ DOĞRULAMA: ${bulgular.length} BULGU (${gecen} geçti)`);
    bulgular.forEach(b => console.log(`  - ${b}`));
    process.exit(1);
  }
  console.log(`\nAÇILIŞ DOĞRULAMA: PASS — ${gecen} kontrol, 12 senaryo (gerçek Chromium, zaman damgalı)`);
})().catch(e => { console.error(e); process.exit(1); });
