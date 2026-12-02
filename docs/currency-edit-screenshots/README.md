# 上傳幣別選擇 / 明細編輯彈窗 手機截圖

截圖尺寸：375×667、390×844（2x）。

- `*-log-edit-icon-zh.png`：明細頁，每筆花費右上角多了「編輯」鉛筆圖示（本機模式，可編輯）。
- `*-edit-popup-zh.png`：點編輯圖示後的彈窗（項目說明、付款人、幣別、金額、分帳成員；內容可捲動，儲存／取消固定在底部）。
- `*-edit-popup-currency-changed-zh.png`：把 ₩15,000 改成 USD 12 的狀態。
- `*-log-after-save-zh.png`：儲存後，卡片顯示 US$12.00 與約合台幣（官方匯率重算）。
- `*-upload-currency-zh.png` / `375-upload-currency-krw-zh.png` / `375-upload-currency-en.png`：上傳前的「確認上傳幣別」步驟（幣別摘要＋主要幣別選單）。

說明：編輯彈窗截圖來自真實 App（本機模式，種入測試資料）。上傳步驟需要 Google 登入才會出現，截圖是用同一個 `SyncDialog` 元件、以模擬的上傳資料單獨渲染；實際登入上傳流程以單元測試覆蓋（`tests/cloudSync.test.js`、`tests/upload-currency-ui.test.js`），尚未用真實 Google 帳號手動驗證。
