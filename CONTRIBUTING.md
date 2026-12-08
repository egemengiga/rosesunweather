# Contributing to RoseSun Weather

Thank you for your interest in RoseSun Weather — a free, ad-free, tracking-free,
non-profit, experimental, open-source weather application.

English is the primary language for issues, pull requests, commit messages and
release notes on GitHub. The application itself keeps its four interface
languages (Turkish, English, German and Russian).

## Ways to contribute

- **Report a bug:** open a [bug report](https://github.com/egemengiga/rosesunweather/issues/new/choose).
  Include the app version (shown under the title), your device and browser, the
  interface language, the location you looked at (a city name is enough) and
  what you expected to see.
- **Suggest a feature:** open a feature request and describe the problem it
  solves.
- **Improve translations:** point out wrong or missing Turkish, English, German
  or Russian text, with the screen where it appears.
- **Send a pull request:** for anything larger than a small fix, please open an
  issue first so the change can be discussed before you spend time on it.

A GitHub account is required to open issues and pull requests.

## Review and merge policy

- Every pull request is reviewed by the maintainer. Nothing is merged without
  the maintainer's approval, and there is no automatic merge.
- Merging a pull request does not deploy anything. Releases to the live site
  are made manually by the maintainer.
- The maintainer may decline changes that do not fit the project's goals
  (practical, honest, privacy-respecting weather information).

## Development setup

The app is a static Progressive Web App. Serve the repository root with any
static HTTP server:

```bash
python3 -m http.server 8080
```

Install the local Git hooks once after cloning (version consistency, i18n leak
guard and embedded asset checks):

```bash
./scripts/hook-kur.sh
```

Please do not bypass the hooks with `--no-verify`. If a hook blocks your commit,
fix the reported problem or explain it in the pull request.

## Tests

Run the offline contract suite and the Historical Weather unit tests before
opening a pull request (Node.js required):

```bash
bash tests/run-kontrat-takimi.sh
node --test gecmis/tests/gecmis-birim.test.mjs
```

The contract suite lists known long-standing failures as `BORC` (debt) and
browser- or network-dependent tests as out of scope; a new failure that your
change introduces must be fixed. If you fix a bug, please add a test that
fails without your fix.

## Project rules

- **Meteorology:** changes to forecast blending, decision thresholds, model
  weights or observation handling need evidence (before/after comparison on
  real cases). Missing data must never be invented, and a model value must
  never be presented as an observation.
- **Languages:** user-facing text is written in Turkish in `index.html`. English
  and German translations live in the `UI_EXACT` / `UI_PHRASES` dictionaries in
  `index.html`; Russian translations live in `i18n-ru.js`. A new string needs
  all four languages.
- **Styles and icons:** Tailwind CSS and the Bootstrap Icons subset are
  embedded at build time. If you add a new Tailwind class or `bi-*` icon, run
  `node scripts/tailwind-statik-derle.cjs` or
  `node scripts/ikon-altkume-derle.cjs`.
- **Versioning:** releases and version numbers are handled by the maintainer.
  You do not need to change version numbers in a pull request.
- **Privacy:** do not add analytics, trackers, advertising, third-party
  cookies or personal data. Test fixtures must not contain personal locations;
  use public city-level coordinates.
- **Third-party code:** include its licence and add an entry to
  `THIRD_PARTY_NOTICES.txt`. Only licences compatible with the Apache License
  2.0 are accepted.

## Release checklist

When preparing a version bump, update the README's green Version badge and
**Current Release** line in the same commit as the app version and changelog.
Give the badge a versioned filename (`.github/badges/version-X.Y.Z.svg`) so old
cached images cannot be reused. Update the number drawn inside the SVG, its
title and accessible label, and the README image's alt text. Link both the badge
and the Current Release line to the exact GitHub version tag. The local
pre-commit hook reads the staged files and rejects mismatches.

For each live release, publish the GitHub Release for that tag, with a matching
title and English release notes. After pushing, check the repository's rendered
README and Releases page for the same version. Verify the badge shown by the
README as well as the SVG in the source tree.

## Licence of contributions

RoseSun Weather is licensed under the [Apache License 2.0](LICENSE). Unless you
explicitly state otherwise, any contribution you submit is licensed under the
same terms (Section 5 of the licence).

The RoseSun Weather name, logo and mascot are not covered by the software
licence; see [TRADEMARK.md](TRADEMARK.md).

## Security issues

Please do not report security vulnerabilities in public issues. See
[SECURITY.md](SECURITY.md).
