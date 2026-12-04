#!/bin/bash
# ============================================================================
# Gercek Hava Durumu - Git Hook Kurulum Betigi
# ----------------------------------------------------------------------------
# .git/hooks/ dizini git tarafindan versiyonlanmaz ve klonlara tasinmaz.
# Bu betik scripts/git-hooks/ altindaki (versiyonlanan) hook'lari
# .git/hooks/ icine symlink olarak baglar.
#
# Yeni bir cihazda (or. Sony) repo klonlandiktan sonra MUTLAKA calistirilmali:
#   ./scripts/hook-kur.sh
#
# sony_setup.sh bu betigi otomatik cagirir.
# ============================================================================

set -euo pipefail

KOK="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$KOK"

KAYNAK="$KOK/scripts/git-hooks"
HEDEF="$(git rev-parse --git-path hooks)"

YESIL='\033[0;32m'; SARI='\033[0;33m'; NORM='\033[0m'

mkdir -p "$HEDEF"

for hook in pre-commit pre-push; do
    if [ ! -f "$KAYNAK/$hook" ]; then
        echo -e "${SARI}ATLANDI:${NORM} $KAYNAK/$hook bulunamadi."
        continue
    fi
    chmod +x "$KAYNAK/$hook"

    # Mevcut ve bizim symlink'imiz degilse yedekle
    if [ -e "$HEDEF/$hook" ] && [ ! -L "$HEDEF/$hook" ]; then
        mv "$HEDEF/$hook" "$HEDEF/$hook.yedek-$(date +%Y%m%d_%H%M%S)"
        echo -e "${SARI}Mevcut $hook yedeklendi.${NORM}"
    fi

    ln -sf "../../scripts/git-hooks/$hook" "$HEDEF/$hook"
    echo -e "${YESIL}KURULDU:${NORM} $hook -> scripts/git-hooks/$hook"
done

chmod +x "$KOK/scripts/commits-md-uret.sh" 2>/dev/null || true

echo
echo "Git hook'lari aktif."
echo "  pre-commit : surum tutarliligi (6 kanonik nokta) + CHANGELOG.md zorunlulugu"
echo "  pre-push   : COMMITS.md otomatik senkronizasyonu"
echo "  Acil atlama: git commit --no-verify  /  git push --no-verify"
