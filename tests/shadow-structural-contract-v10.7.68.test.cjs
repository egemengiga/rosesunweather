/*
 * v10.7.68 — GÖLGE MOD YAPISAL SÖZLEŞMESİ (davranış matrisi DEĞİL)
 *
 * Tek ve net sözleşme:
 *   H40B/ECCC NE DERSE DESİN, gölge modda üretim kararı DEĞİŞMEZ.
 *
 * Neden bu dosya var: önceki altın vaka testi bunu
 *   "anlamlı miktar >= 0.3 mm/h VE kalite >= 50 ise hero yağış bildirmeli"
 * diye koşula bağlamıştı. O eşikler ürün sözleşmesinden GELMİYORDU; test
 * kırıldıktan sonra türetilmişlerdi ve gölge mimarisiyle çelişiyorlardı
 * (Codex bağımsız denetimi, 0873919). 0.29 ile 0.30 arasında, Q49 ile Q50
 * arasında doğada duvar yoktur; yazılımda da olmamalı.
 *
 * KAPSAM SINIRI (Codex audit, 21aed39): bu dosya YALNIZ YAPISAL invariant'lari
 * denetler. Onceki surumde burada "dort senaryolu davranis matrisi" vardi;
 * fakat dort senaryo ayni fonksiyona AYNI argumanlarla veriliyor, girdi `void`
 * ediliyordu. Yani ayni iddia dort kez tekrarlaniyordu — totolojiydi ve oyle
 * sunulmamaliydi. H40B'yi sirf test icin calculatePracticalBlend() parametresi
 * yapmak da yanlis olurdu: o fonksiyonun gozlemi HIC kabul etmemesi tasarimin
 * parcasidir.
 *
 * DAVRANIS KANITI BURADA DEGIL: gercek pipeline uzerinden, iki yonlu ve ag
 * bagimsiz olarak tests/shadow-enjeksiyon-v10.7.68.test.cjs icindedir.
 *
 * Calistirma: node tests/shadow-structural-contract-v10.7.68.test.cjs
 */

const fs = require('fs');
const vm = require('vm');
const path = require('path');

const KOK = path.join(__dirname, '..');
const kaynak = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const RP = require(path.join(KOK, 'reality-precip.js'));

let bulgular = [];
let sayac = 0;
function kontrol(iddia, gecti, kanit) {
  sayac++;
  if (!gecti) bulgular.push(`${iddia} | ${kanit}`);
}

function fonksiyonCikar(ad) {
  const bas = kaynak.indexOf('function ' + ad + '(');
  if (bas < 0) throw new Error(ad + ' bulunamadi');
  const acilis = kaynak.indexOf('{', bas);
  let derinlik = 0, tirnak = null, kacis = false;
  for (let i = acilis; i < kaynak.length; i++) {
    const ch = kaynak[i];
    if (tirnak) {
      if (kacis) kacis = false;
      else if (ch === '\\') kacis = true;
      else if (ch === tirnak) tirnak = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { tirnak = ch; continue; }
    if (ch === '{') derinlik++;
    else if (ch === '}' && --derinlik === 0) return kaynak.slice(bas, i + 1);
  }
  throw new Error(ad + ' kapanisi bulunamadi');
}

// --- 1) BLEND FONKSIYONU GOZLEM KABUL ETMIYOR (yapisal) ---------------------
// Uretim blend fonksiyonu H40B'yi parametre olarak BILE almaz. Bunu imzadan ve
// govdeden dogrularız; sahte bir "davranis matrisi" kurmayiz.
const blendKaynak = fonksiyonCikar('calculatePracticalBlend');
const blendImza = blendKaynak.slice(0, blendKaynak.indexOf('{'));
kontrol('blend fonksiyonu gozlem/H40B parametresi almamali',
  !/precipObservation|h40b|gozlem/i.test(blendImza), blendImza.trim());
kontrol('blend govdesinde gozlem skoru sabit 0 olmali',
  /const observationScore = 0;/.test(blendKaynak), 'sabit bulunamadi');
kontrol('blend govdesinde gozlem kullanilabilirligi sabit false olmali',
  /const observationAvailable = false;/.test(blendKaynak), 'sabit bulunamadi');

// --- 2) KAYNAK KATMANI: kendi siniflandirmasi AYRI test edilir ---------------
// Golge degismezligi, kaynagin kendi wet/dry/confidence ayrimini SILMEZ.
// Ikisi farkli sozlesmelerdir ve birbirinin yerine gecemez.

function sahteFetch(props) {
  global.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({
      type: 'FeatureCollection',
      // v10.8.01: product time is authoritative, response timeStamp is not.
      features: props ? [{ properties: { ...props, time: new Date(Date.now() - 5 * 60 * 1000).toISOString() } }] : [],
      timeStamp: new Date(Date.now() - 5 * 60 * 1000).toISOString()
    })
  });
}

(async () => {
  console.log('\nKAYNAK KATMANI — kendi siniflandirmasi korunuyor mu\n');
  const beklenen = [
    ['islak + yuksek guven', { Instantaneous_rain_rate: 10, Quality_index: 100 }, 'WET', false],
    ['islak + dusuk guven ', { Instantaneous_rain_rate: 0.1, Quality_index: 20 }, 'WET', true],
    ['kuru                ', { Instantaneous_rain_rate: 0, Quality_index: 100 }, 'DRY', false]
  ];
  for (const [ad, props, durum, dusuk] of beklenen) {
    RP._onbellegiTemizle();
    sahteFetch(props);
    const s = await RP._okuH40b(40.35, 27.97);
    console.log(`  ${ad} -> durum=${s.durum} guven=${s.guvenCarpani} dusukKalite=${s.dusukKalite === true}`);
    kontrol(`kaynak ${ad.trim()}: durum "${durum}" olmali`, s.durum === durum, `durum=${s.durum}`);
    kontrol(`kaynak ${ad.trim()}: dusukKalite bayragi ${dusuk}`, (s.dusukKalite === true) === dusuk, `bayrak=${s.dusukKalite}`);
    kontrol(`kaynak ${ad.trim()}: guven carpani daima > 0`, s.guvenCarpani > 0, `carpan=${s.guvenCarpani}`);
  }

  // --- 3) KOD SOZLESMESI: gozlem karar zincirine hic girmiyor ---------------
  console.log('\nKOD SOZLESMESI\n');
  kontrol('gozlem sonucu daima kararEtkisi 0 ile damgalanmali',
    /kararEtkisi:\s*0,\s*shadow:\s*true/.test(kaynak), 'damga bulunamadi');
  kontrol('uretim blend fonksiyonunda gozlem skoru sabit 0 olmali',
    /const observationScore = 0;/.test(kaynak), 'observationScore sabiti yok');
  kontrol('gozlem kullanilabilirligi uretimde sabit false olmali',
    /const observationAvailable = false;/.test(kaynak), 'observationAvailable sabiti yok');
  for (const fn of ['renderCurrent', 'renderNowcast', 'renderFinalDecision']) {
    const cagrilar = kaynak.match(new RegExp(fn + '\\([^;]*?\\);', 'gs')) || [];
    // Regex'in gercekten eslestigini once dogrula: bos eslesme "gozlem
    // gecirilmiyor" gibi YANLIS YESIL uretirdi. (Bu dosyanin ilk surumunde
    // kacis fazlaydi ve uc kontrol hicbir sey denetlemeden geciyordu.)
    kontrol(`${fn}: cagri araması gercekten eslesmeli`,
      cagrilar.length > 0, `${cagrilar.length} eslesme`);
    const gozlemGecen = cagrilar.filter(c => /precipObservation/.test(c) && !/^function\s/.test(c));
    kontrol(`${fn} cagrilarina gozlem GECIRILMEMELI`,
      gozlemGecen.length === 0, `${gozlemGecen.length} cagri: ${gozlemGecen.slice(0,1)}`);
  }

  console.log('');
  if (bulgular.length) {
    console.log(`shadow-structural-contract: ${bulgular.length} BULGU / ${sayac} kontrol`);
    bulgular.forEach(b => console.log('  - ' + b));
    process.exit(1);
  }
  console.log(`shadow-structural-contract: PASS — ${sayac} kontrol, 0 bulgu`);
})();
