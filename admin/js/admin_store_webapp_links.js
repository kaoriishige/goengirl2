/**
 * 運営管理画面：全ての紹介店舗カードへ「専用WebアプリURL（開く・コピー）」を非破壊で自動付与
 * (admin/js/admin_store_webapp_links.js)
 * - 不可侵ファイル goen_network_manager.js には一切手を加えずに動作
 */
(function () {
  "use strict";

  function buildStoreAppUrl(id) {
    return `${location.origin}/store-app/?store=${encodeURIComponent(String(id || "").trim())}`;
  }

  function injectSpotWebAppLinks() {
    const buttons = document.querySelectorAll("[onclick*='openSpotDetailModal']");
    buttons.forEach((btn) => {
      const card = btn.closest(".spot-card, .card, tr, div[style*='border']");
      if (!card || card.dataset.adminWebappLinkAdded === "1") return;
      const m = String(btn.getAttribute("onclick") || "").match(/openSpotDetailModal(?:DirectInline)?\(['"]([^'"]+)['"]\)/);
      if (!m) return;
      const spotId = m[1];
      const url = buildStoreAppUrl(spotId);
      card.dataset.adminWebappLinkAdded = "1";

      const bar = document.createElement("div");
      bar.style.cssText = "margin-top:8px;padding:7px 10px;background:#f0fdf4;border:1px solid #86efac;border-radius:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;";
      bar.innerHTML = `
        <span style="font-size:11.5px;font-weight:700;color:#166534;word-break:break-all;">📱 Webアプリ: <a href="${url}" target="_blank" rel="noopener" style="color:#15803d;text-decoration:underline;">${url}</a></span>
        <span style="display:inline-flex;gap:6px;flex-shrink:0;">
          <a href="${url}" target="_blank" rel="noopener" style="font-size:11px;font-weight:700;color:#fff;background:#15803d;padding:3px 9px;border-radius:5px;text-decoration:none;">開く ↗</a>
          <button type="button" data-admin-copy-webapp="${url}" style="font-size:11px;font-weight:700;color:#1e40af;background:#ffffff;border:1px solid #93c5fd;padding:3px 9px;border-radius:5px;cursor:pointer;">📋 コピー</button>
        </span>
      `;
      card.appendChild(bar);
    });
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-admin-copy-webapp]");
    if (btn) {
      e.stopPropagation();
      navigator.clipboard.writeText(btn.getAttribute("data-admin-copy-webapp")).then(() => {
        btn.textContent = "✅ コピー済";
        setTimeout(() => { btn.textContent = "📋 コピー"; }, 2000);
      });
    }
  });

  function boot() {
    injectSpotWebAppLinks();
    const obs = new MutationObserver(() => injectSpotWebAppLinks());
    obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
