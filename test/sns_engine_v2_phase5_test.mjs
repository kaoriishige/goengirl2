import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAN_STATUSES,
  STRATEGY_STATUSES,
  handleV2Phase1Action
} from "../netlify/functions/lib/sns_engine_v2/index.mjs";

function createMockBlobStore() {
  const map = new Map();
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

test("Phase 5 E2E統合: 店舗情報確認→戦略未承認ブロック→戦略承認→希望保存→48本生成→再企画/採用/差し戻し/削除/復元→再読込状態維持", async () => {
  const store = createMockBlobStore();
  const env = { CONTEXT: "deploy-preview" };
  const call = (action, body = {}) =>
    handleV2Phase1Action({ action, body, shopId: "C001", year: 2027, store, env });

  // 1. 店舗情報登録（下書き -> 自動verified禁止）
  const pSave = await call("v2_save_profile_draft", {
    profile: {
      store_name: "那須ミッドシティホテル",
      plan_industry: "宿泊施設",
      address: "栃木県那須塩原市大原間西1-10-6",
      official_url: "https://example.com",
      features: "那須塩原駅徒歩3分のビジネス・観光拠点ホテル",
      main_products: "快適客室と地元食材の朝食ビュッフェ"
    }
  });
  assert.equal(pSave.status, 200);
  assert.equal(pSave.payload.verification_checklist.can_generate_immediately, false);

  // 2. オーナーによる明示確認 -> info_status = verified
  const pConf = await call("v2_confirm_info", { confirm_all_existing: true, actor_role: "owner", actor_id: "C001" });
  assert.equal(pConf.status, 200);
  assert.equal(pConf.payload.can_generate_now, true);

  // 3. SNS戦略ドラフト作成 -> 未承認のまま年間48本生成を試行 -> 409 STRATEGY_NOT_APPROVED でブロック
  const sCreate = await call("v2_create_strategy", {
    payload: {
      concept: "那須旅コンシェルジュ型SNS戦略",
      target_audience: "遠方旅行者・出張客・地元朝食客",
      genres: [
        { genre_id: "g1", name: "地域観光・穴場", ratio_percent: 35 },
        { genre_id: "g2", name: "季節イベント・旅のコツ", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
        { genre_id: "g3", name: "朝食・地元グルメ", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
        { genre_id: "g4", name: "客室・駅徒歩3分安心", ratio_percent: 15 }
      ]
    }
  });
  assert.equal(sCreate.status, 200);
  assert.equal(sCreate.payload.strategy.strategy_status, STRATEGY_STATUSES.DRAFT);

  const blockedGen = await call("v2_generate_annual_48", { mode: "ai_omakase" });
  assert.equal(blockedGen.status, 409);
  assert.equal(blockedGen.payload.error_code, "STRATEGY_NOT_APPROVED");

  // 4. 戦略の確認依頼 -> 人間承認
  await call("v2_transition_strategy", { version_number: 1, next_status: "pending_approval", actor_role: "owner", actor_id: "C001" });
  const sAppr = await call("v2_transition_strategy", { version_number: 1, next_status: "approved", actor_role: "owner", actor_id: "C001" });
  assert.equal(sAppr.status, 200);
  assert.equal(sAppr.payload.strategy.strategy_status, STRATEGY_STATUSES.APPROVED);

  // 5. 希望保存と再表示（ダッシュボード再読込）
  const reqSave = await call("v2_save_owner_request", {
    scope: "monthly",
    target_month: 12,
    raw_text: "12月はクリスマス周辺イルミネーション特集を入れたい"
  });
  assert.equal(reqSave.status, 200);

  // 6. AIおまかせで年間48本生成・永続保存
  const gen48 = await call("v2_generate_annual_48", { mode: "ai_omakase" });
  assert.equal(gen48.status, 200);
  assert.equal(gen48.payload.plan.plans.length, 48);
  assert.equal(gen48.payload.plan.allocation_summary.all_months_four, true);
  let rev = gen48.payload.plan.revision;
  const plan1Id = gen48.payload.plan.plans[0].plan_id;
  const plan1OrigTitle = gen48.payload.plan.plans[0].title;

  // 7. 個別再企画 -> 差し戻し（元維持） -> 再企画 -> 採用（adopted）
  const r1 = await call("v2_replan_single", { plan_id: plan1Id, expected_revision: rev });
  assert.equal(r1.status, 200);
  rev = r1.payload.revision;
  const rej1 = await call("v2_reject_replan", { plan_id: plan1Id, expected_revision: rev });
  assert.equal(rej1.status, 200);
  rev = rej1.payload.revision;

  const r2 = await call("v2_replan_single", { plan_id: plan1Id, expected_revision: rev });
  rev = r2.payload.revision;
  const adopt1 = await call("v2_adopt_replan", { plan_id: plan1Id, expected_revision: rev });
  assert.equal(adopt1.status, 200);
  assert.equal(adopt1.payload.adopted_items[0].plan_status, PLAN_STATUSES.ADOPTED);
  rev = adopt1.payload.revision;

  // 8. 月間再企画（5月の2本のみ）
  const mayIds = gen48.payload.plan.plans.filter((p) => p.month === 5).slice(0, 2).map((p) => p.plan_id);
  const mRep = await call("v2_replan_monthly", { month: 5, target_plan_ids: mayIds, expected_revision: rev });
  assert.equal(mRep.status, 200);
  assert.equal(mRep.payload.replanned_count, 2);
  rev = mRep.payload.revision;

  // 9. 論理削除 -> 空き枠化 -> 履歴から復元
  const plan3Id = gen48.payload.plan.plans[2].plan_id;
  const del3 = await call("v2_delete_plan", { plan_id: plan3Id, expected_revision: rev, reason: "テスト削除" });
  assert.equal(del3.status, 200);
  assert.equal(del3.payload.physically_deleted, false);
  rev = del3.payload.revision;

  const rest3 = await call("v2_restore_history", { history_id: del3.payload.history_id, expected_revision: rev });
  assert.equal(rest3.status, 200);
  rev = rest3.payload.revision;

  // 10. 公開済み・制作済み保護ガード検証
  const plan2Id = gen48.payload.plan.plans[1].plan_id;
  const setPub = await call("v2_set_plan_status", { plan_id: plan2Id, plan_status: PLAN_STATUSES.PUBLISHED, expected_revision: rev });
  assert.equal(setPub.status, 200);
  rev = setPub.payload.revision;

  const ownerDelPub = await call("v2_delete_plan", { plan_id: plan2Id, expected_revision: rev, actor_role: "owner" });
  assert.equal(ownerDelPub.status, 403);

  // 11. 年間再企画（採用済みplan1 + 公開済みplan2が自動保護維持）
  const annRep = await call("v2_replan_annual", { expected_revision: rev });
  assert.equal(annRep.status, 200);
  assert.ok(annRep.payload.protected_count >= 2);
  assert.equal(annRep.payload.preview_48.length, 48);

  // 12. ダッシュボード再読み込み後の状態維持確認
  const dash = await call("v2_dashboard");
  assert.equal(dash.status, 200);
  assert.equal(dash.payload.owner_requests.length, 1);
  assert.equal(dash.payload.plan.plans.length, 48);
  assert.equal(dash.payload.plan.plans.find((p) => p.plan_id === plan1Id).plan_status, PLAN_STATUSES.ADOPTED);
  assert.equal(dash.payload.plan.plans.find((p) => p.plan_id === plan2Id).plan_status, PLAN_STATUSES.PUBLISHED);
  assert.equal(dash.payload.plan.plans.find((p) => p.plan_id === plan3Id).plan_status, PLAN_STATUSES.UNREVIEWED);
  assert.ok(dash.payload.history_entries.length >= 6);
  assert.equal(dash.payload.workflow_progress.steps.find((s) => s.key === "strategy_approved").done, true);
  assert.equal(dash.payload.workflow_progress.steps.find((s) => s.key === "annual_generated").done, true);
  assert.notEqual(dash.payload.plan.plans.find((p) => p.plan_id === plan1Id).title, plan1OrigTitle);
});
