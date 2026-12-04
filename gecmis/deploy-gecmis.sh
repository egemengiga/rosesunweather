#!/bin/bash
# RoseSun Weather · Geçmiş — gecmis.rosesunweather.com yayın betiği.
#
# YALNIZ /var/www/rosesunweather-history dizinine yazar. Ana uygulamanın canlı
# (/var/www/rosesunweather) ve TEST (/var/www/rosesunweather-test) dizinlerine,
# Nginx'e, sertifikalara ve GitHub'a DOKUNMAZ. Ana deploy_all.sh'den bağımsızdır.
#
# Yayın paketi WHITELIST ile kurulur (deploy_all.sh 28.08.2026 dersi): listede
# olmayan hiçbir dosya (testler, betikler, package.json, fixture'lar) yayına çıkmaz.
#
# Kullanım (gecmis/ dizininin bir üstünden, repo kökünden):
#   GH_GECMIS_DRY_RUN=1 bash gecmis/deploy-gecmis.sh            # yalnız paket + doğrulama
#   GH_GECMIS_ZIP=/yol/paket.zip GH_GECMIS_DRY_RUN=1 bash ...   # paketi ZIP olarak da yaz
#   bash gecmis/deploy-gecmis.sh                                # yayınla (dizin root kurulumuyla hazır olmalı)
#
# Önkoşul: gecmis/kurulum/gecmis-root-setup.sh (DNS kaydından SONRA, root olarak).
set -euo pipefail

KOK="$(cd "$(dirname "$0")/.." && pwd)"
GECMIS="${KOK}/gecmis"
HEDEF="${GH_GECMIS_WEBROOT:-/var/www/rosesunweather-history}"
ALAN="${GH_GECMIS_DOMAIN:-gecmis.rosesunweather.com}"
PAKET="$(mktemp -d -t gecmis-paket-XXXXXX)"
trap 'rm -rf -- "${PAKET}" "${PAKET}.sha256" "${PAKET}.test.log"' EXIT

GECMIS_DOSYALARI=(
  index.html
  history.css
  history-icons.css
  robots.txt
  sitemap.xml
  js/history-boot.js
  js/history-app.js
  js/history-api.js
  js/history-i18n.js
  js/history-location.js
  js/history-ana-arama.js
  js/history-render.js
  js/history-state.js
  js/history-summary.js
  js/history-time.js
)
# Marka ikonları ana uygulamanın kökünden (aynı RoseSun kimliği; v10.9.02: logo v2 başlık SVG'si
# ve paylaşım görseli dahil).
KOK_DOSYALARI=(favicon.ico favicon-32x32.png apple-touch-icon.png icon-192.png
  rosesun-logo-header-transparent.svg icon-maskable-512.png)

cd "${KOK}"

# 0) Kapılar: fail-closed. Ağsız birim + güvenlik testleri ve ikon kapsamı.
echo "Kapılar: birim + güvenlik testleri, ikon kapsamı..."
node --test gecmis/tests/gecmis-birim.test.mjs gecmis/tests/gecmis-guvenlik.test.mjs > "${PAKET}.test.log" 2>&1 || {
  cat "${PAKET}.test.log" >&2; rm -f "${PAKET}.test.log"
  echo "HATA: geçmiş testleri geçmedi; yayın yapılmadı." >&2; exit 1; }
grep -E "^ℹ (tests|pass|fail)" "${PAKET}.test.log" || true
rm -f "${PAKET}.test.log"
node gecmis/scripts/ikon-derle.cjs --kontrol

# 1) Paket
mkdir -p "${PAKET}/js"
for f in "${GECMIS_DOSYALARI[@]}"; do
  [ -f "${GECMIS}/${f}" ] || { echo "HATA: whitelist dosyası yok: gecmis/${f}" >&2; exit 1; }
  cp "${GECMIS}/${f}" "${PAKET}/${f}"
done
for f in "${KOK_DOSYALARI[@]}"; do
  [ -f "${KOK}/${f}" ] || { echo "HATA: kök marka dosyası yok: ${f}" >&2; exit 1; }
  cp "${KOK}/${f}" "${PAKET}/${f}"
done
BEKLENEN=$(printf '%s\n' "${GECMIS_DOSYALARI[@]}" "${KOK_DOSYALARI[@]}" | sort)
GERCEK=$(cd "${PAKET}" && find . -type f -printf '%P\n' | sort)
[ "${BEKLENEN}" = "${GERCEK}" ] || { echo "HATA: paket whitelist ile örtüşmüyor" >&2; diff <(echo "${BEKLENEN}") <(echo "${GERCEK}") >&2 || true; exit 1; }

# 2) Build damgası: takip edilen gecmis/ kaynağı HEAD'den sapmışsa "-kirli".
BUILD="$(git rev-parse --short HEAD 2>/dev/null || echo bilinmiyor)"
if [ -n "$(git status --porcelain --untracked-files=no -- gecmis 2>/dev/null)" ]; then BUILD="${BUILD}-kirli"; fi
python3 - "${PAKET}/index.html" "${BUILD}" <<'PY'
import pathlib, re, sys
p = pathlib.Path(sys.argv[1]); build = sys.argv[2]
if not re.fullmatch(r"[0-9a-f]{7,40}(-kirli)?", build):
    sys.exit("gecersiz build: " + build)
s = p.read_text(encoding="utf-8")
eski = '<html lang="tr"'
if s.count(eski) != 1:
    sys.exit("html etiketi bulunamadi")
p.write_text(s.replace(eski, f'<html data-build="{build}" lang="tr"', 1), encoding="utf-8")
PY
echo "Paket hazır: ${#GECMIS_DOSYALARI[@]} + ${#KOK_DOSYALARI[@]} dosya, build ${BUILD}"
(cd "${PAKET}" && find . -type f -printf '%P\n' | sort | xargs sha256sum) > "${PAKET}.sha256"
cat "${PAKET}.sha256"

if [ -n "${GH_GECMIS_ZIP:-}" ]; then
  python3 - "${PAKET}" "${GH_GECMIS_ZIP}" <<'PY'
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(src):
        for f in sorted(files):
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, src))
PY
  echo "ZIP: ${GH_GECMIS_ZIP}"
fi

if [ "${GH_GECMIS_DRY_RUN:-0}" = "1" ]; then
  rm -f "${PAKET}.sha256"
  echo "DRY RUN: paket hazır ve doğrulandı; ${HEDEF} dizinine yazılmadı."
  exit 0
fi

# 3) Hedef güvenliği: canlı/TEST dizinleri, symlink, kanonik olmayan yol reddedilir.
case "${HEDEF}" in
  /var/www/rosesunweather|/var/www/rosesunweather/|/var/www/rosesunweather-test|/var/www/rosesunweather-test/)
    echo "HATA: hedef ana uygulama dizini olamaz: ${HEDEF}" >&2; exit 1 ;;
esac
if [ ! -d "${HEDEF}" ] || [ -L "${HEDEF}" ] || [ "$(realpath -e -- "${HEDEF}")" != "${HEDEF}" ] || [ ! -w "${HEDEF}" ]; then
  echo "HATA: ${HEDEF} hazır/güvenli/yazılabilir değil." >&2
  echo "Önce DNS kaydı, sonra gecmis/kurulum/gecmis-root-setup.sh (root) çalıştırılmalı." >&2
  exit 1
fi
if [ "$(stat -c '%d:%i' "${HEDEF}")" = "$(stat -c '%d:%i' /var/www/rosesunweather)" ] || \
   [ "$(stat -c '%d:%i' "${HEDEF}")" = "$(stat -c '%d:%i' /var/www/rosesunweather-test)" ]; then
  echo "HATA: hedef dizin ana uygulama dizinleriyle aynı inode." >&2; exit 1
fi
dizin_ozeti() { (cd "$1" && find . -type f -printf '%P\n' | sort | xargs sha256sum | sha256sum | cut -d' ' -f1); }
CANLI_ONCE="$(dizin_ozeti /var/www/rosesunweather)"
TEST_ONCE="$(dizin_ozeti /var/www/rosesunweather-test)"

rsync -a --no-owner --no-group --chmod=Fu+rw,Fgo+r,Du+rwx,Dgo+rx \
  --checksum --delay-updates --delete-delay \
  --filter='P /.well-known/***' -- "${PAKET}/" "${HEDEF}/"

# 4) Doğrulama: yerel paket = webroot; canlı ana uygulama dizini değişmedi; HTTP (varsa).
(cd "${HEDEF}" && sha256sum -c --quiet "${PAKET}.sha256") || { echo "HATA: webroot SHA paketle eşleşmiyor" >&2; exit 1; }
[ "${CANLI_ONCE}" = "$(dizin_ozeti /var/www/rosesunweather)" ] || { echo "HATA: canlı ana uygulama dizini değişti!" >&2; exit 1; }
[ "${TEST_ONCE}" = "$(dizin_ozeti /var/www/rosesunweather-test)" ] || { echo "HATA: TEST ana uygulama dizini değişti!" >&2; exit 1; }
echo "Canlı dizin özeti ${CANLI_ONCE:0:16}… ve TEST dizin özeti ${TEST_ONCE:0:16}… değişmedi."
python3 - "${PAKET}" "${ALAN}" <<'PY'
import hashlib, pathlib, socket, sys, urllib.request
src, host = pathlib.Path(sys.argv[1]), sys.argv[2]
try:
    socket.getaddrinfo(host, 443)
except OSError:
    print(f"NOT: {host} DNS'te yok; HTTP doğrulaması atlandı (webroot SHA doğrulandı).")
    sys.exit(0)
for name in ["index.html", "js/history-app.js", "history.css", "history-icons.css",
             "rosesun-logo-header-transparent.svg", "favicon.ico", "favicon-32x32.png",
             "apple-touch-icon.png", "icon-192.png", "icon-maskable-512.png"]:
    url = f"https://{host}/" + ("" if name == "index.html" else name)
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "RoseSun-gecmis-verify/1.0"}), timeout=20) as r:
        body = r.read()
        ok = hashlib.sha256(body).hexdigest() == hashlib.sha256((src / name).read_bytes()).hexdigest()
        print(f"HTTP {r.status} {'SHA eşit' if ok else 'SHA FARKLI'} {url}")
        if r.status != 200 or not ok:
            sys.exit(1)
        if name == "index.html":
            csp = r.headers.get("Content-Security-Policy", "")
            robots = r.headers.get("X-Robots-Tag", "")
            print(f"  CSP başlığı: {'var' if csp else 'YOK'} · X-Robots-Tag: {robots or 'YOK'}")
PY
rm -f "${PAKET}.sha256"
echo "--- GEÇMİŞ YAYINI TAMAM: ${ALAN} (${BUILD}); canlı ana uygulama dizini SHA değişmedi ---"
