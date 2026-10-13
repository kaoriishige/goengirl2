const fs = require('fs');
const path = require('path');
const assert = require('assert');

// 1. HTML構造の検証
const html = fs.readFileSync(path.join(__dirname, '..', 'partner', 'index.html'), 'utf8');

assert(html.includes('data-tab="partner-spots-list"'), 'ナビゲーションに partner-spots-list が存在すること');
assert(html.includes('id="tab-partner-spots-list"'), 'tab-pane に tab-partner-spots-list が存在すること');
assert(html.includes('src="js/partner_spots_list.js'), 'partner_spots_list.js が script タグで読み込まれていること');
assert(html.includes('switchTab(\'partner-spots-list\')'), '動画依頼フォームから紹介先一覧への誘導ボタンが存在すること');

console.log('✅ 提携店舗管理ポータル HTML構造テスト PASS！');

// 2. モックLocalStorageによるデータ取得＆連携テスト
const mockStorage = {
  goen_spot_registrations_v1: JSON.stringify([
    {
      spot_id: 'SPOT_1791784318863',
      name: 'サクセス研究社',
      category: '提携店舗',
      category_type: 'PARTNER_STORE',
      address: '栃木県那須塩原市大原間西1-1-11 希来里ビル3F',
      official_url: 'https://success-lab.com',
      google_maps_url: 'https://maps.app.goo.gl/success',
      sns_other_url: 'https://instagram.com/success_lab\nhttps://x.com/success_lab',
      private_info: {
        contact_person_name: '山田太郎',
        contact_phone: '0287-00-0000'
      }
    }
  ]),
  goen_spot_portal_db_v1: JSON.stringify({
    spots: [
      {
        id: 'SPOT_002',
        name: '那須高原ミルクファーム',
        industry: '観光・牧場',
        hp_url: 'https://nasu-milk.example.com',
        googleMapUrl: 'https://maps.google.com/?cid=123'
      }
    ]
  })
};

global.localStorage = {
  getItem: (k) => mockStorage[k] || null
};

// スクリプトの読み込みと実行テスト
const spotsListCode = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_spots_list.js'), 'utf8');
const vm = require('vm');
const context = {
  localStorage: global.localStorage,
  console: console,
  document: {
    getElementById: () => ({ innerHTML: '', textContent: '', value: '', style: {} }),
    querySelectorAll: () => []
  },
  window: {}
};
vm.createContext(context);
vm.runInContext(spotsListCode, context);

const spots = context.getAllNetworkSpotsForPartner();
assert(Array.isArray(spots), 'spots should be an array');
assert.strictEqual(spots.length, 2, 'サクセス研究社と那須高原ミルクファームの2件が取得できること');

const successSpot = spots.find(s => s.name === 'サクセス研究社');
assert(successSpot, 'サクセス研究社が存在すること');
assert.strictEqual(successSpot.official_url, 'https://success-lab.com');
assert.strictEqual(successSpot.google_maps_url, 'https://maps.app.goo.gl/success');
assert.strictEqual(successSpot.contact_person_name, '山田太郎');

console.log('✅ 紹介企業・店舗の全DB横断取得テスト PASS！');
console.log('🎉 すべてのテストに合格しました！');
