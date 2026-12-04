#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Preserve every deterministic gate through v10.7.45.
bash tests/run-v10.7.45-core.sh

# v10.7.46: Open-Meteo GeoNames ADM/PPL classification + Isparta centroid guard.
node tests/search-openmeteo-admin-v10.7.46.test.cjs

# Permanent language and canonical version gates.
node tests/i18n-leak.test.cjs
bash tests/pre-commit-version-gate.test.sh

echo "v10.7.46 deterministic core + geocoding centroid hardening: PASS"
