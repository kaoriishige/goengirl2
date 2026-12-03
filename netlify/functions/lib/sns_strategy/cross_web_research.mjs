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
 * 1. 調査対象となる14種類の公開媒体カテゴリ
 */
export const TARGET_MEDIA_SOURCES = [
  { id: "official_site", label: "公式ホームページ" },
  { id: "google_maps", label: "Googleマップ・Googleビジネスプロフィール" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "x", label: "X" },
  { id: "youtube", label: "YouTube" },
  { id: "local_portal", label: "地域情報サイト" },
  { id: "local_news", label: "地域新聞・ニュースメディア" },
  { id: "municipality_tourism", label: "自治体・観光協会のWebサイト" },
  { id: "producers_suppliers", label: "生産者・取引先のWebサイト" },
  { id: "ecommerce_catalog", label: "商品紹介・通販サイト" },
  { id: "review_sites", label: "口コミ・レビューサイト" },
  { id: "events_community", label: "イベント・地域活動の紹介ページ" },
  { id: "other_related", label: "その他関連情報" }
];

/**
 * 3. 情報の5分類（A〜E）
 * E（AIによる仮説・推測）は絶対に確認済み事実として扱わない
 */
export const SOURCE_CATEGORIES = {
  A: { code: "A", label: "店舗自身が発信した情報", default_fact_type: "fact" },
  B: { code: "B", label: "公的機関・自治体等の情報", default_fact_type: "fact" },
  C: { code: "C", label: "第三者メディアによる紹介", default_fact_type: "fact" },
  D: { code: "D", label: "利用者の口コミ・投稿", default_fact_type: "review" },
  E: { code: "E", label: "AIによる仮説・推測", default_fact_type: "hypothesis" }
};

/**
 * 業種別の自動最適化検索キーワード（全7業種対応）
 */
export const INDUSTRY_SEARCH_KEYWORDS = {
  飲食店: ["メニュー", "人気メニュー", "ランチ", "食べログ", "テイクアウト", "こだわり食材", "予約"],
  小売店: ["取扱商品", "人気商品", "限定品", "ギフト", "通販", "口コミ", "品揃え"],
  宿泊施設: ["客室", "朝食", "じゃらん", "楽天トラベル", "アクセス", "周辺観光", "口コミ"],
  観光施設: ["見どころ", "体験", "子連れ", "季節イベント", "営業時間", "アクセス", "口コミ"],
  農産物直売所: ["地元野菜", "地元農家", "米", "卵", "果物", "駄菓子", "入荷", "生産者", "地域イベント"],
  神社仏閣: ["御朱印", "ご利益", "祭事", "年間行事", "歴史", "境内", "季節の見どころ"],
  その他: ["サービス内容", "料金", "特徴", "評判", "地域活動", "イベント", "利用方法"]
};

/**
 * 業種別入力欄スキーマ定義（全7業種対応）
 */
export const INDUSTRY_FIELD_SPECS = {
  飲食店: [
    { key: "signature_menu", label: "看板メニュー・名物料理" },
    { key: "ingredient_commitments", label: "食材・仕入れ・生産者のこだわり" },
    { key: "seat_and_atmosphere", label: "店内雰囲気・利用シーン" },
    { key: "takeout_or_reservation", label: "テイクアウト・予約・営業時間情報" }
  ],
  小売店: [
    { key: "product_lineup", label: "主な取扱商品・人気商品" },
    { key: "selection_strength", label: "品揃えの独自性・こだわり" },
    { key: "gift_or_limited_items", label: "季節限定品・ギフト・コラボ品" },
    { key: "online_store_info", label: "通販・取り寄せ・購入方法" }
  ],
  宿泊施設: [
    { key: "room_and_facility", label: "客室・館内設備の特徴" },
    { key: "meal_and_breakfast", label: "食事・朝食・地元食材" },
    { key: "access_and_parking", label: "アクセス・最寄り駅・駐車場" },
    { key: "nearby_sightseeing", label: "周辺観光・地域連携スポット" }
  ],
  観光施設: [
    { key: "highlights_and_experiences", label: "主な見どころ・体験メニュー" },
    { key: "family_or_group_appeal", label: "ファミリー・カップル向け魅力" },
    { key: "seasonal_attractions", label: "季節ごとのイベント・見どころ" },
    { key: "hours_and_admission", label: "営業時間・アクセス・利用案内" }
  ],
  農産物直売所: [
    { key: "local_produce_and_crops", label: "地元産野菜・旬の果物・農産物" },
    { key: "partner_farmers_and_suppliers", label: "地元農家・生産者・取引先（米・卵等）" },
    { key: "specialty_and_snacks", label: "加工品・惣菜・駄菓子等の名物商品" },
    { key: "community_connection", label: "地域住民・子どもたちとの交流・立地特徴" }
  ],
  神社仏閣: [
    { key: "deity_and_blessings", label: "御祭神・ご利益・由緒" },
    { key: "goshuin_and_amulets", label: "御朱印・お守り・授与品" },
    { key: "annual_festivals", label: "年間祭事・季節の行事" },
    { key: "history_and_grounds", label: "境内の見どころ・歴史・アクセス" }
  ],
  その他: [
    { key: "core_services", label: "主なサービス・取扱内容" },
    { key: "differentiation_points", label: "他店との違い・強み" },
    { key: "pricing_and_usage", label: "料金目安・利用の流れ" },
    { key: "local_activities", label: "地域活動・イベント・取引先連携" }
  ]
};

export function extractRegionName(address = "") {
  const s = String(address || "").trim();
  if (!s) return "";
  const m = s.match(/([^\s都道府県]+?[都道府県])?([^\s市区町村]+?[市区町村])/);
  if (m) return `${m[1] || ""}${m[2] || ""}`.trim();
  return s.slice(0, 14);
}

/**
 * 2. 店舗名・所在地・業種に応じた組み合わせ検索クエリを自動生成
 */
export function buildCrossSearchQueries(profile = {}) {
  const storeName = String(profile?.store_name || "").trim();
  const industry = INDUSTRY_SEARCH_KEYWORDS[profile?.plan_industry] ? profile.plan_industry : "その他";
  const industryLabel = industry === "その他" && profile?.plan_industry_other
    ? String(profile.plan_industry_other).trim()
    : industry;
  const region = extractRegionName(profile?.address || "");
  const industryKws = INDUSTRY_SEARCH_KEYWORDS[industry] || INDUSTRY_SEARCH_KEYWORDS["その他"];

  const queries = [];
  if (storeName) {
    queries.push(`${storeName} 商品`);
    queries.push(`${storeName} 人気商品`);
    queries.push(`${storeName} 特徴`);
    queries.push(`${storeName} 口コミ`);
    if (region) queries.push(`${storeName} ${region}`);
    queries.push(`${storeName} イベント`);
    queries.push(`${storeName} ニュース`);
    queries.push(`${storeName} 生産者 OR 取引先`);
    queries.push(`${storeName} 季節 OR 旬`);
    for (const kw of industryKws.slice(0, 3)) {
      queries.push(`${storeName} ${kw}`);
    }
  }
  if (industryLabel && region) {
    queries.push(`${industryLabel} ${region} ${industryKws.slice(0, 2).join(" ")}`);
  }

  return {
    industry,
    industry_label: industryLabel,
    region,
    queries: [...new Set(queries.map((q) => q.trim()).filter(Boolean))]
  };
}

function toBigrams(text) {
  const norm = String(text || "")
    .replace(/[\s　・、。！？!?,.\-「」『』（）()【】]/g, "")
    .toLowerCase();
  const set = new Set();
  for (let i = 0; i < norm.length - 1; i++) set.add(norm.slice(i, i + 2));
  return set;
}

function bigramSimilarity(a, b) {
  const sa = toBigrams(a);
  const sb = toBigrams(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

/**
 * 同一情報の転載を検出し、独立した複数の証拠として重複カウントしないよう統合する
 */
export function deduplicateSyndicatedFindings(rawFindings = [], fetchedAt = null) {
  const ts = fetchedAt || new Date().toISOString();
  const unique = [];

  for (const raw of (Array.isArray(rawFindings) ? rawFindings : [])) {
    if (!raw || typeof raw !== "object") continue;
    const content = String(raw.content || "").trim().slice(0, 400);
    if (!content) continue;

    const catRaw = String(raw.source_category || "E").trim().toUpperCase();
    const sourceCategory = SOURCE_CATEGORIES[catRaw] ? catRaw : "E";
    const defaultFactType = SOURCE_CATEGORIES[sourceCategory].default_fact_type;
    // E分類は強制的に hypothesis とし、確認済み事実として絶対に扱わない
    const factType = sourceCategory === "E"
      ? "hypothesis"
      : (["fact", "review", "hypothesis"].includes(raw.fact_type) ? raw.fact_type : defaultFactType);

    const normalized = {
      content,
      source_name: String(raw.source_name || (sourceCategory === "E" ? "AI分析" : "公開Web情報")).trim().slice(0, 120),
      source_url: /^https?:\/\//i.test(String(raw.source_url || "").trim()) ? String(raw.source_url).trim().slice(0, 500) : "",
      source_category: sourceCategory,
      source_type: String(raw.source_type || SOURCE_CATEGORIES[sourceCategory].label).trim().slice(0, 80),
      fetched_at: String(raw.fetched_at || ts),
      confidence: sourceCategory === "E"
        ? "low"
        : (["high", "medium", "low"].includes(raw.confidence) ? raw.confidence : "medium"),
      fact_type: factType,
      independent_evidence: true,
      syndicated_sources: []
    };

    // 同一情報の転載判定（内容が高度に類似している場合は独立証拠を増やさず転載元へ束ねる）
    const existing = unique.find((u) =>
      u.fact_type === normalized.fact_type &&
      (u.content === normalized.content || bigramSimilarity(u.content, normalized.content) >= 0.68)
    );

    if (existing) {
      // 同一URLでない転載元のみ記録（証拠件数は増やさない）
      if (normalized.source_url && normalized.source_url !== existing.source_url) {
        if (!existing.syndicated_sources.some((s) => s.source_url === normalized.source_url)) {
          existing.syndicated_sources.push({
            source_name: normalized.source_name,
            source_url: normalized.source_url,
            source_category: normalized.source_category
          });
        }
      }
      // より一次情報に近い分類（A > B > C > D）があれば代表元を昇格
      const rank = { A: 1, B: 2, C: 3, D: 4, E: 5 };
      if (rank[normalized.source_category] < rank[existing.source_category]) {
        existing.source_category = normalized.source_category;
        existing.source_name = normalized.source_name;
        existing.source_url = normalized.source_url || existing.source_url;
        existing.source_type = normalized.source_type;
      }
    } else {
      unique.push(normalized);
    }
  }

  return unique;
}

/**
 * 4. 業種別入力欄への自動反映マッピング（A〜Dの事実・口コミのみ使用、Eの仮説は自動反映しない）
 */
export function mapResearchToIndustryFields(industry, parsedAutofill = {}, findings = []) {
  const safeIndustry = INDUSTRY_FIELD_SPECS[industry] ? industry : "その他";
  const specs = INDUSTRY_FIELD_SPECS[safeIndustry];
  const rawSpecific = (parsedAutofill && typeof parsedAutofill.industry_specific_fields === "object")
    ? parsedAutofill.industry_specific_fields
    : {};

  const industrySpecific = {};
  for (const sp of specs) {
    industrySpecific[sp.key] = {
      label: sp.label,
      value: String(rawSpecific[sp.key] || "").trim().slice(0, 400)
    };
  }

  const confirmedFactsCount = findings.filter((f) => ["A", "B", "C"].includes(f.source_category) && f.fact_type === "fact").length;

  return {
    industry: safeIndustry,
    confirmed_facts_used: confirmedFactsCount,
    hypotheses_excluded_from_autofill: true,
    common_fields: {
      official_url: /^https?:\/\//i.test(String(parsedAutofill?.official_url || "").trim()) ? String(parsedAutofill.official_url).trim() : "",
      google_maps_url: /^https?:\/\//i.test(String(parsedAutofill?.google_maps_url || "").trim()) ? String(parsedAutofill.google_maps_url).trim() : "",
      sns_url: /^https?:\/\//i.test(String(parsedAutofill?.sns_url || "").trim()) ? String(parsedAutofill.sns_url).trim() : "",
      address: String(parsedAutofill?.address || "").trim().slice(0, 200),
      features: String(parsedAutofill?.features || "").trim().slice(0, 800),
      main_products: String(parsedAutofill?.main_products || "").trim().slice(0, 800),
      price_range: String(parsedAutofill?.price_range || "").trim().slice(0, 300),
      target_customers: String(parsedAutofill?.target_customers || "").trim().slice(0, 400),
      seasonal_events: String(parsedAutofill?.seasonal_events || "").trim().slice(0, 600),
      visit_value_summary: String(parsedAutofill?.visit_value_summary || "").trim().slice(0, 400)
    },
    industry_specific_fields: industrySpecific
  };
}

/**
 * 公開URLの直接HTMLテキスト抽出（利用規約・タイムアウト・アクセス制限遵守）
 */
async function safeFetchPublicUrlText(rawUrl, fetchImpl = fetch) {
  const url = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, url, status: 0, reason: "URL未指定" };
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": "GoenGirlPublicResearchBot/1.0 (+https://goengirl.com)" },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) {
      return { ok: false, url, status: res.status, reason: `HTTP ${res.status} のため取得不可` };
    }
    const html = await res.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 2400);
    return { ok: Boolean(text), url, status: res.status, text };
  } catch (err) {
    return { ok: false, url, status: 0, reason: String(err?.message || "アクセス制限またはタイムアウト") };
  }
}

/**
 * 全通常店舗共通：横断的Webリサーチ実行エンジン
 * - 公式HP/Googleマップに情報がなくても調査を終了せず、14媒体を横断検索
 * - 取得できない媒体・情報は取得不可として明記し、調査した媒体と検索語も必ず記録
 */
export async function runCrossWebResearch({
  apiKey,
  store = null,
  shopId,
  year = new Date().getFullYear(),
  profile = {},
  env = process.env,
  callOpenAi = callTrackedOpenAiJson,
  fetchIgPublic = fetchPublicInstagramProfile,
  fetchImpl = fetch,
  usageStoreOverride = null
}) {
  const executedAt = new Date().toISOString();
  const storeName = String(profile?.store_name || "").trim();
  const queryPlan = buildCrossSearchQueries(profile);
  const specs = INDUSTRY_FIELD_SPECS[queryPlan.industry] || INDUSTRY_FIELD_SPECS["その他"];

  const snsUrls = [
    ...(Array.isArray(profile?.sns_urls) ? profile.sns_urls : []),
    profile?.sns_url || ""
  ].map((u) => String(u || "").trim()).filter(Boolean);
  const igHandle = extractInstagramHandle(
    profile?.instagram_collab_account ||
    snsUrls.find((u) => /instagram\.com/i.test(u)) ||
    ""
  );

  // Step 1: 登録済みURLの公開取得＋Instagram公開APIを並列試行（失敗しても絶対に中断しない）
  const [officialFetch, mapsFetch, igPublic] = await Promise.all([
    profile?.official_url ? safeFetchPublicUrlText(profile.official_url, fetchImpl) : Promise.resolve({ ok: false, reason: "公式HP未登録" }),
    profile?.google_maps_url ? safeFetchPublicUrlText(profile.google_maps_url, fetchImpl) : Promise.resolve({ ok: false, reason: "GoogleマップURL未登録" }),
    igHandle ? fetchIgPublic(igHandle, { env, limit: 15 }).catch(() => null) : Promise.resolve(null)
  ]);

  const missingItems = [];
  if (!officialFetch.ok) {
    missingItems.push({ item: "公式ホームページ直接取得", status: "unavailable", reason: officialFetch.reason || "未登録またはアクセス不可" });
  }
  if (!mapsFetch.ok) {
    missingItems.push({ item: "Googleマップ直接取得", status: "unavailable", reason: mapsFetch.reason || "未登録またはログイン/JS制限" });
  }
  if (!igHandle) {
    missingItems.push({ item: "Instagram公式API直接取得", status: "unavailable", reason: "Instagram URL未登録（公開Web検索で横断補完）" });
  } else if (!igPublic?.ok) {
    missingItems.push({ item: `Instagram公式API直接取得 (@${igHandle})`, status: "fallback", reason: igPublic?.reason || "公開API未設定または取得不可（公開Web検索で横断補完）" });
  }

  const directContextLines = [];
  if (officialFetch.ok && officialFetch.text) {
    directContextLines.push(`【公式HP直接取得 (${officialFetch.url})】\n${officialFetch.text.slice(0, 1500)}`);
  }
  if (igPublic?.ok) {
    directContextLines.push(
      `【Instagram公開API (@${igPublic.profile.username})】\nプロフィール: ${igPublic.profile.biography}\n投稿数: ${igPublic.profile.media_count ?? "-"} / フォロワー: ${igPublic.profile.followers_count ?? "-"}\n最新投稿抜粋:\n${(igPublic.posts || []).slice(0, 8).map((p) => `- [${(p.timestamp || "").slice(0, 10)}] ${p.caption.slice(0, 140)}`).join("\n")}`
    );
  }

  const specificFieldGuide = specs.map((s) => `"${s.key}": "${s.label}（確認できた事実のみ・未確認は空文字）"`).join(",\n      ");

  const searchPrompt = `店舗「${storeName}」（所在地:${profile?.address || "不明"} / 業種:${queryPlan.industry_label}）について、公式HPやGoogleマップに限らず以下の全媒体を横断検索し、確認できた事実・口コミ・出典URLを簡潔にまとめてください。
対象媒体: 公式HP / Googleマップ / Instagram / Facebook / X / YouTube / 地域情報サイト / 地域新聞・ニュース / 自治体・観光協会 / 生産者・取引先サイト / 商品紹介・通販 / 口コミサイト / イベント・地域活動ページ。
検索クエリ例: ${queryPlan.queries.slice(0, 8).join(" / ")}`;

  const prompt = `あなたは店舗情報の横断リサーチ専門アナリストです。
以下の店舗について、公式HP・Googleマップだけでなく、SNS（Instagram/Facebook/X/YouTube）・地域情報サイト・地域ニュース・自治体/観光協会・生産者/取引先・通販・口コミ・イベントページまで横断調査した結果を、純粋なJSONのみで構造化してください。

【絶対厳守ルール】
1. 取得した全情報を必ず A〜E の5分類へ厳密に分類すること：
   - "A": 店舗自身が発信した情報（公式HP、公式SNS等）→ fact_type: "fact"
   - "B": 公的機関・自治体・観光協会等の情報 → fact_type: "fact"
   - "C": 第三者メディア（地域情報サイト、新聞、ニュース、生産者・取引先紹介等） → fact_type: "fact"
   - "D": 利用者の口コミ・レビュー・投稿 → fact_type: "review"
   - "E": AIによる仮説・推測 → fact_type: "hypothesis"（※確認済み事実として絶対に扱わない）
2. 同一情報の転載を別々の独立した証拠として水増ししないこと。
3. 確認できなかった項目は創作せず空文字とし、取得不可だった媒体は missing_or_unavailable に明記すること。
4. autofill（業種別入力欄への自動反映）には A〜D の確認済み情報のみを使い、E（AI仮説）は絶対に入れないこと。

【対象店舗】
- 店舗名: ${storeName}
- 業種: ${queryPlan.industry_label}（大分類: ${queryPlan.industry}）
- 所在地: ${profile?.address || "未入力"}
- 既登録特徴: ${(profile?.features || "").slice(0, 400)}
- 既登録主力商品: ${(profile?.main_products || "").slice(0, 400)}
- 既登録URL: 公式HP=${profile?.official_url || "なし"} / Googleマップ=${profile?.google_maps_url || "なし"} / SNS=${snsUrls.join(", ") || "なし"}

${directContextLines.join("\n\n")}

【出力JSONスキーマ】
{
  "findings": [
    {
      "content": "確認できた具体的な情報内容（またはEの場合は仮説内容）",
      "source_name": "情報源の名称（例: 号外NET 那須塩原 / 那須塩原市公式 / 店舗Instagram 等）",
      "source_url": "https://...（Eの場合は空文字）",
      "source_category": "A | B | C | D | E",
      "source_type": "公式HP / Instagram / 地域ニュース / 自治体 / 生産者サイト / 口コミサイト / AI仮説 等",
      "confidence": "high | medium | low",
      "fact_type": "fact | review | hypothesis"
    }
  ],
  "autofill": {
    "official_url": "",
    "google_maps_url": "",
    "sns_url": "",
    "address": "",
    "features": "確認できた事実のみに基づく店舗の特徴・強み（250文字以内）",
    "main_products": "確認できた主力商品・サービス・取引先名",
    "price_range": "",
    "target_customers": "確認できた想定顧客・来客層",
    "seasonal_events": "確認できた季節商品・地域イベント",
    "visit_value_summary": "お客様がわざわざ来店する価値の要約（事実ベース・180文字以内）",
    "industry_specific_fields": {
      ${specificFieldGuide}
    }
  },
  "missing_or_unavailable": [
    { "item": "取得できなかった媒体や項目名", "status": "unavailable", "reason": "理由（ログイン制限・検索ヒットなし等）" }
  ]
}`;

  const { parsed, citations } = await callOpenAi({
    apiKey,
    model: STRATEGY_MODEL_FAST,
    prompt,
    searchPrompt,
    stage: "cross_web_research",
    shopId,
    shopName: storeName,
    year,
    useWebSearch: true,
    maxToolCalls: 1,
    reasoningEffort: "none",
    maxOutputTokens: 2400,
    timeoutMs: 25000,
    usageStoreOverride
  });

  const findings = deduplicateSyndicatedFindings(parsed?.findings || [], executedAt);
  const byCategory = { A: [], B: [], C: [], D: [], E: [] };
  for (const f of findings) {
    byCategory[f.source_category].push(f);
  }

  const autofillMapped = mapResearchToIndustryFields(queryPlan.industry, parsed?.autofill || {}, findings);
  const combinedSources = normalizeSources(
    [
      ...findings.filter((f) => f.source_url).map((f) => ({
        url: f.source_url,
        title: f.source_name,
        confidence: f.confidence,
        method: f.source_category === "A" && igPublic?.ok && f.source_url.includes("instagram.com")
          ? "instagram_business_discovery"
          : "openai_web_search"
      })),
      ...citations
    ],
    "openai_web_search",
    executedAt
  );

  const payload = {
    schema_version: 1,
    executed_at: executedAt,
    shop_id: shopId,
    store_name: storeName,
    industry: queryPlan.industry,
    industry_label: queryPlan.industry_label,
    region: queryPlan.region,
    searched_media_targets: TARGET_MEDIA_SOURCES,
    executed_search_queries: queryPlan.queries,
    evidence_summary: {
      total_unique_findings: findings.length,
      independent_facts_count: byCategory.A.length + byCategory.B.length + byCategory.C.length,
      reviews_count: byCategory.D.length,
      hypotheses_count: byCategory.E.length,
      counts_by_category: {
        A_store_owned: byCategory.A.length,
        B_public_official: byCategory.B.length,
        C_third_party_media: byCategory.C.length,
        D_user_reviews: byCategory.D.length,
        E_ai_hypotheses: byCategory.E.length
      }
    },
    findings,
    classified_findings: byCategory,
    autofill: autofillMapped,
    sources: combinedSources,
    missing_or_unavailable: normalizeMissingItems([
      ...missingItems,
      ...(Array.isArray(parsed?.missing_or_unavailable) ? parsed.missing_or_unavailable : [])
    ])
  };

  if (store) {
    return saveVersionedArtifact(store, "cross_research", shopId, payload, {
      diffKeys: ["evidence_summary", "autofill"]
    });
  }
  return payload;
}
