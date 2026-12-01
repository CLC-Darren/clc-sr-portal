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

    // 休會一律寫「聚會暫停」（舊的「本週休會／農曆春節休會」也顯示成聚會暫停；可以點文字改）
    const annLabel = a => a.type === 'pause' && (!a.label || /休會$/.test(a.label)) ? '聚會暫停' : a.label;
    function renderDesktopAnnouncement(item, monthEnd) {
      const row = document.createElement('tr');
      row.className = 'roster-announcement '+item.announcement.type+' '+(monthEnd ? 'month-divider' : 'week-divider');
      const canEdit = canManageRoster();
      // 日期格：跟一般週的日期一樣（字體、位置），Admin 可改：點了跳日曆，或直接打 2/11、2.11
      const date = row.insertCell();
      date.className = 'sticky-col-left';
      date.style.padding = '5px 8px';
      const dateSpan = document.createElement('span');
      dateSpan.className = 'editable-cell inline-block text-[16px] font-black px-1 rounded leading-tight min-w-[68px]';
      dateSpan.contentEditable = String(canEdit);
      dateSpan.textContent = displayDate(item.date);
      const setDate = iso => {
        if (!iso || iso === item.announcement.date) return renderDesktopTable();
        updateCalendar(calendar().map(entry => entry === item.announcement ? { ...entry, date: iso } : entry));
      };
      if (canEdit) {
        dateSpan.onclick = () => openDatePick(dateSpan, item.announcement.date);
        dateSpan.onblur = () => {
          const m = /^(\d+)月(\d+)日$/.exec(normDate(dateSpan.innerText));
          setDate(m ? item.announcement.date.slice(0, 5) + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : '');
        };
      }
      date.append(dateSpan);
      const label = row.insertCell();
      label.colSpan = GRID_COLS.length;
      const wrap = document.createElement('div');
      wrap.className = 'flex items-center justify-between gap-2';
      const textSpan = document.createElement('span');
      if (item.announcement.type !== 'pause') textSpan.innerHTML = `<strong>${CALENDAR_LABELS[item.announcement.type]}</strong>　`; // 休會只顯示文字（預設「聚會暫停」）
      const editableLabel = document.createElement('span');
      editableLabel.contentEditable = String(canEdit);
      editableLabel.className = canEdit ? 'editable-cell px-1.5 py-0.5 rounded min-w-[120px] inline-block' : '';
      editableLabel.textContent = annLabel(item.announcement);
      if (canEdit) {
        editableLabel.onblur = () => {
          const nextText = editableLabel.innerText.trim();
          if (!nextText) {
            updateCalendar(calendar().filter(entry => entry !== item.announcement));
          } else if (nextText !== annLabel(item.announcement)) {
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
      card.textContent = displayDate(item.date)+'　'+(item.announcement.type === 'pause' ? '' : CALENDAR_LABELS[item.announcement.type]+'　')+annLabel(item.announcement);
      return card;
    }

    // 齒輪＝小選單：後台管理、編輯／查看（只給 Admin、Superuser）
    function onAdminGearClick(ev) {
      if (!serveIsAdmin() || !servePassOk()) return;
      if (ev) ev.stopPropagation();
      let menu = document.getElementById('serve-admin-menu');
      if (menu) { menu.remove(); return; }
      const btn = document.getElementById('roster-settings-button'), r = btn.getBoundingClientRect();
      menu = document.createElement('div');
      menu.id = 'serve-admin-menu';
      menu.className = 'fixed z-50 bg-white border border-[#C5DEC8] rounded-xl shadow-lg p-1 text-sm font-bold text-[#2C5E34] min-w-[180px]';
      menu.style.top = (r.bottom + 6) + 'px';
      menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
      const editing = adminEditing();
      menu.innerHTML =
        '<button type="button" data-m="settings" class="w-full text-left px-3 py-2 rounded-lg hover:bg-[#EEF6EE]">⚙️ 後台管理</button>' +
        (window.isSuperuser === true ? '' : '<button type="button" data-m="logout" class="w-full text-left px-3 py-2 rounded-lg hover:bg-[#EEF6EE]">✓ 完成編輯</button>') +
        '<div class="px-3 pt-2 pb-1 text-xs text-gray-500">這一季（只給 Admin、Superuser）</div>' +
        '<div class="flex gap-1 px-2 pb-2"><button type="button" data-m="view" class="flex-1 px-2 py-1.5 rounded-lg border ' + (editing ? 'border-[#C5DEC8]' : 'bg-[#3D7A47] text-white border-[#3D7A47]') + '">👀 查看</button>' +
        '<button type="button" data-m="edit" class="flex-1 px-2 py-1.5 rounded-lg border ' + (editing ? 'bg-[#3D7A47] text-white border-[#3D7A47]' : 'border-[#C5DEC8]') + '">✏️ 編輯</button></div>';
      document.body.append(menu);
      const close = () => { menu.remove(); document.removeEventListener('click', close); };
      setTimeout(() => document.addEventListener('click', close), 0);
      menu.onclick = e => {
        e.stopPropagation();
        const m = e.target.closest('[data-m]'); if (!m) return;
        close();
        const k = m.getAttribute('data-m');
        if (k === 'settings') openServeSettings();
        else if (k === 'logout') serveLogout();
        else if ((k === 'edit') !== adminEditing()) setAdminMode(k === 'edit');
      };
    }
    function openServeSettings() {
      if (!serveIsAdmin() || !window.CLCAssign || !window.CLCSettings) return;
      let settings = null;
      CLCSettings.open({
        title: 'Serve 設定',
        categories: [
          CLCAssign.category({
            desc: '誰在什麼時間可以改哪幾欄。',
            note: 'Admin、Superuser 隨時可改（齒輪選單切到「編輯」）。負責人只在開放日期內、只能改那一季勾選的欄位；其他人只能看。',
            items: SERVE_COLS,
            aliases: { PPT: ['slides'], 交誼廳: ['loungeReception', 'loungeBP'], 血壓: ['loungeBP'] },
            load: () => rosterConfig,
            onSave: async cfg => {
              const ts = d => d ? firebase.firestore.Timestamp.fromDate(d) : null;
              await getFirestoreDb().collection('system_config').doc('roster_editing').set({ ...cfg, start: ts(cfg.start), end: ts(cfg.end) });
              rosterConfig = { ...cfg }; syncAdminUiState();
            }
          }),
          window.servePresenceCategory && window.servePresenceCategory(),
          // 📥 匯入（2026 已匯完，先拿掉；2027 要用時把 serve-import.js 加回 index.html，這裡加回 serveImportCategory({ onDone: () => settings && settings.close() })）
        ].filter(Boolean)
      }).then(s => { settings = s; }).catch(e => { console.warn(e); showToast('設定頁載入失敗'); });
    }

    function renderRosterSettings() {
      const granted = canManageRoster();
      const gearBtn = document.getElementById('roster-settings-button');
      const arrowEl = document.getElementById('version-status-arrow');
      const badgeEl = document.getElementById('version-status-badge');
      if (gearBtn) gearBtn.hidden = !(serveIsAdmin() && servePassOk());
      const loginBtn = document.getElementById('serve-login-button');
      // 按鈕寫動作不寫登入：「編輯」（沒登入才跳 Google 登入）→ 編輯中變「完成」（只結束 Serve 編輯，不登出 SR）；Admin 的「完成編輯」在齒輪選單
      if (loginBtn) {
        const signedIn = servePassOk(); // Serve 自己的登入（通行證），不是 SR 整站
        loginBtn.hidden = signedIn ? serveIsAdmin() : typeof triggerAdminLogin !== 'function';
        loginBtn.textContent = signedIn ? '完成 ✓' : '編輯 ✏️';
        loginBtn.title = signedIn ? '結束編輯（' + serveEmail() + '）' : '編輯（沒登入會先請你用 Google 登入）';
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

