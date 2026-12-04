'use strict';
// v10.9.07 hotfix — ekrandaki Su An tahmin ipucu (Kuvvetli Yagmur beklentisi) seslendirmede ATLANMAZ.
// Gercek Chromium, TEK oturum, KISA (ic sinir 90 sn), AGSIZ: Open-Meteo yanitlari fixture.
// Fixture maintainer ekranini yeniden uretir: su an kuru (current blogu 0 mm), bulut %100, model saatlik
// kuvvetli yagmur + %95 olasilik -> ekranda "Su An: Kuvvetli Yagmur beklentisi · Kapali / Cok Bulutlu".
//   A) Ekrandaki ipucu ile okunan beklenti cumlesi ayni karardan gelir (TR/EN/DE/RU); su an yagiyor denmez.
//   B) Standart ses (sahte speechSynthesis) parcalari birebir konusur, beklenti dahil.
//   C) Yuksek kaliteli ses (sahte worker, gercek ghPiperSes akisi) AYNI parcalari alir.
//   D) Kuru fixture: ipucu yok -> beklenti cumlesi yok (uydurulmaz).
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3522, LON = 27.9767, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const YAGMUR = (param, ms, gun, t) => Object.assign({}, t, { cloud_cover: 100, cloud_cover_low: 95, cloud_cover_mid: 90, cloud_cover_high: 80,
  precipitation: 6, rain: 6, showers: 0, precipitation_probability: 95, weather_code: 65, relative_humidity_2m: 95 });
const fixtureYagmur = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI, senaryoDeger: YAGMUR }).yanitlar };
const fixtureKuru = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };

let kontrol = 0;
const hatalar = [];
const ok = (k, m) => { kontrol += 1; if (!k) hatalar.push(m); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const SAHTE = `(() => {
  const m = { speaking: false, pending: false, paused: false, kuyruk: [], konusulan: [], sesler: [
      { name: 'Yerel Türkçe', lang: 'tr-TR', localService: true, default: true }, { name: 'English', lang: 'en-GB', localService: true },
      { name: 'Deutsch', lang: 'de-DE', localService: true }, { name: 'Русский', lang: 'ru-RU', localService: true } ],
    getVoices() { return this.sesler.slice(); }, addEventListener() {}, removeEventListener() {}, resume() {},
    speak(u) { this.kuyruk.push(u); this.speaking = true; if (this.kuyruk.length === 1) this._oynat(); },
    cancel() { const e = this.kuyruk.splice(0); this.speaking = false; e.forEach(u => u.onerror && u.onerror({ error: 'interrupted' })); },
    _oynat() { const u = this.kuyruk[0]; if (!u) { this.speaking = false; return; }
      setTimeout(() => { if (this.kuyruk[0] !== u) return; u.onstart && u.onstart({});
        setTimeout(() => { if (this.kuyruk[0] !== u) return; this.kuyruk.shift(); this.konusulan.push(u.text); u.onend && u.onend({}); this._oynat(); }, 20); }, 5); } };
  Object.defineProperty(window, 'speechSynthesis', { value: m, configurable: true });
  window.__sahteMotor = m;
  const Gercek = window.Worker;
  const piper = window.__sahtePiper = { sentez: [] };
  window.Worker = function (url, s) {
    if (!String(url).includes('piper-tts-worker')) return new Gercek(url, s);
    const w = { onmessage: null, onerror: null, kapali: false };
    const gonder = v => { if (!w.kapali && w.onmessage) setTimeout(() => w.onmessage({ data: v }), 20); };
    w.terminate = () => { w.kapali = true; };
    w.postMessage = async m => {
      if (m.tip === 'hazirla') {
        const c = await caches.open(m.onbellekAdi);
        for (const v of Object.values(m.varliklar)) await c.put(v.url, new Response('x', { headers: { 'content-length': String(v.boyut), 'x-rsw-sha256': v.sha256 } }));
        gonder({ tip: 'hazir', id: m.id, ornekleme: 48000, sureMs: 5, indirilen: 0 });
      } else if (m.tip === 'sentezle') {
        piper.sentez.push(m.metin);
        const pcm = new Float32Array(4800); for (let k = 0; k < pcm.length; k++) pcm[k] = 0.1 * Math.sin(k / 6);
        gonder({ tip: 'ses', id: m.id, pcm, ornekleme: 48000, sureMs: 5 });
      }
    };
    return w;
  };
})();`;
const hazirlik = fixture => `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
${SAHTE}
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1', gh_duyuru_rusca_v1: '1',
    gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', 'rsw_whatsnew_v10.9.04': '1', 'rsw_whatsnew_v10.9.06': '1', gercek_hava_language: 'tr',
    gh_future_promo_seen: '1', gh_future_used: '1', gh_history_promo_seen: '1', gh_history_used: '1',
    gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(120); } return false; }
// Gercek kullanici dokunusu (CDP Input): ses baglami yalniz gercek etkinlikle acilir (JS click yetmez).
async function tikla(s, secici) {
  const r = await s.ev(`(() => { const e = document.querySelector(${JSON.stringify(secici)}); if (!e) return null; e.scrollIntoView({ block: 'center' });
    const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  if (!r) return false;
  await bekle(80);
  for (const type of ['mousePressed', 'mouseReleased']) await s.cdp('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return true;
}
async function dilSec(s, dil) {
  await s.ev(`(() => { const x = document.getElementById('languageSelect'); x.value = '${dil}'; x.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await kosul(s, `document.documentElement.lang === '${dil}'`, 8000);
  await bekle(700);
}
const DURUM = `(() => ({ ekran: document.getElementById('conditionText').textContent.trim(),
  suan: window.ghSesliOkuma.parcalar().filter(p => p.bolum === 'suan').map(p => p.metin),
  diger: window.ghSesliOkuma.parcalar().filter(p => p.bolum !== 'suan').map(p => p.metin) }))()`;
// Ekrandaki ipucu = "Su An:" etiketinden sonra " · " den onceki kisim (yalniz ipucu varsa).
const ipucu = (ekran) => { const g = ekran.replace(/^[^:]*:\s*/, ''); return g.includes(' · ') ? g.split(' · ')[0].trim() : null; };

(async () => {
  const bas = Date.now();
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik(fixtureYagmur) });
  const sinir = setTimeout(() => { console.error('IC SINIR 90 sn'); s.kapat().finally(() => process.exit(2)); }, 90000);
  const rapor = {};
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await kosul(s, `!!window.ghSesliOkuma && /beklentisi|Yağış geçişleri/.test(document.getElementById('conditionText')?.textContent || '')`, 20000);
    // A TR
    let d = await s.ev(DURUM);
    rapor.tr = d;
    const ip = ipucu(d.ekran);
    ok(!!ip && / beklentisi$/.test(ip), `A: fixture ekranda beklenti ipucu uretti (${d.ekran})`);
    const olay = ip ? ip.replace(/ beklentisi$/, '') : '';
    const beklenen = olay ? `${olay.charAt(0)}${olay.slice(1).toLocaleLowerCase('tr-TR')} bekleniyor.` : '';
    ok(!!olay && d.suan.includes(beklenen), `A: TR beklenti okunur: "${beklenen}" (${d.suan.join(' | ')})`);
    ok(d.suan.filter(x => /bekleniyor/.test(x)).length === 1, 'A: TR beklenti bir kez');
    const ki = d.suan.findIndex(x => /^Şu an/.test(x)), bi = d.suan.indexOf(beklenen), hi = d.suan.findIndex(x => /^Hissedilen/.test(x));
    ok(ki >= 0 && bi === ki + 1 && hi === bi + 1, `A: sira kosul -> beklenti -> hissedilen (${ki},${bi},${hi})`);
    ok(!/yağıyor|beklentisi/.test(d.suan.join(' ')) && !/yağmur|Yağmur/.test(d.suan[ki] || ''), `A: su an cumlesi yagmur demez, beklenen yagis su an gibi okunmaz (${d.suan[ki]})`);
    for (const dil of ['en', 'de', 'ru']) {
      await dilSec(s, dil);
      d = await s.ev(DURUM);
      rapor[dil] = d;
      const i2 = ipucu(d.ekran);
      ok(!!i2 && d.suan.includes(`${i2}.`), `A: ${dil} ekrandaki ipucu cumle olarak okunur: "${i2}." (${d.suan.join(' | ')})`);
      ok(!/bekleniyor|beklentisi/.test(d.suan.join(' ')), `A: ${dil} Turkce beklenti kalibi yok`);
      ok(d.suan.filter(x => x === `${i2}.`).length === 1, `A: ${dil} beklenti bir kez`);
    }
    await dilSec(s, 'tr');
    // B standart ses
    const parcalar = await s.ev(`window.ghSesliOkuma.parcalar().map(p => p.metin)`);
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos' && window.__sahteMotor.konusulan.length > 4`, 15000), 'B: standart ses okumayi bitirdi');
    const konusulan = await s.ev(`window.__sahteMotor.konusulan.slice()`);
    ok(JSON.stringify(konusulan) === JSON.stringify(parcalar), `B: standart ses parcalari birebir konustu (${konusulan.length}/${parcalar.length})`);
    ok(konusulan.includes(beklenen), 'B: standart ses beklenti cumlesini konustu');
    // C yuksek kaliteli ses: gercek ghPiperSes kurulum + okuma akisi, sahte worker
    await s.ev(`window.ghPiperSes.kurulumBaslat('tr-tek')`);
    ok(await kosul(s, `!window.ghPiperSes.kurulumSuruyor() && JSON.parse(localStorage.getItem('rsw_ses_tercihi_v1') || '{}').kalite === 'piper'`, 10000), 'C: TR yuksek kaliteli ses (sahte) kuruldu');
    await tikla(s, '#ghPiperKurulumDugmeler button');
    await kosul(s, `!document.getElementById('ghPiperKurulum')?.classList.contains('gh-acik')`, 3000);
    await bekle(300);
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos' && window.__sahtePiper.sentez.length >= ${parcalar.length}`, 20000), 'C: yuksek kaliteli ses okumayi bitirdi');
    const sentez = await s.ev(`window.__sahtePiper.sentez.slice()`);
    ok(JSON.stringify(sentez) === JSON.stringify(parcalar), `C: yuksek kaliteli ses AYNI parcalari aldi (${sentez.length}/${parcalar.length})`);
    ok(sentez.includes(beklenen), 'C: yuksek kaliteli ses beklenti cumlesini aldi');
    rapor.yerlesik = { parcalar };
  } finally { clearTimeout(sinir); await s.kapat(); }
  // D kuru fixture: ipucu yok -> beklenti cumlesi yok
  const k = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik(fixtureKuru) });
  const sinir2 = setTimeout(() => { console.error('IC SINIR 60 sn'); k.kapat().finally(() => process.exit(2)); }, 60000);
  try {
    await kosul(k, `!!window.ghSesliOkuma && (document.getElementById('conditionText')?.textContent || '').length > 6 && window.ghSesliOkuma.parcalar().length > 3`, 20000);
    const d = await k.ev(DURUM);
    rapor.kuru = d;
    ok(!ipucu(d.ekran) && !/bekleniyor|olabilir/.test(d.suan.join(' ')), `D: kuru havada ekranda ipucu yok, okumada beklenti yok (${d.ekran} | ${d.suan.join(' | ')})`);
  } finally { clearTimeout(sinir2); await k.kapat(); }
  const sure = Math.round((Date.now() - bas) / 1000);
  console.log(JSON.stringify({ tr: rapor.tr && rapor.tr.ekran, trSuan: rapor.tr && rapor.tr.suan, en: rapor.en && rapor.en.suan, de: rapor.de && rapor.de.suan, ru: rapor.ru && rapor.ru.suan, kuru: rapor.kuru && rapor.kuru.suan }, null, 1));
  if (hatalar.length) { console.error(`sesli-beklenti-dom-v10.9.07: ${hatalar.length}/${kontrol} BASARISIZ (${sure} sn)`); hatalar.forEach(h => console.error('  - ' + h)); process.exit(1); }
  console.log(`sesli-beklenti-dom-v10.9.07: ${kontrol}/${kontrol} gecti (${sure} sn; gercek renderCurrent + fixture, sahte motor + sahte worker).`);
})().catch(e => { console.error('HATA', e && e.stack || e); process.exit(1); });
