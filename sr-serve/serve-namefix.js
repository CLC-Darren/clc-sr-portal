/* SR Serve：2026 Q1–Q4 姓名更正（對照 2026 確定版 PDF；Henry 2026-12-01 定案：林來好、劉稏倫、鍾惠卿）。
   Admin（編輯模式）打開該季、資料載入後自動套用一次；只換「整格完全相同」的錯字，其他手動修改不動。
   套用後可以用 Ctrl+Z 復原。全部季度都更正過以後，這個檔可以拿掉。 */
(function () {
  const FIX = {
    '梁睿閩': '梁睿閎', '睿閩': '睿閎', '彭璐瑩': '彭馨瑩', '李香清': '李雪清', '葉碧雅': '葉馨雅', '碧雅': '馨雅',
    '柯香玉': '柯雪玉', '張澂': '張澈', '葉志燊': '葉志榮', '劉燊中': '劉榮中', '燊中': '榮中', '李怡君': '李怡召',
    '怡君': '怡召', '小濂': '小溱', '袁苡珵': '袁苡瑄', '苡珵': '苡瑄', '黃蓮儀': '黃邁儀', '林美香': '林美雪',
    '鐘惠卿': '鍾惠卿', '劉徑倫': '劉稏倫', '徑倫': '稏倫', '任來好': '林來好',
    '?吳靜惠': '吳靜惠', '?陳淑娟': '陳淑娟', '?賴芳櫻': '賴芳櫻', '?存厚/王筱清': '陳存厚/王筱清'
  };
  const QUARTERS = ['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'];
  const done = new Set();
  window.ServeNameFix = function (qKey) {
    if (done.has(qKey) || !QUARTERS.includes(qKey) || qKey !== currentQuarterKey) return;
    if (!canEditRoster() || !adminHere()) return;
    done.add(qKey);
    let n = 0;
    for (const week of quarter().weeks) {
      for (const v of Object.values(week)) {
        if (!Array.isArray(v)) continue;
        v.forEach((name, i) => { if (typeof name === 'string' && Object.hasOwn(FIX, name.trim())) { v[i] = FIX[name.trim()]; n++; } });
      }
    }
    if (!n) return;
    saveRosterDraft();
    renderDesktopTable(); renderMobileCards();
    showToast(`已依 PDF 更正 ${n} 個姓名（可按 Ctrl+Z 復原）`);
  };
})();
