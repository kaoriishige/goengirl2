import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAN_STATUSES,
  checkSixAxisDuplicates,
  classifyOpenAiError,
  computeGenerationMetrics,
  repairDuplicatePlansWithOpenAi,
  repairFallbackPlansWithOpenAi
} from "../netlify/functions/lib/sns_engine_v2/index.mjs";

function makePlan(no, month, slot, overrides = {}) {
  return {
    plan_id: `pln_2026_${String(month).padStart(2, "0")}_${String(slot).padStart(2, "0")}`,
    plan_no: no,
    month,
    slot_in_month: slot,
    genre_id: "g1",
    genre_name: "主力紹介",
    plan_status: PLAN_STATUSES.UNREVIEWED,
    is_protected: false,
    generation_source: "openai",
    title: `固有タイトル第${no}話_${month}月${slot}枠`,
    purpose: `目的_${no}`,
    target_audience: "顧客層",
    store_strength_link: "店舗の強み",
    summary: `概要_${no}`,
    primary_subject: `主役_${no}`,
    viewer_value: `価値_${no}`,
    angle_type: `切り口_${month}_${slot}`,
    desired_action: "保存して来店",
    story_40s: "4段構成",
    images: ["画1", "画2", "画3", "画4"],
    required_materials: "写真4枚",
    narration: "ナレーション",
    subtitles: "テロップ",
    caption: "キャプション",
    hashtags: "#ご縁ガール",
    ...overrides
  };
}

test("Phase 6.2: チェッカー上重複と視聴者から見た別価値(非重複)を正確に区別する", () => {
  const plans = [
    // 主力商品が非連続月(3月・5月・11月)で3回、切り口・目的・価値が完全に別 -> 別価値(非実質重複)
    makePlan(10, 3, 2, {
      title: "地元米で春の食卓を整える",
      primary_subject: "那須塩原産コシヒカリ",
      angle_type: "新生活の食卓提案",
      purpose: "新生活の主食として地元米を知ってもらう",
      viewer_value: "春の献立に合うお米選びがわかる"
    }),
    makePlan(19, 5, 3, {
      title: "コシヒカリをおいしく炊く前のひと手間",
      primary_subject: "那須塩原産コシヒカリ",
      angle_type: "炊飯前のプロ技",
      purpose: "農家直伝の研ぎ方・浸水ノウハウで保存を狙う",
      viewer_value: "家庭でふっくら炊く具体手順が手に入る"
    }),
    makePlan(42, 11, 2, {
      title: "新米シーズン到来、炊き上がりの艶と香り",
      primary_subject: "那須塩原産コシヒカリ",
      angle_type: "新米五感シズル",
      purpose: "収穫期の新米フェアへ週末来店を促す",
      viewer_value: "今だけの秋の新米入荷タイミングがわかる"
    }),
    // 同じ主役が連続月(8月・9月)＋似た価値 -> 実質重複
    makePlan(29, 8, 1, {
      title: "夏の店頭で探す地元フルーツ",
      primary_subject: "地元フルーツ",
      angle_type: "店頭の旬探し",
      purpose: "店頭で旬の果物を探す来店を促す",
      viewer_value: "店頭で旬の果物を見つける楽しみ"
    }),
    makePlan(33, 9, 1, {
      title: "初秋の店頭で探す地元フルーツ",
      primary_subject: "地元フルーツ",
      angle_type: "初秋の旬探し",
      purpose: "店頭で旬の果物を探す来店を促す",
      viewer_value: "店頭で旬の果物を見つける楽しみ"
    })
  ];

  const report = checkSixAxisDuplicates(plans);
  assert.equal(report.non_duplicate_distinct_value_count, 1);
  assert.ok(report.substantive_issue_count >= 1);
  // コシヒカリ(#42)は別価値なので実質重複フラグに含まれない
  assert.equal(report.substantive_flagged_plan_nos.includes(42), false);
  // 連続重複の地元フルーツ(#33)は実質重複フラグに含まれる
  assert.equal(report.substantive_flagged_plan_nos.includes(33), true);
});

test("Phase 6.2: フォールバック原因4分類と救済再生成(保護不変・失敗時はOpenAI成功へ計上しない)", async () => {
  assert.equal(classifyOpenAiError("The operation was aborted due to timeout"), "timeout");
  assert.equal(classifyOpenAiError("Invalid prompt: your prompt was flagged as potentially violating our usage policy"), "safety_policy");
  assert.equal(classifyOpenAiError("Unterminated string in JSON at position 123"), "json_parse");
  assert.equal(classifyOpenAiError("HTTP 502 Bad Gateway"), "other");

  const plans = [
    makePlan(1, 1, 1, { generation_source: "fallback", title: "FB_#1" }),
    makePlan(2, 1, 2, { generation_source: "fallback", title: "FB_#2" }),
    makePlan(3, 1, 3, { generation_source: "fallback", is_protected: true, title: "FB_PROTECTED_#3" }),
    makePlan(4, 1, 4, { generation_source: "openai", title: "AI_#4" })
  ];

  // #1は救済成功、#2はタイムアウト継続、#3は保護のためスキップ
  const mockCall = async ({ prompt }) => {
    if (prompt.includes("plan_no=2")) {
      throw new Error("The operation was aborted due to timeout");
    }
    return {
      plans: [
        {
          plan_no: 1,
          month: 1,
          slot_in_month: 1,
          genre_id: "g1",
          title: "救済成功したOpenAI企画#1",
          purpose: "新規目的",
          target_audience: "地元客",
          store_strength_link: "朝採れ野菜",
          summary: "救済後の概要",
          primary_subject: "冬野菜の甘み",
          viewer_value: "冬の旬がわかる",
          angle_type: "農家解説",
          desired_action: "保存する",
          story_40s: "4段構成",
          images: ["1", "2", "3", "4"],
          required_materials: "写真4枚",
          narration: "セリフ",
          subtitles: "テロップ",
          caption: "投稿文",
          hashtags: "#ご縁ガール"
        }
      ]
    };
  };

  const res = await repairFallbackPlansWithOpenAi({
    year: 2026,
    plans48: plans,
    profile: { store_name: "のんのん屋", plan_industry: "農産物直売所" },
    approvedStrategy: { strategy_version: "v1", payload: {} },
    orchestrated: { slot_directives: [] },
    apiKey: "test_key",
    callOpenAiJson: mockCall
  });

  assert.deepEqual(res.recovered_plan_nos, [1]);
  assert.deepEqual(res.still_fallback_plan_nos, [2]);
  assert.deepEqual(res.skipped_protected_plan_nos, [3]);
  assert.equal(res.error_categories.timeout, 1);
  assert.equal(res.plans[0].generation_source, "openai");
  assert.equal(res.plans[1].generation_source, "fallback");
  assert.equal(res.plans[2].title, "FB_PROTECTED_#3");

  const m = computeGenerationMetrics(res.plans);
  // OpenAI成功は #1 と #4 の2本のみ（#2・#3のフォールバックは絶対に数えない）
  assert.equal(m.openai_generated_count, 2);
  assert.equal(m.fallback_count, 2);
});

test("Phase 6.2: 実質重複のみ4軸刷新し、別価値(非重複)と保護企画は一切変更しない", async () => {
  const plans = [
    makePlan(10, 3, 2, {
      title: "地元米で春の食卓を整える",
      primary_subject: "那須塩原産コシヒカリ",
      angle_type: "新生活の食卓",
      purpose: "新生活の主食提案",
      viewer_value: "春の米選びがわかる"
    }),
    makePlan(19, 5, 3, {
      title: "コシヒカリをおいしく炊く前のひと手間",
      primary_subject: "那須塩原産コシヒカリ",
      angle_type: "炊飯プロ技",
      purpose: "研ぎ方ノウハウで保存狙い",
      viewer_value: "ふっくら炊く手順"
    }),
    makePlan(42, 11, 2, {
      title: "新米シーズン到来、炊き上がりの艶",
      primary_subject: "那須塩原産コシヒカリ",
      angle_type: "新米シズル",
      purpose: "収穫期フェア来店促進",
      viewer_value: "新米入荷時期がわかる"
    }),
    makePlan(29, 8, 1, {
      title: "夏の店頭で探す地元フルーツ",
      primary_subject: "地元フルーツ",
      angle_type: "店頭の旬探し",
      purpose: "店頭来店を促す",
      viewer_value: "旬の果物を見つける楽しみ"
    }),
    makePlan(33, 9, 1, {
      title: "初秋の店頭で探す地元フルーツ",
      primary_subject: "地元フルーツ",
      angle_type: "初秋の旬探し",
      purpose: "店頭来店を促す",
      viewer_value: "旬の果物を見つける楽しみ"
    })
  ];

  const mockRepair = async () => ({
    plans: [
      {
        plan_no: 33,
        month: 9,
        slot_in_month: 1,
        genre_id: "g1",
        title: "秋分の日、畑から届く根菜の保存術",
        purpose: "家庭で長持ちさせる保存知識で保存率を高める",
        target_audience: "地元主婦",
        store_strength_link: "朝採れ野菜の鮮度",
        summary: "秋根菜の保存コツを農家直伝で紹介",
        primary_subject: "秋の根菜保存術",
        viewer_value: "野菜を無駄なく使い切る保存テク",
        angle_type: "保存ノウハウ解説",
        desired_action: "保存して週末買い物へ",
        story_40s: "4段構成",
        images: ["1", "2", "3", "4"],
        required_materials: "根菜写真4枚",
        narration: "セリフ",
        subtitles: "テロップ",
        caption: "投稿文",
        hashtags: "#のんのん屋 #ご縁ガール"
      }
    ]
  });

  const res = await repairDuplicatePlansWithOpenAi({
    year: 2026,
    plans48: plans,
    profile: { store_name: "のんのん屋", plan_industry: "農産物直売所", main_products: "朝採れ野菜、那須塩原産コシヒカリ" },
    approvedStrategy: { strategy_version: "v1", payload: {} },
    orchestrated: {
      slot_directives: plans.map((p) => ({
        plan_no: p.plan_no,
        month: p.month,
        slot_in_month: p.slot_in_month,
        genre_id: p.genre_id,
        genre_name: p.genre_name,
        mode: "ai_omakase"
      }))
    },
    apiKey: "test_key",
    callOpenAiJson: mockRepair
  });

  // 実質重複の #33 のみが4軸刷新され、別価値の #42(コシヒカリ) は無改変
  assert.deepEqual(res.repaired_plan_nos, [33]);
  assert.equal(res.plans.find((p) => p.plan_no === 42).title, "新米シーズン到来、炊き上がりの艶");
  assert.equal(res.plans.find((p) => p.plan_no === 33).primary_subject, "秋の根菜保存術");
  assert.equal(res.after_substantive_issue_count, 0);
});
