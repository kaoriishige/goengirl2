(function () {
  function parseArea(addr) {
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

  async function ensureCouponManageCard(spotId) {
    const box = document.getElementById("modal-complete-coupon-manage-box");
    const linkEl = document.getElementById("modal-complete-manage-link");
    const urlTextEl = document.getElementById("modal-complete-manage-url");
    if (!box || !spotId) return;
    const metaPre = window.__lastSpotRegistrationMeta || {};
    const stepKey = `${spotId}:${metaPre.isOmakase ? "omakase" : (metaPre.videoPlanCount || 1)}`;
    if (box.dataset.issuedKey === stepKey) return;
    box.dataset.issuedKey = stepKey;

    const storeName = document.getElementById("modal-complete-spot-name")?.textContent?.trim() || "";
    const address = document.getElementById("modal-complete-spot-address")?.textContent?.trim() || "";
    const area = parseArea(address);

    try {
      const res = await fetch("/.netlify/functions/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "issue_manage_token",
          storeId: spotId,
          storeName,
          address,
          prefecture: area.prefecture,
          municipality: area.municipality,
          storeType: "referral",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.token) return;
      const manageUrl = `${location.origin}/spot/manage.html?spot_id=${encodeURIComponent(spotId)}&token=${encodeURIComponent(data.token)}`;
      if (linkEl) linkEl.href = manageUrl;
      if (urlTextEl) urlTextEl.textContent = manageUrl;
      box.style.display = "block";

      // 登録メールアドレス宛へ自動メール送信（おまかせ／3本完了／1〜2本登録の3パターン自動分岐）
      const email = document.getElementById("modal-complete-spot-email")?.textContent?.trim() || "";
      const dedicatedUrl = document.getElementById("modal-complete-dedicated-url")?.textContent?.trim() || "";
      const stopUrl = `${location.origin}/spot/stop.html?spot_id=${encodeURIComponent(spotId)}`;
      const meta = window.__lastSpotRegistrationMeta || {};
      const isOmakase = typeof meta.isOmakase === "boolean"
        ? meta.isOmakase
        : Boolean(document.getElementById("spot-video-omakase")?.checked);
      const videoPlanCount = typeof meta.videoPlanCount === "number" ? meta.videoPlanCount : 1;
      const sendKey = `${spotId}:${isOmakase ? "omakase" : videoPlanCount}`;
      const isValidEmailAddress = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (isValidEmailAddress && box.dataset.emailSentKey !== sendKey) {
        box.dataset.emailSentKey = sendKey;
        fetch("/.netlify/functions/spot-confirmation-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            storeName,
            address,
            spotId,
            isOmakase,
            videoPlanCount,
            manageUrl,
            dedicatedUrl,
            stopUrl,
          }),
        }).catch(() => {});
      }
    } catch (_) {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    const dedEl = document.getElementById("modal-complete-dedicated-url");
    if (!dedEl) return;

    const inspect = () => {
      const text = dedEl.textContent || "";
      const m = text.match(/[?&]spot_id=([^&\s]+)/);
      if (m && m[1]) {
        ensureCouponManageCard(decodeURIComponent(m[1]));
      }
    };

    const obs = new MutationObserver(inspect);
    obs.observe(dedEl, { childList: true, characterData: true, subtree: true });
    inspect();

    const copyBtn = document.getElementById("btn-copy-spot-manage-url");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const u = document.getElementById("modal-complete-manage-url")?.textContent?.trim() || "";
        if (!u) return;
        navigator.clipboard?.writeText(u).then(() => alert("管理ページURLをコピーしました：\n" + u)).catch(() => prompt("管理ページURL:", u));
      });
    }
  });
})();
