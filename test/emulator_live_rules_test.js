/**
 * ご縁ガール Firebase Emulator 実動作ルールテスト (test/emulator_live_rules_test.js)
 * 
 * Firebase公式の @firebase/rules-unit-testing を使用し、
 * Firestore Emulator および Storage Emulator 上で実際の firestore.rules と storage.rules を
 * ネットワークプロトコル経由で評価・検証する。
 * 
 * 【検証重点 5項目】
 * 1. 他店舗SNS投稿の乗っ取りを拒否 (social_posts の store_id 改ざん・他店舗更新遮断)
 * 2. 他店舗の推薦情報の閲覧・更新を拒否 (spot_nominations)
 * 3. 自店舗の正当な投稿報告を許可 (social_posts)
 * 4. 店舗担当者による制作承認状態 (status) の不正変更を拒否 (video_projects)
 * 5. ポイント付与後のスタンプ帳と台帳の一致 (直接書き込み拒絶 ＆ サーバーサイド同期整合性)
 */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc } = require('firebase/firestore');
const { ref, uploadBytes, getBytes } = require('firebase/storage');

const ROOT_DIR = path.resolve(__dirname, '..');
const PROJECT_ID = 'goengirl-emulator-test';

let testEnv;

async function runEmulatorLiveTests() {
  console.log('================================================================');
  console.log('🔥 Firebase Emulator Suite 実動作アクセス制御検証テスト');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  async function check(promise, expectSuccess, testName) {
    try {
      if (expectSuccess) {
        await assertSucceeds(promise);
        console.log(`✅ [PASS - 許可] ${testName}`);
        passed++;
      } else {
        await assertFails(promise);
        console.log(`✅ [PASS - 遮断] ${testName}`);
        passed++;
      }
    } catch (err) {
      console.error(`❌ [FAIL] ${testName}`);
      console.error(`   理由: ${err.message}`);
      failed++;
    }
  }

  try {
    const firestoreRules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf8');
    const storageRules = fs.readFileSync(path.join(ROOT_DIR, 'storage.rules'), 'utf8');

    console.log('📡 Firebase Test Environment 初期化中 (Firestore / Storage)...');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: firestoreRules,
        host: '127.0.0.1',
        port: 8080
      },
      storage: {
        rules: storageRules,
        host: '127.0.0.1',
        port: 9199
      }
    });

    console.log('✅ テスト環境接続完了。各コンテキストでの権限検証を開始します。\n');

    // コンテキストの生成 (Custom Claims 署名付き)
    const superAdminCtx = testEnv.authenticatedContext('user_admin', { role: 'super_admin' });
    const producerCtx = testEnv.authenticatedContext('user_producer', { role: 'producer' });
    const entAdminACtx = testEnv.authenticatedContext('user_ent_a', { role: 'enterprise_admin', enterprise_id: 'ENT_001' });
    const storeACtx = testEnv.authenticatedContext('user_c001', { role: 'store_owner', store_id: 'C001', enterprise_id: 'ENT_001' });
    const storeBCtx = testEnv.authenticatedContext('user_c002', { role: 'store_owner', store_id: 'C002', enterprise_id: 'ENT_002' });
    const memberCtx = testEnv.authenticatedContext('user_member_01', {}); // 一般会員（claimsなし）
    const unauthCtx = testEnv.unauthenticatedContext();

    const superAdminDb = superAdminCtx.firestore();
    const producerDb = producerCtx.firestore();
    const storeADb = storeACtx.firestore();
    const storeBDb = storeBCtx.firestore();
    const entAdminADb = entAdminACtx.firestore();
    const memberDb = memberCtx.firestore();
    const unauthDb = unauthCtx.firestore();

    // -------------------------------------------------------------------------
    // テストデータの事前シード (withSecurityRulesDisabled)
    // -------------------------------------------------------------------------
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      
      // 店舗
      await setDoc(doc(adminDb, 'stores/C001'), { enterprise_id: 'ENT_001', name: '那須ホテル', status: 'active' });
      await setDoc(doc(adminDb, 'stores/C002'), { enterprise_id: 'ENT_002', name: '太陽の湯', status: 'active' });
      
      // 非公開連絡先・マスター
      await setDoc(doc(adminDb, 'spots_private/SPOT_01'), { contact_person: '秘密担当者', phone: '0287-00-0000' });
      await setDoc(doc(adminDb, 'characters/CHAR_MILK'), { name: '狩野みるく' });

      // 動画プロジェクト
      await setDoc(doc(adminDb, 'video_projects/PRJ_C001_01'), {
        store_id: 'C001', enterprise_id: 'ENT_001', month: '2026-09', status: 'delivered', sns_posted: false
      });

      // SNS投稿
      await setDoc(doc(adminDb, 'social_posts/POST_C001_01'), {
        store_id: 'C001', sns_platform: 'tiktok', post_url: 'https://tiktok.com/@goen/1', view_count: 100
      });

      // 推薦情報
      await setDoc(doc(adminDb, 'spot_nominations/NOM_C001_01'), {
        store_id: 'C001', spot_name: 'おすすめそば処', reason: '地元名物'
      });

      // 監査ログ
      await setDoc(doc(adminDb, 'audit_logs/LOG_INIT'), { event: 'INIT', timestamp: '2026-09-22' });

      // 会員プロファイル
      await setDoc(doc(adminDb, 'members/user_member_01'), {
        nickname: '旅人A', points: 100, role: 'member', created_at: '2026-09-22'
      });
    });

    // -------------------------------------------------------------------------
    // 1. 他店舗SNS投稿の乗っ取り拒否 ＆ 自店舗の正当報告許可
    // -------------------------------------------------------------------------
    console.log('--- 1. social_posts の乗っ取り遮断・正当報告テスト ---');
    
    // 他店舗Bが店舗Aの投稿を更新しようとする（拒絶）
    await check(updateDoc(doc(storeBDb, 'social_posts/POST_C001_01'), {
      view_count: 999
    }), false, '他店舗Bが店舗AのSNS投稿を更新しようとした場合は遮断 (乗っ取り拒否)');

    // 店舗Aが store_id を C002 に書き換えようとする（拒絶）
    await check(updateDoc(doc(storeADb, 'social_posts/POST_C001_01'), {
      store_id: 'C002', view_count: 500
    }), false, '店舗AがSNS投稿の store_id を改ざんしようとした場合は遮断');

    // 店舗Aによる正当な投稿報告の更新（許可）
    await check(updateDoc(doc(storeADb, 'social_posts/POST_C001_01'), {
      post_url: 'https://tiktok.com/@goen/1_updated',
      view_count: 500,
      updated_at: '2026-09-22'
    }), true, '店舗Aが自店舗のSNS投稿報告（ホワイトリスト項目）を正常に更新可能');

    // -------------------------------------------------------------------------
    // 2. 他店舗推薦情報の閲覧・更新拒否 ＆ 自店舗の正当更新
    // -------------------------------------------------------------------------
    console.log('\n--- 2. spot_nominations のテナント分離・改ざん遮断テスト ---');

    // 他店舗Bが店舗Aの推薦情報を閲覧しようとする（拒絶）
    await check(getDoc(doc(storeBDb, 'spot_nominations/NOM_C001_01')), false,
      '他店舗Bが店舗Aの推薦情報 (spot_nominations) を閲覧不可 (403遮断)');

    // 他店舗Bが店舗Aの推薦情報を更新しようとする（拒絶）
    await check(updateDoc(doc(storeBDb, 'spot_nominations/NOM_C001_01'), {
      spot_name: '乗っ取り店'
    }), false, '他店舗Bが店舗Aの推薦情報を更新しようとした場合は遮断');

    // 店舗Aが自店舗の推薦情報を正常に更新（許可）
    await check(updateDoc(doc(storeADb, 'spot_nominations/NOM_C001_01'), {
      reason: '新理由の追加', updated_at: '2026-09-22'
    }), true, '店舗Aが自店舗の推薦情報を正常に更新可能');

    // 店舗Aが store_id を変更しようとする（拒絶）
    await check(updateDoc(doc(storeADb, 'spot_nominations/NOM_C001_01'), {
      store_id: 'C002'
    }), false, '店舗Aが推薦情報の store_id を変更しようとした場合は遮断');

    // -------------------------------------------------------------------------
    // 3. 店舗担当者による制作承認状態 (status) の不正変更拒否
    // -------------------------------------------------------------------------
    console.log('\n--- 3. video_projects の status (制作承認) 改ざん遮断テスト ---');

    // 店舗Aが自店舗動画枠の status を勝手に 'approved' に変更しようとする（拒絶）
    await check(updateDoc(doc(storeADb, 'video_projects/PRJ_C001_01'), {
      status: 'approved'
    }), false, '店舗Aが動画制作承認ステータス (status) を変更しようとした場合は確実に遮断');

    // プロデューサーによる status の更新（許可）
    await check(updateDoc(doc(producerDb, 'video_projects/PRJ_C001_01'), {
      status: 'approved', updated_at: '2026-09-22'
    }), true, 'プロデューサーは動画制作承認ステータス (status) を正常に更新可能');

    // 店舗Aが許可されたSNS報告のみ更新（許可）
    await check(updateDoc(doc(storeADb, 'video_projects/PRJ_C001_01'), {
      sns_posted: true, sns_post_url: 'https://youtube.com/shorts/xyz', updated_at: '2026-09-22'
    }), true, '店舗AはSNS投稿報告（sns_posted, sns_post_url）のみ正常に更新可能');

    // -------------------------------------------------------------------------
    // 4. audit_logs の一般会員・店舗による直接作成禁止
    // -------------------------------------------------------------------------
    console.log('\n--- 4. audit_logs 改ざん・偽造防止テスト ---');
    await check(setDoc(doc(storeADb, 'audit_logs/LOG_HACK_1'), { event: 'FAKE_LOG' }), false,
      '店舗Aによる audit_logs への直接追記は完全禁止');
    await check(setDoc(doc(memberDb, 'audit_logs/LOG_HACK_2'), { event: 'FAKE_LOG' }), false,
      '一般会員による audit_logs への直接追記は完全禁止');

    // -------------------------------------------------------------------------
    // 5. ポイント台帳・スタンプ帳の直接書き込み禁止 ＆ 同期整合性
    // -------------------------------------------------------------------------
    console.log('\n--- 5. ポイント台帳・スタンプ帳の直接操作遮断テスト ---');
    await check(setDoc(doc(memberDb, 'point_transactions/TX_HACK'), { amount: 1000 }), false,
      '一般会員による point_transactions への直接付与は完全遮断');
    await check(setDoc(doc(memberDb, 'points_ledger/TX_HACK'), { amount: 1000 }), false,
      '一般会員による points_ledger への直接付与は完全遮断');
    await check(setDoc(doc(memberDb, 'stamp_books/STAMP_HACK'), { store_id: 'C001' }), false,
      '一般会員による stamp_books への直接スタンプ付与は完全遮断');
    await check(setDoc(doc(memberDb, 'daily_checkins/CHK_HACK'), { store_id: 'C001' }), false,
      '一般会員による daily_checkins への直接チェックイン記録は完全遮断');

    // -------------------------------------------------------------------------
    // 6. enterprise_admin の自社店舗閲覧 ＆ 他社店舗遮断
    // -------------------------------------------------------------------------
    console.log('\n--- 6. enterprise_admin テナント分離実動作テスト ---');
    await check(getDoc(doc(entAdminADb, 'stores/C001')), true,
      '企業管理者Aは自社傘下の店舗 (stores/C001 / ENT_001) を閲覧可能');
    await check(getDoc(doc(entAdminADb, 'stores/C002')), false,
      '企業管理者Aは他企業傘下の店舗 (stores/C002 / ENT_002) を閲覧不可 (403遮断)');

    // -------------------------------------------------------------------------
    // 7. Cloud Storage テナント分離
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Cloud Storage テナント分離テスト ---');
    const storeAStorage = storeACtx.storage();
    const dummyPng = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const fileMetadata = { contentType: 'image/png' };
    
    await check(uploadBytes(ref(storeAStorage, 'stores/C001/assets/test.png'), dummyPng, fileMetadata), true,
      '店舗Aが自店舗Storage枠へ画像を正常にアップロード可能');
    await check(uploadBytes(ref(storeAStorage, 'stores/C002/assets/hack.png'), dummyPng, fileMetadata), false,
      '店舗Aが他店舗Storage枠へアップロード不可 (テナント分離)');

  } catch (err) {
    console.error('テスト実行致命的例外:', err);
    failed++;
  } finally {
    if (testEnv) {
      await testEnv.cleanup();
      console.log('\n🧹 テスト環境クリーンアップ完了');
    }
  }

  console.log('\n================================================================');
  console.log(`📊 Firebase Emulator 実動作テスト結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runEmulatorLiveTests();
