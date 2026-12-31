/**
 * 縁musubi Phase 2-3：4部門ランキング集計エンジン (member_service/rankings.mjs)
 * - 4部門：adventure（冒険進行）/ collection（キャラ収集）/ contribution（地域貢献）/ national（全国協力）
 * - 分類：地域別・地元モード・旅行モード・全国・月間（YYYY-MM JST）・年間（YYYY JST）・累計（all）
 * - 複数地域独立参加（他地域の設定・実績を上書きしない）
 * - 二重計上防止（会員の実績ログから決定論的に冪等再計算）
 * - 厳守事項：
 *   ・ゲームポイント残高・購入ポイント残高は一切評価に使用しない
 *   ・紹介店訪問をキャラクター収集ランキングに含めない
 *   ・地域貢献スコアは Phase 2-1 の contributionLedger（交換/換金不可）のみを使用
 *   ・既存の collectedCharacters / game/leaderboard/nasu は削除・改変しない
 */

import { jstDay } from "./domain.mjs";
import { userKey } from "./store.mjs";
import {
  DEFAULT_REGION_ID,
  REGION_CATALOG,
  REGISTERED_PANEL_STORES,
  computeStoreLoyalty,
  resolveRegionMeta,
} from "./game.mjs";
import { mapMunicipalityToRegionId } from "./adventure.mjs";

export const RANKING_CATEGORIES = {
  adventure: {
    id: "adventure",
    label: "🧭 冒険進行",
    ruleLabel: "個人の宝・地域の宝・全国の伝説の宝の進行実績（個人謎30pt／店舗間謎50pt／地域の宝100pt／全国の宝200pt／既存章40pt）※ポイントは対象外",
  },
  collection: {
    id: "collection",
    label: "🎴 キャラ収集",
    ruleLabel: "設置店キャラクターのユニーク獲得数・収集達成率・常連ランク ※紹介店訪問・ポイントは対象外",
  },
  contribution: {
    id: "contribution",
    label: "🤝 地域貢献",
    ruleLabel: "地域貢献スコア（紹介縁・地域共同協力・謎解き貢献）※ゲームP・購入Pとは別管理・交換不可",
  },
  national: {
    id: "national",
    label: "💎 全国協力",
    ruleLabel: "地域共同スロット提出30pt／地域の宝100pt／全国の宝250pt／複数地域協力ボーナス50pt ※ゲームP保有数は対象外",
  },
};

function jstYm(ts) {
  return jstDay(ts).slice(0, 7); // YYYY-MM
}

function jstYear(ts) {
  return jstDay(ts).slice(0, 4); // YYYY
}

function inPeriod(ts, periodType, periodKey) {
  if (periodType === "all" || periodKey === "all") return true;
  if (!Number.isFinite(Number(ts)) || Number(ts) <= 0) return false;
  if (periodType === "monthly") return jstYm(Number(ts)) === periodKey;
  if (periodType === "annual") return jstYear(Number(ts)) === periodKey;
  return true;
}

function getPanelStoresForRegion(regionId) {
  if (!regionId || regionId === "national") return REGISTERED_PANEL_STORES;
  const list = REGISTERED_PANEL_STORES.filter(
    (s) => !s.isMobileStore && mapMunicipalityToRegionId(s.municipality) === regionId
  );
  return list.length ? list : REGISTERED_PANEL_STORES.filter((s) => !s.isMobileStore);
}

/**
 * 会員の確定実績ログから、指定スコープ（地域ID or "national"）・指定期間（monthly/annual/all）の
 * 4部門スコアを決定論的（冪等・二重計上ゼロ）に算出する
 */
export function computeMemberMetrics(state = {}, { scope = "region", regionId = DEFAULT_REGION_ID, periodType = "all", periodKey = "all" } = {}) {
  const g = state?.game || {};
  const isNational = scope === "national";
  const targetRegionId = isNational ? "national" : resolveRegionMeta(regionId).regionId;

  // --- 1. 冒険進行（案A：3階層ウェイト重視・ポイント不使用） ---
  const solvedIndSet = new Set();
  const solvedCrossSet = new Set();
  const regionalTreasureSet = new Set();
  const nationalTreasureSet = new Set();
  const legacyChapterSet = new Set();

  // タイムスタンプ付き履歴（Phase 2-3以降）＋ Phase 2-1 の treasures.individual
  for (const t of g.treasures?.individual || []) {
    if (!t?.mysteryId) continue;
    if (!isNational && t.regionId && t.regionId !== targetRegionId) continue;
    if (!inPeriod(t.achievedAt, periodType, periodKey)) continue;
    const rp = g.regionProgress?.[t.regionId || targetRegionId];
    const isCross = Boolean(rp?.solvedCrossStoreIds?.includes(t.mysteryId)) || String(t.mysteryId).startsWith("cross_");
    if (isCross) solvedCrossSet.add(`${t.regionId || targetRegionId}:${t.mysteryId}`);
    else solvedIndSet.add(`${t.regionId || targetRegionId}:${t.mysteryId}`);
  }
  // 累計（all）時は treasures 以外の regionProgress 直接配列も取りこぼしなく反映
  if (periodType === "all" || periodKey === "all") {
    for (const [rid, rp] of Object.entries(g.regionProgress || {})) {
      if (!isNational && rid !== targetRegionId) continue;
      for (const mid of rp?.solvedIndividualIds || []) solvedIndSet.add(`${rid}:${mid}`);
      for (const mid of rp?.solvedCrossStoreIds || []) solvedCrossSet.add(`${rid}:${mid}`);
    }
    // 既存の那須ストーリー章（日時なし過去実績は累計へ必ず反映）
    if (isNational || targetRegionId === DEFAULT_REGION_ID) {
      for (const chId of g.solvedChapters || []) legacyChapterSet.add(chId);
    }
  }
  for (const rt of g.treasures?.regional || []) {
    if (!rt?.regionKeyCode) continue;
    if (!isNational && rt.regionId && rt.regionId !== targetRegionId) continue;
    if (!inPeriod(rt.achievedAt, periodType, periodKey)) continue;
    regionalTreasureSet.add(`${rt.regionId || ""}:${rt.regionKeyCode}`);
  }
  for (const nt of g.treasures?.national || []) {
    if (!nt?.legendId) continue;
    if (!inPeriod(nt.achievedAt, periodType, periodKey)) continue;
    nationalTreasureSet.add(`${nt.seasonId || ""}:${nt.legendId}`);
  }

  const adventureScore =
    solvedIndSet.size * 30 +
    solvedCrossSet.size * 50 +
    regionalTreasureSet.size * 100 +
    (isNational ? nationalTreasureSet.size * 200 : 0) +
    legacyChapterSet.size * 40;

  // --- 2. キャラクター収集（案A：設置店キャラクターのみ・紹介店は完全除外・既存データ無変更） ---
  const uniquePanelCharMap = new Map();
  for (const c of g.collectedCharacters || []) {
    if (!c?.storeId) continue;
    const stRegion = mapMunicipalityToRegionId(c.municipality || "");
    if (!isNational && stRegion !== targetRegionId) continue;
    if (!inPeriod(c.firstMetAt, periodType, periodKey)) continue;
    if (!uniquePanelCharMap.has(c.storeId)) {
      uniquePanelCharMap.set(c.storeId, c);
    }
  }
  const panelDenominator = Math.max(1, getPanelStoresForRegion(targetRegionId).length);
  const collectionCount = uniquePanelCharMap.size;
  const collectionRate = Math.min(100, Math.round((collectionCount / panelDenominator) * 100));
  let loyaltyCount = 0;
  let totalPanelEncounters = 0;
  for (const c of uniquePanelCharMap.values()) {
    const mc = Math.max(1, Number(c.metCount) || 1);
    totalPanelEncounters += mc;
    const lo = computeStoreLoyalty(mc);
    if (lo.tier === "bronze" || lo.tier === "silver" || lo.tier === "gold") loyaltyCount += 1;
  }

  // --- 3. 地域貢献（案A：Phase 2-1 contributionLedger のみ・eventKey重複排除・ポイント完全分離） ---
  const seenEventKeys = new Set();
  let contributionScore = 0;
  let contributionEvents = 0;
  for (const entry of g.contributionLedger || []) {
    if (!entry || entry.voided) continue;
    if (!entry.eventKey || seenEventKeys.has(entry.eventKey)) continue;
    if (!isNational && entry.regionId && entry.regionId !== targetRegionId) continue;
    if (!inPeriod(entry.createdAt, periodType, periodKey)) continue;
    seenEventKeys.add(entry.eventKey);
    contributionScore += Number(entry.points) || 0;
    contributionEvents += 1;
  }

  // --- 4. 全国協力（案A：複数地域横断協力スコア・ゲームP保有数は絶対に使用しない） ---
  const submittedSlotsSet = new Set();
  const activeRegionsSet = new Set();
  for (const [rid, rp] of Object.entries(g.regionProgress || {})) {
    if (!isNational && rid !== targetRegionId) continue;
    const hist = Array.isArray(rp?.submittedSlotHistory) ? rp.submittedSlotHistory : [];
    if (hist.length > 0) {
      for (const h of hist) {
        if (!h?.slotKey) continue;
        if (!inPeriod(h.submittedAt, periodType, periodKey)) continue;
        submittedSlotsSet.add(`${rid}:${h.slotKey}`);
        activeRegionsSet.add(rid);
      }
    } else if (periodType === "all" || periodKey === "all") {
      for (const sk of rp?.submittedRegionalSlots || []) {
        submittedSlotsSet.add(`${rid}:${sk}`);
        activeRegionsSet.add(rid);
      }
    }
    // 謎クリアや地域の宝達成がある地域も活動地域として数える
    if (
      (periodType === "all" || periodKey === "all") &&
      ((rp?.solvedIndividualIds || []).length > 0 || (rp?.solvedCrossStoreIds || []).length > 0 || (rp?.claimedRegionalTreasures || []).length > 0)
    ) {
      activeRegionsSet.add(rid);
    }
  }
  for (const rt of g.treasures?.regional || []) {
    if (rt?.regionId && inPeriod(rt.achievedAt, periodType, periodKey)) {
      if (isNational || rt.regionId === targetRegionId) activeRegionsSet.add(rt.regionId);
    }
  }
  const multiRegionBonusRegions = isNational ? Math.max(0, activeRegionsSet.size - 1) : 0;
  const nationalScore =
    submittedSlotsSet.size * 30 +
    regionalTreasureSet.size * 100 +
    nationalTreasureSet.size * 250 +
    multiRegionBonusRegions * 50;

  return {
    adventureScore,
    collectionCount,
    collectionRate,
    loyaltyCount,
    totalPanelEncounters,
    contributionScore,
    contributionEvents,
    nationalScore,
    details: {
      individualSolved: solvedIndSet.size,
      crossStoreSolved: solvedCrossSet.size,
      regionalTreasures: regionalTreasureSet.size,
      nationalTreasures: nationalTreasureSet.size,
      legacyChapters: legacyChapterSet.size,
      submittedSlots: submittedSlotsSet.size,
      activeRegionsCount: activeRegionsSet.size,
    },
  };
}

function sortEntries(entries = [], category = "adventure") {
  const list = [...entries];
  if (category === "collection") {
    return list
      .filter((r) => (r.collectionCount || 0) > 0)
      .sort(
        (a, b) =>
          (b.collectionCount || 0) - (a.collectionCount || 0) ||
          (b.collectionRate || 0) - (a.collectionRate || 0) ||
          (b.loyaltyCount || 0) - (a.loyaltyCount || 0) ||
          (b.totalPanelEncounters || 0) - (a.totalPanelEncounters || 0) ||
          (a.updatedAt || 0) - (b.updatedAt || 0)
      );
  }
  if (category === "contribution") {
    return list
      .filter((r) => (r.contributionScore || 0) > 0)
      .sort((a, b) => (b.contributionScore || 0) - (a.contributionScore || 0) || (b.contributionEvents || 0) - (a.contributionEvents || 0));
  }
  if (category === "national") {
    return list
      .filter((r) => (r.nationalScore || 0) > 0)
      .sort(
        (a, b) =>
          (b.nationalScore || 0) - (a.nationalScore || 0) ||
          (b.details?.nationalTreasures || 0) - (a.details?.nationalTreasures || 0) ||
          (b.details?.regionalTreasures || 0) - (a.details?.regionalTreasures || 0)
      );
  }
  return list
    .filter((r) => (r.adventureScore || 0) > 0)
    .sort(
      (a, b) =>
        (b.adventureScore || 0) - (a.adventureScore || 0) ||
        (b.details?.nationalTreasures || 0) - (a.details?.nationalTreasures || 0) ||
        (b.details?.regionalTreasures || 0) - (a.details?.regionalTreasures || 0)
    );
}

function boardKey({ scope, regionId, periodKey }) {
  if (scope === "national") return `game/rankings/national/${periodKey}`;
  return `game/rankings/region/${resolveRegionMeta(regionId).regionId}/${periodKey}`;
}

/**
 * 会員が参加している全地域の「当月・当年・累計」ボード＋「全国」ボードを冪等に同期更新する
 * ※他地域の設定や過去確定月のアーカイブは一切上書き・削除しない
 */
export async function syncMemberRankings(repo, uid, now = Date.now()) {
  if (!uid) return;
  const state = (await repo.get(userKey(uid))) || {};
  const g = state.game || {};
  const nickname = state?.profile?.nickname || state?.memberId || "縁musubi冒険者";
  const teamName = g.teamName || "";

  const currentYm = jstYm(now);
  const currentYear = jstYear(now);
  const periods = [
    { periodType: "monthly", periodKey: currentYm },
    { periodType: "annual", periodKey: currentYear },
    { periodType: "all", periodKey: "all" },
  ];

  // 会員が関係する地域一覧を収集（regionSettings + regionProgress + 訪問済み設置店の地域）
  const regionIdSet = new Set();
  for (const rid of Object.keys(g.regionSettings || {})) regionIdSet.add(resolveRegionMeta(rid).regionId);
  for (const rid of Object.keys(g.regionProgress || {})) regionIdSet.add(resolveRegionMeta(rid).regionId);
  for (const c of g.collectedCharacters || []) {
    if (c?.municipality) regionIdSet.add(mapMunicipalityToRegionId(c.municipality));
  }
  for (const e of g.contributionLedger || []) {
    if (e?.regionId) regionIdSet.add(resolveRegionMeta(e.regionId).regionId);
  }
  if (regionIdSet.size === 0) regionIdSet.add(DEFAULT_REGION_ID);

  // 全国モード判定（複数地域のうち1つでも旅行があるか・地元があるか保持）
  const allModes = Object.values(g.regionSettings || {}).map((r) => r.mode);
  const hasLocal = allModes.includes("local") || (allModes.length === 0 && (g.mode || "local") === "local");
  const hasTravel = allModes.includes("travel") || (allModes.length === 0 && g.mode === "travel");

  const tasks = [];

  // 1. 地域別ボード更新（各地域ごとに独立管理・GPSではなく会員設定の regionSettings[rid].mode を使用）
  for (const rid of regionIdSet) {
    const regionMode =
      g.regionSettings?.[rid]?.mode === "travel"
        ? "travel"
        : g.regionSettings?.[rid]?.mode === "local"
        ? "local"
        : g.activeRegionId === rid && g.mode === "travel"
        ? "travel"
        : "local";

    for (const p of periods) {
      const metrics = computeMemberMetrics(state, { scope: "region", regionId: rid, periodType: p.periodType, periodKey: p.periodKey });
      const key = boardKey({ scope: "region", regionId: rid, periodKey: p.periodKey });
      tasks.push(
        repo.atomic(key, (doc) => {
          doc.scope = "region";
          doc.regionId = rid;
          doc.periodType = p.periodType;
          doc.periodKey = p.periodKey;
          doc.updatedAt = now;
          if (!doc.entries || typeof doc.entries !== "object") doc.entries = {};
          doc.entries[uid] = {
            uid,
            nickname,
            mode: regionMode,
            teamName,
            ...metrics,
            updatedAt: now,
          };
          return doc;
        })
      );
    }
  }

  // 2. 全国ボード更新
  for (const p of periods) {
    const metrics = computeMemberMetrics(state, { scope: "national", periodType: p.periodType, periodKey: p.periodKey });
    const key = boardKey({ scope: "national", periodKey: p.periodKey });
    tasks.push(
      repo.atomic(key, (doc) => {
        doc.scope = "national";
        doc.regionId = "national";
        doc.periodType = p.periodType;
        doc.periodKey = p.periodKey;
        doc.updatedAt = now;
        if (!doc.entries || typeof doc.entries !== "object") doc.entries = {};
        doc.entries[uid] = {
          uid,
          nickname,
          mode: hasLocal && !hasTravel ? "local" : hasTravel && !hasLocal ? "travel" : "both",
          hasLocal,
          hasTravel,
          teamName,
          ...metrics,
          updatedAt: now,
        };
        return doc;
      })
    );
  }

  // 3. 期間アーカイブインデックス登録
  tasks.push(
    repo.atomic("game/rankings/index", (idx) => {
      const months = new Set(Array.isArray(idx.monthly) ? idx.monthly : []);
      const years = new Set(Array.isArray(idx.annual) ? idx.annual : []);
      months.add(currentYm);
      years.add(currentYear);
      idx.monthly = Array.from(months).sort().reverse().slice(0, 36);
      idx.annual = Array.from(years).sort().reverse().slice(0, 10);
      idx.updatedAt = now;
      return idx;
    })
  );

  await Promise.all(tasks);
}

/**
 * 4部門ランキング取得（GET /api/member-app/game/rankings）
 */
export async function getRankings(repo, uid = null, query = {}, now = Date.now()) {
  const category = RANKING_CATEGORIES[query.category] ? query.category : "adventure";
  const scope = query.scope === "national" ? "national" : "region";
  const regionId = scope === "national" ? "national" : resolveRegionMeta(query.regionId || DEFAULT_REGION_ID).regionId;
  const modeFilter = ["all", "local", "travel"].includes(query.mode) ? query.mode : "all";
  const periodType = ["monthly", "annual", "all"].includes(query.periodType) ? query.periodType : "monthly";
  const currentYm = jstYm(now);
  const currentYear = jstYear(now);
  const defaultPeriodKey = periodType === "monthly" ? currentYm : periodType === "annual" ? currentYear : "all";
  const periodKey =
    typeof query.periodKey === "string" && query.periodKey.trim()
      ? query.periodKey.trim()
      : defaultPeriodKey;

  const key = boardKey({ scope, regionId, periodKey });
  const [board, idx] = await Promise.all([
    repo.get(key).catch(() => null),
    repo.get("game/rankings/index").catch(() => null),
  ]);

  const rawEntries = board?.entries && typeof board.entries === "object" ? Object.values(board.entries) : [];
  const filtered = rawEntries.filter((row) => {
    if (modeFilter === "all") return true;
    if (scope === "national") {
      if (modeFilter === "local") return row.hasLocal === true || row.mode === "local" || row.mode === "both";
      if (modeFilter === "travel") return row.hasTravel === true || row.mode === "travel" || row.mode === "both";
    }
    return row.mode === modeFilter;
  });

  const sorted = sortEntries(filtered, category).map((row, i) => ({
    rank: i + 1,
    ...row,
  }));

  const myRow = uid ? sorted.find((r) => r.uid === uid) || null : null;
  const monthlyPeriods = Array.isArray(idx?.monthly) && idx.monthly.length ? idx.monthly : [currentYm];
  const annualPeriods = Array.isArray(idx?.annual) && idx.annual.length ? idx.annual : [currentYear];

  return {
    category,
    categoryMeta: RANKING_CATEGORIES[category],
    scope,
    regionId,
    regionName: scope === "national" ? "全国" : resolveRegionMeta(regionId).regionName,
    mode: modeFilter,
    periodType,
    periodKey,
    availablePeriods: periodType === "monthly" ? monthlyPeriods : periodType === "annual" ? annualPeriods : ["all"],
    availableRegions: REGION_CATALOG,
    totalParticipants: sorted.length,
    entries: sorted.slice(0, 50),
    myRank: myRow,
    rulesNote: "※ゲームポイント・購入ポイントはランキング評価に使用しません。地域貢献スコアは交換・換金不可のランキング評価専用です。",
  };
}
