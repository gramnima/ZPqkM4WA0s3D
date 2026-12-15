# ARCHITECTURE

本文件定義專案的硬性架構邊界, 依賴方向與人機編輯分區. 所有程式設計與重構必須遵守此處規則.

## 1. 跨 Repo 契約 (Repo Boundary)

- `script-editor` 為獨立 repo, 持有並維護 `data/world.json` (人類透過 `cast serve` 編輯, agent 僅透過 `node bin/cast.js` CLI 操作).
- 本 repo (`ZPqkM4WA0s3D`) 只透過 `data/` 下的單向匯出生成檔接收世界資料. 該生成檔必須在檔頭標記 `GENERATED - DO NOT EDIT`, 人類與 agent 皆不得手動編輯.
- `world.json` 內的六維屬性 (`cb / kn / st / nw / wl / cr`) 僅供敘事與劇情參考, 嚴禁進入系統層數值計算公式.

## 2. 目標分層與單向依賴圖 (DAG)

依賴方向嚴格單向, 禁止反向或循環匯入:

```text
data/  ->  core/  ->  systems/  ->  ui/
```

各層職責如下:

- `data/` (資料與參數層):
  - 存放由 `world.json` 匯出的世界快照生成檔, 宣告式內容/物品/開局/事件資料表, 以及 `UPPER_SNAKE_CASE` 平衡常數.
  - 此層為人類調整數值與內容的主要區域, 禁止包含流程控制或規則運算邏輯.
- `core/` (純規則與數學原語層):
  - 實作系統基礎數學與狀態原語: 全域時間推進, 精力條與軟性懲罰曲線, 部位連續耐久與四段棘輪鎖血, 五元聯動結算, 確定性 RNG.
  - 僅依賴 `data/` (或純參數傳入); 嚴禁存取 `window`, `document`, `localStorage` 等瀏覽器環境物件.
- `systems/` (巨觀動詞與子系統層):
  - 對應 `draft.md` 定義之遊戲動詞與子系統: 地圖與跨邊移動, 休息 (`1 hr` 步進), 找物資 (`1 hr` 步進), 交易, 物品與部位掛載裝備, 回合制戰鬥 (CTB 行動條與雙向撤退), 敘事與事件排程.
  - 僅依賴 `core/` 與 `data/`, 不可引用 `ui/`.
- `ui/` (介面與配接層):
  - 負責畫面渲染, VN 劇情播放與已讀快轉, 本機存檔讀寫配接, 使用者輸入派發.
  - 不可計算遊戲規則, 亦不可繞過對應模組直接改寫 `state`.

注意: `data/`, `core/`, `systems/`, `ui/` 為目標目錄結構; 在 `draft.md` v1.1 (數值公式層與資料結構層) 定稿前, 不得提前建立實作程式碼.

## 3. 硬性架構不變量 (Hard Invariants)

1. 禁止隱式全域共享:
   - 嚴禁使用 `<script>` 全域可變 `state` 共享狀態; 一律使用顯式 ES module (`import` / `export`) 宣告依賴.
2. 資料與程式分離:
   - `core/` 與 `systems/` 內禁止出現任何硬編碼的具體地點名稱, 角色 ID, 道具 ID 或開局 ID (例如 `"大河"`, `"guard"`, `"森林"`).
   - 所有特殊地形, 單向通行, 起始條件與生態行為, 一律透過資料欄位或 `tags` 驅動.
3. 單一狀態所有權 (Single State Owner):
   - 執行期 `state` 的每一個頂層欄位只允許指定一個 owner 模組寫入; 其他模組只能唯讀存取或呼叫 owner 暴露的操作函式.
4. 單檔規模與職責上限:
   - 單一檔案上限約 300-400 行, 且必須能用一句話明確定義其職責.
   - 若新功能不符合既有檔案的那一句話職責, 或會讓檔案超出上限, 必須先拆分或重構, 再實作新功能.
5. 公式獨立抽離 (No Hardcoded Formulas):
   - 數值結算, 衰減曲線, 機率檢定等公式一律集中抽離於獨立公式層/設定, 禁止散落寫死在 `systems/` 流程邏輯內.

## 4. 人類與 Agent 編輯分區

- 人類主導區: `draft.md` 設計規格, `script-editor/data/world.json` (經由 `cast serve`), `data/` 內的平衡常數與內容設定表.
- 程式生成區: 匯出的世界資料生成檔 (雙方皆禁止手改).
- 架構受控區: `core/`, `systems/`, `ui/` (所有非單行修改前須先通過架構提案審查).

## 5. 地圖匯入契約

`world_data.regions` 持有 `id`, `description`, `traversal`. `world_data.routes` 持有 `id`, `from`, `to`, `dist`, `note`. 兩個耗時欄位為非負數字字串或 `{{id}}`, 由 `numbers` 解析. 世界檔不保存單局節點. 規劃由 `systems/map.js` 唯一寫入 `state.map` (當局拓撲, 出入口與位置), 生成規則依參數與種子運作, 不依賴具體區域名稱. 無需調整分層.
