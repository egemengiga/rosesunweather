// v10.9.05 Piper yuksek kaliteli ses (TEST pilotu) — TARAYICISIZ, AGSIZ sozlesme ve mantik testi.
//   A. Ilk acilis: modul yuklenince Worker / fetch / Cache Storage / AudioContext HIC kullanilmaz.
//   B. Varsayilan standart ses; okumaDurumu karari (kapali / kurulu-degil / hazir / yok / kurulum).
//   C. Dis dosyalar: yalniz jsdelivr + huggingface, sabit surum/commit, 64 hex SHA-256, boyutlar.
//   D. Ses tablosu: 4 dil, Rusca kadin YOK ve gerekcesi; lisans alani dolu; tum sozlukler ayni anahtarlar.
//   E. Worker: dogrulamadan once onbellege yazmaz; tek is parcacigi; fonemleyici her cagrida taze ornek.
//   F. Service worker: Piper dosyalari zorunlu onbellekte yok, capraz istege karismaz, rsw-piper-v1 silinmez.
//   G. Yayin: worker WHITELIST icinde; ?v= surumle ayni; sunucuda TTS servisi/API anahtari yok.
//   H. Sesli okuma baglantisi: Piper dali ayni parcalari okur, durdur/dil/konum Piper i da keser.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KOK = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const WORKER = fs.readFileSync(path.join(KOK, 'piper-tts-worker.js'), 'utf8');
const SW = fs.readFileSync(path.join(KOK, 'service-worker.js'), 'utf8');
const DEPLOY = fs.readFileSync(path.join(KOK, 'deploy_all.sh'), 'utf8');

let kontrol = 0;
const hatalar = [];
const dogrula = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const esit = (gercek, beklenen, mesaj) => dogrula(gercek === beklenen, `${mesaj} (beklenen ${JSON.stringify(beklenen)}, gelen ${JSON.stringify(gercek)})`);

const ACILIS = '<script id="gh-piper-ses">';
const bas = HTML.indexOf(ACILIS);
dogrula(bas > 0, 'gh-piper-ses blogu yok');
const BLOK = HTML.slice(bas + ACILIS.length, HTML.indexOf('</script>', bas));
dogrula(BLOK.length > 20000 && BLOK.includes('function pkKurulumBaslat'), 'blok bos/eksik cikarildi');
const SURUM = (HTML.match(/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/)
  || HTML.match(/<title>RoseSun Weather - v(\d+\.\d+\.\d+)<\/title>/) || [])[1];
dogrula(/^10\.9\.\d\d$/.test(SURUM || ''), `baslik surumu okunur (${SURUM}); ses modulu v10.9.05 ten beri`);

// ------------------------------------------------------------- sahte ortam
function ortamKur({ depo = {}, dil = 'tr' } = {}) {
  const sayac = { worker: 0, fetch: 0, caches: 0, audio: 0, kayit: [] };
  const localStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(depo, k) ? depo[k] : null),
    setItem: (k, v) => { depo[k] = String(v); sayac.kayit.push(k); },
    removeItem: k => { delete depo[k]; }
  };
  const elemanlar = {};
  const document = {
    getElementById: id => elemanlar[id] || null,
    documentElement: { lang: dil },
    body: { children: [], appendChild: () => {} },
    addEventListener: () => {}, removeEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, contains: () => false } })
  };
  const cachesSahte = new Proxy({}, { get: () => { sayac.caches += 1; return async () => false; } });
  const window = {
    addEventListener: () => {}, isSecureContext: true, crypto: { subtle: {} },
    AudioContext: function SahteSes() { sayac.audio += 1; this.state = 'running'; }
  };
  const ctx = {
    window, document, localStorage, console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Map, Set, JSON, Math, Date, Object, Array, Number, String,
    navigator: {}, activeLanguage: dil, caches: cachesSahte,
    Worker: function SahteWorker() { sayac.worker += 1; this.postMessage = () => {}; this.terminate = () => {}; },
    fetch: () => { sayac.fetch += 1; return Promise.reject(new Error('ag yok')); },
    WebAssembly: { validate: () => true }, MutationObserver: undefined, showStatus: () => {}
  };
  window.Worker = ctx.Worker;
  vm.createContext(ctx);
  vm.runInContext(BLOK, ctx);
  return { ctx, sayac, depo, piper: ctx.window.ghPiperSes };
}

// ------------------------------------------------------------- A. ilk acilis yuksuz
{
  const { sayac, piper } = ortamKur();
  dogrula(!!piper && typeof piper.okumaDurumu === 'function', 'window.ghPiperSes disa acik');
  esit(sayac.worker, 0, 'acilista Worker baslatilmaz');
  esit(sayac.fetch, 0, 'acilista ag istegi yok');
  esit(sayac.caches, 0, 'acilista Cache Storage a bakilmaz');
  esit(sayac.audio, 0, 'acilista ses baglami kurulmaz');
  esit(sayac.kayit.length, 0, 'acilista localStorage a yazilmaz');
  piper.okumaDurumu('tr');
  esit(sayac.worker + sayac.fetch + sayac.caches, 0, 'okumaDurumu senkron ve agsiz (worker/onbellek yok)');
  dogrula(!/^function /m.test(BLOK), 'satir basi function yok (IIFE; test duzenekleri ^function toplar)');
  dogrula(/^\(function ghPiperSesModulu\(\) \{\n  "use strict";/m.test(BLOK), 'modul IIFE + use strict');
  const ic = BLOK.slice(BLOK.indexOf('(function ghPiperSesModulu'));
  const tirnakli = ic.split('\n').filter(l => /^\s*(\/\/|\/\*|\*)/.test(l) && /["']/.test(l));
  esit(tirnakli.length, 0, `modul ici yorumlarda tirnak/kesme yok: ${tirnakli.slice(0, 2).join(' | ')}`);
}

// ------------------------------------------------------------- B. karar
{
  const T = 'rsw_ses_tercihi_v1', K = 'rsw_piper_kurulu_v1';
  esit(ortamKur().piper.okumaDurumu('tr'), 'kapali', 'varsayilan: standart ses (kapali)');
  esit(ortamKur({ depo: { [T]: '{"kalite":"standart","cinsiyet":"kadin"}' } }).piper.okumaDurumu('tr'), 'kapali', 'standart tercih');
  esit(ortamKur({ depo: { [T]: '{"kalite":"piper","cinsiyet":"kadin"}' } }).piper.okumaDurumu('en'), 'kurulu-degil', 'piper secili ama indirilmemis');
  const kurulu = JSON.stringify({ 'en-kadin': { surum: '1', kod: 'en_US-ljspeech-medium', zaman: 1 } });
  esit(ortamKur({ depo: { [T]: '{"kalite":"piper","cinsiyet":"kadin"}', [K]: kurulu } }).piper.okumaDurumu('en'), 'hazir', 'kurulu ses: hazir');
  esit(ortamKur({ depo: { [T]: '{"kalite":"piper","cinsiyet":"kadin"}', [K]: kurulu } }).piper.okumaDurumu('tr'), 'kurulu-degil', 'TR sesi ayri kurulur');
  esit(ortamKur({ depo: { [T]: '{"kalite":"piper","cinsiyet":"kadin"}', [K]: kurulu } }).piper.okumaDurumu('ru'), 'yok', 'ru: haklari dogrulanmis ses yok, standart ses');
  // Tek sesli diller: cinsiyet tercihi ne olursa olsun ayni ses (cinsiyet iddiasi yok)
  const trTek = JSON.stringify({ 'tr-tek': { surum: '1', kod: 'tr_TR-ema_lightning-fp32' }, 'de-tek': { surum: '1', kod: 'de_DE-mls-medium' } });
  for (const c of ['kadin', 'erkek']) {
    esit(ortamKur({ depo: { [T]: `{"kalite":"piper","cinsiyet":"${c}"}`, [K]: trTek } }).piper.okumaDurumu('tr'), 'hazir', `TR tek ses (${c} tercihi)`);
    esit(ortamKur({ depo: { [T]: `{"kalite":"piper","cinsiyet":"${c}"}`, [K]: trTek } }).piper.okumaDurumu('de'), 'hazir', `DE tek ses (${c} tercihi)`);
    esit(ortamKur({ depo: { [T]: `{"kalite":"piper","cinsiyet":"${c}"}` } }).piper.okumaDurumu('tr'), 'kurulu-degil', `TR tek ses indirilmemis (${c})`);
  }
  const eskiKod = JSON.stringify({ 'en-kadin': { surum: '1', kod: 'baska-model', zaman: 1 } });
  esit(ortamKur({ depo: { [T]: '{"kalite":"piper","cinsiyet":"kadin"}', [K]: eskiKod } }).piper.okumaDurumu('en'), 'kurulu-degil', 'model kodu degisince eski kurulum gecersiz');
  esit(ortamKur({ depo: { [T]: 'bozuk{', [K]: 'bozuk' } }).piper.okumaDurumu('tr'), 'kapali', 'bozuk depo kaydi standart sese duser');
  // TEST pilotunda indirilmis, artik yayinlanmayan sesler sessizce yuklenmez
  const eskiPilot = JSON.stringify({ 'tr-kadin': { surum: '1', kod: 'tr_TR-ilkiz-medium' }, 'tr-erkek': { surum: '1', kod: 'tr_TR-dfki-medium' },
    'de-kadin': { surum: '1', kod: 'de_DE-kerstin-low' }, 'de-erkek': { surum: '1', kod: 'de_DE-thorsten-medium' }, 'ru-erkek': { surum: '1', kod: 'ru_RU-denis-medium' } });
  for (const [d, c, beklenen] of [['tr', 'kadin', 'kurulu-degil'], ['tr', 'erkek', 'kurulu-degil'], ['de', 'kadin', 'kurulu-degil'], ['de', 'erkek', 'kurulu-degil'], ['ru', 'erkek', 'yok']]) {
    esit(ortamKur({ depo: { [T]: `{"kalite":"piper","cinsiyet":"${c}"}`, [K]: eskiPilot } }).piper.okumaDurumu(d), beklenen, `eski pilot kurulumu ${d}-${c} kullanilmaz`);
  }
  const { piper: p2 } = ortamKur({ depo: { [T]: '{"kalite":"piper","cinsiyet":"erkek"}', [K]: JSON.stringify({ 'en-erkek': { surum: '1', kod: 'en_US-norman-medium' } }) } });
  esit(p2.okumaDurumu('en'), 'hazir', 'Ingilizce erkek kurulu: hazir');
  dogrula(p2.kurulumSuruyor() === false, 'kurulum yokken kurulumSuruyor false');
}

// ------------------------------------------------------------- C/D. dosyalar ve sesler
{
  const { piper } = ortamKur();
  const sesler = piper.sesler();
  const calisma = piper.calisma();
  const yok = piper.yok();
  const anahtarlar = Object.keys(sesler).sort();
  esit(anahtarlar.join(','), 'de-tek,en-erkek,en-kadin,tr-tek', 'ses tablosu: yalniz haklari dogrulanmis sesler');
  for (const a of ['ru-kadin', 'ru-erkek']) esit(yok[a], 'lisansYok', `${a}: gerekce metni var`);
  esit(Object.keys(yok).sort().join(','), 'ru-erkek,ru-kadin', 'yalniz Rusca icin ses yok');
  esit(sesler['en-kadin'].kod, 'en_US-ljspeech-medium', 'Ingilizce kadin = LJSpeech');
  esit(sesler['en-erkek'].kod, 'en_US-norman-medium', 'Ingilizce erkek = Norman');
  for (const a of ['en-kadin', 'en-erkek']) esit(sesler[a].lisans, 'Public domain', `${a}: lisans kamu mali`);
  esit(sesler['tr-tek'].motor + '|' + sesler['tr-tek'].lisans + '|' + sesler['tr-tek'].kod, 'ema|Apache-2.0|tr_TR-ema_lightning-fp32', 'TR = EMA Lightning (Apache-2.0)');
  esit(sesler['de-tek'].motor + '|' + sesler['de-tek'].lisans + '|' + sesler['de-tek'].konusmaci, 'piper|CC BY 4.0|1', 'DE = MLS, konusmaci 1 (CC BY 4.0)');
  for (const a of anahtarlar) if (a.endsWith('-tek')) dogrula(!/kadin|erkek|female|male|frau|mann/i.test(JSON.stringify(sesler[a])), `${a}: tek seste cinsiyet iddiasi yok`);
  const tablo = BLOK.slice(BLOK.indexOf('const PK_SESLER = {'), BLOK.indexOf('const PK_YOK'));
  dogrula(tablo.length > 500 && !/ilkiz|dfki|kerstin|thorsten|denis|irina|dmitri|ruslan|99eren99|lessac|ryan|rraaww|silero|vosk/i.test(tablo), 'haklari belirsiz / lessac-ryan soylu model ses tablosunda yok');
  const izinli = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/|huggingface\.co\/)/;
  const dosyalar = [...Object.values(calisma)];
  for (const [a, s] of Object.entries(sesler)) {
    dogrula(/^[a-z]{2}_[A-Z]{2}-[a-z_]+-(low|medium|fp32)$/.test(s.kod), `${a}: model kodu`);
    dogrula(['piper', 'ema'].includes(s.motor || 'piper'), `${a}: motor bilinen`);
    dogrula(typeof s.lisans === 'string' && s.lisans.length >= 3, `${a}: lisans dolu`);
    dogrula(Number.isFinite(s.f0) && s.f0 > 60 && s.f0 < 300, `${a}: olculen F0 belgeli`);
    if (a.endsWith('-kadin')) dogrula(s.f0 >= 165, `${a}: kadin etiketi olculen perdeyle tutarli (>= 165 Hz)`);
    if (a.endsWith('-erkek')) dogrula(s.f0 <= 150, `${a}: erkek etiketi olculen perdeyle tutarli (<= 150 Hz)`);
    dogrula(izinli.test(s.ornek), `${a}: ornek ses izinli kaynaktan`);
    const ds = s.motor === 'ema' ? Object.values(s.dosyalar) : [s.model, s.yapilandirma];
    if (s.motor === 'ema') esit(Object.keys(s.dosyalar).sort().join(','), 'emaCozucu,emaMeta,emaMetin,emaNormal,emaSes', `${a}: EMA dosya kumesi`);
    else {
      dogrula(s.model.boyut > 15e6 && s.model.boyut < 80e6, `${a}: model boyutu makul`);
      dogrula(s.yapilandirma.boyut > 1000 && s.yapilandirma.boyut < 20000, `${a}: yapilandirma boyutu`);
    }
    for (const d of ds) dogrula(/\/resolve\/[0-9a-f]{40}\//.test(d.url), `${a}: sabit commit adresi ${d.url}`);
    dosyalar.push(...ds);
  }
  for (const d of dosyalar) {
    dogrula(izinli.test(d.url), `izinli kaynak: ${d.url}`);
    dogrula(/^[0-9a-f]{64}$/.test(d.sha256), `64 hex SHA-256: ${d.url}`);
    dogrula(Number.isInteger(d.boyut) && d.boyut > 0, `boyut: ${d.url}`);
  }
  dogrula(/onnxruntime-web@1\.17\.3\/dist\/ort\.wasm-core\.min\.js$/.test(calisma.ortJs.url), 'ORT sabit surum, yalniz wasm cekirdegi');
  dogrula(/@diffusionstudio\/piper-wasm@1\.0\.0\//.test(calisma.fonemJs.url), 'fonemleyici sabit surum');
  esit(new Set(dosyalar.map(d => d.sha256)).size, dosyalar.length, 'her dosyanin ozeti farkli (kopyala-yapistir yok)');
  const ilkKurulum = ['ortJs', 'ortWasmSimd', 'fonemJs', 'fonemWasm', 'fonemData'].reduce((t, k) => t + calisma[k].boyut, 0) + sesler['en-kadin'].model.boyut + sesler['en-kadin'].yapilandirma.boyut;
  dogrula(ilkKurulum > 90e6 && ilkKurulum < 95e6, `ilk EN kurulum ~93 MB (${ilkKurulum})`);
  const trKurulum = calisma.ortJs.boyut + calisma.ortWasmSimd.boyut + Object.values(sesler['tr-tek'].dosyalar).reduce((x, d) => x + d.boyut, 0);
  dogrula(trKurulum > 40e6 && trKurulum < 50e6, `ilk TR (EMA) kurulum ~47 MB, fonemleyici yok (${trKurulum})`);
  const deKurulum = ['ortJs', 'ortWasmSimd', 'fonemJs', 'fonemWasm', 'fonemData'].reduce((x, k) => x + calisma[k].boyut, 0) + sesler['de-tek'].model.boyut + sesler['de-tek'].yapilandirma.boyut;
  dogrula(deKurulum > 100e6 && deKurulum < 110e6, `ilk DE (MLS) kurulum ~106 MB (${deKurulum})`);
  // Sozlukler
  const metin = HTML.slice(HTML.indexOf('const PK_METIN = {'), HTML.indexOf('const pk = {', HTML.indexOf('const PK_METIN = {')));
  const sozluk = vm.runInNewContext(`(${metin.replace('const PK_METIN = ', '').replace(/;\s*$/, '')})`);
  const duz = (o, on = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? duz(v, `${on}${k}.`) : [`${on}${k}`]));
  const trAnahtar = duz(sozluk.tr).sort().join(',');
  for (const d of ['en', 'de', 'ru']) esit(duz(sozluk[d]).sort().join(','), trAnahtar, `${d} sozlugu TR ile ayni anahtarlar`);
  for (const d of ['tr', 'en', 'de', 'ru']) {
    const bos = duz(sozluk[d]).filter(k => !k.split('.').reduce((o, x) => o[x], sozluk[d]));
    esit(bos.length, 0, `${d}: bos metin yok`);
  }
  const enTum = JSON.stringify(sozluk.en) + JSON.stringify(sozluk.de);
  dogrula(!/[çğışÇĞİŞ]/.test(enTum), 'EN/DE metinlerinde Turkce harf sizintisi yok');
  dogrula(!/[ğışĞİŞ]/.test(JSON.stringify(sozluk.ru)), 'RU metinlerinde Turkce harf sizintisi yok');
  for (const d of ['tr', 'en', 'de', 'ru']) dogrula(/\{yuzde\}/.test(sozluk[d].ilerleme) && /\{alinan\}/.test(sozluk[d].ilerleme), `${d}: ilerleme gercek bayttan`);
}

// ------------------------------------------------------------- E. worker
{
  const iIndir = WORKER.indexOf('const tampon = await indir(v, m.id, sayac);');
  const iDogrula = WORKER.indexOf('await dogrula(v, tampon);', iIndir);
  const iYaz = WORKER.indexOf('await onbellegeYaz(onbellek, v, tampon, m.id);', iIndir);
  dogrula(iIndir > 0 && iDogrula > iIndir && iYaz > iDogrula, 'worker: indir -> SHA-256 dogrula -> sonra onbellege yaz');
  dogrula(/crypto\.subtle\.digest\("SHA-256"/.test(WORKER), 'worker SHA-256 kullanir');
  dogrula(/if \(konum !== varlik\.boyut\) throw hata\("butunluk"/.test(WORKER), 'eksik indirme kabul edilmez');
  dogrula(/ort\.env\.wasm\.numThreads = 1;/.test(WORKER) && /ort\.env\.wasm\.proxy = false;/.test(WORKER), 'tek is parcacigi, proxy yok (COOP/COEP gerekmez)');
  dogrula(/instantiateWasm:/.test(WORKER) && /async function fonemle\(metin\) \{\n  const modul = await fonemModulu\(\);/.test(WORKER), 'fonemleyici her cagrida taze ornek (OOM duzeltmesi)');
  dogrula(/importScripts\(adres\)/.test(WORKER) && /URL\.createObjectURL\(new Blob\(\[tampon\]/.test(WORKER), 'betikler yalniz dogrulanmis bayttan (blob) yuklenir');
  dogrula(!/importScripts\("http/.test(WORKER) && !/importScripts\(v\./.test(WORKER), 'dogrulanmamis uzak betik yuklenmez');
  dogrula(/credentials: "omit"/.test(WORKER), 'CDN isteginde cerez/kimlik yok');
  dogrula(!/fetch\([^)]*metin/.test(WORKER) && (WORKER.match(/fetch\(/g) || []).length === 1 && /fetch\(varlik\.url,/.test(WORKER), 'worker yalniz sabit dosya adreslerini indirir; metin aga gitmez');
  dogrula(!/fetch\([^)]*(api|tts|speak)/i.test(WORKER), 'worker bir TTS servisine istek atmaz');
  dogrula(/if \(eksikler\.length && !m\.agIzni\) throw hata\("eksik"/.test(WORKER), 'normal okumada ag izni yok: eksikse indirmez, hata verir');
  dogrula(/if \(m\.motor === "ema"\) \{ await emaKur\(v, tamponlar\); durum\.motor = "ema"; return; \}/.test(WORKER) && /if \(durum\.motor === "ema"\) return emaSentez/.test(WORKER), 'worker: EMA motoru ayri kurulur ve sentezler');
  dogrula(/BigInt64Array\.from\(\[BigInt\(durum\.konusmaci\)\]\)/.test(WORKER) && /konuşmacı \$\{k\} modelde yok/.test(WORKER), 'worker: cok konusmacili modelde secilen sid, sinir disi reddedilir');
  dogrula(/ozcancelik\/ema-lightning-onnx/.test(WORKER) && /13c431db0356b2f7fafb1247cd823ec0d777c820/.test(WORKER) && /Apache License 2\.0/.test(WORKER) && /DEĞİŞİKLİKLER/.test(WORKER), 'worker: uyarlanan EMA kodu icin Apache-2.0 atfi + degisiklik notu');
  dogrula(!/webgpu/i.test(WORKER.replace(/WebGPU yolu yok|no WebGPU|\(WebGPU yolu yok\)/g, '')), 'worker: WebGPU yolu yok (yalniz WASM)');
  dogrula(![...WORKER].some(c => { const k = c.codePointAt(0); return (k < 32 && c !== '\n' && c !== '\t' && c !== '\r') || (k >= 0x200b && k <= 0x200f) || (k >= 0x202a && k <= 0x202e) || (k >= 0x2066 && k <= 0x2069) || k === 0x61c; }), 'worker kaynaginda gorunmez denetim karakteri yok (kacislarla yazili)');
}

// ------------------------------------------------------------- F. service worker
{
  const shell = SW.slice(SW.indexOf('const APP_SHELL = ['), SW.indexOf('];', SW.indexOf('const APP_SHELL = [')));
  dogrula(shell.length > 50 && !/piper|onnx|\.wasm/i.test(shell), 'Piper dosyalari zorunlu PWA onbelleginde YOK');
  dogrula(/if \(url\.origin !== self\.location\.origin\) return;/.test(SW), 'SW capraz kaynakli isteklere karismaz (CDN/HF)');
  dogrula(/key\.startsWith\("gercek-hava-"\) && key !== CACHE_NAME/.test(SW), 'SW yalniz gercek-hava- onekli eski onbellekleri siler (rsw-piper-v1 korunur)');
  dogrula(!/"rsw-piper|gercek-hava-piper/.test(BLOK) || /const PK_ONBELLEK = "rsw-piper-v1";/.test(BLOK), 'Piper onbellek adi gercek-hava- onekli degil');
  dogrula(!/piper/i.test(SW.slice(SW.indexOf('const isShellAsset'), SW.indexOf('if (isShellAsset)'))), 'worker betigi SW kabuk onbellegine alinmaz');
}

// ------------------------------------------------------------- G. yayin ve sinirlar
{
  dogrula(/^\s*piper-tts-worker\.js\s*$/m.test(DEPLOY.slice(DEPLOY.indexOf('WHITELIST=('), DEPLOY.indexOf(')', DEPLOY.indexOf('WHITELIST=(')))), 'worker deploy WHITELIST icinde');
  dogrula(BLOK.includes(`const PK_WORKER = "./piper-tts-worker.js?v=${SURUM}";`), 'worker adresi surumle ayni ?v= tasir');
  const wl = DEPLOY.slice(DEPLOY.indexOf('WHITELIST=('), DEPLOY.indexOf(')', DEPLOY.indexOf('WHITELIST=(')));
  dogrula(/^\s*THIRD_PARTY_NOTICES\.txt\s*$/m.test(wl), 'ucuncu taraf lisans bildirimi deploy WHITELIST icinde');
  const BILDIRIM = fs.readFileSync(path.join(KOK, 'THIRD_PARTY_NOTICES.txt'));
  dogrula(BILDIRIM.every(x => x < 128), 'lisans bildirimi saf ASCII (charset siz text/plain bozulmaz)');
  const bildirim = BILDIRIM.toString('utf8');
  for (const k of ['en_US-ljspeech-medium', 'en_US-norman-medium', 'onnxruntime-web', '1.17.3', 'piper-wasm', 'piper-phonemize', 'eSpeak NG', 'GPL-3.0-or-later',
    'ema-lightning-onnx/tree/13c431db0356b2f7fafb1247cd823ec0d777c820', 'canberkkkkkk/ema-lightning', 'normalizer-tr', 'VoxCPM2', 'not a real person', 'Apache License', 'TERMS AND CONDITIONS',
    'de_DE-mls-medium', 'speaker 4536', 'CC BY 4.0', 'arXiv:2012.03411', 'No gender is claimed',
    'https://github.com/rhasspy/espeak-ng', 'Copyright (c) Microsoft Corporation', 'Bryce Beattie', 'b4e358ffcb232591bf73a540e70f7de528e4174a']) dogrula(bildirim.includes(k), `lisans bildirimi: ${k}`);
  dogrula(BLOK.includes('lisansBag.href = "./THIRD_PARTY_NOTICES.txt";') && BLOK.includes('lisansBag.rel = "noopener";'), 'ayarlar panelinde lisans bildirimi baglantisi');
  dogrula(/pkSecenek\("ghSesKalite", "piper", pkMetin\("piper"\), piperNotu, secim\.kalite === "piper", !destek \|\| !dilVar\)/.test(BLOK), 'sesi olmayan dilde Piper secenegi pasif (gerekce notuyla)');
  dogrula(/cinsiyet\.hidden = secim\.kalite !== "piper" \|\| tek;/.test(BLOK), 'tek sesli dilde cinsiyet secimi gizli');
  dogrula(/motor: PK_SESLER\[anahtar\]\.motor \|\| "piper", konusmaci: PK_SESLER\[anahtar\]\.konusmaci \|\| 0,/.test(BLOK), 'worker a motor ve konusmaci iletilir');
  const kaliteMetni = HTML.slice(HTML.indexOf('const PK_METIN = {'), HTML.indexOf('const pk = {', HTML.indexOf('const PK_METIN = {')));
  dogrula(!/\(Piper\)/.test(kaliteMetni), 'kullaniciya gorunen metinde motor markasi (Piper) yok');
  dogrula(/yapay zekâ ile üretilen/.test(kaliteMetni) && /AI-generated/.test(kaliteMetni) && /KI-generierte/.test(kaliteMetni) && /голос ИИ/.test(kaliteMetni), '4 dilde yapay zeka sesi bildirimi (EMA model karti ister)');
  dogrula(!/api[_-]?key|authorization|bearer|elevenlabs|azure|polly|texttospeech\.googleapis/i.test(BLOK + WORKER), 'ucretli TTS / API anahtari yok');
  dogrula(!/rosesunweather\.com\/(api|tts)/i.test(BLOK + WORKER), 'RoseSun sunucusunda TTS ucu yok');
  dogrula(!/localStorage\.setItem\([^)]*(onnx|pcm|tampon|model)/i.test(BLOK), 'buyuk veri localStorage a yazilmaz');
  dogrula(/\bpkJsonYaz\(PK_TERCIH, \{ kalite: "piper"/.test(BLOK.slice(BLOK.indexOf('await motor.hazir;'))), 'Piper tercihi yalniz hazir (dogrulanmis) sonrasi yazilir');
  const kurulumGovde = BLOK.slice(BLOK.indexOf('async function pkKurulumBaslat'), BLOK.indexOf('function pkKurulumIlerleme'));
  esit((kurulumGovde.match(/pkJsonYaz\(PK_TERCIH/g) || []).length, 1, 'kurulumda tercih tek yerde (hazir sonrasi) yazilir');
  dogrula(/k\.alt === "indiriliyor"\) \{ if \(simdi - k\.sonIlerleme > 30000\)/.test(BLOK) && /simdi - k\.altBas > 120000/.test(BLOK), 'kurulum bekcisi: indirme 30 sn, hazirlik 120 sn');
  dogrula(/el\.setAttribute\("inert", ""\)/.test(BLOK) && /aria-modal", "true"/.test(BLOK), 'kurulum penceresi modal, sayfa inert');
  dogrula(/olay\.key === "Escape"/.test(BLOK) && /pkKurulumIptal/.test(BLOK), 'Esc / Iptal her zaman var');
  dogrula(/cubuk\.setAttribute\("data-belirsiz", "1"\);\n\s*cubuk\.removeAttribute\("aria-valuenow"\);/.test(BLOK) && /pkCubuk\(cubuk, null\);/.test(BLOK), 'yuzde bilinmeyen asamada belirsiz cubuk (sahte yuzde yok)');
  const piperCss = HTML.slice(HTML.indexOf('#ghSesAyarlari { max-width'), HTML.indexOf('#ghPiperUyari .gh-pu-metin'));
  dogrula(piperCss.length > 2000 && !/animation|@keyframes/.test(piperCss), 'v10.8.98: Piper arayuzunde animasyon/salinim yok (belirsiz cubuk hareketsiz)');
  dogrula(/cubuk\.setAttribute\("role", "progressbar"\)/.test(BLOK) && /aria-valuemax", "100"/.test(BLOK), 'ilerleme cubugu erisilebilir progressbar');
  dogrula(/<div id="ghSesAyarlari" role="region"[^>]*data-gh-ceviri-hazir>/.test(HTML) && /<details id="ghSesAyarlariKutu">/.test(HTML) && !/<details id="ghSesAyarlariKutu" open/.test(HTML), 'ayarlar bolumu kapali baslar, metni kendisi uretir');
  const iFeedback = HTML.indexOf('<div id="feedbackArea"'), iAyar = HTML.indexOf('<div id="ghSesAyarlari"'), iRozet = HTML.indexOf('<div id="cardDragBadge"');
  dogrula(iFeedback > 0 && iAyar > iFeedback && iRozet > iAyar, 'ayarlar sayfanin en altinda (geri bildirim satirinin altinda)');
  dogrula(!/<select[^>]*id="gh(Ses|Piper)/.test(HTML), 'ses ayarlarinda ikinci dil menusu yok');
}

// ------------------------------------------------------------- H. sesli okuma baglantisi
{
  const SBAS = HTML.indexOf('<script id="gh-sesli-okuma">');
  const SB = HTML.slice(SBAS, HTML.indexOf('</script>', SBAS));
  const baslat = SB.slice(SB.indexOf('  function ghSesliBaslat(secenek) {'), SB.indexOf('  /* renderCurrent her'));
  const iParca = baslat.indexOf('const parcalar = ghSesliParcalar(dil);');
  const iPiper = baslat.indexOf('if (piperDurumu === "hazir") return ghSesliPiperBaslat(dil, parcalar);');
  const iSes = baslat.indexOf('const sesler = ghSesliSesleriOku();');
  dogrula(iParca > 0 && iPiper > iParca && iSes > iPiper, 'Piper ayni normalize parcalari okur; standart ses yolu ondan sonra aynen');
  dogrula(/function ghSesliDurdur\(sebep\) \{[\s\S]{0,200}ghSesliPiperDurdur\(\);/.test(SB), 'durdur Piper okumasini da keser');
  dogrula(/if \(ghSesli\.motorTuru === "piper"\) return;/.test(SB), 'bekci Piper da tarayici motorunu denetlemez ama konumu denetler');
  dogrula(/ghSesliBaslat\(\{ standart: true \}\)/.test(SB), 'Piper hatasinda standart sesle okuma secenegi');
  dogrula(/kurulumSuruyor\(\)\) return;/.test(SB), 'kurulum surerken dugme yeni okuma baslatmaz');
  dogrula(/gozcu = new MutationObserver[\s\S]{0,300}ghSesliDurdur\("dil"\)/.test(SB), 'dil degisimi okumayi (Piper dahil) durdurur');
}

if (hatalar.length) {
  console.error(`piper-ses-v10.9.05: ${hatalar.length}/${kontrol} BASARISIZ`);
  hatalar.forEach(h => console.error('  - ' + h));
  process.exit(1);
}
console.log(`piper-ses-v10.9.05: ${kontrol}/${kontrol} kontrol gecti (ilk acilis yuksuz, karar, sabit/dogrulanmis dosyalar, ses ve lisans tablosu, 4 dil, worker, SW, yayin, sesli okuma baglantisi).`);
