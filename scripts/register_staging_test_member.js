/**
 * scripts/register_staging_test_member.js
 * 
 * goengirl-staging 検証用会員データ 1件のみの新規作成（上書き防止ガード付き）
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

// --- 1. 直前確認: 設定値の厳密チェック ---
const EXPECTED_PROJECT = 'goengirl-staging';
const EXPECTED_ACCOUNT = 'goengirl.ipc@gmail.com';
const EXPECTED_UID = 'WrwOkA6cMMeIBEcNRdH2d87QjXx2';

console.log('================================================================');
console.log('🛡️ goengirl-staging 検証用会員データ 1件登録（安全ガード実行）');
console.log('================================================================');

const configPath = path.join(process.env.USERPROFILE, '.config', 'configstore', 'firebase-tools.json');
if (!fs.existsSync(configPath)) {
  console.error('❌ 設定ファイルが見つかりません:', configPath);
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const account = config.additionalAccounts?.find(a => a.user?.email === EXPECTED_ACCOUNT) ||
                (config.user?.email === EXPECTED_ACCOUNT ? config : null);

if (!account) {
  console.error(`❌ 指定アカウント ${EXPECTED_ACCOUNT} が見つかりません`);
  process.exit(1);
}

const token = account.tokens?.access_token;
if (!token) {
  console.error('❌ 有効なOAuthアクセストークンが存在しません');
  process.exit(1);
}

console.log(`[確認1] 対象プロジェクト: ${EXPECTED_PROJECT}`);
console.log(`[確認2] 使用アカウント:   ${account.user?.email} (${account.user?.email === EXPECTED_ACCOUNT ? '一致' : '不一致'})`);
console.log(`[確認3] 登録対象UID:     ${EXPECTED_UID}`);

if (account.user?.email !== EXPECTED_ACCOUNT) {
  console.error('❌ アカウント不一致のため中止します');
  process.exit(1);
}

const nowIso = new Date().toISOString();
console.log(`[確認4] 登録日時 (自動設定): ${nowIso}`);

// ヘルパー: HTTPSリクエスト
function httpsRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function run() {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${EXPECTED_PROJECT}/databases/(default)/documents`;

  // --- 2. 事前存在確認（上書き防止ガード） ---
  console.log('\n--- ステップ1: 既存ドキュメントの事前確認 (GET) ---');
  const getUrl = new URL(`${baseUrl}/members/${EXPECTED_UID}`);
  const getRes = await httpsRequest({
    hostname: getUrl.hostname,
    path: getUrl.pathname + getUrl.search,
    method: 'GET',
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (getRes.status === 200) {
    console.error('⚠️ [中止] 対象ドキュメントが既に存在します。上書き防止のため登録を中断します。');
    console.log('既存ドキュメント:', JSON.stringify(getRes.body, null, 2));
    process.exit(0);
  } else if (getRes.status === 404) {
    console.log('✅ ドキュメント未存在を確認 (404 NOT_FOUND) -> 新規作成を継続します');
  } else if (getRes.status === 403) {
    console.error('❌ [権限エラー] 読み取り権限がありません (403 PERMISSION_DENIED)。処理を停止します。');
    process.exit(1);
  } else {
    console.error(`❌ 想定外のステータス: HTTP ${getRes.status}`);
    console.error(getRes.body);
    process.exit(1);
  }

  // --- 3. 新規作成専用API（POST）による投入 ---
  // POST に documentId を指定することで、既存文書がある場合は 409 ALREADY_EXISTS となり絶対に上書きされない
  console.log('\n--- ステップ2: 新規作成専用API (POST) による登録 ---');
  const postUrl = new URL(`${baseUrl}/members?documentId=${EXPECTED_UID}`);
  
  const payload = JSON.stringify({
    fields: {
      nickname: { stringValue: 'ご縁検証会員' },
      oshi_girl: { stringValue: '那須乃つつじ' },
      points: { integerValue: '0' },
      membership_plan: { stringValue: 'free' },
      created_at: { stringValue: nowIso }
    }
  });

  const postRes = await httpsRequest({
    hostname: postUrl.hostname,
    path: postUrl.pathname + postUrl.search,
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    }
  }, payload);

  if (postRes.status === 200 || postRes.status === 201) {
    console.log('✅ [登録成功] HTTP ' + postRes.status);
  } else if (postRes.status === 403) {
    console.error('❌ [書き込み権限なし] HTTP 403 PERMISSION_DENIED');
    console.error('詳細:', postRes.body);
    console.error('権限不足のためそのまま停止します（権限追加や秘密鍵作成は行いません）。');
    process.exit(1);
  } else if (postRes.status === 409) {
    console.error('⚠️ [重複検知] HTTP 409 ALREADY_EXISTS: 既に存在するため上書きを回避しました。');
    process.exit(1);
  } else {
    console.error(`❌ 登録エラー: HTTP ${postRes.status}`);
    console.error(postRes.body);
    process.exit(1);
  }

  // --- 4. 登録後の読み取り検証（ポイントが0であることの確認） ---
  console.log('\n--- ステップ3: 登録直後の実Firestore読み取り検証 (GET) ---');
  const verifyRes = await httpsRequest({
    hostname: getUrl.hostname,
    path: getUrl.pathname + getUrl.search,
    method: 'GET',
    headers: { 'Authorization': `Bearer ${token}` }
  });

  if (verifyRes.status === 200) {
    const fields = verifyRes.body.fields || {};
    const pts = fields.points?.integerValue;
    const nick = fields.nickname?.stringValue;
    const oshi = fields.oshi_girl?.stringValue;
    const plan = fields.membership_plan?.stringValue;
    const created = fields.created_at?.stringValue;

    console.log('📄 取得された実ドキュメント内容:');
    console.log(`  ・ドキュメント名: ${verifyRes.body.name}`);
    console.log(`  ・nickname:        ${nick}`);
    console.log(`  ・oshi_girl:       ${oshi}`);
    console.log(`  ・points:          ${pts} pt`);
    console.log(`  ・membership_plan: ${plan}`);
    console.log(`  ・created_at:      ${created}`);

    if (pts === '0') {
      console.log('\n🎉 [検証合格] 保存されたポイントが確実に 0 pt であることを確認しました！');
    } else {
      console.error(`\n❌ [ポイント不一致] 期待値: 0, 実際: ${pts}`);
    }
  } else {
    console.error(`❌ 読み取り検証失敗: HTTP ${verifyRes.status}`);
    console.error(verifyRes.body);
  }
}

run().catch(err => {
  console.error('予期せぬ例外:', err);
  process.exit(1);
});
