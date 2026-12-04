'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const RealityPrecip = require('../reality-precip.js');

const ROOT = path.resolve(__dirname, '..');
const htmlSource = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// index.html içerisinden ilgili fonksiyon bloklarını izole test etmek için context oluşturuyoruz
function extractFunction(src, fnName) {
  const re = new RegExp(`function\\s+${fnName}\\s*\\([\\s\\S]*?\\)\\s*\\{`, 'm');
  const match = re.exec(src);
  if (!match) throw new Error(`Function not found: ${fnName}`);
  const start = match.index;
  let depth = 0;
  let end = start;
  let inString = false;
  let stringChar = '';
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    const next = src[i + 1];
    if (inLineComment) {
      if (c === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (c === '*' && next === '/') { inBlockComment = false; i++; }
      continue;
    }
    if (inString) {
      if (c === '\\') { i++; continue; }
      if (c === stringChar) { inString = false; }
      continue;
    }
    if (c === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (c === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      inString = true;
      stringChar = c;
    } else if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  return src.substring(start, end);
}

const mockStorage = {};
const localStorage = {
  getItem: k => (Object.prototype.hasOwnProperty.call(mockStorage, k) ? mockStorage[k] : null),
  setItem: (k, v) => { mockStorage[k] = String(v); },
  removeItem: k => { delete mockStorage[k]; },
  clear: () => { for (const k in mockStorage) delete mockStorage[k]; }
};

const sandbox = {
  window: { RealityPrecip },
  RealityPrecip,
  localStorage,
  YAGIS_GOZLEM_SON_DEPO: 'gh_yagis_gozlem_son_v1',
  yagisGozlemSonKayit: null,
  precipObservationMemory: { key: '', value: null, checkedAt: 0 },
  Date,
  Math,
  Number,
  String,
  JSON,
  safeTimeMs: val => {
    if (!val) return null;
    const ms = Date.parse(String(val));
    return Number.isFinite(ms) ? ms : null;
  },
  precipObservationCoordKey: (lat, lon) => {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return null;
    return `${Number(lat).toFixed(4)},${Number(lon).toFixed(4)}`;
  },
  precipObservationExperimentalEnabled: () => true,
  precipObservationGroundTruthEnabled: () => false,
  heroDogrulamaZamanAsimi: new Set(),
  settlementSession: { coordKey: '40.3522,27.9767', sources: { precipitation: { routeCandidate: true, terminalState: 'LOADING' } } },
  settlementSourceIsTerminal: s => !!s && ['SETTLED', 'ERROR', 'UNAVAILABLE', 'OUT_OF_COVERAGE', 'TERMINAL'].includes(s.terminalState)
};

const codeToRun = `
${extractFunction(htmlSource, 'yagisGozlemiTazelikDogrula')}
${extractFunction(htmlSource, 'getCurrentPrecipObservation')}
${extractFunction(htmlSource, 'yagisGozlemSonKaydet')}
${extractFunction(htmlSource, 'yagisGozlemSonAl')}
${extractFunction(htmlSource, 'heroGozlemDogrulamaDurumu')}
`;

vm.createContext(sandbox);
vm.runInContext(codeToRun, sandbox);

let checks = 0;
function check(name, cond, info = '') {
  checks++;
  assert.ok(cond, `${name}${info ? `: ${info}` : ''}`);
  console.log(`PASS [${checks}] ${name}`);
}

console.log('--- v10.8.46 Önbellek Tazelik ve Yaş Kontrolü Testi Başlıyor ---');

// TEST 1: RealityPrecip.tazelikDogrula fonksiyonu mevcudiyeti ve doğruluğu
check('RealityPrecip.tazelikDogrula fonksiyonu tanımlı', typeof RealityPrecip.tazelikDogrula === 'function');

// TEST 2: Zaman damgası olmayan gözlem reddedilmeli
const damgasizKuru = {
  kaynak: 'h40b',
  durum: 'DRY',
  islak: false,
  damga: null
};
const resDamgasiz = sandbox.yagisGozlemSonKaydet('40.3522,27.9767', damgasizKuru);
check('Zaman damgasız gözlem yagisGozlemSonKaydet tarafından reddedildi', resDamgasiz === false);
check('Zaman damgasız gözlem localStorage\'a yazılmadı', localStorage.getItem('gh_yagis_gozlem_son_v1') === null);
check('Zaman damgasız gözlem yagisGozlemSonAl null döndü', sandbox.yagisGozlemSonAl('40.3522,27.9767', 40.3522, 27.9767) === null);

// TEST 3: RAM'de zaman damgasız gözlem varsa getCurrentPrecipObservation reddetmeli ve RAM'i temizlemeli
sandbox.precipObservationMemory = {
  key: '40.3522,27.9767',
  value: damgasizKuru,
  checkedAt: Date.now()
};
const resRamDamgasiz = sandbox.getCurrentPrecipObservation(40.3522, 27.9767);
check('RAM\'deki damgasız gözlem getCurrentPrecipObservation tarafından reddedildi', resRamDamgasiz === null);
check('RAM\'deki geçersiz gözlem temizlendi', sandbox.precipObservationMemory.value === null);

// TEST 4: 35 dakika önceki (bayat) gözlem RAM'de bulunsa bile reddedilmeli
const otuzBesDkOnceMs = Date.now() - 35 * 60 * 1000;
const bayatGozlem = {
  kaynak: 'h40b', // h40b azamiYasDk: 30 dk
  durum: 'DRY',
  islak: false,
  damga: new Date(otuzBesDkOnceMs).toISOString()
};
sandbox.precipObservationMemory = {
  key: '40.3522,27.9767',
  value: bayatGozlem,
  checkedAt: Date.now()
};
const resRamBayat = sandbox.getCurrentPrecipObservation(40.3522, 27.9767);
check('RAM\'deki 35 dk önceki bayat gözlem getCurrentPrecipObservation tarafından reddedildi', resRamBayat === null);
check('RAM\'deki bayat gözlem bellekten silindi', sandbox.precipObservationMemory.value === null);

// TEST 5: Kalıcı önbellekteki 35 dakika önceki bayat gözlem de reddedilmeli
const resKaydetBayat = sandbox.yagisGozlemSonKaydet('40.3522,27.9767', bayatGozlem);
check('Bayat gözlem kaydetme isteği reddedildi', resKaydetBayat === false);

// TEST 6: Taze (5 dakika önceki) gözlem hem kaydedilmeli hem RAM ve kalıcı önbellekten dönebilmeli
const besDkOnceMs = Date.now() - 5 * 60 * 1000;
const tazeGozlem = {
  kaynak: 'h40b',
  durum: 'DRY',
  islak: false,
  damga: new Date(besDkOnceMs).toISOString()
};
const resKaydetTaze = sandbox.yagisGozlemSonKaydet('40.3522,27.9767', tazeGozlem);
check('Taze gözlem başarıyla kaydedildi', resKaydetTaze === true);

// RAM boşken getCurrentPrecipObservation kalıcı önbellekten taze veriyi okuyup RAM'i doldurmalı
sandbox.precipObservationMemory = { key: '', value: null, checkedAt: 0 };
const resAlinan = sandbox.getCurrentPrecipObservation(40.3522, 27.9767);
check('Taze gözlem kalıcı önbellekten başarıyla döndü', resAlinan !== null);
check('Dönen taze gözlemin yaşı dinamik olarak 5 dk hesaplandı', resAlinan && resAlinan.yasDakika === 5);
check('Dönen taze gözlem taze=true işaretli', resAlinan && resAlinan.taze === true);
check('RAM önbelleği dolduruldu', sandbox.precipObservationMemory.value !== null);

// TEST 7: RAM'deki taze gözlem doğrudan getCurrentPrecipObservation ile döndürülmeli
const resRamTaze = sandbox.getCurrentPrecipObservation(40.3522, 27.9767);
check('RAM\'deki taze gözlem başarıyla döndü', resRamTaze !== null && resRamTaze.yasDakika === 5);

// TEST 8: Konum değiştiğinde eski konumun RAM ve kalıcı önbelleği kullanılmamalı
const baskaKonum = sandbox.getCurrentPrecipObservation(41.0082, 28.9784); // İstanbul
check('Farklı koordinat sorgulandığında eski gözlem döndürülmedi', baskaKonum === null);

// TEST 9: 30 dakika 20 saniyelik gözlem milisaniye hassasiyetiyle reddedilmeli (Math.round yuvarlama hatası engeli)
const otuzDkYirmiSnOnce = Date.now() - (30 * 60 + 20) * 1000;
const otuzDkYirmiSnGozlem = {
  kaynak: 'h40b', // azamiYasDk: 30 dk
  durum: 'DRY',
  islak: false,
  damga: new Date(otuzDkYirmiSnOnce).toISOString()
};
const resTazelikOtuzYirmi = RealityPrecip.tazelikDogrula(otuzDkYirmiSnGozlem, Date.now());
check('30 dk 20 sn gözlem RealityPrecip.tazelikDogrula tarafından milisaniye düzeyinde reddedildi', resTazelikOtuzYirmi === null);
const resKaydetOtuzYirmi = sandbox.yagisGozlemSonKaydet('40.3522,27.9767', otuzDkYirmiSnGozlem);
check('30 dk 20 sn gözlem yagisGozlemSonKaydet tarafından reddedildi', resKaydetOtuzYirmi === false);

// TEST 10: 29 dakika 50 saniyelik gözlem sınır içinde olduğu için kabul edilmeli
const yirmiDokuzDkElliSnOnce = Date.now() - (29 * 60 + 50) * 1000;
const yirmiDokuzDkElliSnGozlem = {
  kaynak: 'h40b',
  durum: 'DRY',
  islak: false,
  damga: new Date(yirmiDokuzDkElliSnOnce).toISOString()
};
const resTazelikYirmiDokuz = RealityPrecip.tazelikDogrula(yirmiDokuzDkElliSnGozlem, Date.now());
check('29 dk 50 sn gözlem RealityPrecip.tazelikDogrula tarafından kabul edildi', resTazelikYirmiDokuz !== null && resTazelikYirmiDokuz.taze === true);

// TEST 11: heroGozlemDogrulamaDurumu - RAM'de bayat veri varken ve ağ isteği devam ediyorken erken 'alinamadi' DÖNMEMELİ, 'bekleniyor' dönmeli
localStorage.clear();
sandbox.yagisGozlemSonKayit = null;
sandbox.precipObservationMemory = {
  key: '40.3522,27.9767',
  value: bayatGozlem, // 35 dk önceki bayat gözlem
  checkedAt: Date.now()
};
sandbox.settlementSession = {
  coordKey: '40.3522,27.9767',
  sources: {
    precipitation: {
      routeCandidate: true,
      terminalState: 'LOADING' // Ağ isteği henüz devam ediyor
    }
  }
};
sandbox.heroDogrulamaZamanAsimi.clear();
const resDogrulamaBayatRam = sandbox.heroGozlemDogrulamaDurumu('40.3522,27.9767', false, 40.3522, 27.9767);
check('RAM\'de bayat veri varken yeni istek sürüyorsa erken alinamadi verilmedi, bekleniyor döndü', resDogrulamaBayatRam === 'bekleniyor');
check('RAM\'deki bayat veri temizlendi', sandbox.precipObservationMemory.value === null);

// TEST 12: heroGozlemDogrulamaDurumu - Ağ isteği gerçekten bittiğinde veya hata aldığında 'alinamadi' dönmeli
sandbox.settlementSession.sources.precipitation.terminalState = 'ERROR';
const resDogrulamaTerminalHata = sandbox.heroGozlemDogrulamaDurumu('40.3522,27.9767', false, 40.3522, 27.9767);
check('Ağ isteği sonuçlandığında ve gözlem alınamadığında alinamadi döndü', resDogrulamaTerminalHata === 'alinamadi');

console.log(`\nBAŞARILI: Toplam ${checks} önbellek tazelik kontrolü eksiksiz geçti!`);
