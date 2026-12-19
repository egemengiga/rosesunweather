<div align="center">

<img src="assets/branding/v2/png/icon-512.png" alt="RoseSun Weather logo" width="128" height="128">

<h1>RoseSun Weather</h1>

<p><strong>Free, ad-free, tracking-free, non-profit, experimental, open-source weather application.</strong></p>

<p>
  <a href="LICENSE"><img src=".github/badges/license.svg" alt="License: Apache 2.0"></a>
  <a href="https://github.com/egemengiga/rosesunweather/releases/tag/v10.9.77"><img src=".github/badges/version-10.9.77.svg" alt="Version: 10.9.77"></a>
  <img src=".github/badges/platform.svg" alt="Platform: PWA">
  <img src=".github/badges/ads.svg" alt="Ads: None">
  <img src=".github/badges/tracking.svg" alt="Tracking: None">
</p>

<p>English · Türkçe · Deutsch · Русский</p>

<p>
  <a href="https://rosesunweather.com/"><strong>Live Website</strong></a> ·
  <a href="https://github.com/egemengiga/rosesunweather/issues"><strong>Report an Issue</strong></a> ·
  <a href="CONTRIBUTING.md"><strong>Contribute</strong></a>
</p>

</div>

---

## About RoseSun Weather

A multi-model Progressive Web App (PWA) for practical daily weather decisions, live radar & satellite calibration, voice summaries, and historical weather exploration.

**Current Release:** [`v10.9.77` — Local Precipitation in Daily Summaries](https://github.com/egemengiga/rosesunweather/releases/tag/v10.9.77)

---

## Core Architecture

- **Core 3 Ensemble (`index.html`):** Weighted combination of **ECMWF**, **ICON**, and **GFS** via Open-Meteo, supplemented by adaptive Best Match confidence checks.
- **Reality-First Observation Modules:**
  - `reality-cloud.js` — EUMETSAT Meteosat (FES / IODC) live cloud-mask calibration and solar/night sky arbitration.
  - `reality-precip.js` — EUMETSAT H-SAF (`H40B` / `H63`) satellite precipitation and regional radar fusion (DWD, ECCC GeoMet, MRMS, JMA).
  - `rainviewer.js` — RainViewer radar tile priority, Universal Blue RGBA→dBZ decoding, and continuity guard.
  - `reality-lightning.js` — Optical lightning observation layer (MTG LI / GOES GLM / METAR fallback).
  - `reality-fog.js` — Visibility, dew-point depression, and fog reality layer.
  - `suncalc.js` — Astronomical sunrise/sunset, twilight, and lunar phase calculations (BSD-2-Clause; see `THIRD_PARTY_NOTICES.txt`).
- **Practical Decision Cards:** Umbrella / precipitation decision, clothing guidance across 5 chronological periods, window-cleaning & car-wash advisories, hourly 24-hour & 15-day forecast charts, UV & glare protection, air quality & pollen.
- **Multilingual Support (`TR`, `EN`, `DE`, `RU`):** Complete interface and voice-reading localization (`i18n-ru.js` for Russian).
- **Voice Summaries & Optional Offline-Cached TTS:** Web Speech API plus optional SHA-256-verified Piper TTS worker (`piper-tts-worker.js`).
- **Themes & PWA:** Dark, Light, Chocolate, New Year 2027, and Automatic seasonal themes; full offline-capable Service Worker (`service-worker.js`) and Web App Manifest (`manifest.webmanifest`).
- **Historical Weather Companion (`gecmis/`):** Standalone archive explorer for historical daily & hourly weather records.

---

## Repository Layout

- `index.html`, `*.js`, `manifest.webmanifest`, `service-worker.js` — Canonical root web application tree.
- `v10-5-14-source/` — Synchronized static publish tree mirroring the whitelisted production files from the root.
- `gecmis/` — Historical weather companion application, unit/E2E tests, and parameterized deployment templates.
- `en/`, `de/`, `ru/`, `hakkimizda/`, `veri-kaynaklari/`, `hava-modelleri/`, `15-gunluk-hava-durumu/`, `gecmis-hava-durumu/`, `reklamsiz-hava-durumu/`, `semsiye-almali-miyim/`, `sesli-hava-durumu/`, `uygulama-yukle/` — Static multilingual landing and informational pages.
- `DOCS/` & `docs/` — Technical architecture notes and SEO documentation.
- `scripts/` — Build, icon subsetting, static Tailwind CSS compilation, release gates, and Git hooks (`scripts/hook-kur.sh`).
- `tests/` — Deterministic unit, contract, i18n, theme, meteorological, and DOM regression tests.

---

## Local Development & Verification

Serve the root directory with any static HTTP server:

```bash
python3 -m http.server 8080
```

Run core contract and regression tests (requires Node.js):

```bash
# Install local git hooks (version consistency, i18n leak guard, seasonal theme contract)
./scripts/hook-kur.sh

# Run deterministic contract suite
bash tests/run-kontrat-takimi.sh

# Run historical weather unit tests
node --test gecmis/tests/gecmis-birim.test.mjs
```

---

## Portable Parameterized Deployment

`deploy_all.sh` builds a strictly whitelisted static bundle and supports dry-run verification without touching any server:

```bash
# Build and verify whitelist package locally (no remote write)
GH_DEPLOY_TARGET=test GH_DEPLOY_DRY_RUN=1 ./deploy_all.sh
```

Environment variables for self-hosted deployments (no hardcoded credentials or server-specific paths are stored in this repository):

| Variable | Purpose |
|---|---|
| `GH_DEPLOY_TARGET` | `test` or `prod` (fail-closed) |
| `GH_PROD_APPROVED` | Must be `1` for `prod` runs |
| `GH_PROD_WEBROOT` | Target directory for production static files (e.g. `/var/www/rosesunweather`) |
| `GH_TEST_WEBROOT` | Target directory for isolated test origin (e.g. `/var/www/rosesunweather-test`) |
| `GH_SITE_URL` | Canonical production base URL (e.g. `https://rosesunweather.com`) |
| `GH_TEST_URL` | Isolated test origin base URL (e.g. `https://test.rosesunweather.com`) |
| `GH_SKIP_GIT_PUSH` | Set to `1` to skip `git push` |

For the historical companion app (`gecmis/`), configure `GH_GECMIS_WEBROOT`, `GH_GECMIS_DOMAIN`, `GH_SERVER_IP`, and `GH_DEPLOY_USER` before running `gecmis/kurulum/gecmis-root-setup.sh` or `gecmis/deploy-gecmis.sh`.

---

## Privacy & Third-Party Notices

- No advertising networks, analytics trackers, or user accounts.
- Third-party libraries, data sources, icons, and voice model attributions and licenses are documented in [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt).

---

## License

- The source code is licensed under the [Apache License, Version 2.0](LICENSE). Commercial use, modification and redistribution are permitted under its terms; keep the [`NOTICE`](NOTICE) file with redistributions.
- Third-party components keep their own licenses; see [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt).
- The software license does not automatically grant rights to the RoseSun Weather name, logo or mascot. See [`TRADEMARK.md`](TRADEMARK.md).

---

## Community

- **Bug reports and feature ideas:** [GitHub Issues](https://github.com/egemengiga/rosesunweather/issues) (a GitHub account is required).
- **Contributing:** see [`CONTRIBUTING.md`](CONTRIBUTING.md). Pull requests are reviewed and merged only by the maintainer.
- **Security:** please do not post vulnerability details in public issues; see [`SECURITY.md`](SECURITY.md).
