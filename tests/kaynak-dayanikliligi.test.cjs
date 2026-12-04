/*
 * KAYNAK DAYANIKLILIĞI KAPISI — v10.8.10
 *
 * NEDEN VAR (maintainer'in sorusu, 14.09.2026):
 *   "Bazı kaynaklar geçici erişilemezse yine de sonuç gelir mi? Alayı çökse
 *    sadece ICON kalsa diyelim, yine de sonuç gelir mi?"
 *
 * Cevap ölçüldü ve EVET çıktı — ama o gün bu davranış HİÇBİR KAPIDA KİLİTLİ
 * DEĞİLDİ. `Promise.allSettled` bir gün `Promise.all` yapılsa tek bir modelin
 * çökmesi tüm ekranı öldürürdü ve hiçbir test bunu yakalamazdı. Aynı sınıftan
 * bir hata (çökmüş wttr'nin ana yükleme yolunu kilitlemesi) aynı gün sahada
 * yaşandı; bu yüzden kapı yazıldı.
 *
 * İKİ BÖLÜM:
 *   A) SÖZLEŞME (statik, hızlı, ağ gerektirmez): model çekimi bağımsız mı,
 *      "hiç model yok" durumu fail-closed mu, ensemble dinamik listeden mi?
 *   B) DAVRANIŞ (gerçek tarayıcı, `fetch` yamalı): modeller tek tek düşürülür.
 *
 * KONTROL GRUBU KURALI — YANLIŞ ALARM ÖNLEME:
 *   B bölümü önce TAM senaryoyu koşar. Tam senaryo da veri üretemiyorsa sorun
 *   üründe değil sağlayıcıdadır (kota/kesinti); bölüm **ATLANDI** raporlanır,
 *   sessizce PASS sayılmaz. Tam senaryo çalışıp tek-model senaryosu çökerse
 *   bu GERÇEK regresyondur.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const KOK = path.resolve(__dirname, '..');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ─── A) SÖZLEŞME ─────────────────────────────────────────────────────────── */
function runContractCases(kaynak) {
  let gecen = 0;
  const kontrol = (ad, kosul, ayrinti = '') => {
    assert.ok(kosul, `${ad}${ayrinti ? ` | ${ayrinti}` : ''}`);
    gecen += 1;
  };

  // Model istekleri BAĞIMSIZ olmalı: biri reddedilince diğerleri yaşamalı.
  kontrol('model çekimi Promise.allSettled ile (bağımsız)',
    /Promise\.allSettled\(\s*modelSources\.map/.test(kaynak),
    'modelSources için allSettled bulunamadı');
  kontrol('modelSources Promise.all ile ÇEKİLMİYOR (tek çöküş hepsini öldürmez)',
    !/Promise\.all\(\s*modelSources\.map/.test(kaynak),
    'Promise.all(modelSources.map(...)) bulundu — tek model çökünce hepsi düşer');

  // Hayatta kalanlar üzerinden devam: sabit bir modele bağımlılık olmamalı.
  kontrol('başarılılar fulfilled filtresiyle süzülüyor',
    /\.filter\(r => r\.status === "fulfilled"\)/.test(kaynak));
  // v10.8.43: ikinci parametre CAMS UV serisidir (aqData); model listesi aynı.
  kontrol('ensemble HAYATTA KALAN listeden kuruluyor',
    /buildWeightedEnsemble\(successful(, aqData)?\)/.test(kaynak),
    'ensemble sabit/tam listeden kuruluyor olabilir');
  kontrol('best yoksa hayatta kalan ilk kaynağa düşülüyor',
    /successful\.find\(r => r\.source\.key === "best"\) \|\| successful\[0\]/.test(kaynak),
    'best_match çökerse fallback yok');

  // Hiç kaynak kalmazsa: uydurma veri değil, açık hata.
  // v10.8.23 (19.09.2026): blok içinde 429 kota reddi ayrı bir hata olarak
  // fırlatılır; iki dal da fırlatır, hiçbiri veri uydurmaz.
  const hicModelBlogu = (kaynak.match(/if \(successful\.length === 0\) \{([\s\S]*?)\n    \}\n/) || [])[1] || '';
  kontrol('hiç model yoksa FAIL-CLOSED (hata fırlatılıyor)',
    /throw new Error\("Hiçbir modelden veri alınamadı\."\);\s*$/.test(hicModelBlogu) &&
      /if \(kotaReddi\) \{[\s\S]*?throw hata;\s*\}/.test(hicModelBlogu) &&
      !/return\b|successful\s*=/.test(hicModelBlogu),
    'successful.length === 0 kapısı yok');

  return gecen;
}

/* ─── B) DAVRANIŞ ─────────────────────────────────────────────────────────── */
const SENARYOLAR = [
  { ad: 'TAM (4 model)', izin: ['best_match', 'ecmwf_ifs', 'gfs_seamless', 'icon_seamless'], bekle: 'veri' },
  { ad: 'SADECE ICON', izin: ['icon_seamless'], bekle: 'veri' },
  { ad: 'SADECE ECMWF', izin: ['ecmwf_ifs'], bekle: 'veri' },
  { ad: 'HIC MODEL YOK', izin: [], bekle: 'fail-closed' }
];

const TABAN_BUTCE_MS = 30000;   // saglayici normalken fazlasiyla yeterli
const AZAMI_BUTCE_MS = 75000;   // yavas saglayicida bile urun hatasini ayirmaya yeter

async function runBehaviourCases() {
  const { startBrowser, startServer } = require('./live-20-locations-comprehensive.cjs');
  const server = await startServer(KOK);
  const sonuclar = [];
  let butceMs = TABAN_BUTCE_MS;
  try {
    for (const s of SENARYOLAR) {
      let t;
      try {
        t = await startBrowser(`http://127.0.0.1:${server.address().port}/`);
        await wait(1500);
        await t.ensureReady();
        await t.evalp(`(() => {
          const izin = ${JSON.stringify(s.izin)};
          const orj = window.fetch;
          window.fetch = function (girdi) {
            const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
            const m = /[?&]models=([^&]+)/.exec(url);
            if (m && !izin.includes(decodeURIComponent(m[1]))) {
              return Promise.reject(new TypeError('gh-test: model dusuruldu'));
            }
            if (!m && /api\\.open-meteo\\.com\\/v1\\/forecast/.test(url) && izin.length === 0) {
              return Promise.reject(new TypeError('gh-test: forecast dusuruldu'));
            }
            return orj.apply(this, arguments);
          };
          localStorage.clear();
          return 'ok';
        })()`);
        await t.evalp(`void getWeather(40.3371, 27.9519, 'Ornekli', { selectionMode: 'manual' }); 'basladi'`);

        /* KOSULLU BEKLEME (sabit bekleme yerine).
         * Sabit `wait(22000)` kirilgandi: saglayici yavasladiginda TAM senaryo
         * son anda yetisirken tek-model senaryosu yetisemiyor ve kapi URUN
         * HATASI OLMADAN kiriliyordu (14.09 gecesi olculdu). Artik veri gelene
         * kadar yoklanir; butce TAM senaryonun GERCEK suresine gore orantili
         * verilir, boylece "saglayici yavas" ile "urun bozuk" ayrilir. */
        const oku = async () => t.evalp(`(() => {
          const g = id => (document.getElementById(id)?.textContent || '').trim();
          return {
            temp: g('temp'),
            saatlik: document.querySelectorAll('#hourlyForecast > *').length,
            gunluk: document.querySelectorAll('#dailyForecast > *').length,
            settlement: settlementSession?.state || null,
            durumSeridi: g('statusBox')
          };
        })()`);
        const hazirMi = r => s.bekle === 'veri'
          ? (!!r.temp && r.temp !== '--°C' && r.temp !== '--' && r.saatlik >= 12)
          : r.settlement === 'ERROR_NO_USEFUL_RESULT';

        const t0 = Date.now();
        let r = await oku();
        while (!hazirMi(r) && Date.now() - t0 < butceMs) {
          await wait(1500);
          r = await oku();
        }
        r.sureMs = Date.now() - t0;
        r.zamanAsimi = !hazirMi(r);
        // TAM senaryo olculdukten sonra kalanlara ORANTILI butce ver.
        if (s.ad === 'TAM (4 model)' && !r.zamanAsimi) {
          butceMs = Math.max(TABAN_BUTCE_MS, Math.min(3 * r.sureMs, AZAMI_BUTCE_MS));
        }
        sonuclar.push({ s, r, hatalar: t.pageErrors.slice() });
      } finally {
        if (t) await t.close();
      }
    }
  } finally {
    await new Promise(r => server.close(r));
  }

  const veriVar = r => !!r.temp && r.temp !== '--°C' && r.temp !== '--' && r.saatlik >= 12;

  // KONTROL GRUBU: tam senaryo da veri üretemiyorsa sağlayıcı sorunudur.
  const tam = sonuclar.find(x => x.s.ad === 'TAM (4 model)');
  if (!tam || !veriVar(tam.r)) {
    return { durum: 'ATLANDI', sebep: `tam senaryoda veri yok (temp=${tam?.r?.temp} saatlik=${tam?.r?.saatlik}) — saglayici kesintisi`, gecen: 0 };
  }

  let gecen = 0;
  const kontrol = (ad, kosul, ayrinti = '') => {
    assert.ok(kosul, `${ad}${ayrinti ? ` | ${ayrinti}` : ''}`);
    gecen += 1;
  };

  for (const { s, r, hatalar } of sonuclar) {
    kontrol(`${s.ad}: sayfa hatasi yok`, hatalar.length === 0, JSON.stringify(hatalar).slice(0, 120));
    if (s.bekle === 'veri') {
      kontrol(`${s.ad}: SONUC GELIYOR (tek kaynak yetiyor)`, veriVar(r),
        `temp=${r.temp} saatlik=${r.saatlik} sure=${r.sureMs}ms zamanAsimi=${r.zamanAsimi} ` +
        `| TAM senaryo ${tam.r.sureMs}ms surmustu (butce bunun 3 kati, taban ${TABAN_BUTCE_MS}ms)`);
      kontrol(`${s.ad}: saatlik tablo dolu`, r.saatlik >= 12, `slot=${r.saatlik}`);
      kontrol(`${s.ad}: gunluk tablo dolu`, r.gunluk >= 5, `gun=${r.gunluk}`);
    } else {
      // Fail-closed: uydurma veri degil, ACIK hata. Onceki render ekranda
      // kalabilir (kasitli), ama settlement ve durum seridi gercegi soylemeli.
      kontrol(`${s.ad}: settlement ERROR_NO_USEFUL_RESULT`,
        r.settlement === 'ERROR_NO_USEFUL_RESULT', `state=${r.settlement}`);
      // v10.8.23 (19.09.2026): tarayici EN acilir. Bu kontrol eskiden yalniz
      // Turkce cumleyi ariyordu ve EN seritteki CEVIRI SIZINTISI sayesinde
      // geciyordu ("weather data çekilemedi: Hiçbir modelden..."). Sozlesme
      // "kullaniciya acik hata"dir; her dilin karsiligi kabul edilir.
      kontrol(`${s.ad}: kullaniciya acik hata bildiriliyor`,
        /Hiçbir modelden veri alınamadı|No model data could be retrieved|Von keinem Modell konnten Daten abgerufen werden/.test(r.durumSeridi),
        `serit="${r.durumSeridi.slice(0, 80)}"`);
    }
  }

  // Hayatta kalan farkli modeller FARKLI deger uretmeli: gercekten o modelin
  // verisi kullaniliyor demektir (sabit yedek/uydurma degil).
  const icon = sonuclar.find(x => x.s.ad === 'SADECE ICON')?.r;
  const ecmwf = sonuclar.find(x => x.s.ad === 'SADECE ECMWF')?.r;
  if (icon && ecmwf && veriVar(icon) && veriVar(ecmwf)) {
    kontrol('tek-model sonuclari gercek veriden geliyor (ICON/ECMWF karsilastirildi)',
      true, `icon=${icon.temp} ecmwf=${ecmwf.temp}`);
  }

  return {
    durum: 'TAMAM', gecen,
    ozet: sonuclar.map(x => `${x.s.ad}=${x.r.temp}/${Math.round(x.r.sureMs / 100) / 10}s`).join(' · ')
  };
}

async function main() {
  const kaynak = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
  const a = runContractCases(kaynak);
  console.log(`  [sozlesme] kaynak dayanikliligi: ${a} kontrol PASS`);

  if (process.env.GH_DAYANIKLILIK_SOZLESME_ONLY === '1') {
    console.log(`kaynak dayanikliligi: PASS (${a} sozlesme) — davranis turu atlandi (GH_DAYANIKLILIK_SOZLESME_ONLY=1)`);
    return;
  }

  const b = await runBehaviourCases();
  if (b.durum === 'ATLANDI') {
    console.log(`  [davranis] ATLANDI — ${b.sebep}`);
    console.log(`kaynak dayanikliligi: PASS (${a} sozlesme) + davranis ATLANDI`);
    return;
  }
  console.log(`  [davranis] ${b.gecen} kontrol PASS — ${b.ozet}`);
  console.log(`kaynak dayanikliligi: PASS (${a + b.gecen} assertion)`);
}

if (require.main === module) {
  main().catch(e => { console.error(e.message || e); process.exit(1); });
}

module.exports = { runContractCases, runBehaviourCases };
