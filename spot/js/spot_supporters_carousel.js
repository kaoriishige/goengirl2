/**
 * ご縁ガール応援企業・店舗様一覧（横スクロール・カルーセル）
 * (spot/js/spot_supporters_carousel.js)
 *
 * - 既存の紹介登録フォーム（spot.js）には一切干渉せず独立して動作
 * - /api/goen-map/stores および /.netlify/functions/store-wallpaper?type=store-overrides から
 *   設置店舗のキャラクター画像と登録企業・店舗名を取得し、スマホで横スライド表示する
 */
(function () {
  "use strict";

  const MAP_STORES_URL = "/api/goen-map/stores";
  const STORE_OVERRIDES_URL = "/.netlify/functions/store-wallpaper?type=store-overrides";

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolveCustomSupporterPhoto(storeId, name) {
    const sid = String(storeId || "").trim().toUpperCase();
    const sname = String(name || "").trim();
    if (sid === "C001" || sname.includes("那須ミッドシティホテル")) return "img/supporter-nasu-midcity-hotel.jpg";
    if (sid === "C003" || sname.includes("高福寺")) return "img/supporter-koufukuji.jpg";
    if (sid === "C004" || sname.includes("光丸山") || sname.includes("法輪寺")) return "img/supporter-komarusan.jpg";
    if (sid === "C005" || sname.includes("那須らいず") || sname.includes("ナスライガー")) return "img/supporter-nasuraiger.jpg";
    if (sid === "C006" || sname.includes("那須山千春")) return "img/supporter-nasuyama-chiharu.jpg";
    if (sid === "C007" || sname.includes("のんのん屋")) return "img/supporter-nonnonya.jpg";
    return "";
  }

  function resolveCharImg(store) {
    const customPhoto = resolveCustomSupporterPhoto(store?.storeId, store?.name);
    if (customPhoto) return customPhoto;
    let raw = String(store?.characterIconUrl || "").trim();
    if (!raw) return "../assets/karino-milk.png";
    if (raw.startsWith("https://goengirl.com/")) {
      raw = raw.slice("https://goengirl.com".length);
    }
    if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:")) {
      return raw;
    }
    return `../${raw.replace(/^\.?\//, "")}`;
  }

  function injectStyles() {
    if (document.getElementById("spot-supporters-carousel-style")) return;
    const style = document.createElement("style");
    style.id = "spot-supporters-carousel-style";
    style.textContent = `
      .spot-supporters-box {
        background: linear-gradient(135deg, #ffffff 0%, #fff7f9 100%);
        border: 2px solid #f472b6;
        border-radius: 12px;
        padding: 18px 14px 16px;
        margin-bottom: 20px;
        box-shadow: 0 4px 14px rgba(176, 27, 76, 0.08);
        box-sizing: border-box;
      }
      .spot-supporters-header {
        text-align: center;
        margin-bottom: 12px;
      }
      .spot-supporters-title {
        margin: 0 0 6px;
        font-size: 17px;
        font-weight: 900;
        color: #9d174d;
        line-height: 1.4;
      }
      .spot-supporters-sub {
        margin: 0;
        font-size: 12.5px;
        font-weight: 700;
        color: #be185d;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #fce7f3;
        padding: 4px 12px;
        border-radius: 999px;
      }
      .spot-supporters-track {
        display: flex;
        flex-direction: row;
        gap: 12px;
        overflow-x: auto;
        overflow-y: hidden;
        scroll-snap-type: x mandatory;
        -webkit-overflow-scrolling: touch;
        padding: 6px 4px 12px;
        margin: 0;
        scrollbar-width: thin;
        scrollbar-color: #f472b6 #fce7f3;
      }
      .spot-supporters-track::-webkit-scrollbar {
        height: 6px;
      }
      .spot-supporters-track::-webkit-scrollbar-track {
        background: #fce7f3;
        border-radius: 999px;
      }
      .spot-supporters-track::-webkit-scrollbar-thumb {
        background: #f472b6;
        border-radius: 999px;
      }
      .spot-supporter-card {
        flex: 0 0 215px;
        width: 215px;
        scroll-snap-align: start;
        background: #ffffff;
        border: 1.5px solid #fbcfe8;
        border-radius: 12px;
        padding: 12px 10px 14px;
        box-shadow: 0 3px 10px rgba(15, 23, 42, 0.06);
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        box-sizing: border-box;
      }
      .spot-supporter-img-wrap {
        width: 100%;
        height: 210px;
        background: linear-gradient(180deg, #fffbeb 0%, #fff1f2 100%);
        border-radius: 10px;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 10px;
        border: 1px solid #fde68a;
      }
      .spot-supporter-img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
      .spot-supporter-name {
        font-size: 14px;
        font-weight: 900;
        color: #0f172a;
        line-height: 1.4;
        margin: 0 0 6px;
        word-break: break-word;
      }
      .spot-supporter-msg {
        font-size: 12px;
        font-weight: 700;
        color: #9d174d;
        line-height: 1.55;
        margin: 0;
        background: #fff1f2;
        border-radius: 8px;
        padding: 6px 8px;
        width: 100%;
        box-sizing: border-box;
        word-break: break-word;
      }
      @media (max-width: 480px) {
        .spot-supporter-card {
          flex: 0 0 200px;
          width: 200px;
        }
        .spot-supporter-img-wrap {
          height: 195px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function normalizeSupporterName(storeId, rawName, description) {
    let name = String(rawName || storeId || "").trim();
    if (storeId === "C003" && name === "サクセス研究社" && String(description || "").includes("高福寺")) {
      name = "高野山真言宗 高福寺";
    }
    if (storeId === "C005" && name === "那須らいず") {
      name = "那須らいず・ナスライガー";
    }
    return name;
  }

  async function loadSupporterStores() {
    const [storesRes, overridesRes] = await Promise.all([
      fetch(MAP_STORES_URL, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { stores: [] }))
        .catch(() => ({ stores: [] })),
      fetch(STORE_OVERRIDES_URL, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { overrides: {} }))
        .catch(() => ({ overrides: {} }))
    ]);

    const overrides = overridesRes?.overrides || {};
    const byId = new Map();

    for (const raw of storesRes?.stores || []) {
      if (!raw || raw.storeType !== "panel" || !raw.storeId) continue;
      const ov = overrides[raw.storeId];
      if (ov?.deleted) continue;
      const merged = ov ? { ...raw, ...ov } : { ...raw };
      byId.set(merged.storeId, {
        storeId: merged.storeId,
        name: normalizeSupporterName(merged.storeId, merged.name, merged.description),
        image: resolveCharImg(merged)
      });
    }

    // overrides にのみ存在する設置店（新規追加直後など）も取り込む
    for (const [storeId, ov] of Object.entries(overrides)) {
      if (!ov || ov.deleted || byId.has(storeId)) continue;
      if (!String(ov.name || "").trim()) continue;
      byId.set(storeId, {
        storeId,
        name: normalizeSupporterName(storeId, ov.name, ov.description),
        image: resolveCharImg(ov)
      });
    }

    return Array.from(byId.values()).sort((a, b) => a.storeId.localeCompare(b.storeId, "ja", { numeric: true }));
  }

  function renderSupportersInto(mountEl, stores) {
    if (!mountEl) return;
    if (!Array.isArray(stores) || stores.length === 0) {
      mountEl.innerHTML = "";
      return;
    }

    mountEl.innerHTML = `
      <div class="spot-supporters-box" aria-label="ご縁ガール応援企業・店舗様一覧">
        <div class="spot-supporters-header">
          <h3 class="spot-supporters-title">🌸 ご縁ガール応援企業・店舗様一覧</h3>
          <p class="spot-supporters-sub">👈 横にスクロールしてご覧ください 👉</p>
        </div>
        <div class="spot-supporters-track">
          ${stores.map((s) => {
            const displayName = String(s.name || "").endsWith("様") ? s.name : `${s.name}様`;
            const isPhoto = Boolean(resolveCustomSupporterPhoto(s.storeId, s.name));
            return `
            <article class="spot-supporter-card">
              <div class="spot-supporter-img-wrap">
                <img
                  class="spot-supporter-img"
                  src="${esc(s.image)}"
                  alt="${esc(displayName)}${isPhoto ? " 写真" : " キャラクター画像"}"
                  ${isPhoto ? 'style="object-fit: cover;"' : ""}
                  loading="lazy"
                  onerror="this.onerror=null;this.src='../assets/karino-milk.png';"
                >
              </div>
              <div class="spot-supporter-name">${esc(displayName)}</div>
              <p class="spot-supporter-msg">${esc(displayName)}は、ご縁ガールプロジェクトを応援しています。</p>
            </article>
          `;
          }).join("")}
        </div>
      </div>
    `;
  }

  async function initSupportersCarousel() {
    const mounts = Array.from(document.querySelectorAll(".spot-supporters-mount"));
    if (mounts.length === 0) return;
    injectStyles();
    try {
      const stores = await loadSupporterStores();
      mounts.forEach((el) => renderSupportersInto(el, stores));
    } catch (_) {
      // 失敗時は既存ページ表示を一切妨げない
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSupportersCarousel);
  } else {
    initSupportersCarousel();
  }
})();
