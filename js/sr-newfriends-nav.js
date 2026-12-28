/* 新朋友前後台共用導覽：沿用 SR 已確認的登入／權限，不另建登入流程。 */
(function () {
  const nav = document.querySelector('[data-nf-nav]');
  if (!nav || !window.SR) return;
  window.SR.onAccess(access => {
    nav.hidden = !access.canView;
  });
})();
