"""角色對話場景工具.

用法(在專案根目錄執行):
  python characters_llm/scene.py prompt <場景>          依 scene.json 產生每個角色的提示
  python characters_llm/scene.py log <場景> <角色> < 回覆.txt   記錄一則回覆(原文照貼)
  python characters_llm/scene.py cut <場景> <n> <k>      第 n 則在 /[#n-k] 處被打斷
  python characters_llm/scene.py note <場景> < 文字.txt  記錄一段導演旁白(所有角色都會看到)
  python characters_llm/scene.py relay <場景> <角色>     印出該角色還沒聽到的內容(停頓點已編號)
  python characters_llm/scene.py status <場景>          結束意願、誰已離場、對話是否結束
  python characters_llm/scene.py render <場景>          輸出劇本 script.md
  python characters_llm/scene.py review <場景> <player|god>  產生審查員提示 review-<視角>.md

設定申請:
  python characters_llm/scene.py approve <場景> <n>[-k] <公開|角色id,角色id> [改寫 < 文字.txt]
                                                       通過第 n 則的(第 k 個)設定申請
  python characters_llm/scene.py reject <場景> <n>[-k]   駁回

分支(subagent 不能倒帶,所以分支一律開新的 agent,用「補課提示」帶上之前的經過):
  python characters_llm/scene.py branch <場景> <n>      第 n 則是主角的【選項】:每個選項各開一條分支
  python characters_llm/scene.py fork <場景> <n> <名稱>  倒帶:只保留前 n 則(#0 ~ #n-1),開一條新分支

<場景> 是 characters_llm/scenes/ 底下的資料夾名稱,分支是它的子資料夾,例如 01-開局-討糧/5-2.
<角色> 是 settings.json 的 id.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
SCENES = ROOT / "scenes"

GRADES = ["", "E-", "E", "E+", "D-", "D", "D+", "C-", "C", "C+",
          "B-", "B", "B+", "A-", "A", "A+", "S-", "S", "S+"]

PUNCT = str.maketrans("／（），。：；？！", "/(),.:;?!")  # 專案規則:標點一律半形

for stream in (sys.stdin, sys.stdout):
    stream.reconfigure(encoding="utf-8")

RULES = """你正在參與一場角色扮演對話模擬.你只扮演一個角色:{name}.導演會把其他角色的言行轉給你,你只回覆你這個角色的反應.不要使用任何工具,直接用文字回覆.

## 規則
- 你只知道這份提示裡寫的事;不確定時照角色的理解去說,可以猜錯.
- 繁體中文.語氣寫實、克制,不渲染英雄主義,不用「天選之人」「預言」「救世主」這類套話.
- 每個人都有自己的盤算,可以說謊、迴避、拒絕回答;不是每段對話都要有結論.
- 只寫你自己的動作與台詞,不替別人說話,也不決定別人的反應.
- 世界是寫實的:人會流血、骨折、挨餓、凍傷.
- 語氣、行為要有相應的動機、理由.

## 回覆格式(每次都用)
【動作】一句話以內,可省略
「台詞」——長的台詞用「/」標出可以被別人打斷的停頓點
(心想:…)可省略;只有導演看得到,別人聽不到
(不說話)——不想說話時用,可以附動作
結束意願:是/否/逃離/中止
- 否:還有話要說,或還在等別人回答
- 是:你覺得已經沒有繼續交談的必要
- 逃離:你的角色離開這個場面(走掉、跑掉、被叫走…),之後不會再聽到這裡的對話;其他人可以繼續談.同時用【動作】寫出你怎麼離開
- 中止:你的角色讓整場對話進行不下去(翻臉、動手、宣布到此為止…),所有人的對話都在這裡結束.同時寫出那個動作

導演轉來的話裡,停頓點會編號成「/[#4-2]」(第 4 則的第 2 個停頓).你可以:
- 在某個停頓處插話:開頭寫「在 [#4-2] 插話」,再接你的回覆
- 等對方說完再回應:直接回覆
- 不說話:寫(不說話)
如果導演告訴你,你在某個「/」處被打斷了,那麼該處之後的話你沒說出口.

## 申請設定
你需要一件提示裡沒有的事實(組織、地名、某人的過往、物品的來歷…)才能把話說下去時,不要自己編,在回覆裡加一行:
【申請設定】要新增的事實(一句話)
這一則照常回覆,但先不要依賴這件事.導演審核後會告訴你通過沒有;沒通過就當它不存在."""

OPTIONS_RULE = """
## 主動發問(只有你能用)
當你想主動問一個問題,而且有幾個真正不同的方向可以問,並且你認為可能會大幅影響對話結果,這一則可以不寫「台詞」,改寫:
【選項】
1.「你可能說出口的一句話」
2.「…」
列 2 到 4 個.【動作】和(心想:…)照寫."""


# ---------- 資料 ----------

def load_world():
    # 編輯器存檔可能留下全形標點;角色提示一律用半形(sync.py 也會把檔案本身正規化)
    return json.loads((PROJECT / "settings.json").read_text(encoding="utf-8").translate(PUNCT))


def scene_dir(scene):
    """場景或分支的資料夾."""
    d = SCENES / scene
    if not d.is_dir():
        sys.exit(f"找不到 {d}")
    return d


def scene_json_path(scene):
    """scene.json 在場景根資料夾;分支沿用它."""
    d = scene_dir(scene)
    while d != SCENES:
        if (d / "scene.json").exists():
            return d / "scene.json"
        d = d.parent
    sys.exit(f"找不到 {scene} 的 scene.json")


def branch_info(scene):
    p = scene_dir(scene) / "branch.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def load_scene(scene):
    return json.loads(scene_json_path(scene).read_text(encoding="utf-8"))


def chars_by_id(world):
    return {c["id"]: c for c in world["chars"]}


def display_name(world, cid):
    if cid == "director":
        return "旁白"
    c = chars_by_id(world).get(cid)
    return c["name"] if c else cid


def earlier_additions(scene):
    """之前各場(資料夾名稱排在前面的場景根資料夾)審核通過的設定."""
    root = scene.replace("\\", "/").split("/")[0]
    out = []
    for d in sorted(p for p in SCENES.iterdir() if p.is_dir() and p.name < root):
        f = d / "additions.json"
        if f.exists():
            out += json.loads(f.read_text(encoding="utf-8"))
    return out


# ---------- prompt ----------

def stance_text(world, stance):
    parts = []
    for ax in world["settings"]["stanceAxes"]:
        v = stance.get(ax["id"], 0)
        side = ax["left"] if v < 0 else ax["right"]
        a = abs(v)
        if a == 0:
            parts.append(f"{ax['left']}與{ax['right']}之間持平")
        elif a == 1:
            parts.append(f"略偏{side}")
        elif a <= 3:
            parts.append(f"偏{side}")
        elif a == 4:
            parts.append(f"強烈偏{side}")
        else:
            parts.append(f"極端{side}")
    return "、".join(parts)


def stats_text(world, stats):
    return "、".join(f"{ax['name']} {GRADES[stats.get(ax['id'], 1)]}"
                    for ax in world["settings"]["axes"])


def relations(world, cid):
    """回傳 (對方 id, cid 對對方的關係文字).單向關係只有 from 那一方知道."""
    out = []
    for r in world["rels"]:
        if r["from"] == cid:
            out.append((r["to"], r["text"]))
        elif r["to"] == cid and r["dir"] == "two":
            out.append((r["from"], r["back"] or r["text"]))
    return out


def build_prompt(world, sc, cid, scene, ending, allow_options=True):
    chars = chars_by_id(world)
    c = chars[cid]
    secrets = {s["id"]: s["text"] for s in world["settings"]["secrets"]}
    override = sc.get("secret_override", {}).get(cid, {})
    adds = earlier_additions(scene)
    L = ["@@RULES@@", ""]

    L.append("## 世界(一般人知道的)")
    for item in world["settings"]["lore"]:
        if item["id"] in sc.get("hide_lore", []):
            continue
        L.append(f"- {item['title']}:{item['text']}")
    public = (ROOT / "public.md").read_text(encoding="utf-8")
    L += [ln for ln in public.splitlines() if ln.startswith(("-", "  -"))]
    L += [f"- {a['text']}" for a in adds if a["scope"] == "公開"]
    L.append("")

    L.append(f"## 你是誰:{c['name']}")
    L.append(f"- 身分:{c['role']}(住在{c['place']})")
    for key, label in (("summary", "概要"), ("stanceLabel", "立場"), ("goal", "目標"), ("flaw", "弱點")):
        if c.get(key):
            L.append(f"- {label}:{c[key]}")
    L.append(f"- 傾向:{stance_text(world, c['stance'])}")
    if c.get("likes"):
        L.append(f"- 喜歡:{'、'.join(c['likes'])}")
    if c.get("dislikes"):
        L.append(f"- 討厭:{'、'.join(c['dislikes'])}")
    L.append("- @@STATS@@")
    if c.get("notes"):
        L.append("- 備註:" + c["notes"].replace("\n", "\n  "))
    L.append("")

    known = [override.get(k, secrets[k]) for k in c.get("knows", []) if k in secrets]
    if known:
        L.append("## 你知道的秘密(只有少數人知道)")
        L += [f"- {t}" for t in known]
        L.append("")

    mine = [a["text"] for a in adds if a["scope"] != "公開" and cid in a["scope"]]
    if mine:
        L.append("## 你知道的其他事")
        L += [f"- {t}" for t in mine]
        L.append("")

    rels = relations(world, cid)
    if rels:
        L.append("## 你認識的人")
        for other, text in rels:
            o = chars.get(other)
            if o:
                L.append(f"- {o['name']}({o['role']}):{text or '認識'}")
        L.append("")

    others = [chars[o] for o in sc["cast"] if o != cid]
    L.append("## 這場戲")
    L.append(f"- 時間:{sc['time']}")
    L.append(f"- 地點:{sc['place']}")
    if others:
        L.append("- 在場:" + "、".join(f"{o['name']}({o['role']})" for o in others))
    if sc.get("public"):
        L.append("- 現況:" + sc["public"])
    if sc.get("private", {}).get(cid):
        L.append("- 你這邊的狀況:" + sc["private"][cid])
    L.append("")

    text = decode_names(world, "\n".join(L) + "\n")
    rules = RULES.format(name=f"{c['name']}({c['role']})")
    if allow_options and sc.get("brancher") == cid:
        rules += OPTIONS_RULE
    # 規則、能力等級與對話經過裡的英文字母不是角色代號,代號換完才放進去
    return (text.replace("@@RULES@@", rules)
                .replace("@@STATS@@", "能力(E- 最低,S+ 最高):" + stats_text(world, c["stats"]))
            + ending)


def opening_ending(world, sc, cid):
    if cid == sc["opener"]:
        return "現在由你開場.請用上面的格式回覆你的第一段話.\n"
    name = display_name(world, sc["opener"])
    return f"{name} 會先開口.請用上面的格式回覆:寫一個簡短的動作,以及你此刻的(心想:…),通常不需要台詞.\n"


def decode_names(world, text):
    """設定文字裡常用代號(A、F…)稱呼角色,角色看不懂,換成名字."""
    names = {c["code"]: c["name"] for c in world["chars"] if re.fullmatch(r"[A-Z]", c.get("code", ""))}
    return re.sub(r"(?<![A-Za-z])([A-Z])(?![A-Za-z])",
                  lambda m: names.get(m.group(1), m.group(1)), text)


def lint(world, sc, cid, text):
    """擋下會洩漏資訊的寫法."""
    c = chars_by_id(world)[cid]
    problems = []
    for s in world["settings"]["secrets"]:
        if s["id"] not in c.get("knows", []) and s["text"] in text:
            problems.append(f"含有 {cid} 不知道的秘密 {s['id']}")
    for m in re.finditer(r"你(並)?不知道|你不曉得|你沒聽說過", text):
        problems.append(f"出現「{m.group(0)}」:告訴角色他不知道什麼,等於讓他知道了")
    return problems


def write_prompts(world, sc, scene, texts):
    out = scene_dir(scene) / "prompts"
    out.mkdir(exist_ok=True)
    bad = False
    for cid, text in texts.items():
        for p in lint(world, sc, cid, text):
            print(f"[警告] {cid}: {p}")
            bad = True
        path = out / f"{cid}.md"
        path.write_text(text, encoding="utf-8")
        print(path.relative_to(PROJECT))
    return bad


def cmd_prompt(scene):
    world, sc = load_world(), load_scene(scene)
    texts = {cid: build_prompt(world, sc, cid, scene, opening_ending(world, sc, cid))
             for cid in sc["cast"]}
    if write_prompts(world, sc, scene, texts):
        sys.exit(1)


# ---------- 回覆解析 ----------

def take_balanced(text, i, open_ch, close_ch):
    """text[i] 是 open_ch,回傳對應 close_ch 之後的位置."""
    depth = 0
    for j in range(i, len(text)):
        if text[j] == open_ch:
            depth += 1
        elif text[j] == close_ch:
            depth -= 1
            if depth == 0:
                return j + 1
    return len(text)


OPTION_LINE = re.compile(r"[ \t]*\d+\s*[.)、]?\s*(「.*」)[ \t]*$")


def parse(raw):
    """把回覆拆成 [(種類, 內容)].種類:think / action / say / options / request / end.其餘丟掉."""
    segs, i, n = [], 0, len(raw)
    while i < n:
        if raw.startswith("(心想:", i):
            j = take_balanced(raw, i, "(", ")")
            segs.append(("think", raw[i + 4:j - 1].strip()))
            i = j
        elif raw.startswith("【動作】", i):
            j = i + 4
            while j < n and raw[j] not in "\n「":
                j += 1
            segs.append(("action", raw[i + 4:j].strip()))
            i = j
        elif raw.startswith("【申請設定】", i):
            j = raw.find("\n", i)
            j = n if j < 0 else j
            segs.append(("request", raw[i + 6:j].strip()))
            i = j
        elif raw.startswith("【選項】", i):
            opts, j = [], raw.find("\n", i)
            j = n if j < 0 else j + 1
            while j < n:
                k = raw.find("\n", j)
                k = n if k < 0 else k
                m = OPTION_LINE.match(raw[j:k])
                if not m:
                    break
                opts.append(m.group(1))
                j = k + 1
            segs.append(("options", opts))
            i = j
        elif raw[i] == "「":
            j = take_balanced(raw, i, "「", "」")
            segs.append(("say", raw[i:j]))
            i = j
        elif raw.startswith("結束意願", i):
            j = raw.find("\n", i)
            j = n if j < 0 else j
            v = raw[i:j]
            segs.append(("end", next((w for w in ("逃離", "中止", "是") if w in v), "否")))
            i = j
        else:
            i += 1
    return segs


def cut_at(segs, n):
    """在第 n 個「/」處截斷:之後的台詞與動作都沒發生,心想保留."""
    out, count, done = [], 0, False
    for kind, text in segs:
        if done:
            if kind in ("think", "end"):
                out.append((kind, text))
            continue
        if kind == "say":
            pieces = text.split("/")
            if count + len(pieces) - 1 >= n:
                keep = "/".join(pieces[: n - count])
                out.append((kind, keep.rstrip() + "——」"))
                done = True
                continue
            count += len(pieces) - 1
        out.append((kind, text))
    return out


# ---------- log ----------

def log_path(scene):
    return scene_dir(scene) / "log.jsonl"


def read_log(scene):
    p = log_path(scene)
    if not p.exists():
        return []
    return [json.loads(ln) for ln in p.read_text(encoding="utf-8").splitlines() if ln.strip()]


def write_log(scene, entries):
    log_path(scene).write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in entries),
                               encoding="utf-8")


def append_log(scene, entry):
    with log_path(scene).open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def cmd_log(scene, who):
    raw = sys.stdin.read().strip().translate(PUNCT)
    segs = parse(raw)
    entries = read_log(scene)
    n = len(entries)
    append_log(scene, {"n": n, "who": who, "cut": None, "segs": segs, "raw": raw})
    kinds = [k for k, _ in segs]
    ends = [v for k, v in segs if k == "end"]
    print(f"已記錄 #{n} {who}:動作 {kinds.count('action')}、台詞 {kinds.count('say')}、"
          f"心想 {kinds.count('think')}、結束意願 {ends[-1] if ends else '(沒寫)'}")
    if not kinds.count("action") + kinds.count("say") + kinds.count("options"):
        print("(這則沒有動作也沒有台詞,劇本裡不會出現)")
    reqs = [t for k, t in segs if k == "request"]
    for k, t in enumerate(reqs, 1):
        tag = f"{n}-{k}" if len(reqs) > 1 else f"{n}"
        print(f"[設定申請 {tag}] {t}\n  → 審核:approve {scene} {tag} <公開|角色id,…>  或  reject {scene} {tag}")
    for k, opts in ((k, t) for k, t in segs if k == "options"):
        print(f"[選項] 共 {len(opts)} 個:")
        for i, o in enumerate(opts, 1):
            print(f"  {i}. {o}")
        print(f"  → 展開分支:branch {scene} {n}")
        if len(opts) < 2:
            print("  [警告] 選項少於 2 個,請檢查格式")


def cmd_cut(scene, n, k):
    """第 n 則在它自己的第 k 個「/」處被打斷(對應 relay 裡的 /[#n-k])."""
    entries = read_log(scene)
    e = entries[n]
    e["segs"] = cut_at(parse(e["raw"]), k)
    e["cut"] = k
    write_log(scene, entries)
    said = "".join(t for kind, t in e["segs"] if kind == "say")
    print(f"#{n} 在第 {k} 個/處截斷.實際說出口:{said}")


def cmd_note(scene):
    text = sys.stdin.read().strip().translate(PUNCT)
    entries = read_log(scene)
    append_log(scene, {"n": len(entries), "who": "director", "segs": [("action", text)]})
    print(f"已記錄 #{len(entries)} 旁白")


# ---------- 設定申請 ----------

def find_request(entries, tag):
    n, _, k = tag.partition("-")
    e = entries[int(n)]
    reqs = [t for kind, t in e["segs"] if kind == "request"]
    if not reqs:
        sys.exit(f"#{n} 沒有設定申請")
    k = int(k or 1)
    if not 1 <= k <= len(reqs):
        sys.exit(f"#{n} 只有 {len(reqs)} 個設定申請")
    return e, reqs[k - 1]


def decided(entries, tag):
    return any(e.get("setting", {}).get("tag") == tag for e in entries)


def cmd_approve(scene, tag, scope_arg, rewrite):
    world, sc = load_world(), load_scene(scene)
    entries = read_log(scene)
    if decided(entries, tag):
        sys.exit(f"申請 {tag} 已經審核過了")
    e, text = find_request(entries, tag)
    if rewrite:
        text = sys.stdin.read().strip().translate(PUNCT)
    if scope_arg == "公開":
        scope = "公開"
    else:
        scope = [s for s in scope_arg.split(",") if s]
        bad = [s for s in scope if s not in chars_by_id(world)]
        if bad:
            sys.exit(f"不認識的角色 id:{bad}")
        if e["who"] not in scope:
            scope.append(e["who"])
    setting = {"tag": tag, "by": e["who"], "text": text, "scope": scope, "approved": True}
    append_log(scene, {"n": len(entries), "who": "director", "segs": [], "setting": setting})
    f = scene_dir(scene) / "additions.json"
    adds = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
    adds.append({"scene": scene, "by": e["who"], "text": text, "scope": scope})
    f.write_text(json.dumps(adds, ensure_ascii=False, indent=2), encoding="utf-8")
    who = "所有人" if scope == "公開" else "、".join(display_name(world, s) for s in scope)
    print(f"通過 {tag}:{text}(知道的人:{who}).之後的 relay 會告訴他們.")


def cmd_reject(scene, tag):
    entries = read_log(scene)
    if decided(entries, tag):
        sys.exit(f"申請 {tag} 已經審核過了")
    e, text = find_request(entries, tag)
    setting = {"tag": tag, "by": e["who"], "text": text, "scope": [e["who"]], "approved": False}
    append_log(scene, {"n": len(entries), "who": "director", "segs": [], "setting": setting})
    print(f"駁回 {tag}:{text}.之後給 {e['who']} 的 relay 會告訴他.")


# ---------- relay / status ----------

def state_path(scene):
    return scene_dir(scene) / "state.json"


def end_of(e):
    ends = [v for k, v in e["segs"] if k == "end"]
    return ends[-1] if ends else None


def departed_after(entries):
    """每則之後已經離場(逃離)的角色集合."""
    gone, out = set(), []
    for e in entries:
        if end_of(e) == "逃離":
            gone.add(e["who"])
        out.append(set(gone))
    return out


def number_pauses(e, text, k):
    """把台詞裡的「/」編號成 /[#n-k];k 是這則到目前為止的停頓數."""
    def num(_m):
        k[0] += 1
        return f"/[#{e['n']}-{k[0]}]"
    return re.sub("/", num, text)


def describe(world, entries, to, own_full=False):
    """把一串紀錄寫成給 to 看的文字.own_full=False:自己的話只寫一行提示(relay 用);
    True:自己的言行與心想都寫出來(補課提示用)."""
    lines = []
    for e in entries:
        s = e.get("setting")
        if s:
            public = s["scope"] == "公開"
            if s["approved"] and (public or to in s["scope"]):
                only = "" if public else ("(只有你知道)" if s["scope"] == [to] else "(在場只有部分人知道)")
                lines.append(f"【新設定{only}】{s['text']}")
            elif not s["approved"] and to == s["by"]:
                lines.append(f"(導演:你申請的設定「{s['text']}」沒通過,當作不存在.)")
            continue
        if e["who"] == to and not own_full:
            if e.get("cut"):
                lines.append(f"(你的話在第 {e['cut']} 個「/」處被打斷了,之後的沒說出口.)")
            else:
                lines.append("(你說了你的那段話.)")
            continue
        mine = e["who"] == to
        name = "你" if mine else display_name(world, e["who"])
        k = [0]
        for kind, text in e["segs"]:
            if kind == "action":
                lines.append(f"【旁白】{text}" if e["who"] == "director" else f"【{name}】{text}")
            elif kind == "say":
                lines.append(f"{name}:" + number_pauses(e, text, k))
            elif kind == "think" and mine:
                lines.append(f"(你當時心想:{text})")
        if e.get("cut"):
            lines.append("(你的話在這裡被打斷了,之後的沒說出口.)" if mine else f"({name} 的話在這裡被打斷了.)")
        if end_of(e) == "逃離":
            lines.append(f"({name} 離開了.)")
        elif end_of(e) == "中止":
            lines.append(f"({name} 讓對話進行不下去了.)")
    # 開頭的「你說了…」若連續出現只留一個
    return [ln for i, ln in enumerate(lines) if not (i and ln == lines[i - 1] == "(你說了你的那段話.)")]


RELAY_TAIL = "\n停頓點 /[#n-k] 可用來插話(寫「在 [#n-k] 插話」).輪到你,依格式回覆."


def cmd_relay(scene, to):
    world = load_world()
    sp = state_path(scene)
    state = json.loads(sp.read_text(encoding="utf-8")) if sp.exists() else {}
    start = state.get(to, 0)
    entries = read_log(scene)
    gone = departed_after(entries)
    if gone and to in gone[-1]:
        print(f"({display_name(world, to)} 已逃離這個場面,不再轉送.)")
        return
    lines = describe(world, entries[start:], to)
    state[to] = len(entries)
    sp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    if not any(not ln.startswith("(你說了") for ln in lines):
        print("(沒有新內容)")
        return
    print("導演:以下是你上次回覆之後發生的事.\n")
    print("\n".join(lines))
    print(RELAY_TAIL)


def cmd_status(scene):
    world, sc = load_world(), load_scene(scene)
    entries = read_log(scene)
    last, aborted = {}, []
    for e in entries:
        v = end_of(e)
        if v:
            last[e["who"]] = v
        if v == "中止":
            aborted.append(display_name(world, e["who"]))
    gone = departed_after(entries)[-1] if entries else set()
    active = [c for c in sc["cast"] if c not in gone]
    for cid in sc["cast"]:
        print(f"{display_name(world, cid)}:{last.get(cid, '—')}" + ("(已離場)" if cid in gone else ""))
    pending = [t for e in entries for t in request_tags(e) if not decided(entries, t)]
    if pending:
        print(f"待審核的設定申請:{'、'.join(pending)}")
    if entries and any(k == "options" for k, _ in entries[-1]["segs"]):
        print(f"分支點:#{entries[-1]['n']} 是選項,用 branch 展開.這條線到此為止.")
    elif aborted:
        print(f"結束:{'、'.join(aborted)} 中止了對話")
    elif len(active) <= 1:
        left = display_name(world, active[0]) if active else ""
        print(f"結束:其他人都離開了,只剩 {left}" if left else "結束:所有人都離開了")
    elif all(last.get(c) == "是" for c in active):
        print("結束:在場的人都同意結束")
    else:
        print("還沒結束")


def request_tags(e):
    reqs = [t for k, t in e["segs"] if k == "request"]
    return [f"{e['n']}-{k}" if len(reqs) > 1 else f"{e['n']}" for k in range(1, len(reqs) + 1)]


# ---------- 分支 ----------

def catchup_prompt(world, sc, cid, scene, entries, allow_options):
    """新 agent 的提示:角色提示 + 到目前為止的經過(自己的言行與心想都寫出來)."""
    lines = describe(world, entries, cid, own_full=True)
    last = next((e for e in reversed(entries) if not e.get("setting")), None)
    if last and last["who"] == cid:
        tail = ("\n最後那則是你剛剛說的話、做的事.現在依格式回覆:寫你此刻的(心想:…),"
                "通常(不說話),等別人回應.")
    else:
        tail = RELAY_TAIL
    body = ("## 到目前為止發生的事(你都記得)\n\n" + "\n".join(lines) + "\n" + tail + "\n")
    return build_prompt(world, sc, cid, scene, body, allow_options)


def make_branch(scene, name, entries, info, allow_options):
    world, sc = load_world(), load_scene(scene)
    sub = f"{scene.rstrip('/')}/{name}"
    d = SCENES / sub
    if d.exists():
        sys.exit(f"{d} 已經存在")
    d.mkdir(parents=True)
    write_log(sub, entries)
    (d / "branch.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    gone = departed_after(entries)[-1] if entries else set()
    cast = [c for c in sc["cast"] if c not in gone]
    texts = {cid: catchup_prompt(world, sc, cid, sub, entries, allow_options) for cid in cast}
    state_path(sub).write_text(json.dumps({cid: len(entries) for cid in cast}, ensure_ascii=False),
                               encoding="utf-8")
    print(f"分支 {sub}(角色:{'、'.join(cast)})")
    write_prompts(world, sc, sub, texts)
    return sub


def cmd_branch(scene, n):
    entries = read_log(scene)
    e = entries[n]
    opts = next((t for k, t in e["segs"] if k == "options"), None)
    if not opts:
        sys.exit(f"#{n} 沒有選項")
    if n != len(entries) - 1:
        sys.exit(f"#{n} 之後還有紀錄;分支點必須是最後一則")
    for k, opt in enumerate(opts, 1):
        segs = [("say", opt) if kind == "options" else (kind, t) for kind, t in e["segs"]]
        chosen = dict(e, segs=segs, option=k)
        info = {"from": scene, "at": n, "option": k, "text": opt, "allow_options": False}
        make_branch(scene, f"{n}-{k}", entries[:n] + [chosen], info, allow_options=False)


def cmd_fork(scene, n, name):
    entries = read_log(scene)
    allow = branch_info(scene).get("allow_options", True)
    info = {"from": scene, "at": n, "allow_options": allow}
    make_branch(scene, name, entries[:n], info, allow_options=allow)


# ---------- render ----------

def cmd_render(scene):
    world, sc = load_world(), load_scene(scene)
    chars = chars_by_id(world)
    body, thoughts, settings = [], [], []
    for e in read_log(scene):
        s = e.get("setting")
        if s:
            if s["approved"]:
                who = "所有人" if s["scope"] == "公開" else "、".join(display_name(world, c) for c in s["scope"])
                settings.append(f"- {s['text']}(#{s['tag']} {display_name(world, s['by'])} 申請;知道的人:{who})")
            continue
        name = display_name(world, e["who"])
        for kind, text in e["segs"]:
            if kind == "action":
                if e["who"] == "director" or text.startswith(name):
                    body.append(text)
                else:
                    body.append(name + (" " if name[-1].isascii() else "") + text)
            elif kind == "say":
                body.append(f"**{name}**:" + re.sub(r"/\s*", "", text))
            elif kind == "options":
                body.append(f"*(分支點:{name} 想問的話有 {len(text)} 種,各自一條分支)*")
                body.append("\n".join(f"{i}. {o} → `{scene}/{e['n']}-{i}`" for i, o in enumerate(text, 1)))
            elif kind == "think":
                thoughts.append(f"- **{name}**(#{e['n']}):{text}")
        if e.get("option"):
            thoughts.append(f"- (#{e['n']} 是分支選項 {e['option']})")
        if end_of(e) == "逃離":
            body.append(f"*({name} 離場)*")
        elif end_of(e) == "中止":
            body.append(f"*({name} 中止了對話)*")
    cast = "、".join(f"{chars[c]['name']}({chars[c]['role']})" for c in sc["cast"])
    info = branch_info(scene)
    md = [f"# {sc['title']}", ""]
    if info:
        md += [f"> 分支:從 `{info['from']}` 的 #{info['at']} 分出" +
               (f",選項 {info['option']}:{info['text']}" if info.get("option") else "(倒帶)"), ""]
    md += [f"- **時間**:{sc['time']}",
           f"- **地點**:{sc['place']}",
           f"- **在場**:{cast}",
           f"- **背景**:{sc.get('public', '')}", "",
           "---", "", "## 劇本", ""]
    md += [p for b in body for p in (b, "")]
    md += ["---", "", "## 導演筆記:角色內心(不在劇本中)", ""] + thoughts
    if settings:
        md += ["", "## 本場新增設定(審核通過)", ""] + settings
    out = scene_dir(scene) / "script.md"
    facts = "(由導演整理)\n"
    if out.exists():  # 保留導演已經寫好的事實表
        old = out.read_text(encoding="utf-8")
        if "## 本場確立的事實" in old:
            facts = old.split("## 本場確立的事實", 1)[1].strip("\n") + "\n"
    md += ["", "## 本場確立的事實", "", facts]
    out.write_text("\n".join(md), encoding="utf-8")
    print(out.relative_to(PROJECT))


# ---------- review ----------

REVIEW_TASK = {
    "player": """你是劇本的審查員,用**玩家視角**讀這場戲:你只知道下面的公開設定、場景與劇本,不知道任何角色的人設或秘密.角色是誰、想要什麼,只能從對話猜.

請找出讀者會卡住或出戲的地方:
- 邏輯與連續性:前後矛盾、時間或空間對不上、有人知道了他不該在場聽到的事.
- 跟公開設定矛盾,或不寫實.
- 交代不清:讀者無法理解發生了什麼、為什麼.
- 台詞詭異:不像人話、語氣突兀、動機看不出來就突然很兇.""",
    "god": """你是劇本的審查員,用**上帝視角**讀這場戲:你看得到世界規則、所有秘密、在場角色的完整人設與角色內心.

請找出:
- 言行與內心不一致.
- 動機看不出來:內心有理由,但言行沒透出來,讀者看不懂.
- 知道不該知道的事:角色說出或用到他的人設、秘密、本場經過裡沒有的資訊.
- 該反應沒反應:依人設與內心,角色該追問、懷疑、隱瞞或爆發,卻沒有.
- 違反世界規則或 settings.json.
- 錯過的機會:依人設,某個角色本來可以做出更有張力的選擇.""",
}

REVIEW_FORMAT = """
## 回覆格式
逐條列出問題,每條:
- **位置**:劇本裡的哪一句(引用前幾個字)
- **問題**:一句話
- **理由**:為什麼這是問題(引用依據)
- **建議**:怎麼修
最後用一句話總評.沒有問題就直接說沒有,不要湊數.不要使用任何工具,直接用文字回覆."""


def script_parts(scene):
    p = scene_dir(scene) / "script.md"
    if not p.exists():
        sys.exit(f"找不到 {p.relative_to(PROJECT)},先 render")
    text = p.read_text(encoding="utf-8")
    m = re.search(r"## 劇本\n(.*?)\n---\n", text, re.S)
    if not m:
        sys.exit("script.md 裡找不到「## 劇本」段落")
    return m.group(1).strip(), text


def char_profile(world, c):
    secrets = {s["id"]: s["text"] for s in world["settings"]["secrets"]}
    L = [f"### {c['name']}({c['role']},住在{c['place']})"]
    for key, label in (("summary", "概要"), ("stanceLabel", "立場"), ("goal", "目標"),
                       ("flaw", "弱點"), ("notes", "備註")):
        if c.get(key):
            L.append(f"- {label}:" + c[key].replace("\n", "\n  "))
    L.append(f"- 傾向:{stance_text(world, c['stance'])}")
    if c.get("likes"):
        L.append(f"- 喜歡:{'、'.join(c['likes'])}")
    if c.get("dislikes"):
        L.append(f"- 討厭:{'、'.join(c['dislikes'])}")
    L.append("- 能力(E- 最低,S+ 最高):" + stats_text(world, c["stats"]))
    known = [secrets[k] for k in c.get("knows", []) if k in secrets]
    L.append("- 知道的秘密:" + ("".join(f"\n  - {t}" for t in known) if known else "無"))
    return L


def cmd_review(scene, view):
    if view not in REVIEW_TASK:
        sys.exit("視角只能是 player 或 god")
    world, sc = load_world(), load_scene(scene)
    chars = chars_by_id(world)
    body, full = script_parts(scene)
    adds = earlier_additions(scene)
    L = [REVIEW_TASK[view], "", "## 公開設定(一般人知道的世界)"]
    L += [decode_names(world, f"- {l['title']}:{l['text']}") for l in world["settings"]["lore"]
          if l["id"] not in sc.get("hide_lore", [])]
    public = (ROOT / "public.md").read_text(encoding="utf-8")
    L += [ln for ln in public.splitlines() if ln.startswith(("-", "  -"))]
    L += [f"- {a['text']}" for a in adds if a["scope"] == "公開"]
    L += ["", "## 場景", f"- 時間:{sc['time']}", f"- 地點:{sc['place']}"]
    if view == "player":
        L.append("- 在場:" + "、".join(chars[c]["name"] for c in sc["cast"]))
    else:
        L.append("- 在場:" + "、".join(f"{chars[c]['name']}({chars[c]['role']})" for c in sc["cast"]))
    if sc.get("public"):
        L.append("- 現況:" + sc["public"])
    if view == "player":
        L += ["", "## 劇本", "", body]
    else:
        L += ["", "## 世界規則(world-rules.md)", "",
              (PROJECT / "world-rules.md").read_text(encoding="utf-8").strip(), "",
              "## 角色代號(設定裡用代號稱呼角色)", "",
              "、".join(f"{c['code']}={c['name']}" for c in world["chars"] if c.get("code")), "",
              "## 所有秘密"]
        L += [f"- {s['text']}" for s in world["settings"]["secrets"]]
        L += ["", "## 在場角色的完整人設"]
        for cid in sc["cast"]:
            L += char_profile(world, chars[cid])
            if sc.get("private", {}).get(cid):
                L.append("- 本場私下的狀況:" + sc["private"][cid])
            for sid, text in sc.get("secret_override", {}).get(cid, {}).items():
                L.append(f"- 本場他知道的秘密 {sid} 版本:{text}")
            mine = [a["text"] for a in adds if a["scope"] != "公開" and cid in a["scope"]]
            if mine:
                L.append("- 之前各場得知:" + ";".join(mine))
            L.append("")
        L += ["## 劇本(含角色內心、本場新增設定與事實表)", "", full.strip()]
    text = "\n".join(L) + "\n" + REVIEW_FORMAT + "\n"
    out = scene_dir(scene) / f"review-{view}.md"
    out.write_text(text, encoding="utf-8")
    print(out.relative_to(PROJECT))


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    cmd, scene, rest = argv[0], argv[1].replace("\\", "/"), argv[2:]
    if cmd == "prompt":
        cmd_prompt(scene)
    elif cmd == "log":
        cmd_log(scene, rest[0])
    elif cmd == "note":
        cmd_note(scene)
    elif cmd == "cut":
        cmd_cut(scene, int(rest[0]), int(rest[1]))
    elif cmd == "relay":
        cmd_relay(scene, rest[0])
    elif cmd == "status":
        cmd_status(scene)
    elif cmd == "render":
        cmd_render(scene)
    elif cmd == "approve":
        cmd_approve(scene, rest[0], rest[1], len(rest) > 2 and rest[2] == "改寫")
    elif cmd == "reject":
        cmd_reject(scene, rest[0])
    elif cmd == "branch":
        cmd_branch(scene, int(rest[0]))
    elif cmd == "fork":
        cmd_fork(scene, int(rest[0]), rest[1])
    elif cmd == "review":
        cmd_review(scene, rest[0] if rest else "")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
