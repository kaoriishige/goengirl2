/**
 * ご縁ガール 認証・権限管理モジュール
 * 暗号論的トークン、本人認証、RBAC、店舗分離、紹介先トークン検証
 */

const crypto = require('node:crypto');
const { db } = require('./db');

// 安全なパスワードハッシュ生成（scrypt + 16バイトソルト）
function hashPassword(password, salt = null) {
  if (!salt) {
    salt = crypto.randomBytes(16).toString('hex');
  }
  const derived = crypto.scryptSync(password, salt, 32);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

// 後方互換用レガシーハッシュ関数
const hashPass = (p) => crypto.createHash('sha256').update(p).digest('hex');

// パスワード検証（新形式scryptおよびレガシーSHA-256の両方に対応、タイミング攻撃防御）
function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;

  // scrypt形式: scrypt:<salt>:<hash>
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const expected = parts[2];
    try {
      const derived = crypto.scryptSync(password, salt, 32).toString('hex');
      return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(derived, 'hex'));
    } catch {
      return false;
    }
  }

  // レガシーSHA-256形式（64文字hex）
  if (storedHash.length === 64 && /^[0-9a-f]+$/i.test(storedHash)) {
    const legacyHash = crypto.createHash('sha256').update(password).digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(storedHash, 'hex'), Buffer.from(legacyHash, 'hex'));
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * 本人ログイン（ユーザー名・パスワード検証）
 */
function login(username, password) {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user) {
    return { error: 'ユーザー名またはパスワードが正しくありません', status: 401 };
  }

  if (!verifyPassword(password, user.password_hash)) {
    return { error: 'ユーザー名またはパスワードが正しくありません', status: 401 };
  }

  // レガシーハッシュの場合はソルト付きscryptへ自動安全アップグレード（リハッシュ）
  if (!user.password_hash.startsWith('scrypt:')) {
    try {
      const upgradedHash = hashPassword(password);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(upgradedHash, user.id);
    } catch (e) {
      console.warn('Password re-hash upgrade failed:', e);
    }
  }

  // 暗号論的推測困難セッショントークン生成 (256-bit hex)
  const token = 'SEC_SESS_' + crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); // 24時間

  db.prepare(`
    INSERT INTO sessions (token, user_id, role, store_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, user.id, user.role, user.store_id, expiresAt, new Date().toISOString());

  return {
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      store_id: user.store_id,
      display_name: user.display_name
    }
  };
}

/**
 * セッショントークン検証
 */
function verifySession(token) {
  if (!token) return null;

  const session = db.prepare(`
    SELECT s.*, u.username, u.display_name
    FROM sessions s
    JOIN users u ON s.user_id = u.id
    WHERE s.token = ?
  `).get(token);

  if (!session) return null;

  // 有効期限チェック
  if (new Date(session.expires_at) < new Date()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return {
    user_id: session.user_id,
    username: session.username,
    role: session.role,
    store_id: session.store_id,
    display_name: session.display_name
  };
}

/**
 * ログアウト（セッション破棄）
 */
function logout(token) {
  if (!token) return false;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  return true;
}

/**
 * 紹介先セキュアトークン生成
 */
function generateSpotToken(spotId, allowedActions = ['view', 'submit_assets', 'consent', 'decline'], expiryDays = 14) {
  const token = 'SEC_SPOT_' + crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO spot_tokens (token, spot_id, expires_at, allowed_actions, revoked, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(token, spotId, expiresAt, JSON.stringify(allowedActions), new Date().toISOString());

  return { token, expiresAt, spotId };
}

/**
 * 紹介先トークン検証
 */
function verifySpotToken(token, requiredAction = 'view') {
  if (!token) return { valid: false, reason: 'トークンが指定されていません', status: 401 };

  const rec = db.prepare('SELECT * FROM spot_tokens WHERE token = ?').get(token);
  if (!rec) {
    return { valid: false, reason: '無効なトークンです', status: 401 };
  }

  if (rec.revoked === 1) {
    return { valid: false, reason: 'この確認URLは失効されています', status: 403 };
  }

  if (new Date(rec.expires_at) < new Date()) {
    return { valid: false, reason: 'この確認URLの有効期限が切れています', status: 403 };
  }

  const allowedActions = JSON.parse(rec.allowed_actions || '[]');
  if (!allowedActions.includes(requiredAction)) {
    return { valid: false, reason: `このトークンでは許可されていない操作です (${requiredAction})`, status: 403 };
  }

  return { valid: true, spot_id: rec.spot_id, allowed_actions: allowedActions };
}

/**
 * 紹介先トークン失効化
 */
function revokeSpotToken(token) {
  const res = db.prepare('UPDATE spot_tokens SET revoked = 1 WHERE token = ?').run(token);
  return res.changes > 0;
}

module.exports = {
  login,
  verifySession,
  logout,
  generateSpotToken,
  verifySpotToken,
  revokeSpotToken,
  hashPassword,
  verifyPassword,
  hashPass
};
