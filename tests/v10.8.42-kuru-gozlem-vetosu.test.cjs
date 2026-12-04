/*
 * v10.8.42 — KURAL C: gozlemle yalanlanmis model mutabakati.
 *
 * SAHA VAKASI (Marmarakoy/Bandirma, 23.09.2026 ~04:45 TSI, maintainer):
 * yerde damla yokken CANLI v10.8.39 ve TEST v10.8.41 once "Lokal Hafif
 * Yagis / Mikro Gecis", sonraki saat diliminde "Yagis Sinyali" gosterdi.
 *
 * Yayimli TEST ortaminda ayni an olculen girdiler:
 *   uydu H40B : DRY, 0 mm/sa, 9/9 nokta kuru (25 km), yas 22 dk,
 *               kalite 48 MEDIUM, kapsam ici, weakDry=false
 *   Core 3    : ECMWF 0 mm kod 3, GFS 0,2 mm kod 51, ICON 1,2 mm kod 61
 *
 * Bu test veto kapisinin hem ACILDIGINI hem de KOTUYE KULLANILAMADIGINI
 * kilitler. Gevsetme ve sertlestirme mutasyonlari ayri ayri EXIT 1 uretmeli.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.GH_TEST_ROOT
  ? path.resolve(process.env.GH_TEST_ROOT)
  : path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function functionBlock(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} missing`);
  const brace = html.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    if (html[i] === '}' && --depth === 0) return html.slice(start, i + 1);
  }
  assert.fail(`${name} closing brace missing`);
}

function constLine(name) {
  const match = html.match(new RegExp(`^const ${name} = [^;]+;`, 'm'));
  assert.ok(match, `${name} missing`);
  return match[0];
}

let vetoSource = functionBlock('modelMutabakatiniYalanlayanKuruGozlem');
const vetoSourceOrijinal = vetoSource;

/* Mutasyonlar: kapi gercekten calisiyor mu, yoksa test her sey icin mi
 * yesil yaniyor? Ikisi de ayri ayri sinanir. */
if (process.env.GH_TEST_MUTATION === 'veto-hepsini-gecir') {
  vetoSource = vetoSource.replace(
    'if (!adaptor) return false;',
    'if (!adaptor) return false;\n  return true;'
  );
}
if (process.env.GH_TEST_MUTATION === 'veto-hicbirini-gecirme') {
  vetoSource = vetoSource.replace(
    'if (!adaptor) return false;',
    'if (!adaptor) return false;\n  return false;'
  );
}
if (process.env.GH_TEST_MUTATION === 'uzamsal-kapiyi-kaldir') {
  vetoSource = vetoSource
    .replace(/if \(!isValidNumber\(uzamsal\.cevreIslakOrani\)[\s\S]*?return false;/, '')
    .replace(/if \(isValidNumber\(uzamsal\.islakNoktaSayisi\)[\s\S]*?return false;/, '');
}
if (process.env.GH_TEST_MUTATION === 'kalite-kapisini-kaldir') {
  vetoSource = vetoSource.replace(
    /if \(!kaliteliKaynak && !zayifKanit\) return false;\n/, ''
  );
}
if (process.env.GH_TEST_MUTATION === 'tazelik-kapisini-kaldir') {
  vetoSource = vetoSource.replace(/if \(adaptor\.fresh !== true\) return false;\n/, '');
}
if (process.env.GH_TEST_MUTATION === 'uydu-anlamli-modeli-vetolasin') {
  vetoSource = vetoSource.replace(
    /if \(!dogrudanOlcum && modelAnlamli === true\) return false;\n/, '');
}
if (process.env.GH_TEST_MUTATION === 'A-seviyesini-kalitesiz-birak') {
  vetoSource = vetoSource.replace(
    'const kaliteliKaynak = dogrudanOlcum\n    || adaptor.qualityBand === "MEDIUM" || adaptor.qualityBand === "HIGH";',
    'const kaliteliKaynak = adaptor.qualityBand === "MEDIUM" || adaptor.qualityBand === "HIGH";');
}

if (process.env.GH_TEST_MUTATION === 'kanit-seviyesi-kapisini-kaldir') {
  vetoSource = vetoSource.replace(
    /if \(adaptor\.evidenceLevel !== "A" && adaptor\.evidenceLevel !== "B"\) return false;\n/, '');
}

/* Mutasyon SESSIZCE dusebilir: aranan kalip kodda degismisse `replace` hicbir
 * sey yapmaz ve test yesil yanar — yani mutasyon kontrolu korlesir. Bu tam
 * olarak 23.09.2026'da `kalite-kapisini-kaldir` ile yasandi (kapi yeniden
 * yazilmisti, mutasyon eski satiri ariyordu). Artik mutasyon istendigi halde
 * kaynagi DEGISTIRMEDIYSE test patlar. */
if (process.env.GH_TEST_MUTATION && vetoSource === vetoSourceOrijinal) {
  throw new Error(
    `MUTASYON UYGULANMADI: ${process.env.GH_TEST_MUTATION} — aranan kalip kodda yok, ` +
    'mutasyon kontrolu korlesmis. Mutasyon desenini guncelleyin.');
}

const source = [
  constLine('DRY_VETO_MIN_SAMPLES'),
  functionBlock('isValidNumber'),
  vetoSource
].join('\n');

const ctx = {};
vm.runInNewContext(`${source}\nthis.veto = modelMutabakatiniYalanlayanKuruGozlem;`, ctx);
const veto = ctx.veto;

let gecen = 0;
function kontrol(ad, kosul) {
  assert.ok(kosul, `BASARISIZ: ${ad}`);
  gecen += 1;
}

/* Marmarakoy 23.09.2026 04:52 — yayimli TEST ortamindan birebir alinan adaptor. */
function marmarakoy(ekle = {}) {
  const temelUzamsal = {
    ornekSayisi: 9,
    merkezGecerli: true,
    merkezIslak: false,
    merkezMmSaat: 0,
    medyanMmSaat: 0,
    azamiMmSaat: 0,
    islakNoktaSayisi: 0,
    cevreIslakOrani: 0,
    komsulukKm: 25
  };
  /* `spatial` ACIKCA verildiyse (null dahil) oldugu gibi kullanilir; yalniz
   * verilmediginde taban uzamsal ozet uygulanir. Nesne verildiginde alanlar
   * tabanin uzerine yazilir. Bu ayrim olmadan `spatial: null` vakasi sessizce
   * tabana donuyordu ve test kendi kurdugu senaryoyu sinamiyordu. */
  const ozelUzamsalVar = Object.prototype.hasOwnProperty.call(ekle, 'spatial');
  const uzamsal = !ozelUzamsalVar
    ? temelUzamsal
    : (ekle.spatial && typeof ekle.spatial === 'object'
      ? Object.assign({}, temelUzamsal, ekle.spatial)
      : ekle.spatial);

  const digerleri = Object.assign({}, ekle);
  delete digerleri.spatial;

  return Object.assign({
    source: 'h40b',
    sourceType: 'satellite',
    evidenceLevel: 'B',
    status: 'available',
    wet: false,
    weakDry: false,
    coverage: true,
    fresh: true,
    occurrenceOnly: false,
    qualityBand: 'MEDIUM',
    qualityIndex: 48,
    ageMinutes: 22,
    rainRateMmH: 0,
    spatial: uzamsal
  }, digerleri);
}

// ── 1. ANA VAKA: veto acilmali ────────────────────────────────────────────
kontrol('Marmarakoy gercek girdisi veto uretir', veto(marmarakoy()) === true);
kontrol('HIGH kalite de veto uretir', veto(marmarakoy({ qualityBand: 'HIGH' })) === true);
kontrol('asgari ornek sayisinda veto uretir',
  veto(marmarakoy({ spatial: { ornekSayisi: 5 } })) === true);

// ── 2. SUPHE VETOYU DEGIL YAGISI KORUR ────────────────────────────────────
kontrol('gozlem yoksa veto yok', veto(null) === false);
kontrol('bos nesne veto uretmez', veto({}) === false);
kontrol('A seviyesi yer olcumu de veto uretir',
  veto(marmarakoy({ evidenceLevel: 'A', source: 'mrms', sourceType: 'radar' })) === true);
/* ANLAMLI model yagisini YALNIZ A-seviyesi dogrudan olcum veto edebilir. */
kontrol('A seviyesi ANLAMLI model yagisini veto EDEBILIR',
  veto(marmarakoy({ evidenceLevel: 'A', source: 'mrms', sourceType: 'radar' }),
    { modelAnlamli: true }) === true);
/* A-seviyesi kaynaklar kalite indeksi YAYIMLAMAYABILIR (ECCC, AMeDAS olcer,
 * kestirim yapmaz). Kalite yoklugu onlari zayiflatmamali. */
kontrol('A seviyesi kalite YAYIMLAMASA da veto uretir',
  veto(marmarakoy({ evidenceLevel: 'A', source: 'eccc', sourceType: 'radar',
    qualityBand: null, qualityIndex: null })) === true);
kontrol('A seviyesi kalitesiz + anlamli model -> yine veto uretir',
  veto(marmarakoy({ evidenceLevel: 'A', source: 'amedas', sourceType: 'ground',
    qualityBand: null, qualityIndex: null }), { modelAnlamli: true }) === true);
/* Model yedegi (best_match) gozlem degildir: bir modelin tahmini baska bir
 * modelin tahminini veto edemez. 23.09.2026 yerel kosusunda H40B alinamayinca
 * bu yedek devreye girmisti; kapinin ikinci katmani bunu eler. */
kontrol('model yedegi (seviye D) veto uretmez',
  veto(marmarakoy({ evidenceLevel: 'D', source: 'best_match', sourceType: 'model' })) === false);
kontrol('kanit seviyesi yoksa veto uretmez',
  veto(marmarakoy({ evidenceLevel: null })) === false);
kontrol('bilinmeyen kanit seviyesi veto uretmez',
  veto(marmarakoy({ evidenceLevel: 'C' })) === false);
kontrol('islak gozlem veto uretmez', veto(marmarakoy({ wet: true })) === false);
kontrol('wet bilinmiyorsa veto yok', veto(marmarakoy({ wet: null })) === false);
kontrol('zayif kuru oy veto uretmez', veto(marmarakoy({ weakDry: true })) === false);
kontrol('bayat gozlem veto uretmez', veto(marmarakoy({ fresh: false })) === false);
kontrol('kapsam disi veto uretmez', veto(marmarakoy({ coverage: false })) === false);
kontrol('status available degilse veto yok',
  veto(marmarakoy({ status: 'unavailable' })) === false);
/* ZAYIF KANIT: LOW bant iz seviyesinde veto verir, anlamli model yagisini
 * curutemez. Olculdu (23.09.2026): Bandirma'da H40B kalite 38 -> LOW; Adana
 * ve Trabzon'da ayni turda 100 -> HIGH. LOW'u tumden elemek, duzeltmeyi
 * kalitenin salinimina baglar. */
kontrol('DUSUK kalite iz seviyesinde veto uretir',
  veto(marmarakoy({ qualityBand: 'LOW', qualityIndex: 38 })) === true);
kontrol('DUSUK kalite ANLAMLI model yagisini veto edemez',
  veto(marmarakoy({ qualityBand: 'LOW', qualityIndex: 38 }), { modelAnlamli: true }) === false);
kontrol('GECERSIZ kalite hicbir seviyede veto uretmez',
  veto(marmarakoy({ qualityBand: 'INVALID' })) === false &&
  veto(marmarakoy({ qualityBand: 'INVALID' }), { modelAnlamli: false }) === false);
kontrol('kalite bandi yok VE olusum kaynagi degilse veto yok',
  veto(marmarakoy({ qualityBand: null, occurrenceOnly: false })) === false);
/* H63 ailesi: yalniz olusum bildirir ve kalite YAYIMLAMAZ (kalitesi dusuk
 * degil). Kuru hukmu kabul edilir ama ZAYIF kanit GUCLU iddiayi curutemez. */
kontrol('olusum kaynagi (kalitesiz) iz seviyesinde veto uretir',
  veto(marmarakoy({ occurrenceOnly: true, qualityBand: null, qualityIndex: null,
    source: 'h63', spatial: { azamiMmSaat: null } })) === true);
kontrol('olusum kaynagi ANLAMLI model yagisini veto edemez',
  veto(marmarakoy({ occurrenceOnly: true, qualityBand: null, qualityIndex: null,
    source: 'h63', spatial: { azamiMmSaat: null } }), { modelAnlamli: true }) === false);
/* KARADENIZREF VAKASI (AGY, 23.09.2026): kiyi yagisini iskalayan uydu, kuvvetli
 * model mutabakatini ezmemeli. Yer istasyonu 43 mm olcerken uydu DRY diyordu. */
kontrol('KARADENIZREF: h40b DRY + MEDIUM kalite, anlamli modelde veto YOK',
  veto(marmarakoy({ source: 'h40b', qualityBand: 'MEDIUM', qualityIndex: 46 }),
    { modelAnlamli: true }) === false);
kontrol('olusum kaynagi + DUSUK bant da zayif kanit sayilir (iz seviyesi)',
  veto(marmarakoy({ occurrenceOnly: true, qualityBand: 'LOW' })) === true);
kontrol('olusum kaynagi + DUSUK bant anlamli modeli veto edemez',
  veto(marmarakoy({ occurrenceOnly: true, qualityBand: 'LOW' }), { modelAnlamli: true }) === false);
/* v10.8.42 DARALTMA (KaradenizRef riski): B-seviyesi uydu — kalitesi ne olursa
 * olsun — ANLAMLI model yagisini veto EDEMEZ. Uydu bulut tepesini olcer;
 * kiyi/orografik yagisi iskalamasi meteorolojik bir gercektir. */
kontrol('NEGATIF: kaliteli UYDU anlamli model yagisini veto EDEMEZ',
  veto(marmarakoy(), { modelAnlamli: true }) === false);
kontrol('kaliteli uydu IZ seviyesinde hala veto uretir (Marmarakoy kazanimi)',
  veto(marmarakoy(), { modelAnlamli: false }) === true);

// ── 3. UZAMSAL KAPI: tek islak komsu vetoyu dusurur ───────────────────────
kontrol('merkez gecersizse veto yok',
  veto(marmarakoy({ spatial: { merkezGecerli: false } })) === false);
kontrol('merkez islaksa veto yok',
  veto(marmarakoy({ spatial: { merkezIslak: true } })) === false);
kontrol('tek islak komsu vetoyu dusurur',
  veto(marmarakoy({ spatial: { islakNoktaSayisi: 1, cevreIslakOrani: 0.11 } })) === false);
kontrol('cevre islak orani sifirdan buyukse veto yok',
  veto(marmarakoy({ spatial: { cevreIslakOrani: 0.05 } })) === false);
kontrol('azami mm sifirdan buyukse veto yok',
  veto(marmarakoy({ spatial: { azamiMmSaat: 0.2 } })) === false);
kontrol('yetersiz ornek sayisi veto uretmez',
  veto(marmarakoy({ spatial: { ornekSayisi: 4 } })) === false);
kontrol('uzamsal ozet yoksa veto yok', veto(marmarakoy({ spatial: null })) === false);
kontrol('ornekSayisi sayi degilse veto yok',
  veto(marmarakoy({ spatial: { ornekSayisi: null } })) === false);
kontrol('cevreIslakOrani sayi degilse veto yok',
  veto(marmarakoy({ spatial: { cevreIslakOrani: null } })) === false);

// ── 4. KAPSAM SOZLESMESI: kaynak kodunda kilitli olmasi gerekenler ────────
const kuralCBlok = html.slice(
  html.indexOf('KURAL C: GÖZLEMLE YALANLANMIŞ MODEL MUTABAKATI'),
  html.indexOf('function rainHeroMonotonicDecision(')
);
kontrol('veto yalniz Su An hero kapsaminda oldugunu belgeler',
  /Yalnız "Şu An" hero/.test(kuralCBlok));

const kuralADali = html.slice(
  html.indexOf('v10.8.42 KURAL C (Marmarakoy 23.09.2026)'),
  html.indexOf('} else if (!currentRainSolidEvidence && !nearbyOnlyHero && !radarKuruCeliski')
);
kontrol('KURAL A dali vetoyu kosuluna almis',
  /coreRainConsensus\.consensus[^\n]*&& !gozlemKuruYalanladi/.test(kuralADali));
kontrol('veto gozlemAdaptor uzerinden hesaplanir',
  /modelMutabakatiniYalanlayanKuruGozlem\(gozlemAdaptor, \{/.test(html));
/* GPT bug avi BUG-02 (23.09.2026): bayrak artik tek degiskende hesaplanir;
 * hero vetosu ve gozlem asamasi AYNI degeri kullanir. Ayrintili kilit:
 * tests/v10.8.42-gpt-bug-avi.test.cjs bolum 2. */
kontrol('cagri yeri modelAnlamli bayragini gecirir',
  /const kuruVetoModelAnlamli = coreRainConsensus\?\.significantConsensus === true\s*\n\s*\|\| practicalPrecip >= WEAK_RAIN_MIN_MM;/.test(html)
  && /modelMutabakatiniYalanlayanKuruGozlem\(gozlemAdaptor, \{\s*modelAnlamli: kuruVetoModelAnlamli/.test(html));

/* Gerekce durustlugu: model susturulmaz, hakem olmaktan cikarilir.
 * Cumle HEM modelin ongorusunu HEM olcumun yoklugunu sylemeli. */
const gerekce = 'Modeller bu saat için yağış öngörüyor; uydu gözlemi konumda ve çevresinde yağış ölçmüyor, bu yüzden şu an yağış doğrulanmadı.';
kontrol('kuru veto gerekcesi kaynakta var', html.includes(gerekce));
kontrol('gerekce EN sozlugunde var',
  new RegExp(`"${gerekce.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}":\\s*"The models forecast`).test(html));
kontrol('gerekce DE sozlugunde var',
  new RegExp(`"${gerekce.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}":\\s*"Die Modelle sagen`).test(html));

/* Kapsam disinda kalmasi gerekenler: veto yalniz hero dalinda kullanilir.
 * Yagis miktari, saatlik/haftalik tahmin ve semsiye karari dokunulmaz. */
kontrol('veto tek cagri noktasina bagli',
  (html.match(/modelMutabakatiniYalanlayanKuruGozlem\(gozlemAdaptor, \{/g) || []).length === 1);
kontrol('veto tek kez tanimlanmis',
  (html.match(/function modelMutabakatiniYalanlayanKuruGozlem\(/g) || []).length === 1);


/* ── 5. SOGUK ACILIS YEDEGI: TEK SEFERLIK YENIDEN DENEME ──────────────────
 * OLCULDU (23.09.2026, yayimli TEST, 6 tur): yedege YALNIZ sayfanin ilk
 * acilisinda dusuluyor; sonraki turlarda h40b 6/6 geliyor. Yedege dusen
 * gozlem eskiden bir sonraki periyodik tazelemeye (10 DAKIKA) kadar oyle
 * kaliyordu ve o sure boyunca yagisin tek hakemi model oluyordu. */
/* Dilim fonksiyonun KENDI sinirlariyla alinir; sabit karakter uzakligi veya
 * yoruma dayali capa kullanilmaz (CLAUDE.md v10.8.19 dersi). */
const retryFnBas = html.indexOf('async function refreshPrecipObservationShadow');
const retryFnSon = html.indexOf('\n}', html.indexOf('return result;', retryFnBas));
const retryBlok = html.slice(retryFnBas, retryFnSon);
kontrol('retry dilimi gercekten fonksiyon govdesi',
  retryFnBas > 0 && retryFnSon > retryFnBas && retryBlok.length > 1000);
kontrol('yeniden deneme yalniz model yedeginde tetiklenir',
  /result\?\.modelYedegi === true && options\.yenidenDeneme !== true/.test(retryBlok));
kontrol('yeniden deneme TEK sefer (bayrak tasiniyor)',
  /yenidenDeneme: true/.test(retryBlok));
kontrol('koordinat sahipligi denetleniyor',
  /if \(key !== selectedWeatherCoordKey\) return;/.test(retryBlok));
kontrol('arada gercek gozlem geldiyse yeniden deneme yapilmaz',
  /guncel\.modelYedegi !== true\) return;/.test(retryBlok));
kontrol('yeniden deneme arka plan olarak kosar (ana akisi bekletmez)',
  /background: true/.test(retryBlok));
kontrol('yeniden deneme gecikmesi sabitle tanimli',
  /const PRECIP_OBSERVATION_RETRY_MS = 25 \* 1000;/.test(html));
kontrol('periyodik tazeleme araligi degismedi (10 dk)',
  /const PRECIP_OBSERVATION_REFRESH_MS = 10 \* 60 \* 1000;/.test(html));


/* ── 6. EUMETSAT ZAMAN ONBELLEGI: BASARISIZLIK KISA TUTULUR ───────────────
 * OLCULDU (23.09.2026, yayimli TEST, Marmarakoy, cagri izleme):
 *   #0 14733 ms -> h63/STALE, #1 12875 ms -> h63/STALE,
 *   #2 (onbellekYok:true) 2045 ms -> h63/STALE
 * ayni anda modul dogrudan: h40b/DRY 1544 ms.
 * Sebep: Capabilities zaman asimina ugrayinca basarisizlik BASARIYLA AYNI
 * 5 dakikalik sureyle onbellege yaziliyordu ve onbellekYok bunu atlamiyordu;
 * gecici tikaniklik kaynagi 5 dk erisilemez yapiyordu. */
const precipSrc = fs.readFileSync(path.join(root, 'reality-precip.js'), 'utf8');
kontrol('basarili ve basarisiz onbellek omru AYRI sabitlerde',
  /var EUM_ZAMAN_ONBELLEK_MS = 5 \* 60 \* 1000;/.test(precipSrc) &&
  /var EUM_ZAMAN_BASARISIZ_ONBELLEK_MS = 20 \* 1000;/.test(precipSrc));
kontrol('omur degere gore secilir (deger varsa uzun, yoksa kisa)',
  /var omur = \(onbellek && onbellek\.deger\)\s*\n\s*\? EUM_ZAMAN_ONBELLEK_MS\s*\n\s*: EUM_ZAMAN_BASARISIZ_ONBELLEK_MS;/.test(precipSrc));
kontrol('gecerlilik kontrolu artik sabit 5 dk degil',
  !/simdi - onbellek\.zaman < 5 \* 60 \* 1000/.test(precipSrc));
/* Basarisiz onbellek omru, gozlem yeniden denemesinden KISA olmali; aksi
 * halde yeniden deneme yine onbellekten okur ve hicbir sey degismez. */
const retryMs = Number((html.match(/const PRECIP_OBSERVATION_RETRY_MS = (\d+) \* 1000;/) || [])[1]) * 1000;
const basarisizMs = Number((precipSrc.match(/var EUM_ZAMAN_BASARISIZ_ONBELLEK_MS = (\d+) \* 1000;/) || [])[1]) * 1000;
kontrol('basarisiz onbellek omru < gozlem yeniden deneme gecikmesi',
  basarisizMs > 0 && retryMs > 0 && basarisizMs < retryMs);

console.log(`  (ek) basarisiz onbellek ${basarisizMs / 1000} sn < yeniden deneme ${retryMs / 1000} sn`);


/* ── 7. YAKIN CEVRE DALI MODEL SINYALINI SILMEZ ──────────────────────────
 * SAHA (Ornekli/Bandirma 23.09.2026 09:21, ayni dakika A/B):
 *   CANLI v10.8.39 -> "Lokal Hafif Yagis / Mikro Gecis",
 *                     gerekce "Core 3 cogunlugu su an yagis bildiriyor"
 *   TEST  v10.8.42 -> "Yakin cevrede yagis alani var; konumda olculmedi",
 *                     gerekce modellerden HIC soz etmiyor
 * maintainer 09:17: "hafif ciseleme devam ediyor... semsiye gerekir."
 * Konumda yagis VARDI; TEST bilgi kaybi yapiyordu.
 *
 * Duzeltme DAR: metin, ikon ve rank DEGISMEZ; yalniz hesaplanan
 * modelSignificant artik atilmaz ve gerekce onu soyler. */
const ycSrc = [
  constLine('TRACE_RAIN_MAX_MM'), constLine('WEAK_RAIN_MIN_MM'),
  constLine('MEANINGFUL_RAIN_MIN_MM'),
  functionBlock('isValidNumber'), functionBlock('numericOrZero'),
  'function wmo(c){return{rainy:[51,53,55,61,63,65,71,73,75,80,81,82].includes(Number(c))};}',
  functionBlock('traceRainSignalFromValues'),
  functionBlock('significantRainSignalFromValues'),
  functionBlock('coreTraceRainConsensus'),
  functionBlock('coreConsensusHeroDecision'),
  functionBlock('rainHeroMonotonicDecision')
].join('\n');
const ycCtx = {};
vm.runInNewContext(`${ycSrc}\nthis.vote=coreTraceRainConsensus; this.decide=rainHeroMonotonicDecision;`, ycCtx);
const ycM = (k, mm, code, prob) => ({ available: true, currentSlotFresh: true,
  source: { key: k }, precipitation: mm, weatherCode: code, precipProb: prob, humidity: 90 });

const anlamliOy = ycCtx.vote([ycM('ecmwf', 1.3, 61, 73), ycM('gfs', 0.6, 61, 73), ycM('icon', 0.4, 61, 73)]);
const izOy = ycCtx.vote([ycM('ecmwf', 0.2, 51, 55), ycM('gfs', 0.2, 51, 51), ycM('icon', 0.3, 80, 80)]);
const yakinHero = { seviye: 'B', tur: 'satellite', nearbyOnly: true, solid: false,
  taze: true, uzamsalDestek: true, dusukKalite: false, mm: null, siddet: 'light' };

const ycAnlamli = ycCtx.decide(yakinHero, anlamliOy, 0.6);
kontrol('yakin cevre metni DEGISMEDI',
  ycAnlamli.text === 'Yakın çevrede yağış alanı var; konumda ölçülmedi');
kontrol('yakin cevre rank 0 KORUNDU (konumda yagis sinyaline donusmez)',
  ycAnlamli.rank === 0);
kontrol('yakin cevre ikonu DEGISMEDI', ycAnlamli.icon === 'bi-exclamation-triangle');
kontrol('hesaplanan model sinyali ARTIK ATILMIYOR',
  ycAnlamli.modelSignificant === true);
kontrol('uydu sinyali yakin cevrede yine de false',
  ycAnlamli.satelliteSignificant === false);
kontrol('NEGATIF: model anlamli degilse modelSignificant false kalir',
  ycCtx.decide(yakinHero, izOy, 0).modelSignificant === false);
kontrol('NEGATIF: yakin cevre hicbir model girdisinde Yagis Sinyali olmaz',
  ycCtx.decide(yakinHero, anlamliOy, 0.6).text !== 'Yağış Sinyali' &&
  ycCtx.decide(yakinHero, izOy, 0).text !== 'Yağış Sinyali');

const ycGerekce = 'Modeller bu saat için konumda da yağış öngörüyor.';
kontrol('yakin cevre gerekcesi model sinyalini soyler', html.includes(ycGerekce));
kontrol('gerekce TR/EN/DE uclusu tam',
  (html.match(new RegExp(ycGerekce.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length === 3);
kontrol('gerekce yalniz mutabakat varken eklenir',
  /coreRainConsensus\?\.consensus/.test(html));

console.log(`v10.8.42 kuru gozlem vetosu: PASS (${gecen} kontrol)`);
