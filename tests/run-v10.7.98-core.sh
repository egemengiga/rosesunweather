#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "cekirdek zincir hedef surum: v${GH_SURUM}"
bash tests/run-v10.7.97-core.sh
# v10.7.98: arama yazma veya vazgecmede auto_gps_enabled anahtari bozulmamali.
node tests/gps-arama-vazgecme-v10.7.98.test.cjs
