const assert = require('assert');
const fs = require('fs');

console.log('================================================================');
console.log('🧪 自治体キャラクター台帳 ＆ 店舗衣装制作 統合管理 検証テスト');
console.log('================================================================');

// 1. municipality_character_manager.js の読み込み＆基本構造検証
const munJs = fs.readFileSync('admin/js/municipality_character_manager.js', 'utf8');
assert(munJs.includes('DEFAULT_MUNICIPALITIES'), 'デフォルト自治体マスターが存在すること');
assert(munJs.includes('MUN_NASUSHIOBARA'), '那須塩原市の定義が存在すること');
assert(munJs.includes('MUN_NASUMACHI'), '那須町の定義が存在すること');
assert(munJs.includes('MUN_OTAWARA'), '大田原市の定義が存在すること');
assert(munJs.includes('generateMunProfileByAI'), 'AIプロフィール自動生成関数が存在すること');
assert(munJs.includes('openNewMunicipalityModal'), '新規自治体モーダル起動関数が存在すること');
assert(munJs.includes('launchAICostumeStudioForMun'), '自治体からAI衣装スタジオへの連動関数が存在すること');
console.log('✅ [PASS] 1. 自治体マスター・AIプロフィール生成・衣装連動モジュールの検証OK');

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
console.log('🎉 すべての自治体キャラクター＆衣装統合管理テストを PASS しました！');
console.log('================================================================');
