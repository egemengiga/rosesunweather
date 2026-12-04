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
scripts=re.findall(r'<script(?:\\s[^>]*)?>([\\s\\S]*?)</script>', html, flags=re.I)
for i,script in enumerate(scripts):
    if not script.strip():
        continue
    with tempfile.NamedTemporaryFile('w', suffix='.js', encoding='utf-8', delete=False) as f:
        f.write(script)
        name=f.name
    r=subprocess.run(['node','--check',name],capture_output=True,text=True)
    if r.returncode:
        raise SystemExit(f'inline script {i} syntax failed: {r.stderr}')
print('index.html inline JavaScript syntax: PASS')
PY

echo "v10.7.35 deterministic core gate: PASS"
