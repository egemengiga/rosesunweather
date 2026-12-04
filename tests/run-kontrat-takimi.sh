#!/usr/bin/env bash
# KONTRAT TAKIMI — cevrimdisi sozlesme testlerinin TAMAMI (v10.8.31).
#
# NEDEN VAR (v10.8.30 dersi):
#   v10.8.29'da deploy kapisi "TAMAM" verdi ama kardes test
#   tests/yildirim-ve-sis-v10.8.23.test.cjs KIRMIZI idi. Cunku o test
#   yalniz run-v10.8.10-core.sh icinde kosuyordu; kapiya bagli degildi.
#   Kapi yesilken suite kirmizi kalabiliyordu = sessiz kapsam kaybi.
#
#   Bu takim o sinifi bitirir: cevrimdisi (ag/tarayici gerektirmeyen) TUM
#   sozlesme testleri tek yerde kosar. Hicbir sozlesme testi "hicbir runner'da
#   yok" durumuna dusemez.
#
# KURAL: bilinen borc testleri SESSIZCE atlanmaz — BORC olarak raporlanir.
#   Kapsam disi birakilanlar (gercek tarayici/ag isteyenler) de sayilir ve
#   raporda gorunur. Boylece "kosulmadi" ile "gecti" karistirilamaz.
#
# Kullanim:
#   bash tests/run-kontrat-takimi.sh
#   KONTRAT_TIMEOUT=300 bash tests/run-kontrat-takimi.sh   # yavas makine
set -uo pipefail
cd "$(dirname "$0")/.."

ZAMAN_ASIMI="${KONTRAT_TIMEOUT:-240}"
NODE_BIN="${NODE_BIN:-node}"

# ── BILINEN BORC ────────────────────────────────────────────────────────
# Urun karariyla kaldirilan ozellige veya kendi surumune pinlenmis testler.
# Bunlar KALICI KIRMIZI; duzeltilmesi ayri bir bakim isidir. Sessizce
# atlanmazlar: her kosuda BORC olarak listelenirler.
#   1) ui-cosmetic-v10.7.52/53/54 : title == kendi surumu (v10.7.5x) bekler.
#      Surum ilerledikce kacinilmaz kirmizi. Kanonik kapsama:
#      statik-varlik-kapsama.test.cjs + scripts/surum-lib.sh (pre-commit).
#   2) radar-umbrella-lab-v10.7.67 : RAINVIEWER_DBZ_RGB tokeni urunden kaldirildi.
#   3) rainviewer-dbz-v10.7.37     : RAINVIEWER_MAX_TILE_ZOOM + "Universal Blue"
#      (scheme 2) tokenleri urunden kaldirildi.
#   4) radar-ui-semantics-v10.7.45 : externalDry predicate urunden kaldirildi.
#   6) release-v10.8.92 : title == v10.8.92 bekler (surume pinli yayin testi;
#      v10.8.93'te de kirmiziydi, v10.8.94'te olculdu). Kanonik kapsama surum-lib.sh.
#   5) stale-observation-controllers-v10.7.58 : SATELLITE_REFRESH_INTERVAL_MS
#      deseni degisti.
#   v10.7.57-share-feedback-live bu listede DEGIL: yerel sunucu acan canli DOM
#   turudur (127.0.0.1) → KAPSAM DISI sayilir ve adiyla listelenir. Boylece
#   "kapsam disi" ile "borc" karistirilmaz, ikisi de gorunur kalir.
BORC_DOSYALAR="ui-cosmetic-v10.7.52.test.cjs
ui-cosmetic-v10.7.53.test.cjs
ui-cosmetic-v10.7.54.test.cjs
radar-umbrella-lab-v10.7.67.test.cjs
rainviewer-dbz-v10.7.37.test.cjs
radar-ui-semantics-v10.7.45.test.cjs
stale-observation-controllers-v10.7.58.test.cjs
release-v10.8.92.test.cjs"

borc_mu() { printf '%s\n' "$BORC_DOSYALAR" | grep -Fxq "$1"; }

KIRMIZI='\033[0;31m'; YESIL='\033[0;32m'; SARI='\033[0;33m'; NORM='\033[0m'

echo "=== KONTRAT TAKIMI (cevrimdisi sozlesme testleri) ==="

gecen=0; kirmizi=0; borc=0; disarida=0; zamanasimi=0
BASARISIZLAR=""

# Aday listesi: ag ve gercek tarayici gerektirenler kapsam disi.
# (yildirim-hero gibi gorsel testler ayri kapidadir; burada tekrarlanmaz.)
LISTE="$(mktemp)"; DISARIDA="$(mktemp)"
trap 'rm -f "$LISTE" "$DISARIDA"' EXIT

for f in $(ls -1 tests/*.test.cjs tests/*.cjs 2>/dev/null | sort -u); do
  [ -f "$f" ] || continue
  case "$f" in tests/lib/*) continue;; esac
  # Gercek tarayici surucusu.
  if grep -qE "require\([^)]*canli-surucu|chromium|puppeteer" "$f" 2>/dev/null; then
    echo "$f" >> "$DISARIDA"; continue
  fi
  # Yerel sunucu acan / gercek Chromium kullanan harness (v10.8.31 olcumu:
  # bu testler 120s timeout yiyor ve paralelde yanlis TIMEOUT uretiyor).
  # Canli DOM turleri ayri kapidadir; burada tekrarlanmaz.
  if grep -qE 'live-20-locations-comprehensive|127\.0\.0\.1' "$f" 2>/dev/null; then
    echo "$f" >> "$DISARIDA"; continue
  fi
  # Gercek ag cagrisi (fetch).
  if grep -qE '\bfetch\(' "$f" 2>/dev/null; then
    echo "$f" >> "$DISARIDA"; continue
  fi
  echo "$f" >> "$LISTE"
done

KAPSAM=$(wc -l < "$LISTE" | tr -d ' ')
disarida=$(wc -l < "$DISARIDA" | tr -d ' ')
echo "kapsam: $KAPSAM cevrimdisi test · kapsam disi (tarayici/ag): $disarida"
echo

# Seri kosu: deterministik. Paralel kosuda yerel sunucu acan testler
# (kaynak-dayanikliligi, metric-tone-live-dom, field-precip-evidence)
# kaynak cekismesi yuzunden yanlis TIMEOUT uretiyordu (v10.8.31 olcumu).
while read -r f; do
  ad="$(basename "$f")"
  cikti="$(timeout "$ZAMAN_ASIMI" "$NODE_BIN" "$f" 2>&1)"; rc=$?
  if borc_mu "$ad"; then
    borc=$((borc+1))
    printf "  ${SARI}BORC${NORM}    %s\n" "$ad"
    continue
  fi
  case $rc in
    0)
      gecen=$((gecen+1))
      printf "  ${YESIL}GECEN${NORM}   %s\n" "$ad"
      ;;
    124)
      zamanasimi=$((zamanasimi+1))
      BASARISIZLAR="$BASARISIZLAR\n    ZAMANASIMI $ad (>${ZAMAN_ASIMI}s)"
      printf "  ${KIRMIZI}ZAMANASIMI${NORM} %s\n" "$ad"
      ;;
    *)
      kirmizi=$((kirmizi+1))
      BASARISIZLAR="$BASARISIZLAR\n    BASARISIZ $ad"
      printf "  ${KIRMIZI}BASARISIZ${NORM} %s\n" "$ad"
      printf '%s\n' "$cikti" | grep -vE '^[[:space:]]*$' | tail -3 | sed 's/^/        /'
      ;;
  esac
done < "$LISTE"

echo
# Kapsam disi testleri ADIYLA listele: "kosulmadi" sessiz kalamaz.
echo "KAPSAM DISI (gercek tarayici/ag isteyen, ayri kapida kosulur):"
sed 's|^|    |' "$DISARIDA"
echo
echo "GECEN: $gecen · BASARISIZ: $kirmizi · ZAMANASIMI: $zamanasimi · BORC: $borc · KAPSAM DISI: $disarida"
if [ -n "$BASARISIZLAR" ]; then
  echo -e "BASARISIZ LISTESI:$BASARISIZLAR"
  echo
  echo "KONTRAT TAKIMI: BASARISIZ"
  exit 1
fi

if [ "$borc" -gt 0 ]; then
  echo "NOT: $borc test BILINEN BORC olarak kapsam disi tutuldu (sessizce gecilmedi)."
fi
echo "KONTRAT TAKIMI: TAMAM"
