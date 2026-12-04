#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Sürüm SABİT YAZILMAZ; 8 kanonik noktadan okunur.
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"

# v10.7.71'e kadar biriken bütün deterministik çekirdek, gözlem ve bulut
# invariantlarını (v10.7.72 bulut restorasyon kilidi dahil) tek kanonik
# tabandan devral.
bash tests/run-v10.7.71-core.sh

# --- v10.7.73 sözleşmeleri ---
#
# KURAL A: Core 3 mutabakatlı iz yağışı Final Safety Gate tarafından
# buluta ezilemez (Kremmen 03.09.2026). Test yalnız yardımcıyı değil,
# gate'e bağlanmış olmasını da doğrular.
node tests/kremmen-core-consensus-v10.7.73.test.cjs

# Termal IR alçak bulut körlüğü: doğrudan güneş kanıtı yokken uydu maskesinin
# "açık" iddiası model bulutunu aşağı ezemez + katman duyarlı model tabanı.
# Konuma özel yama yasağı da bu testte sözleşmeyle kilitlidir.
node tests/termal-ir-alcak-bulut-v10.7.73.test.cjs
