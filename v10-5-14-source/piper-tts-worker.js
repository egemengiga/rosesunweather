/* RoseSun Weather v10.9.05 — yüksek kaliteli ses worker'ı (TEST).
 *
 * Bu dosya YALNIZ kullanıcı ayarlardan "Yüksek kaliteli ses" seçip Uygula dediğinde
 * ya da kurulu sesle Dinle'ye bastığında başlatılır. İlk sayfa açılışında hiç yüklenmez.
 *
 * Ses tamamen kullanıcının cihazında, bu worker içinde üretilir. İki motor (onnxruntime-web, tek iş
 * parçacığı WASM, ortak):
 *   motor "piper": metin → espeak-ng fonemleri (piper_phonemize WASM) → fonem kimlikleri (modelin
 *     kendi haritası) → VITS ONNX → Float32 PCM. Çok konuşmacılı modelde "konusmaci" (sid) seçilir.
 *   motor "ema":   metin → normalizer-tr (WASM) → harf kimlikleri → text/sound/decoder ONNX (EMA
 *     Lightning, 48 kHz). Metin/kare işlevleri ema-lightning-onnx web/tts.js'den uyarlandı (aşağıda,
 *     Apache License 2.0; bkz. THIRD_PARTY_NOTICES.txt).
 * Sunucuya metin gönderilmez; RoseSun sunucusunda çıkarım yapılmaz.
 *
 * Dış dosyalar (CDN) sabit sürümlü adreslerden iner ve KULLANILMADAN ÖNCE SHA-256 ile doğrulanır.
 * Doğrulanmamış bayt ne çalıştırılır ne de önbelleğe yazılır. Önbellek: Cache Storage, ad
 * ana sayfadan gelir (rsw-piper-v1). Service worker yalnız "gercek-hava-" önekli önbellekleri
 * siler; bu önbelleğe dokunmaz ve çapraz kaynaklı isteklere karışmaz.
 *
 * Mesajlar (ana sayfa → worker):
 *   { tip: "hazirla", id, onbellekAdi, agIzni, motor, konusmaci, varliklar, deneme }
 *     piper varlıkları: { ortJs, ortWasm, fonemJs, fonemWasm, fonemData, model, yapilandirma }
 *     ema varlıkları:   { ortJs, ortWasm, emaMetin, emaSes, emaCozucu, emaMeta, emaNormal }
 *     varlık = { url, sha256, boyut, ad }
 *   { tip: "sentezle", id, metin }
 * Yanıtlar (worker → ana sayfa):
 *   { tip: "durum", id, asama: "denetleniyor" | "indiriliyor" | "hazirlaniyor", alinan, toplam }
 *   { tip: "kaydedildi", id, url }       (doğrulanmış tam dosya önbelleğe yazıldı)
 *   { tip: "hazir", id, ornekleme, sureMs, indirilen }
 *   { tip: "ses", id, pcm (Float32Array, aktarılır), ornekleme, sureMs }
 *   { tip: "hata", id, kod, mesaj }
 * Hata kodları: eksik (önbellekte yok, ağ izni yok), ag, butunluk, kota, motor, sentez, destek.
 */
"use strict";

const durum = {
  ort: null, fonem: null, fonemCikti: [], oturum: null, yapilandirma: null, espeakSes: null,
  kimlikHaritasi: null, ornekleme: 22050, sira: Promise.resolve(), hazirlaniyor: null, anahtar: null,
  motor: null, konusmaci: 0, ema: null
};

function hata(kod, mesaj) {
  const e = new Error(mesaj || kod);
  e.kod = kod;
  return e;
}

async function sha256Hex(tampon) {
  const ozet = await crypto.subtle.digest("SHA-256", tampon);
  return Array.from(new Uint8Array(ozet), b => b.toString(16).padStart(2, "0")).join("");
}

async function dogrula(varlik, tampon) {
  if (tampon.byteLength !== varlik.boyut) throw hata("butunluk", `${varlik.ad}: boyut ${tampon.byteLength} != ${varlik.boyut}`);
  const ozet = await sha256Hex(tampon);
  if (ozet !== varlik.sha256) throw hata("butunluk", `${varlik.ad}: SHA-256 uyuşmuyor`);
}

/* Ağdan indirir, ilerlemeyi bildirir. Tam dosya bellekte birleşir; doğrulanmadan hiçbir yere yazılmaz. */
async function indir(varlik, id, sayac) {
  let yanit;
  try {
    yanit = await fetch(varlik.url, { mode: "cors", credentials: "omit", cache: "no-store", redirect: "follow" });
  } catch (e) {
    throw hata("ag", `${varlik.ad}: ${e && e.message}`);
  }
  if (!yanit.ok || !yanit.body) throw hata("ag", `${varlik.ad}: HTTP ${yanit.status}`);
  const okuyucu = yanit.body.getReader();
  const hedef = new Uint8Array(varlik.boyut);
  let konum = 0;
  let sonBildirim = 0;
  for (;;) {
    const { done, value } = await okuyucu.read();
    if (done) break;
    if (konum + value.byteLength > hedef.byteLength) {
      try { okuyucu.cancel(); } catch (_) {}
      throw hata("butunluk", `${varlik.ad}: beklenenden büyük`);
    }
    hedef.set(value, konum);
    konum += value.byteLength;
    sayac.alinan += value.byteLength;
    const simdi = Date.now();
    if (simdi - sonBildirim > 120) {
      sonBildirim = simdi;
      self.postMessage({ tip: "durum", id, asama: "indiriliyor", alinan: sayac.alinan, toplam: sayac.toplam });
    }
  }
  if (konum !== varlik.boyut) throw hata("butunluk", `${varlik.ad}: eksik indirme ${konum}/${varlik.boyut}`);
  self.postMessage({ tip: "durum", id, asama: "indiriliyor", alinan: sayac.alinan, toplam: sayac.toplam });
  return hedef.buffer;
}

async function onbellegeYaz(onbellek, varlik, tampon, id) {
  try {
    await onbellek.put(varlik.url, new Response(tampon, {
      headers: { "content-type": "application/octet-stream", "x-rsw-sha256": varlik.sha256, "content-length": String(varlik.boyut) }
    }));
  } catch (e) {
    // Kota dışındaki yazma hataları da (gizli pencere, kapalı depolama) aynı yola düşer: kalıcı kayıt yok.
    throw hata("kota", `${varlik.ad}: ${(e && e.name) || ""} ${(e && e.message) || ""}`);
  }
  self.postMessage({ tip: "kaydedildi", id, url: varlik.url });
}

/* Önbellekte varsa oradan okur ve yeniden doğrular; yoksa (ağ izni varsa) indirir, doğrular, yazar. */
async function varliklariHazirla(m) {
  if (typeof caches === "undefined") throw hata("destek", "Cache Storage yok");
  const onbellek = await caches.open(m.onbellekAdi);
  const liste = Object.values(m.varliklar);
  const eksikler = [];
  const bulunan = new Map();
  self.postMessage({ tip: "durum", id: m.id, asama: "denetleniyor" });
  for (const v of liste) {
    const kayit = await onbellek.match(v.url);
    if (kayit) bulunan.set(v.url, kayit); else eksikler.push(v);
  }
  if (eksikler.length && !m.agIzni) throw hata("eksik", eksikler.map(v => v.ad).join(", "));
  const sayac = { alinan: 0, toplam: eksikler.reduce((t, v) => t + v.boyut, 0) };
  const tamponlar = new Map();
  for (const v of eksikler) {
    const tampon = await indir(v, m.id, sayac);
    await dogrula(v, tampon);
    await onbellegeYaz(onbellek, v, tampon, m.id);
    tamponlar.set(v.url, tampon);
  }
  self.postMessage({ tip: "durum", id: m.id, asama: "hazirlaniyor" });
  for (const v of liste) {
    if (tamponlar.has(v.url)) continue;
    const kayit = bulunan.get(v.url);
    const tampon = await kayit.arrayBuffer();
    try {
      // Kurulumda (agIzni) önbellekteki dosya da tam SHA-256 ile yeniden doğrulanır. Normal Dinle
      // yüklemesinde dosya zaten doğrulanarak yazıldığı için boyut + yazılırken kaydedilen özet
      // sürüm denetimi yapılır (telefonda her açılışta ~90 MB yeniden özetlenmez).
      if (m.agIzni) await dogrula(v, tampon);
      else if (tampon.byteLength !== v.boyut || kayit.headers.get("x-rsw-sha256") !== v.sha256) throw hata("butunluk", `${v.ad}: sürüm/boyut uyuşmuyor`);
    } catch (e) {
      // Bozuk önbellek kaydı kullanılmaz ve silinir; bir sonraki kurulum onu yeniden indirir.
      try { await onbellek.delete(v.url); } catch (_) {}
      throw hata(m.agIzni ? "butunluk" : "eksik", e.message);
    }
    tamponlar.set(v.url, tampon);
  }
  return { tamponlar, indirilen: sayac.toplam };
}

function betikYukle(tampon) {
  const adres = URL.createObjectURL(new Blob([tampon], { type: "text/javascript" }));
  try { importScripts(adres); } finally { URL.revokeObjectURL(adres); }
}

async function oturumlariBirak() {
  durum.motor = null;
  if (durum.oturum) { try { await durum.oturum.release(); } catch (_) {} durum.oturum = null; }
  if (durum.ema) {
    for (const s of [durum.ema.text, durum.ema.sound, durum.ema.decoder]) { try { await s.release(); } catch (_) {} }
    durum.ema = null;
  }
}

async function motorKur(m, tamponlar) {
  const v = m.varliklar;
  ortYukle(v, tamponlar);
  await oturumlariBirak();
  if (m.motor === "ema") { await emaKur(v, tamponlar); durum.motor = "ema"; return; }
  await piperKur(m, v, tamponlar);
  durum.motor = "piper";
}

function ortYukle(v, tamponlar) {
  if (!durum.ort) {
    betikYukle(tamponlar.get(v.ortJs.url));
    const ort = self.ort;
    if (!ort || !ort.InferenceSession) throw hata("motor", "onnxruntime yüklenemedi");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.simd = /simd/.test(v.ortWasm.ad);
    ort.env.logLevel = "error";
    const wasmAdresi = URL.createObjectURL(new Blob([tamponlar.get(v.ortWasm.url)], { type: "application/wasm" }));
    ort.env.wasm.wasmPaths = { [v.ortWasm.ad]: wasmAdresi };
    durum.ort = ort;
  }
}

async function piperKur(m, v, tamponlar) {
  if (!durum.fonem) {
    betikYukle(tamponlar.get(v.fonemJs.url));
    if (typeof self.createPiperPhonemize !== "function") throw hata("motor", "fonemleyici yüklenemedi");
    // WASM bir kez derlenir; espeak verisi (18 MB) bellekte tutulur. Modül örneği her çağrıda tazelenir (aşağıda).
    durum.fonem = { derli: await WebAssembly.compile(tamponlar.get(v.fonemWasm.url)), veri: tamponlar.get(v.fonemData.url) };
  }
  const yapilandirma = JSON.parse(new TextDecoder().decode(tamponlar.get(v.yapilandirma.url)));
  if (!yapilandirma || !yapilandirma.phoneme_id_map || !yapilandirma.espeak) throw hata("motor", "model yapılandırması geçersiz");
  durum.yapilandirma = yapilandirma;
  durum.kimlikHaritasi = yapilandirma.phoneme_id_map;
  durum.espeakSes = yapilandirma.espeak.voice;
  durum.ornekleme = (yapilandirma.audio && yapilandirma.audio.sample_rate) || 22050;
  const konusmaciSayisi = yapilandirma.num_speakers || 1;
  const k = Number.isInteger(m.konusmaci) ? m.konusmaci : 0;
  if (k < 0 || k >= konusmaciSayisi) throw hata("motor", `konuşmacı ${k} modelde yok`);
  durum.konusmaci = k;
  durum.oturum = await durum.ort.InferenceSession.create(tamponlar.get(v.model.url), {
    executionProviders: ["wasm"], graphOptimizationLevel: "all"
  });
}

/* Fonemleyici modülü HER ÇAĞRIDA yeni örnek (taze WASM yığını). Neden (ölçüldü, 02.11.2026):
 * piper_phonemize derlemesinde bellek büyümesi kapalı; her callMain espeak-ng sözlüğünü yeniden
 * yükleyip eskisini bırakmıyor. Rusça sözlükte (büyük) üçüncü çağrıda "Aborted(OOM)" oldu; küçük
 * sözlüklü dillerde de uzun okumada aynı sona varır. Derli WASM ve veri yeniden kullanıldığı için
 * yeni örnek yalnız birkaç on ms sürer; eski örnek çöpe gider. */
async function fonemModulu() {
  const f = durum.fonem;
  return self.createPiperPhonemize({
    noInitialRun: true,
    instantiateWasm: (ithal, basari) => {
      WebAssembly.instantiate(f.derli, ithal).then(ornek => basari(ornek, f.derli));
      return {};
    },
    getPreloadedPackage: () => f.veri,
    locateFile: ad => ad,
    print: satir => { durum.fonemCikti.push(satir); },
    printErr: () => {}
  });
}

/* espeak-ng fonemleri; piper_phonemize her giriş için bir JSON satırı yazar. */
async function fonemle(metin) {
  const modul = await fonemModulu();
  durum.fonemCikti = [];
  let kod;
  try {
    kod = modul.callMain(["-l", durum.espeakSes, "--input", JSON.stringify([{ text: metin }]), "--espeak_data", "/espeak-ng-data"]);
  } catch (e) {
    throw hata("sentez", `fonemleyici: ${(e && e.message) || e}`);
  }
  if (kod !== 0 && kod !== undefined) throw hata("sentez", `fonemleyici çıkış kodu ${kod}`);
  const fonemler = [];
  for (const satir of durum.fonemCikti) {
    let nesne;
    try { nesne = JSON.parse(satir); } catch (_) { continue; }
    const p = nesne && nesne.phonemes;
    if (!Array.isArray(p)) continue;
    for (const oge of p) {
      if (Array.isArray(oge)) fonemler.push(...oge); else fonemler.push(oge);
    }
  }
  return fonemler;
}

/* Piper kuralı: ^ başta, $ sonda, her fonemden sonra _ (dolgu). Modelde olmayan fonem atlanır. */
function kimliklereCevir(fonemler) {
  const harita = durum.kimlikHaritasi;
  const kimlikler = [];
  const ekle = f => { const k = harita[f]; if (Array.isArray(k)) { kimlikler.push(...k); return true; } return false; };
  ekle("^");
  ekle("_");
  for (const f of fonemler) if (ekle(f)) ekle("_");
  ekle("$");
  return kimlikler;
}

async function sentezCalistir(metin) {
  if (durum.motor === "ema") return emaSentez(String(metin || ""));
  const fonemler = await fonemle(String(metin || ""));
  const kimlikler = kimliklereCevir(fonemler);
  if (kimlikler.length < 4) return new Float32Array(0);
  const ort = durum.ort;
  const cikarim = durum.yapilandirma.inference || {};
  const girdi = {
    input: new ort.Tensor("int64", BigInt64Array.from(kimlikler, BigInt), [1, kimlikler.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(kimlikler.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([
      cikarim.noise_scale ?? 0.667, cikarim.length_scale ?? 1, cikarim.noise_w ?? 0.8
    ]), [3])
  };
  if ((durum.yapilandirma.num_speakers || 1) > 1) girdi.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(durum.konusmaci)]), [1]);
  const sonuc = await durum.oturum.run(girdi);
  const cikti = sonuc.output || sonuc[Object.keys(sonuc)[0]];
  const veri = cikti.data instanceof Float32Array ? cikti.data : Float32Array.from(cikti.data);
  // Kopya: ORT çıktı belleği aktarılabilir olmayabilir.
  return new Float32Array(veri);
}

/* ---------------------------------------------------------------------------------------------
 * EMA Lightning motoru (Türkçe, 48 kHz).
 * Aşağıdaki emaBloklar, emaOnYuz, emaAlfabe, emaBitir, emaBol, emaGauss, emaKelimeler, emaPlan,
 * emaPencereler işlevleri ve emaSentez döngüsü, ozcancelik/ema-lightning-onnx deposundaki web/tts.js
 * ile web/normalizer.js dosyalarından uyarlanmıştır (revizyon 13c431db0356b2f7fafb1247cd823ec0d777c820,
 * Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0; o dosyalar da ema-lightning Python
 * paketini yeniden uygular, Apache-2.0). DEĞİŞİKLİKLER (RoseSun Weather, 02.11.2026): ES modülünden klasik
 * worker betiğine çevrildi; dosyalar bu worker'ın SHA-256 doğrulamalı yükleyicisinden gelir (kendi
 * önbellek/indirme kodu çıkarıldı); yalnız WASM (WebGPU yolu yok), onnxruntime-web 1.17.3 tek iş
 * parçacığı; ses parçaları akış yerine tek Float32Array olarak toplanır; tohum sabit (0).
 * Matematik (kare planı, pencere, gürültü) özgün kodla aynı tutuldu: model bu planla eğitildi.
 * --------------------------------------------------------------------------------------------- */
const EMA_ILK_PENCERE = 25, EMA_PENCERE = 100, EMA_BAGLAM = 8, EMA_KELIME_KARE = 250, EMA_EN_COK_KARE = 3000;
const EMA_TURKCE = new Set("çğıöşüÇĞİÖŞÜ");
const EMA_TIPOGRAFI = { "\u2019": "'", "\u2018": "'", "\u02bc": "'", "\u00b4": "'", "`": "'", "\u201c": '"', "\u201d": '"', "\u201e": '"',
  "\u00ab": '"', "\u00bb": '"', "\u2013": "-", "\u2014": "-", "\u2212": "-", "\u2026": "..." };
const EMA_GUVENSIZ = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const EMA_HARF_SN = 18, EMA_EN_COK_SN = 10, EMA_EN_COK_HARF = 250, EMA_CUMLE_ARA = 0.25, EMA_YAN_ARA = 0.12;
const EMA_KESIMLER = [[/[.!?]+["')]*(?= )/g, EMA_CUMLE_ARA], [/[,;:](?= )/g, EMA_YAN_ARA], [/\S(?= )/g, EMA_YAN_ARA]];

function emaNormalleyici(ornek) {
  const w = ornek.exports, kodla = new TextEncoder(), coz = new TextDecoder();
  return metin => {
    const girdi = kodla.encode(metin);
    const ptr = w.alloc(girdi.length);
    new Uint8Array(w.memory.buffer, ptr, girdi.length).set(girdi);
    w.normalize(ptr, girdi.length);
    w.dealloc(ptr, girdi.length);
    return coz.decode(new Uint8Array(w.memory.buffer, w.result_ptr(), w.result_len()));
  };
}

function emaBloklar(metin) {
  const cikti = [];
  let blok = [], boyut = 0;
  for (const kelime of metin.split(/\s+/).filter(Boolean)) {
    const n = new TextEncoder().encode(kelime).length + 1;
    if (blok.length && boyut + n > 8 * 1024) { cikti.push(blok.join(" ")); blok = []; boyut = 0; }
    blok.push(kelime); boyut += n;
  }
  if (blok.length) cikti.push(blok.join(" "));
  return cikti;
}

function emaAlfabe(metin, alfabe) {
  metin = metin.replace(EMA_GUVENSIZ, " ");
  metin = [...metin].map(ch => EMA_TIPOGRAFI[ch] ?? ch).join("");
  metin = metin.replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr");
  let cikti = "";
  for (let ch of metin) {
    if (!EMA_TURKCE.has(ch)) ch = ch.normalize("NFKD").replace(/\p{M}/gu, "");
    cikti += ch && [...ch].every(c => alfabe.has(c)) ? ch : " ";
  }
  return cikti.replace(/\s+/g, " ").trim();
}

function emaOnYuz(metin, alfabe, normalle) {
  metin = metin.replace(EMA_GUVENSIZ, " ");
  if (!metin.trim()) return "";
  return emaAlfabe(emaBloklar(metin).map(normalle).join(" "), alfabe);
}

function emaBitir(parca) {
  if (/[.!?]$/.test(parca.replace(/["')]+$/, ""))) return parca;
  return parca.replace(/[,;:\- ]+$/, "") + ".";
}

function emaBol(metin, hiz) {
  const sinir = Math.floor(Math.min(EMA_EN_COK_HARF, EMA_HARF_SN * EMA_EN_COK_SN * hiz));
  const parcalar = [];
  let kalan = metin.trim();
  while (kalan) {
    let kes = kalan.length, ara = 0;
    if (kalan.length > sinir) {
      kes = sinir;
      const bas = kalan.slice(0, sinir + 1);
      for (const [desen, bosluk] of EMA_KESIMLER) {
        const sonlar = [...bas.matchAll(desen)].map(x => x.index + x[0].length);
        if (sonlar.length) { kes = sonlar[sonlar.length - 1]; ara = bosluk; break; }
      }
    }
    const parca = kalan.slice(0, kes).trim();
    kalan = kalan.slice(kes).trim();
    if (/\p{L}/u.test(parca)) parcalar.push([emaBitir(parca), ara]);
  }
  if (parcalar.length) parcalar[parcalar.length - 1][1] = 0;
  return parcalar;
}

function emaGauss(tohum) {
  let a = tohum >>> 0;
  const duzgun = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return n => {
    const cikti = new Float32Array(n);
    for (let i = 0; i < n; i += 2) {
      const r = Math.sqrt(-2 * Math.log(1 - duzgun())), th = 2 * Math.PI * duzgun();
      cikti[i] = r * Math.cos(th);
      if (i + 1 < n) cikti[i + 1] = r * Math.sin(th);
    }
    return cikti;
  };
}

function emaKelimeler(metin) {
  const baslar = [];
  for (let i = 0; i < metin.length; i++) if (metin[i] !== " " && (i === 0 || metin[i - 1] === " ")) baslar.push(i);
  if (!baslar.length) baslar.push(0);
  const sinirlar = [0, ...baslar.slice(1), metin.length];
  const cw = [], wbas = [];
  for (let w = 0; w + 1 < sinirlar.length; w++)
    for (let i = sinirlar[w]; i < sinirlar[w + 1]; i++) { cw.push(w); wbas.push(sinirlar[w]); }
  return { cw, wbas };
}

function emaPlan(cw, wbas, sure, hiz) {
  const L = cw.length, kelimeSayisi = cw[L - 1] + 1;
  const d = Float32Array.from(sure, x => x / hiz);
  const toplamlar = new Float64Array(kelimeSayisi);
  for (let i = 0; i < L; i++) toplamlar[cw[i]] += d[i];
  const sayilar = Array.from(toplamlar, s => Math.min(EMA_KELIME_KARE, Math.max(1, Math.round(s))));
  const T = Math.min(sayilar.reduce((a, b) => a + b, 0), EMA_EN_COK_KARE);
  const fw = new Int32Array(T), fp = new Float32Array(T);
  for (let w = 0, f = 0; w < kelimeSayisi; w++) {
    for (let j = 0; j < sayilar[w] && f < T; j++, f++) { fw[f] = w; fp[f] = j / sayilar[w]; }
  }
  const c = Float32Array.from(d, x => Math.max(x, 1e-4));
  const biten = new Float32Array(L), kelimeToplam = new Float32Array(kelimeSayisi);
  for (let i = 0, birikim = 0; i < L; i++) { birikim += c[i]; biten[i] = birikim; kelimeToplam[cw[i]] += c[i]; }
  const once = i => biten[i] - c[i];
  const kelimeUzun = new Float32Array(kelimeSayisi);
  for (const w of cw) kelimeUzun[w] += 1;
  const kelimeKayma = new Float32Array(kelimeSayisi);
  for (let w = 1; w < kelimeSayisi; w++) kelimeKayma[w] = kelimeKayma[w - 1] + Math.max(kelimeUzun[w - 1], 1);
  const cg = new Float32Array(L), fg = new Float32Array(T);
  for (let i = 0; i < L; i++) {
    const cp = Math.min(1, Math.max(0, (biten[i] - once(wbas[i]) - 0.5 * c[i]) / Math.max(kelimeToplam[cw[i]], 1e-8)));
    cg[i] = kelimeKayma[cw[i]] + cp * Math.max(kelimeUzun[cw[i]], 1);
  }
  for (let f = 0; f < T; f++) fg[f] = kelimeKayma[fw[f]] + fp[f] * Math.max(kelimeUzun[fw[f]], 1);
  return { T, fw, cg, fg };
}

function emaPencereler(kare, ilk) {
  const araliklar = [];
  for (let s = 0; s < kare;) {
    const e = Math.min(kare, s + (s === 0 ? ilk : EMA_PENCERE));
    araliklar.push([s, e]);
    s = e;
  }
  return araliklar;
}

async function emaKur(v, tamponlar) {
  const meta = JSON.parse(new TextDecoder().decode(tamponlar.get(v.emaMeta.url)));
  if (!meta || !Array.isArray(meta.vocab) || !Array.isArray(meta.times) || !meta.latent_dim || !meta.hop || !meta.sample_rate) throw hata("motor", "EMA meta geçersiz");
  const { instance } = await WebAssembly.instantiate(tamponlar.get(v.emaNormal.url), {});
  const secenek = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const ort = durum.ort;
  const e = { meta, normalle: emaNormalleyici(instance), stoi: new Map(meta.vocab.map((ch, i) => [ch, i])),
    alfabe: new Set(meta.vocab.filter(x => x.length === 1)) };
  e.text = await ort.InferenceSession.create(tamponlar.get(v.emaMetin.url), secenek);
  e.sound = await ort.InferenceSession.create(tamponlar.get(v.emaSes.url), secenek);
  e.decoder = await ort.InferenceSession.create(tamponlar.get(v.emaCozucu.url), secenek);
  durum.ema = e;
  durum.ornekleme = meta.sample_rate;
}

async function emaSentez(metin) {
  const e = durum.ema, ort = durum.ort;
  const i64 = dizi => new ort.Tensor("int64", BigInt64Array.from(dizi, x => BigInt(x)), [1, dizi.length]);
  const f32 = (dizi, boyutlar) => new ort.Tensor("float32", dizi, boyutlar);
  const adim = e.meta.times.length, D = e.meta.latent_dim, hop = e.meta.hop, oran = e.meta.sample_rate;
  const parcalar = emaBol(emaOnYuz(metin, e.alfabe, e.normalle), 1);
  const sesler = [];
  let toplam = 0;
  const ekle = p => { sesler.push(p); toplam += p.length; };
  for (let k = 0; k < parcalar.length; k++) {
    const [parca, ara] = parcalar[k];
    const ids = [...parca].map(ch => e.stoi.get(ch) ?? 1);
    const { cw, wbas } = emaKelimeler(parca);
    const r1 = await e.text.run({ ids: i64(ids) });
    const { T, fw, cg, fg } = emaPlan(cw, wbas, r1.dur.data, 1);
    const gurultu = emaGauss(k)(adim * T * D);
    const r2 = await e.sound.run({ h: r1.h, cg: f32(cg, [1, cg.length]), fg: f32(fg, [1, T]), cw: i64(cw), fw: i64(fw),
      noise: f32(gurultu, [1, adim, T, D]) });
    const lat = r2.latents.data;
    for (const [s, son] of emaPencereler(T, k === 0 ? EMA_ILK_PENCERE : EMA_PENCERE)) {
      const a = Math.max(0, s - EMA_BAGLAM), b = Math.min(T, son + EMA_BAGLAM), n = b - a;
      const z = new Float32Array(D * n);
      for (let f = 0; f < n; f++) for (let d = 0; d < D; d++) z[d * n + f] = lat[(a + f) * D + d];
      const r3 = await e.decoder.run({ z: f32(z, [1, D, n]) });
      ekle(Float32Array.from(r3.audio.data.subarray((s - a) * hop, (son - a) * hop)));
    }
    if (ara) ekle(new Float32Array(Math.round(ara * oran)));
  }
  const pcm = new Float32Array(toplam);
  let konum = 0;
  for (const p of sesler) { pcm.set(p, konum); konum += p.length; }
  return pcm;
}

async function hazirla(m) {
  const bas = Date.now();
  const { tamponlar, indirilen } = await varliklariHazirla(m);
  await motorKur(m, tamponlar);
  tamponlar.clear();
  // Deneme cümlesi (kurulumda): zincirin gerçekten ses ürettiği doğrulanmadan kurulum geçerli sayılmaz.
  if (m.deneme) {
    const pcm = await sentezCalistir(m.deneme);
    let enBuyuk = 0;
    for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > enBuyuk) enBuyuk = a; }
    if (pcm.length < durum.ornekleme * 0.2 || !(enBuyuk > 0.01) || !Number.isFinite(enBuyuk)) throw hata("sentez", "deneme cümlesi sessiz ya da geçersiz");
  }
  durum.anahtar = m.anahtar || null;
  self.postMessage({ tip: "hazir", id: m.id, ornekleme: durum.ornekleme, sureMs: Date.now() - bas, indirilen });
}

async function sentezle(m) {
  if (!durum.motor) throw hata("motor", "ses motoru hazır değil");
  const bas = Date.now();
  const pcm = await sentezCalistir(m.metin);
  self.postMessage({ tip: "ses", id: m.id, pcm, ornekleme: durum.ornekleme, sureMs: Date.now() - bas }, [pcm.buffer]);
}

/* İşler sırayla yürür: aynı ORT oturumunda iki çıkarım üst üste binmez. */
self.onmessage = olay => {
  const m = (olay && olay.data) || {};
  const is = m.tip === "hazirla" ? hazirla : m.tip === "sentezle" ? sentezle : null;
  if (!is) return;
  durum.sira = durum.sira.then(() => is(m)).catch(e => {
    self.postMessage({ tip: "hata", id: m.id, kod: (e && e.kod) || "motor", mesaj: String((e && e.message) || e).slice(0, 300) });
  });
};
