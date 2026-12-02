/* SR Serve：手機編輯工具列（Henry 2026-12-01）。
   只在手機／平板（觸控）正在格子裡打字時出現，貼在鍵盤正上方：復原／重做／完成。不打字時完全看不到、不佔版面。
   復原：格子裡有打字就先復原字；沒有就復原上一個動作（ServeUndo）。編輯的格子會自動捲到鍵盤上方。 */
(function () {
  if (!window.matchMedia || !(matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent))) return;
  const vv = window.visualViewport;
  const bar = document.createElement('div');
  bar.id = 'serve-edit-bar';
  bar.hidden = true;
  bar.innerHTML = '<button type="button" data-a="undo">↶ 復原</button><button type="button" data-a="redo">↷ 重做</button><button type="button" data-a="done" class="is-done">完成</button>';
  document.body.append(bar);
  let editor = null, startText = '';
  const roster = document.getElementById('roster-scroll');
  const vk = navigator.virtualKeyboard;
  // Configure the keyboard mode BEFORE any editor receives focus. Chromium
  // can ignore a mode change made after the IME has already begun opening.
  const android = /Android/i.test(navigator.userAgent);
  let overlayEnabled = false;
  if (android && vk) {
    try { vk.overlaysContent = true; overlayEnabled = vk.overlaysContent; } catch (_) {}
  }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;bottom:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;';
  const insetProbe = document.createElement('div');
  insetProbe.setAttribute('aria-hidden', 'true');
  insetProbe.style.cssText = 'position:fixed;bottom:env(keyboard-inset-bottom,0px);left:0;width:0;height:env(keyboard-inset-height,0px);visibility:hidden;pointer-events:none;';
  document.body.append(probe,insetProbe);
  let savedMaxHeight = '', savedPadding = '';
  let frame = 0, needsReveal = false, focusVersion = 0;
  let geometryTimer = 0, lastGeometry = '', openedAt = 0, fallbackTried = false;
  let baseline = 0;
  const debug = new URLSearchParams(location.search).get('kbdebug') === '1';
  let debugBox = null;
  if (debug) {
    debugBox = document.createElement('pre');
    debugBox.style.cssText = 'position:fixed;top:5px;left:5px;max-width:95vw;z-index:99999;background:#123321;color:#fff;font:11px/1.3 monospace;padding:7px;border-radius:6px;pointer-events:none;white-space:pre-wrap;';
    document.body.append(debugBox);
    debugBox.textContent = 'Keyboard docking v6 · tap an editable cell';
  }

  const isCellEditor = el => el && el.isContentEditable && el.closest && el.closest('#roster-tbody, #mobile-cards-list, #desktop-table-section');
  function geometry() {
    const fixed = probe.getBoundingClientRect().bottom || window.innerHeight;
    const visual = vv && vv.height > 0 ? vv.offsetTop + vv.height : window.innerHeight;
    const layout = document.documentElement.clientHeight || window.innerHeight;
    let rectTop = 0, rectHeight = 0;
    try { const r = vk?.boundingRect; if (r && r.height > 0 && r.top > 0) { rectTop = r.top; rectHeight = r.height; } } catch (_) {}
    const inset = insetProbe.getBoundingClientRect();
    const insetHeight = inset.height > 0 ? Math.max(0, fixed - inset.top) : 0;
    let bottom = Math.min(fixed, visual, window.innerHeight, layout);
    // The keyboard rect is a layout-viewport coordinate, not a delta.
    // CSS env is a second independent signal, used if the rect is unavailable.
    if (overlayEnabled) {
      if (rectTop > 0) bottom = Math.min(bottom, rectTop);
      else if (insetHeight > 0) bottom = Math.min(bottom, fixed - insetHeight);
    }
    return {fixed,visual,layout,rectTop,rectHeight,insetHeight,bottom,offset:Math.max(0,fixed-bottom)};
  }
  function watchGeometry() {
    if (bar.hidden || !editor || !editor.isConnected) { hide(); return; }
    let g = geometry();
    // If overlay is accepted but returns no usable geometry, fall back once
    // to the native resizes-content mode rather than guessing a keyboard size.
    if (overlayEnabled && !fallbackTried && Date.now() - openedAt > 900 &&
        !g.rectTop && !g.insetHeight && g.bottom >= baseline - 60) {
      fallbackTried = true;
      try { vk.overlaysContent = false; overlayEnabled = vk.overlaysContent; } catch (_) {}
      g = geometry();
    }
    const key = [g.fixed,g.visual,g.layout,g.rectTop,g.insetHeight,g.bottom,vv?.offsetTop||0].map(n=>Math.round(n)).join(':');
    if (key !== lastGeometry) { lastGeometry = key; schedule(true); }
    if (debugBox) debugBox.textContent = 'Keyboard docking v6\nmode: '+(overlayEnabled?'overlay':'resize')+'\nfixed: '+Math.round(g.fixed)+' visual: '+Math.round(g.visual)+' layout: '+Math.round(g.layout)+'\nkeyboard top: '+Math.round(g.rectTop)+' height: '+Math.round(g.rectHeight)+'\nCSS inset: '+Math.round(g.insetHeight)+' bottom: '+Math.round(g.bottom)+' offset: '+Math.round(g.offset)+'\nbar bottom: '+Math.round(bar.getBoundingClientRect().bottom);
  }
  function place(reveal) {
    if (bar.hidden || !editor || !editor.isConnected) return;
    const g = geometry(), bottom = g.bottom;
    // Anchor to the actual CSS fixed viewport edge, not an assumed top
    // coordinate. Clamp the offset to avoid placing the bar below the screen.
    bar.style.top = 'auto';
    bar.style.bottom = g.offset + 'px';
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
      baseline = geometry().bottom;
      openedAt = Date.now(); lastGeometry = ''; fallbackTried = false;
      clearInterval(geometryTimer);
      geometryTimer = setInterval(watchGeometry, 120);
    }
    editor = el; startText = el.innerText;
    bar.hidden = false;
    const version = ++focusVersion;
    schedule(true);
    // Some Android keyboards report their geometry after the opening animation.
    [0, 80, 180, 350, 500, 850, 1200].forEach(ms => setTimeout(() => {
      if (version === focusVersion && editor === el) schedule(true);
    }, ms));
  }
  function hide() {
    if (bar.hidden) return;
    editor = null; bar.hidden = true; ++focusVersion;
    clearInterval(geometryTimer); geometryTimer = 0; lastGeometry = '';
    if (roster) roster.style.maxHeight = savedMaxHeight;
    document.body.style.paddingBottom = savedPadding;
    if (debugBox) debugBox.textContent = 'Keyboard docking v6 · tap an editable cell';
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
  if (vk) vk.addEventListener('geometrychange', () => { watchGeometry(); schedule(true); });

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
    if (a === 'done') { if (el) el.blur(); hide(); return; }
    const typed = el && el.innerText !== startText;
    if (typed) { document.execCommand(a); return; }
    if (el) el.blur();
    if (window.ServeUndo) a === 'undo' ? ServeUndo.undo() : ServeUndo.redo();
  }
})();
