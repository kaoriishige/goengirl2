(function () {
  "use strict";

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseAddressArea(addr) {
    const s = String(addr || "").trim();
    const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
    const prefecture = pm ? pm[1] : "";
    const rest = prefecture ? s.slice(prefecture.length) : s;
    const mm = rest.match(/^([^0-9０-９\-－\s]+?[市区町村郡](?:[^0-9０-９\-－\s]+?[町村])?)/);
    let municipality = mm ? mm[1] : "";
    if (municipality.includes("郡")) {
      const sub = municipality.split("郡")[1];
      if (sub) municipality = sub;
    }
    return { prefecture, municipality };
  }

  function getPartnerContext() {
    let storeId = "";
    let token = "";
    let storeName = "";
    let address = "";

    const qp = new URLSearchParams(location.search);
    const urlToken = qp.get("token");
    if (urlToken) token = String(urlToken).trim();

    // 1. 運営者プレビューの店舗切替プルダウン（最優先）
    const adminSelect = document.getElementById("select-active-partner-shop");
    if (adminSelect && adminSelect.value) {
      storeId = String(adminSelect.value).trim();
    }

    // 2. partner.js の partnerStore / PartnerDB
    if (!storeId && typeof partnerStore !== "undefined" && partnerStore?.currentShopId) {
      storeId = String(partnerStore.currentShopId).trim();
    }
    if (!storeId && window.PartnerDB?.currentShopId) {
      storeId = String(window.PartnerDB.currentShopId).trim();
    }

    // 3. 画面表示中の店舗ID（"ID: C001" 形式）
    if (!storeId) {
      const idEl = document.getElementById("display-partner-shop-id");
      const rawId = String(idEl?.textContent || "").replace(/^ID:\s*/i, "").trim();
      if (rawId && rawId !== "-" && rawId !== "未選択") {
        storeId = rawId;
      }
    }

    // 4. セッションストレージ
    try {
      const sessRaw = sessionStorage.getItem("goen_girl_partner_session");
      if (sessRaw) {
        const sess = JSON.parse(sessRaw);
        if (!storeId && sess?.shopId) storeId = String(sess.shopId).trim();
        if (!storeName && sess?.shopName) storeName = String(sess.shopName).trim();
        if (!token && sess?.token) token = String(sess.token).trim();
      }
    } catch (_) {}

    // 5. URLパラメータ（shopId / shop_id / id）
    if (!storeId) {
      const qid = qp.get("shopId") || qp.get("shop_id") || qp.get("id");
      if (qid) storeId = String(qid).trim();
    }

    // 6. 店舗詳細（店舗名・住所・トークン）を partnerStore / PartnerDB / localStorage から補完
    let shopInfo = null;
    if (typeof partnerStore !== "undefined" && partnerStore?.data) {
      const shop = (storeId && partnerStore.data[storeId]) ||
        (typeof partnerStore.getCurrentShop === "function" ? partnerStore.getCurrentShop() : null);
      if (shop?.info) shopInfo = shop.info;
    }
    if (!shopInfo && window.PartnerDB && typeof window.PartnerDB.getCurrentShop === "function") {
      const shop = window.PartnerDB.getCurrentShop();
      if (shop?.info) shopInfo = shop.info;
    }
    if (!shopInfo && storeId) {
      try {
        const dbRaw = localStorage.getItem("goen_girl_partner_db");
        if (dbRaw) {
          const db = JSON.parse(dbRaw);
          if (db?.[storeId]?.info) shopInfo = db[storeId].info;
        }
      } catch (_) {}
    }

    if (shopInfo) {
      if (!storeName && shopInfo.name) storeName = String(shopInfo.name).trim();
      if (!address && shopInfo.address) address = String(shopInfo.address).trim();
      if (!token && shopInfo.token) token = String(shopInfo.token).trim();
    }

    if (!storeName) {
      const nameEl = document.getElementById("display-partner-shop-name");
      const rawName = String(nameEl?.textContent || "").trim();
      if (rawName && rawName !== "提携店舗") storeName = rawName;
    }

    try {
      if (!token) {
        token = String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
      }
    } catch (_) {}

    return { storeId, token, storeName, address };
  }

  let editingCouponId = "";
  let defaultArea = { storeId: "", storeName: "", prefecture: "", municipality: "", address: "" };

  function ensureShell() {
    const tab = document.getElementById("tab-partner-coupon-manage");
    if (!tab) return null;
    if (!tab.dataset.initialized) {
      tab.dataset.initialized = "1";
      tab.innerHTML = `
        <div class="card" style="max-width:760px;margin:0 auto 18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <div>
              <span style="display:inline-block;background:#fef3c7;color:#92400e;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:6px;">
                🎟️ ご縁クーポン管理（複数入力可・来店回数制限なし）
              </span>
              <h2 style="margin:0;font-size:20px;color:#0f172a;">自店の割引クーポン登録・管理</h2>
            </div>
            <button type="button" id="pcm-reload-btn" class="btn btn-secondary btn-sm">🔄 再読み込み</button>
          </div>
          <p id="pcm-store-meta" style="margin:0 0 8px;font-size:13px;color:#475569;">店舗情報を確認中…</p>
          <p style="margin:0 0 14px;font-size:13px;color:#64748b;line-height:1.6;">
            ご縁アプリ内の「ご縁クーポン」に表示されます。設置店は複数の割引クーポンを登録でき、会員の来店回数制限はありません（利用された会員の割引クーポンを使用済みにしてください）。
          </p>
          <div id="pcm-auth-status" style="font-size:13px;font-weight:700;margin-bottom:12px;"></div>

          <form id="pcm-form" hidden>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding:8px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">
              <strong id="pcm-form-mode" style="font-size:13px;color:#0f172a;">➕ 新しい割引クーポンを追加登録</strong>
              <button type="button" id="pcm-cancel-edit-btn" class="btn btn-secondary btn-sm" hidden>新規追加に戻る</button>
            </div>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:14px;">
              <div style="font-size:11.5px;font-weight:800;color:#475569;margin-bottom:8px;">🏪 店舗登録情報（自動登録）</div>
              <div style="display:grid;grid-template-columns:140px 1fr;gap:8px;margin-bottom:8px;">
                <div>
                  <label for="pcm-store-id" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗ID</label>
                  <input id="pcm-store-id" class="form-input" readonly style="background:#eef2f6;color:#475569;font-family:monospace;font-size:12.5px;padding:7px 10px;">
                </div>
                <div>
                  <label for="pcm-store-name" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗名</label>
                  <input id="pcm-store-name" class="form-input" required maxlength="200" readonly style="background:#eef2f6;color:#0f172a;font-weight:700;font-size:13px;padding:7px 10px;">
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
                <div>
                  <label for="pcm-prefecture" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">都道府県</label>
                  <input id="pcm-prefecture" class="form-input" required maxlength="30" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
                </div>
                <div>
                  <label for="pcm-municipality" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">市町村</label>
                  <input id="pcm-municipality" class="form-input" required maxlength="60" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
                </div>
              </div>
              <div>
                <label for="pcm-address" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗住所</label>
                <input id="pcm-address" class="form-input" maxlength="300" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
              </div>
            </div>
            <div style="margin-bottom:12px;">
              <label for="pcm-product" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">商品名（割引対象となる商品・メニュー名）</label>
              <input id="pcm-product" class="form-input" required maxlength="80" placeholder="例：ご宿泊料金 / ランチセット / カフェメニュー">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
              <div>
                <label for="pcm-discount" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">割引金額（円 / 1P=1円）</label>
                <input id="pcm-discount" class="form-input" type="number" min="1" max="100000" required placeholder="例：500">
              </div>
              <div>
                <label for="pcm-expires" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">有効期限</label>
                <input id="pcm-expires" class="form-input" type="date" required>
              </div>
            </div>
            <button type="submit" id="pcm-submit-btn" class="btn btn-primary" style="width:100%;">💾 この割引クーポンを登録する</button>
            <p id="pcm-form-status" style="font-size:13px;font-weight:700;margin-top:10px;min-height:20px;"></p>
          </form>
        </div>

        <div class="card" id="pcm-list-card" style="max-width:760px;margin:0 auto;" hidden>
          <h3 style="margin:0 0 12px;font-size:16px;color:#0f172a;">📱 登録中の割引クーポン一覧（ご縁アプリ掲載中）</h3>
          <div id="pcm-coupon-list"></div>
        </div>
      `;

      tab.querySelector("#pcm-reload-btn").onclick = () => loadPartnerCouponTab();
      tab.querySelector("#pcm-cancel-edit-btn").onclick = () => resetFormToNew(tab);
    }
    return tab;
  }

  function resetFormToNew(tab) {
    editingCouponId = "";
    tab.querySelector("#pcm-form-mode").textContent = "➕ 新しい割引クーポンを追加登録";
    tab.querySelector("#pcm-cancel-edit-btn").hidden = true;
    tab.querySelector("#pcm-submit-btn").textContent = "💾 この割引クーポンを登録する";
    tab.querySelector("#pcm-store-id").value = defaultArea.storeId;
    tab.querySelector("#pcm-store-name").value = defaultArea.storeName;
    tab.querySelector("#pcm-prefecture").value = defaultArea.prefecture;
    tab.querySelector("#pcm-municipality").value = defaultArea.municipality;
    tab.querySelector("#pcm-address").value = defaultArea.address;
    tab.querySelector("#pcm-product").value = "";
    tab.querySelector("#pcm-discount").value = "";
    tab.querySelector("#pcm-expires").value = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  }

  function renderCouponList(tab, coupons, ctx) {
    const listCard = tab.querySelector("#pcm-list-card");
    const listEl = tab.querySelector("#pcm-coupon-list");
    const formStatus = tab.querySelector("#pcm-form-status");
    listCard.hidden = false;

    if (!Array.isArray(coupons) || !coupons.length) {
      listEl.innerHTML = '<p style="margin:0;font-size:13px;color:#64748b;">まだ登録されている割引クーポンはありません。上のフォームから追加してください。</p>';
      return;
    }

    listEl.innerHTML = "";
    coupons.forEach((c) => {
      const box = document.createElement("div");
      box.style.cssText = "background:linear-gradient(135deg,#fff7ed,#ffedd5);border:2px dashed #f97316;border-radius:12px;padding:14px 16px;margin-bottom:12px;";
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="font-size:16px;font-weight:800;color:#0f172a;">${escapeHtml(c.storeName)}</div>
            <div style="font-size:12px;color:#9a3412;margin:2px 0 6px;">📍 ${escapeHtml(c.address || `${c.prefecture} ${c.municipality}`)}</div>
            <div style="font-size:14.5px;font-weight:700;color:#c2410c;">対象：${escapeHtml(c.productName)}</div>
            <div style="font-size:19px;font-weight:900;color:#ea580c;margin:3px 0;">${Number(c.discountYen || 0).toLocaleString()}円引き（${Number(c.discountYen || 0).toLocaleString()}P使用）</div>
            <div style="font-size:12px;color:#7c2d12;">有効期限：${escapeHtml(c.expiresAt)} まで ／ 来店回数制限なし</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" data-act="edit" class="btn btn-secondary btn-sm">✏️ 編集</button>
            <button type="button" data-act="delete" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;">🗑️ 削除</button>
          </div>
        </div>
      `;

      box.querySelector("[data-act='edit']").onclick = () => {
        editingCouponId = c.couponId || "";
        tab.querySelector("#pcm-form-mode").textContent = `✏️ 「${c.productName}」を編集中`;
        tab.querySelector("#pcm-cancel-edit-btn").hidden = false;
        tab.querySelector("#pcm-submit-btn").textContent = "💾 この変更を保存する";
        tab.querySelector("#pcm-store-name").value = c.storeName || defaultArea.storeName;
        tab.querySelector("#pcm-prefecture").value = c.prefecture || defaultArea.prefecture;
        tab.querySelector("#pcm-municipality").value = c.municipality || defaultArea.municipality;
        tab.querySelector("#pcm-address").value = c.address || defaultArea.address;
        tab.querySelector("#pcm-product").value = c.productName || "";
        tab.querySelector("#pcm-discount").value = c.discountYen || "";
        tab.querySelector("#pcm-expires").value = c.expiresAt || "";
        tab.querySelector("#pcm-form").scrollIntoView({ behavior: "smooth", block: "start" });
      };

      box.querySelector("[data-act='delete']").onclick = async () => {
        if (!window.confirm(`「${c.productName}（${Number(c.discountYen).toLocaleString()}円引き）」を削除しますか？`)) return;
        formStatus.style.color = "#475569";
        formStatus.textContent = "削除中…";
        try {
          const delRes = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "delete_coupon",
              storeId: ctx.storeId,
              token: ctx.token,
              couponId: c.couponId || "",
            }),
          });
          const delData = await delRes.json().catch(() => ({}));
          if (!delRes.ok || !delData.ok) throw new Error(delData.error || "削除に失敗しました。");
          formStatus.style.color = "#15803d";
          formStatus.textContent = "割引クーポンを削除しました。";
          if (editingCouponId && editingCouponId === c.couponId) resetFormToNew(tab);
          loadPartnerCouponTab();
        } catch (err) {
          formStatus.style.color = "#b91c1c";
          formStatus.textContent = "⚠️ " + (err?.message || "削除に失敗しました。");
        }
      };

      listEl.appendChild(box);
    });
  }

  async function loadPartnerCouponTab() {
    const tab = ensureShell();
    if (!tab) return;
    const ctx = getPartnerContext();
    const metaEl = tab.querySelector("#pcm-store-meta");
    const authStatus = tab.querySelector("#pcm-auth-status");
    const form = tab.querySelector("#pcm-form");
    const formStatus = tab.querySelector("#pcm-form-status");

    if (!ctx.storeId) {
      metaEl.textContent = "店舗情報が読み込まれていません。";
      authStatus.style.color = "#b91c1c";
      authStatus.textContent = "⚠️ 提携店舗としてログイン後にご利用ください。";
      form.hidden = true;
      return;
    }

    metaEl.textContent = `店舗ID：${ctx.storeId}${ctx.storeName ? " ／ " + ctx.storeName : ""}`;
    authStatus.style.color = "#475569";
    authStatus.textContent = "クーポン情報を読み込み中…";

    try {
      let url = `/api/coupons?action=manage-info&storeId=${encodeURIComponent(ctx.storeId)}${ctx.token ? "&token=" + encodeURIComponent(ctx.token) : ""}`;
      let res = await fetch(url, { cache: "no-store" });
      let data = await res.json().catch(() => ({}));
      if (res.status === 401 || !data.ok) {
        const tokRes = await fetch("/api/coupons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "issue_manage_token",
            storeId: ctx.storeId,
            storeName: ctx.storeName || ctx.storeId,
            address: ctx.address || "",
            storeType: "panel",
          }),
        });
        const tokData = await tokRes.json().catch(() => ({}));
        if (tokRes.ok && tokData.ok && tokData.token) {
          ctx.token = tokData.token;
          url = `/api/coupons?action=manage-info&storeId=${encodeURIComponent(ctx.storeId)}&token=${encodeURIComponent(ctx.token)}`;
          res = await fetch(url, { cache: "no-store" });
          data = await res.json().catch(() => ({}));
        }
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "店舗認証が確認できませんでした。再ログインしてください。");
      }

      const st = data.store || {};
      let mapStore = null;
      if (!ctx.address || !ctx.storeName || ctx.storeName === ctx.storeId) {
        mapStore = await fetch(`/api/goen-map/stores/${encodeURIComponent(ctx.storeId)}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }
      const cleanName = (val) => {
        const v = String(val || "").trim();
        return v && v !== ctx.storeId ? v : "";
      };
      const resolvedName = cleanName(mapStore?.name) || cleanName(ctx.storeName) || cleanName(st.storeName) || ctx.storeId;
      const resolvedAddr = String(mapStore?.address || ctx.address || st.address || "").trim();
      const area = parseAddressArea(resolvedAddr);
      defaultArea = {
        storeId: ctx.storeId,
        storeName: resolvedName,
        prefecture: st.prefecture || area.prefecture || "",
        municipality: st.municipality || area.municipality || "",
        address: resolvedAddr,
      };
      const applyFieldLock = (el, val) => {
        el.value = val;
        if (val) {
          el.readOnly = true;
          el.style.background = "#eef2f6";
        } else {
          el.readOnly = false;
          el.style.background = "#fff";
        }
      };
      applyFieldLock(tab.querySelector("#pcm-store-name"), defaultArea.storeName);
      applyFieldLock(tab.querySelector("#pcm-prefecture"), defaultArea.prefecture);
      applyFieldLock(tab.querySelector("#pcm-municipality"), defaultArea.municipality);
      applyFieldLock(tab.querySelector("#pcm-address"), defaultArea.address);

      const coupons = Array.isArray(data.coupons) ? data.coupons : (data.coupon ? [data.coupon] : []);
      authStatus.style.color = "#15803d";
      authStatus.textContent = `✅ 接続完了（現在 ${coupons.length} 件の割引クーポンが登録されています）`;
      form.hidden = false;
      if (!editingCouponId) {
        resetFormToNew(tab);
      }
      renderCouponList(tab, coupons, ctx);

      form.onsubmit = async (e) => {
        e.preventDefault();
        formStatus.style.color = "#475569";
        formStatus.textContent = "保存中…";
        try {
          const saveRes = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_coupon",
              storeId: ctx.storeId,
              token: ctx.token,
              couponId: editingCouponId || undefined,
              storeType: "panel",
              storeName: tab.querySelector("#pcm-store-name").value.trim(),
              prefecture: tab.querySelector("#pcm-prefecture").value.trim(),
              municipality: tab.querySelector("#pcm-municipality").value.trim(),
              address: tab.querySelector("#pcm-address").value.trim(),
              productName: tab.querySelector("#pcm-product").value.trim(),
              discountYen: Number(tab.querySelector("#pcm-discount").value),
              expiresAt: tab.querySelector("#pcm-expires").value,
            }),
          });
          const saveData = await saveRes.json().catch(() => ({}));
          if (!saveRes.ok || !saveData.ok) throw new Error(saveData.error || "保存に失敗しました。");
          formStatus.style.color = "#15803d";
          formStatus.textContent = editingCouponId ? "✅ 割引クーポンを更新しました！" : "✅ 新しい割引クーポンを追加登録しました！";
          resetFormToNew(tab);
          loadPartnerCouponTab();
        } catch (err) {
          formStatus.style.color = "#b91c1c";
          formStatus.textContent = "⚠️ " + (err?.message || "保存に失敗しました。");
        }
      };
    } catch (err) {
      authStatus.style.color = "#b91c1c";
      authStatus.textContent = "⚠️ " + (err?.message || "読み込みに失敗しました。");
      form.hidden = true;
    }
  }

  window.loadPartnerCouponTab = loadPartnerCouponTab;

  function activateCouponTabView() {
    const targetPane = document.getElementById("tab-partner-coupon-manage");
    if (targetPane && !targetPane.classList.contains("active")) {
      document.querySelectorAll(".nav-btn[data-tab]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-tab") === "partner-coupon-manage");
      });
      document.querySelectorAll(".tab-pane").forEach((pane) => {
        pane.classList.remove("active");
      });
      targetPane.classList.add("active");
    }
    const titleEl = document.getElementById("current-page-title");
    if (titleEl) {
      titleEl.innerHTML = "<span>④ 自店の割引クーポン登録・管理</span>";
    }
    const backButton = document.getElementById("back-to-dashboard");
    if (backButton) backButton.hidden = false;
  }

  function init() {
    // switchTab 経由で開かれた場合も確実に描画＆タイトル更新
    if (typeof window.switchTab === "function" && !window.switchTab.__couponWrapped) {
      const origSwitchTab = window.switchTab;
      const wrappedSwitchTab = function (tabId) {
        const res = origSwitchTab.apply(this, arguments);
        if (tabId === "partner-coupon-manage") {
          activateCouponTabView();
          loadPartnerCouponTab();
        }
        return res;
      };
      wrappedSwitchTab.__couponWrapped = true;
      window.switchTab = wrappedSwitchTab;
    }

    // 運営者プレビューで店舗を切り替えた際、クーポン画面表示中なら再読込
    if (typeof window.handlePartnerShopSwitch === "function" && !window.handlePartnerShopSwitch.__couponWrapped) {
      const origShopSwitch = window.handlePartnerShopSwitch;
      const wrappedShopSwitch = function () {
        const res = origShopSwitch.apply(this, arguments);
        const tab = document.getElementById("tab-partner-coupon-manage");
        if (tab && tab.classList.contains("active")) {
          editingCouponId = "";
          loadPartnerCouponTab();
        }
        return res;
      };
      wrappedShopSwitch.__couponWrapped = true;
      window.handlePartnerShopSwitch = wrappedShopSwitch;
    }

    const navBtn = document.getElementById("nav-btn-partner-coupon-manage");
    if (navBtn) {
      navBtn.addEventListener("click", () => {
        activateCouponTabView();
        loadPartnerCouponTab();
      });
    }

    // 初期表示時（?tab=partner-coupon-manage 等）に既にアクティブなら即読み込み
    const tab = document.getElementById("tab-partner-coupon-manage");
    if (tab && tab.classList.contains("active")) {
      activateCouponTabView();
      loadPartnerCouponTab();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
