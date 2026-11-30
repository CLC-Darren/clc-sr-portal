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
    const leaderCols = () => window.CLCAssign ? CLCAssign.itemsFor(rosterConfig, serveEmail()) : [];
    // 負責人只能改「下一季」（台灣時間）；Admin／Superuser 每季都能改。規則 rosterNextQ 同步。
    function nextQuarterKey() {
      const t = new Date(Date.now() + 8 * 3600e3), m = t.getUTCMonth(), y = t.getUTCFullYear();
      return m >= 9 ? (y + 1) + '-Q1' : y + '-Q' + (Math.floor(m / 3) + 2);
    }
    const leaderHere = () => currentQuarterKey === nextQuarterKey() ? leaderCols() : [];
    // Admin／Superuser：這一季和過去的季預設鎖住（只是畫面，避免誤改），按「解鎖編輯」才能改；下一季之後直接可改
    const adminUnlocked = {};
    const adminLocked = () => currentQuarterKey < nextQuarterKey() && !adminUnlocked[currentQuarterKey];
    const adminHere = () => serveIsAdmin() && !adminLocked();
    function toggleAdminUnlock() {
      adminUnlocked[currentQuarterKey] = !adminUnlocked[currentQuarterKey];
      showToast(adminUnlocked[currentQuarterKey] ? '已解鎖，可以編輯這一季' : '已鎖住');
      syncAdminUiState();
    }
    const canManageRoster = () => rosterLoaded && adminHere();
    const canEditCol = col => rosterLoaded && (adminHere() || leaderHere().includes(col));
    const canEditRoster = () => rosterLoaded && (adminHere() || leaderHere().length > 0);

    function watchRosterEditing() {
      const db = getFirestoreDb();
      if (!db) return;
      return db.collection('system_config').doc('roster_editing').onSnapshot({ includeMetadataChanges: true }, (doc) => {
        if (doc.metadata.hasPendingWrites) return;
        rosterConfig = { autoFrom: 16, autoTo: 20, ...(doc.exists ? (doc.data() || {}) : {}) }; // 預設每季自動：第 2 個月 16 日～第 3 個月 20 日
        syncAdminUiState();
        seedLeadersOnce();
      }, (err) => {
        console.warn('Roster settings listener error:', err);
        rosterConfig = {};
        syncAdminUiState();
      });
    }

    // 一次性：Admin 打開 ?seedLeaders=1 → 貼上名單（每人「欄位 姓名 email」，欄位可用、分隔）→ 加進負責人（已有的 email 不動）。用完可刪。2026-11-30
    function parseLeaderList(text) {
      const alias = { PPT: ['slides'], 交誼廳: ['loungeReception', 'loungeBP'], 血壓: ['loungeBP'] };
      Object.entries(SERVE_COLS).forEach(([k, v]) => { alias[v] = [k]; });
      const out = []; let last = 0;
      String(text).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (email, _g, i) => {
        const items = [], name = [];
        text.slice(last, i).split(/[\s、,，\/]+/).filter(Boolean).forEach(t => {
          const c = alias[t] || alias[t.toUpperCase()];
          c ? c.forEach(x => items.includes(x) || items.push(x)) : name.push(t);
        });
        last = i + email.length;
        out.push({ name: name.join(' '), email: email.toLowerCase(), items });
        return email;
      });
      return out;
    }
    let seedTries = 0;
    function seedLeadersOnce() {
      if (!/[?&]seedLeaders=1/.test(location.search) || seedLeadersOnce.done) return;
      if (!serveIsAdmin()) { if (seedTries++ < 20) setTimeout(seedLeadersOnce, 500); return; }
      seedLeadersOnce.done = true;
      const list = parseLeaderList(prompt('貼上負責人名單（欄位 姓名 email）') || '');
      if (!list.length) return;
      const bad = list.filter(l => !l.items.length || !l.name);
      if (bad.length) { showToast('看不懂：' + bad.map(l => l.email).join('、')); return; }
      if (!confirm(list.map(l => l.name + '：' + l.items.map(k => SERVE_COLS[k]).join('、')).join('\n') + '\n\n確定加入？')) return;
      const leaders = (rosterConfig.leaders || []).slice();
      const has = new Set(leaders.map(l => String(l.email || '').toLowerCase()));
      list.forEach(l => { if (!has.has(l.email)) leaders.push(l); });
      const access = {};
      leaders.forEach(l => { access[String(l.email).toLowerCase()] = (l.items || []).slice(); });
      getFirestoreDb().collection('system_config').doc('roster_editing').set({ leaders, access }, { merge: true })
        .then(() => showToast('已加入負責人：共 ' + leaders.length + ' 位'))
        .catch(e => { console.warn(e); showToast('加入負責人失敗：' + e.message); });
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
            const isEditing = activeEl && (activeEl.isContentEditable || activeEl.tagName === 'INPUT');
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
      currentQuarterKey === '2027-Q1' ? [{date:'2027-02-04',type:'pause',label:'農曆春節休會'}] : []
    );


