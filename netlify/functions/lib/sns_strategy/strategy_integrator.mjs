import {
  callTrackedOpenAiJson,
  STRATEGY_MODEL_FAST
} from "./openai_client.mjs";
import {
  normalizeMissingItems,
  normalizeSources,
  saveVersionedArtifact
} from "./storage.mjs";

/**
 * Phase 5: 店舗別SNS戦略の統合
 * - 市場調査・競合調査・SNSアカウント診断・店舗プロファイル・（あれば）前回改善提案を統合
 * - 年間48本生成前に保存し、月4本の戦略枠（monthly_slots[0..3]）と評価基準を明確化
 */
export async function runStrategyIntegration({
  apiKey,
  store,
  shopId,
  year,
  profile,
  marketResearch = null,
  competitorResearch = null,
  snsAudit = null,
  previousOptimization = null,
  callOpenAi = callTrackedOpenAiJson,
  usageStoreOverride = null
}) {
  const executedAt = new Date().toISOString();
  const storeName = String(profile?.store_name || "").trim();
  const industry = profile?.plan_industry === "その他" && profile?.plan_industry_other
    ? `その他（${profile.plan_industry_other}）`
    : (profile?.plan_industry || "その他");

  const missingItems = [];
  if (!marketResearch) {
    missingItems.push({ item: "市場・地域需要調査", status: "unavailable", reason: "未実行のため店舗プロファイル中心で暫定設計" });
  }
  if (!competitorResearch) {
    missingItems.push({ item: "競合調査", status: "unavailable", reason: "未実行のため競合比較は暫定設計" });
  }
  if (!snsAudit) {
    missingItems.push({ item: "店舗SNSアカウント診断", status: "unavailable", reason: "未実行のため既存SNS履歴分析は未反映" });
  }

  const prompt = `あなたは「動画を48本考える作家」ではなく、**店舗ごとにSNS推薦を獲得し、来店客を増やすための戦略を考え続けるSNSグロース戦略AI**です。
以下の「店舗一次情報」「市場・地域需要調査」「競合調査」「店舗SNSアカウント診断」をすべて統合し、企画の面白さではなく **①SNS推薦獲得（アルゴリズムに分類・推薦される設計）** と **②来店獲得（店舗に興味を持ち実際の来店行動につながる設計）** の2つだけを目的とした「店舗別SNS戦略」を純粋なJSONのみで策定してください。

【絶対厳守ルール】
1. 店舗の固有の強み・具体的な商品・取引先・地域との関わりを必ず「来店する理由」の中心に据えること（全国どこでも通用する一般的な食材豆知識・一般論は厳禁）。
2. 月4本の企画枠（monthly_slots）は4枠それぞれ「狙う視聴者」「狙う興味・関心」「SNS推薦の根拠」「来店につなげる仕掛け」が明確に異なるように設計すること。
3. 既存投稿実績がある店舗は、SNS診断で見つかった強みを伸ばし、偏り・改善点を補う構成にすること。
4. 根拠のない事実を創作しないこと。

【店舗一次情報】
- 店舗名: ${storeName} / 業種: ${industry} / 所在地: ${profile?.address || "未入力"}
- 特徴: ${(profile?.features || "").slice(0, 700)}
- 主力商品・サービス: ${(profile?.main_products || "").slice(0, 700)}
- 想定顧客: ${(profile?.target_customers || "").slice(0, 300)}
- 季節・イベント: ${(profile?.seasonal_events || "").slice(0, 400)}

【市場・地域需要調査サマリー】
${marketResearch ? JSON.stringify({
  region_summary: marketResearch.region_summary,
  regional_search_demand: (marketResearch.verified_facts?.regional_search_demand || []).slice(0, 5),
  seasonal_demand: (marketResearch.verified_facts?.seasonal_demand || []).slice(0, 5),
  customer_interest_themes: marketResearch.ai_hypotheses?.customer_interest_themes || [],
  visit_motivation_needs: marketResearch.ai_hypotheses?.visit_motivation_needs || []
}).slice(0, 2200) : "未実施"}

【競合調査サマリー】
${competitorResearch ? JSON.stringify({
  competitors: (competitorResearch.competitors || []).slice(0, 4).map((c) => ({
    name: c.name,
    strengths: c.strengths,
    differentiation_gaps: c.differentiation_gaps
  })),
  differentiation_summary: competitorResearch.differentiation_summary
}).slice(0, 1800) : "未実施"}

【店舗SNSアカウント診断サマリー】
${snsAudit ? JSON.stringify({
  account_maturity: snsAudit.account_maturity,
  account_direction: snsAudit.diagnosis?.account_direction,
  content_bias: snsAudit.diagnosis?.content_bias,
  improvement_points: snsAudit.diagnosis?.improvement_points,
  growth_themes: snsAudit.diagnosis?.growth_themes
}).slice(0, 1600) : "未実施"}

${previousOptimization ? `【前回の投稿実績分析・次回改善提案】\n${JSON.stringify(previousOptimization.next_cycle_recommendations || {}).slice(0, 900)}` : ""}

【出力JSONスキーマ】
{
  "unique_strengths": ["店舗の独自の強み（具体的な商品名・人・場所を含め4〜6件）"],
  "must_reflect_keywords": ["年間48本全体で必ず織り込むべき店舗固有キーワード（6〜12語）"],
  "target_audiences": [
    { "segment": "狙う顧客層名", "needs": "ニーズ・悩み", "timing": "来店・購入タイミング" }
  ],
  "customer_interest_themes": ["顧客が強く興味を持つテーマ（5〜8件）"],
  "competitor_differentiation": "競合との明確な差別化ポイント（200文字以内）",
  "account_policy": "アカウント全体の発信方針・トーン＆マナー（200文字以内）",
  "content_pillars": [
    { "pillar_name": "投稿テーマ柱名", "ratio_pct": 25, "purpose": "狙い" }
  ],
  "monthly_slots": [
    { "slot_no": 1, "tag": "第1枠の戦略枠名", "audience": "狙う顧客層", "angle": "具体的な切り口・構成方針", "required_elements": ["必須要素"] },
    { "slot_no": 2, "tag": "第2枠の戦略枠名", "audience": "狙う顧客層", "angle": "具体的な切り口・構成方針", "required_elements": ["必須要素"] },
    { "slot_no": 3, "tag": "第3枠の戦略枠名", "audience": "狙う顧客層", "angle": "具体的な切り口・構成方針", "required_elements": ["必須要素"] },
    { "slot_no": 4, "tag": "第4枠の戦略枠名", "audience": "狙う顧客層", "angle": "具体的な切り口・構成方針", "required_elements": ["必須要素"] }
  ],
  "evaluation_criteria": ["各企画を採用・合格とする評価基準（4〜6件）"],
  "avoid_generic_patterns": ["この店舗で避けるべき一般的な豆知識・薄味企画パターン（3〜5件）"]
}`;

  const { parsed } = await callOpenAi({
    apiKey,
    model: STRATEGY_MODEL_FAST,
    prompt,
    stage: "strategy_integrate",
    shopId,
    shopName: storeName,
    year,
    useWebSearch: false,
    reasoningEffort: "none",
    maxOutputTokens: 2800,
    timeoutMs: 25000,
    usageStoreOverride
  });

  const rawSlots = Array.isArray(parsed?.monthly_slots) ? parsed.monthly_slots : [];
  const monthlySlots = [0, 1, 2, 3].map((i) => {
    const s = rawSlots[i] || {};
    return {
      slot_no: i + 1,
      tag: String(s.tag || `戦略枠#${i + 1}`).trim().slice(0, 80),
      audience: String(s.audience || "対象顧客層").trim().slice(0, 80),
      angle: String(s.angle || "店舗固有の魅力を深掘りする切り口").trim().slice(0, 220),
      required_elements: Array.isArray(s.required_elements) ? s.required_elements.slice(0, 5) : []
    };
  });

  const mergedSources = normalizeSources(
    [
      ...(marketResearch?.sources || []),
      ...(competitorResearch?.sources || []),
      ...(snsAudit?.sources || [])
    ],
    "integrated_research",
    executedAt
  );

  const payload = {
    schema_version: 1,
    executed_at: executedAt,
    retrieval_method: "strategy_synthesis_from_research",
    confidence: (marketResearch && competitorResearch && snsAudit) ? "high" : "medium",
    based_on: {
      market_executed_at: marketResearch?.executed_at || null,
      competitor_executed_at: competitorResearch?.executed_at || null,
      sns_audit_executed_at: snsAudit?.executed_at || null,
      optimization_executed_at: previousOptimization?.executed_at || null
    },
    unique_strengths: Array.isArray(parsed?.unique_strengths) ? parsed.unique_strengths.slice(0, 8) : [],
    must_reflect_keywords: Array.isArray(parsed?.must_reflect_keywords)
      ? parsed.must_reflect_keywords.map((k) => String(k || "").trim()).filter(Boolean).slice(0, 15)
      : [],
    target_audiences: Array.isArray(parsed?.target_audiences) ? parsed.target_audiences.slice(0, 6) : [],
    customer_interest_themes: Array.isArray(parsed?.customer_interest_themes) ? parsed.customer_interest_themes.slice(0, 8) : [],
    competitor_differentiation: String(parsed?.competitor_differentiation || "").trim().slice(0, 400),
    account_policy: String(parsed?.account_policy || "").trim().slice(0, 400),
    content_pillars: Array.isArray(parsed?.content_pillars) ? parsed.content_pillars.slice(0, 6) : [],
    monthly_slots: monthlySlots,
    evaluation_criteria: Array.isArray(parsed?.evaluation_criteria) ? parsed.evaluation_criteria.slice(0, 6) : [],
    avoid_generic_patterns: Array.isArray(parsed?.avoid_generic_patterns) ? parsed.avoid_generic_patterns.slice(0, 6) : [],
    sources: mergedSources,
    missing_or_unavailable: normalizeMissingItems(missingItems)
  };

  if (store) {
    return saveVersionedArtifact(store, "strategy", shopId, payload, {
      year,
      diffKeys: ["unique_strengths", "competitor_differentiation", "account_policy", "monthly_slots"]
    });
  }
  return payload;
}
