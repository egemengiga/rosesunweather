#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "cekirdek zincir hedef surum: v${GH_SURUM}"
bash tests/run-v10.7.98-core.sh
# v10.7.99: acik-gokyuzu UV kacisi yalniz yagisa degil BULUTA da bakmali.
node tests/uv-bulut-kacisi-v10.7.99.test.cjs
node tests/scientific-units-v10.7.99.test.cjs
# v10.7.99: hero ozetindeki UV koruma esigi WHO bantlariyla (3 / 6) hizali olmali.
node tests/uv-ozet-esigi-v10.7.99.test.cjs
# v10.7.99: uretim deploy'u yayin dizinini kirli birakmamali (commit adimi).
node tests/deploy-yayin-dizini-senkron.test.cjs
