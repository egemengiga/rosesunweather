#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.55}"

bash tests/run-v10.7.50-core.sh
GH_EXPECTED_VERSION="$EXPECTED_VERSION" node --check tests/ui-cosmetic-v10.7.54.test.cjs
GH_EXPECTED_VERSION="$EXPECTED_VERSION" node tests/ui-cosmetic-v10.7.54.test.cjs
node --check tests/v10.7.55-user-bugs.test.cjs
node tests/v10.7.55-user-bugs.test.cjs
node --check tests/altin-vakalar.test.cjs

echo "v10.7.55 deterministic core + Tokyo/search/i18n/window-cleaning regressions: PASS"
