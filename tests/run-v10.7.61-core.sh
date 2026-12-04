#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.61}" bash tests/run-v10.7.60-core.sh
node tests/metric-tone-v10.7.61.test.cjs
node tests/metric-tone-live-dom-v10.7.61.test.cjs

echo "v10.7.61 deterministic core + semantic metric tone: PASS"
