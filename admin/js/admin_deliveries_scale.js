/**
 * 全国1,000店舗対応：納品済みの動画 管理ボード
 * (admin/js/admin_deliveries_scale.js)
 *
 * - 「🏢 設置店（自店動画）」と「🤝 紹介店（近隣紹介動画）」をトップタブで完全分離
 * - 「都道府県 → 市町村 → 店舗」のドリルダウン構造で、1,000店舗（年48,000本規模）でも最初から全件をダラダラ表示しない
 * - 年月フィルタ・投稿状況フィルタ・店舗名/タイトル直接検索・25件ページネーション対応
 * - 長いFirebase Storage生URLは隠し、「▶ 再生」「⬇️ 保存」「🔗 コピー」「削除」ボタンへ整理
 */
(function () {
  "use strict";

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
    activeTab: "self",      // "self" (設置店・自店動画) | "neighbor" (紹介店・近隣紹介動画)
    selectedPref: "",       // "" = 都道府県一覧 | "__ALL__" = 全地域
    selectedCity: "",       // "" = 市町村一覧 | "__ALL__" = 県内すべて
    selectedShopId: "",     // "" = 店舗一覧 | "__ALL__" = 市町村内すべて | "<shopId>" = 特定店舗
    monthFilter: "ALL",     // "ALL" | "YYYY-MM"
    postFilter: "ALL",      // "ALL" | "unposted" | "posted"
    search: "",
    page: 1,
    pageSize: 25,
    overrides: {},
    overridesLoaded: false,
    overridesLoading: false
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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

    if (!prefecture) {
      if (/Tochigi|Nikko|Nasushiobara|Otawara|Utsunomiya/i.test(raw)) prefecture = "栃木県";
    }

    let city = "";
    const gunMatch = rest.match(/^([^0-9０-９\-－\s,]+?郡)([^0-9０-９\-－\s,]+?[町村])/);
    if (gunMatch) {
      city = gunMatch[2];
    } else {
      const cityMatch = rest.match(/^([^0-9０-９\-－\s,]+?[市区町村])/);
      if (cityMatch) city = cityMatch[1];
    }

    if (!city) {
      if (/Nikko/i.test(raw)) city = "日光市";
      else if (/Nasushiobara/i.test(raw)) city = "那須塩原市";
      else if (/Otawara/i.test(raw)) city = "大田原市";
      else if (/Utsunomiya/i.test(raw)) city = "宇都宮市";
      else city = "その他・未分類";
    }

    return {
      prefecture: prefecture || "地域未設定",
      city
    };
  }

  function ensureOverridesLoaded() {
    if (state.overridesLoaded || state.overridesLoading) return;
    state.overridesLoading = true;
    fetch(OVERRIDES_API, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { overrides: {} }))
      .then((data) => {
        state.overrides = data?.overrides || {};
        state.overridesLoaded = true;
        state.overridesLoading = false;
        render();
      })
      .catch(() => {
        state.overridesLoaded = true;
        state.overridesLoading = false;
      });
  }

  function resolveShopAddress(shopId, shopObj) {
    const ov = state.overrides[shopId] || {};
    if (ov.address) return ov.address;
    if (shopObj?.info?.address) return shopObj.info.address;
    if (shopObj?.info?.area) return shopObj.info.area;
    const companies = window.store?.data?.companies;
    if (Array.isArray(companies)) {
      const hit = companies.find((c) => c && c.id === shopId);
      if (hit?.address) return hit.address;
      if (hit?.area) return hit.area;
    }
    // 店舗名から既知の地域フォールバック
    const name = String(shopObj?.info?.name || ov.name || "");
    if (/那須塩原|那須ミッドシティ/.test(name)) return "栃木県那須塩原市";
    if (/那須/.test(name)) return "栃木県那須町";
    if (/日光/.test(name)) return "栃木県日光市";
    if (/大田原/.test(name)) return "栃木県大田原市";
    if (/宇都宮/.test(name)) return "栃木県宇都宮市";
    return "";
  }

  function normalizeMonth(dateStr) {
    const s = String(dateStr || "").trim();
    const m = s.match(/^(\d{4})[-/](\d{1,2})/);
    if (!m) return "";
    return `${m[1]}-${String(m[2]).padStart(2, "0")}`;
  }

  function collectDeliveries() {
    if (typeof window.getPartnerDb !== "function") return [];
    const db = window.getPartnerDb();
    if (!db || typeof db !== "object") return [];

    const rows = [];
    Object.keys(db).forEach((shopId) => {
      const shop = db[shopId];
      if (!shop || !Array.isArray(shop.deliveries)) return;
      const ov = state.overrides[shopId] || {};
      const shopName = String(shop.info?.name || ov.name || shopId);
      const geo = parsePrefAndCity(resolveShopAddress(shopId, shop));

      shop.deliveries.forEach((d) => {
        if (!d || d.deleted) return;
        const kind = d.type === "neighbor" ? "neighbor" : "self";
        const dateStr = String(d.deliveryDate || "");
        rows.push({
          shopId,
          shopName,
          prefecture: geo.prefecture,
          city: geo.city,
          kind,
          month: normalizeMonth(dateStr),
          deliveryDate: dateStr,
          posted: Boolean(d.posted),
          deliv: d
        });
      });
    });

    // 納品日が新しい順
    rows.sort((a, b) => String(b.deliveryDate || "").localeCompare(String(a.deliveryDate || "")));
    return rows;
  }

  function getTabRows(allRows, tab) {
    return allRows.filter((r) => r.kind === tab);
  }

  function applySubFilters(rows) {
    let list = rows;
    if (state.monthFilter !== "ALL") {
      list = list.filter((r) => r.month === state.monthFilter);
    }
    if (state.postFilter === "unposted") {
      list = list.filter((r) => !r.posted);
    } else if (state.postFilter === "posted") {
      list = list.filter((r) => r.posted);
    }
    const q = state.search.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const hay = `${r.shopName} ${r.shopId} ${r.prefecture} ${r.city} ${r.deliv.title || ""} ${r.deliv.targetShop || ""} ${r.deliv.targetSns || ""}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }

  function prefSortIndex(pref) {
    const idx = PREF_LIST.indexOf(pref);
    return idx >= 0 ? idx : 999;
  }

  function renderPrefCards(rows) {
    const map = new Map();
    for (const r of rows) {
      const key = r.prefecture || "地域未設定";
      if (!map.has(key)) {
        map.set(key, { pref: key, total: 0, unposted: 0, shops: new Set() });
      }
      const g = map.get(key);
      g.total++;
      if (!r.posted) g.unposted++;
      g.shops.add(r.shopId);
    }

    const list = Array.from(map.values()).sort((a, b) => {
      if (a.pref === "地域未設定") return 1;
      if (b.pref === "地域未設定") return -1;
      return prefSortIndex(a.pref) - prefSortIndex(b.pref);
    });

    if (list.length === 0) {
      return `<div style="padding:28px; text-align:center; color:#64748b; background:#f8fafc; border-radius:10px; border:1px dashed #cbd5e1;">該当する納品動画データはありません。</div>`;
    }

    return `
      <div style="margin-bottom:8px; font-size:12px; font-weight:700; color:#475569;">
        📍 都道府県を選択してください（全 ${list.length} エリア / 合計 ${rows.length}本）
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:10px;">
        ${list.map((g) => `
          <button type="button" data-dlv-pref="${esc(g.pref)}"
            style="text-align:left; padding:12px 14px; border-radius:10px; border:1px solid #cbd5e1; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:6px; transition:border-color .15s;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="font-size:14px; color:#0f172a;">📍 ${esc(g.pref)}</strong>
              <span style="font-size:11px; font-weight:800; color:#1d4ed8; background:#dbeafe; padding:2px 8px; border-radius:999px;">${g.total}本</span>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; font-size:11.5px; color:#475569;">
              <span>🏪 ${g.shops.size}店舗</span>
              ${g.unposted > 0 ? `<span style="color:#b45309; font-weight:700;">○ 未投稿 ${g.unposted}本</span>` : `<span style="color:#15803d;">✔ すべて投稿済</span>`}
            </div>
          </button>
        `).join("")}
      </div>
    `;
  }

  function renderCityCards(rows, pref) {
    const inPref = rows.filter((r) => r.prefecture === pref);
    const map = new Map();
    for (const r of inPref) {
      const key = r.city || "その他・未分類";
      if (!map.has(key)) {
        map.set(key, { city: key, total: 0, unposted: 0, shops: new Set() });
      }
      const g = map.get(key);
      g.total++;
      if (!r.posted) g.unposted++;
      g.shops.add(r.shopId);
    }

    const list = Array.from(map.values()).sort((a, b) => b.total - a.total || a.city.localeCompare(b.city, "ja"));

    return `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <div style="font-size:12px; font-weight:700; color:#475569;">
          🏙️ ${esc(pref)} の市町村を選択してください（${list.length} 市町村 / ${inPref.length}本）
        </div>
        <button type="button" data-dlv-city="__ALL__"
          style="padding:5px 10px; border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc; color:#0f172a; font-size:11.5px; font-weight:700; cursor:pointer;">
          ${esc(pref)}の動画をすべて表示（${inPref.length}本）
        </button>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:10px;">
        ${list.map((g) => `
          <button type="button" data-dlv-city="${esc(g.city)}"
            style="text-align:left; padding:12px 14px; border-radius:10px; border:1px solid #cbd5e1; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="font-size:14px; color:#0f172a;">🏙️ ${esc(g.city)}</strong>
              <span style="font-size:11px; font-weight:800; color:#0f766e; background:#ccfbf1; padding:2px 8px; border-radius:999px;">${g.total}本</span>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; font-size:11.5px; color:#475569;">
              <span>🏪 ${g.shops.size}店舗</span>
              ${g.unposted > 0 ? `<span style="color:#b45309; font-weight:700;">○ 未投稿 ${g.unposted}本</span>` : `<span style="color:#15803d;">✔ すべて投稿済</span>`}
            </div>
          </button>
        `).join("")}
      </div>
    `;
  }

  function renderShopCards(rows, pref, city) {
    const inCity = rows.filter((r) => r.prefecture === pref && r.city === city);
    const map = new Map();
    for (const r of inCity) {
      if (!map.has(r.shopId)) {
        map.set(r.shopId, {
          shopId: r.shopId,
          shopName: r.shopName,
          total: 0,
          unposted: 0,
          latestDate: r.deliveryDate || ""
        });
      }
      const g = map.get(r.shopId);
      g.total++;
      if (!r.posted) g.unposted++;
      if ((r.deliveryDate || "") > g.latestDate) g.latestDate = r.deliveryDate || "";
    }

    const list = Array.from(map.values()).sort((a, b) => b.total - a.total || a.shopName.localeCompare(b.shopName, "ja"));

    return `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <div style="font-size:12px; font-weight:700; color:#475569;">
          🏪 ${esc(pref)} ${esc(city)} の店舗を選択してください（${list.length}店舗 / ${inCity.length}本）
        </div>
        <button type="button" data-dlv-shop="__ALL__"
          style="padding:5px 10px; border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc; color:#0f172a; font-size:11.5px; font-weight:700; cursor:pointer;">
          ${esc(city)}の動画をすべて表示（${inCity.length}本）
        </button>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:10px;">
        ${list.map((g) => `
          <button type="button" data-dlv-shop="${esc(g.shopId)}"
            style="text-align:left; padding:12px 14px; border-radius:10px; border:1px solid #cbd5e1; background:#ffffff; cursor:pointer; display:flex; flex-direction:column; gap:6px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
              <div>
                <strong style="font-size:13.5px; color:#0f172a; display:block;">${esc(g.shopName)}</strong>
                <span style="font-size:11px; color:#64748b;">ID: ${esc(g.shopId)}</span>
              </div>
              <span style="font-size:11px; font-weight:800; color:#4338ca; background:#e0e7ff; padding:2px 8px; border-radius:999px; white-space:nowrap;">${g.total}本</span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; color:#475569;">
              <span>${g.unposted > 0 ? `<strong style="color:#b45309;">○ 未投稿 ${g.unposted}本</strong>` : `<span style="color:#15803d;">✔ すべて投稿済</span>`}</span>
              <span style="font-size:11px; color:#64748b;">最新: ${esc(g.latestDate || "-")}</span>
            </div>
          </button>
        `).join("")}
      </div>
    `;
  }

  function renderDeliveryTable(rows) {
    if (rows.length === 0) {
      return `<div style="padding:28px; text-align:center; color:#64748b; background:#f8fafc; border-radius:10px; border:1px dashed #cbd5e1;">該当する納品動画データはありません。</div>`;
    }

    const totalPages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const startIdx = (state.page - 1) * state.pageSize;
    const pageRows = rows.slice(startIdx, startIdx + state.pageSize);

    const tbodyHtml = pageRows.map((item) => {
      const d = item.deliv;
      const typeBadge = item.kind === "neighbor"
        ? `<span style="background:#fef3c7; color:#92400e; padding:2px 7px; border-radius:4px; font-size:11px; font-weight:700; white-space:nowrap;">🤝 近隣紹介</span>`
        : `<span style="background:#fee2e2; color:#991b1b; padding:2px 7px; border-radius:4px; font-size:11px; font-weight:700; white-space:nowrap;">🏢 自店動画</span>`;

      const targetInfo = item.kind === "neighbor" && d.targetShop
        ? `<strong>${esc(d.targetShop)}</strong>${d.targetSns ? `<br><small style="color:#0284c7;">${esc(d.targetSns)}</small>` : ""}`
        : `<span style="color:#94a3b8;">自店のみ</span>`;

      const postedBadge = item.posted
        ? `<span class="status-pill status-active" style="font-size:11px; white-space:nowrap;">✔ 投稿完了</span>`
        : `<span class="status-pill status-pending" style="font-size:11px; white-space:nowrap;">○ 未投稿</span>`;

      const src = String(d.videoSrc || "").trim();
      const videoActions = src
        ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">
             <a href="${esc(src)}" target="_blank" rel="noopener noreferrer"
                style="display:inline-flex; align-items:center; gap:3px; padding:3px 8px; border-radius:6px; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:11px; font-weight:700; text-decoration:none;">▶ 動画再生</a>
             <a href="${esc(src)}" download target="_blank" rel="noopener noreferrer"
                style="display:inline-flex; align-items:center; gap:3px; padding:3px 8px; border-radius:6px; background:#f0fdf4; color:#15803d; border:1px solid #bbf7d0; font-size:11px; font-weight:700; text-decoration:none;">⬇️ 保存</a>
             <button type="button" data-dlv-copy="${esc(src)}"
                style="padding:3px 8px; border-radius:6px; background:#f8fafc; color:#475569; border:1px solid #cbd5e1; font-size:11px; font-weight:700; cursor:pointer;">🔗 URLコピー</button>
           </div>`
        : `<small style="color:#94a3b8;">動画URL未設定</small>`;

      return `
        <tr>
          <td style="min-width:140px;">
            <strong style="font-size:12.5px; color:#0f172a;">${esc(item.shopName)}</strong>
            <div style="font-size:11px; color:#64748b; margin-top:2px;">📍 ${esc(item.prefecture)} ${esc(item.city)}</div>
          </td>
          <td>${typeBadge}</td>
          <td style="min-width:240px;">
            <div style="font-weight:700; font-size:12.5px; color:#0f172a;">${esc(d.title || "無題")}</div>
            ${videoActions}
          </td>
          <td style="font-size:12px;">${targetInfo}</td>
          <td style="white-space:nowrap;"><small style="color:#334155;">${esc(item.deliveryDate || "-")}</small></td>
          <td>${postedBadge}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn btn-secondary btn-sm" style="color:#d9381e;" onclick="deleteDeliveryVideo('${esc(item.shopId)}', '${esc(d.id)}')">削除</button>
          </td>
        </tr>
      `;
    }).join("");

    const paginationHtml = totalPages > 1
      ? `<div style="display:flex; justify-content:space-between; align-items:center; padding:10px 4px 2px; font-size:12px; color:#475569;">
           <span>全 ${rows.length}本中 ${startIdx + 1}〜${Math.min(rows.length, startIdx + state.pageSize)}本を表示</span>
           <div style="display:flex; gap:6px; align-items:center;">
             <button type="button" data-dlv-page="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""}
               style="padding:4px 10px; border-radius:6px; border:1px solid #cbd5e1; background:#fff; cursor:pointer;">◀ 前へ</button>
             <span>${state.page} / ${totalPages}</span>
             <button type="button" data-dlv-page="${state.page + 1}" ${state.page >= totalPages ? "disabled" : ""}
               style="padding:4px 10px; border-radius:6px; border:1px solid #cbd5e1; background:#fff; cursor:pointer;">次へ ▶</button>
           </div>
         </div>`
      : `<div style="padding:8px 4px 0; font-size:11.5px; color:#64748b;">全 ${rows.length}本を表示中</div>`;

    return `
      <div class="table-container" style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>対象店舗・地域</th>
              <th>動画種別</th>
              <th>タイトル・動画操作</th>
              <th>紹介先店舗 / アカウント</th>
              <th>納品日</th>
              <th>店舗投稿</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${tbodyHtml}
          </tbody>
        </table>
      </div>
      ${paginationHtml}
    `;
  }

  function render() {
    const root = document.getElementById("admin-deliveries-scale-root");
    if (!root) return;
    ensureOverridesLoaded();

    const allRows = collectDeliveries();
    const selfRows = getTabRows(allRows, "self");
    const neighborRows = getTabRows(allRows, "neighbor");
    const selfShops = new Set(selfRows.map((r) => r.shopId)).size;
    const neighborShops = new Set(neighborRows.map((r) => r.shopId)).size;
    const selfUnposted = selfRows.filter((r) => !r.posted).length;
    const neighborUnposted = neighborRows.filter((r) => !r.posted).length;

    const tabRows = state.activeTab === "neighbor" ? neighborRows : selfRows;

    // 年月候補
    const monthSet = new Set();
    tabRows.forEach((r) => { if (r.month) monthSet.add(r.month); });
    const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
    if (state.monthFilter !== "ALL" && !monthSet.has(state.monthFilter)) {
      state.monthFilter = "ALL";
    }

    const filteredRows = applySubFilters(tabRows);
    const hasDirectSearch = state.search.trim().length > 0;

    // パンくず構築
    const crumbs = [
      `<button type="button" data-dlv-crumb="root" style="background:none; border:none; padding:0; color:#1d4ed8; font-weight:700; cursor:pointer; font-size:12px;">🗾 全国（都道府県一覧）</button>`
    ];
    if (state.selectedPref && state.selectedPref !== "__ALL__") {
      crumbs.push(`<span style="color:#94a3b8;">›</span>`);
      crumbs.push(`<button type="button" data-dlv-crumb="pref" style="background:none; border:none; padding:0; color:#1d4ed8; font-weight:700; cursor:pointer; font-size:12px;">${esc(state.selectedPref)}</button>`);
    }
    if (state.selectedCity && state.selectedCity !== "__ALL__") {
      crumbs.push(`<span style="color:#94a3b8;">›</span>`);
      crumbs.push(`<button type="button" data-dlv-crumb="city" style="background:none; border:none; padding:0; color:#1d4ed8; font-weight:700; cursor:pointer; font-size:12px;">${esc(state.selectedCity)}</button>`);
    }
    if (state.selectedShopId && state.selectedShopId !== "__ALL__") {
      const sample = filteredRows.find((r) => r.shopId === state.selectedShopId) || tabRows.find((r) => r.shopId === state.selectedShopId);
      crumbs.push(`<span style="color:#94a3b8;">›</span>`);
      crumbs.push(`<strong style="color:#0f172a; font-size:12px;">🏪 ${esc(sample?.shopName || state.selectedShopId)}</strong>`);
    } else if (state.selectedPref === "__ALL__") {
      crumbs.push(`<span style="color:#94a3b8;">›</span>`);
      crumbs.push(`<strong style="color:#0f172a; font-size:12px;">全地域一覧</strong>`);
    } else if (state.selectedCity === "__ALL__") {
      crumbs.push(`<span style="color:#94a3b8;">›</span>`);
      crumbs.push(`<strong style="color:#0f172a; font-size:12px;">県内すべて</strong>`);
    } else if (state.selectedShopId === "__ALL__") {
      crumbs.push(`<span style="color:#94a3b8;">›</span>`);
      crumbs.push(`<strong style="color:#0f172a; font-size:12px;">市町村内すべて</strong>`);
    }

    // メインボディ決定（初期は都道府県カード → 市町村カード → 店舗カード → 動画テーブル）
    let bodyHtml = "";
    if (hasDirectSearch) {
      bodyHtml = `
        <div style="margin-bottom:8px; font-size:12px; color:#1e40af; font-weight:700;">
          🔎 検索結果「${esc(state.search)}」：${filteredRows.length}本ヒット（全地域から検索）
        </div>
        ${renderDeliveryTable(filteredRows)}
      `;
    } else if (state.selectedPref === "__ALL__") {
      bodyHtml = renderDeliveryTable(filteredRows);
    } else if (!state.selectedPref) {
      bodyHtml = renderPrefCards(filteredRows);
    } else if (state.selectedCity === "__ALL__") {
      bodyHtml = renderDeliveryTable(filteredRows.filter((r) => r.prefecture === state.selectedPref));
    } else if (!state.selectedCity) {
      bodyHtml = renderCityCards(filteredRows, state.selectedPref);
    } else if (state.selectedShopId === "__ALL__") {
      bodyHtml = renderDeliveryTable(filteredRows.filter((r) => r.prefecture === state.selectedPref && r.city === state.selectedCity));
    } else if (!state.selectedShopId) {
      bodyHtml = renderShopCards(filteredRows, state.selectedPref, state.selectedCity);
    } else {
      bodyHtml = renderDeliveryTable(filteredRows.filter((r) => r.shopId === state.selectedShopId));
    }

    root.innerHTML = `
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px; border-bottom:1px solid #e2e8f0; padding-bottom:10px;">
        <button type="button" data-dlv-tab="self"
          style="padding:8px 14px; border-radius:10px; border:2px solid ${state.activeTab === "self" ? "#0f172a" : "#e2e8f0"}; background:${state.activeTab === "self" ? "#0f172a" : "#ffffff"}; color:${state.activeTab === "self" ? "#ffffff" : "#334155"}; font-size:12.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:8px;">
          🏢 設置店（自店動画）
          <span style="font-size:11px; padding:1px 7px; border-radius:999px; background:${state.activeTab === "self" ? "rgba(255,255,255,0.2)" : "#f1f5f9"};">${selfShops}店舗 / ${selfRows.length}本</span>
          ${selfUnposted > 0 ? `<span style="font-size:10.5px; padding:1px 6px; border-radius:999px; background:#fef3c7; color:#92400e;">未投稿 ${selfUnposted}</span>` : ""}
        </button>
        <button type="button" data-dlv-tab="neighbor"
          style="padding:8px 14px; border-radius:10px; border:2px solid ${state.activeTab === "neighbor" ? "#b45309" : "#e2e8f0"}; background:${state.activeTab === "neighbor" ? "#b45309" : "#ffffff"}; color:${state.activeTab === "neighbor" ? "#ffffff" : "#334155"}; font-size:12.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:8px;">
          🤝 紹介店（近隣紹介動画）
          <span style="font-size:11px; padding:1px 7px; border-radius:999px; background:${state.activeTab === "neighbor" ? "rgba(255,255,255,0.2)" : "#f1f5f9"};">${neighborShops}店舗 / ${neighborRows.length}本</span>
          ${neighborUnposted > 0 ? `<span style="font-size:10.5px; padding:1px 6px; border-radius:999px; background:#fef3c7; color:#92400e;">未投稿 ${neighborUnposted}</span>` : ""}
        </button>
        <button type="button" data-dlv-unposted-all="1"
          style="margin-left:auto; padding:7px 12px; border-radius:10px; border:1px solid #fcd34d; background:#fffbeb; color:#92400e; font-size:12px; font-weight:800; cursor:pointer;">
          ⚠️ 未投稿だけ全地域から表示
        </button>
      </div>

      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px;">
        <input type="search" id="admin-dlv-search-input" value="${esc(state.search)}"
          placeholder="🔎 店舗名・ID・動画タイトル・紹介先で即検索..."
          style="flex:1; min-width:220px; padding:7px 11px; border:1px solid #cbd5e1; border-radius:8px; font-size:12.5px;">
        <select id="admin-dlv-month-select" style="padding:7px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:12px; background:#fff;">
          <option value="ALL">📅 すべての年月</option>
          ${months.map((m) => `<option value="${esc(m)}" ${state.monthFilter === m ? "selected" : ""}>📅 ${esc(m)}</option>`).join("")}
        </select>
        <select id="admin-dlv-post-select" style="padding:7px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:12px; background:#fff;">
          <option value="ALL" ${state.postFilter === "ALL" ? "selected" : ""}>投稿状況：すべて</option>
          <option value="unposted" ${state.postFilter === "unposted" ? "selected" : ""}>○ 未投稿のみ</option>
          <option value="posted" ${state.postFilter === "posted" ? "selected" : ""}>✔ 投稿完了のみ</option>
        </select>
      </div>

      ${!hasDirectSearch ? `
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:12px; padding:7px 10px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
          ${crumbs.join(" ")}
        </div>
      ` : ""}

      <div>${bodyHtml}</div>
    `;

    bindEvents(root);
  }

  function bindEvents(root) {
    root.querySelectorAll("[data-dlv-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-dlv-tab") || "self";
        state.selectedPref = "";
        state.selectedCity = "";
        state.selectedShopId = "";
        state.page = 1;
        render();
      });
    });

    const unpostedBtn = root.querySelector("[data-dlv-unposted-all]");
    if (unpostedBtn) {
      unpostedBtn.addEventListener("click", () => {
        state.selectedPref = "__ALL__";
        state.selectedCity = "";
        state.selectedShopId = "";
        state.postFilter = "unposted";
        state.page = 1;
        render();
      });
    }

    const searchInput = root.querySelector("#admin-dlv-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const val = e.target.value;
        const pos = e.target.selectionStart;
        state.search = val;
        state.page = 1;
        render();
        const nextInput = document.getElementById("admin-dlv-search-input");
        if (nextInput) {
          nextInput.focus();
          if (typeof pos === "number") nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    const monthSelect = root.querySelector("#admin-dlv-month-select");
    if (monthSelect) {
      monthSelect.addEventListener("change", (e) => {
        state.monthFilter = e.target.value || "ALL";
        state.page = 1;
        render();
      });
    }

    const postSelect = root.querySelector("#admin-dlv-post-select");
    if (postSelect) {
      postSelect.addEventListener("change", (e) => {
        state.postFilter = e.target.value || "ALL";
        state.page = 1;
        render();
      });
    }

    root.querySelectorAll("[data-dlv-crumb]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-dlv-crumb");
        if (target === "root") {
          state.selectedPref = "";
          state.selectedCity = "";
          state.selectedShopId = "";
        } else if (target === "pref") {
          state.selectedCity = "";
          state.selectedShopId = "";
        } else if (target === "city") {
          state.selectedShopId = "";
        }
        state.page = 1;
        render();
      });
    });

    root.querySelectorAll("[data-dlv-pref]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPref = btn.getAttribute("data-dlv-pref") || "";
        state.selectedCity = "";
        state.selectedShopId = "";
        state.page = 1;
        render();
      });
    });

    root.querySelectorAll("[data-dlv-city]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedCity = btn.getAttribute("data-dlv-city") || "";
        state.selectedShopId = "";
        state.page = 1;
        render();
      });
    });

    root.querySelectorAll("[data-dlv-shop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedShopId = btn.getAttribute("data-dlv-shop") || "";
        state.page = 1;
        render();
      });
    });

    root.querySelectorAll("[data-dlv-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = Number(btn.getAttribute("data-dlv-page") || 1);
        if (p >= 1) {
          state.page = p;
          render();
        }
      });
    });

    root.querySelectorAll("[data-dlv-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const url = btn.getAttribute("data-dlv-copy") || "";
        if (!url) return;
        try {
          await navigator.clipboard.writeText(url);
          const orig = btn.textContent;
          btn.textContent = "✅ コピー済";
          setTimeout(() => { btn.textContent = orig; }, 1400);
        } catch (_) {
          window.prompt("動画URLをコピーしてください:", url);
        }
      });
    });
  }

  window.GoenAdminDeliveriesScale = {
    render,
    refresh() {
      state.overridesLoaded = false;
      ensureOverridesLoaded();
      render();
    }
  };
})();
