'use strict';
// v10.9.04 sesli okuma — gercek Chromium, KISA (tek tarayici oturumu, ~1,5 dk).
// Saglayici yanitlari fixture (Open-Meteo kotasi harcanmaz). Ses motoru sayfa ici SAHTE
// (headless Chromium'da ses yok); amac yerlesim + DOM entegrasyonu + gercek ozet metinleri.
//   A) 11 genislik x koyu/acik: acik cekmecede Paylas ve Gelecek arasinda.
//      Kapatip tekrar acinca yerlesim aynen geri gelir. Dokunma alanlari ayridir.
//   B) Dil ve birim secicileri kesilmez, dugmeler ile ust uste binmez.
//   C) 5 tema x 2 sema: dugme rengi temanin vurgusu.
//   D) Dinle -> okuyor (durdur simgesi, etiket) -> sahte motor bitirir -> bos; durdur aninda;
//      parcalar gercek ekrandan: Su An + gunluk + haftalik; birim/emoji kalintisi yok.
//   E) Dil degisimi (EN) etiket + parcalar; ust alan daraltilinca hata yok.
// GH_EKRAN_DIZINI verilirse baslik goruntuleri yazilir.
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib/uzun-vade-ortak.cjs');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const LAT = 40.3517, LON = 27.9743, TZ = 'Europe/Istanbul';
const SIMDI = Date.now();
const DAMGA = '2026-09-25-15-gun-v1';
const EKRAN = process.env.GH_EKRAN_DIZINI || '';
const fixture = { lat: LAT, lon: LON, simdiMs: SIMDI,
  yanitlar: L.senaryoKur({ tz: TZ, lat: LAT, lon: LON, istekMs: SIMDI }).yanitlar };
const AD = 'Marmarakoy, Bandırma, Balıkesir';
const KONUM = { lat: LAT, lon: LON, name: AD, isDeviceLocation: false, selectionMode: 'manual',
  manualLabel: AD, nameLanguage: 'tr', localizedNames: { tr: AD } };
const GENISLIKLER = [320, 360, 375, 390, 412, 430, 440, 768, 1024, 1280, 1920];

let kontrol = 0;
const hatalar = [];
const ok = (kosul, mesaj) => { kontrol += 1; if (!kosul) hatalar.push(mesaj); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

// Sahte ses motoru: speak sirayla 40 ms arayla onstart/onend; cancel kuyrugu bosaltir.
const SAHTE_MOTOR = `(() => {
  const m = { speaking: false, pending: false, paused: false, kuyruk: [], konusulan: [], iptal: 0, sesler: [
      { name: 'Yerel Türkçe', lang: 'tr-TR', localService: true, default: true },
      { name: 'English', lang: 'en-GB', localService: true, default: false } ],
    getVoices() { return this.sesler.slice(); },
    addEventListener() {}, removeEventListener() {}, resume() {},
    speak(u) { this.kuyruk.push(u); this.speaking = true; if (this.kuyruk.length === 1) this._oynat(); },
    cancel() { this.iptal++; const eski = this.kuyruk.splice(0); this.speaking = false; eski.forEach(u => u.onerror && u.onerror({ error: 'interrupted' })); },
    _oynat() { const u = this.kuyruk[0]; if (!u) { this.speaking = false; return; }
      setTimeout(() => { if (this.kuyruk[0] !== u) return; u.onstart && u.onstart({});
        setTimeout(() => { if (this.kuyruk[0] !== u) return; this.kuyruk.shift(); this.konusulan.push(u.text);
          u.onend && u.onend({}); this._oynat(); }, 40); }, 10); }
  };
  Object.defineProperty(window, 'speechSynthesis', { value: m, configurable: true });
  window.__sahteMotor = m;
})();`;

const hazirlik = `${L.SAYFA_YARDIMCI}
sayfaSaglayici(${JSON.stringify(fixture)});
${SAHTE_MOTOR}
try { if (!localStorage.getItem('gh_test_tohum')) {
  const t = ${JSON.stringify({ last_selected_location: JSON.stringify(KONUM), gh_yardim_gorulen: DAMGA,
    gh_duyuru_rusca_v1: '1', gh_pwa_kurulu: '1', rsw_yeniyil_2027_duyuru:'devam:1', gh_duyuru_acik_tema_v2: '1', gh_duyuru_sosyal_takip_v1: '1', gercek_hava_language: 'tr' })};
  for (const k of Object.keys(t)) localStorage.setItem(k, t[k]);
  localStorage.setItem('gh_test_tohum', '1');
} } catch (e) {}`;

const OLCUM = `(() => {
  const q = id => document.getElementById(id);
  const r = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height, cy: (b.top + b.bottom) / 2 }; };
  const dugme = q('ghSesliOkuDugmesi'), dil = q('languageSelect'), birim = q('unitControls'), header = q('appHeader');
  const klon = dil.cloneNode(true); klon.removeAttribute('id');
  const cs = getComputedStyle(dil);
  klon.style.cssText = 'position:absolute;visibility:hidden;width:auto;min-width:0;max-width:none;left:0;top:0;padding-left:' + cs.paddingLeft + ';padding-right:' + cs.paddingRight;
  document.body.appendChild(klon); const dogal = klon.getBoundingClientRect().width; klon.remove();
  const kim = (x, y) => { const e = document.elementFromPoint(x, y); return !e ? null : (e === dugme || dugme.contains(e)) ? 'dugme' : e === dil ? 'dil' : e.className && String(e.className).includes('gh-dil-ses-grup') ? 'grup' : e.tagName; };
  const d = r(dugme), s = r(dil), u = r(birim), once = r(q('shareSiteButton')), sonra = r(q('ghFutureButton'));
  const digerleri = ['ghRefreshButton', 'shareSiteButton', 'ghHeaderToggleBtn', 'ghFutureButton', 'ghHistoryButton', 'ghThemeButton', 'locationBtn', 'searchInput']
    .map(id => q(id)).filter(Boolean).map(e => { const b = e.getBoundingClientRect(); return [e.id, Math.round(b.left * 10) / 10, Math.round(b.top * 10) / 10, Math.round(b.width * 10) / 10]; });
  return { vw: innerWidth, sw: document.documentElement.scrollWidth, hsw: header.scrollWidth, hcw: header.clientWidth,
    hh: header.getBoundingClientRect().height, satirH: birim.parentElement.getBoundingClientRect().height,
    d, s, u, once, sonra, dogal, gap: d.l - once.r, araBosluk: sonra.l - d.r, digerleri: JSON.stringify(digerleri),
    hitSol: kim(d.l - 3, d.cy), hitUst: kim(d.l + d.w / 2, d.t - 3), hitAlt: kim(d.l + d.w / 2, d.b + 3), hitSag: kim(d.r + 4, d.cy), hitDil: kim(s.l + 3, s.cy) };
})()`;

let acikSurucu = null;
for (const sinyal of ['SIGINT', 'SIGTERM']) {
  process.on(sinyal, () => { (acikSurucu ? acikSurucu.kapat() : Promise.resolve()).finally(() => process.exit(130)); });
}
async function bekleKosul(s, ifade, ms, adim = 200) {
  const son = Date.now() + ms;
  while (Date.now() < son) { if (await s.ev(ifade) === true) return true; await bekle(adim); }
  return false;
}
async function ekranAl(s, ad) {
  if (!EKRAN) return;
  fs.mkdirSync(EKRAN, { recursive: true });
  const b = await s.ev(`(() => { const r = document.getElementById('appHeader').getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height }; })()`);
  const g = await s.cdp('Page.captureScreenshot', { format: 'png', clip: { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1 } });
  fs.writeFileSync(path.join(EKRAN, `${ad}.png`), Buffer.from(g.data, 'base64'));
}

async function main() {
  const hedef = process.env.GH_HEDEF || 'yerel';
  const sinir = setTimeout(() => {
    console.error('sesli-okuma-dom: ic zaman siniri (200 sn) doldu');
    (acikSurucu ? acikSurucu.kapat() : Promise.resolve()).finally(() => process.exit(2));
  }, 200000);
  const s = await surucuBaslat({ hedef, dil: 'tr', oncedenEnjekte: hazirlik });
  acikSurucu = s;
  const tablo = [];
  try {
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const surum = await s.ev(`document.getElementById('ghVersionLine').textContent.trim()`);
    ok(surum === s.surum && /^v10\./.test(surum), `rozet ve meta surumu ayni (${surum}, ${s.surum})`);
    const hazir = await bekleKosul(s, `(() => { const a = document.getElementById('aiWeatherSummary'); const w = document.getElementById('weeklyForecastSummary');
      return !!a && !a.classList.contains('hidden') && !!w && w.textContent.trim().length > 10 && !!window.ghSesliOkuma && window.ghSesliOkuma.parcalar().length > 4; })()`, 60000, 300);
    ok(hazir, 'fixture verisiyle Su An + gunluk + haftalik ozet cizildi');

    // ---- A/B yerlesim
    for (const sema of ['dark', 'light']) {
      await s.ev(`document.documentElement.setAttribute('data-scheme', '${sema}')`);
      for (const w of GENISLIKLER) {
        const mobil = w < 768;
        await s.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: mobil ? 820 : 900, deviceScaleFactor: mobil ? 2 : 1, mobile: mobil });
        await bekle(450);   // 440 px Konum dugmesinin kirilim noktasi: genislik gecisi bitsin
        const m = await s.ev(OLCUM);
        await s.ev(`ghHeaderToggleBtn.click(); ghHeaderToggleBtn.click()`);
        await bekle(450);
        const t = await s.ev(OLCUM);
        const e = `[${sema} ${w}px]`;
        ok(m.sw <= m.vw + 0.5, `${e} yatay tasma yok (scrollWidth ${m.sw} > ${m.vw})`);
        ok(m.hsw <= m.hcw + 0.5, `${e} baslik icinde tasma yok (${m.hsw} > ${m.hcw})`);
        const boy = w < 360 ? 32 : 36;
        ok(Math.abs(m.d.w - boy) < 0.6 && Math.abs(m.d.h - boy) < 0.6, `${e} dugme ${boy}x${boy} (${m.d.w}x${m.d.h})`);
        ok(m.gap >= 4.9 && m.araBosluk >= 4.9, `${e} Paylas ve Gelecek ile en az 5 px aralik`);
        ok(Math.abs(m.d.cy - m.once.cy) <= 1 && Math.abs(m.d.cy - m.sonra.cy) <= 1, `${e} dugmeler ayni satirda`);
        ok(Math.abs(m.s.cy - m.u.cy) <= 1, `${e} dil ve birimler ayni satirda`);
        ok([m.s,m.u].every(r => r.b <= m.d.t || r.r <= m.d.l), `${e} secicilerle cakisma yok`);
        ok(m.s.w >= m.dogal - 0.5, `${e} dil menusu icerik genisliginin altina inmez (secili dil kesilmez: ${m.s.w.toFixed(1)} < ${m.dogal.toFixed(1)})`);
        if (w >= 440) ok(Math.abs(m.s.w - t.s.w) < 0.6, `${e} genis ekranda dil menusu genisligi degismez (${t.s.w} -> ${m.s.w})`);
        ok(Math.abs(m.hh - t.hh) < 0.6 && Math.abs(m.satirH - t.satirH) < 0.6, `${e} baslik/satir yuksekligi degismez (${t.hh}->${m.hh}, ${t.satirH}->${m.satirH})`);
        if (m.digerleri !== t.digerleri) {
          const a1 = JSON.parse(m.digerleri), a0 = JSON.parse(t.digerleri);
          ok(false, `${e} diger dugmelerin yeri degismez: ${a1.filter((x, i) => JSON.stringify(x) !== JSON.stringify(a0[i])).map(x => JSON.stringify(x) + ' (tekrar acilinca ' + JSON.stringify(a0.find(y => y[0] === x[0])) + ')').join(', ')}`);
        } else ok(true, '');
        ok(Math.abs(m.u.l - t.u.l) < 0.6 && Math.abs(m.u.t - t.u.t) < 0.6, `${e} °C/km grubu yerinde`);
        ok(m.hitSol === 'dugme' && m.hitUst === 'dugme' && m.hitAlt === 'dugme', `${e} dokunma alani sol/ust/alt (${m.hitSol}/${m.hitUst}/${m.hitAlt})`);
        ok(m.hitSag !== 'dugme' && m.hitDil === 'dil', `${e} dokunma alani dil menusunu yutmaz (${m.hitSag}/${m.hitDil})`);
        if (sema === 'dark') tablo.push(`${String(w).padStart(4)} px  dugme ${m.d.w}x${m.d.h}  Paylas bosluk ${m.gap.toFixed(1)}  Gelecek bosluk ${m.araBosluk.toFixed(1)}  dil ${t.s.w.toFixed(0)}->${m.s.w.toFixed(0)} (icerik ${m.dogal.toFixed(0)})  satir ${m.satirH}  tasma ${m.sw > m.vw ? 'VAR' : 'yok'}`);
        if ([320, 390, 1280].includes(w)) await ekranAl(s, `baslik-${sema}-${w}`);
      }
    }

    // ---- C tema rengi
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    for (const sema of ['dark', 'light']) {
      for (const tema of ['default', 'autumn', 'winter', 'spring', 'summer']) {
        await s.ev(`(() => { const h = document.documentElement; h.setAttribute('data-scheme', '${sema}'); h.setAttribute('data-theme', '${tema}'); })()`);
        await bekle(350);   // dugmede transition-colors var: gecis bitmeden okunan renk eski renktir
        const c = await s.ev(`(() => { const h = document.documentElement;
          const d = getComputedStyle(document.getElementById('ghSesliOkuDugmesi')); const probe = document.createElement('i');
          probe.style.color = getComputedStyle(h).getPropertyValue('--gh-theme-accent').trim(); document.body.appendChild(probe);
          const beklenen = getComputedStyle(probe).color; probe.remove(); return { renk: d.color, beklenen, kenar: d.borderTopColor }; })()`);
        ok(c.renk === c.beklenen && c.renk !== 'rgba(0, 0, 0, 0)', `[${sema} ${tema}] dugme rengi tema vurgusu (${c.renk} / ${c.beklenen})`);
      }
    }
    await s.ev(`document.documentElement.setAttribute('data-scheme', 'dark'); document.documentElement.setAttribute('data-theme', 'autumn')`);

    // ---- D okuma akisi (gercek ekran metinleri)
    const parcalar = await s.ev(`window.ghSesliOkuma.parcalar()`);
    const bolumler = [...new Set(parcalar.map(p => p.bolum))];
    ok(JSON.stringify(bolumler) === JSON.stringify(['suan', 'gunluk', 'haftalik']), `bolum sirasi (${bolumler})`);
    ok(parcalar[0].metin === 'Marmarakoy için hava durumu.', `kisa konum (${parcalar[0].metin})`);
    const tum = parcalar.map(p => p.metin).join(' ');
    ok(/Hissedilen sıcaklık (eksi )?\d+ derece\./.test(tum), 'hissedilen cumlesi');
    ok(/Rüzgâr hamlesinin hızı saatte \d+ kilometre\./.test(tum), 'ruzgar hamlesi cumlesi (v10.9.10 TR terminoloji)');
    ok(tum.includes('Günlük hava durumu özeti.') && tum.includes('Önümüzdeki yedi günün hava durumu.'), 'gecis cumleleri');
    ok(!/°|km\/h|km\/sa|%|\p{Extended_Pictographic}/u.test(tum), `seste birim/emoji kalintisi yok: ${(tum.match(/.{0,20}(°|km\/h|%).{0,20}/u) || [''])[0]}`);
    ok(!tum.includes('Hava Durumu Günlük Özeti') && !tum.includes('8–15'), 'kart basligi ve 8-15 gun okunmaz');
    ok(parcalar.every(p => p.metin.length <= 200), 'parcalar <= 200 karakter');
    await ekranAl(s, 'baslik-okumadan-once-390');
    await s.ev(`document.getElementById('ghSesliOkuDugmesi').click()`);
    const st1 = await s.ev(`(() => { const d = document.getElementById('ghSesliOkuDugmesi'); return { durum: d.dataset.durum, etiket: d.getAttribute('aria-label'),
      dinle: getComputedStyle(d.querySelector('.gh-sesli-ikon-dinle')).display, durdur: getComputedStyle(d.querySelector('.gh-sesli-ikon-durdur')).display, golge: getComputedStyle(d).boxShadow }; })()`);
    ok(st1.durum === 'okuyor' && st1.etiket === 'Sesli okumayı durdur', `okurken durum/etiket (${st1.durum}/${st1.etiket})`);
    ok(st1.dinle === 'none' && st1.durdur === 'block' && st1.golge !== 'none', `okurken durdur simgesi + vurgu halkasi (${st1.dinle}/${st1.durdur}/${st1.golge})`);
    await ekranAl(s, 'baslik-okurken-390');
    const bitti = await bekleKosul(s, `document.getElementById('ghSesliOkuDugmesi').dataset.durum === 'bos'`, 20000, 100);
    ok(bitti, 'sahte motor bitirince durum bos');
    const konusulan = await s.ev(`window.__sahteMotor.konusulan`);
    ok(konusulan.length === parcalar.length && konusulan[0] === parcalar[0].metin, `tum parcalar sirayla okundu (${konusulan.length}/${parcalar.length})`);
    await s.ev(`document.getElementById('ghSesliOkuDugmesi').click()`);
    await bekle(450);   // 350 ms cift dokunma korumasi bilerek ikinci dokunusu yutar
    await s.ev(`document.getElementById('ghSesliOkuDugmesi').click()`);
    const st2 = await s.ev(`({ durum: document.getElementById('ghSesliOkuDugmesi').dataset.durum, kuyruk: window.__sahteMotor.kuyruk.length, iptal: window.__sahteMotor.iptal })`);
    ok(st2.durum === 'bos' && st2.kuyruk === 0 && st2.iptal >= 1, `durdur aninda + kuyruk bos (${JSON.stringify(st2)})`);

    // ---- E dil degisimi + ust alan daraltma
    await s.ev(`(() => { const d = document.getElementById('languageSelect'); d.value = 'en'; d.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const enHazir = await bekleKosul(s, `document.getElementById('ghSesliOkuDugmesi').getAttribute('aria-label') === 'Listen to the weather'`, 8000);
    ok(enHazir, 'EN: dugme etiketi');
    await bekle(800);
    const enParca = await s.ev(`window.ghSesliOkuma.parcalar()`);
    ok(enParca[0] && enParca[0].metin === 'Weather for Marmarakoy.', `EN kisa konum (${enParca[0] && enParca[0].metin})`);
    ok(enParca.some(p => p.metin === 'Weather for the next seven days.'), 'EN haftalik gecis');
    const enTum = enParca.map(p => p.metin).join(' ');
    ok(!/[çğışÇĞİŞ]/.test(enTum.replace('Marmarakoy', '')), `EN seste Turkce harf yok: ${(enTum.match(/.{0,25}[çğışÇĞİŞ].{0,25}/) || [''])[0]}`);
    await s.ev(`(() => { const d = document.getElementById('languageSelect'); d.value = 'tr'; d.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await bekle(600);
    await s.ev(`document.getElementById('ghHeaderToggleBtn').click()`);
    await bekle(400);
    const dar = await s.ev(`({
      alan: ghHeaderShortcuts.getBoundingClientRect().width,
      ses: !!ghSesliOkuDugmesi.offsetWidth, paylas: !!shareSiteButton.offsetWidth
    })`);
    ok(dar.ses === dar.paylas && dar.ses === (dar.alan >= 82), '390 px: ses ve paylas kalan alana gore birlikte gosterilir');
    await s.cdp('Emulation.setDeviceMetricsOverride', { width: 480, height: 844, deviceScaleFactor: 2, mobile: true });
    await bekle(400);
    ok(await s.ev('ghHeaderCollapsible.inert && ghSesliOkuDugmesi.offsetWidth >= 38 && !ghSesliOkuDugmesi.closest("[inert]")'),
      '480 px: kapali cekmecede ses dugmesi kullanilabilir');
    await s.ev(`document.getElementById('ghHeaderToggleBtn').click()`);

    const sesliHata = s.sayfaHatalari.filter(h => /ghSesli|sesli/i.test(h));
    ok(sesliHata.length === 0, `sesli okuma kaynakli sayfa hatasi yok: ${sesliHata.join(' | ')}`);
    console.log('Yerlesim (koyu):');
    tablo.forEach(x => console.log('  ' + x));
    console.log('Okunacak metin (TR, fixture verisi):');
    parcalar.forEach(p => console.log(`  [${p.bolum}] ${p.metin}`));
    if (s.sayfaHatalari.length) console.log(`Not: ${s.sayfaHatalari.length} sayfa/konsol hatasi (sesli okuma disi): ${s.sayfaHatalari.slice(0, 3).join(' | ')}`);
  } finally {
    acikSurucu = null;
    await s.kapat();
    clearTimeout(sinir);
  }
  if (hatalar.length) {
    console.error(`sesli-okuma-dom-v10.9.04: ${hatalar.length}/${kontrol} BASARISIZ`);
    hatalar.forEach(h => console.error('  - ' + h));
    process.exit(1);
  }
  console.log(`sesli-okuma-dom-v10.9.04: ${kontrol}/${kontrol} kontrol gecti (${GENISLIKLER.length} genislik x 2 sema, 5 tema x 2 sema, okuma akisi, dil degisimi).`);
}
main().catch(async e => { console.error('sesli-okuma-dom HATA:', e && e.stack || e); if (acikSurucu) await acikSurucu.kapat(); process.exit(1); });
