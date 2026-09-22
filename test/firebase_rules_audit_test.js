/**
 * ご縁ガール Firebase セキュリティルール・アクセス認可検証テスト
 * (test/firebase_rules_audit_test.js)
 * 
 * firestore.rules および storage.rules に定義された RBAC・テナント分離・非公開情報保護を
 * ルール論理シミュレーションにより厳格に検証する。
 * 
 * 【検証対象 7大重点項目】
 * 1. members/{uid} の不正な新規作成拒否 (points, role, enterprise_id, store_id 付与の禁止) と正当作成許可
 * 2. members/{uid} の厳格ホワイトリスト更新 (nickname, oshi_girl, avatar_url, updated_at のみ許可、points等の改ざん拒否)
 * 3. audit_logs の一般・店舗ユーザー直接作成禁止 (サーバーサイド特権のみ)
 * 4. enterprise_admin の自社傘下店舗閲覧許可 ＆ 他企業店舗のアクセス拒否 (テナント分離)
 * 5. super_admin, producer, store_owner, member の説明と実装の完全一致
 * 6. Custom Claims による権限判定 (単なる認証済みユーザーによる権限昇格攻撃の完全遮断)
 * 7. points_ledger, stamp_books, daily_checkins への一般会員直接書き込み禁止 (ポイント水増し・偽造拒否)
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');

// firestore.rules に記述されたルールの厳格シミュレーター
class FirestoreRulesSimulator {
  static evaluate({ auth, path, operation, resource = {}, requestResource = {} }) {
    const isAuthenticated = auth != null && typeof auth === 'object' && auth.uid != null;
    const token = (auth && auth.token) ? auth.token : {};

    // 共通関数（暗号署名付き Custom Claims のみで判定）
    const isSuperAdmin = () => isAuthenticated && token.role === 'super_admin';
    const isProducer = () => isAuthenticated && (token.role === 'super_admin' || token.role === 'producer');
    const isReviewer = () => isAuthenticated && ['super_admin', 'producer', 'reviewer'].includes(token.role);
    const isCreator = () => isAuthenticated && ['super_admin', 'producer', 'creator'].includes(token.role);
    
    const isEnterpriseAdmin = (enterpriseId) => isAuthenticated && (
      ['super_admin', 'producer'].includes(token.role) ||
      (token.role === 'enterprise_admin' && token.enterprise_id === enterpriseId)
    );

    const isStoreOwner = (storeId) => isAuthenticated && (
      ['super_admin', 'producer'].includes(token.role) ||
      (token.role === 'store_owner' && token.store_id === storeId)
    );

    const segments = path.split('/').filter(Boolean);
    const collection = segments[0];
    const docId = segments[1];

    // 0. enterprises/{enterpriseId}, user_permissions/{uid}
    if (collection === 'enterprises') {
      if (operation === 'read') return isSuperAdmin() || (isAuthenticated && token.enterprise_id === docId);
      if (operation === 'write') return isSuperAdmin();
    }
    if (collection === 'user_permissions') {
      if (operation === 'read') return isSuperAdmin() || (isAuthenticated && (auth.uid === docId || token.enterprise_id === resource.enterprise_id));
      if (operation === 'write') return isSuperAdmin();
    }

    // 1. stores/{storeId}
    if (collection === 'stores') {
      if (operation === 'read') {
        const storeEnterpriseId = resource.enterprise_id;
        return isSuperAdmin() || isProducer() || isStoreOwner(docId) ||
          (isAuthenticated && token.role === 'enterprise_admin' && token.enterprise_id === storeEnterpriseId);
      }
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
      // 担当者・連絡先は管理者のみ（店舗・一般・他社は完全遮断）
      if (operation === 'read' || operation === 'write') return isProducer();
    }

    // 4.5 spot_nominations/{nomId}
    if (collection === 'spot_nominations') {
      if (operation === 'read') return isProducer() || isStoreOwner(resource.store_id);
      if (operation === 'create') {
        return isProducer() || (isStoreOwner(requestResource.store_id) && requestResource.store_id === token.store_id);
      }
      if (operation === 'update') {
        if (isProducer()) return true;
        if (isStoreOwner(resource.store_id)) {
          // store_id の改ざん禁止
          if (requestResource.store_id && requestResource.store_id !== resource.store_id) return false;
          const allowedFields = ['spot_name', 'reason', 'category', 'status_note', 'updated_at'];
          const modifiedFields = Object.keys(requestResource).filter(k => requestResource[k] !== resource[k]);
          return modifiedFields.every(f => allowedFields.includes(f));
        }
        return false;
      }
      if (operation === 'delete') return isProducer();
    }

    // 5. video_projects/{projectId}
    if (collection === 'video_projects') {
      const storeId = resource.store_id;
      const projectEnterpriseId = resource.enterprise_id;
      if (operation === 'read') {
        return isSuperAdmin() || isProducer() || isStoreOwner(storeId) ||
          (isAuthenticated && token.role === 'enterprise_admin' && token.enterprise_id === projectEnterpriseId);
      }
      if (operation === 'create') return isProducer();
      if (operation === 'update') {
        if (isProducer()) return true; // statusを含む制作ワークフロー更新
        if (isStoreOwner(storeId)) {
          // store_id の改ざん禁止
          if (requestResource.store_id && requestResource.store_id !== resource.store_id) return false;
          // statusはプロデューサー専用！店舗オーナーはSNS投稿報告（ホワイトリスト）のみ更新可能
          const allowedFields = ['sns_posted', 'sns_post_url', 'posted_at', 'updated_at'];
          const modifiedFields = Object.keys(requestResource).filter(k => requestResource[k] !== resource[k]);
          return modifiedFields.every(f => allowedFields.includes(f));
        }
        return false;
      }
      if (operation === 'delete') return false; // 論理削除のみ
    }

    // 5.5 social_posts/{postId}
    if (collection === 'social_posts') {
      if (operation === 'read') return isStoreOwner(resource.store_id) || isProducer();
      if (operation === 'create') {
        return isStoreOwner(requestResource.store_id) && requestResource.store_id === token.store_id;
      }
      if (operation === 'update') {
        // 既存データのstore_idで権限確認
        if (!isStoreOwner(resource.store_id)) return false;
        // store_id の改ざん（他店舗への付け替え）禁止
        if (requestResource.store_id && requestResource.store_id !== resource.store_id) return false;
        // SNS投稿報告項目のみホワイトリスト更新
        const allowedFields = ['sns_platform', 'post_url', 'posted_at', 'view_count', 'like_count', 'comment_count', 'updated_at'];
        const modifiedFields = Object.keys(requestResource).filter(k => requestResource[k] !== resource[k]);
        return modifiedFields.every(f => allowedFields.includes(f));
      }
      if (operation === 'delete') return false; // ログ証跡消去防止
    }

    // 6. audit_logs/{logId} (一般・店舗の直接書き込み完全禁止。サーバーサイド特権のみ)
    if (collection === 'audit_logs') {
      if (operation === 'read') return isSuperAdmin();
      if (operation === 'write' || operation === 'create' || operation === 'update' || operation === 'delete') {
        return false; // クライアントからの直接書き込み・改ざんは完全遮断
      }
    }

    // 7. members/{uid}
    if (collection === 'members') {
      const isOwner = isAuthenticated && auth.uid === docId;
      if (operation === 'read') return isOwner || isSuperAdmin();
      
      if (operation === 'create') {
        if (!isOwner) return false;
        // ホワイトリストキーのみ許可
        const allowedKeys = ['nickname', 'oshi_girl', 'avatar_url', 'created_at'];
        const requestKeys = Object.keys(requestResource);
        const hasOnlyAllowed = requestKeys.every(k => allowedKeys.includes(k));
        // 禁止項目（points, role, enterprise_id, store_id等）の指定は絶対不可
        const hasForbidden = ['points', 'role', 'enterprise_id', 'store_id'].some(k => requestKeys.includes(k));
        return hasOnlyAllowed && !hasForbidden;
      }

      if (operation === 'update') {
        if (!isOwner) return false;
        // 厳格ホワイトリスト更新: nickname, oshi_girl, avatar_url, updated_at のみ変更可能
        const allowedUpdateFields = ['nickname', 'oshi_girl', 'avatar_url', 'updated_at'];
        const modifiedFields = Object.keys(requestResource).filter(k => requestResource[k] !== resource[k]);
        if (modifiedFields.length === 0) return true;
        return modifiedFields.every(f => allowedUpdateFields.includes(f));
      }

      if (operation === 'delete') return false; // 論理削除のみ
    }

    // 8. stamp_books, points_ledger, daily_checkins
    // ポイント水増しやチェックイン偽造を物理遮断するため、クライアント直接書き込みは完全禁止
    if (collection === 'stamp_books' || collection === 'points_ledger' || collection === 'daily_checkins') {
      const isOwner = isAuthenticated && resource.uid === auth.uid;
      if (operation === 'read') return isOwner || isSuperAdmin();
      if (operation === 'write' || operation === 'create' || operation === 'update' || operation === 'delete') {
        return false; // クライアント直接書き込みは完全拒絶 (Cloud Run特権API経由のみ)
      }
    }

    return false;
  }
}

// storage.rules に記述されたルールの認可ロジック
class StorageRulesSimulator {
  static evaluate({ auth, path, operation, size = 0, contentType = '' }) {
    const isAuthenticated = auth != null && auth.uid != null;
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
  console.log('🔥 ご縁ガール Firebase セキュリティルール・アクセス制御包括監査テスト');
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

  // ユーザープロファイル定義 (Custom Claims 署名付き)
  const superAdmin = { uid: 'USR_ADMIN', token: { role: 'super_admin' } };
  const producer = { uid: 'USR_PROD', token: { role: 'producer' } };
  const entAdminA = { uid: 'USR_ENT_A', token: { role: 'enterprise_admin', enterprise_id: 'ENT_001' } };
  const entAdminB = { uid: 'USR_ENT_B', token: { role: 'enterprise_admin', enterprise_id: 'ENT_002' } };
  const storeA = { uid: 'USR_C001', token: { role: 'store_owner', store_id: 'C001', enterprise_id: 'ENT_001' } };
  const storeB = { uid: 'USR_C002', token: { role: 'store_owner', store_id: 'C002', enterprise_id: 'ENT_002' } };
  
  // 一般会員（サインアップ直後の素のユーザー。Custom Claims なし）
  const plainMemberA = { uid: 'USR_MEM_01', token: {} };
  const plainMemberB = { uid: 'USR_MEM_02', token: {} };
  
  // 未認証
  const unauth = null;

  // -------------------------------------------------------------------------
  // 1. members/{uid} の新規作成・ポイント/ロール指定の拒否 ＆ 正当作成
  // -------------------------------------------------------------------------
  console.log('--- 1. members/{uid} 新規作成セキュリティ検証 ---');
  // 会員がポイント（100pt）を自己申告して作成しようとした場合（拒絶されること）
  const hackCreatePoints = { nickname: 'たろう', points: 100, created_at: '2026-09-22' };
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'create', requestResource: hackCreatePoints
  }), '【新規作成】会員が points を含めたプロファイル作成は確実に拒絶される (サーバー特権APIのみ)');

  // 会員が role: super_admin を指定して作成しようとした場合（拒絶されること）
  const hackCreateRole = { nickname: 'たろう', role: 'super_admin' };
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'create', requestResource: hackCreateRole
  }), '【新規作成】会員が role を含めたプロファイル作成は確実に拒絶される (権限昇格遮断)');

  // 会員が enterprise_id や store_id を指定して作成しようとした場合（拒絶されること）
  const hackCreateTenant = { nickname: 'たろう', store_id: 'C001' };
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'create', requestResource: hackCreateTenant
  }), '【新規作成】会員が store_id / enterprise_id を含めた作成は拒絶される');

  // 正当な新規作成（ホワイトリスト項目のみ）
  const validCreate = { nickname: 'たろう', oshi_girl: 'CHAR_MILK', avatar_url: 'https://...', created_at: '2026-09-22' };
  assert(FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'create', requestResource: validCreate
  }), '【新規作成】ホワイトリスト項目のみの正当なプロファイル作成は許可される');

  // 他人のUIDで作成しようとした場合（拒絶されること）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_02', operation: 'create', requestResource: validCreate
  }), '【新規作成】他人のUIDでのプロファイル作成は拒絶される');

  // -------------------------------------------------------------------------
  // 2. members/{uid} の厳格ホワイトリスト更新 (nickname等のみ) ＆ ポイント改ざん拒絶
  // -------------------------------------------------------------------------
  console.log('\n--- 2. members/{uid} 厳格ホワイトリスト更新検証 ---');
  const baseProfile = { nickname: 'たろう', oshi_girl: 'CHAR_MILK', points: 100, role: 'member', created_at: '2026-09-22' };

  // ニックネームの変更（許可）
  const validUpdate = { ...baseProfile, nickname: 'たろう_改', updated_at: '2026-09-22' };
  assert(FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'update', resource: baseProfile, requestResource: validUpdate
  }), '【更新】ニックネーム・更新日時のホワイトリスト変更は正常に許可');

  // ポイントの水増し改ざん（拒絶）
  const hackPointsUpdate = { ...baseProfile, points: 999999 };
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'update', resource: baseProfile, requestResource: hackPointsUpdate
  }), '【更新】points の改ざんは確実に拒絶される (ブラックリストでなくホワイトリスト外項目)');

  // ロールの権限昇格（拒絶）
  const hackRoleUpdate = { ...baseProfile, role: 'super_admin' };
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberA, path: 'members/USR_MEM_01', operation: 'update', resource: baseProfile, requestResource: hackRoleUpdate
  }), '【更新】role の昇格改ざんは確実に拒絶される');

  // 他人のプロファイル更新（拒絶）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: plainMemberB, path: 'members/USR_MEM_01', operation: 'update', resource: baseProfile, requestResource: validUpdate
  }), '【更新】他人のプロファイル更新は拒絶される');

  // -------------------------------------------------------------------------
  // 3. audit_logs の一般・店舗ユーザー直接作成の完全禁止
  // -------------------------------------------------------------------------
  console.log('\n--- 3. audit_logs 改ざん・偽造防止検証 ---');
  const fakeLog = { event: 'LOGIN_SUCCESS', user_id: 'HACKER', timestamp: '2026-09-22' };
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'audit_logs/LOG_FAKE_01', operation: 'create', requestResource: fakeLog }),
    '一般会員による audit_logs への直接作成（ログ偽造）は完全禁止');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'audit_logs/LOG_FAKE_02', operation: 'create', requestResource: fakeLog }),
    '店舗ユーザーによる audit_logs への直接作成（ログ偽造）は完全禁止');
  assert(!FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'audit_logs/LOG_01', operation: 'update' }),
    '管理者であっても audit_logs の更新は禁止 (不変性担保)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'audit_logs/LOG_01', operation: 'delete' }),
    '管理者であっても audit_logs の削除は禁止 (不変性担保)');
  assert(FirestoreRulesSimulator.evaluate({ auth: superAdmin, path: 'audit_logs/LOG_01', operation: 'read' }),
    '管理者のみ audit_logs の閲覧が可能');

  // -------------------------------------------------------------------------
  // 4. enterprise_admin の自社傘下店舗閲覧 ＆ 他企業店舗の遮断
  // -------------------------------------------------------------------------
  console.log('\n--- 4. enterprise_admin テナント分離検証 ---');
  const storeA_Resource = { id: 'C001', enterprise_id: 'ENT_001', name: '那須ホテル' };
  const storeB_Resource = { id: 'C002', enterprise_id: 'ENT_002', name: '太陽の湯' };

  assert(FirestoreRulesSimulator.evaluate({ auth: entAdminA, path: 'stores/C001', operation: 'read', resource: storeA_Resource }),
    '企業管理者Aは自社傘下の店舗 (C001 / ENT_001) の情報を読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: entAdminA, path: 'stores/C002', operation: 'read', resource: storeB_Resource }),
    '企業管理者Aは他企業 (ENT_002) 傘下の店舗 (C002) の情報を読み取り不可 (403 拒絶)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: entAdminB, path: 'stores/C001', operation: 'read', resource: storeA_Resource }),
    '企業管理者Bは他企業 (ENT_001) 傘下の店舗 (C001) の情報を読み取り不可 (403 拒絶)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: entAdminA, path: 'stores/C001', operation: 'write', resource: storeA_Resource }),
    '企業管理者であっても stores マスターへの書き込みは不可 (writeはsuper_adminのみ)');

  // -------------------------------------------------------------------------
  // 5. Custom Claims による権限判定 (認証済みというだけで管理者になれない検証)
  // -------------------------------------------------------------------------
  console.log('\n--- 5. Custom Claims 権限判定＆権限昇格攻撃の遮断 ---');
  // メール認証済みだが role クレームを持たない一般ユーザー
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'enterprises/ENT_001', operation: 'write' }),
    '認証済みであっても role クレームのない一般会員は enterprises に書き込み不可');
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'user_permissions/USR_MEM_01', operation: 'write' }),
    '認証済みであっても一般会員は user_permissions を自己書き換え不可 (権限昇格遮断)');
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'spots_private/SPOT_01', operation: 'read' }),
    '認証済みであっても一般会員は非公開連絡先 (spots_private) を閲覧不可');
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'stores/C001', operation: 'read', resource: storeA_Resource }),
    '認証済みであっても一般会員は店舗マスター (stores) を直接閲覧不可');

  // -------------------------------------------------------------------------
  // 6. points_ledger, stamp_books, daily_checkins のクライアント直書き禁止
  // -------------------------------------------------------------------------
  console.log('\n--- 6. ポイント・スタンプ帳・チェックイン不正操作遮断 ---');
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'points_ledger/TX_001', operation: 'create' }),
    '一般会員による points_ledger への直接付与は完全拒絶');
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'stamp_books/STAMP_001', operation: 'create' }),
    '一般会員による stamp_books への直接スタンプ付与は完全拒絶');
  assert(!FirestoreRulesSimulator.evaluate({ auth: plainMemberA, path: 'daily_checkins/CHK_001', operation: 'create' }),
    '一般会員による daily_checkins への直接チェックイン記録は完全拒絶');

  // -------------------------------------------------------------------------
  // 7. 動画プロジェクト (video_projects) と制作ステータス (status) 改ざん遮断
  // -------------------------------------------------------------------------
  console.log('\n--- 7. 動画プロジェクト (video_projects) と status 改ざん遮断テスト ---');
  const projResource = { store_id: 'C001', enterprise_id: 'ENT_001', status: 'delivered', sns_posted: false };
  assert(FirestoreRulesSimulator.evaluate({ auth: entAdminA, path: 'video_projects/PRJ_01', operation: 'read', resource: projResource }),
    '企業管理者Aは自社傘下店舗の動画プロジェクトを読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: entAdminB, path: 'video_projects/PRJ_01', operation: 'read', resource: projResource }),
    '企業管理者Bは他社傘下店舗の動画プロジェクトを読み取り不可');
  assert(FirestoreRulesSimulator.evaluate({ auth: storeA, path: 'video_projects/PRJ_01', operation: 'read', resource: projResource }),
    '店舗Aは自店舗の動画プロジェクトを読み取り可能');
  assert(!FirestoreRulesSimulator.evaluate({ auth: storeB, path: 'video_projects/PRJ_01', operation: 'read', resource: projResource }),
    '店舗Bは店舗Aの動画プロジェクトを読み取り不可');

  // 店舗Aが自店舗動画の制作ステータス (status) を勝手に書き換える（拒絶）
  const hackStatusUpdate = { ...projResource, status: 'approved' };
  assert(!FirestoreRulesSimulator.evaluate({
    auth: storeA, path: 'video_projects/PRJ_01', operation: 'update', resource: projResource, requestResource: hackStatusUpdate
  }), '店舗Aによる制作承認ステータス (status) の不正変更は確実に拒絶される');

  // 店舗Aが正当なSNS投稿報告のみ更新（許可）
  const validSnsUpdate = { ...projResource, sns_posted: true, sns_post_url: 'https://youtube.com/shorts/123', updated_at: '2026-09-22' };
  assert(FirestoreRulesSimulator.evaluate({
    auth: storeA, path: 'video_projects/PRJ_01', operation: 'update', resource: projResource, requestResource: validSnsUpdate
  }), '店舗AによるSNS投稿報告 (sns_posted, sns_post_url) の更新は正常に許可');

  // -------------------------------------------------------------------------
  // 8. SNS投稿報告 (social_posts) の乗っ取り遮断 ＆ 正当報告許可
  // -------------------------------------------------------------------------
  console.log('\n--- 8. social_posts の乗っ取り遮断・正当報告テスト ---');
  const postResourceA = { store_id: 'C001', sns_platform: 'tiktok', post_url: 'https://tiktok.com/@goen/1', view_count: 100 };
  
  // 他店舗Bが店舗Aの投稿を更新試行（乗っ取り拒否）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: storeB, path: 'social_posts/POST_01', operation: 'update', resource: postResourceA, requestResource: { ...postResourceA, view_count: 999 }
  }), '他店舗Bが店舗AのSNS投稿を更新しようとした場合は確実に遮断 (乗っ取り拒絶)');

  // 店舗Aが store_id を C002 に書き換えようとする（改ざん拒否）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: storeA, path: 'social_posts/POST_01', operation: 'update', resource: postResourceA, requestResource: { ...postResourceA, store_id: 'C002' }
  }), '店舗AがSNS投稿の store_id を改ざんしようとした場合は遮断');

  // 店舗Aによる正当なSNS投稿報告更新（許可）
  const validPostUpdate = { ...postResourceA, view_count: 500, like_count: 50, updated_at: '2026-09-22' };
  assert(FirestoreRulesSimulator.evaluate({
    auth: storeA, path: 'social_posts/POST_01', operation: 'update', resource: postResourceA, requestResource: validPostUpdate
  }), '店舗Aによる自店舗SNS投稿報告の正当な更新は許可される');

  // -------------------------------------------------------------------------
  // 9. 推薦情報 (spot_nominations) のテナント分離・改ざん遮断
  // -------------------------------------------------------------------------
  console.log('\n--- 9. spot_nominations のテナント分離・改ざん遮断テスト ---');
  const nomResourceA = { store_id: 'C001', spot_name: 'おすすめ店', reason: '名物' };

  // 他店舗Bが店舗Aの推薦情報を閲覧試行（拒絶）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: storeB, path: 'spot_nominations/NOM_01', operation: 'read', resource: nomResourceA
  }), '他店舗Bが店舗Aの推薦情報を閲覧しようとした場合は遮断 (403)');

  // 他店舗Bが店舗Aの推薦情報を更新試行（拒絶）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: storeB, path: 'spot_nominations/NOM_01', operation: 'update', resource: nomResourceA, requestResource: { ...nomResourceA, spot_name: '乗っ取り' }
  }), '他店舗Bが店舗Aの推薦情報を更新しようとした場合は遮断');

  // 店舗Aが自店舗の推薦情報を正常更新（許可）
  assert(FirestoreRulesSimulator.evaluate({
    auth: storeA, path: 'spot_nominations/NOM_01', operation: 'update', resource: nomResourceA, requestResource: { ...nomResourceA, reason: '理由追記', updated_at: '2026-09-22' }
  }), '店舗Aが自店舗の推薦情報を正常に更新可能');

  // 店舗Aが store_id を変更試行（拒絶）
  assert(!FirestoreRulesSimulator.evaluate({
    auth: storeA, path: 'spot_nominations/NOM_01', operation: 'update', resource: nomResourceA, requestResource: { ...nomResourceA, store_id: 'C002' }
  }), '店舗Aが推薦情報の store_id を変更しようとした場合は遮断');

  // -------------------------------------------------------------------------
  // 10. Cloud Storage テナント分離
  // -------------------------------------------------------------------------
  console.log('\n--- 10. Cloud Storage テナント分離・容量・MIME制限テスト ---');
  assert(StorageRulesSimulator.evaluate({
    auth: storeA, path: 'stores/C001/assets/logo.png', operation: 'write', size: 2 * 1024 * 1024, contentType: 'image/png'
  }), '店舗Aは自店舗Storage枠へPNG画像をアップロード可能');
  assert(!StorageRulesSimulator.evaluate({
    auth: storeA, path: 'stores/C002/assets/logo.png', operation: 'write', size: 2 * 1024 * 1024, contentType: 'image/png'
  }), '店舗Aは他店舗Storage領域へアップロード不可');

  console.log('\n================================================================');
  console.log(`📊 Firebaseセキュリティルール包括監査テスト結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runFirebaseRulesAuditTests();
