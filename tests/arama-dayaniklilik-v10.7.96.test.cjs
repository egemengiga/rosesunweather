/* v10.7.96 — ARAMA DAYANIKLILIĞI (Codex/Astra brief'i)
 *
 * Saha vakası: "Ankara" yazınca liste ~1 dakika sonra geldi. Ölçümde
 * sağlayıcılar hızlıydı; kusur uygulamadaydı — arama akışındaki DÖRT isteğin
 * (Open-Meteo TR/EN/DE + Nominatim) HİÇBİRİNDE zaman aşımı yoktu ve
 * `Promise.all` / `Promise.allSettled` hepsini birden bekliyordu. Tek bir
 * istek askıda kalınca liste onunla birlikte donuyordu.
 *
 * Bu dosya ÜRETİM fonksiyonlarını çalıştırır; `fetch` kontrollü biçimde
 * taklit edilir (dış servise yük binmez). Kilitlenen sözleşme:
 *   A) Nominatim askıda   -> arama sınırlı sürede biter, Open-Meteo sonuçları korunur
 *   B) Tek dil askıda     -> diğer diller korunur
 *   C) Başlık geldi, JSON gövdesi askıda -> yine sınırlı (gövde de kapsanır)
 *   D) Hepsi başarısız    -> "sonuç yok" ile "sağlayıcı cevap vermedi" AYRIŞIR
 *   E) Geçersiz gövde     -> dizi olmayan yanıt çökertmez
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const fonk = (ad) => {
  const m = html.match(new RegExp('(?:async )?function ' + ad + '\\([^]*?\\n\\}(?=\\n|$)'));
  assert.ok(m, `fonksiyon bulunamadi: ${ad}`);
  return m[0];
};
const sabit = (ad) => {
  const m = html.match(new RegExp('const ' + ad + '\\s*=\\s*[^;]+;'));
  assert.ok(m, `sabit bulunamadi: ${ad}`);
  return m[0];
};

const TIMEOUT = Number((sabit('ARAMA_SAGLAYICI_TIMEOUT_MS').match(/=\s*(\d+)/) || [])[1]);
ok(Number.isFinite(TIMEOUT) && TIMEOUT > 0 && TIMEOUT <= 8000,
  `saglayici zaman asimi makul olmali (bulunan: ${TIMEOUT} ms)`);

/* Kontrollu fetch: her URL icin davranis secilir.
 *   'ok'        -> hemen gecerli JSON
 *   'stall'     -> hic donmez (abort sinyaliyle iptal edilmeli)
 *   'bodyStall' -> basliklar gelir, `json()` asilir
 *   'error'     -> ag hatasi
 *   'notJson'   -> gecerli HTTP ama dizi/nesne olmayan govde
 */
function kosumKur(davranis) {
  const olcum = { istekler: [], iptal: 0 };
  const c = {
    console: { info(){}, warn(){}, error(){} },
    Promise, Number, String, Object, Array, Math, Date, JSON, Set,
    setTimeout, clearTimeout, AbortController, encodeURIComponent,
    activeLanguage: 'tr',
    nominatimPlaceToResult: (p) => ({ source: 'nominatim', name: p && p.name }),
    openMeteoPlaceToResult: (p) => ({ source: 'open-meteo', name: p && p.name }),
    removeProvinceFromQuery: (q) => q,
    fetch: (url, opt) => {
      const tur = url.includes('nominatim') ? 'nominatim'
                : (url.match(/language=([a-z]{2})/) || [])[1] || 'bilinmeyen';
      olcum.istekler.push({ tur, signalVar: Boolean(opt && opt.signal) });
      const mod = davranis[tur] || davranis.varsayilan || 'ok';
      const sig = opt && opt.signal;
      const iptalEdilebilir = (icPromise) => new Promise((res, rej) => {
        if (sig) sig.addEventListener('abort', () => {
          olcum.iptal += 1;
          const e = new Error('aborted'); e.name = 'AbortError'; rej(e);
        });
        icPromise.then(res, rej);
      });
      if (mod === 'stall')  return iptalEdilebilir(new Promise(() => {}));
      if (mod === 'error')  return iptalEdilebilir(Promise.reject(new Error('ag hatasi')));
      const govde = mod === 'bos'
        ? (tur === 'nominatim' ? [] : { results: [] })
        : (tur === 'nominatim' ? [{ name: 'Nom' }] : { results: [{ name: 'OM-' + tur }] });
      const yanit = {
        ok: true, status: 200,
        json: () => (mod === 'bodyStall' ? iptalEdilebilir(new Promise(() => {}))
                   : mod === 'notJson'  ? Promise.resolve('dizi degil')
                   : Promise.resolve(govde))
      };
      return iptalEdilebilir(Promise.resolve(yanit));
    }
  };
  vm.createContext(c);
  vm.runInContext([
    sabit('ARAMA_SAGLAYICI_TIMEOUT_MS'),
    'let ghAramaSaglayiciHatasi = 0;',
    fonk('fetchJsonWithTimeout'),
    fonk('searchOpenMeteoLocations'),
    fonk('searchNominatimLocations'),
    ';globalThis.__hata = () => ghAramaSaglayiciHatasi;',
    ';globalThis.__sifirla = () => { ghAramaSaglayiciHatasi = 0; };'
  ].join('\n'), c);
  return { c, olcum };
}

const sure = async (fn) => { const t = Date.now(); const r = await fn(); return { r, ms: Date.now() - t }; };
const TAVAN = TIMEOUT + 1500;   // zaman asimi + makul islem payi

/* ÖLÜMCÜL ZAMANLAYICI — sessiz geçişi engeller.
 *
 * Zaman aşımı kaldırılırsa üretim kodu askıda kalır. O durumda Node'un olay
 * döngüsü boşalır ve süreç `exit 0` ile SESSİZCE çıkar: test hiç bitmediği
 * hâlde "geçti" görünür. Mutasyon denemesinde tam bu yaşandı. Bekçi hem
 * takılmayı hem de sonuç satırının basılmamasını kırmızıya çevirir. */
const OLUMCUL_MS = Math.max(20000, (Number((sabit('ARAMA_SAGLAYICI_TIMEOUT_MS').match(/=\s*(\d+)/) || [])[1]) || 3500) * 4);
let tamamlandi = false;
const bekci = setTimeout(() => {
  console.error(`TEST TAMAMLANMADI: ${OLUMCUL_MS} ms icinde bitmedi — bir istek askida kalmis olabilir (zaman asimi yok?).`);
  process.exit(1);
}, OLUMCUL_MS);
process.on('exit', (kod) => {
  if (!tamamlandi && kod === 0) {
    console.error('TEST SESSIZCE SONLANDI: sonuc satiri basilmadi (olay dongusu bosaldi).');
    process.exitCode = 1;
  }
});

(async () => {

// --- A) NOMINATIM ASKIDA -------------------------------------------------
{
  const { c, olcum } = kosumKur({ nominatim: 'stall' });
  const om = await sure(() => c.searchOpenMeteoLocations('Ankara', ''));
  const nom = await sure(() => c.searchNominatimLocations('Ankara'));
  ok(om.ms < 500, `Open-Meteo askidaki Nominatim'i BEKLEMEMELI (${om.ms} ms)`);
  ok(om.r.sonuclar.length > 0, 'Open-Meteo sonuclari korunmali');
  ok(om.r.durum === 'ok', `saglam Open-Meteo turu "ok" durumu tasimali (${om.r.durum})`);
  ok(nom.ms < TAVAN, `Nominatim sinirli surede bitmeli (${nom.ms} ms, tavan ${TAVAN})`);
  ok(nom.r.sonuclar.length === 0 && nom.r.durum === 'hata',
    `zaman asiminda Nominatim { [], hata } dondurmeli (${JSON.stringify(nom.r)})`);
  ok(olcum.iptal > 0, 'askidaki istek gercekten iptal edilmeli (AbortController)');
  ok(olcum.istekler.every(i => i.signalVar), 'HER saglayici istegi bir abort sinyali tasimali');
}

// --- B) TEK DIL ASKIDA ---------------------------------------------------
{
  const { c } = kosumKur({ en: 'stall' });
  const { r, ms } = await sure(() => c.searchOpenMeteoLocations('Ankara', ''));
  ok(ms < TAVAN, `tek dil askida kalsa da arama sinirli surede bitmeli (${ms} ms)`);
  ok(r.sonuclar.length > 0, 'askida olmayan dillerin sonuclari KORUNMALI');
  ok(r.durum === 'kismi', `bazi diller dustugunde durum "kismi" olmali (${r.durum})`);
}

// --- C) BASLIK GELDI, JSON GOVDESI ASKIDA --------------------------------
/* v10.7.95'te `fetchModel` icin ayni sinifta bir kusur bulunmustu: timeout
 * yalniz basliklari kapsiyordu. Arama tarafinda ayni tuzaga dusulmedigini
 * dogrular. */
{
  const { c } = kosumKur({ varsayilan: 'bodyStall' });
  const { r, ms } = await sure(() => c.searchOpenMeteoLocations('Ankara', ''));
  ok(ms < TAVAN, `govde askida kalirsa da sinirli surede bitmeli (${ms} ms)`);
  ok(r.sonuclar.length === 0, 'govde alinamadiysa sonuc uretilmemeli');
  ok(r.durum === 'hata', `govde zaman asimi "hata" olmali (${r.durum})`);
}

// --- D) HEPSI BASARISIZ: "sonuc yok" ile "cevap yok" AYRISMALI ------------
{
  const { c } = kosumKur({ varsayilan: 'error' });
  const om = await c.searchOpenMeteoLocations('Ankara', '');
  const nom = await c.searchNominatimLocations('Ankara');
  ok(om.durum === 'hata' && nom.durum === 'hata',
    `butun saglayicilar dustugunde ikisi de "hata" olmali (${om.durum}/${nom.durum})`);
}
{
  // Gecerli yanit + sifir sonuc: bu bir baglanti hatasi DEGILDIR.
  const { c } = kosumKur({ varsayilan: 'ok' });
  const om = await c.searchOpenMeteoLocations('Ankara', '');
  const nom = await c.searchNominatimLocations('Ankara');
  ok(om.durum === 'ok' && nom.durum === 'ok', 'basarili yanitlar hata sayilmamali');
}
{
  // MESRU bos yanit: `results` alani hic gelmeyebilir — bu bozuk govde DEGILDIR.
  const { c } = kosumKur({ varsayilan: 'ok' });
  c.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
  const om = await c.searchOpenMeteoLocations('Ankara', '');
  ok(om.durum === 'ok' && om.sonuclar.length === 0,
    `saglayicinin mesru bos yaniti "ok" sayilmali (${om.durum})`);
}

// --- E) GECERSIZ GOVDE COKERTMEMELI --------------------------------------
{
  const { c } = kosumKur({ varsayilan: 'notJson' });
  const om = await c.searchOpenMeteoLocations('Ankara', '');
  const nom = await c.searchNominatimLocations('Ankara');
  ok(om.sonuclar.length === 0 && om.durum === 'gecersiz', `bozuk Open-Meteo govdesi "gecersiz" olmali (${om.durum})`);
  ok(nom.sonuclar.length === 0 && nom.durum === 'gecersiz', `bozuk Nominatim govdesi "gecersiz" olmali (${nom.durum})`);
}

// --- F) URUN KODU SOZLESMESI ---------------------------------------------
{
  const omKaynak = fonk('searchOpenMeteoLocations');
  const nomKaynak = fonk('searchNominatimLocations');
  ok(/fetchJsonWithTimeout\(/.test(omKaynak), 'Open-Meteo istekleri zaman asimli yardimciyi kullanmali');
  ok(/fetchJsonWithTimeout\(/.test(nomKaynak), 'Nominatim istegi zaman asimli yardimciyi kullanmali');
  ok(!/\bfetch\(url,\s*\{\s*cache:\s*"no-store"\s*\}\)/.test(omKaynak + nomKaynak),
    'ciplak zaman asimsiz fetch geri donmemeli');
  ok(/Array\.isArray/.test(omKaynak) && /Array\.isArray/.test(nomKaynak),
    'her iki saglayici da govdeyi Array.isArray ile dogrulamali');
}

// --- G) TEST KUTUPHANESI SESSIZ HATA GIZLEMEMELI --------------------------
/* `tests/lib/arama-motoru.cjs` uretim fonksiyonlarini cikarip calistirir.
 * `fetchJsonWithTimeout` yuklenmezse uretim kodu ReferenceError firlatir ve
 * cagiran taraftaki `.catch(() => [])` bunu sessizce bos listeye cevirir —
 * altin arama vakalari "sonuc yok" diye gecmis gibi gorunur. */
{
  const motor = require('./lib/arama-motoru.cjs');
  const api = motor.motorYukle();
  ok(typeof api.fetchJsonWithTimeout === 'function',
    'arama motoru zaman asimli yardimciyi YUKLEMELI');
  ok(typeof api.searchOpenMeteoLocations === 'function' &&
     typeof api.searchNominatimLocations === 'function',
    'saglayici fonksiyonlari yuklenmeli');

  // NEGATIF: zorunlu fonksiyon cikarilamazsa SESSIZCE atlanmamali.
  const gecici = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'gh-arama-neg-'));
  const bozuk = html.replace('async function fetchJsonWithTimeout(', 'async function BOZULDU_fetchJsonWithTimeout(');
  fs.writeFileSync(path.join(gecici, 'index.html'), bozuk);
  let firlatti = false;
  try { motor.motorYukle(gecici); } catch (e) { firlatti = /zorunlu fonksiyon/i.test(e.message); }
  fs.rmSync(gecici, { recursive: true, force: true });
  ok(firlatti, 'zorunlu fonksiyon eksikse motorYukle KIRMIZI vermeli, sessizce atlamamali');
}


/* =========================================================================
 * GERCEK searchLocation() — Codex/Astra 2. tur
 *
 * Ilk yamanin iki kusuru bu dosyadan KACMISTI cunku test yalniz saglayici
 * fonksiyonlarini calistiriyordu, `searchLocation`i hic calistirmiyordu.
 * Ekrandaki mesaj ve aramalar arasi yaris ancak burada gorulur.
 * ====================================================================== */
function akisKur(davranis) {
  const { c, olcum } = kosumKur(davranis);
  const durumlar = [];
  /* Gercek DOM'a yakin taklit: `searchLocation` sonuclari `createElement` +
   * `append` ile basar. Yalniz mesaja bakmak yetmez — cokme de "mesaj yok"
   * uretir; SATIR SAYISI olculmelidir. */
  const dugumYap = () => {
    const d = { className: '', textContent: '', _cocuk: [], onclick: null };
    d.append = (...x) => d._cocuk.push(...x);
    return d;
  };
  const liste = { innerHTML: '', _satirlar: [], _sinif: new Set(),
    classList: { add: (x) => liste._sinif.add(x), remove: (x) => liste._sinif.delete(x) } };
  liste.appendChild = (x) => liste._satirlar.push(x);
  liste.append = (...x) => liste._satirlar.push(...x);
  const girdi = { value: 'Ankara', dataset: {} };
  Object.assign(c, {
    document: {
      getElementById: (id) => (id === 'searchResults' ? liste : girdi),
      createElement: dugumYap
    },
    showStatus: (metin, tip) => durumlar.push({ metin, tip }),
    hideStatus: () => {},
    beginLocationIntent: () => ({ generation: 1, kind: 'manual', phase: 'search' }),
    isLocationIntentCurrent: () => true,
    detectProvinceHint: () => '',
    dedupeSearchResults: (x) => x,
    isAllowedSearchResult: () => true,
    scoreSearchResult: (x) => ({ ...x, score: 1 }),
    suppressShadowedAdministrativeCentroids: (x) => x,
    setSearchInputSelectedValue: () => {},
    hideSearchResults: () => {},
    getWeather: async () => {},
    translateUiText: (t) => t
  });
  vm.runInContext(fonk('searchLocation') + ';globalThis.__ara = searchLocation;', c);
  return { c, olcum, durumlar, liste };
}
const sonMesaj = (d) => (d.length ? d[d.length - 1].metin : null);

// --- H) HEPSI GECERLI VE BOS -> "Konum bulunamadi" ------------------------
{
  const { c, durumlar } = akisKur({ varsayilan: 'bos' });
  await c.__ara();
  ok(/bulunamadı/i.test(sonMesaj(durumlar) || ''),
    `butun kaynaklar saglam ve bos ise "bulunamadi" denmeli (mesaj: ${sonMesaj(durumlar)})`);
}

// --- I) OPEN-METEO BOS + NOMINATIM HATALI -> "bulunamadi" DENMEZ ----------
/* Ilk yamada `hepsiDustu` yalnizca DORDU BIRDEN dustugunde dogruydu; bu vaka
 * "Konum bulunamadi" diye geciyordu. Oysa aranan yer, cevap vermeyen kaynakta
 * bulunuyor olabilir. */
{
  const { c, durumlar } = akisKur({ varsayilan: 'bos', nominatim: 'error' });
  await c.__ara();
  const m = sonMesaj(durumlar) || '';
  ok(!/bulunamadı/i.test(m),
    `bir kaynak duserken "bulunamadi" DENMEMELI (mesaj: ${m})`);
  ok(/tamamlanamadı/i.test(m), `eksik kaynak mesaji gosterilmeli (mesaj: ${m})`);
}

// --- J) BUTUN GOVDELER BOZUK -> "bulunamadi" DENMEZ ----------------------
{
  const { c, durumlar } = akisKur({ varsayilan: 'notJson' });
  await c.__ara();
  ok(!/bulunamadı/i.test(sonMesaj(durumlar) || ''),
    `bozuk govdede "bulunamadi" DENMEMELI (mesaj: ${sonMesaj(durumlar)})`);
}

// --- K) ESKI ARAMANIN HATASI YENI ARAMAYA BULASMAMALI --------------------
/* Ilk yamada `ghAramaSaglayiciHatasi` modul duzeyinde tek bir globaldi. Eski
 * Ankara aramasi hata verirken baslayan YENI arama, dort istegi de gecerli-bos
 * donse bile "servise ulasilamadi" diyordu. */
/* AYNI VM: iki ayri kosum kursaydik her birinin kendi global'i olurdu ve
 * kirlenme senaryosu HIC olusmazdi — global geri gelse bile test gecerdi.
 * Bu yuzden tek ortamda, ic ice iki arama calistirilir. */
{
  let tur = 0;
  const { c, durumlar } = akisKur({ varsayilan: 'ok' });
  const gercekFetch = c.fetch;
  c.fetch = (url, opt) => {
    // 1. arama: butun kaynaklar hata. 2. arama: hepsi gecerli-bos.
    if (tur === 1) return Promise.reject(new Error('eski arama ag hatasi'));
    return Promise.resolve({ ok: true, status: 200,
      json: () => Promise.resolve(url.includes('nominatim') ? [] : { results: [] }) });
  };
  tur = 1;
  const eskiIs = c.__ara();          // eski arama basladi (hatali)
  tur = 2;                            // yeni arama saglam kaynaklarla
  await c.__ara();
  const yeniMesaj = sonMesaj(durumlar);
  await eskiIs;
  ok(/bulunamadı/i.test(yeniMesaj || ''),
    `eski aramanin hatasi yeni aramanin mesajini KIRLETMEMELI (yeni mesaj: ${yeniMesaj})`);
  ok(!/tamamlanamadı/i.test(yeniMesaj || ''),
    'yeni arama saglam kaynaklarla calistigi icin eksik-kaynak mesaji gostermemeli');
  c.fetch = gercekFetch;
}

// --- L) SONUC VARSA MESAJ DEGIL LISTE GOSTERILIR -------------------------
{
  const { c, durumlar, liste } = akisKur({ varsayilan: 'ok' });
  await c.__ara();
  ok(!/bulunamadı|tamamlanamadı/i.test(sonMesaj(durumlar) || ''),
    `kullanilabilir sonuc varken hata/bulunamadi mesaji cikmamali (mesaj: ${sonMesaj(durumlar)})`);
  /* Yalniz mesaja bakmak yetmez: bir cokme de "mesaj yok" uretir. Listenin
   * GERCEKTEN satir aldigini ve gizlenmedigini olcuyoruz. */
  ok(liste._satirlar.length > 0,
    `kullanilabilir sonuc varken liste satiri olusmali (satir: ${liste._satirlar.length})`);
  ok(!liste._sinif.has('hidden'), 'sonuc varken liste gizli kalmamali');
}

// --- M) SAGLAYICI FONKSIYONUN KENDISI FIRLATIRSA -------------------------
/* `Promise.allSettled` reddedilen bir dali da tasir. Reddedilen dal sessizce
 * "gecerli bos yanit" sayilirsa, kullaniciya yine yanlislikla "bulunamadi"
 * denir. Yukaridaki senaryolar saglayicilari hep basariyla dondurdugu icin bu
 * yolu sinamiyordu. */
{
  const { c, durumlar } = akisKur({ varsayilan: 'bos' });
  c.searchNominatimLocations = async () => { throw new Error('saglayici patladi'); };
  await c.__ara();
  const m = sonMesaj(durumlar) || '';
  ok(!/bulunamadı/i.test(m),
    `reddedilen saglayici "bulunamadi" sayilmamali (mesaj: ${m})`);
  ok(/tamamlanamadı/i.test(m), `reddedilen saglayici eksik-kaynak mesaji vermeli (mesaj: ${m})`);
}

// --- N) BEKLENMEDIK BICIMDE DONUS (dizi/undefined) -----------------------
{
  const { c, durumlar } = akisKur({ varsayilan: 'bos' });
  c.searchNominatimLocations = async () => undefined;   // eski sozlesmeden kalma
  await c.__ara();
  const m = sonMesaj(durumlar) || '';
  ok(!/bulunamadı/i.test(m),
    `bicimsiz saglayici donusu "bulunamadi" sayilmamali (mesaj: ${m})`);
  /* Yalniz "bulunamadi degil" demek YETMEZ: cokme yolu da bu kosulu saglar.
   * Sozlesme disi donus TANINIP eksik-kaynak mesajina cevrilmelidir. */
  ok(/tamamlanamadı/i.test(m),
    `sozlesme disi donus taninip eksik-kaynak mesajina cevrilmeli (mesaj: ${m})`);
}

tamamlandi = true;
clearTimeout(bekci);
console.log(`v10.7.96 arama dayanikliligi: PASS (${n} assertion, saglayici timeout ${TIMEOUT} ms)`);
})().catch(e => { console.error(e); process.exitCode = 1; });
