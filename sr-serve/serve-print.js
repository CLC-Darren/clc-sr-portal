/* SR Serve：列印／下載 PDF、JPG 選單（齒輪左邊的印表機）。
   表格：月份全選＝整季含表頭 A3 直式一張；只選部分月份＝每月一張 A4 橫式。
   卡片：一週一張 A4 直式，不含表頭；只列這一季、跳過休會。
   PDF 與 JPG 共用 html2pdf 排版擷取；JPG 由 Shared Export Engine 輸出（最高 400 DPI）。 */
(function () {
  const MM = 96 / 25.4, MARGIN = 5; // mm（Henry：留最小邊框，盡量滿版）
  const PAPER = { A3: [297, 420], A4: [210, 297] };
  const st = { mode: '', months: new Set(), weeks: new Set(), qKey: '' };
  let menu = null;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tableVisible = () => { const t = document.getElementById('desktop-table-section'); return !!t && getComputedStyle(t).display !== 'none'; };
  function quarterMonths() { return [...new Set(rosterSchedule().map(i => Number(i.month)).filter(Boolean))].sort((a, b) => a - b); }
  function quarterWeeks() { return rosterSchedule().filter(i => i.week && !i.announcement); } // 休會週跳過
  function resetForQuarter() {
    const key = currentQuarterKey;
    if (st.qKey === key) return;
    st.qKey = key;
    st.months = new Set(quarterMonths());
    st.weeks = new Set(); // 不預設勾選，避免沒注意就多印好幾張
  }

  function closeMenu() {
    if (!menu) return;
    menu.remove(); menu = null;
    document.removeEventListener('click', onDocClick);
    document.getElementById('serve-print-button')?.setAttribute('aria-expanded', 'false');
  }
  function onDocClick(e) { if (menu && !menu.contains(e.target)) closeMenu(); }

  window.toggleServePrintMenu = function (ev) {
    if (ev) ev.stopPropagation();
    if (menu) { closeMenu(); return; }
    document.getElementById('serve-admin-menu')?.remove();
    resetForQuarter();
    if (!st.mode) st.mode = tableVisible() ? 'table' : 'cards';
    menu = document.createElement('div');
    menu.id = 'serve-print-menu';
    menu.setAttribute('role', 'menu');
    document.body.append(menu);
    renderMenu();
    const btn = document.getElementById('serve-print-button'), r = btn.getBoundingClientRect();
    menu.style.top = (r.bottom + 6) + 'px';
    menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    setTimeout(() => document.addEventListener('click', onDocClick), 0);
  };

  function renderMenu() {
    const months = quarterMonths(), weeks = quarterWeeks();
    const seg = (m, label) => `<button type="button" data-mode="${m}" aria-pressed="${st.mode === m}">${label}</button>`;
    let body;
    if (st.mode === 'table') {
      const all = months.every(m => st.months.has(m));
      body = `<div class="sp-label">月份 <span>${all ? '整季：A3 直式一張' : '每月一張：A4 橫式'}</span></div>
        <div class="roster-search-month-pills sp-months">${months.map(m => `<button type="button" data-month="${m}" aria-pressed="${st.months.has(m)}">${m}月</button>`).join('')}</div>`;
    } else {
      body = `<div class="sp-label">週次 <span>已選 ${st.weeks.size} 週・一週一張 A4 直式</span></div>
        <div class="sp-weeks">${weeks.map(i => `<label><input type="checkbox" data-week="${i.date}" ${st.weeks.has(i.date) ? 'checked' : ''}>
          <span>${esc(displayDate(i.date))}</span><small>${esc((i.week.speaker || '').trim())}</small></label>`).join('') || '<p class="sp-empty">這一季沒有聚會週</p>'}</div>`;
    }
    menu.innerHTML = `<div class="sp-seg" role="group" aria-label="列印內容">${seg('cards', '卡片')}${seg('table', '表格')}</div>${body}
      <div class="sp-actions"><button type="button" data-act="print">🖨️ 列印</button><button type="button" data-act="pdf">⬇️ 下載為 PDF</button><button type="button" data-act="jpg">🖼️ 下載為 JPG（高解析度）</button></div>`;
    menu.onclick = onMenuClick;
    menu.onchange = e => {
      const w = e.target.dataset.week; if (!w) return;
      e.target.checked ? st.weeks.add(w) : st.weeks.delete(w);
      const lab = menu.querySelector('.sp-label span'); if (lab) lab.textContent = `已選 ${st.weeks.size} 週・一週一張 A4 直式`;
    };
  }

  function onMenuClick(e) {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) { st.mode = b.dataset.mode; renderMenu(); return; }
    if (b.dataset.month) { const m = Number(b.dataset.month); st.months.has(m) ? st.months.delete(m) : st.months.add(m); renderMenu(); return; }
    if (b.dataset.act) run(b.dataset.act, b);
  }

  // ---------- 建立要印的頁面 ----------
  function cleanClone(node) {
    const c = node.cloneNode(true);
    c.querySelectorAll('[contenteditable]').forEach(el => el.setAttribute('contenteditable', 'false'));
    c.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    c.querySelectorAll('.gs-selected-cell,.gs-range-corner,.gs-in-range,.paste-flash').forEach(el => el.classList.remove('gs-selected-cell', 'gs-range-corner', 'gs-in-range', 'paste-flash'));
    return c;
  }
  function makePage(paper, landscape, content) {
    let [w, h] = PAPER[paper]; if (landscape) [w, h] = [h, w];
    const pw = Math.floor((w - MARGIN * 2) * MM), ph = Math.floor((h - MARGIN * 2) * MM);
    const page = document.createElement('div');
    page.className = 'sp-page';
    page.style.width = pw + 'px'; page.style.height = ph + 'px';
    const inner = document.createElement('div');
    inner.className = 'sp-inner';
    inner.append(content);
    page.append(inner);
    return page;
  }
  function fitPages(root) {
    root.querySelectorAll('.sp-page').forEach(page => {
      const inner = page.firstChild;
      // 表格比紙張「瘦長」時把表格拉寬到跟紙張同比例，縮放後才會滿版
      const table = inner.querySelector('.sp-table table');
      if (table) for (let k = 0; k < 2; k++) {
        const want = inner.scrollHeight * page.clientWidth / page.clientHeight;
        if (want > inner.scrollWidth + 4) table.style.width = (table.offsetWidth + want - inner.scrollWidth) + 'px';
      }
      const s = Math.min(page.clientWidth / inner.scrollWidth, page.clientHeight / inner.scrollHeight);
      inner.style.transform = `scale(${s})`;
      inner.style.left = Math.max(0, (page.clientWidth - inner.scrollWidth * s) / 2) + 'px';
    });
  }
  function tableHeading(monthsText) {
    const h = document.createElement('div');
    h.className = 'sp-heading';
    const legend = document.getElementById('roster-legend');
    h.innerHTML = `<h1><b>${quarter().year}</b> ${esc(monthsText)}加樂團契服事表</h1>`;
    if (legend) { const l = legend.cloneNode(true); l.querySelector('#week-count-desktop')?.remove(); const c = cleanClone(l); c.className = 'sp-legend'; h.append(c); }
    return h;
  }
  function tablePart(months, act) {
    const wrap = document.createElement('div');
    wrap.className = 'sp-table';
    const source = document.querySelector('#desktop-table-section table');
    const table = cleanClone(source);
    if (act === 'jpg') {
      // The PDF renderer may omit text inside the speaker's inline-flex
      // editor badge. Rebuild the date and speaker as normal-flow paper text.
      const activities = [...source.querySelectorAll('.activity-span-cell')];
      table.querySelectorAll('.activity-span-cell').forEach((cell, i) => {
        const original = activities[i];
        const liveDate = original.querySelector('.activity-span-inner > div:first-child > div:first-child > span');
        const cloneDate = cell.querySelector('.activity-span-inner > div:first-child > div:first-child > span');
        if (liveDate && cloneDate) {
          const date = document.createElement('div');
          date.className = 'sp-date-text';
          date.textContent = liveDate.textContent.trim();
          cloneDate.parentElement.replaceWith(date);
        }
        const liveSpeaker = original.querySelector('[data-placeholder="輸入講員..."]');
        const cloneSpeaker = cell.querySelector('[data-placeholder="輸入講員..."]');
        if (liveSpeaker && cloneSpeaker) {
          const badge = document.createElement('div');
          badge.className = 'sp-speaker-text';
          badge.textContent = liveSpeaker.textContent.trim();
          const colors = getComputedStyle(liveSpeaker.parentElement);
          badge.style.backgroundColor = colors.backgroundColor;
          badge.style.borderColor = colors.borderColor;
          badge.style.color = getComputedStyle(liveSpeaker).color;
          cloneSpeaker.parentElement.replaceWith(badge);
        }
      });
      const corner = table.querySelector('th.sticky-corner');
      if (corner) {
        const title = corner.textContent.trim();
        corner.textContent = title;
        corner.classList.add('sp-corner-text');
      }
      // Read the live selection, not cloneNode's default option. Viewer mode
      // represents self-cooked meals as an empty cell; print the actual value.
      const selector = 'td[data-col-key="meal"][data-row-idx="5"]';
      const live = [...source.querySelectorAll(selector)];
      table.querySelectorAll(selector).forEach((cell, i) => {
        const original = live[i];
        const select = original.querySelector('select');
        const value = select ? select.selectedOptions[0]?.textContent : original.textContent.trim();
        const label = document.createElement('span');
        label.className = 'sp-meal-text';
        label.textContent = value || '愛宴自煮';
        cell.replaceChildren(label);
      });
    }
    table.querySelectorAll('tbody tr').forEach(tr => { if (!months.has(Number(tr.dataset.month))) tr.remove(); });
    wrap.append(table);
    return wrap;
  }
  function buildPages(act) {
    const pages = [];
    let paper, landscape;
    if (st.mode === 'table') {
      const all = quarterMonths(), sel = all.filter(m => st.months.has(m));
      if (!sel.length) return { error: '請至少選一個月份' };
      if (sel.length === all.length) {
        paper = 'A3'; landscape = false;
        const box = document.createElement('div');
        box.append(tableHeading(`${all[0]}-${all[all.length - 1]}月`), tablePart(new Set(all), act));
        pages.push(makePage(paper, landscape, box));
      } else {
        paper = 'A4'; landscape = true;
        sel.forEach(m => { const box = document.createElement('div'); box.append(tableHeading(`${m}月`), tablePart(new Set([m]), act)); pages.push(makePage(paper, landscape, box)); });
      }
    } else {
      paper = 'A4'; landscape = false;
      const sel = quarterWeeks().filter(i => st.weeks.has(i.date));
      if (!sel.length) return { error: '請先選週次' };
      const all = quarterMonths(), title = `${all[0]}-${all[all.length - 1]}月`;
      sel.forEach(i => {
        const card = document.querySelector(`#mobile-cards-list [data-print-week="${i.date}"]`);
        if (!card) return;
        const box = document.createElement('div'); box.className = 'sp-card';
        const head = tableHeading(title);
        head.querySelector('h1').insertAdjacentHTML('beforeend', ` <span class="sp-date">${esc(displayDate(i.date))}</span>`);
        box.append(head, cleanClone(card));
        pages.push(makePage(paper, landscape, box));
      });
      if (!pages.length) return { error: '找不到要印的卡片' };
    }
    const root = document.createElement('div');
    root.id = 'serve-print-root';
    if (act === 'jpg') {
      // Same print DOM, but freeze interactive controls as normal paper content.
      root.classList.add('sp-jpg');
      pages.forEach(page => {
        page.firstElementChild.classList.add('sp-jpg-content');
        page.querySelectorAll('input[data-song-row]').forEach(input => {
        const text = document.createElement('span');
        text.className = 'sp-song-text';
        text.textContent = input.value;
        input.replaceWith(text);
        });
      });
    }
    root.append(...pages);
    document.body.append(root);
    fitPages(root);
    return { root, paper, landscape, count: pages.length };
  }

  // ---------- 列印 ----------
  function doPrint(job) {
    const style = document.createElement('style');
    style.id = 'serve-print-page-style';
    style.textContent = `@page { size: ${job.paper} ${job.landscape ? 'landscape' : 'portrait'}; margin: ${MARGIN}mm; }`;
    document.head.append(style);
    document.documentElement.classList.add('serve-printing');
    const done = () => { document.documentElement.classList.remove('serve-printing'); style.remove(); job.root.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(() => { if (document.getElementById('serve-print-root')) done(); }, 1500); }, 50);
  }

  // ---------- 下載 PDF（html2pdf，跟 YA 歌詞同一版） ----------
  let libPromise = null;
  function loadHtml2pdf() {
    if (typeof html2pdf === 'function') return Promise.resolve();
    return libPromise || (libPromise = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
      s.onload = ok; s.onerror = () => { libPromise = null; fail(new Error('load')); };
      document.head.append(s);
    }));
  }
  function pdfOptions(job) {
    return { margin: MARGIN, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 }, jsPDF: { unit: 'mm', format: job.paper.toLowerCase(), orientation: job.landscape ? 'landscape' : 'portrait' } };
  }
  async function doPdf(job, btn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = '產生中…';
    try {
      await loadHtml2pdf();
      let [w, h] = PAPER[job.paper]; if (job.landscape) [w, h] = [h, w];
      const orientation = job.landscape ? 'landscape' : 'portrait';
      const opt = pdfOptions(job);
      // 每頁內容用原本大小截圖，再自己等比例放進紙張（html2pdf 遇到 transform 縮放會跑位、切邊）
      const inners = [...job.root.children].map(p => p.firstChild);
      inners.forEach(el => { el.style.transform = 'none'; el.style.left = '0px'; });
      const canvases = [];
      for (const el of inners) canvases.push(await html2pdf().set(opt).from(el).toCanvas().get('canvas'));
      const pdf = await html2pdf().set(opt).from(inners[0]).toPdf().get('pdf');
      const firstCount = pdf.getNumberOfPages();
      const bw = w - MARGIN * 2, bh = h - MARGIN * 2;
      for (const c of canvases) {
        const s = Math.min(bw / c.width, bh / c.height), iw = c.width * s, ih = c.height * s;
        pdf.addPage(job.paper.toLowerCase(), orientation);
        pdf.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', MARGIN + (bw - iw) / 2, MARGIN, iw, ih);
      }
      for (let k = 0; k < firstCount; k++) pdf.deletePage(1);
      const name = st.mode === 'table'
        ? `${quarter().year}-${st.qKey.split('-').pop() || ''}服事表${job.count > 1 || job.paper === 'A4' ? '_' + quarterMonths().filter(m => st.months.has(m)).join('-') + '月' : ''}`
        : `${quarter().year}服事卡片_${quarterWeeks().filter(i => st.weeks.has(i.date)).map(i => displayDate(i.date)).join('_')}`;
      pdf.save(name.replace(/[\\/:*?"<>|]/g, '') + '.pdf');
    } catch (err) {
      console.error(err);
      if (typeof showToast === 'function') showToast('PDF 產生失敗，請改用列印');
    } finally {
      job.root.remove(); btn.disabled = false; btn.textContent = old;
    }
  }

  // ---------- 高解析度 JPG：同一份列印 DOM，交由 Shared Export Engine ----------
  async function captureJpgLikePdf(job, content, options) {
    // Use the PDF worker's isolated, in-flow clone rather than rasterizing the
    // off-screen, transformed and overlapping live print pages.
    const width = Math.max(content.offsetWidth, content.scrollWidth);
    const worker = html2pdf().set(pdfOptions(job)).from(content).toContainer();
    const container = await worker.get('container');
    const overlay = container.parentElement;
    try {
      container.style.width = width + 'px';
      const cloned = container.firstElementChild;
      cloned.style.width = width + 'px';
      cloned.style.position = 'static';
      const w = Math.max(container.scrollWidth, container.offsetWidth);
      const h = Math.max(container.scrollHeight, container.offsetHeight);
      const canvas = options.canvas;
      const { fit, x } = window.CLCExport.fitSize(canvas.width, canvas.height, w, h);
      return await worker.set({ html2canvas: {
        ...options, scale: fit, x: -x, y: 0,
        width: canvas.width / fit, height: canvas.height / fit,
        onclone: undefined
      } }).toCanvas().get('canvas');
    } finally {
      overlay?.remove();
    }
  }
  async function doJpg(job, btn) {
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = '產生中…';
    const pages = [...job.root.children].map(page => ({
      page, content: page.firstElementChild,
      name: page.querySelector('.sp-heading h1').textContent.trim().replace(/\s+/g, '_') + '_高清'
    }));
    const name = `${quarter().year}加樂團契服事${st.mode === 'table' ? '表' : '卡片'}_JPG`;
    try {
      if (!window.CLCExport) throw new Error('Export Engine unavailable');
      await loadHtml2pdf();
      if (document.fonts) await document.fonts.ready;
      pages.forEach(({content}) => { content.style.transform = 'none'; content.style.left = '0px'; });
      fitPages(job.root);
      const sizes = await window.CLCExport.jpg(pages, {
        name, rootId: job.root.id, dpi: 400, quality: 0.98,
        render: (content, options) => captureJpgLikePdf(job, content, options),
        onProgress: (i, total) => { btn.textContent = `產生中… ${i}/${total}`; }
      });
      if (typeof showToast === 'function') showToast(`已產生 JPG（約 ${Math.min(...sizes.map(s => s.dpi))} DPI 畫質）`);
    } catch (err) {
      console.error(err);
      if (typeof showToast === 'function') showToast('JPG 產生失敗，請重試或改用 PDF');
    } finally {
      job.root.remove(); btn.disabled = false; btn.textContent = old;
    }
  }

  function run(act, btn) {
    if (document.getElementById('serve-print-root')) return;
    const job = buildPages(act);
    if (job.error) { if (typeof showToast === 'function') showToast(job.error); return; }
    if (act === 'print') { closeMenu(); doPrint(job); }
    else if (act === 'jpg') doJpg(job, btn);
    else doPdf(job, btn);
  }
})();
