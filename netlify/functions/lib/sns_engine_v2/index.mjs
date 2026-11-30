// ============================================================================
// 通常店舗向けSNS自動企画エンジン v2 (Phase 1) API ルーター / エントリポイント
// ・Feature Flag (ENABLE_SNS_ENGINE_V2) により安全に切り替え
// ・C005 / C006 は通常店舗向け自動企画エンジンの対象外 (SPECIAL_SHOP_EXCLUDED)
// ・Phase 1 では読み取り互換アダプタ・業種別情報不足判定・制作仕様参照・
//   ガード確認・v2基盤APIを既存処理へ無影響で提供する
// ============================================================================

import {
  CONCURRENCY_GUARANTEE_META,
  isExcludedSpecialShop,
  isSnsEngineV2Enabled
} from "./constants.mjs";
import { allocateAnnual48Plans } from "./allocation_engine.mjs";
import { buildHalfYearBlueprintSpec, extractStrategyGenres } from "./blueprint_builder.mjs";
import { checkSixAxisDuplicates } from "./duplicate_checker.mjs";
import { buildStoreVerificationChecklist } from "./info_verification.mjs";
import { validateStoreInfoByIndustry } from "./industry_validator.mjs";
import {
  detectUnverifiedFacts,
  structureOwnerRequest
} from "./owner_request_engine.mjs";
import { planWithOwnerRequestsAndAllocation } from "./phase3_orchestrator.mjs";
import { handlePhase5PersistentAction } from "./phase5_actions.mjs";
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
import { checkPlanOperationGuard } from "./status_guards.mjs";
import { evaluateStrategyConflict } from "./strategy_conflict_checker.mjs";
import {
  getProductionSpec,
  keyPlan,
  keyProfile,
  listProductionSpecs,
  readAndReconcileHistory
} from "./storage_v2.mjs";

export * from "./constants.mjs";
export * from "./industry_validator.mjs";
export * from "./read_adapter.mjs";
export * from "./status_guards.mjs";
export * from "./storage_v2.mjs";
export * from "./allocation_engine.mjs";
export * from "./duplicate_checker.mjs";
export * from "./blueprint_builder.mjs";
export * from "./info_verification.mjs";
export * from "./owner_request_engine.mjs";
export * from "./strategy_conflict_checker.mjs";
export * from "./phase3_orchestrator.mjs";
export * from "./replan_manager.mjs";
export * from "./phase5_actions.mjs";
export * from "./openai_pipeline.mjs";

/**
 * partner-annual-plans.mjs から呼び出される Phase 1 v2 アクションハンドラ
 * 戻り値: { status: number, payload: object } または null（v2アクションでない場合）
 */
export async function handleV2Phase1Action({
  action,
  body,
  shopId,
  year,
  store,
  env = process.env,
  callOpenAiJson,
  monthlyVideoRequests = []
}) {
  if (!String(action || "").startsWith("v2_")) {
    return null;
  }

  // Feature Flag ガード
  if (!isSnsEngineV2Enabled(env)) {
    return {
      status: 404,
      payload: {
        ok: false,
        error_code: "SNS_ENGINE_V2_DISABLED",
        message: "SNS自動企画エンジン v2 は現在の環境で無効（Feature Flag OFF）です。"
      }
    };
  }

  // 特別枠店舗（C005 / C006）除外ガード
  if (isExcludedSpecialShop(shopId)) {
    return {
      status: 403,
      payload: {
        ok: false,
        error_code: "SPECIAL_SHOP_EXCLUDED",
        shop_id: shopId,
        message: `事業者 ${shopId} は特別枠のため、通常店舗向けSNS自動企画エンジンの対象外です。個別手動企画フローをご利用ください。`
      }
    };
  }

  // 1. Phase 1 稼働状態＆排他制御制約メタデータの確認（読み取り専用）
  if (action === "v2_status") {
    const specs = await listProductionSpecs(store);
    return {
      status: 200,
      payload: {
        ok: true,
        phase: "phase_1",
        engine_v2_enabled: true,
        shop_id: shopId,
        year,
        production_specs_count: specs.length,
        concurrency_guarantee: CONCURRENCY_GUARANTEE_META
      }
    };
  }

  // 2. 動画制作仕様一覧の取得（読み取り専用）
  if (action === "v2_list_production_specs") {
    const specs = await listProductionSpecs(store);
    return {
      status: 200,
      payload: { ok: true, production_specs: specs }
    };
  }

  // 3. 既存データの非破壊・読み取り互換アダプタ変換プレビュー（既存キーを一切書き換えない）
  if (action === "v2_read_adapted") {
    const rawProfile = await store.get(keyProfile(shopId), { type: "json" }).catch(() => null);
    const rawPlan = await store.get(keyPlan(shopId, year), { type: "json" }).catch(() => null);
    const { profile, legacy_strategy_candidate } = adaptLegacyProfile(rawProfile || {}, shopId);
    const plan = adaptLegacyPlan(rawPlan, { monthlyVideoRequests });
    const history = await readAndReconcileHistory(store, shopId, year, { persistRepair: false });

    return {
      status: 200,
      payload: {
        ok: true,
        read_only: true,
        shop_id: shopId,
        year,
        profile,
        legacy_strategy_candidate,
        plan,
        history_summary: history.index,
        concurrency_guarantee: CONCURRENCY_GUARANTEE_META
      }
    };
  }

  // 4. 7業種別の情報不足・項目別確認判定（読み取り専用）
  if (action === "v2_validate_info") {
    const rawProfile = body?.profile || (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const { profile } = adaptLegacyProfile(rawProfile, shopId);
    const mode = body?.mode === "owner_input" ? "owner_input" : "ai_omakase";
    const requireVerified = body?.require_verified !== false;
    const result = validateStoreInfoByIndustry(profile, profile.field_meta, {
      requireVerified,
      mode
    });
    return {
      status: result.http_status,
      payload: {
        ...result,
        shop_id: shopId
      }
    };
  }

  // 5. 企画保護ガードの事前判定（読み取り専用）
  if (action === "v2_check_plan_guard") {
    const result = checkPlanOperationGuard(
      body?.plan_item || {},
      body?.operation || "replan",
      {
        actorRole: body?.actor_role || "owner",
        reason: body?.reason || "",
        forceOverride: Boolean(body?.force_override)
      }
    );
    return {
      status: result.ok ? 200 : (result.http_status || 403),
      payload: result
    };
  }

  // 6. Phase 2: 年間48本・毎月4本 2段階制約最適化配分の実行（読み取り専用・Blobs書込なし）
  if (action === "v2_allocate_annual") {
    const result = allocateAnnual48Plans({
      genres: body?.genres || extractStrategyGenres(body?.strategy || {}),
      fixedSlots: body?.fixed_slots || [],
      ownerPreferences: body?.owner_preferences || [],
      defaultMonthlyCap: body?.default_monthly_cap ?? 2
    });
    return {
      status: result.http_status || (result.ok ? 200 : 422),
      payload: { ...result, shop_id: shopId, year }
    };
  }

  // 7. Phase 2: 6軸による年間48本重複チェック（読み取り専用）
  if (action === "v2_check_duplicates") {
    const result = checkSixAxisDuplicates(body?.plans || [], {
      titleSimilarityThreshold: body?.title_similarity_threshold,
      subjectAnnualLimit: body?.subject_annual_limit,
      coreSubjects: body?.core_subjects || []
    });
    return {
      status: 200,
      payload: { ...result, shop_id: shopId, year }
    };
  }

  // 8. Phase 2: 半期24本＋24本 設計図契約ビルダー（strategy.slots ⇔ genre_id 厳格連動・読み取り専用）
  if (action === "v2_build_blueprint_spec") {
    const strategy = body?.strategy || {};
    const genres = body?.genres || extractStrategyGenres(strategy);
    const allocationResult = body?.allocation_result || allocateAnnual48Plans({
      genres,
      fixedSlots: body?.fixed_slots || [],
      ownerPreferences: body?.owner_preferences || []
    });
    if (!allocationResult.ok) {
      return {
        status: allocationResult.http_status || 422,
        payload: { ...allocationResult, shop_id: shopId, year }
      };
    }
    const spec = await getProductionSpec(store, body?.production_spec_id);
    const half = body?.half === "second" ? "second" : "first";
    const built = buildHalfYearBlueprintSpec({
      half,
      strategy,
      allocationResult,
      productionSpec: spec,
      priorHalfBlueprints: body?.prior_half_blueprints || []
    });
    return {
      status: built.ok ? 200 : 400,
      payload: { ...built, shop_id: shopId, year, allocation_meta: allocationResult.optimization_meta }
    };
  }

  // 9. Phase 2: 既存店舗の情報確認・承認チェックリスト取得（完全読み取り専用・無断verified禁止）
  if (action === "v2_verification_checklist") {
    const rawProfile = body?.profile || (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const checklist = buildStoreVerificationChecklist(rawProfile, shopId);
    return {
      status: 200,
      payload: checklist
    };
  }

  // 10. Phase 3: オーナー希望の構造化・未確認事実検出・戦略競合4段階判定（読み取り専用）
  if (action === "v2_analyze_owner_request") {
    const rawProfile = body?.profile || (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const strategy = body?.strategy || {};
    const scope = body?.scope || "annual";
    const targetMonth = body?.target_month ?? null;
    const rawText = String(body?.raw_text || "").trim();

    const structured = structureOwnerRequest(rawText, { strategy, profile: rawProfile, scope, targetMonth });
    const factCheck = detectUnverifiedFacts(structured, rawProfile, body?.confirmed_fact_values || []);
    const conflict = evaluateStrategyConflict({
      request: {
        scope,
        target_month: targetMonth,
        mode: rawText ? "owner_input" : "ai_omakase",
        raw_text: rawText,
        structured
      },
      strategy
    });

    return {
      status: conflict.http_status || 200,
      payload: {
        ok: conflict.ok,
        read_only: true,
        shop_id: shopId,
        year,
        scope,
        mode: rawText ? "owner_input" : "ai_omakase",
        structured,
        fact_check: factCheck,
        conflict
      }
    };
  }

  // 11. Phase 3: オーナー希望 / AIおまかせ × Phase 2 年間48本配分エンジン連動（読み取り専用ドライラン）
  if (action === "v2_plan_with_requests") {
    const rawProfile = body?.profile || (await store.get(keyProfile(shopId), { type: "json" }).catch(() => null)) || {};
    const result = planWithOwnerRequestsAndAllocation({
      year,
      profile: rawProfile,
      strategy: body?.strategy || {},
      ownerRequests: body?.owner_requests || [],
      existingPlans: body?.existing_plans || [],
      explicitFixedSlots: body?.fixed_slots || [],
      defaultMonthlyCap: body?.default_monthly_cap ?? 2
    });
    return {
      status: result.http_status || (result.ok ? 200 : 422),
      payload: { ...result, read_only: true, shop_id: shopId }
    };
  }

  // 12. Phase 4: 個別・月間・年間再企画 / 論理削除 / 復元 / 保護ガードのプレビュー実動作検証
  //     ※既存Blobsへ一切書き込まず、リクエスト単位の一時分離ストア上で実関数を実行する
  if (action === "v2_phase4_dryrun") {
    const mem = new Map();
    const epStore = {
      async get(k, opts = {}) {
        if (!mem.has(k)) return null;
        const raw = mem.get(k);
        return opts.type === "json" ? JSON.parse(raw) : raw;
      },
      async setJSON(k, v) { mem.set(k, JSON.stringify(v)); },
      async delete(k) { mem.delete(k); }
    };

    const seedPlans = Array.isArray(body?.plans) ? body.plans : [];
    await epStore.setJSON(keyPlan(shopId, year), {
      shop_id: shopId,
      year,
      revision: Number.isInteger(body?.revision) ? body.revision : 0,
      plans: seedPlans
    });

    const op = String(body?.op || "").trim();
    if (op === "monthly_list") {
      const doc = await epStore.get(keyPlan(shopId, year), { type: "json" });
      return { status: 200, payload: { ok: true, dry_run: true, ...listMonthlyPlans(doc, body?.month || 1) } };
    }
    if (op === "single_replan_and_adopt") {
      const gen = await generateSingleReplanDraft(epStore, {
        shopId, year, planId: body?.plan_id, expectedRevision: 0,
        ownerRequest: body?.owner_request || null,
        actorRole: body?.actor_role || "owner", actorId: body?.actor_id || shopId, reason: body?.reason || "個別再企画"
      });
      if (!gen.ok) return { status: gen.http_status || 400, payload: { ...gen, dry_run: true } };
      const adopted = await adoptReplanDrafts(epStore, {
        shopId, year, planIds: [body?.plan_id], expectedRevision: gen.revision,
        actorRole: body?.actor_role || "owner", actorId: body?.actor_id || shopId, reason: "比較後採用"
      });
      const hist = await readAndReconcileHistory(epStore, shopId, year);
      return {
        status: adopted.http_status || 200,
        payload: {
          ok: adopted.ok,
          dry_run: true,
          comparison: gen.comparison,
          adopted_status: adopted.adopted_items?.[0]?.plan_status,
          history_count: hist.entries.length,
          concurrency_guarantee: CONCURRENCY_GUARANTEE_META
        }
      };
    }
    if (op === "monthly_replan") {
      const res = await generateMonthlyReplanDrafts(epStore, {
        shopId, year, month: body?.month || 1,
        targetPlanIds: body?.target_plan_ids ?? null,
        requestedGenreChanges: body?.requested_genre_changes ?? null,
        expectedRevision: 0,
        actorRole: body?.actor_role || "owner", actorId: body?.actor_id || shopId
      });
      return { status: res.http_status || (res.ok ? 200 : 400), payload: { ...res, dry_run: true } };
    }
    if (op === "annual_replan") {
      const res = await generateAnnualReplanDrafts(epStore, {
        shopId, year, strategy: body?.strategy || {},
        keepPlanIds: body?.keep_plan_ids || [],
        replanTargetPlanIds: body?.replan_target_plan_ids ?? null,
        expectedRevision: 0,
        actorRole: body?.actor_role || "owner", actorId: body?.actor_id || shopId
      });
      return { status: res.http_status || (res.ok ? 200 : 400), payload: { ...res, dry_run: true } };
    }
    if (op === "delete_and_restore") {
      const del = await deletePlanItemLogical(epStore, {
        shopId, year, planId: body?.plan_id, expectedRevision: 0,
        actorRole: body?.actor_role || "owner", actorId: body?.actor_id || shopId,
        reason: body?.reason || "", forceOverride: Boolean(body?.force_override),
        operation: body?.operation || "delete"
      });
      if (!del.ok) return { status: del.http_status || 403, payload: { ...del, dry_run: true } };
      const restored = await restorePlanFromHistory(epStore, {
        shopId, year, historyId: del.history_id, expectedRevision: del.revision,
        actorRole: body?.actor_role || "owner", actorId: body?.actor_id || shopId
      });
      const hist = await readAndReconcileHistory(epStore, shopId, year);
      return {
        status: restored.http_status || 200,
        payload: {
          ok: restored.ok,
          dry_run: true,
          physically_deleted: del.physically_deleted,
          audit_event_type: del.audit_event_type,
          restored_plan_ids: restored.restored_plan_ids,
          history_events: hist.entries.map((e) => e.event_type)
        }
      };
    }
    return { status: 400, payload: { ok: false, error_code: "UNSUPPORTED_PHASE4_OP" } };
  }

  // 13. Phase 5/6: 管理画面UI向け実永続化＆OpenAI生成パイプライン接続アクション群
  const p5Res = await handlePhase5PersistentAction({
    action,
    body,
    shopId,
    year,
    store,
    env,
    callOpenAiJson,
    monthlyVideoRequests
  });
  if (p5Res) return p5Res;

  return {
    status: 400,
    payload: { ok: false, error_code: "UNSUPPORTED_V2_ACTION", message: `Unsupported v2 action: ${action}` }
  };
}
