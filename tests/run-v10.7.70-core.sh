#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# v10.7.69'a kadar biriken deterministik çekirdek ve gözlem invariantlarını
# tek kanonik tabandan devral. Bu runner yalnız v10.7.70'te eklenen sözleşmeleri
# ekler; eski kapıları kopyalayıp ayrıştırmaz.
bash tests/run-v10.7.69-core.sh

# v10.7.70 candidate mühürleri.
# Bu kapı yayımlanmış TEST + Open-Meteo gerektirir; günlük IP kotası yüzünden
# deterministik çekirdeği düşüremez. İstenirse ayrıca çalıştırılır ve 429'u
# açık RATE_LIMITED statüsüyle bildirir.
if [[ "${GH_LIVE_RENDER:-0}" == "1" ]]; then
  set +e
  node tests/hero-gozlem-enjeksiyon-v10.7.69.test.cjs
  GH_LIVE_RENDER_RC=$?
  set -e
  if [[ "$GH_LIVE_RENDER_RC" -eq 75 ]]; then
    echo "hero-gozlem-enjeksiyon: RATE_LIMITED (Open-Meteo günlük IP kotası)"
  elif [[ "$GH_LIVE_RENDER_RC" -ne 0 ]]; then
    exit "$GH_LIVE_RENDER_RC"
  fi
else
  echo "hero-gozlem-enjeksiyon: ATLANDI (ağ/render kapısı; GH_LIVE_RENDER=1 ile ayrı çalıştırılır)"
fi
node tests/cloud-mask-marmarakoy-p1-v10.7.70.test.cjs
node tests/mrms-source-arbitration-v10.7.70.test.cjs
node tests/cloud-mask-categorical-shadow-v10.7.70.test.cjs

echo "v10.7.70 candidate seal: PASS"
