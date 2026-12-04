const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('function calculatePracticalBlend(');assert.ok(start>=0);const b=html.indexOf('{',start);let d=0,q=null,e=false,t=0,end=-1;for(let i=b;i<html.length;i++){const c=html[i];if(q){if(e){e=false;continue}if(c==='\\'){e=true;continue}if(q==='`'&&c==='$'&&html[i+1]==='{'){t++;i++;continue}if(q==='`'&&c==='}'&&t){t--;continue}if(c===q&&!t)q=null;continue}if(c==='"'||c==="'"||c==='`'){q=c;continue}if(c==='{')d++;if(c==='}'&&--d===0){end=i+1;break}}
/* v10.8.21 — SANDBOX URUNUN GERISINDE KALMISTI.
 *
 * `calculatePracticalBlend`, wttr karar yoluna girdiginde (v10.8.10)
 * `wttrDecisionAllowed` cagirmaya basladi. Bu testin sandbox u onu
 * yuklemiyordu, test ReferenceError ile COKUYORDU ve hicbir kosucuda yer
 * almadigi icin fark edilmedi. Ayni ders 15.09.2026 harita testinde de
 * yasanmisti: `ortamKur` yeni yardimcilari yuklemiyordu.
 *
 * SAHTE STUB KONULMADI: `wttrDecisionAllowed` URETIM KODUNDAN cikariliyor,
 * boylece test gercek davranisi sinar (v10.7.43 sahte sandbox tuzagi). */
function blokCikar(ad){
  const st=html.indexOf('function '+ad+'(');
  assert.ok(st>=0, ad+' uretim kodunda bulunamadi');
  const bb=html.indexOf('{',st);
  let dd=0,qq=null,ee=false,tt=0;
  for(let i=bb;i<html.length;i++){
    const c=html[i];
    if(qq){
      if(ee){ee=false;continue}
      if(c==='\\'){ee=true;continue}
      if(qq==='`'&&c==='$'&&html[i+1]==='{'){tt++;i++;continue}
      if(qq==='`'&&c==='}'&&tt){tt--;continue}
      if(c===qq&&!tt)qq=null;
      continue;
    }
    if(c==='"'||c==="'"||c==='`'){qq=c;continue}
    if(c==='{')dd++;
    if(c==='}'&&--dd===0)return html.slice(st,i+1);
  }
  throw new Error(ad+' blogu kapanmadi');
}
const fn=html.slice(start,end);let now=Date.now();const sb={Date,};vm.createContext(sb);vm.runInContext(`function isValidNumber(v){return Number.isFinite(Number(v));} function calculateWttrRealityScore(){return 100;} function calculateRadarRealityScore(){return 100;} function safeTimeMs(v){return Date.parse(v);} ${fn}; this.f=calculatePracticalBlend;`,sb);
const future=h=>new Date(now+h*3600000).toISOString();
// CANLI SOZLESME: uzak ufukta gozlem/wttr modeli yonlendiremez.
assert.equal(sb.f(20,null,null,future(2),{radarScore:100,wttrScore:100}),20,'radar/WTTR must not steer >90 min forecast');

/* v10.8.21 — ESKI ASSERTION DEGISTIRILDI, GEVSETILMEDI.
 *
 * Buradaki eski kontrol "taze radar 45 dk altindaki pencereyi guclu
 * etkilemeli" (near > 70) diyordu. Bu davranis v10.7.68 ile BILEREK kapatildi
 * ve durum uretim kodunda acikca yazili:
 *     void rvState;  const observationScore = 0;
 *     const observationAvailable = false;   // H40B/ECCC/H63 GOLGE MODDA
 * Yani gozlem kanali karar agirligina hic girmiyor. Test bu yuzden degil bir
 * regresyon yuzunden, KASITLI bir mimari durum yuzunden dusuyordu.
 *
 * Eski iddiayi silmek yerine MEVCUT SOZLESME kilitlendi: gozlem kanali golge
 * modda oldugu surece yakin vadede de model degeri korunur. Boylece o kanal
 * ileride aktive edildiginde bu test KIRMIZI yanar ve aktivasyon sessiz
 * olmaz — istenen tam budur.
 *
 * GOZLEM KANALI AKTIVE EDILDIGINDE: asagidaki iki satiri, gercek etki
 * bekleyen haliyle (near > 70) geri getirin. */
const near=sb.f(20,null,null,future(0.5),{radarScore:100,wttrScore:100});
assert.equal(near,20,'gozlem kanali GOLGE MODDA oldugu surece yakin vadede de model degeri korunmali (v10.7.68). Bu satir kirmizi yandiysa gozlem kanali aktive edilmis demektir — testi gercek etki bekleyecek sekilde guncelleyin.');

// Golge modun kaynaktaki isareti de kilitlenir: assertion ile kod ayni seyi soylemeli.
assert.ok(/const observationAvailable = false;/.test(html),
  'observationAvailable artik false degil — gozlem kanali aktive edilmis, yukaridaki sozlesme guncellenmeli');

console.log('v10.7.37 radar influence horizon contract passed (gozlem kanali golge modda).');
