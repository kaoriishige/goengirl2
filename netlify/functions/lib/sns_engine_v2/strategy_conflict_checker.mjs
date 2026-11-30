// ============================================================================
// Phase 3: オーナー希望と承認済みSNS戦略の4段階競合判定 (レベル0〜3)
// ・レベル0: 戦略と両立（通常生成）
// ・レベル1: 軽微な競合（単発特例として扱う）
// ・レベル2: 重要な競合（強行生成せず停止し、オーナーの選択を求める）
// ・レベル3: 禁止事項・根本方針との競合（生成停止し、新しい戦略案ドラフトを提示）
// ・いかなるレベルでも承認済みSNS戦略を自動変更しない
// ============================================================================

import { STRATEGY_STATUSES } from "./constants.mjs";
import { extractStrategyGenres } from "./blueprint_builder.mjs";
import { REQUEST_SCOPES } from "./owner_request_engine.mjs";

function norm(s) {
  return String(s || "").toLowerCase().replace(/[\s　・、。！？!?\-ー―「」『』【】()（）]/g, "");
}

/**
 * オーナー希望と承認済みSNS戦略の競合レベル (0〜3) を判定する
 */
export function evaluateStrategyConflict({
  request,
  strategy = {},
  defaultMonthlyCap = 2
} = {}) {
  const rawText = String(request?.raw_text || "").trim();
  if (!rawText || request?.mode === "ai_omakase") {
    return {
      ok: true,
      conflict_level: 0,
      action: "proceed_normal",
      http_status: 200,
      strategy_auto_modified: false,
      reasons: [],
      options: [],
      proposed_strategy_draft: null
    };
  }

  const nText = norm(rawText);
  const scope = request?.scope || REQUEST_SCOPES.ANNUAL;
  const strategyPayload = strategy?.payload || strategy || {};
  const prohibitions = Array.isArray(strategyPayload.prohibitions) ? strategyPayload.prohibitions : [];
  const excludedEntities = Array.isArray(strategyPayload.excluded_entities) ? strategyPayload.excluded_entities : [];
  const genres = extractStrategyGenres(strategyPayload);

  // --------------------------------------------------------------------------
  // レベル3判定: 禁止事項・除外エンティティ抵触 / 年間全体の根本方針転換
  // --------------------------------------------------------------------------
  const level3Reasons = [];

  for (const entity of excludedEntities) {
    const nEnt = norm(entity);
    if (nEnt.length >= 2 && nText.includes(nEnt)) {
      level3Reasons.push({
        type: "EXCLUDED_ENTITY_VIOLATION",
        detail: `承認済み戦略の除外エンティティ「${entity}」が含まれています。`
      });
    }
  }

  for (const prohib of prohibitions) {
    const pStr = String(prohib || "").trim();
    // 禁止事項の主要キーワード（2文字以上）を抽出して照合
    const keywords = pStr
      .replace(/を禁止|しない|禁止|NG|扱わない|紹介しない|訴求しない/g, " ")
      .split(/[\s　・、。\/／「」『』]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2);
    for (const kw of keywords) {
      if (nText.includes(norm(kw))) {
        level3Reasons.push({
          type: "PROHIBITION_VIOLATION",
          prohibition: pStr,
          matched_keyword: kw,
          detail: `承認済み戦略の禁止事項「${pStr}」に抵触しています（検出語: ${kw}）。`
        });
        break;
      }
    }
  }

  // 年間全体の根本方針転換ワード
  const isFundamentalPivot =
    scope === REQUEST_SCOPES.ANNUAL &&
    /(方針を全面変更|コンセプトを刷新|完全転換|すべて.*だけに|全部.*に変え|売り込み中心に|宣伝だけに)/.test(rawText);
  if (isFundamentalPivot) {
    level3Reasons.push({
      type: "FUNDAMENTAL_STRATEGY_PIVOT",
      detail: "年間全体の発信コンセプト・基本方針の根本転換を伴う希望のため、現行の承認済み戦略とは両立できません。"
    });
  }

  if (level3Reasons.length > 0) {
    const currentVerNum = Number(strategy?.version_number || 1);
    const hasProhibitionViolation = level3Reasons.some(
      (r) => r.type === "PROHIBITION_VIOLATION" || r.type === "EXCLUDED_ENTITY_VIOLATION"
    );
    return {
      ok: false,
      conflict_level: 3,
      action: "block_and_propose_new_strategy",
      http_status: 422,
      error_code: "OWNER_REQUEST_STRATEGY_CONFLICT_L3",
      strategy_auto_modified: false,
      can_override_as_single_exception: false,
      reasons: level3Reasons,
      options: [
        { id: "create_new_strategy_draft", label: `新しいSNS戦略ドラフト（v${currentVerNum + 1} / draft）を作成して人間承認へ進む` },
        { id: "revise_owner_request", label: "オーナー希望を修正して再入力する" }
      ],
      proposed_strategy_draft: {
        proposed_version: `v${currentVerNum + 1}`,
        strategy_status: STRATEGY_STATUSES.DRAFT, // 自動 approved 絶対禁止
        base_strategy_version: strategy?.strategy_version || `v${currentVerNum}`,
        change_summary: hasProhibitionViolation
          ? "禁止事項・除外条件の見直しを含む新規戦略ドラフト案（人間の明示承認が必須）"
          : `オーナーの年間方針変更希望「${rawText.slice(0, 80)}」を反映した新規戦略ドラフト案（人間の明示承認が必須）`
      },
      message: "承認済みSNS戦略の禁止事項または根本方針と競合するため、企画生成を停止しました。承認済み戦略は変更されていません。"
    };
  }

  // --------------------------------------------------------------------------
  // レベル2判定: 重要な競合（月別上限超過・他月波及・大幅ターゲット/トーン変更）
  // --------------------------------------------------------------------------
  const level2Reasons = [];

  // 月間4本中3本以上を1ジャンルに集中させる希望
  const countMatch = rawText.match(/([34])本(?:とも|すべて|全部|以上)/);
  if (countMatch && Number(countMatch[1]) > defaultMonthlyCap) {
    level2Reasons.push({
      type: "MONTHLY_GENRE_CAP_CONFLICT",
      requested_count: Number(countMatch[1]),
      monthly_cap: defaultMonthlyCap,
      detail: `1ヶ月内に同一テーマ/ジャンルを${countMatch[1]}本配置する希望は、月別上限（${defaultMonthlyCap}本）および年間バランスと競合します。`
    });
  }

  // ターゲット層やトーンの大幅変更（単発以外）
  const isMajorShift = /(ターゲットを.*に変更|客層を.*へ切り替え|高級路線に|激安路線に|若者向けに全面)/.test(rawText);
  if (isMajorShift && scope !== REQUEST_SCOPES.SINGLE) {
    level2Reasons.push({
      type: "TARGET_OR_TONE_SHIFT",
      detail: "承認済みSNS戦略のターゲット顧客・ブランドトーンと大きく異なる希望です。"
    });
  }

  // 月間希望でジャンル構成変更（他月調整が必要）を明示要求
  if (scope === REQUEST_SCOPES.MONTHLY && /(ジャンルを増やし|枠を増やし|他月を減らし|構成を変え)/.test(rawText)) {
    level2Reasons.push({
      type: "CROSS_MONTH_REBALANCE_REQUIRED",
      detail: "対象月のジャンル本数変更は他月との交換（年間再企画・部分交換）が必要です。"
    });
  }

  if (level2Reasons.length > 0) {
    return {
      ok: false,
      conflict_level: 2,
      action: "require_owner_decision",
      http_status: 409,
      error_code: "OWNER_REQUEST_STRATEGY_CONFLICT_L2",
      strategy_auto_modified: false,
      reasons: level2Reasons,
      options: [
        { id: "revise_owner_request", label: "① オーナー希望を修正して再実行する" },
        { id: "narrow_to_single_exception", label: "② 単発1本のみの特例企画（レベル1）へ範囲を縮小する" },
        { id: "escalate_to_strategy_proposal", label: "③ 新規戦略ドラフト（レベル3）を作成して方針変更を検討する" }
      ],
      proposed_strategy_draft: null,
      message: "承認済みSNS戦略の構成・配分・方針と重要な競合が検出されたため生成を停止しました。対応方法を選択してください。"
    };
  }

  // --------------------------------------------------------------------------
  // レベル1判定: 軽微な競合（単発1本のみの局所的特例）
  // --------------------------------------------------------------------------
  const isMinorException =
    scope === REQUEST_SCOPES.SINGLE &&
    (/(番外編|特例|今回だけ|普段とは違う|別ターゲット|いつもと違う|実験的に)/.test(rawText) ||
      (genres.length > 0 && !request?.structured?.preferred_genre && isMajorShift));

  if (isMinorException) {
    return {
      ok: true,
      conflict_level: 1,
      action: "proceed_as_single_exception",
      http_status: 200,
      strategy_auto_modified: false,
      exception_note: `承認済みSNS戦略の標準枠からわずかに外れますが、単発1本の特例企画として反映します（年間戦略は変更しません）。`,
      reasons: [
        {
          type: "SINGLE_SLOT_MINOR_EXCEPTION",
          detail: "単発企画における局所的な切り口・ターゲットの特例（禁止事項違反・配分破綻なし）。"
        }
      ],
      options: [],
      proposed_strategy_draft: null
    };
  }

  // --------------------------------------------------------------------------
  // レベル0: 戦略と両立（通常生成）
  // --------------------------------------------------------------------------
  return {
    ok: true,
    conflict_level: 0,
    action: "proceed_normal",
    http_status: 200,
    strategy_auto_modified: false,
    reasons: [],
    options: [],
    proposed_strategy_draft: null
  };
}
