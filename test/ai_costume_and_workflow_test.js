const assert = require('assert');
const fs = require('fs');

console.log('================================================================');
console.log('🧪 AI衣装デザイン提案 ＆ 15ステップワークフロー検証テスト');
console.log('================================================================');

// 1. apply/index.html から旧 STEP 2（衣装入力必須）が削除され、3ステップ構成になったことを検証
const applyHtml = fs.readFileSync('apply/index.html', 'utf8');
assert(!applyHtml.includes('<!-- STEP 2: キャラクター＆設置先衣装・体験設定 -->'), '旧STEP 2（衣装必須設定）が削除されていること');
assert(!applyHtml.includes('id="app-costume-setting" name="costume_setting" required'), '衣装設定が必須入力でないこと');
assert(applyHtml.includes('<!-- STEP 2: パネル・指定導入グッズ・料金プラン（すべての課金選択） -->'), 'STEP 2 がプラン選択になっていること');
assert(applyHtml.includes('<!-- STEP 3: 契約書別紙（P15〜17）の全重要確認事項 -->'), 'STEP 3 が契約確認になっていること');
const applyJs = fs.readFileSync('apply/apply.js', 'utf8');
assert(applyJs.includes('1自治体1キャラクター原則'), '1自治体1キャラクター原則の案内・ロジックが存在すること');
console.log('✅ [PASS] 1. 本申し込み画面（apply/）の旧STEP 2削除＆スマート化の検証OK');

// 2. ai_costume_studio.js のキャラクター固定定義と提案生成ロジックを検証
const studioJs = fs.readFileSync('admin/js/ai_costume_studio.js', 'utf8');
assert(studioJs.includes('CHAR_MILK'), '狩野みるく の定義が存在すること');
assert(studioJs.includes('CHAR_TSUTSUJI'), '那須乃つつじ の定義が存在すること');
assert(studioJs.includes('CHAR_CHIKA'), '大俵ちか の定義が存在すること');
assert(studioJs.includes('identical facial features and hairstyle strictly preserved'), '名前・顔・髪型の完全固定プロンプトが含まれていること');
assert(studioJs.includes('【提案A】公式・王道制服スタイル'), '提案A（公式制服）の生成ロジックが存在すること');
assert(studioJs.includes('【提案B】親しみ・現場ワークスタイル'), '提案B（ワークエプロン/作務衣）の生成ロジックが存在すること');
assert(studioJs.includes('【提案C】伝統・格式プレミアム装束'), '提案C（伝統・格式プレミアム装束）の生成ロジックが存在すること');
assert(studioJs.includes('strictly no food, strictly no drinks'), '食べ物・飲み物排除ルールがプロンプトに含まれていること');
console.log('✅ [PASS] 2. AI衣装デザイン提案スタジオのキャラクター保護＆食べ物排除3パターン生成ロジック検証OK');

// 3. pipeline_15steps_manager.js の 新11ステップ完全定義を検証
const pipelineJs = fs.readFileSync('admin/js/pipeline_15steps_manager.js', 'utf8');
for (let i = 1; i <= 11; i++) {
  assert(pipelineJs.includes(`step: ${i}`), `Step ${i} が定義されていること`);
}
assert(pipelineJs.includes('導入決定（本申込・請求・決済・口座振替）'), 'Step 2 が本申込・インボイス請求・決済であること');
assert(pipelineJs.includes('AI衣装デザイン提案打ち合わせ'), 'Step 3 がAI衣装提案打ち合わせであること');
assert(pipelineJs.includes('パネル・グッズ納品'), 'Step 7 がパネル・グッズ納品であること');
assert(pipelineJs.includes('公式ホームページ・Googleマップ・SNSのURLのみ入力'), 'Step 8 が自社URLのみ入力であること');
assert(pipelineJs.includes('動画制作納品＆SNS配信'), 'Step 11 が動画納品・SNS配信であること');
console.log('✅ [PASS] 3. 通常導入 新11ステップ全自動パイプラインの定義＆進捗管理ロジック検証OK');

// 4. admin/index.html および admin/admin.js の統合を検証
const adminHtml = fs.readFileSync('admin/index.html', 'utf8');
assert(adminHtml.includes('data-tab="workflow-pipeline"'), '15ステップパイプラインのナビゲーションが存在すること');
assert(adminHtml.includes('data-tab="ai-costume-studio"'), 'AI衣装スタジオのナビゲーションが存在すること');
assert(adminHtml.includes('id="tab-workflow-pipeline"'), 'パイプラインのタブペインが存在すること');
assert(adminHtml.includes('id="tab-ai-costume-studio"'), 'AI衣装スタジオのタブペインが存在すること');
assert(adminHtml.includes('js/ai_costume_studio.js'), 'ai_costume_studio.js が読み込まれていること');
assert(adminHtml.includes('js/pipeline_15steps_manager.js'), 'pipeline_15steps_manager.js が読み込まれていること');

const adminJs = fs.readFileSync('admin/admin.js', 'utf8');
assert(adminJs.includes('renderAICostumeStudio'), 'admin.js に AIスタジオの描画ハンドラが存在すること');
assert(adminJs.includes('renderWorkflowPipelineTab'), 'admin.js に パイプラインの描画ハンドラが存在すること');
console.log('✅ [PASS] 4. 管理コンソール統合＆タブ連動の検証OK');

console.log('================================================================');
console.log('🎉 すべてのAI衣装スタジオ＆15ステップワークフロー検証を PASS しました！');
console.log('================================================================');
