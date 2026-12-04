/*
 * v10.7.68 — DENEYSEL KOL BAYRAĞI: ORIGIN SINIRI KAPISI
 *
 * NEDEN VAR: bu bayrağın "fail-closed" olduğunu bir tur boyunca iddia ettim ve
 * DEĞİLDİ. Kapı yalnız <meta name="gh-build"> damgasına ve localStorage'a
 * bakıyor, origin'e hiç bakmıyordu. Codex'in bağımsız denetimi (29.08.2026)
 * yakaladı.
 *
 * "Production paketinde damga yok" bugünkü deploy betiğine ait bir OLGUDUR;
 * kodun bir ÖZELLİĞİ değildir. Betik değişirse veya biri canlı origin'de
 * localStorage anahtarını set ederse deneysel kol canlıda açılırdı.
 *
 * Bu kapı davranışı sabitler: üretim fonksiyonu gerçek DOM/location taklidiyle
 * çalıştırılır ve canlı origin'lerde damga VE localStorage birlikte verilse
 * bile KAPALI kalmak zorundadır.
 *
 * NOT — ÇİFT KAPI: eşzamanlı çalışan başka bir ajan aynı sözleşmeyi
 * tests/gozlem-adaptoru-v10.7.68.test.cjs içine 9. bölüm olarak da ekledi.
 * O bölüm SİLİNMEDİ: peer'in çalışması aktifken sessizce kaldırmak yanlış
 * olurdu ve iki kapı da geçiyor. Bu dosya daha geniştir (taklit alt alan
 * adları, boş host, kod sözleşmesi ve mutasyon kanıtı). İkisi zamanla
 * ayrışmasın diye konsolidasyon ayrı bir turda yapılmalı.
 *
 * Çalıştırma: node tests/deneysel-bayrak-fail-closed.test.cjs
 */

const fs = require('fs');
const vm = require('vm');
const path = require('path');

const kaynak = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

let bulgular = [];
let sayac = 0;
function kontrol(iddia, gecti, kanit) {
  sayac++;
  if (!gecti) bulgular.push(`${iddia} | ${kanit}`);
}

// YORUM DUYARLI cikarici: Turkce yorumlardaki kesme isareti ("zoom-out'ta")
// basit surumu dize baslangici sanip govdeyi ERKEN KESIYOR.
function fonksiyonCikar(ad) {
  const bas = kaynak.indexOf('function ' + ad + '(');
  if (bas < 0) throw new Error(ad + ' bulunamadi');
  const acilis = kaynak.indexOf('{', bas);
  let derinlik = 0, tirnak = null, kacis = false, yorum = null;
  for (let i = acilis; i < kaynak.length; i++) {
    const ch = kaynak[i], sonraki = kaynak[i + 1];
    if (yorum === 'satir') { if (ch === '\n') yorum = null; continue; }
    if (yorum === 'blok') { if (ch === '*' && sonraki === '/') { yorum = null; i++; } continue; }
    if (tirnak) {
      if (kacis) kacis = false;
      else if (ch === '\\') kacis = true;
      else if (ch === tirnak) tirnak = null;
      continue;
    }
    if (ch === '/' && sonraki === '/') { yorum = 'satir'; i++; continue; }
    if (ch === '/' && sonraki === '*') { yorum = 'blok'; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { tirnak = ch; continue; }
    if (ch === '{') derinlik++;
    else if (ch === '}' && --derinlik === 0) return kaynak.slice(bas, i + 1);
  }
  throw new Error(ad + ' kapanisi bulunamadi');
}

// Uretim sabitlerini kaynaktan OKU; testte kopyalamak ikisinin ayrismasina
// izin verirdi ve kapinin anlami kaybolurdu.
function sabitCikar(ad) {
  const m = kaynak.match(new RegExp('const ' + ad + ' = ([^;]+);'));
  if (!m) throw new Error(ad + ' sabiti bulunamadi');
  return m[1].trim();
}

const govde = fonksiyonCikar('precipObservationExperimentalEnabled');

// Fonksiyonu, kontrol edilebilir bir sahte tarayici ortaminda kostur.
function bayrak({ host, damga = null, depo = null, protokol = 'https:', port = '' }) {
  // ONEMLI: yalniz hostname taklit etmek YANLIS YESIL uretiyordu (Codex
  // denetimi, 29.08.2026). Protokol ve port da gercekci kurulmali; kapi tam
  // origin uzerinden karar veriyor.
  const origin = protokol + '//' + host + (port ? ':' + port : '');
  const ctx = {
    GH_TEST_ORIGIN: eval(sabitCikar('GH_TEST_ORIGIN')),
    GH_BUILD_DAMGA_KALIBI: eval(sabitCikar('GH_BUILD_DAMGA_KALIBI')),
    location: { hostname: host, protocol: protokol, port: port, origin },
    document: {
      querySelector(sec) {
        if (!/gh-build/.test(sec)) return null;
        return damga === null ? null : { content: damga };
      }
    },
    localStorage: {
      getItem(k) { return (depo && depo[k] !== undefined) ? depo[k] : null; }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(govde, ctx);
  return ctx.precipObservationExperimentalEnabled();
}

const DAMGA = 'd36a06c';
const DEPO_ACIK = { gh_precip_observation_mode: 'experimental-active' };

console.log('Deneysel kol bayragi — origin sinirinin gercek davranisi\n');
console.log('  %-34s %-8s %-8s %s'.replace(/%-?\d*s/g, '%s'), '');
console.log('  ORIGIN                              DAMGA   DEPO     SONUC');
console.log('  ' + '-'.repeat(66));

function satir(ad, host, damga, depo, beklenen) {
  const s = bayrak({ host, damga, depo });
  console.log('  ' + ad.padEnd(36) +
    (damga ? 'var  ' : 'yok  ').padEnd(8) +
    (depo ? 'acik ' : 'yok  ').padEnd(9) +
    (s ? 'ACIK' : 'KAPALI') + (s === beklenen ? '' : '   <-- BEKLENEN ' + (beklenen ? 'ACIK' : 'KAPALI')));
  kontrol(`${ad}: ${beklenen ? 'ACIK' : 'KAPALI'} olmali`, s === beklenen, `sonuc=${s}`);
}

// --- CANLI ORIGIN'LER: her kombinasyonda KAPALI ----------------------------
// Kritik satirlar: damga VE localStorage birlikte verilse bile kapali kalmali.
for (const [ad, host] of [
  ['RoseSun ana production', 'rosesunweather.com'],
  ['canli Netlify', 'preview.example.invalid'],
  ['LegacyHost aynasi', 'legacy.example.invalid'],
  ['www LegacyHost', 'www.legacy.example.invalid'],
  // Cloudflare Worker origin'ini bu dosyada atlamistim; esszamanli calisan
  // ajanin gozlem-adaptoru icine ekledigi denetimden alindi (29.08.2026).
  ['Cloudflare Worker', 'proxy.example.invalid'],
  ['genel workers.dev', 'baska-proje.workers.dev'],
  ['bos host', '']
]) {
  satir(ad, host, null, null, false);
  satir(ad + ' + damga', host, DAMGA, null, false);
  satir(ad + ' + depo', host, null, DEPO_ACIK, false);
  satir(ad + ' + damga + depo', host, DAMGA, DEPO_ACIK, false);
}

// --- TEST ORIGIN: yalniz damgayla acik -------------------------------------
satir('TEST origin (damgasiz)', 'test.rosesunweather.com', null, null, false);
satir('TEST origin + damga', 'test.rosesunweather.com', DAMGA, null, true);
satir('TEST origin + bos damga', 'test.rosesunweather.com', '   ', null, false);

// --- DEV ORIGIN: yalniz acik tercihle --------------------------------------
satir('localhost (tercihsiz)', 'localhost', null, null, false);
satir('localhost + tercih', 'localhost', null, DEPO_ACIK, true);
satir('127.0.0.1 + tercih', '127.0.0.1', null, DEPO_ACIK, true);

// --- BENZER GORUNUP IZINSIZ OLAN ORIGIN'LER --------------------------------
// Resmi TEST hostuna benzeyen baska origin'ler kolu acamamali.
for (const [ad, host] of [
  ['sahte test alt alan', 'test.rosesunweather.com.saldirgan.com'],
  ['test kelimesi iceren canli', 'preview-test.example.invalid'],
  ['test oneki ama baska domain', 'test.rosesunweather.example.com']
]) {
  satir(ad, host, DAMGA, DEPO_ACIK, false);
}

// --- CODEX GIZLI NEGATIF MATRISI (29.08.2026) -----------------------------
// Onceki surum 35/35 PASS veriyordu ama asagidaki ALTI vakayi kaciriyordu;
// cunku yalniz hostname taklit ediliyor, tam origin ve damga BICIMI
// sinanmiyordu. Yanlis yesildi.
console.log('');
console.log('  CODEX GIZLI NEGATIFLERI');
console.log('  ' + '-'.repeat(66));
{
  const RESMI = 'test.rosesunweather.com';
  const gizliVakalar = [
    ['baska Netlify sitesi slug\'i', { host: 'preview.example.invalid', damga: 'd36a06c' }, false],
    ['damga "COP" (hex degil)',      { host: RESMI, damga: 'COP' }, false],
    ['damga 6 hex (kisa)',           { host: RESMI, damga: 'abc123' }, false],
    ['damga 41 hex (uzun)',          { host: RESMI, damga: 'a'.repeat(41) }, false],
    ['damga <script> enjeksiyonu',   { host: RESMI, damga: '<script>x</script>' }, false],
    ['resmi host ama http://',       { host: RESMI, damga: 'd36a06c', protokol: 'http:' }, false],
    ['resmi host ama ozel port',     { host: RESMI, damga: 'd36a06c', port: '8443' }, false],
    ['resmi TEST + 7 hex',           { host: RESMI, damga: 'd36a06c' }, true],
    ['resmi TEST + 40 hex',          { host: RESMI, damga: 'a'.repeat(40) }, true],
    ['resmi TEST + <sha>-kirli',     { host: RESMI, damga: 'd36a06c-kirli' }, true]
  ];
  for (const [ad, o, beklenen] of gizliVakalar) {
    const r = bayrak(o);
    console.log('  ' + ad.padEnd(32) + (r ? 'ACIK' : 'KAPALI') +
      (r === beklenen ? '' : '   <-- BEKLENEN ' + (beklenen ? 'ACIK' : 'KAPALI')));
    kontrol(`gizli negatif — ${ad}: ${beklenen ? 'ACIK' : 'KAPALI'} olmali`, r === beklenen, `sonuc=${r}`);
  }
}

// Damga kalibi PAKETLEYICI ile ayni mi? Ayrisirlarsa kapi ya yanlislikla
// acilir ya da gecerli bir TEST build'inde kapali kalir.
{
  const fsx = require('fs');
  const damgalayici = fsx.readFileSync(path.join(__dirname, '..', 'scripts', 'test-paketi-damgala.py'), 'utf8');
  const uretim = sabitCikar('GH_BUILD_DAMGA_KALIBI');
  kontrol('damga kalibi paketleyicinin biciminde olmali',
    /\[0-9a-f\]\{7,40\}/.test(uretim), uretim);
  kontrol('paketleyici de ayni araligi kullanmali',
    /\[0-9a-f\]\{7,40\}/.test(damgalayici), 'damgalayicida kalip bulunamadi');
  kontrol('paketleyici -kirli ekini uretebilmeli',
    /-kirli/.test(damgalayici), '-kirli yok');
  kontrol('uretim kalibi -kirli ekini kabul etmeli',
    /-kirli/.test(uretim), uretim);
}

// --- KOD SOZLESMESI: origin kontrolu fonksiyonda GERCEKTEN var mi? ---------
kontrol('fonksiyon location.hostname okumali',
  /location\.hostname/.test(govde), 'hostname okunmuyor');
kontrol('fonksiyon protokolu okumali', /location\.protocol/.test(govde), 'protocol okunmuyor');
kontrol('fonksiyon portu okumali', /location\.port/.test(govde), 'port okunmuyor');
kontrol('fonksiyon TAM origin ile karsilastirmali',
  /GH_TEST_ORIGIN/.test(govde), 'tam origin karsilastirmasi yok');
kontrol('damga BICIMI denetlenmeli (varligi yetmez)',
  /GH_BUILD_DAMGA_KALIBI/.test(govde), 'damga kalibi kullanilmiyor');
kontrol('origin izinli degilse erken donus olmali',
  /if\s*\(!testOrigin\s*&&\s*!devOrigin\)\s*return false;/.test(govde),
  'erken donus bulunamadi');

console.log('');
if (bulgular.length) {
  console.log(`deneysel-bayrak-fail-closed: ${bulgular.length} BULGU / ${sayac} kontrol`);
  bulgular.slice(0, 15).forEach(b => console.log('  - ' + b));
  process.exit(1);
}
console.log(`deneysel-bayrak-fail-closed: PASS — ${sayac} kontrol, 0 bulgu`);
