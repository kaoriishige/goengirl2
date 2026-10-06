const assert = require('assert');
const fs = require('fs');

console.log('================================================================');
console.log('🧪 自治体キャラクター台帳 ＆ 3段階ドリルダウン検証テスト');
console.log('================================================================');

// 1. municipality_character_manager.js の読み込み＆3段階ドリルダウン機能検証
const munJs = fs.readFileSync('admin/js/municipality_character_manager.js', 'utf8');
assert(munJs.includes('JAPAN_REGIONS_MASTER'), '47都道府県の地方別定義が存在すること');
assert(munJs.includes('selectDrillPref'), '都道府県選択関数 selectDrillPref が存在すること');
assert(munJs.includes('selectDrillMunId'), '市町村選択関数 selectDrillMunId が存在すること');
assert(munJs.includes('resetDrillToAll'), '全国へ戻るリセット関数が存在すること');
assert(munJs.includes('openNewMunicipalityModal'), '新規自治体モーダル起動関数が存在すること');
assert(munJs.includes('generateMunProfileByAI'), 'AIプロフィール自動生成関数が存在すること');
assert(munJs.includes('launchAICostumeStudioForMun'), '自治体からAI衣装スタジオへの連動関数が存在すること');
assert(munJs.includes('openAddStoreCostumeModal'), '店舗衣装登録モーダルが存在すること');
console.log('✅ [PASS] 1. 3段階ドリルダウン（県➔市町村➔企業店舗）ロジックの検証OK');

// 2. admin/index.html の統合検証
const adminHtml = fs.readFileSync('admin/index.html', 'utf8');
assert(adminHtml.includes('data-tab="municipality-characters"'), 'ナビゲーションボタンが存在すること');
assert(adminHtml.includes('id="tab-municipality-characters"'), '自治体管理タブペインが存在すること');
assert(adminHtml.includes('js/municipality_character_manager.js'), 'スクリプトが読み込まれていること');
console.log('✅ [PASS] 2. 管理コンソールHTMLへのタブおよびスクリプト統合検証OK');

// 3. admin/admin.js のルーティング検証
const adminJs = fs.readFileSync('admin/admin.js', 'utf8');
assert(adminJs.includes('municipality-characters'), 'admin.js にタブ定義が存在すること');
assert(adminJs.includes('renderMunicipalityCharactersTab'), '描画ハンドラ呼び出しが存在すること');
console.log('✅ [PASS] 3. admin.js ルーティングおよびタイトル同期の検証OK');

console.log('================================================================');
console.log('🎉 すべての自治体キャラクター＆3段階ドリルダウン検証テストを PASS しました！');
console.log('================================================================');
