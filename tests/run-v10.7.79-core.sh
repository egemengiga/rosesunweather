#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.78-core.sh

# --- v10.7.79 sözleşmeleri ---
# Konum otomatik tazeleme & hareket algılama:
# Yürüyüş mesafesinde (500m-1.5km) enableHighAccuracy: true ile mahalle geçişi
# algılanır; bayatlama (10 dk) ve periyodik hareket (2.5 dk) döngülerinde sessizce doğrulanır.
node tests/konum-otomatik-tazeleme-v10.7.79.test.cjs
