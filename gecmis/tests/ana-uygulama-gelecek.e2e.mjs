/* v10.8.75 — 🎃 Gelecek düğmesi ve Gelecek duyurusu (gerçek tarayıcı, GERÇEK fare/tuş).
 * Politika (maintainer 10.10.2026): bu sürümü açan herkes gelecek.rosesunweather.com için duyuru +
 * yönlendirme alır; Geçmiş duyurusuyla AYNI bileşen ve AYNI sıklık (ilk 3 gösterim ALT → ORTA →
 * ÜST, bu üçünde "Daha sonra"/× yalnız kapatır; sonra 7/3/1 gün; "Evet" ya da 🎃 bitirir).
 * Öncelik: Gelecek kartının sırası olan açılışta Geçmiş duyurusu ÇIKMAZ; iki kart aynı açılışta yok.
 *  A) 🎃 düğmesi (dil seçicinin solu, 36 px): yer/boyut/bağlantı, 9 genişlikte başlık bozulmaz, koyu/açık tema, TR/EN/DE etiket
 *  B) Eski kullanıcı 3 açılış (ALT/ORTA/ÜST, Geçmiş kartı yok) → 4. açılış Gelecek ertelendi, Geçmiş çıkar
 *  C) "Evet, hemen bak" → gelecek sitesi yeni sekmede, bir daha yok, sonraki açılışta Geçmiş
 *  D) 🎃 düğmesine tıklama duyuruyu bitirir   E) Yeni kullanıcı: önce rehber + açık tema, Gelecek yok
 *  F) 3. gösterimde × → 3 gün                  G) EN/DE kart ve kılavuz metni
 * Çalıştır: node gecmis/tests/ana-uygulama-gelecek.e2e.mjs [yerel|https://test.rosesunweather.com/] [kanit-dizini]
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
const GELECEK = "https://gelecek.rosesunweather.com/";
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
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
};
const GUN = 86400000;
const BANDIRMA_KAYIT = JSON.stringify({ lat: 40.3522, lon: 27.9767, name: "Bandırma", isDeviceLocation: false, selectionMode: "manual", manualLabel: "Bandırma", nameLanguage: "tr", localizedNames: { tr: "Bandırma" }, timezone: "Europe/Istanbul" });
const G = { gosterim: "gh_future_promo_impressions", ertele: "gh_future_promo_snooze_until", kullanildi: "gh_future_used", goruldu: "gh_future_promo_seen" };
const H = { gosterim: "gh_history_promo_impressions", kullanildi: "gh_history_used" };
const S = { acikTema: "gh_duyuru_acik_tema_v2", yardim: "gh_yardim_gorulen" };

const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  await b.gonder("Target.setDiscoverTargets", { discover: true });
  const sekmeAdresleri = new Map();
  const adresEkle = t => { if (!sekmeAdresleri.has(t.targetId)) sekmeAdresleri.set(t.targetId, []); if (t.url) sekmeAdresleri.get(t.targetId).push(t.url); };
  b.on("Target.targetCreated", p => { if (p.targetInfo.type === "page" && p.targetInfo.openerId) adresEkle(p.targetInfo); });
  b.on("Target.targetInfoChanged", p => { if (sekmeAdresleri.has(p.targetInfo.targetId)) adresEkle(p.targetInfo); });

  const depo = k => b.ev(`localStorage.getItem(${JSON.stringify(k)})`);
  const depoYaz = (k, v) => b.ev(`(localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}), true)`);
  const temizProfil = () => b.ev("(()=>{try{localStorage.clear();sessionStorage.clear()}catch(e){}return true})()");
  const konumKaydet = async () => { await depoYaz("last_selected_location", BANDIRMA_KAYIT); await depoYaz("auto_gps_enabled", "false"); };
  const eskiKullanici = async () => { await konumKaydet(); await depoYaz(S.yardim, DAMGA); await depoYaz(S.acikTema, "1"); };
  const snapHazir = () => b.bekleKosul("typeof lastWeatherRenderSnapshot!=='undefined' && !!lastWeatherRenderSnapshot && !!lastWeatherRenderSnapshot.cache", 90000);
  let acilisNo = 0;
  const ac = async etiket => { acilisNo++; await b.git(base + "?acilis=" + acilisNo + "-" + encodeURIComponent(etiket)); return snapHazir(); };
  const gorunurMu = id => b.ev(`(()=>{const k=document.getElementById(${JSON.stringify(id)});return !!k&&k.classList.contains('gh-gorunur')&&getComputedStyle(k).display!=='none'&&k.getAttribute('aria-hidden')==='false'})()`);
  const gelecekBekle = async (ms = 25000) => { const ok = await b.bekleKosul("document.getElementById('ghGelecekDuyuruKarti').classList.contains('gh-gorunur')", ms); if (ok) await bekle(600); return ok; };
  const gecmisBekle = async (ms = 25000) => { const ok = await b.bekleKosul("document.getElementById('ghGecmisDuyuruKarti').classList.contains('gh-gorunur')", ms); if (ok) await bekle(600); return ok; };
  // "Çıkmamalı": tetik 4 sn + veri beklemesi; 9 sn boyunca hiç görünmemeli.
  const hicCikmadi = async (id, ms = 9000) => { const son = Date.now() + ms; while (Date.now() < son) { if (await gorunurMu(id)) return false; await bekle(250); } return true; };
  const tikla = async sel => {
    await b.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:"nearest"})`);
    await bekle(120);
    const k = await b.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()`);
    if (!(k.w > 0 && k.h > 0)) { console.log("     (tıklanmadı: görünmüyor)", sel); return false; }
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    await bekle(250);
    return true;
  };
  const yakin = (deger, hedef, tol = 120000) => deger !== null && Math.abs(Number(deger) - hedef) <= tol;
  const gorunum = (w, h) => b.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  const cek = async ad => {
    if (!KANIT) return;
    const shot = await b.gonder("Page.captureScreenshot", { format: "png" });
    writeFileSync(`${KANIT}/gelecek-${ONEK}-${ad}.png`, Buffer.from(shot.data, "base64"));
  };
  /* Kart geometrisi (Geçmiş duyuru testiyle aynı ölçüt): konum, görünür alan, düğmeler en üstte,
   * ÜST'te başlık kontrol satırının hemen altı ve hiçbir başlık kontrolüyle kesişmez. */
  const olc = () => b.ev(`(()=>{const k=document.getElementById('ghGelecekDuyuruKarti');const r=k.getBoundingClientRect();const vw=innerWidth,vh=innerHeight;
    const ustte=sel=>{const e=document.querySelector(sel);const q=e.getBoundingClientRect();const x=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);return !!x&&(x===e||e.contains(x))};
    const satir=document.getElementById('ghHistoryButton').parentElement.parentElement;const sa=satir.getBoundingClientRect();
    const kes=q=>Math.min(r.right,q.right)-Math.max(r.left,q.left)>0.5&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>0.5;
    const bas=document.querySelector('header');
    const blok=[...bas.querySelectorAll('a[href],button,select,input')].filter(e=>{const q=e.getBoundingClientRect();return q.width>0&&q.height>0&&q.bottom<=sa.bottom+0.5});
    return {konum:k.dataset.konum,t:r.top,b:r.bottom,cy:r.top+r.height/2,vh,ici:r.left>=0&&r.top>=0&&r.right<=vw+0.5&&r.bottom<=vh+0.5,
      sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,satirAlt:sa.bottom,blokSay:blok.length,
      kesisim:blok.filter(e=>kes(e.getBoundingClientRect())).map(e=>e.id||e.tagName),scrollY:Math.round(scrollY),
      evet:ustte('#ghGelecekDuyuruEvet'),sonra:ustte('#ghGelecekDuyuruSonra'),kapat:ustte('#ghGelecekDuyuruKapat')}})()`);
  const konumDogru = (o, beklenen) => beklenen === "alt" ? o.cy > (2 * o.vh) / 3 : beklenen === "orta" ? Math.abs(o.cy - o.vh / 2) <= 2
    : o.kesisim.length === 0 && o.blokSay >= 7 && (o.scrollY > 0 || Math.abs(o.t - (o.satirAlt + 10)) <= 1);
  const geometri = (et, o, beklenen) => {
    kontrol(`${et}: data-konum=${beklenen} ve doğru yerde`, o.konum === beklenen && konumDogru(o, beklenen),
      JSON.stringify({ konum: o.konum, cy: Math.round(o.cy), vh: o.vh, t: Math.round(o.t), satirAlt: Math.round(o.satirAlt), kesisim: o.kesisim, blok: o.blokSay }));
    kontrol(`${et}: tamamen görünür, yatay taşma yok`, o.ici && o.sw <= o.cw, JSON.stringify(o));
    kontrol(`${et}: Evet / Daha sonra / × tıklanabilir (en üstte)`, o.evet && o.sonra && o.kapat, JSON.stringify({ evet: o.evet, sonra: o.sonra, kapat: o.kapat }));
  };
  kontrol("rehber damgası okundu", Boolean(DAMGA), DAMGA);

  if (hedefArg !== "yerel") {
    // Yayında service worker ilk açılışta yeniden yükleme yapabilir; ısınma açılışı.
    await gorunum(390, 844);
    await b.git(base);
    await snapHazir();
    await bekle(8000);
  }

  // ---- A) 🎃 düğmesi -----------------------------------------------------------------
  console.log("== A. 🎃 düğmesi: yer, bağlantı, başlık satırı, tema, dil");
  await gorunum(390, 844);
  await b.git(base);
  await temizProfil(); await eskiKullanici(); await depoYaz(G.kullanildi, "1"); await depoYaz(H.kullanildi, "1");
  kontrol("A açılış: veri çizildi", await ac("dugme"));
  const dugme = await b.ev(`(()=>{const f=document.getElementById('ghFutureButton'),g=document.getElementById('ghHistoryButton'),dil=document.getElementById('languageSelect').parentElement;if(!f||!g)return null;
    const a=f.getBoundingClientRect(),d=dil.getBoundingClientRect();
    return {href:f.getAttribute('href'),target:f.target,rel:f.rel,dilSolunda:f.nextElementSibling===dil&&a.right<=d.left,ayniSatir:Math.abs((a.top+a.bottom)/2-(d.top+d.bottom)/2)<3,
      w:Math.round(a.width),h:Math.round(a.height),emoji:f.textContent.trim(),aria:f.getAttribute('aria-label'),title:f.title,sinif:f.className===g.className}})()`);
  kontrol("A 🎃 düğmesi var, dil seçicinin hemen solunda, aynı satırda", !!dugme && dugme.dilSolunda && dugme.ayniSatir, JSON.stringify(dugme));
  kontrol("A 🎃 36×36, Geçmiş düğmesiyle aynı görünüm sınıfları", !!dugme && dugme.w === 36 && dugme.h === 36 && dugme.sinif, JSON.stringify(dugme));
  kontrol("A 🎃 bağlantı gelecek sitesi, yeni sekme, noopener", !!dugme && dugme.href === GELECEK && dugme.target === "_blank" && /noopener/.test(dugme.rel) && dugme.emoji === "🎃", JSON.stringify(dugme));
  kontrol("A 🎃 TR etiket", !!dugme && dugme.aria === "Gelecek (Cadılar Bayramı)" && dugme.title === dugme.aria, JSON.stringify(dugme));
  /* Başlık hiçbir genişlikte bozulmamalı (v10.8.73 ölçümü: birim/dil satırı 36 px; alt satırın
   * düğme dizisi Geçmiş · Tema · Konum; "by RoseSun Weather" düğmelerin altına taşmaz). */
  for (const [w, h] of [[320, 640], [340, 720], [360, 740], [375, 812], [390, 844], [412, 915], [430, 932], [768, 1024], [1280, 800]]) {
    await gorunum(w, h);
    await bekle(300);
    const o = await b.ev(`(()=>{const dil=document.getElementById('languageSelect');const satir2=dil.parentElement.parentElement;const ogeler=[...satir2.children].map(e=>({id:e.id||e.className.split(' ')[0],r:e.getBoundingClientRect()}));
      const kes=[];for(let i=0;i<ogeler.length;i++)for(let j=i+1;j<ogeler.length;j++){const a=ogeler[i].r,c=ogeler[j].r;if(Math.min(a.right,c.right)-Math.max(a.left,c.left)>0.5&&Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top)>0.5)kes.push(ogeler[i].id+'×'+ogeler[j].id)}
      const disari=ogeler.filter(e=>e.r.left<0||e.r.right>document.documentElement.clientWidth+0.5).map(e=>e.id);
      const cs=getComputedStyle(dil);const ctx=document.createElement('canvas').getContext('2d');ctx.font=cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;
      const enGenis=Math.max(...[...dil.options].map(x=>ctx.measureText(x.text).width));const ic=dil.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
      const ver=document.getElementById('ghVersionLine').parentElement;const rng=document.createRange();rng.selectNodeContents(ver);const vSag=Math.max(...[...rng.getClientRects()].map(r=>r.right));
      const altDizi=[...document.getElementById('ghHistoryButton').parentElement.children].map(e=>e.id).join(',');
      return {satir2H:Math.round(satir2.getBoundingClientRect().height),kes,disari,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,dilSigar:ic-20>=enGenis,
        bylineTasma:Math.round(vSag-ver.nextElementSibling.getBoundingClientRect().left),altDizi}})()`);
    kontrol(`A ${w}px: birim/dil satırı 36 px (v10.8.73 ile aynı), çakışma/taşma yok, dil metni sığar`, o.satir2H === 36 && o.kes.length === 0 && o.disari.length === 0 && o.sw <= o.cw && o.dilSigar, JSON.stringify(o));
    kontrol(`A ${w}px: alt satır değişmedi (Geçmiş · Tema · Konum), byline taşmıyor`, o.altDizi === "ghHistoryButton,ghThemeDropdownWrapper,locationBtn" && o.bylineTasma <= 0, JSON.stringify(o));
    if (w === 320 || w === 390) await cek(`baslik-${w}`);
  }
  await gorunum(390, 844);
  for (const sema of ["dark", "light"]) {
    await b.ev(`document.querySelector('.gh-scheme-option[data-scheme-choice="${sema}"]')?.click()`);
    await bekle(400);
    const renk = await b.ev(`(()=>{const f=getComputedStyle(document.getElementById('ghFutureButton')),g=getComputedStyle(document.getElementById('ghHistoryButton'));return {f:f.borderTopColor,g:g.borderTopColor,fb:f.backgroundColor,gb:g.backgroundColor,sema:document.documentElement.dataset.scheme||''}})()`);
    kontrol(`A ${sema} temada 🎃 kenar ve zemin rengi Geçmiş düğmesiyle aynı`, renk.f === renk.g && renk.fb === renk.gb, JSON.stringify(renk));
    await cek(`dugme-${sema}`);
  }
  for (const [dil, beklenen] of [["en", "Future (Halloween)"], ["de", "Zukunft (Halloween)"], ["tr", "Gelecek (Cadılar Bayramı)"]]) {
    await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value=${JSON.stringify(dil)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await bekle(500);
    const e = await b.ev("(()=>{const f=document.getElementById('ghFutureButton');return {aria:f.getAttribute('aria-label'),title:f.title}})()");
    kontrol(`A ${dil.toUpperCase()} 🎃 etiketi "${beklenen}"`, e.aria === beklenen && e.title === beklenen, JSON.stringify(e));
  }

  // ---- B) Eski kullanıcı: 3 garanti gösterim, Geçmiş kartı yok; 4. açılışta Geçmiş --------
  console.log("== B. Eski kullanıcı: ALT → ORTA → ÜST, Geçmiş kartı aynı açılışta yok");
  await gorunum(390, 844);
  await temizProfil(); await eskiKullanici();
  for (const [n, beklenen] of [[1, "alt"], [2, "orta"], [3, "ust"]]) {
    kontrol(`B açılış ${n}: veri çizildi`, await ac(`b${n}`));
    const cikti = await gelecekBekle();
    await b.ev("scrollTo(0,0)"); await bekle(200);
    const o = cikti ? await olc() : null;
    kontrol(`B açılış ${n}: Gelecek #${n} göründü, sayaç ${n}`, cikti && (await depo(G.gosterim)) === String(n), String(await depo(G.gosterim)));
    if (o) geometri(`B açılış ${n}`, o, beklenen);
    kontrol(`B açılış ${n}: Geçmiş duyurusu bu açılışta YOK, sayacı ilerlemedi`, (await hicCikmadi("ghGecmisDuyuruKarti", 6000)) && (await depo(H.gosterim)) === null, String(await depo(H.gosterim)));
    await cek(`b${n}-${beklenen}`);
    if (n < 3) {
      await tikla("#ghGelecekDuyuruSonra");
      kontrol(`B açılış ${n}: "Daha sonra" yalnız kapattı (erteleme yok)`, !(await gorunurMu("ghGelecekDuyuruKarti")) && (await depo(G.ertele)) === null, String(await depo(G.ertele)));
    }
  }
  kontrol("B 3. gösterim yanıtsız → en erken ertesi gün", yakin(await depo(G.ertele), Date.now() + GUN), String(await depo(G.ertele)));
  kontrol("B açılış 4: veri çizildi", await ac("b4"));
  kontrol("B açılış 4: Gelecek ertelendi, çıkmadı", await hicCikmadi("ghGelecekDuyuruKarti", 7000));
  kontrol("B açılış 4: sırası gelen Geçmiş duyurusu çıktı (#1)", (await gecmisBekle()) && (await depo(H.gosterim)) === "1", String(await depo(H.gosterim)));
  kontrol("B açılış 4: iki kart aynı anda yok", !((await gorunurMu("ghGelecekDuyuruKarti")) && (await gorunurMu("ghGecmisDuyuruKarti"))));

  // ---- C) "Evet, hemen bak" ---------------------------------------------------------------
  console.log("== C. Evet, hemen bak");
  await temizProfil(); await eskiKullanici();
  kontrol("C açılış: veri çizildi", await ac("c1"));
  kontrol("C Gelecek kartı çıktı", await gelecekBekle());
  const evetHref = await b.ev("document.getElementById('ghGelecekDuyuruEvet').href");
  const onceSekme = sekmeAdresleri.size;
  await tikla("#ghGelecekDuyuruEvet");
  await bekle(1500);
  const yeniAdresler = [...sekmeAdresleri.values()].slice(onceSekme).flat();
  kontrol("C Evet: yeni sekmede gelecek sitesi açıldı", evetHref === GELECEK && yeniAdresler.some(u => u.startsWith(GELECEK)), JSON.stringify({ evetHref, yeniAdresler }));
  kontrol("C Evet: kalıcı bitti, kart kapandı", (await depo(G.kullanildi)) === "1" && !(await gorunurMu("ghGelecekDuyuruKarti")));
  kontrol("C sonraki açılış: veri çizildi", await ac("c2"));
  kontrol("C sonraki açılış: Gelecek yok", await hicCikmadi("ghGelecekDuyuruKarti", 7000));
  kontrol("C sonraki açılış: Geçmiş duyurusu sırasını aldı", await gecmisBekle());

  // ---- D) 🎃 düğmesine tıklama ---------------------------------------------------------------
  console.log("== D. 🎃 düğmesi duyuruyu bitirir");
  await temizProfil(); await eskiKullanici(); await depoYaz(H.kullanildi, "1");
  kontrol("D açılış: veri çizildi", await ac("d1"));
  await b.ev("scrollTo(0,0)");
  await tikla("#ghFutureButton");
  await bekle(800);
  kontrol("D 🎃 tıklandı → gh_future_used=1", (await depo(G.kullanildi)) === "1");
  kontrol("D sonraki açılış: veri çizildi", await ac("d2"));
  kontrol("D sonraki açılış: Gelecek duyurusu yok", await hicCikmadi("ghGelecekDuyuruKarti", 9000));

  // ---- E) Yeni kullanıcı --------------------------------------------------------------------
  console.log("== E. Yeni kullanıcı: önce rehber ve açık tema");
  await temizProfil(); await konumKaydet();
  kontrol("E açılış: veri çizildi", await ac("e1"));
  const rehber = await b.bekleKosul("document.getElementById('ghHelpOverlay').classList.contains('gh-acik')", 15000);
  kontrol("E rehber açıldı; Gelecek ve Geçmiş kartı yok", rehber && !(await gorunurMu("ghGelecekDuyuruKarti")) && !(await gorunurMu("ghGecmisDuyuruKarti")));
  await tikla("#ghHelpOk");
  await b.bekleKosul("document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')", 20000);
  kontrol("E aynı açılışta Gelecek duyurusu çıkmadı, sayaç yok", (await hicCikmadi("ghGelecekDuyuruKarti", 8000)) && (await depo(G.gosterim)) === null);

  // ---- F) 3. gösterimde × → 3 gün ------------------------------------------------------------
  console.log("== F. 3. gösterimde ×");
  await temizProfil(); await eskiKullanici(); await depoYaz(G.gosterim, "2");
  kontrol("F açılış: veri çizildi", await ac("f1"));
  kontrol("F 3. gösterim ÜST'te çıktı", (await gelecekBekle()) && (await b.ev("document.getElementById('ghGelecekDuyuruKarti').dataset.konum")) === "ust");
  await tikla("#ghGelecekDuyuruKapat");
  kontrol("F × → kart kapandı, 3 gün ertelendi", !(await gorunurMu("ghGelecekDuyuruKarti")) && yakin(await depo(G.ertele), Date.now() + 3 * GUN), String(await depo(G.ertele)));

  // ---- G) EN/DE kart ve kılavuz ---------------------------------------------------------------
  console.log("== G. EN/DE metinler");
  for (const [dil, baslik, evet, kilavuz] of [
    ["en", "What will the weather be like on the day you die? Want to see?", "Yes, show me", "Future (Halloween): With the 🎃 button"],
    ["de", "Wie wird das Wetter an deinem Todestag sein? Möchtest du es sehen?", "Ja, zeig es mir", "Zukunft (Halloween): Mit der 🎃-Taste"]]) {
    await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value=${JSON.stringify(dil)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await bekle(600);
    const m = await b.ev(`(()=>({baslik:document.querySelector('#ghGelecekDuyuruBaslik [data-gh-i18n]').textContent.trim(),evet:document.getElementById('ghGelecekDuyuruEvet').textContent.trim(),
      kapat:document.getElementById('ghGelecekDuyuruKapat').getAttribute('aria-label'),kilavuz:[...document.querySelectorAll('#ghHelpCard p')].map(p=>p.textContent).find(t=>t.includes('🎃'))||''}))()`);
    kontrol(`G ${dil.toUpperCase()} kart başlığı, Evet ve kapat etiketi`, m.baslik === baslik && m.evet === evet && m.kapat && m.kapat !== "Kapat", JSON.stringify(m));
    kontrol(`G ${dil.toUpperCase()} kılavuz maddesi çevrildi`, m.kilavuz.startsWith(kilavuz) && !/[çğışÇĞİŞ]/.test(m.kilavuz), m.kilavuz);
  }
} finally {
  b.kapat();
  if (server) server.close();
}
console.log(`\nana-uygulama-gelecek (${ONEK}): ${gecen} gecti, ${kalan} kaldi`);
process.exit(kalan ? 1 : 0);
