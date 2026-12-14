/**
 * 設置店ポータル：自店専用WebアプリURL表示 ＆ 紹介店Webアプリリンク自動付与
 * (partner/js/partner_webapp_url.js)
 * - 既存の partner.js / partner_spots_list.js には一切手を加えず独立動作
 */
(function () {
  "use strict";

  function buildStoreAppUrl(storeId) {
    const id = String(storeId || "").trim();
    if (!id || id === "---") return "";
    return `${location.origin}/store-app/?store=${encodeURIComponent(id)}`;
  }

  function updateMyWebAppCard() {
    const input = document.getElementById("input-my-store-webapp-url");
    const openLink = document.getElementById("link-open-my-store-webapp");
    const shortWrap = document.getElementById("wrap-my-store-short-url");
    if (!input || !openLink) return;

    const shopId =
      window.partnerStore?.currentShopId ||
      String(document.getElementById("hero-shop-id")?.textContent || "").trim();
    if (!shopId || shopId === "---") return;

    const url = buildStoreAppUrl(shopId);
    if (input.value !== url) input.value = url;
    openLink.href = url;

    if (shortWrap) {
      if (shopId.toUpperCase() === "C007") {
        shortWrap.innerHTML = `短縮URL：<a href="${location.origin}/nonnonya" target="_blank" rel="noopener" style="color:#15803d;font-weight:700;">${location.origin}/nonnonya</a>`;
        shortWrap.style.display = "block";
      } else {
        shortWrap.style.display = "none";
      }
    }
  }

  window.copyMyStoreWebAppUrl = function () {
    const input = document.getElementById("input-my-store-webapp-url");
    if (!input || !input.value) return;
    navigator.clipboard.writeText(input.value).then(() => {
      alert("自店専用WebアプリのURLをコピーしました！\n公式LINEのメニューやホームページに貼り付けてご利用ください。");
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

  document.addEventListener("click", (e) => {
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
    updateMyWebAppCard();
    injectLinksIntoPartnerSpotCards();
    const obs = new MutationObserver(() => {
      updateMyWebAppCard();
      injectLinksIntoPartnerSpotCards();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setInterval(updateMyWebAppCard, 1500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
