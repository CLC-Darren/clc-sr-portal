/* SR Serve：復原／重做（Ctrl/Cmd+Z、Ctrl+Y 或 Ctrl/Cmd+Shift+Z）。
   像 Google Sheets：只復原「這個瀏覽器分頁」自己的更動；那格之後被別人改過就跳過、不蓋掉別人的。
   每季各自一條紀錄，存在 sessionStorage（重新整理還在，關分頁就清掉）。
   正在格子裡打字時，交給瀏覽器原本的復原（只復原那一格的字）。 */
(function () {
  const KEY = 'srServeUndo.v1', MAX = 60;
  const J = v => JSON.stringify(v);
  let stacks = {};
  try { stacks = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (_) {}
  const persist = () => { try { sessionStorage.setItem(KEY, J(stacks)); } catch (_) {} };
  const stackOf = q => (stacks[q] ||= { undo: [], redo: [] });
  const base = {};
  let lastEditor = null, lastAt = 0, applying = false;

  const snap = () => JSON.parse(J({ weeks: quarter().weeks, calendar: calendar() }));

  // 列出不一樣的「最小格子」：陣列長度不同就整個陣列當一格
  function diff(a, b, path = [], out = []) {
    if (J(a) === J(b)) return out;
    const objA = a && typeof a === 'object', objB = b && typeof b === 'object';
    if (objA && objB && Array.isArray(a) === Array.isArray(b) && (!Array.isArray(a) || a.length === b.length)) {
      new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => diff(a[k], b[k], path.concat(k), out));
    } else out.push([path, a === undefined ? null : a, b === undefined ? null : b]);
    return out;
  }
  const getAt = (o, p) => p.reduce((v, k) => (v == null ? undefined : v[k]), o);
  function setAt(o, p, val) { const last = p[p.length - 1]; const parent = getAt(o, p.slice(0, -1)); if (parent != null) parent[last] = val; }

  function rebase(qKey) { if (!applying) base[qKey || currentQuarterKey] = snap(); }

  function record() {
    const q = currentQuarterKey;
    if (!base[q]) { base[q] = snap(); return; }
    const now = snap(), changes = diff(base[q], now);
    base[q] = now;
    if (!changes.length) return;
    const s = stackOf(q), top = s.undo[s.undo.length - 1];
    const el = document.activeElement && document.activeElement.isContentEditable ? document.activeElement : null;
    // 同一格連續打字合成一步
    if (top && el && el === lastEditor && Date.now() - lastAt < 60000) {
      for (const [p, from, to] of changes) {
        const hit = top.find(c => J(c[0]) === J(p));
        if (hit) hit[2] = to; else top.push([p, from, to]);
      }
    } else {
      s.undo.push(changes);
      if (s.undo.length > MAX) s.undo.shift();
    }
    s.redo = [];
    lastEditor = el; lastAt = Date.now();
    persist();
  }

  // 包住原本的存檔：每次存檔就記一筆（遠端資料進來時不記）
  const originalSave = saveRosterDraft;
  saveRosterDraft = function () {
    const r = originalSave.apply(this, arguments);
    if (!applying && !isApplyingRemoteSnapshot && canEditRoster()) record();
    return r;
  };

  // Recheck current permissions, including paths captured before a role
  // or editable-column change. Never consume an unauthorized history entry.
  function canApply(entry) {
    if (!canEditRoster() || !entry?.length) return false;
    if (canManageRoster()) return true;
    return entry.every(([path]) => {
      if (path[0] !== 'weeks' || path.length < 3) return false;
      const field = path[2];
      const col = field === 'songs' ? 'worship' : (TAG_COL[field] || field);
      return Object.hasOwn(SERVE_COLS,col) && canEditCol(col);
    });
  }
  function available(dir) {
    const list = stackOf(currentQuarterKey)[dir];
    return canApply(list[list.length-1]);
  }
  function step(dir) {
    if (!canEditRoster()) return;
    const q = currentQuarterKey, s = stackOf(q);
    const from = dir === 'undo' ? s.undo : s.redo, to = dir === 'undo' ? s.redo : s.undo;
    if (from.length && !canApply(from[from.length-1])) { showToast('目前權限無法復原或重做此項操作'); return; }
    const entry = from.pop();
    if (!entry) { showToast(dir === 'undo' ? '沒有可以復原的動作' : '沒有可以重做的動作'); return; }
    const state = snap();
    let done = 0, skipped = 0;
    for (const [p, before, after] of entry) {
      const expect = dir === 'undo' ? after : before, val = dir === 'undo' ? before : after;
      if (J(getAt(state, p) ?? null) === J(expect)) { setAt(state, p, JSON.parse(J(val))); done++; }
      else skipped++;
    }
    to.push(entry);
    lastEditor = null;
    if (done) {
      applying = true;
      try {
        quarter().weeks = state.weeks;
        quarter().calendar = state.calendar;
        localRosterSettings[q] = { ...(localRosterSettings[q] || {}), calendar: state.calendar };
        originalSave();
        renderDesktopTable(); renderMobileCards();
      } finally { applying = false; }
      base[q] = snap();
    }
    persist();
    showToast(skipped
      ? `${dir === 'undo' ? '已復原' : '已重做'}，${skipped} 格已被別人改過，所以跳過`
      : (dir === 'undo' ? '已復原' : '已重做'));
  }

  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const isUndo = k === 'z' && !e.shiftKey, isRedo = k === 'y' || (k === 'z' && e.shiftKey);
    if (!isUndo && !isRedo) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return; // 格子裡：瀏覽器原本的復原
    if (!canEditRoster()) return;
    e.preventDefault();
    step(isUndo ? 'undo' : 'redo');
  });

  window.ServeUndo = { rebase, undo: () => step('undo'), redo: () => step('redo'), canUndo: () => available('undo'), canRedo: () => available('redo') };
})();
