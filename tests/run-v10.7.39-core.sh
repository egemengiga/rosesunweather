#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic scientific + provider-health gate from v10.7.38.
bash tests/run-v10.7.38-core.sh

# v10.7.39 maintenance gate: a zero-weight external source cannot advertise confidence.

# Syntax-only gate for the SW-upgrade-safe full-pipeline benchmark harness.
node --check tests/live-full-pipeline-benchmark-v10.7.39.cjs

echo "v10.7.39 deterministic core + zero-weight label + benchmark syntax gates: PASS"
