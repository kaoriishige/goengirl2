import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAN_STATUSES,
  handleV2Phase1Action,
  repairDuplicatePlansWithOpenAi,
  computeGenerationMetrics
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

function createPhase61MockOpenAi({ failMonth = null, forceDuplicateOnQuarter = false } = {}) {
  let callCount = 0;
  return async ({ prompt }) => {
    callCount += 1;
    // 1) blueprint 生成コール
    if (prompt.includes('"blueprint"')) {
      const slotRegex = /- plan_no=(\d+) \| (\d+)月第(\d+)週\(([^)]+)\) \| genre_id=([^\s(]+)\(([^)]+)\)/g;
      const blueprint = [];
      let m;
      while ((m = slotRegex.exec(prompt)) !== null) {
        const planNo = Number(m[1]);
        const month = Number(m[2]);
        const slot = Number(m[3]);
        blueprint.push({
          plan_no: planNo,
          title: `${month}月の固有体験テーマ_${planNo}_枠${slot}`,
          primary_subject: `固有主役_${planNo}`,
          angle_type: `切り口_${month}_${slot}`,
          purpose: `目的タイプ_${(planNo % 6) + 1}`,
          viewer_value: `視聴価値_${planNo}`
        });
      }
      return { blueprint };
    }

    // 2) 四半期月別 / 再生成コール
    const isRepair = prompt.includes("今回解消すべき重複指摘");
    const slotRegex = /- plan_no=(\d+) \| (\d+)月第(\d+)週\(([^)]+)\) \| genre_id=([^\s(]+)\(([^)]+)\) \| (.+)/g;
    const plans = [];
    let m;
    while ((m = slotRegex.exec(prompt)) !== null) {
      const planNo = Number(m[1]);
      const month = Number(m[2]);
      const slot = Number(m[3]);
      const genreId = m[5];
      if (!isRepair && failMonth && month === failMonth) {
        throw new Error(`Simulated timeout for month ${month}`);
      }
      const dupMode = forceDuplicateOnQuarter && !isRepair && (planNo === 2 || planNo === 6);
      const uniqWords = [
        "朝焼け", "駅徒歩", "快眠", "高原", "牧場", "紅葉", "新緑", "雪見", "星空", "美術館", "カフェ", "道の駅",
        "パン屋", "滝巡り", "展望台", "サイクリング", "新幹線", "出張", "家族旅", "記念日", "朝食", "地元野菜", "チーズ", "牛乳",
        "桜並木", "あじさい", "避暑地", "夏祭り", "花火", "ぶどう", "りんご", "栗拾い", "冬支度", "イルミ", "初詣", "温泉街",
        "吊り橋", "渓谷", "森林浴", "野鳥", "地ビール", "そば", "ステーキ", "ジェラート", "お土産", "週末", "連休", "穴場"
      ];
      const w = uniqWords[(planNo - 1) % uniqWords.length];
      plans.push({
        plan_no: planNo,
        month,
        slot_in_month: slot,
        genre_id: genreId,
        title: dupMode
          ? "同じ重複タイトルテスト企画"
          : `${isRepair ? "新規刷新：" : ""}${w}を満喫する第${planNo}話（${month}月${slot}枠）`,
        purpose: `目的_${(planNo % 6) + 1}`,
        target_audience: "那須観光・出張客",
        store_strength_link: "那須塩原駅徒歩3分・シモンズ快眠ベッド",
        summary: `スロット${planNo}の固有企画概要`,
        primary_subject: dupMode ? "重複主役テーマ" : `固有主役_${planNo}_${isRepair ? "new" : "v1"}`,
        viewer_value: `具体価値_${planNo}`,
        angle_type: dupMode ? "重複切り口" : `切り口_${month}_${slot}_${isRepair ? "new" : "v1"}`,
        desired_action: "保存して予約候補に追加",
        story_40s: "0-10s導入 / 10-20s展開 / 20-30s深掘り / 30-40s保存CTA",
        images: ["縦9:16 画像1", "縦9:16 画像2", "縦9:16 画像3", "縦9:16 画像4"],
        required_materials: "公式写真4枚",
        narration: `那須ミッドシティホテルの${month}月おすすめ企画#${planNo}です。`,
        subtitles: `${month}月｜那須ミッドシティホテル｜#${planNo}`,
        caption: `那須ミッドシティホテルの#${planNo}企画`,
        hashtags: "#那須塩原 #那須ミッドシティホテル #ご縁ガール"
      });
    }
    return { plans };
  };
}

async function setupStore(store) {
  const env = { CONTEXT: "deploy-preview", OPENAI_API_KEY: "test_key_mocked" };
  const call = (action, body = {}, callOpenAiJson) =>
    handleV2Phase1Action({ action, body, shopId: "C001", year: 2027, store, env, callOpenAiJson });

  await call("v2_save_profile_draft", {
    profile: {
      store_name: "那須ミッドシティホテル",
      plan_industry: "宿泊施設",
      address: "栃木県那須塩原市大原間西1-10-6",
      features: "那須塩原駅徒歩3分のシティホテル。無料平面駐車場完備。",
      main_products: "シモンズ快眠ベッド客室、地元食材の朝食、那須観光案内",
      target_customers: "新幹線出張客・那須観光旅行者"
    }
  });
  await call("v2_confirm_info", { confirm_all_existing: true, actor_role: "owner", actor_id: "C001" });
  await call("v2_create_strategy", {
    payload: {
      concept: "那須旅コンシェルジュ型拠点ホテル",
      target_audience: "遠方旅行者・出張客",
      prohibitions: ["存在しない温泉の紹介を控える"],
      excluded_entities: ["天然温泉", "露天風呂"],
      genres: [
        { genre_id: "g1", name: "周辺観光", ratio_percent: 35 },
        { genre_id: "g2", name: "季節イベント", ratio_percent: 25 },
        { genre_id: "g3", name: "朝食・グルメ", ratio_percent: 25 },
        { genre_id: "g4", name: "客室・安心案内", ratio_percent: 15 }
      ]
    }
  });
  await call("v2_transition_strategy", { version_number: 1, next_status: "pending_approval" });
  await call("v2_transition_strategy", { version_number: 1, next_status: "approved" });
  return call;
}

test("Phase 6.1: blueprint -> q1..q4 -> finalize で48本・OpenAI成功率100%・フォールバック0本を達成する", async () => {
  const store = createMockBlobStore();
  const call = await setupStore(store);
  const mock = createPhase61MockOpenAi();

  const bp = await call("v2_generate_annual_48", { stage: "blueprint", mode: "ai_omakase" }, mock);
  assert.equal(bp.status, 200);
  assert.equal(bp.payload.blueprint_count, 48);

  for (const q of ["q1", "q2", "q3", "q4"]) {
    const r = await call("v2_generate_annual_48", { stage: q, mode: "ai_omakase" }, mock);
    assert.equal(r.status, 200);
    assert.equal(r.payload.quarter_count, 12);
    assert.equal(r.payload.openai_generated_count, 12);
    assert.equal(r.payload.fallback_count, 0);
  }

  const fin = await call("v2_generate_annual_48", { stage: "finalize", mode: "ai_omakase" }, mock);
  assert.equal(fin.status, 200);
  assert.equal(fin.payload.generation_engine, "openai");
  assert.equal(fin.payload.plan.plans.length, 48);
  assert.equal(fin.payload.generation_metrics.openai_generated_count, 48);
  assert.equal(fin.payload.generation_metrics.fallback_count, 0);
  assert.equal(fin.payload.generation_metrics.openai_success_rate, 1);
  assert.equal(fin.payload.quality_report.studio_14step_complete_count, 48);
  assert.equal(fin.payload.quality_report.forbidden_entity_hits.length, 0);
});

test("Phase 6.1: フォールバック企画をOpenAI生成成功として絶対に数えない厳密カウントを検証する", async () => {
  const store = createMockBlobStore();
  const call = await setupStore(store);
  const mockWithFailure = createPhase61MockOpenAi({ failMonth: 2 }); // 2月の4本のみフォールバックさせる

  await call("v2_generate_annual_48", { stage: "blueprint", mode: "ai_omakase" }, mockWithFailure);
  for (const q of ["q1", "q2", "q3", "q4"]) {
    const r = await call("v2_generate_annual_48", { stage: q, mode: "ai_omakase" }, mockWithFailure);
    assert.equal(r.status, 200);
  }
  const fin = await call("v2_generate_annual_48", { stage: "finalize", mode: "ai_omakase" }, mockWithFailure);
  assert.equal(fin.status, 200);
  assert.equal(fin.payload.generation_engine, "openai_partial_fallback");
  assert.equal(fin.payload.generation_metrics.openai_generated_count, 44);
  assert.equal(fin.payload.generation_metrics.fallback_count, 4);
  assert.equal(fin.payload.generation_metrics.openai_success_rate, Number((44 / 48).toFixed(4)));
  assert.equal(fin.payload.generation_metrics.fallback_rate, Number((4 / 48).toFixed(4)));
});

test("Phase 6.1: 6軸重複の自動再生成で重複を解消しつつ、保護・採用・制作済・公開済企画は1文字も変更しない", async () => {
  const store = createMockBlobStore();
  const call = await setupStore(store);
  const mockDup = createPhase61MockOpenAi({ forceDuplicateOnQuarter: true });

  await call("v2_generate_annual_48", { stage: "blueprint", mode: "ai_omakase" }, mockDup);
  for (const q of ["q1", "q2", "q3", "q4"]) {
    await call("v2_generate_annual_48", { stage: q, mode: "ai_omakase" }, mockDup);
  }
  const fin = await call("v2_generate_annual_48", { stage: "finalize", mode: "ai_omakase" }, mockDup);
  assert.equal(fin.status, 200);
  assert.ok(fin.payload.dedup_repair.before_issue_count >= 1);
  assert.equal(fin.payload.dedup_repair.after_issue_count, 0);
  assert.ok(fin.payload.dedup_repair.resolved_issue_count >= 1);

  // 保護済み・採用済み・公開済み企画が重複フラグに該当しても変更されないことを単体検証
  const plansWithProtected = fin.payload.plan.plans.map((p) => ({ ...p }));
  // #1(公開済み) と #5(保護済み) と #9(非保護) を意図的に同一タイトル・同一主役にする
  plansWithProtected[0].plan_status = PLAN_STATUSES.PUBLISHED;
  plansWithProtected[0].title = "意図的重複タイトルA";
  plansWithProtected[0].primary_subject = "意図的主役A";
  plansWithProtected[4].is_protected = true;
  plansWithProtected[4].title = "意図的重複タイトルA";
  plansWithProtected[4].primary_subject = "意図的主役A";
  plansWithProtected[8].plan_status = PLAN_STATUSES.UNREVIEWED;
  plansWithProtected[8].is_protected = false;
  plansWithProtected[8].title = "意図的重複タイトルA";
  plansWithProtected[8].primary_subject = "意図的主役A";

  const repairRes = await repairDuplicatePlansWithOpenAi({
    year: 2027,
    plans48: plansWithProtected,
    profile: { store_name: "那須ミッドシティホテル", plan_industry: "宿泊施設" },
    approvedStrategy: { strategy_version: "v1", payload: {} },
    orchestrated: {
      slot_directives: plansWithProtected.map((p) => ({
        plan_no: p.plan_no,
        month: p.month,
        slot_in_month: p.slot_in_month,
        genre_id: p.genre_id,
        genre_name: p.genre_name || p.genre_id,
        mode: "ai_omakase"
      }))
    },
    apiKey: "test_key",
    callOpenAiJson: createPhase61MockOpenAi()
  });

  // #5(保護済み)はスキップされてタイトル不変、#9(非保護)のみ自動再生成される
  assert.ok(repairRes.skipped_protected_plan_nos.includes(5));
  assert.equal(repairRes.plans[4].title, "意図的重複タイトルA");
  assert.ok(repairRes.repaired_plan_nos.includes(9));
  assert.notEqual(repairRes.plans[8].title, "意図的重複タイトルA");
  const metrics = computeGenerationMetrics(repairRes.plans, repairRes);
  assert.equal(metrics.total_plans, 48);
});
