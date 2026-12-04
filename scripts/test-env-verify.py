#!/usr/bin/env python3
"""Verify a published TEST package against its exact local source (parameterized)."""

import hashlib
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("GH_TEST_URL", "https://test.rosesunweather.com/").rstrip("/") + "/"
PROD_URL = os.environ.get("GH_SITE_URL", "https://rosesunweather.com/").rstrip("/") + "/"
EXPECTED_TARGET = os.environ.get("GH_TEST_WEBROOT", "/var/www/rosesunweather-test")
ICON_NAMES = (
    "favicon.ico", "favicon-16x16.png", "favicon-32x32.png",
    "apple-touch-icon.png", "icon-192.png", "icon-512.png",
    "icon-maskable-192.png", "icon-maskable-512.png",
)
CRITICAL = ("index.html", "service-worker.js", "manifest.webmanifest")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "RoseSun-TEST-verify/1.0"})
    with urllib.request.urlopen(req, timeout=20) as response:
        return response.status, response.headers, response.read()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def main():
    if len(sys.argv) != 4:
        raise RuntimeError("usage: test-env-verify.py PUBLISH_DIR TEST_DIR BUILD_SHA")
    source = pathlib.Path(sys.argv[1]).resolve(strict=True)
    target = pathlib.Path(sys.argv[2]).resolve(strict=True)
    build = sys.argv[3]
    root = pathlib.Path(__file__).resolve().parent.parent
    idx_text = (root / "index.html").read_text(encoding="utf-8")
    source_meta = re.search(r'<meta\s+name="gh-version"\s+content="(v\d+\.\d+\.\d+)"', idx_text)
    source_title = re.search(r"<title>RoseSun Weather - (v\d+\.\d+\.\d+)</title>", idx_text)
    version_match = source_meta or source_title
    require(version_match is not None, "source version/title missing")
    expected_version = version_match.group(1)
    require(re.fullmatch(r"[0-9a-f]{7,40}(?:-kirli)?", build), "invalid build SHA")
    require(str(target) == EXPECTED_TARGET, "wrong TEST target")

    remote = {}
    for name in CRITICAL + ICON_NAMES:
        local = (source / name).read_bytes()
        deployed = (target / name).read_bytes()
        require(digest(local) == digest(deployed), f"local TEST SHA mismatch: {name}")
        status, headers, body = get(BASE + ("" if name == "index.html" else name))
        require(status == 200, f"HTTP {status}: {name}")
        require(digest(local) == digest(body), f"remote TEST SHA mismatch: {name}")
        require("noindex" in headers.get("X-Robots-Tag", "").lower(),
                f"X-Robots-Tag noindex missing: {name}")
        remote[name] = (headers, body)
        print(f"TEST {name}: HTTP 200 SHA256 {digest(body)}")

    for name in ICON_NAMES:
        source_icon = (source / name).read_bytes()
        require(source_icon == (root / "assets" / "test-pwa" / name).read_bytes(),
                f"not the RoseSun TEST icon: {name}")
        require(source_icon != (root / name).read_bytes(),
                f"TEST icon equals production icon: {name}")

    html = remote["index.html"][1].decode("utf-8")
    require(f"<title>RoseSun Weather TEST - {expected_version}</title>" in html,
            "TEST title/version mismatch")
    # v10.8.94: TEST rozeti header'a eklenmez (CANLI ile ayni dikey hiza); kimlik
    # calisma aninda baslik rengi + surum satiri ekidir.
    require('vertical-align:middle">TEST</span>' not in html,
            "TEST header badge must be absent (v10.8.94 alignment)")
    require(f'<meta name="gh-build" content="{build}">' in html, "build SHA mismatch")
    require(f'src="rosesun-logo-header-transparent.svg?v={expected_version[1:]}-{build}"' in html, "header logo missing")
    require('href="favicon.ico?build=' + build + '"' in html, "TEST favicon reference missing")
    require('href="manifest.webmanifest?build=' + build + '"' in html,
            "TEST manifest reference missing")
    require('content="RoseSun Weather TEST"' in html, "TEST app metadata missing")
    require(BASE + 'icon-maskable-512.png?build=' + build in html,
            "TEST social icon URL missing")

    manifest = json.loads(remote["manifest.webmanifest"][1])
    require(manifest.get("name") == "RoseSun Weather TEST", "manifest name mismatch")
    require(manifest.get("short_name") == "RoseSun TEST", "manifest short_name mismatch")
    require(manifest.get("id") == "/rosesun-weather-test", "manifest id mismatch")
    require(manifest.get("start_url") == f"./index.html?app=test&build={build}",
            "manifest start_url mismatch")
    icons = manifest.get("icons", [])
    require({(i.get("sizes"), i.get("purpose")) for i in icons} ==
            {("192x192", "any"), ("512x512", "any"),
             ("192x192", "maskable"), ("512x512", "maskable")},
            "manifest icon sizes/purposes mismatch")
    require(all(i.get("type") == "image/png" and i.get("src", "").endswith("?build=" + build)
                for i in icons), "manifest icon type/build mismatch")

    sw = remote["service-worker.js"][1].decode("utf-8")
    require(f'const CACHE_NAME = "gercek-hava-{expected_version.replace(".", "-")}-{build}";' in sw,
            "TEST service worker cache mismatch")
    require(all('"./' + name + '"' in sw for name in ICON_NAMES),
            "service worker icon precache incomplete")

    for name in ("index.html", "service-worker.js"):
        cache = remote[name][0].get("Cache-Control", "").lower()
        require(all(x in cache for x in ("no-cache", "no-store", "must-revalidate")),
                f"cache header mismatch: {name}")
        require(remote[name][0].get("Pragma", "").lower() == "no-cache",
                f"Pragma missing: {name}")
        require(remote[name][0].get("Expires", "") == "0", f"Expires missing: {name}")
    cache = remote["manifest.webmanifest"][0].get("Cache-Control", "").lower()
    require("no-cache" in cache and "must-revalidate" in cache, "manifest cache mismatch")
    require("application/manifest+json" in
            remote["manifest.webmanifest"][0].get("Content-Type", "").lower(),
            "manifest MIME mismatch")

    # v10.8.94: Rusca paylasim sayfasi + onizleme gorseli. WhatsApp/Telegram og:
    # etiketlerini JS calistirmadan okur; TEST paketinde mutlak adresler TEST alanidir.
    for name in ("ru/index.html", "ru/paylasim.jpg"):
        require(digest((source / name).read_bytes()) == digest((target / name).read_bytes()),
                f"local TEST SHA mismatch: {name}")
    status, headers, ru_html = get(BASE + "ru/")
    require(status == 200 and "text/html" in headers.get("Content-Type", "").lower(),
            "TEST /ru/ HTTP/MIME mismatch")
    ru_text = ru_html.decode("utf-8")
    require(f'<meta property="og:image" content="{BASE}ru/paylasim.jpg">' in ru_text,
            "TEST /ru/ og:image is not on the TEST origin")
    require(PROD_URL not in ru_text, "TEST /ru/ still references production")
    require('location.replace("/?lang=ru")' in ru_text, "TEST /ru/ redirect missing")
    status, headers, jpg = get(BASE + "ru/paylasim.jpg")
    require(status == 200 and headers.get("Content-Type", "").lower().startswith("image/jpeg")
            and jpg[:3] == b"\xff\xd8\xff", "TEST /ru/paylasim.jpg mismatch")

    # v10.9.00: header logosu saydam SVG; ayni bayt ve image/svg+xml ile sunulmali.
    logo = "rosesun-logo-header-transparent.svg"
    require(digest((source / logo).read_bytes()) == digest((target / logo).read_bytes()),
            f"local TEST SHA mismatch: {logo}")
    status, headers, svg = get(BASE + logo)
    require(status == 200 and headers.get("Content-Type", "").lower().startswith("image/svg+xml")
            and digest(svg) == digest((source / logo).read_bytes()), f"TEST {logo} HTTP/MIME/SHA mismatch")

    status, headers, robots = get(BASE + "robots.txt")
    require(status == 200 and b"Disallow: /" in robots, "TEST robots.txt mismatch")
    require("noindex" in headers.get("X-Robots-Tag", "").lower(),
            "robots X-Robots-Tag missing")
    opener = urllib.request.build_opener(NoRedirect)
    try:
        opener.open("http://test.rosesunweather.com/", timeout=20)
        raise RuntimeError("HTTP did not redirect")
    except urllib.error.HTTPError as error:
        require(error.code == 301 and error.headers.get("Location") == BASE,
                "HTTP to HTTPS 301 mismatch")
    print("HOSTING TEST VERIFY: PASS")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, urllib.error.URLError) as error:
        print("HOSTING TEST VERIFY: FAIL: " + str(error), file=sys.stderr)
        sys.exit(1)
