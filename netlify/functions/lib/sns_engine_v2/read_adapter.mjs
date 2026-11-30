// ============================================================================
// 既存データ読み取り互換アダプタ & partner_monthly_video 関連候補抽出 (Phase 1)
// ・既存 profile:${shopId} / plan:${shopId}:${year} を無断書き換えせずメモリ上で正規化
// ・既存 custom_sns_strategy は絶対に自動 approved にしない (pending_approval 扱い)
// ・既存 partner_monthly_video は関連候補抽出のみ（制作状態を自動変更しない）
// ============================================================================

import {
  DEFAULT_PRODUCTION_SPEC_ID,
  FIELD_SOURCE_TYPES,
  FIELD_VERIFICATION_STATUSES,
  INFO_STATUSES,
  PLAN_STATUSES,
  PROTECTION_REASONS,
  STRATEGY_STATUSES
} from "./constants.mjs";
import { buildFieldMetaEntry, normalizeIndustry } from "./industry_validator.mjs";

const PROFILE_TRACKED_FIELDS = [
  "store_name",
  "plan_industry",
  "plan_industry_other",
  "official_url",
  "google_maps_url",
  "sns_url",
  "instagram_collab_account",
  "address",
  "features",
  "main_products",
  "price_range",
  "target_customers",
  "seasonal_events"
];

/**
 * 既存 profile:${shopId} を非破壊で v2 構造へ正規化する。
 * - AI生成のみ / 既存旧データだけで info_status を verified にしない
 * - 既存 custom_sns_strategy は strategy_status = "pending_approval" として返す（自動 approved 禁止）
 */
export function adaptLegacyProfile(rawProfile = {}, shopId = "") {
  const src = rawProfile && typeof rawProfile === "object" ? rawProfile : {};
  const existingMeta = src.field_meta && typeof src.field_meta === "object" ? src.field_meta : {};

  const field_meta = {};
  for (const field of PROFILE_TRACKED_FIELDS) {
    if (existingMeta[field]) {
      field_meta[field] = buildFieldMetaEntry(existingMeta[field]);
    } else {
      const hasVal = Array.isArray(src[field])
        ? src[field].length > 0
        : String(src[field] || "").trim().length > 0;
      field_meta[field] = buildFieldMetaEntry({
        source_type: FIELD_SOURCE_TYPES.LEGACY_MIGRATED,
        verified_by: null,
        verified_at: null,
        verification_status: hasVal
          ? FIELD_VERIFICATION_STATUSES.UNVERIFIED
          : FIELD_VERIFICATION_STATUSES.NEEDS_INPUT
      });
    }
  }

  // 人間による明示確認記録がない限り info_status を verified にしない
  let info_status = INFO_STATUSES.DRAFT;
  if (src.info_status === INFO_STATUSES.VERIFIED && src.info_verified_by) {
    info_status = INFO_STATUSES.VERIFIED;
  } else if (src.info_status === INFO_STATUSES.NEEDS_INPUT) {
    info_status = INFO_STATUSES.NEEDS_INPUT;
  }

  const adaptedProfile = {
    ...src,
    shop_id: src.shop_id || shopId,
    plan_industry: normalizeIndustry(src.plan_industry),
    info_status,
    info_verified_by: src.info_verified_by || null,
    info_verified_at: src.info_verified_at || null,
    field_meta,
    _adapter_meta: {
      adapted_from_legacy: !src.schema_version || src.schema_version === "1.0",
      source_schema_version: src.schema_version || "legacy_v1"
    }
  };

  // 既存 custom_sns_strategy が存在しても絶対に自動 approved にしない
  let legacyStrategyCandidate = null;
  if (src.custom_sns_strategy && typeof src.custom_sns_strategy === "object") {
    legacyStrategyCandidate = {
      strategy_version: "legacy_candidate",
      strategy_status: STRATEGY_STATUSES.PENDING_APPROVAL,
      approved_by: null,
      approved_at: null,
      auto_approved: false,
      production_spec_id: DEFAULT_PRODUCTION_SPEC_ID,
      payload: src.custom_sns_strategy,
      notice: "既存の custom_sns_strategy は人間による明示承認記録がないため pending_approval（未承認）として読み込みました。"
    };
  }

  return {
    profile: adaptedProfile,
    legacy_strategy_candidate: legacyStrategyCandidate
  };
}

function normalizeTitleForCandidateMatch(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[\s　・、。！？!?\-ー―「」『』【】()（）]/g, "");
}

function parseMonthNumber(rawMonth) {
  if (typeof rawMonth === "number" && Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12) {
    return rawMonth;
  }
  const s = String(rawMonth || "").trim();
  const ym = s.match(/^\d{4}-(\d{1,2})/);
  if (ym) {
    const m = Number(ym[1]);
    return m >= 1 && m <= 12 ? m : null;
  }
  const mOnly = s.match(/^(\d{1,2})月?$/);
  if (mOnly) {
    const m = Number(mOnly[1]);
    return m >= 1 && m <= 12 ? m : null;
  }
  return null;
}

/**
 * 既存 partner_monthly_video 依頼データから関連候補を抽出する。
 * 【厳守仕様】
 * - 新規依頼で plan_id が厳密一致した場合のみ確定紐づけ (confirmed_match) とする。
 * - 既存依頼（plan_id なし）の月＋タイトル一致は、1件一致であっても確定紐づけにせず
 *   linked_production_candidates[] として返すのみ。
 * - 制作状態 (in_production / produced / published) への自動変更は絶対に行わない。
 */
export function extractLegacyProductionCandidates(planItem, monthlyVideoRequests = []) {
  const planId = String(planItem?.plan_id || "").trim();
  const planMonth = parseMonthNumber(planItem?.month);
  const normPlanTitle = normalizeTitleForCandidateMatch(planItem?.title);

  let confirmedMatch = null;
  const candidates = [];

  for (const req of Array.isArray(monthlyVideoRequests) ? monthlyVideoRequests : []) {
    if (!req || typeof req !== "object") continue;

    // 1. 新規制作依頼: plan_id の厳密一致のみ確定紐づけ
    if (planId && req.plan_id && String(req.plan_id).trim() === planId) {
      confirmedMatch = {
        request_id: req.request_id || req.id || null,
        plan_id: planId,
        status: req.status || null,
        matched_by: "exact_plan_id"
      };
      continue;
    }

    // 2. 既存依頼（plan_id 未設定）: 月＋タイトル類似による関連候補抽出のみ（確定扱い禁止）
    if (!req.plan_id) {
      const reqMonth = parseMonthNumber(req.month || req.target_month || req.video_month);
      const normReqTitle = normalizeTitleForCandidateMatch(req.title || req.video_title || req.request_title);
      const monthMatches = planMonth !== null && reqMonth !== null && planMonth === reqMonth;
      const titleMatches =
        normPlanTitle.length >= 4 &&
        normReqTitle.length >= 4 &&
        (normPlanTitle === normReqTitle ||
          normPlanTitle.includes(normReqTitle) ||
          normReqTitle.includes(normPlanTitle));

      if (monthMatches && titleMatches) {
        candidates.push({
          request_id: req.request_id || req.id || null,
          month: reqMonth,
          title: req.title || req.video_title || req.request_title || "",
          raw_status: req.status || "unknown",
          matched_by: "legacy_month_and_title_candidate",
          confirmed: false
        });
      }
    }
  }

  return {
    confirmed_match: confirmedMatch,
    linked_production_candidates: candidates,
    has_unconfirmed_candidates: candidates.length > 0,
    requires_admin_confirmation: candidates.length >= 2
  };
}

/**
 * 既存 plan:${shopId}:${year} を非破壊で v2 構造へ正規化する。
 * - 既存の review_status === "approved" または edited_by_store === true は
 *   plan_status = "adopted" かつ is_protected = true（保護対象）として扱う
 * - 保護状態 (is_protected / protection_reason) と制作状態 (plan_status) を独立管理
 * - 既存 partner_monthly_video 関連候補がある場合は制作状態を変更せず、警告＋保護対象とする
 */
export function adaptLegacyPlan(rawPlanDoc, options = {}) {
  if (!rawPlanDoc || typeof rawPlanDoc !== "object") return null;

  const monthlyVideoRequests = Array.isArray(options.monthlyVideoRequests)
    ? options.monthlyVideoRequests
    : [];

  const year = Number(rawPlanDoc.year) || new Date().getFullYear();
  const plans = Array.isArray(rawPlanDoc.plans) ? rawPlanDoc.plans : [];

  const adaptedPlans = plans.map((item, idx) => {
    const planNo = Number(item.plan_no) || idx + 1;
    const month = Number(item.month) || Math.ceil(planNo / 4);
    const slotInMonth = Number(item.slot_in_month) || ((planNo - 1) % 4) + 1;
    const planId = item.plan_id || `legacy_${rawPlanDoc.shop_id || "shop"}_${year}_${String(planNo).padStart(2, "0")}`;

    // 既存ステータス変換（未設定時のみ旧 review_status / edited_by_store から安全にマップ）
    let planStatus = item.plan_status;
    if (!planStatus) {
      if (item.review_status === "approved" || item.edited_by_store === true) {
        planStatus = PLAN_STATUSES.ADOPTED;
      } else {
        planStatus = PLAN_STATUSES.UNREVIEWED;
      }
    }

    // 保護状態（制作状態とは独立管理）
    let isProtected = Boolean(item.is_protected);
    let protectionReason = item.protection_reason || PROTECTION_REASONS.NONE;

    if (!isProtected && (item.edited_by_store === true || item.review_status === "approved")) {
      isProtected = true;
      protectionReason = PROTECTION_REASONS.LEGACY_EDITED_OR_APPROVED;
    }

    // partner_monthly_video との照合
    const matchResult = extractLegacyProductionCandidates(
      { ...item, plan_id: planId, month },
      monthlyVideoRequests
    );

    let productionRefId = item.production_ref_id || null;
    if (matchResult.confirmed_match) {
      // 新規依頼で plan_id が厳密一致した場合のみ確定紐づけ
      productionRefId = matchResult.confirmed_match.request_id;
    }

    // 既存依頼の関連候補がある場合は、制作状態(plan_status)は一切変更せず、保護状態のみON＋警告付与
    if (matchResult.has_unconfirmed_candidates) {
      isProtected = true;
      if (!protectionReason) {
        protectionReason = PROTECTION_REASONS.UNCONFIRMED_PRODUCTION_CANDIDATE;
      }
    }

    return {
      ...item,
      plan_id: planId,
      plan_no: planNo,
      month,
      slot_in_month: slotInMonth,
      strategy_version: item.strategy_version || rawPlanDoc.strategy_version || "legacy_unversioned",
      production_spec_id: item.production_spec_id || DEFAULT_PRODUCTION_SPEC_ID,
      plan_status: planStatus,
      is_protected: isProtected,
      protection_reason: protectionReason,
      production_ref_id: productionRefId,
      linked_production_candidates: matchResult.linked_production_candidates,
      production_candidate_warning: matchResult.has_unconfirmed_candidates,
      requires_admin_confirmation: matchResult.requires_admin_confirmation,
      replan_draft: item.replan_draft || null
    };
  });

  return {
    ...rawPlanDoc,
    revision: Number.isInteger(rawPlanDoc.revision) ? rawPlanDoc.revision : 0,
    last_transaction_id: rawPlanDoc.last_transaction_id || null,
    strategy_version: rawPlanDoc.strategy_version || "legacy_unversioned",
    production_spec_id: rawPlanDoc.production_spec_id || DEFAULT_PRODUCTION_SPEC_ID,
    plans: adaptedPlans,
    _adapter_meta: {
      adapted_from_legacy: !rawPlanDoc.schema_version || rawPlanDoc.schema_version === "1.0",
      source_schema_version: rawPlanDoc.schema_version || "legacy_v1"
    }
  };
}
