// Radar uzamsal destek + semsiye monotonluk + A9 etiket LAB'i (v10.7.67)
// ---------------------------------------------------------------------------
// Bu dosya UC ayri kusuru kanitlar ve duzeltildikten sonra kilitler.
// Meteorolojik ESIKLER (18/44/50 dBZ, 1.0mm/%40 vb.) BU TURDA DEGISTIRILMEZ;
// duzeltilen sey esik degil, esigin uygulandigi olcunun tanimi ve dal siralamasi.
//
// ⚠ TASARIM KURALI (Codex denetim bulgusu, 27.08.2026):
//   Ilk surumde 1/9-4/9-9/9 hesabi testin KENDI yardimci fonksiyonunda yapiliyordu.
//   Uretim medyani sabit 44'e mutasyona ugratildiginda test yine PASS veriyordu —
//   yani sahte yesil. Artik test, index.html'den cikarilan GERCEK piksel dongusunu
//   ve GERCEK decodeRainViewerDbz/medianNumber fonksiyonlarini sahte bir canvas
//   context'i uzerinde calistirir. Uretim kodu bozulursa test KIRMIZI verir.
//
// Kullanim: node tests/radar-umbrella-lab-v10.7.67.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const indexPath = process.env.GH_INDEX_HTML_PATH || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');

function kesit(bas, bitis, ad) {
  const i = html.indexOf(bas);
  assert.ok(i >= 0, `${ad}: blok basi bulunamadi (${bas})`);
  const j = html.indexOf(bitis, i);
  assert.ok(j > i, `${ad}: blok sonu bulunamadi (${bitis})`);
  return html.slice(i, j);
}

// ===========================================================================
// 1) RADAR — 3x3 pencere uzamsal destegi (GERCEK URETIM KODU CALISTIRILIR)
// ===========================================================================
const dbzTabloKaynak = kesit('const RAINVIEWER_DBZ_RGB', '\n];', 'RAINVIEWER_DBZ_RGB') + '\n];';
const decodeKaynak = kesit('function decodeRainViewerDbz(pixel)', '\nfunction radarDbzBucket', 'decodeRainViewerDbz');
const medianKaynak = kesit('function medianNumber(values)', '\n}', 'medianNumber') + '\n}';
const clampKaynak = kesit('function clamp(n, min, max)', '\n}', 'clamp') + '\n}';
// Uretimdeki 3x3 toplama dongusu — birebir cikarilir, yeniden yazilmaz.
const pencereKaynak = kesit('const centerDbzValues = [];', 'let nearMaxDbz = null;', '3x3 pencere dongusu');

// 44 dBZ paletinin gercek rengi (RAINVIEWER_DBZ_RGB icinden okunur).
const tabloCtx = {};
vm.createContext(tabloCtx);
vm.runInContext(`${dbzTabloKaynak}\nthis.tablo = RAINVIEWER_DBZ_RGB;`, tabloCtx);
const ekoSatiri = tabloCtx.tablo.find(satir => satir[0] === 44);
assert.ok(ekoSatiri, 'RAINVIEWER_DBZ_RGB icinde 44 dBZ girdisi yok');
const EKO_RGBA = [ekoSatiri[1], ekoSatiri[2], ekoSatiri[3], ekoSatiri[4]];
const BOS_RGBA = [0, 0, 0, 0]; // seffaf piksel -> decode null dondurur

// Uretim dongusunu sahte bir canvas context'i uzerinde calistirir.
// `pencere` 9 elemanlidir; true = eko pikseli, false = bos piksel.
function uretimPenceresiniCalistir(pencere) {
  assert.equal(pencere.length, 9, 'pencere 9 piksel olmali');
  let sira = 0;
  const ctx = {
    getImageData() {
      const eko = pencere[sira++];
      return { data: eko ? EKO_RGBA : BOS_RGBA };
    }
  };
  const ortam = {
    ctx, px: 128, py: 128,
    Math, Number,
    console: { warn() {}, log() {} }
  };
  vm.createContext(ortam);
  vm.runInContext(
    `${dbzTabloKaynak}\n${decodeKaynak}\n${medianKaynak}\n${clampKaynak}\n` +
    `${pencereKaynak}\n` +
    'this.sonuc = { centerMedianDbz: medianNumber(centerDbzValues), maxDbz, ' +
    '  centerEchoPixelCount: typeof centerEchoPixelCount === "number" ? centerEchoPixelCount : null,' +
    '  centerWindowPixelCount: typeof centerWindowPixelCount === "number" ? centerWindowPixelCount : null,' +
    '  ornekSayisi: centerDbzValues.length };',
    ortam
  );
  return ortam.sonuc;
}

const E = true, B = false;
const UZAMSAL_ESIK = 30; // index.html'deki mevcut 3x3 medyan esigi; DEGISTIRILMEDI
const radarSenaryolari = [
  ['1/9', [E, B, B, B, B, B, B, B, B], false],
  ['4/9', [E, E, E, E, B, B, B, B, B], false],
  ['5/9', [E, E, E, E, E, B, B, B, B], true],
  ['9/9', [E, E, E, E, E, E, E, E, E], true]
];

const radarOzet = [];
for (const [ad, pencere, gecmeliMi] of radarSenaryolari) {
  const r = uretimPenceresiniCalistir(pencere);
  radarOzet.push(`${ad}=${r.centerMedianDbz}`);

  // Pencere DAIMA dokuz ornek uretmeli: eko-disi piksel atlanmamali.
  assert.equal(r.ornekSayisi, 9,
    `${ad}: 3x3 penceresi ${r.ornekSayisi} ornek uretti; eko-disi piksel medyana girmiyor ` +
    '(tek piksel sahte uzamsal destek uretebilir)');

  const gecti = r.centerMedianDbz !== null && r.centerMedianDbz >= UZAMSAL_ESIK;
  assert.equal(gecti, gecmeliMi,
    `${ad}: uzamsal destek ${gecmeliMi ? 'gecmeliydi' : 'gecmemeliydi'} (medyan=${r.centerMedianDbz})`);

  // Sayaclar gercekten hesaplaniyor ve dogru degeri tasiyor olmali.
  const beklenenEko = pencere.filter(Boolean).length;
  assert.equal(r.centerEchoPixelCount, beklenenEko,
    `${ad}: centerEchoPixelCount=${r.centerEchoPixelCount}, beklenen ${beklenenEko}`);
  assert.equal(r.centerWindowPixelCount, 9,
    `${ad}: centerWindowPixelCount=${r.centerWindowPixelCount}, beklenen 9`);

  // Eko varken maxDbz hala gercek eko siddetini tasimali (0'a duzlenmemeli).
  if (beklenenEko > 0) {
    assert.equal(r.maxDbz, 44, `${ad}: maxDbz=${r.maxDbz}, eko siddeti korunmali`);
  }
}

// Sayac sozlesmesi sonuc nesnesine gercekten yazilmali (yalniz tanimlanmis olmasi yetmez).
const finishKaynak = kesit('const centerMedianDbz = medianNumber(centerDbzValues);', 'computable: true', 'radar finish blogu');
assert.ok(/centerEchoPixelCount\s*,/.test(finishKaynak),
  'centerEchoPixelCount analiz sonucunda raporlanmiyor');
assert.ok(/centerWindowPixelCount\s*,/.test(finishKaynak),
  'centerWindowPixelCount analiz sonucunda raporlanmiyor');

// ===========================================================================
// 2) SEMSIYE — monotonluk (gercek uretim fonksiyonu)
// ===========================================================================
const umbrellaKaynak = kesit('function buildSegmentUmbrellaNeed(', '\nfunction buildSegmentUmbrellaDecision', 'buildSegmentUmbrellaNeed');
const umbrellaCtx = {
  isValidNumber: v => typeof v === 'number' && Number.isFinite(v),
  safeTimeMs: v => (typeof v === 'number' ? v : null),
  Date
};
vm.createContext(umbrellaCtx);
vm.runInContext(`${umbrellaKaynak}\nthis.need = buildSegmentUmbrellaNeed;`, umbrellaCtx);
const buildNeed = umbrellaCtx.need;

const SIRA = { none: 0, optional: 1, recommended: 2, required: 3 };

function senaryo(rainSupport, { currentConfirmed = false } = {}) {
  const segment = { precipSum: 0.05, maxProb: 10, time: Date.now() + 60 * 60 * 1000 };
  const sharedContext = {
    currentRainConfirmed: currentConfirmed,
    practicalRainPct: 0,
    sharedPrecipMm: 0.05,
    rainStartScore: 0,
    wttrRain: false
  };
  return buildNeed(segment, sharedContext, { score: 0, rainSupport });
}

const yok = senaryo('none');
const orta = senaryo('moderate');
const guclu = senaryo('strong');
const gucluTeyitli = senaryo('strong', { currentConfirmed: true });

assert.ok(SIRA[guclu.need] >= SIRA[orta.need],
  `monotonluk ihlali: "strong" -> "${guclu.need}", "moderate" -> "${orta.need}"`);
assert.ok(SIRA[orta.need] >= SIRA[yok.need],
  `monotonluk ihlali: "moderate" -> "${orta.need}", "none" -> "${yok.need}"`);
assert.equal(gucluTeyitli.need, 'required',
  'teyitli guclu dis sinyal "required" uretmeli (mevcut davranis korunmali)');
assert.equal(yok.need, 'none',
  'dis destek yokken zayif model sinyali semsiye onermemeli');

// ===========================================================================
// 3) BACKLOG A9 — hero zaman etiketi (regresyon kilidi)
// ===========================================================================
// v10.7.67: gosterilen tahmin diliminin saati "Guncelleme" diye sunulmamaliydi
// ve etiket "Tahmin saati" oldu. v10.8.91: kullanici karariyla "Tahmin saati"
// satiri (#updateTime) karttan TAMAMEN kaldirildi; kartta tek zaman bilgisi son
// basarili cekimdir (#ghLastUpdate, tests/ust-bilgi-v10.8.91.test.cjs). Kilit
// artik slot saatinin hicbir etiketle hero'ya geri donmemesidir.
assert.equal(/id="updateTime"/.test(html), false,
  'hero #updateTime satiri geri gelmis (v10.8.91 kaldirdi)');
assert.equal(html.includes('document.getElementById("updateTime")'), false,
  '#updateTime atamasi geri gelmis (v10.8.91 kaldirdi)');
assert.equal(/`(Güncelleme|Tahmin saati):/.test(html), false,
  'hero zaman etiketi "Güncelleme:" / "Tahmin saati:" ile geri gelmis (A9)');

console.log(
  'v10.7.67 radar+semsiye+A9 LAB: PASS ' +
  `(radar gercek uretim kodu ${radarOzet.join(' ')}; ` +
  `semsiye none=${yok.need} moderate=${orta.need} strong=${guclu.need} strong+teyit=${gucluTeyitli.need}; ` +
  `A9 v10.8.91 kilitli)`
);
