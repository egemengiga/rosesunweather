/*
 * ÇALDIRAN P2 — dış tanık uzamsal yetki sözleşmesi
 *
 * Bu test sayısal WTTR yağış miktarını, konumda ve yakın çevrede yağış
 * ifadelerinden ayırır. C-seviye tanık burada karar ağırlığı kazanmaz;
 * yalnız kullanıcıya hangi uzamsal yetkiyle konuşulacağını belirler.
 */
const fs = require("node:fs");
const path = require("node:path");
const R = require("../reality-precip.js");

let pass = 0;
const fail = [];
function check(name, condition, detail = "") {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ""}`);
}

const resolve = R.disYagisYetkisiniCoz;
check("resolver dış tanık uzamsal yetkisini tek noktada çözer", typeof resolve === "function");

if (typeof resolve === "function") {
  const nearby = resolve({
    rawDescription: "Patchy rain nearby",
    description: "Bölgesel yağış ifadesi",
    precipMm: 0.8,
    decisionAllowed: true
  });
  check("nearby: uzamsal sınıf NEARBY", nearby.kind === "NEARBY", JSON.stringify(nearby));
  check("nearby: precipNearby true", nearby.precipNearby === true, JSON.stringify(nearby));
  check("nearby: precipAtLocation false", nearby.precipAtLocation === false, JSON.stringify(nearby));
  check("nearby: direct occurrence yetkisi yok", nearby.occurrenceAtLocation === false, JSON.stringify(nearby));
  check("nearby: thunder türetilmez", nearby.thunderNearby === false && nearby.thunderAtLocation === false, JSON.stringify(nearby));

  const atLocation = resolve({
    rawDescription: "Light rain",
    description: "Hafif yağmur",
    precipMm: 1.2,
    decisionAllowed: true
  });
  check("location: uzamsal sınıf AT_LOCATION", atLocation.kind === "AT_LOCATION", JSON.stringify(atLocation));
  check("location: direct occurrence yetkisi var", atLocation.occurrenceAtLocation === true, JSON.stringify(atLocation));
  check("location: nearby yetkisi yok", atLocation.precipNearby === false, JSON.stringify(atLocation));

  const numericTrace = resolve({
    rawDescription: "Partly cloudy",
    description: "Parçalı bulutlu",
    precipMm: 0.4,
    decisionAllowed: true
  });
  check("numeric: uzamsal sınıf NUMERIC_TRACE", numericTrace.kind === "NUMERIC_TRACE", JSON.stringify(numericTrace));
  check("numeric: direct occurrence üretmez", numericTrace.occurrenceAtLocation === false, JSON.stringify(numericTrace));
  check("numeric: nearby occurrence üretmez", numericTrace.occurrenceNearby === false, JSON.stringify(numericTrace));
  check("numeric: zayıf sayısal iz görünür", numericTrace.numericTrace === true, JSON.stringify(numericTrace));

  const blocked = resolve({
    rawDescription: "Heavy rain",
    description: "Kuvvetli yağmur",
    precipMm: 8,
    decisionAllowed: false
  });
  check("health gate: kapalı tanık NONE", blocked.kind === "NONE", JSON.stringify(blocked));
  check("health gate: hiçbir occurrence üretmez",
    blocked.occurrenceAtLocation === false && blocked.occurrenceNearby === false,
    JSON.stringify(blocked));
}

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

/* v10.8.28: wttr.in dış-tanık kaynağı tamamen kaldırıldı.
 * Bu cümlelerin hem üreticisi hem sözlük girdisi silindi; bu yüzden burada
 * "mevcut" değil "ARTIK YOK" kilitlenir (geri sızmayı engelleyen yön). */
check("TR eşik-cümlesi kaldırıldı (wttr dönemi)",
  !html.includes("Dış referans yakın çevrede yağış bildiriyor"));
check("EN eşik-cümlesi kaldırıldı (wttr dönemi)",
  !html.includes("External real-time reference reports precipitation in the vicinity"));
check("DE eşik-cümlesi kaldırıldı (wttr dönemi)",
  !html.includes("Die externe Echtzeitreferenz meldet Niederschlag in der Umgebung"));
check("zayıf sayısal iz cümlesi kaldırıldı (wttr dönemi)",
  !html.includes("Dış referansta zayıf sayısal yağış izi var"));
check("çekirdek dosyalarda wttr izi yok",
  !/wttr/i.test(html));

if (fail.length) {
  console.error(`Çaldıran spatial semantics v10.7.71: FAIL (${pass} pass / ${fail.length} fail)`);
  for (const item of fail) console.error(` - ${item}`);
  process.exit(1);
}

console.log(`Çaldıran spatial semantics v10.7.71: PASS (${pass} assertions)`);
