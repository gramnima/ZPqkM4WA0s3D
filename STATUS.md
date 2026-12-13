# STATUS

跨 session 人機交接文件 (上限約 80 行). 僅保留當前狀態, 待辦清單, 已知債與關鍵決策, 不記錄歷史流水帳.

## 1. 目前階段 (Current Stage)

- `draft.md` v1.0 (Game Design Draft) 已完成.
- 下一里程碑: 完成 v1.1 規格定稿 (數值公式層 Math Spec 與資料結構層 Schema, 見 `draft.md` 第 11 節). 目前尚未進入程式實作.

## 2. 進行中與待辦清單 (Active Backlog)

1. 定義數值公式層 (Math Spec, 公式獨立抽離, 不寫死於流程邏輯):
   - 五元聯動結算公式 (`基礎數值 + 裝備 + 技能 + 部位 + 精力`).
   - 部位連續線性縮放曲線與精力軟性衰退曲線.
   - `lucky` 介入點與 `max_weight` 計算方式.
   - 雙向撤退機率檢定公式與 CTB 同速平手判定 (Tie-breaker).
2. 定義資料結構層 (Schema):
   - `entity`, `part`, `item`, `skill`, `node` / `edge`, `combat_state` 系統資料模型.
3. 定義跨 repo 資料匯出契約:
   - 規劃如何從 `script-editor/data/world.json` 單向匯出至 `ZPqkM4WA0s3D/data/`.
4. 補齊運營細則與內容層規格:
   - 逐小時 `找物資` / `休息` 遭遇與收穫機率模型, 節點留存敵方單位移動/重置規則.
   - 跨段修復道具與 NPC 服務清單, 開局選項表, 通膨曲線與日夜時長演變公式.

## 3. 已知架構債 (Known Debt)

- 目前 `ZPqkM4WA0s3D` 內無程式碼債 (已清除 2026-12-12 原型檔).

## 4. 關鍵架構決策紀錄 (ADR-lite)

- `2026-12-13` | 維持 `ZPqkM4WA0s3D` 與 `script-editor` 為兩個獨立 repo | 原因: 讓 `script-editor` 保持獨立工具邊界, 僅透過明確的單向匯出契約向遊戲端提供世界資料.
- `2026-12-13` | 清除 `2026-12-12` 原型檔 (`index.html`, `engine.js`, `ui.js` 等) 與失效的 `.githooks/pre-commit` | 原因: 原型採用全域可變 `state` 且引擎內大量硬編碼 ID; 決定先定稿 v1.1 規格與架構邊界後再重建.
- `2026-12-13` | 不建立單元測試或建置閘門, 改以 `pnpm test` 執行靜態架構邊界檢查 | 原因: 人類重心放在防止架構腐化, 透過 `ARCHITECTURE.md`, 寫碼前架構提案與 `pnpm test` (依賴方向, 環境隔離, 行數上限, ASCII 標點) 控管品質.
- `2026-12-14` | 數值公式單獨抽離不寫死 | 原因: 方便獨立調整與替換平衡公式, 避免散落在系統流程中.
