#!/usr/bin/env python3
"""Learn the size (調整 > スケール) of the telops from finished Final Cut projects.

    python3 learn_size.py  A.fcpxmld  B.fcpxmld  C.fcpxmld

Lines of 8 characters or more run from edge to edge of the safe zone at the template's own size (1.0).
For shorter lines the scale the editor chose is collected per longest-line length (2..7); the median of the
sizes that were changed is written to presets/size_rule.json and used for new telops.  Run again with more projects."""
import json, statistics, sys
from pathlib import Path
import xml.etree.ElementTree as ET

OUT = Path(__file__).resolve().parent / "presets" / "size_rule.json"
KEY = "9999/10003/10043/1/100/105"


def samples(path):
    p = Path(path)
    p = p / "Info.fcpxml" if p.is_dir() else p
    root = ET.parse(p).getroot()
    eff = {e.get("id"): e.get("name", "") for e in root.iter("effect")}
    for t in root.iter("title"):
        if "注釈" in eff.get(t.get("ref"), ""):
            continue
        txt = "".join((x.text or "") for x in t.iter("text-style") if x.get("ref"))
        if not txt.strip() or txt.strip() == "www" or txt.startswith("※"):
            continue
        sc = next((q.get("value") for q in t.findall("param") if q.get("key") == KEY), None)
        yield max(len(x) for x in txt.split("\n")), float(sc.split()[0]) if sc else 1.0


def main(argv):
    by = {}
    for a in argv:
        for n, s in samples(a):
            by.setdefault(min(n, 8), []).append(s)
    rule = {}
    for n in range(2, 8):
        ch = [s for s in by.get(n, []) if abs(s - 1) > 0.004]
        if len(ch) >= 2:
            rule[str(n)] = round(min(statistics.median(ch), 1.8), 2)
    OUT.write_text(json.dumps(rule, ensure_ascii=False, indent=1), encoding="utf-8")
    print(rule)


def auto(root="/Volumes/編集用/外出CH", n=3):
    """Once a day: read the newest finished Final Cut projects (.fcpxmld) of the folder and refresh the rule."""
    import time
    if OUT.exists() and time.time() - OUT.stat().st_mtime < 86400:
        return
    ps = sorted(Path(root).glob("*.fcpxmld"), key=lambda x: x.stat().st_mtime, reverse=True)[:n]
    if ps:
        main([str(p) for p in ps])


if __name__ == "__main__":
    main(sys.argv[1:])
