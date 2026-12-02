# 手機版導覽截圖

實測環境：macOS Playwright Chromium，CSS 視窗 375×667 與 390×844，`deviceScaleFactor=2`。以本機開發伺服器 `npm run dev` 開啟，未登入（畫面上的「登入」是因為此機有 `.env.local`）。真實 iPhone 鍵盤、登入後五個分頁、外幣「約合 NT$」與 viewer 權限未在這些截圖中實拍，見 PR 說明。

- `375-log-zh.png` / `390-log-zh.png`：記帳首屏（金額與幣別在第一屏）
- `375-log-en.png`：英文記帳首屏
- `375-trip-menu-zh.png` / `390-trip-menu-zh.png`：點旅程名稱後的「我的旅遊」選單
- `390-settings-zh.png`：設定選單（語言切換）
- `375-settlement-zh.png`：結算分頁（總花費已從頂列移走）
- `375-log-focused.png`：金額欄位聚焦（桌面瀏覽器，沒有系統手機鍵盤）
