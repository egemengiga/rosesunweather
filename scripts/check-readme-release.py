"""Check the staged GitHub release references against the staged app version."""

import re
from subprocess import check_output, CalledProcessError
import xml.etree.ElementTree as ET


def staged(path):
    try:
        return check_output(["git", "show", f":{path}"], text=True, encoding="utf-8")
    except CalledProcessError:
        raise SystemExit(f"Stage the required release file: {path}") from None


version_match = re.search(
    r'<meta name="gh-version" content="(v\d+\.\d+\.\d+)">', staged("index.html")
)
if not version_match:
    raise SystemExit("Cannot read the staged application version from index.html.")

version = version_match[1]
number = version.removeprefix("v")
badge = f".github/badges/version-{number}.svg"
release = f"https://github.com/egemengiga/rosesunweather/releases/tag/{version}"
readme = staged("README.md")

badge_link = f'<a href="{release}"><img src="{badge}" alt="Version: {number}"></a>'
if badge_link not in readme:
    raise SystemExit(f"Update the README Version badge, alt text and Release link to {version}.")

current = re.findall(r"^\*\*Current Release:\*\* (.+)$", readme, re.MULTILINE)
release_line = rf"\[`{re.escape(version)}` — [^\]\n]+\]\({re.escape(release)}\)"
if len(current) != 1 or not re.fullmatch(release_line, current[0]):
    raise SystemExit(f"Update the README Current Release title and link to {version}.")

try:
    svg = ET.fromstring(staged(badge))
except ET.ParseError as error:
    raise SystemExit(f"Invalid SVG {badge}: {error}") from None

ns = "{http://www.w3.org/2000/svg}"
label = f"Version: {number}"
visible_text = [element.text for element in svg.findall(f".//{ns}text")]
if svg.get("aria-label") != label or svg.findtext(f"{ns}title") != label or visible_text != ["Version", number]:
    raise SystemExit(f"Update the visible text, title and accessible label in {badge} to {number}.")

print(f"README release references and SVG match {version}.")
