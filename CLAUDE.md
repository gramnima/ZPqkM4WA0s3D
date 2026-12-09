# 專案規則

- 標點符號一律用英文的 `/ ( ) , . : ; ? !`,不用對應的全形符號(U+FF0F, U+FF08, U+FF09, U+FF0C, U+3002, U+FF1A, U+FF1B, U+FF1F, U+FF01).這適用於所有檔案:文件、settings.json、編輯器、場景、劇本、角色提示與 scene.py 的輸出.
- 「」引號與、頓號照舊.

# 資料來源與同步

- `settings.json` 是世界觀、秘密、角色、生物的唯一資料來源.其他文件需要這些資料時,指向 settings.json 的 id(例如秘密 `s3`),或用 `<!-- sync:名稱 -->…<!-- /sync -->` 區塊,不要再手抄一份.
- 同步區塊由 `python sync.py` 產生,不要手改;可用的區塊與用法見 sync.py 開頭.`worldview.md` 整份都是 settings.json 的唯讀總覽.
- sync.py 會自動執行:編輯器存檔(`editor` 預覽,editor_server.py)、Claude 的每次 Edit/Write(.claude/settings.json hook)、git commit 前(.githooks/pre-commit,只檢查).
