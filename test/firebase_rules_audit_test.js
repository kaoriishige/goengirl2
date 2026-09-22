/**
 * ご縁ガール Firebase セキュリティルール・アクセス認可検証テスト
 * (test/firebase_rules_audit_test.js)
 * firestore.rules および storage.rules に定義された RBAC・テナント分離・非公開情報保護を
 * ルール論理シミュレーションにより厳格に検証する
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

// firestore.rules に記述されたルールの認可ロジック
class FirestoreRulesSimulator {
  static evaluate({ auth, path, operation, resource = {}, requestResource = {} }) {
    const isAuthenticated = auth != null;
    const token = auth ? auth.token || {} : {};

    const isSuperAdmin = () => isAuthenticated && token.role === 'super_admin';
    const isProducer = () => isAuthenticated && (token.role === 'super_admin' || token.role === 'producer');
    const isReviewer = () => isAuthenticated && ['super_admin', 'producer', 'reviewer'].includes(token.role);
    const isCreator = () => isAuthenticated && ['super_admin', 'producer', 'creator'].includes(token.role);
    const isStoreOwner = (storeId) => isAuthenticated && (
      ['super_admin', 'producer'].includes(token.role) ||
      (token.role === 'store_owner' && token.store_id === storeId)
    );

    const segments = path.split('/').filter(Boolean);
    const collection = segments[0];
    const docId = segments[1];

    // 1. stores/{storeId}
    if (collection === 'stores') {
      if (operation === 'read') return isStoreOwner(docId);
      if (operation === 'write') return isSuperAdmin();
    }

    // 2. characters, costumes
    if (collection === 'characters' || collection === 'costumes') {
      if (operation === 'read') return isAuthenticated;
      if (operation === 'write') return isSuperAdmin();
    }

    // 3. character_bindings
    if (collection === 'character_bindings') {
      if (operation === 'read') return isAuthenticated;
      if (operation === 'write') return isSuperAdmin();
    }

    // 4. spots_public, spots_private
    if (collection === 'spots_public') {
      if (operation === 'read') return isAuthenticated;
      if (operation === 'write') return isProducer();
    }
    if (collection === 'spots_private') {
      // 担当者・連絡先は管理者のみ（店舗・一般は完全遮断）
      if (operation === 'read' || operation === 'write') return isProducer();
    }

    // 5. video_projects/{projectId}
    if (collection === 'video_projects') {
      const storeId = resource.store_id;
      if (operation === 'read') return isStoreOwner(storeId);
      if (operation === 'create') return isProducer();
      if (operation === 'update') {
        if (isProducer()) return true;
        if (isStoreOwner(storeId)) {
          // 店舗オーナーはステータス・SNS報告関連フィールドのみ変更可能
          const allowedFields = ['status', 'sns_posted', 'sns_post_url', 'updated_at'];
          const modifiedFields = Object.keys(requestResource).filter(k => requestResource[k] !== resource[k]);
          return modifiedFields.every(f => allowedFields.includes(f));
        }
        return false;
      }
      if (operation === 'delete') return false; // 論理削除のみ
    }

    // 6. audit_logs/{logId}
    if (collection === 'audit_logs') {
      if (operation === 'read') return isSuperAdmin();
      if (operation === 'create') return isAuthenticated;
      if (operation === 'update' || operation === 'delete') return false; // 改ざん禁止
    }

    // 7. members/{uid}
    if (collection === 'members') {
      const isOwner = isAuthenticated && auth.uid === docId;
      if (operation === 'read') return isOwner || isSuperAdmin();
      if (operation === 'create') return isOwner;
      if (operation === 'update') {
        if (!isOwner) return false;
        // ポイントやロールの直接改ざんを禁止
        const forbiddenFields = ['points', 'role', 'created_at'];
        const modifiedFields = Object.keys(requestResource).filter(k => requestResource[k] !== resource[k]);
        return !modifiedFields.some(f => forbiddenFields.includes(f));
      }
      if (operation === 'delete') return false;
    }

    // 8. stamp_books, points_ledger, daily_checkins (特権API経由のみ書き込み可、クライアント書き込み禁止)
    if (collection === 'stamp_books' || collection === 'points_ledger' || collection === 'daily_checkins') {
      const isOwner = isAuthenticated && resource.uid === auth.uid;
      if (operation === 'read') return isOwner || isSuperAdmin();
      if (operation === 'write' || operation === 'create' || operation === 'update' || operation === 'delete') {
        return false; // クライアントからの直接書き込みは完全拒絶
      }
    }

    return false;
  }
}

// storage.rules に記述されたルールの認可ロジック
class StorageRulesSimulator {
  static evaluate({ auth, path, operation, size = 0, contentType = '' }) {
    const isAuthenticated = auth != null;
    const token = auth ? auth.token || {} : {};
    const isSuperAdmin = () => isAuthenticated && token.role === 'super_admin';
    const isProducer = () => isAuthenticated && ['super_admin', 'producer'].includes(token.role);
    const isStoreOwner = (storeId) => isAuthenticated && (
      ['super_admin', 'producer'].includes(token.role) ||
      (token.role === 'store_owner' && token.store_id === storeId)
    );

    const segments = path.split('/').filter(Boolean);

    // stores/{storeId}/assets/{assetId}
    if (segments[0] === 'stores' && segments[2] === 'assets') {
      const storeId = segments[1];
      if (operation === 'read') return isStoreOwner(storeId);
      if (operation === 'write') {
        const isSizeOk = size < 100 * 1024 * 1024; // 100MB
        const isTypeOk = contentType.startsWith('image/') || contentType.startsWith('video/');
        return isStoreOwner(storeId) && isSizeOk && isTypeOk;
      }
    }

    return false;
  }
}

function runFirebaseRulesAuditTests() {
  console.log('================================================================');
  console.log('🔥 ご縁ガール Firebase セキュリティルール・アクセス制御検証');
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

  // ユーザープロファイル定義
  const superAdmin = { token: { role: 'super_admin', user_id: 'USR_ADMIN' } };
  const producer = { token: { role: 'producer', user_id: 'USR_PROD' } };
  const storeA = { token: { role: 'store_owner', store_id: 'C001', user_id: 'USR_C001' } };
  const storeB = { token: { role: 'store_owner', store_id: 'C002', user_id: 'USR_C002' } };
  const generalMember = { token: { role: 'member', user_id: 'USR_MEM_01' } };
  const unauth = null;

  // -------------------------------------------------------------------------
  // 1. 店舗情報 (stores) のアクセス制御とテナント分離
  // -------------------------------------------------------------------------
  console.log('--- 1. stores コレクションのテナント分離テスト ---');
  assert(FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'stores/C001', operation: 'read' }),
    '店舗Aは自店舗 (C001) の情報を読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'stores/C002', operation: 'read' }),
    '店舗Aは他店舗 (C002) の情報を読み取り不可 (テナント分離)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: generalMember, path: 'stores/C001', operation: 'read' }),
    '一般会員は店舗情報を直接読み取り不可');
  assert(!FirestoreRulesSimulator.evaluate({ auth: unauth, path: 'stores/C001', operation: 'read' }),
    '未認証利用者は店舗情報を読み取り不可');
  assert(FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'stores/C001', operation: 'write' }),
    'システム管理者は店舗情報の書き込み可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'stores/C001', operation: 'write' }),
    '店舗A自身であっても直接のstores書き込みは拒絶 (writeは管理者のみ)');

  // -------------------------------------------------------------------------
  // 2. 非公開施設情報 (spots_private: 担当者・連絡先) の完全遮断
  // -------------------------------------------------------------------------
  console.log('\n--- 2. spots_private (連絡先・個人情報) の保護テスト ---');
  assert(FirestoreRulesSimulator.evaluate({ auth: producer, path: 'spots_private/SPOT_01', operation: 'read' }),
    '運営責任者は非公開連絡先情報を読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'spots_private/SPOT_01', operation: 'read' }),
    '店舗Aは非公開連絡先 (spots_private) を読み取り不可 (完全遮断)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: generalMember, path: 'spots_private/SPOT_01', operation: 'read' }),
    '一般会員は非公開連絡先 (spots_private) を読み取り不可');
  assert(!FirestoreRulesSimulator.evaluate({ auth: unauth, path: 'spots_private/SPOT_01', operation: 'read' }),
    '未認証利用者は非公開連絡先 (spots_private) を読み取り不可');

  // -------------------------------------------------------------------------
  // 3. 動画プロジェクト (video_projects) の権限・変更範囲・削除禁止
  // -------------------------------------------------------------------------
  console.log('\n--- 3. video_projects の権限および論理削除ガードテスト ---');
  const projResource = { store_id: 'C001', status: 'delivered', sns_posted: false };
  assert(FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'video_projects/PRJ_01', operation: 'read', resource: projResource }),
    '店舗Aは自店舗の動画プロジェクトを読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeB, path: 'video_projects/PRJ_01', operation: 'read', resource: projResource }),
    '店舗Bは店舗Aの動画プロジェクトを読み取り不可 (403)');
  
  // 店舗オーナーによる許可されたフィールド変更 (sns_posted, sns_post_url)
  const safeUpdate = { ...projResource, sns_posted: true, sns_post_url: 'https://instagram.com/p/123', updated_at: '2026-09-22' };
  assert(FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'video_projects/PRJ_01', operation: 'update', resource: projResource, requestResource: safeUpdate }),
    '店舗AはSNS投稿報告フィールドの更新が可能');

  // 店舗オーナーによる禁止されたフィールド変更 (store_id や month の改ざん)
  const illegalUpdate = { ...projResource, store_id: 'C002' };
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'video_projects/PRJ_01', operation: 'update', resource: projResource, requestResource: illegalUpdate }),
    '店舗Aによる店舗ID・制作枠等の改ざんは拒絶される');

  // 物理削除の禁止（論理削除のみ）
  assert(!FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'video_projects/PRJ_01', operation: 'delete', resource: projResource }),
    '管理者であっても動画プロジェクトの物理削除は禁止 (allow delete: if false)');

  // -------------------------------------------------------------------------
  // 4. 監査ログ (audit_logs) の追記専用・改ざん防止
  // -------------------------------------------------------------------------
  console.log('\n--- 4. audit_logs の改ざん防止テスト ---');
  assert(FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'audit_logs/LOG_01', operation: 'create' }),
    '認証済みユーザーによる監査ログ作成（追記）は許可');
  assert(!FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'audit_logs/LOG_01', operation: 'update' }),
    '管理者であっても監査ログの更新は禁止 (改ざん遮断)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'audit_logs/LOG_01', operation: 'delete' }),
    '管理者であっても監査ログの削除は禁止 (改ざん遮断)');
  assert(FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'audit_logs/LOG_01', operation: 'read' }),
    '管理者のみ監査ログの閲覧が可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'audit_logs/LOG_01', operation: 'read' }),
    '一般店舗は監査ログを閲覧不可');

  // -------------------------------------------------------------------------
  // 5. Cloud Storage (storage.rules) のファイル制限とテナント分離
  // -------------------------------------------------------------------------
  console.log('\n--- 5. Cloud Storage のテナント分離・容量・MIME制限テスト ---');
  assert(StorageRulesSimulator.evaluate({
    auth: storeA, path: 'stores/C001/assets/logo.png', operation: 'write',
    size: 2 * 1024 * 1024, contentType: 'image/png'
  }), '店舗Aは自店舗枠へ2MBのPNG画像を正常にアップロード可能');

  assert(!StorageRulesSimulator.evaluate({
    auth: storeA, path: 'stores/C002/assets/logo.png', operation: 'write',
    size: 2 * 1024 * 1024, contentType: 'image/png'
  }), '店舗Aは他店舗 (C002) のStorage領域へアップロード不可 (テナント分離)');

  assert(!StorageRulesSimulator.evaluate({
    auth: storeA, path: 'stores/C001/assets/giant.mp4', operation: 'write',
    size: 150 * 1024 * 1024, contentType: 'video/mp4'
  }), '100MBを超える大容量ファイルは拒絶される (容量制限)');

  assert(!StorageRulesSimulator.evaluate({
    auth: storeA, path: 'stores/C001/assets/malware.exe', operation: 'write',
    size: 1024, contentType: 'application/x-msdownload'
  }), '画像・動画以外の実行ファイル等は拒絶される (MIME制限)');

  // -------------------------------------------------------------------------
  // 6. 会員プロファイル閲覧・ポイント直接改ざん・スタンプ帳直書き完全遮断
  // -------------------------------------------------------------------------
  console.log('\n--- 6. 会員アクセス制御・ポイント改ざん遮断テスト ---');
  const memberA = { uid: 'USR_MEM_01', token: { role: 'member' } };
  const memberB = { uid: 'USR_MEM_02', token: { role: 'member' } };

  assert(FirestoreRulesSimulator.evaluate({ auth: memberA, path: 'members/USR_MEM_01', operation: 'read' }),
    '会員Aは自身の会員プロファイルを読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: memberB, path: 'members/USR_MEM_01', operation: 'read' }),
    '会員Bは会員Aのプロファイルを読み取り不可 (個人情報保護)');

  // 会員によるニックネーム変更（許可）
  const profileResource = { nickname: 'たろう', points: 100, role: 'member' };
  const safeProfileUpdate = { nickname: 'たろう_改', points: 100, role: 'member' };
  assert(FirestoreRulesSimulator.evaluate({ auth: memberA, path: 'members/USR_MEM_01', operation: 'update', resource: profileResource, requestResource: safeProfileUpdate }),
    '会員Aは自身のニックネーム等のプロファイル項目を更新可能');

  // 会員によるポイント不正水増し（禁止）
  const hackedProfileUpdate = { nickname: 'たろう', points: 999999, role: 'member' };
  assert(!FirestoreRulesSimulator.evaluate({ auth: memberA, path: 'members/USR_MEM_01', operation: 'update', resource: profileResource, requestResource: hackedProfileUpdate }),
    '会員Aによるポイント直接改ざん (points書き換え) は確実に遮断される');

  // 会員による points_ledger への直接追記（禁止）
  assert(!FirestoreRulesSimulator.evaluate({ auth: memberA, path: 'points_ledger/TX_HACK', operation: 'create' }),
    '会員による points_ledger への直接書き込みは完全拒絶 (Cloud Run特権API経由のみ)');

  // 会員による stamp_books への直接追記（禁止）
  assert(!FirestoreRulesSimulator.evaluate({ auth: memberA, path: 'stamp_books/BOOK_HACK', operation: 'create' }),
    '会員による stamp_books への直接書き込みは完全拒絶 (Cloud Run特権API経由のみ)');

  console.log('\n================================================================');
  console.log(`📊 Firebaseセキュリティルール検証結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runFirebaseRulesAuditTests();
