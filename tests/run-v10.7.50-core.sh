#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve the complete deterministic chain from v10.7.49.
bash tests/run-v10.7.49-core.sh

# v10.7.50: narrow daytime EUMETSAT Cloud Mask contradiction quarantine.
node --check reality-cloud.js
node --check tests/cloud-mask-conflict-guard-v10.7.50.test.cjs
node tests/cloud-mask-conflict-guard-v10.7.50.test.cjs
node --check tests/cloud-mask-20-scenario-matrix-v10.7.50.test.cjs
node tests/cloud-mask-20-scenario-matrix-v10.7.50.test.cjs
node --check tests/altin-vakalar.test.cjs

# Explicit release-boundary gates.
node tests/i18n-leak.test.cjs
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.50 deterministic core + severe cloud-mask conflict quarantine: PASS"
