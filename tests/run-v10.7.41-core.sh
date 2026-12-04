#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic weather/provider/UI gate from v10.7.40.
bash tests/run-v10.7.40-core.sh

# v10.7.41 hotfixes only: dynamic hero i18n and stricter same-name admin centroid suppression.
node tests/hero-dynamic-i18n-v10.7.41.test.cjs
node tests/search-administrative-centroid-v10.7.41.test.cjs

# Re-run the permanent language leak guard after the new composite render fixture.
node tests/i18n-leak.test.cjs

# Syntax-only gate for the v10.7.41 live/SW-aware benchmark.
node --check tests/live-full-pipeline-benchmark-v10.7.41.cjs

# Canonical version consistency remains mandatory.
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.41 deterministic core + dynamic-i18n + admin-centroid hotfix: PASS"
