/**
 * 全国ローカル周遊ゲーム：那須エリア編 フロントエンドモジュール (member/goen-game.mjs)
 * - 企業・登録店舗の実データ（store-overrides）から店舗専用キャラクター図鑑を正確に描画
 * - 店舗専用パネルの衣装は通年固定（季節で変わらない）
 * - 年4シーズン制（春3-5 / 夏6-8 / 秋9-11 / 冬12-2）
 * - 参加モード：地元モード（毎日） / 旅行モード（チェックイン日〜チェックアウト日を設定）
 * - ポイント：1回チェックイン100P（初回300P）、1日3キャラ達成300P、紹介店初回50P、レシート金額の5%相当P
 * - 協賛品プレゼント（ご縁ガチャ抽選 ＋ ポイント確定交換）＆ 協賛店舗アプリ内広告
 */

const GAME_API_BASE = "/api/member-app/game";
const LOCAL_FALLBACK_KEY = "goen_local_game_preview_v3";

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getAuthToken() {
  try {
    const lineToken = localStorage.getItem("goen_line_session_token");
    if (lineToken && lineToken.startsWith("goen_line.")) return Promise.resolve(lineToken);
  } catch {}
  try {
    if (window.firebase?.auth && window.firebase.auth().currentUser) {
      return window.firebase.auth().currentUser.getIdToken();
    }
  } catch {}
  return Promise.resolve(null);
}

function parseDisplayedBalance() {
  const node = document.querySelector("[data-point-balance]");
  if (!node) return 0;
  const text = String(node.textContent || "").replace(/[０-９]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0)
  );
  const m = text.match(/(\d[\d,]*)/);
  return m ? Number(m[1].replaceAll(",", "")) || 0 : 0;
}

function parsePrefAndMuni(address) {
  const raw = String(address || "").trim();
  const prefMatch = raw.match(/^(北海道|東京都|(?:京都|大阪)府|.{2,3}県)/);
  const prefecture = prefMatch ? prefMatch[1] : "栃木県";
  const rest = prefMatch ? raw.slice(prefMatch[0].length).trim() : raw;
  const muniMatch = rest.match(/^(?:[^\s　]+?郡)?([^\s　]+?[市区町村])/);
  let municipality = muniMatch ? muniMatch[1] : "";
  if (!municipality) {
    if (raw.includes("那須塩原")) municipality = "那須塩原市";
    else if (raw.includes("大田原")) municipality = "大田原市";
    else if (raw.includes("那須町")) municipality = "那須町";
    else municipality = "那須エリア";
  }
  return { prefecture, municipality };
}

function resolveInstalledStoreCharImg(storeId) {
  if (storeId === "C001") return "../assets/karino-milk-midcity.png";
  // 必ず同一オリジン経由にしてCanvasシルエット生成（背景自動透過）を可能にする
  return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
}

const silhouetteCache = new Map();

function buildSilhouetteDataUrl(img) {
  const src = img.currentSrc || img.src;
  if (silhouetteCache.has(src)) return silhouetteCache.get(src);
  const w = img.naturalWidth || 0;
  const h = img.naturalHeight || 0;
  if (!w || !h) return null;
  const maxSide = 180;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, cw, ch);
  const imageData = ctx.getImageData(0, 0, cw, ch);
  const d = imageData.data;

  // 透過画像かどうか判定
  let transparentCount = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 24) transparentCount++;
  }
  const hasTransparency = transparentCount > cw * ch * 0.05;

  if (!hasTransparency) {
    // 非透過（白・単色背景）の場合は四隅から外周フラッドフィルで背景を透明化
    const visited = new Uint8Array(cw * ch);
    const bgSamples = [
      0,
      (cw - 1) * 4,
      (ch - 1) * cw * 4,
      ((ch - 1) * cw + (cw - 1)) * 4,
    ].map((idx) => [d[idx], d[idx + 1], d[idx + 2]]);

    const isBgPixel = (idx4) => {
      const r = d[idx4], g = d[idx4 + 1], b = d[idx4 + 2];
      // 明るい白〜薄グレー系または四隅色との近似色
      if (r > 232 && g > 232 && b > 232) return true;
      for (const [br, bg, bb] of bgSamples) {
        if (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb) < 54) return true;
      }
      return false;
    };

    const queue = new Int32Array(cw * ch);
    let head = 0, tail = 0;
    const pushIfBg = (x, y) => {
      const pos = y * cw + x;
      if (visited[pos]) return;
      if (isBgPixel(pos * 4)) {
        visited[pos] = 1;
        queue[tail++] = pos;
      }
    };
    for (let x = 0; x < cw; x++) {
      pushIfBg(x, 0);
      pushIfBg(x, ch - 1);
    }
    for (let y = 0; y < ch; y++) {
      pushIfBg(0, y);
      pushIfBg(cw - 1, y);
    }
    while (head < tail) {
      const pos = queue[head++];
      const x = pos % cw;
      const y = (pos - x) / cw;
      d[pos * 4 + 3] = 0; // 背景を透明化
      if (x > 0) pushIfBg(x - 1, y);
      if (x + 1 < cw) pushIfBg(x + 1, y);
      if (y > 0) pushIfBg(x, y - 1);
      if (y + 1 < ch) pushIfBg(x, y + 1);
    }
  }

  // 残ったキャラクター本体を真っ黒シルエット（#1e293b）に塗りつぶし
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 24) {
      d[i] = 24;
      d[i + 1] = 28;
      d[i + 2] = 38;
      d[i + 3] = Math.min(255, d[i + 3]);
    } else {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  const out = canvas.toDataURL("image/png");
  silhouetteCache.set(src, out);
  return out;
}

function applySilhouettes(root) {
  root.querySelectorAll("img[data-silhouette='1']").forEach((img) => {
    const run = () => {
      if (img.dataset.silhouetteApplied === "1") return;
      try {
        const dataUrl = buildSilhouetteDataUrl(img);
        if (dataUrl) {
          img.dataset.silhouetteApplied = "1";
          img.src = dataUrl;
          img.style.filter = "none";
          img.style.opacity = "1";
        }
      } catch (_) {}
    };
    if (img.complete && img.naturalWidth > 0) {
      run();
    } else {
      img.addEventListener("load", run, { once: true });
    }
  });
}

async function fetchRegisteredPanelStores() {
  try {
    const res = await fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const overrides = data?.overrides || {};
    const list = [];
    for (const [storeId, ov] of Object.entries(overrides)) {
      if (!/^C\d{3,}$/i.test(storeId) || !ov || ov.deleted || !ov.name) continue;
      const { prefecture, municipality } = parsePrefAndMuni(ov.address);
      list.push({
        storeId,
        storeName: String(ov.name).trim(),
        prefecture,
        municipality,
        characterName: String(ov.characterName || "ご縁ガール").trim(),
        image: resolveInstalledStoreCharImg(storeId, ov),
        fallbackImage:
          storeId === "C007"
            ? "/store-app/img/char-nonnonya.png"
            : storeId === "C004"
            ? "img/main-otawara-chika.png"
            : storeId === "C003"
            ? "../assets/nasuno-tsutsuji.png"
            : "../assets/karino-milk-midcity.png",
        storePageUrl: `/goen-map/store.html?id=${encodeURIComponent(storeId)}`,
      });
    }
    if (list.length > 0) {
      list.sort((a, b) => a.storeId.localeCompare(b.storeId, "en"));
      return list;
    }
  } catch {}
  return null;
}

function mergeDexWithRegisteredStores(g, liveStores) {
  const collectedStores = g?.collectedStores || {};
  const baseList = Array.isArray(liveStores) && liveStores.length > 0 ? liveStores : g?.characterDex || [];
  return baseList.map((st) => {
    const met = collectedStores[st.storeId] || (st.unlocked ? st : null);
    return {
      ...st,
      unlocked: Boolean(met && met.unlocked !== false),
      metCount: met ? Number(met.metCount) || 1 : 0,
      checkedInToday: Boolean(met && met.checkedInToday),
      firstMetAt: met ? met.firstMetAt || null : null,
    };
  });
}

async function gameFetch(path, { method = "GET", body, requireAuth = false } = {}) {
  const token = await getAuthToken();
  if (requireAuth && !token) {
    throw Object.assign(new Error("ログインするとキャラ図鑑・ポイント・ガチャが記録されます。"), {
      code: "login_required",
    });
  }
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(GAME_API_BASE + path, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({ error: "通信エラーが発生しました。" }));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || "処理に失敗しました。"), {
      status: res.status,
      code: data.code,
    });
  }
  return data;
}

let cachedGame = null;
let liveRegisteredStores = null;
let activeTab = "dex"; // dex | receipt | prizes | mode
let statusBannerMessage = "";

function setStatus(msg, isError = false) {
  statusBannerMessage = msg;
  const el = document.getElementById("game-action-status");
  if (!el) return;
  el.textContent = msg;
  el.hidden = !msg;
  el.style.background = isError ? "#fef2f2" : "#ecfdf5";
  el.style.color = isError ? "#b91c1c" : "#065f46";
  el.style.borderColor = isError ? "#fecaca" : "#a7f3d0";
}

function renderSponsorAdsHtml(ads = []) {
  if (!ads.length) return "";
  return `
    <div style="margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-size:12px;font-weight:900;color:#0f172a;">📣 協賛品提供店舗（スポンサー広告）</span>
        <span style="font-size:10px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:999px;">PR・協賛店</span>
      </div>
      <div style="display:grid;gap:8px;">
        ${ads
          .map(
            (ad) => `
          <a href="${esc(ad.linkUrl || "#map")}" style="display:block;text-decoration:none;background:#ffffff;border:1.5px solid #e2e8f0;border-radius:12px;padding:10px 12px;color:#0f172a;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <strong style="font-size:13px;color:#0f172a;">${esc(ad.storeName)}</strong>
              <span style="font-size:10px;font-weight:800;background:#fef3c7;color:#92400e;padding:2px 7px;border-radius:999px;">🎁 協賛：${esc(ad.sponsorItem)}</span>
            </div>
            <p style="margin:0 0 4px;font-size:12px;color:#475569;line-height:1.5;">${esc(ad.headline)}</p>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#0284c7;font-weight:800;">
              <span>📍 ${esc(ad.area)} / ${esc(ad.category)}</span>
              <span>${esc(ad.ctaLabel || "詳しく見る")} →</span>
            </div>
          </a>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderHomeWidget(g) {
  const root = document.getElementById("member-local-game-home-root");
  if (!root || !g) return;
  const s = g.season || {};
  const rank = g.rank || { badge: "🌱", title: "パネル探検ビギナー" };
  const dex = mergeDexWithRegisteredStores(g, liveRegisteredStores);
  const collected = dex.filter((d) => d.unlocked).length;
  const total = dex.length;
  const modeBadge =
    g.mode === "travel"
      ? g.travelStay?.checkInDate && g.travelStay?.checkOutDate
        ? `🧳 旅行モード（${esc(g.travelStay.checkInDate)}〜${esc(g.travelStay.checkOutDate)}）`
        : "🧳 旅行モード（宿泊日程を設定）"
      : "🏡 地元モード（毎日ポイント付与）";

  root.innerHTML = `
    <div style="background:linear-gradient(145deg,#fdf2f8 0%,#ffffff 48%,#eff6ff 100%);border:2px solid #f472b6;border-radius:16px;padding:14px;box-shadow:0 6px 18px rgba(236,72,153,0.12);">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <div>
          <div style="font-size:11px;font-weight:900;color:#db2777;letter-spacing:0.04em;">全国ローカル周遊ゲーム｜お店ごとの専用キャラパネルに会おう！</div>
          <h2 style="margin:2px 0 0;font-size:17px;font-weight:900;color:#0f172a;">
            ${esc(s.badge || "🌸")} ${esc(g.area?.name || "那須エリア編")}・${esc(s.label || "")}
          </h2>
          <p style="margin:2px 0 0;font-size:12px;color:#475569;font-weight:700;">${esc(s.periodText || "")}｜1回チェックイン100P・1日3キャラで300P！</p>
        </div>
        <span style="font-size:11px;font-weight:800;background:#ffffff;border:1.5px solid #fbcfe8;color:#be185d;padding:4px 10px;border-radius:999px;">
          ${esc(rank.badge)} ${esc(rank.title)}
        </span>
      </div>

      <!-- 登録店舗 キャラクター図鑑ミニプレビュー -->
      <div style="background:#ffffff;border:1.5px solid #fce7f3;border-radius:12px;padding:10px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong style="font-size:12.5px;color:#9d174d;">👧 登録店舗キャラクター図鑑</strong>
          <span style="font-size:12px;font-weight:900;color:#db2777;">${esc(collected)} / ${esc(total)} 店舗</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
          ${dex
            .map(
              (c) => `
            <a href="#game" data-open-game-tab="dex" title="${esc(c.storeName)}（${esc(c.characterName)}）" style="display:flex;flex-direction:column;align-items:center;justify-content:flex-start;text-decoration:none;background:${
                c.unlocked ? "#fff1f2" : "#f8fafc"
              };border:1.5px solid ${c.unlocked ? "#f472b6" : "#cbd5e1"};border-radius:10px;padding:6px 4px;text-align:center;">
              <img src="${esc(c.image)}" data-fallback="${esc(c.fallbackImage || "../assets/karino-milk-midcity.png")}" ${
                c.unlocked ? "" : 'data-silhouette="1"'
              } alt="${esc(c.storeName)}" style="width:48px;height:58px;object-fit:contain;${
                c.unlocked ? "" : "filter:brightness(0);opacity:0.82;"
              }">
              <span style="font-size:10px;font-weight:800;color:${
                c.unlocked ? "#9d174d" : "#334155"
              };margin-top:4px;line-height:1.25;word-break:break-word;display:block;width:100%;">${esc(
                c.storeName
              )}</span>
            </a>`
            )
            .join("")}
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        <span style="font-size:11px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:3px 9px;border-radius:999px;">${modeBadge}</span>
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:4px;">
        <a href="#game" data-open-game-tab="dex" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>👧 キャラ図鑑</span>
          <span style="font-size:10px;opacity:0.95;">パネルに会う</span>
        </a>
        <a href="#game" data-open-game-tab="receipt" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>🧾 レシート</span>
          <span style="font-size:10px;opacity:0.95;">お買い物P</span>
        </a>
        <a href="#game" data-open-game-tab="prizes" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>🎁 協賛品</span>
          <span style="font-size:10px;opacity:0.95;">ガチャ＆交換</span>
        </a>
      </div>

      ${renderSponsorAdsHtml(g.sponsorAds)}
    </div>
  `;

  attachImageFallbacks(root);
  applySilhouettes(root);
  root.querySelectorAll("[data-open-game-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-open-game-tab") || "dex";
      if (cachedGame) renderGameView(cachedGame);
    });
  });
}

function attachImageFallbacks(root) {
  root.querySelectorAll("img[data-fallback]").forEach((img) => {
    img.addEventListener("error", () => {
      const fb = img.getAttribute("data-fallback");
      if (fb && img.getAttribute("src") !== fb) {
        img.src = fb;
      }
    }, { once: true });
  });
}

function renderGameView(g) {
  const root = document.getElementById("member-local-game-view-root");
  if (!root || !g) return;
  const s = g.season || {};
  const rank = g.rank || { badge: "🌱", title: "パネル探検ビギナー" };
  const dex = mergeDexWithRegisteredStores(g, liveRegisteredStores);
  const collected = dex.filter((d) => d.unlocked).length;
  const total = dex.length;
  const externalPts = parseDisplayedBalance();
  const netGamePts = Number(g.points?.netGamePoints) || 0;
  const totalUsablePts = Math.max(0, externalPts + netGamePts);
  const isFirstEver = !g.hasFirstPanelCheckin;

  const tabBtn = (id, label) => `
    <button type="button" data-game-tab="${id}" style="flex:1;min-width:74px;padding:9px 6px;border-radius:10px;border:1.5px solid ${
      activeTab === id ? "#db2777" : "#cbd5e1"
    };background:${activeTab === id ? "#db2777" : "#ffffff"};color:${
      activeTab === id ? "#ffffff" : "#334155"
    };font-size:12px;font-weight:900;cursor:pointer;">${label}</button>
  `;

  let bodyHtml = "";

  if (activeTab === "dex") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;border:2px solid #fbcfe8;background:linear-gradient(180deg,#fff5f8 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#9d174d;">👧 登録店舗キャラクター図鑑（${esc(collected)} / ${esc(total)} 店舗）</h3>
          <span style="font-size:11px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 9px;border-radius:999px;">1回 100P（初回 300P）</span>
        </div>
        <p style="margin:0 0 12px;font-size:12.5px;color:#475569;line-height:1.6;">
          企業・登録店舗ごとに設置された専用パネルに会いに行こう！店頭パネルにチェックインするとシルエットが解放され、図鑑に登録されます（専用パネルの衣装は通年で同じです）。
        </p>
        <div style="display:grid;gap:10px;">
          ${dex
            .map(
              (c) => `
            <article style="display:grid;grid-template-columns:86px 1fr;gap:12px;align-items:center;padding:11px;border-radius:14px;border:1.5px solid ${
                c.unlocked ? "#f472b6" : "#e2e8f0"
              };background:${c.unlocked ? "#ffffff" : "#f8fafc"};box-shadow:0 2px 8px rgba(15,23,42,0.04);">
              <div style="text-align:center;background:${c.unlocked ? "#fff1f2" : "#f1f5f9"};border-radius:12px;padding:6px 4px;border:1px solid ${
                c.unlocked ? "#fbcfe8" : "#cbd5e1"
              };">
                <img src="${esc(c.image)}" data-fallback="${esc(c.fallbackImage || "../assets/karino-milk-midcity.png")}" ${
                c.unlocked ? "" : 'data-silhouette="1"'
              } alt="${esc(c.storeName)}" style="width:72px;height:94px;object-fit:contain;display:block;margin:0 auto;${
                c.unlocked ? "" : "filter:brightness(0);opacity:0.85;"
              }">
                <span style="display:inline-block;margin-top:4px;font-size:10px;font-weight:900;color:${
                  c.unlocked ? "#be185d" : "#475569"
                };">${c.unlocked ? `出会い ${esc(c.metCount)}回` : "未出会い"}</span>
              </div>
              <div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px;">
                  <span style="font-size:10px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:999px;">📍 ${esc(c.municipality)}</span>
                  <span style="font-size:10px;font-weight:800;background:#f1f5f9;color:#475569;padding:2px 7px;border-radius:999px;">店舗ID：${esc(c.storeId)}</span>
                </div>
                <strong style="display:block;font-size:14.5px;color:#0f172a;">${esc(c.storeName)}</strong>
                <div style="font-size:12px;font-weight:900;color:#db2777;margin:2px 0 8px;">
                  担当キャラ：${esc(c.characterName)}（店舗専用パネル）
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  ${
                    c.checkedInToday
                      ? `<span style="font-size:11.5px;font-weight:900;color:#15803d;background:#dcfce7;padding:5px 10px;border-radius:999px;">✅ 本日チェックイン済</span>`
                      : `<button type="button" data-panel-encounter="${esc(c.storeId)}" data-store-name="${esc(c.storeName)}" data-store-muni="${esc(c.municipality)}" data-char-name="${esc(c.characterName)}" style="padding:7px 12px;font-size:11.5px;font-weight:900;border:none;border-radius:999px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;cursor:pointer;">📍 パネルでチェックイン（${
                          isFirstEver ? "初回300P" : "100P"
                        }）</button>`
                  }
                  <a href="${esc(c.storePageUrl || "#map")}" style="font-size:11.5px;font-weight:800;color:#0284c7;text-decoration:none;padding:5px 8px;">店舗・動画を見る →</a>
                </div>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:15px;">🎯 ${esc(s.label)}パネル周遊ミッション</h3>
        <div style="display:grid;gap:8px;">
          ${(g.missions || [])
            .map(
              (m) => `
            <div style="border:1.5px solid ${m.claimed ? "#bbf7d0" : m.claimable ? "#f59e0b" : "#e2e8f0"};background:${
                m.claimed ? "#f0fdf4" : "#ffffff"
              };border-radius:12px;padding:10px 12px;">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong style="font-size:13.5px;color:#0f172a;">${esc(m.title)}</strong>
                <span style="font-size:12px;font-weight:900;color:#b45309;white-space:nowrap;">${esc(m.rewardLabel)}</span>
              </div>
              <p style="margin:4px 0 8px;font-size:12px;color:#475569;">${esc(m.description)}</p>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span style="font-size:12px;font-weight:800;color:#0369a1;">本日の進捗：${esc(m.progress)} / ${esc(m.target)}</span>
                ${
                  m.type === "claimable"
                    ? m.claimed
                      ? `<span style="font-size:11.5px;font-weight:800;color:#15803d;">✅ 本日受取済み</span>`
                      : m.claimable
                      ? `<button type="button" data-claim-mission="${esc(m.id)}" style="padding:6px 12px;font-size:12px;font-weight:900;border:none;border-radius:999px;background:#f59e0b;color:#fff;cursor:pointer;">🎁 300Pを受け取る</button>`
                      : `<span style="font-size:11px;color:#64748b;">あと ${Math.max(0, m.target - m.progress)} 店舗</span>`
                    : m.completed
                    ? `<span style="font-size:11.5px;font-weight:800;color:#15803d;">✅ 本日達成</span>`
                    : `<span style="font-size:11px;color:#64748b;">自動付与</span>`
                }
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (activeTab === "receipt") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;">
        <h3 style="margin:0 0 6px;font-size:15px;">🧾 レシート撮影でお買い物ポイント獲得</h3>
        <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.6;">
          パネル設置店・紹介店でお支払いしたレシートを撮影して登録すると、<strong>お支払い金額の5%相当（10P〜1,000P）</strong>のポイントを獲得できます（1日5枚まで）。
        </p>
        <form id="game-receipt-form" style="display:grid;gap:10px;">
          <label style="display:block;font-size:12.5px;font-weight:800;">
            1. レシートを撮影・選択（カメラ起動可）
            <input id="game-receipt-photo" type="file" accept="image/*" capture="environment" style="display:block;margin-top:4px;width:100%;">
          </label>
          <div id="game-receipt-preview-wrap" hidden>
            <img id="game-receipt-preview" alt="レシートプレビュー" style="max-width:100%;max-height:180px;border-radius:10px;border:1px solid #cbd5e1;">
          </div>
          <label style="display:block;font-size:12.5px;font-weight:800;">
            2. 利用した店舗名
            <input id="game-receipt-store" type="text" required maxlength="60" placeholder="例：のんのん屋 / 那須ミッドシティホテル" style="width:100%;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="display:block;font-size:12.5px;font-weight:800;">
              3. お支払い金額（円）
              <input id="game-receipt-amount" type="number" min="100" max="500000" required placeholder="例：2400" style="width:100%;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
            <label style="display:block;font-size:12.5px;font-weight:800;">
              4. ご利用日
              <input id="game-receipt-date" type="date" value="${esc(s.today || "")}" required style="width:100%;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
          </div>
          <button type="submit" style="padding:11px;border:none;border-radius:10px;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;font-size:14px;font-weight:900;cursor:pointer;">
            🧾 レシートを登録してポイント獲得
          </button>
        </form>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:14.5px;">最近のレシート登録履歴</h3>
        ${
          (g.receipts || []).length
            ? `<div style="display:grid;gap:6px;">${g.receipts
                .map(
                  (r) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12px;">
                  <div>
                    <strong>${esc(r.storeName)}</strong>
                    <div style="color:#64748b;">${esc(r.receiptDate)}｜¥${Number(r.amount).toLocaleString()}</div>
                  </div>
                  <strong style="color:#d97706;">+${esc(r.awardedPoints)}P</strong>
                </div>`
                )
                .join("")}</div>`
            : `<p style="margin:0;font-size:12.5px;color:#64748b;">まだ今シーズンのレシート登録はありません。</p>`
        }
      </div>
    `;
  } else if (activeTab === "prizes") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;background:#f8fafc;border:1.5px solid #cbd5e1;">
        <h3 style="margin:0 0 6px;font-size:14.5px;color:#0f172a;">💡 協賛品のもらい方は2通りから選べます</h3>
        <ul style="margin:0;padding-left:18px;font-size:12px;color:#334155;line-height:1.7;">
          <li><strong>方法① 運試しガチャ（1回 ${esc(g.gachaCost || 200)}P）</strong>：少ないポイントで抽選にチャレンジ！当たれば豪華協賛品をゲット。</li>
          <li><strong>方法② 確定交換（400P〜2,500P）</strong>：抽選なしで、ポイントを貯めて欲しい協賛品と<strong>100%確実に交換</strong>できます。</li>
        </ul>
      </div>

      <div class="panel" style="margin-bottom:12px;background:linear-gradient(145deg,#fdf2f8 0%,#ffffff 60%,#fffbeb 100%);border:2px solid #f472b6;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#9d174d;">🎰 方法① 協賛品ご縁ガチャ（運試し抽選）</h3>
          <span style="font-size:12px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 10px;border-radius:999px;">1回 ${esc(g.gachaCost || 200)}P</span>
        </div>
        <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.6;">
          1回 ${esc(g.gachaCost || 200)}P で抽選！少ないポイントでも特賞・S賞・A賞の協賛品が当たるチャンス（B賞でも50P還元）。
        </p>
        <button id="game-gacha-spin-btn" type="button" style="width:100%;padding:12px;border:none;border-radius:12px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:14.5px;font-weight:900;cursor:pointer;box-shadow:0 4px 12px rgba(219,39,119,0.25);">
          🎰 ${esc(g.gachaCost || 200)}P で運試しガチャを回す！
        </button>
      </div>

      <div class="panel" style="margin-bottom:12px;">
        <h3 style="margin:0 0 6px;font-size:15px;">🎁 方法② 抽選なしで確定交換（ポイントを貯めて確実にゲット）</h3>
        <p style="margin:0 0 10px;font-size:12px;color:#475569;">ガチャで運試しせず、必要ポイント（400P〜2,500P）を貯めて欲しい協賛品と確実に交換できます（利用可能目安：約 ${esc(totalUsablePts)}P）。</p>
        <div style="display:grid;gap:8px;">
          ${(g.sponsorPrizes || [])
            .map(
              (p) => `
            <div style="border:1.5px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:#fff;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                <div>
                  <span style="font-size:10.5px;font-weight:900;background:#fef3c7;color:#92400e;padding:2px 7px;border-radius:999px;">${esc(p.rarity)}</span>
                  <strong style="display:block;margin-top:4px;font-size:13.5px;color:#0f172a;">${esc(p.name)}</strong>
                  <div style="font-size:11.5px;color:#64748b;margin-top:2px;">協賛：${esc(p.sponsorName)}</div>
                </div>
                <button type="button" data-exchange-prize="${esc(p.id)}" style="padding:7px 11px;font-size:12px;font-weight:900;border:none;border-radius:10px;background:#0f172a;color:#fff;white-space:nowrap;cursor:pointer;">${esc(p.exchangeCost)}P 交換</button>
              </div>
              <p style="margin:6px 0 0;font-size:12px;color:#475569;">${esc(p.description)}</p>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="panel" style="margin-bottom:12px;">
        <h3 style="margin:0 0 8px;font-size:14.5px;">🎫 当選・交換済みコード履歴</h3>
        ${
          (g.rewardsHistory || []).length
            ? `<div style="display:grid;gap:6px;">${g.rewardsHistory
                .map(
                  (h) => `
                <div style="padding:8px 10px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;font-size:12px;">
                  <div style="display:flex;justify-content:space-between;gap:8px;">
                    <strong>${h.type === "gacha" ? `🎰 ${esc(h.tier)}` : "🎁 確定交換"}：${esc(h.label)}</strong>
                    <span style="font-weight:900;color:#b45309;">${esc(h.claimCode)}</span>
                  </div>
                </div>`
                )
                .join("")}</div>`
            : `<p style="margin:0;font-size:12.5px;color:#64748b;">まだガチャ当選・交換履歴はありません。</p>`
        }
      </div>

      <div class="panel">
        ${renderSponsorAdsHtml(g.sponsorAds)}
      </div>
    `;
  } else if (activeTab === "mode") {
    const defaultCheckIn = g.travelStay?.checkInDate || s.today || "";
    const defaultCheckOut = g.travelStay?.checkOutDate || defaultCheckIn;
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;">
        <h3 style="margin:0 0 6px;font-size:15px;">🧭 参加モード設定（旅行：宿泊日程 ／ 地元：毎日）</h3>
        <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.6;">
          1つのアプリ内で、地元参加・旅行参加を切り替えられます。
        </p>
        <div style="display:grid;gap:10px;">
          <div style="border:2px solid ${g.mode === "local" ? "#0284c7" : "#e2e8f0"};border-radius:12px;padding:12px;background:${
      g.mode === "local" ? "#f0f9ff" : "#fff"
    };">
            <strong style="font-size:14px;">🏡 地元モード（毎日ポイント付与）</strong>
            <p style="margin:4px 0 8px;font-size:12px;color:#475569;">地元・近隣の方におすすめ。毎日パネルチェックインやレシート登録でポイントを貯められます。</p>
            <button type="button" id="game-set-local-btn" style="padding:8px 14px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:12.5px;font-weight:900;cursor:pointer;">
              ${g.mode === "local" ? "✅ 現在のモード（地元）" : "地元モードに切り替える"}
            </button>
          </div>

          <form id="game-set-travel-form" style="border:2px solid ${g.mode === "travel" ? "#ec4899" : "#e2e8f0"};border-radius:12px;padding:12px;background:${
      g.mode === "travel" ? "#fdf2f8" : "#fff"
    };display:grid;gap:8px;">
            <strong style="font-size:14px;">🧳 旅行モード（チェックイン日〜チェックアウト日）</strong>
            <p style="margin:0;font-size:12px;color:#475569;">遠方から宿泊で参加される方向け。1泊2日に限らず、連泊も含めてチェックイン日とチェックアウト日を自由に設定できます。</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <label style="font-size:12px;font-weight:800;">
                チェックイン日
                <input id="game-checkin-date" type="date" value="${esc(defaultCheckIn)}" required style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
              </label>
              <label style="font-size:12px;font-weight:800;">
                チェックアウト日
                <input id="game-checkout-date" type="date" value="${esc(defaultCheckOut)}" required style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
              </label>
            </div>
            <label style="font-size:12px;font-weight:800;">
              宿泊施設名（任意）
              <input id="game-stay-hotel" type="text" maxlength="60" value="${esc(g.travelStay?.hotelName || "")}" placeholder="例：那須ミッドシティホテル" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
            <button type="submit" style="padding:9px 14px;border:none;border-radius:999px;background:#ec4899;color:#fff;font-size:12.5px;font-weight:900;cursor:pointer;">
              🧳 この宿泊日程で旅行モードを有効にする
            </button>
          </form>
        </div>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:15px;">🗓️ 年間4シーズン制スケジュール（毎年継続）</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          ${(g.annualSeasons || [])
            .map(
              (as) => `
            <div style="padding:10px;border-radius:12px;border:1.5px solid ${as.active ? "#db2777" : "#e2e8f0"};background:${
                as.active ? "#fdf2f8" : "#f8fafc"
              };">
              <div style="font-size:13px;font-weight:900;color:#0f172a;">${esc(as.badge)} ${esc(as.label)} ${as.active ? "（開催中）" : ""}</div>
              <div style="font-size:11px;font-weight:800;color:#db2777;margin:2px 0;">${esc(as.periodText)}</div>
              <div style="font-size:11.5px;color:#475569;">${esc(as.theme)}</div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  root.innerHTML = `
    <div class="panel" style="margin-bottom:12px;background:linear-gradient(145deg,#fdf2f8 0%,#ffffff 60%,#eff6ff 100%);border:2px solid #f472b6;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div>
          <span style="font-size:11px;font-weight:900;color:#db2777;">全国ローカル周遊ゲーム｜店舗パネル × 専用キャラ</span>
          <h2 style="margin:2px 0 0;font-size:18px;font-weight:900;">${esc(s.badge || "🌸")} ${esc(g.area?.name || "那須エリア編")}・${esc(s.label || "")}</h2>
          <p style="margin:2px 0 0;font-size:12px;color:#475569;">${esc(s.periodText || "")}｜キャラ図鑑：${esc(collected)} / ${esc(total)} 店舗</p>
        </div>
        <div style="text-align:right;">
          <div style="font-size:12px;font-weight:900;color:#0f172a;">${esc(rank.badge)} ${esc(rank.title)}</div>
          <div style="font-size:11.5px;font-weight:800;color:#d97706;">獲得：+${esc(g.points?.earnedInGame || 0)}P / 利用：-${esc(g.points?.spentInGame || 0)}P</div>
        </div>
      </div>
    </div>

    <div id="game-action-status" role="status" ${statusBannerMessage ? "" : "hidden"} style="margin-bottom:10px;padding:10px 12px;border-radius:10px;border:1.5px solid #a7f3d0;background:#ecfdf5;color:#065f46;font-size:12.5px;font-weight:800;">${esc(statusBannerMessage)}</div>

    <div style="display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap;">
      ${tabBtn("dex", "👧 キャラ図鑑")}
      ${tabBtn("receipt", "🧾 レシートP")}
      ${tabBtn("prizes", "🎁 ガチャ＆交換")}
      ${tabBtn("mode", "⚙️ 旅行/地元")}
    </div>

    ${bodyHtml}
  `;

  attachImageFallbacks(root);
  applySilhouettes(root);
  bindGameEvents(root);
}

function bindGameEvents(root) {
  root.querySelectorAll("[data-game-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-game-tab") || "dex";
      setStatus("");
      if (cachedGame) renderGameView(cachedGame);
    });
  });

  root.querySelectorAll("[data-panel-encounter]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const storeId = btn.getAttribute("data-panel-encounter");
      const storeName = btn.getAttribute("data-store-name") || "";
      const municipality = btn.getAttribute("data-store-muni") || "";
      const characterName = btn.getAttribute("data-char-name") || "";
      btn.disabled = true;
      try {
        const res = await gameFetch("/panel-encounter", {
          method: "POST",
          body: { storeId, storeName, municipality, characterName },
          requireAuth: true,
        });
        cachedGame = res.game;
        const prefix = res.isNewDexEntry ? "✨ キャラ図鑑に新登録！" : "📍 チェックイン完了！";
        setStatus(`${prefix}「${res.encounter.storeName}」の ${res.encounter.characterName} と出会いました！（+${res.awardedPoints}P）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-claim-mission]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const missionId = btn.getAttribute("data-claim-mission");
      btn.disabled = true;
      try {
        const res = await gameFetch("/mission/claim", {
          method: "POST",
          body: { missionId },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🏅 ミッション達成ボーナスを受け取りました！（+${res.mission.rewardPoints}P）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  const receiptPhoto = root.querySelector("#game-receipt-photo");
  if (receiptPhoto) {
    receiptPhoto.addEventListener("change", () => {
      const file = receiptPhoto.files?.[0];
      const wrap = root.querySelector("#game-receipt-preview-wrap");
      const img = root.querySelector("#game-receipt-preview");
      if (!file || !wrap || !img) return;
      const reader = new FileReader();
      reader.onload = () => {
        img.src = String(reader.result || "");
        wrap.hidden = false;
      };
      reader.readAsDataURL(file);
    });
  }

  const receiptForm = root.querySelector("#game-receipt-form");
  if (receiptForm) {
    receiptForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const storeName = root.querySelector("#game-receipt-store")?.value?.trim() || "";
      const amount = Number(root.querySelector("#game-receipt-amount")?.value || 0);
      const receiptDate = root.querySelector("#game-receipt-date")?.value || "";
      const hasPhoto = Boolean(root.querySelector("#game-receipt-photo")?.files?.length);
      try {
        const res = await gameFetch("/receipt", {
          method: "POST",
          body: { storeName, amount, receiptDate, hasPhoto },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🧾 レシートを登録しました！「${storeName}」のお買い物で +${res.awardedPoints}P 獲得！`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
      }
    });
  }

  const gachaBtn = root.querySelector("#game-gacha-spin-btn");
  if (gachaBtn) {
    gachaBtn.addEventListener("click", async () => {
      gachaBtn.disabled = true;
      try {
        const res = await gameFetch("/gacha", {
          method: "POST",
          body: { externalPoints: parseDisplayedBalance() },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🎰 【${res.result.tier}】${res.result.label} が当たりました！（引換コード：${res.result.claimCode}）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        gachaBtn.disabled = false;
      }
    });
  }

  root.querySelectorAll("[data-exchange-prize]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const prizeId = btn.getAttribute("data-exchange-prize");
      btn.disabled = true;
      try {
        const res = await gameFetch("/exchange", {
          method: "POST",
          body: { prizeId, externalPoints: parseDisplayedBalance() },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🎁 「${res.exchange.label}」と交換しました！（引換コード：${res.exchange.claimCode}）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  const localBtn = root.querySelector("#game-set-local-btn");
  if (localBtn) {
    localBtn.addEventListener("click", async () => {
      try {
        cachedGame = await gameFetch("/mode", {
          method: "POST",
          body: { mode: "local" },
          requireAuth: true,
        });
        setStatus("🏡 地元モード（毎日ポイント付与）に切り替えました！");
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
      }
    });
  }

  const travelForm = root.querySelector("#game-set-travel-form");
  if (travelForm) {
    travelForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const checkInDate = root.querySelector("#game-checkin-date")?.value || "";
      const checkOutDate = root.querySelector("#game-checkout-date")?.value || "";
      const hotelName = root.querySelector("#game-stay-hotel")?.value?.trim() || "";
      try {
        cachedGame = await gameFetch("/mode", {
          method: "POST",
          body: { mode: "travel", checkInDate, checkOutDate, hotelName },
          requireAuth: true,
        });
        setStatus(
          `🧳 旅行モードを有効にしました！（宿泊期間：${cachedGame.travelStay?.checkInDate}〜${cachedGame.travelStay?.checkOutDate}）`
        );
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
      }
    });
  }
}

async function loadGame() {
  try {
    const token = await getAuthToken();
    const [gameData, stores] = await Promise.all([
      gameFetch(token ? "/status" : "/public"),
      liveRegisteredStores ? Promise.resolve(liveRegisteredStores) : fetchRegisteredPanelStores(),
    ]);
    cachedGame = gameData;
    if (stores) liveRegisteredStores = stores;
    try {
      localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame));
    } catch {}
  } catch {
    try {
      const saved = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (saved) cachedGame = JSON.parse(saved);
    } catch {}
  }
  if (cachedGame) {
    renderHomeWidget(cachedGame);
    renderGameView(cachedGame);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadGame();
  window.addEventListener("hashchange", () => {
    if (location.hash === "#game" || location.hash === "#home" || !location.hash) {
      loadGame();
    }
  });
});
