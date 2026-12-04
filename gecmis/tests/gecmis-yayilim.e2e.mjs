/* Geçmiş — yayılım özellikleri (gerçek Chrome, GERÇEK fare/tuş olayları).
 *  A) "← Canlı Hava İçin": görünür, taşmasız, sakin canlandırma (yerleşim kayması 0),
 *     hareket azaltmada durur, klavyeyle erişilir; href tıklama/odak anında o anki
 *     konum + tercihlerle tazelenir; from=test/prod/yok → doğru ana uygulama.
 *     Ana uygulamaya gidiş Fetch ile yakalanır (stub sayfa), adres ve fragment okunur.
 *  B) Paylaş ipucu: ilk başarılı sonuçta BİR KEZ, düğmeyi örtmez, kapatılabilir,
 *     paylaş tıklaması ipucunu kapatır ve paylaşımı yapar (Web Share / pano + toast),
 *     depo yazılamıyorsa hiç çıkmaz; TR/EN/DE.
 * Çalıştır: node gecmis/tests/gecmis-yayilim.e2e.mjs [yerel|https://gecmis.rosesunweather.com/] [kanit-dizini] */
import { writeFileSync } from "node:fs";
import { tarayiciBaslat, yerelSunucu } from "./lib/tarayici.mjs";

const hedefArg = process.argv[2] || "yerel";
const KANIT = process.argv[3] || null;
const ONEK = hedefArg === "yerel" ? "yerel" : "yayin";
const bekle = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0, kalan = 0;
const kayit = [];
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 600) });
};
const bolum = ad => console.log(`\n== ${ad}`);

let server = null;
let BASE = hedefArg;
if (hedefArg === "yerel") { server = await yerelSunucu(); BASE = `http://127.0.0.1:${server.address().port}/`; }
const ORIGIN = new URL(BASE).origin;
const TEST_APP = "https://test.rosesunweather.com/";
const PROD_APP = "https://rosesunweather.com/";
const BANDIRMA = "lat=40.3522&lon=27.9767&name=Band%C4%B1rma%2C%20Bal%C4%B1kesir&tz=Europe%2FIstanbul&src=manual";

const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  // Ana uygulamaya gidiş ağa çıkmaz: iki resmi origin yakalanır, stub sayfa döner.
  const yakalanan = [];
  await b.gonder("Fetch.enable", { patterns: [{ urlPattern: TEST_APP + "*" }, { urlPattern: PROD_APP + "*" }] });
  b.on("Fetch.requestPaused", p => {
    yakalanan.push(p.request.url);
    b.gonder("Fetch.fulfillRequest", {
      requestId: p.requestId, responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }],
      body: Buffer.from("<!doctype html><title>stub</title><p>ana uygulama (stub)</p>").toString("base64")
    }).catch(() => {});
  });

  const yukle = async (hash, { sonuc = true } = {}) => {
    await b.git(BASE + "?t=" + Date.now() + hash);
    if (sonuc) return b.bekleKosul("!document.getElementById('result').hidden && window.__gecmis && __gecmis.snapshot().model", 30000);
    return b.bekleKosul("!!window.__gecmis", 15000);
  };
  // v10.8.75: Gelecek duyurusu öncelikli; bu test Geçmiş duyurusunu tek başına sınar (Gelecek "kullanıldı").
  const depoTemizle = () => b.ev("(()=>{try{localStorage.clear();sessionStorage.clear();localStorage.setItem('gh_future_used','1')}catch(e){}return true})()");
  const merkez = sel => b.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  // Kullanıcı gibi: öğe görünür alanda değilse önce kaydırılır (alan dışına tıklama boşa düşer).
  const tikla = async sel => {
    await b.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:"center"})`);
    await bekle(150);
    const k = await merkez(sel);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    await bekle(150);
  };
  const tus = async (key, code, vk) => {
    await b.gonder("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk });
    if (key === "Enter") await b.gonder("Input.dispatchKeyEvent", { type: "char", key, code, text: "\r", unmodifiedText: "\r", windowsVirtualKeyCode: vk });
    await b.gonder("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    await bekle(80);
  };
  const anaUygulamaBekle = async kok => {
    const ok = await b.bekleKosul(`location.href.startsWith(${JSON.stringify(kok)})`, 10000);
    return ok ? await b.ev("location.href") : null;
  };
  const parametreler = url => new URLSearchParams(url && url.includes("#") ? url.slice(url.indexOf("#") + 1) : "");

  /* ---------------- A) CTA görünüm / canlandırma / yerleşim ---------------- */
  bolum("A) Canlı Hava İçin — görünüm ve hareket");
  await b.git(BASE);
  await depoTemizle();
  for (const scheme of ["dark", "light"]) {
    for (const [w, h] of [[1280, 900], [390, 844], [320, 640]]) {
      await b.gorunum(w, h);
      await yukle(`#v=1&${BANDIRMA}&lang=tr&scheme=${scheme}&theme=autumn&date=1986-02-06`);
      await bekle(300);
      const o = await b.ev(`(()=>{const k=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
        const cta=document.querySelector('.live-cta'),ok=document.querySelector('.live-cta-ok'),link=document.getElementById('backLink'),tc=document.querySelector('.top-controls');
        const c=k(cta),bl=k(link),t=k(tc);
        const kes=Math.min(bl.r,t.r)-Math.max(bl.l,t.l)>0.5&&Math.min(bl.b,t.b)-Math.max(bl.t,t.t)>0.5;
        return {c,kes,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
          metin:cta.textContent.trim(),okGizli:ok.getAttribute('aria-hidden'),ad:link.getAttribute('aria-label'),title:link.getAttribute('title'),
          anim:getComputedStyle(cta).animationName,okAnim:getComputedStyle(ok).animationName,scheme:document.documentElement.dataset.scheme,
          ust:(()=>{const e=document.elementFromPoint(c.l+c.w/2,c.t+c.h/2);return !!e&&!!e.closest('#backLink')})()}})()`);
      const et = `${scheme} ${w}px`;
      kontrol(`${et}: CTA görünür ve görünür alan içinde`, o.c.w > 20 && o.c.h > 10 && o.c.l >= 0 && o.c.r <= o.cw && o.scheme === scheme, JSON.stringify(o));
      kontrol(`${et}: metin "← Canlı Hava İçin", ok aria-hidden`, o.metin === "←Canlı Hava İçin" && o.okGizli === "true", JSON.stringify(o.metin));
      kontrol(`${et}: erişilebilir ad`, o.ad === "Canlı hava durumu için RoseSun Weather’a geç" && o.title === o.ad, o.ad);
      kontrol(`${et}: marka ↔ sağ denetimler örtüşmüyor, yatay taşma yok`, !o.kes && o.sw <= o.cw, JSON.stringify({ kes: o.kes, sw: o.sw, cw: o.cw }));
      kontrol(`${et}: CTA'nın üstünde başka katman yok (tıklanabilir)`, o.ust === true);
      kontrol(`${et}: sakin canlandırma açık`, o.anim === "gh-cta-nabiz" && o.okAnim === "gh-cta-ok", `${o.anim}/${o.okAnim}`);
      if (KANIT && w !== 320) {
        const shot = await b.gonder("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: w < 700 ? 230 : 140, scale: 2 } });
        writeFileSync(`${KANIT}/cta-${ONEK}-${scheme}-${w}.png`, Buffer.from(shot.data, "base64"));
      }
    }
  }
  // Yerleşim kayması: canlandırma boyunca hiçbir kutu yerinden oynamaz (iki tam döngü).
  await b.gorunum(390, 844);
  await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
  await bekle(800);
  await b.ev("(()=>{window.__cls=0;window.__clsN=0;new PerformanceObserver(l=>{for(const e of l.getEntries()){if(!e.hadRecentInput){window.__cls+=e.value;window.__clsN++;}}}).observe({type:'layout-shift'});return true})()");
  const ornekler = [];
  for (let i = 0; i < 17; i++) {
    ornekler.push(await b.ev(`[...document.querySelectorAll('.live-cta,.brand,.top-controls,#main .card')].slice(0,6).map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(v=>Math.round(v*10)/10).join(',')}).join('|')`));
    await bekle(400);
  }
  const cls = await b.ev("[window.__cls, window.__clsN]");
  kontrol("6,4 sn (iki döngü) boyunca CTA/marka/kart kutuları sabit", new Set(ornekler).size === 1, [...new Set(ornekler)].slice(0, 3).join(" || "));
  kontrol("Layout Instability API: kayma 0", cls[0] === 0 && cls[1] === 0, JSON.stringify(cls));

  bolum("A2) Hareket azaltma");
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await bekle(200);
  const azalt = await b.ev("[getComputedStyle(document.querySelector('.live-cta')).animationName, getComputedStyle(document.querySelector('.live-cta-ok')).animationName, getComputedStyle(document.querySelector('.live-cta')).display]");
  kontrol("prefers-reduced-motion: CTA ve ok durur, CTA yine görünür", azalt[0] === "none" && azalt[1] === "none" && azalt[2] !== "none", JSON.stringify(azalt));
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  /* ---------------- A3) Klavye + durum aktarımı ---------------- */
  bolum("A3) Klavye ve durum aktarımı (from=test)");
  await b.gorunum(1280, 900);
  await yukle(`#v=1&${BANDIRMA}&lang=tr&theme=winter&scheme=light&tu=f&du=mi&from=test&date=1986-02-06`);
  const once = await b.ev("document.getElementById('backLink').getAttribute('href')");
  kontrol("başlangıç href'i ana uygulamanın kökü (TEST; fragment yok)", once === TEST_APP, once);
  await b.ev("(()=>{document.activeElement&&document.activeElement.blur();window.scrollTo(0,0);return true})()");
  let odaklanan = null;
  for (let i = 0; i < 4 && odaklanan !== "backLink"; i++) { await tus("Tab", "Tab", 9); odaklanan = await b.ev("document.activeElement && document.activeElement.id"); }
  kontrol("Tab ile ilk odaklanan öğelerden biri CTA bağlantısı", odaklanan === "backLink", odaklanan);
  const odak = await b.ev("[!!document.querySelector('#backLink:focus-visible'), getComputedStyle(document.getElementById('backLink')).outlineStyle, document.getElementById('backLink').getAttribute('href')]");
  kontrol("klavye odağı görünür (:focus-visible + outline)", odak[0] && odak[1] !== "none", JSON.stringify(odak));
  const p1 = parametreler(odak[2]);
  kontrol("odakta href tazelendi: TEST + konum + tercihler + from=gecmis", odak[2].startsWith(TEST_APP + "#") &&
    p1.get("v") === "1" && p1.get("lat") === "40.3522" && p1.get("lon") === "27.9767" && p1.get("name") === "Bandırma, Balıkesir" &&
    p1.get("tz") === "Europe/Istanbul" && p1.get("src") === "manual" && p1.get("lang") === "tr" && p1.get("theme") === "winter" &&
    p1.get("scheme") === "light" && p1.get("tu") === "f" && p1.get("du") === "mi" && p1.get("from") === "gecmis", odak[2]);
  kontrol("fragment tarih/özel veri taşımaz (beyaz liste)", [...p1.keys()].every(k => ["v", "lat", "lon", "name", "tz", "src", "lang", "theme", "scheme", "tu", "du", "from"].includes(k)), [...p1.keys()].join(","));
  await tus("Enter", "Enter", 13);
  const git1 = await anaUygulamaBekle(TEST_APP);
  kontrol("Enter → test.rosesunweather.com'a aynı fragment'la gidildi", git1 === odak[2], `${git1} ≠ ${odak[2]}`);

  bolum("A4) Fare tıklaması, from=prod, dil ve birim değişimi");
  await yukle(`#v=1&${BANDIRMA}&lang=tr&from=prod&date=1986-02-06`);
  await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value='en';s.dispatchEvent(new Event('change',{bubbles:true}));
    const t=document.getElementById('temperatureUnitSelect');t.value='f';t.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  await bekle(400);
  const en = await b.ev("[document.querySelector('.live-cta').textContent.trim(), document.getElementById('backLink').getAttribute('aria-label')]");
  kontrol("EN: CTA metni ve erişilebilir ad", en[0] === "←Live weather" && /RoseSun Weather/.test(en[1]) && !/[çğışÇĞİŞ]/.test(en[1]), JSON.stringify(en));
  await b.ev("window.scrollTo(0,0)");
  await tikla("#backLink .live-cta");
  const git2 = await anaUygulamaBekle(PROD_APP);
  const p2 = parametreler(git2);
  kontrol("gerçek tıklama → rosesunweather.com (from=prod), dil/birim o anki", Boolean(git2) && p2.get("lang") === "en" && p2.get("tu") === "f" && p2.get("from") === "gecmis" && p2.get("lat") === "40.3522", git2);

  await yukle(`#v=1&${BANDIRMA}&lang=de&from=prod&date=1986-02-06`);
  const de = await b.ev("[document.querySelector('.live-cta').textContent.trim(), document.getElementById('backLink').getAttribute('aria-label')]");
  kontrol("DE: CTA metni ve erişilebilir ad", de[0] === "←Aktuelles Wetter" && /RoseSun Weather/.test(de[1]) && !/[çğışÇĞİŞ]/.test(de[1]), JSON.stringify(de));

  bolum("A5) from yok / konum yok");
  await depoTemizle();
  await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
  await b.ev("document.getElementById('backLink').focus()");
  const h3 = await b.ev("document.getElementById('backLink').getAttribute('href')");
  kontrol("from yoksa bu sitenin ortamı (canlı → rosesunweather.com; TEST'e gitmez)", h3.startsWith(PROD_APP + "#") && parametreler(h3).get("from") === "gecmis", h3);
  await depoTemizle();
  await yukle("", { sonuc: false });
  await b.ev("document.getElementById('backLink').focus()");
  const h4 = await b.ev("document.getElementById('backLink').getAttribute('href')");
  const p4 = parametreler(h4);
  kontrol("konum seçilmeden: konum alanı yok, tercih + from=gecmis var", !p4.has("lat") && !p4.has("name") && p4.get("lang") === "tr" && p4.get("from") === "gecmis", h4);

  /* ---------------- B) Paylaş ipucu ---------------- */
  bolum("B) Paylaş ipucu");
  for (const [w, h] of [[1280, 900], [390, 844], [320, 640]]) {
    await b.gorunum(w, h);
    await depoTemizle();
    await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
    await b.ev("(()=>{const e=document.querySelector('.share-button');if(e)e.scrollIntoView({block:'center'});return true})()");
    await bekle(250);
    const o = await b.ev(`(()=>{const k=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
      const hint=document.querySelector('.share-hint');if(!hint)return {yok:true};
      const btn=document.querySelector('.share-button'),head=document.querySelector('.result-head'),kart=hint.closest('.card');
      const hr=k(hint),br=k(btn),ok=getComputedStyle(hint,'::before');const okX=hr.r-parseFloat(ok.right)-parseFloat(ok.width)/2;
      const ust=document.elementFromPoint(br.l+br.w/2,br.t+br.h/2);
      return {hr,br,okX,rol:hint.getAttribute('role'),metin:hint.querySelector('span').textContent,kapat:hint.querySelector('.share-hint-close').getAttribute('aria-label'),
        altinda:hr.t>=k(head).b-0.5,kartIci:hr.l>=k(kart).l&&hr.r<=k(kart).r,dugmeUstte:!!ust&&!!ust.closest('.share-button'),
        kesisim:Math.min(hr.r,br.r)-Math.max(hr.l,br.l)>0.5&&Math.min(hr.b,br.b)-Math.max(hr.t,br.t)>0.5,
        depo:localStorage.getItem('gecmis_share_hint_seen'),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
        kapatBoy:k(hint.querySelector('.share-hint-close'))}})()`);
    const et = `${w}px`;
    kontrol(`${et}: ilk başarılı sonuçta ipucu çıktı (role=note)`, !o.yok && o.rol === "note", JSON.stringify(o));
    if (o.yok) continue;
    kontrol(`${et}: TR metin + kapatma etiketi`, o.metin === "Beğendiyseniz sağ üstteki Paylaş ile gönderebilirsiniz." && o.kapat === "İpucunu kapat", JSON.stringify([o.metin, o.kapat]));
    kontrol(`${et}: başlığın altında, kartın içinde, Paylaş'ı örtmüyor`, o.altinda && o.kartIci && !o.kesisim && o.dugmeUstte, JSON.stringify(o));
    kontrol(`${et}: ok işareti Paylaş düğmesinin hizasında`, o.okX >= o.br.l && o.okX <= o.br.r, JSON.stringify({ okX: o.okX, l: o.br.l, r: o.br.r }));
    kontrol(`${et}: kapatma düğmesi ≥24 px dokunma hedefi; yatay taşma yok`, o.kapatBoy.w >= 24 && o.kapatBoy.h >= 24 && o.sw <= o.cw, JSON.stringify(o.kapatBoy));
    kontrol(`${et}: depo anahtarı yazıldı (zaman damgası)`, /^\d{13}$/.test(o.depo || ""), o.depo);
    if (KANIT && w !== 320) {
      const r = await b.ev("(()=>{const r=document.querySelector('.result-card').getBoundingClientRect();return {x:r.left,y:r.top+scrollY,w:r.width,h:Math.min(r.height,420)}})()");
      const shot = await b.gonder("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 2 } });
      writeFileSync(`${KANIT}/paylas-ipucu-${ONEK}-${w}.png`, Buffer.from(shot.data, "base64"));
    }
  }

  bolum("B2) Bir kez: kapatma, yeni tarih, yenileme");
  await b.gorunum(390, 844);
  // Sayfa koordinatı (kaydırmadan bağımsız): ipucunu kapatmak Paylaş düğmesini oynatmamalı.
  const btnSayfa = "(()=>{const r=document.querySelector('.share-button').getBoundingClientRect();return [r.left+scrollX,r.top+scrollY,r.width,r.height].map(v=>Math.round(v*10)/10).join(',')})()";
  const btnOnce = await b.ev(btnSayfa);
  await tikla(".share-hint-close");
  const kapali = await b.ev(`[!!document.querySelector('.share-hint'), ${btnSayfa}, __gecmis.snapshot().shareHint, !!localStorage.getItem('gecmis_share_hint_seen')]`);
  kontrol("× ile kapandı; Paylaş düğmesi yerinden oynamadı; kayıt duruyor", !kapali[0] && kapali[1] === btnOnce && kapali[2] === false && kapali[3], JSON.stringify(kapali));
  await b.ev(`location.hash = "#v=1&${BANDIRMA}&lang=tr&date=1999-08-17"`);
  await b.bekleKosul("__gecmis.snapshot().model && __gecmis.snapshot().model.dateIso==='1999-08-17'", 30000);
  kontrol("ikinci sonuçta ipucu yok", !(await b.ev("!!document.querySelector('.share-hint')")));
  await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
  kontrol("yeniden yüklemede ipucu yok", !(await b.ev("!!document.querySelector('.share-hint')")));

  bolum("B3) Paylaş tıklaması ipucunu kapatır ve paylaşır");
  // Pano yolu (Web Share yok).
  await b.ev("localStorage.removeItem('gecmis_share_hint_seen')");
  await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
  await b.ev("(()=>{Object.defineProperty(navigator,'share',{value:undefined,configurable:true});navigator.clipboard.writeText=async t=>{window.__kopya=t};return true})()");
  kontrol("ipucu yeniden çıktı (anahtar silinince)", await b.ev("!!document.querySelector('.share-hint')"));
  await tikla(".share-button");
  const pano = await b.ev("[!!document.querySelector('.share-hint'), window.__kopya||'', !document.getElementById('toast').hidden, document.getElementById('toast').textContent]");
  kontrol("Paylaş → ipucu kapandı, bağlantı panoya, toast", !pano[0] && /#v=1&/.test(pano[1]) && /date=1986-02-06/.test(pano[1]) && pano[2] && pano[3] === "Bağlantı panoya kopyalandı.", JSON.stringify(pano));
  // Web Share yolu.
  await b.ev("localStorage.removeItem('gecmis_share_hint_seen')");
  await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
  await b.ev("(()=>{Object.defineProperty(navigator,'share',{value:async d=>{window.__paylas=d},configurable:true});return true})()");
  await tikla(".share-button");
  const ws = await b.ev("[!!document.querySelector('.share-hint'), window.__paylas ? window.__paylas.url : '']");
  kontrol("Web Share → ipucu kapandı, navigator.share URL ile çağrıldı", !ws[0] && /#v=1&/.test(ws[1]), JSON.stringify(ws));

  bolum("B4) Depo yazılamıyorsa ipucu hiç çıkmaz");
  await b.ev("localStorage.removeItem('gecmis_share_hint_seen')");
  const { identifier } = await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: "Storage.prototype.setItem=function(){throw new DOMException('kota','QuotaExceededError')};" });
  await yukle(`#v=1&${BANDIRMA}&lang=tr&date=1986-02-06`);
  const engelli = await b.ev("[!!document.querySelector('.share-hint'), !!document.querySelector('.share-button'), !document.getElementById('result').hidden]");
  kontrol("setItem hata veriyor: sonuç var, Paylaş var, ipucu YOK", !engelli[0] && engelli[1] && engelli[2], JSON.stringify(engelli));
  await b.gonder("Page.removeScriptToEvaluateOnNewDocument", { identifier });

  bolum("B5) EN / DE ipucu metni");
  for (const [lang, metin] of [["en", "Like it? Send it with Share at the top right."], ["de", "Gefällt es dir? Oben rechts kannst du es mit Teilen verschicken."]]) {
    await b.ev("localStorage.removeItem('gecmis_share_hint_seen')");
    await yukle(`#v=1&${BANDIRMA}&lang=${lang}&date=1986-02-06`);
    const m = await b.ev("(()=>{const h=document.querySelector('.share-hint');return h?[h.querySelector('span').textContent,h.querySelector('.share-hint-close').getAttribute('aria-label'),document.querySelector('.share-button').textContent.trim()]:null})()");
    kontrol(`${lang}: ipucu metni, kapatma etiketi, düğme adıyla tutarlı`, m && m[0] === metin && m[1] && !/[çğışÇĞİŞ]/.test(m[1]) && m[0].includes(m[2]), JSON.stringify(m));
  }

  const hatalar = b.hatalar.filter(h => !/ERR_NAME_NOT_RESOLVED/.test(h));
  kontrol("JS hatası 0", hatalar.length === 0, JSON.stringify(hatalar.slice(0, 5)));
  console.log("     yakalanan ana uygulama gidişleri:", yakalanan.length);
} finally {
  b.kapat();
  if (server) server.close();
}
console.log(`\ngecmis-yayilim (${hedefArg}): ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/gecmis-yayilim-${ONEK}.json`, JSON.stringify({ zaman: new Date().toISOString(), hedef: hedefArg, origin: ORIGIN, gecen, kalan, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
