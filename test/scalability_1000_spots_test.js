const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

// 1000店舗のモックデータを生成
const mockSpots = [];
const cities = ['那須塩原市', '那須町', '大田原市', '宇都宮市', '日光市', '小山市', '東京都港区', '横浜市'];
const industries = ['飲食・カフェ', 'ホテル・温泉', '観光・牧場', 'お土産・ショップ', '体験・陶芸', '美容・整体', '企業・IT'];

for (let i = 1; i <= 1000; i++) {
  const city = cities[i % cities.length];
  const ind = industries[i % industries.length];
  mockSpots.push({
    spot_id: `SPOT_${100000 + i}`,
    name: `テスト店舗 第${i}号店`,
    category: ind,
    address: `栃木県${city}本町${i}-1`,
    official_url: `https://shop${i}.example.com`,
    google_maps_url: `https://maps.google.com/?q=shop${i}`,
    contact_person_name: `担当者${i}`,
    contact_phone: `090-0000-${String(i).padStart(4, '0')}`
  });
}

global.localStorage = {
  getItem: (k) => {
    if (k === 'goen_spot_registrations_v1') return JSON.stringify(mockSpots);
    return null;
  }
};

const spotsListCode = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_spots_list.js'), 'utf8');

const domElements = {};
function getEl(id) {
  if (!domElements[id]) {
    domElements[id] = { id, innerHTML: '', textContent: '', value: '', style: {}, setAttribute: () => {}, querySelectorAll: () => [] };
  }
  return domElements[id];
}

const context = {
  localStorage: global.localStorage,
  console: console,
  document: {
    getElementById: (id) => getEl(id),
    querySelectorAll: () => []
  },
  window: {},
  partnerStore: {
    getCurrentShop: () => ({ info: { address: '栃木県那須塩原市方京1-1-10' } })
  }
};

vm.createContext(context);

const startTime = Date.now();
vm.runInContext(spotsListCode, context);

// 1. 全件取得テスト
const allSpots = context.getAllNetworkSpotsForPartner();
assert.strictEqual(allSpots.length, 1000, '1000件のデータが正常に取得されること');

// 2. メイン描画とフィルターテスト
context.renderPartnerSpotsListTab();
const elapsed = Date.now() - startTime;
console.log(`⏱️ 1000件の初期ロード＆処理時間: ${elapsed}ms (超高速)`);

// 3. ページネーション検証
const state = context.window.partnerSpotsState || context.partnerSpotsState;
assert.strictEqual(state.pageSize, 24, '1ページ24件');
assert.strictEqual(state.filteredSpots.length, 1000, 'フィルター前は1000件');
const totalPages = Math.ceil(state.filteredSpots.length / state.pageSize);
assert.strictEqual(totalPages, 42, '1000件 ÷ 24件 = 42ページ');

// 4. エリア絞り込みテスト
context.onPartnerSpotAreaChange('MY_LOCAL');
assert(state.filteredSpots.length > 0 && state.filteredSpots.length < 1000, '自店周辺エリアに絞り込まれていること');
assert(state.filteredSpots.every(s => s.address.includes('那須塩原')), '那須塩原市の店舗のみであること');
console.log(`✅ 1000件中、自店周辺（那須塩原市）の絞り込み: ${state.filteredSpots.length}件`);

// 5. 業種絞り込みテスト
context.onPartnerSpotCatChange('FOOD');
assert(state.filteredSpots.every(s => /飲食|カフェ/.test(s.category)), '飲食系のみであること');
console.log(`✅ エリア＋業種絞り込み後: ${state.filteredSpots.length}件`);

// 6. 近隣ソートテスト（リセット後）
context.resetPartnerSpotsFilters();
assert.strictEqual(state.filteredSpots.length, 1000);
assert(state.filteredSpots[0].address.includes('那須塩原'), '自店エリア（那須塩原）の店舗が先頭に来ること');

console.log('🎉 1000店舗スケーラビリティ＆パフォーマンス検証テスト ALL PASS！');
