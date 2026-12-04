/*
 * v10.7.68 — GÖLGE DEĞİŞMEZLİK MATRİSİ, İKİ YÖNLÜ (Codex şartı, 3004330)
 *
 * SÖZLEŞME:
 *   shadow observation may change observation UI,
 *   but MUST NEVER change production decision outputs.
 *
 * NEDEN İKİ BASELINE: tek (yağışlı) baseline SAHTE YEŞİL üretir. Hero zaten
 * yağışlıysa, H40B yanlışlıkla karara sızsa bile DOM aynı kalabilir ve test
 * hiçbir şey kanıtlamaz. Bu yüzden izolasyon iki yönde birden kilitlenir:
 *
 *   KURU üretim   + çok güçlü WET gölge (10 mm/h Q100) → HÂLÂ KURU
 *   YAĞIŞLI üretim + dry / stale / yok gölge           → HÂLÂ YAĞIŞLI
 *
 * Birincisi izolasyonun en güçlü kanıtıdır; ikincisi gölgenin gerçek yağışı
 * bastırmadığını gösterir.
 *
 * AĞ BAĞIMSIZ: Open-Meteo, wttr, EUMETSAT, ECCC ve GDACS istekleri tarayıcı
 * içinde fetch sarmalayıcısıyla sentetik fixture'a bağlanır. Üretim koduna
 * HİÇBİR test dalı eklenmemiştir; yalnız ağ katmanı değiştirilir. Sağlayıcı
 * kotası (HTTP 429) bu testi etkilemez.
 *
 * 0.3 mm/h ve Q50 gibi yapay eşikler YOKTUR: gölge değişmezliği yağış
 * miktarına veya kaliteye bağlı değildir. Kaynağın kendi wet/dry/quality
 * sınıflandırması AYRI dosyada test edilir (reality-precip.test.cjs).
 *
 * SAAT SINIRI KARARSIZLIGI — 15.09.2026'da MEKANIK OLARAK KAPATILDI.
 *
 * Belirti (ilk olcum 28.08.2026): kosu bir SAAT SINIRINI gecerse (or. 17:59 ->
 * 18:00) uygulamanin sectigi "en yakin saatlik dilim" kayar ve saate bagli
 * metinler (giyim, araba yikama, final metni) baseline ile karsilastirmada
 * FARKLI cikar. Bu bir sizinti DEGILDIR; fixture butun saatlere ayni degerleri
 * verdigi icin model verisi degismez, degisen yalniz uygulamanin duvar saatidir.
 *
 * Eski protokol "boyle bir bulguda testi tekrar kosturun" diyordu. Bu YETERSIZDI
 * ve 14.09.2026 gecesi tam olarak bu yasandi: cekirdek zincirin bir kosusunda
 * "3 BULGU | degisen: cam, giyim" cikti, ayni test tek basina ve tekrar
 * kosumda PASS verdi, uretim kodu ise hic degismemisti (git diff bos).
 * Insan/ajan zamani bosa harcandi. Daha kotusu, "bu testte bazen kirmizi
 * normaldir" aliskanligi GERCEK bir sizintiyi maskeleyebilirdi.
 *
 * Cozum (kapi GEVSETILMEDI): baseline ile karsilastirma arasinda duvar saati
 * dilimi (`Math.floor(Date.now()/3600000)`) olculur. Dilim KAYMISSA o
 * karsilastirma fiziksel olarak gecersizdir ve ATLANDI sayilir; sessizce PASS
 * SAYILMAZ, raporda adiyla listelenir. Dilim AYNIYSA degisen her sey gercekten
 * enjeksiyondan gelir ve bulgu olarak kalir.
 * Ek koruma: bir turda kontrollerin TAMAMI atlanirsa bu BULGU sayilir (test
 * etkisiz kalmis demektir, sessiz kapsam kaybi olmaz).
 *
 * Çalıştırma: node tests/shadow-enjeksiyon-v10.7.68.test.cjs
 */

const { surucuBaslat, bekle } = require('./lib/canli-surucu.cjs');
const { fetchYamasi } = require('./lib/sahte-openmeteo.cjs');

let bulgular = [];
let sayac = 0;
function kontrol(iddia, gecti, kanit) {
  sayac++;
  console.log(`  ${gecti ? '✅' : '❌'} ${iddia}${gecti ? '' : ' | ' + kanit}`);
  if (!gecti) bulgular.push(`${iddia} | ${kanit}`);
}

const taze = () => new Date().toISOString();
const bayat = () => new Date(Date.now() - 120 * 60 * 1000).toISOString();
const golge = g => ({ ...g, kararEtkisi: 0, shadow: true });

// KURU üretime enjekte edilecek WET gölgeler — hiçbiri kararı ıslatmamalı.
const WET_GOLGELER = [
  ['10.0 mm/h Q100 taze', golge({ kaynak: 'h40b', tur: 'uydu', durum: 'wet', mmSaat: 10, kalite: 100, guvenCarpani: 1, dusukKalite: false, damga: taze() })],
  [' 0.1 mm/h Q20  taze', golge({ kaynak: 'h40b', tur: 'uydu', durum: 'wet', mmSaat: 0.1, kalite: 20, guvenCarpani: 0.3, dusukKalite: true, damga: taze() })],
  [' 5.0 mm/h Q30  bayat', golge({ kaynak: 'h40b', tur: 'uydu', durum: 'stale', mmSaat: 5, kalite: 30, guvenCarpani: 0.3, dusukKalite: true, damga: bayat(), yasDakika: 120 })]
];

// YAĞIŞLI üretime enjekte edilecek DRY/YOK gölgeler — yağışı bastırmamalı.
const DRY_GOLGELER = [
  ['dry Q100            ', golge({ kaynak: 'h40b', tur: 'uydu', durum: 'dry', mmSaat: 0, kalite: 100, guvenCarpani: 1, dusukKalite: false, damga: taze() })],
  ['dry Q20             ', golge({ kaynak: 'h40b', tur: 'uydu', durum: 'dry', mmSaat: 0, kalite: 20, guvenCarpani: 0.3, dusukKalite: true, damga: taze() })],
  ['stale               ', golge({ kaynak: 'h40b', tur: 'uydu', durum: 'stale', mmSaat: 0, kalite: 40, guvenCarpani: 0.3, damga: bayat(), yasDakika: 120 })],
  ['unavailable         ', golge({ kaynak: null, tur: null, durum: 'unavailable', mmSaat: null, kalite: null, guvenCarpani: 0, damga: null })],
  ['invalid / bos       ', golge({})]
];

// Karşılaştırılan ÜRETİM alanları: metin + sınıf + sayısal skor.
// Ham HTML snapshot KULLANILMAZ; saat/zaman damgası gibi oynak alanlar
// maskelenir, yoksa sahte fark üretirler.
const KARAR_ALANLARI = `(()=>{
  const maskele = t => String(t || '')
    .replace(/\\d{1,2}:\\d{2}(:\\d{2})?/g, '<saat>')
    .replace(/\\d+\\s*(dk|dakika|min)/gi, '<yas>')
    .replace(/\\s+/g, ' ').trim();
  const g = id => maskele((document.getElementById(id) || {}).textContent);
  const sinif = id => String((document.getElementById(id) || {}).className || '');
  const sayilar = id => (String((document.getElementById(id) || {}).textContent || '')
    .match(/%\\s?\\d+|\\d+[.,]\\d+\\s?mm/g) || []).join('|');
  // Practical Blend: uzun teknik metinden RASTGELE ilk yuzdeyi almak yanlis
  // olur. Etikete bagli ayristirma yapilir.
  const practicalBlend = (() => {
    const kap = document.getElementById('decisionTechnicalDetailsContent');
    if (!kap) return '';
    const metin = String(kap.textContent || '');
    const m = metin.match(/Practical Blend\\)?[\\s\\S]{0,120}?(%\\s?\\d+)/);
    return m ? m[1].replace(/\\s/g, '') : '';
  })();
  return {
    hero: g('conditionText'), heroSinif: sinif('currentIcon'),
    semsiye: g('rainDecision'), semsiyeSinif: sinif('rainDecision'),
    // GERCEK kullanici final karari (Codex audit): teknik detay metni tek
    // basina final karar DEGILDIR.
    finalRozet: g('finalDecisionBadge'), finalRozetSinif: sinif('finalDecisionBadge'),
    finalRozetSkor: sayilar('finalDecisionBadge'),
    finalMetin: g('finalDecisionText'), finalMetinSinif: sinif('finalDecisionText'),
    practicalBlend,
    teknik: g('decisionTechnicalDetailsContent'), teknikSkor: sayilar('decisionTechnicalDetailsContent'),
    araba: g('carWashingContent'), cam: g('windowCleaningContent'),
    giyim: g('clothingContent'), precip: g('precip'), prob: g('precipProb'),
    rozet: g('precipObservationNote')
  };})()`;

const GOZLEM_PANELI = `((document.getElementById('precipObservationContent')||{}).textContent||'').replace(/\\s+/g,' ').trim()`;

// Saglayici desenleri — CDP ag kapisinda kullanilir.
const SAGLAYICI = /api\.open-meteo\.com|satellite-api\.open-meteo\.com|air-quality-api\.open-meteo\.com|wttr\.in|view\.eumetsat\.int|geo\.weather\.gc\.ca|rainviewer/i;

async function turCalistir(fixtureSenaryo, baslik, golgeler, beklenenYagisli) {
  // KRITIK (Codex audit): fixture Page.navigate'ten ONCE kurulur. Sayfa acilir
  // acilmaz otomatik konum sorgusu baslattigi icin, yama sonradan kurulursa
  // ilk saniyelerde GERCEK saglayici istekleri internete cikar ve "offline
  // test" iddiasi yanlis yesil olur. Onceki surumde tam bu oluyordu.
  const s = await surucuBaslat({
    hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr',
    oncedenEnjekte: fetchYamasi(fixtureSenaryo),
    agIzle: true
  });
  try {
    console.log(`\n${'='.repeat(78)}\n${baslik}\n${'='.repeat(78)}`);
    const yama = await s.ev(`(window.__sahteOpenMeteo && window.__sahteOpenMeteo.senaryo) || 'YOK'`);
    kontrol(`${baslik}: fixture NAVIGASYON ONCESI kurulmus olmali`,
      yama === fixtureSenaryo, `senaryo=${yama}`);

    await s.ev(`(()=>{try{getWeather(40.3517,27.9743,"Bandirma");}catch(e){return String(e);} return 'ok';})()`);
    await bekle(6000);

    const baseline = await s.ev(KARAR_ALANLARI);
    const baselineJson = JSON.stringify(baseline);
    console.log(`\n  baseline hero    : "${String(baseline.hero).slice(0, 66)}"`);
    console.log(`  baseline mm / %  : ${baseline.precip} / ${baseline.prob}\n`);

    kontrol(`${baslik}: baseline dolu olmali (fixture gercekten calisti mi)`,
      !!baseline.hero && !String(baseline.hero).includes('--'), `hero="${baseline.hero}"`);
    // Baseline'in DOGRU YONDE oldugunu dogrula; aksi halde matris anlamsizdir.
    // DIKKAT: metinde "yağış YOK" da geciyor. Kelime aramasi yanlis pozitif
    // uretir; yon SAYISAL degerden okunur.
    const mmSayi = parseFloat(String(baseline.precip).replace(',', '.')) || 0;
    const olasilikSayi = parseInt(String(baseline.prob).replace(/[^\d]/g, ''), 10) || 0;
    const yagisliMi = mmSayi >= 0.5 || olasilikSayi >= 50;
    kontrol(`${baslik}: baseline beklenen yonde olmali (${beklenenYagisli ? 'yagisli' : 'kuru'})`,
      yagisliMi === beklenenYagisli, `hero="${baseline.hero}" semsiye="${String(baseline.semsiye).slice(0,50)}"`);

    /* Duvar saati dilimi: baseline ile karsilastirma arasinda saat siniri
     * gecildiyse uygulama farkli bir saatlik dilim secer ve saate bagli
     * metinler enjeksiyondan BAGIMSIZ olarak degisir. Bu olcum gecersizdir. */
    const SAAT_DILIMI = `Math.floor(Date.now()/3600000)`;
    const dilimBaseline = await s.ev(SAAT_DILIMI);
    const atlananlar = [];

    const panelIcerikleri = new Set();
    for (const [ad, gozlem] of golgeler) {
      const enjekte = await s.ev(`(()=>{try{
        const snap = lastWeatherRenderSnapshot;
        if (!snap || !snap.cache) return 'snapshot yok';
        const g = ${JSON.stringify(gozlem)};
        lastWeatherPos = { ...lastWeatherPos, precipObservation: g };
        snap.cache = { ...snap.cache, precipObservation: g };
        renderWeatherUI(snap.cache, snap.name, snap.locationMeta);
        return 'ok';
      }catch(e){return 'HATA: '+String(e && e.message || e);}})()`);
      await bekle(1200);

      const sonra = await s.ev(KARAR_ALANLARI);
      panelIcerikleri.add(String(await s.ev(GOZLEM_PANELI)).slice(0, 200));

      kontrol(`${ad}: enjeksiyon islemeli`, enjekte === 'ok', `sonuc=${enjekte}`);

      const degisen = Object.keys(baseline).filter(k => baseline[k] !== sonra[k]);
      const dilimSonra = await s.ev(SAAT_DILIMI);
      if (dilimSonra !== dilimBaseline) {
        /* Saat siniri gecildi: baseline ile bu olcum ayni saatlik dilime ait
         * degil. Fark enjeksiyondan gelmis olamaz; karsilastirma gecersizdir.
         * Sessizce PASS SAYILMAZ — ATLANDI olarak adiyla raporlanir. */
        atlananlar.push(`${ad} (saat sinir gecisi ${dilimBaseline} -> ${dilimSonra}; degisen: ${degisen.join(', ') || 'yok'})`);
        console.log(`  ⏭️  ${ad}: ATLANDI — saat siniri gecildi, karsilastirma gecersiz`);
        continue;
      }
      kontrol(`${ad}: uretim KARAR ciktilari DEGISMEMELI`,
        JSON.stringify(sonra) === baselineJson, `degisen: ${degisen.join(', ')}`);
    }

    if (atlananlar.length) {
      console.log(`\n  ATLANAN (saat siniri — sessizce PASS sayilmadi): ${atlananlar.length}`);
      atlananlar.forEach(a => console.log(`    - ${a}`));
    }
    /* Kapsam kaybi korumasi: hepsi atlandiysa tur etkisiz kalmistir. */
    kontrol(`${baslik}: golge kontrollerinin tamami atlanmamali (kapsam kaybi)`,
      atlananlar.length < golgeler.length,
      `atlanan=${atlananlar.length}/${golgeler.length}`);

    console.log(`\n  gozlem panelinde farkli icerik: ${panelIcerikleri.size}`);
    kontrol(`${baslik}: gozlem paneli DEGISMELI (yanlis yesil korumasi)`,
      panelIcerikleri.size >= 2, `farkli icerik=${panelIcerikleri.size}`);

    // === AG KAPISI: CDP Network olaylari, NAVIGASYON BASINDAN itibaren ===
    // Sayfa ici fetch sayaci yetmez; o yalniz yama kurulduktan sonrasini gorur.
    // Sozlesme (Codex):
    //   providerRequests > 0                       (uygulama gercekten sordu)
    //   interceptedAndFulfilled === providerRequests (hepsi fixture'a gitti)
    //   realNetworkEscapes === 0                    (internete cikan yok)
    const cdpSaglayici = s.agIstekleri.filter(u => SAGLAYICI.test(u));
    const sayfaIci = await s.ev(`(()=>{const m=window.__sahteOpenMeteo||{};
      return { yakalanan:(m.istekler||[]).filter(u=>/open-meteo|wttr\.in|eumetsat|weather\.gc\.ca|rainviewer/i.test(u)).length,
               kacan:(m.fixtureDisi||[]).length, kacanOrnek:(m.fixtureDisi||[]).slice(0,3),
               rainviewer:m.rainviewerIstegi||0 };})()`);

    console.log(`  fixture'in karsiladigi saglayici istegi: ${sayfaIci.yakalanan} · CDP'de aga cikan: ${cdpSaglayici.length} · fixture disina kacan: ${sayfaIci.kacan}`);
    // (a) Uygulama GERCEKTEN saglayiciya sormali; aksi halde "kacan yok"
    //     sonucu, uygulamanin hic sormamasindan geliyor olabilir.
    kontrol(`${baslik}: uygulama gercekten saglayiciya sormali`,
      sayfaIci.yakalanan > 0, `fixture ${sayfaIci.yakalanan} istek karsiladi`);
    // (b) EN GUCLU KANIT: CDP seviyesinde AGA CIKAN saglayici istegi SIFIR.
    //     Sayfa ici fetch override'i istegi hic dogurmaz; bu yuzden CDP'de
    //     gorunen her saglayici istegi bir KACAK demektir.
    kontrol(`${baslik}: CDP'de aga cikan saglayici istegi SIFIR olmali`,
      cdpSaglayici.length === 0,
      `${cdpSaglayici.length} istek aga cikti: ${JSON.stringify(cdpSaglayici.slice(0, 3))}`);
    // (c) Fixture'in kendi kacak sayaci da sifir olmali.
    kontrol(`${baslik}: fixture disina saglayici istegi kacmamali`,
      sayfaIci.kacan === 0, `${sayfaIci.kacan} kacti: ${JSON.stringify(sayfaIci.kacanOrnek)}`);
    kontrol(`${baslik}: RainViewer istegi KESIN 0`,
      sayfaIci.rainviewer === 0 && !s.agIstekleri.some(u => /rainviewer/i.test(u)),
      `sayfa=${sayfaIci.rainviewer} cdp=${s.agIstekleri.filter(u=>/rainviewer/i.test(u)).length}`);
  } finally {
    await s.kapat();
  }
}

(async () => {
  // A) KURU uretim + cok guclu WET golge -> HALA KURU (en guclu kanit)
  await turCalistir('kuru', 'A) KURU uretim  +  WET golge', WET_GOLGELER, false);
  // B) YAGISLI uretim + dry/yok golge -> HALA YAGISLI (bastirmama kaniti)
  await turCalistir('yagisli', 'B) YAGISLI uretim  +  DRY/YOK golge', DRY_GOLGELER, true);

  console.log('');
  if (bulgular.length) {
    console.log(`shadow-enjeksiyon: ${bulgular.length} BULGU / ${sayac} kontrol`);
    bulgular.forEach(b => console.log('  - ' + b));
    process.exit(1);
  }
  console.log(`shadow-enjeksiyon: PASS — ${sayac} kontrol, iki yonlu izolasyon kanitlandi.`);
})().catch(err => {
  console.error(err.stack || err);
  process.exit(1);
});
