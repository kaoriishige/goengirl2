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

// 初期プロジェクトデータ生成（那須ミッドシティホテル 4本構成・サクセス研究社 近隣紹介動画を含む）
function generateInitialMonthlyProjects() {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [year, month] = currentMonth.split('-');
  return [
    {
      project_id: 'PROJ_' + year + month + '_C001_01',
      store_id: 'C001',
      store_name: '那須ミッドシティホテル',
      month: currentMonth,
      slot_no: 1,
      type: 'self',
      theme_category: '人気の商品・料理・客室・プラン',
      title: '朝食ビュッフェの特製フレンチトースト＆那須高原モーニング',
      hook_3sec: '那須に来たら絶対食べてほしい、ホテルの朝食フレンチトースト知ってる？',
      script_summary: '那須高原の新鮮なミルクと発酵バターをたっぷり染み込ませた特製フレンチトースト。朝の贅沢なひとときを専属キャラクターがお届けします。',
      character_id: 'CHAR_MILK',
      character_name: '狩野みるく',
      costume_id: 'COSTUME_C001_UNIFORM',
      costume_name: 'ホテル制服コラボ衣装',
      video_url: '',
      delivery_type: 'NONE',
      status: '動画未生成',
      caption: '那須塩原駅西口から徒歩3分の好立地！毎朝焼き上げる名物フレンチトーストと地元新鮮野菜のバイキングが大人気✨ 那須観光・ビジネスの拠点にぜひご利用ください！',
      hashtags: '#那須ミッドシティホテル #那須ホテル #那須グルメ #朝食ビュッフェ #ご縁ガール #ショート動画',
      created_at: new Date().toISOString()
    },
    {
      project_id: 'PROJ_' + year + month + '_C001_02',
      store_id: 'C001',
      store_name: '那須ミッドシティホテル',
      month: currentMonth,
      slot_no: 2,
      type: 'self',
      theme_category: '初めて訪れる人が楽しめること',
      title: '新幹線から徒歩3分！手ぶらで快適な那須観光拠点ステイ',
      hook_3sec: '新幹線を降りたら目の前！手ぶらで観光できる便利なホテルって？',
      script_summary: '那須塩原駅西口からわずか徒歩3分。無料Wi-Fi・広々客室・レンタカー手配もスムーズな観光拠点の魅力を分かりやすく案内。',
      character_id: 'CHAR_MILK',
      character_name: '狩野みるく',
      costume_id: 'COSTUME_C001_UNIFORM',
      costume_name: 'ホテル制服コラボ衣装',
      video_url: '',
      delivery_type: 'NONE',
      status: '動画未生成',
      caption: '新幹線を降りてすぐチェックイン！快適な客室と充実した設備で、那須の旅をストレスフリーにスタートできます🚅',
      hashtags: '#那須ミッドシティホテル #那須観光 #駅近ホテル #ご縁ガール #ショート動画',
      created_at: new Date().toISOString()
    },
    {
      project_id: 'PROJ_' + year + month + '_C001_03',
      store_id: 'C001',
      store_name: '那須ミッドシティホテル',
      month: currentMonth,
      slot_no: 3,
      type: 'spot',
      target_spot: 'サクセス研究社',
      target_spot_id: 'SPOT_1791851077045',
      theme_category: '近隣提携スポット紹介',
      title: '【近隣紹介】サクセス研究社 様の魅力PR・地域連携ショート動画',
      hook_3sec: 'ホテルから車ですぐ！那須塩原で注目の「サクセス研究社」さんをご紹介！',
      script_summary: '那須ミッドシティホテル近隣の提携スポット「サクセス研究社」様をご紹介！店舗様が登録された公式素材とこだわり要望をもとに専属キャラクター（狩野みるく）が地域の魅力を発信します。',
      character_id: 'CHAR_MILK',
      character_name: '狩野みるく',
      costume_id: 'COSTUME_C001_UNIFORM',
      costume_name: 'ホテル制服コラボ衣装',
      video_url: '',
      delivery_type: 'NONE',
      status: '動画未生成',
      caption: '【サクセス研究社 × ご縁ガール】\n那須塩原市上厚崎の注目企業『サクセス研究社』様を、狩野みるくがご紹介！✨\n地域の皆様を力強くサポートする魅力と確かな実績をお届けします。\n素敵なご縁が結ばれますように🕊️ ぜひ公式情報をチェックしてみてくださいね！',
      hashtags: '#サクセス研究社 #那須ミッドシティホテル #那須塩原 #コンサルティング #ご縁ガール #地域活性化 #ショート動画',
      created_at: new Date().toISOString()
    },
    {
      project_id: 'PROJ_' + year + month + '_C001_04',
      store_id: 'C001',
      store_name: '那須ミッドシティホテル',
      month: currentMonth,
      slot_no: 4,
      type: 'spot',
      target_spot: '那須高原 南ヶ丘牧場',
      theme_category: '近隣提携スポット紹介',
      title: '【近隣紹介】ホテルから車で15分！南ヶ丘牧場の濃厚プレミアムソフト',
      hook_3sec: 'ホテルからドライブ15分！日本に0.5%しかいない幻の牛のミルクって？',
      script_summary: '提携ホテルからアクセス抜群の南ヶ丘牧場。入場無料で楽しめる動物ふれあいと、超濃厚なガーンジィ牛プレミアムソフトをご紹介！',
      character_id: 'CHAR_MILK',
      character_name: '狩野みるく',
      costume_id: 'COSTUME_C001_UNIFORM',
      costume_name: 'ホテル制服コラボ衣装',
      video_url: '',
      delivery_type: 'NONE',
      status: '動画未生成',
      caption: '那須旅行なら絶対に外せない人気スポット！入場無料で動物たちとふれあえて、名物の濃厚ガーンジィゴールデンミルクソフトは絶品です🍦',
      hashtags: '#南ヶ丘牧場 #那須ミッドシティホテル #那須高原 #牧場スイーツ #ご縁ガール #ショート動画',
      created_at: new Date().toISOString()
    }
  ];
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
          const initList = generateInitialMonthlyProjects();
          if (!parsed.projects || parsed.projects.length === 0) {
            parsed.projects = initList;
            localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(parsed));
          } else {
            let changed = false;
            // 既存データから勝手に紐付けられたダミー動画URL（../assets/）を完全に抹消
            parsed.projects.forEach(p => {
              if (p.video_url && p.video_url.includes('../assets/')) {
                p.video_url = '';
                p.delivery_type = 'NONE';
                if (p.status === '納品済み') p.status = '動画未生成';
                changed = true;
              }
            });
            // 那須ミッドシティホテル（C001）の初期4本（サクセス研究社含む）を確実に同期
            initList.forEach(initP => {
              const exists = parsed.projects.some(p => p.project_id === initP.project_id || (initP.target_spot && p.target_spot === initP.target_spot));
              if (!exists) {
                parsed.projects.push(initP);
                changed = true;
              }
            });
            const c001Projects = parsed.projects.filter(p => p.store_id === 'C001');
            if (c001Projects.length < 4) {
              initList.forEach(initP => {
                if (!parsed.projects.some(p => p.project_id === initP.project_id)) {
                  parsed.projects.push(initP);
                  changed = true;
                }
              });
            }
            if (changed) {
              localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(parsed));
            }
          }
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to load video production DB:", e);
    }

    const initial = {
      projects: generateInitialMonthlyProjects(),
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
    if (!this.data) this.data = { projects: [], requests: [] };
    if (!this.data.projects || this.data.projects.length === 0) {
      this.data.projects = generateInitialMonthlyProjects();
      this.save(this.data);
    } else {
      let changed = false;
      const initList = generateInitialMonthlyProjects();
      // サクセス研究社などの初期企画が欠落していれば補完
      initList.forEach(initP => {
        const exists = this.data.projects.some(p => p.project_id === initP.project_id || (initP.target_spot && p.target_spot === initP.target_spot));
        if (!exists) {
          this.data.projects.push(initP);
          changed = true;
        }
      });
      const c001Count = this.data.projects.filter(p => p.store_id === 'C001').length;
      if (c001Count < 4) {
        initList.forEach(initP => {
          if (!this.data.projects.some(p => p.project_id === initP.project_id)) {
            this.data.projects.push(initP);
            changed = true;
          }
        });
      }
      if (changed) this.save(this.data);
    }
    if (filterStoreId === "ALL") return this.data.projects;
    return this.data.projects.filter(p => p.store_id && String(p.store_id).toUpperCase() === String(filterStoreId).toUpperCase());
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

  generateAutoMonthlyPipeline(storeId = "C001", storeName = "那須ミッドシティホテル") {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const [year, month] = currentMonth.split("-");

    if (!this.data.projects) this.data.projects = [];

    const binding = (typeof CHARACTER_BINDINGS !== "undefined" && CHARACTER_BINDINGS[storeId]) || {
      store_id: storeId,
      store_name: storeName,
      character_id: "CHAR_MILK",
      character_name: "狩野みるく",
      costume_id: "COSTUME_C001_UNIFORM",
      costume_name: "ホテル制服コラボ衣装"
    };

    const newProjects = [
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_01",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 1,
        type: "self",
        theme_category: "人気の商品・料理・客室・プラン",
        title: "朝食ビュッフェの特製フレンチトースト＆那須高原モーニング",
        hook_3sec: "那須に来たら絶対食べてほしい、ホテルの朝食フレンチトースト知ってる？",
        script_summary: "那須高原の新鮮なミルクと発酵バターをたっぷり染み込ませた特製フレンチトースト。朝の贅沢なひとときを専属キャラクターがお届けします。",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      },
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_02",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 2,
        type: "self",
        theme_category: "初めて訪れる人が楽しめること",
        title: "新幹線から徒歩3分！手ぶらで快適な那須観光拠点ステイ",
        hook_3sec: "新幹線を降りたら目の前！手ぶらで観光できる便利なホテルって？",
        script_summary: "那須塩原駅西口からわずか徒歩3分。無料Wi-Fi・広々客室・レンタカー手配もスムーズな観光拠点の魅力を分かりやすく案内。",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      },
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_03",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 3,
        type: "spot",
        target_spot: "那須高原 南ヶ丘牧場",
        theme_category: "ここでしかできない体験",
        title: "ホテルから車で15分！南ヶ丘牧場の濃厚ガーンジィ牛ソフトクリーム",
        hook_3sec: "ホテルからドライブ15分！日本に0.5%しかいない幻の牛のミルクって？",
        script_summary: "提携ホテルからアクセス抜群の南ヶ丘牧場。入場無料で楽しめる動物ふれあいと、超濃厚なガーンジィ牛プレミアムソフトをご紹介！",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      },
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_04",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 4,
        type: "spot",
        target_spot: "1988 CAFE SHOZO",
        theme_category: "スタッフのおすすめ",
        title: "黒磯の街歩き定番！カフェ文化の聖地 SHOZO COFFEE 散歩案内",
        hook_3sec: "地元スタッフが本気でおすすめする、那須・黒磯のカフェの聖地ってどこ？",
        script_summary: "那須塩原駅から1駅の黒磯エリア。自家焙煎の豊かな珈琲アロマと焼き立てスコーンが評判の全国的人気カフェへご案内。",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      }
    ];

    this.data.projects = this.data.projects.filter(p => p.store_id !== storeId || p.month !== currentMonth);
    this.data.projects.unshift(...newProjects);
    this.save(this.data);
    this.addAuditLog("全自動パイプライン実行", "[" + storeName + "] の月間4本動画をAI企画相談〜確認用SAMPLE動画まで全自動生成完了");
    return newProjects;
  }

  simulateAutoApprove72h(storeId = "ALL") {
    let count = 0;
    (this.data.projects || []).forEach(p => {
      if ((storeId === "ALL" || p.store_id === storeId) && (p.status === "店舗確認待ち" || p.status === "運営確認待ち")) {
        p.status = "納品済み";
        p.delivery_type = "FINAL_DELIVERY";
        p.is_demo_delivery = false;
        p.delivery_date = new Date().toISOString().split("T")[0];
        count++;
      }
    });
    this.save(this.data);
    this.addAuditLog("72h自動承認実行", count + "件の動画を72時間タイムアウトとして自動本納品へ昇格");
    return count;
  }

}

if (typeof window !== "undefined") {
  window.VIDEO_STATUS = VIDEO_STATUS;
  window.THEME_CATEGORIES = THEME_CATEGORIES;
  window.APPROVED_SPOTS_MASTER = APPROVED_SPOTS_MASTER;
  window.VideoProductionStore = VideoProductionStore;
  window.generateInitialMonthlyProjects = generateInitialMonthlyProjects;
  window.videoStore = new VideoProductionStore();
}
