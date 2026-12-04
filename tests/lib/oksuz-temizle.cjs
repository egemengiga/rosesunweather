/**
 * OKSUZ SUPURUCU — v10.8.31
 *
 * NEDEN VAR (20.09.2026 olayi, olculdu):
 *   Gece 00:01'de baslayan canli DOM kosusunun node surucusu oldu. Bu durumda
 *   `tests/lib/canli-surucu.cjs` icindeki `kapat()` HIC cagrilamaz — cagiranin
 *   elinde surucu nesnesi yoktur. `detached: true` ile baslatilan Chromium
 *   surec grubu systemd'ye dusup OKSUZ kaldi: 12 surec (zygote/gpu/renderer/
 *   crashpad), gpu-process %42 CPU, 10.5 saat boyunca. Ayni gece `/tmp`
 *   (tmpfs = RAM) icinde 24 artik profil dizini birikmisti (~1.1 GB).
 *   Server Health Watch bunu KRITIK olarak bildirdi (uyari 20260920-0025).
 *
 *   Kod duzeyinde `kapat()` ZATEN dogru (once SIGKILL, sonra sil). Eksik olan,
 *   SURUCU OLDUKTAN SONRA devreye giren bir temizlikti. Bu modul o bosluk.
 *
 * IKI KATMAN:
 *   1) Surucu her baslarken eski oksuzleri supurur (bkz. canli-surucu.cjs).
 *   2) Bagimsiz systemd user timer (gercek-hava-harness-supurucu.timer) hicbir
 *      test kosmasa da duzenli supurur — asil guvenlik agi budur, cunku 1.
 *      katman yalnizca TEST KOSARKEN calisir.
 *
 * GUVENLIK SOZLESMESI (ihlal edilemez — bu modul otomatik kosar):
 *   - Yalniz PROFIL_ONEKLERI ile baslayan /tmp dizinlerine dokunulur.
 *     Kullaniciya ait gercek tarayici profilleri (~/.config/...) ve onek
 *     eslesmeyen dizinler KAPSAM DISIDIR.
 *   - Bir dizine CANLI sahip varsa (systemd disi ebeveynli bir surec o diziyi
 *     komut satirinda tasiyorsa) dizin ASLA silinmez, surece ASLA dokunulmaz.
 *     Bu kural es zamanli kosulari korur.
 *   - MIN_YAS_SN'den genc dizinlere dokunulmaz: yeni baslayan kosuyla yaris
 *     olusmasin (mkdtemp ile dizin olusup spawn arasinda pencere vardir).
 *   - Iceriginde Chromium profili isareti OLMAYAN dolu dizinler SILINMEZ;
 *     "supheli" olarak raporlanir. Bu, onek kazara eslesirse kullanici
 *     verisini koruyan ikinci savunma hattidir.
 *   - Genis oldurme YOKTUR (`pkill chrome` yasak, AI_RUNTIME_RULES §3).
 *     Her pid ayri ayri, kanitiyla (profil referansi + systemd ebeveyni).
 *   - VARSAYILAN KURU KOSU'dur. Gercekten silmek/oldurmek icin `--uygula`.
 *
 * KULLANIM:
 *   node tests/lib/oksuz-temizle.cjs              # kuru kosu (rapor)
 *   node tests/lib/oksuz-temizle.cjs --uygula     # uygula
 *   node tests/lib/oksuz-temizle.cjs --uygula --sessiz   # is yoksa sus
 *   require('./lib/oksuz-temizle.cjs').baslangicSupur()
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');

/* Test harness'larimizin kullandigi mkdtemp onekleri.
 *
 * BAKIM KURALI: bir test dosyasina yeni bir mkdtemp oneki eklenirse buraya da
 * eklenmelidir. Bu kural MEKANIKTIR: `oksuz-temizle-v10.8.31.test.cjs` repodaki
 * tum mkdtemp oneklerini tarar ve bu listede eksik olani BULGU olarak bildirir.
 * Liste sessizce eksilemez. (v10.8.31 ilk surumunde 9 onek eksikti ve elle
 * temizlik bu yuzden 4 aileyi kacirmisti; tarama bu sinifi kapatir.) */
const PROFIL_ONEKLERI = Object.freeze([
  'rs-legacy-check-',         // tests/legacy-migration-notice.test.cjs
  'gh-canli-',                 // tests/lib/canli-surucu.cjs
  'gh-comp-20-',               // tests/live-20-locations-comprehensive.cjs
  'gh40-bench20-',             // tests/benchmark_20_live_locations.cjs
  'gh42-20loc-',               // tests/live-20-locations-v10.7.42.cjs
  'gh43-20loc-',               // tests/live-20-locations-v10.7.43.cjs
  'gh37-pipeline-',            // tests/live-full-pipeline-benchmark-v10.7.37.cjs
  'gh39-pipeline-',            // tests/live-full-pipeline-benchmark-v10.7.39.cjs
  'gh40-pipeline-',            // tests/live-full-pipeline-benchmark-v10.7.40/41.cjs
  'gh46-isparta-',             // tests/test_isparta_live_v10.7.46.cjs
  'gh40-malatya-',             // tests/test_malatya_live.cjs
  'gh41-validation-',          // tests/test_v10.7.41_live_validation.cjs
  'gercek-hava-pwa-upgrade-',  // tests/pwa-warm-upgrade-v10.7.27.test.cjs
  'gercek-hava-night-clm-',    // tests/night-cloud-mask-v10.7.29.test.cjs
  'gercek-hava-transition-',   // tests/location-transition-v10.7.27.test.cjs
  'gercek-hava-v10725-',       // tests/timezone-icon-v10.7.27.test.cjs
  'izolasyon-profil-',         // tests/precip-network / precip-map v10.7.68
]);

/* Chromium profil dizininde bulunan isaret dosyalari. Ikinci savunma hatti:
 * onek eslesse bile dolu bir dizinde bu isaretler yoksa dokunulmaz. */
const PROFIL_ISARETLERI = Object.freeze([
  'Default', 'Local State', 'Last Version', 'ActorSafetyLists',
  'CertificateRevocation', 'component_crx_cache', 'CaptchaProviders',
  'GPUPersistentCache', 'BrowserMetrics-spare.pma',
]);

const MIN_YAS_SN_VARSAYILAN = 300;   // 5 dakikadan genc dizinlere dokunma

function onekMi(ad) {
  return PROFIL_ONEKLERI.some(o => ad.startsWith(o));
}

/* Dizinin gercekten bir Chromium profili gibi gorunup gorunmedigini soyler.
 * Bos dizin "profil" sayilir (chrome baslamadan olmus olabilir) ki sizmasin. */
function profilIsaretiVar(yol) {
  let adlar;
  try { adlar = fs.readdirSync(yol); } catch { return false; }
  if (adlar.length === 0) return true;
  const kume = new Set(adlar);
  let bulunan = 0;
  for (const i of PROFIL_ISARETLERI) if (kume.has(i)) bulunan++;
  return bulunan >= 2;
}

/* Komut satirindan `--user-data-dir=<yol>` degerini cikarir. Yoksa null.
 * Saf fonksiyon: test edilebilir. */
function profilCikar(cmdline) {
  if (!cmdline) return null;
  const m = /--user-data-dir=(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(String(cmdline));
  if (!m) return null;
  return m[1] != null ? m[1] : (m[2] != null ? m[2] : m[3]);
}

function surecleriOku() {
  let out = '';
  try {
    out = execSync('ps -eww -o pid=,ppid=,args=', { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  } catch {
    return [];
  }
  const liste = [];
  for (const satir of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(satir);
    if (!m) continue;
    liste.push({ pid: Number(m[1]), ppid: Number(m[2]), cmdline: m[3] });
  }
  return liste;
}

function dizinleriOku(tmp = os.tmpdir()) {
  let adlar = [];
  try { adlar = fs.readdirSync(tmp); } catch { return []; }
  const cikti = [];
  for (const ad of adlar) {
    if (!onekMi(ad)) continue;
    const yol = path.join(tmp, ad);
    try { if (!fs.statSync(yol).isDirectory()) continue; } catch { continue; }
    cikti.push({ ad, yol });
  }
  return cikti;
}

/* Sureclerin yetim kaldiginda dustugu ebeveynler: pid 1 ve kullanicinin
 * systemd --user yoneticisi. Olculdu: oksuz tarayici 805 (systemd --user)
 * ebeveynliydi; canli kosuda ebeveyn node surucusudur. */
function sistemYoneticiPidleri(surecler = surecleriOku()) {
  const pids = [1];
  for (const s of surecler) {
    if (/systemd\s+--user/.test(s.cmdline || '')) pids.push(s.pid);
  }
  return [...new Set(pids)];
}

/**
 * SAF KARAR FONKSIYONU — ag/surec erisimi YOKTUR, bu yuzden sozlesme
 * testinde dogrudan cagrilabilir.
 *
 * girdi:
 *   surecler        : [{pid, ppid, cmdline}]
 *   dizinler        : [{ad, yol, yasSn?}]
 *   sistemdPidleri  : yetim ebeveyni sayilan pid listesi (1 + systemd --user)
 *   minYasSn        : bu yastan genc dizinlere dokunma
 *   dizinYasi       : (yol) => saniye | null   (enjekte edilebilir)
 *   profilMi        : (yol) => bool             (enjekte edilebilir; varsayilan
 *                     icerik isareti kontrolu)
 * cikti:
 *   { oldurulecek, silinecek, korunacak, atlanan, supheli, taranan }
 */
/* Tarayici sureci mi? Yalniz tarayici surecleri oksuz adayi olur.
 *
 * NEDEN SINIRLAMA SART (20.09.2026 tehlikesi, kapatildi): systemd'den
 * baslatilan mesru bir test kosusunun node surecinin de ebeveyni systemd'dir.
 * Yalniz "ebeveyni systemd" kuraliyla bakilirsa o CANLI kosu oksuz sanilir ve
 * oldurulurdu. Gercek oksuz imzasi su: NODE SURUCUSU OLMUS, tarayici
 * systemd'ye yeniden baglanmis. Mesru kosuda tarayicinin ebeveyni node'dur
 * (node -> chrome). Bu yuzden kume yalniz TARAYICI sureclerinden tohumlanir;
 * systemd'den baslatilan node kosusu korunur. */
function tarayiciMi(cmdline) {
  const c = String(cmdline || '');
  return /(^|\/)(chrome|chromium|google-chrome|chrome_crashpad_handler)(\s|$)/.test(c)
    || /--type=(renderer|gpu-process|zygote|utility)/.test(c);
}

function oksuzKumesi(surecler, sistemdPidleri) {
  const sm = new Set(sistemdPidleri.map(Number));
  const cocuklar = new Map();              // ppid -> [pid]
  for (const s of surecler) {
    const p = Number(s.ppid);
    if (!cocuklar.has(p)) cocuklar.set(p, []);
    cocuklar.get(p).push(Number(s.pid));
  }
  const oksuz = new Set();
  const kuyruk = [];
  for (const s of surecler) {
    if (sm.has(Number(s.ppid)) && tarayiciMi(s.cmdline)) kuyruk.push(Number(s.pid));
  }
  while (kuyruk.length) {
    const p = kuyruk.pop();
    if (oksuz.has(p) || !Number.isFinite(p)) continue;
    oksuz.add(p);
    for (const c of (cocuklar.get(p) || [])) kuyruk.push(c);
  }
  return oksuz;
}

function oksuzleriSec({
  surecler = [], dizinler = [], sistemdPidleri = [1],
  minYasSn = 0, dizinYasi = null, profilMi = null,
} = {}) {
  const sm = new Set(sistemdPidleri.map(Number));
  const oksuz = oksuzKumesi(surecler, sistemdPidleri);
  /* SAVUNMA ICERIDE: onek filtresi YALNIZ cagirana birakilmaz. Bu fonksiyon saf
   * ve dogrudan cagrilabilir; kapsam disi bir yol (orn. kullanicinin gercek
   * tarayici profili) gecirilirse KESINLIKLE secilmemelidir. (20.09.2026
   * sozlesme testi bu bosluğu yakaladi.) */
  dizinler = dizinler.filter(d => onekMi(path.basename(d.yol)));
  const yollar = dizinler.map(d => d.yol);
  const ref = new Map();                    // yol -> o diziyi tasiyan surecler
  for (const y of yollar) ref.set(y, []);
  for (const s of surecler) {
    const cl = String(s.cmdline || '');
    for (const y of yollar) {
      if (cl.includes(y) || profilCikar(cl) === y) ref.get(y).push(s);
    }
  }

  const oldurulecek = [];
  const silinecek = [];
  const korunacak = [];
  const atlanan = [];
  const supheli = [];

  for (const d of dizinler) {
    const rs = ref.get(d.yol) || [];
    const canli = rs.filter(s => !oksuz.has(Number(s.pid)));
    if (canli.length) {
      korunacak.push({ yol: d.yol, pidler: canli.map(s => s.pid) });
      continue;
    }
    const yas = d.yasSn != null ? d.yasSn : (dizinYasi ? dizinYasi(d.yol) : null);
    if (yas != null && yas < minYasSn) {
      atlanan.push({ yol: d.yol, neden: 'cok yeni', yasSn: Math.round(yas) });
      continue;
    }
    if (profilMi && !profilMi(d.yol)) {
      supheli.push({ yol: d.yol, neden: 'profil isareti yok' });
      continue;
    }
    for (const s of rs) oldurulecek.push(s.pid);
    silinecek.push(d.yol);
  }

  return {
    oldurulecek: [...new Set(oldurulecek)],
    silinecek,
    korunacak,
    atlanan,
    supheli,
    taranan: dizinler.length,
  };
}

/* Repodaki tum mkdtemp oneklerini KAYNAKTAN cikarir. Amac: PROFIL_ONEKLERI
 * listesinin eksik kalip kalmadigini mekanik olarak denetlemek (sozlesme
 * testi kullanir). Saf okuma; hicbir seye dokunmaz. */
function kaynakOnekleri(repoKok) {
  const hedef = path.join(repoKok, 'tests');
  const onekler = new Set();
  let dosyalar = [];
  try {
    const yuru = d => {
      for (const ad of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, ad.name);
        if (ad.isDirectory()) { if (ad.name !== 'node_modules') yuru(p); }
        else if (/\.(cjs|mjs|js)$/.test(ad.name)) dosyalar.push(p);
      }
    };
    yuru(hedef);
  } catch { return []; }

  for (const f of dosyalar) {
    let src = '';
    try { src = fs.readFileSync(f, 'utf8'); } catch { continue; }
    /* Supurucunun KENDISI ve sozlesme testi kendi kendini taramaz: icindeki
     * ornek/gecici onekler harness oneki DEGILDIR. */
    if (/^oksuz-temizle/.test(path.basename(f))) continue;
    /* KAPSAM: yalniz TARAYICI PROFILI acan dosyalar. `user-data-dir`
     * gecirmeyen mkdtemp cagrilari (orn. arama-dayaniklilik testinin
     * gecici html dizini) baska bir sorundur ve sahibi test kendi siler;
     * bu supurucunun konusu DEGILDIR (RAM yemez, tarayici birakmaz). */
    if (!src.includes('user-data-dir')) continue;
    // Her `mkdtemp(...)` / `mkdtempSync(...)` cagrisini bul, ARGUMAN METNINI
    // parantez dengesiyle cikar, icindeki SON tirnakli literali al.
    //   path.join(os.tmpdir(), 'gh-canli-')      -> gh-canli-
    //   path.join(require('node:os').tmpdir(),'x') -> x
    //   '/tmp/izolasyon-profil-'                 -> izolasyon-profil-
    const reCagri = /mkdtemp(?:Sync)?\s*\(/g;
    let m;
    while ((m = reCagri.exec(src))) {
      let i = m.index + m[0].length - 1;   // '(' konumu
      let derinlik = 0, son = i;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === '(') derinlik++;
        else if (c === ')') { derinlik--; if (derinlik === 0) { son = i; break; } }
      }
      const arg = src.slice(m.index + m[0].length, son);
      const reLit = /'([^']*)'|"([^"]*)"|`([^`]*)`/g;
      let lit = null, l;
      while ((l = reLit.exec(arg))) lit = l[1] != null ? l[1] : (l[2] != null ? l[2] : l[3]);
      if (!lit) continue;
      // Yol verilmisse onek, son bilesendir.
      const o = lit.includes('/') ? lit.slice(lit.lastIndexOf('/') + 1) : lit;
      if (/[A-Za-z]/.test(o)) onekler.add(o);
    }
  }
  return [...onekler].sort();
}

function supur({
  uygula = false, tmp = os.tmpdir(),
  minYasSn = MIN_YAS_SN_VARSAYILAN, sistemdPidleri = null,
  profilKontrol = true,
} = {}) {
  const surecler = surecleriOku();
  const dizinler = dizinleriOku(tmp);
  const sd = sistemdPidleri || sistemYoneticiPidleri(surecler);

  const karar = oksuzleriSec({
    surecler,
    dizinler,
    sistemdPidleri: sd,
    minYasSn,
    profilMi: profilKontrol ? profilIsaretiVar : null,
    dizinYasi: p => {
      try { return (Date.now() - fs.statSync(p).mtimeMs) / 1000; } catch { return null; }
    },
  });

  if (uygula) {
    const benim = String(process.pid);
    for (const pid of karar.oldurulecek) {
      if (String(pid) === benim) continue;          // kendini vurma
      try { process.kill(-pid, 'SIGKILL'); } catch {}   // detached grubun tamami
      try { process.kill(pid, 'SIGKILL'); } catch {}    // grup lideri degilse
    }
    for (const yol of karar.silinecek) {
      for (let i = 0; i < 3; i++) {
        try { fs.rmSync(yol, { recursive: true, force: true }); } catch {}
        if (!fs.existsSync(yol)) break;
      }
    }
  }

  return { ...karar, uygulandi: uygula, sistemdPidleri: sd };
}

/* Surucu baslarken bir kez cagrilir. Hata ASLA kosuyu dusurmez: supurucu
 * yardimcidir, testin onkosulu degildir. */
let _baslangicSupuruldu = false;
function baslangicSupur() {
  if (_baslangicSupuruldu) return null;
  _baslangicSupuruldu = true;
  try { return supur({ uygula: true, minYasSn: MIN_YAS_SN_VARSAYILAN }); }
  catch { return null; }
}

module.exports = {
  PROFIL_ONEKLERI,
  PROFIL_ISARETLERI,
  MIN_YAS_SN_VARSAYILAN,
  onekMi,
  tarayiciMi,
  oksuzKumesi,
  profilIsaretiVar,
  profilCikar,
  surecleriOku,
  dizinleriOku,
  sistemYoneticiPidleri,
  oksuzleriSec,
  kaynakOnekleri,
  supur,
  baslangicSupur,
};

if (require.main === module) {
  const uygula = process.argv.includes('--uygula');
  const sessiz = process.argv.includes('--sessiz');
  const mi = process.argv.indexOf('--min-yas-sn');
  const minYasSn = mi > -1 ? Number(process.argv[mi + 1]) : MIN_YAS_SN_VARSAYILAN;

  let s;
  try { s = supur({ uygula, minYasSn }); }
  catch (e) { console.error('OKSUZ SUPURUCU HATASI: ' + (e && e.message)); process.exit(1); }

  const supheli = s.supheli || [];
  const isVar = s.oldurulecek.length + s.silinecek.length > 0;
  if (sessiz && !isVar && s.atlanan.length === 0 && supheli.length === 0) process.exit(0);

  console.log('=== OKSUZ SUPURUCU ' + (uygula ? '(UYGULANDI)' : '(KURU KOSU)') + ' ===');
  console.log('  taranan profil dizini     : ' + s.taranan);
  console.log('  oksuz surec ' + (uygula ? '(olduruldu)' : '(oldurulecek)') + ' : ' +
    s.oldurulecek.length + (s.oldurulecek.length ? ' [' + s.oldurulecek.join(', ') + ']' : ''));
  console.log('  oksuz dizin ' + (uygula ? '(silindi)  ' : '(silinecek)') + ' : ' + s.silinecek.length);
  for (const y of s.silinecek) console.log('      - ' + y);
  console.log('  korunan (canli sahip)     : ' + s.korunacak.length);
  for (const k of s.korunacak) console.log('      - ' + k.yol + ' (pid ' + k.pidler.join(', ') + ')');
  if (s.atlanan.length) {
    console.log('  atlanan (cok yeni)        : ' + s.atlanan.length);
    for (const a of s.atlanan) console.log('      - ' + a.yol + ' (' + a.yasSn + 's)');
  }
  if (supheli.length) {
    console.log('  SUPHELI (dokunulmadi)     : ' + supheli.length);
    for (const x of supheli) console.log('      - ' + x.yol + ' (' + x.neden + ')');
  }
  if (!uygula && isVar) console.log('  NOT: kuru kosu. Uygulamak icin --uygula ekleyin.');
  process.exit(0);
}
