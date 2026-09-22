/**
 * scripts/migrate_to_firestore.js
 * 
 * 既存JSON/SQLiteデータ構造からFirestoreへの移行プログラム（ローカル検証・架空データ対応版）
 * 
 * ※本番実データ・個人情報の外部送信は行わず、架空データまたはサニタイズされたデータのみを
 *   Firestore Emulator に対して安全にインポート・検証します。
 */

const fs = require('fs');
const path = require('path');
const { initializeApp } = require('firebase/app');
const { 
  getFirestore, 
  connectFirestoreEmulator, 
  doc, 
  setDoc, 
  getDoc, 
  updateDoc, 
  collection, 
  getDocs 
} = require('firebase/firestore');

// エミュレーター設定
const FIRESTORE_PORT = process.env.FIRESTORE_EMULATOR_PORT || 8080;
const PROJECT_ID = 'goengirl-test';

// サニタイズされた架空テストデータ生成
function generateMockMigrationData() {
  return {
    enterprises: [
      {
        id: 'ENT_DEMO_001',
        name: '株式会社全国観光ネットワーク（架空）',
        corporate_number: '1234567890123',
        billing_plan: 'enterprise_growth',
        status: 'active',
        created_at: new Date().toISOString()
      }
    ],
    stores: [
      {
        id: 'ST_DEMO_001',
        enterprise_id: 'ENT_DEMO_001',
        name: 'ご縁カフェ 宇都宮駅前店（架空テスト）',
        prefecture: '栃木県',
        city: '宇都宮市',
        latitude: 36.5591,
        longitude: 139.8984,
        checkin_radius_meters: 50,
        character_id: 'char_chika',
        status: 'active'
      },
      {
        id: 'ST_DEMO_002',
        enterprise_id: 'ENT_DEMO_001',
        name: 'ご縁スイーツ 那須高原店（架空テスト）',
        prefecture: '栃木県',
        city: '那須町',
        latitude: 37.0012,
        longitude: 140.0123,
        checkin_radius_meters: 50,
        character_id: 'char_tsutsuji',
        status: 'active'
      }
    ],
    permissions: [
      {
        uid: 'STAFF_USER_MOCK_101',
        enterprise_id: 'ENT_DEMO_001',
        role: 'store_owner',
        assigned_stores: ['ST_DEMO_001'],
        permissions: ['video:upload', 'checkin:view']
      },
      {
        uid: 'ENTERPRISE_ADMIN_MOCK_001',
        enterprise_id: 'ENT_DEMO_001',
        role: 'enterprise_admin',
        is_all_stores: true,
        assigned_stores: ['ST_DEMO_001', 'ST_DEMO_002'],
        permissions: ['video:approve', 'video:upload', 'analytics:read', 'billing:read']
      }
    ],
    video_projects: [
      {
        id: 'VID_DEMO_202609_001',
        store_id: 'ST_DEMO_001',
        enterprise_id: 'ENT_DEMO_001',
        title: '秋の特製ご縁パフェ PRショート動画',
        status: 'ready_for_review',
        target_month: '2026-09',
        generation_mode: 'ai_automated',
        created_at: new Date().toISOString()
      }
    ]
  };
}

async function runMigration(isDryRun = false) {
  console.log('📦 Firestore移行プログラム開始 (架空テストデータ)...');
  console.log(`📡 対象Firestore Emulator: 127.0.0.1:${FIRESTORE_PORT} (Project: ${PROJECT_ID})`);

  const mockData = generateMockMigrationData();

  if (isDryRun) {
    console.log('🔍 [DRY-RUN] 生成された移行レコード数:');
    console.log(`  - 企業: ${mockData.enterprises.length} 件`);
    console.log(`  - 店舗: ${mockData.stores.length} 件`);
    console.log(`  - 権限: ${mockData.permissions.length} 件`);
    console.log(`  - 動画プロジェクト: ${mockData.video_projects.length} 件`);
    return { success: true, dryRun: true };
  }

  const app = initializeApp({ projectId: PROJECT_ID });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', parseInt(FIRESTORE_PORT));

  // 1. 企業インポート
  for (const ent of mockData.enterprises) {
    await setDoc(doc(db, 'enterprises', ent.id), ent);
    console.log(`  ✅ 企業登録: enterprises/${ent.id}`);
  }

  // 2. 店舗インポート
  for (const store of mockData.stores) {
    await setDoc(doc(db, 'stores', store.id), store);
    console.log(`  ✅ 店舗登録: stores/${store.id}`);
  }

  // 3. 権限インポート (Custom Claims 1KB制約を回避するDBベース権限)
  for (const perm of mockData.permissions) {
    await setDoc(doc(db, 'user_permissions', perm.uid), perm);
    console.log(`  ✅ 権限登録: user_permissions/${perm.uid} (Role: ${perm.role})`);
  }

  // 4. 動画プロジェクトインポート
  for (const vid of mockData.video_projects) {
    await setDoc(doc(db, 'video_projects', vid.id), vid);
    console.log(`  ✅ 動画案件登録: video_projects/${vid.id}`);
  }

  // 5. 整合性検証 (取得テスト)
  console.log('🔍 移行データの整合性検証を実行中...');
  const storeSnap = await getDoc(doc(db, 'stores', 'ST_DEMO_001'));
  if (!storeSnap.exists() || storeSnap.data().enterprise_id !== 'ENT_DEMO_001') {
    throw new Error('店舗データの整合性検証に失敗しました');
  }

  const permSnap = await getDoc(doc(db, 'user_permissions', 'ENTERPRISE_ADMIN_MOCK_001'));
  if (!permSnap.exists() || !permSnap.data().assigned_stores.includes('ST_DEMO_002')) {
    throw new Error('権限データの整合性検証に失敗しました');
  }

  console.log('🎉 移行データの整合性検証に成功しました！');
  return { success: true, count: mockData.enterprises.length + mockData.stores.length + mockData.permissions.length + mockData.video_projects.length };
}

if (require.main === module) {
  runMigration(false)
    .then(res => {
      console.log('移行完了:', res);
      process.exit(0);
    })
    .catch(err => {
      console.error('移行エラー:', err);
      process.exit(1);
    });
}

module.exports = { generateMockMigrationData, runMigration };
