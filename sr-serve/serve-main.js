/* SR Serve：共用小工具與啟動（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    function escapeHtml(str) {
      return (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function showToast(msg) {
      const box = document.getElementById('toast-box');
      document.getElementById('toast-text').textContent = msg;
      box.classList.remove('translate-y-24', 'opacity-0');
      setTimeout(() => {
        box.classList.add('translate-y-24', 'opacity-0');
      }, 2600);
    }

    const viewSwitch = document.getElementById('roster-view-switch');
    viewSwitch.addEventListener('click',event => {
      const button = event.target.closest('[data-roster-view]');
      if (!button) return;
      document.body.classList.toggle('roster-table-view',button.dataset.rosterView === 'table');
      for (const choice of viewSwitch.querySelectorAll('button')) {
        choice.setAttribute('aria-pressed',String(choice === button));
      }
      setRosterSearchOpen(false);
    });

    function resizeRosterViewport() {
      const viewport = document.getElementById('roster-scroll');
      const firstRow = viewport.querySelector('thead tr');
      viewport.style.setProperty('--roster-top',Math.max(0,viewport.getBoundingClientRect().top)+'px');
      if (firstRow.offsetHeight) viewport.style.setProperty('--roster-first-row',firstRow.getBoundingClientRect().height+'px');
    }
    window.addEventListener('resize',resizeRosterViewport);
    let lastKnownEditState;
    // 按「登入編輯」登入成功後，手機卡片自動切到表格（可編輯）
    let serveLoginPending = false;
    // 「登入編輯」：SR 已登入就直接拿 Serve 通行證；沒登入才跳 Google 登入。「登出」只收回 Serve 通行證，SR 照樣登入。
    function serveLoginEdit() {
      if (servePassOk()) { serveLogout(); return; }
      if (serveEmail()) { servePassGrant(); serveLoginPending = true; syncAdminUiState(); showToast('已登入 Serve 編輯'); return; }
      serveLoginPending = true; if (typeof triggerAdminLogin === 'function') triggerAdminLogin();
    }
    function serveLogout() { servePassRevoke(); syncAdminUiState(); showToast('已登出 Serve'); }
    // 有動作就延長通行證（30 分鐘沒動作才過期）
    (function () {
      let last = 0;
      ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(t => addEventListener(t, () => {
        if (Date.now() - last < 15000 || !servePassOk()) return;
        last = Date.now(); servePassGrant();
      }, { capture: true, passive: true }));
    })();
    function afterServeLogin() {
      if (!serveLoginPending || !serveEmail()) return;
      serveLoginPending = false;
      servePassGrant();
      const b = document.querySelector('#roster-view-switch [data-roster-view="table"]');
      if (b && !document.body.classList.contains('roster-table-view')) b.click();
    }
    function syncAdminUiState() {
      afterServeLogin();
      const pass = servePassOk();
      const state = `${serveEmail()}:${serveIsAdmin()}:${rosterLoaded}:${leaderCols().join(',')}:${currentQuarterKey}:${adminEditing()}:${pass}`;
      if (state === lastKnownEditState) return;
      if (!pass && servePassTime() && serveEmail()) { servePassRevoke(); showToast('30 分鐘沒有動作，已登出 Serve'); }
      lastKnownEditState = state;
      afterServeLogin();
      renderRosterSettings();
      renderDesktopTable();
      renderMobileCards();
    }
    window.addEventListener('clc-admin-changed', syncAdminUiState);
    setInterval(syncAdminUiState, 600);
    window.addEventListener('DOMContentLoaded', () => {
      restoreRosterDraft();
      const params = new URLSearchParams(location.search);
      const requestedQuarter = params.get('q') || params.get('quarter');
      if (requestedQuarter && /^202[67]-Q[1-4]$/.test(requestedQuarter)) {
        currentQuarterKey = requestedQuarter;
      }
      ensureQuarterExists(currentQuarterKey);
      document.getElementById('year-selector').value = currentQuarterKey.split('-')[0];
      showRosterDraftStatus();
      // Connect to Firebase initialized by the SR header as soon as ready
      subscribeQuarterFromFirebase(currentQuarterKey);
      let editingListener = watchRosterEditing();
      let fbRetryCount = 0;
      const fbBootTimer = setInterval(() => {
        fbRetryCount++;
        if (!firebaseUnsubscribe) subscribeQuarterFromFirebase(currentQuarterKey);
        if (!editingListener) editingListener = watchRosterEditing();
        syncAdminUiState();
        if ((firebaseUnsubscribe && editingListener) || fbRetryCount >= 15) {
          clearInterval(fbBootTimer);
        }
      }, 300);
      setVersionStatus(versionStatus, false);
      renderRosterSettings();
      resetRosterSearch();
      resizeRosterViewport();
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(resizeRosterViewport);
        document.querySelectorAll('body > header, #roster-search, .roster-table thead tr:first-child').forEach(box => observer.observe(box));
      }
      updateQuarterHeaderAndTabs();
      renderDesktopTable();
      renderMobileCards();
    });
