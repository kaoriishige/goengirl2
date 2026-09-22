/**
 * Firebase Emulator 実動作テスト起動ラッパー (scripts/run_emulator.js)
 * .tools/jre の Java パスを自動解決し、firebase emulators:exec を安全に起動する
 */

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TOOLS_JRE_DIR = path.join(ROOT_DIR, '.tools', 'jre');

// JRE のパスを自動探索
function findJavaBinDir(dir) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.toLowerCase() === 'bin' && fs.existsSync(path.join(full, 'java.exe'))) {
        return full;
      }
      const sub = findJavaBinDir(full);
      if (sub) return sub;
    }
  }
  return null;
}

const javaBin = findJavaBinDir(TOOLS_JRE_DIR);
const env = { ...process.env };
if (javaBin) {
  env.PATH = `${javaBin};${env.PATH}`;
}

console.log('🚀 Firebase Emulator Suite 起動＆実動作テスト実行中...');
try {
  execSync('npx firebase emulators:exec --project goengirl-emulator-test --only firestore,storage "node test/emulator_live_rules_test.js && node test/emulator_migration_and_crud_test.js && node test/firebase_cloud_run_live_test.js"', {
    cwd: ROOT_DIR,
    env,
    stdio: 'inherit'
  });
  console.log('🎉 Firebase Emulator 実動作テスト、移行・CRUD、Cloud Run APIテストが全て正常に完了しました！');
} catch (err) {
  console.error('❌ Emulatorテスト実行エラー:', err.message);
  process.exit(1);
}
