#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.56}" bash tests/run-v10.7.55-core.sh
node --check tests/v10.7.56-trace-i18n.test.cjs
node tests/v10.7.56-trace-i18n.test.cjs

echo "v10.7.56 deterministic core + trace-label i18n regression: PASS"
