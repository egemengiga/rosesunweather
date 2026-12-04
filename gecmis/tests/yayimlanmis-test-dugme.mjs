/* v10.8.71 — YAYIMLANMIŞ TEST (https://test.rosesunweather.com/) üzerinde Geçmiş düğmesi.
 * Service worker gerçektir; CLAUDE.md §5.1–5.2: sürüm DOM'dan okunur, SW yeniden
 * yükleme yarışı için hazır olduktan 8 sn sonra aynı timeOrigin yeniden doğrulanır.
 * Gidiş-dönüş (yayılım): açılan Geçmiş sekmesinde konum/dil/birim değiştirilir,
 * "← Canlı Hava İçin"e gerçek fareyle basılır; TEST'in bunları içe aldığı ölçülür.
 * Dış sağlayıcıların HTTP hata yanıtları (ör. 429) JS hatası sayılmaz, ayrıca raporlanır.
 * Çalıştır: node gecmis/tests/yayimlanmis-test-dugme.mjs [kanit-dizini] */
import { tarayiciBaslat, sekmeyeBaglan } from "./lib/tarayici.mjs";

const HEDEF = process.env.GH_TEST_URL || "https://test.rosesunweather.com/";
// Canlıda (rosesunweather.com) aynı test: from=prod, dönüş canlıya; TEST etiketi OLMAMALI.
const ORIGIN = new URL(HEDEF).origin;
const FROM = new URL(HEDEF).hostname === "rosesunweather.com" ? "prod" : "test";
const BEKLENEN = "v10.8.71";
const KANIT = process.argv[2] || null;
let gecen = 0, kalan = 0;
const kontrol = (ad, kosul, ayrinti = "") => { if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); } };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: `try{if(!localStorage.getItem("last_selected_location"))localStorage.setItem("last_selected_location", JSON.stringify({lat:40.3522,lon:27.9767,name:"Bandırma",isDeviceLocation:false,selectionMode:"manual",manualLabel:"Bandırma",nameLanguage:"tr",localizedNames:{tr:"Bandırma"},timezone:"Europe/Istanbul"}));localStorage.setItem("auto_gps_enabled","false");}catch(e){}` });
  await b.gorunum(390, 844);
  await b.git(HEDEF);
  const hazirMi = () => b.ev(`({ok: document.readyState==='complete' && !!document.getElementById('ghHistoryButton') && typeof lastWeatherRenderSnapshot!=='undefined' && !!(lastWeatherRenderSnapshot&&lastWeatherRenderSnapshot.cache), t: performance.timeOrigin, v: (document.getElementById('ghVersionLine')||{}).textContent})`).catch(() => ({ ok: false }));
  let dogrulandi = null;
  for (let tur = 0; tur < 5 && !dogrulandi; tur++) {
    let ilk = null;
    for (let i = 0; i < 300 && !ilk; i++) { const s = await hazirMi(); if (s.ok) ilk = s; else await bekle(200); }
    if (!ilk) continue;
    await bekle(8000);
    const ikinci = await hazirMi();
    if (ikinci.ok && ikinci.t === ilk.t) dogrulandi = ikinci;
  }
  kontrol("TEST sayfası SW yarışı sonrası kararlı", Boolean(dogrulandi));
  const surum = (dogrulandi?.v || "").trim();
  kontrol(`DOM sürümü ${BEKLENEN} (ölçüm başlamadan önce)`, surum.startsWith(BEKLENEN), surum);
  if (!surum.startsWith(BEKLENEN)) throw new Error("hedef sürüm tutmuyor; ölçüm yapılmadı");
  const sw = await b.ev("navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null");
  console.log("     SW:", sw);
  kontrol(`SW kapsamı yalnız ${ORIGIN}`, !sw || sw.startsWith(ORIGIN + "/"), sw);
  if (FROM === "prod") {
    const t = await b.ev("({title:document.title,etiket:/CANLI DEĞİL|NOT LIVE|NICHT LIVE|RoseSun TEST/.test(document.body.innerText),rozet:!!document.getElementById('testEnvBanner'),canon:(document.querySelector('link[rel=canonical]')||{}).href||'',og:(document.querySelector('meta[property=\"og:url\"]')||{}).content||''})");
    kontrol("canlı: TEST başlığı/rozeti/CANLI DEĞİL yok, canonical/og:url canlı", !/TEST/.test(t.title) && !t.etiket && !t.rozet && !/test\.rosesunweather/.test(t.canon + t.og), JSON.stringify(t));
  }
  await b.ev(`(()=>{for(const id of ['ghHelpClose','ghYenilikKapat']){const k=document.getElementById(id);if(k&&k.offsetParent!==null)k.click();}})()`);
  await bekle(500);
  await b.ev("document.getElementById('ghHistoryButton').focus()");
  const href = await b.ev("document.getElementById('ghHistoryButton').href");
  const p = new URLSearchParams(href.slice(href.indexOf("#") + 1));
  console.log("     href:", href);
  kontrol(`fragment: v=1, Bandırma, tz, from=${FROM}`, p.get("v") === "1" && p.get("lat") === "40.3522" && p.get("tz") === "Europe/Istanbul" && p.get("from") === FROM, href);
  for (const w of [320, 360, 390]) {
    await b.gorunum(w, 800);
    await bekle(300);
    const m = await b.ev(`(()=>{const ver=document.getElementById('ghVersionLine');const brand=ver.parentElement;const right=brand.nextElementSibling;const rng=document.createRange();rng.selectNodeContents(brand);const tr=Math.max(...[...rng.getClientRects()].map(r=>r.right));const g=document.getElementById('ghHistoryButton').getBoundingClientRect(),t=document.getElementById('ghThemeButton').getBoundingClientRect();return {overlap:Math.round(tr-right.getBoundingClientRect().left),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,sira:g.right<=t.left}})()`);
    kontrol(`${w}px: marka örtüşmesi yok, taşma yok, Geçmiş temanın solunda`, m.overlap <= 0 && m.sw <= m.cw && m.sira, JSON.stringify(m));
    if (KANIT) await b.gonder("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: 240, scale: 1 } })
      .then(async r => (await import("node:fs")).writeFileSync(`${KANIT}/yayimlanmis-test-ust-${w}.png`, Buffer.from(r.data, "base64")));
  }
  await b.gorunum(390, 844);
  await b.gonder("Target.setDiscoverTargets", { discover: true });
  // Geçmiş sitesi fragment'ı açılır açılmaz siler; sekmenin gördüğü TÜM adresler saklanır.
  const sekmeAdresleri = [];
  let yeniId = null;
  const yeni = new Promise(res => b.on("Target.targetCreated", e => { if (e.targetInfo.type === "page" && e.targetInfo.openerId) { yeniId = e.targetInfo.targetId; if (e.targetInfo.url) sekmeAdresleri.push(e.targetInfo.url); res(e.targetInfo); } }));
  b.on("Target.targetInfoChanged", e => { if (e.targetInfo.targetId === yeniId && e.targetInfo.url) sekmeAdresleri.push(e.targetInfo.url); });
  await b.ev("window.scrollTo(0,0)");
  await b.bekleKosul(`(()=>{const g=document.getElementById('ghHistoryButton');const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!e&&(e===g||g.contains(e))})()`, 15000);
  // Tanı: tıklama noktasındaki en üst öğe (rehber / açık tema kartı / duyuru üstteyse görünür).
  console.log("     tıklama noktası:", await b.ev(`(()=>{const g=document.getElementById('ghHistoryButton');const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return JSON.stringify({ust:e?(e.id||e.tagName+'.'+String(e.className).slice(0,40)):null,dugmede:!!e&&(e===g||g.contains(e)),rehber:document.getElementById('ghHelpOverlay').classList.contains('gh-acik'),acikTema:document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),duyuru:document.getElementById('ghGecmisDuyuruKarti').classList.contains('gh-gorunur')})})()`));
  const k = await b.ev(`(()=>{const r=document.getElementById('ghHistoryButton').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  const hedef = await Promise.race([yeni, bekle(8000).then(() => null)]);
  let url = null;
  for (let i = 0; i < 30 && hedef && !url; i++) { url = sekmeAdresleri.find(u => u.includes("#")) || null; if (!url) await bekle(200); }
  console.log("     yeni sekme:", url, "| görülen adres:", sekmeAdresleri.length);
  kontrol(`gerçek tıklama: yeni sekme gecmis.rosesunweather.com#...from=${FROM}`, Boolean(url) && url.startsWith("https://gecmis.rosesunweather.com/#v=1&") && url.includes("from=" + FROM), url);

  /* ---- Gidiş-dönüş: Geçmiş → "← Canlı Hava İçin" → TEST ---- */
  let donusHatalari = [];
  if (hedef) {
    const g = await sekmeyeBaglan(b.port, hedef.targetId);
    try {
      await g.gonder("Runtime.enable");
      await g.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
      await g.gonder("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      const yuklendi = await g.bekleKosul(`location.origin==='https://gecmis.rosesunweather.com' && !!window.__gecmis && __gecmis.snapshot().from==='${FROM}' && !!__gecmis.snapshot().location`, 30000);
      kontrol(`Geçmiş sekmesi from=${FROM} ve konumla açıldı`, yuklendi, JSON.stringify(await g.ev("window.__gecmis ? __gecmis.snapshot() : null").catch(() => null)));
      // Kullanıcı Geçmiş'te başka yere/dile/birime geçer (paylaşım bağlantısıyla aynı yol: hashchange).
      await g.ev(`location.hash = "#v=1&lat=40.3371&lon=27.9519&name=%C3%96rnekli%2C%20Band%C4%B1rma&tz=Europe%2FIstanbul&src=manual&lang=en&tu=f"`);
      await g.bekleKosul("__gecmis.snapshot().location && Math.abs(__gecmis.snapshot().location.lat-40.3371)<1e-6 && __gecmis.snapshot().lang==='en' && __gecmis.snapshot().tu==='f'", 15000);
      await g.ev("window.scrollTo(0,0)");
      const c = await g.ev("(()=>{const r=document.querySelector('#backLink .live-cta').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,metin:r.width>0?document.querySelector('#backLink .live-cta').textContent.trim():''}})()");
      kontrol("CTA görünür (EN: ← Live weather)", c.metin === "←Live weather", c.metin);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await g.gonder("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
      const vardi = await g.bekleKosul(`location.origin==='${ORIGIN}'`, 15000);
      kontrol(`CTA → ${ORIGIN} (from=${FROM} geri bağlantısı; TEST'e gitmez)`, vardi, await g.ev("location.href").catch(() => ""));
      const cizildi = await g.bekleKosul("typeof lastWeatherRenderSnapshot!=='undefined' && lastWeatherRenderSnapshot && lastWeatherRenderSnapshot.cache && lastWeatherRenderSnapshot.cache.lat===40.3371", 90000);
      const d = await g.ev("({href:location.href,hash:location.hash,dil:typeof activeLanguage!=='undefined'?activeLanguage:null,tu:typeof activeTemperatureUnit!=='undefined'?activeTemperatureUnit:null,ad:lastWeatherRenderSnapshot&&lastWeatherRenderSnapshot.name,v:(document.getElementById('ghVersionLine')||{}).textContent})").catch(e => ({ hata: e.message }));
      console.log("     dönüş:", JSON.stringify(d));
      kontrol("TEST Örnekli'yi çizdi; dil EN, birim °F; fragment adres çubuğundan silindi", cizildi && d.hash === "" && d.dil === "en" && d.tu === "f" && /Örnekli/.test(d.ad || "") && String(d.v || "").trim().startsWith(BEKLENEN), JSON.stringify(d));
      if (KANIT) { const r = await g.gonder("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync(`${KANIT}/yayimlanmis-donus-test-ornekli-en-390.png`, Buffer.from(r.data, "base64")); }
      donusHatalari = g.hatalar;
    } finally { g.kapat(); }
    await b.gonder("Target.closeTarget", { targetId: hedef.targetId }).catch(() => {});
  }
  const tum = [...b.hatalar, ...donusHatalari].filter(h => !/ERR_NAME_NOT_RESOLVED/.test(h));
  const kaynak = tum.filter(h => /^log: Failed to load resource/.test(h));
  const hatalar = tum.filter(h => !/^log: Failed to load resource/.test(h));
  console.log("     dış sağlayıcı HTTP hata yanıtı (JS hatası değil):", kaynak.length);
  kontrol("JS hatası yok (istisna + console.error)", hatalar.length === 0, JSON.stringify(hatalar.slice(0, 5)));
} finally {
  b.kapat();
}
console.log(`\nyayimlanmis-test-dugme: ${gecen} gecti, ${kalan} kaldi`);
process.exit(kalan ? 1 : 0);
