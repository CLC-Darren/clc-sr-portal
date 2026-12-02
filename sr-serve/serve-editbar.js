/* SR Serve：手機編輯工具列（Henry 2026-12-01）。
   只在手機／平板（觸控）正在格子裡打字時出現，貼在鍵盤正上方：復原／重做／完成。不打字時完全看不到、不佔版面。
   復原：格子裡有打字就先復原字；沒有就復原上一個動作（ServeUndo）。編輯的格子會自動捲到鍵盤上方。 */
(function () {
  if (!window.matchMedia || !(matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent))) return;
  const vv = window.visualViewport;
  const viewport = window.CLCViewport; // optional; v9 local fallback if unavailable
  const bar = document.createElement('div');
  bar.id = 'serve-edit-bar';
  bar.hidden = true;
  bar.innerHTML = '<button type="button" data-a="undo">↶ 復原</button><button type="button" data-a="redo">↷ 重做</button><button type="button" data-a="done" class="is-done">完成</button>';
  // Avoid Android's fixed-layer compositing/panning dependency. The bar is
  // an independent absolute overlay, measured against the visible viewport.
  bar.style.position = 'absolute';
  bar.style.top = '0px';
  bar.style.bottom = 'auto';
  bar.style.transform = 'translateZ(0)';
  document.body.append(bar);
  let editor = null, startText = '';
  const roster = document.getElementById('roster-scroll');
  const vk = navigator.virtualKeyboard;
  // Use the native visual-viewport resize policy for all touch browsers.
  // Do not let a successful but non-reporting overlay API suppress resizing.
  const android = /Android/i.test(navigator.userAgent);
  if (vk) { try { vk.overlaysContent = false; } catch (_) {} }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;bottom:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;';
  const insetProbe = document.createElement('div');
  insetProbe.setAttribute('aria-hidden', 'true');
  insetProbe.style.cssText = 'position:fixed;bottom:env(keyboard-inset-bottom,0px);left:0;width:0;height:env(keyboard-inset-height,0px);visibility:hidden;pointer-events:none;';
  document.body.append(probe,insetProbe);
  let savedMaxHeight = '', savedPadding = '';
  let dockFrame = 0, revealFrame = 0, focusVersion = 0;
  let lastGeometry = '', lastVisibleHeight = 0, blurSince = 0, lastRevealKey = '', closedHeight = 0;
  const debug = new URLSearchParams(location.search).get('kbdebug') === '1';
  let debugBox = null;
  let debugHistory = [], debugLast = '', debugReason = 'idle';
  const debugMode = matchMedia('(display-mode: standalone)').matches ? 'PWA' : 'browser';
  function debugLog(message) {
    if (!debugBox) return;
    const entry = Math.round(performance.now())+' '+message;
    debugHistory.push(entry); if (debugHistory.length > 8) debugHistory.shift();
    debugBox.textContent = 'KB v10 / '+debugMode+' / '+debugReason+'\n'+debugHistory.join('\n');
    debugBox.style.top = (window.scrollY+(vv?.offsetTop || 0)+5)+'px';
  }
  if (debug) {
    debugBox = document.createElement('pre');
    debugBox.style.cssText = 'position:absolute;top:5px;left:5px;max-width:95vw;z-index:2147483647;background:#123321;color:#fff;font:11px/1.3 monospace;padding:7px;border-radius:6px;pointer-events:none;white-space:pre-wrap;';
    document.body.append(debugBox);
    debugLog('ready; tap cell');
  }

  const isCellEditor = el => el && el.isContentEditable && el.closest && el.closest('#roster-tbody, #mobile-cards-list, #desktop-table-section');
  function geometry() {
    const fixed = probe.getBoundingClientRect().bottom || window.innerHeight;
    const layout = document.documentElement.clientHeight || window.innerHeight;
    const adapted = viewport?.read();
    // The parent rectangle is already in this frame's CSS coordinates.
    // Do not mix it with the frame's unrelated local keyboard insets.
    if (adapted?.source === 'parent') {
      const {top: viewTop, bottom, height: viewHeight} = adapted;
      return {fixed,visual:bottom,layout,viewTop,viewHeight,rectTop:0,rectHeight:0,insetHeight:0,bottom,offset:Math.max(0,fixed-bottom),source:'parent'};
    }
    // Preserve the tested standalone geometry and fallback in v1.
    const viewTop = vv && Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0;
    const viewHeight = vv && vv.height > 0 ? vv.height : window.innerHeight;
    const visual = viewTop + viewHeight;
    let rectTop = 0, rectHeight = 0;
    try { const r = vk?.boundingRect; if (r && r.height > 0 && r.top > 0) { rectTop = r.top; rectHeight = r.height; } } catch (_) {}
    const inset = insetProbe.getBoundingClientRect();
    const insetHeight = inset.height > 0 ? Math.max(0,fixed-inset.top) : 0;
    // Height loss is independent of caret position. offsetTop accounts for
    // any automatic pan only when the browser actually pans the viewport.
    let bottom = Math.min(fixed,visual,layout,window.innerHeight);
    if (rectTop > 0) bottom = Math.min(bottom,rectTop);
    if (insetHeight > 0) bottom = Math.min(bottom,fixed-insetHeight);
    return {fixed,visual,layout,viewTop,viewHeight,rectTop,rectHeight,insetHeight,bottom,offset:Math.max(0,fixed-bottom),source:adapted?.source || 'legacy'};
  }
  // The keyboard and the editor have independent layout responsibilities:
  // docking never calls scrollBy or modifies the table's dimensions.
  function dock(g) {
    if (bar.hidden) return;
    const target = Math.max(g.viewTop, g.bottom - bar.offsetHeight);
    const actual = bar.getBoundingClientRect().top;
    const delta = target - actual;
    if (Math.abs(delta) > 0.5) {
      bar.style.top = ((parseFloat(bar.style.top) || 0) + delta) + 'px';
    }
    // Measure once more after browser scroll anchoring/layout changes.
    const remaining = g.bottom - bar.getBoundingClientRect().bottom;
    if (Math.abs(remaining) > 1 && g.bottom - bar.offsetHeight >= g.viewTop)
      bar.style.top = ((parseFloat(bar.style.top) || 0) + remaining) + 'px';
  }

  function keyboardIsVisible(g) {
    return g.rectHeight > 60 || g.insetHeight > 60 ||
      (closedHeight > 0 && closedHeight - g.viewHeight > 60) ||
      g.fixed - g.bottom > 60;
  }

  // Run continuously only during a real editing session. Even when the
  // browser doesn't emit scroll events for a top-half cell, keep docking.
  function trackDock() {
    dockFrame = 0;
    if (bar.hidden || !editor) return;
    const g = geometry();
    const active = document.activeElement;
    if (!editor.isConnected || !editor.isContentEditable) { hide('editor removed/disabled'); return; }
    if (isCellEditor(active) && active !== editor) { show(active); return; }
    const keyboard = keyboardIsVisible(g);
    if (active === editor || editor.contains(active)) blurSince = 0;
    else if (!blurSince) blurSince = Date.now();
    // Brief Android IME focus transitions should not hide a visible bar.
    // Explicit exits and permission loss still end the session immediately.
    if (blurSince && Date.now() - blurSince > (keyboard ? 750 : 350)) { hide('focus timeout: '+(active?.tagName || '-')); return; }

    dock(g);
    const key = [g.bottom,g.viewTop,g.viewHeight,g.fixed,g.rectTop,g.insetHeight].map(n=>Math.round(n)).join(':');
    if (key !== lastGeometry) {
      lastGeometry = key;
      if (keyboard || Math.abs(lastVisibleHeight-g.viewHeight)>1) requestReveal();
      lastVisibleHeight = g.viewHeight;
    }
    if (debugBox) {
      const sample = 'source='+g.source+' focus='+ (active===editor?'editor':active?.tagName||'-')+' kb='+keyboard+' hidden='+bar.hidden+'\nF/L/I='+[g.fixed,g.layout,window.innerHeight].map(Math.round).join('/')+' VV='+[g.viewHeight,g.viewTop].map(Math.round).join('/')+'\nVK='+[g.rectTop,g.rectHeight,g.insetHeight].map(Math.round).join('/')+' B/T='+[bar.getBoundingClientRect().bottom,g.bottom].map(Math.round).join('/')+'\nscroll='+Math.round(window.scrollY)+' barH='+bar.offsetHeight+' closed='+Math.round(closedHeight);
      if (sample !== debugLast) { debugLast = sample; debugLog(sample); }
    }
    dockFrame = requestAnimationFrame(trackDock);
  }

  function requestDock() {
    if (!bar.hidden && !dockFrame) dockFrame = requestAnimationFrame(trackDock);
  }

  // This second, independent step only adjusts the table for a keyboard
  // that actually covers usable space; scroll a cell only when it is hidden.
  function revealEditor() {
    revealFrame = 0;
    if (bar.hidden || !editor || !editor.isConnected) return;
    const g = geometry();
    dock(g);
    const barTop = bar.getBoundingClientRect().top;
    const keyboard = keyboardIsVisible(g);
    const covered = Math.max(0, window.innerHeight - g.bottom);
    const padding = Math.ceil(covered + bar.offsetHeight + 8) + 'px';
    if (document.body.style.paddingBottom !== padding) document.body.style.paddingBottom = padding;
    if (!keyboard) { if (roster) roster.style.maxHeight = savedMaxHeight; return; }
    if (roster && roster.contains(editor)) {
      const header = roster.querySelector('thead');
      const headerHeight = header ? header.getBoundingClientRect().height : 0;
      const cellHeight = Math.min(90, Math.max(36, editor.getBoundingClientRect().height));
      const minHeight = headerHeight + cellHeight + 12;
      let rect = roster.getBoundingClientRect();
      const cell = editor.getBoundingClientRect();
      const headerBottom = header ? header.getBoundingClientRect().bottom : rect.top;
      const upper = Math.max(g.viewTop, rect.top, headerBottom) + 4;
      const lower = Math.min(barTop, rect.bottom) - 6;
      const maxHeight = Math.max(minHeight, barTop - rect.top - 4) + 'px';
      const key = [Math.round(barTop),Math.round(rect.top),maxHeight].join(':');
      // An upper cell that is already visible must not trigger a viewport pan.
      if (key !== lastRevealKey) {
        lastRevealKey = key;
        if (roster.style.maxHeight !== maxHeight) roster.style.maxHeight = maxHeight;
      }
      if (cell.bottom > lower || cell.top < upper) {
        if (barTop - rect.top < minHeight && rect.top > g.viewTop) {
          window.scrollBy(0, Math.min(rect.top-g.viewTop,minHeight-(barTop-rect.top)+6));
        }
        rect = roster.getBoundingClientRect();
        const now = editor.getBoundingClientRect();
        const top = Math.max(g.viewTop,rect.top,header?.getBoundingClientRect().bottom||rect.top)+4;
        const bottom = Math.min(bar.getBoundingClientRect().top,rect.bottom)-6;
        if (now.bottom > bottom) roster.scrollTop += now.bottom-bottom;
        else if (now.top < top) roster.scrollTop -= top-now.top;
      }
    } else {
      const cell = editor.getBoundingClientRect();
      if (cell.bottom > barTop-8) window.scrollBy(0,cell.bottom-barTop+8);
      else if (cell.top < g.viewTop+8) window.scrollBy(0,cell.top-g.viewTop-8);
    }
    // The continuous dock loop repositions the bar after any table/page scroll.
  }

  function requestReveal() {
    if (!bar.hidden && !revealFrame) revealFrame = requestAnimationFrame(revealEditor);
  }

  function recordClosedHeight() {
    if (bar.hidden && !isCellEditor(document.activeElement)) closedHeight = geometry().viewHeight;
  }
  recordClosedHeight();

  function show(el) {
    if (editor === el && !bar.hidden) { blurSince = 0; requestDock(); return; }
    if (bar.hidden) {
      savedMaxHeight = roster ? roster.style.maxHeight : '';
      savedPadding = document.body.style.paddingBottom;
      lastGeometry = ''; lastVisibleHeight = 0; lastRevealKey = '';
      if (!closedHeight) closedHeight = geometry().viewHeight;
    }
    editor = el; startText = el.innerText; blurSince = 0;
    debugReason = 'editing'; debugLast = ''; debugLog('focusin');
    bar.hidden = false;
    const version = ++focusVersion;
    dock(geometry());
    requestDock(); requestReveal();
    [80,250,500,850,1200].forEach(ms => setTimeout(() => {
      if (version === focusVersion && editor === el) { requestDock(); requestReveal(); }
    },ms));
  }
  function hide(reason = 'explicit') {
    if (bar.hidden) return;
    editor = null; bar.hidden = true; ++focusVersion;
    cancelAnimationFrame(dockFrame); cancelAnimationFrame(revealFrame);
    dockFrame = 0; revealFrame = 0; blurSince = 0; lastGeometry = '';
    if (roster) roster.style.maxHeight = savedMaxHeight;
    document.body.style.paddingBottom = savedPadding;
    debugReason = reason; debugLog('HIDE: '+reason);
  }

  document.addEventListener('focusin', e => { if (isCellEditor(e.target)) show(e.target); });
  document.addEventListener('focusout', () => { if (!bar.hidden) { debugLog('focusout'); requestDock(); } });
  document.addEventListener('pointerdown', e => {
    if (bar.hidden) { recordClosedHeight(); return; }
    if (bar.contains(e.target) || editor?.contains(e.target) || isCellEditor(e.target)) return;
    // End only on a genuine outside interaction, not an IME focusout.
    if (!e.target.closest?.('#roster-tbody, #mobile-cards-list, #cell-context-menu')) hide('outside pointer');
  }, true);
  function viewportChanged() {
    if (bar.hidden) recordClosedHeight();
    else { requestDock(); requestReveal(); }
  }
  window.addEventListener('resize', viewportChanged);
  window.addEventListener('scroll', requestDock, {passive:true});
  window.addEventListener('orientationchange', viewportChanged);
  if (vv) {
    vv.addEventListener('resize', viewportChanged);
    vv.addEventListener('scroll', requestDock);
  }
  if (vk) vk.addEventListener('geometrychange', viewportChanged);
  if (viewport && window.parent !== window) viewport.subscribe(viewportChanged);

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
    if (a === 'done') { if (el) el.blur(); hide('done'); return; }
    const typed = el && el.innerText !== startText;
    if (typed) { document.execCommand(a); return; }
    if (el) el.blur();
    if (window.ServeUndo) a === 'undo' ? ServeUndo.undo() : ServeUndo.redo();
  }
})();
