#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.66}" bash tests/run-v10.7.65-core.sh
node tests/live-20-gate-contract.test.cjs
node tests/i18n-leak.test.cjs

echo "v10.7.66 deterministic core + wttr desc / second rvNote translation lock: PASS"
