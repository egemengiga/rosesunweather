/* Geçmiş — "Saat saat" kartlarının geometrik çakışma kilidi (gerçek Chrome).
 * Samsung Galaxy A55 sınıfı (≈384 CSS px) gerçek ekranda "Hissedilen" ile sağdaki
 * "Hamle" satırı üst üste biniyordu. Her genişlikte 24 kartın tüm parçalarının
 * dikdörtgenleri çıkarılır ve çiftler arasında kesişim aranır.
 * Çalıştır: node gecmis/tests/gecmis-mobil-saatlik.e2e.mjs [yerel|https://…] [kanit-dizini] */
import { writeFileSync } from "node:fs";
import { tarayiciBaslat, yerelSunucu } from "./lib/tarayici.mjs";

const hedefArg = process.argv[2] || "yerel";
const KANIT = process.argv[3] || null;
const GENISLIKLER = [320, 360, 375, 384, 390, 412, 430, 480, 768, 1280];
const EKRAN = new Set([384, 390, 412]);
let gecen = 0, kalan = 0;
const kayit = [];
const kontrol = (ad, kosul, ayrinti = "") => {
  if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); }
  kayit.push({ ad, sonuc: Boolean(kosul), ayrinti: kosul ? "" : String(ayrinti).slice(0, 600) });
};

let server = null;
let BASE = hedefArg;
if (hedefArg === "yerel") { server = await yerelSunucu(); BASE = `http://127.0.0.1:${server.address().port}/`; }
const b = await tarayiciBaslat();
const olcum = {};
try {
  await b.gonder("Emulation.setUserAgentOverride", { userAgent: await b.ev("navigator.userAgent"), acceptLanguage: "tr-TR,tr" });
  for (const w of GENISLIKLER) {
    await b.gonder("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 700 });
    await b.git(BASE + "?t=" + Date.now() + "#v=1&lat=40.3522&lon=27.9767&name=Band%C4%B1rma%2C%20Bal%C4%B1kesir&tz=Europe%2FIstanbul&src=manual&lang=tr&date=1986-02-06");
    const yuklu = await b.bekleKosul("!document.getElementById('result').hidden && document.querySelectorAll('.hour').length===24", 30000);
    await b.ev("document.querySelector('.hours details').open = true");
    await new Promise(r => setTimeout(r, 300));
    const r = await b.ev(`(()=>{
      const kut=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
      const kes=(a,b)=>a.w>0&&b.w>0&&a.h>0&&b.h>0&&Math.min(a.r,b.r)-Math.max(a.l,b.l)>0.5&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>0.5;
      const ad=['yagis','nem','ruzgar','hamle','bulut','basinc'];
      const sonuc=[];let tasma=[];
      const kartlar=[...document.querySelectorAll('.hour')];
      kartlar.forEach((kart,i)=>{
        const k=kut(kart);
        const saat=kut(kart.querySelector('.hour-time'));
        const ikon=kut(kart.querySelector('.hour-icon'));
        const sicakEl=kart.querySelector('.hour-temp');
        // Sıcaklığın kendi metni (ilk text node) ve "Hissedilen" küçük satırı ayrı ölçülür.
        const rng=document.createRange();rng.setStart(sicakEl.firstChild,0);rng.setEnd(sicakEl.firstChild,sicakEl.firstChild.length);
        const rr=rng.getBoundingClientRect();const sicak={l:rr.left,t:rr.top,r:rr.right,b:rr.bottom,w:rr.width,h:rr.height};
        const his=sicakEl.querySelector('small')?kut(sicakEl.querySelector('small')):null;
        const detay=kut(kart.querySelector('.hour-details'));
        const metrikler=[...kart.querySelectorAll('.hour-details > span')].map(kut);
        const durumEl=kart.querySelector('.hour-condition');const durum=getComputedStyle(durumEl).display==='none'?null:kut(durumEl);
        const ciftler=[['saat','ikon',saat,ikon],['saat','sicaklik',saat,sicak],['ikon','sicaklik',ikon,sicak]];
        if(his){ciftler.push(['saat','hissedilen',saat,his],['ikon','hissedilen',ikon,his]);}
        metrikler.forEach((m,j)=>{
          ciftler.push(['sicaklik',ad[j],sicak,m]);if(his)ciftler.push(['hissedilen',ad[j],his,m]);
          ciftler.push(['saat',ad[j],saat,m],['ikon',ad[j],ikon,m]);
          for(let n=j+1;n<metrikler.length;n++)ciftler.push([ad[j],ad[n],m,metrikler[n]]);
          if(durum)ciftler.push(['durum',ad[j],durum,m]);
          if(m.l<k.l-0.5||m.r>k.r+0.5)tasma.push(i+':'+ad[j]);
        });
        if(durum){ciftler.push(['durum','sicaklik',durum,sicak]);if(his)ciftler.push(['durum','hissedilen',durum,his]);}
        for(const [a,bb,ra,rb] of ciftler) if(kes(ra,rb)) sonuc.push(kart.querySelector('.hour-time').firstChild.textContent+' '+a+'↔'+bb);
        for(const [ad2,x] of [['saat',saat],['ikon',ikon],['sicaklik',sicak]].concat(his?[['hissedilen',his]]:[])) if(x.l<k.l-0.5||x.r>k.r+0.5) tasma.push(i+':'+ad2);
      });
      const st=getComputedStyle(kartlar[0]);const sd=getComputedStyle(kartlar[0].querySelector('.hour-details'));
      return {cakisma:sonuc,cakismaSay:sonuc.length,tasma,sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,
        kartGenislik:Math.round(kartlar[0].getBoundingClientRect().width),kolonlar:st.gridTemplateColumns,detayDisplay:sd.display,detayKolon:sd.gridTemplateColumns,detayJustify:sd.justifyContent,
        ornek:(()=>{const k=kartlar[0];const s=k.querySelector('.hour-temp small');const h=k.querySelectorAll('.hour-details > span')[3];return {hissedilen:s&&s.getBoundingClientRect().toJSON(),hamle:h.getBoundingClientRect().toJSON()}})()}
    })()`);
    olcum[w] = r;
    console.log(`     ${w}px: kart ${r.kartGenislik}px, kolonlar [${r.kolonlar}], detay ${r.detayDisplay}/${r.detayJustify}${r.detayKolon !== "none" ? " [" + r.detayKolon + "]" : ""}`);
    kontrol(`${w}px: 24 kart yüklendi`, yuklu);
    kontrol(`${w}px: 24 kartta hiçbir parça çakışmıyor`, r.cakismaSay === 0, `${r.cakismaSay} çakışma: ${r.cakisma.slice(0, 6).join(" | ")}`);
    kontrol(`${w}px: hiçbir parça kartın dışına taşmıyor`, r.tasma.length === 0, r.tasma.slice(0, 6).join(" "));
    kontrol(`${w}px: yatay sayfa taşması yok`, r.sw <= r.cw, `${r.sw} > ${r.cw}`);
    if (KANIT && EKRAN.has(w)) {
      const k = await b.ev("(()=>{const l=document.querySelector('.hour-list').getBoundingClientRect();return {x:0,y:l.top+scrollY-60,w:innerWidth,h:Math.min(760,l.height+60)}})()");
      const shot = await b.gonder("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: k.x, y: k.y, width: k.w, height: k.h, scale: 2 } });
      writeFileSync(`${KANIT}/saatlik-${hedefArg === "yerel" ? "yerel" : "yayin"}-${w}.png`, Buffer.from(shot.data, "base64"));
    }
  }
} finally {
  b.kapat();
  if (server) server.close();
}
console.log(`\ngecmis-mobil-saatlik (${hedefArg}): ${gecen} gecti, ${kalan} kaldi`);
if (KANIT) writeFileSync(`${KANIT}/saatlik-${hedefArg === "yerel" ? "yerel" : "yayin"}-olcum.json`, JSON.stringify({ zaman: new Date().toISOString(), hedef: hedefArg, gecen, kalan, olcum, kayit }, null, 1));
process.exit(kalan ? 1 : 0);
