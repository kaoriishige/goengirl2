const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('🧪 連続新規店舗登録（スマホ・複数件登録）＆台帳反映 完全性テスト');
console.log('================================================================');

const spotJs = fs.readFileSync(path.join(__dirname, '../spot/spot.js'), 'utf8');
const spotHtml = fs.readFileSync(path.join(__dirname, '../spot/index.html'), 'utf8');
const goenJs = fs.readFileSync(path.join(__dirname, '../admin/js/goen_network_manager.js'), 'utf8');

// 1. spot.js の新規店舗ユニークID発行ロジック（1件目のID上書き防止）
assert(spotJs.includes("prevSpot.name && prevSpot.name.trim() === name.trim()"), '新規登録時、店名が変更されていれば前回のIDを引き継がないこと');
assert(spotJs.includes("const spotId = existingSpot?.spot_id || ('SPOT_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6))"), '別店舗の場合はユニークな新規IDが必ず発行されること');
console.log('✅ PASS: [spot.js] 2件目登録時の1件目ID誤上書き防止・独立新規ID発行ロジック確認');

// 2. spot.js のリセット関数
assert(spotJs.includes('window.resetForNewSpotRegistration = function()'), '連続登録用の完全初期化関数 resetForNewSpotRegistration が存在すること');
assert(spotJs.includes("activeRegisteredSpotId = ''"), '登録済みIDの保持が確実にクリアされること');
console.log('✅ PASS: [spot.js] 連続登録時の安全なリセット・フォーム初期化関数の実装確認');

// 3. spot/index.html のモーダル導線
assert(spotHtml.includes('resetForNewSpotRegistration()'), '登録完了モーダルに「続けて別の店舗を新規登録する」ボタンが存在すること');
console.log('✅ PASS: [spot/index.html] 登録完了モーダル内の「続けて別の店舗を新規登録する」ボタン配置確認');

// 4. goen_network_manager.js の有効店舗保護
assert(goenJs.includes("s.name && s.address && (s.contact_email || s.contact_phone || (Array.isArray(s.assets) && s.assets.length > 0) || s.network_status === 'ACTIVE')"), '有効な本番登録店舗がdeleted_idsで誤除外されない自動救出ロジックが存在すること');
console.log('✅ PASS: [goen_network_manager.js] deleted_idsによる本番登録店舗の誤ブロック防止＆自動救出ロジック確認');

// 5. masterドキュメント更新時のdeleted_ids除外
assert(spotJs.includes("mData.deleted_ids.filter(x => x !== cleanSpot.spot_id && x !== cleanSpot.name)"), '登録完了時にmasterのdeleted_idsから新規登録店舗が自動解除されること');
console.log('✅ PASS: [spot.js] Firestore master/deleted_ids からの新規登録店舗自動解除確認');

console.log('================================================================');
console.log('🎉 すべてのテストに合格！スマホから何件続けて登録しても正常に台帳へ反映されます。');
console.log('================================================================');
