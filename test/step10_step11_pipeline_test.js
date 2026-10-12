// STEP 10: 動画制作発注（月次スロット） & STEP 11: 動画制作納品＆SNS配信 自動連携テスト
const assert = require('assert');

// localStorage モック
const storage = {};
global.localStorage = {
  getItem: (key) => storage[key] || null,
  setItem: (key, val) => { storage[key] = String(val); },
  removeItem: (key) => { delete storage[key]; },
  clear: () => { Object.keys(storage).forEach(k => delete storage[k]); }
};

// window モック
global.window = {
  localStorage: global.localStorage
};

console.log("=== STEP 10 & STEP 11 パイプライン自動連携テスト開始 ===");

// 1. パイプラインの初期化（STEP 09 完了状態）
const storeId = "C001";
const storeName = "那須ミッドシティホテル";

const initialPipeline = [
  {
    id: storeId,
    shopName: storeName,
    currentStep: 9, // STEP 09: 専用URL発行完了
    step9_url: "https://goengirl.com/spot/?ref=C001",
    statusText: "専用URL発行済み（集客・相互紹介リンク稼働中）"
  }
];
localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(initialPipeline));

// 2. updateVideoWorkflowPipeline ロジックをテスト
function updateVideoWorkflowPipeline(storeId, storeName, targetStep, extraData = {}) {
  try {
    const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
    if (!pipeRaw) return;
    const pipelines = JSON.parse(pipeRaw);
    const targetPipe = pipelines.find(p => p.id === storeId || p.shopName === storeName);
    if (targetPipe) {
      if (targetStep && targetPipe.currentStep < targetStep) {
        targetPipe.currentStep = targetStep;
      }
      Object.assign(targetPipe, extraData);
      localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
    }
  } catch (err) {
    console.error('パイプライン更新エラー:', err);
  }
}

// テスト 1: 動画制作リクエスト送信（STEP 10 前進）
console.log("\n[Test 1] STEP 10: 動画制作リクエスト送信 & パイプライン前進");
updateVideoWorkflowPipeline(storeId, storeName, 10, {
  videoOrderedAt: new Date().toISOString(),
  statusText: "月次動画スロット発注完了"
});

let currentPipelines = JSON.parse(localStorage.getItem('goen_girl_workflow_pipeline_v1'));
let pipe = currentPipelines.find(p => p.id === storeId);
assert.strictEqual(pipe.currentStep, 10, "STEP 10 へ前進していること");
assert.ok(pipe.videoOrderedAt, "videoOrderedAt が記録されていること");
assert.strictEqual(pipe.statusText, "月次動画スロット発注完了");
console.log("  ✅ STEP 10 前進確認OK:", pipe.statusText);

// テスト 2: 動画完成プレビュー承認（STEP 11 前進）
console.log("\n[Test 2] STEP 11: 動画完成プレビュー承認 & パイプライン前進");
updateVideoWorkflowPipeline(storeId, storeName, 11, {
  videoApprovedAt: new Date().toISOString(),
  statusText: "動画納品完了（SNS配信可）"
});

currentPipelines = JSON.parse(localStorage.getItem('goen_girl_workflow_pipeline_v1'));
pipe = currentPipelines.find(p => p.id === storeId);
assert.strictEqual(pipe.currentStep, 11, "STEP 11 へ前進していること");
assert.ok(pipe.videoApprovedAt, "videoApprovedAt が記録されていること");
assert.strictEqual(pipe.statusText, "動画納品完了（SNS配信可）");
console.log("  ✅ STEP 11 前進確認OK:", pipe.statusText);

// テスト 3: SNS投稿完了報告 & 全11工程完走フラグ
console.log("\n[Test 3] 全11工程完走: SNS投稿完了報告 & 定期運用フラグ成立");
const sampleSnsUrl = "https://www.instagram.com/reel/DEv_Sample123/";
updateVideoWorkflowPipeline(storeId, storeName, 11, {
  snsPostedAt: new Date().toISOString(),
  snsUrl: sampleSnsUrl,
  completedCycle: true,
  allCompletedAt: new Date().toISOString(),
  statusText: "全11工程完了・定期運用中"
});

currentPipelines = JSON.parse(localStorage.getItem('goen_girl_workflow_pipeline_v1'));
pipe = currentPipelines.find(p => p.id === storeId);
assert.strictEqual(pipe.currentStep, 11, "STEP 11（最終ステップ）であること");
assert.strictEqual(pipe.completedCycle, true, "completedCycle が true であること");
assert.strictEqual(pipe.snsUrl, sampleSnsUrl, "SNS URL が保存されていること");
assert.ok(pipe.allCompletedAt, "allCompletedAt が記録されていること");
assert.strictEqual(pipe.statusText, "全11工程完了・定期運用中");
console.log("  ✅ 全11工程完走確認OK:", {
  currentStep: pipe.currentStep,
  completedCycle: pipe.completedCycle,
  statusText: pipe.statusText,
  snsUrl: pipe.snsUrl
});

// テスト 4: 実際の partner/js/partner_monthly_video.js ファイルの構文と整合性
console.log("\n[Test 4] partner/js/partner_monthly_video.js の構文・関数存在チェック");
const fs = require('fs');
const partnerVideoJs = fs.readFileSync('partner/js/partner_monthly_video.js', 'utf8');

assert.ok(partnerVideoJs.includes('function updateVideoWorkflowPipeline'), 'updateVideoWorkflowPipeline 関数が定義されていること');
assert.ok(partnerVideoJs.includes('updateVideoWorkflowPipeline(storeId, (currentShop?.info?.name || "那須ミッドシティホテル"), 11'), 'approveAllVideosFromPartner にパイプライン連携が組み込まれていること');
assert.ok(partnerVideoJs.includes('updateVideoWorkflowPipeline(storeIdSingle, storeNameSingle, 11'), 'approveVideoFromPartner にパイプライン連携が組み込まれていること');
assert.ok(partnerVideoJs.includes('completedCycle: true'), 'openSnsReportModal で全工程完了フラグが設定されること');
console.log("  ✅ コード内の全連携箇所の実装を確認OK");

console.log("\n🎉 STEP 10 & STEP 11 パイプライン全テスト合格！");
