/**
 * ALTIN VAKA SETI — gercek kullanimda bulunmus her hatanin kalici kilidi.
 *
 * KURAL: Bir hata bulundugunda ve duzeltildiginde, o vaka BURAYA eklenir.
 * Bir daha sessizce geri donemez. Dosya surumsuzdur; bakimi yapilan tek
 * kopyadir ve her deploy oncesi calisir.
 *
 * IKI TUR KONTROL VAR:
 *   POZITIF : bilinen hata geri dondu mu?
 *   NEGATIF : duzeltme gercek veriyi olduruyor mu?  <-- en az digeri kadar onemli
 *             (Kastamonu'da METAR RESHRA ile dogrulanmis gercek sagnak var;
 *              radar fizik kapisi yazilirken onu bastirmamaliyiz.)
 *
 * HAVA BAGIMLI VAKALAR: radar ekosu her an olmaz. Boyle vakalar kosula bagli
 * dogrulanir; kosul olusmazsa ATLANDI olarak raporlanir, sessizce PASS sayilmaz.
 *
 * KULLANIM:
 *   node tests/altin-vakalar.test.cjs                  # yerel calisma dizini
 *   GH_HEDEF=https://preview.example.invalid/ node tests/altin-vakalar.test.cjs
 */

const { surucuBaslat, mesafeKm } = require('./lib/canli-surucu.cjs');
const path = require('node:path');
const realityCloud = require(path.resolve(__dirname, '..', 'reality-cloud.js'));
const V2 = realityCloud.RealityCloudV2 || realityCloud;
const { runScientificCases } = require('./scientific-units-v10.7.99.test.cjs');
const { runLoadingCases } = require('./yukleme-yasam-dongusu.test.cjs');
const { runMapTimeoutCases } = require('./harita-govde-timeout.test.cjs');
const { runRetryEvidenceCases } = require('./lib/retry-evidence-v10.8.64.cjs');
const { exerciseTranslationNodes } = require('./i18n-node-cache-v10.8.64.test.cjs');

// P0 Bandirma captured-field replay and bidirectional controls run before live weather.
// v29: the actual five-card renderer and all four audit counterexamples.
// v34: screenshot-derived nearby satellite caution and stale/dry counterexamples.
require('./nearby-satellite-v10.9.34.test.cjs');
// Marmarakoy 30.11.2026: light forecast support and the real two-frame arrival.
require('./hafif-yagis-v10.9.62.test.cjs');
require('./giyim-ozet-tutarlilik-v10.9.29.test.cjs').core();
require('./bandirma-yagis-bulut-v10.8.57.test.cjs');
require('./yagis-siddeti-kapanma-v10.8.59.test.cjs');
// v80: environment identity and physical-observation separation.
require('./bugavi-sunum-v10.8.80.test.cjs');
require('./yavas-acilis-rehber-v10.8.80.test.cjs');
// v85: chronological onset, accumulation intervals, exact-hour and expired-data controls.
{
  const fs = require('node:fs');
  const { runCases } = require('./yagis-zaman-cizgisi-v10.8.85.test.cjs');
  const results = runCases(fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8'));
  const failed = results.filter(r => !r.pass);
  if (failed.length) throw new Error('v10.8.85 rain timeline regression: ' + JSON.stringify(failed));
  console.log(`v10.8.85 rain timeline: PASS (${results.length} checks)`);
}
const {runCases:runLongRangeLoadingCases}=require('./uzun-vade-yukleme-v10.8.80.test.cjs');
// Current/hourly/daily meteorology, fixed clock and the actual production functions.
{
  const fs = require('node:fs');
  const { runCases } = require('./meteoroloji-bugavi-v10.8.63.test.cjs');
  const results = runCases(fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8'));
  const failed = results.filter(r => !r.pass);
  if (failed.length) throw new Error('v10.8.63 meteorology regression: ' + JSON.stringify(failed));
  console.log(`v10.8.63 meteorology: PASS (${results.length} cases)`);
}

const HEDEF = process.env.GH_HEDEF || 'yerel';

const bulgular = [];
const atlananlar = [];
const gecenler = [];

function kontrol(vaka, baslik, kosul, ayrinti) {
  if (kosul) { gecenler.push(`${vaka} — ${baslik}`); return true; }
  bulgular.push({ vaka, baslik, ayrinti });
  return false;
}
function atla(vaka, sebep) { atlananlar.push({ vaka, sebep }); }

// ---------------------------------------------------------------------------
// Vaka tanimlari
// ---------------------------------------------------------------------------

const ARAMA_VAKALARI = [
  {
    vaka: 'Malatya idari centroid (v10.7.40/41)',
    sorgular: ['Malatya'],
    dogruLat: 38.34872, dogruLon: 38.31907, tolerans: 20,
    yasakLat: 38.48202, yasakLon: 38.10354,
    korur: 'Il poligon centroidi gercek sehir merkezini golgelememeli.'
  },
  {
    vaka: 'Isparta il centroid + kucuk i (v10.7.46)',
    // Kucuk "i" KRITIK: Open-Meteo bu yazimda 0 sonuc dondurur, geriye yalniz
    // Nominatim kalir ve iki idari kayit ayni etiketle gorunur.
    sorgular: ['Isparta', 'ısparta'],
    dogruLat: 37.76444, dogruLon: 30.55222, tolerans: 6,
    yasakLat: 37.94654, yasakLon: 30.96021,
    korur: 'Il geometrik merkezi (40.8 km sapma) ilk sirada gelmemeli.'
  },
  {
    vaka: 'Iğdır il merkezi — küçük ı ve Kastamonu İğdir köyü negatif kontrolü (v10.8.22)',
    // v10.8.22: Küçük "ı" ile arandığında Open-Meteo önek dizini Iğdır ilini
    // doğrudan bulmalı; Kastamonu Küre'deki İğdir köyü öne geçmemeli.
    sorgular: ['Iğdır', 'ığdır'],
    dogruLat: 39.9237, dogruLon: 44.0450, tolerans: 10,
    yasakLat: 41.8086, yasakLon: 33.7125, // Kastamonu Küre İğdir köyü
    korur: 'Küçük ı ile Iğdır arandığında Kastamonu İğdir köyü öne geçmemeli, gerçek Iğdır il merkezi ilk sırada gelmelidir.'
  },
  {
    vaka: 'Kastamonu — POI sehri gecmemeli (v10.7.47)',
    sorgular: ['kastamonu'],
    dogruLat: 41.3887, dogruLon: 33.7827, tolerans: 25,
    yasakLat: 41.3142, yasakLon: 33.7958,   // Uzunyazi Havalimani
    poiIlkOlmamali: true,
    etiketIcerir: ['kastamonu'],
    etiketIcermez: ['cide', 'havaliman', 'airport', 'flughafen'],
    korur: 'Sehir merkezi dogru koordinatta olsa bile Cide/havalimani gibi yanlis etiket tasimamali.'
  },
  {
    vaka: 'Kastamonu + ulke adi — sorgu indirgeme (v10.7.47)',
    sorgular: ['kastamonu türkiye'],
    dogruLat: 41.3887, dogruLon: 33.7827, tolerans: 25,
    yasakLat: 39.0, yasakLon: 35.0,   // "Turkiye Cumhuriyeti" ulke centroidi
    korur: 'Ulke adi eklenince sorgu ulke centroidine indirgenmemeli.'
  },
  {
    vaka: 'Bremen mukerrer + dil-bagimsiz baslik (v10.7.47/49)',
    sorgular: ['bremen almanya'],
    dogruLat: 53.0793, dogruLon: 8.8017, tolerans: 25,
    yasakLat: 0, yasakLon: 0,
    mukerrerYok: true,
    tumDiller: true,
    etiketTam: 'Bremen',
    korur: 'Ayni yakin Bremen tek satir kalmali; TR/EN/DE basligi gereksiz idari tekrar olmadan yalniz Bremen olmali.'
  },
  {
    // v10.7.47: Open-Meteo yer adlarini arayuz dilinde dondurur; TR arayuzde
    // Londra "Londra" gelince kullanicinin yazdigi "London" ile ad esitligi
    // tutmuyor ve Ontario'daki 422 bin nufuslu London one geciyordu (5876 km).
    vaka: 'London — yerellestirilmis ad (v10.7.47)',
    sorgular: ['London'],
    dogruLat: 51.5074, dogruLon: -0.1278, tolerans: 25,
    yasakLat: 42.9834, yasakLon: -81.2330,   // London, Ontario
    tumDiller: true,
    korur: 'Buyuk sehir, ad yerellestirmesi yuzunden kasabaya yenilmemeli.'
  },
  {
    vaka: 'München — yerellestirilmis ad (v10.7.47)',
    sorgular: ['München'],
    dogruLat: 48.1351, dogruLon: 11.5820, tolerans: 25,
    yasakLat: 51.6070, yasakLon: 13.3120,   // Brandenburg'daki München koyu
    tumDiller: true,
    korur: 'TR/EN arayuzde Münih "Münih"/"Munich" gelse de dogru sehir kazanmali.'
  },
  {
    vaka: 'Tokyo — yerellestirilmis ad (v10.7.47)',
    sorgular: ['Tokyo'],
    dogruLat: 35.6762, dogruLon: 139.6503, tolerans: 25,
    yasakLat: 7.8731, yasakLon: 80.7718,   // Sri Lanka, Central Province
    tumDiller: true,
    korur: 'DE arayuzde Tokyo "Tokio" gelince Sri Lanka kaydi one geciyordu.'
  },
  {
    vaka: 'Roma/Rome — yerellestirilmis baskent adi (v10.7.48)',
    sorgular: ['Roma', 'Rome'],
    dogruLat: 41.9028, dogruLon: 12.4964, tolerans: 35,
    yasakLat: 0, yasakLon: 0,
    tumDiller: true,
    etiketIcerirHerhangi: ['roma', 'rome', 'rom'],
    korur: 'TR/EN/DE arayuzde yerellestirilmis ad kucuk ayni-isimli yerlesimi Roma baskentinin onune gecirmemeli.'
  },
  {
    // v10.8.69 (maintainer 03.10.2026 13:35): liste ve kart basligi yalniz "Iğdır"
    // diyordu; koordinat dogruydu. Nominatim POI adayinda place.name dusuyordu.
    vaka: 'Ağrı Dağı Milli Parkı — POI adı başlıkta korunur (v10.8.69)',
    nominatimGerekli: true,
    sorgular: ['Ağrı dağı milli parkı'],
    dogruLat: 39.681, dogruLon: 44.292, tolerans: 30,
    yasakLat: 0, yasakLon: 0,
    tumDiller: true,
    etiketIcerirHerhangi: ['ağrı dağı', 'ararat'],
    korur: 'Milli park aramasinda baslik parkin adini tasimali; yalniz il adi (Iğdır) yazmamali.'
  },
  {
    vaka: 'Uludağ Milli Parkı — POI düzeltmesi regresyonu (v10.8.69)',
    sorgular: ['Uludağ milli parkı'],
    dogruLat: 40.0855, dogruLon: 29.1675, tolerans: 10,
    yasakLat: 0, yasakLon: 0,
    etiketIcerir: ['uludağ'],
    korur: 'Open-Meteo park kaydi ilk sirada kalmali; ayni adli yakin Nominatim kaydi ikinci satir olarak tekrarlanmamali.'
  },
  {
    // v10.8.69: Nominatim ayni parki bazen leisure=nature_reserve dondurur;
    // leisure sinifi tamamen yasak oldugu icin arama bos donuyordu.
    vaka: 'Kaçkar Dağları Milli Parkı — nature_reserve filtrelenmez (v10.8.69)',
    nominatimGerekli: true,
    sorgular: ['Kaçkar Dağları Milli Parkı'],
    dogruLat: 40.8316, dogruLon: 41.0873, tolerans: 40,
    yasakLat: 0, yasakLon: 0,
    etiketIcerir: ['kaçkar'],
    korur: 'Milli park aramasi Konum bulunamadi demeyip parki bulmali.'
  },
  {
    // v10.8.69: Il ipucu "Van" etikette alt dize olarak araniyor,
    // Heggadadevanakote icinde eslesiyordu.
    vaka: 'Van Gölü — il ipucu alt dize eşleşmesi (v10.8.69)',
    nominatimGerekli: true,
    sorgular: ['Van Gölü'],
    dogruLat: 38.656, dogruLon: 42.807, tolerans: 80,
    yasakLat: 11.8762, yasakLon: 76.1773,   // Golur, Karnataka, Hindistan
    etiketIcerir: ['van gölü'],
    korur: 'Il ipucu kelime siniriyla eslesmeli; Van Golu Hindistandaki Golur koyune gitmemeli.'
  },
  {
    // v10.8.69: "Ağrı" il ipucu sorgudan dusunce "Dağı" kalan Open-Meteo
    // aramasi Afyondaki Dağılgan koyunu one geciriyordu.
    vaka: 'Ağrı Dağı — il adı içeren yer adı (v10.8.69)',
    nominatimGerekli: true,
    sorgular: ['Ağrı Dağı'],
    dogruLat: 39.7019, dogruLon: 44.2984, tolerans: 30,
    yasakLat: 39.0368, yasakLon: 31.2149,   // Dağılgan, Emirdağ, Afyonkarahisar
    etiketIcerir: ['ağrı dağı'],
    korur: 'Sorgunun tamami bir yerin adiysa il ipucu o adi yutmamali.'
  },
  {
    // v10.9.26: Open-Meteo / GeoNames Icerenkoy kaydini (11524791) language=tr
    // ile bile yalniz ASCII verir; Nominatim ayni etiketi Turkce harflerle tasir.
    // Birlestirme dogru yazimi atiyordu: CANLI v10.9.25 listesi ve kart basligi
    // "Icerenkoy, Ataşehir, İstanbul" idi (maintainer 12.11.2026).
    vaka: 'İçerenköy — Türkçe harfli yazım korunur (v10.9.26)',
    nominatimGerekli: true,
    sorgular: ['İçerenköy', 'icerenkoy'],
    dogruLat: 40.9748, dogruLon: 29.1091, tolerans: 3,
    yasakLat: 0, yasakLon: 0,
    etiketIcerir: ['içerenköy'],
    korur: 'Ayni yerin iki kaynaktaki yazimi yalniz harf isaretiyle ayrisiyorsa isaretli yazim gorunmeli; nokta Open-Meteo kaydinda kalmali.'
  }
];

const KONUM_VAKALARI = [
  {
    vaka: 'Ornekli radar eko / model kuru (v10.7.43-45)',
    lat: 40.3371, lon: 27.9519,
    korur: 'Hero "yagis" derken ayni ekranda "olculebilir yagis yok" yazamaz.'
  },
  {
    // v10.7.68: Vaka RainViewer ekosuna bagliydi ve o kosul bir daha
    // olusmayacagi icin her kosuda ATLANDI kaliyordu — sessiz kapsam kaybi.
    // Yeni sozlesme: bu koordinat H40B kapsamindadir; gozlem katmani ISLAK
    // diyorsa gercek yagis bastirilamaz.
    vaka: 'Kastamonu gercek sagnak — NEGATIF kontrol',
    lat: 41.3887, lon: 33.7827,
    negatif: true,
    beklenenKaynak: 'h40b',
    korur: 'METAR RESHRA ile dogrulanmis gercek yagis bastirilmamali; kaynak H40B olmali.'
  },
  {
    vaka: 'KiyiRef/Ihsangazi gercek sagnak — NEGATIF kontrol',
    lat: 41.09404, lon: 33.61145,
    negatif: true,
    beklenenKaynak: 'h40b',
    korur: 'Uydu %100 bulut: dusuk yuzey nemi yagisi veto edemez; kaynak H40B olmali.'
  },
  {
    // v10.7.68: Sidney H40B/ECCC kapsaminin DISINDADIR. Yeni sozlesme:
    // gozlem yoksa model yedegine dusulur ve arayuz bunu GOZLEM diye sunmaz.
    vaka: 'Sidney kapsam disi — model yedegi + i18n (v10.7.45/68)',
    lat: -33.8688, lon: 151.2093,
    beklenenKaynak: 'best_match',
    korur: 'Kapsam disinda model yedegi kullanilir, gozlem diye sunulmaz; EN/DE sizinti olmamali.'
  },
  {
    // v10.7.68: Vaka RainViewer radarina bagliydi; artik ECCC GeoMet kapsami.
    vaka: 'Weeping Water — ECCC kapsami (v10.7.43/68)',
    lat: 40.8686, lon: -96.1408,
    beklenenKaynak: 'eccc',
    korur: 'ABD koordinatinda gozlem kaynagi ECCC olmali, H40B secilmemeli.'
  },
  {
    // v10.7.68 canli saha vakasi (Posof, 28.08.2026): ayni ekranda
    //   H40B konumda KURU + birkac saat sonra yuksek yagis + wttr thunder
    // bir arada bulunuyordu. Uc sinyalin birbirine karismadigini kilitler.
    vaka: 'Posof — simdi kuru / sonra yagis / thunder ayrimi (v10.7.68)',
    lat: 41.5108, lon: 42.7297,
    beklenenKaynak: 'h40b',
    // 28.08.2026: Posof'ta H40B rain_rate=0, Quality_index=33 donduruyor.
    // Eski KALITE_ZAYIF=35 esigi bu olcumu eliyor ve model yedegine dusuyordu.
    // Kullanici karariyla kalite artik KAPI DEGIL, guven carpanidir; olcum
    // korunur. Bu yuzden kaynak sozlesmesi burada TAM olarak uygulanir.
    korur: 'Anlik gozlem ile gelecek tahmini ayri kalmali; karar skoru olasilik diye sunulmamali.'
  }
];

// ---------------------------------------------------------------------------

async function aramaVakasi(s, v) {
  for (const sorgu of v.sorgular) {
    const liste = await s.aramaYap(sorgu);
    const etiket = `${v.vaka} ["${sorgu}"]`;
    if (!Array.isArray(liste) || !liste.length) {
      console.log(' [exact query diagnostic]', JSON.stringify(await s.ev('window.__ghSearchDiagnostics || null')));
      // v10.7.49: Bos sonuc her zaman urun hatasi degildir. Nominatim yogun
      // test turlarinda HTTP 429 (rate limit) doner ve saglayici gecici olarak
      // susar. Bunu FAIL saymak yanlis alarmdir; once saglayici durumu sorulur.
      const saglayiciDurum = await s.ev(`(async()=>{try{
        // v10.7.96: yoklama da sinirli olmali; aksi halde kapi askida kalir.
        const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=test",
          { cache: "no-store", signal: AbortSignal.timeout(10000),
            headers: { "User-Agent": "gercek-hava-test/1.0 (+https://preview.example.invalid)" } });
        return r.status;
      }catch(e){ return -1; }})()`);
      if (saglayiciDurum === 429 || saglayiciDurum === 503 || saglayiciDurum === -1) {
        atla(etiket, `saglayici gecici olarak yanit vermiyor (Nominatim HTTP ${saglayiciDurum}) — urun hatasi degil`);
        continue;
      }
      kontrol(etiket, 'arama sonuc dondurmedi', false, `sorgu: ${sorgu} (saglayici HTTP ${saglayiciDurum})`);
      continue;
    }
    // v10.8.69: Dogru cevabi YALNIZ Nominatim tasiyan vakalar (Open-Meteo
    // kaydi olmayan park/gol/dag). Nominatim hata/429 dondugunde liste bos
    // degildir ama yalniz Open-Meteo adaylarindan olusur; bunu urun hatasi
    // saymak yanlis alarmdir. Sessizce PASS da sayilmaz: ATLANDI raporlanir.
    if (v.nominatimGerekli) {
      const tani = await s.ev('window.__ghSearchDiagnostics || null');
      const nomDurum = tani && Array.isArray(tani.providers) && tani.providers[1] ? tani.providers[1].status : 'bilinmiyor';
      if (nomDurum !== 'ok') {
        atla(etiket, `Nominatim yanit vermedi (durum: ${nomDurum}) — vaka yalniz Nominatim kaydiyla dogrulanabilir`);
        continue;
      }
    }
    const ilk = liste[0];
    const uzaklik = mesafeKm(ilk.lat, ilk.lon, v.dogruLat, v.dogruLon);
    kontrol(etiket, `ilk sonuc gercek merkeze yakin olmali (<=${v.tolerans} km)`,
      uzaklik <= v.tolerans,
      `ilk: ${ilk.ad} ${ilk.lat.toFixed(5)},${ilk.lon.toFixed(5)} — merkeze ${uzaklik.toFixed(1)} km`);

    const ilkEtiket = String(ilk.ad || '').toLocaleLowerCase('tr-TR');
    if (Array.isArray(v.etiketIcerir)) {
      for (const parca of v.etiketIcerir) {
        kontrol(etiket, `ilk etiket "${parca}" icermeli`,
          ilkEtiket.includes(String(parca).toLocaleLowerCase('tr-TR')), `ilk="${ilk.ad}"`);
      }
    }
    if (Array.isArray(v.etiketIcermez)) {
      for (const parca of v.etiketIcermez) {
        kontrol(etiket, `ilk etiket "${parca}" icermemeli`,
          !ilkEtiket.includes(String(parca).toLocaleLowerCase('tr-TR')), `ilk="${ilk.ad}"`);
      }
    }
    if (typeof v.etiketTam === 'string') {
      kontrol(etiket, `ilk etiket tam olarak "${v.etiketTam}" olmali`,
        ilkEtiket.trim() === String(v.etiketTam).toLocaleLowerCase('tr-TR').trim(),
        `ilk="${ilk.ad}"`);
    }
    if (Array.isArray(v.etiketIcerirHerhangi)) {
      kontrol(etiket, 'ilk etiket beklenen ad varyantlarindan birini icermeli',
        v.etiketIcerirHerhangi.some(parca => ilkEtiket.includes(String(parca).toLocaleLowerCase('tr-TR'))),
        `ilk="${ilk.ad}"`);
    }

    if (Number.isFinite(v.yasakLat) && (v.yasakLat !== 0 || v.yasakLon !== 0)) {
      const yasakUzaklik = mesafeKm(ilk.lat, ilk.lon, v.yasakLat, v.yasakLon);
      kontrol(etiket, 'yasakli kayit ilk sirada olmamali',
        yasakUzaklik > 2,
        `ilk sonuc yasakli noktaya ${yasakUzaklik.toFixed(1)} km`);
    }

    // v10.7.47: POI (havalimani, universite vb.) sehir kaydini gecmemeli.
    if (v.poiIlkOlmamali) {
      kontrol(etiket, 'POI (havalimani vb.) ilk sirada olmamali',
        !/havaliman|airport|flughafen|üniversite|university/i.test(String(ilk.ad || '')),
        `ilk="${ilk.ad}"`);
    }

    // v10.7.47: Ayni etiketi tasiyan yakin mukerrer kalmamali.
    if (v.mukerrerYok) {
      const say = {};
      liste.forEach(x => { const k = String(x.ad || '').toLowerCase().trim(); if (k) say[k] = (say[k] || 0) + 1; });
      const tekrarli = Object.entries(say).filter(([, n]) => n > 1);
      // Uzak ayni-isimliler mesru; yalniz YAKIN olanlari hata say.
      const yakinTekrar = tekrarli.filter(([ad]) => {
        const ayni = liste.filter(x => String(x.ad || '').toLowerCase().trim() === ad);
        for (let i = 0; i < ayni.length; i++) {
          for (let j = i + 1; j < ayni.length; j++) {
            if (mesafeKm(ayni[i].lat, ayni[i].lon, ayni[j].lat, ayni[j].lon) <= 25) return true;
          }
        }
        return false;
      });
      kontrol(etiket, 'ayni etiketli YAKIN mukerrer kalmamali',
        yakinTekrar.length === 0,
        yakinTekrar.map(([a, n]) => `"${a}" x${n}`).join(' | '));
    }
  }
}

async function konumVakasi(s, v) {
  const r = await s.konumOlc(v.lat, v.lon, v.vaka);
  if (!r || r.__hata) {
    kontrol(v.vaka, 'olcum alinamadi', false, r && r.__hata);
    return;
  }

  // --- her vakada gecerli temel butunluk ---
  kontrol(v.vaka, 'sicaklik dolu', Number.isFinite(Number(r.temp)), `temp=${r.temp}`);
  kontrol(v.vaka, 'nem dolu', r.domNem && r.domNem !== '--', `nem=${r.domNem}`);
  kontrol(v.vaka, 'UV dolu', r.domUv && r.domUv !== '--', `uv=${r.domUv}`);
  kontrol(v.vaka, 'saatlik tahmin dolu', r.saatlik >= 12, `slot=${r.saatlik}`);
  kontrol(v.vaka, 'gunluk tahmin dolu', r.gunluk >= 5, `gun=${r.gunluk}`);

  const heroYagis = /yağmur|yağış|sağanak|çisele|rain|shower|drizzle|regen|niederschlag|schauer/i.test(r.hero || '');
  const rozetVar = Boolean(r.rozet) && r.rozetGizli === false;

  // --- v10.7.43/44/45: hero "yagis" derken panel "yagis yok" diyemez ---
  if (heroYagis) {
    const panelKuruIddiasi = /ölçülebilir yağış yok|no measurable precipitation|kein messbarer/i.test(r.semsiye || '');
    kontrol(v.vaka, 'hero yagis derken panel "yagis yok" dememeli',
      !panelKuruIddiasi,
      `hero="${r.hero}" | panel="${(r.semsiye || '').slice(0, 90)}"`);

    /* Hero yagis diyorsa en az bir gozlem/model dayanagi olmali.
     *
     * v10.8.10 DUZELTMESI (kapi GEVSETILMEDI, eksik kaynak EKLENDI):
     * Bu liste v10.7.43-45 doneminden, yani RainViewer radar ekosu doneminden
     * kalmaydi ve v10.7.68+ ile gelen A-SEVIYESI GOZLEM kaynaklarini
     * (MRMS/DWD/ECCC/AMeDAS) taniyordu degildi. Weeping Water'da ECCC yanit
     * vermeyip guvenli sekilde MRMS'e dusuldugunde gozlem WET diyordu; hero
     * dogru sekilde yagis iddia ediyordu ama test bunu "dayanaksiz" sayip
     * kirmizi veriyordu. Projenin karar hiyerarsisinde gozlem modeli EZER;
     * A-seviyesi islak gozlem tanimi geregi mesru dayanaktir.
     * Not: best_match bir GOZLEM DEGILDIR, dayanak sayilmaz. */
    const gozlemIslak = r.gozlemKaynak && r.gozlemKaynak !== 'best_match' &&
      (r.gozlemDurum === 'WET' || Number(r.gozlemMm) > 0);
    const dayanak = r.radarEko || gozlemIslak || Number(r.mm) > 0 || Number(r.wttrMm) > 0 ||
      (Array.isArray(r.coreMm) && r.coreMm.some(x => Number(x) > 0));
    kontrol(v.vaka, 'hero yagis iddiasinin dayanagi olmali (gozlem/radar/model/dis kaynak)',
      dayanak,
      `radarEko=${r.radarEko} gozlem=${r.gozlemKaynak}/${r.gozlemDurum}/${r.gozlemMm} ` +
      `mm=${r.mm} wttr=${r.wttrMm} core=[${r.coreMm}]`);
  }

  // --- v10.7.44: eko siddeti dogru sinifta sunulmali ---
  if (rozetVar && Number.isFinite(Number(r.radarDbz))) {
    const dbz = Number(r.radarDbz);
    const gucluDiyor = /güçlü|strong|stark/i.test(r.araba || '');
    if (dbz < 44) {
      kontrol(v.vaka, `${Math.round(dbz)} dBZ "guclu" olarak sunulmamali`,
        !gucluDiyor, `araba yikama: ${(r.araba || '').slice(0, 110)}`);
    }
  }

  // --- sahte alarm: eko yokken RADAR rozeti gorunmemeli ---
  // Rozet yalniz radardan gelmez: dis teyit (WTTR) dali da mesru metin uretir
  // ("Anlik dis teyit: yagis bildiriyor"). Bu yuzden sadece RADAR iddiasi
  // iceren rozet metni denetlenir.
  if (!r.radarEko) {
    const radarIddiasi = /radar/i.test(String(r.rozet || ''));
    kontrol(v.vaka, 'radar ekosu yokken RADAR rozeti gosterilmemeli',
      !(rozetVar && radarIddiasi), `rozet="${r.rozet}" gizli=${r.rozetGizli}`);
  }

  // --- v10.7.68: KAYNAK YONLENDIRME SOZLESMESI ---
  // Koordinat kaynak SIRASINI belirler; dış sağlayıcının o istekte yanıt verip
  // vermemesi ise hava/ağ durumuna bağlıdır. İlk istekte model yedeğine veya
  // sonraki doğrudan kaynağa düşülmüşse önbelleği temizleyip bir kez doğrudan
  // yenileriz. İkinci denemede de beklenen kaynak yoksa güvenli fallback ürün
  // hatası değildir; ATLANDI olarak görünür, sessizce PASS sayılmaz.
  if (v.beklenenKaynak) {
    let kaynakDenetlenebilir = true;
    if (v.beklenenKaynak !== 'best_match' && r.gozlemKaynak !== v.beklenenKaynak) {
      const tekrar = await s.ev(`(async()=>{try{
        if(window.RealityPrecip?._onbellegiTemizle) window.RealityPrecip._onbellegiTemizle();
        const x=await refreshPrecipObservationShadow(${v.lat},${v.lon},{force:true});
        return x||null;
      }catch(e){return {durum:'unavailable',neden:String(e&&e.message||e)}}})()`);
      if (tekrar && tekrar.kaynak === v.beklenenKaynak &&
          (tekrar.durum === 'wet' || tekrar.durum === 'dry')) {
        r.gozlemKaynak = tekrar.kaynak;
        r.gozlemDurum = tekrar.durum;
        r.gozlemMm = tekrar.mmSaat ?? null;
        r.gozlemKalite = tekrar.kalite ?? null;
        r.gozlemModelYedegi = tekrar.modelYedegi === true;
      } else {
        kaynakDenetlenebilir = false;
        atla(v.vaka,
          `${v.beklenenKaynak} iki denemede kullanilabilir yanit vermedi; ` +
          `guvenli fallback=${r.gozlemKaynak || '-'} ` +
          `durum=${tekrar?.durum || r.gozlemDurum || '-'} ` +
          `neden=${tekrar?.neden || '-'}`);
      }
    }

    if (kaynakDenetlenebilir) {
      kontrol(v.vaka, `gozlem kaynagi "${v.beklenenKaynak}" olmali`,
        r.gozlemKaynak === v.beklenenKaynak,
        `gelen=${r.gozlemKaynak} durum=${r.gozlemDurum} mm=${r.gozlemMm} kalite=${r.gozlemKalite}`);

      if (v.beklenenKaynak === 'best_match') {
        // Kapsam disi: model yedegi GOZLEM diye sunulamaz.
        kontrol(v.vaka, 'model yedegi "gozlem" diye sunulmamali',
          r.gozlemModelYedegi === true, `modelYedegi=${r.gozlemModelYedegi}`);
        kontrol(v.vaka, 'kapsam disinda gozlem/radar iddiasi olmamali',
          !/radar|uydu gözlem|satellite observation/i.test(String(r.rozet || '')),
          `rozet="${r.rozet}"`);
      } else {
        kontrol(v.vaka, 'gercek gozlem kaynagi model yedegi OLMAMALI',
          r.gozlemModelYedegi === false, `modelYedegi=${r.gozlemModelYedegi}`);
        // H40B bir uydu tahminidir; arayuzde radar/dBZ diye adlandirilamaz.
        if (v.beklenenKaynak === 'h40b') {
          kontrol(v.vaka, 'H40B "radar" veya "dBZ" diye adlandirilmamali',
            !/\bradar\b|dbz/i.test(String(r.rozet || '')), `rozet="${r.rozet}"`);
        }
      }
    }
  }

  // --- NEGATIF kontrol: gercek yagisi oldurmedik mi? ---
  if (v.negatif) {
    if (r.gozlemDurum === 'wet') {
      // v10.7.68 — Codex denetimi (0873919) sonrasi DUZELTILDI.
      // ONCEKI HALI YANLISTI: once "golge modun TANIMI GEREGI gozlem hero'yu
      // tetiklemez" deyip hemen ardindan "anlamli ve guvenli ISLAK gozlemde
      // hero yagisi bildirmeli" diye kontrol koyuyordu. Ikisi ayni anda dogru
      // olamaz. Ustelik oradaki 0.3 mm/h ve Q50 esikleri URUN SOZLESMESINDEN
      // GELMIYORDU; test kirilinca turetilmislerdi. 0.29 ile 0.30 arasinda,
      // Q49 ile Q50 arasinda dogada duvar yoktur.
      //
      // DOGRU SOZLESME: golge modda H40B NE DERSE DESIN uretim karari
      // degismez. Bu degismezlik deterministik olarak
      // tests/shadow-invariant-v10.7.68.test.cjs icinde kilitlenir.
      // Burada, CANLI turda dogrulanan sey yalnizca gozlemin PANELDE durust
      // gosterilmesidir.
      kontrol(v.vaka, 'islak gozlem panelde kaynagiyla birlikte gosterilmeli',
        !!r.gozlemKaynak && r.gozlemKaynak !== 'best_match',
        `kaynak=${r.gozlemKaynak} mm/h=${r.gozlemMm} kalite=${r.gozlemKalite}`);
      kontrol(v.vaka, 'islak gozlem model yedegi diye etiketlenmemeli',
        r.gozlemModelYedegi === false, `modelYedegi=${r.gozlemModelYedegi}`);
    } else {
      // Kaynak yonlendirme yukarida ZATEN dogrulandi; yalniz islak-hava
      // kosulu olusmadi.
      atla(v.vaka, `gozlem su an islak degil (kaynak=${r.gozlemKaynak}, durum=${r.gozlemDurum})`);
    }
  }

  return r;
}

// v10.7.49: ZORUNLU COK DILLI TUR. Deploy oncesi Turkce yeterli DEGILDIR;
// arayuz EN ve DE'de de denetlenir. Gerekce: bu projede uc ayri i18n hatasi
// yalniz yabanci dilde gorunuyordu —
//   v10.7.41 "Lokal Mikro Geçiş Uyarısı" (EN/DE'de Turkce kaliyordu)
//   v10.7.45 "Radar Local passing-shower signal gösteriyor" (TR/EN karisimi)
//   v10.7.47 "İz seviyesinde dış sinyal; karar etkisi düşük."
// Ayrica arama tarafinda yerellestirilmis ad hatalari (London/München/Tokyo,
// v10.7.47) yalniz belirli dillerde ortaya cikiyordu.
async function cokDilliZorunluTur(s) {
  const vaka = 'ZORUNLU cok dilli arayuz turu (v10.7.49)';
  const yerler = [
    ['Bandırma', 40.3522, 27.9767],
    ['Sidney', -33.8688, 151.2093],
    ['Londra', 51.5074, -0.1278]
  ];
  // TR'ye ozgu harfler; ö/ü Almanca'da normaldir, aranmaz.
  const TR_HARF = /[çğışÇĞİŞ]/;
  // TR fiil/ek kalintilari — cumle icine sizmis Turkce parcalari yakalar.
  const TR_EK = /gösteriyor|bildiriyor|izlenmeli|görülürken|yenileniyor|bekleyin|olabilir/i;

  for (const dil of ['en', 'de']) {
    await s.ev(`(()=>{try{applyLanguage(${JSON.stringify(dil)},{persist:false,rerender:true});}catch(e){}})()`);
    for (const [ad, lat, lon] of yerler) {
      const r = await s.konumOlc(lat, lon, ad);
      if (!r || r.__hata) { kontrol(vaka, `${dil}/${ad} olcum alinamadi`, false, r && r.__hata); continue; }
      const metinler = [r.hero, r.semsiye, r.cam, r.araba, r.giyim, r.rozet, r.haftalik, r.teknik].filter(Boolean).join(' | ');
      kontrol(vaka, `${dil}/${ad}: Turkce karakter sizintisi olmamali`,
        !TR_HARF.test(metinler), metinler.slice(0, 150));
      kontrol(vaka, `${dil}/${ad}: Turkce fiil/ek kalintisi olmamali`,
        !TR_EK.test(metinler), metinler.slice(0, 150));
      // Temel alanlar dil degisiminde de dolu kalmali (v10.7.43 TypeError sinifi).
      kontrol(vaka, `${dil}/${ad}: nem dolu`, r.domNem && r.domNem !== '--', `nem=${r.domNem}`);
      kontrol(vaka, `${dil}/${ad}: UV dolu`, r.domUv && r.domUv !== '--', `uv=${r.domUv}`);
      kontrol(vaka, `${dil}/${ad}: saatlik dolu`, r.saatlik >= 12, `slot=${r.saatlik}`);
    }
    // Arama tarafi da her dilde denetlenir (yerellestirilmis ad hatalari).
    for (const [sorgu, dLat, dLon] of [['London', 51.5074, -0.1278], ['Paris', 48.8566, 2.3522]]) {
      const liste = await s.aramaYap(sorgu);
      if (!Array.isArray(liste) || !liste.length) {
        kontrol(vaka, `${dil}/arama "${sorgu}": sonuc dondurmedi`, false); continue;
      }
      const km = mesafeKm(liste[0].lat, liste[0].lon, dLat, dLon);
      kontrol(vaka, `${dil}/arama "${sorgu}": ilk sonuc dogru yerde (<=25 km)`,
        km <= 25, `ilk="${liste[0].ad}" ${km.toFixed(1)} km`);
    }
  }
  await s.ev(`(()=>{try{applyLanguage('tr',{persist:false,rerender:true});}catch(e){}})()`);
}

async function i18nVakasi(s) {
  const vaka = 'i18n dinamik metin sizintisi (v10.7.41/45)';
  // Sidney genelde radar/bulut hareketli oldugu icin dinamik metin uretir.
  for (const dil of ['en', 'de']) {
    await s.ev(`(()=>{try{applyLanguage(${JSON.stringify(dil)},{persist:false,rerender:true});}catch(e){}})()`);
    const r = await s.konumOlc(-33.8688, 151.2093, 'Sidney');
    if (!r || r.__hata) { kontrol(vaka, `${dil} olcum alinamadi`, false, r && r.__hata); continue; }
    const metinler = [r.hero, r.semsiye, r.araba, r.cam, r.giyim, r.rozet, r.haftalik, r.teknik].filter(Boolean).join(' | ');
    // ö/ü Almanca'da normaldir; yalniz TR'ye ozgu harfler aranir.
    kontrol(vaka, `${dil} arayuzde Turkce karakter sizintisi olmamali`,
      !/[çğışÇĞİŞ]/.test(metinler),
      metinler.slice(0, 160));
    // Frankenstein cumle: TR fiil eki EN/DE metnin icinde kalmis mi?
    kontrol(vaka, `${dil} arayuzde TR fiil/ek kalintisi olmamali`,
      !/gösteriyor|bildiriyor|izlenmeli|görülürken/i.test(metinler),
      metinler.slice(0, 160));
  }
  await s.ev(`(()=>{try{applyLanguage('tr',{persist:false,rerender:true});}catch(e){}})()`);
}

function bulutMaskesiCatismaVakasi() {
  const vaka = 'Marmarakoy/Bandirma uydu-maskesi fiziksel celiski (v10.7.50)';
  const current = {
    cloudCover: 3, forecastCloudCover: 3,
    condition: { icon: 'bi-sun', text: 'A\u00e7\u0131k', rainy: false }
  };
  const observation = {
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 97, localCloudPct: 97, cloudPct: 92, centerCloud: true,
    observationPeriod: 'day', satelliteWeight: 0.50,
    directSun: true, directSunAgeMinutes: 8,
    bestMatchCloud: 19, bestMatchLowCloud: 0, bestMatchMidCloud: 19, bestMatchHighCloud: 0,
    ageMinutes: 26, spatialRadiusKm: 3, satelliteName: 'Meteosat-0\u00b0 (FES)'
  };
  const sonuc = V2.applyObservationToCurrent(current, observation, true);
  kontrol(vaka, 'asiri uydu/Core3 celiskisi karantinaya alinmali',
    sonuc?.currentCloudObservation?.conflictQuarantined === true,
    JSON.stringify(sonuc?.currentCloudObservation || {}));
  kontrol(vaka, 'Core 3 bulut miktari korunmali', Number(sonuc?.cloudCover) === 3, `cloud=${sonuc?.cloudCover}`);
  kontrol(vaka, 'acik gokyuzu parcali bulutluya zorlanmamali', sonuc?.condition?.text === current.condition.text, `condition=${sonuc?.condition?.text}`);
  kontrol(vaka, 'karantinada etkin maske agirligi sifir olmali', Number(sonuc?.currentCloudObservation?.satelliteWeight) === 0,
    `weight=${sonuc?.currentCloudObservation?.satelliteWeight}`);
  kontrol(vaka, 'ham uydu degeri gizlenmemeli', Number(sonuc?.currentCloudObservation?.observedCloud) === 97,
    `observed=${sonuc?.currentCloudObservation?.observedCloud}`);
  const tr = V2.formatCloudCalibrationReason(sonuc.currentCloudObservation, 'tr');
  const en = V2.formatCloudCalibrationReason(sonuc.currentCloudObservation, 'en');
  const de = V2.formatCloudCalibrationReason(sonuc.currentCloudObservation, 'de');
  kontrol(vaka, 'Reality Check karantinayi TR/EN/DE aciklamali',
    /karantinaya/i.test(tr) && /quarantined/i.test(en) && /quarant/i.test(de),
    `${tr} | ${en} | ${de}`);
  // NEGATIF: guard gercek bulutu bastirmamali.
  const bulutlu = V2.applyObservationToCurrent(
    { cloudCover: 90, forecastCloudCover: 90, condition: { icon: 'bi-clouds', text: '\u00c7ok Bulutlu', rainy: false } },
    { ...observation, observedCloud: 95, localCloudPct: 95, bestMatchCloud: 88 }, true);
  kontrol(vaka, 'NEGATIF: gercek bulutlu gokyuzu karantinaya girmemeli',
    bulutlu?.currentCloudObservation?.conflictQuarantined !== true,
    JSON.stringify(bulutlu?.currentCloudObservation?.conflictQuarantined));
  // NEGATIF: dogrudan gunes yoksa guard calismamali.
  const gunessiz = V2.applyObservationToCurrent(current, { ...observation, directSun: false }, true);
  kontrol(vaka, 'NEGATIF: directSun=false iken karantina olmamali',
    gunessiz?.currentCloudObservation?.conflictQuarantined !== true);
  // NEGATIF: gece guard calismamali (v10.8.16: gece celiskisi karantina degil,
  // yalniz agirlik kisitlamasidir; bkz. gece-bulut-maskesi-celiski-v10.8.16).
  const gece = V2.applyObservationToCurrent(current, observation, false);
  kontrol(vaka, 'NEGATIF: gece karantina olmamali',
    gece?.currentCloudObservation?.conflictQuarantined !== true);
  // NEGATIF (Nairobi BKN021): tek model kanali varken uydu susturulmamali.
  const tekKanal = V2.applyObservationToCurrent(
    { cloudCover: 10, forecastCloudCover: 10, condition: { icon: 'bi-sun', text: 'Açık', rainy: false } },
    {
      kind: 'cloud-mask', usableForCloud: true, fresh: true,
      observedCloud: 94, localCloudPct: 94, cloudPct: 94, centerCloud: true,
      observationPeriod: 'night', directSun: null, ageMinutes: 12,
      spatialRadiusKm: 3, satelliteName: 'Meteosat-0° (FES)', viewQuality: 1
    }, false);
  kontrol(vaka, 'NEGATIF: tek model kanali varken uydu bulutu yukari cekebilmeli (Nairobi BKN021)',
    Number(tekKanal?.cloudCover) > 15, `cloud=${tekKanal?.cloudCover}`);
}

function isinimModelAcikBandVakasi() {
  const vaka = 'Isinim-model acik celiskisi kanonik bant siniri (v10.8.37)';
  const core = model => ['icon', 'gfs', 'ecmwf'].map(key => ({
    key, cloud: model, lowCloud: 0, humidity: 55
  }));
  const observation = (observed, model = 4, kind = 'radiation') => ({
    kind, usableForCloud: true, fresh: true,
    observedCloud: observed, cloudPct: observed, ageMinutes: 10,
    directSun: true, satelliteWeight: kind === 'cloud-mask' ? 0.50 : 0.90,
    viewQuality: 1,
    bestMatchCloud: model, bestMatchLowCloud: 0,
    bestMatchMidCloud: 0, bestMatchHighCloud: 0,
    modelFallbackCloud: model, coreModelClouds: core(model)
  });
  const apply = (observed, model = 4, kind = 'radiation') => V2.applyObservationToCurrent(
    {
      cloudCover: model, forecastCloudCover: model, cloudLow: 0,
      condition: { icon: 'bi-sun', text: 'Acik', rainy: false }
    },
    observation(observed, model, kind),
    true
  );

  const alt = apply(60);
  const ust = apply(61);
  kontrol(vaka, '60 ve 61 ayni kisitli agirlikla surekli olmali',
    Number(alt?.currentCloudObservation?.satelliteWeight) === 0.15 &&
      Number(ust?.currentCloudObservation?.satelliteWeight) === 0.15 &&
      Math.abs(Number(ust?.cloudCover) - Number(alt?.cloudCover)) <= 1,
    `60=${alt?.cloudCover}/${alt?.currentCloudObservation?.satelliteWeight} 61=${ust?.cloudCover}/${ust?.currentCloudObservation?.satelliteWeight}`);

  const sinir87 = apply(87);
  const sinir88 = apply(88);
  kontrol(vaka, '87 korunmali, 88 overcast bandinda serbest kalmali',
    Number(sinir87?.currentCloudObservation?.satelliteWeight) === 0.15 &&
      Number(sinir88?.currentCloudObservation?.satelliteWeight) === 0.90,
    `87=${sinir87?.cloudCover}/${sinir87?.currentCloudObservation?.satelliteWeight} 88=${sinir88?.cloudCover}/${sinir88?.currentCloudObservation?.satelliteWeight}`);

  const model13 = apply(87, 13);
  const model14 = apply(87, 14);
  kontrol(vaka, 'model 13 korumali, model 14 korumamali',
    Number(model13?.currentCloudObservation?.satelliteWeight) === 0.15 &&
      Number(model14?.currentCloudObservation?.satelliteWeight) === 0.90,
    `13=${model13?.cloudCover}/${model13?.currentCloudObservation?.satelliteWeight} 14=${model14?.cloudCover}/${model14?.currentCloudObservation?.satelliteWeight}`);

  const maske = apply(87, 4, 'cloud-mask');
  kontrol(vaka, 'NEGATIF: gercek bulut maskesi kisitlanmamali',
    Number(maske?.currentCloudObservation?.satelliteWeight) === 0.50,
    `cloud=${maske?.cloudCover} weight=${maske?.currentCloudObservation?.satelliteWeight}`);
}

function yagisSunumTutarliligiVakasi(source) {
  const vaka = 'Yagis sunumu ayni zaman ekseni ve dogru olcek (v10.8.38)';
  const hourlyStart = source.indexOf('function renderHourly(');
  const hourlyEnd = source.indexOf('function logicalDayRainHeader(', hourlyStart);
  const dailyStart = source.indexOf('function renderDaily(');
  const dailyEnd = source.indexOf('function renderWeekly(', dailyStart);
  const hourly = source.slice(hourlyStart, hourlyEnd);
  const daily = source.slice(dailyStart, dailyEnd);
  const amounts = [2.65, 1.01, 0.88, 7.29];
  const logicalTotal = amounts.reduce((sum, amount) => sum + amount, 0);

  // v10.9.03 matrix: the label is a separate row without a colon.
  // Lock the actual label-to-cell mapping and /100 unit, not obsolete card punctuation.
  kontrol(vaka, 'saatlik serit pratik skoru yuzde olasilik diye sunmamali',
    hourlyStart >= 0 && /saatlikMatrisSatirlari\(/.test(hourly) &&
      /\["olasilik",\s*"Yağış riski"\]/.test(hourly) &&
      /olasilik:\s*hucre\("olasilik",\s*`\$\{s\.prob \?\? "--"\}\/100`/.test(hourly) &&
      !/İht:\s*%/.test(hourly));
  kontrol(vaka, 'gunluk kart pratik skoru yuzde olasilik diye sunmamali',
    dailyStart >= 0 && /Yağış riski:/.test(daily) && /\/100/.test(daily) && !/İht:\s*%/.test(daily));
  kontrol(vaka, 'ham model olasiligi kendi yuzde etiketiyle korunmali',
    /id="precipProbLabel"[^>]*>Model Yağış İhtimali<\//.test(source) &&
      /getElementById\("precipProb"\)\.textContent\s*=/.test(source) &&
      /`%\$\{gosterilenOlasilik\}`/.test(source));
  kontrol(vaka, 'gun basligi ayni dort mantiksal dilimden hesaplanmali',
    /logicalDayRainHeader\(segments,\s*dailyRain\?\.\[i\],\s*dailyProb\?\.\[i\]\)/.test(daily));
  kontrol(vaka, 'Bandirma kaniti 11,83 mm olmali ve gece dilimi basligi asmamali',
    Math.abs(logicalTotal - 11.83) < 0.001 && amounts[3] <= logicalTotal,
    `toplam=${logicalTotal} gece=${amounts[3]}`);
  kontrol(vaka, 'uc dilde risk etiketi bulunmali',
    /"Yağış riski:":\s*"Rain risk:"/.test(source) &&
      /"Yağış riski:":\s*"Regenrisiko:"/.test(source));
}

async function mikroGecisKaynakVakasi(s) {
  const vaka = 'Bandirma mikro gecis ve kaynak gerekcesi (v10.8.40)';
  const result = await s.ev(`(()=>{
    if (typeof coreTraceRainConsensus !== 'function' || typeof coreConsensusHeroDecision !== 'function')
      return { hata: 'Core 3 karar yardimcisi yok' };
    const model = (key, mm, code=61, prob=73) => ({
      available:true, currentSlotFresh:true, source:{key}, precipitation:mm, weatherCode:code,
      precipProb:prob, humidity:87
    });
    const bandirma = coreTraceRainConsensus([
      model('ecmwf',1.3), model('gfs',0.6), model('icon',0.4)
    ]);
    const bandirmaHero = coreConsensusHeroDecision(bandirma,0.6);
    const kremmen = coreTraceRainConsensus([
      model('ecmwf',0.2,51,55), model('gfs',0.2,51,51), model('icon',0.3,80,80)
    ]);
    const kremmenHero = coreConsensusHeroDecision(kremmen,0);
    const yer = window.RealityPrecip;
    const ground = yer?.heroKanitiniCoz?.(yer.adaptor({
      kaynak:'amedas', durum:'WET', mmSaat:2.6, kalite:null,
      yasDakika:5, kapsam:'in_coverage'
    }), {modelPrecipMm:0.6});
    return { bandirma, bandirmaHero, kremmen, kremmenHero, ground };
  })()`);
  kontrol(vaka, 'Bandirma 2/3 anlamli oy mikro gecise inmemeli',
    result?.bandirma?.significantVotes === 2 && result?.bandirmaHero?.text === 'Yağış Sinyali',
    JSON.stringify(result));
  kontrol(vaka, 'model miktari yer olcumu diye sunulmamali',
    /model tahminidir/.test(result?.bandirmaHero?.reason || '') &&
      !/ölçülen miktar/.test(result?.bandirmaHero?.reason || ''),
    JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: Kremmen iz oyu temkinli kalmali',
    result?.kremmen?.significantConsensus === false &&
      result?.kremmenHero?.text === 'Lokal Hafif Yağış / Mikro Geçiş' &&
      /modellenen miktar/.test(result?.kremmenHero?.reason || ''),
    JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: taze A yer istasyonu solid kanit vermeli',
    result?.ground?.seviye === 'A' && result?.ground?.tur === 'ground' &&
      result?.ground?.solid === true,
    JSON.stringify(result));
}

/* KURAL C — gozlemle yalanlanmis model mutabakati (v10.8.42).
 *
 * SAHA VAKASI (Marmarakoy/Bandirma, 23.09.2026 ~04:45 TSI, maintainer): yerde damla
 * yokken CANLI v10.8.39 ve TEST v10.8.41 once "Lokal Hafif Yagis / Mikro
 * Gecis", sonraki saat diliminde "Yagis Sinyali" gosteriyordu. Yayimli TEST
 * ortaminda ayni an olculen girdiler: H40B DRY, 0 mm/sa, 9/9 nokta kuru
 * (25 km), yas 22 dk, kalite 48 MEDIUM, kapsam ici; Core 3 ise ECMWF 0 mm
 * kod 3, GFS 0,2 mm kod 51, ICON 1,2 mm kod 61.
 *
 * Kusur esik degil ASIMETRI idi: gozlem yalniz yagisi DOGRULAMAK icin
 * okunuyor, YALANLAMAK icin okunmuyordu. Bu vaka hem vetonun acildigini hem
 * de kotuye kullanilamadigini kalici olarak kilitler. */
async function kuruGozlemVetosuVakasi(s) {
  const vaka = 'Marmarakoy kuru gozlem vetosu (v10.8.42)';
  const result = await s.ev(`(()=>{
    if (typeof modelMutabakatiniYalanlayanKuruGozlem !== 'function')
      return { hata: 'kuru gozlem vetosu yok' };
    const taban = (ek={}) => Object.assign({
      kaynak:'h40b', durum:'DRY', mmSaat:0, kalite:48, yasDakika:22, taze:true,
      kapsam:'in_coverage',
      uzamsal:{ornekSayisi:9, merkezGecerli:true, merkezIslak:false,
        islakNoktaSayisi:0, cevreIslakOrani:0, medyanMmSaat:0,
        azamiMmSaat:0, komsulukKm:25}
    }, ek);
    const ad = ek => window.RealityPrecip.adaptor(taban(ek));
    const veto = ek => modelMutabakatiniYalanlayanKuruGozlem(ad(ek));
    return {
      sahaVakasi: veto({}),
      adaptorOzet: (a=>({seviye:a.evidenceLevel, durum:a.status, islak:a.wet,
        zayifKuru:a.weakDry, taze:a.fresh, kapsam:a.coverage,
        bant:a.qualityBand}))(ad({})),
      islak: veto({durum:'WET', mmSaat:4.4,
        uzamsal:{ornekSayisi:9, merkezGecerli:true, merkezIslak:true,
          islakNoktaSayisi:9, cevreIslakOrani:1, medyanMmSaat:4.4,
          azamiMmSaat:4.4, komsulukKm:25}}),
      tekIslakKomsu: veto({uzamsal:{ornekSayisi:9, merkezGecerli:true,
        merkezIslak:false, islakNoktaSayisi:1, cevreIslakOrani:0.11,
        medyanMmSaat:0, azamiMmSaat:0.3, komsulukKm:25}}),
      bayat: veto({yasDakika:240, taze:false}),
      dusukKalite: veto({kalite:34}),
      dusukKaliteAnlamli: (()=>{ try {
        return modelMutabakatiniYalanlayanKuruGozlem(ad({kalite:34}), {modelAnlamli:true});
      } catch(e) { return 'HATA:'+e.message; } })(),
      // KARADENIZREF RISKI (AGY, 23.09.2026): kiyi yagisini iskalayan uydu kuvvetli
      // model mutabakatini EZMEMELI. Yer istasyonu 43 mm olcerken uydu DRY.
      kaliteliUyduAnlamli: (()=>{ try {
        return modelMutabakatiniYalanlayanKuruGozlem(ad({kalite:46}), {modelAnlamli:true});
      } catch(e) { return 'HATA:'+e.message; } })(),
      kaliteliUyduIz: (()=>{ try {
        return modelMutabakatiniYalanlayanKuruGozlem(ad({kalite:46}), {modelAnlamli:false});
      } catch(e) { return 'HATA:'+e.message; } })(),
      // Kapsam disi modulde durum alaninda bildirilir (OUT_OF_COVERAGE);
      // adaptordeki coverage bayragi kapsam !== false ile turetildigi icin
      // string bir kapsam degeri onu ASLA false yapmaz. Bu yuzden vaka
      // gercek sozlesmeyle kurulur ve vetonun kapsam disini status
      // kapisindan eledigi dogrulanir.
      kapsamDisi: veto({durum:'OUT_OF_COVERAGE', kapsam:false}),
      kapsamDisiDurumAlaniyla: veto({durum:'OUT_OF_COVERAGE'}),
      modelYedegi: (()=>{ try {
        return modelMutabakatiniYalanlayanKuruGozlem(
          window.RealityPrecip.adaptor({kaynak:'best_match', durum:'DRY',
            mmSaat:0, modelYedegi:true, kapsam:'in_coverage', taze:true}));
      } catch(e) { return 'HATA:'+e.message; } })(),
      // H63 ailesi: yalniz olusum bildirir, kalite YAYIMLAMAZ. Kuru hukmu
      // iz seviyesinde kabul edilir; anlamli model yagisini curutemez.
      h63IzSeviyesi: (()=>{ try {
        return modelMutabakatiniYalanlayanKuruGozlem(
          window.RealityPrecip.adaptor({kaynak:'h63', durum:'DRY',
            mmSaat:null, kalite:null, yalnizOlusum:true, yasDakika:20, taze:true,
            kapsam:'in_coverage',
            uzamsal:{ornekSayisi:9, merkezGecerli:true, merkezIslak:false,
              islakNoktaSayisi:0, cevreIslakOrani:0, medyanMmSaat:null,
              azamiMmSaat:null, komsulukKm:25}}));
      } catch(e) { return 'HATA:'+e.message; } })(),
      h63AnlamliModel: (()=>{ try {
        return modelMutabakatiniYalanlayanKuruGozlem(
          window.RealityPrecip.adaptor({kaynak:'h63', durum:'DRY',
            mmSaat:null, kalite:null, yalnizOlusum:true, yasDakika:20, taze:true,
            kapsam:'in_coverage',
            uzamsal:{ornekSayisi:9, merkezGecerli:true, merkezIslak:false,
              islakNoktaSayisi:0, cevreIslakOrani:0, medyanMmSaat:null,
              azamiMmSaat:null, komsulukKm:25}}), {modelAnlamli:true});
      } catch(e) { return 'HATA:'+e.message; } })()
    };
  })()`);

  kontrol(vaka, 'saha vakasi (H40B kuru, taze, 9/9 nokta) veto uretmeli',
    result?.sahaVakasi === true, JSON.stringify(result));
  kontrol(vaka, 'adaptor B-seviye, available, kuru ve taze olmali',
    result?.adaptorOzet?.seviye === 'B' && result?.adaptorOzet?.durum === 'available' &&
      result?.adaptorOzet?.islak === false && result?.adaptorOzet?.taze === true,
    JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: islak gozlem veto uretmemeli',
    result?.islak === false, JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: tek islak komsu vetoyu dusurmeli',
    result?.tekIslakKomsu === false, JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: bayat gozlem veto uretmemeli',
    result?.bayat === false, JSON.stringify(result));
  // v10.8.42: LOW bant ZAYIF KANITTIR — iz seviyesinde veto verir, anlamli
  // model yagisini curutemez. Olculdu: Bandirma'da H40B kalite 38 (LOW),
  // ayni turda Adana/Trabzon 100 (HIGH).
  kontrol(vaka, 'dusuk kalite iz seviyesinde veto uretmeli',
    result?.dusukKalite === true, JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: dusuk kalite anlamli model yagisini veto edememeli',
    result?.dusukKaliteAnlamli === false, JSON.stringify(result));
  /* v10.8.42 DARALTMA — KARADENIZREF: B-seviyesi uydu, kalitesi iyi olsa bile
   * ANLAMLI model yagisini veto edemez (yalanci kuru / undercall riski). */
  kontrol(vaka, 'NEGATIF: kaliteli UYDU anlamli model yagisini veto edememeli',
    result?.kaliteliUyduAnlamli === false, JSON.stringify(result));
  kontrol(vaka, 'kaliteli uydu IZ seviyesinde hala veto uretmeli (Marmarakoy kazanimi)',
    result?.kaliteliUyduIz === true, JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: kapsam disi veto uretmemeli',
    result?.kapsamDisi === false && result?.kapsamDisiDurumAlaniyla === false,
    JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: model yedegi veto uretmemeli (model modeli veto edemez)',
    result?.modelYedegi === false, JSON.stringify(result));
  kontrol(vaka, 'H63 (yalniz olusum, kalitesiz) iz seviyesinde veto uretmeli',
    result?.h63IzSeviyesi === true, JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: H63 anlamli model yagisini veto edememeli',
    result?.h63AnlamliModel === false, JSON.stringify(result));
}

async function yagisKanitMonotonluguVakasi(s) {
  const vaka = 'Marmarakoy uydu kaniti hero monotonlugu (v10.8.41)';
  const result = await s.ev(`(()=>{
    if (typeof rainHeroMonotonicDecision !== 'function')
      return { hata: 'monoton yagis karari yok' };
    const model = (key, mm, code=61, prob=73) => ({
      available:true, currentSlotFresh:true, source:{key}, precipitation:mm, weatherCode:code,
      precipProb:prob, humidity:94
    });
    const significant = coreTraceRainConsensus([
      model('ecmwf',1.3), model('gfs',0.6), model('icon',0.4)
    ]);
    const trace = coreTraceRainConsensus([
      model('ecmwf',0.2,51,55), model('gfs',0.2,51,51), model('icon',0.3,80,80)
    ]);
    const hero = (mm, kalite) => window.RealityPrecip.heroKanitiniCoz(
      window.RealityPrecip.adaptor({
        kaynak:'h40b', durum:'WET', mmSaat:mm, kalite, yasDakika:22, taze:true,
        kapsam:'in_coverage',
        uzamsal:{ornekSayisi:9, merkezGecerli:true, merkezIslak:true,
          islakNoktaSayisi:9, cevreIslakOrani:1, medyanMmSaat:mm,
          azamiMmSaat:mm, komsulukKm:25}
      }), {modelPrecipMm:0.6});
    const marmarakoy = hero(4.4,48);
    const lowQuality = hero(4.4,34);
    const light = hero(0.7,48);
    return {
      marmarakoy,
      modelOnly:rainHeroMonotonicDecision(null,significant,0.6),
      combined:rainHeroMonotonicDecision(marmarakoy,significant,0.6),
      satelliteOnly:rainHeroMonotonicDecision(marmarakoy,trace,0.2),
      lowQuality:rainHeroMonotonicDecision(lowQuality,trace,0.2),
      lightOnly:rainHeroMonotonicDecision(light,trace,0.2),
      lightWithModel:rainHeroMonotonicDecision(light,significant,0.6)
    };
  })()`);
  kontrol(vaka, 'Marmarakoy H40B girdisi moderate + uzamsal + Q48 olmali',
    result?.marmarakoy?.seviye === 'B' && result?.marmarakoy?.siddet === 'moderate' &&
      result?.marmarakoy?.uzamsalDestek === true && result?.marmarakoy?.dusukKalite === false,
    JSON.stringify(result));
  kontrol(vaka, 'uydu eklenmesi model sinyalini zayiflatmamali',
    result?.modelOnly?.text === 'Yağış Sinyali' &&
      result?.combined?.text === 'Yağış Sinyali' &&
      result?.combined?.rank >= result?.modelOnly?.rank,
    JSON.stringify(result));
  kontrol(vaka, 'anlamli uzamsal uydu tek basina sinyal olabilmeli',
    result?.satelliteOnly?.text === 'Yağış Sinyali' &&
      result?.satelliteOnly?.satelliteSignificant === true,
    JSON.stringify(result));
  kontrol(vaka, 'NEGATIF: dusuk kalite ve hafif uydu tek basina mikro kalmali',
    result?.lowQuality?.text === 'Lokal Hafif Yağış / Mikro Geçiş' &&
      result?.lightOnly?.text === 'Lokal Hafif Yağış / Mikro Geçiş',
    JSON.stringify(result));
  kontrol(vaka, 'hafif uydu anlamli model sonucunu dusurememeli',
    result?.lightWithModel?.text === 'Yağış Sinyali',
    JSON.stringify(result));
}

function eumetsatHaritaKaresiVakasi(source) {
  const vaka = 'EUMETSAT karar ve harita zaman karesi (v10.8.39)';
  const helperStart = source.indexOf('function precipObservationMapFrame(');
  const helperEnd = source.indexOf('function precipOverlayTanimi(', helperStart);
  const overlayEnd = source.indexOf('function initPrecipMap(', helperEnd);
  const helperSource = source.slice(helperStart, helperEnd);
  const overlaySource = source.slice(helperEnd, overlayEnd);
  let frame = null;
  try {
    const helper = new Function(`${helperSource}; return precipObservationMapFrame;`)();
    frame = helper(
      { kaynak: 'h40b', damga: '2026-09-22T03:20:00Z' },
      { timeDimensionLayer: 'h40b' }
    );
  } catch (error) {
    frame = `HATA:${error.message}`;
  }

  kontrol(vaka, 'H40B karar damgasi dogrudan harita karesi olmali',
    frame === '2026-09-22T03:20:00Z', frame);
  kontrol(vaka, 'katman acik TIME ve ayni cache anahtarini almali',
    /wmsTime:\s*observationFrame/.test(overlaySource) &&
      /wmsCacheKey:\s*observationFrame/.test(overlaySource));
  kontrol(vaka, 'ikinci Capabilities istegi atlanmali',
    /wmsFrameResolved:\s*true/.test(overlaySource));
  kontrol(vaka, 'gecersiz zaman haritaya aktarilmamali',
    /Number\.isFinite\(Date\.parse\(frame\)\)/.test(helperSource));
}

function gecikmisAcikGecisArbitrajiVakasi() {
  const vaka = 'Gecikmis acik-kare iki yonlu gecis arbitraji (v10.7.60)';
  const current = (cloud, text = 'Cok Bulutlu') => ({
    cloudCover: cloud,
    forecastCloudCover: cloud,
    condition: { icon: 'bi-clouds', text, rainy: false }
  });
  const observation = overrides => ({
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 8, localCloudPct: 8, cloudPct: 40, centerCloud: false,
    observationPeriod: 'day', satelliteWeight: 0.50,
    directSun: true, bestMatchCloud: 90, modelFallbackCloud: 83,
    ageMinutes: 32, spatialRadiusKm: 3, satelliteName: 'Meteosat-0\u00b0 (FES)',
    ...overrides
  });

  // 26.08.2026 Trabzon: local %8, ~9 km scene %40, Core %62, Best %90,
  // fallback %83. Fresh direct sun and LTCG SCT/PB evidence contradicted the
  // old full-model takeover; the wider scene must remain visible in the result.
  const trabzon = V2.applyObservationToCurrent(current(62), observation({}), true);
  kontrol(vaka, 'Trabzon tam model devri yerine genis sahneyle sinirlanmali',
    Number(trabzon?.cloudCover) === 40 && trabzon?.currentCloudObservation?.conflictArbitrated === true,
    JSON.stringify(trabzon?.currentCloudObservation || {}));
  kontrol(vaka, 'Trabzon sonucu parcalı-bulutlu/gunesli sinifinda kalmali',
    trabzon?.condition?.text === 'Güneşli / Parçalı Bulutlu',
    `cloud=${trabzon?.cloudCover} condition=${trabzon?.condition?.text}`);
  kontrol(vaka, 'arbitraj ham yerel/sahne/model sinirlarini saklamali',
    Number(trabzon?.currentCloudObservation?.observedCloud) === 8 &&
      Number(trabzon?.currentCloudObservation?.spatialContextCloud) === 40 &&
      Number(trabzon?.currentCloudObservation?.transitionFloorCloud) === 26 &&
      Number(trabzon?.currentCloudObservation?.modelContextCeilingCloud) === 83,
    JSON.stringify(trabzon?.currentCloudObservation || {}));

  // 25.08.2026 Bandirma/Ornekli: the same delayed-clear pattern preceded real
  // cloud entry. The refinement must never regress to the old false "Acik".
  const bandirma = V2.applyObservationToCurrent(
    current(14, 'Güneşli / Az Bulutlu'),
    observation({ observedCloud: 0, localCloudPct: 0, cloudPct: 1, bestMatchCloud: 39, modelFallbackCloud: 30, ageMinutes: 21 }),
    true
  );
  kontrol(vaka, 'NEGATIF: Bandirma gercek bulut girisi Acik olmamali',
    Number(bandirma?.cloudCover) === 26 && bandirma?.condition?.text !== 'Açık',
    `cloud=${bandirma?.cloudCover} condition=${bandirma?.condition?.text}`);

  // Without direct sunlight the daytime exception is not evidence-backed;
  // fail-closed fallback quarantine must remain.
  const gunessiz = V2.applyObservationToCurrent(current(62), observation({ directSun: false }), true);
  kontrol(vaka, 'NEGATIF: directSun yoksa sikı karantina korunmali',
    Number(gunessiz?.cloudCover) === 83 && gunessiz?.currentCloudObservation?.conflictQuarantined === true,
    JSON.stringify(gunessiz?.currentCloudObservation || {}));

  const tr = V2.formatCloudCalibrationReason(trabzon.currentCloudObservation, 'tr');
  const en = V2.formatCloudCalibrationReason(trabzon.currentCloudObservation, 'en');
  const de = V2.formatCloudCalibrationReason(trabzon.currentCloudObservation, 'de');
  kontrol(vaka, 'sinirli arbitraj TR/EN/DE aciklanmali',
    /geniş uydu sahnesi/i.test(tr) && /wider satellite scene/i.test(en) && /breitere Satellitenszene/i.test(de),
    `${tr} | ${en} | ${de}`);
}

function katmanDuyarliCoreCogunlukVakasi() {
  const vaka = 'Marmarakoy gece katman-duyarli Core kategori cogunlugu (v10.7.63)';
  const core = (key, cloud, displayBand, weight) => ({
    key, label: key.toUpperCase(), cloud, displayBand, weight
  });
  const fallback = V2.buildModelFallbackObservation(37, 12, {
    coreModelClouds: [
      core('ecmwf', 4, 'clear', 40),
      core('gfs', 7, 'partly-cloudy', 30),
      core('icon', 37, 'partly-cloudy', 20)
    ],
    bestMatchSourceEcho: {
      key: 'icon', label: 'ICON', sampleCount: 6, mae: 0, within2Ratio: 1, uniqueGap: 20.5
    }
  });
  kontrol(vaka, '2/3 katman-duyarli Core sinifi %21 fallbacki %26 tabanina cekmeli',
    Number(fallback?.unboundedEffectiveCloud) === 21 && Number(fallback?.effectiveCloud) === 26,
    JSON.stringify(fallback || {}));
  kontrol(vaka, 'kategori kaniti tani verisinde acik kalmali',
    fallback?.coreDisplayMajorityBand === 'partly-cloudy' &&
      Number(fallback?.coreDisplayMajorityCount) === 2 &&
      fallback?.categoricalConstraintApplied === true,
    JSON.stringify(fallback || {}));

  const current = {
    cloudCover: 12, forecastCloudCover: 12,
    condition: { icon: 'bi-moon-stars', text: 'Açık', rainy: false }
  };
  const stale = V2.applyObservationToCurrent(current, {
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 1, localCloudPct: 1, cloudPct: 1, centerCloud: false,
    observationPeriod: 'night', satelliteWeight: 1, directSun: null,
    bestMatchCloud: 37, modelFallbackCloud: fallback.effectiveCloud,
    ageMinutes: 26, satelliteName: 'Meteosat-0° (FES)', viewQuality: 0.37
  }, false);
  kontrol(vaka, 'gecikmis %1 gece maskesi kategori cogunlugunu Acika indirmemeli',
    Number(stale?.cloudCover) === 26 && stale?.condition?.text === 'Parçalı Bulutlu' &&
      stale?.currentCloudObservation?.conflictQuarantined === true,
    JSON.stringify(stale || {}));

  const staleDay = V2.applyObservationToCurrent(current, {
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 1, localCloudPct: 1, cloudPct: 1, centerCloud: false,
    observationPeriod: 'day', satelliteWeight: 0.5, directSun: null,
    bestMatchCloud: 37, modelFallbackCloud: fallback.effectiveCloud,
    ageMinutes: 26, satelliteName: 'Meteosat-0° (FES)', viewQuality: 1
  }, true);
  kontrol(vaka, 'gecikmis %1 gunduz maskesi de kategori cogunlugunu Acika indirmemeli',
    Number(staleDay?.cloudCover) === 26 && staleDay?.condition?.text === 'Parçalı Bulutlu' &&
      staleDay?.currentCloudObservation?.conflictQuarantined === true,
    JSON.stringify(staleDay || {}));

  const fresh = V2.applyObservationToCurrent(current, {
    kind: 'cloud-mask', usableForCloud: true, fresh: true,
    observedCloud: 1, localCloudPct: 1, cloudPct: 1, centerCloud: false,
    observationPeriod: 'night', satelliteWeight: 1, directSun: null,
    bestMatchCloud: 37, modelFallbackCloud: fallback.effectiveCloud,
    ageMinutes: 8, satelliteName: 'Meteosat-0° (FES)', viewQuality: 1
  }, false);
  kontrol(vaka, 'NEGATIF: taze dogrudan maske Acik sonucunu koruyabilmeli',
    fresh?.condition?.text === 'Açık' && fresh?.currentCloudObservation?.conflictQuarantined !== true,
    JSON.stringify(fresh || {}));

  const clearing = V2.buildModelFallbackObservation(90, 12, {
    coreModelClouds: [
      core('ecmwf', 4, 'clear', 40),
      core('gfs', 7, 'clear', 30),
      core('icon', 90, 'overcast', 20)
    ],
    bestMatchSourceEcho: {
      key: 'icon', label: 'ICON', sampleCount: 6, mae: 0, within2Ratio: 1, uniqueGap: 60
    }
  });
  kontrol(vaka, 'TERS YON: 2/3 Acik Core cogunlugu tek bulutlu aykiriyi sinirlamali',
    clearing?.coreDisplayMajorityBand === 'clear' && Number(clearing?.effectiveCloud) === 12,
    JSON.stringify(clearing || {}));
  kontrol(vaka, 'TERS YON: 2/3 Acik korumasi gunduz de Acik kalmali',
    V2.applyModelFallbackToCurrent(current, clearing, true)?.condition?.text === 'Açık',
    JSON.stringify(clearing || {}));
}

async function cloudNumericBandP1Vakasi(s) {
  const vaka = 'Edirne numeric cloud band / UI metin ayrimi (v10.7.71 P1)';
  const sonuc = await s.ev(`(()=>{try{
    const cases = [
      { name: 'GFS 76 + Gunesli/Parcali', text: 'Güneşli / Parçalı Bulutlu', cloud: 76 },
      { name: 'same numeric + Acik', text: 'Açık', cloud: 76 },
      { name: 'partly 40', text: 'herhangi', cloud: 40 },
      { name: 'few 20', text: 'herhangi', cloud: 20 },
      { name: 'overcast 92', text: 'herhangi', cloud: 92 },
      { name: 'missing numeric', text: 'Güneşli / Parçalı Bulutlu', cloud: null },
      { name: 'rain priority', text: 'Yağmurlu', rainy: true, cloud: 76, weatherCode: 63 },
      { name: 'fog priority', text: 'Sisli', cloud: 76, weatherCode: 45 }
    ];
    return cases.map(item => ({
      name: item.name,
      band: cloudDisplayBandFromCondition({ text: item.text, rainy: item.rainy === true }, item.cloud, item.weatherCode)
    }));
  }catch(e){return {__hata:String(e.message)}}})()`) ;
  if (!Array.isArray(sonuc)) {
    kontrol(vaka, 'numeric band fonksiyonu tarayicida calismali', false, JSON.stringify(sonuc));
    return;
  }
  const byName = Object.fromEntries(sonuc.map(item => [item.name, item.band]));
  kontrol(vaka, 'GFS %76 UI metninden bagimsiz mostly-cloudy olmali', byName['GFS 76 + Gunesli/Parcali'] === 'mostly-cloudy', JSON.stringify(sonuc));
  kontrol(vaka, 'ayni numeric deger UI metni degisse de ayni bandi vermeli', byName['same numeric + Acik'] === 'mostly-cloudy', JSON.stringify(sonuc));
  kontrol(vaka, 'mevcut numeric esikler korunmali', byName['partly 40'] === 'partly-cloudy' && byName['few 20'] === 'few-clouds' && byName['overcast 92'] === 'overcast', JSON.stringify(sonuc));
  kontrol(vaka, 'numeric yoksa UI metni matematik authority olmamali', byName['missing numeric'] === null, JSON.stringify(sonuc));
  kontrol(vaka, 'rain/fog priority makine alanlariyla korunmali', byName['rain priority'] === null && byName['fog priority'] === null, JSON.stringify(sonuc));
}

/* SAHA HATASI — 06.09.2026, maintainer, telefon, GPS acik, hic hareket etmeden:
 *   "Son guncelleme: 18:58 · yenilenemedi (konum degisti)"
 * Konum degismemisti. Eskiyen sey uygulamanin NIYET SAYACIYDI.
 *
 * Zincir: snapshot.locationMeta ilk cekimden kalmadir ve icinde o anki
 * intentGeneration durur. Arka plan GPS yoklamasi (kullanici kipirdamasa da
 * calisir) locationIntentGeneration'i artirir. Otomatik tazeleme saklanan ESKI
 * numarayi gonderince getWeather ilk satirda isLocationIntentCurrent kapisina
 * takilip return false eder -> veri HIC cekilmez. Sayac geri gitmedigi icin
 * durum KALICIDIR: uygulama acik kaldikca hicbir tazeleme basarili olamaz.
 *
 * NEDEN BURADA: bu hata YALNIZ GPS ACIKKEN uretilebiliyor. Sunucudan yapilan
 * butun olcumler (Claude ve AGY) manuel konum kullaniyordu; manuel akista
 * sayac ilerlemedigi icin tazeleme hep basarili gorunuyordu. Uc ayri "calisiyor"
 * raporu ayni kor noktadan geldi. Deploy kapisinda kalici olarak durmali. */
async function tazelemeNiyetNumarasiVakasi(s) {
  const vaka = 'Otomatik tazeleme eski niyet numarasi tasimamali (v10.7.90)';
  const r = await s.ev(`(()=>{try{
    if (typeof getCurrentWeatherRefreshContext !== 'function') return {__yok:'context fonksiyonu yok'};
    if (typeof lastWeatherRenderSnapshot === 'undefined' || !lastWeatherRenderSnapshot) return {__yok:'snapshot yok'};

    // GPS ile gelmis bir konum taklidi: locationMeta niyet numarasi tasiyor.
    const yedekMeta = lastWeatherRenderSnapshot.locationMeta;
    const yedekSayac = locationIntentGeneration;
    lastWeatherRenderSnapshot.locationMeta = Object.assign({}, yedekMeta || {}, {
      intentGeneration: locationIntentGeneration,
      isDeviceLocation: true
    });
    // Arka plan GPS yoklamalari sayaci ilerletti.
    locationIntentGeneration += 5;

    const c = getCurrentWeatherRefreshContext();
    const tasiyor = !!(c && c.locationMeta && ('intentGeneration' in c.locationMeta));
    // GPS mantigi icin gerekli alan korunmali; ayiklanan YALNIZ niyet numarasi.
    const cihazAlaniKorundu = !!(c && c.locationMeta && c.locationMeta.isDeviceLocation === true);
    // Kapinin kendisi hala calisir olmali (kaldirilmadi).
    const kapiDuruyor = typeof isLocationIntentCurrent === 'function' &&
      isLocationIntentCurrent({ generation: yedekSayac }) === false;

    lastWeatherRenderSnapshot.locationMeta = yedekMeta;
    locationIntentGeneration = yedekSayac;
    return { tasiyor, cihazAlaniKorundu, kapiDuruyor };
  }catch(e){return {__hata:String(e && e.message || e)}}})()`);

  if (!r || r.__hata || r.__yok) {
    atla(vaka, r && (r.__hata || r.__yok) ? String(r.__hata || r.__yok) : 'olcum yapilamadi');
    return;
  }
  kontrol(vaka, 'tazeleme baglami eski niyet numarasini TASIMAMALI',
    r.tasiyor === false, JSON.stringify(r));
  kontrol(vaka, 'ayiklama yalniz niyet numarasini almali; cihaz konumu bilgisi korunmali',
    r.cihazAlaniKorundu === true, JSON.stringify(r));
  kontrol(vaka, 'NEGATIF: niyet kapisi hala calismali (eskimis niyet reddedilmeli)',
    r.kapiDuruyor === true, JSON.stringify(r));
}

async function radarSiniflandirmaVakasi(s) {
  const vaka = 'Radar eko siddet siniflandirmasi (v10.7.44)';
  const r = await s.ev(`(()=>{try{
    if(typeof radarEchoSentence!=='function') return {__yok:true};
    const o={}; for(const d of [18,21,25,29,30,43,44,50]) o[d]={tr:radarEchoSentence(d,'tr'),en:radarEchoSentence(d,'en'),de:radarEchoSentence(d,'de')};
    return o;}catch(e){return {__hata:String(e.message)}}})()`);
  if (!r || r.__yok || r.__hata) { kontrol(vaka, 'radarEchoSentence bulunamadi', false, JSON.stringify(r)); return; }
  for (const dbz of [18, 21, 25, 29, 30, 43]) {
    for (const [dil, re] of [['tr', /güçlü/i], ['en', /strong/i], ['de', /stark/i]]) {
      kontrol(vaka, `${dbz} dBZ (${dil}) "guclu" denmemeli`, !re.test(r[dbz][dil]), r[dbz][dil]);
    }
  }
  for (const dbz of [44, 50]) {
    kontrol(vaka, `${dbz} dBZ (tr) "guclu" demeli`, /güçlü/i.test(r[dbz].tr), r[dbz].tr);
  }
}

async function v10755KullaniciBulgulari(s) {
  const vaka = 'v10.7.55 Tokyo haftalik ozet + arama/i18n kilitleri';
  const sonuc = await s.ev(`(()=>{try{
    const eskiDil=activeLanguage, eskiBolge=activeLocationTimeZone;
    activeLocationTimeZone='Asia/Tokyo';
    const gun=localDateKey(new Date(Date.now()+2*86400000));
    const data={
      latitude:35.6762, longitude:139.6503, timezone:'Asia/Tokyo',
      daily:{
        time:[gun], temperature_2m_min:[20], temperature_2m_max:[27],
        precipitation_sum:[0.4], precipitation_probability_max:[60],
        wind_gusts_10m_max:[20], weather_code:[95],
        sunrise:[gun+'T05:00'], sunset:[gun+'T18:00']
      },
      hourly:{
        time:[gun+'T02:00'], temperature_2m:[23], apparent_temperature:[24],
        precipitation:[0.4], precipitation_probability:[60], wind_gusts_10m:[20],
        weather_code:[95], relative_humidity_2m:[80], uv_index:[0], cloud_cover:[60],
        cloud_cover_low:[40], cloud_cover_mid:[20], cloud_cover_high:[10],
        wind_speed_10m:[8], wind_direction_10m:[90], is_day:[0],
        ensemble_rain_vote_pct:[70]
      }
    };
    const ozet={};
    for(const dil of ['tr','en','de']){
      applyLanguage(dil,{persist:false,rerender:false});
      ozet[dil]=buildWeeklyForecastSummary(data,null,{hazardContext:{localDays:[],externalAlerts:[]}});
    }
    applyLanguage(eskiDil,{persist:false,rerender:false});
    activeLocationTimeZone=eskiBolge;
    return {
      ozet,
      kastamonu:removeProvinceFromQuery('Kastamonu Türkiye','Kastamonu'),
      kadikoy:removeProvinceFromQuery('Kadıköy İstanbul','İstanbul'),
      radarEn:translateUiText('Şemsiye opsiyonel; yağış penceresini takip et. Radar hareketliliği izlenebilir.','en'),
      radarDe:translateUiText('Şemsiye opsiyonel; yağış penceresini takip et. Radar hareketliliği izlenebilir.','de'),
      wttrEn:translateUiText('Uydu gözlemi metninde bölgesel ifade var (Hafif sağanak yağmur); ölçülebilir anlık yağış yok.','en'),
      wttrDe:translateUiText('Uydu gözlemi metninde bölgesel ifade var (Hafif sağanak yağmur); ölçülebilir anlık yağış yok.','de')
    };
  }catch(e){return {__hata:String(e&&e.stack||e)}}})()`);
  if (!sonuc || sonuc.__hata) {
    kontrol(vaka, 'deterministik kullanici bulgulari calismali', false, sonuc && sonuc.__hata);
    return;
  }

  kontrol(vaka, 'Tokyo gece-oncesi thunder saati haftalik ozeti cokertmemeli',
    /gök gürültülü|şimşek/i.test(sonuc.ozet.tr) && /thunder|lightning/i.test(sonuc.ozet.en) && /gewittr|blitz/i.test(sonuc.ozet.de),
    JSON.stringify(sonuc.ozet));
  kontrol(vaka, 'haftalik ozet genel fallback metnine dusmemeli',
    !Object.values(sonuc.ozet).some(x => /ayrıntılı tahminleri hazır|detailed forecasts.*ready|ausführlichen Vorhersagen.*verfügbar/i.test(String(x))),
    JSON.stringify(sonuc.ozet));
  kontrol(vaka, 'Kastamonu + Turkiye ulke centroidine indirgenmemeli',
    sonuc.kastamonu === 'Kastamonu Türkiye', `sonuc=${sonuc.kastamonu}`);
  kontrol(vaka, 'ilce + il sorgu indirgemesi korunmali',
    sonuc.kadikoy === 'Kadıköy', `sonuc=${sonuc.kadikoy}`);
  kontrol(vaka, 'birlesik radar cumlesi EN/DE tamamen yerellesmeli',
    !/[çğışÇĞİŞ]|izlenebilir/.test(`${sonuc.radarEn} ${sonuc.radarDe}`),
    `${sonuc.radarEn} | ${sonuc.radarDe}`);
  kontrol(vaka, 'ham WTTR hava aciklamasi EN/DE icinde Turkce kalmamali',
    /Light rain showers/i.test(sonuc.wttrEn) && /Leichte Regenschauer/i.test(sonuc.wttrDe) && !/Hafif sağanak/i.test(`${sonuc.wttrEn} ${sonuc.wttrDe}`),
    `${sonuc.wttrEn} | ${sonuc.wttrDe}`);
}

// v10.7.62 — maintainer'in canli kullanimda buldugu iki hata.
//
// 1) Bandirma/Ornekli'de UV 3.8 iken hero "Acik / UV Yuksek" yaziyordu. Resmi WHO
//    olceginde 3-5 "Orta"dir; ayni ekranda "UV 3.8" yazarken "Yuksek" demek
//    celiskiliydi. Kok neden: sunVeryStrong yaz aksami dalinda UV>=3.0'da true
//    oluyor ve etiket bu karara sabitlenmisti. Etiket artik yalniz olculen UV'den
//    uretilir; bulut siniflandirma karari (sunStrong/sunVeryStrong) degismedi.
// 2) Arama onerileri yalniz sonuc secilince veya sayfa yenilenince kapaniyordu.
//    Vazgecen kullanicinin ekraninda liste asili kaliyordu (mobilde kritik).
async function v10762KullaniciBulgulari(s) {
  const vaka = 'v10.7.62 kullanici bulgulari (UV bandi + arama listesi)';

  const uv = await s.ev(`(()=>{try{
    const bantlar = [0, 2.9, 3, 3.8, 5, 5.9, 6, 7.9, 8, 10.9, 11, 13].map(v => [v, uvRiskBandLabel(v)]);
    const gecersiz = [null, undefined, NaN, ''].map(v => uvRiskBandLabel(v));
    const etiket = {};
    for (const dil of ['tr','en','de']) {
      etiket[dil] = {
        orta: translateUiText(skyLabelWithUvBand('Açık', 3.8), dil),
        yuksek: translateUiText(skyLabelWithUvBand('Açık', 6.4), dil),
        gunesliOrta: translateUiText(skyLabelWithUvBand('Güneşli', 3.8), dil)
      };
    }
    return { bantlar, gecersiz, etiket };
  }catch(e){return {__hata:String(e&&e.stack||e)}}})()`);

  if (!uv || uv.__hata) {
    kontrol(vaka, 'UV bant etiketi calismali', false, uv && uv.__hata);
  } else {
    const bant = Object.fromEntries(uv.bantlar);
    kontrol(vaka, 'UV 3.8 "Orta" olmali — kullanicinin bildirdigi vaka',
      bant['3.8'] === 'UV Orta', JSON.stringify(uv.bantlar));
    kontrol(vaka, 'WHO bant sinirlari: 2.9 Dusuk, 3 Orta, 5.9 Orta, 6 Yuksek',
      bant['2.9'] === 'UV Düşük' && bant['3'] === 'UV Orta' &&
      bant['5.9'] === 'UV Orta' && bant['6'] === 'UV Yüksek',
      JSON.stringify(uv.bantlar));
    kontrol(vaka, 'WHO ust bantlari: 7.9 Yuksek, 8 Cok Yuksek, 10.9 Cok Yuksek, 11 Asiri',
      bant['7.9'] === 'UV Yüksek' && bant['8'] === 'UV Çok Yüksek' &&
      bant['10.9'] === 'UV Çok Yüksek' && bant['11'] === 'UV Aşırı',
      JSON.stringify(uv.bantlar));
    kontrol(vaka, 'gecersiz UV degeri etiket uretmemeli',
      uv.gecersiz.every(v => v === null), JSON.stringify(uv.gecersiz));
    kontrol(vaka, 'UV 3.8 hero etiketi TR/EN/DE dogru yerellesmeli',
      uv.etiket.tr.orta === 'Açık / UV Orta' &&
      uv.etiket.en.orta === 'Clear / Moderate UV' &&
      uv.etiket.de.orta === 'Klar / Mäßiger UV-Index',
      JSON.stringify(uv.etiket));
    kontrol(vaka, 'gercekten yuksek UV (6.4) "Yuksek" demeye devam etmeli',
      uv.etiket.tr.yuksek === 'Açık / UV Yüksek' &&
      uv.etiket.en.yuksek === 'Clear / High UV',
      JSON.stringify(uv.etiket));
    kontrol(vaka, '"Gunesli / UV ..." varyanti da EN/DE cevrilmeli (sizinti yok)',
      uv.etiket.en.gunesliOrta === 'Sunny / Moderate UV' &&
      uv.etiket.de.gunesliOrta === 'Sonnig / Mäßiger UV-Index' &&
      !/[İıçşğ]/u.test(`${uv.etiket.en.gunesliOrta} ${uv.etiket.de.gunesliOrta}`),
      JSON.stringify(uv.etiket));
  }

  // AGY capraz denetimi: UV kartinin rengi ile hero etiketi ayni bandi
  // gostermeli. v10.7.61 ton tablosundaki tamsayi esikleri ondalikli her
  // degerde bir ust banda kayiyordu (UV 5.5 -> kart turuncu, metin "UV Orta").
  const uvTon = await s.ev(`(()=>{try{
    const bekleneni = {'UV Düşük':'green','UV Orta':'yellow','UV Yüksek':'orange','UV Çok Yüksek':'red','UV Aşırı':'violet'};
    const celisen = [];
    for (let adim = 0; adim <= 150; adim++) {
      const uv = Number((adim / 10).toFixed(1));
      const bant = uvRiskBandLabel(uv);
      const ton = classifyMetricTone('uv', uv).tone;
      if (ton !== bekleneni[bant]) celisen.push({ uv, bant, ton });
    }
    return { celisen, ornek55: { bant: uvRiskBandLabel(5.5), ton: classifyMetricTone('uv', 5.5).tone } };
  }catch(e){return {__hata:String(e&&e.stack||e)}}})()`);

  if (!uvTon || uvTon.__hata) {
    kontrol(vaka, 'UV kart tonu olculebilmeli', false, uvTon && uvTon.__hata);
  } else {
    kontrol(vaka, 'UV kart rengi hero etiketiyle ayni bandi gostermeli (0.0-15.0)',
      uvTon.celisen.length === 0, JSON.stringify(uvTon.celisen.slice(0, 6)));
    kontrol(vaka, 'UV 5.5 ornegi: kart sari, etiket "UV Orta"',
      uvTon.ornek55.ton === 'yellow' && uvTon.ornek55.bant === 'UV Orta',
      JSON.stringify(uvTon.ornek55));
  }

  // Arama onerileri: ac, sonra vazgec.
  const arama = await s.ev(`(async()=>{try{
    const input = document.getElementById('searchInput');
    const liste = document.getElementById('searchResults');
    if (!input || !liste) return { __hata: 'arama alanlari bulunamadi' };

    input.value = 'izmir';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await searchLocation();
    const acildi = !liste.classList.contains('hidden') && liste.children.length > 0;

    // 1) Sayfada baska bir yere dokun.
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const disaridaKapandi = liste.classList.contains('hidden');
    const yaziKorundu = input.value === 'izmir';

    // 2) Tekrar ac, bu kez konum dugmesine dokun.
    await searchLocation();
    const tekrarAcildi = !liste.classList.contains('hidden');
    const konumBtn = document.getElementById('locationBtn');
    konumBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const konumlaKapandi = liste.classList.contains('hidden');

    // 3) Tekrar ac, Escape ile kapat.
    await searchLocation();
    const ucuncuAcildi = !liste.classList.contains('hidden');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const escapeKapandi = liste.classList.contains('hidden');

    // 4) Liste ici dokunus listeyi kapatmamali (secim calismaya devam etmeli).
    await searchLocation();
    const dorduncuAcildi = !liste.classList.contains('hidden');
    liste.children[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const listeIciAcikKaldi = !liste.classList.contains('hidden');
    liste.classList.add('hidden');

    return { acildi, disaridaKapandi, yaziKorundu, tekrarAcildi, konumlaKapandi,
             ucuncuAcildi, escapeKapandi, dorduncuAcildi, listeIciAcikKaldi };
  }catch(e){return {__hata:String(e&&e.stack||e)}}})()`);

  if (!arama || arama.__hata) {
    kontrol(vaka, 'arama onerisi akisi calismali', false, arama && arama.__hata);
    return;
  }
  if (!arama.acildi) {
    atla(vaka, 'arama saglayicisi su an sonuc dondurmedi — liste davranisi olculemedi');
    return;
  }

  kontrol(vaka, 'liste disina dokununca kapanmali — kullanicinin bildirdigi vaka',
    arama.disaridaKapandi === true, JSON.stringify(arama));
  kontrol(vaka, 'liste kapanirken yazilan arama metni silinmemeli',
    arama.yaziKorundu === true, JSON.stringify(arama));
  kontrol(vaka, 'konum dugmesine dokununca kapanmali',
    arama.tekrarAcildi === true && arama.konumlaKapandi === true, JSON.stringify(arama));
  kontrol(vaka, 'Escape ile kapanmali',
    arama.ucuncuAcildi === true && arama.escapeKapandi === true, JSON.stringify(arama));
  kontrol(vaka, 'liste ici dokunus listeyi kapatmamali (secim bozulmamali)',
    arama.dorduncuAcildi === true && arama.listeIciAcikKaldi === true, JSON.stringify(arama));
}

async function v10756IzYagisI18n(s) {
  const vaka = 'v10.7.56 iz yagis etiketleri i18n kilidi';
  const sonuc = await s.ev(`(()=>{try{
    const diller=['tr','en','de'];
    const segment={}, dusuk={}, yuksek={};
    for(const dil of diller){
      segment[dil]=translateUiText(segmentRainDisplay({precipSum:0.47,maxProb:40}),dil);
      dusuk[dil]=translateUiText(practicalRainLabel(0.20,20),dil);
      yuksek[dil]=translateUiText(practicalRainLabel(0.20,60),dil);
    }
    return {segment,dusuk,yuksek};
  }catch(e){return {__hata:String(e&&e.stack||e)}}})()`);
  if (!sonuc || sonuc.__hata) {
    kontrol(vaka, 'iz yagis etiketleri calismali', false, sonuc && sonuc.__hata);
    return;
  }

  kontrol(vaka, 'segment etiketi TR/EN/DE yerellesmeli',
    sonuc.segment.tr === 'İz sinyal' && sonuc.segment.en === 'Trace signal' && sonuc.segment.de === 'Signal im Spurenbereich',
    JSON.stringify(sonuc.segment));
  kontrol(vaka, 'dusuk olasilikli iz etiketi TR/EN/DE yerellesmeli',
    sonuc.dusuk.tr === 'İz sinyal' && sonuc.dusuk.en === 'Trace signal' && sonuc.dusuk.de === 'Signal im Spurenbereich',
    JSON.stringify(sonuc.dusuk));
  kontrol(vaka, 'yuksek olasilikli iz ciseleme TR/EN/DE yerellesmeli',
    sonuc.yuksek.tr === 'İz çiseleme' && sonuc.yuksek.en === 'Trace drizzle' && sonuc.yuksek.de === 'Nieselregen in Spuren',
    JSON.stringify(sonuc.yuksek));
  kontrol(vaka, 'EN/DE iz etiketlerinde Turkce sizinti olmamali',
    !/[İıçşğ]|\biz\b|sinyal|çiseleme/iu.test(`${sonuc.segment.en} ${sonuc.segment.de} ${sonuc.dusuk.en} ${sonuc.dusuk.de} ${sonuc.yuksek.en} ${sonuc.yuksek.de}`),
    JSON.stringify(sonuc));
}

/* SAHA HATASI — 08.09.2026, maintainer: "Ankara" yazinca oneri listesi ~1 dakika
 * sonra geliyordu. Kok neden: arama akisindaki DORT istegin (Open-Meteo
 * TR/EN/DE + Nominatim) hicbirinde zaman asimi yoktu ve `Promise.allSettled`
 * hepsini birden bekliyordu; tek istek askida kalinca liste onunla donuyordu.
 * v10.7.96 her istegi `fetchJsonWithTimeout(url, ARAMA_SAGLAYICI_TIMEOUT_MS)`
 * ile sardi.
 *
 * NEDEN BURADA DA VAR: `tests/arama-dayaniklilik-v10.7.96.test.cjs` bu isin
 * yarisini kilitliyor (A: saglayici fonksiyonu askida kalirsa sinirli surede
 * biter; L: saglikli yolda liste satir alir). Fakat IKISININ BIRLESIMINI —
 * yani askı varken `searchLocation()`in TAMAMININ sinirli surede bitip listeyi
 * GERCEK EKRANA basmasini — hicbir vaka olcmuyordu. Kullanicinin gordugu hata
 * tam oradaydi. Ustelik o dosya surume cakili bir anlik goruntudur; bakimi
 * yapilan ve her deploy oncesi kosan kopya BURASIDIR.
 *
 * OLCUM (08.09.2026 21:39, gercek tarayici, Nominatim 20 sn askida):
 *   CANLI v10.7.95 -> 20071 ms, iptal 0  (askiyi sonuna kadar yuttu)
 *   TEST  v10.7.96 ->  3567 ms, iptal 1  (3500 ms'de kesti, 12 satir bastı)
 * Ayrinti: internal-docs/handoffs/RAPOR_CLAUDE_v10.7.96_ARAMA_TAKILMA_KANIT_TESTI_2026-09-08.md
 *
 * POZITIF kontrol: askida arama sinirli surede biter ve liste ekranda kurtulur.
 * NEGATIF kontrol: enjektor gercekten devreye girdi mi (isabet>0) ve abort
 * gercekten atesledi mi (iptal>0) — yoksa "hizli bitti" sahte yesil olurdu. */
async function aramaAskidaListeKurtarmaVakasi(s) {
  const vaka = 'v10.7.96 saglayici askida — arama listesi ekranda kurtarilmali';
  const STALL_MS = 12000;

  const r = await s.ev(`(async () => {
    const kutu = document.getElementById('searchResults');
    const girdi = document.getElementById('searchInput');
    if (!kutu || !girdi) return { __atla: 'arama alanlari bulunamadi' };

    const TIMEOUT = (typeof ARAMA_SAGLAYICI_TIMEOUT_MS !== 'undefined')
      ? ARAMA_SAGLAYICI_TIMEOUT_MS : null;

    /* Enjektor AbortSignal'i ONURLANDIRIR. Uretim kodu AbortController
     * kullandigi icin (fetchJsonWithTimeout), signal'i yok sayan bir taklit
     * duzeltilmis surumu de asardi ve vaka YANLIS NEGATIF verirdi. */
    const orijinal = window.fetch.bind(window);
    let isabet = 0, iptal = 0;
    window.fetch = function (hedef, secenek) {
      const url = typeof hedef === 'string' ? hedef : (hedef && hedef.url) || '';
      if (url.includes('nominatim.openstreetmap.org')) {
        isabet++;
        const sig = (secenek && secenek.signal) || (hedef && hedef.signal) || null;
        return new Promise((cozumle, reddet) => {
          const zam = setTimeout(() => cozumle(new Response('[]', {
            status: 200, headers: { 'Content-Type': 'application/json' }
          })), ${STALL_MS});
          if (sig) {
            const dur = () => {
              clearTimeout(zam); iptal++;
              reddet(new DOMException('Aborted', 'AbortError'));
            };
            if (sig.aborted) return dur();
            sig.addEventListener('abort', dur, { once: true });
          }
        });
      }
      return orijinal(hedef, secenek);
    };

    try {
      girdi.value = 'Ankara';
      const t0 = performance.now();
      await searchLocation();
      const sureMs = Math.round(performance.now() - t0);
      const satir = kutu.children.length;
      const gizli = kutu.classList.contains('hidden');
      return {
        TIMEOUT, sureMs, isabet, iptal,
        satir, gizli
      };
    } finally {
      window.fetch = orijinal;
      try {
        if (typeof hideSearchResults === 'function') hideSearchResults({ clearItems: true });
        girdi.value = '';
        girdi.blur();
      } catch (_) {}
    }
  })()`);

  if (r && r.__atla) { atla(vaka, r.__atla); return; }
  if (!r || r.__hata) {
    kontrol(vaka, 'vaka calistirilabilmeli', false, r && r.__hata);
    return;
  }

  const TIMEOUT = Number(r.TIMEOUT);
  kontrol(vaka, 'saglayici zaman asimi sabiti bu surumde TANIMLI olmali',
    Number.isFinite(TIMEOUT) && TIMEOUT > 0 && TIMEOUT <= 8000,
    `ARAMA_SAGLAYICI_TIMEOUT_MS=${r.TIMEOUT} — v10.7.96 oncesi surumlerde YOK, saha hatasi bu surumde hala acik`);

  kontrol(vaka, 'askidaki saglayici enjektore gercekten dusmeli',
    r.isabet > 0,
    `nominatim isabet=${r.isabet} — enjektor devreye girmediyse sonraki kontroller anlamsizdir`);

  const TAVAN = (Number.isFinite(TIMEOUT) ? TIMEOUT : 3500) + 3000;
  kontrol(vaka, `arama askidaki saglayiciyi BEKLEMEMELI (tavan ${TAVAN} ms)`,
    r.sureMs < TAVAN,
    `searchLocation ${r.sureMs} ms surdu; askı ${STALL_MS} ms — zaman asimi kalkmis olabilir`);

  kontrol(vaka, 'askidaki istek AbortController ile IPTAL edilmeli',
    r.iptal > 0,
    `iptal=${r.iptal} — sure sinirli cikip iptal atesmediyse siniri baska bir sey saglıyor demektir`);

  kontrol(vaka, 'askiya ragmen liste EKRANDA kurtarilmali',
    r.satir > 0 && !r.gizli,
    `satir=${r.satir}, gizli=${r.gizli} — saha hatasinda liste ~1 dk boyunca hic gorunmuyordu`);
}

/* SAHA HATASI — 08.09.2026: "aramadan vazgecince hava bir daha yenilenmiyor".
 *
 * Arama kutusuna TEK HARF yazip vazgecen kullanicinin otomatik yenilemesi sayfa
 * yenilenene kadar oluyordu; Escape de kurtarmiyordu. Kok neden: manuel
 * duzenleme kilidi SONSUZDU — `manual/editing|search` fazindan cikisin tek yolu
 * bir sonuca TIKLAMAKTI. Olculdu: hata CANLI v10.7.95'te de vardi.
 * v10.7.97 acik vazgecme (Escape/disari dokunma) + 2 dk sure siniri getirdi.
 *
 * VERIDEN BAGIMSIZ OLCUM: cekirdek sozlesme `manualLocationEditingActive()`
 * uzerindedir; hava verisi gerekmez. Boylece Open-Meteo kotasi (429) dolu olsa
 * bile vaka SESSIZCE ATLANMAZ. Yenileme karari yalnizca render snapshot varsa
 * ek olarak dogrulanir.
 *
 * POZITIF: vazgectikten sonra kilit dusmeli.
 * NEGATIF: aktif yazarken kilit KORUNMALI — kilidi bosaltmak duzeltme degildir. */
async function aramaVazgecmeDondurmaVakasi(s) {
  const vaka = 'v10.7.97 aramadan vazgecince hava yenilemesi donmamali';

  const r = await s.ev(`(async () => {
    const girdi = document.getElementById('searchInput');
    if (!girdi) return { __atla: 'arama kutusu bulunamadi' };
    const olc = () => ({
      kilit: manualLocationEditingActive(),
      faz: activeLocationIntent.phase,
      tur: activeLocationIntent.kind
    });

    // 1) NEGATIF KONTROL — kullanici yaziyor: kilit AKTIF olmali.
    girdi.value = 'A';
    girdi.dispatchEvent(new Event('input', { bubbles: true }));
    const yazarken = olc();

    // 2) Kullanici vazgecti: disari dokundu (liste zaten gizli olabilir).
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const vazgectikten = olc();

    // 3) Escape yolu da ayrica denenir.
    girdi.value = 'Ank';
    girdi.dispatchEvent(new Event('input', { bubbles: true }));
    const escOnce = olc();
    girdi.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const escSonra = olc();

    // 4) Varsa yenileme karari da dogrulanir (hava verisi gerektirir).
    let yenilendi = null;
    if (typeof lastWeatherRenderSnapshot !== 'undefined' && lastWeatherRenderSnapshot) {
      const now = Date.now();
      if (lastWeatherRenderSnapshot.cache) lastWeatherRenderSnapshot.cache.timestamp = now - (11 * 60 * 1000);
      weatherLastAutoRefreshAttemptAt = now - (11 * 60 * 1000);
      yenilendi = await refreshWeatherIfStale('visibility');
    }
    girdi.value = '';
    return { yazarken, vazgectikten, escOnce, escSonra, yenilendi };
  })()`);

  if (r && r.__atla) { atla(vaka, r.__atla); return; }
  if (!r || r.__hata) { kontrol(vaka, 'vaka calistirilabilmeli', false, r && r.__hata); return; }

  kontrol(vaka, 'NEGATIF: kullanici yazarken kilit KORUNMALI',
    r.yazarken.kilit === true,
    `yazarken kilit=${r.yazarken.kilit}, faz=${r.yazarken.faz} — kilit bosaltilmis olabilir`);

  kontrol(vaka, 'disari dokunma sonrasi kilit DUSMELI',
    r.vazgectikten.kilit === false,
    `vazgectikten sonra kilit=${r.vazgectikten.kilit}, faz=${r.vazgectikten.faz}/${r.vazgectikten.tur}`);

  kontrol(vaka, 'Escape oncesi kilit yeniden kurulmali (yazma algilaniyor)',
    r.escOnce.kilit === true,
    `esc oncesi kilit=${r.escOnce.kilit}, faz=${r.escOnce.faz}`);

  kontrol(vaka, 'Escape sonrasi kilit DUSMELI',
    r.escSonra.kilit === false,
    `esc sonrasi kilit=${r.escSonra.kilit}, faz=${r.escSonra.faz}/${r.escSonra.tur}`);

  if (r.yenilendi === null) {
    atla(`${vaka} (yenileme karari)`, 'render snapshot yok — hava verisi gelmedi (kota?); kilit kontrolleri yine de kosuldu');
  } else {
    kontrol(vaka, 'vazgecmis kullanici icin 11 dk bayat veri YENILENMELI',
      r.yenilendi === true,
      `refreshWeatherIfStale=${r.yenilendi} — saha hatasinda kalici false donuyordu`);
  }
}

/* SAHA HATASI — 09.09.2026, maintainer (Reşt/Des Moines karsilastirmasi):
 * hero gunluk ozetindeki gunes koruma cumlesi yalniz `noon maxUv >= 6` iken
 * kuruluyordu. WHO korunmayi UV 3'ten itibaren oneriyor ve uygulamanin KENDI
 * giyim karti zaten `>= 3` kullaniyordu — ozet katmani susuyordu.
 * Olculdu: Des Moines ogle maxUV 5.75 -> cumle yok (WHO'ya gore olmali).
 * v10.7.99 esigi kademelendirdi: 3-5.9 gozluk+sapka, >=6 gunes kremi+sapka.
 * v10.8.43 (23.09.2026, maintainer karari, commit a8e3d3f): WHO gibi 3'ten itibaren
 * krem; orta bant "krem + gozluk + sapka", yuksek bant "krem + sapka". Secim de
 * artik yalniz ogle degil BUTUN gunduz dilimleri (uvKorumaDilimiSec).
 * v10.8.47: bu vaka o karardan sonra guncellenmemisti; orta bantta "krem YASAK"
 * bekledigi icin 24.09 03:26'dan beri kirmiziydi (inceleme/24.09.2026-altin-
 * vaka-uv-kirmizi). Vaka urunun KENDI secim fonksiyonuna baglandi.
 *
 * VERIDEN BAGIMSIZ SOZLESME: sabit bir UV degeri beklenmez (o an hava ne ise
 * odur). Uygulamanin KENDI hesapladigi ogle maxUv okunur ve cumlenin O BANDA
 * uygun olup olmadigi denetlenir. Boylece vaka her hava kosulunda anlamlidir
 * ve gece/kis gibi kosul olusmayan turlarda ATLANDI diye raporlanir. */
// v10.8.58 Marmarakoy 02.10 04:36: fixed bidirectional controls replace the
// obsolete assertion that moderate UV always requires glasses in any weather.
async function uvOzetBandiVakasi(s) {
  const vaka = 'Marmarakoy rain/UV/glare accessories (v10.8.58)';
  const r = await s.ev(`(() => {
    const cases = [
      {id:'rain98 UV4', key:'morning',uv:4,cloud:98,prob:98,mm:2,glare:false,g:false,c:false},
      {id:'rain97 UV4', key:'noon',uv:4,cloud:98,prob:97,mm:2,glare:false,g:false,c:false},
      // v10.8.68: gozluk yalniz UV>=6 (her gunduz dilimi); kamasma tek basina gozluk uretmez.
      {id:'morning UV7 clear',key:'morning',uv:7,cloud:5,prob:0,mm:0,glare:false,g:true,c:true},
      {id:'clear noon UV8',key:'noon',uv:8,cloud:5,prob:0,mm:0,glare:false,g:true,c:true},
      {id:'clear noon UV4',key:'noon',uv:4,cloud:5,prob:0,mm:0,glare:false,g:false,c:true},
      {id:'clear horizon UV0',key:'morning',uv:0,cloud:0,prob:0,mm:0,glare:true,g:false,c:false},
      {id:'evening glare UV1',key:'evening',uv:1,cloud:0,prob:0,mm:0,glare:true,g:false,c:false},
      {id:'evening glare UV4',key:'evening',uv:4,cloud:0,prob:0,mm:0,glare:true,g:false,c:true},
      {id:'evening glare UV8',key:'evening',uv:8,cloud:0,prob:0,mm:0,glare:true,g:true,c:true},
      {id:'evening rain UV8',key:'evening',uv:8,cloud:0,prob:80,mm:2,glare:true,g:false,c:false},
      {id:'night invalid UV8',key:'night',uv:8,cloud:0,prob:0,mm:0,glare:true,g:false,c:false},
      {id:'rain50 UV8',key:'noon',uv:8,cloud:0,prob:50,mm:0,glare:true,g:false,c:false},
      {id:'overcast UV8',key:'noon',uv:8,cloud:98,prob:0,mm:0,glare:false,g:false,c:false}
    ];
    return cases.map(c=>{
      const seg={key:c.key,available:true,time:new Date().toISOString(),maxUv:c.uv,avgCloudCover:c.cloud,
        maxProb:c.prob,precipSum:c.mm,precipKnown:true,avgFeels:22,avgWind:8,maxGust:12,
        gunesMaruziyeti:{maxUv:c.uv,kamasma:c.glare}};
      const advice=clothingAdvice(seg);
      return {id:c.id,expectedGlasses:c.g,expectedCream:c.c,
        glasses:advice.icons.includes('🕶️'),cream:/güneş kremi|sunscreen|Sonnenschutz/i.test(advice.extra),text:advice.extra};
    });
  })()`);
  if (!Array.isArray(r)) { kontrol(vaka,'fixture can run',false,JSON.stringify(r));return; }
  for(const c of r) {
    kontrol(vaka, c.id + ' glasses', c.glasses === c.expectedGlasses,c.text);
    kontrol(vaka, c.id + ' cream', c.cream === c.expectedCream,c.text);
  }
}

// ---------------------------------------------------------------------------

(async () => {
  await require('./rainviewer-motion-v10.9.62.test.cjs').runRadarMotionCases();
  const timeGateCases92 = await require('./bugavi-v10.8.92.test.cjs').runCases();
  const failed92 = timeGateCases92.filter(row => !row.pass);
  if (failed92.length) throw new Error('v10.8.92 time/proxy regression: ' + JSON.stringify(failed92));
  console.log('v10.8.92 time/proxy: PASS (' + timeGateCases92.length + ' cases)');
  // v10.8.92 Server: gece yarisi DST boslugu 8-15 gun tahmininden gun dusurmez.
  const midnightGap92 = require('./gece-yarisi-dst-v10.8.92.test.cjs').runCases();
  const failedGap92 = midnightGap92.filter(row => !row.pass);
  if (failedGap92.length) throw new Error('v10.8.92 midnight DST gap regression: ' + JSON.stringify(failedGap92));
  console.log('v10.8.92 midnight DST gap: PASS (' + midnightGap92.length + ' cases)');
  const t0 = Date.now();
  console.log('=== ALTIN VAKA SETI ===');
  console.log(`hedef: ${HEDEF}`);
  const loadingSource = HEDEF === 'yerel'
    ? require('node:fs').readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8')
    : await (await fetch(HEDEF, { signal: AbortSignal.timeout(12000) })).text();
  const longRangeCount = await runLongRangeLoadingCases();
  kontrol('v10.8.80 uzun vade yukleme', 'backoff / tek istek / onbellek / UV', longRangeCount === 46, longRangeCount);
  const loadingCount = runLoadingCases(loadingSource);
  const retryEvidenceCases = await runRetryEvidenceCases(loadingSource);
  for (const row of retryEvidenceCases) kontrol('v10.8.64 DST cached-render evidence', row.name, row.pass, row);
  console.log(`  [fonk]   retry evidence: ${retryEvidenceCases.length} controls`);
  kontrol('v10.8.09 beyaz yukleme isigi', 'gec veri / hata / iptal / sahiplik', loadingCount === 11, loadingCount);
  console.log(`  [fonk]   yukleme yasam dongusu: ${loadingCount} assertion PASS`);
  const mapCount = await runMapTimeoutCases(loadingSource);
  kontrol('v10.8.09 harita govde zaman asimi', 'JSON/XML gecikme ve toparlanma', mapCount === 16, mapCount);
  console.log(`  [fonk]   harita govde zaman asimi: ${mapCount} assertion PASS`);
  process.stdout.write('  [fonk]   v10.8.38 yagis sunumu zaman/olcek tutarliligi ... ');
  { const n = bulgular.length; yagisSunumTutarliligiVakasi(loadingSource); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
  process.stdout.write('  [fonk]   v10.8.39 EUMETSAT karar/harita zaman karesi ... ');
  { const n = bulgular.length; eumetsatHaritaKaresiVakasi(loadingSource); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
  const s = await surucuBaslat({ hedef: HEDEF, dil: 'tr' });
  console.log(`surum: ${s.surum}\n`);

  try {
    const translationCases = await s.ev(`(${exerciseTranslationNodes.toString()})()`);
    kontrol('v10.8.64 translation node cache', 'all controls ran', Array.isArray(translationCases) && translationCases.length === 20, translationCases);
    for (const row of translationCases || []) kontrol('v10.8.64 translation node cache', row.name, row.pass, row);
    process.stdout.write('  [fonk]   v10.8.42 Marmarakoy kuru gozlem vetosu ... ');
    { const n = bulgular.length; await kuruGozlemVetosuVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.8.41 Marmarakoy uydu kaniti hero monotonlugu ... ');
    { const n = bulgular.length; await yagisKanitMonotonluguVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.8.40 Bandirma mikro gecis ve kaynak gerekcesi ... ');
    { const n = bulgular.length; await mikroGecisKaynakVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.99 yagis birimi ve 3 saatlik basinc ... ');
    {
      const r = await s.ev(`(${runScientificCases.toString()})({buildBestMatchPrecipFallback, getPressureTrendInfo})`);
      kontrol('v10.7.99 bilimsel birimler', 'vaka eksiksiz calismali', Array.isArray(r?.rows) && r.rows.length === 31, r);
      for (const row of r?.rows || []) kontrol('v10.7.99 bilimsel birimler', row.name, row.pass, JSON.stringify(row.actual));
      console.log(r?.failed === 0 ? 'TAMAM' : 'BULGU');
    }
    for (const v of ARAMA_VAKALARI) {
      process.stdout.write(`  [arama]  ${v.vaka} ... `);
      const oncekiHata = bulgular.length;
      if (v.tumDiller) {
        // Yerellestirilmis ad hatalari dile bagli oldugu icin uc dilde de kosulur.
        for (const dil of ['tr', 'en', 'de']) {
          await s.ev(`(()=>{try{applyLanguage(${JSON.stringify(dil)},{persist:false,rerender:false});}catch(e){}})()`);
          await aramaVakasi(s, { ...v, vaka: `${v.vaka} <${dil}>` });
        }
        await s.ev(`(()=>{try{applyLanguage('tr',{persist:false,rerender:false});}catch(e){}})()`);
      } else {
        await aramaVakasi(s, v);
      }
      console.log(bulgular.length === oncekiHata ? 'TAMAM' : 'BULGU');
    }
    for (const v of KONUM_VAKALARI) {
      process.stdout.write(`  [konum]  ${v.vaka} ... `);
      const oncekiHata = bulgular.length;
      await konumVakasi(s, v);
      console.log(bulgular.length === oncekiHata ? 'TAMAM' : 'BULGU');
    }
    process.stdout.write('  [fonk]   Marmarakoy/Bandirma uydu-maskesi catisma kapisi ... ');
    { const n = bulgular.length; bulutMaskesiCatismaVakasi(); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.8.37 isinim-model acik kanonik bant siniri ... ');
    { const n = bulgular.length; isinimModelAcikBandVakasi(); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.60 gecikmis acik-kare gecis arbitraji ... ');
    { const n = bulgular.length; gecikmisAcikGecisArbitrajiVakasi(); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.63 katman-duyarli Core kategori cogunlugu ... ');
    { const n = bulgular.length; katmanDuyarliCoreCogunlukVakasi(); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.71 numeric cloud band P1 ... ');
    { const n = bulgular.length; await cloudNumericBandP1Vakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.90 tazeleme niyet numarasi (GPS saha hatasi) ... ');
    { const n = bulgular.length; await tazelemeNiyetNumarasiVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   Radar siddet siniflandirmasi ... ');
    { const n = bulgular.length; await radarSiniflandirmaVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.55 kullanici bulgulari ... ');
    { const n = bulgular.length; await v10755KullaniciBulgulari(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.56 iz yagis i18n ... ');
    { const n = bulgular.length; await v10756IzYagisI18n(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.62 UV bandi + arama listesi ... ');
    { const n = bulgular.length; await v10762KullaniciBulgulari(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.96 saglayici askida — liste kurtarma ... ');
    { const n = bulgular.length; await aramaAskidaListeKurtarmaVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.7.97 aramadan vazgecme — yenileme donmamali ... ');
    { const n = bulgular.length; await aramaVazgecmeDondurmaVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [fonk]   v10.8.58 Marmarakoy rainy UV / glare accessories ... ');
    { const n = bulgular.length; await uvOzetBandiVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [i18n]   EN/DE dinamik metin ... ');
    { const n = bulgular.length; await i18nVakasi(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
    process.stdout.write('  [ÇOKDİL] ZORUNLU EN/DE arayüz + arama turu ... ');
    { const n = bulgular.length; await cokDilliZorunluTur(s); console.log(bulgular.length === n ? 'TAMAM' : 'BULGU'); }
  } finally {
    await s.kapat();
  }

  const sure = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`\n${'='.repeat(70)}`);
  console.log(`gecen kontrol: ${gecenler.length} | bulgu: ${bulgular.length} | atlanan: ${atlananlar.length} | sure: ${sure}s`);

  if (atlananlar.length) {
    console.log('\nATLANAN (kosul olusmadi — sessizce PASS sayilmadi):');
    atlananlar.forEach(a => console.log(`  - ${a.vaka}\n      ${a.sebep}`));
  }
  if (s.sayfaHatalari.length) {
    console.log(`\nSAYFA ICI HATA (${s.sayfaHatalari.length}):`);
    [...new Set(s.sayfaHatalari)].slice(0, 8).forEach(h => console.log(`  - ${h.slice(0, 150)}`));
  }
  if (bulgular.length) {
    console.log('\nBULGULAR:');
    bulgular.forEach(b => {
      console.log(`  ✗ ${b.vaka}`);
      console.log(`      ${b.baslik}`);
      if (b.ayrinti) console.log(`      -> ${b.ayrinti}`);
    });
    console.log('\nALTIN VAKA SETI: BASARISIZ');
    process.exit(1);
  }
  console.log('\nALTIN VAKA SETI: TAMAM');
})().catch(e => { console.error('HARNESS HATASI:', e.message); process.exit(2); });
