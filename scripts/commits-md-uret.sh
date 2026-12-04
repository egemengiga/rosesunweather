#!/bin/bash
# ============================================================================
# Gercek Hava Durumu - COMMITS.md Otomatik Uretici
# ----------------------------------------------------------------------------
# COMMITS.md dosyasi git log ciktisinin bire bir formatlanmis halidir.
# Elle yazilmasi gereksiz bir hata kaynagidir; bu betik dosyayi git
# gecmisinden yeniden uretir.
#
# Kullanim:
#   ./scripts/commits-md-uret.sh          -> COMMITS.md dosyasini yazar
#   ./scripts/commits-md-uret.sh --kontrol -> yazmaz, guncel mi diye bakar
#                                             (guncel degilse exit 1)
#
# Bu betik pre-push hook tarafindan otomatik cagrilir.
# ============================================================================

set -euo pipefail

PROJE_KOK="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJE_KOK"

HEDEF="COMMITS.md"
GECICI="$(mktemp)"
trap 'rm -f "$GECICI"' EXIT

# En yeniden en eskiye dogru, mevcut COMMITS.md formatiyla ayni:
#   ## <kisa-sha> — <gg.aa.yyyy SS:DD>
#   **<commit basligi>**
#
#   ---
#
# NOT: pre-push hook'unun attigi otomatik senkron commit'leri HARIC tutulur.
# Sebep: o commit'in SHA'si ancak commit atildiktan SONRA belli olur, dolayisiyla
# kendi kendini iceremez. Haric tutulunca dosya kalici olarak senkron kalir
# (aksi halde her push bir kayit geride birakirdi). Bu commit'ler zaten
# icerik tasimayan otomatik gurultudur.
SENKRON_DESEN='^docs: COMMITS\.md senkronizasyonu'

git log --invert-grep --grep="$SENKRON_DESEN" \
        --format='## %h — %ad%n**%s**%n%n---' \
        --date=format:'%d.%m.%Y %H:%M' > "$GECICI"

if [ "${1:-}" = "--kontrol" ]; then
    if diff -q "$HEDEF" "$GECICI" >/dev/null 2>&1; then
        echo "OK: COMMITS.md guncel."
        exit 0
    else
        echo "UYARI: COMMITS.md git gecmisi ile ayni degil."
        echo "Duzeltmek icin: ./scripts/commits-md-uret.sh"
        exit 1
    fi
fi

ONCEKI_SAYI=0
[ -f "$HEDEF" ] && ONCEKI_SAYI=$(grep -c '^## ' "$HEDEF" || true)

cp "$GECICI" "$HEDEF"

YENI_SAYI=$(grep -c '^## ' "$HEDEF")
echo "COMMITS.md uretildi: ${YENI_SAYI} commit (onceki: ${ONCEKI_SAYI})."
