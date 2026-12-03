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
 * Phase 2: 市場・地域需要調査
 * - 公開Web検索をもとに地域の検索需要・顧客関心・季節需要・地域イベント・商品トレンド・来店ニーズを調査
 * - 「確認できた調査事実（verified_facts）」と「AIの分析・仮説（ai_hypotheses）」を厳密に分離
 * - 出典URL・取得日時・取得方法・確度を保存
 */
export async function runMarketResearch({
  apiKey,
  store,
  shopId,
  year,
  profile,
  callOpenAi = callTrackedOpenAiJson,
  usageStoreOverride = null
}) {
  const executedAt = new Date().toISOString();
  const storeName = String(profile?.store_name || "").trim();
  const industry = profile?.plan_industry === "その他" && profile?.plan_industry_other
    ? `その他（${profile.plan_industry_other}）`
    : (profile?.plan_industry || "その他");
  const address = String(profile?.address || "").trim();
  const features = String(profile?.features || "").trim().slice(0, 600);
  const products = String(profile?.main_products || "").trim().slice(0, 600);

  const prompt = `あなたは地域マーケティング専門のリサーチャーです。
以下の店舗について、Web検索（公開情報）のみを用いて「市場・地域需要調査」を実施し、純粋なJSONのみで出力してください。

【厳守ルール】
1. AIの想像だけで市場需要や検索ボリューム数値を断定しないこと。
2. 公開Web検索で確認できた「調査事実（verified_facts）」と、それを踏まえた「AIの分析・仮説（ai_hypotheses）」を明確に分離すること。
3. 検索ボリューム実数値（Google広告API等の非公開数値）は取得不可として missing_or_unavailable に明記すること。
4. 確認できた情報には必ず出典URLと確度（high / medium / low）を記載すること。

【対象店舗情報】
- 店舗名: ${storeName}
- 業種: ${industry}
- 所在地: ${address || "未入力"}
- 特徴: ${features || "未入力"}
- 取扱商品・サービス: ${products || "未入力"}

【出力JSONスキーマ】
{
  "region_summary": "対象商圏・エリアの特徴要約（事実ベース・150文字以内）",
  "verified_facts": {
    "regional_search_demand": [
      { "keyword_or_topic": "地域×業種/商品で実際に検索・話題になっているテーマ", "evidence_summary": "確認できた公開情報の要約", "source_url": "https://...", "confidence": "high" }
    ],
    "seasonal_demand": [
      { "season_or_months": "例: 4〜5月（春・GW）", "demand_topic": "季節の需要・旬", "source_url": "https://...", "confidence": "medium" }
    ],
    "regional_events_and_topics": [
      { "event_name": "地域イベント・観光話題", "timing": "開催時期", "relevance": "店舗への来客接点", "source_url": "https://...", "confidence": "medium" }
    ],
    "product_service_trends": [
      { "trend": "商品・サービスの公開トレンド", "evidence_summary": "根拠要約", "source_url": "https://...", "confidence": "medium" }
    ]
  },
  "ai_hypotheses": {
    "customer_interest_themes": ["公開事実から推測される顧客関心テーマ（最大6件）"],
    "visit_motivation_needs": ["来店・購入につながる顧客ニーズ仮説（最大6件）"],
    "opportunity_notes": "市場機会の総合所見（仮説であることを前提に180文字以内）"
  },
  "sources": [
    { "url": "https://...", "title": "出典ページ名", "confidence": "high" }
  ],
  "missing_or_unavailable": [
    { "item": "月間検索ボリューム実数値", "status": "unavailable", "reason": "Google検索広告API等の有料・非公開データのため公開Web調査では取得不可（公開トレンド・記事傾向で代替）" }
  ]
}`;

  const { parsed, citations } = await callOpenAi({
    apiKey,
    model: STRATEGY_MODEL_FAST,
    prompt,
    searchPrompt: `「${storeName}」（${address} / ${industry} / 主力:${products}）の商圏である地域の検索需要・季節需要・地域イベント・商品トレンドについてWeb検索し、確認できた公開事実と出典URLを箇条書きで簡潔にまとめてください。`,
    stage: "market_research",
    shopId,
    shopName: storeName,
    year,
    useWebSearch: true,
    maxToolCalls: 2,
    reasoningEffort: "none",
    maxOutputTokens: 1600,
    timeoutMs: 25000,
    usageStoreOverride
  });

  const combinedSources = normalizeSources(
    [...(Array.isArray(parsed?.sources) ? parsed.sources : []), ...citations],
    "openai_web_search",
    executedAt
  );

  const missingItems = normalizeMissingItems([
    {
      item: "月間検索ボリューム実数値（キーワードプランナー等）",
      status: "unavailable",
      reason: "非公開・有料広告API指標のため公開Web検索の需要傾向・地域記事で代替調査"
    },
    ...(Array.isArray(parsed?.missing_or_unavailable) ? parsed.missing_or_unavailable : [])
  ]);

  const payload = {
    schema_version: 1,
    executed_at: executedAt,
    retrieval_method: "openai_web_search",
    confidence: combinedSources.length >= 2 ? "high" : (combinedSources.length === 1 ? "medium" : "low"),
    input_snapshot: {
      store_name: storeName,
      industry,
      address
    },
    region_summary: String(parsed?.region_summary || "").trim().slice(0, 400),
    verified_facts: {
      regional_search_demand: Array.isArray(parsed?.verified_facts?.regional_search_demand)
        ? parsed.verified_facts.regional_search_demand.slice(0, 10)
        : [],
      seasonal_demand: Array.isArray(parsed?.verified_facts?.seasonal_demand)
        ? parsed.verified_facts.seasonal_demand.slice(0, 10)
        : [],
      regional_events_and_topics: Array.isArray(parsed?.verified_facts?.regional_events_and_topics)
        ? parsed.verified_facts.regional_events_and_topics.slice(0, 10)
        : [],
      product_service_trends: Array.isArray(parsed?.verified_facts?.product_service_trends)
        ? parsed.verified_facts.product_service_trends.slice(0, 10)
        : []
    },
    ai_hypotheses: {
      basis: "ai_analysis_from_verified_facts",
      customer_interest_themes: Array.isArray(parsed?.ai_hypotheses?.customer_interest_themes)
        ? parsed.ai_hypotheses.customer_interest_themes.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 8)
        : [],
      visit_motivation_needs: Array.isArray(parsed?.ai_hypotheses?.visit_motivation_needs)
        ? parsed.ai_hypotheses.visit_motivation_needs.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 8)
        : [],
      opportunity_notes: String(parsed?.ai_hypotheses?.opportunity_notes || "").trim().slice(0, 400)
    },
    sources: combinedSources,
    missing_or_unavailable: missingItems
  };

  if (store) {
    return saveVersionedArtifact(store, "market", shopId, payload, {
      diffKeys: ["region_summary", "verified_facts", "ai_hypotheses"]
    });
  }
  return payload;
}
