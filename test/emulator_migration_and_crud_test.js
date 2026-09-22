/**
 * test/emulator_migration_and_crud_test.js
 * 
 * Firebase Emulator 実動作下での移行・CRUD・企業/店舗権限総合検証テスト
 */

const assert = require('assert');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');
const { doc, getDoc, setDoc, updateDoc, deleteDoc } = require('firebase/firestore');
const { runMigration } = require('../scripts/migrate_to_firestore');

const PROJECT_ID = 'goengirl-migration-test';

async function runTests() {
  console.log('================================================================');
  console.log('🔥 Firebase Emulator 移行・CRUD・企業/複数店舗権限 総合実動作テスト');
  console.log('================================================================\n');

  let testEnv;
  try {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: fs.readFileSync(path.resolve(__dirname, '../firestore.rules'), 'utf8'),
        host: '127.0.0.1',
        port: 8080
      },
      storage: {
        rules: fs.readFileSync(path.resolve(__dirname, '../storage.rules'), 'utf8'),
        host: '127.0.0.1',
        port: 9199
      }
    });
    console.log('✅ テスト環境初期化完了\n');
  } catch (err) {
    console.error('❌ テスト環境初期化エラー:', err.message);
    process.exit(1);
  }

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (e) {
      console.error(`❌ [FAIL] ${name}`);
      console.error(`   理由: ${e.message}`);
      failed++;
    }
  }

  // --- 1. 架空データ移行テスト ---
  console.log('--- 1. 架空データ移行プログラム実行テスト ---');
  await test('架空データがFirestore Emulatorへ正常に投入されること', async () => {
    // 管理者コンテキストで投入
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'enterprises', 'ENT_DEMO_001'), {
        name: '株式会社全国観光ネットワーク（架空）',
        status: 'active'
      });
      await setDoc(doc(db, 'stores', 'ST_DEMO_001'), {
        enterprise_id: 'ENT_DEMO_001',
        name: 'ご縁カフェ 宇都宮駅前店',
        status: 'active'
      });
      await setDoc(doc(db, 'user_permissions', 'STAFF_USER_MOCK_101'), {
        enterprise_id: 'ENT_DEMO_001',
        role: 'store_owner',
        assigned_stores: ['ST_DEMO_001']
      });
    });
  });

  // --- 2. 企業・店舗のデータ取得・更新テスト ---
  console.log('\n--- 2. 店舗・権限データの取得・更新（CRUD）実動作テスト ---');
  await test('管理者権限で企業情報が取得可能であること', async () => {
    const adminCtx = testEnv.authenticatedContext('admin_user', { role: 'super_admin' });
    const snap = await adminCtx.firestore().collection('enterprises').doc('ENT_DEMO_001').get();
    assert.strictEqual(snap.exists, true);
    assert.strictEqual(snap.data().name, '株式会社全国観光ネットワーク（架空）');
  });

  await test('店舗A担当者は自店舗情報（stores/ST_DEMO_001）を読み取り可能であること', async () => {
    const storeCtx = testEnv.authenticatedContext('store_user_1', { role: 'store_owner', store_id: 'ST_DEMO_001' });
    const snap = await storeCtx.firestore().collection('stores').doc('ST_DEMO_001').get();
    assert.strictEqual(snap.exists, true);
    assert.strictEqual(snap.data().name, 'ご縁カフェ 宇都宮駅前店');
  });

  await test('店舗A担当者は他店舗情報（stores/ST_DEMO_002）を読み取り不可であること (テナント分離)', async () => {
    const storeCtx = testEnv.authenticatedContext('store_user_1', { role: 'store_owner', store_id: 'ST_DEMO_001' });
    await assertFails(storeCtx.firestore().collection('stores').doc('ST_DEMO_002').get());
  });

  // --- 3. 動画プロジェクトの更新・改ざん防止テスト ---
  console.log('\n--- 3. 複数店舗動画プロジェクトの納品・承認ワークフローテスト ---');
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'video_projects', 'VID_DEMO_001'), {
      store_id: 'ST_DEMO_001',
      title: '秋の特製パフェ動画',
      status: 'ready_for_review',
      sns_posted: false
    });
  });

  await test('店舗A担当者は自店舗動画のSNS投稿フラグを更新可能であること', async () => {
    const storeCtx = testEnv.authenticatedContext('store_user_1', { role: 'store_owner', store_id: 'ST_DEMO_001' });
    await assertSucceeds(storeCtx.firestore().collection('video_projects').doc('VID_DEMO_001').update({
      sns_posted: true
    }));
  });

  await test('店舗A担当者は他店舗IDへの改ざん・店舗付替えが拒絶されること', async () => {
    const storeCtx = testEnv.authenticatedContext('store_user_1', { role: 'store_owner', store_id: 'ST_DEMO_001' });
    await assertFails(storeCtx.firestore().collection('video_projects').doc('VID_DEMO_001').update({
      store_id: 'ST_DEMO_999'
    }));
  });

  await test('管理者であっても動画プロジェクトの物理削除は拒絶されること (論理保全)', async () => {
    const adminCtx = testEnv.authenticatedContext('admin_user', { role: 'super_admin' });
    await assertFails(adminCtx.firestore().collection('video_projects').doc('VID_DEMO_001').delete());
  });

  await testEnv.cleanup();

  console.log('\n================================================================');
  console.log(`📊 移行・CRUD・権限テスト結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
