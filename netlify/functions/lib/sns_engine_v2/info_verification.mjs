// ============================================================================
// 既存店舗の情報確認・承認フロー (Phase 2)
// ・既存店舗の info_status = draft を無断で verified に変更しない
// ・オーナーまたは管理者が既存情報を確認・一括/個別承認して安全に verified へ
//   進める導線を提供し、既存店舗の企画生成が不必要に停止することを防ぐ
// ・既存の plan:${shopId}:${year}・48本企画・編集履歴・承認状態には一切触れない
// ============================================================================

import {
  FIELD_VERIFICATION_STATUSES,
  INFO_STATUSES
} from "./constants.mjs";
import {
  buildFieldMetaEntry,
  validateStoreInfoByIndustry
} from "./industry_validator.mjs";
import { adaptLegacyProfile } from "./read_adapter.mjs";
import { guardNoAutoApproval } from "./status_guards.mjs";
import { keyProfile } from "./storage_v2.mjs";

/**
 * 既存店舗が確認・承認すべき項目のチェックリストを生成する（完全読み取り専用）
 */
export function buildStoreVerificationChecklist(rawProfile = {}, shopId = "") {
  const { profile, legacy_strategy_candidate } = adaptLegacyProfile(rawProfile, shopId);
  const validation = validateStoreInfoByIndustry(profile, profile.field_meta, {
    requireVerified: true,
    mode: "ai_omakase"
  });

  const missingSet = new Set(validation.missing_fields.map((f) => f.field));
  const unverifiedSet = new Set(validation.unverified_fields.map((f) => f.field));

  const readyToConfirm = validation.unverified_fields.map((u) => ({
    field: u.field,
    label: u.label,
    current_value: profile[u.field] || "",
    source_type: profile.field_meta?.[u.field]?.source_type || "legacy_migrated",
    action: "confirm_existing_value"
  }));

  return {
    ok: true,
    read_only: true,
    shop_id: shopId,
    industry: validation.industry,
    current_info_status: profile.info_status,
    can_generate_immediately: validation.ok,
    can_verify_by_one_click_confirm: validation.missing_fields.length === 0 && readyToConfirm.length > 0,
    missing_fields: validation.missing_fields,
    ready_to_confirm_fields: readyToConfirm,
    legacy_strategy_requires_approval: Boolean(legacy_strategy_candidate),
    guidance: validation.ok
      ? "すべての必須項目が確認済みです。そのまま企画生成へ進めます。"
      : (missingSet.size > 0
          ? `不足項目（${missingSet.size}件）を入力のうえ、確認ボタンを実行してください。`
          : `既存の店舗情報は揃っています。未確認の${unverifiedSet.size}項目を確認・承認すると企画生成が可能になります。`)
  };
}

/**
 * 人間（オーナーまたは管理者）による明示的な項目確認・承認を記録する。
 * ・AI/システムからの呼び出しは guardNoAutoApproval で拒否する。
 * ・値が空の項目は verified にせず needs_input のまま保護する。
 * ・既存の plan:${shopId}:${year} には一切触れない。
 */
export async function confirmStoreInfoByHuman(store, shopId, {
  fieldKeys = [],
  confirmAllExisting = false,
  actorRole = "owner",
  actorId = ""
} = {}) {
  const guard = guardNoAutoApproval({
    actorRole,
    targetType: "info",
    targetStatus: INFO_STATUSES.VERIFIED
  });
  if (!guard.ok) return guard;

  if (!String(actorId || "").trim()) {
    return {
      ok: false,
      http_status: 400,
      error_code: "VERIFIER_ID_REQUIRED",
      message: "店舗情報を確認済みにするには確認者IDの記録が必須です。"
    };
  }

  const pKey = keyProfile(shopId);
  const rawProfile = await store.get(pKey, { type: "json" }).catch(() => null);
  if (!rawProfile) {
    return {
      ok: false,
      http_status: 404,
      error_code: "PROFILE_NOT_FOUND",
      message: "対象の店舗プロフィールが見つかりません。"
    };
  }

  const { profile } = adaptLegacyProfile(rawProfile, shopId);
  const nowIso = new Date().toISOString();
  const verifierTag = `${actorRole}:${actorId}`;

  const targetKeys = confirmAllExisting
    ? Object.keys(profile.field_meta)
    : (Array.isArray(fieldKeys) ? fieldKeys : []);

  const confirmedFields = [];
  const nextFieldMeta = { ...profile.field_meta };

  for (const k of targetKeys) {
    if (!nextFieldMeta[k]) continue;
    const val = profile[k];
    const hasVal = Array.isArray(val) ? val.length > 0 : String(val || "").trim().length > 0;
    if (!hasVal) {
      nextFieldMeta[k] = buildFieldMetaEntry({
        ...nextFieldMeta[k],
        verification_status: FIELD_VERIFICATION_STATUSES.NEEDS_INPUT
      });
      continue;
    }
    nextFieldMeta[k] = buildFieldMetaEntry({
      source_type: nextFieldMeta[k].source_type,
      verified_by: verifierTag,
      verified_at: nowIso,
      verification_status: FIELD_VERIFICATION_STATUSES.VERIFIED
    });
    confirmedFields.push(k);
  }

  const recheck = validateStoreInfoByIndustry(profile, nextFieldMeta, {
    requireVerified: true,
    mode: "ai_omakase"
  });

  // 既存フィールドは破壊せず、確認メタのみ後方互換追記
  const updatedProfile = {
    ...rawProfile,
    info_status: recheck.computed_info_status,
    info_verified_by: recheck.ok ? verifierTag : (rawProfile.info_verified_by || null),
    info_verified_at: recheck.ok ? nowIso : (rawProfile.info_verified_at || null),
    field_meta: nextFieldMeta,
    updated_at: nowIso
  };

  await store.setJSON(pKey, updatedProfile);

  return {
    ok: true,
    http_status: 200,
    shop_id: shopId,
    confirmed_fields: confirmedFields,
    info_status: updatedProfile.info_status,
    can_generate_now: recheck.ok,
    remaining_missing: recheck.missing_fields,
    remaining_unverified: recheck.unverified_fields
  };
}
