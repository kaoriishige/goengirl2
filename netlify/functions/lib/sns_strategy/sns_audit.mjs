import {
  callTrackedOpenAiJson,
  STRATEGY_MODEL_FAST,
  STRATEGY_MODEL_RESEARCH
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
 * Phase 4: 店舗SNSアカウント診断
 * - 登録済みSNS URLを再利用し、運営側で取得可能な公開データのみを分析
 * - 既存投稿が多数ある店舗は必ず既存投稿履歴を分析し、新規アカウント扱いしない
 * - 非公開インサイト（リーチ・保存数・インプレッション等）は取得不可として明記
 */
export async function runSnsAccountAudit({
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
  const snsUrls = [
    ...(Array.isArray(profile?.sns_urls) ? profile.sns_urls : []),
    profile?.sns_url || ""
  ].map((u) => String(u || "").trim()).filter(Boolean);
  const igHandle = extractInstagramHandle(
    profile?.instagram_collab_account ||
    snsUrls.find((u) => /instagram\.com/i.test(u)) ||
    ""
  );

  const igData = igHandle
    ? await fetchIgPublic(igHandle, { env, limit: 25 }).catch(() => null)
    : null;

  const missingItems = [
    {
      item: "Instagram非公開インサイト（リーチ・保存数・シェア数・インプレッション・視聴維持率）",
      status: "unavailable",
      reason: "店舗側OAuth接続を要求しない運用方針のため、非公開インサイトは取得不可（公開プロフィール・公開投稿履歴・いいね/コメント数で診断）"
    }
  ];

  if (!igHandle) {
    missingItems.push({
      item: "InstagramアカウントURL",
      status: "unavailable",
      reason: "店舗プロファイルにInstagram URLが未登録のため公開API取得不可（登録済みSNS/Web公開情報で代替）"
    });
  } else if (!igData?.ok) {
    missingItems.push({
      item: `Instagram公開API取得 (@${igHandle})`,
      status: "fallback",
      reason: igData?.reason || "公開APIから取得できなかったため公開Web検索で代替診断"
    });
  }

  // 既存投稿数に応じたアカウント成熟度判定（既存投稿がある店舗を新規扱いしない）
  const mediaCount = igData?.ok ? (igData.profile.media_count ?? igData.posts.length) : null;
  let accountMaturity = "unverified";
  if (typeof mediaCount === "number") {
    if (mediaCount >= 30) accountMaturity = "established";
    else if (mediaCount >= 10) accountMaturity = "growing";
    else accountMaturity = "new";
  }

  const igContextBlock = igData?.ok
    ? `【Instagram公開API実測データ (@${igData.profile.username})】
- アカウント名: ${igData.profile.name}
- プロフィール文: ${igData.profile.biography || "未設定"}
- 記載URL: ${igData.profile.website || "なし"}
- フォロワー数: ${igData.profile.followers_count ?? "未取得"} / 総投稿数: ${igData.profile.media_count ?? "未取得"}
- アカウント成熟度: ${accountMaturity}（既存投稿が多数あるため新規アカウントとして扱わず、既存運用履歴を前提に診断すること）
- 実測投稿頻度: ${igData.metrics_summary.posts_per_week != null ? `約${igData.metrics_summary.posts_per_week}本/週` : "算出不可"}
- 直近${igData.posts.length}投稿の平均いいね: ${igData.metrics_summary.avg_likes ?? "非公開/未取得"} / 平均コメント: ${igData.metrics_summary.avg_comments ?? "未取得"}
- 最新投稿キャプション一覧:
${igData.posts.slice(0, 20).map((p, i) => `  ${i + 1}. [${(p.timestamp || "").slice(0, 10)}] (${p.media_type} / いいね:${p.like_count ?? "-"} / コメ:${p.comments_count ?? "-"}) ${p.caption}`).join("\n")}`
    : `【Instagram公開API】取得不可（理由: ${igData?.reason || "未登録/未設定"}）。公開Web検索で「${storeName}」および登録SNS URL（${snsUrls.join(", ") || "なし"}）の公開情報を補完調査してください。`;

  const prompt = `あなたはSNSアカウント診断の専門家です。
以下の店舗の公開SNSデータをもとにアカウント診断を行い、純粋なJSONのみで出力してください。

【厳守ルール】
1. 既存投稿履歴がある店舗を「新規アカウント」として扱わないこと。必ず既存投稿の傾向・強み・偏りを具体的に評価すること。
2. 非公開インサイト（リーチ・保存数・視聴完了率など）を取得できたように絶対に書かないこと。公開データから言える事実と分析のみ記載すること。
3. 確認できなかった項目は「未確認」と明記すること。

【対象店舗】
- 店舗名: ${storeName}
- 所在地: ${profile?.address || "未入力"}
- 特徴: ${(profile?.features || "").slice(0, 400)}
- 主力商品: ${(profile?.main_products || "").slice(0, 400)}
- 登録SNS URL: ${snsUrls.join(" , ") || "未登録"}

${igContextBlock}

【出力JSONスキーマ】
{
  "account_direction": "現在のアカウントの方向性・世界観の評価（150文字以内）",
  "theme_consistency": {
    "score_label": "高 / 中 / 低 / 未確認",
    "analysis": "投稿テーマの一貫性の分析（150文字以内）"
  },
  "posting_frequency_analysis": "投稿頻度の実態と評価（120文字以内）",
  "unique_charm_transmission": {
    "is_transmitted": "十分伝わっている / 一部のみ / 不足 / 未確認",
    "analysis": "店舗独自の魅力がSNS上で伝わっているかの分析（180文字以内）"
  },
  "content_bias": ["現在の投稿内容の偏り・不足している切り口（最大5件）"],
  "public_engagement_trends": "公開反応（いいね・コメント等）から見られる傾向（取得不可時はその旨明記・150文字以内）",
  "improvement_points": ["優先的に改善すべき点（最大5件）"],
  "growth_themes": ["今後伸ばすべきテーマ（最大6件）"],
  "sources": [
    { "url": "https://...", "title": "参照元", "confidence": "high" }
  ]
}`;

  const { parsed, citations } = await callOpenAi({
    apiKey,
    model: igData?.ok ? STRATEGY_MODEL_RESEARCH : STRATEGY_MODEL_FAST,
    prompt,
    searchPrompt: `「${storeName}」（所在地:${profile?.address || ""} / SNS:${snsUrls.join(", ") || "なし"} / Instagram:${igHandle ? `@${igHandle}` : "なし"}）のInstagramや公開SNSの発信内容・投稿数・投稿テーマ・地域の紹介記事をWeb検索し、確認できた事実と出典URLを箇条書きで簡潔にまとめてください。`,
    stage: "sns_audit",
    shopId,
    shopName: storeName,
    year,
    useWebSearch: !igData?.ok, // 公開API取得済みなら不要なWeb検索を省きコスト削減
    maxToolCalls: 2,
    reasoningEffort: "none",
    maxOutputTokens: 1800,
    timeoutMs: 25000,
    usageStoreOverride
  });

  const combinedSources = normalizeSources(
    [
      ...(igData?.ok ? [{ url: igData.url, title: `Instagram @${igData.profile.username}`, method: "instagram_business_discovery", confidence: "high", fetched_at: igData.fetched_at }] : []),
      ...(Array.isArray(parsed?.sources) ? parsed.sources : []),
      ...citations
    ],
    igData?.ok ? "instagram_business_discovery" : "openai_web_search",
    executedAt
  );

  const payload = {
    schema_version: 1,
    executed_at: executedAt,
    retrieval_method: igData?.ok ? "instagram_business_discovery" : "openai_web_search_fallback",
    confidence: igData?.ok ? "high" : (combinedSources.length > 0 ? "medium" : "low"),
    account_maturity: accountMaturity,
    public_profile_snapshot: igData?.ok ? {
      ...igData.profile,
      ...igData.metrics_summary
    } : null,
    analyzed_posts_sample: igData?.ok ? igData.posts.slice(0, 12) : [],
    diagnosis: {
      account_direction: String(parsed?.account_direction || "").trim().slice(0, 300),
      theme_consistency: {
        score_label: String(parsed?.theme_consistency?.score_label || "未確認").trim(),
        analysis: String(parsed?.theme_consistency?.analysis || "").trim().slice(0, 300)
      },
      posting_frequency_analysis: String(parsed?.posting_frequency_analysis || "").trim().slice(0, 260),
      unique_charm_transmission: {
        is_transmitted: String(parsed?.unique_charm_transmission?.is_transmitted || "未確認").trim(),
        analysis: String(parsed?.unique_charm_transmission?.analysis || "").trim().slice(0, 320)
      },
      content_bias: Array.isArray(parsed?.content_bias) ? parsed.content_bias.slice(0, 6) : [],
      public_engagement_trends: String(parsed?.public_engagement_trends || "").trim().slice(0, 300),
      improvement_points: Array.isArray(parsed?.improvement_points) ? parsed.improvement_points.slice(0, 6) : [],
      growth_themes: Array.isArray(parsed?.growth_themes) ? parsed.growth_themes.slice(0, 8) : []
    },
    sources: combinedSources,
    missing_or_unavailable: normalizeMissingItems(missingItems)
  };

  if (store) {
    return saveVersionedArtifact(store, "sns_audit", shopId, payload, {
      diffKeys: ["account_maturity", "diagnosis"]
    });
  }
  return payload;
}
