#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "cekirdek zincir hedef surum: v${GH_SURUM}"
bash tests/run-v10.7.94-core.sh
# v10.7.95: Codex/Astra denetim bulgularinin (F1-F6, L1, T1) kilitleri.
# Yeni dosya eklenmedi; ilgili sozlesmeler mevcut testlere islendi ve
# asagidaki uc kapi yeni davranisi dogrudan calistirir.
node tests/davranis-retry-ve-bayat-slot-v10.7.93.test.cjs
node tests/tazeleme-kilidi-v10.7.88.test.cjs
node tests/metric-tone-v10.7.61.test.cjs
# 2. tur denetim bulgulari: GERCEK getWeather ile cizim/GPS/hamle senaryolari.
# Bu uc kusur, getWeather'i taklit eden testlerden kacmisti.
node tests/denetim-bulgulari-v10.7.95.test.cjs
