/* v10.8.71 — ana uygulamada Geçmiş düğmesi: gerçek tarayıcı, yerel kopya.
 * Ölçülen: üst satır yerleşimi ve taşma (320–1280 px), açık/koyu tema,
 * EN/DE aria-label, gerçek fare tıklamasının açtığı yeni sekmenin adresi ve
 * fragment içeriği. Service worker yerelde kasıtlı kapalı (404).
 * Çalıştır: node gecmis/tests/ana-uygulama-dugme.e2e.mjs [kanit-dizini] */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { tarayiciBaslat, REPO } from "./lib/tarayici.mjs";

const KANIT = process.argv[2] || null;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (pn.startsWith("/service-worker.js")) return res.writeHead(404).end("disabled");
  const f = resolve(REPO, pn === "/" ? "index.html" : pn.replace(/^\/+/, ""));
  if (!f.startsWith(REPO + sep) || !existsSync(f) || !statSync(f).isFile()) return res.writeHead(404).end("x");
  res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream", "cache-control": "no-store" });
  res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
let gecen = 0, kalan = 0;
const kontrol = (ad, kosul, ayrinti = "") => { if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); } };

const b = await tarayiciBaslat();
try {
  // Kayıtlı Bandırma konumu: uygulama GPS sormadan bununla açılır.
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("last_selected_location", JSON.stringify({lat:40.3522,lon:27.9767,name:"Bandırma",isDeviceLocation:false,selectionMode:"manual",manualLabel:"Bandırma",nameLanguage:"tr",localizedNames:{tr:"Bandırma"},timezone:"Europe/Istanbul"}));localStorage.setItem("auto_gps_enabled","false");}catch(e){}` });
  // Headless pencere sistem odağında değil; odak emülasyonu olmadan focus olayı gelmez.
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gorunum(390, 844);
  await b.git(base);
  const hazir = await b.bekleKosul("typeof lastWeatherRenderSnapshot!=='undefined' && lastWeatherRenderSnapshot && lastWeatherRenderSnapshot.cache && lastWeatherRenderSnapshot.cache.lat", 90000);
  kontrol("ana uygulama Bandırma ile çizildi", hazir);
  // v10.8.75: beklenen rozet sabit değil, depodaki index.html başlığından (v71 sabiti v73'te de kırmızıydı).
  const BEKLENEN_SURUM = (readFileSync(resolve(REPO, "index.html"), "utf8").match(/<title>[^<]*?(v\d+\.\d+\.\d+)<\/title>/) || [])[1] || "?";
  kontrol(`sürüm rozeti ${BEKLENEN_SURUM}`, (await b.ev("document.getElementById('ghVersionLine').textContent.trim()")) === BEKLENEN_SURUM);

  for (const [w, h] of [[320, 640], [375, 812], [390, 844], [768, 1024], [1280, 900]]) {
    await b.gorunum(w, h);
    await new Promise(r => setTimeout(r, 400));
    const o = await b.ev(`(()=>{const r=e=>e.getBoundingClientRect();const g=document.getElementById('ghHistoryButton'),t=document.getElementById('ghThemeButton'),l=document.getElementById('locationBtn');
      const rg=r(g),rt=r(t),rl=r(l);return {sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
      g:[Math.round(rg.left),Math.round(rg.right),Math.round(rg.width),Math.round(rg.height),Math.round(rg.top)],t:[Math.round(rt.left),Math.round(rt.right),Math.round(rt.width),Math.round(rt.height),Math.round(rt.top)],l:[Math.round(rl.left),Math.round(rl.right),Math.round(rl.top)],
      vis:getComputedStyle(g).display!=='none'&&rg.width>0}})()`);
    kontrol(`${w}px: yatay taşma yok`, o.sw <= o.cw, JSON.stringify(o));
    kontrol(`${w}px: Geçmiş → Tema → Konum sırası, örtüşme yok`, o.vis && o.g[1] <= o.t[0] && o.t[1] <= o.l[0], JSON.stringify(o));
    kontrol(`${w}px: tema düğmesiyle aynı boyut ve hiza`, o.g[2] === o.t[2] && o.g[3] === o.t[3] && o.g[4] === o.t[4], JSON.stringify(o));
    kontrol(`${w}px: görünür alan içinde`, o.g[0] >= 0 && o.l[1] <= o.cw, JSON.stringify(o));
    if (KANIT && (w === 320 || w === 1280)) await b.ekranGoruntusu(`${KANIT}/ana-ust-${w}.png`);
  }
  await b.gorunum(390, 844);

  // Marka yazısı ("by RoseSun Weather" + sürüm) sağdaki düğme grubunun altına taşmamalı.
  // v10.8.71 ilk adayında 320 px'te TR 16 / EN 28 / DE 31 px örtüşme ölçülmüştü.
  for (const lang of ["tr", "en", "de"]) {
    await b.ev(`applyLanguage(${JSON.stringify(lang)}, {persist:false})`);
    for (const w of [320, 340, 359, 360, 375, 390]) {
      await b.gorunum(w, 800);
      await new Promise(r => setTimeout(r, 250));
      const m = await b.ev(`(()=>{const ver=document.getElementById('ghVersionLine');const brand=ver.parentElement;const right=brand.nextElementSibling;
        const rng=document.createRange();rng.selectNodeContents(brand);const textRight=Math.max(...[...rng.getClientRects()].map(r=>r.right));
        const lt=document.getElementById('locationBtnText');const lr=lt.getBoundingClientRect();
        return {overlap:Math.round(textRight-right.getBoundingClientRect().left),locVisible:lr.width>2,locText:lt.textContent,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}})()`);
      kontrol(`${lang} ${w}px: marka yazısı düğmelerin altına taşmıyor`, m.overlap <= 0 && m.sw <= m.cw, JSON.stringify(m));
      kontrol(`${lang} ${w}px: Konum metni ${w < 360 ? "gizli (ikon)" : "görünür"}, erişilebilir ad duruyor`, m.locVisible === (w >= 360) && m.locText.length > 0, JSON.stringify(m));
    }
  }
  await b.ev(`applyLanguage("tr", {persist:false})`);
  await b.gorunum(390, 844);

  // Renk: tema düğmesiyle aynı vurgu (koyu ve açık).
  for (const scheme of ["dark", "light"]) {
    await b.ev(`applyColorScheme(${JSON.stringify(scheme)})`);
    const c = await b.ev(`(()=>{const g=getComputedStyle(document.getElementById('ghHistoryButton')),t=getComputedStyle(document.getElementById('ghThemeButton'));return [g.color,t.color,g.borderTopColor,t.borderTopColor,g.backgroundColor,t.backgroundColor]})()`);
    kontrol(`${scheme}: renk/kenar/zemin tema düğmesiyle aynı`, c[0] === c[1] && c[2] === c[3] && c[4] === c[5], JSON.stringify(c));
  }
  await b.ev(`applyColorScheme("dark")`);

  // Dil: aria-label / title.
  for (const [lang, beklenen] of [["en", "Historical Weather"], ["de", "Wetterhistorie"], ["tr", "Geçmiş Hava Durumu"]]) {
    await b.ev(`applyLanguage(${JSON.stringify(lang)}, {persist:false})`);
    await new Promise(r => setTimeout(r, 300));
    const a = await b.ev(`[document.getElementById('ghHistoryButton').getAttribute('aria-label'), document.getElementById('ghHistoryButton').getAttribute('title')]`);
    kontrol(`${lang}: aria-label/title "${beklenen}"`, a[0] === beklenen && a[1] === beklenen, JSON.stringify(a));
  }

  // Klavye erişimi: Tab ile odaklanabilir, odakta href tazelenir.
  await b.ev(`document.getElementById('ghHistoryButton').focus()`);
  const odak = await b.ev(`[document.activeElement && document.activeElement.id, document.getElementById('ghHistoryButton').getAttribute('href')]`);
  kontrol("odaklanabilir ve odakta fragment hazır", odak[0] === "ghHistoryButton" && odak[1].startsWith("https://gecmis.rosesunweather.com/#v=1&lat=40.3522&lon=27.9767"), JSON.stringify(odak));
  await b.ev(`document.activeElement.blur(); document.getElementById('ghHistoryButton').setAttribute('href','https://gecmis.rosesunweather.com/')`);

  // Gerçek fare tıklaması → yeni sekme.
  await b.gonder("Target.setDiscoverTargets", { discover: true });
  // Geçmiş sitesi fragment'ı açılır açılmaz siler (adres çubuğunda kalmasın diye);
  // sekmenin gördüğü TÜM adresler saklanır, fragment'lı olan okunur.
  const sekmeAdresleri = [];
  let yeniId = null;
  const yeniHedef = new Promise(res => b.on("Target.targetCreated", p => { if (p.targetInfo.type === "page" && p.targetInfo.openerId) { yeniId = p.targetInfo.targetId; if (p.targetInfo.url) sekmeAdresleri.push(p.targetInfo.url); res(p.targetInfo); } }));
  b.on("Target.targetInfoChanged", p => { if (p.targetInfo.targetId === yeniId && p.targetInfo.url) sekmeAdresleri.push(p.targetInfo.url); });
  await b.ev("window.scrollTo(0,0)");
  // Taze profilde ilk açılış yardım/yenilik penceresi her şeyin üstündedir; kullanıcı gibi kapatılır.
  await b.ev(`(()=>{for(const id of ['ghHelpClose','ghYenilikKapat']){const k=document.getElementById(id);if(k&&k.offsetParent!==null)k.click();}return true})()`);
  await new Promise(r => setTimeout(r, 600));
  // Üstteki sabit durum çubuğu (#statusBox) geçici olarak düğmenin üstüne binebilir;
  // tıklama noktasındaki en üst eleman düğme olana kadar beklenir (kullanıcı da öyle görür).
  const ustte = await b.bekleKosul(`(()=>{const g=document.getElementById('ghHistoryButton');const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!e&&(e===g||g.contains(e))})()`, 15000);
  console.log("     tıklama noktası düğmede:", ustte, await b.ev(`(()=>{const g=document.getElementById('ghHistoryButton');const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e?(e.id||e.tagName+'.'+e.className):null})()`));
  const kutu = await b.ev(`(()=>{const r=document.getElementById('ghHistoryButton').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await b.gonder("Input.dispatchMouseEvent", { type, x: kutu.x, y: kutu.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  }
  const hedef = await Promise.race([yeniHedef, new Promise(r => setTimeout(() => r(null), 8000))]);
  let url = null;
  for (let i = 0; i < 30 && hedef && !url; i++) {
    url = sekmeAdresleri.find(u => u.includes("#")) || null;
    if (!url) await new Promise(r => setTimeout(r, 200));
  }
  if (hedef && !url) url = sekmeAdresleri[0] || null;
  console.log("     yeni sekme:", url, "| görülen adres sayısı:", sekmeAdresleri.length);
  if (hedef) await b.gonder("Target.closeTarget", { targetId: hedef.targetId }).catch(() => {});
  kontrol("tıklama yeni sekme açtı", Boolean(hedef));
  const hash = url && url.includes("#") ? url.slice(url.indexOf("#") + 1) : "";
  const p = new URLSearchParams(hash);
  kontrol("yeni sekme adresi gecmis.rosesunweather.com", Boolean(url) && url.startsWith("https://gecmis.rosesunweather.com/"));
  kontrol("fragment: aktif konum + tercihler", p.get("v") === "1" && p.get("lat") === "40.3522" && p.get("lon") === "27.9767" && p.get("tz") === "Europe/Istanbul" && p.get("lang") === "tr" && p.get("src") === "manual", hash);
  kontrol("fragment: yerelde from yok (yalnız iki resmi host)", !p.has("from"), hash);
  if (KANIT) await b.ekranGoruntusu(`${KANIT}/ana-ust-390.png`);
  // Yerel sunucu service-worker.js'i kasıtlı 404 verir (SW yükseltme yarışı olmasın);
  // kaydın bu tek hata satırı beklenir ve ayrıca sayılır, başka hata kabul edilmez.
  const swHatasi = b.hatalar.filter(h => /fetching the script/.test(h));
  const digerHatalar = b.hatalar.filter(h => !/fetching the script/.test(h));
  console.log("     beklenen SW-404 satırı:", swHatasi.length);
  kontrol("JS hatası 0 (SW-404 hariç)", digerHatalar.length === 0, JSON.stringify(digerHatalar.slice(0, 5)));
} finally {
  b.kapat();
  server.close();
}
console.log(`\nana-uygulama-dugme: ${gecen} gecti, ${kalan} kaldi`);
process.exit(kalan ? 1 : 0);
