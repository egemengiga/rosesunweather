/*
 * GÖZLEM SÖZLEŞMELERİ — v10.7.71 stabilizasyon mührü
 *
 * Beş kalıcı sözleşmeyi kilitler. Hepsi SAHADA ölçülmüş vakalardan gelir;
 * hiçbiri varsayım değildir.
 *
 *   1)  ÇAYELİ  — B seviyesi uydu kestirimi severity cap'i   (B-level WET)
 *   1b) ERZURUM — B seviyesi hücre kenarı                    (B-level NEARBY_WET)
 *   1c) VİYANA  — B seviyesi tam uzamsal destek + orta şiddet (B-level WET)
 *   2)  NEARBY_WET — hücre kenarı semantiği
 *   3)  THUNDER — yağış pozitifliği gök gürültüsü kanıtı DEĞİLDİR
 *
 * ÇAYELİ ve ERZURUM Türkiye B-seviye semantiğinin İKİ SINIR VAKASIDIR ve
 * bilinçli olarak BİRLİKTE kilitlenir: biri merkez ıslak (ağırlık > 0), diğeri
 * merkez kuru/çevre ıslak (ağırlık = 0). İkisi birbirine karışmadığı sürece
 * Türkiye'deki uydu tarafının semantiği stabildir; geriye kalan tek gerçek
 * eksik DOĞRUDAN A-SEVİYE RADAR KAPSAMASIDIR.
 *
 * Deterministiktir: ağ yok, tarayıcı yok. Motoru doğrudan çağırır.
 */
const path = require("node:path");
const fs = require("node:fs");
const R = require("../reality-precip.js");

let gecen = 0;
const bulgular = [];
function kontrol(ad, kosul, ayrinti = "") {
  if (kosul) { gecen += 1; return; }
  bulgular.push(`${ad}${ayrinti ? " | " + ayrinti : ""}`);
}

/* ==========================================================================
 * 1) ÇAYELİ / RİZE SAHA VAKASI (31.08.2026, kullanıcı karşılaştırması)
 *
 * Production v10.7.66 (RainViewer): center 41 dBZ, radar score 82, hero
 * "Şu an yağmur", practical blend ~%74.
 * TEST v10.7.71 (H40B): 5.7 mm/sa, Q42, 5/9 uzamsal, hero "Lokal Hafif
 * Yağış / Mikro Geçiş", gözlem ağırlığı ~%24, blend %61 -> %67.
 *
 * Bu fark OTOMATİK OLARAK BUG DEĞİLDİR. Sözleşme şudur: H40B fiziksel olarak
 * yüksek mm/sa üretse bile, B seviyesi uydu kestirimi + A seviyesi doğrudan
 * radar teyidi yokken TEK BAŞINA "kuvvetli yağmur" iddiasına yükselemez.
 * ========================================================================== */
const CAYELI = {
  kaynak: "h40b", tur: "satellite", durum: "WET", mmSaat: 5.7, kalite: 42,
  yasDakika: 0, kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true,
    islakNoktaSayisi: 5, cevreIslakOrani: 5 / 9,
    medyanMmSaat: 3.1, azamiMmSaat: 5.7, komsulukKm: 25
  }
};

{
  const a = R.adaptor(CAYELI);
  const k = R.deneyselKatki(a, 0);
  const h = R.heroKanitiniCoz(a, { modelPrecipMm: 0.2, externalOccurrence: false, externalNearby: false });

  kontrol("Çayeli: kanıt seviyesi B (uydu, radar DEĞİL)", a.evidenceLevel === "B", a.evidenceLevel);
  kontrol("Çayeli: sourceType satellite", a.sourceType === "satellite", a.sourceType);
  kontrol("Çayeli: ıslak hüküm veriyor", a.wet === true, String(a.wet));

  // SEVERITY CAP — asıl sözleşme. B tavanı A'nın belirgin altında olmalı.
  kontrol("Çayeli: ağırlık B tavanını (0.30) AŞMIYOR", k.weight <= R.SEVIYE_TAVANI.B + 1e-9, String(k.weight));
  kontrol("Çayeli: ağırlık A tavanının (0.45) ALTINDA", k.weight < R.SEVIYE_TAVANI.A, String(k.weight));
  // Sahada ölçülen değer %24'tü; kalite/tazelik çarpanları değişirse haber ver.
  kontrol("Çayeli: ölçülen ağırlık ~0.24 (saha değeriyle uyumlu)",
    Math.abs(k.weight - 0.24) < 0.06, String(k.weight));

  kontrol("Çayeli: hero kind satellite_wet (direct_wet DEĞİL)", h && h.kind === "satellite_wet", h && h.kind);
  kontrol("Çayeli: hero seviyesi B", h && h.seviye === "B", h && h.seviye);
  kontrol("Çayeli: hero nearbyOnly değil", h && h.nearbyOnly === false, String(h && h.nearbyOnly));

  // AYNI ölçüm A seviyesi radardan gelseydi yetki DAHA YÜKSEK olurdu.
  const radarAyni = R.adaptor({ ...CAYELI, kaynak: "dwd", tur: "radar", kalite: null });
  const kr = R.deneyselKatki(radarAyni, 0);
  const hr = R.heroKanitiniCoz(radarAyni, { modelPrecipMm: 0.2 });
  kontrol("Çayeli kontrast: aynı mm A seviyesinde DAHA YÜKSEK ağırlık alır",
    kr.weight > k.weight, `A=${kr.weight} B=${k.weight}`);
  kontrol("Çayeli kontrast: A seviyesi hero'su direct_wet",
    hr && hr.kind === "direct_wet", hr && hr.kind);

  // PRACTICAL BLEND MONOTONLUĞU — ıslak gözlem tabanı ASLA düşürmez.
  const taban = 61;
  const b = R.birlestir(taban, k, a);
  kontrol("Çayeli: ıslak gözlem baseline'ı DÜŞÜRMÜYOR (monotonluk)", b.value >= taban, JSON.stringify(b));
  kontrol("Çayeli: blend saha değeriyle uyumlu (61 -> ~67)",
    Math.abs(b.value - 67) <= 3, String(b.value));
}

/* ==========================================================================
 * 1b) ERZURUM SAHA VAKASI (31.08.2026) — Türkiye B-seviyesinin İKİNCİ sınır hâli
 *
 * Production v10.7.66 (RainViewer): merkez 22 dBZ, medyan 17 dBZ, skor 46,
 * 14 dk taze, karar etkisi "Orta", eko doğrudan Erzurum üzerinde,
 * hero "Lokal Hafif Yağış / Mikro Geçiş", blend ~%38. Modeller 0/3 —
 * yani production hero'sunu MODELLER DEĞİL, doğrudan radar kanıtı taşıyordu.
 *
 * TEST v10.7.71 (H40B): NEARBY_WET, çevre 3–4/9, Q38–39 düşük güven,
 * merkez ölçümü YOK, gözlem ağırlığı %0, hero "Yakın çevrede yağış alanı var;
 * konumda ölçülmedi", blend ~%25.
 *
 * ÖLÇÜM (31.08.2026) — ÜÇ AYRI SİNYAL AYNI YÖNÜ GÖSTERDİ:
 *   H40B : NEARBY_WET, merkez KURU (0 mm/sa), 25 km içinde azami 0.2 mm/sa
 *   H63  : NEARBY_WET (ikinci uydu ürünü)
 *   wttr : "Patchy rain nearby", 0.1 mm  (C seviyesi dış tanık)
 *
 * ⚠️ EPİSTEMİK SINIR (01.09.2026 kullanıcı denetimiyle daraltıldı): bunlar
 * "üç BAĞIMSIZ kaynak" DEĞİLDİR. H40B ve H63 aynı EUMETSAT H-SAF ekosistemine
 * aittir ve girdileri korelasyonlu olabilir; wttr ise A-seviye doğrudan gözlem
 * değildir. Kanıtın gücü "teyit edildi" değil, "çelişki bulunmadı" düzeyindedir.
 *
 * Marshall-Palmer ile production değerleri: 22 dBZ ~ 0.86 mm/sa,
 * 17 dBZ ~ 0.42 mm/sa. Bu dönüşüm DSD/yağış tipi varsayımına bağlı YAKLAŞIKTIR,
 * ölçüm değildir; "RainViewer yerde 0.86 mm/sa ölçtü" diye okunamaz. Yalnız
 * büyüklük mertebesi için kullanılır: her iki sistem de "hafif" mertebesindedir.
 *
 * Fark meteorolojik karardan değil ÖRNEKLEME GEOMETRİSİNDEN geliyor: ~1 km
 * radar hücresi noktada örnekliyor; ~4-5 km uydu pikseli aynı hücreyi alan
 * ortalamasıyla sıfıra yaklaştırıyor. Bu "uydu doğru, radar yanlış" DEMEK
 * DEĞİLDİR — ikisi aynı anda kendi sözleşmeleri içinde makul olabilir.
 *
 * SONUÇ: Bu bir algoritma çelişkisi DEĞİL, Türkiye'de A-seviye doğrudan radar
 * gözleminin bulunmamasının ikinci saha kanıtıdır.
 * ========================================================================== */
const ERZURUM = {
  kaynak: "h40b", tur: "satellite", durum: "NEARBY_WET", mmSaat: 0, kalite: 39,
  yasDakika: 0, kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [], denenen: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: false, merkezMmSaat: 0,
    islakNoktaSayisi: 4, cevreIslakOrani: 4 / 9,
    medyanMmSaat: 0, azamiMmSaat: 0.2, komsulukKm: 25
  }
};

{
  const a = R.adaptor(ERZURUM);
  const k = R.deneyselKatki(a, 0);

  kontrol("Erzurum: kanıt seviyesi B (uydu)", a.evidenceLevel === "B", a.evidenceLevel);
  kontrol("Erzurum: durum NEARBY_WET", ERZURUM.durum === "NEARBY_WET");
  kontrol("Erzurum: düşük kalite (Q39) işaretli", R._kaliteBandi(39) !== "HIGH", String(R._kaliteBandi(39)));

  // MERKEZ İÇİN NE ISLAK NE KURU OYU — en kritik madde.
  kontrol("Erzurum: doğrudan WET iddiası YOK", a.wet !== true, String(a.wet));
  kontrol("Erzurum: DRY iddiası da YOK (wet === null)", a.wet === null, String(a.wet));
  kontrol("Erzurum: nearbyWet bayrağı açık", a.nearbyWet === true, String(a.nearbyWet));
  kontrol("Erzurum: karar katkısı 0", k.weight === 0, String(k.weight));
  kontrol("Erzurum: doğrudan kapsama yok olarak raporlanıyor",
    ERZURUM.dogrudanTeyit.durum === "NO_DIRECT_COVERAGE");

  // Practical blend gözlem eklenince anlamsız şekilde OYNAMAMALI.
  for (const taban of [25, 38, 60]) {
    const b = R.birlestir(taban, k, a);
    kontrol(`Erzurum: blend ${taban} sabit kalıyor (ne düşer ne yükselir)`,
      b.value === taban, JSON.stringify(b));
  }

  /* İKİ SINIR VAKASI BİRBİRİNE KARIŞMAMALI.
   * Çayeli  = B-level WET        (merkez ıslak, ağırlık > 0, hero satellite_wet)
   * Erzurum = B-level NEARBY_WET (merkez kuru, ağırlık = 0, hero yok)
   * Bu ayrım tutuyorsa Türkiye uydu semantiği stabildir; geriye kalan tek
   * eksik doğrudan A-seviye radar kapsamasıdır. */
  const cay = R.adaptor(CAYELI);
  const kcay = R.deneyselKatki(cay, 0);
  kontrol("SINIR AYRIMI: Çayeli ıslak hüküm verir, Erzurum vermez",
    cay.wet === true && a.wet === null, `cayeli=${cay.wet} erzurum=${a.wet}`);
  kontrol("SINIR AYRIMI: Çayeli ağırlık alır, Erzurum almaz",
    kcay.weight > 0 && k.weight === 0, `cayeli=${kcay.weight} erzurum=${k.weight}`);
  kontrol("SINIR AYRIMI: ikisi de aynı kaynak sınıfında (B/uydu)",
    cay.evidenceLevel === "B" && a.evidenceLevel === "B");
  kontrol("SINIR AYRIMI: Çayeli blend'i yükseltir, Erzurum sabit bırakır",
    R.birlestir(61, kcay, cay).value > 61 && R.birlestir(61, k, a).value === 61,
    `cayeli=${R.birlestir(61, kcay, cay).value} erzurum=${R.birlestir(61, k, a).value}`);
}

/* ==========================================================================
 * 1c) VİYANA SAHA VAKASI (01.09.2026) — CLAUDE ARAŞTIRMASI ÖNCESİ BASELINE
 *
 * H40B 5.4 mm/sa, Q40, 9/9 ıslak ve yaklaşık 28 dakika yaşında. Mevcut
 * motorun SAYISAL sözleşmesi baseline %27 -> observed %37, weight ~0.17'dir.
 * Q40 MEDIUM olduğundan iç yağış skoru 85'te kalır; `intensityCapped=false`.
 * Buna rağmen index.html sunum katmanı A-seviyesi olmayan bütün B-WET
 * vakalarını "Lokal Hafif Yağış / Mikro Geçiş" sınıfına sınırlar.
 *
 * Bu fixture mevcut davranışı kilitler; davranışın doğru olduğu sonucuna
 * varmaz. Bilimsel severity politikası Claude araştırması sonrasında ayrı bir
 * RED test ile tanımlanacaktır. Şehir adına özel production koşulu yoktur.
 * ========================================================================== */
const VIYANA = {
  kaynak: "h40b", tur: "satellite", durum: "WET", mmSaat: 5.4, kalite: 40,
  yasDakika: 28, kapsam: "in_coverage",
  dogrudanTeyit: { durum: "NO_DIRECT_COVERAGE", kaynaklar: [] },
  uzamsal: {
    ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, merkezMmSaat: 5.4,
    islakNoktaSayisi: 9, cevreIslakOrani: 1,
    medyanMmSaat: 5.4, azamiMmSaat: 5.4, komsulukKm: 25
  }
};

{
  const a = R.adaptor(VIYANA);
  const k = R.deneyselKatki(a, 0);
  const h = R.heroKanitiniCoz(a, {
    modelPrecipMm: 0,
    externalOccurrence: false,
    externalNearby: false
  });

  kontrol("Viyana: kanıt seviyesi B", a.evidenceLevel === "B", a.evidenceLevel);
  kontrol("Viyana: sourceType satellite", a.sourceType === "satellite", a.sourceType);
  kontrol("Viyana: merkez WET hükmü", a.wet === true, String(a.wet));
  kontrol("Viyana: intensityClass moderate", a.intensityClass === "moderate", a.intensityClass);
  kontrol("Viyana: Q40 kalite bandı MEDIUM", a.qualityBand === "MEDIUM", a.qualityBand);
  kontrol("Viyana: kalite çarpanı 0.8", Math.abs(k.qualityFactor - 0.8) < 1e-9, String(k.qualityFactor));
  kontrol("Viyana: 28 dk tazelik çarpanı 0.7", Math.abs(k.freshnessFactor - 0.7) < 1e-9, String(k.freshnessFactor));
  kontrol("Viyana: B seviye tavanı 0.30", Math.abs(k.levelCap - 0.30) < 1e-9, String(k.levelCap));
  kontrol("Viyana: gözlem ağırlığı 0.168 (~0.17)", Math.abs(k.weight - 0.168) < 1e-9, String(k.weight));
  kontrol("Viyana: iç gözlem skoru 85", k.score === 85, String(k.score));
  kontrol("Viyana: Q40 iç severity cap tetiklemiyor", k.intensityCapped === false, String(k.intensityCapped));
  kontrol("Viyana: baseline 27 -> observed 37", R.birlestir(27, k, a).value === 37,
    JSON.stringify(R.birlestir(27, k, a)));
  kontrol("Viyana: hero kanıtı satellite_wet", h && h.kind === "satellite_wet", h && h.kind);
  kontrol("Viyana: hero kanıt şiddeti moderate", h && h.siddet === "moderate", h && h.siddet);
  kontrol("Viyana: 9/9 uzamsal destekli", h && h.uzamsalDestek === true,
    String(h && h.uzamsalDestek));
  kontrol("Viyana: hero kanıt seviyesi B", h && h.seviye === "B", h && h.seviye);
}

/* ==========================================================================
 * 2) NEARBY_WET SÖZLEŞMESİ
 *
 * "Yakın çevrede yağış alanı var; konumda ölçülmedi" MEŞRU bir hero metnidir.
 * "Bu konumda yağmur var" DEMEK DEĞİLDİR.
 *
 * Kalıcı invariant:
 *   · nearby bilgisi hero'da gösterilebilir       (rozet katmanı yapar)
 *   · doğrudan WET iddiası YAPAMAZ
 *   · strong/heavy iddiası YAPAMAZ
 *   · merkez koordinat için DRY oyu ÜRETMEZ
 * ========================================================================== */
{
  const nearby = {
    kaynak: "h40b", tur: "satellite", durum: "NEARBY_WET", mmSaat: 0, kalite: 43,
    yasDakika: 2, kapsam: "in_coverage",
    dogrudanTeyit: { durum: "DIRECT_NEARBY_WET", kaynaklar: [] },
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: false,
      islakNoktaSayisi: 1, cevreIslakOrani: 1 / 9, komsulukKm: 25 }
  };
  const a = R.adaptor(nearby);
  const k = R.deneyselKatki(a, 0);

  // EN KRİTİK: wet === null. `false` olsaydı bu bir KURU OYU olurdu ve
  // merkez koordinat için "yağış yok" hükmü üretirdi.
  kontrol("NEARBY_WET: wet === null (ne ıslak ne kuru oyu)", a.wet === null, String(a.wet));
  kontrol("NEARBY_WET: nearbyWet bayrağı açık", a.nearbyWet === true, String(a.nearbyWet));
  kontrol("NEARBY_WET: karar ağırlığı 0", k.weight === 0, String(k.weight));
  kontrol("NEARBY_WET: kullanılabilir değil, gerekçesi kayıtlı",
    k.usable === false && k.reason === "nearby_wet", JSON.stringify({ u: k.usable, r: k.reason }));

  // Baseline'ı HİÇBİR yöne oynatmaz.
  for (const taban of [20, 55, 78]) {
    const b = R.birlestir(taban, k, a);
    kontrol(`NEARBY_WET: baseline ${taban} değişmiyor`, b.value === taban, JSON.stringify(b));
  }

  // Şiddet yükseltemez: hero çözücüsü tek başına yağış iddiası üretmez.
  const h = R.heroKanitiniCoz(a, { modelPrecipMm: 0, externalOccurrence: false, externalNearby: false });
  kontrol("NEARBY_WET: tek başına doğrudan yağış hero'su ÜRETMEZ",
    h === null || h.nearbyOnly === true, JSON.stringify(h));
  if (h) {
    kontrol("NEARBY_WET: strong/heavy şiddet iddiası yok",
      h.siddet !== "heavy" && h.siddet !== "strong", String(h.siddet));
  }
}

/* ==========================================================================
 * 3) THUNDER SÖZLEŞMESİ
 *
 * Radar veya uydu yağışının pozitif olması THUNDERSTORM KANITI DEĞİLDİR.
 * "Gök Gürültülü" için bağımsız destek gerekir: geçerli yıldırım gözlemi
 * veya güvenilir thunderstorm weather code. Şiddet ve thunder AYRI EKSENDİR.
 *
 * Bu, karar akışının index.html'deki yapısına dair bir sözleşmedir; motorun
 * gözlem çıktısı hiçbir yerde thunder'a terfi ettirilemez.
 * ========================================================================== */
{
  // (a) Motor tarafı: gözlem çözücüsü hiçbir girdide thunder semantiği üretmez.
  const vakalar = [
    { ad: "A radar kuvvetli", v: { kaynak: "dwd", tur: "radar", durum: "WET", mmSaat: 18, kalite: null, yasDakika: 1,
        kapsam: "in_coverage", uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 9, cevreIslakOrani: 1 } } },
    { ad: "B uydu kuvvetli", v: { kaynak: "h40b", tur: "satellite", durum: "WET", mmSaat: 22, kalite: 90, yasDakika: 1,
        kapsam: "in_coverage", uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 9, cevreIslakOrani: 1 } } }
  ];
  for (const c of vakalar) {
    const h = R.heroKanitiniCoz(R.adaptor(c.v), { modelPrecipMm: 5 });
    const metin = JSON.stringify(h || {});
    kontrol(`Thunder: "${c.ad}" gözlemi thunder/şimşek semantiği üretmiyor`,
      !/thunder|simsek|şimşek|lightning|gurultu|gürültü/i.test(metin), metin.slice(0, 120));
  }

  // (b) Karar akışı tarafı: thunder bayrakları gözlemden TÜRETİLMEMELİ.
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const satir = ad => {
    const m = html.match(new RegExp("^\\s*const " + ad + "\\s*=.*$", "m"));
    return m ? m[0] : "";
  };
  for (const bayrak of ["thunderstormLikely", "directThunderSolid", "thunderNearbyOnly"]) {
    const s = satir(bayrak);
    kontrol(`Thunder: ${bayrak} tanımı bulundu`, s.length > 0, bayrak);
    kontrol(`Thunder: ${bayrak} yağış gözleminden (gozlemHero/precipObservation) türetilmiyor`,
      !/gozlemHero|precipObservation/.test(s), s.trim().slice(0, 140));
  }
}

if (bulgular.length) {
  console.error(`\nGÖZLEM SÖZLEŞMELERİ: ${gecen} geçen / ${bulgular.length} BULGU\n`);
  bulgular.forEach(b => console.error("  ✗ " + b));
  process.exit(1);
}
console.log(`v10.7.71 gözlem sözleşmeleri (Çayeli + Erzurum + Viyana + NEARBY_WET + thunder): PASS (${gecen} kontrol, 0 bulgu)`);
