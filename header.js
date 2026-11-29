// 共用捲軸外觀；不修改登入或權限。
(function () {
  // 共用細捲軸：不預留空白邊條，App／全螢幕隱藏外觀但仍可捲動。
  if (!window.CLC_SCROLLBARS_INSTALLED && !document.getElementById('clc-scrollbar-loader')) {
    const scrollbarScript = document.createElement('script');
    scrollbarScript.id = 'clc-scrollbar-loader';
    scrollbarScript.src = 'https://linfamily.pages.dev/js/scrollbars.js?v=20261118-1';
    (document.head || document.documentElement).appendChild(scrollbarScript);
  }
})();
// 全站字型：英文 Arial、中文微軟正黑體。粗體一律用 Arial Bold（Windows 會把 800／900 字重換成很粗的 Arial Black）。
(function () {
  if (document.getElementById('clcFontFace')) return;
  const css = '@font-face{font-family:"CLC Arial";src:local("Arial"),local("ArialMT");font-weight:100 549;font-style:normal}@font-face{font-family:"CLC Arial";src:local("Arial Bold"),local("Arial-BoldMT");font-weight:550 1000;font-style:normal}';
  window.CLC_FONT_FACE_CSS = css;
  const st = document.createElement('style'); st.id = 'clcFontFace'; st.textContent = css;
  (document.head || document.documentElement).appendChild(st);
})();
/**
 * CLC SR 加樂團契控台 - 共用 Header 與權限核心 (header.js)
 * 權限模型與 YA 完全一致：
 *  - Superuser：ADMIN_WHITELIST 內的固定初始管理員（不可停用／刪除）
 *  - admin：Firestore admin_users 內啟用中的管理員（可編輯）
 *  - viewer：Firestore admin_users 內啟用中的檢視者（唯讀）
 *  - leader：牧區／小組長，只看、只改自己範圍內的小組（leadDistricts／leadGroups → scopeGroups）
 *  身分可疊加：檢視者兼區長＝全站可看、自己的牧區可改。
 * 尚未串接審核功能；notifyReview 欄位先保留供日後使用。
 */

window.firebaseConfig = {
  apiKey: "AIzaSyDq4QVCPxV9RHC0ciWSJgrZ9QnOsKK4B9w",
  authDomain: "clc-sr-portal.firebaseapp.com",
  projectId: "clc-sr-portal",
  storageBucket: "clc-sr-portal.firebasestorage.app",
  messagingSenderId: "670007709518",
  appId: "1:670007709518:web:63373def384af0dd55981f",
  measurementId: "G-NVTHJLBT53"
};

// 是否被嵌入在 iframe 內（跨網域存取 window.top 會丟例外，視為已嵌入）。
window.CLC_EMBEDDED = (function () {
  try { return window.self !== window.top; } catch (e) { return true; }
})();
if (window.CLC_EMBEDDED) document.documentElement.classList.add('clc-embedded');

window.ADMIN_WHITELIST = [
  "darren710404@gmail.com",
  "darren.lin@twclc.org"
];

// ---------- 檢視模式：以未登入使用者身份檢視（DX04、YA、SR 共用同一個記號，同一個分頁內切站仍維持） ----------
// 只改畫面：登入狀態保留，但各頁一律當作未登入顯示；點右上角 🔐 或畫面下方的提示即可結束。
window.clcGuestView = (function () { try { return sessionStorage.getItem('clcGuestView') === '1'; } catch (_) { return false; } })();
window.clcEnterGuestView = function () {
  try { sessionStorage.setItem('clcGuestView', '1'); } catch (_) { alert('此瀏覽器無法切換檢視模式。'); return; }
  window.location.reload();
};
window.clcExitGuestView = function () {
  try { sessionStorage.removeItem('clcGuestView'); } catch (_) {}
  window.location.reload();
};
if (window.clcGuestView) {
  document.addEventListener('DOMContentLoaded', function () {
    if (document.getElementById('clcGuestViewBar')) return;
    const bar = document.createElement('button');
    bar.type = 'button';
    bar.id = 'clcGuestViewBar';
    bar.textContent = '👁️ 檢視模式中 · 點此結束';
    bar.style.cssText = 'position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483000;padding:10px 18px;border:0;border-radius:9999px;background:#007E8A;color:#fff;font:700 13.5px/1.2 Arial,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);cursor:pointer;white-space:nowrap;';
    bar.addEventListener('click', window.clcExitGuestView);
    document.body.appendChild(bar);
  });
}

// 站台切換（僅 Superuser）：Logo 單擊回首頁，雙擊開啟其他站台選單。
// 三站（DX04、YA、SR）使用同一份 CLC_SITES，只有 CLC_SITE_KEY 不同；新增站台時三站都要加同一筆。
// 連結一律指向 DX04 底下的網址（同一個網域），在同一個視窗內切換。
window.CLC_SITE_KEY = 'sr';
// 放在子資料夾的頁面（例如 events/christmas-2026/）在引用 header.js 前設定 window.CLC_PAGE_ROOT = '../../'，
// Header 裡回首頁、後台的連結才會指回 SR 根目錄。
window.CLC_PAGE_ROOT = window.CLC_PAGE_ROOT || '';
window.CLC_SITES = [
  { key: 'dx04', label: 'CLC DX04', url: 'https://clc-dx04.pages.dev/' },
  { key: 'ya', label: 'CLC YA', url: 'https://clc-dx04.pages.dev/ya/' },
  { key: 'sr', label: 'CLC SR', url: 'https://clc-dx04.pages.dev/sr/' }
];

// 將使用者輸入的文字放進 innerHTML 前必須先跳脫，避免被植入惡意程式碼。
window.clcEscapeHtml = function(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
};

// 初始化 Firebase (保證只初始化一次)
window.auth = null;
window.db = null;
try {
  if (!firebase.apps.length) firebase.initializeApp(window.firebaseConfig);
  window.auth = firebase.auth();
  window.db = firebase.firestore();
  // 有些瀏覽器的廣告阻擋（例如 Brave Shields）或公司網路會擋 Firestore 的即時連線，
  // 自動偵測後改用相容的連線方式，避免名單一直讀不到、寫入卡住。
  try { window.db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) { console.warn('Firestore 連線設定', e); }
  window.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(err => console.warn('SR Auth 持續登入設定:', err));
} catch (e) {
  console.error('SR Firebase 初始化失敗:', e);
}

window.isAdmin = false;
window.currentAdminEmail = "";
window.currentAdminRole = "";
window.isSuperuser = false;
window.isViewer = false;
window.canViewAdmin = false;
// 牧區／小組長範圍（檢視者也可能兼任）
window.isLeader = false;          // 有任何可以編輯的小組範圍，或身分是牧區／小組長
window.leaderScope = { groups: [], districts: [], scopeGroups: [] };

// 在獨立 PWA 視窗內避免視窗標題顯示兩次。
if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) {
  document.title = '';
}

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

// 建立共用 Header
function renderHeaderComponent() {
  const headerContainer = document.getElementById('clc-header') || document.querySelector('header');
  if (!headerContainer) return;

  // 被嵌入 iframe（例如 SR 內嵌 YA 歌詞系統）時一律隱藏 header，
  // 不依賴網址參數，因此在內嵌頁面內跳轉到後台等其他頁面也不會再出現第二個 header。
  if (window.CLC_EMBEDDED) {
    headerContainer.style.setProperty('display', 'none', 'important');
    headerContainer.setAttribute('aria-hidden', 'true');
  }

  // 與 YA 共用相同的 Header 尺寸、邊距與斷點。
  if (!document.getElementById('clc-header-fixed-style')) {
    const style = document.createElement('style');
    style.id = 'clc-header-fixed-style';
    style.textContent = `
      #clc-header { box-sizing: border-box !important; border-bottom-width: 1px !important; }
      #clc-header > div { width: 100% !important; max-width: none !important; height: 46px !important; min-height: 46px !important; padding: 0 14px !important; box-sizing: border-box !important; display: flex !important; align-items: center !important; justify-content: space-between !important; }
      #clc-header > div > a,
      #clc-header #clcLogoWrap > a { display: flex !important; align-items: center !important; text-decoration: none !important; }
      #clc-header #clcLogoLink { touch-action: manipulation; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
      #clc-header #siteSwitcher { top: 100%; width: 180px; margin-top: 7.5px; padding: 6px 0; border-radius: 11.25px; z-index: 100; }
      #clc-header #siteSwitcher a { display: block; padding: 9px 15px; font-size: 13.5px; font-weight: 700; }
      #clc-header .logo-badge { font-size: 13.5px !important; height: 34px !important; line-height: 34px !important; box-sizing: border-box !important; padding: 0 12px !important; border-radius: 9px !important; font-weight: 800 !important; background: #007E8A; color: white; display: inline-flex; align-items: center; text-decoration: none; letter-spacing: .05em; }
      #clc-header > div > div { gap: 6px !important; display: flex !important; align-items: center !important; }
      #clc-header > div > div > * + * { margin-left: 0 !important; }
      #clc-header .header-btn { width: 34px !important; min-width: 34px !important; height: 34px !important; border-radius: 9px !important; font-size: 15px !important; padding: 0 !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; cursor: pointer; }
      #clc-header #installAppBtn { height: 34px !important; box-sizing: border-box !important; font-size: 12px !important; padding: 0 10px !important; border-radius: 9px !important; }
      #clc-header #adminActiveDot { width: 7px !important; height: 7px !important; top: 6px !important; right: 6px !important; }
      #clc-header #adminDropdown {
        width: 210px !important;
        margin-top: 7.5px !important;
        padding-top: 7.5px !important;
        padding-bottom: 7.5px !important;
        border-radius: 11.25px !important;
        z-index: 100 !important;
      }
      #clc-header #adminDropdown > a,
      #clc-header #adminDropdown > button {
        padding: 9.375px 15px !important;
        font-size: 13.125px !important;
        line-height: 18.75px !important;
      }
      #clc-header #adminDropdown #adminEmailDisplay {
        padding: 7.5px 15px !important;
        font-size: 12px !important;
        line-height: 15px !important;
      }
      #clc-header #adminDropdown > div:not(#adminEmailDisplay) {
        margin-top: 5.625px !important;
        margin-bottom: 5.625px !important;
      }
      @media (min-width: 640px) {
        #clc-header > div { height: 48px !important; min-height: 48px !important; padding: 0 20px !important; }
        #clc-header .logo-badge { font-size: 14px !important; height: 36px !important; line-height: 36px !important; padding: 0 14px !important; border-radius: 10px !important; }
        #clc-header .header-btn { width: 36px !important; min-width: 36px !important; height: 36px !important; border-radius: 10px !important; font-size: 16px !important; }
        #clc-header #installAppBtn { height: 36px !important; font-size: 13px !important; padding: 0 12px !important; border-radius: 10px !important; }
        #clc-header #adminDropdown > a,
        #clc-header #adminDropdown > button { font-size: 15px !important; }
      }
      /* 四站共用左右邊距（02 準則 §4-3）：手機 16、≥640 起 24，大螢幕不再加大。header 與各頁內容（.clc-pad）都用它，logo、皇冠才會和內容切齊。 */
      :root { --clc-pad: 16px; }
      @media (min-width: 640px) { :root { --clc-pad: 24px; } }
      #clc-header > div { padding-left: var(--clc-pad) !important; padding-right: var(--clc-pad) !important; }
      .clc-pad { padding-left: var(--clc-pad) !important; padding-right: var(--clc-pad) !important; }
    `;
    document.head.appendChild(style);
  }

  const page = getCurrentPageType();

  headerContainer.className = "dark border-b border-white/10 backdrop-blur-xl bg-[#090A0F] text-slate-100 sticky top-0 z-50";
  headerContainer.innerHTML = `
    <div class="w-full mx-auto flex items-center justify-between">

      <!-- Logo 區塊 -->
      <div id="clcLogoWrap" class="relative">
        <a id="clcLogoLink" href="${window.CLC_PAGE_ROOT}index.html" onclick="handleLogoClick(event)" class="flex items-center" aria-label="CLC SR 首頁">
          <div class="logo-badge shadow-sm">CLC SR</div>
        </a>
        <div id="siteSwitcher" class="hidden absolute left-0 bg-white dark:bg-[#161924] shadow-2xl border border-slate-200 dark:border-brand-border text-left">
          <div class="px-4 py-1.5 text-xs font-bold text-slate-400">切換站台</div>
          ${window.CLC_SITES.filter(s => s.key !== window.CLC_SITE_KEY).map(s => `
            <a href="${s.url}" class="text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">${window.clcEscapeHtml(s.label)}</a>
          `).join('')}
        </div>
      </div>

      <!-- 右側動作群 -->
      <div class="flex items-center">

        <!-- 管理員按鈕 (含登入後下拉選單)：與 YA 相同 -->
        <div class="relative">
          <button id="adminLoginBtn" onclick="toggleAdminDropdown()" title="管理員登入 / 狀態" class="header-btn bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 transition relative active:scale-95">
            <span id="adminBtnIcon">🔐</span>
            <span id="adminActiveDot" class="hidden absolute top-2 right-2 w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
          </button>

          <div id="adminDropdown" class="hidden absolute right-0 mt-2 w-56 bg-white dark:bg-[#161924] rounded-xl shadow-2xl border border-slate-200 dark:border-brand-border py-2 z-50 text-left">
            <div class="px-4 py-2 text-xs font-bold text-slate-400 border-b border-slate-100 dark:border-white/5 truncate" id="adminEmailDisplay">
              管理員已登入
            </div>

            <button type="button" onclick="clcEnterGuestView()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              👁️ 檢視模式
            </button>
            <a id="adminUsersLink" href="${window.CLC_PAGE_ROOT}admin-users" class="block px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition">
              👤 權限管理
            </a>


            <div class="border-t border-slate-100 dark:border-white/5 my-1.5"></div>

            <button onclick="handleAdminLogout()" class="w-full text-left px-4 py-2.5 text-sm sm:text-[15px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-bold transition">
              🚪 登出管理員
            </button>
          </div>
        </div>

        <!-- 首頁安裝按鈕 -->
        ${page === 'index' ? '<button id="installAppBtn" type="button" onclick="window.triggerPwaInstall && window.triggerPwaInstall()" class="hidden items-center px-3.5 py-2 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-300/60 dark:border-white/10 text-xs sm:text-sm font-semibold transition active:scale-95"><span class="mr-1">📲</span><span class="whitespace-nowrap">安裝</span></button>' : ''}

      </div>

    </div>
  `;

  // 不再從 localStorage 推定權限：須經 Firebase Auth 驗證。
}

// ---------- 頁面齒輪選單（與 YA 歌詞頁相同做法）----------
// 頁面放一個 <button id="pageMenuGear" data-menu="members">⚙️</button>，選單由這裡產生。
// 未登入時按齒輪會先跳 Google 登入，登入成功才展開。
window.CLC_PAGE_MENUS = {
  members: [
    { page: 'members', href: 'members.html', label: '📖 組員通訊錄' },
    { page: 'intakes', href: 'intakes.html', label: '🌱 新朋友名單' },
    { page: 'groups', href: 'groups.html', label: '🗺️ 牧區與小組' },
    { page: 'members-admin', href: 'admin-members.html', label: '📋 名單後台', staff: true }
  ],
  newfriends: [
    { page: 'join', href: 'join.html', label: '📝 新朋友留名單（表單）' },
    { page: 'intakes', href: 'intakes.html', label: '🌱 新朋友名單（後台）' },
    { page: 'join-admin', href: 'admin-join.html', label: '🎨 表單後台（經文・背卡）' },
    { page: 'members', href: 'members.html', label: '📖 組員通訊錄' }
  ]
};
function renderPageMenu() {
  const gear = document.getElementById('pageMenuGear');
  if (!gear) return;
  // staff：只有管理員、檢視者看得到（牧區／小組長看不到）
  const staff = window.isAdmin || window.isViewer;
  const items = (window.CLC_PAGE_MENUS[gear.dataset.menu] || []).filter(i => !i.staff || staff);
  const page = getCurrentPageType();
  const link = 'block px-4 py-2.5 text-sm sm:text-[15px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition';
  const html = items.map(i => `<a href="${window.CLC_PAGE_ROOT}${i.href}" class="${link}${i.page === page ? ' bg-slate-100 dark:bg-white/5' : ''}"${i.page === page ? ' aria-current="page"' : ''}>${i.label}</a>`).join('');
  const existing = document.getElementById('pageMenuDropdown');
  if (existing) { existing.innerHTML = html; return; }
  gear.parentElement.classList.add('relative');
  gear.setAttribute('aria-haspopup', 'true');
  gear.setAttribute('aria-expanded', 'false');
  gear.setAttribute('aria-controls', 'pageMenuDropdown');
  const nav = document.createElement('nav');
  nav.id = 'pageMenuDropdown';
  nav.setAttribute('aria-label', '頁面選單');
  nav.className = 'hidden absolute right-0 top-full mt-2 w-48 bg-white dark:bg-[#161924] rounded-xl shadow-2xl border border-slate-200 dark:border-brand-border py-2 z-50 text-left';
  nav.innerHTML = html;
  gear.insertAdjacentElement('afterend', nav);
}
function setPageMenuOpen(open) {
  const menu = document.getElementById('pageMenuDropdown');
  const gear = document.getElementById('pageMenuGear');
  if (!menu || !gear) return;
  menu.classList.toggle('hidden', !open);
  gear.setAttribute('aria-expanded', String(!!open));
  if (open) document.getElementById('adminDropdown')?.classList.add('hidden');
}
window.togglePageMenu = async function () {
  renderPageMenu();
  const menu = document.getElementById('pageMenuDropdown');
  if (!menu) return;
  if (!window.canViewAdmin) {
    if (typeof triggerAdminLogin !== 'function') return;
    await triggerAdminLogin();
    if (!window.canViewAdmin) return;
  }
  renderPageMenu();
  setPageMenuOpen(menu.classList.contains('hidden'));
};
document.addEventListener('click', e => {
  const gear = document.getElementById('pageMenuGear');
  const menu = document.getElementById('pageMenuDropdown');
  if (gear && menu && !gear.contains(e.target) && !menu.contains(e.target)) setPageMenuOpen(false);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') setPageMenuOpen(false); });

// 從 admin_users 文件取出牧區／小組長範圍
function clcLeadInfo(data) {
  const list = v => Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : [];
  return { role: data && data.role, groups: list(data && data.leadGroups), districts: list(data && data.leadDistricts), scopeGroups: list(data && data.scopeGroups) };
}
function clcLeadLabel(lead) {
  if (!lead) return '';
  return [lead.districts.length ? '區長' : '', lead.groups.length ? '小組長' : ''].filter(Boolean).join('・') || (lead.role === 'leader' ? '牧區／小組長（尚未指派）' : '');
}

function applyAdminState(active, email, notify = true, viewer = false, lead = null) {
  if (window.clcGuestView && active) { active = false; email = ''; viewer = false; lead = null; }
  // active = 已授權可進入後台；viewer = 唯讀檢視者（可看後台、不可編輯）
  // lead = 牧區／小組長範圍（role 為 leader，或檢視者兼任）
  const leaderRole = !!(active && lead && lead.role === 'leader');
  const viewerOnly = !!(active && viewer);
  window.isAdmin = !!active && !viewerOnly && !leaderRole;
  window.isViewer = viewerOnly;
  window.canViewAdmin = !!active;
  window.isLeader = !!active && !window.isAdmin && !!lead && (leaderRole || lead.scopeGroups.length > 0);
  window.leaderScope = window.isLeader ? lead : { groups: [], districts: [], scopeGroups: [] };
  window.currentAdminEmail = email;
  window.__clcLastAdminState = { active: !!active, email, viewer: viewerOnly, lead: active ? lead : null };
  const superuser = window.isAdmin && window.ADMIN_WHITELIST.includes(String(email || '').toLowerCase());
  window.currentAdminRole = active ? (leaderRole ? 'leader' : viewerOnly ? 'viewer' : (superuser ? 'superuser' : 'admin')) : '';
  window.isSuperuser = superuser;
  if (!active) setPageMenuOpen(false);
  if (!superuser) {
    const switcher = document.getElementById('siteSwitcher');
    if (switcher) switcher.classList.add('hidden');
  }
  const icon = document.getElementById('adminBtnIcon');
  const dot = document.getElementById('adminActiveDot');
  const emailDisp = document.getElementById('adminEmailDisplay');

  if (icon && dot) {
    if (active) {
      localStorage.setItem('clc_sr_admin_email', email);
      icon.innerText = leaderRole ? "👥" : viewerOnly ? "👁️" : "👑";
      dot.classList.remove('hidden');
      const leadText = window.isLeader ? clcLeadLabel(lead) : '';
      if (emailDisp) emailDisp.innerText = email + (leaderRole ? ' · ' + leadText : viewerOnly ? ' · Viewer（唯讀）' + (leadText ? '・' + leadText : '') : (superuser ? ' · Superuser' : ' · Admin'));
    } else {
      localStorage.removeItem('clc_sr_admin_email');
      icon.innerText = "🔐";
      dot.classList.add('hidden');
      const dropdown = document.getElementById('adminDropdown');
      if (dropdown) dropdown.classList.add('hidden');
    }
  }

  // 權限管理只給管理員、檢視者（牧區／小組長看不到名單）
  const usersLink = document.getElementById('adminUsersLink');
  if (usersLink) usersLink.classList.toggle('hidden', !(window.isAdmin || window.isViewer));
  if (document.getElementById('pageMenuDropdown')) renderPageMenu();

  if (notify) {
    window.dispatchEvent(new CustomEvent('clc-admin-changed', {
      detail: { isAdmin: window.isAdmin, isViewer: window.isViewer, isLeader: window.isLeader, canView: !!active, email: email }
    }));
  }
}

// 固定初始管理員（Superuser）保留為初始權限；其他管理員由 Firestore admin_users 管理。
window.clcIsAuthorizedAdmin = async function(user) {
  return !!(await window.clcGetAdminRole(user));
};
// 回傳 'admin'（可編輯）、'viewer'（唯讀）、'leader'（牧區／小組長）或 null（無權限）。
window.clcGetAdminRole = async function(user) {
  if (!user || !user.email || !user.emailVerified) return null;
  const email = user.email.toLowerCase().trim();
  if (window.ADMIN_WHITELIST.includes(email)) return 'admin';
  try {
    const snap = await window.db.collection('admin_users').doc(email).get();
    if (!snap.exists) return null;
    const d = snap.data();
    if (d.active === false || (d.email && d.email !== email)) return null;
    return ['admin', 'viewer', 'leader'].includes(d.role) ? d.role : null;
  } catch(err) { console.warn('管理員權限讀取失敗', err); return null; }
};

// 登入者在本站的資料（admin_users＋email；沒登入＝null），App 櫃 minRole 與門口檢查用（shared/auth/app-gate.v1.js）
window.clcSiteUser = null;
const clcGateReady = new Promise(done => {
  let n = 0;
  ['roles.v1.js?v=2', 'app-gate.v1.js?v=1'].forEach((f, i, all) => {
    const s = document.createElement('script'); s.async = false; s.src = 'https://clc-dx04.pages.dev/shared/auth/' + f;
    s.onload = s.onerror = () => { if (++n === all.length) done(); };
    document.head.appendChild(s);
  });
});
function clcSetSiteUser(me) {
  window.clcSiteUser = me;
  clcGateReady.then(() => {
    window.dispatchEvent(new CustomEvent('clc-site-user', { detail: me }));
    if (window.CLCAppGate) window.CLCAppGate.run({ db: window.db, me: window.clcGuestView ? null : me });
  });
}
let clcAdminPermissionUnsubscribe = null;
if (window.auth) window.auth.onAuthStateChanged(user => {
  if (clcAdminPermissionUnsubscribe) {
    clcAdminPermissionUnsubscribe();
    clcAdminPermissionUnsubscribe = null;
  }
  // 驗證過程先關閉操作權限，但不要發出暫時「未授權」事件讓後台誤跳轉。
  applyAdminState(false, '', false);
  if (!user || !user.email || !user.emailVerified) {
    clcSetSiteUser(null);
    applyAdminState(false, '');
    return;
  }
  const email = user.email.toLowerCase().trim();
  const fillGoogleName = async () => {
    try {
      const token = await user.getIdTokenResult();
      const name = token.claims.name;
      if (token.signInProvider !== 'google.com' || typeof name !== 'string' || !name.trim() || name.length > 100) return;
      const ref = window.db.collection('admin_user_names').doc(email);
      await window.db.runTransaction(async tx => {
        if (!(await tx.get(ref)).exists) tx.set(ref, { name });
      });
    } catch (err) {
      // Name lookup must never interrupt sign-in.
      console.warn('無法帶入 Google 姓名', err);
    }
  };
  let nameChecked = false;
  if (window.ADMIN_WHITELIST.includes(email)) {
    void fillGoogleName();
    clcSetSiteUser({ email });
    applyAdminState(true, email);
    return;
  }
  // 動態 Admin / Viewer 的停用與刪除立即同步到各分頁。
  clcAdminPermissionUnsubscribe = window.db.collection('admin_users').doc(email).onSnapshot(snap => {
    if (window.auth.currentUser?.uid !== user.uid) return;
    const data = snap.exists ? snap.data() : null;
    clcSetSiteUser(Object.assign({}, data && (!data.email || data.email === email) ? data : {}, { email }));
    const allowed = !!(data && ['admin', 'viewer', 'leader'].includes(data.role) && data.active !== false && (!data.email || data.email === email));
    if (allowed && !nameChecked && !snap.metadata.fromCache) { nameChecked = true; void fillGoogleName(); }
    applyAdminState(allowed, allowed ? email : '', true, allowed && data.role === 'viewer', allowed && data.role !== 'admin' ? clcLeadInfo(data) : null);
  }, err => {
    console.warn('無法驗證管理員權限：', err);
    if (window.auth.currentUser?.uid === user.uid) { clcSetSiteUser({ email }); applyAdminState(false, ''); }
  });
}, err => {
  console.error('SR Firebase 登入狀態錯誤:', err);
  applyAdminState(false, '');
});

// Logo：一般使用者單擊立即回首頁；Superuser 第一下先等 280ms，
// 若期間再點一下即視為雙擊並開啟站台選單（不依賴 dblclick 事件，手機雙點也可用）。
let clcLogoClickTimer = null;
let clcLogoPressTimer = null;
let clcLogoLongPressed = false;
let clcLogoPressStart = null;
// 只有在 DX 網域下瀏覽時才提供總控台的站台切換。
const clcCanSwitchSites = location.hostname === 'clc-dx04.pages.dev';
function clcShowSiteSwitcher(toggle) {
  if (!clcCanSwitchSites) return;
  const switcher = document.getElementById('siteSwitcher');
  if (!switcher) return;
  if (toggle) switcher.classList.toggle('hidden'); else switcher.classList.remove('hidden');
  const admin = document.getElementById('adminDropdown');
  if (admin) admin.classList.add('hidden');
}
function handleLogoClick(e) {
  const switcher = document.getElementById('siteSwitcher');
  if (!clcCanSwitchSites || !window.isSuperuser || !switcher) return; // 獨立站的 Logo 直接回本站首頁
  e.preventDefault();
  if (clcLogoLongPressed) { clcLogoLongPressed = false; return; } // 長按已開啟選單，放開時不再回首頁
  const href = e.currentTarget.getAttribute('href');
  if (clcLogoClickTimer) {
    clearTimeout(clcLogoClickTimer);
    clcLogoClickTimer = null;
    clcShowSiteSwitcher(true);
    return;
  }
  clcLogoClickTimer = setTimeout(() => {
    clcLogoClickTimer = null;
    window.location.href = href;
  }, 350);
}
// 長按 Logo（手機）也開啟站台選單，僅 Superuser。
function clcCancelLogoPress() {
  if (clcLogoPressTimer) { clearTimeout(clcLogoPressTimer); clcLogoPressTimer = null; }
}
document.addEventListener('pointerdown', function(e) {
  const link = e.target.closest && e.target.closest('#clcLogoLink');
  if (!link || !clcCanSwitchSites || !window.isSuperuser) return;
  if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return; // 電腦用右鍵開選單，滑鼠按住不跳
  clcLogoLongPressed = false;
  clcCancelLogoPress();
  clcLogoPressStart = { x: e.clientX, y: e.clientY };
  clcLogoPressTimer = setTimeout(() => {
    clcLogoPressTimer = null;
    clcLogoLongPressed = true;
    if (clcLogoClickTimer) { clearTimeout(clcLogoClickTimer); clcLogoClickTimer = null; }
    clcShowSiteSwitcher(false);
  }, 450);
});
document.addEventListener('pointermove', function(e) {
  if (clcLogoPressTimer && clcLogoPressStart &&
      Math.abs(e.clientX - clcLogoPressStart.x) + Math.abs(e.clientY - clcLogoPressStart.y) > 10) clcCancelLogoPress();
});
document.addEventListener('pointerup', clcCancelLogoPress);
document.addEventListener('pointercancel', clcCancelLogoPress);
document.addEventListener('contextmenu', function(e) {
  const link = e.target.closest && e.target.closest('#clcLogoLink');
  if (!link) return;
  // 手機長按時不要跳出系統的連結選單。
  if (clcLogoPressTimer || clcLogoLongPressed) { e.preventDefault(); return; }
  // 電腦：右鍵開站台選單（同手機長按）
  if (!clcCanSwitchSites || !window.isSuperuser) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (clcLogoClickTimer) { clearTimeout(clcLogoClickTimer); clcLogoClickTimer = null; }
  clcShowSiteSwitcher(false);
});

function toggleAdminDropdown() {
  if (window.clcGuestView) { if (confirm('結束檢視模式，回到原本的登入身分？')) window.clcExitGuestView(); return; }
  if (window.canViewAdmin) {
    const dropdown = document.getElementById('adminDropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
  } else {
    triggerAdminLogin();
  }
}

async function triggerAdminLogin() {
  if (window.clcGuestView) { window.clcExitGuestView(); return; }
  if (!window.auth) {
    alert('Firebase 初始化失敗，請重新整理頁面或檢查 header.js 的 Firebase 設定。');
    return;
  }
  const provider = new firebase.auth.GoogleAuthProvider();
  try {
    const result = await window.auth.signInWithPopup(provider);
    const email = result.user.email.toLowerCase();

    const loginRole = await window.clcGetAdminRole(result.user);
    if (loginRole) {
      // 範圍（牧區／小組）由 onSnapshot 即時帶入；這裡先開放進入。
      const last = window.__clcLastAdminState;
      const lead = (last && last.email === email && last.lead) || (loginRole === 'leader' ? { role: 'leader', groups: [], districts: [], scopeGroups: [] } : null);
      applyAdminState(true, email, true, loginRole === 'viewer', lead);
      await result.user.getIdToken(true);
      const who = result.user.displayName || email;
      alert(loginRole === 'leader' ? `歡迎，${who}！可以查看與編輯你負責的小組。` : loginRole === 'viewer' ? `歡迎，${who}！目前為唯讀檢視權限。` : `歡迎回來，管理員 ${who}！`);
    } else {
      // 會員（member）：保持登入，只是不能進後台；其他人看申請狀態（規格〈02〉5-3）
      const [m, r] = await Promise.all([
        window.db.collection('admin_users').doc(email).get().catch(() => null),
        window.db.collection('access_requests').doc(email).get().catch(() => null)
      ]);
      const md = m && m.exists ? m.data() : null;
      if (md && md.role === 'member' && md.active !== false) { alert(`歡迎，${result.user.displayName || email}！`); return; }
      await window.auth.signOut();
      applyAdminState(false, "");
      alert(r && r.exists && r.data().status === 'pending' ? '審核中，請等候確認。' : `帳號【${email}】還沒有加入，請聯絡你的小組長，用小組的邀請連結加入。`);
    }
  } catch (error) {
    console.error("登入錯誤:", error);
    // 使用者自行關閉登入視窗不用提示；其他錯誤避免讓按鈕看起來「沒有反應」。
    if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error?.code)) {
      const code = error?.code || 'unknown';
      const hint = {
        'auth/unauthorized-domain': '此網域尚未加入 Firebase 的 Authorized domains（Authentication → Settings → Authorized domains），請加入 ' + location.hostname,
        'auth/operation-not-allowed': 'Firebase 尚未啟用 Google 登入（Authentication → Sign-in method → Google → Enable）。',
        'auth/popup-blocked': '瀏覽器擋住了登入彈出視窗，請允許彈出視窗後再試。',
        'auth/network-request-failed': '網路連線失敗，請稍後再試。',
        'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase apiKey 無效，請檢查 header.js 的設定。'
      }[code] || '請確認網路連線與瀏覽器是否允許 Google 登入彈出視窗。';
      alert('管理員登入未完成。\n\n原因：' + hint + '\n（錯誤代碼：' + code + '）');
    }
  }
}

async function handleAdminLogout() {
  if (confirm("確定要登出管理員身分嗎？")) {
    await window.auth.signOut();
    applyAdminState(false, "");
  }
}

document.addEventListener('click', function(e) {
  const btn = document.getElementById('adminLoginBtn');
  const dropdown = document.getElementById('adminDropdown');
  if (btn && dropdown && !btn.contains(e.target) && !dropdown.contains(e.target)) {
    dropdown.classList.add('hidden');
  }
  const logoWrap = document.getElementById('clcLogoWrap');
  const switcher = document.getElementById('siteSwitcher');
  if (logoWrap && switcher && !logoWrap.contains(e.target)) {
    switcher.classList.add('hidden');
  }
});

document.addEventListener('DOMContentLoaded', () => {
  renderHeaderComponent();
  // 登入狀態若比 Header 渲染更早回來，渲染後重新套用一次（不再發出事件）。
  const last = window.__clcLastAdminState;
  if (last && last.active) applyAdminState(true, last.email, false, last.viewer, last.lead);
});

// ---------- 長按 Header（電腦按右鍵）：複製網址、在新視窗開啟（DX04、YA、SR 三站相同） ----------
// Logo、按鈕、選單上不會跳出（維持原本功能）。DX04 裡開啟的外部網站，用的是那個網站自己的網址。
(function () {
  if (window.clcHeaderMenuInstalled) return;
  window.clcHeaderMenuInstalled = true;
  const EXCLUDE = '#clcLogoWrap, a, button, input, select, textarea, label, #adminDropdown, #siteSwitcher, #clcLoginPrompt';
  const LONG_PRESS = 550;
  const st = document.createElement('style');
  st.textContent = `
    #clc-header { -webkit-touch-callout:none; -webkit-user-select:none; user-select:none; }
    .clc-hmenu { position:fixed; z-index:2147483600; width:280px; max-width:calc(100vw - 16px); padding:4px; border-radius:8px; background:#fff; color:#1a1a1a; border:1px solid rgba(0,0,0,.12); box-shadow:0 8px 24px rgba(0,0,0,.18); font:14px/20px "Segoe UI",Arial,sans-serif; }
    html.dark .clc-hmenu { background:#2c2c2c; color:#fff; border-color:rgba(255,255,255,.1); box-shadow:0 8px 24px rgba(0,0,0,.5); }
    .clc-hmenu button { display:block; width:100%; padding:6px 12px; border:0; border-radius:4px; background:transparent; color:inherit; font:inherit; text-align:left; cursor:default; }
    .clc-hmenu button:hover, .clc-hmenu button:focus-visible { background:rgba(0,0,0,.06); outline:none; }
    .clc-hmenu .clc-hmenu-copy { display:flex; align-items:center; gap:12px; }
    .clc-hmenu .clc-hmenu-copy > span:first-child { flex:none; }
    .clc-hmenu .clc-hmenu-url { flex:1; min-width:0; overflow:hidden; white-space:nowrap; font-size:12px; opacity:.55; }
    .clc-hmenu .clc-hmenu-url.is-run { -webkit-mask-image:linear-gradient(90deg,transparent,#000 10px,#000 calc(100% - 10px),transparent); mask-image:linear-gradient(90deg,transparent,#000 10px,#000 calc(100% - 10px),transparent); }
    .clc-hmenu .clc-hmenu-url > span { display:inline-block; }
    .clc-hmenu .clc-hmenu-url.is-run > span { animation:clc-hmenuMarq linear infinite; }
    .clc-hmenu .clc-hmenu-url.is-run > span > span { padding-right:3em; }
    @keyframes clc-hmenuMarq { from { transform:translateX(0); } to { transform:translateX(-50%); } }
    @media (prefers-reduced-motion: reduce) { .clc-hmenu .clc-hmenu-url.is-run > span { animation:none; } }
    html.dark .clc-hmenu button:hover, html.dark .clc-hmenu button:focus-visible { background:rgba(255,255,255,.08); }
    .clc-hmenu-toast { position:fixed; left:50%; top:60px; transform:translateX(-50%); z-index:2147483600; padding:6px 14px; border-radius:6px; background:#2c2c2c; color:#fff; font:13px/18px "Segoe UI",Arial,sans-serif; box-shadow:0 6px 18px rgba(0,0,0,.3); pointer-events:none; }
  `;

  (document.head || document.documentElement).appendChild(st);

  // 目前這一頁「原本網站」的網址：DX04 裡的外部網站取內嵌網站的網址，其他直接用這一頁。
  function pageUrl() {
    const frame = document.getElementById('appFrame');
    if (frame && !frame.classList.contains('hidden') && (frame.dataset.src || frame.getAttribute('src'))) {
      try { const href = frame.contentWindow.location.href; if (href && href !== 'about:blank') return href; } catch (_) {}
      return new URL(frame.dataset.src || frame.getAttribute('src'), location.href).href;
    }
    return location.href;
  }
  // 右鍵選單的網址使用各站自己的網域，並保留頁面路徑、查詢和錨點。
  const ORIGINAL_HOSTS = {
    lf: 'https://linfamily.pages.dev',
    ya: 'https://clc-ya-portal.pages.dev',
    sr: 'https://clc-sr-portal.pages.dev'
  };
  const DX_HOST = 'clc-dx04.pages.dev';
  function originalUrl(href) {
    const u = new URL(href, location.href);
    const site = u.hostname === DX_HOST && u.pathname.match(/^\/(lf|ya|sr)(\/.*)?$/i);
    if (site || u.hostname === DX_HOST || Object.values(ORIGINAL_HOSTS).includes(u.origin)) {
      // 分享的連結不帶 LF App 的返回狀態。
      if (u.searchParams.has('lfhome')) u.searchParams.delete('lfhome');
    }
    if (site) return ORIGINAL_HOSTS[site[1].toLowerCase()] + (site[2] || '/') + u.search + u.hash;
    return u.href;
  }
  let menu = null, toastTimer = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function toast(msg) {
    document.querySelectorAll('.clc-hmenu-toast').forEach(el => el.remove());
    const t = document.createElement('div');
    t.className = 'clc-hmenu-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 1800);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (_) { return false; }
  }
  function openWindow(url) {
    const w = Math.min(1280, (screen.availWidth || 1280) - 40), h = Math.min(900, (screen.availHeight || 900) - 60);
    const left = Math.max(0, ((screen.availWidth || w) - w) / 2), top = Math.max(0, ((screen.availHeight || h) - h) / 2);
    const win = window.open(url, '_blank', `popup,width=${w},height=${h},left=${left},top=${top}`);
    if (win) { try { win.opener = null; } catch (_) {} }
    else toast('Pop-up blocked');
  }
  // 「Copy link」後面顯示這一頁的網址；太長時像跑馬灯一樣流過去（選單大小固定）。
  function urlMarquee(box, url) {
    const v = box.querySelector('.clc-hmenu-url'); if (!v) return;
    const text = url.replace(/^https?:\/\//, ''), inner = document.createElement('span'), a = document.createElement('span');
    a.textContent = text; inner.append(a); v.replaceChildren(inner);
    if (inner.scrollWidth <= v.clientWidth) return;
    const b = document.createElement('span'); b.textContent = text; b.setAttribute('aria-hidden', 'true');
    inner.append(b); v.classList.add('is-run');
    inner.style.animationDuration = Math.max(6, text.length * 0.22) + 's';
  }
  function showMenu(x, y) {
    closeMenu();
    const link = originalUrl(pageUrl());
    menu = document.createElement('div');
    menu.className = 'clc-hmenu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = '<button type="button" role="menuitem" data-act="copy" class="clc-hmenu-copy"><span>Copy link</span><span class="clc-hmenu-url"></span></button><button type="button" role="menuitem" data-act="open">Open in new window</button>';
    menu.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      closeMenu();
      if (b.dataset.act === 'copy') toast(await copyText(link) ? 'Link copied' : 'Couldn\'t copy link');
      else openWindow(link);
    });
    document.body.appendChild(menu);
    urlMarquee(menu, link);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    menu.querySelector('button').focus({ preventScroll: true });
    if (navigator.vibrate) navigator.vibrate(10);
  }
  const inHeader = t => t && t.closest && t.closest('#clc-header') && !t.closest(EXCLUDE);

  // 電腦：右鍵
  document.addEventListener('contextmenu', e => {
    if (!inHeader(e.target)) return;
    e.preventDefault();
    showMenu(e.clientX, e.clientY);
  });
  // 手機：長按
  let press = null, suppressClickUntil = 0;
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !inHeader(e.target)) return;
    const t = e.touches[0];
    press = { x: t.clientX, y: t.clientY, timer: setTimeout(() => { if (!press) return; suppressClickUntil = Date.now() + 700; showMenu(press.x, press.y + 12); press = null; }, LONG_PRESS) };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!press) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) { clearTimeout(press.timer); press = null; }
  }, { passive: true });
  ['touchend', 'touchcancel'].forEach(type => document.addEventListener(type, () => { if (press) { clearTimeout(press.timer); press = null; } }, { passive: true }));
  document.addEventListener('click', e => { if (Date.now() < suppressClickUntil && !(menu && menu.contains(e.target))) { e.preventDefault(); e.stopPropagation(); } }, true);
  // 關閉：點旁邊、Esc、捲動、縮放視窗
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('scroll', closeMenu, { passive: true });
  window.addEventListener('resize', closeMenu);
})();
