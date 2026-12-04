#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve the full v10.7.42 deterministic chain (which itself includes every
# prior weather/provider/i18n/search/radar/satellite gate).
bash tests/run-v10.7.42-core.sh

# v10.7.43 is display semantics only: model mm/probability must remain clearly
# labeled as model values while direct radar/external observations get a
# separate current-observation note.
node tests/current-rain-metric-semantics-v10.7.43.test.cjs

# New labels/notes must not leak Turkish into EN/DE.
node tests/i18n-leak.test.cjs

# Canonical version consistency remains mandatory.
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.43 deterministic core + current-rain metric semantics hotfix: PASS"
