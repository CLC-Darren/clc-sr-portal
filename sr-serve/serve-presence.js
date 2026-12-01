/* SR Serve：線上狀態（像 Google Sheets 共同編輯）。
   - 登入 Serve 的人每 30 秒打卡一次到 Firestore serve_presence/{email}；選的格子一換就立刻更新。
   - 別人選中／正在編輯的格子，用他自己的顏色框起來，旁邊掛名字（同一季才顯示）。
   - 後台「線上狀態」列出登記的編輯者是否在線、最後上線時間。
   - 需要 firestore.rules 的 serve_presence 規則（Henry 發布）；沒發布前寫不進去，只是不顯示，不影響其他功能。 */
(function () {
  const COL = 'serve_presence', BEAT_MS = 30000, FRESH_MS = 75000;
  const COLORS = ['#E8710A', '#1A73E8', '#D93025', '#9334E6', '#188038', '#E52592', '#0B8A9E', '#B06000'];
  const colorOf = e => { let h = 0; for (const c of String(e)) h = (h * 31 + c.charCodeAt(0)) | 0; return COLORS[Math.abs(h) % COLORS.length]; };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let all = {};          // email -> presence data（含自己）
  let unsub = null, lastKey = '', lastBeat = 0, wrote = false, paintSig = '', paintedBody = null;

  const db = () => { try { return getFirestoreDb(); } catch (_) { return null; } };
  const me = () => serveEmail();
  const myName = () => { try { const u = firebase.auth().currentUser; return (u && u.displayName) || me().split('@')[0]; } catch (_) { return me(); } };
  const fresh = d => d && typeof d.atMs === 'number' && Date.now() - d.atMs < FRESH_MS;

  function myCell() {
    const a = document.activeElement;
    const editTd = a && a.isContentEditable && a.closest ? a.closest('#roster-tbody td[data-col-key]') : null;
    let td = editTd;
    if (!td && typeof selectionRange !== 'undefined' && selectionRange) {
      td = document.querySelector(`#roster-tbody td[data-global-row="${selectionRange.startR}"][data-grid-col="${selectionRange.startC}"][data-col-key]`);
    }
    return td ? { cell: `${td.dataset.weekIdx}:${td.dataset.colKey}:${td.dataset.rowIdx}`, editing: !!editTd } : { cell: null, editing: false };
  }

  function beat(force) {
    const d = db(), email = me();
    if (!d || !email || !servePassOk()) { if (wrote && d && email) { d.collection(COL).doc(email).delete().catch(() => {}); wrote = false; } return; }
    const c = myCell(), key = `${currentQuarterKey}|${c.cell}|${c.editing}`;
    if (!force && key === lastKey && Date.now() - lastBeat < BEAT_MS) return;
    lastKey = key; lastBeat = Date.now(); wrote = true;
    d.collection(COL).doc(email).set({
      email, name: myName().slice(0, 80), quarter: currentQuarterKey, cell: c.cell, editing: c.editing,
      at: firebase.firestore.FieldValue.serverTimestamp(), atMs: Date.now()
    }).catch(() => {});
  }

  function listen() {
    const d = db();
    if (unsub || !d || !me()) return;
    unsub = d.collection(COL).onSnapshot(snap => {
      all = {}; snap.forEach(doc => { all[doc.id] = doc.data(); });
      paintSig = ''; paint();
      refreshPanels();
    }, () => { unsub = null; });
  }

  // 在表格上畫別人的框和名字
  function paint() {
    const body = document.getElementById('roster-tbody');
    if (!body) return;
    const marks = Object.entries(all).filter(([e, d]) => e !== me() && fresh(d) && d.quarter === currentQuarterKey && d.cell);
    const sig = marks.map(([e, d]) => e + d.cell + d.editing).join('|');
    if (sig === paintSig && body === paintedBody && body.querySelector('.sp-presence') !== null === (marks.length > 0)) return;
    paintSig = sig; paintedBody = body;
    body.querySelectorAll('.sp-presence').forEach(el => el.remove());
    body.querySelectorAll('td.sp-presence-cell').forEach(td => { td.classList.remove('sp-presence-cell'); td.style.removeProperty('--sp-c'); });
    const used = new Set();
    for (const [email, d] of marks) {
      const [w, col, r] = d.cell.split(':');
      const td = body.querySelector(`td[data-week-idx="${w}"][data-col-key="${col}"][data-row-idx="${r}"]`);
      if (!td) continue;
      const color = colorOf(email);
      td.classList.add('sp-presence-cell'); td.style.setProperty('--sp-c', color);
      if (used.has(td)) continue; // 同一格多人：只掛第一個名字
      used.add(td);
      const tag = document.createElement('span');
      tag.className = 'sp-presence';
      tag.style.background = color;
      tag.textContent = (d.name || email.split('@')[0]) + (d.editing ? ' ✎' : '');
      td.append(tag);
    }
  }

  // 後台「線上狀態」
  const panels = new Set();
  function rowsHtml() {
    const leaders = ((typeof rosterConfig !== 'undefined' && rosterConfig.leaders) || []).map(l => ({ name: l.name, email: String(l.email || '').toLowerCase() }));
    const known = new Set(leaders.map(l => l.email));
    Object.entries(all).forEach(([e, d]) => { if (!known.has(e)) leaders.push({ name: d.name, email: e }); });
    const list = leaders.map(l => ({ ...l, d: all[l.email] })).sort((a, b) => (fresh(b.d) - fresh(a.d)) || ((b.d?.atMs || 0) - (a.d?.atMs || 0)));
    if (!list.length) return '<p class="sp-online-empty">還沒有登記的編輯者。</p>';
    return list.map(({ name, email, d }) => {
      const on = fresh(d);
      const when = d && d.atMs ? new Date(d.atMs).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      const status = on ? `在線・${esc(d.quarter || '')}${d.editing ? '・編輯中' : ''}` : (when ? `離線・最後上線 ${when}` : '離線・沒有紀錄');
      return `<div class="sp-online-row"><span class="sp-dot${on ? ' is-on' : ''}"></span><b>${esc(name || email.split('@')[0])}</b><span class="sp-online-status">${status}</span></div>`;
    }).join('');
  }
  function refreshPanels() { panels.forEach(box => { if (!box.isConnected) { panels.delete(box); return; } box.querySelector('.sp-online-list').innerHTML = rowsHtml(); }); }
  window.servePresenceCategory = function () {
    return {
      id: 'online', icon: '🟢', title: '線上狀態', type: 'custom',
      desc: '登記的編輯者現在是否在線（每 30 秒更新）。',
      render: function (box) {
        box.innerHTML = '<div class="sp-online"><div class="lfa-drawer-title">線上狀態</div><p class="sp-online-note">綠點＝在線（打開 Serve 且已登入編輯）。名單＝負責人，加上最近有上線的 Admin。</p><div class="sp-online-list"></div></div>';
        panels.add(box); listen(); refreshPanels();
      }
    };
  };

  setInterval(() => { listen(); beat(false); paint(); }, 700);
  setInterval(refreshPanels, 10000);
  window.addEventListener('pagehide', () => { const d = db(), email = me(); if (d && email && wrote) d.collection(COL).doc(email).delete().catch(() => {}); });
})();
