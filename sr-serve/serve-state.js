/* SR Serve：畫面狀態、欄位與常數（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    let quarterStore = JSON.parse(JSON.stringify(INITIAL_QUARTER_STORE));
    let currentQuarterKey = '2026-Q4';
    let selectedMonthFilter = 'ALL';
    let versionStatus = '確認版';
    // Rectangular & Ctrl multi-range selection state across the 17-column grid
    let selectionRange = { startR: 0, startC: 12, endR: 0, endC: 12 };
    let extraRanges = []; // Additional non-contiguous ranges added via Ctrl/Cmd + Click/Drag
    let isDraggingSelection = false;
    let lastDragClientX = 0;
    let lastDragClientY = 0;
    let autoScrollRafId = null;
    let isTouchExtendingRange = false;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMovedSignificantly = false;
    let longPressTimer = null;
    let longPressTriggered = false;
    let internalClipboardTsv = '';

    // Exact 17-column mapping matching the 17 body columns (after 當週活動 rowspan="6")
    const GRID_COLS = [
      { idx: 0, type: 'editable', key: 'worship', maxRow: 3 },
      { idx: 1, type: 'editable', key: 'musician', maxRow: 3 },
      { idx: 2, type: 'editable', key: 'slides', maxRow: 3 },
      { idx: 3, type: 'editable', key: 'sound', maxRow: 3 },
      { idx: 4, type: 'editable', key: 'photo', maxRow: 6 },
      { idx: 5, type: 'fixed', label: '招待位置' },
      { idx: 6, type: 'editable', key: 'usher', maxRow: 6 },
      { idx: 7, type: 'editable', key: 'meal', maxRow: 6 },
      { idx: 8, type: 'fixed', label: '接送車輛' },
      { idx: 9, type: 'editable', key: 'shuttle', maxRow: 6 },
      { idx: 10, type: 'editable', key: 'rollcall', maxRow: 6 },
      { idx: 11, type: 'fixed', label: '交誼廳接待標籤' },
      { idx: 12, type: 'editable', key: 'loungeReception', maxRow: 6 },
      { idx: 13, type: 'fixed', label: '量血壓標籤' },
      { idx: 14, type: 'editable', key: 'loungeBP', maxRow: 6 },
      { idx: 15, type: 'editable', key: 'exercise', maxRow: 6 },
      { idx: 16, type: 'editable', key: 'duty', maxRow: 6 }
    ];

    const SPEAKER_STYLES = {
      church: { label: '教會講員', cls: 'bg-[#FDE68A] border-[#F4BD3E] text-[#1E3323]' },
      external: { label: '其他講員', cls: 'bg-[#BAE6FD] border-[#8BC3CB] text-[#1E3323]' },
      outing: { label: '加樂出遊', cls: 'bg-[#BBF7D0] border-[#7EB55C] text-[#1E3323]' }
    };

    const SEARCH_ROLES = {
      speaker:'講員', worship:'敬拜', musician:'樂手', slides:'投影片', sound:'音控', photo:'攝影',
      usher:'招待', meal:'愛宴', shuttle:'接送', rollcall:'點名', loungeReception:'交誼廳接待',
      loungeBP:'量血壓', exercise:'體操', duty:'值班'
    };
    const CALENDAR_LABELS = { pause:'休會', outing:'出遊', special:'特別活動' };
    const CALENDAR_KEY = 'clc-sr-roster-calendar-v1';
    let localRosterSettings = {};
    try { localRosterSettings = JSON.parse(localStorage.getItem(CALENDAR_KEY)) || {}; } catch (_) {}
    const quarter = () => ensureQuarterExists(currentQuarterKey);
    const DRAFT_QUARTER = '2027-Q1';
    const DRAFT_STORAGE_KEY = 'clc-sr-roster-2027-q1-draft-v1';
    const FIREBASE_COLLECTION = 'clc_sr_roster_quarters';
