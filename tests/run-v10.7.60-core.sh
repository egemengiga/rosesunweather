#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.60}" bash tests/run-v10.7.59-core.sh
node tests/cloud-mask-transition-arbiter-v10.7.60.test.cjs

echo "v10.7.60 deterministic core + bounded transition uncertainty arbiter: PASS"
