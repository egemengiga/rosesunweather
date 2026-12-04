#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"

# v10.7.81 doyuma yakınlık sözleşmesini DÜZELTİR (gündüz kapısı kaldırıldı,
# maksimum yerine medyan). Sözleşme dosyası aynı olduğu için yeni bir test
# eklenmez; v10.7.80 zinciri onu zaten koşar ve güncel hâli denetler.
bash tests/run-v10.7.80-core.sh
