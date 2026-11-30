import test from "node:test";
import assert from "node:assert/strict";

import {
  ALLOWED_INDUSTRIES,
  CONCURRENCY_GUARANTEE_META,
  DEFAULT_PRODUCTION_SPEC_ID,
  FIELD_SOURCE_TYPES,
  FIELD_VERIFICATION_STATUSES,
  HISTORY_EVENT_TYPES,
  INFO_STATUSES,
  PLAN_STATUSES,
  PROTECTION_REASONS,
  STRATEGY_STATUSES,
  acquireGenerationLock,
  adaptLegacyPlan,
  adaptLegacyProfile,
  buildFieldMetaEntry,
  checkPlanOperationGuard,
  createStrategyVersion,
  guardNoAutoApproval,
  handleV2Phase1Action,
  isExcludedSpecialShop,
  isSnsEngineV2Enabled,
  keyPlan,
  keyProfile,
  listProductionSpecs,
  readAndReconcileHistory,
  releaseGenerationLock,
  transitionStrategyStatus,
  updatePlanWithWriteAheadHistory,
  validateStoreInfoByIndustry
} from "../netlify/functions/lib/sns_engine_v2/index.mjs";

function createMockBlobStore(initial = {}) {
  const map = new Map();
  for (const [k, v] of Object.entries(initial)) {
    map.set(k, JSON.stringify(v));
  }
  return {
    _map: map,
    async get(key, opts = {}) {
      if (!map.has(key)) return null;
      const raw = map.get(key);
      return opts.type === "json" ? JSON.parse(raw) : raw;
    },
    async setJSON(key, value) {
      map.set(key, JSON.stringify(value));
    },
    async delete(key) {
      map.delete(key);
    }
  };
}

// ----------------------------------------------------------------------------
// TC-15: 7業種別の情報不足判定 & 項目別 field_meta & AIおまかせ時の安全停止
// ----------------------------------------------------------------------------
test("TC-15: 現行7業種維持＆情報不足時はAIおまかせでもHTTP 422で安全停止する", () => {
  assert.equal(ALLOWED_INDUSTRIES.length, 7);

  for (const industry of ALLOWED_INDUSTRIES) {
    const res = validateStoreInfoByIndustry(
      { store_name: "テスト店舗", address: "栃木県那須塩原市", plan_industry: industry },
      {},
      { requireVerified: true, mode: "ai_omakase" }
    );
    assert.equal(res.ok, false, `${industry} で必須項目不足時に停止すること`);
    assert.equal(res.http_status, 422);
    assert.equal(res.error_code, "INSUFFICIENT_STORE_INFO");
    assert.ok(res.missing_fields.length >= 1);
  }
});

test("TC-15-b: 項目別field_metaで人間確認(verified_by)がないとverifiedにならず、AI自動verifiedを禁止する", () => {
  const aiMeta = buildFieldMetaEntry({
    source_type: FIELD_SOURCE_TYPES.OFFICIAL_SITE,
    verified_by: "system_ai",
    verified_at: new Date().toISOString(),
    verification_status: FIELD_VERIFICATION_STATUSES.VERIFIED
  });
  assert.equal(aiMeta.verification_status, FIELD_VERIFICATION_STATUSES.UNVERIFIED);
  assert.equal(aiMeta.verified_by, null);

  const autoBlock = guardNoAutoApproval({
    actorRole: "system_ai",
    targetType: "info",
    targetStatus: INFO_STATUSES.VERIFIED
  });
  assert.equal(autoBlock.ok, false);
  assert.equal(autoBlock.error_code, "AUTO_VERIFICATION_FORBIDDEN");

  const profile = {
    store_name: "那須カフェ",
    address: "栃木県那須塩原市",
    plan_industry: "飲食店",
    features: "自家焙煎コーヒーと手作りケーキのカフェ",
    main_products: "自家焙煎ブレンド・季節のタルト",
    price_range: "ランチ1200円〜・駐車場10台"
  };

  // 値は揃っているが未確認 -> 422
  const unverifiedRes = validateStoreInfoByIndustry(profile, {}, { requireVerified: true, mode: "ai_omakase" });
  assert.equal(unverifiedRes.ok, false);
  assert.equal(unverifiedRes.http_status, 422);
  assert.ok(unverifiedRes.unverified_fields.length >= 1);

  // 全必須項目を人間確認済み -> 200 OK
  const now = new Date().toISOString();
  const verifiedMeta = {};
  for (const k of ["store_name", "address", "features", "main_products", "price_range"]) {
    verifiedMeta[k] = buildFieldMetaEntry({
      source_type: FIELD_SOURCE_TYPES.OWNER_INPUT,
      verified_by: "owner:C001",
      verified_at: now,
      verification_status: FIELD_VERIFICATION_STATUSES.VERIFIED
    });
  }
  const okRes = validateStoreInfoByIndustry(profile, verifiedMeta, { requireVerified: true, mode: "ai_omakase" });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.http_status, 200);
  assert.equal(okRes.computed_info_status, INFO_STATUSES.VERIFIED);
});

// ----------------------------------------------------------------------------
// TC-16: SNS戦略変更後も過去の年間計画は自動変更されない & 自動承認禁止
// ----------------------------------------------------------------------------
test("TC-16: SNS戦略v2を作成・承認しても既存年間計画(v1)は一切自動書き換えされない", async () => {
  const existingPlan = {
    shop_id: "C001",
    year: 2027,
    strategy_version: "v1",
    revision: 2,
    plans: [{ plan_no: 1, month: 1, slot_in_month: 1, title: "既存企画1", strategy_version: "v1" }]
  };
  const store = createMockBlobStore({
    [keyPlan("C001", 2027)]: existingPlan
  });

  // v1 作成 -> AI自動承認はブロック
  const v1 = await createStrategyVersion(store, "C001", { concept: "v1戦略" });
  assert.equal(v1.strategy.strategy_status, STRATEGY_STATUSES.DRAFT);

  const aiApprove = await transitionStrategyStatus(store, "C001", 1, {
    nextStatus: STRATEGY_STATUSES.APPROVED,
    actorRole: "system_ai",
    actorId: "ai"
  });
  assert.equal(aiApprove.ok, false);
  assert.equal(aiApprove.error_code, "AUTO_APPROVAL_FORBIDDEN");

  // 人間による正規遷移: draft -> pending_approval -> approved
  await transitionStrategyStatus(store, "C001", 1, {
    nextStatus: STRATEGY_STATUSES.PENDING_APPROVAL,
    actorRole: "owner",
    actorId: "C001"
  });
  const v1Approved = await transitionStrategyStatus(store, "C001", 1, {
    nextStatus: STRATEGY_STATUSES.APPROVED,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(v1Approved.ok, true);
  assert.equal(v1Approved.strategy.strategy_status, STRATEGY_STATUSES.APPROVED);

  // v2 作成・承認
  await createStrategyVersion(store, "C001", { concept: "v2新戦略" });
  await transitionStrategyStatus(store, "C001", 2, {
    nextStatus: STRATEGY_STATUSES.PENDING_APPROVAL,
    actorRole: "admin",
    actorId: "admin1"
  });
  const v2Approved = await transitionStrategyStatus(store, "C001", 2, {
    nextStatus: STRATEGY_STATUSES.APPROVED,
    actorRole: "admin",
    actorId: "admin1"
  });
  assert.equal(v2Approved.ok, true);
  assert.equal(v2Approved.index.approved_version, "v2");

  // 既存年間計画は1文字も変わっていないこと
  const planAfter = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.deepEqual(planAfter, existingPlan);
});

// ----------------------------------------------------------------------------
// TC-17: 既存データの非破壊読み取りアダプタ & 編集済み48本企画保護 & 旧戦略自動承認禁止
// ----------------------------------------------------------------------------
test("TC-17: 既存profile/custom_sns_strategy/編集済み48本企画が非破壊で保護される", () => {
  const legacyProfile = {
    store_name: "既存店舗A",
    plan_industry: "宿泊施設",
    features: "駅徒歩3分のビジネスホテル",
    custom_sns_strategy: { headline: "旧カスタム戦略" }
  };
  const { profile, legacy_strategy_candidate } = adaptLegacyProfile(legacyProfile, "C001");

  // 旧profileは自動 verified にならない
  assert.equal(profile.info_status, INFO_STATUSES.DRAFT);
  assert.equal(profile.field_meta.features.source_type, FIELD_SOURCE_TYPES.LEGACY_MIGRATED);
  assert.equal(profile.field_meta.features.verification_status, FIELD_VERIFICATION_STATUSES.UNVERIFIED);

  // 旧custom_sns_strategyは自動 approved にならず pending_approval 扱い
  assert.equal(legacy_strategy_candidate.strategy_status, STRATEGY_STATUSES.PENDING_APPROVAL);
  assert.equal(legacy_strategy_candidate.auto_approved, false);

  // 既存48本のうち編集済み・承認済み企画は adopted + is_protected: true として保護される
  const legacyPlan = {
    shop_id: "C001",
    year: 2027,
    plans: [
      { plan_no: 1, month: 1, slot_in_month: 1, title: "編集済み企画", review_status: "unreviewed", edited_by_store: true },
      { plan_no: 2, month: 1, slot_in_month: 2, title: "承認済み企画", review_status: "approved", edited_by_store: false },
      { plan_no: 3, month: 1, slot_in_month: 3, title: "未確認企画", review_status: "unreviewed", edited_by_store: false }
    ]
  };
  const adapted = adaptLegacyPlan(legacyPlan);
  assert.equal(adapted.revision, 0);
  assert.equal(adapted.plans[0].plan_status, PLAN_STATUSES.ADOPTED);
  assert.equal(adapted.plans[0].is_protected, true);
  assert.equal(adapted.plans[0].protection_reason, PROTECTION_REASONS.LEGACY_EDITED_OR_APPROVED);
  assert.equal(adapted.plans[1].plan_status, PLAN_STATUSES.ADOPTED);
  assert.equal(adapted.plans[1].is_protected, true);
  assert.equal(adapted.plans[2].plan_status, PLAN_STATUSES.UNREVIEWED);
  assert.equal(adapted.plans[2].is_protected, false);
});

// ----------------------------------------------------------------------------
// TC-18: revision による楽観的ロック同時編集競合検出 (HTTP 409 CONFLICT)
// ----------------------------------------------------------------------------
test("TC-18: expected_revision不一致時にHTTP 409 CONFLICTを返し現行企画・履歴を汚さない", async () => {
  const store = createMockBlobStore({
    [keyPlan("C001", 2027)]: {
      shop_id: "C001",
      year: 2027,
      revision: 3,
      plans: [{ plan_id: "p1", plan_no: 1, month: 1, slot_in_month: 1, title: "現行タイトル" }]
    }
  });

  const conflict = await updatePlanWithWriteAheadHistory(store, {
    shopId: "C001",
    year: 2027,
    expectedRevision: 2, // 古い revision
    mutatePlanDoc: (doc) => {
      doc.plans[0].title = "古い画面からの上書き";
      return { ok: true, nextPlan: doc };
    },
    historyMeta: { event_type: HISTORY_EVENT_TYPES.EDITED, changed_by: "owner:C001" }
  });

  assert.equal(conflict.ok, false);
  assert.equal(conflict.http_status, 409);
  assert.equal(conflict.error_code, "REVISION_CONFLICT");
  assert.equal(conflict.actual_revision, 3);
  assert.equal(conflict.concurrency_guarantee.atomic_cas_supported, false);

  const plan = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.equal(plan.plans[0].title, "現行タイトル");
  assert.equal(plan.revision, 3);
});

// ----------------------------------------------------------------------------
// TC-19: Write-Ahead History 整合更新 / Step B・C失敗復旧 / チャンク分割
// ----------------------------------------------------------------------------
test("TC-19: Write-Ahead History のStep B失敗無傷・Step C失敗自動復旧・チャンク分割が正常動作する", async () => {
  const store = createMockBlobStore({
    [keyPlan("C001", 2027)]: {
      shop_id: "C001",
      year: 2027,
      revision: 0,
      plans: [{ plan_id: "p1", plan_no: 1, month: 1, slot_in_month: 1, title: "初期タイトル" }]
    }
  });

  // 1. Step B 失敗: 現行企画は無傷、先行履歴は aborted 扱い
  const failB = await updatePlanWithWriteAheadHistory(store, {
    shopId: "C001",
    year: 2027,
    expectedRevision: 0,
    mutatePlanDoc: (doc) => {
      doc.plans[0].title = "失敗すべき更新";
      return { ok: true, nextPlan: doc };
    },
    historyMeta: { plan_id: "p1", event_type: HISTORY_EVENT_TYPES.ADOPTED_REPLACE, changed_by: "owner:C001" },
    chunkSize: 3,
    simulateFailureAt: "step_b"
  });
  assert.equal(failB.ok, false);
  assert.equal(failB.error_code, "PLAN_WRITE_FAILED");
  const afterFailB = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.equal(afterFailB.plans[0].title, "初期タイトル");
  assert.equal(afterFailB.revision, 0);

  // 2. Step C 失敗: 正本は更新済み、読込時の reconcile で pending -> committed へ自動復旧
  const failC = await updatePlanWithWriteAheadHistory(store, {
    shopId: "C001",
    year: 2027,
    expectedRevision: 0,
    mutatePlanDoc: (doc) => {
      doc.plans[0].title = "StepC復旧対象タイトル";
      return { ok: true, nextPlan: doc };
    },
    historyMeta: { plan_id: "p1", event_type: HISTORY_EVENT_TYPES.ADOPTED_REPLACE, changed_by: "owner:C001" },
    chunkSize: 3,
    simulateFailureAt: "step_c"
  });
  assert.equal(failC.ok, true);
  assert.equal(failC.warning, "HISTORY_COMMIT_PENDING_AUTO_RECONCILE");

  const reconciled = await readAndReconcileHistory(store, "C001", 2027);
  assert.equal(reconciled.reconciled_count, 1);
  assert.equal(reconciled.entries.length, 1);
  assert.equal(reconciled.entries[0].commit_status, "committed");

  // 3. チャンク分割ローテーション (chunkSize=3 でさらに2回更新 -> chunk_2 作成)
  await updatePlanWithWriteAheadHistory(store, {
    shopId: "C001",
    year: 2027,
    expectedRevision: 1,
    mutatePlanDoc: (doc) => { doc.plans[0].title = "更新2"; return { ok: true, nextPlan: doc }; },
    historyMeta: { plan_id: "p1", event_type: HISTORY_EVENT_TYPES.EDITED },
    chunkSize: 3
  });
  const rotated = await updatePlanWithWriteAheadHistory(store, {
    shopId: "C001",
    year: 2027,
    expectedRevision: 2,
    mutatePlanDoc: (doc) => { doc.plans[0].title = "更新3"; return { ok: true, nextPlan: doc }; },
    historyMeta: { plan_id: "p1", event_type: HISTORY_EVENT_TYPES.EDITED },
    chunkSize: 3
  });
  assert.equal(rotated.ok, true);
  assert.equal(rotated.history_chunk_no, 2);
});

// ----------------------------------------------------------------------------
// TC-20: generation_lock / partner_monthly_video 関連候補保護 / 制作済み・公開済みガード /
//        特別枠除外(C005, C006) / C003通常扱い / Feature Flag / production_spec分離
// ----------------------------------------------------------------------------
test("TC-20-a: generation_lock の重複ブロック・TTL期限切れ自動回収・解放検証", async () => {
  const store = createMockBlobStore();
  const t0 = 1_700_000_000_000;

  const acq1 = await acquireGenerationLock(store, "C001", 2027, { scope: "annual", startedBy: "owner:C001", ttlMs: 60_000, nowMs: t0 });
  assert.equal(acq1.ok, true);

  // 有効期限内の重複取得 -> 409 GENERATION_LOCKED
  const acq2 = await acquireGenerationLock(store, "C001", 2027, { scope: "monthly", startedBy: "owner:C001", ttlMs: 60_000, nowMs: t0 + 10_000 });
  assert.equal(acq2.ok, false);
  assert.equal(acq2.http_status, 409);
  assert.equal(acq2.error_code, "GENERATION_LOCKED");

  // 別 lock_id による解放は拒否
  const badRel = await releaseGenerationLock(store, "C001", 2027, "wrong_lock");
  assert.equal(badRel.ok, false);

  // TTL 超過後は自動回収して再取得可能
  const acq3 = await acquireGenerationLock(store, "C001", 2027, { scope: "annual", startedBy: "admin:1", ttlMs: 60_000, nowMs: t0 + 61_000 });
  assert.equal(acq3.ok, true);

  const relOk = await releaseGenerationLock(store, "C001", 2027, acq3.lock.lock_id);
  assert.equal(relOk.ok, true);
  assert.equal(relOk.released, true);
});

test("TC-20-b: 既存partner_monthly_videoは関連候補抽出のみで制作状態を自動変更せず、保護状態と独立管理する", () => {
  const rawPlan = {
    shop_id: "C001",
    year: 2027,
    plans: [
      { plan_id: "pln_exact_1", plan_no: 1, month: 1, slot_in_month: 1, title: "新規厳密紐づけ企画" },
      { plan_no: 2, month: 2, slot_in_month: 1, title: "那須の朝食ビュッフェの魅力" },
      { plan_no: 3, month: 3, slot_in_month: 1, title: "春の那須ドライブ案内" }
    ]
  };

  const monthlyRequests = [
    // 新規制作依頼: plan_id 厳密一致
    { request_id: "req_new_1", plan_id: "pln_exact_1", month: 1, title: "別タイトルでもID一致", status: "produced" },
    // 既存制作依頼(plan_idなし): 1件だけ月＋タイトル一致 -> 確定扱い禁止・制作状態自動変更禁止
    { request_id: "req_old_1", month: "2027-02", title: "那須の朝食ビュッフェの魅力", status: "published" },
    // 既存制作依頼(plan_idなし): 2件一致 -> 管理者確認必須
    { request_id: "req_old_2a", month: 3, title: "春の那須ドライブ案内", status: "in_production" },
    { request_id: "req_old_2b", month: 3, title: "春の那須ドライブ案内（修正版）", status: "produced" }
  ];

  const adapted = adaptLegacyPlan(rawPlan, { monthlyVideoRequests: monthlyRequests });

  // 1. 新規依頼のみ確定紐づけ
  assert.equal(adapted.plans[0].production_ref_id, "req_new_1");
  assert.equal(adapted.plans[0].linked_production_candidates.length, 0);

  // 2. 既存依頼 1件一致: 確定紐づけにせず、制作状態も published へ自動変更しない！保護状態のみON
  assert.equal(adapted.plans[1].production_ref_id, null);
  assert.equal(adapted.plans[1].plan_status, PLAN_STATUSES.UNREVIEWED);
  assert.equal(adapted.plans[1].linked_production_candidates.length, 1);
  assert.equal(adapted.plans[1].production_candidate_warning, true);
  assert.equal(adapted.plans[1].is_protected, true);
  assert.equal(adapted.plans[1].protection_reason, PROTECTION_REASONS.UNCONFIRMED_PRODUCTION_CANDIDATE);

  // 3. 既存依頼 2件一致: 管理者確認必須フラグON、制作状態は未変更
  assert.equal(adapted.plans[2].plan_status, PLAN_STATUSES.UNREVIEWED);
  assert.equal(adapted.plans[2].linked_production_candidates.length, 2);
  assert.equal(adapted.plans[2].requires_admin_confirmation, true);
  assert.equal(adapted.plans[2].is_protected, true);
});

test("TC-20-c: 制作済み・公開済み保護ガード / 特別枠(C005,C006)除外 / C003通常扱い / Feature Flag / production_spec分離", async () => {
  // 制作済み: オーナー不可、管理者のみ理由必須で例外解除
  const producedItem = { plan_id: "p_prod", plan_status: PLAN_STATUSES.PRODUCED };
  assert.equal(checkPlanOperationGuard(producedItem, "replan", { actorRole: "owner" }).ok, false);
  assert.equal(checkPlanOperationGuard(producedItem, "replan", { actorRole: "admin", forceOverride: true, reason: "" }).ok, false);
  assert.equal(checkPlanOperationGuard(producedItem, "replan", { actorRole: "admin", forceOverride: true, reason: "重大な誤記修正のため" }).ok, true);

  // 公開済み: オーナー削除不可、管理者でも物理削除不可、理由必須の論理アーカイブのみ可
  const publishedItem = { plan_id: "p_pub", plan_status: PLAN_STATUSES.PUBLISHED };
  assert.equal(checkPlanOperationGuard(publishedItem, "delete", { actorRole: "owner" }).ok, false);
  assert.equal(checkPlanOperationGuard(publishedItem, "delete", { actorRole: "admin", reason: "誤登録" }).ok, false);
  assert.equal(checkPlanOperationGuard(publishedItem, "admin_archive", { actorRole: "admin", reason: "" }).ok, false);
  assert.equal(checkPlanOperationGuard(publishedItem, "admin_archive", { actorRole: "admin", reason: "重複誤登録の整理" }).ok, true);

  // C005/C006 除外、C003 は通常店舗扱い
  assert.equal(isExcludedSpecialShop("C005"), true);
  assert.equal(isExcludedSpecialShop("C006"), true);
  assert.equal(isExcludedSpecialShop("C003"), false);
  assert.equal(isExcludedSpecialShop("C007"), false);

  // Feature Flag: 本番デフォルトOFF、プレビューON
  assert.equal(isSnsEngineV2Enabled({ CONTEXT: "production" }), false);
  assert.equal(isSnsEngineV2Enabled({ CONTEXT: "production", ENABLE_SNS_ENGINE_V2: "true" }), true);
  assert.equal(isSnsEngineV2Enabled({ CONTEXT: "deploy-preview" }), true);
  assert.equal(isSnsEngineV2Enabled({ CONTEXT: "deploy-preview", ENABLE_SNS_ENGINE_V2: "false" }), false);

  // handleV2Phase1Action: production_spec 独立一覧 & C005 ブロック & Feature Flag OFF
  const store = createMockBlobStore();
  const specs = await listProductionSpecs(store);
  assert.ok(specs.some((s) => s.spec_id === DEFAULT_PRODUCTION_SPEC_ID && s.studio_14step_support === "full_auto"));

  const disabledRes = await handleV2Phase1Action({
    action: "v2_status",
    body: {},
    shopId: "C001",
    year: 2027,
    store,
    env: { CONTEXT: "production" }
  });
  assert.equal(disabledRes.status, 404);
  assert.equal(disabledRes.payload.error_code, "SNS_ENGINE_V2_DISABLED");

  const c005Res = await handleV2Phase1Action({
    action: "v2_status",
    body: {},
    shopId: "C005",
    year: 2027,
    store,
    env: { CONTEXT: "deploy-preview" }
  });
  assert.equal(c005Res.status, 403);
  assert.equal(c005Res.payload.error_code, "SPECIAL_SHOP_EXCLUDED");

  const c003Res = await handleV2Phase1Action({
    action: "v2_status",
    body: {},
    shopId: "C003",
    year: 2027,
    store,
    env: { CONTEXT: "deploy-preview" }
  });
  assert.equal(c003Res.status, 200);
  assert.equal(c003Res.payload.concurrency_guarantee.mechanism, CONCURRENCY_GUARANTEE_META.mechanism);
});
