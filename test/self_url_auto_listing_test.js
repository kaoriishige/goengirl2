const assert = require('assert');
const fs = require('fs');

const storage = {};
global.localStorage = {
  getItem: k => storage[k] || null,
  setItem: (k, v) => { storage[k] = String(v); },
  removeItem: k => { delete storage[k]; }
};

global.partnerStore = {
  currentShopId: 'C001',
  data: {
    C001: { info: { id: 'C001', name: '那須ミッドシティホテル', industry: 'ホテル・旅館', address: '栃木県那須塩原市方京1-1-10' } }
  },
  getCurrentShop: function() { return this.data[this.currentShopId]; },
  save: function(d) { this.data = d; }
};
global.window = {};

const content = fs.readFileSync('partner/partner.js', 'utf8');
const start = content.indexOf('function syncSelfUrlToNetworkListing');
const end = content.indexOf('window.syncSelfUrlToNetworkListing = syncSelfUrlToNetworkListing;') + 'window.syncSelfUrlToNetworkListing = syncSelfUrlToNetworkListing;'.length;
const fnCode = content.slice(start, end);

eval(fnCode);

// 実行
syncSelfUrlToNetworkListing('C001', '那須ミッドシティホテル', 'https://example.com', 'https://maps.google.com/test', 'https://instagram.com/test');

const spotDb = JSON.parse(storage['goen_spot_portal_db_v1']);
assert(spotDb.spots.length === 1, 'スポット台帳に1件登録されていること');
const spot = spotDb.spots[0];
assert.strictEqual(spot.name, '那須ミッドシティホテル');
assert.strictEqual(spot.official_url, 'https://example.com');
assert.strictEqual(spot.google_maps_url, 'https://maps.google.com/test');
assert.strictEqual(spot.sns_other_url, 'https://instagram.com/test');
assert.strictEqual(spot.category_type, 'PARTNER_STORE');
assert.strictEqual(spot.is_video_ready, true);

// demo ストレージも確認
const demoDb = JSON.parse(storage['goen_partner_self_listing_demo_v1']);
assert.strictEqual(demoDb.profile.name, '那須ミッドシティホテル');
assert.strictEqual(demoDb.profile.official_url, 'https://example.com');

console.log('✅ 自店URL依頼 ➔ 紹介先企業リストへの自動登録テスト PASS！');
