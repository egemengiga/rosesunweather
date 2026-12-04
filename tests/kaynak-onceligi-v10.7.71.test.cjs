/*
 * KAYNAK ÖNCELİĞİ KAPISI — v10.7.71
 *
 * Dortmund/Doğruyol saha vakasının kök nedeni ölçüldü (31.08.2026):
 * RainViewer karar motorundan çıkarıldığında **Avrupa ve Türkiye'de A seviyesi
 * (radar/yer) kanıt tamamen kayboldu**. Router o noktalarda yalnız
 * `h40b -> h63` (ikisi de B seviyesi) döndürüyordu; yani sorun "A seviyesi
 * yanlış eleniyor" DEĞİL, "A seviyesi hiç yok" idi.
 *
 * Bu kapı iki şeyi kilitler:
 *   1) Router kanıt seviyesine göre sıralar ve A seviyesi hüküm verdiğinde
 *      daha düşük seviyeye HİÇ SORULMAZ (invariant 1 ve 2'nin router karşılığı).
 *   2) DWD RADOLAN Almanya'da A seviyesi kaynak olarak devrededir.
 *
 * NOT — `kanitHiyerarsisiCoz()` şu anda karar akışına BAĞLI DEĞİLDİR; router
 * önceliği zaten seviye sırasıyla sağlıyor ve her seviyede tüm kaynakları
 * sorgulamak gereksiz ağ yükü üretirdi. Fonksiyon aynı seviyedeki çelişkiyi
 * raporlayabilen bir yardımcıdır ve testi doğrudan onu çağırır. Bu ayrım
 * bilinçlidir; "test yeşil ama üründe kullanılmıyor" durumunun sessizce
 * kalmaması için burada yazılıdır.
 */
const R = require("../reality-precip.js");

let gecen = 0;
const bulgular = [];
function kontrol(ad, kosul, ayrinti) {
  if (kosul) { gecen++; return; }
  bulgular.push(`${ad}${ayrinti ? " -> " + ayrinti : ""}`);
}

const isim = f => f === R._okuMrms ? "mrms" : f === R._okuEccc ? "eccc"
  : f === R._okuDwd ? "dwd" : f === R._okuAmedas ? "amedas"
  : f === R._okuH40b ? "h40b" : f === R._okuH63 ? "h63" : "?";
const sira = (la, lo) => R._sira(la, lo).map(isim);
const seviye = k => R.SAGLAYICILAR[k] ? R.SAGLAYICILAR[k].seviye : null;

/* --- 1) A seviyesi kaynak kapsaması --- */
{
  const a = Object.entries(R.SAGLAYICILAR).filter(([, v]) => v.seviye === "A").map(([k]) => k);
  kontrol("A seviyesi kaynak sayısı >= 4 (eccc, mrms, dwd, amedas)", a.length >= 4, a.join(","));
  kontrol("DWD tanımlı ve A seviyesi radar",
    R.SAGLAYICILAR.dwd && R.SAGLAYICILAR.dwd.seviye === "A" && R.SAGLAYICILAR.dwd.tur === "radar",
    JSON.stringify(R.SAGLAYICILAR.dwd && R.SAGLAYICILAR.dwd.seviye));
}

/* --- 2) Router seviye önceliği --- */
{
  const vakalar = [
    { ad: "Dortmund", la: 51.5136, lo: 7.4653, ilk: "dwd" },
    { ad: "Berlin", la: 52.52, lo: 13.405, ilk: "dwd" },
    { ad: "Chicago", la: 41.88, lo: -87.63, ilkSeviye: "A" },
    { ad: "Tokyo", la: 35.6762, lo: 139.6503, ilk: "amedas" }
  ];
  for (const v of vakalar) {
    const s = sira(v.la, v.lo);
    kontrol(`${v.ad}: en az bir kaynak var`, s.length >= 1, s.join(","));
    if (v.ilk) kontrol(`${v.ad}: ilk kaynak ${v.ilk}`, s[0] === v.ilk, s.join(" -> "));
    if (v.ilkSeviye) kontrol(`${v.ad}: ilk kaynak ${v.ilkSeviye} seviyesi`, seviye(s[0]) === v.ilkSeviye, s.join(" -> "));
    // Sıra monoton olmalı: A'lar B'lerden önce
    const sv = s.map(seviye);
    const ilkB = sv.indexOf("B");
    const sonA = sv.lastIndexOf("A");
    kontrol(`${v.ad}: tüm A seviyeleri B'lerden ÖNCE`, ilkB === -1 || sonA === -1 || sonA < ilkB, sv.join(","));
  }
}

/* --- 3) Almanya artık B seviyesine mahkûm DEĞİL (kök neden kapandı) --- */
{
  const d = sira(51.5136, 7.4653);
  kontrol("Dortmund'da A seviyesi kaynak MEVCUT",
    d.some(k => seviye(k) === "A"), d.join(" -> "));
  // Türkiye hâlâ yalnız B — bu bilinen ve raporlanan sınırdır, sessizce
  // "çözüldü" sayılmasın diye açıkça kilitleniyor.
  const t = sira(41.1828, 41.8183);
  kontrol("Artvin (TR) hâlâ yalnız B seviyesi — BİLİNEN SINIR",
    t.length > 0 && t.every(k => seviye(k) === "B"), t.join(" -> "));
}

/* --- 4) Hiyerarşi çözücü DWD'yi doğru sınıflandırıyor --- */
{
  const ham = (kaynak, durum) => ({
    kaynak, durum, mmSaat: durum === "WET" ? 4 : 0,
    kalite: kaynak === "h40b" ? 50 : null, yasDakika: 3, kapsam: "in_coverage",
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: durum === "WET",
      islakNoktaSayisi: durum === "WET" ? 7 : 0, cevreIslakOrani: durum === "WET" ? 0.78 : 0 }
  });
  const dwdWet = R.adaptor(ham("dwd", "WET"));
  const h40bDry = R.adaptor(ham("h40b", "DRY"));
  kontrol("DWD adaptörde A seviyesi", dwdWet.evidenceLevel === "A", dwdWet.evidenceLevel);
  kontrol("DWD sourceType radar", dwdWet.sourceType === "radar", dwdWet.sourceType);

  if (typeof R.kanitHiyerarsisiCoz === "function") {
    const c = R.kanitHiyerarsisiCoz([h40bDry, dwdWet]);
    kontrol("DWD WET, H40B DRY tarafından veto EDİLEMEZ",
      c.wet === true && c.evidenceLevel === "A", JSON.stringify(c && { wet: c.wet, lvl: c.evidenceLevel }));
  }

  // Ağırlık: A seviyesi uydudan yüksek olmalı
  const kd = R.deneyselKatki(dwdWet, 0);
  const kh = R.deneyselKatki(R.adaptor(ham("h40b", "WET")), 0);
  kontrol("DWD ağırlığı H40B'den YÜKSEK", kd.weight > kh.weight, `dwd=${kd.weight} h40b=${kh.weight}`);
}

/* --- 4b) DWD YALNIZ ALMANYA'DIR — "Avrupa çözüldü" iddiası yasak --- *
 * 31.08.2026 stabilizasyon turunda CHANGELOG başlığı "Avrupa'daki A-seviye
 * boşluğu kapandı" diyordu; fazla geniş bir iddiaydı. DWD ulusal Alman radar
 * kompozitidir. Bu kapı kapsamanın sessizce Avrupa'ya genişletilmesini önler.
 */
{
  const almanyaIci = [["Dortmund", 51.5136, 7.4653], ["Berlin", 52.52, 13.405], ["Münih", 48.1351, 11.582]];
  for (const [ad, la, lo] of almanyaIci) {
    kontrol(`DWD kapsıyor: ${ad}`, R._onFiltreGecer("dwd", la, lo), `${la},${lo}`);
  }
  // DWD ile ÇÖZÜLMÜŞ SAYILAMAYACAK yerler — kapsama dışında kalmalı.
  const disarida = [["Paris", 48.8566, 2.3522], ["Varşova", 52.2297, 21.0122],
                    ["Roma", 41.9028, 12.4964], ["İstanbul", 41.0082, 28.9784],
                    ["Artvin", 41.1828, 41.8183]];
  for (const [ad, la, lo] of disarida) {
    kontrol(`DWD kapsamıyor (Almanya dışı): ${ad}`, !R._onFiltreGecer("dwd", la, lo), `${la},${lo}`);
  }
}

/* --- 5) DWD birim sözleşmesi (mm/5dk -> mm/sa) --- */
{
  const kaynak = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "reality-precip.js"), "utf8");
  kontrol("DWD 5dk->saat çevrimi tanımlı", /DWD_5DK_TO_SAAT\s*=\s*12/.test(kaynak));
  kontrol("DWD RADOLAN-RY katmanı kullanılıyor (RW saatlik birikimdir)",
    /RADOLAN-RY/.test(kaynak) && !/QUERY_LAYERS[^\n]*RADOLAN-RW/.test(kaynak));
}

if (bulgular.length) {
  console.error(`\nKAYNAK ÖNCELİĞİ KAPISI: ${gecen} geçen / ${bulgular.length} BULGU\n`);
  bulgular.forEach(b => console.error("  ✗ " + b));
  process.exit(1);
}
console.log(`v10.7.71 kaynak önceliği kapısı: PASS (${gecen} kontrol, 0 bulgu)`);
