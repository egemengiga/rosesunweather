/*
 * CROSS-LAYER GÖZLEM TUTARLILIK KAPISI — v10.7.71
 *
 * NEDEN VAR (ölçülmüş saha vakası, Dortmund 31.08.2026):
 * DWD RADOLAN motora (`reality-precip.js`) A seviyesi kaynak olarak eklendi,
 * fakat `index.html` içindeki sunum kayıtlarına eklenmedi. Sonuç, AYNI render
 * cycle içinde üç katmanın üç farklı gerçek anlatmasıydı:
 *
 *   hero            : "📡 Radar: 1.4 mm/sa · DWD RADOLAN"
 *   Reality Layer   : "Yağış kaynağı bulunamadı"
 *   harita          : "Haritada doğrudan gözlem yok"
 *
 * Bu meteorolojik bir hata DEĞİLDİR; source propagation / UI sözleşmesi
 * hatasıdır. Deterministik kapıların hepsi yeşilken sahada görünür.
 *
 * BU KAPI İKİ ŞEY YAPAR:
 *   1) PARİTE: motorun SAGLAYICILAR matrisindeki her kaynak, sunum
 *      kayıtlarının HEPSİNDE karşılık bulmak zorundadır. Yeni kaynak eklenip
 *      sunum unutulursa kapı düşer — hata bir daha sahaya çıkamaz.
 *   2) SEMANTİK: fixture'larla üretilen gözlem, bütün katmanlarda aynı
 *      source/state semantiğiyle temsil ediliyor mu?
 *
 * Kontroller KELİME REGEX'İ ile değil, normalize edilmiş durum üzerinden
 * yapılır; "hero'da yağış kelimesi geçiyor mu" tarzı kırılgan testler bu
 * projede daha önce yanlış negatif üretti.
 */
const { startBrowser, startServer } = require('./live-20-locations-comprehensive.cjs');

const wait = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0;
const bulgular = [];
function kontrol(ad, kosul, ayrinti = '') {
  if (kosul) { gecen += 1; return; }
  bulgular.push(`${ad}${ayrinti ? ` | ${ayrinti}` : ''}`);
}

const uzamsal = (islak, ornek, merkezIslak) => ({
  ornekSayisi: ornek, merkezGecerli: true, merkezIslak,
  islakNoktaSayisi: islak, cevreIslakOrani: islak / ornek, komsulukKm: 25
});

// Fixture'lar gerçek hava koşulundan BAĞIMSIZDIR; sayfa yalnız çalışma
// ortamını sağlar, değerler belleğe sabitlenir.
const FIXTURELAR = [
  { ad: 'DWD WET (A/radar)', beklenen: { gercek: true, hero: 'gorunur', nearby: false },
    v: { kaynak:'dwd', tur:'radar', durum:'WET', mmSaat:1.4, kalite:null, yasDakika:3,
         kapsam:'in_coverage', dogrudanTeyit:{durum:'DIRECT_WET',kaynaklar:['dwd']},
         uzamsal: uzamsal(6, 9, true) } },
  { ad: 'H40B WET (B/uydu)', beklenen: { gercek: true, hero: 'gorunur', nearby: false },
    v: { kaynak:'h40b', tur:'satellite', durum:'WET', mmSaat:5.7, kalite:42, yasDakika:2,
         kapsam:'in_coverage', dogrudanTeyit:{durum:'NO_DIRECT_COVERAGE',kaynaklar:[]},
         uzamsal: uzamsal(5, 9, true) } },
  { ad: 'H40B NEARBY_WET', beklenen: { gercek: true, hero: 'gorunur', nearby: true },
    v: { kaynak:'h40b', tur:'satellite', durum:'NEARBY_WET', mmSaat:0, kalite:43, yasDakika:2,
         kapsam:'in_coverage', dogrudanTeyit:{durum:'DIRECT_NEARBY_WET',kaynaklar:[]},
         uzamsal: uzamsal(1, 9, false) } },
  { ad: 'MRMS WET (A/radar)', beklenen: { gercek: true, hero: 'gorunur', nearby: false },
    v: { kaynak:'mrms', tur:'radar', durum:'WET', mmSaat:3.2, kalite:null, yasDakika:5,
         kapsam:'in_coverage', dogrudanTeyit:{durum:'DIRECT_WET',kaynaklar:['mrms']},
         uzamsal: uzamsal(7, 9, true) } },
  { ad: 'AMeDAS WET (A/yer)', beklenen: { gercek: true, hero: 'gorunur', nearby: false },
    v: { kaynak:'amedas', tur:'ground', durum:'WET', mmSaat:2.4, kalite:null, yasDakika:8,
         kapsam:'in_coverage', dogrudanTeyit:{durum:'DIRECT_WET',kaynaklar:['amedas']},
         uzamsal: uzamsal(1, 1, true) } },
  { ad: 'Kapsama yok (model yedeği)', beklenen: { gercek: false, hero: 'gizli', nearby: false },
    v: { kaynak:'best_match', tur:'model', durum:'DRY', mmSaat:0, modelYedegi:true,
         kararEtkisi:0, yasDakika:1 } }
];

async function main() {
  const server = await startServer('/srv/rosesun-weather');
  const t = await startBrowser(`http://127.0.0.1:${server.address().port}/`);
  try {
    await wait(1500);
    await t.ensureReady();
    await t.evalp("localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'");

    /* ÖLÇÜM İZOLASYONU — sayfanın KENDİ gözlem boru hattı fixture'ları ezer.
     * refreshPrecipObservationShadow() asenkron biter ve bittiğinde
     * renderPrecipObservationPanel'i GERÇEK gözlemle yeniden çağırır. İlk
     * ölçümde bu yarış "H40B hero rozeti gizli" gibi sahte bir bulgu üretti;
     * fonksiyon doğrudan çağrıldığında doğru çalışıyordu. Fixture turu boyunca
     * canlı boru hattı susturulur. (Bu testin ölçtüğü şey sunum katmanlarının
     * tutarlılığıdır; canlı veri yolu ayrı kapıların işidir.) */
    await t.evalp(`(() => {
      window.__ghGercekRefresh = refreshPrecipObservationShadow;
      refreshPrecipObservationShadow = async () => null;
      return 'susturuldu';
    })()`);

    /* --- 1) PARİTE: motor kaynakları <-> sunum kayıtları --- */
    /* v10.8.09 — PARİTE SÖZLEŞMESİ GÜNCELLENDİ (gevşetilmedi, ikiye ayrıldı).
     *
     * v10.8.02/v10.8.03'te harita katmanı karar yetkisinden AYRILDI: JMA
     * nowcast yalnız görsel katman olarak eklendi ve karar motoruna (motorun
     * SAGLAYICILAR matrisi) bilerek bağlanmadı. Eski kapı "harita tanımı ==
     * motor kaynağı" 1:1 eşleşmesi aradığı için bu kasıtlı ayrımı hata
     * sanıyordu.
     *
     * Kapının ASIL amacı (Dortmund vakası) korunur ve KESKİNLEŞİR: hero/kart
     * katmanı motorda olmayan bir kaynağı KARAR KAYNAĞI gibi gösteremez.
     * Yeni sözleşme: motorda olmayan bir harita katmanı sunum ETİKETLERİNDE
     * yer alamaz ve kaynak etiketi üretemez — yani yalnız görsel kalır. */
    const parite = await t.evalp(`(() => {
      const motor = Object.keys(window.RealityPrecip.SAGLAYICILAR);
      const etiket = Object.keys(PRECIP_KAYNAK_ETIKETLERI);
      const overlay = Object.keys(PRECIP_OVERLAY_TANIMLARI);
      const overlayFazla = overlay.filter(k => !motor.includes(k));
      return {
        motor,
        etiketEksik: motor.filter(k => !etiket.includes(k)),
        overlayEksik: motor.filter(k => !overlay.includes(k)),
        etiketFazla: etiket.filter(k => k !== 'best_match' && !motor.includes(k)),
        overlayFazla,
        // Görsel-yalnız katman karar kaynağı gibi sunulabiliyor mu?
        gorselSizinti: overlayFazla.filter(k =>
          etiket.includes(k) ||
          precipObservationSourceLabel({ kaynak: k }) !== 'Yağış kaynağı bulunamadı')
      };
    })()`);
    kontrol('PARİTE: motorda >=6 kaynak var', parite.motor.length >= 6, parite.motor.join(','));
    kontrol('PARİTE: her motor kaynağının sunum ETİKETİ var',
      parite.etiketEksik.length === 0, 'eksik: ' + parite.etiketEksik.join(','));
    kontrol('PARİTE: her motor kaynağının HARİTA tanımı var',
      parite.overlayEksik.length === 0, 'eksik: ' + parite.overlayEksik.join(','));
    kontrol('PARİTE: sunum ETİKETLERİNDE motorda olmayan hayalet kaynak yok',
      parite.etiketFazla.length === 0, 'etiket: ' + parite.etiketFazla.join(','));
    kontrol('PARİTE: görsel-yalnız harita katmanı KARAR KAYNAĞI gibi sunulamaz',
      parite.gorselSizinti.length === 0, 'sızıntı: ' + parite.gorselSizinti.join(','));

    /* --- 2) DWD kapsama dışında opak karo çizmesin --- */
    const dwdSinir = await t.evalp(`JSON.stringify(PRECIP_OVERLAY_TANIMLARI.dwd?.sinir || null)`);
    kontrol('DWD kaplamasının kapsama SINIRI tanımlı (kapsama dışı opak karo koruması)',
      dwdSinir && dwdSinir !== 'null', String(dwdSinir));

    /* --- 3) Fixture bazlı cross-layer semantik --- */
    for (const f of FIXTURELAR) {
      const r = await t.evalp(`(async () => {
        const v = ${JSON.stringify(f.v)};
        const bosluk = new RegExp('\\\\s+', 'g');
        const oku = id => (document.getElementById(id)?.textContent || '').replace(bosluk, ' ').trim();
        // SENKRON oku: render ile okuma arasına await koyma, yoksa araya
        // sayfanın kendi zamanlayıcıları girip fixture'ı ezebilir.
        renderPrecipObservationPanel(v, 51.5136, 7.4653);
        const heroEl = document.getElementById('heroObservationNote');
        const tanim = precipOverlayTanimi(v);
        const rozet = document.getElementById('precipMapBadge');
        const not = document.getElementById('precipMapNote');
        precipMapUpdateBadge(rozet, not, tanim, v);
        const ozet = x => x ? { var: true, gorselOnly: !!x.gorselOnly } : { var: false };
        return {
          etiket: precipObservationSourceLabel(v),
          overlayVar: !!tanim,
          // v10.8.09: koordinatlı varyantlar — görsel katman sözleşmesi
          overlayKoordinatsiz: ozet(precipOverlayTanimi(v)),
          overlayKapsamIci: ozet(precipOverlayTanimi(v, 51.5136, 7.4653)),
          overlayKapsamDisi: ozet(precipOverlayTanimi(v, -40.0, -120.0)),
          heroGizli: heroEl ? heroEl.classList.contains('hidden') : null,
          heroKaynak: heroEl?.getAttribute('data-kaynak') || null,
          heroMetin: (heroEl?.textContent || '').replace(bosluk, ' ').trim(),
          kart: oku('precipObservationContent'),
          haritaRozeti: oku('precipMapBadge')
        };
      })()`);

      const yokEtiketi = 'Yağış kaynağı bulunamadı';
      const haritaYok = 'Haritada doğrudan gözlem yok';

      if (f.beklenen.gercek) {
        // (a) Sunum etiketi kaynağı tanımalı
        kontrol(`${f.ad}: kaynak etiketi "bulunamadı" DEĞİL`,
          !r.etiket.includes(yokEtiketi), r.etiket);
        // (b) Kart aynı etiketi göstermeli — hero ile aynı gerçek
        kontrol(`${f.ad}: Reality Layer kartı kaynağı gösteriyor`,
          !r.kart.includes(yokEtiketi), r.kart.slice(0, 90));
        // (c) Hero rozeti görünür ve AYNI kaynağı işaret ediyor
        kontrol(`${f.ad}: hero rozeti görünür`, r.heroGizli === false, `gizli=${r.heroGizli}`);
        kontrol(`${f.ad}: hero rozeti kaynağı motorla aynı`,
          r.heroKaynak === f.v.kaynak, `hero=${r.heroKaynak} motor=${f.v.kaynak}`);
        // (d) Harita "gözlem yok" DEMEMELİ — gözlem var
        kontrol(`${f.ad}: harita rozeti "gözlem yok" demiyor`,
          !r.haritaRozeti.includes(haritaYok), r.haritaRozeti.slice(0, 90));
      } else {
        /* Model yedeği bir gözlem DEĞİLDİR. v10.8.02'den beri harita katmanı
         * karar yetkisinden ayrıdır: kapsam içindeyse "yalnız görsel" çizilir,
         * fakat hero yine susar ve katman karar kanıtı sayılmaz. */
        kontrol(`${f.ad}: hero rozeti GİZLİ (model yedeği gözlem değildir)`,
          r.heroGizli === true, `gizli=${r.heroGizli}`);
        kontrol(`${f.ad}: kapsam içi kaplama YALNIZ GÖRSEL işaretli`,
          r.overlayKapsamIci.var === true && r.overlayKapsamIci.gorselOnly === true,
          JSON.stringify(r.overlayKapsamIci));
        kontrol(`${f.ad}: kapsam DIŞINDA kaplama YOK`,
          r.overlayKapsamDisi.var === false, JSON.stringify(r.overlayKapsamDisi));
        /* v10.8.09 REGRESYON KİLİDİ — ölçülmüş hata:
         * `Number(null) === 0` ve `Number.isFinite(0) === true` olduğu için
         * koordinatsız çağrı sessizce (0, 0) Gine Körfezi sanılıyor, orası
         * H40B kapsamında olduğundan KONUMSUZ isteğe uydu katmanı dönüyordu. */
        kontrol(`${f.ad}: KOORDİNATSIZ çağrıda kaplama YOK (0,0 yanılsaması)`,
          r.overlayKoordinatsiz.var === false, JSON.stringify(r.overlayKoordinatsiz));
      }

      // (e) NEARBY_WET sözleşmesi: yakınlık gösterilebilir, KONUMDA yağış iddiası YASAK.
      if (f.beklenen.nearby) {
        kontrol(`${f.ad}: hero yakınlık semantiği taşıyor`,
          /Yakın çevrede|nearby|Umgebung/i.test(r.heroMetin), r.heroMetin.slice(0, 90));
        kontrol(`${f.ad}: hero KONUMDA yağış/şiddet iddiası yapmıyor`,
          !/mm\/sa/.test(r.heroMetin), r.heroMetin.slice(0, 90));
      }
    }
  } finally {
    await t.close();
    await new Promise(r => server.close(r));
  }

  if (bulgular.length) {
    console.error(`\nCROSS-LAYER TUTARLILIK: ${gecen} geçen / ${bulgular.length} BULGU\n`);
    bulgular.forEach(b => console.error('  ✗ ' + b));
    process.exit(1);
  }
  console.log(`v10.7.71 cross-layer gözlem tutarlılığı: PASS (${gecen} kontrol, 0 bulgu)`);
}

main().catch(e => { console.error(e); process.exit(1); });
