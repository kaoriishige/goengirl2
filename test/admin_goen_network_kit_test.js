const fs = require('fs');
const path = require('path');
const assert = require('assert');

// 1. admin/index.html の検証
const html = fs.readFileSync(path.join(__dirname, '..', 'admin', 'index.html'), 'utf8');
assert(html.includes('近隣店舗の新規登録・動画許可'), 'admin/index.html のサイドバーに 近隣店舗の新規登録・動画許可 があること');

// 2. admin/admin.js の検証
const adminJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'admin.js'), 'utf8');
assert(adminJs.includes('近隣店舗の新規登録・動画許可'), 'admin/admin.js のタイトルに 近隣店舗の新規登録・動画許可 があること');

// 3. admin/js/goen_network_manager.js の検証
const goenManagerJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'js', 'goen_network_manager.js'), 'utf8');
assert(goenManagerJs.includes('近隣店舗の新規登録・動画制作の許可をとる'), 'goen_network_manager.js に送信キットタイトルが含まれていること');
assert(goenManagerJs.includes('openNewSpotModal()'), '新規登録モーダル起動ボタンが含まれていること');
assert(goenManagerJs.includes('copyAdminNetworkInvitationUrl'), 'URLコピー関数が含まれていること');
assert(goenManagerJs.includes('copyAdminNetworkInvitationEmail'), 'メールコピー関数が含まれていること');
assert(goenManagerJs.includes('color: #e11d48'), 'goen_network_manager.js にピンク文字スタイルが含まれていること');
assert(goenManagerJs.includes('admin-direct-send-email'), 'goen_network_manager.js に簡単メール送信の宛先入力欄があること');
assert(goenManagerJs.includes('sendAdminDirectInvitationEmail'), 'goen_network_manager.js に直接メール送信関数があること');

// 4. partner/js/partner_goen_network.js の検証
const partnerGoenJs = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_goen_network.js'), 'utf8');
assert(partnerGoenJs.includes('color: #e11d48'), 'partner_goen_network.js にピンク文字スタイルが含まれていること');
assert(partnerGoenJs.includes('partner-direct-send-email'), 'partner_goen_network.js に簡単メール送信の宛先入力欄があること');
assert(partnerGoenJs.includes('sendPartnerDirectInvitationEmail'), 'partner_goen_network.js に直接メール送信関数があること');

console.log('✅ 運営＆提携店舗「近隣店舗の新規登録・動画許可（ピンク文字＆簡単メール送信）」テスト ALL PASS！');
