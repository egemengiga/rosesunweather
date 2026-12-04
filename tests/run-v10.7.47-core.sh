#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic gate from v10.7.46.
bash tests/run-v10.7.46-core.sh

# v10.7.47: arama sonuclari (yerellestirilmis ad, mukerrer birlestirme) ve
# sarilmamis dinamik metinlerin i18n kilidi.
node tests/i18n-leak.test.cjs

# Canonical version consistency remains mandatory.
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.47 deterministic core + arama/i18n sertlestirmesi: PASS"
