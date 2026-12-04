#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

node --check reality-cloud.js
node tests/auto-refresh-threshold.test.cjs
node tests/auto-refresh-lifecycle-v10.7.34.test.cjs
node tests/clear-sky-haurwitz.test.cjs
node tests/cloud-mask-day-router-v10.7.34.test.cjs
node tests/cloud-mask-resample-v10.7.30.test.cjs
node tests/global-cloud-fallback-v10.7.35.test.cjs
node tests/global-cloud-integration-v10.7.35.test.cjs
node tests/adaptive-best-match-v10.7.36.test.cjs
node tests/adaptive-best-match-integration-v10.7.36.test.cjs
node tests/iodc-router-v10.7.35.test.cjs
node tests/parameter-weights-v10.7.32.test.cjs
node tests/reality-cloud-v2.test.cjs
node tests/reality-cloud-copy-v10.7.27.test.cjs
node tests/reality-cloud-copy-v10.7.29.test.cjs
node tests/satellite-night-router.test.cjs
node tests/i18n-leak.test.cjs
node tests/i18n-leak-v10.7.27.test.cjs
bash tests/pre-commit-version-gate.test.sh

python3 - <<'PY'
from pathlib import Path
import re, subprocess, tempfile
html=Path('index.html').read_text(encoding='utf-8')
# v10.7.95 (Codex/Astra T1): desendeki cift kacis (\\s) yuzunden regex HTML'de
# HIC eslesmiyordu; dongu bir kez bile donmeden sondaki PASS basiliyordu.
# Kapi yillardir SIFIR script denetliyordu. Ham dize icinde tek kacis dogrudur.
scripts=re.findall(r'<script(?:\s[^>]*)?>([\s\S]*?)</script>', html, flags=re.I)
dolu=[x for x in scripts if x.strip()]
if not dolu:
    raise SystemExit('inline script bulunamadi: kapi bos calisiyor (regex/kaynak bozuk)')
for i,script in enumerate(dolu):
    with tempfile.NamedTemporaryFile('w', suffix='.js', encoding='utf-8', delete=False) as f:
        f.write(script)
        name=f.name
    r=subprocess.run(['node','--check',name],capture_output=True,text=True)
    if r.returncode:
        raise SystemExit(f'inline script {i} syntax failed: {r.stderr}')
print(f'index.html inline JavaScript syntax: PASS ({len(dolu)} script denetlendi)')
PY

echo "v10.7.36 deterministic core gate: PASS"
