'use strict';
// v10.9.05 Piper — GERCEK uctan uca duman testi (AG KULLANIR; deploy kapisinin parcasi DEGIL, elle kosulur).
// Kullanici gibi (EN; v10.9.05 yayininda yalniz haklari dogrulanmis Ingilizce sesler): ayarlar -> Yuksek kaliteli ses -> Kadin (LJSpeech) -> Uygula -> GERCEK indirme (jsdelivr + Hugging Face,
// SHA-256 dogrulamali) -> "Ses hazir" -> 🔊 Dinle -> GERCEK Piper sentezi (worker, ONNX/WASM) Web Audio ile calar.
// Sonra sayfa yenilenip yalniz onbellekten (agsiz) ilk sesin gecikmesi olculur. Tek tarayici, ic sinir 110 sn.
// Basliksiz Chromium ses aygiti olmadan da AudioContext calistirir; calinan tamponlar kaydedilip olculur
// (RMS, sure, ornekleme). Kulakla dinleme bu testin kapsami DEGILDIR.
// Kullanim: GH_DIL=tr|de|en node tests/piper-ses-gercek-v10.9.05.cjs [cikti.json]   (GH_HEDEF=https://test.rosesunweather.com/)
const fs = require('node:fs');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3517, LON = 27.9743, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const CIKTI = process.argv[2] || '';
// GH_DIL: tr (EMA Lightning, ayri motor), de (Piper MLS, konusmaci 1), en (Piper LJSpeech; varsayilan)
const DIL = process.env.GH_DIL || 'en';
const D = {
  tr: { ses: 'Ses: EMA Lightning · Lisans: Apache-2.0', hazir: 'Ses hazır!', hata: 'Ses hazırlanamadı', indir: /indiriliyor/, hazirla: /hazırlanıyor/, sr: 48000 },
  de: { ses: 'Stimme: MLS 4536 · Lizenz: CC BY 4.0', hazir: 'Stimme bereit!', hata: 'Die Stimme konnte nicht vorbereitet werden', indir: /heruntergeladen/, hazirla: /vorbereitet/, sr: 22050 },
  en: { ses: 'Voice: LJSpeech · Licence: Public domain', hazir: 'Voice ready!', hata: 'The voice could not be prepared', indir: /Downloading/, hazirla: /Preparing/, sr: 22050 }
}[DIL];
const bekle = ms => new Promise(r => setTimeout(r, ms));

const KAYIT = `(() => {
  const cal = window.__calinan = [];
  const asil = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    try { const b = this.buffer; const d = b.getChannelData(0); let k = 0, t = 0; for (let i = 0; i < d.length; i++) { k += d[i] * d[i]; t = Math.max(t, Math.abs(d[i])); }
      cal.push({ sn: +b.duration.toFixed(2), sr: b.sampleRate, rms: +Math.sqrt(k / Math.max(1, d.length)).toFixed(4), tepe: +t.toFixed(3), an: performance.now(), baglam: this.context.state }); } catch (e) { cal.push({ hata: String(e) }); }
    return asil.apply(this, a); };
  // CDP ag olaylari ozel worker isteklerini GORMEZ (olculdu: pozitif kontrol 0 verdi). Gercek worker kodu
  // degistirilmeden, onune fetch sayaci konur: blob onyukleyici self.fetch i sarar, sonra asil betigi yukler.
  const ag = window.__workerAg = [];
  const Gercek = window.Worker;
  window.Worker = function (url, opt) {
    if (!String(url).includes('piper-tts-worker')) return new Gercek(url, opt);
    const mutlak = new URL(url, location.href).href;
    const on = 'const __f = self.fetch; self.fetch = function (u, o) { self.postMessage({ __ag: String((u && u.url) || u) }); return __f.call(self, u, o); }; importScripts(' + JSON.stringify(mutlak) + ');';
    const w = new Gercek(URL.createObjectURL(new Blob([on], { type: 'text/javascript' })), opt);
    const sarici = { onmessage: null, onerror: null, postMessage: (m, t) => w.postMessage(m, t), terminate: () => w.terminate() };
    w.onmessage = e => { if (e.data && e.data.__ag) { ag.push(e.data.__ag); return; } if (sarici.onmessage) sarici.onmessage(e); };
    w.onerror = e => { if (sarici.onerror) sarici.onerror(e); };
    return sarici;
  };
})();`;
const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
${KAYIT}
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1',
    gh_duyuru_rusca_v1: '1', gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', 'rsw_whatsnew_v10.9.04': '1', 'rsw_whatsnew_v10.9.06': '1', gercek_hava_language: DIL,
    // Gelecek/Gecmis duyuru kartlari sayfanin altini gecici orter (TEST te olculdu); bu testin konusu degil.
    gh_future_promo_seen: '1', gh_future_used: '1', gh_history_promo_seen: '1', gh_history_used: '1',
    gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

// Yenileme sonrasi veri cizilirken sayfa kayabilir (TEST te olculdu: tiklama eski koordinata dustu).
// Ogenin konumu art arda iki olcumde ayni olana kadar beklenir.
async function sabitle(s, secici) {
  let once = null;
  for (let i = 0; i < 20; i++) {
    const r = await s.ev(`(() => { const e = document.querySelector(${JSON.stringify(secici)}); if (!e) return null; e.scrollIntoView({ block: 'center' });
      const b = e.getBoundingClientRect(); return Math.round(b.top) + ',' + Math.round(b.left) + ',' + document.documentElement.scrollHeight; })()`);
    if (r === null) return;
    if (r === once) return;
    once = r;
    await bekle(120);
  }
}
async function tikla(s, secici) {
  await sabitle(s, secici);
  const r = await s.ev(`(() => { const e = document.querySelector(${JSON.stringify(secici)}); if (!e) return null; e.scrollIntoView({ block: 'center' });
    const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const ust = document.elementFromPoint(x, y);
    return { x, y, ust: ust ? (ust.id || ust.tagName) + (e.contains(ust) ? '' : ' (ORTUYOR)') : null }; })()`);
  if (!r) throw new Error('yok: ' + secici);
  if (/ORTUYOR/.test(r.ust || '')) console.error(`uyari: ${secici} uzerinde ${r.ust}`);
  await bekle(80);
  for (const type of ['mousePressed', 'mouseReleased']) await s.cdp('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
}
async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(150); } return false; }
const CDN = /cdn\.jsdelivr\.net|huggingface\.co|hf\.co/;
// Sayfa (CDP) + worker (sayac) birlikte: worker sayaci sayfa yenilenince sifirlanir, cagiran fark alir.
const cdnSay = async s => s.agIstekleri.filter(u => CDN.test(u)).length + (await s.ev(`(window.__workerAg || []).filter(u => ${CDN}.test(u)).length`));

(async () => {
  const bas = Date.now();
  const rapor = { hedef: process.env.GH_HEDEF || 'yerel', dil: DIL, zaman: new Date().toISOString(), kontroller: [] };
  const ok = (k, m) => rapor.kontroller.push({ ok: !!k, m });
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: DIL, oncedenEnjekte: hazirlik, agIzle: true });
  const sinir = setTimeout(() => { console.error('IC SINIR 110 sn'); s.kapat().finally(() => process.exit(2)); }, 110000);
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await kosul(s, `!!window.ghPiperSes && !!document.getElementById('aiWeatherSummary')?.textContent.trim()`, 20000);
    rapor.surum = await s.ev(`document.getElementById('ghVersionLine')?.textContent.trim()`);
    ok((await cdnSay(s)) === 0, 'acilista CDN/HF istegi yok');
    await tikla(s, '#ghSesAyarlariBaslik');
    if (!(await kosul(s, `!!document.getElementById('ghSesKalite-piper')`, 3000))) {
      rapor.ayarAcilmadi = await s.ev(`({ acik: document.getElementById('ghSesAyarlariKutu').open, govde: document.getElementById('ghSesAyarlariGovde').children.length, y: scrollY })`);
      const g = await s.cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync('/srv/rosesun/rsw-v905-kanit/gercek-ayar-acilmadi.png', Buffer.from(g.data, 'base64'));
      console.error('ayarlar acilmadi', JSON.stringify(rapor.ayarAcilmadi));
    }
    await tikla(s, '#ghSesKalite-piper');
    await kosul(s, `/MB/.test(document.getElementById('ghSesAyarlariBoyut')?.textContent || '')`, 4000);
    rapor.boyutMetni = await s.ev(`document.getElementById('ghSesAyarlariBoyut').textContent`);
    rapor.sesMetni = await s.ev(`document.getElementById('ghSesAyarlariSes')?.textContent`);
    ok(rapor.sesMetni === D.ses, `kurulacak ses (${rapor.sesMetni})`);
    const t0 = Date.now();
    await tikla(s, '#ghSesUygula');
    const asamalar = [];
    const yuzdeler = [];
    let son = null;
    while (Date.now() - t0 < 75000) {
      son = await s.ev(`(() => ({ b: document.getElementById('ghPiperKurulumBaslik')?.textContent, a: document.getElementById('ghPiperKurulumAlt')?.textContent,
        y: document.getElementById('ghPiperKurulumYuzde')?.textContent, v: document.getElementById('ghPiperKurulumCubuk')?.getAttribute('aria-valuenow'), m: document.getElementById('ghPiperKurulumMesaj')?.textContent,
        k: window.ghPiperSes.durum().kurulum }))()`);
      if (son.a && asamalar[asamalar.length - 1] !== son.a) asamalar.push(son.a);
      if (son.v !== null && son.v !== undefined && son.b !== D.hazir) yuzdeler.push(Number(son.v));
      if (son.b === D.hazir || son.b === D.hata) break;
      await bekle(200);
    }
    rapor.kurulum = { sureSn: +((Date.now() - t0) / 1000).toFixed(1), sonuc: son && son.b, mesaj: son && son.m, asamalar, yuzdeOrnek: yuzdeler.filter((_, i) => i % 3 === 0).slice(0, 25), cdnIstek: (await cdnSay(s)) };
    ok(son && son.b === D.hazir, `kurulum basarili (${son && son.b} ${son && son.m})`);
    ok(yuzdeler.every((v, i) => i === 0 || v >= yuzdeler[i - 1]), 'yuzde geri gitmez (gercek bayt)');
    ok(asamalar.some(a => D.indir.test(a)) && asamalar.some(a => D.hazirla.test(a)), 'indirme ve hazirlik asamalari gorundu');
    ok(rapor.kurulum.cdnIstek > 0, 'kurulum CDN/HF den indirdi (pozitif kontrol)');
    rapor.tercih = await s.ev(`localStorage.getItem('rsw_ses_tercihi_v1')`);
    rapor.onbellekMB = await s.ev(`caches.open('rsw-piper-v1').then(async c => { let t = 0; for (const r of await c.keys()) t += Number((await c.match(r)).headers.get('content-length') || 0); return +(t / 1e6).toFixed(1); })`);
    await tikla(s, '#ghPiperKurulumDugmeler button');
    await bekle(300);
    await s.ev(`window.scrollTo(0, 0)`);
    const cdnOnce = (await cdnSay(s));
    const t1 = Date.now();
    await tikla(s, '#ghSesliOkuDugmesi');
    const calindi = await kosul(s, `window.__calinan.length >= 3`, 30000);
    rapor.dinle = { ilkSesMs: null, tamponlar: await s.ev(`window.__calinan.slice(0, 6)`), motor: await s.ev(`window.ghSesliOkuma.durum().motor`), sureMs: Date.now() - t1 };
    const ilk = rapor.dinle.tamponlar[0];
    ok(calindi && rapor.dinle.motor === 'piper', `Dinle Piper ile gercek ses calar (${rapor.dinle.tamponlar.length})`);
    ok(ilk && ilk.rms > 0.02 && ilk.sn > 0.4 && ilk.sr === D.sr, `ilk tampon gercek ses (rms ${ilk && ilk.rms}, ${ilk && ilk.sn} sn, ${ilk && ilk.sr} Hz)`);
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos'`, 2000), 'Durdur calisir');
    ok((await cdnSay(s)) === cdnOnce, 'okuma sirasinda CDN/HF istegi yok (model onbellekte, metin aga gitmez)');
    // Sonraki ziyaret: yenile, dogrudan Dinle (yalniz onbellekten)
    await s.cdp('Page.reload', { ignoreCache: false });
    await kosul(s, `document.readyState === 'complete' && !!window.ghPiperSes && !!document.getElementById('aiWeatherSummary')?.textContent.trim()`, 20000);
    await bekle(1500);
    const cdnYenile = (await cdnSay(s));   // yenilenen sayfada worker sayaci sifirdan baslar
    await s.ev(`window.scrollTo(0, 0)`);
    const t2 = Date.now();
    await tikla(s, '#ghSesliOkuDugmesi');
    const ikinci = await kosul(s, `window.__calinan.length >= 1`, 40000);
    rapor.sonrakiZiyaret = { ilkSesMs: Date.now() - t2, cdnIstek: (await cdnSay(s)) - cdnYenile, tampon: await s.ev(`window.__calinan[0] || null`) };
    ok(ikinci, 'yenilemeden sonra onbellekten Piper sesi');
    ok(rapor.sonrakiZiyaret.cdnIstek === 0, 'sonraki ziyarette CDN/HF istegi yok');
    await tikla(s, '#ghSesliOkuDugmesi');
    rapor.sayfaHatalari = s.sayfaHatalari.slice(0, 8);
  } finally { clearTimeout(sinir); await s.kapat(); }
  rapor.toplamSn = Math.round((Date.now() - bas) / 1000);
  const kalan = rapor.kontroller.filter(k => !k.ok);
  if (CIKTI) fs.writeFileSync(CIKTI, JSON.stringify(rapor, null, 1));
  console.log(JSON.stringify(rapor, null, 1));
  console.log(`piper-ses-gercek-v10.9.05: ${rapor.kontroller.length - kalan.length}/${rapor.kontroller.length} (${rapor.toplamSn} sn)`);
  process.exit(kalan.length ? 1 : 0);
})().catch(e => { console.error('HATA', e && e.stack || e); process.exit(1); });
