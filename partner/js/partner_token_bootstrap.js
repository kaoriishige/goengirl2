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

  function purgeLocalToken(token) {
    if (!token) return;
    try {
      const db = readPartnerDb();
      let changed = false;
      for (const id of Object.keys(db)) {
        if (db[id]?.info?.token === token) {
          delete db[id].info.token;
          changed = true;
        }
      }
      if (changed) {
        localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(db));
      }
      if (localStorage.getItem("goen_girl_active_partner_token") === token) {
        localStorage.removeItem("goen_girl_active_partner_token");
      }
    } catch (_) {}
  }

  function showRevokedOverlay(message) {
    const ov = document.getElementById("partner-boot-overlay");
    if (ov) ov.style.display = "none";
    const render = () => {
      if (document.getElementById("partner-token-revoked-lock")) return;
      const lock = document.createElement("div");
      lock.id = "partner-token-revoked-lock";
      lock.style.cssText =
        "position:fixed;inset:0;z-index:999999;background:rgba(15,23,42,0.92);display:flex;align-items:center;justify-content:center;padding:20px;font-family:sans-serif;";
      lock.innerHTML =
        `<div style="max-width:440px;width:100%;background:#fff;border-radius:18px;padding:26px 22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.35);">` +
        `<div style="font-size:40px;margin-bottom:10px;">🔒</div>` +
        `<h2 style="margin:0 0 10px;font-size:18px;color:#b91c1c;font-weight:900;">この管理ページURLは無効化されました</h2>` +
        `<p style="margin:0 0 16px;font-size:13.5px;color:#334155;line-height:1.7;">${String(message || "セキュリティ保護のため、旧URLからのアクセスは停止されています。運営事務局から再発行された新しい管理ページURLをご利用ください。").replace(/</g, "&lt;")}</p>` +
        `<div style="font-size:12px;color:#64748b;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;line-height:1.6;">ご縁ガール運営事務局<br>Email: goengirl.ipc@gmail.com</div>` +
        `</div>`;
      document.body.appendChild(lock);
    };
    if (document.body) render();
    else document.addEventListener("DOMContentLoaded", render);
  }

  async function resolveRemoteTokenDetailed(token) {
    try {
      const res = await fetch(`${AUTH_ENDPOINT}?token=${encodeURIComponent(token)}`, {
        cache: "no-store"
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data && data.ok && data.shopId && data.shop) {
        return { ok: true, status: res.status, data };
      }
      return {
        ok: false,
        status: res.status,
        revoked: Boolean(data?.revoked) || res.status === 401,
        error: data?.error || ""
      };
    } catch (_) {
      return { ok: false, status: 0, revoked: false, error: "" };
    }
  }

  async function resolveRemoteToken(token) {
    const out = await resolveRemoteTokenDetailed(token);
    return out.ok ? out.data : null;
  }

  // 1. URLに ?token=... が付いている場合、初回はクラウド台帳から補完して再読込、2回目以降も最新メタデータ（キャラ画像等）＆失効状態を同期
  try {
    const params = new URLSearchParams(window.location.search);
    const urlToken = String(params.get("token") || "").trim();
    if (urlToken) {
      const db = readPartnerDb();
      const reloadKey = `goen_partner_boot_tried_${urlToken}`;
      const lastReload = Number(sessionStorage.getItem(reloadKey) || 0);
      if (!hasLocalToken(db, urlToken) && Date.now() - lastReload > 3000) {
        resolveRemoteTokenDetailed(urlToken).then((res) => {
          if (res.ok && res.data) {
            mergeShopRecord(res.data.shopId, res.data.shop);
            sessionStorage.setItem(reloadKey, String(Date.now()));
            window.location.reload();
          } else if (res.revoked) {
            purgeLocalToken(urlToken);
            showRevokedOverlay(res.error);
          } else {
            const ov = document.getElementById("partner-boot-overlay");
            if (ov) ov.style.display = "none";
          }
        });
      } else {
        const ov = document.getElementById("partner-boot-overlay");
        if (ov) ov.style.display = "none";
        resolveRemoteTokenDetailed(urlToken).then((res) => {
          if (res.revoked) {
            purgeLocalToken(urlToken);
            showRevokedOverlay(res.error);
            return;
          }
          const resolved = res.ok ? res.data : null;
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
