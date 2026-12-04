#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Sürüm SABİT YAZILMAZ; 8 kanonik noktadan okunur.
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"

# v10.7.73'e kadar biriken bütün deterministik çekirdek, bulut ve iz-yağış
# invariantlarını tek kanonik tabandan devral.
bash tests/run-v10.7.73-core.sh

# --- v10.7.74 sözleşmeleri ---
#
# KURAL B: A-seviyesi doğrudan yer gözlemi (DWD/MRMS/ECCC/AMeDAS) production'da
# hero yağış gerçeğini bildirebilir; B-seviyesi uydu kestirimi bildiremez.
# Aynı test, deneysel karar kolunun production'da KAPALI kaldığını da kilitler.
node tests/kural-b-yer-gercegi-v10.7.74.test.cjs
