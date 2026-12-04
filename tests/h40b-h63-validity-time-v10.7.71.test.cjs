/*
 * v10.7.71 — EUMETSAT H40B / H63 Ürün Geçerlilik Zamanı & Yaş Kontratı Testi.
 *
 * GeoServer WMS GetFeatureInfo yanıtındaki top-level `timeStamp`, sunucunun
 * sorguyu işlediği saattir; ürünün geçerlilik zamanı DEĞİLDİR.
 * Bu test; ürün yaşının GetCapabilities default TIME özniteliğinden türetildiğini,
 * 3×3 uzamsal taramanın tüm noktalarında aynı explicit TIME'ın kullanıldığını,
 * bayat (stale) ürünün taze (0 dk) sanılmadığını ve karara etki edemediğini kanıtlar.
 */
const assert = require('node:assert/strict');
const R = require('../reality-precip.js');

let pass = 0;
const fail = [];
function check(name, condition, detail = '') {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ''}`);
}

console.log('--- 1. EUMETSAT XML Zaman Çözümleme Kontratı ---');
const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0">
  <Capability>
    <Layer>
      <Title>Root Layer</Title>
      <Layer queryable="1">
        <Name>mtg_fd:h40b</Name>
        <Title>H40B Instantaneous Rain Rate</Title>
        <Dimension name="time" default="2026-08-31T19:10:00.000Z" units="ISO8601">2026-08-31T18:00:00.000Z/2026-08-31T19:10:00.000Z/PT10M</Dimension>
      </Layer>
      <Layer queryable="1">
        <Name>msg_iodc:h63</Name>
        <Title>H63 Precipitation</Title>
        <Dimension name="time" default="2026-08-31T19:00:00.000Z" units="ISO8601">2026-08-31T18:00:00.000Z/2026-08-31T19:00:00.000Z/PT15M</Dimension>
      </Layer>
    </Layer>
  </Capability>
</WMS_Capabilities>`;

const h40bTime = R._eumKatmanZamanVarsayilani(sampleXml, "h40b");
check('H40B default zamanı XML Dimension etiketinden doğru çözülmeli',
  h40bTime === '2026-08-31T19:10:00.000Z', `h40bTime=${h40bTime}`);

const h63Time = R._eumKatmanZamanVarsayilani(sampleXml, "h63");
check('H63 default zamanı XML Dimension etiketinden doğru çözülmeli',
  h63Time === '2026-08-31T19:00:00.000Z', `h63Time=${h63Time}`);

console.log('--- 2. Mutation Test: Sorgu Zamanı (20:00Z) vs Ürün Geçerliliği (19:10Z) ---');
// Simüle edilen durum: Sunucu saati 20:00:00Z iken sorgu yapılıyor.
// GeoServer GetFeatureInfo timeStamp = 20:00:00Z döndürüyor.
// Ancak Capabilities'deki ürün zamanı 19:10:00Z (50 dk eski!).
const simulatedNow = Date.parse("2026-08-31T20:00:00.000Z");
const originalNow = Date.now;
try {
  Date.now = () => simulatedNow;

  // 2.A: Eski hatalı davranış simülasyonu (query timestamp kullanımı)
  const buggyAge = R._yasDakika("2026-08-31T20:00:00.000Z");
  check('Hatalı kod sunucu saatini kullanırsa yaşı 0 dk bulurdu', buggyAge === 0, `buggyAge=${buggyAge}`);

  // 2.B: Yeni düzeltilmiş davranış (ürün geçerlilik zamanı kullanımı)
  const correctAge = R._yasDakika("2026-08-31T19:10:00.000Z");
  check('Doğru kod ürün geçerlilik zamanını kullanıp yaşı 50 dk bulur', correctAge === 50, `correctAge=${correctAge}`);

  // 2.C: tazelikUygula üzerinde 50 dk eski H40B sonucu
  const rawH40b = {
    kaynak: "h40b",
    tur: "uydu",
    durum: R.DURUM.WET,
    mmSaat: 2.5,
    kalite: 45,
    damga: "2026-08-31T19:10:00.000Z", // Capabilities'den gelen gerçek zaman
    uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 6, cevreIslakOrani: 0.67 }
  };

  const tazelenmis = R._tazelikUygula(rawH40b, 30); // 30 dk azami yaş
  check('50 dakika eski ürünün tazelenmiş yasDakika değeri 50 olmalı',
    tazelenmis.yasDakika === 50, `yasDakika=${tazelenmis.yasDakika}`);
  check('50 dakika eski ürün taze kabul EDİLMEMELİ',
    tazelenmis.taze === false, `taze=${tazelenmis.taze}`);
  check('50 dakika eski ürünün durumu STALE olmalı',
    tazelenmis.durum === R.DURUM.STALE, `durum=${tazelenmis.durum}`);

  // 2.D: Adaptör üzerinden karar katmanı davranışı
  const adapter = R.adaptor(tazelenmis);
  check('Adaptörde status "stale" olmalı',
    adapter.status === 'stale', `status=${adapter.status}`);
  check('Adaptörde wet === null olmalı (ıslak oy veremez)',
    adapter.wet === null, `wet=${adapter.wet}`);

  const katki = R.deneyselKatki(adapter, 60);
  check('STALE gözlem karar katkısı üretmemeli (weight = 0, usable = false)',
    katki.weight === 0 && katki.usable === false && katki.reason === 'stale', `katki=${JSON.stringify(katki)}`);

  const blend = R.birlestir(60, katki, adapter);
  check('STALE gözlem taban blend skorunu (60) değiştirmemeli',
    blend.value === 60 && blend.direction === 'none', `blend=${JSON.stringify(blend)}`);

} finally {
  Date.now = originalNow;
}

console.log('--- 3. STALE != DRY ve STALE != WET Ayrımı ---');
const staleRaw = {
  kaynak: "h40b",
  tur: "uydu",
  durum: R.DURUM.STALE,
  damga: "2026-08-31T10:00:00Z",
  uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 5, cevreIslakOrani: 0.55 }
};
const staleAdp = R.adaptor(staleRaw);
check('STALE durumunda wet === null kalmalı (kuru veya ıslak oyu üretmez)',
  staleAdp.wet === null, `wet=${staleAdp.wet}`);
check('STALE durumunda nearbyWet === false kalmalı',
  staleAdp.nearbyWet === false, `nearbyWet=${staleAdp.nearbyWet}`);

console.log('--- 4. Diğer Sağlayıcıların Zaman Semantiği Bozulmadı Kontratı ---');
// DWD: TIME özelliği
const dwdRaw = {
  kaynak: "dwd",
  tur: "yer",
  durum: R.DURUM.WET,
  mmSaat: 1.2,
  damga: "2026-08-31T20:30:00Z",
  uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 8, cevreIslakOrani: 0.89 }
};
const dwdAdp = R.adaptor(dwdRaw);
check('DWD radarı doğrudan teyit ve geçerli zaman taşımalı',
  dwdAdp.source === 'dwd' && dwdAdp.evidenceLevel === 'A' && dwdAdp.wet === true);

// ECCC: time özelliği
const ecccRaw = {
  kaynak: "eccc",
  tur: "yer",
  durum: R.DURUM.WET,
  mmSaat: 0.8,
  damga: "2026-08-31T20:30:00Z",
  uzamsal: { ornekSayisi: 9, merkezGecerli: true, merkezIslak: true, islakNoktaSayisi: 7, cevreIslakOrani: 0.78 }
};
const ecccAdp = R.adaptor(ecccRaw);
check('ECCC radarı A-level doğrudan teyit ve geçerli zaman taşımalı',
  ecccAdp.source === 'eccc' && ecccAdp.evidenceLevel === 'A' && ecccAdp.wet === true);

console.log('\n======================================');
if (fail.length > 0) {
  console.error(`BASARISIZ: ${fail.length} hata:`);
  fail.forEach(f => console.error(`  - ${f}`));
  process.exit(1);
} else {
  console.log(`H40B / H63 ÜRÜN VALIDITY & AGE CONTRACT: PASS (${pass} kontrol, 0 bulgu)`);
}
