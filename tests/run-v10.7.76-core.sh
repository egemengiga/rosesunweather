#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.75-core.sh

# --- v10.7.76 sözleşmeleri ---
#
# KURAL B ikinci yarısı: yer radarı kuru derken zayıf dış tanık tek başına
# hero'ya yağış yazdıramaz; çelişki şeffaf gösterilir.
# NOT: bu test AGY tarafından yazılmış fakat hiçbir kapıya bağlanmamıştı
# (yeşil görünüyor ama koşmuyordu). Buraya bağlandı.
node tests/kural-b-radar-kuru-celiski-v10.7.76.test.cjs

# Bulut çoğunluk emniyet freni: döngüsel UV vetosu kaldırıldı, yerine
# ağırlıklı ensemble bulutuna dayanan kaçış kapısı kondu.
node tests/bulut-cogunluk-freni-v10.7.76.test.cjs
