#!/usr/bin/env bash
# DEPLOY SURUM OKUMA KAPISI — v10.8.10
#
# NEDEN VAR (Codex bagimsiz denetimi, 15.09.2026):
# `deploy_all.sh` icindeki git ref dali su deseni kullaniyordu:
#     git show "${REF}:index.html" | grep -m 1 -o 'v10\.[0-9.]*'
# `grep -m 1` ilk eslesmede cikar (desen 188. baytta), `git show` ise ~1 MB
# yazmaya devam eder. SIGPIPE'i handle etmeyen bir git surumunde pipeline 141
# doner; `set -o pipefail` + `set -e` yuzunden commit'ten yayin/geri donus yolu
# SESSIZCE durur. Bu sunucuda (git 2.47.3) 45 denemede ureyemedi
# (PIPESTATUS: git_show=0 grep=0), fakat desen ORTAM BAGIMLIDIR.
#
# Cozum deterministik: once tam dosyaya yaz, sonra dosyadan oku.
# Bu kapi hem deseni (statik) hem uc yolun cikis kodlarini (davranissal) kilitler.
# pipefail KAPATILMAZ ve hata kodu YUTULMAZ.
set -uo pipefail
cd "$(dirname "$0")/.."

gecen=0
bulgu=0
kontrol() { # ad, kosul(0=basarili), ayrinti
  if [ "$2" -eq 0 ]; then
    gecen=$((gecen + 1))
  else
    echo "  ❌ $1 ${3:+| $3}"
    bulgu=$((bulgu + 1))
  fi
}

# ── 1) STATIK DESEN ──────────────────────────────────────────────────────────
# SIGPIPE ureten desen geri gelmemeli.
# YORUM SATIRLARI HARIC: desenin kendisi aciklama metninde geciyor (neden
# kaldirildigi orada anlatiliyor); yalniz CALISAN kod denetlenir.
if grep -vE '^[[:space:]]*#' deploy_all.sh | grep -qE 'git show[^|]*\|[[:space:]]*grep'; then kod=1; else kod=0; fi
kontrol "deploy_all.sh'ta 'git show | grep' SIGPIPE deseni YOK" "$kod" \
  "desen geri gelmis — buyuk cikti pipe'lanirsa ortam bagimli 141 riski"

# Ref dali tam dosyaya yazip oradan okumali.
if grep -q 'git show "${DEPLOY_REF}:index.html" > "${GH_REF_HTML}"' deploy_all.sh; then kod=0; else kod=1; fi
kontrol "ref dali once tam dosyaya yaziyor (deterministik)" "$kod"

# pipefail kapatilmamis olmali (hatalar yutulmasin).
if grep -qE 'set -[a-z]*o pipefail|set -o pipefail' deploy_all.sh; then kod=0; else kod=1; fi
kontrol "pipefail KAPATILMAMIS" "$kod" "pipefail kaldirilmis — sessiz basarisizlik riski"

# Gecici ref dosyasi ve test yayin dizini tek trap ile temizleniyor olmali (B5: trap ezilmez).
if grep -q 'trap cleanup_deploy EXIT' deploy_all.sh && \
   grep -q 'rm -f "${GH_REF_HTML}"' deploy_all.sh && \
   grep -q 'rm -rf "${PUBLISH_DIR}"' deploy_all.sh; then kod=0; else kod=1; fi
kontrol "gecici ref dosyasi ve test dizini tek trap ile temizleniyor (B5 trap ezilmez)" "$kod"

# ── 2) DAVRANIS: uc yolun CIKIS KODLARI ─────────────────────────────────────
# Betigin GERCEK surum okuma mantigi burada birebir kosulur; deploy YAPILMAZ.
surum_oku_ref() { # $1 = git ref
  ( set -euo pipefail
    GH_REF_HTML="$(mktemp -t gh-deploy-ref-test-XXXXXX.html)"
    trap 'rm -f "${GH_REF_HTML}"' EXIT
    git show "$1:index.html" > "${GH_REF_HTML}"
    grep -m 1 -o 'v10\.[0-9.]*' "${GH_REF_HTML}" )
}
surum_oku_agac() {
  ( set -euo pipefail; grep -m 1 -o 'v10\.[0-9.]*' index.html )
}

# 2a) Calisma agaci yolu — EXIT 0 ve dolu deger (3 tekrar)
agac_hata=0
for _ in 1 2 3; do
  v="$(surum_oku_agac)" || agac_hata=$((agac_hata + 1))
  [ -n "${v:-}" ] || agac_hata=$((agac_hata + 1))
done
kontrol "calisma agaci yolu 3/3 EXIT 0 ve dolu deger" "$agac_hata" "hata sayisi=$agac_hata"

# 2b) GECERLI git ref — EXIT 0 ve dolu deger (5 tekrar; SIGPIPE yarisi icin)
ref="$(git rev-parse --short HEAD)"
ref_hata=0
for _ in 1 2 3 4 5; do
  v="$(surum_oku_ref "$ref")" || ref_hata=$((ref_hata + 1))
  [ -n "${v:-}" ] || ref_hata=$((ref_hata + 1))
done
kontrol "gecerli git ref yolu 5/5 EXIT 0 ve dolu deger" "$ref_hata" \
  "hata sayisi=$ref_hata (SIGPIPE/141 burada yakalanir)"

# 2c) GECERSIZ git ref — hata YUTULMAMALI (sifir DISI kod donmeli)
if surum_oku_ref "gecersiz-ref-yok-boyle-bir-sey" >/dev/null 2>&1; then
  kod=1  # basarili donduyse hata yutulmus demektir
else
  kod=0
fi
kontrol "gecersiz git ref'te hata YUTULMUYOR (sifir disi kod)" "$kod" \
  "gecersiz ref sessizce basarili sayildi — fail-closed bozuk"

# 2d) B5 DAVRANIS: TEST hedefi + git ref birlikte calistirildiginda /tmp'de dizin sizmaz
b5_once=$(ls -d /tmp/gercek-hava-test-* 2>/dev/null || true)
GH_DEPLOY_TARGET=test GH_DEPLOY_REF=gecersiz-ref-deneme-b5 ./deploy_all.sh >/dev/null 2>&1 || true
b5_sonra=$(ls -d /tmp/gercek-hava-test-* 2>/dev/null || true)
if [ "$b5_once" = "$b5_sonra" ]; then kod=0; else kod=1; fi
kontrol "B5 davranisi: TEST + git ref cikisinda /tmp temiz (trap ezilmesi yok)" "$kod" \
  "gecici dizin temizlenmedi — trap ezilmesi devam ediyor"

# ── SONUC ────────────────────────────────────────────────────────────────────
if [ "$bulgu" -gt 0 ]; then
  echo "deploy surum okuma: $gecen gecen / $bulgu BULGU"
  exit 1
fi
echo "deploy surum okuma: PASS ($gecen kontrol, 0 bulgu)"
