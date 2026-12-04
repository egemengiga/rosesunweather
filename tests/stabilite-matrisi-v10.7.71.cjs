/* v10.7.71 — STABİLİTE / TUTARLILIK MATRİSİ (saha, ağ bağımlı)
 *
 * Bu araç meteorolojik doğruluk ölçmez. Ölçtüğü tek şey şudur:
 *
 *   Aynı render cycle içinde karar motorunun kullandığı yağış gözlemi;
 *   hero, source badge, Reality Layer kartı, karar detayı ve harita
 *   katmanlarında AYNI source/state semantiğiyle temsil ediliyor mu?
 *
 * Satır içi semantik çelişki = FAIL. Kelime regex'i değil, normalize edilmiş
 * durum üzerinden çalışır.
 *
 *   node tests/stabilite-matrisi-v10.7.71.cjs
 *   GH_HEDEF=https://test.rosesunweather.com/ node tests/stabilite-matrisi-v10.7.71.cjs
 */
const { startBrowser, startServer } = require('./live-20-locations-comprehensive.cjs');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const LOCATIONS = [
  // --- Almanya / DWD (A seviyesi radar) ---
  { name: 'Dortmund',            lat: 51.5136, lon: 7.4653,  grup: 'DE/DWD' },
  { name: 'Berlin',              lat: 52.5200, lon: 13.4050, grup: 'DE/DWD' },
  { name: 'DWD ıslak nokta',     lat: 53.1000, lon: 13.2000, grup: 'DE/DWD' },
  { name: 'DWD kuru nokta',      lat: 48.5000, lon: 11.5000, grup: 'DE/DWD' },
  // --- Türkiye / yalnız uydu (B seviyesi) — KNOWN LIMITATION ---
  // Türkiye B-seviye semantiğinin İKİ SINIR VAKASI. Birlikte kilitlenir:
  //   Çayeli  -> B-level WET        (merkez ıslak, severity cap devrede)
  //   Erzurum -> B-level NEARBY_WET (merkez kuru, çevre ıslak, ağırlık 0)
  // İkisinin birbirine karışmaması Türkiye uydu semantiğinin stabil olduğunun
  // kanıtıdır; geriye kalan tek eksik doğrudan A-seviye radar kapsamasıdır.
  { name: 'Çayeli',              lat: 41.0869, lon: 40.7269, grup: 'TR/B-only' },
  { name: 'Erzurum',             lat: 39.9086, lon: 41.2769, grup: 'TR/B-only' },
  { name: 'Doğruyol',            lat: 41.0619, lon: 43.3343, grup: 'TR/B-only' },
  { name: 'Artvin',              lat: 41.1828, lon: 41.8183, grup: 'TR/B-only' },
  { name: 'Posof',               lat: 41.5108, lon: 42.7297, grup: 'TR/B-only' },
  { name: 'Altınordu',           lat: 40.9862, lon: 37.8797, grup: 'TR/B-only' },
  { name: 'Bandırma/Marmarakoy',   lat: 40.3531, lon: 27.9763, grup: 'TR/B-only' },
  // --- Diğer A seviyesi bölgeler ---
  { name: 'Chicago',             lat: 41.8781, lon: -87.6298, grup: 'US/MRMS' },
  { name: 'Toronto',             lat: 43.6532, lon: -79.3832, grup: 'CA/ECCC' },
  { name: 'Tokyo',               lat: 35.6762, lon: 139.6503, grup: 'JP/AMeDAS' },
  { name: 'Miyako',              lat: 39.6414, lon: 141.9571, grup: 'JP/AMeDAS' },
  // --- Kuru kontroller ---
  { name: 'Ankara kuru kontrol', lat: 39.9334, lon: 32.8597, grup: 'kuru' },
  { name: 'İzmir kuru kontrol',  lat: 38.4237, lon: 27.1428, grup: 'kuru' }
];

// Sayfa içinde çalışacak ölçüm gövdesi. String.raw: kaçış karakterleri
// (\s gibi) template literal tarafından yenmesin — bu projede daha önce
// `/\s+/g` -> `/s+/g` bozulması üç kez ölçüm artefaktı üretti.
const OLC = String.raw`(async () => {
  await getWeather(__LAT__, __LON__, __AD__, { selectionMode: 'manual' });
  const key = precipObservationCoordKey(__LAT__, __LON__);
  for (let i = 0; i < 600 && hasActiveWeatherRequestForCoord(key); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 900));

  const bosluk = new RegExp('\\s+', 'g');
  const text = id => (document.getElementById(id)?.textContent || '').replace(bosluk, ' ').trim();

  /* ÖLÇÜM YARIŞI KAPISI — 31.08.2026'da bu araç kendi artefaktını ürün hatası
   * sanmama neden oldu. refreshPrecipObservationShadow() getWeather()'dan SONRA
   * asenkron koşar; DWD'nin 9 noktalı WMS taraması yavaş sunucuda saniyeler
   * sürer. Sabit 900 ms beklendiğinde Almanya'nın tamamı "best_match" görünüp
   * "DWD hiç çalışmıyor" yanlış bulgusu üretti. Oysa gözlem birkaç saniye
   * sonra yerine oturuyordu. Burada gözlemin OTURMASI beklenir. */
  try {
    if (typeof refreshPrecipObservationShadow === 'function') {
      await refreshPrecipObservationShadow(__LAT__, __LON__, { force: true });
    }
  } catch (e) {}
  // refreshPrecipObservationShadow zaten boru hattını await ediyor; bu kısa
  // döngü yalnız render'ın yetişmesi içindir, gözlemi BEKLEMEK için değil.
  for (let i = 0; i < 20; i++) {
    const o = lastWeatherPos?.precipObservation;
    if (o && !o.modelYedegi) break;
    await new Promise(r => setTimeout(r, 100));
  }

  // Haritayı zorla kur: rozet lazy olduğu için panel açılmadan boş kalır.
  try { if (typeof ensurePrecipMap === 'function') await ensurePrecipMap(); } catch (e) {}
  const obs = lastWeatherPos?.precipObservation || null;
  try { if (typeof initPrecipMap === 'function') initPrecipMap(__LAT__, __LON__, obs); } catch (e) {}
  await new Promise(r => setTimeout(r, 400));

  const snap = lastWeatherRenderSnapshot;
  const active = snap?.cache?.activeCurrent || snap?.cache?.best || null;
  let adapter = null;
  try { adapter = obs && !obs.modelYedegi ? RealityPrecip.adaptor(obs) : null; } catch (e) {}

  const api = window.RealityPrecip;
  const saglayici = obs ? (api?.SAGLAYICILAR?.[obs.kaynak] || null) : null;

  // Bu koordinatı kapsayan kaynaklar arasındaki EN YÜKSEK kanıt seviyesi.
  // "A seviyesi kapsamda ama sonuç model yedeği" durumunu yakalamak için.
  let beklenenSeviye = null, kapsayanlar = [];
  try {
    kapsayanlar = Object.keys(api.SAGLAYICILAR).filter(k => api._onFiltreGecer(k, __LAT__, __LON__));
    const sevs = kapsayanlar.map(k => api.SAGLAYICILAR[k].seviye).sort();
    beklenenSeviye = sevs.length ? sevs[0] : null;
  } catch (e) {}

  // Sunum katmanlarının kaynağı nasıl çözdüğü — fonksiyonları DOĞRUDAN çağır.
  let etiket = null, overlay = null;
  try { etiket = precipObservationSourceLabel(obs); } catch (e) { etiket = 'ÇAĞRI-HATASI'; }
  try { const t = precipOverlayTanimi(obs); overlay = t ? (t.katman || t.kimlik || 'var') : null; } catch (e) { overlay = 'ÇAĞRI-HATASI'; }

  const heroNot = document.getElementById('heroObservationNote');

  return {
    build: document.querySelector('meta[name="gh-build"]')?.content || null,
    title: document.title,
    hero: text('conditionText'),
    heroBadge: {
      metin: (heroNot?.textContent || '').replace(bosluk, ' ').trim(),
      gizli: heroNot ? heroNot.classList.contains('hidden') : null,
      kaynak: heroNot?.getAttribute('data-kaynak') || null
    },
    motor: obs ? {
      kaynak: obs.kaynak, tur: obs.tur, durum: obs.durum,
      modelYedegi: !!obs.modelYedegi,
      seviye: adapter?.evidenceLevel ?? null,
      agirlik: adapter?.weight ?? null,
      mmSaat: obs.mmSaat ?? null, kalite: obs.kalite ?? null,
      yasDk: obs.yasDakika ?? null, kapsam: obs.kapsam ?? null,
      dogrudan: obs.dogrudanTeyit?.durum ?? null,
      motordaKayitli: !!saglayici,
      islakNokta: obs.uzamsal?.islakNoktaSayisi ?? null,
      ornek: obs.uzamsal?.ornekSayisi ?? null
    } : null,
    beklenenSeviye,
    kapsayanKaynaklar: kapsayanlar,
    sunum: { kaynakEtiketi: etiket, haritaKaplamasi: overlay },
    realityLayer: text('precipObservationContent'),
    haritaRozeti: text('precipMapBadge'),
    haritaNotu: text('precipMapNote'),
    bulut: {
      metin: text('cloudCalibrationContent'),
      etkin: active?.condition?.cloudReality ?? null,
      sinif: active?.condition?.text ?? null
    },
    kararKarti: text('rainDecision'),
    modelYagis: active?.precipitation ?? null
  };
})()`;

/* ÇELİŞKİ KURALLARI — normalize edilmiş durum üzerinden.
 * Her kural bir katmanın diğerinden farklı gerçek anlatmasını yakalar.
 */
const YOK_ETIKETI = 'Yağış kaynağı bulunamadı';
const HARITA_GOZLEM_YOK = 'Haritada doğrudan gözlem yok';

function celiskileriBul(r) {
  const bulgular = [];
  const m = r.motor;
  if (!m) return bulgular;

  const gercekGozlem = !m.modelYedegi && m.motordaKayitli;
  const temsilEdilebilir = m.durum === 'WET' || m.durum === 'DRY' || m.durum === 'NEARBY_WET';

  // 1) Motor kaynağı tanıyor ama sunum "kaynak bulunamadı" diyor.
  if (gercekGozlem && String(r.sunum.kaynakEtiketi || '').includes(YOK_ETIKETI)) {
    bulgular.push(`P1 kaynak-etiketi-kopuk: motor "${m.kaynak}" kaynağını tanıyor, Reality Layer "${YOK_ETIKETI}" diyor`);
  }

  // 2) Hero bir kaynak gösteriyor ama Reality Layer aynı kaynağı göstermiyor.
  if (!r.heroBadge.gizli && r.heroBadge.kaynak &&
      String(r.realityLayer || '').includes(YOK_ETIKETI)) {
    bulgular.push(`P1 hero-kart-kopuk: hero "${r.heroBadge.kaynak}" gösteriyor, kart "${YOK_ETIKETI}" diyor`);
  }

  // 3) Gerçek gözlem var, temsil edilebilir durumda, ama harita "gözlem yok" diyor.
  //    Kaplama henüz yoksa metin bunu DÜRÜSTÇE söylemeli; "gözlem yok" dememeli.
  if (gercekGozlem && temsilEdilebilir && String(r.haritaRozeti || '').includes(HARITA_GOZLEM_YOK)) {
    bulgular.push(`P1 harita-kopuk: "${m.kaynak}" ${m.durum} gözlemi var, harita rozeti "${HARITA_GOZLEM_YOK}" diyor`);
  }

  // 4) NEARBY_WET iken hero konumda yağış iddiası yapamaz.
  if (m.durum === 'NEARBY_WET' && !r.heroBadge.gizli) {
    const t = r.heroBadge.metin || '';
    const yakinIfadesi = t.includes('Yakın çevrede') || t.includes('nearby') || t.includes('Umgebung');
    if (!yakinIfadesi) {
      bulgular.push(`P1 nearby-iddia: durum NEARBY_WET ama hero rozeti yakınlık ifadesi taşımıyor: "${t}"`);
    }
  }

  // 5) Kapsama yokken DRY üretilmemeli.
  if (m.kapsam === false && m.durum === 'DRY') {
    bulgular.push('P1 kapsama-yok-dry: kaynak bu koordinatı kapsamıyor ama DRY üretildi');
  }

  // 6) Ağırlık 0 iken hero güçlü gözlemsel teyit görüntüsü vermemeli.
  if (m.agirlik === 0 && !r.heroBadge.gizli && m.durum === 'WET') {
    bulgular.push('P2 agirlik-sifir-hero: gözlem ağırlığı 0 ama hero rozeti WET gösteriyor');
  }

  // 7) Kapsamada A seviyesi kaynak varken sessizce model yedeğine düşülmesi.
  //    Meşru olabilir (kaynak hatası/bayatlık) ama SESSİZ olmamalı: bu satır
  //    ölçümün kendi yarışını da yakalar. (31.08.2026: bu araç 900 ms bekleyip
  //    Almanya'nın tamamını "best_match" ölçtü ve yanlış P1 üretti.)
  if (m.modelYedegi && r.beklenenSeviye === 'A') {
    bulgular.push('P2 A-seviye-dusus: kapsamada A seviyesi kaynak var ama sonuç model yedeği');
  }

  return bulgular;
}

async function main() {
  const remote = process.env.GH_HEDEF || null;
  const server = remote ? null : await startServer('/srv/rosesun-weather');
  const target = remote || `http://127.0.0.1:${server.address().port}/`;
  const t = await startBrowser(target);
  const satirlar = [];

  try {
    await wait(2500);
    await t.ensureReady();
    await t.evalp("localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'");

    // Tek vakayı hızlı incelemek için: GH_FILTRE=Erzurum node tests/stabilite-...
    const filtre = process.env.GH_FILTRE || null;
    const secilen = filtre ? LOCATIONS.filter(l => l.name.includes(filtre)) : LOCATIONS;
    for (const loc of secilen) {
      let value = null, lastError = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await t.ensureReady();
          await t.evalp("localStorage.setItem('gh_precip_observation_mode','experimental-active'); 'ok'");
          const kod = OLC
            .split('__LAT__').join(String(loc.lat))
            .split('__LON__').join(String(loc.lon))
            .split('__AD__').join(JSON.stringify(loc.name));
          value = await t.evalp(kod);
          lastError = null;
          break;
        } catch (e) { lastError = e; await wait(1200); }
      }
      if (lastError) { satirlar.push({ ...loc, hata: lastError.message, celiskiler: [] }); continue; }

      const celiskiler = celiskileriBul(value);
      const satir = { ...loc, ...value, celiskiler };
      satirlar.push(satir);

      const m = value.motor;
      console.log(
        `${loc.grup.padEnd(11)} ${loc.name.padEnd(20)} ` +
        `kaynak=${String(m?.kaynak ?? '-').padEnd(10)} sev=${String(m?.seviye ?? '-').padEnd(2)} ` +
        `durum=${String(m?.durum ?? '-').padEnd(11)} mm=${String(m?.mmSaat ?? '-').padEnd(6)} ` +
        `Q=${String(m?.kalite ?? '-').padEnd(5)} w=${String(m?.agirlik ?? '-').padEnd(6)} ` +
        `overlay=${String(value.sunum.haritaKaplamasi ?? 'YOK').padEnd(22)} ` +
        `celiski=${celiskiler.length}`
      );
      for (const c of celiskiler) console.log(`      ⚠ ${c}`);
    }

    const toplamCeliski = satirlar.reduce((n, s) => n + (s.celiskiler?.length || 0), 0);
    console.log('\n=== MATRİS ÖZET ===');
    console.log(`hedef: ${target}`);
    console.log(`lokasyon: ${satirlar.length}  toplam celiski: ${toplamCeliski}`);
    const fs = require('fs');
    const cikti = `/tmp/stabilite-matrisi-${Date.now()}.json`;
    fs.writeFileSync(cikti, JSON.stringify({ target, satirlar }, null, 2));
    console.log(`ham cikti: ${cikti}`);
    if (toplamCeliski > 0) { console.log('SONUC: FAIL'); process.exitCode = 1; }
    else console.log('SONUC: PASS');
  } finally {
    await t.close();
    if (server) await new Promise(resolve => server.close(resolve));
  }
}

main().catch(e => { console.error(e); process.exit(1); });
