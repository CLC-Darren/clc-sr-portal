/* SR Serve：版本狀態、當週活動選單、欄位編輯（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 5. WYSIWYG ADMIN CONTROLS (VERSION STATUS & WEEKLY ACTIVITY DROPDOWN)
    // =========================================================================
    const versionMenu = document.getElementById('version-status-menu');
    const activityActionMenu = document.getElementById('activity-action-menu');
    let activityMenuTargetWeekIdx = -1;

    function canChangeVersionStatus() {
      return serveRoleReady() && canManageRoster();
    }
    function refreshVersionStatusPermission() {
      const enabled = canChangeVersionStatus();
      const badge = document.getElementById('version-status-badge');
      const arrow = document.getElementById('version-status-arrow');
      if (arrow) arrow.style.display = enabled ? 'inline-block' : 'none';
      if (badge) {
        badge.disabled = !enabled;
        badge.classList.toggle('cursor-pointer', enabled);
        badge.classList.toggle('cursor-default', !enabled);
        badge.title = enabled ? '點擊切換確認版 / 初稿' : '目前版本：' + versionStatus;
        if (enabled) badge.setAttribute('aria-haspopup','menu');
        else badge.removeAttribute('aria-haspopup');
      }
      if (!enabled) closeVersionDropdown();
    }
    function toggleVersionDropdown(e) {
      e.stopPropagation();
      if (!canChangeVersionStatus()) { closeVersionDropdown(); return; }
      closeActivityActionMenu();
      const nextHidden = !versionMenu.hidden;
      versionMenu.hidden = nextHidden;
      const badge = document.getElementById('version-status-badge');
      if (badge) badge.setAttribute('aria-expanded', String(!nextHidden));
    }

    function closeVersionDropdown() {
      if (versionMenu) versionMenu.hidden = true;
      const badge = document.getElementById('version-status-badge');
      if (badge) badge.setAttribute('aria-expanded', 'false');
    }

    function selectVersionStatus(status) {
      closeVersionDropdown();
      if (!canChangeVersionStatus() || !['確認版', '初稿'].includes(status) || status === versionStatus) return;
      setVersionStatus(status, true);
      saveRosterDraft();
    }

    function setVersionStatus(status, notify = true) {
      versionStatus = status;
      const badge = document.getElementById('version-status-badge');
      const textEl = document.getElementById('version-status-text');
      if (textEl) textEl.textContent = status;

      if (badge) {
        if (status === '確認版') {
          badge.className = 'relative inline-flex items-center px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-black bg-[#EEF6EE] text-[#2C5E34] border border-[#3D7A47]/40 cursor-pointer';
        } else {
          badge.className = 'relative inline-flex items-center px-2.5 py-0.5 rounded-full text-xs sm:text-sm font-black bg-[#FEF5DC] text-[#9A6700] border border-[#F4BD3E] cursor-pointer';
        }
      }
      refreshVersionStatusPermission();
      if (notify) showToast(`已切換狀態為「${status}」`);
    }

    function openActivityActionMenu(e, weekIdx) {
      if (!canManageRoster()) return;
      e.stopPropagation();
      closeVersionDropdown();
      activityMenuTargetWeekIdx = weekIdx;

      const btnRect = e.currentTarget.getBoundingClientRect();
      activityActionMenu.hidden = false;
      const menuRect = activityActionMenu.getBoundingClientRect();
      const left = Math.min(btnRect.left, window.innerWidth - menuRect.width - 10);
      const top = Math.min(btnRect.bottom + 4, window.innerHeight - menuRect.height - 10);
      activityActionMenu.style.left = `${Math.max(8, left)}px`;
      activityActionMenu.style.top = `${Math.max(8, top)}px`;
    }

    function closeActivityActionMenu() {
      if (activityActionMenu) activityActionMenu.hidden = true;
    }

    function formatSuggestedDate(baseWeek, offsetDays) {
      const iso = isoWeek(baseWeek);
      if (!iso) return baseWeek.date || '新聚會日';
      const d = new Date(iso + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + offsetDays);
      return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
    }

    function inferMonthFromDateStr(dateStr, fallbackMonth) {
      const m = /^(\d{1,2})月/.exec((dateStr || '').trim());
      return m ? Number(m[1]) : fallbackMonth;
    }

    function handleActivityMenuAction(action) {
      if (!canManageRoster()) return;
      const idx = activityMenuTargetWeekIdx;
      closeActivityActionMenu();
      const weeks = quarter().weeks;
      const targetWeek = weeks[idx];
      if (!targetWeek) return;

      if (action === 'pause') {
        const iso = isoWeek(targetWeek);
        if (!iso) {
          showToast('請先確認該週日期格式（例如：10月1日）');
          return;
        }
        const entries = calendar().filter(item => !(item.date === iso && item.type !== 'special'));
        updateCalendar([...entries, { date: iso, type: 'pause', label: '聚會暫停' }]);
        showToast(`已將 ${targetWeek.date} 設為「聚會暫停」（可直接點擊文字修改）`);
        return;
      }

      if (action === 'special') {
        const iso = isoWeek(targetWeek);
        if (!iso) {
          showToast('請先確認該週日期格式（例如：10月1日）');
          return;
        }
        const entries = calendar().filter(item => !(item.date === iso && item.type === 'special'));
        updateCalendar([...entries, { date: iso, type: 'special', label: '特別活動' }]);
        showToast(`已於 ${targetWeek.date} 新增「特殊活動」（可直接點擊文字修改）`);
        return;
      }

      if (action === 'insertBelow' || action === 'insertAbove') {
        const isBelow = action === 'insertBelow';
        const newId = `${currentQuarterKey.toLowerCase()}-custom-${Date.now()}`;
        const blankWeek = createBlankWeek(newId, targetWeek.month, '', 4);
        const insertPos = isBelow ? idx + 1 : idx;
        weeks.splice(insertPos, 0, blankWeek);
        saveRosterDraft();
        updateQuarterHeaderAndTabs();
        renderDesktopTable();
        renderMobileCards();
        showToast(isBelow ? '已在該週下方新增一週空白聚會' : '已在該週上方新增一週空白聚會');
        return;
      }

      if (action === 'deleteWeek') deleteServeWeek(idx);
    }

    function deleteServeWeek(idx) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks, targetWeek = weeks[idx];
      if (!targetWeek) return;
      const label = (targetWeek.date || '').trim() || '此空白週次';
      if (!window.confirm('確定要刪除「'+label+'」的整週服事排班嗎？')) return;
      if (!canManageRoster() || weeks !== quarter().weeks || weeks[idx] !== targetWeek) return;
      const iso = isoWeek(targetWeek);
      weeks.splice(idx,1);
      // Remove only the matching week override; separate special events remain independent.
      if (iso && !weeks.some(w => isoWeek(w) === iso)) updateCalendar(calendar().filter(a => a.date !== iso || a.type === 'special'));
      else { saveRosterDraft(); updateQuarterHeaderAndTabs(); renderDesktopTable(); renderMobileCards(); }
      showToast('已刪除「'+label+'」');
    }

    document.addEventListener('click', (e) => {
      if (versionMenu && !versionMenu.hidden && !document.getElementById('version-status-wrap')?.contains(e.target)) {
        closeVersionDropdown();
      }
      if (activityActionMenu && !activityActionMenu.hidden && !activityActionMenu.contains(e.target)) {
        closeActivityActionMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeVersionDropdown();
        closeActivityActionMenu();
      }
    });

    // =========================================================================
    // 6. INTERACTIVE FIELD EDITING HELPERS
    // =========================================================================
    function cycleSpeakerType(weekIdx) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks;
      const order = ['church', 'external', 'outing'];
      const curr = weeks[weekIdx].speakerType || 'church';
      const next = order[(order.indexOf(curr) + 1) % order.length];
      weeks[weekIdx].speakerType = next;
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
      showToast(`已切換講員分類為「${SPEAKER_STYLES[next].label}」`);
    }

    function updateTagArray(weekIdx, arrayKey, rowIdx, rawText) {
      if (!canEditCol(TAG_COL[arrayKey] || '')) return;
      const weeks = quarter().weeks;
      const cleaned = rawText.replace(/\s+/g, ' ').trim();
      if ((weeks[weekIdx][arrayKey][rowIdx] || '') === cleaned) return;
      weeks[weekIdx][arrayKey][rowIdx] = cleaned;
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
    }

    // Storage is M月D日; the active quarter supplies the year. Reject
    // explicit years that cannot be represented without changing their meaning.
    function parseServeDate(value, rosterYear = quarter().year) {
      const text = String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, '');
      let m = /^(?:(民國)?(\d{2,4})[年/.\-])?(\d{1,2})[月/.\-](\d{1,2})(?:日|號|号)?$/.exec(text);
      if (!m) return null;
      const expectedYear = Number(rosterYear);
      let year = m[2] ? Number(m[2]) : expectedYear;
      if (m[2] && (m[1] || m[2].length < 4)) year += 1911;
      const month = Number(m[3]), day = Number(m[4]);
      if (year !== expectedYear || month < 1 || month > 12 || day < 1) return null;
      const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
      if (day > days) return null;
      return { month, day, display: `${month}月${day}日`, iso: `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}` };
    }
    // 點日期 → 日期正下方跳出小日曆（像 Google 表單），選了就寫回這個日期格；也可以直接打字
    function openDatePick(el, iso, fallbackMonth) {
      closeDatePick();
      // An inserted blank week inherits its neighbor's month, not Q1's first month.
      const month = Number(fallbackMonth);
      const defaultMonth = month >= 1 && month <= 12 ? month - 1 : (Number(currentQuarterKey.split('-Q')[1]) - 1) * 3;
      const base = /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(iso + 'T00:00') : new Date(Number(quarter().year), defaultMonth, 1);
      if (document.activeElement !== el) el.focus({preventScroll:true});
      let y = base.getFullYear(), m = base.getMonth();
      const pop = document.createElement('div');
      pop.id = 'serve-date-pop';
      pop.className = 'fixed z-50 bg-white border border-[#C5DEC8] rounded-xl shadow-lg p-2 text-[#1E3323] select-none';
      pop.style.width = '252px';
      // Preserve the editable field and its blur-to-save on both mouse and touch.
      pop.onpointerdown = pop.onmousedown = e => e.preventDefault();
      const draw = () => {
        const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
        let h = `<div class="flex items-center justify-between mb-1"><button type="button" data-n="-1" class="w-8 h-8 rounded-full hover:bg-[#EEF6EE] font-black text-[#2C5E34]">‹</button>` +
          `<div class="font-black text-[#2C5E34]">${y} 年 ${m + 1} 月</div><button type="button" data-n="1" class="w-8 h-8 rounded-full hover:bg-[#EEF6EE] font-black text-[#2C5E34]">›</button></div>` +
          '<div class="grid grid-cols-7 text-center text-xs font-bold text-[#5C7260] mb-1">' + [...'日一二三四五六'].map(d => `<div>${d}</div>`).join('') + '</div><div class="grid grid-cols-7 gap-0.5 text-center text-sm font-bold">';
        for (let i = 0; i < first; i++) h += '<div></div>';
        for (let d = 1; d <= days; d++) {
          const sel = base && y === base.getFullYear() && m === base.getMonth() && d === base.getDate() && iso;
          h += `<button type="button" data-d="${d}" class="h-8 rounded-full ${sel ? 'bg-[#3D7A47] text-white' : 'hover:bg-[#EEF6EE]'}">${d}</button>`;
        }
        pop.innerHTML = h + '</div>';
      };
      pop.onclick = e => {
        const n = e.target.closest('[data-n]'), d = e.target.closest('[data-d]');
        if (n) { m += +n.dataset.n; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); }
        else if (d) {
          if (y !== Number(quarter().year)) { showToast('請選擇目前服事表年度的日期'); return; }
          closeDatePick(); el.textContent = `${m + 1}月${d.dataset.d}日`; el.blur();
        }
      };
      draw();
      document.body.append(pop);
      const r = el.getBoundingClientRect(), ph = pop.offsetHeight;
      pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 260)) + 'px';
      pop.style.top = (r.bottom + 4 + ph > window.innerHeight && r.top > ph + 4 ? r.top - ph - 4 : r.bottom + 4) + 'px';
      el.addEventListener('blur', closeDatePick, { once: true });
      window.addEventListener('scroll', closeDatePick, { once: true, capture: true });
    }
    function closeDatePick() { const p = document.getElementById('serve-date-pop'); if (p) p.remove(); }
    function pickWeekDate(el, weekIdx) {
      if (!canManageRoster()) return;
      const week = quarter().weeks[weekIdx];
      if (week) openDatePick(el, isoWeek(week), week.month);
    }
    // Bind actual DOM events rather than building inline handlers with string
    // quotes; desktop, mobile and newly inserted rows share the same behavior.
    function bindWeekDateEditor(el, weekIdx) {
      if (!el || !el.isContentEditable) return;
      const editQuarter = currentQuarterKey, weekId = quarter().weeks[weekIdx]?.id;
      const liveIndex = () => currentQuarterKey === editQuarter && canManageRoster()
        ? quarter().weeks.findIndex(week => week.id === weekId) : -1;
      el.addEventListener('click', () => {
        const idx = liveIndex();
        if (idx >= 0) pickWeekDate(el, idx);
      });
      el.addEventListener('blur', () => {
        const idx = liveIndex();
        if (idx >= 0) updateActivityField(idx, 'date', el.innerText, el);
      });
    }
    // 全站規則：可編輯文字按 Enter＝結束（離開格子），Shift+Enter 才換行（格子自己處理過的就不管）
    document.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const t = e.target;
      if (t && t.isContentEditable) { e.preventDefault(); t.blur(); }
    });

    function updateActivityField(weekIdx, field, val, editor) {
      if (!canManageRoster()) return;
      const week = quarter().weeks[weekIdx];
      if (!week) return;
      let cleaned = val.trim();
      let monthChanged = false;
      if (field === 'speaker' && ['輸入講員', '輸入講員...'].includes(cleaned)) cleaned = '';
      if (field === 'date') {
        if (['輸入日期', '日期未定'].includes(cleaned)) cleaned = '';
        if (cleaned) {
          const parsed = parseServeDate(cleaned);
          if (!parsed) {
            if (editor) editor.textContent = week.date || '';
            showToast('日期無效，請輸入本年度日期（例如 2/5）');
            return;
          }
          cleaned = parsed.display;
          if (editor) editor.textContent = cleaned;
          monthChanged = Number(week.month) !== parsed.month;
          week.month = parsed.month;
        }
      }
      if ((week[field] || '') === cleaned && !monthChanged) {
        if (editor) editor.textContent = cleaned;
        return;
      }
      week[field] = cleaned;
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
    }

    function updateSongField(weekIdx, songKey, val) {
      if (!canEditCol('worship')) return;
      const weeks = quarter().weeks;
      weeks[weekIdx].songs[songKey] = val.trim();
      saveRosterDraft();
      renderMobileCards();
    }

    // Bottom-up special event stack helpers (first item at bottom, '+' stacks upward)
    function addEventItemUpward(weekIdx) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks;
      if (!Array.isArray(weeks[weekIdx].events)) {
        weeks[weekIdx].events = [];
      }
      // Prepend so the first existing item stays at the very bottom and new items stack upward
      weeks[weekIdx].events.unshift({ text: '新活動項目', color: 'red' });
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
    }

    function updateEventItem(weekIdx, evIdx, val) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks;
      const cleaned = val.trim();
      if (!cleaned) {
        weeks[weekIdx].events.splice(evIdx, 1);
        renderDesktopTable();
      } else {
        weeks[weekIdx].events[evIdx].text = cleaned;
      }
      saveRosterDraft();
      renderMobileCards();
    }

    function cycleEventColor(weekIdx, evIdx) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks;
      const curr = weeks[weekIdx].events[evIdx].color || 'red';
      const next = EVENT_COLOR_KEYS[(EVENT_COLOR_KEYS.indexOf(curr) + 1) % EVENT_COLOR_KEYS.length];
      weeks[weekIdx].events[evIdx].color = next;
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
    }

    function removeEventItem(weekIdx, evIdx) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks;
      weeks[weekIdx].events.splice(evIdx, 1);
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
    }

