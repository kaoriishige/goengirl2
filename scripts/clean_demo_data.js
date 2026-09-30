/**
 * clean_demo_data.js
 * ご縁ガール プラットフォーム内の例題・デモデータ・仮登録データを一括削除・ゼロ状態化するスクリプト
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

// ============================================================================
// 1. partner/partner.js の例題データ削除
// ============================================================================
const partnerJsPath = path.join(rootDir, 'partner', 'partner.js');
let partnerJs = fs.readFileSync(partnerJsPath, 'utf8');

const cleanPartnerDb = `// デフォルトデータ（店舗初期データ：例題・仮データ完全排除のクリーン状態）
const DEFAULT_PARTNER_DB = {
  // C001: 那須ミッドシティホテル
  "C001": {
    info: {
      id: "C001",
      name: "那須ミッドシティホテル",
      industry: "ホテル・旅館",
      representative: "泉 道夫",
      phone: "0287671400",
      email: "izumi@nasu-midcity.com",
      address: "栃木県那須塩原市方京1-1-10",
      character: "狩野みるく",
      characterImg: "../assets/karino-milk.png",
      costume: "ホテル制服コラボ衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [],
    neighbors: [],
    inquiries: [],
    reservations: [],
    requests: []
  },

  // C002: 高野山真言宗 高福寺
  "C002": {
    info: {
      id: "C002",
      name: "高野山真言宗 高福寺",
      industry: "寺社・仏閣",
      representative: "住職",
      phone: "0287762247",
      email: "info@kofukuji-nasu.jp",
      address: "栃木県那須郡那須町大字高久甲578",
      character: "那須乃つつじ",
      characterImg: "../assets/nasuno-tsutsuji.png",
      costume: "参拝装束コラボ衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [],
    neighbors: [],
    inquiries: [],
    reservations: [],
    requests: []
  },

  // C003: 光丸山法輪寺
  "C003": {
    info: {
      id: "C003",
      name: "光丸山法輪寺",
      industry: "観光案内・寺社",
      representative: "案内窓口",
      phone: "0287238700",
      email: "info@ohtawara-tourism.jp",
      address: "栃木県大田原市佐良土1401",
      character: "大俵ちか",
      characterImg: "../assets/otawara-chika.png",
      costume: "天狗・西行桜ゆかりの特製衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [],
    neighbors: [],
    inquiries: [],
    reservations: [],
    requests: []
  }
};`;

const partnerDbStart = partnerJs.indexOf('// デフォルトデータ（店舗初期データ）');
const partnerDbEnd = partnerJs.indexOf('class PartnerStore');

if (partnerDbStart !== -1 && partnerDbEnd !== -1) {
  partnerJs = partnerJs.slice(0, partnerDbStart) + cleanPartnerDb + '\n\n' + partnerJs.slice(partnerDbEnd);
} else {
  console.error('Failed to locate DEFAULT_PARTNER_DB in partner.js');
}

const cleanDemoMethod = `  // 既存のブラウザキャッシュ内に残っている例題・デモデータを完全クリーンアップ
  cleanDemoData(partnerDb) {
    if (!partnerDb || typeof partnerDb !== "object") return false;
    let modified = false;
    for (const shopId in partnerDb) {
      const shop = partnerDb[shopId];
      if (!shop) continue;
      if (Array.isArray(shop.deliveries) && shop.deliveries.length > 0) {
        const before = shop.deliveries.length;
        shop.deliveries = shop.deliveries.filter(d => !["DELIV_01", "DELIV_02", "DELIV_03", "DELIV_04", "DELIV_01_C002", "DELIV_01_C003"].includes(d.id));
        if (shop.deliveries.length !== before) modified = true;
      }
      if (Array.isArray(shop.neighbors) && shop.neighbors.length > 0) {
        const before = shop.neighbors.length;
        shop.neighbors = shop.neighbors.filter(n => !["NB_01", "NB_02", "NB_03", "NB_C002_01", "NB_C002_02", "NB_C003_01"].includes(n.id));
        if (shop.neighbors.length !== before) modified = true;
      }
      if (Array.isArray(shop.inquiries) && shop.inquiries.length > 0) {
        const before = shop.inquiries.length;
        shop.inquiries = shop.inquiries.filter(i => !["INQ_01"].includes(i.id));
        if (shop.inquiries.length !== before) modified = true;
      }
      if (Array.isArray(shop.reservations) && shop.reservations.length > 0) {
        const before = shop.reservations.length;
        shop.reservations = shop.reservations.filter(r => !["RES-9801", "RES-9802", "RES-9803"].includes(r.id));
        if (shop.reservations.length !== before) modified = true;
      }
      if (Array.isArray(shop.requests) && shop.requests.length > 0) {
        const before = shop.requests.length;
        shop.requests = shop.requests.filter(r => !["REQ-01", "REQ-02"].includes(r.id));
        if (shop.requests.length !== before) modified = true;
      }
    }
    return modified;
  }

  load() {
    try {
      const stored = localStorage.getItem(PARTNER_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          const changed = this.cleanDemoData(parsed);
          if (changed) {
            localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(parsed));
          }
          if (parsed["C001"]) return parsed;
        }
      }
    } catch (e) {
      console.warn("Error loading partner DB:", e);
    }
    // 初期保存
    this.save(DEFAULT_PARTNER_DB);
    return JSON.parse(JSON.stringify(DEFAULT_PARTNER_DB));
  }`;

const loadStart = partnerJs.indexOf('  load() {');
const loadEnd = partnerJs.indexOf('  save(data) {');

if (loadStart !== -1 && loadEnd !== -1) {
  partnerJs = partnerJs.slice(0, loadStart) + cleanDemoMethod + '\n\n' + partnerJs.slice(loadEnd);
} else {
  console.error('Failed to locate load() in partner.js');
}

fs.writeFileSync(partnerJsPath, partnerJs, 'utf8');
console.log('✅ partner/partner.js updated');

// ============================================================================
// 2. partner/js/partner_monthly_video.js のデモバナー・表示更新
// ============================================================================
const partnerMonthlyVideoPath = path.join(rootDir, 'partner', 'js', 'partner_monthly_video.js');
let partnerMonthlyVideo = fs.readFileSync(partnerMonthlyVideoPath, 'utf8');

partnerMonthlyVideo = partnerMonthlyVideo.replace(
  /      <div style="background:#e0f2fe; border:1px solid #7dd3fc;[\s\S]*?これは納品画面の動作確認用サンプルです。\r?\n      <\/div>/,
  '      ${projects.length > 0 ? "" : \'<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:16px 20px; margin-bottom:18px; font-size:13px; color:#64748b; text-align:center;">現在、進行中または納品済みの動画はありません。</div>\'}'
);

fs.writeFileSync(partnerMonthlyVideoPath, partnerMonthlyVideo, 'utf8');
console.log('✅ partner/js/partner_monthly_video.js updated');

// ============================================================================
// 3. admin/admin.js のサプライチェーン発注例題削除
// ============================================================================
const adminJsPath = path.join(rootDir, 'admin', 'admin.js');
let adminJs = fs.readFileSync(adminJsPath, 'utf8');

// DEFAULT_SUPPLY_CHAIN_DATA の orders を空に
adminJs = adminJs.replace(
  /  orders: \[\r?\n    \{\r?\n      id: "ord_c001"[\s\S]*?storeTrackingNo: "-"\r?\n    \}\r?\n  \]/,
  '  orders: []'
);

// getSupplyChainDb で既存の ord_c001 等も自動クリーンアップ
const cleanSupplyDbMethod = `function getSupplyChainDb() {
  try {
    const raw = localStorage.getItem(SUPPLY_CHAIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.facilities && parsed.facilities.length > 0) {
        // 例題・仮注文データを排除
        if (Array.isArray(parsed.orders) && parsed.orders.length > 0) {
          const before = parsed.orders.length;
          parsed.orders = parsed.orders.filter(o => o && o.id && !["ord_c001", "ord_c002", "ord_c003"].includes(o.id));
          if (parsed.orders.length !== before) {
            localStorage.setItem(SUPPLY_CHAIN_STORAGE_KEY, JSON.stringify(parsed));
          }
        }
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Error loading supply chain DB:", e);
  }
  return JSON.parse(JSON.stringify(DEFAULT_SUPPLY_CHAIN_DATA));
}`;

adminJs = adminJs.replace(
  /function getSupplyChainDb\(\) \{[\s\S]*?return JSON\.parse\(JSON\.stringify\(DEFAULT_SUPPLY_CHAIN_DATA\)\);\r?\n\}/,
  cleanSupplyDbMethod
);

fs.writeFileSync(adminJsPath, adminJs, 'utf8');
console.log('✅ admin/admin.js updated');

// ============================================================================
// 4. admin/js/video_constants.js の月次12本デモプロジェクト削除
// ============================================================================
const videoConstantsPath = path.join(rootDir, 'admin', 'js', 'video_constants.js');
let videoConstants = fs.readFileSync(videoConstantsPath, 'utf8');

// generateInitialMonthlyProjects を空配列返却に
videoConstants = videoConstants.replace(
  /function generateInitialMonthlyProjects\(\) \{[\s\S]*?return plans;\r?\n\}/,
  'function generateInitialMonthlyProjects() {\n  return [];\n}'
);

// VideoProductionStore.load() でのクリーンアップ
const cleanVideoStoreLoad = `  load() {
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
  }`;

videoConstants = videoConstants.replace(
  /  load\(\) \{[\s\S]*?return initial;\r?\n  \}/,
  cleanVideoStoreLoad
);

fs.writeFileSync(videoConstantsPath, videoConstants, 'utf8');
console.log('✅ admin/js/video_constants.js updated');

// ============================================================================
// 5. member/hiroba.js の初期ダミー投稿例題削除
// ============================================================================
const hirobaJsPath = path.join(rootDir, 'member', 'hiroba.js');
let hirobaJs = fs.readFileSync(hirobaJsPath, 'utf8');

// INITIAL_HIROBA_POSTS から POST_DEMO_001 〜 004 を削除（完全クリーンな空配列に）
hirobaJs = hirobaJs.replace(
  /\/\/ 初期ダミー投稿データ（初回ロード時に登録）\r?\nconst INITIAL_HIROBA_POSTS = \[[\s\S]*?status: "active"\r?\n  \}\r?\n\];/,
  '// 初期投稿データ（※例題・ダミー投稿は完全排除のクリーン状態）\nconst INITIAL_HIROBA_POSTS = [];'
);

// getPosts で既存の POST_DEMO_ も自動クリーンアップ
const cleanHirobaGetPosts = `  getPosts() {
    try {
      const posts = JSON.parse(localStorage.getItem(HIROBA_KEYS.POSTS)) || [];
      if (Array.isArray(posts) && posts.length > 0) {
        const cleaned = posts.filter(p => p && p.id && !p.id.startsWith("POST_DEMO_"));
        if (cleaned.length !== posts.length) {
          localStorage.setItem(HIROBA_KEYS.POSTS, JSON.stringify(cleaned));
        }
        return cleaned;
      }
      return posts;
    } catch (_) {
      return [];
    }
  }`;

hirobaJs = hirobaJs.replace(
  /  getPosts\(\) \{\r?\n    try \{\r?\n      return JSON\.parse\(localStorage\.getItem\(HIROBA_KEYS\.POSTS\)\) \|\| \[\];\r?\n    \} catch \(_\) \{\r?\n      return \[\];\r?\n    \}\r?\n  \}/,
  cleanHirobaGetPosts
);

fs.writeFileSync(hirobaJsPath, hirobaJs, 'utf8');
console.log('✅ member/hiroba.js updated');

// ============================================================================
// 6. member/member.js のコミュニティ初期投稿例題削除 & 企画投票リセット
// ============================================================================
const memberJsPath = path.join(rootDir, 'member', 'member.js');
let memberJs = fs.readFileSync(memberJsPath, 'utf8');

// INITIAL_POSTS を空に
memberJs = memberJs.replace(
  /\/\/ コミュニティ初期投稿データ\r?\nconst INITIAL_POSTS = \[[\s\S]*?date: "2026-09-16"\r?\n  \}\r?\n\];/,
  '// コミュニティ初期投稿データ（※例題投稿は完全排除のクリーン状態）\nconst INITIAL_POSTS = [];'
);

// loadPosts で既存の P001, P002 も自動クリーンアップ
const cleanMemberLoadPosts = `  loadPosts() {
    try {
      const stored = localStorage.getItem(this.postsKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(p => p && p.id && !["P001", "P002"].includes(p.id));
          if (cleaned.length !== parsed.length) {
            localStorage.setItem(this.postsKey, JSON.stringify(cleaned));
          }
          return cleaned;
        }
        return parsed;
      }
    } catch (e) {}
    localStorage.setItem(this.postsKey, JSON.stringify(INITIAL_POSTS));
    return JSON.parse(JSON.stringify(INITIAL_POSTS));
  }`;

memberJs = memberJs.replace(
  /  loadPosts\(\) \{\r?\n    try \{\r?\n      const stored = localStorage\.getItem\(this\.postsKey\);\r?\n      if \(stored\) return JSON\.parse\(stored\);\r?\n    \} catch \(e\) \{\}\r?\n    localStorage\.setItem\(this\.postsKey, JSON\.stringify\(INITIAL_POSTS\)\);\r?\n    return JSON\.parse\(JSON\.stringify\(INITIAL_POSTS\)\);\r?\n  \}/,
  cleanMemberLoadPosts
);

// VOTE_CANDIDATES の得票数を0にリセット
memberJs = memberJs.replace(
  /const VOTE_CANDIDATES = \[[\s\S]*?descEn: "Joint artwork commemorating Kofukuji Grand Festival & Samurai Yoichi Matsuri\." \}\r?\n\];/,
  `const VOTE_CANDIDATES = [
  { id: "VOTE_01", title: "栃木3市連携 湯巡り御朱印スタンプラリー", titleEn: "3-City Onsen Sacred Shrine Stamp Rally", votes: 0, desc: "那須塩原・那須・大田原の温泉施設とコラボした特製スタンプ帳企画", descEn: "Special collectible pilgrimage stamp book across Shiobara, Nasu, and Otawara hot springs." },
  { id: "VOTE_02", title: "狩野みるく 那須ミッドシティホテルコラボ 宿泊体験プラン", titleEn: "Milk Karino Hotel Mid-City Special Stay Plan", votes: 0, desc: "那須塩原の生乳を使用した特製チーズケーキ＆缶バッジセット", descEn: "Exclusive package with fresh local farm cheesecake & limited collectible badge." },
  { id: "VOTE_03", title: "那須乃つつじ＆大俵ちか 合同秋祭りミニ色紙", titleEn: "Tsutsuji & Chika Joint Autumn Festival Shikishi", votes: 0, desc: "高野山真言宗 高福寺例大祭・与一まつり記念の合同記念品", descEn: "Joint artwork commemorating Kofukuji Grand Festival & Samurai Yoichi Matsuri." }
];`
);

fs.writeFileSync(memberJsPath, memberJs, 'utf8');
console.log('✅ member/member.js updated');

console.log('\n🎉 すべての例題・仮登録データのクリーンアップ処理が完了しました！');
