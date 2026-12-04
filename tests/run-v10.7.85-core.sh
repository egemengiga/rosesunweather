#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.84-core.sh

# --- v10.7.85 sözleşmesi ---
#
# ARAYÜZ KABUĞU: üst bildirim çubuğu, kart parıltısı, en üste dön, yardım
# penceresi, yenileme tuşu.
#
# İki şeyi özellikle kilitler:
#  1. PERFORMANS — parıltı yalnız `#appCardStack`'in DOĞRUDAN çocuklarına
#     (~15 kart) uygulanır. Torunlara yayılırsa 80+ elemana sürekli animasyon
#     düşer ve mobilde takılma başlar.
#  2. BAĞIMSIZLIK — karar motoru arayüz kabuğuna SIKI bağlanamaz; parıltı
#     çağrıları savunmacıdır, kabuk yoksa tahmin akışı etkilenmez.
node tests/arayuz-kabugu-v10.7.85.test.cjs
