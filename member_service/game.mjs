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

// 既存ポイントルール（変更なし）
export const PANEL_FIRST_CHECKIN_POINTS = 300; // 設置店パネル初回（アカウント1回）
export const PANEL_DAILY_CHECKIN_POINTS = 100; // 設置店パネル2回目以降（店舗別1日1回）
export const REFERRAL_FIRST_CHECKIN_POINTS = 50; // 紹介店QR初回
export const DAILY_THREE_CHARS_BONUS_POINTS = 300; // 那須エリア1日で3キャラチェックイン達成ボーナス

export const RECEIPT_POINT_RATE = 0.05; // お支払い金額の5%相当
export const RECEIPT_MIN_POINTS = 10;
export const RECEIPT_MAX_POINTS = 1000;
export const RECEIPT_DAILY_LIMIT = 5;
export const GACHA_COST_POINTS = 200;

/**
 * 企業・登録店舗のデフォルト一覧（フォールバック用・実登録店舗と一致）
 * フロント側では /.netlify/functions/store-wallpaper?type=store-overrides から最新の登録店舗を取得して描画する。
 */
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
    image: "/.netlify/functions/store-wallpaper?type=character&storeId=C004",
    fallbackImage: "img/main-otawara-chika.png",
    storePageUrl: "/goen-map/store.html?id=C004",
  },
  {
    storeId: "C005",
    storeName: "那須らいず",
    prefecture: "栃木県",
    municipality: "那須塩原市",
    characterName: "狩野みるく",
    image: "/.netlify/functions/store-wallpaper?type=character&storeId=C005",
    fallbackImage: "../assets/karino-milk-midcity.png",
    storePageUrl: "/goen-map/store.html?id=C005",
  },
  {
    storeId: "C006",
    storeName: "那須山千春運営事務局",
    prefecture: "栃木県",
    municipality: "那須塩原市",
    characterName: "狩野みるく",
    image: "/.netlify/functions/store-wallpaper?type=character&storeId=C006",
    fallbackImage: "../assets/karino-milk-midcity.png",
    storePageUrl: "/goen-map/store.html?id=C006",
  },
  {
    storeId: "C007",
    storeName: "のんのん屋",
    prefecture: "栃木県",
    municipality: "那須塩原市",
    characterName: "狩野みるく",
    image: "/.netlify/functions/store-wallpaper?type=character&storeId=C007",
    fallbackImage: "/store-app/img/char-nonnonya.png",
    storePageUrl: "/goen-map/store.html?id=C007",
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
    headline: "狩野みるく専用パネル設置中！那須エリア周遊の拠点に最適なホテル",
    ctaLabel: "店舗ページを見る",
    linkUrl: "/goen-map/store.html?id=C001",
    badge: "協賛スポンサー",
  },
  {
    id: "ad_nonnonya",
    storeId: "C007",
    storeName: "のんのん屋",
    area: "那須塩原市",
    category: "農産物直売・スイーツ（パネル設置店）",
    sponsorItem: "季節の完熟フルーツ＆焼き芋ギフト",
    headline: "狩野みるく専用パネル設置中！朝採れ完熟いちご・蜜とろ焼き芋など旬が勢ぞろい",
    ctaLabel: "店舗ページを見る",
    linkUrl: "/goen-map/store.html?id=C007",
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
    sponsorName: "那須エリア協賛パートナー",
    area: "那須エリア",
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
    description: "設置店・協賛店で引き換えできるご当地ドリンクとステッカー。",
  },
];

const GACHA_TABLE = [
  { tier: "特賞", weight: 4, prizeId: "prize_hotel_voucher", label: "提携宿泊施設 3,000円宿泊補助券", bonusPoints: 0 },
  { tier: "S賞", weight: 12, prizeId: "prize_nasu_sweets", label: "那須エリア協賛・季節の特産スイーツセット", bonusPoints: 0 },
  { tier: "A賞", weight: 28, prizeId: "prize_local_drink", label: "那須ご当地ドリンク＆限定ステッカー引換券", bonusPoints: 0 },
  { tier: "B賞", weight: 56, prizeId: null, label: "次回ガチャ補助 50P還元", bonusPoints: 50 },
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
  if (collectedCount >= 6) return { level: 4, title: "那須のご縁マスター", badge: "👑" };
  if (collectedCount >= 3) return { level: 3, title: "パネル周遊の達人", badge: "🏅" };
  if (collectedCount >= 1) return { level: 2, title: "那須のキャラ発見人", badge: "🧭" };
  return { level: 1, title: "パネル探検ビギナー", badge: "🌱" };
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
      title: "設置店の店頭パネルにチェックインしよう",
      description: "パネルチェックインで 1日1回 100P（※初回のみ 300P）。紹介店QRは初回 50P。",
      rewardLabel: "1回 100P（初回 300P）",
      progress: todayUniqueStores,
      target: 1,
      completed: todayUniqueStores >= 1,
      claimed: todayUniqueStores >= 1,
      claimable: false,
    },
    {
      id: daily3Id,
      type: "claimable",
      title: "那須エリアで1日に3キャラ（3店舗）チェックインしよう",
      description: "同じ日に那須エリアの設置店パネルを3店舗巡ると達成ボーナス！",
      rewardLabel: `${DAILY_THREE_CHARS_BONUS_POINTS}P`,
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
      title: "パネル設置店・紹介店でお買い物レシートを登録しよう",
      description: "お会計したレシートを撮影して登録すると、お支払い金額の5%相当ポイントを付与！",
      rewardLabel: "金額の5%相当P",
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
      mode: "local",
      travelStay: null, // { checkInDate, checkOutDate, hotelName, activatedAt }
      bonusPoints: 0,
      spentPoints: 0,
      hasFirstPanelCheckin: false,
      collectedCharacters: [], // [{ storeId, storeName, characterName, municipality, firstMetAt, metCount, lastMetDay }]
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
      panelCheckins: [],
      receipts: [],
      claimedMissions: [],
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

export function publicGameState(state = {}, now = Date.now()) {
  const season = getCurrentSeason(now, "nasu");
  const today = jstDay(now);
  const g = state.game || {};
  const seasonRec = (g.seasons && g.seasons[season.seasonId]) || {
    seasonPoints: 0,
    panelCheckins: [],
    receipts: [],
    claimedMissions: [],
    gachaCount: 0,
    exchangeCount: 0,
  };

  // 旧フィールド travelPass からの互換読込
  const rawStay = g.travelStay || (g.travelPass ? {
    checkInDate: g.travelPass.startDate || g.travelPass.stayDate,
    checkOutDate: g.travelPass.endDate || g.travelPass.stayDate,
    hotelName: g.travelPass.hotelName || "",
    activatedAt: g.travelPass.activatedAt || null,
  } : null);
  const travelActive = isTravelStayActive(rawStay, now);

  const collectedList = g.collectedCharacters || [];
  const collectedMap = new Map(collectedList.map((c) => [c.storeId, c]));

  const characterDex = REGISTERED_PANEL_STORES.map((st) => {
    const met = collectedMap.get(st.storeId);
    return {
      ...st,
      unlocked: Boolean(met),
      metCount: met ? met.metCount : 0,
      checkedInToday: met ? met.lastMetDay === today : false,
      firstMetAt: met ? met.firstMetAt : null,
    };
  });

  // REGISTERED_PANEL_STORES以外の動的登録店舗（管理画面で新規登録された設置店）で既に出会ったものも反映
  for (const met of collectedList) {
    if (!characterDex.some((d) => d.storeId === met.storeId)) {
      characterDex.push({
        storeId: met.storeId,
        storeName: met.storeName || met.storeId,
        prefecture: "栃木県",
        municipality: met.municipality || "那須エリア",
        characterName: met.characterName || "ご縁ガール",
        image: `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(met.storeId)}`,
        fallbackImage: "../assets/karino-milk-midcity.png",
        storePageUrl: `/goen-map/store.html?id=${encodeURIComponent(met.storeId)}`,
        unlocked: true,
        metCount: met.metCount || 1,
        checkedInToday: met.lastMetDay === today,
        firstMetAt: met.firstMetAt || null,
      });
    }
  }

  const bonusPoints = Number(g.bonusPoints) || 0;
  const spentPoints = Number(g.spentPoints) || 0;
  const netGamePoints = bonusPoints - spentPoints;

  return {
    area: AREAS.nasu,
    season,
    mode: g.mode || "local",
    travelStay: rawStay ? { ...rawStay, active: travelActive } : null,
    rank: computeRankByCollected(collectedMap.size),
    hasFirstPanelCheckin: Boolean(g.hasFirstPanelCheckin),
    pointRules: {
      panelFirst: PANEL_FIRST_CHECKIN_POINTS,
      panelDaily: PANEL_DAILY_CHECKIN_POINTS,
      referralFirst: REFERRAL_FIRST_CHECKIN_POINTS,
      dailyThreeCharsBonus: DAILY_THREE_CHARS_BONUS_POINTS,
      receiptRatePercent: Math.round(RECEIPT_POINT_RATE * 100),
    },
    points: {
      earnedInGame: bonusPoints,
      spentInGame: spentPoints,
      netGamePoints,
      seasonPoints: Number(seasonRec.seasonPoints) || 0,
    },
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
    collectedCount: collectedMap.size,
    totalCharacters: characterDex.length,
    missions: buildMissions(season, seasonRec, today),
    receipts: (seasonRec.receipts || []).slice(0, 20),
    sponsorAds: SPONSOR_ADS,
    sponsorPrizes: SPONSOR_PRIZES,
    gachaCost: GACHA_COST_POINTS,
    rewardsHistory: (g.rewardsHistory || []).slice(0, 30),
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

export async function getGameStatus(repo, uid, now = Date.now()) {
  const userState = await repo.get(userKey(uid));
  return publicGameState(userState || {}, now);
}

export async function setGameMode(repo, uid, input = {}, now = Date.now()) {
  const mode = input.mode === "travel" ? "travel" : input.mode === "local" ? "local" : null;
  if (!mode) fail("参加モードは「local（地元）」または「travel（旅行）」を選択してください。");

  let travelStay = null;
  if (mode === "travel") {
    const checkInDate =
      typeof input.checkInDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.checkInDate)
        ? input.checkInDate
        : typeof input.stayDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.stayDate)
        ? input.stayDate
        : jstDay(now);
    const checkOutDate =
      typeof input.checkOutDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.checkOutDate)
        ? input.checkOutDate
        : addDaysYmd(checkInDate, 1);
    if (!checkOutDate || checkOutDate < checkInDate) {
      fail("チェックアウト日はチェックイン日以降の日付を選択してください。");
    }
    const hotelName = typeof input.hotelName === "string" ? input.hotelName.trim().slice(0, 60) : "";
    travelStay = {
      checkInDate,
      checkOutDate,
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
      g.travelStay = travelStay;
      delete g.travelPass;
    }
    return state;
  });
  return publicGameState(updated, now);
}

/**
 * 設置店の店頭パネルチェックイン ＆ 店舗専用キャラクター図鑑登録
 * - 初回（アカウント初）：300P
 * - 2回目以降（店舗別1日1回）：100P
 */
export async function recordPanelEncounter(repo, uid, input = {}, now = Date.now()) {
  const rawStoreId = typeof input.storeId === "string" ? input.storeId.trim() : "";
  const storeId = rawStoreId || (typeof input.panelId === "string" ? input.panelId.trim() : "");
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
    if (g.mode === "travel" && !isTravelStayActive(g.travelStay, now)) {
      fail(
        "旅行モードのポイント付与は設定したチェックイン日〜チェックアウト日の期間内のみ対象です。日程を更新するか地元モードへ切り替えてください。",
        400,
        "travel_stay_inactive"
      );
    }

    const existing = g.collectedCharacters.find((c) => c.storeId === entry.storeId);
    if (existing && existing.lastMetDay === today) {
      fail("この店舗のパネルは本日すでにチェックイン済みです（1日1回まで）。", 409, "already_checked_in_today");
    }

    isFirstEverPanel = !g.hasFirstPanelCheckin;
    awardedPoints = isFirstEverPanel ? PANEL_FIRST_CHECKIN_POINTS : PANEL_DAILY_CHECKIN_POINTS;

    g.hasFirstPanelCheckin = true;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + awardedPoints;
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + awardedPoints;
    rec.panelCheckins.push({
      storeId: entry.storeId,
      day: today,
      points: awardedPoints,
      at: now,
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

  return {
    encounter: entry,
    isFirstEverPanel,
    isNewDexEntry,
    awardedPoints,
    game: publicGameState(updated, now),
  };
}

export async function submitReceipt(repo, uid, input = {}, now = Date.now(), options = {}) {
  const storeName = typeof input.storeName === "string" ? input.storeName.trim().slice(0, 60) : "";
  const amount = Math.floor(Number(input.amount));
  const receiptDate =
    typeof input.receiptDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.receiptDate)
      ? input.receiptDate
      : jstDay(now);

  if (!storeName) fail("お買い物した店舗名を入力してください。");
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
    if (g.mode === "travel" && !isTravelStayActive(g.travelStay, now)) {
      fail("旅行モードでのポイント付与はチェックイン日〜チェックアウト日の期間内のみ有効です。", 400, "travel_stay_inactive");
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
      hasPhoto: Boolean(input.hasPhoto || input.imageDataUrl),
      ocrVerified: Boolean(options.ocrVerified),
      createdAt: now,
    };
    g.receiptHashes = [receiptHash, ...hashes].slice(0, 200);
    rec.receipts = [receiptEntry, ...(rec.receipts || [])].slice(0, 50);
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + awardedPoints;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + awardedPoints;
    return state;
  });

  return {
    receipt: receiptEntry,
    awardedPoints,
    game: publicGameState(updated, now),
  };
}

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
    rec.seasonPoints = (Number(rec.seasonPoints) || 0) + target.rewardPoints;
    g.bonusPoints = (Number(g.bonusPoints) || 0) + target.rewardPoints;
    claimedMission = target;
    return state;
  });

  return {
    mission: claimedMission,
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

  return {
    result,
    game: publicGameState(updated, now),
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

  return {
    exchange: record,
    game: publicGameState(updated, now),
  };
}
