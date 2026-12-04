// v10.7.61 — Semantik metrik tonu eşik, birim ve sözleşme testleri.
//
// Amaç: renk kararının DAİMA kanonik ham değerden (°C, km/h, mm, %, hPa/3sa)
// üretildiğini ve görüntülenen °F/mph metninden bağımsız olduğunu kilitlemek.
// Bu dosya meteorolojik karar motorunu test etmez; yalnız görsel sınıflandırmayı.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = process.env.GH_INDEX_HTML_PATH || path.resolve(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const START = '// ===== v10.7.61 SEMANTIK METRIK TONU — BASLANGIC =====';
const END = '// ===== v10.7.61 SEMANTIK METRIK TONU — BITIS =====';
const start = html.indexOf(START);
const end = html.indexOf(END, start);
assert.ok(start >= 0 && end > start, 'v10.7.61 metric tone engine block missing from index.html');

// v10.7.62: UV tonu artık hero etiketiyle aynı kaynaktan (uvRiskBandLabel)
// beslendiği için o yardımcı da bağlama alınır.
const uvStart = html.indexOf('function uvRiskBandLabel(uv)');
const uvEnd = html.indexOf('function cloudConditionFromCover', uvStart);
assert.ok(uvStart >= 0 && uvEnd > uvStart, 'uvRiskBandLabel helper missing from index.html');

const context = {
  isValidNumber(v) {
    return v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
  }
};
vm.createContext(context);
vm.runInContext(`${html.slice(uvStart, uvEnd)}\nthis.uvRiskBandLabel = uvRiskBandLabel;`, context);
vm.runInContext(
  `${html.slice(start, end)}
   this.classifyMetricTone = classifyMetricTone;
   this.METRIC_TONE_PALETTE = METRIC_TONE_PALETTE;
   this.METRIC_TONE_SCALES = METRIC_TONE_SCALES;
   this.UV_TONE_BY_BAND = UV_TONE_BY_BAND;`,
  context
);

const classify = context.classifyMetricTone;
const tone = (kind, value, ctx) => classify(kind, value, ctx).tone;
const severity = (kind, value, ctx) => classify(kind, value, ctx).severity;

// ---------------------------------------------------------------------------
// 1. Sıcaklık: her bandın altı / tam sınırı / üstü
// ---------------------------------------------------------------------------
const temperatureCases = [
  [-40, 'ice'], [-10.1, 'ice'], [-10, 'ice'],
  [-9.9, 'blue'], [-9, 'blue'], [0, 'blue'], [4, 'blue'],
  [4.1, 'cyan'], [5, 'cyan'], [12, 'cyan'],
  [12.1, 'teal'], [13, 'teal'], [17, 'teal'],
  [17.1, 'green'], [18, 'green'], [23, 'green'], [25, 'green'],
  [25.1, 'amber'], [26, 'amber'], [29, 'amber'],
  [29.1, 'orange'], [30, 'orange'], [34, 'orange'],
  [34.1, 'red'], [35, 'red'], [39, 'red'],
  [39.1, 'fuchsia'], [40, 'fuchsia'], [55, 'fuchsia']
];
for (const [value, expected] of temperatureCases) {
  assert.equal(tone('temperature', value), expected, `temperature ${value} -> ${expected}`);
  // Hissedilen sıcaklık aynı ölçeği kullanır, ayrı ham değerle sınıflanır.
  assert.equal(tone('feels', value), expected, `feels ${value} -> ${expected}`);
}

// Kullanıcının verdiği örnekler: 23 yeşil, 26 turuncuya dönen amber, 30 kırmızıya
// yakın turuncu, 4 mavi, eksi dereceler buz beyazı.
assert.equal(tone('temperature', 23), 'green');
assert.equal(tone('temperature', 26), 'amber');
assert.equal(tone('temperature', 30), 'orange');
assert.equal(tone('temperature', 4), 'blue');
assert.equal(tone('temperature', -12), 'ice');

// ---------------------------------------------------------------------------
// 2. Rüzgâr ve hamle: km/h Beaufort mantığı
// ---------------------------------------------------------------------------
const windCases = [
  [0, 'green'], [11, 'green'],
  [11.1, 'teal'], [28, 'teal'],
  [28.1, 'yellow'], [38, 'yellow'],
  [38.1, 'amber'], [49, 'amber'],
  [49.1, 'orange'], [61, 'orange'],
  [61.1, 'red'], [74, 'red'],
  [74.1, 'fuchsia'], [120, 'fuchsia']
];
for (const [value, expected] of windCases) {
  assert.equal(tone('wind', value), expected, `wind ${value} -> ${expected}`);
}

/* v10.7.95: HAMLE ARTIK SUREKLI RUZGAR OLCEGINI PAYLASMAZ.
 *
 * Eski sozlesme `tone('gust', v) === tone('wind', v)` idi. Fakat uygulamanin
 * kendi karar katmani hamleyi ayri esiklerle olcer (haftalik ozet 50/70;
 * hazard motoru 70/90/118). Paylasilan olcek yuzunden kart, uygulamanin kendi
 * uyarisindan bir-iki bant daha alarmci oluyordu.
 *
 * Yeni bant sinirlari kanonik hamle esikleriyle birebir hizalidir:
 * amber 50'de, orange 70'te, red 90'da, fuchsia 118'de baslar. */
const gustCases = [
  [0, 'green'], [14, 'green'],
  [14.1, 'teal'], [36, 'teal'],
  [36.1, 'yellow'], [49.9, 'yellow'],
  [50, 'amber'], [69.9, 'amber'],
  [70, 'orange'], [89.9, 'orange'],
  [90, 'red'], [117.9, 'red'],
  [118, 'fuchsia'], [130, 'fuchsia']
];
for (const [value, expected] of gustCases) {
  assert.equal(tone('gust', value), expected, `gust ${value} -> ${expected}`);
}

/* Bant sinirlari uygulamanin KENDI hamle karar esiklerine kilitlidir: haftalik
 * ozet (>=50, >=70) ve hazard motoru (>=70, >=90, >=118).
 *
 * DENETIM NOTU: ilk yamada ust sinirlar tamsayi (49/69/89/117) yazilmisti ve
 * `esik - 0,1` kontrolu HAKLI OLARAK kirmizi verdi — cunku 49,9 gibi degerler
 * uyari yokken zaten ust banda geciyordu. O an test `esik - 1`e gevsetilmisti;
 * Codex/Astra denetimi bunu yakaladi. Dogru cozum kodu duzeltmekti, yapildi.
 * Bu kontrol bilerek `0,1` hassasiyetindedir: saglayici hamleyi bir ondalikla
 * dondurur, dolayisiyla gercek veri granularitesi budur. Bir daha gevsetilmez. */
const gustBandStarts = [[50, 'amber'], [70, 'orange'], [90, 'red'], [118, 'fuchsia']];
for (const [threshold, expected] of gustBandStarts) {
  const alt = Number((threshold - 0.1).toFixed(1));
  const ust = Number((threshold + 0.1).toFixed(1));
  // t: esigin KENDISI yeni banda duser (uyari da tam burada tetiklenir)
  assert.equal(tone('gust', threshold), expected,
    `kanonik hamle esigi ${threshold} -> ${expected}`);
  // t-0,1: uyari henuz sessiz; renk de alt bantta kalmali
  assert.notEqual(tone('gust', alt), expected,
    `${alt} hala alt bantta kalmali (uyari esigi asilmadi)`);
  // t+0,1: bant degismeden surmeli
  assert.equal(tone('gust', ust), expected,
    `${ust} ayni bantta devam etmeli`);
}

// NEGATIF KONTROL: iki olcek gercekten ayristi. Ayni sayi surekli ruzgarda
// daha yuksek bir banda dusmelidir; esitlik donerse eski kusur geri gelmistir.
const severityOf = value => classify('gust', value).severity;
for (const kmh of [50, 62, 70, 90]) {
  assert.notEqual(
    tone('gust', kmh), tone('wind', kmh),
    `hamle ve surekli ruzgar ${kmh} km/sa'te ayni tonu vermemeli`
  );
  assert.ok(
    severityOf(kmh) < classify('wind', kmh).severity,
    `hamle ${kmh} km/sa surekli ruzgardan daha dusuk siddet almali`
  );
}

// ---------------------------------------------------------------------------
// 3. Yağış miktarı ve olasılığı — olasılıkta kırmızı aile kullanılmaz
// ---------------------------------------------------------------------------
assert.equal(tone('precip', 0), 'neutral');
assert.equal(tone('precip', 0.05), 'cyan');
assert.equal(tone('precip', 0.10), 'cyan');
assert.equal(tone('precip', 0.11), 'sky');
assert.equal(tone('precip', 1), 'sky');
assert.equal(tone('precip', 1.1), 'blue');
assert.equal(tone('precip', 4), 'blue');
assert.equal(tone('precip', 4.1), 'indigo');
assert.equal(tone('precip', 10), 'indigo');
assert.equal(tone('precip', 10.1), 'violet');

assert.equal(tone('precipProb', 0), 'neutral');
assert.equal(tone('precipProb', 19), 'neutral');
assert.equal(tone('precipProb', 20), 'cyan');
assert.equal(tone('precipProb', 39), 'cyan');
assert.equal(tone('precipProb', 40), 'sky');
assert.equal(tone('precipProb', 59), 'sky');
assert.equal(tone('precipProb', 60), 'blue');
assert.equal(tone('precipProb', 79), 'blue');
assert.equal(tone('precipProb', 80), 'indigo');
assert.equal(tone('precipProb', 100), 'indigo');

// %100 hafif çiseleme tehlike değildir: olasılık ölçeği sıcak/alarm renkleri
// üretmemelidir.
const forbiddenForProbability = new Set(['amber', 'orange', 'red', 'fuchsia']);
for (let p = 0; p <= 100; p++) {
  assert.ok(
    !forbiddenForProbability.has(tone('precipProb', p)),
    `precipProb ${p} must not use an alarm colour`
  );
}

// Seviye çizgisi yalnız olasılık kartında ve 0-100 aralığında üretilir.
assert.equal(classify('precipProb', 64).level, 64);
assert.equal(classify('precipProb', 140).level, 100);
assert.equal(classify('precipProb', -5).level, 0);
assert.equal(classify('precip', 3).level, null);
assert.equal(classify('temperature', 20).level, null);

// ---------------------------------------------------------------------------
// 4. Nem: iki yönlü ölçek, tek başına kırmızıya çıkmaz
// ---------------------------------------------------------------------------
const humidityCases = [
  [5, 'orange'], [19, 'orange'],
  [20, 'amber'], [29, 'amber'],
  [30, 'yellow'], [39, 'yellow'],
  [40, 'green'], [50, 'green'], [60, 'green'],
  [61, 'yellow'], [70, 'yellow'],
  [71, 'amber'], [80, 'amber'],
  [81, 'orange'], [100, 'orange']
];
for (const [value, expected] of humidityCases) {
  assert.equal(tone('humidity', value), expected, `humidity ${value} -> ${expected}`);
}
for (let h = 0; h <= 100; h++) {
  assert.notEqual(tone('humidity', h), 'red', 'humidity alone must never be red');
  assert.notEqual(tone('humidity', h), 'fuchsia', 'humidity alone must never be fuchsia');
}

// Yüksek nem + yüksek hissedilen sıcaklık şiddeti en fazla bir kademe artırır.
assert.equal(tone('humidity', 75), 'amber');
assert.equal(tone('humidity', 75, { feelsC: 34 }), 'orange');
assert.equal(severity('humidity', 75, { feelsC: 34 }), severity('humidity', 75) + 1);
// Nem eşiğinin altında (70) birleşim tetiklenmez.
assert.equal(tone('humidity', 65, { feelsC: 34 }), 'yellow');
assert.equal(tone('humidity', 70, { feelsC: 34 }), 'amber');
// Sınırın altındaki hissedilen sıcaklık yükseltme yapmaz.
assert.equal(tone('humidity', 75, { feelsC: 29.9 }), 'amber');
// Kuru taraf birleşimden etkilenmez.
assert.equal(tone('humidity', 25, { feelsC: 40 }), 'amber');

// ---------------------------------------------------------------------------
// 5. UV — resmî kategoriler
// ---------------------------------------------------------------------------
// v10.7.62: Sınırlar resmî WHO bantlarıdır (<3, 3–5.9, 6–7.9, 8–10.9, >=11) ve
// hero etiketiyle ortak kaynaktan gelir. Eski tamsayı eşikleri (<=2, <=5, <=7,
// <=10) ondalıklı her değerde kartı etiketten bir üst banda kaydırıyordu.
assert.equal(tone('uv', 0), 'green');
assert.equal(tone('uv', 2), 'green');
assert.equal(tone('uv', 2.1), 'green');
assert.equal(tone('uv', 2.9), 'green');
assert.equal(tone('uv', 3), 'yellow');
assert.equal(tone('uv', 5), 'yellow');
assert.equal(tone('uv', 5.1), 'yellow');
assert.equal(tone('uv', 5.9), 'yellow');
assert.equal(tone('uv', 6), 'orange');
assert.equal(tone('uv', 7), 'orange');
assert.equal(tone('uv', 7.9), 'orange');
assert.equal(tone('uv', 8), 'red');
assert.equal(tone('uv', 10), 'red');
assert.equal(tone('uv', 10.9), 'red');
assert.equal(tone('uv', 11), 'violet');
assert.equal(tone('uv', 13), 'violet');

// Kartın tonu ile hero etiketi her ondalık adımda aynı bandı göstermeli.
const UV_TONE_EXPECTATION = {
  'UV Düşük': 'green',
  'UV Orta': 'yellow',
  'UV Yüksek': 'orange',
  'UV Çok Yüksek': 'red',
  'UV Aşırı': 'violet'
};
for (let step = 0; step <= 150; step++) {
  const uv = Number((step / 10).toFixed(1));
  const band = context.uvRiskBandLabel(uv);
  assert.equal(
    tone('uv', uv),
    UV_TONE_EXPECTATION[band],
    `UV ${uv}: card tone must match hero label band "${band}"`
  );
  assert.equal(classify('uv', uv).labelKey, band, `UV ${uv}: labelKey must be the WHO band`);
}
// UV ölçeği artık genel bant tablosunda tutulmamalı; tek kaynak uvRiskBandLabel.
assert.ok(!context.METRIC_TONE_SCALES.uv, 'uv must not keep a duplicate threshold table');
assert.deepEqual(
  Object.keys(context.UV_TONE_BY_BAND).sort(),
  Object.keys(UV_TONE_EXPECTATION).sort(),
  'every WHO band needs a tone mapping'
);

// ---------------------------------------------------------------------------
// 6. AQI ve polen — mevcut sınıflandırma eşikleriyle birebir
// ---------------------------------------------------------------------------
assert.equal(tone('airQuality', 20), 'green');
assert.equal(tone('airQuality', 21), 'yellow');
assert.equal(tone('airQuality', 40), 'yellow');
assert.equal(tone('airQuality', 41), 'orange');
// Kullanıcının verdiği örnek: AQI 55 turuncudur.
assert.equal(tone('airQuality', 55), 'orange');
assert.equal(tone('airQuality', 60), 'orange');
assert.equal(tone('airQuality', 61), 'red');
assert.equal(tone('airQuality', 80), 'red');
assert.equal(tone('airQuality', 81), 'violet');
assert.equal(tone('airQuality', 100), 'violet');
assert.equal(tone('airQuality', 101), 'fuchsia');

assert.equal(tone('pollen', 0), 'neutral');
assert.equal(tone('pollen', 1), 'green');
assert.equal(tone('pollen', 10), 'green');
assert.equal(tone('pollen', 11), 'yellow');
assert.equal(tone('pollen', 50), 'yellow');
assert.equal(tone('pollen', 51), 'orange');
assert.equal(tone('pollen', 100), 'orange');
assert.equal(tone('pollen', 101), 'fuchsia');

// AQI/polen birleşik kartında çerçeve, ikisinden şiddeti yüksek olanı gösterir.
const frameOf = (aqi, pollen) => {
  const a = classify('airQuality', aqi);
  const p = classify('pollen', pollen);
  return p.severity > a.severity ? p : a;
};
assert.equal(frameOf(15, 0).tone, 'green');       // ikisi de düşük
assert.equal(frameOf(15, 120).tone, 'fuchsia');   // polen baskın
assert.equal(frameOf(95, 5).tone, 'violet');      // AQI baskın
assert.equal(frameOf(55, 60).tone, 'orange');     // eşit şiddet: AQI korunur

// ---------------------------------------------------------------------------
// 7. Basınç — mutlak hPa boyanmaz, yalnız 3 saatlik eğilim tonlanır
// ---------------------------------------------------------------------------
assert.equal(tone('pressure', 0), 'neutral');
assert.equal(tone('pressure', 0.7), 'neutral');
assert.equal(tone('pressure', 0.8), 'teal');
assert.equal(tone('pressure', 3.4), 'teal');
assert.equal(tone('pressure', -0.7), 'neutral');
assert.equal(tone('pressure', -0.8), 'violet');
assert.equal(tone('pressure', -4), 'violet');
// Basınç kartı alarm kırmızısı üretmez.
for (const d of [-20, -5, -0.8, 0, 0.8, 5, 20]) {
  assert.ok(['neutral', 'teal', 'violet'].includes(tone('pressure', d)), `pressure ${d} stays calm`);
}

// ---------------------------------------------------------------------------
// 8. Birim bağımsızlığı — asıl sözleşme
// ---------------------------------------------------------------------------
// Aynı fiziksel değer, kullanıcı °F veya mph görse bile aynı sonucu vermelidir.
// Motor ham °C/km-h aldığı için sonuç zaten sabittir; buradaki kontrol,
// birim dönüşmüş SAYININ yanlışlıkla motora verilmesi hâlinde testin
// kırılacağını garanti eder.
const toF = (c) => (c * 9 / 5) + 32;
const toMph = (kmh) => kmh * 0.621371;

for (const celsius of [-15, -10, -3, 0, 4, 12, 17, 21, 25, 29, 34, 39, 42]) {
  const canonical = classify('temperature', celsius);
  assert.equal(classify('temperature', celsius).tone, canonical.tone);
  assert.equal(classify('temperature', celsius).severity, canonical.severity);
  // Fahrenheit sayısı doğrudan verilseydi sonuç bozulurdu; bu ayrımı kilitle.
  const fahrenheitByMistake = classify('temperature', toF(celsius));
  if (celsius <= 25) {
    assert.notEqual(
      fahrenheitByMistake.tone,
      canonical.tone,
      `°F number must not be fed to the classifier (${celsius}°C)`
    );
  }
}

// Bant değiştirecek kadar büyük hızlarda mph sayısı farklı ton üretir; bu
// ayrım motorun ham km/h beklediğini kanıtlar.
for (const kmh of [35, 49, 60, 74, 90]) {
  assert.notEqual(
    classify('wind', toMph(kmh)).tone,
    classify('wind', kmh).tone,
    `mph number must not be fed to the classifier (${kmh} km/h)`
  );
}
// Aynı ham değer her çağrıda aynı sonucu verir (saf fonksiyon, durum tutmaz).
for (const kmh of [0, 5, 11, 20, 28, 35, 49, 60, 74, 90, 130]) {
  const first = classify('wind', kmh);
  const second = classify('wind', kmh);
  assert.equal(first.tone, second.tone);
  assert.equal(first.severity, second.severity);
  assert.equal(first.labelKey, second.labelKey);
  // v10.7.95: Hamle KENDI olcegini kullanir; saflik kontrolu ayrica dogrulanir.
  const gustFirst = classify('gust', kmh);
  const gustSecond = classify('gust', kmh);
  assert.equal(gustFirst.tone, gustSecond.tone);
  assert.equal(gustFirst.severity, gustSecond.severity);
  assert.equal(gustFirst.labelKey, gustSecond.labelKey);
  assert.equal(gustFirst.kind, 'gust');
}

// ---------------------------------------------------------------------------
// 9. Eksik / bozuk veri daima nötr
// ---------------------------------------------------------------------------
const kinds = ['temperature', 'feels', 'wind', 'gust', 'precip', 'precipProb', 'humidity', 'uv', 'airQuality', 'pollen', 'pressure'];
for (const kind of kinds) {
  for (const bad of [null, undefined, '', NaN, 'abc', Infinity, -Infinity, {}, []]) {
    const result = classify(kind, bad);
    assert.equal(result.tone, 'neutral', `${kind} with ${String(bad)} -> neutral`);
    assert.equal(result.severity, 0, `${kind} with ${String(bad)} -> severity 0`);
  }
}
// Bilinmeyen metrik türü de güvenli tarafta kalır.
assert.equal(classify('bilinmeyen', 42).tone, 'neutral');

// ---------------------------------------------------------------------------
// 10. Palet ve şiddet bütünlüğü
// ---------------------------------------------------------------------------
for (const kind of kinds) {
  for (const value of [-50, -10, 0, 0.5, 5, 25, 55, 75, 100, 250]) {
    const result = classify(kind, value);
    assert.ok(context.METRIC_TONE_PALETTE[result.tone], `${kind}/${value}: tone in palette`);
    assert.equal(result.rgb, context.METRIC_TONE_PALETTE[result.tone], `${kind}/${value}: rgb matches palette`);
    assert.match(result.rgb, /^\d{1,3} \d{1,3} \d{1,3}$/, 'rgb is space separated channels');
    assert.ok(result.severity >= 0 && result.severity <= 6, `${kind}/${value}: severity in range`);
    assert.ok(typeof result.labelKey === 'string' && result.labelKey.length > 0, `${kind}/${value}: labelKey present`);
  }
}

// Her ölçek sürekli olmalı: son bant sonsuza kadar gitmeli.
for (const [name, bands] of Object.entries(context.METRIC_TONE_SCALES)) {
  assert.equal(bands[bands.length - 1].max, Infinity, `${name} scale must end with Infinity`);
  for (let i = 1; i < bands.length; i++) {
    assert.ok(bands[i].max > bands[i - 1].max, `${name} band ${i} must be ascending`);
  }
}

// ---------------------------------------------------------------------------
// 11. HTML/CSS sözleşmesi
// ---------------------------------------------------------------------------
const expectedCards = [
  'temperature', 'feels', 'wind', 'gust', 'pressure',
  'precip', 'precipProb', 'humidity', 'uv', 'airQuality'
];
for (const card of expectedCards) {
  assert.ok(
    html.includes(`data-metric-card="${card}"`),
    `index.html must expose data-metric-card="${card}"`
  );
}
// Faz 1 kapsamı tam olarak bu 10 karttır; sabit isimli başka kart eklenmemeli.
// (paintMetricTone içindeki `[data-metric-card="${kind}"]` şablonu sabit isim
// taşımadığı için bu sayıma girmez.)
const declaredCards = [...html.matchAll(/data-metric-card="([a-z][A-Za-z]*)"/g)].map(m => m[1]);
assert.deepEqual(
  declaredCards.slice().sort(),
  expectedCards.slice().sort(),
  'Faz 1 kapsamı tam olarak 10 metrik kartıdır'
);

// Her büyük değer ton hedefi olarak işaretlenmeli (AQI kartında iki değer var).
const toneValueIds = [
  'temp', 'feelsLike', 'wind', 'gust', 'pressure',
  'precip', 'precipProb', 'humidityNow', 'uvNow', 'aqiNow', 'pollenNow'
];
for (const id of toneValueIds) {
  assert.match(
    html,
    new RegExp(`id="${id}" data-tone-value`),
    `#${id} must be marked with data-tone-value`
  );
}

// Sabit Tailwind renk sınıfları kartlardan kaldırılmış olmalı; aksi hâlde ton
// motoruyla yarışır ve konum değişiminde eski renk geri gelir.
for (const id of ['feelsLike', 'wind', 'gust', 'pressure', 'precip', 'precipProb', 'humidityNow', 'uvNow']) {
  const line = html.split('\n').find(l => l.includes(`id="${id}" data-tone-value`));
  assert.ok(line, `line for #${id} found`);
  assert.ok(
    !/\btext-(orange|teal|red|emerald|sky|indigo|cyan|yellow|slate)-\d{3}\b/.test(line),
    `#${id} must not carry a hard-coded Tailwind colour class: ${line.trim()}`
  );
}

// Eski regex tabanlı sınıf silme yöntemi geri gelmemeli.
assert.ok(
  !html.includes('mainCard.className = mainCard.className.replace'),
  'regex-based border class rewriting must stay removed'
);
assert.ok(
  !/className\s*=\s*[^;]*replace\(\/border-/.test(html),
  'no className border regex rewriting anywhere'
);

// Renk yalnız CSS değişkeniyle taşınmalı; !important ile zorlanmamalı.
assert.match(html, /\[data-metric-card\]\.metric-tone\s*\{/, 'card tone rule must be attribute-qualified');
assert.match(html, /\[data-tone-value\]\.metric-tone-value\s*\{/, 'value tone rule must be attribute-qualified');
assert.ok(
  !/--metric-rgb[^;]*!important/.test(html),
  'metric tone must not need !important'
);

/* v10.8.19: kapanis etiketi ISARETCIDEN SONRA aranir. Eskiden `indexOf`
 * fromIndex'siz cagriliyordu ve belgedeki ILK `</style>`i buluyordu; o gun
 * uygulamanin kendi <style> blogu ilk blok oldugu icin kazara dogru
 * calisiyordu. v10.8.19'da ondan once gomulu ikon blogu geldi ve dilim
 * ters donup BOS string uretti — test urun bozulmadan kirmizi yandi. */
const toneBasi = html.indexOf('/* v10.7.61: Semantik metrik tonu.');
assert.ok(toneBasi !== -1, 'metrik tonu CSS blogunun isaretcisi bulunamadi');
// The same style element now contains seasonal/header animations as well.
// Bound this contract to the metric section, not unrelated later CSS.
const toneSonu = html.indexOf('/* ===== v10.8.00:', toneBasi);
assert.ok(toneSonu > toneBasi, 'metric CSS end marker missing');
const toneCss = html.slice(toneBasi, toneSonu);
assert.ok(toneCss.length > 200, 'metrik tonu CSS blogu cikarilamadi (bos dilim)');

// v10.7.61 canlı DOM turunda yakalanan hata: boşlukla ayrılmış kanal değeri
// taşıyan bir değişken virgüllü rgba() içine konulursa bildirim geçersiz olur
// ve çerçeve sessizce hiç renklenmez. Yalnız `rgb(var(--metric-rgb) / a)`
// biçimi kullanılabilir.
assert.ok(
  !/rgba\(\s*var\(--metric-rgb\)/.test(html),
  'rgba(var(--metric-rgb), a) is invalid with space separated channels; use rgb(var(--metric-rgb) / a)'
);
assert.match(toneCss, /rgb\(var\(--metric-rgb\) \/ 0\.\d+\)/, 'alpha tones must use the slash syntax');

// Sürekli animasyon, blur veya canvas eklenmemeli.
assert.ok(!/animation\s*:/.test(toneCss), 'metric tone CSS must not animate');
assert.ok(!/backdrop-filter/.test(toneCss), 'metric tone CSS must not use backdrop-filter');
assert.match(toneCss, /prefers-contrast/, 'high contrast fallback required');

// renderCurrent ham değerleri kullanmalı; dönüştürülmüş DOM metnini değil.
assert.match(html, /paintMetricTone\("temperature", best\.temp\)/);
assert.match(html, /paintMetricTone\("feels", best\.feels\)/);
assert.match(html, /paintMetricTone\("wind", best\.wind\)/);
assert.match(html, /paintMetricTone\("gust", best\.gust\)/);
assert.match(html, /paintMetricTone\("precip", precip\)/);
assert.match(html, /paintMetricTone\("precipProb", gosterilenOlasilik\)/);
assert.match(html, /paintMetricTone\("humidity", best\.humidity, \{ feelsC: best\.feels \}\)/);
assert.match(html, /paintMetricTone\("uv", best\.uv\)/);
assert.match(html, /paintMetricTone\("pressure", isValidNumber\(pressInfo\.value\) \? pressInfo\.delta : null\)/);

// Ton motoru DOM metnini okumamalı: textContent/innerHTML okuyup parse eden bir
// yol blok içinde bulunmamalı.
const toneBlock = html.slice(start, end);
assert.ok(!/\.textContent\s*[^=]/.test(toneBlock.replace(/\.textContent\s*=/g, '')), 'tone engine must not read textContent');
assert.ok(!/parseFloat|parseInt/.test(toneBlock), 'tone engine must not parse displayed strings');

console.log('v10.7.61 semantic metric tone thresholds, unit independence and DOM contract: PASS');
