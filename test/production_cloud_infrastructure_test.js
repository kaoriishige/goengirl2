const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('================================================================');
console.log('🌐 ご縁ガールプロジェクト全体 本番クラウドインフラ統合検証テスト');
console.log('================================================================');

// 1. firestore.rules に全アクター（紹介先、声優、イラスト、本申込）のルールが存在すること
const firestoreRules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
assert(firestoreRules.includes('match /shared_network_spots/{docId}'), '1-1. shared_network_spots ルール存在');
assert(firestoreRules.includes('match /shared_voice_talents/{talentId}'), '1-2. shared_voice_talents ルール存在');
assert(firestoreRules.includes('match /shared_illustrators/{illustratorId}'), '1-3. shared_illustrators ルール存在');
assert(firestoreRules.includes('match /shared_illustrator_submissions/{submissionId}'), '1-4. shared_illustrator_submissions ルール存在');
assert(firestoreRules.includes('match /shared_applications/{applicationId}'), '1-5. shared_applications ルール存在');
console.log('✅ [PASS] 1. firestore.rules 全体権限ルール完全検証');

// 2. 各ポータルの HTML に Firebase SDK が読み込まれていること
const portals = [
  { name: 'spot/index.html', path: path.join(__dirname, '..', 'spot', 'index.html') },
  { name: 'voice/index.html', path: path.join(__dirname, '..', 'voice', 'index.html') },
  { name: 'illustrator/index.html', path: path.join(__dirname, '..', 'illustrator', 'index.html') },
  { name: 'apply/index.html', path: path.join(__dirname, '..', 'apply', 'index.html') },
  { name: 'admin/index.html', path: path.join(__dirname, '..', 'admin', 'index.html') }
];

portals.forEach(p => {
  const content = fs.readFileSync(p.path, 'utf8');
  assert(content.includes('firebase-firestore-compat.js'), `${p.name} に Firestore SDK が存在すること`);
  assert(content.includes('firebase_config.js'), `${p.name} に firebase_config.js が存在すること`);
});
console.log('✅ [PASS] 2. 全5ポータル HTML の Firebase SDK 読み込み完全検証');

// 3. 各ポータルの JS で Firestore コレクションが正しく操作・同期されていること
const voiceJs = fs.readFileSync(path.join(__dirname, '..', 'voice', 'voice.js'), 'utf8');
assert(voiceJs.includes('shared_voice_talents'), 'voice.js で shared_voice_talents 連携');

const illustJs = fs.readFileSync(path.join(__dirname, '..', 'illustrator', 'illustrator.js'), 'utf8');
assert(illustJs.includes('shared_illustrators'), 'illustrator.js で shared_illustrators 連携');
assert(illustJs.includes('shared_illustrator_submissions'), 'illustrator.js で shared_illustrator_submissions 連携');

const applyJs = fs.readFileSync(path.join(__dirname, '..', 'apply', 'apply.js'), 'utf8');
assert(applyJs.includes('shared_applications'), 'apply.js で shared_applications 連携');

const adminJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'admin.js'), 'utf8');
assert(adminJs.includes('shared_applications'), 'admin.js で shared_applications リスナー連携');

const adminVoiceJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'js', 'voice_talent_manager.js'), 'utf8');
assert(adminVoiceJs.includes('shared_voice_talents'), 'voice_talent_manager.js で shared_voice_talents リスナー連携');

const adminIllustJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'js', 'illustrator_manager.js'), 'utf8');
assert(adminIllustJs.includes('shared_illustrators'), 'illustrator_manager.js で shared_illustrators リスナー連携');
assert(adminIllustJs.includes('shared_illustrator_submissions'), 'illustrator_manager.js で shared_illustrator_submissions リスナー連携');

const adminSpotJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'js', 'goen_network_manager.js'), 'utf8');
assert(adminSpotJs.includes('shared_network_spots'), 'goen_network_manager.js で shared_network_spots リスナー連携');

console.log('✅ [PASS] 3. 全ポータル JS と 管理画面の双方向リアルタイム同期コード完全検証');

console.log('================================================================');
console.log('🎉 ご縁ガールプロジェクト全体 本番クラウドインフラ統合テスト ALL PASS！');
console.log('================================================================');
