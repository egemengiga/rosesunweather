#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.65}" bash tests/run-v10.7.64-core.sh
node tests/basemap-osm-v10.7.65.test.cjs

echo "v10.7.65 deterministic core + OSM basemap contract: PASS"
