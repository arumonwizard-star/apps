#!/usr/bin/env python3
"""The telop looks other than チ / ホ (ツッコミ looks and the like), learned from the finished Final Cut projects:
for every template the editor used, its settings, letters (font, colour), effects (地震 ...) and the size he gives it,
exactly as he left them in his newest project that uses it.  Written to presets/looks_learned.json and used when a
telop is given that look in the app.  Read again once a day from the projects in the 外出CH folder."""
import json
import re
import statistics
import sys
import time
from pathlib import Path
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
OUT = HERE / "presets" / "looks_learned.json"
ROOT = "/Volumes/編集用/外出CH"
SKIP = re.compile(r"^(チーやん|ホーやん|【CH】チ|【CH】ホ|【CH】注釈|カスタム|調整レイヤー|チーやん笑い|【CH】チ笑)")
SIZE_TAIL = "/1/100/105"


def stem_of(uid):
    return Path(uid.replace("\\", "/")).stem


def strip_copy(name):
    return re.sub(r" コピー( \d+)?$", "", name)


def text_prefix(moti_path):
    """'9999/<group>/<layer>/<text>': the start of the keys of the template's text settings (scale, layout ...)."""
    try:
        root = ET.parse(str(moti_path)).getroot()
    except Exception:   # noqa: BLE001
        return None
    par = {c: p for p in root.iter() for c in p}
    for e in root.iter("scenenode"):
        if e.get("factoryID") == "16":
            ids = [e.get("id")]
            x = par.get(e)
            while x is not None:
                if x.tag in ("group", "layer") and x.get("id"):
                    ids.append(x.get("id"))
                x = par.get(x)
            return "9999/" + "/".join(reversed(ids))
    return None


def from_project(path, found):
    p = Path(path)
    p = p / "Info.fcpxml" if p.is_dir() else p
    try:
        root = ET.parse(str(p)).getroot()
    except Exception:   # noqa: BLE001
        return
    eff = {e.get("id"): e for e in root.iter("effect")}
    for t in root.iter("title"):
        e = eff.get(t.get("ref"))
        if e is None:
            continue
        name = strip_copy(e.get("name", ""))
        uid = e.get("uid", "")
        if SKIP.match(name) or "Titles.localized" not in uid or "/プラグイン/" in uid:
            continue
        stem = stem_of(uid)
        d = found.setdefault(stem, {"samples": [], "entry": None})
        prm = [dict(q.attrib) for q in t.findall("param") if q.get("key")]
        sz = next((q for q in prm if q["key"].endswith(SIZE_TAIL) and "/10043/" in q["key"] or q.get("name") == "調整"), None)
        if sz:
            try:
                d["samples"].append(float(sz["value"].split()[0]))
            except Exception:   # noqa: BLE001
                pass
        if d["entry"] is not None:
            continue                                        # the newest project comes first: its way is kept
        sty = None
        for tsd in t.findall("text-style-def"):
            ts_ = tsd.find("text-style")
            if ts_ is not None and ts_.get("font"):
                sty = {k: v for k, v in ts_.attrib.items()}
                break
        fl = []
        for fv in t.findall("filter-video"):
            fe = eff.get(fv.get("ref"))
            if fe is None:
                continue
            fl.append({"effect": {k: v for k, v in fe.attrib.items() if k in ("name", "uid", "src")},
                       "xml": ET.tostring(fv, encoding="unicode")})
        prefix = None
        for q in prm:
            m = re.match(r"^(9999(?:/\d+)*?/10043)/", q["key"])
            if m:
                prefix = m.group(1)
                break
        d["entry"] = {"name": "【CH】ツッコミ・" + stem, "variant": stem, "effect": stem, "uid": uid, "src": e.get("src", ""),
                      "params": [q for q in prm if q.get("name") not in ("調整", "位置")],
                      "style": sty, "filters": fl, "key_prefix": prefix, "from": p.parent.name if p.name == "Info.fcpxml" else p.name}


def projects(root=ROOT):
    r = Path(root)
    ps = list(r.glob("*.fcpxmld")) + list(r.glob("*/*.fcpxmld"))
    return sorted(ps, key=lambda x: x.stat().st_mtime, reverse=True)


def main(paths):
    found = {}
    for p in paths:
        from_project(p, found)
    out = []
    for stem, d in found.items():
        e = d["entry"]
        if not e:
            continue
        if d["samples"]:
            e["base_scale"] = round(statistics.median(d["samples"]), 2)
        out.append(e)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


def auto(root=ROOT):
    """Once a day (and whenever a finished project is newer than what was learned)."""
    try:
        ps = projects(root)
    except Exception:   # noqa: BLE001
        return
    if not ps:
        return
    if OUT.exists() and OUT.stat().st_mtime > max(p.stat().st_mtime for p in ps) and time.time() - OUT.stat().st_mtime < 86400:
        return
    main(ps)


if __name__ == "__main__":
    print(json.dumps([(e["variant"], e.get("base_scale"), e["key_prefix"], (e.get("style") or {}).get("font"), e["from"]) for e in main(sys.argv[1:] or projects())],
                     ensure_ascii=False))
