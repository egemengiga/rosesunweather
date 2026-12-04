#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.62}" bash tests/run-v10.7.61-core.sh
node tests/uv-risk-band-v10.7.62.test.cjs

echo "v10.7.62 deterministic core + UV risk band labelling: PASS"
