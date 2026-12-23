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


USER = Path(__file__).resolve().parent / "presets" / "size_user.json"


def _titles(path):
    p = Path(path)
    p = p / "Info.fcpxml" if p.is_dir() else p
    root = ET.parse(p).getroot()
    eff = {e.get("id"): e.get("name", "") for e in root.iter("effect")}
    out = {}
    for t in root.iter("title"):
        if "注釈" in eff.get(t.get("ref"), ""):
            continue
        txt = "".join((x.text or "") for x in t.iter("text-style") if x.get("ref")).strip()
        if not txt or txt == "www" or txt.startswith("※"):
            continue
        sc = next((q.get("value") for q in t.iter("param") if (q.get("key") or "").endswith("1/100/105")), None)
        out.setdefault(txt, []).append(float(sc.split()[0]) if sc else 1.0)
    return out


def changed_by_hand(final, made):
    """Sizes the editor changed in Final Cut: the same telop text, a size other than the one the app wrote.  These alone
    are the editor's choice (a size left as the app made it says nothing)."""
    a, b = _titles(made), _titles(final)
    for txt, ss in b.items():
        if txt not in a:
            continue
        for k, s in enumerate(ss):
            o = a[txt][min(k, len(a[txt]) - 1)]
            if abs(s - o) > 0.004:
                yield max(len(x) for x in txt.split("\n")), s


def remember(final, made):
    """Keep the sizes changed by hand (they add up over the videos) and rebuild presets/size_rule.json from them."""
    try:
        mem = json.loads(USER.read_text(encoding="utf-8"))
    except Exception:   # noqa: BLE001
        mem = {}
    key = Path(final).name
    mem[key] = [[n, s] for n, s in changed_by_hand(final, made)]
    USER.write_text(json.dumps(mem, ensure_ascii=False, indent=1), encoding="utf-8")
    build_rule(mem)
    return mem[key]


def build_rule(mem=None):
    """The size of a telop by its longest line: the editor's own sizes where there are some, otherwise about one letter
    wider than the line ((n+1)/n, what the editor's changes come to: 2 letters 1.5, 3 1.33, 5 1.2, 6 1.17)."""
    if mem is None:
        try:
            mem = json.loads(USER.read_text(encoding="utf-8"))
        except Exception:   # noqa: BLE001
            mem = {}
    by = {}
    for v in mem.values():
        for n, s in v:
            by.setdefault(min(int(n), 8), []).append(float(s))
    rule = {}
    for n in range(2, 8):
        ch = by.get(n, [])
        rule[str(n)] = round(min(statistics.median(ch), 1.8), 2) if len(ch) >= 2 else round(min((n + 1) / n, 1.6), 2)
    OUT.write_text(json.dumps(rule, ensure_ascii=False, indent=1), encoding="utf-8")
    return rule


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


def auto(root="/Volumes/編集用/外出CH", n=5):
    """Once a day: the newest finished Final Cut projects (.fcpxmld) of the folder, each against the file the app wrote
    for it (<folder>/<name>*.fcpxml): only the sizes changed by hand are learnt (the app's own sizes are not)."""
    import time
    if OUT.exists() and time.time() - OUT.stat().st_mtime < 86400 and USER.exists():
        return
    try:
        mem = json.loads(USER.read_text(encoding="utf-8"))
    except Exception:   # noqa: BLE001
        mem = {}
    for f in sorted(Path(root).glob("*.fcpxmld"), key=lambda x: x.stat().st_mtime, reverse=True)[:n]:
        stem = f.stem.split(" ")[0]
        made = sorted(Path(root).glob("*/%s*.fcpxml" % stem), key=lambda x: x.stat().st_mtime, reverse=True)
        if made:
            try:
                mem[f.name] = [[k, s] for k, s in changed_by_hand(f, made[0])]
            except Exception:   # noqa: BLE001
                pass
    try:
        USER.write_text(json.dumps(mem, ensure_ascii=False, indent=1), encoding="utf-8")
    except Exception:   # noqa: BLE001
        pass
    build_rule(mem)


if __name__ == "__main__":
    main(sys.argv[1:])
