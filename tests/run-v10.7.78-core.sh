#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.76-core.sh

# --- v10.7.78 sözleşmeleri ---
# Gece teyitsiz alçak bulut koruması: gece tek modelin hayalet stratus/sis tahmini
# açık gökyüzünü ve uydunun açıklık gözlemini teyitsiz susturamaz.
node tests/gece-teyitsiz-alcak-bulut-v10.7.78.test.cjs
