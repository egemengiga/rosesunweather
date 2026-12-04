/*
 * v10.8.42 — UI_PHRASES HARF DURUMU (İngilizce cümle ortası)
 *
 * BULGU (AGY bug avı, 23.09.2026; tarayıcıda `translateUiText` ile doğrulandı):
 *   TR : "...olacak, sabah belirgin yağmur bekleniyor..."
 *   EN : "...cool to mild, Morning significant rain is expected..."   ← ✗
 * Cümlenin ORTASINDA büyük harfli "Morning" kalıyordu.
 *
 * KÖK NEDEN: UI_PHRASES uygulaması `new RegExp(pattern, "giu")` kullanıyor.
 * `i` bayrağı kasıtlıdır (v10.6.4: sağlayıcılar aynı ifadeyi farklı
 * büyük/küçük harfle döndürüyor) — kusur, eşleşmenin harf durumunun
 * KORUNMAMASIydı: küçük "sabah" eşleşiyor, yerine büyük "Morning" yazılıyordu.
 *
 * KAPSAM: yalnız İngilizce. Almancada isimler HER ZAMAN büyük yazılır
 * ("Morgen", "Mittag"); küçültmek yazım hatası olur.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.GH_TEST_ROOT
  ? path.resolve(process.env.GH_TEST_ROOT)
  : path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let gecen = 0;
function kontrol(ad, kosul) {
  assert.ok(kosul, `BASARISIZ: ${ad}`);
  gecen += 1;
}

/* Gövde süslü parantez dengesiyle bulunur; sabit uzaklık KULLANILMAZ
 * (CLAUDE.md v10.8.19 dersi). */
function functionBlock(name) {
  const bas = html.indexOf(`function ${name}(`);
  assert.ok(bas >= 0, `${name} bulunamadi`);
  const govde = html.indexOf('{', bas);
  let d = 0;
  for (let i = govde; i < html.length; i += 1) {
    if (html[i] === '{') d += 1;
    if (html[i] === '}') { d -= 1; if (d === 0) return html.slice(bas, i + 1); }
  }
  assert.fail(`${name} govdesi kapanmadi`);
}

let src = functionBlock('harfDurumunuDevralEN');

/* Almanca dilim belirsizligi cozucusu ayni turda eklendi; tablo sabiti de
 * gerekli oldugu icin birlikte cikarilir. */
function constObj(name) {
  const bas = html.indexOf(`const ${name} = {`);
  assert.ok(bas >= 0, `${name} bulunamadi`);
  const govde = html.indexOf('{', bas);
  let d = 0;
  for (let i = govde; i < html.length; i += 1) {
    if (html[i] === '{') d += 1;
    if (html[i] === '}') { d -= 1; if (d === 0) return html.slice(bas, i + 1) + ';'; }
  }
  assert.fail(`${name} kapanmadi`);
}
let deSrc = constObj('DE_CUMLE_ICI_DILIM') + '\n' + functionBlock('almancaDilimBelirsizligiCoz');

const mutasyon = process.env.GH_TEST_MUTATION;
const srcOrijinal = src;
if (mutasyon === 'dil-kapisini-kaldir') {
  src = src.replace('if (language !== "en") return karsilik;', '');
}
if (mutasyon === 'buyuk-eslesmeyi-de-kucult') {
  src = src.replace(/if \(!\/\\p\{Ll\}\/u\.test\(ilk\)\) return karsilik;\n/, '');
}
if (mutasyon === 'kisaltma-korumasini-kaldir') {
  src = src.replace(/if \(!\/\^\\p\{Lu\}\\p\{Ll\}\/u\.test\(String\(karsilik \|\| ""\)\)\) return karsilik;\n/, '');
}
const deOrijinal = deSrc;
if (mutasyon === 'de-cumle-basini-da-degistir') {
  deSrc = deSrc.replace('if (!/\\p{Ll}/u.test(ilk)) return karsilik;', '');
}
if (mutasyon === 'de-dil-kapisini-kaldir') {
  deSrc = deSrc.replace('if (language !== "de") return karsilik;', '');
}
if (mutasyon && mutasyon.startsWith('de-') && deSrc === deOrijinal) {
  throw new Error(`MUTASYON UYGULANMADI: ${mutasyon} — kalip kodda yok.`);
}
if (mutasyon && src === srcOrijinal) {
  throw new Error(`MUTASYON UYGULANMADI: ${mutasyon} — kalip kodda yok, kontrol korlesmis.`);
}

const ctx = {};
vm.runInNewContext(`${src}\n${deSrc}\nthis.devral = harfDurumunuDevralEN; this.deCoz = almancaDilimBelirsizligiCoz;`, ctx);
const devral = ctx.devral;
const deCoz = ctx.deCoz;

// ── 1. ANA VAKA: cümle ortası küçültülür ──────────────────────────────────
kontrol('kucuk eslesme -> kucuk karsilik (cumle ortasi)',
  devral('sabah', 'Morning', 'en') === 'morning');
kontrol('oglen de kucultulur', devral('öğlen', 'Noon', 'en') === 'noon');
kontrol('aksam da kucultulur', devral('akşam', 'Evening', 'en') === 'evening');

// ── 2. CUMLE BASI KORUNUR ─────────────────────────────────────────────────
kontrol('BUYUK eslesme -> karsilik aynen (cumle basi)',
  devral('Sabah', 'Morning', 'en') === 'Morning');
kontrol('tamami buyuk eslesme de korunur',
  devral('SABAH', 'Morning', 'en') === 'Morning');

// ── 3. ALMANCA HIC DOKUNULMAZ (isimler buyuk yazilir) ─────────────────────
kontrol('DE: kucuk eslesmede bile karsilik BUYUK kalir',
  devral('sabah', 'Morgen', 'de') === 'Morgen');
kontrol('DE: Mittag korunur', devral('öğlen', 'Mittag', 'de') === 'Mittag');
kontrol('TR dili icin de dokunulmaz', devral('sabah', 'Morning', 'tr') === 'Morning');

// ── 4. KISALTMA VE ZATEN-KUCUK KARSILIKLAR BOZULMAZ ──────────────────────
kontrol('kisaltma korunur (UV)', devral('uv', 'UV', 'en') === 'UV');
kontrol('tamami buyuk karsilik korunur', devral('aqi', 'AQI', 'en') === 'AQI');
kontrol('zaten kucuk karsilik degismez',
  devral('sabah', 'morning', 'en') === 'morning');
kontrol('tek harfli buyuk karsilik bozulmaz', devral('x', 'X', 'en') === 'X');

// ── 5. SINIR GIRDILER ─────────────────────────────────────────────────────
kontrol('bos eslesme karsiligi bozmaz', devral('', 'Morning', 'en') === 'Morning');
kontrol('bos karsilik aynen doner', devral('sabah', '', 'en') === '');
kontrol('cok kelimeli karsilikta yalniz ILK harf kucultulur',
  devral('yakın çevrede', 'Nearby area', 'en') === 'nearby area');

// ── 6. BAGLANTI SOZLESMESI ────────────────────────────────────────────────
kontrol('UI_PHRASES uygulamasi EN cozucusunden GECER',
  /const enDuzeltilmis = harfDurumunuDevralEN\(match, to, language\);/.test(html));
kontrol('fonksiyon tek kez tanimlanmis',
  (html.match(/function harfDurumunuDevralEN\(/g) || []).length === 1);
/* `i` bayragi KASITLIDIR (v10.6.4) — kaldirilmasi saglayici harf
 * farkliliklarini tekrar kirar. Bu test onu da kilitler. */
kontrol('harf-duyarsiz eslesme KORUNDU (i bayragi yerinde)',
  /new RegExp\(pattern, "giu"\)/.test(html));


/* ── 7. ALMANCA "Morgen" BELIRSIZLIGI ────────────────────────────────────
 * Almancada `der Morgen` (isim) = SABAH, `morgen` (zarf) = YARIN.
 * Sozlukte IKI kural da ayni karsiligi veriyor:
 *     "Yarın": "Morgen"   ve   "Sabah": "Morgen"
 * Olculdu (tarayicida translateUiText):
 *   DE once : "...Bereich, Morgen wird deutlicher Regen erwartet..."
 *   -> Almanca okurda "YARIN belirgin yagmur" anlamina gelebiliyordu.
 *   DE sonra: "...Bereich; am Morgen wird deutlicher Regen erwartet..."
 * Harf durumu kusuru DEGIL (isim, buyuk dogru); ANLAM belirsizligi. */
kontrol('DE cumle ortasi: sabah -> am Morgen',
  deCoz('sabah', 'Morgen', 'de') === 'am Morgen');
kontrol('DE cumle ortasi: oglen -> am Mittag',
  deCoz('öğlen', 'Mittag', 'de') === 'am Mittag');
kontrol('DE cumle ortasi: aksam -> am Abend',
  deCoz('akşam', 'Abend', 'de') === 'am Abend');
kontrol('DE cumle ortasi: gece -> in der Nacht',
  deCoz('gece', 'Nacht', 'de') === 'in der Nacht');
kontrol('DE cumle ortasi: ogleden sonra -> am Nachmittag',
  deCoz('öğleden sonra', 'Nachmittag', 'de') === 'am Nachmittag');

/* CUMLE BASI dokunulmaz: basliklarda/etiketlerde "Morgen" tek basina dogru. */
kontrol('DE cumle basi: Sabah -> Morgen (edat EKLENMEZ)',
  deCoz('Sabah', 'Morgen', 'de') === 'Morgen');
kontrol('DE cumle basi: Gece -> Nacht (edat EKLENMEZ)',
  deCoz('Gece', 'Nacht', 'de') === 'Nacht');

/* "yarin" kaynagi tabloda YOKTUR — zarf oldugu icin dokunulmaz. */
kontrol('DE: yarin kaynagi edat ALMAZ (zarf)',
  deCoz('yarın', 'morgen', 'de') === 'morgen');
kontrol('DE: tabloda olmayan kaynak degismez',
  deCoz('rüzgâr', 'Wind', 'de') === 'Wind');
kontrol('EN dilinde DE cozucusu calismaz',
  deCoz('sabah', 'Morning', 'en') === 'Morning');

/* Kodun KENDI beklentisi: DE dilbilgisi kurallari zaten "am Morgen" formunu
 * ariyordu ama sozluk onu hic uretmiyordu — yani kural OLU kaliyordu. */
kontrol('DE dilbilgisi kurali am Morgen formunu bekliyor',
  /am Morgen\|am Abend\|am Mittag\|in der Nacht/.test(html));

/* ── 8. EN "Evening" KURALI REGRESYONU (ayni turda bulundu ve onarildi) ──
 * harfDurumunuDevralEN cumle ortasini kucultunce, yalniz BUYUK "Evening"
 * arayan edat kurali sessizce eslesmez oldu. Olculdu: buyuk girdide
 * tetikleniyor, kucukte tetiklenmiyordu.
 * Kural daha sonra bes dilimi birden kapsayacak sekilde genellestirildi;
 * harf duyarsizligi ve davranis bolum 9'da ayrintili kilitlidir. Burada
 * yalnizca ESKI DAR kalibin geri gelmedigi dogrulanir. */
kontrol('eski DAR evening kalibi geri gelmedi',
  !/\[Ee\]vening,\?\\s\+\(\?=\(\?:a\|an\|light\|local\|rain/.test(html));
kontrol('eski sabit kelime listesi kaldirildi',
  !/winds\?\|temperatures\?\|it\)\\b\)/.test(html));

/* Baglanti: her iki cozucu de UI_PHRASES uygulamasindan GECER. */
kontrol('UI_PHRASES uygulamasi DE cozucusunu de cagirir',
  /almancaDilimBelirsizligiCoz\(match, enDuzeltilmis, language\)/.test(html));


/* ── 9. INGILIZCE DILIM EDATLARI TUTARLI ─────────────────────────────────
 * Eski kural YALNIZ "Evening" icindi ve sonraki kelimeyi sabit bir listeye
 * bagliyordu: (?:a|an|light|local|rain|winds?|temperatures?|it).
 * Iki kusuru vardi: morning/noon/afternoon/night hic edat almiyordu ve liste
 * dardi — AGY'nin buldugu gercek cumledeki "significant" listede YOKTU.
 * Ayrica cumle BASINDA da kucuk "in the evening" yaziliyordu. */
const EN_D = '(?:[Mm]orning|[Nn]oon|[Aa]fternoon|[Ee]vening|[Nn]ight)';
const enEdatKural = new RegExp('(^|[,;]\\s*)(' + EN_D + ')((?:\\s+and\\s+' + EN_D + ')*)'
  + '(\\s*\\([^)]*\\))?,?\\s+(?!(?:and|or|to|through|until)\\b)(?=\\p{L})', 'gu');
const EN_EDAT = { morning: "in the morning", noon: "at noon",
  afternoon: "in the afternoon", evening: "in the evening", night: "at night" };
const enUygula = t => t.replace(enEdatKural, (tam, ons, dilim, zincir, parantez) => {
  const e = EN_EDAT[dilim.toLowerCase()];
  if (!e) return tam;
  const m = !ons ? e.charAt(0).toUpperCase() + e.slice(1) : e;
  return ons + m + (zincir ? zincir.toLowerCase() : "")
    + (parantez ? " " + parantez.trim() : "") + ", ";
});

kontrol('EN: morning edat alir (eski kuralin kacirdigi "significant" vakasi)',
  enUygula('Today will be mild, morning significant rain is expected.')
    === 'Today will be mild, in the morning, significant rain is expected.');
kontrol('EN: noon edat alir',
  enUygula('Today will be mild, noon UV is moderate.')
    === 'Today will be mild, at noon, UV is moderate.');
kontrol('EN: night edat alir',
  enUygula('Today will be mild, night temperatures drop.')
    === 'Today will be mild, at night, temperatures drop.');
kontrol('EN: evening davranisi KORUNDU (geriye uyum)',
  enUygula('Today will be mild, evening rain is possible.')
    === 'Today will be mild, in the evening, rain is possible.');
kontrol('EN: BUYUK harfli girdi de calisir',
  enUygula('Today will be mild, Evening rain is possible.')
    === 'Today will be mild, in the evening, rain is possible.');
kontrol('EN: cumle BASINDA buyuk harfle baslar',
  enUygula('Night temperatures will drop.') === 'At night, temperatures will drop.');

/* NEGATIF: baglac gelirse edat EKLENMEZ — "evening and night" ifadesi
 * "in the evening, and night" olmamali. */
/* Zincir TEK dilim gibi ele alinir; edat yalniz basa gelir. Aksi halde tek
 * dilimde edat var, ciftte yok olurdu — tutarsizlik. */
kontrol('zincir: morning and noon -> in the morning and noon',
  enUygula('Today will be mild, morning and noon (07:00–15:00) significant rain is expected.')
    === 'Today will be mild, in the morning and noon (07:00–15:00), significant rain is expected.');
kontrol('zincir: evening and night -> in the evening and night',
  enUygula('Today will be mild, evening and night rain is possible.')
    === 'Today will be mild, in the evening and night, rain is possible.');
kontrol('NEGATIF: cumle icinde gecen dilim adi (onunde "the") dokunulmaz',
  enUygula('Rain in the evening and night.') === 'Rain in the evening and night.');
/* Saat araligi parantezi dilim adinin ardindan gelebilir; kalip onu YUTAR ve
 * edattan SONRA yeniden yazar. Yutulmazsa parantez lookahead'i kiriyor ve
 * saatli cumlelerde edat hic eklenmiyordu (olculdu). */
kontrol('saat araligi parantezi edattan SONRA yazilir',
  enUygula('Today will be mild, morning (07:00–15:00) significant rain is expected.')
    === 'Today will be mild, in the morning (07:00–15:00), significant rain is expected.');
/* Kisaltmayla devam eden gercek ozet cumlesi: "noon UV is moderate".
 * Yalniz kucuk harf aramak bunu kaciriyordu. */
kontrol('kisaltmayla devam eden cumle de edat alir',
  enUygula('Today will be mild, noon UV is moderate.')
    === 'Today will be mild, at noon, UV is moderate.');

kontrol('EN edat tablosu kaynakta tanimli',
  /const EN_DILIM_EDATI = \{/.test(html) &&
  /morning: "in the morning"/.test(html) &&
  /noon: "at noon"/.test(html) &&
  /night: "at night"/.test(html));
/* Kalip artik `new RegExp` ile string'den kuruluyor; kontroller regex
 * literaline degil SOZLESMEYE bakar. */
kontrol('EN edat kurali bes dilimi de kapsar (ortak desen sabiti)',
  /const EN_DILIM_DESEN = "\(\?:\[Mm\]orning\|\[Nn\]oon\|\[Aa\]fternoon\|\[Ee\]vening\|\[Nn\]ight\)";/
    .test(html));
kontrol('EN edat kurali baglaclari disliyor',
  html.includes('and|or|to|through|until'));
kontrol('EN edat kurali zinciri kapsar (and <dilim> tekrari)',
  html.includes('s+and\\\\s+${EN_DILIM_DESEN}') ||
  /\+and\\\\s\+/.test(html));
kontrol('EN edat kurali saat parantezini yutar',
  html.includes('([^)]*\\\\))?,?'));
kontrol('EN edat lookahead harf sinifini kullanir (kisaltmalar dahil)',
  html.includes('(?=\\\\p{L})'));

console.log(`v10.8.42 i18n harf durumu: PASS (${gecen} kontrol)`);
