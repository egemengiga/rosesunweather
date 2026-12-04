#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic gate from v10.7.48.
bash tests/run-v10.7.48-core.sh

# v10.7.49: multilingual PPLC/PPLA redundant-admin label normalization only.
node tests/search-label-v10.7.49.test.cjs
node --check tests/search-label-v10.7.49.test.cjs
node --check tests/altin-vakalar.test.cjs

# Keep canonical language/version gates explicit at the new release boundary.
node tests/i18n-leak.test.cjs
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.49 deterministic core + multilingual location-label normalization: PASS"
