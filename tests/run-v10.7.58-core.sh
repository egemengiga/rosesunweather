#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

GH_EXPECTED_VERSION="${GH_EXPECTED_VERSION:-10.7.58}" bash tests/run-v10.7.57-core.sh
node tests/cloud-mask-latency-guard-v10.7.58.test.cjs
node tests/stale-observation-controllers-v10.7.58.test.cjs

node - <<'NODE'
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(Boolean);
for (const source of scripts) new Function(source);
console.log('index.html inline JavaScript syntax: PASS');
NODE

echo "v10.7.58 deterministic core + delayed-observation hardening: PASS"
