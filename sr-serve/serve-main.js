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
    function serveLoginEdit() {
      if (serveEmail()) { serveLogout(); return; }
      serveLoginPending = true; if (typeof triggerAdminLogin === 'function') triggerAdminLogin();
    }
    function serveLogout() { if (typeof handleAdminLogout === 'function') handleAdminLogout(); }
    // 公用電腦防呆：登入後 30 分鐘沒有動作就自動登出（只在單獨開 Serve 時）
    (function () {
      const IDLE_MS = 30 * 60 * 1000;
      let lastActive = Date.now();
      ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(t => addEventListener(t, () => { lastActive = Date.now(); }, { capture: true, passive: true }));
      function check() {
        // 嵌在 SR／LinFamily 裡時不自動登出：登入是整站共用的，登出會把外層網站一起登出
        if (window.top !== window || !serveEmail() || !window.auth || Date.now() - lastActive < IDLE_MS) return;
        lastActive = Date.now();
        window.auth.signOut().then(() => { if (typeof applyAdminState === 'function') applyAdminState(false, ''); showToast('30 分鐘沒有動作，已自動登出'); });
      }
      setInterval(check, 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    })();
    function afterServeLogin() {
      if (!serveLoginPending || !serveEmail()) return;
      serveLoginPending = false;
      const b = document.querySelector('#roster-view-switch [data-roster-view="table"]');
      if (b && !document.body.classList.contains('roster-table-view')) b.click();
    }
    function syncAdminUiState() {
      const state = `${serveEmail()}:${serveIsAdmin()}:${rosterLoaded}:${leaderCols().join(',')}:${currentQuarterKey}:${adminEditing()}`;
      if (state === lastKnownEditState) return;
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
