'use strict';
// v10.9.08 — ekrandaki durum notu (#conditionSemanticNote) ve gozlem rozeti (#heroObservationNote)
// seslendirmede SECICI okunur: onemli meteorolojik bilgi kisa cumleyle, teknik gerekce ve tekrar okunmaz.
// Gercek Chromium, TEK oturum, ic sinir 120 sn, AGSIZ hava verisi (Open-Meteo fixture); yagis ve yildirim
// gozlemleri sayfadaki gercek alicilarin taklidiyle (RealityPrecip / RealityLightning) gelir, karar
// zinciri (renderCurrent, rozet, durum notu) GERCEK koddur.
//   1 kuruOlcum  : model kuvvetli yagmur, yer olcumu (A, istasyon) kuru -> model/olcum farki okunur, beklenti yok
//   2 yakinCevre : model kuru, yer radari (A) yakin cevrede yagis -> rozet bir kez okunur
//   3 simsek     : model kuru, uydu yakin cevrede simsek -> simsek satiri + guvenlik onerisi
//   4 radarYagis : model kuru, yer radari konumda yagis -> Su An yagis diyor, rozet TEKRAR okunmaz
//   5 maintainer     : v10.9.07 ekrani (Kapali + Kuvvetli yagmur beklentisi) -> beklenti korunur, ek not yok
//   6 kuru       : not yok -> not cumlesi uydurulmaz
//   + 4 dil (1 ve 3), standart ses ve yuksek kaliteli ses (sahte worker) ayni parcalar (3)
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const TZ = 'Europe/Istanbul';
const LON = 27.9767;
const SIMDI = Date.now();
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: 40.3522, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const YAGMUR = (param, ms, gun, t) => Object.assign({}, t, { cloud_cover: 100, cloud_cover_low: 95, cloud_cover_mid: 90, cloud_cover_high: 80,
  precipitation: 6, rain: 6, showers: 0, precipitation_probability: 95, weather_code: 65, relative_humidity_2m: 95 });
const fixture = (lat, yagmur) => ({ lat, lon: LON, simdiMs: SIMDI,
  yanitlar: L.senaryoKur({ tz: TZ, lat, lon: LON, istekMs: SIMDI, senaryoDeger: yagmur ? YAGMUR : undefined }).yanitlar });

// Yagis gozlemi (reality-precip saglayici matrisi: amedas = A yer olcumu, mrms = A yer radari).
const GOZLEM = {
  yok: null,
  kuruIstasyon: { durum: 'DRY', tur: 'ground', kaynak: 'amedas', mmSaat: 0 },
  yakinRadar: { durum: 'NEARBY_WET', tur: 'radar', kaynak: 'mrms', mmSaat: 0, uzamsal: { islakNoktaSayisi: 6, ornekSayisi: 25 } },
  konumRadar: { durum: 'WET', tur: 'radar', kaynak: 'mrms', mmSaat: 3.2 }
};
const SENARYO = [
  { ad: 'kuruOlcum', lat: 40.3601, yagmur: true, gozlem: 'kuruIstasyon', simsek: false },
  { ad: 'yakinCevre', lat: 40.3612, yagmur: false, gozlem: 'yakinRadar', simsek: false },
  { ad: 'simsek', lat: 40.3623, yagmur: false, gozlem: 'yok', simsek: true },
  { ad: 'radarYagis', lat: 40.3634, yagmur: false, gozlem: 'konumRadar', simsek: false },
  { ad: 'maintainer', lat: 40.3645, yagmur: true, gozlem: 'yok', simsek: false },
  { ad: 'kuru', lat: 40.3656, yagmur: false, gozlem: 'yok', simsek: false }
];

let kontrol = 0;
const hatalar = [];
const ok = (k, m) => { kontrol += 1; if (!k) hatalar.push(m); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

// Sahte konusma motoru ve sahte piper worker: v10.9.07 testindekiyle ayni duzenek.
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

const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture(KONUM.lat, false))});
${SAHTE}
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: '2026-09-25-15-gun-v1', gh_duyuru_rusca_v1: '1',
    gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', 'rsw_whatsnew_v10.9.04': '1', 'rsw_whatsnew_v10.9.06': '1', gercek_hava_language: 'tr',
    gh_future_promo_seen: '1', gh_future_used: '1', gh_history_promo_seen: '1', gh_history_used: '1', auto_gps_enabled: 'false',
    gh_future_promo_snooze_until: String(SIMDI + 30 * 86400e3), gh_history_promo_snooze_until: String(SIMDI + 30 * 86400e3) })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

async function kosul(s, ifade, ms) { const son = Date.now() + ms; while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(150); } return false; }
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

// Senaryo kur: fixture + gozlem taklitleri, sonra gercek getWeather; gozlemler yerlesene kadar bekle.
async function senaryoKur(s, x) {
  const fx = fixture(x.lat, x.yagmur);
  const g = GOZLEM[x.gozlem];
  const hata = await s.ev(`(async () => { try {
    sayfaSaglayici(${JSON.stringify(fx)});
    const g = ${JSON.stringify(g)};
    window.RealityPrecip.yagisGercekligiGetir = async () => g
      ? Object.assign({ taze: true, kalite: 100, kapsam: true, modelYedegi: false, damga: new Date(Date.now() - 60000).toISOString() }, g)
      : ({ durum: 'no_source', kapsam: true, taze: false, mmSaat: null, denenen: [] });
    window.RealityLightning.yildirimGozlemiGetir = async () => (${x.simsek}
      ? { gecerli: true, gozlem: true, sinif: 'DUYULABILIR', tepemde: false, duyulabilir: true, gorulebilir: true, enYakinKm: 12, yogunluk: 4,
          kareZamani: new Date(Date.now() - 120000).toISOString(), yasDk: 2, kaynak: 'eumetsat-mtg-li-afa' }
      : { gecerli: true, gozlem: true, sinif: 'YOK', tepemde: false, duyulabilir: false, gorulebilir: false,
          kareZamani: new Date().toISOString(), yasDk: 0, kaynak: 'eumetsat-mtg-li-afa' });
    await getWeather(${x.lat}, ${LON}, ${JSON.stringify(AD)}, { selectionMode: 'manual' });
    return '';
  } catch (e) { return String(e && e.stack || e); } })()`);
  if (hata) throw new Error(`${x.ad}: ${hata}`);
  const durum = x.gozlem === 'yok' ? null : GOZLEM[x.gozlem].durum;
  const hazir = durum === 'WET' || durum === 'NEARBY_WET'
    ? `document.getElementById('heroObservationNote')?.getAttribute('data-durum') === '${durum}'`
    : durum === 'DRY' ? `/Yer gözlemi: yağış yok/.test(document.getElementById('conditionSemanticNote')?.textContent || '')`
    : x.simsek ? `!document.getElementById('lightningNotice')?.classList.contains('hidden')` : 'true';
  ok(await kosul(s, `${hazir} && Math.abs(Number(lastWeatherRenderSnapshot?.cache?.lat) - ${x.lat}) < 1e-6`, 15000), `${x.ad}: gozlem ekrana yerlesti`);
  await bekle(900);
}

const DURUM = `(() => { const g = id => { const e = document.getElementById(id); return e && !e.classList.contains('hidden') ? e.textContent.trim() : ''; };
  const r = document.getElementById('heroObservationNote');
  return { ekran: document.getElementById('conditionText').textContent.trim(), not: g('conditionSemanticNote'), rozet: g('heroObservationNote'),
    rozetDurum: r && r.getAttribute('data-durum'), rozetTur: r && r.getAttribute('data-tur'), simsek: g('lightningNotice'),
    suan: window.ghSesliOkuma.parcalar().filter(p => p.bolum === 'suan').map(p => p.metin),
    diger: window.ghSesliOkuma.parcalar().filter(p => p.bolum !== 'suan').map(p => p.metin) }; })()`;
const cevir = (s, tr, dil) => s.ev(`String(translateUiText(${JSON.stringify(tr)}, ${JSON.stringify(dil)}))`);
const kez = (dizi, parca) => dizi.filter(x => x.includes(parca)).length;
const TR_HARF = /[çğışÇĞİŞ]/;
const TEKNIK = /mm\/sa|mm\/h|dBZ|Core 3|kalibrasyon|Q\d|Uydu yağış tahmini|ECCC|MRMS|AMeDAS|model kodu|saatlik ortalama/i;

(async () => {
  const bas = Date.now();
  const s = await surucuBaslat({ hedef: process.env.GH_HEDEF || 'yerel', dil: 'tr', oncedenEnjekte: hazirlik });
  const sinir = setTimeout(() => { console.error('IC SINIR 120 sn'); s.kapat().finally(() => process.exit(2)); }, 120000);
  const rapor = {};
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    ok(await kosul(s, `!!window.ghSesliOkuma && typeof getWeather === 'function' && !!window.RealityPrecip && !!window.RealityLightning
      && (document.getElementById('conditionText')?.textContent || '').length > 6`, 25000), 'sayfa ve sesli okuma hazir');
    rapor.surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);

    for (const x of SENARYO) {
      await senaryoKur(s, x);
      const d = await s.ev(DURUM);
      rapor[x.ad] = d;
      const su = d.suan;
      const metin = su.join(' ');
      const hi = su.findIndex(c => /^Hissedilen/.test(c));
      ok(!TEKNIK.test(metin), `${x.ad}: teknik ayrinti (kaynak adi, mm/sa, kalite, model kodu) okunmaz (${metin})`);
      ok(new Set(su).size === su.length, `${x.ad}: ayni cumle iki kez okunmaz`);
      if (x.ad === 'kuruOlcum') {
        ok(/Yer gözlemi: yağış yok/.test(d.not) && /Model tahmini:/.test(d.not), `1: on kosul: ekranda model/olcum farki notu var (${d.not})`);
        ok(!/yağmur|yağış|sağanak/i.test(d.ekran.replace(/^[^:]*:/, '')), `1: on kosul: Su An yagis demiyor (${d.ekran})`);
        const c = su.find(t => t.startsWith('Model tahmini bu saat için'));
        ok(!!c && /kuvvetli yağmur gösteriyor, ancak şu an konumda yağış ölçülmüyor\.$/.test(c), `1: model/olcum farki okunur (${c || metin})`);
        ok(!/bekleniyor/.test(metin), '1: dogrudan kuru olcumde beklenti cumlesi yok (ekranda ipucu yok)');
        ok(hi > su.indexOf(c), '1: aciklama hissedilenden once');
      } else if (x.ad === 'yakinCevre') {
        ok(d.rozetDurum === 'NEARBY_WET' && d.rozetTur === 'radar' && /Yakın çevrede yağış alanı var; konumda ölçülmedi/.test(d.rozet), `2: on kosul: rozet yakin cevre (${d.rozet})`);
        ok(kez(su, 'Yakın çevrede yağış alanı var') === 1, `2: yakin cevre yagisi tam bir kez okunur (${metin})`);
        ok(!/Radar|radar/.test(metin) && !/\(6\/25\)/.test(metin), '2: kaynak adi ve nokta orani okunmaz');
      } else if (x.ad === 'simsek') {
        ok(/Şimşek gözlendi/.test(d.simsek), `3: on kosul: simsek satiri (${d.simsek})`);
        ok(/Gök gürültüsü duyuyorsanız kapalı bir yapıya geçin/.test(d.not), `3: on kosul: notta guvenlik onerisi (${d.not})`);
        // v10.9.09: Su An zaten yakin cevrede simsek gozlendi diyor; satirin basligi tekrar okunmaz, ek bilgi okunur.
        const si = su.findIndex(t => /^Gök gürültüsü duyulabilir/.test(t)), oi = su.indexOf('Gök gürültüsü duyuyorsanız kapalı bir yapıya geçin.');
        ok(si > 0 && oi === si + 1 && hi > oi, `3: sira simsek ek bilgisi -> guvenlik onerisi -> hissedilen (${si},${oi},${hi})`);
        ok((metin.match(/şimşek gözlendi/gi) || []).length === 1, `3: simsek gozlendi bilgisi bir kez (${metin})`);
        ok(!/Uydu yakın çevrede şimşek ölçtü/.test(metin), '3: notun kaynak cumlesi (uydu olctu) okunmaz, yalniz oneri');
      } else if (x.ad === 'radarYagis') {
        ok(d.rozetDurum === 'WET' && /Radar/.test(d.rozet), `4: on kosul: rozet konumda radar yagisi (${d.rozet})`);
        ok(/yağış|yağmur|sağanak/i.test(d.ekran), `4: on kosul: Su An yagis diyor (${d.ekran})`);
        ok(!!d.not && !!d.rozet, `4: iki not ayni anda gorunur (durum notu: ${d.not} | rozet: ${d.rozet})`);
        ok(!/Radar konumda yağış ölçüyor/.test(metin), '4: Su An zaten yagis diyorken rozet tekrar okunmaz');
        ok(!/Yer radarı|bildiriyor|yakalamış/.test(metin), '4: durum notunun teknik gerekcesi (kaynak, olcum, Core 3) okunmaz');
      } else if (x.ad === 'maintainer') {
        ok(/beklentisi · /.test(d.ekran), `5: on kosul: ekranda beklenti ipucu (${d.ekran})`);
        ok(kez(su, 'bekleniyor') === 1 && su.includes('Kuvvetli yağmur bekleniyor.'), `5: v10.9.07 beklenti cumlesi korunur, bir kez (${metin})`);
        ok(!/Model tahmini bu saat|Modeller bu saat|Yakın vadede yağış/.test(metin), '5: beklenti varken ayni bilgi nottan tekrar okunmaz');
      } else if (x.ad === 'kuru') {
        ok(!d.rozet, '6: on kosul: rozet yok');
        ok(!/bekleni|ölçülmüyor|Yakın çevrede|Gök gürültü|Radar|Yer ölçümü/.test(metin), `6: not yokken not cumlesi uydurulmaz (${metin})`);
      }
    }

    // Dort dil: 1 (model/olcum farki) ve 3 (simsek onerisi); cumle sozlukten, Turkce sizmaz.
    for (const ad of ['kuruOlcum', 'simsek']) {
      await senaryoKur(s, SENARYO.find(x => x.ad === ad));
      for (const dil of ['en', 'de', 'ru']) {
        await dilSec(s, dil);
        const d = await s.ev(DURUM);
        rapor[`${ad}_${dil}`] = d;
        const metin = d.suan.join(' ');
        ok(!TR_HARF.test(metin.replace('Bandırma', '').replace('Balıkesir', '')), `${ad} ${dil}: Turkce sizinti yok (${metin})`);
        if (ad === 'kuruOlcum') {
          const kalip = (await cevir(s, 'Model tahmini bu saat için {0} gösteriyor, ancak şu an konumda yağış ölçülmüyor.', dil)).split('{0}');
          const c = d.suan.find(t => t.startsWith(kalip[0]));
          ok(kalip.length === 2 && !!c && c.endsWith(kalip[1].trim()), `${ad} ${dil}: model/olcum farki okunur (${c || metin})`);
          ok(!!c && c.length > kalip[0].length + kalip[1].length + 2, `${ad} ${dil}: model kosulu cumlede (${c})`);
        } else {
          const oneri = await cevir(s, 'Gök gürültüsü duyuyorsanız kapalı bir yapıya geçin.', dil);
          ok(oneri !== 'Gök gürültüsü duyuyorsanız kapalı bir yapıya geçin.' && d.suan.includes(oneri), `${ad} ${dil}: guvenlik onerisi okunur (${oneri})`);
          ok({ en: /thunder/i, de: /Donner/, ru: /гром/ }[dil].test(oneri), `${ad} ${dil}: anlam (gok gurultusu) korunur`);
        }
      }
      await dilSec(s, 'tr');
    }

    // Iki ses motoru ayni metni alir (simsek senaryosu, TR).
    await senaryoKur(s, SENARYO.find(x => x.ad === 'simsek'));
    const parcalar = await s.ev(`window.ghSesliOkuma.parcalar().map(p => p.metin)`);
    ok(parcalar.includes('Gök gürültüsü duyuyorsanız kapalı bir yapıya geçin.'), 'motor: parcalarda guvenlik onerisi var');
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos' && window.__sahteMotor.konusulan.length > 4`, 20000), 'standart ses okumayi bitirdi');
    const konusulan = await s.ev(`window.__sahteMotor.konusulan.slice()`);
    ok(JSON.stringify(konusulan) === JSON.stringify(parcalar), `standart ses parcalari birebir konustu (${konusulan.length}/${parcalar.length})`);
    await s.ev(`window.ghPiperSes.kurulumBaslat('tr-tek')`);
    ok(await kosul(s, `!window.ghPiperSes.kurulumSuruyor() && JSON.parse(localStorage.getItem('rsw_ses_tercihi_v1') || '{}').kalite === 'piper'`, 10000), 'TR yuksek kaliteli ses (sahte) kuruldu');
    await tikla(s, '#ghPiperKurulumDugmeler button');
    await kosul(s, `!document.getElementById('ghPiperKurulum')?.classList.contains('gh-acik')`, 3000);
    await bekle(300);
    await tikla(s, '#ghSesliOkuDugmesi');
    ok(await kosul(s, `window.ghSesliOkuma.durum().durum === 'bos' && window.__sahtePiper.sentez.length >= ${parcalar.length}`, 25000), 'yuksek kaliteli ses okumayi bitirdi');
    const sentez = await s.ev(`window.__sahtePiper.sentez.slice()`);
    ok(JSON.stringify(sentez) === JSON.stringify(parcalar), `yuksek kaliteli ses AYNI parcalari aldi (${sentez.length}/${parcalar.length})`);
    ok(await s.ev(`localStorage.getItem('rsw_whatsnew_v10.9.06') === '1' && !document.getElementById('ghSurumYenilikKarti')?.classList.contains('gh-acik')`),
      'yenilik paneli: gorulmus kullanicida acilmadi (anahtar rsw_whatsnew_v10.9.06)');
  } finally { clearTimeout(sinir); await s.kapat(); }
  const sure = Math.round((Date.now() - bas) / 1000);
  const ozet = {};
  for (const [k, v] of Object.entries(rapor)) ozet[k] = typeof v === 'object' ? { ekran: v.ekran, not: v.not, rozet: v.rozet, suan: v.suan } : v;
  if (process.env.GH_RAPOR) fs.writeFileSync(path.resolve(process.env.GH_RAPOR), JSON.stringify(ozet, null, 1));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(ozet).map(([k, v]) => [k, v && v.suan ? v.suan : v])), null, 1));
  if (hatalar.length) { console.error(`sesli-notlar-dom-v10.9.08: ${hatalar.length}/${kontrol} BASARISIZ (${sure} sn)`); hatalar.forEach(h => console.error('  - ' + h)); process.exit(1); }
  console.log(`sesli-notlar-dom-v10.9.08: ${kontrol}/${kontrol} gecti (${sure} sn; gercek renderCurrent + rozet + durum notu, 6 senaryo, 4 dil, iki ses motoru).`);
})().catch(e => { console.error('HATA', e && e.stack || e); process.exit(1); });
