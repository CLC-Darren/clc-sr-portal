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
        if (!canManageRoster()) return;
        if (!iso || iso === item.announcement.date) { dateSpan.textContent = displayDate(item.date); return; }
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
          if (!canManageRoster()) return;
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
        const tools = document.createElement('div');
        tools.className = 'serve-ann-date-tools';
        date.append(tools); tools.append(dateSpan);
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = item.announcement.type === 'special' ? '刪除' : '操作 ▾';
        removeBtn.className = 'serve-ann-remove';
        removeBtn.title = item.announcement.type === 'special' ? '刪除特別活動' : '週次操作';
        removeBtn.onpointerdown = e => e.preventDefault();
        removeBtn.onclick = e => {
          e.stopPropagation();
          if (!canManageRoster()) return;
          if (item.announcement.type === 'special') removeServeAnnouncement(item);
          else openServeAnnouncementMenu(e,item);
        };
        tools.append(removeBtn);
      }
      label.append(wrap);
      return row;
    }
    function removeServeAnnouncement(item) {
      if (!canManageRoster()) return;
      const a = item.announcement;
      const entries = calendar();
      const index = entries.findIndex(entry => entry === a || (entry.date === a.date && entry.type === a.type && entry.label === a.label));
      if (index < 0) { showToast('活動已變更，請重新選取'); return; }
      if (!window.confirm('確定刪除「' + displayDate(a.date) + ' ' + annLabel(a) + '」？')) return;
      if (!canManageRoster()) return;
      updateCalendar(entries.filter((_,i) => i !== index));
      showToast('已刪除特別活動');
    }
    function openServeAnnouncementMenu(e,item) {
      if (!canManageRoster()) return;
      document.getElementById('serve-ann-menu')?.remove();
      const menu = document.createElement('div');
      menu.id = 'serve-ann-menu';
      menu.className = 'fixed z-50 bg-white border border-[#C5DEC8] rounded-xl shadow-lg p-1 text-sm font-bold min-w-[128px]';
      const rect = e.currentTarget.getBoundingClientRect();
      menu.innerHTML = '<button type="button" data-a="restore" class="block w-full text-left px-3 py-2 hover:bg-[#EEF6EE] rounded-lg">恢復聚會</button><button type="button" data-a="delete" class="block w-full text-left px-3 py-2 text-[#C53030] hover:bg-[#FDECEC] rounded-lg">刪除整週</button>';
      document.body.append(menu);
      menu.style.left = Math.max(8,Math.min(rect.left,innerWidth-menu.offsetWidth-8))+'px';
      menu.style.top = Math.max(8,Math.min(rect.bottom+4,innerHeight-menu.offsetHeight-8))+'px';
      const close = () => { menu.remove(); document.removeEventListener('click',outside,true); };
      const outside = ev => { if (!menu.contains(ev.target)) close(); };
      document.addEventListener('click',outside,true);
      menu.onclick = ev => {
        const action = ev.target.closest('[data-a]')?.dataset.a;
        if (!action) return;
        close();
        if (!canManageRoster()) return;
        if (action === 'delete') {
          const idx = quarter().weeks.findIndex(w => w.id === item.week?.id);
          if (idx >= 0) deleteServeWeek(idx);
        } else {
          const a = item.announcement;
          updateCalendar(calendar().filter(entry => !(entry.date === a.date && entry.type === a.type)));
          showToast('已恢復該週聚會');
        }
      };
    }
    function renderMobileAnnouncement(item) {
      const card = document.createElement('div');
      card.className = 'roster-announcement mobile-announcement '+item.announcement.type;
      card.textContent = displayDate(item.date)+'　'+(item.announcement.type === 'pause' ? '' : CALENDAR_LABELS[item.announcement.type]+'　')+annLabel(item.announcement);
      if (canManageRoster()) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'serve-ann-remove';
        btn.textContent = item.announcement.type === 'special' ? '刪除' : '操作 ▾';
        btn.style.marginLeft = '8px';
        btn.onclick = e => { e.stopPropagation(); if (!canManageRoster()) return; if (item.announcement.type === 'special') removeServeAnnouncement(item); else openServeAnnouncementMenu(e,item); };
        card.append(btn);
      }
      return card;
    }

    // 齒輪＝小選單：後台管理、編輯／查看（只給 Admin、Superuser）
    let serveAdminMenuClose = null;
    function closeServeAdminMenu() { if (serveAdminMenuClose) serveAdminMenuClose(); }
    function refreshServeAdminModeMenu() {
      const menu = document.getElementById('serve-admin-menu');
      if (!menu) return;
      if (!serveIsAdmin() || !servePassOk() || menu.dataset.quarter !== currentQuarterKey) { closeServeAdminMenu(); return; }
      const editing = adminEditing();
      menu.querySelector('.serve-mode-toggle')?.classList.toggle('is-editing', editing);
      menu.querySelector('[data-m="view"]')?.setAttribute('aria-pressed', String(!editing));
      menu.querySelector('[data-m="edit"]')?.setAttribute('aria-pressed', String(editing));
    }
    function onAdminGearClick(ev) {
      if (!serveIsAdmin() || !servePassOk()) return;
      if (ev) ev.stopPropagation();
      let menu = document.getElementById('serve-admin-menu');
      if (menu) { closeServeAdminMenu(); return; }
      const btn = document.getElementById('roster-settings-button'), r = btn.getBoundingClientRect();
      menu = document.createElement('div');
      menu.id = 'serve-admin-menu';
      menu.dataset.quarter = currentQuarterKey;
      menu.className = 'fixed z-50 bg-white border border-[#C5DEC8] rounded-xl shadow-lg p-1 text-sm font-bold text-[#2C5E34] min-w-[180px]';
      menu.style.top = (r.bottom + 6) + 'px';
      menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
      const editing = adminEditing();
      menu.innerHTML =
        '<button type="button" data-m="settings" class="w-full text-left px-3 py-2 rounded-lg hover:bg-[#EEF6EE]">⚙️ 後台管理</button>' +
        (window.isSuperuser === true ? '' : '<button type="button" data-m="logout" class="w-full text-left px-3 py-2 rounded-lg hover:bg-[#EEF6EE]">✓ 結束編輯</button>') +
        '<div class="serve-mode-row"><span>本季模式</span><div class="serve-mode-toggle' + (editing ? ' is-editing' : '') + '" role="group" aria-label="本季模式">' +
        '<span class="serve-mode-thumb" aria-hidden="true"></span><button type="button" data-m="view" aria-pressed="' + !editing + '">查看</button>' +
        '<button type="button" data-m="edit" aria-pressed="' + editing + '">編輯</button></div></div>';
      document.body.append(menu);
      const outside = e => { if (!menu.contains(e.target) && !btn.contains(e.target)) close(); };
      const escape = e => { if (e.key === 'Escape') close(); };
      const close = () => {
        menu.remove();
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('click', outside, true);
        document.removeEventListener('keydown', escape);
        if (serveAdminMenuClose === close) serveAdminMenuClose = null;
      };
      serveAdminMenuClose = close;
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('click', outside, true);
      document.addEventListener('keydown', escape);
      menu.onclick = e => {
        e.stopPropagation();
        const m = e.target.closest('[data-m]'); if (!m) return;
        const k = m.getAttribute('data-m');
        if (k === 'settings') { close(); openServeSettings(); }
        else if (k === 'logout') { close(); serveLogout(); }
        else if (k === 'view' || k === 'edit') {
          if (!serveIsAdmin() || !servePassOk()) { close(); return; }
          if ((k === 'edit') !== adminEditing()) setAdminMode(k === 'edit');
          refreshServeAdminModeMenu();
        }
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
      const roleReady = serveRoleReady();
      const showGear = roleReady && serveIsAdmin() && servePassOk();
      if (gearBtn) gearBtn.hidden = !showGear;
      if (!showGear) closeServeAdminMenu(); else refreshServeAdminModeMenu();
      const loginBtn = document.getElementById('serve-login-button');
      // 按鈕寫動作不寫登入：「編輯」（沒登入才跳 Google 登入）→ 編輯中變「完成」（只結束 Serve 編輯，不登出 SR）；Admin 的「完成編輯」在齒輪選單
      if (loginBtn) {
        const signedIn = servePassOk(); // Serve 自己的登入（通行證），不是 SR 整站
        const awaitingSuperuser = !!serveEmail() && Array.isArray(window.ADMIN_WHITELIST) && window.ADMIN_WHITELIST.includes(serveEmail()) && !serveIsAdmin();
        loginBtn.hidden = !roleReady || showGear || awaitingSuperuser || typeof triggerAdminLogin !== 'function';
        loginBtn.textContent = signedIn ? '結束 ✓' : '編輯 ✏️';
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

