import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAN_STATUSES,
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

/**
 * 決定論モックOpenAIコール: プロンプト内の各スロット (plan_no / month / slot_in_month / genre_id) と
 * 店舗名・特徴・主力商品を読み取り、14工程スタジオ互換の店舗固有48本JSONを返す。
 * 同時にプロンプトへ渡された全コンテキスト（前半回避リスト・禁止事項等）を検証可能にする。
 */
function createPromptInspectingMockOpenAi(capturedPrompts = []) {
  return async ({ prompt }) => {
    capturedPrompts.push(prompt);
    const storeName = (prompt.match(/- 店舗名: (.+)/) || [])[1] || "店舗";
    const mainProducts = (prompt.match(/- 主力商品・体験・サービス: (.+)/) || [])[1] || "看板体験";
    const features = (prompt.match(/- 特徴・強み: (.+)/) || [])[1] || "強み";

    const plans = [];
    const slotRegex = /- plan_no=(\d+) \| (\d+)月第(\d+)週\(([^)]+)\) \| genre_id=([^\s(]+)\(([^)]+)\) \| (.+)/g;
    let m;
    while ((m = slotRegex.exec(prompt)) !== null) {
      const planNo = Number(m[1]);
      const month = Number(m[2]);
      const slotInMonth = Number(m[3]);
      const season = m[4];
      const genreId = m[5];
      const genreName = m[6];
      const reqInfo = m[7];

      plans.push({
        plan_no: planNo,
        month,
        slot_in_month: slotInMonth,
        genre_id: genreId,
        title: `${month}月・${storeName}の「${mainProducts.slice(0, 14)}」×${genreName}体験（#${planNo}）`,
        purpose: `${storeName}ならではの「${features.slice(0, 18)}」を伝え、保存と予約・来店につなげる`,
        target_audience: `${season}に${storeName}を検討する顧客層`,
        store_strength_link: `${storeName}の確定強み「${features.slice(0, 24)}」に直結`,
        summary: `${reqInfo.slice(0, 60)} を反映した40秒ショート動画`,
        primary_subject: `${storeName}_主役_${planNo}`,
        viewer_value: `${season}に役立つ${storeName}限定の具体情報_${planNo}`,
        angle_type: `切り口_${genreId}_${planNo}`,
        desired_action: `投稿を保存して${storeName}を予約・訪問する`,
        story_40s: `0-10s:${storeName}の象徴カット / 10-20s:${mainProducts.slice(0, 14)}の魅力 / 20-30s:${features.slice(0, 16)}の安心情報 / 30-40s:保存・予約喚起`,
        images: [
          `縦9:16 画像1: ${storeName}の象徴カット`,
          `縦9:16 画像2: ${mainProducts.slice(0, 14)}のクローズアップ`,
          `縦9:16 画像3: ${features.slice(0, 16)}が伝わるシーン`,
          `縦9:16 画像4: アクセス案内と保存CTA`
        ],
        required_materials: `${storeName}の公式写真4枚`,
        narration: `${season}におすすめ！${storeName}ならではの${mainProducts.slice(0, 16)}をお届けします。`,
        subtitles: `${month}月｜${storeName}｜${genreName}`,
        caption: `${storeName}の${month}月おすすめ企画！${features.slice(0, 20)}`,
        hashtags: `#${storeName.replace(/\s+/g, "")} #ご縁ガール`
      });
    }
    return { plans };
  };
}

async function setupVerifiedStoreWithApprovedStrategy(store, shopId, profile, strategyPayload) {
  const env = { CONTEXT: "deploy-preview", OPENAI_API_KEY: "test_key_mocked" };
  const call = (action, body = {}, callOpenAiJson) =>
    handleV2Phase1Action({ action, body, shopId, year: 2027, store, env, callOpenAiJson });

  await call("v2_save_profile_draft", { profile });
  const conf = await call("v2_confirm_info", { confirm_all_existing: true, actor_role: "owner", actor_id: shopId });
  assert.equal(conf.payload.can_generate_now, true);

  await call("v2_create_strategy", { payload: strategyPayload });
  await call("v2_transition_strategy", { version_number: 1, next_status: "pending_approval", actor_role: "owner", actor_id: shopId });
  const appr = await call("v2_transition_strategy", { version_number: 1, next_status: "approved", actor_role: "owner", actor_id: shopId });
  assert.equal(appr.status, 200);
  return call;
}

// ----------------------------------------------------------------------------
// 1. OpenAI半期24+24直列接続・14工程スタジオ互換・保護企画維持・2ステップ永続化
// ----------------------------------------------------------------------------
test("Phase 6: OpenAI半期24+24直列生成(2ステップ)で48本・毎月4本・ジャンル一致・14工程互換・保護企画維持を達成する", async () => {
  const store = createMockBlobStore();
  const captured = [];
  const mockOpenAi = createPromptInspectingMockOpenAi(captured);

  const call = await setupVerifiedStoreWithApprovedStrategy(
    store,
    "C001",
    {
      store_name: "那須ミッドシティホテル",
      plan_industry: "宿泊施設",
      address: "栃木県那須塩原市大原間西1-10-6",
      features: "那須塩原駅徒歩3分のビジネス・観光拠点ホテル。温泉なし。",
      main_products: "シモンズ快眠ベッド客室、地元食材の朝食ビュッフェ、那須観光モデルコース案内",
      target_customers: "新幹線出張客・那須観光の拠点を探す旅行者"
    },
    {
      concept: "那須旅コンシェルジュ型拠点ホテル戦略",
      target_audience: "遠方旅行者・出張客",
      prohibitions: ["存在しない温泉や露天風呂の紹介を禁止"],
      excluded_entities: ["天然温泉", "露天風呂"],
      genres: [
        { genre_id: "g1", name: "那須周辺観光コンシェルジュ", ratio_percent: 35 },
        { genre_id: "g2", name: "季節イベント先取り", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
        { genre_id: "g3", name: "地元食材の朝食", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
        { genre_id: "g4", name: "駅徒歩3分・快眠客室", ratio_percent: 15 }
      ]
    }
  );

  // オーナー希望を1件保存（12月月間希望）
  await call("v2_save_owner_request", {
    scope: "monthly",
    target_month: 12,
    raw_text: "12月は新幹線で来る旅行者向けに那須の冬旅モデルコースを紹介したい"
  });

  // 2ステップ生成: 前半24本 -> 後半24本
  const firstRes = await call("v2_generate_annual_48", { half: "first", mode: "owner_input" }, mockOpenAi);
  assert.equal(firstRes.status, 200);
  assert.equal(firstRes.payload.generation_engine, "openai");
  assert.equal(firstRes.payload.first_half_count, 24);

  const secondRes = await call("v2_generate_annual_48", { half: "second", mode: "owner_input" }, mockOpenAi);
  assert.equal(secondRes.status, 200);
  assert.equal(secondRes.payload.generation_engine, "openai");
  assert.equal(secondRes.payload.plan.plans.length, 48);
  assert.equal(secondRes.payload.plan.allocation_summary.all_months_four, true);
  assert.equal(secondRes.payload.plan.allocation_summary.all_genres_match_quota, true);

  // 品質レポート検証: 14工程スタジオ互換48/48・スロット完全一致・禁止エンティティ0件
  const qr = secondRes.payload.quality_report;
  assert.equal(qr.ok, true);
  assert.equal(qr.slot_and_genre_strict_match, true);
  assert.equal(qr.studio_14step_complete_count, 48);
  assert.equal(qr.forbidden_entity_hits.length, 0);
  assert.ok(qr.store_specificity_ratio >= 0.9);

  // 後半プロンプト(7月〜12月の各月バッチ)に前半24本が重複回避リストとして渡っていること
  assert.equal(captured.length, 12);
  for (const p of captured.slice(6)) {
    assert.ok(p.includes("既出・保護企画（重複回避リスト）"));
    assert.ok(p.includes("#1(1月)"));
  }

  // 保護企画を設定して再生成しても保護企画が1文字も上書きされないこと
  let rev = secondRes.payload.plan.revision;
  const protectedId = secondRes.payload.plan.plans[0].plan_id;
  const protectedTitle = secondRes.payload.plan.plans[0].title;
  const setPub = await call("v2_set_plan_status", { plan_id: protectedId, plan_status: PLAN_STATUSES.PUBLISHED, expected_revision: rev });
  assert.equal(setPub.status, 200);

  const regenBoth = await call("v2_generate_annual_48", { half: "both", mode: "ai_omakase" }, mockOpenAi);
  assert.equal(regenBoth.status, 200);
  const afterProtected = regenBoth.payload.plan.plans.find((p) => p.plan_id === protectedId);
  assert.equal(afterProtected.title, protectedTitle);
  assert.equal(afterProtected.plan_status, PLAN_STATUSES.PUBLISHED);
});

// ----------------------------------------------------------------------------
// 2. 同業種（宿泊施設）でも店舗情報が異なれば企画内容が明確に異なることの検証
// ----------------------------------------------------------------------------
test("Phase 6: 同じ業種(宿泊施設)の2店舗で店舗固有の強み・商品に応じた全く異なる48本企画が生成される", async () => {
  const storeA = createMockBlobStore();
  const storeB = createMockBlobStore();
  const mockA = createPromptInspectingMockOpenAi();
  const mockB = createPromptInspectingMockOpenAi();

  const callA = await setupVerifiedStoreWithApprovedStrategy(
    storeA,
    "C001",
    {
      store_name: "那須ミッドシティホテル",
      plan_industry: "宿泊施設",
      address: "栃木県那須塩原市大原間西1-10-6",
      features: "那須塩原駅徒歩3分のビジネス・観光拠点ホテル",
      main_products: "シモンズ快眠ベッド客室、地元野菜の朝食ビュッフェ",
      target_customers: "新幹線出張客・観光拠点を探す旅行者"
    },
    {
      concept: "駅徒歩3分を活かした那須旅コンシェルジュ戦略",
      target_audience: "出張客・観光拠点層",
      excluded_entities: ["源泉かけ流し", "露天風呂", "囲炉裏懐石"],
      genres: [
        { genre_id: "g1", name: "周辺観光案内", ratio_percent: 35 },
        { genre_id: "g2", name: "季節旅ガイド", ratio_percent: 25 },
        { genre_id: "g3", name: "朝食紹介", ratio_percent: 25 },
        { genre_id: "g4", name: "駅近・快眠客室", ratio_percent: 15 }
      ]
    }
  );

  const callB = await setupVerifiedStoreWithApprovedStrategy(
    storeB,
    "C099",
    {
      store_name: "山里の湯 隠れ宿 つつじ庵",
      plan_industry: "宿泊施設",
      address: "栃木県那須町湯本",
      features: "全8室の離れ客室と源泉かけ流し露天風呂で過ごす非日常の癒し宿",
      main_products: "源泉かけ流し露天風呂、炭火囲炉裏懐石、全8室離れ客室",
      target_customers: "記念日カップル・大人のご褒美温泉旅"
    },
    {
      concept: "宿そのものが目的地となる非日常温泉リトリート戦略",
      target_audience: "記念日カップル・大人旅層",
      excluded_entities: ["駅徒歩3分", "ビジネス出張"],
      genres: [
        { genre_id: "g1", name: "源泉露天風呂の癒し", ratio_percent: 35 },
        { genre_id: "g2", name: "囲炉裏懐石・旬の会席", ratio_percent: 25 },
        { genre_id: "g3", name: "全8室離れの非日常空間", ratio_percent: 25 },
        { genre_id: "g4", name: "記念日・大人の過ごし方", ratio_percent: 15 }
      ]
    }
  );

  const resA = await callA("v2_generate_annual_48", { half: "both", mode: "ai_omakase" }, mockA);
  const resB = await callB("v2_generate_annual_48", { half: "both", mode: "ai_omakase" }, mockB);

  assert.equal(resA.status, 200);
  assert.equal(resB.status, 200);
  assert.equal(resA.payload.quality_report.forbidden_entity_hits.length, 0);
  assert.equal(resB.payload.quality_report.forbidden_entity_hits.length, 0);

  // 2店舗のタイトル一致数が 0 件（完全に店舗固有の48本になっていること）
  const titlesA = new Set(resA.payload.plan.plans.map((p) => p.title));
  const overlapCount = resB.payload.plan.plans.filter((p) => titlesA.has(p.title)).length;
  assert.equal(overlapCount, 0);

  // 店舗Aの企画に「露天風呂」が0件、店舗Bの企画に「露天風呂」が含まれること
  const corpusA = resA.payload.plan.plans.map((p) => p.title + p.summary).join(" ");
  const corpusB = resB.payload.plan.plans.map((p) => p.title + p.summary).join(" ");
  assert.equal(corpusA.includes("露天風呂"), false);
  assert.equal(corpusB.includes("露天風呂"), true);
});
