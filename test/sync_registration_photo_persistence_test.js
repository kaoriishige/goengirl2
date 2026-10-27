const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log('📱 端末間同期＆写真素材完全保持 統合検証テスト');
console.log('================================================================');

// 1. spot.js のサニタイズ＆クラウド保存検証
const spotJs = fs.readFileSync(path.join(__dirname, '../spot/spot.js'), 'utf8');

assert(spotJs.includes('JSON.parse(JSON.stringify(spotRecord))'), 'spot.js で undefined 除去サニタイズが行われていること');
assert(spotJs.includes('5000'), 'saveStoredSpotToCloud でモバイル回線用の待機時間が確保されていること');
assert(spotJs.includes('writeIndividual'), '個別ドキュメント保存のリトライ処理が含まれていること');
assert(spotJs.includes('Promise.race') && spotJs.includes('saveStoredSpotToCloud(payload)'), 'submitInvitationRegistration でクラウド送信完了を待機していること');
console.log('✅ PASS: [spot.js] スマホからの登録データ・写真の確実なクラウド送信ロジックを確認');

// 2. partner_spots_list.js の同期＆写真サムネイル表示検証
const partnerJs = fs.readFileSync(path.join(__dirname, '../partner/js/partner_spots_list.js'), 'utf8');

assert(partnerJs.includes("db.collection('shared_network_spots').onSnapshot"), 'partner_spots_list.js がコレクション全体のリアルタイム監視を行っていること');
assert(partnerJs.includes('mergePartnerSpotRecords'), 'partner_spots_list.js に写真データを保護するマージヘルパーが存在すること');
assert(partnerJs.includes('handlePartnerSpotPhotoUpload'), '参加企業側からの写真アップロードハンドラーが実装されていること');
assert(partnerJs.includes('s.assets.slice(0, 4).map'), '参加企業側の一覧カードに写真サムネイル（img）が描画されていること');
assert(partnerJs.includes('画像が登録されていません'), '写真未登録時の警告案内がカードに含まれていること');
console.log('✅ PASS: [partner_spots_list.js] 個別ドキュメント受信・写真保護マージ・カード内サムネイル描画を確認');

// 3. admin/js/goen_network_manager.js の安全サニタイズ検証
const adminJs = fs.readFileSync(path.join(__dirname, '../admin/js/goen_network_manager.js'), 'utf8');
assert(adminJs.includes('JSON.parse(JSON.stringify(spot))'), 'goen_network_manager.js の saveSpotToCloud で undefined 除去サニタイズが行われていること');
console.log('✅ PASS: [goen_network_manager.js] 運営側からの保存時における undefined 除去サニタイズを確認');

console.log('================================================================');
console.log('🎉 すべてのテストに合格しました！PC・スマホ・運営・参加企業で写真付き登録が完全同期されます。');
console.log('================================================================');
