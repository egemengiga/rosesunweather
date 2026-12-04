#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.67}" bash tests/run-v10.7.66-core.sh
node tests/radar-umbrella-lab-v10.7.67.test.cjs

echo "v10.7.67 deterministic core + radar spatial support / umbrella monotonicity: PASS"
