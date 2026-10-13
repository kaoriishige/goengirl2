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
assert(goenManagerJs.includes('copyAdminNetworkInvitationLine'), 'LINEコピー関数が含まれていること');

console.log('✅ 運営管理ページ「近隣店舗の新規登録・動画許可」実装テスト ALL PASS！');
