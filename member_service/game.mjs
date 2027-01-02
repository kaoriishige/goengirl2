import { createHash, randomInt, randomUUID } from "node:crypto";
import { fail, jstDay } from "./domain.mjs";
import { userKey } from "./store.mjs";

export const AREAS = {
  nasu: {
    id: "nasu",
    name: "那須エリア編",
    prefecture: "栃木県",
    subtitle: "那須町・那須塩原市・大田原市",
    municipalities: ["那須町", "那須塩原市", "大田原市"],
    characters: ["狩野みるく", "那須乃つつじ", "大俵ちか"],
    status: "active",
    badge: "🌸 開催中",
    description: "第1弾エリア！設置店・紹介店を巡って那須の秘密を解き明かそう。",
  },
  nikko: {
    id: "nikko",
    name: "日光エリア編",
    prefecture: "栃木県",
    subtitle: "日光市（中禅寺湖・鬼怒川・今市）",
    municipalities: ["日光市"],
    characters: [],
    status: "coming_soon",
    badge: "🔜 準備中",
    description: "那須マスターとして旅行モードで遠征予定の次期エリア！",
  },
  utsunomiya: {
    id: "utsunomiya",
    name: "宇都宮エリア編",
    prefecture: "栃木県",
    subtitle: "宇都宮市",
    municipalities: ["宇都宮市"],
    characters: [],
    status: "coming_soon",
    badge: "🔜 準備中",
    description: "街歩き＆グルメの設置店・紹介店を巡る都市型エリアとして準備中。",
  },
  nationwide: {
    id: "nationwide",
    name: "全国他県エリア編",
    prefecture: "全国",
    subtitle: "全国のローカル地域へ順次拡大",
    municipalities: [],
    characters: [],
    status: "coming_soon",
    badge: "🗺️ 全国展開予定",
    description: "那須エリアで磨いた冒険ランクを引き継いで全国の街へ遠征できます。",
  },
};

/**
 * 複数地域の地元モード・旅行モード設定用 地域カタログ
 * ※将来の全国1,000〜10,000店舗展開に向け、地域ID単位で拡張可能な構造
 */
export const REGION_CATALOG = [
  { regionId: "nasushiobara", regionName: "那須塩原市", prefecture: "栃木県", areaId: "nasu", status: "active" },
  { regionId: "otawara", regionName: "大田原市", prefecture: "栃木県", areaId: "nasu", status: "active" },
  { regionId: "nasu_town", regionName: "那須町", prefecture: "栃木県", areaId: "nasu", status: "active" },
  { regionId: "nakagawa", regionName: "那珂川町", prefecture: "栃木県", areaId: "nasu", status: "active" },
  { regionId: "yaita", regionName: "矢板市", prefecture: "栃木県", areaId: "nasu", status: "active" },
  { regionId: "shioya", regionName: "塩谷町", prefecture: "栃木県", areaId: "nasu", status: "active" },
  { regionId: "utsunomiya", regionName: "宇都宮市", prefecture: "栃木県", areaId: "utsunomiya", status: "coming_soon" },
  { regionId: "nikko", regionName: "日光市", prefecture: "栃木県", areaId: "nikko", status: "coming_soon" },
];

export const DEFAULT_REGION_ID = "nasushiobara";

export function resolveRegionMeta(regionId, fallbackName = "") {
  const cleanId = typeof regionId === "string" ? regionId.trim() : "";
  const hit = REGION_CATALOG.find((r) => r.regionId === cleanId);
  if (hit) return hit;
  if (cleanId && /^[a-z0-9_-]{2,40}$/i.test(cleanId)) {
    return {
      regionId: cleanId,
      regionName: (typeof fallbackName === "string" && fallbackName.trim()) ? fallbackName.trim().slice(0, 40) : cleanId,
      prefecture: "全国",
      areaId: "nationwide",
      status: "coming_soon",
    };
  }
  return REGION_CATALOG[0];
}

function resolveRegionIdForMunicipality(municipality = "") {
  const m = String(municipality || "").trim();
  if (!m) return null;
  const hit = REGION_CATALOG.find((r) => m.includes(r.regionName));
  return hit ? hit.regionId : null;
}

function buildNormalizedRegionSettings(g, now = Date.now()) {
  const raw = g && g.regionSettings && typeof g.regionSettings === "object" ? g.regionSettings : {};
  const result = {};
  for (const [rid, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== "object") continue;
    const meta = resolveRegionMeta(rid, entry.regionName);
    const mode = entry.mode === "travel" ? "travel" : "local";
    result[meta.regionId] = {
      regionId: meta.regionId,
      regionName: entry.regionName || meta.regionName,
      prefecture: entry.prefecture || meta.prefecture,
      mode,
      reason: typeof entry.reason === "string" ? entry.reason.slice(0, 40) : "",
      travelStay: mode === "travel" && entry.travelStay ? { ...entry.travelStay } : null,
      updatedAt: Number(entry.updatedAt) || now,
    };
  }
  // 既存の単一 mode / travelStay のみを持つ会員データの後方互換マイグレーション（非破壊）
  if (Object.keys(result).length === 0) {
    const legacyMode = g?.mode === "travel" ? "travel" : "local";
    const meta = resolveRegionMeta(g?.activeRegionId || DEFAULT_REGION_ID);
    result[meta.regionId] = {
      regionId: meta.regionId,
      regionName: meta.regionName,
      prefecture: meta.prefecture,
      mode: legacyMode,
      reason: legacyMode === "local" ? "既存設定（地元）" : "既存設定（旅行）",
      travelStay: legacyMode === "travel" && g?.travelStay ? { ...g.travelStay } : null,
      updatedAt: now,
    };
  }
  return result;
}

function getEffectiveModeAndStay(g, municipality = "") {
  const regionMap = buildNormalizedRegionSettings(g);
  const byMuni = resolveRegionIdForMunicipality(municipality);
  if (byMuni && regionMap[byMuni]) {
    return {
      regionId: byMuni,
      mode: regionMap[byMuni].mode,
      travelStay: regionMap[byMuni].travelStay,
    };
  }
  const activeId = g?.activeRegionId && regionMap[g.activeRegionId] ? g.activeRegionId : DEFAULT_REGION_ID;
  const active = regionMap[activeId];
  if (active) {
    return {
      regionId: active.regionId,
      mode: active.mode,
      travelStay: active.travelStay,
    };
  }
  return {
    regionId: DEFAULT_REGION_ID,
    mode: g?.mode === "travel" ? "travel" : "local",
    travelStay: g?.travelStay || null,
  };
}

function mergeReferralVisits(g) {
  const map = new Map();
  const legacy = Array.isArray(g?.collectedDiscoveryCards) ? g.collectedDiscoveryCards : [];
  const modern = Array.isArray(g?.referralVisits) ? g.referralVisits : [];
  for (const item of legacy) {
    if (!item || !item.storeId) continue;
    map.set(item.storeId, {
      storeId: item.storeId,
      storeName: item.storeName || item.storeId,
      municipality: item.municipality || "那須エリア",
      category: item.category || "提携・紹介店舗",
      firstVisitedAt: item.firstVisitedAt || item.firstMetAt || null,
      firstVisitedDay: item.firstVisitedDay || item.firstMetDay || null,
      visitCount: Math.max(1, Number(item.visitCount) || 1),
      firstBonusAwarded: true,
      migratedFromLegacy: true,
    });
  }
  for (const item of modern) {
    if (!item || !item.storeId) continue;
    const prev = map.get(item.storeId);
    map.set(item.storeId, {
      storeId: item.storeId,
      storeName: item.storeName || prev?.storeName || item.storeId,
      municipality: item.municipality || prev?.municipality || "那須エリア",
      category: item.category || prev?.category || "提携・紹介店舗",
      firstVisitedAt: item.firstVisitedAt || prev?.firstVisitedAt || null,
      firstVisitedDay: item.firstVisitedDay || prev?.firstVisitedDay || null,
      visitCount: Math.max(Number(item.visitCount) || 1, prev?.visitCount || 1),
      firstBonusAwarded: item.firstBonusAwarded !== false,
      migratedFromLegacy: Boolean(prev?.migratedFromLegacy),
    });
  }
  return Array.from(map.values());
}

/**
 * シーズン番外編の謎解き（春・夏・秋・冬ごとに1問：本編最終章クリア済みの地元会員限定）
 */
export const SEASONAL_EXTRA_MYSTERIES = {
  spring: {
    id: "extra_spring",
    seasonKey: "spring",
    seasonLabel: "春編 番外編",
    badge: "🌸",
    title: "春編エクストラ：桜舞う那須の隠し道",
    question: "春編（3月〜5月）に那須の山々や街を彩り、縁musubiのロゴにも咲いている花は？",
    hint: "縁musubiのロゴの中央にも描かれている春の花（ひらがな・漢字どちらでもOK）です。",
    acceptedAnswers: ["桜", "さくら", "サクラ"],
    rewardGamePoints: 200,
    rewardBadge: "🌸 春編エクストラ制覇・地元マスター",
  },
  summer: {
    id: "extra_summer",
    seasonKey: "summer",
    seasonLabel: "夏編 番外編",
    badge: "🌻",
    title: "夏編エクストラ：清流と高原のひんやり暗号",
    question: "夏編（6月〜8月）に大田原の『なかがわ水遊園』のそばを流れる清流の川の名前は？",
    hint: "水遊園の名前にも入っている栃木県東部を流れる大きな川です（〇〇川）。",
    acceptedAnswers: ["那珂川", "なかがわ", "ナカガワ", "那珂"],
    rewardGamePoints: 200,
    rewardBadge: "🌻 夏編エクストラ制覇・地元マスター",
  },
  autumn: {
    id: "extra_autumn",
    seasonKey: "autumn",
    seasonLabel: "秋編 番外編",
    badge: "🍁",
    title: "秋編エクストラ：黄金の実りと紅葉の秘宝",
    question: "秋編（9月〜11月）に那須の直売所やスイーツで人気が高まる、ホクホク甘い秋の味覚は？（ヒント：焼き〇〇）",
    hint: "のんのん屋の看板商品にもなっている、秋から冬にかけて大人気の甘いおやつです。",
    acceptedAnswers: ["焼き芋", "やきいも", "ヤキイモ", "芋", "いも", "さつまいも", "サツマイモ"],
    rewardGamePoints: 200,
    rewardBadge: "🍁 秋編エクストラ制覇・地元マスター",
  },
  winter: {
    id: "extra_winter",
    seasonKey: "winter",
    seasonLabel: "冬編 番外編",
    badge: "❄️",
    title: "冬編エクストラ：湯けむりと冬の光の伝説",
    question: "冬編（12月〜2月）の那須エリアで、寒い季節に心も体もぽかぽか温まる名物は？（ヒント：〇〇旅館・〇〇めぐり）",
    hint: "那須・塩原エリアを代表する、冬に恋しくなる温かいお湯の漢字二文字です。",
    acceptedAnswers: ["温泉", "おんせん", "オンセン", "湯", "ゆ"],
    rewardGamePoints: 200,
    rewardBadge: "❄️ 冬編エクストラ制覇・地元マスター",
  },
};

/**
 * 店舗ごとの常連ランク（推し度）：同じ設置店に 5回・10回・30回 通うと常連バッジ・特典解放
 */
export function computeStoreLoyalty(metCount = 0) {
  const n = Math.max(0, Number(metCount) || 0);
  if (n >= 30) {
    return {
      tier: "gold",
      label: "常連ゴールド（殿堂入り）",
      badge: "👑",
      metCount: n,
      nextTarget: null,
      remaining: 0,
      progressPercent: 100,
      perkText: "お店公認レジェンド常連バッジ解放！",
    };
  }
  if (n >= 10) {
    return {
      tier: "silver",
      label: "常連シルバー",
      badge: "🥈",
      metCount: n,
      nextTarget: 30,
      remaining: 30 - n,
      progressPercent: Math.min(100, Math.round(((n - 10) / 20) * 100)),
      perkText: "推し店マイスター・シルバーバッジ解放！",
    };
  }
  if (n >= 5) {
    return {
      tier: "bronze",
      label: "常連ブロンズ",
      badge: "🥉",
      metCount: n,
      nextTarget: 10,
      remaining: 10 - n,
      progressPercent: Math.min(100, Math.round(((n - 5) / 5) * 100)),
      perkText: "推し店認定・ブロンズ常連バッジ解放！",
    };
  }
  return {
    tier: n > 0 ? "rookie" : "none",
    label: n > 0 ? "ルーキーファン" : "未訪問",
    badge: n > 0 ? "🌱" : "🔒",
    metCount: n,
    nextTarget: 5,
    remaining: Math.max(0, 5 - n),
    progressPercent: Math.min(100, Math.round((n / 5) * 100)),
    perkText: "5回通うと「常連ブロンズ」バッジ解放！",
  };
}

export const SEASON_DEFS = {
  spring: {
    key: "spring",
    label: "春編",
    months: [3, 4, 5],
    periodText: "3月〜5月",
    theme: "春の那須エリア周遊シーズン",
    badge: "🌸",
    accent: "#ec4899",
  },
  summer: {
    key: "summer",
    label: "夏編",
    months: [6, 7, 8],
    periodText: "6月〜8月",
    theme: "夏の那須エリア周遊シーズン",
    badge: "🌻",
    accent: "#0284c7",
  },
  autumn: {
    key: "autumn",
    label: "秋編",
    months: [9, 10, 11],
    periodText: "9月〜11月",
    theme: "秋の那須エリア周遊シーズン",
    badge: "🍁",
    accent: "#d97706",
  },
  winter: {
    key: "winter",
    label: "冬編",
    months: [12, 1, 2],
    periodText: "12月〜2月",
    theme: "冬の那須エリア周遊シーズン",
    badge: "❄️",
    accent: "#4f46e5",
  },
};

// ===== ポイント制度定数（購入ポイント・ゲームポイント完全分離方式） =====
// 将来管理画面から変更可能な設定構造（画面側には数値をハードコードしない）
export const DEFAULT_POINT_CONFIG = {
  panel: {
    firstVisitPoints: 300, // 設置店 初回訪問 300P
    repeatVisitPoints: 100, // 設置店 2回目以降 1日1回100P
    repeatRule: "per_store_daily", // "per_store_daily"（店舗ごと1日1回）| "global_daily"（全設置店1日1回）
  },
  referral: {
    firstVisitPoints: 50, // 紹介店 初回訪問 50P
    repeatVisitPoints: 0, // 紹介店 2回目以降 付与なし
  },
  dailyThreeCharsBonus: 300, // 那須エリア1日で3キャラチェックイン達成ボーナス
  receiptRatePercent: 5, // 購入金額の5%（購入ポイント）
  gachaCostGamePoints: 200, // 協賛品ガチャ参加コスト（ゲームポイント専用・全会員同一）
};

// 既存テスト・呼び出し元互換エイリアス
export const PANEL_FIRST_CHECKIN_POINTS = DEFAULT_POINT_CONFIG.panel.firstVisitPoints; // 300P
export const PANEL_DAILY_CHECKIN_POINTS = DEFAULT_POINT_CONFIG.panel.repeatVisitPoints; // 100P
export const REFERRAL_FIRST_CHECKIN_POINTS = DEFAULT_POINT_CONFIG.referral.firstVisitPoints; // 50P
export const DAILY_THREE_CHARS_BONUS_POINTS = DEFAULT_POINT_CONFIG.dailyThreeCharsBonus;
export const GACHA_COST_GAME_POINTS = DEFAULT_POINT_CONFIG.gachaCostGamePoints;

// A. 購入ポイント（レシート撮影5% → 参加店舗の商品指定割引券交換専用）
export const RECEIPT_POINT_RATE = DEFAULT_POINT_CONFIG.receiptRatePercent / 100;
export const RECEIPT_MIN_POINTS = 1;
export const RECEIPT_MAX_POINTS = 2000;
export const RECEIPT_DAILY_LIMIT = 5;

/**
 * 実際の店舗データから店舗区分を判定する（推測で決めない）
 */
export function resolveStoreType(store) {
  if (!store) return "referral";
  if (store.storeType === "panel") return "panel";
  if (store.storeType === "referral") return "referral";
  if (store.panelReady === true || /^C\d{3,}$/i.test(String(store.storeId || ""))) return "panel";
  return "referral";
}

/**
 * 設置店 公式グッズ販売カタログ（既存決済機能は変更せず、店舗ページ表示用の拡張可能データ構造）
 */
export const PANEL_STORE_GOODS = {
  C001: [
    { id: "goods_c001_akkey", name: "狩野みるく アクリルキーホルダー（那須ミッドシティホテル版）", priceYen: 880, description: "ホテル制服モチーフの公式アクリルキーホルダー。フロントにて販売中。", image: "../assets/karino-milk-midcity.png", category: "アクリルキーホルダー" },
    { id: "goods_c001_goenin", name: "那須ミッドシティホテル 公式ご縁印", priceYen: 500, description: "来館記念に集められる公式ご縁印（紙印）。", image: "../assets/goen-stamp-complete.jpg", category: "ご縁印" },
  ],
  C003: [
    { id: "goods_c003_akkey", name: "那須乃つつじ アクリルキーホルダー（高福寺版）", priceYen: 880, description: "高野山真言宗 高福寺の限定デザインアクリルキーホルダー。", image: "/.netlify/functions/store-wallpaper?type=character&storeId=C003", category: "アクリルキーホルダー" },
    { id: "goods_c003_goenin", name: "高福寺 公式ご縁印", priceYen: 500, description: "参拝記念に授与いただける公式ご縁印。", image: "../assets/goen-stamp-complete.jpg", category: "ご縁印" },
  ],
  C004: [
    { id: "goods_c004_akkey", name: "大俵ちか アクリルキーホルダー（光丸山法輪寺版）", priceYen: 880, description: "大田原・光丸山法輪寺の公式アクリルキーホルダー。", image: "img/main-otawara-chika.png?v=20270102", category: "アクリルキーホルダー" },
    { id: "goods_c004_goenin", name: "光丸山法輪寺 公式ご縁印", priceYen: 500, description: "ご縁めぐり公式ご縁印。", image: "../assets/goen-stamp-complete.jpg", category: "ご縁印" },
  ],
  C007: [
    { id: "goods_c007_akkey", name: "狩野みるく アクリルキーホルダー（のんのん屋版）", priceYen: 880, description: "のんのん屋店頭限定デザインの公式アクリルキーホルダー。", image: "img/char-c007-nonnonya.png?v=20270102", category: "アクリルキーホルダー" },
    { id: "goods_c007_goenin", name: "のんのん屋 公式ご縁印", priceYen: 500, description: "お買い物の記念に集められる公式ご縁印。", image: "../assets/goen-stamp-complete.jpg", category: "ご縁印" },
  ],
};

/**
 * 実在の那須エリア紹介店（/api/goen-map/stores の storeType === "referral" 実データ）
 */
export const REGISTERED_REFERRAL_STORES = [
  {
    storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
    storeName: "Cafe Salon Kiranasu",
    municipality: "那須塩原市",
    category: "飲食店",
    storePageUrl: "/goen-map/store.html?id=SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
    clueCode: "REF-01",
    clueTitle: "那須塩原・香りたつカフェの手がかり",
    clueKeyword: "かおり",
    clueText: "「心地よい【かおり】が旅人を癒やすカフェ。設置店だけでなく紹介店にも、那須の秘密が隠されている」",
  },
  {
    storeId: "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2",
    storeName: "たい焼き専門店ルアン",
    municipality: "那須塩原市",
    category: "提携・紹介店舗",
    storePageUrl: "/goen-map/store.html?id=SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2",
    clueCode: "REF-02",
    clueTitle: "焼きたてのぬくもりの手がかり",
    clueKeyword: "ぬくもり",
    clueText: "「手にした瞬間の【ぬくもり】が笑顔を生む。甘い香りの先に次の手がかりが待っている」",
  },
  {
    storeId: "SPOT_ea515f71-5f8a-41c1-afb0-7e6cd93ee8d0",
    storeName: "サンノハチ",
    municipality: "那須塩原市",
    category: "提携・紹介店舗",
    storePageUrl: "/goen-map/store.html?id=SPOT_ea515f71-5f8a-41c1-afb0-7e6cd93ee8d0",
    clueCode: "REF-03",
    clueTitle: "街かどの出会いの手がかり",
    clueKeyword: "であい",
    clueText: "「ふらりと立ち寄る【であい】こそ、ローカル冒険の醍醐味。地元と旅人が交差する場所」",
  },
  {
    storeId: "SPOT_ad6a6e58-5c7c-4927-9e45-00a4c1e37b9e",
    storeName: "栃木県なかがわ水遊園",
    municipality: "大田原市",
    category: "観光施設",
    storePageUrl: "/goen-map/store.html?id=SPOT_ad6a6e58-5c7c-4927-9e45-00a4c1e37b9e",
    clueCode: "REF-04",
    clueTitle: "清流・那珂川の水辺の手がかり",
    clueKeyword: "みなも",
    clueText: "「きらめく【みなも】に映る大田原の自然。川の流れのように、ご縁は那須全域へと広がる」",
  },
  {
    storeId: "SPOT_f61424bf-ee9a-4ac5-99d3-d686b8abfe10",
    storeName: "アバタール",
    municipality: "大田原市",
    category: "提携・紹介店舗",
    storePageUrl: "/goen-map/store.html?id=SPOT_f61424bf-ee9a-4ac5-99d3-d686b8abfe10",
    clueCode: "REF-05",
    clueTitle: "大田原・本町通りの手がかり",
    clueKeyword: "まちなか",
    clueText: "「歩くほどに発見が増える【まちなか】の隠れスポット。キャラ設置店と紹介店の両方が鍵になる」",
  },
  {
    storeId: "SPOT_30ed6f9a-6f89-4687-a821-c653b432356b",
    storeName: "Cafe Cat's-I",
    municipality: "矢板市",
    category: "提携・紹介店舗",
    storePageUrl: "/goen-map/store.html?id=SPOT_30ed6f9a-6f89-4687-a821-c653b432356b",
    clueCode: "REF-06",
    clueTitle: "矢板・やすらぎのカフェの手がかり",
    clueKeyword: "やすらぎ",
    clueText: "「ひと息つく【やすらぎ】の時間に、集めた手がかりを並べてみよう」",
  },
  {
    storeId: "SPOT_f775f620-b98c-4412-84d9-c36321169ab4",
    storeName: "華清",
    municipality: "矢板市",
    category: "提携・紹介店舗",
    storePageUrl: "/goen-map/store.html?id=SPOT_f775f620-b98c-4412-84d9-c36321169ab4",
    clueCode: "REF-07",
    clueTitle: "矢板・名店の味の手がかり",
    clueKeyword: "あじわい",
    clueText: "「地域で愛される【あじわい】を知ることが、那須エリア6市町制覇への道」",
  },
];

export const REGISTERED_PANEL_STORES = [
  {
    storeId: "C001",
    storeName: "那須ミッドシティホテル",
    prefecture: "栃木県",
    municipality: "那須塩原市",
    characterName: "狩野みるく",
    image: "../assets/karino-milk-midcity.png",
    fallbackImage: "../assets/karino-milk.png",
    storePageUrl: "/goen-map/store.html?id=C001",
  },
  {
    storeId: "C003",
    storeName: "高野山真言宗 高福寺",
    prefecture: "栃木県",
    municipality: "那須町",
    characterName: "那須乃つつじ",
    image: "/.netlify/functions/store-wallpaper?type=character&storeId=C003",
    fallbackImage: "../assets/nasuno-tsutsuji.png",
    storePageUrl: "/goen-map/store.html?id=C003",
  },
  {
    storeId: "C004",
    storeName: "光丸山法輪寺",
    prefecture: "栃木県",
    municipality: "大田原市",
    characterName: "大俵ちか",
    image: "img/main-otawara-chika.png?v=20270102",
    fallbackImage: "img/main-otawara-chika.png?v=20270102",
    storePageUrl: "/goen-map/store.html?id=C004",
  },
  {
    storeId: "C005",
    storeName: "那須らいず",
    isMobileStore: true,
    prefecture: "栃木県",
    municipality: "移動店舗",
    characterName: "狩野みるく",
    image: "img/char-c005-nasuraizu.png?v=20270102",
    fallbackImage: "../assets/karino-milk-midcity.png",
    storePageUrl: "/goen-map/store.html?id=C005",
  },
  {
    storeId: "C006",
    storeName: "那須山千春運営事務局",
    isMobileStore: true,
    prefecture: "栃木県",
    municipality: "移動店舗",
    characterName: "狩野みるく",
    image: "img/char-c006-nasuyama.png?v=20270102",
    fallbackImage: "../assets/karino-milk-midcity.png",
    storePageUrl: "/goen-map/store.html?id=C006",
  },
  {
    storeId: "C007",
    storeName: "のんのん屋",
    prefecture: "栃木県",
    municipality: "那須塩原市",
    characterName: "狩野みるく",
    image: "img/char-c007-nonnonya.png?v=20270102",
    fallbackImage: "img/char-c007-nonnonya.png?v=20270102",
    storePageUrl: "/goen-map/store.html?id=C007",
  },
];

/**
 * 購入ポイント専用：参加店舗が任意で提供する「商品指定割引券」
 * - 割引額は対象商品の通常価格を上限とする
 * - 差額の現金返金・ポイント還元は行わない
 */
export const STORE_VOUCHERS = [
  {
    id: "vch_nonnonya_parfait",
    storeId: "C007",
    storeName: "のんのん屋",
    area: "那須塩原市",
    itemName: "季節のいちごパフェ",
    regularPrice: 1200,
    discountAmount: 500,
    costPurchasePoints: 500,
    issueLimit: 30,
    expiresAt: "2027-05-31",
    conditions: "対象商品1点につき1枚利用可／他割引との併用不可／差額の現金返金・ポイント還元なし",
    active: true,
  },
  {
    id: "vch_midcity_lunch",
    storeId: "C001",
    storeName: "那須ミッドシティホテル",
    area: "那須塩原市",
    itemName: "ランチセット",
    regularPrice: 1500,
    discountAmount: 300,
    costPurchasePoints: 300,
    issueLimit: 50,
    expiresAt: "2027-05-31",
    conditions: "ランチタイム限定／1会計につき1枚／差額の現金返金・ポイント還元なし",
    active: true,
  },
  {
    id: "vch_nasu_bread",
    storeId: "C005",
    storeName: "那須らいず（提携ベーカリー枠）",
    area: "那須塩原市",
    itemName: "食パン1斤",
    regularPrice: 500,
    discountAmount: 100,
    costPurchasePoints: 100,
    issueLimit: 100,
    expiresAt: "2027-05-31",
    conditions: "対象商品購入時に提示／差額の現金返金・ポイント還元なし",
    active: true,
  },
];

export const NATIONAL_MYSTERY_STAGES = [
  { stage: 1, target: 100, title: "第1章：那須の最初の扉", rewardText: "全参加者に記念ストーリー解放" },
  { stage: 2, target: 500, title: "第2章：湯けむりと森の暗号", rewardText: "第2の手がかり＆限定デザイン解放" },
  { stage: 3, target: 2000, title: "第3章：九尾のご縁と古の地図", rewardText: "特別イベントスポット出現" },
  { stage: 4, target: 10000, title: "第4章：那須6市町をつなぐ光", rewardText: "全国10万人チャレンジ中間達成" },
  { stage: 5, target: 100000, title: "最終章：10万人の那須ご縁伝説", rewardText: "全国グランドフィナーレ解放" },
];

/**
 * 店舗ごとの「手がかり」（実際に店舗を訪問・チェックインした会員のみ解放）
 * 架空店舗は一切使わず、実在の登録店舗ID（C001〜C007）のみに紐付ける
 */
export const STORE_CLUES = {
  C001: {
    storeId: "C001",
    storeName: "那須ミッドシティホテル",
    clueCode: "CLUE-01",
    clueTitle: "那須塩原・旅の拠点の手がかり",
    clueKeyword: "はじまり",
    clueText: "「旅の【はじまり】は那須の玄関口から。白いミルク色の朝霧の向こうに、ご縁の道が続いている」",
  },
  C003: {
    storeId: "C003",
    storeName: "高野山真言宗 高福寺",
    clueCode: "CLUE-02",
    clueTitle: "那須町・古寺の静寂の手がかり",
    clueKeyword: "いのり",
    clueText: "「静かな境内に響く【いのり】の声。3つの市町を結ぶ赤い糸の1本目がここにある」",
  },
  C004: {
    storeId: "C004",
    storeName: "光丸山法輪寺",
    clueCode: "CLUE-03",
    clueTitle: "大田原・光丸山の手がかり",
    clueKeyword: "ひかり",
    clueText: "「大田原の空を照らす【ひかり】の道しるべ。地域を巡る心が、那須全域の扉を開く」",
  },
  C005: {
    storeId: "C005",
    storeName: "那須らいず",
    clueCode: "CLUE-04",
    clueTitle: "那須塩原・地域の輪の手がかり",
    clueKeyword: "つなぐ",
    clueText: "「地元の想いと旅人の笑顔を【つなぐ】場所。ひとりひとりの発見が大きな地図になる」",
  },
  C006: {
    storeId: "C006",
    storeName: "那須山千春運営事務局",
    clueCode: "CLUE-05",
    clueTitle: "那須の物語・記録の手がかり",
    clueKeyword: "ものがたり",
    clueText: "「那須に息づく【ものがたり】は、まだ終わらない。5つの手がかりが重なるとき、最後の謎が現れる」",
  },
  C007: {
    storeId: "C007",
    storeName: "のんのん屋",
    clueCode: "CLUE-06",
    clueTitle: "那須塩原・旬の恵みの手がかり",
    clueKeyword: "みのり",
    clueText: "「甘い完熟いちごと焼き芋の【みのり】が教えてくれる、那須の大地のぬくもり。地元と全国を結ぶ『ご縁』の鍵」",
  },
};

/**
 * 段階的ストーリー進行＆謎解きミッション（第1章〜最終章）
 * 設置店だけでも、紹介店だけでも全体像が完成しない「両輪構造」
 */
export const STORY_CHAPTERS = [
  {
    id: "ch1_first_clue",
    chapterNo: 1,
    chapterLabel: "第1章",
    title: "最初の手がかりを見つける",
    goalText: "那須の設置店または紹介店を1店舗訪問して最初の手がかりを手に入れよう",
    requiredVisits: 1,
    requiredPanelVisits: 0,
    requiredReferralVisits: 0,
    requiredPrevChapter: null,
    question: "最初の設置店または紹介店を訪問して手に入れた『縁musubi』の合言葉は？（ヒント：解放された手がかりの【】内の言葉、または「ご縁」）",
    hint: "設置店または紹介店を1店舗訪問し、解放された手がかりの【】内の言葉か「ご縁」を入力しよう。",
    acceptedAnswers: ["はじまり", "ハジマリ", "みのり", "ミノリ", "いのり", "イノリ", "ひかり", "ヒカリ", "つなぐ", "ツナグ", "ものがたり", "かおり", "ぬくもり", "であい", "みなも", "まちなか", "やすらぎ", "あじわい", "ご縁", "ごえん"],
    rewardGamePoints: 150,
    rewardBadge: "第1章踏破：最初の手がかり",
  },
  {
    id: "ch2_multi_stores",
    chapterNo: 2,
    chapterLabel: "第2章",
    title: "設置店と紹介店をつなぐ旅",
    goalText: "キャラクター設置店1店舗＋紹介店1店舗の両方を巡って謎を解こう",
    requiredVisits: 2,
    requiredPanelVisits: 1,
    requiredReferralVisits: 1,
    requiredPrevChapter: "ch1_first_clue",
    question: "設置店と紹介店の両方を巡って見えてきた、人と地域を結ぶこの冒険のテーマとなる二文字の言葉は？（ヒント：ご◯）",
    hint: "アプリ名「縁musubi」にも入っている、人と人をつなぐ二文字です。",
    acceptedAnswers: ["ご縁", "ごえん", "ゴエン", "縁", "えん"],
    rewardGamePoints: 200,
    rewardBadge: "第2章踏破：設置店＆紹介店の架け橋",
  },
  {
    id: "ch3_limited_card",
    chapterNo: 3,
    chapterLabel: "第3章",
    title: "設置店キャラクターと紹介店手がかりの共鳴",
    goalText: "設置店2店舗＋紹介店2店舗を訪問し、キャラクターと手がかりを集めて謎に挑もう",
    requiredVisits: 4,
    requiredPanelVisits: 2,
    requiredReferralVisits: 2,
    requiredPrevChapter: "ch2_multi_stores",
    question: "この冒険の案内役を務める縁musubi専属秘書のフルネームは？（ひらがな・漢字どちらでもOK）",
    hint: "トップ画面や冒険マップでいつも案内してくれる専属秘書の名前です（つむぎ〇〇〇）。",
    acceptedAnswers: ["紬しおり", "つむぎしおり", "ツムギシオリ", "しおり", "紬 しおり"],
    rewardGamePoints: 250,
    rewardBadge: "第3章限定カード：しおりと那須の秘宝",
  },
  {
    id: "ch4_nasu_all",
    chapterNo: 4,
    chapterLabel: "第4章",
    title: "那須全域の謎に挑戦する",
    goalText: "設置店3店舗＋紹介店3店舗を巡り、那須エリアにまたがる広域の謎に挑もう",
    requiredVisits: 6,
    requiredPanelVisits: 3,
    requiredReferralVisits: 3,
    requiredPrevChapter: "ch3_limited_card",
    question: "春・夏・秋・冬の4シーズンを通じて冒険するこのゲームの舞台エリア名は？（ヒント：〇〇エリア）",
    hint: "那須塩原市・大田原市・那須町を中心とする広域エリアの名前です。",
    acceptedAnswers: ["那須", "なす", "ナス", "那須エリア", "なすえりあ"],
    rewardGamePoints: 300,
    rewardBadge: "第4章踏破：那須全域マスター",
  },
  {
    id: "ch5_national_finale",
    chapterNo: 5,
    chapterLabel: "最終章",
    title: "全国の参加者と最後の謎を解く",
    goalText: "設置店4店舗＋紹介店4店舗の手がかりを集め、地元と全国の仲間と一緒に最終ミッションを解き明かそう",
    requiredVisits: 8,
    requiredPanelVisits: 4,
    requiredReferralVisits: 4,
    requiredPrevChapter: "ch4_nasu_all",
    question: "地元のサポーターと全国の旅行者が力を合わせて目指す、このリアル冒険アプリのタイトルは？",
    hint: "那須を舞台にした10万人規模のリアル冒険ゲームの正式タイトルです（縁〇〇〇〇〇〇）。",
    acceptedAnswers: ["縁musubi", "えんむすび", "縁むすび", "エンムスビ", "musubi"],
    rewardGamePoints: 500,
    rewardBadge: "最終章クリア：那須ご縁伝説の開拓者",
  },
];

export const SNS_CAMPAIGN_TEMPLATES = [
  {
    id: "sns_phase_1",
    phase: "告知 第1弾",
    headline: "「那須に、何かが始まる。」",
    text: "那須に、何かが始まる。紬しおりと巡るリアル冒険ゲーム『縁musubi』始動！ #縁musubi #那須",
  },
  {
    id: "sns_phase_2",
    phase: "告知 第2弾",
    headline: "「那須のあちこちに、謎が隠されている。」",
    text: "那須のあちこちに、謎が隠されている。設置店・紹介店を巡って手がかりを集め、那須全域の謎を解き明かそう！ #縁musubi #那須",
  },
  {
    id: "sns_phase_3",
    phase: "告知 第3弾",
    headline: "「全国から挑戦者を募集。あなたは、この謎を解けるか？」",
    text: "全国から挑戦者を募集。あなたは、この謎を解けるか？地元も旅行者も一緒になって10万人で挑む那須のリアル冒険！ #縁musubi #那須",
  },
];

export const SEASONAL_EVENTS = {
  spring: { id: "evt_nasu_spring", title: "春編：那須の桜と新緑めぐり", period: "3月〜5月", published: true, highlightStoreIds: ["C001", "C007"] },
  summer: { id: "evt_nasu_summer", title: "夏編：那須高原ひんやり周遊", period: "6月〜8月", published: true, highlightStoreIds: ["C001", "C003"] },
  autumn: { id: "evt_nasu_autumn", title: "秋編：那須の紅葉と味覚めぐり", period: "9月〜11月", published: true, highlightStoreIds: ["C004", "C007"] },
  winter: { id: "evt_nasu_winter", title: "冬編：那須の温泉とあったか周遊", period: "12月〜2月", published: true, highlightStoreIds: ["C001", "C003", "C007"] },
};

/**
 * 管理データ構造：冒険ミッション（実在の登録店舗カテゴリーに基づく）
 */
export const ADVENTURE_MISSIONS_CATALOG = [
  {
    id: "adv_visit_any_1",
    title: "那須エリアの登録スポットを1か所訪問しよう！",
    conditionText: "パネル設置店または紹介店を1か所チェックイン",
    categoryFilter: "any",
    target: 1,
    rewardGamePoints: 100,
    autoAwardedByCheckin: true,
  },
  {
    id: "adv_visit_dining_1",
    title: "飲食店・カフェスポットを発見しよう！",
    conditionText: "那須エリアの飲食店・カフェ（Cafe Salon Kiranasu 等）を訪問",
    categoryFilter: "dining",
    target: 1,
    rewardGamePoints: 100,
    autoAwardedByCheckin: false,
  },
  {
    id: "adv_visit_first_char",
    title: "初めての店舗キャラクターに出会おう！",
    conditionText: "未訪問の設置店パネルにチェックインして図鑑に登録",
    categoryFilter: "panel",
    target: 1,
    rewardGamePoints: 100,
    autoAwardedByCheckin: true,
  },
  {
    id: "adv_daily_3_chars",
    title: "那須エリアで1日に3キャラチェックインしよう！",
    conditionText: "同じ日に設置店パネルを3店舗巡る",
    categoryFilter: "daily3",
    target: 3,
    rewardGamePoints: DAILY_THREE_CHARS_BONUS_POINTS,
    autoAwardedByCheckin: false,
  },
];

export const SPONSOR_ADS = [
  {
    id: "ad_nasu_midcity",
    storeId: "C001",
    storeName: "那須ミッドシティホテル",
    area: "那須塩原市",
    category: "宿泊施設（パネル設置店）",
    providerType: "registered_panel_store",
    sponsorItem: "ペア朝食付き宿泊優待券",
    headline: "狩野みるく専用パネル設置中！那須エリア周遊の拠点に最適なホテル",
    ctaLabel: "店舗ページを見る",
    linkUrl: "/goen-map/store.html?id=C001",
    badge: "参加設置店",
  },
  {
    id: "ad_nonnonya",
    storeId: "C007",
    storeName: "のんのん屋",
    area: "那須塩原市",
    category: "農産物直売・スイーツ（パネル設置店）",
    providerType: "registered_panel_store",
    sponsorItem: "季節の完熟フルーツ＆焼き芋ギフト",
    headline: "狩野みるく専用パネル設置中！朝採れ完熟いちご・蜜とろ焼き芋など旬が勢ぞろい",
    ctaLabel: "店舗ページを見る",
    linkUrl: "/goen-map/store.html?id=C007",
    badge: "参加設置店",
  },
];

/**
 * ゲームポイント専用ガチャ（全会員種別で同一参加条件・同一当選確率・200ゲームP/回）
 * ※Phase 1方針：既存の200P/回・当選確率・台帳・履歴は変更せず、提供元区分メタデータのみ整理。
 *   外部協賛に該当する可能性または提供元未確認の賞品（S賞・A賞）は参加登録店舗提供へ勝手に書き換えず、
 *   別途決定する新報酬制度まで未確認フラグで明示管理する。
 */
const GACHA_TABLE = [
  {
    tier: "特賞",
    weight: 4,
    sponsorName: "那須ミッドシティホテル",
    providerType: "registered_panel_store",
    providerStoreId: "C001",
    providerVerified: true,
    label: "提携宿泊施設 3,000円宿泊補助券",
    refundGamePoints: 0,
  },
  {
    tier: "S賞",
    weight: 12,
    sponsorName: "のんのん屋 ほか協賛店舗",
    providerType: "needs_review_external_or_mixed",
    providerStoreId: null,
    providerVerified: false,
    label: "那須エリア協賛・季節の特産スイーツセット",
    refundGamePoints: 0,
  },
  {
    tier: "A賞",
    weight: 28,
    sponsorName: "那須エリア協賛店舗",
    providerType: "unverified_provider",
    providerStoreId: null,
    providerVerified: false,
    label: "那須ご当地ドリンク＆限定ステッカー引換券",
    refundGamePoints: 0,
  },
  {
    tier: "B賞",
    weight: 56,
    sponsorName: "ご縁ガール運営事務局",
    providerType: "operator",
    providerStoreId: null,
    providerVerified: true,
    label: "次回ガチャ応援 50ゲームP還元",
    refundGamePoints: 50,
  },
];

export function getJstParts(now = Date.now()) {
  const d = new Date(now + 9 * 3600000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return {
    year,
    month,
    day,
    dateStr: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

export function getCurrentSeason(now = Date.now(), areaId = "nasu") {
  const jst = getJstParts(now);
  let def = SEASON_DEFS.winter;
  for (const s of Object.values(SEASON_DEFS)) {
    if (s.months.includes(jst.month)) {
      def = s;
      break;
    }
  }
  const seasonYear = def.key === "winter" && jst.month <= 2 ? jst.year - 1 : jst.year;
  return {
    seasonId: `${areaId}-${seasonYear}-${def.key}`,
    areaId,
    areaName: AREAS[areaId]?.name || "那須エリア編",
    seasonYear,
    ...def,
    today: jst.dateStr,
  };
}

export function computeRankByCollected(collectedCount = 0) {
  const thresholds = [
    { level: 1, min: 0, title: "パネル探検ビギナー", badge: "🌱" },
    { level: 2, min: 1, title: "那須のキャラ発見人", badge: "🧭" },
    { level: 3, min: 3, title: "パネル周遊の達人", badge: "🏅" },
    { level: 4, min: 6, title: "那須のご縁マスター", badge: "👑" },
    { level: 5, min: 10, title: "全国ご縁レジェンド", badge: "✨" },
  ];
  let cur = thresholds[0];
  let next = thresholds[1];
  for (let i = 0; i < thresholds.length; i++) {
    if (collectedCount >= thresholds[i].min) {
      cur = thresholds[i];
      next = thresholds[i + 1] || null;
    }
  }
  const span = next ? Math.max(1, next.min - cur.min) : 1;
  const progressPercent = next ? Math.min(100, Math.round(((collectedCount - cur.min) / span) * 100)) : 100;
  return {
    ...cur,
    nextLevelTarget: next ? next.min : null,
    remainingToNext: next ? Math.max(0, next.min - collectedCount) : 0,
    progressPercent,
  };
}

export function diffDaysInclusive(startYmd, endYmd) {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startYmd || ""));
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endYmd || ""));
  if (!m1 || !m2) return 1;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.max(1, Math.round((t2 - t1) / 86400000) + 1);
}

export function computeTravelPhase(travelStay, now = Date.now()) {
  if (!travelStay || !travelStay.checkInDate || !travelStay.checkOutDate) return null;
  const today = jstDay(now);
  const start = travelStay.arrivalDate && travelStay.arrivalDate < travelStay.checkInDate ? travelStay.arrivalDate : travelStay.checkInDate;
  if (today < start) return "before";
  if (today > travelStay.checkOutDate) return "after";
  return "during";
}

function computeNationalMystery(mysteryDoc = {}) {
  const totalActions = Number(mysteryDoc?.totalActions) || 0;
  const registeredChallengers = Math.max(
    Number(mysteryDoc?.registeredChallengers) || 0,
    Array.isArray(mysteryDoc?.registeredUids) ? mysteryDoc.registeredUids.length : 0
  );
  const actualVisitors = Math.max(
    Number(mysteryDoc?.actualVisitors) || 0,
    Array.isArray(mysteryDoc?.visitedUids) ? mysteryDoc.visitedUids.length : 0
  );
  const localCluesCount = Number(mysteryDoc?.localCluesCount) || 0;
  const travelCluesCount = Number(mysteryDoc?.travelCluesCount) || 0;
  let cur = NATIONAL_MYSTERY_STAGES[0];
  for (const st of NATIONAL_MYSTERY_STAGES) {
    cur = st;
    if (totalActions < st.target) break;
  }
  const percent = Math.min(100, Math.round((totalActions / cur.target) * 100));
  return {
    totalActions,
    registeredChallengers,
    actualVisitors,
    targetChallengers: 100000,
    localCluesCount,
    travelCluesCount,
    currentStage: cur.stage,
    stageTitle: cur.title,
    target: cur.target,
    remaining: Math.max(0, cur.target - totalActions),
    percent,
    rewardText: cur.rewardText,
  };
}

function buildFourRankings(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const top20 = (arr) => arr.slice(0, 20);
  return {
    // ① 冒険攻略ランキング（謎解き達成数・ミッション達成数・訪問数）
    adventure: top20(
      [...list].sort(
        (a, b) =>
          (b.adventureScore || 0) - (a.adventureScore || 0) ||
          (b.solvedMysteries || 0) - (a.solvedMysteries || 0) ||
          (b.visitedCount || 0) - (a.visitedCount || 0)
      )
    ),
    // ② キャラクター収集ランキング（獲得カード数・収集達成率）
    collection: top20(
      [...list].sort(
        (a, b) =>
          (b.collectedCards || b.visitedCount || 0) - (a.collectedCards || a.visitedCount || 0) ||
          (b.collectionRate || 0) - (a.collectionRate || 0)
      )
    ),
    // ③ 地域貢献ランキング（新規訪問店舗数・地元サポーター投稿数）
    contribution: top20(
      [...list].sort(
        (a, b) =>
          (b.contributionScore || 0) - (a.contributionScore || 0) ||
          (b.supporterTipsCount || 0) - (a.supporterTipsCount || 0) ||
          (b.visitedCount || 0) - (a.visitedCount || 0)
      )
    ),
    // ④ 全国協力ランキング（共通ミッション・全国イベントへの貢献度）
    national: top20(
      [...list].sort(
        (a, b) =>
          (b.nationalContribution || 0) - (a.nationalContribution || 0) ||
          (b.visitedCount || 0) - (a.visitedCount || 0)
      )
    ),
  };
}

function formatInviteCode(uid = "") {
  if (!uid) return "NASU-GUEST";
  return "NASU-" + createHash("sha256").update(`invite:${uid}`).digest("hex").slice(0, 6).toUpperCase();
}

export function isTravelStayActive(travelStay, now = Date.now()) {
  if (!travelStay || !travelStay.checkInDate || !travelStay.checkOutDate) return false;
  const today = jstDay(now);
  return today >= travelStay.checkInDate && today <= travelStay.checkOutDate;
}

export function addDaysYmd(ymd, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ""));
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function buildMissions(season, seasonRecord, today) {
  const todayCheckins = (seasonRecord.panelCheckins || []).filter((c) => c.day === today);
  const todayUniqueStores = new Set(todayCheckins.map((c) => c.storeId)).size;
  const todayReceipts = (seasonRecord.receipts || []).filter((r) => r.submittedDay === today).length;
  const claimed = new Set(seasonRecord.claimedMissions || []);

  const daily3Id = `${season.seasonId}_daily3_${today}`;
  return [
    {
      id: `${season.seasonId}_checkin_rule`,
      type: "auto",
      pointType: "game",
      title: "設置店の店頭パネルにチェックインしよう",
      description: `設置店は初回訪問 ${DEFAULT_POINT_CONFIG.panel.firstVisitPoints}P・2回目以降は店舗ごとに1日1回 ${DEFAULT_POINT_CONFIG.panel.repeatVisitPoints}P！紹介店QRは初回 ${DEFAULT_POINT_CONFIG.referral.firstVisitPoints}P＋訪問履歴＆手がかり獲得。`,
      rewardLabel: `設置店 初回${DEFAULT_POINT_CONFIG.panel.firstVisitPoints}P / 1日${DEFAULT_POINT_CONFIG.panel.repeatVisitPoints}P`,
      progress: todayUniqueStores,
      target: 1,
      completed: todayUniqueStores >= 1,
      claimed: todayUniqueStores >= 1,
      claimable: false,
    },
    {
      id: daily3Id,
      type: "claimable",
      pointType: "game",
      title: "那須エリアで1日に3キャラ（3店舗）チェックインしよう",
      description: "同じ日に那須エリアの設置店パネルを3店舗巡ると達成ボーナス！",
      rewardLabel: `ゲームP ${DAILY_THREE_CHARS_BONUS_POINTS}P`,
      rewardPoints: DAILY_THREE_CHARS_BONUS_POINTS,
      progress: Math.min(3, todayUniqueStores),
      target: 3,
      completed: todayUniqueStores >= 3,
      claimed: claimed.has(daily3Id),
      claimable: todayUniqueStores >= 3 && !claimed.has(daily3Id),
    },
    {
      id: `${season.seasonId}_receipt_rule`,
      type: "auto",
      pointType: "purchase",
      title: "パネル設置店・紹介店でお買い物レシートを登録しよう",
      description: "購入金額の5%を「購入ポイント」として付与（商品指定割引券との交換専用）。",
      rewardLabel: "購入P 金額の5%",
      progress: todayReceipts,
      target: 1,
      completed: todayReceipts >= 1,
      claimed: todayReceipts >= 1,
      claimable: false,
    },
  ];
}

function ensureGame(state) {
  if (!state.game || typeof state.game !== "object") {
    state.game = {
      areaId: "nasu",
      activeRegionId: DEFAULT_REGION_ID,
      mode: "local",
      travelStay: null,
      regionSettings: {},
      // A. 購入ポイント（レシート5% → 商品指定割引券交換専用）
      purchasePointsEarned: 0,
      purchasePointsSpent: 0,
      // B. ゲームポイント（パネル・QR・ミッション → カード交換・ガチャ専用）
      gamePointsEarned: 0,
      gamePointsSpent: 0,
      hasFirstPanelCheckin: false,
      collectedCharacters: [], // 設置店キャラクターカード
      collectedDiscoveryCards: [], // 旧キー（後方互換のため削除しない・非破壊移行元）
      referralVisits: [], // 紹介店訪問履歴（統一管理）
      receiptHashes: [],
      seasons: {},
      vouchersHistory: [], // 交換済み商品指定割引券
      gachaHistory: [], // ガチャ履歴（既存履歴は削除しない）
      pointLedger: [], // 全獲得・消費・取消台帳
      seasonsParticipated: [],
      solvedChapters: [], // 謎解きクリア済み章ID
      solvedExtraMysteries: [], // シーズン番外編クリア済みID
      supporterTipsCount: 0, // 地元冒険サポーター投稿数
      teamName: "", // 参加チーム名
      invitedByCode: "", // 友人紹介コード
    };
  }
  const g = state.game;
  // 旧バージョン状態からの安全マイグレーション（既存データは削除しない）
  if (typeof g.gamePointsEarned !== "number") g.gamePointsEarned = Number(g.bonusPoints) || 0;
  if (typeof g.gamePointsSpent !== "number") g.gamePointsSpent = Number(g.spentPoints) || 0;
  if (typeof g.purchasePointsEarned !== "number") g.purchasePointsEarned = 0;
  if (typeof g.purchasePointsSpent !== "number") g.purchasePointsSpent = 0;
  if (!Array.isArray(g.collectedCharacters)) g.collectedCharacters = [];
  if (!Array.isArray(g.collectedDiscoveryCards)) g.collectedDiscoveryCards = [];
  // 既存の collectedDiscoveryCards から referralVisits へ非破壊移行
  g.referralVisits = mergeReferralVisits(g);
  // 既存の単一 mode / travelStay から regionSettings へ非破壊移行
  g.regionSettings = buildNormalizedRegionSettings(g);
  if (!g.activeRegionId || !g.regionSettings[g.activeRegionId]) {
    g.activeRegionId = Object.keys(g.regionSettings)[0] || DEFAULT_REGION_ID;
  }
  const activeRegion = g.regionSettings[g.activeRegionId];
  if (activeRegion) {
    g.mode = activeRegion.mode;
    if (activeRegion.mode === "travel") {
      g.travelStay = activeRegion.travelStay || g.travelStay || null;
    }
  }
  if (!Array.isArray(g.vouchersHistory)) g.vouchersHistory = [];
  if (!Array.isArray(g.gachaHistory)) g.gachaHistory = [];
  if (!Array.isArray(g.pointLedger)) g.pointLedger = [];
  if (!Array.isArray(g.solvedChapters)) g.solvedChapters = [];
  if (!Array.isArray(g.solvedExtraMysteries)) g.solvedExtraMysteries = [];
  if (typeof g.supporterTipsCount !== "number") g.supporterTipsCount = 0;
  if (typeof g.teamName !== "string") g.teamName = "";
  if (typeof g.invitedByCode !== "string") g.invitedByCode = "";
  return g;
}

function ensureSeasonRecord(game, seasonId) {
  if (!game.seasons) game.seasons = {};
  if (!game.seasons[seasonId]) {
    game.seasons[seasonId] = {
      panelCheckins: [],
      receipts: [],
      claimedMissions: [],
      gachaCount: 0,
      voucherExchangeCount: 0,
    };
  }
  if (!Array.isArray(game.seasons[seasonId].panelCheckins)) {
    game.seasons[seasonId].panelCheckins = [];
  }
  if (!Array.isArray(game.seasonsParticipated)) game.seasonsParticipated = [];
  if (!game.seasonsParticipated.includes(seasonId)) {
    game.seasonsParticipated.push(seasonId);
  }
  return game.seasons[seasonId];
}

function appendLedger(g, { bucket, kind, points, reason, refId = null, now = Date.now() }) {
  const entry = {
    id: randomUUID(),
    bucket, // "purchase" | "game"
    kind, // "earn" | "spend"
    points,
    reason,
    refId,
    voided: false,
    createdAt: now,
  };
  g.pointLedger = [entry, ...(g.pointLedger || [])].slice(0, 100);
  return entry;
}

export function publicGameState(state = {}, now = Date.now(), extras = {}) {
  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  const g = state.game || {};
  const seasonRec = (g.seasons && g.seasons[season.seasonId]) || {
    panelCheckins: [],
    receipts: [],
    claimedMissions: [],
    gachaCount: 0,
    voucherExchangeCount: 0,
  };

  const regionSettingsRaw = buildNormalizedRegionSettings(g, now);
  const activeRegionId =
    g.activeRegionId && regionSettingsRaw[g.activeRegionId]
      ? g.activeRegionId
      : Object.keys(regionSettingsRaw)[0] || DEFAULT_REGION_ID;
  const activeRegionRaw = regionSettingsRaw[activeRegionId] || {
    regionId: DEFAULT_REGION_ID,
    regionName: "那須塩原市",
    prefecture: "栃木県",
    mode: g.mode === "travel" ? "travel" : "local",
    reason: "",
    travelStay: g.travelStay || null,
    updatedAt: now,
  };

  // 各地域の travelStay に active / phase / stayDays を付与して公開
  const regionSettings = {};
  for (const [rid, entry] of Object.entries(regionSettingsRaw)) {
    const rs = entry.travelStay || null;
    regionSettings[rid] = {
      ...entry,
      travelStay: rs
        ? {
            ...rs,
            stayDays: diffDaysInclusive(rs.arrivalDate || rs.checkInDate, rs.checkOutDate),
            active: isTravelStayActive(rs, now),
            phase: computeTravelPhase(rs, now),
          }
        : null,
    };
  }
  const activeRegion = regionSettings[activeRegionId] || activeRegionRaw;
  const effectiveMode = activeRegion.mode || g.mode || "local";
  const rawStay = effectiveMode === "travel" ? activeRegion.travelStay || g.travelStay || null : g.travelStay || null;
  const travelActive = isTravelStayActive(rawStay, now);
  const travelPhase = computeTravelPhase(rawStay, now);
  const stayDays = rawStay ? diffDaysInclusive(rawStay.arrivalDate || rawStay.checkInDate, rawStay.checkOutDate) : null;
  const hasAnyLocalRegion = Object.values(regionSettings).some((r) => r.mode === "local");
  const collectedList = g.collectedCharacters || [];
  const collectedMap = new Map(collectedList.map((c) => [c.storeId, c]));

  const characterDex = REGISTERED_PANEL_STORES.map((st) => {
    const met = collectedMap.get(st.storeId);
    const metCount = met ? met.metCount : 0;
    return {
      ...st,
      unlocked: Boolean(met),
      metCount,
      loyalty: computeStoreLoyalty(metCount),
      checkedInToday: met ? met.lastMetDay === today : false,
      firstMetAt: met ? met.firstMetAt : null,
    };
  });

  for (const met of collectedList) {
    if (!characterDex.some((d) => d.storeId === met.storeId)) {
      const metCount = met.metCount || 1;
      characterDex.push({
        storeId: met.storeId,
        storeName: met.storeName || met.storeId,
        prefecture: "栃木県",
        municipality: met.municipality || "那須エリア",
        characterName: met.characterName || "ご縁ガール",
        image:
          met.storeId === "C004"
            ? "img/main-otawara-chika.png?v=20270102"
            : met.storeId === "C005"
            ? "img/char-c005-nasuraizu.png?v=20270102"
            : met.storeId === "C006"
            ? "img/char-c006-nasuyama.png?v=20270102"
            : met.storeId === "C007"
            ? "img/char-c007-nonnonya.png?v=20270102"
            : `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(met.storeId)}`,
        fallbackImage: "../assets/karino-milk-midcity.png",
        storePageUrl: `/goen-map/store.html?id=${encodeURIComponent(met.storeId)}`,
        unlocked: true,
        metCount,
        loyalty: computeStoreLoyalty(metCount),
        checkedInToday: met.lastMetDay === today,
        firstMetAt: met.firstMetAt || null,
      });
    }
  }

  const purchaseEarned = Number(g.purchasePointsEarned) || 0;
  const purchaseSpent = Number(g.purchasePointsSpent) || 0;
  const purchaseBalance = Math.max(0, purchaseEarned - purchaseSpent);

  const gameEarned = Number(g.gamePointsEarned) || 0;
  const gameSpent = Number(g.gamePointsSpent) || 0;
  const gameBalance = Math.max(0, gameEarned - gameSpent);

  const solvedSet = new Set(Array.isArray(g.solvedChapters) ? g.solvedChapters : []);
  // 紹介店訪問履歴（旧 collectedDiscoveryCards と新 referralVisits を非破壊統合）
  const referralVisitList = mergeReferralVisits(g);
  const referralVisitMap = new Map(referralVisitList.map((d) => [d.storeId, d]));

  const referralVisitHistory = REGISTERED_REFERRAL_STORES.map((st) => {
    const met = referralVisitMap.get(st.storeId);
    return {
      storeId: st.storeId,
      storeName: st.storeName,
      municipality: st.municipality,
      category: st.category,
      storeType: "referral",
      storePageUrl: st.storePageUrl,
      visited: Boolean(met),
      unlocked: Boolean(met),
      firstVisitedAt: met ? met.firstVisitedAt : null,
      firstVisitedDay: met ? met.firstVisitedDay : null,
      firstMetAt: met ? met.firstVisitedAt : null,
      visitCount: met ? met.visitCount : 0,
      firstBonusAwarded: Boolean(met && met.firstBonusAwarded),
      clueCode: st.clueCode,
      clueTitle: st.clueTitle,
    };
  });
  for (const met of referralVisitList) {
    if (!referralVisitHistory.some((d) => d.storeId === met.storeId)) {
      referralVisitHistory.push({
        storeId: met.storeId,
        storeName: met.storeName || met.storeId,
        municipality: met.municipality || "那須エリア",
        category: met.category || "提携・紹介店舗",
        storeType: "referral",
        storePageUrl: `/goen-map/store.html?id=${encodeURIComponent(met.storeId)}`,
        visited: true,
        unlocked: true,
        firstVisitedAt: met.firstVisitedAt || null,
        firstVisitedDay: met.firstVisitedDay || null,
        firstMetAt: met.firstVisitedAt || null,
        visitCount: met.visitCount || 1,
        firstBonusAwarded: met.firstBonusAwarded !== false,
        clueCode: "REF-SP",
        clueTitle: `${met.storeName || met.storeId}の手がかり`,
      });
    }
  }
  // 後方互換エイリアス（既存API参照を壊さない・UIでは「紹介店訪問履歴」を表示）
  const discoveryDex = referralVisitHistory;

  const panelVisitedCount = collectedMap.size;
  const referralVisitedCount = referralVisitMap.size;
  const totalVisitedCount = panelVisitedCount + referralVisitedCount;

  const panelClues = Object.values(STORE_CLUES).map((clue) => {
    const unlocked = collectedMap.has(clue.storeId);
    return {
      storeId: clue.storeId,
      storeName: clue.storeName,
      storeType: "panel",
      clueCode: clue.clueCode,
      clueTitle: clue.clueTitle,
      unlocked,
      clueKeyword: unlocked ? clue.clueKeyword : null,
      clueText: unlocked ? clue.clueText : "設置店を訪問して店頭パネルにチェックインすると手がかりが解放されます。",
    };
  });

  const referralClues = REGISTERED_REFERRAL_STORES.map((st) => {
    const unlocked = referralVisitMap.has(st.storeId);
    return {
      storeId: st.storeId,
      storeName: st.storeName,
      storeType: "referral",
      clueCode: st.clueCode,
      clueTitle: st.clueTitle,
      unlocked,
      clueKeyword: unlocked ? st.clueKeyword : null,
      clueText: unlocked ? st.clueText : "紹介店を訪問して店頭QRコードを読み取ると訪問履歴と手がかりが解放されます。",
    };
  });

  const storeClues = [...panelClues, ...referralClues];

  const storyChapters = STORY_CHAPTERS.map((ch) => {
    const solved = solvedSet.has(ch.id);
    const prevOk = !ch.requiredPrevChapter || solvedSet.has(ch.requiredPrevChapter);
    const reqPanel = Number(ch.requiredPanelVisits) || 0;
    const reqRef = Number(ch.requiredReferralVisits) || 0;
    const visitsOk =
      totalVisitedCount >= ch.requiredVisits &&
      panelVisitedCount >= reqPanel &&
      referralVisitedCount >= reqRef;
    const unlocked = prevOk && visitsOk;
    const lockMsg =
      reqPanel > 0 && reqRef > 0
        ? `設置店${reqPanel}店舗（現在${panelVisitedCount}）＋紹介店${reqRef}店舗（現在${referralVisitedCount}）の両方を訪問すると謎が解放されます`
        : `設置店または紹介店を${ch.requiredVisits}店舗訪問すると謎が解放されます（現在 ${totalVisitedCount}店舗）`;
    return {
      id: ch.id,
      chapterNo: ch.chapterNo,
      chapterLabel: ch.chapterLabel,
      title: ch.title,
      goalText: ch.goalText,
      requiredVisits: ch.requiredVisits,
      requiredPanelVisits: reqPanel,
      requiredReferralVisits: reqRef,
      currentVisits: Math.min(totalVisitedCount, ch.requiredVisits),
      currentPanelVisits: Math.min(panelVisitedCount, reqPanel),
      currentReferralVisits: Math.min(referralVisitedCount, reqRef),
      question: unlocked || solved ? ch.question : lockMsg,
      hint: ch.hint,
      rewardGamePoints: ch.rewardGamePoints,
      rewardBadge: ch.rewardBadge,
      unlocked,
      solved,
    };
  });

  const currentChapterObj = storyChapters.find((ch) => !ch.solved) || storyChapters[storyChapters.length - 1];
  const leaderboardEntries = Array.isArray(extras.leaderboard) ? extras.leaderboard : [];
  const mainCleared = solvedSet.has("ch5_national_finale");
  const isLocalMode = effectiveMode === "local" || hasAnyLocalRegion;
  const solvedExtraSet = new Set(Array.isArray(g.solvedExtraMysteries) ? g.solvedExtraMysteries : []);
  const seasonalExtras = Object.values(SEASONAL_EXTRA_MYSTERIES).map((ex) => {
    const solved = solvedExtraSet.has(ex.id);
    const isActiveSeason = ex.seasonKey === season.key;
    const unlocked = mainCleared && isLocalMode && isActiveSeason;
    return {
      id: ex.id,
      seasonKey: ex.seasonKey,
      seasonLabel: ex.seasonLabel,
      badge: ex.badge,
      title: ex.title,
      isActiveSeason,
      unlocked,
      solved,
      question: unlocked || solved ? ex.question : !mainCleared ? "本編（最終章）をクリアすると解放されます。" : !isLocalMode ? "地元モードの会員限定ミッションです。" : `${ex.seasonLabel}の開催期間に解放されます。`,
      hint: ex.hint,
      rewardGamePoints: ex.rewardGamePoints,
      rewardBadge: ex.rewardBadge,
    };
  });
  const nasuMasterPassport = mainCleared || panelVisitedCount >= 4;

  return {
    area: AREAS.nasu,
    nationalAreas: {
      activeAreaId: "nasu",
      hasNasuMasterPassport: nasuMasterPassport,
      passportTitle: nasuMasterPassport ? "👑 那須マスター遠征パス（保有中）" : "🧭 那須マスター遠征パス（設置店4店舗訪問または最終章クリアで解放）",
      areas: Object.values(AREAS),
    },
    season,
    mode: effectiveMode,
    travelStay: rawStay ? { ...rawStay, stayDays, active: travelActive, phase: travelPhase } : null,
    activeRegionId,
    activeRegion,
    availableRegions: REGION_CATALOG,
    regionSettings,
    localRegionsCount: Object.values(regionSettings).filter((r) => r.mode === "local").length,
    travelRegionsCount: Object.values(regionSettings).filter((r) => r.mode === "travel").length,
    rank: computeRankByCollected(collectedMap.size),
    nationalEvent: computeNationalMystery(extras.mysteryDoc || { totalActions: Number(extras.nationalTotalActions) || 0 }),
    leaderboard: leaderboardEntries.slice(0, 20),
    rankings: buildFourRankings(leaderboardEntries),
    mystery: {
      currentChapterNo: currentChapterObj?.chapterNo || 1,
      currentChapterLabel: currentChapterObj?.chapterLabel || "第1章",
      solvedCount: solvedSet.size,
      totalChapters: STORY_CHAPTERS.length,
      mainCleared,
      cluesUnlockedCount: storeClues.filter((c) => c.unlocked).length,
      totalClues: storeClues.length,
      clues: storeClues,
      chapters: storyChapters,
      seasonalExtras,
    },
    supporter: {
      isLocalSupporter: isLocalMode,
      myTipsCount: Number(g.supporterTipsCount) || 0,
      tips: Array.isArray(extras.supporterTips) ? extras.supporterTips.slice(0, 30) : [],
    },
    social: {
      inviteCode: extras.uid ? formatInviteCode(extras.uid) : "NASU-GUEST",
      teamName: g.teamName || "",
      invitedByCode: g.invitedByCode || "",
      snsCampaigns: SNS_CAMPAIGN_TEMPLATES,
      note: "※SNS投稿や友人紹介だけでは店舗訪問の報酬は付与されません。実店舗への訪問が攻略条件です。",
    },
    hasFirstPanelCheckin: Boolean(g.hasFirstPanelCheckin),
    pointSystem: {
      separated: true,
      interchangeAllowed: false,
      purchasePoints: {
        earned: purchaseEarned,
        spent: purchaseSpent,
        balance: purchaseBalance,
        purpose: "参加店舗の商品指定割引券との交換専用（カード交換・ガチャ不可）",
      },
      gamePoints: {
        earned: gameEarned,
        spent: gameSpent,
        balance: gameBalance,
        purpose: "キャラクターカード交換・ゲームポイントガチャ参加専用（割引券交換不可）",
      },
    },
    pointConfig: DEFAULT_POINT_CONFIG,
    pointRules: {
      panelFirst: DEFAULT_POINT_CONFIG.panel.firstVisitPoints,
      panelDaily: DEFAULT_POINT_CONFIG.panel.repeatVisitPoints,
      panelRepeatRule: DEFAULT_POINT_CONFIG.panel.repeatRule,
      referralFirst: DEFAULT_POINT_CONFIG.referral.firstVisitPoints,
      referralRepeat: DEFAULT_POINT_CONFIG.referral.repeatVisitPoints,
      dailyThreeCharsBonus: DEFAULT_POINT_CONFIG.dailyThreeCharsBonus,
      receiptRatePercent: DEFAULT_POINT_CONFIG.receiptRatePercent,
      gachaCostGamePoints: DEFAULT_POINT_CONFIG.gachaCostGamePoints,
    },
    panelStoreGoods: PANEL_STORE_GOODS,
    collectedStores: Object.fromEntries(
      collectedList.map((c) => [
        c.storeId,
        {
          unlocked: true,
          metCount: c.metCount || 1,
          checkedInToday: c.lastMetDay === today,
          firstMetAt: c.firstMetAt || null,
        },
      ])
    ),
    characterDex,
    collectedCount: panelVisitedCount,
    totalCharacters: characterDex.length,
    referralVisitHistory,
    referralVisitedCount,
    totalReferralStores: referralVisitHistory.length,
    discoveryDex,
    discoveryCollectedCount: referralVisitedCount,
    totalDiscoveryCards: referralVisitHistory.length,
    missions: buildMissions(season, seasonRec, today),
    receipts: (seasonRec.receipts || []).slice(0, 20),
    storeVouchers: STORE_VOUCHERS.filter((v) => v.active).map((v) => ({
      ...v,
      effectiveDiscount: Math.min(v.discountAmount, v.regularPrice),
    })),
    vouchersHistory: (g.vouchersHistory || []).slice(0, 30),
    gachaCost: GACHA_COST_GAME_POINTS,
    gachaHistory: (g.gachaHistory || []).slice(0, 30),
    gachaCatalogMeta: GACHA_TABLE.map((item) => ({
      tier: item.tier,
      weight: item.weight,
      sponsorName: item.sponsorName,
      providerType: item.providerType,
      providerStoreId: item.providerStoreId,
      providerVerified: item.providerVerified,
      label: item.label,
    })),
    pointLedger: (g.pointLedger || []).slice(0, 30),
    sponsorAds: SPONSOR_ADS,
    adventure: {
      seasonalEvent: SEASONAL_EVENTS[season.key] || SEASONAL_EVENTS.winter,
      missions: ADVENTURE_MISSIONS_CATALOG.map((m) => {
        const todayCheckins = (seasonRec.panelCheckins || []).filter((c) => c.day === today);
        const todayUnique = new Set(todayCheckins.map((c) => c.storeId)).size;
        const progress =
          m.categoryFilter === "daily3"
            ? Math.min(m.target, todayUnique)
            : m.categoryFilter === "panel"
            ? Math.min(m.target, collectedMap.size)
            : Math.min(m.target, todayUnique);
        return {
          ...m,
          progress,
          completed: progress >= m.target,
        };
      }),
      progress: {
        level: computeRankByCollected(totalVisitedCount).level,
        title: computeRankByCollected(totalVisitedCount).title,
        visitedCount: totalVisitedCount,
        panelVisitedCount,
        referralVisitedCount,
        totalPanelStores: characterDex.length,
        totalReferralStores: referralVisitHistory.length,
        gamePointsBalance: gameBalance,
        purchasePointsBalance: purchaseBalance,
      },
      visitedStoreIds: [...collectedList.map((c) => c.storeId), ...referralVisitList.map((d) => d.storeId)],
    },
    annualSeasons: Object.values(SEASON_DEFS).map((s) => ({
      key: s.key,
      label: s.label,
      periodText: s.periodText,
      theme: s.theme,
      badge: s.badge,
      active: s.key === season.key,
    })),
  };
}

async function getSharedExtras(repo, uid = null) {
  const [mystery, board, tips] = await Promise.all([
    repo.get("game/national_mystery/nasu").catch(() => null),
    repo.get("game/leaderboard/nasu").catch(() => null),
    repo.get("game/supporter_tips/nasu").catch(() => null),
  ]);
  return {
    uid,
    mysteryDoc: mystery || {},
    nationalTotalActions: Number(mystery?.totalActions) || 0,
    leaderboard: Array.isArray(board?.entries) ? board.entries : [],
    supporterTips: Array.isArray(tips?.tips) ? tips.tips : [],
  };
}

async function ensureRegisteredChallenger(repo, uid) {
  if (!uid) return;
  await repo
    .atomic("game/national_mystery/nasu", (s) => {
      const reg = Array.isArray(s.registeredUids) ? [...s.registeredUids] : [];
      if (!reg.includes(uid)) {
        reg.push(uid);
        s.registeredUids = reg;
        s.registeredChallengers = Math.max(Number(s.registeredChallengers) || 0, reg.length);
      }
      return s;
    })
    .catch(() => {});
}

async function recordGlobalProgress(repo, uid, state, delta = 1, { isVisit = false, isSupporterTip = false } = {}) {
  const g = state?.game || {};
  const mode = g.mode === "travel" ? "travel" : "local";
  const [mystery, board, tips] = await Promise.all([
    repo.atomic("game/national_mystery/nasu", (s) => {
      s.totalActions = (Number(s.totalActions) || 0) + delta;
      const reg = Array.isArray(s.registeredUids) ? [...s.registeredUids] : [];
      if (uid && !reg.includes(uid)) reg.push(uid);
      s.registeredUids = reg;
      s.registeredChallengers = Math.max(Number(s.registeredChallengers) || 0, reg.length);

      if (isVisit && uid) {
        const vis = Array.isArray(s.visitedUids) ? [...s.visitedUids] : [];
        if (!vis.includes(uid)) vis.push(uid);
        s.visitedUids = vis;
        s.actualVisitors = Math.max(Number(s.actualVisitors) || 0, vis.length);
      }
      if (delta > 0) {
        if (mode === "travel") s.travelCluesCount = (Number(s.travelCluesCount) || 0) + delta;
        else s.localCluesCount = (Number(s.localCluesCount) || 0) + delta;
      }
      return s;
    }),
    repo.atomic("game/leaderboard/nasu", (s) => {
      const entries = Array.isArray(s.entries) ? [...s.entries] : [];
      const panelCount = (g.collectedCharacters || []).length;
      const referralCount = mergeReferralVisits(g).length;
      const visitedCount = panelCount + referralCount;
      const solvedMysteries = Array.isArray(g.solvedChapters) ? g.solvedChapters.length : 0;
      const claimedMissions = Object.values(g.seasons || {}).reduce(
        (acc, sr) => acc + (Array.isArray(sr?.claimedMissions) ? sr.claimedMissions.length : 0),
        0
      );
      const supporterTipsCount = Number(g.supporterTipsCount) || 0;
      // 紹介店にはキャラクターが存在しないため、キャラクター収集は設置店キャラクターのみを対象とする
      const collectedCards = panelCount;
      const maxCards = REGISTERED_PANEL_STORES.length;
      const collectionRate = Math.min(100, Math.round((collectedCards / Math.max(1, maxCards)) * 100));
      const adventureScore = solvedMysteries * 100 + claimedMissions * 50 + visitedCount * 10;
      const contributionScore = visitedCount * 20 + supporterTipsCount * 30;
      const nationalContribution = visitedCount * 15 + solvedMysteries * 40 + supporterTipsCount * 10;
      const gamePoints = Math.max(0, (Number(g.gamePointsEarned) || 0) - (Number(g.gamePointsSpent) || 0));
      const nickname = state?.profile?.nickname || state?.memberId || "那須の冒険者";
      const rank = computeRankByCollected(visitedCount);
      const idx = entries.findIndex((e) => e.uid === uid);
      const row = {
        uid,
        nickname,
        mode,
        teamName: g.teamName || "",
        visitedCount,
        solvedMysteries,
        claimedMissions,
        collectedCards,
        collectionRate,
        supporterTipsCount,
        adventureScore,
        contributionScore,
        nationalContribution,
        gamePoints,
        level: rank.level,
        title: rank.title,
        updatedAt: Date.now(),
      };
      if (idx >= 0) entries[idx] = row;
      else entries.push(row);
      entries.sort((a, b) => b.visitedCount - a.visitedCount || b.gamePoints - a.gamePoints);
      s.entries = entries.slice(0, 50);
      return s;
    }),
    repo.get("game/supporter_tips/nasu").catch(() => null),
  ]);
  return {
    uid,
    mysteryDoc: mystery || {},
    nationalTotalActions: Number(mystery?.totalActions) || 0,
    leaderboard: Array.isArray(board?.entries) ? board.entries : [],
    supporterTips: Array.isArray(tips?.tips) ? tips.tips : [],
  };
}

export async function getPublicGameOverview(repo, now = Date.now()) {
  const extras = await getSharedExtras(repo, null);
  return publicGameState({}, now, extras);
}

export async function getGameStatus(repo, uid, now = Date.now()) {
  await ensureRegisteredChallenger(repo, uid);
  const [userState, extras] = await Promise.all([repo.get(userKey(uid)), getSharedExtras(repo, uid)]);
  return publicGameState(userState || {}, now, extras);
}

export async function setGameMode(repo, uid, input = {}, now = Date.now()) {
  const action = typeof input.action === "string" ? input.action.trim() : "";
  const hasExplicitRegion = typeof input.regionId === "string" && input.regionId.trim().length > 0;
  const requestedRegionId = hasExplicitRegion ? input.regionId.trim() : null;
  const requestedRegionName = typeof input.regionName === "string" ? input.regionName.trim().slice(0, 40) : "";
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 40) : "";
  const switchActive = input.switchActive !== false;

  // 地域切替のみ（既存設定を保持したままアクティブ地域を変更）
  if (action === "switch_region") {
    if (!requestedRegionId) fail("切り替え先の地域IDを指定してください。", 400);
    const meta = resolveRegionMeta(requestedRegionId, requestedRegionName);
    const season = getCurrentSeason(now, "nasu");
    const updated = await repo.atomic(userKey(uid), (state) => {
      const g = ensureGame(state);
      ensureSeasonRecord(g, season.seasonId);
      if (!g.regionSettings[meta.regionId]) {
        g.regionSettings[meta.regionId] = {
          regionId: meta.regionId,
          regionName: meta.regionName,
          prefecture: meta.prefecture,
          mode: "local",
          reason: "",
          travelStay: null,
          updatedAt: now,
        };
      }
      g.activeRegionId = meta.regionId;
      const cur = g.regionSettings[meta.regionId];
      g.mode = cur.mode;
      if (cur.mode === "travel") g.travelStay = cur.travelStay || null;
      return state;
    });
    const extras = await getSharedExtras(repo, uid);
    await ensureRegisteredChallenger(repo, uid);
    return publicGameState(updated, now, extras);
  }

  const mode = input.mode === "travel" ? "travel" : input.mode === "local" ? "local" : null;
  if (!mode) fail("参加モードは「local（地元）」または「travel（旅行）」を選択してください。");

  let travelStay = null;
  if (mode === "travel") {
    const checkInDate =
      typeof input.checkInDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.checkInDate)
        ? input.checkInDate
        : jstDay(now);
    const checkOutDate =
      typeof input.checkOutDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.checkOutDate)
        ? input.checkOutDate
        : addDaysYmd(checkInDate, 1);
    const arrivalDate =
      typeof input.arrivalDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.arrivalDate)
        ? input.arrivalDate
        : checkInDate;
    if (!checkOutDate || checkOutDate < checkInDate) {
      fail("チェックアウト日はチェックイン日以降の日付を選択してください。");
    }
    if (arrivalDate > checkOutDate) {
      fail("到着予定日はチェックアウト日以前の日付を選択してください。");
    }
    const hotelName = typeof input.hotelName === "string" ? input.hotelName.trim().slice(0, 60) : "";
    const stayDays = diffDaysInclusive(arrivalDate < checkInDate ? arrivalDate : checkInDate, checkOutDate);
    travelStay = {
      checkInDate,
      checkOutDate,
      arrivalDate,
      stayDays,
      hotelName: hotelName || "宿泊施設",
      activatedAt: now,
    };
  }

  const season = getCurrentSeason(now, "nasu");
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    ensureSeasonRecord(g, season.seasonId);
    const targetRegionId = requestedRegionId || g.activeRegionId || DEFAULT_REGION_ID;
    const meta = resolveRegionMeta(targetRegionId, requestedRegionName);
    const prev = g.regionSettings[meta.regionId] || null;
    g.regionSettings[meta.regionId] = {
      regionId: meta.regionId,
      regionName: requestedRegionName || prev?.regionName || meta.regionName,
      prefecture: prev?.prefecture || meta.prefecture,
      mode,
      reason: reason || (mode === "local" ? (prev?.mode === "local" ? prev.reason : "居住地・生活圏") : (prev?.mode === "travel" ? prev.reason : "観光・旅行")),
      travelStay: mode === "travel" ? travelStay : null,
      updatedAt: now,
    };
    if (switchActive) {
      g.activeRegionId = meta.regionId;
      g.mode = mode;
      if (mode === "travel") g.travelStay = travelStay;
    } else if (g.activeRegionId === meta.regionId) {
      g.mode = mode;
      if (mode === "travel") g.travelStay = travelStay;
    }
    return state;
  });
  const extras = await getSharedExtras(repo, uid);
  await ensureRegisteredChallenger(repo, uid);
  return publicGameState(updated, now, extras);
}

/**
 * 設置店パネルチェックイン → 【ゲームポイント】付与（初回300P / 1日1回100P）
 */
export async function recordPanelEncounter(repo, uid, input = {}, now = Date.now()) {
  const storeId = typeof input.storeId === "string" ? input.storeId.trim() : "";
  if (!storeId) fail("対象の設置店IDを指定してください。", 400);

  const known = REGISTERED_PANEL_STORES.find((p) => p.storeId === storeId);
  if (!known && !/^C\d{3,}$/i.test(storeId)) {
    fail("対象の設置店が見つかりません。", 404);
  }

  const entry = known || {
    storeId,
    storeName: typeof input.storeName === "string" && input.storeName.trim() ? input.storeName.trim().slice(0, 60) : storeId,
    municipality: typeof input.municipality === "string" && input.municipality.trim() ? input.municipality.trim().slice(0, 30) : "那須エリア",
    characterName: typeof input.characterName === "string" && input.characterName.trim() ? input.characterName.trim().slice(0, 40) : "ご縁ガール",
  };

  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  let awardedPoints = 0;
  let isFirstEverPanel = false;
  let isNewDexEntry = false;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const eff = getEffectiveModeAndStay(g, entry.municipality);
    if (eff.mode === "travel" && !isTravelStayActive(eff.travelStay, now)) {
      fail(
        "旅行モードのポイント付与は設定したチェックイン日〜チェックアウト日の期間内のみ対象です。",
        400,
        "travel_stay_inactive"
      );
    }

    const existing = g.collectedCharacters.find((c) => c.storeId === entry.storeId);
    if (existing && existing.lastMetDay === today) {
      fail("この店舗のパネルは本日すでにチェックイン済みです（店舗ごとに1日1回まで）。", 409, "already_checked_in_today");
    }
    if (
      existing &&
      DEFAULT_POINT_CONFIG.panel.repeatRule === "global_daily" &&
      (rec.panelCheckins || []).some((c) => c.day === today && !c.isStoreFirst)
    ) {
      fail("2回目以降の設置店チェックインは全設置店を通じて1日1回までです。", 409, "already_checked_in_global_today");
    }

    const isStoreFirst = !existing;
    isFirstEverPanel = !g.hasFirstPanelCheckin;
    awardedPoints = isStoreFirst
      ? DEFAULT_POINT_CONFIG.panel.firstVisitPoints
      : DEFAULT_POINT_CONFIG.panel.repeatVisitPoints;

    g.hasFirstPanelCheckin = true;
    g.gamePointsEarned += awardedPoints;
    rec.panelCheckins.push({ storeId: entry.storeId, day: today, points: awardedPoints, isStoreFirst, at: now });
    appendLedger(g, {
      bucket: "game",
      kind: "earn",
      points: awardedPoints,
      reason: isStoreFirst
        ? `設置店初回パネルチェックイン（${entry.storeName}）`
        : `パネルチェックイン（${entry.storeName}）`,
      refId: entry.storeId,
      now,
    });

    if (!existing) {
      isNewDexEntry = true;
      g.collectedCharacters.push({
        storeId: entry.storeId,
        storeName: entry.storeName,
        characterName: entry.characterName,
        municipality: entry.municipality,
        firstMetAt: now,
        metCount: 1,
        lastMetDay: today,
      });
    } else {
      existing.metCount = (Number(existing.metCount) || 0) + 1;
      existing.lastMetDay = today;
    }

    return state;
  });

  const latestMet = (updated.game?.collectedCharacters || []).find((c) => c.storeId === entry.storeId);
  const newMetCount = Number(latestMet?.metCount) || 1;
  const loyalty = computeStoreLoyalty(newMetCount);
  const loyaltyRankUp = [5, 10, 30].includes(newMetCount) ? loyalty : null;
  const extras = await recordGlobalProgress(repo, uid, updated, 1, { isVisit: true });

  return {
    encounter: entry,
    clueUnlocked: STORE_CLUES[entry.storeId] || null,
    isFirstEverPanel,
    isNewDexEntry,
    loyalty,
    loyaltyRankUp,
    pointType: "game",
    awardedPoints,
    game: publicGameState(updated, now, extras),
  };
}

/**
 * 紹介店QR訪問 → 【ゲームポイント】初回のみ50P ＋ 訪問履歴記録＆手がかり獲得（2回目以降は付与なし）
 * ※紹介店にはキャラクターカード・発見カードは作成しない
 */
export async function recordReferralVisit(repo, uid, input = {}, now = Date.now()) {
  const storeId = typeof input.storeId === "string" ? input.storeId.trim() : "";
  if (!storeId) fail("対象の紹介店IDを指定してください。", 400);

  const known = REGISTERED_REFERRAL_STORES.find((r) => r.storeId === storeId);
  if (!known && !/^SPOT_[A-Za-z0-9_-]{4,80}$/i.test(storeId)) {
    fail("対象の紹介店が見つかりません。", 404);
  }

  const entry = known || {
    storeId,
    storeName: typeof input.storeName === "string" && input.storeName.trim() ? input.storeName.trim().slice(0, 60) : storeId,
    municipality: typeof input.municipality === "string" && input.municipality.trim() ? input.municipality.trim().slice(0, 30) : "那須エリア",
    category: typeof input.category === "string" && input.category.trim() ? input.category.trim().slice(0, 30) : "提携・紹介店舗",
    clueCode: "REF-SP",
    clueTitle: `${typeof input.storeName === "string" && input.storeName.trim() ? input.storeName.trim() : "紹介店"}の手がかり`,
    clueKeyword: "ご縁",
    clueText: "「紹介店への訪問で新たな手がかりを手に入れた！設置店と合わせて那須の謎を解こう」",
  };

  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  const awardedPoints = DEFAULT_POINT_CONFIG.referral.firstVisitPoints;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    ensureSeasonRecord(g, season.seasonId);
    const eff = getEffectiveModeAndStay(g, entry.municipality);
    if (eff.mode === "travel" && !isTravelStayActive(eff.travelStay, now)) {
      fail(
        "旅行モードのポイント付与は設定したチェックイン日〜チェックアウト日の期間内のみ対象です。",
        400,
        "travel_stay_inactive"
      );
    }

    // 新訪問履歴と旧 collectedDiscoveryCards の両方を参照し、初回50Pの二重付与を完全に防止
    const existingModern = (g.referralVisits || []).find((d) => d.storeId === entry.storeId);
    const existingLegacy = (g.collectedDiscoveryCards || []).find((d) => d.storeId === entry.storeId);
    if (existingModern || existingLegacy) {
      fail("この紹介店はすでに初回訪問済みです（紹介店のポイント付与は初回のみ50Pです）。", 409, "already_visited_referral");
    }

    g.gamePointsEarned += awardedPoints;
    const visitRecord = {
      storeId: entry.storeId,
      storeName: entry.storeName,
      municipality: entry.municipality,
      category: entry.category,
      firstVisitedAt: now,
      firstVisitedDay: today,
      visitCount: 1,
      firstBonusAwarded: true,
    };
    g.referralVisits.push(visitRecord);
    // 後方互換のため旧配列にも非破壊で同期（削除しない）
    g.collectedDiscoveryCards.push({
      storeId: entry.storeId,
      storeName: entry.storeName,
      municipality: entry.municipality,
      category: entry.category,
      firstMetAt: now,
      firstMetDay: today,
    });
    appendLedger(g, {
      bucket: "game",
      kind: "earn",
      points: awardedPoints,
      reason: `紹介店初回QR訪問（${entry.storeName}）`,
      refId: entry.storeId,
      now,
    });
    return state;
  });

  const extras = await recordGlobalProgress(repo, uid, updated, 1, { isVisit: true });
  return {
    visit: entry,
    visitHistoryEntry: {
      storeId: entry.storeId,
      storeName: entry.storeName,
      municipality: entry.municipality,
      firstVisitedAt: now,
      firstVisitedDay: today,
      firstBonusAwarded: true,
    },
    clueUnlocked: {
      storeId: entry.storeId,
      storeName: entry.storeName,
      clueCode: entry.clueCode,
      clueKeyword: entry.clueKeyword,
      clueText: entry.clueText,
    },
    pointType: "game",
    awardedPoints,
    game: publicGameState(updated, now, extras),
  };
}

/**
 * レシート登録 → 【購入ポイント】付与（購入金額の5%・商品指定割引券交換専用）
 */
export async function submitReceipt(repo, uid, input = {}, now = Date.now(), options = {}) {
  const storeName = typeof input.storeName === "string" ? input.storeName.trim().slice(0, 60) : "";
  const amount = Math.floor(Number(input.amount));
  const receiptDate =
    typeof input.receiptDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.receiptDate)
      ? input.receiptDate
      : jstDay(now);

  if (!storeName) fail("対象店舗名（設置店・紹介店）を入力してください。");
  if (!Number.isFinite(amount) || amount < 100 || amount > 500000) {
    fail("お支払い金額は100円〜500,000円の範囲で指定してください。");
  }

  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  const receiptHash = createHash("sha256")
    .update(`${uid}|${storeName.toLowerCase()}|${receiptDate}|${amount}`)
    .digest("hex")
    .slice(0, 24);

  const rawPoints = Math.floor(amount * RECEIPT_POINT_RATE);
  const awardedPoints = Math.min(RECEIPT_MAX_POINTS, Math.max(RECEIPT_MIN_POINTS, rawPoints));

  let receiptEntry = null;
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const eff = getEffectiveModeAndStay(g, "");
    if (eff.mode === "travel" && !isTravelStayActive(eff.travelStay, now)) {
      fail("旅行モードでのポイント付与はチェックイン日〜チェックアウト日の期間内のみ有効です。", 400, "travel_stay_inactive");
    }
    const hashes = g.receiptHashes || [];
    if (hashes.includes(receiptHash)) {
      fail("同一レシートはすでに登録されています（重複登録不可）。", 409, "duplicate_receipt");
    }
    const todayCount = (rec.receipts || []).filter((r) => r.submittedDay === today).length;
    if (todayCount >= RECEIPT_DAILY_LIMIT) {
      fail(`レシート登録は1日${RECEIPT_DAILY_LIMIT}枚までです。明日またお試しください。`, 429, "receipt_daily_limit");
    }

    receiptEntry = {
      id: randomUUID(),
      storeName,
      amount,
      receiptDate,
      submittedDay: today,
      awardedPoints,
      pointType: "purchase",
      hasPhoto: Boolean(input.hasPhoto || input.imageDataUrl),
      ocrVerified: Boolean(options.ocrVerified),
      status: "approved",
      createdAt: now,
    };
    g.receiptHashes = [receiptHash, ...hashes].slice(0, 200);
    rec.receipts = [receiptEntry, ...(rec.receipts || [])].slice(0, 50);
    g.purchasePointsEarned += awardedPoints;
    appendLedger(g, {
      bucket: "purchase",
      kind: "earn",
      points: awardedPoints,
      reason: `レシート登録5%（${storeName} ¥${amount.toLocaleString()}）`,
      refId: receiptEntry.id,
      now,
    });
    return state;
  });

  return {
    receipt: receiptEntry,
    pointType: "purchase",
    awardedPoints,
    game: publicGameState(updated, now),
  };
}

/**
 * 周遊ミッション達成報酬 → 【ゲームポイント】付与
 */
export async function claimMission(repo, uid, input = {}, now = Date.now()) {
  const missionId = typeof input.missionId === "string" ? input.missionId.trim() : "";
  if (!missionId) fail("ミッションIDを指定してください。");

  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  let claimedMission = null;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const missions = buildMissions(season, rec, today);
    const target = missions.find((m) => m.id === missionId);
    if (!target || target.type !== "claimable") fail("受取可能なミッションが見つかりません。", 404);
    if (!target.completed) fail("まだミッション条件を達成していません。", 400, "mission_incomplete");
    if (target.claimed) fail("このミッション報酬はすでに受け取り済みです。", 409, "already_claimed");

    rec.claimedMissions.push(target.id);
    g.gamePointsEarned += target.rewardPoints;
    appendLedger(g, {
      bucket: "game",
      kind: "earn",
      points: target.rewardPoints,
      reason: `ミッション達成（${target.title}）`,
      refId: target.id,
      now,
    });
    claimedMission = target;
    return state;
  });

  return {
    mission: claimedMission,
    pointType: "game",
    game: publicGameState(updated, now),
  };
}

/**
 * 購入ポイント専用：商品指定割引券との交換（ゲームポイントは使用不可）
 */
export async function exchangeVoucher(repo, uid, input = {}, now = Date.now()) {
  const voucherId = typeof input.voucherId === "string" ? input.voucherId.trim() : "";
  const voucher = STORE_VOUCHERS.find((v) => v.id === voucherId && v.active);
  if (!voucher) fail("対象の商品指定割引券が見つかりません。", 404);

  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  if (voucher.expiresAt && today > voucher.expiresAt) {
    fail("この割引券は利用期限を過ぎています。", 400, "voucher_expired");
  }

  const effectiveDiscount = Math.min(voucher.discountAmount, voucher.regularPrice);
  let issued = null;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const purchaseBalance = Math.max(0, (Number(g.purchasePointsEarned) || 0) - (Number(g.purchasePointsSpent) || 0));
    if (purchaseBalance < voucher.costPurchasePoints) {
      fail(
        `「${voucher.itemName}（${effectiveDiscount}円引き）」の交換には購入ポイント ${voucher.costPurchasePoints}P が必要です（現在の購入ポイント：${purchaseBalance}P）。※ゲームポイントは割引券交換に使用できません。`,
        400,
        "insufficient_purchase_points"
      );
    }

    g.purchasePointsSpent += voucher.costPurchasePoints;
    rec.voucherExchangeCount = (Number(rec.voucherExchangeCount) || 0) + 1;
    const claimCode = `VCH-${createHash("sha256")
      .update(`${uid}:${voucher.id}:${now}:${randomUUID()}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase()}`;
    issued = {
      id: randomUUID(),
      voucherId: voucher.id,
      storeId: voucher.storeId,
      storeName: voucher.storeName,
      itemName: voucher.itemName,
      regularPrice: voucher.regularPrice,
      discountAmount: effectiveDiscount,
      costPurchasePoints: voucher.costPurchasePoints,
      expiresAt: voucher.expiresAt,
      conditions: voucher.conditions,
      claimCode,
      status: "unused", // unused | used
      createdAt: now,
      usedAt: null,
    };
    g.vouchersHistory = [issued, ...(g.vouchersHistory || [])].slice(0, 50);
    appendLedger(g, {
      bucket: "purchase",
      kind: "spend",
      points: voucher.costPurchasePoints,
      reason: `商品指定割引券交換（${voucher.storeName}：${voucher.itemName} ${effectiveDiscount}円引き）`,
      refId: issued.id,
      now,
    });
    return state;
  });

  return {
    voucher: issued,
    game: publicGameState(updated, now),
  };
}

/**
 * 交換済み商品指定割引券の利用済み処理（店頭スタッフ確認用・二重利用防止）
 */
export async function redeemVoucher(repo, uid, input = {}, now = Date.now()) {
  const issuedId = typeof input.issuedId === "string" ? input.issuedId.trim() : "";
  if (!issuedId) fail("割引券IDを指定してください。", 400);

  let redeemed = null;
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const target = (g.vouchersHistory || []).find((v) => v.id === issuedId);
    if (!target) fail("対象の割引券が見つかりません。", 404);
    if (target.status === "used") fail("この割引券はすでに利用済みです。", 409, "voucher_already_used");
    target.status = "used";
    target.usedAt = now;
    redeemed = target;
    return state;
  });

  return {
    voucher: redeemed,
    game: publicGameState(updated, now),
  };
}

function drawGachaEntry(rollFn = (max) => randomInt(0, max)) {
  const totalWeight = GACHA_TABLE.reduce((acc, item) => acc + item.weight, 0);
  let r = rollFn(totalWeight);
  for (const item of GACHA_TABLE) {
    if (r < item.weight) return item;
    r -= item.weight;
  }
  return GACHA_TABLE[GACHA_TABLE.length - 1];
}

/**
 * ゲームポイント専用：協賛品ガチャ（購入ポイントは使用不可・全会員種別で同一確率）
 * - ENABLE_PRIZE_MASTER=false（初期値）：現行 GACHA_TABLE で従来通り動作（既存履歴・台帳・確率無変更）
 * - ENABLE_PRIZE_MASTER=true：新景品マスター（S4%/A12%/B28%/C56%・C賞50P還元なし・在庫切れ時自動振替なし）を使用
 */
export async function spinGacha(
  repo,
  uid,
  now = Date.now(),
  { externalGamePoints = 0, rollFn, env = {}, requestId = "" } = {}
) {
  const season = getCurrentSeason(now, "nasu");
  const cleanReqId = typeof requestId === "string" && requestId.trim() ? requestId.trim().slice(0, 80) : "";

  // 冪等チェック（同一 requestId の再送時は二重消費・二重抽選を行わず初回結果を返却）
  if (cleanReqId) {
    const curState = await repo.get(userKey(uid));
    const cachedHit = (curState?.game?.processedGachaRequests || []).find((r) => r.requestId === cleanReqId);
    if (cachedHit) {
      return {
        result: cachedHit.result,
        ticket: cachedHit.ticket || null,
        idempotentReplay: true,
        game: publicGameState(curState, now),
      };
    }
  }

  // 新景品マスターモード（機能フラグ ENABLE_PRIZE_MASTER=true のときのみ有効）
  if (String(env?.ENABLE_PRIZE_MASTER || "").trim().toLowerCase() === "true") {
    const { drawNewPrizeRank, reservePrizeForRank, releaseReservedPrize, issuePrizeTicket } = await import("./prizes.mjs");

    // 事前残高チェック（残高不足時は在庫に触れない）
    const preState = (await repo.get(userKey(uid))) || {};
    const preGame = preState.game || {};
    const preBalance =
      Math.max(0, Number(externalGamePoints) || 0) +
      (Number(preGame.gamePointsEarned) || 0) -
      (Number(preGame.gamePointsSpent) || 0);
    if (preBalance < GACHA_COST_GAME_POINTS) {
      fail(
        `ガチャにはゲームポイント ${GACHA_COST_GAME_POINTS}P が必要です（現在のゲームポイント：${preBalance}P）。※購入ポイントはガチャに使用できません。`,
        400,
        "insufficient_game_points"
      );
    }

    // 1. 新景品区分（S4/A12/B28/C56・全会員プラン同一確率）でランク決定
    const rankObj = drawNewPrizeRank(rollFn);
    // 2. サーバー側で原子的在庫確保（在庫切れ時は自動振替せず 409 prize_out_of_stock・ポイント未消費）
    const reservedPrize = await reservePrizeForRank(repo, rankObj.rank, { now });

    let result = null;
    let ticket = null;
    let updated = null;
    const claimCode = `GCH-${createHash("sha256")
      .update(`${uid}:${now}:${randomUUID()}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase()}`;

    try {
      // 3. 当選チケット発行
      ticket = await issuePrizeTicket(repo, {
        uid,
        memberId: preState.memberId || "",
        prize: reservedPrize,
        claimCode,
        now,
      });

      // 4. 会員ドキュメントへ原子的記録（200ゲームP消費・C賞50P還元なし・旧履歴は書き換えない）
      updated = await repo.atomic(userKey(uid), (state) => {
        const g = ensureGame(state);
        const rec = ensureSeasonRecord(g, season.seasonId);
        if (!Array.isArray(g.processedGachaRequests)) g.processedGachaRequests = [];
        if (cleanReqId) {
          const dup = g.processedGachaRequests.find((r) => r.requestId === cleanReqId);
          if (dup) {
            result = dup.result;
            ticket = dup.ticket || ticket;
            return state;
          }
        }
        const gameBalance =
          Math.max(0, Number(externalGamePoints) || 0) +
          (Number(g.gamePointsEarned) || 0) -
          (Number(g.gamePointsSpent) || 0);
        if (gameBalance < GACHA_COST_GAME_POINTS) {
          fail(
            `ガチャにはゲームポイント ${GACHA_COST_GAME_POINTS}P が必要です（現在のゲームポイント：${gameBalance}P）。`,
            400,
            "insufficient_game_points"
          );
        }

        g.gamePointsSpent += GACHA_COST_GAME_POINTS;
        rec.gachaCount = (Number(rec.gachaCount) || 0) + 1;
        result = {
          id: randomUUID(),
          type: "gacha_v2",
          seasonId: season.seasonId,
          tier: reservedPrize.rankLabel,
          rank: reservedPrize.rank,
          prizeId: reservedPrize.prizeId,
          ticketId: ticket.ticketId,
          prizeType: reservedPrize.prizeType,
          sponsorName: reservedPrize.provider.storeName,
          label: reservedPrize.prizeName,
          costGamePoints: GACHA_COST_GAME_POINTS,
          refundGamePoints: 0, // C賞50ゲームP還元は実装しない
          claimCode,
          createdAt: now,
        };
        g.gachaHistory = [result, ...(g.gachaHistory || [])].slice(0, 50);
        if (!Array.isArray(g.prizeTicketIds)) g.prizeTicketIds = [];
        g.prizeTicketIds = [ticket.ticketId, ...g.prizeTicketIds].slice(0, 100);
        if (cleanReqId) {
          g.processedGachaRequests = [{ requestId: cleanReqId, result, ticket, at: now }, ...g.processedGachaRequests].slice(0, 30);
        }
        appendLedger(g, {
          bucket: "game",
          kind: "spend",
          points: GACHA_COST_GAME_POINTS,
          reason: `ガチャ参加（結果：${reservedPrize.rankLabel} ${reservedPrize.prizeName}）`,
          refId: result.id,
          now,
        });
        return state;
      });
    } catch (err) {
      // 補償ロールバック：会員ポイント消費失敗時は確保済み在庫を戻す
      await releaseReservedPrize(repo, reservedPrize.prizeId, { now }).catch(() => {});
      throw err;
    }

    return {
      result,
      ticket,
      game: publicGameState(updated, now),
    };
  }

  let result = null;
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    if (!Array.isArray(g.processedGachaRequests)) g.processedGachaRequests = [];
    if (cleanReqId) {
      const dup = g.processedGachaRequests.find((r) => r.requestId === cleanReqId);
      if (dup) {
        result = dup.result;
        return state;
      }
    }
    const gameBalance =
      Math.max(0, Number(externalGamePoints) || 0) + (Number(g.gamePointsEarned) || 0) - (Number(g.gamePointsSpent) || 0);
    if (gameBalance < GACHA_COST_GAME_POINTS) {
      fail(
        `協賛品ガチャにはゲームポイント ${GACHA_COST_GAME_POINTS}P が必要です（現在のゲームポイント：${gameBalance}P）。※購入ポイントはガチャに使用できません。`,
        400,
        "insufficient_game_points"
      );
    }

    g.gamePointsSpent += GACHA_COST_GAME_POINTS;
    const hit = drawGachaEntry(rollFn);
    if (hit.refundGamePoints > 0) {
      g.gamePointsEarned += hit.refundGamePoints;
    }
    rec.gachaCount = (Number(rec.gachaCount) || 0) + 1;
    const claimCode = `GCH-${createHash("sha256")
      .update(`${uid}:${now}:${randomUUID()}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase()}`;
    result = {
      id: randomUUID(),
      type: "gacha",
      seasonId: season.seasonId,
      tier: hit.tier,
      sponsorName: hit.sponsorName,
      label: hit.label,
      costGamePoints: GACHA_COST_GAME_POINTS,
      refundGamePoints: hit.refundGamePoints,
      claimCode,
      createdAt: now,
    };
    g.gachaHistory = [result, ...(g.gachaHistory || [])].slice(0, 50);
    if (cleanReqId) {
      g.processedGachaRequests = [{ requestId: cleanReqId, result, at: now }, ...g.processedGachaRequests].slice(0, 30);
    }
    appendLedger(g, {
      bucket: "game",
      kind: "spend",
      points: GACHA_COST_GAME_POINTS,
      reason: `協賛品ガチャ参加（結果：${hit.tier} ${hit.label}）`,
      refId: result.id,
      now,
    });
    if (hit.refundGamePoints > 0) {
      appendLedger(g, {
        bucket: "game",
        kind: "earn",
        points: hit.refundGamePoints,
        reason: `協賛品ガチャ還元（${hit.tier}）`,
        refId: result.id,
        now,
      });
    }
    return state;
  });

  return {
    result,
    game: publicGameState(updated, now),
  };
}

/**
 * ポイント付与・消費の取消処理（返品・不正・誤付与対応）
 */
export async function voidLedgerEntry(repo, uid, ledgerId, now = Date.now()) {
  if (!ledgerId) fail("取消対象の履歴IDを指定してください。", 400);
  let targetEntry = null;
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const entry = (g.pointLedger || []).find((e) => e.id === ledgerId);
    if (!entry) fail("対象の履歴が見つかりません。", 404);
    if (entry.voided) fail("この履歴はすでに取消済みです。", 409, "already_voided");
    entry.voided = true;
    entry.voidedAt = now;
    if (entry.bucket === "purchase") {
      if (entry.kind === "earn") g.purchasePointsEarned = Math.max(0, g.purchasePointsEarned - entry.points);
      if (entry.kind === "spend") g.purchasePointsSpent = Math.max(0, g.purchasePointsSpent - entry.points);
    } else {
      if (entry.kind === "earn") g.gamePointsEarned = Math.max(0, g.gamePointsEarned - entry.points);
      if (entry.kind === "spend") g.gamePointsSpent = Math.max(0, g.gamePointsSpent - entry.points);
    }
    targetEntry = entry;
    return state;
  });
  return {
    voided: targetEntry,
    game: publicGameState(updated, now),
  };
}

/**
 * 段階的ストーリー＆謎解きミッション回答（実店舗訪問必須・二重報酬防止）
 */
export async function solveMysteryChapter(repo, uid, input = {}, now = Date.now()) {
  const chapterId = typeof input.chapterId === "string" ? input.chapterId.trim() : "";
  const rawAnswer = typeof input.answer === "string" ? input.answer.trim() : "";
  const chapter = STORY_CHAPTERS.find((c) => c.id === chapterId);
  if (!chapter) fail("対象のストーリー章が見つかりません。", 404);
  if (!rawAnswer) fail("謎の答えを入力してください。", 400);

  const normalized = rawAnswer.replace(/[\s　]/g, "").toLowerCase();
  const season = getCurrentSeason(now, "nasu");

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    ensureSeasonRecord(g, season.seasonId);
    const solvedSet = new Set(g.solvedChapters || []);
    if (solvedSet.has(chapter.id)) {
      fail(`${chapter.chapterLabel}の謎はすでにクリア済みです。`, 409, "already_solved");
    }
    if (chapter.requiredPrevChapter && !solvedSet.has(chapter.requiredPrevChapter)) {
      fail("まずは前の章の謎をクリアしてから挑戦してください。", 400, "prev_chapter_required");
    }
    const panelCount = (g.collectedCharacters || []).length;
    const referralCount = mergeReferralVisits(g).length;
    const totalCount = panelCount + referralCount;
    const reqPanel = Number(chapter.requiredPanelVisits) || 0;
    const reqRef = Number(chapter.requiredReferralVisits) || 0;
    if (totalCount < chapter.requiredVisits || panelCount < reqPanel || referralCount < reqRef) {
      const detailMsg =
        reqPanel > 0 && reqRef > 0
          ? `${chapter.chapterLabel}の謎に挑戦するには、設置店${reqPanel}店舗以上（現在${panelCount}店舗）と紹介店${reqRef}店舗以上（現在${referralCount}店舗）の両方を訪問する必要があります。`
          : `${chapter.chapterLabel}の謎に挑戦するには、那須エリアの設置店・紹介店を実際に${chapter.requiredVisits}店舗以上訪問する必要があります（現在 ${totalCount}店舗）。`;
      fail(detailMsg, 400, "visit_required");
    }

    const ok = chapter.acceptedAnswers.some(
      (ans) => ans.replace(/[\s　]/g, "").toLowerCase() === normalized
    );
    if (!ok) {
      fail(`答えが違うようです…！ヒント：${chapter.hint}`, 400, "wrong_answer");
    }

    g.solvedChapters = [...solvedSet, chapter.id];
    g.gamePointsEarned += chapter.rewardGamePoints;
    appendLedger(g, {
      bucket: "game",
      kind: "earn",
      points: chapter.rewardGamePoints,
      reason: `謎解きクリア（${chapter.chapterLabel}：${chapter.title}）`,
      refId: chapter.id,
      now,
    });
    return state;
  });

  const extras = await recordGlobalProgress(repo, uid, updated, 2, { isVisit: false });
  return {
    solved: {
      id: chapter.id,
      chapterNo: chapter.chapterNo,
      chapterLabel: chapter.chapterLabel,
      title: chapter.title,
      rewardGamePoints: chapter.rewardGamePoints,
      rewardBadge: chapter.rewardBadge,
    },
    pointType: "game",
    awardedPoints: chapter.rewardGamePoints,
    game: publicGameState(updated, now, extras),
  };
}

/**
 * 地元参加者向け「那須の冒険サポーター」：おすすめルート・店舗紹介投稿
 * ※投稿だけで店舗訪問報酬やポイントは付与しない（地域貢献・全国協力スコアのみ反映）
 */
export async function postSupporterTip(repo, uid, input = {}, now = Date.now()) {
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 40) : "";
  const routeNote = typeof input.routeNote === "string" ? input.routeNote.trim().slice(0, 220) : "";
  const storeId = typeof input.storeId === "string" ? input.storeId.trim().slice(0, 20) : "";
  if (!title || !routeNote) {
    fail("おすすめルートのタイトルと紹介メッセージを入力してください。", 400);
  }

  const today = jstDay(now);
  let authorName = "那須の冒険サポーター";
  let tipEntry = null;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const hasLocalRegion = Object.values(g.regionSettings || {}).some((r) => r.mode === "local");
    if ((g.mode || "local") !== "local" && !hasLocalRegion) {
      fail("おすすめルートの投稿は「地元モード（那須の冒険サポーター）」の参加者が利用できます。", 403, "local_mode_required");
    }
    if (g.supporterDaily?.date !== today) {
      g.supporterDaily = { date: today, count: 0 };
    }
    if (g.supporterDaily.count >= 3) {
      fail("サポーター投稿は1日3件までです。明日また那須の魅力を教えてください！", 429, "supporter_daily_limit");
    }
    g.supporterDaily.count += 1;
    g.supporterTipsCount = (Number(g.supporterTipsCount) || 0) + 1;
    if (state.profile?.nickname) authorName = state.profile.nickname;
    return state;
  });

  const storeMeta = REGISTERED_PANEL_STORES.find((s) => s.storeId === storeId);
  tipEntry = {
    id: randomUUID(),
    uid,
    author: authorName,
    title,
    routeNote,
    storeId: storeMeta?.storeId || "",
    storeName: storeMeta?.storeName || "那須エリア全域",
    createdAt: now,
  };

  await repo.atomic("game/supporter_tips/nasu", (s) => {
    s.tips = [tipEntry, ...(Array.isArray(s.tips) ? s.tips : [])].slice(0, 50);
    return s;
  });

  const extras = await recordGlobalProgress(repo, uid, updated, 1, { isSupporterTip: true });
  return {
    tip: tipEntry,
    game: publicGameState(updated, now, extras),
  };
}

/**
 * チーム参加・友人紹介コード設定（SNS拡散・チーム参加用。これ単体で訪問報酬は付与しない）
 */
export async function updateTeamAndReferral(repo, uid, input = {}, now = Date.now()) {
  const teamName = typeof input.teamName === "string" ? input.teamName.trim().slice(0, 20) : "";
  const invitedByCode = typeof input.invitedByCode === "string" ? input.invitedByCode.trim().toUpperCase().slice(0, 20) : "";
  const myCode = formatInviteCode(uid);
  if (invitedByCode && invitedByCode === myCode) {
    fail("ご自身の紹介コードは入力できません。", 400);
  }

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    if (teamName) g.teamName = teamName;
    if (invitedByCode && !g.invitedByCode) g.invitedByCode = invitedByCode;
    return state;
  });

  const extras = await recordGlobalProgress(repo, uid, updated, 0);
  return {
    teamName: updated.game?.teamName || "",
    invitedByCode: updated.game?.invitedByCode || "",
    inviteCode: myCode,
    game: publicGameState(updated, now, extras),
  };
}

/**
 * シーズン番外編の謎解き回答（本編最終章クリア済みの地元会員限定・開催シーズン一致・二重報酬防止）
 */
export async function solveSeasonalExtraMystery(repo, uid, input = {}, now = Date.now()) {
  const extraId = typeof input.extraId === "string" ? input.extraId.trim() : "";
  const rawAnswer = typeof input.answer === "string" ? input.answer.trim() : "";
  const extra = Object.values(SEASONAL_EXTRA_MYSTERIES).find((e) => e.id === extraId);
  if (!extra) fail("対象のシーズン番外編が見つかりません。", 404);
  if (!rawAnswer) fail("謎の答えを入力してください。", 400);

  const season = getCurrentSeason(now, "nasu");
  if (extra.seasonKey !== season.key) {
    fail(`「${extra.seasonLabel}」は現在の開催シーズンではありません。`, 400, "season_not_active");
  }

  const normalized = rawAnswer.replace(/[\s　]/g, "").toLowerCase();

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    ensureSeasonRecord(g, season.seasonId);
    const hasLocalRegion = Object.values(g.regionSettings || {}).some((r) => r.mode === "local");
    if ((g.mode || "local") !== "local" && !hasLocalRegion) {
      fail("シーズン番外編の謎解きは、地元モードの会員限定ミッションです。", 403, "local_mode_required");
    }
    if (!(g.solvedChapters || []).includes("ch5_national_finale")) {
      fail("シーズン番外編は、本編（最終章）をクリアしたあとに挑戦できます。", 400, "main_story_required");
    }
    const solvedExtra = new Set(g.solvedExtraMysteries || []);
    if (solvedExtra.has(extra.id)) {
      fail(`「${extra.seasonLabel}」はすでにクリア済みです。`, 409, "already_solved_extra");
    }
    const ok = extra.acceptedAnswers.some((ans) => ans.replace(/[\s　]/g, "").toLowerCase() === normalized);
    if (!ok) {
      fail(`答えが違うようです…！ヒント：${extra.hint}`, 400, "wrong_answer");
    }
    g.solvedExtraMysteries = [...solvedExtra, extra.id];
    g.gamePointsEarned += extra.rewardGamePoints;
    appendLedger(g, {
      bucket: "game",
      kind: "earn",
      points: extra.rewardGamePoints,
      reason: `シーズン番外編クリア（${extra.title}）`,
      refId: extra.id,
      now,
    });
    return state;
  });

  const extras = await recordGlobalProgress(repo, uid, updated, 2, { isVisit: false });
  return {
    solved: {
      id: extra.id,
      seasonLabel: extra.seasonLabel,
      title: extra.title,
      rewardGamePoints: extra.rewardGamePoints,
      rewardBadge: extra.rewardBadge,
    },
    pointType: "game",
    awardedPoints: extra.rewardGamePoints,
    game: publicGameState(updated, now, extras),
  };
}
