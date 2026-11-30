// ============================================================================
// 店舗情報・SNS戦略・企画状態・保護状態の独立遷移＆保護ガード (Phase 1)
// ============================================================================

import {
  INFO_STATUSES,
  PLAN_STATUSES,
  STRATEGY_STATUSES
} from "./constants.mjs";

const ALLOWED_STRATEGY_TRANSITIONS = Object.freeze({
  [STRATEGY_STATUSES.DRAFT]: [STRATEGY_STATUSES.PENDING_APPROVAL],
  [STRATEGY_STATUSES.PENDING_APPROVAL]: [STRATEGY_STATUSES.APPROVED, STRATEGY_STATUSES.REJECTED],
  [STRATEGY_STATUSES.REJECTED]: [STRATEGY_STATUSES.DRAFT],
  [STRATEGY_STATUSES.APPROVED]: [] // 承認済み戦略は不変。改訂時は新規 v{N+1} (draft) を作成する
});

/**
 * AI・システムまたはオーナー希望入力による自動 verified / approved を機械ブロックする
 */
export function guardNoAutoApproval({ actorRole = "system_ai", targetType = "strategy", targetStatus = "" } = {}) {
  const isHuman = actorRole === "owner" || actorRole === "admin";
  if (targetType === "info" && targetStatus === INFO_STATUSES.VERIFIED && !isHuman) {
    return {
      ok: false,
      http_status: 403,
      error_code: "AUTO_VERIFICATION_FORBIDDEN",
      message: "AIまたは自動処理のみで店舗情報を verified にすることは禁止されています。人間による確認が必要です。"
    };
  }
  if (targetType === "strategy" && targetStatus === STRATEGY_STATUSES.APPROVED && !isHuman) {
    return {
      ok: false,
      http_status: 403,
      error_code: "AUTO_APPROVAL_FORBIDDEN",
      message: "AIまたは自動処理のみでSNS戦略を approved にすることは禁止されています。人間による明示的な承認が必要です。"
    };
  }
  return { ok: true };
}

/**
 * SNS戦略ステータスの遷移検証
 */
export function validateStrategyTransition({ currentStatus, nextStatus, actorRole, actorId }) {
  const autoGuard = guardNoAutoApproval({
    actorRole,
    targetType: "strategy",
    targetStatus: nextStatus
  });
  if (!autoGuard.ok) return autoGuard;

  const allowed = ALLOWED_STRATEGY_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    return {
      ok: false,
      http_status: 400,
      error_code: "INVALID_STRATEGY_TRANSITION",
      message: `SNS戦略のステータスを ${currentStatus} から ${nextStatus} へ遷移できません（承認済み戦略の改訂は新バージョン v{N+1} を作成してください）。`
    };
  }
  if (nextStatus === STRATEGY_STATUSES.APPROVED && !String(actorId || "").trim()) {
    return {
      ok: false,
      http_status: 400,
      error_code: "APPROVER_ID_REQUIRED",
      message: "SNS戦略を承認するには承認者IDの記録が必須です。"
    };
  }
  return { ok: true };
}

/**
 * 企画に対する操作可否チェック（制作済み・公開済み・保護状態・関連候補の統一ガード）
 * @param {object} planItem - 対象企画
 * @param {"replan"|"replace"|"delete"|"admin_archive"|"override_produced"} operation
 * @param {{ actorRole: "owner"|"admin", reason?: string, forceOverride?: boolean }} ctx
 */
export function checkPlanOperationGuard(planItem, operation, ctx = {}) {
  const status = planItem?.plan_status || PLAN_STATUSES.UNREVIEWED;
  const actorRole = ctx.actorRole || "owner";
  const reason = String(ctx.reason || "").trim();

  // 1. 公開済み企画（published）の削除・再企画ガード（7要件準拠）
  if (status === PLAN_STATUSES.PUBLISHED) {
    if (operation === "replan" || operation === "replace") {
      return {
        ok: false,
        http_status: 403,
        error_code: "PLAN_LOCKED_BY_PRODUCTION",
        message: "公開済み企画は再企画・上書きできません。新しい別企画として追加してください。"
      };
    }
    if (operation === "delete" || operation === "admin_archive") {
      // 要件1: 通常オーナー操作では削除不可
      if (actorRole !== "admin") {
        return {
          ok: false,
          http_status: 403,
          error_code: "PUBLISHED_DELETE_FORBIDDEN_FOR_OWNER",
          message: "通常のオーナー操作では公開済み企画を削除できません。"
        };
      }
      // 要件2・3: 管理者のみ例外的な論理アーカイブ可、理由必須
      if (operation !== "admin_archive") {
        return {
          ok: false,
          http_status: 403,
          error_code: "PUBLISHED_PHYSICAL_DELETE_FORBIDDEN",
          message: "公開済み企画は削除できません。管理者による例外的な論理アーカイブ（admin_archive）のみ許可されます。"
        };
      }
      if (!reason) {
        return {
          ok: false,
          http_status: 400,
          error_code: "ARCHIVE_REASON_REQUIRED",
          message: "公開済み企画の論理アーカイブには理由の入力が必須です。"
        };
      }
      return { ok: true, mode: "admin_logical_archive" };
    }
  }

  // 2. 制作済み企画（produced）の統一保護ガード（第4章4-5・第9章9-1準拠）
  if (status === PLAN_STATUSES.PRODUCED) {
    if (actorRole !== "admin") {
      return {
        ok: false,
        http_status: 403,
        error_code: "PLAN_LOCKED_BY_PRODUCTION",
        message: "制作済み企画は通常オーナー操作では上書き・再企画・削除できません。管理者権限による例外ロック解除が必要です。"
      };
    }
    if (!ctx.forceOverride) {
      return {
        ok: false,
        http_status: 403,
        error_code: "PRODUCED_EXPLICIT_OVERRIDE_REQUIRED",
        message: "制作済み企画を変更するには、管理者による明示的な例外ロック解除チェックが必要です。"
      };
    }
    if (!reason) {
      return {
        ok: false,
        http_status: 400,
        error_code: "OVERRIDE_REASON_REQUIRED",
        message: "制作済み企画の例外ロック解除には理由の入力が必須です。"
      };
    }
    return { ok: true, mode: "admin_produced_override" };
  }

  // 3. 保護状態（is_protected）による一括再企画・削除からの保護
  if (planItem?.is_protected && (operation === "bulk_replan" || operation === "delete")) {
    return {
      ok: false,
      http_status: 409,
      error_code: "PLAN_IS_PROTECTED",
      protection_reason: planItem.protection_reason || "owner_locked",
      message: `この企画は保護対象（理由: ${planItem.protection_reason || "owner_locked"}）のため操作をブロックしました。`
    };
  }

  return { ok: true, mode: "normal" };
}
