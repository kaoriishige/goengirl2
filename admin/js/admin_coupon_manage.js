(function () {
  "use strict";

  const PANEL_ID = "admin-coupon-manage-panel";

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const LOCAL_DELETED_KEY = "goen_coupon_admin_deleted_ids";

  function getLocalDeletedSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(LOCAL_DELETED_KEY) || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }

  function addLocalDeletedId(id) {
    try {
      const set = getLocalDeletedSet();
      set.add(id);
      localStorage.setItem(LOCAL_DELETED_KEY, JSON.stringify(Array.from(set)));
    } catch (_) {
      // ignore
    }
  }

  function collectAllLocalSpots() {
    const map = new Map();
    const deletedSet = getLocalDeletedSet();
    try {
      const keys = Object.keys(localStorage || {});
      for (const k of keys) {
        if (!/spot|network/i.test(k) || /compan|deleted/i.test(k)) continue;
        const raw = localStorage.getItem(k);
        if (!raw || (raw[0] !== "[" && raw[0] !== "{")) continue;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          continue;
        }
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.spots)
          ? parsed.spots
          : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const sid = String(item.spot_id || item.id || item.storeId || "").trim();
          if (!sid || !/^[A-Za-z0-9_-]{1,160}$/.test(sid)) continue;
          if (deletedSet.has(sid)) continue;
          const sname = String(item.name || item.store_name || item.facility_name || sid);
          if (sname.includes("那須ミッドシティホテル") || item.storeType === "panel") continue;
          if (!map.has(sid)) {
            map.set(sid, {
              storeId: sid,
              storeName: sname,
              address: item.address || "",
              storeType: item.storeType || "referral",
            });
          }
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return Array.from(map.values());
  }

  function findSpotMeta(rawId) {
    const fallback = { spotId: rawId || "", storeName: "", address: "" };
    if (!rawId) return fallback;
    try {
      const keys = Object.keys(localStorage || {});
      for (const k of keys) {
        if (!/spot|network|company|store/i.test(k)) continue;
        const raw = localStorage.getItem(k);
        if (!raw || (raw[0] !== "[" && raw[0] !== "{")) continue;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          continue;
        }
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.spots)
          ? parsed.spots
          : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          if (
            item.spot_id === rawId ||
            item.id === rawId ||
            item.storeId === rawId ||
            item.name === rawId ||
            item.store_name === rawId
          ) {
            return {
              spotId: item.spot_id || item.id || item.storeId || rawId,
              storeName: item.name || item.store_name || item.facility_name || "",
              address: item.address || "",
            };
          }
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return fallback;
  }

  function extractSpotIdFromModal(modalContent) {
    const dialog = modalContent.closest(".modal-dialog") || modalContent.parentElement || document;
    const codeEl = dialog.querySelector("code");
    const rawId = codeEl ? String(codeEl.textContent || "").trim() : "";
    const meta = findSpotMeta(rawId);
    if (!meta.storeName) {
      const h = dialog.querySelector("h3, h4");
      if (h && h.textContent && !h.textContent.includes("施設詳細")) {
        meta.storeName = h.textContent.trim();
      }
    }
    if (!meta.address) {
      const text = modalContent.textContent || "";
      const m = text.match(/住所[：:\s]*([^\n]+)/);
      if (m && m[1]) meta.address = m[1].trim().slice(0, 120);
    }
    return meta;
  }

  async function copyText(text, btn, doneLabel) {
    const orig = btn.textContent;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      btn.textContent = doneLabel || "✅ コピーしました";
      setTimeout(() => {
        btn.textContent = orig;
      }, 2200);
    } catch (_) {
      window.prompt("以下をコピーしてください：", text);
    }
  }

  async function ensureManageUrl(meta) {
    if (meta.token) {
      return (
        location.origin +
        "/spot/manage.html?spot_id=" +
        encodeURIComponent(meta.storeId) +
        "&token=" +
        encodeURIComponent(meta.token)
      );
    }
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "issue_manage_token",
        storeId: meta.storeId,
        storeName: meta.storeName || meta.storeId,
        address: meta.address || "",
        storeType: meta.storeType === "panel" ? "panel" : "referral",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || !data.token) {
      throw new Error(data.error || "管理URLの取得に失敗しました");
    }
    meta.token = data.token;
    return (
      location.origin +
      "/spot/manage.html?spot_id=" +
      encodeURIComponent(meta.storeId) +
      "&token=" +
      encodeURIComponent(data.token)
    );
  }

  function buildInviteMessage(storeLabel, manageUrl) {
    return (
      `【ご縁ガール】${storeLabel} 様 割引クーポン管理ページのご案内\n\n` +
      `以下の専用ページより、ご縁アプリに掲載する割引クーポン（1種類）をご登録・変更いただけます。\n` +
      `${manageUrl}\n\n` +
      `※商品名・有効期限・割引金額をご入力ください（会員は1日1回、紹介店は通算3回まで利用可能です）。`
    );
  }

  /* =========================================================
     1. 運営管理画面「🎟️ 紹介店管理ページ・クーポン一覧」タブ
     ========================================================= */
  function ensureTabShell() {
    const tab = document.getElementById("tab-referral-coupons");
    if (!tab) return null;
    if (!tab.dataset.initialized) {
      tab.dataset.initialized = "1";
      tab.innerHTML = `
        <div class="card" style="margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
            <div>
              <h2 style="margin:0 0 4px;font-size:18px;color:#0f172a;">🎟️ 紹介店管理ページ・クーポン一覧</h2>
              <p style="margin:0;font-size:12.5px;color:#475569;">
                各紹介店のクーポン管理ページURLをコピーして店舗様へ送付したり、運営画面内からそのまま管理ページを開いて確認・代行登録できます。
              </p>
            </div>
            <button type="button" id="rcm-refresh-btn" class="btn btn-primary btn-sm">🔄 最新情報に更新</button>
          </div>

          <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:12px;margin-bottom:14px;">
            <strong style="display:block;font-size:12.5px;color:#9a3412;margin-bottom:8px;">➕ 店舗IDを指定して管理ページを発行・開く</strong>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <input type="text" id="rcm-manual-id" placeholder="店舗ID（例: SPOT_1760... / C001）"
                style="padding:7px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:12.5px;min-width:220px;">
              <input type="text" id="rcm-manual-name" placeholder="店舗名（任意）"
                style="padding:7px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:12.5px;min-width:180px;">
              <input type="text" id="rcm-manual-addr" placeholder="住所（任意：都道府県市区町村）"
                style="padding:7px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:12.5px;flex:1;min-width:200px;">
              <button type="button" id="rcm-manual-issue-btn" class="btn btn-primary btn-sm" style="background:#d97706;border-color:#d97706;">
                発行して開く
              </button>
            </div>
          </div>

          <div id="rcm-status" style="font-size:12.5px;color:#475569;margin-bottom:10px;">読み込み中...</div>

          <div class="data-table-wrap">
            <table class="data-table" style="width:100%;min-width:780px;">
              <thead>
                <tr>
                  <th>店舗名 / ID</th>
                  <th>エリア・住所</th>
                  <th>登録中の割引クーポン</th>
                  <th>管理ページURL（コピー・送付・閲覧）</th>
                </tr>
              </thead>
              <tbody id="rcm-tbody">
                <tr><td colspan="4" style="text-align:center;color:#64748b;padding:20px;">読み込み中...</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card" id="rcm-preview-card" style="display:none;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <strong id="rcm-preview-title" style="font-size:15px;color:#b45309;">🖥️ 紹介店管理ページ プレビュー</strong>
            <div style="display:flex;gap:8px;align-items:center;">
              <a id="rcm-preview-ext" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">🔗 別タブで開く</a>
              <button type="button" id="rcm-preview-close" class="btn btn-secondary btn-sm">× 閉じる</button>
            </div>
          </div>
          <iframe id="rcm-preview-iframe" title="紹介店管理ページ" style="width:100%;height:640px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;"></iframe>
        </div>
      `;

      tab.querySelector("#rcm-refresh-btn").onclick = () => loadReferralCouponTab();
      tab.querySelector("#rcm-preview-close").onclick = () => {
        tab.querySelector("#rcm-preview-card").style.display = "none";
        tab.querySelector("#rcm-preview-iframe").src = "about:blank";
      };
      tab.querySelector("#rcm-manual-issue-btn").onclick = async () => {
        const sid = tab.querySelector("#rcm-manual-id").value.trim();
        const sname = tab.querySelector("#rcm-manual-name").value.trim();
        const saddr = tab.querySelector("#rcm-manual-addr").value.trim();
        const statusEl = tab.querySelector("#rcm-status");
        if (!sid || !/^[A-Za-z0-9_-]{1,160}$/.test(sid)) {
          statusEl.textContent = "有効な店舗ID（半角英数字・ハイフン・アンダースコア）を入力してください。";
          statusEl.style.color = "#b91c1c";
          return;
        }
        try {
          const url = await ensureManageUrl({ storeId: sid, storeName: sname || sid, address: saddr });
          openTabPreview(tab, sname || sid, url);
          loadReferralCouponTab();
        } catch (err) {
          statusEl.textContent = err?.message || "発行に失敗しました";
          statusEl.style.color = "#b91c1c";
        }
      };
    }
    return tab;
  }

  function openTabPreview(tab, label, url) {
    const card = tab.querySelector("#rcm-preview-card");
    const title = tab.querySelector("#rcm-preview-title");
    const ext = tab.querySelector("#rcm-preview-ext");
    const frame = tab.querySelector("#rcm-preview-iframe");
    title.textContent = `🖥️ ${label} の管理ページ`;
    ext.href = url;
    frame.src = url;
    card.style.display = "block";
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadReferralCouponTab() {
    const tab = ensureTabShell();
    if (!tab) return;
    const statusEl = tab.querySelector("#rcm-status");
    const tbody = tab.querySelector("#rcm-tbody");
    statusEl.style.color = "#475569";
    statusEl.textContent = "紹介店一覧とクーポン情報を取得中...";

    try {
      const merged = new Map();
      const deletedSet = getLocalDeletedSet();
      const res = await fetch("/api/coupons?action=admin-list", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data.deletedIds)) {
          for (const did of data.deletedIds) deletedSet.add(did);
        }
        if (data.ok && Array.isArray(data.items)) {
          for (const item of data.items) {
            if (deletedSet.has(item.storeId) || String(item.storeName || "").includes("那須ミッドシティホテル")) continue;
            merged.set(item.storeId, item);
          }
        }
      }
      for (const local of collectAllLocalSpots()) {
        if (deletedSet.has(local.storeId) || String(local.storeName || "").includes("那須ミッドシティホテル")) continue;
        if (!merged.has(local.storeId)) {
          merged.set(local.storeId, { ...local, token: "", coupon: null });
        }
      }

      const items = Array.from(merged.values());
      if (!items.length) {
        statusEl.textContent = "登録されている紹介店がまだありません。上のフォームから店舗IDを指定して発行するか、紹介店登録フォームから登録してください。";
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:20px;">紹介店データがありません</td></tr>';
        return;
      }

      statusEl.textContent = `全 ${items.length} 件の紹介店・クーポン対象店舗を表示中`;
      tbody.innerHTML = "";

      for (const item of items) {
        const tr = document.createElement("tr");
        const c = item.coupon;
        const couponHtml = c
          ? `<div style="font-weight:700;color:#b45309;">${escapeHtml(c.productName)}（${Number(c.discountYen || 0).toLocaleString()}円引き）</div>
             <div style="font-size:11.5px;color:#64748b;">期限: ${escapeHtml(c.expiresAt)}</div>`
          : `<span style="color:#94a3b8;font-size:12px;">未登録</span>`;

        const addrText = item.address || [item.prefecture, item.municipality].filter(Boolean).join(" ") || "未設定";

        tr.innerHTML = `
          <td>
            <div style="font-weight:800;color:#0f172a;">${escapeHtml(item.storeName || item.storeId)}</div>
            <code style="font-size:11px;color:#64748b;">${escapeHtml(item.storeId)}</code>
          </td>
          <td style="font-size:12px;color:#334155;">${escapeHtml(addrText)}</td>
          <td>${couponHtml}</td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" data-act="copy-url" class="btn btn-primary btn-sm" style="background:#d97706;border-color:#d97706;">📋 URLコピー</button>
              <button type="button" data-act="copy-msg" class="btn btn-secondary btn-sm" style="background:#0f766e;color:#fff;border-color:#0f766e;">✉️ 送付文コピー</button>
              <button type="button" data-act="preview" class="btn btn-secondary btn-sm">🖥️ ここで見る</button>
              <button type="button" data-act="open" class="btn btn-secondary btn-sm">🔗 別タブ</button>
              <button type="button" data-act="delete" class="btn btn-secondary btn-sm" style="background:#dc2626;color:#fff;border-color:#dc2626;">🗑️ 削除</button>
            </div>
          </td>
        `;

        tr.querySelector("[data-act='copy-url']").onclick = async (e) => {
          const btn = e.currentTarget;
          try {
            const url = await ensureManageUrl(item);
            await copyText(url, btn, "✅ コピー済");
          } catch (err) {
            alert(err?.message || "URL発行に失敗しました");
          }
        };
        tr.querySelector("[data-act='copy-msg']").onclick = async (e) => {
          const btn = e.currentTarget;
          try {
            const url = await ensureManageUrl(item);
            await copyText(buildInviteMessage(item.storeName || item.storeId, url), btn, "✅ 送付文コピー済");
          } catch (err) {
            alert(err?.message || "URL発行に失敗しました");
          }
        };
        tr.querySelector("[data-act='preview']").onclick = async () => {
          try {
            const url = await ensureManageUrl(item);
            openTabPreview(tab, item.storeName || item.storeId, url);
          } catch (err) {
            alert(err?.message || "管理ページを開けませんでした");
          }
        };
        tr.querySelector("[data-act='open']").onclick = async () => {
          try {
            const url = await ensureManageUrl(item);
            window.open(url, "_blank", "noopener,noreferrer");
          } catch (err) {
            alert(err?.message || "管理ページを開けませんでした");
          }
        };
        tr.querySelector("[data-act='delete']").onclick = async (e) => {
          const nameLabel = item.storeName || item.storeId;
          if (!window.confirm(`「${nameLabel}」（ID: ${item.storeId}）を紹介店管理ページ・クーポン一覧から削除しますか？\n※この店舗の管理URL・登録クーポンも無効化・削除されます。`)) {
            return;
          }
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = "削除中...";
          try {
            const delRes = await fetch("/api/coupons", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "admin_delete_store", storeId: item.storeId }),
            });
            const delData = await delRes.json().catch(() => ({}));
            if (!delRes.ok || !delData.ok) {
              throw new Error(delData.error || "削除に失敗しました");
            }
            addLocalDeletedId(item.storeId);
            const previewCard = tab.querySelector("#rcm-preview-card");
            const previewIframe = tab.querySelector("#rcm-preview-iframe");
            if (previewIframe && previewIframe.src && previewIframe.src.includes(encodeURIComponent(item.storeId))) {
              if (previewCard) previewCard.style.display = "none";
              previewIframe.src = "about:blank";
            }
            loadReferralCouponTab();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = "🗑️ 削除";
            alert(err?.message || "削除に失敗しました");
          }
        };

        tbody.appendChild(tr);
      }
    } catch (err) {
      statusEl.style.color = "#b91c1c";
      statusEl.textContent = err?.message || "一覧の読み込みに失敗しました";
    }
  }

  /* =========================================================
     2. 店舗詳細モーダル（#modal-spot-detail-content）内パネル
     ========================================================= */
  async function hydratePanel(panel, meta) {
    const statusEl = panel.querySelector("[data-role='status']");
    const urlInput = panel.querySelector("[data-role='url-input']");
    const copyUrlBtn = panel.querySelector("[data-role='copy-url']");
    const copyMsgBtn = panel.querySelector("[data-role='copy-msg']");
    const openLink = panel.querySelector("[data-role='open-link']");
    const togglePreviewBtn = panel.querySelector("[data-role='toggle-preview']");
    const previewWrap = panel.querySelector("[data-role='preview-wrap']");
    const previewFrame = panel.querySelector("[data-role='preview-frame']");
    const couponInfoEl = panel.querySelector("[data-role='coupon-info']");

    if (!meta.spotId || !/^[A-Za-z0-9_-]{1,160}$/.test(meta.spotId)) {
      statusEl.textContent = "店舗IDが取得できないため管理URLを発行できません（ID: " + (meta.spotId || "不明") + "）。";
      statusEl.style.color = "#b91c1c";
      return;
    }

    try {
      const manageUrl = await ensureManageUrl({
        storeId: meta.spotId,
        storeName: meta.storeName || meta.spotId,
        address: meta.address || "",
        storeType: "referral",
      });
      const token = new URL(manageUrl).searchParams.get("token") || "";

      urlInput.value = manageUrl;
      openLink.href = manageUrl;
      copyUrlBtn.disabled = false;
      copyMsgBtn.disabled = false;
      openLink.style.pointerEvents = "auto";
      openLink.style.opacity = "1";
      togglePreviewBtn.disabled = false;
      statusEl.textContent = "紹介店管理ページのURLを取得しました。コピーして店舗様へ送付できます。";
      statusEl.style.color = "#15803d";

      copyUrlBtn.onclick = () => copyText(manageUrl, copyUrlBtn, "✅ URLをコピーしました");
      copyMsgBtn.onclick = () => copyText(buildInviteMessage(meta.storeName || meta.spotId, manageUrl), copyMsgBtn, "✅ 送付文をコピーしました");

      togglePreviewBtn.onclick = () => {
        const isHidden = previewWrap.style.display === "none";
        if (isHidden) {
          if (!previewFrame.src) previewFrame.src = manageUrl;
          previewWrap.style.display = "block";
          togglePreviewBtn.textContent = "▲ 運営画面内の表示を閉じる";
        } else {
          previewWrap.style.display = "none";
          togglePreviewBtn.textContent = "🖥️ 運営画面内で管理ページを見る";
        }
      };

      const infoRes = await fetch(
        "/api/coupons?action=manage-info&storeId=" +
          encodeURIComponent(meta.spotId) +
          "&token=" +
          encodeURIComponent(token),
        { cache: "no-store" }
      );
      const infoData = await infoRes.json().catch(() => ({}));
      if (infoRes.ok && infoData.ok && infoData.coupon) {
        const c = infoData.coupon;
        couponInfoEl.innerHTML =
          `<strong>現在の登録クーポン：</strong>` +
          `${escapeHtml(c.productName)} / <strong>${Number(c.discountYen || 0).toLocaleString()}円引き</strong> / 有効期限：${escapeHtml(c.expiresAt)}`;
        couponInfoEl.style.display = "block";
      } else {
        couponInfoEl.textContent = "現在の登録クーポン：未登録（店舗様または運営画面内から登録できます）";
        couponInfoEl.style.display = "block";
      }
    } catch (err) {
      statusEl.textContent = err?.message || "管理URLの読み込みに失敗しました";
      statusEl.style.color = "#b91c1c";
    }
  }

  function injectIntoModal(modalContent) {
    if (!modalContent || modalContent.querySelector("#" + PANEL_ID)) return;
    const meta = extractSpotIdFromModal(modalContent);

    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.style.cssText =
      "background:#fff7f0;border:2px solid #f59e0b;border-radius:10px;padding:14px 16px;margin-bottom:16px;";
    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <strong style="color:#b45309;font-size:14px;">🎟️ 紹介店クーポン管理ページ（URLコピー送付・閲覧）</strong>
        <span style="font-size:11px;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:999px;font-weight:700;">ID: ${escapeHtml(meta.spotId || "不明")}</span>
      </div>
      <div data-role="status" style="font-size:12px;color:#6b7280;margin-bottom:8px;">管理ページURLを読み込み中...</div>
      <div data-role="coupon-info" style="display:none;font-size:12.5px;color:#374151;background:#fff;border:1px solid #fde68a;border-radius:6px;padding:8px 10px;margin-bottom:10px;"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
        <input type="text" data-role="url-input" readonly onclick="this.select()" value="" placeholder="URL生成中..."
          style="flex:1;min-width:220px;padding:7px 10px;font-size:12px;border:1px solid #d1d5db;border-radius:6px;background:#fff;color:#111827;">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" data-role="copy-url" disabled
          style="padding:7px 12px;border:none;border-radius:6px;background:#d97706;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
          📋 URLをコピー
        </button>
        <button type="button" data-role="copy-msg" disabled
          style="padding:7px 12px;border:none;border-radius:6px;background:#0f766e;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
          ✉️ 送付用案内文をコピー
        </button>
        <a data-role="open-link" href="#" target="_blank" rel="noopener noreferrer"
          style="padding:7px 12px;border-radius:6px;background:#2563eb;color:#fff;font-size:12px;font-weight:700;text-decoration:none;pointer-events:none;opacity:0.5;">
          🔗 別タブで開く
        </a>
        <button type="button" data-role="toggle-preview" disabled
          style="padding:7px 12px;border:1px solid #d97706;border-radius:6px;background:#fff;color:#b45309;font-size:12px;font-weight:700;cursor:pointer;">
          🖥️ 運営画面内で管理ページを見る
        </button>
      </div>
      <div data-role="preview-wrap" style="display:none;margin-top:12px;border:1px solid #fcd34d;border-radius:8px;overflow:hidden;background:#fff;">
        <iframe data-role="preview-frame" title="紹介店クーポン管理ページ" style="width:100%;height:560px;border:0;display:block;"></iframe>
      </div>
    `;

    modalContent.prepend(panel);
    hydratePanel(panel, meta);
  }

  function scan() {
    const el = document.getElementById("modal-spot-detail-content");
    if (el) injectIntoModal(el);
  }

  function init() {
    const navBtn = document.getElementById("nav-btn-referral-coupons");
    if (navBtn) {
      navBtn.addEventListener("click", () => {
        loadReferralCouponTab();
      });
    }
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
  }

  if (document.body) {
    init();
  } else {
    document.addEventListener("DOMContentLoaded", init);
  }
})();
