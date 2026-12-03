import { getStore, getDeployStore } from "@netlify/blobs";

/**
 * OpenAI API 公式料金（Standard tier・USD / 1M tokens）
 * - キャッシュ入力（cached_input_per_1m）と通常入力（input_per_1m）を区別
 * - Web検索ツール料金（web_search_call）は別項目で $10.00 / 1,000 calls ($0.01 / call) 集計
 */
export const OPENAI_MODEL_PRICING = {
  "gpt-6.1-terra": {
    input_per_1m: 1.0,
    cached_input_per_1m: 0.05,
    output_per_1m: 5.0,
    pricing_source: "openai_standard_2026"
  },
  "gpt-6-luna": {
    input_per_1m: 0.1,
    cached_input_per_1m: 0.005,
    output_per_1m: 0.5,
    pricing_source: "openai_standard_2026"
  }
};

export const WEB_SEARCH_TOOL_PRICE_PER_CALL_USD = 0.01;
export const DEFAULT_USD_JPY_RATE = 150;

export const STAGE_LABELS = {
  web_research: "① 3軸Web調査",
  strategy_synthesize: "② 戦略統合・プロファイル設計",
  blueprint_half1: "③-1 年間設計図（前半1〜6月）",
  blueprint_half2: "③-2 年間設計図（後半7〜12月）",
  plan_generate: "④ 月次企画詳細生成（48本）",
  plan_revise: "⑤ 個別企画AI修正",
  market_research: "⑥ 市場・地域需要調査",
  competitor_research: "⑦ 競合調査",
  sns_audit: "⑧ 店舗SNSアカウント診断",
  strategy_integrate: "⑨ 店舗別SNS戦略統合",
  plan_quality_regen: "⑩ 品質検証・不一致再生成",
  post_optimization: "⑪ 投稿後効果測定・改善提案",
  cross_web_research: "⑫ 店舗情報・横断Webリサーチ"
};

export const ANNUAL_GENERATION_STAGES = new Set([
  "web_research",
  "strategy_synthesize",
  "blueprint_half1",
  "blueprint_half2",
  "plan_generate"
]);

export function getAiUsageStore() {
  const production = process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-ai-usage-metrics-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-ai-usage-metrics-preview-v1", consistency: "strong" });
}

function toNonNegIntOrNull(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function roundUsd(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 1_000_000) / 1_000_000;
}

function roundJpy(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

/**
 * OpenAI Responses API レスポンスから usage・Web検索ツール回数・リクエストIDを抽出
 */
export function extractOpenAiUsage(data, responseHeaders = null) {
  const usage = data && typeof data === "object" && data.usage && typeof data.usage === "object"
    ? data.usage
    : null;

  const headerReqId = responseHeaders && typeof responseHeaders.get === "function"
    ? (responseHeaders.get("x-request-id") || responseHeaders.get("X-Request-Id") || "")
    : "";
  const requestId = String(headerReqId || data?.id || "").trim().slice(0, 120);

  // output 配列内の web_search_call 実測件数をカウント
  let webSearchCalls = 0;
  if (Array.isArray(data?.output)) {
    for (const item of data.output) {
      if (item && item.type === "web_search_call") {
        webSearchCalls += 1;
      }
    }
  }

  if (!usage) {
    return {
      has_usage: false,
      measurement_type: "unmeasured",
      request_id: requestId,
      input_tokens: 0,
      uncached_input_tokens: 0,
      cached_input_tokens: 0,
      output_tokens: 0,
      reasoning_tokens: null,
      web_search_calls: webSearchCalls
    };
  }

  const rawInput = toNonNegIntOrNull(usage.input_tokens ?? usage.prompt_tokens);
  const rawCached = toNonNegIntOrNull(
    usage.input_tokens_details?.cached_tokens ??
    usage.prompt_tokens_details?.cached_tokens
  );
  const rawOutput = toNonNegIntOrNull(usage.output_tokens ?? usage.completion_tokens);
  const rawReasoning = toNonNegIntOrNull(
    usage.output_tokens_details?.reasoning_tokens ??
    usage.completion_tokens_details?.reasoning_tokens
  );

  const inputTokens = rawInput ?? 0;
  const cachedInputTokens = Math.min(inputTokens, rawCached ?? 0);
  const uncachedInputTokens = Math.max(0, inputTokens - cachedInputTokens);
  const outputTokens = rawOutput ?? 0;

  return {
    has_usage: rawInput !== null || rawOutput !== null,
    measurement_type: (rawInput !== null || rawOutput !== null) ? "actual" : "unmeasured",
    request_id: requestId,
    input_tokens: inputTokens,
    uncached_input_tokens: uncachedInputTokens,
    cached_input_tokens: cachedInputTokens,
    output_tokens: outputTokens,
    reasoning_tokens: rawReasoning,
    web_search_calls: webSearchCalls
  };
}

/**
 * モデル公式単価と実測トークン・Web検索回数から料金を計算
 * （未登録モデルの場合は pricing_known: false として 0 で返し、推測単価を使わない）
 */
export function calculateApiCost({
  model,
  uncached_input_tokens = 0,
  cached_input_tokens = 0,
  output_tokens = 0,
  web_search_calls = 0,
  usd_jpy_rate = DEFAULT_USD_JPY_RATE
}) {
  const pricing = OPENAI_MODEL_PRICING[String(model || "").trim()] || null;
  const rate = Number.isFinite(Number(usd_jpy_rate)) && Number(usd_jpy_rate) > 0
    ? Number(usd_jpy_rate)
    : DEFAULT_USD_JPY_RATE;

  const webSearchUsd = roundUsd(Math.max(0, Number(web_search_calls) || 0) * WEB_SEARCH_TOOL_PRICE_PER_CALL_USD);

  if (!pricing) {
    return {
      pricing_known: false,
      pricing_source: "unknown_model",
      uncached_input_usd: 0,
      cached_input_usd: 0,
      output_usd: 0,
      token_usd: 0,
      web_search_usd: webSearchUsd,
      total_usd: webSearchUsd,
      total_jpy: roundJpy(webSearchUsd * rate),
      usd_jpy_rate: rate
    };
  }

  const uncachedUsd = roundUsd((Math.max(0, Number(uncached_input_tokens) || 0) / 1_000_000) * pricing.input_per_1m);
  const cachedUsd = roundUsd((Math.max(0, Number(cached_input_tokens) || 0) / 1_000_000) * pricing.cached_input_per_1m);
  const outputUsd = roundUsd((Math.max(0, Number(output_tokens) || 0) / 1_000_000) * pricing.output_per_1m);
  const tokenUsd = roundUsd(uncachedUsd + cachedUsd + outputUsd);
  const totalUsd = roundUsd(tokenUsd + webSearchUsd);

  return {
    pricing_known: true,
    pricing_source: pricing.pricing_source,
    uncached_input_usd: uncachedUsd,
    cached_input_usd: cachedUsd,
    output_usd: outputUsd,
    token_usd: tokenUsd,
    web_search_usd: webSearchUsd,
    total_usd: totalUsd,
    total_jpy: roundJpy(totalUsd * rate),
    usd_jpy_rate: rate
  };
}

/**
 * 1件のOpenAI API呼び出しイベントオブジェクトを構築
 */
export function buildAiUsageRecord({
  shopId,
  shopName = "",
  year,
  stage,
  model,
  data = null,
  responseHeaders = null,
  durationMs = 0,
  success = false,
  httpStatus = 0,
  retryCount = 0,
  month = null,
  planNo = null,
  errorMessage = ""
}) {
  const extracted = extractOpenAiUsage(data, responseHeaders);
  const cost = calculateApiCost({
    model,
    uncached_input_tokens: extracted.uncached_input_tokens,
    cached_input_tokens: extracted.cached_input_tokens,
    output_tokens: extracted.output_tokens,
    web_search_calls: extracted.web_search_calls
  });

  return {
    schema_version: 1,
    shop_id: String(shopId || "UNKNOWN").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "UNKNOWN",
    shop_name: String(shopName || "").trim().slice(0, 120),
    year: Number(year) || new Date().getFullYear(),
    stage: String(stage || "unknown").trim().slice(0, 64),
    model: String(model || "").trim().slice(0, 80),
    request_id: extracted.request_id,
    measurement_type: extracted.measurement_type, // "actual" | "unmeasured"
    has_usage: extracted.has_usage,
    input_tokens: extracted.input_tokens,
    uncached_input_tokens: extracted.uncached_input_tokens,
    cached_input_tokens: extracted.cached_input_tokens,
    output_tokens: extracted.output_tokens,
    reasoning_tokens: extracted.reasoning_tokens,
    duration_ms: Math.max(0, Math.round(Number(durationMs) || 0)),
    success: Boolean(success),
    http_status: Math.max(0, Math.round(Number(httpStatus) || 0)),
    retry_count: Math.max(0, Math.round(Number(retryCount) || 0)),
    web_search_calls: extracted.web_search_calls,
    cost,
    month: Number.isInteger(Number(month)) ? Number(month) : null,
    plan_no: Number.isInteger(Number(planNo)) ? Number(planNo) : null,
    error_message: success ? "" : String(errorMessage || "").trim().slice(0, 300),
    recorded_at: new Date().toISOString()
  };
}

/**
 * 計測イベントを独立Blobsキーへ安全保存（絶対に例外を投げず、企画生成を阻害しない）
 */
export async function recordAiUsageSafe(params, storeOverride = null) {
  try {
    const record = buildAiUsageRecord(params);
    const store = storeOverride || getAiUsageStore();
    const ts = Date.now();
    const rand = Math.random().toString(36).slice(2, 10);
    const key = `events/${record.shop_id}/${record.year}/${ts}_${rand}.json`;
    await store.setJSON(key, record);
    return { ok: true, key, record };
  } catch (_) {
    // 計測失敗によって本処理（企画生成・調査・修正）を絶対に失敗させない
    return { ok: false };
  }
}

/**
 * イベント配列から管理画面用の集計サマリーを生成（純粋関数・テスト可能）
 */
export function aggregateAiUsageEvents(events = [], { usdJpyRate = DEFAULT_USD_JPY_RATE } = {}) {
  const byShopMap = new Map();

  function createBucket() {
    return {
      call_count: 0,
      success_count: 0,
      error_count: 0,
      retry_call_count: 0,
      actual_measured_count: 0,
      unmeasured_count: 0,
      input_tokens: 0,
      uncached_input_tokens: 0,
      cached_input_tokens: 0,
      output_tokens: 0,
      reasoning_tokens: 0,
      reasoning_measured_count: 0,
      web_search_calls: 0,
      total_duration_ms: 0,
      uncached_input_usd: 0,
      cached_input_usd: 0,
      output_usd: 0,
      token_usd: 0,
      web_search_usd: 0,
      total_usd: 0
    };
  }

  function addToBucket(bucket, ev) {
    bucket.call_count += 1;
    if (ev.success) bucket.success_count += 1;
    else bucket.error_count += 1;
    if ((Number(ev.retry_count) || 0) > 0) bucket.retry_call_count += 1;
    if (ev.measurement_type === "actual" && ev.has_usage) bucket.actual_measured_count += 1;
    else bucket.unmeasured_count += 1;

    bucket.input_tokens += Number(ev.input_tokens) || 0;
    bucket.uncached_input_tokens += Number(ev.uncached_input_tokens) || 0;
    bucket.cached_input_tokens += Number(ev.cached_input_tokens) || 0;
    bucket.output_tokens += Number(ev.output_tokens) || 0;
    if (ev.reasoning_tokens !== null && ev.reasoning_tokens !== undefined) {
      bucket.reasoning_tokens += Number(ev.reasoning_tokens) || 0;
      bucket.reasoning_measured_count += 1;
    }
    bucket.web_search_calls += Number(ev.web_search_calls) || 0;
    bucket.total_duration_ms += Number(ev.duration_ms) || 0;

    const c = ev.cost || {};
    bucket.uncached_input_usd = roundUsd(bucket.uncached_input_usd + (Number(c.uncached_input_usd) || 0));
    bucket.cached_input_usd = roundUsd(bucket.cached_input_usd + (Number(c.cached_input_usd) || 0));
    bucket.output_usd = roundUsd(bucket.output_usd + (Number(c.output_usd) || 0));
    bucket.token_usd = roundUsd(bucket.token_usd + (Number(c.token_usd) || 0));
    bucket.web_search_usd = roundUsd(bucket.web_search_usd + (Number(c.web_search_usd) || 0));
    bucket.total_usd = roundUsd(bucket.total_usd + (Number(c.total_usd) || 0));
  }

  function finalizeBucket(bucket) {
    const avgDurationMs = bucket.call_count > 0
      ? Math.round(bucket.total_duration_ms / bucket.call_count)
      : 0;
    const errorRatePct = bucket.call_count > 0
      ? Math.round((bucket.error_count / bucket.call_count) * 10000) / 100
      : 0;
    return {
      ...bucket,
      avg_duration_ms: avgDurationMs,
      error_rate_pct: errorRatePct,
      total_jpy: roundJpy(bucket.total_usd * usdJpyRate),
      token_jpy: roundJpy(bucket.token_usd * usdJpyRate),
      web_search_jpy: roundJpy(bucket.web_search_usd * usdJpyRate)
    };
  }

  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    const shopId = String(ev.shop_id || "UNKNOWN");
    const year = Number(ev.year) || 0;
    const key = `${shopId}:${year}`;
    if (!byShopMap.has(key)) {
      byShopMap.set(key, {
        shop_id: shopId,
        shop_name: ev.shop_name || "",
        year,
        totals: createBucket(),
        annual_generation_totals: createBucket(),
        plan_generate_success_count: 0,
        unique_plan_nos: new Set(),
        by_model: new Map(),
        by_stage: new Map(),
        recent_events: []
      });
    }
    const entry = byShopMap.get(key);
    if (!entry.shop_name && ev.shop_name) entry.shop_name = ev.shop_name;

    addToBucket(entry.totals, ev);
    if (ANNUAL_GENERATION_STAGES.has(ev.stage)) {
      addToBucket(entry.annual_generation_totals, ev);
    }
    if (ev.stage === "plan_generate" && ev.success) {
      entry.plan_generate_success_count += 1;
      if (Number.isInteger(Number(ev.plan_no)) && Number(ev.plan_no) >= 1) {
        entry.unique_plan_nos.add(Number(ev.plan_no));
      }
    }

    const modelName = ev.model || "unknown";
    if (!entry.by_model.has(modelName)) entry.by_model.set(modelName, createBucket());
    addToBucket(entry.by_model.get(modelName), ev);

    const stageName = ev.stage || "unknown";
    if (!entry.by_stage.has(stageName)) entry.by_stage.set(stageName, createBucket());
    addToBucket(entry.by_stage.get(stageName), ev);

    entry.recent_events.push(ev);
  }

  const shops = [];
  for (const entry of byShopMap.values()) {
    const totals = finalizeBucket(entry.totals);
    const annualTotals = finalizeBucket(entry.annual_generation_totals);
    const generatedPlanCount = entry.unique_plan_nos.size > 0
      ? entry.unique_plan_nos.size
      : entry.plan_generate_success_count;

    // 企画1本当たり平均費用（実測）：年間生成総費用 ÷ 実生成企画数（0本時はnull）
    const avgCostPerPlanUsd = generatedPlanCount > 0
      ? roundUsd(annualTotals.total_usd / generatedPlanCount)
      : null;
    const avgCostPerPlanJpy = avgCostPerPlanUsd !== null
      ? roundJpy(avgCostPerPlanUsd * usdJpyRate)
      : null;

    const byModelObj = {};
    for (const [m, b] of entry.by_model.entries()) {
      byModelObj[m] = finalizeBucket(b);
    }

    const byStageObj = {};
    for (const [s, b] of entry.by_stage.entries()) {
      byStageObj[s] = {
        label: STAGE_LABELS[s] || s,
        ...finalizeBucket(b)
      };
    }

    entry.recent_events.sort((a, b) => String(b.recorded_at || "").localeCompare(String(a.recorded_at || "")));

    shops.push({
      shop_id: entry.shop_id,
      shop_name: entry.shop_name,
      year: entry.year,
      measurement_basis: "actual_openai_api_usage",
      generated_plan_count: generatedPlanCount,
      annual_48_cost: {
        measurement_type: annualTotals.actual_measured_count > 0 ? "actual" : "unmeasured",
        total_usd: annualTotals.total_usd,
        total_jpy: annualTotals.total_jpy,
        token_usd: annualTotals.token_usd,
        web_search_usd: annualTotals.web_search_usd,
        call_count: annualTotals.call_count,
        actual_measured_count: annualTotals.actual_measured_count,
        unmeasured_count: annualTotals.unmeasured_count
      },
      avg_cost_per_plan: {
        basis_plan_count: generatedPlanCount,
        usd: avgCostPerPlanUsd,
        jpy: avgCostPerPlanJpy
      },
      totals,
      by_model: byModelObj,
      by_stage: byStageObj,
      recent_events: entry.recent_events.slice(0, 50)
    });
  }

  shops.sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return String(a.shop_id).localeCompare(String(b.shop_id));
  });

  return {
    usd_jpy_rate: usdJpyRate,
    pricing_table: OPENAI_MODEL_PRICING,
    web_search_price_per_call_usd: WEB_SEARCH_TOOL_PRICE_PER_CALL_USD,
    total_events: events.length,
    shops
  };
}

/**
 * Netlify Blobs から対象店舗・年度の計測ログを読み出して集計
 */
export async function loadAiUsageSummary({ shopId = "", year = null, storeOverride = null } = {}) {
  const store = storeOverride || getAiUsageStore();
  const cleanShop = String(shopId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  const cleanYear = year && Number.isInteger(Number(year)) ? Number(year) : null;

  let prefix = "events/";
  if (cleanShop && cleanYear) {
    prefix = `events/${cleanShop}/${cleanYear}/`;
  } else if (cleanShop) {
    prefix = `events/${cleanShop}/`;
  }

  const listed = await store.list({ prefix });
  const blobs = Array.isArray(listed?.blobs) ? listed.blobs : [];

  // 並列読み出し（最大20並列でチャンク処理し負荷と遅延を抑える）
  const events = [];
  const CHUNK = 20;
  for (let i = 0; i < blobs.length; i += CHUNK) {
    const slice = blobs.slice(i, i + CHUNK);
    const docs = await Promise.all(
      slice.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
    );
    for (const d of docs) {
      if (!d || typeof d !== "object") continue;
      if (cleanYear && Number(d.year) !== cleanYear) continue;
      events.push(d);
    }
  }

  return aggregateAiUsageEvents(events);
}
