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
const APPROVED_SPOTS_MASTER = [];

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
        if (parsed) {
          if (!parsed.requests) parsed.requests = [];
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to load video production DB:", e);
    }

    const initial = {
      projects: [],
      requests: [],
      spots: [],
      costumes: typeof COSTUME_MASTER !== 'undefined' ? COSTUME_MASTER : {},
      bindings: typeof CHARACTER_BINDINGS !== 'undefined' ? CHARACTER_BINDINGS : {},
      characters: typeof CHARACTER_MASTER !== 'undefined' ? CHARACTER_MASTER : {},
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
  migrateMidcityDemoVideos(data) {}

  addProject(project) {
    if (!this.data.projects) this.data.projects = [];
    this.data.projects.unshift(project);
    this.save(this.data);
    return project;
  }

  deleteProject(projectId) {
    if (!this.data.projects) return;
    this.data.projects = this.data.projects.filter(p => p.project_id !== projectId);
    this.save(this.data);
  }

  addRequest(req) {
    if (!this.data.requests) this.data.requests = [];
    this.data.requests.unshift(req);
    this.save(this.data);
    return req;
  }

  getRequests(storeId = "ALL") {
    if (!this.data.requests) this.data.requests = [];
    if (!storeId || storeId === "ALL") return this.data.requests;
    return this.data.requests.filter(r => r.store_id === storeId || r.store_name === storeId);
  }

  updateRequest(requestId, updates) {
    if (!this.data.requests) return;
    const idx = this.data.requests.findIndex(r => r.id === requestId);
    if (idx !== -1) {
      this.data.requests[idx] = { ...this.data.requests[idx], ...updates };
      this.save(this.data);
    }
  }

  _old_migrateMidcityDemoVideos(data) {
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
