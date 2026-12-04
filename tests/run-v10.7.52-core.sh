#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

bash tests/run-v10.7.50-core.sh
node --check tests/ui-cosmetic-v10.7.52.test.cjs
node tests/ui-cosmetic-v10.7.52.test.cjs

echo "v10.7.52 deterministic core + cosmetic/card-order contract: PASS"
