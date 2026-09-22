const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TOOLS_JRE_DIR = path.join(ROOT_DIR, '.tools', 'jre');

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

console.log('🚀 Firebase Emulator Suite 起動＆最小限ルール実動作テスト実行中...');
try {
  execSync('npx firebase emulators:exec --project goengirl-staging-minimal-test --only firestore "node test/minimal_staging_rules_test.js"', {
    cwd: ROOT_DIR,
    env,
    stdio: 'inherit'
  });
  console.log('🎉 最小限ルール実動作テストが正常に完了しました！');
} catch (err) {
  console.error('❌ Emulatorテスト実行エラー:', err.message);
  process.exit(1);
}
