#!/usr/bin/env node
/* RoseSun Weather · Geçmiş / Gelecek — ana sayfanın "Ara" sıralamasının BİREBİR kopyası.
 *
 * maintainer (11.11.2026): "ara düğmesine basınca rosesun ana sayfasında nasıl çalıştığını kopya çek işte bozmadan".
 * Bu betik ana uygulamanın index.html dosyasından arama sıralama fonksiyonlarını ve bağlı oldukları iki
 * sabiti METİN OLARAK çıkarır (elle yeniden yazılmaz) ve iki hedefe yazar:
 *   1) gecmis/js/history-ana-arama.js   — ES modülü (Geçmiş)
 *   2) <gelecek>/site/gelecek.js içindeki "ANA-ARAMA-KOPYA" işaretli blok (Gelecek, tek dosya IIFE)
 * Ana sayfadaki sıralama değişirse bu betik yeniden çalıştırılır; Geçmiş testi kopyanın güncel olduğunu denetler.
 *
 * Kullanım (gercek-hava kökünden):
 *   node gecmis/scripts/ana-arama-kopyala.cjs                         # yalnız Geçmiş modülünü yaz
 *   node gecmis/scripts/ana-arama-kopyala.cjs /srv/rosesun/rosesun-gelecek/site/gelecek.js   # + Gelecek bloğu
 *   node gecmis/scripts/ana-arama-kopyala.cjs --kontrol               # yazmaz; Geçmiş modülü güncel değilse 1 ile çıkar
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { extractFunction } = require("../../tests/lib/source-functions.cjs");

const KOK = path.resolve(__dirname, "..", "..");
const FONKSIYONLAR = [
  "cleanLocationPart", "uniqueLocationParts", "buildLocationLabel", "normalizeSearchText",
  "nominatimPlaceToResult", "openMeteoPlaceToResult", "isAdministrativeSearchResult", "isSettlementSearchResult",
  "searchResultDistanceKm", "isAllowedSearchResult", "scoreSearchResult", "dedupeSearchResults",
  "suppressShadowedAdministrativeCentroids", "detectProvinceHint", "removeProvinceFromQuery"
];
const DISA = ["detectProvinceHint", "removeProvinceFromQuery", "openMeteoPlaceToResult", "nominatimPlaceToResult",
  "dedupeSearchResults", "isAllowedSearchResult", "scoreSearchResult", "suppressShadowedAdministrativeCentroids"];

function kopyaBlogu(html) {
  const sabit = ad => {
    const m = html.match(new RegExp(`^const ${ad} = (\\[[\\s\\S]*?\\]|[0-9.]+);`, "m"));
    if (!m) throw new Error("sabit bulunamadı: " + ad);
    return `const ${ad} = ${m[1]};`;
  };
  const parcalar = FONKSIYONLAR.map(ad => {
    const kod = extractFunction(html, ad);
    if (!kod || !kod.startsWith(`function ${ad}(`)) throw new Error("fonksiyon çıkarılamadı: " + ad);
    return kod.trim();
  });
  const govde = [sabit("SEARCH_DUPLICATE_MERGE_KM"), sabit("turkiyeIlleri"), ...parcalar].join("\n\n");
  for (const yasak of [/https?:\/\//, /innerHTML/, /\beval\s*\(/, /new Function/, /document\./, /window\./, /localStorage/]) {
    if (yasak.test(govde)) throw new Error("kopya bloğunda beklenmeyen içerik: " + yasak);
  }
  const ozet = crypto.createHash("sha256").update(govde).digest("hex").slice(0, 16);
  return { govde, ozet };
}

const html = fs.readFileSync(path.join(KOK, "index.html"), "utf8");
const surum = (html.match(/<meta\s+name="gh-version"\s+content="v(\d+\.\d+\.\d+)"/) || html.match(/<title>[^<]*?v(\d+\.\d+\.\d+)/) || [])[1] || "?";
const { govde, ozet } = kopyaBlogu(html);
const baslik = `/* OTOMATİK KOPYA — ELLE DÜZENLEMEYİN. Ana uygulama index.html v${surum} arama sıralaması
 * (searchLocation: dedupe → isAllowed → score → centroid). Özet ${ozet}.
 * Yeniden üret: node gecmis/scripts/ana-arama-kopyala.cjs [gelecek.js yolu] */`;

const modul = `${baslik}
/* eslint-disable */
${govde}

export { ${DISA.join(", ")} };
export const ANA_ARAMA_OZET = "${ozet}";
`;
const hedef = path.join(KOK, "gecmis", "js", "history-ana-arama.js");
if (process.argv.includes("--kontrol")) {
  const mevcut = fs.existsSync(hedef) ? fs.readFileSync(hedef, "utf8") : "";
  if (mevcut !== modul) { console.error("history-ana-arama.js ana sayfadaki sıralamayla güncel değil; betiği çalıştırın."); process.exit(1); }
  console.log(`ana arama kopyası güncel (özet ${ozet})`);
  process.exit(0);
}
fs.writeFileSync(hedef, modul);
console.log(`Geçmiş: ${path.relative(KOK, hedef)} yazıldı (özet ${ozet}, ${FONKSIYONLAR.length} fonksiyon).`);

const gelecek = process.argv.slice(2).find(a => a.endsWith("gelecek.js"));
if (gelecek) {
  const kod = fs.readFileSync(gelecek, "utf8");
  const bas = "  /* ANA-ARAMA-KOPYA:BAŞLA */", son = "  /* ANA-ARAMA-KOPYA:BİTİR */";
  const i = kod.indexOf(bas), j = kod.indexOf(son);
  if (i < 0 || j < i) throw new Error("gelecek.js içinde ANA-ARAMA-KOPYA işaretleri yok");
  const blok = `${bas}\n${baslik.replace(/^/gm, "  ")}\n${govde.replace(/^(?=.)/gm, "  ")}\n  const ANA_ARAMA_OZET = '${ozet}';\n`;
  fs.writeFileSync(gelecek, kod.slice(0, i) + blok + kod.slice(j));
  console.log(`Gelecek: ${gelecek} bloğu yazıldı (özet ${ozet}).`);
}
