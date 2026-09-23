/**
 * ご縁ガール セキュリティ監査・基盤回帰テスト (test/security_audit_test.js)
 * 1. ソルト付きscryptハッシュおよびレガシー互換・自動リハッシュの検証
 * 2. RBAC・テナント完全分離（店舗間アクセス遮断・管理者権限分離）の検証
 * 3. 不正トークン・無効セッションの遮断検証
 */

const http = require('node:http');
const { hashPassword, verifyPassword, hashPass } = require('../server/auth');
const { db } = require('../server/db');
const server = require('../server/server.js');

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:8090';

function api(method, endpoint, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + endpoint);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = {};
        try { json = JSON.parse(data); } catch (e) { json = { text: data }; }
        resolve({ status: res.statusCode, data: json });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runSecurityAuditTests() {
  console.log('================================================================');
  console.log('🛡️ ご縁ガール セキュリティ監査・回帰テスト');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName} - ${details}`);
      failed++;
    }
  }

  try {
    if (!server.listening) {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(8090, () => {
          server.off('error', reject);
          resolve();
        });
      });
    }
    // -------------------------------------------------------------------------
    // 1. パスワードハッシュアルゴリズムの検証
    // -------------------------------------------------------------------------
    console.log('--- 1. パスワードハッシュ・暗号化強度テスト ---');
    const rawPass = 'AuditTestPass_2026!#$';
    const scryptHash = hashPassword(rawPass);
    assert(scryptHash.startsWith('scrypt:'), 'scrypt形式プレフィックス生成確認');
    assert(scryptHash.split(':').length === 3, 'ソルトおよびハッシュ値の3要素構造確認');
    assert(verifyPassword(rawPass, scryptHash), '正しいパスワードによるscrypt検証成功');
    assert(!verifyPassword('WrongPass_12345', scryptHash), '誤ったパスワードの確実な拒絶');

    const legacyHash = hashPass(rawPass);
    assert(legacyHash.length === 64, 'レガシーSHA-256ハッシュ長確認');
    assert(verifyPassword(rawPass, legacyHash), 'レガシーSHA-256の後方互換検証成功');

    // -------------------------------------------------------------------------
    // 2. ログインおよび自動リハッシュ（透過的アップグレード）の検証
    // -------------------------------------------------------------------------
    console.log('\n--- 2. 認証・自動リハッシュ（透過的セキュリティ移行）テスト ---');
    // テスト用一時ユーザーをレガシーハッシュで投入
    const tempUser = 'test_audit_user_' + Date.now();
    const tempPass = 'TempPass_2026_Secure!';
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, store_id, display_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('USR_' + tempUser, tempUser, hashPass(tempPass), 'store_owner', 'C001', '監査一時ユーザー', new Date().toISOString());

    const userBefore = db.prepare('SELECT password_hash FROM users WHERE username = ?').get(tempUser);
    assert(!userBefore.password_hash.startsWith('scrypt:'), 'ログイン前のハッシュがレガシー形式であること');

    // ログイン実行
    const loginRes = await api('POST', '/api/auth/login', { username: tempUser, password: tempPass });
    assert(loginRes.status === 200 && loginRes.data.token, 'レガシーハッシュユーザーの正常ログイン');

    const userAfter = db.prepare('SELECT password_hash FROM users WHERE username = ?').get(tempUser);
    assert(userAfter.password_hash.startsWith('scrypt:'), 'ログイン後にソルト付きscryptへ自動安全アップグレード完了');

    // アップグレード後のハッシュで再ログイン確認
    const reLoginRes = await api('POST', '/api/auth/login', { username: tempUser, password: tempPass });
    assert(reLoginRes.status === 200, 'ソルト付きscryptハッシュによる再ログイン成功');

    // 不正パスワード拒絶確認
    const failLoginRes = await api('POST', '/api/auth/login', { username: tempUser, password: 'IncorrectPassword999' });
    assert(failLoginRes.status === 401, '誤ったパスワードによるログイン401拒絶');

    // クリーンアップ
    db.prepare('DELETE FROM users WHERE username = ?').run(tempUser);

    // -------------------------------------------------------------------------
    // 3. 認可・テナント分離（他店舗データアクセス遮断）テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 3. 認可・テナント完全分離テスト ---');
    // 管理者ログイン
    const adminLogin = await api('POST', '/api/auth/login', { username: 'admin', password: 'admin_secret_2026' });
    const adminToken = adminLogin.data.token;

    // 店舗C001ログイン
    const c001Login = await api('POST', '/api/auth/login', { username: 'hotel_c001', password: 'c001_secret_2026' });
    const c001Token = c001Login.data.token;

    // 管理者によるシステム設定変更（200 OK）
    const adminSettingsRes = await api('PUT', '/api/system/settings', { operator_name: 'ご縁ガール運営本部' }, adminToken);
    assert(adminSettingsRes.status === 200, '管理者による特権API（システム設定更新）アクセス許可 (200 OK)');

    // 店舗ユーザーによる管理者専用APIアクセス拒否（403 Forbidden）
    const storeSettingsForbidden = await api('PUT', '/api/system/settings', { operator_name: '改ざん試行' }, c001Token);
    assert(storeSettingsForbidden.status === 403, '店舗ユーザーの特権APIアクセス拒絶 (403 Forbidden)');

    // 店舗ユーザーによる非公開施設情報（担当者・連絡先）アクセス拒絶（403 Forbidden）
    const unauthPrivRes = await api('GET', '/api/spots/SPOT_01/private', null, c001Token);
    assert(unauthPrivRes.status === 403, '店舗ユーザーによる非公開施設情報の取得拒絶 (403 Forbidden)');

    // 偽造トークンによるアクセス拒絶（401 Unauthorized）
    const fakeTokenRes = await api('GET', '/api/auth/me', null, 'FORGED_INVALID_TOKEN_XYZ');
    assert(fakeTokenRes.status === 401, '偽造トークンによるリクエスト拒絶 (401 Unauthorized)');

    // トークンなしアクセス拒絶（401 Unauthorized）
    const noTokenRes = await api('GET', '/api/auth/me', null, null);
    assert(noTokenRes.status === 401, 'トークンなしアクセス拒絶 (401 Unauthorized)');

    // 非公開ファイルへの直接HTTPアクセス遮断（403 Forbidden）
    const directFileRes = await api('GET', '/server/private_storage/goen_network.sqlite');
    assert(directFileRes.status === 403, '非公開DBファイル直接HTTPアクセス拒絶 (403 Forbidden)');

  } catch (err) {
    console.error('テスト実行時例外:', err);
    failed++;
  }

  console.log('\n================================================================');
  console.log(`📊 セキュリティ監査テスト結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exitCode = 1;
  }
}

runSecurityAuditTests()
  .catch(err => { console.error('テスト実行時例外:', err); process.exitCode = 1; })
  .finally(() => server.close());
