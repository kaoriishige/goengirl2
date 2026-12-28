/**
 * ご縁ガール フロントエンド安全ビルドスクリプト (scripts/build_frontend.js)
 * Netlify公開領域 (dist/) を安全に生成し、サーバー処理や非公開データの混入を完全遮断する
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const { execSync } = require('node:child_process');

console.log('================================================================');
console.log('🛡️  ビルド前 システム整合性・回帰（リグレッション）自動検証中...');
console.log('================================================================');
try {
  execSync(`node "${path.join(ROOT_DIR, 'test', 'frontend_integrity_check.js')}"`, { stdio: 'inherit' });
} catch (err) {
  console.error('\n❌ 【ビルド中断】整合性検査でエラーが検知されました。修正が完了するまでビルド・公開はブロックされます。');
  process.exit(1);
}

console.log('================================================================');
console.log('🏗️  ご縁ガール 静的フロントエンド公開ビルド開始');
console.log('================================================================\n');

// 1. dist ディレクトリの初期化
if (fs.existsSync(DIST_DIR)) {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
}
fs.mkdirSync(DIST_DIR, { recursive: true });

// 2. ルート公開ファイルのコピー対象
const ROOT_FILES = [
  'index.html',
  'style.css',
  'script.js',
  '404.html',
  'thanks.html',
  'tokusho.html',
  'privacy.html',
  'contract-terms.html',
  'proposal-sheet.html',
  'sync.html',
  'background-demo.html',
  'firebase-messaging-sw.js'
];

for (const file of ROOT_FILES) {
  const src = path.join(ROOT_DIR, file);
  const dest = path.join(DIST_DIR, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
  } else {
    console.warn(`⚠️ 警告: ルートファイルが見つかりません: ${file}`);
  }
}

// 2.1 docs/proposal-sheet.html の安全な公開配置 (dist/docs/proposal-sheet.html)
const docsProposalSrc = path.join(ROOT_DIR, 'docs', 'proposal-sheet.html');
const distDocsDir = path.join(DIST_DIR, 'docs');
if (fs.existsSync(docsProposalSrc)) {
  fs.mkdirSync(distDocsDir, { recursive: true });
  fs.copyFileSync(docsProposalSrc, path.join(distDocsDir, 'proposal-sheet.html'));
}

// 3. 静的ディレクトリの再帰コピー関数（バックアップや作業ファイルを除外）
const EXCLUDE_EXTENSIONS = ['.backup.html', '.backup.js', '.backup.css', '.ps1', '.sqlite', '.db'];
const EXCLUDE_DIRS = ['server', 'test', 'scripts', '.git', '.gemini', 'node_modules'];
// Netlify CDN は 10MB を超える動画を安定して配信できず、公開全体が失敗する場合がある。
// 元動画は assets/ に保管し、公開には *-web.mp4 の軽量版だけを使用する。
const SOURCE_VIDEO_FILES = new Set([
  'karino-milk-sample.mp4',
  'otawara-chika-sample.mp4',
  'karino-milk-reference.mp4',
  'nasuno-tsutsuji-sample.mp4',
  'goengirl-pr.mp4',
  'karino-milk-orig.mp4'
]);
// Netlify CDN で安定して配信するため、公開動画サイズの上限を設定（那須ミッドシティホテル１.mp4等20MB級の新規実績動画にも対応）
const MAX_PUBLIC_VIDEO_BYTES = 25 * 1024 * 1024;

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.includes(entry.name)) continue;
      copyDirRecursive(srcPath, destPath);
    } else {
      // 除外拡張子判定
      const shouldExclude = EXCLUDE_EXTENSIONS.some(ext => entry.name.endsWith(ext)) ||
                            SOURCE_VIDEO_FILES.has(entry.name) ||
                            entry.name.includes('.backup') ||
                            entry.name.startsWith('scratch_');
      if (!shouldExclude) {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }
}

const PUBLIC_DIRS = ['assets', 'js', 'member', 'partner', 'admin', 'portal', 'spot', 'lp', 'join', 'apply', 'illustrator', 'voice', 'touch', 'video-studio', 'goen-map', 'store-app', 'shops'];
for (const dir of PUBLIC_DIRS) {
  const src = path.join(ROOT_DIR, dir);
  const dest = path.join(DIST_DIR, dir);
  if (fs.existsSync(src)) {
    copyDirRecursive(src, dest);
  }
}

// 4. サニタイズ済み公開用データの生成・配置 (dist/data/)
const distDataDir = path.join(DIST_DIR, 'data');
fs.mkdirSync(distDataDir, { recursive: true });

// master.json: public_master.json (または master.json) から個人情報を除外して配置
const masterSrcPath = fs.existsSync(path.join(ROOT_DIR, 'data', 'public_master.json'))
  ? path.join(ROOT_DIR, 'data', 'public_master.json')
  : path.join(ROOT_DIR, 'data', 'master.json');

const rawMaster = JSON.parse(fs.readFileSync(masterSrcPath, 'utf8'));
const sanitizedMaster = {
  ...rawMaster,
  facilities: (rawMaster.facilities || []).map(f => {
    const { representative, phone, email, ...publicFields } = f;
    return publicFields;
  })
};
fs.writeFileSync(path.join(distDataDir, 'master.json'), JSON.stringify(sanitizedMaster, null, 2), 'utf8');

// companies.json: public_companies.json (または companies.json) から契約・請求情報を除外して配置
const companiesSrcPath = fs.existsSync(path.join(ROOT_DIR, 'data', 'public_companies.json'))
  ? path.join(ROOT_DIR, 'data', 'public_companies.json')
  : path.join(ROOT_DIR, 'data', 'companies.json');

const rawCompanies = JSON.parse(fs.readFileSync(companiesSrcPath, 'utf8'));
const sanitizedCompanies = rawCompanies.map(c => ({
  id: c.id,
  name: c.name,
  industry: c.industry,
  address: c.address,
  lat: c.lat,
  lng: c.lng,
  character: c.character,
  characterImg: c.characterImg,
  panelType: c.panelType,
  panelLocation: c.panelLocation,
  status: c.status
}));
fs.writeFileSync(path.join(distDataDir, 'companies.json'), JSON.stringify(sanitizedCompanies, null, 2), 'utf8');

// network_spots.json: 近隣店舗・紹介先ネットワークマスターを配置
const spotsSrcPath = path.join(ROOT_DIR, 'data', 'network_spots.json');
if (fs.existsSync(spotsSrcPath)) {
  fs.copyFileSync(spotsSrcPath, path.join(distDataDir, 'network_spots.json'));
}

// 4.5 フロントエンドJSの難読化・圧縮（Minify：コメント・空白・改行を完全除去し構文を短縮）
console.log('🔒 フロントエンドJSを本番配信向けに圧縮・難読化（Minify）中...');
const esbuild = require('esbuild');
let minifiedCount = 0;
let rawTotalBytes = 0;
let minTotalBytes = 0;

function minifyDistJsRecursive(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      minifyDistJsRecursive(full);
    } else {
      const lower = entry.name.toLowerCase();
      if (!(lower.endsWith('.js') || lower.endsWith('.mjs'))) continue;
      if (lower.endsWith('.min.js') || lower === 'firebase-messaging-sw.js') continue;
      const source = fs.readFileSync(full, 'utf8');
      const result = esbuild.transformSync(source, {
        loader: 'js',
        charset: 'utf8',
        minifyWhitespace: true,
        minifySyntax: true,
        minifyIdentifiers: false,
        legalComments: 'none',
        keepNames: true,
        target: ['es2020'],
        sourcefile: path.relative(DIST_DIR, full)
      });
      fs.writeFileSync(full, result.code, 'utf8');
      minifiedCount += 1;
      rawTotalBytes += Buffer.byteLength(source, 'utf8');
      minTotalBytes += Buffer.byteLength(result.code, 'utf8');
    }
  }
}
minifyDistJsRecursive(DIST_DIR);
const savedPct = rawTotalBytes > 0 ? Math.round((1 - minTotalBytes / rawTotalBytes) * 100) : 0;
console.log(`✅ フロントJS圧縮・難読化完了: ${minifiedCount}ファイル (${Math.round(rawTotalBytes / 1024)}KB → ${Math.round(minTotalBytes / 1024)}KB / -${savedPct}%)`);

console.log('📦 公開ファイル出力完了: dist/');

// 5. 厳格なビルド出力自己検査バリデーション
console.log('\n🔍 ビルド出力のセキュリティ検証中...');

// A. サーバーディレクトリや非公開ストレージが含まれていないか
if (fs.existsSync(path.join(DIST_DIR, 'server'))) {
  throw new Error('❌ セキュリティ違反: dist に server/ ディレクトリが混入しています！');
}

// B. 非公開拡張子ファイルが混入していないか全探索
function scanForForbiddenFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanForForbiddenFiles(full);
    } else {
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.sqlite') || lower.endsWith('.env') || lower.endsWith('.ps1') || lower.includes('backup')) {
        throw new Error(`❌ セキュリティ違反: 禁止ファイルが検出されました: ${full}`);
      }
    }
  }
}
scanForForbiddenFiles(DIST_DIR);

// D. Netlify の安定した公開サイズを超える動画が含まれていないか検査
function scanForLargePublicVideos(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanForLargePublicVideos(full);
    } else if (entry.name.toLowerCase().endsWith('.mp4') && fs.statSync(full).size > MAX_PUBLIC_VIDEO_BYTES) {
      throw new Error(`❌ 公開停止: Netlify向け動画は${Math.round(MAX_PUBLIC_VIDEO_BYTES / (1024 * 1024))}MB未満にしてください: ${full}`);
    }
  }
}
scanForLargePublicVideos(DIST_DIR);

// C. 公開データファイル内に個人情報・非公開項目が含まれていないかテキスト走査
const distMasterContent = fs.readFileSync(path.join(distDataDir, 'master.json'), 'utf8');
const distCompaniesContent = fs.readFileSync(path.join(distDataDir, 'companies.json'), 'utf8');

// サンプルデータに含まれる個人電話番号・個別メールアドレス・契約詳細キーワードの検査
const forbiddenKeywords = ['0287671400', 'izumi@nasu-midcity.com', 'totalAmountTax', 'annualTotal', 'monthlyFeeTax'];
for (const kw of forbiddenKeywords) {
  if (distMasterContent.includes(kw) || distCompaniesContent.includes(kw)) {
    throw new Error(`❌ セキュリティ違反: 非公開情報キーワード (${kw}) が公開用データ内に検出されました！`);
  }
}


// E. 公開必須メディア（spot用4本・PR動画）がdist内に確実に存在することの完全検証
const requiredDistVideos = [
  'karino-milk-reference-web.mp4',
  'nasuno-tsutsuji-sample-web.mp4',
  'otawara-chika-sample-web.mp4',
  'nasu-midcity-demo-01-web.mp4',
  'goengirl-pr-web.mp4'
];
for (const vName of requiredDistVideos) {
  const vPath = path.join(DIST_DIR, 'assets', vName);
  if (!fs.existsSync(vPath) || fs.statSync(vPath).size === 0) {
    throw new Error(`❌ 公開停止: 必須メディアファイルがdistに出力されていません: ${vName}`);
  }
}

console.log('✅ セキュリティ検証完了: 非公開データ・サーバーコードは完全除外されています。');
console.log('🎉 静的フロントエンド公開用ビルド (dist/) が正常に生成されました。\n');
