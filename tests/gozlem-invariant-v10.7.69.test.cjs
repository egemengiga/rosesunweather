/*
 * GÖZLEM MİMARİSİ INVARIANT KAPISI — v10.7.69
 *
 * Bu dosya "eşik doğru mu" değil, "mimari sözleşme bozuldu mu" diye sorar.
 * Buradaki her madde sahada ÖLÇÜLMÜŞ bir hatadan doğdu:
 *
 *   Göteborg 30.08.2026 — ıslak gözlem kararı %78'den %73'e DÜŞÜRDÜ
 *   Chicago  30.08.2026 — ECCC 8.6 mm/sa yağış varken hero "Overcast"
 *   Londra   29.08.2026 — merkez piksel kuru, çevredeki 25 noktanın 14'ü ıslak
 *   Çilehane 30.08.2026 — H40B ~10 mm/sa fakat Q34 (düşük güven)
 *   Paris    29.08.2026 — H40B kuru derken wttr "Light rain shower"
 *
 * Bir invariant kırılırsa deploy DURUR. Eşik ayarı bu dosyayı geçemez.
 */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../reality-precip.js");

const kok = path.resolve(__dirname, "..");
let gecen = 0;
const bulgular = [];

function kontrol(ad, kosul, ayrinti) {
  if (kosul) { gecen++; return; }
  bulgular.push(`${ad}${ayrinti ? " -> " + ayrinti : ""}`);
}

function gozlem(o) {
  return Object.assign({ kapsam: true, yasDakika: 5 }, o);
}
function zincir(ham, baseline, ufuk) {
  const a = R.adaptor(gozlem(ham));
  const k = R.deneyselKatki(a, ufuk === undefined ? 0 : ufuk);
  const b = R.birlestir(baseline, k, a);
  return { a, k, b };
}

/* ---------------------------------------------------------------------------
 * TEST 1 — Islak gözlem baseline yağış skorunu DÜŞÜREMEZ.
 * Göteborg vakası: 0.1 mm/sa ıslak, baseline %78. Eski motor %73 üretiyordu.
 * ------------------------------------------------------------------------- */
{
  const senaryolar = [
    { ad: "Göteborg zayıf ıslak", ham: { kaynak: "h40b", durum: "WET", mmSaat: 0.1, kalite: 41 }, base: 78 },
    { ad: "yüksek baseline + trace", ham: { kaynak: "h40b", durum: "WET", mmSaat: 0.05, kalite: 90 }, base: 95 },
    { ad: "orta baseline + light", ham: { kaynak: "eccc", durum: "WET", mmSaat: 1.0, kalite: null }, base: 70 },
    { ad: "yer ölçümü zayıf ıslak", ham: { kaynak: "amedas", durum: "WET", mmSaat: 0.2, kalite: null }, base: 88 }
  ];
  for (const s of senaryolar) {
    const { b } = zincir(s.ham, s.base);
    kontrol(`TEST1 ${s.ad}: ıslak gözlem kararı düşüremez`,
      b.value >= s.base, `baseline=${s.base} sonuc=${b.value}`);
  }
  // Karşı kontrol: ıslak gözlem yukarı çekebilmeli (kısıt her şeyi dondurmasın)
  const yukari = zincir({ kaynak: "eccc", durum: "WET", mmSaat: 8.6, kalite: null }, 40);
  kontrol("TEST1 karşı kontrol: güçlü ıslak radar kararı YUKARI çekebilmeli",
    yukari.b.value > 40, `sonuc=${yukari.b.value}`);
}

/* ---------------------------------------------------------------------------
 * TEST 2 — Taze doğrudan radar ISLAK iken "kuru" semantiği üretilemez.
 * Chicago vakası. Motor katmanında karşılığı: A seviyesi taze ıslak gözlem
 * kullanılabilir katkı üretmeli ve wet=true taşımalı.
 * ------------------------------------------------------------------------- */
{
  const { a, k, b } = zincir({ kaynak: "eccc", durum: "WET", mmSaat: 8.6, kalite: null, yasDakika: 5 }, 72);
  kontrol("TEST2 Chicago: adaptör wet=true", a.wet === true, `wet=${a.wet}`);
  kontrol("TEST2 Chicago: A seviyesi kanıt", a.evidenceLevel === "A", `seviye=${a.evidenceLevel}`);
  kontrol("TEST2 Chicago: şiddet heavy", a.intensityClass === "heavy", `${a.intensityClass}`);
  kontrol("TEST2 Chicago: katkı kullanılabilir", k.usable === true && k.weight > 0, `w=${k.weight}`);
  kontrol("TEST2 Chicago: karar yukarı gitmeli", b.value > 72, `sonuc=${b.value}`);
}

/* ---------------------------------------------------------------------------
 * TEST 3 — "Gözlem yok" ASLA kuru oyu üretmez.
 * ------------------------------------------------------------------------- */
{
  const durumlar = ["UNKNOWN", "OUT_OF_COVERAGE", "SOURCE_ERROR", "STALE", "no_source"];
  for (const d of durumlar) {
    const { a, k, b } = zincir({ kaynak: "h40b", durum: d, mmSaat: null, kalite: null }, 60);
    kontrol(`TEST3 ${d}: wet null olmalı (false DEĞİL)`, a.wet === null, `wet=${a.wet}`);
    kontrol(`TEST3 ${d}: ağırlık 0 olmalı`, k.weight === 0, `w=${k.weight}`);
    kontrol(`TEST3 ${d}: baseline değişmemeli`, b.value === 60, `sonuc=${b.value}`);
  }
  kontrol("TEST3 null girdi çökmemeli", R.adaptor(null).status === "no_source");
}

/* ---------------------------------------------------------------------------
 * TEST 4 — Merkez kuru + çevre ıslak, DRY-CONFIRMED üretmez.
 * Londra vakası.
 * ------------------------------------------------------------------------- */
{
  const ozet = R._uzamsalOzet([
    { merkez: true, gecerli: true, islak: false, mmSaat: 0 },
    { merkez: false, gecerli: true, islak: true, mmSaat: 0.9 },
    { merkez: false, gecerli: true, islak: true, mmSaat: 0.4 },
    { merkez: false, gecerli: true, islak: false, mmSaat: 0 }
  ]);
  const durum = R._durumTuret(ozet);
  kontrol("TEST4 merkez kuru + çevre ıslak -> NEARBY_WET", durum === "NEARBY_WET", durum);

  const { a, k, b } = zincir({ kaynak: "h40b", durum: "NEARBY_WET", mmSaat: 0, kalite: 43, uzamsal: ozet }, 66);
  kontrol("TEST4 NEARBY_WET: wet null (kuru teyidi DEĞİL)", a.wet === null, `wet=${a.wet}`);
  kontrol("TEST4 NEARBY_WET: kuru oyu yok, ağırlık 0", k.weight === 0, `w=${k.weight}`);
  kontrol("TEST4 NEARBY_WET: baseline korunur", b.value === 66, `sonuc=${b.value}`);
  kontrol("TEST4 NEARBY_WET: uzamsal kanıt taşınır", !!a.spatial && a.spatial.islakNoktaSayisi === 2,
    JSON.stringify(a.spatial && a.spatial.islakNoktaSayisi));

  // Tamamen kuru komşuluk gerçekten DRY vermeli (kısıt her şeyi bulanıklaştırmasın)
  const kuruOzet = R._uzamsalOzet([
    { merkez: true, gecerli: true, islak: false, mmSaat: 0 },
    { merkez: false, gecerli: true, islak: false, mmSaat: 0 }
  ]);
  kontrol("TEST4 karşı kontrol: tümü kuru -> DRY", R._durumTuret(kuruOzet) === "DRY", R._durumTuret(kuruOzet));
  // Merkez ıslaksa WET
  const islakOzet = R._uzamsalOzet([{ merkez: true, gecerli: true, islak: true, mmSaat: 2 }]);
  kontrol("TEST4 karşı kontrol: merkez ıslak -> WET", R._durumTuret(islakOzet) === "WET", R._durumTuret(islakOzet));
}

/* ---------------------------------------------------------------------------
 * TEST 5 — Bayat gözlem karara KATILMAZ.
 * ------------------------------------------------------------------------- */
{
  const { a, k, b } = zincir({ kaynak: "eccc", durum: "WET", mmSaat: 9, kalite: null, yasDakika: 90 }, 50);
  kontrol("TEST5 bayat: status stale", a.status === "stale", a.status);
  kontrol("TEST5 bayat: wet null", a.wet === null, `wet=${a.wet}`);
  kontrol("TEST5 bayat: ağırlık 0", k.weight === 0, `w=${k.weight}`);
  kontrol("TEST5 bayat: karar değişmez", b.value === 50, `sonuc=${b.value}`);
  kontrol("TEST5 bayat: ölçüm yine de görünür", a.rainRateMmH === 9, `mm=${a.rainRateMmH}`);
}

/* ---------------------------------------------------------------------------
 * TEST 6 — Düşük kaliteli UYDU, yer radarı yetkisi kazanamaz.
 * Çilehane vakası: H40B ~10 mm/sa fakat Q34.
 * ------------------------------------------------------------------------- */
{
  const uydu = zincir({ kaynak: "h40b", durum: "WET", mmSaat: 10, kalite: 34 }, 40);
  const radar = zincir({ kaynak: "eccc", durum: "WET", mmSaat: 10, kalite: null }, 40);
  kontrol("TEST6 Çilehane: düşük kalite uydu şiddeti kısıtlanmalı",
    uydu.k.intensityCapped === true && uydu.k.score <= 65, `skor=${uydu.k.score}`);
  kontrol("TEST6 uydu ağırlığı radardan KÜÇÜK olmalı",
    uydu.k.weight < radar.k.weight, `uydu=${uydu.k.weight} radar=${radar.k.weight}`);
  kontrol("TEST6 aynı mm/sa'da radar daha yüksek karar üretmeli",
    radar.b.value > uydu.b.value, `radar=${radar.b.value} uydu=${uydu.b.value}`);
  // Yer gerçeği şiddet kısıtına tabi DEĞİL
  kontrol("TEST6 A seviyesi şiddet kısıtına tabi olmamalı",
    radar.k.intensityCapped !== true, `capped=${radar.k.intensityCapped}`);
  // Geçersiz kalite tamamen karar dışı
  const gecersiz = zincir({ kaynak: "h40b", durum: "WET", mmSaat: 10, kalite: 5 }, 40);
  kontrol("TEST6 Q<20 karara alınmaz", gecersiz.k.weight === 0 && gecersiz.b.value === 40,
    `w=${gecersiz.k.weight} sonuc=${gecersiz.b.value}`);
}

/* ---------------------------------------------------------------------------
 * TEST 7 — H63 (kalite bilinmiyor, mm/sa yok) yüksek güven sayılmaz.
 * ------------------------------------------------------------------------- */
{
  const h63 = zincir({ kaynak: "h63", durum: "WET", mmSaat: null, yalnizOlusum: true, kalite: null }, 34);
  const h40b = zincir({ kaynak: "h40b", durum: "WET", mmSaat: 5, kalite: 90 }, 34);
  kontrol("TEST7 H63: mm/sa uydurulmamalı", h63.a.rainRateMmH === null, `mm=${h63.a.rainRateMmH}`);
  kontrol("TEST7 H63: şiddet sınıfı 'unknown'", h63.a.intensityClass === "unknown", `${h63.a.intensityClass}`);
  kontrol("TEST7 H63: occurrenceOnly işaretli", h63.a.occurrenceOnly === true);
  kontrol("TEST7 H63 ağırlığı sayısal+yüksek kaliteli kaynaktan küçük olmalı",
    h63.k.weight < h40b.k.weight, `h63=${h63.k.weight} h40b=${h40b.k.weight}`);
  kontrol("TEST7 H63 tam güven (1.0) almamalı", h63.k.qualityFactor < 1, `kf=${h63.k.qualityFactor}`);
}

/* ---------------------------------------------------------------------------
 * TEST 8 — Yer gözlemi (AMeDAS) A seviyesi kanıttır ve görünür olmalıdır.
 * Miyako vakası.
 * ------------------------------------------------------------------------- */
{
  const { a, k, b } = zincir({ kaynak: "amedas", durum: "WET", mmSaat: 1.0, kalite: null, yasDakika: 6 }, 55);
  kontrol("TEST8 AMeDAS: A seviyesi", a.evidenceLevel === "A", a.evidenceLevel);
  kontrol("TEST8 AMeDAS: sourceType ground", a.sourceType === "ground", a.sourceType);
  kontrol("TEST8 AMeDAS: radar diye etiketlenmemeli", a.sourceType !== "radar");
  kontrol("TEST8 AMeDAS: karar yukarı", b.value > 55, `sonuc=${b.value}`);
  kontrol("TEST8 AMeDAS: sağlayıcı etiketi taşınır",
    typeof a.providerLabel === "string" && /AMeDAS/i.test(a.providerLabel), a.providerLabel);
  // Tokyo: kuru yer ölçümü yağmur uydurmamalı
  const tokyo = zincir({ kaynak: "amedas", durum: "DRY", mmSaat: 0, kalite: null, yasDakika: 6 }, 20);
  kontrol("TEST8 Tokyo: kuru yer ölçümü yağış üretmez", tokyo.b.value <= 20, `sonuc=${tokyo.b.value}`);
  kontrol("TEST8 Tokyo: wet açıkça false", tokyo.a.wet === false, `wet=${tokyo.a.wet}`);
}

/* ---------------------------------------------------------------------------
 * TEST 9 — Kanıt hiyerarşisi tutarlı: A > B > C > D.
 * ------------------------------------------------------------------------- */
{
  const t = R.SEVIYE_TAVANI;
  kontrol("TEST9 A tavanı B'den büyük", t.A > t.B, `A=${t.A} B=${t.B}`);
  kontrol("TEST9 B tavanı C'den büyük", t.B > t.C, `B=${t.B} C=${t.C}`);
  kontrol("TEST9 D (tahmin) gözlem ağırlığı almaz", t.D === 0, `D=${t.D}`);
  // Router: Japonya'da yer ölçümü uydudan ÖNCE denenmeli
  const jp = R._sira(39.64, 141.95);
  kontrol("TEST9 Japonya'da en az bir kaynak", jp.length >= 1, `n=${jp.length}`);
  const jpIlk = R._okuAmedas;
  kontrol("TEST9 Japonya'da ilk kaynak AMeDAS (A seviyesi)", jp[0] === jpIlk, "ilk kaynak AMeDAS değil");
  /* Kuzey Amerika'da A seviyesi radar birincil olmalı.
   * v10.7.69'un ilk turunda bu kilit "ilk kaynak ECCC" diyordu; MRMS eklenince
   * (dar kapsamalı ulusal ağ önce gelir kuralı) ECCC ikinciye düştü. Kilit
   * kaynağın ADINA değil YETKİSİNE bağlandı. */
  const na = R._sira(41.88, -87.63);
  kontrol("TEST9 Kuzey Amerika'da ilk kaynak A seviyesi radar",
    na[0] === R._okuMrms || na[0] === R._okuEccc, "ilk kaynak A seviyesi radar değil");
  kontrol("TEST9 Kuzey Amerika'da her iki radar da sırada",
    na.includes(R._okuMrms) && na.includes(R._okuEccc), "radar kaynaklarından biri eksik");
  // Ufuk: gözlem ileri saatlere taşınmaz
  const uzak = zincir({ kaynak: "eccc", durum: "WET", mmSaat: 8, kalite: null }, 50, 3);
  kontrol("TEST9 uzak ufukta gözlem karara girmez", uzak.k.weight === 0 && uzak.k.reason === "horizon",
    `w=${uzak.k.weight} neden=${uzak.k.reason}`);
}

/* ---------------------------------------------------------------------------
 * TEST 9b — AMeDAS ZAMAN SEMANTİĞİ (Web GPT denetimi, 30.08.2026)
 *
 * `precipitation1h` son bir saatte BİRİKEN miktardır; H40B/ECCC ise ANLIK hız
 * verir. Ölçüm (1284 istasyon): 1 saatte yağış bildiren 50 istasyonun 39'unda
 * son 10 dakikada yağış YOKTU — %78 ayrışma. Bu yüzden "şu an yağıyor" hükmü
 * yalnız `precipitation10m`'den kurulabilir.
 * ------------------------------------------------------------------------- */
{
  // Anlık ölçüm varsa mm/sa'ya ölçeklenmeli (10 dk birikimi × 6)
  const anlik = zincir({
    kaynak: "amedas", durum: "WET", mmSaat: 3.0, kalite: null, yasDakika: 6,
    uzamsal: { olcumPenceresi: "10dk", ornekSayisi: 5, islakNoktaSayisi: 2 }
  }, 40);
  kontrol("TEST9b anlık pencereli AMeDAS karara girer",
    anlik.k.weight > 0 && anlik.a.wet === true, `w=${anlik.k.weight}`);

  // Yalnız 1 saatlik birikim varsa "şu an yağıyor" DENMEZ -> UNKNOWN
  const sadeceSaatlik = zincir({
    kaynak: "amedas", durum: "UNKNOWN", mmSaat: null, kalite: null, yasDakika: 6,
    neden: "yalnız 1 saatlik birikim var; anlık hüküm verilemez",
    uzamsal: { olcumPenceresi: "1sa", sonSaatMm: 2 }
  }, 40);
  kontrol("TEST9b yalnız 1 saatlik birikim ıslak oyu ÜRETMEZ",
    sadeceSaatlik.a.wet === null && sadeceSaatlik.k.weight === 0,
    `wet=${sadeceSaatlik.a.wet} w=${sadeceSaatlik.k.weight}`);
  kontrol("TEST9b yalnız 1 saatlik birikimde baseline korunur",
    sadeceSaatlik.b.value === 40, `sonuc=${sadeceSaatlik.b.value}`);

  // Yakın geçmişte yağış varken kuru oyu ZAYIFLAR
  const zayifKuru = zincir({
    kaynak: "amedas", durum: "DRY", mmSaat: 0, kalite: null, yasDakika: 6,
    kuruOyuZayif: true, uzamsal: { olcumPenceresi: "10dk", yakinGecmisIslakNokta: 3 }
  }, 60);
  const tamKuru = zincir({
    kaynak: "amedas", durum: "DRY", mmSaat: 0, kalite: null, yasDakika: 6,
    uzamsal: { olcumPenceresi: "10dk", yakinGecmisIslakNokta: 0 }
  }, 60);
  kontrol("TEST9b yakın geçmişte yağış varsa kuru oyu zayıflar",
    zayifKuru.k.weight < tamKuru.k.weight && zayifKuru.k.weakDry === true,
    `zayif=${zayifKuru.k.weight} tam=${tamKuru.k.weight}`);
  kontrol("TEST9b zayıf kuru yine de kararı yukarı ÇIKARMAZ",
    zayifKuru.b.value <= 60, `sonuc=${zayifKuru.b.value}`);
  kontrol("TEST9b zayıf kuru, tam kurudan daha AZ düşürür",
    zayifKuru.b.value >= tamKuru.b.value, `zayif=${zayifKuru.b.value} tam=${tamKuru.b.value}`);
}

/* ---------------------------------------------------------------------------
 * TEST 9c — MRMS "yalnız pozitif" sözleşmesi (30.08.2026)
 *
 * MRMS bir CONUS mozaiğidir ve Kanada içlerini kapsamaz; oradaki `Band1 = 0`
 * "yağış yok" değil "kapsamıyorum" olabilir (Toronto/Vancouver/Montreal'de
 * ölçüldü). Bu yüzden sıfır eko HÜKÜM SAYILMAZ. MRMS yalnız ECCC'nin
 * kaçırdığını yakalar (ölçülen: 42°N/90°B'de MRMS 24 dBZ, ECCC "Undetected").
 * ------------------------------------------------------------------------- */
{
  const tanim = R.SAGLAYICILAR.mrms;
  kontrol("TEST9c MRMS tanımlı ve A seviyesi radar",
    !!tanim && tanim.seviye === "A" && tanim.tur === "radar", JSON.stringify(tanim && tanim.seviye));
  kontrol("TEST9c MRMS 'yalnız pozitif' işaretli", tanim && tanim.yalnizPozitif === true,
    `yalnizPozitif=${tanim && tanim.yalnizPozitif}`);

  // dBZ -> mm/sa dönüşümü Marshall–Palmer ile tutarlı olmalı
  kontrol("TEST9c dBZ 0 -> 0 mm/sa (eşik altı)", R._dbzToMmSaat(0) === 0, `${R._dbzToMmSaat(0)}`);
  const m20 = R._dbzToMmSaat(20), m40 = R._dbzToMmSaat(40);
  kontrol("TEST9c dBZ 20 ~ 0.6-0.7 mm/sa", m20 > 0.55 && m20 < 0.75, `${m20}`);
  kontrol("TEST9c dBZ 40 ~ 11-12 mm/sa", m40 > 10.5 && m40 < 12.5, `${m40}`);
  kontrol("TEST9c dönüşüm monoton artmalı",
    R._dbzToMmSaat(20) < R._dbzToMmSaat(30) && R._dbzToMmSaat(30) < R._dbzToMmSaat(40), "monoton değil");

  // Kuzey Amerika'da MRMS, ECCC'den ÖNCE denenmeli (dar kapsama = yerel yetki)
  const na = R._sira(41.88, -87.63);
  kontrol("TEST9c Kuzey Amerika'da ilk kaynak MRMS", na[0] === R._okuMrms, "ilk kaynak MRMS değil");
  kontrol("TEST9c ECCC yedek olarak sırada kalmalı", na.includes(R._okuEccc), "ECCC sırada yok");
}

/* ---------------------------------------------------------------------------
 * TEST 9d — HERO GÖZLEM YETKİSİ kod sözleşmesi (Artvin undercall, 30.08.2026)
 *
 * Hero rozeti eklendi ama hero CÜMLESİ gözlemden beslenmiyordu: Artvin'de
 * H40B 0.7 mm/sa + çevrede 8/9 ıslak varken hero "Kapalı / Çok Bulutlu"
 * diyordu. Kanıt hiyerarşisi hero'ya bağlandı; B seviyesi "kuvvetli yağmur"
 * DEDİRTEMEZ.
 * ------------------------------------------------------------------------- */
{
  const idx = fs.readFileSync(path.join(kok, "index.html"), "utf8");
  kontrol("TEST9d hero gözlem yetkisi tanımlı", /const\s+gozlemHero\s*=/.test(idx));
  kontrol("TEST9d gözlem kanıt ailesine katılıyor",
    /gozlemHero\?\.solid\s*===\s*true/.test(idx),
    "currentRainSolidEvidence yalnız solid gozlemHero kullanmıyor");
  kontrol("TEST9d hero yetkisi fail-closed bayrağa bağlı",
    /gozlemHero\s*=\s*\(\(\)\s*=>\s*\{[\s\S]{0,200}precipObservationExperimentalEnabled\(\)/.test(idx),
    "bayrak kontrolü yok");
  // B seviyesi yetkisi artık modüldeki tek saf çözümleyiciden gelir; index
  // kaynak adına/eşiğe ikinci kez bakmamalıdır.
  kontrol("TEST9d B seviyesi destek şartı tek çözümleyiciye bağlı",
    /api\.heroKanitiniCoz\(a,\s*\{/.test(idx) && typeof R.heroKanitiniCoz === "function",
    "heroKanitiniCoz ürün yoluna bağlı değil");
  // "Şu an yağış var" YALNIZ A seviyesi + moderate/heavy ile üretilebilir
  kontrol("TEST9d kuvvetli hero yalnız A seviyesinde",
    /const\s+directStrong\s*=\s*gozlemHero\.seviye\s*===\s*"A"[\s\S]{0,220}if\s*\(directStrong\)[\s\S]{0,260}text:\s*gozlemHero\.siddet\s*===\s*"heavy"\s*\?\s*"Kuvvetli Yağmur"\s*:\s*"Şu an yağış var"/.test(idx),
    "kuvvetli hero A seviyesine bağlı değil");
  kontrol("TEST9d B seviyesinde şiddet yükseltilmediği kullanıcıya söylenir",
    idx.includes("Uydu kestirimi olduğu için şiddet yükseltilmedi."), "gerekçe metni yok");
  // i18n: yeni hero metinleri EN ve DE sözlüklerinde olmalı
  for (const m of ["Yer radarı", "Yer istasyonu ölçümü", "konumda yağış bildiriyor",
                   "çevredeki noktaların çoğu da yağışlı", "Ölçülen şiddet hafif düzeyde."]) {
    const n = (idx.match(new RegExp('"' + m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '":', "g")) || []).length;
    kontrol(`TEST9d i18n girdisi EN+DE var: "${m.slice(0, 28)}"`, n >= 2, `girdi sayısı=${n}`);
  }
}

/* ---------------------------------------------------------------------------
 * TEST 10 — maintainer: single active guarded adapter, no inline legacy requests.
 * ------------------------------------------------------------------------- */
{
  const precip = fs.readFileSync(path.join(kok, "reality-precip.js"), "utf8");
  const idx = fs.readFileSync(path.join(kok, "index.html"), "utf8");
  const otomatikIstek = /(?:fetch|tileLayer|XMLHttpRequest|src\s*=)[^\n]{0,200}rainviewer/i;
  kontrol("TEST10 reality-precip.js otomatik RainViewer isteği yok", !otomatikIstek.test(precip));
  const script = /<script src="\.\/rainviewer\.js\?v=10\.\d+\.\d+"><\/script>/g;
  kontrol("TEST10 exactly one active guarded adapter; no inline legacy request",
    (idx.match(script) || []).length === 1 && /name="gh-precip-decision" content="active"/.test(idx)
      && !otomatikIstek.test(idx.replace(script, '')));
  kontrol("TEST10 api.rainviewer.com referansı yok",
    !/api\.rainviewer\.com/i.test(precip) && !/api\.rainviewer\.com/i.test(idx));
  kontrol("TEST10 tilecache.rainviewer.com referansı yok",
    !/tilecache\.rainviewer\.com/i.test(precip) && !/tilecache\.rainviewer\.com/i.test(idx));
}

/* ---------------------------------------------------------------------------
 * NEGATİF KONTROL — invariantlar gerçekten koruyor mu?
 * Monotonluk kısıtı kaldırılmış bir kopyada Göteborg vakası düşmeli.
 * ------------------------------------------------------------------------- */
{
  const a = R.adaptor(gozlem({ kaynak: "h40b", durum: "WET", mmSaat: 0.1, kalite: 41 }));
  const k = R.deneyselKatki(a, 0);
  const kisitsiz = Math.round(78 * (1 - k.weight) + k.score * k.weight);
  kontrol("NEGATİF: kısıtsız formül gerçekten düşürüyor olmalı (kısıt anlamlı)",
    kisitsiz < 78, `kisitsiz=${kisitsiz}`);
  const kisitli = R.birlestir(78, k, a).value;
  kontrol("NEGATİF: kısıtlı sonuç kısıtsızdan büyük olmalı",
    kisitli > kisitsiz, `kisitli=${kisitli} kisitsiz=${kisitsiz}`);
}

// --- Sonuç -----------------------------------------------------------------
if (bulgular.length) {
  console.error(`\nGÖZLEM INVARIANT KAPISI: ${gecen} geçen / ${bulgular.length} BULGU\n`);
  bulgular.forEach(b => console.error("  ✗ " + b));
  process.exit(1);
}
console.log(`v10.7.69 gözlem invariant kapısı: PASS (${gecen} kontrol, 0 bulgu)`);
assert.ok(gecen > 50, "beklenenden az kontrol koştu");
