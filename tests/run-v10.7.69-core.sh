#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Sürüm SABİT YAZILMAZ: 8 kanonik noktadan okunur.
# v10.7.68 runner'ında "10.7.68" sabit yazılıydı; v10.7.69 yükseltmesinde PWA
# sıcak yükseltme fixture'ı bu yüzden YANLIŞ kırıldı. Sürüm tutarlılığını zaten
# pre-commit kapısı denetliyor; runner'ın kendi kopyasını tutmasına gerek yok.
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"

node tests/reality-precip.test.cjs
node tests/precip-transition-v10.7.68.test.cjs
# Codex bagimsiz denetimi (0873919) sonrasi eklendi:
#  - golge modda uretim kararinin H40B'den bagimsiz oldugunu KANITLAR
#  - dis referans epistemik dilini UC DILDE fonksiyon ciktisindan denetler
node tests/shadow-structural-contract-v10.7.68.test.cjs
node tests/gozlem-adaptoru-v10.7.68.test.cjs
# v10.7.69 GÖZLEM MİMARİSİ INVARIANT KAPISI — mimari sözleşme kilidi.
# Monotonluk, uzamsal destek (NEARBY_WET), kanıt seviyesi hiyerarşisi,
# kalite kapısı ve RainViewer sıfır-istek garantisi burada kilitlidir.
node tests/gozlem-invariant-v10.7.69.test.cjs
node tests/deneysel-bayrak-fail-closed.test.cjs
node tests/harita-kaplama-kararlilik.test.cjs
# Golge degismezligi GERCEK ENJEKSIYONLA, iki yonlu (kuru+wet / yagisli+dry).
# Tamamen AG BAGIMSIZ: saglayici kotasi bu kapiyi etkilemez.
node tests/shadow-enjeksiyon-v10.7.68.test.cjs

# v10.7.36; RainViewer/dBZ testleri başlamadan önceki tam bulut, i18n, PWA ve
# sürüm kapısı tabanıdır. v10.7.37–v10.7.67 radar kapıları bu sürümde kasıtlı
# olarak emekliye ayrıldı; kaldırılan sağlayıcıyı geri getirmeleri beklenmez.
bash tests/run-v10.7.36-core.sh

# Radar dışındaki sonraki kalıcı sözleşmeler.
# wttr-decision-quarantine-v10.7.38, kaldırılan RainViewer dBZ bloklarını
# doğrudan çıkarıp çalıştırdığı için v10.7.68 sınırında emekliye ayrılmıştır.
node tests/search-administrative-centroid-v10.7.40.test.cjs
node tests/search-administrative-centroid-v10.7.41.test.cjs
node tests/search-openmeteo-admin-v10.7.46.test.cjs
node tests/search-label-ranking-v10.7.48.test.cjs
node tests/search-label-v10.7.49.test.cjs
node tests/cloud-mask-conflict-guard-v10.7.50.test.cjs
node tests/cloud-mask-20-scenario-matrix-v10.7.50.test.cjs
node tests/v10.7.55-user-bugs.test.cjs
node tests/v10.7.56-trace-i18n.test.cjs
node tests/v10.7.57-share-feedback.test.cjs
GH_PWA_NEW_VERSION="${GH_SURUM}" node tests/pwa-warm-upgrade-v10.7.27.test.cjs
node tests/condition-composition-i18n-v10.7.59.test.cjs
node tests/cloud-mask-transition-arbiter-v10.7.60.test.cjs
node tests/metric-tone-v10.7.61.test.cjs
node tests/uv-risk-band-v10.7.62.test.cjs
node tests/core-display-majority-cloud-v10.7.63.test.cjs
node tests/i18n-leak.test.cjs
node tests/live-20-gate-contract.test.cjs

echo "v${GH_SURUM} deterministic core + global gözlem mimarisi (evidence engine): PASS"
