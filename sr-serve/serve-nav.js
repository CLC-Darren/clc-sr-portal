/* SR Serve：年、季頁籤、月份切換（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 2. YEAR, FOLDER QUARTER TABS & MONTH NAVIGATION LOGIC
    // =========================================================================
    function getQuarterUrlInfo(qKey) {
      const url = new URL(window.location.href);
      // Remove all existing query params and hash to produce the shortest possible URL (?q=2026-Q4)
      const shortPath = `${url.pathname}?q=${qKey}`;
      const shortFullUrl = `${url.origin}${shortPath}`;
      return {
        fullUrl: shortFullUrl,
        shortcutPath: shortPath
      };
    }

    function updateUrlQuarterParam(qKey) {
      try {
        window.history.replaceState(null, '', `?q=${qKey}`);
      } catch (_) {}
    }

    function switchYear(yearVal) {
      const qCode = currentQuarterKey.split('-')[1] || 'Q1';
      switchQuarter(`${yearVal}-${qCode}`);
    }

    function switchQuarter(qKey, syncUrl = true) {
      ensureQuarterExists(qKey);
      currentQuarterKey = qKey;
      const yearPart = qKey.split('-')[0];
      const yearSel = document.getElementById('year-selector');
      if (yearSel) yearSel.value = yearPart;
      if (syncUrl) updateUrlQuarterParam(qKey);

      showRosterDraftStatus();
      subscribeQuarterFromFirebase(qKey);
      renderRosterSettings();
      resetRosterSearch();
      selectedMonthFilter = 'ALL';
      selectionRange = { startR: 0, startC: 0, endR: 0, endC: 0 };
      updateQuarterHeaderAndTabs();
      renderDesktopTable();
      renderMobileCards();
      const q = quarterStore[qKey];
      showToast(`已切換至 ${q.year} 年 ${q.title}`);
    }

    // Derive valid navigation from the existing supported year/quarter controls.
    function adjacentRosterQuarter(delta) {
      const [year, code] = currentQuarterKey.split('-');
      const serial = Number(year) * 4 + Number(code.slice(1)) - 1 + delta;
      const nextYear = String(Math.floor(serial / 4));
      const years = [...document.getElementById('year-selector').options].map(o => o.value);
      return years.includes(nextYear) ? nextYear + '-Q' + (serial % 4 + 1) : null;
    }
    function stepRosterQuarter(delta) {
      const qKey = adjacentRosterQuarter(delta);
      if (qKey) switchQuarter(qKey);
    }
    function updateQuarterStepNav() {
      for (const [id,delta] of [['quarter-prev',-1],['quarter-next',1]]) {
        const btn = document.getElementById(id);
        const qKey = adjacentRosterQuarter(delta);
        if (!btn) continue;
        btn.disabled = !qKey;
        btn.title = qKey ? qKey.replace('-', ' ') : (delta < 0 ? '已是最早季度' : '已是最後季度');
      }
    }

    function renderQuarterFolderTabs() {
      const container = document.getElementById('quarter-folder-tabs');
      if (!container) return;
      const yearPart = currentQuarterKey.split('-')[0];
      container.innerHTML = '';

      QUARTER_DEFS.forEach(qDef => {
        const qKey = `${yearPart}-${qDef.q}`;
        const isActive = currentQuarterKey === qKey;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'tab';
        btn.setAttribute('aria-selected', String(isActive));
        btn.className = `folder-tab-btn${isActive ? ' is-active' : ''}`;
        btn.title = `${yearPart} ${qDef.q} — 點擊切換，按右鍵可複製短網址與捷徑`;
        btn.textContent = qDef.q;

        btn.onclick = () => {
          closeFolderTabContextMenu();
          if (currentQuarterKey !== qKey) {
            switchQuarter(qKey);
          }
        };

        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          openFolderTabContextMenu(e.clientX, e.clientY, qKey, `${yearPart} ${qDef.q}`);
        });

        container.appendChild(btn);
      });
    }

    const folderMenu = document.getElementById('folder-tab-context-menu');
    let contextMenuTargetQKey = '';

    function openFolderTabContextMenu(x, y, qKey, labelText) {
      contextMenuTargetQKey = qKey;
      const { fullUrl, shortcutPath } = getQuarterUrlInfo(qKey);
      document.getElementById('folder-tab-menu-header').textContent = labelText;
      document.getElementById('ctx-full-url-preview').textContent = fullUrl;
      document.getElementById('ctx-shortcut-preview').textContent = shortcutPath;

      folderMenu.hidden = false;
      const rect = folderMenu.getBoundingClientRect();
      const left = Math.min(x, window.innerWidth - rect.width - 10);
      const top = Math.min(y, window.innerHeight - rect.height - 10);
      folderMenu.style.left = `${Math.max(8, left)}px`;
      folderMenu.style.top = `${Math.max(8, top)}px`;
    }

    function closeFolderTabContextMenu() {
      if (folderMenu) folderMenu.hidden = true;
    }

    function copyToClipboardWithFeedback(text, message) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast(message)).catch(() => {
          copyTextFallback(text);
          showToast(message);
        });
      } else {
        copyTextFallback(text);
        showToast(message);
      }
    }

    document.getElementById('ctx-copy-full-url').addEventListener('click', () => {
      if (!contextMenuTargetQKey) return;
      const { fullUrl } = getQuarterUrlInfo(contextMenuTargetQKey);
      copyToClipboardWithFeedback(fullUrl, `已複製短網址：${fullUrl}`);
      closeFolderTabContextMenu();
    });

    document.getElementById('ctx-copy-shortcut-path').addEventListener('click', () => {
      if (!contextMenuTargetQKey) return;
      const { shortcutPath } = getQuarterUrlInfo(contextMenuTargetQKey);
      copyToClipboardWithFeedback(shortcutPath, `已複製捷徑路徑：${shortcutPath}`);
      closeFolderTabContextMenu();
    });

    document.addEventListener('click', (e) => {
      if (folderMenu && !folderMenu.hidden && !folderMenu.contains(e.target)) {
        closeFolderTabContextMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeFolderTabContextMenu();
    });

    function setMonthFilter(monthVal) {
      selectedMonthFilter = monthVal;
      selectionRange = { startR: 0, startC: 0, endR: 0, endC: 0 };
      updateQuarterHeaderAndTabs();
      renderDesktopTable();
      renderMobileCards();
    }

    function getActiveWeeks() {
      const q = quarter();
      return q.weeks
        .map((week, realIdx) => ({ week, realIdx }))
        .filter(item => selectedMonthFilter === 'ALL' || item.week.month === Number(selectedMonthFilter));
    }

    function updateQuarterHeaderAndTabs() {
      const q = quarter();
      const yearSelEl = document.getElementById('year-selector');
      if (yearSelEl) yearSelEl.value = q.year;
      document.getElementById('header-title-display').textContent = q.title;
      document.title = `${q.year} ${q.title}`;
      renderQuarterFolderTabs();
      updateQuarterStepNav();

      const activeWeeks = rosterSchedule().filter(item => !item.announcement);
      const weekCountText = `共 ${activeWeeks.length} 週聚會`;
      document.getElementById('week-count-badge').textContent = weekCountText;
      document.getElementById('week-count-desktop').textContent = weekCountText;
    }

