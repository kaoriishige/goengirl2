import assert from "node:assert/strict";
import { isExcludedShop, loadVersionedArtifact } from "../netlify/functions/lib/sns_strategy/storage.mjs";
import { runMarketResearch } from "../netlify/functions/lib/sns_strategy/market_research.mjs";
import { runCompetitorResearch } from "../netlify/functions/lib/sns_strategy/competitor_research.mjs";
import { runSnsAccountAudit } from "../netlify/functions/lib/sns_strategy/sns_audit.mjs";
import { runStrategyIntegration } from "../netlify/functions/lib/sns_strategy/strategy_integrator.mjs";
import {
  runPreviewPlanQualityPipeline,
  validateAnnualPlansQuality
} from "../netlify/functions/lib/sns_strategy/plan_connector.mjs";
import {
  runOptimizationLoop,
  syncPublicPostMetrics,
  upsertPostMetric
} from "../netlify/functions/lib/sns_strategy/post_analytics.mjs";

function createMemStore() {
  const map = new Map();
  return {
    map,
    async setJSON(key, val) {
      map.set(key, JSON.parse(JSON.stringify(val)));
    },
    async get(key) {
      return map.has(key) ? JSON.parse(JSON.stringify(map.get(key))) : null;
    },
    async list({ prefix = "" } = {}) {
      const blobs = [];
      for (const k of map.keys()) {
        if (k.startsWith(prefix)) blobs.push({ key: k });
      }
      return { blobs };
    }
  };
}

const NONNON_PROFILE = {
  store_name: "のんのん屋",
  plan_industry: "農産物直売所",
  address: "栃木県那須塩原市島方534-3",
  sns_url: "https://www.instagram.com/nonnonya_nasu/",
  features: "地元農家の朝採れ野菜、地元農家の米、稲見商店の卵、懐かしい駄菓子コーナー、地域の子どもたちが集う直売所。",
  main_products: "地元野菜、地元農家の米、稲見商店の卵、駄菓子"
};

async function runTests() {
  // 1. C005 / C006 除外ガード
  assert.equal(isExcludedShop("C005"), true);
  assert.equal(isExcludedShop("c006"), true);
  assert.equal(isExcludedShop("C007"), false);

  const strategyStore = createMemStore();

  // 2. Phase 2: 市場・地域需要調査（事実と仮説分離・出典・前回差分）
  const mockMarketCall = async () => ({
    parsed: {
      region_summary: "那須塩原市島方エリアは地元生活者と那須観光通過客が交差する商圏。",
      verified_facts: {
        regional_search_demand: [
          { keyword_or_topic: "那須塩原 直売所 朝採れ野菜", evidence_summary: "地元新鮮野菜の検索需要が高い", source_url: "https://example.jp/nasu-veg", confidence: "high" }
        ],
        seasonal_demand: [{ season_or_months: "9〜10月", demand_topic: "地元農家の新米シーズン", source_url: "https://example.jp/rice", confidence: "high" }],
        regional_events_and_topics: [],
        product_service_trends: [{ trend: "産地直送のこだわり卵人気", evidence_summary: "稲見商店など地域銘柄卵への関心", source_url: "https://example.jp/egg", confidence: "medium" }]
      },
      ai_hypotheses: {
        customer_interest_themes: ["朝採れ野菜の入荷時間", "子どもと楽しめる駄菓子体験"],
        visit_motivation_needs: ["安心できる地元生産者の顔が見える買い物"],
        opportunity_notes: "地元野菜×卵×米×駄菓子の地域交流拠点として差別化可能。"
      },
      sources: [{ url: "https://example.jp/nasu-veg", title: "那須塩原直売所ガイド", confidence: "high" }]
    },
    citations: []
  });

  const market1 = await runMarketResearch({
    apiKey: "test",
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    callOpenAi: mockMarketCall
  });
  assert.equal(market1.diff_from_previous.has_previous, false);
  assert.ok(market1.sources.length >= 1);
  assert.ok(market1.missing_or_unavailable.some((m) => m.status === "unavailable"));
  assert.ok(market1.verified_facts.regional_search_demand.length === 1);
  assert.ok(market1.ai_hypotheses.customer_interest_themes.length === 2);

  // 2回目実行で前回差分が記録されること
  const market2 = await runMarketResearch({
    apiKey: "test",
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    callOpenAi: mockMarketCall
  });
  assert.equal(market2.diff_from_previous.has_previous, true);
  const marketHist = await loadVersionedArtifact(strategyStore, "market", "C007");
  assert.ok(marketHist.history_count >= 1);

  // 3. Phase 3: 競合調査（公開Instagram API補完＋非公開インサイト明記）
  const comp = await runCompetitorResearch({
    apiKey: "test",
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    callOpenAi: async () => ({
      parsed: {
        competitors: [
          {
            name: "近隣道の駅直売所A",
            area: "那須塩原市",
            official_url: "https://example.jp/comp-a",
            sns_url: "https://www.instagram.com/comp_a_nasu/",
            posting_themes: ["観光土産", "ソフトクリーム"],
            strengths: ["大型駐車場"],
            differentiation_gaps: ["地域の子どもたちとの日常交流・駄菓子文化が弱い"],
            source_url: "https://example.jp/comp-a",
            confidence: "high"
          }
        ],
        differentiation_summary: "大型観光施設と異なり、地元農家の米・稲見商店の卵・駄菓子と子どもたちの日常交流が最大の差別化。"
      },
      citations: []
    }),
    fetchIgPublic: async () => ({
      ok: true,
      fetched_at: new Date().toISOString(),
      profile: { followers_count: 1800, media_count: 120 },
      metrics_summary: { posts_per_week: 2.5, avg_likes: 64, avg_comments: 3 }
    })
  });
  assert.equal(comp.competitors.length, 1);
  assert.equal(comp.competitors[0].public_api_metrics.followers_count, 1800);
  assert.ok(comp.missing_or_unavailable.some((m) => m.status === "unavailable"));

  // 4. Phase 4: SNSアカウント診断（既存投稿多数店舗を新規扱いしない）
  const audit = await runSnsAccountAudit({
    apiKey: "test",
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    fetchIgPublic: async () => ({
      ok: true,
      fetched_at: new Date().toISOString(),
      url: "https://www.instagram.com/nonnonya_nasu/",
      profile: { username: "nonnonya_nasu", name: "のんのん屋", biography: "那須塩原の直売所", followers_count: 920, media_count: 85 },
      metrics_summary: { analyzed_posts_count: 20, posts_per_week: 3.1, avg_likes: 42, avg_comments: 2.4 },
      posts: [
        { id: "m1", permalink: "https://www.instagram.com/reel/abc1/", media_type: "VIDEO", timestamp: "2026-04-01T08:00:00Z", caption: "今朝の朝採れ野菜と稲見商店の卵入荷！", like_count: 58, comments_count: 4 }
      ]
    }),
    callOpenAi: async () => ({
      parsed: {
        account_direction: "地域密着の温かさが伝わる日常発信",
        theme_consistency: { score_label: "高", analysis: "入荷速報が安定" },
        posting_frequency_analysis: "週3本ペースで継続運用済み",
        unique_charm_transmission: { is_transmitted: "一部のみ", analysis: "野菜入荷は伝わるが駄菓子や子どもたちとの交流ストーリーが少ない" },
        content_bias: ["入荷写真の単発告知に偏り"],
        public_engagement_trends: "生産者や卵・米の具体名入り投稿でいいねが高い",
        improvement_points: ["駄菓子コーナーや子どもたちの笑顔を動画化"],
        growth_themes: ["稲見商店の卵", "地元農家の米", "駄菓子と地域の子どもたち"]
      },
      citations: []
    })
  });
  assert.equal(audit.account_maturity, "established");
  assert.ok(audit.missing_or_unavailable.some((m) => /非公開インサイト/.test(m.item)));

  // 5. Phase 5: 店舗別SNS戦略統合
  const strategy = await runStrategyIntegration({
    apiKey: "test",
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    marketResearch: market2,
    competitorResearch: comp,
    snsAudit: audit,
    callOpenAi: async () => ({
      parsed: {
        unique_strengths: ["地元野菜", "地元農家の米", "稲見商店の卵", "駄菓子と地域の子どもたち"],
        must_reflect_keywords: ["地元野菜", "地元農家の米", "稲見商店の卵", "駄菓子", "子どもたち"],
        target_audiences: [{ segment: "地元ファミリー層", needs: "安心な食材と子どもが喜ぶ体験", timing: "週末・放課後" }],
        customer_interest_themes: ["朝採れ野菜", "卵かけご飯", "駄菓子選び"],
        competitor_differentiation: "観光型大型直売所にはない、稲見商店の卵×地元農家の米×駄菓子で子どもが集う地域拠点",
        account_policy: "生産者の顔と地域の子どもの笑顔を主役にする",
        content_pillars: [{ pillar_name: "地元食材", ratio_pct: 50, purpose: "来店動機" }],
        monthly_slots: [
          { slot_no: 1, tag: "朝採れ地元野菜・旬の魅力枠", audience: "地元主婦", angle: "今朝の地元野菜の鮮度と食べ方" },
          { slot_no: 2, tag: "地元農家の米・稲見商店の卵枠", audience: "家族層", angle: "地元農家の米と稲見商店の卵の絶品TKG" },
          { slot_no: 3, tag: "駄菓子・地域の子どもたち交流枠", audience: "親子・地域住民", angle: "放課後の駄菓子選びと温かい交流" },
          { slot_no: 4, tag: "生産者ストーリー・週末来店案内枠", audience: "週末来訪者", angle: "生産者のこだわりと週末の楽しみ方" }
        ],
        evaluation_criteria: ["店舗固有キーワードを含むこと"],
        avoid_generic_patterns: ["一般的な野菜の豆知識だけ"]
      }
    })
  });
  assert.equal(strategy.monthly_slots.length, 4);
  assert.ok(strategy.must_reflect_keywords.includes("稲見商店の卵"));

  // 6. Phase 6: 品質検証・保護・ピンポイント再生成・プレビュー比較
  const legacyPlanDoc = {
    plans: [
      // #1: 承認済みだが戦略枠ズレ → 保護対象なので絶対に上書きされないこと！
      {
        plan_no: 1, month: 1, slot_in_month: 1,
        strategy_tag: "古い枠名",
        title: "野菜の豆知識まとめ",
        summary: "一般的な豆知識",
        story_40s: "0-10/10-20/20-30/30-40",
        images: ["a", "b", "c", "d"],
        required_materials: "4枚",
        narration: "台本",
        subtitles: "字幕",
        caption: "本文",
        hashtags: "#のんのん屋",
        review_status: "approved",
        edited_by_store: true
      },
      // #2: 未承認で戦略枠ズレ＋一般豆知識 → 再生成対象
      {
        plan_no: 2, month: 1, slot_in_month: 2,
        strategy_tag: "古い枠名",
        title: "卵の豆知識",
        summary: "一般的な卵の豆知識",
        story_40s: "0-10/10-20/20-30/30-40",
        images: ["a", "b", "c", "d"],
        required_materials: "4枚",
        narration: "台本",
        subtitles: "字幕",
        caption: "本文",
        hashtags: "#のんのん屋",
        review_status: "unreviewed",
        edited_by_store: false
      }
    ]
  };

  const previewResult = await runPreviewPlanQualityPipeline({
    apiKey: "test",
    strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    legacyPlanDoc,
    strategy,
    marketResearch: market2,
    competitorResearch: comp,
    snsAudit: audit,
    maxRegenCount: 4,
    callOpenAi: async () => ({
      parsed: {
        strategy_tag: "地元農家の米・稲見商店の卵枠",
        target_audience: "家族層",
        growth_strategy: {
          target_viewer: "那須塩原市島方周辺で週末の食卓食材を探す子育てファミリー層",
          target_interest: "地元食材・卵かけごはん・生産者の顔が見える安全な食卓",
          ai_algorithm_basis: "那須塩原×直売所×稲見商店の卵×地元農家の米の具体語一貫性で地域グルメ関心層へ推薦される",
          engagement_triggers: "冒頭2秒の卵を割る接写で視聴維持、次回の買い物メモとして保存、家族へシェアを促す",
          store_interest_reason: "スーパーでは揃わない地元農家の米と稲見商店の卵が同時に買える点",
          visit_conversion_mechanism: "大原間小学校・那須塩原警察署近くの島方534-3の目印と週末の朝来店を具体案内",
          post_verification_metrics: "公開いいね数・コメント数・他枠との反応差を検証（非公開インサイトは取得不可のため公開指標基準）"
        },
        title: "地元農家の米×稲見商店の卵で極上朝ごはん",
        purpose: "のんのん屋ならではの看板食材の来店動機を作る",
        summary: "のんのん屋で揃う地元農家の米と稲見商店の卵の美味しさを深掘り。",
        story_40s: "0-10秒:卵を割る瞬間 / 10-20秒:地元農家の米 / 20-30秒:稲見商店の卵の濃厚さ / 30-40秒:のんのん屋へ",
        images: ["画像1", "画像2", "画像3", "画像4"],
        required_materials: "米袋・卵パック・TKG・外観の縦型4枚",
        narration: "のんのん屋の地元農家の米と稲見商店の卵で最高の朝ごはんを楽しもう！",
        subtitles: "地元農家の米×稲見商店の卵",
        caption: "那須塩原市島方ののんのん屋で地元農家の米と稲見商店の卵をチェック！",
        hashtags: "#のんのん屋 #稲見商店の卵 #ご縁ガール"
      }
    })
  });

  // 承認済み #1 は再生成されず保護、未承認 #2 のみ再生成＆品質改善
  assert.deepEqual(previewResult.regenerated_plan_nos, [2]);
  assert.equal(previewResult.plans[0].title, "野菜の豆知識まとめ"); // 保護確認
  assert.equal(previewResult.plans[1].strategy_tag, "地元農家の米・稲見商店の卵枠");
  assert.ok(previewResult.plans[1].growth_strategy && previewResult.plans[1].growth_strategy.visit_conversion_mechanism.includes("島方534-3"));
  assert.equal(previewResult.comparison_with_legacy.before.growth_strategy_7_complete_count, 0);
  assert.equal(previewResult.comparison_with_legacy.after.growth_strategy_7_complete_count, 1);
  assert.ok(previewResult.plans[1].evidence && previewResult.plans[1].evidence.sources.length > 0);
  assert.equal(previewResult.comparison_with_legacy.slot_match_delta, 1);

  // 7. Phase 7 & 8: 投稿実績記録・公開同期・改善ループ
  const savedPost = await upsertPostMetric(strategyStore, {
    shopId: "C007",
    year: 2026,
    planNo: 2,
    postUrl: "https://www.instagram.com/reel/abc1/",
    postedAt: "2026-04-02",
    strategyTag: "地元農家の米・稲見商店の卵枠",
    metrics: { likes: 50, comments: 2 },
    sourceType: "public_fallback"
  });
  assert.equal(savedPost.record.metrics.saves, null);
  assert.ok(savedPost.record.data_availability.unavailable_private_metrics.includes("saves"));

  const synced = await syncPublicPostMetrics({
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    fetchIgPublic: async () => ({
      ok: true,
      posts: [{ id: "m1", permalink: "https://www.instagram.com/reel/abc1/", like_count: 72, comments_count: 5 }]
    })
  });
  assert.equal(synced.synced_count, 1);
  assert.equal(synced.doc.records[0].metrics.likes, 72);

  const opt = await runOptimizationLoop({
    apiKey: "test",
    store: strategyStore,
    shopId: "C007",
    year: 2026,
    profile: NONNON_PROFILE,
    strategy,
    postMetricsDoc: synced.doc,
    plans: previewResult.plans,
    callOpenAi: async () => ({
      parsed: {
        insights: {
          top_performing_patterns: ["稲見商店の卵×地元農家の米の組み合わせが高反応"],
          underperforming_patterns: [],
          summary: "具体商品名を出した動画の反応が高い。"
        },
        next_cycle_recommendations: {
          strategy_adjustments: ["卵・米・駄菓子の具体名露出を増やす"],
          next_plan_ideas: ["子どもたちが選ぶ人気駄菓子ストーリー"],
          slot_rebalance_notes: "第2・第3枠の比率を維持強化"
        }
      }
    })
  });
  assert.equal(opt.analyzed_post_count, 1);
  assert.ok(opt.missing_or_unavailable.some((m) => m.status === "fallback"));
  assert.ok(opt.next_cycle_recommendations.strategy_adjustments.length >= 1);

  console.log("PASS: sns_strategy_system_test.mjs (Phase 1-8 all 7 integration suites passed)");
}

runTests().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
