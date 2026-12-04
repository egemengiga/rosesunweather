#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.85-core.sh

# --- v10.7.86 – v10.7.93 sözleşmeleri ---
#
# Bu testler v10.7.85'ten sonra yazıldı ama çekirdek zincire hiç bağlanmamıştı;
# yalnız elle çağrıldıkları için bir sürüm turunda sessizce atlanabiliyorlardı.
# Codex'in v10.7.92 bug avında ortaya çıkan test boşluğunun bir parçası buydu.
node tests/onbellek-ve-son-guncelleme-v10.7.87.test.cjs
node tests/tazeleme-kilidi-v10.7.88.test.cjs
node tests/tazeleme-niyet-kilidi-v10.7.90.test.cjs
node tests/bayat-slot-kapisi-v10.7.91.test.cjs
node tests/deneme-ve-yardim-zamanlamasi-v10.7.92.test.cjs

# --- v10.7.93 sözleşmesi ---
#
# DAVRANIŞ TESTİ (regex değil). Codex'in bug avı, v10.7.92 testinin yapısal
# kontrolle yetindiğini ve şunları kaçırdığını gösterdi:
#  · `ensemble?.current || best` ile bayat current'ın geri alınması (P1-1)
#  · üç denemenin ilk açılış/arama/GPS akışlarını hiç kapsamaması (P1-2)
#  · retry beklerken konum değişince eski koordinatın yeniden çağrılması (P1-3)
#  · başarının BAŞKA konumun timestamp'iyle ilan edilmesi (P1-3)
#  · updatefound/controllerchange arasındaki yardım penceresi yarışı (P2-1)
#  · gizli sekmede duyurunun tamamen kaybolması (P2-2)
node tests/davranis-retry-ve-bayat-slot-v10.7.93.test.cjs
