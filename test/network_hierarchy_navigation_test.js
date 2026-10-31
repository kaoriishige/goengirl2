const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const file = process.argv[2] || path.join(__dirname, '../admin/js/goen_network_manager.js');
const source = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
function extract(name) {
  const start = source.search(new RegExp('(?:async )?function ' + name + '\\('));
  assert(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
const cities = [
  ['栃木県', '宇都宮市'], ['栃木県', '那須塩原市'], ['栃木県', '大田原市'],
  ['栃木県', '日光市'], ['栃木県', '那須郡那須町'],
  ['東京都', '新宿区'], ['東京都', '渋谷区'], ['東京都', '港区'],
  ['東京都', '八王子市'], ['東京都', '立川市']
];
let spots = Array.from({ length: 1000 }, (_, i) => ({
  spot_id: 'SPOT_TEST_' + i, name: '階層テスト店舗_' + i,
  address: cities[i % 10].join('') + '1-2-3', category: '飲食',
  category_type: 'COOPERATIVE_SPOT', assets: [], private_info: {}
}));
const elements = {
  'local-spot-registrations-container': { innerHTML: '' },
  'badge-spot-registrations': { textContent: '' },
  'tab-goen-network': { innerHTML: '' },
  'goen-legacy-flat-list': { hidden: true },
  'goen-spots-tbody': { innerHTML: '' },
  'spots-count-badge': { textContent: '' }
};
const context = {
  window: {}, console,
  document: { getElementById: id => elements[id] || null },
  getLocalSpotRegistrations: () => spots,
  isGoenNetworkDemo: () => false,
  initAdminGoenSenderSelect() {}, updateAdminGoenTemplates() {},
  loadGoenSpotsFromApi() {}, loadNetworkOperations() {}, fetchSpotsFromCloud() {},
  openSpotDetailModal(id) { context.opened = id; }
};
vm.createContext(context);
const state = source.slice(source.indexOf('const JAPAN_PREFECTURES_TREE ='), source.indexOf('// 住所から都道府県', source.indexOf('const JAPAN_PREFECTURES_TREE =')));
vm.runInContext(state + ['escapeHtml', 'extractPrefAndArea', 'selectGoenDrillPref', 'selectGoenDrillArea', 'resetGoenDrilldown', 'renderLocalRegisteredSpotsSection', 'renderGoenNetworkTab', 'renderSpotsTable'].map(extract).join('\n'), context);
const html = () => elements['local-spot-registrations-container'].innerHTML;
const click = (prefix, value) => {
  const handler = [...html().matchAll(/onclick="([^"]+)"/g)].map(x => x[1]).find(x => x.startsWith(prefix + '(') && x.includes("'" + value + "'"));
  assert(handler, 'click handler for ' + value);
  vm.runInContext(handler, context);
};
context.renderGoenNetworkTab();
assert.equal((html().match(/onclick="selectGoenDrillPref\('/g) || []).length, 47);
assert(!html().includes('階層テスト店舗_'));
assert(!html().includes('selectGoenDrillArea('));
assert.match(elements['tab-goen-network'].innerHTML, /id="goen-legacy-flat-list" hidden/);
context.renderSpotsTable(spots);
assert.equal(elements['goen-spots-tbody'].innerHTML, '');
console.log('PASS 1,000 records: initial view contains 47 prefectures and no individual records');
click('selectGoenDrillPref', '栃木県');
assert.equal((html().match(/onclick="selectGoenDrillArea\('/g) || []).length, 5);
assert(!html().includes('階層テスト店舗_'));
assert(!html().includes('全域・すべての地域'));
assert(!html().includes('新宿区'));
click('selectGoenDrillArea', '那須塩原市');
assert.equal((html().match(/data-goen-detail-id="SPOT_TEST_/g) || []).length, 200); // name and detail button per record
assert(html().includes('階層テスト店舗_1'));
assert(!html().includes('階層テスト店舗_0<'));
assert(!html().includes('東京都'));
console.log('PASS clicking prefecture lists its municipalities; municipality reveals only its 100 stores');
click('resetGoenDrilldown', 'pref');
assert(!html().includes('階層テスト店舗_'));
click('resetGoenDrilldown', 'all');
assert.equal((html().match(/onclick="selectGoenDrillPref\('/g) || []).length, 47);
click('selectGoenDrillPref', '東京都');click('selectGoenDrillArea', '新宿区');
context.renderLocalRegisteredSpotsSection();
assert(html().includes('新宿区'));
assert(!html().includes('那須塩原市'));
context.renderGoenNetworkTab();
assert(!html().includes('階層テスト店舗_'));
console.log('PASS back navigation, live rerender and reopening the tab retain the intended hierarchy');
spots = [];
context.renderGoenNetworkTab();
assert.equal((html().match(/onclick="selectGoenDrillPref\('/g) || []).length, 47);
click('selectGoenDrillPref', '沖縄県');
assert(html().includes('まだありません'));
console.log('PASS empty registration data still presents prefectures and an empty municipality state');
