
# SR 點名系統候選版｜2026-12-15
Base: f79a40d661635ecca1b48dd7c68997f004305f0d. 獨立開發分支，不改正式 Firebase 資料或規則；既有離線 PR #28/#29 保留，合併前須再比對 main。
## 產品契約
- 通訊錄 persons/{id} 為唯一名單，不複製姓名電話等個資。人員識別 ID 使用既有 document ID；QR payload 為 `CLC-SR:1:<id>`，可從 Profile 展開使用，與改名、換組、補編號無關。
- 可見編號建議依舊序號轉換：弟兄 *123 → M.0123、姊妹 123 → F.0123。原 memberNo 不覆蓋。缺漏、同前綴重複、性別不一致或超過四碼應先稽核；不猜測也不批次更改正式資料。QR 不含姓名、電話、生日或會員編號；不等於登入憑證。
- 第一階段一日一場點名；若有同日多場，正式上線前改為 meeting ID。第一次記錄保留日期、person ID、當時 group ID、來源、操作者及 server timestamp；相同日期/人員不可重複新增。
- 管理員全員點名；範圍主管僅自己組；無範圍的唯讀者不可點名。規則必須在 Firebase emulator 驗證。歷史出席以當時小組為準。正式名牌貼紙尺寸尚未確認，原名牌頁保留。
## 既有功能清單與變更計畫
- Attendance：點名/出席紀錄/名牌三頁、deep link、鍵盤 tab、台北日期、登入 gate、通訊錄入口、名牌範圍和貼紙選項。保留，啟用掃碼/手動點名/查詢。
- Members：桌面欄位篩選/排序/編輯、行動卡片與個人詳情、相片與電話、匯出、新朋友共用邏輯。只增會員 Profile QR；不得影響 intakes、相片或原編號寫入。
- Firestore：現行 persons、groups、admin_users、其餘集合規則不放寬。新增出席集合最小權限；正式資料遷移不在本次候選。
- 工具：共用 LF `games/pinky-jump/qrcode.js`（MIT，既有 blob）與 jsQR（Apache-2.0，來源 `cozmo/jsQR/dist/jsQR.js` blob 99ea9df26907009e5553233ffe03c529c1521739）固定本地副本，無第三方相機影像傳輸。無需新服務或 API key；可抽成可重用 Shared Engines scanner adapter，待實機驗收後登錄。
- 測試：身份轉換及 QR round trip、正常/重複/錯誤掃碼、手動點名、登入及退出停止相機、權限與 scope、跨組及批次資料、舊頁/手機/桌面。GitHub Actions 配額未知，優先內部 runner；現有 Node 可用但 GitHub 本機 checkout 網路不通；Firebase emulator、實機相機及正式環境未驗收即不得合併。
- 回退：獨立 PR 未合併；維持現有 Firestore Rules。正式部署前須保存舊 Rules，先驗證並發布候選 Rules 再開放前台；不遷移/刪除正式會員。名牌尺寸、歷史分析詳細指標、同日多場待釐清。

## 候選版執行證據
以合成 ID 在 JS runtime 驗證四碼轉換、舊編號衝突拒絕、QR 編碼→jsQR 解碼一致、所有候選 JS 語法：通過。另用模擬 Firestore/DOM 驗證主管範圍、跨組拒絕、同一天重複掃描僅寫一次、即時人數、Viewer 禁止寫入、登出停止：通過。此非 Firebase Rules emulator／真實瀏覽器或手機相機驗收。現有完整 Testing Engine suites 待可信 runner 執行。
