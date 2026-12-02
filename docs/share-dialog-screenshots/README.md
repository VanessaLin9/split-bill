# 分享連結畫面截圖

實測環境：macOS Playwright Chromium，CSS 視窗 375×667，`deviceScaleFactor=2`。以本機開發伺服器掛上 ShareDialog 預覽（mock 邀請資料，不必登入 Firebase）。連結網址會顯示本機 origin，正式環境會是網站網址。真實 iPhone 與登入後的雲端旅程未在這些截圖中實拍，建議合併前用手機開預覽再看一次。

- `375-before-link-zh.png`：尚未建立連結。可編輯／唯讀卡片有說明，「建立連結」是標題列右側的主按鈕，「關閉」在右上角。
- `375-after-link-zh.png`：已建立可編輯連結。大顆「複製連結」，下方是「撤銷連結」「重新產生連結」，並說明撤銷不會把已加入的成員踢掉。唯讀卡片需往下捲才看得到完整內容。
- `375-after-copy-zh.png`：按下複製後，按鈕上變成「✓ 已複製」。
- `375-revoke-confirm-zh.png`：按下撤銷後會先跳出確認，說明已加入的成員不受影響。
