/* Geçmiş — iki UI hatasının regresyon kilidi (gerçek Chrome, GERÇEK fare/tuş/dokunma olayları).
 *  A) Tema menüsü sonuç/hero kartlarının ÜSTÜNDE (elementFromPoint ızgarası, masaüstü + 390 px)
 *  B) Takvim → elle → takvim → elle döngüsü ×3 (dolu kutu kilitlenmez, ilk odakta tümü seçili)
 *  C) Kısmi giriş: temizle → "1" → "5" = 15 (eski değer geri gelmez)
 * Çalıştır: node gecmis/tests/gecmis-ui-regresyon.e2e.mjs [yerel|https://gecmis.rosesunweather.com/] [kanit-dizini]
 * (Native takvim penceresi headless'ta açılamaz; seçim, input type=date'e değer + change olayıyla verilir —
 *  uygulamanın dinlediği yol budur.) */
import { writeFileSync } from "node:fs";
import { tarayiciBaslat, yerelSunucu } from "./lib/tarayici.mjs";

const hedefArg = process.argv[2] || "yerel";
const KANIT = process.argv[3] || null;
const bekle = ms => new Promise(r => setTimeout(r, ms));
let gecen = 0, kalan = 0;
const kayit = [];
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 400) });
};
const bolum = ad => console.log(`\n== ${ad}`);

let server = null;
let BASE = hedefArg;
if (hedefArg === "yerel") {
  server = await yerelSunucu();
  BASE = `http://127.0.0.1:${server.address().port}/`;
}
const b = await tarayiciBaslat();
try {
  await b.gonder("Emulation.setFocusEmulationEnabled", { enabled: true });
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  const BANDIRMA = "#v=1&lat=40.3522&lon=27.9767&name=Band%C4%B1rma%2C%20Bal%C4%B1kesir&tz=Europe%2FIstanbul&src=manual&lang=tr";
  const sonucTarihi = () => b.ev("(document.querySelector('.result-date')||{}).textContent||''");
  const sonucBekle = iso => b.bekleKosul(`!document.getElementById('result').hidden && __gecmis.snapshot().model && __gecmis.snapshot().model.dateIso===${JSON.stringify(iso)}`, 30000);
  const merkez = sel => b.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  let dokunma = false;
  const tikla = async sel => {
    // Geçmiş v1.1.0: telefonda Göster sonrası sayfa sonuca yumuşakça kayar. Kullanıcı gibi:
    // kaydırma bitene kadar beklenir (koordinat hareket halindeki sayfadan okunmasın), ekran
    // dışındaki öğe dokunmadan önce görünür alana (anında) getirilir.
    await b.ev(`new Promise(r=>{let y=scrollY,n=0;const t=()=>{if(scrollY===y){if(++n>=3)return r()}else{y=scrollY;n=0}setTimeout(t,50)};setTimeout(t,50)})`);
    await b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=e.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight)e.scrollIntoView({block:"center",behavior:"instant"})})()`);
    const k = await merkez(sel);
    if (dokunma) {
      await b.gonder("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: k.x, y: k.y }] });
      await b.gonder("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await b.gonder("Input.dispatchMouseEvent", { type, x: k.x, y: k.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    }
    await bekle(120);
  };
  const yaz = async metin => {
    for (const ch of metin) {
      await b.gonder("Input.dispatchKeyEvent", { type: "keyDown", key: ch, code: "Digit" + ch, text: ch, unmodifiedText: ch, windowsVirtualKeyCode: 48 + Number(ch) });
      await b.gonder("Input.dispatchKeyEvent", { type: "keyUp", key: ch, code: "Digit" + ch, windowsVirtualKeyCode: 48 + Number(ch) });
    }
    await bekle(80);
  };
  const tus = async (key, code, vk, ek = {}) => {
    await b.gonder("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, ...ek });
    await b.gonder("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers: ek.modifiers || 0 });
    await bekle(60);
  };
  const degerler = () => b.ev("[dayInput.value, monthInput.value, yearInput.value].join('/')");
  const odakDurumu = () => b.ev(`(()=>{const e=document.activeElement;return {id:e.id,ss:e.selectionStart,se:e.selectionEnd,len:(e.value||'').length,ro:e.readOnly,dis:e.disabled,pe:getComputedStyle(e).pointerEvents,im:e.inputMode}})()`);
  const takvim = async iso => {
    await b.ev(`(()=>{const n=document.getElementById('nativeDate');n.value=${JSON.stringify(iso)};n.dispatchEvent(new Event('change'));})()`);
  };
  const elleYaz = async (gun, ay, yil, etiket) => {
    await tikla("#dayInput");
    const o = await odakDurumu();
    kontrol(`${etiket}: gün kutusuna ${dokunma ? "dokunma" : "tıklama"} → tümü seçili, kilitsiz`, o.id === "dayInput" && o.ss === 0 && o.se === o.len && !o.ro && !o.dis && o.pe !== "none" && o.im === "numeric", JSON.stringify(o));
    await yaz(gun);
    const o2 = await odakDurumu();
    kontrol(`${etiket}: gün dolunca ay kutusuna geçti ve ay tümü seçili`, o2.id === "monthInput" && o2.ss === 0 && o2.se === o2.len, JSON.stringify(o2));
    await yaz(ay);
    const o3 = await odakDurumu();
    kontrol(`${etiket}: yıl kutusu tümü seçili`, o3.id === "yearInput" && o3.ss === 0 && o3.se === o3.len, JSON.stringify(o3));
    await yaz(yil);
    const v = await degerler();
    kontrol(`${etiket}: kutular ${gun}/${ay}/${yil}`, v === `${gun}/${ay}/${yil}`, v);
  };

  for (const [genislik, yukseklik, mobil] of [[1280, 900, false], [390, 844, true]]) {
    dokunma = mobil;
    await b.gonder("Emulation.setDeviceMetricsOverride", { width: genislik, height: yukseklik, deviceScaleFactor: 1, mobile: mobil });
    await b.gonder("Emulation.setTouchEmulationEnabled", { enabled: mobil, maxTouchPoints: mobil ? 5 : 1 });
    await b.git(BASE + "?t=" + Date.now() + BANDIRMA + "&date=1986-02-06");
    await b.bekleKosul("window.__gecmis && __gecmis.version", 15000);
    const yuklu = await sonucBekle("1986-02-06");
    const ad = mobil ? "mobil 390" : "masaüstü 1280";

    /* ---------------------------------------------------------------- A */
    bolum(`A. Tema menüsü katmanı — ${ad}`);
    kontrol(`${ad}: sonuç kartları görünür`, yuklu);
    await tikla("#themeButton");
    const a = await b.ev(`(()=>{const m=document.getElementById('themeMenu');if(m.hidden)return {acik:false};const mr=m.getBoundingClientRect();
      const kartlar=[...document.querySelectorAll('.hero-card,.result-card,.parts,.hours,.info-card')].map(k=>k.getBoundingClientRect());
      let nokta=0,ortusen=0,hata=[];
      // Yalnız menünün GÖRÜNEN şekli: yuvarlatılmış köşenin dışında kalan pikseller şeffaftır
      // (r=14, 4 px içerideki köşe noktası yay merkezine 14,14 px — şeklin dışı).
      const r=parseFloat(getComputedStyle(m).borderTopLeftRadius)||0;
      const sekilde=(x,y)=>{const dx=Math.min(x-mr.left,mr.right-x),dy=Math.min(y-mr.top,mr.bottom-y);return dx>=r||dy>=r||(r-dx)**2+(r-dy)**2<=(r-1)**2;};
      for(let x=mr.left+4;x<mr.right-2;x+=Math.max(8,(mr.width-8)/12))for(let y=mr.top+4;y<mr.bottom-2;y+=Math.max(8,(mr.height-8)/16)){
        if(y>innerHeight-1||!sekilde(x,y))continue;nokta++;const kartta=kartlar.some(k=>x>=k.left&&x<=k.right&&y>=k.top&&y<=k.bottom);if(kartta)ortusen++;
        const e=document.elementFromPoint(x,y);if(!e||!m.contains(e))hata.push([Math.round(x),Math.round(y),e&&(e.className||e.tagName)]);}
      return {acik:true,kutu:[mr.left,mr.top,mr.right,mr.bottom].map(Math.round),vw:innerWidth,nokta,ortusen,hata:hata.slice(0,5),hataSay:hata.length,
        tamGorunur:mr.left>=0&&mr.right<=innerWidth&&mr.top>=0}})()`);
    kontrol(`${ad}: menü gerçek tıklamayla açıldı ve görünür alanda kesilmiyor`, a.acik && a.tamGorunur, JSON.stringify(a));
    kontrol(`${ad}: kartlarla örtüşen ${a.ortusen} nokta dahil ${a.nokta} noktanın hepsinde en üstteki eleman menü`, a.acik && a.ortusen > 0 && a.hataSay === 0, JSON.stringify(a));
    if (KANIT) await b.gonder("Page.captureScreenshot", { format: "png" }).then(r => writeFileSync(`${KANIT}/sonra-tema-menusu-${genislik}.png`, Buffer.from(r.data, "base64")));
    await b.ev(`document.querySelector('[data-theme-choice="spring"]').click()`);
    kontrol(`${ad}: menüden seçim çalışıyor ve menü kapanıyor`, (await b.ev("[document.documentElement.dataset.theme, document.getElementById('themeMenu').hidden].join()")) === "spring,true");
    await b.ev(`document.getElementById('themeButton').click(); document.querySelector('[data-theme-choice="auto"]').click()`);

    /* ---------------------------------------------------------------- B */
    bolum(`B. Takvim ↔ elle döngüsü ×3 — ${ad}`);
    const dongu = [
      ["1990-03-15", "15/03/1990", ["16", "04", "1991"], "16 Nisan 1991", "1991-04-16"],
      ["2000-05-20", "20/05/2000", ["21", "06", "2001"], "21 Haziran 2001", "2001-06-21"],
      ["1955-11-30", "30/11/1955", ["01", "12", "1960"], "1 Aralık 1960", "1960-12-01"]
    ];
    for (const [i, [takvimIso, takvimKutular, [g, m, y], beklenenBaslik, beklenenIso]] of dongu.entries()) {
      await takvim(takvimIso);
      const tv = await degerler();
      const tYuk = await sonucBekle(takvimIso);
      kontrol(`tur ${i + 1}: takvim ${takvimIso} → kutular ${takvimKutular} ve sonuç yüklendi`, tv === takvimKutular && tYuk, tv);
      await elleYaz(g, m, y, `tur ${i + 1}`);
      await tikla("#showButton");
      const ok = await sonucBekle(beklenenIso);
      const t = await sonucTarihi();
      kontrol(`tur ${i + 1}: Göster → ${beklenenBaslik} (takvim eski değere döndürmedi)`, ok && t.startsWith(beklenenBaslik), t);
      kontrol(`tur ${i + 1}: takvim yardımcısı yeni değeri yansıtıyor`, (await b.ev(`(document.getElementById('calendarButton').click(), document.getElementById('nativeDate').value)`)) === beklenenIso);
    }
    const ustte = await b.ev(`['dayInput','monthInput','yearInput'].every(id=>{const r=document.getElementById(id).getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===document.getElementById(id)})`);
    kontrol(`${ad}: üç kutunun merkezinde başka katman yok (takvim input'u üstüne binmiyor)`, ustte);

    /* ---------------------------------------------------------------- C */
    bolum(`C. Kısmi giriş ve klavye — ${ad}`);
    // Seçim kaybolmuş dolu kutu (imleç sonda) → yazılan rakam değerin yerine geçer (yedek yol).
    await tikla("#dayInput");
    await b.ev("dayInput.setSelectionRange(2,2)");
    await yaz("7");
    kontrol("imleç sonda, kutu dolu: '7' yazılınca kilit yok → 7", (await b.ev("dayInput.value")) === "7", await b.ev("dayInput.value"));
    // Ctrl+A + Backspace → boş; "1" yazılınca eski değer geri gelmez; "5" → 15 ve ay kutusuna geçer.
    await tikla("#dayInput");
    await tus("a", "KeyA", 65, { modifiers: 2, commands: ["selectAll"] });
    await tus("Backspace", "Backspace", 8);
    kontrol("Ctrl+A + Backspace → gün boş", (await b.ev("dayInput.value")) === "");
    await yaz("1");
    await bekle(400);
    kontrol("'1' yazıldı, 400 ms sonra hâlâ '1' (normalize/geri yazma yok)", (await b.ev("[dayInput.value, document.activeElement.id].join()")) === "1,dayInput", await b.ev("[dayInput.value, document.activeElement.id].join()"));
    await yaz("5");
    kontrol("'5' → 15 ve ay kutusuna geçti", (await b.ev("[dayInput.value, document.activeElement.id].join()")) === "15,monthInput");
    await tus("Backspace", "Backspace", 8);
    kontrol("ay: tümü seçiliyken Backspace → boş", (await b.ev("monthInput.value")) === "");
    await yaz("1");
    kontrol("ay: '1' korunuyor", (await b.ev("monthInput.value")) === "1");
    await yaz("2");
    kontrol("ay: '2' → 12 ve yıl kutusuna geçti", (await b.ev("[monthInput.value, document.activeElement.id].join()")) === "12,yearInput");
    await tus("Delete", "Delete", 46);
    kontrol("yıl: tümü seçiliyken Delete → boş", (await b.ev("yearInput.value")) === "");
    await yaz("19");
    await bekle(300);
    kontrol("yıl: kısmi '19' korunuyor", (await b.ev("yearInput.value")) === "19");
    await yaz("88");
    kontrol("yıl: 1988", (await b.ev("yearInput.value")) === "1988");
    // Aynı odakta ikinci tıklama yeniden seçmez (imleç taşınabilir).
    await tikla("#yearInput");
    const ikinci = await odakDurumu();
    kontrol("aynı odakta ikinci tıklama tümünü yeniden SEÇMEZ", ikinci.id === "yearInput" && ikinci.ss === ikinci.se, JSON.stringify(ikinci));
    // Tab ile gelince de tümü seçili.
    await tikla("#monthInput");
    await tus("Tab", "Tab", 9);
    const tab = await odakDurumu();
    kontrol("Tab ile yıl kutusuna gelince tümü seçili", tab.id === "yearInput" && tab.ss === 0 && tab.se === tab.len, JSON.stringify(tab));
    await tikla("#showButton");
    kontrol("Göster → 15 Aralık 1988", await sonucBekle("1988-12-15") && (await sonucTarihi()).startsWith("15 Aralık 1988"), await sonucTarihi());
    kontrol(`${ad}: JS hatası yok`, b.hatalar.filter(h => !/favicon/.test(h)).length === 0, JSON.stringify(b.hatalar.slice(0, 4)));
  }
} finally {
  b.kapat();
  if (server) server.close();
}
console.log(`\ngecmis-ui-regresyon (${hedefArg}): ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/ui-regresyon-${hedefArg === "yerel" ? "yerel" : "yayin"}-sonuc.json`, JSON.stringify({ zaman: new Date().toISOString(), hedef: hedefArg, gecen, kalan, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
