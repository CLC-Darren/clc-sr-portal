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
    let serveResolvedAuthEmail = null;
    function serveRoleReady() { return serveResolvedAuthEmail !== null && serveResolvedAuthEmail === serveEmail(); }
    // 按「編輯」登入成功後，手機卡片自動切到表格（可編輯）
    let serveLoginPending = false;
    let pendingServeCell = null;
    let servePopupInFlight = false;
    // 「編輯」：SR 已登入就直接拿 Serve 通行證；沒登入才跳 Google 登入。「完成」只收回 Serve 通行證，SR 照樣登入。
    function serveLoginEdit() {
      if (servePassOk()) { serveLogout(); return; }
      if (serveEmail()) { servePassGrant(); serveLoginPending = true; syncAdminUiState(); showToast('已進入編輯'); return; }
      serveLoginPending = true; if (typeof triggerAdminLogin === 'function') triggerAdminLogin();
    }
    function serveLogout() { pendingServeCell = null; servePassRevoke(); syncAdminUiState(); showToast('已結束編輯'); }
    // 有動作就延長通行證（30 分鐘沒動作才過期）
    (function () {
      let last = 0;
      ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(t => addEventListener(t, () => {
        if (Date.now() - last < 15000 || !servePassOk()) return;
        last = Date.now(); servePassGrant();
      }, { capture: true, passive: true }));
    })();
    function afterServeLogin() {
      if (!serveLoginPending || !serveEmail() || !serveRoleReady()) return;
      serveLoginPending = false;
      servePassGrant();
      const b = document.querySelector('#roster-view-switch [data-roster-view="table"]');
      if (b && !document.body.classList.contains('roster-table-view')) b.click();
    }
    function syncAdminUiState() {
      afterServeLogin();
      const pass = servePassOk();
      const state = `${serveRoleReady()}:${serveEmail()}:${serveIsAdmin()}:${rosterLoaded}:${leaderCols().join(',')}:${currentQuarterKey}:${adminEditing()}:${pass}`;
      if (state === lastKnownEditState) { resumeServeCell(); return; }
      if (!pass && servePassTime() && serveEmail()) { servePassRevoke(); showToast('30 分鐘沒有動作，已自動結束編輯'); }
      lastKnownEditState = state;
      afterServeLogin();
      renderRosterSettings();
      renderDesktopTable();
      renderMobileCards();
      resumeServeCell();
    }

    // A prompt is an entry point only. It must never change admin mode,
    // configured quarter/time, or the assigned columns.
    function describeServeCell(td) {
      if (!td || !td.closest('#roster-tbody')) return null;
      const d = td.dataset;
      let col = d.colKey;
      let kind = 'name';
      if (!col && td.querySelector('input[data-song-row]')) { col = 'worship'; kind = 'song'; }
      if (!col && d.gridCol === '5' && td.querySelector('.editable-cell')) { col = 'usher'; kind = 'tag'; }
      if (!col && d.gridCol === '8' && td.querySelector('.editable-cell')) { col = 'shuttle'; kind = 'tag'; }
      if (!col || !Object.hasOwn(SERVE_COLS, col)) return null;
      const item = d.weekIdx !== undefined ? quarter().weeks[Number(d.weekIdx)] :
        rosterSchedule().filter(x => !x.announcement)[Math.floor(Number(d.globalRow) / 6)]?.week;
      if (!item || !item.id) return null;
      return { q: currentQuarterKey, col, kind, weekId: item.id, row: d.rowIdx ?? String(Number(d.globalRow) % 6) };
    }
    function findServeCell(ref) {
      if (!ref || ref.q !== currentQuarterKey) return null;
      return [...document.querySelectorAll('#roster-tbody td')].find(td => {
        const d = describeServeCell(td);
        return d && d.col === ref.col && d.kind === ref.kind && d.weekId === ref.weekId && d.row === ref.row;
      }) || null;
    }
    function showServeEditDialog(title, message, actionLabel, action) {
      document.getElementById('serve-edit-prompt')?.remove();
      const dialog = document.createElement('dialog');
      dialog.id = 'serve-edit-prompt';
      dialog.setAttribute('aria-labelledby', 'serve-edit-prompt-title');
      dialog.style.cssText = 'position:fixed;inset:0;margin:auto;width:min(90vw,380px);max-width:380px;border:1px solid #C5DEC8;border-radius:18px;padding:22px;background:#fff;color:#1E3323;box-shadow:0 16px 50px #183a2440;z-index:100;';
      dialog.innerHTML = '<style>#serve-edit-prompt::backdrop{background:rgba(18,35,24,.42)}</style><h2 id="serve-edit-prompt-title" class="text-xl font-black text-[#2C5E34] mb-3"></h2><p class="text-base leading-relaxed mb-5"></p><div class="flex gap-2"><button type="button" data-no class="flex-1 rounded-xl border border-[#C5DEC8] px-3 py-3 font-bold text-[#2C5E34]"></button><button type="button" data-yes class="flex-1 rounded-xl bg-[#3D7A47] px-3 py-3 text-white font-black"></button></div>';
      dialog.querySelector('h2').textContent = title;
      dialog.querySelector('p').textContent = message;
      const no = dialog.querySelector('[data-no]'), yes = dialog.querySelector('[data-yes]');
      no.textContent = action ? '繼續查看' : '知道了';
      yes.textContent = actionLabel || '';
      yes.hidden = !action;
      const close = () => { dialog.close(); dialog.remove(); };
      no.onclick = close;
      yes.onclick = () => { close(); if (action) action(); };
      dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
      document.body.append(dialog);
      dialog.showModal();
    }
    function focusRequestedServeCell(ref) {
      if (!ref || ref.q !== currentQuarterKey || !canEditCol(ref.col)) return false;
      const td = findServeCell(ref);
      if (!td) return false;
      const target = td.querySelector('[contenteditable="true"], input:not([readonly]), select:not([disabled])');
      if (!target) return false;
      const r = Number(td.dataset.globalRow), c = Number(td.dataset.gridCol ?? td.dataset.gridColStart);
      if (Number.isFinite(r) && Number.isFinite(c)) {
        extraRanges = [];
        selectionRange = {startR:r,startC:c,endR:r,endC:c};
        updateSelectionVisuals();
      }
      if (target.matches('.roster-name-editor, input[data-song-row]')) startTouchEdit(td);
      else { target.focus(); if (target.isContentEditable) { const range = document.createRange(); range.selectNodeContents(target); range.collapse(false); const sel = window.getSelection(); if (sel) { sel.removeAllRanges(); sel.addRange(range); } } }
      return true;
    }
    function resumeServeCell() {
      const ref = pendingServeCell;
      if (!ref || servePopupInFlight || !serveEmail() || !servePassOk() || !rosterLoaded) return;
      // The shared header resolves role state asynchronously after Firebase auth.
      if (window.clcSiteUser?.email !== serveEmail()) return;
      pendingServeCell = null;
      if (ref.q !== currentQuarterKey) return;
      if (focusRequestedServeCell(ref)) return;
      if (!serveIsAdmin() && !canEditCol(ref.col)) showServeReadOnlyNotice();
    }
    function startServeCellLogin() {
      if (servePopupInFlight) return;
      if (window.clcGuestView) {
        pendingServeCell = null;
        if (typeof triggerAdminLogin === 'function') triggerAdminLogin();
        return;
      }
      if (!window.auth || !window.firebase) {
        pendingServeCell = null;
        showToast('登入服務尚未就緒，請重新整理後再試');
        return;
      }
      // Called synchronously by the central confirmation button: preserve the
      // browser user gesture and bypass One Tap / its anchored fallback.
      servePopupInFlight = true;
      serveLoginPending = true;
      const fallback = document.getElementById('clcGoogleFallback');
      if (fallback) fallback.querySelector('[data-x]')?.click();
      try { window.google?.accounts?.id?.cancel(); } catch (_) {}
      const finish = () => { servePopupInFlight = false; };
      const failed = error => {
        finish();
        serveLoginPending = false;
        pendingServeCell = null;
        const code = error?.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
        showServeEditDialog('登入未完成', code === 'auth/popup-blocked'
          ? '瀏覽器阻擋了 Google 登入視窗。請允許此網站的彈出式視窗後再試。'
          : 'Google 登入失敗，請重新試一次。' + (code ? '（' + code + '）' : ''));
      };
      try {
        window.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).then(() => {
          finish();
          syncAdminUiState();
        }, failed);
      } catch (error) { failed(error); }
    }
    function showServeReadOnlyNotice() {
      showServeEditDialog('目前為查看模式', '請於開放編輯區間編輯，或洽Admin開放修改。');
    }
    function requestServeCellEdit(td) {
      const ref = describeServeCell(td);
      if (!ref || servePopupInFlight || !rosterLoaded || canEditCol(ref.col)) return;
      // Admins know the gear override; stay quietly read-only in view mode.
      if (serveEmail() && serveIsAdmin() && !adminEditing()) return;
      // The message is informational only: never grant or extend permissions.
      if (serveEmail() && !serveIsAdmin() && !leaderHere().includes(ref.col)) {
        showServeReadOnlyNotice();
        return;
      }
      if (servePassOk()) return;
      if (!serveEmail() && typeof triggerAdminLogin !== 'function') return;
      const signedIn = !!serveEmail();
      showServeEditDialog('進入編輯模式？',
        signedIn ? '目前為查看模式。進入編輯模式後，只能修改你有權限的欄位。' : '請先登入。系統將依照你的編輯時間及欄位權限開啟編輯。',
        signedIn ? '開始編輯' : '登入後編輯', () => {
          if (ref.q !== currentQuarterKey || !rosterLoaded || servePassOk()) return;
          if (serveEmail() && (serveIsAdmin() ? !adminEditing() : !leaderHere().includes(ref.col))) return;
          pendingServeCell = ref;
          if (serveEmail()) { serveLoginEdit(); resumeServeCell(); }
          else startServeCellLogin();
        });
    }

    window.addEventListener('clc-admin-changed', () => { serveResolvedAuthEmail = serveEmail(); syncAdminUiState(); });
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
