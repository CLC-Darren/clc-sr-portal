/* SR Serve：季別與週資料的產生（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 1. MULTI-QUARTER ROSTER STORE (2026 Q1-Q4 + 2027 Q1-Q4 WITH MONTHLY PRESETS)
    // =========================================================================
    const EVENT_COLORS = {
      red: { label: '紅字強調', cls: 'text-[#C53030] font-bold', dot: 'bg-[#C53030]', badgeBg: 'bg-[#FDECEC] text-[#B83232]' },
      green: { label: '森綠常態', cls: 'text-[#2C5E34] font-semibold', dot: 'bg-[#3D7A47]', badgeBg: 'bg-[#EEF6EE] text-[#2C5E34]' },
      amber: { label: '暖金提醒', cls: 'text-[#9A6700] font-bold', dot: 'bg-[#D97706]', badgeBg: 'bg-[#FEF5DC] text-[#9A6700]' },
      blue: { label: '湖藍資訊', cls: 'text-[#1E5B70] font-bold', dot: 'bg-[#0284C7]', badgeBg: 'bg-[#E6F4F6] text-[#1E5B70]' },
      purple: { label: '紫羅蘭註記', cls: 'text-[#6B21A8] font-bold', dot: 'bg-[#7E22CE]', badgeBg: 'bg-[#F3E8FF] text-[#6B21A8]' }
    };
    const EVENT_COLOR_KEYS = ['red', 'green', 'amber', 'blue', 'purple'];

    const QUARTER_DEFS = [
      { q: 'Q1', label: '1-3月', title: '1-3月加樂團契服事表', months: [1, 2, 3] },
      { q: 'Q2', label: '4-6月', title: '4-6月加樂團契服事表', months: [4, 5, 6] },
      { q: 'Q3', label: '7-9月', title: '7-9月加樂團契服事表', months: [7, 8, 9] },
      { q: 'Q4', label: '10-12月', title: '10-12月加樂團契服事表', months: [10, 11, 12] }
    ];

    // Build default bottom-aligned special events per week-of-month (1st, 2nd, 3rd week)
    function getDefaultMonthEvents(weekOfMonth) {
      if (weekOfMonth === 1) {
        return [
          { text: '講座、慶生', color: 'red' },
          { text: '社福諮詢站：佳穎、靖珍', color: 'green' }
        ];
      }
      if (weekOfMonth === 2) {
        return [{ text: '樂齡活動', color: 'red' }];
      }
      if (weekOfMonth === 3) {
        return [{ text: '手作 DIY', color: 'red' }];
      }
      return [];
    }

    function createBlankWeek(id, month, dateStr, weekOfMonth = 4) {
      return {
        id,
        month,
        date: dateStr,
        speakerType: 'church',
        speaker: '',
        topic: '',
        events: getDefaultMonthEvents(weekOfMonth),
        songs: { fast: '', slow1: '', slow2: '' },
        worship: ['', '', ''],
        musician: ['', '', ''],
        slides: ['', '', ''],
        sound: ['', '', ''],
        photo: ['', '', '', '', '', ''],
        usher: ['', '', '', '', '', ''],
        usherTags: ['一樓', '中間', 'B1大廳', '會堂入口', '電梯機動', ''],
        meal: ['', '', '', '', '', ''],
        shuttle: ['', '', '', '', '', ''],
        shuttleCars: ['教會車 AWF-7019', '自用車-1', '自用車-2', '', '', ''],
        rollcall: ['', '', '', '', '', ''],
        loungeReception: ['', '', '', '', '', ''],
        loungeBP: ['', '', '', '', '', ''],
        exercise: ['', '', '', '', '', ''],
        duty: ['', '', '', '', '', ''],
        changedCells: {}
      };
    }

    function buildGeneratedQuarter(year, qDef) {
      const weeks = [];
      let wIdx = 1;
      for (const month of qDef.months) {
        let weekOfMonth = 1;
        const daysInMonth = new Date(Date.UTC(Number(year), month, 0)).getUTCDate();
        for (let day = 1; day <= daysInMonth; day++) {
          const dow = new Date(Date.UTC(Number(year), month - 1, day)).getUTCDay();
          if (dow === 4) {
            weeks.push(createBlankWeek(`${year}-${qDef.q.toLowerCase()}-w${wIdx++}`, month, `${month}月${day}日`, weekOfMonth++));
          }
        }
      }
      return {
        year: String(year),
        title: qDef.title,
        months: qDef.months.slice(),
        weeks
      };
    }

    function ensureQuarterExists(qKey) {
      if (quarterStore[qKey]) return quarterStore[qKey];
      const match = /^(\d{4})-(Q[1-4])$/.exec(qKey);
      if (!match) return quarterStore[currentQuarterKey];
      const [, year, qCode] = match;
      const qDef = QUARTER_DEFS.find(item => item.q === qCode) || QUARTER_DEFS[0];
      quarterStore[qKey] = buildGeneratedQuarter(year, qDef);
      return quarterStore[qKey];
    }

