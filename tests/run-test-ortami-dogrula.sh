#!/usr/bin/env bash
# TEST ORTAMI DOĞRULAMA — deploy SONRASI çalışır.
#
# Bu iki kapı, yerel çalışma ağacını değil YAYIMLANMIŞ test ortamını ölçer:
#   https://test.rosesunweather.com/
# Bu yüzden run-v10.7.68-core.sh içine konulamazlar; orada henüz deploy
# edilmemiş bir aday da geçerdi.
#
# Kullanım:
#   GH_DEPLOY_TARGET=test bash deploy_all.sh      # önce yayımla
#   bash tests/run-test-ortami-dogrula.sh         # sonra doğrula
#
# deploy_all.sh test modunda GH_TEST_DOGRULA=1 verilirse bunu kendisi çağırır.
set -uo pipefail
cd "$(dirname "$0")/.."

echo "=== TEST ORTAMI DOĞRULAMA ==="
export GH_TEST_URL="${GH_TEST_URL:-https://test.rosesunweather.com/}"
echo "hedef: ${GH_TEST_URL}"
echo

HATA=0
RATE_LIMITED=0

echo "--- 1/2: harita kaynak yönlendirme (Chromium) ---"
set +e
node tests/precip-map-v10.7.68.test.cjs
HARITA_RC=$?
set -e
if [ "$HARITA_RC" -eq 0 ]; then
  echo "harita kapisi: TAMAM"
elif [ "$HARITA_RC" -eq 75 ]; then
  echo "harita kapisi: RATE_LIMITED" >&2
  RATE_LIMITED=1
else
  echo "harita kapisi: BASARISIZ" >&2
  HATA=1
fi

echo
echo "--- 2/2: ağ kontratı (Chromium + CDP Network) ---"
set +e
node tests/precip-network-v10.7.68.test.cjs
AG_RC=$?
set -e
if [ "$AG_RC" -eq 0 ]; then
  echo "ag kontrati: TAMAM"
elif [ "$AG_RC" -eq 75 ]; then
  echo "ag kontrati: RATE_LIMITED" >&2
  RATE_LIMITED=1
else
  echo "ag kontrati: BASARISIZ" >&2
  HATA=1
fi

# v10.8.17: gece bulut maskesi canli WMS/CORS kapisi. Bu test v10.7.66'dan beri
# kirikti (dogrulanmamis rendered RGB'nin karar disi birakilmasini sart kosuyordu;
# o sozlesme v10.7.66 guarded-blend restorasyonunda bilerek kaldirilmisti) ve
# hicbir kapida degildi. Onarildi ve buraya baglandi: burasi zaten AG BAGIMLI
# dogrulama hattidir, cekirdek zincir agsiz kalmalidir. Saglayici erisilemezse
# test "DOGRULANAMADI" deyip zarifce cikar, sahte basarisizlik uretmez.
echo
echo "--- gece bulut maskesi (canli EUMETSAT WMS/CORS) ---"
if node tests/night-cloud-mask-v10.7.29.test.cjs; then
  echo "gece bulut maskesi: TAMAM"
else
  echo "gece bulut maskesi: BASARISIZ"
  HATA=1
fi

echo
if [ "${HATA}" -ne 0 ]; then
  echo "TEST ORTAMI DOĞRULAMA: BASARISIZ"
  exit 1
fi
if [ "${RATE_LIMITED}" -ne 0 ]; then
  echo "TEST ORTAMI DOĞRULAMA: RATE_LIMITED"
  exit 75
fi
echo "TEST ORTAMI DOĞRULAMA: TAMAM"
