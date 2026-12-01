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

  const isCellEditor = el => el && el.isContentEditable && el.closest && el.closest('#roster-tbody, #mobile-cards-list, #desktop-table-section');
  function place() {
    if (bar.hidden) return;
    const h = bar.offsetHeight;
    const top = vv ? vv.offsetTop + vv.height - h : window.innerHeight - h;
    bar.style.top = Math.max(0, top) + 'px';
  }
  function show(el) {
    editor = el; startText = el.innerText;
    bar.hidden = false; place();
    setTimeout(() => { place(); try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (_) {} }, 350);
  }
  function hide() { editor = null; bar.hidden = true; }

  document.addEventListener('focusin', e => { if (isCellEditor(e.target)) show(e.target); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!isCellEditor(document.activeElement)) hide(); }, 0));
  if (vv) { vv.addEventListener('resize', place); vv.addEventListener('scroll', place); }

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
