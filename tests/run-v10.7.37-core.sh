#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic gate from v10.7.36 first.
bash tests/run-v10.7.36-core.sh

# v10.7.37 scientific hotfix gates.
node tests/rainviewer-dbz-v10.7.37.test.cjs
node tests/rain-intensity-v10.7.37.test.cjs
node tests/best-match-source-echo-v10.7.37.test.cjs
node tests/source-echo-detector-v10.7.37.test.cjs
node tests/radar-horizon-v10.7.37.test.cjs

echo "v10.7.37 deterministic core + scientific rain/cloud gates: PASS"
