/**
 * ご縁ガール 検証用バックエンド データベース層
 * Node.js 組み込み node:sqlite (ACID トランザクション対応 / WALモード)
 */

const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

// 非公開ストレージディレクトリ（Web公開ルート外）
const PRIVATE_STORAGE_DIR = path.join(__dirname, 'private_storage');
if (!fs.existsSync(PRIVATE_STORAGE_DIR)) {
  fs.mkdirSync(PRIVATE_STORAGE_DIR, { recursive: true });
}

const UPLOADS_DIR = path.join(PRIVATE_STORAGE_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(PRIVATE_STORAGE_DIR, 'goen_network.sqlite');
const db = new DatabaseSync(DB_PATH);

// WAL モード有効化（高並行性・耐障害性）
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/**
 * テーブル初期化
 */
function initSchema() {
  // contact_tasks マイグレーション（Firestore互換カラムが存在しない場合は再構築）
  try {
    const tableInfo = db.prepare("PRAGMA table_info(contact_tasks)").all();
    const hasDeliveryStatus = tableInfo.some(col => col.name === 'delivery_status');
    if (tableInfo.length > 0 && !hasDeliveryStatus) {
      db.exec("DROP TABLE contact_tasks;");
    }
  } catch (e) {
    // テーブル未作成時はスルー
  }

  db.exec(`
    -- 1. システム設定（運営者名、担当者名、連絡先など動的取得）
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 2. 認証ユーザー（本人確認用）
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL, -- super_admin / store_owner
      store_id TEXT,      -- store_owner の場合の所轄店舗ID
      display_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 3. 認証セッション（暗号論的トークン）
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      store_id TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- 4. 施設公開情報（一般・店舗ポータル閲覧用）
    CREATE TABLE IF NOT EXISTS spots_public (
      spot_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_kana TEXT NOT NULL,
      pref_code TEXT NOT NULL,
      city_code TEXT NOT NULL,
      region_id TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      category TEXT NOT NULL,
      official_url TEXT,
      experience TEXT NOT NULL,
      business_hours TEXT,
      holiday TEXT,
      reservation_req TEXT,
      notice TEXT,
      category_type TEXT NOT NULL, -- PARTNER_STORE / COOPERATIVE_SPOT / ADMIN_CANDIDATE / STORE_NOMINATED
      network_status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT / PENDING_REVIEW / ACTIVE / PAUSED
      is_video_ready INTEGER NOT NULL DEFAULT 0, -- 0:不可, 1:可能（サーバー判定）
      is_test_data INTEGER NOT NULL DEFAULT 0,  -- 0:実データ, 1:受入テスト用
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 5. 施設非公開情報（担当者・連絡先・内部メモ：Web直接アクセス不可）
    CREATE TABLE IF NOT EXISTS spots_private (
      spot_id TEXT PRIMARY KEY,
      contact_person_name TEXT,
      contact_person_role TEXT,
      contact_phone TEXT,
      contact_email TEXT,
      internal_memo TEXT,
      source_info_verified_at TEXT,
      registration_channel TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 6. 許可証跡（ネットワーク共通許可 vs 個別許可）
    CREATE TABLE IF NOT EXISTS spot_permissions (
      permission_id TEXT PRIMARY KEY,
      spot_id TEXT NOT NULL,
      permission_type TEXT NOT NULL, -- COMMON（共通） / INDIVIDUAL（個別）
      granter_name TEXT NOT NULL,
      granter_role TEXT NOT NULL,
      granted_at TEXT NOT NULL,
      terms_version TEXT NOT NULL,
      target_store_ids TEXT,         -- JSON array: 個別許可時の対象店舗IDリスト（COMMON時は空）
      allowed_sns TEXT NOT NULL,     -- JSON array: ["instagram", "tiktok", "youtube"]
      character_composite_scope TEXT NOT NULL,
      is_one_time INTEGER NOT NULL DEFAULT 0, -- 0:継続, 1:今回限り
      valid_from TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      post_expiration_policy TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE / EXPIRED / REVOKED
      revocation_reason TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 7. 施設素材メタ情報
    CREATE TABLE IF NOT EXISTS spot_assets (
      asset_id TEXT PRIMARY KEY,
      spot_id TEXT NOT NULL,
      asset_type TEXT NOT NULL, -- image / video
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_path TEXT NOT NULL,  -- private_storage/uploads/xxx
      caption TEXT,
      copyright_owner TEXT NOT NULL,
      inspected_status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING / APPROVED / REJECTED
      inspected_at TEXT,
      inspected_by TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 8. 紹介先確認セキュアトークン（推測困難・有効期限・失効・操作制限）
    CREATE TABLE IF NOT EXISTS spot_tokens (
      token TEXT PRIMARY KEY,
      spot_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      allowed_actions TEXT NOT NULL, -- JSON array: ["view", "submit_assets", "consent", "decline"]
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 8-B. 招待URL。紹介する店舗は相手の素材を入力せず、URLだけを渡す。
    CREATE TABLE IF NOT EXISTS network_invitations (
      invitation_id TEXT PRIMARY KEY,
      invite_token TEXT UNIQUE NOT NULL,
      source_store_id TEXT NOT NULL,
      recipient_note TEXT,
      recipient_customer_visit_confirmed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING / REGISTERED / EXPIRED / CANCELLED
      spot_id TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      registered_at TEXT
    );

    -- 8-C. 参加企業・店舗自身を、紹介先企業リストにも掲載するための紐付け。
    CREATE TABLE IF NOT EXISTS participant_spot_profiles (
      store_id TEXT PRIMARY KEY,
      spot_id TEXT UNIQUE NOT NULL,
      listing_consent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 9. 新規施設推薦履歴
    CREATE TABLE IF NOT EXISTS spot_nominations (
      nomination_id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL,
      spot_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      experience_target TEXT NOT NULL,
      relationship TEXT,
      allow_name_disclosure INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING / CONTACTED / APPROVED / REJECTED
      created_at TEXT NOT NULL
    );

    -- 10. ご縁関係エッジ（店舗と施設、店舗と店舗の継続関係）
    CREATE TABLE IF NOT EXISTS goen_edges (
      edge_id TEXT PRIMARY KEY,
      source_store_id TEXT NOT NULL,
      target_spot_id TEXT NOT NULL,
      status TEXT NOT NULL, -- NOMINATED / CONSENTED / FEATURED / TERMINATED
      public_setting INTEGER NOT NULL DEFAULT 1, -- 0:非公開, 1:双方承諾済・公開
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(source_store_id, target_spot_id)
    );

    -- 11. ご縁イベント履歴（推薦、許可、選定、納品、投稿確認、停止）
    CREATE TABLE IF NOT EXISTS goen_events (
      event_id TEXT PRIMARY KEY,
      edge_id TEXT NOT NULL,
      event_type TEXT NOT NULL, -- NOMINATED / PERMITTED / SELECTED / DELIVERED / POSTED_CONFIRMED / SUSPENDED
      details TEXT, -- JSON
      project_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (edge_id) REFERENCES goen_edges(edge_id) ON DELETE CASCADE
    );

    -- 12. 連絡タスク（Firestore: contact_tasks 準拠）
    CREATE TABLE IF NOT EXISTS contact_tasks (
      task_id TEXT PRIMARY KEY,
      spot_id TEXT NOT NULL,
      store_id TEXT,
      goen_edge_id TEXT,
      video_project_id TEXT,
      contact_type TEXT NOT NULL, -- PERMISSION_REQUEST / SELECTION_NOTICE / PUBLICATION_NOTICE / OPERATIONAL_NOTICE / SERVICE_INFORMATION
      channel TEXT NOT NULL, -- EMAIL / LINE / FORM / PHONE
      template_id TEXT,
      recipient_id TEXT,
      recipient_address_masked TEXT,
      delivery_mode TEXT NOT NULL DEFAULT 'SANDBOX', -- SANDBOX / LIVE_SEND / MANUAL / TEST_SEND
      approval_status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT / PREVIEWED / APPROVED / REJECTED
      delivery_status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT / PREVIEWED / APPROVED / QUEUED / SENT / DELIVERED / BOUNCED / COMPLAINT / FAILED / MANUALLY_SENT / STOPPED
      created_by TEXT NOT NULL,
      approved_by TEXT,
      sent_by TEXT,
      created_at TEXT NOT NULL,
      approved_at TEXT,
      sent_at TEXT,
      provider_message_id TEXT,
      error_code TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE,
      draft_subject TEXT NOT NULL,
      draft_body TEXT NOT NULL,
      token TEXT,
      metadata TEXT, -- JSON
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 12-B. 連絡停止・希望設定（Firestore: contact_preferences 準拠）
    CREATE TABLE IF NOT EXISTS contact_preferences (
      spot_id TEXT PRIMARY KEY,
      email_enabled INTEGER NOT NULL DEFAULT 1,
      line_enabled INTEGER NOT NULL DEFAULT 0,
      line_user_id TEXT,
      permission_request_enabled INTEGER NOT NULL DEFAULT 1,
      selection_notice_enabled INTEGER NOT NULL DEFAULT 1,
      publication_notice_enabled INTEGER NOT NULL DEFAULT 1,
      sales_information_enabled INTEGER NOT NULL DEFAULT 0, -- 営業案内はデフォルトOFF
      preferred_channel TEXT NOT NULL DEFAULT 'EMAIL',
      stop_reason TEXT,
      stopped_at TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 12-C. 連絡イベント履歴（追記専用監査ログ・上書き禁止 / Firestore: contact_events 準拠）
    CREATE TABLE IF NOT EXISTS contact_events (
      event_id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      spot_id TEXT NOT NULL,
      event_type TEXT NOT NULL, -- REQUESTED / PREVIEWED / APPROVED / QUEUED / SENT / DELIVERED / BOUNCED / COMPLAINT / FAILED / MANUALLY_SENT / STOPPED
      details TEXT, -- JSON
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 13. 通知（管理画面内お知らせ / 外部連絡文面 / 手動送信済みの厳格分離）
    CREATE TABLE IF NOT EXISTS notifications (
      notif_id TEXT PRIMARY KEY,
      category TEXT NOT NULL, -- IN_APP_NOTIFICATION / DRAFT_MESSAGE / MANUAL_SENT_RECORD
      recipient_type TEXT NOT NULL, -- ADMIN / STORE / SPOT
      recipient_id TEXT NOT NULL,   -- ADMIN, C001, SPOT_01 等
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      metadata TEXT, -- JSON: project_id, post_url, granter_name 等
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 14. 月間動画プロジェクト（4本枠・結びつけ情報）
    CREATE TABLE IF NOT EXISTS video_projects (
      project_id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL,
      month TEXT NOT NULL,
      slot_no INTEGER NOT NULL,
      type TEXT NOT NULL, -- self / neighbor
      theme_category TEXT,
      title TEXT NOT NULL,
      target_spot_id TEXT,
      permission_id TEXT,
      character_id TEXT NOT NULL,
      costume_id TEXT NOT NULL,
      status TEXT NOT NULL,
      video_url TEXT,
      delivery_date TEXT,
      caption TEXT,
      hashtags TEXT,
      sns_post_url TEXT,
      sns_posted INTEGER NOT NULL DEFAULT 0,
      metrics TEXT, -- JSON
      updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1 -- 楽観的ロック
    );

    -- 15. 紹介先登録から自動で作る動画制作キュー。
    -- 実際のレンダリング処理は別ワーカーがこのキューだけを取得して実行する。
    CREATE TABLE IF NOT EXISTS video_production_jobs (
      job_id TEXT PRIMARY KEY,
      spot_id TEXT NOT NULL,
      source_store_id TEXT,
      permission_id TEXT NOT NULL,
      status TEXT NOT NULL, -- READY_FOR_SCRIPT / SCRIPT_READY / RENDERING / DELIVERED / STOPPED
      trigger_reason TEXT NOT NULL,
      preview_url TEXT,
      spot_review_status TEXT NOT NULL DEFAULT 'NOT_REQUESTED', -- NOT_REQUESTED / PENDING / APPROVED / REVISION_REQUESTED / STOPPED
      review_notes TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      stopped_at TEXT,
      UNIQUE(spot_id, source_store_id, status),
      FOREIGN KEY (spot_id) REFERENCES spots_public(spot_id) ON DELETE CASCADE
    );

    -- 16. 紹介元企業・店舗から運営へ送る、自店・紹介先動画の実制作依頼。
    CREATE TABLE IF NOT EXISTS video_production_requests (
      request_id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL,
      request_type TEXT NOT NULL, -- SELF / NEIGHBOR
      target_spot_id TEXT,
      theme_title TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'WAITING_FOR_ASSETS', -- WAITING_FOR_ASSETS / SUBMITTED / IN_PRODUCTION / COMPLETED / CANCELLED
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS video_production_request_assets (
      request_asset_id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_path TEXT NOT NULL,
      caption TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES video_production_requests(request_id) ON DELETE CASCADE
    );
  `);

  // 既存の検証DBを壊さず、ネットワーク公開状態を追加する。
  try {
    db.exec("ALTER TABLE spots_public ADD COLUMN network_status TEXT NOT NULL DEFAULT 'DRAFT'");
  } catch (e) {
    // 既に追加済みの場合は何もしない
  }
  for (const statement of [
    "ALTER TABLE video_production_jobs ADD COLUMN preview_url TEXT",
    "ALTER TABLE video_production_jobs ADD COLUMN spot_review_status TEXT NOT NULL DEFAULT 'NOT_REQUESTED'",
    "ALTER TABLE video_production_jobs ADD COLUMN review_notes TEXT",
    "ALTER TABLE video_production_jobs ADD COLUMN reviewed_at TEXT",
    "ALTER TABLE network_invitations ADD COLUMN recipient_customer_visit_confirmed INTEGER NOT NULL DEFAULT 0"
  ]) {
    try { db.exec(statement); } catch (_) { /* 既存DBでは追加済み */ }
  }

  seedInitialData();
}

/**
 * 初期データ投入（認証ユーザー・システム設定・既存施設の未許可移行）
 */
function seedInitialData() {
  // システム設定（運営者名・担当者名の動的設定）
  const getSetting = db.prepare('SELECT value FROM system_settings WHERE key = ?');
  if (!getSetting.get('operator_info')) {
    db.prepare(`
      INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
    `).run(
      'operator_info',
      JSON.stringify({
        org_name: 'ご縁ガール運営事務局',
        contact_person: 'ご縁ガール運営担当',
        phone: '0287-00-0000',
        email: 'info@goengirl.com',
        website: 'https://goengirl.com'
      }),
      new Date().toISOString()
    );
  }

  // 初期ユーザー（本人確認用パスワードハッシュ：ソルト付きscrypt生成）
  const hashPass = (p) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(p, salt, 32);
    return `scrypt:${salt}:${derived.toString('hex')}`;
  };
  const getUser = db.prepare('SELECT id FROM users WHERE id = ?');

  // 本番環境（NODE_ENV === 'production'）では既知の平文パスワードフォールバックを完全禁止
  const isProd = process.env.NODE_ENV === 'production';
  function resolveInitialPassword(envVar, devDefault) {
    if (process.env[envVar]) {
      return process.env[envVar];
    }
    if (isProd) {
      throw new Error(`[CRITICAL SECURITY ERROR] 本番環境 (${envVar}) では初期パスワード環境変数の指定が必須です。固定フォールバックは許可されません。`);
    }
    return devDefault;
  }

  const adminPass = resolveInitialPassword('ADMIN_INITIAL_PASSWORD', 'admin_secret_2026');
  const c001Pass = resolveInitialPassword('C001_INITIAL_PASSWORD', 'c001_secret_2026');
  const c002Pass = resolveInitialPassword('C002_INITIAL_PASSWORD', 'c002_secret_2026');
  const c003Pass = resolveInitialPassword('C003_INITIAL_PASSWORD', 'c003_secret_2026');

  if (!getUser.get('USR_ADMIN')) {
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, store_id, display_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('USR_ADMIN', 'admin', hashPass(adminPass), 'super_admin', null, '運営本部 管理者', new Date().toISOString());
  }
  if (!getUser.get('USR_C001')) {
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, store_id, display_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('USR_C001', 'hotel_c001', hashPass(c001Pass), 'store_owner', 'C001', '那須ミッドシティホテル 担当', new Date().toISOString());
  }
  if (!getUser.get('USR_C002')) {
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, store_id, display_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('USR_C002', 'temple_c002', hashPass(c002Pass), 'store_owner', 'C002', '高野山真言宗 高福寺 担当', new Date().toISOString());
  }
  if (!getUser.get('USR_C003')) {
    db.prepare(`
      INSERT INTO users (id, username, password_hash, role, store_id, display_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('USR_C003', 'temple_c003', hashPass(c003Pass), 'store_owner', 'C003', '光丸山法輪寺 担当', new Date().toISOString());
  }

  // 既存4施設を「未許可・制作不可」として移行（架空証跡は補完しない）
  const getSpot = db.prepare('SELECT spot_id FROM spots_public WHERE spot_id = ?');

  const initialSpots = [
    {
      spot_id: 'SPOT_01',
      name: '手打ち蕎麦処 柏屋',
      name_kana: 'てうちそばどころ かしわや',
      pref_code: '09',
      city_code: '09213',
      region_id: 'REG_NASUSHIOBARA',
      address: '栃木県那須塩原市大原間西1-12-8',
      lat: 36.9312,
      lng: 140.0210,
      category: '飲食店（十割蕎麦）',
      official_url: '',
      experience: '毎朝石臼で挽く芳醇な香りの十割蕎麦と鴨せいろ体験',
      business_hours: '11:00〜15:00',
      holiday: '木曜日',
      reservation_req: '予約不可・先着順',
      notice: '混雑時は早めにそばが売り切れる場合がございます',
      category_type: 'COOPERATIVE_SPOT',
      is_video_ready: 0
    },
    {
      spot_id: 'SPOT_02',
      name: '那須高原パン工房 ベルフルール',
      name_kana: 'なすこうげんぱんこうぼう べるふるーる',
      pref_code: '09',
      city_code: '09407',
      region_id: 'REG_NASUMACHI',
      address: '栃木県那須郡那須町湯本494-15',
      lat: 37.0421,
      lng: 139.9880,
      category: 'ベーカリー・カフェ',
      official_url: '',
      experience: '契約農家の完熟とちおとめを練り込んだプレミアムブレッド',
      business_hours: '9:00〜17:00',
      holiday: '年中無休',
      reservation_req: 'なし',
      notice: 'パンの焼き上がり時間によりラインナップが変わります',
      category_type: 'COOPERATIVE_SPOT',
      is_video_ready: 0
    },
    {
      spot_id: 'SPOT_03',
      name: '黒磯ブロートハイム',
      name_kana: 'くろいそぶろーとはいむ',
      pref_code: '09',
      city_code: '09213',
      region_id: 'REG_NASUSHIOBARA',
      address: '栃木県那須塩原市本町5-2',
      lat: 36.9698,
      lng: 140.0612,
      category: 'ドイツパン・デリ',
      official_url: '',
      experience: '石窯で焼き上げる本格ブレッツェルと自家製ソーセージ',
      business_hours: '10:00〜18:00',
      holiday: '月・火曜日',
      reservation_req: 'なし',
      notice: '',
      category_type: 'COOPERATIVE_SPOT',
      is_video_ready: 0
    },
    {
      spot_id: 'SPOT_04',
      name: '大田原とうがらしの郷 吉岡食品',
      name_kana: 'おおたわらとうがらしのさと よしおかぞくひん',
      pref_code: '09',
      city_code: '09210',
      region_id: 'REG_OTAWARA',
      address: '栃木県大田原市山中',
      lat: 36.8711,
      lng: 140.0155,
      category: 'ご当地特産品・直売処',
      official_url: '',
      experience: '日本一の辛さを誇る「栃木三鷹とうがらし」の焙煎見学と特製一味調合',
      business_hours: '9:00〜17:00',
      holiday: '土・日・祝日',
      reservation_req: '見学は要事前問い合わせ',
      notice: '',
      category_type: 'COOPERATIVE_SPOT',
      is_video_ready: 0
    }
  ];

  for (const s of initialSpots) {
    if (!getSpot.get(s.spot_id)) {
      db.prepare(`
        INSERT INTO spots_public (
          spot_id, name, name_kana, pref_code, city_code, region_id, address, lat, lng,
          category, official_url, experience, business_hours, holiday, reservation_req,
          notice, category_type, is_video_ready, is_test_data, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        s.spot_id, s.name, s.name_kana, s.pref_code, s.city_code, s.region_id, s.address, s.lat, s.lng,
        s.category, s.official_url, s.experience, s.business_hours, s.holiday, s.reservation_req,
        s.notice, s.category_type, s.is_video_ready, new Date().toISOString(), new Date().toISOString()
      );

      db.prepare(`
        INSERT INTO spots_private (
          spot_id, contact_person_name, contact_person_role, contact_phone, contact_email,
          internal_memo, source_info_verified_at, registration_channel, updated_at
        ) VALUES (?, '', '', '', '', '過去コードより移行（未許可・制作不可）', '', 'SYSTEM_MIGRATION', ?)
      `).run(s.spot_id, new Date().toISOString());

      // 連絡停止・希望初期設定（営業案内はデフォルトOFF）
      const getPref = db.prepare('SELECT spot_id FROM contact_preferences WHERE spot_id = ?');
      if (!getPref.get(s.spot_id)) {
        db.prepare(`
          INSERT INTO contact_preferences (
            spot_id, email_enabled, line_enabled, line_user_id,
            permission_request_enabled, selection_notice_enabled, publication_notice_enabled,
            sales_information_enabled, preferred_channel, updated_at
          ) VALUES (?, 1, 0, NULL, 1, 1, 1, 0, 'EMAIL', ?)
        `).run(s.spot_id, new Date().toISOString());
      }
    }
  }

  // SPOT_02 をLINE連携済み施設としてシード（LINE通知テスト用）
  db.prepare(`
    UPDATE contact_preferences
    SET line_enabled = 1, line_user_id = 'U_LINE_BELLFLEUR_99', preferred_channel = 'LINE'
    WHERE spot_id = 'SPOT_02'
  `).run();
}

initSchema();

module.exports = {
  db,
  PRIVATE_STORAGE_DIR,
  UPLOADS_DIR
};
