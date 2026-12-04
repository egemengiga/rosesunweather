#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.79-core.sh

# --- v10.7.80 sözleşmesi ---
#
# Doyuma yakınlık: teyit kapısına üçüncü yol. Test İKİ ZIT saha vakasını
# BİRLİKTE kilitler (04.09 22:00 gökyüzü açık / 05.09 06:00 gökyüzü bulutlu);
# tek vaka kilitlemek yetmez, eşik ters yöne kayarsa diğeri sessizce bozulur.
node tests/doyuma-yakin-alcak-bulut-v10.7.80.test.cjs
