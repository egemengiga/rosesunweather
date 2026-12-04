#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic weather/provider/UI gate from v10.7.43.
bash tests/run-v10.7.43-core.sh

# v10.7.44 hotfix only: radar echo strength semantics and model/observation
# separation in the sub-panels. Decision engine and radar thresholds unchanged.
node tests/radar-echo-semantics-v10.7.44.test.cjs

# Re-run the permanent language leak guard after the new sentences.
node tests/i18n-leak.test.cjs

# Canonical version consistency remains mandatory.
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.44 deterministic core + radar echo semantics hotfix: PASS"
