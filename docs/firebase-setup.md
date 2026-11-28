# Firebase 設定指南（選用）

不設定 Firebase 也能使用全部本機記帳功能。四個必要設定任一為空時，程式不初始化 Firebase、不顯示登入按鈕，資料仍儲存在瀏覽器的 `split-bill:v3`。登入僅支援 Google；本階段沒有共編、邀請或分享權限。

## 1. 建立免費專案與 Web 應用程式

1. 在瀏覽器開啟 [Firebase Console](https://console.firebase.google.com/)，使用 Google 帳號登入。
2. 按「新增專案」，輸入名稱，依畫面建立專案。選擇 **Spark（免費）** 方案即可；Google Analytics 可不啟用。不需要升級付費方案。
3. 在「專案總覽」點選 Web 圖示 `</>`，輸入應用程式暱稱，按「註冊應用程式」。不需勾選 Firebase Hosting。
4. 在畫面上的 `firebaseConfig` 找到六個值；日後可在「專案設定 → 一般 → 你的應用程式」再次查看：

| Firebase 欄位 | 本機環境變數／GitHub secret 名稱 |
| --- | --- |
| apiKey | VITE_FIREBASE_API_KEY |
| authDomain | VITE_FIREBASE_AUTH_DOMAIN |
| projectId | VITE_FIREBASE_PROJECT_ID |
| appId | VITE_FIREBASE_APP_ID |
| storageBucket（選填） | VITE_FIREBASE_STORAGE_BUCKET |
| messagingSenderId（選填） | VITE_FIREBASE_MESSAGING_SENDER_ID |

前四個值必填，後兩個可留空。Web `apiKey` 不是秘密，建置後會出現在公開的 JavaScript 中。資料安全依靠 Firestore Rules 限制擁有者存取，並配合 Authentication 的 authorized domains 設定；不要把伺服器私鑰或服務帳戶 JSON 放入 Vite 變數。

## 2. 啟用 Google 登入

1. 在左側「建構 → Authentication」按「開始使用」。
2. 開啟「Sign-in method／登入方式」，選 Google、啟用，選擇專案支援電子郵件，儲存。
3. 到「Authentication → Settings → Authorized domains」新增 **`vanessalin9.github.io`**，只填網域，不含 `https://` 或 `/split-bill/`。
4. 確認 `localhost` 已存在；它過去預設就會列入，但較新的專案可能不會自動加入，若找不到請手動新增，以便本機測試。若將來使用自訂網域，也需在這裡加入。

## 3. 建立 Firestore 並部署規則

1. 到「建構 → Firestore Database」，按「建立資料庫」，使用預設資料庫 `(default)`。
2. 選擇 **production mode／正式版模式**。選擇適合使用者的區域，例如台灣的 **asia-east1**；資料庫建立後不能直接更改區域。
3. 部署本專案根目錄的 `firestore.rules`，二選一：
   - **Console**：Firestore Database → Rules／規則，完整貼上 `firestore.rules` 內容，按「發布」。
   - **CLI**：在自己的電腦安裝 Firebase CLI，於專案根目錄執行以下指令（首次需瀏覽器登入）：

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules
```

`firebase use --add` 請選剛建立的專案；也可使用 `firebase deploy --only firestore:rules --project 你的projectId`。本 repo 的 `firebase.json` 僅設定 Firestore，沒有 Hosting 設定；`firestore.indexes.json` 目前為空，擁有者查詢使用單一欄位索引。

規則只允許登入者存取自己的 `users/{uid}`、自己擁有的旅程與其 members／expenses；禁止更改 ownerUid，其餘路徑全部拒絕。memberUids 目前只保留擴充用途，不會給其他人讀寫權限。

## 4. 本機開發

1. 複製根目錄 `.env.example` 為 `.env.local`。
2. 填入上一節的設定，不要加上 JavaScript 物件語法。例如 `VITE_FIREBASE_PROJECT_ID=你的projectId`。
3. 執行 `npm run dev`，或重新啟動已在執行的 Vite。環境變數是在啟動／建置時讀取。
4. `.env.local` 受 `*.local` 忽略規則保護，請勿提交實際設定；空白的 `.env.example` 會納入版本控制。

## 5. GitHub Pages 部署設定

1. 開啟 GitHub repo → **Settings → Secrets and variables → Actions**。
2. 按 **New repository secret**，逐筆建立以下六個名稱（值分別取自 Firebase Web 設定）：
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
3. 後兩個若沒有值可省略。前四個必須都有值才會顯示登入功能。
4. 重新觸發 GitHub Actions 部署；新增 secret 不會改變既有 build。Build 步驟會注入這些設定，Pages 仍部署至 `/split-bill/`，不需要更改原本流程。

## 6. 驗證登入、資料與離線行為

1. 未設定環境變數啟動：確認沒有登入按鈕，新增花費、重整後資料仍存在。
2. 完整設定後，用 Google 登入。若本機有資料，依對話框選擇上傳或保留；有相同旅程 ID 時可使用雲端、以本機覆寫，或另存新旅程。
3. 新增成員／花費、修改旅程名稱、更新匯率，等待「已同步」。到 Firestore 的 Data 頁面確認 `users/{uid}`、`trips/{tripId}` 與 members、expenses 子集合。
4. 使用「我的旅程」切換並新增旅程；登出後應回到原本本機旅程。登入不會改寫或刪除 `split-bill:v3`。
5. 登入後尚未啟用雲端旅程時，仍為本機模式，編輯持續儲存在 `split-bill:v3`。選「稍後再說」會在本次登入期間暫停同步，狀態維持本機模式，不需重試或重新登入即可繼續本機編輯；登出、重整後仍保留這些編輯。選擇上傳時會使用當下的本機資料；啟用雲端旅程後才切換寫入來源，並在記憶體保留當時的本機旅程，供登出時還原。
6. 開啟瀏覽器開發工具的 Network → Offline，編輯既有雲端旅程。狀態會顯示離線／同步中；恢復連線後應繼續同步，也可按「重試」。雲端鏡像使用 `split-bill:cloud:<uid>:<tripId>`，含 pending 標記；尚未完成的編輯下次登入仍優先保留。Firestore 也啟用 IndexedDB 多分頁持久快取。不要清除網站資料，否則會移除尚未上傳的編輯。
7. SDK 寫入的 Promise 要等伺服器確認才完成；暫時斷線可能維持「同步中」，pending 鏡像會保留。主文件固定為第一批的第一個操作，與有變更的子文件寫入及已移除子文件的刪除一起計算；總計不超過 500 個操作時，以單一批次原子寫入。超過 500 個操作的旅程會分成多批，不具跨批次原子性。部分失敗時可能短暫顯示部分資料，pending 鏡像會保留以供重試；重試會重新讀取伺服器子文件 ID、寫入完整鏡像並刪除已移除的子文件。
8. 本階段不監聽其他裝置的即時變更；登入與切換時讀取一次。避免同時在多裝置編輯同一旅程，最後寫入者可能覆蓋先前版本。這不是 Phase 3 共編。

## 7. 排解問題與規則檢查

- **彈出視窗被擋**：程式會改用 redirect；允許網站彈出視窗後再試。某些瀏覽器的跨站儲存限制也會影響 redirect，建議改用允許彈出視窗的瀏覽器重試。只有 popup blocked／不支援環境會 fallback，使用者自行關閉不會強制 redirect。
- **`auth/unauthorized-domain`**：檢查 Authentication → Settings → Authorized domains，加入目前網域（GitHub Pages 為 `vanessalin9.github.io`，本機為 `localhost`）。
- **`permission-denied`**：確認已登入、Firebase 設定對應正確專案、規則已發布，且旅程 ownerUid 為目前登入者的 uid。不要把規則改成公開讀寫來排錯。
- **看不到登入按鈕**：檢查四個必要變數都有非空值，重新啟動 dev server 或重新建置部署。
- **持續離線／同步失敗**：檢查網路與狀態中的錯誤代碼，恢復連線後重試。IndexedDB 被限制或無痕模式儲存空間不足時，請使用一般瀏覽模式。localStorage 寫入失敗會顯示錯誤；恢復儲存空間後先保留頁面再重試。
- **安全規則驗證**：執行 `npm run test:rules`，透過 Firebase CLI 啟動 Firestore Emulator，使用 `tests/emulator/rules.emulator.mjs` 驗證實際授權行為；需要 Java 11+，不需 Firebase 登入或建立 Firebase 專案。子集合的 create／update 規則使用 `getAfter()` 檢查同一批次完成後的主文件擁有者，因此新旅程與子集合可以一起原子建立；read／delete 仍使用 `get()`。也可在 Firebase Console 的 Rules Playground 以已驗證 uid A／B 測試：A 建立 ownerUid=A 成功；未登入及 B 讀寫 A 的旅程／子集合失敗；A 更改 ownerUid 失敗；A 操作自己的 users/A 成功、users/B 失敗；未定義路徑失敗。一般 `npm test` 的規則字串檢查僅作為補充，實際授權由 Emulator 測試驗證。

未來可以將前端搬到 Firebase Hosting，並把新網域加入 authorized domains；目前仍沿用 GitHub Pages，無需現在搬遷。
