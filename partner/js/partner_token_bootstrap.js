(function () {
  const PARTNER_STORAGE_KEY = "goen_girl_partner_db";
  const AUTH_ENDPOINT = "/.netlify/functions/partner-auth";

  function readPartnerDb() {
    try {
      const raw = localStorage.getItem(PARTNER_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function hasLocalToken(db, token) {
    if (!db || typeof db !== "object" || !token) return false;
    for (const id in db) {
      if (db[id]?.info?.token === token) return true;
    }
    return false;
  }

  function mergeShopRecord(shopId, shopPayload) {
    const db = readPartnerDb();
    // partner.js の PartnerStore.load() は parsed["C001"] の存在を前提にしているため、
    // 初回端末で C001 未作成のまま保存して上書き消去されないよう C001 枠を保持する
    if (!db["C001"] || typeof db["C001"] !== "object") {
      db["C001"] = {
        info: { id: "C001", name: "那須ミッドシティホテル", status: "契約中" },
        deliveries: [],
        neighbors: [],
        inquiries: [],
        reservations: [],
        requests: []
      };
    }
    const existing = db[shopId] && typeof db[shopId] === "object" ? db[shopId] : {};
    db[shopId] = {
      deliveries: [],
      neighbors: [],
      inquiries: [],
      reservations: [],
      requests: [],
      ...existing,
      info: {
        ...(existing.info || {}),
        ...(shopPayload.info || {}),
        id: shopId,
        token: shopPayload.info?.token
      }
    };
    localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(db));
  }

  async function resolveRemoteToken(token) {
    try {
      const res = await fetch(`${AUTH_ENDPOINT}?token=${encodeURIComponent(token)}`, {
        cache: "no-store"
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.ok && data.shopId && data.shop) {
        return data;
      }
    } catch (_) {}
    return null;
  }

  // 1. URLに ?token=... が付いている場合、端末内localStorageに無ければクラウド台帳から補完して再読込
  try {
    const params = new URLSearchParams(window.location.search);
    const urlToken = String(params.get("token") || "").trim();
    if (urlToken) {
      const db = readPartnerDb();
      const reloadKey = `goen_partner_boot_tried_${urlToken}`;
      const lastReload = Number(sessionStorage.getItem(reloadKey) || 0);
      if (!hasLocalToken(db, urlToken) && Date.now() - lastReload > 3000) {
        resolveRemoteToken(urlToken).then((resolved) => {
          if (resolved) {
            mergeShopRecord(resolved.shopId, resolved.shop);
            sessionStorage.setItem(reloadKey, String(Date.now()));
            window.location.reload();
          }
        });
      }
    }
  } catch (_) {}

  // 2. 手動入力ログイン（handleDirectPartnerTokenSubmit）もクラウド照合に対応させる
  document.addEventListener("DOMContentLoaded", () => {
    const origSubmit = window.handleDirectPartnerTokenSubmit;
    if (typeof origSubmit !== "function") return;

    window.handleDirectPartnerTokenSubmit = async function (event) {
      if (event && typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      const inputEl = document.getElementById("input-partner-gate-token");
      const tokenVal = inputEl ? String(inputEl.value || "").trim() : "";
      if (tokenVal && !hasLocalToken(readPartnerDb(), tokenVal)) {
        const resolved = await resolveRemoteToken(tokenVal);
        if (resolved) {
          mergeShopRecord(resolved.shopId, resolved.shop);
          // partnerStore が既にロード済みのため、インメモリ側にも反映してから元の処理を実行
          window.location.href = `${window.location.pathname}?token=${encodeURIComponent(tokenVal)}`;
          return false;
        }
      }
      return origSubmit.call(this, event);
    };
  });

  // 3. 店舗スマホ等から送信された動画制作依頼を運営側クラウド台帳へ確実に同期する
  document.addEventListener("DOMContentLoaded", () => {
    const formRequest = document.getElementById("form-video-request");
    if (!formRequest) return;

    formRequest.addEventListener("submit", () => {
      try {
        const token = localStorage.getItem("goen_partner_auth_token_v1") || "";
        if (!token) return;
        const hpUrl = document.getElementById("req-hp-url")?.value.trim() || "";
        const googleUrl = document.getElementById("req-google-url")?.value.trim() || "";
        const snsUrl = document.getElementById("req-sns-url")?.value.trim() || "";
        if (!hpUrl && !googleUrl && !snsUrl) return;

        const videoWish = document.getElementById("req-video-wish")?.value.trim() || "";
        const submitBtn = formRequest.querySelector('button[type="submit"]');
        const targetSpotName = submitBtn?.getAttribute("data-target-spot-name") || "";
        const shopName = document.getElementById("display-partner-shop-name")?.textContent?.trim() || "";
        const reqId = `REQ_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        fetch("/.netlify/functions/partner-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: reqId,
            token,
            store_name: shopName,
            type: targetSpotName ? "spot" : "self",
            target_spot: targetSpotName,
            hp_url: hpUrl,
            google_url: googleUrl,
            sns_url: snsUrl,
            video_wish: videoWish,
            created_at: new Date().toISOString()
          })
        }).catch(() => {});
      } catch (_) {}
    }, true);
  });
})();
