// ============================================================================
// v2 ストレージ基盤: 楽観的ロック(revision) / generation_lock /
// Write-Ahead History (チャンク分割・復旧) / strategy & production_spec 管理
//
// 【重要: Netlify Blobs の排他制御に関する制約】
// Netlify Blobs は原子的 Compare-And-Swap (CAS) および複数キー間の
// ACID トランザクションをネイティブ提供しません。
// 本モジュールの revision チェック・generation_lock・Write-Ahead History は
// 「ベストエフォート楽観的競合検出＋整合復旧」であり、ミリ秒単位の完全同時書込を
// 100% 原子排他保証するものではありません。
// ============================================================================

import crypto from "node:crypto";
import {
  BUILTIN_PRODUCTION_SPECS,
  CONCURRENCY_GUARANTEE_META,
  DEFAULT_PRODUCTION_SPEC_ID,
  HISTORY_EVENT_TYPES,
  STRATEGY_STATUSES
} from "./constants.mjs";
import { validateStrategyTransition } from "./status_guards.mjs";

const DEFAULT_LOCK_TTL_MS = 5 * 60 * 1000; // 5分
const DEFAULT_HISTORY_CHUNK_SIZE = 200;

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

export function keyProfile(shopId) {
  return `profile:${shopId}`;
}
export function keyPlan(shopId, year) {
  return `plan:${shopId}:${year}`;
}
export function keyStrategy(shopId, version) {
  return `strategy:${shopId}:v${version}`;
}
export function keyStrategyIndex(shopId) {
  return `strategy_index:${shopId}`;
}
export function keyHistoryIndex(shopId, year) {
  return `plan_history_index:${shopId}:${year}`;
}
export function keyHistoryChunk(shopId, year, chunkNo) {
  return `plan_history:${shopId}:${year}:chunk_${chunkNo}`;
}
export function keyOwnerRequests(shopId) {
  return `owner_requests:${shopId}`;
}
export function keyProductionSpec(specId) {
  return `production_spec:${specId}`;
}
export function keyGenerationLock(shopId, year) {
  return `generation_lock:${shopId}:${year}`;
}

// ----------------------------------------------------------------------------
// 1. production_spec（動画制作仕様）の独立管理
// ----------------------------------------------------------------------------
export async function getProductionSpec(store, specId = DEFAULT_PRODUCTION_SPEC_ID) {
  const id = String(specId || DEFAULT_PRODUCTION_SPEC_ID).trim();
  const custom = await store.get(keyProductionSpec(id), { type: "json" }).catch(() => null);
  if (custom && typeof custom === "object") return custom;
  return BUILTIN_PRODUCTION_SPECS[id] || BUILTIN_PRODUCTION_SPECS[DEFAULT_PRODUCTION_SPEC_ID];
}

export async function listProductionSpecs(store) {
  const list = Object.values(BUILTIN_PRODUCTION_SPECS).map((s) => ({ ...s }));
  const customDefault = await store.get(keyProductionSpec(DEFAULT_PRODUCTION_SPEC_ID), { type: "json" }).catch(() => null);
  if (customDefault && typeof customDefault === "object") {
    const idx = list.findIndex((s) => s.spec_id === DEFAULT_PRODUCTION_SPEC_ID);
    if (idx >= 0) list[idx] = customDefault;
    else list.unshift(customDefault);
  }
  return list;
}

// ----------------------------------------------------------------------------
// 2. SNS戦略バージョン管理（strategy:${shopId}:v{N}）
//    ※ 戦略変更・承認を行っても既存 plan:${shopId}:${year} は一切自動変更しない
// ----------------------------------------------------------------------------
export async function createStrategyVersion(store, shopId, payload, { actorRole = "system_ai", actorId = "system_ai", productionSpecId = DEFAULT_PRODUCTION_SPEC_ID } = {}) {
  const idxKey = keyStrategyIndex(shopId);
  const indexDoc = (await store.get(idxKey, { type: "json" }).catch(() => null)) || {
    shop_id: shopId,
    latest_version: 0,
    approved_version: null,
    versions: []
  };

  const nextVersion = Number(indexDoc.latest_version || 0) + 1;
  const nowIso = new Date().toISOString();

  // 生成直後は必ず draft（自動 approved 完全禁止）
  const strategyDoc = {
    shop_id: shopId,
    strategy_version: `v${nextVersion}`,
    version_number: nextVersion,
    strategy_status: STRATEGY_STATUSES.DRAFT,
    production_spec_id: productionSpecId || DEFAULT_PRODUCTION_SPEC_ID,
    payload: payload || {},
    created_by: `${actorRole}:${actorId}`,
    created_at: nowIso,
    updated_at: nowIso,
    approved_by: null,
    approved_at: null,
    rejected_reason: null
  };

  await store.setJSON(keyStrategy(shopId, nextVersion), strategyDoc);

  indexDoc.latest_version = nextVersion;
  indexDoc.versions = [
    ...(Array.isArray(indexDoc.versions) ? indexDoc.versions : []),
    {
      strategy_version: strategyDoc.strategy_version,
      version_number: nextVersion,
      strategy_status: strategyDoc.strategy_status,
      created_at: nowIso,
      approved_at: null
    }
  ];
  await store.setJSON(idxKey, indexDoc);

  return { ok: true, strategy: strategyDoc, index: indexDoc };
}

export async function transitionStrategyStatus(store, shopId, versionNumber, { nextStatus, actorRole, actorId, reason = "" }) {
  const sKey = keyStrategy(shopId, versionNumber);
  const strategyDoc = await store.get(sKey, { type: "json" }).catch(() => null);
  if (!strategyDoc) {
    return { ok: false, http_status: 404, error_code: "STRATEGY_NOT_FOUND", message: "対象のSNS戦略が見つかりません。" };
  }

  const check = validateStrategyTransition({
    currentStatus: strategyDoc.strategy_status,
    nextStatus,
    actorRole,
    actorId
  });
  if (!check.ok) return check;

  const nowIso = new Date().toISOString();
  strategyDoc.strategy_status = nextStatus;
  strategyDoc.updated_at = nowIso;
  if (nextStatus === STRATEGY_STATUSES.APPROVED) {
    strategyDoc.approved_by = `${actorRole}:${actorId}`;
    strategyDoc.approved_at = nowIso;
  } else if (nextStatus === STRATEGY_STATUSES.REJECTED) {
    strategyDoc.rejected_reason = String(reason || "").trim();
  }

  await store.setJSON(sKey, strategyDoc);

  const idxKey = keyStrategyIndex(shopId);
  const indexDoc = (await store.get(idxKey, { type: "json" }).catch(() => null)) || {
    shop_id: shopId,
    latest_version: versionNumber,
    approved_version: null,
    versions: []
  };
  if (nextStatus === STRATEGY_STATUSES.APPROVED) {
    indexDoc.approved_version = strategyDoc.strategy_version;
  }
  indexDoc.versions = (indexDoc.versions || []).map((v) =>
    v.version_number === versionNumber
      ? { ...v, strategy_status: nextStatus, approved_at: strategyDoc.approved_at }
      : v
  );
  await store.setJSON(idxKey, indexDoc);

  // 【重要】既存の plan:${shopId}:${year} は一切更新しない（TC-16 保証）
  return { ok: true, strategy: strategyDoc, index: indexDoc };
}

// ----------------------------------------------------------------------------
// 3. generation_lock（同時再企画抑止用 TTL ロック・ベストエフォート）
// ----------------------------------------------------------------------------
export async function acquireGenerationLock(store, shopId, year, { scope = "annual", startedBy = "owner", ttlMs = DEFAULT_LOCK_TTL_MS, nowMs = Date.now() } = {}) {
  const lKey = keyGenerationLock(shopId, year);
  const existing = await store.get(lKey, { type: "json" }).catch(() => null);

  if (existing && existing.expires_at_ms && existing.expires_at_ms > nowMs) {
    return {
      ok: false,
      http_status: 409,
      error_code: "GENERATION_LOCKED",
      lock: existing,
      concurrency_guarantee: CONCURRENCY_GUARANTEE_META,
      message: `現在この店舗・年度で別の再企画処理（scope: ${existing.scope}）が実行中です。完了後にもう一度お試しください。`
    };
  }

  const lock = {
    lock_id: makeId("lock"),
    shop_id: shopId,
    year,
    scope,
    started_by: startedBy,
    acquired_at: new Date(nowMs).toISOString(),
    expires_at: new Date(nowMs + ttlMs).toISOString(),
    expires_at_ms: nowMs + ttlMs
  };

  await store.setJSON(lKey, lock);
  return {
    ok: true,
    lock,
    concurrency_guarantee: CONCURRENCY_GUARANTEE_META
  };
}

export async function releaseGenerationLock(store, shopId, year, lockId) {
  const lKey = keyGenerationLock(shopId, year);
  const existing = await store.get(lKey, { type: "json" }).catch(() => null);
  if (!existing) return { ok: true, released: false };
  if (lockId && existing.lock_id !== lockId) {
    return {
      ok: false,
      http_status: 409,
      error_code: "LOCK_OWNER_MISMATCH",
      message: "別の処理が保持しているロックは解放できません。"
    };
  }
  await store.delete(lKey).catch(() => {});
  return { ok: true, released: true };
}

// ----------------------------------------------------------------------------
// 4. Write-Ahead History（チャンク分割・楽観的ロック revision・自動整合復旧）
// ----------------------------------------------------------------------------
async function appendHistoryChunkEntry(store, shopId, year, entry, chunkSize = DEFAULT_HISTORY_CHUNK_SIZE) {
  const idxKey = keyHistoryIndex(shopId, year);
  const indexDoc = (await store.get(idxKey, { type: "json" }).catch(() => null)) || {
    shop_id: shopId,
    year,
    latest_chunk: 1,
    total_entries: 0,
    chunks: [{ chunk_no: 1, count: 0 }]
  };

  let targetChunkNo = Number(indexDoc.latest_chunk || 1);
  let chunkKey = keyHistoryChunk(shopId, year, targetChunkNo);
  let chunkDoc = (await store.get(chunkKey, { type: "json" }).catch(() => null)) || {
    shop_id: shopId,
    year,
    chunk_no: targetChunkNo,
    entries: []
  };

  if (chunkDoc.entries.length >= chunkSize) {
    targetChunkNo += 1;
    chunkKey = keyHistoryChunk(shopId, year, targetChunkNo);
    chunkDoc = {
      shop_id: shopId,
      year,
      chunk_no: targetChunkNo,
      entries: []
    };
    indexDoc.latest_chunk = targetChunkNo;
    indexDoc.chunks = [...(indexDoc.chunks || []), { chunk_no: targetChunkNo, count: 0 }];
  }

  chunkDoc.entries.push(entry);
  await store.setJSON(chunkKey, chunkDoc);

  indexDoc.total_entries = Number(indexDoc.total_entries || 0) + 1;
  indexDoc.chunks = (indexDoc.chunks || []).map((c) =>
    c.chunk_no === targetChunkNo ? { ...c, count: chunkDoc.entries.length } : c
  );
  await store.setJSON(idxKey, indexDoc);

  return { chunkNo: targetChunkNo, chunkKey };
}

async function markHistoryEntryStatus(store, chunkKey, historyId, commitStatus) {
  const chunkDoc = await store.get(chunkKey, { type: "json" }).catch(() => null);
  if (!chunkDoc || !Array.isArray(chunkDoc.entries)) return false;
  let updated = false;
  chunkDoc.entries = chunkDoc.entries.map((e) => {
    if (e.history_id === historyId) {
      updated = true;
      return { ...e, commit_status: commitStatus, committed_at: new Date().toISOString() };
    }
    return e;
  });
  if (updated) {
    await store.setJSON(chunkKey, chunkDoc);
  }
  return updated;
}

/**
 * 楽観的ロック (expected_revision) ＋ Write-Ahead History (Step A -> B -> C) による
 * 現行企画の安全な更新（差し替え・削除・管理者アーカイブ・例外解除・復元 共通）
 */
export async function updatePlanWithWriteAheadHistory(store, {
  shopId,
  year,
  expectedRevision,
  mutatePlanDoc,
  historyMeta = {},
  chunkSize = DEFAULT_HISTORY_CHUNK_SIZE,
  simulateFailureAt = null // テスト専用: "step_b" | "step_c"
}) {
  const pKey = keyPlan(shopId, year);
  const currentPlan = await store.get(pKey, { type: "json" }).catch(() => null);
  if (!currentPlan) {
    return { ok: false, http_status: 404, error_code: "PLAN_NOT_FOUND", message: "対象の年間企画が見つかりません。" };
  }

  const currentRevision = Number.isInteger(currentPlan.revision) ? currentPlan.revision : 0;
  if (expectedRevision !== currentRevision) {
    return {
      ok: false,
      http_status: 409,
      error_code: "REVISION_CONFLICT",
      expected_revision: expectedRevision,
      actual_revision: currentRevision,
      concurrency_guarantee: CONCURRENCY_GUARANTEE_META,
      message: "別の画面または操作によって企画が更新されています。最新データを再読み込みしてからやり直してください。"
    };
  }

  const beforeClone = JSON.parse(JSON.stringify(currentPlan));
  const mutationResult = mutatePlanDoc(JSON.parse(JSON.stringify(currentPlan)));
  if (!mutationResult || mutationResult.ok === false) {
    return mutationResult || { ok: false, http_status: 400, error_code: "MUTATION_FAILED" };
  }

  const nextPlan = mutationResult.nextPlan;
  const transactionId = makeId("tx");
  const historyId = makeId("hist");
  const nowIso = new Date().toISOString();

  nextPlan.revision = currentRevision + 1;
  nextPlan.last_transaction_id = transactionId;
  nextPlan.updated_at = nowIso;

  const historyEntry = {
    history_id: historyId,
    transaction_id: transactionId,
    commit_status: "pending",
    plan_id: historyMeta.plan_id || null,
    month: historyMeta.month || null,
    slot_in_month: historyMeta.slot_in_month || null,
    event_type: historyMeta.event_type || HISTORY_EVENT_TYPES.EDITED,
    before_snapshot: mutationResult.beforeSnapshot ?? beforeClone,
    candidate_snapshot: mutationResult.candidateSnapshot ?? null,
    after_snapshot: mutationResult.afterSnapshot ?? nextPlan,
    changed_at: nowIso,
    changed_by: historyMeta.changed_by || "owner:unknown",
    reason: String(historyMeta.reason || "").trim(),
    owner_request_id: historyMeta.owner_request_id || null,
    owner_request_text: historyMeta.owner_request_text || null,
    strategy_version: historyMeta.strategy_version || nextPlan.strategy_version || "legacy_unversioned",
    production_spec_id: historyMeta.production_spec_id || nextPlan.production_spec_id || DEFAULT_PRODUCTION_SPEC_ID
  };

  // Step A: 履歴先行書き込み (pending)
  const { chunkKey, chunkNo } = await appendHistoryChunkEntry(store, shopId, year, historyEntry, chunkSize);

  // Step B: 正本更新 (expected_revision 反映済み)
  try {
    if (simulateFailureAt === "step_b") {
      throw new Error("SIMULATED_STEP_B_FAILURE");
    }
    await store.setJSON(pKey, nextPlan);
  } catch (err) {
    // Step B 失敗時は現行企画は無傷。Step A の pending 履歴は aborted としてマーク試行
    await markHistoryEntryStatus(store, chunkKey, historyId, "aborted").catch(() => {});
    return {
      ok: false,
      http_status: 500,
      error_code: "PLAN_WRITE_FAILED",
      transaction_id: transactionId,
      recovery_note: "正本更新に失敗したため現行企画は未変更です。先行履歴は aborted 扱いとなります。",
      error: err?.message || "Plan write failed"
    };
  }

  // Step C: 履歴確定 (committed)
  let stepCWarning = null;
  try {
    if (simulateFailureAt === "step_c") {
      throw new Error("SIMULATED_STEP_C_FAILURE");
    }
    await markHistoryEntryStatus(store, chunkKey, historyId, "committed");
  } catch (err) {
    // Step B は成功済みのため、次回読込時の reconcileHistoryWithPlan で自動整合復旧される
    stepCWarning = "HISTORY_COMMIT_PENDING_AUTO_RECONCILE";
  }

  return {
    ok: true,
    http_status: 200,
    plan: nextPlan,
    revision: nextPlan.revision,
    transaction_id: transactionId,
    history_id: historyId,
    history_chunk_no: chunkNo,
    warning: stepCWarning,
    concurrency_guarantee: CONCURRENCY_GUARANTEE_META
  };
}

/**
 * Write-Ahead History 読込時整合復旧:
 * - pending のまま残った履歴について、plan.last_transaction_id と一致すれば committed へ自動昇格
 * - 一致しない古い pending 残骸は aborted とみなして有効履歴から除外
 */
export async function readAndReconcileHistory(store, shopId, year, { chunkNo = null, persistRepair = true } = {}) {
  const planDoc = await store.get(keyPlan(shopId, year), { type: "json" }).catch(() => null);
  const idxDoc = await store.get(keyHistoryIndex(shopId, year), { type: "json" }).catch(() => null);
  if (!idxDoc) {
    return { index: null, chunk_no: null, entries: [], reconciled_count: 0 };
  }

  const targetChunk = chunkNo || idxDoc.latest_chunk || 1;
  const cKey = keyHistoryChunk(shopId, year, targetChunk);
  const chunkDoc = await store.get(cKey, { type: "json" }).catch(() => null);
  if (!chunkDoc || !Array.isArray(chunkDoc.entries)) {
    return { index: idxDoc, chunk_no: targetChunk, entries: [], reconciled_count: 0 };
  }

  let reconciledCount = 0;
  let dirty = false;

  const repairedEntries = chunkDoc.entries.map((entry) => {
    if (entry.commit_status !== "pending") return entry;
    if (planDoc && planDoc.last_transaction_id && planDoc.last_transaction_id === entry.transaction_id) {
      reconciledCount += 1;
      dirty = true;
      return {
        ...entry,
        commit_status: "committed",
        reconciled_at: new Date().toISOString()
      };
    }
    dirty = true;
    return {
      ...entry,
      commit_status: "aborted",
      reconciled_at: new Date().toISOString()
    };
  });

  if (dirty && persistRepair) {
    await store.setJSON(cKey, { ...chunkDoc, entries: repairedEntries }).catch(() => {});
  }

  const validEntries = repairedEntries.filter((e) => e.commit_status === "committed");
  return {
    index: idxDoc,
    chunk_no: targetChunk,
    entries: validEntries,
    all_entries: repairedEntries,
    reconciled_count: reconciledCount
  };
}
