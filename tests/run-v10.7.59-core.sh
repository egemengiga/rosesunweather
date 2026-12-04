#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.59}" bash tests/run-v10.7.58-core.sh
node tests/condition-composition-i18n-v10.7.59.test.cjs

echo "v10.7.59 deterministic core + compound condition i18n hotfix: PASS"
