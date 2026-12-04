#!/usr/bin/env python3
"""
TEST paketini damgalar. Yalnız deploy_all.sh'ın TEST yolundan çağrılır ve
argüman olarak GEÇİCİ paket dizinindeki dosyaları alır; kaynak ağaca ve
production paketine asla dokunmaz.

Üç iş yapar:

1) <meta name="gh-build"> ekler.
   Bu damga TEST kimliğini ve cache ayrımını doğrular. v10.9.36 itibarıyla
   yağış kararı ayrıca açık gh-precip-decision=active damgası ve kanonik origin
   ile hem production hem TEST için yetkilidir; gh-build yalnız TEST kimliğidir.

2) ?v=X.Y.Z -> ?v=X.Y.Z-<sha>
   Aynı aday üzerinde sürüm numarası artırılmadığı için (v10.7.68 sabit)
   ?v= de sabit kalırdı. v10.7.30 turunda tam olarak bu yaşandı: değişiklik
   canlıya çıktı ama tarayıcı cache'teki eskisini yüklediği için hiç
   çalışmadı.

3) CACHE_NAME ve gh_sw_reloaded_* anahtarına SHA ekler.  <-- ASIL KAPI
   service-worker.js'in fetch handler'ı caches.match(request,
   { ignoreSearch: true }) kullanıyor; yani (2) tek başına SW cache'ini
   BOZMAZ. Dönen ziyaretçi eski dosyayı almaya devam ederdi. CACHE_NAME
   değişince tarayıcı SW'yi bayt farkından yeni sayar, activate handler'ı
   eşleşmeyen gercek-hava-* cache'lerini siler ve paket gerçekten tazelenir.
"""
import io
import json
import re
import sys


def oku(yol):
    return io.open(yol, encoding="utf-8").read()


def yaz(yol, icerik):
    io.open(yol, "w", encoding="utf-8").write(icerik)


def main():
    if len(sys.argv) != 5:
        print("kullanim: test-paketi-damgala.py <index.html> <service-worker.js> <manifest.webmanifest> <sha>",
              file=sys.stderr)
        return 2
    idx_yol, sw_yol, manifest_yol, sha = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
    # -kirli eki: paket commit edilmemis calisma agacindan alindi demektir.
    if not re.fullmatch(r"[0-9a-f]{7,40}(-kirli)?", sha):
        print("HATA: gecersiz build SHA: %r" % sha, file=sys.stderr)
        return 1

    idx = oku(idx_yol)

    # v10.9.30: explicit environment flag; old refs remain rollback-compatible.
    if '<meta name="gh-environment"' in idx:
        if idx.count('<meta name="gh-environment" content="production">') != 1:
            print("HATA: environment damgasi belirsiz", file=sys.stderr)
            return 1
        idx = idx.replace('<meta name="gh-environment" content="production">',
                          '<meta name="gh-environment" content="test">', 1)

    # DIKKAT: burada duz metin araması KULLANILMAZ. Kaynak dosyada bu damgayı
    # ANLATAN yorum satırları var ve düz arama onlara da takılıyor — ilk
    # denemede tam olarak bu oldu, deploy kendi açıklamamdan ötürü durdu.
    # Gerçek etiketin ayırt edici işareti content= niteliğidir.
    if re.search(r'<meta\s+name="gh-build"\s+content=', idx):
        print("HATA: pakette zaten gh-build damgasi var.", file=sys.stderr)
        return 1
    if "</head>" not in idx:
        print("HATA: </head> bulunamadi, damga eklenemiyor.", file=sys.stderr)
        return 1
    idx = idx.replace("</head>",
                      '  <meta name="gh-build" content="%s">\n</head>' % sha, 1)

    # v10.9.44: SEO <title> surum icermez; kanonik surum <meta name="gh-version">
    # uzerinden okunur. Eski commitlere (DEPLOY_REF) geri donus icin eski
    # <title>RoseSun Weather - vX.Y.Z</title> desenine geri dusulur.
    meta_version = re.search(r'<meta\s+name="gh-version"\s+content="(v10\.\d+\.\d+)"', idx)
    title_version = re.search(r'<title>RoseSun Weather - (v10\.\d+\.\d+)</title>', idx)
    if meta_version:
        version = meta_version.group(1)
    elif title_version:
        version = title_version.group(1)
    else:
        print("HATA: RoseSun production surumu (gh-version/title) bulunamadi.", file=sys.stderr)
        return 1

    # TEST ortaminda arama motoru indekslemesi HTML seviyesinde de kapatilir.
    idx = re.sub(
        r'(<meta\s+name="robots"\s+content=")[^"]*(">)',
        r'\1noindex, nofollow, noarchive\2', idx, count=1)

    # TEST PWA kimligi production'dan paketleme aninda ayrilir. Kaynak index ve
    # production manifesti canli RoseSun adini ve ikonlarini korur.
    idx, n_title = re.subn(r"<title>[^<]*</title>",
                           "<title>RoseSun Weather TEST - %s</title>" % version, idx, count=1)
    if re.search(r'document\.title\s*=\s*`RoseSun Weather\s*-\s*v[\d.]+`;', idx):
        idx, n_dynamic_title = re.subn(
            r'document\.title\s*=\s*`RoseSun Weather\s*-\s*v[\d.]+`;',
            'document.title = "RoseSun Weather TEST - %s";' % version, idx, count=1)
    else:
        n_dynamic_title = 1 if 'isTestEnv' in idx and 'RoseSun Weather TEST' in idx else 0
    meta_adlari = ("application-name", "apple-mobile-web-app-title")
    n_meta = 0
    for meta_adi in meta_adlari:
        idx, adet = re.subn(
            r'(<meta\s+name="%s"\s+content=")[^"]*(">)' % re.escape(meta_adi),
            r'\1RoseSun Weather TEST\2', idx, count=1)
        n_meta += adet
    for meta_adi in ("og:site_name", "og:title"):
        idx = re.sub(
            r'(<meta\s+property="%s"\s+content=")[^"]*(">)' % re.escape(meta_adi),
            r'\1RoseSun Weather TEST\2', idx, count=1)
    idx = re.sub(r'(<meta\s+name="twitter:title"\s+content=")[^"]*(">)',
                 r'\1RoseSun Weather TEST\2', idx, count=1)

    # v10.8.94: header'a TEST rozeti EKLENMEZ. CANLI ve TEST yan yana ayni dikey
    # hizada baslamali; TEST kimligi calisma aninda baslik rengi + surum satiri eki
    # olarak verilir (index.html setupTestEnvironmentBanner). Header hala ayni
    # markayi tasimali; yoksa kaynak bozulmus demektir.
    n_header = len(re.findall(
        r'src="rosesun-logo-header-transparent\.svg\?v=10\.\d+\.\d+"[^>]*> RoseSun Weather\s*</h1>', idx))

    # Kaynaktaki inline favicon production RoseSun ikonudur. TEST paketinde onu
    # kaldir; dosya tabanli faviconlar mor cerceveli RoseSun varliklarina gider.
    idx, n_inline_icon = re.subn(
        r'\s*<link\s+rel="icon"\s+type="image/png"\s+sizes="32x32"\s+href="data:image/png;base64,[^"]+">',
        "", idx, count=1)
    test_assetleri = (
        "manifest.webmanifest", "favicon.ico", "favicon-32x32.png",
        "favicon-16x16.png", "apple-touch-icon.png")
    for varlik in test_assetleri:
        idx = idx.replace('href="%s"' % varlik,
                          'href="%s?build=%s"' % (varlik, sha))
    # v10.9.01: paylasim gorseli tam dolu maskable ikon (yeni adres: platform onbellegi
    # eski logoyu adrese gore tutar). og:image, og:image:secure_url, twitter:image = 3.
    n_sosyal = idx.count('https://rosesunweather.com/icon-maskable-512.png')
    idx = idx.replace('https://rosesunweather.com/icon-maskable-512.png',
                      'https://test.rosesunweather.com/icon-maskable-512.png?build=%s' % sha)
    idx = idx.replace('<meta property="og:url" content="https://rosesunweather.com/">',
                      '<meta property="og:url" content="https://test.rosesunweather.com/">')

    # (?![\w.-]) : zaten damgalanmis bir surumu ikinci kez damgalamayi onler.
    idx, n_cache = re.subn(r"\?v=(\d+\.\d+\.\d+)(?![\w.-])",
                           lambda m: "?v=%s-%s" % (m.group(1), sha), idx)
    idx, n_guard = re.subn(r'("gh_sw_reloaded_v[\d_]+)"',
                           lambda m: '%s_%s"' % (m.group(1), sha), idx)

    sw = oku(sw_yol)
    sw, n_name = re.subn(r'(const CACHE_NAME = "gercek-hava-v[\d-]+)"',
                         lambda m: '%s-%s"' % (m.group(1), sha), sw)

    manifest = json.loads(oku(manifest_yol))
    manifest["id"] = "/rosesun-weather-test"
    manifest["name"] = "RoseSun Weather TEST"
    manifest["short_name"] = "RoseSun TEST"
    manifest["start_url"] = "./index.html?app=test&build=%s" % sha
    manifest["scope"] = "./"
    for icon in manifest.get("icons", []):
        kaynak = str(icon.get("src", "")).split("?", 1)[0]
        icon["src"] = "%s?build=%s" % (kaynak, sha)
    # v10.9.15: getInstalledRelatedApps yalniz ayni kokenin manifestini tanir; TEST kendi adresini gosterir.
    for uygulama in manifest.get("related_applications", []):
        if uygulama.get("platform") == "webapp":
            uygulama["url"] = "https://test.rosesunweather.com/manifest.webmanifest"

    hatalar = []
    if n_cache == 0:
        hatalar.append("?v= cache-busting hic bulunamadi")
    if n_guard != 1:
        hatalar.append("gh_sw_reloaded anahtari %d kez bulundu (beklenen 1)" % n_guard)
    if n_name != 1:
        hatalar.append("CACHE_NAME %d kez bulundu (beklenen 1)" % n_name)
    if n_title != 1 or n_dynamic_title != 1:
        hatalar.append("TEST basligi donusmedi (statik=%d dinamik=%d)" %
                      (n_title, n_dynamic_title))
    if n_sosyal not in (3, 4):
        hatalar.append("paylasim gorseli adresi %d kez bulundu (beklenen 3 veya 4)" % n_sosyal)
    if n_header != 1:
        hatalar.append("header marka satiri %d kez bulundu (beklenen 1)" % n_header)
    if n_meta != len(meta_adlari):
        hatalar.append("TEST uygulama adi meta alanlari eksik (%d/%d)" %
                       (n_meta, len(meta_adlari)))
    if n_inline_icon != 1:
        hatalar.append("production inline favicon %d kez bulundu (beklenen 1)" %
                       n_inline_icon)
    if manifest.get("id") != "/rosesun-weather-test" or manifest.get("start_url", "").startswith("http"):
        hatalar.append("TEST PWA kimligi/baslangic adresi guvenli degil")
    if hatalar:
        for h in hatalar:
            print("HATA: " + h, file=sys.stderr)
        return 1

    yaz(idx_yol, idx)
    yaz(sw_yol, sw)
    yaz(manifest_yol, json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print("TEST paketi damgalandi -> %s  (meta + RoseSun TEST kimligi + mor zeminli ikon + %d cache-busting + CACHE_NAME + reload guard)"
          % (sha, n_cache))
    return 0


if __name__ == "__main__":
    sys.exit(main())
