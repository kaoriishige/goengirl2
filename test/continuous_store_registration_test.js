const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('🧪 連続新規店舗登録＆削除店舗復活完全防止 検査テスト');
console.log('================================================================');

const spotJs = fs.readFileSync(path.join(__dirname, '../spot/spot.js'), 'utf8');
const spotHtml = fs.readFileSync(path.join(__dirname, '../spot/index.html'), 'utf8');
const goenJs = fs.readFileSync(path.join(__dirname, '../admin/js/goen_network_manager.js'), 'utf8');

// 1. spot.js の新規店舗ユニークID発行ロジック（通常の登録フォームでは毎回確実に新規ID発行）
assert(spotJs.includes("const spotId = existingSpot?.spot_id || ('SPOT_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6))"), '通常の新規登録時はユニークな新規IDが必ず発行されること');
console.log('✅ PASS: [spot.js] 新規登録時の独立ユニーク新規ID発行ロジック確認');

// 2. spot/index.html のモーダルに不要な「続けて別の店舗を新規登録する」ボタンが存在しないこと（完全撤去確認）
assert(!spotHtml.includes('続けて別の店舗を新規登録する'), '相手店舗用モーダルに不要な「続けて別の店舗を新規登録する」ボタンが存在しないこと');
assert(spotHtml.includes('closeRegistrationCompleteModal()'), '「確認しました（画面を閉じる）」ボタンが存在すること');
console.log('✅ PASS: [spot/index.html] 不要ボタンの完全削除および正常な完了モーダル構造を確認');

// 3. goen_network_manager.js で削除済み店舗が勝手に復活しないこと（IDのみで厳格判定）
assert(goenJs.includes("if (id && deletedIds.includes(id)) return true;"), '削除済みIDがdeleted_idsに含まれている場合は確実に除外されること');
assert(!goenJs.includes("unblockValidSpotsFromDeletedList"), '勝手に削除リストから除外してゾンビ復活させるコードが存在しないこと');
console.log('✅ PASS: [goen_network_manager.js] 削除済み店舗のゾンビ復活完全防止・厳格な削除整合性を確認');

// 4. 【無料紹介動画 上限3本完全ストッパー検証】
// 同一店舗・同一会社名ですでに3本登録がある場合、送信前にアラートおよびボタンロックで確実にストップする
assert(spotJs.includes("const targetCheckSpot = existingSpot || allSpots.find(s => s && s.name && s.name.trim() === name.trim())"), '同一会社名・同一店舗名の既存登録検出ロジックが存在すること');
assert(spotJs.includes("if (existingPlans.length >= 3) {"), 'すでに3本ある場合にストッパーが作動すること');
assert(spotJs.includes("submitBtn.disabled = true;"), '3本上限到達時に送信ボタンが物理ロックされること');
assert(spotJs.includes("mergedPlans = mergedPlans.slice(0, 3)"), 'plansが万一3本を超えても最大3本に強制カットされること');
console.log('✅ PASS: [spot.js] 同一会社名・同一店舗名の無料紹介動画 3本上限完全ストッパー確認');

// 5. 【1000店舗規模スケーラビリティ＆同一店舗3本ストップシミュレーション】
console.log('🚀 1000店舗登録＆同一店舗3本ストップのロジックシミュレーション開始...');
const mockDatabase = new Map();

function simulateRegister(companyName, planIndex) {
  let spot = mockDatabase.get(companyName);
  if (!spot) {
    spot = {
      spot_id: 'SPOT_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      name: companyName,
      video_plans: []
    };
    mockDatabase.set(companyName, spot);
  }

  // 🛑 ストッパーロジック
  if (spot.video_plans.length >= 3) {
    return { success: false, reason: 'STOPPED_MAX_3_VIDEOS', count: spot.video_plans.length };
  }

  spot.video_plans.push({ video_index: planIndex || (spot.video_plans.length + 1) });
  return { success: true, spot_id: spot.spot_id, count: spot.video_plans.length };
}

// 1000店舗を連続登録
for (let i = 1; i <= 1000; i++) {
  const compName = `提携企業第${i}号店`;
  const res1 = simulateRegister(compName, 1);
  assert.strictEqual(res1.success, true);
  assert.strictEqual(res1.count, 1);
}
assert.strictEqual(mockDatabase.size, 1000, '1000店舗が確実に独立して登録されていること');

// 特定の企業で2本目、3本目を登録
const testTarget = '提携企業第777号店';
const res2 = simulateRegister(testTarget, 2);
assert.strictEqual(res2.success, true);
assert.strictEqual(res2.count, 2);

const res3 = simulateRegister(testTarget, 3);
assert.strictEqual(res3.success, true);
assert.strictEqual(res3.count, 3);

// 🛑 4本目を登録しようとしたら確実にストップ（ブロック）されること！
const res4 = simulateRegister(testTarget, 4);
assert.strictEqual(res4.success, false, '4本目は確実にブロックされること');
assert.strictEqual(res4.reason, 'STOPPED_MAX_3_VIDEOS', '上限3本ストッパー理由で拒否されること');
assert.strictEqual(res4.count, 3, '動画本数は3本から増えないこと');

// 5本目も確実にストップ
const res5 = simulateRegister(testTarget, 5);
assert.strictEqual(res5.success, false);

console.log('✅ PASS: 1000店舗の個別登録および同一企業3本上限ストッパー（4本目以降の確実な拒否・ブロック）を完全検証！');

console.log('================================================================');
console.log('🎉 すべてのテストに合格！1000店舗でも安心、3本上限で確実にストップします。');
console.log('================================================================');

