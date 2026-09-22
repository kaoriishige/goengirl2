/**
 * test/system_integration_lifecycle_test.js
 * 
 * 会員登録 → ログイン → ご縁帳 → チェックイン → ポイント・スタンプ保存 → 次の施設案内
 * 1つのシステムとしての完全連動テスト（Firebase Auth & Firestore Emulator 連携）
 */

const http = require('http');

const AUTH_HOST = '127.0.0.1';
const AUTH_PORT = 9099;
const FIRESTORE_HOST = '127.0.0.1';
const FIRESTORE_PORT = 8080;
const API_HOST = '127.0.0.1';
const API_PORT = 8091;
const PROJECT_ID = 'goengirl-staging';

function sendHttpRequest({ host, port, path, method = 'GET', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers
    };
    if (payload) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      hostname: host,
      port,
      path,
      method,
      headers: reqHeaders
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
    if (payload) req.write(payload);
    req.end();
  });
}

async function runSystemIntegrationTest() {
  console.log('================================================================');
  console.log('🧪 ご縁ガール 会員サービス一連システム連動 総合ライフサイクル検証');
  console.log('================================================================\n');

  let passedTests = 0;
  const totalTests = 7;

  // ----------------------------------------------------------------
  // テスト1: Firebase Auth (Emulator) での新規会員登録 & UID発行
  // ----------------------------------------------------------------
  console.log('▶ [Test 1] 会員登録: Firebase Auth (Emulator: 9099) でのUID生成');
  const testEmail = `pilgrim_lifecycle_${Date.now()}@example.com`;
  const testPassword = 'GoenPassword2026!';
  const authRes = await sendHttpRequest({
    host: AUTH_HOST,
    port: AUTH_PORT,
    path: '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key',
    method: 'POST',
    body: {
      email: testEmail,
      password: testPassword,
      returnSecureToken: true
    }
  });

  if (authRes.status === 200 && authRes.data && authRes.data.localId) {
    const uid = authRes.data.localId;
    console.log(`  ✅ Auth Emulator アカウント作成成功 (UID: ${uid})`);
    passedTests++;
  } else {
    console.error('  ❌ Auth Emulator アカウント作成失敗:', authRes);
    process.exit(1);
  }

  const testUid = authRes.data.localId;
  const idToken = authRes.data.idToken;

  // ----------------------------------------------------------------
  // テスト2: 会員初期データ（0ポイント・空スタンプ）のFirestore永続化
  // ----------------------------------------------------------------
  console.log('\n▶ [Test 2] 会員データ初期化: Firestore (Emulator: 8080) に0ポイントで保存');
  const initMemberRes = await sendHttpRequest({
    host: API_HOST,
    port: API_PORT,
    path: '/api/auth/register',
    method: 'POST',
    body: {
      uid: testUid,
      email: testEmail,
      name: 'テストご縁巡礼者',
      oshi_girl: 'CHAR_TSUTSUJI'
    }
  });

  // Firestoreから直接確認
  const fsMemberRes = await sendHttpRequest({
    host: FIRESTORE_HOST,
    port: FIRESTORE_PORT,
    path: `/v1/projects/${PROJECT_ID}/databases/(default)/documents/members/${testUid}`,
    method: 'GET',
    headers: { 'Authorization': 'Bearer owner' }
  });

  const fsPoints = parseInt(fsMemberRes.data?.fields?.points?.integerValue || '-1', 10);
  if (initMemberRes.status === 200 && fsMemberRes.status === 200 && fsPoints === 0) {
    console.log(`  ✅ Firestore に会員ドキュメント作成確認 (保有ポイント: ${fsPoints}pt - 仮データ排除確認)`);
    passedTests++;
  } else {
    console.error('  ❌ 会員初期データ作成失敗:', { initMemberRes, fsMemberRes, fsPoints });
    process.exit(1);
  }

  // ----------------------------------------------------------------
  // テスト3: 1施設目チェックイン（那須ミッドシティホテル）→ 初訪問100pt獲得
  // ----------------------------------------------------------------
  console.log('\n▶ [Test 3] 1施設目チェックイン: 那須ミッドシティホテル (初訪問100ptサーバー確定)');
  const dummyImage = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAB'.padEnd(800, 'A');

  const checkin1Res = await sendHttpRequest({
    host: API_HOST,
    port: API_PORT,
    path: '/api/checkin/panel',
    method: 'POST',
    headers: { 'Authorization': `Bearer ${idToken}` },
    body: {
      store_id: 'ST_DEMO_001',
      user_lat: 36.933365,
      user_lng: 140.017654,
      gps_accuracy: 15,
      image_payload: {
        imageBase64: dummyImage,
        recognizedSignature: 'CHAR_MILK'
      }
    }
  });

  if (checkin1Res.status === 200 && checkin1Res.data.points_awarded === 100 && checkin1Res.data.current_points === 100) {
    console.log(`  ✅ 初訪問100pt確定 (獲得: +${checkin1Res.data.points_awarded}pt, 現在残高: ${checkin1Res.data.current_points}pt)`);
    passedTests++;
  } else {
    console.error('  ❌ 1施設目チェックイン失敗:', checkin1Res);
    process.exit(1);
  }

  // ----------------------------------------------------------------
  // テスト4: 同日二重チェックインのサーバー側遮断 (409 Conflict)
  // ----------------------------------------------------------------
  console.log('\n▶ [Test 4] 二重チェックイン遮断: 同日同一店舗の再申請を409 Conflictで防御');
  const duplicateCheckinRes = await sendHttpRequest({
    host: API_HOST,
    port: API_PORT,
    path: '/api/checkin/panel',
    method: 'POST',
    headers: { 'Authorization': `Bearer ${idToken}` },
    body: {
      store_id: 'ST_DEMO_001',
      user_lat: 36.933365,
      user_lng: 140.017654,
      gps_accuracy: 15,
      image_payload: {
        imageBase64: dummyImage,
        recognizedSignature: 'CHAR_MILK'
      }
    }
  });

  if (duplicateCheckinRes.status === 409) {
    console.log(`  ✅ 二重チェックイン正常遮断 (HTTP 409: ${duplicateCheckinRes.data.error})`);
    passedTests++;
  } else {
    console.error('  ❌ 二重チェックイン遮断失敗:', duplicateCheckinRes);
    process.exit(1);
  }

  // ----------------------------------------------------------------
  // テスト5: 2施設目案内とチェックイン（高野山真言宗 高福寺）→ 初訪問100pt獲得
  // ----------------------------------------------------------------
  console.log('\n▶ [Test 5] 2施設目チェックイン: 高野山真言宗 高福寺 (初訪問100pt獲得 → 累計200pt)');
  const checkin2Res = await sendHttpRequest({
    host: API_HOST,
    port: API_PORT,
    path: '/api/checkin/panel',
    method: 'POST',
    headers: { 'Authorization': `Bearer ${idToken}` },
    body: {
      store_id: 'ST_DEMO_002',
      user_lat: 36.989213,
      user_lng: 140.067075,
      gps_accuracy: 15,
      image_payload: {
        imageBase64: dummyImage,
        recognizedSignature: 'CHAR_TSUTSUJI'
      }
    }
  });

  if (checkin2Res.status === 200 && checkin2Res.data.points_awarded === 100 && checkin2Res.data.current_points === 200) {
    console.log(`  ✅ 2施設目初訪問100pt確定 (累計保有ポイント: ${checkin2Res.data.current_points}pt)`);
    passedTests++;
  } else {
    console.error('  ❌ 2施設目チェックイン失敗:', checkin2Res);
    process.exit(1);
  }

  // ----------------------------------------------------------------
  // テスト6: Firestore Emulator 永続化 & 画面更新復元検証
  // ----------------------------------------------------------------
  console.log('\n▶ [Test 6] 復元性検証: Firestore Emulator から会員情報・累計200pt・スタンプ履歴を復元');
  const reloadMemberRes = await sendHttpRequest({
    host: FIRESTORE_HOST,
    port: FIRESTORE_PORT,
    path: `/v1/projects/${PROJECT_ID}/databases/(default)/documents/members/${testUid}`,
    method: 'GET',
    headers: { 'Authorization': 'Bearer owner' }
  });

  const fields = reloadMemberRes.data?.fields || {};
  const reloadedPoints = parseInt(fields.points?.integerValue || '-1', 10);
  const reloadedCheckins = fields.checkins?.arrayValue?.values || [];

  if (reloadMemberRes.status === 200 && reloadedPoints === 200 && reloadedCheckins.length === 2) {
    console.log(`  ✅ Firestore復元成功: 保有ポイント=${reloadedPoints}pt, 訪問スタンプ記録=${reloadedCheckins.length}件`);
    passedTests++;
  } else {
    console.error('  ❌ 復元検証失敗:', { reloadedPoints, reloadedCheckins });
    process.exit(1);
  }

  // ----------------------------------------------------------------
  // テスト7: 再訪チェックイン（0pt・訪問記録のみ・ポイント再付与なし）
  // ----------------------------------------------------------------
  console.log('\n▶ [Test 7] 再訪検証: 過去訪問済み施設への再訪時 (0pt・訪問記録のみ・再付与完全遮断)');
  // 過去に ST_DEMO_001 を訪問済みの新規ユーザー REVISIT_USER をFirestoreに登録し、再訪チェックインを検証
  const revisitUid = `REVISIT_USER_${Date.now()}`;
  await sendHttpRequest({
    host: FIRESTORE_HOST,
    port: FIRESTORE_PORT,
    path: `/v1/projects/${PROJECT_ID}/databases/(default)/documents/members/${revisitUid}`,
    method: 'PATCH',
    headers: { 'Authorization': 'Bearer owner' },
    body: {
      fields: {
        uid: { stringValue: revisitUid },
        nickname: { stringValue: '再訪検証者' },
        points: { integerValue: '100' },
        checkins: {
          arrayValue: {
            values: [{
              mapValue: {
                fields: {
                  store_id: { stringValue: 'ST_DEMO_001' },
                  spotId: { stringValue: 'ST_DEMO_001' },
                  date: { stringValue: '2026-08-01' }, // 過去日付
                  is_first_visit: { booleanValue: true },
                  points_awarded: { integerValue: '100' }
                }
              }
            }]
          }
        }
      }
    }
  });

  const revisitRes = await sendHttpRequest({
    host: API_HOST,
    port: API_PORT,
    path: '/api/checkin/panel',
    method: 'POST',
    headers: { 'Authorization': `Bearer ${revisitUid}` },
    body: {
      store_id: 'ST_DEMO_001',
      user_lat: 36.933365,
      user_lng: 140.017654,
      gps_accuracy: 15,
      image_payload: {
        imageBase64: dummyImage,
        recognizedSignature: 'CHAR_MILK'
      }
    }
  });

  if (revisitRes.status === 200 && revisitRes.data.points_awarded === 0 && revisitRes.data.is_first_visit === false && revisitRes.data.current_points === 100) {
    console.log(`  ✅ 再訪時ポイント0pt確認 (付与: ${revisitRes.data.points_awarded}pt, 残高維持: ${revisitRes.data.current_points}pt, メッセージ: "${revisitRes.data.message}")`);
    passedTests++;
  } else {
    console.error('  ❌ 再訪検証失敗:', revisitRes);
    process.exit(1);
  }

  console.log('\n================================================================');
  console.log(`🎉 総合ライフサイクル検証完了: ${passedTests} / ${totalTests} 全テストPASS`);
  console.log('================================================================');
}

runSystemIntegrationTest().catch(err => {
  console.error('Fatal Test Error:', err);
  process.exit(1);
});
