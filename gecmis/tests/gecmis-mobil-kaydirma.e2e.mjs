/* Geçmiş — mobil "Göster → sonuca yumuşak kaydırma" ve "En üste dön" kilidi
 * (gerçek Chrome, GERÇEK dokunma/tuş olayları; arşiv yanıtı CDP ile fixture'dan ve
 * GECİKTİRİLEREK verilir — kör kaydırma o bekleme penceresinde yakalanır).
 *  A) 390×844 telefon: açılışta kaydırma yok, düğme gizli; konum + tarih → Göster;
 *     yanıt beklenirken sayfa KIPIRDAMAZ; sonuç DOM'a yazıldıktan SONRA çok adımlı
 *     (yumuşak) ve 1 sn'den kısa kaydırma; kart üstü ekran kenarından ~12 px aşağıda.
 *  B) En üste dön: 320 px eşiğinin altında gizli, üstünde görünür; sağ alt köşe;
 *     dokununca yumuşakça 0'a, tepede yeniden gizli; altbilgi metni/bağlantılarını örtmez.
 *  C) Art arda farklı tarihler, önbellekten anında gelen sonuç, çift basış yarışı,
 *     hata → görünür hata kutusu → Tekrar dene. window 'scroll' dinleyici sayısı sabit;
 *     boşta requestAnimationFrame çağrısı 0.
 *  D) Açılıştaki otomatik yükleme, aramadan konum seçimi ve takvimden seçim KAYDIRMAZ
 *     (takvim → elle düzeltme akışı formda kalır; ardından Göster kaydırır);
 *     reduced-motion'da kaydırma anında.
 *  E) Yön değişimi: yatay 844×390 geniş kırılımda (min-width: 720px) kaydırma yok, düğme
 *     çalışır; dikeye dönünce yine kayar.
 *  F) Masaüstü 1280×900: Göster sonrası kaydırma YOK (mevcut davranış).
 *  G) Görünüm ana uygulamanın #ghScrollTop CSS'iyle birebir (kaynak karşılaştırması).
 * Çalıştır: node gecmis/tests/gecmis-mobil-kaydirma.e2e.mjs [yerel|https://gecmis.rosesunweather.com/] [kanit-dizini]
 * Hava verisi bu testin konusu değildir; fixture'lar yalnız sonuç kartını çizdirmek içindir. */
import { readFileSync, writeFileSync } from "node:fs";
import { tarayiciBaslat, yerelSunucu } from "./lib/tarayici.mjs";

const hedefArg = process.argv[2] || "yerel";
const KANIT = process.argv[3] || null;
const bekle = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0, kalan = 0;
const kayit = [];
const olcum = {};
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 600) });
};
const bolum = ad => console.log(`\n== ${ad}`);

// İsteğin start_date'i (seçilen gün − 1) → fixture. Konum Bandırma (Europe/Istanbul);
// her fixture o yerel günü tamamen kapsar.
const FIXTURE = {
  "1986-02-05": "bandirma-1986-02-06",
  "2024-03-09": "newyork-2024-03-10-dst",
  "2024-11-02": "newyork-2024-11-03-dst",
  "2020-01-09": "mcmurdo-2020-01-10-polar"
};
const fixture = ad => readFileSync(new URL(`./fixtures/${ad}.json`, import.meta.url));
const GEOCODING = JSON.stringify({ results: [{ id: 750268, name: "Bandırma", latitude: 40.35222, longitude: 27.97667, timezone: "Europe/Istanbul", country_code: "TR", country: "Türkiye", admin1: "Balıkesir" }] });
const BANDIRMA = "#v=1&lat=40.3522&lon=27.9767&name=Band%C4%B1rma%2C%20Bal%C4%B1kesir&tz=Europe%2FIstanbul&src=manual&lang=tr";
const ESIK = 320;
const UST_BOSLUK = 12;

let server = null;
let BASE = hedefArg;
if (hedefArg === "yerel") {
  server = await yerelSunucu();
  BASE = `http://127.0.0.1:${server.address().port}/`;
}
const ORIGIN = new URL(BASE).origin;

/* ---- G) Kaynak eşliği: tarayıcı gerektirmez --------------------------------- */
bolum("G) Görünüm ana uygulamanın #ghScrollTop kuralıyla aynı");
{
  const kural = (css, secici) => {
    const i = css.indexOf(secici + " {");
    if (i < 0) return null;
    const govde = css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i));
    return new Map(govde.split(";").map(s => s.trim()).filter(Boolean).map(s => {
      const k = s.indexOf(":");
      return [s.slice(0, k).trim(), s.slice(k + 1).trim().replace(/\s+/g, " ")];
    }));
  };
  const ana = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const gecmis = readFileSync(new URL("../history.css", import.meta.url), "utf8");
  const a = kural(ana, "#ghScrollTop"), g = kural(gecmis, "#ghScrollTop");
  // z-index sayfanın kendi katman düzenine göre seçilir (ana: 9997, yardım penceresinin altı;
  // Geçmiş: 25, bildirimin altı). Diğer her bildirim birebir olmalı.
  const farkli = a && g ? [...a].filter(([k, v]) => k !== "z-index" && g.get(k) !== v).map(([k, v]) => `${k}: ana=${v} geçmiş=${g.get(k)}`) : ["kural yok"];
  kontrol("ana uygulamanın #ghScrollTop bildirimlerinin hepsi Geçmiş'te aynı değerle var", farkli.length === 0, farkli.join(" | "));
  for (const sec of ["#ghScrollTop.gh-gorunur", "#ghScrollTop:hover, #ghScrollTop:focus-visible", 'html[data-scheme="light"] #ghScrollTop']) {
    const x = kural(ana, sec), y = kural(gecmis, sec);
    kontrol(`"${sec}" kuralı aynı`, x && y && JSON.stringify([...x]) === JSON.stringify([...y]), `${JSON.stringify(x && [...x])} ≠ ${JSON.stringify(y && [...y])}`);
  }
}

const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Emulation.setLocaleOverride", { locale: "tr-TR" });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });

  /* Arşiv yanıtı: fixture + gecikme. `dusur` açıkken istek ağ hatasıyla düşer. */
  let gecikme = 700;
  const ozelGecikme = {};
  let dusur = false;
  const istekler = [];
  await b.gonder("Fetch.enable", { patterns: [{ urlPattern: "*archive-api.open-meteo.com*" }, { urlPattern: "*geocoding-api.open-meteo.com*" }] });
  b.on("Fetch.requestPaused", async p => {
    const u = new URL(p.request.url);
    const fulfill = (status, body) => b.gonder("Fetch.fulfillRequest", {
      requestId: p.requestId, responseCode: status,
      responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }],
      body: Buffer.from(body).toString("base64")
    }).catch(() => {}); // iptal edilmiş istek: kimliği artık yok
    if (u.hostname.startsWith("geocoding")) { await bekle(150); return fulfill(200, GEOCODING); }
    const bas = u.searchParams.get("start_date");
    istekler.push(bas);
    await bekle(ozelGecikme[bas] ?? gecikme);
    if (dusur) return b.gonder("Fetch.failRequest", { requestId: p.requestId, errorReason: "InternetDisconnected" }).catch(() => {});
    return FIXTURE[bas] ? fulfill(200, fixture(FIXTURE[bas])) : fulfill(500, "{}");
  });

  /* Sayfa başında: kaydırma/çizim kaydı ve rAF sayacı (uygulamadan ÖNCE kurulur). */
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__kayit = { scroll: [], cizim: [] };
    addEventListener("scroll", () => __kayit.scroll.push([performance.now(), scrollY]), { passive: true });
    window.__raf = 0;
    const _raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => { window.__raf++; return _raf(cb); };
    document.addEventListener("DOMContentLoaded", () => {
      const r = document.getElementById("result"), s = document.getElementById("statusArea");
      new MutationObserver(() => __kayit.cizim.push([performance.now(), r.hidden ? "gizli" : "sonuc"]))
        .observe(r, { attributes: true, attributeFilter: ["hidden"] });
      new MutationObserver(() => {
        const k = s.querySelector(".status-box");
        __kayit.cizim.push([performance.now(), k ? (k.classList.contains("is-error") ? "hata" : "yukleniyor") : "bos"]);
      }).observe(s, { childList: true });
    });
  ` });

  let dokunma = true;
  const merkez = sel => b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const tikla = async sel => {
    const k = await merkez(sel);
    if (!k) { kontrol(`dokunulacak öğe var: ${sel}`, false, "öğe yok"); return; }
    if (dokunma) {
      await b.gonder("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: k.x, y: k.y }] });
      await b.gonder("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    }
  };
  const yaz = async metin => {
    for (const ch of metin) {
      await b.gonder("Input.dispatchKeyEvent", { type: "keyDown", key: ch, code: "Digit" + ch, text: ch, unmodifiedText: ch, windowsVirtualKeyCode: 48 + Number(ch) });
      await b.gonder("Input.dispatchKeyEvent", { type: "keyUp", key: ch, code: "Digit" + ch, windowsVirtualKeyCode: 48 + Number(ch) });
    }
  };
  /* Kullanıcı gibi: Göster/kutu ekranda değilse önce oraya (anında) kaydırılır. */
  const gorunurYap = sel => b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=e.getBoundingClientRect();
    if(r.top<0||r.bottom>innerHeight) window.scrollTo({top:Math.max(0,scrollY+r.top-innerHeight/2),behavior:"instant"});return scrollY})()`);
  const tarihYaz = async iso => {
    const [y, m, d] = iso.split("-");
    await gorunurYap("#dayInput");
    await tikla("#dayInput"); await yaz(d);
    await tikla("#monthInput"); await yaz(m);
    await tikla("#yearInput"); await yaz(y);
    return b.ev("[yearInput.value, monthInput.value, dayInput.value].join('-')");
  };
  const sonucBekle = iso => b.bekleKosul(`!document.getElementById('result').hidden && __gecmis.snapshot().model && __gecmis.snapshot().model.dateIso===${JSON.stringify(iso)}`, 20000);
  // Kaydırma bitti: son kaydırma olayından 300 ms geçti (hiç kaydırma yoksa 300 ms bekler).
  const durmaBekle = (ms = 3000) => b.ev(`new Promise(res=>{const bas=performance.now();const t=()=>{const s=__kayit.scroll;const son=s.length?Math.max(s[s.length-1][0],bas):bas;
    if(performance.now()-son>300)return res(true);if(performance.now()-bas>${ms})return res(false);setTimeout(t,40)};t()})`);
  // Testin kendi anlık scrollTo'sunun olayı bir sonraki karede gelir; kayıt sıfırlanmadan
  // önce iki kare beklenir ki o olay yeni ölçüme sızmasın.
  const kaydiYaz = () => b.ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{__kayit.scroll.length=0;__kayit.cizim.length=0;r(performance.now())})))");
  const yerlesim = () => b.ev(`(()=>{const r=document.getElementById('result').getBoundingClientRect();const h=document.getElementById('resultPlace');const hr=h?h.getBoundingClientRect():null;
    const s=document.getElementById('statusArea').getBoundingClientRect();
    return {y:Math.round(scrollY),ust:Math.round(r.top*10)/10,baslikUst:hr&&Math.round(hr.top),baslikAlt:hr&&Math.round(hr.bottom),ih:innerHeight,
      maks:Math.round(document.documentElement.scrollHeight-innerHeight),durumUst:Math.round(s.top),durumAlt:Math.round(s.bottom),durumYuk:Math.round(s.height),
      tarih:(document.querySelector('.result-date')||{}).textContent||''}})()`);
  const dugme = () => b.ev(`(()=>{const e=document.getElementById('ghScrollTop');if(!e)return {yok:true};const cs=getComputedStyle(e);const r=e.getBoundingClientRect();
    return {sinif:e.classList.contains('gh-gorunur'),opak:+cs.opacity,gor:cs.visibility,poz:cs.position,l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,
      iw:document.documentElement.clientWidth,ih:innerHeight,etiket:e.getAttribute('aria-label'),baslik:e.title,tip:e.type,ikon:!!e.querySelector('i.bi.bi-arrow-up[aria-hidden="true"]'),
      ikonFont:getComputedStyle(e.querySelector('i'),'::before').fontFamily,ikonGen:Math.round(e.querySelector('i').getBoundingClientRect().width)}})()`);
  const dinleyiciSayisi = async () => {
    const w = await b.gonder("Runtime.evaluate", { expression: "window", objectGroup: "dinleyici" });
    const l = await b.gonder("DOMDebugger.getEventListeners", { objectId: w.result.objectId });
    await b.gonder("Runtime.releaseObjectGroup", { objectGroup: "dinleyici" });
    return l.listeners.filter(x => x.type === "scroll").length;
  };
  const temizAc = async (hash, { w = 390, h = 844, mobil = true, yon = null } = {}) => {
    await b.gonder("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await b.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: mobil, ...(yon ? { screenOrientation: yon } : {}) });
    await b.gonder("Emulation.setTouchEmulationEnabled", { enabled: mobil, maxTouchPoints: mobil ? 5 : 1 });
    dokunma = mobil;
    await b.git(BASE + "?t=" + Date.now() + hash);
    await b.bekleKosul("window.__gecmis && window.__gecmis.version && window.__kayit", 15000);
    await bekle(200);
  };
  // ERR_INTERNET_DISCONNECTED: C bölümündeki hata vakasında testin BİLEREK düşürdüğü istek.
  const hataYok = ad => {
    const h = b.hatalar.filter(x => !/favicon|ERR_INTERNET_DISCONNECTED/.test(x));
    kontrol(`${ad}: JS/console hatası yok`, h.length === 0, JSON.stringify(h.slice(0, 4)));
  };

  /* Göster'e dokun → sonucu bekle → kaydırma bitsin → ölç. */
  async function goster(iso, { eylem = null } = {}) {
    if (!eylem) await gorunurYap("#showButton");
    const y0 = await b.ev("scrollY");
    const t0 = await kaydiYaz();
    await (eylem ? eylem() : tikla("#showButton"));
    await bekle(Math.min(300, Math.max(0, gecikme - 300)));
    const ara = await b.ev(`({y:scrollY,olay:__kayit.scroll.length,sonuc:!document.getElementById('result').hidden})`);
    const geldi = await sonucBekle(iso);
    await durmaBekle();
    const a = await b.ev(`(()=>{const s=__kayit.scroll, c=__kayit.cizim;const cz=(c.find(x=>x[1]==="sonuc")||[])[0]??null;
      return {olay:s.length,farkliKonum:new Set(s.map(x=>Math.round(x[1]))).size,cizimdenOnce:cz===null?s.length:s.filter(x=>x[0]<cz).length,
      ilkKaydirmaMs:s.length&&cz!==null?Math.round(s[0][0]-cz):null,sureMs:s.length?Math.round(s[s.length-1][0]-s[0][0]):0,
      cizimMs:cz!==null?Math.round(cz-${t0}):null}})()`);
    return { y0, ara, geldi, a, son: await yerlesim() };
  }
  function hizaKontrol(ad, r) {
    const { son } = r;
    // Sayfa sonu kırpması yoksa kart üstü 12 px'te; kırpıldıysa sayfa en altta ve başlık yine ekranda.
    const hizali = Math.abs(son.ust - UST_BOSLUK) <= 1.5 || (son.y >= son.maks - 1 && son.ust > UST_BOSLUK);
    kontrol(`${ad}: kart üstü ekran kenarından ${UST_BOSLUK} px aşağıda (yapışmıyor, kesilmiyor)`, hizali, JSON.stringify(son));
    kontrol(`${ad}: kart başlığı (yer adı) tamamen ekranda`, son.baslikUst >= UST_BOSLUK && son.baslikAlt <= son.ih, JSON.stringify(son));
  }

  /* ================= A) Telefon: ilk akış ================= */
  bolum("A) 390×844 telefon — açılış, konum + tarih, Göster → yumuşak kaydırma");
  await temizAc(BANDIRMA);
  const acilis = await b.ev("({y:scrollY,sonuc:!document.getElementById('result').hidden,istek:__gecmis.snapshot().requestSeq})");
  kontrol("açılış: sayfa tepede, sonuç yok, istek yok (tarih boş)", acilis.y === 0 && !acilis.sonuc && acilis.istek === 0, JSON.stringify(acilis));
  const d0 = await dugme();
  kontrol("açılış: en üste dön düğmesi var ama gizli (opaklık 0, visibility hidden)", d0 && !d0.sinif && d0.opak === 0 && d0.gor === "hidden", JSON.stringify(d0));
  const dinleyici0 = await dinleyiciSayisi();
  kontrol("window 'scroll' dinleyicisi: uygulamanın tek dinleyicisi + test kaydedicisi = 2", dinleyici0 === 2, String(dinleyici0));
  const yazilan = await tarihYaz("1986-02-06");
  kontrol("tarih kutuları dokunma + tuşla dolduruldu", yazilan === "1986-02-06", yazilan);
  const r1 = await goster("1986-02-06");
  olcum.ilk = r1;
  console.log(`     Göster: y0=${r1.y0} → çizim ${r1.a.cizimMs} ms sonra; kaydırma ${r1.a.ilkKaydirmaMs} ms sonra başladı, ${r1.a.sureMs} ms sürdü, ${r1.a.farkliKonum} ara konum; son y=${r1.son.y}, kart üstü ${r1.son.ust} px`);
  kontrol("yanıt beklenirken sayfa kıpırdamadı (kör kaydırma yok)", r1.ara.olay === 0 && r1.ara.y === r1.y0 && !r1.ara.sonuc, JSON.stringify(r1.ara));
  kontrol("sonuç geldi (1986-02-06)", r1.geldi && /1986/.test(r1.son.tarih), r1.son.tarih);
  kontrol("kaydırma sonuç DOM'a yazıldıktan SONRA başladı", r1.a.olay > 0 && r1.a.cizimdenOnce === 0 && r1.a.ilkKaydirmaMs >= 0, JSON.stringify(r1.a));
  kontrol("kaydırma yumuşak: en az 5 ara konum (tek sıçrama değil)", r1.a.farkliKonum >= 5, JSON.stringify(r1.a));
  kontrol("kaydırma gereğinden uzun değil (< 1000 ms) ve hemen başladı (< 100 ms)", r1.a.sureMs < 1000 && r1.a.ilkKaydirmaMs < 100, JSON.stringify(r1.a));
  hizaKontrol("ilk Göster", r1);
  if (KANIT) await b.ekranGoruntusu(`${KANIT}/kaydirma-390-sonuc.png`).catch(() => {});
  if (KANIT) await b.gonder("Page.captureScreenshot", { format: "png" }).then(s => writeFileSync(`${KANIT}/kaydirma-390-ekran.png`, Buffer.from(s.data, "base64")));

  /* ================= B) En üste dön ================= */
  bolum("B) En üste dön düğmesi");
  await bekle(350); // .25 s solma geçişi
  const d1 = await dugme();
  olcum.dugme = d1;
  kontrol(`kaydırma ${ESIK} px'i geçince düğme görünür (sınıf + opaklık .72 + visible)`, d1.sinif && Math.abs(d1.opak - 0.72) < 0.01 && d1.gor === "visible", JSON.stringify(d1));
  kontrol("düğme sağ alt köşede: sabit, 42×42, sağdan ve alttan 14 px", d1.poz === "fixed" && d1.w === 42 && d1.h === 42 && Math.abs(d1.iw - d1.r - 14) <= 0.5 && Math.abs(d1.ih - d1.b - 14) <= 0.5, JSON.stringify(d1));
  kontrol("erişilebilirlik: type=button, aria-label ve title 'En üste dön', ikon aria-hidden", d1.tip === "button" && d1.etiket === "En üste dön" && d1.baslik === "En üste dön" && d1.ikon, JSON.stringify(d1));
  kontrol("ok ikonu gömülü ikon fontundan çiziliyor", /bootstrap-icons/.test(d1.ikonFont) && d1.ikonGen > 8, JSON.stringify(d1));
  // Sayfa sonunda altbilgi metni ve hiçbir bağlantı/düğme düğmenin altında kalmamalı.
  // Canlıda sürüm satırına build damgası eklenir (yerelde yok); en uzun biçim yazılarak
  // ölçülür (06.10.2026: 390 px'te damgalı satır düğmenin altında kalıyordu).
  const ortuOlc = () => b.ev(`(()=>{const e0=document.getElementById('ghScrollTop');if(!e0)return {bulgu:['düğme yok']};const d=e0.getBoundingClientRect();
    const kes=r=>r.width>0&&r.height>0&&Math.min(r.right,d.right)-Math.max(r.left,d.left)>0.5&&Math.min(r.bottom,d.bottom)-Math.max(r.top,d.top)>0.5;
    const bulgu=[];for(const sel of ['.footer-tagline','.footer-meta','.attribution-line','.info-card p']){for(const e of document.querySelectorAll(sel)){const rg=document.createRange();rg.selectNodeContents(e);for(const r of rg.getClientRects())if(kes(r))bulgu.push(sel)}}
    for(const e of document.querySelectorAll('a,button,select,input,summary')){if(e.id==='ghScrollTop'||e.closest('#ghScrollTop'))continue;for(const r of e.getClientRects())if(kes(r))bulgu.push(e.tagName+'#'+e.id+'.'+e.className)}
    const m=document.querySelector('.footer-meta').getBoundingClientRect();
    return {bulgu:[...new Set(bulgu)],gor:getComputedStyle(e0).visibility,d:{l:d.left,t:d.top,r:d.right,b:d.bottom},meta:{l:Math.round(m.left),r:Math.round(m.right),b:Math.round(m.bottom)}}})()`);
  const dil = l => b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value=${JSON.stringify(l)};s.dispatchEvent(new Event('change'))})()`);
  const ortuBulgu = [];
  for (const l of ["tr", "en", "de"]) {
    await dil(l);
    await b.ev("document.getElementById('versionLine').textContent='Geçmiş v1.1.0 · TEST · 0123456789ab-kirli'");
    for (const w of [320, 360, 375, 384, 390, 412, 430, 480, 600, 700]) {
      await b.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: 844, deviceScaleFactor: 1, mobile: true });
      await b.ev("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})");
      await bekle(400);
      const o = await ortuOlc();
      if (o.bulgu.length || o.gor !== "visible") ortuBulgu.push({ l, w, ...o });
    }
  }
  await dil("tr");
  await b.gonder("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await b.ev("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})");
  await bekle(400);
  olcum.altbilgiOrtusme = ortuBulgu;
  if (KANIT) await b.gonder("Page.captureScreenshot", { format: "png" }).then(s => writeFileSync(`${KANIT}/kaydirma-390-sayfa-sonu.png`, Buffer.from(s.data, "base64")));
  kontrol("sayfa sonunda düğme görünür ve altbilgi/kaynak metnini, hiçbir bağlantı/düğmeyi örtmüyor (TR/EN/DE × 10 genişlik, uzun sürüm satırı)", ortuBulgu.length === 0, JSON.stringify(ortuBulgu.slice(0, 4)));
  const yatay = await b.ev("({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth})");
  kontrol("yatay sayfa taşması yok", yatay.sw <= yatay.cw, JSON.stringify(yatay));
  // Düğme yerleşimi etkilemez: gizlenince sayfa yüksekliği değişmiyor.
  const yukseklik = await b.ev("(()=>{const e=document.getElementById('ghScrollTop');if(!e)return {a:0,b:1};const a=document.documentElement.scrollHeight;e.style.display='none';const b2=document.documentElement.scrollHeight;e.style.display='';return {a,b:b2}})()");
  kontrol("düğme yerleşime katılmıyor (layout shift yok)", yukseklik.a === yukseklik.b, JSON.stringify(yukseklik));
  await kaydiYaz();
  const ustY = await b.ev("scrollY");
  await tikla("#ghScrollTop");
  await durmaBekle();
  const ust = await b.ev(`(()=>{const s=__kayit.scroll;return {y:scrollY,olay:s.length,farkliKonum:new Set(s.map(x=>Math.round(x[1]))).size,sureMs:s.length?Math.round(s[s.length-1][0]-s[0][0]):0}})()`);
  olcum.ustDon = { baslangic: ustY, ...ust };
  console.log(`     En üste dön: y ${ustY} → ${ust.y}, ${ust.sureMs} ms, ${ust.farkliKonum} ara konum`);
  kontrol("dokununca sayfanın en üstüne döndü (scrollY 0)", ust.y === 0, JSON.stringify(ust));
  kontrol("dönüş yumuşak (≥ 5 ara konum) ve 1200 ms'den kısa", ust.farkliKonum >= 5 && ust.sureMs < 1200, JSON.stringify(ust));
  await bekle(350);
  const d2 = await dugme();
  kontrol("tepede düğme yeniden gizli (sınıf yok, visibility hidden)", !d2.sinif && d2.gor === "hidden", JSON.stringify(d2));
  // Eşik çevresinde titreme yok: 300 ↔ 340 arası her kaydırmada durum eşiğe göre tek anlamlı.
  const esik = [];
  for (const y of [300, 321, 319, 340, 300, 400, 0]) {
    await b.ev(`window.scrollTo({top:${y},behavior:'instant'})`);
    await bekle(60);
    esik.push(await b.ev(`[scrollY, !!document.getElementById('ghScrollTop')?.classList.contains('gh-gorunur')]`));
  }
  kontrol(`eşik kararı tutarlı: görünür ⇔ scrollY > ${ESIK}`, esik.every(([y, g]) => g === y > ESIK), JSON.stringify(esik));
  hataYok("A+B");

  /* ================= C) Tekrarlı kullanım ================= */
  bolum("C) Farklı tarihlerle art arda Göster, önbellek, yarış, hata");
  for (const iso of ["2024-03-10", "2024-11-03", "2020-01-10"]) {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await tarihYaz(iso);
    const r = await goster(iso);
    olcum[`goster-${iso}`] = r;
    console.log(`     ${iso}: kaydırma ${r.a.sureMs} ms, ${r.a.farkliKonum} ara konum, kart üstü ${r.son.ust} px`);
    kontrol(`${iso}: bekleme sırasında kıpırdama yok, sonuç sonrası yumuşak kaydırma`, r.ara.olay === 0 && r.a.cizimdenOnce === 0 && r.a.farkliKonum >= 5, JSON.stringify({ ara: r.ara, a: r.a }));
    hizaKontrol(iso, r);
  }
  // Aynı tarihe yeniden Göster: yanıt bellek içi önbellekten anında gelir; kaydırma yine çizimden sonra.
  {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await tarihYaz("1986-02-06");
    const r = await goster("1986-02-06");
    olcum.onbellek = r;
    kontrol("önbellekten anında gelen sonuç: kaydırma yine çizimden sonra ve yumuşak", r.geldi && r.a.cizimMs < 200 && r.a.cizimdenOnce === 0 && r.a.farkliKonum >= 5, JSON.stringify(r.a));
    hizaKontrol("önbellek", r);
  }
  // Çift basış: ilk istek yavaş, ikinci hızlı → yalnız son sonuç, tek kaydırma, hata yok.
  {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await b.ev("sessionStorage.clear()");
    // Önbelleğe takılmasın diye yeni sayfa: aynı tarihler bellek içi önbellekte.
    await temizAc(BANDIRMA);
    ozelGecikme["2024-03-09"] = 1500;
    ozelGecikme["2024-11-02"] = 300;
    await tarihYaz("2024-03-10");
    await gorunurYap("#showButton");
    const y0 = await b.ev("scrollY");
    await kaydiYaz();
    await tikla("#showButton");
    await bekle(100);
    await tarihYaz("2024-11-03");
    const y1 = await b.ev("scrollY");
    await tikla("#showButton");
    const geldi = await sonucBekle("2024-11-03");
    await durmaBekle();
    await bekle(1700); // yavaş (iptal edilmiş) ilk yanıtın düşeceği an geçsin
    const son = await yerlesim();
    const snap = await b.ev("__gecmis.snapshot().model.dateIso");
    const kayitlar = await b.ev("__kayit.cizim.filter(x=>x[1]==='sonuc').length");
    olcum.yaris = { y0, y1, son, snap, sonucCizimi: kayitlar };
    kontrol("çift basış: ekranda yalnız son tarih (2024-11-03), sonuç bir kez çizildi", geldi && snap === "2024-11-03" && kayitlar === 1 && /2024/.test(son.tarih), JSON.stringify(olcum.yaris));
    kontrol("çift basış: son kaydırma doğru karta hizalı, geç gelen eski yanıt sayfayı oynatmadı", Math.abs(son.ust - UST_BOSLUK) <= 1.5, JSON.stringify(son));
    delete ozelGecikme["2024-03-09"]; delete ozelGecikme["2024-11-02"];
  }
  // Hata: ağ düşer → hata kutusu tamamen görünür → Tekrar dene → sonuca kayar.
  {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    dusur = true;
    await tarihYaz("1986-02-06");
    await gorunurYap("#showButton");
    await kaydiYaz();
    await tikla("#showButton");
    const hataGeldi = await b.bekleKosul("!!document.querySelector('#statusArea .status-box.is-error')", 15000);
    await durmaBekle();
    const h = await yerlesim();
    olcum.hata = h;
    kontrol("hata: hata kutusu çizildi ve ekranda tamamen görünür", hataGeldi && h.durumUst >= 0 && h.durumAlt <= h.ih, JSON.stringify(h));
    dusur = false;
    await kaydiYaz();
    await tikla("#statusArea .status-box.is-error button");
    const geldi = await sonucBekle("1986-02-06");
    await durmaBekle();
    const s = await yerlesim();
    const a = await b.ev(`(()=>{const s=__kayit.scroll;return {olay:s.length,farkliKonum:new Set(s.map(x=>Math.round(x[1]))).size}})()`);
    olcum.tekrarDene = { s, a };
    kontrol("Tekrar dene: sonuç geldi ve kart üstü hizalandı", geldi && Math.abs(s.ust - UST_BOSLUK) <= 1.5, JSON.stringify({ s, a }));
  }
  const dinleyici1 = await dinleyiciSayisi();
  kontrol("art arda sorgulardan sonra window 'scroll' dinleyici sayısı değişmedi (sızıntı/çiftleme yok)", dinleyici1 === 2, String(dinleyici1));
  await b.ev("window.scrollTo({top:900,behavior:'instant'})");
  await bekle(300);
  const raf0 = await b.ev("__raf");
  await bekle(1000);
  const raf1 = await b.ev("__raf");
  kontrol("boşta requestAnimationFrame çağrısı yok (sonsuz rAF döngüsü yok)", raf1 === raf0, `${raf0} → ${raf1}`);
  hataYok("C");

  /* ================= D) Kaydırmaması gereken yollar + reduced-motion ================= */
  bolum("D) Açılış otomatik yüklemesi, konum seçimi ve takvim kaydırmaz; reduced-motion");
  await temizAc(BANDIRMA + "&date=1986-02-06");
  const oto = await sonucBekle("1986-02-06");
  await durmaBekle();
  const otoY = await b.ev("({y:scrollY,olay:__kayit.scroll.length})");
  kontrol("paylaşım/geri dönüş bağlantısıyla açılış: sonuç yüklendi, sayfa tepede kaldı", oto && otoY.y === 0 && otoY.olay === 0, JSON.stringify(otoY));
  {
    // Konum aramadan seçilir; tarih geçerli olduğu için uygulama kendiliğinden yükler.
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await kaydiYaz();
    await tikla("#searchInput");
    for (const ch of "Bandırma") await b.gonder("Input.insertText", { text: ch });
    const liste = await b.bekleKosul("!document.getElementById('searchResults').hidden && document.querySelectorAll('#searchResults .result-option').length>0", 8000);
    const seq0 = await b.ev("__gecmis.snapshot().requestSeq");
    if (liste) await tikla("#searchResults .result-option");
    const yuklendi = await b.bekleKosul(`__gecmis.snapshot().requestSeq>${seq0} && !document.getElementById('result').hidden`, 15000);
    await durmaBekle();
    const k = await b.ev("({y:scrollY,olay:__kayit.scroll.length})");
    kontrol("aramadan konum seçimi: sonuç yenilendi ama sayfa kaydırılmadı (kullanıcı tarih alanına devam edebilir)", liste && yuklendi && k.y === 0 && k.olay === 0, JSON.stringify({ liste, yuklendi, ...k }));
  }
  {
    // Takvimden seçim yükler ama kaydırmaz (native pencere headless'ta açılamaz; uygulamanın
    // dinlediği change olayı verilir). Form ekranda kalır, kutuya elle yazılabilir; Göster kaydırır.
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    const r = await goster("2024-11-03", { eylem: () => b.ev("(()=>{const n=document.getElementById('nativeDate');n.value='2024-11-03';n.dispatchEvent(new Event('change'))})()") });
    olcum.takvim = r;
    const gun = await b.ev("(()=>{const r=document.getElementById('dayInput').getBoundingClientRect();return {ust:Math.round(r.top),alt:Math.round(r.bottom),ih:innerHeight}})()");
    kontrol("takvimden seçim: sonuç yüklendi, sayfa kaydırılmadı, tarih kutuları ekranda", r.geldi && r.a.olay === 0 && r.son.y === r.y0 && gun.ust >= 0 && gun.alt <= gun.ih, JSON.stringify({ a: r.a, y0: r.y0, y: r.son.y, gun }));
    const r2 = await goster("2024-11-03");
    kontrol("takvim sonrası Göster: sonuca yumuşakça kaydı", r2.a.cizimdenOnce === 0 && r2.a.farkliKonum >= 5, JSON.stringify(r2.a));
    hizaKontrol("takvim → Göster", r2);
  }
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await tarihYaz("2024-03-10");
    const r = await goster("2024-03-10");
    olcum.azaltilmisHareket = r;
    kontrol("reduced-motion: kaydırma anında (en çok 2 konum), yine sonuçtan sonra", r.a.farkliKonum <= 2 && r.a.olay > 0 && r.a.cizimdenOnce === 0, JSON.stringify(r.a));
    hizaKontrol("reduced-motion", r);
    await bekle(300);
    await kaydiYaz();
    await tikla("#ghScrollTop");
    await durmaBekle();
    const u = await b.ev(`(()=>{const s=__kayit.scroll;return {y:scrollY,farkliKonum:new Set(s.map(x=>Math.round(x[1]))).size}})()`);
    kontrol("reduced-motion: en üste dön anında", u.y === 0 && u.farkliKonum <= 2, JSON.stringify(u));
  }
  await b.gonder("Emulation.setEmulatedMedia", { features: [] });
  hataYok("D");

  /* ================= E) Yön değişimi ================= */
  bolum("E) Yön değişimi (dikey 390×844 ↔ yatay 844×390)");
  await b.gonder("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, deviceScaleFactor: 1, mobile: true, screenOrientation: { type: "landscapePrimary", angle: 90 } });
  await bekle(300);
  {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await tarihYaz("2024-11-03");
    const r = await goster("2024-11-03");
    olcum.yatay = r;
    kontrol("yatay 844 px (geniş kırılım ≥ 720 px): Göster sonrası otomatik kaydırma yok", r.geldi && r.a.olay === 0 && r.son.y === r.y0, JSON.stringify({ a: r.a, y0: r.y0, y: r.son.y }));
    await b.ev("window.scrollTo({top:600,behavior:'instant'})");
    await bekle(350);
    const d = await dugme();
    kontrol("yatay: düğme görünür ve sağ altta", d.sinif && d.gor === "visible" && Math.abs(d.iw - d.r - 14) <= 0.5 && Math.abs(d.ih - d.b - 14) <= 0.5, JSON.stringify(d));
    await tikla("#ghScrollTop");
    await durmaBekle();
    kontrol("yatay: dokununca tepeye döndü", (await b.ev("scrollY")) === 0);
  }
  await b.gonder("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true, screenOrientation: { type: "portraitPrimary", angle: 0 } });
  await bekle(300);
  {
    await b.ev("window.scrollTo({top:0,behavior:'instant'})");
    await tarihYaz("2020-01-10");
    const r = await goster("2020-01-10");
    kontrol("dikeye dönünce Göster yine sonuca yumuşakça kayıyor", r.a.cizimdenOnce === 0 && r.a.farkliKonum >= 5, JSON.stringify(r.a));
    hizaKontrol("dikeye dönüş", r);
  }
  hataYok("E");

  /* ================= F) Masaüstü ================= */
  bolum("F) Masaüstü 1280×900 — mevcut davranış");
  await temizAc(BANDIRMA, { w: 1280, h: 900, mobil: false });
  await tarihYaz("1986-02-06");
  {
    const r = await goster("1986-02-06");
    olcum.masaustu = r;
    kontrol("masaüstü: Göster sonrası otomatik kaydırma YOK", r.geldi && r.a.olay === 0 && r.son.y === r.y0, JSON.stringify({ a: r.a, y0: r.y0, y: r.son.y }));
    const d = await dugme();
    kontrol("masaüstü: tepede düğme gizli", !d.sinif && d.gor === "hidden", JSON.stringify(d));
    await b.ev("window.scrollTo({top:700,behavior:'instant'})");
    await bekle(350);
    const d2 = await dugme();
    kontrol("masaüstü: aşağıda düğme görünür (ana uygulamadaki gibi)", d2.sinif && d2.gor === "visible", JSON.stringify(d2));
    await tikla("#ghScrollTop");
    await durmaBekle();
    kontrol("masaüstü: tıklayınca tepeye döndü", (await b.ev("scrollY")) === 0);
    if (KANIT) await b.gonder("Page.captureScreenshot", { format: "png" }).then(s => writeFileSync(`${KANIT}/kaydirma-1280-ekran.png`, Buffer.from(s.data, "base64")));
  }
  // Dil değişimi düğme etiketini de çevirir.
  await b.ev("(()=>{const s=document.getElementById('languageSelect');s.value='en';s.dispatchEvent(new Event('change'))})()");
  const en = await dugme();
  await b.ev("(()=>{const s=document.getElementById('languageSelect');s.value='de';s.dispatchEvent(new Event('change'))})()");
  const de = await dugme();
  kontrol("EN/DE: düğme etiketi 'Back to top' / 'Nach oben'", en.etiket === "Back to top" && en.baslik === "Back to top" && de.etiket === "Nach oben", JSON.stringify([en.etiket, de.etiket]));
  hataYok("F");
  olcum.istekler = istekler;
} finally {
  b.kapat();
  if (server) server.close();
}
console.log(`\ngecmis-mobil-kaydirma (${hedefArg}): ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/mobil-kaydirma-${hedefArg === "yerel" ? "yerel" : "yayin"}-olcum.json`, JSON.stringify({ zaman: new Date().toISOString(), hedef: hedefArg, gecen, kalan, olcum, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
