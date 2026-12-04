/* RoseSun Weather · Geçmiş — küresel test matrisi (GERÇEK Open-Meteo, üretim kodu).
 * Her konum Open-Meteo Geocoding ile çözülür (sabit koordinat yazılmaz), saat
 * dilimi geocoding yanıtından gelir, veri üretimdeki fetchArchiveDay +
 * buildDayModel ile işlenir. Ham yanıtlar kanıt dizinine yazılır.
 * Çalıştır: node gecmis/tests/global-matris.mjs <kanit-dizini>
 * İstek sayısı küçüktür (~25); Nominatim KULLANILMAZ (v10.8.69 dersi). */
import { mkdirSync, writeFileSync } from "node:fs";
import { archiveWindow, buildArchiveUrl, fetchArchiveDay, searchGeocoding } from "../js/history-api.js";
import { buildDayModel, normalizeArchiveResponse, summaryParts } from "../js/history-summary.js";
import { formatUtcOffset, todayIsoIn, validateDateParts } from "../js/history-time.js";
import { formatClock, precipNoteSentence, summarySentence, wmoLabel } from "../js/history-i18n.js";
import { displayNameFor, locationFromResult } from "../js/history-location.js";

const KANIT = process.argv[2];
if (!KANIT) throw new Error("kanit dizini gerekli");
mkdirSync(`${KANIT}/ham`, { recursive: true });
const NOW = Date.now();
const todayUtcIso = new Date(NOW).toISOString().slice(0, 10);
let gecen = 0, kalan = 0;
const satirlar = [];
const kontrol = (ad, kosul, ayrinti = "") => { if (kosul) { gecen++; console.log("  ok  ", ad); } else { kalan++; console.log("  KALDI", ad, ayrinti); } };
const bekle = ms => new Promise(r => setTimeout(r, ms));

async function cozumle(sorgu, kod, lang = "tr") {
  const list = await searchGeocoding(sorgu, lang, {});
  const r = list.find(x => !kod || x.countryCode === kod) || list[0];
  if (!r) throw new Error("geocoding sonucu yok: " + sorgu);
  return { ...locationFromResult(r), tz: r.tz };
}

async function gun(kita, sorgu, kod, dateIso, beklenenSaat = null) {
  const loc = await cozumle(sorgu, kod);
  const json = await fetchArchiveDay({ lat: loc.lat, lon: loc.lon, dateIso, todayUtcIso, fetchImpl: fetch });
  const ad = `${sorgu.replace(/\W+/g, "-").toLowerCase()}-${dateIso}`;
  writeFileSync(`${KANIT}/ham/${ad}.json`, JSON.stringify(json));
  const m = buildDayModel(normalizeArchiveResponse(json), { dateIso, timeZone: loc.tz, nowMs: NOW });
  const sp = summaryParts(m);
  const satir = {
    kita, yer: displayNameFor(loc, "tr"), lat: loc.lat, lon: loc.lon, tz: loc.tz, tarih: dateIso,
    ofset: m.offsets.map(formatUtcOffset).join("→"), saat: m.hours.length, beklenen: m.expectedHours, eksik: m.missingHours, neden: m.missingReason,
    min: m.day.tMin, max: m.day.tMax, ort: m.day.tMean === null ? null : Number(m.day.tMean.toFixed(1)), yagis: m.day.precip === null ? null : Number(m.day.precip.toFixed(1)),
    hamleMax: m.day.gustMax, kod: m.day.code, durum: m.day.code === null ? null : wmoLabel(m.day.code, "tr"),
    gunDogumu: m.sun.sunrise ? formatClock(m.sun.sunrise.ms, loc.tz, "tr") : (m.sun.polar ? `kutup ${m.sun.polar === "day" ? "gündüzü" : "gecesi"}` : null),
    gunBatimi: m.sun.sunset ? formatClock(m.sun.sunset.ms, loc.tz, "tr") : null,
    ozet: summarySentence(sp, "tr"), not: precipNoteSentence(sp.precipNote, "tr"),
    nullHamleSaati: m.hours.filter(h => h.values.wind_gusts_10m === null).length,
    nullKodSaati: m.hours.filter(h => h.values.weather_code === null).length,
    ham: `ham/${ad}.json`
  };
  satirlar.push(satir);
  kontrol(`${kita} · ${satir.yer} · ${dateIso}: ${satir.saat}/${satir.beklenen} saat, ${satir.min}…${satir.max} °C, ${satir.durum}`,
    m.presentHours > 0 && satir.min !== null && satir.max !== null && (beklenenSaat === null || satir.saat === beklenenSaat),
    JSON.stringify(satir));
  await bekle(250);
  return { loc, m, json, satir };
}

console.log("== Altın vaka");
const altin = await gun("Türkiye", "Bandırma", "TR", "1986-02-06", 24);
{
  const raw = altin.json;
  const i = raw.hourly.time.indexOf("1986-02-05T22:00");
  const slice = k => raw.hourly[k].slice(i, i + 24);
  kontrol("altın: yerel gün = 05.02 22:00Z … 06.02 21:00Z (UTC+2)", i >= 0 && altin.m.offsets[0] === 7200);
  kontrol("altın: min/max/yağış ham JSON dilimiyle aynı", altin.m.day.tMin === Math.min(...slice("temperature_2m")) && altin.m.day.tMax === Math.max(...slice("temperature_2m")) &&
    Math.abs(altin.m.day.precip - slice("precipitation").reduce((a, b) => a + b, 0)) < 1e-9);
  kontrol("altın: 24 saatin tamamında sıcaklık/kod/hamle dolu", ["temperature_2m", "weather_code", "wind_gusts_10m"].every(k => slice(k).every(v => typeof v === "number")));
  // Karşılaştırma: aynı gün timezone=auto (API'nin bugünkü ofsetle kaydırdığı) yanıt.
  const autoUrl = buildArchiveUrl({ lat: altin.loc.lat, lon: altin.loc.lon, startIso: "1986-02-06", endIso: "1986-02-06", timezone: "auto" });
  const auto = await (await fetch(autoUrl)).json();
  writeFileSync(`${KANIT}/ham/bandirma-1986-02-06-timezone-auto.json`, JSON.stringify(auto));
  kontrol("API timezone=auto 1986 için +3 uyguluyor (bilinen sapma, belgelendi)", auto.utc_offset_seconds === 10800 && auto.daily.sunrise[0] === "1986-02-06T08:12", `${auto.utc_offset_seconds} ${auto.daily.sunrise}`);
  kontrol("bizim gün doğumu 07:12 (1986 TSİ UTC+2)", altin.satir.gunDogumu === "07:12", altin.satir.gunDogumu);
}

console.log("\n== Küresel 01.01.1940 (arşivin ilk günü)");
const KURESEL = [
  ["Avrupa", "London", "GB", 24],
  ["Asya", "Tokyo", "JP", 15],
  ["Afrika", "Cape Town", "ZA", 22],
  ["Kuzey Amerika", "New York", "US", 24],
  ["Güney Amerika", "Buenos Aires", "AR", 24],
  ["Okyanusya", "Sydney", "AU", null],
  ["Antarktika", "McMurdo Station", "AQ", null],
  ["Türkiye", "Bandırma", "TR", 22]
];
for (const [kita, sorgu, kod, saat] of KURESEL) {
  const { m } = await gun(kita, sorgu, kod, "1940-01-01", saat);
  if (m.offsets[0] > 0) kontrol(`${sorgu}: pozitif ofsette eksik saatler 'arşiv başlangıcı' olarak işaretli`, m.missingReason === "archive-start" && m.missingHours === Math.round(m.offsets[0] / 3600), `${m.missingReason} ${m.missingHours}`);
}

console.log("\n== Sınır tarihleri");
const v = (d, mo, y, tz = "Europe/Istanbul") => validateDateParts(d, mo, y, { todayIso: todayIsoIn(tz, NOW) });
kontrol("31.12.1939 istemcide reddedilir", v("31", "12", "1939").code === "before-archive");
const r1939 = await fetch(buildArchiveUrl({ lat: 40.35, lon: 27.98, startIso: "1939-12-31", endIso: "1939-12-31" }));
const b1939 = await r1939.json();
writeFileSync(`${KANIT}/ham/api-1939-12-31.json`, JSON.stringify({ status: r1939.status, body: b1939 }));
kontrol("API de 1939'u 400 ile reddediyor (aralık metni)", r1939.status === 400 && /out of allowed range from 1940-01-01 to/.test(b1939.reason), JSON.stringify(b1939));
await gun("Türkiye", "Bandırma", "TR", "1940-02-29", 24);
kontrol("29.02.1941 istemcide reddedilir (artık yıl değil)", v("29", "02", "1941").code === "not-leap");
const r1941 = await (await fetch(buildArchiveUrl({ lat: 40.35, lon: 27.98, startIso: "1941-02-29", endIso: "1941-02-29" }))).json();
writeFileSync(`${KANIT}/ham/api-1941-02-29-sessiz-kayma.json`, JSON.stringify({ time0: r1941.hourly?.time?.[0], error: r1941.error ?? null }));
kontrol("API 29.02.1941'i HATA VERMEDEN 01.03.1941'e kaydırıyor (istemci doğrulaması bu yüzden şart)", r1941.hourly?.time?.[0] === "1941-03-01T00:00", r1941.hourly?.time?.[0]);
const dun = new Date(NOW - 86400000).toISOString().slice(0, 10);
const recent = await gun("Türkiye", "Bandırma", "TR", todayIsoIn("Europe/Istanbul", NOW) === todayUtcIso ? dun : todayIsoIn("Europe/Istanbul", NOW - 86400000), 24);
kontrol("yakın tarih (dün) 24 saat, gelecek saat yok", recent.m.hours.every(h => h.ms < NOW));
const bugun = todayIsoIn("Europe/Istanbul", NOW).split("-");
kontrol("bugün istemcide reddedilir", v(bugun[2], bugun[1], bugun[0]).code === "today");
const yarin = new Date(NOW + 2 * 86400000).toISOString().slice(0, 10).split("-");
kontrol("gelecek istemcide reddedilir", v(yarin[2], yarin[1], yarin[0]).code === "future");
const rFuture = await fetch(buildArchiveUrl({ lat: 40.35, lon: 27.98, startIso: yarin.join("-"), endIso: yarin.join("-") }));
kontrol("API de geleceği 400 ile reddediyor", rFuture.status === 400, rFuture.status);

console.log("\n== DST günleri (gerçek veri)");
await gun("Kuzey Amerika", "New York", "US", "2024-03-10", 23);
await gun("Kuzey Amerika", "New York", "US", "2024-11-03", 25);
await gun("Avrupa", "Berlin", "DE", "2024-03-31", 23);
await gun("Türkiye", "Bandırma", "TR", "1986-03-30", null);

writeFileSync(`${KANIT}/global-matris.json`, JSON.stringify({ zaman: new Date(NOW).toISOString(), gecen, kalan, satirlar }, null, 1));
const md = ["| Kıta | Yer | Tarih | Yerel ofset | Saat (beklenen) | Min…Max °C | Ort | Yağış mm | Hamle | Temsilî durum | Gün doğumu / batımı | Null hamle/kod saati |", "|---|---|---|---|---|---|---|---|---|---|---|---|"];
for (const s of satirlar) md.push(`| ${s.kita} | ${s.yer} | ${s.tarih} | ${s.ofset} | ${s.saat} (${s.beklenen})${s.eksik ? `, ${s.eksik} eksik: ${s.neden}` : ""} | ${s.min}…${s.max} | ${s.ort} | ${s.yagis} | ${s.hamleMax} | ${s.durum} | ${s.gunDogumu ?? "—"} / ${s.gunBatimi ?? "—"} | ${s.nullHamleSaati}/${s.nullKodSaati} |`);
writeFileSync(`${KANIT}/global-matris.md`, md.join("\n") + "\n");
console.log(`\nglobal-matris: ${gecen} gecti, ${kalan} kaldi`);
process.exit(kalan ? 1 : 0);
