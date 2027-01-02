# 重新設計 2/4 截圖

實測環境：macOS 上的 Chromium。桌面 1280×900、窄桌面 1024×900、手機 390×844。以本機開發伺服器開啟，未登入後改用本機版本。只用測試資料。

日夜配色是用瀏覽器模擬 `prefers-color-scheme`，沒有改系統設定。

- `before-*`：`feat/redesign`（`a404b38`，已含 PR #22）修改前，3 人測試旅程
- `after-desktop-light.png`、`after-desktop-dark.png`：修改後的 3 人帳本
- `after-desktop-light-ten-members.png`、`after-desktop-light-ten-members-scrolled.png`：10 人、長名字、表情符號名字、很大的金額
- `after-desktop-1024-*.png`：1024px，左側清單收合
- `after-mobile-*.png`：手機版面這張沒改，附上是為了確認入口還在

修改前桌面是三欄面板；修改後才是帳本。

## 沒有在這次截圖裡實拍的項目

- 真實手機、系統設定切換日夜
- 登入後的雲端旅程、分享、帳號成員、刪除雲端旅程
- 同步失敗重試、唯讀雲端旅程、沒有匯率
- 管理員的雲端使用者入口、旅程數上限提示
- 編輯中被其他人刪掉同一筆（程式有處理，瀏覽器沒模擬雙人同步）
- 只用鍵盤從項目填到按下「新增」（欄位支援 Enter，這次是用滑鼠送出）
