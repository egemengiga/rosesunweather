#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash tests/run-v10.8.00-core.sh
node tests/astra-bug-avi-v10.8.01.test.cjs
node tests/harita-gorsel-katman-v10.8.02.test.cjs
node tests/yukleme-yasam-dongusu.test.cjs
node tests/harita-govde-timeout.test.cjs
