#!/usr/bin/env bash
# RoseSun Weather · Geçmiş — portable Nginx + TLS root setup template.
#
# Configure via environment variables before running as root:
#   GH_GECMIS_DOMAIN  (default: gecmis.example.com)
#   GH_SERVER_IP      (default: 203.0.113.10 — RFC 5737 placeholder)
#   GH_GECMIS_WEBROOT (default: /var/www/rosesunweather-history)
#   GH_DEPLOY_USER    (default: www-data)
set -euo pipefail

DOMAIN="${GH_GECMIS_DOMAIN:-gecmis.example.com}"
ADDRESS="${GH_SERVER_IP:-203.0.113.10}"
DIR="${GH_GECMIS_WEBROOT:-/var/www/rosesunweather-history}"
DEPLOY_USER="${GH_DEPLOY_USER:-www-data}"
CONF='/etc/nginx/sites-available/rosesunweather-history'
LINK='/etc/nginx/sites-enabled/rosesunweather-history'
CERT="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
PROD_CONF='/etc/nginx/sites-available/rosesunweather'
TEST_CONF='/etc/nginx/sites-available/rosesunweather-test'
PROD_CERT='/etc/letsencrypt/live/rosesunweather.com/fullchain.pem'
MARKER='# Managed by gecmis-root-setup.sh'
SRC_CONF="$(cd "$(dirname "$0")" && pwd)/nginx-gecmis.rosesunweather.com.conf"

fail() { echo "HATA: $*" >&2; exit 1; }
[[ "${EUID}" -eq 0 ]] || fail 'root olarak calistirin.'
for bin in nginx certbot dig curl openssl systemctl sha256sum realpath stat install; do
  command -v "${bin}" >/dev/null || fail "Eksik komut: ${bin}"
done

# ---- Ön kontroller: hiçbir değişiklikten ÖNCE --------------------------------
[[ -f "${SRC_CONF}" ]] || fail "vhost kaynagi yok: ${SRC_CONF}"
head -1 "${SRC_CONF}" | grep -Fxq "${MARKER}" || fail 'vhost kaynagi isaretsiz.'
[[ -f "${PROD_CONF}" && ! -L "${PROD_CONF}" ]] || fail 'Canli vhost bulunamadi/guvenli degil.'
grep -Fq 'root /var/www/rosesunweather;' "${PROD_CONF}" || fail 'Canli root beklenmiyor.'
grep -Fq "${DOMAIN}" "${PROD_CONF}" && fail 'Canli vhost zaten bu alan adini iceriyor; elle inceleyin.'
[[ -r "${PROD_CERT}" ]] || fail 'Canli sertifika okunamiyor.'
for resolver in 1.1.1.1 8.8.8.8; do
  answer="$(dig +time=3 +tries=1 +short @"${resolver}" "${DOMAIN}" A)"
  [[ "${answer}" == "${ADDRESS}" ]] || fail "DNS ${resolver}: '${answer:-cevap yok}' (beklenen ${ADDRESS}). Once Hosting DNS'e A kaydi ekleyin."
done
[[ ! -L "${CONF}" ]] || fail 'Hedef vhost symlink olamaz.'
if [[ -e "${CONF}" ]]; then grep -Fxq "${MARKER}" <(head -1 "${CONF}") || fail 'Hedef vhost zaten var ve bu betik yonetmiyor.'; fi
if [[ -e "${LINK}" || -L "${LINK}" ]]; then
  [[ -L "${LINK}" && "$(readlink "${LINK}")" == "${CONF}" ]] || fail 'sites-enabled linki farkli hedefe gidiyor.'
fi
[[ ! -L "${DIR}" ]] || fail 'Webroot symlink olamaz.'
[[ ! -e "${DIR}" || -d "${DIR}" ]] || fail 'Webroot yolu dizin degil.'
nginx -t || fail 'Mevcut Nginx konfigurasyonu gecersiz; once onu duzeltin.'

sha() { sha256sum "$1" | cut -d' ' -f1; }
url_sha() { curl -fsS --max-time 15 "$1" | sha256sum | cut -d' ' -f1; }
PROD_CONF_SHA="$(sha "${PROD_CONF}")"
TEST_CONF_SHA="$(sha "${TEST_CONF}")"
PROD_CERT_SHA="$(sha "${PROD_CERT}")"
PROD_INDEX_SHA="$(url_sha https://rosesunweather.com/)"
PROD_SW_SHA="$(url_sha https://rosesunweather.com/service-worker.js)"
TEST_INDEX_SHA="$(url_sha https://test.rosesunweather.com/)"

# Kalıcı yedek: /etc/nginx'in tamamı, ilk değişiklikten ÖNCE (root'a özel dizin).
BACKUP_DIR='/root/rosesun-backups'
install -d -o root -g root -m 700 "${BACKUP_DIR}"
BACKUP="${BACKUP_DIR}/nginx-etc-oncesi-gecmis-$(date +%Y%m%d-%H%M%S).tar.gz"
tar -czf "${BACKUP}" -C / etc/nginx
chmod 600 "${BACKUP}"
echo "Yedek: ${BACKUP} ($(sha256sum "${BACKUP}" | cut -c1-16)…)"
( cd /etc/nginx && sha256sum sites-available/* ) > "${BACKUP}.sites.sha256"

TMP="$(mktemp -d -t gecmis-setup-XXXXXX)"
chmod 700 "${TMP}"
SUCCESS=0
MUTATED=0
[[ -e "${CONF}" ]] && cp -a "${CONF}" "${TMP}/old-conf"
[[ -L "${LINK}" ]] && touch "${TMP}/old-link"
cleanup() {
  local rc=$?
  set +e
  if [[ "${SUCCESS}" != 1 && "${MUTATED}" == 1 ]]; then
    echo 'Kurulum basarisiz: gecmis vhost/link onceki haline aliniyor.' >&2
    if [[ -f "${TMP}/old-conf" ]]; then cp -a "${TMP}/old-conf" "${CONF}"; else rm -f "${CONF}"; fi
    if [[ ! -f "${TMP}/old-link" ]]; then rm -f "${LINK}"; fi
    nginx -t && systemctl reload nginx || echo 'UYARI: Nginx geri alma reload basarisiz; elle inceleyin.' >&2
  fi
  rm -rf -- "${TMP}"
  return "${rc}"
}
trap cleanup EXIT

# ---- Webroot -------------------------------------------------------------
install -d -o "${DEPLOY_USER}" -g www-data -m 2755 "${DIR}"
[[ "$(realpath -e -- "${DIR}")" == "${DIR}" ]] || fail 'Webroot canonical degil.'
[[ "$(stat -c '%d:%i' "${DIR}")" != "$(stat -c '%d:%i' /var/www/rosesunweather)" ]] || fail 'Webroot canli ile ayni inode.'
if [[ ! -e "${DIR}/index.html" ]]; then
  printf '%s\n' '<!doctype html><html lang="tr"><meta charset="utf-8"><title>RoseSun Weather Gecmis kurulum</title><body>RoseSun Weather Gecmis kurulum hazir</body></html>' > "${TMP}/index.html"
  install -o "${DEPLOY_USER}" -g www-data -m 644 "${TMP}/index.html" "${DIR}/index.html"
fi
if [[ ! -e "${DIR}/robots.txt" ]]; then
  printf 'User-agent: *\nDisallow: /\n' > "${TMP}/robots.txt"
  install -o "${DEPLOY_USER}" -g www-data -m 644 "${TMP}/robots.txt" "${DIR}/robots.txt"
fi

# ---- 1. aşama: yalnız HTTP + ACME (sertifika yoksa) -----------------------
if [[ ! -r "${CERT}" ]]; then
  cat > "${TMP}/http-conf" <<EOF
${MARKER}
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};
    root ${DIR};
    location ^~ /.well-known/acme-challenge/ {
        default_type text/plain;
        try_files \$uri =404;
    }
    location / { return 301 https://${DOMAIN}\$request_uri; }
}
EOF
  MUTATED=1
  install -o root -g root -m 644 "${TMP}/http-conf" "${CONF}"
  [[ -e "${LINK}" ]] || ln -s "${CONF}" "${LINK}"
  nginx -t
  systemctl reload nginx
  certbot certonly --webroot --webroot-path "${DIR}" \
    --domains "${DOMAIN}" --cert-name "${DOMAIN}" \
    --non-interactive --agree-tos --keep-until-expiring
fi
[[ -r "${CERT}" ]] || fail 'Ayri gecmis sertifikasi olusmadi.'
SAN="$(openssl x509 -in "${CERT}" -noout -ext subjectAltName)"
[[ "${SAN}" == *"DNS:${DOMAIN}"* && "${SAN}" != *"DNS:rosesunweather.com"* ]] || fail 'Gecmis sertifika SAN listesi beklenmiyor.'

# ---- 2. aşama: tam HTTPS vhost --------------------------------------------
MUTATED=1
install -o root -g root -m 644 "${SRC_CONF}" "${CONF}"
[[ -e "${LINK}" ]] || ln -s "${CONF}" "${LINK}"
nginx -t
systemctl reload nginx

SNI_OK=0
for _ in {1..10}; do
  if echo | openssl s_client -connect 127.0.0.1:443 -servername "${DOMAIN}" 2>/dev/null \
      | openssl x509 -noout -ext subjectAltName 2>/dev/null | grep -Fq "DNS:${DOMAIN}"; then
    SNI_OK=1; break
  fi
  sleep 1
done
[[ "${SNI_OK}" == 1 ]] || fail 'Gecmis SNI sertifikasi 10 saniyede aktif olmadi.'
[[ "$(curl -fsS -o /dev/null -w '%{http_code}' "https://${DOMAIN}/")" == 200 ]] || fail 'HTTPS 200 degil.'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' "http://${DOMAIN}/")" == 301 ]] || fail 'HTTP 301 degil.'
HTTP_LOC="$(curl -sS -o /dev/null -w '%{redirect_url}' "http://${DOMAIN}/yol?x=1")"
[[ "${HTTP_LOC}" == "https://${DOMAIN}/yol?x=1" ]] || fail "HTTP yonlendirmesi host'u korumuyor: ${HTTP_LOC}"
HEAD="$(curl -fsSI "https://${DOMAIN}/")"
grep -iq '^location:' <<<"${HEAD}" && fail 'HTTPS yaniti hala yonlendiriyor (Location var).'
FINAL="$(curl -fsSL -o /dev/null -w '%{url_effective} %{http_code}' "http://${DOMAIN}/")"
[[ "${FINAL}" == "https://${DOMAIN}/ 200" ]] || fail "Yonlendirme zinciri beklenmiyor: ${FINAL}"
grep -iq '^X-Robots-Tag:.*noindex' <<<"${HEAD}" || fail 'noindex basligi yok.'
grep -iq "^Content-Security-Policy:.*default-src 'none'" <<<"${HEAD}" || fail 'CSP basligi yok.'

# ---- Canlı ve TEST'e dokunulmadı mı? ---------------------------------------
[[ "$(sha "${PROD_CONF}")" == "${PROD_CONF_SHA}" ]] || fail 'Canli Nginx vhost degisti.'
[[ "$(sha "${TEST_CONF}")" == "${TEST_CONF_SHA}" ]] || fail 'TEST Nginx vhost degisti.'
[[ "$(sha "${PROD_CERT}")" == "${PROD_CERT_SHA}" ]] || fail 'Canli sertifika degisti.'
[[ "$(url_sha https://rosesunweather.com/)" == "${PROD_INDEX_SHA}" ]] || fail 'Canli index SHA degisti.'
[[ "$(url_sha https://rosesunweather.com/service-worker.js)" == "${PROD_SW_SHA}" ]] || fail 'Canli service worker SHA degisti.'
[[ "$(url_sha https://test.rosesunweather.com/)" == "${TEST_INDEX_SHA}" ]] || fail 'TEST index SHA degisti.'

SUCCESS=1
echo "--- KANIT ---"
echo "Yedek: ${BACKUP}"
echo "Yeni/degisen: ${CONF} ve ${LINK} (baska Nginx dosyasi degismedi):"
( cd /etc/nginx && sha256sum sites-available/* ) | diff "${BACKUP}.sites.sha256" - || true
echo "HTTP:  http://${DOMAIN}/ -> 301 ${HTTP_LOC%yol?x=1}"
echo "HTTPS: ${FINAL}"
openssl x509 -in "${CERT}" -noout -subject -issuer -dates -ext subjectAltName
certbot certificates --cert-name "${DOMAIN}" 2>/dev/null | sed -n '/Certificate Name/,/Private Key/p'
nginx -T 2>/dev/null | grep -nE '^\s*server_name|default_server' || true
echo "GECMIS altyapisi hazir: https://${DOMAIN}/ (yer tutucu 200, HTTP 301, CSP + noindex)."
echo "Canli/TEST vhost, canli sertifika ve canli/TEST index SHA256 degismedi."
echo "Sonraki adim (${DEPLOY_USER} olarak): bash gecmis/deploy-gecmis.sh"
