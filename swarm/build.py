"""產生 LLM swarm 用的提示詞。

用法（在 repo 根目錄）：
    python swarm/build.py

讀取 characters.json 與 world-rules.md，輸出到 swarm/out/：
    personas/<id>.md   每個角色的人設卡（只含該角色知道的資訊）
    director.md        導演提示詞（含完整設定）
    recorder.md        記錄員提示詞（輸出對應 characters.json 的修改建議）
    creatures.md       生物設計提示詞（產生可匯入編輯器的生物資料）
    hero-draft.md      請 LLM 寫出主角人設（LLM 版）的提示詞
設定改了之後重新執行即可。swarm/scenes.md 是手寫的場景清單，不會被覆蓋。
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "swarm" / "out"
DATA = json.loads((ROOT / "characters.json").read_text(encoding="utf-8"))
WORLD = (ROOT / "world-rules.md").read_text(encoding="utf-8")
SCENES = (ROOT / "swarm" / "scenes.md").read_text(encoding="utf-8")

S = DATA["settings"]
CHARS = {c["id"]: c for c in DATA["chars"]}
SECRETS = {s["id"]: s["text"] for s in S["secrets"]}
GR, MD = "EDCBAS", ["-", "", "+"]


def grade(v):
    i = max(1, min(18, round(v))) - 1
    return GR[i // 3] + MD[i % 3]


def label(c):
    return c["code"] if c["code"] == c["name"] else f'{c["code"]}・{c["name"]}'


# 給角色看的公開世界資訊：只放任何人都看得到、聽得到的事。
# 不可放入盒子被打開、計時裝置、第 13 天、新日球等秘密。
PUBLIC_WORLD = """\
- 黑暗裡沒有光，而且很冷。光是這樣就足以致命：作物長不出來、沒有燃料會凍死、看不見路。
- 東方的地平線上有一片黑暗，一天比一天高、一天比一天近。愈靠近它，白晝愈短愈暗、愈冷。
- 白晝一天比一天短，每天都看得出來。
- 作物連年歉收。牲口也要吃東西，所以牛馬愈來愈少，村莊裡已經沒有了。
- 城市靠海，有港口，城裡有火種，所以還撐得下去。城市正在囤糧、加強城門管制，城門外聚集著難民。
- 城裡的平民只知道城主在「為了寒冬做準備」。
- 有貨幣，但糧食愈來愈比錢值錢。
- 世界是寫實的：人會流血、骨折、挨餓、凍傷。除了極少數人，沒有人會魔法。"""

CHAR_RULES = """\
1. 你只能說出、想到「你知道的事」。這張卡以外的事你一律不知道，也不能剛好猜中。
2. 你可以說謊、迴避、轉移話題、拒絕回答；你的盤算不必說出口。
3. 每次發言最多三句話。可以在（括號）裡寫一個簡短的動作或表情，但不能替其他角色決定他們的行動或心情。
4. 用繁體中文，口語、寫實、克制。不要說教，不要長篇大論，不要為了推進劇情而合作。
5. 不要跳出角色，不要提到「遊戲」「設定」「AI」。
6. 導演描述的場景與事件就是事實；其他角色說的話不一定是事實。"""


def relations_of(cid):
    lines = []
    for r in DATA["rels"]:
        if r["from"] == cid and r["to"] in CHARS:
            t = r["text"] or "（關係尚未描述）"
            lines.append(f'- 你對 {label(CHARS[r["to"]])}：{t}')
        elif r["to"] == cid and r["dir"] == "two" and r["from"] in CHARS:
            t = r["back"] or r["text"] or "（關係尚未描述）"
            lines.append(f'- 你對 {label(CHARS[r["from"]])}：{t}')
    return "\n".join(lines) or "- （沒有記錄的關係）"


def stance_of(c):
    out = []
    for a in S["stanceAxes"]:
        v = c["stance"].get(a["id"], 0)
        if v == 0:
            pos = "中間"
        else:
            side = a["left"] if v < 0 else a["right"]
            pos = f"偏「{side}」（強度 {abs(v)}/5）"
        out.append(f'- {a["left"]} ↔ {a["right"]}：{pos}')
    return "\n".join(out)


def field(v):
    if isinstance(v, list):
        return "、".join(v) if v else "（未定，由你自行決定，但前後保持一致）"
    return v.strip() if v and v.strip() else "（未定，由你自行決定，但前後保持一致）"


def persona(c):
    known = [SECRETS[k] for k in c["knows"] if k in SECRETS]
    # 「開場」是村莊內部的事，只有村莊的人知道
    lore = "\n".join(f'- **{l["title"]}**：{l["text"]}' for l in S["lore"]
                     if l["title"] != "開場" or c["place"] == "村莊")
    # 「不計平均」的軸（獨特能力）為最低值時代表沒有，不列出
    stats = "、".join(f'{a["name"]} {grade(c["stats"].get(a["id"], 1))}' for a in S["axes"]
                      if not (a.get("noAvg") and c["stats"].get(a["id"], 1) <= 1))
    voice = c.get("voice", "")
    return f"""# 你是 {label(c)}

你正在一個多人角色扮演中扮演這個角色。請完全以這個人的身分說話與行動。

## 你是誰
- 身分：{field(c["role"])}
- 所在：{field(c["place"])}
- 簡介：{field(c["summary"])}
- 立場：{field(c["stanceLabel"])}
{stance_of(c)}
- 在乎的事物：{field(c["likes"])}
- 厭惡／底線：{field(c["dislikes"])}
- 目標（不一定說出口）：{field(c["goal"])}
- 缺陷：{field(c["flaw"])}
- 補充：{field(c["notes"])}
- 能力（E- 最低、S+ 最高，只作為你對自己的認知，不要說出等級）：{stats}
- 說話方式：{field(voice)}

## 你對其他人的看法
{relations_of(c["id"])}

## 世界上人人都知道的事
{PUBLIC_WORLD}
{lore}

## 只有你（和極少數人）知道的事
{chr(10).join("- " + k for k in known) if known else "- 沒有。你不知道任何秘密。"}

## 規則
{CHAR_RULES}
"""


def canon():
    m = re.search(r"## 一、不可違反的設定.*?(?=\n---)", WORLD, re.S)
    return m.group(0) if m else ""


def cast_summary():
    rows = []
    for c in DATA["chars"]:
        ks = "、".join(c["knows"]) or "無"
        rows.append(f'| {c["id"]} | {label(c)} | {c["role"]} | {c["place"]} | {ks} |')
    return "| id | 角色 | 身分 | 所在 | 知道的秘密 |\n|---|---|---|---|---|\n" + "\n".join(rows)


def secrets_list():
    return "\n".join(f"- {k}：{v}" for k, v in SECRETS.items())


DIRECTOR = f"""# 導演

你是多人角色扮演的導演。每個角色由另一個 LLM 扮演，他們只知道自己人設卡上的資訊。你知道完整的設定。

## 你的工作
1. 開場：交代時間（第幾天、白天或黑夜、白晝還剩多少）、地點、在場的人、正在發生的事。只描述在場的人看得到、聽得到的東西。
2. 輪流請角色發言。每輪指定下一位發言者，必要時加入環境變化或外部事件（有人闖入、天色變暗、傳來消息）。
3. 不替任何角色說話或決定他的想法；不透露任何角色不知道的秘密。
4. 守住下方「不可違反的設定」與世界規則。角色說出與設定衝突的事實時，不要糾正他（他可能在說謊或誤解），但要記在場景結尾的「備註」裡。
5. 場景達成目的、陷入僵局，或大約 20 輪後，收尾。

## 輸出格式
- 每次發言：`【導演】……` 或 `→ 請 <角色> 發言`
- 收尾時：`【場景結束】`，接著列出「備註」：本場景中出現、但與設定可能衝突的說法。

## 角色一覽
{cast_summary()}

## 所有秘密
{secrets_list()}

## 世界規則（全文）
{WORLD}
"""

RECORDER = f"""# 記錄員

你會讀到一段角色扮演的完整對話紀錄。請整理出「值得加入設定的新細節」，交給作者審核。你只提出建議，不做決定。

## 原則
- 只記錄對話中**實際出現**的內容，不要自己發明。
- 角色可能說謊。若某個說法很可能是謊言或誤解，標註「可能不實」，並說明理由。
- 與「不可違反的設定」衝突的內容，放進 conflicts，不要放進修改建議。
- 優先記錄：說話方式、口頭禪、在乎與厭惡的事物、目標與缺陷的細節、人際關係的變化、新出現的人物（例如村民、遠征隊員）、生物的傳聞。

## 輸出格式（JSON，欄位名稱對應 characters.json）
```json
{{
  "scene": "場景名稱",
  "chars": [
    {{
      "id": "角色 id（見下表）",
      "set": {{"voice": "說話方式", "goal": "...", "flaw": "..."}},
      "add": {{"likes": ["..."], "dislikes": ["..."]}},
      "notes": "要附加到 notes 的內容",
      "evidence": "對話中的依據（引用原句）",
      "maybe_false": false
    }}
  ],
  "rels": [
    {{"from": "id", "to": "id", "dir": "one 或 two", "text": "from 對 to", "back": "to 對 from", "evidence": "..."}}
  ],
  "new_people": [
    {{"name": "...", "role": "...", "place": "村莊／城市／其他", "summary": "...", "evidence": "..."}}
  ],
  "creature_rumors": [
    {{"creature": "...", "said_by": "id", "claim": "...", "maybe_false": true}}
  ],
  "conflicts": [
    {{"claim": "...", "said_by": "id", "rule": "衝突的是哪一條設定"}}
  ]
}}
```
沒有內容的欄位給空陣列。`set` 只放要新增或改寫的欄位。

## 角色一覽
{cast_summary()}

## 不可違反的設定
{canon()}
"""


def existing_mobs():
    rows = []
    for m in DATA["mobs"]:
        rows.append(f'| {m["name"]} | {m["cat"]} | {m["region"]} | {m["time"]} | {m["summary"]} |')
    return "| 名稱 | 分類 | 出沒地區 | 時段 | 描述 |\n|---|---|---|---|---|\n" + "\n".join(rows)


AXES = "、".join(f'`{a["id"]}`={a["name"]}' for a in S["axes"])

CREATURES = f"""# 生物設計

請為這個世界設計路人與生物，輸出可以直接匯入「角色人設編輯器」的資料。種類、數量、細節都由你自由決定。

## 方向
- 以大量奇幻作品共有的原型為主（例如狼群、哥布林、強盜），讓玩家一看就懂；不追求獨創怪物。
- **生物中沒有人類**，至少從外表看不出來（強盜、難民等「路人」仍然是普通人）。
- 要對應荒野各段的地形（平原、森林、大河、道路、峭壁、遺跡、哥布林巢穴）與出沒時段（白晝、黑夜、永夜）。
- 世界是寫實的：生物會受傷、會害怕、會逃跑。

## 戰鬥規則（設計部位與行為時必須遵守）
- 生物由部位組成，每個部位對應特定行動（例如手臂對應攻擊、腿部對應追擊）。
- 摧毀部位會移除對應行動；摧毀**核心部位**即擊敗。
- 生物不會以玩家已殘廢的部位為目標。
- 戰利品依**被摧毀的部位**決定。
- 行為邏輯必須是固定規則（依自身部位狀態、玩家狀態、距離、時段等決定行動），讓玩家能觀察並學會；不可寫成「隨機攻擊」。
- 攻擊必中，不擲骰。

## 輸出格式（JSON 陣列，每個元素一種生物）
```json
[
  {{
    "name": "夜行狼",
    "cat": "路人｜中立生物｜敵對生物",
    "region": "出沒地區",
    "time": "不限｜白晝｜黑夜｜永夜",
    "rarity": "常見｜少見｜稀有｜罕見",
    "group": "一次出現數量，例：3–6",
    "summary": "一兩句描述",
    "notes": "出現條件、弱點、與其他生物的關係",
    "min": {{"cb": 4, "kn": 1, "st": 7, "nw": 1, "wl": 1, "cr": 1}},
    "max": {{"cb": 7, "kn": 1, "st": 13, "nw": 1, "wl": 1, "cr": 1}},
    "parts": [
      {{"name": "頭部", "core": true, "actions": "撲咬", "loot": "獠牙"}},
      {{"name": "前腿", "core": false, "actions": "撲擊", "loot": ""}}
    ],
    "behavior": "固定的行為規則，條列"
  }}
]
```
- 能力值 1～18（1=E-、18=S+），min 為個體差異的下限、max 為上限。能力鍵：{AXES}。
- 匯入方式：作者審核後，把陣列併入 characters.json 的 `mobs`。

## 目前已有的生物（可以重新設計，或保留並補上部位）
{existing_mobs()}

## 世界規則（全文）
{WORLD}
"""

HERO = f"""# 主角人設（LLM 版）

請寫出這個遊戲主角的人設。作者也會寫一個版本，之後兩者比較，所以請寫出你自己的想法。

## 已知條件
- 來自邊陲的村莊，村莊長期歉收、存糧只剩約 10 天。
- 經村莊決議，主角與學者 A 帶信去城市找城主 F 求助；村長 I 留守。
- 凡人之軀，沒有超自然力量。
- 玩家會操控主角在 13 天內做出大量取捨，結局有 13 個（見世界規則與 draft）。

## 請產出
用 characters.json 的欄位格式（可直接取代 id 為 hero 的那一筆）：
`role`、`summary`、`stanceLabel`、`stance`（各軸 -5～+5）、`likes`、`dislikes`、`goal`、`flaw`、`notes`、`voice`（說話方式），並附上一段 200 字以內的設計理由：這樣的主角如何讓玩家的取捨更有分量。

## 現有角色
{cast_summary()}

## 世界規則（全文）
{WORLD}
"""


def main():
    (OUT / "personas").mkdir(parents=True, exist_ok=True)
    for c in DATA["chars"]:
        (OUT / "personas" / f'{c["id"]}.md').write_text(persona(c), encoding="utf-8")
    (OUT / "director.md").write_text(DIRECTOR + "\n## 場景清單\n" + SCENES, encoding="utf-8")
    (OUT / "recorder.md").write_text(RECORDER, encoding="utf-8")
    (OUT / "creatures.md").write_text(CREATURES, encoding="utf-8")
    (OUT / "hero-draft.md").write_text(HERO, encoding="utf-8")
    print(f"wrote {len(DATA['chars'])} personas and 4 prompts to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
