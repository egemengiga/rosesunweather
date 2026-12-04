/* v10.8.71 — Geçmiş duyurusunun gösterim sıklığı ve konumu (gerçek tarayıcı, GERÇEK fare/tuş).
 * Politika (maintainer 05.10.2026): Geçmiş kullanılmadıysa duyuru en az 3 ayrı sayfa açılışında
 * çıkar: 1. ALT, 2. ORTA, 3. ÜST (ana kontrol satırının hemen altı, hiçbir kontrolü örtmez). İlk ikisinde "Daha sonra" / × yalnız kartı kapatır; 3.
 * gösterimden sonra "Daha sonra" 7 gün, × 3 gün, yanıtsız 1 gün. "Evet" bitirir. Açık tema
 * kartının çıktığı açılışta duyuru çıkmaz, sayaç artmaz.
 *  A) Sıfır yeni kullanıcı, 5 açılış (390 px)        B) "Evet" (390 px)
 *  C) Eski kullanıcı 3 açılış, yanıtsız (1280 px)    D) 3. gösterimde × (412 px)
 *  E) Konum geometrisi 360/375/384/390/412/1280 × ALT/ORTA/ÜST + hareket azaltma
 * Çalıştır: node gecmis/tests/ana-uygulama-duyuru-sikligi.e2e.mjs [yerel|https://test.rosesunweather.com/] [kanit-dizini]
 * Yerelde service worker kasıtlı kapalı (404). */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { tarayiciBaslat, REPO } from "./lib/tarayici.mjs";

const hedefArg = process.argv[2] || "yerel";
const KANIT = process.argv[3] || null;
const ONEK = hedefArg === "yerel" ? "yerel" : "yayin";
const HTML = readFileSync(resolve(REPO, "index.html"), "utf8");
const DAMGA = (HTML.match(/const GH_YARDIM_DAMGASI = "([^"]+)"/) || [])[1];
let server = null;
let base = hedefArg;
if (hedefArg === "yerel") {
  const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
  server = createServer((req, res) => {
    const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (pn.startsWith("/service-worker.js")) return res.writeHead(404).end("disabled");
    const f = resolve(REPO, pn === "/" ? "index.html" : pn.replace(/^\/+/, ""));
    if (!f.startsWith(REPO + sep) || !existsSync(f) || !statSync(f).isFile()) return res.writeHead(404).end("x");
    res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(f));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/`;
}
const bekle = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0, kalan = 0;
const kayit = [];
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 600) });
};
const bolum = ad => console.log(`\n== ${ad}`);
const GUN = 86400000;
const BANDIRMA_KAYIT = JSON.stringify({ lat: 40.3522, lon: 27.9767, name: "Bandırma", isDeviceLocation: false, selectionMode: "manual", manualLabel: "Bandırma", nameLanguage: "tr", localizedNames: { tr: "Bandırma" }, timezone: "Europe/Istanbul" });
const S = { gosterim: "gh_history_promo_impressions", ertele: "gh_history_promo_snooze_until", kullanildi: "gh_history_used", goruldu: "gh_history_promo_seen", acikTema: "gh_duyuru_acik_tema_v2", yardim: "gh_yardim_gorulen" };
const akis = {};
const ustOlcum = [];

const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  const kaynakHatalari = [];
  b.on("Log.entryAdded", p => { if (/Failed to load resource/.test(p.entry.text) && !/service-worker/.test(p.entry.url || "")) kaynakHatalari.push((p.entry.text.match(/status of (\d+)/) || [])[1] + " " + (p.entry.url || "").replace(/\?.*$/, "")); });
  await b.gonder("Target.setDiscoverTargets", { discover: true });
  const yeniSekmeler = [];
  const sekmeAdresleri = new Map();
  const adresEkle = t => { if (!sekmeAdresleri.has(t.targetId)) sekmeAdresleri.set(t.targetId, []); if (t.url) sekmeAdresleri.get(t.targetId).push(t.url); };
  b.on("Target.targetCreated", p => { if (p.targetInfo.type === "page" && p.targetInfo.openerId) { yeniSekmeler.push(p.targetInfo); adresEkle(p.targetInfo); } });
  b.on("Target.targetInfoChanged", p => { if (sekmeAdresleri.has(p.targetInfo.targetId)) adresEkle(p.targetInfo); });

  const depo = k => b.ev(`localStorage.getItem(${JSON.stringify(k)})`);
  const depoYaz = (k, v) => b.ev(`(localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}), true)`);
  // v10.8.75: Gelecek duyurusu öncelikli; bu test Geçmiş duyurusunu tek başına sınar (Gelecek "kullanıldı").
  const temizProfil = () => b.ev("(()=>{try{localStorage.clear();sessionStorage.clear();localStorage.setItem('gh_future_used','1')}catch(e){}return true})()");
  const konumKaydet = async () => { await depoYaz("last_selected_location", BANDIRMA_KAYIT); await depoYaz("auto_gps_enabled", "false"); };
  const eskiKullanici = async () => { await konumKaydet(); await depoYaz(S.yardim, DAMGA); await depoYaz(S.acikTema, "1"); };
  const snapHazir = () => b.bekleKosul("typeof lastWeatherRenderSnapshot!=='undefined' && !!lastWeatherRenderSnapshot && !!lastWeatherRenderSnapshot.cache", 90000);
  let acilisNo = 0;
  const ac = async etiket => { acilisNo++; await b.git(base + "?acilis=" + acilisNo + "-" + encodeURIComponent(etiket)); return snapHazir(); };
  const kartGorunur = () => b.ev("(()=>{const k=document.getElementById('ghGecmisDuyuruKarti');return k.classList.contains('gh-gorunur')&&getComputedStyle(k).display!=='none'&&k.getAttribute('aria-hidden')==='false'})()");
  const acikTemaGorunur = () => b.ev("document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')");
  // Kart çıkana kadar (en çok ms) bekler; canlandırma bitsin diye 600 ms daha.
  const kartBekle = async (ms = 25000) => { const ok = await b.bekleKosul("document.getElementById('ghGecmisDuyuruKarti').classList.contains('gh-gorunur')", ms); if (ok) await bekle(600); return ok; };
  // "Çıkmamalı" denetimi: tetik 4 sn + veri beklemesi; 9 sn boyunca hiç görünmemeli.
  const hicCikmadi = async (ms = 9000) => { const son = Date.now() + ms; while (Date.now() < son) { if (await kartGorunur()) return false; await bekle(250); } return true; };
  const tikla = async sel => {
    await b.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:"nearest"})`);
    await bekle(120);
    const k = await b.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()`);
    // Görünmeyen öğeye tıklanmaz: (0,0) noktası altta açık olan başka bir pencereyi
    // (ör. rehber karartısı) kapatıp akışı sessizce bozuyordu.
    if (!(k.w > 0 && k.h > 0)) { console.log("     (tıklanmadı: görünmüyor)", sel); return false; }
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    await bekle(250);
    return true;
  };
  const yakin = (deger, hedef, tol = 120000) => deger !== null && Math.abs(Number(deger) - hedef) <= tol;
  const olc = () => b.ev(`(()=>{const k=document.getElementById('ghGecmisDuyuruKarti');const r=k.getBoundingClientRect();const vw=innerWidth,vh=innerHeight;
    const ustte=sel=>{const e=document.querySelector(sel);const q=e.getBoundingClientRect();const x=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);return !!x&&(x===e||e.contains(x))};
    const st=document.getElementById('statusBox');const sr=st.getBoundingClientRect();const stAcik=getComputedStyle(st).visibility!=='hidden'&&getComputedStyle(st).opacity!=='0';
    return {konum:k.dataset.konum,l:r.left,t:r.top,r:r.right,b:r.bottom,h:r.height,cy:r.top+r.height/2,vw,vh,
      ici:r.left>=0&&r.top>=0&&r.right<=vw+0.5&&r.bottom<=vh+0.5,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
      evet:ustte('#ghGecmisDuyuruEvet'),sonra:ustte('#ghGecmisDuyuruSonra'),kapat:ustte('#ghGecmisDuyuruKapat'),
      seritAlt:stAcik?sr.bottom:0,anim:getComputedStyle(k).animationName,
      // ÜST: ana kontrol satırı (marka/TEST rozeti + Geçmiş/Tema/Konum) ve etkileşimli öğelerle kesişme.
      ...(()=>{const satir=document.getElementById('ghHistoryButton').parentElement.parentElement;const sa=satir.getBoundingClientRect();
        const bas=document.querySelector('header');const kes=q=>Math.min(r.right,q.right)-Math.max(r.left,q.left)>0.5&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>0.5;
        const gorunur=e=>{const cs=getComputedStyle(e);const q=e.getBoundingClientRect();return q.width>0&&q.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&!e.closest('[hidden]')};
        const ad=e=>e.id||e.getAttribute('aria-label')||e.tagName.toLowerCase()+'.'+String(e.className).split(' ')[0];
        const tum=[...document.querySelectorAll('a[href],button,input,select,textarea,[role=button],[tabindex]:not([tabindex="-1"])')].filter(e=>!k.contains(e)&&gorunur(e));
        const kontrolBlogu=tum.filter(e=>bas.contains(e)&&e.getBoundingClientRect().bottom<=sa.bottom+0.5);
        return {satirAlt:sa.bottom,satirIcerir:satir.contains(document.getElementById('ghVersionLine'))&&satir.contains(document.getElementById('ghThemeButton'))&&satir.contains(document.getElementById('locationBtn')),
          kontrolSay:kontrolBlogu.length,kontrolKesisim:kontrolBlogu.filter(e=>kes(e.getBoundingClientRect())).map(ad),
          digerKesisim:tum.filter(e=>!kontrolBlogu.includes(e)&&kes(e.getBoundingClientRect())).map(ad).slice(0,8),scrollY:Math.round(scrollY)}})()}})()`);
  // ÜST (maintainer 05.10.2026, ikinci düzeltme): ekranın tepesi DEĞİL, ana kontrol satırının hemen
  // altı (+10 px); başlıktaki hiçbir kontrolle kesişmez. Sayfa en üstteyken ölçülür.
  const konumDogru = (o, beklenen) => beklenen === "alt" ? o.cy > (2 * o.vh) / 3 : beklenen === "orta" ? Math.abs(o.cy - o.vh / 2) <= 2
    : o.kontrolKesisim.length === 0 && o.kontrolSay >= 6 && o.satirIcerir && (o.scrollY > 0 || Math.abs(o.t - (o.satirAlt + 10)) <= 1);
  const geometriKontrol = (et, o, beklenen) => {
    kontrol(`${et}: data-konum=${beklenen}, ${beklenen === "alt" ? "merkez alt üçte birde" : beklenen === "orta" ? "merkez viewport merkezinde (±2 px)" : "kontrol satırının hemen altında (+10 px), başlık kontrolleriyle kesişme 0"}`, o.konum === beklenen && konumDogru(o, beklenen),
      JSON.stringify({ konum: o.konum, cy: Math.round(o.cy), vh: o.vh, t: Math.round(o.t), b: Math.round(o.b), satirAlt: Math.round(o.satirAlt), kesisim: o.kontrolKesisim, kontrolSay: o.kontrolSay }));
    if (beklenen === "ust") {
      console.log(`     ${et} ÜST: üst=${Math.round(o.t)} satırAltı=${Math.round(o.satirAlt)} merkez=${Math.round(o.cy)}/${o.vh} (%${Math.round(100 * o.cy / o.vh)}) · kontrol bloğu ${o.kontrolSay} öğe, kesişme ${o.kontrolKesisim.length} · altında kalan: ${o.digerKesisim.join(", ") || "-"}`);
      ustOlcum.push({ et, ust: Math.round(o.t), satirAlt: Math.round(o.satirAlt), merkez: Math.round(o.cy), vh: o.vh, kontrolBlogu: o.kontrolSay, kontrolKesisim: o.kontrolKesisim, altindaKalan: o.digerKesisim });
    }
    kontrol(`${et}: tamamen görünür alanda, yatay taşma yok`, o.ici && o.sw <= o.cw, JSON.stringify(o));
    kontrol(`${et}: Evet / Daha sonra / × görünür ve tıklanabilir (en üstteki öğe)`, o.evet && o.sonra && o.kapat, JSON.stringify({ evet: o.evet, sonra: o.sonra, kapat: o.kapat }));
    if (beklenen === "ust") kontrol(`${et}: üst durum şeridiyle çakışmıyor`, o.t >= o.seritAlt, JSON.stringify({ t: o.t, serit: o.seritAlt }));
  };
  const cek = async ad => {
    if (!KANIT) return;
    const shot = await b.gonder("Page.captureScreenshot", { format: "png" });
    writeFileSync(`${KANIT}/duyuru-${ONEK}-${ad}.png`, Buffer.from(shot.data, "base64"));
  };
  kontrol("rehber damgası okundu", Boolean(DAMGA), DAMGA);

  if (hedefArg !== "yerel") {
    // Yayında service worker ilk açılışta yeniden yükleme yapabilir; ısınma açılışı.
    await b.git(base);
    await temizProfil(); await eskiKullanici(); await depoYaz(S.kullanildi, "1");
    await ac("isinma"); await bekle(9000);
    const v = await b.ev("(document.getElementById('ghVersionLine')||{}).textContent||''");
    kontrol("yayın sürümü v10.8.71", v.trim().startsWith("v10.8.71"), v);
  }

  /* ---------------- A) Sıfır yeni kullanıcı ---------------- */
  bolum("A) Sıfır yeni kullanıcı — 390 px, 5 açılış");
  await b.gorunum(390, 844);
  await b.git(base + "?bos=1");
  await temizProfil();
  await konumKaydet();
  akis.A = [];
  // Rehber, veri yüklenirken en çok ~16 sn bekleyip o açılış için vazgeçer (v10.7.93, mevcut
  // davranış; sonraki açılışta yeniden dener). Ağ yavaşsa ilk açılış en çok 2 kez tekrarlanır
  // ve kayda yazılır — rehber görülmeden geçmiş duyurusu zaten hiç çıkmaz.
  let rehber = false, rehberDeneme = 0;
  while (!rehber && rehberDeneme < 3) {
    rehberDeneme++;
    await ac("A1-" + rehberDeneme);
    rehber = await b.bekleKosul("document.getElementById('ghHelpOverlay').classList.contains('gh-acik')", 25000);
    if (!rehber) kontrol(`A açılış 1 (deneme ${rehberDeneme}): rehber çıkmadı → Geçmiş duyurusu da çıkmadı, sayaç 0`, !(await kartGorunur()) && (await depo(S.gosterim)) === null);
  }
  akis.A.push({ rehberDenemesi: rehberDeneme });
  await tikla("#ghHelpOk");
  const acikTema = await b.bekleKosul("document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')", 20000);
  const a1 = await hicCikmadi();
  kontrol("A açılış 1: rehber → açık tema kartı; Geçmiş duyurusu YOK; sayaç 0", rehber && acikTema && a1 && (await depo(S.gosterim)) === null, JSON.stringify({ rehber, acikTema, a1, sayac: await depo(S.gosterim) }));
  akis.A.push({ acilis: 1, sonuc: "açık tema kartı; geçmiş yok", sayac: await depo(S.gosterim) });
  await cek("A1-acik-tema-390");

  for (const [n, beklenen, dugme] of [[2, "alt", "#ghGecmisDuyuruSonra"], [3, "orta", "#ghGecmisDuyuruKapat"], [4, "ust", "#ghGecmisDuyuruSonra"]]) {
    const t0 = Date.now();
    await ac("A" + n);
    const cikti = await kartBekle();
    const o = await olc();
    const sayac = await depo(S.gosterim);
    const ikiKart = (await acikTemaGorunur()) && (await kartGorunur());
    kontrol(`A açılış ${n}: Geçmiş #${n - 1} göründü, sayaç ${n - 1}, açık tema kartı yok`, cikti && sayac === String(n - 1) && !ikiKart && !(await acikTemaGorunur()), JSON.stringify({ cikti, sayac }));
    geometriKontrol(`A açılış ${n}`, o, beklenen);
    const ertOnce = await depo(S.ertele);
    if (n < 4) kontrol(`A açılış ${n}: zorunlu evrede gösterim susturma yazmaz`, ertOnce === null, ertOnce);
    else kontrol("A açılış 4 (3. gösterim): yanıtsız kalırsa 1 gün", yakin(ertOnce, t0 + GUN, Date.now() - t0 + 60000), ertOnce);
    await cek(`A${n}-${beklenen}-390`);
    await tikla(dugme);
    const ert = await depo(S.ertele);
    const kapandi = !(await kartGorunur());
    const ad = dugme === "#ghGecmisDuyuruSonra" ? "Daha sonra" : "×";
    if (n < 4) kontrol(`A açılış ${n}: "${ad}" yalnız kartı kapattı, susturma YOK`, kapandi && ert === null, JSON.stringify({ kapandi, ert }));
    else kontrol(`A açılış 4: "${ad}" → 7 gün susturma`, kapandi && yakin(ert, Date.now() + 7 * GUN), JSON.stringify({ kapandi, ert }));
    akis.A.push({ acilis: n, gosterim: n - 1, konum: o.konum, merkezY: Math.round(o.cy), vh: o.vh, dugme: ad, sayac, ertele: ert });
  }
  await ac("A5");
  const a5 = await hicCikmadi();
  const a5Ert = await depo(S.ertele);
  kontrol("A açılış 5: duyuru çıkmadı, 7 günlük susturma sürüyor, sayaç 3", a5 && yakin(a5Ert, Date.now() + 7 * GUN, 5 * 60000) && (await depo(S.gosterim)) === "3", JSON.stringify({ a5, a5Ert }));
  akis.A.push({ acilis: 5, sonuc: "çıkmadı (7 gün)", sayac: await depo(S.gosterim) });

  /* ---------------- B) Evet ---------------- */
  bolum("B) \"Evet, hemen bak\" — 390 px");
  await temizProfil(); await eskiKullanici();
  await ac("B1");
  const bCikti = await kartBekle();
  kontrol("B: #1 ALT çıktı", bCikti && (await b.ev("document.getElementById('ghGecmisDuyuruKarti').dataset.konum")) === "alt");
  const once = yeniSekmeler.length;
  await tikla("#ghGecmisDuyuruEvet");
  let url = "";
  for (let i = 0; i < 40 && !url; i++) { const h = yeniSekmeler[once]; url = h ? ((sekmeAdresleri.get(h.targetId) || []).find(u => u.includes("#")) || "") : ""; if (!url) await bekle(200); }
  if (yeniSekmeler[once]) await b.gonder("Target.closeTarget", { targetId: yeniSekmeler[once].targetId }).catch(() => {});
  kontrol("B: geçmiş sitesi yeni sekmede (konum fragment'ıyla), kullanıldı işareti, kart kapandı", url.startsWith("https://gecmis.rosesunweather.com/#v=1&") && /lat=40\.3522/.test(url) && (await depo(S.kullanildi)) === "1" && !(await kartGorunur()), url);
  await ac("B2");
  kontrol("B: yenilemede duyuru artık çıkmıyor", await hicCikmadi());

  /* ---------------- C) Eski kullanıcı, yanıtsız ---------------- */
  bolum("C) Eski kullanıcı — 1280 px, 3 açılış, hiçbir düğmeye basmadan");
  await b.gorunum(1280, 800);
  await temizProfil(); await eskiKullanici();
  // Eski TEST adayının (65d8235) yazdığı 7 günlük erteleme zorunlu evrede geçersiz olmalı.
  await depoYaz(S.ertele, String(Date.now() + 7 * GUN));
  akis.C = [];
  for (const [n, beklenen] of [[1, "alt"], [2, "orta"], [3, "ust"]]) {
    await ac("C" + n);
    const cikti = await kartBekle();
    const o = await olc();
    kontrol(`C açılış ${n}: #${n} çıktı, sayaç ${n}${n === 1 ? " (eski 7 günlük erteleme zorunlu evrede uygulanmadı)" : ""}`, cikti && (await depo(S.gosterim)) === String(n), JSON.stringify({ cikti, sayac: await depo(S.gosterim) }));
    geometriKontrol(`C açılış ${n}`, o, beklenen);
    await cek(`C${n}-${beklenen}-1280`);
    akis.C.push({ acilis: n, konum: o.konum, merkezY: Math.round(o.cy), vh: o.vh, sayac: await depo(S.gosterim) });
  }
  kontrol("C: 3. gösterim yanıtsız → 1 gün susturma", yakin(await depo(S.ertele), Date.now() + GUN, 3 * 60000));
  await ac("C4");
  kontrol("C açılış 4: 1 gün dolmadan çıkmıyor", await hicCikmadi());
  // Süre dolunca tek normal hatırlatma: ALT, sayaç sıfırlanmaz.
  await depoYaz(S.ertele, String(Date.now() - 1000));
  await ac("C5");
  const c5 = await kartBekle();
  kontrol("C açılış 5 (susturma bitti): normal hatırlatma ALT, sayaç 4 (sıfırlanmadı)", c5 && (await b.ev("document.getElementById('ghGecmisDuyuruKarti').dataset.konum")) === "alt" && (await depo(S.gosterim)) === "4");

  /* ---------------- D) 3. gösterimde × ---------------- */
  bolum("D) 3. gösterimde × — 412 px");
  await b.gorunum(412, 915);
  await temizProfil(); await eskiKullanici(); await depoYaz(S.gosterim, "2");
  await ac("D1");
  const dCikti = await kartBekle();
  const dO = await olc();
  kontrol("D: #3 ÜST çıktı, sayaç 3", dCikti && dO.konum === "ust" && (await depo(S.gosterim)) === "3");
  geometriKontrol("D 412", dO, "ust");
  await cek("D-ust-412");
  await tikla("#ghGecmisDuyuruKapat");
  kontrol("D: × → 3 gün susturma", !(await kartGorunur()) && yakin(await depo(S.ertele), Date.now() + 3 * GUN));
  await ac("D2");
  kontrol("D: sonraki yenilemede çıkmıyor", await hicCikmadi());

  /* ---------------- E) Konum geometrisi ---------------- */
  bolum("E) Konum geometrisi — 6 genişlik × 3 konum (kodun yazdığı data-konum ile)");
  await temizProfil(); await eskiKullanici();
  await b.gorunum(390, 844);
  await ac("E");
  await kartBekle();
  for (const [w, h] of [[360, 740], [375, 667], [384, 832], [390, 844], [412, 915], [1280, 800]]) {
    await b.gorunum(w, h);
    for (const k of ["alt", "orta", "ust"]) {
      await b.ev(`(()=>{window.scrollTo(0,0);const kart=document.getElementById('ghGecmisDuyuruKarti');kart.dataset.konum=${JSON.stringify(k)};ghGecmisDuyuruUstKonumla(kart);return true})()`);
      await bekle(150);
      geometriKontrol(`E ${w}×${h} ${k}`, await olc(), k);
      if (w === 412 || (w === 1280 && k === "ust") || (w === 360 && k === "ust")) await cek(`E-${k}-${w}`);
    }
  }
  // Boyut değişimi (döndürme / ekran klavyesi): ÜST kendiliğinden yeniden konumlanır, sıçramaz.
  await b.gorunum(1280, 800);
  await b.ev("(()=>{window.scrollTo(0,0);const kart=document.getElementById('ghGecmisDuyuruKarti');kart.dataset.konum='ust';ghGecmisDuyuruUstKonumla(kart);return true})()");
  await b.gorunum(390, 844);
  await bekle(200);
  geometriKontrol("E 1280→390 boyut değişimi (yalnız resize dinleyicisi)", await olc(), "ust");
  await b.gorunum(390, 450);
  await bekle(200);
  const klavye = await olc();
  kontrol("E 390×844→390×450 (klavye benzeri küçülme): ÜST yerinde kaldı, kesişme 0, × tıklanabilir, kart görünür alanda", Math.abs(klavye.t - (klavye.satirAlt + 10)) <= 1 && klavye.kontrolKesisim.length === 0 && klavye.kapat && klavye.ici, JSON.stringify(klavye));
  await b.gorunum(390, 844);
  // Kaydırılmışken gösterilse bile en üste dönünce kontrol satırıyla kesişmez (belge koordinatı).
  await b.ev("(()=>{window.scrollTo(0,160);const kart=document.getElementById('ghGecmisDuyuruKarti');kart.dataset.konum='ust';ghGecmisDuyuruUstKonumla(kart);return true})()");
  await bekle(200);
  const kaydirilmis = await olc();
  await b.ev("window.scrollTo(0,0)");
  await bekle(200);
  const enUst = await olc();
  kontrol("E kaydırılmışken (160 px) gösterildi: o an ve en üste dönünce başlık kontrolleriyle kesişme 0", kaydirilmis.scrollY > 0 && kaydirilmis.kontrolKesisim.length === 0 && enUst.scrollY === 0 && enUst.kontrolKesisim.length === 0 && Math.abs(enUst.t - (enUst.satirAlt + 10)) <= 1, JSON.stringify({ kaydirilmis: [kaydirilmis.scrollY, kaydirilmis.kontrolKesisim], enUst: [enUst.t, enUst.satirAlt, enUst.kontrolKesisim] }));
  // Çok kısa ekran: ORTA tamamen görünür kalır (max-height + iç kaydırma).
  await b.gorunum(390, 360);
  await b.ev("document.getElementById('ghGecmisDuyuruKarti').dataset.konum='orta'");
  await bekle(150);
  const kisa = await olc();
  kontrol("E 390×360 (kısa ekran) orta: tamamen görünür, merkezde", kisa.ici && Math.abs(kisa.cy - kisa.vh / 2) <= 2, JSON.stringify(kisa));
  await b.gorunum(390, 844);
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await b.ev("(()=>{const k=document.getElementById('ghGecmisDuyuruKarti');k.classList.remove('gh-gorunur');void k.offsetWidth;k.classList.add('gh-gorunur');return true})()");
  kontrol("hareket azaltma: giriş canlandırması yok", (await b.ev("getComputedStyle(document.getElementById('ghGecmisDuyuruKarti')).animationName")) === "none");
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  const swHatasi = b.hatalar.filter(h => /fetching the script/.test(h));
  const jsHatalari = b.hatalar.filter(h => !/fetching the script/.test(h) && !/^log: Failed to load resource/.test(h));
  console.log("     beklenen SW-404 satırı:", swHatasi.length, "· dış sağlayıcı HTTP hata yanıtı (JS hatası değil):", kaynakHatalari.length);
  kontrol("JS hatası 0 (istisna + console.error)", jsHatalari.length === 0, JSON.stringify(jsHatalari.slice(0, 6)));
} finally {
  b.kapat();
  if (server) server.close();
}
console.log(`\nana-uygulama-duyuru-sikligi (${hedefArg}): ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/duyuru-sikligi-${ONEK}.json`, JSON.stringify({ zaman: new Date().toISOString(), hedef: hedefArg, gecen, kalan, akis, ustOlcum, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
