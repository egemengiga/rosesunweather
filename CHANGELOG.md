# Changelog

All notable changes to **RoseSun Weather** are documented in this file.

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
