/**
 * CLC SR 加樂團契控台 - Header 站台設定 (header.js)
 * Header、登入與權限的程式在 DX 共用檔 shared/header/site-header.v1.js（YA、SR 共用，頁面緊接在本檔後面載入）。
 * 這裡只放 SR 自己的設定：Firebase、頁面類型、頁面齒輪選單。
 */
// 2026-12-03 平台決策：Google 登入統一交由 Firebase popup（共用 Header），不使用 One Tap。
window.CLC_HEADER = { site: 'sr', label: 'CLC SR' };

window.firebaseConfig = {
  apiKey: "AIzaSyDq4QVCPxV9RHC0ciWSJgrZ9QnOsKK4B9w",
  authDomain: "clc-sr-portal.firebaseapp.com",
  projectId: "clc-sr-portal",
  storageBucket: "clc-sr-portal.firebasestorage.app",
  messagingSenderId: "670007709518",
  appId: "1:670007709518:web:63373def384af0dd55981f",
  measurementId: "G-NVTHJLBT53"
};

// 放在子資料夾的頁面（例如 events/christmas-2026/）在引用 header.js 前設定 window.CLC_PAGE_ROOT = '../../'。
window.CLC_PAGE_ROOT = window.CLC_PAGE_ROOT || '';

// 取得當前頁面類型（pretty URL 可不含 .html）
function getCurrentPageType() {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '').replace(/\.html$/, '');
  if (path.includes('admin-users')) return 'admin-users';
  if (path.includes('admin-members')) return 'members-admin';
  if (path.endsWith('/join')) return 'join';
  if (path.endsWith('/admin-join')) return 'join-admin';
  if (path.includes('members')) return 'members';
  if (path.includes('intakes')) return 'intakes';
  if (path.includes('groups')) return 'groups';
  if (path === '' || path.endsWith('/index')) return 'index';
  return 'other';
}

// 頁面齒輪選單：頁面放 <button id="pageMenuGear" data-menu="members">⚙️</button>；staff＝只有管理員、檢視者看得到。
window.CLC_PAGE_MENUS = {
  members: [
    { page: 'members', href: 'members.html', label: '📖 組員通訊錄' },
    { page: 'intakes', href: 'intakes.html', label: '🌱 新朋友名單' },
    { page: 'groups', href: 'groups.html', label: '🗺️ 牧區與小組' },
    { page: 'members-admin', href: 'admin-members.html', label: '📋 名單後台', staff: true }
  ],
  // 新朋友前台／名單後台共用；前後台切換由獨立按鈕處理。
  'newfriends-unified': [
    { page: 'members', href: 'members.html', label: '📖 組員通訊錄' },
    { page: 'groups', href: 'groups.html', label: '🗺️ 牧區與小組' },
    { page: 'members-admin', href: 'admin-members.html', label: '📋 名單後台', staff: true },
    { page: 'join-admin', href: 'admin-join.html', label: '🎨 表單設定', staff: true }
  ],
  newfriends: [
    { page: 'join', href: 'join.html', label: '📝 新朋友留名單（表單）' },
    { page: 'intakes', href: 'intakes.html', label: '🌱 新朋友名單（後台）' },
    { page: 'join-admin', href: 'admin-join.html', label: '🎨 表單後台（經文・背卡）' },
    { page: 'members', href: 'members.html', label: '📖 組員通訊錄' }
  ]
};
