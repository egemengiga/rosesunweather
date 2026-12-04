'use strict';
// v10.9.05 Piper yuksek kaliteli ses — gercek Chromium, KISA (tek tarayici, ic sinir 110 sn), AGSIZ.
// Piper worker'i SAHTE (CDN'e gidilmez; ilerleme/hata/takilma/basari senaryolari sayfa icinden surulur);
// konusma motoru SAHTE (basliksiz Chromium'da ses yok). Gercek Piper sesi bu testte DEGIL,
// tests/piper-ses-gercek-v10.9.05.cjs ile olculur. Tiklamalar gercek (CDP Input) — kullanici etkinligi.
//   A) Ilk acilis: worker/onbellek yok, ayarlar kapali, baslik aktif dilde.
//   B0) TR: tek ses (EMA Lightning), cinsiyet secimi yok, yapay zeka bildirimi, lisans baglantisi.
//   B) EN: standart varsayilan; Piper secilince ses tercihi + lisans + gercek indirme boyutu.
//   C) Kurulum penceresi: dialog/aria-modal, gercek yuzde, sayfa inert (dil menusu, arama, 🔊),
//      Iptal -> pencere kapanir, kilit kalkar, tercih DEGISMEZ, yarim dosyalar silinir.
//   D) Takilan indirme: bekci olmadan Esc ile iptal; hata senaryosu: mesaj + Tekrar dene + Kapat.
//   E) Basari: "Ses hazir", tercih yalniz simdi yazilir; Dinle -> Piper ile ayni parcalar, standart
//      motor konusmaz; tekrar dokunus durdurur; dil degisimi durdurur; TR/RU/DE de standart sese duser.
//   F) Yenileme: tercih korunur, worker kendiliginden baslamaz; yarim kurulum gecerli sayilmaz.
//   G) Kaldir: onbellek silinir, standart sese doner.
//   H) TR (EMA) ve DE (MLS, konusmaci 1) kurulumu dogru motor + dosya kumesiyle. Ekran goruntuleri (GH_EKRAN_DIZINI).
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3517, LON = 27.9743, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const EKRAN = process.env.GH_EKRAN_DIZINI || '';
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const SAHTE = `(() => {
  const m = { speaking: false, pending: false, paused: false, kuyruk: [], konusulan: [], sesler: [
      { name: 'Yerel Türkçe', lang: 'tr-TR', localService: true, default: true }, { name: 'English', lang: 'en-GB', localService: true, default: false } ],
    getVoices() { return this.sesler.slice(); }, addEventListener() {}, removeEventListener() {}, resume() {},
    speak(u) { this.kuyruk.push(u); this.speaking = true; if (this.kuyruk.length === 1) this._oynat(); },
    cancel() { const e = this.kuyruk.splice(0); this.speaking = false; e.forEach(u => u.onerror && u.onerror({ error: 'interrupted' })); },
    _oynat() { const u = this.kuyruk[0]; if (!u) { this.speaking = false; return; }
      setTimeout(() => { if (this.kuyruk[0] !== u) return; u.onstart && u.onstart({});
        setTimeout(() => { if (this.kuyruk[0] !== u) return; this.kuyruk.shift(); this.konusulan.push(u.text); u.onend && u.onend({}); this._oynat(); }, 300); }, 10); } };
  Object.defineProperty(window, 'speechSynthesis', { value: m, configurable: true });
  window.__sahteMotor = m;
  const cal = window.__calinan = [];
  const asil = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { cal.push(this.buffer ? +this.buffer.duration.toFixed(3) : 0); return asil.apply(this, a); };
  const Gercek = window.Worker;
  const piper = window.__sahtePiper = { mod: 'basari', olusturulan: 0, sonlandirilan: 0, sentez: [], hazirla: [] };
  window.Worker = function (url, s) {
    if (!String(url).includes('piper-tts-worker')) return new Gercek(url, s);
    piper.olusturulan++;
    const w = { onmessage: null, onerror: null, kapali: false, zaman: [] };
    const gonder = v => { if (!w.kapali && w.onmessage) w.onmessage({ data: v }); };
    const sonra = (ms, f) => { w.zaman.push(setTimeout(() => { if (!w.kapali) f(); }, ms)); };
    w.terminate = () => { w.kapali = true; piper.sonlandirilan++; w.zaman.forEach(clearTimeout); };
    w.postMessage = async m => {
      if (m.tip === 'hazirla') {
        piper.hazirla.push({ agIzni: m.agIzni, deneme: m.deneme, anahtar: m.anahtar, motor: m.motor, konusmaci: m.konusmaci, varlik: Object.keys(m.varliklar).sort().join(',') });
        const c = await caches.open(m.onbellekAdi);
        const liste = Object.values(m.varliklar);
        const eksik = []; for (const v of liste) if (!(await c.match(v.url))) eksik.push(v);
        gonder({ tip: 'durum', id: m.id, asama: 'denetleniyor' });
        if (eksik.length && !m.agIzni) { sonra(50, () => gonder({ tip: 'hata', id: m.id, kod: 'eksik', mesaj: 'yok' })); return; }
        const toplam = eksik.reduce((t, v) => t + v.boyut, 0);
        let alinan = 0, i = 0;
        const adim = () => {
          if (piper.mod === 'hata' && alinan > toplam * 0.3) { gonder({ tip: 'hata', id: m.id, kod: 'butunluk', mesaj: 'sahte' }); return; }
          if (piper.mod === 'asili' && alinan > toplam * 0.4) return;
          if (i < eksik.length) {
            const v = eksik[i]; alinan += v.boyut; i++;
            // calisma dosyalari once yazilir (yarida kalan kurulumu taklit), model en son
            c.put(v.url, new Response('x', { headers: { 'content-length': String(v.boyut), 'x-rsw-sha256': v.sha256 } })).then(() => {
              gonder({ tip: 'durum', id: m.id, asama: 'indiriliyor', alinan, toplam }); sonra(120, adim); });
            return;
          }
          gonder({ tip: 'durum', id: m.id, asama: 'hazirlaniyor' });
          sonra(250, () => gonder({ tip: 'hazir', id: m.id, ornekleme: 22050, sureMs: 300, indirilen: toplam }));
        };
        sonra(80, () => { if (toplam) gonder({ tip: 'durum', id: m.id, asama: 'indiriliyor', alinan: 0, toplam }); adim(); });
      } else if (m.tip === 'sentezle') {
        piper.sentez.push(m.metin);
        sonra(60, () => { const n = 22050 * 0.25, pcm = new Float32Array(n); for (let k = 0; k < n; k++) pcm[k] = 0.2 * Math.sin(k / 8);
          gonder({ tip: 'ses', id: m.id, pcm, ornekleme: 22050, sureMs: 60 }); });
      }
    };
    return w;
  };
})();`;

const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
${SAHTE}
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1',
    gh_duyuru_rusca_v1: '1', gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', 'rsw_whatsnew_v10.9.04': '1', 'rsw_whatsnew_v10.9.06': '1', gercek_hava_language: 'tr',
    // Gelecek/Gecmis duyuru kartlari sayfanin altini gecici orter (TEST te olculdu); bu testin konusu degil.
    gh_future_promo_seen: '1', gh_future_used: '1', gh_history_promo_seen: '1', gh_history_used: '1',
    gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

const DURUM = `(() => { const p = window.ghPiperSes.durum(); const mod = document.getElementById('ghPiperKurulum');
  return { p, modalAcik: !!(mod && mod.classList.contains('gh-acik')), sahte: { o: window.__sahtePiper.olusturulan, s: window.__sahtePiper.sonlandirilan, sentez: window.__sahtePiper.sentez.length },
    sesli: window.ghSesliOkuma.durum(), tercih: localStorage.getItem('rsw_ses_tercihi_v1'), kurulu: localStorage.getItem('rsw_piper_kurulu_v1'),
    inertSayi: document.querySelectorAll('body > [inert]').length, dilInert: !!document.getElementById('languageSelect').closest('[inert]'),
    aramaInert: !!document.getElementById('searchInput')?.closest('[inert]'), dugmeInert: !!document.getElementById('ghSesliOkuDugmesi').closest('[inert]'),
    odakModalda: !!(mod && mod.contains(document.activeElement)), durumMetni: document.getElementById('ghSesAyarlariDurum')?.textContent || '',
    baslik: document.getElementById('ghPiperKurulumBaslik')?.textContent || '', alt: document.getElementById('ghPiperKurulumAlt')?.textContent || '',
    yuzde: document.getElementById('ghPiperKurulumYuzde')?.textContent || '', cubukDeger: document.getElementById('ghPiperKurulumCubuk')?.getAttribute('aria-valuenow'),
    mesaj: document.getElementById('ghPiperKurulumMesaj')?.textContent || '',
    dugmeler: [...document.querySelectorAll('#ghPiperKurulumDugmeler button')].map(b => b.textContent),
    calinan: window.__calinan.length, konusulan: window.__sahteMotor.konusulan.length }; })()`;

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
    return { x, y, ust: ust && !e.contains(ust) ? (ust.id || ust.className || ust.tagName) : null }; })()`);
  if (!r) { console.error(`uyari: ${secici} bulunamadi`); return false; }
  if (r.ust) {
    console.error(`uyari: ${secici} uzerinde ${String(r.ust).slice(0, 80)}`);
    if (EKRAN) { fs.mkdirSync(EKRAN, { recursive: true }); const g = await s.cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(EKRAN, `ortulu-${secici.replace(/[^a-z0-9]/gi, '')}.png`), Buffer.from(g.data, 'base64')); }
  }
  await bekle(60);
  for (const type of ['mousePressed', 'mouseReleased']) await s.cdp('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return true;
}
async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(100); } return false; }
async function ekran(s, ad) {
  if (!EKRAN) return;
  fs.mkdirSync(EKRAN, { recursive: true });
  const g = await s.cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EKRAN, ad + '.png'), Buffer.from(g.data, 'base64'));
}
async function dilSec(s, dil) {
  await s.ev(`(() => { const x = document.getElementById('languageSelect'); x.value = '${dil}'; x.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await kosul(s, `document.documentElement.lang === '${dil}'`, 6000);
  await bekle(400);
}

(async () => {
  const bas = Date.now();
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik });
  const sinir = setTimeout(() => { console.error('IC SINIR 110 sn'); s.kapat().finally(() => process.exit(2)); }, 110000);
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await kosul(s, `!!window.ghPiperSes && !!window.ghSesliOkuma && !!document.getElementById('aiWeatherSummary')?.textContent.trim()`, 15000);
    const ilkSayfa = await s.ev('performance.timeOrigin');
    // A
    let d = await s.ev(DURUM);
    ok(d.sahte.o === 0, 'A: acilista Piper worker baslatilmadi');
    ok(await s.ev(`caches.has('rsw-piper-v1')`) === false, 'A: acilista Piper onbellegi yok');
    ok(await s.ev(`document.getElementById('ghSesAyarlariKutu').open === false`), 'A: ayarlar kapali baslar');
    ok(await s.ev(`document.getElementById('ghSesAyarlariBaslikMetin').textContent`) === 'Seslendirme Ayarları', 'A: baslik TR');
    ok(await s.ev(`document.getElementById('ghSesAyarlariGovde').children.length`) === 0, 'A: kapaliyken govde cizilmez');
    // B0: Turkce — tek ses (EMA Lightning), cinsiyet secimi yok, yapay zeka sesi bildirimi
    await tikla(s, '#ghSesAyarlariBaslik');
    ok(await kosul(s, `document.getElementById('ghSesAyarlariKutu').open && !!document.getElementById('ghSesKalite-standart')`, 3000), 'B0: ayarlar acildi ve cizildi');
    ok(await s.ev(`document.getElementById('ghSesKalite-standart').checked && document.getElementById('ghSesCinsiyetGrubu').hidden`), 'B0: standart varsayilan, ses tercihi gizli');
    ok(await s.ev(`(() => { const k = document.getElementById('ghSesKalite-piper'); return !!k && !k.disabled && k.closest('label').textContent.startsWith('Yüksek kaliteli ses') && !/Piper/.test(k.closest('label').textContent); })()`), 'B0: TR secenegi acik, markasiz ad');
    ok(await s.ev(`/yapay zekâ ile üretilen/.test(document.getElementById('ghSesAyarlariGovde').textContent)`), 'B0: yapay zeka sesi bildirimi');
    ok(await s.ev(`(() => { const a = document.getElementById('ghSesLisanslar'); return !!a && a.getAttribute('href') === './THIRD_PARTY_NOTICES.txt' && a.target === '_blank' && /Lisanslar ve kaynaklar/.test(a.textContent); })()`), 'B0: lisans bildirimi baglantisi');
    await tikla(s, '#ghSesKalite-piper');
    ok(await kosul(s, `document.getElementById('ghSesCinsiyetGrubu').hidden && document.getElementById('ghSesAyarlariSes')?.textContent === 'Ses: EMA Lightning · Lisans: Apache-2.0'`, 2000), 'B0: TR tek ses, cinsiyet secimi gizli, ses/lisans satiri');
    ok(await kosul(s, `/yaklaşık 47 MB/.test(document.getElementById('ghSesAyarlariBoyut')?.textContent || '')`, 3000), `B0: TR gercek indirme boyutu (${await s.ev(`document.getElementById('ghSesAyarlariBoyut')?.textContent`)})`);
    await ekran(s, 'ayarlar-tr-ema-koyu-390');
    ok(await s.ev(`getComputedStyle(document.getElementById('ghSesKaldir').parentElement).display === 'none'`), 'B0: onbellek bosken Kaldir dugmesi gorunmez (hidden, display flex ile ezilmez)');
    await tikla(s, '#ghSesKalite-standart');
    await tikla(s, '#ghSesUygula');
    await bekle(300);
    ok(JSON.parse((await s.ev(`localStorage.getItem('rsw_ses_tercihi_v1')`)) || '{}').kalite !== 'piper' && (await s.ev(DURUM)).sahte.o === 0, 'B0: standart secip Uygula indirme baslatmaz');
    // B: Ingilizce — LJSpeech / Norman
    await dilSec(s, 'en');
    ok(await kosul(s, `document.getElementById('ghSesAyarlariBaslikMetin').textContent === 'Speech settings' && !document.getElementById('ghSesKalite-piper').disabled`, 3000), 'B: EN de Piper secilebilir');
    await tikla(s, '#ghSesKalite-piper');
    ok(await kosul(s, `!document.getElementById('ghSesCinsiyetGrubu').hidden && document.getElementById('ghSesCinsiyet-kadin').checked`, 2000), 'B: Piper secilince kadin/erkek gorunur');
    ok(await kosul(s, `/about 93 MB/.test(document.getElementById('ghSesAyarlariBoyut')?.textContent || '')`, 3000), `B: gercek indirme boyutu (${await s.ev(`document.getElementById('ghSesAyarlariBoyut')?.textContent`)})`);
    ok(await s.ev(`document.getElementById('ghSesAyarlariSes').textContent`) === 'Voice: LJSpeech · Licence: Public domain', 'B: ses ve lisans satiri');
    ok(await s.ev(`localStorage.getItem('rsw_ses_tercihi_v1')`) === null || JSON.parse(await s.ev(`localStorage.getItem('rsw_ses_tercihi_v1')`)).kalite !== 'piper', 'B: secim Uygula olmadan kaydedilmez');
    await ekran(s, 'ayarlar-piper-koyu-390');
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'light')`); await bekle(200);
    await ekran(s, 'ayarlar-piper-acik-390');
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'dark')`);
    // C: takilan indirme + Iptal
    await s.ev(`window.__sahtePiper.mod = 'asili'`);
    const tercihOnce = await s.ev(`localStorage.getItem('rsw_ses_tercihi_v1')`);
    await tikla(s, '#ghSesUygula');
    ok(await kosul(s, `document.getElementById('ghPiperKurulum')?.classList.contains('gh-acik') === true`, 3000), 'C: kurulum penceresi acildi');
    ok(await kosul(s, `/\\d+% · /.test(document.getElementById('ghPiperKurulumYuzde')?.textContent || '')`, 4000), 'C: gercek yuzde gorunur');
    ok(await kosul(s, `Number(document.getElementById('ghPiperKurulumCubuk')?.getAttribute('aria-valuenow')) > 0`, 4000), 'C: cubuk gercek ilerlemeyle dolar');
    d = await s.ev(DURUM);
    ok(d.p.kurulum && d.p.kurulum.toplam > 90e6, `C: toplam indirme gercek boyut (${d.p.kurulum && d.p.kurulum.toplam})`);
    ok(/Downloading the English female voice/.test(d.alt) && d.baslik === 'Preparing the high-quality voice', `C: baslik/alt metin (${d.baslik} / ${d.alt})`);
    ok(d.cubukDeger !== null && Number(d.cubukDeger) > 0 && Number(d.cubukDeger) < 100, `C: belirli cubuk degeri ${d.cubukDeger}`);
    ok(d.inertSayi > 0 && d.dilInert && d.dugmeInert && (d.aramaInert || d.aramaInert === false), 'C: sayfa kilitli (dil menusu, 🔊 inert)');
    ok(d.dugmeler.join('|') === 'Cancel' && d.odakModalda, `C: yalniz Iptal ve odak pencerede (${d.dugmeler})`);
    ok(await s.ev(`[[innerWidth / 2, 8], [8, innerHeight / 2], [innerWidth - 8, innerHeight - 8]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('#ghPiperKurulum'); })`), 'C: ortu tum gorunur alani kaplar (ust bilgi dahil tiklamalar pencereye carpar)');
    const mod = await s.ev(`(() => { const m = document.getElementById('ghPiperKurulum'); return { rol: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), lb: m.getAttribute('aria-labelledby') }; })()`);
    ok(mod.rol === 'dialog' && mod.modal === 'true' && mod.lb === 'ghPiperKurulumBaslik', 'C: erisilebilir dialog');
    await ekran(s, 'kurulum-ilerleme-koyu-390');
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'light')`); await bekle(150);
    await ekran(s, 'kurulum-ilerleme-acik-390');
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'dark')`);
    await tikla(s, '#ghPiperKurulumDugmeler button');
    ok(await kosul(s, `!document.getElementById('ghPiperKurulum').classList.contains('gh-acik')`, 2000), 'C: Iptal pencereyi kapatti');
    await bekle(400);
    d = await s.ev(DURUM);
    ok(d.inertSayi === 0 && !d.dilInert, 'C: kilit kalkti');
    ok(d.tercih === tercihOnce && d.kurulu === null, 'C: iptalde tercih ve kurulum kaydi degismedi');
    ok(d.sahte.s >= 1 && d.p.motor === null && d.p.kurulum === null, 'C: worker sonlandirildi');
    ok(/Cancelled/.test(d.durumMetni), `C: kullaniciya iptal bilgisi (${d.durumMetni})`);
    ok(await kosul(s, `caches.has('rsw-piper-v1').then(v => !v)`, 3000), 'C: yarim kurulumun dosyalari silindi');
    // D: Esc ile iptal + hata senaryosu
    await tikla(s, '#ghSesUygula');
    await kosul(s, `document.getElementById('ghPiperKurulum').classList.contains('gh-acik')`, 2000);
    await bekle(300);
    await s.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await s.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    ok(await kosul(s, `!document.getElementById('ghPiperKurulum').classList.contains('gh-acik') && window.ghPiperSes.durum().kurulum === null`, 2000), 'D: Esc kurulumu iptal eder');
    await s.ev(`window.__sahtePiper.mod = 'hata'`);
    await tikla(s, '#ghSesUygula');
    ok(await kosul(s, `document.getElementById('ghPiperKurulumBaslik')?.textContent === 'The voice could not be prepared'`, 5000), 'D: hata basligi');
    d = await s.ev(DURUM);
    ok(/could not be verified/.test(d.mesaj) && d.dugmeler.join('|') === 'Try again|Close', `D: hata mesaji ve dugmeler (${d.mesaj} | ${d.dugmeler})`);
    ok(d.tercih === tercihOnce && d.p.motor === null, 'D: hatada tercih degismedi, motor kapandi');
    await tikla(s, '#ghPiperKurulumDugmeler button:last-child');
    ok(await kosul(s, `!document.getElementById('ghPiperKurulum').classList.contains('gh-acik') && !document.querySelector('body > [inert]')`, 2000), 'D: Kapat kilidi kaldirir');
    // E: basari + Dinle
    await s.ev(`window.__sahtePiper.mod = 'basari'`);
    await tikla(s, '#ghSesUygula');
    ok(await kosul(s, `document.getElementById('ghPiperKurulumBaslik')?.textContent === 'Voice ready!'`, 8000), 'E: Ses hazir');
    d = await s.ev(DURUM);
    ok(JSON.parse(d.tercih || '{}').kalite === 'piper' && JSON.parse(d.kurulu || '{}')['en-kadin'], 'E: tercih ve kurulum yalniz basaridan sonra yazildi');
    ok(d.dugmeler.join('|') === 'OK' && /speaker/.test(d.alt), 'E: Tamam + dinleme ipucu');
    const hazirla = await s.ev(`window.__sahtePiper.hazirla.slice(-1)[0] || null`);
    ok(!!hazirla && hazirla.agIzni === true && hazirla.deneme === 'Hello.', `E: kurulumda ag izni + deneme cumlesi (${JSON.stringify(hazirla)}, sayfa ${await s.ev('performance.timeOrigin')})`);
    await tikla(s, '#ghPiperKurulumDugmeler button');
    ok(await kosul(s, `!document.getElementById('ghPiperKurulum').classList.contains('gh-acik')`, 2000), 'E: Tamam kapatir');
    await s.ev(`window.scrollTo(0, 0)`); await bekle(200);
    const parcaSayisi = await s.ev(`window.ghSesliOkuma.parcalar().length`);
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().motor === 'piper'`, 2000), 'E: Dinle Piper ile okur');
    ok(await kosul(s, `window.__calinan.length >= 2`, 5000), 'E: Piper sesi Web Audio ile calindi');
    d = await s.ev(DURUM);
    ok(d.konusulan === 0 && (await s.ev(`window.__sahteMotor.kuyruk.length`)) === 0, 'E: standart motor ayni anda konusmuyor');
    ok(await s.ev(`document.getElementById('ghSesliOkuDugmesi').getAttribute('data-durum')`) === 'okuyor', 'E: dugme durdur durumunda');
    const metinler = await s.ev(`window.__sahtePiper.sentez.slice()`);
    const parcalar = await s.ev(`window.ghSesliOkuma.parcalar().map(p => p.metin)`);
    ok(metinler.length >= 2 && metinler.every((m, i) => m === parcalar[i]), 'E: Piper ayni normalize parcalari sirayla okur');
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos'`, 1500), 'E: tekrar dokunus durdurur');
    const sonra = (await s.ev(DURUM)).calinan; await bekle(800);
    ok((await s.ev(DURUM)).calinan === sonra, 'E: durdurduktan sonra ses calmaz');
    // tam okuma bitisi
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos' && window.ghSesliOkuma.durum().sebep === 'bitti'`, 20000), `E: okuma sonuna kadar biter (${parcaSayisi} parca)`);
    // dil degisimi okumayi durdurur; TR de Piper sesi yok -> standart ses + bilgi
    await tikla(s, '#ghSesliOkuDugmesi');
    await kosul(s, `window.ghSesliOkuma.durum().motor === 'piper'`, 2000);
    await dilSec(s, 'tr');
    ok((await s.ev(`window.ghSesliOkuma.durum()`)).durum === 'bos', 'E: dil degisimi Piper okumasini durdurdu');
    ok(await s.ev(`document.getElementById('ghSesAyarlariBaslikMetin').textContent`) === 'Seslendirme Ayarları', 'E: ayarlar TR');
    ok(await s.ev(`!document.getElementById('ghSesKalite-piper').disabled && document.getElementById('ghSesKalite-piper').checked && document.getElementById('ghSesCinsiyetGrubu').hidden`), 'E: TR de yuksek kaliteli ses secili kalir, cinsiyet secimi yok');
    const oncekiKonusulan = (await s.ev(DURUM)).konusulan;
    await s.ev(`window.scrollTo(0, 0)`); await bekle(150);
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().motor === 'web'`, 2000), 'E: TR sesi indirilmemis -> standart ses okur');
    ok(await kosul(s, `/henüz indirilmedi/.test(document.getElementById('statusBox')?.textContent || '')`, 2000), 'E: TR bilgi mesaji');
    await tikla(s, '#ghSesliOkuDugmesi');
    ok((await s.ev(DURUM)).konusulan >= oncekiKonusulan, 'E: standart motor kullanildi');
    await dilSec(s, 'ru');
    ok(await s.ev(`(() => { const p = document.getElementById('ghSesKalite-piper'), k = document.getElementById('ghSesCinsiyet-kadin'); return !!p && p.disabled && /пока нет/.test(p.closest('label').textContent) && !!k && k.disabled && /подтверждёнными/.test(k.closest('label').textContent); })()`), 'E: RU Piper ve kadin/erkek devre disi + gerekce');
    ok(await s.ev(`!/[çğışÇĞİŞ]/.test(document.getElementById('ghSesAyarlariGovde').textContent)`), 'E: RU panelde Turkce sizinti yok');
    await dilSec(s, 'de');
    ok(await s.ev(`!document.getElementById('ghSesKalite-piper').disabled && document.getElementById('ghSesCinsiyetGrubu').hidden && document.getElementById('ghSesAyarlariSes')?.textContent === 'Stimme: MLS 4536 · Lizenz: CC BY 4.0' && /Lizenzen und Quellen/.test(document.getElementById('ghSesLisanslar').textContent)`), 'E: DE tek ses (MLS), lisans satiri ve baglanti DE');
    await dilSec(s, 'en');
    ok(await s.ev('performance.timeOrigin') === ilkSayfa, 'A-E boyunca sayfa kendiliginden yenilenmedi (SW yarisi yok)');
    // F: yenileme
    const oncekiOlusan = (await s.ev(DURUM)).sahte.o;
    await s.cdp('Page.reload', { ignoreCache: false });
    await kosul(s, `document.readyState === 'complete' && !!window.ghPiperSes && !!window.__sahtePiper`, 15000);
    await bekle(2500);
    d = await s.ev(DURUM);
    ok(d.sahte.o === 0 && JSON.parse(d.tercih || '{}').kalite === 'piper', `F: yenilemede tercih korunur, worker kendiliginden baslamaz (yeni sayfada ${d.sahte.o}; once ${oncekiOlusan})`);
    await tikla(s, '#ghSesAyarlariBaslik');
    ok(await kosul(s, `/ready on your device/.test(document.getElementById('ghSesAyarlariBoyut')?.textContent || '') && !document.getElementById('ghSesKaldir').closest('[hidden]')`, 4000), 'F: kurulu ses ve kaldirma secenegi gorunur');
    // yarim kurulum + yenileme: ERKEK sesi takili kurulum, sonra yenile
    await tikla(s, '#ghSesCinsiyet-erkek');
    await s.ev(`window.__sahtePiper.mod = 'asili'`);
    await tikla(s, '#ghSesUygula');
    await kosul(s, `/\\d+%/.test(document.getElementById('ghPiperKurulumYuzde')?.textContent || '')`, 4000);
    await s.cdp('Page.reload', { ignoreCache: false });
    await kosul(s, `document.readyState === 'complete' && !!window.ghPiperSes && !!window.__sahtePiper`, 15000);
    await bekle(2000);
    d = await s.ev(DURUM);
    const t = JSON.parse(d.tercih || '{}'), k = JSON.parse(d.kurulu || '{}');
    ok(t.cinsiyet === 'kadin' && !k['en-erkek'] && !d.modalAcik && d.sahte.o === 0, 'F: yarim kurulum gecerli sayilmadi, kendiliginden devam etmedi, onceki tercih kaldi');
    await tikla(s, '#ghSesAyarlariBaslik');
    await bekle(800);
    const kalan = await s.ev(`caches.open('rsw-piper-v1').then(c => c.keys()).then(k => k.map(r => r.url.split('/').pop()))`);
    ok(!kalan.some(u => /norman/.test(u)) && kalan.some(u => /ljspeech-medium\.onnx$/.test(u)), `F: yarim kurulumun dosyalari temizlendi, kurulu ses kaldi (${kalan.length})`);
    // G: kaldir
    await tikla(s, '#ghSesKaldir');
    ok(await kosul(s, `caches.has('rsw-piper-v1').then(v => !v)`, 3000), 'G: Piper onbellegi silindi');
    d = await s.ev(DURUM);
    ok(JSON.parse(d.tercih || '{}').kalite === 'standart' && (d.kurulu === '{}' || d.kurulu === null), 'G: standart sese dondu, kurulum kaydi bos');
    // H: TR (EMA) ve DE (MLS) kurulumu dogru motor/dosya kumesiyle istenir; cinsiyet tercihi bozulmaz
    await s.ev(`window.__sahtePiper.mod = 'basari'`);
    for (const [dil, motor, konusmaci, varlik, anahtar] of [['tr', 'ema', 0, 'emaCozucu,emaMeta,emaMetin,emaNormal,emaSes,ortJs,ortWasm', 'tr-tek'],
      ['de', 'piper', 1, 'fonemData,fonemJs,fonemWasm,model,ortJs,ortWasm,yapilandirma', 'de-tek']]) {
      await dilSec(s, dil);
      if (!(await s.ev(`document.getElementById('ghSesAyarlariKutu').open`))) await tikla(s, '#ghSesAyarlariBaslik');
      await kosul(s, `!!document.getElementById('ghSesKalite-piper')`, 3000);
      await tikla(s, '#ghSesKalite-piper');
      await tikla(s, '#ghSesUygula');
      const tamam = await kosul(s, `!!document.getElementById('ghPiperKurulumBaslik') && document.getElementById('ghPiperKurulum').classList.contains('gh-acik') && /!$/.test(document.getElementById('ghPiperKurulumBaslik').textContent)`, 8000);
      const h = await s.ev(`window.__sahtePiper.hazirla.slice(-1)[0] || null`);
      const dd = await s.ev(DURUM);
      ok(tamam && !!h && h.motor === motor && h.konusmaci === konusmaci && h.varlik === varlik && h.anahtar === anahtar, `H: ${dil} kurulumu ${motor}/${konusmaci} (${JSON.stringify(h)})`);
      ok(JSON.parse(dd.kurulu || '{}')[anahtar] && JSON.parse(dd.tercih || '{}').cinsiyet === 'kadin', `H: ${dil} kurulum kaydi ${anahtar}, cinsiyet tercihi korundu`);
      await tikla(s, '#ghPiperKurulumDugmeler button');
      await kosul(s, `!document.getElementById('ghPiperKurulum').classList.contains('gh-acik')`, 2000);
    }
    const yeni = s.sayfaHatalari.filter(h => /piper|ghSes|ghPiper|Piper/i.test(h));
    ok(yeni.length === 0, `ilgili sayfa hatasi yok: ${yeni.join(' | ')}`);
  } finally { clearTimeout(sinir); await s.kapat(); }
  const sure = Math.round((Date.now() - bas) / 1000);
  if (hatalar.length) { console.error(`piper-ses-dom-v10.9.05: ${hatalar.length}/${kontrol} BASARISIZ (${sure} sn)`); hatalar.forEach(h => console.error('  - ' + h)); process.exit(1); }
  console.log(`piper-ses-dom-v10.9.05: ${kontrol}/${kontrol} gecti (${sure} sn; sahte worker + sahte konusma motoru, gercek tiklama).`);
})().catch(e => { console.error('HATA', e && e.stack || e); process.exit(1); });
