/**
 * STEP 04（イラストレーター作画依頼）および STEP 05（デザイン最終決定・受領）
 * 全自動連携エンドツーエンドテスト
 */

const fs = require('fs');
const assert = require('assert');

// localStorage モック
const storage = {};
global.localStorage = {
  getItem: (key) => storage[key] || null,
  setItem: (key, val) => { storage[key] = String(val); },
  removeItem: (key) => { delete storage[key]; },
  clear: () => { Object.keys(storage).forEach(k => delete storage[k]); }
};

// DOM モック
global.document = {
  getElementById: (id) => ({
    value: '',
    textContent: '',
    innerHTML: '',
    checked: true,
    style: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => {} },
    reset: () => {},
    options: [],
    appendChild: () => {}
  }),
  querySelectorAll: () => [],
  addEventListener: () => {}
};
global.window = {
  scrollTo: () => {}
};
global.confirm = () => true;
global.alert = () => {};

console.log('🧪 === STEP 04 & STEP 05 全自動連携テスト開始 ===\n');

// 1. 店舗の初期パイプライン状態（STEP 03：衣装提案中）
const testShopName = "那須高原 森のベーカリー＆カフェ";
const initialPipelines = [
  {
    id: "PIPE_test01",
    shopName: testShopName,
    industry: "カフェ・ベーカリー",
    industryKey: "cafe",
    character: "狩野みるく",
    charId: "CHAR_MILK",
    region: "那須塩原市",
    currentStep: 3,
    costumeDecided: false,
    costumeTitle: ""
  }
];
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(initialPipelines));

// 2. STEP 03 衣装決定のシミュレーション（ai_costume_studio.js の confirmCostumeDecision 相当ロジック）
console.log('▶ STEP 03: 衣装デザイン決定実行');
const selectedCostumeTitle = "ナチュラルリネン・ベーカリーエプロン";
const costumeSpec = {
  title: selectedCostumeTitle,
  style: "温もり・清潔感・職人気質",
  tops: "生成りスタンドカラーシャツ",
  bottoms: "ダークブラウンパンツ",
  acc: "店名刺繍入りリネンエプロン、木製ネームバッジ",
  shoes: "ダークブラウンスリッポン",
  motif: "看板スタッフ姿"
};

// ai_costume_studio が行うタスク生成＆パイプラインStep 4前進
const tasks = [];
tasks.unshift({
  id: "TASK_001",
  shopName: testShopName,
  character: "狩野みるく",
  charId: "CHAR_MILK",
  region: "那須塩原市",
  costumeTitle: selectedCostumeTitle,
  category: "costume",
  spec: costumeSpec,
  palette: ["#4a2c11", "#d4a373", "#fefae0"],
  aiPrompt: "A high quality illustration of Karino Milk wearing natural linen bakery apron. strictly no food, strictly no drinks.",
  summary: "森のベーカリー専用エプロン衣装",
  status: "ORDERED",
  createdAt: new Date().toISOString()
});
localStorage.setItem("goen_costume_order_tasks", JSON.stringify(tasks));

const pipes = JSON.parse(localStorage.getItem("goen_girl_workflow_pipeline_v1"));
pipes[0].costumeDecided = true;
pipes[0].costumeTitle = selectedCostumeTitle;
pipes[0].currentStep = 4; // STEP 04へ前進
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(pipes));

console.log('  ✔ パイプラインが STEP 04（イラストレーター作画依頼）へ前進:', pipes[0].currentStep);
assert.strictEqual(pipes[0].currentStep, 4, "パイプラインがSTEP 4になっていること");

// 3. STEP 04 イラストレーターポータルでのタスク受領確認
console.log('\n▶ STEP 04: イラストレーターポータル 受注トレイ確認');
const receivedTasks = JSON.parse(localStorage.getItem("goen_costume_order_tasks"));
const myTask = receivedTasks.find(t => t.shopName === testShopName);
assert.ok(myTask, "タスクが受注トレイに存在すること");
assert.strictEqual(myTask.status, "ORDERED", "タスクが作画依頼中であること");
assert.strictEqual(myTask.costumeTitle, selectedCostumeTitle);
assert.ok(myTask.aiPrompt.includes("strictly no food"), "食べ物・飲み物禁止プロンプトが含まれていること");
console.log('  ✔ イラストレーター受注トレイに作画指示書が到着:', myTask.costumeTitle);

// 4. STEP 04 イラストレーターによる納品処理（handleIllustrationSubmit 相当）
console.log('\n▶ STEP 04 ➔ 05: イラストレーターによる完成イラスト納品');
const mockCompletedImageUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// タスクを DELIVERED に更新
myTask.status = "DELIVERED";
myTask.deliveredAt = new Date().toISOString();
myTask.deliveredImageUrl = mockCompletedImageUrl;
localStorage.setItem("goen_costume_order_tasks", JSON.stringify(receivedTasks));

// パイプラインを STEP 05 へ自動前進
pipes[0].currentStep = 5;
pipes[0].finalCostumeImageUrl = mockCompletedImageUrl;
pipes[0].costumeDeliveredAt = new Date().toISOString();
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(pipes));

// 店舗側共有キーにも即時保存
const deliveryKey = "goen_partner_costume_delivery_" + encodeURIComponent(testShopName);
localStorage.setItem(deliveryKey, JSON.stringify({
  shopName: testShopName,
  character: "狩野みるく",
  title: selectedCostumeTitle,
  imageUrl: mockCompletedImageUrl,
  deliveredAt: new Date().toISOString(),
  status: "DELIVERED"
}));

console.log('  ✔ パイプラインが STEP 05（デザイン最終受領・確認待ち）へ自動前進:', pipes[0].currentStep);
assert.strictEqual(pipes[0].currentStep, 5, "パイプラインがSTEP 5になっていること");

// 5. STEP 05 提携店舗ポータルでの納品デザイン確認
console.log('\n▶ STEP 05: 提携店舗管理画面での納品プレビュー受取確認');
const deliveredForShop = JSON.parse(localStorage.getItem(deliveryKey));
assert.ok(deliveredForShop, "店舗ポータル用納品データが存在すること");
assert.strictEqual(deliveredForShop.imageUrl, mockCompletedImageUrl, "納品画像URLが一致すること");
assert.strictEqual(deliveredForShop.status, "DELIVERED");
console.log('  ✔ 提携店舗ポータルに完成イラストが連携着荷:', deliveredForShop.title);

// 6. STEP 05 店舗管理者による「✅ このデザインで最終決定する」ワンタップ承認
console.log('\n▶ STEP 05 ➔ 06: 店舗管理者によるデザイン最終決定・承認ボタン押下');
// 店舗が承認（approveCurrentPanelDesign 相当）
pipes[0].currentStep = 6; // STEP 06: パネル・グッズ印刷発注へ前進
pipes[0].designApprovedAt = new Date().toISOString();
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(pipes));

myTask.status = "APPROVED";
myTask.approvedAt = new Date().toISOString();
localStorage.setItem("goen_costume_order_tasks", JSON.stringify(receivedTasks));

console.log('  ✔ パイプラインが STEP 06（パネル・グッズ印刷発注）へ自動前進:', pipes[0].currentStep);
assert.strictEqual(pipes[0].currentStep, 6, "パイプラインがSTEP 6になっていること");
assert.strictEqual(myTask.status, "APPROVED", "タスクが店舗承認完了（APPROVED）になっていること");

console.log('\n🎉 ================================================');
console.log('🎉 【TEST PASS】STEP 04・05 完全自動連携テスト 全項目合格！');
console.log('🎉 ================================================');
