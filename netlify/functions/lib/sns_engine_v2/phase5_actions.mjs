// ============================================================================
// Phase 5: 管理画面UI向け 実永続化 v2 API アクション群
// ・プレビュー環境では getDeployStore（本番から物理分離）上で実保存・再読込・復元を実行
// ・本番環境では Feature Flag (ENABLE_SNS_ENGINE_V2) がデフォルト OFF のため遮断
// ・承認済みSNS戦略なしでの年間48本本生成を機械ブロック (STRATEGY_NOT_APPROVED)
// ・すべての企画更新は Write-Ahead History + expected_revision で整合管理
// ============================================================================

import {
  CONCURRENCY_GUARANTEE_META,
  DEFAULT_PRODUCTION_SPEC_ID,
  HISTORY_EVENT_TYPES,
  INFO_STATUSES,
  PLAN_STATUSES,
  PROTECTION_REASONS,
  STRATEGY_STATUSES
} from "./constants.mjs";
import { buildStoreVerificationChecklist, confirmStoreInfoByHuman } from "./info_verification.mjs";
import {
  confirmOwnerRequestFacts,
  listOwnerRequests,
  saveOwnerRequest
} from "./owner_request_engine.mjs";
import {
  computeGenerationMetrics,
  evaluateGeneratedPlansQuality,
  generateAnnual48BlueprintWithOpenAi,
  generateAnnual48WithOpenAiPipeline,
  generateQuarterWithOpenAi,
  repairDuplicatePlansWithOpenAi,
  repairFallbackPlansWithOpenAi
} from "./openai_pipeline.mjs";
import { planWithOwnerRequestsAndAllocation } from "./phase3_orchestrator.mjs";
import { adaptLegacyPlan, adaptLegacyProfile } from "./read_adapter.mjs";
import {
  adoptReplanDrafts,
  deletePlanItemLogical,
  generateAnnualReplanDrafts,
  generateMonthlyReplanDrafts,
  generateSingleReplanDraft,
  listMonthlyPlans,
  rejectReplanDrafts,
  restorePlanFromHistory
} from "./replan_manager.mjs";
import {
  createStrategyVersion,
  getProductionSpec,
  keyPlan,
  keyProfile,
  keyStrategy,
  keyStrategyIndex,
  listProductionSpecs,
  readAndReconcileHistory,
  transitionStrategyStatus,
  updatePlanWithWriteAheadHistory
} from "./storage_v2.mjs";

async function loadStrategyState(store, shopId) {
  const index = await store.get(keyStrategyIndex(shopId), { type: "json" }).catch(() => null);
  let approvedStrategy = null;
  let latestStrategy = null;

  if (index?.approved_version) {
    const verNum = Number(String(index.approved_version).replace(/^v/i, ""));
    if (Number.isInteger(verNum) && verNum > 0) {
      approvedStrategy = await store.get(keyStrategy(shopId, verNum), { type: "json" }).catch(() => null);
    }
  }
  if (index?.latest_version) {
    latestStrategy = await store.get(keyStrategy(shopId, index.latest_version), { type: "json" }).catch(() => null);
  }
  return { index, approvedStrategy, latestStrategy };
}

function buildWorkflowProgress({ profile, checklist, approvedStrategy, latestStrategy, plan }) {
  const plans = Array.isArray(plan?.plans) ? plan.plans : [];
  const adoptedCount = plans.filter((p) => p.plan_status === PLAN_STATUSES.ADOPTED).length;
  const productionCount = plans.filter((p) =>
    [PLAN_STATUSES.IN_PRODUCTION, PLAN_STATUSES.PRODUCED, PLAN_STATUSES.PUBLISHED].includes(p.plan_status)
  ).length;

  const steps = [
    { step: 1, key: "store_registered", label: "店舗登録", done: Boolean(profile?.store_name) },
    { step: 2, key: "info_verified", label: "店舗情報確認", done: Boolean(checklist?.can_generate_immediately) },
    { step: 3, key: "strategy_generated", label: "SNS戦略生成", done: Boolean(latestStrategy) },
    { step: 4, key: "strategy_approved", label: "戦略承認", done: Boolean(approvedStrategy?.strategy_status === STRATEGY_STATUSES.APPROVED) },
    { step: 5, key: "annual_generated", label: "年間48本生成", done: plans.length === 48 },
    { step: 6, key: "plans_adopted", label: "オーナー確認・採用", done: adoptedCount > 0 },
    { step: 7, key: "production_handoff", label: "動画制作引継ぎ", done: productionCount > 0 }
  ];

  const currentStep = (steps.find((s) => !s.done)?.step) || 7;
  return { current_step: currentStep, steps };
}

export async function handlePhase5PersistentAction({
  action,
  body,
  shopId,
  year,
  store,
  env = process.env,
  callOpenAiJson,
  monthlyVideoRequests = []
}) {
  // 1. 統合ダッシュボード取得（全画面状態・フロー進捗・再読み込み復元用）
  if (action === "v2_dashboard") {
    const [rawProfile, rawPlan, strategyState, requests, history, specs] = await Promise.all([
      store.get(keyProfile(shopId), { type: "json" }).catch(() => null),
      store.get(keyPlan(shopId, year), { type: "json" }).catch(() => null),
      loadStrategyState(store, shopId),
      listOwnerRequests(store, shopId, { year }),
      readAndReconcileHistory(store, shopId, year),
      listProductionSpecs(store)
    ]);

    const { profile, legacy_strategy_candidate } = adaptLegacyProfile(rawProfile || {}, shopId);
    const checklist = buildStoreVerificationChecklist(rawProfile || {}, shopId);
    const plan = adaptLegacyPlan(rawPlan, { monthlyVideoRequests });
    const progress = buildWorkflowProgress({
      profile,
      checklist,
      approvedStrategy: strategyState.approvedStrategy,
      latestStrategy: strategyState.latestStrategy,
      plan
    });

    return {
      status: 200,
      payload: {
        ok: true,
        shop_id: shopId,
        year,
        workflow_progress: progress,
        profile,
        verification_checklist: checklist,
        legacy_strategy_candidate,
        strategy_index: strategyState.index,
        latest_strategy: strategyState.latestStrategy,
        approved_strategy: strategyState.approvedStrategy,
        plan,
        monthly_summary: plan ? Array.from({ length: 12 }, (_, idx) => listMonthlyPlans(plan, idx + 1)) : [],
        owner_requests: requests,
        history_entries: history.entries,
        history_index: history.index,
        production_specs: specs,
        concurrency_guarantee: CONCURRENCY_GUARANTEE_META
      }
    };
  }

  // 2. 店舗情報の保存（URL・基本情報。自動 verified は禁止）
  if (action === "v2_save_profile_draft") {
    const existing = (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const incoming = body?.profile && typeof body.profile === "object" ? body.profile : {};
    const merged = {
      ...existing,
      ...incoming,
      shop_id: shopId,
      info_status: existing.info_status === INFO_STATUSES.VERIFIED ? INFO_STATUSES.DRAFT : (existing.info_status || INFO_STATUSES.DRAFT),
      updated_at: new Date().toISOString()
    };
    await store.setJSON(keyProfile(shopId), merged);
    const checklist = buildStoreVerificationChecklist(merged, shopId);
    return { status: 200, payload: { ok: true, profile: merged, verification_checklist: checklist } };
  }

  // 3. 店舗情報の人間確認・承認（項目別 field_meta -> verified）
  if (action === "v2_confirm_info") {
    const res = await confirmStoreInfoByHuman(store, shopId, {
      fieldKeys: body?.field_keys || [],
      confirmAllExisting: Boolean(body?.confirm_all_existing),
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  // 4. SNS戦略ドラフト生成・保存（自動 approved 禁止）
  if (action === "v2_create_strategy") {
    const res = await createStrategyVersion(store, shopId, body?.payload || {}, {
      actorRole: body?.actor_role || "system_ai",
      actorId: body?.actor_id || "ai",
      productionSpecId: body?.production_spec_id || DEFAULT_PRODUCTION_SPEC_ID
    });
    return { status: 200, payload: res };
  }

  // 5. SNS戦略ステータス遷移（draft -> pending_approval -> approved / rejected）
  if (action === "v2_transition_strategy") {
    const res = await transitionStrategyStatus(store, shopId, Number(body?.version_number), {
      nextStatus: body?.next_status,
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || ""
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  // 6. オーナー希望の保存（年間・月間・個別・未入力はAIおまかせ）
  if (action === "v2_save_owner_request") {
    const rawProfile = (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const { approvedStrategy, latestStrategy } = await loadStrategyState(store, shopId);
    const res = await saveOwnerRequest(store, shopId, {
      scope: body?.scope || "annual",
      targetYear: year,
      targetMonth: body?.target_month ?? null,
      targetPlanId: body?.target_plan_id ?? null,
      rawText: body?.raw_text || "",
      strategy: approvedStrategy?.payload || latestStrategy?.payload || {},
      profile: rawProfile,
      createdBy: `${body?.actor_role || "owner"}:${body?.actor_id || shopId}`
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  // 7. 未確認事実の確認完了
  if (action === "v2_confirm_request_facts") {
    const res = await confirmOwnerRequestFacts(store, shopId, body?.request_id, {
      confirmedFactIds: body?.confirmed_fact_ids || [],
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  // 8. 承認済み戦略による年間48本本生成・永続保存（未承認戦略は409ブロック）
  if (action === "v2_generate_annual_48") {
    const rawProfile = (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const checklist = buildStoreVerificationChecklist(rawProfile, shopId);
    if (!checklist.can_generate_immediately) {
      return {
        status: 422,
        payload: {
          ok: false,
          error_code: "INSUFFICIENT_STORE_INFO",
          verification_checklist: checklist,
          message: checklist.guidance
        }
      };
    }

    const { approvedStrategy } = await loadStrategyState(store, shopId);
    if (!approvedStrategy || approvedStrategy.strategy_status !== STRATEGY_STATUSES.APPROVED) {
      return {
        status: 409,
        payload: {
          ok: false,
          error_code: "STRATEGY_NOT_APPROVED",
          message: "承認済みのSNS戦略がありません。戦略を確認・承認してから年間48本を生成してください。"
        }
      };
    }

    const savedRequests = body?.mode === "ai_omakase"
      ? []
      : (Array.isArray(body?.owner_requests) ? body.owner_requests : await listOwnerRequests(store, shopId, { year }));

    const existingPlan = await store.get(keyPlan(shopId, year), { type: "json" }).catch(() => null);
    const orchestrated = planWithOwnerRequestsAndAllocation({
      year,
      profile: rawProfile,
      strategy: approvedStrategy,
      ownerRequests: savedRequests,
      existingPlans: existingPlan?.plans || []
    });
    if (!orchestrated.ok) {
      return { status: orchestrated.http_status || 422, payload: orchestrated };
    }

    const spec = await getProductionSpec(store, approvedStrategy.production_spec_id || DEFAULT_PRODUCTION_SPEC_ID);
    const nowIso = new Date().toISOString();

    // Phase 6.1 / 6.2 高信頼パイプライン: stage = "blueprint" | "q1" | "q2" | "q3" | "q4" | "finalize" | "repair_existing"
    const stage = body?.stage || null;
    if (["blueprint", "q1", "q2", "q3", "q4", "finalize", "repair_existing"].includes(stage)) {
      const bpKey = `plan_blueprint:${shopId}:${year}`;
      const qKey = (q) => `plan_draft_${q}:${shopId}:${year}`;

      if (stage === "blueprint") {
        const bpRes = await generateAnnual48BlueprintWithOpenAi({
          profile: rawProfile,
          approvedStrategy,
          productionSpec: spec,
          orchestrated,
          existingPlans: existingPlan?.plans || [],
          apiKey: env?.OPENAI_API_KEY || "",
          useOpenAi: body?.use_openai !== false,
          ...(callOpenAiJson ? { callOpenAiJson } : {})
        });
        await store.setJSON(bpKey, {
          shop_id: shopId,
          year,
          strategy_version: approvedStrategy.strategy_version,
          generation_engine: bpRes.generation_engine,
          blueprint_items: bpRes.blueprint_items,
          updated_at: nowIso
        });
        return {
          status: 200,
          payload: {
            ok: true,
            stage: "blueprint",
            shop_id: shopId,
            year,
            generation_engine: bpRes.generation_engine,
            ai_error: bpRes.ai_error,
            blueprint_count: bpRes.blueprint_count,
            blueprint_duplicate_issue_count: bpRes.blueprint_duplicate_issue_count,
            blueprint_items: bpRes.blueprint_items
          }
        };
      }

      if (["q1", "q2", "q3", "q4"].includes(stage)) {
        const savedBp = await store.get(bpKey, { type: "json" }).catch(() => null);
        const bpItems = savedBp?.blueprint_items || body?.blueprint_items || [];
        const priorQuarters = ["q1", "q2", "q3", "q4"].slice(0, ["q1", "q2", "q3", "q4"].indexOf(stage));
        const priorPlans = [];
        for (const pq of priorQuarters) {
          const doc = await store.get(qKey(pq), { type: "json" }).catch(() => null);
          if (Array.isArray(doc?.plans)) priorPlans.push(...doc.plans);
        }

        const qRes = await generateQuarterWithOpenAi({
          year,
          quarter: stage,
          profile: rawProfile,
          approvedStrategy,
          productionSpec: spec,
          orchestrated,
          existingPlans: existingPlan?.plans || [],
          blueprintItems: bpItems,
          priorAvoidPlans: priorPlans,
          apiKey: env?.OPENAI_API_KEY || "",
          useOpenAi: body?.use_openai !== false,
          ...(callOpenAiJson ? { callOpenAiJson } : {})
        });

        await store.setJSON(qKey(stage), {
          shop_id: shopId,
          year,
          quarter: stage,
          generation_engine: qRes.generation_engine,
          openai_generated_count: qRes.openai_generated_count,
          fallback_count: qRes.fallback_count,
          preserved_count: qRes.preserved_count,
          plans: qRes.plans,
          updated_at: nowIso
        });

        return {
          status: 200,
          payload: {
            ok: true,
            stage,
            shop_id: shopId,
            year,
            generation_engine: qRes.generation_engine,
            ai_error: qRes.ai_error,
            quarter_count: qRes.plans.length,
            openai_generated_count: qRes.openai_generated_count,
            fallback_count: qRes.fallback_count,
            preserved_count: qRes.preserved_count,
            plans: qRes.plans
          }
        };
      }

      // stage === "finalize" または "repair_existing":
      // ① フォールバック救済再生成 -> ② 実質重複のみ4軸刷新再生成（保護・別価値非重複は不変）-> ③ 品質＆メトリクス保存
      let base48 = [];
      if (stage === "repair_existing") {
        base48 = Array.isArray(existingPlan?.plans) ? existingPlan.plans.slice().sort((a, b) => Number(a.plan_no) - Number(b.plan_no)) : [];
        if (base48.length !== 48) {
          return {
            status: 400,
            payload: {
              ok: false,
              error_code: "EXISTING_PLAN_NOT_48",
              message: `リペア対象の既存48本企画が見つかりません (${base48.length}本)。`
            }
          };
        }
      } else {
        const qDocs = await Promise.all(
          ["q1", "q2", "q3", "q4"].map((q) => store.get(qKey(q), { type: "json" }).catch(() => null))
        );
        base48 = qDocs
          .flatMap((d) => (Array.isArray(d?.plans) ? d.plans : []))
          .sort((a, b) => Number(a.plan_no) - Number(b.plan_no));

        if (base48.length !== 48) {
          return {
            status: 400,
            payload: {
              ok: false,
              error_code: "QUARTER_MERGE_INCOMPLETE",
              message: `四半期ドラフト(q1〜q4)の結合結果が48本になりませんでした (${base48.length}本)。`
            }
          };
        }
      }

      const repairMode = body?.repair_mode || "all"; // "all" | "fallback_only" | "dedup_only"
      const fbRepairRes = repairMode === "dedup_only"
        ? {
            ok: true,
            plans: base48,
            before_fallback_count: base48.filter((p) => p.generation_source === "fallback").length,
            after_fallback_count: base48.filter((p) => p.generation_source === "fallback").length,
            recovered_plan_nos: [],
            still_fallback_plan_nos: base48.filter((p) => p.generation_source === "fallback").map((p) => Number(p.plan_no)),
            skipped_protected_plan_nos: [],
            error_categories: {},
            ai_error: null
          }
        : await repairFallbackPlansWithOpenAi({
            year,
            plans48: base48,
            profile: rawProfile,
            approvedStrategy,
            productionSpec: spec,
            orchestrated,
            apiKey: env?.OPENAI_API_KEY || "",
            useOpenAi: body?.use_openai !== false,
            ...(callOpenAiJson ? { callOpenAiJson } : {})
          });

      const repairRes = repairMode === "fallback_only"
        ? {
            ok: true,
            plans: fbRepairRes.plans,
            before_issue_count: 0,
            after_issue_count: 0,
            resolved_issue_count: 0,
            before_substantive_issue_count: 0,
            after_substantive_issue_count: 0,
            resolved_substantive_issue_count: 0,
            distinct_value_non_duplicate_count: 0,
            repaired_plan_nos: [],
            skipped_protected_plan_nos: [],
            ai_error: null
          }
        : await repairDuplicatePlansWithOpenAi({
            year,
            plans48: fbRepairRes.plans,
            profile: rawProfile,
            approvedStrategy,
            productionSpec: spec,
            orchestrated,
            apiKey: env?.OPENAI_API_KEY || "",
            useOpenAi: body?.use_openai !== false,
            ...(callOpenAiJson ? { callOpenAiJson } : {})
          });

      const final48 = repairRes.plans;
      const storeCtxForEval = {
        store_name: rawProfile.store_name || "",
        main_products: rawProfile.main_products || "",
        features: rawProfile.features || "",
        excluded_entities: approvedStrategy?.payload?.excluded_entities || rawProfile.excluded_entities || []
      };
      const quality = evaluateGeneratedPlansQuality({
        plans48: final48,
        allocationResult: orchestrated.allocation,
        storeCtx: storeCtxForEval
      });
      const metrics = computeGenerationMetrics(final48, repairRes);
      const finalEngine =
        metrics.fallback_count === 0
          ? "openai"
          : (metrics.openai_generated_count > 0 ? "openai_partial_fallback" : "deterministic_fallback");

      const nextDoc = {
        shop_id: shopId,
        shop_name: rawProfile.store_name || "",
        year,
        revision: Number.isInteger(existingPlan?.revision) ? existingPlan.revision + 1 : 1,
        total_count: 48,
        strategy_version: approvedStrategy.strategy_version,
        production_spec_id: spec.spec_id,
        generation_engine: finalEngine,
        generation_metrics: metrics,
        quality_report: quality,
        allocation_summary: {
          annual_total: orchestrated.annual_total,
          all_months_four: orchestrated.all_months_four,
          all_genres_match_quota: orchestrated.all_genres_match_quota
        },
        plans: final48,
        created_at: existingPlan?.created_at || nowIso,
        updated_at: nowIso
      };

      await store.setJSON(keyPlan(shopId, year), nextDoc);
      if (stage === "finalize") {
        await Promise.all([
          store.delete(bpKey).catch(() => {}),
          ...["q1", "q2", "q3", "q4"].map((q) => store.delete(qKey(q)).catch(() => {}))
        ]);
      }

      return {
        status: 200,
        payload: {
          ok: true,
          stage,
          shop_id: shopId,
          year,
          generation_engine: finalEngine,
          generation_metrics: metrics,
          fallback_repair: {
            before_fallback_count: fbRepairRes.before_fallback_count,
            after_fallback_count: fbRepairRes.after_fallback_count,
            recovered_plan_nos: fbRepairRes.recovered_plan_nos,
            still_fallback_plan_nos: fbRepairRes.still_fallback_plan_nos,
            skipped_protected_plan_nos: fbRepairRes.skipped_protected_plan_nos,
            error_categories: fbRepairRes.error_categories,
            ai_error: fbRepairRes.ai_error
          },
          dedup_repair: {
            before_issue_count: repairRes.before_issue_count,
            after_issue_count: repairRes.after_issue_count,
            resolved_issue_count: repairRes.resolved_issue_count,
            before_substantive_issue_count: repairRes.before_substantive_issue_count,
            after_substantive_issue_count: repairRes.after_substantive_issue_count,
            resolved_substantive_issue_count: repairRes.resolved_substantive_issue_count,
            distinct_value_non_duplicate_count: repairRes.distinct_value_non_duplicate_count,
            repaired_plan_nos: repairRes.repaired_plan_nos,
            skipped_protected_plan_nos: repairRes.skipped_protected_plan_nos,
            ai_error: repairRes.ai_error
          },
          quality_report: quality,
          plan: nextDoc,
          requires_fact_confirmation: orchestrated.requires_fact_confirmation,
          unverified_facts: orchestrated.unverified_facts,
          concurrency_guarantee: CONCURRENCY_GUARANTEE_META
        }
      };
    }

    const half = ["first", "second", "both"].includes(body?.half) ? body.half : "both";
    const draftFirstKey = `plan_draft_first:${shopId}:${year}`;
    const priorFirst = half === "second"
      ? ((await store.get(draftFirstKey, { type: "json" }).catch(() => null))?.plans || body?.prior_first_half_plans || [])
      : [];

    const pipelineRes = await generateAnnual48WithOpenAiPipeline({
      year,
      profile: rawProfile,
      approvedStrategy,
      productionSpec: spec,
      orchestrated,
      existingPlans: existingPlan?.plans || [],
      half,
      priorFirstHalfPlans: priorFirst,
      apiKey: env?.OPENAI_API_KEY || "",
      useOpenAi: body?.use_openai !== false,
      ...(callOpenAiJson ? { callOpenAiJson } : {})
    });

    if (half === "first") {
      await store.setJSON(draftFirstKey, {
        shop_id: shopId,
        year,
        strategy_version: approvedStrategy.strategy_version,
        generation_engine: pipelineRes.generation_engine,
        plans: pipelineRes.plans,
        updated_at: nowIso
      });
      return {
        status: 200,
        payload: {
          ok: true,
          half: "first",
          shop_id: shopId,
          year,
          generation_engine: pipelineRes.generation_engine,
          ai_error: pipelineRes.ai_error || null,
          first_half_count: pipelineRes.plans.length,
          plans: pipelineRes.plans
        }
      };
    }

    const plans48 = half === "second" ? (pipelineRes.full_48 || []) : pipelineRes.plans;
    if (plans48.length !== 48) {
      return {
        status: 400,
        payload: {
          ok: false,
          error_code: "HALF_YEAR_MERGE_INCOMPLETE",
          message: `前半24本と後半24本の結合結果が48本になりませんでした (${plans48.length}本)。`
        }
      };
    }

    const nextDoc = {
      shop_id: shopId,
      shop_name: rawProfile.store_name || "",
      year,
      revision: Number.isInteger(existingPlan?.revision) ? existingPlan.revision + 1 : 1,
      total_count: 48,
      strategy_version: approvedStrategy.strategy_version,
      production_spec_id: spec.spec_id,
      generation_engine: pipelineRes.generation_engine,
      quality_report: pipelineRes.quality_report,
      allocation_summary: {
        annual_total: orchestrated.annual_total,
        all_months_four: orchestrated.all_months_four,
        all_genres_match_quota: orchestrated.all_genres_match_quota
      },
      plans: plans48,
      created_at: existingPlan?.created_at || nowIso,
      updated_at: nowIso
    };

    await store.setJSON(keyPlan(shopId, year), nextDoc);
    if (half === "second") {
      await store.delete(draftFirstKey).catch(() => {});
    }
    return {
      status: 200,
      payload: {
        ok: true,
        shop_id: shopId,
        year,
        generation_engine: pipelineRes.generation_engine,
        quality_report: pipelineRes.quality_report,
        plan: nextDoc,
        requires_fact_confirmation: orchestrated.requires_fact_confirmation,
        unverified_facts: orchestrated.unverified_facts,
        concurrency_guarantee: CONCURRENCY_GUARANTEE_META
      }
    };
  }

  // 9. 個別・月間・年間再企画（実永続化）
  if (action === "v2_replan_single") {
    const res = await generateSingleReplanDraft(store, {
      shopId,
      year,
      planId: body?.plan_id,
      expectedRevision: Number(body?.expected_revision),
      ownerRequest: body?.owner_request || null,
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "個別再企画",
      forceOverride: Boolean(body?.force_override)
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  if (action === "v2_replan_monthly") {
    const res = await generateMonthlyReplanDrafts(store, {
      shopId,
      year,
      month: Number(body?.month),
      targetPlanIds: body?.target_plan_ids ?? null,
      requestedGenreChanges: body?.requested_genre_changes ?? null,
      expectedRevision: Number(body?.expected_revision),
      ownerRequest: body?.owner_request || null,
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "月間再企画"
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  if (action === "v2_replan_annual") {
    const { approvedStrategy } = await loadStrategyState(store, shopId);
    const res = await generateAnnualReplanDrafts(store, {
      shopId,
      year,
      strategy: body?.strategy || approvedStrategy || {},
      keepPlanIds: body?.keep_plan_ids || [],
      replanTargetPlanIds: body?.replan_target_plan_ids ?? null,
      expectedRevision: Number(body?.expected_revision),
      ownerRequest: body?.owner_request || null,
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "年間再企画"
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  // 10. 採用・差し戻し・論理削除・履歴復元・保護切替（実永続化）
  if (action === "v2_adopt_replan") {
    const res = await adoptReplanDrafts(store, {
      shopId,
      year,
      planIds: body?.plan_ids || (body?.plan_id ? [body.plan_id] : []),
      expectedRevision: Number(body?.expected_revision),
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "再企画案を採用"
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  if (action === "v2_reject_replan") {
    const res = await rejectReplanDrafts(store, {
      shopId,
      year,
      planIds: body?.plan_ids || (body?.plan_id ? [body.plan_id] : []),
      expectedRevision: Number(body?.expected_revision),
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "再企画案を差し戻し"
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  if (action === "v2_delete_plan") {
    const res = await deletePlanItemLogical(store, {
      shopId,
      year,
      planId: body?.plan_id,
      expectedRevision: Number(body?.expected_revision),
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "",
      forceOverride: Boolean(body?.force_override),
      operation: body?.operation || "delete"
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  if (action === "v2_restore_history") {
    const res = await restorePlanFromHistory(store, {
      shopId,
      year,
      historyId: body?.history_id,
      expectedRevision: Number(body?.expected_revision),
      actorRole: body?.actor_role || "owner",
      actorId: body?.actor_id || shopId,
      reason: body?.reason || "履歴から復元"
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  if (action === "v2_list_history") {
    const hist = await readAndReconcileHistory(store, shopId, year, { chunkNo: body?.chunk_no || null });
    return { status: 200, payload: { ok: true, ...hist } };
  }

  if (action === "v2_toggle_protect") {
    const res = await updatePlanWithWriteAheadHistory(store, {
      shopId,
      year,
      expectedRevision: Number(body?.expected_revision),
      mutatePlanDoc: (doc) => {
        const idx = (doc.plans || []).findIndex((p) => p.plan_id === body?.plan_id);
        if (idx < 0) return { ok: false, http_status: 404, error_code: "PLAN_ITEM_NOT_FOUND" };
        const cur = doc.plans[idx];
        const nextProtected = Boolean(body?.is_protected);
        const before = JSON.parse(JSON.stringify(cur));
        doc.plans[idx] = {
          ...cur,
          is_protected: nextProtected,
          protection_reason: nextProtected ? (body?.protection_reason || PROTECTION_REASONS.OWNER_LOCKED) : PROTECTION_REASONS.NONE
        };
        return { ok: true, nextPlan: doc, beforeSnapshot: before, afterSnapshot: doc.plans[idx] };
      },
      historyMeta: {
        plan_id: body?.plan_id,
        event_type: HISTORY_EVENT_TYPES.PROTECTION_CHANGED,
        changed_by: `${body?.actor_role || "owner"}:${body?.actor_id || shopId}`,
        reason: body?.is_protected ? "保護ON" : "保護OFF"
      }
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  // 制作状態の明示設定（プレビュー検証・制作フロー連携用）
  if (action === "v2_set_plan_status") {
    const allowed = new Set(Object.values(PLAN_STATUSES));
    if (!allowed.has(body?.plan_status)) {
      return { status: 400, payload: { ok: false, error_code: "INVALID_PLAN_STATUS" } };
    }
    const res = await updatePlanWithWriteAheadHistory(store, {
      shopId,
      year,
      expectedRevision: Number(body?.expected_revision),
      mutatePlanDoc: (doc) => {
        const idx = (doc.plans || []).findIndex((p) => p.plan_id === body?.plan_id);
        if (idx < 0) return { ok: false, http_status: 404, error_code: "PLAN_ITEM_NOT_FOUND" };
        const cur = doc.plans[idx];
        const before = JSON.parse(JSON.stringify(cur));
        doc.plans[idx] = { ...cur, plan_status: body.plan_status };
        return { ok: true, nextPlan: doc, beforeSnapshot: before, afterSnapshot: doc.plans[idx] };
      },
      historyMeta: {
        plan_id: body?.plan_id,
        event_type: HISTORY_EVENT_TYPES.STATUS_CHANGED,
        changed_by: `${body?.actor_role || "admin"}:${body?.actor_id || shopId}`,
        reason: body?.reason || `ステータス変更 -> ${body.plan_status}`
      }
    });
    return { status: res.http_status || (res.ok ? 200 : 400), payload: res };
  }

  return null;
}
