#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"
bash tests/run-v10.7.83-core.sh

# --- v10.7.84 sözleşmesi ---
#
# KİLİT/UYANIŞ TAKILMASI. Arka plan konum yoklaması, uçuştaki hava isteğini
# ve yerleşim oturumunu ÖLDÜRMEMELİ. Öldürürse `hideStatus()` hiç çalışmaz ve
# ekran "Core 3 modellerden ... çekiliyor" mesajında SONSUZA DEK asılı kalır
# (saha hatası, 05.09.2026: telefon kilitlenip ~10 dk sonra açıldığında).
#
# Test aynı zamanda gerçek konum değişiminin havayı HÂLÂ geçersiz kıldığını
# doğrular — v10.7.71 yarış koruması gevşetilmedi.
node tests/kilit-uyanis-takilma-v10.7.84.test.cjs
