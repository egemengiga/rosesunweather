#!/usr/bin/env bash
# Portable pre-deploy verification guard (example template).
# Configure via environment variables; performs read-only checks unless CONFIRM_DEPLOY=YES.
set -euo pipefail

SRC="${GH_DEPLOY_SRC:-$(cd "$(dirname "$0")" && pwd)/v10-5-14-source}"
EXPECTED_VERSION="${GH_EXPECTED_VERSION:-$(grep -m 1 -o 'v10\.[0-9.]*' "${SRC}/index.html" 2>/dev/null || true)}"

echo "== RoseSun Weather Safe Deploy Guard =="
echo "Source: ${SRC}"

if [ ! -d "${SRC}" ] || [ ! -f "${SRC}/index.html" ]; then
  echo "ERROR: Source directory or index.html not found: ${SRC}" >&2
  exit 1
fi

if [ -z "${EXPECTED_VERSION}" ] || ! grep -q "${EXPECTED_VERSION}" "${SRC}/index.html"; then
  echo "ERROR: Version check failed in ${SRC}/index.html" >&2
  exit 1
fi

echo "Version check OK: ${EXPECTED_VERSION}"

if [ "${CONFIRM_DEPLOY:-NO}" != "YES" ]; then
  echo "CHECK MODE ONLY. No deploy performed."
  exit 0
fi

echo "Deploy confirmation accepted. Run deploy_all.sh with explicit GH_PROD_APPROVED=1 and target env vars."
