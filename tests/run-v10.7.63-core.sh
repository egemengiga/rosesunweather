#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.63}" bash tests/run-v10.7.62-core.sh
node tests/core-display-majority-cloud-v10.7.63.test.cjs

echo "v10.7.63 deterministic core + layer-aware cloud majority guard: PASS"
