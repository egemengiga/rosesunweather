#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "cekirdek zincir hedef surum: v${GH_SURUM}"
bash tests/run-v10.7.99-core.sh
# v10.8.00+: Mevsimsel ve takvimsel tema sistemi sozlesmesi ve olasilik matrisi
node tests/mevsimsel-tema.test.cjs
# v10.8.00: yardim penceresi saha bulgulari (mobil odak, reload ertelemesi,
# duyurunun dil degisiminde yeniden cevrilmesi, Almanca umlaut).
node tests/yardim-penceresi-v10.8.00.test.cjs
