"""把 settings.json 同步到各份文件.

settings.json 是世界觀、秘密、角色、生物的唯一資料來源.文件裡需要引用這些資料的地方,
用同步區塊標出來,內容由這支程式產生,不要手改:

    <!-- sync:secrets -->
    (自動產生)
    <!-- /sync -->

用法(在專案根目錄執行):
  python sync.py            正規化 settings.json 的標點,重新產生所有同步區塊
  python sync.py --check    只檢查,不寫檔;有過期的區塊或資料錯誤就回傳 1
  python sync.py --quiet    同 python sync.py,沒有變更時不輸出(給 hook 用)

會自動執行的時機:
  - editor_server.py:編輯器按「儲存」寫入 settings.json 之後
  - Claude Code:每次 Edit / Write 之後(.claude/settings.json 的 hook)
  - git commit 前:.githooks/pre-commit 跑 --check
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SETTINGS = ROOT / "settings.json"
DOCS = ["worldview.md", "world-rules.md", "draft.md"]

PUNCT = str.maketrans("／（），。：；？！", "/(),.:;?!")  # 專案規則:標點一律半形

GRADES = ["", "E-", "E", "E+", "D-", "D", "D+", "C-", "C", "C+",
          "B-", "B", "B+", "A-", "A", "A+", "S-", "S", "S+"]

BLOCK = re.compile(r"(<!-- sync:([\w-]+) -->\n)(.*?)(<!-- /sync -->)", re.S)


# ---------- 產生區塊 ----------

def one_line(text):
    return " ".join(str(text).split())


def cell(text):
    return one_line(text).replace("|", "\\|") or "—"


def who(c):
    return f"{c['code']} {c['name']}" if c.get("code") else c["name"]


def knowers(world, sid):
    return [c for c in world["chars"] if sid in c.get("knows", [])]


def b_lore(world):
    return [f"- **{l['title']}**(`{l['id']}`):{one_line(l['text'])}" for l in world["settings"]["lore"]]


def b_secrets(world):
    out = []
    for s in world["settings"]["secrets"]:
        ks = "、".join(who(c) for c in knowers(world, s["id"])) or "沒有角色"
        out.append(f"- `{s['id']}` {one_line(s['text'])}(知道的人:{ks})")
    return out


def b_chars(world):
    secrets = {s["id"]: i for i, s in enumerate(world["settings"]["secrets"], 1)}
    out = ["| 代號 | 名字 | 身分 | 所在 | 立場 | 知道的秘密 |", "|---|---|---|---|---|---|"]
    for c in world["chars"]:
        ks = ", ".join(f"`{k}`" for k in c.get("knows", []) if k in secrets) or "—"
        out.append(f"| {cell(c.get('code'))} | {cell(c['name'])} | {cell(c.get('role'))} | "
                   f"{cell(c.get('place'))} | {cell(c.get('stanceLabel'))} | {ks} |")
    return out


def b_stats(world):
    axes = world["settings"]["axes"]
    out = ["| 角色 | " + " | ".join(a["name"] for a in axes) + " |",
           "|---|" + "---|" * len(axes)]
    for c in world["chars"]:
        out.append(f"| {cell(who(c))} | " +
                   " | ".join(GRADES[c["stats"].get(a["id"], 1)] for a in axes) + " |")
    return out


def b_rels(world):
    chars = {c["id"]: c for c in world["chars"]}
    out = []
    for r in world["rels"]:
        a, b = chars.get(r["from"]), chars.get(r["to"])
        if not a or not b:
            continue
        if r["dir"] == "two":
            text = r["text"] if not r.get("back") else f"{r['text']} / {r['back']}"
            out.append(f"- {who(a)} ↔ {who(b)}" + (f":{one_line(text)}" if r["text"] or r.get("back") else ""))
        else:
            out.append(f"- {who(a)} → {who(b)}" + (f":{one_line(r['text'])}" if r["text"] else ""))
    return out


def b_mobs(world):
    out = ["| 名稱 | 類別 | 區域 | 時段 | 稀有度 | 群體 | 概要 |", "|---|---|---|---|---|---|---|"]
    for m in world["mobs"]:
        out.append(" | ".join(["", cell(m["name"]), cell(m.get("cat")), cell(m.get("region")),
                               cell(m.get("time")), cell(m.get("rarity")), cell(m.get("group")),
                               cell(m.get("summary")), ""]).strip())
    return out


def b_axes(world):
    """可成長的能力(不含 noAvg)."""
    return [f"  - {a['name']}" for a in world["settings"]["axes"] if not a.get("noAvg")]


BLOCKS = {"lore": b_lore, "secrets": b_secrets, "chars": b_chars, "stats": b_stats,
          "rels": b_rels, "mobs": b_mobs, "axes": b_axes}


# ---------- 檢查 ----------

def validate(world):
    s = world["settings"]
    problems = []
    secret_ids = {x["id"] for x in s["secrets"]}
    axis_ids = {a["id"] for a in s["axes"]}
    stance_ids = {a["id"] for a in s["stanceAxes"]}
    char_ids = [c["id"] for c in world["chars"]]
    codes = [c["code"] for c in world["chars"] if c.get("code")]
    for kind, ids in (("角色 id", char_ids), ("角色代號", codes),
                      ("秘密 id", [x["id"] for x in s["secrets"]]),
                      ("lore id", [x["id"] for x in s["lore"]])):
        dup = sorted({i for i in ids if ids.count(i) > 1})
        if dup:
            problems.append(f"{kind}重複:{dup}")
    for c in world["chars"]:
        for k in c.get("knows", []):
            if k not in secret_ids:
                problems.append(f"{c['id']} 的 knows 有不存在的秘密 {k}")
        for k in c.get("stats", {}):
            if k not in axis_ids:
                problems.append(f"{c['id']} 的 stats 有不存在的能力軸 {k}")
        for k in c.get("stance", {}):
            if k not in stance_ids:
                problems.append(f"{c['id']} 的 stance 有不存在的立場軸 {k}")
        if c.get("place") and c["place"] not in s["places"]:
            problems.append(f"{c['id']} 的所在地「{c['place']}」不在 places 裡")
    for r in world["rels"]:
        for end in ("from", "to"):
            if r[end] not in char_ids:
                problems.append(f"關係 {r['id']} 的 {end} 是不存在的角色 {r[end]}")
    return problems


# ---------- 主程式 ----------

def fill(text, world, path):
    def repl(m):
        name = m.group(2)
        if name not in BLOCKS:
            raise SystemExit(f"{path}:不認識的同步區塊 sync:{name}(可用:{', '.join(BLOCKS)})")
        return m.group(1) + "\n".join(BLOCKS[name](world)) + "\n" + m.group(4)
    return BLOCK.sub(repl, text)


def run(check=False, quiet=False):
    """回傳 (有變更或需要變更的檔案, 資料問題)."""
    raw = SETTINGS.read_text(encoding="utf-8")
    fixed = raw.translate(PUNCT)
    world = json.loads(fixed)
    changed = []
    if fixed != raw:
        changed.append("settings.json(全形標點)")
        if not check:
            SETTINGS.write_text(fixed, encoding="utf-8")
    for name in DOCS:
        p = ROOT / name
        if not p.exists():
            continue
        old = p.read_text(encoding="utf-8")
        new = fill(old, world, name)
        if new != old:
            changed.append(name)
            if not check:
                p.write_text(new, encoding="utf-8")
    problems = validate(world)
    if changed:
        print(("需要同步:" if check else "已同步:") + "、".join(changed))
    elif not quiet:
        print("文件已是最新")
    for pr in problems:
        print(f"[settings.json] {pr}")
    return changed, problems


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    check = "--check" in argv
    changed, problems = run(check=check, quiet="--quiet" in argv)
    if check and (changed or problems):
        if changed:
            print("請執行 python sync.py")
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv[1:])
