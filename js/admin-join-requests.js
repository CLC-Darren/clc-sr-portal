// CLC SR 全站設定：「待審核」「邀請連結」兩個分類（共用後台 type 'custom'）。規格：〈02〉5-3。
// 資料：invite_links/{token}：{groupId, districtId, createdAt, createdBy}（每組一條，重設＝刪舊建新）
//       access_requests/{email}：{email, name, group, district, token, createdAt, status: pending|approved|rejected}
// 誰能審核一律問 CLCRoles.canApprove（現在只有 Admin／Superuser）。
// 用法：SRJoin.categories({ db, groups: () => [...], districts: () => [...], me: () => ({email, role, active}), scope(d), ready: () => Promise })
(function () {
  'use strict';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => firebase.firestore.FieldValue.serverTimestamp();
  const fmt = t => { const d = t && t.toDate ? t.toDate() : null; return d ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };
  const token = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 20); };
  const linkOf = t => `${location.origin}/invite.html?join=${t}`;

  function categories(o) {
    const db = o.db, reqs = () => db.collection('access_requests'), links = () => db.collection('invite_links');
    const gName = id => (o.groups().find(g => g.id === id) || {}).name || '（已刪除的小組）';
    const dName = id => (o.districts().find(d => d.id === id) || {}).name || '';
    let ui = null;
    const setCount = list => ui && ui.setBadge('pending', String(list.filter(r => r.status === 'pending').length || ''));

    async function loadReqs() {
      const s = await reqs().get();
      const list = s.docs.map(d => Object.assign({ email: d.id }, d.data()))
        .sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0));
      setCount(list); return list;
    }

    function approveDrawer(api, r) {
      const can = window.CLCRoles && CLCRoles.canApprove(o.me(), r);
      const body = `<div class="lfa-field"><label class="lfa-field-label">姓名</label><input class="lfa-input" data-k="name" maxlength="100" value="${esc(r.name)}"></div>
        <div class="lfa-field"><label class="lfa-field-label">Email</label><div class="lfa-hint">${esc(r.email)}</div></div>
        <div class="lfa-field"><label class="lfa-field-label">小組</label><div class="lfa-hint">${esc(gName(r.group))}${dName(r.district) ? '・' + esc(dName(r.district)) : ''}</div></div>
        <div class="lfa-field"><label class="lfa-field-label">給的權限</label><select class="lfa-input" data-k="role">
          <option value="member">會員（${esc(gName(r.group))}）</option><option value="leader">小組長（${esc(gName(r.group))}）</option><option value="admin">管理員</option></select></div>
        ${can ? '' : '<p class="lfa-note">你沒有審核權限。</p>'}`;
      const foot = can ? '<div class="lfa-foot-left"><button type="button" class="lfa-btn lfa-btn-danger" data-a="no">✕ 拒絕</button></div><div class="lfa-foot-right"><button type="button" class="lfa-btn lfa-btn-primary" data-a="ok">✓ 核准</button></div>' : '';
      const dr = api.openDrawer('審核：' + (r.name || r.email), body, foot);
      dr.querySelector('[data-a="ok"]')?.addEventListener('click', async () => {
        const name = dr.querySelector('[data-k="name"]').value.trim(), role = dr.querySelector('[data-k="role"]').value;
        if (!name) return api.toast('請填寫姓名', true);
        const ref = db.collection('admin_users').doc(r.email);
        try {
          if ((await ref.get()).exists) throw new Error('這個帳號已在名單中，請到「權限管理」調整');
          const data = { role, active: true, notifyReview: false, memberGroup: r.group || '', updatedAt: now() };
          if (role === 'leader') Object.assign(data, o.scope({ leadDistricts: [], leadGroups: r.group ? [r.group] : [] }));
          const b = db.batch();
          b.set(ref, data);
          b.set(db.collection('admin_user_names').doc(r.email), { name });
          b.update(reqs().doc(r.email), { status: 'approved', decidedAt: now(), decidedBy: o.me().email });
          await b.commit();
          api.closeDrawer(); api.toast('已核准'); api.reload();
        } catch (e) { console.warn(e); api.toast(e.code === 'permission-denied' ? '權限不足' : e.message, true); }
      });
      dr.querySelector('[data-a="no"]')?.addEventListener('click', () => api.confirm({
        title: '拒絕申請', message: `拒絕 ${r.name || r.email}？對方會看到「請聯絡你的小組長」。`, ok: '拒絕',
        onOk: async () => {
          try { await reqs().doc(r.email).update({ status: 'rejected', decidedAt: now(), decidedBy: o.me().email }); api.closeDrawer(); api.toast('已拒絕'); api.reload(); }
          catch (e) { console.warn(e); api.toast('失敗：' + (e.code || e.message), true); }
        }
      }));
    }

    const pending = {
      id: 'pending', icon: '📝', title: '待審核', type: 'custom',
      desc: '新朋友用小組邀請連結登入後會出現在這裡。點一筆可以核准（成為該組會員，也可直接給角色）或拒絕。',
      async load() { await o.ready(); return loadReqs(); },
      render(el, api, list) {
        const row = (r, done) => `<div class="lfa-item" data-email="${esc(r.email)}" tabindex="0"><div class="lfa-item-left"><div class="lfa-item-info"><div class="lfa-item-title"><span>${esc(r.name || '未填姓名')}</span>${done ? `<span class="lfa-badge lfa-badge-muted">${r.status === 'approved' ? '已核准' : '已拒絕'}</span>` : ''}</div><div class="lfa-item-sub">${esc(r.email)}・${esc(gName(r.group))}・${fmt(r.createdAt)}</div></div></div><div class="lfa-item-right">${done ? (r.status === 'rejected' ? '<button type="button" class="lfa-btn lfa-btn-sm lfa-btn-secondary" data-del>刪除</button>' : '') : '<span>›</span>'}</div></div>`;
        const p = list.filter(r => r.status === 'pending'), d = list.filter(r => r.status !== 'pending').slice(0, 30);
        el.innerHTML = `<div class="lfa-card"><div class="lfa-card-head"><div class="lfa-card-title">待審核（${p.length}）</div></div>${p.map(r => row(r)).join('') || '<div class="lfa-empty-row">目前沒有待審核的申請</div>'}</div>`
          + (d.length ? `<div class="lfa-card"><div class="lfa-card-head"><div class="lfa-card-title">最近處理過</div><div class="lfa-card-sub">刪除已拒絕的紀錄後，對方可以重新申請</div></div>${d.map(r => row(r, true)).join('')}</div>` : '');
        el.addEventListener('click', e => {
          const it = e.target.closest('[data-email]'); if (!it) return;
          const r = list.find(x => x.email === it.getAttribute('data-email')); if (!r) return;
          if (e.target.closest('[data-del]')) return api.confirm({ title: '刪除紀錄', message: `刪除 ${r.email} 的拒絕紀錄？`, ok: '刪除',
            onOk: () => reqs().doc(r.email).delete().then(() => { api.toast('已刪除'); api.reload(); }, err => api.toast('失敗：' + (err.code || err.message), true)) });
          if (r.status === 'pending') approveDrawer(api, r);
        });
        el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-email]')) e.target.click(); });
      }
    };

    const invite = {
      id: 'invite', icon: '🔗', title: '邀請連結', type: 'custom',
      desc: '每個小組一條連結，小組長丟到 LINE 群組。新人點連結、用 Google 登入就會送出申請，到「待審核」核准。按「重設」舊連結立刻失效。',
      async load() { await o.ready(); const s = await links().get(); return s.docs.map(d => Object.assign({ token: d.id }, d.data())); },
      render(el, api, list) {
        const ro = !(window.CLCRoles && CLCRoles.isAdmin(o.me()));
        const byG = new Map(list.map(l => [l.groupId, l]));
        const gs = o.groups().filter(g => g.active !== false && !(window.SR && SR.isStaffGroup(g)));
        el.innerHTML = `<div class="lfa-card"><div class="lfa-card-head"><div class="lfa-card-title">小組（${gs.length}）</div></div>${gs.map(g => {
          const l = byG.get(g.id);
          return `<div class="lfa-item" data-g="${esc(g.id)}"><div class="lfa-item-left"><div class="lfa-item-info"><div class="lfa-item-title"><span>${esc(g.name)}</span>${dName(g.districtId) ? `<span class="lfa-badge lfa-badge-muted">${esc(dName(g.districtId))}</span>` : ''}</div><div class="lfa-item-sub" style="word-break:break-all">${l ? esc(linkOf(l.token)) : '還沒有連結'}</div></div></div><div class="lfa-item-right">${l ? '<button type="button" class="lfa-btn lfa-btn-sm lfa-btn-primary" data-copy>複製</button>' : ''}${ro ? '' : `<button type="button" class="lfa-btn lfa-btn-sm lfa-btn-secondary" data-reset>${l ? '重設' : '建立'}</button>`}</div></div>`;
        }).join('') || '<div class="lfa-empty-row">還沒有小組，請先到「名單後台」新增。</div>'}</div>`;
        async function make(g) {
          const b = db.batch();
          list.filter(l => l.groupId === g.id).forEach(l => b.delete(links().doc(l.token)));
          b.set(links().doc(token()), { groupId: g.id, districtId: g.districtId || '', createdAt: now(), createdBy: o.me().email });
          await b.commit(); api.toast('已建立新連結'); api.reload();
        }
        el.addEventListener('click', e => {
          const it = e.target.closest('[data-g]'); if (!it) return;
          const g = gs.find(x => x.id === it.getAttribute('data-g')), l = byG.get(g.id);
          if (e.target.closest('[data-copy]')) {
            const t = linkOf(l.token);
            (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => api.toast('已複製連結'), () => { prompt('複製這條連結', t); });
          } else if (e.target.closest('[data-reset]')) {
            const go = () => make(g).catch(err => { console.warn(err); api.toast('失敗：' + (err.code || err.message), true); });
            l ? api.confirm({ title: '重設連結', message: `${g.name} 的舊連結會立刻失效，要重新傳給小組長。`, ok: '重設', onOk: go }) : go();
          }
        });
      }
    };

    return {
      list: [pending, invite],
      attach(u) { ui = u; loadReqs().catch(() => {}); } // 一進後台就顯示待審核數量
    };
  }
  window.SRJoin = { categories };
})();
