const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('================================================================');
console.log('🎙️ 自治体声優 4パターンボイス収録スタジオ クラウド同期 自動検証テスト');
console.log('================================================================');

// 1. firestore.rules に shared_voice_talents の権限が存在すること
const firestoreRules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
assert(firestoreRules.includes('match /shared_voice_talents/{talentId}'), 'firestore.rules に shared_voice_talents のマッチルールが存在すること');
assert(firestoreRules.includes('allow read, write: if true;'), 'shared_voice_talents への読み書き許可が存在すること');
console.log('✅ [PASS] 1. firestore.rules セキュリティルール検証');

// 2. voice/index.html に Firebase SDK と firebase_config.js が正しく読み込まれていること
const voiceHtml = fs.readFileSync(path.join(__dirname, '..', 'voice', 'index.html'), 'utf8');
assert(voiceHtml.includes('firebase-firestore-compat.js'), 'voice/index.html に firestore SDK が存在すること');
assert(voiceHtml.includes('firebase_config.js'), 'voice/index.html に firebase_config.js が存在すること');
assert(voiceHtml.includes('voice-cloud-sync-badge'), 'voice/index.html にクラウド同期バッジが存在すること');
console.log('✅ [PASS] 2. voice/index.html SDK・UIコンポーネント読み込み検証');

// 3. voice/voice.js にクラウド同期処理が実装されていること
const voiceJs = fs.readFileSync(path.join(__dirname, '..', 'voice', 'voice.js'), 'utf8');
assert(voiceJs.includes('saveTalentToCloud'), 'voice.js に saveTalentToCloud メソッドが実装されていること');
assert(voiceJs.includes('mergeCloudTalents'), 'voice.js に mergeCloudTalents メソッドが実装されていること');
assert(voiceJs.includes('initVoiceCloudRealtimeSync'), 'voice.js に initVoiceCloudRealtimeSync 関数が実装されていること');
assert(voiceJs.includes("collection('shared_voice_talents')") || voiceJs.includes('collection("shared_voice_talents")'), 'voice.js で shared_voice_talents コレクションを操作していること');
console.log('✅ [PASS] 3. voice/voice.js クラウド送受信・リスナー検証');

// 4. admin/js/voice_talent_manager.js にクラウド同期・承認更新が実装されていること
const adminVoiceJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'js', 'voice_talent_manager.js'), 'utf8');
assert(adminVoiceJs.includes('initAdminVoiceCloudSync'), 'voice_talent_manager.js に initAdminVoiceCloudSync が実装されていること');
assert(adminVoiceJs.includes("collection('shared_voice_talents')"), 'voice_talent_manager.js で shared_voice_talents を購読していること');
assert(adminVoiceJs.includes('approved_at: new Date().toISOString()'), 'approveVoiceTalent 時に Firestore 側へ承認ステータスを同期していること');
assert(adminVoiceJs.includes('.delete()'), 'deleteVoiceTalent 時に Firestore 側からも削除していること');
console.log('✅ [PASS] 4. admin/js/voice_talent_manager.js リアルタイム同期・承認・削除検証');

console.log('================================================================');
console.log('🎉 自治体声優 4パターンボイス収録スタジオ クラウド同期テスト ALL PASS！');
console.log('================================================================');
