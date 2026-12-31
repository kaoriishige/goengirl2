/**
 * 縁musubi全国冒険ゲーム Phase 2-1：3階層冒険エンジン・代替店舗ルート・紹介縁・地域貢献スコア
 * - 個人（第1階層）・地域（第2階層）・全国（第3階層）の進行状態を完全分離管理
 * - 参加登録済みの設置店・紹介店のみ対象（外部協賛企業・団体は一切含めない）
 * - 会員挑戦時のAI呼出ゼロ（事前承認済みカタログを参照）
 * - 既存ガチャ（200P/回・確率・履歴・台帳）および既存ポイント制度には一切触れない
 */

import { createHash, randomUUID } from "node:crypto";
import { fail, jstDay } from "./domain.mjs";
import { userKey } from "./store.mjs";
import {
  DEFAULT_REGION_ID,
  REGION_CATALOG,
  REGISTERED_PANEL_STORES,
  REGISTERED_REFERRAL_STORES,
  computeTravelPhase,
  getCurrentSeason,
  isTravelStayActive,
  resolveRegionMeta,
} from "./game.mjs";

export const PERSON_REFERRAL_MONTHLY_SCORE_CAP = 10;
export const STORE_RELAY_CONTRIBUTION_SCORE = 15;
export const PERSON_REFERRAL_CONTRIBUTION_SCORE = 25;
export const REGIONAL_SLOT_CONTRIBUTION_SCORE = 20;

const ALL_REGISTERED_STORE_MAP = new Map([
  ...REGISTERED_PANEL_STORES.map((s) => [
    s.storeId,
    {
      storeId: s.storeId,
      storeName: s.storeName,
      municipality: s.municipality,
      storeType: "panel",
      isMobileStore: Boolean(s.isMobileStore),
      regionId: mapMunicipalityToRegionId(s.municipality),
    },
  ]),
  ...REGISTERED_REFERRAL_STORES.map((s) => [
    s.storeId,
    {
      storeId: s.storeId,
      storeName: s.storeName,
      municipality: s.municipality,
      storeType: "referral",
      isMobileStore: false,
      regionId: mapMunicipalityToRegionId(s.municipality),
    },
  ]),
]);

export function mapMunicipalityToRegionId(municipality = "") {
  const m = String(municipality || "").trim();
  const hit = REGION_CATALOG.find((r) => m.includes(r.regionName));
  return hit ? hit.regionId : DEFAULT_REGION_ID;
}

/**
 * 事前承認済み：第1階層（個人の宝）謎カタログ
 * - すべて参加登録済みの設置店・紹介店プール（OR条件）で構成し、特定1店舗の休業・閉店で止まらない
 * - 会員挑戦時にAI APIは一切呼び出さない
 */
export const INDIVIDUAL_MYSTERY_CATALOG = [
  {
    mysteryId: "ind_nasu_single_01",
    tier: "individual",
    regionId: "nasushiobara",
    title: "那須塩原・最初の扉の暗号",
    description: "那須塩原エリアの設置店または紹介店を1店舗訪問して得られる最初の手がかりを解こう。",
    requiredGroups: [
      {
        groupId: "any_nasu_store",
        label: "那須エリア登録店舗（設置店・紹介店いずれか1店舗）",
        storeType: "any",
        candidateStoreIds: [
          "C001",
          "C007",
          "C003",
          "C004",
          "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
          "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2",
          "SPOT_ea515f71-5f8a-41c1-afb0-7e6cd93ee8d0",
        ],
        minVisits: 1,
      },
    ],
    question: "那須塩原市の店舗専用パネルで出迎えてくれるご縁ガールの名前は？（ひらがな・漢字可）",
    hints: ["登録設置店の店頭パネルに表示されているキャラクター名です。", "「狩野〇〇〇」の5文字です。"],
    acceptedAnswers: ["狩野みるく", "かのみるく", "カノミルク", "みるく"],
    rewardTitle: "個人の宝①：那須塩原の最初の鍵",
    rewardGamePoints: 0, // 既存ポイント制度を変更しない（報酬は宝・称号・地域貢献スコア）
    contributionScore: 10,
  },
  {
    mysteryId: "cross_nasu_01",
    tier: "individual_cross_store",
    regionId: "nasushiobara",
    title: "店舗間合成謎：設置店と紹介店を結ぶ赤い糸",
    description: "設置店プール（グループA）と紹介店プール（グループB）の両方から手がかりを集めて解く店舗間謎。定休日や休業時は別店舗で代替できます。",
    requiredGroups: [
      {
        groupId: "panel_pool_A",
        label: "設置店プールA（いずれか1店舗・休業時は代替店舗可）",
        storeType: "panel",
        candidateStoreIds: ["C001", "C007", "C003", "C004"],
        minVisits: 1,
      },
      {
        groupId: "referral_pool_B",
        label: "紹介店プールB（いずれか1店舗・休業時は代替店舗可）",
        storeType: "referral",
        candidateStoreIds: [
          "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
          "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2",
          "SPOT_ea515f71-5f8a-41c1-afb0-7e6cd93ee8d0",
          "SPOT_ad6a6e58-5c7c-4927-9e45-00a4c1e37b9e",
        ],
        minVisits: 1,
      },
    ],
    question: "設置店と紹介店の両方を巡ってつながる、人とお店を結ぶアプリ名の二文字は？",
    hints: ["「〇musubi」の漢字または「ご〇〇」の二文字です。", "「ご縁」または「縁」と入力してください。"],
    acceptedAnswers: ["ご縁", "ごえん", "ゴエン", "縁", "えん"],
    rewardTitle: "個人の宝②：店舗間ご縁の証",
    rewardGamePoints: 0,
    contributionScore: 20,
  },
  {
    mysteryId: "ind_otawara_01",
    tier: "individual",
    regionId: "otawara",
    title: "大田原・光の道しるべ",
    description: "大田原エリアの設置店または紹介店を訪問して手がかりを集めよう。",
    requiredGroups: [
      {
        groupId: "otawara_pool",
        label: "大田原エリア登録店舗（いずれか1店舗）",
        storeType: "any",
        candidateStoreIds: ["C004", "SPOT_ad6a6e58-5c7c-4927-9e45-00a4c1e37b9e"],
        minVisits: 1,
      },
    ],
    question: "大田原市・光丸山法輪寺の店舗専用ご縁ガールの名前は？",
    hints: ["大田原エリアのキャラクターです。", "「大俵〇〇」の4文字です。"],
    acceptedAnswers: ["大俵ちか", "おおたわらちか", "ちか"],
    rewardTitle: "個人の宝：大田原の光の鍵",
    rewardGamePoints: 0,
    contributionScore: 15,
  },
];

/**
 * 事前承認済み：第2階層（地域の宝）共同ミッション定義
 * ※1人の会員だけでは達成できない複数人協力仕様
 */
export const REGIONAL_TREASURE_DEFS = {
  nasushiobara: {
    regionId: "nasushiobara",
    regionName: "那須塩原市",
    title: "那須塩原・地域の宝「朝霧と赤い糸の秘宝」",
    regionKeyCode: "KEY-NASUSHIOBARA",
    slots: [
      { slotId: "slot_local_panel", label: "設置店手がかり提出枠", requiredStoreType: "panel", targetCount: 2 },
      { slotId: "slot_referral_clue", label: "紹介店手がかり提出枠", requiredStoreType: "referral", targetCount: 2 },
    ],
    question: "那須塩原の設置店と紹介店の仲間たちが集めた手がかりを導く案内役秘書の名前は？",
    hints: ["縁musubi専属秘書の名前です。"],
    acceptedAnswers: ["紬しおり", "つむぎしおり", "しおり"],
    rewardTitle: "地域の宝：那須塩原マスターの証",
  },
  otawara: {
    regionId: "otawara",
    regionName: "大田原市",
    title: "大田原・地域の宝「清流と光の古地図」",
    regionKeyCode: "KEY-OTAWARA",
    slots: [
      { slotId: "slot_otawara_any", label: "大田原エリア訪問手がかり提出枠", requiredStoreType: "any", targetCount: 2 },
    ],
    question: "大田原の清流と那須の光を結ぶ、四季の冒険の舞台となる県名は？",
    hints: ["那須塩原市・大田原市がある県名です。"],
    acceptedAnswers: ["栃木", "栃木県", "とちぎ", "とちぎけん"],
    rewardTitle: "地域の宝：大田原マスターの証",
  },
};

/**
 * 事前承認済み：第3階層（全国の伝説の宝）定義
 * ※複数地域の「地域の宝」達成キーが揃うまで解放されない
 */
export const NATIONAL_LEGEND_DEF = {
  legendId: "national_legend_2027",
  title: "全国の伝説の宝「日本列島ご縁の結晶」",
  requiredRegionKeys: ["KEY-NASUSHIOBARA", "KEY-OTAWARA"],
  question: "複数地域の仲間が解いた『地域の宝』の力を合わせて完成する、この冒険プロジェクトの名前は？",
  hints: ["「縁〇〇〇〇」のアプリ名です。"],
  acceptedAnswers: ["縁musubi", "えんむすび", "縁むすび", "エンムスビ"],
  rewardTitle: "全国の伝説の宝：レジェンド冒険者",
};

/**
 * 地域別プロローグ＆ルート予習（旅行前でも閲覧可能・ポイントや現地限定手がかりは付与しない）
 */
export function buildTravelPreview(regionId) {
  const meta = resolveRegionMeta(regionId);
  const regionalStores = Array.from(ALL_REGISTERED_STORE_MAP.values()).filter(
    (s) => !s.isMobileStore && (s.regionId === meta.regionId || meta.areaId === "nasu")
  );
  const panels = regionalStores.filter((s) => s.storeType === "panel").slice(0, 3);
  const referrals = regionalStores.filter((s) => s.storeType === "referral").slice(0, 3);
  return {
    regionId: meta.regionId,
    regionName: meta.regionName,
    prologueTitle: `✨ ${meta.regionName} 冒険プロローグ（旅行前予習）`,
    prologueText:
      `${meta.regionName}には、参加登録済みの設置店と紹介店それぞれに異なる手がかりが隠されています。` +
      `到着前にルートや定休日を確認しておきましょう。※ポイントと現地限定手がかりは、現地店舗でのチェックイン後に獲得できます。`,
    storyIntro: "紬しおり：「ご旅行の計画ありがとうございます！現地に到着したら、まずは設置店1店舗＋紹介店1店舗を巡ってみましょう！」",
    suggestedRoute: {
      panelCandidates: panels.map((p) => ({ storeId: p.storeId, storeName: p.storeName, municipality: p.municipality })),
      referralCandidates: referrals.map((r) => ({ storeId: r.storeId, storeName: r.storeName, municipality: r.municipality })),
    },
    onSiteRewardsNote: "現地訪問確認（店頭パネル・店頭QRチェックイン）が完了するまで、ポイントおよび現地限定手がかりは付与されません。",
  };
}

function ensureAdventureState(state) {
  if (!state.game || typeof state.game !== "object") {
    state.game = {};
  }
  const g = state.game;
  if (!g.regionProgress || typeof g.regionProgress !== "object") g.regionProgress = {};
  if (!g.referralConnections || typeof g.referralConnections !== "object") {
    g.referralConnections = {
      invitedByUid: null,
      invitedByCode: g.invitedByCode || "",
      completedAsReferee: false,
      completedReferrals: [],
      monthlyScoreCount: { ym: "", count: 0 },
      deviceFingerprintHash: "",
    };
  }
  if (!Array.isArray(g.referralConnections.completedReferrals)) g.referralConnections.completedReferrals = [];
  if (!g.referralConnections.monthlyScoreCount || typeof g.referralConnections.monthlyScoreCount !== "object") {
    g.referralConnections.monthlyScoreCount = { ym: "", count: 0 };
  }
  if (typeof g.contributionScore !== "number") g.contributionScore = 0;
  if (!Array.isArray(g.contributionLedger)) g.contributionLedger = [];
  if (!Array.isArray(g.hiddenClues)) g.hiddenClues = [];
  if (!g.puzzleAttempts || typeof g.puzzleAttempts !== "object") g.puzzleAttempts = {};
  if (!Array.isArray(g.solvedRewardKeys)) g.solvedRewardKeys = [];
  if (!g.treasures || typeof g.treasures !== "object") {
    g.treasures = { individual: [], regional: [], national: [] };
  }
  if (!Array.isArray(g.treasures.individual)) g.treasures.individual = [];
  if (!Array.isArray(g.treasures.regional)) g.treasures.regional = [];
  if (!Array.isArray(g.treasures.national)) g.treasures.national = [];
  return g;
}

function ensureRegionProgress(g, regionId) {
  const rid = resolveRegionMeta(regionId).regionId;
  if (!g.regionProgress[rid] || typeof g.regionProgress[rid] !== "object") {
    g.regionProgress[rid] = {
      regionId: rid,
      solvedIndividualIds: [],
      solvedCrossStoreIds: [],
      submittedRegionalSlots: [],
      claimedRegionalTreasures: [],
      storeRelayHistory: [],
      contributionScore: 0,
    };
  }
  const rp = g.regionProgress[rid];
  if (!Array.isArray(rp.solvedIndividualIds)) rp.solvedIndividualIds = [];
  if (!Array.isArray(rp.solvedCrossStoreIds)) rp.solvedCrossStoreIds = [];
  if (!Array.isArray(rp.submittedRegionalSlots)) rp.submittedRegionalSlots = [];
  if (!Array.isArray(rp.submittedSlotHistory)) rp.submittedSlotHistory = [];
  if (!Array.isArray(rp.claimedRegionalTreasures)) rp.claimedRegionalTreasures = [];
  if (!Array.isArray(rp.storeRelayHistory)) rp.storeRelayHistory = [];
  if (typeof rp.contributionScore !== "number") rp.contributionScore = 0;
  return rp;
}

/**
 * 地域貢献スコアの独立加算（ゲームP・購入Pとは完全分離・eventKeyによる二重計上完全防止）
 */
export function addContributionScore(g, { eventKey, regionId, points, reason, now = Date.now() }) {
  if (!eventKey || !Number.isFinite(points) || points <= 0) return false;
  if ((g.contributionLedger || []).some((e) => e.eventKey === eventKey && !e.voided)) {
    return false; // 二重計上防止
  }
  g.contributionScore = (Number(g.contributionScore) || 0) + points;
  if (regionId) {
    const rp = ensureRegionProgress(g, regionId);
    rp.contributionScore = (Number(rp.contributionScore) || 0) + points;
  }
  g.contributionLedger = [
    {
      id: randomUUID(),
      eventKey,
      regionId: regionId || DEFAULT_REGION_ID,
      points,
      reason,
      exchangeableToPoints: false,
      cashable: false,
      voided: false,
      createdAt: now,
    },
    ...(g.contributionLedger || []),
  ].slice(0, 150);
  return true;
}

function getVisitedStoreIdSet(g) {
  const set = new Set();
  for (const c of g?.collectedCharacters || []) {
    if (c?.storeId) set.add(c.storeId);
  }
  for (const r of g?.referralVisits || []) {
    if (r?.storeId) set.add(r.storeId);
  }
  for (const d of g?.collectedDiscoveryCards || []) {
    if (d?.storeId) set.add(d.storeId);
  }
  return set;
}

function getEffectiveRegionSettingForAdventure(g, regionId) {
  const rid = resolveRegionMeta(regionId || g?.activeRegionId || DEFAULT_REGION_ID).regionId;
  const rs = g?.regionSettings && g.regionSettings[rid];
  if (rs) return rs;
  return {
    regionId: rid,
    regionName: resolveRegionMeta(rid).regionName,
    mode: g?.mode === "travel" ? "travel" : "local",
    travelStay: g?.travelStay || null,
  };
}

function assertNotTravelBeforeOrInactive(regionSetting, now) {
  if (regionSetting?.mode !== "travel") return;
  const phase = computeTravelPhase(regionSetting.travelStay, now);
  if (phase === "before") {
    fail(
      "現地到着前（旅行前）はプロローグ閲覧・ルート予習のみ可能です。ポイントおよび現地限定手がかりの獲得・解答は現地店舗訪問後にご利用ください。",
      400,
      "travel_before_blocked"
    );
  }
  if (!isTravelStayActive(regionSetting.travelStay, now)) {
    fail(
      "旅行モードの現地アクションは設定したチェックイン日〜チェックアウト日の期間内のみ対象です。",
      400,
      "travel_stay_inactive"
    );
  }
}

/**
 * 代替店舗ルート評価：休業・閉店・参加停止店舗（unavailableStoreIds）を除外し、
 * 参加登録済みの設置店・紹介店のみで代替可能かどうかを判定する
 */
export function evaluateRequiredGroups(requiredGroups = [], visitedStoreIds = new Set(), unavailableStoreIds = []) {
  const unavailableSet = new Set(Array.isArray(unavailableStoreIds) ? unavailableStoreIds : []);
  const results = requiredGroups.map((grp) => {
    // 参加登録済み店舗のみに厳格限定（外部協賛企業・団体を一切含めない）
    const registeredCandidates = (grp.candidateStoreIds || []).filter((sid) => ALL_REGISTERED_STORE_MAP.has(sid));
    const visitedMatches = registeredCandidates.filter((sid) => visitedStoreIds.has(sid));
    const activeAlternatives = registeredCandidates
      .filter((sid) => !unavailableSet.has(sid) && !visitedStoreIds.has(sid))
      .map((sid) => ALL_REGISTERED_STORE_MAP.get(sid));
    const satisfied = visitedMatches.length >= (grp.minVisits || 1);
    return {
      groupId: grp.groupId,
      label: grp.label,
      storeType: grp.storeType,
      minVisits: grp.minVisits || 1,
      visitedCount: visitedMatches.length,
      visitedStoreIds: visitedMatches,
      satisfied,
      excludedUnavailableCount: registeredCandidates.filter((sid) => unavailableSet.has(sid)).length,
      alternativeStores: activeAlternatives,
    };
  });
  return {
    allSatisfied: results.every((r) => r.satisfied),
    groups: results,
  };
}

function inviteCodeForUid(uid) {
  return "NASU-" + createHash("sha256").update(`invite:${uid}`).digest("hex").slice(0, 6).toUpperCase();
}

function hashShort(val = "") {
  return createHash("sha256").update(String(val)).digest("hex").slice(0, 16);
}

/**
 * 機能フラグ：ENABLE_PUBLISHED_PUZZLES（初期値 false＝無効）
 */
export function isPublishedPuzzlesEnabled(env = {}) {
  return String(env?.ENABLE_PUBLISHED_PUZZLES || "").trim().toLowerCase() === "true";
}

function normalizePublishedAnswer(raw = "", matchRule = {}) {
  let s = String(raw ?? "");
  if (matchRule.normalizeWidth !== false) s = s.normalize("NFKC");
  if (matchRule.ignoreSpaces !== false) s = s.replace(/[\s　]+/g, "");
  if (matchRule.caseInsensitive !== false) s = s.toLowerCase();
  if (matchRule.hiraganaKatakanaEquiv !== false) {
    s = s.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }
  return s;
}

function verifyPublishedPuzzleAnswer(puzzle, userAnswer) {
  const ans = puzzle?.answer || {};
  const rule = ans.matchRule || {};
  const norm = normalizePublishedAnswer(userAnswer, rule);
  if (!norm) return false;
  const list = [ans.canonical, ...(Array.isArray(ans.acceptedVariants) ? ans.acceptedVariants : [])]
    .filter(Boolean)
    .map((v) => normalizePublishedAnswer(v, rule));
  return list.includes(norm);
}

/**
 * Netlify Blobs から指定地域の公開済み謎（status === "published" のみ）を取得
 * - 機能フラグ false の場合は空配列を返す
 * - プレイヤー挑戦時にAI APIは一切呼び出さない
 */
async function loadPublishedPuzzlesForRegion(repo, regionId, env = {}) {
  if (!isPublishedPuzzlesEnabled(env)) return [];
  const rid = resolveRegionMeta(regionId).regionId;
  const doc = await repo.get(`game/puzzles/published/${rid}`).catch(() => null);
  const raw = Array.isArray(doc?.puzzles) ? doc.puzzles : [];
  // 二重防御：読み込み時にも必ず status === "published" かつ承認済みのみに絞り込む
  return raw.filter((p) => p && p.status === "published" && Boolean(p.approval?.approvedBy) && p.puzzleId);
}

async function findPublishedPuzzleById(repo, puzzleId, regionIdHint = "", env = {}) {
  if (!isPublishedPuzzlesEnabled(env) || !puzzleId) return null;
  const idx = await repo.get("game/puzzles/index").catch(() => null);
  const indexedRegion = idx?.puzzles?.[puzzleId]?.regionId || regionIdHint || DEFAULT_REGION_ID;
  const list = await loadPublishedPuzzlesForRegion(repo, indexedRegion, env);
  return list.find((p) => p.puzzleId === puzzleId) || null;
}

/**
 * 会員API向けホワイトリスト変換（answer / sourceFacts / auditHistory / reviewResult は絶対に返さない）
 * ヒントは会員が解放済みのステップ以下のみ本文を返す
 */
function toPublicPublishedPuzzle(p, { visitedSet, unavailableStoreIds, isTravelBefore, rp, solvedRewardKeys, puzzleAttempts }) {
  const rewardKey = p.rewardKey || `pzl_reward:${p.puzzleLineageId || p.puzzleId}`;
  const solved =
    (solvedRewardKeys || []).includes(rewardKey) ||
    (rp.solvedIndividualIds || []).includes(p.puzzleId) ||
    (rp.solvedCrossStoreIds || []).includes(p.puzzleId);
  const reqGroups = Array.isArray(p.requiredVisit?.requiredGroups) ? p.requiredVisit.requiredGroups : [];
  const evalRes = evaluateRequiredGroups(reqGroups, visitedSet, unavailableStoreIds);
  const unlocked = !isTravelBefore && evalRes.allSatisfied;
  const attempt = (puzzleAttempts && puzzleAttempts[p.puzzleId]) || null;
  const unlockedHintStep = Number(attempt?.unlockedHintStep) || 0;
  const rawHints = Array.isArray(p.hints) ? p.hints : [];
  const safeHints = rawHints.map((h, i) => {
    const step = Number(h?.step) || i + 1;
    if (step <= unlockedHintStep) {
      return { step, unlocked: true, text: String(h?.text || "") };
    }
    return { step, unlocked: false };
  });

  return {
    mysteryId: p.puzzleId,
    puzzleId: p.puzzleId,
    puzzleLineageId: p.puzzleLineageId || p.puzzleId,
    version: p.version || 1,
    source: "published_puzzle",
    tier: p.tier || "individual",
    regionId: p.regionId,
    storeType: p.storeType,
    primaryStoreId: p.primaryStoreId,
    puzzleCategory: p.puzzleCategory || "store_knowledge",
    title: p.title,
    story: p.story || "",
    description: p.story || "",
    difficulty: p.difficulty || "easy",
    estimatedMinutes: Number(p.estimatedMinutes) || 3,
    unlocked,
    solved,
    question:
      unlocked || solved
        ? p.question
        : isTravelBefore
        ? "現地到着・店舗訪問後に謎が解放されます（旅行前はルート予習が可能です）。"
        : "対象店舗グループを訪問すると謎が解放されます。",
    hints: safeHints,
    totalHints: rawHints.length,
    unlockedHintStep,
    attemptsCount: Number(attempt?.attemptsCount) || 0,
    rewardTitle: `個人の宝：${p.title}`,
    groups: evalRes.groups,
  };
}

function regionTreasureKey(regionId, seasonId) {
  return `game/region_treasure/${regionId}/${seasonId}`;
}

function nationalLegendKey(seasonId) {
  return `game/national_legend/${seasonId}`;
}

async function getRegionalDoc(repo, regionId, seasonId) {
  const def = REGIONAL_TREASURE_DEFS[regionId] || REGIONAL_TREASURE_DEFS[DEFAULT_REGION_ID];
  const saved = (await repo.get(regionTreasureKey(regionId, seasonId)).catch(() => null)) || {};
  const slots = {};
  for (const s of def.slots) {
    const cur = saved.slots?.[s.slotId] || {};
    const count = Number(cur.count) || 0;
    slots[s.slotId] = {
      slotId: s.slotId,
      label: s.label,
      requiredStoreType: s.requiredStoreType,
      count,
      targetCount: s.targetCount,
      unlocked: count >= s.targetCount,
    };
  }
  const allSlotsUnlocked = Object.values(slots).every((s) => s.unlocked);
  return {
    regionId: def.regionId,
    regionName: def.regionName,
    seasonId,
    title: def.title,
    regionKeyCode: def.regionKeyCode,
    localContributions: Number(saved.localContributions) || 0,
    travelContributions: Number(saved.travelContributions) || 0,
    contributorCount: Array.isArray(saved.contributorUids) ? saved.contributorUids.length : 0,
    slots,
    regionalMysteryUnlocked: allSlotsUnlocked,
    regionalTreasureAchieved: Boolean(saved.regionalTreasureAchieved),
    question: allSlotsUnlocked ? def.question : "地域のみんなで手がかり断片を揃えると地域の謎が解放されます。",
    hints: def.hints,
  };
}

async function getNationalDoc(repo, seasonId) {
  const saved = (await repo.get(nationalLegendKey(seasonId)).catch(() => null)) || {};
  const unlockedKeys = Array.isArray(saved.unlockedRegionKeys) ? saved.unlockedRegionKeys : [];
  const allKeysReady = NATIONAL_LEGEND_DEF.requiredRegionKeys.every((k) => unlockedKeys.includes(k));
  return {
    legendId: NATIONAL_LEGEND_DEF.legendId,
    seasonId,
    title: NATIONAL_LEGEND_DEF.title,
    requiredRegionKeys: NATIONAL_LEGEND_DEF.requiredRegionKeys,
    unlockedRegionKeys: unlockedKeys,
    remainingKeys: NATIONAL_LEGEND_DEF.requiredRegionKeys.filter((k) => !unlockedKeys.includes(k)),
    finalMysteryUnlocked: allKeysReady,
    totalNationalAchievers: Array.isArray(saved.achieverUids) ? saved.achieverUids.length : 0,
    question: allKeysReady
      ? NATIONAL_LEGEND_DEF.question
      : "複数地域の『地域の宝』が揃うと、全国の伝説の宝へ挑む最終謎が解放されます。",
    hints: NATIONAL_LEGEND_DEF.hints,
  };
}

/**
 * 1. 3階層冒険状態取得（GET /game/adventure/state）
 */
export async function getAdventureState(repo, uid, input = {}, now = Date.now(), { env = {} } = {}) {
  const season = getCurrentSeason(now, "nasu");
  const userState = uid ? (await repo.get(userKey(uid))) || {} : {};
  const g = userState.game || {};
  const regionId = resolveRegionMeta(input.regionId || g.activeRegionId || DEFAULT_REGION_ID).regionId;
  const regionSetting = getEffectiveRegionSettingForAdventure(g, regionId);
  const travelPhase = regionSetting.mode === "travel" ? computeTravelPhase(regionSetting.travelStay, now) : null;
  const isTravelBefore = regionSetting.mode === "travel" && travelPhase === "before";
  const unavailableStoreIds = Array.isArray(input.unavailableStoreIds) ? input.unavailableStoreIds : [];

  const visitedSet = getVisitedStoreIdSet(g);
  const rp = (g.regionProgress && g.regionProgress[regionId]) || {
    solvedIndividualIds: [],
    solvedCrossStoreIds: [],
    submittedRegionalSlots: [],
    claimedRegionalTreasures: [],
    storeRelayHistory: [],
    contributionScore: 0,
  };

  const staticMysteries = INDIVIDUAL_MYSTERY_CATALOG.filter((m) => m.regionId === regionId).map((m) => {
    const solved =
      (rp.solvedIndividualIds || []).includes(m.mysteryId) || (rp.solvedCrossStoreIds || []).includes(m.mysteryId);
    const evalRes = evaluateRequiredGroups(m.requiredGroups, visitedSet, unavailableStoreIds);
    const unlocked = !isTravelBefore && evalRes.allSatisfied;
    return {
      mysteryId: m.mysteryId,
      source: "static_catalog",
      tier: m.tier,
      regionId: m.regionId,
      title: m.title,
      description: m.description,
      unlocked,
      solved,
      question: unlocked || solved ? m.question : isTravelBefore ? "現地到着・店舗訪問後に謎が解放されます（旅行前はルート予習が可能です）。" : "対象店舗グループを訪問すると謎が解放されます。",
      hints: m.hints,
      rewardTitle: m.rewardTitle,
      groups: evalRes.groups,
    };
  });

  // 機能フラグ ENABLE_PUBLISHED_PUZZLES=true のときのみ Blobs から published 謎を統合（false時は空）
  const publishedRaw = await loadPublishedPuzzlesForRegion(repo, regionId, env);
  const publishedMysteries = publishedRaw.map((p) =>
    toPublicPublishedPuzzle(p, {
      visitedSet,
      unavailableStoreIds,
      isTravelBefore,
      rp,
      solvedRewardKeys: g.solvedRewardKeys || [],
      puzzleAttempts: g.puzzleAttempts || {},
    })
  );
  const individualMysteries = [...staticMysteries, ...publishedMysteries];

  const [regional, national] = await Promise.all([
    getRegionalDoc(repo, regionId, season.seasonId),
    getNationalDoc(repo, `national-${season.seasonYear}-${season.key}`),
  ]);

  return {
    regionId,
    regionName: resolveRegionMeta(regionId).regionName,
    seasonId: season.seasonId,
    publishedPuzzlesEnabled: isPublishedPuzzlesEnabled(env),
    availablePublishedCount: publishedMysteries.length,
    mode: regionSetting.mode,
    travelPhase,
    isTravelBefore,
    canEarnOnSitePoints: !isTravelBefore && (regionSetting.mode !== "travel" || isTravelStayActive(regionSetting.travelStay, now)),
    canUnlockOnSiteClues: !isTravelBefore && (regionSetting.mode !== "travel" || isTravelStayActive(regionSetting.travelStay, now)),
    travelPreview: buildTravelPreview(regionId),
    tiers: {
      individual: {
        regionId,
        solvedCount: individualMysteries.filter((m) => m.solved).length,
        totalCount: individualMysteries.length,
        mysteries: individualMysteries,
        treasures: g.treasures?.individual || [],
        hiddenClues: isTravelBefore ? [] : g.hiddenClues || [],
      },
      regional: {
        ...regional,
        mySubmittedSlots: rp.submittedRegionalSlots || [],
        myClaimed: (rp.claimedRegionalTreasures || []).includes(regional.regionKeyCode),
      },
      national: {
        ...national,
        myClaimed: (g.treasures?.national || []).some((t) => t.legendId === national.legendId),
      },
    },
    contribution: {
      totalScore: Number(g.contributionScore) || 0,
      regionScore: Number(rp.contributionScore) || 0,
      exchangeableToPoints: false,
      cashable: false,
      separatedFromPoints: true,
    },
    referrals: {
      myInviteCode: uid ? inviteCodeForUid(uid) : null,
      invitedByCode: g.referralConnections?.invitedByCode || g.invitedByCode || "",
      completedCount: (g.referralConnections?.completedReferrals || []).length,
      completedReferrals: g.referralConnections?.completedReferrals || [],
      storeRelays: rp.storeRelayHistory || [],
    },
  };
}

/**
 * 2. 3階層謎解き解答（POST /game/adventure/solve）
 * - AI APIは一切呼び出さず、事前承認済みカタログで即判定
 * - 旅行前（before）は拒否、未訪問も拒否、二重クリア409拒否
 */
export async function solveAdventureMystery(repo, uid, input = {}, now = Date.now(), { env = {} } = {}) {
  const tier = typeof input.tier === "string" ? input.tier.trim() : "individual";
  const answerRaw = typeof input.answer === "string" ? input.answer.trim() : "";
  if (!answerRaw) fail("謎の答えを入力してください。", 400);
  const normalized = answerRaw.replace(/[\s　]/g, "").toLowerCase();
  const season = getCurrentSeason(now, "nasu");
  const nationalSeasonId = `national-${season.seasonYear}-${season.key}`;
  const unavailableStoreIds = Array.isArray(input.unavailableStoreIds) ? input.unavailableStoreIds : [];

  // A. 第1階層：個人の宝（単体・店舗間合成）
  if (tier === "individual" || tier === "individual_cross_store") {
    const mysteryId = typeof input.mysteryId === "string" ? input.mysteryId.trim() : (typeof input.puzzleId === "string" ? input.puzzleId.trim() : "");
    const def = INDIVIDUAL_MYSTERY_CATALOG.find((m) => m.mysteryId === mysteryId);

    // 公開済みAI謎（機能フラグ ENABLE_PUBLISHED_PUZZLES=true 時のみ Blobs から検索）
    if (!def) {
      const pub = await findPublishedPuzzleById(repo, mysteryId, input.regionId || "", env);
      if (!pub) fail("対象の謎が見つかりません。", 404, "puzzle_not_found");

      const rewardKey = pub.rewardKey || `pzl_reward:${pub.puzzleLineageId || pub.puzzleId}`;
      let wasWrong = false;
      let wrongHint = "";

      await repo.atomic(userKey(uid), (state) => {
        const g = ensureAdventureState(state);
        const regionSetting = getEffectiveRegionSettingForAdventure(g, pub.regionId);
        assertNotTravelBeforeOrInactive(regionSetting, now);
        const rp = ensureRegionProgress(g, pub.regionId);

        // puzzleId または rewardKey（同一lineage改訂版含む）で二重クリアを原子的に拒否
        if (
          g.solvedRewardKeys.includes(rewardKey) ||
          rp.solvedIndividualIds.includes(pub.puzzleId) ||
          rp.solvedCrossStoreIds.includes(pub.puzzleId)
        ) {
          fail("この謎（または改訂前バージョン）はすでにクリア済みです。", 409, "already_solved");
        }

        const reqGroups = Array.isArray(pub.requiredVisit?.requiredGroups) ? pub.requiredVisit.requiredGroups : [];
        const visitedSet = getVisitedStoreIdSet(g);
        const evalRes = evaluateRequiredGroups(reqGroups, visitedSet, unavailableStoreIds);
        if (!evalRes.allSatisfied) {
          fail("必要な店舗グループへの訪問が未完了です（定休日や休業時は代替店舗をご利用ください）。", 400, "visit_required");
        }

        const prevAttempt = g.puzzleAttempts[pub.puzzleId] || {
          puzzleId: pub.puzzleId,
          puzzleLineageId: pub.puzzleLineageId || pub.puzzleId,
          version: pub.version || 1,
          regionId: pub.regionId,
          attemptsCount: 0,
          wrongCount: 0,
          unlockedHintStep: 0,
          solved: false,
          solvedAt: null,
          lastAttemptAt: null,
        };
        prevAttempt.attemptsCount += 1;
        prevAttempt.lastAttemptAt = now;

        const ok = verifyPublishedPuzzleAnswer(pub, answerRaw);
        if (!ok) {
          prevAttempt.wrongCount += 1;
          g.puzzleAttempts[pub.puzzleId] = prevAttempt;
          wasWrong = true;
          wrongHint = prevAttempt.unlockedHintStep > 0 ? "ヒントを確認してもう一度挑戦してみましょう。" : "ヒント機能も活用してもう一度挑戦してみましょう。";
          return state;
        }

        prevAttempt.solved = true;
        prevAttempt.solvedAt = now;
        g.puzzleAttempts[pub.puzzleId] = prevAttempt;
        g.solvedRewardKeys.push(rewardKey);

        if (pub.tier === "individual_cross_store") rp.solvedCrossStoreIds.push(pub.puzzleId);
        else rp.solvedIndividualIds.push(pub.puzzleId);

        // Phase 2-4B 初期報酬仕様：ゲームP 0P・購入P 0P・地域貢献スコア 0pt・個人の宝クリア記録のみ追加
        g.treasures.individual.push({
          mysteryId: pub.puzzleId,
          puzzleLineageId: pub.puzzleLineageId || pub.puzzleId,
          rewardKey,
          regionId: pub.regionId,
          title: `個人の宝：${pub.title}`,
          source: "published_puzzle",
          achievedAt: now,
        });
        return state;
      });

      if (wasWrong) {
        fail(`答えが違うようです。${wrongHint}`, 400, "wrong_answer");
      }

      return {
        solved: true,
        tier: pub.tier || "individual",
        mysteryId: pub.puzzleId,
        puzzleId: pub.puzzleId,
        puzzleLineageId: pub.puzzleLineageId || pub.puzzleId,
        rewardKey,
        rewardTitle: `個人の宝：${pub.title}`,
        awardedGamePoints: 0,
        awardedPurchasePoints: 0,
        awardedContributionScore: 0,
        adventure: await getAdventureState(repo, uid, { regionId: pub.regionId, unavailableStoreIds }, now, { env }),
      };
    }

    await repo.atomic(userKey(uid), (state) => {
      const g = ensureAdventureState(state);
      const regionSetting = getEffectiveRegionSettingForAdventure(g, def.regionId);
      assertNotTravelBeforeOrInactive(regionSetting, now);
      const rp = ensureRegionProgress(g, def.regionId);
      if (rp.solvedIndividualIds.includes(def.mysteryId) || rp.solvedCrossStoreIds.includes(def.mysteryId)) {
        fail("この謎はすでにクリア済みです。", 409, "already_solved");
      }
      const visitedSet = getVisitedStoreIdSet(g);
      const evalRes = evaluateRequiredGroups(def.requiredGroups, visitedSet, unavailableStoreIds);
      if (!evalRes.allSatisfied) {
        fail("必要な店舗グループへの訪問が未完了です（定休日や休業時は代替店舗をご利用ください）。", 400, "visit_required");
      }
      const ok = def.acceptedAnswers.some((a) => a.replace(/[\s　]/g, "").toLowerCase() === normalized);
      if (!ok) fail(`答えが違うようです。ヒント：${def.hints[0]}`, 400, "wrong_answer");

      if (def.tier === "individual_cross_store") rp.solvedCrossStoreIds.push(def.mysteryId);
      else rp.solvedIndividualIds.push(def.mysteryId);
      g.treasures.individual.push({
        mysteryId: def.mysteryId,
        regionId: def.regionId,
        title: def.rewardTitle,
        achievedAt: now,
      });
      addContributionScore(g, {
        eventKey: `solve:${def.mysteryId}`,
        regionId: def.regionId,
        points: def.contributionScore,
        reason: `個人謎クリア（${def.title}）`,
        now,
      });
      return state;
    });

    return {
      solved: true,
      tier: def.tier,
      mysteryId: def.mysteryId,
      rewardTitle: def.rewardTitle,
      awardedGamePoints: 0,
      adventure: await getAdventureState(repo, uid, { regionId: def.regionId, unavailableStoreIds }, now),
    };
  }

  // B. 第2階層：地域の宝（複数人の共同スロット達成後に解答可能）
  if (tier === "regional") {
    const regionId = resolveRegionMeta(input.regionId || DEFAULT_REGION_ID).regionId;
    const def = REGIONAL_TREASURE_DEFS[regionId];
    if (!def) fail("対象地域の『地域の宝』が見つかりません。", 404);

    const regDoc = await getRegionalDoc(repo, regionId, season.seasonId);
    if (!regDoc.regionalMysteryUnlocked) {
      fail("まだ地域共同ミッションの必要手がかり数が揃っていません。地域の仲間と協力して断片を集めましょう。", 400, "regional_locked");
    }

    await repo.atomic(userKey(uid), (state) => {
      const g = ensureAdventureState(state);
      const regionSetting = getEffectiveRegionSettingForAdventure(g, regionId);
      assertNotTravelBeforeOrInactive(regionSetting, now);
      const rp = ensureRegionProgress(g, regionId);
      if (rp.claimedRegionalTreasures.includes(def.regionKeyCode)) {
        fail("この地域の『地域の宝』はすでに獲得済みです。", 409, "already_solved");
      }
      const ok = def.acceptedAnswers.some((a) => a.replace(/[\s　]/g, "").toLowerCase() === normalized);
      if (!ok) fail(`答えが違うようです。ヒント：${def.hints[0]}`, 400, "wrong_answer");

      rp.claimedRegionalTreasures.push(def.regionKeyCode);
      g.treasures.regional.push({
        regionId,
        regionKeyCode: def.regionKeyCode,
        title: def.rewardTitle,
        achievedAt: now,
      });
      addContributionScore(g, {
        eventKey: `regional_treasure:${regionId}:${season.seasonId}`,
        regionId,
        points: 30,
        reason: `地域の宝達成（${def.title}）`,
        now,
      });
      return state;
    });

    // 地域ドキュメントを達成済みにし、全国ドキュメントへ地域キーを解放
    await repo.atomic(regionTreasureKey(regionId, season.seasonId), (s) => {
      s.regionalTreasureAchieved = true;
      return s;
    });
    await repo.atomic(nationalLegendKey(nationalSeasonId), (s) => {
      const keys = Array.isArray(s.unlockedRegionKeys) ? [...s.unlockedRegionKeys] : [];
      if (!keys.includes(def.regionKeyCode)) keys.push(def.regionKeyCode);
      s.unlockedRegionKeys = keys;
      return s;
    });

    return {
      solved: true,
      tier: "regional",
      regionId,
      regionKeyCode: def.regionKeyCode,
      rewardTitle: def.rewardTitle,
      awardedGamePoints: 0,
      adventure: await getAdventureState(repo, uid, { regionId }, now),
    };
  }

  // C. 第3階層：全国の伝説の宝（複数地域の地域キーが揃って初めて解放）
  if (tier === "national") {
    const natDoc = await getNationalDoc(repo, nationalSeasonId);
    if (!natDoc.finalMysteryUnlocked) {
      fail(
        `まだ複数地域の『地域の宝』が揃っていません（残り必要キー：${natDoc.remainingKeys.join(", ")}）。`,
        400,
        "national_locked"
      );
    }

    await repo.atomic(userKey(uid), (state) => {
      const g = ensureAdventureState(state);
      if (g.treasures.national.some((t) => t.legendId === NATIONAL_LEGEND_DEF.legendId)) {
        fail("『全国の伝説の宝』はすでに獲得済みです。", 409, "already_solved");
      }
      const ok = NATIONAL_LEGEND_DEF.acceptedAnswers.some((a) => a.replace(/[\s　]/g, "").toLowerCase() === normalized);
      if (!ok) fail(`答えが違うようです。ヒント：${NATIONAL_LEGEND_DEF.hints[0]}`, 400, "wrong_answer");

      g.treasures.national.push({
        legendId: NATIONAL_LEGEND_DEF.legendId,
        seasonId: nationalSeasonId,
        title: NATIONAL_LEGEND_DEF.rewardTitle,
        achievedAt: now,
      });
      addContributionScore(g, {
        eventKey: `national_legend:${nationalSeasonId}`,
        regionId: g.activeRegionId || DEFAULT_REGION_ID,
        points: 50,
        reason: `全国の伝説の宝達成（${NATIONAL_LEGEND_DEF.title}）`,
        now,
      });
      return state;
    });

    await repo.atomic(nationalLegendKey(nationalSeasonId), (s) => {
      const arr = Array.isArray(s.achieverUids) ? [...s.achieverUids] : [];
      if (!arr.includes(uid)) arr.push(uid);
      s.achieverUids = arr;
      return s;
    });

    return {
      solved: true,
      tier: "national",
      legendId: NATIONAL_LEGEND_DEF.legendId,
      rewardTitle: NATIONAL_LEGEND_DEF.rewardTitle,
      awardedGamePoints: 0,
      adventure: await getAdventureState(repo, uid, { regionId: input.regionId }, now),
    };
  }

  fail("階層（tier）は individual / regional / national のいずれかを指定してください。", 400);
}

/**
 * 2-2. 段階ヒント解放API（POST /api/member-app/game/adventure/hint）
 * - 公開済み（published）のみ対象。未公開・停止済み・存在しないIDはすべて404（存在漏洩防止）
 * - 訪問条件と旅行前制御をサーバー側で検証
 * - 1ステップずつ解放し、未解放ステップの本文は一切返さない
 */
export async function unlockAdventureHint(repo, uid, input = {}, now = Date.now(), { env = {} } = {}) {
  const puzzleId = typeof input.puzzleId === "string" ? input.puzzleId.trim() : (typeof input.mysteryId === "string" ? input.mysteryId.trim() : "");
  const unavailableStoreIds = Array.isArray(input.unavailableStoreIds) ? input.unavailableStoreIds : [];
  const pub = await findPublishedPuzzleById(repo, puzzleId, input.regionId || "", env);
  if (!pub) fail("対象の謎が見つかりません。", 404, "puzzle_not_found");

  const rawHints = Array.isArray(pub.hints) ? pub.hints : [];
  let unlockedStep = 0;

  await repo.atomic(userKey(uid), (state) => {
    const g = ensureAdventureState(state);
    const regionSetting = getEffectiveRegionSettingForAdventure(g, pub.regionId);
    assertNotTravelBeforeOrInactive(regionSetting, now);

    const reqGroups = Array.isArray(pub.requiredVisit?.requiredGroups) ? pub.requiredVisit.requiredGroups : [];
    const visitedSet = getVisitedStoreIdSet(g);
    const evalRes = evaluateRequiredGroups(reqGroups, visitedSet, unavailableStoreIds);
    if (!evalRes.allSatisfied) {
      fail("対象店舗を訪問してからヒントを利用してください。", 400, "visit_required");
    }

    const attempt = g.puzzleAttempts[pub.puzzleId] || {
      puzzleId: pub.puzzleId,
      puzzleLineageId: pub.puzzleLineageId || pub.puzzleId,
      version: pub.version || 1,
      regionId: pub.regionId,
      attemptsCount: 0,
      wrongCount: 0,
      unlockedHintStep: 0,
      solved: false,
      solvedAt: null,
      lastAttemptAt: null,
    };
    const nextStep = Math.min(rawHints.length, (Number(attempt.unlockedHintStep) || 0) + 1);
    attempt.unlockedHintStep = nextStep;
    attempt.lastAttemptAt = now;
    g.puzzleAttempts[pub.puzzleId] = attempt;
    unlockedStep = nextStep;
    return state;
  });

  const unlockedHints = rawHints
    .map((h, i) => ({ step: Number(h?.step) || i + 1, text: String(h?.text || "") }))
    .filter((h) => h.step <= unlockedStep);

  return {
    puzzleId: pub.puzzleId,
    unlockedHintStep: unlockedStep,
    totalHints: rawHints.length,
    hints: unlockedHints,
  };
}

/**
 * 3. 地域共同ミッションへの手がかり断片提出（POST /game/adventure/contribute-region）
 * - 1会員1スロット1回限り（二重提出409拒否）
 * - 旅行前（before）は拒否、対象区分の実店舗訪問が必須
 */
export async function contributeRegionalSlot(repo, uid, input = {}, now = Date.now()) {
  const regionId = resolveRegionMeta(input.regionId || DEFAULT_REGION_ID).regionId;
  const slotId = typeof input.slotId === "string" ? input.slotId.trim() : "";
  const def = REGIONAL_TREASURE_DEFS[regionId];
  if (!def) fail("対象地域の共同ミッションが見つかりません。", 404);
  const slotDef = def.slots.find((s) => s.slotId === slotId);
  if (!slotDef) fail("対象の手がかり提出枠が見つかりません。", 404);

  const season = getCurrentSeason(now, "nasu");
  let contributorMode = "local";

  await repo.atomic(userKey(uid), (state) => {
    const g = ensureAdventureState(state);
    const regionSetting = getEffectiveRegionSettingForAdventure(g, regionId);
    assertNotTravelBeforeOrInactive(regionSetting, now);
    contributorMode = regionSetting.mode === "travel" ? "travel" : "local";

    const rp = ensureRegionProgress(g, regionId);
    const slotKey = `${season.seasonId}:${slotDef.slotId}`;
    if (rp.submittedRegionalSlots.includes(slotKey)) {
      fail("この手がかり提出枠はすでに提出済みです（1会員1回限り）。", 409, "already_contributed");
    }

    const panelCount = (g.collectedCharacters || []).length;
    const referralCount = new Set([
      ...(g.referralVisits || []).map((v) => v.storeId),
      ...(g.collectedDiscoveryCards || []).map((v) => v.storeId),
    ]).size;
    if (slotDef.requiredStoreType === "panel" && panelCount < 1) {
      fail("設置店に1店舗以上訪問してから手がかりを提出してください。", 400, "visit_required");
    }
    if (slotDef.requiredStoreType === "referral" && referralCount < 1) {
      fail("紹介店に1店舗以上訪問してから手がかりを提出してください。", 400, "visit_required");
    }
    if (slotDef.requiredStoreType === "any" && panelCount + referralCount < 1) {
      fail("参加登録店舗に1店舗以上訪問してから手がかりを提出してください。", 400, "visit_required");
    }

    rp.submittedRegionalSlots.push(slotKey);
    rp.submittedSlotHistory.push({ slotKey, slotId: slotDef.slotId, submittedAt: now });
    addContributionScore(g, {
      eventKey: `region_slot:${regionId}:${slotKey}`,
      regionId,
      points: REGIONAL_SLOT_CONTRIBUTION_SCORE,
      reason: `地域共同ミッション提出（${def.regionName}：${slotDef.label}）`,
      now,
    });
    return state;
  });

  await repo.atomic(regionTreasureKey(regionId, season.seasonId), (s) => {
    if (!s.slots) s.slots = {};
    if (!s.slots[slotDef.slotId]) s.slots[slotDef.slotId] = { count: 0, uids: [] };
    if (!s.slots[slotDef.slotId].uids.includes(uid)) {
      s.slots[slotDef.slotId].uids.push(uid);
      s.slots[slotDef.slotId].count = s.slots[slotDef.slotId].uids.length;
    }
    if (contributorMode === "travel") s.travelContributions = (Number(s.travelContributions) || 0) + 1;
    else s.localContributions = (Number(s.localContributions) || 0) + 1;
    const cUids = Array.isArray(s.contributorUids) ? [...s.contributorUids] : [];
    if (!cUids.includes(uid)) cUids.push(uid);
    s.contributorUids = cUids;
    return s;
  });

  const regDoc = await getRegionalDoc(repo, regionId, season.seasonId);
  return {
    contributed: true,
    regionId,
    slotId: slotDef.slotId,
    regionalMysteryUnlocked: regDoc.regionalMysteryUnlocked,
    awardedGamePoints: 0,
    adventure: await getAdventureState(repo, uid, { regionId }, now),
  };
}

/**
 * 4. 人から人への紹介コード登録（POST /game/adventure/referral-bind）
 * - 登録だけでは未成立（報酬0・隠し手がかり未解放・地域貢献スコア0）
 * - 自己紹介禁止・生涯1回限り・相互ループ禁止・同一端末重複検知
 */
export async function bindPersonReferralCode(repo, uid, input = {}, now = Date.now()) {
  const code = typeof input.inviteCode === "string" ? input.inviteCode.trim().toUpperCase() : "";
  const deviceFingerprint = typeof input.deviceFingerprint === "string" ? input.deviceFingerprint.trim() : "";
  const fpHash = deviceFingerprint ? hashShort(deviceFingerprint) : "";
  if (!code || !/^NASU-[A-Z0-9]{6}$/.test(code)) {
    fail("有効な紹介コード（例：NASU-XXXXXX）を入力してください。", 400, "invalid_invite_code");
  }
  const myCode = inviteCodeForUid(uid);
  if (code === myCode) {
    fail("ご自身の紹介コードは登録できません（自己紹介禁止）。", 400, "self_referral_not_allowed");
  }

  // 紹介コード逆引き（紹介者UID特定）
  const codeDoc = await repo.get(`game/invite_codes/${code}`).catch(() => null);
  if (!codeDoc?.uid) {
    fail("指定された紹介コードが見つかりません。", 404, "invite_code_not_found");
  }
  if (codeDoc.uid === uid) {
    fail("ご自身の紹介コードは登録できません（自己紹介禁止）。", 400, "self_referral_not_allowed");
  }
  if (fpHash && codeDoc.deviceFingerprintHash && fpHash === codeDoc.deviceFingerprintHash) {
    fail("同一端末からの連続紹介登録は不正防止のため制限されています。", 400, "suspicious_duplicate_device");
  }

  // 相互紹介ループチェック（紹介者がすでに自分を親として登録していないか）
  const referrerState = (await repo.get(userKey(codeDoc.uid)).catch(() => null)) || {};
  if (referrerState.game?.referralConnections?.invitedByUid === uid) {
    fail("相互紹介ループは不正防止のため登録できません。", 400, "mutual_referral_not_allowed");
  }

  await repo.atomic(userKey(uid), (state) => {
    const g = ensureAdventureState(state);
    if (g.referralConnections.invitedByUid || g.referralConnections.invitedByCode) {
      fail("紹介コードは1会員につき生涯1回のみ登録できます。", 409, "referral_already_bound");
    }
    g.referralConnections.invitedByUid = codeDoc.uid;
    g.referralConnections.invitedByCode = code;
    g.invitedByCode = code;
    if (fpHash) g.referralConnections.deviceFingerprintHash = fpHash;
    return state;
  });

  return {
    bound: true,
    invitedByCode: code,
    completed: false,
    note: "紹介コードを登録しました。参加登録店舗へ初回チェックインすると紹介縁が成立し、隠し手がかりが解放されます（ゲームポイントは付与されません）。",
  };
}

/**
 * 紹介者自身の招待コードを発行・逆引きインデックスへ登録する（GET /game/adventure/my-invite-code）
 */
export async function issueMyInviteCode(repo, uid, input = {}, now = Date.now()) {
  const code = inviteCodeForUid(uid);
  const deviceFingerprint = typeof input.deviceFingerprint === "string" ? input.deviceFingerprint.trim() : "";
  const fpHash = deviceFingerprint ? hashShort(deviceFingerprint) : "";
  await repo.atomic(`game/invite_codes/${code}`, (s) => {
    s.code = code;
    s.uid = uid;
    if (fpHash && !s.deviceFingerprintHash) s.deviceFingerprintHash = fpHash;
    s.updatedAt = now;
    return s;
  });
  return { inviteCode: code };
}

/**
 * 5. 被紹介者の実店舗初回チェックイン時に呼ばれる「人から人への紹介縁成立」フック
 * - ゲームポイント付与なし（0P）
 * - 成立報酬：隠し手がかり解放 ＋ 地域貢献スコア分離加算（月間上限10件）＋ 成立履歴
 * - 二重成立完全防止
 */
export async function triggerPersonReferralOnFirstVisit(repo, refereeUid, storeId, municipality = "", now = Date.now()) {
  if (!refereeUid || !storeId) return { completed: false };
  const regionId = mapMunicipalityToRegionId(municipality);
  const ym = jstDay(now).slice(0, 7);
  let referrerUid = null;
  let shouldComplete = false;

  await repo.atomic(userKey(refereeUid), (state) => {
    const g = ensureAdventureState(state);
    const rc = g.referralConnections;
    if (!rc.invitedByUid || rc.completedAsReferee) return state;
    if (rc.invitedByUid === refereeUid) return state;
    rc.completedAsReferee = true;
    rc.completedAt = now;
    rc.firstVisitStoreId = storeId;
    referrerUid = rc.invitedByUid;
    shouldComplete = true;

    const clueId = `hidden_ref_referee_${hashShort(`${referrerUid}:${refereeUid}`)}`;
    if (!g.hiddenClues.some((c) => c.clueId === clueId)) {
      g.hiddenClues.push({
        clueId,
        type: "person_referral",
        title: "人から人へのご縁・隠し手がかり",
        text: "紹介してくれた仲間との縁が結ばれ、新たな隠し手がかりが開いた！",
        unlockedAt: now,
      });
    }
    addContributionScore(g, {
      eventKey: `person_referral_referee:${refereeUid}`,
      regionId,
      points: PERSON_REFERRAL_CONTRIBUTION_SCORE,
      reason: "紹介縁成立（被紹介者・初回実店舗訪問）",
      now,
    });
    return state;
  });

  if (!shouldComplete || !referrerUid) return { completed: false };

  // 紹介者側への反映（ゲームP付与なし・月間スコア上限あり・二重成立防止）
  const refereeHash = hashShort(refereeUid);
  await repo.atomic(userKey(referrerUid), (state) => {
    const g = ensureAdventureState(state);
    const rc = g.referralConnections;
    if (rc.completedReferrals.some((r) => r.refereeUidHash === refereeHash)) return state;

    const clueId = `hidden_ref_referrer_${refereeHash}`;
    rc.completedReferrals.push({
      refereeUidHash: refereeHash,
      storeId,
      regionId,
      clueUnlockedId: clueId,
      completedAt: now,
    });
    if (!g.hiddenClues.some((c) => c.clueId === clueId)) {
      g.hiddenClues.push({
        clueId,
        type: "person_referral",
        title: "仲間を導いたご縁・隠し手がかり",
        text: "紹介した仲間が実際に店舗を訪問し、新たな隠し手がかりが解放された！",
        unlockedAt: now,
      });
    }
    // 月間スコア反映上限チェック（11件目以降は履歴のみ記録しスコア非加算）
    if (rc.monthlyScoreCount.ym !== ym) {
      rc.monthlyScoreCount = { ym, count: 0 };
    }
    if (rc.monthlyScoreCount.count < PERSON_REFERRAL_MONTHLY_SCORE_CAP) {
      rc.monthlyScoreCount.count += 1;
      addContributionScore(g, {
        eventKey: `person_referral_referrer:${referrerUid}:${refereeHash}`,
        regionId,
        points: PERSON_REFERRAL_CONTRIBUTION_SCORE,
        reason: "紹介縁成立（紹介者・被紹介者の初回実店舗訪問）",
        now,
      });
    }
    return state;
  });

  return { completed: true, referrerUid, awardedGamePoints: 0 };
}

/**
 * 6. 店舗から店舗への紹介候補取得（GET /game/adventure/store-relays）
 * - 参加登録済みの設置店・紹介店のみ対象（外部協賛ゼロ・休業店舗除外）
 */
export async function getStoreRelayRecommendations(repo, uid, input = {}, now = Date.now()) {
  const fromStoreId = typeof input.fromStoreId === "string" ? input.fromStoreId.trim() : "";
  const fromStore = ALL_REGISTERED_STORE_MAP.get(fromStoreId);
  if (!fromStore) fail("紹介元の参加登録店舗が見つかりません。", 404, "store_not_found");

  const unavailableSet = new Set(Array.isArray(input.unavailableStoreIds) ? input.unavailableStoreIds : []);
  const userState = uid ? (await repo.get(userKey(uid))) || {} : {};
  const visitedSet = getVisitedStoreIdSet(userState.game || {});

  // 設置店→紹介店、紹介店→設置店を優先しつつ、営業中・未訪問の参加登録店舗を最大2件選出
  const preferredType = fromStore.storeType === "panel" ? "referral" : "panel";
  const candidates = Array.from(ALL_REGISTERED_STORE_MAP.values())
    .filter((s) => s.storeId !== fromStoreId && !s.isMobileStore && !unavailableSet.has(s.storeId))
    .sort((a, b) => {
      const aUnvisited = visitedSet.has(a.storeId) ? 1 : 0;
      const bUnvisited = visitedSet.has(b.storeId) ? 1 : 0;
      if (aUnvisited !== bUnvisited) return aUnvisited - bUnvisited;
      const aPref = a.storeType === preferredType ? 0 : 1;
      const bPref = b.storeType === preferredType ? 0 : 1;
      return aPref - bPref;
    })
    .slice(0, 2);

  return {
    fromStore,
    recommendedStores: candidates,
    awardedGamePoints: 0,
    note: "紹介先店舗を訪問すると『店舗から店舗への紹介縁』が成立し、隠し手がかりと地域貢献スコアが解放されます（ゲームポイントは付与されません）。",
  };
}

/**
 * 7. 店舗から店舗への紹介縁成立（POST /game/adventure/store-relay）
 * - 両店舗が参加登録済み・両方実訪問済み・旅行前でないことを検証
 * - ゲームP付与なし・二重成立409拒否・隠し手がかり解放＋地域貢献スコア分離加算
 */
export async function completeStoreRelay(repo, uid, input = {}, now = Date.now()) {
  const fromStoreId = typeof input.fromStoreId === "string" ? input.fromStoreId.trim() : "";
  const toStoreId = typeof input.toStoreId === "string" ? input.toStoreId.trim() : "";
  if (!fromStoreId || !toStoreId || fromStoreId === toStoreId) {
    fail("異なる2つの参加登録店舗を指定してください。", 400, "invalid_relay_pair");
  }
  const fromStore = ALL_REGISTERED_STORE_MAP.get(fromStoreId);
  const toStore = ALL_REGISTERED_STORE_MAP.get(toStoreId);
  if (!fromStore || !toStore) {
    fail("参加登録済みの設置店・紹介店のみ店舗間紹介縁の対象です。", 404, "store_not_found");
  }

  const regionId = toStore.regionId || fromStore.regionId || DEFAULT_REGION_ID;
  const relayKey = `${fromStoreId}->${toStoreId}`;

  await repo.atomic(userKey(uid), (state) => {
    const g = ensureAdventureState(state);
    const regionSetting = getEffectiveRegionSettingForAdventure(g, regionId);
    assertNotTravelBeforeOrInactive(regionSetting, now);
    const visitedSet = getVisitedStoreIdSet(g);
    if (!visitedSet.has(fromStoreId) || !visitedSet.has(toStoreId)) {
      fail("紹介元・紹介先の両店舗を実際に訪問してから紹介縁を成立させてください。", 400, "visit_required");
    }
    const rp = ensureRegionProgress(g, regionId);
    if (rp.storeRelayHistory.some((r) => r.relayKey === relayKey)) {
      fail("この店舗間紹介縁はすでに成立済みです。", 409, "already_completed_relay");
    }

    const clueId = `hidden_relay_${hashShort(relayKey)}`;
    rp.storeRelayHistory.push({
      relayKey,
      fromStoreId,
      fromStoreName: fromStore.storeName,
      toStoreId,
      toStoreName: toStore.storeName,
      clueUnlockedId: clueId,
      completedAt: now,
    });
    if (!g.hiddenClues.some((c) => c.clueId === clueId)) {
      g.hiddenClues.push({
        clueId,
        type: "store_relay",
        title: `店舗間ご縁リレー（${fromStore.storeName} → ${toStore.storeName}）`,
        text: `${fromStore.storeName}から${toStore.storeName}へご縁がつながり、隠し手がかりが解放された！`,
        unlockedAt: now,
      });
    }
    addContributionScore(g, {
      eventKey: `store_relay:${relayKey}`,
      regionId,
      points: STORE_RELAY_CONTRIBUTION_SCORE,
      reason: `店舗間紹介縁成立（${fromStore.storeName} → ${toStore.storeName}）`,
      now,
    });
    return state;
  });

  return {
    completed: true,
    relayKey,
    fromStore,
    toStore,
    awardedGamePoints: 0,
    adventure: await getAdventureState(repo, uid, { regionId }, now),
  };
}
