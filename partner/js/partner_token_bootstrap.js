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
    const incomingInfo = {};
    for (const [k, v] of Object.entries(shopPayload.info || {})) {
      if (v !== undefined && v !== null && v !== "") incomingInfo[k] = v;
    }
    db[shopId] = {
      deliveries: [],
      neighbors: [],
      inquiries: [],
      reservations: [],
      requests: [],
      ...existing,
      info: {
        ...(existing.info || {}),
        ...incomingInfo,
        id: shopId,
        token: shopPayload.info?.token || existing.info?.token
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

  // 1. URLに ?token=... が付いている場合、初回はクラウド台帳から補完して再読込、2回目以降も最新メタデータ（キャラ画像等）を同期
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
          } else {
            const ov = document.getElementById("partner-boot-overlay");
            if (ov) ov.style.display = "none";
          }
        });
      } else {
        const ov = document.getElementById("partner-boot-overlay");
        if (ov) ov.style.display = "none";
        resolveRemoteToken(urlToken).then((resolved) => {
          if (!resolved || !resolved.shopId || !resolved.shop) return;
          mergeShopRecord(resolved.shopId, resolved.shop);
          if (window.partnerStore && window.partnerStore.data && window.partnerStore.data[resolved.shopId]) {
            const nonEmpty = {};
            for (const [k, v] of Object.entries(resolved.shop.info || {})) {
              if (v !== undefined && v !== null && v !== "") nonEmpty[k] = v;
            }
            window.partnerStore.data[resolved.shopId].info = {
              ...(window.partnerStore.data[resolved.shopId].info || {}),
              ...nonEmpty,
              id: resolved.shopId,
              token: resolved.shop.info?.token || urlToken
            };
            if (typeof window.renderAll === "function") window.renderAll();
            if (typeof window.renderPartnerMonthlyVideoSection === "function") window.renderPartnerMonthlyVideoSection();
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

  // 3. 動画制作依頼のクラウド送信は partner/partner.js 側で一括送信・エラー通知するため重複POSTを抑止
})();
