/*
 * tests/yildirim-ve-sis-v10.8.23.test.cjs
 *
 * v10.8.23 — Uydu yıldırım gözlemi (reality-lightning.js) ve sis/görüş
 * katmanı (reality-fog.js) sözleşmeleri + index.html bağlama kapıları.
 *
 * NEGATİF KONTROLLER EN AZ POZİTİFLER KADAR ÖNEMLİDİR (CLAUDE.md §5.7):
 *   · Kapsam dışı koordinat "yıldırım yok" DEMEZ, "bilmiyorum" der.
 *   · En soluk renk kovası tek başına yıldırım iddiası SAYILMAZ (Ankara vakası).
 *   · Saydam olmayan siyah piksel YANLIŞ MAKSİMUM üretmez (alfa/kırmızı kapısı).
 *   · 25 km'deki bir hücre hero yer gerçeğine YÜKSELTİLMEZ (Amasra kuralı).
 *   · Yağış varken düşük görüş SİS diye sunulmaz.
 *   · Görüş birimi TAHMİN EDİLMEZ (150 metre yoğun sis, 150 km değil).
 *   · CAPE hiçbir koşulda gözlem bayrağı taşımaz.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const KOK = process.env.GH_KOK || path.resolve(__dirname, "..");
const L = require(path.join(KOK, "reality-lightning.js"));
const F = require(path.join(KOK, "reality-fog.js"));
const HTML = fs.readFileSync(process.env.GH_INDEX_HTML_PATH || path.join(KOK, "index.html"), "utf8");
const SW = fs.readFileSync(path.join(KOK, "service-worker.js"), "utf8");
const DEPLOY = fs.readFileSync(path.join(KOK, "deploy_all.sh"), "utf8");

let n = 0;
const bulgular = [];
function ok(kosul, mesaj) {
  n++;
  if (!kosul) bulgular.push(mesaj);
}

/* Sentetik RGBA kare üreticisi. `boyaci(x, y)` -> [r, g, b, a] ya da null. */
function kareKur(kenar, boyaci) {
  const data = new Uint8Array(kenar * kenar * 4);
  for (let y = 0; y < kenar; y++) {
    for (let x = 0; x < kenar; x++) {
      const px = boyaci(x, y);
      if (!px) continue;
      const i = (y * kenar + x) * 4;
      data[i] = px[0]; data[i + 1] = px[1]; data[i + 2] = px[2]; data[i + 3] = px[3];
    }
  }
  return { width: kenar, height: kenar, data };
}

/* Ölçülen gerçek palet renkleri (18.09.2026, stil mtg_li_afa). */
const SOLUK_SARI = [254, 249, 189, 255];   // en dusuk kova, yogunluk 6
const ORTA_SARI = [255, 236, 158, 255];    // yogunluk 19
const TURUNCU = [254, 200, 98, 255];       // yogunluk 55
const KOYU_KIRMIZI = [177, 1, 38, 255];    // yogunluk 254

const KENAR = 41;
const MERKEZ = (KENAR - 1) / 2;
const KM_PIKSEL = (2 * L.PENCERE_KM) / KENAR;

function uzaklikPikseli(km) {
  return Math.round(km / KM_PIKSEL);
}

// ═══ 1) PİKSEL ÖZETİ VE HALKALAR ═══════════════════════════════════════
{
  // 1a) Tamamen bos kare -> hicbir isaret
  const bos = L.pikselleriOzetle(kareKur(KENAR, () => null), L.PENCERE_KM);
  ok(bos.gecerli === true, "bos kare cozulebilmeli");
  ok(bos.isaretliPiksel === 0, "bos karede isaretli piksel olmamali");
  ok(bos.enYakinKm === null, "bos karede en yakin mesafe null olmali");

  // 1b) Merkezde dolu disk -> TEPEMDE
  const merkezDisk = kareKur(KENAR, (x, y) =>
    Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL <= 8 ? KOYU_KIRMIZI : null);
  const oMerkez = L.pikselleriOzetle(merkezDisk, L.PENCERE_KM);
  ok(oMerkez.yerindePiksel >= L.ASGARI_PIKSEL.yerinde, "merkez diski yerinde halkasini doldurmali");
  ok(oMerkez.enYuksekYogunluk === 254, "koyu kirmizi yogunlugu 254 okunmali");

  // 1c) 18 km'lik halka -> yerinde DEGIL, duyulur
  const halka18 = kareKur(KENAR, (x, y) => {
    const d = Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL;
    return d >= 15 && d <= 20 ? TURUNCU : null;
  });
  const oHalka = L.pikselleriOzetle(halka18, L.PENCERE_KM);
  ok(oHalka.yerindePiksel === 0, "15-20 km halkasi yerinde halkasina sizmamali");
  ok(oHalka.duyulurPiksel >= L.ASGARI_PIKSEL.duyulur, "15-20 km halkasi duyulur halkasini doldurmali");
}

// ═══ 2) KAPI: EN SOLUK KOVA TEK BASINA IDDIA DEGIL (Ankara vakasi) ═════
{
  /* 18.09.2026 olcumu: 13 sakin sehrin 13'u tam sifir okudu; tek istisna Ankara
   * ve o da YALNIZ en soluk kovada (yogunluk 6, 70 piksel). Gercek firtinalarin
   * hepsi >= 19 idi. Bu yuzden solugun tek basina gecmemesi gerekir. */
  const soluk = kareKur(KENAR, (x, y) =>
    Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL <= 8 ? SOLUK_SARI : null);
  const o = L.pikselleriOzetle(soluk, L.PENCERE_KM);
  ok(o.isaretliPiksel === 0, "en soluk kova yogunluk kapisini gecmemeli (Ankara vakasi)");
  const g = L.gozlemiCoz(o, { kareZamani: new Date().toISOString(), yasDk: 5 });
  ok(g.gecerli === true, "kaynak konustu, cevap gecerli olmali");
  ok(g.sinif === "YOK", "soluk kova YOK sinifi vermeli");
  ok(g.valid !== true, "gozlemiCoz valid alani uretmemeli (normalize isi)");

  // POZITIF KONTROL: bir ust kova gecmeli, yoksa kapi her seyi bogar
  const ortaSari = kareKur(KENAR, (x, y) =>
    Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL <= 8 ? ORTA_SARI : null);
  const o2 = L.pikselleriOzetle(ortaSari, L.PENCERE_KM);
  ok(o2.isaretliPiksel > 0, "bir ust kova yogunluk kapisini GECMELI (kapi her seyi bogmamali)");
  ok(L.gozlemiCoz(o2, { yasDk: 5 }).sinif === "TEPEMDE", "orta sari merkez diski TEPEMDE olmali");
}

// ═══ 3) KAPI: ALFA VE KIRMIZI (Ankara hayalet-255 vakasi) ══════════════
{
  /* Olcumde Ankara sinif YOK cikarken yogunluk 255 raporluyordu: yesil kanali
   * 0 olan, neredeyse gorunmez bir kenar pikseli yanlis MAKSIMUM uretiyordu. */
  const siyahArtefakt = kareKur(KENAR, (x, y) =>
    (x === MERKEZ && y === MERKEZ) ? [0, 0, 0, 255] : null);
  const o = L.pikselleriOzetle(siyahArtefakt, L.PENCERE_KM);
  ok(o.enYuksekYogunluk === 0, "saydam olmayan siyah piksel yanlis maksimum uretmemeli");
  ok(o.isaretliPiksel === 0, "siyah piksel isaretlenmemeli (kirmizi kapisi)");

  const yariSaydam = kareKur(KENAR, (x, y) =>
    Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL <= 8 ? [177, 1, 38, 60] : null);
  const o2 = L.pikselleriOzetle(yariSaydam, L.PENCERE_KM);
  ok(o2.isaretliPiksel === 0, "alfasi dusuk kenar pikseli sayilmamali");

  // POZITIF KONTROL: tam alfali ayni renk gecmeli
  const tamAlfa = kareKur(KENAR, (x, y) =>
    Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL <= 8 ? [177, 1, 38, 255] : null);
  ok(L.pikselleriOzetle(tamAlfa, L.PENCERE_KM).isaretliPiksel > 0,
    "tam alfali gercek renk GECMELI (alfa kapisi her seyi bogmamali)");
}

// ═══ 4) KAPSAMA: "BILMIYORUM" ILE "YILDIRIM YOK" AYRI ══════════════════
{
  ok(L.kapsamdaMi(39.93, 32.85) === true, "Ankara MTG diski icinde olmali");
  ok(L.kapsamdaMi(43.084, 13.657) === true, "Fermo MTG diski icinde olmali");
  ok(L.kapsamdaMi(40.761, -111.891) === false, "Salt Lake City MTG diski DISINDA olmali");
  ok(L.kapsamdaMi(35.68, 139.69) === false, "Tokyo MTG diski DISINDA olmali");
  ok(L.kapsamdaMi(null, 30) === false, "gecersiz koordinat kapsam ici sayilmamali");

  const disarida = L.gozlemiCoz(null, { neden: "kapsam disi" });
  ok(disarida.gecerli === false, "kapsam disi gecerli olmamali");
  ok(disarida.sinif === "BILINMIYOR", "kapsam disi YOK degil BILINMIYOR demeli");
}

// ═══ 5) TAZELIK KAPISI ════════════════════════════════════════════════
{
  const dolu = L.pikselleriOzetle(
    kareKur(KENAR, (x, y) => Math.hypot(x - MERKEZ, y - MERKEZ) * KM_PIKSEL <= 8 ? KOYU_KIRMIZI : null),
    L.PENCERE_KM);
  const taze = L.gozlemiCoz(dolu, { yasDk: 10 });
  ok(taze.gecerli === true && taze.sinif === "TEPEMDE", "10 dk yasli kare gecerli olmali");
  const bayat = L.gozlemiCoz(dolu, { yasDk: L.TAZELIK_DK + 5 });
  ok(bayat.gecerli === false, "tazelik esigini asan kare gecersiz olmali");
  ok(bayat.sinif === "BILINMIYOR", "bayat kare YOK degil BILINMIYOR demeli");
}

// ═══ 6) KARE ZAMANI AYIKLAMA ══════════════════════════════════════════
{
  const xml = '<Layer><Name>mtg_fd:li_afa</Name><Dimension name="time" default="2026-09-18T15:35:00Z" ' +
    'units="ISO8601" nearestValue="1">2025-05-30T15:00:00.000Z/2026-09-18T15:35:00.000Z/PT5M</Dimension></Layer>';
  ok(L.kareZamaniniAyikla(xml, "mtg_fd:li_afa") === "2026-09-18T15:35:00Z", "default zaman okunmali");
  ok(L.kareZamaniniAyikla(xml, "msg_fes:clm") === null, "baska katman icin null donmeli");
  ok(L.kareZamaniniAyikla("", "mtg_fd:li_afa") === null, "bos metin null donmeli");

  const varsayilansiz = '<Layer><Name>mtg_fd:li_afa</Name><Dimension name="time" units="ISO8601">' +
    '2025-05-30T15:00:00.000Z/2026-09-18T15:35:00.000Z/PT5M</Dimension></Layer>';
  ok(L.kareZamaniniAyikla(varsayilansiz, "mtg_fd:li_afa") === "2026-09-18T15:35:00.000Z",
    "default yoksa araligin ust sinirina dusmeli");
}

// ═══ 7) CAPE RISKI GOZLEM DEGILDIR ════════════════════════════════════
{
  const vakalar = [
    { cape: 1410, bulut: 100, yagisOlasilik: 15, yagisMm: 0 },
    { cape: 370, bulut: 61, yagisOlasilik: 5 },
    { cape: 3200, bulut: 95, yagisOlasilik: 60 },
    { cape: null, bulut: 90 },
    { cape: 0, bulut: 100 }
  ];
  for (const v of vakalar) {
    ok(L.riskiCoz(v).gozlem === false, "riskiCoz HICBIR kosulda gozlem bayragi tasimamali");
  }
  ok(L.riskiCoz({ cape: 370, bulut: 61 }).seviye === "YOK", "370 J/kg konvektif taban altinda olmali");
  ok(L.riskiCoz({ cape: 160, bulut: 100 }).seviye === "YOK", "Denver 160 J/kg bulut 100 iken bile YOK olmali");
  ok(L.riskiCoz({ cape: null }).seviye === "BILINMIYOR", "cape yoksa BILINMIYOR olmali");
  ok(L.riskiCoz({ cape: 1400, bulut: 20, yagisOlasilik: 0 }).seviye === "ZAYIF",
    "tetikleyici yokken yuksek cape ZAYIF ile sinirlanmali");
  ok(L.riskiCoz({ cape: 1400, bulut: 100 }).seviye === "ORTA", "cape 1400 + bulut ORTA olmali");
  ok(L.riskiCoz({ cape: 3200, bulut: 95, yagisOlasilik: 60 }).seviye === "YUKSEK", "cape 3200 YUKSEK olmali");
  ok(L.riskiCoz({ cape: 1400, bulut: 100, yagisOlasilik: 5 }).gucluTetikVar === false,
    "yalniz bulut GUCLU tetik sayilmamali");
  ok(L.riskiCoz({ cape: 1400, modelThunder: true }).gucluTetikVar === true,
    "model firtina kodu GUCLU tetik olmali");
  // Number() yokluk tuzagi (v10.8.14 dersi)
  ok(L.riskiCoz({ cape: [] }).seviye === "BILINMIYOR", "bos dizi cape sifir sayilmamali");
  ok(L.riskiCoz({ cape: "" }).seviye === "BILINMIYOR", "bos metin cape sifir sayilmamali");
  ok(L.riskiCoz({ cape: 0, bulut: 100 }).seviye === "YOK", "gercek sifir cape korunmali (YOK)");
}

// ═══ 8) FIRTINA PENCERELERI (saatlik/haftalik) ════════════════════════
{
  const saatlik = {
    zaman: ["T0", "T1", "T2", "T3", "T4", "T5"],
    kod: [3, 95, 96, 3, 99, 3],
    cape: [200, 1400, 2600, 300, 3100, 100]
  };
  const p = L.firtinaPencereleriniBul(saatlik);
  ok(p.length === 2, `iki ayri firtina penceresi bulunmali, bulundu ${p.length}`);
  ok(p[0].baslangic === "T1" && p[0].bitis === "T2", "ilk pencere T1-T2 olmali");
  ok(p[0].enYuksekCape === 2600, "ilk pencerenin en yuksek CAPE degeri tasinmali");
  ok(p[1].baslangic === "T4" && p[1].bitis === "T4", "ikinci pencere T4 olmali");
  // NEGATIF: yuksek CAPE tek basina pencere ACMAZ
  const capeliAmaKodsuz = L.firtinaPencereleriniBul({
    zaman: ["T0", "T1"], kod: [3, 3], cape: [3500, 4000]
  });
  ok(capeliAmaKodsuz.length === 0, "yuksek CAPE tek basina firtina penceresi acmamali");
}

// ═══ 9) SIS: WMO SINIFLARI VE BIRIM SOZLESMESI ════════════════════════
{
  ok(F.sisiCoz({ gorus: 40 }).sinif === "COK_YOGUN_SIS", "40 m cok yogun sis olmali");
  ok(F.sisiCoz({ gorus: 150 }).sinif === "YOGUN_SIS", "150 m yogun sis olmali");
  ok(F.sisiCoz({ gorus: 700 }).sinif === "SIS", "700 m sis olmali");
  ok(F.sisiCoz({ gorus: 3500 }).sinif === "PUS", "3500 m pus olmali");
  ok(F.sisiCoz({ gorus: 38640 }).sinif === "YOK", "38640 m acik olmali");

  /* BIRIM TAHMIN EDILMEZ. Modulun ilk taslaginda buyukluk sezgisi vardi ve
   * 150 metrelik YOGUN SISI 150 km sanip acik diye okuyordu. */
  ok(F.gorusuMetreyeCevir(150) === 150, "birim verilmediyse METRE kabul edilmeli");
  ok(F.gorusuMetreyeCevir(0.5, "km") === 500, "km birimi metreye cevrilmeli");
  ok(F.sisiCoz({ gorus: 0.5, gorusBirim: "km" }).sinif === "SIS", "0.5 km sis olmali");
  ok(F.sisiCoz({ gorus: 10, gorusBirim: "km" }).sinif === "YOK", "10 km acik olmali");

  // NEGATIF: yagis/kar varken dusuk gorus SIS diye sunulmaz
  const yagisli = F.sisiCoz({ gorus: 600, yagisMm: 4.2 });
  ok(yagisli.sinif === "DUSUK_GORUS" && yagisli.sis === false, "yagisli dusuk gorus sis sayilmamali");
  ok(yagisli.sebep === "yagis", "sebep yagis olarak raporlanmali");
  const karli = F.sisiCoz({ gorus: 400, havaKodu: 73 });
  ok(karli.sinif === "DUSUK_GORUS" && karli.sebep === "kar", "karli dusuk gorusun sebebi kar olmali");
  // POZITIF: ciseleme esigi altindaki yagis sisi bastirmamali
  ok(F.sisiCoz({ gorus: 500, yagisMm: 0.1 }).sis === true, "iz yagis sis iddiasini bogmamali");

  // Veri yok ile sis yok ayri
  const veriYok = F.sisiCoz({});
  ok(veriYok.gecerli === false, "hicbir girdi yokken gecerli olmamali");
  ok(veriYok.sinif === "BILINMIYOR", "hicbir girdi yokken YOK degil BILINMIYOR olmali");
}

// ═══ 10) SIS: TURETME ETIKETLENIR ═════════════════════════════════════
{
  const guclu = F.sisiCoz({ sicaklik: 9.0, ciyNoktasi: 8.8, bagilNem: 98, ruzgarKmh: 5 });
  ok(guclu.sinif === "SIS", "dar ciy acikligi + yuksek nem + sakin hava sis turetmeli");
  ok(guclu.dayanak === "turetilmis", "turetilmis deger ACIKCA etiketlenmeli");
  ok(guclu.dayanak !== "olcum", "turetilmis deger ASLA olcum diye sunulmamali");
  ok(guclu.gorusMetre === null, "turetilmis sonucta uydurma gorus metresi olmamali");

  const ruzgarli = F.sisiCoz({ sicaklik: 9.0, ciyNoktasi: 8.8, bagilNem: 98, ruzgarKmh: 25 });
  ok(ruzgarli.sis === false, "25 km/sa ruzgarda radyasyon sisi turetilmemeli");

  const olculmus = F.sisiCoz({ gorus: 3, gorusBirim: "km", dayanak: "olcum", bagilNem: 90 });
  ok(olculmus.dayanak === "olcum", "olcum beyani korunmali");
  ok(olculmus.guven === "yuksek", "olcume dayali sonucun guveni yuksek olmali");
  ok(F.sisiCoz({ gorus: 3000 }).dayanak === "model", "beyansiz gorus model sayilmali");
}

// ═══ 11) SIS PENCERELERI VE GUN OZETI ═════════════════════════════════
{
  const p = F.sisPencereleriniBul({
    zaman: ["T0", "T1", "T2", "T3", "T4"],
    gorus: [20000, 400, 150, 20000, 800],
    bagilNem: [60, 99, 99, 60, 98],
    yagis: [0, 0, 0, 0, 0]
  });
  ok(p.length === 2, `iki sis penceresi bulunmali, bulundu ${p.length}`);
  ok(p[0].baslangic === "T1" && p[0].bitis === "T2", "ilk pencere T1-T2 olmali");
  /* 400 m -> SIS, 150 m -> YOGUN_SIS. Pencere en KOTU sinifi tasimali;
   * ortalama ya da ilk deger degil. WMO esikleri: <200 yogun, <1000 sis. */
  ok(p[0].enKotuSinif === "YOGUN_SIS",
    `ilk pencere en kotu sinifa yukselmeli, geldi ${p[0].enKotuSinif}`);
  ok(p[0].enDusukGorusMetre === 150, "en dusuk gorus tasinmali");
  ok(F.sisiCoz({ gorus: 400 }).sinif === "SIS", "400 m SIS olmali (yogun degil)");

  ok(F.gunOzeti(["YOK", "PUS", "SIS", "YOK"]) === "SIS", "gun ozeti en kotu sinifi vermeli");
  ok(F.gunOzeti([]) === "YOK", "bos gun YOK olmali");
  ok(F.siddet("COK_YOGUN_SIS") > F.siddet("SIS"), "siddet siralamasi dogru olmali");
}

// ═══ 12) index.html BAGLAMA KAPILARI ══════════════════════════════════
{
  ok(/["']cape["']/.test(HTML.slice(HTML.indexOf("const richHourlyVariables"), HTML.indexOf("const richDailyVariables"))),
    "cape saatlik degisken listesinde olmali");
  /* CAPE'in istege eklenmesi YETMEZ — ensemble katmani kanonik bir alan
   * listesidir ve orada olmayan alan SESSIZCE kaybolur. Olculdu (18.09.2026,
   * Moregnano ve Ankara canli): istek cape tasiyordu, model yaniti cape
   * tasiyordu, ama activeData.hourly.cape UZUNLUGU 0 idi; saatlik ve haftalik
   * konvektif rozet her kosulda BILINMIYOR donuyordu. Yani ozellik ekli
   * gorunup CALISMIYORDU. Bu iki satir o sessiz dususe karsidir. */
  ok(/^\s*cape: \[\],\s*$/m.test(HTML), "cape ensemble saatlik alan listesinde olmali");
  ok(/hourly\.cape\.push\(ensembleValuesAt\(/.test(HTML), "cape ensemble icinde doldurulmali");
  ok(/<script src="\.\/reality-lightning\.js\?v=/.test(HTML), "reality-lightning.js yuklenmeli");
  ok(/<script src="\.\/reality-fog\.js\?v=/.test(HTML), "reality-fog.js yuklenmeli");
  ok(/function refreshLightningObservationShadow/.test(HTML), "yildirim uretici fonksiyonu olmali");
  ok(/function normalizeLightningObservation/.test(HTML), "yildirim normalizer olmali");
  ok(/function buildFogContext/.test(HTML), "sis baglam kurucusu olmali");
  ok(/id="lightningNotice"/.test(HTML), "yildirim satiri DOM sozlesmesinde olmali");
  ok(/id="fogNotice"/.test(HTML), "sis satiri DOM sozlesmesinde olmali");

  /* ÜRETİCİ GERÇEKTEN ÇAĞRILIYOR MU? v10.7.91/92 dersi: bir kapi eklendiginde
   * o kapinin BUTUN cagiranlarini da denetle; fonksiyonun var olmasi calistigi
   * anlamina gelmez. */
  const cagrilar = (HTML.match(/refreshLightningObservationShadow\s*\(/g) || []).length;
  ok(cagrilar >= 3, `uretici tanim + en az iki cagri noktasi olmali, bulundu ${cagrilar}`);

  /* AMASRA SOZLESMESI: `valid` YALNIZ tepemde iken true olmali. 25 km'deki bir
   * hucre hero yer gercegine yukseltilemez. */
  const nIdx = HTML.indexOf("function normalizeLightningObservation");
  const nGovde = HTML.slice(nIdx, HTML.indexOf("\n}", nIdx));
  ok(nGovde.length > 200, "normalizer govdesi cikarilabilmeli");
  ok(/valid:\s*gozlem\.tepemde === true/.test(nGovde),
    "valid alani YALNIZ tepemde bayragindan uretilmeli (Amasra kurali)");
  ok(!/valid:\s*gozlem\.duyulabilir/.test(nGovde), "valid duyulabilir halkasindan uretilmemeli");
  ok(!/valid:\s*gozlem\.gorulebilir/.test(nGovde), "valid gorulebilir halkasindan uretilmemeli");

  /* lastWeatherPos yeniden kurulurken gozlem TASINMALI, yoksa araya giren her
   * cizim yildirimi siler ve karar gozlemsiz dala duser. */
  const rIdx = HTML.indexOf("lastWeatherPos = { lat, lon, rvState: null");
  ok(rIdx > 0, "renderWeatherUI icindeki lastWeatherPos atamasi bulunmali");
  ok(/lightningObservation:/.test(HTML.slice(rIdx, rIdx + 200)),
    "renderWeatherUI lastWeatherPos atamasi yildirim gozlemini TASIMALI");

  /* Gozlem varken hero ihtimal dilinden cikmali. */
  ok(/const yildirimGozlendi = thunderEvidence\.kind === "DIRECT_LIGHTNING"/.test(HTML),
    "hero dalinda dogrudan yildirim gozlemi ayirt edilmeli");
  ok(HTML.indexOf('displayConditionText = "Şimşek / Kuru Gök Gürültüsü"') > 0,
    "gozlem varken kuru simsek dali olmali");
  ok(/"Şimşek \/ Kuru Gök Gürültüsü":\s*"Lightning \/ dry thunder"/.test(HTML),
    "yeni hero metni EN sozlukte olmali");
  ok(/"Şimşek \/ Kuru Gök Gürültüsü":\s*"Blitze \/ trockenes Gewitter"/.test(HTML),
    "yeni hero metni DE sozlukte olmali");

  /* Ana akisi bekletmeme sozlesmesi: cagri void ile atesleniyor mu? */
  ok(/void refreshLightningObservationShadow\(/.test(HTML),
    "yildirim gozlemi ana akisi bekletmemeli (void ile atesle)");
  ok(!/await refreshLightningObservationShadow\(/.test(HTML),
    "yildirim gozlemi ana akista await EDILMEMELI");
}

// ═══ 13) DAGITIM VARLIK KAPILARI ══════════════════════════════════════
{
  ok(/"\.\/reality-lightning\.js"/.test(SW), "reality-lightning.js APP_SHELL icinde olmali");
  ok(/"\.\/reality-fog\.js"/.test(SW), "reality-fog.js APP_SHELL icinde olmali");
  ok(/endsWith\("\/reality-lightning\.js"\)/.test(SW), "SW gevsek eslesme yolunda yildirim modulu olmali");
  ok(/endsWith\("\/reality-fog\.js"\)/.test(SW), "SW gevsek eslesme yolunda sis modulu olmali");
  ok(/^\s*reality-lightning\.js\s*$/m.test(DEPLOY), "reality-lightning.js WHITELIST icinde olmali");
  ok(/^\s*reality-fog\.js\s*$/m.test(DEPLOY), "reality-fog.js WHITELIST icinde olmali");
}

// ═══ 14) NOAA GOES GLM KAPSAM, GEOMETRI VE ZAMAN SOZLESMESI ═══════════
{
  ok(L.glmKapsamindaMi(40.761, -111.891) === true, "Salt Lake City GLM kapsami icinde olmali");
  ok(L.glmKapsamindaMi(25.761, -80.191) === true, "Miami GLM kapsami icinde olmali");
  ok(L.glmKapsamindaMi(-34.603, -58.381) === true, "Buenos Aires GLM kapsami icinde olmali");
  ok(L.glmKapsamindaMi(-23.550, -46.633) === true, "São Paulo GLM kapsami icinde olmali");
  ok(L.glmKapsamindaMi(39.93, 32.85) === false, "Ankara GLM kapsami disinda olmali");
  ok(L.glmKapsamindaMi(35.68, 139.69) === false, "Tokyo GLM kapsami disinda olmali");

  ok(L.saglayiciSec(39.93, 32.85) === "mtg", "Ankara MTG saglayicisina yonlendirilmeli");
  ok(L.saglayiciSec(48.85, 2.35) === "mtg", "Paris MTG saglayicisina yonlendirilmeli");
  ok(L.saglayiciSec(40.761, -111.891) === "glm", "Salt Lake City GLM saglayicisina yonlendirilmeli");
  ok(L.saglayiciSec(25.761, -80.191) === "glm", "Miami GLM saglayicisina yonlendirilmeli");
  ok(L.saglayiciSec(35.68, 139.69) === null, "Tokyo uydu kapsami disinda olmali (null)");

  // RealEarth zaman damgasi: YYYYMMDD.HHmmss parse ve ISO donusumu
  const reZaman = "20260918.180800";
  const isoZaman = L.isoZamanYap(reZaman);
  ok(isoZaman === "2026-09-18T18:08:00Z", "RealEarth zamani standart ISO formatina cevrilmeli");
  const tParse = L.yasDakika(reZaman, Date.UTC(2026, 8, 18, 18, 14, 0));
  ok(tParse === 6, `RealEarth zaman yasi 6 dakika olmali, geldi ${tParse}`);

  // GLM harita adresi geometrisi
  const adresBilgi = L.glmHaritaAdresi(40.761, -111.891, reZaman);
  ok(adresBilgi && adresBilgi.adres, "GLM harita adresi olusturulabilmeli");
  ok(adresBilgi.adres.includes("products=glmgroupdensity"), "GLM urun adi adreste olmali");
  ok(adresBilgi.kenar % 2 === 1, "GLM goruntu kenari tek sayi olmali (merkez piksel)");
  ok(adresBilgi.gercekYariCapKm >= 55 && adresBilgi.gercekYariCapKm <= 65,
    `GLM gercek yari cap ~60 km olmali, geldi ${adresBilgi.gercekYariCapKm}`);
}

// ═══ 15) YER ISTASYONU / METAR YILDIRIM & SIS KURESEL YEDEKLILIK ═══════
{
  /* v10.8.28: wttr.in / istasyon yildirim yedegi tamamen kaldirildi.
   * Simsek gozlemi yalniz uydudan (EUMETSAT MTG-LI / NOAA GLM) gelir. */
  ok(L.uyduGozlemiMi({ kaynak: "eumetsat-mtg-li-afa" }) === true && L.uyduGozlemiMi({ kaynak: "noaa-goes-glm" }) === true,
    "MTG ve GLM uydu gozlemi sayilmali");
  ok(L.uyduGozlemiMi({ kaynak: "dis-kaynak-wttr" }) === false, "kaldirilan wttr yedegi uydu gozlemi sayilmamali");
  ok(typeof L.yerIstasyonuGozlemiCoz !== "function", "yer istasyonu/wttr yedegi tamamen kaldirilmis olmali");
  ok(!HTML.includes("dis-kaynak-wttr"), "index.html wttr yedegine referans vermemeli");
  ok(!HTML.includes("istasyon raporu"), "index.html istasyon raporu ifadesi kalmamali");
  ok(!HTML.includes("(istasyon gözlemi)"), "wttr yedegi istasyon gozlemi diye yazilmamali");

  // Sis modulu: istasyon hava kodu/metni ile gorus metric'i yokken sis tespiti
  const istasyonSis = F.sisiCoz({
    istasyonHavaKodu: 248,
    istasyonHavaMetni: "Fog",
    gorus: null,
    sicaklik: 10,
    ciyNoktasi: 9.8
  });
  ok(istasyonSis.gecerli === true && istasyonSis.sis === true, "istasyon sis kodu gorus yokken sisi tanimali");
  ok(istasyonSis.dayanak === "olcum", "istasyon sisinin dayanagi olcum olmali");
  ok(istasyonSis.guven === "yuksek", "istasyon sisinin guveni yuksek olmali");
}

// ═══ 16) SIS HERO YUKSELTME VE PERFORMANS / ON-BAGLANTI KAPILARI ══════
{
  /* 19.09.2026 (Claude Opus 5): RealEarth yalniz Amerika kitasinda ve render
   * sonrasi golge yolda cagrilir. Preconnect kullanicilarin cogunda hic
   * kullanilmayan bir TLS el sikismasi aciyordu; kaldirildi, dns-prefetch kaldi. */
  ok(!/<link rel="preconnect" href="https:\/\/realearth\.ssec\.wisc\.edu"/.test(HTML),
    "RealEarth preconnect OLMAMALI (kritik yolda degil, cogu kullanicida kullanilmaz)");
  ok(/<link rel="dns-prefetch" href="https:\/\/realearth\.ssec\.wisc\.edu">/.test(HTML),
    "RealEarth dns-prefetch etiketi HTML head icinde olmali");

  // Sis durumunda hero'nun skyConditionFromCloudUv tarafindan ezilmeme sozlesmesi
  ok(/if \(fogContext && fogContext\.gecerli === true && fogContext\.sis === true\)/.test(HTML),
    "renderCurrent icinde sis durumu gokyuzu durumundan ONCE kontrol edilmeli");
  ok(/displayConditionText = fogContext\.sinif === "COK_YOGUN_SIS" \? "Çok yoğun sis"/.test(HTML),
    "sis durumunda displayConditionText sis sinifina yukseltilmeli");

  // İstasyon fırtına bildiriminin i18n ve render sözleşmesi
  ok(HTML.includes('"Gök gürültüsü bildirildi"'),
    "istasyon firtina basligi renderLightningNotice icinde kullanilmali");
  ok(/\["Gök gürültüsü bildirildi",\s*"Thunder reported"\]/.test(HTML),
    "Gök gürültüsü bildirildi EN sozlukte olmali");
  ok(/\["Gök gürültüsü bildirildi",\s*"Donner gemeldet"\]/.test(HTML),
    "Gök gürültüsü bildirildi DE sozlukte olmali");
}

// ═══ 17) YAKIN ÇEVRE UYDU YILDIRIMI HERO VE DEVRE KAPISI ══════════════
{
  const P = require("../reality-precip.js");
  const nearbyThunder = P.thunderKanitiniCoz({ lightningNearby: true });
  ok(nearbyThunder.kind === "EXTERNAL_NEARBY", "uydu yakin yildirimi EXTERNAL_NEARBY donmeli");
  ok(nearbyThunder.atLocation === false, "Amasra kurali: yakin yildirim atLocation=false olmali");

  // Model thunder kodu varken uydu yakın şimşek gözlemi model riskine ezilmemeli!
  const nearbyWithModel = P.thunderKanitiniCoz({ lightningNearby: true, modelThunder: true });
  ok(nearbyWithModel.kind === "EXTERNAL_NEARBY", "uydu yakin yildirimi modelThunder varken de EXTERNAL_NEARBY kalmali");

  ok(/lightningNearby:\s*lastWeatherPos\?\.lightningObservation\?\.duyulabilir === true/.test(HTML),
    "index.html thunderKanitiniCoz cagrısına lightningNearby gecmeli");
  ok(/const kararDegisti = lightningDecisionSignature\(onceki\) !== lightningDecisionSignature\(value\);/.test(HTML),
    "kararDegisti kontrolu lightningDecisionSignature uzerinden olmali");
  ok(/!currentRainSolidEvidence && !nearbyOnlyHero && coreRainConsensus\.consensus && !radarKuruCeliski && !yildirimGozlendi && !thunderNearbyOnly/.test(HTML),
    "Final Safety Gate thunderNearbyOnly durumunu ezmemeli");
}

// ═══ 18) YILDIRIM VE SİS İÇİN i18n VE AĞ ZAMAN AŞIMI SÖZLEŞMELERİ ═══════
{
  const L_SRC = fs.readFileSync(path.join(KOK, "reality-lightning.js"), "utf8");
  ok(/var ISTEK_ZAMAN_ASIMI_MS = 8000;/.test(L_SRC), "WMS istek zaman aşımı 8000ms olmalı");

  // Altyazı çeviri sözleşmeleri
  const enPhrases = [
    "Radar indicates precipitation area and satellite measured lightning nearby.",
    "Radar indicates precipitation area and satellite observations report thunder in the vicinity.",
    "Observation layer reports precipitation at the location and satellite measured lightning nearby.",
    "Observation layer reports precipitation and satellite observations report thunder in the vicinity.",
    "Satellite observation reports thunder only for the vicinity; no lightning confirmation at the location.",
    "Models forecast precipitation at the location and the satellite measured lightning nearby.",
    "Models forecast precipitation at the location and an satellite observation reports thunder nearby.",
    "Satellite observation measured lightning nearby; thunder may be audible.",
    "Satellite observation reports lightning/thunder in the vicinity; no significant precipitation detected at the location."
  ];

  const dePhrases = [
    "Das Radar zeigt ein Niederschlagsgebiet und der Satellit hat Blitze in der Nähe gemessen.",
    "Das Radar zeigt ein Niederschlagsgebiet und Satellitenbeobachtungen melden Donner in der Umgebung.",
    "Die Beobachtungsebene meldet Niederschlag am Standort und der Satellit hat Blitze in der Nähe gemessen.",
    "Die Beobachtungsebene meldet Niederschlag und Satellitenbeobachtungen melden Donner in der Umgebung.",
    "Satellitenbeobachtung meldet Donner nur für die Umgebung; keine Blitzbestätigung am Standort.",
    "Die Modelle erwarten Niederschlag am Standort und der Satellit hat Blitze in der Nähe gemessen.",
    "Die Modelle erwarten Niederschlag am Standort und eine Satellitenbeobachtung meldet Donner in der Umgebung.",
    "Die Satellitenbeobachtung hat Blitze in der Nähe gemessen; Donner könnte hörbar sein.",
    "Satellitenbeobachtung meldet Blitze/Gewitter in der Umgebung; am Standort wurde kein nennenswerter Niederschlag festgestellt."
  ];

  for (const en of enPhrases) {
    ok(HTML.includes(en), `EN sözlükte '${en}' bulunmalı`);
  }
  for (const de of dePhrases) {
    ok(HTML.includes(de), `DE sözlükte '${de}' bulunmalı`);
  }
}

// ═══ SONUC ════════════════════════════════════════════════════════════
if (bulgular.length) {
  console.error("v10.8.23 yildirim + sis: FAIL");
  for (const b of bulgular) console.error("  ! " + b);
  process.exit(1);
}
console.log(`v10.8.23 uydu yildirim gozlemi + sis katmani: PASS (${n} assertion)`);
