#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.64}" bash tests/run-v10.7.63-core.sh
node tests/i18n-leak.test.cjs

echo "v10.7.64 deterministic core + rvNote EN/DE translation lock: PASS"
