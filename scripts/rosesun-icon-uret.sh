#!/usr/bin/env bash
set -euo pipefail

# RoseSun Weather logo v2 (gunes + gul + bulut) favicon / PWA / TEST ikon setini uretir.
# Kaynak: maintainer 31.10.2026 logo/tema paketi v2 (Drive RoseSun_Weather/02_Alt_Uygulamalar_ve_Tasarim/
# 2026-10-31_Logo_Tema_Uyumu_v10.8.99_OPUS), repoda assets/branding/v2/.
#   - Favicon PNG/ICO dosyalari paketin ONAYLI ciktilaridir ve aynen kopyalanir.
#   - v10.9.02: PWA ikonlarinin DORDU (any 192/512 + maskable 192/512) ayni maskable SVG'den,
#     ayni cizici ve ayni guvenli alanla cizilir; CANLI ile TEST arasinda YALNIZ zemin rengi
#     farklidir. any ve maskable bayt bayt aynidir: Android (WebAPK, Samsung Internet, eski
#     kisayol) hangisini secerse secsin goruntu ayni kalir. v10.9.01'de any ikonu yuvarlak
#     kutulu ve kenara dayaliydi (on plan %7-%93); maskesiz kisayolda logo kenarlara tasiyordu.
#     assets/branding/v2/png/ altindaki paket PWA PNG'leri arsiv olarak durur, kullanilmaz.
#   - Apple ikonu SVG'den TAM DOLU cizilir: iOS saydam koseleri siyaha boyar.
#   - assets/branding/RoseSunWeather-icon.png (Rusca paylasim gorselinin kaynagi) tam dolu 1024 px.
#   - TEST ikonlari ayni logo, MOR zemin: production ile karismaz, ana sembol ayni kalir.
# v1 (bordo gul + dalga) ffmpeg kirpma ile uretiliyordu; git gecmisinde (v10.9.00 ve oncesi).
# SVG cizici ffmpeg librsvg. v10-5-14-source bu betigin kapsaminda degildir.
cd "$(dirname "$0")/.."
V2="assets/branding/v2"
command -v ffmpeg >/dev/null || { echo "HATA: ffmpeg gerekli." >&2; exit 1; }
# Once tam cikti alinir: grep -q ilk eslesmede cikinca ffmpeg SIGPIPE alir ve pipefail
# bunu hata sayar (v10.8.10 deploy_all.sh dersi).
COZUCULER="$(ffmpeg -hide_banner -decoders 2>/dev/null)"
[[ "${COZUCULER}" == *librsvg* ]] || { echo "HATA: ffmpeg librsvg (SVG) destegi yok." >&2; exit 1; }

for dosya in favicon.ico favicon-16x16.png favicon-32x32.png; do
  test -f "${V2}/png/${dosya}" || { echo "HATA: kaynak yok: ${V2}/png/${dosya}" >&2; exit 1; }
  cp "${V2}/png/${dosya}" "${dosya}"
done

GECICI="$(mktemp -d)"
trap 'rm -rf -- "${GECICI}"' EXIT

# degistir <dosya> <eski> <yeni>: metin dosyada TAM BIR KEZ gecmeli, yoksa dur.
degistir() {
  local adet
  adet="$(grep -o -F -- "$2" "$1" | wc -l)"
  [ "${adet}" = "1" ] || { echo "HATA: $1 icinde '$2' ${adet} kez (beklenen 1)" >&2; exit 1; }
  python3 -I -c 'import sys
p, a, b = sys.argv[1:]
s = open(p, encoding="utf-8").read()
open(p, "w", encoding="utf-8").write(s.replace(a, b, 1))' "$1" "$2" "$3"
}
# ciz <svg> <boyut> <cikti.png> [pix_fmt]
ciz() {
  ffmpeg -hide_banner -loglevel error -y -width "$2" -height "$2" -i "$1" \
    -frames:v 1 -pix_fmt "${4:-rgba}" "$3"
}
TAM_KARE='<rect x="0" y="0" width="512" height="512"'
YUVARLAK='<rect x="10" y="10" width="492" height="492" rx="116"'

# Uretim PWA: any = maskable, tam dolu lacivert zemin, on plan guvenli alanda.
for boyut in 192 512; do
  ciz "${V2}/rosesun-icon-maskable.svg" "${boyut}" "icon-maskable-${boyut}.png" rgb24
  cp "icon-maskable-${boyut}.png" "icon-${boyut}.png"
done

# Uretim: tam dolu Apple ikonu (acik zemin) ve tam dolu marka kaynagi (lacivert zemin).
cp "${V2}/rosesun-icon-light.svg" "${GECICI}/apple.svg"
degistir "${GECICI}/apple.svg" "${YUVARLAK}" "${TAM_KARE}"
ciz "${GECICI}/apple.svg" 180 apple-touch-icon.png rgb24
cp "${V2}/rosesun-icon-neutral.svg" "${GECICI}/marka.svg"
degistir "${GECICI}/marka.svg" "${YUVARLAK}" "${TAM_KARE}"
ciz "${GECICI}/marka.svg" 1024 assets/branding/RoseSunWeather-icon.png rgb24

# TEST: ayni cizim, mor zemin.
mkdir -p assets/test-pwa
cp "${V2}/favicon.svg" "${GECICI}/t-favicon.svg"
degistir "${GECICI}/t-favicon.svg" 'fill="#12253B"' 'fill="#6D28D9"'
for boyut in 16 32 48 64; do ciz "${GECICI}/t-favicon.svg" "${boyut}" "${GECICI}/t-favicon-${boyut}.png"; done
cp "${GECICI}/t-favicon-16.png" assets/test-pwa/favicon-16x16.png
cp "${GECICI}/t-favicon-32.png" assets/test-pwa/favicon-32x32.png
ffmpeg -hide_banner -loglevel error -y \
  -i "${GECICI}/t-favicon-16.png" -i "${GECICI}/t-favicon-32.png" \
  -i "${GECICI}/t-favicon-48.png" -i "${GECICI}/t-favicon-64.png" \
  -map 0 -map 1 -map 2 -map 3 -c:v png -f ico assets/test-pwa/favicon.ico

cp "${V2}/rosesun-icon-maskable.svg" "${GECICI}/t-maskable.svg"
degistir "${GECICI}/t-maskable.svg" 'stop-color="#182A44"' 'stop-color="#5B21B6"'
degistir "${GECICI}/t-maskable.svg" 'stop-color="#081524"' 'stop-color="#2E1065"'
for boyut in 192 512; do
  ciz "${GECICI}/t-maskable.svg" "${boyut}" "assets/test-pwa/icon-maskable-${boyut}.png" rgb24
  cp "assets/test-pwa/icon-maskable-${boyut}.png" "assets/test-pwa/icon-${boyut}.png"
done

cp "${GECICI}/apple.svg" "${GECICI}/t-apple.svg"
degistir "${GECICI}/t-apple.svg" 'stop-color="#F6FDFF"' 'stop-color="#F3E8FF"'
degistir "${GECICI}/t-apple.svg" 'stop-color="#DCEFFC"' 'stop-color="#DDD6FE"'
ciz "${GECICI}/t-apple.svg" 180 assets/test-pwa/apple-touch-icon.png rgb24

echo "RoseSun logo v2: uretim 8 dosya + marka kaynagi + TEST 8 dosya yazildi."
