// v10.7.62 — UV risk bandı etiketi ve arama önerisi kapanma sözleşmesi.
//
// Kullanıcı bulgusu (26.08.2026, Bandırma/Örnekli): UV 3.8 iken hero
// "Açık / UV Yüksek" yazıyordu. Resmî WHO ölçeğinde 3–5 "Orta"dır ve aynı
// ekranda "UV 3.8" görünürken "Yüksek" demek kendi içinde çelişkiliydi.
//
// Kök neden: `sunVeryStrong` yaz akşamı dalında UV >= 3.0'da true oluyor. Bu
// karar bulut sınıflandırması için doğrudur (alçak güneş hâlâ etkilidir) ama
// etiket bu karara sabitlenmişti. Bu dosya iki şeyin ayrı kalmasını kilitler:
// gökyüzü sınıflandırma kararı ile UV risk etiketi.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

const start = html.indexOf('function uvRiskBandLabel(uv)');
const end = html.indexOf('function cloudConditionFromCover', start);
assert.ok(start >= 0 && end > start, 'uvRiskBandLabel helper missing from index.html');

const context = {
  isValidNumber(v) {
    return v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
  }
};
vm.createContext(context);
vm.runInContext(
  `${html.slice(start, end)}
   this.uvRiskBandLabel = uvRiskBandLabel;
   this.skyLabelWithUvBand = skyLabelWithUvBand;`,
  context
);

const { uvRiskBandLabel, skyLabelWithUvBand } = context;

// ---------------------------------------------------------------------------
// 1. WHO bantları: her sınırın altı, tam değeri ve üstü
// ---------------------------------------------------------------------------
const bands = [
  [0, 'UV Düşük'], [1, 'UV Düşük'], [2.9, 'UV Düşük'],
  [3, 'UV Orta'], [3.8, 'UV Orta'], [4, 'UV Orta'], [5, 'UV Orta'], [5.9, 'UV Orta'],
  [6, 'UV Yüksek'], [7, 'UV Yüksek'], [7.9, 'UV Yüksek'],
  [8, 'UV Çok Yüksek'], [10, 'UV Çok Yüksek'], [10.9, 'UV Çok Yüksek'],
  [11, 'UV Aşırı'], [13, 'UV Aşırı'], [20, 'UV Aşırı']
];
for (const [value, expected] of bands) {
  assert.equal(uvRiskBandLabel(value), expected, `UV ${value} -> ${expected}`);
}

// Kullanıcının bildirdiği tam vaka.
assert.equal(uvRiskBandLabel(3.8), 'UV Orta', 'UV 3.8 must not be labelled High');
assert.equal(skyLabelWithUvBand('Açık', 3.8), 'Açık / UV Orta');
assert.equal(skyLabelWithUvBand('Güneşli', 3.8), 'Güneşli / UV Orta');

// ---------------------------------------------------------------------------
// 2. Eksik/bozuk UV değeri etiket üretmez
// ---------------------------------------------------------------------------
for (const bad of [null, undefined, '', NaN, 'abc']) {
  assert.equal(uvRiskBandLabel(bad), null, `invalid UV (${String(bad)}) yields no band`);
  assert.equal(skyLabelWithUvBand('Açık', bad), 'Açık', 'label falls back to bare prefix');
}

// ---------------------------------------------------------------------------
// 3. Sabit "UV Yüksek" metni gökyüzü dallarına geri dönmemeli
// ---------------------------------------------------------------------------
assert.ok(
  !/text:\s*"(Açık|Güneşli) \/ UV /.test(html),
  'sky condition branches must derive the UV suffix, not hard-code it'
);
assert.match(html, /text:\s*clearSkyUvLabel/, 'clear branch must use the derived label');
assert.match(html, /text:\s*sunnySkyUvLabel/, 'sunny branch must use the derived label');

// Sınıflandırma kararı değişmemeli: yaz akşamı eşikleri yerinde kalmalı.
assert.match(
  html,
  /const sunStrong = daytime && uvVal !== null && \(uvVal >= 4 \|\| isSummerEve\);/,
  'sunStrong threshold must stay unchanged'
);
assert.match(
  html,
  /const sunVeryStrong = daytime && uvVal !== null && \(uvVal >= 5 \|\| \(isSummerEve && uvVal >= 3\.0\)\);/,
  'sunVeryStrong threshold must stay unchanged'
);

// ---------------------------------------------------------------------------
// 4. Her bant varyantının EN ve DE karşılığı bulunmalı
// ---------------------------------------------------------------------------
const requiredTranslations = [];
for (const prefix of ['Açık', 'Güneşli']) {
  for (const band of ['UV Düşük', 'UV Orta', 'UV Yüksek', 'UV Çok Yüksek', 'UV Aşırı']) {
    requiredTranslations.push(`${prefix} / ${band}`);
  }
}
for (const key of requiredTranslations) {
  const occurrences = (html.match(new RegExp(`\\["${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}",`, 'g')) || []).length;
  assert.ok(
    occurrences >= 2,
    `"${key}" must have both EN and DE entries (found ${occurrences})`
  );
}

// ---------------------------------------------------------------------------
// 5. UV kartının rengi hero etiketiyle aynı bandı göstermeli
// ---------------------------------------------------------------------------
// AGY çapraz denetiminde bulundu: v10.7.61 ton tablosundaki tamsayı eşikleri
// (<=2, <=5, <=7, <=10) ondalıklı her UV değerinde kartı etiketten bir üst
// banda kaydırıyordu — UV 5.5'te kart turuncu, metin "UV Orta". Bu, düzeltilen
// asıl hatanın aynı sınıftan kardeşiydi: iki gösterge aynı ekranda çelişiyordu.
// Ton artık kendi eşiğini tutmaz, uvRiskBandLabel'ı izler.
assert.ok(
  !/uv:\s*\[/.test(html.slice(html.indexOf('const METRIC_TONE_SCALES'), html.indexOf('const UV_TONE_BY_BAND'))),
  'METRIC_TONE_SCALES must not keep a second UV threshold table'
);
assert.match(html, /const band = uvRiskBandLabel\(value\);/, 'UV tone must derive from uvRiskBandLabel');
assert.match(html, /const UV_TONE_BY_BAND = \{/, 'band -> tone mapping required');
for (const band of ['UV Düşük', 'UV Orta', 'UV Yüksek', 'UV Çok Yüksek', 'UV Aşırı']) {
  assert.ok(
    html.includes(`"${band}":`),
    `UV_TONE_BY_BAND must map "${band}"`
  );
}

// ---------------------------------------------------------------------------
// 6. Arama önerisi kapanma sözleşmesi
// ---------------------------------------------------------------------------
// Kullanıcı bulgusu: aramadan vazgeçildiğinde liste ekranda asılı kalıyordu.
assert.match(html, /function hideSearchResults\(/, 'hideSearchResults helper required');
assert.match(
  html,
  /document\.addEventListener\("pointerdown"/,
  'outside pointerdown must close the suggestion list'
);
assert.match(html, /if \(e\.key === "Escape"\)/, 'Escape must close the suggestion list');

/* v10.7.97 NOTU: bu sözleşme önce tek bir kaynak satırına birebir bağlıydı
 * (`if (resultsList.contains(event.target)) return;`). v10.7.97'de handler
 * yeniden düzenlendi — "liste gizliyse hiç bakma" erken çıkışı kaldırıldı,
 * çünkü kullanıcı tek harf yazdığında liste zaten gizleniyor ve vazgeçme
 * sinyali görülmüyordu. DAVRANIŞ AYNI: pointerdown listenin İÇİNDEYSE liste
 * kapatılmaz (seçim kendi onclick'iyle çalışır). Kontrol artık satır şekline
 * değil, handler'ın anlamına bağlı. */
const pointerdownBlok = html.match(/document\.addEventListener\("pointerdown"[^]*?\n\s{2}\}\);/);
assert.ok(pointerdownBlok, 'outside pointerdown handler required');
assert.match(
  pointerdownBlok[0],
  /resultsList[^]*?\.contains\(/,
  'the handler must test whether the pointerdown landed inside the results list'
);
assert.match(
  pointerdownBlok[0],
  /return;/,
  'clicks inside the list must return early so selection runs before any close'
);
assert.match(
  html,
  /closest\("#searchInput, #searchButton"\)/,
  'the search box and its button must not close the list'
);
assert.match(html, /id="searchButton"/, 'search button needs an id for the guard above');

// Liste kapanırken yazılan metin silinmemeli: kapatmak vazgeçmektir.
const hideBody = html.slice(html.indexOf('function hideSearchResults('), html.indexOf('const searchInputEl'));
assert.ok(
  !/searchInput|\.value\s*=/.test(hideBody),
  'hideSearchResults must not clear the typed query'
);

console.log('v10.7.62 UV risk band labelling + search suggestion dismissal: PASS');
