import { createHash, randomInt, randomUUID } from "node:crypto";
import { fail, jstDay } from "./domain.mjs";
import { userKey } from "./store.mjs";

export const AREAS = {
  nasu: {
    id: "nasu",
    name: "那須エリア編",
    subtitle: "那須町・那須塩原市・大田原市",
    municipalities: ["那須町", "那須塩原市", "大田原市"],
    characters: ["狩野みるく", "那須乃つつじ", "大俵ちか"],
    status: "active",
  },
};

export const SEASON_DEFS = {
  spring: {
    key: "spring",
    label: "春編",
    months: [3, 4, 5],
    periodText: "3月〜5月",
    theme: "春の専用衣装パネルに会いに行こう！桜と新緑の那須めぐり",
    badge: "🌸",
    accent: "#ec4899",
    leadCharacter: "那須乃つつじ",
    episodeTitle: "つつじと巡る、春の店舗専用パネル大冒険！",
  },
  summer: {
    key: "summer",
    label: "夏編",
    months: [6, 7, 8],
    periodText: "6月〜8月",
    theme: "夏の高原パネルに会いに行こう！避暑と牧場の那須めぐり",
    badge: "🌻",
    accent: "#0284c7",
    leadCharacter: "狩野みるく",
    episodeTitle: "みるくと探す、那須高原の夏パネル！",
  },
  autumn: {
    key: "autumn",
    label: "秋編",
    months: [9, 10, 11],
    periodText: "9月〜11月",
    theme: "秋の味覚パネルに会いに行こう！紅葉と実りの那須めぐり",
    badge: "🍁",
    accent: "#d97706",
    leadCharacter: "大俵ちか",
    episodeTitle: "ちかと集める、黄金色の店舗専用衣装！",
  },
  winter: {
    key: "winter",
    label: "冬編",
    months: [12, 1, 2],
    periodText: "12月〜2月",
    theme: "冬の温泉・イルミパネルに会いに行こう！あったか那須めぐり",
    badge: "❄️",
    accent: "#4f46e5",
    leadCharacter: "狩野みるく",
    episodeTitle: "雪の那須で会える、冬の専用キャラパネル！",
  },
};

export const EXPLORER_RANKS = [
  { level: 1, minXp: 0, title: "パネル探検ビギナー", badge: "🌱" },
  { level: 2, minXp: 150, title: "那須のキャラ発見人", badge: "🧭" },
  { level: 3, minXp: 450, title: "店舗専用衣装コレクター", badge: "🏅" },
  { level: 4, minXp: 1000, title: "那須のご縁マスター", badge: "👑" },
  { level: 5, minXp: 2000, title: "全国ご縁レジェンド", badge: "✨" },
];

// 既存ポイントルール（変更なし）
export const PANEL_FIRST_CHECKIN_POINTS = 300; // 設置店パネル初回（アカウント1回）
export const PANEL_DAILY_CHECKIN_POINTS = 100; // 設置店パネル2回目以降（店舗別1日1回）
export const REFERRAL_FIRST_CHECKIN_POINTS = 50; // 紹介店QR初回

export const RECEIPT_POINT_RATE = 0.05; // お支払い金額の5%相当
export const RECEIPT_MIN_POINTS = 10;
export const RECEIPT_MAX_POINTS = 1000;
export const RECEIPT_DAILY_LIMIT = 5;
export const GACHA_COST_POINTS = 200;

/**
 * ゲームの主役：設置店の「店頭パネル × 店舗専用キャラクター」図鑑
 * ポケモンGOの「ポケモン」に相当。お店ごとに異なる専用衣装のご縁ガールパネルに会いに行く。
 */
export const PANEL_CHARACTER_ROSTER = [
  {
    id: "panel_c001_midcity",
    storeId: "C001",
    storeName: "那須ミッドシティホテル",
    municipality: "那須塩原市",
    category: "宿泊施設",
    characterName: "狩野みるく",
    costumeTitle: "ホテルコンシェルジュ専用衣装",
    panelType: "等身大パネル",
    panelLocation: "ロビー特設スペース",
    image: "../assets/karino-milk-midcity.png",
    goodsHint: "フロントにてホテル限定アクスタ・缶バッジ販売中",
    episode: "「ようこそ那須ミッドシティホテルへ！旅の拠点にぴったりの穴場スポット、みるくが案内するね♪」",
    storePageUrl: "/goen-map/store.html?id=C001",
    xp: 80,
  },
  {
    id: "panel_c007_nonnonya",
    storeId: "C007",
    storeName: "のんのん屋",
    municipality: "大田原市",
    category: "農産物直売・スイーツ",
    characterName: "大俵ちか",
    costumeTitle: "完熟フルーツ直売マルシェ衣装",
    panelType: "等身大パネル",
    panelLocation: "店頭ウェルカムコーナー",
    image: "../assets/otawara-chika.png",
    goodsHint: "店頭にて大俵ちか限定キーホルダー・ステッカー販売中",
    episode: "「朝採れ完熟いちごに蜜とろ焼き芋！大田原のおいしい旬をちかと一緒に見つけよう！」",
    storePageUrl: "/goen-map/store.html?id=C007",
    xp: 80,
  },
  {
    id: "panel_nasu_onsen_resort",
    storeId: "NASU_ONSEN_01",
    storeName: "那須高原 湯めぐり設置パートナー",
    municipality: "那須町",
    category: "温泉・観光施設",
    characterName: "那須乃つつじ",
    costumeTitle: "那須高原 湯上がり和モダン衣装",
    panelType: "等身大パネル",
    panelLocation: "館内ラウンジ",
    image: "../assets/nasuno-tsutsuji.png",
    goodsHint: "売店にて那須乃つつじ限定タオル・アクスタ展開",
    episode: "「那須の温泉と澄んだ空気で、心までぽかぽかですわ。ぜひ季節ごとの景色も楽しんでくださいね♪」",
    storePageUrl: "/goen-map/",
    xp: 80,
  },
  {
    id: "panel_nasu_dairy_cafe",
    storeId: "NASU_CAFE_02",
    storeName: "那須高原 牧場スイーツ＆カフェ設置店",
    municipality: "那須町",
    category: "カフェ・グルメ",
    characterName: "狩野みるく",
    costumeTitle: "牧場パティシエ専用エプロン衣装",
    panelType: "SDパネル（50cm）",
    panelLocation: "カフェカウンター横",
    image: "../assets/karino-milk.png",
    goodsHint: "限定コースター＆アクリルスタンド展開",
    episode: "「焼きたてスイーツと絞りたてミルク、最高だよ！パネルと一緒にぜひ写真も撮ってね！」",
    storePageUrl: "/goen-map/",
    xp: 70,
  },
  {
    id: "panel_nasushiobara_station_shop",
    storeId: "NSB_SHOP_03",
    storeName: "那須塩原 ご当地お土産・物産設置店",
    municipality: "那須塩原市",
    category: "物産・お土産",
    characterName: "那須乃つつじ",
    costumeTitle: "那須塩原セレクトショップ専用衣装",
    panelType: "SDパネル（50cm）",
    panelLocation: "お土産コーナー中央",
    image: "../assets/nasuno-tsutsuji-hd.png",
    goodsHint: "地域限定ご縁グッズ＆お土産セット販売",
    episode: "「大切な人へのお土産選びもお任せください！ここでしか会えない私に会いに来てくれて嬉しいですわ♪」",
    storePageUrl: "/goen-map/",
    xp: 70,
  },
  {
    id: "panel_otawara_dining",
    storeId: "OTW_DINE_04",
    storeName: "大田原 地元グルメ設置パートナー",
    municipality: "大田原市",
    category: "飲食店",
    characterName: "大俵ちか",
    costumeTitle: "大田原ご当地ダイニング専用衣装",
    panelType: "等身大パネル",
    panelLocation: "エントランス",
    image: "../assets/otawara-chika.png",
    goodsHint: "店頭にて大田原グルメ限定グッズ展開",
    episode: "「お腹いっぱい食べて元気に周遊しよう！大田原の隠れた名店、まだまだ案内するよ！」",
    storePageUrl: "/goen-map/",
    xp: 70,
  },
];

export const SPONSOR_ADS = [
  {
    id: "ad_nasu_midcity",
    storeId: "C001",
    storeName: "那須ミッドシティホテル",
    area: "那須塩原市",
    category: "宿泊施設（パネル設置店）",
    sponsorItem: "ペア朝食付き宿泊優待券",
    headline: "狩野みるくホテル専用パネル設置中！那須エリア周遊の拠点に最適な快適ホテル",
    ctaLabel: "店舗・パネルを見る",
    linkUrl: "/goen-map/",
    badge: "協賛スポンサー",
  },
  {
    id: "ad_nonnonya",
    storeId: "C007",
    storeName: "のんのん屋",
    area: "大田原市",
    category: "農産物直売・スイーツ（パネル設置店）",
    sponsorItem: "季節の完熟フルーツ＆焼き芋ギフト",
    headline: "大俵ちか直売所パネルに会える！朝採れ完熟いちご・蜜とろ焼き芋など旬が勢ぞろい",
    ctaLabel: "店舗・パネルを見る",
    linkUrl: "/goen-map/",
    badge: "協賛スポンサー",
  },
  {
    id: "ad_nasu_onsen",
    storeId: "NASU_ONSEN_01",
    storeName: "那須高原 協賛温泉・観光パートナー",
    area: "那須町",
    category: "温泉・観光（パネル設置店）",
    sponsorItem: "日帰り温泉入浴ペアチケット＆特産品セット",
    headline: "那須乃つつじ専用衣装パネルにチェックイン＆お買い物レシートで協賛品が当たる！",
    ctaLabel: "マップで探す",
    linkUrl: "/goen-map/",
    badge: "協賛スポンサー",
  },
];

export const SPONSOR_PRIZES = [
  {
    id: "prize_nasu_sweets",
    name: "那須エリア協賛・季節の特産スイーツセット",
    sponsorName: "のんのん屋 ほか協賛店舗",
    area: "那須エリア",
    exchangeCost: 1200,
    stock: 20,
    rarity: "S賞",
    description: "地元協賛店から集めた季節の焼き菓子・フルーツ加工品の詰め合わせ。",
  },
  {
    id: "prize_onsen_pair",
    name: "那須エリア日帰り温泉ペア招待券",
    sponsorName: "那須高原 協賛温泉パートナー",
    area: "那須町",
    exchangeCost: 1500,
    stock: 15,
    rarity: "S賞",
    description: "那須の湯めぐりを楽しめる協賛温泉のペア入浴券。",
  },
  {
    id: "prize_hotel_voucher",
    name: "提携宿泊施設 3,000円宿泊補助券",
    sponsorName: "那須ミッドシティホテル",
    area: "那須塩原市",
    exchangeCost: 2500,
    stock: 10,
    rarity: "特賞",
    description: "次回の那須エリア周遊・宿泊に使える協賛宿泊補助券。",
  },
  {
    id: "prize_local_drink",
    name: "那須ご当地ドリンク＆限定ステッカー引換券",
    sponsorName: "那須エリア協賛店舗",
    area: "那須エリア",
    exchangeCost: 400,
    stock: 100,
    rarity: "A賞",
    description: "設置店・協賛店で引き換えできるご当地ドリンクと季節ステッカー。",
  },
];

const GACHA_TABLE = [
  { tier: "特賞", weight: 4, prizeId: "prize_hotel_voucher", label: "提携宿泊施設 3,000円宿泊補助券", bonusPoints: 0 },
  { tier: "S賞", weight: 12, prizeId: "prize_nasu_sweets", label: "那須エリア協賛・季節の特産スイーツセット", bonusPoints: 0 },
  { tier: "A賞", weight: 28, prizeId: "prize_local_drink", label: "那須ご当地ドリンク＆限定ステッカー引換券", bonusPoints: 0 },
  { tier: "B賞", weight: 56, prizeId: null, label: "季節限定デジタルカード＋次回ガチャ補助 50P還元", bonusPoints: 50 },
];

export const RAID_MILESTONES = [
  { id: "raid_100", target: 100, rewardPoints: 50, title: "第1目標：みんなで店頭パネルに累計100回出会おう！" },
  { id: "raid_500", target: 500, rewardPoints: 100, title: "第2目標：みんなで店頭パネルに累計500回出会おう！" },
  { id: "raid_1000", target: 1000, rewardPoints: 200, title: "最終目標：みんなで店頭パネルに累計1,000回出会おう！" },
];

export function getJstParts(now = Date.now()) {
  const d = new Date(now + 9 * 3600000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const dayOfWeek = d.getUTCDay();
  return {
    year,
    month,
    day,
    dayOfWeek,
    isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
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
    isWeekendBonus: jst.isWeekend,
    today: jst.dateStr,
  };
}

export function computeRank(xp = 0) {
  let current = EXPLORER_RANKS[0];
  let next = EXPLORER_RANKS[1] || null;
  for (let i = 0; i < EXPLORER_RANKS.length; i++) {
    if (xp >= EXPLORER_RANKS[i].minXp) {
      current = EXPLORER_RANKS[i];
      next = EXPLORER_RANKS[i + 1] || null;
    }
  }
  return {
    ...current,
    xp,
    nextLevelXp: next ? next.minXp : null,
    remainingXp: next ? Math.max(0, next.minXp - xp) : 0,
  };
}

export function isTravelPassActive(travelPass, now = Date.now()) {
  if (!travelPass || !travelPass.startDate || !travelPass.endDate) return false;
  const today = jstDay(now);
  return today >= travelPass.startDate && today <= travelPass.endDate;
}

export function addDaysYmd(ymd, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ""));
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function buildMissions(season, gameState, seasonRecord) {
  const collected = gameState.collectedCharacters || [];
  const collectedMunicipalities = new Set(collected.map((c) => c.municipality).filter(Boolean));
  const seasonPanelsCount = (seasonRecord.panelCheckins || []).length;
  const receiptCount = (seasonRecord.receipts || []).length;
  const mode = gameState.mode || "local";

  const list = [
    {
      id: `${season.seasonId}_m_panel1`,
      scope: "both",
      title: `${season.label}の店舗専用パネルに1回チェックインしよう`,
      description: "設置店の店頭パネルに会いに行って、店舗専用キャラクターを図鑑に登録しよう！",
      target: 1,
      progress: Math.min(1, seasonPanelsCount),
      rewardPoints: 50,
      rewardXp: 80,
    },
    {
      id: `${season.seasonId}_m_3areas`,
      scope: "both",
      title: "那須3エリア（那須・那須塩原・大田原）の専用衣装キャラを集めよう",
      description: "3つの市町それぞれの設置店パネルに会いに行ってご当地専用衣装をコンプリート！",
      target: 3,
      progress: Math.min(3, collectedMunicipalities.size),
      rewardPoints: 150,
      rewardXp: 200,
    },
    {
      id: `${season.seasonId}_m_receipt1`,
      scope: "both",
      title: "パネル設置店・参加店でお買い物レシートを登録しよう",
      description: "お店でグッズ購入やお食事をしたレシートを撮影して金額ポイントを獲得！",
      target: 1,
      progress: Math.min(1, receiptCount),
      rewardPoints: 80,
      rewardXp: 80,
    },
    mode === "travel"
      ? {
          id: `${season.seasonId}_m_travel_2days`,
          scope: "travel",
          title: "【旅行モード限定】宿泊2日間で2店舗の専用キャラパネルに会おう",
          description: "宿泊前後2日間のトラベルパス期間中に2つの店舗専用衣装パネルを巡ろう！",
          target: 2,
          progress: Math.min(2, seasonPanelsCount),
          rewardPoints: 120,
          rewardXp: 150,
        }
      : {
          id: `${season.seasonId}_m_local_3panels`,
          scope: "local",
          title: "【地元モード限定】今シーズン3店舗の専用衣装キャラを図鑑に登録しよう",
          description: "地元の設置店パネルを巡ってコレクションを充実させよう！",
          target: 3,
          progress: Math.min(3, collected.length),
          rewardPoints: 150,
          rewardXp: 180,
        },
  ];

  const claimed = new Set(seasonRecord.claimedMissions || []);
  return list.map((m) => ({
    ...m,
    completed: m.progress >= m.target,
    claimed: claimed.has(m.id),
  }));
}

function ensureGame(state) {
  if (!state.game || typeof state.game !== "object") {
    state.game = {
      areaId: "nasu",
      mode: "local",
      travelPass: null,
      totalXp: 0,
      bonusPoints: 0,
      spentPoints: 0,
      hasFirstPanelCheckin: false,
      collectedCharacters: [], // [{ panelId, storeId, storeName, characterName, costumeTitle, municipality, firstMetAt, metCount, lastMetDay }]
      receiptHashes: [],
      seasons: {},
      rewardsHistory: [],
      seasonsParticipated: [],
    };
  }
  if (!Array.isArray(state.game.collectedCharacters)) {
    state.game.collectedCharacters = [];
  }
  return state.game;
}

function ensureSeasonRecord(game, seasonId) {
  if (!game.seasons) game.seasons = {};
  if (!game.seasons[seasonId]) {
    game.seasons[seasonId] = {
      seasonPoints: 0,
      panelCheckins: [], // [{ panelId, day, points, at }]
      receipts: [],
      claimedMissions: [],
      claimedRaids: [],
      gachaCount: 0,
      exchangeCount: 0,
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

export function publicGameState(state = {}, raidState = {}, now = Date.now()) {
  const season = getCurrentSeason(now, "nasu");
  const g = state.game || {};
  const seasonRec = (g.seasons && g.seasons[season.seasonId]) || {
    seasonPoints: 0,
    panelCheckins: [],
    receipts: [],
    claimedMissions: [],
    claimedRaids: [],
    gachaCount: 0,
    exchangeCount: 0,
  };
  const travelActive = isTravelPassActive(g.travelPass, now);
  const missions = buildMissions(season, g, seasonRec);
  const raidTotal = Number(raidState?.totalActions) || 0;
  const claimedRaids = new Set(seasonRec.claimedRaids || []);
  const raidMilestones = RAID_MILESTONES.map((m) => ({
    ...m,
    reached: raidTotal >= m.target,
    claimed: claimedRaids.has(m.id),
  }));

  const bonusPoints = Number(g.bonusPoints) || 0;
  const spentPoints = Number(g.spentPoints) || 0;
  const netGamePoints = bonusPoints - spentPoints;
  const today = jstDay(now);
  const collectedMap = new Map((g.collectedCharacters || []).map((c) => [c.panelId, c]));

  const characterDex = PANEL_CHARACTER_ROSTER.map((entry) => {
    const met = collectedMap.get(entry.id);
    return {
      ...entry,
      unlocked: Boolean(met),
      metCount: met ? met.metCount : 0,
      checkedInToday: met ? met.lastMetDay === today : false,
      firstMetAt: met ? met.firstMetAt : null,
      episode: met ? entry.episode : "お店に行って店頭パネルにチェックインすると、この店舗専用キャラの限定エピソードが解放されます！",
    };
  });

  return {
    area: AREAS.nasu,
    season,
    mode: g.mode || "local",
    travelPass: g.travelPass ? { ...g.travelPass, active: travelActive } : null,
    rank: computeRank(Number(g.totalXp) || 0),
    pointRules: {
      panelFirst: PANEL_FIRST_CHECKIN_POINTS,
      panelDaily: PANEL_DAILY_CHECKIN_POINTS,
      referralFirst: REFERRAL_FIRST_CHECKIN_POINTS,
      receiptRatePercent: Math.round(RECEIPT_POINT_RATE * 100),
    },
    points: {
      earnedInGame: bonusPoints,
      spentInGame: spentPoints,
      netGamePoints,
      seasonPoints: Number(seasonRec.seasonPoints) || 0,
    },
    characterDex,
    collectedCount: collectedMap.size,
    totalCharacters: PANEL_CHARACTER_ROSTER.length,
    missions,
    receipts: (seasonRec.receipts || []).slice(0, 20),
    raid: {
      seasonId: season.seasonId,
      totalActions: raidTotal,
      milestones: raidMilestones,
    },
    sponsorAds: SPONSOR_ADS,
    sponsorPrizes: SPONSOR_PRIZES,
    gachaCost: GACHA_COST_POINTS,
    rewardsHistory: (g.rewardsHistory || []).slice(0, 30),
    seasonsParticipated: g.seasonsParticipated || [],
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

async function incrementRaid(repo, seasonId, delta = 1) {
  return repo.atomic(`game/raid/${seasonId}`, (s) => {
    s.totalActions = (Number(s.totalActions) || 0) + delta;
    return s;
  });
}

export async function getGameStatus(repo, uid, now = Date.now()) {
  const season = getCurrentSeason(now, "nasu");
  const [userState, raidState] = await Promise.all([
    repo.get(userKey(uid)),
    repo.get(`game/raid/${season.seasonId}`),
  ]);
  return publicGameState(userState || {}, raidState || {}, now);
}

export async function setGameMode(repo, uid, input = {}, now = Date.now()) {
  const mode = input.mode === "travel" ? "travel" : input.mode === "local" ? "local" : null;
  if (!mode) fail("参加モードは「local（地元）」または「travel（旅行）」を選択してください。");

  let travelPass = null;
  if (mode === "travel") {
    const stayDate =
      typeof input.stayDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.stayDate)
        ? input.stayDate
        : jstDay(now);
    const hotelName = typeof input.hotelName === "string" ? input.hotelName.trim().slice(0, 60) : "";
    const endDate = addDaysYmd(stayDate, 1);
    if (!endDate) fail("宿泊日が不正です。");
    travelPass = {
      stayDate,
      startDate: stayDate,
      endDate,
      hotelName: hotelName || "那須エリア宿泊施設",
      activatedAt: now,
    };
  }

  const season = getCurrentSeason(now, "nasu");
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    ensureSeasonRecord(g, season.seasonId);
    g.mode = mode;
    if (mode === "travel") {
      g.travelPass = travelPass;
    }
    return state;
  });
  const raidState = (await repo.get(`game/raid/${season.seasonId}`)) || {};
  return publicGameState(updated, raidState, now);
}

/**
 * 設置店の店頭パネルチェックイン ＆ 店舗専用キャラクター図鑑登録
 * - 初回（アカウント初）：300P
 * - 2回目以降（店舗別1日1回）：100P
 */
export async function recordPanelEncounter(repo, uid, input = {}, now = Date.now()) {
  const panelId = typeof input.panelId === "string" ? input.panelId.trim() : typeof input.spotId === "string" ? input.spotId.trim() : "";
  const entry = PANEL_CHARACTER_ROSTER.find((p) => p.id === panelId || p.storeId === panelId);
  if (!entry) fail("対象の設置店パネルが見つかりません。", 404);

  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  let awardedPoints = 0;
  let awardedXp = 0;
  let isFirstEverPanel = false;
  let isNewDexEntry = false;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    if (g.mode === "travel" && !isTravelPassActive(g.travelPass, now)) {
      fail(
        "旅行モードのポイント付与は宿泊前後2日間（トラベルパス有効期間内）のみ対象です。宿泊日を設定するか地元モードへ切り替えてください。",
        400,
        "travel_pass_inactive"
      );
    }

    const existing = g.collectedCharacters.find((c) => c.panelId === entry.id);
    if (existing && existing.lastMetDay === today) {
      fail("この店舗のパネルは本日すでにチェックイン済みです（1日1回まで）。また明日会いに来てね！", 409, "already_checked_in_today");
    }

    isFirstEverPanel = !g.hasFirstPanelCheckin;
    awardedPoints = isFirstEverPanel ? PANEL_FIRST_CHECKIN_POINTS : PANEL_DAILY_CHECKIN_POINTS;
    const mult = season.isWeekendBonus ? 1.5 : 1;
    awardedXp = Math.round(entry.xp * mult);

    g.hasFirstPanelCheckin = true;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + awardedPoints;
    g.totalXp = (Number(g.totalXp) || 0) + awardedXp;
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + awardedPoints;
    rec.panelCheckins.push({
      panelId: entry.id,
      storeId: entry.storeId,
      day: today,
      points: awardedPoints,
      at: now,
    });

    if (!existing) {
      isNewDexEntry = true;
      g.collectedCharacters.push({
        panelId: entry.id,
        storeId: entry.storeId,
        storeName: entry.storeName,
        characterName: entry.characterName,
        costumeTitle: entry.costumeTitle,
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

  const raidState = await incrementRaid(repo, season.seasonId, 1);

  return {
    encounter: entry,
    isFirstEverPanel,
    isNewDexEntry,
    awardedPoints,
    awardedXp,
    weekendBonus: season.isWeekendBonus,
    game: publicGameState(updated, raidState, now),
  };
}

export async function submitReceipt(repo, uid, input = {}, now = Date.now(), options = {}) {
  const storeName = typeof input.storeName === "string" ? input.storeName.trim().slice(0, 60) : "";
  const amount = Math.floor(Number(input.amount));
  const receiptDate =
    typeof input.receiptDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.receiptDate)
      ? input.receiptDate
      : jstDay(now);

  if (!storeName) fail("お買い物した店舗名を入力（またはレシートから読み取り）してください。");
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
  const awardedXp = Math.min(120, Math.max(20, Math.floor(awardedPoints / 2)));

  let receiptEntry = null;
  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    if (g.mode === "travel" && !isTravelPassActive(g.travelPass, now)) {
      fail("旅行モードでのポイント付与は宿泊前後2日間（トラベルパス期間内）のみ有効です。", 400, "travel_pass_inactive");
    }
    const hashes = g.receiptHashes || [];
    if (hashes.includes(receiptHash)) {
      fail("同じ内容のレシートはすでに登録されています。", 409, "duplicate_receipt");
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
      awardedXp,
      hasPhoto: Boolean(input.hasPhoto || input.imageDataUrl),
      ocrVerified: Boolean(options.ocrVerified),
      createdAt: now,
    };
    g.receiptHashes = [receiptHash, ...hashes].slice(0, 200);
    rec.receipts = [receiptEntry, ...(rec.receipts || [])].slice(0, 50);
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + awardedPoints;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + awardedPoints;
    g.totalXp = (Number(g.totalXp) || 0) + awardedXp;
    return state;
  });

  const raidState = (await repo.get(`game/raid/${season.seasonId}`)) || {};
  return {
    receipt: receiptEntry,
    awardedPoints,
    awardedXp,
    game: publicGameState(updated, raidState, now),
  };
}

export async function claimMission(repo, uid, input = {}, now = Date.now()) {
  const missionId = typeof input.missionId === "string" ? input.missionId.trim() : "";
  if (!missionId) fail("ミッションIDを指定してください。");

  const season = getCurrentSeason(now, "nasu");
  let claimedMission = null;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const missions = buildMissions(season, g, rec);
    const target = missions.find((m) => m.id === missionId);
    if (!target) fail("対象のミッションが見つかりません。", 404);
    if (!target.completed) fail("まだミッション条件を達成していません。", 400, "mission_incomplete");
    if (target.claimed) fail("このミッション報酬はすでに受け取り済みです。", 409, "already_claimed");

    rec.claimedMissions.push(target.id);
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + target.rewardPoints;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + target.rewardPoints;
    g.totalXp = (Number(g.totalXp) || 0) + target.rewardXp;
    claimedMission = target;
    return state;
  });

  const raidState = (await repo.get(`game/raid/${season.seasonId}`)) || {};
  return {
    mission: claimedMission,
    game: publicGameState(updated, raidState, now),
  };
}

export async function claimRaidMilestone(repo, uid, input = {}, now = Date.now()) {
  const milestoneId = typeof input.milestoneId === "string" ? input.milestoneId.trim() : "";
  const milestone = RAID_MILESTONES.find((m) => m.id === milestoneId);
  if (!milestone) fail("対象の協力目標が見つかりません。", 404);

  const season = getCurrentSeason(now, "nasu");
  const raidState = (await repo.get(`game/raid/${season.seasonId}`)) || {};
  const totalActions = Number(raidState.totalActions) || 0;
  if (totalActions < milestone.target) {
    fail("まだエリア全員の協力目標に到達していません。", 400, "raid_not_reached");
  }

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    if (rec.claimedRaids.includes(milestone.id)) {
      fail("この協力報酬はすでに受け取り済みです。", 409, "already_claimed");
    }
    rec.claimedRaids.push(milestone.id);
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + milestone.rewardPoints;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + milestone.rewardPoints;
    g.totalXp = (Number(g.totalXp) || 0) + 50;
    return state;
  });

  return {
    milestone,
    game: publicGameState(updated, raidState, now),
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

export async function spinGacha(repo, uid, now = Date.now(), { externalPoints = 0, rollFn } = {}) {
  const season = getCurrentSeason(now, "nasu");
  let result = null;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const available =
      Math.max(0, Number(externalPoints) || 0) + (Number(g.bonusPoints) || 0) - (Number(g.spentPoints) || 0);
    if (available < GACHA_COST_POINTS) {
      fail(
        `ご縁ガチャには${GACHA_COST_POINTS}P必要です（現在の利用可能ポイント：${available}P）。`,
        400,
        "insufficient_points"
      );
    }
    g.spentPoints = (Number(g.spentPoints) || 0) + GACHA_COST_POINTS;
    const hit = drawGachaEntry(rollFn);
    if (hit.bonusPoints > 0) {
      g.bonusPoints = (Number(g.bonusPoints) || 0) + hit.bonusPoints;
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
      prizeId: hit.prizeId,
      label: hit.label,
      costPoints: GACHA_COST_POINTS,
      bonusPoints: hit.bonusPoints,
      claimCode,
      createdAt: now,
    };
    g.rewardsHistory = [result, ...(g.rewardsHistory || [])].slice(0, 50);
    return state;
  });

  const raidState = (await repo.get(`game/raid/${season.seasonId}`)) || {};
  return {
    result,
    game: publicGameState(updated, raidState, now),
  };
}

export async function exchangePrize(repo, uid, input = {}, now = Date.now(), { externalPoints = 0 } = {}) {
  const prizeId = typeof input.prizeId === "string" ? input.prizeId.trim() : "";
  const prize = SPONSOR_PRIZES.find((p) => p.id === prizeId);
  if (!prize) fail("対象の協賛品が見つかりません。", 404);

  const season = getCurrentSeason(now, "nasu");
  let record = null;

  const updated = await repo.atomic(userKey(uid), (state) => {
    const g = ensureGame(state);
    const rec = ensureSeasonRecord(g, season.seasonId);
    const available =
      Math.max(0, Number(externalPoints) || 0) + (Number(g.bonusPoints) || 0) - (Number(g.spentPoints) || 0);
    if (available < prize.exchangeCost) {
      fail(
        `「${prize.name}」の交換には${prize.exchangeCost}P必要です（現在の利用可能ポイント：${available}P）。`,
        400,
        "insufficient_points"
      );
    }
    g.spentPoints = (Number(g.spentPoints) || 0) + prize.exchangeCost;
    rec.exchangeCount = (Number(rec.exchangeCount) || 0) + 1;
    const claimCode = `EXC-${createHash("sha256")
      .update(`${uid}:${prize.id}:${now}:${randomUUID()}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase()}`;
    record = {
      id: randomUUID(),
      type: "exchange",
      seasonId: season.seasonId,
      prizeId: prize.id,
      label: prize.name,
      sponsorName: prize.sponsorName,
      costPoints: prize.exchangeCost,
      claimCode,
      createdAt: now,
    };
    g.rewardsHistory = [record, ...(g.rewardsHistory || [])].slice(0, 50);
    return state;
  });

  const raidState = (await repo.get(`game/raid/${season.seasonId}`)) || {};
  return {
    exchange: record,
    game: publicGameState(updated, raidState, now),
  };
}
