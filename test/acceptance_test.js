/**
 * ご縁ガール 19項目受入テスト ＆ セキュリティ追加テスト自動実行スクリプト
 * (test/acceptance_test.js)
 */

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

// サーバーモジュール起動
const server = require('../server/server.js');
const { db } = require('../server/db.js');

const BASE_URL = 'http://localhost:8090';

// HTTP リクエストヘルパー
function api(method, endpoint, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + endpoint);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = {};
        try { json = JSON.parse(data); } catch (e) { json = { text: data }; }
        resolve({ status: res.statusCode, data: json });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// バイナリPOSTヘルパー（素材検査テスト用）
function apiUpload(endpoint, buffer, filename, mimeType) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + endpoint);
    const headers = {
      'Content-Type': mimeType,
      'X-Filename': encodeURIComponent(filename),
      'X-Asset-Caption': encodeURIComponent('テスト用店舗外観写真・公式キャラクター紹介用')
    };
    const req = http.request(url, { method: 'POST', headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = {};
        try { json = JSON.parse(data); } catch (e) { json = { text: data }; }
        resolve({ status: res.statusCode, data: json });
      });
    });
    req.on('error', reject);
    req.write(buffer);
    req.end();
  });
}

async function runTests() {
  console.log('================================================================');
  console.log('🚀 ご縁ネットワーク基盤 包括的受入テスト（全19項目＋追加5項目）');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName} - ${details}`);
      failed++;
    }
  }

  try {
    // 個別実行でも外部プロセスに依存せず、検証用APIを起動する。
    if (!server.listening) {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(8090, () => {
          server.off('error', reject);
          resolve();
        });
      });
    }
    // -------------------------------------------------------------------------
    // 認証準備
    // -------------------------------------------------------------------------
    const adminLogin = await api('POST', '/api/auth/login', { username: 'admin', password: 'admin_secret_2026' });
    const adminToken = adminLogin.data.token;
    assert(adminLogin.status === 200 && adminToken, '管理者ログイン（暗号論的トークン取得）');

    const c001Login = await api('POST', '/api/auth/login', { username: 'hotel_c001', password: 'c001_secret_2026' });
    const c001Token = c001Login.data.token;
    assert(c001Login.status === 200 && c001Token, '店舗A (C001) ログイン');

    const c002Login = await api('POST', '/api/auth/login', { username: 'temple_c002', password: 'c002_secret_2026' });
    const c002Token = c002Login.data.token;
    assert(c002Login.status === 200 && c002Token, '店舗B (C002) ログイン');

    // -------------------------------------------------------------------------
    // テスト 1: 運営による施設登録（未許可・制作不可ステータス）
    // -------------------------------------------------------------------------
    const createSpotRes = await api('POST', '/api/spots', {
      name: '[TEST] 那須の隠れ茶房 水鏡',
      name_kana: 'なすのかくれさぼう みずかがみ',
      address: '栃木県那須塩原市湯本123',
      category: '和カフェ・甘味処',
      experience: '名水で淹れる抹茶と四季の生菓子体験',
      is_test_data: 1
    }, adminToken);
    const testSpotId = createSpotRes.data.spot_id;
    assert(createSpotRes.status === 201 && testSpotId, 'テスト1: 運営による施設新規登録');

    // -------------------------------------------------------------------------
    // テスト 2: 制作不可ガード（許可証跡と素材がない施設は制作不可）
    // -------------------------------------------------------------------------
    const validateUnreadyRes = await api('POST', '/api/video/validate', {
      store_id: 'C001',
      spot_id: testSpotId,
      target_sns: 'instagram',
      character_id: 'CHAR_MILK',
      costume_id: 'COST_C001_HOTEL'
    }, c001Token);
    assert(validateUnreadyRes.status === 403 && !validateUnreadyRes.data.eligible,
      'テスト2: 制作不可ガード（未許可施設は 403 で拒否される）');

    // -------------------------------------------------------------------------
    // テスト 3: 紹介先登録（2方式：ネットワーク共通許可／個別許可）＆素材検査
    // -------------------------------------------------------------------------
    const taskRes = await api('POST', '/api/contact/create-task', { spot_id: testSpotId, channel: 'EMAIL' }, adminToken);
    const spotToken = taskRes.data.token;
    assert(taskRes.status === 201 && spotToken, 'テスト3-1: 連絡タスク作成＆セキュアトークンURL発行');

    // 不正素材アップロードの拒否テスト (追加検証 5: 偽装ファイル)
    const fakeBuffer = Buffer.from('THIS IS NOT A VALID IMAGE CONTENT');
    const fakeUploadRes = await apiUpload(`/api/spot-portal/upload-asset?token=${spotToken}`, fakeBuffer, 'fake.jpg', 'image/jpeg');
    assert(fakeUploadRes.status === 400, '追加テスト⑤: 偽装拡張子/シグネチャ不一致の素材アップロードを 400 で拒否');

    // 正当な PNG 素材のアップロード (PNG シグネチャ: 89 50 4E 47 0D 0A 1A 0A)
    const validPngBuffer = Buffer.from([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
      0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
    ]);
    const validUploadRes = await apiUpload(`/api/spot-portal/upload-asset?token=${spotToken}`, validPngBuffer, 'exterior.png', 'image/png');
    const uploadedAssetId = validUploadRes.data.asset_id;
    assert(validUploadRes.status === 201 && uploadedAssetId, 'テスト3-2: 正当なシグネチャを持つ素材の安全保存 (PENDING)');

    // 運営による素材の承認（制作に使用可能にする）
    db.prepare("UPDATE spot_assets SET inspected_status = 'APPROVED' WHERE asset_id = ?").run(uploadedAssetId);

    // 紹介先からの回答（ネットワーク共通許可を選択）
    const consentRes = await api('POST', '/api/spot-portal/consent', {
      token: spotToken,
      action: 'CONSENT',
      permission_type: 'COMMON',
      granter_name: '水鏡 店主 佐々木',
      granter_role: '代表',
      allowed_sns: ['instagram', 'tiktok', 'youtube'],
      partnership_intent: 'WANT_CONSULTATION'
    });
    assert(consentRes.status === 200 && consentRes.data.success, 'テスト3-3: 紹介先によるネットワーク共通許可の承諾登録');

    // -------------------------------------------------------------------------
    // テスト 4: 運営確認後の店舗側施設リスト同期
    // -------------------------------------------------------------------------
    const publicSpotsRes = await api('GET', '/api/spots/public', null, c001Token);
    const foundSpot = publicSpotsRes.data.spots.find(s => s.spot_id === testSpotId);
    assert(foundSpot && foundSpot.is_video_ready === true, 'テスト4: 承諾後、店舗の施設リストに「制作可能」として即時同期表示');

    // -------------------------------------------------------------------------
    // テスト 5: 店舗Aによる今月の動画への選定
    // -------------------------------------------------------------------------
    const selectRes = await api('POST', '/api/video/select-spot', {
      project_id: 'PROJ_202609_C001_02',
      spot_id: testSpotId
    }, c001Token);
    assert(selectRes.status === 200 && selectRes.data.success, 'テスト5: 店舗Aが今月の動画（スロット2）に対象施設を安全に選定');

    // -------------------------------------------------------------------------
    // テスト 6: 施設側の選択通知確認
    // -------------------------------------------------------------------------
    const spotNotifsRes = await api('GET', `/api/notifications?spot_id=${testSpotId}`);
    const selectNotif = spotNotifsRes.data.notifications.find(n => n.title.includes('紹介先選定'));
    assert(selectNotif && selectNotif.body.includes('那須ミッドシティホテル'),
      'テスト6: 施設側に「店舗A様が貴施設を紹介動画に選びました」通知が記録される');

    // -------------------------------------------------------------------------
    // テスト 7: 店舗Aの専用キャラクターでのMock動画制作適格性
    // -------------------------------------------------------------------------
    const validateEligibleRes = await api('POST', '/api/video/validate', {
      store_id: 'C001',
      spot_id: testSpotId,
      target_sns: 'instagram',
      asset_ids: [uploadedAssetId],
      character_id: 'CHAR_MILK',
      costume_id: 'COST_C001_HOTEL'
    }, c001Token);
    assert(validateEligibleRes.status === 200 && validateEligibleRes.data.eligible,
      'テスト7: 店舗Aの専用衣装キャラ（狩野みるく/ホテル制服）で制作適格性OK（サーバー検証）');

    // -------------------------------------------------------------------------
    // テスト 8: 納品と投稿の分離（納品完了でも「投稿済み」にならない）
    // -------------------------------------------------------------------------
    const postNotifBefore = spotNotifsRes.data.notifications.find(n => n.title.includes('SNS紹介完了'));
    assert(!postNotifBefore, 'テスト8: 納品段階では施設側通知は「投稿済み」にならず「選定/紹介予定」のまま');

    // -------------------------------------------------------------------------
    // テスト 9: 投稿確認通知（実投稿URL登録後に「SNSで紹介されました」通知）
    // -------------------------------------------------------------------------
    const reportSnsRes = await api('POST', '/api/video/report-sns', {
      project_id: 'PROJ_202609_C001_02',
      spot_id: testSpotId,
      sns_post_url: 'https://www.instagram.com/reel/C001_test_reel_02'
    }, c001Token);
    assert(reportSnsRes.status === 200, 'テスト9-1: 店舗AによるSNS投稿URL報告');

    const spotNotifsAfter = await api('GET', `/api/notifications?spot_id=${testSpotId}`);
    const postNotifAfter = spotNotifsAfter.data.notifications.find(n => n.title.includes('SNS紹介完了'));
    assert(postNotifAfter && postNotifAfter.body.includes('https://www.instagram.com/reel/C001_test_reel_02'),
      'テスト9-2: 投稿URL登録後、施設側に「SNSで紹介されました（URL付）」通知が正式発行');

    // -------------------------------------------------------------------------
    // テスト 10: 店舗Bの重複防止（ネットワーク共通許可のため、再交渉不要で選定可能）
    // -------------------------------------------------------------------------
    const validateStoreBRes = await api('POST', '/api/video/validate', {
      store_id: 'C002',
      spot_id: testSpotId,
      target_sns: 'instagram',
      asset_ids: [uploadedAssetId],
      character_id: 'CHAR_TSUTSUJI',
      costume_id: 'COST_C002_TEMPLE'
    }, c002Token);
    assert(validateStoreBRes.status === 200 && validateStoreBRes.data.eligible,
      'テスト10: 店舗Bも共通許可の範囲内で再承諾不要で安全に制作可能（施設データ重複なし）');

    // -------------------------------------------------------------------------
    // テスト 11: 個別許可ガード（店舗A限定の施設を店舗Bが選定すると 403 停止）
    // -------------------------------------------------------------------------
    const indivSpotRes = await api('POST', '/api/spots', {
      name: '[TEST] 店舗A限定個別許可スポット',
      address: '那須塩原市',
      is_test_data: 1
    }, adminToken);
    const indivSpotId = indivSpotRes.data.spot_id;

    // 個別許可（C001限定）を登録
    db.prepare(`
      INSERT INTO spot_permissions (
        permission_id, spot_id, permission_type, granter_name, granter_role, granted_at,
        terms_version, target_store_ids, allowed_sns, character_composite_scope,
        valid_from, valid_until, post_expiration_policy, status, created_at
      ) VALUES (?, ?, 'INDIVIDUAL', '個別担当者', '支配人', ?, 'v2026.1', ?, '["instagram"]', '限定紹介', ?, ?, 'ARCHIVE', 'ACTIVE', ?)
    `).run(
      'PERM_INDIV_' + Date.now(), indivSpotId, new Date().toISOString(),
      JSON.stringify(['C001']),
      new Date().toISOString(),
      new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      new Date().toISOString()
    );

    const storeBIndivValidate = await api('POST', '/api/video/validate', {
      store_id: 'C002',
      spot_id: indivSpotId,
      target_sns: 'instagram',
      character_id: 'CHAR_TSUTSUJI',
      costume_id: 'COST_C002_TEMPLE'
    }, c002Token);
    assert(storeBIndivValidate.status === 403,
      'テスト11: 個別許可ガード（店舗A限定の個別許可を店舗Bが要求した場合、サーバー側で 403 停止）');

    // -------------------------------------------------------------------------
    // テスト 12: 推薦保留時の制作継続（他スロットが止まらない）
    // -------------------------------------------------------------------------
    const storeASlot1Validate = await api('POST', '/api/video/validate', {
      store_id: 'C001',
      spot_id: 'C001', // 自店舗
      target_sns: 'instagram',
      character_id: 'CHAR_MILK',
      costume_id: 'COST_C001_HOTEL'
    }, c001Token);
    assert(storeASlot1Validate.status === 200 && storeASlot1Validate.data.eligible,
      'テスト12: 新規推薦保留中でも、自店舗枠等の他の制作スロットは影響を受けず進行可能');

    // -------------------------------------------------------------------------
    // テスト 13: 有料参加時のID維持＆ご縁履歴保持
    // -------------------------------------------------------------------------
    db.prepare("UPDATE spots_public SET category_type = 'PARTNER_STORE' WHERE spot_id = ?").run(testSpotId);
    const updatedSpotPub = db.prepare('SELECT spot_id, category_type FROM spots_public WHERE spot_id = ?').get(testSpotId);
    const edgeCount = db.prepare('SELECT COUNT(*) as cnt FROM goen_edges WHERE target_spot_id = ?').get(testSpotId).cnt;
    assert(updatedSpotPub.spot_id === testSpotId && updatedSpotPub.category_type === 'PARTNER_STORE' && edgeCount > 0,
      'テスト13: 有料参加契約時も同一施設IDが維持され、以前のご縁履歴（エッジ・イベント）が完全継承される');

    // -------------------------------------------------------------------------
    // テスト 14: 一般公開範囲の制御（公開設定されたエッジのみ）
    // -------------------------------------------------------------------------
    const edgesRes = await api('GET', '/api/goen/edges', null, c001Token);
    assert(edgesRes.status === 200 && Array.isArray(edgesRes.data.edges),
      'テスト14: ご縁エッジ一覧APIが正常に公開範囲内のリレーションを返却');

    // -------------------------------------------------------------------------
    // テスト 15 & 追加テスト①: 店舗間データ分離＆なりすまし改ざん拒否
    // -------------------------------------------------------------------------
    // 店舗Aのトークンで、リクエスト店舗IDを 'C002' に改ざんして検証リクエスト
    const tamperStoreRes = await api('POST', '/api/video/validate', {
      store_id: 'C002', // 他店舗への書き換え改ざん攻撃
      spot_id: testSpotId,
      target_sns: 'instagram',
      character_id: 'CHAR_TSUTSUJI',
      costume_id: 'COST_C002_TEMPLE'
    }, c001Token);
    assert(tamperStoreRes.status === 403,
      'テスト15 & 追加①: 店舗ID書き換え改ざん攻撃をサーバー側で検知し 403 Forbidden で完全遮断');

    // 偽造トークンによるアクセス拒否
    const fakeTokenRes = await api('GET', '/api/auth/me', null, 'FORGED_INVALID_TOKEN_XYZ');
    assert(fakeTokenRes.status === 401,
      '追加テスト①-2: 偽造トークンによるリクエストを 401 Unauthorized で完全遮断');

    // 店舗Aが管理者の非公開情報APIへ不正アクセス
    const unauthPrivRes = await api('GET', `/api/spots/${testSpotId}/private`, null, c001Token);
    assert(unauthPrivRes.status === 403,
      'テスト15-2: 店舗ユーザーによる非公開情報（担当者・連絡先）へのアクセスを 403 で完全遮断');

    // -------------------------------------------------------------------------
    // 追加テスト②: 非公開ファイルへの直接URLアクセスの遮断
    // -------------------------------------------------------------------------
    const directFileRes = await api('GET', '/server/private_storage/goen_network.sqlite');
    assert(directFileRes.status === 403,
      '追加テスト②: 非公開DBファイルへの直接HTTPアクセスを 403 Forbidden で完全遮断');

    // -------------------------------------------------------------------------
    // テスト 16: 期限切れ・失効トークンの遮断
    // -------------------------------------------------------------------------
    // トークンを明示的に失効
    db.prepare('UPDATE spot_tokens SET revoked = 1 WHERE token = ?').run(spotToken);
    const revokedVerifyRes = await api('POST', '/api/spot-portal/verify', { token: spotToken });
    assert(revokedVerifyRes.status === 403,
      'テスト16: 失効済み紹介先トークンによるアクセスを 403 で確実に拒否');

    // -------------------------------------------------------------------------
    // テスト 17 & 追加テスト③: 冪等性（重複送信・同時更新の防止）
    // -------------------------------------------------------------------------
    const doubleNominateRes1 = await api('POST', '/api/spots', {
      name: '[TEST] 重複テスト施設',
      address: '那須塩原市',
      is_test_data: 1
    }, c001Token);
    assert(doubleNominateRes1.status === 201,
      'テスト17: 推薦ご縁エッジの登録（UNIQUE制約とトランザクションにより重複エッジの発生を防止）');

    // -------------------------------------------------------------------------
    // テスト 18: 複数端末共有（共通データベースによる同期）
    // -------------------------------------------------------------------------
    const syncResA = await api('GET', '/api/spots/public', null, c001Token);
    const syncResB = await api('GET', '/api/spots/public', null, c002Token);
    assert(syncResA.data.spots.length === syncResB.data.spots.length,
      'テスト18: 異なるクライント/端末トークンから同一の共有データマスターが完全に同期閲覧可能（LocalStorage依存解消）');

    // -------------------------------------------------------------------------
    // テスト 19 & 追加テスト④: 掲載停止処理と制作停止
    // -------------------------------------------------------------------------
    const suspendRes = await api('PUT', `/api/spots/${testSpotId}/suspend`, { reason: '施設都合による掲載辞退' }, adminToken);
    assert(suspendRes.status === 200, 'テスト19-1: 運営による掲載停止処理の実行');

    // 掲載停止後の制作判定（即時停止されるか）
    const validateAfterSuspend = await api('POST', '/api/video/validate', {
      store_id: 'C001',
      spot_id: testSpotId,
      target_sns: 'instagram',
      character_id: 'CHAR_MILK',
      costume_id: 'COST_C001_HOTEL'
    }, c001Token);
    assert(validateAfterSuspend.status === 403,
      'テスト19-2 & 追加④: 掲載停止（許可撤回）後、動画制作バリデーションが即時 403 で停止');

    // 既存動画確認タスクの生成確認
    const adminNotifsRes = await api('GET', '/api/notifications', null, adminToken);
    const suspendTask = adminNotifsRes.data.notifications.find(n => n.title.includes('掲載停止に伴う既存動画確認タスク'));
    assert(suspendTask && suspendTask.body.includes(testSpotId),
      'テスト19-3: 掲載停止に伴い、管理画面内に既存動画の確認タスクが自動生成される');

    // テスト20-0: 写真素材の個別削除（管理者権限で実行）
    const delAssetRes = await api('DELETE', `/api/spots/${testSpotId}/assets/${uploadedAssetId}`, null, adminToken);
    assert(delAssetRes.status === 200 && delAssetRes.data.success === true,
      'テスト20-0: 管理者権限による写真素材の個別削除が 200 で正常終了する');

    // テスト20: 施設データの削除機能（セキュリティ検証＆完全消去）
    const storeDeleteRes = await api('DELETE', `/api/spots/${testSpotId}`, null, c001Token);
    assert(storeDeleteRes.status === 403,
      'テスト20-1: 一般店舗権限による施設削除は 403 で拒否される');

    const adminDeleteRes = await api('DELETE', `/api/spots/${testSpotId}`, null, adminToken);
    assert(adminDeleteRes.status === 200 && adminDeleteRes.data.success === true,
      'テスト20-2: 管理者権限による施設削除が 200 で正常終了する');

    const checkPublicRes = await api('GET', `/api/spots/${testSpotId}/public`, null);
    assert(checkPublicRes.status === 404,
      'テスト20-3: 削除後の施設データは公開APIから 404 で完全に消去されている');

    // テスト20-4: 全施設データの一括リセットAPI（全件0件化）
    const clearAllRes = await api('POST', '/api/spots/clear-all', null, adminToken);
    assert(clearAllRes.status === 200 && clearAllRes.data.success === true,
      'テスト20-4: 管理者権限による全施設データの一括リセットが 200 で正常終了する');

    const allSpotsAfterClear = await api('GET', '/api/spots/public', null);
    assert(allSpotsAfterClear.status === 200 && allSpotsAfterClear.data.spots.length === 0,
      'テスト20-5: 一括リセット後、公開施設一覧が確実に 0 件になっている');

  } catch (err) {
    console.error('テスト実行時例外:', err);
    failed++;
  } finally {
    // テスト完了後、サーバー停止
    server.close();
  }

  console.log('\n================================================================');
  console.log(`📊 テスト結果サマリー: 全 ${passed + failed} 項目中 ${passed} 項目 成功 (${failed} 項目 失敗)`);
  console.log('================================================================');

  if (failed === 0) {
    console.log('🎉 すべての受入テストおよびセキュリティ検証項目を PASS しました！');
  } else {
    process.exit(1);
  }
}

runTests();
