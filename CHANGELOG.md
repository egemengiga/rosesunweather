# Changelog

All notable changes to **RoseSun Weather** are documented in this file.

## v10.9.78 — Quick Actions in the Collapsed Header

- The collapsed header keeps Share and Read Aloud next to the expand button when both fit. Wider layouts also show Refresh.
- The Share button uses an inline SVG so filters that hide the Bootstrap share icon leave the button visible.

## v10.9.77 — Local Precipitation in Daily Summaries

- Daily summaries in all four languages now distinguish the forecast at your location from possible precipitation nearby. Forecasts, risk scores and alerts are unchanged.

## v10.9.76 — Air Quality Data Fallback

- When the air quality index and all reported pollutant concentrations are zero, RoseSun checks the CAMS global model for the same hour. If the backup cannot confirm a usable value, current, hourly and daily views show no data. UV and pollen forecasts retain their original source.

## v10.9.75 — Theme-Aware Footer Controls

- Grouped card order reset, help, feedback and GitHub in a responsive panel that follows the selected theme. The reset button now shows the three-second hold time in all four languages.

## v10.9.74 — Optional GPS area labels

- Deployments can use an operator-supplied area label file from outside the repository. The tracked release directory contains no configured areas. GPS coordinates continue to determine the weather query.

## v10.9.73 — Header attribution

- Removed the byline from the shared application header. The version badge and the New Year theme’s 2027 suffix remain visible.

## v10.9.72 — Open Source Community Update

First application update after RoseSun Weather became a public, Apache 2.0 licensed open-source project. Meteorological engines, decision algorithms, model weights and data-source behaviour are unchanged.

- **Social media links removed:** the RoseSun Weather Facebook and Instagram accounts have been closed. The footer links, the full-screen "Follow us" panel, the About page links and the JSON-LD `sameAs` entries were removed together with their CSS, JavaScript and translations (TR, EN, DE, RU). In-app browser detection for the install prompt is unaffected.
- **New footer:** two side-by-side buttons — **Send feedback** (opens GitHub Issues; a GitHub account is required, which the footer states) and **GitHub** (project repository) — followed by a small, clickable **Apache License 2.0** attribution. The previous e-mail feedback link was removed because a working mailbox could not be verified. The project tagline is unchanged.
- **About page:** contact now points to GitHub Issues and the source code licence is stated.
- **Community files:** `CONTRIBUTING.md`, `SECURITY.md`, issue templates (bug report, feature request) and a pull request template. External contributions are merged only after maintainer review; there is no automatic merge or automatic production deployment.
- **Deployment safety:** `deploy_all.sh` again protects separately deployed paths on the receiver (`/gelecek/` on TEST, `/game/` on production, plus control directories); the open-source packaging had dropped these rsync filters.
- **README:** open-source showcase header with the original logo, local SVG badges (licence, version, PWA, no ads, no tracking), language list and project links.

## v10.9.71 — Initial Open-Source Baseline

- **Core 3 Ensemble Engine:** Weighted meteorological blend of ECMWF, ICON, and GFS via Open-Meteo with adaptive Best Match confidence checks.
- **Live Observation Calibration Modules:**
  - `reality-cloud.js`: EUMETSAT Meteosat (FES / IODC) live cloud-mask calibration and day/night sky arbitration.
  - `reality-precip.js`: EUMETSAT H-SAF (`H40B` / `H63`) satellite precipitation and regional radar fusion (DWD, ECCC GeoMet, MRMS, JMA).
  - `rainviewer.js`: RainViewer radar tile overlay priority, Universal Blue RGBA→dBZ decoding, and continuity guard.
  - `reality-lightning.js`: Optical lightning observation layer (MTG LI / GOES GLM / METAR fallback).
  - `reality-fog.js`: Visibility and fog reality layer.
  - `suncalc.js`: Astronomical sunrise, sunset, twilight, and lunar calculations (MIT; see `THIRD_PARTY_NOTICES.txt`).
- **Practical Decision Cards:** Precipitation/umbrella advice, 5-period chronological clothing guidance, window-cleaning and car-wash advisories, 24-hour and 15-day charts, UV/glare protection, air quality and pollen.
- **Multilingual UI & Voice (`TR`, `EN`, `DE`, `RU`):** Full 4-language localization (`i18n-ru.js`), Web Speech API narration, and optional SHA-256-verified Piper TTS worker (`piper-tts-worker.js`).
- **Themes & Responsive PWA:** Dark, Light, Chocolate, New Year 2027 (responsive desktop/tablet/mobile), and Automatic seasonal themes; full Service Worker (`service-worker.js`) and Web App Manifest (`manifest.webmanifest`).
- **Historical Weather Companion (`gecmis/`):** Standalone historical weather archive explorer with unit and security test suites.
- **Portable Deployment & Packaging:** Parameterized whitelisted deployment templates (`deploy_all.sh`, `deploy_safe.sh`, `gecmis/deploy-gecmis.sh`) and synchronized publish tree (`v10-5-14-source/`).
