# Security Policy

## Supported versions

Only the latest release of RoseSun Weather (the version running on
https://rosesunweather.com/ and the `master` branch of this repository) receives
security fixes.

## Reporting a vulnerability

Please **do not** describe security vulnerabilities in public issues, pull
requests or discussions.

1. Use GitHub's private vulnerability reporting: open the **Security** tab of
   this repository and choose **Report a vulnerability**. The report is visible
   only to the maintainer.
2. If that option is not available, open a public issue titled
   **"Security contact request"** that contains **no technical details**. The
   maintainer will reply with a private way to share the report.

Please include, privately: the affected page or file, steps to reproduce, the
impact you expect, and the browser and device you used.

## What to expect

- This is a non-profit project maintained in spare time; there is no bug bounty.
- You will receive an acknowledgement as soon as the maintainer sees the
  report. Confirmed issues are fixed in a new release, and you will be credited
  in the release notes if you wish.
- Please give the maintainer reasonable time to release a fix before any public
  disclosure.

## Scope

In scope: the RoseSun Weather web application in this repository (including
the service worker, the optional voice worker and the Historical Weather
companion under `gecmis/`).

Out of scope: third-party services the app reads data from (for example
Open-Meteo, EUMETSAT, RainViewer or national weather services) and the hosting
infrastructure. Please report problems in those services to their owners.
