// 小組邀請連結：invite.html?join=<token> → Google 登入 → 寫 access_requests/{email}（status: pending）→ 顯示「審核中」。規格〈02〉5-3。
(function () {
  'use strict';
  const box = document.getElementById('inv');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const show = (icon, title, msg, btn) => { box.innerHTML = `<div class="big">${icon}</div><h1>${esc(title)}</h1><p>${esc(msg)}</p>${btn || ''}`; };
  const home = '<a class="lfa-btn lfa-btn-secondary" href="index.html">回首頁</a>';
  const token = new URLSearchParams(location.search).get('join') || '';
  const db = window.db, auth = window.auth;
  if (!db || !auth) return show('⚠️', '無法載入', '請重新整理頁面。');
  let inv = null, group = null;

  async function loadInvite() {
    if (!/^[a-z0-9]{8,40}$/.test(token)) return false;
    const s = await db.collection('invite_links').doc(token).get();
    if (!s.exists) return false;
    inv = s.data();
    const g = await db.collection('groups').doc(inv.groupId).get().catch(() => null);
    group = g && g.exists ? g.data() : { name: '小組' };
    return true;
  }

  async function step(user) {
    if (!inv) return;
    if (!user) {
      show('👋', `加入 ${group.name}`, '用 Google 帳號登入就會送出申請，小組確認後就能使用。', '<button type="button" class="lfa-btn lfa-btn-primary" data-login>用 Google 登入</button>');
      box.querySelector('[data-login]').onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(e => {
        if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e && e.code)) show('⚠️', '登入失敗', (e && e.message) || '請稍後再試');
      });
      return;
    }
    const email = String(user.email || '').toLowerCase();
    const sup = (window.ADMIN_WHITELIST || []).includes(email);
    const u = sup ? null : await db.collection('admin_users').doc(email).get().catch(() => null);
    if (sup || (u && u.exists && u.data().active !== false)) return show('✅', '你已經可以使用了', email, home);
    const ref = db.collection('access_requests').doc(email);
    const r = await ref.get().catch(() => null);
    if (r && r.exists) {
      const st = r.data().status;
      if (st === 'rejected') return show('🙏', '請聯絡你的小組長', '這次申請沒有通過，請直接跟小組長確認。', home);
      if (st === 'pending') return show('⏳', '審核中，請等候確認', `已送出加入 ${group.name} 的申請，確認後就能使用。`, home);
    }
    show('📝', `加入 ${group.name}`, '確認你的姓名後送出：', `<input class="lfa-input" maxlength="100" value="${esc(user.displayName || '')}" placeholder="姓名"><button type="button" class="lfa-btn lfa-btn-primary" data-send>送出申請</button>`);
    const inp = box.querySelector('input'), btn = box.querySelector('[data-send]');
    btn.onclick = async () => {
      const name = inp.value.trim(); if (!name) return inp.focus();
      btn.disabled = true; btn.textContent = '送出中…';
      try {
        await ref.set({ email, name, group: inv.groupId, district: inv.districtId || '', token, createdAt: firebase.firestore.FieldValue.serverTimestamp(), status: 'pending' });
        show('⏳', '審核中，請等候確認', `已送出加入 ${group.name} 的申請，確認後就能使用。`, home);
      } catch (e) { console.warn(e); btn.disabled = false; btn.textContent = '送出申請'; show('⚠️', '送出失敗', '連結可能已失效，請向小組長要新的連結。', home); }
    };
  }

  loadInvite().then(ok => {
    if (!ok) return show('🔗', '連結已失效', '請向你的小組長要新的邀請連結。', home);
    auth.onAuthStateChanged(u => step(u).catch(e => { console.warn(e); show('⚠️', '讀取失敗', '請重新整理頁面。'); }));
  }, e => { console.warn(e); show('⚠️', '讀取失敗', '請重新整理頁面。'); });
})();
