/*
 * v10.8.23 — YILDIRIM GÖZLEMİ HERO KAPISI (gerçek Chromium, sahte sağlayıcı).
 *
 * NEDEN AYRI BİR TEST:
 *   maintainer 18.09.2026'da LightningMaps'te fırtına koparken uygulamanın
 *   "Lokal Hafif Yağış / Mikro Geçiş" dediğini bildirdi. Uydu gözlem kanalı
 *   eklendikten SONRA bile hero düzelmedi ve ölçümle kök neden bulundu:
 *   `thunderKanitiniCoz` DIRECT_LIGHTNING döndürüyor, hero dalı doğru metni
 *   yazıyor, sonra **Final Safety Gate** (model yağış mutabakatı) onu geri
 *   eziyordu. Kapının kendi yorumu "doğrudan gözlem hâlâ üstündür" diyordu ama
 *   `currentRainSolidEvidence` bir YAĞIŞ gözlemidir; yıldırımı bilmiyordu.
 *
 *   Bu vaka canlı veriyle tekrarlanamaz — fırtına geçer gider. Bu yüzden
 *   sağlayıcı sahtelenir ve ZİNCİRİN TAMAMI gerçek kodla koşturulur.
 *
 * NEGATİF KONTROL ZORUNLU: model-only fırtına kodu bu kapıyı GEÇMEMELİ.
 * Amasra kuralı (28.08.2026) bozulursa test kırmızı yanar.
 *
 * Çalıştırma: node tests/yildirim-hero-kapisi-v10.8.23.cjs
 */
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const bekle = ms => new Promise(r => setTimeout(r, ms));

/* Model yağış mutabakatı olan bir konum seçilir: Final Safety Gate ancak
 * `coreRainConsensus.consensus` true iken devreye girer. Yağmurlu bir kıyı
 * noktası bu koşulu güvenilir biçimde sağlar; sağlamazsa test ATLANDI der,
 * sessizce PASS SAYMAZ (CLAUDE.md §5.7). */
const ADAYLAR = [
  ['Reykjavik', 64.150, -21.940],
  ['Bergen', 60.390, 5.320],
  ['Galway', 53.270, -9.050],
  ['Glasgow', 55.860, -4.250]
];

const bulgular = [];
function ok(k, m) { if (!k) bulgular.push(m); console.log(`  ${k ? '✅' : '❌'} ${m}`); }

const SAHTE = `(sinif) => {
  window.RealityLightning.yildirimGozlemiGetir = async () => ({
    gecerli: true, gozlem: true, sinif,
    tepemde: sinif === 'TEPEMDE',
    duyulabilir: sinif === 'TEPEMDE' || sinif === 'DUYULABILIR',
    gorulebilir: sinif !== 'YOK',
    enYakinKm: sinif === 'TEPEMDE' ? 0 : 35, yogunluk: 254,
    kareZamani: new Date().toISOString(), yasDk: 2,
    kaynak: 'eumetsat-mtg-li-afa', neden: null
  });
}`;

(async () => {
  const s = await surucuBaslat({ hedef: 'yerel' });
  try {
    console.log('surum:', s.surum);
    let secilen = null;
    let veriYok = 0;

    // 1) Model yağış mutabakatı olan bir aday bul.
    for (const [ad, lat, lon] of ADAYLAR) {
      await s.ev(`(async()=>{ await getWeather(${lat},${lon},${JSON.stringify(ad)},{selectionMode:'manual'});
        for(let i=0;i<300 && hasActiveWeatherRequestForCoord(${JSON.stringify(`${lat.toFixed(4)}_${lon.toFixed(4)}`)});i++) await new Promise(r=>setTimeout(r,100));
        return true;})()`);
      await bekle(17000);
      const hero = await s.ev(`(()=>(document.getElementById('conditionText')||{}).textContent)()`);
      console.log(`  aday ${ad}: hero="${hero}"`);
      /* "Veri yok" ile "koşul oluşmadı" AYRI ŞEYLERDİR. Sağlayıcı kotası
       * dolduğunda hero "--" kalır; bunu "model yağış mutabakatı oluşmadı"
       * diye raporlamak, ölçülmemiş bir şey hakkında ölçüm iddiası olurdu. */
      if (String(hero || '').trim() === '--' || !String(hero || '').trim()) { veriYok++; continue; }
      if (/Lokal Hafif Yağış \/ Mikro Geçiş|Yağmur|Sağanak|Çiseleme/i.test(String(hero))) {
        secilen = [ad, lat, lon, hero]; break;
      }
    }
    if (!secilen) {
      console.log(veriYok === ADAYLAR.length
        ? '\nATLANDI: SAĞLAYICI VERİ DÖNDÜRMEDİ (muhtemelen günlük kota) — kapı hiç koşamadı.'
        : `\nATLANDI: hiçbir adayda model yağış mutabakatı oluşmadı (${veriYok} adayda veri de yoktu). Sessizce PASS SAYILMAZ.`);
      await s.kapat();
      process.exit(0);
    }
    const [ad, lat, lon, oncekiHero] = secilen;
    console.log(`\nSeçilen vaka: ${ad} — yıldırım gözlemi YOKKEN hero = "${oncekiHero}"`);

    // 2) POZİTİF: uydu gözlemi TEPEMDE gelirse hero fırtınaya dönmeli.
    await s.ev(`(${SAHTE})('TEPEMDE')`);
    await s.ev(`(async()=>{ await refreshLightningObservationShadow(${lat},${lon},{force:true}); return true;})()`);
    await bekle(2500);
    const sonra = await s.ev(`(()=>({
      hero:(document.getElementById('conditionText')||{}).textContent,
      ikon:(document.getElementById('currentIcon')||{}).innerHTML,
      satir:(document.getElementById('lightningNotice')||{}).textContent
    }))()`);
    console.log(`  gözlem sonrası hero="${sonra.hero}"`);
    ok(/Gök Gürültülü Sağanak|Şimşek \/ Kuru Gök Gürültüsü/.test(String(sonra.hero)),
      `TEPEMDE gözlemi hero'yu fırtınaya çevirmeli (geldi: "${sonra.hero}")`);
    ok(!/Lokal Hafif Yağış \/ Mikro Geçiş/.test(String(sonra.hero)),
      'Final Safety Gate doğrudan yıldırım gözlemini EZMEMELİ');
    ok(/lightning/.test(String(sonra.ikon)), `hero ikonu şimşek olmalı (geldi: "${sonra.ikon}")`);
    ok(/Şimşek gözlendi/.test(String(sonra.satir)) && !/bildirildi/.test(String(sonra.satir)),
      `uydu gözlemi kesinlikle "Şimşek gözlendi" başlığı taşımalı (geldi: "${sonra.satir}")`);

    // 2b) KAYNAK AYRIMI: wttr/istasyon yedeği "Şimşek gözlendi" DEĞİL, "Gök gürültüsü bildirildi" üretmeli
    await s.ev(`(()=>{
      renderLightningNotice({
        available: true, valid: true, sinif: 'TEPEMDE', tepemde: true,
        kaynak: 'dis-kaynak-wttr', enYakinKm: 0
      });
    })()`);
    const istasyonSatir = await s.ev(`(()=>(document.getElementById('lightningNotice')||{}).textContent)()`);
    ok(/Gök gürültüsü bildirildi/.test(String(istasyonSatir)) && !/Şimşek gözlendi/.test(String(istasyonSatir)),
      `istasyon/wttr yedeği kesinlikle "Gök gürültüsü bildirildi" üretmeli (geldi: "${istasyonSatir}")`);

    // 3) NEGATİF: 35 km'deki gözlem hero'yu yer gerçeğine YÜKSELTMEMELİ.
    /* DIKKAT: ilk gelis on plandan (getWeather akisi), TEKRARLAR ise periyodik
     * tazeleyiciden gelir ve `background: true` tasir. Fark onemlidir: on plan
     * gec-hero revizyon butcesi SETTLEMENT_MAX_LATE_HERO_REVISIONS=1 iken
     * tukenir; arka plan yolu her donguye kendi defterini acar. Testin bu ayrimi
     * taklit etmemesi, uretimde olmayan bir "hero takildi" bulgusu uretirdi. */
    await s.ev(`(${SAHTE})('GORULEBILIR')`);
    await s.ev(`(async()=>{ await refreshLightningObservationShadow(${lat},${lon},{force:true,background:true}); return true;})()`);
    await bekle(2500);
    const uzak = await s.ev(`(()=>({
      hero:(document.getElementById('conditionText')||{}).textContent,
      satir:(document.getElementById('lightningNotice')||{}).textContent
    }))()`);
    console.log(`  35 km gözlem sonrası hero="${uzak.hero}"`);
    ok(!/Gök Gürültülü Sağanak|Şimşek \/ Kuru Gök Gürültüsü/.test(String(uzak.hero)),
      `25-60 km gözlemi hero yer gerçeğine yükseltilmemeli (geldi: "${uzak.hero}")`);
    ok(/Şimşek gözlendi/.test(String(uzak.satir)) && /ufukta/.test(String(uzak.satir)) && !/bildirildi/.test(String(uzak.satir)),
      `uzak uydu gözlemi "Şimşek gözlendi — ufukta..." olarak görünmeli (geldi: "${uzak.satir}")`);

    // 4) NEGATİF: gözlem kalkınca hero eski haline dönmeli (takılıp kalmamalı).
    await s.ev(`(()=>{ window.RealityLightning.yildirimGozlemiGetir = async () => ({
      gecerli: true, gozlem: true, sinif:'YOK', tepemde:false, duyulabilir:false,
      gorulebilir:false, enYakinKm:null, yogunluk:0,
      kareZamani:new Date().toISOString(), yasDk:2, kaynak:'eumetsat-mtg-li-afa', neden:null }); })()`);
    await s.ev(`(async()=>{ await refreshLightningObservationShadow(${lat},${lon},{force:true,background:true}); return true;})()`);
    await bekle(2500);
    const geri = await s.ev(`(()=>({
      hero:(document.getElementById('conditionText')||{}).textContent,
      gizli:(document.getElementById('lightningNotice')||{}).classList.contains('hidden')
    }))()`);
    console.log(`  gözlem kalkınca hero="${geri.hero}"`);
    ok(!/Şimşek \/ Kuru Gök Gürültüsü/.test(String(geri.hero)),
      `gözlem kalkınca fırtına hero'su takılıp kalmamalı (geldi: "${geri.hero}")`);
    ok(geri.gizli === true, 'gözlem yokken yıldırım satırı gizlenmeli');
    // 5) SİS SATIRI — DOM bağı ve i18n.
    /* Eylül öğleden sonrasında 20 konumun hiçbirinde sis yoktu; sis yolu canlı
     * veriyle doğrulanamaz. Bu yüzden çizici doğrudan çağrılır: DOM bağı ve
     * çeviri zinciri gerçek kodla koşar. */
    console.log('\n--- sis satırı ---');
    const sisVaka = await s.ev(`(()=>{
      renderFogNotice({ gecerli:true, sinif:'YOGUN_SIS', sis:true, gorusMetre:150, dayanak:'model', guven:'orta', sebep:'yogusma' });
      const e=document.getElementById('fogNotice');
      const tr=e.textContent; const gizliTr=e.classList.contains('hidden');
      renderFogNotice({ gecerli:true, sinif:'YOK', sis:false, gorusMetre:38640, dayanak:'model' });
      const gizliTemiz=e.classList.contains('hidden');
      renderFogNotice({ gecerli:true, sinif:'SIS', sis:true, gorusMetre:null, dayanak:'turetilmis', guven:'dusuk' });
      const turetilmisTr=e.textContent;
      return { tr, gizliTr, gizliTemiz, turetilmisTr };
    })()`);
    console.log(`  TR sis="${sisVaka.tr}"`);
    console.log(`  TR türetilmiş="${sisVaka.turetilmisTr}"`);
    ok(sisVaka.gizliTr === false, 'yoğun sis satırı görünmeli');
    ok(/Yoğun sis/.test(sisVaka.tr) && /150 m/.test(sisVaka.tr),
      `TR sis metni sınıf ve görüş taşımalı (geldi: "${sisVaka.tr}")`);
    ok(sisVaka.gizliTemiz === true, 'sis yokken satır gizlenmeli');
    ok(/model tahmini/.test(sisVaka.turetilmisTr),
      `türetilmiş değer ASLA ölçüm gibi sunulmamalı, etiket taşımalı (geldi: "${sisVaka.turetilmisTr}")`);
    /* v10.8.14 dersi: Number(null) SIFIR döner ve isFinite(0) TRUE'dur. İlk
     * turda bu tuzağa düşüldü ve türetilmiş sis "görüş 0 m" diye çiziliyordu —
     * ölçülmemiş bir değer sıfır metre görüş gibi sunuluyordu. */
    ok(!/0 m/.test(sisVaka.turetilmisTr),
      `ölçüm yokken uydurma görüş yazılmamalı (geldi: "${sisVaka.turetilmisTr}")`);

    // 6) ÇOK DİLLİ TUR — CLAUDE.md §5.7: TR'de test etmek YETERLİ DEĞİLDİR.
    console.log('\n--- EN / DE turu ---');
    const TR_HARF = /[çğışÇĞİŞ]|gözlendi|görülebilir|duyulabilir|tahmini|görüş|Yoğun|Şimşek/;
    for (const dil of ['en', 'de']) {
      const cikti = await s.ev(`(async()=>{
        applyLanguage(${JSON.stringify(dil)}, { persist:false, rerender:false });
        renderLightningNotice({ available:true, valid:true, sinif:'TEPEMDE', tepemde:true, duyulabilir:true, gorulebilir:true, enYakinKm:3 });
        const y1=document.getElementById('lightningNotice').textContent;
        renderLightningNotice({ available:true, valid:false, sinif:'GORULEBILIR', tepemde:false, duyulabilir:false, gorulebilir:true, enYakinKm:40 });
        const y2=document.getElementById('lightningNotice').textContent;
        renderFogNotice({ gecerli:true, sinif:'YOGUN_SIS', sis:true, gorusMetre:150, dayanak:'model' });
        const s1=document.getElementById('fogNotice').textContent;
        renderFogNotice({ gecerli:true, sinif:'SIS', sis:true, gorusMetre:null, dayanak:'turetilmis' });
        const s2=document.getElementById('fogNotice').textContent;
        return { y1, y2, s1, s2 };
      })()`);
      for (const [alan, metin] of Object.entries(cikti)) {
        console.log(`  ${dil}.${alan} = "${metin}"`);
        ok(!TR_HARF.test(String(metin)),
          `${dil} arayüzünde Türkçe sızıntı olmamalı (${alan}: "${metin}")`);
        ok(String(metin).trim().length > 4, `${dil}.${alan} boş kalmamalı`);
      }
    }
    await s.ev(`applyLanguage('tr', { persist:false, rerender:false })`);
  } finally {
    await s.kapat();
  }

  console.log('\n=== SONUC ===');
  if (bulgular.length) {
    console.error(`YILDIRIM HERO KAPISI: FAIL (${bulgular.length} bulgu)`);
    process.exit(1);
  }
  console.log('YILDIRIM HERO KAPISI: PASS');
})().catch(e => { console.error('COKME:', e && e.stack || e); process.exit(1); });
