import {
  callTrackedOpenAiJson,
  STRATEGY_MODEL_SYNTHESIS
} from "./openai_client.mjs";
import {
  extractInstagramHandle,
  fetchPublicInstagramProfile
} from "./instagram_public.mjs";
import {
  buildArtifactKeys,
  normalizeMissingItems,
  sanitizeShopId,
  sanitizeYear,
  saveVersionedArtifact
} from "./storage.mjs";

function postsKey(shopId, year) {
  return `posts/${sanitizeShopId(shopId)}/${sanitizeYear(year)}/records.json`;
}

function toIntOrNull(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/**
 * Phase 7: 投稿実績の読み込み
 */
export async function loadPostMetrics(store, shopId, year) {
  const doc = await store.get(postsKey(shopId, year), { type: "json" }).catch(() => null);
  return doc && Array.isArray(doc.records)
    ? doc
    : {
        schema_version: 1,
        shop_id: sanitizeShopId(shopId),
        year: sanitizeYear(year),
        updated_at: null,
        records: []
      };
}

/**
 * Phase 7: 投稿実績の記録・更新（企画ID plan_no と投稿URLを紐付け）
 * - 非公開インサイト（リーチ・保存・シェア・再生数）が取得できない場合は null かつ data_availability で明示
 */
export async function upsertPostMetric(store, {
  shopId,
  year,
  planNo,
  postUrl,
  postedAt = "",
  mediaId = "",
  platform = "instagram",
  strategyTag = "",
  metrics = {},
  sourceType = "public_fallback" // "graph_insights_verified" | "public_fallback" | "manual_admin_record"
}) {
  const sid = sanitizeShopId(shopId);
  const yr = sanitizeYear(year);
  const pNo = Number(planNo);
  if (!Number.isInteger(pNo) || pNo < 1 || pNo > 48) {
    throw new Error("対象企画ID（plan_no: 1〜48）を指定してください。");
  }
  const cleanUrl = String(postUrl || "").trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error("有効な投稿URL（https://...）を指定してください。");
  }

  const doc = await loadPostMetrics(store, sid, yr);
  const nowIso = new Date().toISOString();
  const normalizedMetrics = {
    views: toIntOrNull(metrics.views),
    reach: toIntOrNull(metrics.reach),
    likes: toIntOrNull(metrics.likes),
    comments: toIntOrNull(metrics.comments),
    saves: toIntOrNull(metrics.saves),
    shares: toIntOrNull(metrics.shares)
  };

  const unavailableFields = [];
  if (normalizedMetrics.views === null) unavailableFields.push("views");
  if (normalizedMetrics.reach === null) unavailableFields.push("reach");
  if (normalizedMetrics.saves === null) unavailableFields.push("saves");
  if (normalizedMetrics.shares === null) unavailableFields.push("shares");

  const record = {
    record_id: `${sid}_${yr}_P${String(pNo).padStart(2, "0")}`,
    plan_no: pNo,
    strategy_tag: String(strategyTag || "").trim().slice(0, 80),
    platform: String(platform || "instagram").trim().slice(0, 40),
    posted_at: String(postedAt || nowIso.slice(0, 10)).trim().slice(0, 32),
    post_url: cleanUrl.slice(0, 500),
    media_id: String(mediaId || "").trim().slice(0, 120),
    metrics: normalizedMetrics,
    data_availability: {
      source_type: sourceType,
      unavailable_private_metrics: unavailableFields,
      note: sourceType === "public_fallback"
        ? "店舗単独投稿の非公開インサイト（リーチ・保存・シェア等）は取得不可のため公開データ（いいね・コメント等）で代替記録"
        : "運営側取得可能データに基づく記録"
    },
    recorded_at: nowIso
  };

  const idx = doc.records.findIndex((r) => Number(r.plan_no) === pNo || r.post_url === cleanUrl);
  if (idx >= 0) {
    doc.records[idx] = { ...doc.records[idx], ...record };
  } else {
    doc.records.push(record);
  }
  doc.records.sort((a, b) => Number(a.plan_no) - Number(b.plan_no));
  doc.updated_at = nowIso;

  await store.setJSON(postsKey(sid, yr), doc);
  return { record, doc };
}

/**
 * Phase 7: 登録済みSNSアカウントの公開投稿から既存レコードの公開指標（いいね・コメント）を自動同期
 */
export async function syncPublicPostMetrics({
  store,
  shopId,
  year,
  profile,
  env = process.env,
  fetchIgPublic = fetchPublicInstagramProfile
}) {
  const sid = sanitizeShopId(shopId);
  const yr = sanitizeYear(year);
  const doc = await loadPostMetrics(store, sid, yr);
  const igHandle = extractInstagramHandle(
    profile?.instagram_collab_account ||
    (Array.isArray(profile?.sns_urls) ? profile.sns_urls.find((u) => /instagram\.com/i.test(u)) : "") ||
    profile?.sns_url ||
    ""
  );

  if (!igHandle) {
    return { ok: false, synced_count: 0, reason: "Instagramアカウントが未登録のため公開同期不可", doc };
  }

  const igRes = await fetchIgPublic(igHandle, { env, limit: 25 });
  if (!igRes?.ok) {
    return { ok: false, synced_count: 0, reason: igRes?.reason || "公開API取得不可", doc };
  }

  const byPermalink = new Map();
  for (const p of igRes.posts || []) {
    if (p.permalink) byPermalink.set(p.permalink.replace(/\/+$/, ""), p);
  }

  let syncedCount = 0;
  const nowIso = new Date().toISOString();
  for (const rec of doc.records) {
    const matched = byPermalink.get(String(rec.post_url || "").replace(/\/+$/, ""));
    if (!matched) continue;
    rec.metrics.likes = matched.like_count ?? rec.metrics.likes;
    rec.metrics.comments = matched.comments_count ?? rec.metrics.comments;
    rec.media_id = matched.id || rec.media_id;
    rec.last_synced_at = nowIso;
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    doc.updated_at = nowIso;
    await store.setJSON(postsKey(sid, yr), doc);
  }
  return { ok: true, synced_count: syncedCount, doc };
}

/**
 * Phase 8: 投稿後の効果測定と次回戦略・企画への改善ループ
 */
export async function runOptimizationLoop({
  apiKey,
  store,
  shopId,
  year,
  profile,
  strategy = null,
  postMetricsDoc = null,
  plans = [],
  callOpenAi = callTrackedOpenAiJson,
  usageStoreOverride = null
}) {
  const executedAt = new Date().toISOString();
  const records = Array.isArray(postMetricsDoc?.records) ? postMetricsDoc.records : [];
  const planByNo = new Map((Array.isArray(plans) ? plans : []).map((p) => [Number(p.plan_no), p]));

  // 戦略枠別の実測集計
  const slotStats = {};
  for (const r of records) {
    const plan = planByNo.get(Number(r.plan_no));
    const tag = r.strategy_tag || plan?.strategy_tag || "未分類";
    if (!slotStats[tag]) {
      slotStats[tag] = { post_count: 0, total_likes: 0, total_comments: 0, total_views: 0, views_measured: 0, total_saves: 0, saves_measured: 0 };
    }
    const b = slotStats[tag];
    b.post_count += 1;
    b.total_likes += Number(r.metrics?.likes) || 0;
    b.total_comments += Number(r.metrics?.comments) || 0;
    if (r.metrics?.views !== null && r.metrics?.views !== undefined) {
      b.total_views += Number(r.metrics.views);
      b.views_measured += 1;
    }
    if (r.metrics?.saves !== null && r.metrics?.saves !== undefined) {
      b.total_saves += Number(r.metrics.saves);
      b.saves_measured += 1;
    }
  }

  const missingItems = [];
  if (records.length === 0) {
    missingItems.push({
      item: "投稿後の実績レコード",
      status: "unavailable",
      reason: "投稿実績がまだ0件のため、実績に基づく定量評価は未実施（投稿登録後に改善ループを再実行してください）"
    });
    const emptyPayload = {
      schema_version: 1,
      executed_at: executedAt,
      analyzed_post_count: 0,
      slot_performance: slotStats,
      insights: {
        top_performing_patterns: [],
        underperforming_patterns: [],
        summary: "投稿実績が未登録のため、効果測定は保留中です。動画投稿後に投稿URLと企画IDを紐づけて実行してください。"
      },
      next_cycle_recommendations: {
        strategy_adjustments: [],
        next_plan_ideas: [],
        slot_rebalance_notes: ""
      },
      missing_or_unavailable: normalizeMissingItems(missingItems)
    };
    return store ? saveVersionedArtifact(store, "optimization", shopId, emptyPayload, { year, diffKeys: ["analyzed_post_count", "insights"] }) : emptyPayload;
  }

  const hasPrivateInsights = records.some((r) => r.metrics?.reach != null || r.metrics?.saves != null);
  if (!hasPrivateInsights) {
    missingItems.push({
      item: "非公開インサイト（リーチ・保存数・シェア数）",
      status: "fallback",
      reason: "店舗単独投稿の非公開インサイトは取得不可のため、公開データ（いいね・コメント数）を中心に効果測定を実施"
    });
  }

  const enrichedRecords = records.slice(0, 30).map((r) => {
    const plan = planByNo.get(Number(r.plan_no));
    return {
      plan_no: r.plan_no,
      title: plan?.title || "",
      strategy_tag: r.strategy_tag || plan?.strategy_tag || "",
      growth_strategy_7: plan?.growth_strategy || null,
      posted_at: r.posted_at,
      metrics: r.metrics,
      source_type: r.data_availability?.source_type || "public_fallback"
    };
  });

  const prompt = `あなたは「SNS推薦獲得」と「来店獲得」の検証を回し続けるSNSグロース戦略AIです。
以下の投稿実績データ（実測値のみ）と、各企画で事前設計していた7項目（1.狙う視聴者〜7.投稿後に検証する指標）を突き合わせ、狙ったSNS推薦と来店動機が機能したかを検証し、次回戦略・企画の改善提案を純粋なJSONのみで出力してください。

【厳守ルール】
1. 実測されていない指標（null のリーチ・保存数など）を推測で補完しないこと。
2. 実際に確認できた指標（いいね・コメント・取得済み再生数等）の範囲で好調・低調を分析すること。

【店舗名】${profile?.store_name || ""}
【現行の月4本戦略枠】${JSON.stringify(strategy?.monthly_slots || [])}
【枠別集計】${JSON.stringify(slotStats)}
【投稿実績一覧】${JSON.stringify(enrichedRecords)}

【出力JSONスキーマ】
{
  "insights": {
    "top_performing_patterns": ["反応が良かった企画・枠の傾向（最大4件）"],
    "underperforming_patterns": ["改善余地がある企画・枠の傾向（最大4件）"],
    "summary": "効果測定の総合所見（180文字以内）"
  },
  "next_cycle_recommendations": {
    "strategy_adjustments": ["次回の店舗別SNS戦略へ反映すべき調整案（最大4件）"],
    "next_plan_ideas": ["次回企画で優先採用すべき具体テーマ案（最大4件）"],
    "slot_rebalance_notes": "月4本戦略枠の配分・切り口の見直し提案（160文字以内）"
  }
}`;

  const { parsed } = await callOpenAi({
    apiKey,
    model: STRATEGY_MODEL_SYNTHESIS,
    prompt,
    stage: "post_optimization",
    shopId,
    shopName: profile?.store_name || "",
    year,
    useWebSearch: false,
    reasoningEffort: "low",
    maxOutputTokens: 1600,
    timeoutMs: 22000,
    usageStoreOverride
  });

  const payload = {
    schema_version: 1,
    executed_at: executedAt,
    analyzed_post_count: records.length,
    slot_performance: slotStats,
    insights: {
      top_performing_patterns: Array.isArray(parsed?.insights?.top_performing_patterns) ? parsed.insights.top_performing_patterns.slice(0, 5) : [],
      underperforming_patterns: Array.isArray(parsed?.insights?.underperforming_patterns) ? parsed.insights.underperforming_patterns.slice(0, 5) : [],
      summary: String(parsed?.insights?.summary || "").trim().slice(0, 400)
    },
    next_cycle_recommendations: {
      strategy_adjustments: Array.isArray(parsed?.next_cycle_recommendations?.strategy_adjustments) ? parsed.next_cycle_recommendations.strategy_adjustments.slice(0, 5) : [],
      next_plan_ideas: Array.isArray(parsed?.next_cycle_recommendations?.next_plan_ideas) ? parsed.next_cycle_recommendations.next_plan_ideas.slice(0, 5) : [],
      slot_rebalance_notes: String(parsed?.next_cycle_recommendations?.slot_rebalance_notes || "").trim().slice(0, 320)
    },
    missing_or_unavailable: normalizeMissingItems(missingItems)
  };

  if (store) {
    return saveVersionedArtifact(store, "optimization", shopId, payload, {
      year,
      diffKeys: ["analyzed_post_count", "insights", "next_cycle_recommendations"]
    });
  }
  return payload;
}
