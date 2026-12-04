/**
 * RASTGELE LOKASYON FUZZING — kullanicinin elle yaptigini makineye yaptirir.
 *
 * NEDEN VAR:
 *   Sabit 20 sehirlik test 20/20 PASS verirken kullanici rastgele bir konum
 *   (Ornekli, KiyiRef, Isparta) deneyip hemen sorun buluyordu. Test hep ayni
 *   yerlere, hep "alan dolu mu?" diye bakiyordu. Bu dosya iki bosluga girer:
 *     1) her kosuda FARKLI lokasyonlar
 *     2) "alan dolu mu" degil, "degerler birbiriyle tutarli mi"
 *
 *   Ayrica lokasyonlarin bir kismina ARAMA KUTUSUNDAN gidilir. Isparta hatasi
 *   tam bu bosluktaydi: testler getWeather(lat,lon) cagiriyordu, kullanici ise
 *   arama yapiyordu; 40.8 km sapma o yuzden gorunmedi.
 *
 * DURUM: DENEYSEL — deploy kapisinin parcasi DEGILDIR, zorunlu tutulmaz.
 * Canli hedefte takilma gorulduu icin zaman sinirlari eklendi ama dogrulanmadi.
 * Elle, istege bagli calistirilir.
 *
 * KULLANIM:
 *   node tests/fuzz-lokasyon.test.cjs                    # 24 lokasyon, rastgele
 *   GH_FUZZ_N=50 node tests/fuzz-lokasyon.test.cjs       # 50 lokasyon
 *   GH_FUZZ_SEED=12345 node tests/fuzz-lokasyon.test.cjs # tekrar uretilebilir kosu
 *   GH_HEDEF=https://preview.example.invalid/ node tests/fuzz-lokasyon.test.cjs
 */

const { surucuBaslat, mesafeKm } = require('./lib/canli-surucu.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
const N = Number(process.env.GH_FUZZ_N || 24);
const SEED = Number(process.env.GH_FUZZ_SEED || Math.floor(Math.random() * 1e9));

// Tekrar uretilebilir rastgelelik: bulgu ciktiginda ayni seed ile yeniden kosulur.
function rastgeleUretici(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// --- Havuz: gercek yerlesimler. Buyuksehir agirlikli DEGIL; koy/ilce/dag/ada
// --- karisimi, cunku hatalar oralarda cikiyor.
const TURKIYE = [
  ['Bandırma', 40.3522, 27.9767], ['Örnekli, Bandırma', 40.3371, 27.9519],
  ['KiyiRef, İhsangazi', 41.09404, 33.61145], ['Uzungöl, Trabzon', 40.6208, 40.2989],
  ['Kaş, Antalya', 36.2021, 29.6417], ['Gökçeada', 40.1928, 25.9047],
  ['Doğubayazıt, Ağrı', 39.5464, 44.0836], ['Şırnak', 37.5164, 42.4611],
  ['Sinop', 42.0231, 35.1531], ['Ayvalık, Balıkesir', 39.3192, 26.6944],
  ['Beypazarı, Ankara', 40.1675, 31.9208], ['Kemaliye, Erzincan', 39.2606, 38.4964],
  ['Hopa, Artvin', 41.3906, 41.4256], ['Datça, Muğla', 36.7264, 27.6867],
  ['Sarıkamış, Kars', 40.3319, 42.5878], ['Nemrut, Adıyaman', 37.9808, 38.7411],
  ['Çeşme, İzmir', 38.3239, 26.3061], ['Amasra, Bartın', 41.7458, 32.3872],
  ['Tatvan, Bitlis', 38.5017, 42.2836], ['Anamur, Mersin', 36.0758, 32.8367],
  ['Göreme, Nevşehir', 38.6431, 34.8289], ['Akçakoca, Düzce', 41.0872, 31.1189],
  ['Malatya', 38.34872, 38.31907], ['Isparta', 37.76444, 30.55222],
  ['Kastamonu', 41.3887, 33.7827], ['Rize', 41.0201, 40.5234]
];

const DUNYA = [
  ['Londra', 51.5074, -0.1278], ['Reykjavik', 64.1466, -21.9426],
  ['Tromsø', 69.6492, 18.9553], ['Lizbon', 38.7223, -9.1393],
  ['Innsbruck', 47.2692, 11.4041], ['Palermo', 38.1157, 13.3615],
  ['Kahire', 30.0444, 31.2357], ['Nairobi', -1.2864, 36.8172],
  ['Cape Town', -33.9249, 18.4241], ['Marakeş', 31.6295, -7.9811],
  ['Dubai', 25.2048, 55.2708], ['Yeni Delhi', 28.6139, 77.2090],
  ['Katmandu', 27.7172, 85.3240], ['Bangkok', 13.7563, 100.5018],
  ['Singapur', 1.3521, 103.8198], ['Jakarta', -6.2088, 106.8456],
  ['Manila', 14.5995, 120.9842], ['Tokyo', 35.6762, 139.6503],
  ['Seul', 37.5665, 126.9780], ['Ulan Batur', 47.8864, 106.9057],
  ['Sidney', -33.8688, 151.2093], ['Auckland', -36.8485, 174.7633],
  ['Suva, Fiji', -18.1416, 178.4419], ['New York', 40.7128, -74.0060],
  ['Weeping Water', 40.8686, -96.1408], ['Miami', 25.7617, -80.1918],
  ['Anchorage', 61.2181, -149.9003], ['Mexico City', 19.4326, -99.1332],
  ['Bogotá', 4.7110, -74.0721], ['Lima', -12.0464, -77.0428],
  ['Buenos Aires', -34.6037, -58.3816], ['Ushuaia', -54.8019, -68.3030],
  ['Manaus', -3.1190, -60.0217], ['Honolulu', 21.3069, -157.8583]
];

// Arama akisiyla test edilecekler: ad -> beklenen koordinat (dogruluk kontrolu)
const ARAMA_HAVUZU = [
  ['Isparta', 37.76444, 30.55222], ['Malatya', 38.34872, 38.31907],
  ['Kastamonu', 41.3887, 33.7827], ['Trabzon', 41.0027, 39.7168],
  ['Eskişehir', 39.7767, 30.5206], ['Şanlıurfa', 37.1591, 38.7969],
  ['Çanakkale', 40.1553, 26.4142], ['Kütahya', 39.4167, 29.9833],
  ['Zonguldak', 41.4564, 31.7987], ['Osmaniye', 37.0742, 36.2464],
  ['Reykjavik', 64.1466, -21.9426], ['Lizbon', 38.7223, -9.1393],
  ['Nairobi', -1.2864, 36.8172], ['Katmandu', 27.7172, 85.3240]
];

const bulgular = [];
let kontrolSayisi = 0;
function kontrol(yer, baslik, kosul, ayrinti) {
  kontrolSayisi++;
  if (!kosul) bulgular.push({ yer, baslik, ayrinti });
  return kosul;
}

function karistirVeSec(dizi, adet, rnd) {
  const kopya = dizi.slice();
  for (let i = kopya.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [kopya[i], kopya[j]] = [kopya[j], kopya[i]];
  }
  return kopya.slice(0, adet);
}

function konumDenetle(yer, r) {
  if (!r || r.__hata) { kontrol(yer, 'olcum alinamadi', false, r && r.__hata); return; }

  // --- 1. temel butunluk (sessiz cokme yakalayici) ---
  kontrol(yer, 'sicaklik', Number.isFinite(Number(r.temp)) && r.domTemp && !/--|NaN/.test(r.domTemp), `dom=${r.domTemp}`);
  kontrol(yer, 'hissedilen', r.domFeels && !/--|NaN/.test(r.domFeels), `dom=${r.domFeels}`);
  kontrol(yer, 'nem', r.domNem && !/--|NaN/.test(r.domNem), `dom=${r.domNem}`);
  kontrol(yer, 'UV', r.domUv && !/--|NaN/.test(r.domUv), `dom=${r.domUv}`);
  kontrol(yer, 'ruzgar', r.domRuzgar && !/--|NaN/.test(r.domRuzgar), `dom=${r.domRuzgar}`);
  kontrol(yer, 'durum metni', Boolean(r.hero) && r.hero !== '--', `hero=${r.hero}`);
  kontrol(yer, 'durum ikonu', /bi-/.test(r.ikon || ''), `ikon=${r.ikon}`);
  kontrol(yer, 'saatlik >=12 slot', r.saatlik >= 12, `slot=${r.saatlik}`);
  kontrol(yer, 'gunluk >=5 gun', r.gunluk >= 5, `gun=${r.gunluk}`);
  kontrol(yer, 'semsiye karti', Boolean(r.semsiye));
  kontrol(yer, 'cam silme karti', Boolean(r.cam));
  kontrol(yer, 'araba yikama karti', Boolean(r.araba));
  kontrol(yer, 'giyim karti', Boolean(r.giyim));

  // --- 2. fiziksel makullük ---
  const t = Number(r.temp), f = Number(r.feels), nem = Number(r.nem), uv = Number(r.uv);
  if (Number.isFinite(t)) kontrol(yer, 'sicaklik makul araligi (-90..60)', t > -90 && t < 60, `t=${t}`);
  if (Number.isFinite(nem)) kontrol(yer, 'nem 0-100', nem >= 0 && nem <= 100, `nem=${nem}`);
  if (Number.isFinite(uv)) kontrol(yer, 'UV 0-16', uv >= 0 && uv <= 16, `uv=${uv}`);
  if (Number.isFinite(t) && Number.isFinite(f)) {
    kontrol(yer, 'hissedilen-sicaklik farki <=25', Math.abs(f - t) <= 25, `t=${t} his=${f}`);
  }

  // --- 3. capraz tutarlilik: hero yagis iddiasi ---
  const heroYagis = /yağmur|yağış|sağanak|çisele|rain|shower|drizzle|regen|niederschlag|schauer/i.test(r.hero || '');
  const rozetVar = Boolean(r.rozet) && r.rozetGizli === false;
  if (heroYagis) {
    const dayanak = r.radarEko || Number(r.mm) > 0 || Number(r.wttrMm) > 0 ||
      (Array.isArray(r.coreMm) && r.coreMm.some(x => Number(x) > 0));
    kontrol(yer, 'hero yagis diyorsa dayanagi olmali', dayanak,
      `hero="${r.hero}" radarEko=${r.radarEko} mm=${r.mm} wttr=${r.wttrMm} core=[${r.coreMm}]`);
    const panelKuru = /ölçülebilir yağış yok|no measurable precipitation|kein messbarer/i.test(r.semsiye || '');
    kontrol(yer, 'hero yagis + panel "yagis yok" celiskisi olmamali', !panelKuru,
      `panel="${(r.semsiye || '').slice(0, 90)}"`);
  }

  // --- 4. radar rozeti tutarliligi ---
  if (rozetVar) {
    kontrol(yer, 'rozet varken dBZ degeri olmali', Number.isFinite(Number(r.radarDbz)), `rozet="${r.rozet}"`);
    const dbz = Number(r.radarDbz);
    if (Number.isFinite(dbz) && dbz < 44) {
      kontrol(yer, `${Math.round(dbz)} dBZ "guclu" olarak sunulmamali`,
        !/güçlü|strong|stark/i.test(r.araba || ''), `araba="${(r.araba || '').slice(0, 100)}"`);
    }
    const rozetDbz = (String(r.rozet).match(/(\d+)\s*dBZ/) || [])[1];
    if (rozetDbz && Number.isFinite(dbz)) {
      kontrol(yer, 'rozetteki dBZ ile olcum ayni olmali', Math.abs(Number(rozetDbz) - dbz) <= 1,
        `rozet=${rozetDbz} olcum=${dbz}`);
    }
  } else if (!r.radarEko) {
    kontrol(yer, 'eko yokken sahte rozet cikmamali', !rozetVar, `rozet="${r.rozet}"`);
  }

  // --- 5. uydu bulut ile durum metni kaba tutarliligi ---
  const uydu = Number(r.uyduBulut);
  const heroAcik = /açık|clear|sunny|klar|sonnig/i.test(r.hero || '') && !/parçalı|partly|teilweise/i.test(r.hero || '');
  if (Number.isFinite(uydu) && uydu >= 90 && heroAcik && Number(r.uyduYas) <= 45) {
    kontrol(yer, 'uydu %90+ bulut iken hero "acik" dememeli', false,
      `uydu=%${uydu} (${Math.round(r.uyduYas)} dk) hero="${r.hero}"`);
  }
}

(async () => {
  const t0 = Date.now();
  const rnd = rastgeleUretici(SEED);
  console.log('=== RASTGELE LOKASYON FUZZING ===');
  console.log(`hedef: ${HEDEF} | lokasyon: ${N} | seed: ${SEED}`);
  console.log(`(ayni kosuyu tekrarlamak icin: GH_FUZZ_SEED=${SEED})\n`);

  const trAdet = Math.max(1, Math.round(N * 0.5));
  const dunyaAdet = Math.max(1, N - trAdet);
  const secilen = [
    ...karistirVeSec(TURKIYE, trAdet, rnd),
    ...karistirVeSec(DUNYA, dunyaAdet, rnd)
  ];
  const aramalar = karistirVeSec(ARAMA_HAVUZU, Math.max(3, Math.round(N * 0.25)), rnd);

  const s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
  console.log(`surum: ${s.surum}\n`);

  try {
    // --- A. koordinattan olcum ---
    for (let i = 0; i < secilen.length; i++) {
      const [ad, lat, lon] = secilen[i];
      process.stdout.write(`  [${String(i + 1).padStart(2)}/${secilen.length}] ${ad.padEnd(24)} `);
      const oncekiBulgu = bulgular.length;
      const r = await s.konumOlc(lat, lon, ad);
      konumDenetle(ad, r);
      const yeni = bulgular.length - oncekiBulgu;
      console.log(yeni === 0
        ? `TAMAM  ${r && r.domTemp || '?'} nem ${r && r.domNem || '?'} ${r && r.radarEko ? '· radar ' + Math.round(r.radarDbz) + ' dBZ' : ''}`
        : `${yeni} BULGU`);
    }

    // --- B. arama akisindan gidis (Isparta sinifi hatalar) ---
    console.log('\n  --- arama akisi ---');
    for (const [sorgu, dLat, dLon] of aramalar) {
      process.stdout.write(`  arama "${sorgu}" `.padEnd(34));
      const liste = await s.aramaYap(sorgu);
      if (!Array.isArray(liste) || !liste.length) {
        kontrol(`arama:${sorgu}`, 'sonuc dondurmedi', false);
        console.log('BULGU (sonuc yok)');
        continue;
      }
      const ilk = liste[0];
      const uzak = mesafeKm(ilk.lat, ilk.lon, dLat, dLon);
      const ok = kontrol(`arama:${sorgu}`, 'ilk sonuc dogru yere yakin olmali (<=25 km)', uzak <= 25,
        `ilk="${ilk.ad}" ${ilk.lat.toFixed(4)},${ilk.lon.toFixed(4)} — beklenen yere ${uzak.toFixed(1)} km`);
      console.log(ok ? `TAMAM (${uzak.toFixed(1)} km)` : `BULGU (${uzak.toFixed(1)} km sapma)`);
    }
  } finally {
    await s.kapat();
  }

  const sure = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`\n${'='.repeat(70)}`);
  console.log(`kontrol: ${kontrolSayisi} | bulgu: ${bulgular.length} | sure: ${sure}s | seed: ${SEED}`);

  if (s.sayfaHatalari.length) {
    console.log(`\nSAYFA ICI HATA (${s.sayfaHatalari.length}):`);
    [...new Set(s.sayfaHatalari)].slice(0, 8).forEach(h => console.log(`  - ${h.slice(0, 150)}`));
  }
  if (bulgular.length) {
    console.log('\nBULGULAR:');
    const grup = {};
    bulgular.forEach(b => { (grup[b.yer] = grup[b.yer] || []).push(b); });
    Object.entries(grup).forEach(([yer, liste]) => {
      console.log(`  ✗ ${yer}`);
      liste.forEach(b => {
        console.log(`      ${b.baslik}`);
        if (b.ayrinti) console.log(`        -> ${b.ayrinti}`);
      });
    });
    console.log(`\nFUZZING: BASARISIZ (tekrar icin GH_FUZZ_SEED=${SEED})`);
    process.exit(1);
  }
  console.log('\nFUZZING: TAMAM');
})().catch(e => { console.error('HARNESS HATASI:', e.message); process.exit(2); });
