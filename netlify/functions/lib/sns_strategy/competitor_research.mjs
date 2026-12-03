import {
  callTrackedOpenAiJson,
  STRATEGY_MODEL_FAST
} from "./openai_client.mjs";
import {
  extractInstagramHandle,
  fetchPublicInstagramProfile
} from "./instagram_public.mjs";
import {
  normalizeMissingItems,
  normalizeSources,
  saveVersionedArtifact
} from "./storage.mjs";

/**
 * Phase 3: 競合調査
 * - 近隣および同業の競合店舗を公開Web検索で抽出
 * - 公式HP・公開SNSアカウント・投稿テーマ・投稿頻度・公開反応数・強み・差別化余地を整理
 * - 公開Instagramアカウントが判明した場合は business_discovery で公開反応数を実測補完
 */
export async function runCompetitorResearch({
  apiKey,
  store,
  shopId,
  year,
  profile,
  env = process.env,
  callOpenAi = callTrackedOpenAiJson,
  fetchIgPublic = fetchPublicInstagramProfile,
  usageStoreOverride = null
}) {
  const executedAt = new Date().toISOString();
  const storeName = String(profile?.store_name || "").trim();
  const industry = profile?.plan_industry === "その他" && profile?.plan_industry_other
    ? `その他（${profile.plan_industry_other}）`
    : (profile?.plan_industry || "その他");
  const address = String(profile?.address || "").trim();
  const features = String(profile?.features || "").trim().slice(0, 500);
  const products = String(profile?.main_products || "").trim().slice(0, 500);

  const prompt = `あなたは地域SNSマーケティングの競合リサーチャーです。
以下の対象店舗と同一商圏・同業種の「実在する近隣競合店舗（3〜5店舗）」を公開Web検索で調査し、純粋なJSONのみで出力してください。

【厳守ルール】
1. 架空の競合店舗や未確認のフォロワー数・反応数を絶対に創作しないこと。
2. 公開情報から確認できなかった項目（投稿頻度や反応数など）は null または "未確認" とし、missing_or_unavailable へ記録すること。
3. 各競合の公式HP・公開SNS URLなど確認できた出典URLを必ず記載すること。

【対象店舗】
- 店舗名: ${storeName}
- 業種: ${industry}
- 所在地: ${address || "未入力"}
- 特徴: ${features || "未入力"}
- 取扱商品: ${products || "未入力"}

【出力JSONスキーマ】
{
  "competitors": [
    {
      "name": "実在する競合店舗名",
      "area": "所在地・エリア",
      "official_url": "公式HP URL（未確認なら空文字）",
      "sns_url": "公開SNS URL（未確認なら空文字）",
      "posting_themes": ["公開情報から確認できた主な発信テーマ"],
      "posting_frequency_note": "確認できた投稿頻度（未確認なら「未確認」）",
      "public_engagement_note": "確認できた公開反応の傾向（未確認なら「未確認」）",
      "strengths": ["この競合の強み"],
      "differentiation_gaps": ["対象店舗が差別化できる余地"],
      "source_url": "https://...",
      "confidence": "medium"
    }
  ],
  "differentiation_summary": "競合群と比較した対象店舗の差別化余地の要約（200文字以内）",
  "reference_popular_content_patterns": ["同業・地域の公開人気コンテンツの傾向（最大5件）"],
  "sources": [
    { "url": "https://...", "title": "出典名", "confidence": "medium" }
  ],
  "missing_or_unavailable": [
    { "item": "競合アカウントの非公開インサイト（保存数・リーチ等）", "status": "unavailable", "reason": "他社アカウントの非公開インサイトはAPI・公開情報ともに取得不可" }
  ]
}`;

  const { parsed, citations } = await callOpenAi({
    apiKey,
    model: STRATEGY_MODEL_FAST,
    prompt,
    searchPrompt: `「${storeName}」（所在地:${address} / 業種:${industry} / 主力:${products}）と同じエリア・近隣にある実在の同業競合店舗（3〜5店舗）をWeb検索で調べ、各店舗名・エリア・公式HP URL・公開SNS URL・主な特徴と強みを箇条書きで簡潔にまとめてください。`,
    stage: "competitor_research",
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

  const rawCompetitors = Array.isArray(parsed?.competitors) ? parsed.competitors.slice(0, 6) : [];
  const missingItems = [
    {
      item: "競合アカウントの非公開インサイト（リーチ・保存数・再生維持率）",
      status: "unavailable",
      reason: "他社アカウントの非公開インサイトは取得不可（公開投稿のいいね・コメント数およびWeb公開情報で代替）"
    },
    ...(Array.isArray(parsed?.missing_or_unavailable) ? parsed.missing_or_unavailable : [])
  ];

  // 公開Instagramハンドルが確認できた競合は最大3社まで business_discovery で公開数値を実測補完
  const enrichedCompetitors = [];
  let igCheckedCount = 0;
  for (const comp of rawCompetitors) {
    const snsUrl = String(comp?.sns_url || "").trim();
    const igHandle = extractInstagramHandle(snsUrl);
    let igPublicData = null;
    if (igHandle && igCheckedCount < 3) {
      igCheckedCount += 1;
      const igRes = await fetchIgPublic(igHandle, { env, limit: 12 }).catch(() => null);
      if (igRes?.ok) {
        igPublicData = {
          verified_via: "instagram_business_discovery",
          followers_count: igRes.profile.followers_count,
          media_count: igRes.profile.media_count,
          posts_per_week: igRes.metrics_summary.posts_per_week,
          avg_likes: igRes.metrics_summary.avg_likes,
          avg_comments: igRes.metrics_summary.avg_comments,
          fetched_at: igRes.fetched_at
        };
      } else if (igRes?.reason) {
        missingItems.push({
          item: `競合「${comp?.name || igHandle}」のInstagram公開API数値`,
          status: "fallback",
          reason: igRes.reason
        });
      }
    }

    enrichedCompetitors.push({
      name: String(comp?.name || "").trim().slice(0, 120),
      area: String(comp?.area || "").trim().slice(0, 120),
      official_url: String(comp?.official_url || "").trim().slice(0, 400),
      sns_url: snsUrl.slice(0, 400),
      posting_themes: Array.isArray(comp?.posting_themes) ? comp.posting_themes.slice(0, 6) : [],
      posting_frequency_note: igPublicData?.posts_per_week != null
        ? `実測 約${igPublicData.posts_per_week}本/週（Instagram公開API）`
        : String(comp?.posting_frequency_note || "未確認").trim(),
      public_engagement_note: igPublicData?.avg_likes != null
        ? `実測 平均いいね ${igPublicData.avg_likes} / 平均コメント ${igPublicData.avg_comments ?? 0}（直近12投稿）`
        : String(comp?.public_engagement_note || "未確認").trim(),
      public_api_metrics: igPublicData,
      strengths: Array.isArray(comp?.strengths) ? comp.strengths.slice(0, 5) : [],
      differentiation_gaps: Array.isArray(comp?.differentiation_gaps) ? comp.differentiation_gaps.slice(0, 5) : [],
      source_url: String(comp?.source_url || "").trim().slice(0, 400),
      confidence: ["high", "medium", "low"].includes(comp?.confidence) ? comp.confidence : "medium"
    });
  }

  const combinedSources = normalizeSources(
    [
      ...(Array.isArray(parsed?.sources) ? parsed.sources : []),
      ...enrichedCompetitors.map((c) => ({ url: c.source_url || c.official_url || c.sns_url, title: c.name, confidence: c.confidence })),
      ...citations
    ],
    "openai_web_search",
    executedAt
  );

  const payload = {
    schema_version: 1,
    executed_at: executedAt,
    retrieval_method: igCheckedCount > 0 ? "openai_web_search+instagram_business_discovery" : "openai_web_search",
    confidence: combinedSources.length >= 2 ? "high" : (combinedSources.length === 1 ? "medium" : "low"),
    competitors: enrichedCompetitors,
    differentiation_summary: String(parsed?.differentiation_summary || "").trim().slice(0, 500),
    reference_popular_content_patterns: Array.isArray(parsed?.reference_popular_content_patterns)
      ? parsed.reference_popular_content_patterns.slice(0, 6)
      : [],
    sources: combinedSources,
    missing_or_unavailable: normalizeMissingItems(missingItems)
  };

  if (store) {
    return saveVersionedArtifact(store, "competitors", shopId, payload, {
      diffKeys: ["competitors", "differentiation_summary"]
    });
  }
  return payload;
}
