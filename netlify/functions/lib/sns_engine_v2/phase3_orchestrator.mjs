// ============================================================================
// Phase 3 オーケストレーター:
// オーナー希望入力 / AIおまかせ × 未確認事実検出 × 戦略競合4段階判定 ×
// Phase 2 年間48本配分エンジン連動（保護企画・既存採用済み企画を維持）
// ============================================================================

import { allocateAnnual48Plans } from "./allocation_engine.mjs";
import { extractStrategyGenres } from "./blueprint_builder.mjs";
import { PLAN_STATUSES, STRATEGY_STATUSES } from "./constants.mjs";
import {
  REQUEST_MODES,
  REQUEST_SCOPES,
  buildAiOmakaseDirective,
  detectUnverifiedFacts,
  resolveEffectiveRequestsForSlot,
  structureOwnerRequest
} from "./owner_request_engine.mjs";
import { evaluateStrategyConflict } from "./strategy_conflict_checker.mjs";

const PROTECTED_PLAN_STATUSES = new Set([
  PLAN_STATUSES.ADOPTED,
  PLAN_STATUSES.IN_PRODUCTION,
  PLAN_STATUSES.PRODUCED,
  PLAN_STATUSES.PUBLISHED
]);

/**
 * オーナー希望（年間・月間・個別）またはAIおまかせを評価し、
 * 承認済みSNS戦略の保護・未確認事実ガード・保護企画維持を保ったまま
 * Phase 2 の年間48本配分エンジンと連動させる。
 */
export function planWithOwnerRequestsAndAllocation({
  year,
  profile = {},
  strategy = {},
  ownerRequests = [],
  existingPlans = [],
  explicitFixedSlots = [],
  defaultMonthlyCap = 2
} = {}) {
  // 1. 承認済みSNS戦略ゲート（未承認戦略では進行不可）
  if (strategy?.strategy_status && strategy.strategy_status !== STRATEGY_STATUSES.APPROVED) {
    return {
      ok: false,
      http_status: 409,
      error_code: "STRATEGY_NOT_APPROVED",
      strategy_status: strategy.strategy_status,
      strategy_auto_modified: false,
      message: "承認済みのSNS戦略が必要です。先にSNS戦略を確認・承認してください。"
    };
  }

  const strategyPayload = strategy?.payload || strategy || {};
  const genres = extractStrategyGenres(strategyPayload);
  if (genres.length === 0) {
    return {
      ok: false,
      http_status: 400,
      error_code: "STRATEGY_GENRES_MISSING",
      message: "承認済みSNS戦略に発信ジャンル（genres / slots）が定義されていません。"
    };
  }

  // 2. 各オーナー希望を構造化・未確認事実検出・戦略競合判定
  const normalizedRequests = [];
  const blockingConflicts = [];
  const allUnverifiedFacts = [];

  for (const rawReq of Array.isArray(ownerRequests) ? ownerRequests : []) {
    const rawText = String(rawReq?.raw_text || "").trim();
    const scope = rawReq?.scope || REQUEST_SCOPES.ANNUAL;
    const targetMonth = rawReq?.target_month ?? null;
    const targetPlanId = rawReq?.target_plan_id ?? null;

    const structured = rawReq?.structured || structureOwnerRequest(rawText, {
      strategy: strategyPayload,
      profile,
      scope,
      targetMonth
    });

    // すでにオーナー確認済みの事実があれば考慮
    const alreadyConfirmedValues = (rawReq?.unverified_facts || [])
      .filter((f) => f.confirmed)
      .map((f) => f.value);

    const factCheck = detectUnverifiedFacts(structured, profile, alreadyConfirmedValues);

    const reqObj = {
      request_id: rawReq?.request_id || `inline_${normalizedRequests.length + 1}`,
      scope,
      target_year: Number(rawReq?.target_year || year),
      target_month: targetMonth !== null ? Number(targetMonth) : null,
      target_plan_id: targetPlanId,
      mode: rawText ? REQUEST_MODES.OWNER_INPUT : REQUEST_MODES.AI_OMAKASE,
      raw_text: rawText,
      structured,
      requires_fact_confirmation: factCheck.requires_fact_confirmation,
      unverified_facts: factCheck.unverified_facts
    };

    const conflict = evaluateStrategyConflict({
      request: reqObj,
      strategy,
      defaultMonthlyCap
    });

    reqObj.conflict = conflict;
    normalizedRequests.push(reqObj);

    if (!conflict.ok) {
      blockingConflicts.push({
        request_id: reqObj.request_id,
        scope: reqObj.scope,
        ...conflict
      });
    }
    if (factCheck.unverified_facts.length > 0) {
      for (const uf of factCheck.unverified_facts) {
        allUnverifiedFacts.push({ request_id: reqObj.request_id, ...uf });
      }
    }
  }

  // レベル2 / レベル3 の競合がある場合は安全停止（承認済み戦略は絶対不変）
  if (blockingConflicts.length > 0) {
    const worst = blockingConflicts.slice().sort((a, b) => b.conflict_level - a.conflict_level)[0];
    return {
      ok: false,
      http_status: worst.http_status,
      error_code: worst.error_code,
      conflict_level: worst.conflict_level,
      strategy_auto_modified: false,
      conflicts: blockingConflicts,
      options: worst.options,
      proposed_strategy_draft: worst.proposed_strategy_draft || null,
      message: worst.message
    };
  }

  // 3. 保護企画・既存採用済み企画から固定枠 fixedSlots を自動抽出
  const validGenreIds = new Set(genres.map((g) => g.genre_id));
  const fixedSlots = [...(Array.isArray(explicitFixedSlots) ? explicitFixedSlots : [])];
  const protectedPlans = [];

  for (const p of Array.isArray(existingPlans) ? existingPlans : []) {
    const isProtected = Boolean(p?.is_protected) || PROTECTED_PLAN_STATUSES.has(p?.plan_status);
    if (!isProtected) continue;
    protectedPlans.push(p);
    const gid = p.genre_id && validGenreIds.has(p.genre_id) ? p.genre_id : genres[0].genre_id;
    const m = Number(p.month);
    if (Number.isInteger(m) && m >= 1 && m <= 12) {
      fixedSlots.push({ genre_id: gid, month: m, count: 1, reason: p.protection_reason || p.plan_status });
    }
  }

  // 4. オーナー希望からソフト重み（ownerPreferences）を生成し、Phase 2 配分エンジンを実行
  const ownerPreferences = [];
  for (const r of normalizedRequests) {
    if (r.mode !== REQUEST_MODES.OWNER_INPUT) continue;
    const gid = r.structured?.preferred_genre;
    if (!gid || !validGenreIds.has(gid)) continue;
    const months = r.scope === REQUEST_SCOPES.MONTHLY && r.target_month
      ? [r.target_month]
      : (r.structured?.timing?.months || []);
    for (const m of months) {
      ownerPreferences.push({ genre_id: gid, month: m, weight: r.scope === REQUEST_SCOPES.MONTHLY ? 2 : 1 });
    }
  }

  const allocation = allocateAnnual48Plans({
    genres,
    fixedSlots,
    ownerPreferences,
    defaultMonthlyCap
  });

  if (!allocation.ok) {
    return {
      ...allocation,
      strategy_auto_modified: false,
      protected_plan_count: protectedPlans.length
    };
  }

  // 5. 各48スロットへ優先順位解決済み（個別 > 月間 > 年間 > AIおまかせ）のディレクティブを付与
  const existingBySlot = new Map(
    (Array.isArray(existingPlans) ? existingPlans : []).map((p) => [`${p.month}_${p.slot_in_month}`, p])
  );

  const slotDirectives = allocation.slots.map((slot) => {
    const existing = existingBySlot.get(`${slot.month}_${slot.slot_in_month}`) || null;
    const isLocked = Boolean(existing && (existing.is_protected || PROTECTED_PLAN_STATUSES.has(existing.plan_status)));
    if (isLocked) {
      return {
        ...slot,
        preserved_existing_plan: true,
        plan_id: existing.plan_id || null,
        plan_status: existing.plan_status,
        protection_reason: existing.protection_reason || existing.plan_status
      };
    }

    const resolved = resolveEffectiveRequestsForSlot(normalizedRequests, {
      year,
      month: slot.month,
      planId: existing?.plan_id || null
    });

    if (resolved.effective_mode === REQUEST_MODES.AI_OMAKASE) {
      return {
        ...slot,
        preserved_existing_plan: false,
        mode: REQUEST_MODES.AI_OMAKASE,
        directive: buildAiOmakaseDirective({
          profile,
          strategy: strategyPayload,
          month: slot.month,
          genreId: slot.genre_id,
          existingPlans
        }),
        requires_fact_confirmation: false,
        unverified_facts: []
      };
    }

    const primary = resolved.primary_request;
    return {
      ...slot,
      preserved_existing_plan: false,
      mode: REQUEST_MODES.OWNER_INPUT,
      applied_request_id: primary.request_id,
      applied_scope: primary.scope,
      exception_note: primary.conflict?.exception_note || null,
      hierarchy_conflict_notices: resolved.hierarchy_conflict_notices,
      // 未確認事実は断定出力せず、確認待ちフラグ付きで分離
      requires_fact_confirmation: primary.requires_fact_confirmation,
      unverified_facts: primary.unverified_facts,
      directive: {
        intent: primary.structured.intent,
        developed_concept: primary.structured.developed_concept,
        safe_facts_only: true
      }
    };
  });

  return {
    ok: true,
    http_status: 200,
    year,
    strategy_version: strategy?.strategy_version || "v1",
    strategy_auto_modified: false,
    profile_auto_mutated: false,
    annual_total: allocation.annual_total,
    all_months_four: allocation.all_months_four,
    all_genres_match_quota: allocation.all_genres_match_quota,
    protected_plan_count: protectedPlans.length,
    requires_fact_confirmation: allUnverifiedFacts.length > 0,
    unverified_facts: allUnverifiedFacts,
    allocation,
    slot_directives: slotDirectives
  };
}
