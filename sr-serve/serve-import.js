/* SR Serve：📥 匯入服事表（Gemini 產生的 JSON）— 只有 Admin 用（從齒輪視窗打開）。
 * 用到 index.html 的全域：quarter(), currentQuarterKey, quarterStore, QUARTER_DEFS, SERVE_COLS, FIREBASE_COLLECTION,
 *   CALENDAR_LABELS, CALENDAR_KEY, localRosterSettings, calendar(), versionStatus, rosterStore(), canManageRoster(),
 *   nameKey(), nameScore(), getFirestoreDb(), updateQuarterHeaderAndTabs(), renderDesktopTable(), renderMobileCards(), showToast()
 * 外觀：共用後台 admin.v1.css（lfa-*，由 assign-editors.v1.js 載入）。
 */
(function () {
  'use strict';
  var CAP3 = { worship: 1, musician: 1, slides: 1, sound: 1 };
  var TEXT_KEYS = ['date', 'speaker', 'topic', 'events', 'songs', 'note', 'unsure', 'usherTags', 'shuttleCars'];
  var cap = function (k) { return CAP3[k] ? 3 : 6; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var splitNames = function (s) { return String(s || '').split(/[\/、,，;；\s]+/).filter(Boolean); };
  var knownCache = null;

  async function knownNames() {
    if (knownCache) return knownCache;
    var set = new Set();
    var add = function (weeks) {
      (weeks || []).forEach(function (w) {
        Object.keys(SERVE_COLS).forEach(function (k) { (w[k] || []).forEach(function (c) { splitNames(c).forEach(function (n) { if (n[0] !== '?') set.add(n); }); }); });
      });
    };
    Object.values(quarterStore).forEach(function (q) { add(q.weeks); });
    try {
      var snap = await getFirestoreDb().collection(FIREBASE_COLLECTION).get();
      snap.forEach(function (d) { add((d.data() || {}).weeks); });
    } catch (e) { console.warn('讀取各季姓名失敗', e); }
    return (knownCache = Array.from(set));
  }

  function check(text, known) {
    var errs = [], warns = [];
    var data;
    try { data = JSON.parse(String(text).replace(/^\s*```(json)?/i, '').replace(/```\s*$/, '')); }
    catch (e) { return { errs: ['JSON 格式不對：' + e.message] }; }
    var qKey = data && data.quarter, m = /^(\d{4})-(Q[1-4])$/.exec(qKey || '');
    if (!m) return { errs: ['quarter 要寫成「2026-Q1」這種格式'] };
    if (qKey !== currentQuarterKey) return { errs: ['JSON 是 ' + qKey + '，目前畫面是 ' + currentQuarterKey + '。請先切換到 ' + qKey + ' 再匯入。'] };
    if (!Array.isArray(data.weeks) || !data.weeks.length) return { errs: ['weeks 是空的'] };
    var year = +m[1], months = (QUARTER_DEFS.find(function (d) { return d.q === m[2]; }) || {}).months || [];
    var qWeeks = quarter().weeks, knownKeys = new Map(known.map(function (n) { return [nameKey(n), n]; }));
    var seen = {}, rows = [];

    data.weeks.forEach(function (w, i) {
      var tag = '第 ' + (i + 1) + ' 筆（' + (w && w.date || '沒有日期') + '）';
      if (!w || typeof w !== 'object') { errs.push(tag + '：不是物件'); return; }
      var dm = /^(\d{1,2})月(\d{1,2})日$/.exec(String(w.date || '').replace(/\s/g, ''));
      if (!dm) { errs.push(tag + '：日期要寫成「1月8日」'); return; }
      var mo = +dm[1], da = +dm[2], date = mo + '月' + da + '日';
      if (months.indexOf(mo) < 0) errs.push(tag + '：' + mo + ' 月不在 ' + qKey);
      else if (new Date(Date.UTC(year, mo - 1, da)).getUTCDay() !== 4) errs.push(tag + '：' + year + '/' + mo + '/' + da + ' 不是星期四');
      if (seen[date]) errs.push(tag + '：日期重複');
      seen[date] = 1;
      var target = qWeeks.find(function (x) { return x.date === date; });
      if (!target && months.indexOf(mo) >= 0) errs.push(tag + '：表上找不到這一週');
      Object.keys(w).forEach(function (k) {
        if (TEXT_KEYS.indexOf(k) < 0 && !SERVE_COLS[k]) errs.push(tag + '：不認得的欄位「' + k + '」');
        else if (SERVE_COLS[k] || k === 'usherTags' || k === 'shuttleCars' || k === 'events' || k === 'unsure') {
          if (!Array.isArray(w[k])) errs.push(tag + '：' + k + ' 要是陣列');
          else if (SERVE_COLS[k] && w[k].length > cap(k)) errs.push(tag + '：' + (SERVE_COLS[k]) + ' 最多 ' + cap(k) + ' 格，給了 ' + w[k].length + ' 格');
          else if ((k === 'usherTags' || k === 'shuttleCars') && w[k].length > 6) errs.push(tag + '：' + k + ' 最多 6 格');
        }
      });
      if (w.songs != null && (typeof w.songs !== 'object' || Array.isArray(w.songs))) errs.push(tag + '：songs 格式不對');

      // 每格狀態：ok／new（黃，附最像的名字）／unsure（紅）
      var cells = {};
      Object.keys(SERVE_COLS).forEach(function (k) {
        if (!Array.isArray(w[k])) return;
        cells[k] = w[k].map(function (c) {
          return splitNames(c).map(function (n) {
            if (n[0] === '?' || n[0] === '？') return { n: n, s: 'unsure' };
            if (knownKeys.has(nameKey(n))) return { n: n, s: 'ok' };
            var best = null, bs = Infinity;
            known.forEach(function (k2) { var sc = nameScore(n, k2); if (sc < bs) { bs = sc; best = k2; } });
            return { n: n, s: 'new', like: bs <= 5 ? best : '' };
          });
        });
      });
      var busy = target && (target.speaker || target.topic || Object.keys(SERVE_COLS).some(function (k) { return (target[k] || []).some(Boolean); }));
      rows.push({ w: w, date: date, target: target, cells: cells, busy: !!busy });
    });
    if (!errs.length && rows.length !== qWeeks.length) warns.push('這季表上有 ' + qWeeks.length + ' 週，JSON 只有 ' + rows.length + ' 週（沒給的週不會動）');
    return { errs: errs, warns: warns, rows: rows, qKey: qKey };
  }

  function apply(res) {
    var q = quarter(), cal = JSON.parse(JSON.stringify(calendar() || []));
    res.rows.forEach(function (r) {
      var w = r.w, t = r.target;
      if (typeof w.speaker === 'string') t.speaker = w.speaker;
      if (typeof w.topic === 'string') t.topic = w.topic;
      if (Array.isArray(w.events)) t.events = w.events.filter(function (x) { return String(x || '').trim(); }).map(function (x, i) {
        return { text: String(x), color: (t.events[i] && t.events[i].color) || 'green' };
      });
      if (w.songs) ['fast', 'slow1', 'slow2'].forEach(function (k) { if (typeof w.songs[k] === 'string') t.songs[k] = w.songs[k]; });
      Object.keys(SERVE_COLS).concat(['usherTags', 'shuttleCars']).forEach(function (k) {
        if (!Array.isArray(w[k])) return;
        var n = SERVE_COLS[k] ? cap(k) : 6, a = w[k].map(function (x) { return String(x == null ? '' : x); });
        while (a.length < n) a.push('');
        t[k] = a;
      });
      var nm = /^(休會|出遊|特別活動)[：:]\s*(.*)$/.exec(String(w.note || '').trim());
      if (nm) {
        var iso = q.year + '-' + String(t.month).padStart(2, '0') + '-' + t.date.match(/(\d+)日/)[1].padStart(2, '0');
        var type = Object.keys(CALENDAR_LABELS).find(function (k) { return CALENDAR_LABELS[k] === nm[1]; });
        cal = cal.filter(function (e) { return e.date !== iso; });
        cal.push({ date: iso, type: type, label: nm[2] || nm[1] });
      }
    });
    cal.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    q.calendar = cal;
    localRosterSettings[res.qKey] = Object.assign({}, localRosterSettings[res.qKey] || {}, { calendar: cal });
    try { localStorage.setItem(CALENDAR_KEY, JSON.stringify(localRosterSettings)); } catch (_) {}
    return rosterStore(res.qKey).save({
      year: q.year, title: q.title, months: q.months, versionStatus: versionStatus,
      weeks: JSON.parse(JSON.stringify(q.weeks)), calendar: cal
    });
  }

  var CSS = '.si-root,.si-root button,.si-root textarea{font-family:var(--lfa-font)}.si-root{color:var(--lfa-text)}' +
    '.si-root .lfa-backdrop{z-index:1000}.si-root .lfa-drawer{width:min(1200px,100vw);z-index:1001}.si-root .lfa-modal{z-index:1002}' +
    '.si-ta{min-height:45vh;font-family:ui-monospace,Menlo,monospace!important;font-size:13px}' +
    '.si-msg{font-size:13px;padding:8px 10px;border-radius:6px}.si-msg.bad{background:var(--lfa-danger-soft);color:var(--lfa-danger)}.si-msg.warn{background:rgba(229,169,60,.14);color:var(--lfa-warning)}' +
    '.si-msg ul{margin:4px 0 0;padding-left:18px}.si-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--lfa-muted)}' +
    '.si-wrap{overflow:auto;border:1px solid var(--lfa-border);border-radius:10px;max-height:62vh}' +
    '.si-tb{border-collapse:collapse;font-size:12px;min-width:100%}.si-tb th,.si-tb td{border:1px solid var(--lfa-border);padding:4px 6px;vertical-align:top;white-space:nowrap}' +
    '.si-tb th{position:sticky;top:0;background:var(--lfa-surface-alt);z-index:1}.si-tb td:first-child,.si-tb th:first-child{position:sticky;left:0;background:var(--lfa-surface);z-index:2}' +
    '.si-n{display:block;border-radius:4px;padding:0 3px}.si-new{background:#FEF08A;color:#713F12}.si-unsure{background:#FECACA;color:#7F1D1D}' +
    '.si-like{font-size:11px;opacity:.8}.si-ov{color:var(--lfa-warning);font-weight:700;font-size:11px}.si-sub{font-size:11px;color:var(--lfa-muted);white-space:normal;max-width:180px}';

  function cellHtml(list) {
    return (list || []).map(function (c) {
      return c.map(function (x) {
        return '<span class="si-n' + (x.s === 'ok' ? '' : ' si-' + x.s) + '"' + (x.like ? ' title="像：' + esc(x.like) + '"' : '') + '>' + esc(x.n) +
          (x.like ? ' <span class="si-like">→' + esc(x.like) + '？</span>' : '') + '</span>';
      }).join('');
    }).join('');
  }
  function textCell(s) { return esc(s).replace(/^([?？].*)$/, '<span class="si-n si-unsure">$1</span>'); }

  window.openServeImport = function () {
    if (!canManageRoster()) return showToast('只有 Admin 可以匯入');
    if (!document.getElementById('si-style')) { var st = document.createElement('style'); st.id = 'si-style'; st.textContent = CSS; document.head.appendChild(st); }
    var root = document.createElement('div'); root.className = 'si-root lfa-vars'; root.setAttribute('data-brand', 'DX');
    root.innerHTML = '<div class="lfa-backdrop"></div><div class="lfa-drawer" role="dialog" aria-modal="true"><div class="lfa-drawer-head"></div><div class="lfa-drawer-body"></div><div class="lfa-drawer-foot"></div></div>';
    var bd = root.firstChild, dr = root.lastChild, head = dr.children[0], body = dr.children[1], foot = dr.children[2];
    var text = '', res = null, modal = null, busy = false;

    function close() { bd.classList.remove('lfa-open'); dr.classList.remove('lfa-open'); document.removeEventListener('keydown', onKey, true); setTimeout(function () { root.remove(); }, 300); }
    function confirmBox(title, msg, ok) {
      return new Promise(function (r) {
        if (modal) modal.done(false);
        var m = modal = document.createElement('div'); m.className = 'lfa-modal';
        m.innerHTML = '<div class="lfa-modal-box"><div class="lfa-modal-title">' + esc(title) + '</div><div class="lfa-modal-msg" style="white-space:pre-line">' + esc(msg) + '</div><div class="lfa-modal-actions">' +
          '<button type="button" class="lfa-btn lfa-btn-secondary" data-m="0">取消</button><button type="button" class="lfa-btn lfa-btn-primary" data-m="1">' + esc(ok) + '</button></div></div>';
        m.done = function (v) { if (modal === m) modal = null; m.remove(); r(v); };
        m.onclick = function (e) { var v = e.target.getAttribute('data-m'); if (e.target === m) m.done(false); else if (v != null) m.done(v === '1'); };
        root.appendChild(m); m.querySelector('[data-m="1"]').focus();
      });
    }

    function renderInput(errs) {
      res = null;
      head.innerHTML = '<div class="lfa-drawer-title">📥 匯入 ' + esc(currentQuarterKey) + ' 服事表</div><button type="button" class="lfa-x" data-a="x" aria-label="關閉">×</button>';
      body.innerHTML = '<div class="lfa-hint">貼上 Gemini 產生的 JSON（一季一份）。按「檢查」會先預覽，不會馬上寫入。</div>' +
        (errs && errs.length ? '<div class="si-msg bad"><b>有問題，請修正後再檢查：</b><ul>' + errs.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>' : '') +
        '<textarea class="lfa-textarea si-ta" spellcheck="false" placeholder=\'{ "quarter": "2026-Q1", "weeks": [ ... ] }\'></textarea>';
      var ta = body.querySelector('textarea'); ta.value = text; ta.oninput = function () { text = ta.value; };
      foot.innerHTML = '<div class="lfa-foot-right"><button type="button" class="lfa-btn lfa-btn-secondary" data-a="x">取消</button><button type="button" class="lfa-btn lfa-btn-primary" data-a="check">檢查</button></div>';
      setTimeout(function () { ta.focus(); }, 30);
    }

    function renderPreview() {
      var cols = Object.keys(SERVE_COLS), nNew = 0, nUnsure = 0, nOv = 0;
      var rowsHtml = res.rows.map(function (r) {
        var w = r.w;
        if (r.busy) nOv++;
        cols.forEach(function (k) { (r.cells[k] || []).forEach(function (c) { c.forEach(function (x) { if (x.s === 'new') nNew++; if (x.s === 'unsure') nUnsure++; }); }); });
        [w.speaker, w.topic].concat(w.events || [], w.songs ? Object.values(w.songs) : []).forEach(function (s) { if (/^[?？]/.test(String(s || ''))) nUnsure++; });
        var songs = w.songs ? ['fast', 'slow1', 'slow2'].map(function (k) { return w.songs[k] ? '<span class="si-n">' + textCell(w.songs[k]) + '</span>' : ''; }).join('') : '';
        return '<tr><td><b>' + esc(r.date) + '</b>' + (r.busy ? '<div class="si-ov">會覆蓋</div>' : '') +
          (w.note ? '<div class="si-sub">' + esc(w.note) + '</div>' : '') +
          ((w.unsure || []).length ? '<div class="si-sub" style="color:var(--lfa-danger)">' + esc(w.unsure.join('；')) + '</div>' : '') + '</td>' +
          '<td>' + textCell(w.speaker || '') + '</td><td class="si-sub">' + textCell(w.topic || '') + '</td>' +
          '<td>' + (w.events || []).map(function (e) { return '<span class="si-n">' + textCell(e) + '</span>'; }).join('') + '</td><td>' + songs + '</td>' +
          cols.map(function (k) { return '<td>' + (r.cells[k] ? cellHtml(r.cells[k]) : '<span class="si-sub">（不變）</span>') + '</td>'; }).join('') + '</tr>';
      }).join('');
      res.nOv = nOv; res.nUnsure = nUnsure; res.nNew = nNew;
      head.innerHTML = '<button type="button" class="lfa-back" data-a="back">‹ 返回修改</button><div class="lfa-drawer-title">預覽 ' + esc(res.qKey) + '（' + res.rows.length + ' 週）</div><button type="button" class="lfa-x" data-a="x" aria-label="關閉">×</button>';
      body.innerHTML = (res.warns.length ? '<div class="si-msg warn">' + res.warns.map(esc).join('<br>') + '</div>' : '') +
        '<div class="si-legend"><span><span class="si-n si-new" style="display:inline">黃</span> 名單裡沒有（→ 最像的名字）' + nNew + ' 個</span>' +
        '<span><span class="si-n si-unsure" style="display:inline">紅</span> Gemini 不確定 ' + nUnsure + ' 個</span><span class="si-ov">會覆蓋 ' + nOv + ' 週</span></div>' +
        '<div class="si-wrap"><table class="si-tb"><thead><tr><th>日期</th><th>講員</th><th>主題</th><th>活動</th><th>詩歌</th>' +
        cols.map(function (k) { return '<th>' + esc(SERVE_COLS[k]) + '</th>'; }).join('') + '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
        '<div class="lfa-hint">有問題可以回 Gemini 改好再貼，或匯入後直接在表格上改。紅色格子的「?」會原樣寫進去，記得改。</div>';
      foot.innerHTML = '<div class="lfa-foot-right"><button type="button" class="lfa-btn lfa-btn-secondary" data-a="back">返回修改</button><button type="button" class="lfa-btn lfa-btn-primary" data-a="go">確認匯入</button></div>';
    }

    async function doCheck() {
      if (busy) return; busy = true;
      try { res = check(text, await knownNames()); } finally { busy = false; }
      if (res.errs && res.errs.length) renderInput(res.errs); else renderPreview();
    }
    async function doImport(btn) {
      var msg = [];
      if (res.nOv) msg.push(res.nOv + ' 週已有資料，會被覆蓋。');
      if (res.nUnsure) msg.push('還有 ' + res.nUnsure + ' 個紅色（不確定）的格子。');
      if (res.nNew) msg.push('還有 ' + res.nNew + ' 個黃色（名單裡沒有）的名字。');
      if (!(await confirmBox('確認匯入 ' + res.qKey + '？', (msg.join('\n') || '共 ' + res.rows.length + ' 週。'), '匯入'))) return;
      btn.disabled = true;
      try {
        await apply(res);
        knownCache = null;
        updateQuarterHeaderAndTabs(); renderDesktopTable(); renderMobileCards();
        showToast('已匯入 ' + res.qKey + '（' + res.rows.length + ' 週）');
        close();
      } catch (e) { console.error(e); btn.disabled = false; showToast('匯入失敗，請再試一次'); }
    }

    dr.addEventListener('click', function (e) {
      var t = e.target.closest('[data-a]'); if (!t) return;
      var a = t.getAttribute('data-a');
      if (a === 'x') close(); else if (a === 'check') doCheck(); else if (a === 'back') renderInput(); else if (a === 'go') doImport(t);
    });
    bd.addEventListener('click', close);
    function onKey(e) {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      if (modal) modal.done(false); else if (res) renderInput(); else close();
    }
    document.addEventListener('keydown', onKey, true);
    renderInput();
    document.body.appendChild(root);
    requestAnimationFrame(function () { bd.classList.add('lfa-open'); dr.classList.add('lfa-open'); });
  };
})();
