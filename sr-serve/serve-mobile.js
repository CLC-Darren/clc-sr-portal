/* SR Serve：手機卡片（從 index.html 拆出；一般 <script>，頂層 const/let/function 是全域，載入順序不能換） */
    // =========================================================================
    // 7. RENDER MODERN iOS HIG / MATERIAL DESIGN 3 MOBILE ELDER CARDS (>= 16PX)
    // =========================================================================
    function renderMobileCards() {
      const container = document.getElementById('mobile-cards-list');
      if (!container) return;
      container.innerHTML = '';
      normalizeBento(quarter().weeks);

      const visibleItems = rosterSchedule();
      visibleItems.forEach((item, displayIdx) => {
        if (item.announcement) {
          container.append(renderMobileAnnouncement(item));
          return;
        }
        const {week} = item;
        const prevItem = visibleItems[displayIdx - 1];
        if (prevItem && prevItem.month !== week.month) {
          const divider = document.createElement('div');
          divider.className = 'pt-3 pb-1';
          divider.innerHTML = `
            <div class="flex items-center gap-3">
              <div class="h-[2px] flex-1 bg-[#3D7A47]/30"></div>
              <span class="text-[17px] font-black text-[#2C5E34] bg-white px-4 py-1.5 rounded-full border-2 border-[#3D7A47] shadow-2xs">
                📅 ${week.month} 月份服事
              </span>
              <div class="h-[2px] flex-1 bg-[#3D7A47]/30"></div>
            </div>
          `;
          container.appendChild(divider);
        }

        const roleDefs = [
          { key: 'worship', label: '敬拜', icon: '🎤' },
          { key: 'musician', label: '樂手', icon: '🎹' },
          { key: 'slides', label: '投影片', icon: '🖥️' },
          { key: 'sound', label: '音控', icon: '🎚️' },
          { key: 'photo', label: '攝影', icon: '📷' },
          { key: 'usher', label: '招待', icon: '🤝', tagKey: 'usherTags' },
          { key: 'meal', label: '愛宴', icon: '🍱' },
          { key: 'shuttle', label: '接送', icon: '🚐', tagKey: 'shuttleCars' },
          { key: 'rollcall', label: '點名', icon: '📋' },
          { key: 'loungeReception', label: '交誼廳接待', icon: '☕' },
          { key: 'loungeBP', label: '量血壓', icon: '🩺' },
          { key: 'exercise', label: '體操', icon: '🤸' },
          { key: 'duty', label: '值班', icon: '🔔' }
        ];

        const roleBlocks = [];

        roleDefs.forEach(def => {
          // 交誼廳右欄：loungeBP 上三格（0–2）是交誼廳接待，下三格（3–5）才是量血壓
          const bp = week.loungeBP || [];
          const cells = def.key === 'loungeReception'
            ? (week.loungeReception || []).map((n, i) => [n, 'loungeReception', i]).concat(bp.slice(0, 3).map((n, i) => [n, 'loungeBP', i]))
            : def.key === 'loungeBP'
              ? bp.slice(3, 6).map((n, i) => [n, 'loungeBP', i + 3])
              : (week[def.key] || []).map((n, i) => [n, def.key, i]);
          const tags = def.tagKey ? (week[def.tagKey] || []) : [];
          const items = [];

          cells.forEach(([rawName, cellKey, idx]) => {
            const name = (rawName || '').trim();
            if (!name) return;
            if (def.key === 'meal' && idx === 5) { if (name === '訂便當') items.push({ name, bento: true, tag: '' }); return; }
            items.push({
              name,
              tag: (tags[idx] || '').trim(),
              isChanged: !!week.changedCells[`${cellKey}:${idx}`]
            });
          });

          if (items.length > 0) {
            roleBlocks.push({ label: def.label, icon: def.icon, items });
          }
        });

        const spStyle = SPEAKER_STYLES[week.speakerType] || SPEAKER_STYLES.church;
        const eventsList = Array.isArray(week.events) ? week.events : [];
        const card = document.createElement('article');
        card.className = 'bg-white rounded-[26px] border border-[#D4E4D6] shadow-sm overflow-hidden';

        // Special events pills (all >= 16px)
        const eventsHtml = eventsList.length > 0
          ? `<div class="pt-2.5 flex flex-wrap gap-2">
              ${eventsList.map(ev => {
                const cCfg = EVENT_COLORS[ev.color] || EVENT_COLORS.red;
                return `<span class="text-[16px] font-bold px-3 py-1 rounded-xl ${cCfg.badgeBg}">${escapeHtml(ev.text)}</span>`;
              }).join('')}
            </div>`
          : '';

        // Roles list in clean iOS Inset Grouped / Material 3 List style (all >= 16px)
        // Trailing comma attached to each item (except last) so wrapped lines never start with a comma
        const rolesHtml = roleBlocks.length > 0
          ? roleBlocks.map(block => {
              const peopleHtml = block.items.map((it, idx) => {
                if (it.bento) return `<span class="inline-flex items-center ml-1.5 text-[12px] font-black px-1.5 py-0.5 rounded-md bg-[#FFF1E0] text-[#C2410C] border border-[#FDBA74]">訂便當</span>`;
                const trailingComma = idx < block.items.length - 1 && !block.items[idx + 1].bento
                  ? '<span class="text-[17px] text-[#9BBF9F] mr-1.5">、</span>'
                  : '';
                const tagBadge = it.tag
                  ? `<span class="inline-block ml-1.5 px-2.5 py-0.5 rounded-lg bg-[#EEF6EE] text-[#2C5E34] border border-[#C5DEC8] text-[16px] font-bold">${escapeHtml(it.tag)}</span>`
                  : '';
                if (it.isChanged) {
                  return `<span class="inline-flex items-center flex-wrap"><span class="bg-[#E53E3E] text-white px-2.5 py-0.5 rounded-xl text-[17px] font-black">${escapeHtml(it.name)}・異動</span>${tagBadge}${trailingComma}</span>`;
                }
                return `<span class="inline-flex items-center flex-wrap"><span class="text-[18px] font-bold ${it.name === '讚美操' ? 'text-[#E0007F]' : it.name === '健康操' ? 'text-[#8E3FD6]' : 'text-[#1E3323]'}">${escapeHtml(it.name)}</span>${tagBadge}${trailingComma}</span>`;
              }).join('');

              return `
                <div class="py-3.5 px-4 border-b border-[#EDF3EE] last:border-b-0 flex flex-col gap-1.5">
                  <div class="flex items-center gap-2 text-[16px] font-black text-[#3D7A47]">
                    <span>${block.icon}</span>
                    <span>${block.label}</span>
                  </div>
                  <div class="pl-7 leading-relaxed flex flex-wrap items-center gap-y-1">${peopleHtml}</div>
                </div>
              `;
            }).join('')
          : `<div class="py-6 text-center text-[17px] text-[#6C8570] font-bold">本週尚無同工排班名單</div>`;

        card.innerHTML = `
          <!-- Card Header: Date + Speaker + Topic + Events -->
          <div class="p-5 bg-[#FCFDFB] border-b border-[#E3EDE4] space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="text-[24px] font-black text-[#2C5E34] tracking-tight">${escapeHtml(week.date) || '日期未定'}</span>
              <span class="text-[18px] font-black px-3.5 py-1 rounded-2xl border-2 ${spStyle.cls}">
                ${escapeHtml(week.speaker) || '講員待定'}
              </span>
            </div>
            ${week.topic ? `<div class="text-[18px] font-bold text-[#1E5B70] leading-snug">${escapeHtml(week.topic)}</div>` : ''}
            ${eventsHtml}
          </div>

          <!-- Worship Songs Surface Card -->
          <div class="bg-[#F2F7F2] px-5 py-3.5 border-b border-[#E3EDE4] space-y-2">
            <div class="text-[16px] font-black text-[#2C5E34]">🎵 敬拜詩歌</div>
            <div class="space-y-1.5">
              <div class="flex items-baseline gap-2.5">
                <span class="px-2.5 py-0.5 rounded-lg bg-[#FEF5DC] text-[#9A6700] border border-[#F4BD3E] font-black text-[16px] shrink-0">快歌</span>
                <span class="text-[17px] font-bold text-[#1E3323]">${escapeHtml(week.songs.fast) || '—'}</span>
              </div>
              <div class="flex items-baseline gap-2.5">
                <span class="px-2.5 py-0.5 rounded-lg bg-[#E6F4F6] text-[#1E5B70] border border-[#8BC3CB] font-black text-[16px] shrink-0">慢歌</span>
                <span class="text-[17px] font-bold text-[#1E3323]">${escapeHtml(week.songs.slow1) || '—'}</span>
              </div>
              <div class="flex items-baseline gap-2.5">
                <span class="px-2.5 py-0.5 rounded-lg bg-[#E6F4F6] text-[#1E5B70] border border-[#8BC3CB] font-black text-[16px] shrink-0">慢歌</span>
                <span class="text-[17px] font-bold text-[#1E3323]">${escapeHtml(week.songs.slow2) || '—'}</span>
              </div>
            </div>
          </div>

          <!-- Grouped Ministry Roster Rows -->
          <div class="divide-y divide-[#EDF3EE]">
            ${rolesHtml}
          </div>
        `;

        container.appendChild(card);
      });
    }

