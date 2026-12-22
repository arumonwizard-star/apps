#!/usr/bin/env python3
"""台本チェック: typing mistakes in the script, found as soon as it is loaded.

Without the recording:
  - well-known wrong conversions and typos (以外と → 意外と, 見ずらい → 見づらい, こんにちわ → こんにちは ...)
  - a word the dictionary does not know (a mistyped kanji or a missing letter: フォロワ, 雰因気 ...)
  - a particle or a word typed twice (のの, をを, 「今日今日」), 。。 / 、、
  - brackets that are opened and never closed, half-width katakana
Once the recording has been listened to (transcript.json):
  - a word written with other kanji of the same reading than the speakers' words were heard as
    (that is a wrong conversion in the script, or in the hearing: the editor decides)
  - a word the dictionary does not know, where the speakers said a known word
Each finding: {"pos": offset in the script, "len": length, "found": text, "suggest": replacement or "",
"why": reason, "key": stable id for 無視}.
"""
import difflib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "vendor"))

_TOK = None


def tok():
    global _TOK
    if _TOK is None:
        from janome.tokenizer import Tokenizer
        _TOK = Tokenizer()
    return _TOK


KANJI = re.compile(r"[\u4e00-\u9fff\u3005]")
PUNCT = re.compile(r"[\s、。！？!?…「」『』（）()\[\]・〜~ー-]")

# (pattern, replacement, reason): only mistakes that are wrong in every context
FIXED = [
    (r"以外と", "意外と", "「意外と」の変換ミス"),
    (r"以外に(?=(も)?(簡単|早|難し|多|少な|良|いい|大き|小さ|強|弱|面白|美味|おいし|普通|平気|楽))", "意外に", "「意外に」の変換ミス"),
    (r"([見読聞書言使話歩食飲寝住生わか分])ずら(?=[いかくけ])", r"\1づら", "「〜づらい」"),
    (r"こんにちわ", "こんにちは", "「こんにちは」"),
    (r"こんばんわ", "こんばんは", "「こんばんは」"),
    (r"的を得", "的を射", "「的を射る」"),
    (r"汚名挽回", "汚名返上", "「汚名返上」か「名誉挽回」"),
    (r"取り合えず", "取り敢えず", "「取り敢えず（とりあえず）」"),
    (r"雰因気|ふいんき", "雰囲気", "「雰囲気（ふんいき）」"),
    (r"申し分け(?=な|ありません|ございません)", "申し訳", "「申し訳」"),
    (r"ご最も", "ごもっとも", "「ごもっとも（御尤も）」"),
    (r"決っして", "決して", "送り仮名"),
    (r"確立(?=が(高|低|上|下)|は(高|低))", "確率", "「確率」の変換ミス"),
    (r"始めて(?=の|会|見|行|知|聞|来|食|乗|や|だ|で)", "初めて", "「初めて」の変換ミス"),
    (r"(?<=[一二三四五六七八九十何])回目(?=目)", "回", "「目」が重なっています"),
    (r"どおぞ", "どうぞ", "誤字"),
    (r"ありがとお", "ありがとう", "誤字"),
    (r"いずれにせよ|いづれにせよ", None, ""),
    (r"いづれ", "いずれ", "「いずれ」"),
    (r"([き気])ずく", r"\1づく", "「気づく」"),
    (r"片ずけ", "片づけ", "「片づけ」"),
    (r"(近|ちか)ずく", r"\1づく", "「近づく」"),
    (r"すこしづつ|少しづつ", "少しずつ", "「少しずつ」"),
    (r"(?<=[一ひと])つづつ", "つずつ", "「〜ずつ」"),
]
FIXED = [(re.compile(p), r, w) for p, r, w in FIXED if r]


def _key(found, line):
    return found                       # 無視 once: that word is never pointed out again in this script


def static_checks(text):
    out = []
    pos = 0
    for line in text.split("\n"):
        L = line
        base = pos
        pos += len(line) + 1
        s = L.strip()
        if not s or s.lower() in ("www",) or s.startswith("※"):
            continue
        for rx, rep, why in FIXED:
            for m in rx.finditer(L):
                out.append({"pos": base + m.start(), "len": m.end() - m.start(), "found": m.group(0), "suggest": m.expand(rep),
                            "why": why or "表記", "key": _key(m.group(0), L)})
        for m in re.finditer(r"(。。|、、|！！！！！|？？？)", L):
            if m.group(0) in ("。。", "、、"):
                out.append({"pos": base + m.start(), "len": 2, "found": m.group(0), "suggest": m.group(0)[0],
                            "why": "句読点が重なっています", "key": _key(m.group(0), L)})
        for m in re.finditer(r"(?<![のがをにて])([のがをに])\1(?![のがをに])", L):
            out.append({"pos": base + m.start(), "len": 2, "found": m.group(0), "suggest": m.group(1),
                        "why": "「%s」が二つ続いています" % m.group(1), "key": _key(m.group(0), L)})
        for a, b in (("「", "」"), ("『", "』"), ("（", "）"), ("(", ")")):
            if L.count(a) != L.count(b):
                k = L.find(a) if L.count(a) > L.count(b) else L.find(b)
                out.append({"pos": base + max(k, 0), "len": 1, "found": L[max(k, 0)], "suggest": "",
                            "why": "括弧が閉じていません", "key": _key(a + b, L)})
        for m in re.finditer(r"[\uff66-\uff9f]+", L):
            import unicodedata
            out.append({"pos": base + m.start(), "len": m.end() - m.start(), "found": m.group(0),
                        "suggest": unicodedata.normalize("NFKC", m.group(0)), "why": "半角カタカナ", "key": _key(m.group(0), L)})
        try:
            toks = list(tok().tokenize(L))
        except Exception:   # noqa: BLE001
            toks = []
        off = 0
        prev = None
        for t in toks:
            k = L.find(t.surface, off)
            if k < 0:
                k = off
            off = k + len(t.surface)
            sf = t.surface
            if t.node_type == "UNKNOWN" and (KANJI.search(sf) and len(sf) >= 2) and not re.fullmatch(r"[A-Za-z0-9０-９Ａ-Ｚａ-ｚ]+", sf):
                out.append({"pos": base + k, "len": len(sf), "found": sf, "suggest": "", "why": "辞書にない言葉（誤字・脱字かも）",
                            "key": _key(sf, L)})
            if prev is not None and prev[0] == sf and len(sf) >= 2 and KANJI.search(sf) and prev[1] + len(sf) == k:
                out.append({"pos": base + k, "len": len(sf), "found": sf, "suggest": "", "why": "同じ言葉が二つ続いています",
                            "key": _key(sf + sf, L)})
            prev = (sf, k)
    return out


def _norm_map(s):
    """s without spaces and punctuation, and for each kept character its index in s."""
    n, m = [], []
    for i, c in enumerate(s):
        if not PUNCT.match(c):
            n.append(c)
            m.append(i)
    return "".join(n), m


def _spans(text):
    """janome tokens of text as (start, end, surface, reading, unknown)."""
    out = []
    off = 0
    for t in tok().tokenize(text):
        k = text.find(t.surface, off)
        if k < 0:
            k = off
        off = k + len(t.surface)
        rd = t.reading if t.reading and t.reading != "*" else t.surface
        out.append((k, off, t.surface, rd, t.node_type == "UNKNOWN"))
    return out


def _kata(s):
    return "".join(chr(ord(c) + 0x60) if "\u3041" <= c <= "\u3096" else c for c in s)


def heard_checks(text, transcript):
    """Compare every script line with where it was heard (all takes): same reading written with other kanji, or a word
    the dictionary does not know where a known word was heard."""
    segs = [s for s in transcript.get("segments", []) if (s.get("text") or "").strip()]
    heard = "".join(PUNCT.sub("", s["text"]) for s in segs)
    if not heard:
        return []
    hspans = _spans(heard)
    out = []
    pos = 0
    votes = {}
    for line in text.split("\n"):
        base = pos
        pos += len(line) + 1
        L = line.strip()
        if not L or L.startswith("※") or "(" in L and "タイトル" in L:
            continue
        ln, lmap = _norm_map(line)
        if len(ln) < 4:
            continue
        lsp = _spans(line)
        # every place the line was said (each take): windows of the heard text that match it well
        cands = []
        seen = set()
        for i in range(0, max(len(heard) - len(ln) + 1, 1)):
            if heard[i] != ln[0] and heard[i:i + 2] != ln[1:3] and heard[i + 1:i + 3] != ln[:2]:
                continue
            for w in (len(ln) - 2, len(ln), len(ln) + 2):
                seg = heard[max(i - 1, 0):i - 1 + w + 2]
                r = difflib.SequenceMatcher(None, ln, seg, autojunk=False).ratio()
                if r >= 0.75:
                    cands.append((r, max(i - 1, 0), seg))
        cands.sort(reverse=True)
        picked = []
        for r, i, seg in cands:
            if any(abs(i - j) < len(ln) for _, j, _ in picked):
                continue
            picked.append((r, i, seg))
            if len(picked) >= 6:
                break
        for r, i, seg in picked:
            sm = difflib.SequenceMatcher(None, ln, seg, autojunk=False)
            for op, a0, a1, b0, b1 in sm.get_opcodes():
                if op != "replace" or a1 - a0 > 4 or b1 - b0 > 6:
                    continue
                # the script words covering ln[a0:a1] and the heard words covering seg[b0:b1]
                s0, s1 = lmap[a0], lmap[a1 - 1] + 1
                sw = [t for t in lsp if t[0] < s1 and t[1] > s0]
                hb0, hb1 = i + b0, i + b1
                hw = [t for t in hspans if t[0] < hb1 and t[1] > hb0]
                if not sw or not hw:
                    continue
                ss, se = sw[0][0], sw[-1][1]
                S = line[ss:se]
                H = "".join(t[2] for t in hw)
                if S == H or not KANJI.search(S):
                    continue
                rs = _kata("".join(t[3] for t in sw))
                rh = _kata("".join(t[3] for t in hw))
                unk = any(t[4] for t in sw) and not any(t[4] for t in hw)
                if unk and difflib.SequenceMatcher(None, S, H).ratio() >= 0.5:
                    why = "辞書にない言葉。聞き取りは「%s」" % H
                else:
                    continue
                k = (base + ss, se - ss)
                v = votes.setdefault(k, {"pos": base + ss, "len": se - ss, "found": S, "suggest": H, "why": why,
                                         "key": _key(S, line), "n": 0})
                v["n"] += 1
    for v in votes.values():
        v.pop("n", None)
        out.append(v)
    return out


def check(text, transcript=None, ignore=()):
    ig = set(ignore or ())
    found = []
    try:
        found += static_checks(text)
    except Exception as ex:   # noqa: BLE001
        print("script_check static:", ex, file=sys.stderr)
    if transcript:
        try:
            found += heard_checks(text, transcript)
        except Exception as ex:   # noqa: BLE001
            print("script_check heard:", ex, file=sys.stderr)
    out, seen = [], set()
    for f in sorted(found, key=lambda x: (x["pos"], -x["len"])):
        if f["key"] in ig or any(a <= f["pos"] < a + l for a, l in seen):
            continue
        seen.add((f["pos"], f["len"]))
        out.append(f)
    return out


if __name__ == "__main__":
    t = Path(sys.argv[1]).read_text(encoding="utf-8")
    tr = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")) if len(sys.argv) > 2 else None
    for f in check(t, tr):
        print(json.dumps(f, ensure_ascii=False))
