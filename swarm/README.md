# LLM swarm 素材

用多個 LLM 扮演角色互相對話，替人設、村民、生物長出細節。這裡的檔案與使用的模型或工具無關，貼進任何多代理工具都能用。

## 檔案

| 檔案 | 給誰 | 說明 |
|------|------|------|
| `out/personas/<id>.md` | 每個角色各一個 LLM | 人設卡，**只含該角色知道的資訊** |
| `out/director.md` | 導演 | 完整設定、所有秘密、場景清單；負責開場、點名、加入事件、收尾 |
| `out/recorder.md` | 記錄員 | 讀對話紀錄，輸出對應 characters.json 的修改建議（JSON） |
| `out/creatures.md` | 單一 LLM | 設計生物（含部位與行為邏輯），輸出可併入 `mobs` 的 JSON |
| `out/hero-draft.md` | 單一 LLM | 寫出主角人設的 LLM 版，之後與作者版比較 |
| `scenes.md` | 作者 | 場景清單（手寫，可自由增刪） |
| `build.py` | 作者 | 從 characters.json 與 world-rules.md 重新產生 `out/` |

## 流程

1. **先跑 `hero-draft.md`**，把產出的主角人設填進 characters.json（或用編輯器），再執行 `python swarm/build.py`。
2. **跑場景**：導演 + 該場景在場角色的人設卡。導演開場、輪流點名，約 20 輪收尾。
3. **整理**：把對話紀錄交給記錄員，得到修改建議。
4. **審核**：作者逐項決定要不要收，用編輯器或直接改 characters.json。記錄員的建議不要直接覆蓋正式資料。
5. **重新產生**：設定變了就再執行一次 `build.py`，下一個場景用新的人設卡。

生物設計（`creatures.md`）可以獨立進行；產出審核後併入 characters.json 的 `mobs`，再用編輯器打開檢查。

## 注意

- 人設卡的「說話方式」（`voice`）目前都是空的，LLM 會自行決定。作者先填幾句方向，角色的聲音會更穩定。
- 「導演扮演」的人物（難民、遠征隊員、村民）會由記錄員整理成 `new_people`，由作者決定是否成為正式角色。
- 秘密的過濾依據是 characters.json 每個角色的 `knows`；新增秘密後要記得勾選誰知道。
