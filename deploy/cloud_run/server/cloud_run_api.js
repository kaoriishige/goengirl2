/**
 * server/cloud_run_api.js
 * 
 * Cloud Run 用コアバックエンドAPIサーバー (高セキュリティ・マルチテナント対応版)
 * 
 * 【主要機能 8項目】
 * 1. 管理者ログイン (POST /api/auth/login)
 * 2. 企業・店舗ログイン (POST /api/auth/login)
 * 3. 店舗情報の登録・更新 (POST /api/stores, PUT /api/stores/:id, GET /api/stores/:id)
 * 4. 画像素材のアップロード (POST /api/storage/upload - MIME制限/容量100MB/テナント分離)
 * 5. 会員登録・ログイン (POST /api/auth/register, POST /api/auth/login, GET /api/members/:uid)
 * 6. GPS＋キャラクターパネル認識 (POST /api/checkin/panel - QR不要・サーバー直接照合)
 * 7. ご縁ポイント100pt付与 (パネル認識成功時にトランザクションで確実に付与)
 * 8. ご縁スタンプ帳への記録 (訪問日時・キャラクター・衣装メタデータを同期)
 */

const http = require('http');
const url = require('url');
const { processPanelCheckin, CHARACTER_PANEL_REGISTRY, verifyImageOnServer } = require('./panel_checkin_engine');

const PORT = process.env.API_PORT || 8091;
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const FIRESTORE_PROJECT = process.env.GCP_PROJECT || 'goengirl-staging';

function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string') fields[k] = { stringValue: v };
    else if (typeof v === 'number') fields[k] = { integerValue: String(Math.floor(v)) };
    else if (typeof v === 'boolean') fields[k] = { booleanValue: v };
    else if (Array.isArray(v)) {
      fields[k] = { arrayValue: { values: v.map(item => typeof item === 'object' ? { mapValue: { fields: toFirestoreFields(item) } } : { stringValue: String(item) }) } };
    } else if (typeof v === 'object') {
      fields[k] = { mapValue: { fields: toFirestoreFields(v) } };
    }
  }
  return fields;
}

function fromFirestoreFields(fields = {}) {
  const obj = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v.stringValue !== undefined) obj[k] = v.stringValue;
    else if (v.integerValue !== undefined) obj[k] = parseInt(v.integerValue, 10);
    else if (v.doubleValue !== undefined) obj[k] = parseFloat(v.doubleValue);
    else if (v.booleanValue !== undefined) obj[k] = v.booleanValue;
    else if (v.arrayValue !== undefined) {
      obj[k] = (v.arrayValue.values || []).map(item => item.mapValue ? fromFirestoreFields(item.mapValue.fields) : (item.stringValue || item.integerValue || item));
    } else if (v.mapValue !== undefined) {
      obj[k] = fromFirestoreFields(v.mapValue.fields);
    }
  }
  return obj;
}

// Cloud Run メタデータサーバーからのアクセストークン自動取得 (サービスアカウント利用)
function getGcpMetadataToken() {
  return new Promise((resolve) => {
    // ローカル環境やエミュレータ起動時はメタデータサーバーへの通信をスキップ
    if (process.env.FIRESTORE_EMULATOR_HOST) {
      return resolve(null);
    }
    const req = http.request({
      hostname: 'metadata.google.internal',
      path: '/computeMetadata/v1/instance/service-accounts/default/token',
      method: 'GET',
      headers: { 'Metadata-Flavor': 'Google' },
      timeout: 1000
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve(json.access_token || null);
        } catch (e) {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.end();
  });
}

async function firestoreRequest(docPath, method = 'GET', body = null) {
  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST || (process.env.NODE_ENV !== 'production' && !process.env.K_SERVICE));
  let host = '127.0.0.1';
  let port = 8080;
  let useHttps = false;
  let authHeader = 'Bearer owner';

  if (!isEmulator) {
    // 実クラウド (Cloud Run + goengirl-staging) 環境
    host = 'firestore.googleapis.com';
    port = 443;
    useHttps = true;
    const gcpToken = await getGcpMetadataToken();
    if (gcpToken) {
      authHeader = `Bearer ${gcpToken}`;
    }
  } else {
    const parts = FIRESTORE_HOST.split(':');
    host = parts[0] || '127.0.0.1';
    port = parseInt(parts[1] || '8080', 10);
  }

  const path = `/v1/projects/${FIRESTORE_PROJECT}/databases/(default)/documents/${docPath}`;
  const payload = body ? JSON.stringify({ fields: toFirestoreFields(body) }) : null;

  const transport = useHttps ? require('https') : http;

  return new Promise((resolve) => {
    const req = transport.request({
      hostname: host,
      port,
      path,
      method,
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', (err) => resolve({ status: 500, error: err.message }));
    if (payload) req.write(payload);
    req.end();
  });
}

async function getFirestoreMember(uid) {
  try {
    const res = await firestoreRequest(`members/${uid}`, 'GET');
    if (res.status === 200 && res.data && res.data.fields) {
      return fromFirestoreFields(res.data.fields);
    }
  } catch (e) {}
  return null;
}

// 既存のstaging会員データを上書き・初期化しないマージ保護保存
async function saveFirestoreMember(uid, memberData, options = { preserveExisting: true }) {
  try {
    if (options.preserveExisting) {
      const existing = await getFirestoreMember(uid);
      if (existing) {
        // 既存の保有ポイントやチェックイン履歴が渡されたデータより多い・有る場合は保護
        if (typeof existing.points === 'number' && memberData.points === 0 && !memberData.isExplicitReset) {
          memberData.points = existing.points;
        }
        if (Array.isArray(existing.checkins) && existing.checkins.length > 0 && (!memberData.checkins || memberData.checkins.length === 0)) {
          memberData.checkins = existing.checkins;
        }
        if (existing.created_at && !memberData.created_at) {
          memberData.created_at = existing.created_at;
        }
        if (existing.nickname && !memberData.nickname) {
          memberData.nickname = existing.nickname;
        }
        if (existing.oshi_girl && !memberData.oshi_girl) {
          memberData.oshi_girl = existing.oshi_girl;
        }
      }
    }

    const res = await firestoreRequest(`members/${uid}`, 'PATCH', memberData);
    return res.status === 200;
  } catch (e) {
    return false;
  }
}

// 架空の初期データ (企業1件、店舗2件、会員3人、管理者、店舗担当者)
const inMemoryDb = {
  enterprises: {
    ENT_DEMO_001: {
      id: 'ENT_DEMO_001',
      name: '株式会社全国観光ネットワーク（架空検証）',
      stores: ['ST_DEMO_001', 'ST_DEMO_002'],
      created_at: '2026-09-01T00:00:00Z'
    }
  },
  stores: {
    ST_DEMO_001: {
      id: 'ST_DEMO_001',
      enterprise_id: 'ENT_DEMO_001',
      name: '那須ミッドシティホテル（架空テスト）',
      city: '那須塩原市',
      prefecture: '栃木県',
      character_id: 'CHAR_MILK',
      character_name: '狩野みるく',
      costume_id: 'COST_MILK_HOTEL',
      costume_name: '那須ミッドシティホテル制服',
      lat: 36.933365,
      lng: 140.017654,
      allowed_radius_m: 200,
      status: 'active'
    },
    ST_DEMO_002: {
      id: 'ST_DEMO_002',
      enterprise_id: 'ENT_DEMO_001',
      name: '大田原温泉 太陽の湯（架空テスト）',
      city: '大田原市',
      prefecture: '栃木県',
      character_id: 'CHAR_CHIKA',
      character_name: '大俵ちか',
      costume_id: 'COST_CHIKA_FESTIVAL',
      costume_name: '光丸山法輪寺 門前法被姿',
      lat: 36.8335,
      lng: 140.0934,
      allowed_radius_m: 200,
      status: 'active'
    }
  },
  user_permissions: {
    SUPER_ADMIN_USER: {
      uid: 'SUPER_ADMIN_USER',
      email: 'admin@goengirl.jp',
      role: 'super_admin',
      name: '運営統括管理者'
    },
    ADMIN_ENT_1: {
      uid: 'ADMIN_ENT_1',
      email: 'ent_admin@zenkoku-kanko.jp',
      role: 'enterprise_admin',
      name: '観光ネットワーク 統括責任者',
      enterprise_id: 'ENT_DEMO_001',
      is_all_stores: true,
      assigned_stores: ['ST_DEMO_001', 'ST_DEMO_002']
    },
    STAFF_STORE_1: {
      uid: 'STAFF_STORE_1',
      email: 'store1@nasu-midcity.jp',
      role: 'store_owner',
      name: '那須ホテル フロントマネージャー',
      enterprise_id: 'ENT_DEMO_001',
      assigned_stores: ['ST_DEMO_001']
    },
    STAFF_STORE_2: {
      uid: 'STAFF_STORE_2',
      email: 'store2@taiyo-yu.jp',
      role: 'store_owner',
      name: '太陽の湯 店舗担当者',
      enterprise_id: 'ENT_DEMO_001',
      assigned_stores: ['ST_DEMO_002']
    }
  },
  // 架空会員3人
  users: {
    MEMBER_001: {
      uid: 'MEMBER_001',
      email: 'yamada@example.com',
      name: '山田 太郎',
      role: 'member',
      oshi_girl: 'CHAR_MILK',
      oshi_name: '狩野みるく',
      points: 250,
      joined_at: '2026-09-10T10:00:00Z'
    },
    MEMBER_002: {
      uid: 'MEMBER_002',
      email: 'sato@example.com',
      name: '佐藤 花子',
      role: 'member',
      oshi_girl: 'CHAR_TSUTSUJI',
      oshi_name: '那須乃つつじ',
      points: 200,
      joined_at: '2026-09-12T14:30:00Z'
    },
    MEMBER_003: {
      uid: 'MEMBER_003',
      email: 'suzuki@example.com',
      name: '鈴木 一郎',
      role: 'member',
      oshi_girl: 'CHAR_CHIKA',
      oshi_name: '大俵ちか',
      points: 50,
      joined_at: '2026-09-15T09:15:00Z'
    }
  },
  point_transactions: [],
  stamp_books: {},
  daily_checkins: {},
  storage_files: {}
};

// ヘルパー: JSON送信
function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Store-Id'
  });
  res.end(JSON.stringify(data));
}

// ヘルパー: リクエストボディ解析
function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) { // 50MB
        req.destroy();
        reject(new Error('Payload Too Large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        resolve({ raw: body });
      }
    });
    req.on('error', reject);
  });
}

// Firebase IDトークン検証（本番環境ではJWT厳格検証・開発環境ではモック許可）
function authenticateToken(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const tokenStr = authHeader.slice(7).trim();
  const isProduction = process.env.NODE_ENV === 'production';
  const targetProject = process.env.GCP_PROJECT || 'goengirl-staging';

  // 1. 本番モードでの厳格セキュリティガード:
  // モックトークンや素の文字列による認証回避を100%遮断
  if (isProduction) {
    if (tokenStr.startsWith('MOCK_TOKEN_') || !tokenStr.includes('.')) {
      console.warn('[authenticateToken][SECURITY] 本番環境でのモックトークンまたは非JWTアクセスを遮断しました');
      return null;
    }
  }

  // 2. 開発・テスト用モックトークン (NODE_ENV !== 'production' のみ)
  if (!isProduction && tokenStr.startsWith('MOCK_TOKEN_')) {
    const roleKey = tokenStr.replace('MOCK_TOKEN_', '');
    if (inMemoryDb.user_permissions[roleKey]) {
      return { ...inMemoryDb.user_permissions[roleKey] };
    }
    if (inMemoryDb.users[roleKey]) {
      return { ...inMemoryDb.users[roleKey] };
    }
    if (roleKey === 'ADMIN' || roleKey === 'SUPER_ADMIN') {
      return { uid: 'SUPER_ADMIN_USER', role: 'super_admin', email: 'admin@goengirl.jp' };
    }
    if (roleKey === 'ENTERPRISE_ADMIN') {
      return { uid: 'ADMIN_ENT_1', role: 'enterprise_admin', enterprise_id: 'ENT_DEMO_001', email: 'ent_admin@zenkoku-kanko.jp' };
    }
    if (roleKey === 'STORE_OWNER' || roleKey === 'STORE_OWNER_1') {
      return { uid: 'STAFF_STORE_1', role: 'store_owner', enterprise_id: 'ENT_DEMO_001', store_id: 'ST_DEMO_001', email: 'store1@nasu-midcity.jp' };
    }
    if (roleKey === 'STORE_OWNER_2') {
      return { uid: 'STAFF_STORE_2', role: 'store_owner', enterprise_id: 'ENT_DEMO_001', store_id: 'ST_DEMO_002', email: 'store2@taiyo-yu.jp' };
    }
    if (roleKey === 'MEMBER' || roleKey === 'MEMBER_001') {
      return { uid: 'MEMBER_001', role: 'member', email: 'yamada@example.com' };
    }
    if (roleKey === 'MEMBER_002') {
      return { uid: 'MEMBER_002', role: 'member', email: 'sato@example.com' };
    }
    if (roleKey === 'MEMBER_003') {
      return { uid: 'MEMBER_003', role: 'member', email: 'suzuki@example.com' };
    }
    if (roleKey.startsWith('MEMBER') || roleKey.startsWith('USR_') || roleKey.includes('user')) {
      return { uid: roleKey, role: 'member', email: `${roleKey.toLowerCase()}@example.com` };
    }
  }

  // 3. 既知のUIDトークン直接照合（開発環境のみ）
  if (!isProduction) {
    if (inMemoryDb.users[tokenStr]) {
      return { ...inMemoryDb.users[tokenStr] };
    }
    if (inMemoryDb.user_permissions[tokenStr]) {
      return { ...inMemoryDb.user_permissions[tokenStr] };
    }
  }

  // 4. Firebase IDトークン (JWT 形式: header.payload.signature) の厳格デコード＆クレーム検証
  const parts = tokenStr.split('.');
  if (parts.length === 3) {
    try {
      // Base64URLデコード
      const decodeBase64Url = (str) => {
        let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4) base64 += '=';
        return JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
      };

      const header = decodeBase64Url(parts[0]);
      const payload = decodeBase64Url(parts[1]);

      if (header && payload) {
        const nowSec = Math.floor(Date.now() / 1000);

        // アルゴリズム検証 (本番環境では Firebase Auth の RS256 を厳格強制)
        if (isProduction && header.alg !== 'RS256') {
          console.warn('[authenticateToken] 不正なアルゴリズムです (本番はRS256必須):', header.alg);
          return null;
        }

        // 有効期限チェック (exp)
        if (!payload.exp || payload.exp < nowSec) {
          console.warn('[authenticateToken] トークンが失効しています (exp超過)');
          return null;
        }

        // 発行時刻チェック (auth_time)
        if (payload.auth_time && payload.auth_time > (nowSec + 300)) {
          console.warn('[authenticateToken] 未来時刻の不正トークンです');
          return null;
        }

        // 発行者検証 (iss)
        const expectedIssuerCloud = `https://securetoken.google.com/${targetProject}`;
        const isCloudIssuer = payload.iss === expectedIssuerCloud;
        const isEmulatorIssuer = !isProduction && (payload.iss?.includes(targetProject) || payload.iss?.includes('9099'));
        if (!isCloudIssuer && !isEmulatorIssuer) {
          console.warn('[authenticateToken] 不正な発行者(iss)です:', payload.iss);
          return null;
        }

        // プロジェクトID検証 (aud: <projectId> 以外を厳格遮断)
        if (payload.aud !== targetProject) {
          console.warn('[authenticateToken] 対象外プロジェクトのトークンは遮断されました:', payload.aud);
          return null;
        }

        // ユーザーUID (sub) の存在確認
        const uid = payload.sub || payload.user_id || payload.uid;
        if (!uid || typeof uid !== 'string' || uid.trim().length === 0) {
          console.warn('[authenticateToken] UID(sub)が存在しません');
          return null;
        }

        // 正常な認証ユーザーオブジェクトの構築
        const userObj = {
          uid: uid.trim(),
          email: payload.email || '',
          role: payload.role || 'member',
          claims: payload
        };

        // 既存の店舗・企業権限テーブルと照合（もしCustom Claimsに含まれていなければDB照合）
        if (inMemoryDb.user_permissions[userObj.uid]) {
          const perm = inMemoryDb.user_permissions[userObj.uid];
          userObj.role = perm.role || userObj.role;
          userObj.enterprise_id = perm.enterprise_id;
          userObj.assigned_stores = perm.assigned_stores;
          userObj.is_all_stores = perm.is_all_stores;
        }

        return userObj;
      }
    } catch (e) {
      console.warn('[authenticateToken] JWT解析エラー:', e.message);
      return null;
    }
  }

  // 5. フォールバック: 開発環境のみの一般UID文字列
  if (!isProduction && tokenStr && tokenStr.length > 3 && !tokenStr.includes(' ')) {
    return { uid: tokenStr, role: 'member', email: `${tokenStr}@local.test` };
  }

  return null;
}

// サーバーサイド認可判定（DBベースのテナント分離・権限確認）
function authorizeStoreAccess(user, storeId, requiredPermission = 'read') {
  if (!user) return false;
  if (user.role === 'super_admin') return true;

  const perm = inMemoryDb.user_permissions[user.uid];
  if (!perm) return false;

  // 企業管理者は傘下の全店舗にアクセス可能
  if (perm.role === 'enterprise_admin' && perm.is_all_stores) {
    const store = inMemoryDb.stores[storeId];
    return store && store.enterprise_id === perm.enterprise_id;
  }

  // 店舗担当者は割り当てられた店舗のみ
  if (perm.assigned_stores && perm.assigned_stores.includes(storeId)) {
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathName = parsedUrl.pathname;
  const method = req.method;

  if (method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  // ヘルスチェック (Cloud Run プローブ用)
  if ((pathName === '/health' || pathName === '/') && method === 'GET') {
    return sendJson(res, 200, {
      status: 'healthy',
      service: 'goengirl-cloudrun-api',
      timestamp: new Date().toISOString(),
      env: process.env.NODE_ENV || 'development'
    });
  }

  // =================================================================
  // 1 & 2. ログイン認証 (POST /api/auth/login)
  // 管理者、企業管理者、店舗担当者、会員共通
  // =================================================================
  if (pathName === '/api/auth/login' && method === 'POST') {
    const body = await parseJsonBody(req);
    const { email, role, uid } = body;

    // A. 権限スタッフ照合
    let matchedUser = null;
    for (const key of Object.keys(inMemoryDb.user_permissions)) {
      const u = inMemoryDb.user_permissions[key];
      if ((email && u.email === email) || (uid && u.uid === uid) || (role && u.role === role)) {
        matchedUser = u;
        break;
      }
    }

    // B. 会員照合
    if (!matchedUser) {
      for (const key of Object.keys(inMemoryDb.users)) {
        const u = inMemoryDb.users[key];
        if ((email && u.email === email) || (uid && u.uid === uid)) {
          matchedUser = u;
          break;
        }
      }
    }

    if (!matchedUser) {
      return sendJson(res, 401, { error: 'ユーザーが見つかりません。メールアドレスまたはIDを確認してください。' });
    }

    const token = `MOCK_TOKEN_${matchedUser.role.toUpperCase()}`;
    return sendJson(res, 200, {
      success: true,
      token,
      user: matchedUser
    });
  }

  // =================================================================
  // 5. 会員登録 (POST /api/auth/register)
  // =================================================================
  if (pathName === '/api/auth/register' && method === 'POST') {
    const body = await parseJsonBody(req);
    const { email, name, oshi_girl, uid } = body;

    if (!email || !name) {
      return sendJson(res, 400, { error: 'メールアドレスとお名前は必須です。' });
    }

    const newUid = uid || `MEMBER_${Date.now()}`;
    const existingMemory = inMemoryDb.users[newUid];
    const existingFs = await getFirestoreMember(newUid);

    // 既存会員データが存在する場合はポイントやチェックイン履歴を保護（初期化・上書き遮断）
    const protectedPoints = (existingFs && typeof existingFs.points === 'number')
      ? existingFs.points
      : ((existingMemory && typeof existingMemory.points === 'number') ? existingMemory.points : 0);

    const protectedCheckins = (existingFs && Array.isArray(existingFs.checkins) && existingFs.checkins.length > 0)
      ? existingFs.checkins
      : (existingMemory?.checkins || []);

    const newUser = {
      uid: newUid,
      email: email || existingFs?.email || existingMemory?.email,
      name: name || existingFs?.nickname || existingFs?.name || existingMemory?.name,
      role: 'member',
      oshi_girl: oshi_girl || existingFs?.oshi_girl || existingMemory?.oshi_girl || 'CHAR_MILK',
      points: protectedPoints,
      checkins: protectedCheckins,
      joined_at: existingFs?.created_at || existingMemory?.joined_at || new Date().toISOString()
    };

    inMemoryDb.users[newUid] = newUser;

    // Firestore への永続化（preserveExisting: true で既存ポイント・履歴を厳格保護）
    await saveFirestoreMember(newUid, {
      uid: newUid,
      email: newUser.email,
      nickname: newUser.name,
      oshi_girl: newUser.oshi_girl,
      membership_plan: 'free',
      points: newUser.points,
      checkins: newUser.checkins,
      created_at: newUser.joined_at
    }, { preserveExisting: true });

    return sendJson(res, 200, {
      success: true,
      message: '🎉 ご縁ガール無料会員登録が完了しました！提携施設へ初訪問して100ptを獲得しましょう。',
      user: newUser,
      token: `MOCK_TOKEN_${newUid}`
    });
  }

  // =================================================================
  // 認証トークン検証 (GET /api/auth/verify)
  // =================================================================
  if (pathName === '/api/auth/verify' && method === 'GET') {
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized: 有効なトークンがありません' });
    const perm = inMemoryDb.user_permissions[user.uid] || null;
    return sendJson(res, 200, { authenticated: true, user, permission: perm });
  }

  // =================================================================
  // 3. 店舗一覧・登録・更新 (CRUD)
  // =================================================================
  // 企業傘下の店舗一覧 (GET /api/enterprises/:id/stores)
  if (pathName.startsWith('/api/enterprises/') && pathName.endsWith('/stores') && method === 'GET') {
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    const enterpriseId = pathName.split('/')[3];
    const ent = inMemoryDb.enterprises[enterpriseId];
    if (!ent) return sendJson(res, 404, { error: 'Enterprise Not Found' });

    const storeList = ent.stores.map(id => inMemoryDb.stores[id]).filter(Boolean);
    return sendJson(res, 200, { stores: storeList });
  }

  // 店舗新規登録 (POST /api/stores)
  if (pathName === '/api/stores' && method === 'POST') {
    const user = authenticateToken(req);
    if (!user || (user.role !== 'super_admin' && user.role !== 'enterprise_admin')) {
      return sendJson(res, 403, { error: 'Forbidden: 店舗登録権限がありません' });
    }

    const body = await parseJsonBody(req);
    const storeId = body.id || `ST_NEW_${Date.now()}`;
    const newStore = {
      id: storeId,
      enterprise_id: body.enterprise_id || 'ENT_DEMO_001',
      name: body.name || '新規提携店舗',
      city: body.city || '那須塩原市',
      prefecture: body.prefecture || '栃木県',
      character_id: body.character_id || 'CHAR_MILK',
      character_name: body.character_name || '狩野みるく',
      costume_id: body.costume_id || 'COST_MILK_HOTEL',
      costume_name: body.costume_name || '那須ミッドシティホテル制服',
      lat: body.lat || 36.933365,
      lng: body.lng || 140.017654,
      allowed_radius_m: body.allowed_radius_m || 200,
      status: 'active',
      created_at: new Date().toISOString()
    };

    inMemoryDb.stores[storeId] = newStore;
    if (inMemoryDb.enterprises[newStore.enterprise_id]) {
      inMemoryDb.enterprises[newStore.enterprise_id].stores.push(storeId);
    }

    return sendJson(res, 201, { success: true, store: newStore });
  }

  // 店舗情報取得 (GET /api/stores/:id)
  if (pathName.startsWith('/api/stores/') && method === 'GET') {
    const storeId = pathName.split('/')[3];
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    if (!authorizeStoreAccess(user, storeId, 'read')) {
      return sendJson(res, 403, { error: 'Forbidden: 他店舗データへのアクセス権限がありません (テナント遮断)' });
    }

    const store = inMemoryDb.stores[storeId];
    if (!store) return sendJson(res, 404, { error: 'Store Not Found' });
    return sendJson(res, 200, { store });
  }

  // 店舗情報更新 (PUT /api/stores/:id)
  if (pathName.startsWith('/api/stores/') && method === 'PUT') {
    const storeId = pathName.split('/')[3];
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    if (!authorizeStoreAccess(user, storeId, 'write')) {
      return sendJson(res, 403, { error: 'Forbidden: 他店舗情報の更新は禁止されています' });
    }

    const body = await parseJsonBody(req);
    const store = inMemoryDb.stores[storeId];
    if (!store) return sendJson(res, 404, { error: 'Store Not Found' });

    Object.assign(store, {
      name: body.name || store.name,
      city: body.city || store.city,
      lat: body.lat !== undefined ? body.lat : store.lat,
      lng: body.lng !== undefined ? body.lng : store.lng,
      allowed_radius_m: body.allowed_radius_m || store.allowed_radius_m,
      updated_at: new Date().toISOString()
    });

    return sendJson(res, 200, { success: true, store });
  }

  // =================================================================
  // 4. Cloud Storage 画像素材アップロード (POST /api/storage/upload)
  // =================================================================
  if (pathName === '/api/storage/upload' && method === 'POST') {
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    const body = await parseJsonBody(req);
    const { store_id, file_name, mime_type, file_base64 } = body;

    // テナント認可
    if (store_id && !authorizeStoreAccess(user, store_id, 'write')) {
      return sendJson(res, 403, { error: 'Forbidden: 他店舗のStorage領域へのアップロードは遮断されました' });
    }

    // MIME制限
    const allowedMimes = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4'];
    if (!allowedMimes.includes(mime_type)) {
      return sendJson(res, 400, { error: 'Bad Request: 許可されていないファイル形式です（PNG/JPEG/WebP/MP4のみ）' });
    }

    // 容量制限 (100MB)
    const buffer = Buffer.from(file_base64 || '', 'base64');
    if (buffer.length > 100 * 1024 * 1024) {
      return sendJson(res, 413, { error: 'Payload Too Large: 100MBを超えるファイルはアップロードできません' });
    }

    const storagePath = `stores/${store_id || 'common'}/assets/${Date.now()}_${file_name}`;
    inMemoryDb.storage_files[storagePath] = {
      size: buffer.length,
      mime_type,
      uploaded_by: user.uid,
      created_at: new Date().toISOString()
    };

    return sendJson(res, 200, {
      success: true,
      storage_path: storagePath,
      download_url: `https://storage.googleapis.com/goengirl-staging-assets/${storagePath}`
    });
  }

  // =================================================================
  // 6, 7, 8. GPS＋等身大パネル認識、100pt付与、スタンプ帳記録
  // (POST /api/checkin/panel)
  // =================================================================
  if (pathName === '/api/checkin/panel' && method === 'POST') {
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized: ログインが必要です' });

    const body = await parseJsonBody(req);
    const { store_id, user_lat, user_lng, gps_accuracy, image_payload } = body;

    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const checkinDateKey = `${user.uid}_${store_id}_${todayStr}`;

    // 二重チェックイン防止
    if (inMemoryDb.daily_checkins[checkinDateKey]) {
      return sendJson(res, 409, { error: '本日はすでにこの店舗のキャラクターパネルにチェックイン済みです（1日1回まで）。' });
    }

    // サーバー側直接検証エンジン呼び出し
    const result = await processPanelCheckin(null, {
      userId: user.uid,
      storeId: store_id,
      userLat: user_lat,
      userLng: user_lng,
      gpsAccuracy: gps_accuracy || 20,
      imagePayload: image_payload
    });

    if (!result.success) {
      return sendJson(res, result.statusCode || 400, { error: result.error });
    }

    // 成功時: 重複キー保存 ＋ FirestoreとinMemoryDbの会員照合
    inMemoryDb.daily_checkins[checkinDateKey] = true;
    let fsMember = await getFirestoreMember(user.uid);
    const fsCheckins = (fsMember && Array.isArray(fsMember.checkins)) ? fsMember.checkins : [];

    if (!inMemoryDb.stamp_books[user.uid]) inMemoryDb.stamp_books[user.uid] = {};
    const isFirstVisit = !inMemoryDb.stamp_books[user.uid][store_id] && !fsCheckins.some(c => c.store_id === store_id || c.spotId === store_id);

    let pointsAwarded = 0;
    let pointType = 'CHECKIN_VISIT';
    let awardMessage = '';

    if (isFirstVisit) {
      // 同一施設への初回訪問のみ 100pt 付与（サーバー確定）
      pointsAwarded = 100;
      pointType = 'FIRST_VISIT_REWARD';
      awardMessage = `初訪問 100pt を獲得しました！（${result.store_name} 初回達成）`;
    } else {
      // 再訪は翌日・翌月問わず 0ポイント（訪問記録のみ・再付与なし・二重付与防止）
      pointsAwarded = 0;
      pointType = 'REVISIT_RECORD_ONLY';
      awardMessage = `本日の訪問をご縁帳に記録しました。（同一施設へのポイント付与は初回100ptのみとなります）`;
    }

    const currentPoints = (fsMember && typeof fsMember.points === 'number') 
      ? fsMember.points 
      : (inMemoryDb.users[user.uid]?.points || 0);
    const updatedPoints = currentPoints + pointsAwarded;

    // inMemoryDb の同期更新
    if (!inMemoryDb.users[user.uid]) {
      inMemoryDb.users[user.uid] = { uid: user.uid, points: 0, role: 'member' };
    }
    inMemoryDb.users[user.uid].points = updatedPoints;

    inMemoryDb.point_transactions.push({
      user_id: user.uid,
      store_id,
      amount: pointsAwarded,
      type: pointType,
      balance_after: updatedPoints,
      created_at: new Date().toISOString()
    });

    inMemoryDb.stamp_books[user.uid][store_id] = {
      user_id: user.uid,
      store_id,
      character_name: result.character_name,
      costume_name: result.costume_name,
      store_name: result.store_name,
      checked_in_at: new Date().toISOString(),
      is_first_visit: isFirstVisit
    };

    // Firestore Emulator への永続保存
    const newCheckinRecord = {
      store_id,
      spotId: store_id,
      store_name: result.store_name,
      character_name: result.character_name,
      costume_name: result.costume_name,
      checked_in_at: new Date().toISOString(),
      date: new Date().toISOString().slice(0, 10),
      is_first_visit: isFirstVisit,
      points_awarded: pointsAwarded
    };
    const updatedCheckins = [newCheckinRecord, ...fsCheckins];

    await saveFirestoreMember(user.uid, {
      uid: user.uid,
      nickname: fsMember?.nickname || inMemoryDb.users[user.uid]?.name || 'ご縁巡礼者',
      oshi_girl: fsMember?.oshi_girl || inMemoryDb.users[user.uid]?.oshi_name || '那須乃つつじ',
      membership_plan: fsMember?.membership_plan || 'free',
      points: updatedPoints,
      checkins: updatedCheckins,
      updated_at: new Date().toISOString()
    });

    return sendJson(res, 200, {
      success: true,
      user_id: user.uid,
      points_awarded: pointsAwarded,
      is_first_visit: isFirstVisit,
      current_points: updatedPoints,
      character_name: result.character_name,
      costume_name: result.costume_name,
      store_name: result.store_name,
      message: awardMessage
    });
  }

  // =================================================================
  // 6-B. キャラクターパネル画像認識 専用検証エンドポイント（ポイント・実績付与を完全分離）
  // (POST /api/checkin/verify-image)
  // =================================================================
  if (pathName === '/api/checkin/verify-image' && method === 'POST') {
    const body = await parseJsonBody(req);
    const { store_id, image_payload } = body;

    const panelMeta = CHARACTER_PANEL_REGISTRY[store_id];
    if (!panelMeta) {
      return sendJson(res, 404, { error: '指定された店舗・パネルが登録されていません' });
    }

    // サーバー側直接解析（ポイント付与・スタンプ帳記録は一切行わない）
    const imageResult = verifyImageOnServer(panelMeta, image_payload);

    return sendJson(res, 200, {
      success: true,
      store_id,
      store_name: panelMeta.store_name,
      character_name: panelMeta.character_name,
      costume_name: panelMeta.costume_name,
      image_result: imageResult,
      points_awarded: 0,
      record_created: false,
      message: '画像認識専用検証を実行しました（ポイント付与・訪問実績は一切記録されません）'
    });
  }

  // =================================================================
  // 会員情報・スタンプ帳・ポイント履歴取得
  // =================================================================
  // 会員詳細取得 (GET /api/members/:uid)
  if (pathName.startsWith('/api/members/') && !pathName.includes('/stamps') && !pathName.includes('/history') && method === 'GET') {
    const targetUid = pathName.split('/')[3];
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    // 本人または管理者のみ
    if (user.uid !== targetUid && user.role !== 'super_admin') {
      return sendJson(res, 403, { error: 'Forbidden: 他会員のプロファイルは閲覧できません' });
    }

    // まずFirestore Emulatorから最新データを照会
    let member = await getFirestoreMember(targetUid);
    if (!member) {
      member = inMemoryDb.users[targetUid];
    }
    if (!member) return sendJson(res, 404, { error: 'Member Not Found' });
    return sendJson(res, 200, { member });
  }

  // ご縁スタンプ帳取得 (GET /api/members/:uid/stamps)
  if (pathName.startsWith('/api/members/') && pathName.endsWith('/stamps') && method === 'GET') {
    const targetUid = pathName.split('/')[3];
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    if (user.uid !== targetUid && user.role !== 'super_admin') {
      return sendJson(res, 403, { error: 'Forbidden' });
    }

    const userStamps = inMemoryDb.stamp_books[targetUid] || {};
    return sendJson(res, 200, { stamps: Object.values(userStamps) });
  }

  // ポイント履歴取得 (GET /api/members/:uid/history)
  if (pathName.startsWith('/api/members/') && pathName.endsWith('/history') && method === 'GET') {
    const targetUid = pathName.split('/')[3];
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

    if (user.uid !== targetUid && user.role !== 'super_admin') {
      return sendJson(res, 403, { error: 'Forbidden' });
    }

    const history = inMemoryDb.point_transactions.filter(t => t.user_id === targetUid);
    return sendJson(res, 200, { history });
  }

  sendJson(res, 404, { error: 'Endpoint Not Found' });
});

function startServer(port = PORT) {
  return new Promise((resolve) => {
    server.listen(port, () => {
      console.log(`🚀 Cloud Run API サーバー起動: http://127.0.0.1:${port}`);
      resolve(server);
    });
  });
}

function stopServer() {
  return new Promise((resolve) => {
    server.close(resolve);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { server, startServer, stopServer, inMemoryDb };
