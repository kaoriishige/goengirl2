/**
 * 設置店ポータル：自店専用WebアプリURL表示 ＆ 紹介店Webアプリリンク自動付与
 * (partner/js/partner_webapp_url.js)
 * - 既存の partner.js / partner_spots_list.js には一切手を加えず独立動作
 */
(function () {
  "use strict";

  function hasOfficialHomepage(storeId) {
    return String(storeId || "").trim().toUpperCase() === "C007";
  }

  function buildPublicHomepageUrl(storeId) {
    const id = String(storeId || "").trim();
    if (!id || id === "---") return "";
    if (hasOfficialHomepage(id)) {
      return `${location.origin}/shops/nonnonya/`;
    }
    return "";
  }

  function buildStoreAppUrl(storeId) {
    const id = String(storeId || "").trim();
    if (!id || id === "---") return "";
    if (hasOfficialHomepage(id)) {
      return `${location.origin}/shops/nonnonya/`;
    }
    return `${location.origin}/store-app/?store=${encodeURIComponent(id)}`;
  }

  let lastRenderedShopId = "";

  function updateMyWebAppCard() {
    const card = document.getElementById("card-my-store-webapp-url");
    const input = document.getElementById("input-my-store-webapp-url");
    const openLink = document.getElementById("link-open-my-store-webapp");
    const shortWrap = document.getElementById("wrap-my-store-short-url");
    if (!card || !input || !openLink) return;

    const shopId =
      window.partnerStore?.currentShopId ||
      String(document.getElementById("hero-shop-id")?.textContent || "").trim();
    if (!shopId || shopId === "---") return;
    if (lastRenderedShopId === shopId) return;
    lastRenderedShopId = shopId;

    const urlRow = input.parentElement;
    const titleEl = card.querySelector("strong");
    const badgeEl = titleEl ? titleEl.nextElementSibling : null;
    const descEl = card.querySelector("p");

    if (hasOfficialHomepage(shopId)) {
      const url = buildPublicHomepageUrl(shopId);
      if (input.value !== url) input.value = url;
      openLink.href = url;
      if (urlRow) urlRow.style.display = "flex";
      if (shortWrap) {
        if (shortWrap.dataset.renderedShop !== "C007") {
          shortWrap.innerHTML = `短縮URL（公式HPへ移動）：<a href="${location.origin}/nonnonya" target="_blank" rel="noopener" style="color:#15803d;font-weight:700;">${location.origin}/nonnonya</a>`;
          shortWrap.dataset.renderedShop = "C007";
        }
        shortWrap.style.display = "block";
      }
    } else {
      // 公式ホームページ未制作の設置店：URLは表示せず「ご希望があれば公式ホームページを制作します」と案内
      if (urlRow) urlRow.style.display = "none";
      if (shortWrap) shortWrap.style.display = "none";
      if (titleEl) titleEl.textContent = "公式ホームページ制作";
      if (badgeEl) badgeEl.textContent = "ご希望時制作";
      if (descEl) {
        descEl.innerHTML = `ご希望があれば公式ホームページを制作します。 <button type="button" onclick="if(typeof switchTab==='function') switchTab('inquiry');" style="margin-left:6px;padding:3px 10px;border-radius:6px;border:1px solid #15803d;background:#fff;color:#15803d;font-size:11.5px;font-weight:800;cursor:pointer;">💬 問い合わせフォームへ</button>`;
      }
    }
  }

  window.copyMyStoreWebAppUrl = function () {
    const input = document.getElementById("input-my-store-webapp-url");
    if (!input || !input.value) return;
    navigator.clipboard.writeText(input.value).then(() => {
      alert("公式ホームページのURLをコピーしました！\nInstagram・Googleマップ・公式LINEなどに貼り付けてご利用ください。");
    });
  };

  function injectLinksIntoPartnerSpotCards() {
    const cards = document.querySelectorAll("[onclick*='openPartnerSpotDetail']");
    cards.forEach((btn) => {
      const card = btn.closest(".spot-card, .card, article, div[style*='border-radius']");
      if (!card || card.dataset.webappLinkAdded === "1") return;
      const m = String(btn.getAttribute("onclick") || "").match(/openPartnerSpotDetail\(['"]([^'"]+)['"]\)/);
      if (!m) return;
      const spotId = m[1];
      const appUrl = buildStoreAppUrl(spotId);
      if (!appUrl) return;
      card.dataset.webappLinkAdded = "1";
      const bar = document.createElement("div");
      bar.style.cssText = "margin-top:8px;padding-top:8px;border-top:1px dashed #cbd5e1;display:flex;gap:6px;flex-wrap:wrap;align-items:center;";
      bar.innerHTML = `
        <a href="${appUrl}" target="_blank" rel="noopener" style="font-size:11.5px;font-weight:700;color:#15803d;background:#f0fdf4;border:1px solid #86efac;padding:4px 9px;border-radius:6px;text-decoration:none;">📱 Webアプリを見る ↗</a>
        <button type="button" data-copy-webapp="${appUrl}" style="font-size:11.5px;font-weight:700;color:#1e40af;background:#eff6ff;border:1px solid #93c5fd;padding:4px 9px;border-radius:6px;cursor:pointer;">📋 URLコピー</button>
      `;
      card.appendChild(bar);
    });
  }

  let loadedPostsShopId = "";

  function getPartnerAuthToken() {
    return (
      localStorage.getItem("goen_partner_auth_token_v1") ||
      window.partnerStore?.getCurrentShop?.()?.info?.token ||
      new URLSearchParams(location.search).get("token") ||
      ""
    );
  }

  async function compressPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
      const scale = Math.min(1, 960 / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.width * scale));
      c.height = Math.max(1, Math.round(im.height * scale));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.82);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function escHtml(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  async function loadMyStorePosts(shopId) {
    const box = document.getElementById("list-my-store-posts");
    if (!box || !shopId || shopId === "---") return;
    try {
      const r = await fetch(`/api/store-app?action=bootstrap&storeId=${encodeURIComponent(shopId)}`, { cache: "no-store" });
      const d = await r.json();
      const posts = Array.isArray(d?.store?.posts) ? d.store.posts : [];
      box.innerHTML = posts.length
        ? posts
            .slice(0, 5)
            .map(
              (p) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:12px;">
              <div style="min-width:0;flex:1;"><strong>${escHtml(p.date || "")}</strong> ${escHtml(p.text || "")}</div>
              <button type="button" data-delete-store-post="${escHtml(p.id)}" style="background:#fff;border:1px solid #fca5a5;color:#b91c1c;border-radius:4px;padding:2px 7px;font-size:11px;cursor:pointer;flex-shrink:0;">削除</button>
            </div>`
            )
            .join("")
        : `<div style="font-size:11.5px;color:#64748b;">まだ投稿はありません。</div>`;
    } catch (_) {}
  }

  function bindPostForm() {
    const btn = document.getElementById("btn-submit-store-post");
    if (!btn || btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";
    btn.onclick = async () => {
      const shopId =
        window.partnerStore?.currentShopId ||
        String(document.getElementById("hero-shop-id")?.textContent || "").trim();
      const textEl = document.getElementById("input-store-post-text");
      const fileEl = document.getElementById("input-store-post-photo");
      const stEl = document.getElementById("status-store-post");
      const text = String(textEl?.value || "").trim();
      if (!shopId || shopId === "---") return;
      if (!text) {
        alert("お知らせのひとことを入力してください。");
        return;
      }
      btn.disabled = true;
      stEl.textContent = "⏳ 投稿中…";
      try {
        let photoDataUrl = "";
        if (fileEl?.files?.[0]) {
          photoDataUrl = await compressPhoto(fileEl.files[0]);
        }
        const res = await fetch("/api/store-app", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create_post",
            storeId: shopId,
            partnerToken: getPartnerAuthToken(),
            text,
            photoDataUrl
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "投稿に失敗しました");
        textEl.value = "";
        if (fileEl) fileEl.value = "";
        stEl.textContent = "✅ Webアプリへ公開しました！";
        await loadMyStorePosts(shopId);
      } catch (e) {
        stEl.textContent = "⚠️ " + (e.message || e);
      } finally {
        btn.disabled = false;
      }
    };
  }

  document.addEventListener("click", async (e) => {
    const delBtn = e.target.closest("[data-delete-store-post]");
    if (delBtn) {
      if (!confirm("このお知らせを削除しますか？")) return;
      const shopId =
        window.partnerStore?.currentShopId ||
        String(document.getElementById("hero-shop-id")?.textContent || "").trim();
      const postId = delBtn.getAttribute("data-delete-store-post");
      try {
        const res = await fetch("/api/store-app", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "delete_post",
            storeId: shopId,
            partnerToken: getPartnerAuthToken(),
            postId
          })
        });
        if (res.ok) await loadMyStorePosts(shopId);
      } catch (_) {}
      return;
    }
    const copyBtn = e.target.closest("[data-copy-webapp]");
    if (copyBtn) {
      e.stopPropagation();
      navigator.clipboard.writeText(copyBtn.getAttribute("data-copy-webapp")).then(() => {
        copyBtn.textContent = "✅ コピー済";
        setTimeout(() => { copyBtn.textContent = "📋 URLコピー"; }, 2000);
      });
    }
  });

  function boot() {
    const safeRun = (fn) => {
      try { fn(); } catch (err) { console.warn("[partner_webapp_url] isolated warning:", err?.message || err); }
    };
    const syncAll = () => {
      safeRun(updateMyWebAppCard);
      safeRun(bindPostForm);
      safeRun(injectLinksIntoPartnerSpotCards);
      safeRun(() => {
        const sid = window.partnerStore?.currentShopId || String(document.getElementById("hero-shop-id")?.textContent || "").trim();
        if (sid && sid !== "---" && sid !== loadedPostsShopId) {
          loadedPostsShopId = sid;
          loadMyStorePosts(sid);
        }
      });
    };
    syncAll();
    // MutationObserver による自己書き換え無限ループを防ぐため、軽い定期同期＋クリック後同期のみ使用
    setInterval(syncAll, 2000);
    document.addEventListener("click", (e) => {
      if (e.target.closest(".nav-item, .tab-btn, #select-active-partner-shop")) {
        setTimeout(syncAll, 250);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
