/* SR Serve：版本狀態、當週活動選單、欄位編輯（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 5. WYSIWYG ADMIN CONTROLS (VERSION STATUS & WEEKLY ACTIVITY DROPDOWN)
    // =========================================================================
    const versionMenu = document.getElementById('version-status-menu');
    const activityActionMenu = document.getElementById('activity-action-menu');
    let activityMenuTargetWeekIdx = -1;

    function toggleVersionDropdown(e) {
      e.stopPropagation();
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
      setVersionStatus(status, true);
      if (canManageRoster()) {
        saveRosterDraft();
      }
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

      if (action === 'deleteWeek') {
        const label = (targetWeek.date || '').trim() || '此空白週次';
        if (!window.confirm(`確定要刪除「${label}」的整週服事排班嗎？此操作無法復原。`)) {
          return;
        }
        weeks.splice(idx, 1);
        saveRosterDraft();
        updateQuarterHeaderAndTabs();
        renderDesktopTable();
        renderMobileCards();
        showToast(`已刪除「${label}」`);
      }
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
      weeks[weekIdx][arrayKey][rowIdx] = rawText.replace(/\s+/g, ' ').trim();
      saveRosterDraft();
      renderDesktopTable();
      renderMobileCards();
    }

    // 日期：認得 2/11、2.11、2-11、2月11日 → 2月11日
    function normDate(s) {
      const m = /(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/.exec(String(s || ''));
      return m ? `${+m[1]}月${+m[2]}日` : String(s || '').trim();
    }
    // 點日期 → 跳出日曆（也可以直接打字）。iso＝目前的 yyyy-mm-dd，onPick(iso)
    function openDatePick(el, iso, onPick) {
      const r = el.getBoundingClientRect(), i = document.createElement('input');
      i.type = 'date'; i.value = iso || '';
      i.style.cssText = `position:fixed;left:${r.left}px;top:${r.bottom}px;width:1px;height:1px;opacity:0;border:0;padding:0`;
      document.body.append(i);
      let done = false;
      i.onchange = () => { if (done || !i.value) return; done = true; el.blur(); onPick(i.value); i.remove(); };
      i.onblur = () => setTimeout(() => i.remove(), 500);
      try { i.showPicker(); } catch (_) { i.remove(); }
    }
    function pickWeekDate(el, weekIdx) {
      if (!canManageRoster()) return;
      openDatePick(el, isoWeek(quarter().weeks[weekIdx]), v => updateActivityField(weekIdx, 'date', displayDate(v)));
    }
    // 全站規則：可編輯文字按 Enter＝結束（離開格子），Shift+Enter 才換行（格子自己處理過的就不管）
    document.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const t = e.target;
      if (t && t.isContentEditable) { e.preventDefault(); t.blur(); }
    });

    function updateActivityField(weekIdx, field, val) {
      if (!canManageRoster()) return;
      const weeks = quarter().weeks;
      const cleaned = val.trim();
      if (field === 'speaker' && cleaned === '輸入講員') {
        weeks[weekIdx][field] = '';
      } else if (field === 'date' && (cleaned === '輸入日期' || cleaned === '日期未定')) {
        weeks[weekIdx][field] = '';
      } else {
        weeks[weekIdx][field] = field === 'date' ? normDate(cleaned) : cleaned;
        if (field === 'date') {
          weeks[weekIdx].month = inferMonthFromDateStr(cleaned, weeks[weekIdx].month);
        }
      }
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

