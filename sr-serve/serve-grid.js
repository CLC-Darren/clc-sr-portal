/* SR Serve：選取、方向鍵、複製貼上（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 4. GOOGLE SHEETS SELECTION, ARROW NAVIGATION, CTRL MULTI-SELECT, COPY & PASTE
    // =========================================================================
    let isTouchInteraction = false;
    let nativeTextCell = null, menuTextCell = null;
    const hasNativeSelection = () => {
      const selection = window.getSelection();
      return !!(selection && !selection.isCollapsed && selection.toString());
    };
    const nativeTextMode = () => !!nativeTextCell?.isConnected;
    const nativeCellGesture = td => nativeTextMode() && nativeTextCell === td;
    const isNativeTextControl = el => !!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
    function endNativeTextMode(clear = false) {
      if (!nativeTextCell) return;
      if (clear && window.getSelection()?.containsNode(nativeTextCell,true)) window.getSelection().removeAllRanges();
      nativeTextCell.classList.remove('gs-native-text');
      nativeTextCell = null;
    }
    document.addEventListener('pointerdown', e => {
      if (nativeTextMode() && !nativeTextCell.contains(e.target)) endNativeTextMode(true);
    }, true);
    // Select once on entry, not on subsequent clicks while editing. The first
    // native pointer click can reset a focus selection, so reapply after it.
    const serveEditorSelector = '#roster-tbody [contenteditable="true"], #mobile-cards-list [contenteditable="true"], #roster-tbody input[data-song-row]:not([readonly]):not([disabled])';
    function selectServeEditor(el) {
      if (!el?.matches(serveEditorSelector) || document.activeElement !== el) return;
      if (el.matches('input')) { el.select(); return; }
      const selection = window.getSelection(), range = document.createRange();
      range.selectNodeContents(el);
      if (selection) { selection.removeAllRanges(); selection.addRange(range); }
    }
    let enteringEditor = null, lastEntryClick = null;
    document.addEventListener('pointerdown', e => {
      const el = e.target.closest?.(serveEditorSelector);
      enteringEditor = el && el !== document.activeElement && e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey
        ? { el, x:e.clientX, y:e.clientY } : null;
      if (!e.target.closest?.('#roster-tbody td[data-global-row], #roster-tbody td[data-global-row-start], #cell-context-menu, #serve-cell-editor-host, #serve-copy-dialog')) {
        clearGridSelection();
      }
    }, true);
    document.addEventListener('focusin', e => selectServeEditor(e.target));
    document.addEventListener('click', e => {
      const entry = enteringEditor;
      enteringEditor = null;
      lastEntryClick = null;
      if (entry && entry.el.contains(e.target) && Math.hypot(e.clientX-entry.x,e.clientY-entry.y) <= 10) {
        selectServeEditor(entry.el);
        if (document.activeElement === entry.el) lastEntryClick = entry.el;
      }
    }, true);
    function clearGridSelection() {
      if (!selectionRange && !extraRanges.length) return;
      selectionRange = null;
      extraRanges = [];
      isDraggingSelection = false;
      stopDesktopDragAutoScroll();
      updateSelectionVisuals();
    }
    function selectCellText(td) {
      if (!td?.isConnected) return;
      endNativeTextMode(true);
      clearLongPressTimer();
      isTouchExtendingRange = false; longPressTriggered = false; isTouchInteraction = false;
      consumedTouchCell = null; consumedTouchUntil = 0; clearGridTouchCell();
      isDraggingSelection = false; stopDesktopDragAutoScroll();
      const viewport = document.getElementById('roster-scroll');
      if (viewport) viewport.style.touchAction = '';
      nativeTextCell = td;
      td.classList.add('gs-native-text');
      const target = td.querySelector('.roster-name-editor, .editable-cell, input, select') || td;
      if (target.matches('input, textarea')) {
        target.focus(); target.select();
      } else if (target.matches('select')) {
        endNativeTextMode();
        return;
      } else {
        const sel = window.getSelection(), range = document.createRange();
        range.selectNodeContents(target);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      }
      if (matchMedia('(pointer:coarse)').matches) showToast('長按文字可調整選取範圍');
    }

    function isMobileTableMode() {
      return document.body.classList.contains('roster-table-view') || window.innerWidth < 900;
    }

    function isCoordInCurrentSelection(r, c) {
      return getAllNormalizedRanges().some(norm =>
        r >= norm.minR && r <= norm.maxR && c >= norm.minC && c <= norm.maxC
      );
    }

    function clearLongPressTimer() {
      if (longPressTimer !== null) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }

    function updateSelectionByClientPoint(clientX, clientY) {
      const viewport = document.getElementById('roster-scroll');
      if (!viewport) return;
      const vpRect = viewport.getBoundingClientRect();
      // Clamp sample point inside the visible table area (avoid sticky left column overlap)
      const stickyCol = viewport.querySelector('.sticky-corner');
      const stickyRight = stickyCol ? stickyCol.getBoundingClientRect().right : vpRect.left + 188;
      const headerEl = viewport.querySelector('thead');
      const headerBottom = headerEl ? headerEl.getBoundingClientRect().bottom : vpRect.top + 60;

      const sampleX = Math.max(stickyRight + 4, Math.min(vpRect.right - 4, clientX));
      const sampleY = Math.max(headerBottom + 4, Math.min(vpRect.bottom - 4, clientY));

      const el = document.elementFromPoint(sampleX, sampleY);
      const td = el && el.closest('#roster-tbody td');
      if (!td) return;

      let targetR, targetC;
      if (td.dataset.globalRow !== undefined && td.dataset.gridCol !== undefined) {
        targetR = Number(td.dataset.globalRow);
        targetC = Number(td.dataset.gridCol);
      } else if (td.dataset.globalRowStart !== undefined && td.dataset.gridCol !== undefined) {
        targetR = Number(td.dataset.globalRowStart);
        targetC = Number(td.dataset.gridCol);
      } else if (td.dataset.globalRow !== undefined && td.dataset.gridColStart !== undefined) {
        targetR = Number(td.dataset.globalRow);
        targetC = Number(td.dataset.gridColStart);
      } else {
        return;
      }

      if (!selectionRange) return;
      if (selectionRange.endR !== targetR || selectionRange.endC !== targetC) {
        selectionRange.endR = targetR;
        selectionRange.endC = targetC;
        updateSelectionVisuals();
      }
    }

    function startDesktopDragAutoScroll() {
      if (autoScrollRafId !== null) return;
      const step = () => {
        if (!isDraggingSelection) {
          autoScrollRafId = null;
          return;
        }
        const viewport = document.getElementById('roster-scroll');
        if (viewport) {
          const rect = viewport.getBoundingClientRect();
          const stickyCol = viewport.querySelector('.sticky-corner');
          const leftBound = stickyCol ? stickyCol.getBoundingClientRect().right : rect.left;
          const headerEl = viewport.querySelector('thead');
          const topBound = headerEl ? headerEl.getBoundingClientRect().bottom : rect.top;
          const edgeThreshold = 44;
          const maxSpeed = 18;
          let dx = 0;
          let dy = 0;

          if (lastDragClientX > rect.right - edgeThreshold) {
            const ratio = Math.min(1.5, (lastDragClientX - (rect.right - edgeThreshold)) / edgeThreshold);
            dx = Math.ceil(maxSpeed * ratio);
          } else if (lastDragClientX < leftBound + edgeThreshold) {
            const ratio = Math.min(1.5, ((leftBound + edgeThreshold) - lastDragClientX) / edgeThreshold);
            dx = -Math.ceil(maxSpeed * ratio);
          }

          if (lastDragClientY > rect.bottom - edgeThreshold) {
            const ratio = Math.min(1.5, (lastDragClientY - (rect.bottom - edgeThreshold)) / edgeThreshold);
            dy = Math.ceil(maxSpeed * ratio);
          } else if (lastDragClientY < topBound + edgeThreshold) {
            const ratio = Math.min(1.5, ((topBound + edgeThreshold) - lastDragClientY) / edgeThreshold);
            dy = -Math.ceil(maxSpeed * ratio);
          }

          if (dx !== 0 || dy !== 0) {
            viewport.scrollLeft += dx;
            viewport.scrollTop += dy;
            updateSelectionByClientPoint(lastDragClientX, lastDragClientY);
          }
        }
        autoScrollRafId = requestAnimationFrame(step);
      };
      autoScrollRafId = requestAnimationFrame(step);
    }

    function stopDesktopDragAutoScroll() {
      if (autoScrollRafId !== null) {
        cancelAnimationFrame(autoScrollRafId);
        autoScrollRafId = null;
      }
    }

    document.addEventListener('mousemove', (e) => {
      if (!isDraggingSelection) return;
      lastDragClientX = e.clientX;
      lastDragClientY = e.clientY;
      updateSelectionByClientPoint(e.clientX, e.clientY);
    });

    // 手機（Henry 2026-12-01）：點一下（手指放開、沒移動）就選格＋進入編輯跳鍵盤；手指有移動＝捲動；長按＝複製／貼上／清除選單。
    // 正在編輯的格子：點、長按都交給瀏覽器（放游標、系統選單），不跳我們的選單。
    const LONG_PRESS_MS = 600, TAP_SLOP_PX = 10;
    let gridTouchCell = null, gridTouchStartedAt = 0, gridTouchNative = false;
    function clearGridTouchCell() {
      gridTouchCell?.classList.remove('gs-grid-touch');
      gridTouchCell = null; gridTouchNative = false;
    }
    let consumedTouchCell = null, consumedTouchUntil = 0;
    function consumeGridLongPress(td) {
      longPressTriggered = true;
      consumedTouchCell = td;
      consumedTouchUntil = Date.now() + 1000;
    }
    function suppressGridTouchMouse(e) {
      if (nativeTextMode() || !consumedTouchCell || Date.now() > consumedTouchUntil) return;
      if (!consumedTouchCell.contains(e.target)) return;
      if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents === false) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    // A native contextmenu can be followed by synthetic mouse/click events.
    // Consume those before they reach contenteditable or close the menu.
    ['mousedown', 'mouseup', 'click', 'dblclick'].forEach(type =>
      document.addEventListener(type, suppressGridTouchMouse, true));
    function startTouchEdit(td) {
      const target = td.querySelector('.roster-name-editor[contenteditable="true"], .editable-cell[contenteditable="true"], input[data-song-row]:not([readonly]):not([disabled])');
      if (!target) return;
      if (target.matches('input[data-song-row]') && !canEditCol('worship')) return;
      if (window.ServeCellEditor?.open(td, target)) return;
      target.focus();
      selectServeEditor(target);
    }
    const isEditingCell = td => { const a = document.activeElement; return !!(a && td.contains(a) && (a.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(a.tagName) && !a.readOnly && !a.disabled))); };
    function attachGridCellEvents(td, globalRow, gridCol, isEditableName) {
      // Right mouse down can focus a contenteditable before contextmenu fires.
      // Capture the previous mode, and cancel that default focus in grid mode.
      let rightGesture = null;
      function rememberRightGesture(e) {
        if (e.button !== 2 || e.pointerType === 'touch' ||
            e.sourceCapabilities?.firesTouchEvents === true) return;
        if (e.type === 'pointerdown' || !rightGesture || Date.now() - rightGesture.time > 1500) {
          rightGesture = { native: nativeCellGesture(td) || isEditingCell(td), time: Date.now() };
        }
        if (!rightGesture.native && e.cancelable) e.preventDefault();
      }
      td.addEventListener('pointerdown', rememberRightGesture, true);
      td.addEventListener('mousedown', rememberRightGesture, true);
      td.addEventListener('touchstart', (e) => {
        isTouchInteraction = true;
        clearGridTouchCell();
        gridTouchCell = td;
        // Decide once at touchstart. A browser may focus an editor during a
        // long press, but that must not switch the same gesture to native mode.
        gridTouchNative = nativeCellGesture(td) || isEditingCell(td);
        gridTouchStartedAt = Date.now();
        consumedTouchCell = null;
        consumedTouchUntil = 0;
        if (gridTouchNative) {
          closeCellContextMenu(); longPressTriggered = false; clearLongPressTimer();
          isTouchExtendingRange = false; touchMovedSignificantly = true; isTouchInteraction = false;
          const viewport = document.getElementById('roster-scroll'); if (viewport) viewport.style.touchAction = '';
          return;
        }
        td.classList.add('gs-grid-touch');
        longPressTriggered = false;
        clearLongPressTimer();
        if (!e.touches || e.touches.length !== 1) return;
        const touch = e.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        touchMovedSignificantly = false;

        // Mobile long-press (600ms): select the cell and open the menu.
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          if (touchMovedSignificantly || gridTouchCell !== td || gridTouchNative) return;
          consumeGridLongPress(td);
          isTouchExtendingRange = false;
          const viewport = document.getElementById('roster-scroll');
          if (viewport) viewport.style.touchAction = '';
          const winSel = window.getSelection();
          if (winSel) winSel.removeAllRanges();
          if (document.activeElement && document.activeElement.blur) {
            document.activeElement.blur();
          }
          if (!isCoordInCurrentSelection(globalRow, gridCol)) {
            extraRanges = [];
            selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
            updateSelectionVisuals();
          }
          if (window.ServeCellEditor?.isActive()) window.ServeCellEditor.finish();
          openCellContextMenu(touchStartX, touchStartY, td);
        }, LONG_PRESS_MS);

        // On mobile table view: if user touches inside an already-selected cell/range,
        // lock container scroll and extend the selection range in any direction (up/down/left/right)
        if (isMobileTableMode() && isCoordInCurrentSelection(globalRow, gridCol)) {
          isTouchExtendingRange = true;
          const viewport = document.getElementById('roster-scroll');
          if (viewport) viewport.style.touchAction = 'none';
          const winSel = window.getSelection();
          if (winSel) winSel.removeAllRanges();
        } else {
          isTouchExtendingRange = false;
        }
      }, { passive: true });

      td.addEventListener('touchmove', (e) => {
        if (gridTouchNative || nativeCellGesture(td)) return;
        if (!e.touches || e.touches.length !== 1) return;
        const touch = e.touches[0];
        if (Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY) > TAP_SLOP_PX) {
          touchMovedSignificantly = true;
          clearLongPressTimer();
        }
        if (isTouchExtendingRange && !longPressTriggered) {
          if (e.cancelable) e.preventDefault();
          updateSelectionByClientPoint(touch.clientX, touch.clientY);
        }
      }, { passive: false });

      td.addEventListener('touchend', (e) => {
        clearLongPressTimer();
        const wasNative = gridTouchCell === td && gridTouchNative;
        clearGridTouchCell();
        if (wasNative || nativeCellGesture(td)) { closeCellContextMenu(); return; }
        const viewport = document.getElementById('roster-scroll');
        if (viewport) viewport.style.touchAction = '';

        if (longPressTriggered || (consumedTouchCell === td && Date.now() <= consumedTouchUntil)) {
          consumeGridLongPress(td);
          longPressTriggered = false;
          isTouchExtendingRange = false;
          isTouchInteraction = false;
          if (e.cancelable) e.preventDefault();
          return;
        }
        // If the timer was delayed, a long release must still never edit.
        if (!touchMovedSignificantly && Date.now() - gridTouchStartedAt >= LONG_PRESS_MS) {
          consumeGridLongPress(td);
          longPressTriggered = false;
          isTouchExtendingRange = false;
          isTouchInteraction = false;
          if (e.cancelable) e.preventDefault();
          extraRanges = [];
          selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
          updateSelectionVisuals();
          if (window.ServeCellEditor?.isActive()) window.ServeCellEditor.finish();
          openCellContextMenu(touchStartX, touchStartY, td);
          return;
        }

        if (isTouchExtendingRange) {
          isTouchExtendingRange = false;
          // 點一下已選取的格子：直接編輯（範圍選取時縮回這一格）
          if (!touchMovedSignificantly) {
            if (e.cancelable) e.preventDefault();
            closeCellContextMenu();
            extraRanges = [];
            selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
            updateSelectionVisuals();
            if (isEditableName) startTouchEdit(td);
            else { window.ServeCellEditor?.finish(); requestServeCellEdit(td); }
          } else if (window.ServeCellEditor?.isActive()) window.ServeCellEditor.finish();
          return;
        }

        if (touchMovedSignificantly) return;
        closeCellContextMenu();
        // First tap on a cell selects it (disabling scroll on that selected cell so next drag extends range)
        // 點一下只選格（不讓瀏覽器自己聚焦跳鍵盤）；離開原本正在編輯的格子
        if (e.cancelable) e.preventDefault();
        if (document.activeElement && document.activeElement.isContentEditable && document.activeElement.blur) document.activeElement.blur();
        extraRanges = [];
        selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
        updateSelectionVisuals();
        if (isEditableName) startTouchEdit(td); // 點一下就編輯、跳鍵盤
        else { window.ServeCellEditor?.finish(); requestServeCellEdit(td); }
      }, { passive: false });

      // Suppress native browser contextmenu on mobile long-press / desktop right-click and show custom menu
      td.addEventListener('contextmenu', (e) => {
        const right = rightGesture && Date.now() - rightGesture.time <= 1500 ? rightGesture : null;
        rightGesture = null;
        const fromTouch = !right && (gridTouchCell === td ||
          (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) ||
          (consumedTouchCell === td && Date.now() <= consumedTouchUntil));
        // Decide from the state before the right click, never from focus
        // acquired by that same click. Keep existing touch semantics intact.
        const native = right ? right.native : (nativeCellGesture(td) ||
          (fromTouch && gridTouchCell === td ? gridTouchNative : isEditingCell(td)));
        if (native && (right || !(consumedTouchCell === td && Date.now() <= consumedTouchUntil))) {
          clearLongPressTimer(); longPressTriggered = false; isTouchExtendingRange = false;
          closeCellContextMenu(); e.stopPropagation(); return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (fromTouch) {
          consumeGridLongPress(td);
          isTouchExtendingRange = false;
          isTouchInteraction = false;
        }
        clearLongPressTimer();
        const winSel = window.getSelection();
        if (winSel) winSel.removeAllRanges();
        if (document.activeElement && document.activeElement.blur) {
          document.activeElement.blur();
        }
        // If right-clicked outside existing selection (single or multi-range), select this cell;
        // otherwise keep the existing single or multi-range selection intact!
        if (!isCoordInCurrentSelection(globalRow, gridCol)) {
          extraRanges = [];
          selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
          updateSelectionVisuals();
        }
        openCellContextMenu(e.clientX, e.clientY, td);
      });

      td.addEventListener('mousedown', (e) => {
        if (e.button === 2) return; // already handled in capture phase
        if (nativeCellGesture(td) || isEditingCell(td)) return;
        if (e.button !== 0) return;
        // 已在編輯這一格：交給瀏覽器，點哪裡游標就停哪裡
        if (isEditableName && !e.shiftKey && !e.ctrlKey && !e.metaKey && document.activeElement && td.contains(document.activeElement) && document.activeElement.isContentEditable) {
          return;
        }
        closeCellContextMenu();
        // On touch devices (synthetic mousedown after touchstart) or double-click on desktop, allow native focus & keyboard
        if (isTouchInteraction && isCoordInCurrentSelection(globalRow, gridCol)) { isTouchInteraction = false; return; } // 手機點選取範圍內：保留範圍給選單用
        if ((isTouchInteraction || e.detail >= 2) && isEditableName) {
          isTouchInteraction = false;
          extraRanges = [];
          selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
          updateSelectionVisuals();
          return;
        }
        isTouchInteraction = false;

        // Prevent native browser blue text highlight on desktop drag grid selection
        e.preventDefault();
        const winSel = window.getSelection();
        if (winSel) winSel.removeAllRanges();
        if (document.activeElement && document.activeElement.blur) {
          document.activeElement.blur();
        }

        lastDragClientX = e.clientX;
        lastDragClientY = e.clientY;

        if (e.shiftKey && selectionRange) {
          selectionRange.endR = globalRow;
          selectionRange.endC = gridCol;
          updateSelectionVisuals();
          return;
        }

        if ((e.ctrlKey || e.metaKey) && selectionRange) {
          // Ctrl/Cmd + Click: keep previous ranges and start an additional selection range
          extraRanges.push({ ...selectionRange });
          selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
          isDraggingSelection = true;
          startDesktopDragAutoScroll();
          updateSelectionVisuals();
          return;
        }

        // Start a fresh rectangular selection
        extraRanges = [];
        selectionRange = { startR: globalRow, startC: gridCol, endR: globalRow, endC: gridCol };
        isDraggingSelection = true;
        startDesktopDragAutoScroll();
        updateSelectionVisuals();
      });

      td.addEventListener('dblclick', (e) => {
        if (nativeCellGesture(td) || e.shiftKey || e.ctrlKey || e.metaKey) return;
        if (isEditableName) {
          // A double-click is the existing desktop entry gesture; prevent
          // native word-selection only when it has just opened this editor.
          if (!isEditingCell(td)) startTouchEdit(td);
          const target = document.activeElement;
          if (td.contains(target) && target === lastEntryClick && target.matches(serveEditorSelector) && e.detail === 2) {
            e.preventDefault();
            selectServeEditor(target);
          }
          return;
        }
        requestServeCellEdit(td);
      });

      td.addEventListener('mouseenter', (e) => {
        if (!isDraggingSelection) return;
        lastDragClientX = e.clientX;
        lastDragClientY = e.clientY;
        selectionRange.endR = globalRow;
        selectionRange.endC = gridCol;
        updateSelectionVisuals();
      });
    }

    document.addEventListener('mouseup', () => {
      if (isDraggingSelection) {
        isDraggingSelection = false;
        stopDesktopDragAutoScroll();
      }
    });

    document.addEventListener('touchcancel', () => {
      if (longPressTriggered && gridTouchCell) consumeGridLongPress(gridTouchCell);
      clearGridTouchCell();
      clearLongPressTimer();
      isTouchExtendingRange = false;
      longPressTriggered = false;
      const viewport = document.getElementById('roster-scroll');
      if (viewport) viewport.style.touchAction = '';
    });

    function normalizeOneRange(r) {
      return {
        minR: Math.min(r.startR, r.endR),
        maxR: Math.max(r.startR, r.endR),
        minC: Math.min(r.startC, r.endC),
        maxC: Math.max(r.startC, r.endC)
      };
    }

    function getNormalizedRange() {
      return selectionRange ? normalizeOneRange(selectionRange) : null;
    }

    function getAllNormalizedRanges() {
      return selectionRange ? [...extraRanges.map(normalizeOneRange), normalizeOneRange(selectionRange)] : [];
    }

    function updateSelectionVisuals() {
      const allRanges = getAllNormalizedRanges();
      const activeNorm = getNormalizedRange();
      const isSingleActiveCell = !!activeNorm && activeNorm.minR === activeNorm.maxR && activeNorm.minC === activeNorm.maxC;

      document.querySelectorAll('#roster-tbody td').forEach(td => {
        td.classList.remove(
          'gs-in-range',
          'gs-selected-cell',
          'gs-range-corner'
        );

        let rStart, rEnd, cStart, cEnd;
        if (td.dataset.globalRow !== undefined && td.dataset.gridCol !== undefined) {
          rStart = rEnd = Number(td.dataset.globalRow);
          cStart = cEnd = Number(td.dataset.gridCol);
        } else if (td.dataset.globalRowStart !== undefined && td.dataset.gridCol !== undefined) {
          rStart = Number(td.dataset.globalRowStart);
          rEnd = Number(td.dataset.globalRowEnd);
          cStart = cEnd = Number(td.dataset.gridCol);
        } else if (td.dataset.globalRow !== undefined && td.dataset.gridColStart !== undefined) {
          rStart = rEnd = Number(td.dataset.globalRow);
          cStart = Number(td.dataset.gridColStart);
          cEnd = Number(td.dataset.gridColEnd);
        } else {
          return;
        }

        const inAnyRange = allRanges.some(rng => !(rEnd < rng.minR || rStart > rng.maxR || cEnd < rng.minC || cStart > rng.maxC));
        if (!inAnyRange) return;

        const isExactActiveSingle = isSingleActiveCell &&
          rStart === activeNorm.minR && rEnd === activeNorm.maxR &&
          cStart === activeNorm.minC && cEnd === activeNorm.maxC;

        if (isExactActiveSingle) {
          td.classList.add('gs-selected-cell', 'gs-range-corner');
        } else {
          td.classList.add('gs-in-range');
        }
      });
    }

    function scrollCellIntoViewIfNeeded(globalRow, gridCol) {
      const td = document.querySelector(`#roster-tbody td[data-global-row="${globalRow}"][data-grid-col="${gridCol}"]`) ||
        document.querySelector(`#roster-tbody td[data-global-row="${globalRow}"]`);
      if (td && td.scrollIntoView) {
        td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }

    function getTotalGridRows() {
      const visibleWeeks = rosterSchedule().filter(item => !item.announcement);
      return visibleWeeks.length * 6;
    }

    function navigateGridByArrow(key, extendShift = false, editableOnly = false) {
      const totalRows = getTotalGridRows();
      if (!selectionRange || totalRows <= 0) return;
      const maxCol = GRID_COLS.length - 1;

      let r = extendShift ? selectionRange.endR : selectionRange.startR;
      let c = extendShift ? selectionRange.endC : selectionRange.startC;

      const stepR = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      const stepC = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;

      let nextR = Math.max(0, Math.min(totalRows - 1, r + stepR));
      let nextC = Math.max(0, Math.min(maxCol, c + stepC));

      // Skip merged song rows (rows 3..5 in cols 0..3) cleanly when navigating vertically or horizontally
      if (stepR !== 0 && nextC <= 3 && (nextR % 6) >= 3) {
        const weekBase = Math.floor(nextR / 6) * 6;
        if (stepR > 0) {
          nextR = Math.min(totalRows - 1, weekBase + 6);
        } else {
          nextR = Math.max(0, weekBase + 2);
        }
      }
      if (stepC !== 0 && nextC <= 3 && (nextR % 6) >= 3) {
        nextC = stepC < 0 ? 16 : 4;
      }

      if (editableOnly) {
        let guard = 0;
        while (guard++ < 40 && !resolveGridCoordinate(nextR, nextC)) {
          if (stepC !== 0) {
            nextC += stepC;
            if (nextC > maxCol) { nextC = 0; nextR = Math.min(totalRows - 1, nextR + 1); }
            if (nextC < 0) { nextC = maxCol; nextR = Math.max(0, nextR - 1); }
          } else {
            nextR = Math.max(0, Math.min(totalRows - 1, nextR + stepR));
            break;
          }
        }
      }

      if (extendShift) {
        selectionRange.endR = nextR;
        selectionRange.endC = nextC;
      } else {
        extraRanges = [];
        selectionRange = { startR: nextR, startC: nextC, endR: nextR, endC: nextC };
      }
      updateSelectionVisuals();
      scrollCellIntoViewIfNeeded(nextR, nextC);
    }

    // Resolve a (globalRow, gridCol) coordinate to an editable cell or null if fixed/skipped
    function resolveGridCoordinate(globalRow, gridCol) {
      const colSpec = GRID_COLS[gridCol];
      if (!colSpec || colSpec.type !== 'editable') return null;

      const visibleItems = rosterSchedule().filter(item => !item.announcement);
      const displayIdx = Math.floor(globalRow / 6);
      const rowInWeek = globalRow % 6;
      if (displayIdx < 0 || displayIdx >= visibleItems.length) return null;
      if (rowInWeek >= colSpec.maxRow) return null; // Skip song rows under worship/musician/slides/sound

      return {
        weekIdx: visibleItems[displayIdx].realIdx,
        colKey: colSpec.key,
        rowIdx: rowInWeek
      };
    }

    function buildSelectedRangeTsv() {
      const allRanges = getAllNormalizedRanges();
      const weeks = quarter().weeks;
      const visibleItems = rosterSchedule().filter(item => !item.announcement);
      const songKeys = { 3: 'fast', 4: 'slow1', 5: 'slow2' };

      function rowReader(r) {
        const displayItem = visibleItems[Math.floor(r / 6)];
        const songKey = songKeys[r % 6];
        let includedSong = false;
        return (c) => {
          // The four-column merged song cell has one value, not four assignment slots.
          if (songKey && c >= 0 && c <= 3) {
            if (includedSong) return '';
            includedSong = true;
            const song = displayItem && weeks[displayItem.realIdx]?.songs?.[songKey];
            return String(song || '').trim().replace(/[\t\r\n]+/g, ' ');
          }
          const target = resolveGridCoordinate(r, c);
          return target ? (weeks[target.weekIdx]?.[target.colKey]?.[target.rowIdx] || '') : '';
        };
      }

      // Single rectangular range (standard behavior)
      if (allRanges.length === 1) {
        const { minR, maxR, minC, maxC } = allRanges[0];
        const tsvRows = [];
        for (let r = minR; r <= maxR; r++) {
          const read = rowReader(r);
          const rowVals = [];
          for (let c = minC; c <= maxC; c++) rowVals.push(read(c));
          tsvRows.push(rowVals.join('\t'));
        }
        return {
          tsvText: tsvRows.join('\n'),
          rowCount: maxR - minR + 1,
          colCount: maxC - minC + 1
        };
      }

      // Google Sheets multi-range copy behavior:
      // Extract only active rows & columns containing selected cells (compacts gaps cleanly)
      const activeRowsSet = new Set();
      const activeColsSet = new Set();
      const pickedCoords = new Set();

      for (const rng of allRanges) {
        for (let r = rng.minR; r <= rng.maxR; r++) {
          activeRowsSet.add(r);
          for (let c = rng.minC; c <= rng.maxC; c++) {
            activeColsSet.add(c);
            pickedCoords.add(`${r}:${c}`);
          }
        }
      }

      const sortedRows = [...activeRowsSet].sort((a, b) => a - b);
      const sortedCols = [...activeColsSet].sort((a, b) => a - b);
      const tsvRows = [];

      for (const r of sortedRows) {
        const read = rowReader(r);
        const rowVals = [];
        for (const c of sortedCols) {
          if (!pickedCoords.has(`${r}:${c}`)) {
            rowVals.push('');
            continue;
          }
          rowVals.push(read(c));
        }
        tsvRows.push(rowVals.join('\t'));
      }

      return {
        tsvText: tsvRows.join('\n'),
        rowCount: sortedRows.length,
        colCount: sortedCols.length,
        selectedCount: pickedCoords.size
      };
    }

    // Start the modern write inside the actual click/keydown. Do not wait for
    // its permission result before attempting the native fallback.
    function writeSelectionToClipboard(text) {
      try {
        if (navigator.clipboard?.writeText) {
          return Promise.resolve(navigator.clipboard.writeText(text)).then(() => true, () => false);
        }
      } catch (_) {}
      return Promise.resolve(false);
    }

    function openManualSelectionCopy(text = buildSelectedRangeTsv().tsvText) {
      if (!text.trim()) {
        showToast('選取範圍沒有可複製的文字');
        return;
      }
      const dialog = document.getElementById('serve-copy-dialog');
      const field = document.getElementById('serve-copy-text');
      if (!dialog || !field) return;
      if (document.querySelector('dialog[open]') && !dialog.open) return;
      field.value = text;
      if (!dialog.open) dialog.showModal();
      field.focus();
      field.select();
    }

    let keyboardCopyAttempt = null;
    async function performSelectionCopy({ keyboard = false, selection = buildSelectedRangeTsv() } = {}) {
      const { tsvText, rowCount, colCount, selectedCount } = selection;
      if (!tsvText.trim()) {
        showToast('選取範圍沒有可複製的文字');
        return;
      }
      internalClipboardTsv = tsvText;
      const attempt = keyboard ? { nativeEvent: false } : null;
      if (attempt) keyboardCopyAttempt = attempt;
      const apiWrite = writeSelectionToClipboard(tsvText);
      // The keyboard keeps its own trusted copy event as a third path. The
      // synchronous fallback also covers browsers where that event never fires.
      const nativeCopied = copyTextFallback(tsvText);
      const apiCopied = await apiWrite;
      // Let the browser dispatch the native default copy after keydown.
      if (attempt && !apiCopied && !nativeCopied) await new Promise(resolve => setTimeout(resolve, 0));
      if (attempt && keyboardCopyAttempt === attempt) keyboardCopyAttempt = null;
      const size = selectedCount ? `${selectedCount} 格` : `${rowCount} 列 × ${colCount} 欄`;
      if (apiCopied) {
        showToast(`已送出系統剪貼簿寫入（${size}）；若貼不上，右鍵選「手動複製」`);
      } else if (nativeCopied || attempt?.nativeEvent) {
        // execCommand/copy event only signal that a browser accepted the
        // request; they cannot certify that another Windows app can paste it.
        showToast('已送出原生複製指令；若貼不上，右鍵選「手動複製」');
      } else {
        showToast('無法自動寫入剪貼簿，請手動複製');
        openManualSelectionCopy(tsvText);
      }
    }

    async function performSelectionPaste() {
      if (!selectionRange) return;
      const originalRange = selectionRange;
      if (!canEditRoster()) {
        showToast('目前為唯讀檢視模式');
        return;
      }
      let clipText = '';
      if (navigator.clipboard && navigator.clipboard.readText) {
        try {
          clipText = await navigator.clipboard.readText();
        } catch (_) {}
      }
      if (!clipText && internalClipboardTsv) {
        clipText = internalClipboardTsv;
      }
      if (!clipText) {
        showToast('剪貼簿目前沒有可貼上的文字');
        return;
      }
      if (selectionRange === originalRange) applyRectangularPaste(clipText);
    }

    function performSelectionClear() {
      if (!selectionRange) return false;
      if (!canEditRoster()) {
        showToast('目前為唯讀檢視模式');
        return false;
      }
      const allRanges = getAllNormalizedRanges();
      const weeks = quarter().weeks;
      const visited = new Set();
      let cleared = 0;

      for (const rng of allRanges) {
        for (let r = rng.minR; r <= rng.maxR; r++) {
          for (let c = rng.minC; c <= rng.maxC; c++) {
            const key = `${r}:${c}`;
            if (visited.has(key)) continue;
            visited.add(key);
            const target = resolveGridCoordinate(r, c);
            if (!target || !canEditCol(target.colKey)) continue;
            weeks[target.weekIdx][target.colKey][target.rowIdx] = '';
            cleared++;
          }
        }
      }
      if (cleared > 0) {
        saveRosterDraft();
        renderDesktopTable();
        renderMobileCards();
        showToast(`已清除選取範圍內 ${cleared} 格姓名`);
        return true;
      }
      return false;
    }

    const cellContextMenu = document.getElementById('cell-context-menu');

    function openCellContextMenu(x, y, td) {
      if (!cellContextMenu || (td && nativeCellGesture(td))) return;
      menuTextCell = td || null;
      const textBtn = document.getElementById('cell-ctx-text');
      if (textBtn) textBtn.disabled = !td || !(td.querySelector('input')?.value || td.innerText || '').trim() || !!td.querySelector('select');
      closeFolderTabContextMenu();
      closeVersionDropdown();
      closeActivityActionMenu();

      const editable = canEditRoster();
      const pasteBtn = document.getElementById('cell-ctx-paste');
      const clearBtn = document.getElementById('cell-ctx-clear');
      if (pasteBtn) pasteBtn.disabled = !editable;
      if (clearBtn) clearBtn.disabled = !editable;
      const undoBtn = document.getElementById('cell-ctx-undo'), redoBtn = document.getElementById('cell-ctx-redo');
      if (undoBtn) undoBtn.disabled = !editable || !window.ServeUndo?.canUndo();
      if (redoBtn) redoBtn.disabled = !editable || !window.ServeUndo?.canRedo();

      cellContextMenu.hidden = false;
      const rect = cellContextMenu.getBoundingClientRect();
      const left = Math.min(x, window.innerWidth - rect.width - 10);
      const top = Math.min(y, window.innerHeight - rect.height - 10);
      cellContextMenu.style.left = `${Math.max(8, left)}px`;
      cellContextMenu.style.top = `${Math.max(8, top)}px`;
    }

    function closeCellContextMenu() {
      if (cellContextMenu) cellContextMenu.hidden = true;
    }

    document.getElementById('cell-ctx-copy').addEventListener('click', () => {
      closeCellContextMenu();
      performSelectionCopy();
    });

    document.getElementById('cell-ctx-manual-copy').addEventListener('click', () => {
      closeCellContextMenu();
      openManualSelectionCopy();
    });
    const serveCopyDialog = document.getElementById('serve-copy-dialog');
    document.getElementById('serve-copy-select').addEventListener('click', () => {
      const field = document.getElementById('serve-copy-text');
      field.focus();
      field.select();
    });
    serveCopyDialog.addEventListener('close', () => {
      document.getElementById('serve-copy-text').value = '';
    });

    document.getElementById('cell-ctx-text').addEventListener('click', () => {
      const td = menuTextCell;
      closeCellContextMenu();
      selectCellText(td);
    });

    document.getElementById('cell-ctx-paste').addEventListener('click', () => {
      closeCellContextMenu();
      performSelectionPaste();
    });

    ['undo','redo'].forEach(name => {
      document.getElementById('cell-ctx-'+name).addEventListener('click', () => {
        closeCellContextMenu();
        if (!canEditRoster()) return;
        window.ServeCellEditor?.finish();
        if (canEditRoster()) window.ServeUndo?.[name]();
      });
    });
    document.getElementById('cell-ctx-clear').addEventListener('click', () => {
      closeCellContextMenu();
      performSelectionClear();
    });

    document.addEventListener('click', (e) => {
      if (cellContextMenu && !cellContextMenu.hidden && !cellContextMenu.contains(e.target)) {
        closeCellContextMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeCellContextMenu(); endNativeTextMode(true); if (!isNativeTextControl(document.activeElement)) clearGridSelection(); }
    });

    function copyTextFallback(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      ta.readOnly = true;
      const previous = document.activeElement;
      document.body.appendChild(ta);
      ta.focus({preventScroll:true});
      ta.select();
      let copied = false;
      try { copied = document.execCommand('copy') === true; } catch (_) {}
      ta.remove();
      if (previous && previous !== document.body && previous.isConnected && !isNativeTextControl(previous)) previous.focus({preventScroll:true});
      return copied;
    }

    // Standard Ctrl+C / Cmd+C for rectangular or Ctrl multi-cell selection
    document.addEventListener('copy', (e) => {
      const desktopSection = document.getElementById('desktop-table-section');
      if (!selectionRange || !desktopSection || desktopSection.offsetParent === null) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;

      if (nativeTextMode() || hasNativeSelection() || isNativeTextControl(document.activeElement) || document.querySelector('dialog[open]')) return;

      const { tsvText } = buildSelectedRangeTsv();
      if (!tsvText.trim()) {
        e.preventDefault();
        showToast('選取範圍沒有可複製的文字');
        return;
      }
      internalClipboardTsv = tsvText;
      if (e.clipboardData) {
        try {
          e.clipboardData.setData('text/plain', tsvText);
          e.preventDefault();
          if (keyboardCopyAttempt) keyboardCopyAttempt.nativeEvent = true;
        } catch (_) {}
      }
      // The copy event alone is not evidence of an OS clipboard write.
      // Native menu/shortcut copy still works; never recurse via execCommand.
    });

    // Google Sheets keyboard shortcuts: Arrow navigation, Shift+Arrow range, Ctrl+A, Ctrl+C, F2 / direct typing, Delete
    document.addEventListener('keydown', (e) => {
      const desktopSection = document.getElementById('desktop-table-section');
      if (!selectionRange || !desktopSection || desktopSection.offsetParent === null) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (document.activeElement && document.activeElement.isContentEditable) return;

      if (nativeTextMode() || hasNativeSelection() || document.querySelector('dialog[open]')) return;

      // Arrow keys: move active cell or extend range with Shift
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        navigateGridByArrow(e.key, e.shiftKey, false);
        return;
      }

      // Ctrl+A / Cmd+A: select entire table grid
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        const totalRows = getTotalGridRows();
        if (totalRows > 0) {
          e.preventDefault();
          extraRanges = [];
          selectionRange = { startR: 0, startC: 0, endR: totalRows - 1, endC: GRID_COLS.length - 1 };
          updateSelectionVisuals();
        }
        return;
      }

      // Use all available clipboard paths without cancelling the native key.
      // Read-only viewers may copy; only paste/clear/edit require permissions.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const selection = buildSelectedRangeTsv();
        if (!selection.tsvText.trim()) e.preventDefault();
        if (!e.repeat) performSelectionCopy({ keyboard: true, selection });
        return;
      }

      // Enter: move down one cell
      if (e.key === 'Enter' && !e.shiftKey) {
        const { minR, minC } = getNormalizedRange();
        const moved = moveToNextEditableCellInColumn(minR, minC);
        if (moved) e.preventDefault();
        return;
      }

      // F2: enter inline edit mode on selected cell
      if (e.key === 'F2' && canEditRoster()) {
        const td = document.querySelector(
          `#roster-tbody td[data-global-row="${selectionRange.startR}"][data-grid-col="${selectionRange.startC}"][data-editable-cell="true"]`
        );
        if (td) {
          e.preventDefault();
          focusEditableCell(td);
        }
        return;
      }

      // Delete / Backspace: clear all selected cells (including Ctrl multi-selected ranges)
      if (canEditRoster() && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (performSelectionClear()) {
          e.preventDefault();
        }
        return;
      }

      // Direct typing into selected cell (like Google Sheets) when pressing a printable character
      if (canEditRoster() && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        const td = document.querySelector(
          `#roster-tbody td[data-global-row="${selectionRange.startR}"][data-grid-col="${selectionRange.startC}"][data-editable-cell="true"]`
        );
        const editor = td && td.querySelector('.roster-name-editor');
        if (editor) {
          editor.textContent = '';
          editor.focus();
        }
      }
    });

    // Multi-row & multi-column rectangular paste (supports filling Ctrl multi-selected cells if 1 value copied)
    function applyRectangularPaste(rawText) {
      if (!selectionRange || !canEditRoster()) return;
      const cleanText = rawText.replace(/\r\n/g, '\n').replace(/\n$/, '');
      if (!cleanText) return;

      const matrix = cleanText.split('\n').map(row => row.split('\t'));
      const weeks = quarter().weeks;
      const flashedCoords = [];
      let pastedCount = 0;

      // If user Ctrl-selected multiple cells and copied a single cell value, fill all selected cells
      if (extraRanges.length > 0 && matrix.length === 1 && matrix[0].length === 1) {
        const fillVal = (matrix[0][0] || '').trim();
        const visited = new Set();
        for (const rng of getAllNormalizedRanges()) {
          for (let r = rng.minR; r <= rng.maxR; r++) {
            for (let c = rng.minC; c <= rng.maxC; c++) {
              const key = `${r}:${c}`;
              if (visited.has(key)) continue;
              visited.add(key);
              const target = resolveGridCoordinate(r, c);
              if (!target || !canEditCol(target.colKey)) continue;
              weeks[target.weekIdx][target.colKey][target.rowIdx] = fillVal;
              flashedCoords.push(target);
              pastedCount++;
            }
          }
        }
      } else {
        const { minR, minC } = getNormalizedRange();
        for (let rOff = 0; rOff < matrix.length; rOff++) {
          for (let cOff = 0; cOff < matrix[rOff].length; cOff++) {
            const targetR = minR + rOff;
            const targetC = minC + cOff;
            const target = resolveGridCoordinate(targetR, targetC);
            if (!target || !canEditCol(target.colKey)) continue; // skip fixed labels, song rows, others' columns

            const val = (matrix[rOff][cOff] || '').trim();
            weeks[target.weekIdx][target.colKey][target.rowIdx] = val;
            flashedCoords.push(target);
            pastedCount++;
          }
        }
        if (pastedCount > 0) {
          extraRanges = [];
          selectionRange = {
            startR: minR,
            startC: minC,
            endR: minR + matrix.length - 1,
            endC: minC + Math.max(...matrix.map(r => r.length)) - 1
          };
        }
      }

      if (pastedCount > 0) {
        saveRosterDraft();
        renderDesktopTable();
        renderMobileCards();

        flashedCoords.forEach(t => {
          const cell = document.querySelector(
            `td[data-week-idx="${t.weekIdx}"][data-col-key="${t.colKey}"][data-row-idx="${t.rowIdx}"]`
          );
          if (cell) cell.classList.add('paste-flash');
        });
        showToast(`已貼上 ${pastedCount} 格資料（自動跳過固定欄位）`);
      }
    }

    document.addEventListener('paste', (e) => {
      const desktopSection = document.getElementById('desktop-table-section');
      if (!selectionRange || !desktopSection || desktopSection.offsetParent === null) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (document.activeElement && document.activeElement.isContentEditable) return;

      if (nativeTextMode() || hasNativeSelection() || document.querySelector('dialog[open]')) return;
      const text = (e.clipboardData || window.clipboardData).getData('text');
      if (text) {
        e.preventDefault();
        applyRectangularPaste(text);
      }
    });

