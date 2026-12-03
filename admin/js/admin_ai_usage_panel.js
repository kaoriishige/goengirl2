(function () {
  "use strict";

  const API_URL = "/.netlify/functions/partner-annual-plans";
  const state = {
    loading: false,
    loadedOnce: false,
    error: "",
    year: String(new Date().getFullYear()),
    selectedShopKey: "",
    data: null
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtUsd(val) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
    const n = Number(val);
    return "$" + (n < 0.01 && n > 0 ? n.toFixed(6) : n.toFixed(4));
  }

  function fmtJpy(val) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
    const n = Number(val);
    return "¥" + (n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString("ja-JP"));
  }

  function fmtInt(val) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
    return Math.round(Number(val)).toLocaleString("ja-JP");
  }

  function fmtMs(val) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
    const ms = Math.round(Number(val));
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)}秒 (${ms.toLocaleString("ja-JP")}ms)` : `${ms.toLocaleString("ja-JP")}ms`;
  }

  async function buildAuthHeaders() {
    const headers = { Accept: "application/json" };
    try {
      const auth = window.GoenFirebase?.auth || window.firebase?.auth?.();
      if (auth?.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
    } catch (_) {}
    return headers;
  }

  async function fetchAiUsageSummary() {
    state.loading = true;
    state.error = "";
    render();
    try {
      const params = new URLSearchParams({ mode: "ai_usage_summary" });
      if (state.year && /^\d{4}$/.test(state.year)) {
        params.set("year", state.year);
      }
      const headers = await buildAuthHeaders();
      const res = await fetch(`${API_URL}?${params.toString()}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      state.data = json;
      state.loadedOnce = true;
      const shops = Array.isArray(json.shops) ? json.shops : [];
      if (shops.length > 0) {
        const exists = shops.some((s) => `${s.shop_id}:${s.year}` === state.selectedShopKey);
        if (!exists) {
          state.selectedShopKey = `${shops[0].shop_id}:${shops[0].year}`;
        }
      } else {
        state.selectedShopKey = "";
      }
    } catch (err) {
      state.error = String(err?.message || "AI利用実績の取得に失敗しました。");
    } finally {
      state.loading = false;
      render();
    }
  }

  function getSelectedShop() {
    const shops = Array.isArray(state.data?.shops) ? state.data.shops : [];
    return shops.find((s) => `${s.shop_id}:${s.year}` === state.selectedShopKey) || shops[0] || null;
  }

  function renderShopDetail(shop) {
    if (!shop) {
      return `
        <div style="padding: 18px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; color: #475569; font-size: 13px;">
          対象年度のOpenAI API実測ログはまだ記録されていません。<br>
          店舗管理ページから「AI自動調査」「年間48本企画生成」「個別企画AI修正」を実行すると、OpenAIレスポンスの <code>usage</code>（実測値）が自動記録されます。<br>
          <span style="font-size: 11.5px; color: #64748b;">※推定値との混同を防ぐため、計測機能導入前に生成された過去データには仮の金額を表示しません。</span>
        </div>
      `;
    }

    const totals = shop.totals || {};
    const annual = shop.annual_48_cost || {};
    const avgPlan = shop.avg_cost_per_plan || {};
    const models = Object.entries(shop.by_model || {});
    const stages = Object.entries(shop.by_stage || {});
    const recent = Array.isArray(shop.recent_events) ? shop.recent_events : [];

    const basisBadge = annual.measurement_type === "actual"
      ? `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#166534;font-size:11px;font-weight:700;">✔ OpenAI API 実測値 (${fmtInt(totals.actual_measured_count)}件)</span>`
      : `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;">⚠ 未計測あり (${fmtInt(totals.unmeasured_count)}件)</span>`;

    const modelRows = models.map(([modelName, b]) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;font-family:monospace;">${esc(modelName)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(b.call_count)}回</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(b.uncached_input_tokens)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(b.cached_input_tokens)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(b.output_tokens)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${b.reasoning_measured_count > 0 ? fmtInt(b.reasoning_tokens) : "—"}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtUsd(b.web_search_usd)} (${fmtInt(b.web_search_calls)}回)</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:800;color:#0f172a;">${fmtJpy(b.total_jpy)}<div style="font-size:11px;color:#64748b;font-weight:400;">${fmtUsd(b.total_usd)}</div></td>
      </tr>
    `).join("");

    const stageRows = stages.map(([stageKey, b]) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${esc(b.label || stageKey)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(b.call_count)}回 <span style="font-size:11px;color:#64748b;">(再試行:${fmtInt(b.retry_call_count)})</span></td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtMs(b.avg_duration_ms)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;color:${b.error_rate_pct > 0 ? "#dc2626" : "#15803d"};font-weight:700;">${b.error_rate_pct.toFixed(1)}%</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(b.web_search_calls)}回 (${fmtUsd(b.web_search_usd)})</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:800;">${fmtJpy(b.total_jpy)}<div style="font-size:11px;color:#64748b;font-weight:400;">${fmtUsd(b.total_usd)}</div></td>
      </tr>
    `).join("");

    const recentRows = recent.slice(0, 20).map((ev) => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;white-space:nowrap;">${esc((ev.recorded_at || "").replace("T", " ").slice(0, 19))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;">${esc(ev.stage)}${ev.plan_no ? ` #${ev.plan_no}` : ""}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;font-family:monospace;">${esc(ev.model)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;font-family:monospace;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(ev.request_id || "")}">${esc(ev.request_id || "—")}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;text-align:right;">${fmtInt(ev.uncached_input_tokens)} / <span style="color:#0369a1;">${fmtInt(ev.cached_input_tokens)}</span></td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;text-align:right;">${fmtInt(ev.output_tokens)}${ev.reasoning_tokens !== null && ev.reasoning_tokens !== undefined ? ` (推論:${fmtInt(ev.reasoning_tokens)})` : ""}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;text-align:right;">${fmtMs(ev.duration_ms)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;text-align:center;">${ev.success ? `<span style="color:#15803d;font-weight:700;">OK(${ev.http_status})</span>` : `<span style="color:#dc2626;font-weight:700;">ERR(${ev.http_status})</span>`}${ev.retry_count > 0 ? ` R${ev.retry_count}` : ""}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:11px;text-align:right;font-weight:700;">${fmtJpy(ev.cost?.total_jpy)}</td>
      </tr>
    `).join("");

    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <div style="font-size:15px;font-weight:800;color:#0f172a;">
          🏪 ${esc(shop.shop_id)} ${esc(shop.shop_name || "(名称未設定)")}（${esc(shop.year)}年度）
        </div>
        <div>${basisBadge} ${totals.unmeasured_count > 0 ? `<span style="font-size:11px;color:#b45309;margin-left:6px;">※usage未取得 ${fmtInt(totals.unmeasured_count)}件</span>` : ""}</div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:16px;">
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;">
          <div style="font-size:11px;color:#166534;font-weight:700;">年間48本 生成費用（実測）</div>
          <div style="font-size:22px;font-weight:800;color:#14532d;">${fmtJpy(annual.total_jpy)}</div>
          <div style="font-size:11px;color:#475569;">${fmtUsd(annual.total_usd)}（トークン:${fmtUsd(annual.token_usd)} / 検索:${fmtUsd(annual.web_search_usd)}）</div>
        </div>
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px;">
          <div style="font-size:11px;color:#1e40af;font-weight:700;">企画1本当たり平均費用</div>
          <div style="font-size:22px;font-weight:800;color:#1d4ed8;">${avgPlan.jpy !== null ? fmtJpy(avgPlan.jpy) : "—"}</div>
          <div style="font-size:11px;color:#475569;">${avgPlan.usd !== null ? fmtUsd(avgPlan.usd) : "生成企画0本"}（対象:${fmtInt(avgPlan.basis_plan_count)}本）</div>
        </div>
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
          <div style="font-size:11px;color:#334155;font-weight:700;">API呼び出し回数</div>
          <div style="font-size:22px;font-weight:800;color:#0f172a;">${fmtInt(totals.call_count)} 回</div>
          <div style="font-size:11px;color:#475569;">成功:${fmtInt(totals.success_count)} / 失敗:${fmtInt(totals.error_count)} / 再試行:${fmtInt(totals.retry_call_count)}</div>
        </div>
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px;">
          <div style="font-size:11px;color:#334155;font-weight:700;">平均処理時間</div>
          <div style="font-size:20px;font-weight:800;color:#0f172a;">${fmtMs(totals.avg_duration_ms)}</div>
          <div style="font-size:11px;color:#475569;">全工程平均</div>
        </div>
        <div style="background:${totals.error_rate_pct > 0 ? "#fef2f2" : "#f8fafc"};border:1px solid ${totals.error_rate_pct > 0 ? "#fecaca" : "#cbd5e1"};border-radius:8px;padding:12px;">
          <div style="font-size:11px;color:${totals.error_rate_pct > 0 ? "#991b1b" : "#334155"};font-weight:700;">エラー率</div>
          <div style="font-size:22px;font-weight:800;color:${totals.error_rate_pct > 0 ? "#dc2626" : "#15803d"};">${Number(totals.error_rate_pct || 0).toFixed(2)}%</div>
          <div style="font-size:11px;color:#475569;">全APIリクエスト基準</div>
        </div>
      </div>

      <h4 style="font-size:13px;font-weight:800;color:#1e293b;margin:14px 0 6px;">📦 モデル別の利用料金・トークン内訳</h4>
      <div style="overflow-x:auto;margin-bottom:16px;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff;">
          <thead>
            <tr style="background:#f1f5f9;color:#334155;">
              <th style="padding:8px;text-align:left;">モデル名</th>
              <th style="padding:8px;text-align:right;">呼出回数</th>
              <th style="padding:8px;text-align:right;">通常入力tok</th>
              <th style="padding:8px;text-align:right;">キャッシュ入力tok</th>
              <th style="padding:8px;text-align:right;">出力tok</th>
              <th style="padding:8px;text-align:right;">推論tok</th>
              <th style="padding:8px;text-align:right;">Web検索ツール料</th>
              <th style="padding:8px;text-align:right;">合計料金</th>
            </tr>
          </thead>
          <tbody>${modelRows || `<tr><td colspan="8" style="padding:10px;text-align:center;color:#94a3b8;">データなし</td></tr>`}</tbody>
        </table>
      </div>

      <h4 style="font-size:13px;font-weight:800;color:#1e293b;margin:14px 0 6px;">⚙️ 工程別の利用料金・処理時間・エラー率</h4>
      <div style="overflow-x:auto;margin-bottom:16px;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff;">
          <thead>
            <tr style="background:#f1f5f9;color:#334155;">
              <th style="padding:8px;text-align:left;">処理工程</th>
              <th style="padding:8px;text-align:right;">呼出回数</th>
              <th style="padding:8px;text-align:right;">平均処理時間</th>
              <th style="padding:8px;text-align:right;">エラー率</th>
              <th style="padding:8px;text-align:right;">Web検索ツール</th>
              <th style="padding:8px;text-align:right;">合計料金</th>
            </tr>
          </thead>
          <tbody>${stageRows || `<tr><td colspan="6" style="padding:10px;text-align:center;color:#94a3b8;">データなし</td></tr>`}</tbody>
        </table>
      </div>

      <details style="margin-top:8px;">
        <summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:#334155;">🧾 直近APIリクエスト明細（最新${Math.min(recent.length, 20)}件 / 実測ログ）</summary>
        <div style="overflow-x:auto;margin-top:8px;">
          <table style="width:100%;border-collapse:collapse;background:#fff;">
            <thead>
              <tr style="background:#f8fafc;color:#475569;font-size:11px;">
                <th style="padding:6px 8px;text-align:left;">記録日時 (UTC)</th>
                <th style="padding:6px 8px;text-align:left;">工程</th>
                <th style="padding:6px 8px;text-align:left;">モデル</th>
                <th style="padding:6px 8px;text-align:left;">リクエストID</th>
                <th style="padding:6px 8px;text-align:right;">通常 / キャッシュ入力</th>
                <th style="padding:6px 8px;text-align:right;">出力 (推論)</th>
                <th style="padding:6px 8px;text-align:right;">処理時間</th>
                <th style="padding:6px 8px;text-align:center;">結果</th>
                <th style="padding:6px 8px;text-align:right;">料金</th>
              </tr>
            </thead>
            <tbody>${recentRows}</tbody>
          </table>
        </div>
      </details>
    `;
  }

  function render() {
    const root = document.getElementById("admin-ai-usage-panel");
    if (!root) return;

    const shops = Array.isArray(state.data?.shops) ? state.data.shops : [];
    const selectedShop = getSelectedShop();
    const rate = state.data?.usd_jpy_rate || 150;

    const shopOptions = shops.map((s) => {
      const k = `${s.shop_id}:${s.year}`;
      return `<option value="${esc(k)}" ${k === state.selectedShopKey ? "selected" : ""}>${esc(s.shop_id)} ${esc(s.shop_name || "(名称未設定)")} (${esc(s.year)}年 / ${fmtJpy(s.totals?.total_jpy)})</option>`;
    }).join("");

    const allShopsSummaryRows = shops.map((s) => {
      const k = `${s.shop_id}:${s.year}`;
      const active = k === state.selectedShopKey;
      return `
        <tr data-ai-shop-key="${esc(k)}" style="cursor:pointer;background:${active ? "#eff6ff" : "#fff"};">
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${esc(s.shop_id)} ${esc(s.shop_name || "")}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${esc(s.year)}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${fmtJpy(s.annual_48_cost?.total_jpy)}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${s.avg_cost_per_plan?.jpy !== null ? fmtJpy(s.avg_cost_per_plan?.jpy) : "—"}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtInt(s.totals?.call_count)}回</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${fmtMs(s.totals?.avg_duration_ms)}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;color:${(s.totals?.error_rate_pct || 0) > 0 ? "#dc2626" : "#15803d"};font-weight:700;">${Number(s.totals?.error_rate_pct || 0).toFixed(1)}%</td>
        </tr>
      `;
    }).join("");

    root.innerHTML = `
      <div class="card-panel" style="border-left: 4px solid #6366f1;">
        <div class="card-panel-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <div class="card-panel-title">🤖 OpenAI API 利用実績・店舗別コスト監視（実測値）</div>
            <div style="font-size:11.5px;color:#64748b;margin-top:2px;">
              OpenAI Responses API の実レスポンス <code>usage</code> に基づく実測集計（為替換算: $1=${esc(rate)}円 / キャッシュ入力・Web検索ツール料を分離計算）
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select id="ai-usage-year-select" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;">
              <option value="" ${state.year === "" ? "selected" : ""}>全年度</option>
              <option value="2026" ${state.year === "2026" ? "selected" : ""}>2026年度</option>
              <option value="2025" ${state.year === "2025" ? "selected" : ""}>2025年度</option>
              <option value="2027" ${state.year === "2027" ? "selected" : ""}>2027年度</option>
            </select>
            ${shops.length > 0 ? `
              <select id="ai-usage-shop-select" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;max-width:280px;">
                ${shopOptions}
              </select>
            ` : ""}
            <button type="button" id="btn-reload-ai-usage" class="btn btn-sm btn-primary" ${state.loading ? "disabled" : ""}>
              ${state.loading ? "読込中..." : "🔄 実測データを更新"}
            </button>
          </div>
        </div>

        ${state.error ? `<div style="margin:10px 0;padding:10px 12px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;color:#b91c1c;font-size:12.5px;">⚠️ ${esc(state.error)}</div>` : ""}

        ${shops.length > 1 ? `
          <div style="margin-bottom:16px;overflow-x:auto;">
            <div style="font-size:12px;font-weight:700;color:#475569;margin-bottom:6px;">店舗別サマリー一覧（クリックで詳細切替）</div>
            <table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff;">
              <thead>
                <tr style="background:#f1f5f9;color:#334155;">
                  <th style="padding:7px 8px;text-align:left;">店舗</th>
                  <th style="padding:7px 8px;text-align:center;">年度</th>
                  <th style="padding:7px 8px;text-align:right;">年間48本生成費用</th>
                  <th style="padding:7px 8px;text-align:right;">1本平均費用</th>
                  <th style="padding:7px 8px;text-align:right;">API呼出回数</th>
                  <th style="padding:7px 8px;text-align:right;">平均処理時間</th>
                  <th style="padding:7px 8px;text-align:right;">エラー率</th>
                </tr>
              </thead>
              <tbody>${allShopsSummaryRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${renderShopDetail(selectedShop)}
      </div>
    `;

    const reloadBtn = document.getElementById("btn-reload-ai-usage");
    if (reloadBtn) reloadBtn.addEventListener("click", fetchAiUsageSummary);

    const yearSelect = document.getElementById("ai-usage-year-select");
    if (yearSelect) {
      yearSelect.addEventListener("change", (e) => {
        state.year = e.target.value;
        fetchAiUsageSummary();
      });
    }

    const shopSelect = document.getElementById("ai-usage-shop-select");
    if (shopSelect) {
      shopSelect.addEventListener("change", (e) => {
        state.selectedShopKey = e.target.value;
        render();
      });
    }

    root.querySelectorAll("tr[data-ai-shop-key]").forEach((tr) => {
      tr.addEventListener("click", () => {
        state.selectedShopKey = tr.getAttribute("data-ai-shop-key") || "";
        render();
      });
    });
  }

  function init() {
    render();
    // 「AI利用実績・コスト監視」タブが開かれたら自動で最新データを取得
    document.addEventListener("click", (e) => {
      const tabBtn = e.target.closest?.('.nav-item[data-tab="ai-usage"]');
      if (tabBtn && !state.loadedOnce && !state.loading) {
        fetchAiUsageSummary();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
