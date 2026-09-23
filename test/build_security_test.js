/**
 * ご縁ガール 公開分離・セキュリティ強化テスト (test/build_security_test.js)
 * 1. Netlify公開領域 (dist/) の完全分離・非公開データ混入防止テスト
 * 2. 店舗ID偽装リクエストのサーバー側 403 遮断テスト
 * 3. APIクライアント環境別接続先切替テスト
 * 4. 本番環境における平文初期パスワード禁止テスト
 * 5. GitHub直接プッシュ停止テスト
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execSync } = require('node:child_process');
const server = require('../server/server.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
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

async function runBuildSecurityTests() {
  console.log('================================================================');
  console.log('🛡️  ご縁ガール 公開領域分離・セキュリティ強化テスト');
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
    // 1. Netlify公開ビルド出力 (dist/) の検査
    // -------------------------------------------------------------------------
    console.log('--- 1. Netlify公開ビルド領域 (dist/) 分離テスト ---');
    // ビルド実行
    execSync('node scripts/build_frontend.js', { cwd: ROOT_DIR, stdio: 'pipe' });
    assert(fs.existsSync(DIST_DIR), 'dist ディレクトリが正常に生成されること');

    // サーバーコードや非公開ファイルが除外されていること
    assert(!fs.existsSync(path.join(DIST_DIR, 'server')), 'server/ ディレクトリが dist から除外されていること');
    assert(!fs.existsSync(path.join(DIST_DIR, 'sync-to-mobile.ps1')), 'sync-to-mobile.ps1 が dist から除外されていること');
    assert(!fs.existsSync(path.join(DIST_DIR, '.env.example')), '.env.example が dist から除外されていること');
    assert(!fs.existsSync(path.join(DIST_DIR, 'data', 'backup_original')), 'backup_original が dist から除外されていること');

    // 主要フロントエンド画面が保持されていること
    assert(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'index.html が dist に存在すること');
    assert(fs.existsSync(path.join(DIST_DIR, 'contract-terms.html')), 'contract-terms.html が dist に存在すること');
    assert(fs.existsSync(path.join(DIST_DIR, 'partner', 'index.html')), 'partner/index.html が dist に存在すること');
    assert(fs.existsSync(path.join(DIST_DIR, 'admin', 'index.html')), 'admin/index.html が dist に存在すること');
    assert(fs.existsSync(path.join(DIST_DIR, 'member', 'index.html')), 'member/index.html が dist に存在すること');

    // 公開用JSONに個人情報・機密情報が含まれていないこと
    const distMaster = fs.readFileSync(path.join(DIST_DIR, 'data', 'master.json'), 'utf8');
    const distCompanies = fs.readFileSync(path.join(DIST_DIR, 'data', 'companies.json'), 'utf8');

    assert(!distMaster.includes('0287671400') && !distMaster.includes('izumi@nasu-midcity.com'),
      'dist/data/master.json から代表者電話番号・メールアドレスが完全除外されていること');
    assert(!distCompanies.includes('0287671400') && !distCompanies.includes('totalAmountTax'),
      'dist/data/companies.json から代表者個人連絡先・契約金額が完全除外されていること');

    // -------------------------------------------------------------------------
    // 2. 店舗ID偽装アクセスのサーバー側遮断テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 2. 店舗ID偽装・テナント分離テスト ---');
    // 店舗A (C001) でログイン
    const c001Login = await api('POST', '/api/auth/login', { username: 'hotel_c001', password: 'c001_secret_2026' });
    const c001Token = c001Login.data.token;
    assert(c001Token != null, '店舗Aログイン成功');

    // 店舗Aのトークンで店舗B (C002) の動画選定を試行（偽装攻撃）
    const spoofSelectRes = await api('POST', '/api/video/select-spot', {
      store_id: 'C002', // 偽装された店舗ID
      spot_id: 'SPOT_01',
      month: '2026-09',
      slot_index: 2
    }, c001Token);
    assert(spoofSelectRes.status === 403, '他店舗IDを偽装した動画選定が 403 Forbidden で遮断されること');

    // 店舗Aのトークンで店舗B (C002) のSNS投稿報告を試行（偽装攻撃）
    const spoofReportRes = await api('POST', '/api/video/report-sns', {
      store_id: 'C002', // 偽装された店舗ID
      project_id: 'PRJ_TEST_999',
      sns_post_url: 'https://instagram.com/p/spoofed'
    }, c001Token);
    assert(spoofReportRes.status === 403, '他店舗IDを偽装したSNS投稿報告が 403 Forbidden で遮断されること');

    // -------------------------------------------------------------------------
    // 3. APIクライアント環境別接続先切替テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 3. APIクライアント環境別接続先切替テスト ---');
    const GoenApiClient = require('../js/api_client');

    // デフォルト（localhost:8090）
    delete process.env.API_BASE_URL;
    const clientDefault = new GoenApiClient();
    assert(clientDefault.baseUrl === 'http://localhost:8090', '環境変数未指定時はデフォルト http://localhost:8090');

    // 環境変数指定時（検証・別ポート）
    const clientCustom = new GoenApiClient('https://cloudrun-api.internal.goengirl.com');
    assert(clientCustom.baseUrl === 'https://cloudrun-api.internal.goengirl.com', 'カスタムBaseUrl（本番Cloud Run想定）が正しく適用されること');

    // -------------------------------------------------------------------------
    // 4. 本番環境における平文初期パスワード禁止テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 4. 本番環境における平文初期パスワード禁止テスト ---');
    let prodCheckPassed = false;
    try {
      // NODE_ENV=production かつ環境変数未指定で db.js を評価すると例外が出るか子プロセスでテスト
      execSync('node -e "process.env.NODE_ENV=\'production\'; delete process.env.ADMIN_INITIAL_PASSWORD; require(\'./server/db\');"', {
        cwd: ROOT_DIR,
        stdio: 'pipe'
      });
    } catch (err) {
      const stderr = err.stderr ? err.stderr.toString() : '';
      if (stderr.includes('CRITICAL SECURITY ERROR') || stderr.includes('初期パスワード環境変数の指定が必須')) {
        prodCheckPassed = true;
      }
    }
    assert(prodCheckPassed, 'NODE_ENV=production かつ環境変数未設定時は安全のため起動がブロックされること');

    // -------------------------------------------------------------------------
    // 5. 危険なGitHub直接更新機能の停止テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 5. 危険なGitHub直接更新機能の停止テスト ---');
    // admin.js 内で GitHub PUT が直接実行されていないこと
    const adminJs = fs.readFileSync(path.join(ROOT_DIR, 'admin', 'admin.js'), 'utf8');
    assert(!adminJs.includes('fetch(apiUrl, {\n      method: "PUT"'), 'admin.js 内の GitHub PUT fetch が除去されていること');
    assert(adminJs.includes('GitHub API直接プッシュは停止されています'), 'admin.js に直接プッシュ停止ポリシーが明記されていること');

    // sync-to-mobile.ps1 が自動プッシュを行わず即時終了すること
    const ps1Content = fs.readFileSync(path.join(ROOT_DIR, 'sync-to-mobile.ps1'), 'utf8');
    assert(!ps1Content.includes('git push origin main'), 'sync-to-mobile.ps1 から git push origin main が完全除去されていること');
    assert(ps1Content.includes('exit 0'), 'sync-to-mobile.ps1 が即座に安全終了すること');

  } catch (err) {
    console.error('テスト実行時例外:', err);
    failed++;
  }

  console.log('\n================================================================');
  console.log(`📊 公開分離・セキュリティテスト結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exitCode = 1;
  }
}

runBuildSecurityTests()
  .catch(err => { console.error('テスト実行時例外:', err); process.exitCode = 1; })
  .finally(() => server.close());
