#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.74-core.sh

# --- v10.7.75 sözleşmeleri ---
# Teyitli maksimum alçak bulut çıpası: kaba modellerin çözemediği alçak tabaka
# ortalamayla silinemez; ama teyit yoksa tek model gürültüsü de yükseltemez.
node tests/teyitli-alcak-bulut-capasi-v10.7.75.test.cjs
