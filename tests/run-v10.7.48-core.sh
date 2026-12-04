#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic gate from v10.7.47.
bash tests/run-v10.7.47-core.sh

# v10.7.48: Open-Meteo PPLC/PPLA label semantics + localized capital ranking.
node tests/search-label-ranking-v10.7.48.test.cjs
node --check tests/altin-vakalar.test.cjs
node --check tests/lib/arama-motoru.cjs

# Keep canonical language/version gates explicit at the new release boundary.
node tests/i18n-leak.test.cjs
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.48 deterministic core + search label/ranking hardening: PASS"
