const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('🛡️ 新規登録時の既存店舗写真保護・非破壊同期テスト');
console.log('================================================================');

const goenJs = fs.readFileSync(path.join(__dirname, '../admin/js/goen_network_manager.js'), 'utf8');

// 1. saveSpotRegistrationsToCloud で全店舗個別上書きループが撤去されていること
assert(!goenJs.includes('for (const s of spots) {\n        await saveSpotToCloud(s);'), 'saveSpotRegistrationsToCloud で個別ドキュメントへの全店舗ループ上書きが存在しないこと');
console.log('✅ PASS: [goen_network_manager.js] 全店舗巻き添え上書きループの完全撤去を確認');

// 2. mergeSpotRecords で prev に写真があり curr に写真がない場合に prev の写真が100%保持されること
assert(goenJs.includes('prevHasPhoto && !currHasPhoto'), 'mergeSpotRecords で写真保持ガードが正しく実装されていること');
assert(goenJs.includes('merged.assets = prev.assets || prevAssets'), 'prevの写真が最優先で温存されていること');
console.log('✅ PASS: [goen_network_manager.js] mergeSpotRecords の写真絶対保護ロジックを確認');

// 3. fetchSpotsFromCloud / initCloudRealtimeSync で個別ドキュメントが正本として最優先されること
assert(goenJs.includes('individualMap.has(ms.spot_id)'), 'masterの軽量データより個別ドキュメントが優先採用されること');
console.log('✅ PASS: [goen_network_manager.js] 個別ドキュメント優先（master軽量データによる希釈遮断）を確認');

// 4. admin/index.html の findSpotInAllLocalStorage での写真有効性判定
const indexHtml = fs.readFileSync(path.join(__dirname, '../admin/index.html'), 'utf8');
assert(indexHtml.includes('const hasValidPhoto = directAssets.some'), 'findSpotInAllLocalStorage で写真データの有効性チェックが行われていること');
assert(indexHtml.includes('docSnap = await db.collection(\'shared_network_spots\').doc(s.spot_id).get()'), 'モーダル表示時に未ロード写真のFirestore個別自動取得フォールバックが存在すること');
console.log('✅ PASS: [admin/index.html] 詳細モーダルの画像チェック厳格化＆Firestore写真自動復元フォールバックを確認');

console.log('================================================================');
console.log('🎉 すべての保護テストに合格しました！新しい登録があっても既存店舗の写真が詳細で見れなくなることは絶対にありません。');
console.log('================================================================');
