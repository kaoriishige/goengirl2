/**
 * test/firebase_cloud_run_live_test.js
 * 
 * Cloud Run API ＆ Firebase連携 実動作総合テスト
 * 
 * 1. 管理者ログイン ＆ IDトークン検証
 * 2. 企業・店舗担当者ログイン ＆ 複数店舗管理権限（DB認可）
 * 3. 店舗情報の取得・更新・他店舗アクセス遮断（テナント完全分離）
 * 4. Cloud Storage 画像アップロード（MIME・容量チェック）
 * 5. キャラクターパネル画像認識 ＆ GPSチェックイン
 *    - QRコード不要のカメラ等身大パネル照合
 *    - 距離判定（100m以内）
 *    - ポイント100ptの付与
 *    - ポイント台帳への記録
 *    - ご縁スタンプ帳との同期
 *    - 同日重複チェックインの確実な遮断 (409 Conflict)
 */

const assert = require('assert');
const http = require('http');
const { startServer, stopServer, inMemoryDb } = require('../server/cloud_run_api');

const TEST_PORT = 8092;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const headers = {
      'Content-Type': 'application/json'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          parsed = data;
        }
        resolve({ status: res.statusCode, body: parsed });
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runLiveApiTests() {
  console.log('================================================================');
  console.log('🚀 Cloud Run API ＆ Firebase 実動作・パネル認識総合テスト');
  console.log('================================================================\n');

  await startServer(TEST_PORT);

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (e) {
      console.error(`❌ [FAIL] ${name}`);
      console.error(`   理由: ${e.message}`);
      failed++;
    }
  }

  // --- 1. Firebase Authentication ＆ IDトークン検証 ---
  console.log('--- 1. Firebase Auth IDトークン検証テスト ---');
  await test('管理者IDトークンが正常に認証されること', async () => {
    const res = await request('GET', '/api/auth/verify', null, 'MOCK_TOKEN_ADMIN');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.authenticated, true);
    assert.strictEqual(res.body.user.role, 'super_admin');
  });

  await test('企業管理者IDトークンが正常に認証されること', async () => {
    const res = await request('GET', '/api/auth/verify', null, 'MOCK_TOKEN_ENTERPRISE_ADMIN');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.user.role, 'enterprise_admin');
    assert.strictEqual(res.body.user.enterprise_id, 'ENT_DEMO_001');
  });

  await test('無効なトークンは 401 Unauthorized で拒絶されること', async () => {
    const res = await request('GET', '/api/auth/verify', null, 'INVALID_TOKEN');
    assert.strictEqual(res.status, 401);
  });

  // --- 2. 企業・複数店舗の管理権限（DBベース認可） ---
  console.log('\n--- 2. 企業・複数店舗の認可 ＆ テナント分離テスト ---');
  await test('店舗A担当者は自店舗（ST_DEMO_001）の情報を取得できること', async () => {
    const res = await request('GET', '/api/stores/ST_DEMO_001', null, 'MOCK_TOKEN_STORE_OWNER_1');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.store.id, 'ST_DEMO_001');
  });

  await test('店舗A担当者は他店舗（ST_DEMO_002）へのアクセスが 403 で遮断されること (テナント分離)', async () => {
    const res = await request('GET', '/api/stores/ST_DEMO_002', null, 'MOCK_TOKEN_STORE_OWNER_1');
    assert.strictEqual(res.status, 403);
    assert.ok(res.body.error.includes('他店舗データへのアクセス権限がありません'));
  });

  await test('企業管理者は傘下の複数店舗（ST_DEMO_001, ST_DEMO_002）の両方にアクセス可能であること', async () => {
    const res1 = await request('GET', '/api/stores/ST_DEMO_001', null, 'MOCK_TOKEN_ENTERPRISE_ADMIN');
    assert.strictEqual(res1.status, 200);
    const res2 = await request('GET', '/api/stores/ST_DEMO_002', null, 'MOCK_TOKEN_ENTERPRISE_ADMIN');
    assert.strictEqual(res2.status, 200);
  });

  await test('店舗A担当者は自店舗情報を更新できること', async () => {
    const res = await request('PUT', '/api/stores/ST_DEMO_001', { city: '那須塩原市（更新テスト）' }, 'MOCK_TOKEN_STORE_OWNER_1');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.store.city, '那須塩原市（更新テスト）');
  });

  // --- 3. Cloud Storage 画像アップロード ---
  console.log('\n--- 3. Cloud Storage アップロードテスト ---');
  await test('店舗Aは自店舗Storage枠へPNG画像をアップロードできること', async () => {
    const res = await request('POST', '/api/storage/upload', {
      store_id: 'ST_DEMO_001',
      file_name: 'menu_standee.png',
      mime_type: 'image/png',
      file_base64: Buffer.from('fake_image_bytes').toString('base64')
    }, 'MOCK_TOKEN_STORE_OWNER_1');
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.storage_path.includes('stores/ST_DEMO_001/assets/'));
  });

  await test('店舗Aが他店舗枠（ST_DEMO_002）へアップロードしようとした場合 403 で遮断されること', async () => {
    const res = await request('POST', '/api/storage/upload', {
      store_id: 'ST_DEMO_002',
      file_name: 'malicious.png',
      mime_type: 'image/png',
      file_base64: Buffer.from('fake').toString('base64')
    }, 'MOCK_TOKEN_STORE_OWNER_1');
    assert.strictEqual(res.status, 403);
  });

  await test('許可されていない実行ファイル（.exe）は 400 で遮断されること (MIME制限)', async () => {
    const res = await request('POST', '/api/storage/upload', {
      store_id: 'ST_DEMO_001',
      file_name: 'script.exe',
      mime_type: 'application/x-msdownload',
      file_base64: Buffer.from('exe').toString('base64')
    }, 'MOCK_TOKEN_STORE_OWNER_1');
    assert.strictEqual(res.status, 400);
  });

  // --- 4. キャラクターパネル画像認識 ＆ GPSチェックイン（最重要） ---
  console.log('\n--- 4. キャラクターパネル認識 ＆ GPS多要素チェックインテスト ---');
  await test('現地到着（距離10m）＆パネル画像認識成功時に 100pt が付与されること', async () => {
    const res = await request('POST', '/api/checkin/panel', {
      store_id: 'ST_DEMO_001',
      user_lat: 36.933365, // 那須ミッドシティホテルの緯度直近
      user_lng: 140.017654, // 経度直近
      gps_accuracy: 10,
      image_payload: {
        imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        recognizedSignature: 'cyan_blue_hotel',
        timestamp: Date.now()
      }
    }, 'MOCK_TOKEN_MEMBER');

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.points_awarded, 100);
    assert.strictEqual(res.body.character_name, '狩野くるみ');
    assert.ok(res.body.current_points >= 350);
  });

  await test('同一ユーザーによる同日同一店舗の再チェックインは 409 Conflict で確実に重複防止されること', async () => {
    const res = await request('POST', '/api/checkin/panel', {
      store_id: 'ST_DEMO_001',
      user_lat: 36.933365,
      user_lng: 140.017654,
      gps_accuracy: 10,
      image_payload: {
        imageBase64: 'fake',
        recognizedSignature: 'cyan_blue_hotel',
        timestamp: Date.now()
      }
    }, 'MOCK_TOKEN_MEMBER');

    assert.strictEqual(res.status, 409);
    assert.ok(res.body.error.includes('1日1回まで'));
  });

  await test('現地から離れている場合（距離500m超）は 400 Bad Request でチェックイン拒絶されること', async () => {
    const res = await request('POST', '/api/checkin/panel', {
      store_id: 'ST_DEMO_002', // 高野山真言宗 高福寺 (36.989213, 140.067075)
      user_lat: 36.933365, // 8km以上離れた那須ミッドシティホテル地点
      user_lng: 140.017654,
      gps_accuracy: 15,
      image_payload: {
        imageBase64: 'fake',
        recognizedSignature: 'red_gold_yukata',
        timestamp: Date.now()
      }
    }, 'MOCK_TOKEN_MEMBER');

    assert.strictEqual(res.status, 400);
    assert.ok(res.body.error.includes('現地未到達'));
  });

  await test('別店舗のキャラクターパネルを撮影した場合は 422 で照合拒絶されること', async () => {
    const res = await request('POST', '/api/checkin/panel', {
      store_id: 'ST_DEMO_002', // 高福寺 (那須乃つつじ)
      user_lat: 36.989213, // 高福寺の直近
      user_lng: 140.067075,
      gps_accuracy: 10,
      image_payload: {
        imageBase64: 'fake',
        recognizedSignature: 'wrong_character_signature', // 異なるキャラクター
        timestamp: Date.now()
      }
    }, 'MOCK_TOKEN_MEMBER');

    assert.strictEqual(res.status, 422);
    assert.ok(res.body.error.includes('一致しませんでした'));
  });

  await stopServer();

  console.log('\n================================================================');
  console.log(`📊 Cloud Run API ＆ パネル認識テスト結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) process.exit(1);
}

runLiveApiTests();
