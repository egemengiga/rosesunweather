'use strict';
// v10.9.15 "Uygulama olarak yukle" karti — gercek Chromium, TEK oturum, KISA (ic sinir 150 sn).
// Saglayici yanitlari fixture (Open-Meteo kotasi harcanmaz). UA ve uygulama kipi sayfa betiklerinden ONCE
// enjekte edilir (gh_test_ua / gh_test_standalone); gercek beforeinstallprompt kesilir, yerine denetimli sahte olay.
//   A) Eski kullanici (ses + Cikolata duyurusu bekliyor), Android: acilista YALNIZ bu kart; 320/390 px koyu/acik
//      ekrana sigar, tasma yok; Nasil yuklenir -> adimlar; EN dilinde adimlar EN; x kapatir, sayac 1
//   B) Ayni profil yeniden acilis: kart yok, sira ses duyurusunda (zincir bozulmadi)
//   C) Taze profil, iPhone: once rehber; kart rehber acikken cikmaz, rehber kapaninca cikar; iOS adimlari;
//      rehberde "Uygulamayi yukle" satiri gorunur
//   D) iPhone ana ekran uygulamasi (navigator.standalone): kart yok, kilavuz satiri gizli, ses duyurusu gelir
//   E) Masaustu Chromium + sahte olay: tek tik Yukle -> tarayici penceresi (sahte) -> kabul -> kurulu
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3522, LON = 27.9767, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const DAMGA = '2026-09-25-15-gun-v1';
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual', manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI, yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; SM-A556B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
};
const ESKI = { last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: DAMGA, gh_duyuru_rusca_v1: '1', gh_duyuru_acik_tema_v2: '1',
  gh_duyuru_sosyal_takip_v1: '1', gercek_hava_language: 'tr' };

let kontrol = 0;
const hatalar = [];
const ok = (k, m) => { kontrol += 1; if (!k) hatalar.push(m); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
(() => {
  let ua = null, ayakta = false, dokunma = null;
  try { ua = localStorage.getItem('gh_test_ua'); ayakta = localStorage.getItem('gh_test_standalone') === '1'; dokunma = localStorage.getItem('gh_test_dokunma'); } catch (e) {}
  if (ua) Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua, configurable: true });
  if (dokunma !== null) Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => Number(dokunma), configurable: true });
  if (ayakta) Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
  window.__sahtePrompt = 0;
  window.addEventListener('beforeinstallprompt', e => { if (!e.__sahte) e.stopImmediatePropagation(); }, true);
  window.__sahteOlay = sonuc => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.__sahte = true;
    e.prompt = async () => { window.__sahtePrompt += 1; }; e.userChoice = Promise.resolve({ outcome: sonuc }); window.dispatchEvent(e); };
})();`;

let acik = null;
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { (acik ? acik.kapat() : Promise.resolve()).finally(() => process.exit(130)); });
async function bekleKosul(s, ifade, ms, adim = 150) {
  const son = Date.now() + ms;
  while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(adim); }
  return false;
}
const KART_ACIK = `document.getElementById('ghPwaYukleKarti').classList.contains('gh-gorunur')`;
const SES_ACIK = `document.getElementById('ghSurumYenilikKarti').classList.contains('gh-gorunur')`;
const CIK_ACIK = `document.getElementById('ghCikolataDuyuruKarti').classList.contains('gh-gorunur')`;
const KART = `(() => { const k = document.getElementById('ghPwaYukleKarti'); const r = k.getBoundingClientRect();
  const liste = document.getElementById('ghPwaYukleAdimlar');
  return { acik: k.classList.contains('gh-gorunur'), baslik: document.getElementById('ghPwaYukleBaslik').innerText.trim(),
    metin: document.getElementById('ghPwaYukleMetin').innerText.trim(), birincil: document.getElementById('ghPwaYukleBirincil').innerText.trim(),
    birincilGorunur: !document.getElementById('ghPwaYukleBirincil').hidden, sonra: document.getElementById('ghPwaYukleSonra').innerText.trim(),
    adimlar: [...liste.children].map(li => li.innerText.trim()), adimlarGorunur: !liste.hidden && getComputedStyle(liste).display !== 'none',
    kapatEtiket: document.getElementById('ghPwaYukleKapat').getAttribute('aria-label'),
    l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    ks: k.scrollWidth, kc: k.clientWidth, renk: getComputedStyle(k).color, zemin: getComputedStyle(k).backgroundColor,
    ret: localStorage.getItem('gh_pwa_yukle_ret_sayisi'), kurulu: localStorage.getItem('gh_pwa_kurulu'),
    ustCubuk: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gh-top-offset')) || 0,
    simge: !!(k.querySelector('.gh-pwa-simge') && k.querySelector('.gh-pwa-simge').complete && k.querySelector('.gh-pwa-simge').naturalWidth > 0),
    simgeG: Math.round(k.querySelector('.gh-pwa-simge') ? k.querySelector('.gh-pwa-simge').getBoundingClientRect().width : 0) }; })()`;
const dil = async (s, d) => {
  await s.ev(`(() => { const x = document.getElementById('languageSelect'); x.value = '${d}'; x.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  return bekleKosul(s, `document.documentElement.lang === '${d}'`, 8000);
};
// Depoyu tamamen kur ve sayfayi yeniden yukle; uygulama ve hava verisi hazir olana kadar bekle.
async function yenidenAc(s, depo) {
  await s.ev(`(() => { localStorage.clear(); const t = ${JSON.stringify(depo)}; for (const k of Object.keys(t)) localStorage.setItem(k, t[k]); return true; })()`);
  // Eski belge isaretlenir: hazirlik denetimi yeni belge gelmeden "hazir" demesin (yeniden yukleme yarisi).
  const eski = await s.ev(`(() => { window.__gh_eski_belge = true; return performance.timeOrigin; })()`);
  await s.cdp('Page.reload', {});
  const hazir = await bekleKosul(s, `(() => { try { return !window.__gh_eski_belge && performance.timeOrigin !== ${eski}
    && document.readyState === 'complete' && typeof getWeather === 'function' && typeof window.ghPwaYukleKur === 'function'; } catch (e) { return false; } })()`, 25000);
  // Surum yenilemesi (SW controllerchange) bir kez daha yukleyebilir: kisa sure ayni belgede kaldigini dogrula.
  await bekle(1500);
  return hazir && await s.ev(`!window.__gh_eski_belge && document.readyState === 'complete'`);
}
const VERI = `(() => { try { return !!lastWeatherRenderSnapshot; } catch (e) { return false; } })()`;

async function main() {
  const hedef = process.env.GH_HEDEF || 'yerel';
  const sinir = setTimeout(() => { console.error('ic zaman siniri (150 sn) doldu'); (acik ? acik.kapat() : Promise.resolve()).finally(() => process.exit(2)); }, 150000);
  const s = await surucuBaslat({ hedef, dil: 'tr', oncedenEnjekte: hazirlik });
  acik = s;
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    ok(/^v10\.9\.(1[5-9]|[2-9]\d)/.test(surum), `surum >= v10.9.15 (${surum})`);

    // A — eski kullanici, Android, ses + Cikolata bekliyor
    ok(await yenidenAc(s, { ...ESKI, gh_test_ua: UA.android, gh_test_dokunma: '5' }), 'A: sayfa hazir');
    ok(await bekleKosul(s, VERI, 15000), 'A: hava verisi cizildi');
    ok(await bekleKosul(s, KART_ACIK, 9000), 'A: eski kullaniciya kart acildi');
    await bekle(3500);
    ok(!(await s.ev(SES_ACIK)) && !(await s.ev(CIK_ACIK)), 'A: ayni acilista ses / Cikolata duyurusu CIKMAZ (tek duyuru)');
    let k = await s.ev(KART);
    ok(k.baslik.endsWith("RoseSun Weather'ı uygulama olarak yükleyin") && k.birincil === 'Nasıl yüklenir?' && k.sonra === 'Daha sonra', `A: TR baslik ve dugmeler (${k.baslik} / ${k.birincil} / ${k.sonra})`);
    ok(k.metin.startsWith('Ana ekranınızdan tek dokunuşla açılır') && !k.adimlarGorunur, 'A: telefon metni, adimlar kapali');
    for (const [w, h] of [[320, 640], [390, 844]]) {
      for (const sema of ['dark', 'light']) {
        await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
        await s.ev(`document.documentElement.setAttribute('data-scheme', '${sema}')`);
        await bekle(200);
        k = await s.ev(KART);
        ok(k.acik && k.l >= 0 && k.r <= k.vw + 0.5 && k.t >= 0 && k.b <= k.vh + 0.5, `A: ${w}px ${sema} kart ekrana sigar (${k.l},${k.r},${k.t},${k.b})`);
        ok(k.t >= 4 && k.t <= k.ustCubuk + 16 && k.b < k.vh / 2 + 120, `A: ${w}px ${sema} kart USTTE bildirim seridi (ust ${k.t}, cubuk ${k.ustCubuk}, alt ${k.b})`);
        ok(k.simge && k.simgeG === 40, `A: ${w}px ${sema} uygulama simgesi yuklendi (${k.simgeG} px)`);
        ok(k.sw <= k.vw + 0.5 && k.ks <= k.kc + 1, `A: ${w}px ${sema} yatay tasma yok`);
        ok(k.renk !== k.zemin, `A: ${w}px ${sema} yazi zeminden ayrisir`);
      }
    }
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'dark')`);
    await s.ev(`document.getElementById('ghPwaYukleBirincil').click()`);
    await bekle(200);
    k = await s.ev(KART);
    ok(k.adimlarGorunur && !k.birincilGorunur && k.sonra === 'Kapat' && k.adimlar.length === 3 && k.adimlar[1].includes('Uygulamayı yükle'), `A: Nasil yuklenir -> Android adimlari (${k.adimlar.join(' | ')})`);
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
    await bekle(200);
    k = await s.ev(KART);
    ok(k.t >= 0 && k.b <= k.vh + 0.5 && k.ks <= k.kc + 1, 'A: 320 px adimlar acikken de ekrana sigar');
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    ok(await dil(s, 'en'), 'A: EN dili');
    await bekle(300);
    k = await s.ev(KART);
    ok(k.baslik.endsWith('Install RoseSun Weather as an app') && k.sonra === 'Close' && k.adimlar[1].includes('Install app') && k.kapatEtiket === 'Close', `A: EN kart + adimlar + x etiketi (${k.baslik} / ${k.adimlar[1]} / ${k.kapatEtiket})`);
    ok(await dil(s, 'tr'), 'A: TR geri');
    await bekle(300);
    k = await s.ev(KART);
    ok(k.adimlar[0].startsWith('Tarayıcının menüsünü açın') && k.sonra === 'Kapat', 'A: TR ye geri cevrildi');
    await s.ev(`document.getElementById('ghPwaYukleKapat').click()`);
    await bekle(200);
    k = await s.ev(KART);
    ok(!k.acik && k.ret === '1', `A: x kapatir, sayac 1 (${k.ret})`);

    // B — ayni profil yeniden acilis: kart yok, ses duyurusu gelir
    const depoA = await s.ev(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(x => [x, localStorage.getItem(x)])))`);
    ok(await yenidenAc(s, JSON.parse(depoA)), 'B: sayfa hazir');
    ok(await bekleKosul(s, SES_ACIK, 12000), 'B: ertesi acilista sira ses duyurusunda');
    ok(!(await s.ev(KART_ACIK)), 'B: yukle karti 7 gun cikmaz');

    // C — taze profil, iPhone: rehber -> kart
    ok(await yenidenAc(s, { last_selected_location: JSON.stringify(KONUM), gercek_hava_language: 'tr', gh_test_ua: UA.iphone, gh_test_dokunma: '5' }), 'C: sayfa hazir');
    ok(await bekleKosul(s, `document.getElementById('ghHelpOverlay').classList.contains('gh-acik')`, 8000), 'C: once rehber acilir');
    ok(await s.ev(`document.getElementById('ghPwaYardimSatiri').classList.contains('gh-pwa-goster') && document.getElementById('ghPwaYardimSatiri').offsetHeight > 0`), 'C: rehberde Uygulamayi yukle satiri gorunur');
    await bekle(5000);
    ok(!(await s.ev(KART_ACIK)), 'C: rehber acikken kart cikmaz');
    await s.ev(`document.getElementById('ghHelpOk').click()`);
    ok(await bekleKosul(s, KART_ACIK, 9000), 'C: rehber kapaninca kart cikar');
    await bekle(3500);
    ok(!(await s.ev(SES_ACIK)), 'C: ayni ziyarette ikinci duyuru yok');
    await s.ev(`document.getElementById('ghPwaYukleBirincil').click()`);
    await bekle(200);
    k = await s.ev(KART);
    ok(k.adimlar.length === 4 && k.adimlar[0].includes('Paylaş') && k.adimlar[1].includes('Ana Ekrana Ekle') && k.adimlar[2].includes('Ekle'), `C: iOS adimlari (${k.adimlar.join(' | ')})`);

    // D — iPhone ana ekran uygulamasi: kart yok, zincir aynen
    ok(await yenidenAc(s, { ...ESKI, gh_test_ua: UA.iphone, gh_test_dokunma: '5', gh_test_standalone: '1' }), 'D: sayfa hazir');
    ok(await bekleKosul(s, SES_ACIK, 12000), 'D: uygulama icinde sira ses duyurusunda (degismedi)');
    ok(!(await s.ev(KART_ACIK)), 'D: uygulama icinde yukle karti yok');
    ok(await s.ev(`localStorage.getItem('gh_pwa_kurulu') === '1' && !document.getElementById('ghPwaYardimSatiri').classList.contains('gh-pwa-goster')`), 'D: kurulu isareti + kilavuz satiri gizli');

    // E — masaustu Chromium + sahte olay: tek tik
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    // Ses / Cikolata gorulmus, Gecmis / Gelecek kullanilmis: masaustunde acilisi baska duyuru almaz.
    ok(await yenidenAc(s, { ...ESKI, 'rsw_whatsnew_v10.9.06': '1', 'rsw_whatsnew_v10.9.13_cikolata': '1', gh_history_used: '1', gh_future_used: '1' }), 'E: sayfa hazir');
    ok(await bekleKosul(s, VERI, 15000), 'E: hava verisi cizildi');
    await bekle(4000);
    ok(!(await s.ev(KART_ACIK)), 'E: masaustunde olay gelmeden kart yok');
    // Gercek Chromium olayi her sayfa yuklemesinde yeniden verir; SW surum yenilemesi sayfayi bir kez daha
    // yuklerse olay eski belgede kalir. Test de olayi kart acilana kadar 2 sn arayla yineler (en cok 12 sn).
    let eAcildi = false;
    for (let i = 0; i < 6 && !eAcildi; i += 1) {
      await s.ev(`window.__sahteOlay && window.__sahteOlay('accepted')`);
      eAcildi = await bekleKosul(s, KART_ACIK, 4500);
    }
    if (!eAcildi) {
      console.error('E tani:', JSON.stringify(await s.ev(`(() => ({ ua: navigator.userAgent, dokunma: navigator.maxTouchPoints,
        platform: window.ghPwaPlatformKarari({ ua: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }),
        bayrak: window.__ghPwaYukleBuAcilista, ses: window.__ghSurumYenilikBuAcilista, cik: window.__ghCikolataDuyuruBuAcilista,
        gel: window.__ghGelecekDuyuruBuAcilista, takip: window.__ghSosyalTakipBuAcilista, acikTema: window.__ghAcikTemaKartiGosterildi,
        yenileme: window.__ghSurumYenilemesiBekliyor, gorunur: [...document.querySelectorAll('.gh-gorunur')].map(x => x.id),
        yardim: document.getElementById('ghHelpOverlay').className, depo: Object.keys(localStorage) }))()`)));
    }
    ok(eAcildi, 'E: olay gelince kart cikar');
    k = await s.ev(KART);
    ok(k.birincil === 'Yükle' && k.metin.startsWith('Bilgisayarınızda') && k.r <= k.vw + 0.5 && k.b <= k.vh + 0.5, `E: tek tik Yukle + bilgisayar metni (${k.birincil})`);
    await s.ev(`document.getElementById('ghPwaYukleBirincil').click()`);
    await bekle(400);
    k = await s.ev(KART);
    ok((await s.ev('window.__sahtePrompt')) === 1 && !k.acik && k.kurulu === '1', 'E: tarayici penceresi bir kez, kabul -> kurulu, kart kapanir');

    const hatalarSayfa = s.sayfaHatalari;
    const ilgili = (hatalarSayfa || []).filter(h => /ghPwa|PwaYukle|beforeinstallprompt/.test(JSON.stringify(h)));
    ok(ilgili.length === 0, `sayfada yukle kartiyla ilgili JS hatasi yok (${JSON.stringify(ilgili).slice(0, 300)})`);
  } finally {
    clearTimeout(sinir);
    await s.kapat();
    acik = null;
  }
  if (hatalar.length) {
    console.error(`pwa-yukle-dom-v10.9.15: ${hatalar.length} HATA / ${kontrol} kontrol`);
    for (const h of hatalar) console.error('  ✗ ' + h);
    process.exit(1);
  }
  console.log(`pwa-yukle-dom-v10.9.15: PASS (${kontrol} kontrol, ${Math.round((Date.now() - SIMDI) / 1000)} sn)`);
}
main().catch(async e => { console.error(e); if (acik) await acik.kapat(); process.exit(1); });
