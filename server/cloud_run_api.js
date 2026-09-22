/**
 * server/cloud_run_api.js
 * 
 * Cloud Run 用コアバックエンドAPIサーバー
 * 
 * ・Firebase Authentication ID トークン検証
 * ・企業・複数店舗のDBベース認可（Custom Claims 1KB制約解決版）
 * ・店舗情報 CRUD & 他店舗不正アクセス遮断
 * ・Cloud Storage 素材アップロード
 * ・キャラクターパネル画像認識 ＆ GPSチェックイン（100pt付与・重複防止）
 */

const http = require('http');
const url = require('url');
const { processPanelCheckin, CHARACTER_PANEL_REGISTRY } = require('./panel_checkin_engine');

const PORT = process.env.API_PORT || 8091;

// インメモリ / Emulator用 モックストア（本番ではFirestore/Storage SDKを使用）
const inMemoryDb = {
  enterprises: {
    ENT_DEMO_001: {
      id: 'ENT_DEMO_001',
      name: '株式会社全国観光ネットワーク（架空）',
      stores: ['ST_DEMO_001', 'ST_DEMO_002']
    }
  },
  stores: {
    ST_DEMO_001: {
      id: 'ST_DEMO_001',
      enterprise_id: 'ENT_DEMO_001',
      name: '那須ミッドシティホテル（架空テスト）',
      city: '那須塩原市',
      prefecture: '栃木県',
      character_id: 'char_kurumi',
      status: 'active'
    },
    ST_DEMO_002: {
      id: 'ST_DEMO_002',
      enterprise_id: 'ENT_DEMO_001',
      name: '大田原温泉 太陽の湯（架空テスト）',
      city: '大田原市',
      prefecture: '栃木県',
      character_id: 'char_chika',
      status: 'active'
    }
  },
  user_permissions: {
    STAFF_STORE_1: {
      uid: 'STAFF_STORE_1',
      enterprise_id: 'ENT_DEMO_001',
      role: 'store_owner',
      assigned_stores: ['ST_DEMO_001']
    },
    ADMIN_ENT_1: {
      uid: 'ADMIN_ENT_1',
      enterprise_id: 'ENT_DEMO_001',
      role: 'enterprise_admin',
      is_all_stores: true,
      assigned_stores: ['ST_DEMO_001', 'ST_DEMO_002']
    },
    SUPER_ADMIN_USER: {
      uid: 'SUPER_ADMIN_USER',
      role: 'super_admin'
    }
  },
  users: {
    MEMBER_USER_001: {
      uid: 'MEMBER_USER_001',
      points: 250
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

// Firebase IDトークン検証（モック・ローカル検証両対応）
function authenticateToken(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const tokenStr = authHeader.slice(7).trim();

  // テスト用モックトークン
  if (tokenStr.startsWith('MOCK_TOKEN_')) {
    const roleKey = tokenStr.replace('MOCK_TOKEN_', '');
    if (roleKey === 'ADMIN') {
      return { uid: 'SUPER_ADMIN_USER', role: 'super_admin', email: 'admin@goengirl.jp' };
    }
    if (roleKey === 'ENTERPRISE_ADMIN') {
      return { uid: 'ADMIN_ENT_1', role: 'enterprise_admin', enterprise_id: 'ENT_DEMO_001' };
    }
    if (roleKey === 'STORE_OWNER_1') {
      return { uid: 'STAFF_STORE_1', role: 'store_owner', enterprise_id: 'ENT_DEMO_001', store_id: 'ST_DEMO_001' };
    }
    if (roleKey === 'MEMBER') {
      return { uid: 'MEMBER_USER_001', role: 'member' };
    }
  }

  // JWT 形式のデコード（3パート）
  const parts = tokenStr.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
      return payload;
    } catch (e) {}
  }

  return null;
}

// サーバーサイド認可判定（DBベースの複数店舗管理権限）
function authorizeStoreAccess(user, storeId, requiredPermission = 'read') {
  if (!user) return false;
  if (user.role === 'super_admin') return true;

  // DBの権限レコードを参照
  const perm = inMemoryDb.user_permissions[user.uid];
  if (!perm) return false;

  // 企業管理者は傘下全店舗アクセス可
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

  // 1. 認証トークン検証エンドポイント
  if (pathName === '/api/auth/verify' && method === 'GET') {
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized: 有効なトークンがありません' });
    const perm = inMemoryDb.user_permissions[user.uid] || null;
    return sendJson(res, 200, { authenticated: true, user, permission: perm });
  }

  // 2. 店舗情報取得 (GET /api/stores/:id)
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

  // 3. 店舗情報更新 (PUT /api/stores/:id)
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

    // 店舗情報更新
    Object.assign(store, {
      name: body.name || store.name,
      city: body.city || store.city,
      updated_at: new Date().toISOString()
    });

    return sendJson(res, 200, { success: true, store });
  }

  // 4. キャラクターパネルチェックイン (POST /api/checkin/panel)
  // 【最重要】QRコード不要、パネル画像認識 ＋ GPS によるチェックイン
  if (pathName === '/api/checkin/panel' && method === 'POST') {
    const user = authenticateToken(req);
    if (!user) return sendJson(res, 401, { error: 'Unauthorized: ログインが必要です' });

    const body = await parseJsonBody(req);
    const { store_id, user_lat, user_lng, gps_accuracy, image_payload } = body;

    // トランザクション対応のパネルチェックイン実行
    const checkinDateKey = `${user.uid}_${store_id}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

    if (inMemoryDb.daily_checkins[checkinDateKey]) {
      return sendJson(res, 409, { error: '本日はすでにこの店舗のキャラクターパネルにチェックイン済みです（1日1回まで）。' });
    }

    // パネル照合・距離計算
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

    // 成功時: 重複記録・ポイント加算・台帳同期
    inMemoryDb.daily_checkins[checkinDateKey] = true;
    if (!inMemoryDb.users[user.uid]) inMemoryDb.users[user.uid] = { uid: user.uid, points: 0 };
    inMemoryDb.users[user.uid].points += 100;

    inMemoryDb.point_transactions.push({
      user_id: user.uid,
      store_id,
      amount: 100,
      type: 'CHECKIN_REWARD',
      balance_after: inMemoryDb.users[user.uid].points,
      created_at: new Date().toISOString()
    });

    inMemoryDb.stamp_books[store_id] = {
      user_id: user.uid,
      store_id,
      character_name: result.character_name,
      costume_name: result.costume_name,
      checked_in_at: new Date().toISOString()
    };

    return sendJson(res, 200, {
      success: true,
      points_awarded: 100,
      current_points: inMemoryDb.users[user.uid].points,
      character_name: result.character_name,
      costume_name: result.costume_name,
      store_name: result.store_name,
      message: result.message
    });
  }

  // 5. Cloud Storage 画像アップロード (POST /api/storage/upload)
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
      download_url: `https://storage.googleapis.com/goengirl-demo-bucket/${storagePath}`
    });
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
