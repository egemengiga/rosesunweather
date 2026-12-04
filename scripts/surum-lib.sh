#!/bin/bash
# ============================================================================
# Gercek Hava Durumu - Ortak Surum Okuma Kutuphanesi
# ----------------------------------------------------------------------------
# Surum numarasinin bulundugu 8 KANONIK nokta:
#   1. index.html          -> <title>...vX.Y.Z</title>
#   2. index.html          -> .rgb-gradient-text rozet div'i
#   3. index.html          -> document.title = `... - vX.Y.Z`
#   4. service-worker.js   -> 1. satirdaki yorum
#   5. service-worker.js   -> CACHE_NAME = "gercek-hava-vX-Y-Z"  (tire formatli)
#   6. manifest.webmanifest
#   7. index.html          -> gh_sw_reloaded_vX_Y_Z  (alt cizgili, SW reload guard)
#   8. index.html          -> suncalc.js?v= / reality-cloud.js?v= /
#                             reality-precip.js?v= / service-worker.js?v=
#                             (cache-busting, "v" oneki YOK)
#
# 7 ve 8 numarali noktalar 17.08.2026'da eklendi. Once yalniz 6 nokta denetleniyordu
# ve v10.7.30 turunda 8. nokta atlandi: reality-cloud.js?v= eski kaldigi icin
# tarayicilar duzeltilmis dosya yerine cache'teki eskisini yukluyordu, yani
# duzeltme canliya cikmasina ragmen HIC calismayacakti. Hook o turda sessiz kaldi.
#
# DIKKAT: index.html icinde ~33 farkli TARIHSEL surum string'i vardir
# (satir ici kod yorumlari: "// v10.5.66: ..."). Bu yuzden ASLA dosyanin
# tamaminda genel arama yapilmaz; yalnizca yukaridaki desenlere bakilir.
# ============================================================================

SURUM_DESEN='v10\.[0-9]+\.[0-9]+'

# surum_title <index.html icerigi dosyasi>
# v10.9.44+: SEO <title> surum icermez; once <meta name="gh-version"> okunur,
# eski commit/rollback/test fiksturleri icin <title>'a geri dusulur.
surum_title() {
    local meta
    meta=$(grep -m1 '<meta name="gh-version"' "$1" | grep -oE "$SURUM_DESEN" | head -1)
    if [ -n "$meta" ]; then
        echo "$meta"
        return 0
    fi
    grep -m1 '<title>' "$1" | grep -oE "$SURUM_DESEN" | head -1
}

# surum_rozet <index.html icerigi dosyasi>
# NOT: 'rgb-gradient-text' sinifi dosyada 6+ yerde gecer (CSS tanimi, imza,
# akordiyon etiketleri...). Yalnizca ICINDE surum numarasi olan satiri aliriz.
surum_rozet() { grep 'rgb-gradient-text' "$1" | grep -E "$SURUM_DESEN" | head -1 | grep -oE "$SURUM_DESEN" | head -1; }

# surum_dinamik_title <index.html icerigi dosyasi>
# v10.9.44+: dinamik baslik dil bazli SEO metnidir; uygulama surumu GH_APP_VERSION sabitiyle takip edilir.
surum_dinamik_title() {
    local gh_ver
    gh_ver=$(grep -m1 'const GH_APP_VERSION' "$1" | grep -oE "$SURUM_DESEN" | head -1)
    if [ -n "$gh_ver" ]; then
        echo "$gh_ver"
        return 0
    fi
    grep -m1 'document\.title *=' "$1" | grep -oE "$SURUM_DESEN" | head -1
}

# surum_sw_yorum <service-worker.js icerigi dosyasi>
surum_sw_yorum() { head -3 "$1" | grep -oE "$SURUM_DESEN" | head -1; }

# surum_sw_cache <service-worker.js icerigi dosyasi>  -> tire formatini noktaya cevirir
surum_sw_cache() {
    local ham
    ham=$(grep -m1 'CACHE_NAME' "$1" | grep -oE 'v10-[0-9]+-[0-9]+' | head -1)
    [ -n "$ham" ] && echo "${ham//-/.}"
}

# surum_manifest <manifest.webmanifest icerigi dosyasi>
surum_manifest() { grep -oE "$SURUM_DESEN" "$1" | head -1; }

# surum_reload_key <index.html icerigi dosyasi>
# gh_sw_reloaded_v10_7_32 -> v10.7.32  (alt cizgili format noktaya cevrilir)
# Atlanirsa service worker reload guard eski anahtarda kalir ve sicak yukseltmede
# sayfa yenileme davranisi bozulur.
surum_reload_key() {
    local ham
    ham=$(grep -m1 'gh_sw_reloaded_' "$1" | grep -oE 'v10_[0-9]+_[0-9]+' | head -1)
    [ -n "$ham" ] && echo "${ham//_/.}"
}

# surum_asset_query <index.html icerigi dosyasi> <dosya adi>
# ./reality-cloud.js?v=10.7.32 -> v10.7.32
# DIKKAT: bu noktada "v" oneki YOKTUR (?v=10.7.32), digerlerinden farklidir.
# Atlanirsa tarayici guncellenen JS dosyasini cache'ten eski haliyle sunar.
surum_asset_query() {
    local satir ham
    satir=$(grep -m1 -F "$2?v=" "$1")
    [ -z "$satir" ] && return 0
    ham=$(echo "$satir" | grep -oE '\?v=10\.[0-9]+\.[0-9]+' | head -1 | grep -oE '10\.[0-9]+\.[0-9]+')
    [ -n "$ham" ] && echo "v$ham"
}
