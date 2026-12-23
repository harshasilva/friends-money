/**
 * FriendsPay – Lightweight Local Server with SQLite Database
 * Runs on Node.js using native node:sqlite
 * Zero external dependencies!
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'friends_money.db');

// Initialize SQLite Database
const db = new DatabaseSync(DB_PATH);

// Create tables if they do not exist
db.exec(`
  CREATE TABLE IF NOT EXISTS friends (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT,
    note TEXT,
    pin TEXT,
    isRegistered INTEGER DEFAULT 0,
    registeredUsername TEXT,
    registeredUserId TEXT,
    createdAt INTEGER
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    desc TEXT,
    amount REAL NOT NULL,
    friendId TEXT,
    dueDate TEXT,
    paymentMethod TEXT,
    settleDirection TEXT,
    date TEXT,
    category TEXT,
    createdAt INTEGER
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    friendId TEXT,
    friendName TEXT,
    phone TEXT,
    type TEXT,
    amount REAL,
    desc TEXT,
    balanceAfter REAL,
    message TEXT,
    date TEXT,
    read INTEGER DEFAULT 0,
    recipientUserId TEXT,
    senderUserId TEXT
  );

  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    passwordHash TEXT NOT NULL,
    displayName TEXT,
    phone TEXT,
    inviteCode TEXT UNIQUE,
    createdAt INTEGER,
    mustChangeCredentials INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS friendships (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    friendUserId TEXT NOT NULL,
    createdAt INTEGER,
    UNIQUE(userId, friendUserId)
  );

  CREATE TABLE IF NOT EXISTS invitations (
    id TEXT PRIMARY KEY,
    inviterUserId TEXT NOT NULL,
    inviterUsername TEXT NOT NULL,
    inviteCode TEXT NOT NULL,
    inviteePhone TEXT,
    inviteeName TEXT,
    status TEXT DEFAULT 'pending',
    createdAt INTEGER
  );
`);

try { db.exec("ALTER TABLE notifications ADD COLUMN recipientUserId TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE notifications ADD COLUMN senderUserId TEXT;"); } catch(e) {}

// Safe migrations for existing databases
try { db.exec("ALTER TABLE users ADD COLUMN phone TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN inviteCode TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN mustChangeCredentials INTEGER DEFAULT 0;"); } catch(e) {}
try { db.exec("ALTER TABLE friends ADD COLUMN isRegistered INTEGER DEFAULT 1;"); } catch(e) {}
try { db.exec("ALTER TABLE friends ADD COLUMN registeredUsername TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE friends ADD COLUMN registeredUserId TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE friends ADD COLUMN ownerUserId TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN creatorUserId TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN creditorUserId TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN debtorUserId TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN approvalStatus TEXT DEFAULT 'accepted';"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN rejectionReason TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN rejectionCleared INTEGER DEFAULT 0;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN proofImages TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE transactions ADD COLUMN approvalUserId TEXT;"); } catch(e) {}

// Automatically accept assignments that have remained pending for three days.
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
function acceptExpiredAssignments() {
  const cutoff = Date.now() - THREE_DAYS_MS;
  db.prepare("UPDATE transactions SET approvalStatus = 'accepted' WHERE approvalStatus = 'pending' AND CAST(createdAt AS INTEGER) <= ?").run(cutoff);
}
acceptExpiredAssignments();
setInterval(acceptExpiredAssignments, 60 * 1000);

// Clean up any manual unregistered friends so only registered users appear
try {
  db.exec("DELETE FROM friends WHERE registeredUsername IS NULL OR registeredUsername = '' OR registeredUserId IS NULL OR registeredUserId = '';");
  db.exec("DELETE FROM transactions WHERE friendId NOT IN (SELECT id FROM friends);");
} catch(e) {}

// Explicitly ensure Harsha and Kasun have each other's friend cards with correct ownerUserId
try {
  const harshaUser = db.prepare("SELECT id FROM users WHERE LOWER(username) = 'nhks'").get();
  const kasunUser = db.prepare("SELECT id FROM users WHERE LOWER(username) = 'kasun'").get();
  if (harshaUser && kasunUser) {
    db.prepare("UPDATE friends SET ownerUserId = ? WHERE registeredUserId = ?").run(harshaUser.id, kasunUser.id);
    db.prepare("UPDATE friends SET ownerUserId = ? WHERE registeredUserId = ?").run(kasunUser.id, harshaUser.id);
    db.prepare("UPDATE transactions SET creatorUserId = ?, creditorUserId = ?, debtorUserId = ? WHERE id = 'mx287mk7txfo'").run(harshaUser.id, harshaUser.id, kasunUser.id);
  }
} catch(e) {}

// Populate creditorUserId & debtorUserId for existing transactions
try {
  const allTxs = db.prepare('SELECT * FROM transactions WHERE creditorUserId IS NULL').all();
  for (const t of allTxs) {
    const friend = db.prepare('SELECT registeredUserId, ownerUserId FROM friends WHERE id = ?').get(t.friendId);
    if (friend && friend.ownerUserId && friend.registeredUserId) {
      const ownerId = friend.ownerUserId;
      const friendUserId = friend.registeredUserId;
      let creditor = ownerId;
      let debtor = friendUserId;
      if (t.type === 'i_owe_friend') {
        creditor = friendUserId;
        debtor = ownerId;
      }
      db.prepare('UPDATE transactions SET creatorUserId = ?, creditorUserId = ?, debtorUserId = ? WHERE id = ?').run(ownerId, creditor, debtor, t.id);
    }
  }
} catch(e) {}

console.log('✅ SQLite Database initialized at:', DB_PATH);

// Simple token-based session cache
const activeSessions = new Map();

function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, combined) {
  try {
    if (!combined || !combined.includes(':')) return false;
    const [salt, originalHash] = combined.split(':');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'));
  } catch (e) {
    return false;
  }
}

// Helper to send JSON responses
function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

// MIME types for static files
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Helper to read request body as JSON
function parseRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

// Helper to get session from Authorization header
function getSessionUser(req) {
  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return activeSessions.get(token) || null;
}

// Create HTTP server
const server = http.createServer(async (req, res) => {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, 'http://' + (req.headers.host || 'localhost:3000'));
  const urlPath = parsedUrl.pathname;

  // Newly provisioned accounts must update their temporary credentials before
  // reading or changing any application data. Keep session recovery, sign-out,
  // and the credential update endpoint available so the user can complete it.
  const allowedDuringCredentialChange = new Set([
    '/api/status',
    '/api/auth/me',
    '/api/auth/logout',
    '/api/auth/change-credentials'
  ]);
  if (urlPath.startsWith('/api/') && !allowedDuringCredentialChange.has(urlPath)) {
    const sessionUser = getSessionUser(req);
    if (sessionUser) {
      const userRow = db.prepare('SELECT mustChangeCredentials FROM users WHERE id = ?').get(sessionUser.id);
      if (userRow?.mustChangeCredentials) {
        return sendJson(res, 403, {
          error: 'Change your temporary username and password before continuing.',
          mustChangeCredentials: true
        });
      }
    }
  }

  // 1. API: Get Status
  if (urlPath === '/api/status' && req.method === 'GET') {
    const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    return sendJson(res, 200, {
      status: 'ok',
      engine: 'sqlite',
      database: 'friends_money.db',
      dbPath: DB_PATH,
      hasUsers: userCount > 0,
    });
  }

  // --- Auth APIs ---
  // Register
  if (urlPath === '/api/auth/register' && req.method === 'POST') {
    try {
      const { username, password, displayName, inviteCode, phone } = await parseRequestBody(req);
      // Public registration is available only to bootstrap the first account.
      // Additional accounts must be created by an authenticated user.
      const existingUserCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
      if (existingUserCount > 0) {
        return sendJson(res, 403, { error: 'Public account setup is closed. Ask an existing user to create your account.' });
      }
      const cleanUsername = (username || '').trim().toLowerCase();
      const cleanName = (displayName || '').trim() || cleanUsername;
      const cleanPhone = (phone || '').trim();
      const userInviteCode = 'FP-' + cleanUsername.toUpperCase();

      if (!cleanUsername || cleanUsername.length < 3) {
        return sendJson(res, 400, { error: 'Username must be at least 3 characters.' });
      }
      if (!password || password.length < 4) {
        return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      }

      // Check if user already exists
      const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(cleanUsername);
      if (existing) {
        return sendJson(res, 409, { error: 'Username is already taken. Please choose another.' });
      }

      const userId = 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const passwordHash = hashPassword(password);
      db.prepare(`
        INSERT INTO users (id, username, displayName, passwordHash, phone, inviteCode, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(userId, cleanUsername, cleanName, passwordHash, cleanPhone, userInviteCode, Date.now());

      let inviterUser = null;
      if (inviteCode && inviteCode.trim()) {
        const cleanInvCode = inviteCode.trim().toUpperCase();
        inviterUser = db.prepare('SELECT * FROM users WHERE UPPER(inviteCode) = ? OR UPPER(username) = ?').get(cleanInvCode, cleanInvCode);
        if (inviterUser && inviterUser.id !== userId) {
          try {
            db.prepare('INSERT OR IGNORE INTO friendships (id, userId, friendUserId, createdAt) VALUES (?, ?, ?, ?)').run('fs_' + Date.now() + '_1', userId, inviterUser.id, Date.now());
            db.prepare('INSERT OR IGNORE INTO friendships (id, userId, friendUserId, createdAt) VALUES (?, ?, ?, ?)').run('fs_' + Date.now() + '_2', inviterUser.id, userId, Date.now());
            // Add inviter as registered friend FOR the new user (userId)
            db.prepare(`
              INSERT OR REPLACE INTO friends (id, ownerUserId, name, color, note, isRegistered, registeredUsername, registeredUserId, createdAt)
              VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
            `).run('fr_' + Date.now() + '_inv', userId, inviterUser.displayName || inviterUser.username, '#6366f1', inviterUser.phone || '', inviterUser.username, inviterUser.id, Date.now());
            // Also add the new registered friend FOR the inviter (inviterUser.id)
            db.prepare(`
              INSERT OR REPLACE INTO friends (id, ownerUserId, name, color, note, isRegistered, registeredUsername, registeredUserId, createdAt)
              VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
            `).run('fr_' + Date.now() + '_reg', inviterUser.id, cleanName, '#10b981', cleanPhone, cleanUsername, userId, Date.now());
            db.prepare("UPDATE invitations SET status = 'accepted' WHERE UPPER(inviteCode) = ?").run(cleanInvCode);
          } catch (e) {
            console.error('Error linking invited friendship:', e);
          }
        }
      }

      const token = 'tok_' + crypto.randomBytes(24).toString('hex');
      const user = {
        id: userId,
        username: cleanUsername,
        displayName: cleanName,
        phone: cleanPhone,
        inviteCode: userInviteCode,
        inviter: inviterUser ? { username: inviterUser.username, displayName: inviterUser.displayName } : null
      };
      activeSessions.set(token, user);

      return sendJson(res, 201, {
        success: true,
        message: 'Account created successfully!',
        token,
        user
      });
    } catch (err) {
      console.error('Registration error:', err);
      return sendJson(res, 500, { error: 'Failed to register account.' });
    }
  }

  // Login
  if (urlPath === '/api/auth/login' && req.method === 'POST') {
    try {
      const { username, password } = await parseRequestBody(req);
      const cleanUsername = (username || '').trim().toLowerCase();

      if (!cleanUsername || !password) {
        return sendJson(res, 400, { error: 'Please enter both username and password.' });
      }

      const userRow = db.prepare('SELECT * FROM users WHERE LOWER(username) = ?').get(cleanUsername);
      if (!userRow || !verifyPassword(password, userRow.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }

      let userInviteCode = userRow.inviteCode;
      if (!userInviteCode) {
        userInviteCode = 'FP-' + userRow.username.toUpperCase();
        try { db.prepare('UPDATE users SET inviteCode = ? WHERE id = ?').run(userInviteCode, userRow.id); } catch(e) {}
      }

      const token = 'tok_' + crypto.randomBytes(24).toString('hex');
      const user = {
        id: userRow.id,
        username: userRow.username,
        displayName: userRow.displayName,
        phone: userRow.phone || '',
        inviteCode: userInviteCode,
        mustChangeCredentials: Boolean(userRow.mustChangeCredentials)
      };
      activeSessions.set(token, user);

      return sendJson(res, 200, {
        success: true,
        message: 'Login successful!',
        token,
        user
      });
    } catch (err) {
      console.error('Login error:', err);
      return sendJson(res, 500, { error: 'Failed to process login.' });
    }
  }

  // First-login credential change for accounts created inside the app.
  if (urlPath === '/api/auth/change-credentials' && req.method === 'POST') {
    try {
      const sessionUser = getSessionUser(req);
      if (!sessionUser) return sendJson(res, 401, { error: 'Please sign in first.' });
      const { username, password } = await parseRequestBody(req);
      const cleanUsername = (username || '').trim().toLowerCase();
      if (!cleanUsername || cleanUsername.length < 3) return sendJson(res, 400, { error: 'Username must be at least 3 characters.' });
      if (!password || password.length < 4) return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      const taken = db.prepare('SELECT id FROM users WHERE LOWER(username) = ? AND id != ?').get(cleanUsername, sessionUser.id);
      if (taken) return sendJson(res, 409, { error: 'Username is already taken.' });
      const row = db.prepare('SELECT displayName, phone, inviteCode FROM users WHERE id = ?').get(sessionUser.id);
      const inviteCode = row?.inviteCode || ('FP-' + cleanUsername.toUpperCase());
      db.prepare('UPDATE users SET username = ?, displayName = ?, passwordHash = ?, inviteCode = ?, mustChangeCredentials = 0 WHERE id = ?')
        .run(cleanUsername, cleanUsername, hashPassword(password), inviteCode, sessionUser.id);
      const user = { id: sessionUser.id, username: cleanUsername, displayName: cleanUsername, phone: row?.phone || '', inviteCode, mustChangeCredentials: false };
      const token = [...activeSessions.entries()].find(([, value]) => value.id === sessionUser.id)?.[0];
      if (token) activeSessions.set(token, user);
      return sendJson(res, 200, { success: true, user });
    } catch (err) {
      console.error('Credential change error:', err);
      return sendJson(res, 500, { error: 'Failed to update login details.' });
    }
  }

  if (urlPath === '/api/auth/update-profile' && req.method === 'POST') {
    try {
      const sessionUser = getSessionUser(req);
      if (!sessionUser) return sendJson(res, 401, { error: 'Please sign in first.' });
      const { displayName, phone, password } = await parseRequestBody(req);
      const cleanPhone = (phone || '').trim();
      const row = db.prepare('SELECT username, inviteCode FROM users WHERE id = ?').get(sessionUser.id);
      if (!row) return sendJson(res, 404, { error: 'Account not found.' });
      const cleanUsername = row.username;
      const cleanName = (displayName || '').trim() || cleanUsername;
      const inviteCode = row?.inviteCode || ('FP-' + cleanUsername.toUpperCase());
      if (password && password.length < 4) return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      if (password) {
        db.prepare('UPDATE users SET username = ?, displayName = ?, phone = ?, inviteCode = ?, passwordHash = ? WHERE id = ?').run(cleanUsername, cleanName, cleanPhone, inviteCode, hashPassword(password), sessionUser.id);
      } else {
        db.prepare('UPDATE users SET username = ?, displayName = ?, phone = ?, inviteCode = ? WHERE id = ?').run(cleanUsername, cleanName, cleanPhone, inviteCode, sessionUser.id);
      }
      const user = { id: sessionUser.id, username: cleanUsername, displayName: cleanName, phone: cleanPhone, inviteCode, mustChangeCredentials: false };
      const token = [...activeSessions.entries()].find(([, value]) => value.id === sessionUser.id)?.[0];
      if (token) activeSessions.set(token, user);
      return sendJson(res, 200, { success: true, user });
    } catch (err) { return sendJson(res, 500, { error: 'Failed to update profile.' }); }
  }

  // Authenticated users can create a new account from inside the app.
  if (urlPath === '/api/auth/register-user' && req.method === 'POST') {
    try {
      const creator = getSessionUser(req);
      if (!creator) return sendJson(res, 401, { error: 'Please sign in first.' });

      const { username, password, displayName, phone } = await parseRequestBody(req);
      const cleanUsername = (username || '').trim().toLowerCase();
      const cleanName = (displayName || '').trim() || cleanUsername;
      const cleanPhone = (phone || '').trim();
      if (!cleanUsername || cleanUsername.length < 3) return sendJson(res, 400, { error: 'Username must be at least 3 characters.' });
      if (!password || password.length < 4) return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      if (db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(cleanUsername)) {
        return sendJson(res, 409, { error: 'Username is already taken.' });
      }

      const userId = 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const inviteCode = 'FP-' + cleanUsername.toUpperCase();
      db.prepare(`
        INSERT INTO users (id, username, displayName, passwordHash, phone, inviteCode, createdAt, mustChangeCredentials)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `).run(userId, cleanUsername, cleanName, hashPassword(password), cleanPhone, inviteCode, Date.now());

      return sendJson(res, 201, {
        success: true,
        message: 'User created. Give these credentials to the new user.',
        user: { id: userId, username: cleanUsername, displayName: cleanName, phone: cleanPhone },
        credentials: { username: cleanUsername, password }
      });
    } catch (err) {
      console.error('Internal registration error:', err);
      return sendJson(res, 500, { error: 'Failed to create user.' });
    }
  }

  // Current session info
  if (urlPath === '/api/auth/me' && req.method === 'GET') {
    const user = getSessionUser(req);
    const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    if (user) {
      const row = db.prepare('SELECT id, username, displayName, phone, inviteCode, mustChangeCredentials FROM users WHERE id = ?').get(user.id);
      const fullUser = row ? { ...user, ...row } : user;
      return sendJson(res, 200, { authenticated: true, user: fullUser, hasUsers: userCount > 0 });
    }
    return sendJson(res, 200, { authenticated: false, hasUsers: userCount > 0 });
  }

  // Logout
  if (urlPath === '/api/auth/logout' && req.method === 'POST') {
    const auth = req.headers['authorization'];
    if (auth && auth.startsWith('Bearer ')) {
      activeSessions.delete(auth.slice(7).trim());
    }
    return sendJson(res, 200, { success: true });
  }

  // Search registered users
  if (urlPath === '/api/users/search' && req.method === 'GET') {
    const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
    const currentUser = getSessionUser(req);
    const currentUserId = currentUser ? currentUser.id : '';
    let users = [];
    if (!q) {
      users = db.prepare('SELECT id, username, displayName, phone, inviteCode FROM users LIMIT 15').all();
    } else {
      const pattern = `%${q}%`;
      users = db.prepare(`
        SELECT id, username, displayName, phone, inviteCode FROM users
        WHERE (LOWER(username) LIKE ? OR LOWER(displayName) LIKE ?)
        LIMIT 15
      `).all(pattern, pattern);
    }
    return sendJson(res, 200, { users: users.filter(u => u.id !== currentUserId) });
  }

  // Add registered friend
  if (urlPath === '/api/friends/add-registered' && req.method === 'POST') {
    try {
      const { username, color } = await parseRequestBody(req);
      const cleanUsername = (username || '').trim().toLowerCase().replace(/^@/, '');
      if (!cleanUsername) return sendJson(res, 400, { error: 'Username required' });

      const targetUser = db.prepare('SELECT id, username, displayName, phone FROM users WHERE LOWER(username) = ?').get(cleanUsername);
      if (!targetUser) {
        return sendJson(res, 404, { error: `User @${cleanUsername} is not registered yet. Invite them to register on FriendsPay!` });
      }

      const currentUser = getSessionUser(req);
      const currentUserId = currentUser ? currentUser.id : null;

      // Check if already exists in friends for currentUser
      const existing = db.prepare('SELECT * FROM friends WHERE (registeredUserId = ? OR LOWER(registeredUsername) = ?) AND (ownerUserId = ? OR ownerUserId IS NULL)').get(targetUser.id, targetUser.username, currentUserId);
      if (existing) {
        return sendJson(res, 200, { success: true, message: 'Already a registered friend', friend: existing });
      }

      const friendId = 'fr_' + Date.now();
      db.prepare(`
        INSERT INTO friends (id, ownerUserId, name, color, note, isRegistered, registeredUsername, registeredUserId, createdAt)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
      `).run(
        friendId,
        currentUserId,
        targetUser.displayName || targetUser.username,
        color || '#6366f1',
        targetUser.phone || '',
        targetUser.username,
        targetUser.id,
        Date.now()
      );

      if (currentUser) {
        try {
          db.prepare('INSERT OR IGNORE INTO friendships (id, userId, friendUserId, createdAt) VALUES (?, ?, ?, ?)').run('fs_' + Date.now() + '_1', currentUser.id, targetUser.id, Date.now());
          db.prepare('INSERT OR IGNORE INTO friendships (id, userId, friendUserId, createdAt) VALUES (?, ?, ?, ?)').run('fs_' + Date.now() + '_2', targetUser.id, currentUser.id, Date.now());
          // Also create friend card for targetUser
          db.prepare(`
            INSERT OR IGNORE INTO friends (id, ownerUserId, name, color, note, isRegistered, registeredUsername, registeredUserId, createdAt)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
          `).run('fr_' + Date.now() + '_recip', targetUser.id, currentUser.displayName || currentUser.username, '#6366f1', currentUser.phone || '', currentUser.username, currentUser.id, Date.now());
        } catch(e) {}
      }

      const newFriend = db.prepare('SELECT * FROM friends WHERE id = ?').get(friendId);
      return sendJson(res, 201, { success: true, friend: { ...newFriend, isRegistered: true } });
    } catch(err) {
      console.error('Error adding registered friend:', err);
      return sendJson(res, 500, { error: 'Failed to add registered friend' });
    }
  }

  // Check invite code info
  if (urlPath === '/api/invite/info' && req.method === 'GET') {
    const code = (parsedUrl.searchParams.get('code') || '').trim().toUpperCase();
    if (!code) return sendJson(res, 400, { error: 'Invite code required' });
    const user = db.prepare('SELECT id, username, displayName FROM users WHERE UPPER(inviteCode) = ? OR UPPER(username) = ?').get(code, code);
    if (user) {
      return sendJson(res, 200, { valid: true, inviter: { username: user.username, displayName: user.displayName } });
    }
    return sendJson(res, 200, { valid: false, message: 'Invalid invite code' });
  }

  // Create invite / Generate SMS invite
  if (urlPath === '/api/invite/create' && req.method === 'POST') {
    try {
      const { phone, name } = await parseRequestBody(req);
      const currentUser = getSessionUser(req) || { id: 'usr_guest', username: 'friendspay' };
      const userRow = db.prepare('SELECT inviteCode, displayName, username FROM users WHERE id = ?').get(currentUser.id);
      const inviteCode = userRow ? userRow.inviteCode : ('FP-' + currentUser.username.toUpperCase());

      const inviteId = 'inv_' + Date.now();
      db.prepare(`
        INSERT INTO invitations (id, inviterUserId, inviterUsername, inviteCode, inviteePhone, inviteeName, status, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(inviteId, currentUser.id, currentUser.username, inviteCode, phone || '', name || '', Date.now());

      const host = req.headers.host || 'localhost:3000';
      const inviteLink = `http://${host}/?invite=${inviteCode}`;
      const inviterName = userRow ? (userRow.displayName || userRow.username) : currentUser.username;
      const smsMessage = `Hey! ${inviterName} invited you to join FriendsPay to share and track expenses in LKR. Sign up here: ${inviteLink} (Code: ${inviteCode})`;

      return sendJson(res, 200, {
        success: true,
        inviteId,
        inviteCode,
        inviteLink,
        smsMessage,
        smsUrl: phone ? `sms:${phone}?body=${encodeURIComponent(smsMessage)}` : null
      });
    } catch(err) {
      console.error('Error creating invite:', err);
      return sendJson(res, 500, { error: 'Failed to create invite' });
    }
  }

  // 2. API: Get all data
  if (urlPath === '/api/data' && req.method === 'GET') {
    try {
      const currentUser = getSessionUser(req);
      let friends = [];
      let transactions = [];

      if (currentUser) {
        // Friends belonging to currentUser, strictly excluding currentUser themselves
        friends = db.prepare(`
          SELECT * FROM friends 
          WHERE isRegistered = 1 
            AND registeredUsername IS NOT NULL 
            AND registeredUsername != ''
            AND (registeredUserId IS NULL OR registeredUserId != ?)
            AND (ownerUserId = ? OR (ownerUserId IS NULL AND registeredUserId IN (SELECT friendUserId FROM friendships WHERE userId = ?)))
          ORDER BY createdAt ASC
        `).all(currentUser.id, currentUser.id, currentUser.id).map(f => ({
          ...f,
          isRegistered: true
        }));

        // Transactions involving currentUser
        const userTxs = db.prepare(`
          SELECT * FROM transactions 
          WHERE creditorUserId = ? OR debtorUserId = ? OR creatorUserId = ?
          ORDER BY createdAt ASC
        `).all(currentUser.id, currentUser.id, currentUser.id);

        transactions = userTxs.map(tx => {
          // Identify the other party
          const otherUserId = (tx.creditorUserId === currentUser.id) ? tx.debtorUserId : tx.creditorUserId;
          // Find friend card for this other party in currentUser's friends list
          const friendCard = friends.find(f => f.registeredUserId === otherUserId);
          const friendId = friendCard ? friendCard.id : tx.friendId;

          let type = tx.type;
          let settleDirection = tx.settleDirection;

          if (tx.type === 'payment' || tx.type === 'settle') {
            if (currentUser.id === tx.creditorUserId) {
              settleDirection = 'friend_paid'; // Friend paid me
            } else {
              settleDirection = 'i_paid'; // I paid friend
            }
          } else {
            if (currentUser.id === tx.creditorUserId) {
              type = 'friend_owes_me';
            } else if (currentUser.id === tx.debtorUserId) {
              type = 'i_owe_friend';
            }
          }

          return {
            ...tx,
            proofImages: (() => { try { return JSON.parse(tx.proofImages || '[]'); } catch { return []; } })(),
            friendId,
            type,
            settleDirection
          };
        });
      } else {
        friends = db.prepare("SELECT * FROM friends WHERE isRegistered = 1 AND registeredUsername != '' ORDER BY createdAt ASC").all().map(f => ({
          ...f,
          isRegistered: true
        }));
        transactions = db.prepare('SELECT * FROM transactions ORDER BY createdAt ASC').all();
      }

      const notifications = currentUser
        ? db.prepare(`SELECT * FROM notifications WHERE recipientUserId = ? ORDER BY date ASC`).all(currentUser.id)
        : db.prepare(`SELECT * FROM notifications WHERE recipientUserId IS NULL ORDER BY date ASC`).all();
      const notificationRows = notifications.map(n => ({
        ...n,
        read: Boolean(n.read)
      }));

      const themeRow = db.prepare("SELECT value FROM meta WHERE key = 'theme'").get();
      const theme = themeRow ? themeRow.value : 'light';

      return sendJson(res, 200, {
        friends,
        transactions,
        notifications: notificationRows,
        theme,
        source: 'sqlite'
      });
    } catch (err) {
      console.error('Error fetching data from SQLite:', err);
      return sendJson(res, 500, { error: 'Database query failed' });
    }
  }

  // 3. API: Save full state
  if (urlPath === '/api/save' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const { friends = [], transactions = [], notifications = [], theme = 'light' } = payload;
        const currentUser = getSessionUser(req);

        // Either party can submit a settlement request against the balance
        // direction they are settling. Proof is optional; the other user reviews it.
        if (currentUser) {
          for (const tx of transactions) {
            if ((tx.type !== 'payment' && tx.type !== 'settle') || db.prepare('SELECT id FROM transactions WHERE id = ?').get(tx.id)) continue;
            if (tx.settleDirection !== 'i_paid' && tx.settleDirection !== 'friend_paid') {
              return sendJson(res, 400, { error: 'Choose which side of the balance this settlement is for.' });
            }
            const proofs = Array.isArray(tx.proofImages) ? tx.proofImages.filter(image => typeof image === 'string' && image.startsWith('data:image/')) : [];
            if (proofs.length > 3) {
              return sendJson(res, 400, { error: 'A settlement can include up to 3 proof photos.' });
            }
            const friend = db.prepare('SELECT registeredUserId, ownerUserId FROM friends WHERE id = ?').get(tx.friendId);
            if (!friend?.registeredUserId || (friend.ownerUserId && friend.ownerUserId !== currentUser.id)) {
              return sendJson(res, 400, { error: 'Settlement requires a registered friend linked to your account.' });
            }
            if (tx.approvalStatus !== 'pending' || tx.approvalUserId !== friend.registeredUserId) {
              return sendJson(res, 400, { error: 'Settlement must be sent to the other user for approval.' });
            }
            const pendingSettlement = db.prepare(`
              SELECT id FROM transactions
              WHERE ((creatorUserId = ? AND approvalUserId = ?) OR (creatorUserId = ? AND approvalUserId = ?))
                AND type IN ('payment', 'settle') AND approvalStatus = 'pending'
              LIMIT 1
            `).get(currentUser.id, friend.registeredUserId, friend.registeredUserId, currentUser.id);
            if (pendingSettlement) {
              return sendJson(res, 409, { error: 'A settlement for this friend is already waiting for approval.' });
            }
            const debtEntries = db.prepare(`
              SELECT type, amount, creditorUserId, debtorUserId
              FROM transactions
              WHERE approvalStatus = 'accepted'
                AND ((creditorUserId = ? AND debtorUserId = ?) OR (creditorUserId = ? AND debtorUserId = ?))
            `).all(currentUser.id, friend.registeredUserId, friend.registeredUserId, currentUser.id);
            let signedBalance = 0;
            for (const entry of debtEntries) {
              if (entry.type === 'payment' || entry.type === 'settle') {
                if (entry.debtorUserId === currentUser.id) signedBalance += Number(entry.amount) || 0;
                else if (entry.creditorUserId === currentUser.id) signedBalance -= Number(entry.amount) || 0;
              } else {
                if (entry.creditorUserId === currentUser.id) signedBalance += Number(entry.amount) || 0;
                else if (entry.debtorUserId === currentUser.id) signedBalance -= Number(entry.amount) || 0;
              }
            }
            const balanceAvailableToSettle = tx.settleDirection === 'i_paid'
              ? Math.max(0, -signedBalance)
              : Math.max(0, signedBalance);
            const settlementAmount = Number(tx.amount);
            if (!Number.isFinite(settlementAmount) || settlementAmount < 0.01 || balanceAvailableToSettle <= 0.01 || settlementAmount > balanceAvailableToSettle + 0.01) {
              return sendJson(res, 400, { error: 'Settlement amount must fit the existing balance in that direction.' });
            }
          }
        }

        // Save inside transaction
        db.exec('BEGIN TRANSACTION;');

        // Save theme
        db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('theme', ?)").run(theme);

        // Save friends
        const insertFriend = db.prepare(`
          INSERT OR REPLACE INTO friends (id, ownerUserId, name, color, note, pin, isRegistered, registeredUsername, registeredUserId, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        `);
        for (const f of friends) {
          if (!f.registeredUsername) continue;
          if (currentUser && f.registeredUserId === currentUser.id) continue;
          insertFriend.run(
            f.id,
            currentUser ? currentUser.id : (f.ownerUserId || null),
            f.name, f.color || '', f.note || '', f.pin || null,
            f.registeredUsername || '', f.registeredUserId || '',
            f.createdAt || Date.now()
          );
        }

        // Save transactions
        const insertTx = db.prepare(`
          INSERT OR REPLACE INTO transactions (id, creatorUserId, creditorUserId, debtorUserId, type, desc, amount, friendId, dueDate, paymentMethod, settleDirection, date, category, createdAt, approvalStatus, rejectionReason, rejectionCleared, proofImages, approvalUserId)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const t of transactions) {
          // Keep server decisions authoritative when a device submits stale cached state.
          const savedDecision = db.prepare('SELECT approvalStatus, rejectionReason, rejectionCleared, approvalUserId FROM transactions WHERE id = ?').get(t.id);
          let creatorUserId = t.creatorUserId || (currentUser ? currentUser.id : null);
          let creditorUserId = t.creditorUserId;
          let debtorUserId = t.debtorUserId;

          // Lookup target friend in DB
          const targetFriend = db.prepare('SELECT registeredUserId, ownerUserId FROM friends WHERE id = ?').get(t.friendId);
          const friendUserId = targetFriend ? targetFriend.registeredUserId : null;

          if (currentUser && friendUserId) {
            if (t.type === 'friend_owes_me') {
              creditorUserId = currentUser.id;
              debtorUserId = friendUserId;
            } else if (t.type === 'i_owe_friend') {
              creditorUserId = friendUserId;
              debtorUserId = currentUser.id;
            } else if (t.type === 'payment' || t.type === 'settle') {
              if (t.settleDirection === 'friend_paid') {
                creditorUserId = currentUser.id;
                debtorUserId = friendUserId;
              } else {
                creditorUserId = friendUserId;
                debtorUserId = currentUser.id;
              }
            }
          }

          insertTx.run(
            t.id,
            creatorUserId,
            creditorUserId,
            debtorUserId,
            t.type,
            t.desc || '',
            t.amount || 0,
            t.friendId || '',
            t.dueDate || '',
            t.paymentMethod || '',
            t.settleDirection || '',
            t.date || '',
            t.category || 'general',
            t.createdAt || Date.now(),
            savedDecision?.approvalStatus || t.approvalStatus || 'accepted',
            savedDecision?.rejectionReason ?? t.rejectionReason ?? null,
            savedDecision?.rejectionCleared ?? (t.rejectionCleared ? 1 : 0),
            JSON.stringify(t.proofImages || []),
            savedDecision?.approvalUserId || t.approvalUserId || (t.approvalStatus === 'pending' ? friendUserId : null)
          );
        }

        // Save notifications
        if (currentUser) {
          db.prepare('DELETE FROM notifications WHERE recipientUserId = ?').run(currentUser.id);
        } else {
          db.exec('DELETE FROM notifications WHERE recipientUserId IS NULL AND senderUserId IS NULL;');
        }
        const insertNotif = db.prepare(`
          INSERT OR REPLACE INTO notifications (id, friendId, friendName, phone, type, amount, desc, balanceAfter, message, date, read, recipientUserId, senderUserId)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const n of notifications) {
          insertNotif.run(
            n.id, n.friendId || '', n.friendName || '', n.phone || '',
            n.type || '', n.amount || 0, n.desc || '', n.balanceAfter || 0,
            n.message || '', n.date || '', n.read ? 1 : 0,
            n.recipientUserId || null, n.senderUserId || (currentUser ? currentUser.id : null)
          );
        }

        // Save theme
        db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('theme', ?)").run(theme);

        db.exec('COMMIT;');

        return sendJson(res, 200, { success: true, database: 'friends_money.db' });
      } catch (err) {
        console.error('Error saving state to SQLite:', err);
        try { db.exec('ROLLBACK;'); } catch (e) {}
        return sendJson(res, 500, { error: 'Failed to write to database' });
      }
    });
    return;
  }

  if (urlPath === '/api/transactions/respond' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const currentUser = getSessionUser(req);
        if (!currentUser) return sendJson(res, 401, { error: 'Sign in required' });
        const { transactionId, decision, reason = '' } = JSON.parse(body || '{}');
        if (!['accepted', 'rejected'].includes(decision)) return sendJson(res, 400, { error: 'Invalid decision' });
        if (decision === 'rejected' && !String(reason).trim()) return sendJson(res, 400, { error: 'A rejection reason is required' });
        const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(transactionId);
        const isOtherParty = tx && (tx.approvalUserId ? tx.approvalUserId === currentUser.id : (currentUser.id !== tx.creatorUserId && (currentUser.id === tx.debtorUserId || currentUser.id === tx.creditorUserId)));
        if (!isOtherParty || tx.approvalStatus !== 'pending') return sendJson(res, 404, { error: 'Pending transaction not found' });
        db.prepare('UPDATE transactions SET approvalStatus = ?, rejectionReason = ? WHERE id = ?').run(decision, decision === 'rejected' ? String(reason).trim() : null, transactionId);
        return sendJson(res, 200, { success: true, approvalStatus: decision });
      } catch (err) {
        console.error('Error responding to pending assignment:', err);
        return sendJson(res, 500, { error: 'Could not update assignment' });
      }
    });
    return;
  }

  if (urlPath === '/api/transactions/clear-rejection' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const currentUser = getSessionUser(req);
        if (!currentUser) return sendJson(res, 401, { error: 'Sign in required' });
        const { transactionId } = JSON.parse(body || '{}');
        const tx = db.prepare('SELECT creatorUserId, approvalStatus FROM transactions WHERE id = ?').get(transactionId);
        if (!tx || tx.creatorUserId !== currentUser.id || tx.approvalStatus !== 'rejected') return sendJson(res, 404, { error: 'Rejected assignment not found' });
        db.prepare('UPDATE transactions SET rejectionCleared = 1 WHERE id = ?').run(transactionId);
        return sendJson(res, 200, { success: true });
      } catch (err) {
        console.error('Error clearing rejection message:', err);
        return sendJson(res, 500, { error: 'Could not clear rejection message' });
      }
    });
    return;
  }

  if (urlPath === '/api/transactions/delete' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required' });
        const { transactionId } = JSON.parse(body || '{}');
        const result = db.prepare('DELETE FROM transactions WHERE id = ? AND (creatorUserId = ? OR creditorUserId = ? OR debtorUserId = ?)').run(transactionId, user.id, user.id, user.id);
        if (!result.changes) return sendJson(res, 404, { error: 'Transaction not found' });
        return sendJson(res, 200, { success: true });
      } catch (err) { return sendJson(res, 500, { error: 'Could not delete transaction' }); }
    });
    return;
  }

  if (urlPath === '/api/transactions/delete-all' && req.method === 'POST') {
    const currentUser = getSessionUser(req);
    if (!currentUser) return sendJson(res, 401, { error: 'Sign in required' });
    try {
      const result = db.prepare('DELETE FROM transactions WHERE creatorUserId = ? OR creditorUserId = ? OR debtorUserId = ?').run(currentUser.id, currentUser.id, currentUser.id);
      return sendJson(res, 200, { success: true, deleted: result.changes });
    } catch (err) {
      console.error('Error deleting transaction history:', err);
      return sendJson(res, 500, { error: 'Could not delete transaction history' });
    }
  }

  // 4. Serve static files
  let filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(__dirname, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('File Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  });
});

function startServer(port) {
  server.listen(port, () => {
    console.log(`===============================================`);
    console.log(`🚀 FriendsPay is running with SQLite database!`);
    console.log(`🌐 Open in browser: http://localhost:${port}`);
    console.log(`📁 Database file: ${DB_PATH}`);
    console.log(`===============================================`);
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${port} in use, trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error(err);
    }
  });
}

startServer(Number(PORT));
