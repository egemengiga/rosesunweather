#!/bin/bash
set -euo pipefail

# RoseSun Weather - Portable Whitelisted Deploy Script
# Environment variables (no hardcoded server credentials or private paths):
#   GH_DEPLOY_TARGET  : 'prod' or 'test' (fail-closed)
#   GH_PROD_APPROVED  : must be '1' for production deployment
#   GH_PROD_WEBROOT   : target webroot for prod (default: /var/www/rosesunweather)
#   GH_TEST_WEBROOT   : target webroot for test (default: /var/www/rosesunweather-test)
#   GH_SITE_URL       : canonical production URL (default: https://rosesunweather.com)
#   GH_TEST_URL       : isolated test origin URL (default: https://test.rosesunweather.com)
#   GH_DEPLOY_DRY_RUN : set to '1' to build & verify whitelist package only
#
# All published files are strictly whitelisted below; files outside WHITELIST
# cannot enter the deploy bundle.

# GH_DEPLOY_TARGET: hangi ortama yayımlanacağı. FAIL-CLOSED: tanınmayan değer
# betiği durdurur, sessizce production'a düşmez.
#   prod (varsayılan) -> Target webroot + GitHub push
#   test              -> Isolated TEST webroot only (no production write, no push)
# Test ortamı ayrı bir ORIGIN'dir (test.rosesunweather.com); bu yüzden
# localStorage / Cache Storage / service worker kaydı canlıdan tamamen izoledir.
# Aynı origin altında /test/ yolu KULLANILMAZ — o, depoları karıştırırdı.
DEPLOY_TARGET="${GH_DEPLOY_TARGET:-prod}"
CLEANUP_PUBLISH_DIR=0
PUBLISH_DIR=""
PROD_OVERLAY_DIR=""
GH_REF_HTML=""

cleanup_deploy() {
  if [ -n "${PROD_OVERLAY_DIR}" ]; then
    rm -rf -- "${PROD_OVERLAY_DIR}"
  fi
  if [ "${CLEANUP_PUBLISH_DIR}" = "1" ] && [ -n "${PUBLISH_DIR}" ] && [ -d "${PUBLISH_DIR}" ]; then
    rm -rf "${PUBLISH_DIR}"
  fi
  if [ -n "${GH_REF_HTML}" ] && [ -f "${GH_REF_HTML}" ]; then
    rm -f "${GH_REF_HTML}"
  fi
}
trap cleanup_deploy EXIT

case "${DEPLOY_TARGET}" in
  prod) PUBLISH_DIR="v10-5-14-source" ;;
  test)
    # Test paketi git dışında, geçici dizinde kurulur; LegacyHost kaynağı olan
    # v10-5-14-source'a asla dokunmaz.
    PUBLISH_DIR="$(mktemp -d -t gercek-hava-test-XXXXXX)"
    CLEANUP_PUBLISH_DIR=1
    ;;
  *)
    echo "HATA: GH_DEPLOY_TARGET yalnız 'prod' veya 'test' olabilir; gelen: '${DEPLOY_TARGET}'" >&2
    exit 1
    ;;
esac

# FAIL-CLOSED: production deploy/push/release requires an explicit, per-run
# approval. TEST alias deployleri bu kapıya takılmaz. Kullanıcı açıkça
# "canlıya al/deploy et/yayınla" demedikçe bu değişken verilmez.
if [ "${DEPLOY_TARGET}" = "prod" ] && [ "${GH_PROD_APPROVED:-0}" != "1" ]; then
  echo "HATA: Production deploy/push için GH_PROD_APPROVED=1 açık onayı zorunludur." >&2
  echo "TEST için: GH_DEPLOY_TARGET=test ./deploy_all.sh" >&2
  exit 1
fi

# GH_DEPLOY_REF: paketin hangi kaynaktan kurulacağı.
#   boş (varsayılan) -> çalışma ağacındaki dosyalar
#   bir git ref'i     -> o commit'teki dosyalar (örn. HEAD~1)
# Çalışma ağacında yayımlanmaması gereken bir aday sürüm dururken, canlı sürümü
# temiz paketle yeniden yayımlamak için gereklidir.
DEPLOY_REF="${GH_DEPLOY_REF:-}"

if [ -n "${DEPLOY_REF}" ]; then
  # v10.8.10: `git show ... | grep -m 1` deseni ORTAM BAGIMLIDIR. grep ilk
  # eslesmede cikar (desen 188. baytta), git show ise ~1 MB yazmaya devam eder;
  # SIGPIPE'i handle etmeyen bir git surumunde pipeline 141 doner ve
  # `set -o pipefail` + `set -e` yuzunden commit'ten yayin/geri donus yolu
  # SESSIZCE durur. Bu sunucuda (git 2.47.3) 45 denemede ureyemedi
  # (PIPESTATUS: git_show=0 grep=0), ama desen kirilgan oldugu icin
  # deterministik hale getirildi: once tam dosyaya yaz, sonra dosyadan oku.
  # Boylece SIGPIPE fiziksel olarak IMKANSIZ. pipefail KAPATILMADI.
  # v10.8.11 (B5): tek cleanup_deploy trapi kullanilir; ikinci trap ilki ezmez.
  GH_REF_HTML="$(mktemp -t gh-deploy-ref-XXXXXX.html)"
  git show "${DEPLOY_REF}:index.html" > "${GH_REF_HTML}"
  VERSION=$(grep -m 1 -o 'v10\.[0-9.]*' "${GH_REF_HTML}")
  echo "KAYNAK: git ref '${DEPLOY_REF}' (çalışma ağacı KULLANILMIYOR)"
else
  VERSION=$(grep -m 1 -o 'v10\.[0-9.]*' index.html)
  echo "KAYNAK: çalışma ağacı"
fi

# Yayına çıkacak dosyaların TAMAMI. Yeni bir asset eklenirse buraya da
# eklenmelidir; aksi halde aşağıdaki doğrulama adımı deploy'u durdurur.
WHITELIST=(
  index.html
  duyuru-v10.9.30.js
  duyuru-v10.9.30.css
  duyuru-v10.9.30.jpg
  duyuru-kirmizi-v10.9.30.jpg
  # v10.9.38 16.11.2026: duyuru kapatildi, index.html yuklemez; yukaridaki dort
  # dosya SW APP_SHELL butunlugu icin yayinda kalir.
  # v10.9.41 17.11.2026: destek anketi gh-devam-v10.9.38.* kaldirildi; APP_SHELL'de
  # degildi, rsync --delete sunucudan da siler. Oy defteri sunucuda arsiv.
  # NOT: bu dizi icinde parantez karakteri kullanmayin; testler diziyi ilk
  # kapanis parantezine kadar okur.
  service-worker.js
  manifest.webmanifest
  reality-cloud.js
  reality-precip.js
  rainviewer.js
  reality-lightning.js
  reality-fog.js
  i18n-ru.js
  piper-tts-worker.js
  THIRD_PARTY_NOTICES.txt
  suncalc.js
  favicon.ico
  favicon-16x16.png
  favicon-32x32.png
  apple-touch-icon.png
  icon-192.png
  icon-512.png
  icon-maskable-192.png
  icon-maskable-512.png
  rosesun-sweater.svg
  rosesun-logo-header-transparent.svg
  assets/new-year-2027/snowman.svg
  assets/new-year-2027/hot-coffee.svg
  assets/new-year-2027/chocolate.svg
  assets/new-year-2027/snowflake.svg
  assets/new-year-2027/new-year-clock-2027.svg
  assets/new-year-2027/fireworks.svg
  ru/index.html
  ru/paylasim.jpg
  seo-pages.css
  robots.txt
  sitemap.xml
  llms.txt
  404.html
  en/index.html
  de/index.html
  ru/pogoda/index.html
  reklamsiz-hava-durumu/index.html
  sesli-hava-durumu/index.html
  15-gunluk-hava-durumu/index.html
  semsiye-almali-miyim/index.html
  hava-modelleri/index.html
  uygulama-yukle/index.html
  gecmis-hava-durumu/index.html
  veri-kaynaklari/index.html
  hakkimizda/index.html
  _headers
  .htaccess
)

# Eski referanslar (ör. RainViewer içeren v10.7.66) yeni gözlem varlıklarını
# içermeyebilir. Ref tabanlı rollback'ta yalnız o commit'te mevcut whitelist
# dosyalarını yayınla; çalışma ağacı/prod normal akışında tüm liste zorunludur.
if [ -n "${DEPLOY_REF}" ]; then
  REF_WHITELIST=()
  for dosya in "${WHITELIST[@]}"; do
    if git cat-file -e "${DEPLOY_REF}:${dosya}" 2>/dev/null; then
      REF_WHITELIST+=("${dosya}")
    else
      echo "Ref rollback: ${dosya} yok, paket dışı bırakıldı."
    fi
  done
  WHITELIST=("${REF_WHITELIST[@]}")
fi

echo "--- DEPLOY BAŞLIYOR: ${VERSION} ---"

# 1. Temiz yayın paketini kur
echo "Yayın paketi hazırlanıyor (whitelist): ${PUBLISH_DIR}/"
rm -rf "${PUBLISH_DIR}"
mkdir -p "${PUBLISH_DIR}"
for dosya in "${WHITELIST[@]}"; do
  # v10.8.94: alt dizinli varlik (ru/index.html) icin hedef dizin once kurulur.
  mkdir -p "$(dirname "${PUBLISH_DIR}/${dosya}")"
  if [ -n "${DEPLOY_REF}" ]; then
    if ! git show "${DEPLOY_REF}:${dosya}" > "${PUBLISH_DIR}/${dosya}" 2>/dev/null; then
      echo "HATA: whitelist dosyası '${DEPLOY_REF}' ref'inde bulunamadı: ${dosya}" >&2
      exit 1
    fi
  else
    if [ ! -f "${dosya}" ]; then
      echo "HATA: whitelist dosyası kökte bulunamadı: ${dosya}" >&2
      exit 1
    fi
    cp "${dosya}" "${PUBLISH_DIR}/${dosya}"
  fi
done

# 2. Doğrula: pakette whitelist dışı dosya kalmamalı
# v10.8.94: alt dizinli girdilerin (ru/index.html) üst dizinleri de beklenen listeye
# girer; başka hiçbir dizin veya dosya kabul edilmez.
BEKLENEN=$(
  for dosya in "${WHITELIST[@]}"; do
    printf '%s\n' "${dosya}"
    ust="$(dirname "${dosya}")"
    while [ "${ust}" != "." ]; do printf '%s\n' "${ust}"; ust="$(dirname "${ust}")"; done
  done | sort -u
)
GERCEK=$(cd "${PUBLISH_DIR}" && find . -mindepth 1 -printf '%P\n' | sort)
if [ "${BEKLENEN}" != "${GERCEK}" ]; then
  echo "HATA: yayın paketi whitelist ile örtüşmüyor. Fark:" >&2
  diff <(echo "${BEKLENEN}") <(echo "${GERCEK}") >&2 || true
  exit 1
fi
echo "Paket doğrulandı: ${#WHITELIST[@]} dosya, fazlalık yok."

# 3. APP_SHELL bütünlüğü: service-worker'ın precache listesindeki her dosya
# pakette olmalı. Eksikse SW install sessizce başarısız olur ve PWA bozulur.
while read -r shell_dosya; do
  [ -z "${shell_dosya}" ] && continue
  [ "${shell_dosya}" = "./" ] && continue
  hedef="${PUBLISH_DIR}/${shell_dosya#./}"
  if [ ! -f "${hedef}" ]; then
    echo "HATA: APP_SHELL dosyası yayın paketinde yok: ${shell_dosya}" >&2
    exit 1
  fi
done < <(sed -n '/const APP_SHELL = \[/,/\];/p' "${PUBLISH_DIR}/service-worker.js" | grep -oE '"[^"]+"' | tr -d '"')
echo "APP_SHELL bütünlüğü doğrulandı."

# Optional area labels are packaged only for TEST. Never stage them in
# v10-5-14-source, which is tracked by Git.
if [ -n "${GH_TEST_GPS_AREAS:-}" ]; then
  if [ "${DEPLOY_TARGET}" != "test" ]; then
    echo "GH_TEST_GPS_AREAS requires the test deployment target." >&2
    exit 1
  fi
  python3 scripts/package-gps-areas.py "${GH_TEST_GPS_AREAS}" "${PUBLISH_DIR}/index.html"
fi

# 3b. TEST ortamı: arama motoru indekslemesini paketin içinde kapat.
  # _headers geriye donuk paket uyumlulugu icin kalir; Hosting noindex
  # basligini ayri TEST Nginx vhost'u gonderir.
if [ "${DEPLOY_TARGET}" = "test" ]; then
  {
    echo ""
    echo "/*"
    echo "  X-Robots-Tag: noindex, nofollow, noarchive"
  } >> "${PUBLISH_DIR}/_headers"
  printf 'User-agent: *\nDisallow: /\n' > "${PUBLISH_DIR}/robots.txt"
  rm -f "${PUBLISH_DIR}/sitemap.xml"
  find "${PUBLISH_DIR}" -name '*.html' -exec sed -i -E 's/<meta name="robots" content="[^"]*"/<meta name="robots" content="noindex, nofollow, noarchive"/g' {} +
  echo "TEST paketi: X-Robots-Tag noindex ve static HTML noindex eklendi."

  # Build kimliği: aynı aday üzerinde çalışırken sürüm numarası ARTIRILMAZ
  # (v10.7.68 sabit kalır); test build'leri commit kısa SHA'sı ile ayırt edilir.
  # Yalnız TEST paketine yazılır; kaynak dosya ve production paketi değişmez.
  BUILD_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo bilinmiyor)"
  # Deploy calisma agacindan paketler, HEAD'den degil. Commit edilmemis
  # degisiklik varken duz SHA yazmak YANILTICIDIR: sahada "ecf7e4b soyle
  # davrandi" diye rapor edilir ama o commit'te o kod yoktur.
  # --untracked-files=no: pakete girmeyen artik dosyalar (build ciktilari,
  # gecici sondalar) damgayi kirletmemeli, yoksa sinyal her deploy'da yanar ve
  # anlamini yitirir. Onemli olan TAKIP EDILEN kaynagin HEAD'den sapmasidir.
  if [ -n "$(git status --porcelain --untracked-files=no 2>/dev/null)" ]; then
    BUILD_SHA="${BUILD_SHA}-kirli"
  fi

  # TEST kurulumunun ana ekran/sekme/kisayol ikonu production ile karismasin.
  # TEST ikonlari resmi RoseSun logosunun mor zeminli varyantidir (v10.9.01 logo v2;
  # scripts/rosesun-icon-uret.sh) ve
  # YALNIZ gecici TEST paketindeki production adli dosyalarin ustune yazilir.
  # Production paketi ve v10-5-14-source degismez.
  TEST_PWA_ASSET_DIR="assets/test-pwa"
  TEST_PWA_ASSETS=(
    favicon.ico favicon-16x16.png favicon-32x32.png
    apple-touch-icon.png icon-192.png icon-512.png
    icon-maskable-192.png icon-maskable-512.png
  )
  for dosya in "${TEST_PWA_ASSETS[@]}"; do
    if [ -n "${DEPLOY_REF}" ]; then
      if ! git show "${DEPLOY_REF}:${TEST_PWA_ASSET_DIR}/${dosya}" > "${PUBLISH_DIR}/${dosya}" 2>/dev/null; then
        echo "HATA: TEST PWA varligi ref'te bulunamadi: ${DEPLOY_REF}:${TEST_PWA_ASSET_DIR}/${dosya}" >&2
        exit 1
      fi
    else
      if [ ! -f "${TEST_PWA_ASSET_DIR}/${dosya}" ]; then
        echo "HATA: TEST PWA varligi bulunamadi: ${TEST_PWA_ASSET_DIR}/${dosya}" >&2
        exit 1
      fi
      cp "${TEST_PWA_ASSET_DIR}/${dosya}" "${PUBLISH_DIR}/${dosya}"
    fi
  done
  echo "TEST paketi: RoseSun Weather TEST PWA/favicon varliklari uygulandi."
  # Damgalama ayri betikte: deploy_all.sh icinde ic ice tirnakli python -c
  # blogu bash tarafindan bozuluyordu. Betik ne yaptigini kendi basliginda
  # anlatiyor; ozeti gh-build damgasi (deneysel kolun fail-closed bayragi),
  # ?v= cache-busting ve ASIL kapi olan CACHE_NAME tazelemesi.
  # FAIL-CLOSED: damgalama basarisiz olursa deploy DURUR. Aksi halde deneysel
  # bayrak veya cache tazeleme sessizce eksik kalir ve test sürümü eski kodu
  # gösterirdi.
  # v10.8.94: Rusca paylasim sayfasinin mutlak og:/canonical adresleri TEST alanina
  # cevrilir; yoksa onizleme production'i (henuz /ru/ olmayan) gosterirdi.
  # FAIL-CLOSED: cevrilmis adres yoksa veya production adresi kaldiysa deploy durur.
  if [ -f "${PUBLISH_DIR}/ru/index.html" ]; then
    sed -i 's#https://rosesunweather\.com/#https://test.rosesunweather.com/#g' "${PUBLISH_DIR}/ru/index.html"
    if grep -q 'https://rosesunweather\.com/' "${PUBLISH_DIR}/ru/index.html" ||
       ! grep -q 'content="https://test.rosesunweather.com/ru/paylasim.jpg"' "${PUBLISH_DIR}/ru/index.html"; then
      echo "HATA: TEST ru/index.html adresleri cevrilemedi." >&2
      exit 1
    fi
    echo "TEST paketi: ru/index.html og: adresleri TEST alanina cevrildi."
  fi
  if ! python3 scripts/test-paketi-damgala.py \
        "${PUBLISH_DIR}/index.html" "${PUBLISH_DIR}/service-worker.js" \
        "${PUBLISH_DIR}/manifest.webmanifest" "${BUILD_SHA}"; then
    echo "HATA: TEST paketi damgalanamadi." >&2
    exit 1
  fi

  # TEST ZIP çıktısı: talep edilmişse veya GH_TEST_ZIP_CIKTI belirtilmişse,
  # yayınlanan damgalı ve mor ikonlu gerçek TEST paketini ZIP olarak kaydet.
  if [ -n "${GH_TEST_ZIP_CIKTI:-}" ]; then
    python3 -c "
import sys, os, zipfile
pdir, zout = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zout, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(pdir):
        for f in sorted(files):
            full = os.path.join(root, f)
            arc = os.path.relpath(full, pdir)
            zf.write(full, arc)
" "${PUBLISH_DIR}" "${GH_TEST_ZIP_CIKTI}"
    echo "TEST paketi ZIP arşivi kaydedildi: ${GH_TEST_ZIP_CIKTI}"
  fi
fi

# Production area labels modify a temporary copy. The tracked release
# directory is always built from the unconfigured source.
DEPLOY_PAYLOAD="${PUBLISH_DIR}"
if [ "${DEPLOY_TARGET}" = "prod" ] && [ -n "${GH_PROD_GPS_AREAS:-}" ]; then
  PROD_OVERLAY_DIR="$(mktemp -d -t gercek-hava-prod-XXXXXX)"
  cp -a -- "${PUBLISH_DIR}/." "${PROD_OVERLAY_DIR}/"
  python3 scripts/package-gps-areas.py "${GH_PROD_GPS_AREAS}" "${PROD_OVERLAY_DIR}/index.html"
  DEPLOY_PAYLOAD="${PROD_OVERLAY_DIR}"
fi

# GH_DEPLOY_DRY_RUN=1 ile yalnız paket kurulur ve doğrulanır; yayın yapılmaz.
if [ "${GH_DEPLOY_DRY_RUN:-0}" = "1" ]; then
  echo "DRY RUN (${DEPLOY_TARGET}): paket hazır ve doğrulandı, yayın adımları atlandı."
  exit 0
fi

if [ "${DEPLOY_TARGET}" = "test" ]; then
  # Isolated TEST webroot (parameterized via GH_TEST_WEBROOT).
  PROD_DIR_CHECK="${GH_PROD_WEBROOT:-/var/www/rosesunweather}"
  TEST_DIR="${GH_TEST_WEBROOT:-/var/www/rosesunweather-test}"
  if [ "${TEST_DIR}" = "${PROD_DIR_CHECK}" ] ||
     [ ! -d "${TEST_DIR}" ] || [ -L "${TEST_DIR}" ] ||
     [ "$(realpath -e -- "${TEST_DIR}")" != "${TEST_DIR}" ] ||
     [ ! -w "${TEST_DIR}" ]; then
    echo "HATA: TEST dizini hazir/guvenli/yazilabilir degil: ${TEST_DIR}" >&2
    echo "GH_TEST_WEBROOT ortam degiskeniyle yazilabilir bir test dizini tanimlayin." >&2
    exit 1
  fi
  # v10.9.72: receiver-side protect filters restored. Separately deployed
  # sub-sites (/gelecek/ test copy) and control directories are never deleted
  # by the TEST sync; stale public files of this app are still removed.
  echo "1. TEST dizinine senkronize ediliyor (${TEST_DIR})..."
  if ! rsync -a --no-owner --no-group --chmod=Fu+rw,Fgo+r,Du+rwx,Dgo+rx \
       --checksum --delay-updates --delete-delay \
       --filter='P /.git/***' --filter='P /.codex/***' \
       --filter='P /.aws/***' --filter='P /.agents/***' \
       --filter='P /gelecek/***' \
       -- "${PUBLISH_DIR}/" "${TEST_DIR}/"; then
    echo "HATA: TEST rsync basarisiz." >&2
    exit 1
  fi
  if ! python3 scripts/test-env-verify.py \
       "${PUBLISH_DIR}" "${TEST_DIR}" "${BUILD_SHA}"; then
    echo "HATA: TEST dogrulamasi basarisiz." >&2
    exit 1
  fi
  echo "--- TEST DEPLOY TAMAMLANDI: ${VERSION} (${BUILD_SHA:-?}) ---"
  # Yayımlanmış ortamı ölçen Chromium kapıları. Varsayılan kapalı;
  # GH_TEST_DOGRULA=1 ile açılır.
  if [ "${GH_TEST_DOGRULA:-0}" = "1" ]; then
    echo
    bash tests/run-test-ortami-dogrula.sh
  else
    echo "Doğrulama için: bash tests/run-test-ortami-dogrula.sh"
  fi
  exit 0
fi

# 5.1 Production static webroot (parameterized via GH_PROD_WEBROOT)
if [ "${DEPLOY_TARGET}" != "prod" ]; then
    echo "HATA: Production hedefi yalnizca prod modunda kullanilabilir." >&2
    exit 1
fi
PROD_DIR="${GH_PROD_WEBROOT:-/var/www/rosesunweather}"
SITE_URL="${GH_SITE_URL:-https://rosesunweather.com}"
if [ ! -d "${PROD_DIR}" ] || [ -L "${PROD_DIR}" ] || \
   [ "$(realpath -e -- "${PROD_DIR}")" != "${PROD_DIR}" ] || \
   [ ! -w "${PROD_DIR}" ]; then
    echo "HATA: Production yayin dizini beklenen konumda veya yazilabilir degil: ${PROD_DIR}" >&2
    exit 1
fi

echo "3. Production webroot senkronize ediliyor (${PROD_DIR})..."
# v10.9.72: protect filters restored; /game/ is deployed independently and is
# kept outside both transfer and deletion.
if rsync -a --no-owner --no-group --chmod=Fu+rw,Fgo+r,Du+rwx,Dgo+rx \
        --checksum --delay-updates --delete-delay \
        --filter='P /.git/***' --filter='P /.codex/***' \
        --filter='P /.aws/***' --filter='P /.agents/***' \
        --filter='P /yandex_*.html' \
        --exclude='/game/***' \
        -- "${DEPLOY_PAYLOAD}/" "${PROD_DIR}/"; then
    echo "Dosya senkronizasyonu tamamlandi."
else
    echo "HATA: Production rsync basarisiz; production deploy tamamlanmadi!" >&2
    exit 1
fi

# Yerel yayin dizinindeki kritik dosyalar paketle bayt bayt ayni olmali.
for dosya in index.html service-worker.js manifest.webmanifest; do
    if ! kaynak_sha="$(sha256sum -- "${DEPLOY_PAYLOAD}/${dosya}")" ||
       ! hedef_sha="$(sha256sum -- "${PROD_DIR}/${dosya}")"; then
        echo "HATA: SHA256 okunamadi: ${dosya}" >&2
        exit 1
    fi
    if [ "${kaynak_sha%% *}" != "${hedef_sha%% *}" ]; then
        echo "HATA: SHA256 farki: ${dosya}" >&2
        exit 1
    fi
    echo "SHA256 OK: ${dosya} (${kaynak_sha%% *})"
done

site_http_kontrol() {
    local url="$1" beklenen_kod="$2" beklenen_yonlendirme="${3:-}"
    local yanit kod yonlendirme
    if ! yanit="$(curl --silent --show-error --output /dev/null \
                     --connect-timeout 5 --max-time 20 \
                     --write-out '%{http_code} %{redirect_url}' "${url}")"; then
        echo "HATA: HTTP erisimi basarisiz: ${url}" >&2
        return 1
    fi
    read -r kod yonlendirme <<< "${yanit}"
    if [ "${kod}" != "${beklenen_kod}" ] || \
       [ "${yonlendirme:-}" != "${beklenen_yonlendirme}" ]; then
        echo "HATA: HTTP ${url}: ${kod} ${yonlendirme:-} (beklenen: ${beklenen_kod} ${beklenen_yonlendirme})" >&2
        return 1
    fi
    echo "HTTP OK: ${url} -> ${kod} ${yonlendirme:-}"
}

if [ "${GH_SKIP_HTTP_CHECK:-0}" != "1" ]; then
    site_http_kontrol "${SITE_URL}/" 200
    site_http_kontrol "${SITE_URL}/service-worker.js" 200
    site_http_kontrol "${SITE_URL}/manifest.webmanifest" 200
    site_http_kontrol "${SITE_URL}/ru/" 200
    site_http_kontrol "${SITE_URL}/ru/paylasim.jpg" 200
fi

# 5.5 YAYIN DİZİNİNİ COMMIT'LE (YALNIZ prod)
#
# NEDEN: prod modda PUBLISH_DIR, repoda TAKİP EDİLEN `v10-5-14-source/`
# dizinidir ve yukarıda (paket hazırlama adımı) her deploy'da silinip yeniden
# kuruluyor. Commit edilmezse çalışma ağacı her üretim deploy'undan sonra KİRLİ
# kalıyor: repo "eski sürüm" derken dizinde yayımlanan yeni sürüm duruyor ve
# sonraki ajan açıklanamayan bir diff buluyor.
#
# Geçmişte bu, elle atılan `chore(deploy): sync v10-5-14-source with ...`
# commit'leriyle kapatılıyordu; hatırlamaya bağlı olduğu için 09.09.2026'da
# v10.7.99 deploy'unda atlandı ve iz bıraktı. Adım artık betiğe gömülü.
#
# Sınırlar:
#  · YALNIZ ${PUBLISH_DIR} stage edilir — başka hiçbir dosya süpürülmez.
#  · TEST modunda PUBLISH_DIR geçici bir mktemp dizinidir, repoda değildir;
#    bu blok hiç çalışmaz.
#  · Değişiklik yoksa commit atılmaz (boş commit üretmez).
#  · `--no-verify` KULLANILMAZ; hook'lar normal şekilde çalışır. Sürüm kapısı
#    yalnız kök dizindeki index.html/service-worker.js/manifest.webmanifest
#    yollarına baktığı için bu commit onu tetiklemez.
#  · Commit başarısız olursa deploy'u DÜŞÜRMEZ (paket zaten yayında); yalnız
#    uyarı verir, çünkü sessiz kirli ağaç asıl sorundur.
if [ "${DEPLOY_TARGET}" = "prod" ]; then
    if git diff --quiet -- "${PUBLISH_DIR}" && git diff --cached --quiet -- "${PUBLISH_DIR}"; then
        echo "Yayın dizini zaten senkron; commit gerekmedi."
    else
        echo "Yayın dizini commit'leniyor (${PUBLISH_DIR})..."
        git add -- "${PUBLISH_DIR}"
        if git commit -m "chore(deploy): sync ${PUBLISH_DIR} with ${VERSION} release"; then
            echo "Yayın dizini commit'lendi."
        else
            echo "UYARI: Yayın dizini commit edilemedi; çalışma ağacı kirli kalabilir." >&2
        fi
    fi
fi

# 6. GitHub Push (Tüm modellerin ve yerelin senkronizasyonu için)
# GH_SKIP_GIT_PUSH=1 ile atlanır. Çalışma ağacında yayımlanmaması gereken bir
# aday sürüm dururken (GH_DEPLOY_REF ile eski bir ref yayımlanırken) push, o
# adayı uzağa iterdi; bu yüzden ayrı denetlenebilir olmalı.
if [ "${GH_SKIP_GIT_PUSH:-0}" = "1" ]; then
    echo "4. GitHub push atlandı (GH_SKIP_GIT_PUSH=1)."
else
    echo "4. Değişiklikler GitHub'a gönderiliyor..."
    if git push origin master; then
        echo "GitHub başarıyla senkronize edildi!"
    else
        echo "UYARI: GitHub'a push yapılamadı!" >&2
    fi
fi

echo "--- TÜM DEPLOY İŞLEMLERİ TAMAMLANDI! ---"
