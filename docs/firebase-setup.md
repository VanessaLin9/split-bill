# Firebase 設定指南（選用）

不設定 Firebase 也能使用全部本機記帳功能。四個必要設定任一為空時，程式不初始化 Firebase、不顯示登入按鈕，資料仍儲存在瀏覽器的 `split-bill:v3`。登入僅支援 Google；設定後可使用邀請連結、擁有者／編輯者／唯讀權限與即時共編。Firebase SDK 與分享對話框皆延遲載入。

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

前四個值必填，後兩個可留空。Web `apiKey` 不是秘密，建置後會出現在公開的 JavaScript 中。資料安全依靠 Firestore Rules 限制成員存取與角色權限，並配合 Authentication 的 authorized domains 設定；不要把伺服器私鑰或服務帳戶 JSON 放入 Vite 變數。

## 2. 啟用 Google 登入

1. 在左側「建構 → Authentication」按「開始使用」。
2. 開啟「Sign-in method／登入方式」，選 Google、啟用，選擇專案支援電子郵件，儲存。
3. 到「Authentication → Settings → Authorized domains」新增 **`vanessalin9.github.io`**，只填網域，不含 `https://` 或 `/split-bill/`。
4. 確認 `localhost` 已存在；它過去預設就會列入，但較新的專案可能不會自動加入，若找不到請手動新增，以便本機測試。若將來使用自訂網域，也需在這裡加入。

## 3. 建立 Firestore 並部署規則

1. 到「建構 → Firestore Database」，按「建立資料庫」，使用預設資料庫 `(default)`。
2. 選擇 **production mode／正式版模式**。選擇適合使用者的區域，例如台灣的 **asia-east1**；資料庫建立後不能直接更改區域。
3. **Phase 3 follow-up #2 的邀請到期規則再次改變（含先前認領與編輯者邀請規則），即使已發布過 Phase 3，升級時仍必須重新發布本專案根目錄的 `firestore.rules`**，二選一：
   - **Console**：Firestore Database → Rules／規則，完整貼上 `firestore.rules` 內容，按「發布」。
   - **CLI**：在自己的電腦安裝 Firebase CLI，於專案根目錄執行以下指令（首次需瀏覽器登入）：

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules
```

`firebase use --add` 請選剛建立的專案；也可使用 `firebase deploy --only firestore:rules --project 你的projectId`。本 repo 的 `firebase.json` 僅設定 Firestore，沒有 Hosting 設定；`firestore.indexes.json` 目前為空，旅程列表以 `memberUids` 的 `array-contains` 查詢，使用單一欄位索引。

規則允許登入者存取自己的 `users/{uid}` 及已加入的旅程。`ownerUid` 不可變，擁有者必須留在 `memberUids`，也不放入 `roles`；其他帳號的角色為 editor／viewer。編輯者可寫入旅程內容與分帳資料、建立 editor／viewer 邀請，不能管理帳號成員或刪除旅程。唯讀者可讀取、更新自己的 people 資料、認領／取消自己的認領及離開。未定義路徑一律拒絕。擁有者可列出與管理所有邀請；編輯者只能列出、撤銷及重新產生自己建立的連結，列表使用 `where('createdBy', '==', uid)`。知道 token 的登入者可讀取該邀請。

每筆分帳成員／花費各一份文件，不再寫入順序陣列；成員依數字 `order` 再依 id 排序，花費依 `createdAt` 再依 id 排序。舊 Phase 2 文件仍可載入，使用舊順序陣列作為回退。帳號公開資料放在 `people/{uid}`，只含 displayName、photoURL、joinedAt；分帳成員和登入帳號預設分開，可選擇透過認領連結。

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

## 6. 驗證登入、分享、共編與離線行為

1. 未設定環境變數啟動：確認沒有登入按鈕，新增花費、重整後資料仍存在。若開啟邀請連結，會說明此網站尚未設定雲端功能。
2. 完整設定後，用 Google 登入。若本機有資料，依對話框選擇上傳或保留；相同 ID 的雲端旅程只有自己擁有時才提供覆寫選項，共享旅程僅可開啟雲端或另存新旅程。覆寫會用本機內容差異更新雲端。
3. 新增成員／花費、修改名稱、更新匯率，等待「已同步」。到 Firestore 的 Data 頁面確認 `users/{uid}`、`trips/{tripId}` 與 members、expenses、people 子集合。登入與雲端編輯不會改寫原本的 `split-bill:v3`。
4. 擁有者或編輯者按「分享旅程」，建立可編輯或唯讀連結；唯讀者沒有分享入口。編輯者只看到自己的連結，擁有者看到所有連結及其他建立者的帳號名稱。每個連結可單獨撤銷；重新產生會撤銷該角色目前可管理的有效連結（編輯者僅自己的；擁有者全部），再建立新連結。`createdBy` 必須是建立者本人 uid，不能建立 owner 連結。撤銷只更新 `{ revoked: true }`；只有擁有者可以刪除邀請文件或撤銷／重新產生其他人的連結。使用第二個 Google 帳號，在另一個瀏覽器或另一個 profile 開啟連結並登入，確認旅程名稱與權限後加入。請確認**邀請連結所在 host** 已列在 Authorized domains：正式站 `vanessalin9.github.io`、開發站 `localhost`（不是只設定 Firebase 的 authDomain）。
5. 在兩個帳號各新增不同花費，應即時出現在另一邊。帳號成員面板可由擁有者調整 editor／viewer、確認後移除帳號；非擁有者可確認離開。唯讀者會看到唯讀提示，不能新增、刪除、改名或持久寫入匯率，但仍可認領分帳成員。擁有者不能離開，可確認刪除整個雲端旅程。
6. 旅程列表和目前旅程（主文件、分帳成員、花費、帳號資料）都透過 `onSnapshot` 即時監聽，切換／登出時取消訂閱。收到移除／刪除通知後，顯示提示並切到其他雲端旅程，沒有其他旅程就回到原本本機資料，不自動建立新旅程。
7. 邀請 hash 格式為 `/split-bill/#join=<tripId>.<token>`，不會隨 HTTP 請求送到主機。待加入資訊暫存於 sessionStorage，Google redirect 返回後仍可確認加入；處理時移除網址 hash。加入中的登入不會跳出本機上傳提示，本機資料保留不動；稍後仍可從旅程列選「將本機上傳為新旅程」。
8. 啟用雲端前仍是本機模式，編輯存入 `split-bill:v3`。「稍後再說」維持本機模式；切換至雲端後在記憶體保留當時本機旅程，登出時還原。
9. 用開發工具 Network → Offline 編輯已快取的雲端旅程；UI 不等待伺服器確認，Firestore 使用 IndexedDB 多分頁持久快取排隊，狀態顯示離線／同步中，恢復連線後繼續送出。首次開啟未快取的旅程或邀請仍需要連線。`split-bill:cloud:*` 與 `cloud-index` 的 Phase 2 待送鏡像／重試機制已移除，僅保留帳號選中旅程的 `split-bill:cloud-selected:<uid>`；舊鏡像鍵不再讀寫。不要清除網站資料，否則會移除尚未上傳的離線變更。
10. 每次編輯以最近組合的快照為基準，只寫變動／刪除的列，旅程資訊用欄位更新，編輯者絕不重寫成員權限。一般批次最多 500 個操作；超過時拆批，沒有跨批次原子性，可能短暫顯示部分資料。拒絕的寫入由 Firestore 回滾並顯示錯誤，需依錯誤修正或重新編輯，不會把完整舊快照強制重送。刪除旅程需要連線以完整讀取伺服器子集合，先刪六個子集合（members → claims → expenses → people → joins → invites，每批最多 499），成功後最後刪主文件；中途失敗會保留主文件與剩餘資料，可重試刪除。

### 分帳成員認領

- 雲端旅程的分帳成員列可按「這是我」；包含唯讀者在內的帳號成員皆可為自己認領。每個帳號在同一旅程最多認領一位分帳成員，每位分帳成員最多連結一個帳號；列上顯示該帳號的名稱與頭像。分帳成員和登入帳號預設分開，可選擇透過認領連結。本機模式沒有認領功能。
- 自己可按「取消認領」；擁有者可確認後「清除認領」其他人的連結。認領以同一批次寫入 `claims/{uid} = { memberId, claimedAt }` 與 `members/{memberId}.claimedBy`，取消以同一批次刪除 claim 與 `deleteField()` 清除 claimedBy；分帳成員列已不存在時，只刪 claim。競爭認領失敗會顯示錯誤提示，請依最新狀態重試。
- 一般分帳成員儲存會排除 claimedBy 並用 `{ merge: true }` 寫入；認領狀態不參與內容差異比較，因此並行認領不會被改名／排序寫入覆蓋。
- 離開旅程或被擁有者移除帳號時，會先讀取 claim，並在同一批次清除帳號權限、claim 和分帳成員上的 claimedBy；若該列已刪除，略過列更新。刪除整個旅程則先刪 members，再刪 claims，主文件最後刪除。
- 已參與花費的分帳成員仍不能刪除。沒有花費的已認領成員可以刪除，畫面會先嘗試取消認領；清除失敗仍允許刪列。依規則，編輯者不能取消別人的認領，因此這種刪列可能留下 claim 文件，後續須由該帳號或擁有者清除（`unclaimMember(tripId, uid)` 也支援列已不存在的情況）。退出／移除該帳號或刪除旅程時也會清理。

### 我的帳務

- 設定 Firebase、登入並開啟雲端旅程後，手機會多出第 5 個「我的帳務」分頁，桌面則顯示完整寬度的帳務區塊。需先在成員頁按「這是我」認領分帳成員；未認領時會顯示提示與前往成員頁的按鈕。登出、本機旅程或未設定 Firebase 時不顯示此畫面。
- 認領後可查看自己的總付款、分攤總額、該收／該付淨額、自己付款或參與分攤的花費，以及依既有最終結算計算的「你要付給誰／誰要付給你」。這是唯讀畫面，唯讀者也可使用，不變更 Firestore 或資料模型。取消認領或切換旅程時，手機會回到成員頁。
- 摘要使用儲存的 amountInBase 加總，分攤按每筆金額除以參與人數計算。淨額由未取整的付款減分攤換算，避免取整產生額外欠款。顯示時與結算頁共用幣別及官方匯率，分攤在換算後以相同的 roundShares 邏輯分配最小貨幣單位。每筆花費保持原輸入幣別與 splitAmount 分攤；非台幣下方顯示「約 NT$ …」，採儲存的基準幣金額估算。

### 邀請連結效期

- 擁有者及編輯者建立連結時，可選 **1天／7天／30天／不限期**，預設 **7天**；重新產生使用目前選擇的效期，並依既有權限撤銷舊連結。清單顯示「到期：YYYY/MM/DD HH:mm」（裝置當地時間）或「不限期」；已過期連結變灰、不提供複製，仍可依原權限撤銷或重新產生。已撤銷連結維持收在「已撤銷的連結」。
- `cloudStore.createInvite(id, role, tripName, user, revoke = [], expiresInDays = 7)` 接受 1、7、30 或 null。Firestore 邀請文件僅含 `role, revoked, tripName, createdAt, createdBy, expiresAt`；有限期寫入 Firestore Timestamp，null 表示不限期，沒有 expiresAt 欄位的舊連結同樣不限期。建立時設定效期，編輯者之後只能撤銷，不能更改到期時間。
- `getInvite`／`listInvites` 回傳的 expiresAt 為毫秒數或 null，並提供 expired 布林值；到期時間等於現在也算過期。`getInvite` 過期時回報 `cloud/link-expired`，不存在或撤銷則是 `cloud/invalid-link`。加入批次若遭 permission-denied，會再讀一次邀請以辨識到期競爭。登入後恢復的待加入流程也會顯示「連結已過期，請向邀請人索取新的連結」，僅提供關閉。
- **到期由 Firestore Rules 的 request.time 強制執行**，不只依賴客戶端時鐘；`expiresAt <= request.time` 即拒絕新加入。過期是時間屆滿，撤銷是管理者主動停用，兩者皆不影響既有成員的權限；已加入者仍可透過原連結開啟旅程。這次規則再次更新，請重新發布根目錄的 `firestore.rules`，參考第 3 節。

### 共編與權限限制

- 不同列可同時編輯而互不覆蓋；**同一列同時編輯仍是逐列的最後寫入者勝出**，相同旅程欄位也依最後寫入為準，沒有鎖定或衝突合併 UI。
- 移除帳號**不會使原邀請連結失效**；若仍持有有效連結，該帳號可以再加入。需要撤銷連結，或重新產生同角色連結（擁有者可撤銷該角色全部有效連結；編輯者僅能撤銷自己建立的）。撤銷邀請不會移除已加入者。
- 唯讀者在被移除前仍可看到所有旅程資料；降為唯讀只停止後續寫入，無法收回已看過的資料。被移除後，伺服器會拒絕後續讀寫，UI 收到通知時回退；**已存在該使用者裝置上的快取副本無法遠端抹除**，離線時也無法立即收到撤權通知。共用裝置登出後請自行清除網站資料，但應先確認其他待送變更已同步。
- 本機會禁止刪除已被花費引用的分帳成員，但另一個帳號可能同時新增引用：**並行刪成員／新增花費仍可能留下懸空的成員 id**。規則沒有跨列參照完整性檢查；畫面保留花費並以 id 顯示未知姓名，需要由編輯者手動整理（刪除並重新記帳），不自動刪掉花費。
- 認領提供帳號與分帳姓名的資訊連結及「我的帳務」篩選，不改變花費的 paidBy／sharedWith、權限或結算數學，也不自動分配或改寫記帳資料。

## 7. 排解問題與規則檢查

- **彈出視窗被擋**：程式會改用 redirect；允許網站彈出視窗後再試。某些瀏覽器的跨站儲存限制也會影響 redirect，建議改用允許彈出視窗的瀏覽器重試。只有 popup blocked／不支援環境會 fallback，使用者自行關閉不會強制 redirect。
- **`auth/unauthorized-domain`**：檢查 Authentication → Settings → Authorized domains，加入目前網域（GitHub Pages 為 `vanessalin9.github.io`，本機為 `localhost`）。
- **`permission-denied`**：確認已登入、Firebase 設定對應正確專案、規則已發布，且目前帳號仍在旅程 memberUids 中、操作符合 owner／editor／viewer 權限。不要把規則改成公開讀寫來排錯。
- **看不到登入按鈕**：檢查四個必要變數都有非空值，重新啟動 dev server 或重新建置部署。
- **持續離線／同步失敗**：檢查網路與狀態中的錯誤代碼，恢復連線後重試。IndexedDB 被限制或無痕模式儲存空間不足時，請使用一般瀏覽模式。離線寫入由 Firestore 管理，不使用 localStorage 待送鏡像；恢復儲存空間後先保留頁面再重試。
- **安全規則驗證**：執行 `npm run test:rules`，透過 Firebase CLI 啟動 Firestore Emulator，使用 `tests/emulator/rules.emulator.mjs` 驗證實際授權行為；需要 Java 11+，不需 Firebase 登入或建立 Firebase 專案。共 32 個實際授權情境涵蓋擁有者、editor、viewer、邀請加入／撤銷／到期、編輯者自建邀請、認領／取消／擁有者清除、成員退出／移除、帳號個資與刪除順序。子集合 create／update 使用 `getAfter()` 檢查同批次完成後的主文件，因此新旅程／owner people／分帳資料可一起建立；加入必須同批寫入 joins、people 及 memberUids／roles，不能夾帶其他欄位。read／delete 仍檢查目前的主文件。一般 `npm test` 的規則字串檢查僅作為補充，實際授權由 Emulator 測試驗證。同一指令也會執行 `tests/emulator/cloudStore.emulator.js` 的 19 個 e2e 情境：以真實的 `cloudStore` 程式對真實規則驗證建立、邀請、加入、即時、編輯者／唯讀、移除／離開，含 >499 筆分批的刪除流程，以及邀請效期（預設 7 天、各選項、過期連結被拒、舊連結不限期、既有成員不受影響）。

未來可以將前端搬到 Firebase Hosting，並把新網域加入 authorized domains；目前仍沿用 GitHub Pages，無需現在搬遷。
