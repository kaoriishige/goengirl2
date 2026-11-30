// ============================================================================
// 半期24本＋24本 設計図ビルダー & strategy.slots ⇔ genre_id 厳格連動 (Phase 2)
// ・現行 partner-annual-plans.mjs の不整合 No.1（slots が設計図へ未連携）を解消
// ・前半24本（1〜6月）-> 6軸重複回避リスト渡し -> 後半24本（7〜12月）を厳格バインド
// ============================================================================

import { DEFAULT_PRODUCTION_SPEC_ID } from "./constants.mjs";

const HALF_YEAR_MONTHS = Object.freeze({
  first: [1, 2, 3, 4, 5, 6],
  second: [7, 8, 9, 10, 11, 12]
});

/**
 * strategy.slots（または strategy.genres）を配分エンジン入力形式へ正規化する
 */
export function extractStrategyGenres(strategy = {}) {
  const raw = Array.isArray(strategy?.genres) && strategy.genres.length > 0
    ? strategy.genres
    : (Array.isArray(strategy?.slots) ? strategy.slots : []);

  if (raw.length === 0) return [];

  const evenRatio = Number((100 / raw.length).toFixed(2));
  return raw.map((g, idx) => ({
    genre_id: String(g.genre_id || `g${idx + 1}`).trim(),
    name: String(g.name || g.tag || `ジャンル${idx + 1}`).trim(),
    ratio_percent: Number.isFinite(Number(g.ratio_percent)) && Number(g.ratio_percent) > 0
      ? Number(g.ratio_percent)
      : (idx === raw.length - 1 ? Number((100 - evenRatio * (raw.length - 1)).toFixed(2)) : evenRatio),
    angle_guide: String(g.angle_guide || g.angle || "").trim(),
    audience: String(g.audience || "").trim(),
    seasonal_weights: g.seasonal_weights || {},
    monthly_cap: g.monthly_cap
  }));
}

/**
 * 配分エンジン結果から、前半24本・後半24本の厳格スロット契約＋プロンプト指示を構築する
 */
export function buildHalfYearBlueprintSpec({
  half = "first", // "first" (1-6月) | "second" (7-12月)
  strategy = {},
  allocationResult,
  productionSpec = null,
  priorHalfBlueprints = []
} = {}) {
  if (!allocationResult?.ok || !Array.isArray(allocationResult.slots) || allocationResult.slots.length !== 48) {
    return {
      ok: false,
      error_code: "INVALID_ALLOCATION_RESULT",
      message: "有効な年間48本配分結果が必要です。"
    };
  }

  const targetMonths = HALF_YEAR_MONTHS[half];
  if (!targetMonths) {
    return { ok: false, error_code: "INVALID_HALF", message: "half は first または second を指定してください。" };
  }

  const strategyGenres = extractStrategyGenres(strategy);
  const genreById = new Map(strategyGenres.map((g) => [g.genre_id, g]));

  const boundSlots = allocationResult.slots
    .filter((s) => targetMonths.includes(s.month))
    .map((s) => {
      const gMeta = genreById.get(s.genre_id) || {};
      return {
        plan_no: s.plan_no,
        month: s.month,
        slot_in_month: s.slot_in_month,
        genre_id: s.genre_id,
        genre_name: s.genre_name || gMeta.name || s.genre_id,
        angle_guide: gMeta.angle_guide || "",
        target_audience: gMeta.audience || ""
      };
    });

  if (boundSlots.length !== 24) {
    return {
      ok: false,
      error_code: "HALF_YEAR_SLOT_COUNT_MISMATCH",
      message: `半期スロット数が24本ではありません (${boundSlots.length}本)。`
    };
  }

  // 後半生成時は、前半24本の6軸メタデータを重複回避リストとして厳格注入
  const avoidList = half === "second"
    ? (Array.isArray(priorHalfBlueprints) ? priorHalfBlueprints : []).map((b) => ({
        plan_no: b.plan_no,
        month: b.month,
        title: b.title || "",
        primary_subject: b.primary_subject || "",
        angle_type: b.angle_type || ""
      }))
    : [];

  const slotLines = boundSlots
    .map(
      (s) =>
        `#${s.plan_no} (${s.month}月 第${s.slot_in_month}週) | genre_id=${s.genre_id} [${s.genre_name}] | 狙い=${s.angle_guide || "店舗戦略準拠"}`
    )
    .join("\n");

  const avoidSection =
    half === "second" && avoidList.length > 0
      ? `\n【前半24本 既出テーマ（重複回避リスト：同一主役の連続月再登場・同一切り口禁止）】\n` +
        avoidList.map((a) => `- #${a.plan_no}(${a.month}月): ${a.title} [主役:${a.primary_subject} / 切り口:${a.angle_type}]`).join("\n")
      : "";

  const specSummary = productionSpec
    ? `${productionSpec.name} (${productionSpec.aspect_ratio} / ${productionSpec.duration_sec}秒 / スタジオ対応:${productionSpec.studio_14step_support})`
    : `標準仕様 (${DEFAULT_PRODUCTION_SPEC_ID})`;

  const promptDirective = [
    `【半期設計図生成契約（${half === "first" ? "前半 1〜6月・24本" : "後半 7〜12月・24本"}）】`,
    `・以下の24スロットに割り当てられた month / slot_in_month / genre_id を1件も変更せず厳格に遵守すること。`,
    `・動画制作仕様: ${specSummary}`,
    `・各企画には必ず6軸メタデータ（title, primary_subject, viewer_value, angle_type, purpose, desired_action）を出力すること。`,
    `\n【厳格バインド24スロット一覧】\n${slotLines}`,
    avoidSection
  ].filter(Boolean).join("\n");

  return {
    ok: true,
    half,
    slot_count: boundSlots.length,
    bound_slots: boundSlots,
    prior_avoid_count: avoidList.length,
    prompt_directive: promptDirective
  };
}

/**
 * 生成された年間48本（前半24＋後半24）の設計図が、配分結果の (plan_no, month, slot_in_month, genre_id) と
 * 100% 厳格一致しているか機械検証する
 */
export function validateBlueprintAgainstAllocation(blueprint48 = [], allocationResult) {
  if (!allocationResult?.ok || !Array.isArray(allocationResult.slots)) {
    return { ok: false, error_code: "INVALID_ALLOCATION_RESULT", mismatches: [] };
  }
  if (!Array.isArray(blueprint48) || blueprint48.length !== 48) {
    return {
      ok: false,
      error_code: "BLUEPRINT_COUNT_MISMATCH",
      expected_count: 48,
      actual_count: Array.isArray(blueprint48) ? blueprint48.length : 0,
      mismatches: []
    };
  }

  const byPlanNo = new Map(blueprint48.map((b) => [Number(b?.plan_no), b]));
  const mismatches = [];

  for (const expected of allocationResult.slots) {
    const actual = byPlanNo.get(expected.plan_no);
    if (!actual) {
      mismatches.push({ plan_no: expected.plan_no, reason: "missing_slot" });
      continue;
    }
    if (
      Number(actual.month) !== expected.month ||
      Number(actual.slot_in_month) !== expected.slot_in_month ||
      String(actual.genre_id || "") !== expected.genre_id
    ) {
      mismatches.push({
        plan_no: expected.plan_no,
        reason: "slot_or_genre_mismatch",
        expected: { month: expected.month, slot_in_month: expected.slot_in_month, genre_id: expected.genre_id },
        actual: { month: actual.month, slot_in_month: actual.slot_in_month, genre_id: actual.genre_id }
      });
    }
  }

  return {
    ok: mismatches.length === 0,
    checked_slots: 48,
    mismatch_count: mismatches.length,
    mismatches
  };
}
