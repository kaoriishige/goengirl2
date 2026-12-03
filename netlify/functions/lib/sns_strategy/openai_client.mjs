import { recordAiUsageSafe } from "../ai-usage-tracker.mjs";

export const STRATEGY_MODEL_RESEARCH = "gpt-6.1-terra";
export const STRATEGY_MODEL_SYNTHESIS = "gpt-6.1-terra";
export const STRATEGY_MODEL_FAST = "gpt-6-luna";

export function extractResponseText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  const parts = [];
  for (const item of data?.output || []) {
    if (item?.type === "message") {
      for (const c of item.content || []) {
        if (typeof c?.text === "string") parts.push(c.text);
      }
    }
  }
  return parts.join("\n");
}

/**
 * OpenAI Responses API の output から web_search で実際に参照された URL 引用を抽出
 */
export function extractWebSearchCitations(data, fetchedAt = null) {
  const ts = fetchedAt || new Date().toISOString();
  const urls = [];
  const seen = new Set();
  for (const item of data?.output || []) {
    if (item?.type === "message") {
      for (const c of item.content || []) {
        for (const ann of c?.annotations || []) {
          const url = String(ann?.url || ann?.url_citation?.url || "").trim();
          const title = String(ann?.title || ann?.url_citation?.title || "").trim();
          if (url && /^https?:\/\//i.test(url) && !seen.has(url)) {
            seen.add(url);
            urls.push({
              url: url.slice(0, 500),
              title: title.slice(0, 160),
              fetched_at: ts,
              method: "openai_web_search",
              confidence: "high"
            });
          }
        }
      }
    }
  }
  return urls;
}

function parseJsonLenient(rawText) {
  let cleaned = String(rawText || "").trim();
  // コードフェンスを除去
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let candidate = match[0];
  try {
    return JSON.parse(candidate);
  } catch (_) {
    // 末尾カンマ・制御文字を修復して再試行
    const repaired = candidate
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u0000-\u001F]+/g, " ");
    try {
      return JSON.parse(repaired);
    } catch (_) {
      return null;
    }
  }
}

/**
 * AI利用実績（ai-usage-tracker.mjs）と完全連携した OpenAI Responses API ラッパー
 */
export async function callTrackedOpenAiJson({
  apiKey,
  model = STRATEGY_MODEL_RESEARCH,
  prompt,
  searchPrompt = "",
  stage,
  shopId,
  shopName = "",
  year = new Date().getFullYear(),
  useWebSearch = false,
  maxToolCalls = 3,
  reasoningEffort = "none",
  maxOutputTokens = 2600,
  timeoutMs = 24000,
  retryCount = 0,
  maxParseRetries = 1,
  month = null,
  planNo = null,
  fetchImpl = fetch,
  usageStoreOverride = null
}) {
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY が未設定です。");
  }

  if (useWebSearch) {
    // Step A: Web検索で公開事実・URLをテキスト収集（JSON崩壊を完全防止）
    const searchBody = {
      model,
      reasoning: { effort: "none" },
      max_tool_calls: 1,
      max_output_tokens: 900,
      tools: [{
        type: "web_search",
        search_context_size: "low",
        user_location: { type: "approximate", country: "JP" }
      }],
      tool_choice: "auto",
      input: searchPrompt || `以下の調査依頼についてWeb検索し、確認できた公開事実と出典URLを箇条書きで簡潔にまとめてください（未確認は創作しない）。\n\n${prompt.slice(0, 1200)}`
    };
    const tSearch = Date.now();
    let searchRes;
    let searchData = {};
    try {
      searchRes = await fetchImpl("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(searchBody),
        signal: AbortSignal.timeout(22000)
      });
      searchData = await searchRes.json().catch(() => ({}));
    } catch (err) {
      await recordAiUsageSafe({
        shopId, shopName, year, stage, model, data: null,
        durationMs: Date.now() - tSearch, success: false, httpStatus: 0,
        retryCount, month, planNo, errorMessage: String(err?.message || "web_search_failed")
      }, usageStoreOverride);
      throw err;
    }

    await recordAiUsageSafe({
      shopId, shopName, year, stage, model, data: searchData, responseHeaders: searchRes.headers,
      durationMs: Date.now() - tSearch, success: searchRes.ok, httpStatus: searchRes.status,
      retryCount, month, planNo, errorMessage: searchRes.ok ? "" : (searchData?.error?.message || `HTTP ${searchRes.status}`)
    }, usageStoreOverride);

    if (!searchRes.ok) {
      throw new Error(searchData?.error?.message || `OpenAI Web Search error (HTTP ${searchRes.status})`);
    }

    const searchNotes = extractResponseText(searchData).slice(0, 4500);
    const citations = extractWebSearchCitations(searchData);
    const citationLines = citations.map((c) => `- ${c.title || c.url}: ${c.url}`).join("\n");

    // Step B: 収集事実のみをもとに json_object モードで100%厳密JSONへ構造化
    const structured = await callTrackedOpenAiJson({
      apiKey,
      model,
      prompt: `${prompt}\n\n【★★★ Web検索で収集済みの公開事実（この事実と出典URLのみを使用してJSONを構築すること） ★★★】\n${searchNotes}\n\n【確認済み出典URL一覧】\n${citationLines || "なし"}`,
      stage,
      shopId,
      shopName,
      year,
      useWebSearch: false,
      reasoningEffort: "none",
      maxOutputTokens: Math.max(maxOutputTokens, 2000),
      timeoutMs: 18000,
      retryCount,
      maxParseRetries,
      month,
      planNo,
      fetchImpl,
      usageStoreOverride
    });
    return { parsed: structured.parsed, rawData: structured.rawData, citations };
  }

  const body = {
    model,
    reasoning: { effort: reasoningEffort },
    max_output_tokens: maxOutputTokens,
    input: prompt,
    text: { format: { type: "json_object" } }
  };

  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetchImpl("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      shopId,
      shopName,
      year,
      stage,
      model,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      retryCount,
      month,
      planNo,
      errorMessage: String(err?.message || "request_failed")
    }, usageStoreOverride);
    throw err;
  }

  const text = extractResponseText(data);
  const parsed = res.ok ? parseJsonLenient(text) : null;
  const isOk = res.ok && parsed !== null;

  await recordAiUsageSafe({
    shopId,
    shopName,
    year,
    stage,
    model,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: isOk,
    httpStatus: res.status,
    retryCount,
    month,
    planNo,
    errorMessage: isOk ? "" : (data?.error?.message || (res.ok ? "JSON parse failed" : `HTTP ${res.status}`))
  }, usageStoreOverride);

  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }

  if (!parsed) {
    if (retryCount < maxParseRetries) {
      return callTrackedOpenAiJson({
        apiKey,
        model,
        prompt: `${prompt}\n\n※重要：文字列内のダブルクォートは必ずエスケープし、コードブロックや余分な文章を含めず完全な1つのJSONオブジェクトのみ出力してください。`,
        stage,
        shopId,
        shopName,
        year,
        useWebSearch,
        maxToolCalls,
        reasoningEffort,
        maxOutputTokens,
        timeoutMs,
        retryCount: retryCount + 1,
        maxParseRetries,
        month,
        planNo,
        fetchImpl,
        usageStoreOverride
      });
    }
    throw new Error(`OpenAIレスポンス(${stage})からJSONを解析できませんでした。`);
  }

  const citations = useWebSearch ? extractWebSearchCitations(data) : [];
  return { parsed, rawData: data, citations };
}
