import test from "node:test";
import assert from "node:assert/strict";

import {
  HISTORY_EVENT_TYPES,
  PLAN_STATUSES,
  STRATEGY_STATUSES,
  adoptReplanDrafts,
  allocateAnnual48Plans,
  deletePlanItemLogical,
  generateAnnualReplanDrafts,
  generateMonthlyReplanDrafts,
  generateSingleReplanDraft,
  keyPlan,
  listMonthlyPlans,
  readAndReconcileHistory,
  rejectReplanDrafts,
  restorePlanFromHistory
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

const SAMPLE_STRATEGY = {
  strategy_version: "v1",
  strategy_status: STRATEGY_STATUSES.APPROVED,
  payload: {
    genres: [
      { genre_id: "g1", name: "看板メニュー", ratio_percent: 35 },
      { genre_id: "g2", name: "季節限定", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
      { genre_id: "g3", name: "店内空間", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
      { genre_id: "g4", name: "アクセス安心", ratio_percent: 15 }
    ]
  }
};

function makeSeedAnnualPlan(shopId = "C001", year = 2027) {
  const alloc = allocateAnnual48Plans({ genres: SAMPLE_STRATEGY.payload.genres });
  assert.equal(alloc.ok, true);
  return {
    shop_id: shopId,
    year,
    revision: 0,
    strategy_version: "v1",
    plans: alloc.slots.map((s) => ({
      plan_id: `pln_${s.month}_${s.slot_in_month}`,
      plan_no: s.plan_no,
      month: s.month,
      slot_in_month: s.slot_in_month,
      genre_id: s.genre_id,
      plan_status: PLAN_STATUSES.UNREVIEWED,
      is_protected: false,
      protection_reason: null,
      is_vacant_slot: false,
      title: `${s.month}月 第${s.slot_in_month}週 初期企画 (${s.genre_id})`,
      purpose: "初期目的",
      replan_draft: null
    }))
  };
}

// ----------------------------------------------------------------------------
// TC-03, TC-10, TC-11: 個別1本再企画 -> 比較 -> 差し戻し(元維持) -> 再生成 -> 採用(adopted) -> 履歴復元
// ----------------------------------------------------------------------------
test("TC-03 / TC-10 / TC-11: 個別1本再企画の比較・差し戻し・採用(adopted)・旧企画復元", async () => {
  const seed = makeSeedAnnualPlan();
  const store = createMockBlobStore({ [keyPlan("C001", 2027)]: seed });
  const origTitle = seed.plans[0].title;

  // 1. 1本だけ再企画案を生成（現行企画は維持される）
  const gen1 = await generateSingleReplanDraft(store, {
    shopId: "C001",
    year: 2027,
    planId: "pln_1_1",
    expectedRevision: 0,
    ownerRequest: { request_id: "req_1", raw_text: "地元向けに仕込みの裏側を撮りたい" },
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(gen1.ok, true);
  assert.equal(gen1.comparison.current.title, origTitle);
  assert.ok(gen1.comparison.diff_fields.some((d) => d.field === "title"));

  // 生成直後は現行タイトルが変更されていないこと
  const midDoc = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.equal(midDoc.plans[0].title, origTitle);
  assert.ok(midDoc.plans[0].replan_draft !== null);

  // 2. TC-10: 採用せず差し戻し -> 現行企画が元のまま残り、replan_draftが消える
  const rej = await rejectReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    planIds: ["pln_1_1"],
    expectedRevision: gen1.revision,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(rej.ok, true);
  const afterRej = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.equal(afterRej.plans[0].title, origTitle);
  assert.equal(afterRej.plans[0].replan_draft, null);

  // 3. 再度1本再企画 -> 採用（採用後は原則 adopted）
  const gen2 = await generateSingleReplanDraft(store, {
    shopId: "C001",
    year: 2027,
    planId: "pln_1_1",
    expectedRevision: rej.revision,
    actorRole: "owner",
    actorId: "C001"
  });
  const adopt = await adoptReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    planIds: ["pln_1_1"],
    expectedRevision: gen2.revision,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(adopt.ok, true);
  assert.equal(adopt.adopted_items[0].plan_status, PLAN_STATUSES.ADOPTED);
  assert.notEqual(adopt.adopted_items[0].title, origTitle);

  // 4. TC-11: 採用後に変更前の企画を履歴から復元
  const restored = await restorePlanFromHistory(store, {
    shopId: "C001",
    year: 2027,
    historyId: adopt.history_id,
    expectedRevision: adopt.revision,
    actorRole: "owner",
    actorId: "C001",
    reason: "元の企画の方が良いため復元"
  });
  assert.equal(restored.ok, true);
  const afterRestore = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.equal(afterRestore.plans[0].title, origTitle);
  assert.equal(afterRestore.plans[0].plan_status, PLAN_STATUSES.UNREVIEWED);

  // 履歴に replan_generated / replan_rejected / adopted_replace / restored がすべて残っていること
  const hist = await readAndReconcileHistory(store, "C001", 2027);
  const types = new Set(hist.entries.map((e) => e.event_type));
  assert.ok(types.has(HISTORY_EVENT_TYPES.REPLAN_GENERATED));
  assert.ok(types.has(HISTORY_EVENT_TYPES.REPLAN_REJECTED));
  assert.ok(types.has(HISTORY_EVENT_TYPES.ADOPTED_REPLACE));
  assert.ok(types.has(HISTORY_EVENT_TYPES.RESTORED));
});

// ----------------------------------------------------------------------------
// TC-04, TC-05: 月間4本すべて / 月間2本だけ再企画（同一ジャンル枠維持・他11ヶ月不変・ジャンル変更時は年間部分交換へ誘導）
// ----------------------------------------------------------------------------
test("TC-04 / TC-05: 月間4本すべて・月間2本だけ再企画とジャンル変更時の年間部分交換誘導", async () => {
  const seed = makeSeedAnnualPlan();
  const store = createMockBlobStore({ [keyPlan("C001", 2027)]: seed });

  const month3Before = listMonthlyPlans(seed, 3);
  assert.equal(month3Before.slot_count, 4);

  // TC-04: 3月の4本すべて再企画（同一ジャンル枠維持・他11ヶ月不変）
  const mAll = await generateMonthlyReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    month: 3,
    targetPlanIds: null,
    expectedRevision: 0,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(mAll.ok, true);
  assert.equal(mAll.replanned_count, 4);
  assert.equal(mAll.other_months_unchanged, true);
  for (const c of mAll.comparisons) {
    assert.equal(c.candidate.genre_id, c.current.genre_id);
  }

  // TC-05: 5月のうち2本だけ再企画
  const mTwo = await generateMonthlyReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    month: 5,
    targetPlanIds: ["pln_5_1", "pln_5_3"],
    expectedRevision: mAll.revision,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(mTwo.ok, true);
  assert.equal(mTwo.replanned_count, 2);
  const docAfterTwo = await store.get(keyPlan("C001", 2027), { type: "json" });
  const mayPlans = docAfterTwo.plans.filter((p) => p.month === 5);
  assert.ok(mayPlans.find((p) => p.plan_id === "pln_5_1").replan_draft !== null);
  assert.equal(mayPlans.find((p) => p.plan_id === "pln_5_2").replan_draft, null);
  assert.ok(mayPlans.find((p) => p.plan_id === "pln_5_3").replan_draft !== null);
  assert.equal(mayPlans.find((p) => p.plan_id === "pln_5_4").replan_draft, null);

  // ジャンル配分変更を伴う月間再企画 -> 他月無断変更せず年間部分交換承認へ誘導 (409)
  const targetInDec = docAfterTwo.plans.find((p) => p.month === 12 && p.genre_id !== "g4");
  const swapGuide = await generateMonthlyReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    month: 12,
    requestedGenreChanges: [{ plan_id: targetInDec.plan_id, new_genre_id: "g4" }],
    expectedRevision: mTwo.revision
  });
  assert.equal(swapGuide.ok, false);
  assert.equal(swapGuide.http_status, 409);
  assert.equal(swapGuide.error_code, "MONTHLY_GENRE_CHANGE_REQUIRES_ANNUAL_SWAP");
  assert.equal(swapGuide.other_months_auto_modified, false);
  assert.ok(swapGuide.swap_suggestions.length >= 1);
});

// ----------------------------------------------------------------------------
// TC-06, TC-07: 年間48本再企画（保護企画・採用済み・制作進行中を維持し残余枠のみ再配分＆48本プレビュー）
// ----------------------------------------------------------------------------
test("TC-06 / TC-07: 年間再企画で保護・採用済み・制作進行中企画が変更されず残余枠のみ再配分される", async () => {
  const seed = makeSeedAnnualPlan();
  // 保護対象を10本設定（公開済み・制作済み・制作中・採用済み・オーナー保護）
  seed.plans[0].plan_status = PLAN_STATUSES.PUBLISHED;
  seed.plans[1].plan_status = PLAN_STATUSES.PRODUCED;
  seed.plans[2].plan_status = PLAN_STATUSES.IN_PRODUCTION;
  seed.plans[3].plan_status = PLAN_STATUSES.ADOPTED; // 明示選択しない限り自動保護
  for (let i = 4; i < 10; i++) {
    seed.plans[i].is_protected = true;
    seed.plans[i].protection_reason = "owner_locked";
  }

  const store = createMockBlobStore({ [keyPlan("C001", 2027)]: seed });

  const annual = await generateAnnualReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    strategy: SAMPLE_STRATEGY,
    expectedRevision: 0,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(annual.ok, true);
  assert.equal(annual.protected_count, 10);
  assert.equal(annual.replanned_count, 38);
  assert.equal(annual.preview_48.length, 48);
  assert.equal(annual.allocation_summary.annual_total, 48);
  assert.equal(annual.allocation_summary.all_months_four, true);
  assert.equal(annual.allocation_summary.all_genres_match_quota, true);

  // 保護10本には replan_draft が作られておらず1文字も変わっていないこと
  const docAfter = await store.get(keyPlan("C001", 2027), { type: "json" });
  for (let i = 0; i < 10; i++) {
    assert.equal(docAfter.plans[i].replan_draft, null);
    assert.equal(docAfter.plans[i].title, seed.plans[i].title);
  }
  // 採用操作で38本を一括差し替え -> 48本・毎月4本スロット整合維持
  const adopted = await adoptReplanDrafts(store, {
    shopId: "C001",
    year: 2027,
    planIds: annual.target_plan_ids,
    expectedRevision: annual.revision,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(adopted.ok, true);
  assert.equal(adopted.adopted_count, 38);
  assert.equal(adopted.plan.plans.length, 48);
});

// ----------------------------------------------------------------------------
// TC-08, TC-09 & 論理削除・空き枠補充・管理者例外監査・同時編集409競合
// ----------------------------------------------------------------------------
test("TC-08 / TC-09 / 論理削除・空き枠補充・管理者例外監査・同時編集409競合", async () => {
  const seed = makeSeedAnnualPlan();
  seed.plans[0].plan_status = PLAN_STATUSES.PRODUCED;
  seed.plans[1].plan_status = PLAN_STATUSES.PUBLISHED;
  const store = createMockBlobStore({ [keyPlan("C001", 2027)]: seed });

  // 1. 論理削除 (通常企画) -> 物理削除せず空き枠化、年間48本スロット維持、履歴から復元可
  const delNormal = await deletePlanItemLogical(store, {
    shopId: "C001",
    year: 2027,
    planId: "pln_1_3",
    expectedRevision: 0,
    actorRole: "owner",
    actorId: "C001",
    reason: "企画見直しのため削除"
  });
  assert.equal(delNormal.ok, true);
  assert.equal(delNormal.physically_deleted, false);
  assert.equal(delNormal.slot_preserved_as_vacant, true);
  assert.equal(delNormal.plan.plans.length, 48);
  const vacantSlot = delNormal.plan.plans.find((p) => p.plan_id === "pln_1_3");
  assert.equal(vacantSlot.plan_status, PLAN_STATUSES.DELETED);
  assert.equal(vacantSlot.is_vacant_slot, true);

  // 空き枠を再企画で補充可能であること
  const refill = await generateSingleReplanDraft(store, {
    shopId: "C001",
    year: 2027,
    planId: "pln_1_3",
    expectedRevision: delNormal.revision,
    actorRole: "owner",
    actorId: "C001",
    reason: "空き枠を新企画で補充"
  });
  assert.equal(refill.ok, true);

  // 同時編集競合 (古い revision=0 で削除試行 -> 409 REVISION_CONFLICT)
  const conflict = await deletePlanItemLogical(store, {
    shopId: "C001",
    year: 2027,
    planId: "pln_1_4",
    expectedRevision: 0,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.http_status, 409);
  assert.equal(conflict.error_code, "REVISION_CONFLICT");

  // 2. TC-08: 制作済み企画 -> オーナー不可、管理者のみ理由必須で例外解除＆監査履歴記録
  const prodOwner = await deletePlanItemLogical(store, {
    shopId: "C001", year: 2027, planId: "pln_1_1", expectedRevision: refill.revision,
    actorRole: "owner", actorId: "C001", reason: "消したい"
  });
  assert.equal(prodOwner.ok, false);
  assert.equal(prodOwner.http_status, 403);

  const prodAdminNoReason = await deletePlanItemLogical(store, {
    shopId: "C001", year: 2027, planId: "pln_1_1", expectedRevision: refill.revision,
    actorRole: "admin", actorId: "admin_1", forceOverride: true, reason: ""
  });
  assert.equal(prodAdminNoReason.ok, false);
  assert.equal(prodAdminNoReason.http_status, 400);

  const prodAdminOk = await deletePlanItemLogical(store, {
    shopId: "C001", year: 2027, planId: "pln_1_1", expectedRevision: refill.revision,
    actorRole: "admin", actorId: "admin_1", forceOverride: true, reason: "法令改定に伴う差し替え"
  });
  assert.equal(prodAdminOk.ok, true);
  assert.equal(prodAdminOk.audit_event_type, HISTORY_EVENT_TYPES.PRODUCTION_LOCK_OVERRIDDEN);

  // 3. TC-09: 公開済み企画 -> オーナー削除不可、管理者のみ理由必須の論理アーカイブ可・物理削除禁止・復元可
  const pubOwner = await deletePlanItemLogical(store, {
    shopId: "C001", year: 2027, planId: "pln_1_2", expectedRevision: prodAdminOk.revision,
    actorRole: "owner", actorId: "C001", reason: "消したい"
  });
  assert.equal(pubOwner.ok, false);
  assert.equal(pubOwner.error_code, "PUBLISHED_DELETE_FORBIDDEN_FOR_OWNER");

  const pubAdminOk = await deletePlanItemLogical(store, {
    shopId: "C001", year: 2027, planId: "pln_1_2", expectedRevision: prodAdminOk.revision,
    actorRole: "admin", actorId: "admin_1", operation: "admin_archive", reason: "重複誤登録のため論理アーカイブ"
  });
  assert.equal(pubAdminOk.ok, true);
  assert.equal(pubAdminOk.physically_deleted, false);
  assert.equal(pubAdminOk.audit_event_type, HISTORY_EVENT_TYPES.ADMIN_ARCHIVED);

  // アーカイブした公開済み企画を履歴から復元可能であること
  const pubRestored = await restorePlanFromHistory(store, {
    shopId: "C001", year: 2027, historyId: pubAdminOk.history_id, expectedRevision: pubAdminOk.revision,
    actorRole: "admin", actorId: "admin_1", reason: "誤アーカイブのため復元"
  });
  assert.equal(pubRestored.ok, true);
  const finalDoc = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.equal(finalDoc.plans.find((p) => p.plan_id === "pln_1_2").plan_status, PLAN_STATUSES.PUBLISHED);
  assert.equal(finalDoc.plans.length, 48);
});
