const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");

// index.html içindeki angularDistanceDeg ve selectEumetsatNightLayer fonksiyonlarını çıkar
const routerBlockMatch = html.match(/function angularDistanceDeg[\s\S]*?function selectEumetsatNightLayer[\s\S]*?\n\}/);
assert.ok(routerBlockMatch, "index.html içinde selectEumetsatNightLayer bloğu bulunmalıdır");

const sandbox = {};
Function(`
  ${routerBlockMatch[0]}
  this.angularDistanceDeg = angularDistanceDeg;
  this.selectEumetsatNightLayer = selectEumetsatNightLayer;
`).call(sandbox);

const { selectEumetsatNightLayer, angularDistanceDeg } = sandbox;

// 1. Açısal uzaklık matematik testleri
assert.equal(Math.round(angularDistanceDeg(0, 0, 0, 0)), 0, "Tam sub-satellite noktasında açı 0 olmalıdır");
assert.equal(Math.round(angularDistanceDeg(0, 45.5, 0, 45.5)), 0);
assert.ok(angularDistanceDeg(40.35, 27.98, 0, 0) < 60, "Bandırma Meteosat-0 açısı makul olmalıdır");

// 2. Batı Avrupa ve Atlantik (Meteosat-0° FES'e yakın)
const london = selectEumetsatNightLayer(51.51, -0.13);
assert.ok(london, "Londra gece kapsamasında olmalıdır");
assert.equal(london.layer, "msg_fes:clm");
assert.equal(london.name, "Meteosat-0° (FES)");

const paris = selectEumetsatNightLayer(48.85, 2.35);
assert.equal(paris.layer, "msg_fes:clm");

// 3. Orta Doğu, Güney Asya, Hindistan, Pakistan (Meteosat-45.5°E IODC'ye yakın)
const delhi = selectEumetsatNightLayer(28.61, 77.21);
assert.ok(delhi, "Delhi gece kapsamasında olmalıdır (IODC)");
assert.equal(delhi.layer, "msg_iodc:clm");
assert.equal(delhi.name, "Meteosat-45.5°E (IODC)");

const karachi = selectEumetsatNightLayer(24.86, 67.00);
assert.ok(karachi, "Karaçi gece kapsamasında olmalıdır (IODC)");
assert.equal(karachi.layer, "msg_iodc:clm");

const tashkent = selectEumetsatNightLayer(41.30, 69.24);
assert.ok(tashkent, "Taşkent gece kapsamasında olmalıdır (IODC)");
assert.equal(tashkent.layer, "msg_iodc:clm");

const riyadh = selectEumetsatNightLayer(24.71, 46.67);
assert.equal(riyadh.layer, "msg_fes:clm");

// 4. Türkiye (v10.7.30'dan beri doğrulanan ana FES 0° katmanında kalır)
const ankara = selectEumetsatNightLayer(39.93, 32.86);
assert.ok(ankara, "Ankara gece kapsamasında olmalıdır");
assert.equal(ankara.layer, "msg_fes:clm");
assert.equal(ankara.name, "Meteosat-0° (FES)");

const bandirma = selectEumetsatNightLayer(40.35, 27.98);
assert.equal(bandirma.layer, "msg_fes:clm");

const istanbul = selectEumetsatNightLayer(41.01, 28.97);
assert.equal(istanbul.layer, "msg_fes:clm");

// 5. EUMETSAT Cloud Mask rotası dışındaki bölgeler -> global Best Match/Core 3 model fallback (null)
const tokyo = selectEumetsatNightLayer(35.68, 139.65);
assert.equal(tokyo, null, "Tokyo EUMETSAT gece diski dışındadır (Core 3 NWP fallback)");

const sydney = selectEumetsatNightLayer(-33.87, 151.21);
assert.equal(sydney, null, "Sydney EUMETSAT gece diski dışındadır (Core 3 NWP fallback)");

const newYork = selectEumetsatNightLayer(40.71, -74.01);
assert.equal(newYork, null, "New York EUMETSAT gece diski dışındadır (Core 3 NWP fallback)");

const losAngeles = selectEumetsatNightLayer(34.05, -118.24);
assert.equal(losAngeles, null, "Los Angeles EUMETSAT gece diski dışındadır (Core 3 NWP fallback)");

// 6. DISK KENARI KILITLERI — esikler daraltilirsa burasi kirilir.
//
// FES icin 67 derecelik pratik WMS siniri korunur. IODC ise v10.7.35'te
// Meteosat-9'un 45.5E merkezine gore yeniden kilitlenmistir: 66.0 derece
// emniyet siniri + urun lat/lon sinirlari. Bu testler calisan FES konumlarini
// ve guvenli IODC ic noktalarini korur.
const reykjavik = selectEumetsatNightLayer(64.15, -21.94);
assert.ok(reykjavik, "Reykjavik FES diskinin icindedir (~66 derece); esik daraltilmis olabilir");
assert.equal(reykjavik.layer, "msg_fes:clm");

const buenosAires = selectEumetsatNightLayer(-34.60, -58.38);
assert.ok(buenosAires, "Buenos Aires FES diskinin icindedir (~64 derece); esik daraltilmis olabilir");
assert.equal(buenosAires.layer, "msg_fes:clm");

const jakarta = selectEumetsatNightLayer(-6.21, 106.85);
assert.ok(jakarta, "Jakarta IODC guvenli rotasinin icindedir (~61.5 derece)");
assert.equal(jakarta.layer, "msg_iodc:clm");

const iodcSafeInside = selectEumetsatNightLayer(0, 111.4); // ~65.9° from 45.5E
assert.ok(iodcSafeInside);
assert.equal(iodcSafeInside.layer, "msg_iodc:clm");
assert.equal(selectEumetsatNightLayer(0, 112.0), null, "IODC 66° guvenli siniri eski 70° esigine geri donmemelidir");

// Karaci FES diskinin DISINDA (~69 derece): FES esigi 67'nin uzerine cikarilirsa
// yonlendirici bos veri donen bir katmani secer.
assert.equal(karachi.layer, "msg_iodc:clm", "Karaci FES diski disindadir; FES esigi cok genis olabilir");

// Moskova FES icinde kalmali; IODC'ye kaymasi Avrupa'da sessiz deger kaymasi uretir.
const moskova = selectEumetsatNightLayer(55.76, 37.62);
assert.ok(moskova);
assert.equal(moskova.layer, "msg_fes:clm", "Moskova FES'te kalmalidir");

console.log("Çoklu uydu gece açısal yönlendirici testleri: TÜMÜ BAŞARILI");
