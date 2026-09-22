/**
 * scripts/prepare_deploy_package.js
 * 
 * Cloud Run デプロイ専用パッケージの安全生成・検査スクリプト
 * 
 * プロジェクトルート全体を送信せず、デプロイ専用ディレクトリ (deploy/cloud_run/) に
 * 必要なサーバーコードのみを抽出し、機密ファイル・個人情報・SQLite・バックアップの混入を完全遮断する。
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DEPLOY_DIR = path.join(ROOT_DIR, 'deploy', 'cloud_run');

console.log('================================================================');
console.log('📦 Cloud Run デプロイ専用パッケージの安全生成開始');
console.log('================================================================\n');

// 1. デプロイディレクトリ初期化
if (fs.existsSync(DEPLOY_DIR)) {
  fs.rmSync(DEPLOY_DIR, { recursive: true, force: true });
}
fs.mkdirSync(DEPLOY_DIR, { recursive: true });
fs.mkdirSync(path.join(DEPLOY_DIR, 'server'), { recursive: true });

// 2. 必要なサーバーコードのみをコピー
const SERVER_FILES = [
  'server/cloud_run_api.js',
  'server/panel_checkin_engine.js'
];

for (const file of SERVER_FILES) {
  const src = path.join(ROOT_DIR, file);
  const dest = path.join(DEPLOY_DIR, file);
  fs.copyFileSync(src, dest);
  console.log(`  ・コピー: ${file}`);
}

// 3. 本番用 package.json の生成（最小依存関係のみ）
const prodPackage = {
  name: "goengirl-cloudrun-api",
  version: "1.0.0",
  description: "ご縁ガール Cloud Run コアバックエンドAPI",
  private: true,
  main: "server/cloud_run_api.js",
  scripts: {
    start: "node server/cloud_run_api.js"
  },
  engines: {
    node: ">=22.0.0"
  },
  dependencies: {}
};
fs.writeFileSync(path.join(DEPLOY_DIR, 'package.json'), JSON.stringify(prodPackage, null, 2), 'utf8');
console.log('  ・生成: deploy/cloud_run/package.json');

// 4. 本番用 Dockerfile の生成（マルチステージ/軽量 Alpine）
const dockerfileContent = `FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV API_PORT=8080

# アプリケーションコード配置
COPY package.json ./
COPY server/ ./server/

# セキュリティ: 非rootユーザーでの実行
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001 -G nodejs
USER nextjs

EXPOSE 8080
CMD ["node", "server/cloud_run_api.js"]
`;
fs.writeFileSync(path.join(DEPLOY_DIR, 'Dockerfile'), dockerfileContent, 'utf8');
console.log('  ・生成: deploy/cloud_run/Dockerfile');

// 5. .dockerignore および .gcloudignore の配置
const ignoreContent = `.git
.gitignore
*.env*
*.sqlite
*.db
private_storage/
data/
assets/
docs/
test/
scripts/
dist/
*.md
*.log
`;
fs.writeFileSync(path.join(DEPLOY_DIR, '.dockerignore'), ignoreContent, 'utf8');
fs.writeFileSync(path.join(DEPLOY_DIR, '.gcloudignore'), ignoreContent, 'utf8');
console.log('  ・生成: deploy/cloud_run/.gcloudignore / .dockerignore');

// 6. プロジェクトルート側にも .gcloudignore を配備
fs.writeFileSync(path.join(ROOT_DIR, '.gcloudignore'), `#!include:.gitignore
.git/
.gemini/
private_storage/
data/
assets/
dist/
node_modules/
*.sqlite
*.db
*.env*
*.backup*
test/
docs/
scratch/
`, 'utf8');
console.log('  ・生成: プロジェクトルート .gcloudignore');

// 7. デプロイパッケージの厳格なセキュリティバリデーション
console.log('\n🔍 デプロイパッケージの機密検査中...');
const forbiddenPatterns = ['.env', '.sqlite', '.db', 'backup', 'companies.json', 'master.json'];
const deployedFiles = fs.readdirSync(DEPLOY_DIR, { recursive: true });

for (const f of deployedFiles) {
  const lower = f.toLowerCase();
  for (const pat of forbiddenPatterns) {
    if (lower.includes(pat)) {
      throw new Error(`❌ セキュリティ違反: 禁止ファイルがデプロイパッケージ内に検出されました: ${f}`);
    }
  }
}

// ファイル内容スキャン（代表者電話番号、秘密鍵などのキーワード検査）
const forbiddenKeywords = ['0287671400', 'izumi@nasu-midcity.com', 'ghp_', 'AIzaSy'];
for (const f of deployedFiles) {
  const fullPath = path.join(DEPLOY_DIR, f);
  if (fs.statSync(fullPath).isFile()) {
    const content = fs.readFileSync(fullPath, 'utf8');
    for (const kw of forbiddenKeywords) {
      if (content.includes(kw)) {
        throw new Error(`❌ セキュリティ違反: 禁止キーワード (${kw}) が ${f} 内に検出されました！`);
      }
    }
  }
}

console.log('✅ セキュリティ検証完了: 個人情報、SQLite、バックアップ、秘密情報は完全除外されています。');
console.log('🎉 安全なデプロイパッケージ (deploy/cloud_run/) の生成が完了しました。\n');
