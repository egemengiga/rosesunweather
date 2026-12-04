#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.81-core.sh

# --- v10.7.83 sözleşmesi ---
#
# SAATLİK doyuma yakınlık çıpası + MONOTONLUK.
#
# Fonksiyon v10.7.83'te yazılıp TEST'e dağıtıldı ama testi YOKTU; saha
# şikâyeti ("Şu An bulutlu, saatlik şerit 24 saat açık") tam oradaydı.
#
# Ayrıca MONOTONLUK sözleşmesini kilitler: kural bulutu YALNIZ artırabilir.
# Bu, iki ayrı ölçüm turunda yanlış anlaşıldı — azalan konumlar "hedefli
# iyileşme" diye raporlandı, oysa azalan bir değişim koddan gelemez, ölçüm
# penceresi içindeki hava/model kaymasıdır.
node tests/saatlik-doyuma-yakin-capa-v10.7.83.test.cjs
