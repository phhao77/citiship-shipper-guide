
function retakeExam() {
  currentExamSession = null;
  currentExamAnswers = {};
  const user = getUser();
  if (user) {
    delete user.exam_answers;
    delete user.exam_session;
    setUser(user);
  }
  location.hash = '#/exam';
}
window.retakeExam = retakeExam;

// Helper gọi API nội bộ (Cloudflare Pages Functions) và chống XSS
function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

// Quản lý User State trong LocalStorage
const USER_KEY = 'citiship_user';
const CONFIRM_KEY = 'citiship_confirmed_pages';

function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch (e) {
    return null;
  }
}

function setUser(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function getLocalConfirmed() {
  try {
    return JSON.parse(localStorage.getItem(CONFIRM_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function setLocalConfirmed(map) {
  localStorage.setItem(CONFIRM_KEY, JSON.stringify(map));
}

// Map pageId trong web sang tên cột trong Supabase
const PAGE_COL_MAP = {
  'chinh-sach': 'chinh_sach',
  'quy-dinh': 'quy_dinh',
  'trung-thuc': 'trung_thuc',
  'quy-trinh': 'quy_trinh',
  'huong-dan-app': 'huong_dan_app',
  'tai-khoan': 'tai_khoan',
  'lenh-telegram': 'lenh_telegram',
  'ho-tro': 'ho_tro',
  'van-hoa-hop-tac': 'van_hoa_hop_tac'
};

const TOTAL_PAGES = Object.keys(PAGE_COL_MAP).length;

const EXAM_HISTORY_KEY = 'citiship_last_exam_ids';
const EXAM_SIZE = (typeof EXAM_CONFIG !== 'undefined' && EXAM_CONFIG.totalPerSession) ? EXAM_CONFIG.totalPerSession : 25;
const EXAM_RED_COUNT = (typeof EXAM_CONFIG !== 'undefined' && EXAM_CONFIG.redPerSession) ? EXAM_CONFIG.redPerSession : 8;
const EXAM_PASS_RATIO = (typeof EXAM_CONFIG !== 'undefined' && EXAM_CONFIG.passRatio) ? EXAM_CONFIG.passRatio : 0.85;
const ROAD_TEST_URL = 'https://chayshipcantho.com/test-duong/';

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getLastExamIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(EXAM_HISTORY_KEY));
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    return [];
  }
}

function saveLastExamIds(ids) {
  try {
    localStorage.setItem(EXAM_HISTORY_KEY, JSON.stringify(ids));
  } catch (e) {}
}

function getExamPassedFlag(item) {
  if (!item) return false;
  if (item.exam_status === 'passed') return true;
  if (item.exam_status === 'failed') return false;
  const total = getExamTotalForItem(item);
  return typeof item.exam_score === 'number' && item.exam_score >= Math.ceil(total * EXAM_PASS_RATIO);
}

function getExamTotalForItem(item) {
  if (item && typeof item.exam_total === 'number' && item.exam_total >= 15) return item.exam_total;
  if (item && typeof item.status === 'string') {
    const m = item.status.match(/(?:ĐẬU|RỚT)\s+TEST\s*\(\s*\d+\s*\/\s*(\d+)\s*\)/i);
    if (m) {
      const denom = parseInt(m[1], 10);
      if (denom >= 15) return denom;
    }
  }
  return EXAM_SIZE;
}

function countConfirmedPages(map) {
  if (!map || typeof map !== 'object') return 0;
  return Object.keys(PAGE_COL_MAP).filter(pId => Boolean(map[pId])).length;
}

function countItemConfirmed(item) {
  if (!item || typeof item !== 'object') return 0;
  return Object.values(PAGE_COL_MAP).filter(col => Boolean(item[col])).length;
}

const app = document.getElementById('app');
const loginModal = document.getElementById('login-modal');
const userInfoEl = document.getElementById('user-info');

// Quản lý Chế độ Giao diện Dark Mode / Light Mode
const THEME_KEY = 'citiship_theme';

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const shouldDark = saved === 'dark' || (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark-mode', shouldDark);
  document.body.classList.toggle('dark-mode', shouldDark);
}

function isDarkMode() {
  return document.body.classList.contains('dark-mode');
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-mode');
  document.documentElement.classList.toggle('dark-mode', isDark);
  localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  renderUserPill();
}

// Khởi chạy kiểm tra Dark Mode ngay
initTheme();

// Helper kiểm tra nhóm vai trò Shipper
function isShipperRole(role) {
  return role === 'shipper' || role === 'shipper_cu' || role === 'shipper_moi';
}

function getRoleInfo(role) {
  if (role === 'tongdai') {
    return { name: 'Tổng đài', cls: 'role-td' };
  }
  if (role === 'shipper_moi') {
    return { name: 'Shipper Mới', cls: 'role-sp-moi' };
  }
  return { name: 'Đang chạy', cls: 'role-sp' };
}

// Hiển thị pill thông tin user trên topbar
function renderUserPill() {
  const user = getUser();
  const themeBtn = `<button class="btn-theme-toggle" id="theme-toggle" title="Đổi chế độ Sáng / Tối" onclick="toggleTheme()">${isDarkMode() ? '☀️' : '🌙'}</button>`;
  const adminBtn = `<a href="#admin" class="btn-topbar-admin" title="Vào trang quản trị"><span class="admin-ico">📊</span><span class="admin-label">Quản trị</span></a>`;

  if (!user) {
    userInfoEl.innerHTML = `
      ${themeBtn}
      ${adminBtn}
      <button class="btn-login-pill" onclick="showLoginModal()">Đăng nhập</button>
    `;
    return;
  }

  const roleInfo = getRoleInfo(user.role);
  userInfoEl.innerHTML = `
    ${themeBtn}
    ${adminBtn}
    <span class="pill-name">${escapeHtml(user.name)}</span>
    <span class="pill-role ${roleInfo.cls}">${roleInfo.name}</span>
    <button class="btn-logout" title="Đổi thông tin" onclick="logoutUser()">Đổi</button>
  `;
}

function logoutUser() {
  if (confirm('Bạn có muốn đổi thông tin người xem?')) {
    localStorage.removeItem(USER_KEY);
    showLoginModal();
    renderUserPill();
    renderHome();
  }
}

// Modal Đăng nhập / Nhập thông tin bắt buộc với 3 Role
function showLoginModal() {
  loginModal.style.display = 'flex';
  loginModal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <img src="images/citiship-logo.png" alt="Logo" class="modal-logo">
        <h2>Thông tin Người xem</h2>
        <p>Vui lòng chọn đúng vai trò trước khi đọc nội quy & quy trình</p>
      </div>
      <form id="login-form" onsubmit="handleLoginSubmit(event)">
        <div class="form-group">
          <label>Vai trò của bạn:</label>
          <div class="role-selector role-selector-3">
            <label class="role-opt">
              <input type="radio" name="role" value="shipper_cu" checked onchange="togglePhoneReq(true)">
              <span>🚚 Shipper đang chạy</span>
            </label>
            <label class="role-opt">
              <input type="radio" name="role" value="shipper_moi" onchange="togglePhoneReq(true)">
              <span>🔰 Shipper mới / Thử việc</span>
            </label>
            <label class="role-opt">
              <input type="radio" name="role" value="tongdai" onchange="togglePhoneReq(false)">
              <span>🎧 Tổng đài viên</span>
            </label>
          </div>
        </div>

        <div class="form-group">
          <label for="user-name">Họ và Tên của bạn:</label>
          <input type="text" id="user-name" required placeholder="Ví dụ: Nguyễn Văn A" autocomplete="name">
        </div>

        <div class="form-group" id="phone-group">
          <label for="user-phone">Số điện thoại (dùng chạy app):</label>
          <input type="tel" id="user-phone" required placeholder="Ví dụ: 0912345678" pattern="[0-9]{9,11}" autocomplete="tel">
          <small class="form-hint">Dùng để lưu tiến độ training và làm bài test</small>
        </div>

        <button type="submit" class="btn-submit" id="btn-save-user">Bắt đầu ngay</button>
      </form>
    </div>
  `;
}

function togglePhoneReq(isShipper) {
  const phoneGroup = document.getElementById('phone-group');
  const phoneInput = document.getElementById('user-phone');
  if (phoneGroup && phoneInput) {
    if (isShipper) {
      phoneGroup.style.display = 'block';
      phoneInput.required = true;
    } else {
      phoneGroup.style.display = 'none';
      phoneInput.required = false;
    }
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('user-name').value.trim();
  const role = document.querySelector('input[name="role"]:checked').value;
  const isShip = isShipperRole(role);
  const phone = isShip ? document.getElementById('user-phone').value.trim() : '0000000000';

  if (!name) return alert('Vui lòng nhập Họ và Tên!');
  if (isShip && (!phone || phone.length < 9)) {
    return alert('Vui lòng nhập số điện thoại hợp lệ!');
  }

  const btn = document.getElementById('btn-save-user');
  btn.disabled = true;
  btn.innerText = 'Đang lưu...';

  const user = { name, phone, role };
  setUser(user);

  // Nếu là Shipper, đồng bộ hoặc khởi tạo qua API máy chủ
  if (isShip) {
    try {
      const { ok, data: result } = await apiJson('/api/shipper/sync', {
        method: 'POST',
        body: JSON.stringify({ name, phone, role })
      });

      if (ok && result && result.record) {
        const record = result.record;
        // Đồng bộ các mục đã tick từ máy chủ về máy
        const confirmed = {};
        for (const [pId, col] of Object.entries(PAGE_COL_MAP)) {
          if (record[col]) confirmed[pId] = true;
        }
        setLocalConfirmed(confirmed);

        // Đồng bộ điểm thi nếu đã có
        if (record.status) {
          user.status = record.status;
        }
        if (record.exam_score !== undefined && record.exam_score !== null) {
          user.exam_score = record.exam_score;
          user.exam_status = record.exam_status;
        }

        // Khóa vai trò nếu tài khoản đang là Shipper Mới chưa hoàn thành test
        if (result.roleLocked) {
          user.role = 'shipper_moi';
          alert('Tài khoản của bạn đang ở vai trò Shipper Mới và cần hoàn thành bài test trước khi chuyển sang Đang chạy.');
        }

        setUser(user);
      }
    } catch (err) {
      console.warn('Lỗi kết nối máy chủ:', err);
    }
  }

  loginModal.style.display = 'none';
  renderUserPill();
  route();
}

// Bấm nút Xác nhận đã đọc & hiểu rõ
async function confirmPage(pageId) {
  const user = getUser();
  if (!user || !isShipperRole(user.role)) return;

  const btn = document.getElementById('btn-confirm-' + pageId);
  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Đang ghi nhận...';
  }

  // 1. Lưu local
  const confirmed = getLocalConfirmed();
  confirmed[pageId] = true;
  setLocalConfirmed(confirmed);

  const count = countConfirmedPages(confirmed);

  // 2. Đồng bộ qua API máy chủ
  try {
    await apiJson('/api/shipper/confirm', {
      method: 'POST',
      body: JSON.stringify({
        phone: user.phone,
        name: user.name,
        role: user.role,
        pageId,
        confirmedPages: Object.keys(confirmed)
      })
    });
  } catch (err) {
    console.warn('Không thể gửi xác nhận lên máy chủ:', err);
  }

  if (user.role === 'shipper_moi' && count === TOTAL_PAGES) {
    alert(`🎉 Chúc mừng bạn đã hoàn thành training ${TOTAL_PAGES}/${TOTAL_PAGES} mục nội quy!\nHệ thống sẽ mở khóa và chuyển bạn đến Làm bài test kiến thức (${EXAM_SIZE} câu ngẫu nhiên).`);
    location.hash = '#/exam';
  } else {
    alert('Đã ghi nhận bạn hiểu rõ quy định này! Cảm ơn bạn.');
    location.hash = '#/';
  }
}

// Trang Quản Trị / Báo Cáo (#/admin)
async function renderAdmin() {
  document.title = 'Quản trị - Theo dõi xác nhận Shipper | Citiship';

  app.innerHTML = `
    <div class="admin-auth-box">
      <div class="spinner" style="margin: 0 auto 12px;"></div>
      <p class="auth-subtitle">Đang kiểm tra phiên quản trị...</p>
    </div>
  `;

  let session = { authenticated: false, configured: true };
  let sessionError = '';
  try {
    const { ok, data } = await apiJson('/api/admin/session', { method: 'GET' });
    if (ok && data) {
      session = data;
    } else {
      sessionError = (data && data.error) || 'Không thể kiểm tra phiên quản trị từ máy chủ.';
    }
  } catch (err) {
    sessionError = 'Không thể kết nối máy chủ xác thực.';
  }

  if (!session.authenticated) {
    const configNotice = session.configured === false
      ? '<p style="color: #dc2626; font-size: 13px; margin: 0 0 12px; line-height: 1.5;">Máy chủ chưa cấu hình biến môi trường <b>ADMIN_PIN</b> trên Cloudflare Pages.</p>'
      : (sessionError ? `<p style="color: #dc2626; font-size: 13px; margin: 0 0 12px; line-height: 1.5;">${escapeHtml(sessionError)}</p>` : '');
    app.innerHTML = `
      <div class="admin-auth-box">
        <div class="auth-icon-circle">🔒</div>
        <h2>Khu Vực Quản Trị</h2>
        <p class="auth-subtitle">Vui lòng nhập mã PIN quản lý để truy cập báo cáo xác nhận:</p>
        ${configNotice}
        <form onsubmit="handleAdminAuth(event)">
          <div class="pin-input-wrap">
            <input type="password" id="admin-pin-input" placeholder="••••" maxlength="32" autocomplete="current-password" autofocus required>
          </div>
          <div id="admin-auth-error" style="color: #dc2626; font-size: 13px; margin: -6px 0 12px; min-height: 18px;"></div>
          <button type="submit" id="btn-admin-login" class="btn-admin-primary">Mở bảng dữ liệu →</button>
        </form>
        <a class="auth-back-link" href="#/">← Quay về trang chủ</a>
      </div>
    `;
    return;
  }

  app.innerHTML = `
    <div class="admin-header">
      <div class="admin-top-nav">
        <a class="admin-back-btn" href="#/">← Về trang chủ</a>
        <div class="admin-actions">
          <button class="btn-admin-action" onclick="loadAdminData()" title="Làm mới dữ liệu">🔄 Làm mới</button>
          <button class="btn-admin-action btn-export" onclick="exportToCSV()" title="Tải file Excel/CSV">📥 Xuất Excel</button>
          <button class="btn-admin-action btn-lock" onclick="logoutAdmin()" title="Khóa quản trị">🔒 Khóa PIN</button>
        </div>
      </div>

      <div class="admin-title-row">
        <div>
          <h1>📊 Bảng Điều Hành & Theo Dõi Shipper</h1>
          <p class="intro">Dữ liệu thời gian thực được bảo vệ và đồng bộ qua máy chủ Citiship.</p>
        </div>
      </div>

      <!-- Khối thống kê KPI -->
      <div id="admin-stats-container"></div>
      
      <!-- Thanh công cụ tìm kiếm và bộ lọc -->
      <div class="admin-filter-bar">
        <div class="search-input-wrap">
          <span class="search-icon">🔍</span>
          <input type="text" id="admin-search" placeholder="Tìm theo tên hoặc số điện thoại..." oninput="filterAdminTable()">
        </div>
        <div class="filter-select-wrap">
          <select id="admin-status-filter" onchange="filterAdminTable()">
            <option value="all">Tất cả đối tác</option>
            <option value="done">Đã đọc đủ ${TOTAL_PAGES}/${TOTAL_PAGES}</option>
            <option value="reading">Đang đọc dở (&lt; ${TOTAL_PAGES}/${TOTAL_PAGES})</option>
            <option value="moi">🔰 Shipper Mới</option>
            <option value="cu">🚚 Shipper Đang chạy</option>
            <option value="exam_pass">🏆 Đã Đậu Bài Test</option>
            <option value="exam_pending">⚠️ Shipper Mới chưa test/rớt</option>
          </select>
        </div>
        <div class="admin-result-count" id="admin-result-count">Đang tải...</div>
      </div>
    </div>

    <div id="admin-table-container" class="admin-table-wrap">
      <div class="admin-loading-state">
        <div class="spinner"></div>
        <p>Đang tải dữ liệu...</p>
      </div>
    </div>
  `;

  loadAdminData();
}

async function handleAdminAuth(e) {
  e.preventDefault();
  const input = document.getElementById('admin-pin-input');
  const errorEl = document.getElementById('admin-auth-error');
  const btn = document.getElementById('btn-admin-login');
  const inputPin = input ? input.value.trim() : '';
  if (!inputPin) return;

  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Đang kiểm tra...';
  }
  if (errorEl) errorEl.textContent = '';

  try {
    const { ok, data } = await apiJson('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ pin: inputPin })
    });

    if (ok && data && data.ok) {
      renderAdmin();
      return;
    }

    const msg = (data && data.error) || 'Mã PIN không chính xác! Vui lòng thử lại.';
    if (errorEl) {
      errorEl.textContent = msg;
    } else {
      alert(msg);
    }
    if (input) {
      input.value = '';
      input.focus();
    }
  } catch (err) {
    const msg = 'Không thể kết nối máy chủ xác thực. Vui lòng thử lại.';
    if (errorEl) errorEl.textContent = msg;
    else alert(msg);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Mở bảng dữ liệu →';
    }
  }
}

async function logoutAdmin() {
  if (!confirm('Bạn có muốn khóa trang quản trị không?')) return;
  try {
    await apiJson('/api/admin/logout', { method: 'POST' });
  } catch (err) {
    console.warn('Lỗi đăng xuất quản trị:', err);
  }
  cachedAdminList = [];
  renderAdmin();
}

let cachedAdminList = [];

function renderAdminStats(list) {
  const statsContainer = document.getElementById('admin-stats-container');
  if (!statsContainer) return;

  const total = list.length;
  const completed = list.filter(item => countItemConfirmed(item) === TOTAL_PAGES).length;
  const shipperMoiCount = list.filter(item => item.role === 'shipper_moi').length;
  const examPassedCount = list.filter(item => getExamPassedFlag(item)).length;

  statsContainer.innerHTML = `
    <div class="admin-stats-grid">
      <div class="stat-card">
        <div class="stat-icon-wrap stat-blue">👥</div>
        <div class="stat-content">
          <div class="stat-num">${total}</div>
          <div class="stat-lbl">Tổng Shipper</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon-wrap stat-green">✅</div>
        <div class="stat-content">
          <div class="stat-num">${completed}</div>
          <div class="stat-lbl">Đã đọc đủ (${TOTAL_PAGES}/${TOTAL_PAGES})</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon-wrap stat-orange">🔰</div>
        <div class="stat-content">
          <div class="stat-num">${shipperMoiCount}</div>
          <div class="stat-lbl">Shipper Mới</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon-wrap stat-purple">🏆</div>
        <div class="stat-content">
          <div class="stat-num">${examPassedCount}</div>
          <div class="stat-lbl">Đã Đậu Bài Test</div>
        </div>
      </div>
    </div>
  `;
}

async function loadAdminData() {
  const container = document.getElementById('admin-table-container');
  if (!container) return;

  try {
    const { ok, status, data } = await apiJson('/api/admin/shippers', { method: 'GET' });
    if (status === 401) {
      renderAdmin();
      return;
    }
    if (!ok) {
      throw new Error((data && data.error) || `Lỗi máy chủ HTTP ${status}`);
    }

    cachedAdminList = (data && Array.isArray(data.data)) ? data.data : [];
    renderAdminStats(cachedAdminList);
    filterAdminTable();
  } catch (err) {
    container.innerHTML = `<div class="admin-empty-state"><p style="color: #ef4444;">Lỗi tải dữ liệu: ${escapeHtml(err.message)}</p></div>`;
  }
}

function renderAdminTable(list) {
  const container = document.getElementById('admin-table-container');
  const countEl = document.getElementById('admin-result-count');
  if (countEl) {
    countEl.innerHTML = `Hiển thị: <b>${list.length}</b> / ${cachedAdminList.length} đối tác`;
  }
  if (!container) return;

  if (list.length === 0) {
    container.innerHTML = `
      <div class="admin-empty-state">
        <div class="empty-icon">🔍</div>
        <p>Không tìm thấy shipper nào phù hợp với bộ lọc.</p>
      </div>
    `;
    return;
  }

  const rows = list.map((item, idx) => {
    const countDone = countItemConfirmed(item);
    const isCompleted = countDone === TOTAL_PAGES;
    const statusBadge = isCompleted 
      ? `<span class="badge-done"><span class="badge-dot"></span>Hoàn thành</span>` 
      : `<span class="badge-reading"><span class="badge-dot"></span>${escapeHtml(item.status || `${countDone}/${TOTAL_PAGES}`)}</span>`;

    const d = item.updated_at ? new Date(item.updated_at) : null;
    const timeStr = d ? `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')} · ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}` : '-';

    const tick = (val) => val 
      ? `<span class="chk-cell chk-on" title="Đã xác nhận">✓</span>` 
      : `<span class="chk-cell chk-off" title="Chưa đọc">-</span>`;

    const percentDone = Math.round((countDone / TOTAL_PAGES) * 100);

    // Huy hiệu Vai trò
    const isMoi = item.role === 'shipper_moi';
    const roleBadge = isMoi 
      ? `<span class="badge-role-moi">🔰 Shipper Mới</span>` 
      : `<span class="badge-role-cu">🚚 Đang chạy</span>`;

    // Huy hiệu Điểm Bài Test
    let examBadge = '';
    if (isMoi) {
      if (item.exam_score !== undefined && item.exam_score !== null) {
        const isPass = getExamPassedFlag(item);
        const totalQ = getExamTotalForItem(item);
        examBadge = isPass 
          ? `<span class="badge-exam-pass" title="Đạt chuẩn (≥85% &amp; 100% Quy Tắc Đỏ)">ĐẬU (${item.exam_score}/${totalQ})</span>`
          : `<span class="badge-exam-fail" title="Chưa đạt chuẩn (≥85% &amp; 100% Quy Tắc Đỏ)">RỚT (${item.exam_score}/${totalQ})</span>`;
      } else {
        examBadge = `<span class="badge-exam-none">Chưa test</span>`;
      }
    } else {
      examBadge = `<span class="badge-exam-na" title="Shipper cũ miễn test">Miễn test</span>`;
    }

    return `
      <tr>
        <td class="col-stt">${idx + 1}</td>
        <td class="col-name">
          <div class="shipper-name">${escapeHtml(item.name)}</div>
        </td>
        <td class="col-phone"><span class="phone-chip">${escapeHtml(item.phone)}</span></td>
        <td class="col-role">${roleBadge}</td>
        <td class="col-tick">${tick(item.chinh_sach)}</td>
        <td class="col-tick">${tick(item.quy_dinh)}</td>
        <td class="col-tick">${tick(item.trung_thuc)}</td>
        <td class="col-tick">${tick(item.quy_trinh)}</td>
        <td class="col-tick">${tick(item.huong_dan_app)}</td>
        <td class="col-tick">${tick(item.tai_khoan)}</td>
        <td class="col-tick">${tick(item.lenh_telegram)}</td>
        <td class="col-tick">${tick(item.ho_tro)}</td>
        <td class="col-tick">${tick(item.van_hoa_hop_tac)}</td>
        <td class="col-progress">
          <div class="mini-progress-wrap" title="${countDone}/${TOTAL_PAGES} mục">
            <span class="mini-progress-txt">${countDone}/${TOTAL_PAGES}</span>
            <div class="mini-progress-bar"><div class="mini-bar-fill ${countDone === TOTAL_PAGES ? 'fill-full' : ''}" style="width: ${percentDone}%"></div></div>
          </div>
        </td>
        <td class="col-exam">${examBadge}</td>
        <td class="col-status">${statusBadge}</td>
        <td class="col-time">${timeStr}</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th class="col-stt">STT</th>
          <th class="col-name">Họ và Tên</th>
          <th class="col-phone">Số điện thoại</th>
          <th class="col-role">Vai trò</th>
          <th class="col-tick" title="1. Chính sách, chiết khấu">1. CS</th>
          <th class="col-tick" title="2. Quy định">2. QĐ</th>
          <th class="col-tick" title="3. Trung thực & thái độ">3. TĐ</th>
          <th class="col-tick" title="4. Quy trình xử lý đơn">4. QT</th>
          <th class="col-tick" title="5. Hướng dẫn thao tác app">5. HD</th>
          <th class="col-tick" title="6. Tài khoản">6. TK</th>
          <th class="col-tick" title="7. Bảng lệnh">7. BL</th>
          <th class="col-tick" title="8. Hỗ trợ">8. HT</th>
          <th class="col-tick" title="9. Văn hóa hợp tác">9. VH</th>
          <th class="col-progress">Đã đọc</th>
          <th class="col-exam">Bài test</th>
          <th class="col-status">Trạng thái</th>
          <th class="col-time">Cập nhật</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

function filterAdminTable() {
  const q = (document.getElementById('admin-search')?.value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('admin-status-filter')?.value || 'all';

  const filtered = cachedAdminList.filter(item => {
    const matchQ = (item.name && item.name.toLowerCase().includes(q)) || (item.phone && item.phone.includes(q));
    const isCompleted = countItemConfirmed(item) === TOTAL_PAGES;
    const isMoi = item.role === 'shipper_moi';
    const isPassed = getExamPassedFlag(item);

    let matchStatus = true;
    if (statusFilter === 'done') matchStatus = isCompleted;
    if (statusFilter === 'reading') matchStatus = !isCompleted;
    if (statusFilter === 'moi') matchStatus = isMoi;
    if (statusFilter === 'cu') matchStatus = !isMoi;
    if (statusFilter === 'exam_pass') matchStatus = isPassed;
    if (statusFilter === 'exam_pending') matchStatus = isMoi && !isPassed;

    return matchQ && matchStatus;
  });

  renderAdminTable(filtered);
}

// Xuất file CSV mở được bằng Excel
function exportToCSV() {
  if (!cachedAdminList || cachedAdminList.length === 0) return alert('Không có dữ liệu để xuất!');
  
  let csv = '\uFEFF'; // BOM UTF-8 để Excel hiển thị đúng tiếng Việt
  csv += 'STT,Họ và Tên,Số điện thoại,Vai trò,Chính sách,Quy định,Trung thực,Quy trình,Thao tác app,Tài khoản,Bảng lệnh,Hỗ trợ,Văn hóa hợp tác,Tiến độ đọc,Điểm bài test,Trạng thái tổng,Thời gian cập nhật\n';

  cachedAdminList.forEach((item, idx) => {
    const t = (val) => val ? 'Đã hiểu' : 'Chưa';
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const roleTxt = item.role === 'shipper_moi' ? 'Shipper Mới' : 'Shipper Đang chạy';
    let examTxt = 'Miễn test';
    if (item.role === 'shipper_moi') {
      if (item.exam_score !== undefined && item.exam_score !== null) {
        const totalQ = getExamTotalForItem(item);
        examTxt = `${item.exam_score}/${totalQ} (${getExamPassedFlag(item) ? 'ĐẬU' : 'RỚT'})`;
      } else {
        examTxt = 'Chưa test';
      }
    }

    const row = [
      idx + 1,
      csvCell(item.name || ''),
      csvCell(item.phone || ''),
      csvCell(roleTxt),
      t(item.chinh_sach),
      t(item.quy_dinh),
      t(item.trung_thuc),
      t(item.quy_trinh),
      t(item.huong_dan_app),
      t(item.tai_khoan),
      t(item.lenh_telegram),
      t(item.ho_tro),
      t(item.van_hoa_hop_tac),
      `${countItemConfirmed(item)}/${TOTAL_PAGES}`,
      csvCell(examTxt),
      csvCell(item.status || ''),
      csvCell(item.updated_at || '')
    ];
    csv += row.join(',') + '\n';
  });

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `citiship_xac_nhan_noi_quy_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Helper tạo Vector SVG Shipper chạy xe hướng về phía trước (quay mặt sang phải)
function getShipperBikeSvg() {
  return `<svg class="bike-svg" viewBox="0 0 54 34" width="46" height="30" fill="none" xmlns="http://www.w3.org/2000/svg">
    <!-- Khói & luồng gió tốc độ phía sau đuôi xe -->
    <g class="bike-smoke" opacity="0.85">
      <path d="M2 19 H8 M-1 23 H6 M3 26 H7" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="5" cy="23" r="1.5" fill="#cbd5e1" />
    </g>
    <!-- Bánh xe sau (Bên trái) -->
    <circle cx="12" cy="24" r="6.5" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>
    <circle cx="12" cy="24" r="2.5" fill="#cbd5e1"/>
    <!-- Bánh xe trước (Bên phải - hướng chạy tới) -->
    <circle cx="40" cy="24" r="6.5" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>
    <circle cx="40" cy="24" r="2.5" fill="#cbd5e1"/>
    <!-- Khung sườn xe Citiship -->
    <path d="M12 24 L20 20 L31 20 L40 24" stroke="#0a3871" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M24 20 L28 13 L35 13" stroke="#f57c00" stroke-width="2.5" stroke-linecap="round"/>
    <!-- Ghi-đông & Đèn pha chiếu sáng rọi về trước -->
    <path d="M32 13 L36 9" stroke="#334155" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M36 13 L41 14" stroke="#f57c00" stroke-width="3.2" stroke-linecap="round"/>
    <polygon points="42,13 52,9 52,19 42,16" fill="rgba(253, 224, 71, 0.5)"/>
    <!-- Thùng hàng shipper cam phía sau xe -->
    <rect x="8" y="10" width="12" height="11" rx="2.5" fill="#f57c00" stroke="#c2410c" stroke-width="1.2"/>
    <line x1="8" y1="15.5" x2="20" y2="15.5" stroke="#ffffff" stroke-width="1.5"/>
    <!-- Shipper cúi mình lái xe về phía trước -->
    <path d="M20 18 Q25 13 29 13" stroke="#0a3871" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M25 15 L34 12" stroke="#0a3871" stroke-width="2.5" stroke-linecap="round"/>
    <!-- Nón bảo hiểm cam Citiship & kính chắn gió -->
    <circle cx="29" cy="8.5" r="4.8" fill="#ea580c"/>
    <path d="M30.5 7 Q34 8 33 10.5" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

// Tìm kiếm nhanh nội quy (hỗ trợ cả tiếng Việt có dấu & không dấu)
let cachedHomeSearchIndex = null;

function normalizeVi(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function stripHtmlText(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function getHomeSearchIndex() {
  if (cachedHomeSearchIndex) return cachedHomeSearchIndex;
  const items = [];
  for (const page of PAGES) {
    if (Array.isArray(page.steps) && page.steps.length > 0) {
      page.steps.forEach((step, idx) => {
        const plainText = stripHtmlText(step.html);
        items.push({
          pageId: page.id,
          pageIcon: page.icon || '📄',
          pageTitle: page.title || '',
          stepNum: idx + 1,
          stepTitle: step.title || '',
          plainText,
          normTitle: normalizeVi(`${page.title || ''} ${step.title || ''}`),
          normText: normalizeVi(plainText)
        });
      });
    } else if (page.html) {
      const plainText = stripHtmlText(page.html);
      items.push({
        pageId: page.id,
        pageIcon: page.icon || '📄',
        pageTitle: page.title || '',
        stepNum: 1,
        stepTitle: page.title || '',
        plainText,
        normTitle: normalizeVi(page.title || ''),
        normText: normalizeVi(plainText)
      });
    }
  }
  cachedHomeSearchIndex = items;
  return items;
}

function buildSearchSnippet(plainText, firstToken) {
  if (!plainText) return '';
  const norm = normalizeVi(plainText);
  const idx = firstToken ? norm.indexOf(firstToken) : -1;
  if (idx === -1 || plainText.length <= 120) {
    return plainText.length > 120 ? plainText.slice(0, 120).trim() + '...' : plainText;
  }
  const start = Math.max(0, idx - 35);
  const end = Math.min(plainText.length, start + 115);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < plainText.length ? '...' : '';
  return prefix + plainText.slice(start, end).trim() + suffix;
}

function handleHomeSearch(val) {
  const q = String(val || '').trim();
  const grid = document.getElementById('home-grid');
  const resultsEl = document.getElementById('home-search-results');
  const clearBtn = document.getElementById('home-search-clear');
  if (!grid || !resultsEl) return;

  if (!q) {
    grid.style.display = '';
    resultsEl.style.display = 'none';
    resultsEl.innerHTML = '';
    if (clearBtn) clearBtn.style.display = 'none';
    return;
  }

  if (clearBtn) clearBtn.style.display = 'inline-flex';
  grid.style.display = 'none';
  resultsEl.style.display = 'flex';

  const tokens = normalizeVi(q).split(/\s+/).filter(Boolean);
  const matches = getHomeSearchIndex()
    .map(item => {
      const combined = `${item.normTitle} ${item.normText}`;
      const ok = tokens.every(t => combined.includes(t));
      if (!ok) return null;
      const titleHits = tokens.filter(t => item.normTitle.includes(t)).length;
      return { item, score: titleHits * 10 + (item.normTitle.includes(tokens[0]) ? 5 : 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  if (matches.length === 0) {
    resultsEl.innerHTML = `<div class="hs-empty">Không tìm thấy nội dung phù hợp với "<b>${escapeHtml(q)}</b>". Thử từ khóa ngắn hơn (VD: đồng phục, phạt, boom, chiết khấu).</div>`;
    return;
  }

  resultsEl.innerHTML = `
    <div class="hs-count">Tìm thấy <b>${matches.length}</b> mục liên quan</div>
    ${matches.map(({ item }) => {
      const snippet = buildSearchSnippet(item.plainText, tokens[0]);
      return `
        <a class="hs-item" href="#/${item.pageId}/${item.stepNum}">
          <div class="hs-item-top">
            <span class="hs-item-cat">${item.pageIcon} ${escapeHtml(item.pageTitle)}</span>
            <span class="hs-item-step">Ý ${item.stepNum}</span>
          </div>
          <div class="hs-item-title">${escapeHtml(item.stepTitle)}</div>
          ${snippet ? `<div class="hs-item-snippet">${escapeHtml(snippet)}</div>` : ''}
        </a>
      `;
    }).join('')}
  `;
}
window.handleHomeSearch = handleHomeSearch;

function clearHomeSearch() {
  const input = document.getElementById('home-search-input');
  if (input) {
    input.value = '';
    handleHomeSearch('');
    input.focus();
  }
}
window.clearHomeSearch = clearHomeSearch;

// Helper tạo SVG thời tiết vector sắc nét, chuẩn không vỡ hạt
// Render Trang chủ
function renderHome() {
  const user = getUser();
  if (!user) {
    showLoginModal();
    return;
  }

  document.title = SITE.title;
  const confirmed = getLocalConfirmed();
  const confirmedCount = countConfirmedPages(confirmed);
  const isShip = isShipperRole(user.role);

  let progressBanner = '';
  if (isShip) {
    if (user.role === 'shipper_moi') {
      const hasPassed = getExamPassedFlag(user);
      const hasTaken = user.exam_score !== undefined && user.exam_score !== null;
      const userExamTotal = getExamTotalForItem(user);

      let examActionCard = '';
      if (confirmedCount < TOTAL_PAGES) {
        examActionCard = `
          <div class="new-shipper-card locked">
            <div class="nsc-icon">🔒</div>
            <div class="nsc-content">
              <h4>Lộ trình training shipper mới</h4>
              <p>Bạn cần training <b>${TOTAL_PAGES}/${TOTAL_PAGES} mục</b> để làm bài test kiến thức (${EXAM_SIZE} câu ngẫu nhiên).</p>
              <div class="nsc-badge">Đã hoàn thành: <b>${confirmedCount} / ${TOTAL_PAGES} mục</b></div>
            </div>
          </div>
        `;
      } else if (hasPassed) {
        examActionCard = `
          <div class="new-shipper-card passed">
            <div class="nsc-icon">🏆</div>
            <div class="nsc-content">
              <h4>Chúc mừng! Bạn đã ĐẠT bài test Citiship!</h4>
              <p>Điểm số bài test: <b>${user.exam_score}/${userExamTotal} câu (Đạt chuẩn ≥ 85% &amp; Đúng 100% câu Đỏ)</b>. Dữ liệu đã được lưu trên hệ thống để cấp phép vào ca hoạt động.</p>
              <div class="nsc-actions">
                <a href="${ROAD_TEST_URL}" target="_blank" rel="noopener noreferrer" class="btn-exam-road">🗺️ Test đường Cần Thơ ↗</a>
                <a href="#/exam-result" class="btn-exam-outline">📄 Xem lại kết quả test</a>
                <a href="javascript:void(0)" onclick="retakeExam()" class="btn-exam-outline">🔄 Làm lại bài test</a>
              </div>
            </div>
          </div>
        `;
      } else {
        // Đã đọc đủ nhưng chưa thi hoặc rớt
        examActionCard = `
          <div class="new-shipper-card unlocked-pulse">
            <div class="nsc-icon">🎉</div>
            <div class="nsc-content">
              <h4>Đã hoàn thành training ${TOTAL_PAGES}/${TOTAL_PAGES} mục!</h4>
              <p>Vui lòng hoàn thành <b>Bài test kiến thức (${EXAM_SIZE} câu ngẫu nhiên từ ngân hàng ${EXAM_QUESTIONS.length} câu)</b> để kiểm tra mức độ hiểu quy trình.</p>
              ${hasTaken ? `<p class="exam-prev-score">Điểm lần trước: <span class="score-fail">${user.exam_score}/${userExamTotal} câu (Chưa đạt)</span>. Yêu cầu: Đúng ≥ 85% &amp; 100% Quy Tắc Đỏ.</p>` : ''}
              <a href="#/exam" class="btn-start-exam">✍️ BẮT ĐẦU LÀM BÀI TEST NGAY (${EXAM_SIZE} CÂU) →</a>
            </div>
          </div>
        `;
      }

      progressBanner = `
        <div class="user-progress-box">
          <div class="up-text">
            <span>Tiến độ training của <b>${escapeHtml(user.name)}</b> (Shipper Mới):</span>
            <b>${confirmedCount} / ${TOTAL_PAGES} mục đã xác nhận</b>
          </div>
          <div class="progress"><div class="bar" style="width:${(confirmedCount / TOTAL_PAGES) * 100}%"></div></div>
        </div>
        ${examActionCard}
      `;
    } else {
      // Shipper đang chạy
      progressBanner = `
        <div class="user-progress-box">
          <div class="up-text">
            <span>Tiến độ đọc của <b>${escapeHtml(user.name)}</b>:</span>
            <b>${confirmedCount} / ${TOTAL_PAGES} mục đã xác nhận</b>
          </div>
          <div class="progress"><div class="bar" style="width:${(confirmedCount / TOTAL_PAGES) * 100}%"></div></div>
        </div>
      `;
    }
  }

  app.innerHTML = `
    <div class="home-hero-wrap">
      <div class="hero-badge">🛵 CITISHIP CẦN THƠ · CẨM NANG ĐỐI TÁC</div>
      <h1>${SITE.title}</h1>
      <p class="intro">${SITE.intro}</p>
      ${progressBanner}
    </div>
    <div class="home-search-wrap">
      <div class="home-search-box">
        <span class="hs-icon">🔍</span>
        <input type="search" id="home-search-input" placeholder="Tìm nhanh nội quy (VD: đồng phục, phạt, chiết khấu, boom hàng)..." oninput="handleHomeSearch(this.value)" autocomplete="off">
        <button type="button" id="home-search-clear" class="hs-clear" style="display:none;" onclick="clearHomeSearch()" title="Xóa tìm kiếm">✕</button>
      </div>
    </div>
    <div id="home-search-results" class="home-search-results" style="display:none;"></div>
    <div class="grid" id="home-grid">
      ${PAGES.map(p => {
        const isDone = isShip && confirmed[p.id];
        return `
          <a class="card ${isDone ? 'card-done' : ''}" href="#/${p.id}">
            <span class="ico ${p.tone}">${p.icon}</span>
            <span class="card-title">${p.title}</span>
            <span class="card-summary">${p.summary || ''}</span>
            ${isDone ? '<span class="done-badge">✓ Đã hiểu</span>' : ''}
          </a>
        `;
      }).join('')}
    </div>
    <a class="road-test-banner" href="${ROAD_TEST_URL}" target="_blank" rel="noopener noreferrer">
      <div class="rtb-icon">🗺️</div>
      <div class="rtb-content">
        <div class="rtb-title-row">
          <span class="rtb-title">Test đường Cần Thơ</span>
          <span class="rtb-tag">Bản đồ tương tác</span>
        </div>
        <p class="rtb-desc">Kiểm tra độ rành đường, chợ, trường học và các cây cầu nội ô Cần Thơ dành cho tài xế Citiship.</p>
      </div>
      <span class="rtb-cta">Làm test ngay ↗</span>
    </a>
    <footer class="site-footer">
      <div class="footer-notice">
        ⚖️ <b>Lưu ý nội bộ:</b> Tài liệu lưu hành nội bộ của Công ty Citiship. Mọi chính sách chiết khấu, quy trình đi đơn và chế tài xử lý vi phạm do Ban Điều hành Citiship phê duyệt, có hiệu lực thi hành đối với tất cả Đối tác tài xế và có thể được điều chỉnh, cập nhật linh hoạt theo quyết định của Ban Lãnh đạo Công ty để phù hợp với tình hình vận hành thực tế.
      </div>
      <p>© 2026 Citiship Cần Thơ · Đồng hành cùng Đối tác tài xế</p>
      <div class="footer-links">
        <a href="https://t.me/citiship_cantho" target="_blank" rel="noopener">💬 Hỗ trợ Telegram</a>
        <span class="footer-dot">·</span>
        <a href="#admin" class="footer-admin-link">🔒 Quản trị hệ thống</a>
      </div>
    </footer>`;
}

// State lưu câu trả lời bài test tạm thời
let currentExamAnswers = {};
// Khởi tạo phiên thi xáo trộn ngẫu nhiên câu hỏi và vị trí A, B, C
let currentExamSession = null;

function buildRandomizedExam(pool, size, redTarget, lastIds) {
  const seenSet = new Set(lastIds || []);
  const targetSize = Math.min(size, pool.length);
  const targetRed = Math.min(redTarget, pool.filter(q => q.isRed).length, targetSize);
  const targetNormal = targetSize - targetRed;

  const orderFreshFirst = (list) => [
    ...shuffleArray(list.filter(q => !seenSet.has(q.id))),
    ...shuffleArray(list.filter(q => seenSet.has(q.id)))
  ];

  const selected = [];
  const selectedIds = new Set();
  let redCount = 0;
  let normalCount = 0;

  const addQuestion = (q) => {
    if (!q || selectedIds.has(q.id)) return false;
    if (q.isRed && redCount >= targetRed) return false;
    if (!q.isRed && normalCount >= targetNormal) return false;
    selected.push(q);
    selectedIds.add(q.id);
    if (q.isRed) redCount++;
    else normalCount++;
    return true;
  };

  // 1. Bảo đảm mỗi mục (category) đều có ít nhất 1 câu (luôn ưu tiên câu chưa gặp ở lần trước)
  const categories = shuffleArray([...new Set(pool.map(q => q.category))]);
  for (const cat of categories) {
    const catPool = pool.filter(q => q.category === cat);
    const freshNormal = shuffleArray(catPool.filter(q => !q.isRed && !seenSet.has(q.id)));
    const freshRed = shuffleArray(catPool.filter(q => q.isRed && !seenSet.has(q.id)));
    const seenNormal = shuffleArray(catPool.filter(q => !q.isRed && seenSet.has(q.id)));
    const seenRed = shuffleArray(catPool.filter(q => q.isRed && seenSet.has(q.id)));

    const candidate =
      (normalCount < targetNormal && freshNormal[0]) ||
      (redCount < targetRed && freshRed[0]) ||
      (normalCount < targetNormal && seenNormal[0]) ||
      (redCount < targetRed && seenRed[0]);
    if (candidate) addQuestion(candidate);
  }

  // 2. Bổ sung đủ số câu Quy Tắc Đỏ (ưu tiên câu chưa gặp)
  for (const q of orderFreshFirst(pool.filter(item => item.isRed))) {
    if (redCount >= targetRed) break;
    addQuestion(q);
  }

  // 3. Bổ sung đủ số câu quy trình thường (ưu tiên câu chưa gặp)
  for (const q of orderFreshFirst(pool.filter(item => !item.isRed))) {
    if (normalCount >= targetNormal) break;
    addQuestion(q);
  }

  // 4. Trộn thứ tự câu hỏi và xáo trộn vị trí đáp án A, B, C bằng Fisher-Yates
  return shuffleArray(selected).map(q => {
    const correctClean = q.options[q.answer].replace(/^[A-C]\.\s*/, '');
    const cleanOpts = q.options.map(o => o.replace(/^[A-C]\.\s*/, ''));
    const shuffledClean = shuffleArray(cleanOpts);
    const newAnswerIdx = shuffledClean.indexOf(correctClean);
    const finalOptions = shuffledClean.map((opt, i) => String.fromCharCode(65 + i) + '. ' + opt);

    return {
      ...q,
      options: finalOptions,
      answer: newAnswerIdx
    };
  });
}

function getExamSession() {
  if (!currentExamSession) {
    const lastIds = getLastExamIds();
    currentExamSession = buildRandomizedExam(EXAM_QUESTIONS, EXAM_SIZE, EXAM_RED_COUNT, lastIds);
    saveLastExamIds(currentExamSession.map(q => q.id));
  }
  return currentExamSession;
}


// Giao diện Làm bài test (#/exam)
function renderExam() {
  const user = getUser();
  if (!user) {
    showLoginModal();
    return;
  }

  document.title = 'Làm bài test kiến thức - Citiship';
  const confirmed = getLocalConfirmed();
  const confirmedCount = countConfirmedPages(confirmed);

  // Nếu chưa đọc đủ các mục: Không cho làm bài
  if (confirmedCount < TOTAL_PAGES) {
    document.body.classList.remove('in-exam-mode');
    app.innerHTML = `
      <div class="exam-blocked-box">
        <div class="eb-icon">⛔</div>
        <h2>Chưa thể vào làm bài test</h2>
        <p>Bạn cần hoàn thành training và bấm xác nhận đủ <b>${TOTAL_PAGES}/${TOTAL_PAGES} mục nội quy</b> trước khi làm bài test ${EXAM_SIZE} câu ngẫu nhiên.</p>
        <div class="eb-progress">
          <span>Tiến độ training hiện tại:</span>
          <b>${confirmedCount} / ${TOTAL_PAGES} mục đã hoàn thành</b>
        </div>
        <div class="eb-actions">
          <a href="#/" class="btn-admin-primary">← Quay lại training tiếp</a>
        </div>
      </div>
    `;
    return;
  }

  // Khóa giao diện làm bài test: ẩn topbar navigation
  document.body.classList.add('in-exam-mode');

  const sessionQuestions = getExamSession();
  const totalCount = sessionQuestions.length;

  const answeredCount = Object.keys(currentExamAnswers).length;

  const questionsHtml = sessionQuestions.map((q, idx) => {
    const selected = currentExamAnswers[q.id];
    return `
      <div class="exam-qcard ${q.isRed ? 'qcard-red-rule' : ''}" id="qcard-${q.id}">
        <div class="qcard-header">
          <span class="qcard-num">Câu ${idx + 1} / ${totalCount}</span>
          ${q.isRed ? '<span class="qcard-red-tag">🔴 QUY TẮC ĐỎ (BẮT BUỘC ĐÚNG)</span>' : ''}
          <span class="qcard-cat">${q.category}</span>
        </div>
        <div class="qcard-title">${q.question}</div>
        <div class="qcard-options">
          ${q.options.map((opt, oIdx) => {
            const isChecked = selected === oIdx;
            return `
              <label class="opt-label ${isChecked ? 'opt-checked' : ''}" id="opt-label-${q.id}-${oIdx}">
                <input type="radio" name="q_${q.id}" value="${oIdx}" ${isChecked ? 'checked' : ''} onchange="handleExamSelect(${q.id}, ${oIdx})">
                <span class="opt-indicator"></span>
                <span class="opt-text">${opt}</span>
              </label>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  app.innerHTML = `
    <div class="exam-page-container">
      <div class="exam-topbar">
        <div class="exam-brand-row">
          <span class="exam-badge-tag">🔒 LÀM BÀI TEST</span>
          <span class="exam-user-tag">Tài xế: <b>${escapeHtml(user.name)}</b> (${escapeHtml(user.phone)})</span>
        </div>
        <div class="exam-counter-pill">
          <span>Tiến độ làm bài:</span>
          <b id="exam-counter-txt">${answeredCount} / ${totalCount} câu</b>
        </div>
      </div>

      <div class="exam-intro-card">
        <h2>📝 BÀI TEST KIẾN THỨC SHIPPER MỚI (${totalCount} CÂU)</h2>
        <p>Đề gồm <b>${totalCount} câu hỏi ngẫu nhiên</b> (bốc từ ngân hàng ${EXAM_QUESTIONS.length} câu bám sát ${TOTAL_PAGES} mục, gồm <b>${EXAM_RED_COUNT} câu Quy Tắc Đỏ 🔴</b>). Mỗi lần làm lại sẽ ra một bộ câu khác nhau.</p>
        <div class="exam-rules-note">
          <div class="ern-item">🚫 <b>Chế độ làm bài:</b> Không rời khỏi trang này trong lúc làm bài.</div>
          <div class="ern-item">🎯 <b>Tiêu chuẩn ĐẠT:</b> Đạt từ <b>85%</b> trở lên VÀ <b>ĐÚNG 100% các câu Quy Tắc Đỏ cốt lõi 🔴</b>.</div>
        </div>
      </div>

      <form id="exam-form" onsubmit="handleExamSubmit(event)">
        <div class="exam-questions-list">
          ${questionsHtml}
        </div>

        <div class="exam-submit-bar">
          <div class="exam-submit-info">
            Vui lòng kiểm tra kỹ tất cả các câu trước khi bấm nộp bài.
          </div>
          <button type="submit" class="btn-submit-exam" id="btn-submit-exam">
            NỘP BÀI TEST 🚀
          </button>
        </div>
      </form>
    </div>
  `;

  window.scrollTo(0, 0);
}

function handleExamSelect(qId, oIdx) {
  currentExamAnswers[qId] = oIdx;

  const answeredCount = Object.keys(currentExamAnswers).length;
  const counterEl = document.getElementById('exam-counter-txt');
  if (counterEl) {
    const totalQ = currentExamSession ? currentExamSession.length : EXAM_SIZE;
    counterEl.innerText = `${answeredCount} / ${totalQ} câu`;
  }

  const qcard = document.getElementById(`qcard-${qId}`);
  if (qcard) {
    qcard.classList.remove('qcard-missing');
    const labels = qcard.querySelectorAll('.opt-label');
    labels.forEach((lbl, idx) => {
      lbl.classList.toggle('opt-checked', idx === oIdx);
    });
  }
}

async function handleExamSubmit(e) {
  e.preventDefault();

  const questions = getExamSession();
  const totalQuestions = questions.length;
  const missingQIds = [];
  questions.forEach(q => {
    if (currentExamAnswers[q.id] === undefined) {
      missingQIds.push(q.id);
    }
  });

  if (missingQIds.length > 0) {
    missingQIds.forEach(id => {
      const qcard = document.getElementById(`qcard-${id}`);
      if (qcard) qcard.classList.add('qcard-missing');
    });

    const firstMissing = document.getElementById(`qcard-${missingQIds[0]}`);
    if (firstMissing) {
      firstMissing.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    alert(`Bạn còn ${missingQIds.length} câu chưa trả lời (đang được viền đỏ). Vui lòng trả lời hết tất cả ${totalQuestions} câu trước khi nộp bài!`);
    return;
  }

  if (!confirm(`Bạn đã trả lời đầy đủ ${totalQuestions} câu. Bạn có chắc chắn muốn nộp bài test ngay không?`)) {
    return;
  }

  const submitBtn = document.getElementById('btn-submit-exam');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerText = 'Đang chấm điểm và lưu kết quả...';
  }

  let correctCount = 0;
  let failedRedCount = 0;
  questions.forEach(q => {
    const isCorrect = currentExamAnswers[q.id] === q.answer;
    if (isCorrect) {
      correctCount++;
    } else if (q.isRed) {
      failedRedCount++;
    }
  });

  // Tiêu chuẩn đậu: Đạt >= 85% tổng số câu VÀ không làm sai bất kỳ câu Quy Tắc Đỏ nào (100% câu Đỏ)
  const passScoreRatio = correctCount / totalQuestions;
  const isPassed = (passScoreRatio >= EXAM_PASS_RATIO) && (failedRedCount === 0);

  const user = getUser();
  user.exam_score = correctCount;
  user.exam_total = totalQuestions;
  user.exam_failed_red = failedRedCount;
  user.exam_status = isPassed ? 'passed' : 'failed';
  user.exam_answers = { ...currentExamAnswers };
  user.exam_session = JSON.parse(JSON.stringify(questions)); // Lưu lại phiên câu hỏi và vị trí đáp án của phiên này
  user.exam_completed_at = new Date().toISOString();
  setUser(user);

  // Reset phiên tạm để lần vào #/exam tiếp theo (kể cả từ Trang chủ) luôn bốc đề mới trống trơn
  currentExamSession = null;
  currentExamAnswers = {};

  // Đồng bộ kết quả lên máy chủ ngầm (không chờ mạng tránh treo nút nộp bài)
  if (user.phone) {
    fetch('/api/shipper/exam', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: user.phone,
        name: user.name,
        role: user.role,
        exam_score: correctCount,
        total_questions: totalQuestions,
        failed_red_count: failedRedCount,
        exam_status: isPassed ? 'passed' : 'failed'
      })
    }).then(res => {
      if (!res.ok) console.warn('Lỗi lưu kết quả máy chủ:', res.status);
    }).catch(err => console.warn('Lỗi kết nối máy chủ:', err));
  }

  // Chuyển ngay lập tức sang trang kết quả mượt mà 0ms
  document.body.classList.remove('in-exam-mode');
  location.hash = '#/exam-result';
  renderExamResult();
}

function renderExamResult() {
  const user = getUser();
  if (!user) {
    showLoginModal();
    return;
  }

  document.body.classList.remove('in-exam-mode');
  document.title = 'Kết quả bài test - Citiship';

  const questions = user.exam_session || getExamSession();
  const totalQ = user.exam_total || questions.length;
  const score = user.exam_score || 0;
  const failedRed = user.exam_failed_red || 0;
  const isPassed = user.exam_status === 'passed';
  const percent = Math.round((score / totalQ) * 100);
  const answers = user.exam_answers || {};

  const reviewListHtml = questions.map((q, idx) => {
    const userChoice = answers[q.id];
    const isCorrect = userChoice === q.answer;

    // Nếu RỚT: Không hiện đáp án đúng để chống chép/học vẹt
    if (!isPassed) {
      return `
        <div class="result-review-card ${isCorrect ? 'ans-correct' : 'ans-wrong'}">
          <div class="rrc-top">
            <span class="rrc-num">Câu ${idx + 1}: ${q.category}</span>
            <span class="rrc-badge ${isCorrect ? 'badge-c' : (q.isRed ? 'badge-red-fail' : 'badge-w')}">
              ${isCorrect ? '✓ Đúng (+1đ)' : (q.isRed ? '❌ Sai Quy Tắc Đỏ (Bắt buộc)' : '✗ Chưa đúng (0đ)')}
            </span>
          </div>
          <div class="rrc-q">${q.question}</div>
          <div class="rrc-hint-box ${isCorrect ? 'hint-c' : 'hint-w'}">
            ${isCorrect 
              ? '<p style="color: #16a34a; margin: 0; font-weight: 600;">✓ Bạn đã chọn đáp án chính xác.</p>' 
              : `<p style="color: #dc2626; margin: 0;">⚠️ Bạn trả lời chưa đúng câu này. Vui lòng mở lại mục <b>${q.category}</b> để ôn tập kỹ trước khi làm lại bài test!</p>`}
          </div>
        </div>
      `;
    }

    // Nếu ĐẬU: Hiện đầy đủ đáp án chuẩn và lời giải thích
    return `
      <div class="result-review-card ${isCorrect ? 'ans-correct' : 'ans-wrong'}">
        <div class="rrc-top">
          <span class="rrc-num">Câu ${idx + 1}: ${q.category}</span>
          <span class="rrc-badge ${isCorrect ? 'badge-c' : 'badge-w'}">${isCorrect ? '✓ Đúng (+1đ)' : '✗ Chưa đúng (0đ)'}</span>
        </div>
        <div class="rrc-q">${q.question}</div>
        <div class="rrc-options">
          ${q.options.map((opt, oIdx) => {
            const isUserPick = userChoice === oIdx;
            const isAnswerKey = q.answer === oIdx;
            let optClass = '';
            let optTag = '';
            if (isAnswerKey) {
              optClass = 'opt-key';
              optTag = ' <span class="tag-key">[ĐÁP ÁN ĐÚNG]</span>';
            }
            if (isUserPick) {
              optClass += isCorrect ? ' opt-pick-correct' : ' opt-pick-wrong';
              optTag += isCorrect ? ' <span class="tag-pick-c">[BẠN ĐÃ CHỌN]</span>' : ' <span class="tag-pick-w">[BẠN ĐÃ CHỌN]</span>';
            }
            return `<div class="rrc-opt-line ${optClass}">${opt}${optTag}</div>`;
          }).join('')}
        </div>
        <div class="rrc-explain">
          💡 <b>Giải thích chi tiết:</b> ${q.explanation}
        </div>
      </div>
    `;
  }).join('');

  app.innerHTML = `
    <div class="exam-result-container">
      <div class="result-hero-card ${isPassed ? 'hero-pass' : 'hero-fail'}">
        <div class="result-hero-icon">${isPassed ? '🏆' : '⚠️'}</div>
        <h1>${isPassed ? 'XUẤT SẮC! BẠN ĐÃ ĐẠT BÀI TEST' : 'BẠN CHƯA ĐẠT TIÊU CHUẨN BÀI TEST'}</h1>
        <div class="result-score-circle">
          <div class="score-big">${score}<span>/${totalQ}</span></div>
          <div class="score-sub">Tỷ lệ chính xác: ${percent}%</div>
        </div>
        <p class="result-desc">
          ${isPassed 
            ? 'Chúc mừng bạn đã hoàn thành xuất sắc bài kiểm tra kiến thức Citiship (Đúng 100% Quy Tắc Đỏ cốt lõi). Kết quả đã được lưu trên hệ thống để cấp phép vào ca!' 
            : (failedRed > 0 
                ? `⚠️ <b>BẠN CHƯA ĐẠT DO LÀM SAI ${failedRed} CÂU QUY TẮC ĐỎ CỐT LÕI!</b><br>Theo quy chế Citiship, 100% các câu Quy Tắc Đỏ (An toàn, Chống lừa đảo, Gian lận) bắt buộc phải đúng. Vui lòng xem các mục cần ôn lại bên dưới và bấm Làm lại test.`
                : `Tiêu chuẩn đạt yêu cầu là đúng từ <b>85%</b> trở lên. Bạn đạt ${score}/${totalQ} câu (${percent}%). Vui lòng ôn lại các mục được nhắc bên dưới và bấm Làm lại test!`)}
        </p>
        <div class="result-actions">
          ${isPassed ? `<a href="${ROAD_TEST_URL}" target="_blank" rel="noopener noreferrer" class="btn-result-road">🗺️ Làm tiếp Test đường Cần Thơ ↗</a>` : ''}
          <a href="#/" class="btn-result-home">🏠 Quay về Trang chủ</a>
          <a href="javascript:void(0)" onclick="retakeExam()" class="btn-result-retake">${isPassed ? '🔄 Làm lại bài test' : '⚡ Làm lại test'}</a>
        </div>
      </div>

      <div class="result-review-section">
        <h3>🔍 Bảng Chi Tiết Kết Quả (${totalQ} Câu)</h3>
        <p class="review-sub">${isPassed ? 'Đối chiếu câu trả lời của bạn với đáp án chuẩn của Citiship:' : 'Danh sách câu hỏi cần rà soát lại trước khi làm bài test mới:'}</p>
        <div class="review-cards-list">
          ${reviewListHtml}
        </div>
        <div class="review-bottom-nav">
          ${isPassed ? `<a href="${ROAD_TEST_URL}" target="_blank" rel="noopener noreferrer" class="btn-result-road">🗺️ Làm tiếp Test đường Cần Thơ ↗</a>` : ''}
          <a href="#/" class="btn-result-home">🏠 Quay về Trang chủ</a>
          <a href="javascript:void(0)" onclick="retakeExam()" class="btn-result-retake">⚡ Làm lại bài test</a>
        </div>
      </div>
    </div>
  `;

  window.scrollTo(0, 0);
}

// Trang đọc từng bước
function renderSteps(page, n) {
  const user = getUser();
  if (!user) return showLoginModal();

  const total = page.steps.length;
  const i = Math.min(Math.max(n, 1), total);
  const step = page.steps[i - 1];

  const prev = i > 1
    ? `<a class="btn" href="#/${page.id}/${i - 1}">← Trước</a>`
    : `<span></span>`;

  let next = '';
  const confirmed = getLocalConfirmed();
  const isDone = confirmed[page.id];

  if (i < total) {
    next = `<a class="btn primary" href="#/${page.id}/${i + 1}">Tiếp →</a>`;
  } else {
    // Bước cuối cùng: Nếu là Shipper thì hiện nút Xác nhận đã đọc
    if (isShipperRole(user.role)) {
      if (isDone) {
        next = `<a class="btn confirmed-done" href="#/">✓ Đã xác nhận mục này</a>`;
      } else {
        next = `<button class="btn confirm-btn" id="btn-confirm-${page.id}" onclick="confirmPage('${page.id}')">✓ Tôi đã đọc và hiểu rõ</button>`;
      }
    } else {
      next = `<a class="btn primary" href="#/">Xong ✓</a>`;
    }
  }

  const percent = (i / total) * 100;
  const isFinalStep = i === total;

  app.innerHTML = `
    <a class="back" href="#/">← Quay lại</a>
    <h1>${page.title}</h1>
    <div class="progress-road">
      <div class="progress-track">
        <div class="bar" style="width:${percent}%">
          <span class="bike-rider ${isFinalStep ? 'bike-finish' : ''}" title="Shipper Citiship tiến về đích">
            ${getShipperBikeSvg()}
          </span>
        </div>
        <span class="flag-finish ${isFinalStep ? 'flag-reached' : ''}" title="Đích đến">🏁</span>
      </div>
    </div>
    <p class="count">Ý ${i} / ${total}</p>
    <div class="content">
      <h2 class="step-title">${step.title}</h2>
      ${step.html}
    </div>
    <div class="nav">${prev}${next}</div>`;
}

function renderPage(id, n) {
  const user = getUser();
  if (!user) return showLoginModal();

  const page = PAGES.find(p => p.id === id);
  if (!page) return renderHome();
  document.title = `${page.title} - Citiship`;
  if (page.steps) {
    renderSteps(page, n);
  } else {
    app.innerHTML = `<a class="back" href="#/">← Quay lại</a><h1>${page.title}</h1><div class="content">${page.html}</div>`;
  }
  window.scrollTo(0, 0);
}

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  
  // Tuyến đường Admin
  const isAdmin = hash.startsWith('admin');
  document.body.classList.toggle('page-admin', isAdmin);

  if (isAdmin) {
    document.body.classList.remove('in-exam-mode');
    renderAdmin();
    return;
  }

  // Tuyến đường Làm bài test
  if (hash === 'exam') {
    renderExam();
    return;
  }

  // Tuyến đường Kết quả bài test
  if (hash === 'exam-result') {
    renderExamResult();
    return;
  }

  // Rời khỏi trang làm bài test thì bỏ class khóa
  document.body.classList.remove('in-exam-mode');

  const user = getUser();
  renderUserPill();
  if (!user) {
    showLoginModal();
    return;
  }
  const [id, n] = hash.split('/');
  id ? renderPage(id, parseInt(n, 10) || 1) : renderHome();
}

window.addEventListener('hashchange', route);
route();

// Tính năng Phóng to ảnh (Image Lightbox Zoom)
function initImageLightbox() {
  let overlay = document.getElementById('image-lightbox');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'image-lightbox';
    overlay.className = 'lightbox-overlay';
    overlay.innerHTML = `
      <div class="lightbox-content" onclick="event.stopPropagation()">
        <button class="lightbox-close" title="Đóng (Esc)">✕</button>
        <img class="lightbox-img" src="" alt="Zoom image">
        <div class="lightbox-caption"></div>
        <div class="lightbox-hint">Chạm vào ảnh hoặc ngoài màn hình để đóng</div>
      </div>
    `;
    document.body.appendChild(overlay);

    const closeBtn = overlay.querySelector('.lightbox-close');
    const closeLightbox = () => {
      overlay.classList.remove('active');
      document.body.style.overflow = '';
    };

    overlay.addEventListener('click', closeLightbox);
    closeBtn.addEventListener('click', closeLightbox);
    overlay.querySelector('.lightbox-img').addEventListener('click', closeLightbox);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay.classList.contains('active')) {
        closeLightbox();
      }
    });
  }

  // Bắt sự kiện click vào bất kỳ ảnh nào trong phần nội dung
  document.addEventListener('click', (e) => {
    const img = e.target.closest('.content img');
    if (!img) return;

    const src = img.getAttribute('src');
    if (!src) return;

    const figcaption = img.closest('figure')?.querySelector('figcaption')?.textContent || img.alt || '';
    
    const lbImg = overlay.querySelector('.lightbox-img');
    const lbCaption = overlay.querySelector('.lightbox-caption');
    
    lbImg.src = src;
    lbCaption.textContent = figcaption;
    
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
  });
}

// Khởi tạo tính năng phóng to ảnh
initImageLightbox();

// Hàm Quản trị viên duyệt Shipper Mới thành Shipper Đang Chạy (Miễn test)
window.approveShipper = async function(phone) {
  if (!confirm(`Bạn có chắc chắn muốn duyệt tài xế có SĐT ${phone} thành "Shipper Đang chạy" (Miễn test) không?`)) {
    return;
  }
  try {
    const { ok, status, data } = await apiJson('/api/admin/approve', {
      method: 'POST',
      body: JSON.stringify({ phone })
    });
    if (status === 401) {
      alert('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
      renderAdmin();
      return;
    }
    if (!ok) throw new Error((data && data.error) || `Lỗi máy chủ HTTP ${status}`);
    alert(`Đã duyệt tài xế ${phone} thành công!`);
    loadAdminData();
  } catch (err) {
    alert(`Lỗi khi duyệt: ${err.message}`);
  }
};
