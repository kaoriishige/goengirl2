const http = require('http');

console.log('================================================================');
console.log('🛡️ 既存会員データ上書き防止・移行保護検証');
console.log('================================================================');

// 既存会員ドキュメントをFirestore Emulatorにセット
function setupExistingFirestoreMember(uid, data) {
  const payload = JSON.stringify({
    fields: {
      uid: { stringValue: uid },
      email: { stringValue: data.email },
      nickname: { stringValue: data.nickname },
      oshi_girl: { stringValue: data.oshi_girl },
      membership_plan: { stringValue: 'free' },
      points: { integerValue: data.points },
      checkins: {
        arrayValue: {
          values: data.checkins.map(c => ({
            mapValue: {
              fields: {
                store_id: { stringValue: c.store_id },
                store_name: { stringValue: c.store_name }
              }
            }
          }))
        }
      },
      created_at: { stringValue: data.created_at }
    }
  });

  return new Promise((resolve) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 8080,
      path: `/v1/projects/goengirl-staging/databases/(default)/documents/members/${uid}`,
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer owner',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.write(payload);
    req.end();
  });
}

function getFirestoreMember(uid) {
  return new Promise((resolve) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 8080,
      path: `/v1/projects/goengirl-staging/databases/(default)/documents/members/${uid}`,
      method: 'GET',
      headers: { 'Authorization': 'Bearer owner' }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

function callApiRegister(uid, email, name) {
  const payload = JSON.stringify({ uid, email, name, oshi_girl: 'CHAR_MILK' });
  return new Promise((resolve) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 8091,
      path: '/api/auth/register',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', (e) => resolve({ status: 500, error: e.message }));
    req.write(payload);
    req.end();
  });
}

async function run() {
  const testUid = 'STAGING_EXISTING_USER_001';
  const initialData = {
    email: 'existing@staging.test',
    nickname: 'ご縁既存検証会員',
    oshi_girl: 'CHAR_TSUTSUJI',
    points: 350,
    checkins: [{ store_id: 'FAC_C001', store_name: '那須ミッドシティホテル' }],
    created_at: '2026-08-01T00:00:00Z'
  };

  const setupOk = await setupExistingFirestoreMember(testUid, initialData);
  console.log('既存会員データ投入:', setupOk ? '成功' : '失敗');

  // 新規会員登録エンドポイント経由で同じUIDでリクエスト
  console.log('▶ 既存会員の移行・再登録APIリクエスト実行...');
  const regRes = await callApiRegister(testUid, 'existing@staging.test', 'ご縁既存検証会員');
  console.log('APIレスポンス status:', regRes.status, '保有ポイント:', regRes.data?.user?.points);

  // Firestore の状態を再取得
  const afterFs = await getFirestoreMember(testUid);
  const afterPoints = parseInt(afterFs?.fields?.points?.integerValue || '-1', 10);
  const afterCheckins = afterFs?.fields?.checkins?.arrayValue?.values || [];

  console.log(`Firestore 保持ポイント: ${afterPoints}pt (初期値: 350pt)`);
  console.log(`Firestore 保持チェックイン件数: ${afterCheckins.length}件 (初期値: 1件)`);

  if (afterPoints === 350 && afterCheckins.length === 1) {
    console.log('✅ [PASS] 既存会員データは初期化・上書きされず、完全保護・移行可能であることを実証しました！');
    process.exit(0);
  } else {
    console.error('❌ [FAIL] 既存会員データが上書きされました！');
    process.exit(1);
  }
}

run();
