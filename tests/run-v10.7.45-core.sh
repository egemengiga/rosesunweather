#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic gate through v10.7.44.
bash tests/run-v10.7.44-core.sh

# v10.7.45: branch reachability, source-accurate car-wash semantics, dynamic i18n.
node tests/radar-ui-semantics-v10.7.45.test.cjs

# Permanent language and canonical version gates.
node tests/i18n-leak.test.cjs
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.45 deterministic core + radar/UI semantic hardening: PASS"
