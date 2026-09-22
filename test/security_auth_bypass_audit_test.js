const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

console.log('================================================================');
console.log('🔒 Cloud Run API 認証回避・ポイント不正付与・テナント分離 包括セキュリティ監査');
console.log('================================================================');

const TEST_PORT = 8097;
let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✅ [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`❌ [FAIL] ${message}`);
    failCount++;
  }
}

// ヘルパー: テスト用JWT生成 (Base64URL)
function makeTestJwt(header, payload) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64(header)}.${b64(payload)}.mockSignatureBytes`;
}

// ヘルパー: HTTPリクエスト
function request(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(postData ? { 'Content-Length': Buffer.byteLength(JSON.stringify(postData)) } : {}),
        ...options.headers
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(JSON.stringify(postData));
    req.end();
  });
}

async function runAudit() {
  // 1. 本番モード (NODE_ENV=production, GCP_PROJECT=goengirl-staging) でサーバー起動
  const proc = spawn('node', ['server/cloud_run_api.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      API_PORT: String(TEST_PORT),
      NODE_ENV: 'production',
      GCP_PROJECT: 'goengirl-staging'
    },
    stdio: 'pipe'
  });

  await new Promise(r => setTimeout(r, 1200));

  try {
    const nowSec = Math.floor(Date.now() / 1000);

    // テスト1: 本番モードでのモックトークン（MOCK_TOKEN_ADMIN）遮断
    const res1 = await request({
      path: '/api/auth/verify',
      method: 'GET',
      headers: { 'Authorization': 'Bearer MOCK_TOKEN_ADMIN' }
    });
    assert(res1.status === 401, '本番モードで MOCK_TOKEN_ADMIN は確実に 401 Unauthorized で遮断される');

    // テスト2: 本番モードでの素の文字列トークン遮断
    const res2 = await request({
      path: '/api/auth/verify',
      method: 'GET',
      headers: { 'Authorization': 'Bearer MEMBER_001' }
    });
    assert(res2.status === 401, '本番モードで素のUID文字列トークンは確実に 401 で遮断される');

    // テスト3: 不正アルゴリズム (none) のJWT遮断
    const badAlgJwt = makeTestJwt({ alg: 'none', typ: 'JWT' }, {
      sub: 'test_user_1',
      aud: 'goengirl-staging',
      iss: 'https://securetoken.google.com/goengirl-staging',
      exp: nowSec + 3600
    });
    const res3 = await request({
      path: '/api/auth/verify',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${badAlgJwt}` }
    });
    assert(res3.status === 401, '不正アルゴリズム (alg: none) のJWTは 401 で遮断される');

    // テスト4: 別プロジェクト (aud: other-project) のJWT遮断
    const wrongAudJwt = makeTestJwt({ alg: 'RS256', typ: 'JWT' }, {
      sub: 'test_user_1',
      aud: 'malicious-other-project',
      iss: 'https://securetoken.google.com/malicious-other-project',
      exp: nowSec + 3600
    });
    const res4 = await request({
      path: '/api/auth/verify',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${wrongAudJwt}` }
    });
    assert(res4.status === 401, '別プロジェクト (aud不一致) のJWTは 401 で遮断される');

    // テスト5: 期限切れ (exp超過) のJWT遮断
    const expiredJwt = makeTestJwt({ alg: 'RS256', typ: 'JWT' }, {
      sub: 'test_user_1',
      aud: 'goengirl-staging',
      iss: 'https://securetoken.google.com/goengirl-staging',
      exp: nowSec - 500
    });
    const res5 = await request({
      path: '/api/auth/verify',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${expiredJwt}` }
    });
    assert(res5.status === 401, '期限切れ (exp超過) のJWTは 401 で遮断される');

    // テスト6: 正当なステージングIDトークン (RS256, aud=goengirl-staging, 有効期限内)
    const validMemberJwt = makeTestJwt({ alg: 'RS256', typ: 'JWT' }, {
      sub: 'VALID_MEMBER_99',
      email: 'member99@staging.test',
      aud: 'goengirl-staging',
      iss: 'https://securetoken.google.com/goengirl-staging',
      exp: nowSec + 3600,
      auth_time: nowSec - 60
    });
    const res6 = await request({
      path: '/api/auth/verify',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${validMemberJwt}` }
    });
    assert(res6.status === 200 && res6.data.user.uid === 'VALID_MEMBER_99', '正当なステージングIDトークンは 200 OK で認証される');

    // テスト7: 一般会員による店舗情報更新・店舗登録の遮断 (403 Forbidden)
    const res7 = await request({
      path: '/api/stores/ST_DEMO_001',
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${validMemberJwt}` }
    }, { name: '改ざん店舗名' });
    assert(res7.status === 403, '一般会員による店舗更新は確実に 403 Forbidden で遮断される');

    const res7b = await request({
      path: '/api/stores',
      method: 'POST',
      headers: { 'Authorization': `Bearer ${validMemberJwt}` }
    }, { name: '無断新規店舗' });
    assert(res7b.status === 403, '一般会員による店舗新規登録は 403 Forbidden で遮断される');

    // テスト8: チェックイン時のポイント不正付与パラメータ（points: 99999）遮断テスト
    // クライアント側から大量ポイントを注入しようとしても、サーバー計算値のみが適用されること
    const dummyImage = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAB'.padEnd(800, 'A');

    const res8 = await request({
      path: '/api/checkin/panel',
      method: 'POST',
      headers: { 'Authorization': `Bearer ${validMemberJwt}` }
    }, {
      store_id: 'ST_DEMO_001',
      user_lat: 36.933365,
      user_lng: 140.017654,
      gps_accuracy: 10,
      points: 99999, // 不正パラメータ
      pointsAwarded: 99999, // 不正パラメータ
      userId: 'VICTIM_USER_001', // 他人UID注入
      image_payload: {
        imageBase64: dummyImage,
        recognizedSignature: 'CHAR_MILK',
        marker_detected: true,
        marker_id: 'GOEN_NASU_001',
        similarity_score: 0.95
      }
    });

    if (res8.status !== 200) {
      console.log('DEBUG res8 status:', res8.status, 'data:', res8.data);
    }
    assert(res8.status === 200, '初訪問チェックインが正常に承認される');
    assert(res8.data.points_awarded === 100, 'クライアントの points: 99999 は無視され、初回100ptのみ付与される');
    assert(res8.data.user_id === 'VALID_MEMBER_99', '他人UID (VICTIM_USER_001) の注入は無視され、トークン本人 (VALID_MEMBER_99) に付与される');

    // テスト9: 既存会員データの上書き・初期化防止テスト (MEMBER_001 = 250pt)
    const res9 = await request({
      path: '/api/auth/register',
      method: 'POST'
    }, {
      uid: 'MEMBER_001',
      email: 'yamada@example.com',
      name: '山田 太郎 (再登録試行)',
      oshi_girl: 'CHAR_MILK'
    });
    assert(res9.status === 200, '既存会員の再登録リクエストが処理される');
    assert(res9.data.user.points === 250, '既存会員の保有ポイント (250pt) が 0 に初期化されず完全に保護されている');

    console.log('================================================================');
    console.log(`監査結果: 成功 ${passCount} 件 / 失敗 ${failCount} 件`);
    console.log('================================================================');

  } finally {
    proc.kill('SIGINT');
  }

  if (failCount > 0) {
    process.exit(1);
  }
}

runAudit().catch(err => {
  console.error('Audit failed with error:', err);
  process.exit(1);
});
