/* YAYIMLANMIŞ gecmis.rosesunweather.com — uçtan uca (gerçek Chrome, gerçek Nginx/TLS, gerçek API).
 * Taze profil = gizli pencere eşdeğeri (önbellekte eski 301 yok).
 *  A. TEST ana uygulamasından GERÇEK tıklama → yeni sekme → durum aktarımı
 *  B. Bandırma 06.02.1986: arama arayüzüyle seçim + ham API yanıtıyla birebir karşılaştırma
 *  C. 01.01.1940 küresel örnekler
 *  D. Smoke: TR/EN/DE, açık/koyu, mevsimler, °C/°F, km/mph, 375 px / masaüstü, CSP, JS hatası
 * Çalıştır: node gecmis/tests/yayimlanmis-gecmis.e2e.mjs <kanit-dizini> */
import { readFileSync, writeFileSync } from "node:fs";
import { tarayiciBaslat, sekmeyeBaglan } from "./lib/tarayici.mjs";

const KANIT = process.argv[2];
const GECMIS = "https://gecmis.rosesunweather.com/";
const TEST = "https://test.rosesunweather.com/";
const bekle = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0, kalan = 0;
const kayit = [];
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 500) });
};
const bolum = ad => console.log(`\n== ${ad}`);
const CSP_DINLE = "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));";

const b = await tarayiciBaslat();
let sekme = null;
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });

  /* ------------------------------------------------------------------ */
  bolum("A. TEST → Geçmiş: gerçek tıklama ve durum aktarımı");
  // Kullanıcının ekranındaki gibi Örnekli; tercihler bilerek varsayılan DIŞI (aktarım görünsün).
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: `try{
    if(location.hostname==='test.rosesunweather.com'&&!sessionStorage.getItem('__tohum')){sessionStorage.setItem('__tohum','1');
    localStorage.setItem('last_selected_location',JSON.stringify({lat:40.3371,lon:27.9519,name:'Örnekli, Bandırma, Balıkesir',isDeviceLocation:false,selectionMode:'manual',manualLabel:'Örnekli, Bandırma, Balıkesir',nameLanguage:'tr',localizedNames:{tr:'Örnekli, Bandırma, Balıkesir'},timezone:'Europe/Istanbul'}));
    localStorage.setItem('auto_gps_enabled','false');localStorage.setItem('gercek_hava_language','tr');localStorage.setItem('gh_theme_preference','winter');
    localStorage.setItem('gh_color_scheme','light');localStorage.setItem('gercek_hava_temperature_unit','f');localStorage.setItem('gercek_hava_distance_unit','mi');}}catch(e){}` });
  await b.gorunum(390, 844);
  await b.git(TEST);
  const hazir = () => b.ev(`({ok:document.readyState==='complete'&&!!document.getElementById('ghHistoryButton')&&typeof lastWeatherRenderSnapshot!=='undefined'&&!!(lastWeatherRenderSnapshot&&lastWeatherRenderSnapshot.cache),t:performance.timeOrigin,v:(document.getElementById('ghVersionLine')||{}).textContent})`).catch(() => ({ ok: false }));
  let kararli = null;
  for (let tur = 0; tur < 5 && !kararli; tur++) {
    let ilk = null;
    for (let i = 0; i < 300 && !ilk; i++) { const s = await hazir(); if (s.ok) ilk = s; else await bekle(200); }
    if (!ilk) continue;
    await bekle(8000);
    const iki = await hazir();
    if (iki.ok && iki.t === ilk.t) kararli = iki;
  }
  // v10.8.75: beklenen TEST sürümü sabit değil, depodaki index.html başlığından (v71 sabiti TEST v73'te kırmızıydı).
  const BEKLENEN_TEST = (readFileSync(new URL("../../index.html", import.meta.url), "utf8").match(/<title>[^<]*?(v\d+\.\d+\.\d+)<\/title>/) || [])[1] || "?";
  kontrol(`TEST kararlı ve sürüm ${BEKLENEN_TEST} (DOM)`, Boolean(kararli) && (kararli.v || "").trim().startsWith(BEKLENEN_TEST), kararli?.v);
  await b.ev(`(()=>{for(const id of ['ghHelpClose','ghYenilikKapat']){const k=document.getElementById(id);if(k&&k.offsetParent!==null)k.click();}})()`);
  await bekle(500);
  await b.gonder("Target.setDiscoverTargets", { discover: true });
  // Yeni sekmenin gezindiği TÜM adresler (uygulama fragment'ı milisaniyeler içinde sildiği için).
  const sekmeAdresleri = new Map();
  const adresKaydet = info => { if (info.type === "page") { if (!sekmeAdresleri.has(info.targetId)) sekmeAdresleri.set(info.targetId, []); sekmeAdresleri.get(info.targetId).push(info.url); } };
  b.on("Target.targetCreated", e => adresKaydet(e.targetInfo));
  b.on("Target.targetInfoChanged", e => adresKaydet(e.targetInfo));
  const yeni = new Promise(res => b.on("Target.targetCreated", e => { if (e.targetInfo.type === "page" && e.targetInfo.openerId) res(e.targetInfo); }));
  await b.ev("window.scrollTo(0,0)");
  await b.bekleKosul(`(()=>{const g=document.getElementById('ghHistoryButton');const r=g.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!e&&(e===g||g.contains(e))})()`, 15000);
  const kutu = await b.ev(`(()=>{const r=document.getElementById('ghHistoryButton').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: kutu.x, y: kutu.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  const hedef = await Promise.race([yeni, bekle(10000).then(() => null)]);
  kontrol("gerçek tıklama yeni sekme açtı", Boolean(hedef));
  if (!hedef) throw new Error("yeni sekme yok");
  await bekle(3000);
  const adresler = sekmeAdresleri.get(hedef.targetId) || [];
  console.log("     sekmenin adres geçmişi:", JSON.stringify(adresler));
  const ilkUrl = adresler.find(u => u.includes("#v=1&")) || adresler[adresler.length - 1] || "";
  console.log("     başlangıç adresi:", ilkUrl);
  kontrol("sekme hiçbir an rosesunweather.com (canlı) adresinde olmadı", adresler.every(u => !/^https?:\/\/(www\.)?rosesunweather\.com/.test(u)), JSON.stringify(adresler));
  kontrol("başlangıç adresi https://gecmis.rosesunweather.com/#v=1&…", /^https:\/\/gecmis\.rosesunweather\.com\/#v=1&/.test(ilkUrl), ilkUrl);
  const fp = new URLSearchParams(ilkUrl.slice(ilkUrl.indexOf("#") + 1));
  kontrol("fragment: Örnekli 40.3371/27.9519, tz, lang=tr, winter, light, °F, mi, from=test",
    fp.get("lat") === "40.3371" && fp.get("lon") === "27.9519" && fp.get("tz") === "Europe/Istanbul" && fp.get("lang") === "tr" &&
    fp.get("theme") === "winter" && fp.get("scheme") === "light" && fp.get("tu") === "f" && fp.get("du") === "mi" && fp.get("from") === "test", ilkUrl);
  sekme = await sekmeyeBaglan(b.port, hedef.targetId);
  await sekme.gonder("Runtime.enable");
  await sekme.gonder("Network.enable");
  const agYanitlari = [];
  sekme.on("Network.responseReceived", p => agYanitlari.push({ url: p.response.url, status: p.response.status }));
  const kurulu = await sekme.bekleKosul("document.readyState==='complete' && !!window.__gecmis", 20000);
  kontrol("Geçmiş uygulaması yüklendi", kurulu);
  const durum = await sekme.ev(`({href:location.href,origin:location.origin,nav:(performance.getEntriesByType('navigation')[0]||{}).name,snap:__gecmis.snapshot(),
    lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,scheme:document.documentElement.dataset.scheme,
    tu:document.getElementById('temperatureUnitSelect').value,du:document.getElementById('distanceUnitSelect').value,back:document.getElementById('backLink').href,
    chip:document.getElementById('locationName').textContent,coords:document.getElementById('locationCoords').textContent,
    depo:{loc:localStorage.getItem('gecmis_last_location'),th:localStorage.getItem('gh_theme_preference'),sc:localStorage.getItem('gh_color_scheme'),tu:localStorage.getItem('gercek_hava_temperature_unit'),du:localStorage.getItem('gercek_hava_distance_unit'),lang:localStorage.getItem('gercek_hava_language')},
    title:document.title,build:document.documentElement.dataset.build})`);
  console.log("     son adres:", durum.href, "| çip:", durum.chip, durum.coords);
  kontrol("son adres gecmis.rosesunweather.com, fragment temizlendi", durum.href === GECMIS, durum.href);
  kontrol("rosesunweather.com'a gidilmedi (origin ve gezinme kaydı)", durum.origin === "https://gecmis.rosesunweather.com" && /^https:\/\/gecmis\.rosesunweather\.com\//.test(durum.nav || ""), JSON.stringify([durum.origin, durum.nav]));
  kontrol("konum alındı (Örnekli, 4 ondalık, tz)", durum.snap.location && durum.snap.location.lat === 40.3371 && durum.snap.location.lon === 27.9519 && durum.snap.location.tz === "Europe/Istanbul" && /Örnekli/.test(durum.chip), JSON.stringify(durum.snap.location));
  kontrol("tercihler uygulandı: tr / winter / light / °F / mi", durum.lang === "tr" && durum.theme === "winter" && durum.scheme === "light" && durum.tu === "f" && durum.du === "mi", JSON.stringify(durum));
  kontrol("tercihler ve konum gecmis origin'ine kaydedildi", durum.depo.th === "winter" && durum.depo.sc === "light" && durum.depo.tu === "f" && durum.depo.du === "mi" && durum.depo.lang === "tr" && /40\.3123/.test(durum.depo.loc || ""), JSON.stringify(durum.depo));
  kontrol("geri bağlantı TEST'e", durum.back === TEST);
  // GH_GECMIS_BUILD verilirse birebir, verilmezse biçim denetlenir (her yayında elle düzenleme gerekmez).
  const beklenenBuild = process.env.GH_GECMIS_BUILD || null;
  kontrol(`yayımlanan build ${beklenenBuild || "(biçim)"}`, beklenenBuild ? durum.build === beklenenBuild : /^[0-9a-f]{7,12}(-kirli)?$/.test(durum.build || ""), durum.build);
  await sekme.gonder("Page.enable");
  const ekranSekme = async ad => {
    const r = await sekme.gonder("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(`${KANIT}/ekran/${ad}`, Buffer.from(r.data, "base64"));
  };
  await sekme.gonder("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await bekle(400);
  await ekranSekme("yayimlanmis-gecmis-aktarim-acilis-390.png");

  /* ------------------------------------------------------------------ */
  bolum("B. Bandırma 06.02.1986 — arama arayüzü + ham API karşılaştırması");
  await sekme.ev(`(()=>{const a=document.getElementById('temperatureUnitSelect');a.value='c';a.dispatchEvent(new Event('change'));const d=document.getElementById('distanceUnitSelect');d.value='km';d.dispatchEvent(new Event('change'));})()`);
  await sekme.ev(`(()=>{const i=document.getElementById('searchInput');i.value='Bandırma';i.dispatchEvent(new Event('input'));})()`);
  kontrol("geocoding (CSP altında) sonuç verdi", await sekme.bekleKosul("document.querySelectorAll('.result-option').length>0", 15000));
  const secim = await sekme.ev("document.querySelector('.result-option').textContent");
  kontrol("ilk sonuç Bandırma (Balıkesir)", /^Bandırma/.test(secim) && /Balıkesir/.test(secim), secim);
  await sekme.ev(`(()=>{const s=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};s('dayInput','06');s('monthInput','02');s('yearInput','1986');})()`);
  await sekme.ev("document.querySelector('.result-option').click()");
  const yuklendi = await sekme.bekleKosul("!document.getElementById('result').hidden && !!document.querySelector('.result-card') && __gecmis.snapshot().model && __gecmis.snapshot().model.dateIso==='1986-02-06'", 30000);
  kontrol("Bandırma 06.02.1986 yüklendi", yuklendi);
  const arsivIstegi = agYanitlari.filter(r => r.url.startsWith("https://archive-api.open-meteo.com/v1/archive") && /start_date=1986-02-05/.test(r.url)).pop();
  kontrol("Open-Meteo arşiv isteği 200 (tarayıcıdan, CSP altında)", arsivIstegi && arsivIstegi.status === 200, JSON.stringify(arsivIstegi));
  kontrol("Open-Meteo geocoding isteği 200", agYanitlari.some(r => r.url.startsWith("https://geocoding-api.open-meteo.com/") && r.status === 200));
  // Ham yanıt: tarayıcının yaptığı AYNI URL Node'dan bağımsız alınır; beklenen değerler uygulama kodu KULLANILMADAN hesaplanır.
  const ham = await (await fetch(arsivIstegi.url)).json();
  writeFileSync(`${KANIT}/ham/yayimlanmis-bandirma-1986-02-06.json`, JSON.stringify({ url: arsivIstegi.url, yanit: ham }));
  const ofset = (() => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Istanbul", timeZoneName: "longOffset" }); return f.formatToParts(new Date(Date.UTC(1986, 1, 6, 12))).find(p => p.type === "timeZoneName").value; })();
  kontrol("bağımsız tz: Europe/Istanbul 06.02.1986 = GMT+02:00", ofset === "GMT+02:00", ofset);
  const bas = ham.hourly.time.indexOf("1986-02-05T22:00");
  const dilim = key => ham.hourly[key].slice(bas, bas + 24);
  const t = dilim("temperature_2m"), p = dilim("precipitation"), g = dilim("wind_gusts_10m"), w = dilim("wind_speed_10m"), c = dilim("weather_code");
  const fmt = (v, d) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }).format(v);
  const beklenen = {
    min: `${fmt(Math.min(...t), 1)} °C`, max: `${fmt(Math.max(...t), 1)} °C`, ort: `${fmt(t.reduce((a, b) => a + b, 0) / 24, 1)} °C`,
    yagis: `${fmt(p.reduce((a, b) => a + b, 0), 1)} mm`, ruzgar: `${fmt(Math.max(...w), 0)} km/sa`, hamle: `hamle ${fmt(Math.max(...g), 0)} km/sa`,
    dogum: (() => { const i = ham.daily.time.indexOf("1986-02-06"); const [h, m] = ham.daily.sunrise[i].slice(11).split(":").map(Number); return `${String(h + 2).padStart(2, "0")}:${String(m).padStart(2, "0")}`; })(),
    batim: (() => { const i = ham.daily.time.indexOf("1986-02-06"); const [h, m] = ham.daily.sunset[i].slice(11).split(":").map(Number); return `${String(h + 2).padStart(2, "0")}:${String(m).padStart(2, "0")}`; })(),
    kodSayim: c.reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {}),
    yagisSaati: p.findIndex(v => v > 0)
  };
  const ekran = await sekme.ev(`(()=>{const m=Object.fromEntries([...document.querySelectorAll('.metric')].map(x=>[x.querySelector('.metric-label').textContent.trim(),{v:x.querySelector('.metric-value').textContent.trim(),s:(x.querySelector('.metric-sub')||{}).textContent||''}]));
    const saatler=[...document.querySelectorAll('.hour')].map(h=>({t:h.querySelector('.hour-time').firstChild.textContent,temp:h.querySelector('.hour-temp').firstChild.textContent,durum:h.querySelector('.hour-condition').textContent,detay:h.querySelector('.hour-details').textContent}));
    return {m,saatler,yer:document.querySelector('.result-place').textContent,tarih:document.querySelector('.result-date').textContent,durum:document.querySelector('.hero-condition').textContent,cumle:document.querySelector('.hero-sentence').textContent,not:(document.querySelector('.hero-note')||{}).textContent,tz:document.querySelector('.local-time-note').textContent}})()`);
  console.log("     ekran:", ekran.yer, "|", ekran.tarih, "|", ekran.durum, "|", ekran.cumle, "|", ekran.not);
  console.log("     beklenen (ham API'den bağımsız):", JSON.stringify(beklenen));
  kontrol("tarih: 6 Şubat 1986 Perşembe", ekran.tarih === "6 Şubat 1986 Perşembe", ekran.tarih);
  kontrol("saat dilimi notu: Europe/Istanbul, UTC+2", ekran.tz.includes("Europe/Istanbul, UTC+2)"), ekran.tz);
  kontrol(`min ${beklenen.min} / max ${beklenen.max} / ort ${beklenen.ort}`, ekran.m["En düşük"].v === beklenen.min && ekran.m["En yüksek"].v === beklenen.max && ekran.m["Ortalama"].v === beklenen.ort, JSON.stringify([ekran.m["En düşük"], ekran.m["En yüksek"], ekran.m["Ortalama"]]));
  kontrol(`yağış ${beklenen.yagis}`, ekran.m["Toplam yağış"].v === beklenen.yagis, JSON.stringify(ekran.m["Toplam yağış"]));
  kontrol(`rüzgâr ${beklenen.ruzgar}, ${beklenen.hamle}`, ekran.m["En güçlü rüzgâr"].v === beklenen.ruzgar && ekran.m["En güçlü rüzgâr"].s.startsWith(beklenen.hamle), JSON.stringify(ekran.m["En güçlü rüzgâr"]));
  kontrol(`gün doğumu ${beklenen.dogum} / batımı ${beklenen.batim} (UTC+2)`, ekran.m["Gün doğumu"].v === beklenen.dogum && ekran.m["Gün batımı"].v === beklenen.batim, JSON.stringify([ekran.m["Gün doğumu"], ekran.m["Gün batımı"]]));
  const enSik = Object.entries(beklenen.kodSayim).filter(([k]) => Number(k) < 51).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  kontrol(`temsilî kod = en sık yağışsız kod (${enSik} → Az Bulutlu)`, enSik === "1" && ekran.durum === "Az Bulutlu", JSON.stringify(beklenen.kodSayim));
  kontrol("24 saat satırı, 00:00…23:00", ekran.saatler.length === 24 && ekran.saatler[0].t === "00:00" && ekran.saatler[23].t === "23:00");
  const saatHatalari = ekran.saatler.map((h, i) => (h.temp === `${fmt(t[i], 1)} °C` ? null : `${h.t}:${h.temp}≠${fmt(t[i], 1)}`)).filter(Boolean);
  kontrol("24 saatin sıcaklığı ham yanıtla birebir", saatHatalari.length === 0, saatHatalari.join(" "));
  kontrol(`yağışlı saat ${ekran.saatler[beklenen.yagisSaati]?.t} → Hafif Çiseleme + 0,3 mm`, ekran.saatler[beklenen.yagisSaati].durum === "Hafif Çiseleme" && ekran.saatler[beklenen.yagisSaati].detay.includes("0,3 mm"), JSON.stringify(ekran.saatler[beklenen.yagisSaati]));
  await sekme.ev("document.querySelector('.hours details').open = true");
  for (const [w, h, ad] of [[375, 812, "375"], [1280, 900, "1280"]]) {
    await sekme.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    await bekle(500);
    await ekranSekme(`yayimlanmis-gecmis-bandirma-1986-02-06-${ad}.png`);
  }
  await sekme.ev("document.querySelector('.hours details').open = false");

  /* ------------------------------------------------------------------ */
  bolum("C. 01.01.1940 küresel örnekler (yayımlanmış site)");
  for (const [ad, hash, saat, eksikNot] of [
    ["Londra", "#v=1&lat=51.5085&lon=-0.1257&name=Londra&tz=Europe%2FLondon&src=manual&date=1940-01-01", 24, false],
    ["Tokyo", "#v=1&lat=35.6895&lon=139.6917&name=Tokyo&tz=Asia%2FTokyo&src=manual&date=1940-01-01", 15, true],
    ["Buenos Aires", "#v=1&lat=-34.6131&lon=-58.3772&name=Buenos%20Aires&tz=America%2FArgentina%2FBuenos_Aires&src=manual&date=1940-01-01", 24, false],
    ["McMurdo (tz'siz → API'den)", "#v=1&lat=-77.9631&lon=166.5086&name=McMurdo&src=manual&date=1940-01-01", 12, true]
  ]) {
    await sekme.ev(`location.hash = ${JSON.stringify(hash)}`);
    const ok = await sekme.bekleKosul("!document.getElementById('result').hidden && __gecmis.snapshot().model && __gecmis.snapshot().model.dateIso==='1940-01-01' && __gecmis.snapshot().location.name===" + JSON.stringify(decodeURIComponent(hash.match(/name=([^&]+)/)[1])), 30000);
    const s = await sekme.ev(`({n:document.querySelectorAll('.hour').length,not:document.querySelector('.notes').textContent,href:location.href})`);
    kontrol(`${ad}: ${saat} saat${eksikNot ? " + arşiv başlangıcı notu" : ""}, fragment temizlendi`, ok && s.n === saat && (!eksikNot || /arşiv|Arşiv|Archiv|archive/.test(s.not)) && s.href === GECMIS, JSON.stringify(s));
  }

  /* ------------------------------------------------------------------ */
  bolum("D. Smoke: dil, tema, birim, genişlik");
  await sekme.ev(`location.hash = "#v=1&lat=40.3522&lon=27.9767&name=Band%C4%B1rma%2C%20Bal%C4%B1kesir&tz=Europe%2FIstanbul&src=manual&date=1986-02-06"`);
  await sekme.bekleKosul("!document.getElementById('result').hidden && __gecmis.snapshot().model && __gecmis.snapshot().model.dateIso==='1986-02-06'", 30000);
  for (const [lang, tarih, cumle] of [["en", /^Thursday,? 6 February 1986$/, "It was a cold, mostly clear day."], ["de", /^Donnerstag, 6\. Februar 1986$/, "Es war ein kalter, überwiegend klarer Tag."], ["tr", /^6 Şubat 1986 Perşembe$/, "Soğuk ve çoğunlukla açık bir gündü."]]) {
    await sekme.ev(`(()=>{const s=document.getElementById('languageSelect');s.value=${JSON.stringify(lang)};s.dispatchEvent(new Event('change'));})()`);
    await bekle(200);
    const d = await sekme.ev(`({t:document.querySelector('.result-date').textContent,c:document.querySelector('.hero-sentence').textContent,x:(()=>{const k=document.body.cloneNode(true);for(const s of ['.result-place','.location-name','.brand-name','.footer-meta','#languageSelect','.attribution','.attribution-line']) k.querySelectorAll(s).forEach(e=>e.remove());return (k.innerText.match(/[^\\s]*[çğışÇĞİŞ][^\\s]*/g)||[]).slice(0,5)})()})`);
    kontrol(`${lang}: tarih + özet${lang !== "tr" ? " + TR harf sızıntısı yok" : ""}`, tarih.test(d.t) && d.c === cumle && (lang === "tr" || d.x.length === 0), JSON.stringify(d));
  }
  for (const [tu, du, max, ruz] of [["f", "mi", "43,9 °F", "7 mph"], ["c", "km", "6,6 °C", "12 km/sa"]]) {
    await sekme.ev(`(()=>{const a=document.getElementById('temperatureUnitSelect');a.value=${JSON.stringify(tu)};a.dispatchEvent(new Event('change'));const d=document.getElementById('distanceUnitSelect');d.value=${JSON.stringify(du)};d.dispatchEvent(new Event('change'));})()`);
    const v = await sekme.ev("Object.fromEntries([...document.querySelectorAll('.metric')].map(x=>[x.querySelector('.metric-label').textContent.trim(),x.querySelector('.metric-value').textContent.trim()]))");
    kontrol(`birim ${tu}/${du}: en yüksek ${max}, rüzgâr ${ruz}`, v["En yüksek"] === max && v["En güçlü rüzgâr"] === ruz, JSON.stringify([v["En yüksek"], v["En güçlü rüzgâr"]]));
  }
  const temalar = [];
  for (const scheme of ["light", "dark"]) for (const theme of ["autumn", "winter", "spring", "summer", "default", "auto"]) {
    await sekme.ev(`document.querySelector('[data-scheme-choice="${scheme}"]').click(); document.querySelector('[data-theme-choice="${theme}"]').click()`);
    temalar.push(await sekme.ev(`[document.documentElement.dataset.scheme, document.documentElement.dataset.themeMode, getComputedStyle(document.documentElement).getPropertyValue('--gh-theme-bg').trim()]`));
  }
  kontrol("12 tema/görünüm kombinasyonu uygulandı", temalar.every((x, i) => x[0] === (i < 6 ? "light" : "dark")) && new Set(temalar.slice(6, 11).map(x => x[2])).size === 5, JSON.stringify(temalar));
  await sekme.ev(`document.querySelector('[data-scheme-choice="dark"]').click(); document.querySelector('[data-theme-choice="auto"]').click()`);
  for (const [w, h] of [[375, 812], [1280, 900]]) {
    await sekme.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    await bekle(300);
    const o = await sekme.ev("({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth})");
    kontrol(`${w}px: yatay taşma yok`, o.sw <= o.cw, JSON.stringify(o));
  }
  const csp = await sekme.ev("(window.__csp||[]).length");
  kontrol("CSP ihlali 0 (sayfa içi dinleyici sonradan kuruldu; Network'te engellenen istek yok)", csp === 0 && !agYanitlari.some(r => r.status === 0));
  await sekme.ev(CSP_DINLE);
  kontrol("Geçmiş sekmesinde yakalanmamış JS hatası yok", sekme.hatalar.length === 0, JSON.stringify(sekme.hatalar.slice(0, 5)));
  const apiHatalari = agYanitlari.filter(r => /open-meteo\.com|nominatim/.test(r.url) && r.status >= 400);
  kontrol("API yanıtlarında 4xx/5xx yok", apiHatalari.length === 0, JSON.stringify(apiHatalari.slice(0, 3)));
} finally {
  try { sekme?.kapat(); } catch {}
  b.kapat();
}
console.log(`\nyayimlanmis-gecmis: ${gecen} gecti, ${kalan} kaldi`);
writeFileSync(`${KANIT}/yayimlanmis-gecmis-sonuc.json`, JSON.stringify({ zaman: new Date().toISOString(), gecen, kalan, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
