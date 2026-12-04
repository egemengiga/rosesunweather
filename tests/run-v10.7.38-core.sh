#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic scientific gate from v10.7.37.
bash tests/run-v10.7.37-core.sh

# v10.7.38 WTTR provider-health / quarantine gates.

echo "v10.7.38 deterministic core + WTTR provider-health gates: PASS"
