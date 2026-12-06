/**
 * 全国1,000店舗対応：動画制作・納品 進行管理ボード
 * (admin/js/video_production_scale_queue.js)
 *
 * - 「🏢 設置店」「🤝 紹介店」「🛠️ 運営手動・テスト」をトップタブで完全分離
 * - 「都道府県 → 市町村」の2段階ドリルダウンで、1,000店舗規模でも一覧が溢れず3秒で目的の店舗へ到達可能
 * - 緊急対応用に「🚨 要対応・納期注意だけ全地域から表示」および店舗名・IDの直接検索にも対応
 */
(function () {
  "use strict";

  const REQUESTS_API = "/api/goen-map/admin/production-requests";
  const JOBS_API = "/admin/production-api/jobs";
  const STORES_API = "/admin/production-api/stores";
  const OVERRIDES_API = "/.netlify/functions/store-wallpaper?type=store-overrides";

  const PREF_LIST = [
    "北海道","青森県","岩手県","宮城県","秋田県","山形県","福島県",
    "茨城県","栃木県","群馬県","埼玉県","千葉県","東京都","神奈川県",
    "新潟県","富山県","石川県","福井県","山梨県","長野県","岐阜県","静岡県","愛知県",
    "三重県","滋賀県","京都府","大阪府","兵庫県","奈良県","和歌山県",
    "鳥取県","島根県","岡山県","広島県","山口県","徳島県","香川県","愛媛県","高知県",
    "福岡県","佐賀県","長崎県","熊本県","大分県","宮崎県","鹿児島県","沖縄県"
  ];

  const state = {
    loading: false,
    loadedOnce: false,
    error: "",
    items: [],
    activeTab: "partner", // "partner" (設置店) | "referral" (紹介店) | "manual" (運営手動・テスト)
    selectedPref: "",     // "" = 都道府県未選択（都道府県一覧を表示） | "__ALL__" = 全地域（要対応モード等）
    selectedCity: "",     // "" = 市町村未選択（市町村一覧を表示） | "__ALL__" = 県内すべて
    statusFilter: "all",  // all | new | working | review | attention | overdue | done
    search: "",
    sortBy: "urgency",
    page: 1,
    pageSize: 25,
    selectedIds: new Set(),
    lastUpdatedAt: ""
  };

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

  function parsePrefAndCity(address) {
    const raw = String(address || "").trim();
    if (!raw) return { prefecture: "地域未設定", city: "未設定" };

    let prefecture = "";
    let rest = raw;
    for (const p of PREF_LIST) {
      const idx = raw.indexOf(p);
      if (idx >= 0) {
        prefecture = p;
        rest = raw.slice(idx + p.length).trim();
        break;
      }
    }

    // 英語住所フォールバック（例: Nikko, Tochigi）
    if (!prefecture) {
      if (/Tochigi|Nikko|Nasushiobara|Otawara/i.test(raw)) prefecture = "栃木県";
    }

    let city = "";
    // 郡＋町村パターン（例：那須郡那須町）
    const gunMatch = rest.match(/^([^0-9０-９\-－\s,]+?郡)([^0-9０-９\-－\s,]+?[町村])/);
    if (gunMatch) {
      city = gunMatch[2];
    } else {
      // 政令市・一般市区町村パターン（町名・大字を除くため最初の市区町村で止める）
      const cityMatch = rest.match(/^([^0-9０-９\-－\s,]+?[市区町村])/);
      if (cityMatch) {
        city = cityMatch[1];
      }
    }

    if (!city) {
      if (/Nikko/i.test(raw)) city = "日光市";
      else if (/Nasushiobara/i.test(raw)) city = "那須塩原市";
      else if (/Otawara/i.test(raw)) city = "大田原市";
      else city = "その他・未分類";
    }

    return {
      prefecture: prefecture || "地域未設定",
      city
    };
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
        return { label: "🆕 未着手", bg: "#dbeafe", color: "#1d4ed8", border: "#93c5fd" };
      case "working":
        return { label: `⚙️ 制作中${rawStatus === "running" ? "（生成中）" : ""}`, bg: "#e0e7ff", color: "#3730a3", border: "#a5b4fc" };
      case "review":
        return { label: "👀 仮納品・承認待ち", bg: "#fef3c7", color: "#92400e", border: "#fcd34d" };
      case "attention":
        return { label: "✏️ 修正・要対応", bg: "#fee2e2", color: "#991b1b", border: "#fca5a5" };
      case "done":
        return { label: "✅ 本納品・完了", bg: "#dcfce7", color: "#166534", border: "#86efac" };
      default:
        return { label: "処理中", bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" };
    }
  }

  function deadlineMeta(item) {
    if (item.bucket === "done") return { text: "完了", bg: "#dcfce7", color: "#166534", urgency: 0 };
    if (!item.createdAt) return { text: "未依頼・待機", bg: "#f1f5f9", color: "#64748b", urgency: 0 };
    const hrs = item.elapsedHours || 0;
    if (hrs >= 72) {
      return { text: `🚨 ${Math.floor(hrs / 24)}日経過`, bg: "#fee2e2", color: "#991b1b", urgency: 3 };
    }
    if (hrs >= 48) {
      return { text: "⚠️ 2日経過", bg: "#fef3c7", color: "#92400e", urgency: 2 };
    }
    return { text: `残り約${Math.max(1, Math.ceil((72 - hrs) / 24))}日`, bg: "#f1f5f9", color: "#334155", urgency: 1 };
  }

  function isPartnerShopId(rawId) {
    const s = String(rawId || "").trim().toUpperCase();
    return /^C\d{3,}$/.test(s) || /^PARTNER_C\d{3,}$/.test(s);
  }

  function normalizeShopId(rawId) {
    const s = String(rawId || "").trim();
    const m = s.match(/^PARTNER_(C\d{3,})$/i);
    return m ? m[1].toUpperCase() : s;
  }

  async function fetchAllProductionRequests(headers) {
    const all = [];
    let next = "";
    for (let page = 0; page < 20; page++) {
      const url = REQUESTS_API + (next ? `?after=${encodeURIComponent(next)}` : "");
      const res = await fetch(url, { headers, cache: "no-store" });
      if (!res.ok) break;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.requests)) all.push(...data.requests);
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
      const seenPartnerIds = new Set();

      for (const job of jobs) {
        const reqId = job.partnerLink?.requestId || job.requestId || "";
        if (reqId) jobByRequestId.set(reqId, job);
        if (job.storeId) jobStoreIds.add(job.storeId);
      }

      const unified = [];

      // 1. 設置店からの制作依頼（クラウド）
      for (const entry of requests) {
        const req = entry?.req || {};
        const shopId = normalizeShopId(entry?.shopId || "");
        const ov = overrides[shopId] || {};
        const linkedJob = req.id ? jobByRequestId.get(req.id) : null;
        if (linkedJob) usedJobIds.add(linkedJob.id);
        if (shopId) seenPartnerIds.add(shopId);

        const createdAt = req.createdAt || req.submittedAt || linkedJob?.createdAt || "";
        const bucket = linkedJob
          ? mapJobStatusToBucket(linkedJob.status, linkedJob.deliveryReady)
          : "new";
        const elapsedHours = computeElapsedHours(createdAt);
        const geo = parsePrefAndCity(ov.address || "");
        const titleMatch = String(req.video_wish || "").match(/タイトル:\s*([^\n/]+)/);
        const title = titleMatch ? titleMatch[1].trim().slice(0, 50) : (req.theme || "自社PR動画制作依頼");
        const isReferralReq = linkedJob?.deliveryKind === "referral" || /紹介先|他店紹介/.test(String(req.theme || ""));

        unified.push({
          uid: `req_${shopId}_${req.id || unified.length}`,
          group: isReferralReq ? "referral" : "partner",
          routeLabel: isReferralReq ? "設置店→紹介店依頼" : "設置店・自社依頼",
          shopId,
          shopName: String(entry?.shopName || ov.name || shopId || "未設定店舗"),
          prefecture: geo.prefecture,
          city: geo.city,
          industry: String(ov.category || "設置店"),
          requestId: req.id || "",
          jobId: linkedJob?.id || "",
          title,
          photoCount: Array.isArray(req.images) ? req.images.length : 0,
          bucket,
          rawStatus: linkedJob?.status || "new_request",
          deliveryReady: Boolean(linkedJob?.deliveryReady),
          createdAt,
          elapsedHours,
          isOverdue: bucket !== "done" && Boolean(createdAt) && elapsedHours >= 48,
          openUrl: `/admin/production.html?shop=${encodeURIComponent(shopId)}&request=${encodeURIComponent(req.id || "")}`
        });
      }

      // 2. 依頼未紐づけの制作ジョブ（運営手動・テスト等）
      for (const job of jobs) {
        if (usedJobIds.has(job.id)) continue;
        const rawShopId = job.partnerLink?.companyId || job.storeId || "";
        const shopId = normalizeShopId(rawShopId);
        const ov = overrides[shopId] || {};
        const bucket = mapJobStatusToBucket(job.status, job.deliveryReady);
        const createdAt = job.updatedAt || job.createdAt || "";
        const elapsedHours = computeElapsedHours(createdAt);
        const geo = parsePrefAndCity(ov.address || "");
        const isManual = String(job.storeId || "").startsWith("manual-") || !job.partnerLink?.requestId;
        const group = isManual
          ? "manual"
          : (job.deliveryKind === "referral" ? "referral" : "partner");

        unified.push({
          uid: `job_${job.id}`,
          group,
          routeLabel: group === "manual" ? "運営・手動作成" : (group === "referral" ? "紹介店動画" : "設置店・自社動画"),
          shopId: shopId || "-",
          shopName: String(job.name || ov.name || "制作案件"),
          prefecture: geo.prefecture,
          city: geo.city,
          industry: String(ov.category || (group === "manual" ? "手動テスト" : "動画案件")),
          requestId: job.partnerLink?.requestId || "",
          jobId: job.id,
          title: job.record?.edition || job.record?.hook || "動画制作案件",
          photoCount: Array.isArray(job.photoIds) ? job.photoIds.length : 0,
          bucket,
          rawStatus: job.status || "draft",
          deliveryReady: Boolean(job.deliveryReady),
          createdAt,
          elapsedHours,
          isOverdue: bucket !== "done" && Boolean(createdAt) && elapsedHours >= 48,
          openUrl: `/admin/production.html#production-progress`
        });
      }

      // 3. 登録済み設置店（store-overrides）のうち依頼未着のものも「設置店」タブへ整理収録
      for (const [sid, ov] of Object.entries(overrides)) {
        if (!ov || ov.deleted || seenPartnerIds.has(sid)) continue;
        const geo = parsePrefAndCity(ov.address || "");
        unified.push({
          uid: `partner_store_${sid}`,
          group: "partner",
          routeLabel: "設置店（登録済み）",
          shopId: sid,
          shopName: String(ov.name || sid),
          prefecture: geo.prefecture,
          city: geo.city,
          industry: String(ov.category || "設置店"),
          requestId: "",
          jobId: "",
          title: "登録済み設置店（新規依頼待ち）",
          photoCount: 0,
          bucket: "new",
          rawStatus: "waiting_request",
          deliveryReady: false,
          createdAt: "",
          elapsedHours: 0,
          isOverdue: false,
          openUrl: `/admin/production.html`
        });
      }

      // 4. 承認済みの紹介店台帳（SPOT_xxx）→ 必ず「紹介店」タブへ分離（PARTNER_xxx は設置店扱いなので除外）
      for (const st of registeredStores) {
        if (!st || !st.id || String(st.id).startsWith("manual-") || jobStoreIds.has(st.id)) continue;
        if (st.origin === "manual") continue;
        if (isPartnerShopId(st.id)) continue; // PARTNER_C007 等は設置店なので紹介店へ混ぜない
        const geo = parsePrefAndCity(st.address || "");
        const isAdminRef = !st.sourceCompanyId || st.sourceCompanyId === "C000";
        unified.push({
          uid: `spot_${st.id}`,
          group: "referral",
          routeLabel: isAdminRef ? "運営紹介店（承諾済み）" : "設置店からの紹介店",
          shopId: st.id,
          shopName: String(st.name || st.id),
          prefecture: geo.prefecture,
          city: geo.city,
          industry: String(st.category || "紹介店舗"),
          requestId: "",
          jobId: "",
          title: st.videoWish ? String(st.videoWish).slice(0, 48) : "承諾済み・動画未作成",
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
      state.error = err?.message || "進行管理ボードの読み込みに失敗しました。";
    } finally {
      state.loading = false;
      render();
    }
  }

  function getTabItems() {
    return state.items.filter((i) => i.group === state.activeTab);
  }

  function getFilteredItems(tabItems) {
    const q = state.search.trim().toLowerCase();
    let list = tabItems.filter((item) => {
      if (state.statusFilter === "overdue") {
        if (!item.isOverdue) return false;
      } else if (state.statusFilter !== "all" && item.bucket !== state.statusFilter) {
        return false;
      }
      if (!q && state.selectedPref && state.selectedPref !== "__ALL__") {
        if (item.prefecture !== state.selectedPref) return false;
      }
      if (!q && state.selectedCity && state.selectedCity !== "__ALL__") {
        if (item.city !== state.selectedCity) return false;
      }
      if (q) {
        const hay = `${item.shopId} ${item.shopName} ${item.prefecture} ${item.city} ${item.industry} ${item.title} ${item.requestId}`.toLowerCase();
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
    } else {
      list = list.slice().sort((a, b) => String(a.shopId).localeCompare(String(b.shopId), "ja", { numeric: true }));
    }
    return list;
  }

  function exportCsv(items) {
    if (!items.length) {
      alert("出力するデータがありません。");
      return;
    }
    const header = ["区分", "都道府県", "市町村", "店舗ID", "店舗名", "業種", "内容", "写真枚数", "ステータス", "受付日時"];
    const rows = items.map((i) => [
      i.group === "partner" ? "設置店" : i.group === "referral" ? "紹介店" : "運営手動",
      i.prefecture,
      i.city,
      i.shopId,
      i.shopName,
      i.industry,
      i.title,
      String(i.photoCount),
      statusBadgeMeta(i.bucket, i.rawStatus).label,
      formatDateTime(i.createdAt)
    ].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
    const blob = new Blob(["\uFEFF" + header.join(",") + "\r\n" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `goen_${state.activeTab}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function render() {
    const root = document.getElementById("admin-video-scale-queue-root");
    if (!root) return;

    const partnerCount = state.items.filter((i) => i.group === "partner").length;
    const referralCount = state.items.filter((i) => i.group === "referral").length;
    const manualCount = state.items.filter((i) => i.group === "manual").length;

    const tabItems = getTabItems();
    const q = state.search.trim();

    // 都道府県集計
    const prefCounts = new Map();
    for (const item of tabItems) {
      prefCounts.set(item.prefecture, (prefCounts.get(item.prefecture) || 0) + 1);
    }
    const prefEntries = Array.from(prefCounts.entries()).sort((a, b) => b[1] - a[1]);

    // 選択中都道府県内の市町村集計
    const cityCounts = new Map();
    if (state.selectedPref && state.selectedPref !== "__ALL__") {
      for (const item of tabItems) {
        if (item.prefecture === state.selectedPref) {
          cityCounts.set(item.city, (cityCounts.get(item.city) || 0) + 1);
        }
      }
    }
    const cityEntries = Array.from(cityCounts.entries()).sort((a, b) => b[1] - a[1]);

    // 一覧テーブルを表示する条件：
    // ① 検索語が入っている ② 運営手動タブ ③ 都道府県＋市町村が選ばれている ④ 「全地域」が明示選択されている
    const showTable = Boolean(q) || state.activeTab === "manual" || state.selectedPref === "__ALL__" || Boolean(state.selectedCity);
    const filtered = showTable ? getFilteredItems(tabItems) : [];
    const totalPages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const startIdx = (state.page - 1) * state.pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + state.pageSize);

    const overdueCount = tabItems.filter((i) => i.isOverdue).length;

    root.innerHTML = `
      <div class="card" style="border:2px solid #0f172a;border-radius:14px;padding:18px 20px;background:#ffffff;box-shadow:0 6px 20px rgba(15,23,42,0.08);">
        <!-- ヘッダー -->
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="background:#0f172a;color:#fde047;font-size:11px;font-weight:900;padding:3px 10px;border-radius:999px;">全国1,000店舗対応・県／市町村ドリルダウン</span>
              <h2 style="margin:0;font-size:18px;font-weight:900;color:#0f172a;">📊 動画制作・納品 進行管理ボード</h2>
            </div>
            <div style="font-size:12px;color:#475569;margin-top:3px;">
              <strong>設置店</strong>と<strong>紹介店</strong>を完全分離し、<strong>都道府県 → 市町村</strong>の順に選んで管理します。
              ${state.lastUpdatedAt ? `（更新：${esc(state.lastUpdatedAt)}）` : ""}
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <a href="/admin/production.html#manual-input" class="btn btn-primary btn-sm" style="background:linear-gradient(135deg,#059669,#16a34a);border:none;font-weight:800;padding:8px 14px;text-decoration:none;color:#fff;">
              ➕ 運営・手動で動画を作る（5秒テスト） ↗
            </a>
            <button type="button" id="vsq-btn-refresh" class="btn btn-secondary btn-sm" ${state.loading ? "disabled" : ""} style="font-weight:800;">
              ${state.loading ? "⏳ 更新中…" : "🔄 最新に更新"}
            </button>
          </div>
        </div>

        ${state.error ? `<div style="background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:10px 12px;border-radius:8px;font-size:12.5px;font-weight:700;margin-bottom:12px;">⚠️ ${esc(state.error)}</div>` : ""}

        <!-- ① トップタブ：設置店 / 紹介店 / 運営手動（完全分離） -->
        <div style="display:flex;gap:8px;flex-wrap:wrap;border-bottom:2px solid #e2e8f0;padding-bottom:12px;margin-bottom:14px;">
          <button type="button" class="vsq-main-tab" data-tab="partner" style="padding:10px 18px;border-radius:10px;font-size:14px;font-weight:900;cursor:pointer;border:2px solid ${state.activeTab === "partner" ? "#0284c7" : "#cbd5e1"};background:${state.activeTab === "partner" ? "#0284c7" : "#f8fafc"};color:${state.activeTab === "partner" ? "#fff" : "#334155"};">
            🏢 設置店（契約店舗） <span style="margin-left:6px;padding:2px 8px;border-radius:999px;font-size:12px;background:${state.activeTab === "partner" ? "rgba(255,255,255,0.22)" : "#e2e8f0"};">${partnerCount}</span>
          </button>
          <button type="button" class="vsq-main-tab" data-tab="referral" style="padding:10px 18px;border-radius:10px;font-size:14px;font-weight:900;cursor:pointer;border:2px solid ${state.activeTab === "referral" ? "#d97706" : "#cbd5e1"};background:${state.activeTab === "referral" ? "#d97706" : "#f8fafc"};color:${state.activeTab === "referral" ? "#fff" : "#334155"};">
            🤝 紹介店（無料紹介先） <span style="margin-left:6px;padding:2px 8px;border-radius:999px;font-size:12px;background:${state.activeTab === "referral" ? "rgba(255,255,255,0.22)" : "#e2e8f0"};">${referralCount}</span>
          </button>
          <button type="button" class="vsq-main-tab" data-tab="manual" style="padding:10px 18px;border-radius:10px;font-size:14px;font-weight:900;cursor:pointer;border:2px solid ${state.activeTab === "manual" ? "#059669" : "#cbd5e1"};background:${state.activeTab === "manual" ? "#059669" : "#f8fafc"};color:${state.activeTab === "manual" ? "#fff" : "#334155"};">
            🛠️ 運営手動・テスト <span style="margin-left:6px;padding:2px 8px;border-radius:999px;font-size:12px;background:${state.activeTab === "manual" ? "rgba(255,255,255,0.22)" : "#e2e8f0"};">${manualCount}</span>
          </button>
        </div>

        <!-- ② 直接検索 ＆ 緊急（納期注意）ショートカット -->
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
          <input id="vsq-search" type="search" class="form-input" value="${esc(state.search)}" placeholder="🔍 店舗名・店舗ID・市町村で直接検索…" style="flex:1;min-width:min(100%,240px);margin:0;padding:9px 12px;font-size:13.5px;">
          ${overdueCount > 0 ? `
            <button type="button" id="vsq-btn-show-overdue" class="btn btn-sm" style="background:#fee2e2;border:1.5px solid #f87171;color:#991b1b;font-weight:800;padding:8px 12px;">
              🚨 納期注意のみ表示（${overdueCount}件）
            </button>
          ` : ""}
          ${showTable ? `
            <button type="button" id="vsq-btn-export-csv" class="btn btn-secondary btn-sm" style="font-weight:800;padding:8px 12px;">📥 表示中をCSV出力</button>
          ` : ""}
        </div>

        <!-- ③ パンくずナビ（都道府県 → 市町村） -->
        ${state.activeTab !== "manual" && !q ? `
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px;margin-bottom:14px;font-size:12.5px;font-weight:800;">
            <button type="button" id="vsq-crumb-root" style="background:none;border:none;color:#0284c7;font-weight:800;cursor:pointer;padding:0;">
              🗾 全国（都道府県を選ぶ）
            </button>
            ${state.selectedPref && state.selectedPref !== "__ALL__" ? `
              <span style="color:#94a3b8;">›</span>
              <button type="button" id="vsq-crumb-pref" style="background:none;border:none;color:#0284c7;font-weight:800;cursor:pointer;padding:0;">
                ${esc(state.selectedPref)}（市町村を選ぶ）
              </button>
            ` : ""}
            ${state.selectedCity && state.selectedCity !== "__ALL__" ? `
              <span style="color:#94a3b8;">›</span>
              <span style="color:#0f172a;">📍 ${esc(state.selectedCity)}</span>
            ` : state.selectedPref === "__ALL__" ? `
              <span style="color:#94a3b8;">›</span>
              <span style="color:#0f172a;">全地域表示中</span>
            ` : ""}
          </div>
        ` : ""}

        <!-- ④ 階層ステップ1：都道府県フォルダ選択 -->
        ${state.activeTab !== "manual" && !q && !state.selectedPref ? `
          <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:12px;padding:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
              <strong style="font-size:14.5px;color:#0f172a;">🗾 ステップ1：都道府県を選んでください（${state.activeTab === "partner" ? "設置店" : "紹介店"} 計${tabItems.length}件）</strong>
              <button type="button" id="vsq-btn-show-all-regions" class="btn btn-secondary btn-sm" style="font-size:12px;font-weight:700;">全地域を一覧で見る</button>
            </div>
            ${state.loading && !state.loadedOnce ? `
              <div style="padding:24px;text-align:center;color:#64748b;font-weight:700;">⏳ データを読み込んでいます…</div>
            ` : prefEntries.length === 0 ? `
              <div style="padding:24px;text-align:center;color:#64748b;">登録データがありません。</div>
            ` : `
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,170px),1fr));gap:10px;">
                ${prefEntries.map(([pref, cnt]) => `
                  <button type="button" class="vsq-pref-card" data-pref="${esc(pref)}" style="text-align:left;padding:14px;border-radius:10px;border:1.5px solid #93c5fd;background:#ffffff;cursor:pointer;display:flex;justify-content:space-between;align-items:center;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
                    <strong style="font-size:14.5px;color:#0f172a;">🗾 ${esc(pref)}</strong>
                    <span style="background:#dbeafe;color:#1d4ed8;font-size:12px;font-weight:900;padding:3px 9px;border-radius:999px;">${cnt}件 ›</span>
                  </button>
                `).join("")}
              </div>
            `}
          </div>
        ` : ""}

        <!-- ⑤ 階層ステップ2：市町村フォルダ選択 -->
        ${state.activeTab !== "manual" && !q && state.selectedPref && state.selectedPref !== "__ALL__" && !state.selectedCity ? `
          <div style="background:#f0f9ff;border:1.5px solid #7dd3fc;border-radius:12px;padding:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
              <strong style="font-size:14.5px;color:#0c4a6e;">📍 ステップ2：${esc(state.selectedPref)} の市町村を選んでください</strong>
              <button type="button" id="vsq-btn-show-all-cities" class="btn btn-secondary btn-sm" style="font-size:12px;font-weight:700;">${esc(state.selectedPref)}内すべてを表示</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:10px;">
              ${cityEntries.map(([city, cnt]) => `
                <button type="button" class="vsq-city-card" data-city="${esc(city)}" style="text-align:left;padding:14px;border-radius:10px;border:1.5px solid #38bdf8;background:#ffffff;cursor:pointer;display:flex;justify-content:space-between;align-items:center;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
                  <strong style="font-size:14px;color:#0f172a;">📍 ${esc(city)}</strong>
                  <span style="background:#e0f2fe;color:#0369a1;font-size:12px;font-weight:900;padding:3px 9px;border-radius:999px;">${cnt}件 ›</span>
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <!-- ⑥ ステップ3：選んだ市町村（または検索結果）の店舗一覧テーブル -->
        ${showTable ? `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${[
                ["all", "すべて"],
                ["new", "🆕 未着手"],
                ["working", "⚙️ 制作中"],
                ["review", "👀 仮納品待ち"],
                ["attention", "✏️ 要対応"],
                ["done", "✅ 完了"]
              ].map(([st, lbl]) => `
                <button type="button" class="vsq-status-pill" data-status="${st}" style="padding:5px 11px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${state.statusFilter === st ? "#0284c7" : "#cbd5e1"};background:${state.statusFilter === st ? "#0284c7" : "#fff"};color:${state.statusFilter === st ? "#fff" : "#334155"};">${lbl}</button>
              `).join("")}
            </div>
            <select id="vsq-sort" style="padding:5px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;">
              <option value="urgency" ${state.sortBy === "urgency" ? "selected" : ""}>並び：納期が近い順</option>
              <option value="newest" ${state.sortBy === "newest" ? "selected" : ""}>並び：新着順</option>
              <option value="shopId" ${state.sortBy === "shopId" ? "selected" : ""}>並び：店舗ID順</option>
            </select>
          </div>

          <div style="overflow-x:auto;border:1px solid #cbd5e1;border-radius:10px;">
            <table style="width:100%;border-collapse:collapse;font-size:12.5px;min-width:720px;">
              <thead>
                <tr style="background:#f1f5f9;border-bottom:1.5px solid #cbd5e1;text-align:left;color:#334155;">
                  <th style="padding:9px 10px;">店舗名（都道府県・市町村・業種）</th>
                  <th style="padding:9px 10px;">内容・写真</th>
                  <th style="padding:9px 10px;">ステータス</th>
                  <th style="padding:9px 10px;">受付日時・目安</th>
                  <th style="padding:9px 10px;text-align:right;">操作</th>
                </tr>
              </thead>
              <tbody>
                ${pageItems.length === 0 ? `
                  <tr><td colspan="5" style="padding:24px;text-align:center;color:#64748b;">該当する店舗・案件はありません。</td></tr>
                ` : pageItems.map((item) => {
                  const sb = statusBadgeMeta(item.bucket, item.rawStatus);
                  const dl = deadlineMeta(item);
                  return `
                    <tr style="border-bottom:1px solid #e2e8f0;background:#ffffff;">
                      <td style="padding:10px;">
                        <div style="font-weight:900;font-size:13.5px;color:#0f172a;">${esc(item.shopName)} <span style="font-size:11px;color:#64748b;font-weight:700;">(${esc(item.shopId)})</span></div>
                        <div style="font-size:11.5px;color:#475569;margin-top:2px;">📍 ${esc(item.prefecture)} ${esc(item.city)} ／ ${esc(item.industry)} ／ ${esc(item.routeLabel)}</div>
                      </td>
                      <td style="padding:10px;max-width:250px;">
                        <div style="font-weight:700;color:#1e293b;word-break:break-word;">${esc(item.title)}</div>
                        <div style="font-size:11px;color:#64748b;">📷 写真 ${item.photoCount}枚</div>
                      </td>
                      <td style="padding:10px;white-space:nowrap;">
                        <span style="display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;background:${sb.bg};color:${sb.color};border:1px solid ${sb.border};">${sb.label}</span>
                      </td>
                      <td style="padding:10px;white-space:nowrap;">
                        <div style="font-size:11.5px;color:#334155;">${esc(formatDateTime(item.createdAt))}</div>
                        <span style="display:inline-block;margin-top:2px;padding:1px 7px;border-radius:6px;font-size:11px;font-weight:800;background:${dl.bg};color:${dl.color};">${dl.text}</span>
                      </td>
                      <td style="padding:10px;text-align:right;white-space:nowrap;">
                        ${item.deliveryReady && item.jobId ? `
                          <a href="/admin/production-api/jobs/${encodeURIComponent(item.jobId)}/media/delivery.mp4" download class="btn btn-sm" style="background:#16a34a;color:#fff;font-weight:800;padding:6px 10px;border-radius:6px;text-decoration:none;margin-right:4px;">⬇️ 本納品</a>
                        ` : ""}
                        <a href="${esc(item.openUrl)}" class="btn btn-primary btn-sm" style="background:#0284c7;color:#fff;font-weight:800;padding:6px 12px;border-radius:6px;text-decoration:none;">
                          ${item.bucket === "new" ? "🎬 制作する ↗" : "👀 確認・承認 ↗"}
                        </a>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:10px;font-size:12.5px;color:#475569;">
            <div>全 <strong>${filtered.length}</strong> 件中 <strong>${filtered.length === 0 ? 0 : startIdx + 1}〜${Math.min(startIdx + state.pageSize, filtered.length)}</strong> 件を表示</div>
            <div style="display:flex;align-items:center;gap:6px;">
              <button type="button" id="vsq-prev-page" class="btn btn-secondary btn-sm" ${state.page <= 1 ? "disabled" : ""} style="padding:4px 10px;">← 前へ</button>
              <span style="font-weight:800;color:#0f172a;">${state.page} / ${totalPages}</span>
              <button type="button" id="vsq-next-page" class="btn btn-secondary btn-sm" ${state.page >= totalPages ? "disabled" : ""} style="padding:4px 10px;">次へ →</button>
            </div>
          </div>
        ` : ""}
      </div>
    `;

    // イベントバインド
    document.getElementById("vsq-btn-refresh")?.addEventListener("click", loadQueueData);
    document.getElementById("vsq-btn-export-csv")?.addEventListener("click", () => exportCsv(filtered));

    root.querySelectorAll(".vsq-main-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-tab") || "partner";
        state.selectedPref = "";
        state.selectedCity = "";
        state.statusFilter = "all";
        state.page = 1;
        render();
      });
    });

    root.querySelectorAll(".vsq-pref-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPref = btn.getAttribute("data-pref") || "";
        state.selectedCity = "";
        state.page = 1;
        render();
      });
    });

    root.querySelectorAll(".vsq-city-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedCity = btn.getAttribute("data-city") || "";
        state.page = 1;
        render();
      });
    });

    document.getElementById("vsq-crumb-root")?.addEventListener("click", () => {
      state.selectedPref = "";
      state.selectedCity = "";
      state.statusFilter = "all";
      state.page = 1;
      render();
    });
    document.getElementById("vsq-crumb-pref")?.addEventListener("click", () => {
      state.selectedCity = "";
      state.page = 1;
      render();
    });
    document.getElementById("vsq-btn-show-all-regions")?.addEventListener("click", () => {
      state.selectedPref = "__ALL__";
      state.selectedCity = "__ALL__";
      state.page = 1;
      render();
    });
    document.getElementById("vsq-btn-show-all-cities")?.addEventListener("click", () => {
      state.selectedCity = "__ALL__";
      state.page = 1;
      render();
    });
    document.getElementById("vsq-btn-show-overdue")?.addEventListener("click", () => {
      state.selectedPref = "__ALL__";
      state.selectedCity = "__ALL__";
      state.statusFilter = "overdue";
      state.page = 1;
      render();
    });

    root.querySelectorAll(".vsq-status-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.statusFilter = btn.getAttribute("data-status") || "all";
        state.page = 1;
        render();
      });
    });

    document.getElementById("vsq-search")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      state.page = 1;
      render();
      const el = document.getElementById("vsq-search");
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    document.getElementById("vsq-sort")?.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      state.page = 1;
      render();
    });
    document.getElementById("vsq-prev-page")?.addEventListener("click", () => {
      if (state.page > 1) { state.page--; render(); }
    });
    document.getElementById("vsq-next-page")?.addEventListener("click", () => {
      if (state.page < totalPages) { state.page++; render(); }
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
