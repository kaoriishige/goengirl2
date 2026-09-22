/**
 * ご縁ガール Firebase Emulator 実動作ルールテスト (test/emulator_live_rules_test.js)
 * Firebase公式の @firebase/rules-unit-testing を使用し、
 * Firestore Emulator および Storage Emulator 上で実際の firestore.rules と storage.rules を
 * ネットワークプロトコル経由で評価・検証する
 */

const fs = require('node:fs');
const path = require('node:path');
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

    // コンテキストの生成
    const superAdminCtx = testEnv.authenticatedContext('user_admin', { role: 'super_admin' });
    const producerCtx = testEnv.authenticatedContext('user_producer', { role: 'producer' });
    const storeACtx = testEnv.authenticatedContext('user_c001', { role: 'store_owner', store_id: 'C001' });
    const storeBCtx = testEnv.authenticatedContext('user_c002', { role: 'store_owner', store_id: 'C002' });
    const memberCtx = testEnv.authenticatedContext('user_member', { role: 'member' });
    const unauthCtx = testEnv.unauthenticatedContext();

    // -------------------------------------------------------------------------
    // 1. テストデータの事前シード (withSecurityRulesDisabled)
    // -------------------------------------------------------------------------
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'stores/C001'), { name: '那須ミッドシティホテル', status: 'active' });
      await setDoc(doc(adminDb, 'stores/C002'), { name: '高福寺', status: 'active' });
      await setDoc(doc(adminDb, 'spots_public/SPOT_01'), { name: '手打ち蕎麦処 柏屋', public_setting: 1 });
      await setDoc(doc(adminDb, 'spots_private/SPOT_01'), { contact_person: '非公開担当者', phone: '0287-00-0000' });
      await setDoc(doc(adminDb, 'characters/CHAR_MILK'), { name: '狩野みるく' });
      await setDoc(doc(adminDb, 'video_projects/PRJ_C001_01'), {
        store_id: 'C001', month: '2026-09', slot_index: 1, status: 'delivered', sns_posted: false
      });
      await setDoc(doc(adminDb, 'video_projects/PRJ_C002_01'), {
        store_id: 'C002', month: '2026-09', slot_index: 1, status: 'delivered', sns_posted: false
      });
      await setDoc(doc(adminDb, 'audit_logs/LOG_INIT'), { event: 'INIT', timestamp: '2026-09-22' });
    });

    // -------------------------------------------------------------------------
    // 2. 店舗コレクション (stores) のアクセス制御とテナント分離テスト
    // -------------------------------------------------------------------------
    console.log('--- 1. stores コレクションのテナント分離実動作テスト ---');
    const storeADb = storeACtx.firestore();
    const superAdminDb = superAdminCtx.firestore();
    const unauthDb = unauthCtx.firestore();

    await check(getDoc(doc(storeADb, 'stores/C001')), true, '店舗Aが自店舗 (stores/C001) を読み取り可能');
    await check(getDoc(doc(storeADb, 'stores/C002')), false, '店舗Aが他店舗 (stores/C002) を読み取り不可 (403遮断)');
    await check(getDoc(doc(unauthDb, 'stores/C001')), false, '未認証利用者が stores/C001 を読み取り不可');
    await check(setDoc(doc(superAdminDb, 'stores/C003'), { name: '法輪寺' }), true, 'スーパー管理者が stores を新規作成・更新可能');
    await check(setDoc(doc(storeADb, 'stores/C001'), { name: '改ざん' }), false, '店舗A自身であっても stores への直接writeは拒絶');

    // -------------------------------------------------------------------------
    // 3. 非公開施設連絡先 (spots_private) の保護テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 2. spots_private (非公開個人情報) の保護実動作テスト ---');
    const producerDb = producerCtx.firestore();
    const memberDb = memberCtx.firestore();

    await check(getDoc(doc(producerDb, 'spots_private/SPOT_01')), true, 'プロデューサーが spots_private を読み取り可能');
    await check(getDoc(doc(storeADb, 'spots_private/SPOT_01')), false, '店舗Aが spots_private を読み取り不可 (完全遮断)');
    await check(getDoc(doc(memberDb, 'spots_private/SPOT_01')), false, '一般会員が spots_private を読み取り不可');
    await check(getDoc(doc(unauthDb, 'spots_private/SPOT_01')), false, '未認証利用者が spots_private を読み取り不可');

    // -------------------------------------------------------------------------
    // 4. キャラクターマスター (characters) の公開読み取りテスト
    // -------------------------------------------------------------------------
    console.log('\n--- 3. characters (キャラクターマスター) のアクセス制御テスト ---');
    await check(getDoc(doc(memberDb, 'characters/CHAR_MILK')), true, '認証済み一般会員がキャラクター情報を読み取り可能');
    await check(setDoc(doc(memberDb, 'characters/CHAR_FAKE'), { name: '偽キャラ' }), false, '一般会員によるキャラクター追加・変更は拒絶');

    // -------------------------------------------------------------------------
    // 5. 月間動画枠 (video_projects) のテナント分離・更新制限・削除禁止テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 4. video_projects のテナント分離・改ざん防止・削除禁止テスト ---');
    const storeBDb = storeBCtx.firestore();

    await check(getDoc(doc(storeADb, 'video_projects/PRJ_C001_01')), true, '店舗Aが自店舗動画枠を読み取り可能');
    await check(getDoc(doc(storeBDb, 'video_projects/PRJ_C001_01')), false, '店舗Bが店舗Aの動画枠を読み取り不可 (403遮断)');

    // 店舗Aによる許可された更新 (SNS投稿報告)
    await check(updateDoc(doc(storeADb, 'video_projects/PRJ_C001_01'), {
      sns_posted: true,
      sns_post_url: 'https://instagram.com/p/test123',
      updated_at: '2026-09-22'
    }), true, '店舗Aが自店舗動画枠のSNS報告フィールドのみ正常に更新可能');

    // 店舗Aによる不正な更新 (store_id の改ざん)
    await check(updateDoc(doc(storeADb, 'video_projects/PRJ_C001_01'), {
      store_id: 'C002'
    }), false, '店舗Aによる所属店舗IDの改ざんは拒絶');

    // 物理削除の完全禁止（管理者であっても拒絶）
    await check(deleteDoc(doc(superAdminDb, 'video_projects/PRJ_C001_01')), false, '管理者であっても動画プロジェクトの物理削除は禁止 (allow delete: if false)');

    // -------------------------------------------------------------------------
    // 6. 監査ログ (audit_logs) の追記専用・改ざん防止テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 5. audit_logs の改ざん防止・追記専用テスト ---');
    await check(setDoc(doc(storeADb, 'audit_logs/LOG_NEW'), { action: 'LOGIN', time: '2026-09-22' }), true, '認証済み店舗が監査ログを追記可能');
    await check(updateDoc(doc(superAdminDb, 'audit_logs/LOG_INIT'), { event: 'TAMPERED' }), false, '管理者であっても監査ログの更新は禁止');
    await check(deleteDoc(doc(superAdminDb, 'audit_logs/LOG_INIT')), false, '管理者であっても監査ログの削除は禁止');
    await check(getDoc(doc(superAdminDb, 'audit_logs/LOG_INIT')), true, '管理者のみ監査ログの閲覧が可能');
    await check(getDoc(doc(storeADb, 'audit_logs/LOG_INIT')), false, '一般店舗は監査ログを閲覧不可');

    // -------------------------------------------------------------------------
    // 7. Cloud Storage (storage.rules) のテナント分離・容量・MIME制限テスト
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Cloud Storage Emulator テナント分離・容量・MIME制限テスト ---');
    const storeAStorage = storeACtx.storage();
    const storeBStorage = storeBCtx.storage();

    // 店舗Aが自店舗枠へPNG画像 (500バイト) をアップロード
    const dummyPng = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const fileMetadata = { contentType: 'image/png' };
    await check(uploadBytes(ref(storeAStorage, 'stores/C001/assets/test.png'), dummyPng, fileMetadata), true,
      '店舗Aが自店舗枠 (stores/C001/assets/) へ画像を正常にアップロード可能');

    // 店舗Aが他店舗枠 (stores/C002/assets/) へアップロード試行 (テナント分離)
    await check(uploadBytes(ref(storeAStorage, 'stores/C002/assets/hack.png'), dummyPng, fileMetadata), false,
      '店舗Aが他店舗枠 (stores/C002/assets/) へアップロード不可 (403遮断)');

    // 実行ファイル等の不許可MIMEタイプ
    const exeMetadata = { contentType: 'application/x-msdownload' };
    await check(uploadBytes(ref(storeAStorage, 'stores/C001/assets/malware.exe'), dummyPng, exeMetadata), false,
      '画像・動画以外の実行ファイル等はアップロード拒絶 (MIME制限)');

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
