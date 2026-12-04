#!/usr/bin/env node
/**
 * v10.9.26 — ARAMADA TURKCE HARFLI YAZIM KORUNUR (agsiz).
 *
 * Saha (maintainer 12.11.2026 16:44, CANLI v10.9.25): Istanbul Atasehir'deki mahalle
 * arama listesinde ve kart basliginda "Icerenkoy, Ataşehir, İstanbul" goruyordu.
 * Neden: Open-Meteo / GeoNames kaydi (11524791) language=tr ile bile ASCII ad
 * verir; Nominatim ayni etiketi Turkce harflerle tasir. dedupeSearchResults
 * etiketleri harf isareti silinmis bicimde karsilastirir ve Open-Meteo listede
 * once geldigi icin dogru yazimli aday atiliyordu.
 *
 * Duzeltme: tutulan kaydin YALNIZ gorunen etiketi, ayni etiketi yalniz harf
 * isareti EKLEYEREK yazan yakin bir Nominatim adayindan alinir.
 *
 * Bu test:
 *  A) Kaydedilmis gercek saglayici yanitlarini (tests/fixtures/arama-aksan-v10.9.26.json)
 *     URETIM kodunun kendi URL'leriyle oynatir; v10.9.25 ciktisiyla satir satir
 *     karsilastirir. Etiket disindaki hicbir alan (kaynak, koordinat, saat dilimi,
 *     skor, sira) degismemeli; etiket ya ayni ya da yalniz isaret eklenmis olmali.
 *  B) Beklenen uc degisiklik: TR "İçerenköy" ve "icerenkoy", EN "İçerenköy".
 *  C) Negatif kontroller (sentetik): isaret silen, uzak, harfi farkli, karisik,
 *     Open-Meteo kaynakli aday etiketi degistiremez; girdi nesneleri degismez.
 *
 * Mutasyon: GH_ARAMA_KOK=<v10.9.25 kok> ile kosulunca B kirmizi yanmali.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { motorYukle, aramaCalistir } = require('./lib/arama-motoru.cjs');

const KOK = process.env.GH_ARAMA_KOK || path.resolve(__dirname, '..');
const FIKSTUR = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'arama-aksan-v10.9.26.json'), 'utf8'));

let gecen = 0;
const hatalar = [];
function kontrol(ad, kosul, ayrinti = '') {
  if (kosul) { gecen++; return; }
  hatalar.push(`${ad}${ayrinti ? ' — ' + ayrinti : ''}`);
}

// Ag YOK: uretim kodu fetch cagirdiginda kayittan cevap verilir. Kayitta olmayan
// URL testi kirmizi yakar (sessizce bos liste donmez).
const istenmeyenUrl = [];
globalThis.fetch = async u => {
  const anahtar = String(u);
  if (!(anahtar in FIKSTUR.yanitlar)) {
    istenmeyenUrl.push(anahtar);
    throw new Error('fikstur disi istek: ' + anahtar);
  }
  return new Response(JSON.stringify(FIKSTUR.yanitlar[anahtar]), { status: 200, headers: { 'content-type': 'application/json' } });
};

const ALANLAR = ['source', 'matchLabel', 'subtitle', 'name', 'latitude', 'longitude', 'timezone', 'countryCode', 'score'];

function yalnizIsaretEkler(eski, yeni) {
  if (eski.length !== yeni.length) return false;
  let fark = 0;
  for (let i = 0; i < eski.length; i++) {
    if (eski[i] === yeni[i]) continue;
    if (eski[i] > '~' || yeni[i] <= '~') return false;
    fark++;
  }
  return fark > 0;
}

const BEKLENEN = {
  'tr|İçerenköy': 'İçerenköy, Ataşehir, İstanbul',
  'tr|icerenkoy': 'İçerenköy, Ataşehir, İstanbul',
  'en|İçerenköy': 'İçerenköy, Ataşehir, Istanbul'
};

(async () => {
  // ── A + B: gercek yanitlarla v10.9.25 ciktisina gore esdegerlik ─────────────
  let satirSayisi = 0;
  let degisenEtiket = 0;
  for (const beklenen of FIKSTUR.eskiSiralama) {
    const { dil, sorgu } = beklenen;
    const ad = `${dil} "${sorgu}"`;
    const api = motorYukle(KOK, dil);
    const yeni = await aramaCalistir(api, sorgu, dil);
    kontrol(`${ad} satir sayisi`, yeni.length === beklenen.liste.length, `${beklenen.liste.length} -> ${yeni.length}`);
    beklenen.liste.forEach((eskiSatir, k) => {
      const y = yeni[k] || {};
      satirSayisi++;
      for (const alan of ALANLAR) {
        kontrol(`${ad} #${k} ${alan} ayni`, JSON.stringify(y[alan]) === JSON.stringify(eskiSatir[alan]),
          `${JSON.stringify(eskiSatir[alan])} -> ${JSON.stringify(y[alan])}`);
      }
      if (y.label !== eskiSatir.label) {
        degisenEtiket++;
        kontrol(`${ad} #${k} etiket yalniz isaret ekler`, yalnizIsaretEkler(String(eskiSatir.label), String(y.label)),
          `${eskiSatir.label} -> ${y.label}`);
      }
    });
    const anahtar = `${dil}|${sorgu}`;
    if (anahtar in BEKLENEN) {
      kontrol(`${ad} ilk etiket Turkce harfli`, yeni[0] && yeni[0].label === BEKLENEN[anahtar], `ilk="${yeni[0] && yeni[0].label}"`);
      kontrol(`${ad} nokta Open-Meteo kaydinda`, yeni[0] && yeni[0].source === 'openmeteo' &&
        yeni[0].latitude === 40.97483 && yeni[0].longitude === 29.10909, `${yeni[0] && yeni[0].latitude},${yeni[0] && yeni[0].longitude}`);
    } else {
      kontrol(`${ad} etiketler v10.9.25 ile ayni`, yeni.every((s, k) => beklenen.liste[k] && s.label === beklenen.liste[k].label));
    }
  }
  kontrol('yalniz beklenen 3 etiket degisti', degisenEtiket === 3, `degisen=${degisenEtiket}`);
  kontrol('fikstur disi ag istegi yok', istenmeyenUrl.length === 0, istenmeyenUrl.join(' '));
  kontrol('fikstur kapsami anlamli', satirSayisi >= 100, `satir=${satirSayisi}`);

  // ── C: negatif kontroller ──────────────────────────────────────────────────
  const api = motorYukle(KOK, 'tr');
  const om = (label, lat = 40.97483, lon = 29.10909) => ({ source: 'openmeteo', label, matchLabel: label, name: label.split(',')[0], latitude: lat, longitude: lon });
  const nom = (label, lat = 40.9701, lon = 29.1111) => ({ source: 'nominatim', label, matchLabel: label, name: label.split(',')[0], latitude: lat, longitude: lon, category: 'boundary', type: 'administrative' });
  const ilkEtiket = liste => api.dedupeSearchResults(liste, 'icerenkoy')[0].label;

  kontrol('pozitif: Nominatim isaret ekler', ilkEtiket([om('Icerenkoy, Ataşehir, İstanbul'), nom('İçerenköy, Ataşehir, İstanbul')]) === 'İçerenköy, Ataşehir, İstanbul');
  kontrol('negatif: isaret silen aday kabul edilmez',
    ilkEtiket([om('İçerenköy, Ataşehir, İstanbul'), nom('Icerenkoy, Atasehir, Istanbul')]) === 'İçerenköy, Ataşehir, İstanbul');
  kontrol('negatif: karisik (biri ekler biri siler) kabul edilmez',
    ilkEtiket([om('Icerenkoy, Ataşehir, İstanbul'), nom('İçerenköy, Atasehir, İstanbul')]) === 'Icerenkoy, Ataşehir, İstanbul');
  kontrol('negatif: Open-Meteo baska dil kopyasi kaynak olamaz',
    ilkEtiket([om('Icerenkoy, Ataşehir, Istanbul'), om('Icerenkoy, Ataşehir, İstanbul')]) === 'Icerenkoy, Ataşehir, Istanbul');
  kontrol('negatif: uzak (> birlestirme yaricapi) aday etiketi degistiremez',
    api.dedupeSearchResults([om('Icerenkoy, Ataşehir, İstanbul'), nom('İçerenköy, Ataşehir, İstanbul', 41.4, 29.5)], 'icerenkoy')
      .find(s => s.source === 'openmeteo').label === 'Icerenkoy, Ataşehir, İstanbul');
  kontrol('negatif: harfi farkli ayni uzunluk kabul edilmez',
    ilkEtiket([om('Icerenkoy, Ataşehir, İstanbul'), nom('İçarenköy, Ataşehir, İstanbul')]) === 'Icerenkoy, Ataşehir, İstanbul');
  kontrol('negatif: isaretli ama baska harf (c -> ş) kabul edilmez',
    ilkEtiket([om('Icerenkoy, Ataşehir, İstanbul'), nom('İşerenköy, Ataşehir, İstanbul')]) === 'Icerenkoy, Ataşehir, İstanbul');
  kontrol('negatif: buyuk/kucuk harf farki kabul edilmez',
    ilkEtiket([om('Icerenkoy, Ataşehir, İstanbul'), nom('İÇERENKÖY, Ataşehir, İstanbul')]) === 'Icerenkoy, Ataşehir, İstanbul');
  const girdi = [om('Icerenkoy, Ataşehir, İstanbul'), nom('İçerenköy, Ataşehir, İstanbul')];
  const once = JSON.stringify(girdi);
  const cikti = api.dedupeSearchResults(girdi, 'icerenkoy');
  kontrol('girdi nesneleri degismez', JSON.stringify(girdi) === once);
  kontrol('degisen kayit yeni nesne, diger alanlar ayni',
    cikti[0] !== girdi[0] && cikti[0].latitude === girdi[0].latitude && cikti[0].source === 'openmeteo' && cikti[0].matchLabel === girdi[0].matchLabel);
  const ayni = [om('London, England', 51.5, -0.12)];
  kontrol('degismeyen kayit ayni nesne kalir', api.dedupeSearchResults(ayni, 'london')[0] === ayni[0]);

  const toplam = gecen + hatalar.length;
  if (hatalar.length) {
    console.error(`arama-aksan-yazim-v10.9.26: ${hatalar.length}/${toplam} FAIL`);
    hatalar.slice(0, 40).forEach(h => console.error('  - ' + h));
    process.exit(1);
  }
  console.log(`arama-aksan-yazim-v10.9.26: ${gecen}/${toplam} PASS (${FIKSTUR.eskiSiralama.length} sorgu, ${satirSayisi} satir, ${degisenEtiket} etiket degisti)`);
})().catch(e => { console.error('arama-aksan-yazim-v10.9.26: HATA', e); process.exit(1); });
