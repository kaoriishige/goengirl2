(function () {
  "use strict";

  const API_URL = "/.netlify/functions/sns-strategy";
  const EXCLUDED_SHOPS = new Set(["C005", "C006"]);

  const state = {
    shopId: "C007",
    year: String(new Date().getFullYear()),
    loading: false,
    runningAction: "",
    loadedOnce: false,
    error: "",
    message: "",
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

  function fmtDt(iso) {
    if (!iso) return "未実行";
    return String(iso).replace("T", " ").slice(0, 16) + " UTC";
  }

  function fmtJpy(val) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return "—";
    const n = Number(val);
    return "¥" + (n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString("ja-JP"));
  }

  function getAvailableShops() {
    const raw = (typeof window.store !== "undefined" && Array.isArray(window.store?.data?.companies))
      ? window.store.data.companies
      : [];
    const list = [];
    const seen = new Set();
    for (const c of raw) {
      const id = String(c?.id || "").trim().toUpperCase();
      if (!id || EXCLUDED_SHOPS.has(id) || seen.has(id)) continue;
      seen.add(id);
      list.push({ id, name: c?.name || c?.storeName || id });
    }
    if (!seen.has("C007")) list.unshift({ id: "C007", name: "のんのん屋" });
    if (!seen.has("C001")) list.push({ id: "C001", name: "那須ミッドシティホテル" });
    return list;
  }

  async function buildAuthHeaders() {
    const headers = { Accept: "application/json", "Content-Type": "application/json" };
    try {
      const auth = window.GoenFirebase?.auth || window.firebase?.auth?.();
      if (auth?.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
    } catch (_) {}
    return headers;
  }

  async function loadShopStrategy() {
    state.loading = true;
    state.error = "";
    render();
    try {
      const headers = await buildAuthHeaders();
      const qs = new URLSearchParams({ shopId: state.shopId, year: state.year });
      const res = await fetch(`${API_URL}?${qs.toString()}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      state.data = json;
      state.loadedOnce = true;
    } catch (err) {
      state.error = String(err?.message || "データの読み込みに失敗しました。");
    } finally {
      state.loading = false;
      render();
    }
  }

  async function runAction(action, extraPayload = {}) {
    state.runningAction = action;
    state.error = "";
    state.message = "";
    render();
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch(API_URL, {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({
          action,
          shopId: state.shopId,
          year: Number(state.year),
          ...extraPayload
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      state.message = `✅ ${action} を完了しました。`;
      await loadShopStrategy();
    } catch (err) {
      state.error = String(err?.message || "実行に失敗しました。");
      render();
    } finally {
      state.runningAction = "";
      render();
    }
  }

  function renderSources(sources) {
    const list = Array.isArray(sources) ? sources : [];
    if (list.length === 0) return `<div style="font-size:11.5px;color:#94a3b8;">出典URLなし</div>`;
    return `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">${list.slice(0, 6).map((s) =>
      `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;padding:2px 8px;background:#f1f5f9;border-radius:999px;color:#0369a1;text-decoration:none;">🔗 ${esc(s.title || s.url.slice(0, 36))} (${esc(s.confidence || "medium")})</a>`
    ).join("")}</div>`;
  }

  function render() {
    const root = document.getElementById("admin-sns-strategy-panel");
    if (!root) return;

    const shops = getAvailableShops();
    const d = state.data || {};
    const last = d.last_executed || {};
    const cross = d.cross_web_research;
    const market = d.market_research;
    const comp = d.competitor_research;
    const audit = d.sns_audit;
    const strat = d.strategy;
    const preview = d.preview_plan;
    const posts = d.post_metrics?.records || [];
    const opt = d.optimization;
    const missing = Array.isArray(d.missing_or_unavailable) ? d.missing_or_unavailable : [];
    const aiCost = d.ai_usage;

    const busy = state.loading || Boolean(state.runningAction);

    root.innerHTML = `
      <div class="card-panel" style="border-left:4px solid #0ea5e9;">
        <div class="card-panel-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <div class="card-panel-title">🎯 GoenGirl 店舗別 SNS戦略・調査・改善システム</div>
            <div style="font-size:11.5px;color:#64748b;margin-top:2px;">
              店舗側の追加作業ゼロ・運営側公開情報＆APIのみで市場調査→競合調査→SNS診断→戦略→48本品質検証→効果測定を継続運用（※C005・C006は対象外 / 既存48本は保護）
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <select id="sns-strat-shop" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;">
              ${shops.map((s) => `<option value="${esc(s.id)}" ${s.id === state.shopId ? "selected" : ""}>${esc(s.id)} ${esc(s.name)}</option>`).join("")}
            </select>
            <select id="sns-strat-year" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;">
              <option value="2026" ${state.year === "2026" ? "selected" : ""}>2026年度</option>
              <option value="2027" ${state.year === "2027" ? "selected" : ""}>2027年度</option>
            </select>
            <button type="button" id="sns-strat-reload" class="btn btn-sm btn-secondary" ${busy ? "disabled" : ""}>🔄 再読込</button>
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 14px;">
          <button type="button" class="btn btn-sm btn-primary" data-sns-action="run_cross_web_research" ${busy ? "disabled" : ""}>⓪ 横断Webリサーチ（14媒体・A〜E分類）</button>
          <button type="button" class="btn btn-sm btn-primary" data-sns-action="run_market_research" ${busy ? "disabled" : ""}>① 市場調査を実行</button>
          <button type="button" class="btn btn-sm btn-primary" data-sns-action="run_competitor_research" ${busy ? "disabled" : ""}>② 競合調査を実行</button>
          <button type="button" class="btn btn-sm btn-primary" data-sns-action="run_sns_audit" ${busy ? "disabled" : ""}>③ SNS診断を実行</button>
          <button type="button" class="btn btn-sm btn-primary" data-sns-action="run_strategy" ${busy ? "disabled" : ""}>④ 店舗別戦略を策定</button>
          <button type="button" class="btn btn-sm btn-primary" id="sns-generate-preview-48-btn" ${busy ? "disabled" : ""}>⑤ プレビュー年間48本を新規生成（既存48本保護）</button>
          <button type="button" class="btn btn-sm btn-secondary" data-sns-action="run_preview_plan_quality" ${busy ? "disabled" : ""}>⑤-b 不一致・重複を品質検証＆再生成</button>
          <button type="button" class="btn btn-sm btn-secondary" data-sns-action="sync_public_post_metrics" ${busy ? "disabled" : ""}>⑥ 投稿公開反応を同期</button>
          <button type="button" class="btn btn-sm btn-secondary" data-sns-action="run_optimization_loop" ${busy ? "disabled" : ""}>⑦ 効果測定・改善提案を生成</button>
        </div>

        ${state.runningAction ? `<div style="padding:8px 12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;font-size:12.5px;color:#1d4ed8;margin-bottom:10px;">⏳ 実行中: <code>${esc(state.runningAction)}</code> ...</div>` : ""}
        ${state.message ? `<div style="padding:8px 12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;font-size:12.5px;color:#166534;margin-bottom:10px;">${esc(state.message)}</div>` : ""}
        ${state.error ? `<div style="padding:8px 12px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;font-size:12.5px;color:#b91c1c;margin-bottom:10px;">⚠️ ${esc(state.error)}</div>` : ""}

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:16px;">
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;">
            <div style="font-size:11px;color:#64748b;">横断Webリサーチ 最終</div>
            <div style="font-size:12px;font-weight:700;">${esc(fmtDt(last.cross_research))}</div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;">
            <div style="font-size:11px;color:#64748b;">市場調査 最終実行</div>
            <div style="font-size:12px;font-weight:700;">${esc(fmtDt(last.market))}</div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;">
            <div style="font-size:11px;color:#64748b;">競合調査 最終実行</div>
            <div style="font-size:12px;font-weight:700;">${esc(fmtDt(last.competitors))}</div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;">
            <div style="font-size:11px;color:#64748b;">SNS診断 最終実行</div>
            <div style="font-size:12px;font-weight:700;">${esc(fmtDt(last.sns_audit))}</div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;">
            <div style="font-size:11px;color:#64748b;">店舗別戦略 最終策定</div>
            <div style="font-size:12px;font-weight:700;">${esc(fmtDt(last.strategy))}</div>
          </div>
          <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px;">
            <div style="font-size:11px;color:#166534;">AI利用料金（実測累計）</div>
            <div style="font-size:15px;font-weight:800;color:#14532d;">${aiCost ? fmtJpy(aiCost.totals?.total_jpy) : "—"}</div>
          </div>
        </div>

        <div style="margin-bottom:14px;border:1px solid #bae6fd;border-radius:8px;padding:12px;background:#f8fdff;">
          <h4 style="margin:0 0 8px;font-size:13.5px;color:#0369a1;">🌐 ⓪ 店舗情報の横断Webリサーチ（14媒体・A〜E分類・転載重複排除・業種別自動反映）</h4>
          ${cross ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:11.5px;">
              <span style="padding:2px 8px;background:#dcfce7;color:#166534;border-radius:999px;font-weight:700;">A:店舗発信 ${cross.evidence_summary?.counts_by_category?.A_store_owned ?? 0}</span>
              <span style="padding:2px 8px;background:#dbeafe;color:#1e40af;border-radius:999px;font-weight:700;">B:公的・自治体 ${cross.evidence_summary?.counts_by_category?.B_public_official ?? 0}</span>
              <span style="padding:2px 8px;background:#e0e7ff;color:#3730a3;border-radius:999px;font-weight:700;">C:第三者メディア ${cross.evidence_summary?.counts_by_category?.C_third_party_media ?? 0}</span>
              <span style="padding:2px 8px;background:#fef3c7;color:#92400e;border-radius:999px;font-weight:700;">D:口コミ ${cross.evidence_summary?.counts_by_category?.D_user_reviews ?? 0}</span>
              <span style="padding:2px 8px;background:#f1f5f9;color:#475569;border-radius:999px;font-weight:700;">E:AI仮説(事実除外) ${cross.evidence_summary?.counts_by_category?.E_ai_hypotheses ?? 0}</span>
            </div>
            <div style="font-size:12px;margin-bottom:8px;">
              <strong>業種別自動反映（${esc(cross.autofill?.industry || "")}・A〜D確認情報のみ）:</strong>
              ${Object.values(cross.autofill?.industry_specific_fields || {}).map((f) => `<div style="margin-top:2px;">・<strong>${esc(f.label)}</strong>: ${esc(f.value || "未確認")}</div>`).join("")}
            </div>
            <details style="margin-top:6px;">
              <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#0f172a;">📑 取得情報明細（独立証拠 ${(cross.findings || []).length}件）＆ 調査済み14媒体・検索クエリ</summary>
              <ul style="margin:6px 0;padding-left:18px;font-size:11.5px;">
                ${(cross.findings || []).map((f) => `<li><strong>[${esc(f.source_category)}/${esc(f.fact_type)}/${esc(f.confidence)}]</strong> ${esc(f.content)} <span style="color:#64748b;">(${esc(f.source_name)}${f.syndicated_sources?.length ? ` ＋転載${f.syndicated_sources.length}件統合` : ""})</span> ${f.source_url ? `<a href="${esc(f.source_url)}" target="_blank" rel="noopener noreferrer">🔗出典</a>` : ""}</li>`).join("") || "<li>取得情報なし</li>"}
              </ul>
              <div style="font-size:11px;color:#64748b;margin-top:6px;"><strong>実行検索クエリ:</strong> ${esc((cross.executed_search_queries || []).join(" / "))}</div>
            </details>
          ` : `<div style="font-size:12px;color:#64748b;">未実行です。「⓪ 横断Webリサーチ（14媒体・A〜E分類）」から開始してください。公式HPやGoogleマップに情報がなくても14媒体を横断調査します。</div>`}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;">
          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
            <h4 style="margin:0 0 8px;font-size:13.5px;">① 市場・地域需要調査 ${market?.diff_from_previous?.has_previous ? `<span style="font-size:11px;color:#0369a1;">(前回差分あり)</span>` : ""}</h4>
            ${market ? `
              <div style="font-size:12.5px;margin-bottom:6px;">${esc(market.region_summary)}</div>
              <div style="font-size:11.5px;font-weight:700;color:#0f766e;">【調査事実】</div>
              <ul style="margin:4px 0 8px;padding-left:18px;font-size:12px;">
                ${(market.verified_facts?.regional_search_demand || []).slice(0, 4).map((x) => `<li><strong>${esc(x.keyword_or_topic)}</strong>: ${esc(x.evidence_summary)}</li>`).join("") || "<li>記録なし</li>"}
              </ul>
              <div style="font-size:11.5px;font-weight:700;color:#6366f1;">【AI分析・仮説】</div>
              <div style="font-size:12px;">${esc(market.ai_hypotheses?.opportunity_notes || "")}</div>
              ${renderSources(market.sources)}
            ` : `<div style="font-size:12px;color:#94a3b8;">未実行です。「① 市場調査を実行」から開始してください。</div>`}
          </div>

          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
            <h4 style="margin:0 0 8px;font-size:13.5px;">② 競合調査</h4>
            ${comp ? `
              <div style="font-size:12.5px;margin-bottom:6px;">${esc(comp.differentiation_summary)}</div>
              <ul style="margin:4px 0 8px;padding-left:18px;font-size:12px;">
                ${(comp.competitors || []).slice(0, 4).map((c) => `<li><strong>${esc(c.name)}</strong>（${esc(c.area)}）: ${esc(c.public_engagement_note)}</li>`).join("") || "<li>競合抽出なし</li>"}
              </ul>
              ${renderSources(comp.sources)}
            ` : `<div style="font-size:12px;color:#94a3b8;">未実行です。「② 競合調査を実行」から開始してください。</div>`}
          </div>

          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
            <h4 style="margin:0 0 8px;font-size:13.5px;">③ 店舗SNSアカウント診断</h4>
            ${audit ? `
              <div style="font-size:12px;margin-bottom:4px;"><strong>成熟度:</strong> ${esc(audit.account_maturity)} / <strong>一貫性:</strong> ${esc(audit.diagnosis?.theme_consistency?.score_label)}</div>
              <div style="font-size:12px;margin-bottom:6px;">${esc(audit.diagnosis?.account_direction)}</div>
              <div style="font-size:11.5px;font-weight:700;">改善点:</div>
              <ul style="margin:3px 0 6px;padding-left:18px;font-size:12px;">
                ${(audit.diagnosis?.improvement_points || []).slice(0, 4).map((p) => `<li>${esc(p)}</li>`).join("")}
              </ul>
              ${renderSources(audit.sources)}
            ` : `<div style="font-size:12px;color:#94a3b8;">未実行です。「③ SNS診断を実行」から開始してください。</div>`}
          </div>

          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
            <h4 style="margin:0 0 8px;font-size:13.5px;">④ 店舗別SNS戦略（月4本枠）</h4>
            ${strat ? `
              <div style="font-size:12px;margin-bottom:6px;"><strong>差別化:</strong> ${esc(strat.competitor_differentiation)}</div>
              <div style="font-size:11.5px;margin-bottom:6px;"><strong>必須反映キーワード:</strong> ${(strat.must_reflect_keywords || []).map((k) => `<span style="display:inline-block;background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;margin:2px;">${esc(k)}</span>`).join("")}</div>
              <ol style="margin:4px 0;padding-left:18px;font-size:12px;">
                ${(strat.monthly_slots || []).map((s) => `<li><strong>${esc(s.tag)}</strong>（${esc(s.audience)}）: ${esc(s.angle)}</li>`).join("")}
              </ol>
            ` : `<div style="font-size:12px;color:#94a3b8;">未策定です。「④ 店舗別戦略を策定」から開始してください。</div>`}
          </div>
        </div>

        <div style="margin-top:14px;border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
          <h4 style="margin:0 0 8px;font-size:13.5px;">⑤ 年間48本企画 品質検証＆プレビュー比較（既存48本は保護）</h4>
          ${d.legacy_plan_summary?.exists ? `
            <div style="font-size:12px;margin-bottom:6px;">
              既存年間企画: <strong>${esc(d.legacy_plan_summary.total_count)}本</strong> ／
              戦略枠一致: <strong>${esc(d.legacy_plan_summary.quality_report?.slot_match_count ?? "-")}本</strong> ／
              指摘件数: <strong>${esc(d.legacy_plan_summary.quality_report?.issue_plan_count ?? "-")}本</strong> ／
              固有キーワード反映: <strong>${esc(d.legacy_plan_summary.quality_report?.keyword_coverage?.covered_count ?? 0)} / ${esc(d.legacy_plan_summary.quality_report?.keyword_coverage?.total_keywords ?? 0)}語</strong>
            </div>
          ` : `<div style="font-size:12px;color:#94a3b8;">既存48本企画が未作成です。</div>`}
          ${preview ? `
            <div style="font-size:12px;padding:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;margin-bottom:8px;">
              プレビュー新48本（最終: ${esc(fmtDt(preview.executed_at))} / 生成済み <strong>${(preview.plans || []).length}本</strong>）:
              7項目戦略完備 <strong>${esc(preview.comparison_with_legacy?.after?.growth_strategy_7_complete_count ?? 0)} / ${(preview.plans || []).length}本</strong> ／
              戦略枠一致 <strong>${esc(preview.comparison_with_legacy?.after?.slot_match_count ?? 0)} / ${(preview.plans || []).length}本</strong> ／
              枠意味整合 <strong>${esc(preview.comparison_with_legacy?.after?.slot_semantic_match_count ?? 0)}本</strong> ／
              重複 <strong>${esc(preview.comparison_with_legacy?.after?.duplicate_count ?? 0)}件</strong> ／
              一般豆知識 <strong>${esc(preview.comparison_with_legacy?.after?.generic_bias_count ?? 0)}件</strong> ／
              固有キーワード反映 <strong>${esc(preview.comparison_with_legacy?.after?.keyword_coverage?.covered_count ?? 0)} / ${esc(preview.comparison_with_legacy?.after?.keyword_coverage?.total_keywords ?? 0)}語</strong>
            </div>
            <details>
              <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#0369a1;">📋 プレビュー新年間48本一覧・根拠URLを確認（${(preview.plans || []).length}本）</summary>
              <div style="overflow-x:auto;margin-top:8px;">
                <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                  <thead>
                    <tr style="background:#f1f5f9;">
                      <th style="padding:6px;text-align:left;">#</th>
                      <th style="padding:6px;text-align:left;">月</th>
                      <th style="padding:6px;text-align:left;">戦略枠</th>
                      <th style="padding:6px;text-align:left;">新企画タイトル・概要</th>
                      <th style="padding:6px;text-align:left;">根拠・出典URL</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(preview.plans || []).map((p) => `
                      <tr>
                        <td style="padding:6px;border-bottom:1px solid #e2e8f0;font-weight:700;">#${esc(p.plan_no)}</td>
                        <td style="padding:6px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${esc(p.month)}月</td>
                        <td style="padding:6px;border-bottom:1px solid #e2e8f0;">${esc(p.strategy_tag)}</td>
                        <td style="padding:6px;border-bottom:1px solid #e2e8f0;">
                          <div style="font-weight:700;color:#0f172a;">${esc(p.title)}</div>
                          <div style="color:#475569;margin-top:2px;">${esc(p.summary)}</div>
                          ${p.growth_strategy && Object.values(p.growth_strategy).some(Boolean) ? `
                            <details style="margin-top:4px;">
                              <summary style="cursor:pointer;color:#0369a1;font-weight:700;">📈 7項目戦略設計（推薦×来店）を見る</summary>
                              <div style="margin-top:4px;padding:6px 8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;line-height:1.5;">
                                <div><strong>1. 狙う視聴者:</strong> ${esc(p.growth_strategy.target_viewer || "—")}</div>
                                <div><strong>2. 狙う興味・関心:</strong> ${esc(p.growth_strategy.target_interest || "—")}</div>
                                <div><strong>3. SNSのAI評価根拠:</strong> ${esc(p.growth_strategy.ai_algorithm_basis || "—")}</div>
                                <div><strong>4. 視聴・保存・シェア要素:</strong> ${esc(p.growth_strategy.engagement_triggers || "—")}</div>
                                <div><strong>5. 店舗に興味を持たせる理由:</strong> ${esc(p.growth_strategy.store_interest_reason || "—")}</div>
                                <div><strong>6. 来店につなげる仕掛け:</strong> ${esc(p.growth_strategy.visit_conversion_mechanism || "—")}</div>
                                <div><strong>7. 投稿後に検証する指標:</strong> ${esc(p.growth_strategy.post_verification_metrics || "—")}</div>
                              </div>
                            </details>
                          ` : ""}
                        </td>
                        <td style="padding:6px;border-bottom:1px solid #e2e8f0;">
                          <div style="color:#475569;">${esc(p.evidence?.basis_summary || "—")}</div>
                          ${(p.evidence?.sources || []).slice(0, 2).map((s) => `<div><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" style="color:#0369a1;">🔗 ${esc(s.title || s.url.slice(0, 32))}</a></div>`).join("")}
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            </details>
          ` : ""}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;margin-top:14px;">
          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
            <h4 style="margin:0 0 8px;font-size:13.5px;">⑥ 投稿後の実績（${posts.length}件）</h4>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <input id="sns-post-plan-no" type="number" min="1" max="48" placeholder="企画# (1-48)" style="width:105px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;">
              <input id="sns-post-url" type="url" placeholder="https://www.instagram.com/reel/..." style="flex:1;min-width:180px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;">
              <input id="sns-post-likes" type="number" min="0" placeholder="いいね" style="width:80px;padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;">
              <button type="button" id="sns-post-save-btn" class="btn btn-sm btn-primary" ${busy ? "disabled" : ""}>記録</button>
            </div>
            ${posts.length > 0 ? `
              <ul style="margin:0;padding-left:18px;font-size:12px;">
                ${posts.slice(0, 8).map((p) => `<li>#${esc(p.plan_no)} (${esc(p.posted_at)}) いいね:${esc(p.metrics?.likes ?? "—")} / コメ:${esc(p.metrics?.comments ?? "—")} / 保存:${esc(p.metrics?.saves ?? "取得不可")} <a href="${esc(p.post_url)}" target="_blank">開く</a></li>`).join("")}
              </ul>
            ` : `<div style="font-size:12px;color:#94a3b8;">投稿実績はまだ記録されていません。</div>`}
          </div>

          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;background:#fff;">
            <h4 style="margin:0 0 8px;font-size:13.5px;">⑦ 改善提案・次回反映ループ</h4>
            ${opt ? `
              <div style="font-size:12px;margin-bottom:6px;">${esc(opt.insights?.summary)}</div>
              <ul style="margin:4px 0;padding-left:18px;font-size:12px;">
                ${(opt.next_cycle_recommendations?.strategy_adjustments || []).map((a) => `<li>${esc(a)}</li>`).join("")}
              </ul>
            ` : `<div style="font-size:12px;color:#94a3b8;">未実行です。</div>`}
          </div>
        </div>

        <details style="margin-top:12px;">
          <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#b45309;">⚠️ 情報取得失敗・未取得・代替調査項目（${missing.length}件）</summary>
          <ul style="margin:6px 0 0;padding-left:18px;font-size:12px;color:#475569;">
            ${missing.map((m) => `<li>[${esc(m.phase)} / ${esc(m.status)}] <strong>${esc(m.item)}</strong>: ${esc(m.reason)}</li>`).join("") || "<li>未取得項目はありません。</li>"}
          </ul>
        </details>
      </div>
    `;

    document.getElementById("sns-strat-shop")?.addEventListener("change", (e) => {
      state.shopId = e.target.value;
      loadShopStrategy();
    });
    document.getElementById("sns-strat-year")?.addEventListener("change", (e) => {
      state.year = e.target.value;
      loadShopStrategy();
    });
    document.getElementById("sns-strat-reload")?.addEventListener("click", loadShopStrategy);
    root.querySelectorAll("[data-sns-action]").forEach((btn) => {
      btn.addEventListener("click", () => runAction(btn.getAttribute("data-sns-action")));
    });
    document.getElementById("sns-generate-preview-48-btn")?.addEventListener("click", async () => {
      state.error = "";
      state.message = "";
      try {
        const headers = await buildAuthHeaders();
        for (let m = 1; m <= 12; m++) {
          state.runningAction = `generate_preview_month (${m}/12月)`;
          render();
          const res = await fetch(API_URL, {
            method: "POST",
            credentials: "same-origin",
            headers,
            body: JSON.stringify({
              action: "generate_preview_month",
              shopId: state.shopId,
              year: Number(state.year),
              month: m,
              reset_preview: m === 1
            })
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json.ok) throw new Error(json?.error || `${m}月生成エラー (HTTP ${res.status})`);
        }
        state.message = "✅ プレビュー領域へ年間48本の新企画を生成・比較保存しました（既存48本は変更されていません）。";
        await loadShopStrategy();
      } catch (err) {
        state.error = String(err?.message || "プレビュー年間48本生成に失敗しました。");
      } finally {
        state.runningAction = "";
        render();
      }
    });
    document.getElementById("sns-post-save-btn")?.addEventListener("click", () => {
      const planNo = Number(document.getElementById("sns-post-plan-no")?.value || 0);
      const postUrl = String(document.getElementById("sns-post-url")?.value || "").trim();
      const likesRaw = document.getElementById("sns-post-likes")?.value;
      runAction("record_post_metric", {
        plan_no: planNo,
        post_url: postUrl,
        metrics: { likes: likesRaw !== "" ? Number(likesRaw) : null },
        source_type: "public_fallback"
      });
    });
  }

  function init() {
    render();
    document.addEventListener("click", (e) => {
      const tabBtn = e.target.closest?.('.nav-item[data-tab="sns-strategy"]');
      if (tabBtn && !state.loadedOnce && !state.loading) {
        loadShopStrategy();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
