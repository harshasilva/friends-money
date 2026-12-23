/* ============================================================
   FriendsPay – app.js
   Full Features: Both Sides Tracking, Partial Settle,
   Due Dates & Overdue Alerts, Friend Ledger, Analytics & Backup
   ============================================================ */

// ──────────────── State ────────────────
let state = {
  friends: [],       // { id, name, color, note, pin, createdAt }
  transactions: [],  // { id, type, desc, amount, friendId, dueDate, paymentMethod, settleDirection, date, category, createdAt }
  notifications: [], // { id, friendId, friendName, phone, type, amount, desc, balanceAfter, message, date, read }
  theme: 'light',
};

let currentSide = 'friend_owes_me'; // 'friend_owes_me' | 'i_owe_friend'
let currentPage = 'dashboard';
let accountSection = 'details';
let selectedColor = '#6c63ff';
let selectedBalDir = 'add';
let settleMode = 'full'; // 'full' | 'partial'

const COLORS = [
  '#6c63ff', '#ec4899', '#f97316', '#eab308', '#22c55e',
  '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6', '#f43f5e',
];

const CATEGORIES = {
  food: { name: 'Food & Dining', icon: '🍔' },
  tea: { name: 'Tea & Snacks', icon: '☕' },
  travel: { name: 'Travel & Transport', icon: '🚕' },
  shopping: { name: 'Shopping', icon: '🛍' },
  bills: { name: 'Bills & Utilities', icon: '💡' },
  entertainment: { name: 'Entertainment', icon: '🎬' },
  general: { name: 'General / Cash Loan', icon: '🗂' },
};

// ──────────────── Database & Persistence ────────────────
let isDatabaseConnected = false;

function updateDatabaseBadge(connected) {
  const badge = document.getElementById('dbStatusBadge');
  if (!badge) return;
  if (connected) {
    badge.className = 'db-badge connected';
    badge.innerHTML = '🟢 SQLite: friends_money.db';
    badge.title = 'Connected to SQLite database on local server';
  } else {
    badge.className = 'db-badge';
    badge.innerHTML = '📁 Local Storage (Offline)';
    badge.title = 'Saved in browser local storage. Run "npm start" for SQLite database';
  }
}

async function load() {
  // 1. Try to load from SQLite backend API
  try {
    const res = await fetch('/api/data', {
      cache: 'no-store',
      headers: auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {}
    });
    if (res.ok) {
      const data = await res.json();
      state = { ...state, ...data };
      state.friends = (state.friends || []).filter(f => {
        if (auth.currentUser) {
          if (f.registeredUserId && f.registeredUserId === auth.currentUser.id) return false;
          if (f.registeredUsername && f.registeredUsername.toLowerCase() === auth.currentUser.username.toLowerCase()) return false;
        }
        return f.isRegistered && f.registeredUsername;
      });
      state.transactions = state.transactions || [];
      state.notifications = state.notifications || [];
      isDatabaseConnected = true;
      updateDatabaseBadge(true);
      return;
    }
  } catch (e) {
    // Backend server not running, fallback to localStorage
  }

  // 2. Fallback to localStorage
  const raw = localStorage.getItem('fp_state');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      state = { ...state, ...parsed };
      state.friends = (state.friends || []).filter(f => {
        if (auth.currentUser) {
          if (f.registeredUserId && f.registeredUserId === auth.currentUser.id) return false;
          if (f.registeredUsername && f.registeredUsername.toLowerCase() === auth.currentUser.username.toLowerCase()) return false;
        }
        return f.isRegistered && f.registeredUsername;
      });
      state.transactions = state.transactions || [];
      state.notifications = state.notifications || [];
    } catch (e) {
      console.error('Error loading state:', e);
    }
  }
  updateDatabaseBadge(false);
}

function cacheStateLocally() {
  try {
    localStorage.setItem('fp_state', JSON.stringify(state));
  } catch (err) {
    // Proof images belong in SQLite, not the browser's small localStorage quota.
    // Keep a lightweight offline cache and never let a quota error block the server save.
    if (err?.name !== 'QuotaExceededError') return;
    try {
      const compactState = {
        ...state,
        transactions: (state.transactions || []).map(({ proofImages, ...tx }) => tx)
      };
      localStorage.setItem('fp_state', JSON.stringify(compactState));
    } catch (_) {
      // The browser cache is optional; server persistence below remains authoritative.
    }
  }
}

function save() {
  // Keep a best-effort offline cache; photo proofs are saved to SQLite.
  cacheStateLocally();
  updateNotifBadges();

  // If connected or on http, save directly to SQLite database file
  if (window.location.protocol.startsWith('http')) {
    return fetch('/api/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {})
      },
      body: JSON.stringify(state)
    }).then(async res => {
      if (res.ok) {
        isDatabaseConnected = true;
        updateDatabaseBadge(true);
        return true;
      }
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error || 'Could not save this transaction.');
    }).catch(() => {
      isDatabaseConnected = false;
      updateDatabaseBadge(false);
      return false;
    });
  }
  return Promise.resolve(true);
}

// ──────────────── Toast ────────────────
function toast(msg, type = 'default') {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.className = type === 'success' ? 'success show' : type === 'error' ? 'error show' : 'show';
  clearTimeout(el._t);
  el._t = setTimeout(() => {
    el.className = el.className.replace(' show', '').replace('success', '').replace('error', '').trim();
  }, 3000);
}

// ──────────────── Modal helpers ────────────────
function openModal(id) {
  document.getElementById('modalBackdrop').classList.add('active');
  document.getElementById(id).classList.add('active');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('active');
  if (!document.querySelector('.modal.active')) {
    document.getElementById('modalBackdrop').classList.remove('active');
  }
}
function closeAllModals() {
  document.querySelectorAll('.modal.active').forEach(m => m.classList.remove('active'));
  document.getElementById('modalBackdrop').classList.remove('active');
}

// ──────────────── ID ────────────────
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// ──────────────── Balance calculations ────────────────
function getFriendBalance(friendId) {
  // Positive (+) = Friend owes Me
  // Negative (-) = I owe Friend
  let balance = 0;
  for (const tx of state.transactions) {
    if (tx.friendId !== friendId) continue;
    if (tx.approvalStatus === 'pending' || tx.approvalStatus === 'rejected') continue;

    // Side 1: Friend owes Me
    if (tx.type === 'friend_owes_me' || tx.type === 'owe' || tx.type === 'i_gave_friend') {
      balance += tx.amount;
    }
    // Side 2: I owe Friend
    else if (tx.type === 'i_owe_friend' || tx.type === 'friend_gave_me') {
      balance -= tx.amount;
    }
    // Settled payment
    else if (tx.type === 'payment' || tx.type === 'settle') {
      if (tx.settleDirection === 'friend_paid') {
        balance -= tx.amount;
      } else if (tx.settleDirection === 'i_paid') {
        balance += tx.amount;
      } else {
        if (balance > 0) balance -= tx.amount;
        else balance += tx.amount;
      }
    }
    // Balance adjustment
    else if (tx.type === 'adjustment') {
      balance += tx.delta;
    }
  }
  return balance;
}

function hasPendingSettlement(friendId) {
  const friendUserId = friendById(friendId)?.registeredUserId;
  const currentUserId = auth.currentUser?.id;
  return (state.transactions || []).some(tx =>
    (tx.type === 'payment' || tx.type === 'settle') &&
    tx.approvalStatus === 'pending' &&
    (tx.friendId === friendId || (friendUserId && (tx.approvalUserId === friendUserId || tx.creatorUserId === friendUserId))) &&
    (tx.creatorUserId === currentUserId || tx.approvalUserId === currentUserId)
  );
}

function getTotalFriendsOweMe() {
  return state.friends.reduce((sum, f) => {
    const b = getFriendBalance(f.id);
    return sum + (b > 0.01 ? b : 0);
  }, 0);
}

function getTotalIOweFriends() {
  return state.friends.reduce((sum, f) => {
    const b = getFriendBalance(f.id);
    return sum + (b < -0.01 ? Math.abs(b) : 0);
  }, 0);
}

function getUniqueRegisteredFriends() {
  const seen = new Set();
  return (state.friends || []).filter(f => {
    if (!f || !f.isRegistered || !f.registeredUserId) return false;
    if (auth.currentUser && f.registeredUserId === auth.currentUser.id) return false;
    if (seen.has(f.registeredUserId)) return false;
    seen.add(f.registeredUserId);
    return true;
  });
}

function isTxOverdue(tx) {
  if (!tx.dueDate) return false;
  const today = new Date().toISOString().slice(0, 10);
  return tx.dueDate < today && tx.type === 'friend_owes_me' && getFriendBalance(tx.friendId) > 0.01;
}

function getOverdueCount() {
  return state.transactions.filter(tx => isTxOverdue(tx)).length;
}

// ──────────────── Badges & Notifications ────────────────
function updateNotifBadges() {
  const isForCurrentUser = n => auth.currentUser ? n.recipientUserId === auth.currentUser.id : !n.recipientUserId;
  const unreadCount = (state.notifications || []).filter(n => !n.read && isForCurrentUser(n)).length;
  const navBadge = document.getElementById('navNotifBadge');
  const iconBadge = document.getElementById('iconNotifBadge');
  if (navBadge) {
    navBadge.style.display = unreadCount > 0 ? 'inline-block' : 'none';
    navBadge.textContent = unreadCount;
  }
  if (iconBadge) {
    iconBadge.style.display = unreadCount > 0 ? 'inline-block' : 'none';
    iconBadge.textContent = unreadCount;
  }
  const pendingBadge = document.getElementById('navPendingBadge');
  const pendingCount = (state.transactions || []).filter(tx =>
    tx.approvalStatus === 'pending' ||
    (tx.approvalStatus === 'rejected' && !tx.rejectionCleared && tx.creatorUserId === auth.currentUser?.id)
  ).length;
  if (pendingBadge) {
    pendingBadge.style.display = pendingCount ? 'inline-block' : 'none';
    pendingBadge.textContent = pendingCount;
  }
}

// ──────────────── Authentication & User Management ────────────────
let auth = {
  currentUser: null,
  token: null,
  isAuthenticated: false,
  isGuest: false,
};

let authMode = 'login'; // 'login' | 'register'
let deferredInstallPrompt = null;

function setAuthMode(mode) {
  authMode = mode;
  const isLogin = mode === 'login';
  document.getElementById('authTabLogin')?.classList.toggle('active', isLogin);
  document.getElementById('authTabRegister')?.classList.toggle('active', !isLogin);
  const groupName = document.getElementById('groupDisplayName');
  const groupPhone = document.getElementById('groupPhone');
  const groupInvite = document.getElementById('groupInviteCode');
  const groupConfirm = document.getElementById('groupConfirmPassword');
  // New accounts use the username as the display name; nickname is not required.
  if (groupName) groupName.style.display = 'none';
  if (groupPhone) groupPhone.style.display = isLogin ? 'none' : 'block';
  // Invite codes are optional and are not shown during normal registration.
  if (groupInvite) groupInvite.style.display = 'none';
  if (groupConfirm) groupConfirm.style.display = isLogin ? 'none' : 'block';
  const btnText = document.getElementById('authSubmitBtn')?.querySelector('.btn-text');
  if (btnText) btnText.textContent = isLogin ? 'Sign In' : 'Create Account';
  hideAuthAlert();
}

function showAuthAlert(msg, type = 'error') {
  const el = document.getElementById('authAlert');
  if (!el) return;
  el.className = `auth-alert ${type}`;
  el.textContent = msg;
  el.style.display = 'block';
}

function hideAuthAlert() {
  const el = document.getElementById('authAlert');
  if (el) el.style.display = 'none';
}

function renderUserProfile() {
  const card = document.getElementById('userProfileCard');
  const avatar = document.getElementById('userAvatar');
  const nameDisplay = document.getElementById('userNameDisplay');
  const roleDisplay = document.getElementById('userRoleDisplay');
  if (!card) return;

  if (auth.isAuthenticated && auth.currentUser) {
    const name = auth.currentUser.displayName || auth.currentUser.username || 'User';
    const initials = name.slice(0, 2).toUpperCase();
    if (avatar) avatar.textContent = initials;
    if (nameDisplay) nameDisplay.textContent = name;
    if (roleDisplay) roleDisplay.textContent = auth.isGuest ? 'Offline Guest' : 'Active User';
    card.style.display = 'flex';
  } else {
    card.style.display = 'none';
  }
}

async function showApp() {
  const authView = document.getElementById('authView');
  const appLayout = document.getElementById('appLayout');
  if (authView) authView.style.display = 'none';
  if (appLayout) appLayout.style.display = 'flex';
  const mustChangeCredentials = Boolean(auth.currentUser?.mustChangeCredentials);
  appLayout?.classList.toggle('credentials-required', mustChangeCredentials);
  renderUserProfile();
  if (mustChangeCredentials) {
    navigate('change-credentials');
    return;
  }
  await load();
  navigate(hasPendingForCurrentUser() ? 'pending' : 'dashboard');
}

function showAuth() {
  const authView = document.getElementById('authView');
  const appLayout = document.getElementById('appLayout');
  if (authView) authView.style.display = 'flex';
  if (appLayout) appLayout.style.display = 'none';
  appLayout?.classList.remove('credentials-required');
}

async function checkAuthStatus() {
  const storedAuth = localStorage.getItem('fp_auth_session');
  if (storedAuth) {
    try {
      const parsed = JSON.parse(storedAuth);
      auth = { ...auth, ...parsed, isAuthenticated: true };
    } catch (e) { }
  }

  if (auth.token && window.location.protocol.startsWith('http')) {
    try {
      const res = await fetch('/api/auth/me', {
        headers: { 'Authorization': 'Bearer ' + auth.token }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated) {
          auth.currentUser = data.user;
          auth.isAuthenticated = true;
          showApp();
          return true;
        }
      }
    } catch (e) {
      if (auth.currentUser) {
        showApp();
        return true;
      }
    }
  } else if (auth.isAuthenticated && auth.currentUser) {
    showApp();
    return true;
  }

  showAuth();
  return false;
}

async function handleAuthSubmit(e) {
  if (e) e.preventDefault();
  hideAuthAlert();

  const username = document.getElementById('authUsername')?.value.trim();
  const password = document.getElementById('authPassword')?.value;
  const remember = document.getElementById('authRemember')?.checked;
  const submitBtn = document.getElementById('authSubmitBtn');
  const spinner = submitBtn?.querySelector('.btn-spinner');

  if (authMode === 'register') {
    const displayName = document.getElementById('authDisplayName')?.value.trim();
    const phone = document.getElementById('authPhone')?.value.trim();
    const inviteCode = document.getElementById('authInviteCode')?.value.trim();
    const confirmPassword = document.getElementById('authConfirmPassword')?.value;

    if (!username || username.length < 3) {
      return showAuthAlert('Username must be at least 3 characters.');
    }
    if (!password || password.length < 4) {
      return showAuthAlert('Password must be at least 4 characters.');
    }
    if (password !== confirmPassword) {
      return showAuthAlert('Passwords do not match. Please re-enter.');
    }

    try {
      if (spinner) spinner.style.display = 'inline-block';
      if (submitBtn) submitBtn.disabled = true;

      let resData;
      if (window.location.protocol.startsWith('http')) {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, displayName, phone, inviteCode })
        });
        resData = await res.json();
        if (!res.ok) throw new Error(resData.error || 'Registration failed');
      } else {
        resData = {
          success: true,
          token: 'offline_' + Date.now(),
          user: {
            id: 'usr_' + Date.now(),
            username,
            displayName: displayName || username,
            phone,
            inviteCode: 'FP-' + username.toUpperCase()
          }
        };
      }

      auth = {
        currentUser: resData.user,
        token: resData.token,
        isAuthenticated: true,
        isGuest: false
      };

      if (remember) {
        localStorage.setItem('fp_auth_session', JSON.stringify(auth));
      }

      // Reload state so any mutual friendships created on registration are loaded
      await load();

      if (resData.user.inviter) {
        toast(`Account created! Connected with ${resData.user.inviter.displayName || resData.user.inviter.username}!`, 'success');
      } else {
        toast('Account created successfully!', 'success');
      }
      showApp();
    } catch (err) {
      showAuthAlert(err.message || 'Registration failed.');
    } finally {
      if (spinner) spinner.style.display = 'none';
      if (submitBtn) submitBtn.disabled = false;
    }
  } else {
    // Login
    if (!username || !password) {
      return showAuthAlert('Please enter both username and password.');
    }

    try {
      if (spinner) spinner.style.display = 'inline-block';
      if (submitBtn) submitBtn.disabled = true;

      let resData;
      if (window.location.protocol.startsWith('http')) {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        resData = await res.json();
        if (!res.ok) throw new Error(resData.error || 'Invalid username or password');
      } else {
        resData = {
          success: true,
          token: 'offline_' + Date.now(),
          user: { id: 'usr_' + Date.now(), username, displayName: username }
        };
      }

      auth = {
        currentUser: resData.user,
        token: resData.token,
        isAuthenticated: true,
        isGuest: false
      };

      if (remember) {
        localStorage.setItem('fp_auth_session', JSON.stringify(auth));
      }

      await load();
      toast(`Welcome back, ${resData.user.displayName || resData.user.username}!`, 'success');
      showApp();
    } catch (err) {
      showAuthAlert(err.message || 'Login failed.');
    } finally {
      if (spinner) spinner.style.display = 'none';
      if (submitBtn) submitBtn.disabled = false;
    }
  }
}

async function logout() {
  if (auth.token && window.location.protocol.startsWith('http')) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + auth.token }
      });
    } catch (e) { }
  }
  localStorage.removeItem('fp_auth_session');
  localStorage.removeItem('fp_state');
  auth = { currentUser: null, token: null, isAuthenticated: false, isGuest: false };
  state.friends = [];
  state.transactions = [];
  state.notifications = [];
  showAuth();
  toast('Signed out successfully.', 'default');
}

function loginAsGuest() {
  auth = {
    currentUser: { id: 'guest', username: 'guest', displayName: 'Guest User' },
    token: 'guest_' + Date.now(),
    isAuthenticated: true,
    isGuest: true
  };
  localStorage.setItem('fp_auth_session', JSON.stringify(auth));
  toast('Logged in as Offline Guest', 'info');
  showApp();
}

// ──────────────── PWA Mobile Features ────────────────
if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      console.log('✅ ServiceWorker registered:', reg.scope);
    }).catch((err) => {
      console.warn('ServiceWorker registration error:', err);
    });
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const topbarBtn = document.getElementById('topbarInstallBtn');
  const sidebarBtn = document.getElementById('sidebarInstallBtn');
  if (topbarBtn) topbarBtn.style.display = 'inline-flex';
  if (sidebarBtn) sidebarBtn.style.display = 'flex';
});

async function triggerPwaInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  console.log('PWA Install choice:', outcome);
  deferredInstallPrompt = null;
  const topbarBtn = document.getElementById('topbarInstallBtn');
  const sidebarBtn = document.getElementById('sidebarInstallBtn');
  if (topbarBtn) topbarBtn.style.display = 'none';
  if (sidebarBtn) sidebarBtn.style.display = 'none';
}

// ──────────────── Invite System Helpers ────────────────
function copyInviteText(text, successMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      toast(successMsg || 'Copied to clipboard!', 'success');
    }).catch(() => {
      fallbackCopy(text, successMsg);
    });
  } else {
    fallbackCopy(text, successMsg);
  }
}

function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); toast(successMsg || 'Copied!', 'success'); } catch (e) { }
  document.body.removeChild(ta);
}

function openInviteModal() {
  const user = auth.currentUser;
  const inviteCode = (user && user.inviteCode) ? user.inviteCode : ('FP-' + ((user && user.username) ? user.username.toUpperCase() : 'FRIEND'));
  const host = window.location.origin;
  const inviteLink = `${host}/?invite=${inviteCode}`;

  const codeEl = document.getElementById('myInviteCodeDisplay');
  const linkEl = document.getElementById('myInviteLinkInput');
  const previewEl = document.getElementById('smsInvitePreviewText');

  if (codeEl) codeEl.textContent = inviteCode;
  if (linkEl) linkEl.value = inviteLink;

  const inviterName = (user && (user.displayName || user.username)) || 'Your Friend';
  const previewText = `Hey! ${inviterName} invited you to join FriendsPay to share and track expenses in LKR. Sign up here: ${inviteLink} (Invite code: ${inviteCode})`;
  if (previewEl) previewEl.textContent = previewText;

  openModal('inviteModal');
}

async function sendSmsInvite() {
  const phone = document.getElementById('smsInvitePhone')?.value.trim();
  const name = document.getElementById('smsInviteName')?.value.trim();
  if (!phone) {
    toast('Please enter friend\'s mobile number', 'error');
    return;
  }

  const user = auth.currentUser;
  const inviteCode = (user && user.inviteCode) ? user.inviteCode : ('FP-' + ((user && user.username) ? user.username.toUpperCase() : 'FRIEND'));
  const host = window.location.origin;
  const inviteLink = `${host}/?invite=${inviteCode}`;
  const inviterName = (user && (user.displayName || user.username)) || 'Your Friend';
  const smsBody = `Hey! ${inviterName} invited you to join FriendsPay to share and track expenses in LKR. Sign up here: ${inviteLink} (Invite code: ${inviteCode})`;

  if (window.location.protocol.startsWith('http')) {
    try {
      await fetch('/api/invite/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': auth.token ? 'Bearer ' + auth.token : ''
        },
        body: JSON.stringify({ phone, name })
      });
    } catch (e) { }
  }

  window.location.href = `sms:${phone}?body=${encodeURIComponent(smsBody)}`;
  toast('Opening SMS app to send invite!', 'success');
  closeModal('inviteModal');
}

async function sendPageSmsInvite() {
  const phone = document.getElementById('pageSmsPhone')?.value.trim();
  const name = document.getElementById('pageSmsName')?.value.trim();
  if (!phone) {
    toast('Please enter friend\'s mobile number', 'error');
    return;
  }
  const user = auth.currentUser;
  const inviteCode = (user && user.inviteCode) ? user.inviteCode : ('FP-' + ((user && user.username) ? user.username.toUpperCase() : 'FRIEND'));
  const host = window.location.origin;
  const inviteLink = `${host}/?invite=${inviteCode}`;
  const inviterName = (user && (user.displayName || user.username)) || 'Your Friend';
  const smsBody = `Hey! ${inviterName} invited you to join FriendsPay to share and track expenses in LKR. Sign up here: ${inviteLink} (Invite code: ${inviteCode})`;

  if (window.location.protocol.startsWith('http')) {
    try {
      await fetch('/api/invite/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': auth.token ? 'Bearer ' + auth.token : ''
        },
        body: JSON.stringify({ phone, name })
      });
    } catch (e) { }
  }

  window.location.href = `sms:${phone}?body=${encodeURIComponent(smsBody)}`;
  toast('Opening SMS app to send invite!', 'success');
}

// ──────────────── Registered User Search & Add ────────────────
let userSearchTimer = null;

async function searchRegisteredUsers(query) {
  const container = document.getElementById('userSearchResults');
  if (!container) return;
  const q = (query || '').trim().replace(/^@/, '');

  try {
    const res = await fetch('/api/users/search?q=' + encodeURIComponent(q), {
      headers: auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {}
    });
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    const users = data.users || [];

    if (!users.length) {
      container.innerHTML = `
        <div style="font-size:0.84rem;color:var(--text2);padding:14px;text-align:center">
          No registered user found for "<strong>@${esc(q)}</strong>".<br />
          <button type="button" class="btn-sm-invite" style="margin-top:10px" onclick="switchToInviteTab('${esc(q)}')">✉️ Invite them via SMS</button>
        </div>
      `;
      return;
    }

    container.innerHTML = users.map(u => {
      const alreadyFriend = state.friends.some(f => f.registeredUserId === u.id || (f.registeredUsername && f.registeredUsername.toLowerCase() === u.username.toLowerCase()));
      return `
        <div class="user-search-item">
          <div class="user-search-meta">
            <div class="user-search-avatar">${initials(u.displayName || u.username)}</div>
            <div class="user-search-details">
              <span class="user-search-name">${esc(u.displayName || u.username)}</span>
              <span class="user-search-handle">@${esc(u.username)}</span>
            </div>
          </div>
          ${alreadyFriend ?
          `<span class="registered-badge">✓ Connected</span>` :
          `<button type="button" class="btn-add-user" onclick="addRegisteredFriend('${esc(u.username)}')">+ Add Friend</button>`
        }
        </div>
      `;
    }).join('');
  } catch (e) {
    container.innerHTML = '<div style="font-size:0.82rem;color:var(--text2);padding:10px;text-align:center">Type a username to find registered friends.</div>';
  }
}

async function addRegisteredFriend(username) {
  try {
    if (window.location.protocol.startsWith('http')) {
      const res = await fetch('/api/friends/add-registered', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': auth.token ? 'Bearer ' + auth.token : ''
        },
        body: JSON.stringify({ username, color: selectedColor || '#6366f1' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add registered friend');

      if (!state.friends.some(f => f.id === data.friend.id)) {
        state.friends.push({ ...data.friend, isRegistered: true });
      }
    } else {
      const newFriend = {
        id: 'fr_' + Date.now(),
        name: username,
        color: selectedColor || '#6366f1',
        note: '',
        isRegistered: true,
        registeredUsername: username,
        createdAt: Date.now()
      };
      state.friends.push(newFriend);
    }

    save();
    toast(`@${username} added as a registered friend!`, 'success');
    closeModal('friendModal');
    navigate(currentPage || 'friends');
  } catch (err) {
    toast(err.message || 'Failed to add friend', 'error');
  }
}

function switchToInviteTab(suggestedName = '') {
  document.getElementById('fTabSearch')?.classList.remove('active');
  document.getElementById('fTabInvite')?.classList.add('active');
  const secSearch = document.getElementById('sectionSearchRegistered');
  const secInvite = document.getElementById('sectionInviteDirect');
  if (secSearch) secSearch.style.display = 'none';
  if (secInvite) secInvite.style.display = 'block';
  if (suggestedName) {
    const nameInput = document.getElementById('directInviteName');
    if (nameInput) nameInput.value = suggestedName;
  }
}

function renderInvitePage() {
  const user = auth.currentUser;
  const inviteCode = (user && user.inviteCode) ? user.inviteCode : ('FP-' + ((user && user.username) ? user.username.toUpperCase() : 'USER'));
  const host = window.location.origin;
  const inviteLink = `${host}/?invite=${inviteCode}`;
  const inviterName = (user && (user.displayName || user.username)) || 'Your Friend';
  const previewText = `Hey! ${inviterName} invited you to join FriendsPay to share and track expenses in LKR. Sign up here: ${inviteLink} (Code: ${inviteCode})`;

  const registeredFriends = state.friends.filter(f => f.isRegistered);

  return `
    <div style="max-width:720px;margin:0 auto">
      <div class="invite-banner-card" style="margin-bottom:24px">
        <div class="invite-banner-icon">🤝</div>
        <div>
          <h3 style="font-size:1.1rem;font-weight:800;margin-bottom:4px">Invite Friends to FriendsPay</h3>
          <p style="font-size:0.86rem;color:var(--text2);line-height:1.45">
            You can share money only with registered friends. Share your personal invite code or send an SMS so your friends can sign up and start sharing expenses with you in LKR!
          </p>
        </div>
      </div>

      <div class="invite-code-box" style="margin-bottom:24px">
        <span class="invite-label">Your Personal Invite Code</span>
        <div class="code-display-row" style="margin-bottom:14px">
          <span class="invite-code-pill">${esc(inviteCode)}</span>
          <button type="button" class="btn-copy-code" onclick="copyInviteText('${esc(inviteCode)}', 'Invite code copied!')">📋 Copy Code</button>
        </div>

        <span class="invite-label">Shareable Invite Link</span>
        <div class="link-display-row">
          <input type="text" value="${esc(inviteLink)}" id="pageInviteLinkInput" readonly />
          <button type="button" class="btn-copy-code" onclick="copyInviteText('${esc(inviteLink)}', 'Invite link copied!')">🔗 Copy Link</button>
        </div>
      </div>

      <div class="invite-sms-section" style="margin-bottom:24px">
        <h3 class="section-subheading">📲 Send Instant SMS Invite</h3>
        <p class="section-subtext">Send a prefilled SMS invitation to your friend's phone number:</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px">
          <div>
            <label style="font-size:0.82rem;font-weight:700">Friend's Mobile Number <span class="req">*</span></label>
            <input type="text" id="pageSmsPhone" placeholder="e.g. 0771234567" style="width:100%;padding:10px 12px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;color:var(--text)" />
          </div>
          <div>
            <label style="font-size:0.82rem;font-weight:700">Friend's Name</label>
            <input type="text" id="pageSmsName" placeholder="e.g. Nimal" style="width:100%;padding:10px 12px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;color:var(--text)" />
          </div>
        </div>
        <div class="sms-preview-box" style="margin-bottom:14px">
          <span class="sms-preview-title">💬 SMS Preview:</span>
          <p class="sms-preview-content">${esc(previewText)}</p>
        </div>
        <button type="button" class="btn-primary" onclick="sendPageSmsInvite()" style="padding:11px 20px">
          💬 Send SMS Invite
        </button>
      </div>

      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <h3 style="font-size:1rem;font-weight:800">Connected Registered Friends (${registeredFriends.length})</h3>
          <button type="button" class="btn-primary btn-sm" onclick="openAddFriend()">+ Find Registered User</button>
        </div>
        ${registeredFriends.length ? `
          <div style="display:flex;flex-direction:column;gap:10px">
            ${registeredFriends.map(f => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:12px;background:var(--bg3);border:1px solid var(--border);border-radius:10px">
                <div style="display:flex;align-items:center;gap:10px">
                  <div class="avatar" style="background:${f.color};width:38px;height:38px;font-size:0.9rem">${initials(f.name)}</div>
                  <div>
                    <div style="font-weight:700;font-size:0.9rem">${esc(f.name)}</div>
                    <div style="font-size:0.75rem;color:var(--text2)">@${esc(f.registeredUsername || f.name)} • ${esc(f.note || 'No phone')}</div>
                  </div>
                </div>
                <button class="btn-receive btn-sm" onclick="openAddTransaction('${f.id}')">💸 Share Money</button>
              </div>
            `).join('')}
          </div>
        ` : `
          <p style="font-size:0.86rem;color:var(--text2);text-align:center;padding:18px 0">No registered friends yet. Send an invite or search for registered usernames above!</p>
        `}
      </div>
    </div>
  `;
}

// ──────────────── Render router ────────────────
function navigate(page) {
  if (auth.currentUser?.mustChangeCredentials && page !== 'change-credentials') {
    page = 'change-credentials';
  } else if (page !== 'pending' && page !== 'change-credentials' && hasPendingForCurrentUser()) {
    page = 'pending';
  }
  const accountSections = { 'register-user': 'register', users: 'users', backup: 'backup' };
  if (accountSections[page]) {
    accountSection = accountSections[page];
    page = 'account';
  }
  document.getElementById('appLayout')?.classList.toggle(
    'credentials-required',
    Boolean(auth.currentUser?.mustChangeCredentials)
  );
  currentPage = page;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  document.querySelectorAll('.bottom-nav-item[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  const titles = {
    dashboard: 'Dashboard',
    'register-user': 'Register New User',
    'change-credentials': 'Change Login Details',
    account: 'Account Details',
    users: 'Registered Users',
    pending: 'Pending Assignments',
    friends: 'Registered Friends',
    invite: 'Invite Friends',
    transactions: 'Transactions',
    analytics: 'Analytics & Categories',
    notifications: 'Notifications',
    history: 'History',
    settle: 'Settle Up',
    backup: 'Backup & Export'
  };
  document.getElementById('pageTitle').textContent = titles[page] || page;
  const content = document.getElementById('content');
  content.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'page-enter';
  div.innerHTML = renderPage(page);
  content.appendChild(div);
  bindPageEvents(page);
  updateNotifBadges();
  document.getElementById('sidebar').classList.remove('open');
}

function renderPage(page) {
  switch (page) {
    case 'dashboard': return renderDashboard();
    case 'register-user': return renderRegisterUserPage();
    case 'change-credentials': return renderChangeCredentialsPage();
    case 'account': return renderAccountPage();
    case 'users': return renderRegisteredUsers();
    case 'pending': return renderPendingPage();
    case 'friends': return renderFriends();
    case 'invite': return renderInvitePage();
    case 'transactions': return renderTransactions();
    case 'analytics': return renderAnalytics();
    case 'notifications': return renderNotifications();
    case 'history': return renderHistory();
    case 'settle': return renderSettle();
    case 'backup': return renderBackup();
    default: return '<p>Page not found</p>';
  }
}

// ──────────────── Account pages ────────────────
function renderRegisterUserPage() {
  return `
    <div class="section-heading"><div><h2>➕ Register New User</h2><p>Create login credentials for a new FriendsPay user.</p></div></div>
    <div class="panel auth-panel-inner">
      <form id="registerUserForm" class="auth-form">
        <div class="form-group"><label>Username <span class="req">*</span></label><input id="newUserUsername" required minlength="3" maxlength="30" placeholder="e.g. kasun12" /></div>
        <div class="form-group"><label>Temporary Password <span class="req">*</span></label><input id="newUserPassword" type="password" required minlength="4" placeholder="Give this to the new user" /></div>
        <div class="form-group"><label>Display Name</label><input id="newUserDisplayName" maxlength="50" placeholder="Optional" /></div>
        <div class="form-group"><label>Mobile Number</label><input id="newUserPhone" type="tel" maxlength="20" placeholder="Optional" /></div>
        <button class="btn-auth-submit" type="submit">Create User Account</button>
      </form>
      <div id="registerUserResult" style="display:none;margin-top:16px"></div>
    </div>`;
}

function renderChangeCredentialsPage() {
  setTimeout(() => document.getElementById('changeCredentialsForm')?.addEventListener('submit', handleChangeCredentials), 0);
  return `
    <div class="section-heading"><div><h2>🔐 Change Your Login Details</h2><p>You must change the temporary username or password before using FriendsPay.</p></div></div>
    <div class="panel auth-panel-inner"><form id="changeCredentialsForm" class="auth-form">
      <div class="form-group"><label>New Username <span class="req">*</span></label><input id="changeUsername" required minlength="3" value="${esc(auth.currentUser?.username || '')}" /></div>
      <div class="form-group"><label>New Password <span class="req">*</span></label><input id="changePassword" type="password" required minlength="4" /></div>
      <div class="form-group"><label>Confirm New Password <span class="req">*</span></label><input id="changePasswordConfirm" type="password" required minlength="4" /></div>
      <button class="btn-auth-submit" type="submit">Save New Login Details</button>
    </form></div>`;
}

function renderAccountPage() {
  setTimeout(() => {
    if (accountSection === 'details') document.getElementById('accountDetailsForm')?.addEventListener('submit', updateAccountDetails);
    if (accountSection === 'register') bindRegisterUserPage();
  }, 0);
  const tabs = [
    ['details', '👤 Account Details'],
    ['register', '➕ Register New User'],
    ['users', '👥 Registered Users'],
    ['backup', '💾 Backup & Export']
  ];
  let sectionContent;
  if (accountSection === 'register') sectionContent = renderRegisterUserPage();
  else if (accountSection === 'users') sectionContent = renderRegisteredUsers();
  else if (accountSection === 'backup') sectionContent = renderBackup();
  else sectionContent = renderAccountDetailsForm();
  return `<div class="section-heading"><div><h2>👤 Account Details</h2><p>Manage your profile and account tools.</p></div></div>
    <div class="account-section-tabs" role="tablist">${tabs.map(([key, label]) => `<button type="button" role="tab" aria-selected="${accountSection === key}" class="account-section-tab ${accountSection === key ? 'active' : ''}" onclick="showAccountSection('${key}')">${label}</button>`).join('')}</div>
    <div class="account-section-content">${sectionContent}</div>`;
}

function renderAccountDetailsForm() {
  const user = auth.currentUser || {};
  return `<div class="panel auth-panel-inner"><form id="accountDetailsForm" class="auth-form">
      <div class="form-group"><label for="accountUsername">Username</label><input id="accountUsername" value="${esc(user.username || '')}" readonly aria-describedby="accountUsernameHelp" /><small id="accountUsernameHelp" class="hint">Usernames cannot be changed here.</small></div>
      <div class="form-group"><label>Display Name</label><input id="accountDisplayName" value="${esc(user.displayName || '')}" /></div>
      <div class="form-group"><label>Mobile Number</label><input id="accountPhone" type="tel" value="${esc(user.phone || '')}" /></div>
      <div class="form-group"><label>New Password</label><input id="accountPassword" type="password" minlength="4" placeholder="Leave blank to keep current password" /></div>
      <div class="form-group"><label>Confirm New Password</label><input id="accountPasswordConfirm" type="password" minlength="4" /></div>
      <button class="btn-auth-submit" type="submit">Save Account Details</button>
    </form></div>`;
}

function showAccountSection(section) {
  if (!['details', 'register', 'users', 'backup'].includes(section)) return;
  accountSection = section;
  navigate('account');
}

async function updateAccountDetails(e) {
  e.preventDefault();
  try {
    const password = document.getElementById('accountPassword').value;
    const passwordConfirm = document.getElementById('accountPasswordConfirm').value;
    if (password !== passwordConfirm) return toast('Passwords do not match.', 'error');
    const res = await fetch('/api/auth/update-profile', { method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+auth.token}, body:JSON.stringify({
      username: document.getElementById('accountUsername').value,
      displayName: document.getElementById('accountDisplayName').value,
      phone: document.getElementById('accountPhone').value,
      password
    })});
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not update account details.');
    auth.currentUser = data.user;
    localStorage.setItem('fp_auth_session', JSON.stringify(auth));
    renderUserProfile();
    toast('Account details updated.', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

async function handleChangeCredentials(e) {
  e.preventDefault();
  const username = document.getElementById('changeUsername')?.value.trim();
  const password = document.getElementById('changePassword')?.value;
  const confirm = document.getElementById('changePasswordConfirm')?.value;
  if (password !== confirm) return toast('Passwords do not match.', 'error');
  try {
    const res = await fetch('/api/auth/change-credentials', { method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+auth.token}, body:JSON.stringify({username,password}) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not update login details.');
    auth.currentUser = data.user;
    localStorage.setItem('fp_auth_session', JSON.stringify(auth));
    renderUserProfile();
    toast('Login details updated successfully.', 'success');
    navigate('dashboard');
  } catch (err) { toast(err.message, 'error'); }
}

function bindRegisterUserPage() {
  document.getElementById('registerUserForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('newUserUsername').value.trim();
    const password = document.getElementById('newUserPassword').value;
    const displayName = document.getElementById('newUserDisplayName').value.trim();
    const phone = document.getElementById('newUserPhone').value.trim();
    try {
      const res = await fetch('/api/auth/register-user', { method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+auth.token}, body:JSON.stringify({username,password,displayName,phone}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      const result = document.getElementById('registerUserResult');
      result.style.display = 'block';
      result.innerHTML = `<div class="success-box"><strong>Account created.</strong><br>Username: <b>${esc(data.credentials.username)}</b><br>Temporary password: <b>${esc(data.credentials.password)}</b><br><small>The new user must change these details on first login.</small></div>`;
      e.target.reset();
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ──────────────── Registered Users Directory (Assign Money) ────────────────
function renderRegisteredUsers() {
  setTimeout(() => loadRegisteredUsersList(''), 0);
  return `
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;flex-wrap:wrap;gap:12px">
    <div>
      <h2 style="font-size:1.2rem;font-weight:800">👥 Registered Users</h2>
      <p style="font-size:0.84rem;color:var(--text2)">Select any registered user below to assign money directly.</p>
    </div>
  </div>
  <div class="tx-filters" style="margin-bottom:18px">
    <input type="text" id="regUsersSearchInput" placeholder="Search registered users by name or @username..." oninput="loadRegisteredUsersList(this.value)" style="flex:1;min-width:220px" />
  </div>
  <div id="registeredUsersListContainer" class="friends-grid">
    <div class="empty"><div class="empty-icon">⏳</div><p>Loading registered users...</p></div>
  </div>`;
}

async function loadRegisteredUsersList(query = '') {
  const container = document.getElementById('registeredUsersListContainer');
  if (!container) return;
  const q = (query || '').trim().replace(/^@/, '');
  try {
    const res = await fetch('/api/users/search?q=' + encodeURIComponent(q), {
      headers: auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {}
    });
    if (!res.ok) throw new Error('Failed to load users');
    const data = await res.json();
    const users = data.users || [];

    if (!users.length) {
      container.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">👥</div><p>No registered users found.</p></div>`;
      return;
    }

    container.innerHTML = users.map((u, idx) => {
      const existingFriend = state.friends.find(f =>
        f.registeredUserId === u.id ||
        (f.registeredUsername && f.registeredUsername.toLowerCase() === u.username.toLowerCase())
      );
      const b = existingFriend ? getFriendBalance(existingFriend.id) : 0;
      let balBadge = `<span class="friend-badge badge-clear">Registered</span>`;
      let balText = 'LKR 0.00';
      let balCls = 'zero';
      if (b > 0.01) {
        balBadge = `<span class="friend-badge badge-owed">Owes LKR ${fmt(b)}</span>`;
        balText = `Owes you LKR ${fmt(b)}`;
        balCls = 'positive';
      } else if (b < -0.01) {
        balBadge = `<span class="friend-badge badge-owe">I Owe LKR ${fmt(Math.abs(b))}</span>`;
        balText = `You owe LKR ${fmt(Math.abs(b))}`;
        balCls = 'negative';
      }
      const color = existingFriend ? existingFriend.color : COLORS[idx % COLORS.length];
      const displayName = u.displayName || u.username;

      return `
        <div class="friend-card">
          ${balBadge}
          <div class="avatar" style="background:${color};width:60px;height:60px;font-size:1.35rem;margin:0 auto 10px">${initials(displayName)}</div>
          <div class="friend-name">${esc(displayName)}</div>
          <div class="friend-note">@${esc(u.username)}</div>
          <div class="friend-balance ${balCls}">${balText}</div>
          <div class="friend-quick-actions">
            <button class="btn-receive" onclick="assignMoneyToRegisteredUser('${esc(u.username)}', 'friend_owes_me')">
              🟢 Owes Me
            </button>
          </div>
          ${existingFriend && Math.abs(b) > 0.01 ? `
            <div class="friend-card-actions">
              ${Math.abs(getFriendBalance(existingFriend.id)) > 0.01 && !hasPendingSettlement(existingFriend.id) ? `<button class="btn-primary btn-sm" style="width:100%" onclick="openSettle('${existingFriend.id}')">🤝 Settle</button>` : ''}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">⚠️</div><p>Could not load registered users.</p></div>`;
  }
}

async function assignMoneyToRegisteredUser(username, side = 'friend_owes_me') {
  let friend = state.friends.find(f =>
    f.registeredUsername && f.registeredUsername.toLowerCase() === username.toLowerCase()
  );

  if (!friend) {
    try {
      const res = await fetch('/api/friends/add-registered', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {})
        },
        body: JSON.stringify({ username, color: COLORS[state.friends.length % COLORS.length] })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not select user');
      friend = { ...data.friend, isRegistered: true };
      if (!state.friends.some(f => f.id === friend.id)) {
        state.friends.push(friend);
      }
      save();
    } catch (err) {
      toast(err.message || 'Failed to connect user', 'error');
      return;
    }
  }

  await openAddTransaction(friend.id, side);
}

// ──────────────── Dashboard ────────────────
function renderDashboard() {
  const friendsOweMe = getTotalFriendsOweMe();
  const iOweFriends = getTotalIOweFriends();
  const net = friendsOweMe - iOweFriends;
  const overdueCount = getOverdueCount();
  const recentTx = [...state.transactions].reverse().slice(0, 5);

  // Group friends into both sides
  const friendsWhoOweMe = state.friends.filter(f => getFriendBalance(f.id) > 0.01);
  const friendsIOwe = state.friends.filter(f => getFriendBalance(f.id) < -0.01);
  const settledFriends = state.friends.filter(f => Math.abs(getFriendBalance(f.id)) <= 0.01);

  const renderSideCard = (f, side) => {
    const b = getFriendBalance(f.id);
    const isOweMe = b > 0.01;
    const amountStr = isOweMe ? `+LKR ${fmt(b)}` : `-LKR ${fmt(Math.abs(b))}`;
    const amountCls = isOweMe ? 'positive' : 'negative';

    return `
      <div class="side-friend-card">
        <div class="side-friend-main">
          <div class="side-friend-info">
            <div class="avatar" style="background:${f.color};width:42px;height:42px;font-size:1rem">${initials(f.name)}</div>
            <div>
              <div class="side-friend-name">${esc(f.name)}</div>
              <div class="side-friend-sub">${esc(f.note || 'No phone added')}</div>
            </div>
          </div>
          <div class="side-friend-amount ${amountCls}">
            ${amountStr}
          </div>
        </div>
        <div class="side-friend-actions">
          ${isOweMe ? `<button class="btn-sm btn-receive" onclick="openAddTransaction('${f.id}', 'friend_owes_me')">🟢 Add Owed</button>` : ''}
          ${!hasPendingSettlement(f.id) ? `<button class="btn-primary btn-sm" onclick="openSettle('${f.id}')">🤝 Settle</button>` : ''}
          <button class="btn-outline btn-sm" onclick="openLedger('${f.id}')">📋 Ledger</button>
          <button class="btn-outline btn-sm" onclick="openNotifyFriendModal('${f.id}')">💬 SMS</button>
        </div>
      </div>
    `;
  };

  const leftColumnHtml = friendsWhoOweMe.length ?
    friendsWhoOweMe.map(f => renderSideCard(f, 'left')).join('') :
    `<div class="empty" style="padding:22px 10px">
      <div class="empty-icon" style="font-size:1.8rem">🟢</div>
      <p style="font-weight:700">No friends owe you right now.</p>
      <small style="color:var(--text2)">Click below to record when a friend borrows money</small>
    </div>`;

  const rightColumnHtml = friendsIOwe.length ?
    friendsIOwe.map(f => renderSideCard(f, 'right')).join('') :
    `<div class="empty" style="padding:22px 10px">
      <div class="empty-icon" style="font-size:1.8rem">🔴</div>
      <p style="font-weight:700">You don't owe any friends right now.</p>
      <small style="color:var(--text2)">Click below to record when you borrow money from a friend</small>
    </div>`;

  const recentRows = recentTx.map(tx => txRow(tx, false, true)).join('') ||
    '<div class="empty"><div class="empty-icon">📋</div><p>No transactions yet.</p></div>';

  const overdueBanner = overdueCount > 0 ? `
    <div style="background:#fef2f2;border:1px solid #fecaca;padding:12px 16px;border-radius:var(--radius-sm);color:var(--red);margin-bottom:20px;display:flex;align-items:center;justify-content:space-between">
      <div>⚠️ <strong>${overdueCount} Overdue payment${overdueCount > 1 ? 's' : ''}!</strong> Some friends have passed their agreed pay date.</div>
      <button class="btn-sm btn-danger" onclick="navigate('transactions')">View Overdue</button>
    </div>` : '';

  return `
  ${overdueBanner}
  <div class="stats-grid">
    <div class="stat-card green">
      <div class="stat-icon">💚</div>
      <div class="stat-value">LKR ${fmt(friendsOweMe)}</div>
      <div class="stat-label">Friends Owe Me</div>
      <button class="stat-action-btn green" onclick="openAddTransaction(null, 'friend_owes_me')">+ Add Money</button>
    </div>
    <div class="stat-card red">
      <div class="stat-icon">❤️</div>
      <div class="stat-value">LKR ${fmt(iOweFriends)}</div>
      <div class="stat-label">I Owe Friends</div>
    </div>
    <div class="stat-card purple">
      <div class="stat-icon">${net >= 0 ? '📈' : '📉'}</div>
      <div class="stat-value">${net >= 0 ? '+' : '-'}LKR ${fmt(Math.abs(net))}</div>
      <div class="stat-label">Net Balance</div>
    </div>
    <div class="stat-card">
      <div class="stat-icon">👥</div>
      <div class="stat-value">${getUniqueRegisteredFriends().length}</div>
      <div class="stat-label">Total Friends</div>
    </div>
  </div>


  <!-- Recent Activity -->
  <div class="card" style="margin-top:10px">
    <div class="card-title">🕐 Recent Activity</div>
    <div class="tx-list">${recentRows}</div>
  </div>`;
}

// ──────────────── Friends Page (Both Sides: Left & Right) ────────────────
function renderFriends() {
  const friendsOweMe = getTotalFriendsOweMe();
  const iOweFriends = getTotalIOweFriends();

  const friendsWhoOweMe = state.friends.filter(f => getFriendBalance(f.id) > 0.01);
  const friendsIOwe = state.friends.filter(f => getFriendBalance(f.id) < -0.01);
  const settledFriends = state.friends.filter(f => Math.abs(getFriendBalance(f.id)) <= 0.01);

  const friendFullCard = (f, badgeCls, badgeText, balCls, balText) => `
    <div class="friend-card">
      <span class="friend-badge ${badgeCls}">${badgeText}</span>
      <div class="avatar" style="background:${f.color};width:60px;height:60px;font-size:1.4rem;margin:0 auto 10px">${initials(f.name)}</div>
      <div class="friend-name">${esc(f.name)}</div>
      <div class="friend-note">${esc(f.note || 'No phone added')}</div>
      <div class="friend-balance ${balCls}">${balText}</div>
      
      <div class="friend-quick-actions" style="margin-bottom:8px">
        <button class="btn-receive" onclick="openAddTransaction('${f.id}', 'friend_owes_me')">
          🟢 Owes Me
        </button>
      </div>

      <div class="friend-card-actions">
        ${Math.abs(getFriendBalance(f.id)) > 0.01 && !hasPendingSettlement(f.id) ? `<button class="btn-primary btn-sm" onclick="openSettle('${f.id}')">🤝 Settle</button>` : ''}
        <button class="btn-outline" onclick="openLedger('${f.id}')">📋 Ledger</button>
        <button class="btn-outline" onclick="openNotifyFriendModal('${f.id}')">💬 SMS</button>
        <button class="btn-outline" onclick="openEditFriend('${f.id}')">✏️ Edit</button>
        <button class="btn-danger btn-sm" onclick="deleteFriend('${f.id}')">🗑</button>
      </div>
    </div>
  `;

  const leftCards = friendsWhoOweMe.map(f => {
    const b = getFriendBalance(f.id);
    return friendFullCard(f, 'badge-owed', `Owes LKR ${fmt(b)}`, 'positive', `Owes you LKR ${fmt(b)}`);
  }).join('');

  const rightCards = friendsIOwe.map(f => {
    const b = Math.abs(getFriendBalance(f.id));
    return friendFullCard(f, 'badge-owe', `I Owe LKR ${fmt(b)}`, 'negative', `You owe LKR ${fmt(b)}`);
  }).join('');

  const settledCards = settledFriends.map(f => {
    return friendFullCard(f, 'badge-clear', 'Settled ✓', 'zero', 'LKR 0.00 (Settled)');
  }).join('');

  return `
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px">
    <div>
      <h2 style="font-size:1.2rem;font-weight:800">👥 Friends & Balances (Both Sides)</h2>
      <p style="font-size:0.84rem;color:var(--text2)">Left: Friends who owe you • Right: Friends you owe</p>
    </div>
    <div style="display:flex;gap:10px">
      <button class="btn-secondary" onclick="openInviteModal()">✉️ Invite via SMS</button>
      <button class="btn-primary" onclick="openAddFriend()">+ Add Friend</button>
    </div>
  </div>

  ${!state.friends.length ? `
    <div class="empty">
      <div class="empty-icon">👥</div>
      <p style="font-weight:700">No friends added yet.</p>
      <p style="font-size:0.85rem;color:var(--text2);margin-top:6px">Click below to add your friends and track both sides!</p>
      <div style="margin-top:16px;display:flex;gap:10px;justify-content:center">
        <button class="btn-primary" onclick="openAddFriend()">+ Add Friend</button>
        <button class="btn-secondary" onclick="openInviteModal()">✉️ Invite via SMS</button>
      </div>
    </div>
  ` : `
    <!-- BOTH SIDES GRID -->
    <div class="both-sides-dashboard-grid">
      <!-- LEFT SIDE: Friends Who Owe Me -->
      <div class="side-column side-left">
        <div class="side-column-header">
          <div class="side-header-title">
            <span style="font-size:1.3rem">🟢</span>
            <div>
              <h3>Friends Who Owe Me (${friendsWhoOweMe.length})</h3>
              <small style="color:var(--text2)">Total you will collect</small>
            </div>
          </div>
          <span class="side-total-badge green">+LKR ${fmt(friendsOweMe)}</span>
        </div>
        ${leftCards ? `<div class="friends-grid" style="grid-template-columns:1fr;gap:12px">${leftCards}</div>` : `
          <div class="empty" style="padding:24px 10px">
            <div class="empty-icon" style="font-size:1.8rem">🟢</div>
            <p style="font-weight:700">No friends owe you right now.</p>
          </div>
        `}
      </div>

      <!-- RIGHT SIDE: Friends I Owe -->
      <div class="side-column side-right">
        <div class="side-column-header">
          <div class="side-header-title">
            <span style="font-size:1.3rem">🔴</span>
            <div>
              <h3>Friends I Owe (${friendsIOwe.length})</h3>
              <small style="color:var(--text2)">Total you need to pay</small>
            </div>
          </div>
          <span class="side-total-badge red">-LKR ${fmt(iOweFriends)}</span>
        </div>
        ${rightCards ? `<div class="friends-grid" style="grid-template-columns:1fr;gap:12px">${rightCards}</div>` : `
          <div class="empty" style="padding:24px 10px">
            <div class="empty-icon" style="font-size:1.8rem">🔴</div>
            <p style="font-weight:700">You don't owe any friends right now.</p>
          </div>
        `}
      </div>
    </div>

  `}
  `;
}

// ──────────────── Analytics & Category Breakdown Page ────────────────
function renderAnalytics() {
  const friendsOweMe = getTotalFriendsOweMe();
  const iOweFriends = getTotalIOweFriends();

  // Category breakdown for money lent / owed
  const catTotals = {};
  Object.keys(CATEGORIES).forEach(k => catTotals[k] = 0);

  state.transactions.forEach(tx => {
    const cat = tx.category || 'general';
    if (!catTotals[cat]) catTotals[cat] = 0;
    catTotals[cat] += tx.amount;
  });

  const totalSpent = Object.values(catTotals).reduce((a, b) => a + b, 0) || 1;

  const catRows = Object.entries(catTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([catKey, total]) => {
      const catInfo = CATEGORIES[catKey] || { name: catKey, icon: '🗂' };
      const pct = Math.min(100, Math.round((total / totalSpent) * 100));
      return `
        <div class="category-progress-item">
          <div class="category-progress-header">
            <span>${catInfo.icon} ${catInfo.name}</span>
            <span>LKR ${fmt(total)} (${pct}%)</span>
          </div>
          <div class="cat-bar-container">
            <div class="cat-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>`;
    }).join('');

  // Top friends with highest debts
  const topDebtors = [...state.friends]
    .map(f => ({ name: f.name, bal: getFriendBalance(f.id) }))
    .filter(x => Math.abs(x.bal) > 0.01)
    .sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));

  const debtorRows = topDebtors.map(d => `
    <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:.92rem">
      <span>${esc(d.name)}</span>
      <span style="font-weight:700;color:${d.bal > 0 ? 'var(--green)' : 'var(--red)'}">
        ${d.bal > 0 ? 'Owes Me LKR ' + fmt(d.bal) : 'I Owe LKR ' + fmt(Math.abs(d.bal))}
      </span>
    </div>
  `).join('') || '<p style="color:var(--text2);font-size:.88rem">All friends are settled up!</p>';

  return `
  <div class="stats-grid" style="margin-bottom:24px">
    <div class="stat-card green">
      <div class="stat-icon">💰</div>
      <div class="stat-value">LKR ${fmt(friendsOweMe)}</div>
      <div class="stat-label">Total Lent to Friends</div>
    </div>
    <div class="stat-card red">
      <div class="stat-icon">💸</div>
      <div class="stat-value">LKR ${fmt(iOweFriends)}</div>
      <div class="stat-label">Total Borrowed from Friends</div>
    </div>
    <div class="stat-card purple">
      <div class="stat-icon">📊</div>
      <div class="stat-value">${state.transactions.length}</div>
      <div class="stat-label">Total Records Logged</div>
    </div>
  </div>

  <div class="analytics-grid">
    <div class="card">
      <div class="card-title">🏷️ Spending by Category</div>
      <div>${catRows}</div>
    </div>
    <div class="card">
      <div class="card-title">👥 Top Friend Balances</div>
      <div>${debtorRows}</div>
    </div>
  </div>`;
}

// ──────────────── Notifications Page ────────────────
function hasPendingForCurrentUser() {
  return (state.transactions || []).some(tx =>
    (tx.approvalStatus === 'pending' && (tx.approvalUserId ? tx.approvalUserId === auth.currentUser?.id : tx.creatorUserId !== auth.currentUser?.id)) ||
    (tx.approvalStatus === 'rejected' && !tx.rejectionCleared && tx.creatorUserId === auth.currentUser?.id)
  );
}

function navigateAfterPendingUpdate() {
  navigate(hasPendingForCurrentUser() ? 'pending' : 'dashboard');
}

function renderPendingPage() {
  // The API maps each shared debt to the signed-in user's point of view.
  // Pending assignments therefore appear as "I owe friend" for the recipient.
  const items = (state.transactions || []).filter(tx =>
    tx.approvalStatus === 'pending' ||
    (tx.approvalStatus === 'rejected' && !tx.rejectionCleared && tx.creatorUserId === auth.currentUser?.id)
  );
  if (!items.length) {
    return `<div class="section-heading"><div><h2>⏳ Pending Assignments</h2><p>Money assignments waiting for review.</p></div></div><div class="empty"><div class="empty-icon">⏳</div><p>No pending assignments.</p></div>`;
  }
  const rows = items.map(tx => {
    const friend = friendById(tx.friendId);
    const rejected = tx.approvalStatus === 'rejected';
    const awaitingMe = tx.approvalStatus === 'pending' && (tx.approvalUserId ? tx.approvalUserId === auth.currentUser?.id : tx.creatorUserId !== auth.currentUser?.id);
    const controls = rejected
      ? `<div class="pending-rejection"><strong>Rejected</strong><p>${esc(tx.rejectionReason || 'No reason provided')}</p><button class="btn-secondary btn-sm" onclick="clearRejection('${tx.id}')">Clear message</button></div>`
      : awaitingMe ? `<div class="pending-actions"><button class="btn-primary btn-sm" onclick="respondPending('${tx.id}','accepted')">Accept</button><button class="btn-danger btn-sm" onclick="showRejectReason('${tx.id}')">Reject</button></div><div class="pending-reject-form" id="rejectForm-${tx.id}" style="display:none"><label for="rejectReason-${tx.id}">Reason for rejection (required)</label><textarea id="rejectReason-${tx.id}" rows="2" maxlength="300" placeholder="Explain why you are rejecting this assignment"></textarea><button class="btn-danger btn-sm" onclick="submitPendingRejection('${tx.id}')">Submit rejection</button></div>`
      : `<p class="pending-waiting-note">Waiting for the other user to accept or reject.</p>`;
    const photos = (Array.isArray(tx.proofImages) ? tx.proofImages : []).filter(src => typeof src === 'string' && src.startsWith('data:image/'));
    const photoPreview = photos.length ? `<div class="proof-preview">${photos.map((src, i) => `<a class="proof-thumb" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Proof photo ${i + 1}"><span>View photo ${i + 1}</span></a>`).join('')}</div>` : '';
    return `<article class="pending-assignment ${rejected ? 'is-rejected' : ''}"><div class="pending-assignment-top"><strong>${esc(friend?.name || 'Friend')}</strong><span class="pending-status ${rejected ? 'rejected' : ''}">${rejected ? 'Rejected' : awaitingMe ? 'Awaiting your review' : 'Waiting for approval'}</span></div><div class="pending-assignment-amount">LKR ${fmt(tx.amount)}</div><p class="pending-assignment-reason">${esc(tx.desc || 'Money assigned')}</p><small>${tx.date ? new Date(tx.date).toLocaleDateString('en-LK') : ''}</small>${photoPreview}${controls}</article>`;
  }).join('');
  return `<div class="section-heading"><div><h2>⏳ Pending Transactions</h2><p>Review requests addressed to you or track requests awaiting the other user.</p></div></div><div class="pending-assignment-list">${rows}</div>`;
}

async function clearRejection(transactionId) {
  try {
    const res = await fetch('/api/transactions/clear-rejection', { method:'POST', headers:{'Content-Type':'application/json', ...(auth.token ? {Authorization:'Bearer '+auth.token} : {})}, body:JSON.stringify({transactionId}) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Could not clear message');
    await load(); navigateAfterPendingUpdate();
  } catch (err) { toast(err.message, 'error'); }
}

async function respondPending(transactionId, decision) {
  try {
    const res = await fetch('/api/transactions/respond', { method:'POST', headers:{'Content-Type':'application/json', ...(auth.token ? {Authorization:'Bearer '+auth.token} : {})}, body:JSON.stringify({transactionId, decision}) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Could not update assignment');
    await load(); navigateAfterPendingUpdate(); toast(decision === 'accepted' ? 'Assignment accepted and added to your dashboard.' : 'Assignment rejected.', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

function showRejectReason(transactionId) {
  const form = document.getElementById(`rejectForm-${transactionId}`);
  if (form) { form.style.display = 'grid'; document.getElementById(`rejectReason-${transactionId}`)?.focus(); }
}

async function submitPendingRejection(transactionId) {
  const reason = document.getElementById(`rejectReason-${transactionId}`)?.value.trim();
  if (!reason) { toast('Enter a reason before submitting the rejection.', 'error'); return; }
  try {
    const res = await fetch('/api/transactions/respond', { method:'POST', headers:{'Content-Type':'application/json', ...(auth.token ? {Authorization:'Bearer '+auth.token} : {})}, body:JSON.stringify({transactionId, decision:'rejected', reason}) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Could not reject assignment');
    await load(); navigateAfterPendingUpdate(); toast('Assignment rejected.', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

// ──────────────── Notifications Page ────────────────
function renderNotifications() {
  const visibleNotifs = (state.notifications || []).filter(n => auth.currentUser ? n.recipientUserId === auth.currentUser.id : !n.recipientUserId);
  const notifs = [...visibleNotifs].reverse();
  visibleNotifs.forEach(n => n.read = true);
  save();

  if (!notifs.length) {
    return `<div class="empty"><div class="empty-icon">🔔</div><p>No notifications yet. When you record money owed, notifications will show here!</p></div>`;
  }

  const rows = notifs.map(n => {
    const timeStr = new Date(n.date).toLocaleString('en-LK', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
    const smsUrl = getSmsLink(n.phone, n.message);

    return `<div class="notif-item">
      <div class="notif-icon">💬</div>
      <div class="notif-body">
        <div class="notif-title">${n.senderUserId && n.senderUserId !== auth.currentUser?.id ? '🔔 Notification from' : '💬 Notification for'} <strong>${esc(n.friendName)}</strong></div>
        <div class="notif-text">${esc(n.message)}</div>
        <div class="notif-meta">
          <span>🕒 ${timeStr}</span>
          <span style="color:var(--green)">✓ Recorded</span>
        </div>
      </div>
      <div class="notif-actions">
        <a href="${smsUrl}" class="btn-sms btn-sm">💬 SMS</a>
        <button class="btn-secondary btn-sm" onclick="copyText('${escapeForJs(n.message)}')">📋 Copy</button>
        <button class="btn-danger btn-sm" onclick="deleteNotification('${n.id}')">Delete</button>
      </div>
    </div>`;
  }).join('');

  return `
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px">
    <h2 style="font-size:1rem;color:var(--text2)">${notifs.length} notification${notifs.length !== 1 ? 's' : ''} sent</h2>
    <button class="btn-secondary btn-sm" onclick="clearAllNotifications()">Clear All</button>
  </div>
  <div class="notif-list">${rows}</div>`;
}

async function deleteNotification(notificationId) {
  state.notifications = (state.notifications || []).filter(n => n.id !== notificationId);
  const saved = await save();
  if (!saved) return toast('Could not delete notification. Check your connection.', 'error');
  navigate('notifications');
}

async function clearAllNotifications() {
  if (!confirm('Clear all notifications?')) return;
  state.notifications = (state.notifications || []).filter(n => auth.currentUser && n.recipientUserId !== auth.currentUser.id);
  const saved = await save();
  if (!saved) return toast('Could not clear notifications. Check your connection.', 'error');
  navigate('notifications');
  toast('Notifications cleared', 'default');
}

// ──────────────── Transactions Page ────────────────
function renderTransactions() {
  const friendOpts = state.friends.map(f =>
    `<option value="${f.id}">${esc(f.name)}</option>`
  ).join('');

  const rows = [...state.transactions].reverse().map(tx => txRow(tx, true)).join('') ||
    '<div class="empty"><div class="empty-icon">💳</div><p>No transactions yet. Click "+ Add Money Owed" to add one!</p></div>';

  return `
  <div class="tx-filters">
    <select id="filterType">
      <option value="">All Types</option>
      <option value="friend_owes_me">Friend Owes Me</option>
      <option value="i_owe_friend">I Owe Friend</option>
      <option value="payment">Settled Payments</option>
      <option value="overdue">🚨 Overdue Only</option>
      <option value="adjustment">Balance Adjustments</option>
    </select>
    <select id="filterFriend">
      <option value="">All Friends</option>
      ${friendOpts}
    </select>
    <select id="filterCategory">
      <option value="">All Categories</option>
      <option value="food">🍔 Food & Dining</option>
      <option value="tea">☕ Tea & Snacks</option>
      <option value="travel">🚕 Travel & Transport</option>
      <option value="shopping">🛍 Shopping</option>
      <option value="bills">💡 Bills & Utilities</option>
      <option value="entertainment">🎬 Entertainment</option>
      <option value="general">🗂 General / Cash</option>
    </select>
    <input type="text" id="filterSearch" placeholder="🔍 Search description..." style="flex:1;min-width:140px" />
  </div>
  <div class="tx-list" id="txListContainer">${rows}</div>`;
}

// ──────────────── History Page ────────────────
function renderHistory() {
  if (!state.transactions.length)
    return `<div class="section-heading"><div><h2>📋 History</h2></div></div><div class="empty"><div class="empty-icon">📋</div><p>No transaction history yet.</p></div>`;

  const groups = {};
  [...state.transactions].reverse().forEach(tx => {
    const d = new Date(tx.createdAt).toLocaleDateString('en-LK', { year: 'numeric', month: 'long', day: 'numeric' });
    if (!groups[d]) groups[d] = [];
    groups[d].push(tx);
  });

  return `<div class="section-heading"><div><h2>📋 History</h2><p>${state.transactions.length} transaction records</p></div></div>` + Object.entries(groups).map(([date, txs]) =>
    `<div class="history-group">
      <div class="history-date">${date}</div>
      <div class="tx-list">${txs.map(tx => txRow(tx, false, true)).join('')}</div>
    </div>`
  ).join('');
}

async function deleteAllHistory() {
  if (!state.transactions.length || !confirm('Delete all transaction history and balances for your account? This cannot be undone.')) return;
  try {
    const res = await fetch('/api/transactions/delete-all', { method:'POST', headers:{'Content-Type':'application/json', ...(auth.token ? {Authorization:'Bearer '+auth.token} : {})} });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Could not delete history');
    state.transactions = [];
    await load(); navigate('history'); toast('Transaction history deleted.', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

// ──────────────── Settle Page ────────────────
function renderSettle() {
  const activeDebts = state.friends
    .map(f => ({ f, b: getFriendBalance(f.id) }))
    .filter(x => Math.abs(x.b) > 0.01);

  const settledHistory = state.friends.filter(f =>
    Math.abs(getFriendBalance(f.id)) <= 0.01 &&
    state.transactions.some(tx => tx.friendId === f.id && (tx.type === 'payment' || tx.type === 'settle'))
  );
  const settledHistoryPanel = settledHistory.length ? `<div class="card settlement-history-card"><div class="card-title">✅ Recently Settled</div><div class="settle-cards">${settledHistory.map(f => {
    const latest = [...state.transactions].reverse().find(tx => tx.friendId === f.id && (tx.type === 'payment' || tx.type === 'settle'));
    const status = latest?.approvalStatus || 'accepted';
    return `<div class="settle-card"><div class="settle-info"><div class="settle-title">${esc(f.name)}</div><div class="settle-sub">Latest settlement: ${esc(status)}</div></div><div class="settle-amount" style="color:var(--green)">LKR ${fmt(latest?.amount || 0)}</div><button class="btn-outline btn-sm" onclick="showSettlementStatus('${f.id}')">📋 View Status</button></div>`;
  }).join('')}</div></div>` : '';

  if (!activeDebts.length)
    return `<div class="empty"><div class="empty-icon">🎉</div><p>All settled up! No outstanding balances with any friend.</p></div>${settledHistoryPanel}`;

  const cards = activeDebts.map(({ f, b }) => {
    const isFriendOwes = b > 0;
    const title = isFriendOwes
      ? `<b>${esc(f.name)}</b> owes you LKR ${fmt(b)}`
      : `You owe <b>${esc(f.name)}</b> LKR ${fmt(Math.abs(b))}`;
    const latestSettlement = [...state.transactions].reverse().find(tx => tx.friendId === f.id && (tx.type === 'payment' || tx.type === 'settle'));
    const statusText = latestSettlement?.approvalStatus || 'No settlement request';
    const settlementPending = hasPendingSettlement(f.id);
    const sub = isFriendOwes
      ? `Request repayment from ${esc(f.name)} · Latest status: ${esc(statusText)}`
      : `${settlementPending ? 'Settlement awaiting approval' : `Submit payment for ${esc(f.name)}`} · Latest status: ${esc(statusText)}`;

    return `<div class="settle-card">
      <div class="avatar" style="background:${f.color}">${initials(f.name)}</div>
      <div class="settle-info">
        <div class="settle-title">${title}</div>
        <div class="settle-sub">${sub}</div>
      </div>
      <div class="settle-amount" style="color:${isFriendOwes ? 'var(--green)' : 'var(--red)'}">
        LKR ${fmt(Math.abs(b))}
      </div>
      <button class="btn-outline btn-sm" onclick="showSettlementStatus('${f.id}')">📋 View Status</button>
      ${!settlementPending ? `<button class="btn-primary btn-sm" onclick="openSettle('${f.id}')">Settle Up</button>` : ''}
    </div>`;
  }).join('');

  return `
  <div class="card">
    <div class="card-title">🤝 Outstanding Balances to Settle</div>
    <div class="settle-cards">${cards}</div>
  </div>${settledHistoryPanel}`;
}

// ──────────────── Backup & Export Page ────────────────
function renderBackup() {
  return `
  <div class="backup-grid">
    <div class="backup-card">
      <div class="icon">📥</div>
      <h3>Export Backup (JSON)</h3>
      <p>Download a complete backup of all your friends, transactions, and balances. Save it safely so you never lose your records.</p>
      <button class="btn-primary" onclick="exportDataJson()">Download Backup</button>
    </div>

    <div class="backup-card">
      <div class="icon">📊</div>
      <h3>Export to Excel / CSV</h3>
      <p>Download a clean CSV spreadsheet file containing all transaction details, dates, amounts, and friend names.</p>
      <button class="btn-primary" onclick="exportDataCsv()">Export Spreadsheet</button>
    </div>

    <div class="backup-card">
      <div class="icon">📤</div>
      <h3>Restore From Backup</h3>
      <p>Upload a previously exported backup file to restore your friend records and transactions.</p>
      <input type="file" id="restoreFileInput" accept=".json" style="display:none" onchange="importDataJson(event)" />
      <button class="btn-secondary" onclick="document.getElementById('restoreFileInput').click()">Select Backup File</button>
    </div>

  </div>`;
}

// ──────────────── TX Row ────────────────
function openTransactionDetails(transactionId) {
  const tx = state.transactions.find(item => item.id === transactionId);
  if (!tx) return toast('Transaction details are unavailable.', 'error');

  let modal = document.getElementById('transactionDetailModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'transactionDetailModal';
    modal.className = 'modal modal-lg';
    document.body.appendChild(modal);
  }

  const friend = friendById(tx.friendId);
  const proofs = (Array.isArray(tx.proofImages) ? tx.proofImages : [])
    .filter(src => typeof src === 'string' && src.startsWith('data:image/'));
  const typeLabel = tx.type === 'payment' || tx.type === 'settle'
    ? 'Settlement'
    : tx.type === 'i_owe_friend' || tx.type === 'friend_gave_me'
      ? 'You owe friend'
      : tx.type === 'adjustment' ? 'Balance adjustment' : 'Friend owes you';
  const statusLabel = tx.approvalStatus
    ? tx.approvalStatus.charAt(0).toUpperCase() + tx.approvalStatus.slice(1)
    : 'Recorded';
  const category = CATEGORIES[tx.category]?.name || tx.category || 'General';
  const method = tx.paymentMethod ? tx.paymentMethod.replace(/_/g, ' ') : 'Not specified';
  const proofMarkup = proofs.length
    ? `<div class="proof-preview transaction-detail-proofs">${proofs.map((src, i) => `<a class="proof-thumb" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Transaction proof ${i + 1}"><span>Open proof ${i + 1}</span></a>`).join('')}</div>`
    : '<p class="transaction-detail-empty-proof">No proof photos attached.</p>';

  modal.innerHTML = `
    <div class="modal-header"><h2>🧾 Transaction Details</h2><button class="modal-close" type="button" aria-label="Close" onclick="closeModal('transactionDetailModal')">✕</button></div>
    <div class="modal-body">
      <div class="transaction-detail-summary"><span>${esc(typeLabel)} · ${esc(friend?.name || 'Friend')}</span><strong>LKR ${fmt(tx.amount)}</strong><p>${esc(tx.desc || 'No description')}</p></div>
      <dl class="transaction-detail-grid">
        <div><dt>Date</dt><dd>${esc(tx.date ? new Date(tx.date).toLocaleDateString('en-LK') : new Date(tx.createdAt).toLocaleDateString('en-LK'))}</dd></div>
        <div><dt>Category</dt><dd>${esc(category)}</dd></div>
        <div><dt>Payment method</dt><dd>${esc(method)}</dd></div>
        <div><dt>Status</dt><dd>${esc(statusLabel)}</dd></div>
        ${tx.dueDate ? `<div><dt>Due date</dt><dd>${esc(new Date(tx.dueDate).toLocaleDateString('en-LK'))}</dd></div>` : ''}
        ${tx.rejectionReason ? `<div class="transaction-detail-rejection"><dt>Rejection reason</dt><dd>${esc(tx.rejectionReason)}</dd></div>` : ''}
      </dl>
      <h3 class="transaction-detail-proof-title">Proof photos (${proofs.length})</h3>
      ${proofMarkup}
    </div>
    <div class="modal-footer"><button class="btn-secondary" type="button" onclick="closeModal('transactionDetailModal')">Close</button></div>`;
  openModal('transactionDetailModal');
}

function txRow(tx, showDelete = false, showDetails = false) {
  let icon = '🟢';
  let amtCls = 'income';
  let metaPrefix = '';
  const overdue = isTxOverdue(tx);

  const friend = tx.friendId ? friendById(tx.friendId) : null;
  const friendName = friend ? friend.name : 'Friend';

  if (tx.type === 'friend_owes_me' || tx.type === 'owe' || tx.type === 'i_gave_friend') {
    icon = '🟢';
    amtCls = 'income';
    metaPrefix = `${friendName} owes me`;
  } else if (tx.type === 'i_owe_friend' || tx.type === 'friend_gave_me') {
    icon = '🔴';
    amtCls = 'expense';
    metaPrefix = `I owe ${friendName}`;
  } else if (tx.type === 'payment' || tx.type === 'settle') {
    icon = '🤝';
    amtCls = 'payment';
    metaPrefix = `Settled with ${friendName}`;
  } else if (tx.type === 'adjustment') {
    icon = '⚖️';
    amtCls = tx.delta >= 0 ? 'income' : 'expense';
    metaPrefix = `Adjustment with ${friendName}`;
  }

  const catInfo = CATEGORIES[tx.category] || { name: tx.category || 'general' };
  const metaParts = [
    tx.date ? new Date(tx.date).toLocaleDateString('en-LK') : '',
    metaPrefix,
    catInfo.name,
    tx.dueDate ? `Due: ${new Date(tx.dueDate).toLocaleDateString('en-LK')}` : '',
  ].filter(Boolean).join(' · ');

  const detailAttrs = showDetails
    ? ` is-clickable" role="button" tabindex="0" aria-label="View details for ${esc(tx.desc || 'transaction')}" onclick="openTransactionDetails('${tx.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openTransactionDetails('${tx.id}')}"`
    : '"';
  return `<div class="tx-item${detailAttrs} data-id="${tx.id}" data-type="${tx.type}" data-friend="${tx.friendId || ''}">
    <div class="tx-icon">${icon}</div>
    <div class="tx-info">
      <div class="tx-desc">
        ${esc(tx.desc)}
        ${overdue ? '<span class="badge-overdue" style="margin-left:8px">🚨 OVERDUE</span>' : ''}
      </div>
      <div class="tx-meta">${esc(metaParts)}</div>
    </div>
    <div class="tx-amount ${amtCls}">LKR ${fmt(tx.amount)}</div>
    ${showDelete ? `<button class="tx-delete" title="Delete" onclick="deleteTx('${tx.id}')">🗑</button>` : ''}
  </div>`;
}

// ──────────────── Helpers ────────────────
function fmt(n) { return Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function initials(name) { return (name || '').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?'; }
function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function escapeForJs(s) { return String(s || '').replace(/'/g, "\\'").replace(/\n/g, '\\n'); }
function friendById(id) { return state.friends.find(f => f.id === id); }

function getSmsLink(phone, message) {
  const cleanPhone = (phone || '').replace(/[^0-9+]/g, '');
  const encodedMsg = encodeURIComponent(message || '');
  if (cleanPhone) {
    return `sms:${cleanPhone}?&body=${encodedMsg}`;
  }
  return `sms:?&body=${encodedMsg}`;
}

function sendNativeSms(phone, message) {
  if (navigator.share) {
    navigator.share({
      title: 'FriendsPay SMS Reminder',
      text: message
    }).catch(() => { });
  } else {
    window.location.href = getSmsLink(phone, message);
  }
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => {
    toast('Copied to clipboard ✓', 'success');
  }).catch(() => {
    toast('Unable to copy', 'error');
  });
}

// ──────────────── Friend Ledger Modal ────────────────
let currentLedgerFriendId = null;

function openLedger(friendId) {
  currentLedgerFriendId = friendId;
  const f = friendById(friendId);
  if (!f) return;

  const friendTx = state.transactions.filter(t => t.friendId === friendId);
  const currentBal = getFriendBalance(friendId);

  let totalLent = 0;
  let totalBorrowed = 0;
  let totalSettled = 0;

  friendTx.forEach(tx => {
    if (tx.type === 'friend_owes_me' || tx.type === 'owe') totalLent += tx.amount;
    else if (tx.type === 'i_owe_friend') totalBorrowed += tx.amount;
    else if (tx.type === 'payment' || tx.type === 'settle') totalSettled += tx.amount;
  });

  document.getElementById('ledgerFriendTitle').textContent = `📋 Statement – ${f.name}`;

  const tableRows = friendTx.map(tx => {
    const isLent = tx.type === 'friend_owes_me' || tx.type === 'owe';
    const isBorrow = tx.type === 'i_owe_friend';
    const typeLabel = isLent ? '🟢 Lent (Owed)' : isBorrow ? '🔴 Borrowed' : '🤝 Settled';
    const color = isLent ? 'var(--green)' : isBorrow ? 'var(--red)' : 'var(--accent)';
    return `
      <tr>
        <td>${tx.date || new Date(tx.createdAt).toLocaleDateString('en-LK')}</td>
        <td><strong>${esc(tx.desc)}</strong></td>
        <td><span style="color:${color};font-weight:600">${typeLabel}</span></td>
        <td style="font-weight:700;color:${color}">LKR ${fmt(tx.amount)}</td>
      </tr>`;
  }).join('') || '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--text2)">No records with this friend yet.</td></tr>';

  document.getElementById('ledgerModalBody').innerHTML = `
    <div class="ledger-header-stats">
      <div class="ledger-stat-box">
        <small style="color:var(--text2)">Total Lent</small>
        <div class="val" style="color:var(--green)">LKR ${fmt(totalLent)}</div>
      </div>
      <div class="ledger-stat-box">
        <small style="color:var(--text2)">Total Borrowed</small>
        <div class="val" style="color:var(--red)">LKR ${fmt(totalBorrowed)}</div>
      </div>
      <div class="ledger-stat-box">
        <small style="color:var(--text2)">Current Balance</small>
        <div class="val" style="color:${currentBal > 0 ? 'var(--green)' : currentBal < 0 ? 'var(--red)' : 'var(--text)'}">
          ${currentBal > 0 ? 'Owes LKR ' + fmt(currentBal) : currentBal < 0 ? 'You owe LKR ' + fmt(Math.abs(currentBal)) : 'Settled (LKR 0.00)'}
        </div>
      </div>
    </div>
    <div style="max-height:360px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--radius-sm)">
      <table class="ledger-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Description</th>
            <th>Type</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows}
        </tbody>
      </table>
    </div>`;

  document.getElementById('downloadLedgerBtn').onclick = () => exportFriendStatementCsv(f, friendTx, currentBal);
  document.getElementById('smsLedgerBtn').onclick = () => {
    closeModal('ledgerModal');
    openNotifyFriendModal(f.id);
  };

  openModal('ledgerModal');
}

function exportFriendStatementCsv(friend, txs, balance) {
  let csv = `Date,Description,Type,Amount (LKR)\n`;
  txs.forEach(t => {
    csv += `"${t.date || ''}","${(t.desc || '').replace(/"/g, '""')}","${t.type}",${t.amount}\n`;
  });
  csv += `\nNet Balance,${balance > 0 ? 'Friend Owes' : 'I Owe'},,${Math.abs(balance)}\n`;

  downloadBlob(csv, `Statement_${friend.name}_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
  toast(`Exported statement for ${friend.name} ✓`, 'success');
}

// ──────────────── Friends CRUD ────────────────
let editingFriendId = null;

function openAddFriend() {
  closeAllModals();
  navigate('users');
}

function switchToInviteTab(suggestedName = '') {
  document.getElementById('fTabInvite')?.classList.add('active');
  document.getElementById('fTabSearch')?.classList.remove('active');
  const secInvite = document.getElementById('sectionInviteDirect');
  const secSearch = document.getElementById('sectionSearchRegistered');
  if (secInvite) secInvite.style.display = 'block';
  if (secSearch) secSearch.style.display = 'none';
  if (suggestedName) {
    const nameInput = document.getElementById('directInviteName');
    if (nameInput) nameInput.value = suggestedName;
  }
}

function openEditFriend(id) {
  const f = friendById(id);
  if (!f) return;
  editingFriendId = id;
  const nameInput = document.getElementById('editFriendName');
  const noteInput = document.getElementById('editFriendNote');
  if (nameInput) nameInput.value = f.name;
  if (noteInput) noteInput.value = f.note || '';
  selectedColor = f.color || COLORS[0];
  renderEditColorPicker();
  openModal('editFriendModal');
}

function renderEditColorPicker() {
  const container = document.getElementById('editColorPicker');
  if (!container) return;
  container.innerHTML = COLORS.map(c =>
    `<div class="color-swatch ${c === selectedColor ? 'selected' : ''}" style="background:${c}" data-color="${c}"></div>`
  ).join('');
  container.querySelectorAll('.color-swatch').forEach(sw => {
    sw.addEventListener('click', () => {
      selectedColor = sw.dataset.color;
      container.querySelectorAll('.color-swatch').forEach(s => s.classList.toggle('selected', s === sw));
    });
  });
}

function saveEditedFriend() {
  if (!editingFriendId) return;
  const f = friendById(editingFriendId);
  if (!f) return;
  const name = document.getElementById('editFriendName')?.value.trim();
  const note = document.getElementById('editFriendNote')?.value.trim();
  if (!name) { toast('Please enter friend name', 'error'); return; }
  f.name = name;
  f.color = selectedColor;
  f.note = note;
  save();
  closeModal('editFriendModal');
  toast(`Friend "${name}" updated ✓`, 'success');
  navigate(currentPage);
}

function deleteFriend(id) {
  const f = friendById(id);
  if (!confirm(`Delete ${f ? f.name : 'this friend'}? All their records will be deleted.`)) return;
  state.friends = state.friends.filter(x => x.id !== id);
  state.transactions = state.transactions.filter(tx => tx.friendId !== id);
  state.notifications = (state.notifications || []).filter(n => n.friendId !== id);
  save(); toast('Friend removed', 'default'); navigate(currentPage);
}

// ──────────────── PIN ────────────────
let pinFriendId = null;
function openSetPin(id) {
  pinFriendId = id;
  const f = friendById(id);
  document.getElementById('pinFriendName').textContent = f.name;
  document.getElementById('pinInput').value = '';
  openModal('pinModal');
}
function savePin() {
  const f = friendById(pinFriendId);
  if (!f) return;
  const pin = document.getElementById('pinInput').value.trim();
  if (pin && (!/^\d{4}$/.test(pin))) { toast('PIN must be exactly 4 digits', 'error'); return; }
  f.pin = pin || null;
  save(); closeModal('pinModal'); toast(pin ? `PIN set for ${f.name} ✓` : 'PIN disabled', 'success');
}

// ──────────────── Permission check ────────────────
let confirmResolve = null;
let confirmFriendId = null;

function requirePermission(friendId, msg) {
  return new Promise(resolve => {
    const f = friendById(friendId);
    if (!f || !f.pin) { resolve(true); return; }
    confirmFriendId = friendId;
    confirmResolve = resolve;
    document.getElementById('confirmMessage').textContent = msg;
    document.getElementById('confirmFriendName').textContent = f.name;
    document.getElementById('confirmPin').value = '';
    document.getElementById('pinHint').textContent = `${f.name} has set a 4-digit PIN for permissions.`;
    openModal('confirmModal');
  });
}

// ──────────────── Adjust Balance ────────────────
let adjustFriendId = null;
function openAdjustBalance(id) {
  adjustFriendId = id;
  const f = friendById(id);
  const b = getFriendBalance(id);
  let statusText = 'Settled (LKR 0.00)';
  if (b > 0.01) statusText = `${f.name} owes you LKR ${fmt(b)}`;
  else if (b < -0.01) statusText = `You owe ${f.name} LKR ${fmt(Math.abs(b))}`;

  document.getElementById('balanceModalTitle').textContent = `Adjust Balance – ${f.name}`;
  document.getElementById('balanceModalDesc').textContent = `Current: ${statusText}`;
  document.getElementById('balanceAmount').value = '';
  document.getElementById('balanceNote').value = '';
  selectedBalDir = 'add';
  document.getElementById('balDirAdd').classList.add('active');
  document.getElementById('balDirSub').classList.remove('active');
  openModal('balanceModal');
}

async function saveBalance() {
  const f = friendById(adjustFriendId);
  const amt = parseFloat(document.getElementById('balanceAmount').value);
  const note = document.getElementById('balanceNote').value.trim();
  if (!amt || amt <= 0) { toast('Enter a valid amount', 'error'); return; }

  const ok = await requirePermission(adjustFriendId, `Modifying ${f.name}'s balance by LKR ${fmt(amt)}`);
  if (!ok) return;

  const delta = selectedBalDir === 'add' ? amt : -amt;
  const desc = note || `Balance adjustment for ${f.name}`;
  state.transactions.push({
    id: uid(), type: 'adjustment', desc,
    amount: amt, friendId: adjustFriendId, delta,
    date: new Date().toISOString().slice(0, 10),
    category: 'general', createdAt: Date.now(),
  });

  const newBal = getFriendBalance(f.id);
  createAndSendNotification(f, 'adjustment', amt, desc, newBal);

  save(); closeModal('balanceModal'); toast('Balance adjusted ✓', 'success'); navigate(currentPage);
}

// ──────────────── Add Money Modal (Both Sides) ────────────────
function setSideTab(side) {
  currentSide = side;
  document.querySelectorAll('#oweSideTabs .side-tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.side === side);
  });
  updateDescPlaceholder();
}

function updateDescPlaceholder() {
  const friendId = document.getElementById('directFriendSelect')?.value;
  const friend = friendById(friendId);
  const friendName = friend ? friend.name : 'friend';
  const descInput = document.getElementById('txDesc');
  if (currentSide === 'friend_owes_me') {
    descInput.placeholder = `e.g. Lunch I paid for ${friendName}, cash lent`;
  } else {
    descInput.placeholder = `e.g. Dinner ${friendName} paid for me, rent share`;
  }
}

function renderFriendCheckboxes() {
  const select = document.getElementById('directFriendSelect');
  const list = document.getElementById('friendCheckboxList');
  if (!select || !list) return;
  list.innerHTML = [...select.options].map((option, index) => `
    <label class="friend-checkbox-item">
      <input type="checkbox" data-option-index="${index}" ${option.selected ? 'checked' : ''} />
      <span>${option.textContent}</span>
    </label>`).join('');
  list.querySelectorAll('input[type="checkbox"]').forEach(box => box.addEventListener('change', () => {
    select.options[Number(box.dataset.optionIndex)].selected = box.checked;
  }));
}

function toggleFriendPicker() {
  const list = document.getElementById('friendCheckboxList');
  const button = document.getElementById('friendPickerToggle');
  if (!list || !button) return;
  const open = list.style.display !== 'none';
  list.style.display = open ? 'none' : 'grid';
  button.setAttribute('aria-expanded', String(!open));
  button.querySelector('span').textContent = open ? '⌄' : '⌃';
}

async function openAddTransaction(preselectedFriendId = null, side = 'friend_owes_me') {
  setSideTab(side);

  const directSel = document.getElementById('directFriendSelect');
  const saveBtn = document.getElementById('saveTxBtn');

  // Build initial options from already-connected friends
  let options = state.friends.map(f => {
    const b = getFriendBalance(f.id);
    let tag = '';
    if (b > 0.01) tag = ` (🟢 Owes you LKR ${fmt(b)})`;
    else if (b < -0.01) tag = ` (🔴 You owe LKR ${fmt(Math.abs(b))})`;
    return `<option value="${f.id}" ${f.id === preselectedFriendId ? 'selected' : ''}>👤 ${esc(f.name)}${tag}</option>`;
  });

  // Also fetch all available registered users from server
  if (window.location.protocol.startsWith('http')) {
    try {
      const res = await fetch('/api/users/search?q=', {
        headers: auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {}
      });
      if (res.ok) {
        const data = await res.json();
        const users = data.users || [];
        const existingUsernames = new Set(state.friends.map(f => (f.registeredUsername || '').toLowerCase()));
        for (const u of users) {
          if (!existingUsernames.has((u.username || '').toLowerCase())) {
            options.push(`<option value="user:${esc(u.username)}">👤 ${esc(u.displayName || u.username)}</option>`);
          }
        }
      }
    } catch (e) { }
  }

  if (!options.length) {
    if (saveBtn) saveBtn.disabled = true;
    directSel.innerHTML = '<option value="">No registered users available yet.</option>';
    toast('No registered users available yet.', 'error');
  } else {
    if (saveBtn) saveBtn.disabled = false;
    directSel.innerHTML = options.join('');
  }
  renderFriendCheckboxes();

  document.getElementById('txAmount').value = '';
  document.getElementById('txDesc').value = '';
  document.getElementById('txDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('txCategory').value = 'food';
  document.getElementById('txPaymentMethod').value = 'cash';

  updateDescPlaceholder();
  openModal('txModal');
  // Re-apply after opening so the selected direction is never lost by modal rendering.
  setSideTab(side);
  setTimeout(() => document.getElementById('txAmount').focus(), 150);
}

// ──────────────── Save Money Owed & Send SMS ────────────────
async function saveTx() {
  // Read the visible direction button as the source of truth.
  const selectedSideButton = document.querySelector('#oweSideTabs .side-tab-btn.active');
  if (selectedSideButton?.dataset.side) currentSide = selectedSideButton.dataset.side;
  const amount = parseFloat(document.getElementById('txAmount').value);
  let desc = document.getElementById('txDesc').value.trim();
  const date = document.getElementById('txDate').value;
  const dueDate = '';
  const category = document.getElementById('txCategory').value;
  const paymentMethod = document.getElementById('txPaymentMethod').value;
  const shouldSendNotif = false;
  const proofFiles = [...(document.getElementById('txProofImages')?.files || [])];
  if (proofFiles.length > 3) { toast('Choose up to 3 proof photos.', 'error'); return; }
  const proofImages = await Promise.all(proofFiles.map(file => new Promise(resolve => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => resolve(null); reader.readAsDataURL(file);
  })));

  if (!Number.isInteger(amount) || amount < 1) {
    toast('Please enter a whole LKR amount (e.g. 500)', 'error');
    return;
  }
  if (!desc) {
    toast('Please enter a reason for this transaction.', 'error');
    document.getElementById('txDesc')?.focus();
    return;
  }

  const directSelect = document.getElementById('directFriendSelect');
  const selectedValues = [...document.querySelectorAll('#friendCheckboxList input[type="checkbox"]:checked')]
    .map(box => directSelect?.options[Number(box.dataset.optionIndex)]?.value)
    .filter(Boolean);
  if (!selectedValues.length) return;
  const friends = [];
  for (const selectedVal of selectedValues) {
    let friend = friendById(selectedVal);
    if (!friend && selectedVal.startsWith('user:')) {
      const username = selectedVal.slice(5);
      try {
        const res = await fetch('/api/friends/add-registered', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(auth.token ? { 'Authorization': 'Bearer ' + auth.token } : {})
          },
          body: JSON.stringify({ username, color: COLORS[state.friends.length % COLORS.length] })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not select user');
        friend = { ...data.friend, isRegistered: true };
        if (!state.friends.some(f => f.id === friend.id)) {
          state.friends.push(friend);
        }
      } catch (err) {
        toast(err.message || 'Failed to connect user', 'error');
        return;
      }
    }
    if (friend) friends.push(friend);
  }
  if (!friends.length) return;
  for (const friend of friends) {
    const friendDesc = desc || `${friend.name} owes me money`;
    if (friend.pin) {
      const ok = await requirePermission(friend.id, `Confirming LKR ${fmt(amount)} for "${friendDesc}" with ${friend.name}`);
      if (!ok) return;
    }
    state.transactions.push({ id: uid(), creatorUserId: auth.currentUser?.id || null, approvalUserId: friend.registeredUserId || null, type: currentSide, desc: friendDesc, amount, friendId: friend.id, dueDate, paymentMethod, date, category, proofImages: proofImages.filter(Boolean), approvalStatus: friend.registeredUserId ? 'pending' : 'accepted', createdAt: Date.now() });
    createAndSendNotification(friend, currentSide, amount, friendDesc, getFriendBalance(friend.id));
  }

  const saved = await save();
  if (!saved) {
    toast('Could not save the debt. Please check the server connection and try again.', 'error');
    return;
  }
  closeModal('txModal');
  toast(`LKR ${fmt(amount)} recorded for ${friends.length} friend${friends.length === 1 ? '' : 's'}!`, 'success');
  navigate(currentPage);
}

// ──────────────── Notification Engine ────────────────
function createAndSendNotification(friend, type, amount, desc, balanceAfter, dueDate = '') {
  let actionText = '';
  if (type === 'friend_owes_me') {
    actionText = `You owe Me: LKR ${fmt(amount)}`;
  } else if (type === 'i_owe_friend') {
    actionText = `I owe you: LKR ${fmt(amount)}`;
  } else if (type === 'payment' || type === 'settle') {
    actionText = `Payment received/made: LKR ${fmt(amount)}`;
  } else {
    actionText = `Balance adjustment: LKR ${fmt(amount)}`;
  }

  let balText = '';
  if (balanceAfter > 0.01) {
    balText = `Total balance: You owe Me LKR ${fmt(balanceAfter)}`;
  } else if (balanceAfter < -0.01) {
    balText = `Total balance: I owe you LKR ${fmt(Math.abs(balanceAfter))}`;
  } else {
    balText = `Total balance: Fully settled (LKR 0.00)`;
  }

  const dueLine = dueDate ? `\n• Due by: ${new Date(dueDate).toLocaleDateString('en-LK')}` : '';

  const message = `💸 FriendsPay Notification for ${friend.name}:
• Transaction: ${actionText}
• For: ${desc}
• ${balText}${dueLine}
• Date: ${new Date().toLocaleDateString('en-LK')}`;

  const notifObj = {
    id: uid(),
    friendId: friend.id,
    friendName: friend.name,
    phone: friend.note || '',
    type,
    amount,
    desc,
    balanceAfter,
    message,
    date: new Date().toISOString(),
    read: false,
    recipientUserId: friend.registeredUserId || null,
    senderUserId: auth.currentUser?.id || null
  };

  state.notifications = state.notifications || [];
  state.notifications.push(notifObj);

  triggerBrowserNotification(`FriendsPay: ${friend.name}`, `${actionText} for ${desc}. ${balText}`);

  return notifObj;
}

function triggerBrowserNotification(title, body) {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: '💸' }); } catch (e) { }
  } else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        try { new Notification(title, { body, icon: '💸' }); } catch (e) { }
      }
    });
  }
}

function showNotificationSentModal(friend, notif) {
  document.getElementById('notifFriendNameTitle').textContent = `SMS Notification for ${friend.name}!`;
  document.getElementById('notifMessageBox').textContent = notif.message;

  const smsBtn = document.getElementById('smsShareBtn');
  if (smsBtn) {
    smsBtn.href = getSmsLink(friend.note, notif.message);
  }

  const nativeBtn = document.getElementById('nativeShareBtn');
  if (nativeBtn) {
    nativeBtn.onclick = () => sendNativeSms(friend.note, notif.message);
  }

  const copyBtn = document.getElementById('copyNotifBtn');
  copyBtn.onclick = () => copyText(notif.message);

  openModal('notifSentModal');
}

function openNotifyFriendModal(friendId) {
  const f = friendById(friendId);
  if (!f) return;
  const b = getFriendBalance(f.id);
  const notif = createAndSendNotification(f, 'status', 0, 'Current Balance Status', b);
  save();
  showNotificationSentModal(f, notif);
}

async function deleteTx(id) {
  if (!confirm('Delete this record?')) return;
  try {
    const res = await fetch('/api/transactions/delete', { method:'POST', headers:{'Content-Type':'application/json', ...(auth.token ? {Authorization:'Bearer '+auth.token} : {})}, body:JSON.stringify({transactionId:id}) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Could not delete record');
  } catch (err) { toast(err.message, 'error'); return; }
  state.transactions = state.transactions.filter(t => t.id !== id);
  await save(); toast('Record deleted', 'default'); navigate(currentPage);
}

// ──────────────── Settle (Full & Partial Settle Support) ────────────────
let settleFriendId = null;

function setSettleMode(mode) {
  settleMode = mode;
  document.getElementById('settleFullBtn').classList.toggle('active', mode === 'full');
  document.getElementById('settlePartialBtn').classList.toggle('active', mode === 'partial');
  document.getElementById('partialAmountSection').style.display = mode === 'partial' ? 'block' : 'none';
  updateSettleRemainingHint();
}

function updateSettleRemainingHint() {
  if (!settleFriendId) return;
  const totalB = Math.abs(getFriendBalance(settleFriendId));
  const entered = parseFloat(document.getElementById('settleCustomAmount').value) || 0;
  const remaining = Math.max(0, totalB - entered);
  document.getElementById('remainingBalanceHint').textContent =
    `Total: LKR ${fmt(totalB)} | Remaining after this payment: LKR ${fmt(remaining)}`;
}

function openSettle(id) {
  settleFriendId = id;
  const f = friendById(id);
  if (!f) return;
  if (hasPendingSettlement(id)) {
    toast('A settlement for this friend is already waiting for approval.', 'error');
    return;
  }
  const b = getFriendBalance(id);
  if (Math.abs(b) <= 0.01) {
    toast(`${f.name} is already fully settled!`, 'success');
    return;
  }

  setSettleMode('full');
  document.getElementById('settleCustomAmount').value = '';
  const proofInput = document.getElementById('settleProofImages');
  if (proofInput) proofInput.value = '';
  const proofPreview = document.getElementById('settleProofPreview');
  if (proofPreview) proofPreview.innerHTML = '';

  const isFriendOwes = b > 0;
  const title = isFriendOwes
    ? `<b>${esc(f.name)}</b> owes you LKR ${fmt(b)}`
    : `You owe <b>${esc(f.name)}</b> LKR ${fmt(Math.abs(b))}`;

  document.getElementById('settleInfoCard').innerHTML = `
    <div class="title">${title}</div>
    <div style="font-size:.85rem;color:var(--text2);margin-top:2px">
      ${isFriendOwes ? `Requesting ${esc(f.name)} to confirm repayment` : 'You are submitting a payment for confirmation'}
    </div>`;

  updateSettleRemainingHint();
  openModal('settleModal');
}

async function doSettle() {
  const f = friendById(settleFriendId);
  if (!f) return;
  const b = getFriendBalance(settleFriendId);
  if (Math.abs(b) <= 0.01) {
    toast('This balance is already settled.', 'error');
    closeModal('settleModal');
    return;
  }
  const proofFiles = [...(document.getElementById('settleProofImages')?.files || [])];
  if (proofFiles.length > 3 || proofFiles.some(file => !file.type.startsWith('image/'))) {
    toast('Choose up to 3 image proof photos.', 'error');
    return;
  }
  const proofImages = await Promise.all(proofFiles.map(file => new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  })));
  if (proofImages.some(image => typeof image !== 'string' || !image.startsWith('data:image/'))) {
    toast('Could not read one of the proof photos. Please select them again.', 'error');
    return;
  }
  const totalAmt = Math.abs(b);
  const method = document.getElementById('settleMethod').value;
  let settleAmt = totalAmt;
  if (settleMode === 'partial') {
    settleAmt = parseFloat(document.getElementById('settleCustomAmount').value);
    if (!settleAmt || settleAmt <= 0) {
      toast('Please enter a valid partial amount to pay', 'error');
      return;
    }
    if (settleAmt > totalAmt) {
      toast(`Amount cannot exceed total debt of LKR ${fmt(totalAmt)}`, 'error');
      return;
    }
  }

  const settleDirection = b > 0 ? 'friend_paid' : 'i_paid';

  const settlementTx = {
    id: uid(),
    creatorUserId: auth.currentUser?.id || null,
    approvalUserId: f.registeredUserId || null,
    type: 'payment',
    desc: `${settleMode === 'partial' ? 'Partial settlement' : 'Full settlement'} ${settleDirection === 'friend_paid' ? `requested from ${f.name}` : `to ${f.name}`} via ${method}`,
    amount: settleAmt,
    settleDirection,
    friendId: f.id,
    paymentMethod: method,
    date: new Date().toISOString().slice(0, 10),
    category: 'general',
    approvalStatus: f.registeredUserId ? 'pending' : 'accepted',
    proofImages,
    createdAt: Date.now(),
  };
  state.transactions.push(settlementTx);

  const remainingAfter = getFriendBalance(f.id);

  const requestMessage = f.registeredUserId
    ? `Settlement request: LKR ${fmt(settleAmt)} via ${method}. Please review and accept or reject it in Pending.`
    : `Payment via ${method}. Remaining balance: LKR ${fmt(Math.abs(remainingAfter))}`;
  createAndSendNotification(f, 'payment', settleAmt, requestMessage, remainingAfter);

  const saved = await save();
  if (!saved) {
    state.transactions = state.transactions.filter(tx => tx.id !== settlementTx.id);
    state.notifications = (state.notifications || []).filter(n => n.desc !== requestMessage);
    save();
    toast('Could not send the settlement request. Please try again.', 'error');
    return;
  }
  closeModal('settleModal');
  toast(f.registeredUserId ? `Settlement request sent to ${f.name} for approval.` : `LKR ${fmt(settleAmt)} settlement recorded for ${f.name}.`, 'success');
  navigate(currentPage);
}

function showSettlementStatus(friendId) {
  const friend = friendById(friendId);
  if (!friend) return;
  const items = [...state.transactions]
    .filter(tx => tx.friendId === friendId && (tx.type === 'payment' || tx.type === 'settle'))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  let modal = document.getElementById('settlementStatusModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'settlementStatusModal';
    modal.className = 'modal modal-lg';
    document.body.appendChild(modal);
  }
  const rows = items.length ? items.map(tx => {
    const status = tx.approvalStatus || 'accepted';
    const proofs = Array.isArray(tx.proofImages) ? tx.proofImages.filter(image => typeof image === 'string' && image.startsWith('data:image/')).length : 0;
    return `<article class="settlement-status-row"><div><strong>LKR ${fmt(tx.amount)}</strong><span class="settlement-status-badge ${esc(status)}">${esc(status.charAt(0).toUpperCase() + status.slice(1))}</span></div><p>${esc(tx.desc || 'Settlement')}</p><small>${tx.date ? new Date(tx.date).toLocaleDateString('en-LK') : ''} · ${proofs} proof photo${proofs === 1 ? '' : 's'}</small><button class="btn-secondary btn-sm" type="button" onclick="closeModal('settlementStatusModal');openTransactionDetails('${tx.id}')">View details &amp; proof</button></article>`;
  }).join('') : '<div class="empty"><p>No settlement requests yet.</p></div>';
  modal.innerHTML = `<div class="modal-header"><h2>📋 Settlement Status · ${esc(friend.name)}</h2><button class="modal-close" type="button" aria-label="Close" onclick="closeModal('settlementStatusModal')">✕</button></div><div class="modal-body"><p class="hint">Pending requests change the balance only after the other user accepts.</p><div class="settlement-status-list">${rows}</div></div><div class="modal-footer"><button class="btn-secondary" type="button" onclick="closeModal('settlementStatusModal')">Close</button></div>`;
  openModal('settlementStatusModal');
}

// ──────────────── Backup / Export Engine ────────────────
function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportDataJson() {
  const data = JSON.stringify(state, null, 2);
  const filename = `friendspay-backup-${new Date().toISOString().slice(0, 10)}.json`;
  downloadBlob(data, filename, 'application/json');
  toast('Backup downloaded successfully! ✓', 'success');
}

function exportDataCsv() {
  if (!state.transactions.length) {
    toast('No transactions to export', 'error');
    return;
  }
  let csv = 'ID,Date,Friend,Type,Amount (LKR),Category,Description,Due Date\n';
  state.transactions.forEach(t => {
    const f = friendById(t.friendId);
    const friendName = f ? f.name : 'Unknown';
    const typeLabel = t.type === 'friend_owes_me' ? 'Friend Owes Me' : t.type === 'i_owe_friend' ? 'I Owe Friend' : t.type;
    csv += `"${t.id}","${t.date || ''}","${friendName}","${typeLabel}",${t.amount},"${t.category || ''}","${(t.desc || '').replace(/"/g, '""')}","${t.dueDate || ''}"\n`;
  });
  downloadBlob(csv, `friendspay-transactions-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
  toast('Spreadsheet exported successfully! ✓', 'success');
}

function importDataJson(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (evt) {
    try {
      const parsed = JSON.parse(evt.target.result);
      if (parsed && Array.isArray(parsed.friends)) {
        state = { ...state, ...parsed };
        save();
        toast('Backup restored successfully! ✓', 'success');
        navigate('dashboard');
      } else {
        toast('Invalid backup file format', 'error');
      }
    } catch (err) {
      toast('Failed to read backup file', 'error');
    }
  };
  reader.readAsText(file);
}

function resetAllData() {
  if (confirm('Are you ABSOLUTELY SURE you want to delete all friends and money records? This cannot be undone!')) {
    state = { friends: [], transactions: [], notifications: [], theme: 'light' };
    save();
    toast('All data reset', 'default');
    navigate('dashboard');
  }
}

// ──────────────── Filter transactions ────────────────
function bindFilterEvents() {
  ['filterType', 'filterFriend', 'filterCategory', 'filterSearch'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', applyFilters);
  });
}

function applyFilters() {
  const type = document.getElementById('filterType')?.value || '';
  const friend = document.getElementById('filterFriend')?.value || '';
  const cat = document.getElementById('filterCategory')?.value || '';
  const search = (document.getElementById('filterSearch')?.value || '').toLowerCase();
  const container = document.getElementById('txListContainer');
  if (!container) return;

  let filtered = [...state.transactions].reverse();
  if (type === 'overdue') {
    filtered = filtered.filter(tx => isTxOverdue(tx));
  } else if (type) {
    filtered = filtered.filter(tx => tx.type === type);
  }
  if (friend) filtered = filtered.filter(tx => tx.friendId === friend);
  if (cat) filtered = filtered.filter(tx => tx.category === cat);
  if (search) filtered = filtered.filter(tx => tx.desc.toLowerCase().includes(search));

  container.innerHTML = filtered.map(tx => txRow(tx, true)).join('') ||
    '<div class="empty"><div class="empty-icon">🔍</div><p>No transactions match your filters.</p></div>';
}

// ──────────────── Page-specific event binding ────────────────
function bindPageEvents(page) {
  if (page === 'register-user') bindRegisterUserPage();
  if (page === 'friends') {
    document.getElementById('addFriendBtn')?.addEventListener('click', openAddFriend);
  }
  if (page === 'transactions') {
    bindFilterEvents();
  }
}

// ──────────────── Theme Management ────────────────
function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  const isDark = state.theme === 'dark';

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) themeToggle.textContent = isDark ? '☀️' : '🌙';

  const topbarThemeToggle = document.getElementById('topbarThemeToggle');
  if (topbarThemeToggle) topbarThemeToggle.textContent = isDark ? '☀️' : '🌙';

  const authThemeToggle = document.getElementById('authThemeToggle');
  if (authThemeToggle) authThemeToggle.textContent = isDark ? '☀️' : '🌙';
}

function toggleTheme() {
  const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme);
  save();
}

// ──────────────── Global event bindings ────────────────
function bindGlobal() {
  // Navigation
  document.querySelectorAll('.nav-item').forEach(btn =>
    btn.addEventListener('click', () => navigate(btn.dataset.page)));

  // Topbar notification icon
  document.getElementById('topbarNotifBtn')?.addEventListener('click', () => navigate('notifications'));

  // Hamburger menu for mobile
  document.getElementById('hamburger')?.addEventListener('click', () =>
    document.getElementById('sidebar')?.classList.toggle('open'));
  document.getElementById('sidebarClose')?.addEventListener('click', () =>
    document.getElementById('sidebar')?.classList.remove('open'));
  document.getElementById('userProfileCard')?.addEventListener('click', () => {
    accountSection = 'details';
    navigate('account');
  });
  document.getElementById('userProfileCard')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') navigate('account');
  });

  // Quick add button
  document.getElementById('quickAddBtn')?.addEventListener('click', () => openAddTransaction());
  document.getElementById('topbarAddIcon')?.addEventListener('click', () => openAddTransaction());
  document.getElementById('floatingAddBtn')?.addEventListener('click', () => openAddTransaction());

  // Modal close buttons
  document.querySelectorAll('.modal-close, .btn-secondary[data-modal], .btn-primary[data-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.modal || btn.closest('.modal')?.id));
  });
  document.getElementById('modalBackdrop')?.addEventListener('click', closeAllModals);

  // Both sides tabs (Friend Owes Me vs I Owe Friend)
  document.getElementById('sideFriendOwes')?.addEventListener('click', () => setSideTab('friend_owes_me'));
  document.getElementById('sideIOweFriend')?.addEventListener('click', () => setSideTab('i_owe_friend'));
  document.getElementById('sideFriendOwes')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') setSideTab('friend_owes_me'); });
  document.getElementById('sideIOweFriend')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') setSideTab('i_owe_friend'); });
  document.getElementById('directFriendSelect')?.addEventListener('change', updateDescPlaceholder);
  document.getElementById('friendPickerToggle')?.addEventListener('click', toggleFriendPicker);

  // PIN modal
  document.getElementById('savePinBtn')?.addEventListener('click', savePin);

  // Balance modal
  document.getElementById('saveBalanceBtn')?.addEventListener('click', saveBalance);
  document.getElementById('balDirAdd')?.addEventListener('click', () => {
    selectedBalDir = 'add';
    document.getElementById('balDirAdd')?.classList.add('active');
    document.getElementById('balDirSub')?.classList.remove('active');
  });
  document.getElementById('balDirSub')?.addEventListener('click', () => {
    selectedBalDir = 'sub';
    document.getElementById('balDirSub')?.classList.add('active');
    document.getElementById('balDirAdd')?.classList.remove('active');
  });

  // Save Transaction
  document.getElementById('saveTxBtn')?.addEventListener('click', saveTx);
  document.getElementById('txProofImages')?.addEventListener('change', e => {
    const files = [...e.target.files];
    if (files.length > 3) { e.target.value = ''; document.getElementById('txProofPreview').innerHTML = ''; toast('Choose up to 3 proof photos.', 'error'); return; }
    const preview = document.getElementById('txProofPreview');
    preview.innerHTML = files.map(file => `<div class="proof-thumb"><img src="${URL.createObjectURL(file)}" alt="Proof preview"><span>${esc(file.name)}</span></div>`).join('');
  });

  // Settle Full vs Partial tabs
  document.getElementById('settleFullBtn')?.addEventListener('click', () => setSettleMode('full'));
  document.getElementById('settlePartialBtn')?.addEventListener('click', () => setSettleMode('partial'));
  document.getElementById('settleCustomAmount')?.addEventListener('input', updateSettleRemainingHint);
  document.getElementById('settleProofImages')?.addEventListener('change', e => {
    const files = [...e.target.files];
    const preview = document.getElementById('settleProofPreview');
    if (files.length > 3 || files.some(file => !file.type.startsWith('image/'))) {
      e.target.value = '';
      if (preview) preview.innerHTML = '';
      toast('Choose up to 3 image proof photos.', 'error');
      return;
    }
    if (preview) preview.innerHTML = files.map((file, index) => `<div class="proof-thumb"><img src="${URL.createObjectURL(file)}" alt="Settlement proof preview ${index + 1}"><span>${esc(file.name)}</span></div>`).join('');
  });

  // Confirm PIN modal OK
  document.getElementById('confirmOkBtn')?.addEventListener('click', () => {
    const f = friendById(confirmFriendId);
    const entered = document.getElementById('confirmPin')?.value;
    if (f && f.pin && entered !== f.pin) {
      toast('Incorrect PIN', 'error');
      if (confirmResolve) { confirmResolve(false); confirmResolve = null; }
    } else {
      if (confirmResolve) { confirmResolve(true); confirmResolve = null; }
      closeModal('confirmModal');
    }
  });

  // Settle modal confirm button
  document.getElementById('settleOkBtn')?.addEventListener('click', doSettle);

  // Theme toggles (sidebar, topbar, auth screen)
  document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
  document.getElementById('topbarThemeToggle')?.addEventListener('click', toggleTheme);
  document.getElementById('authThemeToggle')?.addEventListener('click', toggleTheme);

  // Auth View Events
  document.getElementById('authTabLogin')?.addEventListener('click', () => setAuthMode('login'));
  document.getElementById('authTabRegister')?.addEventListener('click', () => setAuthMode('register'));
  document.getElementById('authForm')?.addEventListener('submit', handleAuthSubmit);
  document.getElementById('guestBtn')?.addEventListener('click', loginAsGuest);

  // Sign out buttons (profile card, topbar, sidebar nav)
  document.getElementById('logoutBtn')?.addEventListener('click', logout);
  document.getElementById('topbarLogoutBtn')?.addEventListener('click', logout);
  document.getElementById('topbarLogoutIcon')?.addEventListener('click', logout);
  document.getElementById('sidebarLogoutNav')?.addEventListener('click', logout);

  // Toggle Password visibility
  document.getElementById('togglePasswordBtn')?.addEventListener('click', () => {
    const pwInput = document.getElementById('authPassword');
    if (!pwInput) return;
    const isPw = pwInput.type === 'password';
    pwInput.type = isPw ? 'text' : 'password';
    document.getElementById('togglePasswordBtn').textContent = isPw ? '🙈' : '👁';
  });

  // Mobile Bottom Navigation
  document.querySelectorAll('.bottom-nav-item[data-page]').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.page));
  });
  document.getElementById('bottomAddBtn')?.addEventListener('click', () => openAddTransaction());

  // PWA Install Triggers
  document.getElementById('topbarInstallBtn')?.addEventListener('click', triggerPwaInstall);
  document.getElementById('sidebarInstallBtn')?.addEventListener('click', triggerPwaInstall);

  // Invite Events
  document.getElementById('topbarInviteBtn')?.addEventListener('click', openInviteModal);
  document.getElementById('sidebarInviteNav')?.addEventListener('click', () => navigate('invite'));
  document.getElementById('bottomInviteBtn')?.addEventListener('click', () => navigate('invite'));

  document.getElementById('copyInviteCodeBtn')?.addEventListener('click', () => {
    const code = document.getElementById('myInviteCodeDisplay')?.textContent;
    copyInviteText(code, 'Invite code copied!');
  });
  document.getElementById('copyInviteLinkBtn')?.addEventListener('click', () => {
    const link = document.getElementById('myInviteLinkInput')?.value;
    copyInviteText(link, 'Invite link copied!');
  });
  document.getElementById('sendSmsInviteBtn')?.addEventListener('click', sendSmsInvite);

  // Warning & inline invite triggers in transaction modal
  document.getElementById('btnWarningInvite')?.addEventListener('click', () => {
    closeModal('txModal');
    openInviteModal();
  });
  document.getElementById('btnTxInlineInvite')?.addEventListener('click', () => {
    closeModal('txModal');
    openInviteModal();
  });

  // Friend modal tabs & search
  document.getElementById('fTabSearch')?.addEventListener('click', () => {
    document.getElementById('fTabSearch').classList.add('active');
    document.getElementById('fTabInvite').classList.remove('active');
    document.getElementById('sectionSearchRegistered').style.display = 'block';
    document.getElementById('sectionInviteDirect').style.display = 'none';
    setTimeout(() => document.getElementById('registeredUserSearch')?.focus(), 100);
  });
  document.getElementById('fTabInvite')?.addEventListener('click', () => {
    document.getElementById('fTabInvite').classList.add('active');
    document.getElementById('fTabSearch').classList.remove('active');
    document.getElementById('sectionInviteDirect').style.display = 'block';
    document.getElementById('sectionSearchRegistered').style.display = 'none';
  });

  document.getElementById('btnCopyDirectInviteLink')?.addEventListener('click', () => {
    const link = document.getElementById('directInviteLinkInput')?.value;
    if (link) copyInviteText(link, 'Invite link copied to clipboard!');
  });

  document.getElementById('btnSaveEditFriend')?.addEventListener('click', saveEditedFriend);

  document.getElementById('registeredUserSearch')?.addEventListener('input', (e) => {
    clearTimeout(userSearchTimer);
    userSearchTimer = setTimeout(() => searchRegisteredUsers(e.target.value), 250);
  });

  document.getElementById('btnSendDirectInvite')?.addEventListener('click', async () => {
    const phone = document.getElementById('directInvitePhone')?.value.trim();
    const name = document.getElementById('directInviteName')?.value.trim();
    if (!phone) { toast('Please enter mobile number', 'error'); return; }
    const user = auth.currentUser;
    const inviteCode = (user && user.inviteCode) ? user.inviteCode : ('FP-' + ((user && user.username) ? user.username.toUpperCase() : 'FRIEND'));
    const host = window.location.origin;
    const inviteLink = `${host}/?invite=${inviteCode}`;
    const inviterName = (user && (user.displayName || user.username)) || 'Your Friend';
    const smsBody = `Hey! ${inviterName} invited you to join FriendsPay to share and track expenses in LKR. Sign up here: ${inviteLink} (Code: ${inviteCode})`;

    if (window.location.protocol.startsWith('http')) {
      try {
        await fetch('/api/invite/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': auth.token ? 'Bearer ' + auth.token : '' },
          body: JSON.stringify({ phone, name })
        });
      } catch (e) { }
    }
    window.location.href = `sms:${phone}?body=${encodeURIComponent(smsBody)}`;
    toast('Opening SMS app to send invite!', 'success');
    closeModal('friendModal');
  });
}

// ──────────────── Init ────────────────
async function init() {
  bindGlobal();
  // Show first-run account setup only when the server has no accounts.
  try {
    const statusResponse = await fetch('/api/status');
    if (statusResponse.ok) {
      const serverStatus = await statusResponse.json();
      const registerTab = document.getElementById('authTabRegister');
      if (!serverStatus.hasUsers && registerTab) {
        registerTab.style.display = '';
        setAuthMode('register');
      }
    }
  } catch (error) {
    // Keep the standard sign-in view if the API is temporarily unavailable.
  }
  const authenticated = await checkAuthStatus();
  if (authenticated) {
    await load();
  }
  applyTheme(state.theme || 'light');

  if ('Notification' in window && Notification.permission === 'default') {
    setTimeout(() => {
      try { Notification.requestPermission(); } catch (e) { }
    }, 2000);
  }

  // Check URL deep links
  const urlParams = new URLSearchParams(window.location.search);
  const inviteCode = urlParams.get('invite');
  if (inviteCode) {
    setAuthMode('register');
    const inviteInput = document.getElementById('authInviteCode');
    if (inviteInput) inviteInput.value = inviteCode;
    if (window.location.protocol.startsWith('http')) {
      fetch('/api/invite/info?code=' + encodeURIComponent(inviteCode))
        .then(r => r.json())
        .then(data => {
          if (data.valid && data.inviter) {
            const hint = document.getElementById('inviterHint');
            if (hint) {
              hint.textContent = `🤝 Invited by ${data.inviter.displayName || data.inviter.username} (@${data.inviter.username})! You will be linked as registered friends.`;
              hint.style.display = 'block';
            }
          }
        }).catch(() => { });
    }
  }

  const action = urlParams.get('action');
  if (action === 'add_owed') {
    setTimeout(() => openAddTransaction(), 250);
  } else if (action === 'settle') {
    setTimeout(() => navigate('settle'), 250);
  } else if (action === 'invite') {
    setTimeout(() => openInviteModal(), 250);
  }
}

document.addEventListener('DOMContentLoaded', init);
