import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAN_STATUSES,
  REQUEST_MODES,
  REQUEST_SCOPES,
  STRATEGY_STATUSES,
  confirmOwnerRequestFacts,
  detectUnverifiedFacts,
  evaluateStrategyConflict,
  keyProfile,
  listOwnerRequests,
  planWithOwnerRequestsAndAllocation,
  resolveEffectiveRequestsForSlot,
  saveOwnerRequest,
  structureOwnerRequest
} from "../netlify/functions/lib/sns_engine_v2/index.mjs";

function createMockBlobStore(initial = {}) {
  const map = new Map();
  for (const [k, v] of Object.entries(initial)) {
    map.set(k, JSON.stringify(v));
  }
  return {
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

const SAMPLE_PROFILE = {
  store_name: "那須カフェ モデル店",
  plan_industry: "飲食店",
  address: "栃木県那須塩原市",
  features: "自家焙煎コーヒーと手作りケーキの落ち着いたカフェ。無料駐車場10台あり。",
  main_products: "自家焙煎ブレンドコーヒー、季節のフルーツタルト",
  price_range: "ランチ1200円前後"
};

const APPROVED_STRATEGY = {
  strategy_version: "v1",
  version_number: 1,
  strategy_status: STRATEGY_STATUSES.APPROVED,
  payload: {
    prohibitions: ["過度な安売り宣伝を禁止", "天然温泉など存在しない設備の紹介を禁止"],
    excluded_entities: ["まんまる亭", "他社チェーン店"],
    genres: [
      { genre_id: "g1", name: "看板メニュー・仕込み", ratio_percent: 35, angle_guide: "自家焙煎や手作りタルトの魅力" },
      { genre_id: "g2", name: "季節限定・イベント", ratio_percent: 25, angle_guide: "旬スイーツやクリスマス等の季節企画", seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
      { genre_id: "g3", name: "店内空間・過ごし方", ratio_percent: 25, angle_guide: "くつろぎの空間紹介", seasonal_weights: { 6: 2, 9: 2 } },
      { genre_id: "g4", name: "アクセス・来店安心ガイド", ratio_percent: 15, angle_guide: "駐車場や初来店の安心案内" }
    ]
  }
};

// ----------------------------------------------------------------------------
// 1. 年間・月間・個別希望の保存・参照・優先順位 (個別 > 月間 > 年間)
// ----------------------------------------------------------------------------
test("オーナー希望: 年間・月間・個別の保存参照と 個別 > 月間 > 年間 の優先順位解決", async () => {
  const store = createMockBlobStore({ [keyProfile("C001")]: SAMPLE_PROFILE });

  const rAnnual = await saveOwnerRequest(store, "C001", {
    scope: REQUEST_SCOPES.ANNUAL,
    targetYear: 2027,
    rawText: "地元のお客様に自家焙煎ブレンドコーヒーをもっと知ってもらいたい",
    strategy: APPROVED_STRATEGY.payload,
    profile: SAMPLE_PROFILE
  });
  const rMonthly = await saveOwnerRequest(store, "C001", {
    scope: REQUEST_SCOPES.MONTHLY,
    targetYear: 2027,
    targetMonth: 12,
    rawText: "12月は季節限定スイーツのクリスマス企画を入れたい",
    strategy: APPROVED_STRATEGY.payload,
    profile: SAMPLE_PROFILE
  });
  const rSingle = await saveOwnerRequest(store, "C001", {
    scope: REQUEST_SCOPES.SINGLE,
    targetYear: 2027,
    targetPlanId: "pln_12_1",
    rawText: "初めて来る人向けに駐車場とアクセスの安心ガイドを動画にしたい",
    strategy: APPROVED_STRATEGY.payload,
    profile: SAMPLE_PROFILE
  });

  assert.equal(rAnnual.ok, true);
  assert.equal(rMonthly.ok, true);
  assert.equal(rSingle.ok, true);

  const saved = await listOwnerRequests(store, "C001", { year: 2027 });
  assert.equal(saved.length, 3);

  // 12月の pln_12_1 -> 個別希望(single)が最優先
  const resSingle = resolveEffectiveRequestsForSlot(saved, { year: 2027, month: 12, planId: "pln_12_1" });
  assert.equal(resSingle.primary_request.scope, REQUEST_SCOPES.SINGLE);
  assert.equal(resSingle.ordered_requests.map((r) => r.scope).join(">"), "single>monthly>annual");

  // 12月の別スロット -> 月間希望(monthly)が年間より優先
  const resMonthly = resolveEffectiveRequestsForSlot(saved, { year: 2027, month: 12, planId: "pln_12_2" });
  assert.equal(resMonthly.primary_request.scope, REQUEST_SCOPES.MONTHLY);

  // 5月のスロット -> 年間希望(annual)が適用
  const resAnnual = resolveEffectiveRequestsForSlot(saved, { year: 2027, month: 5, planId: "pln_05_1" });
  assert.equal(resAnnual.primary_request.scope, REQUEST_SCOPES.ANNUAL);
});

// ----------------------------------------------------------------------------
// 2. TC-02: 希望未入力のAIおまかせ（エラーにしない・言い換え禁止ルール付き）
// ----------------------------------------------------------------------------
test("TC-02: 希望未入力でもエラーにならずAIおまかせで年間48本・毎月4本を正常生成する", async () => {
  const store = createMockBlobStore();
  const emptySave = await saveOwnerRequest(store, "C001", {
    scope: REQUEST_SCOPES.ANNUAL,
    targetYear: 2027,
    rawText: "",
    strategy: APPROVED_STRATEGY.payload,
    profile: SAMPLE_PROFILE
  });
  assert.equal(emptySave.ok, true);
  assert.equal(emptySave.request.mode, REQUEST_MODES.AI_OMAKASE);

  const planRes = planWithOwnerRequestsAndAllocation({
    year: 2027,
    profile: SAMPLE_PROFILE,
    strategy: APPROVED_STRATEGY,
    ownerRequests: []
  });
  assert.equal(planRes.ok, true);
  assert.equal(planRes.annual_total, 48);
  assert.equal(planRes.all_months_four, true);
  assert.equal(planRes.all_genres_match_quota, true);
  assert.equal(planRes.slot_directives[0].mode, REQUEST_MODES.AI_OMAKASE);
  assert.ok(planRes.slot_directives[0].directive.anti_paraphrase_rule.includes("言い換え"));
});

// ----------------------------------------------------------------------------
// 3. TC-13: 未確認事実の検出（プロフィール無改変・確認後のみ利用可能化）
// ----------------------------------------------------------------------------
test("TC-13: オーナー希望に含まれる未確認の商品・価格・設備・イベント・営業時間を検出しプロフィールへ自動登録しない", async () => {
  const store = createMockBlobStore({ [keyProfile("C001")]: SAMPLE_PROFILE });
  const rawText = "12月は新商品の「クリスマス限定ストロベリータルト」2500円と、テラス席・9時〜20時営業を紹介したい";

  const saved = await saveOwnerRequest(store, "C001", {
    scope: REQUEST_SCOPES.MONTHLY,
    targetYear: 2027,
    targetMonth: 12,
    rawText,
    strategy: APPROVED_STRATEGY.payload,
    profile: SAMPLE_PROFILE
  });

  assert.equal(saved.ok, true);
  assert.equal(saved.request.requires_fact_confirmation, true);
  assert.equal(saved.fact_check.profile_auto_mutated, false);
  const categories = new Set(saved.request.unverified_facts.map((f) => f.category));
  assert.ok(categories.has("named_item") || categories.has("event_or_product"));
  assert.ok(categories.has("price_or_discount"));
  assert.ok(categories.has("facility"));
  assert.ok(categories.has("business_hours"));

  // 店舗プロフィールが勝手に書き換わっていないこと
  const profileAfter = await store.get(keyProfile("C001"), { type: "json" });
  assert.deepEqual(profileAfter, SAMPLE_PROFILE);

  // オーナーが確認を実行した後にのみ requires_fact_confirmation が false になる
  const confirmed = await confirmOwnerRequestFacts(store, "C001", saved.request.request_id, {
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.request.requires_fact_confirmation, false);
});

// ----------------------------------------------------------------------------
// 4. TC-12: 戦略競合4段階判定 (レベル0〜3) & 承認済み戦略の保護
// ----------------------------------------------------------------------------
test("TC-12: 承認済みSNS戦略との競合をレベル0〜3で正しく判定し、承認済み戦略を絶対に変更しない", () => {
  const strategySnapshot = JSON.stringify(APPROVED_STRATEGY);

  // レベル0: 両立
  const s0 = structureOwnerRequest("12月は季節限定スイーツを紹介したい", { strategy: APPROVED_STRATEGY.payload, profile: SAMPLE_PROFILE, scope: "monthly", targetMonth: 12 });
  const c0 = evaluateStrategyConflict({
    request: { scope: "monthly", target_month: 12, mode: "owner_input", raw_text: "12月は季節限定スイーツを紹介したい", structured: s0 },
    strategy: APPROVED_STRATEGY
  });
  assert.equal(c0.ok, true);
  assert.equal(c0.conflict_level, 0);
  assert.equal(c0.strategy_auto_modified, false);

  // レベル1: 単発特例
  const s1 = structureOwnerRequest("今回だけ番外編として普段とは違う切り口で1本作りたい", { strategy: APPROVED_STRATEGY.payload, profile: SAMPLE_PROFILE, scope: "single" });
  const c1 = evaluateStrategyConflict({
    request: { scope: "single", mode: "owner_input", raw_text: "今回だけ番外編として普段とは違う切り口で1本作りたい", structured: s1 },
    strategy: APPROVED_STRATEGY
  });
  assert.equal(c1.ok, true);
  assert.equal(c1.conflict_level, 1);
  assert.equal(c1.action, "proceed_as_single_exception");
  assert.ok(c1.exception_note.includes("単発1本の特例"));

  // レベル2: 重要な競合（月3本以上集中）-> 409停止 & 選択肢提示
  const s2 = structureOwnerRequest("12月は4本すべてイベント企画にしてほしい", { strategy: APPROVED_STRATEGY.payload, profile: SAMPLE_PROFILE, scope: "monthly", targetMonth: 12 });
  const c2 = evaluateStrategyConflict({
    request: { scope: "monthly", target_month: 12, mode: "owner_input", raw_text: "12月は4本すべてイベント企画にしてほしい", structured: s2 },
    strategy: APPROVED_STRATEGY
  });
  assert.equal(c2.ok, false);
  assert.equal(c2.conflict_level, 2);
  assert.equal(c2.http_status, 409);
  assert.equal(c2.options.length, 3);
  assert.equal(c2.strategy_auto_modified, false);

  // レベル3: 禁止事項・除外エンティティ抵触 -> 422完全停止 & 新規戦略ドラフト(draft)提示
  const s3 = structureOwnerRequest("天然温泉やまんまる亭の話題を動画に入れたい", { strategy: APPROVED_STRATEGY.payload, profile: SAMPLE_PROFILE, scope: "annual" });
  const c3 = evaluateStrategyConflict({
    request: { scope: "annual", mode: "owner_input", raw_text: "天然温泉やまんまる亭の話題を動画に入れたい", structured: s3 },
    strategy: APPROVED_STRATEGY
  });
  assert.equal(c3.ok, false);
  assert.equal(c3.conflict_level, 3);
  assert.equal(c3.http_status, 422);
  assert.equal(c3.action, "block_and_propose_new_strategy");
  assert.equal(c3.proposed_strategy_draft.strategy_status, STRATEGY_STATUSES.DRAFT);
  assert.equal(c3.proposed_strategy_draft.proposed_version, "v2");
  assert.equal(c3.strategy_auto_modified, false);

  // 承認済み戦略が1文字も変更されていないこと
  assert.equal(JSON.stringify(APPROVED_STRATEGY), strategySnapshot);
});

// ----------------------------------------------------------------------------
// 5. TC-01 & F: 希望反映後の年間48本・毎月4本・保護企画維持 & 未承認戦略ブロック
// ----------------------------------------------------------------------------
test("TC-01 & 配分連動: オーナー希望反映後も年間48本・毎月4本・保護企画/採用済み企画を維持する", () => {
  // 未承認戦略では停止
  const unapprovedRes = planWithOwnerRequestsAndAllocation({
    year: 2027,
    profile: SAMPLE_PROFILE,
    strategy: { ...APPROVED_STRATEGY, strategy_status: STRATEGY_STATUSES.DRAFT },
    ownerRequests: [{ scope: "annual", raw_text: "地元客に自家焙煎を伝えたい" }]
  });
  assert.equal(unapprovedRes.ok, false);
  assert.equal(unapprovedRes.error_code, "STRATEGY_NOT_APPROVED");

  // 既存の保護企画・採用済み企画を保持したまま希望を反映して年間48本配分
  const existingPlans = [
    { plan_id: "p_1_1", month: 1, slot_in_month: 1, genre_id: "g1", plan_status: PLAN_STATUSES.PUBLISHED, is_protected: true, protection_reason: "published_locked" },
    { plan_id: "p_1_2", month: 1, slot_in_month: 2, genre_id: "g2", plan_status: PLAN_STATUSES.ADOPTED, is_protected: true, protection_reason: "owner_locked" },
    { plan_id: "p_7_1", month: 7, slot_in_month: 1, genre_id: "g2", plan_status: PLAN_STATUSES.PRODUCED, is_protected: true, protection_reason: "produced_locked" }
  ];

  const res = planWithOwnerRequestsAndAllocation({
    year: 2027,
    profile: SAMPLE_PROFILE,
    strategy: APPROVED_STRATEGY,
    ownerRequests: [
      { scope: "annual", raw_text: "地元のお客様に自家焙煎ブレンドコーヒーをもっと知ってもらいたい" },
      { scope: "monthly", target_month: 12, raw_text: "12月は季節限定タルトの予約を増やしたい" }
    ],
    existingPlans
  });

  assert.equal(res.ok, true);
  assert.equal(res.annual_total, 48);
  assert.equal(res.all_months_four, true);
  assert.equal(res.all_genres_match_quota, true);
  assert.equal(res.protected_plan_count, 3);
  assert.equal(res.strategy_auto_modified, false);

  // 保護された3本が preserved_existing_plan: true として維持されていること
  const preserved = res.slot_directives.filter((s) => s.preserved_existing_plan);
  assert.equal(preserved.length, 3);
  assert.ok(preserved.some((s) => s.plan_id === "p_1_1"));
  assert.ok(preserved.some((s) => s.plan_id === "p_1_2"));
  assert.ok(preserved.some((s) => s.plan_id === "p_7_1"));

  // 12月の未保護スロットに月間希望が優先適用されていること
  const decFree = res.slot_directives.find((s) => s.month === 12 && !s.preserved_existing_plan);
  assert.equal(decFree.applied_scope, REQUEST_SCOPES.MONTHLY);
});
