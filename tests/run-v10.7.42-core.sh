#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic weather/provider/UI gate from v10.7.41.
bash tests/run-v10.7.41-core.sh

# v10.7.42 hotfix only: WTTR "stale health check" must not be reported with the
# same alarm language as a measured provider failure. Decision weight stays 0%
# in both cases; only the user-facing text differs.

# Re-run the permanent language leak guard after the new notice strings.
node tests/i18n-leak.test.cjs

# Syntax-only gate for the v10.7.42 20-location live benchmark.
node --check tests/live-20-locations-v10.7.42.cjs

# Canonical version consistency remains mandatory.
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.42 deterministic core + WTTR stale-health notice hotfix: PASS"
