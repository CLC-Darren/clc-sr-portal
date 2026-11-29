/* SR Serve：搜尋（姓名比對 nameKey／nameScore、語音）（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    const searchPanel = document.getElementById('roster-search');
    const searchForm = document.getElementById('roster-search-form');
    const searchResults = document.getElementById('roster-search-results');
    const searchRoles = searchForm.elements.role;
    const searchName = searchForm.elements.member;
    const suggestions = document.getElementById('roster-name-suggestions');
    Object.entries(SEARCH_ROLES).forEach(([value,text]) => searchRoles.add(new Option(text,value)));
    const nameSoundCache = new Map();
    const SEARCH_VARIANTS = { 臺:'台',裏:'裡',峯:'峰',綫:'線',爲:'為' };
    const MATCH_LABELS = ['完全符合','開頭符合','文字包含','同音','近音','相關字'];
    let activeSuggestion = -1;
    let selectedSearchName = '';
    let endDateEdited = false;

    function nameKey(value) {
      return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
        .replace(/[臺裏峯綫爲]/g,char => SEARCH_VARIANTS[char]);
    }
    function nameSounds(value) {
      if (!window.pinyinPro) return [];
      if (nameSoundCache.has(value)) return nameSoundCache.get(value);
      const sounds = window.pinyinPro.pinyin(value,{toneType:'none',type:'array',nonZh:'consecutive'});
      nameSoundCache.set(value,sounds);
      return sounds;
    }
    function nearSound(value) {
      return value.replace(/^([zcs])h/,'$1').replace(/^l/,'n').replace(/^fu/,'hu')
        .replace(/ing$/,'in').replace(/eng$/,'en');
    }
    function syllableContains(query, name) {
      return query.length >= 2 && name.some((_,index) => query.every((syllable,offset) => name[index+offset] === syllable));
    }
    function differsOnce(a,b) {
      if (Math.abs(a.length-b.length) > 1) return false;
      if (a.length > b.length) return differsOnce(b,a);
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      return a.slice(i+(a.length === b.length ? 1 : 0)).join('') === b.slice(i+1).join('');
    }
    function nameScore(term, name) {
      const query = nameKey(term), known = nameKey(name);
      if (!query) return Infinity;
      if (known === query) return 0;
      if (known.startsWith(query)) return 1;
      if (known.includes(query)) return 2;
      if (query.length < 2) return Infinity;
      const left = nameSounds(query), right = nameSounds(known);
      if (syllableContains(left,right)) return 3;
      if (syllableContains(left.map(nearSound),right.map(nearSound))) return 4;
      const queryChars = [...new Set(query)];
      const shared = queryChars.filter(char => known.includes(char)).length;
      if ((query.length >= 3 && differsOnce([...query],[...known])) ||
          (queryChars.length >= 2 && known.length >= 3 && shared >= 2 && shared/queryChars.length >= 2/3)) return 5;
      return Infinity;
    }

    const searchMonthsContainer = document.getElementById('roster-search-months');
    let selectedSearchMonths = new Set([10, 11, 12]);

    function renderSearchMonthPills() {
      if (!searchMonthsContainer) return;
      searchMonthsContainer.replaceChildren();
      for (let m = 1; m <= 12; m++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = `${m}月`;
        btn.setAttribute('aria-pressed', String(selectedSearchMonths.has(m)));
        btn.onclick = () => {
          if (selectedSearchMonths.has(m)) {
            selectedSearchMonths.delete(m);
          } else {
            selectedSearchMonths.add(m);
          }
          btn.setAttribute('aria-pressed', String(selectedSearchMonths.has(m)));
          runRosterSearch();
          resizeRosterViewport();
        };
        searchMonthsContainer.append(btn);
      }
    }

    function quarterOverrideFor(qObj, week) {
      const qKey = `${qObj.year}-Q${Math.ceil(week.month / 3)}`;
      const cal = localRosterSettings[qKey]?.calendar ?? qObj.calendar ?? (
        qKey === '2027-Q1' ? [{date:'2027-02-04',type:'pause',label:'農曆春節休會'}] : []
      );
      const match = /^(\d{1,2})月\s*(\d{1,2})日$/.exec(week.date.trim());
      const iso = match ? qObj.year+'-'+match[1].padStart(2,'0')+'-'+match[2].padStart(2,'0') : '';
      return cal.find(entry => entry.date === iso && entry.type !== 'special');
    }

    function assignments(targetYear = quarter().year) {
      const yearQuarters = ['Q1', 'Q2', 'Q3', 'Q4'].map(qCode => ensureQuarterExists(`${targetYear}-${qCode}`));
      return yearQuarters.flatMap(qObj => qObj.weeks.flatMap(week => {
        const match = /^(\d{1,2})月\s*(\d{1,2})日$/.exec(week.date.trim());
        const date = match ? qObj.year+'-'+match[1].padStart(2,'0')+'-'+match[2].padStart(2,'0') : '';
        if (!date || quarterOverrideFor(qObj, week)) return [];
        const rows = Object.keys(SEARCH_ROLES).filter(role => role !== 'speaker').flatMap(role => (week[role] || []).flatMap((value, idx) => {
          const name = value.trim();
          const r = role === 'loungeBP' && idx < 3 ? 'loungeReception' : role; // 右欄上三格是交誼廳接待
          return !name || /^[（(]/.test(name) || ['讚美操','健康操','訂便當'].includes(name) ? [] : [{date,month:week.month,role:r,name}];
        }));
        const speaker = week.speaker.trim();
        const name = speaker.replace(/\s*(牧師|師母|傳道|弟兄|姊妹|姐妹|長老|執事|老師)\s*$/,'').trim();
        if (name && week.speakerType !== 'outing' && !/(佈道|活動|休會|出遊)$/.test(name)) {
          rows.push({date,month:week.month,role:'speaker',name,displayName:speaker});
        }
        return rows;
      }));
    }
    function renderSearch(name, entries) {
      searchResults.replaceChildren();
      if (!entries.length) {
        searchResults.textContent = '這個範圍內沒有符合的服事。';
        return;
      }
      if (name) {
        const heading = document.createElement('h3');
        heading.textContent = name+'的服事';
        searchResults.append(heading);
      }
      const groups = new Map();
      for (const entry of entries) {
        if (!groups.has(entry.date)) groups.set(entry.date,new Map());
        const roles = groups.get(entry.date);
        if (!roles.has(entry.role)) roles.set(entry.role,new Set());
        roles.get(entry.role).add(entry.displayName || entry.name);
      }
      for (const [date,roles] of [...groups].sort(([a],[b]) => a.localeCompare(b))) {
        const section = document.createElement('section');
        const headline = document.createElement('h4');
        headline.textContent = displayDate(date);
        const list = document.createElement('ul');
        for (const [role,names] of roles) {
          const li = document.createElement('li');
          li.textContent = SEARCH_ROLES[role]+(name && role !== 'speaker' ? '' : '　'+[...names].join('、'));
          list.append(li);
        }
        section.append(headline,list);
        searchResults.append(section);
      }
    }

    function candidatesFor(term, targetYear) {
      const names = new Map();
      for (const {name,displayName} of assignments(targetYear)) {
        if (!names.has(name)) names.set(name,new Set([name]));
        if (displayName) names.get(name).add(displayName);
      }
      return [...names].map(([name,aliases]) => ({
        name,score:Math.min(...[...aliases].map(alias => nameScore(term,alias)))
      })).filter(item => Number.isFinite(item.score))
        .sort((a,b) => a.score-b.score || a.name.localeCompare(b.name,'zh-Hant'));
    }
    function clearSuggestions() {
      activeSuggestion = -1;
      suggestions.replaceChildren();
      searchName.setAttribute('aria-expanded','false');
      searchName.removeAttribute('aria-activedescendant');
    }
    function renderSuggestions(choices) {
      clearSuggestions();
      for (const [index,{name,score}] of choices.slice(0,8).entries()) {
        const button = document.createElement('button');
        const reason = document.createElement('small');
        button.type = 'button';
        button.tabIndex = -1;
        button.id = 'roster-name-option-'+index;
        button.setAttribute('role','option');
        button.setAttribute('aria-selected','false');
        reason.textContent = MATCH_LABELS[score];
        button.append(name,reason);
        button.onclick = () => {
          selectedSearchName = name;
          searchName.value = name;
          clearSuggestions();
          runRosterSearch();
          searchName.focus({preventScroll:true});
        };
        suggestions.append(button);
      }
      searchName.setAttribute('aria-expanded',String(choices.length > 0));
    }
    function runRosterSearch(showSuggestions = false) {
      const term = searchName.value.trim();
      const role = searchRoles.value;
      const targetYear = searchForm.elements.year ? searchForm.elements.year.value : quarter().year;
      if (selectedSearchMonths.size === 0) {
        searchResults.textContent = '請至少點選一個月份。';
        return;
      }
      const data = assignments(targetYear).filter(item => (!role || item.role === role) &&
        selectedSearchMonths.has(item.month));
      if (!term) { clearSuggestions(); renderSearch('',data); return; }
      const choices = candidatesFor(term, targetYear);
      const exact = choices.filter(choice => choice.score === 0);
      const picked = selectedSearchName === term ? term : exact.length === 1 ? exact[0].name : choices.length === 1 ? choices[0].name : '';
      if (picked) {
        if (showSuggestions) renderSuggestions(choices);
        else clearSuggestions();
        renderSearch(picked,data.filter(item => item.name === picked));
      } else if (!choices.length) {
        clearSuggestions();
        renderSearch('',[]);
      } else {
        renderSuggestions(choices);
        const names = new Set(choices.slice(0,8).map(choice => choice.name));
        renderSearch('',data.filter(item => names.has(item.name)));
        const instruction = document.createElement('p');
        instruction.textContent = '以下是可能符合的服事。點上方姓名可縮小範圍。';
        searchResults.prepend(instruction);
      }
    }
    function resetRosterSearch() {
      cancelRosterVoice();
      clearSuggestions();
      searchResults.replaceChildren();
      searchForm.reset();
      selectedSearchName = '';
      if (searchForm.elements.year) {
        searchForm.elements.year.value = quarter().year;
      }
      selectedSearchMonths = new Set(quarter().months);
      renderSearchMonthPills();
    }
    function setRosterSearchOpen(open) {
      if (!open) cancelRosterVoice();
      searchPanel.hidden = !open;
      document.getElementById('roster-search-toggle').setAttribute('aria-expanded',String(open));
      resizeRosterViewport();
    }
    function openRosterSearch() { setRosterSearchOpen(searchPanel.hidden); }
    function refreshSuggestions(event) {
      if (event.isComposing) return;
      selectedSearchName = '';
      runRosterSearch(true);
      resizeRosterViewport();
    }
    searchName.addEventListener('input',refreshSuggestions);
    searchName.addEventListener('compositionend',refreshSuggestions);
    searchName.addEventListener('keydown',event => {
      if (event.isComposing || !suggestions.children.length) return;
      const count = suggestions.children.length;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        activeSuggestion = activeSuggestion < 0 && step < 0 ? count-1 : (activeSuggestion+step+count)%count;
        [...suggestions.children].forEach((button,index) => button.setAttribute('aria-selected',String(index === activeSuggestion)));
        searchName.setAttribute('aria-activedescendant',suggestions.children[activeSuggestion].id);
      } else if (event.key === 'Escape') {
        clearSuggestions();
      } else if (event.key === 'Enter' && activeSuggestion >= 0) {
        event.preventDefault();
        suggestions.children[activeSuggestion].click();
      }
    });
    searchForm.addEventListener('change', event => {
      if (event.target === searchName) return;
      runRosterSearch();
      resizeRosterViewport();
    });
    searchForm.addEventListener('submit',event => { event.preventDefault(); runRosterSearch(); resizeRosterViewport(); });
    const voiceButton = document.getElementById('roster-voice-button');
    const voiceStatus = document.getElementById('roster-voice-status');
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rosterVoice;

    function rosterVoiceState(active, message = '') {
      voiceButton.setAttribute('aria-pressed',String(active));
      voiceButton.setAttribute('aria-label',active ? '停止語音輸入' : '語音輸入姓名');
      voiceButton.title = active ? '停止語音輸入' : '語音輸入姓名';
      voiceStatus.textContent = message;
    }
    function cancelRosterVoice() {
      if (!rosterVoice) return;
      const active = rosterVoice;
      rosterVoice = null;
      active.abort();
      rosterVoiceState(false);
    }
    if (SpeechRecognition) {
      voiceButton.hidden = false;
      voiceButton.addEventListener('click',() => {
        if (rosterVoice) { rosterVoice.stop(); return; }
        try {
          const recognition = new SpeechRecognition();
          recognition.lang = 'zh-TW';
          recognition.interimResults = true;
          recognition.maxAlternatives = 1;
          recognition.onresult = event => {
            if (rosterVoice !== recognition) return;
            const text = Array.from(event.results,result => result[0].transcript).join('')
              .replace(/[。，,.！!？?\s]+$/u,'').trim();
            if (!text) return;
            searchName.value = text;
            searchName.dispatchEvent(new Event('input',{bubbles:true}));
          };
          recognition.onerror = event => {
            if (rosterVoice !== recognition) return;
            rosterVoice = null;
            const message = ['not-allowed','service-not-allowed'].includes(event.error)
              ? '請允許瀏覽器使用麥克風，或直接輸入姓名。'
              : event.error === 'no-speech' ? '沒有聽到聲音，請再按一次麥克風。'
              : '語音輸入暫時無法使用，請直接輸入姓名。';
            rosterVoiceState(false,message);
          };
          recognition.onend = () => {
            if (rosterVoice !== recognition) return;
            rosterVoice = null;
            rosterVoiceState(false);
          };
          rosterVoice = recognition;
          recognition.start();
          rosterVoiceState(true,'聆聽中，請說出姓名。');
        } catch (_) {
          rosterVoice = null;
          rosterVoiceState(false,'語音輸入暫時無法使用，請直接輸入姓名。');
        }
      });
    }

