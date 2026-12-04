#!/usr/bin/env node
/**
 * v10.8.28 — wttr.in söküm sözleşmesi (kalıcı kapı)
 * ----------------------------------------------------------------------------
 * 19.09.2026: wttr.in (WorldWeatherOnline) kaynağı karar motorundan, arayüzden,
 * çeviri sözlüklerinden ve test katmanından TAMAMEN çıkarıldı.
 *
 * Bu kapı üç şeyi kilitler:
 *   1) Çekirdek varlıklarda tek bir "wttr" izi kalmaz (yorum dahil).
 *   2) Karar harmanı (calculatePracticalBlend) dış-tanık terimi taşımaz;
 *      wttr'in payı Core 3 katmanına devredilmiştir (wCore = 1.0).
 *   3) wttr'e özel test dosyaları geri gelmez.
 *
 * Kapı mantığı: herhangi biri bozulursa exit 1.
 */
const fs = require("node:fs");
const path = require("node:path");

const KOK = path.join(__dirname, "..");
let hata = 0;
const bildir = (ok, mesaj) => {
  console.log(`  ${ok ? "✅" : "❌"} ${mesaj}`);
  if (!ok) hata++;
};

console.log("=== v10.8.28 wttr söküm sözleşmesi ===");

// ─── 1) Çekirdek varlıklarda wttr izi yok ───────────────────────────────────
const CEKIRDEK = [
  "index.html",
  "reality-cloud.js",
  "reality-fog.js",
  "reality-precip.js",
  "reality-lightning.js",
  "service-worker.js",
];
let toplamIzi = 0;
for (const ad of CEKIRDEK) {
  const p = path.join(KOK, ad);
  if (!fs.existsSync(p)) continue;
  const s = fs.readFileSync(p, "utf8");
  const n = (s.match(/wttr/gi) || []).length;
  toplamIzi += n;
  bildir(n === 0, `${ad}: wttr izi ${n === 0 ? "yok" : n + " adet KALDI"}`);
}

// Ayna (deploy paketine giren ikinci kopya)
const AYNA = path.join(KOK, "v10-5-14-source");
if (fs.existsSync(AYNA)) {
  let ayna = 0;
  for (const ad of fs.readdirSync(AYNA)) {
    const p = path.join(AYNA, ad);
    if (!fs.statSync(p).isFile()) continue;
    ayna += (fs.readFileSync(p, "utf8").match(/wttr/gi) || []).length;
  }
  bildir(ayna === 0, `v10-5-14-source/ (ayna): wttr izi ${ayna === 0 ? "yok" : ayna + " adet KALDI"}`);
}

// ─── 2) Karar harmanı: dış-tanık terimi yok, pay Core'a devredildi ──────────
const html = fs.readFileSync(path.join(KOK, "index.html"), "utf8");
const bas = html.indexOf("function calculatePracticalBlend");
const son = bas >= 0 ? html.indexOf("\nfunction ", bas + 10) : -1;
if (bas < 0 || son < 0) {
  bildir(false, "calculatePracticalBlend bulunamadi");
} else {
  const govde = html.slice(bas, son);
  bildir(!/wWttr|wttrScore|observationScore\s*\*|wObservation\s*\*/.test(govde),
    "harman: wttr/gozlem carpim terimi yok");
  bildir(/const wCore\s*=\s*1\.0/.test(govde),
    "harman: wCore = 1.0 (wttr payi Core 3 katmanina devredildi)");
  bildir(/Math\.round\(Number\(coreRainPct \|\| 0\) \* wCore\)/.test(govde),
    "harman: sonuc yalniz Core 3 girdisinden hesaplaniyor");
}

// ─── 3) Karar-AI: dead external witness ureticisi kalmadi ──────────────────
const eskiSabit = /DIS_KAYNAK_WTTR|yerIstasyonuGozlemiCoz/;
let kalanSabit = [];
for (const ad of ["index.html", "reality-lightning.js"]) {
  const s = fs.readFileSync(path.join(KOK, ad), "utf8");
  if (eskiSabit.test(s)) kalanSabit.push(ad);
}
bildir(kalanSabit.length === 0,
  `olu dis-tanik yedegi kaldirildi${kalanSabit.length ? " — KALAN: " + kalanSabit.join(", ") : ""}`);

// ─── 4) wttr'e özel test dosyaları geri gelmedi ────────────────────────────
const testler = fs.readdirSync(path.join(KOK, "tests"));
// Kendi kapi dosyasi (bu dosya) haric tutulur: adi wttr icerir ama wttr'e OZEL degildir.
const KENDI = "wttr-sokum-v10.8.28.test.cjs";
const wttrTestleri = testler.filter(a => a !== KENDI && /^wttr|^external-source-zero/i.test(a));
bildir(wttrTestleri.length === 0,
  `wttr'e ozel test dosyasi yok${wttrTestleri.length ? " — KALAN: " + wttrTestleri.join(", ") : ""}`);

// ─── 5) i18n: dış-tanık ölü anahtarları geri gelmedi ──────────────────────
let i18nKalinti = 0;
{
  const e = path.join(KOK, "index.html");
  const s = fs.readFileSync(e, "utf8");
  for (const kalıp of [/Dış anlık referans/g, /Dış referansta/g, /Dış referans yakın çevrede/g]) {
    i18nKalinti += (s.match(kalıp) || []).length;
  }
}
bildir(i18nKalinti === 0, `i18n: wttr-donemi dis-tanik anahtarlari yok (kalan: ${i18nKalinti})`);

console.log(`\nTOPLAM wttr izi (cekirdek dosyalar): ${toplamIzi}`);
if (hata > 0) {
  console.log(`\nv10.8.28 wttr sokum sozlesmesi: BASARISIZ (${hata} bulgu)`);
  process.exit(1);
}
console.log("\nv10.8.28 wttr sokum sozlesmesi: ALL PASS ✅");
