/**
 * 全国1,000店舗対応：動画制作・納品管理 業務キュー＆高速検索ボード
 * (admin/js/video_production_scale_queue.js)
 *
 * - 既存の video_manager.js / admin.js には一切干渉せず独立して動作
 * - クラウド制作依頼（/api/goen-map/admin/production-requests）、制作ジョブ（/admin/production-api/jobs）、
 *   設置店舗マスタ（store-overrides）を統合し、1,000店舗・月4,000本規模でも迷わず捌ける
 *   「ステータス別キュー・高速検索・地域/業種フィルタ・25件ページネーション・納期アラート・CSV出力」を提供する。
 */
(function () {
  "use strict";

  const REQUESTS_API = "/api/goen-map/admin/production-requests";
  const JOBS_API = "/admin/production-api/jobs";
  const STORES_API = "/admin/production-api/stores";
  const OVERRIDES_API = "/.netlify/functions/store-wallpaper?type=store-overrides";

  const state = {
    loading: false,
    loadedOnce: false,
    error: "",
    items: [],
    statusFilter: "all", // all | new | working | review | attention | overdue | done
    routeFilter: "all", // all | partner_self | partner_referral | admin_referral | admin_manual
    search: "",
    areaFilter: "all",
    industryFilter: "all",
    sortBy: "urgency", // urgency | newest | shopId
    page: 1,
    pageSize: 25,
    selectedIds: new Set(),
    lastUpdatedAt: ""
  };

  function routeBadgeMeta(routeType) {
    switch (routeType) {
      case "partner_self":
        return { label: "① 設置店・自社", bg: "#e0f2fe", color: "#0369a1", border: "#7dd3fc" };
      case "partner_referral":
        return { label: "② 設置店・紹介店", bg: "#f3e8ff", color: "#7e22ce", border: "#d8b4fe" };
      case "admin_referral":
        return { label: "③ 運営・紹介店", bg: "#ffedd5", color: "#c2410c", border: "#fdba74" };
      case "admin_manual":
        return { label: "④ 運営・手動", bg: "#dcfce7", color: "#15803d", border: "#86efac" };
      default:
        return { label: "制作案件", bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" };
    }
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function getAdminToken() {
    const user = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.().currentUser;
    if (!user) return "";
    return await user.getIdToken();
  }

  function extractArea(address) {
    const s = String(address || "").trim();
    if (!s) return "未設定";
    const m = s.match(/(?:東京都|北海道|(?:京都|大阪)府|.{2,3}県)([^0-9０-９\-－\s]+?[市区町村郡](?:[^0-9０-９\-－\s]+?[町村])?)/);
    if (m && m[1]) {
      const part = m[1].includes("郡") ? (m[1].split("郡")[1] || m[1]) : m[1];
      return part;
    }
    return s.slice(0, 8);
  }

  function formatDateTime(raw) {
    if (!raw) return "-";
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 16);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function computeElapsedHours(raw) {
    if (!raw) return 0;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return 0;
    return Math.max(0, (Date.now() - d.getTime()) / (1000 * 60 * 60));
  }

  function mapJobStatusToBucket(status, deliveryReady) {
    if (deliveryReady || status === "approved") return "done";
    if (status === "needs_attention" || status === "dispatch_unknown") return "attention";
    if (status === "awaiting_review") return "review";
    if (["draft", "dispatching", "running", "prepared"].includes(status)) return "working";
    return "new";
  }

  function statusBadgeMeta(bucket, rawStatus) {
    switch (bucket) {
      case "new":
        return { label: "🆕 新規依頼（未着手）", bg: "#dbeafe", color: "#1d4ed8", border: "#93c5fd" };
      case "working":
        return { label: `⚙️ 制作・準備中${rawStatus === "running" ? "（生成中）" : ""}`, bg: "#e0e7ff", color: "#3730a3", border: "#a5b4fc" };
      case "review":
        return { label: "👀 仮納品・承認待ち", bg: "#fef3c7", color: "#92400e", border: "#fcd34d" };
      case "attention":
        return { label: "✏️ 修正依頼・要対応", bg: "#fee2e2", color: "#991b1b", border: "#fca5a5" };
      case "done":
        return { label: "✅ 本納品・完了", bg: "#dcfce7", color: "#166534", border: "#86efac" };
      default:
        return { label: "処理中", bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" };
    }
  }

  function deadlineMeta(item) {
    if (item.bucket === "done") {
      return { text: "完了", bg: "#dcfce7", color: "#166534", urgency: 0 };
    }
    const hrs = item.elapsedHours || 0;
    if (hrs >= 72) {
      const days = Math.floor(hrs / 24);
      return { text: `🚨 ${days}日経過（遅延）`, bg: "#fee2e2", color: "#991b1b", urgency: 3 };
    }
    if (hrs >= 48) {
      return { text: "⚠️ 2日経過（納期注意）", bg: "#fef3c7", color: "#92400e", urgency: 2 };
    }
    const remainDays = Math.max(1, Math.ceil((72 - hrs) / 24));
    return { text: `目安：残り約${remainDays}日`, bg: "#f1f5f9", color: "#334155", urgency: 1 };
  }

  async function fetchAllProductionRequests(headers) {
    const all = [];
    let next = "";
    for (let page = 0; page < 20; page++) {
      const url = REQUESTS_API + (next ? `?after=${encodeURIComponent(next)}` : "");
      const res = await fetch(url, { headers, cache: "no-store" });
      if (!res.ok) break;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.requests)) {
        all.push(...data.requests);
      }
      if (!data.next) break;
      next = data.next;
    }
    return all;
  }

  async function loadQueueData() {
    const root = document.getElementById("admin-video-scale-queue-root");
    if (!root) return;

    const token = await getAdminToken();
    if (!token) {
      state.error = "";
      render();
      return;
    }

    state.loading = true;
    state.error = "";
    render();

    const headers = { Authorization: `Bearer ${token}` };
    try {
      const [requests, jobsRes, storesRes, overridesRes] = await Promise.all([
        fetchAllProductionRequests(headers).catch(() => []),
        fetch(JOBS_API, { headers, credentials: "same-origin", cache: "no-store" })
          .then((r) => (r.ok ? r.json() : { jobs: [] }))
          .catch(() => ({ jobs: [] })),
        fetch(STORES_API, { headers, credentials: "same-origin", cache: "no-store" })
          .then((r) => (r.ok ? r.json() : { stores: [] }))
          .catch(() => ({ stores: [] })),
        fetch(OVERRIDES_API, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : { overrides: {} }))
          .catch(() => ({ overrides: {} }))
      ]);

      const overrides = overridesRes?.overrides || {};
      const jobs = Array.isArray(jobsRes?.jobs) ? jobsRes.jobs : [];
      const registeredStores = Array.isArray(storesRes?.stores) ? storesRes.stores : [];

      const jobByRequestId = new Map();
      const jobStoreIds = new Set();
      const usedJobIds = new Set();
      for (const job of jobs) {
        const reqId = job.partnerLink?.requestId || job.requestId || "";
        if (reqId) jobByRequestId.set(reqId, job);
        if (job.storeId) jobStoreIds.add(job.storeId);
      }

      const unified = [];

      // 1. ①設置店・自社 / ②設置店・紹介店（クラウド制作依頼）
      for (const entry of requests) {
        const req = entry?.req || {};
        const shopId = String(entry?.shopId || "").trim();
        const ov = overrides[shopId] || {};
        const linkedJob = req.id ? jobByRequestId.get(req.id) : null;
        if (linkedJob) usedJobIds.add(linkedJob.id);

        const createdAt = req.createdAt || req.submittedAt || linkedJob?.createdAt || "";
        const bucket = linkedJob
          ? mapJobStatusToBucket(linkedJob.status, linkedJob.deliveryReady)
          : "new";
        const elapsedHours = computeElapsedHours(createdAt);

        const titleMatch = String(req.video_wish || "").match(/タイトル:\s*([^\n/]+)/);
        const title = titleMatch ? titleMatch[1].trim().slice(0, 50) : (req.theme || "自店の魅力PR動画制作");
        const isReferralReq = linkedJob?.deliveryKind === "referral" || /紹介先|他店紹介/.test(String(req.theme || ""));

        unified.push({
          uid: `req_${shopId}_${req.id || unified.length}`,
          kind: "request",
          routeType: isReferralReq ? "partner_referral" : "partner_self",
          shopId,
          shopName: String(entry?.shopName || ov.name || shopId || "未設定店舗"),
          area: extractArea(ov.address || ""),
          industry: String(ov.category || "未分類"),
          requestId: req.id || "",
          jobId: linkedJob?.id || "",
          title,
          photoCount: Array.isArray(req.images) ? req.images.length : 0,
          bucket,
          rawStatus: linkedJob?.status || "new_request",
          deliveryReady: Boolean(linkedJob?.deliveryReady),
          createdAt,
          elapsedHours,
          isOverdue: bucket !== "done" && elapsedHours >= 48,
          openUrl: `/admin/production.html?shop=${encodeURIComponent(shopId)}&request=${encodeURIComponent(req.id || "")}`
        });
      }

      // 2. ④運営・手動 および 既存制作ジョブ
      for (const job of jobs) {
        if (usedJobIds.has(job.id)) continue;
        const shopId = String(job.partnerLink?.companyId || job.storeId || "").trim();
        const ov = overrides[shopId] || {};
        const bucket = mapJobStatusToBucket(job.status, job.deliveryReady);
        const createdAt = job.updatedAt || job.createdAt || "";
        const elapsedHours = computeElapsedHours(createdAt);
        const isManualJob = String(job.storeId || "").startsWith("manual-") || !job.partnerLink?.requestId;
        const routeType = isManualJob
          ? "admin_manual"
          : (job.deliveryKind === "referral" ? "partner_referral" : "partner_self");

        unified.push({
          uid: `job_${job.id}`,
          kind: "job",
          routeType,
          shopId: shopId || "-",
          shopName: String(job.name || ov.name || "制作案件"),
          area: extractArea(ov.address || ""),
          industry: String(ov.category || (job.deliveryKind === "self" ? "自社動画" : "紹介動画")),
          requestId: job.partnerLink?.requestId || "",
          jobId: job.id,
          title: job.record?.edition || job.record?.hook || (job.deliveryKind === "self" ? "自社PR動画" : "他店紹介動画"),
          photoCount: Array.isArray(job.photoIds) ? job.photoIds.length : 0,
          bucket,
          rawStatus: job.status || "draft",
          deliveryReady: Boolean(job.deliveryReady),
          createdAt,
          elapsedHours,
          isOverdue: bucket !== "done" && elapsedHours >= 48,
          openUrl: `/admin/production.html#production-progress`
        });
      }

      // 3. ③運営・紹介店（承認済み紹介先台帳のうち、まだ動画ジョブ未作成の店舗）
      for (const st of registeredStores) {
        if (!st || !st.id || String(st.id).startsWith("manual-") || jobStoreIds.has(st.id)) continue;
        if (st.origin === "manual") continue;
        const isAdminRef = !st.sourceCompanyId || st.sourceCompanyId === "C000";
        unified.push({
          uid: `spot_${st.id}`,
          kind: "spot",
          routeType: isAdminRef ? "admin_referral" : "partner_referral",
          shopId: st.id,
          shopName: String(st.name || st.id),
          area: extractArea(st.address || ""),
          industry: String(st.category || "紹介店舗"),
          requestId: "",
          jobId: "",
          title: st.videoWish ? String(st.videoWish).slice(0, 48) : "紹介先台帳（承諾済み・動画未作成）",
          photoCount: Array.isArray(st.photos) ? st.photos.length : 0,
          bucket: "new",
          rawStatus: "spot_ready",
          deliveryReady: false,
          createdAt: st.updatedAt || st.createdAt || "",
          elapsedHours: 0,
          isOverdue: false,
          openUrl: `/admin/production.html`
        });
      }

      state.items = unified;
      state.loadedOnce = true;
      state.lastUpdatedAt = formatDateTime(new Date().toISOString());
    } catch (err) {
      state.error = err?.message || "案件キューの読み込みに失敗しました。";
    } finally {
      state.loading = false;
      render();
    }
  }

  function getFilteredItems() {
    const q = state.search.trim().toLowerCase();
    let list = state.items.filter((item) => {
      if (state.statusFilter === "overdue") {
        if (!item.isOverdue) return false;
      } else if (state.statusFilter !== "all" && item.bucket !== state.statusFilter) {
        return false;
      }
      if (state.routeFilter !== "all" && item.routeType !== state.routeFilter) return false;
      if (state.areaFilter !== "all" && item.area !== state.areaFilter) return false;
      if (state.industryFilter !== "all" && item.industry !== state.industryFilter) return false;
      if (q) {
        const hay = `${item.shopId} ${item.shopName} ${item.area} ${item.industry} ${item.title} ${item.requestId} ${item.jobId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sortBy === "urgency") {
      list = list.slice().sort((a, b) => {
        const ua = deadlineMeta(a).urgency;
        const ub = deadlineMeta(b).urgency;
        if (ub !== ua) return ub - ua;
        return (b.elapsedHours || 0) - (a.elapsedHours || 0);
      });
    } else if (state.sortBy === "newest") {
      list = list.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    } else if (state.sortBy === "shopId") {
      list = list.slice().sort((a, b) => String(a.shopId).localeCompare(String(b.shopId), "ja", { numeric: true }));
    }
    return list;
  }

  function exportSelectedCsv(filteredItems) {
    const targets = state.selectedIds.size > 0
      ? filteredItems.filter((x) => state.selectedIds.has(x.uid))
      : filteredItems;
    if (targets.length === 0) {
      alert("出力する案件がありません。");
      return;
    }
    const header = ["店舗ID", "店舗名", "地域", "業種", "企画・タイトル", "写真枚数", "ステータス", "受付日時", "依頼ID", "ジョブID"];
    const rows = targets.map((item) => [
      item.shopId,
      item.shopName,
      item.area,
      item.industry,
      item.title,
      String(item.photoCount),
      statusBadgeMeta(item.bucket, item.rawStatus).label,
      formatDateTime(item.createdAt),
      item.requestId,
      item.jobId
    ].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));

    const bom = "\uFEFF";
    const blob = new Blob([bom + header.join(",") + "\r\n" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `goen_video_queue_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function render() {
    const root = document.getElementById("admin-video-scale-queue-root");
    if (!root) return;

    const counts = {
      all: state.items.length,
      new: state.items.filter((i) => i.bucket === "new").length,
      working: state.items.filter((i) => i.bucket === "working").length,
      review: state.items.filter((i) => i.bucket === "review").length,
      attention: state.items.filter((i) => i.bucket === "attention").length,
      overdue: state.items.filter((i) => i.isOverdue).length,
      done: state.items.filter((i) => i.bucket === "done").length
    };

    const areas = [...new Set(state.items.map((i) => i.area).filter(Boolean))].sort();
    const industries = [...new Set(state.items.map((i) => i.industry).filter(Boolean))].sort();

    const filtered = getFilteredItems();
    const totalPages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const startIdx = (state.page - 1) * state.pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + state.pageSize);

    const kpiCards = [
      { id: "all", label: "📋 すべて", count: counts.all, color: "#0f172a", bg: "#f8fafc", border: "#cbd5e1" },
      { id: "new", label: "🆕 新規依頼（未着手）", count: counts.new, color: "#1d4ed8", bg: "#eff6ff", border: "#93c5fd" },
      { id: "working", label: "⚙️ 制作・準備中", count: counts.working, color: "#3730a3", bg: "#eef2ff", border: "#a5b4fc" },
      { id: "review", label: "👀 仮納品・承認待ち", count: counts.review, color: "#92400e", bg: "#fffbeb", border: "#fcd34d" },
      { id: "attention", label: "✏️ 修正・要対応", count: counts.attention, color: "#991b1b", bg: "#fef2f2", border: "#fca5a5" },
      { id: "overdue", label: "🚨 納期注意（2日超）", count: counts.overdue, color: "#b91c1c", bg: "#fff1f2", border: "#fda4af" },
      { id: "done", label: "✅ 本納品・完了", count: counts.done, color: "#166534", bg: "#f0fdf4", border: "#86efac" }
    ];

    root.innerHTML = `
      <div class="card" style="border:2px solid #0f172a;border-radius:14px;padding:18px 20px;background:#ffffff;box-shadow:0 6px 20px rgba(15,23,42,0.08);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="background:#0f172a;color:#fde047;font-size:11px;font-weight:900;padding:3px 10px;border-radius:999px;">全国1,000店舗対応・業務キュー</span>
              <h2 style="margin:0;font-size:18px;font-weight:900;color:#0f172a;">📊 動画制作・納品 進行管理ボード</h2>
            </div>
            <div style="font-size:12px;color:#475569;margin-top:3px;">
              ステータス別キュー・店舗検索・地域/業種絞り込み・25件ページ分割で大量店舗の制作案件を一元管理できます。
              ${state.lastUpdatedAt ? `（最終更新：${esc(state.lastUpdatedAt)}）` : ""}
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <a href="/admin/production.html#manual-input" class="btn btn-primary btn-sm" style="background:linear-gradient(135deg,#059669,#16a34a);border:none;font-weight:800;padding:8px 14px;text-decoration:none;color:#fff;">
              ➕ ④ 運営・手動で動画を作る（5秒テスト） ↗
            </a>
            <a href="/admin/production.html" class="btn btn-primary btn-sm" style="background:linear-gradient(135deg,#0284c7,#1d4ed8);border:none;font-weight:800;padding:8px 14px;text-decoration:none;color:#fff;">
              🎬 動画制作スタジオ ↗
            </a>
            <button type="button" id="vsq-btn-refresh" class="btn btn-secondary btn-sm" ${state.loading ? "disabled" : ""} style="font-weight:800;">
              ${state.loading ? "⏳ 更新中…" : "🔄 最新に更新"}
            </button>
            <button type="button" id="vsq-btn-export-csv" class="btn btn-secondary btn-sm" style="font-weight:800;">
              📥 CSV出力
            </button>
          </div>
        </div>

        ${state.error ? `<div style="background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:10px 12px;border-radius:8px;font-size:12.5px;font-weight:700;margin-bottom:12px;">⚠️ ${esc(state.error)}</div>` : ""}

        <!-- ステータス別キューカード（クリックで即絞り込み） -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:8px;margin-bottom:14px;">
          ${kpiCards.map((c) => {
            const active = state.statusFilter === c.id;
            return `
              <button type="button" class="vsq-kpi-btn" data-status="${c.id}" style="text-align:left;padding:10px 12px;border-radius:10px;border:${active ? `2.5px solid ${c.color}` : `1.5px solid ${c.border}`};background:${c.bg};cursor:pointer;box-shadow:${active ? "0 3px 10px rgba(15,23,42,0.12)" : "none"};">
                <div style="font-size:11.5px;font-weight:800;color:${c.color};margin-bottom:2px;">${c.label}</div>
                <div style="font-size:22px;font-weight:900;color:${c.color};line-height:1.1;">${c.count}<span style="font-size:11px;font-weight:700;margin-left:3px;">件</span></div>
              </button>
            `;
          }).join("")}
        </div>

        <!-- 検索＆フィルタバー -->
        <div style="display:grid;grid-template-columns:minmax(min(100%,220px),2fr) repeat(auto-fit,minmax(min(100%,140px),1fr));gap:8px;margin-bottom:12px;background:#f8fafc;padding:10px 12px;border-radius:10px;border:1px solid #e2e8f0;">
          <input id="vsq-search" type="search" class="form-input" value="${esc(state.search)}" placeholder="🔍 店舗名・店舗ID・企画名・地域で検索…" style="margin:0;padding:8px 10px;font-size:13px;">
          <select id="vsq-route" class="form-input" style="margin:0;padding:8px 10px;font-size:13px;font-weight:700;">
            <option value="all" ${state.routeFilter === "all" ? "selected" : ""}>🔀 すべての制作ルート（4種）</option>
            <option value="partner_self" ${state.routeFilter === "partner_self" ? "selected" : ""}>① 設置店・自社</option>
            <option value="partner_referral" ${state.routeFilter === "partner_referral" ? "selected" : ""}>② 設置店・紹介店</option>
            <option value="admin_referral" ${state.routeFilter === "admin_referral" ? "selected" : ""}>③ 運営・紹介店</option>
            <option value="admin_manual" ${state.routeFilter === "admin_manual" ? "selected" : ""}>④ 運営・手動</option>
          </select>
          <select id="vsq-area" class="form-input" style="margin:0;padding:8px 10px;font-size:13px;">
            <option value="all">📍 すべての地域</option>
            ${areas.map((a) => `<option value="${esc(a)}" ${state.areaFilter === a ? "selected" : ""}>${esc(a)}</option>`).join("")}
          </select>
          <select id="vsq-industry" class="form-input" style="margin:0;padding:8px 10px;font-size:13px;">
            <option value="all">🏢 すべての業種</option>
            ${industries.map((ind) => `<option value="${esc(ind)}" ${state.industryFilter === ind ? "selected" : ""}>${esc(ind)}</option>`).join("")}
          </select>
          <select id="vsq-sort" class="form-input" style="margin:0;padding:8px 10px;font-size:13px;">
            <option value="urgency" ${state.sortBy === "urgency" ? "selected" : ""}>並び：納期が近い順</option>
            <option value="newest" ${state.sortBy === "newest" ? "selected" : ""}>並び：新着順</option>
            <option value="shopId" ${state.sortBy === "shopId" ? "selected" : ""}>並び：店舗ID順</option>
          </select>
        </div>

        <!-- 一括操作バー -->
        ${state.selectedIds.size > 0 ? `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:#dbeafe;border:1.5px solid #3b82f6;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12.5px;font-weight:800;color:#1e3a8a;">
            <span>✔ ${state.selectedIds.size}件を選択中</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" id="vsq-btn-bulk-open" class="btn btn-primary btn-sm" style="font-size:12px;">📂 選択案件を制作スタジオで開く（最大5件）</button>
              <button type="button" id="vsq-btn-bulk-clear" class="btn btn-secondary btn-sm" style="font-size:12px;">✕ 選択解除</button>
            </div>
          </div>
        ` : ""}

        <!-- 1行1案件 業務一覧テーブル -->
        <div style="overflow-x:auto;border:1px solid #cbd5e1;border-radius:10px;">
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;min-width:760px;">
            <thead>
              <tr style="background:#f1f5f9;border-bottom:1.5px solid #cbd5e1;text-align:left;color:#334155;">
                <th style="padding:9px 8px;width:32px;text-align:center;">
                  <input type="checkbox" id="vsq-check-all" ${pageItems.length > 0 && pageItems.every((x) => state.selectedIds.has(x.uid)) ? "checked" : ""}>
                </th>
                <th style="padding:9px 8px;">店舗（ID・地域・業種）</th>
                <th style="padding:9px 8px;">企画・内容</th>
                <th style="padding:9px 8px;">ステータス</th>
                <th style="padding:9px 8px;">受付日時・納期目安</th>
                <th style="padding:9px 8px;text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${state.loading && !state.loadedOnce ? `
                <tr><td colspan="6" style="padding:28px;text-align:center;color:#64748b;font-weight:700;">⏳ 全店舗の制作依頼・ジョブを読み込んでいます…</td></tr>
              ` : pageItems.length === 0 ? `
                <tr><td colspan="6" style="padding:28px;text-align:center;color:#64748b;">該当する動画制作案件はありません。</td></tr>
              ` : pageItems.map((item) => {
                const sb = statusBadgeMeta(item.bucket, item.rawStatus);
                const rb = routeBadgeMeta(item.routeType);
                const dl = deadlineMeta(item);
                const checked = state.selectedIds.has(item.uid);
                return `
                  <tr style="border-bottom:1px solid #e2e8f0;background:${checked ? "#eff6ff" : "#ffffff"};">
                    <td style="padding:9px 8px;text-align:center;">
                      <input type="checkbox" class="vsq-row-check" data-uid="${esc(item.uid)}" ${checked ? "checked" : ""}>
                    </td>
                    <td style="padding:9px 8px;">
                      <div style="margin-bottom:3px;"><span style="display:inline-block;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:800;background:${rb.bg};color:${rb.color};border:1px solid ${rb.border};">${rb.label}</span></div>
                      <div style="font-weight:800;color:#0f172a;">${esc(item.shopName)} <span style="font-size:11px;color:#64748b;font-weight:700;">(${esc(item.shopId)})</span></div>
                      <div style="font-size:11px;color:#64748b;">📍 ${esc(item.area)} ／ ${esc(item.industry)}</div>
                    </td>
                    <td style="padding:9px 8px;max-width:260px;">
                      <div style="font-weight:700;color:#1e293b;word-break:break-word;">${esc(item.title)}</div>
                      <div style="font-size:11px;color:#64748b;">📷 写真 ${item.photoCount}枚${item.requestId ? ` ／ ${esc(item.requestId.slice(0, 14))}…` : ""}</div>
                    </td>
                    <td style="padding:9px 8px;white-space:nowrap;">
                      <span style="display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;background:${sb.bg};color:${sb.color};border:1px solid ${sb.border};">${sb.label}</span>
                    </td>
                    <td style="padding:9px 8px;white-space:nowrap;">
                      <div style="font-size:11.5px;color:#334155;">${esc(formatDateTime(item.createdAt))}</div>
                      <span style="display:inline-block;margin-top:2px;padding:1px 7px;border-radius:6px;font-size:11px;font-weight:800;background:${dl.bg};color:${dl.color};">${dl.text}</span>
                    </td>
                    <td style="padding:9px 8px;text-align:right;white-space:nowrap;">
                      ${item.deliveryReady && item.jobId ? `
                        <a href="/admin/production-api/jobs/${encodeURIComponent(item.jobId)}/media/delivery.mp4" download class="btn btn-sm" style="background:#16a34a;color:#fff;font-weight:800;padding:6px 10px;border-radius:6px;text-decoration:none;margin-right:4px;">⬇️ 本納品MP4</a>
                      ` : ""}
                      <a href="${esc(item.openUrl)}" class="btn btn-primary btn-sm" style="background:#0284c7;color:#fff;font-weight:800;padding:6px 11px;border-radius:6px;text-decoration:none;">
                        ${item.bucket === "new" ? "🎬 制作する ↗" : "👀 確認・承認 ↗"}
                      </a>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>

        <!-- ページネーション＆件数表示 -->
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:12px;font-size:12.5px;color:#475569;">
          <div>
            全 <strong>${filtered.length}</strong> 件中 <strong>${filtered.length === 0 ? 0 : startIdx + 1}〜${Math.min(startIdx + state.pageSize, filtered.length)}</strong> 件を表示
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <select id="vsq-page-size" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;">
              ${[25, 50, 100].map((sz) => `<option value="${sz}" ${state.pageSize === sz ? "selected" : ""}>${sz}件/ページ</option>`).join("")}
            </select>
            <button type="button" id="vsq-prev-page" class="btn btn-secondary btn-sm" ${state.page <= 1 ? "disabled" : ""} style="padding:4px 10px;">← 前へ</button>
            <span style="font-weight:800;color:#0f172a;">${state.page} / ${totalPages}</span>
            <button type="button" id="vsq-next-page" class="btn btn-secondary btn-sm" ${state.page >= totalPages ? "disabled" : ""} style="padding:4px 10px;">次へ →</button>
          </div>
        </div>
      </div>
    `;

    // イベントバインド
    document.getElementById("vsq-btn-refresh")?.addEventListener("click", loadQueueData);
    document.getElementById("vsq-btn-export-csv")?.addEventListener("click", () => exportSelectedCsv(filtered));

    root.querySelectorAll(".vsq-kpi-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.statusFilter = btn.getAttribute("data-status") || "all";
        state.page = 1;
        render();
      });
    });

    const searchInput = document.getElementById("vsq-search");
    searchInput?.addEventListener("input", (e) => {
      state.search = e.target.value;
      state.page = 1;
      render();
      const el = document.getElementById("vsq-search");
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    document.getElementById("vsq-route")?.addEventListener("change", (e) => {
      state.routeFilter = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById("vsq-area")?.addEventListener("change", (e) => {
      state.areaFilter = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById("vsq-industry")?.addEventListener("change", (e) => {
      state.industryFilter = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById("vsq-sort")?.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById("vsq-page-size")?.addEventListener("change", (e) => {
      state.pageSize = Number(e.target.value) || 25;
      state.page = 1;
      render();
    });
    document.getElementById("vsq-prev-page")?.addEventListener("click", () => {
      if (state.page > 1) { state.page--; render(); }
    });
    document.getElementById("vsq-next-page")?.addEventListener("click", () => {
      if (state.page < totalPages) { state.page++; render(); }
    });

    document.getElementById("vsq-check-all")?.addEventListener("change", (e) => {
      if (e.target.checked) {
        pageItems.forEach((x) => state.selectedIds.add(x.uid));
      } else {
        pageItems.forEach((x) => state.selectedIds.delete(x.uid));
      }
      render();
    });

    root.querySelectorAll(".vsq-row-check").forEach((chk) => {
      chk.addEventListener("change", () => {
        const uid = chk.getAttribute("data-uid");
        if (chk.checked) state.selectedIds.add(uid);
        else state.selectedIds.delete(uid);
        render();
      });
    });

    document.getElementById("vsq-btn-bulk-clear")?.addEventListener("click", () => {
      state.selectedIds.clear();
      render();
    });

    document.getElementById("vsq-btn-bulk-open")?.addEventListener("click", () => {
      const targets = filtered.filter((x) => state.selectedIds.has(x.uid)).slice(0, 5);
      targets.forEach((t) => window.open(t.openUrl, "_blank", "noopener"));
    });
  }

  function init() {
    render();
    const auth = window.GoenFirebase?.auth || window.firebase?.auth?.();
    if (auth && typeof auth.onAuthStateChanged === "function") {
      auth.onAuthStateChanged((user) => {
        if (user) loadQueueData();
      });
    } else {
      setTimeout(loadQueueData, 800);
    }

    // タブ切替時に初回未読込なら自動読込
    document.addEventListener("click", (e) => {
      const nav = e.target?.closest?.('[data-tab="video-production"]');
      if (nav && !state.loadedOnce) {
        setTimeout(loadQueueData, 150);
      }
    });
  }

  window.reloadVideoScaleQueue = loadQueueData;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
