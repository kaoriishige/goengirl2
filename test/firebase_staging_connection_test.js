/**
 * test/firebase_staging_connection_test.js
 * 
 * ご縁ガール Firebase 検証環境 (goengirl-staging) 接続設定・画面結合テスト
 * 
 * 検証対象:
 * 1. Firebase接続設定情報 (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) の厳密な検証
 * 2. 旧プロジェクト (goengirl-9d272) の完全不使用・混入防止
 * 3. 各画面 (admin/, partner/, member/, portal/, join/) でのSDK・設定ファイル読み込み
 * 4. GoenCloudClient と Firebase Auth IDトークンの透過連携
 * 5. ビルド成果物 (dist/) での接続設定とセキュリティ整合性
 */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const ROOT_DIR = path.resolve(__dirname, '..');

console.log('================================================================');
console.log('🔥 Firebase検証環境 (goengirl-staging) 接続設定・画面結合テスト');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

async function runTest(testName, fn) {
  try {
    await fn();
    console.log(`✅ [PASS] ${testName}`);
    passCount++;
  } catch (err) {
    console.error(`❌ [FAIL] ${testName}`);
    console.error(`   Error: ${err.message}`);
    failCount++;
  }
}

async function runAllTests() {

  // --- 1. Firebase 設定ファイルと接続情報の検証 ---
  await runTest('Firebase接続情報が本番(goengirl-95ce6)またはステージングの登録情報と厳密に一致すること', () => {
    const configPath = path.join(ROOT_DIR, 'js', 'firebase_config.js');
    assert(fs.existsSync(configPath), 'js/firebase_config.js が存在すること');

    const content = fs.readFileSync(configPath, 'utf8');

    // 本番環境 (goengirl-95ce6) または ステージング (goengirl-staging) のいずれかに合致すること
    const isProd = content.includes('goengirl-95ce6');
    const isStaging = content.includes('goengirl-staging');

    assert(isProd || isStaging, '正当なプロジェクトID (goengirl-95ce6 または goengirl-staging) が設定されていること');

    if (isProd) {
      assert(content.includes('AIzaSyDEgtFVzUglY_pf6iLVAUH7Qj6Y7dgAigE'), '本番 apiKey が設定されていること');
      assert(content.includes('goengirl-95ce6.firebaseapp.com'), '本番 authDomain が設定されていること');
      assert(content.includes('Blaze（従量制）') || content.includes('Blaze'), 'Blazeプランが明記されていること');
    } else {
      assert(content.includes('AIzaSyAuxzGp_zZmvG2X0TH4n52XA8l8wI-ZJ7I'), 'ステージング apiKey が設定されていること');
      assert(content.includes('goengirl-staging.firebaseapp.com'), 'ステージング authDomain が設定されていること');
    }
  });

  // --- 2. 旧プロジェクト混入防止の検証 ---
  await runTest('旧プロジェクト (goengirl-9d272) の参照が設定および主要ファイルに存在しないこと', () => {
    const checkFiles = [
      'js/firebase_config.js',
      '.firebaserc',
      'js/goen_cloud_client.js',
      'admin/index.html',
      'partner/index.html',
      'member/index.html'
    ];

    for (const relPath of checkFiles) {
      const fullPath = path.join(ROOT_DIR, relPath);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        assert(!content.includes('goengirl-9d272'),
          `ファイル ${relPath} に旧プロジェクトID goengirl-9d272 が混入していないこと`);
      }
    }

    // .firebaserc の default プロジェクト確認
    const firebasercPath = path.join(ROOT_DIR, '.firebaserc');
    assert(fs.existsSync(firebasercPath), '.firebaserc が存在すること');
    const firebaserc = JSON.parse(fs.readFileSync(firebasercPath, 'utf8'));
    assert.strictEqual(firebaserc.projects.default, 'goengirl-staging',
      '.firebaserc の default プロジェクトが goengirl-staging であること');
  });

  // --- 3. 各画面での Firebase SDK および設定ファイルの読み込み検証 ---
  await runTest('主要画面 (admin, partner, member, portal, join) に Firebase SDK と設定ファイルが含まれること', () => {
    const targetPages = [
      { name: '運営管理画面', path: 'admin/index.html' },
      { name: '企業店舗画面', path: 'partner/index.html' },
      { name: '会員画面', path: 'member/index.html' },
      { name: '情報ポータル', path: 'portal/index.html' },
      { name: '新規会員登録', path: 'join/index.html' }
    ];

    for (const page of targetPages) {
      const filePath = path.join(ROOT_DIR, page.path);
      assert(fs.existsSync(filePath), `${page.name} (${page.path}) が存在すること`);

      const html = fs.readFileSync(filePath, 'utf8');
      assert(html.includes('firebase-app-compat.js'), `${page.name} に firebase-app-compat.js が含まれること`);
      assert(html.includes('firebase-auth-compat.js'), `${page.name} に firebase-auth-compat.js が含まれること`);
      assert(html.includes('firebase-firestore-compat.js'), `${page.name} に firebase-firestore-compat.js が含まれること`);
      assert(html.includes('firebase-storage-compat.js'), `${page.name} に firebase-storage-compat.js が含まれること`);
      assert(html.includes('firebase_config.js'), `${page.name} に firebase_config.js が含まれること`);
    }
  });

  // --- 4. GoenCloudClient と Firebase の統合モジュール検証 ---
  await runTest('GoenCloudClient が Firebase Auth IDトークンと透過的に連携すること', async () => {
  // ブラウザ環境モック
  const mockWindow = {
    location: { hostname: 'localhost' },
    localStorage: {
      getItem: (k) => null,
      setItem: () => {},
      removeItem: () => {}
    },
    GoenFirebase: {
      auth: {
        currentUser: {
          uid: 'staging_user_123',
          email: 'test@goengirl.jp'
        }
      },
      getIdToken: async () => 'STAGING_FIREBASE_ID_TOKEN_ABC123',
      getStatus: () => ({
        projectId: 'goengirl-staging',
        plan: 'Spark (無料)',
        isConfigured: true,
        isInitialized: true
      })
    }
  };

  // Node環境下でのクライアントクラス読み込みテスト
  const clientCode = fs.readFileSync(path.join(ROOT_DIR, 'js', 'goen_cloud_client.js'), 'utf8');
  
  // 安全なスコープ実行
  const fn = new Function('window', clientCode);
  fn(mockWindow);

  assert(mockWindow.GoenCloudClient, 'GoenCloudClient クラスが定義されていること');
  const client = new mockWindow.GoenCloudClient('http://127.0.0.1:8099');

  // getAuthToken が Firebase ID トークンを解決できること
  const token = await client.getAuthToken();
  assert.strictEqual(token, 'STAGING_FIREBASE_ID_TOKEN_ABC123',
    'GoenFirebase.getIdToken() からトークンが取得されること');

  // getFirebaseStatus が 正当なプロジェクト情報を返すこと
  const status = client.getFirebaseStatus();
  assert(status.projectId === 'goengirl-95ce6' || status.projectId === 'goengirl-staging', 'projectId が goengirl-95ce6 または goengirl-staging であること');
});

  // --- 5. ビルド出力成果物 (dist/) の検証 ---
  await runTest('dist/ 配下に firebase_config.js が安全に配置され、各HTML画面に反映されていること', () => {
    const distConfig = path.join(ROOT_DIR, 'dist', 'js', 'firebase_config.js');
    assert(fs.existsSync(distConfig), 'dist/js/firebase_config.js が生成されていること');

    const configContent = fs.readFileSync(distConfig, 'utf8');
    assert(configContent.includes('goengirl-95ce6') || configContent.includes('goengirl-staging'), 'dist 内設定にプロジェクトIDが含まれること');
    assert(!configContent.includes('goengirl-9d272'), 'dist 内設定に旧プロジェクトIDが含まれないこと');

    const distAdminHtml = path.join(ROOT_DIR, 'dist', 'admin', 'index.html');
    assert(fs.existsSync(distAdminHtml), 'dist/admin/index.html が生成されていること');
    const adminHtml = fs.readFileSync(distAdminHtml, 'utf8');
    assert(adminHtml.includes('firebase_config.js'), 'dist/admin/index.html に設定スクリプトが含まれること');
    assert(adminHtml.includes('goengirl-95ce6') || adminHtml.includes('goengirl-staging'), 'dist/admin/index.html に環境ステータス表記が含まれること');
  });

  console.log('\n================================================================');
  console.log(`📊 Firebase検証環境接続テスト結果: 成功 ${passCount} 件 / 失敗 ${failCount} 件`);
  console.log('================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
