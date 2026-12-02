// ============================================================================
// ご縁ガール 通常店舗向けSNS自動企画エンジン v2 管理画面UI (Phase 5)
// ・Feature Flag (v2_status) が有効な環境でのみ自動描画（本番デフォルトOFF時は無影響）
// ・A:店舗情報管理 / B:SNS戦略管理 / C:年間48本・月間4本管理 /
//   D:オーナー希望入力・AIおまかせ / E:再企画・削除・履歴復元 / F:7段階進捗ステッパー
// ============================================================================
(function () {
  "use strict";

  const API_ENDPOINT = "/.netlify/functions/partner-annual-plans";

  const STATUS_LABELS = {
    unreviewed: { text: "未確認", bg: "#f1f5f9", color: "#334155" },
    adopted: { text: "採用済み", bg: "#dcfce7", color: "#166534" },
    in_production: { text: "制作中", bg: "#fef3c7", color: "#92400e" },
    produced: { text: "制作済み", bg: "#dbeafe", color: "#1e40af" },
    published: { text: "公開済み", bg: "#ede9fe", color: "#5b21b6" },
    deleted: { text: "空き枠(削除済)", bg: "#fee2e2", color: "#991b1b" },
    replan_draft: { text: "再企画案", bg: "#fce7f3", color: "#9d174d" }
  };

  const state = {
    enabled: false,
    loading: false,
    activeTab: "plans", // info | strategy | plans | requests | history
    year: new Date().getFullYear() + 1,
    monthFilter: "all",
    genreFilter: "all",
    selectedPlanIds: new Set(),
    dashboard: null,
    lastNotice: "",
    lastError: "",
    lastConflict: null,
    selectedComparePlanId: null
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolvePartnerToken() {
    try {
      const urlTok = new URLSearchParams(window.location.search).get("token");
      if (urlTok && String(urlTok).trim()) return String(urlTok).trim();

      const sessRaw = sessionStorage.getItem("goen_girl_partner_session");
      if (sessRaw) {
        try {
          const sess = JSON.parse(sessRaw);
          if (sess?.token && String(sess.token).trim()) return String(sess.token).trim();
        } catch (_) {}
      }

      const storeRef = window.partnerStore || (typeof partnerStore !== "undefined" ? partnerStore : null);
      const shop = storeRef?.getCurrentShop?.() || null;
      if (shop?.info?.token && String(shop.info.token).trim()) {
        return String(shop.info.token).trim();
      }

      const authTokV1 = localStorage.getItem("goen_partner_auth_token_v1");
      if (authTokV1 && String(authTokV1).trim()) return String(authTokV1).trim();

      const legacyTok = localStorage.getItem("goen_partner_token");
      if (legacyTok && String(legacyTok).trim()) return String(legacyTok).trim();
    } catch (_) {}
    return "";
  }

  function getAuthHeaders() {
    const token = resolvePartnerToken();
    const headers = { "Content-Type": "application/json" };
    if (token) headers["x-partner-token"] = token;
    const storeRef = window.partnerStore || (typeof partnerStore !== "undefined" ? partnerStore : null);
    const adminShopId =
      new URLSearchParams(window.location.search).get("shopId") ||
      storeRef?.currentShopId ||
      "";
    if (adminShopId) headers["x-admin-shop-id"] = adminShopId;
    return headers;
  }

  async function callV2(action, payload = {}) {
    const token = resolvePartnerToken();
    const res = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "same-origin",
      body: JSON.stringify({ action, year: state.year, ...(token ? { token } : {}), ...payload })
    });
    const data = await res.json().catch(() => ({ ok: false, message: "応答JSON解析失敗" }));
    return { status: res.status, data };
  }

  async function refreshDashboard() {
    state.loading = true;
    render();
    try {
      const r = await callV2("v2_dashboard");
      if (r.status === 200 && r.data?.ok) {
        state.dashboard = r.data;
        state.lastError = "";
      } else {
        state.lastError = r.data?.message || r.data?.error || "ダッシュボード取得に失敗しました。";
      }
    } catch (e) {
      state.lastError = e?.message || "通信エラーが発生しました。";
    } finally {
      state.loading = false;
      render();
    }
  }

  function renderStepper(progress) {
    const steps = progress?.steps || [];
    return `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        ${steps
          .map((s) => {
            const bg = s.done ? "#16a34a" : (s.step === progress.current_step ? "#0284c7" : "#e2e8f0");
            const color = s.done || s.step === progress.current_step ? "#fff" : "#475569";
            return `<div style="display:flex;align-items:center;gap:5px;padding:5px 10px;border-radius:999px;background:${bg};color:${color};font-size:11px;font-weight:700;">
              <span>${s.done ? "✓" : s.step}</span><span>${esc(s.label)}</span>
            </div>`;
          })
          .join("")}
      </div>
    `;
  }

  function renderInfoTab(d) {
    const p = d.profile || {};
    const cl = d.verification_checklist || {};
    const meta = p.field_meta || {};
    const fields = [
      ["store_name", "店舗・施設名"],
      ["address", "所在地（エリア）"],
      ["official_url", "公式ホームページURL"],
      ["google_maps_url", "GoogleマップURL"],
      ["sns_url", "SNS URL"],
      ["features", "店舗の特徴・強み"],
      ["main_products", "主力商品・体験・サービス"],
      ["price_range", "価格帯・利用案内"],
      ["target_customers", "ターゲット顧客"]
    ];

    return `
      <div style="display:grid;gap:12px;">
        <div style="padding:10px 12px;border-radius:8px;background:${cl.can_generate_immediately ? "#dcfce7" : "#fef3c7"};color:#1e293b;font-size:12px;font-weight:700;">
          店舗情報確認状態: <code>${esc(p.info_status || "draft")}</code> ／ ${esc(cl.guidance || "")}
        </div>
        ${(cl.missing_fields || []).length > 0 ? `
          <div style="padding:10px;border:1px solid #fca5a5;background:#fef2f2;border-radius:8px;font-size:12px;color:#991b1b;">
            <strong>不足項目（入力が必要）:</strong>
            <ul style="margin:6px 0 0 18px;">
              ${cl.missing_fields.map((f) => `<li><strong>${esc(f.label)}</strong>: ${esc(f.guide)}</li>`).join("")}
            </ul>
          </div>
        ` : ""}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;">
          ${fields
            .map(([key, label]) => {
              const fm = meta[key] || {};
              const st = fm.verification_status || "unverified";
              const badge =
                st === "verified"
                  ? `<span style="background:#dcfce7;color:#166534;padding:2px 6px;border-radius:999px;font-size:10px;">確認済</span>`
                  : st === "needs_input"
                  ? `<span style="background:#fee2e2;color:#991b1b;padding:2px 6px;border-radius:999px;font-size:10px;">不足</span>`
                  : `<span style="background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:999px;font-size:10px;">未確認</span>`;
              return `
                <div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;">
                  <label style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-bottom:4px;">
                    <span>${esc(label)}</span>${badge}
                  </label>
                  <input data-v2-profile-field="${esc(key)}" type="text" class="form-input" value="${esc(p[key] || "")}" style="width:100%;font-size:12px;">
                </div>
              `;
            })
            .join("")}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" id="v2-btn-save-profile" class="btn btn-secondary">店舗情報を保存（下書き）</button>
          <button type="button" id="v2-btn-confirm-all-info" class="btn btn-primary">入力済み項目をオーナー確認・承認する</button>
        </div>
      </div>
    `;
  }

  function renderStrategyTab(d) {
    const latest = d.latest_strategy;
    const approved = d.approved_strategy;
    const versions = d.strategy_index?.versions || [];
    const payload = latest?.payload || approved?.payload || {};
    const genres = payload.genres || [];

    return `
      <div style="display:grid;gap:12px;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:12px;">
            承認済み戦略: <strong>${approved ? `${esc(approved.strategy_version)}（承認済）` : "未承認（年間48本生成はブロック中）"}</strong>
            ${latest ? ` ／ 最新ドラフト: <strong>${esc(latest.strategy_version)} (${esc(latest.strategy_status)})</strong>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="v2-btn-create-strategy" class="btn btn-secondary">新しいSNS戦略ドラフトを生成</button>
            ${latest && latest.strategy_status === "draft" ? `<button type="button" id="v2-btn-submit-strategy" data-ver="${latest.version_number}" class="btn btn-secondary">確認依頼へ進める</button>` : ""}
            ${latest && latest.strategy_status === "pending_approval" ? `
              <button type="button" id="v2-btn-approve-strategy" data-ver="${latest.version_number}" class="btn btn-primary">このSNS戦略を承認する</button>
              <button type="button" id="v2-btn-reject-strategy" data-ver="${latest.version_number}" class="btn btn-secondary">差し戻す</button>
            ` : ""}
          </div>
        </div>
        ${latest ? `
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:12px;background:#fff;font-size:12px;">
            <div><strong>発信コンセプト:</strong> ${esc(payload.concept || "店舗の確定一次情報と地域性に基づく価値提供")}</div>
            <div style="margin-top:4px;"><strong>ターゲット顧客:</strong> ${esc(payload.target_audience || "商圏内の来店層＋広域検索層")}</div>
            <div style="margin-top:8px;"><strong>発信ジャンルと年間割合:</strong></div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
              ${genres.map((g) => `<span style="background:#e0f2fe;color:#0369a1;padding:4px 8px;border-radius:6px;font-weight:700;">${esc(g.genre_id)}: ${esc(g.name)} (${esc(g.ratio_percent)}%)</span>`).join("")}
            </div>
          </div>
        ` : `<div style="font-size:12px;color:#64748b;">まだv2 SNS戦略がありません。「新しいSNS戦略ドラフトを生成」から作成してください。</div>`}
        ${versions.length > 0 ? `
          <div style="font-size:11px;color:#475569;">
            <strong>戦略バージョン履歴:</strong> ${versions.map((v) => `${esc(v.strategy_version)}[${esc(v.strategy_status)}]`).join(" / ")}
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderRequestsTab(d) {
    const reqs = d.owner_requests || [];
    return `
      <div style="display:grid;gap:12px;">
        <div style="border:1px solid #bae6fd;background:#f0f9ff;border-radius:8px;padding:12px;">
          <div style="font-weight:800;font-size:13px;color:#0369a1;margin-bottom:8px;">企画の作り方（希望入力は任意・未入力でもAIおまかせ可能）</div>
          <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:8px;font-size:12px;">
            <label><input type="radio" name="v2-req-mode" value="owner_input" checked> オーナーの希望を入力する</label>
            <label><input type="radio" name="v2-req-mode" value="ai_omakase"> 希望を入力せずAIにおまかせする</label>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <select id="v2-req-scope" class="form-input" style="max-width:180px;font-size:12px;">
              <option value="annual">年間全体への希望</option>
              <option value="monthly">特定の月への希望</option>
              <option value="single">個別企画への希望</option>
            </select>
            <input id="v2-req-month" type="number" min="1" max="12" placeholder="対象月(1-12)" class="form-input" style="max-width:130px;font-size:12px;">
            <input id="v2-req-plan-id" type="text" placeholder="対象plan_id(個別時)" class="form-input" style="max-width:190px;font-size:12px;">
          </div>
          <textarea id="v2-req-text" rows="2" class="form-input" style="width:100%;font-size:12px;" placeholder="例：12月はクリスマス限定スイーツを紹介したい（空欄のままAIにおまかせも可能です）"></textarea>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" id="v2-btn-save-request" class="btn btn-primary">希望を保存＆競合・未確認事実をチェック</button>
            <button type="button" id="v2-btn-generate-omakase" class="btn btn-secondary" ${d.approved_strategy ? "" : "disabled"}>AIにおまかせで年間48本を生成</button>
          </div>
        </div>

        ${state.lastConflict ? `
          <div style="border:1.5px solid #f59e0b;background:#fffbeb;border-radius:8px;padding:10px;font-size:12px;">
            <strong>戦略競合レポート（レベル ${esc(state.lastConflict.conflict_level)}）:</strong> ${esc(state.lastConflict.message || "")}
            ${(state.lastConflict.options || []).length > 0 ? `
              <ul style="margin:6px 0 0 18px;">
                ${state.lastConflict.options.map((o) => `<li>${esc(o.label)}</li>`).join("")}
              </ul>
            ` : ""}
          </div>
        ` : ""}

        <div style="font-size:12px;">
          <strong>保存済みのオーナー希望（${reqs.length}件 / 優先順位: 個別 ＞ 月間 ＞ 年間）:</strong>
          ${reqs.length === 0 ? `<div style="color:#64748b;margin-top:4px;">保存された希望はありません（AIおまかせで生成できます）。</div>` : `
            <div style="display:grid;gap:8px;margin-top:6px;">
              ${reqs.map((r) => `
                <div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;background:#fff;">
                  <div><strong>[${esc(r.scope)}]</strong> (${esc(r.mode)}) ${esc(r.raw_text || "（未入力・AIおまかせ）")}</div>
                  ${(r.unverified_facts || []).length > 0 ? `
                    <div style="margin-top:6px;padding:6px;background:#fef2f2;border-radius:6px;color:#991b1b;">
                      <strong>未確認事実:</strong>
                      ${r.unverified_facts.map((f) => `<div>・${esc(f.value)}（${f.confirmed ? "確認済" : "要確認: " + esc(f.question)}）</div>`).join("")}
                      ${r.requires_fact_confirmation ? `<button type="button" class="btn btn-secondary v2-btn-confirm-facts" data-req-id="${esc(r.request_id)}" style="margin-top:4px;font-size:11px;">上記を確定事実として確認済みにする</button>` : ""}
                    </div>
                  ` : ""}
                </div>
              `).join("")}
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderPlansTab(d) {
    const planDoc = d.plan;
    const plans = planDoc?.plans || [];
    const canGenerate = Boolean(d.approved_strategy && d.verification_checklist?.can_generate_immediately);

    const filtered = plans.filter((p) => {
      if (state.monthFilter !== "all" && Number(p.month) !== Number(state.monthFilter)) return false;
      if (state.genreFilter !== "all" && String(p.genre_id || "") !== state.genreFilter) return false;
      return true;
    });

    const compareItem = state.selectedComparePlanId
      ? plans.find((p) => p.plan_id === state.selectedComparePlanId && p.replan_draft)
      : plans.find((p) => p.replan_draft);

    const genres = Array.from(new Set(plans.map((p) => p.genre_id).filter(Boolean)));

    return `
      <div style="display:grid;gap:12px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="v2-filter-month" class="form-input" style="max-width:130px;font-size:12px;">
              <option value="all">全12ヶ月 (48本)</option>
              ${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${String(state.monthFilter) === String(i + 1) ? "selected" : ""}>${i + 1}月 (4本)</option>`).join("")}
            </select>
            <select id="v2-filter-genre" class="form-input" style="max-width:150px;font-size:12px;">
              <option value="all">全ジャンル</option>
              ${genres.map((g) => `<option value="${esc(g)}" ${state.genreFilter === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
            </select>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" id="v2-btn-gen-annual" class="btn btn-primary" ${canGenerate ? "" : "disabled"}>年間48本を生成</button>
            ${plans.length === 48 ? `
              <button type="button" id="v2-btn-replan-annual" class="btn btn-secondary">年間48本を再企画（保護維持）</button>
              ${state.monthFilter !== "all" ? `
                <button type="button" id="v2-btn-replan-month-all" class="btn btn-secondary">${esc(state.monthFilter)}月4本を再企画</button>
                <button type="button" id="v2-btn-replan-month-sel" class="btn btn-secondary">選択企画のみ再企画</button>
              ` : ""}
            ` : ""}
          </div>
        </div>

        ${!canGenerate ? `<div style="font-size:11px;color:#b45309;background:#fffbeb;padding:8px;border-radius:6px;">※年間48本生成には「店舗情報の確認完了」と「SNS戦略の承認」が必要です。</div>` : ""}

        ${compareItem ? `
          <div style="border:2px solid #0284c7;border-radius:10px;padding:12px;background:#f0f9ff;">
            <div style="font-weight:800;font-size:13px;color:#0369a1;margin-bottom:8px;">新旧企画の比較（#${esc(compareItem.plan_no)} / ${esc(compareItem.month)}月）</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12px;">
              <div style="background:#fff;padding:8px;border-radius:6px;border:1px solid #cbd5e1;">
                <div style="font-weight:700;color:#475569;">現行企画</div>
                <div>${esc(compareItem.title)}</div>
              </div>
              <div style="background:#fff;padding:8px;border-radius:6px;border:1px solid #38bdf8;">
                <div style="font-weight:700;color:#0284c7;">新しい再企画案</div>
                <div>${esc(compareItem.replan_draft.title)}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;margin-top:8px;">
              <button type="button" class="btn btn-primary v2-btn-adopt" data-plan-id="${esc(compareItem.plan_id)}">この案を採用して差し替える（採用済み）</button>
              <button type="button" class="btn btn-secondary v2-btn-reject" data-plan-id="${esc(compareItem.plan_id)}">採用せず差し戻す（現行維持）</button>
            </div>
          </div>
        ` : ""}

        <div style="display:grid;gap:8px;max-height:420px;overflow:auto;">
          ${filtered.length === 0 ? `<div style="font-size:12px;color:#64748b;">表示できる企画がありません。</div>` : filtered.map((p) => {
            const st = STATUS_LABELS[p.plan_status] || STATUS_LABELS.unreviewed;
            const lockedProd = p.plan_status === "produced" || p.plan_status === "published";
            return `
              <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px;background:#fff;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;">
                <div style="flex:1;min-width:220px;">
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:11px;margin-bottom:4px;">
                    <input type="checkbox" class="v2-chk-plan" data-plan-id="${esc(p.plan_id)}" ${state.selectedPlanIds.has(p.plan_id) ? "checked" : ""}>
                    <strong>#${esc(p.plan_no)} (${esc(p.month)}月第${esc(p.slot_in_month)}週)</strong>
                    <span style="background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:999px;">${esc(p.genre_id || "-")}</span>
                    <span style="background:${st.bg};color:${st.color};padding:2px 6px;border-radius:999px;font-weight:700;">${esc(st.text)}</span>
                    ${p.is_protected ? `<span style="background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:999px;">🔒保護</span>` : ""}
                    ${p.replan_draft ? `<span style="background:#fce7f3;color:#9d174d;padding:2px 6px;border-radius:999px;font-weight:700;">再企画案あり</span>` : ""}
                  </div>
                  <div style="font-size:13px;font-weight:700;color:#0f172a;">${esc(p.title)}</div>
                  <details class="v2-plan-detail" data-plan-id="${esc(p.plan_id)}" style="margin-top:6px;font-size:12px;color:#334155;">
                    <summary style="cursor:pointer;color:#0369a1;font-weight:700;user-select:none;">企画詳細を表示（目的・40秒構成・画像4枚・セリフ等）</summary>
                    <div style="margin-top:8px;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;display:grid;gap:6px;line-height:1.55;">
                      <div><strong>目的:</strong> ${esc(p.purpose || "-")}</div>
                      <div><strong>ターゲット:</strong> ${esc(p.target_audience || "-")}</div>
                      <div><strong>店舗の強み連携:</strong> ${esc(p.store_strength_link || "-")}</div>
                      ${p.summary ? `<div><strong>企画概要:</strong> ${esc(p.summary)}</div>` : ""}
                      <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:#475569;">
                        <span><strong>主役テーマ:</strong> ${esc(p.primary_subject || "-")}</span>
                        <span><strong>切り口:</strong> ${esc(p.angle_type || "-")}</span>
                        <span><strong>視聴者価値:</strong> ${esc(p.viewer_value || "-")}</span>
                        <span><strong>期待行動:</strong> ${esc(p.desired_action || "-")}</span>
                      </div>
                      <div><strong>40秒構成:</strong> ${esc(p.story_40s || "-")}</div>
                      <div>
                        <strong>画像4枚指示:</strong>
                        <ol style="margin:4px 0 0 18px;padding:0;">
                          ${(Array.isArray(p.images) && p.images.length > 0 ? p.images : ["-", "-", "-", "-"]).map((img) => `<li>${esc(img)}</li>`).join("")}
                        </ol>
                      </div>
                      ${p.required_materials ? `<div><strong>必要素材:</strong> ${esc(p.required_materials)}</div>` : ""}
                      <div><strong>ナレーション:</strong> ${esc(p.narration || "-")}</div>
                      <div><strong>字幕:</strong> ${esc(p.subtitles || "-")}</div>
                      <div><strong>キャプション:</strong> ${esc(p.caption || "-")}</div>
                      <div><strong>ハッシュタグ:</strong> ${esc(p.hashtags || "-")}</div>
                    </div>
                  </details>
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-secondary v2-btn-protect" data-plan-id="${esc(p.plan_id)}" data-next="${p.is_protected ? "0" : "1"}" style="font-size:11px;padding:4px 8px;">${p.is_protected ? "保護解除" : "保護する"}</button>
                  <button type="button" class="btn btn-secondary v2-btn-replan-one" data-plan-id="${esc(p.plan_id)}" ${lockedProd ? "disabled" : ""} style="font-size:11px;padding:4px 8px;">1本再企画</button>
                  <button type="button" class="btn btn-secondary v2-btn-delete-one" data-plan-id="${esc(p.plan_id)}" ${lockedProd ? "disabled" : ""} style="font-size:11px;padding:4px 8px;">論理削除</button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function renderHistoryTab(d) {
    const entries = (d.history_entries || []).slice().reverse();
    return `
      <div style="display:grid;gap:8px;max-height:420px;overflow:auto;">
        ${entries.length === 0 ? `<div style="font-size:12px;color:#64748b;">変更履歴はまだありません。</div>` : entries.map((e) => `
          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:9px;background:#fff;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;">
            <div>
              <strong>[${esc(e.event_type)}]</strong> 対象: <code>${esc(e.plan_id || "-")}</code> ／ 操作者: ${esc(e.changed_by || "-")} ／ 日時: ${esc(e.changed_at || "-")}
              ${e.reason ? `<div style="color:#475569;margin-top:2px;">理由: ${esc(e.reason)}</div>` : ""}
            </div>
            ${e.before_snapshot ? `<button type="button" class="btn btn-secondary v2-btn-restore" data-hist-id="${esc(e.history_id)}" style="font-size:11px;padding:4px 8px;">この状態へ復元</button>` : ""}
          </div>
        `).join("")}
      </div>
    `;
  }

  function render() {
    const root = document.getElementById("sns-engine-v2-root");
    if (!root) return;
    if (!state.enabled) {
      root.innerHTML = "";
      return;
    }

    const d = state.dashboard || {};
    const tabs = [
      ["info", "A. 店舗情報確認"],
      ["strategy", "B. SNS戦略承認"],
      ["plans", "C/E. 年間48本・再企画"],
      ["requests", "D. 希望入力・おまかせ"],
      ["history", "E. 変更履歴・復元"]
    ];

    root.innerHTML = `
      <section style="margin:18px 0 24px;border:2px solid #0284c7;border-radius:14px;padding:16px;background:#ffffff;box-shadow:0 4px 16px rgba(2,132,199,0.08);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <h3 style="margin:0;font-size:16px;font-weight:800;color:#0c4a6e;">🚀 SNS自動企画エンジン v2 統合管理（プレビュー先行機能）</h3>
          <span style="font-size:11px;color:#475569;">対象年: ${esc(state.year)} ／ Revision: ${esc(d.plan?.revision ?? 0)}</span>
        </div>

        ${renderStepper(d.workflow_progress)}

        ${state.lastNotice ? `<div style="margin-bottom:10px;padding:8px 12px;border-radius:8px;background:#dcfce7;color:#166534;font-size:12px;font-weight:700;">${esc(state.lastNotice)}</div>` : ""}
        ${state.lastError ? `<div style="margin-bottom:10px;padding:8px 12px;border-radius:8px;background:#fee2e2;color:#991b1b;font-size:12px;font-weight:700;">${esc(state.lastError)}</div>` : ""}

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;border-bottom:1px solid #e2e8f0;padding-bottom:8px;">
          ${tabs.map(([id, label]) => `
            <button type="button" class="v2-tab-btn" data-tab="${id}" style="padding:6px 12px;border-radius:8px;border:1px solid ${state.activeTab === id ? "#0284c7" : "#cbd5e1"};background:${state.activeTab === id ? "#0284c7" : "#f8fafc"};color:${state.activeTab === id ? "#fff" : "#334155"};font-size:12px;font-weight:700;cursor:pointer;">
              ${esc(label)}
            </button>
          `).join("")}
        </div>

        ${state.loading ? `<div style="padding:16px;font-size:12px;color:#64748b;">読み込み中...</div>` : (
          state.activeTab === "info" ? renderInfoTab(d)
          : state.activeTab === "strategy" ? renderStrategyTab(d)
          : state.activeTab === "requests" ? renderRequestsTab(d)
          : state.activeTab === "history" ? renderHistoryTab(d)
          : renderPlansTab(d)
        )}
      </section>
    `;

    bindEvents(root);
  }

  function bindEvents(root) {
    root.querySelectorAll(".v2-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-tab");
        render();
      });
    });

    root.querySelector("#v2-btn-save-profile")?.addEventListener("click", async () => {
      const profile = {};
      root.querySelectorAll("[data-v2-profile-field]").forEach((inp) => {
        profile[inp.getAttribute("data-v2-profile-field")] = inp.value.trim();
      });
      const r = await callV2("v2_save_profile_draft", { profile });
      state.lastNotice = r.data?.ok ? "店舗情報を下書き保存しました。" : "";
      state.lastError = r.data?.ok ? "" : (r.data?.message || "保存失敗");
      await refreshDashboard();
    });

    root.querySelector("#v2-btn-confirm-all-info")?.addEventListener("click", async () => {
      const r = await callV2("v2_confirm_info", { confirm_all_existing: true, actor_role: "owner" });
      state.lastNotice = r.data?.ok ? `店舗情報を確認済みに更新しました（状態: ${r.data.info_status}）。` : "";
      state.lastError = r.data?.ok ? "" : (r.data?.message || "確認失敗");
      await refreshDashboard();
    });

    root.querySelector("#v2-btn-create-strategy")?.addEventListener("click", async () => {
      const r = await callV2("v2_create_strategy", {
        payload: {
          concept: "店舗の確定一次情報と地域性を活かした価値提供型SNS戦略",
          target_audience: "商圏内来店層および広域検索層",
          genres: [
            { genre_id: "g1", name: "看板商品・強み", ratio_percent: 35 },
            { genre_id: "g2", name: "季節限定・旬", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
            { genre_id: "g3", name: "体験・こだわり", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
            { genre_id: "g4", name: "初来店安心ガイド", ratio_percent: 15 }
          ]
        }
      });
      state.lastNotice = r.data?.ok ? `SNS戦略ドラフト ${r.data.strategy?.strategy_version} を作成しました。` : "";
      await refreshDashboard();
    });

    root.querySelector("#v2-btn-submit-strategy")?.addEventListener("click", async (e) => {
      const ver = Number(e.currentTarget.getAttribute("data-ver"));
      await callV2("v2_transition_strategy", { version_number: ver, next_status: "pending_approval", actor_role: "owner" });
      await refreshDashboard();
    });

    root.querySelector("#v2-btn-approve-strategy")?.addEventListener("click", async (e) => {
      const ver = Number(e.currentTarget.getAttribute("data-ver"));
      const r = await callV2("v2_transition_strategy", { version_number: ver, next_status: "approved", actor_role: "owner" });
      state.lastNotice = r.data?.ok ? `SNS戦略 v${ver} を承認しました。年間48本生成が可能です。` : "";
      await refreshDashboard();
    });

    root.querySelector("#v2-btn-reject-strategy")?.addEventListener("click", async (e) => {
      const ver = Number(e.currentTarget.getAttribute("data-ver"));
      await callV2("v2_transition_strategy", { version_number: ver, next_status: "rejected", actor_role: "owner", reason: "内容見直しのため差し戻し" });
      await refreshDashboard();
    });

    root.querySelector("#v2-btn-save-request")?.addEventListener("click", async () => {
      const mode = root.querySelector('input[name="v2-req-mode"]:checked')?.value || "owner_input";
      const scope = root.querySelector("#v2-req-scope")?.value || "annual";
      const targetMonth = root.querySelector("#v2-req-month")?.value ? Number(root.querySelector("#v2-req-month").value) : null;
      const targetPlanId = root.querySelector("#v2-req-plan-id")?.value.trim() || null;
      const rawText = mode === "ai_omakase" ? "" : (root.querySelector("#v2-req-text")?.value.trim() || "");

      const analyze = await callV2("v2_analyze_owner_request", {
        scope, target_month: targetMonth, raw_text: rawText,
        strategy: state.dashboard?.approved_strategy || state.dashboard?.latest_strategy || {}
      });
      state.lastConflict = analyze.data?.conflict?.conflict_level > 0 ? analyze.data.conflict : null;

      const r = await callV2("v2_save_owner_request", { scope, target_month: targetMonth, target_plan_id: targetPlanId, raw_text: rawText });
      state.lastNotice = r.data?.ok ? "オーナー希望を保存しました。" : "";
      state.lastError = r.data?.ok ? "" : (r.data?.message || "保存失敗");
      await refreshDashboard();
    });

    root.querySelectorAll(".v2-btn-confirm-facts").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await callV2("v2_confirm_request_facts", { request_id: btn.getAttribute("data-req-id"), actor_role: "owner" });
        state.lastNotice = "未確認事実を確認済みに更新しました。";
        await refreshDashboard();
      });
    });

    const genHandler = async (mode) => {
      const stages = [
        { stage: "blueprint", label: "① 年間48本の重複ゼロ企画設計図をAI策定中です..." },
        { stage: "q1", label: "② 第1四半期（1〜3月・12本）を詳細展開中です..." },
        { stage: "q2", label: "③ 第2四半期（4〜6月・12本）を詳細展開中です..." },
        { stage: "q3", label: "④ 第3四半期（7〜9月・12本）を詳細展開中です..." },
        { stage: "q4", label: "⑤ 第4四半期（10〜12月・12本）を詳細展開中です..." },
        { stage: "finalize", label: "⑥ 6軸重複チェック・自動再生成と最終保存を実行中です..." }
      ];
      state.lastError = "";
      let lastRes = null;
      for (const s of stages) {
        state.lastNotice = s.label;
        render();
        const r = await callV2("v2_generate_annual_48", { mode, stage: s.stage });
        if (!r.data?.ok) {
          state.lastNotice = "";
          state.lastError = r.data?.message || `${s.stage} の生成に失敗しました。`;
          await refreshDashboard();
          return;
        }
        lastRes = r.data;
      }
      const m = lastRes?.generation_metrics || {};
      const ratePct = typeof m.openai_success_rate === "number" ? `${Math.round(m.openai_success_rate * 100)}%` : "-";
      state.lastNotice = `年間48本・毎月4本を生成し保存しました（OpenAI成功率: ${ratePct} / フォールバック: ${m.fallback_count ?? 0}本 / 重複解消: ${m.dedup_resolved_count ?? 0}件 / 14工程互換: ${lastRes?.quality_report?.studio_14step_complete_count ?? 48}/48）。`;
      state.activeTab = "plans";
      await refreshDashboard();
    };
    root.querySelector("#v2-btn-gen-annual")?.addEventListener("click", () => genHandler("owner_input"));
    root.querySelector("#v2-btn-generate-omakase")?.addEventListener("click", () => genHandler("ai_omakase"));

    root.querySelector("#v2-filter-month")?.addEventListener("change", (e) => {
      state.monthFilter = e.target.value;
      render();
    });
    root.querySelector("#v2-filter-genre")?.addEventListener("change", (e) => {
      state.genreFilter = e.target.value;
      render();
    });
    root.querySelectorAll(".v2-chk-plan").forEach((chk) => {
      chk.addEventListener("change", () => {
        const pid = chk.getAttribute("data-plan-id");
        if (chk.checked) state.selectedPlanIds.add(pid);
        else state.selectedPlanIds.delete(pid);
      });
    });

    const rev = () => Number(state.dashboard?.plan?.revision ?? 0);

    root.querySelectorAll(".v2-btn-protect").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await callV2("v2_toggle_protect", { plan_id: btn.getAttribute("data-plan-id"), is_protected: btn.getAttribute("data-next") === "1", expected_revision: rev() });
        await refreshDashboard();
      });
    });
    root.querySelectorAll(".v2-btn-replan-one").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = btn.getAttribute("data-plan-id");
        const r = await callV2("v2_replan_single", { plan_id: pid, expected_revision: rev() });
        state.selectedComparePlanId = pid;
        state.lastNotice = r.data?.ok ? "新しい再企画案を生成しました。新旧比較して採用可否を選んでください。" : "";
        state.lastError = r.data?.ok ? "" : (r.data?.message || "再企画失敗");
        await refreshDashboard();
      });
    });
    root.querySelectorAll(".v2-btn-adopt").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = btn.getAttribute("data-plan-id");
        const r = await callV2("v2_adopt_replan", { plan_ids: [pid], expected_revision: rev() });
        state.lastNotice = r.data?.ok ? "再企画案を採用しました（採用済み・旧案は履歴へ保存）。" : "";
        state.lastError = r.data?.ok ? "" : (r.data?.message || "採用失敗");
        await refreshDashboard();
      });
    });
    root.querySelectorAll(".v2-btn-reject").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = btn.getAttribute("data-plan-id");
        await callV2("v2_reject_replan", { plan_ids: [pid], expected_revision: rev() });
        state.lastNotice = "再企画案を差し戻し、現行企画を維持しました。";
        await refreshDashboard();
      });
    });
    root.querySelectorAll(".v2-btn-delete-one").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = btn.getAttribute("data-plan-id");
        const r = await callV2("v2_delete_plan", { plan_id: pid, expected_revision: rev(), reason: "オーナーによる論理削除" });
        state.lastNotice = r.data?.ok ? "論理削除し空き枠化しました（履歴から復元可能）。" : "";
        state.lastError = r.data?.ok ? "" : (r.data?.message || "削除ブロック");
        await refreshDashboard();
      });
    });
    root.querySelector("#v2-btn-replan-month-all")?.addEventListener("click", async () => {
      const r = await callV2("v2_replan_monthly", { month: Number(state.monthFilter), target_plan_ids: null, expected_revision: rev() });
      state.lastNotice = r.data?.ok ? `${state.monthFilter}月の再企画案を生成しました。` : "";
      state.lastError = r.data?.ok ? "" : (r.data?.message || "月間再企画失敗");
      await refreshDashboard();
    });
    root.querySelector("#v2-btn-replan-month-sel")?.addEventListener("click", async () => {
      const r = await callV2("v2_replan_monthly", { month: Number(state.monthFilter), target_plan_ids: Array.from(state.selectedPlanIds), expected_revision: rev() });
      state.lastNotice = r.data?.ok ? `選択した企画の再企画案を生成しました。` : "";
      state.lastError = r.data?.ok ? "" : (r.data?.message || "選択再企画失敗");
      await refreshDashboard();
    });
    root.querySelector("#v2-btn-replan-annual")?.addEventListener("click", async () => {
      const r = await callV2("v2_replan_annual", { expected_revision: rev() });
      state.lastNotice = r.data?.ok ? `年間再企画案を生成しました（保護 ${r.data.protected_count}本維持 / 再企画 ${r.data.replanned_count}本）。` : "";
      state.lastError = r.data?.ok ? "" : (r.data?.message || "年間再企画失敗");
      await refreshDashboard();
    });
    root.querySelectorAll(".v2-btn-restore").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const r = await callV2("v2_restore_history", { history_id: btn.getAttribute("data-hist-id"), expected_revision: rev() });
        state.lastNotice = r.data?.ok ? "履歴から復元しました。" : "";
        state.lastError = r.data?.ok ? "" : (r.data?.message || "復元失敗");
        await refreshDashboard();
      });
    });
  }

  let initRetryTimer = null;
  async function init(attempt = 0) {
    const root = document.getElementById("sns-engine-v2-root");
    if (!root || state.enabled) return;
    const token = resolvePartnerToken();
    const isAdminMode = sessionStorage.getItem("goen_partner_admin_mode") === "true";
    if (!token && !isAdminMode) {
      if (attempt < 8) {
        clearTimeout(initRetryTimer);
        initRetryTimer = setTimeout(() => init(attempt + 1), 500);
      }
      return;
    }
    try {
      const res = await callV2("v2_status");
      if (res.status === 200 && res.data?.engine_v2_enabled) {
        state.enabled = true;
        await refreshDashboard();
      }
    } catch (_) {
      // Feature Flag OFF または未ログイン時は既存画面へ影響を出さずサイレント待機
    }
  }

  window.GoenSnsEngineV2UI = { init, refreshDashboard };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
