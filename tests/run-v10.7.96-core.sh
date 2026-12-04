#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "cekirdek zincir hedef surum: v${GH_SURUM}"
bash tests/run-v10.7.95-core.sh
# v10.7.96: arama dayanikliligi — dort saglayici istegi de zaman asimli.
node tests/arama-dayaniklilik-v10.7.96.test.cjs
