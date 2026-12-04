#!/bin/bash

set -euo pipefail

PROJE_KOKU="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_KOKU="$(mktemp -d)"
trap 'rm -rf "$TEST_KOKU"' EXIT

GECEN=0

yeni_repo() {
    local ad="$1"
    local repo="$TEST_KOKU/$ad"
    mkdir -p "$repo/scripts/git-hooks"
    git -C "$repo" init -q -b master
    git -C "$repo" config user.name "Hook Test"
    git -C "$repo" config user.email "hook-test@example.invalid"

    printf '%s\n' \
        '<title>Gercek Hava Durumu - v10.7.32</title>' \
        '<div class="rgb-gradient-text">v10.7.32</div>' \
        '<script src="./suncalc.js?v=10.7.32"></script>' \
        '<script src="./reality-cloud.js?v=10.7.32"></script>' \
        '<script src="./reality-precip.js?v=10.7.32"></script>' \
        '<script src="./service-worker.js?v=10.7.32"></script>' \
        '<script>document.title = `Gercek Hava Durumu - v10.7.32`;</script>' \
        '<script>sessionStorage.setItem("gh_sw_reloaded_v10_7_32", "1");</script>' \
        > "$repo/index.html"
    printf '%s\n' \
        '// Gercek Hava Durumu Service Worker v10.7.32' \
        'const CACHE_NAME = "gercek-hava-v10-7-32";' \
        > "$repo/service-worker.js"
    printf '%s\n' '{"version":"v10.7.32"}' > "$repo/manifest.webmanifest"
    printf '%s\n' '# Changelog' '## v10.7.32 - test' > "$repo/CHANGELOG.md"

    cp "$PROJE_KOKU/scripts/surum-lib.sh" "$repo/scripts/surum-lib.sh"
    cp "$PROJE_KOKU/scripts/git-hooks/pre-commit" "$repo/scripts/git-hooks/pre-commit"
    chmod +x "$repo/scripts/git-hooks/pre-commit"

    git -C "$repo" add index.html service-worker.js manifest.webmanifest CHANGELOG.md scripts
    git -C "$repo" commit -q -m baseline
    ln -s "$repo/scripts/git-hooks/pre-commit" "$repo/.git/hooks/pre-commit"
    printf '%s\n' "$repo"
}

reddedilmeli() {
    local ad="$1" repo="$2"
    local log="$TEST_KOKU/$ad.log"
    if git -C "$repo" commit -m "$ad" > "$log" 2>&1; then
        echo "FAIL: $ad kabul edildi, reddedilmeliydi" >&2
        sed -n '1,120p' "$log" >&2
        exit 1
    fi
    GECEN=$((GECEN + 1))
    echo "PASS: $ad reddedildi"
}

kabul_edilmeli() {
    local ad="$1" repo="$2"
    local log="$TEST_KOKU/$ad.log"
    if ! git -C "$repo" commit -m "$ad" > "$log" 2>&1; then
        echo "FAIL: $ad reddedildi, kabul edilmeliydi" >&2
        sed -n '1,120p' "$log" >&2
        exit 1
    fi
    GECEN=$((GECEN + 1))
    echo "PASS: $ad kabul edildi"
}

repo="$(yeni_repo eksik_asset)"
sed -i '/reality-cloud.js?v=/d' "$repo/index.html"
git -C "$repo" add index.html
reddedilmeli "eksik_asset" "$repo"

repo="$(yeni_repo eski_asset)"
sed -i 's/reality-cloud.js?v=10.7.32/reality-cloud.js?v=10.7.31/' "$repo/index.html"
git -C "$repo" add index.html
reddedilmeli "eski_asset" "$repo"

repo="$(yeni_repo eksik_precip_asset)"
sed -i '/reality-precip.js?v=/d' "$repo/index.html"
git -C "$repo" add index.html
reddedilmeli "eksik_precip_asset" "$repo"

repo="$(yeni_repo eksik_title)"
sed -i '/<title>/d' "$repo/index.html"
git -C "$repo" add index.html
reddedilmeli "eksik_title" "$repo"

repo="$(yeni_repo yalniz_sw)"
sed -i 's/v10.7.32/v10.7.31/; s/v10-7-32/v10-7-31/' "$repo/service-worker.js"
git -C "$repo" add service-worker.js
reddedilmeli "yalniz_sw" "$repo"

repo="$(yeni_repo yalniz_manifest)"
sed -i 's/v10.7.32/v10.7.31/' "$repo/manifest.webmanifest"
git -C "$repo" add manifest.webmanifest
reddedilmeli "yalniz_manifest" "$repo"

repo="$(yeni_repo gecerli_sw)"
printf '%s\n' '// Surum disi bakim notu' >> "$repo/service-worker.js"
git -C "$repo" add service-worker.js
kabul_edilmeli "gecerli_sw" "$repo"

repo="$(yeni_repo ilgisiz_dokuman)"
printf '%s\n' 'not' > "$repo/README.md"
git -C "$repo" add README.md
kabul_edilmeli "ilgisiz_dokuman" "$repo"

echo "pre-commit surum kapisi testleri gecti: $GECEN/8"
