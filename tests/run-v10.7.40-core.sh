#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic weather/provider/UI gate from v10.7.39.
bash tests/run-v10.7.39-core.sh

# v10.7.40: prevent same-name administrative polygon centroids from shadowing
# a real nearby settlement, while keeping legitimate distant admin regions.
node tests/search-administrative-centroid-v10.7.40.test.cjs

# Syntax-only gate for the v10.7.40 SW-aware/stale-aware live benchmark.
node --check tests/live-full-pipeline-benchmark-v10.7.40.cjs

echo "v10.7.40 deterministic core + administrative-centroid search guard: PASS"
