import assert from "node:assert/strict";
import {
  extractOpenAiUsage,
  calculateApiCost,
  buildAiUsageRecord,
  recordAiUsageSafe,
  aggregateAiUsageEvents,
  loadAiUsageSummary
} from "../netlify/functions/lib/ai-usage-tracker.mjs";

function createMemoryBlobStore() {
  const map = new Map();
  return {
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

async function runTests() {
  // 1. usage・キャッシュ入力・推論トークン・Web検索回数・request_id 抽出テスト
  {
    const mockHeaders = new Headers({ "x-request-id": "req_header_001" });
    const mockData = {
      id: "resp_body_999",
      usage: {
        input_tokens: 10000,
        input_tokens_details: { cached_tokens: 3000 },
        output_tokens: 1500,
        output_tokens_details: { reasoning_tokens: 400 }
      },
      output: [
        { type: "web_search_call", id: "ws_1" },
        { type: "web_search_call", id: "ws_2" },
        { type: "message", content: [{ text: "ok" }] }
      ]
    };
    const u = extractOpenAiUsage(mockData, mockHeaders);
    assert.equal(u.has_usage, true);
    assert.equal(u.measurement_type, "actual");
    assert.equal(u.request_id, "req_header_001");
    assert.equal(u.input_tokens, 10000);
    assert.equal(u.cached_input_tokens, 3000);
    assert.equal(u.uncached_input_tokens, 7000);
    assert.equal(u.output_tokens, 1500);
    assert.equal(u.reasoning_tokens, 400);
    assert.equal(u.web_search_calls, 2);
  }

  // 2. usage 未取得時は unmeasured として実測値と区別されること
  {
    const u = extractOpenAiUsage({ id: "resp_err_1" }, null);
    assert.equal(u.has_usage, false);
    assert.equal(u.measurement_type, "unmeasured");
    assert.equal(u.request_id, "resp_err_1");
    assert.equal(u.input_tokens, 0);
    assert.equal(u.output_tokens, 0);
  }

  // 3. gpt-6.1-terra と gpt-6-luna の料金計算（キャッシュ分離＋Web検索別項目）
  {
    const terraCost = calculateApiCost({
      model: "gpt-6.1-terra",
      uncached_input_tokens: 10000, // $0.01
      cached_input_tokens: 20000,   // $0.001
      output_tokens: 2000,          // $0.01
      web_search_calls: 2,          // $0.02
      usd_jpy_rate: 150
    });
    assert.equal(terraCost.pricing_known, true);
    assert.equal(terraCost.uncached_input_usd, 0.01);
    assert.equal(terraCost.cached_input_usd, 0.001);
    assert.equal(terraCost.output_usd, 0.01);
    assert.equal(terraCost.token_usd, 0.021);
    assert.equal(terraCost.web_search_usd, 0.02);
    assert.equal(terraCost.total_usd, 0.041);
    assert.equal(terraCost.total_jpy, 6.15);

    const lunaCost = calculateApiCost({
      model: "gpt-6-luna",
      uncached_input_tokens: 100000, // $0.01
      cached_input_tokens: 200000,   // $0.001
      output_tokens: 20000,          // $0.01
      web_search_calls: 0,
      usd_jpy_rate: 150
    });
    assert.equal(lunaCost.total_usd, 0.021);
    assert.equal(lunaCost.total_jpy, 3.15);
  }

  // 4. フェイルセーフ検証：Blobs障害時でも例外を投げないこと
  {
    const brokenStore = {
      async setJSON() {
        throw new Error("Simulated Blobs outage");
      }
    };
    const res = await recordAiUsageSafe(
      { shopId: "C007", year: 2026, stage: "plan_generate", model: "gpt-6-luna", success: true, httpStatus: 200 },
      brokenStore
    );
    assert.equal(res.ok, false);
  }

  // 5. Blobs保存・リトライ別記録・店舗別集計テスト
  {
    const memStore = createMemoryBlobStore();
    await recordAiUsageSafe({
      shopId: "C007",
      shopName: "のんのん屋",
      year: 2026,
      stage: "web_research",
      model: "gpt-6.1-terra",
      data: {
        id: "resp_ws_1",
        usage: { input_tokens: 8000, output_tokens: 900 },
        output: [{ type: "web_search_call" }, { type: "web_search_call" }]
      },
      durationMs: 3200,
      success: true,
      httpStatus: 200,
      retryCount: 0
    }, memStore);

    // 失敗リクエスト（初回）
    await recordAiUsageSafe({
      shopId: "C007",
      shopName: "のんのん屋",
      year: 2026,
      stage: "plan_generate",
      model: "gpt-6-luna",
      data: null,
      durationMs: 18000,
      success: false,
      httpStatus: 0,
      retryCount: 0,
      month: 1,
      planNo: 1,
      errorMessage: "AbortError: timeout"
    }, memStore);

    // リトライ成功リクエスト（別リクエストとして記録）
    await recordAiUsageSafe({
      shopId: "C007",
      shopName: "のんのん屋",
      year: 2026,
      stage: "plan_generate",
      model: "gpt-6-luna",
      data: {
        id: "resp_plan_1_retry",
        usage: {
          input_tokens: 5000,
          input_tokens_details: { cached_tokens: 3000 },
          output_tokens: 1200
        }
      },
      durationMs: 2400,
      success: true,
      httpStatus: 200,
      retryCount: 1,
      month: 1,
      planNo: 1
    }, memStore);

    // 個別修正（年間48本生成費用とは別工程として集計されること）
    await recordAiUsageSafe({
      shopId: "C007",
      shopName: "のんのん屋",
      year: 2026,
      stage: "plan_revise",
      model: "gpt-6-luna",
      data: {
        id: "resp_rev_1",
        usage: { input_tokens: 2600, output_tokens: 1100 }
      },
      durationMs: 2000,
      success: true,
      httpStatus: 200,
      retryCount: 0,
      month: 1,
      planNo: 1
    }, memStore);

    const summary = await loadAiUsageSummary({ shopId: "C007", year: 2026, storeOverride: memStore });
    assert.equal(summary.total_events, 4);
    assert.equal(summary.shops.length, 1);
    const shop = summary.shops[0];
    assert.equal(shop.shop_id, "C007");
    assert.equal(shop.totals.call_count, 4);
    assert.equal(shop.totals.success_count, 3);
    assert.equal(shop.totals.error_count, 1);
    assert.equal(shop.totals.retry_call_count, 1);
    assert.equal(shop.totals.error_rate_pct, 25);
    assert.equal(shop.totals.actual_measured_count, 3);
    assert.equal(shop.totals.unmeasured_count, 1);
    assert.equal(shop.totals.web_search_calls, 2);
    assert.equal(shop.totals.web_search_usd, 0.02);
    assert.equal(shop.generated_plan_count, 1);
    assert.ok(shop.by_model["gpt-6.1-terra"]);
    assert.ok(shop.by_model["gpt-6-luna"]);
    assert.ok(shop.by_stage["web_research"]);
    assert.ok(shop.by_stage["plan_generate"]);
    assert.ok(shop.by_stage["plan_revise"]);
    // 年間48本生成費用には plan_revise が含まれないこと
    assert.ok(shop.annual_48_cost.total_usd < shop.totals.total_usd);
    assert.equal(shop.avg_cost_per_plan.basis_plan_count, 1);
    assert.equal(shop.avg_cost_per_plan.usd, shop.annual_48_cost.total_usd);
  }

  console.log("PASS: ai_usage_tracker_test.mjs (all 5 test suites passed)");
}

runTests().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
