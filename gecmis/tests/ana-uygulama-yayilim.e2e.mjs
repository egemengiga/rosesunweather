/* v10.8.71 — ana uygulamada Geçmiş yayılımı: gerçek tarayıcı, yerel kopya, GERÇEK fare/tuş.
 *  M1) Geçmişten dönüş (#...&from=gecmis): konum + tercihler uygulanır, fragment silinir;
 *      kötü niyetli/bozuk fragment hiçbir şey yazmaz.
 *  M2) Duyuru kartı: ilk ziyarette (rehber) ve açık tema kartıyla aynı oturumda ÇIKMAZ;
 *      çıktığında 1 gün sessiz, "Daha sonra" 7 gün, × / Esc 3 gün, "Evet" yeni sekme +
 *      bir daha yok; TR/EN/DE; depo yazılamıyorsa hiç yok.
 *  M3) Geçmiş düğmesi vurgusu: açık/koyu, mobil/masaüstü, yerleşim kayması 0, hareket
 *      azaltmada durur, ilk tıklamada ve 7 gün sonunda biter.
 * Service worker yerelde kasıtlı kapalı (404).
 * Çalıştır: node gecmis/tests/ana-uygulama-yayilim.e2e.mjs [kanit-dizini] */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { tarayiciBaslat, REPO } from "./lib/tarayici.mjs";

const KANIT = process.argv[2] || null;
const HTML = readFileSync(resolve(REPO, "index.html"), "utf8");
const DAMGA = (HTML.match(/const GH_YARDIM_DAMGASI = "([^"]+)"/) || [])[1];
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

const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  // Headless Chrome en-US açılır; Türkiye'deki kullanıcı gibi tr-TR (metinler birebir TR denetlenir).
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  // Dış sağlayıcıların HTTP hata yanıtları (429/5xx) JS hatası değildir; ayrı sayılır ve raporlanır.
  const kaynakHatalari = [];
  b.on("Log.entryAdded", p => { if (/Failed to load resource/.test(p.entry.text) && !/service-worker/.test(p.entry.url || "")) kaynakHatalari.push((p.entry.text.match(/status of (\d+)/) || [])[1] + " " + (p.entry.url || "").replace(/\?.*$/, "")); });
  await b.gonder("Target.setDiscoverTargets", { discover: true });
  const yeniSekmeler = [];
  // Geçmiş sitesi fragment'ı açılır açılmaz siler; sekmenin gördüğü TÜM adresler saklanır.
  const sekmeAdresleri = new Map();
  const adresEkle = t => { if (!sekmeAdresleri.has(t.targetId)) sekmeAdresleri.set(t.targetId, []); if (t.url) sekmeAdresleri.get(t.targetId).push(t.url); };
  b.on("Target.targetCreated", p => { if (p.targetInfo.type === "page" && p.targetInfo.openerId) { yeniSekmeler.push(p.targetInfo); adresEkle(p.targetInfo); } });
  b.on("Target.targetInfoChanged", p => { if (sekmeAdresleri.has(p.targetInfo.targetId)) adresEkle(p.targetInfo); });
  // Ad alanına HTML enjeksiyonu çalışırsa alert() CDP'yi kilitlemesin: kaydedilip kapatılır.
  const diyaloglar = [];
  b.on("Page.javascriptDialogOpening", p => { diyaloglar.push(p.message); b.gonder("Page.handleJavaScriptDialog", { accept: false }).catch(() => {}); });
  const yeniSekmeBekle = async (onceki, ms = 8000) => {
    const son = Date.now() + ms;
    while (Date.now() < son && yeniSekmeler.length <= onceki) await bekle(100);
    const h = yeniSekmeler[onceki];
    if (!h) return null;
    let url = "";
    for (let i = 0; i < 30 && !url; i++) {
      url = (sekmeAdresleri.get(h.targetId) || []).find(u => u.includes("#")) || "";
      if (!url) await bekle(200);
    }
    if (!url) url = (sekmeAdresleri.get(h.targetId) || [])[0] || "";
    // Açılan geçmiş sekmesi işi bitince kapatılır (açık sekme/ağ trafiği bırakılmaz).
    await b.gonder("Target.closeTarget", { targetId: h.targetId }).catch(() => {});
    return url;
  };
  const snapHazir = (lat = null) => b.bekleKosul(`typeof lastWeatherRenderSnapshot!=='undefined' && lastWeatherRenderSnapshot && lastWeatherRenderSnapshot.cache && lastWeatherRenderSnapshot.cache.lat${lat === null ? "" : "===" + lat}`, 90000);
  const anaYukle = async (hash = "", lat = null) => { await b.git(base + hash); return snapHazir(lat); };
  const depo = k => b.ev(`localStorage.getItem(${JSON.stringify(k)})`);
  const depoYaz = (k, v) => b.ev(`(localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}), true)`);
  const depoSil = (...k) => b.ev(`(${JSON.stringify(k)}.forEach(x=>localStorage.removeItem(x)), true)`);
  const tikla = async sel => {
    await b.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:"nearest"})`);
    await bekle(120);
    const k = await b.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    await bekle(200);
  };
  const ustteMi = sel => b.ev(`(()=>{const g=document.querySelector(${JSON.stringify(sel)});const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!e&&(e===g||g.contains(e))})()`);
  const kartGorunur = () => b.ev("(()=>{const k=document.getElementById('ghGecmisDuyuruKarti');return k.classList.contains('gh-gorunur')&&getComputedStyle(k).display!=='none'&&k.getAttribute('aria-hidden')==='false'})()");
  const kartBekle = (ms = 20000) => b.bekleKosul("(()=>{const k=document.getElementById('ghGecmisDuyuruKarti');return k.classList.contains('gh-gorunur')})()", ms);
  const yakin = (deger, hedef, tol = 120000) => deger !== null && Math.abs(Number(deger) - hedef) <= tol;
  const tusEsc = async () => {
    await b.gonder("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await b.gonder("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await bekle(200);
  };
  const temizProfil = async () => {
    // v10.8.75: Gelecek duyurusu öncelikli; bu test Geçmiş duyurusunu tek başına sınar (Gelecek "kullanıldı").
    await b.ev("(()=>{try{localStorage.clear();sessionStorage.clear();localStorage.setItem('gh_future_used','1')}catch(e){}return true})()");
  };
  kontrol("rehber damgası index.html'den okundu", Boolean(DAMGA), DAMGA);

  /* ---------------- M1) Geçmişten dönüş ---------------- */
  bolum("M1) Geçmişten dönüş (fragment içe alma)");
  await b.gorunum(390, 844);
  await b.git(base + "?bos=1");
  await temizProfil();
  const donusHash = "#v=1&lat=40.3371&lon=27.9519&name=%C3%96rnekli%2C%20Band%C4%B1rma&tz=Europe%2FIstanbul&src=manual&lang=de&theme=winter&scheme=light&tu=f&du=mi&from=gecmis";
  await b.git(base + "?ilk=1" + donusHash);
  const adresHemen = await b.ev("location.href");
  kontrol("fragment ilk betikte silindi (adres çubuğunda kalmaz), sorgu dizesi korunur", adresHemen === base + "?ilk=1", adresHemen);
  const ok1 = await snapHazir(40.3371);
  const d1 = await b.ev(`(()=>{const s=lastWeatherRenderSnapshot;return {lat:s.cache.lat,lon:s.cache.lon,ad:s.name,baslik:(document.getElementById('locationTitle')||{}).textContent||'',
    dil:activeLanguage,tema:activeThemePreference,sema:activeSchemePreference,tu:activeTemperatureUnit,du:activeDistanceUnit,htmlLang:document.documentElement.lang,
    gps:localStorage.getItem('auto_gps_enabled'),kayit:JSON.parse(localStorage.getItem('last_selected_location')||'null')}})()`);
  kontrol("Örnekli koordinatıyla çizildi (GPS sorulmadan)", ok1 && d1.lat === 40.3371 && d1.lon === 27.9519 && d1.gps === "false", JSON.stringify(d1));
  kontrol("konum adı ekranda", /Örnekli/.test(d1.baslik) || /Örnekli/.test(d1.ad), JSON.stringify([d1.baslik, d1.ad]));
  kontrol("dil/tema/şema/birim fragment'tan", d1.dil === "de" && d1.htmlLang === "de" && d1.tema === "winter" && d1.sema === "light" && d1.tu === "f" && d1.du === "mi", JSON.stringify(d1));
  kontrol("kayıt elle seçim biçiminde", d1.kayit && d1.kayit.selectionMode === "manual" && d1.kayit.isDeviceLocation === false && d1.kayit.timezone === "Europe/Istanbul", JSON.stringify(d1.kayit));
  // Geçmiş düğmesi şimdi aynı konumu geri taşır (gidiş-dönüş).
  await b.ev("document.getElementById('ghHistoryButton').focus()");
  const geriHref = await b.ev("document.getElementById('ghHistoryButton').getAttribute('href')");
  const gp = new URLSearchParams(geriHref.slice(geriHref.indexOf("#") + 1));
  kontrol("Geçmiş düğmesi aynı konumu/tercihleri geri taşır", gp.get("lat") === "40.3371" && gp.get("lon") === "27.9519" && gp.get("lang") === "de" && gp.get("tu") === "f" && gp.get("theme") === "winter", geriHref);
  if (KANIT) await b.ekranGoruntusu(`${KANIT}/ana-donus-ornekli-de-390.png`);

  // Kötü niyetli / bozuk: hiçbir şey yazılmaz, mevcut kayıt korunur.
  await temizProfil();
  await depoYaz("last_selected_location", BANDIRMA_KAYIT);
  await depoYaz("auto_gps_enabled", "false");
  for (const [ad, hash] of [
    ["from=gecmis yok", "#v=1&lat=10&lon=10&name=X&src=manual&lang=en"],
    ["from=test (yalnız gecmis kabul)", "#v=1&lat=10&lon=10&name=X&src=manual&lang=en&from=test"],
    ["v=2", "#v=2&lat=10&lon=10&name=X&src=manual&lang=en&from=gecmis"]
  ]) {
    await b.git(base + "?k=" + Date.now() + hash);
    await bekle(400);
    const k = await b.ev("[JSON.parse(localStorage.getItem('last_selected_location')).lat, localStorage.getItem('gercek_hava_language'), location.hash]");
    kontrol(`${ad}: konum/dil yazılmadı, fragment dokunulmadı`, k[0] === 40.3522 && k[1] === null && k[2] === hash, JSON.stringify(k));
  }
  await b.git(base + "?k=" + Date.now() + "#v=1&from=gecmis&src=manual&lat=10&lon=10&name=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&tz=Evil%2F..%2F..&lang=xx&theme=%3Cb%3E");
  const ok2 = await snapHazir(10);
  await bekle(1500);
  // Saat dilimi: içe alma bozuk değeri atar; ana uygulama veri gelince kendi doğruladığı
  // dilimi (API) yazar — bu yüzden "Evil/.." olmaması denetlenir, alanın yokluğu değil.
  const k2 = await b.ev("[JSON.parse(localStorage.getItem('last_selected_location')), localStorage.getItem('gercek_hava_language'), localStorage.getItem('gh_theme_preference'), location.hash, !!document.querySelector('img[src=\"x\"]'), document.body.innerText.includes('<img src=x onerror=alert(1)>')]");
  kontrol("HTML adı metin olarak görünür (enjeksiyon yok), bozuk tz/dil/tema atılır, fragment silinir", ok2 && k2[0].name === "<img src=x onerror=alert(1)>" && !/Evil|\.\./.test(String(k2[0].timezone || "")) && k2[1] === null && k2[2] === null && k2[3] === "" && k2[4] === false && k2[5] === true && diyaloglar.length === 0, JSON.stringify([k2, diyaloglar]));

  /* ---------------- M2) Duyuru kartı ---------------- */
  bolum("M2) Duyuru kartı — ilk ziyaret / açık tema oturumu");
  await temizProfil();
  await depoYaz("last_selected_location", BANDIRMA_KAYIT);
  await depoYaz("auto_gps_enabled", "false");
  await anaYukle("?ilkziyaret=1");
  await b.bekleKosul("document.getElementById('ghHelpOverlay').classList.contains('gh-acik')", 15000);
  await bekle(6000);
  kontrol("ilk ziyaret: rehber açık, Geçmiş duyurusu YOK", (await b.ev("document.getElementById('ghHelpOverlay').classList.contains('gh-acik')")) && !(await kartGorunur()));
  await tikla("#ghHelpOk");
  const acikTema = await b.bekleKosul("document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur')", 15000);
  await tikla("#ghYenilikKoru");
  await bekle(7000);
  kontrol("rehber → açık tema kartı çıktı; aynı oturumda Geçmiş duyurusu YOK", acikTema && !(await kartGorunur()));
  kontrol("bu oturumda duyuru depo anahtarı yazılmadı", (await depo("gh_history_promo_seen")) === null && (await depo("gh_history_promo_snooze_until")) === null);

  bolum("M2b) İkinci ziyaret: duyuru çıkar");
  for (const scheme of ["dark", "light"]) {
    await depoSil("gh_history_promo_seen", "gh_history_promo_snooze_until", "gh_history_promo_impressions");
    await depoYaz("gh_color_scheme", scheme);
    const t0 = Date.now();
    await anaYukle("?ikinci=" + scheme);
    const cikti = await kartBekle();
    const o = await b.ev(`(()=>{const k=document.getElementById('ghGecmisDuyuruKarti');const r=k.getBoundingClientRect();const g=document.getElementById('ghHistoryButton').getBoundingClientRect();
      return {rol:k.getAttribute('role'),baslik:document.getElementById('ghGecmisDuyuruBaslik').textContent.trim(),metin:k.querySelector('.gh-yk-metin').textContent.trim(),
        evet:document.getElementById('ghGecmisDuyuruEvet').textContent.trim(),sonra:document.getElementById('ghGecmisDuyuruSonra').textContent.trim(),
        kapat:document.getElementById('ghGecmisDuyuruKapat').getAttribute('aria-label'),evetHedef:document.getElementById('ghGecmisDuyuruEvet').getAttribute('target'),
        r:[r.left,r.top,r.right,r.bottom].map(Math.round),vw:innerWidth,vh:innerHeight,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
        dugmeyiOrtmez:Math.min(r.bottom,g.bottom)-Math.max(r.top,g.top)<=0||Math.min(r.right,g.right)-Math.max(r.left,g.left)<=0,
        acikTema:document.getElementById('ghYenilikKarti').classList.contains('gh-gorunur'),scheme:document.documentElement.dataset.scheme||document.documentElement.className}})()`);
    kontrol(`${scheme}: rehber ve açık tema görülmüş → duyuru çıktı (tek kart)`, cikti && !o.acikTema && o.rol === "dialog", JSON.stringify(o));
    kontrol(`${scheme}: TR metinler birebir`, o.baslik === "Doğduğunuz gün hava nasıldı, görmek ister misiniz?" && o.metin === "1940’tan bugüne, geçmiş hava durumunu tek tıkla keşfedin." &&
      o.evet === "Evet, hemen bak" && o.sonra === "Daha sonra" && o.kapat === "Kapat" && o.evetHedef === "_blank", JSON.stringify(o));
    kontrol(`${scheme}: görünür alan içinde, yatay taşma yok, Geçmiş düğmesini örtmüyor`, o.r[0] >= 0 && o.r[2] <= o.vw && o.r[1] >= 0 && o.r[3] <= o.vh && o.sw <= o.cw && o.dugmeyiOrtmez, JSON.stringify(o));
    // Ayrıntılı sıklık/konum politikası: ana-uygulama-duyuru-sikligi.e2e.mjs.
    kontrol(`${scheme}: 1. gösterim ALT, sayaç 1, zorunlu evrede susturma yazılmaz, ilk görülme kaydı`, (await b.ev("document.getElementById('ghGecmisDuyuruKarti').dataset.konum")) === "alt" &&
      (await depo("gh_history_promo_impressions")) === "1" && (await depo("gh_history_promo_snooze_until")) === null && /^\d{13}$/.test(await depo("gh_history_promo_seen") || "") && Date.now() >= t0);
    if (KANIT) {
      // Giriş canlandırması (gh-yenilik-gir, .35 sn) bitsin; sabit kart görünür alanla çekilir
      // (tam sayfa yakalama sabit öğeyi ara karede/yanlış yerde gösterebilir).
      await bekle(900);
      const shot = await b.gonder("Page.captureScreenshot", { format: "png" });
      writeFileSync(`${KANIT}/ana-duyuru-${scheme}-390.png`, Buffer.from(shot.data, "base64"));
    }
  }
  await depoYaz("gh_color_scheme", "dark");

  bolum("M2c) Dil");
  for (const [lang, baslik, evet, sonra] of [["en", "What was the weather like on the day you were born? Want to see?", "Yes, show me", "Later"],
    ["de", "Wie war das Wetter am Tag deiner Geburt? Möchtest du es sehen?", "Ja, zeig es mir", "Später"]]) {
    await b.ev(`applyLanguage(${JSON.stringify(lang)}, {persist:false})`);
    await bekle(300);
    const m = await b.ev("[document.getElementById('ghGecmisDuyuruBaslik').textContent.trim(), document.querySelector('#ghGecmisDuyuruKarti .gh-yk-metin').textContent.trim(), document.getElementById('ghGecmisDuyuruEvet').textContent.trim(), document.getElementById('ghGecmisDuyuruSonra').textContent.trim(), document.getElementById('ghGecmisDuyuruKapat').getAttribute('aria-label')]");
    kontrol(`${lang}: başlık/metin/düğmeler/kapat etiketi çevrildi`, m[0] === baslik && m[2] === evet && m[3] === sonra && /1940/.test(m[1]) && !/[çğışÇĞİŞ]/.test(m.join(" ")) && m[4] !== "Kapat", JSON.stringify(m));
  }
  await b.ev(`applyLanguage("tr", {persist:false})`);

  bolum("M2d) Zorunlu 3 gösterimden sonra: Daha sonra = 7 gün, × = 3 gün, Esc = 3 gün");
  await tikla("#ghGecmisDuyuruSonra");
  kontrol("1. gösterimde \"Daha sonra\" → yalnız kapandı, susturma YOK", !(await kartGorunur()) && (await depo("gh_history_promo_snooze_until")) === null);
  await depoYaz("gh_history_promo_impressions", "3");
  await anaYukle("?zorunlu-bitti=1");
  kontrol("sayaç 3 iken normal hatırlatma çıkar (ALT)", (await kartBekle()) && (await b.ev("document.getElementById('ghGecmisDuyuruKarti').dataset.konum")) === "alt");
  await tikla("#ghGecmisDuyuruSonra");
  kontrol("\"Daha sonra\" → kart kapandı, 7 gün sessiz", !(await kartGorunur()) && yakin(await depo("gh_history_promo_snooze_until"), Date.now() + 7 * GUN));
  await anaYukle("?sonra=1");
  await bekle(7000);
  kontrol("7 gün dolmadan yeniden açılışta duyuru yok", !(await kartGorunur()));
  await depoYaz("gh_history_promo_snooze_until", String(Date.now() - 1000));
  await anaYukle("?sure-doldu=1");
  kontrol("süre dolunca yeniden çıkar", await kartBekle());
  await tikla("#ghGecmisDuyuruKapat");
  kontrol("× → kapandı, 3 gün sessiz", !(await kartGorunur()) && yakin(await depo("gh_history_promo_snooze_until"), Date.now() + 3 * GUN));
  await depoYaz("gh_history_promo_snooze_until", String(Date.now() - 1000));
  await anaYukle("?esc=1");
  await kartBekle();
  await tusEsc();
  kontrol("Esc → kapandı, 3 gün sessiz", !(await kartGorunur()) && yakin(await depo("gh_history_promo_snooze_until"), Date.now() + 3 * GUN));

  bolum("M2e) Evet, hemen bak → yeni sekme, bir daha yok");
  await depoYaz("gh_history_promo_snooze_until", "1000000000000");
  await anaYukle("?evet=1");
  await kartBekle();
  kontrol("duyuru açıkken Evet düğmesi tıklanabilir (üstte)", await ustteMi("#ghGecmisDuyuruEvet"));
  const onceki = yeniSekmeler.length;
  await tikla("#ghGecmisDuyuruEvet");
  const evetUrl = await yeniSekmeBekle(onceki);
  const ep = new URLSearchParams((evetUrl || "").split("#")[1] || "");
  kontrol("yeni sekme gecmis.rosesunweather.com + konum/tercih fragment'ı", Boolean(evetUrl) && evetUrl.startsWith("https://gecmis.rosesunweather.com/#") && ep.get("lat") === "40.3522" && ep.get("lang") === "tr" && ep.get("src") === "manual", evetUrl);
  kontrol("Evet → kart kapandı, kullanıldı işareti, vurgu bitti", !(await kartGorunur()) && (await depo("gh_history_used")) === "1" && !(await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")));
  await depoYaz("gh_history_promo_snooze_until", "1000000000000");
  await anaYukle("?evet-sonrasi=1");
  await bekle(7000);
  kontrol("kullanıldıktan sonra (erteleme bitse bile) duyuru ve vurgu yok", !(await kartGorunur()) && !(await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")));

  /* ---------------- M3) Vurgu ---------------- */
  bolum("M3) Geçmiş düğmesi vurgusu");
  // Duyuru bu bölümde karışmasın: ertelenmiş tutulur.
  for (const [scheme, w, h] of [["dark", 390, 844], ["light", 390, 844], ["dark", 1280, 900], ["light", 1280, 900]]) {
    await depoSil("gh_history_used", "gh_history_glow_since");
    await depoYaz("gh_history_promo_snooze_until", String(Date.now() + 30 * GUN));
    await depoYaz("gh_history_promo_impressions", "3");   // zorunlu evre bitmiş: erteleme geçerli
    await depoYaz("gh_color_scheme", scheme);
    await b.gorunum(w, h);
    await anaYukle(`?vurgu=${scheme}${w}`);
    await bekle(400);
    const v = await b.ev(`(()=>{const g=document.getElementById('ghHistoryButton'),t=document.getElementById('ghThemeButton');const a=getComputedStyle(g,'::after');const rg=g.getBoundingClientRect(),rt=t.getBoundingClientRect();
      return {sinif:g.classList.contains('gh-gecmis-vurgu'),anim:a.animationName,golge:a.boxShadow,renk:getComputedStyle(g).color,olay:a.pointerEvents,icerik:a.content,
        ayni:[rg.width,rg.height,rg.top].join()===[rt.width,rt.height,rt.top].join(),since:localStorage.getItem('gh_history_glow_since'),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}})()`);
    const et = `${scheme} ${w}px`;
    kontrol(`${et}: vurgu açık, canlanıyor`, v.sinif && v.anim === "gh-gecmis-vurgu" && v.icerik === '""', JSON.stringify(v));
    kontrol(`${et}: renk düğmenin kendi vurgusu (currentColor)`, v.golge.includes(v.renk), JSON.stringify([v.golge, v.renk]));
    kontrol(`${et}: tıklamayı engellemez, boyut/hiza tema düğmesiyle aynı, taşma yok`, v.olay === "none" && v.ayni && v.sw <= v.cw && (await ustteMi("#ghHistoryButton")), JSON.stringify(v));
    kontrol(`${et}: ilk gösterim zamanı yazıldı`, /^\d{13}$/.test(v.since || ""), v.since);
    if (KANIT) {
      await b.ev("window.scrollTo(0,0)");
      // Canlandırmanın en parlak anı (opaklık .6) yakalanır.
      await b.ev("(()=>{for(const a of document.getAnimations()){if(a.animationName==='gh-gecmis-vurgu'){a.pause();a.currentTime=1300;}}return true})()");
      const alt = await b.ev("Math.ceil(document.getElementById('ghHistoryButton').getBoundingClientRect().bottom + 18)");
      const shot = await b.gonder("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: alt, scale: 2 } });
      writeFileSync(`${KANIT}/ana-vurgu-${scheme}-${w}.png`, Buffer.from(shot.data, "base64"));
      await b.ev("(()=>{for(const a of document.getAnimations()){if(a.animationName==='gh-gecmis-vurgu')a.play();}return true})()");
    }
  }
  bolum("M3b) Yerleşim kayması ve hareket azaltma");
  await b.gorunum(390, 844);
  await bekle(1200);
  // Yalnız üst satırı (marka + Geçmiş/Tema/Konum) etkileyen kaymalar sayılır; sayfanın
  // başka yerindeki geç yüklenen kartlar bu özelliğin sonucu değildir (ayrıca raporlanır).
  await b.ev(`(()=>{window.__cls=0;window.__clsN=0;window.__clsTum=0;const satir=document.getElementById('ghVersionLine').parentElement.parentElement;
    new PerformanceObserver(l=>{for(const e of l.getEntries()){if(e.hadRecentInput)continue;window.__clsTum+=e.value;
      if((e.sources||[]).some(s=>s.node&&(satir.contains(s.node)||s.node.contains(satir)))){window.__cls+=e.value;window.__clsN++;}}}).observe({type:'layout-shift'});return true})()`);
  const ornek = [];
  for (let i = 0; i < 14; i++) {
    ornek.push(await b.ev("['ghHistoryButton','ghThemeButton','locationBtn','ghVersionLine'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round).join(',')}).join('|')"));
    await bekle(400);
  }
  kontrol("5,6 sn (iki döngü) boyunca üst satır kutuları sabit", new Set(ornek).size === 1, [...new Set(ornek)].join(" || "));
  const cls = await b.ev("[window.__cls, window.__clsN, window.__clsTum]");
  console.log("     sayfanın tamamında (bilgi):", cls[2]);
  kontrol("Layout Instability API: üst satırda kayma 0 (vurgu süresince)", cls[0] === 0 && cls[1] === 0, JSON.stringify(cls));
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await bekle(200);
  const az = await b.ev("[getComputedStyle(document.getElementById('ghHistoryButton'),'::after').animationName, getComputedStyle(document.getElementById('ghHistoryButton'),'::after').opacity]");
  kontrol("hareket azaltma: canlandırma yok, durgun hafif halka (opaklık .35)", az[0] === "none" && Number(az[1]) === 0.35, JSON.stringify(az));
  await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  bolum("M3c) 7 gün sınırı ve ilk tıklama");
  for (const [ad, gecen, beklenen] of [["6,9 gün", 6.9 * GUN, true], ["7 gün + 1 sn", 7 * GUN + 1000, false]]) {
    await depoYaz("gh_history_glow_since", String(Date.now() - gecen));
    await anaYukle("?gun=" + encodeURIComponent(ad));
    kontrol(`${ad} sonra vurgu ${beklenen ? "sürüyor" : "bitti"}`, (await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")) === beklenen);
  }
  await depoYaz("gh_history_glow_since", "bozuk");
  await anaYukle("?bozuk=1");
  kontrol("bozuk zaman kaydı → şimdi ile yeniden başlar (sonsuz vurgu yok)", (await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")) && /^\d{13}$/.test(await depo("gh_history_glow_since")));
  await b.ev("window.scrollTo(0,0)");
  await b.bekleKosul("(()=>{const g=document.getElementById('ghHistoryButton');const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!e&&(e===g||g.contains(e))})()", 15000);
  const once2 = yeniSekmeler.length;
  await tikla("#ghHistoryButton");
  const dugmeUrl = await yeniSekmeBekle(once2);
  kontrol("ilk gerçek tıklama: yeni sekme açıldı, vurgu kalktı, kullanıldı işareti", Boolean(dugmeUrl) && dugmeUrl.startsWith("https://gecmis.rosesunweather.com/") &&
    !(await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")) && (await depo("gh_history_used")) === "1", dugmeUrl);
  await anaYukle("?tiklandi=1");
  kontrol("yeniden açılışta vurgu yok", !(await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")));

  bolum("M4) Depo yazılamıyorsa: vurgu ve duyuru hiç yok");
  await temizProfil();
  const s1 = await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("last_selected_location", ${JSON.stringify(BANDIRMA_KAYIT)});localStorage.setItem("auto_gps_enabled","false");localStorage.setItem("gh_yardim_gorulen", ${JSON.stringify(DAMGA)});localStorage.setItem("gh_duyuru_acik_tema_v2","1");}catch(e){}
    (()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(String(k).startsWith("gh_history_"))throw new DOMException("kota","QuotaExceededError");return o.call(this,k,v)}})();` });
  await anaYukle("?kota=1");
  await bekle(7000);
  kontrol("gh_history_* yazılamıyor: vurgu yok, duyuru yok, uygulama çalışıyor", !(await b.ev("document.getElementById('ghHistoryButton').classList.contains('gh-gecmis-vurgu')")) && !(await kartGorunur()) && (await b.ev("!!lastWeatherRenderSnapshot")));
  await b.gonder("Page.removeScriptToEvaluateOnNewDocument", { identifier: s1.identifier });

  const swHatasi = b.hatalar.filter(h => /fetching the script/.test(h));
  const diger = b.hatalar.filter(h => !/fetching the script/.test(h));
  const jsHatalari = diger.filter(h => !/^log: Failed to load resource/.test(h));
  console.log("     beklenen SW-404 satırı:", swHatasi.length);
  const say = {};
  for (const k of kaynakHatalari) say[k] = (say[k] || 0) + 1;
  console.log("     dış sağlayıcı HTTP hata yanıtları (JS hatası değil):", kaynakHatalari.length, JSON.stringify(say));
  kontrol("JS hatası 0 (istisna + console.error; SW-404 ve sağlayıcı HTTP yanıtları hariç)", jsHatalari.length === 0, JSON.stringify(jsHatalari.slice(0, 6)));
} finally {
  b.kapat();
  server.close();
}
console.log(`\nana-uygulama-yayilim: ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/ana-uygulama-yayilim.json`, JSON.stringify({ zaman: new Date().toISOString(), gecen, kalan, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
