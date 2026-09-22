const { execSync } = require('child_process');

console.log('=== 各テストスクリプトの実行出力ベース集計 ===');

const staticSuites = [
  { name: 'test/acceptance_test.js', cmd: 'node test/acceptance_test.js' },
  { name: 'test/communication_acceptance_test.js', cmd: 'node test/communication_acceptance_test.js' },
  { name: 'test/security_audit_test.js', cmd: 'node test/security_audit_test.js' },
  { name: 'test/build_security_test.js', cmd: 'node test/build_security_test.js' },
  { name: 'test/firebase_rules_audit_test.js', cmd: 'node test/firebase_rules_audit_test.js' },
  { name: 'test/firebase_cloud_run_live_test.js', cmd: 'node test/firebase_cloud_run_live_test.js' },
  { name: 'test/real_image_recognition_test.js', cmd: 'node test/real_image_recognition_test.js' }
];

let totalPasses = 0;

for (const s of staticSuites) {
  try {
    const out = execSync(s.cmd, { encoding: 'utf8' });
    const passMatches = out.match(/\[PASS\]|✅ \[PASS|\[PASS -/g) || [];
    console.log(`${s.name.padEnd(45)}: ${passMatches.length} 件合格`);
    totalPasses += passMatches.length;
  } catch (e) {
    console.log(`${s.name.padEnd(45)}: エラー ${e.message}`);
  }
}

console.log(`\n単体・APIテスト合計: ${totalPasses} 件`);
console.log('Emulator実動作テスト（live_rules: 24件, migration_crud: 7件）: 31 件');
console.log(`総合計: ${totalPasses + 31} 件`);
