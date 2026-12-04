/* RoseSun Weather · Geçmiş — uçtan uca tarayıcı testi (headless Chrome + gerçek Open-Meteo).
 *
 * Hata senaryoları (429, 5xx, bozuk JSON, zaman aşımı, null alan, yarış) CDP
 * Fetch ile YALNIZ arşiv isteklerine uygulanır; geri kalan her şey gerçektir.
 * Çalıştır: node gecmis/tests/gecmis-e2e.test.mjs [kanit-dizini]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { tarayiciBaslat, yerelSunucu } from "./lib/tarayici.mjs";

const KANIT = process.argv[2] || null;
const fixture = name => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8");
const bekle = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0, kalan = 0;
const kayit = [];
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 400) });
};
const bolum = ad => console.log(`\n== ${ad}`);

const server = await yerelSunucu();
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const BASE = `${ORIGIN}/`;
const b = await tarayiciBaslat();

const istekler = [];
let archiveIstekleri = [];
let fetchHandler = null;

try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  // Headless Chrome navigator.language=en-US; Türkçe kullanıcı varsayılır (dil algılama da sınanır).
  await b.gonder("Emulation.setLocaleOverride", { locale: "tr-TR" });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  await b.gonder("Network.enable");
  b.on("Network.requestWillBeSent", p => istekler.push(p.request.url));
  await b.gonder("Fetch.enable", { patterns: [{ urlPattern: "*archive-api.open-meteo.com*" }] });
  b.on("Fetch.requestPaused", async p => {
    archiveIstekleri.push(p.request.url);
    if (fetchHandler) {
      try { await fetchHandler(p); } catch (e) { console.log("handler hata", e.message); }
    } else {
      await b.gonder("Fetch.continueRequest", { requestId: p.requestId }).catch(() => {});
    }
  });
  // CSP ihlalleri ve geolocation çağrıları sayılır (sayfa yüklenmeden ÖNCE kurulur).
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", e => window.__csp.push(e.violatedDirective + " " + e.blockedURI));
    window.__geoCalls = 0;
    // Headless panodan okuma boş döner; uygulamanın yazdığı metin casusla yakalanır.
    window.__clip = null;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        const w = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = t => { window.__clip = t; return w(t); };
      }
    } catch (e) {}
    try {
      if (navigator.geolocation && !window.__noGeo) {
        const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
        navigator.geolocation.getCurrentPosition = (...a) => { window.__geoCalls++; return orig(...a); };
      }
    } catch (e) {}
  ` });

  const fulfill = (id, status, body, extra = []) => b.gonder("Fetch.fulfillRequest", {
    requestId: id,
    responseCode: status,
    responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }, ...extra],
    body: Buffer.from(body).toString("base64")
  });
  const devam = id => b.gonder("Fetch.continueRequest", { requestId: id });

  async function temizAc(hash = "", { width = 390, height = 844 } = {}) {
    await b.gonder("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await b.gorunum(width, height);
    await b.git(BASE + "?t=" + Date.now() + hash);
    await b.bekleKosul("window.__gecmis && window.__gecmis.version", 15000);
  }
  const sonucHazir = (ms = 30000) => b.bekleKosul("!document.getElementById('result').hidden && !!document.querySelector('.result-card')", ms);
  const hataGorunur = (ms = 30000) => b.bekleKosul("!!document.querySelector('.status-box.is-error')", ms);
  const metin = sel => b.ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||""`);
  const govdeMetni = () => b.ev("document.body.innerText");
  const yanlisMetinYok = async () => {
    const t = await govdeMetni();
    return !/\bNaN\b|\bundefined\b|\bnull\b|\[object /.test(t);
  };
  const tarihGir = (d, m, y) => b.ev(`(()=>{const s=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};s('dayInput',${JSON.stringify(d)});s('monthInput',${JSON.stringify(m)});s('yearInput',${JSON.stringify(y)});return true})()`);
  const goster = () => b.ev("document.getElementById('showButton').click(), true");
  const bandirmaHash = (extra = "") => `#v=1&lat=40.3522&lon=27.9767&name=Band%C4%B1rma%2C%20Bal%C4%B1kesir&tz=Europe%2FIstanbul&src=manual${extra}`;

  /* ------------------------------------------------------------------ */
  bolum("1. Ana uygulamadan gelen fragment (TEST) + altın vaka");
  archiveIstekleri = [];
  await temizAc(bandirmaHash("&lang=tr&theme=auto&scheme=dark&tu=c&du=km&from=test&date=1986-02-06"));
  kontrol("sonuç yüklendi", await sonucHazir());
  kontrol("fragment adres çubuğundan silindi", !(await b.ev("location.href")).includes("#"));
  kontrol("geri bağlantı TEST'e gider", (await b.ev("document.getElementById('backLink').href")) === "https://test.rosesunweather.com/");
  kontrol("konum bu origin'e kaydedildi", JSON.parse(await b.ev("localStorage.getItem('gecmis_last_location')") || "{}").name === "Bandırma, Balıkesir");
  kontrol("başlık ve tarih", (await metin(".result-place")) === "Bandırma, Balıkesir" && (await metin(".result-date")) === "6 Şubat 1986 Perşembe");
  kontrol("özet cümlesi", (await metin(".hero-sentence")) === "Soğuk ve çoğunlukla açık bir gündü.", await metin(".hero-sentence"));
  kontrol("yağış notu", (await metin(".hero-note")) === "Akşam saatlerinde kısa süreli hafif yağış vardı (0,3 mm).", await metin(".hero-note"));
  const kartlar = await b.ev("Object.fromEntries([...document.querySelectorAll('.metric')].map(m=>[m.querySelector('.metric-label').textContent.trim(), m.querySelector('.metric-value').textContent.trim()]))");
  kontrol("kartlar: en düşük/yüksek ham JSON ile", kartlar["En düşük"] === "1,2 °C" && kartlar["En yüksek"] === "6,6 °C", JSON.stringify(kartlar));
  kontrol("kartlar: gün doğumu/batımı 1986 yerel saatiyle (UTC+2)", kartlar["Gün doğumu"] === "07:12" && kartlar["Gün batımı"] === "17:32", JSON.stringify(kartlar));
  kontrol("12 kart", Object.keys(kartlar).length === 12, Object.keys(kartlar).join(","));
  kontrol("4 gün dilimi", (await b.ev("document.querySelectorAll('.part').length")) === 4);
  kontrol("24 saat satırı", (await b.ev("document.querySelectorAll('.hour').length")) === 24);
  kontrol("NaN/undefined/null metni yok", await yanlisMetinYok());
  const istekUrl = archiveIstekleri.find(u => u.includes("/v1/archive")) || "";
  const iu = new URL(istekUrl);
  kontrol("istek: yalnız seçilen günün UTC penceresi", iu.searchParams.get("start_date") === "1986-02-05" && iu.searchParams.get("end_date") === "1986-02-07", istekUrl);
  kontrol("istek: timezone=GMT, best_match, 14 saatlik değişken", iu.searchParams.get("timezone") === "GMT" && iu.searchParams.get("models") === "best_match" && iu.searchParams.get("hourly").split(",").length === 14, istekUrl);
  kontrol("tek arşiv isteği (tz zaten biliniyordu)", archiveIstekleri.length === 1, archiveIstekleri.join("\n"));
  kontrol("GPS sayfa açılışında istenmedi", (await b.ev("window.__geoCalls")) === 0);
  if (KANIT) {
    for (const [w, h] of [[320, 900], [390, 900], [768, 1024], [1280, 900]]) {
      await b.gorunum(w, h);
      await bekle(300);
      await b.ekranGoruntusu(`${KANIT}/gecmis-bandirma-${w}.png`);
    }
    await b.gorunum(390, 844);
  }

  /* ------------------------------------------------------------------ */
  bolum("2. Görünüm genişlikleri — yatay taşma");
  for (const [w, h, ad] of [[320, 640, "mobil 320"], [375, 812, "mobil 375"], [390, 844, "mobil 390"], [768, 1024, "tablet"], [1280, 900, "masaüstü"]]) {
    await b.gorunum(w, h);
    await bekle(250);
    await b.ev("document.querySelector('.hours details').open = true");
    await bekle(150);
    const o = await b.ev(`(()=>{const de=document.documentElement;const tasan=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>de.clientWidth+1||r.left<-1)}).slice(0,5).map(e=>e.className||e.tagName);return {sw:de.scrollWidth,cw:de.clientWidth,tasan}})()`);
    kontrol(`${ad}: scrollWidth ≤ clientWidth, taşan eleman yok`, o.sw <= o.cw && o.tasan.length === 0, JSON.stringify(o));
  }
  await b.ev("document.querySelector('.hours details').open = false");
  await b.gorunum(390, 844);

  /* ------------------------------------------------------------------ */
  bolum("3. Tema × görünüm");
  for (const scheme of ["dark", "light", "system"]) {
    for (const theme of ["auto", "autumn", "winter", "spring", "summer", "default"]) {
      await b.ev(`document.getElementById('themeButton').click()`);
      await b.ev(`document.querySelector('[data-scheme-choice="${scheme}"]').click()`);
      await b.ev(`document.querySelector('[data-theme-choice="${theme}"]').click()`);
      const s = await b.ev(`(()=>{const r=document.documentElement;return {theme:r.dataset.theme,mode:r.dataset.themeMode,scheme:r.dataset.scheme,smode:r.dataset.schemeMode,bg:getComputedStyle(document.body).backgroundColor,txt:getComputedStyle(document.body).color,acc:getComputedStyle(r).getPropertyValue('--gh-theme-accent').trim(),saved:[localStorage.getItem('gh_theme_preference'),localStorage.getItem('gh_color_scheme')],menu:document.getElementById('themeMenu').hidden}})()`);
      const beklenenTema = theme === "auto" ? s.theme : theme; // auto: mevsim (Ekim, kuzey → autumn)
      kontrol(`${scheme}/${theme}: uygulandı ve kaydedildi`, s.mode === theme && s.theme === beklenenTema && s.smode === scheme && s.saved[0] === theme && s.saved[1] === scheme && s.acc && s.menu, JSON.stringify(s));
    }
  }
  kontrol("auto (Ekim, kuzey yarımküre) = sonbahar", await b.ev(`(document.querySelector('[data-theme-choice="auto"]').click(), document.documentElement.dataset.theme)`) === "autumn");
  for (const media of ["light", "dark"]) {
    await b.gonder("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: media }] });
    await bekle(200);
    kontrol(`sistem görünümü → ${media}`, (await b.ev("document.documentElement.dataset.scheme")) === media);
  }
  await b.gonder("Emulation.setEmulatedMedia", { features: [] });
  await b.ev(`document.querySelector('[data-scheme-choice="dark"]').click()`);
  // Gövde rengi 0,3 sn geçişlidir; kesin değer tema değişkeninden okunur.
  const renkler = await b.ev(`(()=>{const out={};for(const t of ['autumn','winter','spring','summer','default']){document.querySelector('[data-theme-choice="'+t+'"]').click();out[t]=getComputedStyle(document.documentElement).getPropertyValue('--gh-theme-bg').trim()}return out})()`);
  kontrol("5 mevsim/klasik zemin rengi birbirinden farklı", new Set(Object.values(renkler)).size === 5, JSON.stringify(renkler));
  if (KANIT) {
    for (const [scheme, theme] of [["light", "autumn"], ["dark", "winter"], ["dark", "spring"], ["dark", "summer"], ["dark", "default"]]) {
      await b.ev(`document.querySelector('[data-scheme-choice="${scheme}"]').click(); document.querySelector('[data-theme-choice="${theme}"]').click()`);
      await bekle(300);
      await b.ekranGoruntusu(`${KANIT}/gecmis-tema-${scheme}-${theme}.png`);
    }
  }
  await b.ev(`document.querySelector('[data-scheme-choice="dark"]').click(); document.querySelector('[data-theme-choice="auto"]').click()`);

  /* ------------------------------------------------------------------ */
  bolum("4. Dil ve birim");
  const dilKontrol = async (lang, beklenenTarih) => {
    await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value=${JSON.stringify(lang)};s.dispatchEvent(new Event('change'));})()`);
    await bekle(200);
    const t = await b.ev(`(()=>{const c=document.body.cloneNode(true);for(const sel of ['.result-place','.location-name','.brand-name','.footer-meta','#languageSelect','.attribution','.attribution-line']) c.querySelectorAll(sel).forEach(e=>e.remove());return c.innerText})()`);
    const sizinti = (t.match(/[^\s]*[çğışÇĞİŞ][^\s]*/g) || []).slice(0, 8);
    kontrol(`${lang}: Türkçe harf sızıntısı yok`, sizinti.length === 0, sizinti.join(" "));
    kontrol(`${lang}: tarih yerelleştirildi`, beklenenTarih.test(await metin(".result-date")), await metin(".result-date"));
    kontrol(`${lang}: html lang`, (await b.ev("document.documentElement.lang")) === lang);
    kontrol(`${lang}: yeniden istek atılmadı`, archiveIstekleri.length === 1, archiveIstekleri.length);
  };
  await dilKontrol("en", /^Thursday,? 6 February 1986$/);
  kontrol("en: özet", (await metin(".hero-sentence")) === "It was a cold, mostly clear day.", await metin(".hero-sentence"));
  await dilKontrol("de", /^Donnerstag, 6\. Februar 1986$/);
  kontrol("de: özet", (await metin(".hero-sentence")) === "Es war ein kalter, überwiegend klarer Tag.", await metin(".hero-sentence"));
  await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value='tr';s.dispatchEvent(new Event('change'));})()`);
  const birim = async (tu, du) => {
    await b.ev(`(()=>{const a=document.getElementById('temperatureUnitSelect');a.value=${JSON.stringify(tu)};a.dispatchEvent(new Event('change'));const d=document.getElementById('distanceUnitSelect');d.value=${JSON.stringify(du)};d.dispatchEvent(new Event('change'));})()`);
    await bekle(150);
    return b.ev("Object.fromEntries([...document.querySelectorAll('.metric')].map(m=>[m.querySelector('.metric-label').textContent.trim(), m.querySelector('.metric-value').textContent.trim()]))");
  };
  let k = await birim("f", "mi");
  kontrol("°F: 6,6 °C → 43,9 °F (tek dönüşüm)", k["En yüksek"] === "43,9 °F", k["En yüksek"]);
  kontrol("mph: 11,6 km/sa → 7 mph", k["En güçlü rüzgâr"] === "7 mph", k["En güçlü rüzgâr"]);
  kontrol("yağış/basınç dönüştürülmez (ana uygulama kuralı)", k["Toplam yağış"] === "0,3 mm" && /hPa$/.test(k["Basınç"]), JSON.stringify(k));
  k = await birim("f", "mi");
  kontrol("aynı birim ikinci kez seçilince çift dönüşüm yok", k["En yüksek"] === "43,9 °F", k["En yüksek"]);
  k = await birim("c", "km");
  kontrol("geri °C/km: değerler aynen döner", k["En yüksek"] === "6,6 °C" && k["En güçlü rüzgâr"] === "12 km/sa", JSON.stringify(k));
  kontrol("birimler kaydedildi", (await b.ev("[localStorage.getItem('gercek_hava_temperature_unit'),localStorage.getItem('gercek_hava_distance_unit')].join()")) === "c,km");

  /* ------------------------------------------------------------------ */
  bolum("5. Tarih doğrulaması (API'ye gitmeden)");
  const hataMetni = () => b.ev("(()=>{const e=document.getElementById('dateError');return e.hidden?'':e.textContent})()");
  const tarihVakasi = async (d, m, y, beklenen, ad) => {
    const once = archiveIstekleri.length;
    await tarihGir(d, m, y);
    await goster();
    await bekle(250);
    const t = await hataMetni();
    kontrol(`${ad}: "${beklenen}"`, t.startsWith(beklenen) && archiveIstekleri.length === once, `${t} | istek ${archiveIstekleri.length - once}`);
  };
  await tarihVakasi("31", "02", "1986", "Şubat en fazla 28 gün çeker.", "31 Şubat 1986");
  await tarihVakasi("30", "02", "1988", "Şubat en fazla 29 gün çeker.", "30 Şubat 1988 (artık yıl)");
  await tarihVakasi("29", "02", "1941", "1941 artık yıl değil", "29 Şubat 1941");
  await tarihVakasi("31", "04", "1990", "Nisan en fazla 30 gün çeker.", "31 Nisan");
  await tarihVakasi("31", "12", "1939", "Geçmiş hava arşivi 1 Ocak 1940", "1939");
  const yarin = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10).split("-");
  await tarihVakasi(yarin[2], yarin[1], yarin[0], "Bu tarih henüz gelmedi.", "gelecek tarih");
  const bugun = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date()).split("-");
  await tarihVakasi(bugun[2], bugun[1], bugun[0], "Bugün henüz bitmedi", "bugün");
  kontrol("bugün mesajında RoseSun bağlantısı", (await b.ev("(document.querySelector('#dateError a')||{}).href||''")) === "https://test.rosesunweather.com/");
  await tarihVakasi("", "02", "1986", "Gün, ay ve yılı eksiksiz girin.", "eksik");
  await tarihVakasi("06", "13", "1986", "Ay 1 ile 12 arasında olmalı.", "13. ay");
  kontrol("rakam dışı karakter girilemez", await b.ev("(()=>{const e=document.getElementById('dayInput');e.value='1a';e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));return e.value})()") === "1");
  kontrol("hatalı alan aria-invalid", (await b.ev("document.getElementById('monthInput').getAttribute('aria-invalid')")) === "true");
  // Geçerli sınırlar API'ye gider:
  for (const [d, m, y, ad] of [["29", "02", "1940", "29.02.1940"], ["01", "01", "1940", "01.01.1940"]]) {
    await tarihGir(d, m, y);
    await goster();
    kontrol(`${ad} kabul edildi ve yüklendi`, await sonucHazir() && !(await hataMetni()), await hataMetni());
  }
  const dun = new Date(Date.now() - 86400000 * 1.5).toISOString().slice(0, 10).split("-");
  await tarihGir(dun[2], dun[1], dun[0]);
  await goster();
  kontrol("dün (yakın tarih) yüklendi + ön veri notu", await sonucHazir() && /ön veridir/.test(await govdeMetni()));
  kontrol("takvim max = dün (konum saat dilimine göre)", (await b.ev("document.getElementById('nativeDate').max")) === new Date(Date.now() - 86400000 + 3 * 3600000).toISOString().slice(0, 10));
  // Takvim seçici: değer verip change olayı → kutular dolar ve yüklenir.
  await b.ev(`(()=>{const n=document.getElementById('nativeDate');n.value='1986-02-06';n.dispatchEvent(new Event('change'));})()`);
  kontrol("takvimden seçim kutuları doldurur ve yükler", await sonucHazir() && (await b.ev("[dayInput.value,monthInput.value,yearInput.value].join('.')")) === "06.02.1986");

  /* ------------------------------------------------------------------ */
  bolum("6. API hata senaryoları (CDP Fetch)");
  let hataGunu = 6;
  const hataVakasi = async (ad, handler, beklenen, ms = 30000) => {
    fetchHandler = handler;
    hataGunu++;
    await tarihGir(String(hataGunu).padStart(2, "0"), "03", "1986");
    await goster();
    const ok = await hataGorunur(ms);
    const t = await metin(".status-box.is-error");
    kontrol(`${ad}: "${beklenen}"`, ok && t.includes(beklenen), t);
    kontrol(`${ad}: eski sonuç gösterilmiyor`, await b.ev("document.getElementById('result').hidden"));
  };
  let sayac = 0;
  await hataVakasi("429", async p => { sayac++; await fulfill(p.requestId, 429, "{}"); }, "istek sınırına ulaşıldı (HTTP 429)");
  kontrol("429 yeniden denenmedi", sayac === 1, sayac);
  sayac = 0;
  await hataVakasi("500 ×2", async p => { sayac++; await fulfill(p.requestId, sayac === 1 ? 500 : 503, ""); }, "geçici bir sorun var (HTTP 503)");
  kontrol("5xx tek kez yeniden denendi", sayac === 2, sayac);
  sayac = 0;
  fetchHandler = null;
  await b.ev("document.querySelector('.status-box.is-error button').click()");
  kontrol("Tekrar dene → gerçek veriyle yüklendi", await sonucHazir() && (await metin(".result-date")) === "8 Mart 1986 Cumartesi", await metin(".result-date"));
  await hataVakasi("bozuk JSON", async p => fulfill(p.requestId, 200, "<html>bakım</html>"), "beklenmeyen bir yanıt");
  await hataVakasi("şekilsiz JSON", async p => fulfill(p.requestId, 200, JSON.stringify({ hourly: { time: "x" } })), "beklenmeyen bir yanıt");
  await hataVakasi("400 aralık", async p => fulfill(p.requestId, 400, JSON.stringify({ error: true, reason: "Parameter 'start_date' is out of allowed range from 1940-01-01 to 1950-01-01" })), "aralığı dışında");
  await hataVakasi("ağ hatası", async p => b.gonder("Fetch.failRequest", { requestId: p.requestId, errorReason: "InternetDisconnected" }), "Bağlantı kurulamadı");
  const t0 = Date.now();
  await hataVakasi("zaman aşımı (15 sn)", async () => { /* yanıt verme */ }, "zamanında yanıt vermedi", 25000);
  kontrol("zaman aşımı ~15 sn", Date.now() - t0 >= 14000 && Date.now() - t0 < 24000, Date.now() - t0);
  // Null / kısmi veri: hamle ve hava kodu tamamen null, sıcaklıkların yarısı null.
  await temizAc(bandirmaHash("&lang=tr"));
  fetchHandler = async p => {
    const j = JSON.parse(fixture("bandirma-1986-02-06"));
    j.hourly.wind_gusts_10m = j.hourly.wind_gusts_10m.map(() => null);
    j.hourly.weather_code = j.hourly.weather_code.map(() => null);
    j.hourly.temperature_2m = j.hourly.temperature_2m.map((v, i) => (i % 2 ? null : v));
    delete j.hourly.pressure_msl;
    await fulfill(p.requestId, 200, JSON.stringify(j));
  };
  await tarihGir("06", "02", "1986");
  await goster();
  kontrol("null alanlar: gün yine gösterildi", await sonucHazir());
  const kartlarNull = await b.ev("Object.fromEntries([...document.querySelectorAll('.metric')].map(m=>[m.querySelector('.metric-label').textContent.trim(), m.querySelector('.metric-sub')?.textContent||m.querySelector('.metric-value').textContent]))");
  kontrol("null alanlar: basınç kartı yok, hamle yazılmıyor", !("Basınç" in kartlarNull) && !/hamle/.test(kartlarNull["En güçlü rüzgâr"] || ""), JSON.stringify(kartlarNull));
  kontrol("null alanlar: hava kodu yok → 'Veri yok'", (await metin(".hero-condition")) === "Veri yok");
  kontrol("null alanlar: NaN/undefined/null metni yok", await yanlisMetinYok());
  kontrol("null alanlar: saat satırında '—'", (await b.ev("(document.querySelector('.hour-list').textContent.match(/—/g)||[]).length")) > 0);
  fetchHandler = null;

  /* ------------------------------------------------------------------ */
  bolum("7. İstek yarışları");
  // Hızlı art arda üç tarih: ilk iki istek bekletilip EN SON serbest bırakılır.
  const bekletilen = [];
  fetchHandler = async p => {
    const d = new URL(p.request.url).searchParams.get("start_date");
    if (d === "1990-05-31" || d === "1995-07-14") bekletilen.push(p.requestId);
    else await devam(p.requestId);
  };
  for (const [d, m, y] of [["01", "06", "1990"], ["15", "07", "1995"], ["10", "01", "2000"]]) {
    await tarihGir(d, m, y);
    await goster();
    await bekle(120);
  }
  kontrol("son tarih yüklendi", await sonucHazir() && (await metin(".result-date")) === "10 Ocak 2000 Pazartesi", await metin(".result-date"));
  for (const id of bekletilen.splice(0)) await devam(id).catch(() => {});
  await bekle(2500);
  kontrol("geç gelen eski yanıtlar sonucu ezmedi", (await metin(".result-date")) === "10 Ocak 2000 Pazartesi", await metin(".result-date"));
  kontrol("snapshot tarihi son istek", (await b.ev("__gecmis.snapshot().model.dateIso")) === "2000-01-10");
  // İstek sürerken konum değişimi: Bandırma isteği bekletilir, Tokyo seçilir.
  fetchHandler = async p => {
    const lat = new URL(p.request.url).searchParams.get("latitude");
    if (lat === "40.3522") bekletilen.push(p.requestId);
    else await devam(p.requestId);
  };
  await tarihGir("06", "02", "1986");
  await goster();
  await bekle(300);
  await b.ev(`location.hash = "#v=1&lat=35.6895&lon=139.6917&name=Tokyo%2C%20Japonya&tz=Asia%2FTokyo&src=manual"`);
  kontrol("yeni konum (Tokyo) yüklendi", await sonucHazir() && (await metin(".result-place")) === "Tokyo, Japonya", await metin(".result-place"));
  for (const id of bekletilen.splice(0)) await devam(id).catch(() => {});
  await bekle(2500);
  kontrol("eski konumun geç yanıtı yeni sonucu ezmedi", (await metin(".result-place")) === "Tokyo, Japonya" && (await b.ev("__gecmis.snapshot().location.lat")) === 35.6895);
  kontrol("hashchange sonrası fragment yine silindi", !(await b.ev("location.href")).includes("#"));
  await b.ev(`location.hash = "#v=1&from=prod"`);
  kontrol("hashchange: geri bağlantı yeni from değerine güncellendi", await b.bekleKosul("document.getElementById('backLink').href === 'https://rosesunweather.com/'", 5000));
  fetchHandler = null;

  /* ------------------------------------------------------------------ */
  bolum("8. DST, 1940 sınırı, kutup — arayüzde");
  await temizAc("#v=1&lat=40.7143&lon=-74.006&name=New%20York&tz=America%2FNew_York&src=manual&date=2024-03-10");
  kontrol("New York 10.03.2024: 23 saat satırı", await sonucHazir() && (await b.ev("document.querySelectorAll('.hour').length")) === 23);
  kontrol("DST notu (UTC−5 → UTC−4, 23 saat)", /UTC−5 → UTC−4\); gün 23 saat/.test(await govdeMetni()));
  await temizAc("#v=1&lat=40.7143&lon=-74.006&name=New%20York&tz=America%2FNew_York&src=manual&date=2024-11-03");
  kontrol("New York 03.11.2024: 25 saat, iki 01:00 ofsetli", await sonucHazir() && (await b.ev("document.querySelectorAll('.hour').length")) === 25 && (await b.ev("[...document.querySelectorAll('.hour-time small')].map(s=>s.textContent).join(',')")) === "UTC−4,UTC−5");
  await temizAc("#v=1&lat=35.6895&lon=139.6917&name=Tokyo&tz=Asia%2FTokyo&src=manual&date=1940-01-01");
  kontrol("Tokyo 01.01.1940: 15 saat + arşiv başlangıcı notu", await sonucHazir() && (await b.ev("document.querySelectorAll('.hour').length")) === 15 && /ilk 9 saati yok/.test(await govdeMetni()));
  kontrol("Tokyo 01.01.1940: Gece dilimi 'Veri yok'", /Veri yok/.test(await b.ev("document.querySelector('.part').textContent")));
  await temizAc("#v=1&lat=-77.846&lon=166.676&name=McMurdo&tz=Antarctica%2FMcMurdo&src=manual&date=2020-01-10");
  kontrol("McMurdo Ocak: kutup gündüzü kartı", await sonucHazir() && /Kutup gündüzü/.test(await govdeMetni()));

  /* ------------------------------------------------------------------ */
  bolum("9. Konum arama ve cihaz konumu");
  await temizAc();
  kontrol("konumsuz açılış: yönlendirici metin", /Henüz konum seçilmedi/.test(await metin("#locationName")));
  await tarihGir("06", "02", "1986");
  await goster();
  kontrol("konumsuz gönderim: 'Önce bir konum seçin'", /Önce bir konum seçin/.test(await hataMetni()));
  await b.ev(`(()=>{const i=document.getElementById('searchInput');i.value='Bandırma';i.dispatchEvent(new Event('input'));})()`);
  kontrol("yazarken Open-Meteo sonuçları", await b.bekleKosul("document.querySelectorAll('.result-option').length>0", 10000));
  const ilk = await b.ev("(()=>{const o=document.querySelector('.result-option');return o.querySelector('.result-name').textContent+' | '+(o.querySelector('.result-detail')||{}).textContent})()");
  kontrol("ilk sonuç Bandırma — Balıkesir (ilçe adı tekrarı yok)", /^Bandırma \| Balıkesir, Türkiye$/.test(ilk), ilk);
  await b.ev("document.querySelector('.result-option').click()");
  kontrol("seçim → tarih geçerli olduğu için otomatik yüklendi", await sonucHazir() && (await metin(".result-place")) === "Bandırma, Balıkesir");
  kontrol("arama yer adı yalnız textContent (liste kapandı)", await b.ev("document.getElementById('searchResults').hidden"));
  // DE arayüzde Tokyo (ana uygulama v10.7.47: DE'de Sri Lanka'ya gidiyordu).
  await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value='de';s.dispatchEvent(new Event('change'));const i=document.getElementById('searchInput');i.value='Tokyo';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);
  await b.bekleKosul("document.querySelectorAll('.result-option').length>0", 10000);
  await b.ev("document.querySelector('.result-option').click()");
  await sonucHazir();
  const tk = await b.ev("__gecmis.snapshot().location");
  kontrol("DE: Tokyo doğru koordinata gider", Math.abs(tk.lat - 35.69) < 0.3 && Math.abs(tk.lon - 139.69) < 0.3, JSON.stringify(tk));
  kontrol("DE: başlık Almanca ad + ülke 'Tokio, Japan'", (await metin(".result-place")) === "Tokio, Japan", await metin(".result-place"));
  await b.ev(`(()=>{const s=document.getElementById('languageSelect');s.value='tr';s.dispatchEvent(new Event('change'));})()`);
  // GPS izin verildi: kesin koordinat ağa ÇIKMAZ.
  istekler.length = 0;
  await b.gonder("Browser.grantPermissions", { origin: ORIGIN, permissions: ["geolocation"] });
  await b.gonder("Emulation.setGeolocationOverride", { latitude: 40.3517, longitude: 27.9743, accuracy: 10 });
  await b.ev("document.getElementById('gpsButton').click()");
  kontrol("GPS izinli: konum alındı ve yüklendi", await b.bekleKosul("__gecmis.snapshot().location && __gecmis.snapshot().location.source==='device'", 20000) && await sonucHazir());
  const gloc = await b.ev("__gecmis.snapshot().location");
  kontrol("GPS: koordinat 2 ondalığa yuvarlandı", gloc.lat === 40.35 && gloc.lon === 27.97, JSON.stringify(gloc));
  kontrol("GPS: kesin koordinat hiçbir isteğe girmedi", !istekler.some(u => /40\.3517|27\.9743/.test(u)), istekler.filter(u => /40\.35|27\.97/.test(u)).join("\n"));
  kontrol("GPS: saat dilimi tek küçük istekle bulundu", gloc.tz === "Europe/Istanbul" && istekler.some(u => /timezone=auto/.test(u)));
  // GPS reddedildi.
  await b.gonder("Browser.setPermission", { origin: ORIGIN, permission: { name: "geolocation" }, setting: "denied" });
  await b.ev("document.getElementById('gpsButton').click()");
  kontrol("GPS reddedildi: açıklayıcı mesaj", await b.bekleKosul("/Konum izni verilmedi/.test(document.getElementById('searchStatus').textContent)", 10000), await metin("#searchStatus"));
  await b.gonder("Browser.resetPermissions", {});
  // Geolocation API yok.
  await b.gonder("Page.addScriptToEvaluateOnNewDocument", { source: "window.__noGeo = true; try { Object.defineProperty(Navigator.prototype, 'geolocation', { get: () => undefined, configurable: true }); } catch (e) {}" }).then(async r => {
    await temizAc();
    await b.ev("document.getElementById('gpsButton').click()");
    kontrol("Geolocation API yok: açıklayıcı mesaj", /desteklemiyor/.test(await metin("#searchStatus")), await metin("#searchStatus"));
    await b.gonder("Page.removeScriptToEvaluateOnNewDocument", { identifier: r.identifier });
  });

  /* ------------------------------------------------------------------ */
  bolum("10. Kötü niyetli / bozuk fragment");
  await temizAc("#v=1&lat=40.3522&lon=27.9767&name=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E%E2%80%AEtxt&tz=..%2F..&from=evil&lang=xx&date=1986-02-06");
  await sonucHazir();
  kontrol("HTML yer adı metin olarak basıldı, eleman oluşmadı", (await b.ev("document.querySelectorAll('img[src=\"x\"]').length")) === 0 && (await metin(".result-place")) === "<img src=x onerror=alert(1)>txt", await metin(".result-place"));
  kontrol("bidi karakteri temizlendi", !(await metin(".result-place")).includes("‮"));
  // Canlı (data-env=prod): geçersiz/eksik from → canlı ana uygulama; CANLI kullanıcı TEST'e gitmez.
  kontrol("geçersiz from → ortamın ana uygulaması (canlı: rosesunweather.com)", (await b.ev("document.getElementById('backLink').href")) === "https://rosesunweather.com/");
  kontrol("geçersiz tz atıldı, gerçek tz API'den bulundu", (await b.ev("__gecmis.snapshot().location.tz")) === "Europe/Istanbul");
  await temizAc("#v=1&lat=999&lon=27&name=Hile");
  kontrol("aralık dışı koordinat: konum uygulanmadı", (await b.ev("__gecmis.snapshot().location")) === null);
  kontrol("fragment yine silindi", !(await b.ev("location.href")).includes("#"));

  /* ------------------------------------------------------------------ */
  bolum("11. Paylaşım ve depolama");
  await temizAc(bandirmaHash("&date=1986-02-06"));
  await sonucHazir();
  await b.gonder("Browser.grantPermissions", { origin: ORIGIN, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await b.ev("document.querySelector('.share-button').click()");
  await bekle(500);
  const pano = (await b.ev("window.__clip")) || "";
  const ph = new URLSearchParams(pano.slice(pano.indexOf("#") + 1));
  kontrol("paylaşım bağlantısı: konum + tarih, tercih yok", pano.startsWith(BASE + "#v=1&") && ph.get("date") === "1986-02-06" && ph.get("lat") === "40.3522" && !ph.has("theme") && !ph.has("lang"), pano);
  kontrol("paylaşım bildirimi", /kopyalandı/.test(await metin("#toast")));
  // Paylaşılan bağlantı başka bir ziyaretçide (temiz depo) aynı günü açar.
  await temizAc(pano.slice(pano.indexOf("#")));
  kontrol("paylaşılan bağlantı temiz profilde aynı günü açar", await sonucHazir() && (await metin(".result-date")) === "6 Şubat 1986 Perşembe" && (await metin(".result-place")) === "Bandırma, Balıkesir");
  // Kayıtlı konum + tarih ile yeniden açılış (fragment yok) otomatik yükler.
  await b.git(BASE + "?yeniden=" + Date.now());
  kontrol("yeniden açılışta kayıtlı konum ve tarih yüklendi", await sonucHazir() && (await metin(".result-place")) === "Bandırma, Balıkesir");

  kontrol("CSP ihlali yok", (await b.ev("window.__csp.length")) === 0, JSON.stringify(await b.ev("window.__csp")));
  const hatalar = b.hatalar.filter(h => !/status of 4\d\d|status of 5\d\d|ERR_INTERNET_DISCONNECTED|net::ERR_FAILED/.test(h));
  kontrol("yakalanmamış JS hatası yok (simüle HTTP hataları hariç)", hatalar.length === 0, JSON.stringify(hatalar.slice(0, 6)));
} finally {
  b.kapat();
  server.close();
}
console.log(`\ngecmis-e2e: ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/gecmis-e2e-sonuc.json`, JSON.stringify({ zaman: new Date().toISOString(), gecen, kalan, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
