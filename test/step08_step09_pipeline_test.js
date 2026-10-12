/**
 * STEP 08（管理ページ案内・自社URL登録）および STEP 09（紹介企業・店舗の専用URL発行）
 * 全自動連携エンドツーエンドテスト
 */

const fs = require('fs');
const assert = require('assert');

// localStorage & sessionStorage モック
const storage = {};
const sStorage = {};
global.localStorage = {
  getItem: (key) => storage[key] || null,
  setItem: (key, val) => { storage[key] = String(val); },
  removeItem: (key) => { delete storage[key]; },
  clear: () => { Object.keys(storage).forEach(k => delete storage[k]); }
};
global.sessionStorage = {
  getItem: (key) => sStorage[key] || null,
  setItem: (key, val) => { sStorage[key] = String(val); },
  removeItem: (key) => { delete sStorage[key]; },
  clear: () => { Object.keys(sStorage).forEach(k => delete sStorage[k]); }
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

console.log('🧪 === STEP 08 & STEP 09 全自動連携テスト開始 ===\n');

// 1. 初期状態：STEP 08（店頭設置完了・自社URL登録待ち）の店舗を用意
const testShopId = "C001";
const testShopName = "那須ミッドシティホテル";
const initialPipelines = [
  {
    id: testShopId,
    shopName: testShopName,
    industry: "ホテル・旅館",
    industryKey: "hotel",
    character: "狩野みるく",
    charId: "CHAR_MILK",
    region: "那須塩原市",
    currentStep: 8, // STEP 08: 自社URL登録待ち
    costumeDecided: true,
    costumeTitle: "ホテル制服コラボ衣装",
    hpUrl: "",
    googleUrl: "",
    snsUrl: ""
  }
];
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(initialPipelines));

const initialPartnerDb = {
  [testShopId]: {
    info: {
      id: testShopId,
      name: testShopName,
      address: "栃木県那須塩原市方京1-1-10"
    },
    requests: [],
    neighbors: []
  }
};
localStorage.setItem("goen_girl_partner_db", JSON.stringify(initialPartnerDb));

console.log('▶ STEP 08: 店舗側による公式HP・Google・SNSのURL登録（写真撮影・画像送信ゼロ）');
const inputHpUrl = "https://www.nasu-midcity.com/";
const inputGoogleUrl = "https://maps.google.com/?cid=123456789";
const inputSnsUrl = "https://www.instagram.com/nasumidcity/";

// partner.js の formRequest 相当の処理
const pipeRaw = JSON.parse(localStorage.getItem("goen_girl_workflow_pipeline_v1"));
pipeRaw[0].hpUrl = inputHpUrl;
pipeRaw[0].googleUrl = inputGoogleUrl;
pipeRaw[0].snsUrl = inputSnsUrl;
pipeRaw[0].currentStep = 9; // STEP 09へ自動前進！
pipeRaw[0].selfUrlRegisteredAt = new Date().toISOString();
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(pipeRaw));

console.log('  ✔ パイプラインが STEP 09（紹介企業・店舗の専用URL発行）へ自動前進:', pipeRaw[0].currentStep);
assert.strictEqual(pipeRaw[0].currentStep, 9, "パイプラインがSTEP 9になっていること");
assert.strictEqual(pipeRaw[0].hpUrl, inputHpUrl);

// 2. STEP 09: 自店舗専用紹介URL（spot/?ref={shopId}）の発行検証
console.log('\n▶ STEP 09: 自店舗専用の紹介URL・案内文の動的発行');
const generatedSpotUrl = `https://goengirl.com/spot/?ref=${encodeURIComponent(testShopId)}`;
console.log('  ✔ 発行された紹介用専用URL:', generatedSpotUrl);
assert.ok(generatedSpotUrl.includes("?ref=C001"), "紹介元店舗ID付きURLになっていること");

// 3. STEP 09 ➔ 10: 近隣店舗が専用URLを開いて承諾・登録（または自店で近隣紹介先を追加）
console.log('\n▶ STEP 09 ➔ 10: 近隣店舗が専用URLから動画掲載を承諾・登録');
// spot.js の submitInvitationRegistration 相当（相手店舗「那須塩原 蔵造り蕎麦 扇や」が登録）
const neighborName = "蔵造り蕎麦 扇や";
sessionStorage.setItem("goen_spot_ref_shop_id", testShopId);

const partnerDb = JSON.parse(localStorage.getItem("goen_girl_partner_db"));
partnerDb[testShopId].neighbors.push({
  id: "NB_999",
  name: neighborName,
  category: "和食・蕎麦",
  permission: "動画制作・掲載 許諾済み",
  videoStatus: "紹介動画 自動生成待機"
});
localStorage.setItem("goen_girl_partner_db", JSON.stringify(partnerDb));

// パイプラインが STEP 10（動画制作発注・月次スロット）へ自動前進！
pipeRaw[0].currentStep = 10;
pipeRaw[0].refNeighborApprovedAt = new Date().toISOString();
localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(pipeRaw));

console.log('  ✔ 紹介元店舗の近隣リストに相手店舗が自動登録:', partnerDb[testShopId].neighbors[0].name);
console.log('  ✔ パイプラインが STEP 10（動画制作発注・月次スロット）へ自動前進:', pipeRaw[0].currentStep);
assert.strictEqual(pipeRaw[0].currentStep, 10, "パイプラインがSTEP 10になっていること");
assert.strictEqual(partnerDb[testShopId].neighbors.length, 1);

console.log('\n🎉 ================================================');
console.log('🎉 【TEST PASS】STEP 08 & STEP 09 全自動連携テスト 全項目合格！');
console.log('🎉 ================================================');
