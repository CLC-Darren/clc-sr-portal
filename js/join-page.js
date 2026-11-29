/* SR 新朋友表單 join.html 程式（從 join.html 拆出，只搬不改；一般 <script>，頂層宣告是全域） */
  (function () {
    const SR = window.SR;
    const $ = id => document.getElementById(id);
    const state = { gender: '', faith: [], intent: [] };
    let photo = null; // { thumb, full }
    const forNewcomer = g => g.active !== false && !/同工/.test(g.name);
    let groups = SR.DEFAULT_GROUPS.map(name => ({ id: '', name })).filter(forNewcomer);
    let options = { marital: SR.DEFAULT_OPTIONS.marital, living: SR.DEFAULT_OPTIONS.living };

    // 和合本經文，挑選溫暖、祝福、適合長輩的句子
    let VERSES = [
      ['耶和華是我的牧者，我必不致缺乏。', '詩篇 23:1'],
      ['願耶和華賜福給你，保護你。', '民數記 6:24'],
      ['耶和華必賜力量給他的百姓；耶和華必賜平安的福給他的百姓。', '詩篇 29:11'],
      ['你們要將一切的憂慮卸給神，因為他顧念你們。', '彼得前書 5:7'],
      ['直到你們年老，我仍這樣；直到你們髮白，我仍懷搋。', '以賽亞書 46:4'],
      ['他們年老的時候仍要結果子，要滿了汁漿而常發青。', '詩篇 92:14'],
      ['白髮是榮耀的冠冕，在公義的道上必能得著。', '箴言 16:31'],
      ['喜樂的心乃是良藥。', '箴言 17:22'],
      ['我靠著那加給我力量的，凡事都能做。', '腓立比書 4:13'],
      ['要常常喜樂，不住地禱告，凡事謝恩。', '帖撒羅尼迦前書 5:16-18'],
      ['耶和華是我的亮光，是我的拯救，我還怕誰呢？', '詩篇 27:1'],
      ['你要專心仰賴耶和華，不可倚靠自己的聰明。', '箴言 3:5'],
      ['神愛世人，甚至將他的獨生子賜給他們，叫一切信他的，不至滅亡，反得永生。', '約翰福音 3:16']
    ];
    let verseIdx = 0, lastName = '';

    // ---------- 下拉選單 ----------
    function fillSelect(el, placeholder, list, keep) {
      const cur = keep ?? el.value;
      el.innerHTML = `<option value="">${placeholder}</option>` + list.map(v => `<option value="${SR.esc(v)}">${SR.esc(v)}</option>`).join('');
      el.value = list.includes(cur) ? cur : '';
      el.classList.toggle('j-empty', !el.value);
    }
    function renderSelects() {
      fillSelect($('fMarital'), '請選擇', options.marital);
      fillSelect($('fLiving'), '請選擇（可不填）', options.living);
      // 選了性別才列出對應小組（培榮、文泉是弟兄小組）
      const shown = groups.filter(g => !state.gender || !SR.groupGender(g) || SR.groupGender(g) === state.gender).map(g => g.name);
      const gs = $('fGroup'), cur = gs.value;
      gs.innerHTML = `<option value="">請選擇小組</option>` + shown.map(n => `<option value="${SR.esc(n)}">${SR.esc(n)}</option>`).join('') + `<option value="__none">暫不安排小組</option>`;
      gs.value = shown.includes(cur) || cur === '__none' ? cur : '';
      gs.classList.toggle('j-empty', !gs.value);
      $('groupHint').textContent = state.gender ? '' : '先選性別，這裡會列出適合您的小組。';
    }
    document.addEventListener('change', e => {
      if (e.target.matches('select.j-in')) e.target.classList.toggle('j-empty', !e.target.value);
      if (e.target.id === 'fGroup') clearError('group');
    });

    // ---------- 性別（大按鈕）與複選 ----------
    function syncPressed() {
      document.querySelectorAll('[data-choice="gender"] .j-choice').forEach(b => b.setAttribute('aria-pressed', String(state.gender === b.dataset.value)));
      document.querySelectorAll('[data-multi]').forEach(boxEl => {
        const list = state[boxEl.dataset.multi];
        boxEl.querySelectorAll('.j-check').forEach(b => b.setAttribute('aria-pressed', String(list.includes(b.dataset.value))));
      });
    }
    document.addEventListener('click', e => {
      const check = e.target.closest('.j-check');
      if (check) {
        const list = state[check.closest('[data-multi]').dataset.multi];
        const i = list.indexOf(check.dataset.value);
        if (i >= 0) list.splice(i, 1); else list.push(check.dataset.value);
        syncPressed(); return;
      }
      const g = e.target.closest('[data-choice="gender"] .j-choice');
      if (g) { state.gender = g.dataset.value; syncPressed(); renderSelects(); clearError('gender'); }
    });
    renderSelects(); syncPressed();
    try {
      SR.watchGroups(list => { const a = list.filter(forNewcomer); if (a.length) { groups = a; renderSelects(); } }, () => {});
      SR.watchOptions(o => { options = { marital: o.marital, living: o.living }; renderSelects(); }, () => {});
      window.db.collection('options').doc('verses').get().then(d => {
        const list = ((d.exists && d.data().list) || []).filter(v => v.on !== false && v.t && v.r);
        if (list.length) VERSES = list.map(v => [v.t, v.r]);
      }).catch(() => {});
      window.db.collection('cardThemes').where('on', '==', true).get().then(snap => {
        const today = new Date().toLocaleDateString('sv-SE');
        const pick = snap.docs.map(d => d.data()).filter(t => t.data && (!t.from || t.from <= today) && (!t.to || t.to >= today))
          .sort((x, y) => (y.from ? 1 : 0) - (x.from ? 1 : 0))[0];
        if (pick) loadImg(pick.data).then(img => { activeBg = img; }).catch(() => {});
      }).catch(() => {});
    } catch (e) { /* 使用預設選項 */ }

    // ---------- 生日 ----------
    const fMonth = $('fMonth'), fDay = $('fDay'), fYear = $('fYear');
    for (let m = 1; m <= 12; m++) fMonth.add(new Option(m + ' 月', m));
    const toWesternYear = v => { const n = parseInt(String(v).replace(/[^\d]/g, ''), 10); return !n ? 0 : n < 200 ? n + 1911 : n; };
    function fillDays() {
      const keep = fDay.value, y = toWesternYear(fYear.value) || 2000, m = +fMonth.value || 1, max = new Date(y, m, 0).getDate();
      fDay.length = 1;
      for (let d = 1; d <= max; d++) fDay.add(new Option(d + ' 日', d));
      if (keep && +keep <= max) fDay.value = keep;
      fDay.classList.toggle('j-empty', !fDay.value);
    }
    fillDays();
    function updateBirthHint() {
      const y = toWesternYear(fYear.value), hint = $('birthHint');
      if (!fYear.value) hint.textContent = '年份填民國或西元都可以，例如「45」或「1956」。';
      else if (y < 1900 || y > new Date().getFullYear()) hint.textContent = '年份好像不太對，請再確認一下。';
      else hint.textContent = `民國 ${y - 1911} 年 ＝ 西元 ${y} 年（約 ${new Date().getFullYear() - y} 歲）`;
    }
    fYear.addEventListener('input', () => { fYear.value = fYear.value.replace(/[^\d]/g, ''); updateBirthHint(); fillDays(); clearError('birthday'); });
    fMonth.addEventListener('change', () => { fillDays(); clearError('birthday'); });
    fDay.addEventListener('change', () => clearError('birthday'));
    ['fMobile', 'fPhone', 'fRefPhone'].forEach(id => $(id).addEventListener('blur', e => { e.target.value = SR.formatPhone(e.target.value); }));
    $('fMobile').addEventListener('input', () => clearError('mobile'));
    $('fName').addEventListener('input', () => clearError('name'));

    // ---------- 一起拍張照：手機開手機相機、電腦開電腦相機 ----------
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    let stream = null;
    function showPhoto() {
      $('shotPreview').classList.toggle('hidden', !photo);
      if (photo) $('shotImg').src = photo.full;
      $('camTitle').textContent = photo ? '拍好了，真好看！' : '📸 我們一起來拍張照吧！';
      $('camSub').textContent = photo ? '按下面的「送出資料」就會一起上傳。想重拍可以再按一次。' : '拍好就可以了，送出時會一起上傳。';
      $('camLabel').textContent = photo ? '重拍一張' : '打開相機';
      $('photoRemove').classList.toggle('hidden', !photo);
      $('camNoPhoto').classList.toggle('hidden', !!photo);
    }
    async function usePhotoFile(file) {
      if (!file) return;
      try { photo = await SR.makePhoto(file); showPhoto(); $('shotPreview').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      catch (err) { SR.toast(err.message, 'error'); }
    }
    ['fPhoto', 'fPhotoPick'].forEach(id => $(id).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; usePhotoFile(f); }));
    $('photoRemove').addEventListener('click', () => { photo = null; showPhoto(); });

    function stopCam() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('camVideo').srcObject = null; }
    function closeCam() { stopCam(); $('camModal').classList.add('hidden'); $('camCount').classList.add('hidden'); $('camShoot').disabled = false; }
    function showMissing(text) { $('camMissingText').textContent = text; $('camMissing').classList.remove('hidden'); $('camPickFile').focus(); }
    $('camBtn').addEventListener('click', async () => {
      if (isMobile) { $('fPhoto').click(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showMissing('這個瀏覽器不能使用相機，可以改選一張照片。'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
        $('camVideo').srcObject = stream;
        $('camModal').classList.remove('hidden');
        $('camShoot').focus();
      } catch (err) {
        stopCam();
        const name = err && err.name;
        showMissing(name === 'NotAllowedError' || name === 'SecurityError'
          ? '沒有允許網站使用相機。可以按網址列旁邊的相機圖示改成「允許」，或改選一張照片。'
          : name === 'NotReadableError' ? '相機正在被其他程式使用，請先關掉視訊軟體，或改選一張照片。'
          : '這台電腦找不到相機，可以改選一張照片。');
      }
    });
    $('camCancel').addEventListener('click', closeCam);
    $('camShoot').addEventListener('click', async () => {
      const v = $('camVideo');
      if (!v.videoWidth) { SR.toast('相機還在準備，請稍等一下', 'error'); return; }
      $('camShoot').disabled = true;
      const cnt = $('camCount'); cnt.classList.remove('hidden');
      for (const n of [3, 2, 1]) { cnt.textContent = n; await new Promise(r => setTimeout(r, 800)); }
      cnt.textContent = '';
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      const g = c.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(v, 0, 0);   // 和預覽一樣左右翻轉，看起來像照鏡子
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92));
      closeCam();
      usePhotoFile(new File([blob], 'camera.jpg', { type: 'image/jpeg' }));
    });
    $('camPickFile').addEventListener('click', () => { $('camMissing').classList.add('hidden'); $('fPhotoPick').click(); });
    $('camSkip').addEventListener('click', () => $('camMissing').classList.add('hidden'));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('camModal').classList.contains('hidden')) closeCam(); $('camMissing').classList.add('hidden'); } });

    // 介紹人關係選「其他」可以自己填
    $('fRefRel').addEventListener('change', e => {
      const other = e.target.value === '__other';
      $('refOtherWrap').classList.toggle('hidden', !other);
      if (other) $('fRefRelOther').focus();
    });

    // ---------- 檢查與送出 ----------
    function setError(field, message) {
      const row = document.querySelector(`[data-field="${field}"]`);
      if (!row) return;
      clearError(field);
      const p = document.createElement('p'); p.className = 'j-err'; p.dataset.err = '1'; p.textContent = '⚠️ ' + message;
      row.appendChild(p); row.classList.add('j-invalid');
    }
    function clearError(field) {
      const row = document.querySelector(`[data-field="${field}"]`);
      if (!row) return;
      row.querySelectorAll('[data-err]').forEach(n => n.remove()); row.classList.remove('j-invalid');
    }

    $('joinForm').addEventListener('submit', async e => {
      e.preventDefault();
      const gv = $('fGroup').value;
      const rel = $('fRefRel').value;
      const data = {
        name: $('fName').value.trim(), gender: state.gender,
        mobile: SR.formatPhone($('fMobile').value), phone: SR.formatPhone($('fPhone').value),
        address: $('fAddress').value.trim(), marital: $('fMarital').value, living: $('fLiving').value,
        group: gv === '__none' ? '' : (gv || null),
        refName: $('fRefName').value.trim(), refRelation: rel === '__other' ? ($('fRefRelOther').value.trim() || '其他') : rel,
        refPhone: SR.formatPhone($('fRefPhone').value),
        faith: [...state.faith, $('fFaithOther').value.trim()].filter(Boolean),
        intent: [...state.intent, $('fIntentOther').value.trim()].filter(Boolean),
        note: $('fNote').value.trim()
      };
      const y = toWesternYear(fYear.value);
      data.birthday = fYear.value && fMonth.value && fDay.value ? SR.parseBirthday(`${y}-${fMonth.value}-${fDay.value}`) : '';
      const errors = [];
      if (!data.name) errors.push(['name', '請填寫姓名']);
      if (!data.gender) errors.push(['gender', '請選擇姊妹或弟兄']);
      if (!data.birthday) errors.push(['birthday', fYear.value ? '生日不完整或日期不正確' : '請填寫生日']);
      // 手機：不管怎麼寫（空格、橫線、+886），只要是 09 開頭的 10 碼就接受
      const digits = SR.phoneDigits(data.mobile);
      if (!digits) errors.push(['mobile', '請填寫手機號碼']);
      else if (!/^09\d{8}$/.test(digits)) errors.push(['mobile', '手機號碼是 09 開頭的 10 個數字，例如 0912-345678']);
      if (data.group === null) errors.push(['group', '請選擇關懷小組，或選「暫不安排小組」']);
      errors.forEach(([f, m]) => setError(f, m));
      if (errors.length) {
        const first = document.querySelector(`[data-field="${errors[0][0]}"]`);
        first.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const input = first.querySelector('input,select,button');
        if (input) setTimeout(() => input.focus({ preventScroll: true }), 350);
        SR.toast(`還有 ${errors.length} 個地方需要填寫`, 'error');
        return;
      }
      const btn = $('joinForm').querySelector('.j-submit');
      btn.disabled = true; btn.textContent = '送出中…';
      lastName = data.name;
      verseIdx = Math.floor(Math.random() * VERSES.length);
      try {
        await drawCard();
        // 寫入資料庫：留名單（intakes）＋照片大圖（intakePhotos）＋紀念卡（intakeCards，寄給小組長用），同一次送出
        const g = groups.find(x => x.name === data.group);
        const rec = {
          name: data.name, gender: data.gender, birthday: data.birthday, mobile: data.mobile, phone: data.phone,
          address: data.address.slice(0, 200), marital: data.marital, living: data.living,
          groupName: data.group || '', groupId: (g && g.id) || '',
          refName: data.refName, refRelation: data.refRelation.slice(0, 30), refPhone: data.refPhone,
          faith: data.faith.slice(0, 10), intent: data.intent.slice(0, 10), note: data.note.slice(0, 2000),
          status: '', source: 'form', notify: 'pending', createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (photo) rec.photoThumb = photo.thumb;
        const ref = window.db.collection('intakes').doc();
        const batch = window.db.batch();
        batch.set(ref, rec);
        if (photo) batch.set(window.db.collection('intakePhotos').doc(ref.id), { data: photo.full });
        const card = cardDataUrl();
        if (card) batch.set(window.db.collection('intakeCards').doc(ref.id), { data: card });
        await Promise.race([batch.commit(), new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), 30000))]);
      } catch (err) {
        console.error(err);
        btn.disabled = false; btn.textContent = '送出資料';
        SR.toast(err.code === 'timeout' ? '網路好像不太穩，請再按一次送出' : '送出失敗，請再試一次或請同工協助（' + (err.code || err.message) + '）', 'error');
        return;
      }
      btn.disabled = false; btn.textContent = '送出資料';
      document.getElementById('srToast')?.classList.remove('show');
      $('notifyLine').textContent = data.group ? `✉️ 這張卡片也會寄給「${data.group}」的小組長和區長，他們會再跟您聯絡。` : '✉️ 這張卡片也會寄給加樂團契的同工，他們會再跟您聯絡。';
      $('formView').classList.add('hidden');
      $('doneView').classList.remove('hidden');
      window.scrollTo(0, 0);
      $('doneView').focus();
    });

    // ---------- 紀念卡：有照片＝拍立得＋經文；沒照片＝經文卡 ----------
    const CW = 1080;
    const SANS = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
    let cardCanvas = null;
    // 背卡：後台「表單後台 → 背卡」上傳，依日期自動套用（cardThemes）
    let activeBg = null;
    function paintBg(ctx, w, h, fallback) {
      if (!activeBg) { fallback(); return; }
      const r = Math.max(w / activeBg.naturalWidth, h / activeBg.naturalHeight);
      const iw = activeBg.naturalWidth * r, ih = activeBg.naturalHeight * r;
      ctx.drawImage(activeBg, (w - iw) / 2, (h - ih) / 2, iw, ih);
    }
    let activeFrame = null;
    const loadImg = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
    function wrapLines(ctx, text, maxW) {
      const lines = []; let line = '';
      for (const ch of text) {
        if (ctx.measureText(line + ch).width > maxW && line) {
          if (/[，。、；：？！」』）]/.test(ch)) { line += ch; lines.push(line); line = ''; continue; }  // 標點不放行首
          lines.push(line); line = ch;
        } else line += ch;
      }
      if (line) lines.push(line);
      return lines;
    }
    function leaf(ctx, x, y, s, rot, color) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, 0, 46 * s, 20 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    async function drawCard() {
      try { await document.fonts.load(`700 40px ${SERIF}`); await document.fonts.ready; } catch (e) { /* 照常畫 */ }
      const [verse, ref] = VERSES[verseIdx];
      const d = new Date(), dateText = `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
      const m = document.createElement('canvas').getContext('2d');
      let c, ctx;
      if (photo) {
        m.font = `700 46px ${SERIF}`;
        const lines = wrapLines(m, '「' + verse + '」', 880);
        const PW = 700, PH = 830, px = (CW - PW) / 2, py = 160;
        const CH = py + PH + 110 + lines.length * 68 + 150;
        c = document.createElement('canvas'); c.width = CW; c.height = CH; ctx = c.getContext('2d');
        paintBg(ctx, CW, CH, () => {
        ctx.fillStyle = '#FBF4EA'; ctx.fillRect(0, 0, CW, CH);
        ctx.fillStyle = '#F7E3C3'; ctx.beginPath(); ctx.arc(CW + 40, -40, 300, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#E3EFE0'; ctx.beginPath(); ctx.arc(-60, CH + 20, 320, 0, Math.PI * 2); ctx.fill();
        });
        ctx.textAlign = 'center';
        ctx.fillStyle = '#B9783A'; ctx.font = `800 40px ${SANS}`;
        ctx.fillText('歡迎來到江翠加樂', CW / 2, 110);
        ctx.save();
        ctx.translate(CW / 2, py + PH / 2); ctx.rotate(-2.2 * Math.PI / 180); ctx.translate(-CW / 2, -(py + PH / 2));
        ctx.shadowColor = 'rgba(80,55,20,.22)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
        ctx.fillStyle = '#fff'; ctx.fillRect(px, py, PW, PH);
        ctx.shadowColor = 'transparent';
        const ix = px + 36, iy = py + 36, IS = PW - 72;
        const img = await loadImg(photo.full);
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, ix, iy, IS, IS);
        ctx.fillStyle = '#3B342C'; ctx.font = `800 54px ${SANS}`;
        ctx.fillText(lastName, CW / 2, iy + IS + 78);
        ctx.fillStyle = '#8A7D6E'; ctx.font = `500 30px ${SANS}`;
        ctx.fillText(dateText, CW / 2, iy + IS + 124);
        ctx.restore();
        ctx.font = `700 46px ${SERIF}`; ctx.fillStyle = '#4A3B2C';
        let vy = py + PH + 110;
        lines.forEach(l => { ctx.fillText(l, CW / 2, vy); vy += 68; });
        ctx.font = `600 32px ${SANS}`; ctx.fillStyle = '#B9783A';
        ctx.fillText('— ' + ref, CW / 2, vy + 6);
      } else {
        // 經文卡：大大的經文在中間
        m.font = `700 64px ${SERIF}`;
        const lines = wrapLines(m, '「' + verse + '」', 820);
        const CH = 1350;
        c = document.createElement('canvas'); c.width = CW; c.height = CH; ctx = c.getContext('2d');
        paintBg(ctx, CW, CH, () => {
        ctx.fillStyle = '#FBF4EA'; ctx.fillRect(0, 0, CW, CH);
        ctx.fillStyle = '#F7E3C3'; ctx.beginPath(); ctx.arc(CW + 60, -60, 360, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#E3EFE0'; ctx.beginPath(); ctx.arc(-80, CH + 40, 380, 0, Math.PI * 2); ctx.fill();
        });
        // 內框
        ctx.strokeStyle = '#E6D3B8'; ctx.lineWidth = 3;
        ctx.strokeRect(70, 70, CW - 140, CH - 140);
        leaf(ctx, 150, 150, 1.2, -0.6, '#5DAA6F'); leaf(ctx, 210, 128, 0.9, 0.4, '#8CC49A');
        leaf(ctx, CW - 150, CH - 150, 1.2, -0.6, '#5DAA6F'); leaf(ctx, CW - 210, CH - 128, 0.9, 0.4, '#8CC49A');
        ctx.textAlign = 'center';
        ctx.fillStyle = '#B9783A'; ctx.font = `800 40px ${SANS}`;
        ctx.fillText('歡迎來到江翠加樂', CW / 2, 230);
        ctx.fillStyle = '#3B342C'; ctx.font = `800 64px ${SANS}`;
        ctx.fillText(lastName, CW / 2, 320);
        ctx.fillStyle = '#F2B33D'; ctx.fillRect(CW / 2 - 40, 360, 80, 6);
        ctx.font = `700 64px ${SERIF}`; ctx.fillStyle = '#4A3B2C';
        const blockH = lines.length * 96;
        let vy = Math.max(470, (CH - blockH) / 2 + 60);
        lines.forEach(l => { ctx.fillText(l, CW / 2, vy); vy += 96; });
        ctx.font = `600 38px ${SANS}`; ctx.fillStyle = '#B9783A';
        ctx.fillText('— ' + ref, CW / 2, vy + 20);
        ctx.fillStyle = '#8A7D6E'; ctx.font = `500 30px ${SANS}`;
        ctx.fillText(dateText, CW / 2, CH - 190);
      }
      if (activeFrame) ctx.drawImage(activeFrame, 0, 0, c.width, c.height);
      ctx.font = `600 28px ${SANS}`; ctx.fillStyle = '#A99B89'; ctx.textAlign = 'center';
      ctx.fillText('CLC 加樂團契・長輩是教會的寶', CW / 2, c.height - (photo ? 50 : 120));
      cardCanvas = c;
      $('cardImg').src = c.toDataURL('image/jpeg', 0.92);
      $('cardImg').alt = `${lastName} 的歡迎紀念卡：${verse}（${ref}）`;
    }
    // 寄給小組長的版本：控制在資料庫可存的大小內
    function cardDataUrl() {
      if (!cardCanvas) return '';
      for (const [scale, q] of [[1, .82], [.8, .78], [.6, .72]]) {
        let src = cardCanvas;
        if (scale < 1) { src = document.createElement('canvas'); src.width = Math.round(cardCanvas.width * scale); src.height = Math.round(cardCanvas.height * scale); src.getContext('2d').drawImage(cardCanvas, 0, 0, src.width, src.height); }
        const url = src.toDataURL('image/jpeg', q);
        if (url.length < 880000) return url;
      }
      return '';
    }
    $('verseBtn').addEventListener('click', async () => { verseIdx = (verseIdx + 1 + Math.floor(Math.random() * (VERSES.length - 1))) % VERSES.length; await drawCard(); });

    // ---------- 分享 ----------
    const SITE = location.origin + location.pathname.replace(/[^/]*$/, '') + 'join.html';
    const cardBlob = () => new Promise(ok => cardCanvas.toBlob(ok, 'image/jpeg', 0.92));
    const fileName = () => `加樂歡迎卡_${lastName || '新朋友'}.jpg`;
    const shareText = () => { const [verse, ref] = VERSES[verseIdx]; return `我今天來到江翠加樂團契！\n「${verse}」— ${ref}`; };
    async function saveCard() {
      const blob = await cardBlob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    // 手機：直接把卡片圖片分享出去（選單裡會有 LINE、Facebook…）；回傳是否成功開啟
    async function shareImage() {
      try {
        const file = new File([await cardBlob()], fileName(), { type: 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: shareText() }); return true; }
      } catch (err) { if (err && err.name === 'AbortError') return true; }
      return false;
    }
    $('saveBtn').addEventListener('click', saveCard);
    $('shareBtn').addEventListener('click', async () => {
      if (await shareImage()) return;
      await saveCard();
      SR.toast('卡片已存好，可以傳到 LINE 或 Facebook');
    });
    $('lineBtn').addEventListener('click', async () => {
      if (isMobile && await shareImage()) return;   // 手機：在選單裡選 LINE，連圖片一起傳
      await saveCard();
      window.open('https://line.me/R/share?text=' + encodeURIComponent(shareText()), '_blank', 'noopener');
      SR.toast('卡片已存好，可以在 LINE 裡附上這張圖');
    });
    $('fbBtn').addEventListener('click', async () => {
      if (isMobile && await shareImage()) return;   // 手機：在選單裡選 Facebook，連圖片一起傳
      await saveCard();
      window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(SITE) + '&quote=' + encodeURIComponent(shareText()), '_blank', 'noopener');
      SR.toast('卡片已存好，可以在 Facebook 貼文裡附上這張圖');
    });

    $('againBtn').addEventListener('click', () => {
      $('joinForm').reset();
      Object.assign(state, { gender: '', faith: [], intent: [] });
      photo = null; showPhoto(); syncPressed(); renderSelects(); fillDays(); updateBirthHint();
      $('refOtherWrap').classList.add('hidden');
      document.querySelectorAll('select.j-in').forEach(s => s.classList.toggle('j-empty', !s.value));
      $('doneView').classList.add('hidden'); $('formView').classList.remove('hidden');
      window.scrollTo(0, 0);
    });
  })();
