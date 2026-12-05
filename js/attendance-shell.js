/* SR Attendance shell v1: interface only; no camera, member reads or attendance writes. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const tabs = Array.from(document.querySelectorAll('[data-tab]'));
  function activate(name, focus) {
    if (!tabs.some(t => t.dataset.tab === name)) name = 'scan';
    tabs.forEach(t => {
      const active = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
      $('panel-' + t.dataset.tab).hidden = !active;
      if (active && focus) t.focus();
    });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => activate(tab.dataset.tab, false));
    tab.addEventListener('keydown', e => {
      const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length :
        e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length :
        e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
      if (next < 0) return;
      e.preventDefault();
      activate(tabs[next].dataset.tab, true);
    });
  });
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Taipei', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
  const part = type => parts.find(p => p.type === type).value;
  const today = [part('year'),part('month'),part('day')].join('-');
  $('meeting-date').value = today;
  $('history-from').value = today.slice(0, 8) + '01';
  $('history-to').value = today;
  activate(new URLSearchParams(location.search).get('tab'), false);
  if (!window.SR || typeof window.SR.onAccess !== 'function') {
    $('gateChecking').textContent = '無法載入登入模組，請重新整理。';
    return;
  }
  window.SR.onAccess(access => {
    $('gateChecking').hidden = true;
    $('gateLogin').hidden = !!access.canView;
    $('app').hidden = !access.canView;
  });
})();
