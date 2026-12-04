#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash tests/run-v10.8.09-core.sh
# v10.8.10: kaynak dayanikliligi SOZLESMESI (deterministik, ag gerektirmez).
# Davranis turu (gercek tarayici, modeller tek tek dusurulur) deploy kapisinda
# kosar; cekirdek zincir agsiz ve hizli kalmalidir.
GH_DAYANIKLILIK_SOZLESME_ONLY=1 node tests/kaynak-dayanikliligi.test.cjs
# v10.8.10: dagitim betigi surum okuma yollari (agsiz, hizli, deterministik)
bash tests/deploy-surum-okuma.test.sh
# v10.8.11: harita karo hatasi sonrasi toparlanma sozlesmesi
node tests/harita-toparlanma-v10.8.11.test.cjs
# v10.8.14: sayi sozlesmesi (Number(null)===0 tuzagi), "olculemedi" ayrimi ve
# gozlem yasi kapisi. Her madde icin pozitif + negatif (regresyon) kontrol var.
# v10.8.14: v10.7.38'den beri "window is not defined" ile hic kosmayan karantina
# testi onarildi; gercek RealityPrecip bagimliligiyla calisir.
# v10.8.16: gece bulut maskesi / model ucurumu kapisi. Saha vakasi
# Bandirma/Marmarakoy 17.09.2026: gokyuzu acikken "Kapali / Cok Bulutlu".
# Negatif kontroller Nairobi BKN021 (uydu hakli) vakasini korur.
node tests/gece-bulut-maskesi-celiski-v10.8.16.test.cjs
# v10.8.17: evrensel ve saat bagimsiz bulut fuzyon motoru test seti
node tests/universal-cloud-fusion-v10.8.17.test.cjs
# v10.8.18: gunduz fuzyonu, model yayilim dengesi ve sifir-ziplama mimarisi
node tests/v10.8.18-daytime-fusion-and-spread.test.cjs

# v10.8.19: gomulu Tailwind/ikon bloklari kaynakla senkron mu? (agsiz kapi)
# Play CDN calisma aninda CSS uretirdi; gomulu blok SABIT bir metindir, yani
# yeni bir sinif/ikon eklenip derleyici calistirilmazsa SESSIZCE stilsiz kalir.
node tests/statik-varlik-kapsama.test.cjs
# v10.8.20 — GENEL BUG AVINDA BULUNDU: bu iki test commit 75a0b7d (RainViewer
# cikisi, v10.7.68) ile URUNDEN KALDIRILAN fonksiyonlari cagirdigi icin
# ReferenceError ile cokuyordu ve HICBIR KOSUCUDA olmadiklari icin ~70 surum
# boyunca fark edilmedi. Olu RainViewer kalintilari ve eskimis sabit surum pimi
# temizlendi; ~720 satirlik gercek kapsama (Sydney->Bandirma saat dilimi gecisi,
# gece/gunduz ikon secimi, model yedegi) geri kazanildi. Zincire baglanmalari
# sarttir: kosmayan test, test degildir.
node tests/timezone-icon-v10.7.27.test.cjs
node tests/location-transition-v10.7.27.test.cjs
# v10.8.21 — AGY'nin "muze testi" dedigi 10 dosyadan UCU aslinda CANLI islevi
# koruyordu ve onarilabilirdi (AGY hepsini islem gerektirmez diye gecmisti):
#   · basemap-osm-v10.7.65  : bitis cipasi `const radarUrl =` RainViewer ile
#     silinmisti -> indexOf -1 -> slice(bas,-1) 610.463 KARAKTER aliyordu, yani
#     test basemap blogu yerine dosyanin yarisini denetliyordu. Cipa onarildi,
#     olu RainViewer bolumleri cikarildi; OSM sozlesmesi (resmi uc, {s}/{r} yok,
#     attribution, SW dis kaynak yasagi) geri kazanildi.
#   · radar-horizon-v10.7.37: sandbox `wttrDecisionAllowed` yuklemiyordu.
#     Gercek fonksiyon uretimden cikarildi; golge mod sozlesmesi kilitlendi.
#   · current-rain-metric-semantics-v10.7.43: urun v10.7.68'de metni BILEREK
#     "confirmation" -> "current reference" yapmisti; beklenti guncellendi.
node tests/basemap-osm-v10.7.65.test.cjs
node tests/radar-horizon-v10.7.37.test.cjs
node tests/current-rain-metric-semantics-v10.7.43.test.cjs
# v10.8.22 — NOT: rain-intensity-v10.7.37 BILEREK zincire ALINMADI.
# AGY onu wttrMagnitudeOutlier i canlandirarak yesile cevirmisti; o degisiklik
# geri alindi (fiziksel hakem yok, kural modellerin iskaladigi gercek saganagi
# susturuyordu — olculdu). Test, gozlem kanali aktive edilene kadar uykudadir;
# gerekce index.html icindeki buildExternalRealitySignal notunda yazili.


# v10.8.23 — Uydu yildirim gozlemi (EUMETSAT MTG LI AFA) + sis/gorus katmani.
# Iki YENI modul (reality-lightning.js, reality-fog.js) ve bunlarin index.html
# baglama noktalari. Kapi 5 kasitli bozmayla sinandi, 5/5 yakaladi:
#   1) renderWeatherUI gozlemi tasimayi birakirsa
#   2) `valid` 10 km yerine 25 km halkasindan uretilirse (Amasra kurali)
#   3) `cape` saatlik listeden duserse
#   4) yeni modul WHITELIST disi kalirsa
#   5) uretici hic cagrilmazsa
node tests/yildirim-ve-sis-v10.8.23.test.cjs

# v10.8.23 (19.09.2026) — Sis: GERCEK cagiran (buildFogContext) + modul sozlesmesi
# + EN/DE hero cumleleri. Bolu vakasi (wttr tam sayi km "0" -> 0 m / cok yogun
# sis), model kodunun olcum sayilmasi ve Mist=SIS hatalarini kilitler. Eski
# modulle kosturuldu: 16 bulguyla KIRMIZI yandi.
node tests/sis-baglam-v10.8.23.test.cjs

# v10.8.23 (19.09.2026) — Server bug avi B4: Open-Meteo 429 kota reddi artik
# "baglanamadi" diye etiketlenmez; hata kutusu oneki EN/DE cevrilir.
node tests/kota-reddi-429-v10.8.23.test.cjs

# v10.8.25 (19.09.2026) — Yagis haritasi veriye bagli acilis zoom'u (Ariano Irpino 61 km vakasi).
# Konum kuru ama yakin cevrede yagis varsa (NEARBY_WET) z8 (~+-80 km) acilir, pikseller kadraja girer.
node tests/yagis-haritasi-acilis-zoom-v10.8.25.test.cjs
