const fs = require('fs');
const path = require('path');
const http = require('http');

console.log('================================================================');
console.log('🛡️ goengirl-staging 検証専用最小ルール構文・構造検証');
console.log('================================================================');

const rulesPath = path.resolve(__dirname, '../firestore.staging.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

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

// 1. 基本構文チェック
assert(rulesContent.includes("rules_version = '2';"), 'ルールバージョン2が宣言されている');
assert(rulesContent.includes("match /databases/{database}/documents"), 'データベースルートマッチが存在する');

// 2. 本人保護チェック
assert(rulesContent.includes("request.auth.uid == uid"), '本人UID照合関数・条件が存在する');
assert(rulesContent.includes("allow delete: if false;"), '会員プロファイルの削除禁止が定義されている');

// 3. ポイント・スタンプ・チェックイン改ざん遮断
assert(rulesContent.includes("!request.resource.data.keys().hasAny(['points', 'checkins', 'stamps', 'history', 'role'"), '新規登録時のポイント・ロール・履歴直接作成が遮断されている');
assert(rulesContent.includes("!request.resource.data.diff(resource.data).affectedKeys().hasAny(['points', 'checkins', 'stamps', 'history', 'role'"), '更新時のポイント・ロール・履歴改ざんが遮断されている');

// 4. 台帳・ログのクライアント書き込み遮断
assert(rulesContent.includes("match /daily_checkins/{checkinId} {\n      allow read: if isAuthenticated() && resource.data.user_id == request.auth.uid;\n      allow write: if false;"), 'daily_checkins のクライアント直接書き込みが完全禁止されている');
assert(rulesContent.includes("match /audit_logs/{logId} {\n      allow read, write: if false;"), 'audit_logs のクライアント操作が完全禁止されている');
assert(rulesContent.includes("match /{document=**} {\n      allow read, write: if false;"), '未定義コレクションへのデフォルトアクセスが完全拒絶されている');

console.log('================================================================');
console.log(`検証結果: 成功 ${passCount} 件 / 失敗 ${failCount} 件`);
console.log('================================================================');

if (failCount > 0) {
  process.exit(1);
}
