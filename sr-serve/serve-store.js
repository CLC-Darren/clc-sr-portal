/* SR Serve：權限與存檔（關鍵：canEditCol／leaderCols／splitParts／mergeParts／rosterStore；只搬不改）（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // 權限：Admin／Superuser 隨時可改全部；設定頁指定的 leader 在可編輯時間內只能改自己的欄位；其他人唯讀。
    const SERVE_VIEW_MIN = 'public'; // 沒用到了：門檻改在首頁 App 櫃設定「誰看得到」（minRole，shared/auth/app-gate.v1.js 擋）
    const SERVE_COLS = Object.fromEntries(Object.entries(SEARCH_ROLES).filter(([k]) => k !== 'speaker'));
    const TAG_COL = { usherTags: 'usher', shuttleCars: 'shuttle' };
    let rosterConfig = {};
    let rosterLoaded = false;
    const serveIsAdmin = () => window.isAdmin === true;
    function serveEmail() {
      if (window.clcGuestView) return '';
      try { return String((firebase.auth().currentUser || {}).email || '').toLowerCase(); } catch (_) { return ''; }
    }
    // 負責人：設定頁的「排哪一季」＋開放日期內，只能改那一季、勾選的欄位（規則 rosterTimeOk 同步）
    const leaderCols = () => window.CLCAssign && CLCAssign.itemsForQuarter ? CLCAssign.itemsForQuarter(rosterConfig, serveEmail(), currentQuarterKey) : [];
    const leaderHere = leaderCols;
    // Admin／Superuser：齒輪選單「編輯／查看」。預設跟開放時間連動（開放中的那一季＝編輯，其他＝查看）；
    // 手動切換只到這次分頁關掉為止（sessionStorage），每季分開記。所有修改都即時存檔。
    const ADMIN_MODE_KEY = 'clc-serve-admin-mode';
    function adminModeMap() { try { return JSON.parse(sessionStorage.getItem(ADMIN_MODE_KEY)) || {}; } catch (_) { return {}; } }
    function adminDefaultEdit() {
      if (!window.CLCAssign || !CLCAssign.effective) return false;
      const f = CLCAssign.effective(rosterConfig), now = Date.now();
      return f.quarter === currentQuarterKey && now >= f.start.getTime() && now <= f.end.getTime();
    }
    const adminEditing = () => { const m = adminModeMap()[currentQuarterKey]; return m ? m === 'edit' : adminDefaultEdit(); };
    function setAdminMode(edit) {
      const m = adminModeMap(); m[currentQuarterKey] = edit ? 'edit' : 'view';
      try { sessionStorage.setItem(ADMIN_MODE_KEY, JSON.stringify(m)); } catch (_) {}
      showToast(edit ? '編輯模式：修改會直接存檔' : '查看模式');
      syncAdminUiState();
    }
    // Serve 編輯通行證：Serve 是 SR 底下的 App，Serve 的登出／閒置／關分頁只收回這張通行證，絕不登出 SR 整站。
    // SR 整站登出時 serveEmail() 變空，通行證自然失效。存在 sessionStorage（關分頁就沒了），30 分鐘沒動作就過期。
    const SERVE_PASS_KEY = 'clc-serve-edit-pass', SERVE_IDLE_MS = 30 * 60 * 1000;
    function servePassTime() { try { return Number(sessionStorage.getItem(SERVE_PASS_KEY)) || 0; } catch (_) { return 0; } }
    // Superuser 不需額外通行證，但仍須通過 adminEditing() 的季度／查看模式判斷
    const servePassOk = () => !!serveEmail() && (window.isSuperuser === true || (servePassTime() > 0 && Date.now() - servePassTime() < SERVE_IDLE_MS));
    function servePassGrant() { try { sessionStorage.setItem(SERVE_PASS_KEY, String(Date.now())); } catch (_) {} }
    function servePassRevoke() { try { sessionStorage.removeItem(SERVE_PASS_KEY); } catch (_) {} }
    const adminHere = () => serveIsAdmin() && servePassOk() && adminEditing();
    const canManageRoster = () => rosterLoaded && adminHere();
    const canEditCol = col => rosterLoaded && servePassOk() && (serveIsAdmin() ? adminHere() : leaderHere().includes(col));
    const canEditRoster = () => rosterLoaded && servePassOk() && (serveIsAdmin() ? adminHere() : leaderHere().length > 0);

    function watchRosterEditing() {
      const db = getFirestoreDb();
      if (!db) return;
      return db.collection('system_config').doc('roster_editing').onSnapshot({ includeMetadataChanges: true }, (doc) => {
        if (doc.metadata.hasPendingWrites) return;
        rosterConfig = doc.exists ? (doc.data() || {}) : {}; // 沒設＝預設：下一季，這季第 2 個月 16 日～第 3 個月 20 日
        syncAdminUiState();
      }, (err) => {
        console.warn('Roster settings listener error:', err);
        rosterConfig = {};
        syncAdminUiState();
      });
    }

    // 每個欄位一份（clc_sr_roster_quarters/{季}/parts/{欄位}），規則才能照負責人把關；主檔只有 Admin 能寫。
    const PART_EXTRA = { worship: ['songs'], usher: ['usherTags'], shuttle: ['shuttleCars'] };
    function splitParts(weeks) {
      const parts = {};
      Object.keys(SERVE_COLS).forEach(col => {
        const byWeek = {};
        weeks.forEach(w => {
          const o = { v: w[col] };
          (PART_EXTRA[col] || []).forEach(k => { o[k] = w[k]; });
          byWeek[w.id] = o;
        });
        parts[col] = { byWeek: JSON.parse(JSON.stringify(byWeek)) };
      });
      return parts;
    }
    function mergeParts(weeks, parts) {
      weeks.forEach(w => Object.keys(SERVE_COLS).forEach(col => {
        const b = parts[col] && parts[col].byWeek && parts[col].byWeek[w.id];
        if (!b) return;
        if (Array.isArray(b.v)) w[col] = b.v;
        (PART_EXTRA[col] || []).forEach(k => { if (b[k] && typeof b[k] === typeof w[k]) w[k] = b[k]; });
      }));
      return weeks;
    }
    const rosterStores = {};
    function rosterStore(qKey) {
      return rosterStores[qKey] || (rosterStores[qKey] = CLCSplitStore.create({
        doc: getFirestoreDb().collection(FIREBASE_COLLECTION).doc(qKey),
        split: p => ({ core: p, parts: splitParts(p.weeks) }),
        canWriteCore: () => canManageRoster(),
        canWritePart: col => canEditCol(col),
        stamp: () => firebase.firestore.FieldValue.serverTimestamp()
      }));
    }

    const firebaseSyncTimers = new Map();
    let firebaseUnsubscribe = null;
    let isApplyingRemoteSnapshot = false;

    function getFirestoreDb() {
      try {
        if (window.db) return window.db;
        if (window.firebase && firebase.apps && firebase.apps.length > 0 && firebase.firestore) {
          return firebase.firestore();
        }
      } catch (_) {}
      return null;
    }

    function restoreRosterDraft() {
      try {
        const draft = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY));
        const original = quarterStore[DRAFT_QUARTER].weeks;
        if (!Array.isArray(draft) || draft.length !== original.length) return;
        if (draft.some((week,index) => !week || week.id !== original[index].id ||
          Object.entries(original[index]).some(([key,value]) =>
            Array.isArray(value) ? !Array.isArray(week[key]) : typeof week[key] !== typeof value ||
            (value && typeof value === 'object' && !week[key])))) return;
        quarterStore[DRAFT_QUARTER].weeks = draft;
      } catch (_) {}
    }

    function showRosterDraftStatus(message) {
      const status = document.getElementById('roster-draft-status');
      const db = getFirestoreDb();
      const text = message || (db ? '☁️ Firebase 雲端即時同步中' : '');
      status.hidden = !text;
      status.textContent = text;
    }

    function syncQuarterToFirebase(qKey) {
      const db = getFirestoreDb();
      if (!db || !canEditRoster()) return false;
      clearTimeout(firebaseSyncTimers.get(qKey));
      showRosterDraftStatus('☁️ 正在儲存至 Firebase...');
      const { year, title, months, weeks } = ensureQuarterExists(qKey);
      const payload = {
        year, title, months, versionStatus,
        weeks: JSON.parse(JSON.stringify(weeks)),
        calendar: JSON.parse(JSON.stringify(calendar()))
      };
      firebaseSyncTimers.set(qKey, setTimeout(async () => {
        firebaseSyncTimers.delete(qKey);
        if (!canEditRoster()) return;
        try {
          await rosterStore(qKey).save(payload);
          showRosterDraftStatus('☁️ 已同步儲存至 Firebase');
        } catch (err) {
          console.error('Firebase save error:', err);
          showToast('Firebase 同步失敗');
        }
      }, 450));
      return true;
    }

    function validRosterWeeks(weeks) {
      const template = createBlankWeek('', 1, '');
      return Array.isArray(weeks) && weeks.every(week => week && Object.entries(template).every(([key, value]) => {
        const field = week[key];
        if (key === 'events') return Array.isArray(field) && field.every(event =>
          event && typeof event.text === 'string' && EVENT_COLOR_KEYS.includes(event.color));
        if (Array.isArray(value)) return Array.isArray(field) && field.every(item => typeof item === 'string');
        if (key === 'songs') return field && Object.keys(value).every(song => typeof field[song] === 'string');
        if (key === 'changedCells') return field && typeof field === 'object' && !Array.isArray(field);
        if (key === 'speakerType') return typeof field === 'string' && Object.hasOwn(SPEAKER_STYLES, field);
        return typeof field === typeof value;
      }));
    }

    function subscribeQuarterFromFirebase(qKey) {
      rosterLoaded = false;
      if (firebaseUnsubscribe) {
        firebaseUnsubscribe();
        firebaseUnsubscribe = null;
      }
      const db = getFirestoreDb();
      if (!db) {
        showRosterDraftStatus();
        return;
      }
      showRosterDraftStatus('☁️ 正在載入 Firebase 資料...');
      if (!window.CLCSplitStore) { showRosterDraftStatus(''); return; }
      firebaseUnsubscribe = rosterStore(qKey).subscribe(
        (core, parts) => {
          const wasLoaded = rosterLoaded;
          rosterLoaded = true;
          if (!core && !Object.keys(parts).length) {
            if (qKey === currentQuarterKey) window.ServeUndo?.rebase(qKey);
            syncAdminUiState();
            showRosterDraftStatus('☁️ Firebase 已連線（雲端尚無修改紀錄）');
            return;
          }
          const data = { ...(core || {}) };
          const base = core && validRosterWeeks(core.weeks) ? core.weeks : JSON.parse(JSON.stringify(ensureQuarterExists(qKey).weeks));
          data.weeks = mergeParts(base, parts);
          if (validRosterWeeks(data.weeks)) {
            // Avoid overwriting cell currently being typed into
            const activeEl = document.activeElement;
            const isEditing = (activeEl && (activeEl.isContentEditable || activeEl.tagName === 'INPUT')) || window.ServeCellEditor?.isActive();
            isApplyingRemoteSnapshot = true;
            ensureQuarterExists(qKey).weeks = data.weeks;
            if (Array.isArray(data.calendar) && data.calendar.every(entry => entry && typeof entry.date === 'string' && typeof entry.label === 'string' && Object.hasOwn(CALENDAR_LABELS, entry.type))) {
              ensureQuarterExists(qKey).calendar = data.calendar;
              localRosterSettings[qKey] = { ...(localRosterSettings[qKey] || {}), calendar: data.calendar };
            }
            if (typeof data.versionStatus === 'string' && (data.versionStatus === '確認版' || data.versionStatus === '初稿')) {
              setVersionStatus(data.versionStatus, false);
            }
            if (qKey === DRAFT_QUARTER) {
              try { localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(data.weeks)); } catch (_) {}
            }
            if (!isEditing || !wasLoaded) {
              updateQuarterHeaderAndTabs();
              renderDesktopTable();
              renderMobileCards();
            }
            isApplyingRemoteSnapshot = false;
            if (qKey === currentQuarterKey) window.ServeUndo?.rebase(qKey);
            setTimeout(() => window.ServeNameFix?.(qKey), 0);
            showRosterDraftStatus('☁️ 已從 Firebase 載入最新資料');
          }
          syncAdminUiState();
        },
        (err) => {
          rosterLoaded = false;
          syncAdminUiState();
          console.warn('Firebase listener error:', err);
          showRosterDraftStatus('');
        }
      );
    }

    function saveRosterDraft() {
      if (isApplyingRemoteSnapshot || !canEditRoster()) return;
      if (currentQuarterKey === DRAFT_QUARTER) {
        try {
          localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(quarter().weeks));
        } catch (_) {}
      }
      syncQuarterToFirebase(currentQuarterKey);
    }

    const calendar = () => localRosterSettings[currentQuarterKey]?.calendar ?? quarter().calendar ?? (
      currentQuarterKey === '2027-Q1' ? [{date:'2027-02-04',type:'pause',label:'聚會暫停'}] : []
    );


