/* SR Serve：手機編輯工具列（Henry 2026-12-01）。
   只在手機／平板（觸控）正在格子裡打字時出現，貼在鍵盤正上方：復原／重做／完成。不打字時完全看不到、不佔版面。
   復原：格子裡有打字就先復原字；沒有就復原上一個動作（ServeUndo）。編輯的格子會自動捲到鍵盤上方。 */
(function () {
  if (!window.matchMedia || !matchMedia('(pointer: coarse)').matches) return;
  const vv = window.visualViewport;
  const bar = document.createElement('div');
  bar.id = 'serve-edit-bar';
  bar.hidden = true;
  bar.innerHTML = '<button type="button" data-a="undo">↶ 復原</button><button type="button" data-a="redo">↷ 重做</button><button type="button" data-a="done" class="is-done">完成</button>';
  document.body.append(bar);
  let editor = null, startText = '';
  const roster = document.getElementById('roster-scroll');
  const vk = navigator.virtualKeyboard;
  const standalone = matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  let previousOverlay = null, savedMaxHeight = '', savedPadding = '';
  let frame = 0, needsReveal = false, focusVersion = 0;

  const isCellEditor = el => el && el.isContentEditable && el.closest && el.closest('#roster-tbody, #mobile-cards-list, #desktop-table-section');

  // In browser tabs (including Brave Private), let resizes-content handle
  // the keyboard. Overlay geometry can include browser chrome in its offset.
  // Only use the overlay API in installed apps, where it was needed.
  function visibleBottom() {
    const layoutBottom = document.documentElement.clientHeight || window.innerHeight;
    const visualBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const rect = standalone && vk && vk.overlaysContent && vk.boundingRect;
    if (rect && rect.height > 0) return Math.min(layoutBottom, visualBottom, rect.top);
    return visualBottom;
  }

  function place(reveal) {
    if (bar.hidden || !editor || !editor.isConnected) return;
    const bottom = visibleBottom();
    // Start at the actual fixed viewport edge. If the layout itself was
    // resized, bottom:0 is already flush; otherwise compensate only once
    // for the measured difference to the visible edge.
    bar.style.top = 'auto';
    bar.style.bottom = '0px';
    const inset = bar.getBoundingClientRect().bottom - bottom;
    if (Math.abs(inset) > 1) bar.style.bottom = inset + 'px';
    const barTop = bar.getBoundingClientRect().top;
    const viewTop = vv ? vv.offsetTop : 0;
    const covered = Math.max(0, window.innerHeight - bottom);
    const padding = Math.ceil(covered + bar.offsetHeight + 8) + 'px';
    if (document.body.style.paddingBottom !== padding) document.body.style.paddingBottom = padding;

    if (roster && roster.contains(editor)) {
      const header = roster.querySelector('thead');
      const headerHeight = header ? header.getBoundingClientRect().height : 0;
      const cellHeight = Math.min(90, Math.max(36, editor.getBoundingClientRect().height));
      const minHeight = headerHeight + cellHeight + 12;
      let rect = roster.getBoundingClientRect();
      if (reveal && barTop - rect.top < minHeight && rect.top > viewTop) {
        window.scrollBy(0, Math.min(rect.top - viewTop, minHeight - (barTop - rect.top) + 6));
        rect = roster.getBoundingClientRect();
      }
      const maxHeight = Math.max(minHeight, barTop - rect.top - 4) + 'px';
      if (roster.style.maxHeight !== maxHeight) roster.style.maxHeight = maxHeight;
      if (reveal) {
        rect = roster.getBoundingClientRect();
        const cell = editor.getBoundingClientRect();
        const headerBottom = header ? header.getBoundingClientRect().bottom : rect.top;
        const upper = Math.max(viewTop, rect.top, headerBottom) + 4;
        const lower = Math.min(barTop, rect.bottom) - 6;
        if (cell.bottom > lower) roster.scrollTop += cell.bottom - lower;
        else if (cell.top < upper) roster.scrollTop -= upper - cell.top;
      }
    } else if (reveal) {
      const cell = editor.getBoundingClientRect();
      if (cell.bottom > barTop - 8) window.scrollBy(0, cell.bottom - barTop + 8);
      else if (cell.top < viewTop + 8) window.scrollBy(0, cell.top - viewTop - 8);
    }
  }

  function schedule(reveal = false) {
    needsReveal = needsReveal || reveal;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const move = needsReveal;
      needsReveal = false;
      place(move);
    });
  }
  function show(el) {
    if (editor === el && !bar.hidden) { schedule(true); return; }
    if (bar.hidden) {
      savedMaxHeight = roster ? roster.style.maxHeight : '';
      savedPadding = document.body.style.paddingBottom;
      // Browser tabs use native resizing, avoiding conflicting keyboard modes.
      // Keep the overlay fallback for standalone apps.
      if (standalone && vk) {
        try {
          previousOverlay = vk.overlaysContent;
          vk.overlaysContent = true;
        } catch (_) { previousOverlay = null; }
      }
    }
    editor = el; startText = el.innerText;
    bar.hidden = false;
    const version = ++focusVersion;
    schedule(true);
    // Some Android keyboards report their geometry after the opening animation.
    [80, 250, 500, 850].forEach(ms => setTimeout(() => {
      if (version === focusVersion && editor === el) schedule(true);
    }, ms));
  }
  function hide() {
    if (bar.hidden) return;
    editor = null; bar.hidden = true; ++focusVersion;
    if (roster) roster.style.maxHeight = savedMaxHeight;
    document.body.style.paddingBottom = savedPadding;
    if (vk && previousOverlay !== null) {
      try { vk.overlaysContent = previousOverlay; } catch (_) {}
      previousOverlay = null;
    }
  }

  document.addEventListener('focusin', e => { if (isCellEditor(e.target)) show(e.target); });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!isCellEditor(document.activeElement)) hide();
  }, 0));
  window.addEventListener('resize', () => schedule(true));
  window.addEventListener('scroll', () => schedule(), { passive: true });
  window.addEventListener('orientationchange', () => schedule(true));
  if (vv) {
    vv.addEventListener('resize', () => schedule(true));
    vv.addEventListener('scroll', () => schedule());
  }
  if (vk) vk.addEventListener('geometrychange', () => schedule(true));

  // 按鈕不能搶走焦點（不然鍵盤會收起來）
  bar.addEventListener('mousedown', e => e.preventDefault());
  bar.addEventListener('touchstart', e => { if (e.target.closest('button')) e.preventDefault(); }, { passive: false });
  bar.addEventListener('touchend', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); act(b.dataset.a); } });
  bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(b.dataset.a); });

  let lastAct = 0;
  function act(a) {
    if (Date.now() - lastAct < 300) return; // touchend + click 只算一次
    lastAct = Date.now();
    const el = editor;
    if (a === 'done') { if (el) el.blur(); return; }
    const typed = el && el.innerText !== startText;
    if (typed) { document.execCommand(a); return; }
    if (el) el.blur();
    if (window.ServeUndo) a === 'undo' ? ServeUndo.undo() : ServeUndo.redo();
  }
})();
