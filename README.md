# 活動專案頁放在 `events/`（2026-11-16 起）

每個活動一個資料夾，活動自己的圖示、圖片、manifest 都放在裡面；SR 共用檔（`header.js`、`js/`、`css/`、根目錄圖示）不動。

```
events/sr-christmas-2026/
├─ index.html        網址：clc-dx04.pages.dev/sr/events/sr-christmas-2026/
├─ manifest.json     加到主畫面時用活動自己的名稱與圖示
├─ icons/            apple-touch-icon 180、favicon 32/48、icon 192/512、maskable 192/512
└─ images/           主視覺等
```

新增活動：複製整個資料夾、改資料夾名稱（命名：站名-活動-年份，例如 sr-christmas-2026），換掉 `icons/`、`images/`、`manifest.json` 的名稱，
並把頁面裡的 Firestore 文件 ID（例如 `events/christmas2026`）改成新的。
頁面引用共用檔時用 `../../`，並在引用 `header.js` 前設定 `window.CLC_PAGE_ROOT = '../../'`。
舊網址 `christmas.html`、`events/christmas-2026/` 保留轉址。

---

# 2026-11-11 更新：組員通訊錄、名單後台、新朋友登記（預覽）

- `members.html` 組員通訊錄：電腦版（1280px 以上）表格直接點欄位修改、自動儲存；手機與平板為卡片，點開全螢幕編輯，可一鍵撥號。Admin 可編輯，Viewer 唯讀。
- `admin-members.html` 名單後台：小組（新增、改名、排序、停用）、選項（狀態／婚姻／居住狀況）、匯入舊通訊錄（.xlsx／.csv，先預覽、標出重複與格式問題再寫入）。
- `join.html` 新朋友登記：長輩友善大按鈕、生日可填民國年。**目前只有外觀，送出不會儲存。**
- 資料：`persons`（組員）、`groups`（小組）、`options/lists`（選項）。共用程式 `js/sr-data.js`、樣式 `css/sr-ui.css`。
- **務必**到 Firebase Console → Firestore → Rules 發布新的 `firestore.rules`，否則名單無法讀寫。

---

# 2026-11-10 更新：權限登入改為與 YA 相同

- 權限模型：Superuser（`header.js` 的 `ADMIN_WHITELIST`）／Admin／Viewer，名單存於 Firestore `admin_users/{email}`。
- 右上角 🔐 登入，登入後 👑（Admin／Superuser）或 👁️（Viewer）；下拉選單：👤 權限管理、🚪 登出管理員。
- 舊的 `users`、`user_invites`、區長／小組長角色已移除。SR 目前沒有審核功能，`notifyReview`（接收審核 Email）欄位先保留，日後串接。
- 首頁背景影片設定存於 `system_config/home_appearance`，所有人可讀、僅 Admin 可寫。
- **務必**到 Firebase Console → Firestore → Rules 發布本包的 `firestore.rules`。

---

# CLC SR Portal｜YA 視覺統一 × 共用歌詞 × SR 權限管理（2026-11-09）

此版根據原始 `clc-sr-portal-main.zip` 及上一版 SR Portal 完整包製作。**SR 與 YA 的 Repository、Firebase 專案、Superuser 與業務資料仍獨立。** SR 的歌詞 iframe 只讀取 YA 主站唯一的中性歌詞系統。

## 主要更新

- **首頁**：與 YA 相近的暗／亮主題、置中標題、雙欄方形功能卡，完整保留原 SR 的「新朋友關懷／組員通訊錄／牧區與小組／權限管理」，加上「詩歌歌詞下載」。五個入口都可以點擊。
- **三個尚未開發的 SR 功能**：原始 ZIP 沒有 `intakes.html`、`members.html`、`groups.html`，本次先製作「尚未開放」頁防止 404，沒有假裝完成業務功能，也沒有寫入任何資料。
- **歌詞工具**：`hymn-lyrics.html` 移除重複的「詩歌歌詞下載／在原站開啟」工具列，SR Header 正下方直接顯示 YA 中性歌詞 iframe。日後 YA 更新，SR 不必更新歌曲工具的核心程式。
- **SR Icon**：用使用者提供的 YA `favicon.svg` 作為比例、填色與留白參考，另製作真正向量輪廓的 SR `favicon.svg`，以及 192px／512px／Apple 圖示。無需轉存字型檔。
- **權限後台**：`admin-users.html` 參考 YA 的緊湊管理介面，SR 保留四種角色 `admin`、`district_leader`、`group_leader`、`viewer`。可預先新增 Google Email、啟停、調整角色／範圍、移除授權、保護固定初始 Superuser。
- **修正舊版預授權問題**：新方案使用 `user_invites/{email}` 寫入預先授權，首次 Google 登入後安全建立 `users/{uid}`。管理員修改角色會同步兩份資料。舊版 `users/user_...` 的授權會在後台顯示，可點「套用舊授權」轉接；不會自動刪除舊資料。
- **登入錯誤提示**：如果 SR 原始 Firebase Web Config 仍是佔位符，顯示明確的未設定提醒，而不再試圖用無效 API Key 登入。

## 必須先完成的兩項遠端設定（此 ZIP 不會自動部署）

### A. 補入真正的 SR Firebase Web Config

原始 ZIP 只有 `YOUR_FIREBASE_API_KEY`、`YOUR_MESSAGING_SENDER_ID` 和 `YOUR_APP_ID`，本次**無法憑空產生有效設定**，亦不可把 YA Config 當 SR 的。

請到 SR Firebase Console → 專案設定 → 一般 → Web 應用程式，取得 `firebaseConfig`，填入 **`header.js` 最上方**；並在 Firebase Authentication 開啟 Google Provider、核對 Authorized Domains 包含 `clc-sr-portal.pages.dev`。Firebase Web Config 是公開設定資訊，不是服務帳號私鑰。

### B. 將本包的 `firestore.rules` 正確部署到 SR 專案

新的 `user_invites` 功能與 UID 自動建檔需要新版規則，只有上傳 `firestore.rules` 到 GitHub **不等於已發布到 Firebase**。

可以在 Firebase Console 的 Firestore Rules 編輯器中，先備份線上現有規則、比對差異、再貼上並發布。若使用 Firebase CLI，應**明確指定 SR 專案**與已驗證的 `firebase.json` 路徑；使用 CLI 部署整份 Rules 會覆寫 Console 中目前已存在的規則。部署前先測試初始管理員、一般 Viewer 與未授權帳號。

## 部署順序

1. 備份 SR 線上 Firebase Rules 及 GitHub 目前檔案。
2. 在 `header.js` 填入 **SR 自己** 的 Firebase Web Config。
3. 在 SR Firebase Console 測試／發布新的 `firestore.rules`。
4. 將本 ZIP 的檔案上傳至 SR GitHub Repository 根目錄並 Commit；Cloudflare Pages 應從原連線的 Repository 自動部署。
5. 測試：SR 初始 Superuser 登入、預先授權 Email、其他同工首次登入、角色修改／停用／移除、五個首頁連結、歌詞 iframe、手機列印與 PPTX 下載。

## 安全與 iframe 注意事項

- SR Header 登入與 YA 歌詞 iframe 的 Firebase Auth 仍各自獨立。SR Admin 不會自動成為 YA 歌詞 Admin。
- YA 主站如使用禁止 iframe 的 CSP／X-Frame-Options，SR 歌詞頁會被阻擋。請先在 YA 站**只放行 SR 網域**，不要開放任何網站嵌入。必要時直接開啟 `https://clc-ya-portal.pages.dev/hymn-lyrics?neutral=1`。
- 部分手機瀏覽器限制跨網域 iframe 的下載、列印與第三方登入儲存；上線後應實機測試。
- 此 ZIP 僅完成程式與本地模擬，**沒有登入你的 Firebase／Cloudflare，也沒有發布任何線上設定**。

## 離線導覽

四站共用固定版本的 Service Worker 導覽程式，依 LF → DX → SR → YA 逐站啟用。第一階段支援離線入口及 🏠 返回，後續再做子頁閱讀與離線同步。[開發原則與驗收方式](docs/development-guidelines.md)

## 後續開發｜外部 App 在 YA／SR 站內開啟

**狀態：待開發。** 希望 Superuser 在既有的 App 編輯流程中勾選「在站內開啟」，儲存後由 YA／SR 自動產生可分享的站內網址，在自己的 Header 下方顯示合作網站。合作網站只需允許嵌入，由 YA／SR 管理入口和名稱。

### 可直接貼給 ChatGPT／Codex 的開發指令

```text
請先讀 CLC-Darren/clc-ya-portal 和 CLC-Darren/clc-sr-portal 的 README、index.html、header.js、js/home-apps.js 和 Firestore 規則，實作「外部 App 在站內開啟」。

1. 在 Superuser 的「編輯 App」加入「在站內開啟」設定。支援單一網址，也支援多入口 App 的個別入口。既有資料與未啟用的連結維持原本開啟方式。
2. 儲存後使用既有 App ID 與穩定的入口 ID 產生可分享的站內網址。單入口範例是 open.html?id=partner，多入口範例是 open.html?id=partner&entry=booking。網址須適用於 YA／SR 獨立站，以及 DX 下的 /ya/、/sr/。
3. 站內入口從本站已儲存的 App 設定解析外部 HTTPS 網址，在既有 Header 下方用 iframe 顯示。沿用既有讀取和編輯權限，檢查核准的嵌入來源。網址列使用本站入口，保留返回首頁和「另開原網站」的按鈕。
4. 若入口已移除、網址無效，或對方限制嵌入，提供可理解的說明與原站連結。跨來源 iframe 無法可靠地用 load 事件判斷嵌入成功，因此請一直提供另開連結。遵守對方的 CSP、X-Frame-Options 和登入限制。
5. 盡量共用 YA／SR 的程式，維持首頁排列與原有 App 功能。驗證獨立網址、DX 子路徑、分享後重新整理、原有單一／多入口 App，以及手機與桌面。

請合作網站在要嵌入的頁面回傳以下 HTTP 回應標頭，並依實際開放的站台保留所需網域：

Content-Security-Policy: frame-ancestors 'self' https://clc-ya-portal.pages.dev https://clc-sr-portal.pages.dev https://clc-dx04.pages.dev;

若對方已有 CSP，請修改現有政策中的 frame-ancestors，並檢查同頁的 X-Frame-Options: DENY 或 SAMEORIGIN 等衝突設定。標頭由外部網站設定，YA／SR 負責產生並開啟站內網址。
```

### 搜尋介面原則

新搜尋介面沿用 YA 歌詞系統的做法。輸入時即時列出提示，依完整符合、開頭、包含、同音、近音與相關字排序，並標示符合原因。支援鍵盤方向鍵與 Enter，也可直接點選提示。當有多個相近的人名或項目時，讓使用者選定候選項後再顯示對應資料。

服事表於手機直接顯示搜尋，電腦可在原頁展開同一個介面。姓名提示涵蓋同工與講員。日期預設為本季內的今天（查閱其他季度時為該季第一天）至季度最後一天，使用者自行改過的結束日期會保留。


## 2026-12-02｜SR Serve 鍵盤定位 v10（第一階段，待實機驗收）

DX 內的 SR 由同源 iframe 載入；iframe 自身 VisualViewport 不代表外層鍵盤遮擋後的可視範圍。改用 LF 的唯讀共用 [Viewport Adapter v1](https://github.com/DX04L/LinFamily/blob/main/shared/ui/README.md)，只在 source=parent 時使用已換算的父視窗座標；獨立開啟、載入失敗、跨域或多層框架保持 v9 fallback。保留原生滑動、SSO/Vault/Sandbox、Firebase、Header 與其他編輯邏輯。版本：serve-editbar.js?v=10，viewport.v1.js?v=1。

程式及模擬測試已通過，正式部署與 Android 實機尚未驗收。先測直接 SR 與 DX → SR（Android Chrome、Brave、PWA 的上下半格、收鍵盤、工具列、選字與原有操作）；診斷網址 `?kbdebug=1` 顯示 KB v10 和 source。Brave 獨立開啟偶發空白尚未確診，不寫死高度。LF 多層 iframe、其他 App 接入及外部 App 契約延期，詳見 [URGENT](https://github.com/DX04L/ideas-incubator/blob/main/linfamily/URGENT-platform-extensibility-2026-12-02.md)。


## 2026-12-02｜手機編輯列 v12（取代鍵盤底部 v10，待實機驗收）
回到原始需求（手機編輯時需要復原／重做／完成），改為上方 Google Sheets 式 Cell Editor。SR 姓名格使用 LF shared/ui/cell-editor.v1.js/.css（?v=2）；原生 textarea 即時同步原格預覽，最多三行自動增高，超過內捲；完成、點其他格／離開提交至既有 saveRosterDraft，權限及週 ID／季度檢查、同格遠端衝突保護。手機仍沿用原單點進入、長按選單、選格及範圍操作；特殊日期、活動、標籤等保留原生編輯與上方按鈕。Windows 電腦原格操作不改。原固定列高不變，移除舊底部工具列與額外留白計算；LF Viewport Adapter 留存供其他功能。
實測待辦：直接 SR、DX 內 SR、Android Chrome/Brave/PWA、iPhone；姓名格一至四行、複製貼上、中文候選字、Undo/Redo、點其他格與完成、原長按／範圍選取、桌面雙擊及權限。程式與 Chromium 元件測試通過，不宣稱正式部署或手機整合已驗收。

## 站內原生短網址（2026-12-06）
- 新增或修改分享入口時，先讀 [Core AI｜Native Short Share URLs](https://github.com/DX04L/core-AI/blob/main/governance/standards/CORE.STD.KNOWLEDGE-GOVERNANCE.000027.md#native-short-share-urls)。本站短路徑優先，直接複製，不另建短網址服務或改動既有權限。開發及驗收規則見本站開發指引。
- 本站案例：`https://clc-sr-portal.pages.dev/s?openExternalBrowser=1` → `/events/sr-christmas-2026/view/`（原有 `/seats/` 保留）；Copy link 不經 94s、不依賴 SEAT_SHARES KV。公開座位投影與管理名單分離，僅發布必要桌次欄位，原管理資料權限不變。程式提交 `f34f12c`、`808c638`、`0e86c81`，正式站、剪貼簿、資料同步與 LINE 實機驗收待確認。



## 2026-12-15｜組員通訊錄：多選、相機與三張相片
- 組員通訊錄的小組及狀態選單可多選、全選、清除及套用，亦可升冪／降冪排序；維持預設「聚會小組」與原本搜尋、下載、單一小組資料欄位。新朋友名單維持原有操作。
- 有編輯權限且尚無相片的組員，列表最右側顯示相機捷徑，使用原生相機優先；取消拍照時可選擇裝置圖片。儲存成功才隱藏圖示。個人資料頂部可檢閱最多三張相片，支援左右控制及觸控滑動。第一張為列表縮圖；刪除第一張時下一張遞補。
- 保留舊 `personPhotos/{id}.data`，額外相片用同文件 `extra`（最多兩張，每張含 data、thumb）。只將縮圖存在 persons，完整相片按需讀取。權限沿用組員可讀／可改範圍，新增組員與照片可原子提交。
- **上線順序**：先備份並核對 SR 線上的 Firestore Rules；使用 Emulator 或測試專案驗證舊單張、新三張、範圍外拒絕、區長／小組長權限、Viewer 唯讀及未授權拒絕，再發布新版 `firestore.rules`，最後合併及部署前端。驗收獨立站與 DX 子路徑的手機相機、取消後上傳、照片容量及排序。GitHub 提交不代表 Firebase 規則已發布。
- 本地回歸測試：`node --test tests/migration/sr-member-directory.test.cjs`。
