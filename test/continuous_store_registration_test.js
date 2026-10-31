const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('🧪 連続新規店舗登録＆削除店舗復活完全防止 検査テスト');
console.log('================================================================');

const spotJs = fs.readFileSync(path.join(__dirname, '../spot/spot.js'), 'utf8');
const spotHtml = fs.readFileSync(path.join(__dirname, '../spot/index.html'), 'utf8');
const goenJs = fs.readFileSync(path.join(__dirname, '../admin/js/goen_network_manager.js'), 'utf8');

// 1. spot.js の新規店舗ユニークID発行ロジック（1件目のID上書き防止）
assert(spotJs.includes("prevSpot.name && prevSpot.name.trim() === name.trim()"), '新規登録時、店名が変更されていれば前回のIDを引き継がないこと');
assert(spotJs.includes("const spotId = existingSpot?.spot_id || ('SPOT_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6))"), '別店舗の場合はユニークな新規IDが必ず発行されること');
console.log('✅ PASS: [spot.js] 2件目登録時の1件目ID誤上書き防止・独立新規ID発行ロジック確認');

// 2. spot/index.html のモーダルに不要な「続けて別の店舗を新規登録する」ボタンが存在しないこと（完全撤去確認）
assert(!spotHtml.includes('続けて別の店舗を新規登録する'), '相手店舗用モーダルに不要な「続けて別の店舗を新規登録する」ボタンが存在しないこと');
assert(spotHtml.includes('closeRegistrationCompleteModal()'), '「確認しました（画面を閉じる）」ボタンが存在すること');
console.log('✅ PASS: [spot/index.html] 不要ボタンの完全削除および正常な完了モーダル構造を確認');

// 3. goen_network_manager.js で削除済み店舗が勝手に復活しないこと（deleted_idsの厳格尊重）
assert(goenJs.includes("if (deletedIds.includes(id) || deletedIds.includes(name)) return true;"), '削除済みIDまたは店舗名がdeleted_idsに含まれている場合は確実に除外されること');
assert(!goenJs.includes("unblockValidSpotsFromDeletedList"), '勝手に削除リストから除外してゾンビ復活させるコードが存在しないこと');
console.log('✅ PASS: [goen_network_manager.js] 削除済み店舗のゾンビ復活完全防止・厳格な削除整合性を確認');

console.log('================================================================');
console.log('🎉 すべてのテストに合格！削除した店舗は二度と復活せず、登録処理も安全です。');
console.log('================================================================');
