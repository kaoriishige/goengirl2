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
assert(!goenManagerJs.includes('admin-direct-send-email'), 'goen_network_manager.js から直接メール送信欄が削除されていること');

// 4. partner/js/partner_goen_network.js の検証
const partnerGoenJs = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_goen_network.js'), 'utf8');
assert(partnerGoenJs.includes('color: #e11d48'), 'partner_goen_network.js にピンク文字スタイルが含まれていること');
assert(!partnerGoenJs.includes('partner-direct-send-email'), 'partner_goen_network.js から直接メール送信欄が削除されていること');

// 5. 写真素材機能（詳細モーダルおよび登録済み一覧カード）の検証
assert(html.includes('施設・店舗の写真素材'), 'admin/index.html に写真素材セクションが含まれていること');
assert(html.includes('handleSpotPhotoUpload'), 'admin/index.html に写真アップロード関数が含まれていること');
assert(html.includes('handleSpotPhotoDelete'), 'admin/index.html に写真削除関数が含まれていること');
assert(goenManagerJs.includes('施設・店舗の写真素材'), 'goen_network_manager.js に写真素材セクションが含まれていること');
assert(goenManagerJs.includes('画像が登録されていません'), 'goen_network_manager.js に未登録案内が含まれていること');

console.log('✅ 運営＆提携店舗「近隣店舗の新規登録・動画許可（ピンク文字案内＆例文コピー機能＆写真素材管理）」テスト ALL PASS！');
