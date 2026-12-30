/* SR Serve：電腦版表格（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 3. RENDER COMPACT DESKTOP SPREADSHEET TABLE
    // =========================================================================
    let desktopEventObserver;

    function alignDesktopEvents(weeks) {
      for (const {activityCell, lastSongCell} of weeks) {
        if (!lastSongCell.getClientRects().length) continue;
        const stack = activityCell.querySelector('.desktop-event-stack');
        const anchor = stack.querySelector('.desktop-event-row:last-child') ||
          stack.querySelector('.desktop-event-add');
        const song = lastSongCell.getBoundingClientRect();
        const note = anchor.getBoundingClientRect();
        const previous = parseFloat(stack.style.getPropertyValue('--desktop-event-offset')) || 0;
        const offset = previous + (song.top + song.height/2) - (note.top + note.height/2);
        if (Math.abs(offset-previous) > 0.25) {
          stack.style.setProperty('--desktop-event-offset', offset+'px');
        }
      }
    }

    // 愛宴最後一格（meal[5]）＝「訂便當」或空白（愛宴自煮，畫面上不顯示）。
    // 舊資料：愛宴其他格寫「訂便當／(訂便當)」→ 移到最後一格；Admin 開著時自動存回。
    const BENTO = '訂便當';
    const SONG_FIXES = { '?讚讚美揚揚': '讓讚美飛揚' };
    const NAME_FIXES = { '吳姻婕': '吳翊婕', '姻婕': '翊婕', '?陳品秀': '陳品秀', '?黎家玲': '黎家玲' };
    function normalizeBento(weeks) {
      let changed = false;
      (weeks || []).forEach(w => {
        // 2026 謄寫錯字修正（Henry 2026-11-30 確認）
        ['worship'].concat(Object.keys(SERVE_COLS)).forEach(k => (w[k] || []).forEach((x, i) => {
          const y = NAME_FIXES[x] && (k === 'worship' || x[0] !== '?') ? NAME_FIXES[x] : null;
          if (y) { w[k][i] = y; changed = true; }
        }));
        if (w.songs) Object.keys(w.songs).forEach(k => { if (SONG_FIXES[w.songs[k]]) { w.songs[k] = SONG_FIXES[w.songs[k]]; changed = true; } });
        if (!Array.isArray(w.meal)) return;
        while (w.meal.length < 6) w.meal.push('');
        let bento = /便當/.test(w.meal[5] || '');
        for (let i = 0; i < 5; i++) {
          if (/^[（(]?\s*訂?便當\s*[)）]?$/.test((w.meal[i] || '').trim())) { w.meal[i] = ''; bento = true; changed = true; }
        }
        const v = bento ? BENTO : '';
        if (w.meal[5] !== v && (bento || /便當|自煮|自主/.test(w.meal[5] || ''))) { w.meal[5] = v; changed = true; }
      });
      return fillExercise(weeks) || changed;
    }
    // 體操（exercise[1]）讚美操／健康操輪流：接著上一次（本季前面的週，或上一季最後一次），
    // 休會、出遊的週跳過；只填空格，已經寫的字不動（要改直接在格子裡改字）。
    const EXERCISES = ['讚美操', '健康操'];
    const EXERCISE_LEADERS = { '讚美操': '美鈴', '健康操': '夢凌' };
    function fillExercise(weeks) {
      if (!weeks || weeks !== quarter().weeks) return false;
      const [y, q] = currentQuarterKey.split('-Q').map(Number);
      const prev = quarterStore[q === 1 ? (y - 1) + '-Q4' : y + '-Q' + (q - 1)];
      let last = '';
      (prev && prev.weeks || []).forEach(w => { const e = ((w.exercise || [])[1] || '').trim(); if (EXERCISES.includes(e)) last = e; });
      let changed = false;
      weeks.forEach(w => {
        if (!Array.isArray(w.exercise) || weekOverride(w)) return;
        const e = (w.exercise[1] || '').trim();
        if (EXERCISES.includes(e)) { last = e; return; }
        if (e || !last) return;
        last = EXERCISES[1 - EXERCISES.indexOf(last)];
        w.exercise[1] = last; changed = true;
        if (!(w.exercise[0] || '').trim()) w.exercise[0] = EXERCISE_LEADERS[last]; // 帶操的人也一起填（空格才填）
      });
      return changed;
    }
    function renderDesktopTable() {
      window.ServeCellEditor?.beforeRender();
      if (normalizeBento(quarter().weeks) && canManageRoster()) setTimeout(saveRosterDraft, 0);
      const tbody = document.getElementById('roster-tbody');
      desktopEventObserver?.disconnect();
      tbody.innerHTML = '';
      const weekCells = [];

      const visibleItems = rosterSchedule();
      let gridWeekIndex = 0;
      visibleItems.forEach((item, index) => {
        const nextItem = visibleItems[index + 1];
        const isMonthEnd = nextItem && nextItem.month !== item.month;
        if (item.announcement) {
          const annRow = renderDesktopAnnouncement(item,isMonthEnd); annRow.dataset.month = item.month; tbody.append(annRow);
          return;
        }
        const {week,realIdx} = item;
        const displayIdx = gridWeekIndex++;
        const spStyle = SPEAKER_STYLES[week.speakerType] || SPEAKER_STYLES.church;
        const hasSpeaker = Boolean((week.speaker || '').trim());
        let activityCell;

        for (let r = 0; r < 6; r++) {
          const tr = document.createElement('tr');
          tr.dataset.month = item.month;
          let rowClasses = ['roster-row'];
          if (r === 5) {
            rowClasses.push(isMonthEnd ? 'month-divider' : 'week-divider');
          }
          tr.className = rowClasses.join(' ');

          // -----------------------------------------------------------------
          // COLUMN 1: 當週活動 (Row 0 spans all 6 rows: rowspan="6")
          // Bottom-aligned special events stack upward when '+' is clicked
          // -----------------------------------------------------------------
          if (r === 0) {
            const tdActivity = document.createElement('td');
            activityCell = tdActivity;
            tdActivity.rowSpan = 6;
            const dividerCellClass = isMonthEnd ? 'month-divider-cell' : 'week-divider-cell';
            tdActivity.className = `sticky-col-left activity-span-cell ${dividerCellClass} leading-normal`;

            const eventsList = Array.isArray(week.events) ? week.events : [];
            const eventsHtml = eventsList.map((ev, evIdx) => {
              const colorCfg = EVENT_COLORS[ev.color] || EVENT_COLORS.red;
              return `
                <div class="group/ev desktop-event-row leading-tight">
                  <button type="button" ${canManageRoster() ? '' : 'disabled'} onclick="cycleEventColor(${realIdx}, ${evIdx})"
                    title="點擊切換文字顏色（${colorCfg.label}）"
                    class="w-1.5 h-1.5 rounded-full ${colorCfg.dot} shrink-0 opacity-75 hover:opacity-100 hover:scale-125 transition-all"></button>
                  <div contenteditable="${canManageRoster()}"
                    data-placeholder="輸入活動..."
                    onblur="updateEventItem(${realIdx}, ${evIdx}, this.innerText)"
                    class="editable-cell desktop-event-text text-[12px] ${colorCfg.cls} px-0.5 py-0 rounded leading-tight min-h-[15px]">${escapeHtml(ev.text)}</div>
                  <button type="button" ${canManageRoster() ? '' : 'hidden'} onclick="removeEventItem(${realIdx}, ${evIdx})"
                    title="刪除此列"
                    class="desktop-event-action opacity-0 group-hover/ev:opacity-100 text-[11px] font-bold text-[#6C8570] hover:text-[#C53030] transition-opacity">×</button>
                </div>
              `;
            }).join('');

            tdActivity.innerHTML = `
              <div class="activity-span-inner">
                <!-- Top Stacked Block: Line 1 Date -> Line 2 Speaker -> Line 3 Topic -->
                <div class="space-y-1">
                  <!-- Line 1: Month & Day + Top-Right Admin Action Down Arrow -->
                  <div class="flex items-center justify-between gap-1">
                    <span contenteditable="${canManageRoster()}"
                      data-empty-label="輸入日期"
                      onblur="updateActivityField(${realIdx}, 'date', this.innerText, this)
                      onclick="pickWeekDate(this, ${realIdx})"
                      class="editable-cell inline-block text-[16px] font-black px-1 rounded leading-tight min-w-[68px] ${
                        (week.date || '').trim() ? 'text-[#2C5E34]' : 'text-[#5C7260]/60'
                      }">${(week.date || '').trim() ? escapeHtml(week.date) : (canManageRoster() ? '' : '日期未定')}</span>
                    <button type="button" ${canManageRoster() ? '' : 'hidden'}
                      onclick="openActivityActionMenu(event, ${realIdx})"
                      title="當週活動操作（休會 / 特殊活動 / 向上新增 / 向下新增）"
                      class="w-5 h-5 rounded-md bg-[#EEF6EE] hover:bg-[#3D7A47] text-[#2C5E34] hover:text-white border border-[#C5DEC8] flex items-center justify-center transition-colors shrink-0">
                      <svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                        <path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" />
                      </svg>
                    </button>
                  </div>

                  <!-- Line 2: Speaker -->
                  <div>
                    <div class="inline-flex items-center max-w-full rounded-lg border-2 px-1.5 py-0 shadow-2xs ${spStyle.cls}">
                      <span contenteditable="${canManageRoster()}"
                        data-placeholder="輸入講員..." data-empty-label="輸入講員"
                        onblur="updateActivityField(${realIdx}, 'speaker', this.innerText, this)"
                        class="editable-cell text-[16px] font-extrabold tracking-wide px-0.5 rounded leading-tight min-w-[74px] ${
                          hasSpeaker ? '' : 'text-[#5C7260]/60'
                        }">${hasSpeaker ? escapeHtml(week.speaker) : ''}</span>
                      <button type="button" ${canManageRoster() ? '' : 'hidden'} onclick="cycleSpeakerType(${realIdx})"
                        title="切換講員分類底色（${spStyle.label}）"
                        class="ml-1 w-4 h-4 rounded-full bg-white/85 hover:bg-white border border-[#3D7A47]/40 flex items-center justify-center text-[10px] font-black text-[#2C5E34] shrink-0">
                        ↻
                      </button>
                    </div>
                  </div>

                  <!-- Line 3: Topic -->
                  <div contenteditable="${canManageRoster()}"
                    onblur="updateActivityField(${realIdx}, 'topic', this.innerText)"
                    class="editable-cell text-[13px] font-bold text-[#2B5D82] leading-snug px-1 rounded min-h-[18px]">${escapeHtml(week.topic)}</div>
                </div>

                <!-- Bottom-Aligned Special Events (Flush with bottom border; '+' stacks upward) -->
                <div class="desktop-event-stack">
                  <div class="space-y-0.5">
                    ${eventsHtml}
                  </div>
                  <button type="button" ${canManageRoster() ? '' : 'hidden'} onclick="addEventItemUpward(${realIdx})"
                    title="新增特別事件（從最底下往上疊加）"
                    class="desktop-event-action desktop-event-add text-[#3D7A47] hover:text-[#1E3323] text-xs font-black transition-colors">
                    +
                  </button>
                </div>
              </div>
            `;
            tr.appendChild(tdActivity);
          }

          const globalRow = displayIdx * 6 + r;

          // -----------------------------------------------------------------
          // COLUMNS 2-5: 敬拜(0), 樂手(1), 投影片(2), 音控(3) + 條列式三首詩歌
          // -----------------------------------------------------------------
          if (r < 3) {
            [
              { colKey: 'worship', gridCol: 0 },
              { colKey: 'musician', gridCol: 1 },
              { colKey: 'slides', gridCol: 2 },
              { colKey: 'sound', gridCol: 3 }
            ].forEach(({ colKey, gridCol }) => {
              tr.appendChild(createNameCell(realIdx, colKey, r, week[colKey][r] || '', globalRow, gridCol));
            });
          } else {
            const songConfigs = {
              3: { key: 'fast', label: '快歌', badgeCls: 'bg-[#FEF5DC] text-[#9A6700] border-[#F4BD3E]', placeholder: '輸入快歌...' },
              4: { key: 'slow1', label: '慢歌', badgeCls: 'bg-[#E6F4F6] text-[#1E5B70] border-[#8BC3CB]', placeholder: '輸入慢歌一...' },
              5: { key: 'slow2', label: '慢歌', badgeCls: 'bg-[#E6F4F6] text-[#1E5B70] border-[#8BC3CB]', placeholder: '輸入慢歌二...' }
            };
            const cfg = songConfigs[r];
            const tdSongRow = document.createElement('td');
            tdSongRow.colSpan = 4;
            tdSongRow.dataset.globalRow = globalRow;
            tdSongRow.dataset.gridColStart = 0;
            tdSongRow.dataset.gridColEnd = 3;
            tdSongRow.className = 'bg-[#F4F9F4] px-1.5 h-[31px] leading-[31px] align-middle';
            attachGridCellEvents(tdSongRow, globalRow, 0, canEditCol('worship'));
            tdSongRow.innerHTML = `
              <div class="flex items-center gap-1 h-full">
                <span class="inline-flex items-center justify-center text-[11px] font-black px-1.5 py-0.5 rounded border shrink-0 leading-none ${cfg.badgeCls}">
                  ${cfg.label}
                </span>
                <input type="text"
                  data-song-row="${globalRow}"
                  value="${escapeHtml(week.songs[cfg.key])}"
                  ${canEditCol('worship') ? '' : 'readonly'}
                  oninput="updateSongField(${realIdx}, '${cfg.key}', this.value)"
                  placeholder="${cfg.placeholder}"
                  class="w-full h-[24px] text-[14px] font-bold text-[#1E3323] bg-transparent px-1 rounded focus:bg-white focus:ring-1 focus:ring-[#3D7A47] focus:outline-none" />
              </div>
            `;
            const songInput = tdSongRow.querySelector('input');
            bindServeSongEditor(songInput, week.id, currentQuarterKey, cfg);
            songInput.addEventListener('keydown', (e) => {
              if (e.isComposing || e.key !== 'Enter') return;
              if (e.shiftKey) return;
              e.preventDefault();
              let nextRow = globalRow + 1;
              if (nextRow % 6 === 0) nextRow += 3;
              const nextInput = document.querySelector(`input[data-song-row="${nextRow}"]`);
              if (nextInput) {
                nextInput.focus();
                nextInput.select();
              } else {
                songInput.blur();
              }
            });
            tr.appendChild(tdSongRow);
            if (r === 5) weekCells.push({activityCell,lastSongCell:tdSongRow});
          }

          // -----------------------------------------------------------------
          // COLUMN 6: 攝影 (gridCol = 4)
          // -----------------------------------------------------------------
          tr.appendChild(createNameCell(realIdx, 'photo', r, week.photo[r] || '', globalRow, 4));

          // -----------------------------------------------------------------
          // COLUMN 7: 招待 — Fixed Position Pill (gridCol = 5) + Name (gridCol = 6)
          // -----------------------------------------------------------------
          const tdUsherTag = document.createElement('td');
          const usherTagText = (week.usherTags[r] || '').trim();
          tdUsherTag.dataset.globalRow = globalRow;
          tdUsherTag.dataset.gridCol = 5;
          tdUsherTag.dataset.isFixed = 'true';
          tdUsherTag.className = 'px-0.5 h-[31px] align-middle text-center bg-[#F7FAF7] select-none';
          attachGridCellEvents(tdUsherTag, globalRow, 5, canEditCol('usher'));
          tdUsherTag.innerHTML = usherTagText
            ? `<span contenteditable="${canEditCol('usher')}"
                onblur="updateTagArray(${realIdx}, 'usherTags', ${r}, this.innerText)"
                class="editable-cell inline-flex items-center justify-center w-[54px] h-[22px] text-[11px] font-bold rounded-full border border-[#C5DEC8] bg-[#EEF6EE] text-[#2C5E34] leading-none whitespace-nowrap">${escapeHtml(usherTagText)}</span>`
            : `<span contenteditable="${canEditCol('usher')}"
                onblur="updateTagArray(${realIdx}, 'usherTags', ${r}, this.innerText)"
                class="editable-cell inline-flex items-center justify-center w-[54px] h-[22px] text-[11px] rounded-full text-transparent"></span>`;
          tr.appendChild(tdUsherTag);
          tr.appendChild(createNameCell(realIdx, 'usher', r, week.usher[r] || '', globalRow, 6));

          // -----------------------------------------------------------------
          // COLUMN 8: 愛宴 (gridCol = 7)
          // -----------------------------------------------------------------
          tr.appendChild(createNameCell(realIdx, 'meal', r, week.meal[r] || '', globalRow, 7));

          // -----------------------------------------------------------------
          // COLUMN 9: 接送 — Fixed Vehicle Pill (gridCol = 8) + Name (gridCol = 9)
          // -----------------------------------------------------------------
          const tdCar = document.createElement('td');
          const carLabel = (week.shuttleCars[r] || '').trim();
          const isChurchCar = carLabel.includes('教會車');
          tdCar.dataset.globalRow = globalRow;
          tdCar.dataset.gridCol = 8;
          tdCar.dataset.isFixed = 'true';
          tdCar.className = 'px-0.5 h-[31px] align-middle text-center bg-[#F7FAF7] select-none';
          attachGridCellEvents(tdCar, globalRow, 8, canEditCol('shuttle'));

          if (carLabel) {
            let innerCarHtml = escapeHtml(carLabel);
            if (isChurchCar && carLabel.includes(' ')) {
              const parts = carLabel.split(/\s+/);
              innerCarHtml = `${escapeHtml(parts[0])}<br/>${escapeHtml(parts.slice(1).join(' '))}`;
            }
            const carBadgeStyle = isChurchCar
              ? 'border-[#8BC3CB] bg-[#E6F4F6] text-[#1E5B70] font-black text-[10px] leading-[1.06]'
              : 'border-[#C5DEC8] bg-[#EEF6EE] text-[#2C5E34] font-bold text-[11px] leading-none';

            tdCar.innerHTML = `<span contenteditable="${canEditCol('shuttle')}"
              onblur="updateTagArray(${realIdx}, 'shuttleCars', ${r}, this.innerText)"
              class="editable-cell inline-flex flex-col items-center justify-center w-[64px] h-[25px] rounded-lg border px-0.5 text-center ${carBadgeStyle}">${innerCarHtml}</span>`;
          } else {
            tdCar.innerHTML = `<span contenteditable="${canEditCol('shuttle')}"
              onblur="updateTagArray(${realIdx}, 'shuttleCars', ${r}, this.innerText)"
              class="editable-cell inline-flex items-center justify-center w-[64px] h-[25px] rounded-lg text-transparent"></span>`;
          }
          tr.appendChild(tdCar);
          tr.appendChild(createNameCell(realIdx, 'shuttle', r, week.shuttle[r] || '', globalRow, 9));

          // -----------------------------------------------------------------
          // COLUMN 10: 點名 (gridCol = 10)
          // -----------------------------------------------------------------
          tr.appendChild(createNameCell(realIdx, 'rollcall', r, week.rollcall[r] || '', globalRow, 10));

          // -----------------------------------------------------------------
          // COLUMN 11: 交誼廳 — Vertical Label (gridCol = 11) + Reception (gridCol = 12)
          //                     Vertical Label (gridCol = 13) + BP (gridCol = 14)
          // -----------------------------------------------------------------
          if (r === 0) {
            const tdVerticalRecLabel = document.createElement('td');
            tdVerticalRecLabel.rowSpan = 6;
            tdVerticalRecLabel.dataset.globalRowStart = displayIdx * 6;
            tdVerticalRecLabel.dataset.globalRowEnd = displayIdx * 6 + 5;
            tdVerticalRecLabel.dataset.gridCol = 11;
            tdVerticalRecLabel.dataset.isFixed = 'true';
            const vDividerClass = isMonthEnd ? 'month-divider-cell' : 'week-divider-cell';
            tdVerticalRecLabel.className = `bg-[#EEF6EE] ${vDividerClass} text-[#2C5E34] font-bold text-[12px] text-center align-top py-1 select-none cursor-pointer hover:bg-[#DCECDC] leading-none`;
            attachGridCellEvents(tdVerticalRecLabel, displayIdx * 6, 11, false);
            tdVerticalRecLabel.innerHTML = `<div class="vertical-zh-single mx-auto">交誼廳接待</div>`;
            tr.appendChild(tdVerticalRecLabel);
          }
          tr.appendChild(createNameCell(realIdx, 'loungeReception', r, week.loungeReception[r] || '', globalRow, 12));

          // 右欄：上三格（loungeBP 0–2）標「交誼廳接待」，下三格（loungeBP 3–5）標「量血壓」
          if (r === 0 || r === 3) {
            const isRecHalf = r === 0;
            const tdVerticalBpLabel = document.createElement('td');
            tdVerticalBpLabel.rowSpan = 3;
            tdVerticalBpLabel.dataset.globalRowStart = displayIdx * 6 + r;
            tdVerticalBpLabel.dataset.globalRowEnd = displayIdx * 6 + r + 2;
            tdVerticalBpLabel.dataset.gridCol = 13;
            tdVerticalBpLabel.dataset.isFixed = 'true';
            const bpDividerClass = isMonthEnd ? 'month-divider-cell' : 'week-divider-cell';
            tdVerticalBpLabel.className = `bg-[#E6F4F6] ${bpDividerClass} text-[#23626E] font-bold text-[12px] text-center align-middle py-1 select-none cursor-pointer hover:bg-[#D3ECF0] leading-none`;
            if (isRecHalf) tdVerticalBpLabel.className = tdVerticalBpLabel.className.replace(bpDividerClass, '').replace('bg-[#E6F4F6]', 'bg-[#EEF6EE]').replace('text-[#23626E]', 'text-[#2C5E34]').replace('hover:bg-[#D3ECF0]', 'hover:bg-[#DCECDC]').replace('align-middle', 'align-top');
            if (!isRecHalf) tdVerticalBpLabel.classList.add('lounge-half-divider');
            attachGridCellEvents(tdVerticalBpLabel, displayIdx * 6 + r, 13, false);
            tdVerticalBpLabel.innerHTML = `<div class="vertical-zh-single mx-auto">${isRecHalf ? '交誼廳接待' : '量血壓'}</div>`;
            tr.appendChild(tdVerticalBpLabel);
          }
          const loungeRightName = createNameCell(realIdx, 'loungeBP', r, week.loungeBP[r] || '', globalRow, 14);
          if (r === 3) loungeRightName.classList.add('lounge-half-divider');
          tr.appendChild(loungeRightName);

          // -----------------------------------------------------------------
          // COLUMN 12 & 13: 體操 (gridCol = 15) & 值班 (gridCol = 16)
          // -----------------------------------------------------------------
          tr.appendChild(createNameCell(realIdx, 'exercise', r, week.exercise[r] || '', globalRow, 15));
          tr.appendChild(createNameCell(realIdx, 'duty', r, week.duty[r] || '', globalRow, 16));

          tbody.appendChild(tr);
        }
      });

      alignDesktopEvents(weekCells);
      if (typeof ResizeObserver !== 'undefined') {
        desktopEventObserver = new ResizeObserver(() => alignDesktopEvents(weekCells));
        for (const {activityCell,lastSongCell} of weekCells) {
          desktopEventObserver.observe(activityCell);
          desktopEventObserver.observe(lastSongCell);
        }
      }
      updateSelectionVisuals();
    }

    function focusEditableCell(td) {
      if (!td) return;
      const target = td.querySelector('.roster-name-editor') || td;
      target.focus();
      const range = document.createRange();
      range.selectNodeContents(target);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }

    function insertNewlineInCell() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const textNode = document.createTextNode('\n');
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    function moveToNextEditableCellInColumn(globalRow, gridCol) {
      const colSpec = GRID_COLS[gridCol];
      if (!colSpec || colSpec.type !== 'editable') return null;

      let candidateRow = globalRow + 1;
      // For 3-row columns (worship/musician/slides/sound), skip song rows 3..5 to next week's row 0
      if (colSpec.maxRow === 3 && (candidateRow % 6) >= 3) {
        candidateRow = (Math.floor(globalRow / 6) + 1) * 6;
      }

      const nextTd = document.querySelector(
        `#roster-tbody td[data-global-row="${candidateRow}"][data-grid-col="${gridCol}"][data-editable-cell="true"]`
      );
      if (nextTd) {
        selectionRange = { startR: candidateRow, startC: gridCol, endR: candidateRow, endC: gridCol };
        updateSelectionVisuals();
        focusEditableCell(nextTd);
      }
      return nextTd;
    }

    // Songs share the phone formula bar, while keeping their native desktop
    // input and the existing worship-column permissions and save pipeline.
    function bindServeSongEditor(input, weekId, editQuarter, cfg) {
      const liveWeek = () => currentQuarterKey === editQuarter ? quarter().weeks.find(w => w.id === weekId) : null;
      const valid = () => input.isConnected && !input.readOnly && !input.disabled && canEditCol('worship') && !!liveWeek()?.songs;
      const read = () => liveWeek()?.songs?.[cfg.key] || '';
      input._serveMobileEdit = {
        label: cfg.label,
        valid,
        read,
        preview: value => { input.value = value; },
        commit: (value, initial) => {
          if (!valid()) { input.value = read(); return; }
          const previous = read();
          const cleaned = String(value).trim();
          if (cleaned === initial || (previous !== initial && previous !== cleaned)) {
            input.value = previous;
            if (cleaned !== initial && previous !== cleaned) showToast('此格已被其他人修改，本次未覆蓋');
            return;
          }
          input.value = cleaned;
          if (previous === cleaned) return;
          liveWeek().songs[cfg.key] = cleaned;
          saveRosterDraft();
          renderMobileCards();
        }
      };
    }

    function createNameCell(weekIdx, colKey, rowIdx, value, globalRow, gridCol) {
      const weeks = quarter().weeks;
      const td = document.createElement('td');
      const editor = document.createElement('div');
      const isChanged = weeks[weekIdx].changedCells[`${colKey}:${rowIdx}`];
      const isPraiseExerciseNote = colKey === 'exercise' && (value === '讚美操' || value === '健康操');
      const editable = canEditCol(colKey);

      td.dataset.weekIdx = weekIdx;
      td.dataset.colKey = colKey;
      td.dataset.rowIdx = rowIdx;
      td.dataset.globalRow = globalRow;
      td.dataset.gridCol = gridCol;
      td.dataset.editableCell = String(editable);

      td.className = `roster-name-cell text-center text-[16px] font-bold tracking-normal ${
        isChanged
          ? 'bg-[#E53E3E] text-white font-black'
          : isPraiseExerciseNote
            ? (value === '讚美操' ? 'text-[#E0007F] !text-[14px] font-bold' : 'text-[#8E3FD6] !text-[14px] font-bold')
            : 'text-[#1E3323]'
      }`;

      if (colKey === 'meal' && rowIdx === 5) { // 訂便當／愛宴自煮
        td.className = 'roster-name-cell text-center';
        if (editable) {
          const sel = document.createElement('select');
          sel.className = 'text-[12px] font-bold rounded-md border border-[#FDBA74] ' + (value === BENTO ? 'bg-[#FFF1E0] text-[#C2410C]' : 'bg-white text-[#6B7280]');
          sel.innerHTML = '<option value="">愛宴自煮</option><option value="訂便當">訂便當</option>';
          sel.value = value === BENTO ? BENTO : '';
          ['mousedown', 'touchstart', 'keydown'].forEach(t => sel.addEventListener(t, e => e.stopPropagation()));
          sel.onchange = () => {
            if (!canEditCol(colKey)) return;
            weeks[weekIdx].meal[5] = sel.value;
            saveRosterDraft(); renderDesktopTable(); renderMobileCards();
          };
          td.appendChild(sel);
        } else if (value === BENTO) {
          td.innerHTML = '<span class="text-[12px] font-black px-1.5 py-0.5 rounded-md bg-[#FFF1E0] text-[#C2410C] border border-[#FDBA74]">訂便當</span>';
        }
        attachGridCellEvents(td, globalRow, gridCol, false);
        return td;
      }

      editor.className = 'roster-name-editor';
      editor.contentEditable = String(editable);
      editor.textContent = value;
      td.appendChild(editor);

      attachGridCellEvents(td, globalRow, gridCol, editable);

      const editQuarter = currentQuarterKey, editWeekId = weeks[weekIdx].id;
      const liveWeek = () => currentQuarterKey === editQuarter ? quarter().weeks.find(w => w.id === editWeekId) : null;
      const validMobileEdit = () => editor.isConnected && editor.isContentEditable && canEditCol(colKey) && !!liveWeek()?.[colKey];
      function storeName(raw, initial) {
        if (!canEditCol(colKey)) return;
        // Preserve internal newlines created by Shift+Enter while stripping trailing empty lines
        const mobileEdit = typeof raw === 'string';
        const cleaned = (mobileEdit ? raw : editor.innerText).replace(/\r\n/g, '\n').replace(/\n+$/, '');
        const week = mobileEdit ? liveWeek() : weeks[weekIdx];
        if (!week || (mobileEdit && !validMobileEdit())) return;
        const previous = week[colKey][rowIdx] || '';
        if (mobileEdit) {
          // Never overwrite a concurrently changed cell or a different quarter.
          if (cleaned === initial || (previous !== initial && previous !== cleaned)) {
            editor.textContent = previous;
            if (cleaned !== initial && previous !== cleaned) showToast('此格已被其他人修改，本次未覆蓋');
            return;
          }
          editor.textContent = cleaned;
        }
        if (previous === cleaned) return;
        week[colKey][rowIdx] = cleaned;
        saveRosterDraft();
      }
      editor._serveMobileEdit = {
        label: `${weeks[weekIdx].date || ''}／${SEARCH_ROLES[colKey] || colKey}`,
        valid: validMobileEdit,
        read: () => liveWeek()?.[colKey]?.[rowIdx] || '',
        commit: (value, initial) => { storeName(value, initial); renderMobileCards(); }
      };
      editor.oninput = event => { if (!event.isComposing) storeName(); };
      editor.oncompositionend = storeName;
      editor.onblur = () => { storeName(); renderMobileCards(); };

      editor.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          if (e.shiftKey) {
            // Shift + Enter: insert newline inside inner div (fixed 31px height clips overflow)
            if (canEditCol(colKey)) {
              insertNewlineInCell();
              storeName();
            }
          } else {
            // Enter: save and move directly to next cell without inserting newline
            storeName();
            const moved = moveToNextEditableCellInColumn(globalRow, gridCol);
            if (!moved) editor.blur();
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          storeName();
          editor.blur();
          extraRanges = [];
          selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
          updateSelectionVisuals();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          storeName();
          editor.blur();
          navigateGridByArrow(e.shiftKey ? 'ArrowLeft' : 'ArrowRight', false, true);
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          storeName();
          editor.blur();
          navigateGridByArrow(e.key, false, false);
        }
      });

      editor.onpaste = (e) => {
        const text = (e.clipboardData || window.clipboardData).getData('text');
        if (text && (text.includes('\n') || text.includes('\t'))) {
          e.preventDefault();
          applyRectangularPaste(text);
        }
      };

      return td;
    }

