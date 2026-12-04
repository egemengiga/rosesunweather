#!/usr/bin/env bash
# DEPLOY KAPISI — her yayin oncesi zorunlu.
#
# Kullanim:
#   bash tests/run-deploy-kapisi.sh                 # yerel calisma dizini
#   GH_HEDEF=https://test.rosesunweather.com/ bash tests/run-deploy-kapisi.sh
#
# Icerik:
#  1) ALTIN VAKA SETI — gercek kullanimda bulunmus her hatanin kalici kilidi.
#     Yeni bir hata bulunup duzeltildiginde vakasi tests/altin-vakalar.test.cjs
#     icine eklenir; bir daha sessizce geri donemez.
#  2) MANTIK SOZLESMESI (10.09.2026 eklendi) — meteorolojik uc senaryolarda
#     fizik, veri yoklugu ve tavsiye mantigi. Altin vakalar GECMIS hatalari
#     kilitler; bu kapi GELECEK mantik gerilemelerini yakalar. Canli hava
#     dondurucu sogugu veya kutup gecesini garanti etmez, senaryo eder.
#     Yaklasik 40 sn (cekirdek 6 senaryo); GH_TAM_SET=1 ile 12 senaryo.
#
# Rastgele fuzzing bu kapinin parcasi DEGILDIR ve zorunlu tutulmaz.
set -uo pipefail
cd "$(dirname "$0")/.."

HEDEF="${GH_HEDEF:-yerel}"

# v36: production observation decision + coordinate/nodata fallback contracts.
# Browser replay is offline and uses archived raw PNGs, never the live quota.
if ! node tests/hafif-yagis-v10.9.62.test.cjs || ! node tests/rainviewer-motion-v10.9.62.test.cjs || ! node tests/rainviewer-continuity-v10.9.37.test.cjs || ! node tests/rainviewer-v10.9.36.test.cjs || ! node tests/precip-active-v10.9.36.test.cjs || ! node tests/rainviewer-dom-v10.9.36.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (aktif yagis / kaynak fallback / koordinat)"
  exit 1
fi
echo "=== DEPLOY KAPISI ==="
echo "hedef: $HEDEF"
echo

# Rain accumulation intervals and chronological onset, including quota-free
# fixed-clock and real DOM controls in TR/EN/DE.
if ! node tests/yagis-zaman-cizgisi-v10.8.85.test.cjs || ! GH_HEDEF="$HEDEF" node tests/yagis-zaman-dom-v10.8.85.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (v85 rain timeline)"
  exit 1
fi

# v10.8.63 current/hourly/daily missing-data and timestamp cases, actual DOM in three languages.
if ! GH_HEDEF="$HEDEF" node tests/meteoroloji-bugavi-dom-v10.8.63.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (meteoroloji saat / eksik veri / olasilik DOM)"
  exit 1
fi

# sample_site heavy-entry / rain-end source separation, bidirectional offline DOM.
if ! node tests/yagis-siddeti-kapanma-v10.8.59.test.cjs || ! GH_HEDEF="$HEDEF" node tests/yagis-siddeti-kapanma-dom-v10.8.59.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (rain intensity / closure)"
  exit 1
fi

# Marmarakoy rainy/moderate UV + clear high UV + timed glare + night, real DOM.
if ! GH_HEDEF="$HEDEF" node tests/gunes-aksesuar-dom-v10.8.58.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (sun accessories / glare DOM)"
  exit 1
fi

# v10.8.65 rezillik avi: soguk ozet, ruzgar/yarimkure, kar, semsiye satiri,
# aksam UV, haftalik iz toplami, kamasma gerekcesi, cam celiskisi, don; 3 dil.
if ! GH_HEDEF="$HEDEF" node tests/rezillik-avi-v10.8.65.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (rezillik avi v10.8.65 / tavsiye tutarliligi DOM)"
  exit 1
fi

# Canonical text, context invalidation and protected subtree boundaries.
if ! GH_HEDEF="$HEDEF" node tests/i18n-node-cache-v10.8.64.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (translation node cache / source / scope)"
  exit 1
fi

# P0 field replay is quota independent; no missing live data can silently skip it.
if ! node tests/bandirma-yagis-bulut-v10.8.57.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (Bandirma P0 replay)"
  exit 1
fi

# Real historical responses are hash-pinned; reanalysis is context only.
if ! node tests/open-meteo-history-v10.8.57.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (Open-Meteo historical replay)"
  exit 1
fi

if ! GH_HEDEF="$HEDEF" node tests/bandirma-yagis-bulut-dom-v10.8.57.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (Bandirma P0 DOM)"
  exit 1
fi

# Loading state must settle even when a provider's fallback takes >15s.
# Independent of live-provider quotas, so this also runs on partial gates.
if ! node tests/yukleme-yasam-dongusu.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (yukleme yasam dongusu)"
  exit 1
fi
if ! node tests/harita-govde-timeout.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (harita govde zaman asimi)"
  exit 1
fi
# wttr.in kaynagi karar motorundan ve arayuzden tamamen cikarildi (v10.8.28).
# Geri sizmasin: cekirdek dosyalarda iz, karar harmaninda dis-tanik terimi,
# olu i18n anahtari veya wttr'e ozel test dosyasi kalirsa iniş reddedilir.
# "Dis kaynak cokse de ana yukleme yolu kilitlenmez" ozelligi artik
# kaynak-dayanikliligi.test.cjs tarafindan korunuyor.
if ! node tests/wttr-sokum-v10.8.28.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (wttr sokum sozlesmesi)"
  exit 1
fi
# Kontrol gruplu: tam senaryo da veri uretemezse saglayici kesintisidir, ATLANDI der.
if ! node tests/kaynak-dayanikliligi.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (kaynak dayanikliligi)"
  exit 1
fi
# Dagitim betiginin surum okuma yollari (calisma agaci / gecerli ref / gecersiz ref).
# SIGPIPE ureten 'git show | grep' deseni geri gelirse burada yakalanir.
if ! bash tests/deploy-surum-okuma.test.sh; then
  echo "DEPLOY KAPISI: BASARISIZ (deploy surum okuma)"
  exit 1
fi
# Gecici karo hatasindan sonra sayfa yenilemeden toparlanma; istek dongusu yok.
if ! node tests/harita-toparlanma-v10.8.11.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (harita karo toparlanma)"
  exit 1
fi

# v10.8.23 — Uydu yildirim gozlemi hero kapisi (gercek Chromium, sahte saglayici).
# NEDEN KAPIDA: bu vaka canli veriyle tekrarlanamaz, firtina gecer gider.
# Olculen kok neden: DIRECT_LIGHTNING gozlemi geldigi halde Final Safety Gate
# hero'yu model yagis mutabakatiyla geri eziyordu (Moregnano 18.09.2026).
# Negatif kontrol ayni testtedir: 25-60 km gozlemi hero yer gercegine
# YUKSELTILMEZ (Amasra kurali) ve gozlem kalkinca firtina hero'su takilmaz.
if ! node tests/yildirim-hero-kapisi-v10.8.23.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (yildirim gozlemi hero kapisi)"
  exit 1
fi

# v10.8.25 — Yağış haritası veriye bağlı açılış zoom'u & Ariano Irpino 61 km vakası ve yan etki kapısı.
# Zorunlu kapı: doğrudan yağışta z10 korunması, NEARBY_WET'te z8, kuru durumda yan etki koruması
# (Bandırma z10 kalmalı, Ariano Irpino z8 genişlemeli) ve kullanıcı zoom tercihi koruması.
if ! node tests/yagis-haritasi-acilis-zoom-v10.8.25.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (yagis haritasi acilis zoomu ve yan etki kapisi)"
  exit 1
fi

# v10.8.26 — İki yönlü gecikmiş açık maske & açılma/kapanma geçiş kapısı (Bandırma 19.09.2026 vakası).
# Zorunlu kapı: FES yayın gecikmesi (20 dk) tabanı, taze açık maskenin karantinaya alınmaması,
# gecikmiş açıkta karar modele %100 sapmaması (ağırlık 0 değil en fazla 0.30) ve bulut girişi/kapanma
# (Bandırma 25.08) tabanının korunması.
if ! node tests/delayed-clear-bidirectional-v10.8.26.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (iki yonlu gecikmis acik maske kapisi)"
  exit 1
fi

# v10.8.76 — Gecikmis-acik gunduz dallarinda katman duyarli sinif (Ovaakca/Bursa 11.10.2026).
# Referans git c5033ad (CANLI v10.8.75) her kosuda okunur: gece ve gecikmis-acik disi
# dallar izgarada BIREBIR; gecikmis-acik gunduzde sayi ayni, etiket yalniz daha az
# bulutlu ve yalniz guclu alcak/orta yokken. DOM: Ovaakca negatif + Balkan pozitif
# (gercek fikstur + uydu taklidi; kota gerektirmez).
if ! node tests/gecikmis-acik-katman-sinifi-v10.8.76.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (gecikmis acik katman sinifi)"
  exit 1
fi
if ! GH_HEDEF="$HEDEF" node tests/ovaakca-balkan-dom-v10.8.76.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (Ovaakca/Balkan DOM regresyonu)"
  exit 1
fi
# v10.8.77 — Gece bulut kararsizligi (Marmarakoy/Balkan 11.10.2026 gecesi). Referans git
# b48370d (CANLI v10.8.76). Agsiz kilit: gece alan gozlemi (gunduz URL birebir, yerel
# piksele karsi degismezlik + monotonluk, gercek gece serisinde daha az ping-pong ve
# buyuk sicrama). DOM: merkez bulutlu/cevre acik, gece miktar kurali (+2 negatif),
# gunduz Balkan pozitif, EUMETSAT 503'te taze son gozlem (acilis + yenileme, 45 dk siniri).
if ! node tests/gece-alan-gozlemi-v10.8.77.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (gece alan gozlemi kilidi)"
  exit 1
fi
if ! GH_HEDEF="$HEDEF" node tests/gece-bulut-dom-v10.8.77.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (gece bulut DOM regresyonu)"
  exit 1
fi

# v10.8.27 — Sis çözücü fiziksel sınır, negatif görüş ve açıklık tabanı kapısı.
# Zorunlu kapı: sensör arızası/eksik veri negatif görüşün (<0) geçersiz sayılması,
# kuru havada sis üretilmemesi ve doymuş havada açıklığın 0°C altına inmemesi.
if ! node tests/reality-fog-v10.8.27.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (reality-fog fiziksel sinir kapisi)"
  exit 1
fi

# v10.8.31 — YILDIRIM/SIS KARDES TESTLERI (sessiz kapsam kaybi onarimi).
# NEDEN KAPIDA: v10.8.29'da kapi "TAMAM" verdi ama bu kardes test KIRMIZI
# idi; cunku yalniz run-v10.8.10-core.sh icinde kosuyordu. Kapi yesilken
# sozlesme kirmizi kalabiliyordu. Bu iki test CEVRIMDISI ve SABIT GIRDILI:
# "havada simsek var mi" diye sormazlar, gelen veriyi kodun dogru okudugunu
# dogrulamaya calisirlar. Ag/tarayici/kota gerektirmez.
#
# Kapsanan sinif: uydu gozlemi ("Simsek gozlendi") ile yedek/rapor yolu
# ("Gok gurultusu bildirildi") baslik ayriminin ve yasakli kaynak
# niteleyicilerinin korunmasi; sis baglam cozumlemesi.
if ! node tests/yildirim-ve-sis-v10.8.23.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (yildirim ve sis kardes sozlesmesi)"
  exit 1
fi
if ! node tests/sis-baglam-v10.8.23.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (sis baglam sozlesmesi)"
  exit 1
fi

# v10.8.72: Core 3 sis tahmin uzlasisi (model bazinda sinyal -> uzlasi; yalniz sunum).
# Bandirma 08.10.2026 altin fixture'i + global yanlis pozitif vakalari, agsiz.
if ! node tests/sis-tahmin-uzlasisi-v10.8.72.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (sis tahmin uzlasisi v10.8.72)"
  exit 1
fi

# v10.8.73: sis sunumu tam kapsam (anlik, saatlik, gun basligi, 7 gunluk dilim,
# gunluk ve haftalik ozet; yogunluk; sis disi ciktilar birebir). Karacabey 08.10 fixture'i, agsiz.
if ! node tests/sis-sunum-v10.8.73.test.cjs; then
  echo "DEPLOY KAPISI: BASARISIZ (sis sunumu v10.8.73)"
  exit 1
fi

# ── SAGLAYICI SAGLIK ON KONTROLU (10.09.2026) ────────────────────────────
# Altin vaka seti GERCEK saglayici verisi ister. Open-Meteo gunluk IP kotasi
# dolunca butun vakalar "nem=--", "slot=0" diye duser ve kapi KOD HATASI
# varmis gibi kirmizi olur. Bu yanlis sinyaldir: kotayi genelde test kosulari
# doldurur, canli kullanicilar kendi IP'lerinden gittigi icin etkilenmez.
#
# Kural degismiyor: kota doluyken kapi GECMIS SAYILMAZ. Ama "kod bozuk" ile
# "olcum yapilamadi" ayirt edilir ve ATLANDI olarak raporlanir — sessizce
# PASS sayilmaz (CLAUDE.md 5.7).
KOTA_DURUM=$(node -e "
fetch('https://api.open-meteo.com/v1/forecast?latitude=41&longitude=29&current=temperature_2m')
  .then(r => console.log(r.status)).catch(() => console.log('HATA'));
" 2>/dev/null)

if [ "$KOTA_DURUM" = "429" ]; then
  echo "UYARI: Open-Meteo gunluk IP kotasi dolu (HTTP 429)."
  echo "       Altin vaka seti gercek veri gerektirdigi icin KOSULAMIYOR."
  echo "       Bu bir kod hatasi DEGILDIR; olcum yapilamadi demektir."
  echo
  echo "ALTIN VAKA SETI: ATLANDI (saglayici kotasi) — dogrulama EKSIK"
  ALTIN_ATLANDI=1
else
  if ! GH_HEDEF="$HEDEF" node tests/altin-vakalar.test.cjs; then
    echo
    echo "DEPLOY KAPISI: BASARISIZ (altin vaka seti)"
    exit 1
  fi
  ALTIN_ATLANDI=0
fi

echo
# Mantik sozlesmesi senaryo verisiyle calisir; saglayici kotasindan bagimsizdir
# ve bu yuzden HEDEF ne olursa olsun kosulabilir.
if ! GH_HEDEF="$HEDEF" node tests/mantik-sozlesmesi.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (mantik sozlesmesi)"
  exit 1
fi

echo
# 3) GECE BULUT KORUMASI (10.09.2026) — canli EUMETSAT maskesi + METAR
#    dogrulamasindan cikan davranis kilidi. Gece IR maskesi alcak buluta
#    kordur; korumanin ve esiklerinin yerinde durdugu sinanir.
#    Tarayici ve saglayici kotasi gerektirmez (~1 sn).
# v10.8.43: acilista dogrulanmamis model yagisi kesin gosterilmez (gercek
# Chromium, zaman damgali). maintainer saha gozlemi: once "Mikro Gecis", sonra
# "Parcali Bulutlu" + erken "Analiz tamamlandi".
if ! node tests/v10.8.43-acilis-dogrulama.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (acilis dogrulama durumu)"
  exit 1
fi
# v10.8.44: acilista dogrulanmamis BULUT sinifi kesin gosterilmez; uydu gelince
# tek adim; taze son uydu gozlemi (yasi yeniden hesaplanmis) sert yenilemede de
# kullanilir. EUMETSAT WMS taklidi, gercek sayfa yenilemesi dahil.
if ! node tests/v10.8.44-bulut-acilis.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (bulut acilis dogrulamasi)"
  exit 1
fi
# v10.8.45: acik tema (Soft Sky) + Acik/Koyu/Sistem + yenilik karti. Gercek
# Chromium: her Tailwind renk sinifinin acik karsiligi, ilk cizimde acik
# (titreme yok), WCAG kontrast (senaryo x mevsim x cihaz x arayuz durumu),
# tercih kaliciligi, Sistem taklidi, eski kullanici gecisi, kart bir kez.
if ! node tests/v10.8.45-acik-tema.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (acik tema)"
  exit 1
fi
# v10.8.48: DST / saat dilimi. Gercek Open-Meteo yanitlari (fikstur, kota
# gerektirmez) uygulamanin kendi fetchModel hattindan gecer; gunes olaylari,
# Sabah/Oglen/Aksam/Gece pencereleri ve dun/yarin takvim gunu Intl/IANA ile
# satir satir denetlenir (Auckland/Sidney/Berlin/NY/LA + Istanbul/Tokyo/
# Kolkata/Kiritimati). Duzeltme oncesi 182/976 kontrol kirmiziydi.
if ! GH_HEDEF="$HEDEF" node tests/dst-saat-dilimi-v10.8.48.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (DST / saat dilimi)"
  exit 1
fi
# v10.8.48 (ek): DST gunluk toplamlar (maks/min/yagis/kar/olasilik/ruzgar/yon/
# kod gercek yerel gune; 23/25 saatlik gun, sinir saatinde tuzak degerler) ve
# v10.8.47 bicimli acilis onbelleginden yanlis gunes saati gorunmemesi (ag
# bekletilir / yok). Duzeltme oncesi 304/2988 kontrol kirmiziydi.
if ! GH_HEDEF="$HEDEF" node tests/dst-gunluk-onbellek-v10.8.48.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (DST gunluk toplam / onbellek)"
  exit 1
fi
# v10.8.49: 8-15 gunluk tahmin (Core2 = ECMWF IFS + GFS). Sahte saglayici,
# kota gerektirmez. Dort test: (a) Core2 birlestirme, temkinli yagis/firtina,
# model uyumu, 7->8 siniri, yedekler, 1-7 Core3'un degismedigi, onbellek/SW;
# (b) TR/EN/DE metin, sizinti, dil degisiminde durum/konum korunmasi ve
# kart acikken dil degisimi maliyeti (esli olcum); (c) 8 IANA dilimi, tarayici
# LA'da, 23/25 saatlik gunler; (d) 320-1920 px x acik/koyu x TR/DE yerlesim.
# (e) yenilik notu + kilavuz maddesi (maintainer onayli metin): eski/yeni kullanici,
# TR/EN/DE, kilavuzdaki tus adi = ekrandaki gercek etiket, bir defalik.
for LR_TEST in long-range-v10.8.49 long-range-i18n-v10.8.49 long-range-timezone-v10.8.49 long-range-responsive-v10.8.49 yenilik-v10.8.49; do
  if ! GH_HEDEF="$HEDEF" node "tests/${LR_TEST}.test.cjs"; then
    echo
    echo "DEPLOY KAPISI: BASARISIZ (8-15 gunluk tahmin: ${LR_TEST})"
    exit 1
  fi
done
# v10.8.50: gece yalniz yuksek katmanli (ince sirus) gokyuzu "Yuksek Ince Bulut".
# Referans v10.8.49 (git b60c0a4) her kosuda cikarilir; genis girdi izgarasinda
# yalniz tanimli hucreler degisebilir (baska hicbir cikti degismez). Gercek vaka
# fiksturu (Marmarakoy 26.09.2026) + uydu taklidi; kota gerektirmez.
if ! GH_HEDEF="$HEDEF" node tests/gece-yuksek-ince-bulut-v10.8.50.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (gece yuksek ince bulut)"
  exit 1
fi
# v10.8.50: gozlem (yer radari/istasyon/uydu) hero'da yagis derken semsiye paneli
# "olculebilir yagis yok" demez (Weeping Water 26.09.2026; canli v10.8.49'da ayni).
if ! GH_HEDEF="$HEDEF" node tests/gozlem-yagis-panel-v10.8.50.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (gozlem yagis paneli)"
  exit 1
fi
# v10.8.51: H40B iz (<0.25 mm/sa) tek basina hero olmaz; model bazli alcak/orta
# engeli; gunduz gunes olculmeden "Gunesli" denmez; Best Match null != 0;
# Marmarakoy 26.09 10:05 gercek model + uydu radyasyonu kaydi.
if ! GH_HEDEF="$HEDEF" node tests/bulut-yagis-sinirlari-v10.8.51.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (bulut / zayif uydu yagisi sinirlari)"
  exit 1
fi
echo
# v10.8.52: gunluk ozette desteksiz iz yagisi toplanip semsiye onermez; aralik
# risk tasiyan ilk/son saattir (maintainer saha vakasi 26.09 17:16, gercek fikstur).
if ! GH_HEDEF="$HEDEF" node tests/yagis-ozet-iz-v10.8.52.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (gunluk ozet iz yagisi / semsiye araligi)"
  exit 1
fi
echo
# v10.8.52: ayni ozet araligi 6 saat diliminde + 5 DST gununde (23/25 sa), gece
# yarisini asan 23:00-03:00, bugun/yarin etiketi, saatlik kart ile ayni yerel saat.
if ! GH_HEDEF="$HEDEF" node tests/yagis-ozet-saat-dilimi-v10.8.52.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (gunluk ozet araligi saat dilimi / DST)"
  exit 1
fi
echo
# v10.8.53: cam silmede ayni olay tekrari, hafif yagisli aday ve gercek yagis
# bitisi; 12 saatlik kartta 6-12 saatteki anlamli yagisin trace dalina onceligi.
if ! node tests/v10.8.53-cam-silme-ve-12s-yagis.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (cam silme / 12 saatlik yagis karari)"
  exit 1
fi
echo
# v10.8.53 release kapisi: TEST ve CANLI farkli dakikalarda farkli upstream
# veri alabilir. Berlin/Riyad archived fixture ayni timestamp ve ayni input ile
# v10.8.52 (ffd1b59) ve v10.8.53 (f4ce870) kodunda replay edilir. Yalniz bu
# deterministik fark blocker'dir; live-vs-live oynakligi bilgi/uyaridir.
if ! node tests/deterministic-release-gate-v10.8.53.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (deterministic release replay)"
  exit 1
fi
echo
if ! node tests/gece-bulut-korumasi.test.cjs; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (gece bulut korumasi)"
  exit 1
fi

echo
# ── 4) KONTRAT TAKIMI (v10.8.31) ────────────────────────────────────────
# Cevrimdisi TUM sozlesme testlerini kosar. Amac: hicbir sozlesme testi
# "hicbir runner'da yok" durumuna dusemesin. Onceden 17 test oksuzdu ve
# kapi yalniz 14 test kosuyordu; run-v10.8.10-core.sh zinciri (180 test)
# kapiya hic bagli degildi. Bilinen borc testleri sesSizce atlanmaz,
# BORC olarak raporlanir.
if ! bash tests/run-kontrat-takimi.sh; then
  echo
  echo "DEPLOY KAPISI: BASARISIZ (kontrat takimi)"
  exit 1
fi

echo
if [ "${ALTIN_ATLANDI:-0}" = "1" ]; then
  echo "DEPLOY KAPISI: KISMI — mantik sozlesmesi gecti, altin vaka seti ATLANDI."
  echo "  Canli yayin icin kota sifirlandiktan sonra kapi TEKRAR kosulmalidir."
  echo "  TEST ortamina dagitim icin yeterlidir."
  exit 2
fi
echo "DEPLOY KAPISI: TAMAM"
