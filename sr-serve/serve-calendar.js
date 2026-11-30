/* SR Serve：行事曆標記、齒輪設定頁、版本設定（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    function isoWeek(week) {
      const match = /^(\d{1,2})月\s*(\d{1,2})日$/.exec(week.date.trim());
      return match ? quarter().year+'-'+match[1].padStart(2,'0')+'-'+match[2].padStart(2,'0') : '';
    }
    function displayDate(iso) {
      return Number(iso.slice(5,7))+'月'+Number(iso.slice(8))+'日';
    }
    function weekOverride(week) {
      return calendar().find(entry => entry.date === isoWeek(week) && entry.type !== 'special');
    }
    function rosterSchedule() {
      const entries = getActiveWeeks().map(item => ({
        ...item,date:isoWeek(item.week),month:item.week.month,announcement:weekOverride(item.week)
      }));
      const specials = calendar().filter(entry => {
        const month = Number(entry.date.slice(5,7));
        return entry.type === 'special' && (selectedMonthFilter === 'ALL' || Number(selectedMonthFilter) === month);
      }).sort((a,b) => a.date.localeCompare(b.date));

      for (const sp of specials) {
        let insertAt = entries.findIndex(e => e.date && e.date > sp.date);
        const matchIdx = entries.reduce((acc, e, i) => (e.date === sp.date ? i : acc), -1);
        if (matchIdx !== -1) insertAt = matchIdx + 1;
        else if (insertAt === -1) insertAt = entries.length;
        entries.splice(insertAt, 0, { date: sp.date, month: Number(sp.date.slice(5,7)), announcement: sp });
      }
      return entries;
    }

    function renderDesktopAnnouncement(item, monthEnd) {
      const row = document.createElement('tr');
      row.className = 'roster-announcement '+item.announcement.type+' '+(monthEnd ? 'month-divider' : 'week-divider');
      const date = row.insertCell();
      date.className = 'sticky-col-left';
      date.textContent = displayDate(item.date);
      const label = row.insertCell();
      label.colSpan = GRID_COLS.length;
      const canEdit = canManageRoster();
      const wrap = document.createElement('div');
      wrap.className = 'flex items-center justify-between gap-2';
      const textSpan = document.createElement('span');
      textSpan.innerHTML = `<strong>${CALENDAR_LABELS[item.announcement.type]}</strong>　`;
      const editableLabel = document.createElement('span');
      editableLabel.contentEditable = String(canEdit);
      editableLabel.className = canEdit ? 'editable-cell px-1.5 py-0.5 rounded min-w-[120px] inline-block' : '';
      editableLabel.textContent = item.announcement.label;
      if (canEdit) {
        editableLabel.onblur = () => {
          const nextText = editableLabel.innerText.trim();
          if (!nextText) {
            updateCalendar(calendar().filter(entry => entry !== item.announcement));
          } else if (nextText !== item.announcement.label) {
            const updated = calendar().map(entry => entry === item.announcement ? { ...entry, label: nextText } : entry);
            updateCalendar(updated);
          }
        };
      }
      textSpan.append(editableLabel);
      wrap.append(textSpan);
      if (canEdit) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = item.announcement.type === 'special' ? '✕ 移除' : '↺ 恢復聚會';
        removeBtn.className = 'text-xs font-black px-2 py-0.5 rounded bg-white/80 hover:bg-white border border-current/30 shrink-0';
        removeBtn.onclick = () => {
          updateCalendar(calendar().filter(entry => entry !== item.announcement));
          showToast(item.announcement.type === 'special' ? '已移除特殊活動' : '已恢復該週聚會');
        };
        wrap.append(removeBtn);
      }
      label.append(wrap);
      return row;
    }
    function renderMobileAnnouncement(item) {
      const card = document.createElement('div');
      card.className = 'roster-announcement mobile-announcement '+item.announcement.type;
      card.textContent = displayDate(item.date)+'　'+CALENDAR_LABELS[item.announcement.type]+'　'+item.announcement.label;
      return card;
    }

    function onAdminGearClick() {
      if (!serveIsAdmin() || !window.CLCAssign || !window.CLCSettings) return;
      let settings = null;
      CLCSettings.open({
        title: 'Serve 設定',
        categories: [
          CLCAssign.category({
            desc: '誰在什麼時間可以改哪幾欄。',
            note: 'Admin、Superuser 隨時可改。下面的負責人只在可編輯時間內、只能改勾選的欄位；其他人只能看。',
            items: SERVE_COLS,
            auto: { from: 16, to: 20 },
            load: () => rosterConfig,
            onSave: async cfg => {
              const ts = d => d ? firebase.firestore.Timestamp.fromDate(d) : null;
              await getFirestoreDb().collection('system_config').doc('roster_editing').set({ ...cfg, start: ts(cfg.start), end: ts(cfg.end) });
            }
          }),
          // 📥 匯入（2026 已匯完，先拿掉；2027 要用時把 serve-import.js 加回 index.html，這裡加回 serveImportCategory({ onDone: () => settings && settings.close() })）
        ].filter(Boolean)
      }).then(s => { settings = s; }).catch(e => { console.warn(e); showToast('設定頁載入失敗'); });
    }

    function renderRosterSettings() {
      const granted = canManageRoster();
      const gearBtn = document.getElementById('roster-settings-button');
      const arrowEl = document.getElementById('version-status-arrow');
      const badgeEl = document.getElementById('version-status-badge');
      if (gearBtn) gearBtn.hidden = !serveIsAdmin();
      const unlockBtn = document.getElementById('roster-unlock-button');
      if (unlockBtn) {
        unlockBtn.hidden = !serveIsAdmin() || currentQuarterKey >= nextQuarterKey();
        unlockBtn.textContent = adminLocked() ? '🔒 解鎖編輯' : '🔓 重新鎖住';
      }
      if (arrowEl) arrowEl.style.display = 'inline-block';
      if (badgeEl) {
        badgeEl.classList.add('cursor-pointer');
        badgeEl.classList.remove('cursor-default');
        badgeEl.title = '點擊切換確認版 / 初稿';
      }
      if (!granted) {
        closeActivityActionMenu();
      }
    }

    function updateCalendar(entries) {
      localRosterSettings[currentQuarterKey] = { ...(localRosterSettings[currentQuarterKey] || {}), calendar: entries };
      try {
        localStorage.setItem(CALENDAR_KEY, JSON.stringify(localRosterSettings));
      } catch (_) {}
      // Also persist calendar entries inside quarterStore & sync to Firebase
      quarter().calendar = entries;
      saveRosterDraft();
      selectionRange = { startR: 0, startC: 0, endR: 0, endC: 0 };
      updateQuarterHeaderAndTabs();
      renderDesktopTable();
      renderMobileCards();
    }

