/* RoseSun Weather · Geçmiş v1.1.2 — telefonda klavye açıkken konum araması (headless Chrome).
 * gelecek.rosesunweather.com tests/klavye-arama.e2e.mjs ile aynı ölçütler.
 * Klavye taklidi: "gorunur" kipi (Android Chrome varsayılanı) sahte window.visualViewport ile;
 * "icerik" kipi (Samsung / resizes-content) pencerenin kısalmasıyla. Yer araması CDP ile sahte.
 * Çalıştır: node gecmis/tests/gecmis-klavye-arama.e2e.mjs [kanit-dizini] */
import { writeFileSync } from "node:fs";
import { tarayiciBaslat, yerelSunucu } from "./lib/tarayici.mjs";

const KANIT = process.argv[2] || null;
const bekle = ms => new Promise(r => setTimeout(r, ms));
const SONUCLAR = [
  ["Bandırma", 40.35222, 27.97667, "TR", "Balıkesir"], ["Bangkok", 13.75398, 100.50144, "TH", "Bangkok"], ["Banja Luka", 44.77583, 17.18556, "BA", "Republika Srpska"],
  ["Bandung", -6.90389, 107.61861, "ID", "West Java"], ["Bangalore", 12.97194, 77.59369, "IN", "Karnataka"], ["Banff", 51.17622, -115.56982, "CA", "Alberta"],
  ["Bangor", 54.65338, -5.66895, "GB", "Northern Ireland"], ["Banská Bystrica", 48.73946, 19.15349, "SK", "Banskobystrický"]
].map(([name, latitude, longitude, country_code, admin1]) => ({ name, latitude, longitude, country_code, admin1, timezone: "UTC" }));
const SAHTE_VV = `(() => {
  const vv = new EventTarget(); let klavye = 0;
  Object.defineProperties(vv, {
    height: { get: () => window.innerHeight - klavye }, width: { get: () => window.innerWidth },
    offsetTop: { get: () => 0 }, offsetLeft: { get: () => 0 }, pageTop: { get: () => window.scrollY }, pageLeft: { get: () => 0 }, scale: { get: () => 1 }
  });
  window.__klavye = px => { klavye = px; vv.dispatchEvent(new Event("resize")); };
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => vv });
})();`;
let gecen = 0, kalan = 0;
const kontrol = (ad, kosul, ayrinti = "") => { if (kosul) { gecen++; } else { kalan++; console.log("  KALDI", ad, ayrinti); } };
const js = s => JSON.stringify(s);

const server = await yerelSunucu();
const base = `http://127.0.0.1:${server.address().port}/`;
const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: SAHTE_VV });
  b.on("Fetch.requestPaused", p => {
    const u = new URL(p.request.url);
    const q = (u.searchParams.get("name") || u.searchParams.get("q") || "").toLocaleLowerCase("tr");
    const govde = u.hostname.startsWith("geocoding") ? (q.startsWith("ba") && !q.includes("x") ? { results: SONUCLAR } : { generationtime_ms: 0.1 }) : u.hostname.startsWith("photon") ? { type: "FeatureCollection", features: [] } : [];
    b.gonder("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }],
      body: Buffer.from(JSON.stringify(govde)).toString("base64") }).catch(() => {});
  });
  await b.gonder("Fetch.enable", { patterns: [{ urlPattern: "https://geocoding-api.open-meteo.com/*" }, { urlPattern: "https://nominatim.openstreetmap.org/*" }, { urlPattern: "https://photon.komoot.io/*" }, { urlPattern: "https://archive-api.open-meteo.com/*" }] });

  const ac = async (dil, w, h, dokunmatik = true) => {
    await b.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: dokunmatik });
    await b.gonder("Emulation.setTouchEmulationEnabled", dokunmatik ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await b.git(base);
    await b.bekleKosul("!!document.getElementById('searchInput')");
    await b.ev(`(()=>{const s=document.getElementById('languageSelect');if(s&&s.value!==${js(dil)}){s.value=${js(dil)};s.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
    await bekle(150);
  };
  const yaz = async metin => { for (const ch of metin) await b.gonder("Input.insertText", { text: ch }); };
  const listeBekle = () => b.bekleKosul("!document.getElementById('searchResults').hidden && document.querySelectorAll('#searchResults .result-option').length > 0", 4000);
  const durum = () => b.ev(`(()=>{const s=document.getElementById('searchInput'),l=document.getElementById('searchResults'),vv=window.visualViewport;
    const r=s.getBoundingClientRect(),lr=l.getBoundingClientRect();const alt=vv.offsetTop+vv.height;const sec=[...l.querySelectorAll('.result-option')];
    const tam=l.hidden?0:sec.filter(o=>{const q=o.getBoundingClientRect();return q.top>=lr.top-0.5&&q.bottom<=Math.min(lr.bottom,alt)+0.5}).length;
    return {y:Math.round(scrollY),ust:Math.round(r.top-vv.offsetTop),acik:!l.hidden,listeAlt:Math.round(lr.bottom),gorunurAlt:Math.round(alt),sec:sec.length,tam,kayar:l.scrollHeight>l.clientHeight+1,
      max:l.style.maxHeight,bosluk:document.getElementById('klavyeBoslugu').getBoundingClientRect().height,odak:document.activeElement.id,coarse:matchMedia('(pointer: coarse)').matches,lang:document.documentElement.lang}})()`);
  const odaklan = async () => {
    await b.ev("document.getElementById('searchInput').scrollIntoView({block:'center'})");
    await b.ev("document.getElementById('searchInput').focus({preventScroll:true})");
  };

  for (const dil of ["tr", "en", "de"]) {
    for (const [w, h] of [[320, 640], [360, 740], [390, 844], [412, 915], [430, 932]]) {
      const K = Math.round(h * 0.42);
      const ad = `${dil} ${w}×${h}`;
      await ac(dil, w, h);
      await odaklan();
      await bekle(150);
      const d1 = await durum();
      kontrol(`${ad} dil ve dokunmatik taklidi`, d1.lang === dil && d1.coarse, js(d1));
      kontrol(`${ad} klavye açılmadan boşluk/kaydırma yok`, d1.bosluk === 0, js(d1));
      await b.ev(`__klavye(${K})`);
      await bekle(250);
      const d2 = await durum();
      kontrol(`${ad} klavye açılınca kutu görünür alanın tepesinde (8–20 px)`, d2.ust >= 8 && d2.ust <= 20 && d2.odak === "searchInput", js(d2));
      await yaz("Ban");
      kontrol(`${ad} öneriler geldi`, await listeBekle());
      await bekle(100);
      const d3 = await durum();
      kontrol(`${ad} liste klavyenin üstünde bitiyor, en az 3 öneri tam görünür, fazlası kayar`, d3.acik && d3.listeAlt <= d3.gorunurAlt + 1 && d3.tam >= 3 && (d3.tam === d3.sec || d3.kayar), js(d3));
      kontrol(`${ad} odak kutuda`, d3.odak === "searchInput", js(d3));
      await yaz("d");
      await bekle(700);
      const d4 = await durum();
      kontrol(`${ad} yazmaya devam: sayfa zıplamadı`, Math.abs(d4.y - d3.y) <= 1 && d4.acik, js({ once: d3.y, sonra: d4.y }));
      await b.ev("document.body.dispatchEvent(new Event('touchmove',{bubbles:true})); window.scrollBy(0,-60);");
      await bekle(100);
      const elle = (await durum()).y;
      await yaz("x");
      await bekle(700);
      const d5 = await durum();
      kontrol(`${ad} elle kaydırmaya saygı`, Math.abs(d5.y - elle) <= 1, js({ elle, d5 }));
      // Seçim
      await ac(dil, w, h);
      await odaklan();
      await b.ev(`__klavye(${K})`);
      await bekle(200);
      await yaz("Ban");
      await listeBekle();
      await bekle(100);
      if (KANIT && dil === "tr") {
        await b.ev(`(()=>{const d=document.createElement('div');d.id='__kk';d.textContent='klavye (${K} px)';Object.assign(d.style,{position:'fixed',left:0,right:0,bottom:0,height:'${K}px',background:'rgba(120,120,130,.92)',display:'grid',placeItems:'center',font:'600 14px sans-serif',zIndex:99999});document.body.append(d)})()`);
        const shot = await b.gonder("Page.captureScreenshot", { format: "png" });
        writeFileSync(`${KANIT}/gecmis-klavye-${w}-liste.png`, Buffer.from(shot.data, "base64"));
        await b.ev("document.getElementById('__kk')?.remove()");
      }
      const n = await b.ev("(()=>{const r=document.querySelector('#searchResults .result-option').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
      await b.gonder("Input.dispatchMouseEvent", { type: "mousePressed", x: n.x, y: n.y, button: "left", clickCount: 1 });
      kontrol(`${ad} öneriye basılıyken odak kutuda`, (await durum()).odak === "searchInput");
      await b.gonder("Input.dispatchMouseEvent", { type: "mouseReleased", x: n.x, y: n.y, button: "left", clickCount: 1 });
      await bekle(100);
      await b.ev("__klavye(0)");
      await bekle(300);
      const d6 = await durum();
      const cip = await b.ev("(()=>{const c=document.getElementById('locationChip').getBoundingClientRect();return {ust:Math.round(c.top),alt:Math.round(c.bottom),h:innerHeight,ad:document.getElementById('locationName').textContent}})()");
      kontrol(`${ad} seçim: klavye kapandı, liste gizli, boşluk kalktı`, d6.odak !== "searchInput" && !d6.acik && d6.bosluk === 0 && d6.max === "", js(d6));
      kontrol(`${ad} seçim: çip görünür alanda, Bandırma seçili`, cip.ust >= 0 && cip.alt <= cip.h && cip.ad.startsWith("Bandırma"), js(cip));
    }
  }
  for (const [w, h] of [[360, 740], [390, 844]]) {
    const K = Math.round(h * 0.42);
    await ac("tr", w, h);
    await odaklan();
    await b.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: h - K, deviceScaleFactor: 1, mobile: true });
    await bekle(400);
    await yaz("Ban");
    await listeBekle();
    await bekle(150);
    const d = await durum();
    kontrol(`içerik kipi ${w}×${h}: kutu tepede, liste görünür alanda, ≥3 öneri`, d.ust >= 8 && d.ust <= 20 && d.listeAlt <= d.gorunurAlt + 1 && d.tam >= 3, js(d));
  }
  for (const [w, h] of [[1280, 800], [768, 1024]]) {
    await ac("tr", w, h, false);
    const once = await durum();
    await b.ev("document.getElementById('searchInput').focus()");
    await yaz("Ban");
    await listeBekle();
    await bekle(200);
    const d = await durum();
    kontrol(`masaüstü ${w}×${h}: kaydırma/boşluk/liste sınırı yok`, d.y === once.y && d.bosluk === 0 && d.max === "" && !d.coarse, js(d));
  }
  kontrol("JS hatası yok", b.hatalar.length === 0, b.hatalar.slice(0, 4).join(" | "));
} finally {
  b.kapat();
  server.close();
}
console.log(`\ngecmis-klavye-arama: ${gecen} gecti, ${kalan} kaldi`);
process.exit(kalan ? 1 : 0);
