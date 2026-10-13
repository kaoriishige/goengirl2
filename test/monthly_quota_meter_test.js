const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

// HTML内のメーターコンテナ存在確認
const html = fs.readFileSync(path.join(__dirname, '..', 'partner', 'index.html'), 'utf8');
assert(html.includes('id="partner-monthly-quota-meter-container"'), 'partner-monthly-quota-meter-container が HTML 内に存在すること');

// partner_monthly_video.js のメーター描画関数テスト
const monthlyVideoCode = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_monthly_video.js'), 'utf8');

let renderedHtml = '';
const context = {
  console: console,
  document: {
    getElementById: (id) => {
      if (id === 'partner-monthly-quota-meter-container') {
        return {
          set innerHTML(val) { renderedHtml = val; },
          get innerHTML() { return renderedHtml; }
        };
      }
      return null;
    }
  },
  window: {
    videoStore: {
      getProjects: () => [
        { slot_no: 1, type: 'self', title: '特製フレンチトースト', status: '店舗確認待ち' },
        { slot_no: 2, type: 'self', title: '観光拠点ステイ', status: '店舗確認待ち' },
        { slot_no: 3, type: 'spot', title: '南ヶ丘牧場紹介', target_spot: '南ヶ丘牧場', status: '店舗確認待ち' },
        { slot_no: 4, type: 'spot', title: 'SHOZO CAFE紹介', target_spot: '1988 CAFE SHOZO', status: '店舗確認待ち' }
      ]
    }
  },
  partnerStore: {
    getCurrentShop: () => ({ info: { id: 'C001', name: '那須ミッドシティホテル' } })
  }
};

vm.createContext(context);
vm.runInContext(monthlyVideoCode, context);

assert(typeof context.renderMonthlyQuotaMeter === 'function', 'renderMonthlyQuotaMeter 関数が存在すること');
context.renderMonthlyQuotaMeter();

assert(renderedHtml.includes('動画制作枠メーター'), 'メータータイトルが含まれていること');
assert(renderedHtml.includes('4 / 4枠 使用中'), '4枠使用中と判定されること');
assert(renderedHtml.includes('南ヶ丘牧場'), 'スロット3に南ヶ丘牧場が反映されていること');

console.log('✅ 月4本制作枠メーター単体テスト PASS！');
