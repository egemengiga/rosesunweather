"""Insert operator-defined labels into a generated deployment package."""
import json
from pathlib import Path
import sys


def valid_point(point):
    return (
        isinstance(point, list)
        and len(point) == 2
        and all(type(value) in (float, int) for value in point)
        and -90 <= point[0] <= 90
        and -180 <= point[1] <= 180
    )


config, target = map(Path, sys.argv[1:])
entries = json.loads(config.read_text(encoding="utf-8"))
if not isinstance(entries, list):
    raise SystemExit("GPS area configuration must be a list.")
for entry in entries:
    if (
        not isinstance(entry, dict)
        or set(entry) != {"label", "areas"}
        or not isinstance(entry["label"], str)
        or not entry["label"].strip()
        or not isinstance(entry["areas"], list)
        or not entry["areas"]
        or not all(
            isinstance(area, list) and len(area) >= 3 and all(map(valid_point, area))
            for area in entry["areas"]
        )
    ):
        raise SystemExit("Invalid GPS area label or polygon.")

html = target.read_text(encoding="utf-8")
marker = "const GPS_FACILITY_AREAS = [];"
if html.count(marker) != 1:
    raise SystemExit("Expected one empty GPS area list in the package.")
data = json.dumps(entries, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
data = data.replace("<", r"\u003c")
target.write_text(html.replace(marker, f"const GPS_FACILITY_AREAS = {data};"), encoding="utf-8")
