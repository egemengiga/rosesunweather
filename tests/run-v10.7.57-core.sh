#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.57}" bash tests/run-v10.7.56-core.sh
node --check tests/v10.7.57-share-feedback.test.cjs
node tests/v10.7.57-share-feedback.test.cjs
node --check tests/pwa-warm-upgrade-v10.7.27.test.cjs
GH_PWA_NEW_VERSION="$GH_EXPECTED_VERSION" node tests/pwa-warm-upgrade-v10.7.27.test.cjs

echo "v10.7.57 deterministic core + share/feedback regression: PASS"
