/**
 * ご縁ガール 28コレクション対応 データストア＆ステータス定数
 */

const VIDEO_STATUS = {
  PRE_PLAN: "企画前",
  PLANNING: "企画作成中",
  WAIT_STORE_PLAN: "店舗確認待ち",
  WAIT_ASSET: "素材待ち",
  WAIT_PERMISSION: "掲載許可待ち",
  SCRIPTING: "台本作成中",
  WAIT_ADMIN_SCRIPT: "運営台本確認待ち",
  VOICE_GENERATING: "音声生成中",
  WAIT_AI_GEN: "AI動画生成待ち",
  AI_GENERATING: "AI動画生成中",
  INSPECTING: "自動検査中",
  REGENERATING: "再生成中",
  EDITING: "編集中",
  WAIT_ADMIN_REVIEW: "運営確認待ち",
  WAIT_STORE_REVIEW: "店舗確認待ち",
  REVISING: "修正中",
  APPROVED: "承認済み",
  DELIVERED: "納品済み",
  POSTED: "投稿済み",
  ON_HOLD: "保留",
  ERROR: "エラー",
  TERMINATED: "契約終了"
};

// 企画分類（自店舗体験・1テーマ1体験1行動）
const THEME_CATEGORIES = [
  "ここでしかできない体験",
  "初めて訪れる人が楽しめること",
  "人気の商品・料理・客室・プラン",
  "スタッフのおすすめ",
  "意外な歴史・秘密",
  "制作・調理・準備の裏側",
  "季節限定の楽しみ",
  "特定の時間に楽しめること",
  "キャラクターと一緒に体験する内容",
  "パネルとの記念撮影",
  "現地チェックイン",
  "ご縁ポイント",
  "現地で入手できるもの",
  "次の設置場所への案内"
];

// 他施設紹介先マスター（掲載許諾管理済み・Google/SNS無断取得ゼロ）
const APPROVED_SPOTS_MASTER = [
  {
    spot_id: "SPOT_01",
    name: "手打ち蕎麦処 柏屋",
    region_id: "REG_NASUSHIOBARA",
    region_name: "那須塩原市",
    category: "飲食店（石臼挽き十割蕎麦）",
    distance_from_c001: "車で5分 (2.1km)",
    travel_time: "5分",
    experience: "毎朝石臼で挽く芳醇な香りの十割蕎麦と鴨せいろ体験",
    reason: "ホテル宿泊者のランチに一番選ばれている、地元民熱愛の名店",
    permission_status: "許可済み", // 許可依頼前 / 許可依頼中 / 条件付き許可 / 許可済み / 不許可 / 許可期限切れ
    permission_date: "2026-08-15",
    permission_expires: "2027-08-14",
    licensed_asset_ids: ["ASSET_KASHIWAYA_EXTERIOR_01", "ASSET_KASHIWAYA_SOBA_01"],
    character_id: "CHAR_MILK",
    next_destination: "那須塩原駅西口駅前広場（狩野みるくパネル）",
    past_featured_count: 3
  },
  {
    spot_id: "SPOT_02",
    name: "那須高原パン工房 ベルフルール",
    region_id: "REG_NASUMACHI",
    region_name: "那須町",
    category: "ベーカリー・お土産",
    distance_from_c001: "車で15分 (8.5km)",
    travel_time: "15分",
    experience: "契約農家の完熟とちおとめを練り込んだプレミアムブレッド",
    reason: "チェックアウト後のお土産購入スポットとして女性・ファミリーに絶賛",
    permission_status: "許可済み",
    permission_date: "2026-08-20",
    permission_expires: "2027-08-19",
    licensed_asset_ids: ["ASSET_BELLE_EXTERIOR_01", "ASSET_BELLE_BREAD_01"],
    character_id: "CHAR_TSUTSUJI",
    next_destination: "高野山真言宗 高福寺（つつじ等身大パネル）",
    past_featured_count: 2
  },
  {
    spot_id: "SPOT_03",
    name: "黒磯ブロートハイム",
    region_id: "REG_NASUSHIOBARA",
    region_name: "那須塩原市",
    category: "ドイツパン・デリ",
    distance_from_c001: "電車1駅＋徒歩4分 (4.2km)",
    travel_time: "10分",
    experience: "石窯で焼き上げる本格ブレッツェルと自家製ソーセージ",
    reason: "黒磯レトロカフェ街の街歩きのお供に最適",
    permission_status: "許可済み",
    permission_date: "2026-09-01",
    permission_expires: "2027-08-31",
    licensed_asset_ids: ["ASSET_BROTHEIM_EXTERIOR_01"],
    character_id: "CHAR_MILK",
    next_destination: "那須ミッドシティホテル ロビー",
    past_featured_count: 1
  },
  {
    spot_id: "SPOT_04",
    name: "大田原とうがらしの郷 吉岡食品",
    region_id: "REG_OTAWARA",
    region_name: "大田原市",
    category: "ご当地特産品・直売処",
    distance_from_c001: "車で22分 (13km)",
    travel_time: "22分",
    experience: "日本一の辛さを誇る「栃木三鷹とうがらし」の焙煎見学と特製一味調合",
    reason: "大田原市の守護ガール「大俵ちか」の聖地巡礼コラボ先",
    permission_status: "許可済み",
    permission_date: "2026-08-10",
    permission_expires: "2027-08-09",
    licensed_asset_ids: ["ASSET_YOSHIOKA_EXTERIOR_01", "ASSET_YOSHIOKA_SPICE_01"],
    character_id: "CHAR_CHIKA",
    next_destination: "光丸山法輪寺（大俵ちか天狗パネル）",
    past_featured_count: 4
  }
];

// 初期12本（3店舗 × 月4本）のプロジェクトデータ生成
function generateInitialMonthlyProjects() {
  return [];
}

const VIDEO_STORAGE_KEY = "goen_girl_video_production_db_v1";

class VideoProductionStore {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(VIDEO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.projects)) {
          // 例題・仮プロジェクトを排除
          const before = parsed.projects.length;
          parsed.projects = parsed.projects.filter(p => p && p.project_id && !p.project_id.startsWith("PROJ_202609_"));
          if (parsed.projects.length !== before) {
            localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(parsed));
          }
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to load video production DB:", e);
    }

    const initial = {
      projects: [],
      spots: APPROVED_SPOTS_MASTER,
      costumes: COSTUME_MASTER,
      bindings: CHARACTER_BINDINGS,
      characters: CHARACTER_MASTER,
      metrics: {
        total_contract_stores: 0,
        target_monthly_videos: 0,
        completed_videos: 0,
        review_pending: 0,
        in_production: 0,
        api_cost_jpy: 0,
        cost_per_video_jpy: 0
      },
      audit_logs: []
    };
    return initial;
  }

  // 既にブラウザへ保存された旧デモデータにも、新しい納品サンプル動画を反映する。
  migrateMidcityDemoVideos(data) {
    const demoVideos = {
      PROJ_202609_C001_01: '../assets/nasu-midcity-demo-01-web.mp4',
      PROJ_202609_C001_02: '../assets/nasu-midcity-demo-02-web.mp4',
      PROJ_202609_C001_03: '../assets/nasu-midcity-demo-03-web.mp4'
    };
    const demoDeliveryTypes = {
      PROJ_202609_C001_01: 'FINAL_DEMO',
      PROJ_202609_C001_02: 'FINAL_DEMO',
      PROJ_202609_C001_03: 'PREVIEW_DEMO'
    };
    let changed = false;
    for (const project of data.projects || []) {
      if (!demoVideos[project.project_id]) continue;
      if (project.video_url !== demoVideos[project.project_id] || project.is_demo_delivery !== true) {
        project.video_url = demoVideos[project.project_id];
        project.is_demo_delivery = true;
        changed = true;
      }
      if (project.delivery_type !== demoDeliveryTypes[project.project_id]) {
        project.delivery_type = demoDeliveryTypes[project.project_id];
        changed = true;
      }
      if (project.project_id === 'PROJ_202609_C001_03' && project.status === VIDEO_STATUS.APPROVED) {
        project.status = VIDEO_STATUS.WAIT_STORE_REVIEW;
        changed = true;
      }
    }
    if (changed) this.save(data);
  }

  save(data) {
    try {
      this.data = data;
      localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error("Failed to save video production DB:", e);
    }
  }

  getProjects(filterStoreId = "ALL") {
    if (!this.data || !this.data.projects) return [];
    if (filterStoreId === "ALL") return this.data.projects;
    return this.data.projects.filter(p => p.store_id === filterStoreId);
  }

  getProjectById(projectId) {
    return (this.data.projects || []).find(p => p.project_id === projectId);
  }

  updateProject(projectId, updates) {
    const p = this.getProjectById(projectId);
    if (!p) return false;
    Object.assign(p, updates);
    p.updated_at = new Date().toISOString();
    this.save(this.data);
    return true;
  }

  addAuditLog(action, details, user = "運営責任者 (菊地)") {
    if (!this.data.audit_logs) this.data.audit_logs = [];
    this.data.audit_logs.unshift({
      id: "LOG_" + Date.now(),
      timestamp: new Date().toLocaleString("ja-JP"),
      user,
      action,
      details
    });
    this.save(this.data);
  }
}

if (typeof window !== "undefined") {
  window.VIDEO_STATUS = VIDEO_STATUS;
  window.THEME_CATEGORIES = THEME_CATEGORIES;
  window.APPROVED_SPOTS_MASTER = APPROVED_SPOTS_MASTER;
  window.VideoProductionStore = VideoProductionStore;
  window.videoStore = new VideoProductionStore();
}
