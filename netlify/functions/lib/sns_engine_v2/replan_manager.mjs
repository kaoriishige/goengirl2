// ============================================================================
// Phase 4: 個別・月間・年間の再企画 / 比較 / 採用・差し戻し / 論理削除・空き枠 /
//          制作済み・公開済み保護 / 管理者例外処理 / 履歴・復元エンジン
//
// ・再企画案の生成だけでは現行企画を変更しない（採用時に初めて差し替え）
// ・採用後の企画状態は原則 adopted とする
// ・削除は物理削除を禁止し、論理削除 (deleted + 空き枠管理) とする
// ・すべての変更は Write-Ahead History + 楽観的ロック (expected_revision) で整合記録
// ============================================================================

import { allocateAnnual48Plans } from "./allocation_engine.mjs";
import { extractStrategyGenres } from "./blueprint_builder.mjs";
import {
  CONCURRENCY_GUARANTEE_META,
  HISTORY_EVENT_TYPES,
  PLAN_STATUSES,
  PROTECTION_REASONS
} from "./constants.mjs";
import { checkPlanOperationGuard } from "./status_guards.mjs";
import {
  acquireGenerationLock,
  keyPlan,
  readAndReconcileHistory,
  releaseGenerationLock,
  updatePlanWithWriteAheadHistory
} from "./storage_v2.mjs";

const AUTO_LOCKED_STATUSES = new Set([
  PLAN_STATUSES.IN_PRODUCTION,
  PLAN_STATUSES.PRODUCED,
  PLAN_STATUSES.PUBLISHED
]);

function defaultCandidateBuilder(currentItem, ctx = {}) {
  const ver = Number(currentItem?.replan_count || 0) + 1;
  const reqHint = ctx.ownerRequestText ? `（希望反映: ${ctx.ownerRequestText.slice(0, 30)}）` : "（AIおまかせ新規切り口）";
  const nextGenreId = ctx.assignedGenreId || currentItem?.genre_id || "g1";
  return {
    title: `${currentItem?.month || 1}月 再企画案v${ver}: ${currentItem?.title || "空き枠補充企画"}${reqHint}`,
    genre_id: nextGenreId,
    purpose: currentItem?.purpose || "視聴者の保存・来店を促す価値提供",
    summary: `既存企画とは異なる切り口で再構築した再企画案v${ver}`,
    story_40s: currentItem?.story_40s || "0-10sフック / 10-20s展開 / 20-30s深掘り / 30-40s保存喚起",
    primary_subject: `${currentItem?.primary_subject || "店舗強み"}_新切り口v${ver}`,
    angle_type: `再企画切り口v${ver}`,
    replan_count: ver,
    generated_at: new Date().toISOString()
  };
}

export function buildPlanComparison(currentItem, candidateDraft) {
  const fields = ["title", "genre_id", "purpose", "summary", "story_40s", "primary_subject", "angle_type"];
  const diffFields = [];
  for (const f of fields) {
    if (String(currentItem?.[f] ?? "") !== String(candidateDraft?.[f] ?? "")) {
      diffFields.push({
        field: f,
        before: currentItem?.[f] ?? null,
        after: candidateDraft?.[f] ?? null
      });
    }
  }
  return {
    plan_id: currentItem?.plan_id || null,
    plan_no: currentItem?.plan_no || null,
    month: currentItem?.month || null,
    slot_in_month: currentItem?.slot_in_month || null,
    current: currentItem,
    candidate: candidateDraft,
    diff_fields: diffFields
  };
}

// ----------------------------------------------------------------------------
// A. 個別企画: 1本単位の再企画案生成（現行企画は変更しない）
// ----------------------------------------------------------------------------
export async function generateSingleReplanDraft(store, {
  shopId,
  year,
  planId,
  expectedRevision,
  candidateBuilder = defaultCandidateBuilder,
  ownerRequest = null,
  actorRole = "owner",
  actorId = "owner",
  reason = "個別再企画",
  forceOverride = false
}) {
  let comparison = null;

  const res = await updatePlanWithWriteAheadHistory(store, {
    shopId,
    year,
    expectedRevision,
    mutatePlanDoc: (doc) => {
      const idx = (doc.plans || []).findIndex((p) => p.plan_id === planId);
      if (idx < 0) {
        return { ok: false, http_status: 404, error_code: "PLAN_ITEM_NOT_FOUND", message: "対象企画が見つかりません。" };
      }
      const current = doc.plans[idx];

      // 制作済み・公開済み保護ガード
      const guard = checkPlanOperationGuard(current, "replan", { actorRole, reason, forceOverride });
      if (!guard.ok) return guard;

      const candidate = candidateBuilder(current, {
        assignedGenreId: current.genre_id,
        ownerRequestText: ownerRequest?.raw_text || ""
      });

      const draftObj = {
        ...candidate,
        plan_status: PLAN_STATUSES.REPLAN_DRAFT,
        owner_request_id: ownerRequest?.request_id || null,
        owner_request_text: ownerRequest?.raw_text || null
      };

      // 現行企画の本文・plan_statusは一切変更せず、replan_draft フィールドのみへ保持
      const beforeItem = JSON.parse(JSON.stringify(current));
      doc.plans[idx] = {
        ...current,
        replan_draft: draftObj
      };
      comparison = buildPlanComparison(beforeItem, draftObj);

      return {
        ok: true,
        nextPlan: doc,
        beforeSnapshot: beforeItem,
        candidateSnapshot: draftObj,
        afterSnapshot: doc.plans[idx]
      };
    },
    historyMeta: {
      plan_id: planId,
      event_type: HISTORY_EVENT_TYPES.REPLAN_GENERATED,
      changed_by: `${actorRole}:${actorId}`,
      reason,
      owner_request_id: ownerRequest?.request_id || null,
      owner_request_text: ownerRequest?.raw_text || null
    }
  });

  if (!res.ok) return res;
  return { ...res, comparison };
}

// ----------------------------------------------------------------------------
// A-2. 再企画案の採用（差し替え -> 原則 adopted） / 差し戻し（現行企画維持）
// ----------------------------------------------------------------------------
export async function adoptReplanDrafts(store, {
  shopId,
  year,
  planIds = [],
  expectedRevision,
  actorRole = "owner",
  actorId = "owner",
  reason = "再企画案を採用"
}) {
  const idSet = new Set(Array.isArray(planIds) ? planIds : [planIds]);
  if (idSet.size === 0) {
    return { ok: false, http_status: 400, error_code: "PLAN_IDS_REQUIRED", message: "採用対象の plan_id を指定してください。" };
  }

  const adoptedItems = [];

  const res = await updatePlanWithWriteAheadHistory(store, {
    shopId,
    year,
    expectedRevision,
    mutatePlanDoc: (doc) => {
      const beforeSnapshots = [];
      const afterSnapshots = [];

      for (let i = 0; i < (doc.plans || []).length; i++) {
        const cur = doc.plans[i];
        if (!idSet.has(cur.plan_id)) continue;
        if (!cur.replan_draft) {
          return { ok: false, http_status: 400, error_code: "NO_REPLAN_DRAFT", message: `企画 ${cur.plan_id} に採用待ちの再企画案がありません。` };
        }
        const guard = checkPlanOperationGuard(cur, "replace", { actorRole, reason });
        if (!guard.ok) return guard;

        beforeSnapshots.push(JSON.parse(JSON.stringify(cur)));
        const draft = cur.replan_draft;
        const replaced = {
          ...cur,
          ...draft,
          plan_id: cur.plan_id,
          plan_no: cur.plan_no,
          month: cur.month,
          slot_in_month: cur.slot_in_month,
          plan_status: PLAN_STATUSES.ADOPTED, // 採用操作を行った企画は原則 adopted
          is_vacant_slot: false,
          replan_draft: null,
          adopted_by: `${actorRole}:${actorId}`,
          adopted_at: new Date().toISOString()
        };
        doc.plans[i] = replaced;
        afterSnapshots.push(replaced);
        adoptedItems.push(replaced);
      }

      if (adoptedItems.length === 0) {
        return { ok: false, http_status: 404, error_code: "PLAN_ITEM_NOT_FOUND", message: "対象の企画が見つかりません。" };
      }

      return {
        ok: true,
        nextPlan: doc,
        beforeSnapshot: beforeSnapshots.length === 1 ? beforeSnapshots[0] : beforeSnapshots,
        afterSnapshot: afterSnapshots.length === 1 ? afterSnapshots[0] : afterSnapshots
      };
    },
    historyMeta: {
      plan_id: idSet.size === 1 ? Array.from(idSet)[0] : "batch_adopt",
      event_type: HISTORY_EVENT_TYPES.ADOPTED_REPLACE,
      changed_by: `${actorRole}:${actorId}`,
      reason
    }
  });

  if (!res.ok) return res;
  return { ...res, adopted_count: adoptedItems.length, adopted_items: adoptedItems };
}

export async function rejectReplanDrafts(store, {
  shopId,
  year,
  planIds = [],
  expectedRevision,
  actorRole = "owner",
  actorId = "owner",
  reason = "現行企画を維持（再企画案を差し戻し）"
}) {
  const idSet = new Set(Array.isArray(planIds) ? planIds : [planIds]);
  const res = await updatePlanWithWriteAheadHistory(store, {
    shopId,
    year,
    expectedRevision,
    mutatePlanDoc: (doc) => {
      const rejectedDrafts = [];
      for (let i = 0; i < (doc.plans || []).length; i++) {
        const cur = doc.plans[i];
        if (!idSet.has(cur.plan_id) || !cur.replan_draft) continue;
        rejectedDrafts.push({ plan_id: cur.plan_id, draft: cur.replan_draft });
        // 現行企画の本文・ステータスは一切変更せず、replan_draft のみ破棄
        doc.plans[i] = { ...cur, replan_draft: null };
      }
      if (rejectedDrafts.length === 0) {
        return { ok: false, http_status: 404, error_code: "NO_REPLAN_DRAFT", message: "差し戻し対象の再企画案が見つかりません。" };
      }
      return {
        ok: true,
        nextPlan: doc,
        candidateSnapshot: rejectedDrafts
      };
    },
    historyMeta: {
      plan_id: idSet.size === 1 ? Array.from(idSet)[0] : "batch_reject",
      event_type: HISTORY_EVENT_TYPES.REPLAN_REJECTED,
      changed_by: `${actorRole}:${actorId}`,
      reason
    }
  });

  return res;
}

// ----------------------------------------------------------------------------
// D & E. 論理削除（空き枠管理・物理削除禁止） & 管理者限定例外処理
// ----------------------------------------------------------------------------
export async function deletePlanItemLogical(store, {
  shopId,
  year,
  planId,
  expectedRevision,
  actorRole = "owner",
  actorId = "owner",
  reason = "",
  forceOverride = false,
  operation = "delete" // "delete" | "admin_archive"
}) {
  let recordedEventType = HISTORY_EVENT_TYPES.DELETED;

  const res = await updatePlanWithWriteAheadHistory(store, {
    shopId,
    year,
    expectedRevision,
    mutatePlanDoc: (doc) => {
      const idx = (doc.plans || []).findIndex((p) => p.plan_id === planId);
      if (idx < 0) {
        return { ok: false, http_status: 404, error_code: "PLAN_ITEM_NOT_FOUND", message: "対象企画が見つかりません。" };
      }
      const cur = doc.plans[idx];

      // 制作済み・公開済み・保護状態の厳格ガード
      const guard = checkPlanOperationGuard(cur, operation, { actorRole, reason, forceOverride });
      if (!guard.ok) return guard;

      const beforeItem = JSON.parse(JSON.stringify(cur));
      const nowIso = new Date().toISOString();

      if (guard.mode === "admin_logical_archive") {
        recordedEventType = HISTORY_EVENT_TYPES.ADMIN_ARCHIVED;
      } else if (guard.mode === "admin_produced_override") {
        recordedEventType = HISTORY_EVENT_TYPES.PRODUCTION_LOCK_OVERRIDDEN;
      }

      // 物理削除は禁止。スロット構造 (plan_no, month, slot_in_month) を維持しつつ論理削除＋空き枠化
      doc.plans[idx] = {
        ...cur,
        plan_status: PLAN_STATUSES.DELETED,
        is_vacant_slot: true,
        is_protected: false,
        protection_reason: PROTECTION_REASONS.NONE,
        replan_draft: null,
        archived_by: `${actorRole}:${actorId}`,
        archived_at: nowIso,
        archive_reason: String(reason || "").trim(),
        archive_mode: guard.mode
      };

      return {
        ok: true,
        nextPlan: doc,
        beforeSnapshot: beforeItem,
        afterSnapshot: doc.plans[idx]
      };
    },
    historyMeta: {
      plan_id: planId,
      event_type: operation === "admin_archive" ? HISTORY_EVENT_TYPES.ADMIN_ARCHIVED : recordedEventType,
      changed_by: `${actorRole}:${actorId}`,
      reason
    }
  });

  if (!res.ok) return res;
  return {
    ...res,
    physically_deleted: false,
    slot_preserved_as_vacant: true,
    audit_event_type: recordedEventType
  };
}

// ----------------------------------------------------------------------------
// F. 変更履歴からの復元（単一企画 / 一括スナップショット対応・復元履歴も記録）
// ----------------------------------------------------------------------------
export async function restorePlanFromHistory(store, {
  shopId,
  year,
  historyId,
  expectedRevision,
  actorRole = "owner",
  actorId = "owner",
  reason = "履歴から復元"
}) {
  const hist = await readAndReconcileHistory(store, shopId, year);
  const targetEntry = (hist.all_entries || []).find(
    (e) => e.history_id === historyId && e.commit_status === "committed"
  );
  if (!targetEntry || !targetEntry.before_snapshot) {
    return { ok: false, http_status: 404, error_code: "HISTORY_ENTRY_NOT_FOUND", message: "復元可能な履歴エントリが見つかりません。" };
  }

  const restoreList = Array.isArray(targetEntry.before_snapshot)
    ? targetEntry.before_snapshot
    : [targetEntry.before_snapshot];

  const restoredIds = [];

  const res = await updatePlanWithWriteAheadHistory(store, {
    shopId,
    year,
    expectedRevision,
    mutatePlanDoc: (doc) => {
      const beforeCurrents = [];
      for (const snap of restoreList) {
        if (!snap?.plan_id) continue;
        const idx = (doc.plans || []).findIndex((p) => p.plan_id === snap.plan_id);
        if (idx < 0) continue;
        beforeCurrents.push(JSON.parse(JSON.stringify(doc.plans[idx])));
        doc.plans[idx] = {
          ...JSON.parse(JSON.stringify(snap)),
          is_vacant_slot: snap.plan_status === PLAN_STATUSES.DELETED,
          restored_from_history_id: historyId,
          restored_at: new Date().toISOString()
        };
        restoredIds.push(snap.plan_id);
      }

      if (restoredIds.length === 0) {
        return { ok: false, http_status: 404, error_code: "RESTORE_TARGET_NOT_FOUND", message: "復元対象のスロットが見つかりません。" };
      }

      return {
        ok: true,
        nextPlan: doc,
        beforeSnapshot: beforeCurrents.length === 1 ? beforeCurrents[0] : beforeCurrents,
        afterSnapshot: restoreList.length === 1 ? restoreList[0] : restoreList
      };
    },
    historyMeta: {
      plan_id: restoredIds.length === 1 ? restoredIds[0] : "batch_restore",
      event_type: HISTORY_EVENT_TYPES.RESTORED,
      changed_by: `${actorRole}:${actorId}`,
      reason: `${reason} (source: ${historyId})`
    }
  });

  if (!res.ok) return res;
  return { ...res, restored_plan_ids: restoredIds, source_history_id: historyId };
}

// ----------------------------------------------------------------------------
// B. 月間企画: 4本一覧 & 4本すべて / 選択N本の再企画（同一ジャンル枠原則）
// ----------------------------------------------------------------------------
export function listMonthlyPlans(planDoc, month) {
  const m = Number(month);
  const items = (planDoc?.plans || [])
    .filter((p) => Number(p.month) === m)
    .sort((a, b) => Number(a.slot_in_month) - Number(b.slot_in_month));

  const genreCounts = {};
  for (const it of items) {
    const gid = it.genre_id || "unassigned";
    genreCounts[gid] = (genreCounts[gid] || 0) + 1;
  }

  return {
    month: m,
    slot_count: items.length,
    genre_counts: genreCounts,
    vacant_count: items.filter((p) => p.plan_status === PLAN_STATUSES.DELETED || p.is_vacant_slot).length,
    protected_count: items.filter((p) => p.is_protected || AUTO_LOCKED_STATUSES.has(p.plan_status)).length,
    items
  };
}

export async function generateMonthlyReplanDrafts(store, {
  shopId,
  year,
  month,
  targetPlanIds = null, // null -> 変更可能な4本すべて, 配列 -> 選択本数のみ(例: 2本)
  requestedGenreChanges = null, // 例: [{ plan_id, new_genre_id }] -> 他月交換の承認フローへ誘導
  expectedRevision,
  candidateBuilder = defaultCandidateBuilder,
  ownerRequest = null,
  actorRole = "owner",
  actorId = "owner",
  reason = "月間再企画"
}) {
  const m = Number(month);
  if (!Number.isInteger(m) || m < 1 || m > 12) {
    return { ok: false, http_status: 400, error_code: "INVALID_MONTH", message: "有効な月（1〜12）を指定してください。" };
  }

  // ジャンル配分変更が要求された場合は、オーナー承認なしに他月を変更せず、年間部分交換フローへ誘導
  if (Array.isArray(requestedGenreChanges) && requestedGenreChanges.length > 0) {
    const curDoc = await store.get(keyPlan(shopId, year), { type: "json" }).catch(() => null);
    const swapSuggestions = [];
    if (curDoc?.plans) {
      for (const chg of requestedGenreChanges) {
        const target = curDoc.plans.find((p) => p.plan_id === chg.plan_id && Number(p.month) === m);
        if (!target || target.genre_id === chg.new_genre_id) continue;
        // 他月の未保護・未制作スロットから交換候補を検索
        const partner = curDoc.plans.find(
          (p) =>
            Number(p.month) !== m &&
            p.genre_id === chg.new_genre_id &&
            !p.is_protected &&
            !AUTO_LOCKED_STATUSES.has(p.plan_status)
        );
        swapSuggestions.push({
          source_month: m,
          source_plan_id: target.plan_id,
          from_genre: target.genre_id,
          to_genre: chg.new_genre_id,
          suggested_partner_month: partner ? partner.month : null,
          suggested_partner_plan_id: partner ? partner.plan_id : null
        });
      }
    }
    return {
      ok: false,
      http_status: 409,
      error_code: "MONTHLY_GENRE_CHANGE_REQUIRES_ANNUAL_SWAP",
      action: "require_annual_partial_swap_approval",
      other_months_auto_modified: false,
      swap_suggestions: swapSuggestions,
      message: "月間再企画では他月を無断変更しないため同一ジャンル枠内での再企画を原則としています。ジャンル配分を変更する場合は、提示された他月との交換案を確認のうえ年間部分交換として承認してください。"
    };
  }

  const comparisons = [];
  const skippedProtected = [];

  const res = await updatePlanWithWriteAheadHistory(store, {
    shopId,
    year,
    expectedRevision,
    mutatePlanDoc: (doc) => {
      const selectedSet = Array.isArray(targetPlanIds) ? new Set(targetPlanIds) : null;
      const beforeList = [];
      const draftList = [];

      for (let i = 0; i < (doc.plans || []).length; i++) {
        const cur = doc.plans[i];
        if (Number(cur.month) !== m) continue; // 他11ヶ月は一切不変
        if (selectedSet && !selectedSet.has(cur.plan_id)) continue;

        // 保護・制作中・制作済み・公開済みは自動除外
        if (cur.is_protected || AUTO_LOCKED_STATUSES.has(cur.plan_status)) {
          skippedProtected.push({
            plan_id: cur.plan_id,
            plan_status: cur.plan_status,
            protection_reason: cur.protection_reason || cur.plan_status
          });
          continue;
        }

        const beforeItem = JSON.parse(JSON.stringify(cur));
        const candidate = candidateBuilder(cur, {
          assignedGenreId: cur.genre_id, // 同一ジャンル枠維持
          ownerRequestText: ownerRequest?.raw_text || ""
        });
        const draftObj = {
          ...candidate,
          genre_id: cur.genre_id, // 同一ジャンル枠を強制維持
          plan_status: PLAN_STATUSES.REPLAN_DRAFT,
          owner_request_id: ownerRequest?.request_id || null,
          owner_request_text: ownerRequest?.raw_text || null
        };
        doc.plans[i] = { ...cur, replan_draft: draftObj };
        beforeList.push(beforeItem);
        draftList.push(draftObj);
        comparisons.push(buildPlanComparison(beforeItem, draftObj));
      }

      if (comparisons.length === 0) {
        return {
          ok: false,
          http_status: 409,
          error_code: "NO_REPLAN_ELIGIBLE_SLOTS",
          skipped_protected: skippedProtected,
          message: "指定月に再企画可能なスロットがありません（すべて保護または制作進行中です）。"
        };
      }

      return {
        ok: true,
        nextPlan: doc,
        beforeSnapshot: beforeList,
        candidateSnapshot: draftList
      };
    },
    historyMeta: {
      plan_id: `month_${m}_replan`,
      month: m,
      event_type: HISTORY_EVENT_TYPES.REPLAN_GENERATED,
      changed_by: `${actorRole}:${actorId}`,
      reason,
      owner_request_id: ownerRequest?.request_id || null,
      owner_request_text: ownerRequest?.raw_text || null
    }
  });

  if (!res.ok) return res;
  return {
    ...res,
    month: m,
    mode: Array.isArray(targetPlanIds) ? "selected_slots" : "all_eligible_in_month",
    replanned_count: comparisons.length,
    skipped_protected: skippedProtected,
    other_months_unchanged: true,
    comparisons
  };
}

// ----------------------------------------------------------------------------
// C. 年間企画: 48本再企画（保護・採用済み・制作進行中を自動保護し残余枠のみ再配分）
// ----------------------------------------------------------------------------
export async function generateAnnualReplanDrafts(store, {
  shopId,
  year,
  strategy,
  keepPlanIds = [],
  replanTargetPlanIds = null, // 明示的に再企画対象として選んだ adopted 企画等
  expectedRevision,
  candidateBuilder = defaultCandidateBuilder,
  ownerRequest = null,
  actorRole = "owner",
  actorId = "owner",
  reason = "年間再企画"
}) {
  const lockRes = await acquireGenerationLock(store, shopId, year, {
    scope: "annual_replan",
    startedBy: `${actorRole}:${actorId}`
  });
  if (!lockRes.ok) return lockRes;

  try {
    const curDoc = await store.get(keyPlan(shopId, year), { type: "json" }).catch(() => null);
    if (!curDoc || !Array.isArray(curDoc.plans) || curDoc.plans.length !== 48) {
      return { ok: false, http_status: 404, error_code: "ANNUAL_PLAN_NOT_FOUND", message: "年間48本の現行企画が見つかりません。" };
    }

    const genres = extractStrategyGenres(strategy?.payload || strategy || {});
    if (genres.length === 0) {
      return { ok: false, http_status: 400, error_code: "STRATEGY_GENRES_MISSING", message: "SNS戦略のジャンル定義が必要です。" };
    }

    const keepSet = new Set(keepPlanIds || []);
    const explicitReplanSet = Array.isArray(replanTargetPlanIds) ? new Set(replanTargetPlanIds) : null;

    // 保護対象 vs 再企画対象の分類
    // ・制作中/制作済み/公開済み/is_protected/keepPlanIds -> 強制保護
    // ・adopted（採用済み） -> 明示的に replanTargetPlanIds に含めない限り自動保護（無条件上書き禁止）
    const protectedSet = new Set();
    const fixedSlots = [];
    const validGenreIds = new Set(genres.map((g) => g.genre_id));

    for (const p of curDoc.plans) {
      const mustProtect =
        AUTO_LOCKED_STATUSES.has(p.plan_status) ||
        Boolean(p.is_protected) ||
        keepSet.has(p.plan_id) ||
        (p.plan_status === PLAN_STATUSES.ADOPTED && (!explicitReplanSet || !explicitReplanSet.has(p.plan_id)));

      if (mustProtect) {
        protectedSet.add(p.plan_id);
        const gid = validGenreIds.has(p.genre_id) ? p.genre_id : genres[0].genre_id;
        fixedSlots.push({ genre_id: gid, month: Number(p.month), count: 1 });
      }
    }

    // 残余枠を Phase 2 配分エンジンで厳密再配分
    const alloc = allocateAnnual48Plans({ genres, fixedSlots });
    if (!alloc.ok) {
      return { ...alloc, protected_count: protectedSet.size };
    }

    // 月ごとに「残余枠へ割り当てられた新ジャンルキュー」を作成
    const remainingGenresByMonth = new Map();
    for (let m = 1; m <= 12; m++) {
      const fixedInMonth = curDoc.plans.filter((p) => Number(p.month) === m && protectedSet.has(p.plan_id));
      const fixedGenreCounts = {};
      for (const fp of fixedInMonth) {
        const gid = validGenreIds.has(fp.genre_id) ? fp.genre_id : genres[0].genre_id;
        fixedGenreCounts[gid] = (fixedGenreCounts[gid] || 0) + 1;
      }

      const pool = [];
      for (const g of alloc.genres) {
        const totalInM = g.monthly_counts[m - 1];
        const remInM = Math.max(0, totalInM - (fixedGenreCounts[g.genre_id] || 0));
        for (let c = 0; c < remInM; c++) pool.push(g.genre_id);
      }
      remainingGenresByMonth.set(m, pool);
    }

    const preview48 = [];
    const targetPlanIds = [];

    const writeRes = await updatePlanWithWriteAheadHistory(store, {
      shopId,
      year,
      expectedRevision,
      mutatePlanDoc: (doc) => {
        const beforeList = [];
        const draftList = [];

        for (let i = 0; i < doc.plans.length; i++) {
          const cur = doc.plans[i];
          if (protectedSet.has(cur.plan_id)) {
            // 保護対象は1文字も変更しない
            preview48.push({
              plan_id: cur.plan_id,
              plan_no: cur.plan_no,
              month: cur.month,
              slot_in_month: cur.slot_in_month,
              genre_id: cur.genre_id,
              title: cur.title,
              protected: true,
              plan_status: cur.plan_status
            });
            continue;
          }

          const queue = remainingGenresByMonth.get(Number(cur.month)) || [];
          const assignedGenreId = queue.shift() || cur.genre_id || genres[0].genre_id;
          const beforeItem = JSON.parse(JSON.stringify(cur));
          const candidate = candidateBuilder(cur, {
            assignedGenreId,
            ownerRequestText: ownerRequest?.raw_text || ""
          });
          const draftObj = {
            ...candidate,
            genre_id: assignedGenreId,
            plan_status: PLAN_STATUSES.REPLAN_DRAFT,
            owner_request_id: ownerRequest?.request_id || null,
            owner_request_text: ownerRequest?.raw_text || null
          };

          // 現行企画は変更せず replan_draft のみ保存
          doc.plans[i] = { ...cur, replan_draft: draftObj };
          beforeList.push(beforeItem);
          draftList.push(draftObj);
          targetPlanIds.push(cur.plan_id);
          preview48.push({
            plan_id: cur.plan_id,
            plan_no: cur.plan_no,
            month: cur.month,
            slot_in_month: cur.slot_in_month,
            genre_id: assignedGenreId,
            title: draftObj.title,
            protected: false,
            plan_status: PLAN_STATUSES.REPLAN_DRAFT
          });
        }

        return {
          ok: true,
          nextPlan: doc,
          beforeSnapshot: beforeList,
          candidateSnapshot: draftList
        };
      },
      historyMeta: {
        plan_id: "annual_replan",
        event_type: HISTORY_EVENT_TYPES.REPLAN_GENERATED,
        changed_by: `${actorRole}:${actorId}`,
        reason
      }
    });

    if (!writeRes.ok) return writeRes;
    return {
      ...writeRes,
      protected_count: protectedSet.size,
      replanned_count: targetPlanIds.length,
      target_plan_ids: targetPlanIds,
      allocation_summary: {
        annual_total: alloc.annual_total,
        all_months_four: alloc.all_months_four,
        all_genres_match_quota: alloc.all_genres_match_quota
      },
      preview_48: preview48,
      concurrency_guarantee: CONCURRENCY_GUARANTEE_META
    };
  } finally {
    await releaseGenerationLock(store, shopId, year, lockRes.lock.lock_id);
  }
}
